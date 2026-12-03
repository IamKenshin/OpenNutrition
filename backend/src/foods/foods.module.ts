import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Food } from './entities/food.entity';
import { FoodCategory } from './entities/food-category.entity';
import { FoodNutrient } from './entities/food-nutrient.entity';
import { FoodPortion } from './entities/food-portion.entity';
import { MeasureUnit } from './entities/measure-unit.entity';
import { Nutrient } from './entities/nutrient.entity';
import { FoodsController } from './foods.controller';
import { FoodsService } from './foods.service';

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
  controllers: [FoodsController],
  providers: [FoodsService],
  exports: [TypeOrmModule, FoodsService],
})
export class FoodsModule {}
