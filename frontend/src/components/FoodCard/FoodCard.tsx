import type { FoodDetail } from '../../api.ts';
import { formatKcal } from './format.ts';
import { MacroTile } from './MacroTile.tsx';
import styles from './FoodCard.module.scss';

/**
 * One food's calories and macros, per 100 g.
 *
 * The card has exactly three children (header, calories, macros). Inside a FoodCardGrid they
 * become rows shared with the other cards (CSS subgrid), so they line up across a row of cards.
 */
export function FoodCard({ food }: { food: FoodDetail }) {
  const nameId = `food-name-${food.fdcId}`;

  return (
    <article className={styles.card} aria-labelledby={nameId}>
      <header>
        <h2 id={nameId} className={styles.name}>
          {food.description}
        </h2>
        {food.category && <p className={styles.category}>{food.category}</p>}
      </header>

      <div>
        {food.energy ? (
          <div className={styles.calories}>
            <span className={styles.caloriesValue}>{formatKcal(food.energy.kcal)}</span>
            <span className={styles.caloriesUnit}>kcal</span>
          </div>
        ) : (
          <p className={`${styles.calories} ${styles.caloriesMissing}`}>No calorie data</p>
        )}
        <p className={styles.per100g}>per 100 g</p>
      </div>

      <div className={styles.macros}>
        <MacroTile label="Protein" grams={food.macros.proteinG} />
        <MacroTile label="Carbs" grams={food.macros.carbohydrateG} />
        <MacroTile label="Fat" grams={food.macros.fatG} />
      </div>
    </article>
  );
}
