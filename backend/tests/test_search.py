import re

from app.foods.search import (
    GROUP_HEADS,
    NATURAL_TERMS,
    PROCESSING_TERMS,
    search_page_params,
    search_words,
)


class TestSearchWords:
    def test_lowercases_and_splits_on_whitespace_and_commas(self) -> None:
        assert search_words("Chicken,  BREAST,raw") == ["chicken", "breast", "raw"]

    def test_returns_no_words_for_punctuation_only(self) -> None:
        assert search_words(" ,, ") == []

    def test_drops_one_character_words(self) -> None:
        assert search_words("vitamin c, a b") == ["vitamin"]


class TestSearchPageParams:
    def test_binds_every_parameter_search_page_sql_expects(self) -> None:
        assert search_page_params(["greek", "yogurt"], "Greek yogurt", 4, 8) == {
            "words": ["greek", "yogurt"],
            "q": "Greek yogurt",
            "limit": 4,
            "offset": 8,
            "first_word": "greek",
            "group_heads": " ".join(GROUP_HEADS),
            "processing_terms": " ".join(PROCESSING_TERMS),
            "natural_terms": " ".join(NATURAL_TERMS),
        }

    def test_passes_the_term_lists_as_space_separated_words_for_to_tsvector(self) -> None:
        params = search_page_params(["grape"], "grape", 1, 0)
        for key in ("group_heads", "processing_terms", "natural_terms"):
            assert re.fullmatch(r"[a-z]+( [a-z]+)*", params[key])
        assert "juice" in params["processing_terms"].split()
        assert "raw" in params["natural_terms"].split()
