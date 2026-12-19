import { kvTtl, type KVLike } from './kv';

/**
 * Fixed-window counter on KV. Soft limit: KV is eventually consistent, so bursts from several
 * edge locations can slip a few requests through. Good for stopping accidental loops, not attacks.
 */
export async function allow(
  kv: KVLike,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const count = Number.parseInt((await kv.get(key)) ?? '0', 10) || 0;
  if (count >= limit) return false;
  await kv.put(key, String(count + 1), { expirationTtl: kvTtl(windowSeconds) });
  return true;
}
