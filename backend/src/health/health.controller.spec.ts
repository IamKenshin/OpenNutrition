import { Test } from '@nestjs/testing';
import {
  HealthCheckService,
  TypeOrmHealthIndicator,
  type HealthCheckResult,
} from '@nestjs/terminus';
import { RedisHealthIndicator } from '../redis/redis.health';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const healthCheckService = { check: jest.fn() };
  const typeOrmIndicator = { pingCheck: jest.fn() };
  const redisIndicator = { isEnabled: true, isHealthy: jest.fn() };

  const result: HealthCheckResult = {
    status: 'ok',
    info: { database: { status: 'up' } },
    error: {},
    details: { database: { status: 'up' } },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    redisIndicator.isEnabled = true;

    // Run each indicator the controller passes in, like the real HealthCheckService does.
    healthCheckService.check.mockImplementation(async (indicators: (() => unknown)[]) => {
      await Promise.all(indicators.map((indicator) => indicator()));
      return result;
    });
    typeOrmIndicator.pingCheck.mockResolvedValue({ database: { status: 'up' } });
    redisIndicator.isHealthy.mockResolvedValue({ redis: { status: 'up' } });

    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: HealthCheckService, useValue: healthCheckService },
        { provide: TypeOrmHealthIndicator, useValue: typeOrmIndicator },
        { provide: RedisHealthIndicator, useValue: redisIndicator },
      ],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  it('runs the database and Redis checks and returns the result', async () => {
    await expect(controller.check()).resolves.toEqual(result);
    expect(typeOrmIndicator.pingCheck).toHaveBeenCalledWith('database');
    expect(redisIndicator.isHealthy).toHaveBeenCalledWith('redis');
  });

  it('skips the Redis check when Redis is not configured', async () => {
    redisIndicator.isEnabled = false;

    await controller.check();

    expect(typeOrmIndicator.pingCheck).toHaveBeenCalledWith('database');
    expect(redisIndicator.isHealthy).not.toHaveBeenCalled();
  });
});
