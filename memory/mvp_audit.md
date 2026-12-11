# SRC_GYM MVP Audit Report

## Project Status Overview
- **Backend**: FastAPI with SQLAlchemy async, PostgreSQL, all CRUD endpoints implemented
- **Frontend**: React/Vite Mini App with Telegram WebApp SDK, basic UI rendered
- **Bot**: Telegram Bot skeleton at `bot/main.py` with `/start` command
- **Database**: PostgreSQL with all 7 tables via Alembic migration
- **Tests**: 11 CRUD tests pass (after SAWarning fix)

---

## A. Уже готово (Already Done)

### 1. Backend CRUD API
- **Users**: Create/GET users by Telegram ID (`/api/users`, `/api/users/telegram/{id}`, `/api/users/me`)
- **Exercises**: List/Create/Update/Delete exercises (`/api/exercises`, `/api/exercises/{id}`)
- **Cycles**: Create/List/Get/Update/Delete cycles (`/api/cycles`, `/api/cycles/{id}`)
- **All endpoints** use development-only user identification (telegram_id 123456)
- **SQLAlchemy models**: users, exercises, training_cycles, microcycles, training_days, exercise_blocks, training_sessions, training_results
- **Alembic migration**: Initial schema created (revision 1316dabe2919)
- **Docker**: docker-compose.yml defines db, backend, frontend services

### 2. Frontend Mini App
- React/Vite app at `frontend/`
- Telegram WebApp SDK (`@telegram-apps/sdk`) initialized
- `WebApp.ready()`, `WebApp.expand()`, `WebApp.setHeaderColor()` called
- Displays user ID from `WebApp.initDataUnsafe.user?.id`
- Basic UI: "SRC_GYM" heading, description, user ID display

### 3. Telegram Bot Skeleton
- `bot/main.py` with `/start` command handler
- Reads `BOT_TOKEN` from environment
- Sends welcome message: "Welcome to SRC_GYM — strength training cycle planner."
- Uses `Application.builder().token(token).build()` and `run_polling()`

### 4. Database Configuration
- `.env` with all credentials
- PostgreSQL connection via asyncpg
- Test database setup (`srcgym_test`) via fixture in `test_crud.py`

### 5. SAWarning Fix
- Removed double-delete from `clean_cycle` fixture
- No more SAWarning about DELETE matching 0 rows

---

## B. Необходимо для первого рабочего MVP (Must Fix for MVP)

### 1. **Real Telegram User Authentication** (CRITICAL)
**Current**: Backend uses hardcoded development user (telegram_id 123456) via `get_development_user()` dependency
**Required**: Real Telegram initData authentication
**What needs to change**:
- Add `python-telegram-bot` or `aiogram` integration that validates Telegram initData
- Create authentication dependency that validates user from Mini App initData
- Protect endpoints with real auth instead of development-only mechanism
- **File**: `backend/app/api/routes.py` — replace `get_development_user` with real auth

### 2. **Bot Command Handlers Beyond /start** (HIGH)
**Current**: Only `/start` command sends static welcome message
**Required**: Commands for cycle creation and management
**What needs to add**:
- `/create_cycle` command to create a training cycle via bot
- `/my_cycles` command to list user's cycles
- Message handler for Mini App interaction
- **File**: `bot/main.py`

### 3. **Cycle Creation from Telegram Bot** (HIGH)
**Current**: `POST /api/cycles` uses development user only
**Required**: Create cycles under authenticated Telegram user
**What needs to add**:
- Bot command `/create_cycle` that calls backend API with authenticated user
- Or bot directly creates cycle in database
- Backend endpoint that uses authenticated user ID, not development user

### 4. **Mini App → Backend Integration** (HIGH)
**Current**: Frontend shows user ID but has no API calls
**Required**: Frontend makes API calls to create/view cycles
**What needs to add**:
- Frontend fetch calls to `/api/cycles`, `/api/cycles` (POST)
- State management for cycles data
- UI components for cycle creation/editing
- **File**: `frontend/src/App.tsx` + new components

### 5. **Cycle Calculation Logic** (MEDIUM)
**Current**: Models have `pct_protocol` and `pct_correction` fields
**Required**: Actual protocol calculation logic
**What needs to add**:
- Algorithm for calculating microcycles based on protocol %
- Training day scheduling
- **Reference**: Excel `cycle8 (1).xlsm` — need to map Excel logic to Python

---

## C. Можно отложить на будущее (Can Defer)

1. **Production deployment**: Docker production configs, Nginx, HTTPS
2. **Database backups and migration management**
3. **Advanced UI features**: Complex cycle editing, drag-and-drop
4. **Multiple protocol types** beyond "none"
5. **Export/import features** (JSON, Excel)
6. **User management** (roles, permissions)
7. **Notification system** for training reminders
8. **Test coverage** beyond 11 CRUD tests

---

## D. Конкретный порядок следующих задач (Order for MVP Launch)

### Phase 1: Real Telegram Auth (1-2 days)
1. ✅ Add initData validation middleware in backend
2. ✅ Replace `get_development_user` with auth dependency in `routes.py`
3. ✅ Test auth flow with Telegram Mini App

### Phase 2: Bot Commands (2-3 days)
1. ✅ Add `/create_cycle` command to `bot/main.py`
2. ✅ Add `/my_cycles` command to `bot/main.py`
3. ✅ Set up bot polling with token from `.env`

### Phase 3: Frontend Integration (3-4 days)
1. ✅ Add API fetch calls in `App.tsx` for cycles
2. ✅ Create cycle creation form component
3. ✅ Connect form to `POST /api/cycles` with auth token
4. ✅ List cycles on screen after creation

### Phase 4: Cycle Logic (2-3 days)
1. ✅ Map Excel `cycle8 (1).xlsm` protocol logic
2. ✅ Implement `pct_protocol` calculation in cycle creation
3. ✅ Add microcycle/day creation after cycle setup

### Phase 5: Testing & Polish (2 days)
1. ✅ Run full test suite
2. ✅ Manual Telegram bot testing
3. ✅ Manual Mini App testing
4. ✅ Fix any blocking issues

---

## Critical Blockers for MVP Launch

### ❌ BLOCKER 1: No real Telegram auth
- All API endpoints use development user (telegram_id 123456)
- Real users cannot authenticate via Telegram
- **Fix**: Implement initData validation

### ❌ BLOCKER 2: No cycle creation from bot/Mini App
- Can create cycles via direct DB/only with dev user
- No way for real Telegram user to create a cycle
- **Fix**: Add bot commands + frontend integration

### ❌ BLOCKER 3: Frontend has no API integration
- Mini App displays user ID but cannot create/view cycles
- No fetch calls to backend API
- **Fix**: Add API calls in React components

---

## Summary: What's Needed for First Working MVP

| Priority | Task | Effort | Impact |
|----------|------|--------|--------|
| P0 | Implement Telegram initData authentication | 1 day | Critical — enables real user access |
| P0 | Add `/create_cycle` and `/my_cycles` bot commands | 1 day | Critical — core MVP feature |
| P0 | Frontend API integration (fetch cycles, create cycle) | 2 days | Critical — user-facing feature |
| P1 | Cycle protocol calculation from Excel logic | 2 days | Important — core value prop |
| P1 | Microcycle/day creation after cycle setup | 1 day | Important — complete flow |
| P2 | Polish UI, error handling, edge cases | 1 day | Nice to have |

**Total estimated effort for MVP**: ~8-9 days

**Minimal viable setup**: 
1. InitData auth middleware
2. Bot `/start` + `/create_cycle` commands  
3. Frontend can create cycles via API
4. Cycles stored under authenticated user (not dev user)