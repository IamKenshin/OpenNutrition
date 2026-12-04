import type { Macros } from '../macros';

/** Response body of `GET /foods/:fdcId`. All nutrient amounts are per 100 g of the food. */
export interface FoodDetailDto {
  fdcId: number;
  description: string;
  category: string | null;
  ndbNumber: number | null;
  /** ISO date (YYYY-MM-DD). */
  publicationDate: string | null;
  isHistoricalReference: boolean;
  /** kcal per 100 g, picked by `resolveEnergyKcal`; null when USDA reports no energy. */
  energy: EnergyDto | null;
  /** g per 100 g, picked by `resolveMacros`; each null when USDA reports none. */
  macros: Macros;
  conversionFactors: {
    protein: number | null;
    calorie: { protein: number | null; fat: number | null; carbohydrate: number | null };
  };
  /** Sorted in USDA display order (nutrient rank). */
  nutrients: FoodNutrientDto[];
  /** Household measures, in USDA sequence order. Grams are always available as a unit. */
  portions: FoodPortionDto[];
}

export interface EnergyDto {
  kcal: number;
  /** Which USDA nutrient the value came from: 1008, 2048 or 2047. */
  nutrientId: number;
  nutrientName: string;
}

export interface FoodNutrientDto {
  id: number;
  number: string | null;
  name: string;
  unit: string;
  amount: number;
  min: number | null;
  max: number | null;
  median: number | null;
  dataPoints: number | null;
  derivationCode: string | null;
}

export interface FoodPortionDto {
  id: number;
  amount: number;
  unit: { id: number; name: string; abbreviation: string | null } | null;
  modifier: string | null;
  description: string | null;
  gramWeight: number;
}
