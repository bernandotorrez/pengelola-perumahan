/**
 * The part of the Workers KVNamespace binding this worker uses. Declared here so the code and
 * tests need no Cloudflare type package. KV is eventually consistent: reads may be stale for up
 * to ~60 s across locations, and expirationTtl must be at least 60 seconds.
 */
export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export const MIN_KV_TTL_SECONDS = 60;

export const kvTtl = (seconds: number) => Math.max(MIN_KV_TTL_SECONDS, Math.ceil(seconds));

/** In-memory KV with the same TTL rule, for tests and `wrangler dev` without a binding. */
export class MemoryKV implements KVLike {
  private items = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(key: string): Promise<string | null> {
    const item = this.items.get(key);
    if (!item) return null;
    if (this.now() >= item.expiresAt) {
      this.items.delete(key);
      return null;
    }
    return item.value;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> {
    const ttl = kvTtl(options?.expirationTtl ?? 365 * 24 * 3600);
    this.items.set(key, { value, expiresAt: this.now() + ttl * 1000 });
  }
}
