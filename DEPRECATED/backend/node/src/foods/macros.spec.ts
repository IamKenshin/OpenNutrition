import { resolveMacros } from './macros';

const n = (nutrientId: number, amount: number) => ({ nutrientId, amount });

describe('resolveMacros', () => {
  it('reads protein, total lipid and carbohydrate by difference', () => {
    expect(resolveMacros([n(1003, 10.3), n(1004, 0.37), n(1085, 0.17), n(1005, 3.64)])).toEqual({
      proteinG: 10.3,
      fatG: 0.37,
      carbohydrateG: 3.64,
    });
  });

  it('falls back to NLEA fat and carbohydrate by summation', () => {
    expect(resolveMacros([n(1085, 90.5), n(1050, 12)])).toEqual({
      proteinG: null,
      fatG: 90.5,
      carbohydrateG: 12,
    });
  });

  it('keeps a reported zero instead of falling back', () => {
    expect(resolveMacros([n(1003, 0), n(1004, 0), n(1085, 5)]).fatG).toBe(0);
  });

  it('returns nulls when nothing is reported', () => {
    expect(resolveMacros([])).toEqual({ proteinG: null, fatG: null, carbohydrateG: null });
  });
});
