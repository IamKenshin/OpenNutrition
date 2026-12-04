// Typed client for the backend food endpoints. In dev, Vite proxies /api/* to the backend.

export interface FoodSummary {
  fdcId: number;
  description: string;
  category: string | null;
  energyKcal: number | null;
}

export interface FoodSearchResult {
  items: FoodSummary[];
  total: number;
  limit: number;
  offset: number;
}

/** The parts of `GET /foods/:fdcId` the UI uses. Amounts are per 100 g. */
export interface FoodDetail {
  fdcId: number;
  description: string;
  category: string | null;
  energy: { kcal: number; nutrientId: number; nutrientName: string } | null;
  macros: { proteinG: number | null; fatG: number | null; carbohydrateG: number | null };
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api${path}`, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Request failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export function searchFoods(q: string, limit: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return getJson<FoodSearchResult>(`/foods?${params.toString()}`, signal);
}

export function getFood(fdcId: number, signal?: AbortSignal) {
  return getJson<FoodDetail>(`/foods/${fdcId}`, signal);
}
