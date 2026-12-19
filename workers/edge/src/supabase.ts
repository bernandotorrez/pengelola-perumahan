// Calls Supabase with the caller's own JWT and the public anon key only, so RLS applies exactly
// as it does for the app. This worker never holds the service_role key (docs/05-security.md, rule 3).

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class SupabaseUnauthorizedError extends Error {
  constructor() {
    super('auth.unauthorized');
  }
}

export class SupabaseUpstreamError extends Error {
  constructor(status: number) {
    super(`supabase_${status}`);
  }
}

export interface SupabaseCaller {
  url: string;
  anonKey: string;
  /** The user's access token (JWT) from the Authorization header. */
  jwt: string;
  fetch: FetchLike;
}

const headers = (caller: SupabaseCaller, extra: Record<string, string> = {}) => ({
  apikey: caller.anonKey,
  Authorization: `Bearer ${caller.jwt}`,
  ...extra,
});

/** Validates the JWT with Supabase Auth (handles both legacy and asymmetric signing keys). */
export async function getUser(caller: SupabaseCaller): Promise<{ id: string }> {
  const response = await caller.fetch(`${caller.url}/auth/v1/user`, { headers: headers(caller) });
  if (response.status === 401 || response.status === 403) throw new SupabaseUnauthorizedError();
  if (!response.ok) throw new SupabaseUpstreamError(response.status);
  const user = (await response.json()) as { id?: string };
  if (!user.id) throw new SupabaseUnauthorizedError();
  return { id: user.id };
}

/** Active Android FCM tokens of the caller. RLS on device_tokens limits rows to `auth.uid()`. */
export async function listOwnAndroidTokens(
  caller: SupabaseCaller,
  userId: string,
): Promise<string[]> {
  const query = new URLSearchParams({
    select: 'token',
    user_id: `eq.${userId}`,
    platform: 'eq.android',
    disabled_at: 'is.null',
    order: 'last_seen_at.desc',
    limit: '10',
  });
  const response = await caller.fetch(`${caller.url}/rest/v1/device_tokens?${query}`, {
    headers: headers(caller),
  });
  if (response.status === 401 || response.status === 403) throw new SupabaseUnauthorizedError();
  if (!response.ok) throw new SupabaseUpstreamError(response.status);
  const rows = (await response.json()) as Array<{ token?: string }>;
  return rows.flatMap((row) => (row.token ? [row.token] : []));
}

/** Removes a dead token through the existing RPC (owner only). Best effort. */
export async function unregisterToken(caller: SupabaseCaller, token: string): Promise<boolean> {
  const response = await caller.fetch(`${caller.url}/rest/v1/rpc/unregister_device_token`, {
    method: 'POST',
    headers: headers(caller, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ p_token: token }),
  });
  return response.ok;
}
