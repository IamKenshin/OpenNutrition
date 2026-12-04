# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Personal nutrition tracking app. It is an npm-workspaces monorepo with two packages: `backend/` (NestJS API) and `frontend/` (React SPA). Food data is the USDA Foundation Foods dataset (see the import command below). Endpoints so far:

- `GET /health`
- `GET /foods?q=…&limit=20&offset=0`: fuzzy search by description (pg_trgm word similarity, tolerates typos). Ranking puts the whole, raw food first: foods whose name (the first comma part of the USDA description, or the second after a group word like "Nuts") matches the query after English stemming, then fewer processing words (juice, canned, flour…), then "raw"/"fresh"/"whole". The rules and word lists are in `backend/src/foods/food-search.ts`. Each match includes `energyKcal`.
- `GET /foods/:fdcId`: one food with all nutrients (per 100 g), portions, and calories resolved by `resolveEnergyKcal` in `backend/src/foods/energy.ts` (USDA nutrient 1008, then 2048, then 2047; `null` when none exists), and `macros` (protein, carbs, fat in g) resolved by `resolveMacros` in `backend/src/foods/macros.ts`.

The frontend is a single search page (`frontend/src/App.tsx`, built from components; see "Frontend components and styles"): it shows the top 4 search matches as cards with calories and macros per 100 g (one search request, then the detail endpoint for each match in parallel).

## Commands

Run these from the repo root:

```sh
cp .env.example .env        # first time; one shared .env for compose + backend + vite
npm install
npm run db:up               # Postgres 17 + Redis 8 in Docker, waits until healthy (db:down to stop)
npm run dev                 # backend :3000 (nest --watch) + frontend :5173 (vite), via concurrently
npm run lint                # ESLint over the whole repo (type-aware); lint:fix to autofix
npm run format:check        # Prettier; `npm run format` to write
npm run typecheck           # tsc --noEmit in both workspaces
npm test                    # backend unit tests (src/**/*.spec.ts)
npm run test:e2e            # backend e2e tests (test/**/*.e2e-spec.ts), no DB required
npm run build
```

Running a single test. Pass Jest arguments to the **workspace** script. The root `test:e2e` wrapper does not forward Jest flags such as `-t`.

```sh
npm test -w backend -- src/health/health.controller.spec.ts   # one file
npm test -w backend -- -t "database ping"                     # by test name
npm run test:e2e -w backend -- -t "503"
```

Migrations use the TypeORM CLI through `backend/src/data-source.ts`. `synchronize` is always off, so every schema change needs a migration:

```sh
npm run migration:generate -w backend -- src/migrations/<Name>
npm run migration:run -w backend      # also: migration:revert, migration:show
```

Food data comes from the USDA FoodData Central **Foundation Foods** JSON download (`FoodData_Central_foundation_food_json_*.json`). Load it after migrating. It is safe to re-run with a newer release: foods are upserted by `fdc_id`, and their nutrients and portions are replaced.

```sh
npm run import:foundation -w backend -- path/to/FoodData_Central_foundation_food_json_2026-10-29.json
```

## Environment gotchas

- **Node ≥ 20.19 is required** (developed on Node 26, pinned in `.node-version`). This machine also has an old system Node 14 at `C:\Program Files\nodejs`. fnm only provides Node 26 in shells where `fnm env` has run. If you see `SyntaxError: Unexpected string` or npm 6-style `npm ERR! code ELIFECYCLE`, the wrong Node is active. `.npmrc` sets `engine-strict=true`, so `npm install` fails fast on an unsupported Node.
- **TypeScript is pinned to `~6.0` on purpose.** Do not upgrade to TypeScript 7: typescript-eslint (`<6.1`) and ts-jest (`<7`) don't support it yet. TS 6 requires an explicit `rootDir` when `outDir` is set, and deprecates `baseUrl`.
- **NestJS 12 packages are ESM-only, while the backend compiles to CommonJS** (`module: nodenext`, no `"type": "module"`). As a result:
  - Jest must run under `node --experimental-vm-modules` through `backend/scripts/jest.mjs`. Always use the npm scripts. Bare `jest` / `npx jest` fails with "Must use import to load ES Module". The launcher resolves `jest` by module name because workspaces hoist it to the root `node_modules`.
  - Keep relative imports extensionless in backend code (CJS-style). The frontend is a native ESM package (`"type": "module"`).
  - ESM/CJS dual packages such as `keyv` load a _different copy_ depending on how they're imported. `@nestjs/cache-manager` imports `keyv` as ESM, so `app.module.ts` loads it with `await import('keyv')`. A static import would load the CJS build, and TypeScript would reject it as "`Keyv<any>` is not assignable to `Keyv<any>`".
