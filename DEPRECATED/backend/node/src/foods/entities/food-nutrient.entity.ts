import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Food } from './food.entity';
import { Nutrient } from './nutrient.entity';

/** Amount of one nutrient in one food, per 100 g, with USDA lab provenance. */
@Entity('food_nutrients')
export class FoodNutrient {
  @PrimaryColumn({ name: 'food_id', type: 'int' })
  foodId: number;

  @Index('IDX_food_nutrients_nutrient_id')
  @PrimaryColumn({ name: 'nutrient_id', type: 'int' })
  nutrientId: number;

  @ManyToOne(() => Food, (food) => food.nutrients, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'food_id' })
  food?: Food;

  @ManyToOne(() => Nutrient, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'nutrient_id' })
  nutrient?: Nutrient;

  /** Per 100 g, in the nutrient's `unit_name`. */
  @Column({ type: 'double precision' })
  amount: number;

  @Column({ type: 'double precision', nullable: true })
  min: number | null;

  @Column({ type: 'double precision', nullable: true })
  max: number | null;

  @Column({ type: 'double precision', nullable: true })
  median: number | null;

  /** Number of analytical samples behind `amount`. */
  @Column({ name: 'data_points', type: 'int', nullable: true })
  dataPoints: number | null;

  /** FDC derivation code: A = analytical, NC = calculated, AS = summed, ... */
  @Column({ name: 'derivation_code', type: 'text', nullable: true })
  derivationCode: string | null;
}
