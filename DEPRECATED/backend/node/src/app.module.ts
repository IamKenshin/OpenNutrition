import { resolve } from 'node:path';
import KeyvRedis from '@keyv/redis';
import { CacheModule, type CacheModuleOptions } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildDatabaseOptions } from './config/database.config';
import { buildRedisOptions } from './config/redis.config';
import { FoodsModule } from './foods/foods.module';
import { HealthModule } from './health/health.module';
import { REDIS_CLIENT, type RedisClient } from './redis/redis.client';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Works whether the backend is started from backend/ (npm workspace) or the repo root.
      envFilePath: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...buildDatabaseOptions((key) => config.get<string>(key)),
        autoLoadEntities: true,
      }),
    }),
    RedisModule,
    CacheModule.registerAsync({
      isGlobal: true,
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: async (
        config: ConfigService,
        redis: RedisClient | null,
      ): Promise<CacheModuleOptions> => {
        const { ttlMs, namespace } = buildRedisOptions((key) => config.get<string>(key));
        // No Redis configured: cache-manager's default in-memory store.
        if (!redis) return { ttl: ttlMs };

        // Load Keyv's ESM build, the same copy @nestjs/cache-manager uses. A static import here
        // would load the CJS build: a second Keyv class whose types don't match Nest's.
        const { Keyv } = await import('keyv');
        // Reuse the shared client. Keyv hands `namespace` to the adapter, which prefixes keys as
        // `<namespace>::<key>`; useKeyPrefix: false stops Keyv adding a second `<namespace>:` prefix.
        const store = new Keyv({ store: new KeyvRedis(redis), namespace, useKeyPrefix: false });
        return { ttl: ttlMs, stores: [store] };
      },
    }),
    HealthModule,
    FoodsModule,
  ],
})
export class AppModule {}
