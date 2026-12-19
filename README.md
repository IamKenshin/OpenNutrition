# Nutrition Tracker

Personal nutrition tracking app. A monorepo with a Python API and a React frontend:

| Package     | Stack                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `backend/`  | Python 3.13, FastAPI, SQLAlchemy 2 (sync) + psycopg 3, Alembic, PostgreSQL, Redis, pytest (uv) |
| `frontend/` | React 19, TypeScript, Vite, Sass, ESLint (npm)                                                 |

Food data is the USDA FoodData Central Foundation Foods dataset. The old NestJS backend is archived,
read-only, in `DEPRECATED/backend/node` (see `DEPRECATED/README.md`).

## Project scaffolding

```text
.
├── backend/                      FastAPI service (uv project)
│   ├── app/
│   │   ├── main.py               App factory, lifespan (waits for Postgres/Redis), routers
│   │   ├── __main__.py           `python -m app [--reload]`: serves on PORT
│   │   ├── core/
│   │   │   ├── config.py         Settings: the ONE place env vars are read (root .env)
│   │   │   └── errors.py         Nest-style error bodies, 400 for validation errors
│   │   ├── db/
│   │   │   ├── base.py           DeclarativeBase + MetaData naming convention
│   │   │   ├── session.py        Engine, per-request session dependency
│   │   │   └── models.py         Imports every model (for Alembic)
│   │   ├── redis/client.py       The one shared Redis client (None when REDIS_URL is unset)
│   │   ├── health/               GET /health: router, service (DB + Redis checks), schemas
│   │   ├── foods/                GET /foods, GET /foods/{fdcId}
│   │   │   ├── router.py / service.py / schemas.py / models.py
│   │   │   ├── search.py         Fuzzy search SQL and ranking word lists
│   │   │   ├── energy.py / macros.py / mapper.py
│   │   │   └── importer/         USDA Foundation download → rows, upserts
│   │   └── scripts/
│   │       └── import_foundation.py   CLI for the importer
│   ├── alembic/                  env.py + versions/ (migrations)
│   ├── alembic.ini
│   ├── tests/                    Unit tests (no services needed)
│   │   ├── e2e/                  HTTP tests via TestClient, no DB or Redis needed
│   │   └── db/                   Real Postgres: migrations, search, import (skip if none)
│   ├── pyproject.toml / uv.lock  Dependencies, backend tasks (poe), ruff, mypy, pytest
│   └── .python-version           Python pin (3.13)
├── frontend/                     React SPA (native ESM), its own npm project
│   ├── src/                      App.tsx, components/, hooks/, styles/, api.ts
│   ├── vite.config.ts            Dev server :5173, proxies /api/* → backend
│   ├── eslint.config.mjs         Flat ESLint config
│   ├── tsconfig.base.json        Shared strict TypeScript settings
│   └── package.json / package-lock.json   Frontend dependencies and scripts
├── DEPRECATED/                   Frozen archive of the NestJS backend. Never imported or run
├── .claude/                      Claude Code setup
│   ├── agents/
│   │   ├── reviewer.md           Read-only code reviewer
│   │   └── migration-guard.md    Read-only model/migration checker
│   └── hooks/
│       └── readonly-bash.mjs     Allowlist hook that keeps the agents read-only
├── .env.example                  One shared .env for compose, backend, Alembic and Vite
├── docker-compose.yml            Postgres 17 + Redis 8
├── CLAUDE.md                     Conventions and gotchas for Claude Code
└── package.json                  Prettier only: formats the whole repo (Markdown, JSON, frontend)
```

### How the pieces connect

```mermaid
flowchart LR
    browser([Browser])

    subgraph frontend["frontend/ (Vite :5173)"]
        spa[React SPA]
        proxy["/api/* proxy<br/>(strips /api)"]
    end

    subgraph backend["backend/ (FastAPI :3000)"]
        routers["Routers<br/>(health, foods)"]
        settings[Settings<br/>app/core/config.py]
        session[get_session<br/>SQLAlchemy engine]
        rclient["get_redis<br/>(shared client)"]
    end

    alembic[Alembic CLI<br/>alembic/env.py]
    importer[import_foundation<br/>CLI]
    pg[(Postgres 17<br/>docker-compose)]
    redis[(Redis 8<br/>docker-compose)]
    env[/.env at repo root/]

    browser --> spa
    spa -- "fetch /api/foods" --> proxy
    proxy -- "GET /foods" --> routers
    routers --> session --> pg
    routers --> rclient --> redis
    alembic -- migrations --> pg
    importer --> pg
    settings -.-> session & rclient & alembic & importer

    env -. "POSTGRES_*, REDIS_PORT" .-> pg & redis
    env -. "PORT, DB_*, REDIS_URL, CACHE_*" .-> settings
    env -. VITE_* .-> frontend
```

