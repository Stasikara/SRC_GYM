# TECHNICAL_DECISIONS

## D1 — Standalone PWA, no server
Goal per master prompt: web app installable via PWA, offline-capable, hosted free on GitHub Pages. Backend/PostgreSQL/Telegram become legacy archive; not deleted.

## D2 — IndexedDB via Dexie.js
Dexie gives typed tables, schema versioning (`db.version(n).stores(...)`) for safe upgrades, and transactions. Tables mirror backend schema minus `user_id` (single local profile; multi-user not needed without auth).

## D3 — Keep backend semantics
- `microcycles.number` unique within a cycle, range 1..12 → enforced in store + UI.
- `training_days.day_of_week` unique within a microcycle → enforced.
- Deletes cascade: cycle → microcycles → days → blocks/sessions → results. Implemented in store transactions.
- IDs remain auto-increment integers (Dexie `++id`), preserving existing types.

## D4 — Hash-based routing instead of react-router
GitHub Pages serves only existing files; SPA fallback needs a 404.html hack. Hash routing (`#/cycles/1`) works everywhere, is PWA-friendly, and avoids an extra dependency. Simple `useHashRoute` hook.

## D5 — vite-plugin-pwa (Workbox) for service worker
Generates precache manifest with hashed assets, provides manifest.json injection and icons handling. `registerType: 'autoUpdate'` for version updates.

## D6 — Dark UI from scratch
New design system (CSS variables): dark background, card-based layout, accent color. Reuse class names where convenient but rewrite index.css.

## D7 — Calculation engine deferred
Excel model `cycle8 (1).xlsm` was never ported to backend (API stored manual weights). Without a verified spec we must not invent formulas. Store planned `percent`/weights as before; analytics computes only verifiable aggregates (volume = sets×reps×weight, counts, weight progression per exercise).

## D8 — Backup format
JSON export `{version: 1, exported_at, data: {exercises, cycles, microcycles, days, blocks, sessions, results, settings}}`. Import validates version + required arrays before writing; uses Dexie `bulkPut` in transaction after clearing tables (with confirmation).

## D9 — Exercise illustrations (historical; superseded by D12)
The earlier implementation used generated exercise SVG plates and synchronized
media paths in IndexedDB. The user later chose to remove all exercise images;
see D12. This decision is historical and does not describe the active UI.

## D10 — Bottom navigation, not top tabs
Per user request (LMS СРЦ reference): fixed bottom bar with 4 tabs,
safe-area padding (`env(safe-area-inset-bottom)`), red active state.
History/Analytics/Settings moved under "Ещё" hub (`MoreHub`) to keep 4 tabs;
all existing hash routes preserved — deep links still work.

## D11 — Cycle view modes & per-run completion tracking (Dexie v2)
Added `cycle_runs` and `exercise_completions` tables in Dexie v2 rather than
storing completion flags on `exercise_blocks` or mixing them into
`training_sessions`/`training_results`. Each checkmark belongs to
`(run_id, training_day_id, exercise_block_id)`. Starting a new run
(`startNewCycleRun`) deactivates the prior active run (`is_active=false`) while
preserving its completions and all workout session history, and creates a clean
new run (`run_number + 1`). `backup.ts` exports both tables and imports them
with `?? []` fallback so older v1 JSON backups remain compatible.

## D12 — Text-only exercise library and safe exercise lifecycle (Dexie v3)
Exercise images, their generated maps/components/scripts/assets and image
pre-caching were removed. The library stores custom exercise metadata directly
in the existing `exercises` object store and adds optional `hidden`/`archived`
fields without changing indexes. Dexie v3 removes only the obsolete `media`
property from existing exercise objects; all stores, IDs and workout relations
are preserved. Built-ins are hidden/restored, unused custom records can be
deleted, and custom records referenced by blocks or results are archived in
place. Backup format remains v1 and strips obsolete media properties on import.
