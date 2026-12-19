import type { KVLike } from './kv';

/** Vars (wrangler.jsonc), secrets (`wrangler secret put`) and bindings. */
export interface Env {
  APP_ENV?: string;
  SUPABASE_URL?: string;
  /** Public anon key, the same one the web app ships. Never the service_role key. */
  SUPABASE_ANON_KEY?: string;
  /** Secret: Firebase service account JSON with the FCM sender role only. */
  FCM_SERVICE_ACCOUNT_JSON?: string;
  MIN_ANDROID_VERSION_CODE?: string;
  LATEST_ANDROID_VERSION_CODE?: string;
  LATEST_ANDROID_VERSION_NAME?: string;
  PLAY_STORE_URL?: string;
  /** When set, the app shows a maintenance screen with this text. */
  MAINTENANCE_MESSAGE?: string;
  EDGE_KV?: KVLike;
}

export const toInt = (value: string | undefined) => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};
