import { type FormEvent, useRef, useState } from 'react';
import { type FoodDetail, getFood, searchFoods } from './api.ts';
import { FoodCard } from './FoodCard.tsx';
import './App.css';

type Result =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'found'; foods: FoodDetail[]; total: number; failed: number }
  | { status: 'empty'; query: string }
  | { status: 'error'; message: string };

const MIN_QUERY_LENGTH = 2;
/** How many of the best matches to show as cards. */
const MAX_CARDS = 4;

export function App() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Result>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    if (q.length < MIN_QUERY_LENGTH) return;

    // A newer search replaces an older one still in flight.
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setResult({ status: 'loading' });

    try {
      const { items, total } = await searchFoods(q, MAX_CARDS, controller.signal);
      if (items.length === 0) {
        setResult({ status: 'empty', query: q });
        return;
      }
      // The cards need macros, which only the detail endpoint has; fetch them in parallel.
      // One failed detail request drops only its own card, not the others.
      const details = await Promise.allSettled(
        items.map((item) => getFood(item.fdcId, controller.signal)),
      );
      if (controller.signal.aborted) return;
      const foods = details.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : []));
      const failed = details.length - foods.length;
      if (foods.length === 0) throw new Error('No food details loaded', { cause: details });
      if (failed > 0) console.error('Some food details failed to load', details);
      setResult({ status: 'found', foods, total, failed });
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      setResult({ status: 'error', message: 'Something went wrong. Please try again.' });
    }
  }

  const canSubmit = query.trim().length >= MIN_QUERY_LENGTH && result.status !== 'loading';

  return (
    <>
      <header className="topbar">
        <span className="brand">OpenNutrition</span>
      </header>

      <main>
        <section className="hero">
          <h1>Look up any food</h1>
          <p className="tagline">
            Calories, protein, carbs and fat per 100 g, from the USDA Foundation Foods dataset.
          </p>

          <form className="search" role="search" onSubmit={(e) => void handleSubmit(e)}>
            <label htmlFor="food-query" className="visually-hidden">
              Food name
            </label>
            <input
              id="food-query"
              type="search"
              placeholder="Search a food, e.g. greek yogurt"
              autoComplete="off"
              maxLength={100}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" disabled={!canSubmit}>
              Search
            </button>
          </form>
        </section>

        <section className="results" aria-live="polite">
          {result.status === 'loading' && <p className="status">Searching…</p>}
          {result.status === 'empty' && (
            <p className="status">No foods match “{result.query}”. Try another name.</p>
          )}
          {result.status === 'error' && (
            <p className="status status-error" role="alert">
              {result.message}
            </p>
          )}
          {result.status === 'found' && (
            <>
              <div className="cards">
                {result.foods.map((food) => (
                  <FoodCard key={food.fdcId} food={food} />
                ))}
              </div>
              {result.failed > 0 && (
                <p className="status status-error" role="alert">
                  {result.failed === 1 ? '1 match' : `${result.failed} matches`} couldn’t be loaded.
                  Try searching again.
                </p>
              )}
              {result.total > result.foods.length && (
                <p className="status">
                  Top {result.foods.length} of {result.total} matching foods
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}
