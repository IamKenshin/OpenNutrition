import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Food } from '../src/foods/entities/food.entity';
import { FoodCategory } from '../src/foods/entities/food-category.entity';
import { FoodNutrient } from '../src/foods/entities/food-nutrient.entity';
import { FoodPortion } from '../src/foods/entities/food-portion.entity';
import { MeasureUnit } from '../src/foods/entities/measure-unit.entity';
import { Nutrient } from '../src/foods/entities/nutrient.entity';
import { SEARCH_COUNT_SQL, SEARCH_PAGE_SQL, searchPageParams } from '../src/foods/food-search';
import { FoodsModule } from '../src/foods/foods.module';
import { coconutOil } from './fixtures/coconut-oil';

// Real FoodsModule routing and pipes over HTTP, with every repository stubbed so no
// Postgres is needed.
describe('foods API (e2e)', () => {
  let app: INestApplication<App>;
  const tx = { query: jest.fn(), find: jest.fn() };
  const foodRepo = {
    findOne: jest.fn(),
    manager: { transaction: jest.fn((work: (t: typeof tx) => unknown) => work(tx)) },
  };

  beforeAll(async () => {
    let builder = Test.createTestingModule({ imports: [FoodsModule] })
      .overrideProvider(getRepositoryToken(Food))
      .useValue(foodRepo);
    for (const entity of [FoodCategory, FoodNutrient, FoodPortion, MeasureUnit, Nutrient]) {
      builder = builder.overrideProvider(getRepositoryToken(entity)).useValue({});
    }
    app = (await builder.compile()).createNestApplication({ logger: false });
    // Same pipe as main.ts.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    foodRepo.findOne.mockReset();
    foodRepo.manager.transaction.mockClear();
    tx.query.mockReset();
    tx.find.mockReset();
  });

  describe('GET /foods', () => {
    it('returns matches with paging defaults', async () => {
      tx.query.mockImplementation((sql: string) =>
        Promise.resolve(
          sql === SEARCH_COUNT_SQL
            ? [{ total: 1 }]
            : sql === SEARCH_PAGE_SQL
              ? [{ fdcId: 330458, description: 'Oil, coconut', category: 'Fats and Oils' }]
              : [],
        ),
      );
      tx.find.mockResolvedValue([{ foodId: 330458, nutrientId: 1008, amount: 833 }]);

      const res = await request(app.getHttpServer())
        .get('/foods')
        .query({ q: '  coconut oil ' })
        .expect(200);

      expect(res.body).toEqual({
        items: [
          {
            fdcId: 330458,
            description: 'Oil, coconut',
            category: 'Fats and Oils',
            energyKcal: 833,
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      });
      expect(tx.query).toHaveBeenCalledWith(
        SEARCH_PAGE_SQL,
        searchPageParams(['coconut', 'oil'], 'coconut oil', 20, 0),
      );
    });

    it.each([
      [{}, /q must be a string/],
      [{ q: 'a' }, /q must be longer than or equal to 2/],
      [{ q: 'x'.repeat(101) }, /shorter than or equal to 100/],
      [{ q: 'rice', limit: '0' }, /limit must not be less than 1/],
      [{ q: 'rice', limit: '51' }, /limit must not be greater than 50/],
      [{ q: 'rice', limit: '2.5' }, /limit must be an integer/],
      [{ q: 'rice', offset: '-1' }, /offset must not be less than 0/],
      [{ q: 'rice', sort: 'name' }, /property sort should not exist/],
    ])('rejects %j with 400', async (query, message) => {
      const res = await request(app.getHttpServer()).get('/foods').query(query).expect(400);
      expect((res.body as { message: string[] }).message.join('; ')).toMatch(message);
      expect(foodRepo.manager.transaction).not.toHaveBeenCalled();
    });
  });

  it('returns the food detail', async () => {
    foodRepo.findOne.mockResolvedValue(coconutOil());

    const res = await request(app.getHttpServer()).get('/foods/330458').expect(200);

    expect(res.body).toMatchObject({
      fdcId: 330458,
      description: 'Oil, coconut',
      energy: { kcal: 833, nutrientId: 1008 },
      portions: [{ gramWeight: 11.6, unit: { name: 'tablespoon' } }, { gramWeight: 5 }],
    });
    expect(foodRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { fdcId: 330458 } }),
    );
  });

  it('returns 404 for an unknown food', async () => {
    foodRepo.findOne.mockResolvedValue(null);
    const res = await request(app.getHttpServer()).get('/foods/1').expect(404);
    expect(res.body).toMatchObject({ message: 'Food 1 not found' });
  });

  it('returns 400 for a non-numeric id', async () => {
    await request(app.getHttpServer()).get('/foods/abc').expect(400);
    expect(foodRepo.findOne).not.toHaveBeenCalled();
  });
});
