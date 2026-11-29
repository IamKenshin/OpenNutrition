import { Inject, Injectable } from '@nestjs/common';
import { HealthIndicatorService, type HealthIndicatorResult } from '@nestjs/terminus';
import { REDIS_CLIENT, type RedisClient } from './redis.client';

const PING_TIMEOUT_MS = 1_000;

@Injectable()
export class RedisHealthIndicator {
  constructor(
    private readonly indicator: HealthIndicatorService,
    @Inject(REDIS_CLIENT) private readonly client: RedisClient | null,
  ) {}

  /** False when `REDIS_URL` is unset; the health check then skips Redis. */
  get isEnabled(): boolean {
    return this.client !== null;
  }

  /** Resolves `up` if Redis answers PING, otherwise resolves `down`. Never throws. */
  async isHealthy<const Key extends string>(key: Key): Promise<HealthIndicatorResult<Key>> {
    const session = this.indicator.check(key);
    const client = this.client;

    if (!client) return session.down({ message: 'Redis is not configured' });
    // While disconnected, commands wait in the client's offline queue, so a PING would hang.
    if (!client.isReady) return session.down({ message: 'Redis is not connected' });

    return session
      .attempt(async () => {
        await client.ping();
      })
      .withTimeout(PING_TIMEOUT_MS);
  }
}
