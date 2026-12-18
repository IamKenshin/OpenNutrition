import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Food } from './food.entity';
import { MeasureUnit } from './measure-unit.entity';

/** A household measure for a food, e.g. "1 container (5.3 oz) = 150 g". */
@Entity('food_portions')
@Check('CHK_food_portions_gram_weight_positive', '"gram_weight" > 0')
export class FoodPortion {
  /** FDC `foodPortions[].id`. */
  @PrimaryColumn({ type: 'int' })
  id: number;

  @Index('IDX_food_portions_food_id')
  @Column({ name: 'food_id', type: 'int' })
  foodId: number;

  @ManyToOne(() => Food, (food) => food.portions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'food_id' })
  food?: Food;

  /** How many of the unit, e.g. the "1" in "1 tbsp". */
  @Column({ type: 'double precision' })
  amount: number;

  @Column({ name: 'measure_unit_id', type: 'int', nullable: true })
  measureUnitId: number | null;

  @ManyToOne(() => MeasureUnit, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'measure_unit_id' })
  measureUnit?: MeasureUnit | null;

  /** Free-text qualifier, e.g. "5.3 oz", "liquid oil". */
  @Column({ type: 'text', nullable: true })
  modifier: string | null;

  /** Free-text description used when the unit is "undetermined". */
  @Column({ name: 'portion_description', type: 'text', nullable: true })
  portionDescription: string | null;

  @Column({ name: 'gram_weight', type: 'double precision' })
  gramWeight: number;

  @Column({ name: 'sequence_number', type: 'int', nullable: true })
  sequenceNumber: number | null;

  @Column({ name: 'min_year_acquired', type: 'int', nullable: true })
  minYearAcquired: number | null;
}
