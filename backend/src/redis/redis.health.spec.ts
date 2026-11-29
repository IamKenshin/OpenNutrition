import { HealthIndicatorService } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { REDIS_CLIENT } from './redis.client';
import { RedisHealthIndicator } from './redis.health';

describe('RedisHealthIndicator', () => {
  const client = { isReady: true, ping: jest.fn() };

  async function createIndicator(redis: unknown): Promise<RedisHealthIndicator> {
    const moduleRef = await Test.createTestingModule({
      providers: [
        RedisHealthIndicator,
        HealthIndicatorService,
        { provide: REDIS_CLIENT, useValue: redis },
      ],
    }).compile();
    return moduleRef.get(RedisHealthIndicator);
  }

  beforeEach(() => {
    jest.resetAllMocks();
    client.isReady = true;
  });

  it('is up when Redis answers PING', async () => {
    client.ping.mockResolvedValue('PONG');
    const indicator = await createIndicator(client);

    await expect(indicator.isHealthy('redis')).resolves.toMatchObject({
      redis: { status: 'up' },
    });
  });

  it('resolves down (does not throw) when PING fails', async () => {
    client.ping.mockRejectedValue(new Error('ECONNREFUSED'));
    const indicator = await createIndicator(client);

    await expect(indicator.isHealthy('redis')).resolves.toMatchObject({
      redis: { status: 'down' },
    });
  });

  it('is down without sending PING while the client is disconnected', async () => {
    client.isReady = false;
    const indicator = await createIndicator(client);

    await expect(indicator.isHealthy('redis')).resolves.toMatchObject({
      redis: { status: 'down', message: 'Redis is not connected' },
    });
    expect(client.ping).not.toHaveBeenCalled();
  });

  it('is disabled when no Redis client is configured', async () => {
    const indicator = await createIndicator(null);

    expect(indicator.isEnabled).toBe(false);
  });
});
