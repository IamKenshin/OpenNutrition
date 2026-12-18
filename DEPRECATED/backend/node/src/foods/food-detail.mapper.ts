import type { FoodDetailDto, FoodNutrientDto, FoodPortionDto } from './dto/food-detail.dto';
import { resolveEnergyKcal } from './energy';
import type { Food } from './entities/food.entity';
import { resolveMacros } from './macros';

const byNullableNumber = (a: number | null, b: number | null): number =>
  (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER);

/** Shapes a `Food` loaded with category, nutrients.nutrient and portions.measureUnit. */
export function toFoodDetailDto(food: Food): FoodDetailDto {
  const nutrients: FoodNutrientDto[] = (food.nutrients ?? [])
    .flatMap((fn) => (fn.nutrient ? [{ fn, nutrient: fn.nutrient }] : []))
    .sort(
      (a, b) =>
        byNullableNumber(a.nutrient.rank, b.nutrient.rank) || a.fn.nutrientId - b.fn.nutrientId,
    )
    .map(({ fn, nutrient }) => ({
      id: fn.nutrientId,
      number: nutrient.number,
      name: nutrient.name,
      unit: nutrient.unitName,
      amount: fn.amount,
      min: fn.min,
      max: fn.max,
      median: fn.median,
      dataPoints: fn.dataPoints,
      derivationCode: fn.derivationCode,
    }));

  const portions: FoodPortionDto[] = [...(food.portions ?? [])]
    .sort((a, b) => byNullableNumber(a.sequenceNumber, b.sequenceNumber) || a.id - b.id)
    .map((p) => ({
      id: p.id,
      amount: p.amount,
      unit: p.measureUnit
        ? {
            id: p.measureUnit.id,
            name: p.measureUnit.name,
            abbreviation: p.measureUnit.abbreviation,
          }
        : null,
      modifier: p.modifier,
      description: p.portionDescription,
      gramWeight: p.gramWeight,
    }));

  const candidates = nutrients.map((n) => ({ ...n, nutrientId: n.id }));
  const energy = resolveEnergyKcal(candidates);

  return {
    fdcId: food.fdcId,
    description: food.description,
    category: food.category?.description ?? null,
    ndbNumber: food.ndbNumber,
    publicationDate: food.publicationDate,
    isHistoricalReference: food.isHistoricalReference,
    energy: energy
      ? { kcal: energy.amount, nutrientId: energy.id, nutrientName: energy.name }
      : null,
    macros: resolveMacros(candidates),
    conversionFactors: {
      protein: food.proteinConversionFactor,
      calorie: {
        protein: food.calorieFactorProtein,
        fat: food.calorieFactorFat,
        carbohydrate: food.calorieFactorCarbohydrate,
      },
    },
    nutrients,
    portions,
  };
}