## Prerequisites

- Python 3.13 and [uv](https://docs.astral.sh/uv/) (`uv` installs the pinned Python itself if it's missing)
- Node.js ≥ 20.19 (pinned in `.node-version`) and npm ≥ 7, for the frontend and Prettier
  - `.npmrc` sets `engine-strict`, so `npm install` refuses an older Node.
- Docker (for the local Postgres and Redis containers)

## Getting started

Each side has its own tooling and is run from its own folder: npm in `frontend/`, uv in `backend/`. Backend tasks are defined in `backend/pyproject.toml` and run with [poe](https://poethepoet.natn.io/) (`uv run poe <task>`; `uv run poe` alone lists them).

```sh
cp .env.example .env                 # shared by docker-compose, the backend, Alembic and Vite

# backend (in backend/)
cd backend
uv sync                              # virtualenv (backend/.venv) from uv.lock
uv run poe db:up                     # start Postgres + Redis and wait until healthy
uv run poe db:migrate                # create the schema (Alembic upgrade head)
uv run poe import:foundation path/to/FoodData_Central_foundation_food_json_2026-10-29.json
uv run poe dev                       # API on :3000, restarts on code changes

# frontend (in frontend/, second terminal)
cd frontend
npm install
npm run dev                          # dev server on :5173
```

Check it's alive: `curl http://localhost:3000/health`. The frontend dev server also proxies `/api/*` to the backend, so `http://localhost:5173/api/health` works too.

To start over with an empty database: `uv run poe db:down -v`, then `uv run poe db:up` and `uv run poe db:migrate` again. All data can be regenerated from the USDA file.

## API

| Route                              | What it returns                                                          |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `GET /health`                      | `{status, info, error, details}` for `database` and `redis`; 200 or 503  |
| `GET /foods?q=…&limit=20&offset=0` | Fuzzy search by description, whole raw foods first, with `energyKcal`    |
| `GET /foods/{fdcId}`               | One food: nutrients and portions per 100 g, resolved `energy` and macros |

The schema is at `http://localhost:3000/openapi.json`, with interactive docs at [`/docs`](http://localhost:3000/docs) (Swagger UI) and [`/redoc`](http://localhost:3000/redoc). Open them on port 3000: through the Vite proxy (`:5173/api/docs`) the page can't load the schema.

Errors use one body shape: `{"statusCode": 404, "message": "Food 1 not found", "error": "Not Found"}`. Invalid query parameters are a 400 with `message` as a list.

## Scripts

### Frontend (npm, from `frontend/`)

| Script                      | What it does                         |
| --------------------------- | ------------------------------------ |
| `npm run dev`               | Vite dev server on :5173             |
| `npm run build` / `preview` | Build the frontend / serve the build |
| `npm run typecheck`         | `tsc`                                |
| `npm run lint` / `lint:fix` | ESLint                               |

### Formatting (npm, from the repo root)

The root `package.json` only holds Prettier, which formats the whole repo: frontend code, Markdown, JSON and YAML (`.prettierrc.json`, `.prettierignore`). Run `npm install` once at the root, then `npm run format` or `npm run format:check`. Python is formatted by ruff (`uv run poe format`).

### Backend (uv + poe, from `backend/`)

| Task                                  | What it does                                                    |
| ------------------------------------- | --------------------------------------------------------------- |
| `uv run poe dev`                      | API on `PORT` (default 3000), restarts on code changes          |
| `uv run poe start`                    | The same without reload                                         |
| `uv run poe test`                     | Whole pytest suite (the `tests/db` part skips without Postgres) |
| `uv run poe test:e2e`                 | HTTP tests only (`tests/e2e`, no DB or Redis needed)            |
| `uv run poe lint` / `lint:fix`        | `ruff check`                                                    |
| `uv run poe format` / `format:check`  | `ruff format`                                                   |
| `uv run poe typecheck`                | `mypy --strict`                                                 |
| `uv run poe check`                    | lint, format:check, typecheck and test, in order                |
| `uv run poe db:up` / `db:down`        | Start / stop the Postgres and Redis containers                  |
| `uv run poe db:migrate`               | `alembic upgrade head`                                          |
| `uv run poe db:revision "add x"`      | `alembic revision --autogenerate -m "add x"`                    |
| `uv run poe db:current` / `db:check`  | Current revision / fail if the models and migrations disagree   |
| `uv run poe import:foundation <file>` | Load (or re-load) a USDA Foundation Foods JSON download         |

Extra arguments go to the underlying tool, e.g. `uv run poe test -k search` or `uv run poe test tests/test_search.py`. You can also call the tools directly: `uv run pytest`, `uv run alembic …`. To run a task from the repo root, add `--directory backend`: `uv run --directory backend poe test`.

## Database migrations (Alembic)

The schema only changes through migrations in `backend/alembic/versions/`. The app never creates tables itself.

```sh
# 1. change a model in backend/app/<feature>/models.py (new model modules go in app/db/models.py)
# in backend/:
uv run poe db:revision "add meal table"   # 2. autogenerate a revision
#                                           3. read it and fix what autogenerate misses
uv run poe db:migrate                      # 4. apply it
uv run poe db:check                        # 5. confirm no drift is left
```

Autogenerate does not see extensions (`CREATE EXTENSION`), data migrations, some server defaults and renames (it emits drop + add). Every revision needs a working `downgrade()`. `tests/db/test_migrations.py` runs upgrade → check → downgrade → upgrade on a throwaway database.

Constraint and index names come from the naming convention in `backend/app/db/base.py` (`pk_<table>`, `fk_<table>_<column>_<referred table>`, `ix_<table>_<column>`, …).

## Working with Redis

There is one Redis client, created at startup and shared app-wide. Inject it with the `get_redis` dependency. It is `None` when `REDIS_URL` is unset, so handle that:

```python
from typing import Annotated

from fastapi import APIRouter, Depends
from redis import Redis

from app.redis.client import get_redis

router = APIRouter()


@router.post("/foods/{fdc_id}/views")
def record_view(fdc_id: int, redis: Annotated[Redis | None, Depends(get_redis)]) -> int | None:
    if redis is None:
        return None  # Redis disabled (REDIS_URL unset)
    return redis.incr(f"views:{fdc_id}")
```

Nothing is cached yet. When a cache is needed, use the same client, prefix keys with `CACHE_NAMESPACE` and give TTLs in **milliseconds** from `CACHE_TTL_MS` (both are in `Settings`):

```python
settings = get_settings()
redis.set(f"{settings.cache_namespace}::food:{fdc_id}", payload, px=settings.cache_ttl_ms)
```

**Without Redis:** delete or comment out `REDIS_URL` in `.env`. No client is created and `/health` stops checking Redis.

### Looking inside Redis

```sh
docker compose exec redis redis-cli   # open a shell on the container
```

| Command                               | What it shows                                                 |
| ------------------------------------- | ------------------------------------------------------------- |
| `SCAN 0 MATCH nutrition::* COUNT 100` | Keys with the cache prefix (`CACHE_NAMESPACE`). Prefer `SCAN` |
| `PTTL nutrition::food:42`             | Milliseconds until it expires (`-1` = no expiry, `-2` = gone) |
| `MONITOR`                             | Live stream of every command the app sends (Ctrl+C to stop)   |
| `INFO memory`                         | Memory usage                                                  |
| `DBSIZE` / `FLUSHDB`                  | Key count / delete everything in the current DB               |

To see the health check react, run `docker compose stop redis`. `curl localhost:3000/health` then returns 503 with `redis: down`. After `docker compose start redis`, the next request reconnects.

## Notes

- The backend uses sync SQLAlchemy: route handlers are plain `def` functions, which FastAPI runs in a thread pool.
- See `CLAUDE.md` for the full set of conventions (config loading, error format, testing strategy, migrations).

## License

[MIT](LICENSE)
