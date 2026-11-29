import { createClient } from '@keyv/redis';

/**
 * Injection token for the shared Redis client. The value is `null` when `REDIS_URL` is unset,
 * so consumers must handle that case.
 */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export function createRedisClient(url: string) {
  return createClient({ url });
}

/** The shared client's type (non-generic, unlike `RedisClientType`'s defaults). */
export type RedisClient = ReturnType<typeof createRedisClient>;
