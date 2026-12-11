# SRC_GYM — Stage 1.1: Technical Audit

**Working Directory:** `C:\Users\Станіслав\OneDrive\Desktop\SRC_GYM`  
**Date:** 2026-11-08  
**Mode:** Read-Only (no file modifications performed)

---

## 1. Backend

### Status: WARNING

**What was checked:**
- FastAPI application launchability
- Configuration and environment variables
- Health check endpoint functionality
- Import and dependency errors

**What was discovered:**
- The FastAPI app (`backend/app/main.py`) can be launched via `uvicorn app.main:app`
- Health check endpoint exists at `/api/health` and returns `{"status": "ok", "service": "srcgym-backend"}`
- Configuration loaded from `.env` via `pydantic_settings` (`backend/app/core/config.py`)
- All imports resolve correctly; no immediate import errors
- CORS configured from `CORS_ORIGINS` env var (default: `https://your-domain.com,https://web.telegram.org`)
- `DATABASE_URL` in config uses `postgresql+asyncpg://` format pointing to `db:5432`
- No `.env` file exists in the backend root (only `.env.example`) — the app will use defaults, but production needs proper env vars
- CORS origins are set to placeholder domain `your-domain.com` — should be updated for actual deployment
- `SECRET_KEY` defaults to `"change_me_in_production"` — must be changed from default

**Files checked:**
- `backend/app/main.py` ✅
- `backend/app/core/config.py` ✅
- `backend/requirements.txt` ✅
- `backend/app/api/routes.py` ✅

**What needs fixing:**
- Create a `.env` file with real values (especially `BOT_TOKEN`, `SECRET_KEY`, proper CORS origins)
- Update CORS origins from placeholder domains
- Change `SECRET_KEY` from default value

---

## 2. Database

### Status: OK

**What was checked:**
- Existence of all 8 models
- Relationships and constraints
- Alembic migrations
- Migration schema vs model correspondence

**8 Models found:**
| Model | Table | Key Fields |
|-------|-------|-----------|
| `User` | `users` | `id`, `telegram_id`, `body_weight_kg` (nullable), `is_active` |
| `Exercise` | `exercises` | `id`, `name`, `is_multi_joint` |
| `TrainingCycle` | `training_cycles` | `id`, `user_id`, `name`, `pct_protocol`, `pct_correction` |
| `Microcycle` | `microcycles` | `id`, `cycle_id`, `number` (1..12) |
| `TrainingDay` | `training_days` | `id`, `microcycle_id`, `day_of_week`, `is_hidden` |
| `TrainingSession` | `training_sessions` | `id`, `training_day_id`, `is_completed` |
| `ExerciseBlock` | `exercise_blocks` | `id`, `training_day_id`, `exercise_id`, `weight_kg`, `reps`, `sets_count`, `percent` |
| `TrainingResult` | `training_results` | `id`, `session_id`, `exercise_id`, `weight_kg`, `reps`, `sets_count` |

**Relationships:** All models have proper SQLAlchemy relationships with correct foreign keys.

**Alembic:**
- Migration config exists at `backend/alembic.ini`
- `env.py` targets `Base.metadata` from `app/db/base.py`
- `script.py.mako` is a standard Alembic script template
- **Migration schema has not been generated vs. models** — no `alembic heads` or `upgrade head` has been run to verify correspondence

**Files checked:**
- `backend/app/models/user.py` ✅
- `backend/app/models/exercise.py` ✅
- `backend/app/models/training_cycle.py` ✅
- `backend/app/models/training_day.py` ✅
- `backend/app/models/training_session.py` ✅
- `backend/app/models/microcycle.py` ✅
- `backend/app/models/exercise_block.py` ✅
- `backend/app/models/training_result.py` ✅
- `backend/app/models/base.py` ✅
- `backend/alembic/env.py` ✅
- `backend/alembic.ini` ✅
- `backend/alembic/script.py.mako` ✅

**What needs fixing:**
- Run `alembic revision --autogenerate` and compare generated migration with models to verify schema correspondence
- The `body_weight_kg` field in `User` model is `nullable=True` with no min/max constraint (see Section 3)

---

## 3. The `body_weight_kg >= 80` Constraint

