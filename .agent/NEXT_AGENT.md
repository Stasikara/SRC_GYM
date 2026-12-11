# NEXT_AGENT

SRC_GYM is an offline-first standalone PWA. Before continuing, read
`.agent/PROJECT_STATE.md`, `.agent/CHANGELOG.md`, `.agent/TECHNICAL_DECISIONS.md`
and `.agent/FINAL_REPORT.md`, then verify current code rather than relying only
on this note.

## Active code and conventions

- `frontend/` is the active React + TypeScript + Vite app. Do not rewrite it.
- `src/db.ts` is the Dexie schema; schema v3 preserves the v2 stores and indexes.
  `src/store.ts` is the only layer for exercise/cycle data access.
- The exercise catalog is in `src/data/exerciseCatalog.ts`. User-created and
  built-in exercises share the IndexedDB store; hidden entries remain available
  to existing cycle/history relations but are omitted from ordinary selection.
- Deleting a custom exercise with planned blocks or results archives/hides it;
  never remove its associated blocks, sessions, results, completion marks or
  history. Built-ins may be hidden/restored, not edited/deleted.
- `src/backup.ts` uses backup format v1 and must remain compatible with older
  backups. Cycle runs and per-exercise completions are also backed up.
- Exercise UI is text-only. Do not reintroduce exercise images, media maps,
  image generation, thumbnails or service-worker media caching.
- Hash routing and the fixed four-tab bottom navigation are established.
  Red/black CSS variables live in `src/index.css`.
- Backend, bot, Docker, database archive and Excel file are legacy; leave them
  untouched. Do not read `.env`, commit or push.

## Checks

From `frontend/`: `npx tsc --noEmit`, `npx vitest run`, `npm run build`.
Current state and any remaining browser verification are documented in
`PROJECT_STATE.md` and `FINAL_REPORT.md`.
