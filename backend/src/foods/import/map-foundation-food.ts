import type { FdcFoundationFood, FoundationDownload } from './foundation.types';

export interface NutrientRow {
  id: number;
  number: string | null;
  name: string;
  unitName: string;
  rank: number | null;
}

export interface MeasureUnitRow {
  id: number;
  name: string;
  abbreviation: string | null;
}

export interface FoodRow {
  fdcId: number;
  description: string;
  categoryDescription: string | null;
  categoryCode: string | null;
  ndbNumber: number | null;
  publicationDate: string | null;
  isHistoricalReference: boolean;
  proteinConversionFactor: number | null;
  calorieFactorProtein: number | null;
  calorieFactorFat: number | null;
  calorieFactorCarbohydrate: number | null;
}

export interface FoodNutrientRow {
  foodId: number;
  nutrientId: number;
  amount: number;
  min: number | null;
  max: number | null;
  median: number | null;
  dataPoints: number | null;
  derivationCode: string | null;
}

export interface FoodPortionRow {
  id: number;
  foodId: number;
  amount: number;
  measureUnitId: number | null;
  modifier: string | null;
  portionDescription: string | null;
  gramWeight: number;
  sequenceNumber: number | null;
  minYearAcquired: number | null;
}

export interface MappedFood {
  food: FoodRow;
  nutrients: NutrientRow[];
  measureUnits: MeasureUnitRow[];
  foodNutrients: FoodNutrientRow[];
  portions: FoodPortionRow[];
  /** Entries skipped because they could not be stored; reported by the importer. */
  warnings: string[];
}

const finite = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null;

/** "4/1/2019" → "2019-04-01"; ISO dates pass through; anything else → null. */
export function parseFdcDate(value: string | undefined): string | null {
  if (!value) return null;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (us) {
    const [, m, d, y] = us;
    return `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : null;
}

/** Accepts the official `{ FoundationFoods: [...] }` download or a bare array of foods. */
export function extractFoundationFoods(json: unknown): FdcFoundationFood[] {
  const list = Array.isArray(json)
    ? json
    : (json as Partial<FoundationDownload> | null)?.FoundationFoods;
  if (!Array.isArray(list)) {
    throw new Error(
      'Expected a Foundation Foods download ({ "FoundationFoods": [...] }) or an array of foods',
    );
  }
  return list as FdcFoundationFood[];
}

export function mapFoundationFood(raw: FdcFoundationFood): MappedFood {
  const fdcId = finite(raw.fdcId);
  const description = text(raw.description);
  if (fdcId === null || description === null) {
    throw new Error(`Food is missing fdcId or description: ${JSON.stringify(raw).slice(0, 120)}`);
  }
  const warnings: string[] = [];

  const factors = raw.nutrientConversionFactors ?? [];
  const protein = factors.find((f) => f.type.endsWith('ProteinConversionFactor'));
  const calorie = factors.find((f) => f.type.endsWith('CalorieConversionFactor'));
  const ndb =
    typeof raw.ndbNumber === 'number'
      ? raw.ndbNumber
      : text(raw.ndbNumber) === null
        ? null
        : Number(raw.ndbNumber);

  const food: FoodRow = {
    fdcId,
    description,
    categoryDescription: text(raw.foodCategory?.description),
    categoryCode: text(raw.foodCategory?.code),
    ndbNumber: ndb !== null && Number.isInteger(ndb) ? ndb : null,
    publicationDate: parseFdcDate(raw.publicationDate),
    isHistoricalReference: raw.isHistoricalReference === true,
    proteinConversionFactor: finite(protein?.value),
    calorieFactorProtein: finite(calorie?.proteinValue),
    calorieFactorFat: finite(calorie?.fatValue),
    calorieFactorCarbohydrate: finite(calorie?.carbohydrateValue),
  };

  const nutrients = new Map<number, NutrientRow>();
  const foodNutrients = new Map<number, FoodNutrientRow>();
  for (const fn of raw.foodNutrients ?? []) {
    const n = fn.nutrient;
    const amount = finite(fn.amount);
    if (amount === null) {
      warnings.push(`food ${fdcId}: nutrient ${n.id} (${n.name}) has no amount, skipped`);
      continue;
    }
    if (foodNutrients.has(n.id)) {
      warnings.push(`food ${fdcId}: duplicate nutrient ${n.id} (${n.name}), kept the first`);
      continue;
    }
    nutrients.set(n.id, {
      id: n.id,
      number: text(n.number),
      name: n.name,
      unitName: n.unitName,
      rank: finite(n.rank),
    });
    foodNutrients.set(n.id, {
      foodId: fdcId,
      nutrientId: n.id,
      amount,
      min: finite(fn.min),
      max: finite(fn.max),
      median: finite(fn.median),
      dataPoints: finite(fn.dataPoints),
      derivationCode: text(fn.foodNutrientDerivation?.code),
    });
  }

  const measureUnits = new Map<number, MeasureUnitRow>();
  const portions: FoodPortionRow[] = [];
  for (const p of raw.foodPortions ?? []) {
    const gramWeight = finite(p.gramWeight);
    if (gramWeight === null || gramWeight <= 0) {
      warnings.push(`food ${fdcId}: portion ${p.id} has no positive gramWeight, skipped`);
      continue;
    }
    const unit = p.measureUnit;
    if (unit) {
      measureUnits.set(unit.id, {
        id: unit.id,
        name: unit.name,
        abbreviation: text(unit.abbreviation),
      });
    }
    portions.push({
      id: p.id,
      foodId: fdcId,
      amount: finite(p.amount) ?? finite(p.value) ?? 1,
      measureUnitId: unit?.id ?? null,
      modifier: text(p.modifier),
      portionDescription: text(p.portionDescription),
      gramWeight,
      sequenceNumber: finite(p.sequenceNumber),
      minYearAcquired: finite(p.minYearAcquired),
    });
  }

  return {
    food,
    nutrients: [...nutrients.values()],
    measureUnits: [...measureUnits.values()],
    foodNutrients: [...foodNutrients.values()],
    portions,
    warnings,
  };
}
