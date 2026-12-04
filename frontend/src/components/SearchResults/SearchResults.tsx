import type { FoodSearchState } from '../../hooks/useFoodSearch.ts';
import { FoodCard } from '../FoodCard/FoodCard.tsx';
import { FoodCardGrid } from '../FoodCard/FoodCardGrid.tsx';
import styles from './SearchResults.module.scss';

/** Status messages and result cards for one search. Announced to screen readers. */
export function SearchResults({ state }: { state: FoodSearchState }) {
  return (
    <section className={styles.results} aria-live="polite">
      {state.status === 'loading' && <p className={styles.status}>Searching…</p>}
      {state.status === 'empty' && (
        <p className={styles.status}>No foods match “{state.query}”. Try another name.</p>
      )}
      {state.status === 'error' && (
        <p className={`${styles.status} ${styles.error}`} role="alert">
          {state.message}
        </p>
      )}
      {state.status === 'found' && (
        <>
          <FoodCardGrid>
            {state.foods.map((food) => (
              <FoodCard key={food.fdcId} food={food} />
            ))}
          </FoodCardGrid>
          {state.failed > 0 && (
            <p className={`${styles.status} ${styles.error}`} role="alert">
              {state.failed === 1 ? '1 match' : `${state.failed} matches`} couldn’t be loaded. Try
              searching again.
            </p>
          )}
          {state.total > state.foods.length && (
            <p className={styles.status}>
              Top {state.foods.length} of {state.total} matching foods
            </p>
          )}
        </>
      )}
    </section>
  );
}
