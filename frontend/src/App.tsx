import { type FormEvent, useRef, useState } from 'react';
import { type FoodDetail, getFood, searchFoods } from './api.ts';
import { FoodCard } from './FoodCard.tsx';
import './App.css';

type Result =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'found'; food: FoodDetail; total: number }
  | { status: 'empty'; query: string }
  | { status: 'error'; message: string };

const MIN_QUERY_LENGTH = 2;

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
      const { items, total } = await searchFoods(q, 1, controller.signal);
      const top = items[0];
      if (!top) {
        setResult({ status: 'empty', query: q });
        return;
      }
      const food = await getFood(top.fdcId, controller.signal);
      setResult({ status: 'found', food, total });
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
              <FoodCard food={result.food} />
              {result.total > 1 && <p className="status">Top match of {result.total} foods</p>}
            </>
          )}
        </section>
      </main>
    </>
  );
}
