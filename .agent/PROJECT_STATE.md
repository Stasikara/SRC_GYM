# PROJECT_STATE — SRC_GYM

Last updated: 2026-12-11

## Active application

- `frontend/` is the active standalone React 18 + TypeScript + Vite PWA.
- `src/db.ts` uses Dexie/IndexedDB database `srcgym`, schema v3, retaining all
  ten stores and indexes from v2. The v3 upgrade removes only obsolete exercise
  `media` properties; it does not delete or recreate records.
- `src/store.ts` owns IndexedDB access and validation. Cycle/microcycle/day,
  block, session, result, cycle-run, completion and settings data remain intact.
- `src/data/exerciseCatalog.ts` seeds the 158 built-in exercises.
- `src/views/ExerciseLibrary.tsx` provides name search, category and muscle
  filters, built-in/custom and visible/hidden filters, create/edit, hide/restore,
  and safe custom exercise removal.
- `src/backup.ts` retains backup format v1. User exercise fields and visibility
  state are included automatically; old backups remain importable and obsolete
  exercise media fields are discarded on import.
- Cycle simple/advanced modes, per-run completion tracking, history, analytics,
  red/black theme, bottom navigation, offline storage and PWA remain active.
- There is no exercise image/media system. Exercise library, cycle rows and
  pickers are text-only. PWA app icons remain; no exercise images are precached.

## Exercise data rules

- New custom exercises store name, category, primary/secondary muscles,
  equipment, type, `is_multi_joint`, timestamps and ownership in IndexedDB.
- Built-in exercises can be hidden/restored but not edited or physically deleted.
- Unused custom exercises are deleted. If a custom exercise has a planned block
  or training result, deletion archives and hides the exercise in place; no
  exercise blocks, sessions, results, history or completion marks are removed.
- Hidden/archived entries are excluded from standard library results and new
  exercise pickers. Existing cycle/history references still resolve by ID.

## Verification

- `npx tsc --noEmit` — passed.
- `npx vitest run` — 31 tests passed across 3 test files.
- `npm run build` — passed; PWA precache contains 12 app assets (360.22 KiB).
- `git diff --check` — passed.
- Production preview returned HTTP 200. Headless Edge rendered the app shell but
  remained on the loading state while initializing IndexedDB, so interactive
  mobile visual/offline browser verification is still unconfirmed.

## Legacy archive

`backend/`, `bot/`, `docker-compose.yml`, `database/` and `cycle8 (1).xlsm`
remain untouched. The Excel calculation engine is still deferred; weights remain
manually entered.
