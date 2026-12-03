import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type { FoodDetailDto } from './dto/food-detail.dto';
import { Food } from './entities/food.entity';
import { toFoodDetailDto } from './food-detail.mapper';

/** fdc_id is a Postgres `int`; anything outside this range can't exist. */
const MAX_INT4 = 2_147_483_647;

@Injectable()
export class FoodsService {
  constructor(@InjectRepository(Food) private readonly foods: Repository<Food>) {}

  async findOne(fdcId: number): Promise<FoodDetailDto> {
    const food =
      fdcId >= 1 && fdcId <= MAX_INT4
        ? await this.foods.findOne({
            where: { fdcId },
            relations: {
              category: true,
              nutrients: { nutrient: true },
              portions: { measureUnit: true },
            },
          })
        : null;
    if (!food) throw new NotFoundException(`Food ${fdcId} not found`);
    return toFoodDetailDto(food);
  }
}
