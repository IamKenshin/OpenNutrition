import { Column, Entity, PrimaryColumn } from 'typeorm';

/** USDA FDC household measure unit (e.g. 1001 = tablespoon). */
@Entity('measure_units')
export class MeasureUnit {
  /** FDC `measureUnit.id`. */
  @PrimaryColumn({ type: 'int' })
  id: number;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text', nullable: true })
  abbreviation: string | null;
}
