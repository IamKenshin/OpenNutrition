import { useState } from 'react';
import { Hero } from './components/Hero/Hero.tsx';
import { SearchForm } from './components/SearchForm/SearchForm.tsx';
import { SearchResults } from './components/SearchResults/SearchResults.tsx';
import { TopBar } from './components/TopBar/TopBar.tsx';
import { useFoodSearch } from './hooks/useFoodSearch.ts';

// Mirror the backend's validation (SearchFoodsQueryDto), so a query it rejects is never sent.
const MIN_QUERY_LENGTH = 2;
const MAX_QUERY_LENGTH = 100;
/** How many of the best matches to show as cards. */
const MAX_CARDS = 4;

export function App() {
  const [query, setQuery] = useState('');
  const { state, search } = useFoodSearch(MAX_CARDS);

  return (
    <>
      <TopBar />
      <main>
        <Hero
          title="Look up any food"
          tagline="Calories, protein, carbs and fat per 100 g, from the USDA Foundation Foods dataset."
        >
          <SearchForm
            value={query}
            onChange={setQuery}
            onSubmit={(q) => void search(q)}
            label="Food name"
            placeholder="Search a food, e.g. greek yogurt"
            minLength={MIN_QUERY_LENGTH}
            maxLength={MAX_QUERY_LENGTH}
            busy={state.status === 'loading'}
          />
        </Hero>
        <SearchResults state={state} />
      </main>
    </>
  );
}
