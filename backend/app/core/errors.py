"""Error responses in the shape the old NestJS backend sent, so clients see no difference.

    {"statusCode": 404, "message": "Food 1 not found", "error": "Not Found"}
    {"statusCode": 400, "message": ["limit must not be less than 1"], "error": "Bad Request"}

Request validation fails with 400 (not FastAPI's default 422), with one class-validator style
message per problem. An unknown route, or a known path with the wrong method, is a 404
`Cannot <METHOD> <path>`.
"""

from collections.abc import Sequence
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException


class ErrorResponse(BaseModel):
    """The error body, for the OpenAPI schema. Handlers build it with `error_body`."""

    status_code: int = Field(alias="statusCode", examples=[404])
    message: str | list[str] = Field(examples=["Food 1 not found"])
    error: str = Field(examples=["Not Found"])


def error_body(status_code: int, message: str | list[str]) -> dict[str, Any]:
    return {"statusCode": status_code, "message": message, "error": HTTPStatus(status_code).phrase}


def validation_message(error: dict[str, Any]) -> str:
    """One pydantic error as the message class-validator gave for the same rule."""
    loc: Sequence[Any] = error.get("loc", ())
    field = str(loc[-1]) if loc else "value"
    ctx: dict[str, Any] = error.get("ctx") or {}
    match error.get("type"):
        case "missing" | "string_type":
            return f"{field} must be a string"
        case "string_too_short":
            return f"{field} must be longer than or equal to {ctx['min_length']} characters"
        case "string_too_long":
            return f"{field} must be shorter than or equal to {ctx['max_length']} characters"
        case "int_parsing" | "int_from_float" | "int_type":
            return f"{field} must be an integer number"
        case "greater_than_equal":
            return f"{field} must not be less than {ctx['ge']}"
        case "less_than_equal":
            return f"{field} must not be greater than {ctx['le']}"
        case "extra_forbidden":
            return f"property {field} should not exist"
        case _:
            return f"{field}: {error.get('msg', 'is invalid')}"


async def _http_exception(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    status = exc.status_code
    # Starlette's router raises these with the bare status phrase; handlers give a real message.
    if status in (404, 405) and exc.detail == HTTPStatus(status).phrase:
        return JSONResponse(
            error_body(404, f"Cannot {request.method} {request.url.path}"), status_code=404
        )
    detail = exc.detail
    message = detail if isinstance(detail, list) else str(detail)
    return JSONResponse(error_body(status, message), status_code=status, headers=exc.headers)


async def _validation_exception(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    messages = list(dict.fromkeys(validation_message(e) for e in exc.errors()))
    return JSONResponse(error_body(400, messages), status_code=400)


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(StarletteHTTPException, _http_exception)
    app.add_exception_handler(RequestValidationError, _validation_exception)
