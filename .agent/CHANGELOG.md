# CHANGELOG

## 2026-12-11 — Session 1: full conversion to standalone PWA

### Backup
- `../SRC_GYM_backup_<ts>/` — full copy of legacy sources + `.env` (local only).

### Frontend rewritten (frontend/)
- Deleted `src/api.ts` (Telegram initData HTTP client) and `src/declare.d.ts`;
  removed `@telegram-apps/sdk` dependency and vite proxy/external config.
- Added deps: `dexie@4.4.7`, `vite-plugin-pwa@0.20.5`, `vitest@2.1.9`,
  `fake-indexeddb` (dev). Node scripts: `test`, `typecheck`, `icons`.
- New files:
  - `src/types.ts` — domain types (Cycle, Microcycle, TrainingDay, ExerciseBlock,
    TrainingSession(+completed_at), TrainingResult, nested tree types, SessionSummary).
  - `src/db.ts` — Dexie DB `srcgym` v1 with compound indexes
    `[cycle_id+number]`, `[microcycle_id+day_of_week]`.
  - `src/store.ts` — CRUD mirroring backend semantics: unique microcycle number
    1..12 per cycle, unique day_of_week per microcycle, cascade deletes in
    transactions, `cycleTree`/`dayTree` nested reads, `listSessionHistory`,
    settings get/set. `StoreError` for domain errors.
  - `src/analytics.ts` — `resultVolumeKg` (kg×reps×sets), session aggregates,
    per-exercise max weight, chronological progression, weightDelta,
    dashboardStats.
  - `src/backup.ts` — export/import JSON `{app:'srcgym',version:1,data:{...}}`,
    `validateBackup`/`parseBackup`, transactional `importBackup` (clear+bulkPut).
  - `src/router.ts` — hash router with `:param` patterns.
  - `src/views/Dashboard.tsx` — stats grid, active cycle, quick actions, recent sessions.
  - `src/views/Cycles.tsx` — list/create/rename/delete cycles.
  - `src/views/CycleDetail.tsx` — microcycle/day/block/session management
    (ported from old App.tsx, now store-based; added hide/show day,
    plan-vs-complete session buttons, percent field on blocks).
  - `src/views/ExerciseLibrary.tsx` — search, category filter, multi-joint filter,
    CRUD with categories.
  - `src/views/History.tsx` — completed sessions list with expandable result tables.
  - `src/views/Analytics.tsx` — per-exercise weight sparkline + progression table,
    per-session volume bar chart, max weight + delta badges.
  - `src/views/Settings.tsx` — export/import/wipe, theme toggle, version info.
  - `src/__tests__/` — 25 vitest tests.
  - `src/vite-env.d.ts`, `scripts/gen-icons.mjs`, `public/icons/*.png`.
- `App.tsx` rewritten: topbar nav, hash routes, offline banner, global error banner.
- `index.css` fully rewritten: dark theme design system + `[data-theme='light']`.
- `index.html`: manifest link, theme-color, icons, ru lang.
- `vite.config.ts`: `base:'./'`, VitePWA(generateSW, autoUpdate, precache glob,
  fonts runtime cache), `__APP_VERSION__` define.
- `main.tsx`: `registerSW`, theme bootstrap.

### Root
- `.github/workflows/deploy-pages.yml` — CI: npm ci → tsc → vitest → build →
  upload-pages-artifact → deploy-pages.
- `README.md` rewritten for new architecture + legacy notes + Pages instructions.
- `.agent/` created (PROJECT_STATE, CHANGELOG, TECHNICAL_DECISIONS, NEXT_AGENT).

### Verification
- `tsc --noEmit` clean; `vitest run` 25/25; `vite build` OK (sw.js + manifest);
  `vite preview` curl checks 200 for /, manifest, sw.js, icon.
- Bug found by tests: `dashboardStats.lastSessionAt` depended on input order —
  fixed to compute max `completed_at`.

### Not done / next
- Real-browser/PWA-install verification pending.
- GitHub repo + Pages enablement is a user action.
- Excel calc engine port pending (needs formula verification).

