import { buildRedisOptions } from './redis.config';

const envFrom =
  (vars: Record<string, string>) =>
  (key: string): string | undefined =>
    vars[key];

describe('buildRedisOptions', () => {
  it('reads the URL, TTL and namespace from the environment', () => {
    expect(
      buildRedisOptions(
        envFrom({ REDIS_URL: 'redis://cache:6379', CACHE_TTL_MS: '5000', CACHE_NAMESPACE: 'shop' }),
      ),
    ).toEqual({ url: 'redis://cache:6379', ttlMs: 5000, namespace: 'shop' });
  });

  it('disables Redis when REDIS_URL is unset or blank', () => {
    expect(buildRedisOptions(envFrom({})).url).toBeUndefined();
    expect(buildRedisOptions(envFrom({ REDIS_URL: '  ' })).url).toBeUndefined();
  });

  it('falls back to defaults for a missing or invalid TTL and namespace', () => {
    expect(buildRedisOptions(envFrom({}))).toMatchObject({ ttlMs: 60_000, namespace: 'nutrition' });
    expect(buildRedisOptions(envFrom({ CACHE_TTL_MS: 'soon' })).ttlMs).toBe(60_000);
    expect(buildRedisOptions(envFrom({ CACHE_TTL_MS: '-1' })).ttlMs).toBe(60_000);
  });
});
