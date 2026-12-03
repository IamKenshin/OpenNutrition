import type { EnvReader } from './database.config';

export interface RedisOptions {
  /** Redis connection URL. `undefined` disables Redis: no client, and the cache stays in memory. */
  url: string | undefined;
  /** Default cache TTL in **milliseconds**. */
  ttlMs: number;
  /** Prefix for cache keys in Redis (`<namespace>::<key>`). */
  namespace: string;
}

const DEFAULT_TTL_MS = 60_000;

/**
 * Shared Redis and cache settings, used by `RedisModule` (raw client) and `CacheModule` (Nest cache).
 * Change Redis settings here, not in either consumer.
 */
export function buildRedisOptions(env: EnvReader): RedisOptions {
  const url = env('REDIS_URL')?.trim();
  const ttlMs = Number(env('CACHE_TTL_MS') ?? DEFAULT_TTL_MS);

  return {
    url: url ? url : undefined,
    ttlMs: Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS,
    namespace: env('CACHE_NAMESPACE')?.trim() || 'nutrition',
  };
}
