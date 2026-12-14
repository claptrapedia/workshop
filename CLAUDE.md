# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local-only app that turns the Borderlands 1 Enhanced extract, the Borderlands Wiki and LootLemon into reviewed catalogue changes, then writes tested PostgreSQL `_DATA_` migrations into the separate database checkout. `SPEC.md` is the authority on behaviour and rules; `BUILD-NOTES.md` records judgement calls per chunk/feature; `UI-GUIDE.md` is screen content and layout. Read the relevant `SPEC.md` section before changing a rule, and update the spec and its tests together when a rule changes.

## Commands

Node 26.13.1 (`.nvmrc`), pnpm only (never npm/yarn). Code runs as `.ts` directly via Node's type stripping, no build step.

```sh
command pnpm install
pnpm dev                    # 127.0.0.1:7914, opens the browser (WORKSHOP_NO_OPEN=1 to skip, WORKSHOP_PORT to move)
pnpm test                   # all src/**/*.test.ts, serial, ~30s
WORKSHOP_LIVE=1 pnpm test   # also live wiki and LootLemon proofs
pnpm typecheck              # tsc --noEmit (TypeScript 7.0.2)
node --test src/server/test/runs.test.ts                         # one file
node --test --test-name-pattern="some name" src/server/test/x.test.ts  # one test
```

Do not add a `start` script or a production build (spec forbids both).

Tests need the extract zip at `CLAPTRAPEDIA_TEST_EXTRACT_ZIP` (defaults to the extractions checkout). The migration test needs Docker, the `claptrapedia-postgres:17.2` image and a free port 5433, and skips itself otherwise.

## Architecture

One Node process (`src/server/main.ts`): a hand-rolled router (`http.ts`, routes in `routes/*`) for `/api`, `/img`, `/ext`, an SSE stream at `/api/events`, and Vite in middleware mode serving the React client from `src/client` (MUI, TanStack Query, react-router). `src/shared` holds types and logic used by both sides (vocab, groups, prose checks).

- **Two databases, don't confuse them.** The workshop's own store is SQLite via `node:sqlite` (`server/store/db.ts`, schema inline) under `.data/store` alongside the unzipped extract and `activity.jsonl`. PostgreSQL is the catalogue: 5432 is the operator's catalogue (read-only from here, except **Apply locally** which runs the database checkout's `pnpm migrate`), 5433 is a disposable Docker container started per migration test (`server/migrate/docker.ts`). Staging/production are never touched.
- **Pipeline**: `extract/` (zip import, candidate/working-set rules, rarity) → `research/` (Find pages, sources, facts then prose drafts, cards) using `sources/` (wiki API, Playwright browser fetch, captures, game check) → `sql/` (plan, resolve refs, emit `INSERT ... ON CONFLICT DO UPDATE` with a fixed column mapping and literal encoder) → `migrate/` (dbmate test on 5433, export to `CLAPTRAPEDIA_DATABASE_DIR/db/migrations`, copy card images to `CLAPTRAPEDIA_SITE_DIR/public/img`). Same generator for per-item preview and final batch.
- **Agents** (`server/agents/`): no Anthropic/OpenAI API calls. Shells out to `claude -p --output-format json` or `codex exec`, falls back to the other CLI once on failure or a 5-minute hang (`WORKSHOP_HANG_MS`). Prose must be the agent's returned sentence; never template, concatenate or rewrite prose in code.
- **Work bar** (`server/work.ts`): the single progress/status surface. Long jobs report through `bus`, pushed to the client over SSE. Don't add other spinners, toasts or progress UI. `runs.ts` drives multi-item runs (pause/cancel/skip).
- **Catalogue schema** comes from the database repo's `db/schema.sql` and migrations, not this repo. Tables are `catalogue.*` qualified; ids are stable kebab-case chosen by the workshop. See SPEC "Database contract".
- `src/extension` is a plain-JS Chrome MV3 extension (excluded from tsconfig) that sends page selections back to the app.
- `src/data/img` is the working copy of card/enemy images (WebP to the site on export). `agents/ui` is a look-and-feel reference only (colour, type, density); never copy its layout or components, and its own CLAUDE.md does not apply to this app.

## Conventions and gotchas

- `tsconfig` uses `allowImportingTsExtensions` and `erasableSyntaxOnly`: import with `.ts` extensions; no enums, namespaces or parameter properties.
- `config.paths()` reads env at call time so tests can redirect the store. Test files set `WORKSHOP_DATA_DIR` (via `tempStore()`), `WORKSHOP_SKIP_ENV_FILE=1` and other env vars first, then `await import(...)` the modules under test. Keep that order or tests hit `.data/` and the real `.env`.
- Agent calls in tests use stub `claude`/`codex` scripts from `test/stubs.ts`, which route by prompt phrases (e.g. "Find the pages", "Decide the facts only", "catalogue prose"). Changing those phrases in prompts breaks the stubs.
- Tests cover the store and rules, not screen looks.
- `CLAPTRAPEDIA_CDP_URL` makes the browser fetcher attach to an existing Chrome instead of launching headless Chromium.
