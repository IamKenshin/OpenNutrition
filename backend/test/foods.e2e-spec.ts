import type { INestApplication } from '@nestjs/common';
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
import { FoodsModule } from '../src/foods/foods.module';
import { coconutOil } from './fixtures/coconut-oil';

// Real FoodsModule routing and pipes over HTTP, with every repository stubbed so no
// Postgres is needed.
describe('GET /foods/:fdcId (e2e)', () => {
  let app: INestApplication<App>;
  const foodRepo = { findOne: jest.fn() };

  beforeAll(async () => {
    let builder = Test.createTestingModule({ imports: [FoodsModule] })
      .overrideProvider(getRepositoryToken(Food))
      .useValue(foodRepo);
    for (const entity of [FoodCategory, FoodNutrient, FoodPortion, MeasureUnit, Nutrient]) {
      builder = builder.overrideProvider(getRepositoryToken(entity)).useValue({});
    }
    app = (await builder.compile()).createNestApplication({ logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => foodRepo.findOne.mockReset());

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
