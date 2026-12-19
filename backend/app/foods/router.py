import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.core.errors import ErrorResponse
from app.foods.schemas import FoodDetail, FoodSearchResult, SearchFoodsQuery
from app.foods.service import FoodNotFoundError, FoodsService, get_foods_service

router = APIRouter(prefix="/foods", tags=["foods"])

Service = Annotated[FoodsService, Depends(get_foods_service)]

# Same rule as Nest's ParseIntPipe: an optional minus sign and ASCII digits, nothing else.
_INTEGER = re.compile(r"-?[0-9]+")


def parse_fdc_id(fdc_id: str) -> int:
    if not _INTEGER.fullmatch(fdc_id):
        raise HTTPException(400, "Validation failed (numeric string is expected)")
    return int(fdc_id)


def reject_repeated_params(request: Request) -> None:
    """`?q=a&q=b` is an error, as before, not silently "the last one wins"."""
    keys = [key for key, _ in request.query_params.multi_items()]
    messages = [
        f"{key} must be a string" if key == "q" else f"{key} must be an integer number"
        for key in dict.fromkeys(keys)
        if keys.count(key) > 1 and key in SearchFoodsQuery.model_fields
    ]
    if messages:
        raise HTTPException(400, messages)


@router.get(
    "",
    dependencies=[Depends(reject_repeated_params)],
    responses={400: {"model": ErrorResponse, "description": "Invalid query parameters"}},
)
def search_foods(query: Annotated[SearchFoodsQuery, Query()], service: Service) -> FoodSearchResult:
    """Fuzzy search by description, e.g. `GET /foods?q=greek yogurt&limit=20&offset=0`."""
    return service.search(query.q, query.limit, query.offset)


@router.get(
    "/{fdc_id}",
    responses={
        400: {"model": ErrorResponse, "description": "fdcId is not an integer"},
        404: {"model": ErrorResponse, "description": "No food with this fdcId"},
    },
)
def get_food(fdc_id: Annotated[int, Depends(parse_fdc_id)], service: Service) -> FoodDetail:
    """A food with all its nutrients (per 100 g), portions and resolved calories."""
    try:
        return service.find_one(fdc_id)
    except FoodNotFoundError as err:
        raise HTTPException(404, str(err)) from err
