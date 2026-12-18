# Nutrition Tracker

Personal nutrition tracking app. A monorepo with a Python API and a React frontend:

| Package     | Stack                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `backend/`  | Python 3.13, FastAPI, SQLAlchemy 2 (sync) + psycopg 3, Alembic, PostgreSQL, Redis, pytest (uv) |
| `frontend/` | React 19, TypeScript, Vite, Sass (the only npm workspace)                                      |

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
│   ├── pyproject.toml / uv.lock  Dependencies, ruff, mypy and pytest config
│   └── .python-version           Python pin (3.13)
├── frontend/                     React SPA (native ESM)
│   ├── src/                      App.tsx, components/, hooks/, styles/, api.ts
│   └── vite.config.ts            Dev server :5173, proxies /api/* → backend
├── DEPRECATED/                   Frozen archive of the NestJS backend. Never imported or run
├── .claude/                      Claude Code setup
│   ├── agents/
│   │   ├── reviewer.md           Read-only code reviewer
│   │   └── migration-guard.md    Read-only model/migration checker
│   └── hooks/
│       └── readonly-bash.mjs     Allowlist hook that keeps the agents read-only
├── .env.example                  One shared .env for compose, backend, Alembic and Vite
├── docker-compose.yml            Postgres 17 + Redis 8
├── eslint.config.mjs             Flat ESLint config (frontend)
├── tsconfig.base.json            Shared strict TypeScript settings (frontend)
├── CLAUDE.md                     Conventions and gotchas for Claude Code
└── package.json                  Frontend workspace + root scripts for both sides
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
- Node.js ≥ 20.19 (pinned in `.node-version`) and npm ≥ 7, for the frontend and the root scripts
  - `.npmrc` sets `engine-strict`, so `npm install` refuses an older Node.
- Docker (for the local Postgres and Redis containers)

## Getting started

```sh
cp .env.example .env                 # shared by docker-compose, the backend, Alembic and Vite
npm install                          # frontend + root tooling
uv sync --directory backend          # backend virtualenv (backend/.venv) from uv.lock
npm run db:up                        # start Postgres + Redis and wait until healthy
npm run db:migrate                   # create the schema (Alembic upgrade head)
npm run import:foundation -- path/to/FoodData_Central_foundation_food_json_2026-10-29.json
npm run dev                          # backend on :3000 (reload), frontend on :5173
```

Check it's alive: `curl http://localhost:3000/health`. The frontend dev server also proxies `/api/*` to the backend, so `http://localhost:5173/api/health` works too.

To start over with an empty database: `docker compose down -v`, then `npm run db:up` and `npm run db:migrate` again. All data can be regenerated from the USDA file.

## API

| Route                              | What it returns                                                          |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `GET /health`                      | `{status, info, error, details}` for `database` and `redis`; 200 or 503  |
| `GET /foods?q=…&limit=20&offset=0` | Fuzzy search by description, whole raw foods first, with `energyKcal`    |
| `GET /foods/{fdcId}`               | One food: nutrients and portions per 100 g, resolved `energy` and macros |

Errors use one body shape: `{"statusCode": 404, "message": "Food 1 not found", "error": "Not Found"}`. Invalid query parameters are a 400 with `message` as a list.

## Scripts (run from the repo root)

| Script                                 | What it does                                                       |
| -------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                          | Backend (reload) + frontend dev server                             |
| `npm run dev:backend` / `dev:frontend` | Run one side only                                                  |
| `npm run build`                        | Build the frontend                                                 |
| `npm run typecheck`                    | `tsc` (frontend) + `mypy --strict` (backend); `typecheck:py` alone |
| `npm run lint` / `lint:fix`            | ESLint + `ruff check`; `lint:py` for the backend alone             |
| `npm run format` / `format:check`      | Prettier + `ruff format`                                           |
| `npm test`                             | Backend pytest suite (the `tests/db` part skips without Postgres)  |
| `npm run test:e2e`                     | Backend HTTP tests only (`tests/e2e`, no DB or Redis needed)       |
| `npm run db:up` / `db:down`            | Start / stop the Postgres and Redis containers                     |
| `npm run db:migrate`                   | `alembic upgrade head`                                             |
| `npm run db:revision -- "add x"`       | `alembic revision --autogenerate -m "add x"`                       |
| `npm run db:current` / `db:check`      | Current revision / fail if the models and migrations disagree      |
| `npm run import:foundation -- <file>`  | Load (or re-load) a USDA Foundation Foods JSON download            |

Arguments after `--` go to the underlying tool, e.g. `npm test -- -k search` or `npm test -- tests/test_search.py`. Inside `backend/` you can also call the tools directly: `uv run pytest`, `uv run alembic …`.

## Database migrations (Alembic)

The schema only changes through migrations in `backend/alembic/versions/`. The app never creates tables itself.

```sh
# 1. change a model in backend/app/<feature>/models.py (new model modules go in app/db/models.py)
npm run db:revision -- "add meal table"   # 2. autogenerate a revision
#                                           3. read it and fix what autogenerate misses
npm run db:migrate                         # 4. apply it
npm run db:check                           # 5. confirm no drift is left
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
