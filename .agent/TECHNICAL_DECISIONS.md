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
