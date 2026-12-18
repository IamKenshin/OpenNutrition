"""Fuzzy food search over `foods.description`.

Matching: every query word must loosely match a word in the description (`<%`, word similarity
>= WORD_SIMILARITY_THRESHOLD), so "greek yogrt" finds "Yogurt, Greek, plain, nonfat". The first
word is also tested directly in WHERE, where the planner can use the pg_trgm GIN index
(ix_foods_description_trgm); the per-word check inside the LATERAL can't.

Ranking favours the whole, raw food over processed or derived foods ("grape" -> "Grapes, red,
seedless, raw", not "Grape juice"). USDA descriptions read "Name, detail, detail", so:
 1. Name matches first: the first comma part ("Grapes"), or the second part when the first is a
    GROUP_HEADS word ("Nuts, almonds"), holds only words from the query. Words are compared after
    Postgres English stemming, so "grape" = "Grapes", "tomato" = "Tomatoes".
 2. Fewer PROCESSING_TERMS, not counting words the user typed ("grape juice" still works).
 3. More NATURAL_TERMS ("raw", "fresh", "whole").
 4. Then average word similarity, fewer comma-separated details, shorter descriptions.
Typos skip step 1 (they don't stem to the same word) and fall through to steps 2-4.
"""

import re
from typing import Any

from sqlalchemy import text

# First words that name a group, not the food: "Nuts, almonds", "Fish, salmon".
GROUP_HEADS: tuple[str, ...] = ("nuts", "fish", "beans", "seeds", "spices")

# Words that mark a processed or derived food. Compared after stemming.
PROCESSING_TERMS: tuple[str, ...] = (
    "juice",
    "canned",
    "dried",
    "flour",
    "oil",
    "butter",
    "milk",
    "sauce",
    "paste",
    "puree",
    "powder",
    "frozen",
    "cooked",
    "roasted",
    "fried",
    "concentrate",
    "puffed",
    "smoked",
    "pickled",
    "sweetened",
    "prepared",
    "breaded",
    "rings",
    "chips",
    "pasteurized",
)

# Words that mark the whole, unprocessed food.
NATURAL_TERMS: tuple[str, ...] = ("raw", "fresh", "whole")

# Tuned on the 2026-10-29 Foundation release: 0.4 lets "salmon" match "almond".
WORD_SIMILARITY_THRESHOLD = 0.5


def search_words(q: str) -> list[str]:
    """Lowercased query words; commas and whitespace separate words.

    One-character words are dropped: they match nearly every description.
    """
    return [w for w in re.split(r"[\s,]+", q.lower()) if len(w) >= 2]


_FROM_MATCHES = """
  FROM foods f
  CROSS JOIN LATERAL (
    SELECT avg(word_similarity(w, f.description)) AS score,
           bool_and(w <% f.description) AS hit
    FROM unnest(CAST(:words AS text[])) AS w
  ) s"""

# Scopes the `<%` threshold to the current transaction.
SET_THRESHOLD_SQL = text("SELECT set_config('pg_trgm.word_similarity_threshold', :threshold, true)")

# Binds: see search_page_params.
SEARCH_PAGE_SQL = text(f"""
  WITH terms AS (
    SELECT tsvector_to_array(to_tsvector('english', CAST(:q AS text))) AS query,
           tsvector_to_array(to_tsvector('english', CAST(:group_heads AS text))) AS groups,
           tsvector_to_array(to_tsvector('english', CAST(:processing_terms AS text))) AS processing,
           tsvector_to_array(to_tsvector('english', CAST(:natural_terms AS text))) AS natural
  )
  SELECT f.fdc_id, f.description, c.description AS category
  {_FROM_MATCHES}
  CROSS JOIN terms t
  CROSS JOIN LATERAL (
    SELECT tsvector_to_array(to_tsvector('english', split_part(f.description, ',', 1))) AS head,
           tsvector_to_array(to_tsvector('english', split_part(f.description, ',', 2))) AS second,
           tsvector_to_array(to_tsvector('english', f.description)) AS lexemes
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
  LEFT JOIN food_categories c ON c.id = f.category_id
  WHERE CAST(:first_word AS text) <% f.description AND s.hit
  ORDER BY r.name_match DESC,
           r.processing,
           r.natural DESC,
           s.score DESC,
           length(f.description) - length(replace(f.description, ',', '')),
           length(f.description),
           f.fdc_id
  LIMIT :limit OFFSET :offset""")

# Binds: words, first_word.
SEARCH_COUNT_SQL = text(f"""SELECT CAST(count(*) AS integer) AS total {_FROM_MATCHES}
  WHERE CAST(:first_word AS text) <% f.description AND s.hit""")


def search_page_params(words: list[str], q: str, limit: int, offset: int) -> dict[str, Any]:
    """The SEARCH_PAGE_SQL binds. The term lists go in space-joined, for to_tsvector."""
    return {
        "words": words,
        "q": q,
        "limit": limit,
        "offset": offset,
        "first_word": words[0] if words else "",
        "group_heads": " ".join(GROUP_HEADS),
        "processing_terms": " ".join(PROCESSING_TERMS),
        "natural_terms": " ".join(NATURAL_TERMS),
    }
