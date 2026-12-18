import type { Food } from '../../src/foods/entities/food.entity';

/** "Oil, coconut" (fdc 330458) as TypeORM loads it with all relations. */
export function coconutOil(): Food {
  const nutrient = (id: number, name: string, unitName: string, rank: number | null) => ({
    id,
    number: null,
    name,
    unitName,
    rank,
  });
  const value = (
    nutrientId: number,
    amount: number,
    extra: object,
    n: ReturnType<typeof nutrient>,
  ) => ({
    foodId: 330458,
    nutrientId,
    amount,
    min: null,
    max: null,
    median: null,
    dataPoints: null,
    derivationCode: null,
    ...extra,
    nutrient: n,
  });
  return {
    fdcId: 330458,
    description: 'Oil, coconut',
    categoryId: 4,
    category: { id: 4, code: null, description: 'Fats and Oils' },
    ndbNumber: 4047,
    publicationDate: '2019-04-01',
    isHistoricalReference: false,
    proteinConversionFactor: 6.25,
    calorieFactorProtein: 3.47,
    calorieFactorFat: 8.37,
    calorieFactorCarbohydrate: 4.07,
    nutrients: [
      value(
        1004,
        99.1,
        { min: 98.6, max: 99.4, median: 99.1, dataPoints: 6, derivationCode: 'A' },
        nutrient(1004, 'Total lipid (fat)', 'g', 800),
      ),
      value(1062, 3480, {}, nutrient(1062, 'Energy', 'kJ', 400)),
      value(1008, 833, { derivationCode: 'NC' }, nutrient(1008, 'Energy', 'kcal', 300)),
      value(9999, 1, {}, nutrient(9999, 'Unranked', 'g', null)),
    ],
    portions: [
      {
        id: 2,
        foodId: 330458,
        amount: 1,
        measureUnitId: null,
        measureUnit: null,
        modifier: null,
        portionDescription: 'shredded',
        gramWeight: 5,
        sequenceNumber: null,
        minYearAcquired: null,
      },
      {
        id: 119748,
        foodId: 330458,
        amount: 1,
        measureUnitId: 1001,
        measureUnit: { id: 1001, name: 'tablespoon', abbreviation: 'tbsp' },
        modifier: 'liquid oil',
        portionDescription: null,
        gramWeight: 11.6,
        sequenceNumber: 1,
        minYearAcquired: 2014,
      },
    ],
  };
}
