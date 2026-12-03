import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import type { FoodDetailDto } from './dto/food-detail.dto';
import { FoodsService } from './foods.service';

@Controller('foods')
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  /** A food with all its nutrients (per 100 g), portions and resolved calories. */
  @Get(':fdcId')
  findOne(@Param('fdcId', ParseIntPipe) fdcId: number): Promise<FoodDetailDto> {
    return this.foods.findOne(fdcId);
  }
}
