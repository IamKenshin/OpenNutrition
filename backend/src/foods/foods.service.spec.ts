import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Food } from './entities/food.entity';
import { FoodNutrient } from './entities/food-nutrient.entity';
import { SEARCH_COUNT_SQL, SEARCH_PAGE_SQL, SET_THRESHOLD_SQL } from './food-search';
import { FoodsService } from './foods.service';
import { coconutOil } from '../../test/fixtures/coconut-oil';

describe('FoodsService', () => {
  let service: FoodsService;
  const tx = { query: jest.fn(), find: jest.fn() };
  const repo = {
    findOne: jest.fn(),
    manager: { transaction: jest.fn((work: (t: typeof tx) => unknown) => work(tx)) },
  };

  beforeEach(async () => {
    repo.findOne.mockReset();
    repo.manager.transaction.mockClear();
    tx.query.mockReset();
    tx.find.mockReset();
    const moduleRef = await Test.createTestingModule({
      providers: [FoodsService, { provide: getRepositoryToken(Food), useValue: repo }],
    }).compile();
    service = moduleRef.get(FoodsService);
  });

  it('loads the food with every relation the response needs', async () => {
    repo.findOne.mockResolvedValue(coconutOil());
    await service.findOne(330458);
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { fdcId: 330458 },
      relations: { category: true, nutrients: { nutrient: true }, portions: { measureUnit: true } },
    });
  });

  it('shapes the food detail', async () => {
    repo.findOne.mockResolvedValue(coconutOil());
    const food = await service.findOne(330458);

    expect(food).toMatchObject({
      fdcId: 330458,
      description: 'Oil, coconut',
      category: 'Fats and Oils',
      ndbNumber: 4047,
      publicationDate: '2019-04-01',
      energy: { kcal: 833, nutrientId: 1008, nutrientName: 'Energy' },
      macros: { proteinG: null, fatG: 99.1, carbohydrateG: null },
      conversionFactors: {
        protein: 6.25,
        calorie: { protein: 3.47, fat: 8.37, carbohydrate: 4.07 },
      },
    });
    expect(food.nutrients[2]).toEqual({
      id: 1004,
      number: null,
      name: 'Total lipid (fat)',
      unit: 'g',
      amount: 99.1,
      min: 98.6,
      max: 99.4,
      median: 99.1,
      dataPoints: 6,
      derivationCode: 'A',
    });
  });

  it('orders nutrients by USDA rank, unranked last', async () => {
    repo.findOne.mockResolvedValue(coconutOil());
    const { nutrients } = await service.findOne(330458);
    expect(nutrients.map((n) => n.id)).toEqual([1008, 1062, 1004, 9999]);
  });

  it('orders portions by sequence number and keeps unitless ones', async () => {
    repo.findOne.mockResolvedValue(coconutOil());
    const { portions } = await service.findOne(330458);
    expect(portions).toEqual([
      {
        id: 119748,
        amount: 1,
        unit: { id: 1001, name: 'tablespoon', abbreviation: 'tbsp' },
        modifier: 'liquid oil',
        description: null,
        gramWeight: 11.6,
      },
      { id: 2, amount: 1, unit: null, modifier: null, description: 'shredded', gramWeight: 5 },
    ]);
  });

  it('reports null energy when the food has no kcal value', async () => {
    const salt = { ...coconutOil(), nutrients: [], portions: [], category: undefined };
    repo.findOne.mockResolvedValue(salt);
    const food = await service.findOne(330458);
    expect(food.energy).toBeNull();
    expect(food.category).toBeNull();
  });

  it('throws NotFound for an unknown food', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne(1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([0, -5, 2_147_483_648])(
    'throws NotFound for out-of-range id %d without querying',
    async (id) => {
      await expect(service.findOne(id)).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.findOne).not.toHaveBeenCalled();
    },
  );

  describe('search', () => {
    const page = [
      { fdcId: 330137, description: 'Yogurt, Greek, plain, nonfat', category: 'Dairy' },
      { fdcId: 2346404, description: 'Sweet potatoes, raw', category: null },
      { fdcId: 746775, description: 'Salt, table, iodized', category: 'Spices' },
    ];

    function respond(rows: unknown[], total: number, energy: object[]) {
      tx.query.mockImplementation((sql: string) => {
        if (sql === SET_THRESHOLD_SQL) return Promise.resolve([]);
        if (sql === SEARCH_PAGE_SQL) return Promise.resolve(rows);
        if (sql === SEARCH_COUNT_SQL) return Promise.resolve([{ total }]);
        throw new Error(`unexpected SQL: ${sql}`);
      });
      tx.find.mockResolvedValue(energy);
    }

    it('returns a page of summaries with calories by the detail rule', async () => {
      respond(page, 42, [
        { foodId: 330137, nutrientId: 1008, amount: 61 },
        { foodId: 2346404, nutrientId: 2047, amount: 85.6 },
        { foodId: 2346404, nutrientId: 2048, amount: 77.4 },
      ]);

      const result = await service.search({ q: 'Greek, yogurt', limit: 3, offset: 6 });

      expect(result).toEqual({
        items: [
          {
            fdcId: 330137,
            description: 'Yogurt, Greek, plain, nonfat',
            category: 'Dairy',
            energyKcal: 61,
          },
          { fdcId: 2346404, description: 'Sweet potatoes, raw', category: null, energyKcal: 77.4 },
          {
            fdcId: 746775,
            description: 'Salt, table, iodized',
            category: 'Spices',
            energyKcal: null,
          },
        ],
        total: 42,
        limit: 3,
        offset: 6,
      });
    });

    it('runs inside one transaction with the threshold and query parameters', async () => {
      respond(page, 3, []);
      await service.search({ q: 'Greek, yo_gurt', limit: 3, offset: 6 });

      expect(repo.manager.transaction).toHaveBeenCalledTimes(1);
      expect(tx.query).toHaveBeenNthCalledWith(1, SET_THRESHOLD_SQL, ['0.5']);
      expect(tx.query).toHaveBeenCalledWith(SEARCH_PAGE_SQL, [
        ['greek', 'yo_gurt'],
        'greek%',
        'Greek, yo_gurt',
        3,
        6,
        'greek',
      ]);
      expect(tx.query).toHaveBeenCalledWith(SEARCH_COUNT_SQL, [['greek', 'yo_gurt'], 'greek']);
      expect(tx.find).toHaveBeenCalledWith(FoodNutrient, {
        select: { foodId: true, nutrientId: true, amount: true },
        where: {
          foodId: expect.objectContaining({ _value: [330137, 2346404, 746775] }),
          nutrientId: expect.objectContaining({ _value: [1008, 2048, 2047] }),
        },
      });
    });

    it('skips the energy lookup for an empty page', async () => {
      respond([], 0, []);
      const result = await service.search({ q: 'zzzz', limit: 20, offset: 0 });
      expect(result).toEqual({ items: [], total: 0, limit: 20, offset: 0 });
      expect(tx.find).not.toHaveBeenCalled();
    });

    it('returns nothing without querying when the query has no words', async () => {
      const result = await service.search({ q: ', ,', limit: 20, offset: 0 });
      expect(result.items).toEqual([]);
      expect(repo.manager.transaction).not.toHaveBeenCalled();
    });
  });
});
