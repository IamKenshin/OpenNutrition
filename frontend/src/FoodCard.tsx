import type { FoodDetail } from './api.ts';

const grams = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const kcal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

/**
 * No food has a negative amount of a nutrient, but USDA data can contain one: carbohydrate
 * "by difference" is 100 g minus the other components, so lab rounding can push it below
 * zero (raw chicken breast: -0.4 g). Show those as 0.
 */
function nonNegative(value: number): number {
  return Math.max(0, value);
}

function Macro({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="macro">
      <span className="macro-value">
        {value === null ? '—' : `${grams.format(nonNegative(value))} g`}
      </span>
      <span className="macro-label">{label}</span>
    </div>
  );
}

/** One food's calories and macros, per 100 g. */
export function FoodCard({ food }: { food: FoodDetail }) {
  return (
    <article className="food-card" aria-labelledby={`food-name-${food.fdcId}`}>
      {/* Three rows (header, calories, macros) that line up across cards; see .food-card. */}
      <header>
        <h2 id={`food-name-${food.fdcId}`} className="food-name">
          {food.description}
        </h2>
        {food.category && <p className="food-category">{food.category}</p>}
      </header>

      <div>
        {food.energy ? (
          <div className="calories">
            <span className="calories-value">{kcal.format(nonNegative(food.energy.kcal))}</span>
            <span className="calories-unit">kcal</span>
          </div>
        ) : (
          <p className="calories calories-missing">No calorie data</p>
        )}
        <p className="per-100g">per 100 g</p>
      </div>

      <div className="macros">
        <Macro label="Protein" value={food.macros.proteinG} />
        <Macro label="Carbs" value={food.macros.carbohydrateG} />
        <Macro label="Fat" value={food.macros.fatG} />
      </div>
    </article>
  );
}
