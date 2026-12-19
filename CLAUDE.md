# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal nutrition tracking app: a Python **FastAPI** backend in `backend/` (a uv project) and a React SPA in `frontend/` (its own npm project). Food data is the USDA Foundation Foods dataset (see the import command below). Endpoints so far:

- `GET /health`: checks Postgres and, when `REDIS_URL` is set, Redis. Body in the old @nestjs/terminus shape `{status, info, error, details}`; 200 when all are up, 503 otherwise.
- `GET /foods?q=…&limit=20&offset=0`: fuzzy search by description (pg_trgm word similarity, tolerates typos). Ranking puts the whole, raw food first: foods whose name (the first comma part of the USDA description, or the second after a group word like "Nuts") matches the query after English stemming, then fewer processing words (juice, canned, flour…), then "raw"/"fresh"/"whole". The rules and word lists are in `backend/app/foods/search.py`. Each match includes `energyKcal`.
- `GET /foods/{fdcId}`: one food with all nutrients (per 100 g), portions, and calories resolved by `resolve_energy_kcal` in `backend/app/foods/energy.py` (USDA nutrient 1008, then 2048, then 2047; `null` when none exists), and `macros` (protein, carbs, fat in g) resolved by `resolve_macros` in `backend/app/foods/macros.py`.

The frontend is a single search page (`frontend/src/App.tsx`, built from components; see "Frontend components and styles"): it shows the top 4 search matches as cards with calories and macros per 100 g (one search request, then the detail endpoint for each match in parallel).

**`DEPRECATED/` is off-limits.** It holds the archived NestJS backend (`DEPRECATED/backend/node`, last working state at the `node-final` tag). Read it only to check old behavior. Never edit it, import from it, run it, or try to make it runnable. Lint and format ignore it; ruff bans imports from it.

## Commands

Each side has its own tooling, run from its own folder. **Frontend: npm, from `frontend/`** (its own `package.json` and `package-lock.json`; there is no npm workspace):

```sh
npm install                       # frontend dependencies, ESLint, TypeScript
npm run dev                       # vite :5173 (proxies /api to the backend)
npm run lint                      # ESLint; lint:fix to autofix
npm run typecheck                 # tsc
npm run build                     # frontend build
```

**Formatting: npm, from the repo root.** The root `package.json` holds only Prettier, which formats the whole repo (frontend code, Markdown, JSON, YAML). Run `npm install` there once.

```sh
npm run format:check              # Prettier --check over the repo; `npm run format` to write
```

**Backend: uv, from `backend/`.** Tasks are poethepoet tasks in `backend/pyproject.toml` (`[tool.poe.tasks]`); `uv run poe` lists them. Nothing backend-related goes through npm.

```sh
cp ../.env.example ../.env        # first time; one shared root .env for compose + backend + Alembic + vite
uv sync                           # virtualenv from uv.lock
uv run poe db:up                  # Postgres 17 + Redis 8 in Docker, waits until healthy (db:down to stop)
uv run poe db:migrate             # alembic upgrade head
uv run poe dev                    # API :3000 (python -m app --reload)
uv run poe lint                   # ruff check; lint:fix to autofix
uv run poe format:check           # ruff format --check; `uv run poe format` to write
uv run poe typecheck              # mypy --strict
uv run poe test                   # whole pytest suite (tests/db skips without Postgres)
uv run poe test:e2e               # HTTP tests only (tests/e2e), no DB or Redis needed
uv run poe check                  # lint, format:check, typecheck, test
```

Extra arguments go to the tool. From the repo root, use `uv run --directory backend poe <task>`.

```sh
uv run poe test tests/test_search.py           # one file
uv run poe test -k "database"                  # by test name
uv run pytest tests/db -x                      # or call the tools directly
```

Migrations (Alembic, see "Database and migrations"):

```sh
uv run poe db:revision "add meal table"   # alembic revision --autogenerate -m ...
uv run poe db:migrate                     # alembic upgrade head
uv run poe db:current                     # alembic current
uv run poe db:check                       # alembic check: fails if models and migrations disagree
uv run alembic downgrade -1               # anything else: call alembic directly
```

Food data comes from the USDA FoodData Central **Foundation Foods** JSON download (`FoodData_Central_foundation_food_json_*.json`). Load it after migrating. It is safe to re-run with a newer release: foods are upserted by `fdc_id`, and their nutrients and portions are replaced. Relative paths resolve from the folder you ran poe in.

```sh
uv run poe import:foundation path/to/FoodData_Central_foundation_food_json_2026-10-29.json
```

## Environment gotchas