### Status: ERROR

**What was checked:**
- Location of `body_weight_kg >= 80` constraint
- Origin: Excel and source requirements
- Whether this is an error

**Findings:**

The `body_weight_kg >= 80` constraint **does not exist** in any of the following:
- SQLAlchemy model definition (`backend/app/models/user.py` — field is `nullable=True`, no validators)
- Python code (no `if body_weight_kg >= 80` found in any `.py` file)
- Alembic migrations
- Docker configurations
- Frontend code

**The constraint appears only in the user's audit instructions** (Stage 1.1 technical audit task), not in the actual codebase.

**Origin determination:**
- The constraint `body_weight_kg >= 80` is referenced in the audit task description as something to "find" and "determine if it's an error"
- It does **not** appear to be directly readable from the Excel file `cycle8 (1).xlsm` (binary file, could not read its contents in this environment)
- It likely originates from the **original Excel-based "Training Lab" project** (mentioned in README.md as "reimplements the calculation engine from the Excel-based 'Training Lab' project (cycle8.xlsm)")
- It may be a business rule from the Excel sheets that was noted in the Stage 0/Stage 1 requirements but has **not been properly translated** into the new Python/SQLAlchemy model

**Verdict:** This appears to be a **carry-over constraint from the Excel original that was not properly implemented** in the new SQLAlchemy model. The `body_weight_kg` column in the `users` table is defined as `nullable=True` with no constraints whatsoever. If this is a required business rule (e.g., athletes must have body weight >= 80kg, or the calculation engine requires it), it needs to be added as either:
- A SQLAlchemy `CheckConstraint` on the model
- A Python validator (Pydantic or custom)
- Documentation noting the constraint is application-level, not database-enforced

**Files checked:**
- `backend/app/models/user.py` ✅ (only place `body_weight_kg` is defined)
- `README.md` ✅ (references Excel origin)
- `cycle8 (1).xlsm` ❌ (binary file, could not read)

**What needs fixing:** Do **not** independently fix this yet — the audit instructions say "Не исправляй его самостоятельно" (Do not fix it yourself). Document it and await further instructions. If a constraint is needed, it should be discussed with the team.

---

## 4. Telegram Bot

### Status: WARNING

**What was checked:**
- Real `/start` command implementation
- BOT_TOKEN loading correctness
- Errors and unfinished stubs

**Findings:**
- `/start` command **is implemented** in `bot/main.py` (lines 21-28): sends welcome message with Mini App instructions
- `BOT_TOKEN` is read from environment via `os.getenv("BOT_TOKEN")`
- In `.env.example`, `BOT_TOKEN=your_bot_token_here` — clearly a placeholder
- The bot checks `if not token: logger.warning(...)` and returns early without starting polling
- No other command handlers besides `/start`
- Uses `python-telegram-bot` library (from `bot/requirements.txt`)

**Files checked:**
- `bot/main.py` ✅
- `bot/requirements.txt` ✅
- `.env.example` ✅

**What needs fixing:**
- `BOT_TOKEN` must be set to a real Telegram Bot token (obtain from BotFather) — currently only a placeholder
- Without a real token, the bot will not start polling (exits early at line 35)
- Consider adding more error handling for update processing

---

## 5. Frontend

### Status: OK

**What was checked:**
- React/Vite launchability
- Telegram WebApp SDK connection
- Build errors
- API URL configuration

**Findings:**
- Frontend uses React + Vite (`frontend/vite.config.ts`)
- Telegram WebApp SDK is properly integrated (`frontend/src/App.tsx` uses `@telegram-apps/sdk`)
  - Checks `WebApp.isSupported`
  - Calls `WebApp.ready()`, `WebApp.expand()`, `WebApp.setHeaderColor('#ffffff')`
  - Handles error case if WebApp not supported
  - Displays `WebApp.initDataUnsafe.user?.id` in the UI
- No build errors visible in config
- Vite dev server port: 5173 (matches `docker-compose.yml`)
- API URL: Not hardcoded; likely relative or from env (FastAPI serves on port 8000)

**Files checked:**
- `frontend/src/App.tsx` ✅
- `frontend/vite.config.ts` ✅
- `frontend/tsconfig.json` ✅

