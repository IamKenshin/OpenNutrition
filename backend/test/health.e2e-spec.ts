import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TypeOrmHealthIndicator } from '@nestjs/terminus';
import request from 'supertest';
import type { App } from 'supertest/types';
import { HealthModule } from '../src/health/health.module';
import { RedisHealthIndicator } from '../src/redis/redis.health';

// Exercises the real HTTP pipeline (routing + Terminus) with the DB and Redis indicators stubbed,
// so these tests don't need a running Postgres or Redis.
describe('GET /health (e2e)', () => {
  let app: INestApplication<App>;
  const typeOrmIndicator = { pingCheck: jest.fn() };
  const redisIndicator = { isEnabled: true, isHealthy: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [HealthModule] })
      .overrideProvider(TypeOrmHealthIndicator)
      .useValue(typeOrmIndicator)
      .overrideProvider(RedisHealthIndicator)
      .useValue(redisIndicator)
      .compile();

    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
  });

  beforeEach(() => {
    typeOrmIndicator.pingCheck.mockResolvedValue({ database: { status: 'up' } });
    redisIndicator.isHealthy.mockResolvedValue({ redis: { status: 'up' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 200 when the database and Redis are up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    expect(res.body).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' }, redis: { status: 'up' } },
    });
  });

  it('returns 503 when the database is down', async () => {
    typeOrmIndicator.pingCheck.mockResolvedValue({
      database: { status: 'down', message: 'Database unreachable' },
    });

    const res = await request(app.getHttpServer()).get('/health').expect(503);

    expect(res.body).toMatchObject({ status: 'error', error: { database: { status: 'down' } } });
  });

  it('returns 503 when Redis is down', async () => {
    redisIndicator.isHealthy.mockResolvedValue({
      redis: { status: 'down', message: 'Redis is not connected' },
    });

    const res = await request(app.getHttpServer()).get('/health').expect(503);

    expect(res.body).toMatchObject({ status: 'error', error: { redis: { status: 'down' } } });
  });
});
