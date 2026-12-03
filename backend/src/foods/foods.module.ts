import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Food } from './entities/food.entity';
import { FoodCategory } from './entities/food-category.entity';
import { FoodNutrient } from './entities/food-nutrient.entity';
import { FoodPortion } from './entities/food-portion.entity';
import { MeasureUnit } from './entities/measure-unit.entity';
import { Nutrient } from './entities/nutrient.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Food,
      FoodCategory,
      FoodNutrient,
      FoodPortion,
      MeasureUnit,
      Nutrient,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class FoodsModule {}
