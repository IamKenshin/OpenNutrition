/**
 * Fuzzy food search over `foods.description`.
 *
 * Every query word must loosely match a word in the description (`<%`, word similarity
 * ≥ WORD_SIMILARITY_THRESHOLD), so "greek yogrt" finds "Yogurt, Greek, plain, nonfat".
 * The first word is also tested directly in WHERE, where the planner can use the pg_trgm
 * GIN index (IDX_foods_description_trgm); the per-word check inside the LATERAL can't.
 * Results rank by average word similarity, then by whether the description starts with
 * the first query word ("Rice, white" before "Flour, rice"), then by overall similarity,
 * then shorter descriptions first.
 */

/** Tuned on the 2026-10-29 Foundation release: 0.4 lets "salmon" match "almond". */
export const WORD_SIMILARITY_THRESHOLD = 0.5;

/**
 * Lowercased query words; commas and whitespace separate words. One-character words are
 * dropped: they match nearly every description.
 */
export function searchWords(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((w) => w.length >= 2);
}

/** Escapes LIKE wildcards so a word can be used as a literal prefix pattern. */
export function likePrefix(word: string): string {
  return `${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const FROM_MATCHES = `
  FROM "foods" f
  CROSS JOIN LATERAL (
    SELECT avg(word_similarity(w, f."description")) AS score,
           bool_and(w <% f."description") AS hit
    FROM unnest($1::text[]) AS w
  ) s`;

/** Scopes the `<%` threshold to the current transaction. Params: $1 threshold. */
export const SET_THRESHOLD_SQL = `SELECT set_config('pg_trgm.word_similarity_threshold', $1, true)`;

/**
 * Params: $1 words, $2 first-word LIKE prefix, $3 full query, $4 limit, $5 offset,
 * $6 first word.
 */
export const SEARCH_PAGE_SQL = `
  SELECT f."fdc_id" AS "fdcId", f."description", c."description" AS "category"
  ${FROM_MATCHES}
  LEFT JOIN "food_categories" c ON c."id" = f."category_id"
  WHERE $6 <% f."description" AND s.hit
  ORDER BY s.score DESC,
           (lower(f."description") LIKE $2) DESC,
           similarity(f."description", $3) DESC,
           length(f."description"),
           f."fdc_id"
  LIMIT $4 OFFSET $5`;

/** Params: $1 words, $2 first word. */
export const SEARCH_COUNT_SQL = `SELECT count(*)::int AS "total" ${FROM_MATCHES}
  WHERE $2 <% f."description" AND s.hit`;
