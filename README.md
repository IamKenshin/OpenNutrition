# Nutrition Tracker

Personal nutrition tracking app. npm-workspaces monorepo:

| Package     | Stack                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------- |
| `backend/`  | NestJS 12, TypeScript (strict), PostgreSQL + TypeORM, Redis cache, class-validator, Jest |
| `frontend/` | React 19, TypeScript, Vite                                                               |

## Project scaffolding

```text
.
├── backend/                      NestJS API (CommonJS build)
│   ├── scripts/
│   │   └── jest.mjs              Jest launcher (runs under --experimental-vm-modules)
│   ├── src/
│   │   ├── config/
│   │   │   ├── database.config.ts  buildDatabaseOptions(): the ONE place DB settings live
│   │   │   └── redis.config.ts     buildRedisOptions(): the ONE place Redis/cache settings live
│   │   ├── health/               Example feature module
│   │   │   ├── health.controller.ts       GET /health (app + DB + Redis via Terminus)
│   │   │   ├── health.controller.spec.ts  Unit spec, next to its source
│   │   │   └── health.module.ts
│   │   ├── redis/                Shared Redis connection (global module)
│   │   │   ├── redis.client.ts   REDIS_CLIENT token + RedisClient type
│   │   │   ├── redis.module.ts   Connects once, closes on shutdown; null when REDIS_URL unset
│   │   │   └── redis.health.ts   Terminus indicator: PING with timeout
│   │   ├── migrations/           TypeORM migrations (synchronize is always off)
│   │   ├── app.module.ts         Root module: Config + TypeORM + Redis + Cache + features
│   │   ├── data-source.ts        DataSource for the TypeORM CLI
│   │   └── main.ts               Bootstrap + global ValidationPipe
│   ├── test/
│   │   ├── health.e2e-spec.ts    HTTP e2e spec (supertest, no DB or Redis needed)
│   │   └── jest-e2e.json
│   ├── nest-cli.json
│   ├── package.json
│   ├── tsconfig.json             Extends ../tsconfig.base.json
│   └── tsconfig.build.json
├── frontend/                     React SPA (native ESM)
│   ├── src/
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── vite-env.d.ts
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json             Project references ↓
│   ├── tsconfig.app.json         src/
│   ├── tsconfig.node.json        vite.config.ts
│   └── vite.config.ts            Dev server :5173, proxies /api/* → backend
├── .claude/                      Claude Code setup
│   ├── agents/
│   │   ├── reviewer.md           Read-only code reviewer
│   │   └── migration-guard.md    Read-only entity/migration checker
│   └── hooks/
│       └── readonly-bash.mjs     Allowlist hook that keeps the agents read-only
├── .env.example                  One shared .env for compose, backend and Vite
├── docker-compose.yml            Postgres 17 + Redis 8
├── eslint.config.mjs             Single flat ESLint config for both packages
├── tsconfig.base.json            Shared strict TypeScript settings
├── .prettierrc.json / .editorconfig / .gitattributes   Formatting + LF line endings
├── .node-version / .npmrc        Node pin + engine-strict installs
├── CLAUDE.md                     Conventions and gotchas for Claude Code
└── package.json                  Workspaces + root scripts
```

### How the pieces connect

```mermaid
flowchart LR
    browser([Browser])

    subgraph frontend["frontend/ (Vite :5173)"]
        spa[React SPA]
        proxy["/api/* proxy<br/>(strips /api)"]
    end

    subgraph backend["backend/ (NestJS :3000)"]
        pipe[Global ValidationPipe]
        features["Feature modules<br/>(health, …)"]
        dbconf[buildDatabaseOptions]
        cache["CACHE_MANAGER<br/>(get / set / CacheInterceptor)"]
        rclient["REDIS_CLIENT<br/>(shared connection)"]
    end

    cli[TypeORM CLI<br/>data-source.ts]
    pg[(Postgres 17<br/>docker-compose)]
    redis[(Redis 8<br/>docker-compose)]
    env[/.env at repo root/]

    browser --> spa
    spa -- "fetch /api/health" --> proxy
    proxy -- "GET /health" --> pipe --> features
    features --> dbconf --> pg
    features --> cache --> rclient
    features -. "counters, pub/sub, …" .-> rclient
    rclient --> redis
    cli -- migrations --> dbconf

    env -. "POSTGRES_*, REDIS_PORT" .-> pg & redis
    env -. "PORT, DB_*, REDIS_URL, CACHE_*" .-> backend
    env -. DB_* .-> cli
    env -. VITE_* .-> frontend
```

### Shared tooling

```mermaid
flowchart TD
    base[tsconfig.base.json<br/>strict, noUncheckedIndexedAccess, …]
    base --> bts[backend/tsconfig.json<br/>nodenext · CommonJS · decorators]
    base --> fapp[frontend/tsconfig.app.json<br/>bundler · react-jsx]
    base --> fnode[frontend/tsconfig.node.json<br/>vite.config.ts]

    eslint[eslint.config.mjs<br/>type-aware typescript-eslint] --> b2[backend/** rules<br/>Node + Jest globals]
    eslint --> f2[frontend/** rules<br/>react-hooks, react-refresh]
    eslint --> prettier[eslint-config-prettier last<br/>Prettier owns formatting]
```

