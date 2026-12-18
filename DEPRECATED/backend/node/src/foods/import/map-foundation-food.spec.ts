import type { FdcFoundationFood } from './foundation.types';
import { extractFoundationFoods, mapFoundationFood, parseFdcDate } from './map-foundation-food';

const derivation = (code: string) => ({ code, description: 'x', foodNutrientSource: { id: 1 } });

/** Trimmed from "Yogurt, Greek, plain, nonfat" in the 2026-10-29 Foundation release. */
function yogurt(overrides: Partial<FdcFoundationFood> = {}): FdcFoundationFood {
  return {
    fdcId: 330137,
    description: 'Yogurt, Greek, plain, nonfat',
    ndbNumber: 1256,
    publicationDate: '4/1/2019',
    isHistoricalReference: false,
    foodCategory: { description: 'Dairy and Egg Products' },
    nutrientConversionFactors: [
      { type: '.ProteinConversionFactor', value: 6.38 },
      {
        type: '.CalorieConversionFactor',
        proteinValue: 4.27,
        fatValue: 8.79,
        carbohydrateValue: 3.87,
      },
    ],
    foodNutrients: [
      {
        nutrient: { id: 1003, number: '203', name: 'Protein', rank: 600, unitName: 'g' },
        foodNutrientDerivation: derivation('NC'),
        max: 12.2,
        min: 6.89,
        median: 10.4,
        amount: 10.3,
      },
      {
        nutrient: { id: 1063, number: '269.3', name: 'Sugars, Total', rank: 1500, unitName: 'g' },
        foodNutrientDerivation: derivation('AS'),
        amount: 3.27,
      },
      {
        nutrient: { id: 1062, number: '268', name: 'Energy', rank: 400, unitName: 'kJ' },
        amount: 3.48e3,
      },
    ],
    foodPortions: [
      {
        id: 119735,
        value: 1,
        amount: 1,
        measureUnit: { id: 1023, name: 'container', abbreviation: 'container' },
        gramWeight: 156,
        sequenceNumber: 1,
        minYearAcquired: 2012,
      },
    ],
    ...overrides,
  };
}

describe('parseFdcDate', () => {
  it.each([
    ['4/1/2019', '2019-04-01'],
    ['12/25/2023', '2023-12-25'],
    ['2024-10-31', '2024-10-31'],
    ['not a date', null],
    [undefined, null],
  ])('%s -> %s', (input, expected) => {
    expect(parseFdcDate(input)).toBe(expected);
  });
});

describe('extractFoundationFoods', () => {
  it('reads the official download wrapper', () => {
    expect(extractFoundationFoods({ FoundationFoods: [yogurt()] })).toHaveLength(1);
  });

  it('accepts a bare array of foods', () => {
    expect(extractFoundationFoods([yogurt(), yogurt()])).toHaveLength(2);
  });

  it('rejects anything else', () => {
    expect(() => extractFoundationFoods({ SRLegacyFoods: [] })).toThrow(/FoundationFoods/);
    expect(() => extractFoundationFoods(null)).toThrow();
  });
});

