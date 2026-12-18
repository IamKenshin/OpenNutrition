/**
 * Fuzzy food search over `foods.description`.
 *
 * Matching: every query word must loosely match a word in the description (`<%`, word
 * similarity ≥ WORD_SIMILARITY_THRESHOLD), so "greek yogrt" finds "Yogurt, Greek, plain,
 * nonfat". The first word is also tested directly in WHERE, where the planner can use the
 * pg_trgm GIN index (IDX_foods_description_trgm); the per-word check inside the LATERAL can't.
 *
 * Ranking favours the whole, raw food over processed or derived foods ("grape" → "Grapes,
 * red, seedless, raw", not "Grape juice"). USDA descriptions read "Name, detail, detail", so:
 *  1. Name matches first: the first comma part ("Grapes"), or the second part when the first
 *     is a GROUP_HEADS word ("Nuts, almonds"), holds only words from the query. Words are
 *     compared after Postgres English stemming, so "grape" = "Grapes", "tomato" = "Tomatoes".
 *  2. Fewer PROCESSING_TERMS, not counting words the user typed ("grape juice" still works).
 *  3. More NATURAL_TERMS ("raw", "fresh", "whole").
 *  4. Then average word similarity, fewer comma-separated details, shorter descriptions.
 * Typos skip step 1 (they don't stem to the same word) and fall through to steps 2–4.
 */

/** First words that name a group, not the food: "Nuts, almonds", "Fish, salmon". */
export const GROUP_HEADS = ['nuts', 'fish', 'beans', 'seeds', 'spices'];

/** Words that mark a processed or derived food. Compared after stemming. */
export const PROCESSING_TERMS = [
  'juice',
  'canned',
  'dried',
  'flour',
  'oil',
  'butter',
  'milk',
  'sauce',
  'paste',
  'puree',
  'powder',
  'frozen',
  'cooked',
  'roasted',
  'fried',
  'concentrate',
  'puffed',
  'smoked',
  'pickled',
  'sweetened',
  'prepared',
  'breaded',
  'rings',
  'chips',
  'pasteurized',
];

/** Words that mark the whole, unprocessed food. */
export const NATURAL_TERMS = ['raw', 'fresh', 'whole'];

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
 * Params: $1 words, $2 full query, $3 limit, $4 offset, $5 first word, $6 GROUP_HEADS,
 * $7 PROCESSING_TERMS, $8 NATURAL_TERMS (each list space-joined; see searchPageParams).
 */
export const SEARCH_PAGE_SQL = `
  WITH terms AS (
    SELECT tsvector_to_array(to_tsvector('english', $2::text)) AS query,
           tsvector_to_array(to_tsvector('english', $6::text)) AS groups,
           tsvector_to_array(to_tsvector('english', $7::text)) AS processing,
           tsvector_to_array(to_tsvector('english', $8::text)) AS natural
  )
  SELECT f."fdc_id" AS "fdcId", f."description", c."description" AS "category"
  ${FROM_MATCHES}
  CROSS JOIN terms t
  CROSS JOIN LATERAL (
    SELECT tsvector_to_array(to_tsvector('english', split_part(f."description", ',', 1))) AS head,
           tsvector_to_array(to_tsvector('english', split_part(f."description", ',', 2))) AS second,
           tsvector_to_array(to_tsvector('english', f."description")) AS lexemes
  ) d
  CROSS JOIN LATERAL (
    SELECT (cardinality(d.head) > 0 AND d.head <@ t.query)
             OR (cardinality(d.head) > 0 AND d.head <@ t.groups
                 AND cardinality(d.second) > 0 AND d.second <@ t.query)
             AS name_match,
           (SELECT count(*) FROM unnest(d.lexemes) x
             WHERE x = ANY (t.processing) AND NOT x = ANY (t.query)) AS processing,
           (SELECT count(*) FROM unnest(d.lexemes) x WHERE x = ANY (t.natural)) AS natural
  ) r
  LEFT JOIN "food_categories" c ON c."id" = f."category_id"
  WHERE $5 <% f."description" AND s.hit
  ORDER BY r.name_match DESC,
           r.processing,
           r.natural DESC,
           s.score DESC,
           length(f."description") - length(replace(f."description", ',', '')),
           length(f."description"),
           f."fdc_id"
  LIMIT $3 OFFSET $4`;

/** The SEARCH_PAGE_SQL parameters, in order. */
export function searchPageParams(
  words: string[],
  q: string,
  limit: number,
  offset: number,
): [string[], string, number, number, string, string, string, string] {
  return [
    words,
    q,
    limit,
    offset,
    words[0] ?? '',
    GROUP_HEADS.join(' '),
    PROCESSING_TERMS.join(' '),
    NATURAL_TERMS.join(' '),
  ];
}

/** Params: $1 words, $2 first word. */
export const SEARCH_COUNT_SQL = `SELECT count(*)::int AS "total" ${FROM_MATCHES}
  WHERE $2 <% f."description" AND s.hit`;