- **Python 3.13**, pinned in `backend/.python-version`; uv fetches it if needed. Always go through `uv run` (or `uv run poe <task>`), never a system `python`/`pip`: dependencies live only in `backend/.venv`. Add dependencies with `uv add <pkg>` (or `uv add --dev`) in `backend/` so `uv.lock` stays in sync, and commit `uv.lock`.
- **Node ≥ 20.19** is still required for the frontend and Prettier (pinned in `.node-version`, at the root and in `frontend/`; keep the two equal). This machine also has an old system Node 14 at `C:\Program Files\nodejs`. fnm only provides Node 26 in shells where `fnm env` has run. If you see `SyntaxError: Unexpected string` or npm 6-style `npm ERR! code ELIFECYCLE`, the wrong Node is active.
- **TypeScript is pinned to `~6.0` on purpose** (frontend). Do not upgrade to TypeScript 7: typescript-eslint (`<6.1`) doesn't support it yet.
- **Sync SQLAlchemy, not async.** Route handlers are plain `def`, which FastAPI runs in its thread pool. Don't make a handler `async def` while it uses the session or the Redis client: that would block the event loop.
- **A `Result` is not a mapping.** `dict(session.execute(select(a, b)))` fails, because `Result` has `.keys()`; build the dict with a comprehension.
- **`import` is a keyword**, so the importer package is `app/foods/importer/`, not `import/`.
- **Cache TTLs are milliseconds** (`CACHE_TTL_MS`), as before: pass them to Redis as `px=`, not `ex=`.

## Architecture

### Config and env loading

There is one `.env` at the repo root. Each consumer reads it differently:

- `docker-compose.yml` reads `POSTGRES_*` and `REDIS_PORT`.
- The backend reads it only through `Settings` in `backend/app/core/config.py` (pydantic-settings, absolute path to the root `.env`, so the working directory doesn't matter; real environment variables win). Use `get_settings()`; never read `os.environ` for config elsewhere. The app, Alembic (`alembic/env.py`) and the import script all build their DB URL from `Settings.database_url`.
- Vite (`frontend/vite.config.ts`) sets `envDir` to the repo root. Only `VITE_*` variables reach the browser.

`Settings` keeps the old parsing rules: `DB_LOGGING` is on only for `"true"`, a blank `REDIS_URL` disables Redis, an invalid or non-positive `CACHE_TTL_MS` falls back to 60000, a blank `CACHE_NAMESPACE` to `nutrition`.

### Database and migrations

- `app/db/session.py`: `get_engine()` (cached, `pool_pre_ping`, 5 s connect timeout) and the `get_session` dependency: one `Session`, so one transaction, per request. It is never committed for you: read handlers just close it (rollback); a handler that writes calls `session.commit()`. At startup the lifespan waits for Postgres (10 tries, 3 s apart, then fails), so the app never listens without a database.
- `app/db/base.py`: `Base` with a `MetaData` **naming convention** (`pk_<table>`, `fk_<table>_<col>_<referred>`, `uq_<table>_<col>`, `ck_<table>_<name>`, `ix_<col label>`). Don't name constraints by hand (except a `CheckConstraint`'s short `name=`, which the convention prefixes) and don't change the convention without a migration that renames everything.
- Models: typed `Mapped[...]` classes in `app/<feature>/models.py`, attribute names equal column names. A new models module must be imported in `app/db/models.py`, or Alembic won't see it. USDA ids are `autoincrement=False`; amounts are `Double` (`double precision`), kept from the TypeORM schema.
- **Every schema change needs an Alembic revision** (`uv run poe db:revision "<what>"`). Then read the generated file and fix what autogenerate misses: extensions (`pg_trgm` is created by hand in the initial revision), data migrations, renames (it emits drop + add), some server defaults. Write a real `downgrade()`. Generated files are run through ruff (see `alembic.ini` hooks). `alembic check` (`uv run poe db:check`) must report no drift. Never edit a revision that is already on `main`; add a new one.
- Search SQL is raw `text()` in `app/foods/search.py`, with named binds and `CAST(:x AS type)` (not `$1`/`::`). The pg_trgm threshold is set with `set_config(..., true)`, so it only lasts for the current transaction: keep the threshold and the queries on one session.

### Redis

`app/redis/client.py` owns the one shared client: `connect_redis()` runs in the lifespan (waits and retries while Redis is down, like Postgres), and the client lives on `app.state.redis`. Inject it with `Depends(get_redis)`, typed `Redis | None`. It is `None` when `REDIS_URL` is unset or blank, and code must handle that (fallback or clear failure). Never create a second client. redis-py reconnects on the next command after an outage; commands time out after 5 s.

Nothing is cached today (the old `CacheModule` was registered but no route used it). When adding a cache, use the shared client, key it `<CACHE_NAMESPACE>::<key>`, and pass `CACHE_TTL_MS` as `px=`. Don't build a general cache framework ahead of a real use.

### Request pipeline and errors

