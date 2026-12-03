import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

/** Query string of `GET /foods`. */
export class SearchFoodsQueryDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  q: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  offset: number = 0;
}

/** Response body of `GET /foods`. */
export interface FoodSearchResultDto {
  items: FoodSummaryDto[];
  /** Matches across all pages. */
  total: number;
  limit: number;
  offset: number;
}

export interface FoodSummaryDto {
  fdcId: number;
  description: string;
  category: string | null;
  /** kcal per 100 g, by the same rule as the food detail; null when USDA reports none. */
  energyKcal: number | null;
}
