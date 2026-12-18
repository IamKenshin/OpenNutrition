import { resolveEnergyKcal } from './energy';

const n = (nutrientId: number, amount: number) => ({ nutrientId, amount });

describe('resolveEnergyKcal', () => {
  it('prefers 1008 (Energy, kcal)', () => {
    expect(resolveEnergyKcal([n(2047, 70), n(1062, 256), n(1008, 61)])).toEqual(n(1008, 61));
  });

  it('falls back to 2048 (Atwater specific) before 2047 (Atwater general)', () => {
    expect(resolveEnergyKcal([n(2047, 61.8), n(2048, 55.6)])).toEqual(n(2048, 55.6));
  });

  it('uses 2047 when it is the only energy value', () => {
    expect(resolveEnergyKcal([n(1003, 10), n(2047, 42.7)])).toEqual(n(2047, 42.7));
  });

  it('ignores kJ and returns null when no kcal value exists', () => {
    expect(resolveEnergyKcal([n(1062, 256), n(1003, 0)])).toBeNull();
    expect(resolveEnergyKcal([])).toBeNull();
  });
});