- Routers: one `APIRouter` per feature (`app/<feature>/router.py`), registered in `create_app()` in `app/main.py`. No route prefix and no CORS (the frontend reaches the API through Vite's `/api` proxy).
- OpenAPI: FastAPI's defaults, `/openapi.json`, Swagger UI at `/docs`, ReDoc at `/redoc`, on the backend's own port (through the Vite proxy the pages can't find `/openapi.json`). `app/core/openapi.py` drops FastAPI's automatic 422 responses, because invalid input is a 400 here. Declare each route's real error responses with `responses={400: {"model": ErrorResponse, ...}}` (`ErrorResponse` in `app/core/errors.py`). A route that returns a `JSONResponse` itself (like `/health`) documents its bodies the same way. `tests/e2e/test_openapi.py` pins the schema.
- Request validation: Pydantic models with `extra="forbid"` (unknown query params are a 400, as before). For query strings use `Annotated[Model, Query()]`.
- Error bodies keep the old NestJS shape, set up in `app/core/errors.py`: `{"statusCode", "message", "error"}`. Validation errors are **400** (not FastAPI's 422) with `message` as a list of class-validator style strings; unknown routes and wrong methods are 404 `Cannot GET /path`. Raise `HTTPException(status, "message")` from routers; services raise domain errors (e.g. `FoodNotFoundError`) that the router translates.
- Responses: Pydantic models with camelCase aliases (`CamelModel` in `app/foods/schemas.py`); Python attributes stay snake_case.
- Health checks (`app/health/service.py`) never raise: each `Indicator` runs with a 1 s timeout and a failure is reported as `{"status": "down", "message": ...}`.

### Testing strategy

- **Unit tests** in `backend/tests/` (no services): pure logic, and services over fakes (`tests/fake_session.py` stands in for the `Session`).
- **E2E tests** in `backend/tests/e2e/`: the real app from `create_app()` over HTTP with `TestClient`, with DB- and Redis-touching dependencies replaced through `app.dependency_overrides` (`get_session`, `get_indicators`). They must keep running without Postgres or Redis. Don't use `with TestClient(app)` there: that runs the lifespan, which waits for the database.
- **Database tests** in `backend/tests/db/`: each run creates a throwaway database next to the configured one, migrates it with Alembic and drops it. They cover migrations (upgrade → check → downgrade → upgrade), the search ranking, food detail and the importer, using `tests/data/foundation_sample.json`. They skip when Postgres is unreachable, so run them with `uv run poe db:up` before trusting a green suite after touching SQL, models or migrations.
- pytest treats warnings as errors.

### Frontend components and styles

The frontend is component based, styled with Sass (`sass` package; Vite compiles `.scss` natively):

- `src/components/<Name>/<Name>.tsx` with its own `<Name>.module.scss` (CSS Modules: class names are scoped to the component, written in camelCase and used as `styles.caloriesValue`). Helpers and sub-components used by only one component live in its folder (e.g. `FoodCard/MacroTile.tsx`, `FoodCard/format.ts`).
- `src/hooks/` holds stateful logic that isn't markup, e.g. `useFoodSearch` (the search state union and request cancelling).
- `src/styles/_tokens.scss` holds the design tokens (colors with their contrast notes, radii, fonts, breakpoints) and `_mixins.scss` holds shared mixins (`below($bp)`, `visually-hidden`). Components pull them in with `@use '../../styles/tokens' as *;`. Don't hard-code colors in components.
- `src/styles/global.scss` (imported once in `main.tsx`) is only for page-wide base styles: root font and colors, box-sizing, body.
- `App.tsx` composes components and holds page-level constants. Keep markup and styles out of it.

TypeScript types CSS Module classes as plain strings, so a misspelled `styles.x` compiles and silently applies no class. Check the class exists in the module when adding one.

`FoodCard` relies on `FoodCardGrid`: each card spans three rows of the grid (`grid-template-rows: subgrid`) so calories and macros line up across cards. A card must keep exactly three children.

### Frontend ↔ backend

In dev, the frontend calls `/api/*`. Vite proxies that to `VITE_API_PROXY_TARGET` (default `http://localhost:3000`) and strips `/api`, so `/api/health` reaches `GET /health`. The backend listens on `PORT` (default 3000) on all interfaces. Keep routes, status codes and response shapes stable: `frontend/src/api.ts` depends on them.

### Lint, format and types

- Backend: ruff for lint and format (config in `backend/pyproject.toml`: line length 100, double quotes) and `mypy --strict` with the pydantic plugin over `app`, `tests` and `alembic`. Keep `# type: ignore` and `# noqa` rare and say why.
- Frontend: one flat ESLint config, `frontend/eslint.config.mjs`, with type-aware `typescript-eslint` via `projectService`, and `react-hooks` and `react-refresh` for `src/**`. It only sees `frontend/`. Formatting is owned by Prettier, installed at the root and run over the whole repo (`.prettierrc.json`: single quotes, trailing commas, width 100, LF; `.prettierignore` skips `DEPRECATED/`). TypeScript strictness lives in `frontend/tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`); the frontend uses project references (`tsconfig.app.json` for `src/`, `tsconfig.node.json` for `vite.config.ts`).
- Line endings are LF everywhere (`.gitattributes`, `.editorconfig`).
