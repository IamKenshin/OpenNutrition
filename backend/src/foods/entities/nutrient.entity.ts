import { Column, Entity, PrimaryColumn } from 'typeorm';

/** USDA FDC nutrient definition (e.g. 1003 = Protein, 1008 = Energy in kcal). */
@Entity('nutrients')
export class Nutrient {
  /** FDC `nutrient.id`. */
  @PrimaryColumn({ type: 'int' })
  id: number;

  /** Legacy SR nutrient number. Text, because values like "269.3" occur. */
  @Column({ type: 'text', nullable: true })
  number: string | null;

  @Column({ type: 'text' })
  name: string;

  /** g, mg, µg, kcal, kJ, IU. */
  @Column({ name: 'unit_name', type: 'text' })
  unitName: string;

  /** USDA display order; lower sorts first. */
  @Column({ type: 'int', nullable: true })
  rank: number | null;
}
