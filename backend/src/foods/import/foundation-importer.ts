import { In, Not, type EntityManager, type ObjectLiteral, type EntityTarget } from 'typeorm';
import { Food } from '../entities/food.entity';
import { FoodCategory } from '../entities/food-category.entity';
import { FoodNutrient } from '../entities/food-nutrient.entity';
import { FoodPortion } from '../entities/food-portion.entity';
import { MeasureUnit } from '../entities/measure-unit.entity';
import { Nutrient } from '../entities/nutrient.entity';
import { extractFoundationFoods, mapFoundationFood, type MappedFood } from './map-foundation-food';

export interface ImportSummary {
  foods: number;
  nutrients: number;
  measureUnits: number;
  categories: number;
  foodNutrients: number;
  portions: number;
  /** fdc_ids already in the database that this file no longer contains (left untouched). */
  staleFoodIds: number[];
  warnings: string[];
}

/** Rows per INSERT; keeps every statement well under Postgres' 65535-parameter limit. */
const CHUNK_SIZE = 1000;

/**
 * Loads a USDA Foundation Foods download into the database in a single transaction.
 * Re-running with a newer release is safe: reference rows and foods are upserted, and each
 * imported food's nutrients and portions are replaced wholesale.
 */
export async function importFoundationFoods(
  manager: EntityManager,
  json: unknown,
): Promise<ImportSummary> {
  const mapped = extractFoundationFoods(json).map(mapFoundationFood);

  const nutrients = dedupeById(mapped.flatMap((m) => m.nutrients));
  const measureUnits = dedupeById(mapped.flatMap((m) => m.measureUnits));
  const categories = collectCategories(mapped);
  const foodIds = mapped.map((m) => m.food.fdcId);
  if (new Set(foodIds).size !== foodIds.length) {
    throw new Error('The file lists the same fdcId more than once');
  }

  return manager.transaction(async (tx) => {
    await upsert(tx, Nutrient, nutrients, ['number', 'name', 'unit_name', 'rank'], ['id']);
    await upsert(tx, MeasureUnit, measureUnits, ['name', 'abbreviation'], ['id']);
    await upsertCategories(tx, categories);

    const categoryIds = new Map(
      (await tx.find(FoodCategory)).map((c) => [c.description, c.id] as const),
    );
    const foods = mapped.map(({ food }) => {
      const { categoryDescription, categoryCode: _code, ...rest } = food;
      return {
        ...rest,
        categoryId: categoryDescription ? (categoryIds.get(categoryDescription) ?? null) : null,
      };
    });
    await upsert(
      tx,
      Food,
      foods,
      [
        'description',
        'category_id',
        'ndb_number',
        'publication_date',
        'is_historical_reference',
        'protein_conversion_factor',
        'calorie_factor_protein',
        'calorie_factor_fat',
        'calorie_factor_carbohydrate',
      ],
      ['fdc_id'],
    );

    const foodNutrients = mapped.flatMap((m) => m.foodNutrients);
    const portions = mapped.flatMap((m) => m.portions);
    await tx.delete(FoodNutrient, { foodId: In(foodIds) });
    await tx.delete(FoodPortion, { foodId: In(foodIds) });
    await insert(tx, FoodNutrient, foodNutrients);
    // Upsert, not insert: portion ids are global, so one that USDA moved off a food missing
    // from this file (left in place as stale) moves with it instead of failing the import.
    await upsert(
      tx,
      FoodPortion,
      portions,
      [
        'food_id',
        'amount',
        'measure_unit_id',
        'modifier',
        'portion_description',
        'gram_weight',
        'sequence_number',
        'min_year_acquired',
      ],
      ['id'],
    );

    const stale = await tx.find(Food, {
      select: { fdcId: true },
      where: { fdcId: Not(In(foodIds)) },
    });

    return {
      foods: foods.length,
      nutrients: nutrients.length,
      measureUnits: measureUnits.length,
      categories: categories.length,
      foodNutrients: foodNutrients.length,
      portions: portions.length,
      staleFoodIds: stale.map((f) => f.fdcId),
      warnings: mapped.flatMap((m) => m.warnings),
    };
  });
}

function dedupeById<T extends { id: number }>(rows: T[]): T[] {
  return [...new Map(rows.map((r) => [r.id, r] as const)).values()];
}

function collectCategories(mapped: MappedFood[]): { description: string; code: string | null }[] {
  const byDescription = new Map<string, string | null>();
  for (const { food } of mapped) {
    if (!food.categoryDescription) continue;
    const known = byDescription.get(food.categoryDescription);
    byDescription.set(food.categoryDescription, known ?? food.categoryCode);
  }
  return [...byDescription].map(([description, code]) => ({ description, code }));
}

/** Upsert by description, keeping a stored code when the file omits it. */
async function upsertCategories(
  tx: EntityManager,
  categories: { description: string; code: string | null }[],
): Promise<void> {
  for (const { description, code } of categories) {
    await tx.query(
      `INSERT INTO "food_categories" ("description", "code") VALUES ($1, $2)
       ON CONFLICT ("description") DO UPDATE
       SET "code" = COALESCE(EXCLUDED."code", "food_categories"."code")`,
      [description, code],
    );
  }
}

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) out.push(rows.slice(i, i + CHUNK_SIZE));
  return out;
}

async function insert<E extends ObjectLiteral>(
  tx: EntityManager,
  entity: EntityTarget<E>,
  rows: object[],
): Promise<void> {
  for (const chunk of chunks(rows)) {
    await tx.createQueryBuilder().insert().into(entity).values(chunk).execute();
  }
}

async function upsert<E extends ObjectLiteral>(
  tx: EntityManager,
  entity: EntityTarget<E>,
  rows: object[],
  updateColumns: string[],
  conflictColumns: string[],
): Promise<void> {
  for (const chunk of chunks(rows)) {
    await tx
      .createQueryBuilder()
      .insert()
      .into(entity)
      .values(chunk)
      .orUpdate(updateColumns, conflictColumns)
      .execute();
  }
}