- **Cache TTLs are milliseconds** (cache-manager v7), both `CACHE_TTL_MS` and the `ttl` argument of `cache.set(key, value, ttl)`.
- **Terminus 12 API:** `HealthCheckError` no longer exists. A health indicator reports failure by _resolving_ `{ <key>: { status: 'down' } }`, not by throwing. Tests mock it that way (see `backend/test/health.e2e-spec.ts`).

## Architecture

### Config and env loading

There is one `.env` at the repo root. Each consumer reads it differently:

- `docker-compose.yml` reads `POSTGRES_*` and `REDIS_PORT`.
- The backend's `ConfigModule` (`backend/src/app.module.ts`) loads `.env` from both `cwd` and `cwd/..`, so it works whether started from `backend/` (npm workspace) or from the root.
- `data-source.ts` loads the same paths with `dotenv`, for the TypeORM CLI, which runs outside Nest.
- Vite (`frontend/vite.config.ts`) sets `envDir` to the repo root. Only `VITE_*` variables reach the browser.

### Database config is defined once

`backend/src/config/database.config.ts` exports `buildDatabaseOptions(envReader)`. Two places use it:

- the Nest app (`TypeOrmModule.forRootAsync` with `ConfigService`, plus `autoLoadEntities: true`);
- the CLI `DataSource` (`process.env`, entities found by the `**/*.entity.{ts,js}` glob).

Change connection settings in that function, not in either consumer. New entities register through `TypeOrmModule.forFeature([...])` in their feature module. The CLI finds them by the `*.entity.ts` filename convention, so keep that suffix.

### Cache and Redis

`backend/src/config/redis.config.ts` exports `buildRedisOptions(envReader)`, the only place that reads `REDIS_URL`, `CACHE_TTL_MS` and `CACHE_NAMESPACE`. Change Redis settings there.

There is one Redis connection, with two ways in:

- **`CACHE_MANAGER`** (`@nestjs/cache-manager`, registered globally in `app.module.ts`) is for get/set/del with a TTL, and `@UseInterceptors(CacheInterceptor)` caches GET responses. Prefer it for plain caching. Keys are stored as `<CACHE_NAMESPACE>::<key>`.
- **`REDIS_CLIENT`** (`backend/src/redis/redis.module.ts`, a `@Global()` module) is the raw `@redis/client` client, for anything beyond a cache: counters, hashes, sorted sets, pub/sub, locks. Inject it with `@Inject(REDIS_CLIENT)` and type it as `RedisClient | null` (both from `redis/redis.client.ts`). The cache store is built on this same client.

**In-memory fallback:** when `REDIS_URL` is unset or blank, `REDIS_CLIENT` is `null`, `CACHE_MANAGER` uses an in-process memory store, and `GET /health` skips the Redis check. Code that injects `REDIS_CLIENT` must handle `null`, either with a fallback or by failing clearly. Never assume it's set.

**Connection lifecycle:** if Redis is down at startup, `RedisModule` waits and retries, so the app does not listen until Redis is reachable (the same as Postgres). After a dropped connection the client reconnects by itself, and `RedisModule` logs one error per outage plus `Reconnected`. `RedisHealthIndicator` reports `down` without sending a command while the client isn't ready, because commands sent while disconnected wait in the client's offline queue instead of failing.

### Backend request pipeline

`main.ts` installs a global `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`. Request DTOs should be classes decorated with class-validator. Unknown properties are rejected with 400, not silently stripped. If the database is unreachable at startup, `TypeOrmModule` retries the connection and the app does not listen until it connects.

### Testing strategy

- **Unit specs** live next to their source (`src/**/*.spec.ts`; Jest `rootDir` is `src`, configured in `backend/package.json`) and replace collaborators with `Test.createTestingModule` plus `useValue` mocks.
- **E2E specs** (`backend/test/`) boot real Nest modules over HTTP with supertest. They import the _feature_ module (for example `HealthModule`), not `AppModule`, and override DB- and Redis-touching providers (for example `RedisHealthIndicator`), so they need neither Postgres nor Redis.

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

The backend has no global route prefix and no CORS setup. In dev, the frontend calls `/api/*`. Vite proxies that to `VITE_API_PROXY_TARGET` (default `http://localhost:3000`) and strips `/api`, so `/api/health` reaches `GET /health`.

### Lint and format

A single flat config, `eslint.config.mjs` at the root, covers both packages, with type-aware `typescript-eslint` via `projectService`. It has per-path overrides:

- `backend/**`: Node globals, plus Jest globals and relaxed `no-unsafe-assignment` / `unbound-method` in specs.
- `frontend/**`: browser globals, `react-hooks`, `react-refresh`.

`eslint-config-prettier` comes last. Formatting is owned by Prettier (`.prettierrc.json`: single quotes, trailing commas, width 100, LF), not ESLint. Line endings are LF everywhere (`.gitattributes`, `.editorconfig`).

TypeScript strictness lives in `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`) and both packages extend it. The frontend uses project references (`tsconfig.app.json` for `src/`, `tsconfig.node.json` for `vite.config.ts`).