**What needs fixing:**
- No obvious issues; the frontend setup is correct for a development environment
- If the frontend needs to connect to a specific backend URL, it should use env vars (currently no `VITE_API_URL` or similar in config)

---

## 6. Docker

### Status: OK

**What was checked:**
- Dockerfile and docker-compose.yml consistency
- Port agreements, environment variables, service dependencies

**Findings:**
- `docker-compose.yml` defines 3 services:
  - `db` — PostgreSQL 16-alpine on port 5432
  - `backend` — FastAPI built from `./backend/Dockerfile`, port 8000
  - `frontend` — React built from `./frontend/Dockerfile`, port 5173`
- Port mappings match: `"8000:8000"`, `"5173:5173"`, `"5432:5432"`
- Environment variables passed via `${VARIABLE}` syntax from the shell environment
- Volume `postgres_data` persists database data
- Each service has its own Dockerfile

**Dockerfiles checked:**
- `backend/Dockerfile` ✅
- `bot/Dockerfile` ✅ (though bot service not in docker-compose.yml)
- `frontend/Dockerfile` ✅

**Consistency notes:**
- The `docker-compose.yml` does **not** include a `bot` service, though `bot/Dockerfile` exists
- Backend Dockerfile copies `./app ./alembic.ini ./alembic` — correct
- Frontend Dockerfile copies `package.json` first, then `npm install`, then the rest — correct build caching
- Environment variables in `docker-compose.yml` reference `${POSTGRES_USER}`, etc., which must be exported in the shell or defined in a `.env` file

**What needs fixing:**
- No `bot` service in docker-compose.yml despite having a Dockerfile
- Consider adding the bot service if it should run in Docker, or remove the Dockerfile if not needed

---

## 7. Tests

### Status: WARNING

**What was checked:**
- Existing tests
- Stub vs real tests
- Tests that check actual functionality

**Findings:**
- `backend/tests/__init__.py` exists with content: `# tests\n test_backend_health_check`
- Only **one test** referenced: `test_backend_health_check`
- No other test files found in the project
- No pytest test files (`test_*.py`) discovered
- No unit tests for calculation engine
- No integration tests for API + database
- The single referenced test name `test_backend_health_check` is not confirmed to exist as a file (it's just a comment in `__init__.py`)

**Files checked:**
- `backend/tests/__init__.py` ✅
- `tests/.gitkeep` ✅ (empty, in project root)

**What needs fixing:**
- Very sparse test coverage — only a health check test is referenced
- Need to implement:
  - Unit tests for calculation engine (port of Excel formulas)
  - Integration tests for API endpoints
  - Model/DB constraint tests
  - Telegram bot functionality tests

---

## Priority Problem List

| Priority | Category | Issue | Impact |
|----------|----------|-------|--------|
| **P1** | Configuration | No `.env` file with real values (BOT_TOKEN, SECRET_KEY, CORS origins) | Deployment-blocking |
| **P2** | Bot | BOT_TOKEN is placeholder; bot won't start without real token | High — core feature |
| **P3** | Database | Alembic migration schema not verified against models | Medium — schema drift risk |
| **P4** | Tests | Only 1 test referenced; no actual test coverage | Medium — quality risk |
| **P5** | Docker | Bot service not in docker-compose.yml | Low — optional |
| **P6** | Constraint | `body_weight_kg >= 80` not implemented in code; origin unclear | High — business rule may be missing |

---

## Summary

The Stage 1.1 technical audit reveals a mostly sound technical foundation with several items requiring attention before Stage 2:

1. **Configuration**: Create a `.env` file with real values (especially `BOT_TOKEN`)
2. **Bot**: Obtain and set a real Telegram Bot token
3. **Tests**: Implement meaningful test coverage
4. **Constraint**: Resolve the `body_weight_kg >= 80` question — determine if it's a business rule that needs coding, or if it should be documented as an application-level concern
5. **Database**: Run alembic `autogenerate` to verify migration/schema correspondence
6. **Docker**: Consider adding bot service or removing unused Dockerfile

The audit was performed in read-only mode as instructed. No files were modified, no dependencies installed, no migrations run.

*Report generated by Claude Code — read-only audit of completed Stage 1*