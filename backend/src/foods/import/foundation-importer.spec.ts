import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { Food } from '../entities/food.entity';
import { FoodCategory } from '../entities/food-category.entity';
import { FoodNutrient } from '../entities/food-nutrient.entity';
import { FoodPortion } from '../entities/food-portion.entity';
import { MeasureUnit } from '../entities/measure-unit.entity';
import { Nutrient } from '../entities/nutrient.entity';
import { importFoundationFoods } from './foundation-importer';
import type { FdcFoundationFood } from './foundation.types';

interface Insert {
  entity: EntityTarget<ObjectLiteral>;
  rows: ObjectLiteral[];
  conflict?: string[];
}

/** In-memory stand-in for the transaction manager; records every write. */
function fakeManager(opts: { storedFoodIds?: number[] } = {}) {
  const inserts: Insert[] = [];
  const deletes: { entity: unknown; where: unknown }[] = [];
  const categories = new Map<string, number>();
  const queries: unknown[][] = [];

  const tx = {
    query: jest.fn((_sql: string, params: unknown[]) => {
      queries.push(params);
      const description = params[0] as string;
      if (!categories.has(description)) categories.set(description, categories.size + 1);
      return Promise.resolve([]);
    }),
    find: jest.fn((entity: unknown) => {
      if (entity === FoodCategory) {
        return Promise.resolve([...categories].map(([description, id]) => ({ id, description })));
      }
      if (entity === Food) {
        return Promise.resolve((opts.storedFoodIds ?? []).map((fdcId) => ({ fdcId })));
      }
      throw new Error('unexpected find');
    }),
    delete: jest.fn((entity: unknown, where: unknown) => {
      deletes.push({ entity, where });
      return Promise.resolve({});
    }),
    createQueryBuilder: jest.fn(() => {
      const current: Insert = { entity: Food, rows: [] };
      const builder = {
        insert: () => builder,
        into: (entity: EntityTarget<ObjectLiteral>) => ((current.entity = entity), builder),
        values: (rows: ObjectLiteral[]) => ((current.rows = rows), builder),
        orUpdate: (_cols: string[], conflict: string[]) => ((current.conflict = conflict), builder),
        execute: () => (inserts.push({ ...current }), Promise.resolve({})),
      };
      return builder;
    }),
  };
  const manager = {
    transaction: jest.fn((work: (t: typeof tx) => Promise<unknown>) => work(tx)),
  } as unknown as EntityManager;

  const rowsFor = (entity: unknown) =>
    inserts.filter((i) => i.entity === entity).flatMap((i) => i.rows);
  return { manager, tx, inserts, deletes, queries, rowsFor };
}

const food = (fdcId: number, category: string, nutrientCount = 1): FdcFoundationFood => ({
  fdcId,
  description: `Food ${fdcId}`,
  foodCategory: { description: category },
  foodNutrients: Array.from({ length: nutrientCount }, (_, i) => ({
    nutrient: { id: 1000 + i, name: `N${i}`, unitName: 'g' },
    amount: i,
  })),
  foodPortions: [
    { id: fdcId * 10, amount: 1, gramWeight: 5, measureUnit: { id: 1000, name: 'cup' } },
  ],
});

describe('importFoundationFoods', () => {
  it('writes every table inside one transaction and returns a summary', async () => {
    const db = fakeManager({ storedFoodIds: [999] });
    const summary = await importFoundationFoods(db.manager, {
      FoundationFoods: [food(1, 'Dairy'), food(2, 'Fats', 2), food(3, 'Dairy')],
    });

    expect(db.manager.transaction).toHaveBeenCalledTimes(1);
    expect(summary).toEqual({
      foods: 3,
      nutrients: 2,
      measureUnits: 1,
      categories: 2,
      foodNutrients: 4,
      portions: 3,
      staleFoodIds: [999],
      warnings: [],
    });
    expect(db.rowsFor(Nutrient)).toHaveLength(2);
    expect(db.rowsFor(MeasureUnit)).toEqual([{ id: 1000, name: 'cup', abbreviation: null }]);
  });

  it('links foods to category ids looked up by description', async () => {
    const db = fakeManager();
    await importFoundationFoods(db.manager, [food(1, 'Dairy'), food(2, 'Fats'), food(3, 'Dairy')]);

    expect(db.queries).toEqual([
      ['Dairy', null],
      ['Fats', null],
    ]);
    const foods = db.rowsFor(Food) as { fdcId: number; categoryId: number | null }[];
    expect(foods.map((f) => [f.fdcId, f.categoryId])).toEqual([
      [1, 1],
      [2, 2],
      [3, 1],
    ]);
    expect(foods[0]).not.toHaveProperty('categoryDescription');
  });

  it('replaces nutrients and portions of the imported foods only', async () => {
    const db = fakeManager();
    await importFoundationFoods(db.manager, [food(1, 'Dairy'), food(2, 'Dairy')]);

    expect(db.deletes.map((d) => d.entity)).toEqual([FoodNutrient, FoodPortion]);
    for (const { where } of db.deletes) {
      expect(where).toMatchObject({ foodId: { _type: 'in', _value: [1, 2] } });
    }
    const portionInserts = db.inserts.filter((i) => i.entity === FoodPortion);
    expect(portionInserts.every((i) => i.conflict?.join() === 'id')).toBe(true);
  });

  it('upserts foods by fdc_id', async () => {
    const db = fakeManager();
    await importFoundationFoods(db.manager, [food(1, 'Dairy')]);
    expect(db.inserts.find((i) => i.entity === Food)?.conflict).toEqual(['fdc_id']);
  });

  it('splits large inserts into chunks of 1000 rows', async () => {
    const db = fakeManager();
    await importFoundationFoods(db.manager, [food(1, 'Dairy', 1500), food(2, 'Dairy', 1000)]);

    const chunks = db.inserts.filter((i) => i.entity === FoodNutrient).map((i) => i.rows.length);
    expect(chunks).toEqual([1000, 1000, 500]);
  });

  it('collects mapper warnings', async () => {
    const db = fakeManager();
    const noAmount: FdcFoundationFood = {
      fdcId: 7,
      description: 'x',
      foodNutrients: [{ nutrient: { id: 1104, name: 'Vitamin A', unitName: 'IU' } }],
    };
    const summary = await importFoundationFoods(db.manager, [noAmount]);
    expect(summary.warnings).toEqual(['food 7: nutrient 1104 (Vitamin A) has no amount, skipped']);
  });

  it('rejects a file that repeats an fdcId, before touching the database', async () => {
    const db = fakeManager();
    await expect(
      importFoundationFoods(db.manager, [food(1, 'Dairy'), food(1, 'Dairy')]),
    ).rejects.toThrow(/same fdcId/);
    expect(db.manager.transaction).not.toHaveBeenCalled();
  });
});