describe('mapFoundationFood', () => {
  it('maps the food row, including conversion factors and the parsed date', () => {
    expect(mapFoundationFood(yogurt()).food).toEqual({
      fdcId: 330137,
      description: 'Yogurt, Greek, plain, nonfat',
      categoryDescription: 'Dairy and Egg Products',
      categoryCode: null,
      ndbNumber: 1256,
      publicationDate: '2019-04-01',
      isHistoricalReference: false,
      proteinConversionFactor: 6.38,
      calorieFactorProtein: 4.27,
      calorieFactorFat: 8.79,
      calorieFactorCarbohydrate: 3.87,
    });
  });

  it('keeps lab provenance and leaves absent stats null', () => {
    const { foodNutrients } = mapFoundationFood(yogurt());
    expect(foodNutrients[0]).toEqual({
      foodId: 330137,
      nutrientId: 1003,
      amount: 10.3,
      min: 6.89,
      max: 12.2,
      median: 10.4,
      dataPoints: null,
      derivationCode: 'NC',
    });
    expect(foodNutrients[2]).toMatchObject({ amount: 3480, derivationCode: null });
  });

  it('keeps the nutrient number as text', () => {
    const sugars = mapFoundationFood(yogurt()).nutrients.find((n) => n.id === 1063);
    expect(sugars).toEqual({
      id: 1063,
      number: '269.3',
      name: 'Sugars, Total',
      unitName: 'g',
      rank: 1500,
    });
  });

  it('maps portions and their measure units', () => {
    const mapped = mapFoundationFood(yogurt());
    expect(mapped.portions).toEqual([
      {
        id: 119735,
        foodId: 330137,
        amount: 1,
        measureUnitId: 1023,
        modifier: null,
        portionDescription: null,
        gramWeight: 156,
        sequenceNumber: 1,
        minYearAcquired: 2012,
      },
    ]);
    expect(mapped.measureUnits).toEqual([
      { id: 1023, name: 'container', abbreviation: 'container' },
    ]);
    expect(mapped.warnings).toEqual([]);
  });

  it('skips nutrients without an amount, with a warning', () => {
    const mapped = mapFoundationFood(
      yogurt({
        foodNutrients: [{ nutrient: { id: 1104, name: 'Vitamin A', unitName: 'IU' } }],
      }),
    );
    expect(mapped.foodNutrients).toEqual([]);
    expect(mapped.nutrients).toEqual([]);
    expect(mapped.warnings).toEqual([
      'food 330137: nutrient 1104 (Vitamin A) has no amount, skipped',
    ]);
  });

  it('keeps the first of duplicate nutrients, with a warning', () => {
    const protein = { nutrient: { id: 1003, name: 'Protein', unitName: 'g' } };
    const mapped = mapFoundationFood(
      yogurt({
        foodNutrients: [
          { ...protein, amount: 1 },
          { ...protein, amount: 2 },
        ],
      }),
    );
    expect(mapped.foodNutrients.map((n) => n.amount)).toEqual([1]);
    expect(mapped.warnings).toHaveLength(1);
  });

  it('skips portions without a positive gram weight, with a warning', () => {
    const mapped = mapFoundationFood(
      yogurt({ foodPortions: [{ id: 1, gramWeight: 0 }, { id: 2 }] }),
    );
    expect(mapped.portions).toEqual([]);
    expect(mapped.warnings).toHaveLength(2);
  });

  it('defaults portion amount to value, then 1', () => {
    const mapped = mapFoundationFood(
      yogurt({
        foodPortions: [
          { id: 1, value: 2, gramWeight: 10 },
          { id: 2, gramWeight: 10 },
        ],
      }),
    );
    expect(mapped.portions.map((p) => p.amount)).toEqual([2, 1]);
  });

  it('tolerates a food with no nutrients, portions, factors or category', () => {
    const mapped = mapFoundationFood({ fdcId: 1, description: 'Salt' });
    expect(mapped.food).toMatchObject({
      categoryDescription: null,
      proteinConversionFactor: null,
      publicationDate: null,
      ndbNumber: null,
    });
    expect(mapped.foodNutrients).toEqual([]);
    expect(mapped.portions).toEqual([]);
  });

  it.each([
    ['', null],
    ['  ', null],
    ['1256', 1256],
    ['12a', null],
  ])('ndbNumber %j -> %j', (ndbNumber, expected) => {
    expect(mapFoundationFood(yogurt({ ndbNumber })).food.ndbNumber).toBe(expected);
  });

  it('rejects a food without fdcId or description', () => {
    expect(() => mapFoundationFood({ description: 'x' } as FdcFoundationFood)).toThrow(/fdcId/);
    expect(() => mapFoundationFood({ fdcId: 1, description: ' ' })).toThrow(/description/);
  });
});
