import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * USDA food category (e.g. "Dairy and Egg Products").
 * Foundation foods carry only the description at the top level, so it is the natural key
 * and the id is our own.
 */
@Entity('food_categories')
export class FoodCategory {
  @PrimaryGeneratedColumn('identity', { generatedIdentity: 'ALWAYS' })
  id: number;

  /** FDC category code (e.g. "0100") when the source provides it. */
  @Column({ type: 'text', nullable: true })
  code: string | null;

  @Column({ type: 'text', unique: true })
  description: string;
}
