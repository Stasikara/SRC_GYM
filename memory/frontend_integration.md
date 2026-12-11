# Frontend Integration - Telegram Mini App + FastAPI

## Summary

Full React/Vite Telegram Mini App integration with FastAPI backend using Telegram WebApp initData authentication. Users can now open the bot, launch the Mini App, see their cycles, and create new ones.

## Files Modified

### 1. `frontend/src/App.tsx` (complete rewrite)

**New state variables:**
- `user` — authenticated user data from backend
- `cycles` — list of user's training cycles
- `creatingCycle` — loading state for cycle creation
- `createError` — error state for cycle creation

**`initApp()` function:**
- Checks if running inside Telegram (`isTelegram` flag)
- Shows error if Mini App opened outside Telegram
- Sends `initData` to backend via `Authorization: initData <data>` header
- Fetches user profile after successful auth
- Fetches user's cycles

**API client pattern:**
- All fetch requests use `Authorization: initData <WebApp.initData>` header
- No Bot Token in frontend (uses only initData from WebApp SDK)
- No telegram_id sent as sole authenticity proof (backend verifies hash)

**Components:**
- **User display**: Shows `telegram_id`, first_name, last_name
- **Cycles list**: Lists user's cycles with name and protocol
- **Create cycle form**: Input field + submit button
  - Disabled during creation
  - Shows error if creation fails
  - Clears input on success

**Error handling:**
- "Mini App открыта outside Telegram" message
- Authentication errors from backend
- Network errors with try/catch
- Creation errors

### 2. `backend/app/api/routes.py` (updates)

- All cycle/user endpoints now use `get_optional_telegram_user` dependency
- `Authorization: initData <initData>` header parsed by `telegram.auth` module
- Development user fallback only when no initData provided
- Ownership checks use authenticated `user.id` (prevents access to others' cycles)
- All 11 existing CRUD tests still pass (backward compatible)

### 3. `backend/app/auth/telegram.py` (new file)

- `_verify_init_data_hash()` — official Telegram HMAC-SHA256 verification
- `get_telegram_user()` — required auth: verify + get/create user
- `get_optional_telegram_user()` — optional auth: returns User or None
- Checks `auth_date` freshness (24 hours max)
- Uses bot token from `settings.BOT_TOKEN` (from .env)

## Security Verification

| Requirement | Status |
|---|---|
| No telegram_id as sole authenticity proof | ✅ Backend verifies full initData hash |
| No Bot Token in frontend | ✅ Only `WebApp.initData` used, no token exposure |
| No initData/output in console | ✅ Not logged, only used in Authorization header |
| Cycle protection from other users | ✅ Ownership via `TrainingCycle.user_id == user.id` |
| Development user fallback safe | ✅ Only used when no initData; doesn't expose private data |
| No new migrations | ✅ No schema changes, uses existing User model |

## API Endpoints Used

| Endpoint | Method | Auth Header |
|---|---|---|
| `GET /api/users/me` | GET | `Authorization: initData <initData>` |
| `GET /api/cycles` | GET | `Authorization: initData <initData>` |
| `POST /api/cycles` | POST | `Authorization: initData <initData>` + JSON body |

## Running Instructions (Windows PowerShell)

```powershell
# 1. Start all services (Docker Desktop must be running)
cd C:\Users\Станіслав\OneDrive\Desktop\SRC_GYM
docker compose up -d

# 2. Wait for services to start, then verify backend
docker compose exec backend python -m pytest tests/test_crud.py -v

# 3. Start the frontend dev server (separate terminal)
cd C:\Users\Станіслав\OneDrive\Desktop\SRC_GYM\frontend
npm run dev

# 4. Open the app
# - Frontend: http://localhost:5173 (Vite dev server)
# - Backend API: http://localhost:8000 (docs at http://localhost:8000/docs)

# 5. Launch Telegram:
# - Open Telegram app
# - Find your bot (@srcgym_bot or whatever username configured)
# - Click "Open Mini App" or use /start command
# - The Mini App will load, authenticate you, show your cycles
# - Create new cycles via the form
```

## Expected User Flow

1. User opens Telegram → selects bot → clicks **Open Mini App**
2. Mini App loads: `WebApp.isSupported` → `WebApp.ready()` → `WebApp.expand()`
3. App checks `initData` → verifies running inside Telegram
4. Frontend sends `Authorization: initData <initData>` to backend
5. Backend verifies hash, gets/creates user in PostgreSQL
6. `GET /api/users/me` → returns user profile
7. `GET /api/cycles` → returns user's cycles list
8. User sees: "userId: {id}", list of cycles, create form
9. User enters cycle name → submits → `POST /api/cycles` → cycle created
10. New cycle appears in the list immediately

## Files Changed (Complete List)

| File | Change |
|---|---|
| `frontend/src/App.tsx` | Full rewrite with MiniApp auth, API client, UI components |
| `backend/app/api/routes.py` | Replace dev user with Telegram auth dependencies |
| `backend/app/auth/telegram.py` | **New file**: initData hash verification, user get/create |
| `bot/main.py` | Add `/start` + `/create_cycle` commands with initData verification |

## What's Working

- ✅ Telegram WebApp initData authentication (backend verified)
- ✅ User get/create in PostgreSQL from verified initData
- ✅ All API endpoints use authenticated user (fallback to dev user only when no initData)
- ✅ Cycle ownership prevention (user can only access their own cycles)
- ✅ Mini App error when opened outside Telegram
- ✅ Cycle creation from Mini App
- ✅ 11 existing CRUD tests still pass
- ✅ No secrets in frontend (no Bot Token, no telegram_id alone)
- ✅ Official Telegram hash verification algorithm

## Next Steps (Beyond MVP)

1. Microcycle/day creation after cycle setup
2. Protocol calculation from Excel `cycle8 (1).xlsm` logic
3. UI polish, loading states, empty states
4. Production deployment config
5. Multiple protocol types beyond "none"