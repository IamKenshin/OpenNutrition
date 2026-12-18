import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn } from 'typeorm';
import { FoodCategory } from './food-category.entity';
import { FoodNutrient } from './food-nutrient.entity';
import { FoodPortion } from './food-portion.entity';

/** A USDA FDC Foundation food. Nutrient amounts in `nutrients` are per 100 g. */
@Entity('foods')
export class Food {
  /** FDC `fdcId`. */
  @PrimaryColumn({ name: 'fdc_id', type: 'int' })
  fdcId: number;

  /**
   * Trigram GIN index for fuzzy search. TypeORM can't express the operator class, so the
   * index is created by hand in the migration and `synchronize: false` keeps
   * `migration:generate` from dropping it.
   */
  @Index('IDX_foods_description_trgm', { synchronize: false })
  @Column({ type: 'text' })
  description: string;

  @Index('IDX_foods_category_id')
  @Column({ name: 'category_id', type: 'int', nullable: true })
  categoryId: number | null;

  @ManyToOne(() => FoodCategory, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category?: FoodCategory | null;

  /** Legacy SR NDB number, links back to SR Legacy. */
  @Column({ name: 'ndb_number', type: 'int', nullable: true })
  ndbNumber: number | null;

  @Column({ name: 'publication_date', type: 'date', nullable: true })
  publicationDate: string | null;

  @Column({ name: 'is_historical_reference', type: 'boolean', default: false })
  isHistoricalReference: boolean;

  /** Nitrogen-to-protein factor (e.g. 6.38 for dairy). */
  @Column({ name: 'protein_conversion_factor', type: 'double precision', nullable: true })
  proteinConversionFactor: number | null;

  /** Atwater-specific kcal/g factors used to compute this food's energy. */
  @Column({ name: 'calorie_factor_protein', type: 'double precision', nullable: true })
  calorieFactorProtein: number | null;

  @Column({ name: 'calorie_factor_fat', type: 'double precision', nullable: true })
  calorieFactorFat: number | null;

  @Column({ name: 'calorie_factor_carbohydrate', type: 'double precision', nullable: true })
  calorieFactorCarbohydrate: number | null;

  @OneToMany(() => FoodNutrient, (fn) => fn.food)
  nutrients?: FoodNutrient[];

  @OneToMany(() => FoodPortion, (p) => p.food)
  portions?: FoodPortion[];
}
