import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import type { FoodDetailDto } from './dto/food-detail.dto';
import type { FoodSearchResultDto, SearchFoodsQueryDto } from './dto/search-foods.dto';
import { ENERGY_KCAL_NUTRIENT_IDS, resolveEnergyKcal } from './energy';
import { Food } from './entities/food.entity';
import { FoodNutrient } from './entities/food-nutrient.entity';
import { toFoodDetailDto } from './food-detail.mapper';
import {
  likePrefix,
  SEARCH_COUNT_SQL,
  SEARCH_PAGE_SQL,
  searchWords,
  SET_THRESHOLD_SQL,
  WORD_SIMILARITY_THRESHOLD,
} from './food-search';

interface SearchRow {
  fdcId: number;
  description: string;
  category: string | null;
}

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

  async search({ q, limit, offset }: SearchFoodsQueryDto): Promise<FoodSearchResultDto> {
    const words = searchWords(q);
    const [firstWord] = words;
    if (firstWord === undefined) return { items: [], total: 0, limit, offset };

    return this.foods.manager.transaction(async (tx) => {
      await tx.query(SET_THRESHOLD_SQL, [String(WORD_SIMILARITY_THRESHOLD)]);
      const rows = await tx.query<SearchRow[]>(SEARCH_PAGE_SQL, [
        words,
        likePrefix(firstWord),
        q,
        limit,
        offset,
        firstWord,
      ]);
      const [{ total }] = await tx.query<[{ total: number }]>(SEARCH_COUNT_SQL, [words, firstWord]);

      const energyRows =
        rows.length === 0
          ? []
          : await tx.find(FoodNutrient, {
              select: { foodId: true, nutrientId: true, amount: true },
              where: {
                foodId: In(rows.map((r) => r.fdcId)),
                nutrientId: In([...ENERGY_KCAL_NUTRIENT_IDS]),
              },
            });

      return {
        items: rows.map((r) => ({
          fdcId: r.fdcId,
          description: r.description,
          category: r.category,
          energyKcal:
            resolveEnergyKcal(energyRows.filter((e) => e.foodId === r.fdcId))?.amount ?? null,
        })),
        total,
        limit,
        offset,
      };
    });
  }
}
