import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import type { FoodDetailDto } from './dto/food-detail.dto';
import { type FoodSearchResultDto, SearchFoodsQueryDto } from './dto/search-foods.dto';
import { FoodsService } from './foods.service';

@Controller('foods')
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  /** Fuzzy search by description, e.g. `GET /foods?q=greek yogurt&limit=20&offset=0`. */
  @Get()
  search(@Query() query: SearchFoodsQueryDto): Promise<FoodSearchResultDto> {
    return this.foods.search(query);
  }

  /** A food with all its nutrients (per 100 g), portions and resolved calories. */
  @Get(':fdcId')
  findOne(@Param('fdcId', ParseIntPipe) fdcId: number): Promise<FoodDetailDto> {
    return this.foods.findOne(fdcId);
  }
}
