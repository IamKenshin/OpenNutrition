"""A stand-in for the SQLAlchemy Session the foods service uses, so its tests need no database."""

from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock

from sqlalchemy import Select

from app.foods.models import Food
from app.foods.search import SEARCH_COUNT_SQL, SEARCH_PAGE_SQL, SET_THRESHOLD_SQL


class FakeSession:
    """Answers the search statements by identity and `scalar()` with one Food; records calls."""

    def __init__(
        self,
        food: Food | None = None,
        rows: list[dict[str, Any]] | None = None,
        total: int = 0,
        energy: list[dict[str, Any]] | None = None,
    ) -> None:
        self.food = food
        self.rows = [SimpleNamespace(**r) for r in rows or []]
        self.total = total
        self.energy = [SimpleNamespace(**e) for e in energy or []]
        self.calls: list[tuple[Any, Any]] = []
        self.scalar = MagicMock(side_effect=lambda _stmt: self.food)

    def execute(self, stmt: Any, params: Any = None) -> MagicMock:
        self.calls.append((stmt, params))
        result = MagicMock()
        if stmt is SET_THRESHOLD_SQL:
            return result
        if stmt is SEARCH_PAGE_SQL:
            result.all.return_value = self.rows
        elif stmt is SEARCH_COUNT_SQL:
            result.scalar_one.return_value = self.total
        elif isinstance(stmt, Select):
            result.all.return_value = self.energy
        else:
            raise AssertionError(f"unexpected statement: {stmt}")
        return result

    @property
    def energy_queries(self) -> list[Select[Any]]:
        return [stmt for stmt, _ in self.calls if isinstance(stmt, Select)]
