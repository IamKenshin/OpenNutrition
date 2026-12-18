import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { buildRedisOptions } from '../config/redis.config';
import { createRedisClient, REDIS_CLIENT, type RedisClient } from './redis.client';

const logger = new Logger('Redis');

/**
 * Connecting to `localhost` tries IPv6 and IPv4, and a refused connection surfaces as an
 * `AggregateError` with an empty message, so describe its inner errors instead.
 */
function describeError(err: unknown): string {
  if (err instanceof AggregateError && err.errors.length > 0) {
    return err.errors.map(describeError).join('; ');
  }
  if (err instanceof Error) {
    const code = 'code' in err && typeof err.code === 'string' ? err.code : undefined;
    return err.message || code || err.name;
  }
  return String(err);
}

async function connectRedis(config: ConfigService): Promise<RedisClient | null> {
  const { url } = buildRedisOptions((key) => config.get<string>(key));
  if (!url) {
    logger.warn('REDIS_URL is not set: Redis is disabled and the cache is in memory.');
    return null;
  }

  const client = createRedisClient(url);

  // Without an 'error' listener a dropped connection crashes the process. Log once per outage;
  // the client reconnects on its own and 'ready' fires again when it's back.
  let reportedOutage = false;
  client.on('error', (err: unknown) => {
    if (reportedOutage) return;
    reportedOutage = true;
    logger.error(`Connection error: ${describeError(err)}`);
  });
  client.on('ready', () => {
    if (reportedOutage) logger.log('Reconnected');
    reportedOutage = false;
  });

  // If Redis is down at startup this waits (retrying) until it's reachable, so the app doesn't
  // listen without Redis: the same behavior as the Postgres connection.
  await client.connect();
  logger.log('Connected');
  return client;
}

/**
 * Provides one shared Redis client app-wide as `REDIS_CLIENT` (also used as the cache store).
 * Global, so feature modules can inject it without importing this module.
 */
@Global()
@Module({
  providers: [{ provide: REDIS_CLIENT, inject: [ConfigService], useFactory: connectRedis }],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClient | null) {}

  async onApplicationShutdown(): Promise<void> {
    // The cache store may already have closed the shared client during shutdown.
    if (this.client?.isOpen) await this.client.close();
  }
}