## 2026-12-12 — Session 2: red/black redesign, bottom nav, exercise library + media

### Design system
- `src/index.css` rewritten to red/black palette: `--bg #0a0a0b`, `--card #17171a`,
  `--accent #e5323e` (+ burgundy/dark-red vars, accent-soft/glow, shadows,
  gradients). Blue palette removed. `[data-theme='light']` red-tinted light theme kept.
- Buttons/cards/inputs/chips/badges/nav restyled to the same system;
  `--nav-h` safe-area var added.

### Navigation
- `src/App.tsx`: top section nav replaced by fixed bottom nav (4 tabs:
  Обзор / Циклы / Упражнения / Ещё), safe-area padding, red active item,
  content bottom padding so nav never overlaps.
- New `src/views/MoreHub.tsx` — hub screen linking to История / Аналитика /
  Настройки (+ version). Routes `history|analytics|settings|more` kept;
  "Ещё" tab highlights for all of them.
- `src/icons.tsx` — inline SVG icon set (home, cycles, dumbbell, grid).

### Exercise library
- `src/data/exerciseCatalog.ts` — built-in catalog: **158 exercises**, 13
  categories, fields: category, equipment, exercise_type (base/isolation/
  cardio/other), muscles_secondary.
- `src/store.ts` `ensureExerciseCatalog()` — seeds once (`catalog_seed_v2`
  flag), backfills `media` for previously seeded built-ins, never touches
  user exercises.
- `src/views/ExerciseLibrary.tsx` — rewritten: search (name/category/
  equipment/secondary muscles), category chips incl. custom categories,
  "Мои" filter, responsive `exercise-grid` cards with thumbs, custom-exercise
  form; `ExerciseDetail` shows category, secondary muscles, equipment,
  type, multi-joint flag, media, delete (non-builtin only).
- `ExerciseThumb` — renders `<img>` for image/gif/webp, `<video>` for
  mp4/webm/mov, emoji placeholder per category otherwise.
- `src/components/ExercisePicker.tsx` — searchable dropdown (150 results)
  integrated in `CycleDetail` (add exercise block to a day) and
  `WorkoutRows` (session result rows).

### Exercise media
- Researched sources: no free quality GIF/video API exists. wger.de provides
  CC-BY-SA exercise database images via public API (no key).
- `scripts/fetch-exercise-media.mjs` — maps 50 flagship RU catalog names to
  wger EN exercises with scored matching (exact/prefix/word-boundary),
  prefers matches that have images, downloads `thumbnails.medium` PNGs to
  `public/exercises/`, generates `src/data/exerciseMedia.ts`.
- Result: **46 catalog exercises mapped → 40 unique images (~1.9 MB)**.
  Missing (placeholder): Тяга Т-грифа, Жим Арнольда, Подъём гантелей на
  бицепс, Фермерская ходьба (no wger entry/image).
- `vite.config.ts` glob `**/*.png` already precaches them → fully offline.
- License note: wger images are CC-BY-SA 4.0 — attribution recommended;
  noted in generated file header.

### Verification
- `tsc --noEmit` clean; `vitest run` 25/25; `vite build` OK (52 precache
  entries, ~2.1 MB); `vite preview` — `/` and `exercises/ex19.png` → 200,
  sw.js contains all 40 exercise image URLs.
