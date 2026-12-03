import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Food } from './entities/food.entity';
import { FoodsService } from './foods.service';
import { coconutOil } from '../../test/fixtures/coconut-oil';

describe('FoodsService', () => {
  let service: FoodsService;
  const repo = { findOne: jest.fn() };

  beforeEach(async () => {
    repo.findOne.mockReset();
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
});
