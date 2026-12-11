# NEXT_AGENT

You are continuing autonomous development of SRC_GYM (Telegram Mini App → standalone PWA).

## Before doing anything
1. Read `.agent/PROJECT_STATE.md`, `.agent/CHANGELOG.md`, `.agent/TECHNICAL_DECISIONS.md`.
2. Verify real file state — code wins over docs.
3. Find the last completed stage and continue from `NEXT STEP` in PROJECT_STATE.md.

## Project layout
- `frontend/` — the NEW standalone PWA (React+TS+Vite, Dexie/IndexedDB). This is the active codebase.
- `backend/`, `bot/`, `docker-compose.yml`, `database/` — LEGACY, keep untouched.
- `cycle8 (1).xlsm` — Excel source model, calculations not ported.
- `.agent/` — agent state (update after every stage).
- Backup of original project: `../SRC_GYM_backup_*`.

## Conventions
- Hash routing (`#/...`), no react-router.
- Store layer: `frontend/src/db.ts` (Dexie schema) + `frontend/src/store.ts` (CRUD with backend-equivalent validation). UI calls store, never Dexie directly.
- Business rules: microcycle number 1..12 unique per cycle; day_of_week unique per microcycle; cascade deletes.
- Dark UI, CSS variables in `frontend/src/index.css`.
- Typecheck: `cd frontend && npx tsc --noEmit`. Build: `npm run build`. Tests: `npx vitest run`.
- NEVER delete legacy dirs, never touch `.env` contents, never push anywhere.

## Current stage
See PROJECT_STATE.md → "Next concrete step".
