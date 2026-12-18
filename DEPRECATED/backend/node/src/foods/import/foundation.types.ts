/**
 * Shape of a USDA FoodData Central "Foundation Foods" JSON download
 * (`FoodData_Central_foundation_food_json_*.json`). Only the fields we import are typed.
 */
export interface FoundationDownload {
  FoundationFoods: FdcFoundationFood[];
}

export interface FdcFoundationFood {
  fdcId: number;
  description: string;
  ndbNumber?: number | string;
  publicationDate?: string;
  isHistoricalReference?: boolean;
  foodCategory?: { id?: number; code?: string; description: string };
  foodNutrients?: FdcFoodNutrient[];
  foodPortions?: FdcFoodPortion[];
  nutrientConversionFactors?: FdcConversionFactor[];
}

export interface FdcNutrient {
  id: number;
  number?: string;
  name: string;
  rank?: number;
  unitName: string;
}

export interface FdcFoodNutrient {
  nutrient: FdcNutrient;
  amount?: number;
  min?: number;
  max?: number;
  median?: number;
  dataPoints?: number;
  foodNutrientDerivation?: { code?: string };
}

export interface FdcFoodPortion {
  id: number;
  value?: number;
  amount?: number;
  measureUnit?: { id: number; name: string; abbreviation?: string };
  modifier?: string;
  portionDescription?: string;
  gramWeight?: number;
  sequenceNumber?: number;
  minYearAcquired?: number;
}

export interface FdcConversionFactor {
  type: string;
  value?: number;
  proteinValue?: number;
  fatValue?: number;
  carbohydrateValue?: number;
}