- Fixed during work: media filename collisions across script runs
  (wipe + regenerate), PNG wrongly routed to `<video>` (extension check),
  Dexie `UpdateSpec` rejected `updated_at` on Exercise (field doesn't exist).

### Not done / next
- Real-browser check of new nav/grid/picker still pending.
- GitHub repo + Pages enablement is a user action.
- Excel calc engine still not ported.

## 2026-12-11 — Exercise library management and removal of exercise media

### Exercise media removed
- Deleted exercise illustration assets, generated media maps, media display
  component, image-generation/download scripts and image-specific tests.
- Removed media thumbnails/previews from the library, cycle views and exercise
  picker. Exercise cards and lists now use text only.
- Removed SVG assets from the service-worker precache glob. App installation
  icons remain; no exercise images are shipped or cached.

### Library and data safety
- Added custom exercise creation/editing for name, category, main/secondary
  muscles, equipment and base/isolation/cardio type.
- Added search, category/muscle filters, built-in/custom and visible/hidden
  filters; built-in entries can be hidden and restored.
- Unused custom entries can be deleted. Used entries are archived/hidden without
  deleting blocks, sessions, results, completions or history. Built-in entries
  cannot be edited or deleted.
- Dexie v3 retains the prior stores and indexes and removes only legacy
  `media` properties from exercise records. Backup format stays at v1; custom
  and hidden exercise data round-trips, and old backups remain supported.

### Verification
- `npx tsc --noEmit` — passed.
- `npx vitest run` — 31/31 passed.
- `npm run build` — passed; precache 12 entries (360.22 KiB).
- `git diff --check` — passed.
- Headless Edge served the production shell but did not complete IndexedDB
  initialization; an interactive mobile/offline browser check remains unverified.

## 2026-12-11 — Session 3: Simple/Advanced cycle modes + unified textbook SVG illustrations

### Two cycle view modes & cycle runs
- `src/types.ts`, `src/db.ts` (Dexie v2): added `CycleViewMode`, `CycleRun`
  (`cycle_runs`), and `ExerciseCompletion` (`exercise_completions`).
- `src/store.ts`: added `listCycleRuns`, `getOrCreateActiveRun`,
  `startNewCycleRun`, `listRunCompletions`, `setBlockCompletion`; updated
  cascade deletes (`deleteCycle`, `deleteMicrocycle`, `deleteDay`, `deleteBlock`)
  and `ensureExerciseCatalog()` media sync.
- `src/backup.ts` & `src/views/Settings.tsx`: export/import/wipe now include
  `cycle_runs` and `exercise_completions` while staying backward-compatible
  with legacy v1 backups.
- `src/views/CycleDetail.tsx` & `src/index.css`:
  - Segmented mode switcher (`Простой` / `Продвинутый`) persisted in `settings`
    and `localStorage`.
  - **Простой режим** (`SimpleCycleView`): clean, read-only list of cycle
    microcycles, training days, exercise thumbnails, names, and sets/reps/weight/%
    when present (no checkboxes or progress bars).
  - **Продвинутый режим** (`AdvancedCycleView`): per-day progress (`N из M
    упражнений выполнено` + progress bar), touch-friendly checkboxes persisted in
    IndexedDB, cycle run selector, `Начать новое прохождение`, toggleable
    `Редактировать` constructor mode, technique preview modal, and session/result
    logging.

### Unified textbook SVG illustrations
- Deleted legacy mixed wger `.png` files (`public/exercises/*.png`).
- `scripts/gen-exercise-svgs.mjs`: generates **88 black-and-white anatomical
  textbook SVG plates** (`320×240`, `#111111` ink on `#ffffff`, two-phase
  dashed+solid motion diagrams with trajectory arrows, zero colors/gradients),
  mapping **138 of 158** catalog exercises accurately and providing
  `_placeholder.svg` for the remaining 20 niche/abstract entries and custom
  user exercises.
- `src/components/ExerciseThumb.tsx`: shared 4:3 illustration component integrated
  into `ExerciseLibrary`, `ExerciseDetail`, `ExercisePicker`, `CycleDetail`
  (both Simple and Advanced modes), and `WorkoutRows`.

### Verification
- `npx tsc --noEmit` — clean.
- `npx vitest run` — **31/31 tests** across 4 test files (`analytics`, `backup`,
  `media`, `store`).
- `npm run build` — OK (100 precache entries, 954.15 KiB).
- Headless Edge E2E (390×844 mobile viewport) — verified Simple/Advanced mode
  switching, reload persistence, new cycle runs isolating completions while
  keeping history, SVG rendering in all places, offline banner, and zero
  horizontal overflow.
