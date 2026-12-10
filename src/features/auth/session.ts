import type { Session } from '@supabase/supabase-js';
import { decodeClaims } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { PRIVACY_POLICY_VERSION } from './schemas';
import { defaultAuthState, type AuthState } from './types';

let currentAuth: AuthState = { ...defaultAuthState, isLoading: true };
let initPromise: Promise<AuthState> | null = null;
const listeners = new Set<(state: AuthState) => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener(currentAuth);
  }
}

async function resolveNextAal(session: Session | null): Promise<'aal1' | 'aal2' | null> {
  if (!session) return null;
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return 'aal1';
    return data.nextLevel === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

async function syncPendingConsent(session: Session | null): Promise<void> {
  if (!session?.user) return;
  const metaVersion = session.user.user_metadata?.privacy_consent_version;
  if (typeof metaVersion !== 'string' || metaVersion.length === 0) return;

  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('privacy_consent_at')
      .eq('id', session.user.id)
      .maybeSingle();

    if (profile && !profile.privacy_consent_at) {
      await supabase
        .from('profiles')
        .update({
          privacy_consent_version: metaVersion || PRIVACY_POLICY_VERSION,
          privacy_consent_at:
            typeof session.user.user_metadata?.privacy_consent_at === 'string'
              ? session.user.user_metadata.privacy_consent_at
              : new Date().toISOString(),
        })
        .eq('id', session.user.id);
    }
  } catch {
    // Non-fatal; will retry on next session load
  }
}

export async function loadAuthState(): Promise<AuthState> {
  const { data } = await supabase.auth.getSession();
  const session = data.session ?? null;
  const claims = session ? decodeClaims(session.access_token) : null;
  const nextAal = await resolveNextAal(session);
  currentAuth = { session, claims, nextAal, isLoading: false };
  notifyListeners();
  return currentAuth;
}

export function ensureAuthLoaded(): Promise<AuthState> {
  if (!currentAuth.isLoading && initPromise) {
    return Promise.resolve(currentAuth);
  }
  if (!initPromise) {
    initPromise = loadAuthState();
  }
  return initPromise;
}

export function getAuthState(): AuthState {
  return currentAuth;
}

export function subscribeAuth(listener: (state: AuthState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshAuthSession(): Promise<AuthState> {
  const { data } = await supabase.auth.refreshSession();
  const session = data.session ?? null;
  const claims = session ? decodeClaims(session.access_token) : null;
  const nextAal = await resolveNextAal(session);
  currentAuth = { session, claims, nextAal, isLoading: false };
  notifyListeners();
  return currentAuth;
}

export async function signOutAuth(): Promise<void> {
  await supabase.auth.signOut();
  currentAuth = { session: null, claims: null, nextAal: null, isLoading: false };
  notifyListeners();
}

export function startAuthListener(onChange?: (state: AuthState) => void): () => void {
  void ensureAuthLoaded().then((state) => {
    onChange?.(state);
  });

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    void (async () => {
      const claims = session ? decodeClaims(session.access_token) : null;
      const nextAal = await resolveNextAal(session);
      currentAuth = { session, claims, nextAal, isLoading: false };
      initPromise = Promise.resolve(currentAuth);
      notifyListeners();
      onChange?.(currentAuth);
      if (event === 'SIGNED_IN') {
        void syncPendingConsent(session);
      }
    })();
  });

  return () => {
    subscription.unsubscribe();
  };
}
