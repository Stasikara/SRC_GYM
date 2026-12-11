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