## Prerequisites

- Node.js ≥ 20.19 (developed on Node 26; pinned in `.node-version` for fnm/nvm) and npm ≥ 7
  - Check with `node --version` before running anything. An older Node fails with obscure errors such as
    `SyntaxError: Unexpected string`, and `.npmrc` makes `npm install` refuse to run on it.
- Docker (for the local Postgres and Redis containers)

## Getting started

```sh
cp .env.example .env      # shared by docker-compose, the backend and Vite
npm install
npm run db:up             # start Postgres + Redis and wait until healthy
npm run dev               # backend on :3000, frontend on :5173
```

Check it's alive: `curl http://localhost:3000/health`. The frontend dev server also proxies `/api/*` to the backend, so `http://localhost:5173/api/health` works too.

## Scripts (run from the repo root)

| Script                                 | What it does                                       |
| -------------------------------------- | -------------------------------------------------- |
| `npm run dev`                          | Backend (watch mode) + frontend dev server         |
| `npm run dev:backend` / `dev:frontend` | Run one side only                                  |
| `npm run build`                        | Build both packages                                |
| `npm run typecheck`                    | `tsc --noEmit` in both packages                    |
| `npm run lint` / `lint:fix`            | ESLint (shared root config, type-aware)            |
| `npm run format` / `format:check`      | Prettier                                           |
| `npm test`                             | Backend unit tests (Jest)                          |
| `npm run test:e2e`                     | Backend e2e tests (Jest + supertest, no DB needed) |
| `npm run db:up` / `db:down`            | Start / stop the Postgres and Redis containers     |

Database migrations (TypeORM CLI, `synchronize` is off):

```sh
npm run migration:generate -w backend -- src/migrations/<Name>
npm run migration:run -w backend
npm run migration:revert -w backend
```

## Working with Redis

There's one Redis connection, with two ways to use it. Both are global, so feature modules don't need to import anything.

**Caching (`CACHE_MANAGER`):** start here for anything that's "compute once, reuse for a while".

```ts
import { CACHE_MANAGER, CacheInterceptor } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

@Injectable()
export class ProductsService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async find(id: string) {
    const cached = await this.cache.get<Product>(`product:${id}`);
    if (cached) return cached;
    const product = await this.loadFromDb(id);
    await this.cache.set(`product:${id}`, product, 30_000); // TTL in milliseconds
    return product;
  }
}

// Or cache a whole GET response (keyed by URL, default TTL from CACHE_TTL_MS):
@UseInterceptors(CacheInterceptor)
@Get(':id')
findOne(@Param('id') id: string) { … }
```

**Raw Redis (`REDIS_CLIENT`):** for everything beyond a cache: counters, hashes, sorted sets, pub/sub, locks.

```ts
import { REDIS_CLIENT, type RedisClient } from '../redis/redis.client';

@Injectable()
export class ViewsService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: RedisClient | null) {}

  async recordView(id: string): Promise<number | null> {
    if (!this.redis) return null; // Redis disabled (REDIS_URL unset)
    return this.redis.incr(`views:${id}`);
  }
}
```

**Without Redis:** delete or comment out `REDIS_URL` in `.env`. The cache falls back to in-memory, `REDIS_CLIENT` is `null`, and `/health` stops checking Redis.

### Looking inside Redis

```sh
docker compose exec redis redis-cli   # open a shell on the container
```

| Command                               | What it shows                                                       |
| ------------------------------------- | ------------------------------------------------------------------- |
| `SCAN 0 MATCH nutrition::* COUNT 100` | Cache keys (prefix is `CACHE_NAMESPACE`). Prefer `SCAN` over `KEYS` |
| `GET nutrition::product:42`           | A cached value, as JSON `{"value": …, "expires": <unix ms>}`        |
| `PTTL nutrition::product:42`          | Milliseconds until it expires (`-1` = no expiry, `-2` = gone)       |
| `MONITOR`                             | Live stream of every command the app sends (Ctrl+C to stop)         |
| `INFO memory`                         | Memory usage                                                        |
| `DBSIZE` / `FLUSHDB`                  | Key count / delete everything in the current DB                     |

To see the health check react, run `docker compose stop redis`. `curl localhost:3000/health` then returns 503 with `redis: down`. After `docker compose start redis`, the client reconnects on its own.

## Notes

- NestJS 12 packages are ESM-only while the backend compiles to CommonJS, so Jest runs under
  `node --experimental-vm-modules` (see `backend/scripts/jest.mjs`), matching the official Nest 12 template.
- TypeScript is pinned to `~6.0`: typescript-eslint and ts-jest don't support TypeScript 7 yet.
- See `CLAUDE.md` for the full set of conventions (config loading, request pipeline, testing strategy).

## License

[MIT](LICENSE)
