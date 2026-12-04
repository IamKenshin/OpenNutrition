import { useCallback, useEffect, useRef, useState } from 'react';
import { type FoodDetail, getFood, searchFoods } from '../api.ts';

export type FoodSearchState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'found'; foods: FoodDetail[]; total: number; failed: number }
  | { status: 'empty'; query: string }
  | { status: 'error'; message: string };

/**
 * Searches foods and loads the details of the top `maxResults` matches.
 *
 * One state union, so the UI can't show a stale card next to "Searching…". A newer search
 * cancels an older one still in flight, so a slow older response can't overwrite it.
 */
export function useFoodSearch(maxResults: number) {
  const [state, setState] = useState<FoodSearchState>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  // Cancel a pending search when the component using this hook unmounts.
  useEffect(() => () => inFlight.current?.abort(), []);

  const search = useCallback(
    async (query: string) => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setState({ status: 'loading' });

      try {
        const { items, total } = await searchFoods(query, maxResults, controller.signal);
        if (items.length === 0) {
          setState({ status: 'empty', query });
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
        setState({ status: 'found', foods, total, failed });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error(error);
        setState({ status: 'error', message: 'Something went wrong. Please try again.' });
      }
    },
    [maxResults],
  );

  return { state, search };
}
