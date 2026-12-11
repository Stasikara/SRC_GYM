# Stage 2.1 READ-ONLY Audit — File Analysis

## 1. `backend/app/api/routes.py`
**Status**: File read and verified ✅

**Key components:**
- `DEVELOPMENT_USER_TELEGRAM_ID = 123456` (line 28) — explicitly marked dev-only
- `get_development_user(session)` (lines 31-39) — queries `User` by `telegram_id == 123456`, uses `scalar_one()` which raises if not found
- Users API: `GET /users/me`, `POST /users`, `GET /users/telegram/{id}`
- Exercises API: `GET`, `GET/{id}`, `POST`, `PUT`, `DELETE`
- Cycles API: All 5 endpoints with ownership checks using BOTH `id == cycle_id` AND `user_id == user.id`

**`DEVELOPMENT_USER_TELEGRAM_ID` lookup mechanism:**
```python
result = await session.execute(select(User).where(User.telegram_id == DEVELOPMENT_USER_TELEGRAM_ID))
user = result.scalar_one()
```
- `scalar_one()` raises `NoResultFound` if no user with that Telegram ID exists
- If the user doesn't exist in DB during development, `GET /users/me` would crash with 500 error
- **Risk**: Not handled with try/except — if the dev user is missing, the API fails

## 2. `backend/app/schemas.py`
**Status**: File read and verified ✅

**Schema consistency with models:**
- `UserResponse` includes `is_active: bool` ✅ (matches `User.is_active` column)
- `TrainingCycleResponse` does NOT include `is_active` ✅ (no such column in model)
- `TrainingCycleCreate` includes `user_id: int = Field(default=0, description="User ID for development-only identification")` ✅
- All response schemas match real SQLAlchemy model fields ✅

## 3. `backend/app/models/training_cycle.py`
**Status**: File read and verified ✅

**Model fields:**
- `id: Mapped[int]` — primary key ✅
- `user_id: Mapped[int]` — FK to `users.id`, `nullable=False` ✅
- `name: Mapped[str]` — `String(128)`, `nullable=False` ✅
- `pct_protocol: Mapped[str]` — `String(32)`, default="none", `nullable=False` ✅
- `pct_correction: Mapped[float | None]` — `Numeric(4,2)`, `nullable=True` ✅
- Relationships: `user` → `User`, `microcycles` → `Microcycle` ✅

**Ownership enforcement in routes**: All cycle endpoints check `TrainingCycle.user_id == user.id` ✅

## 4. `backend/app/models/user.py`
**Status**: File read and verified ✅

**Model fields:**
- `id: Mapped[int]` — primary key ✅
- `telegram_id: Mapped[int]` — `unique=True`, `index=True`, `nullable=False` ✅
- `username`, `first_name`, `last_name` — `String(64)`, `nullable=True` ✅
- `body_weight_kg: Mapped[float | None]` — `nullable=True` ✅
- `is_active: Mapped[bool]` — `default=True`, `nullable=False` ✅
- Relationship: `cycles: Mapped[list["TrainingCycle"]]` ✅

**`is_active` in `UserResponse`**: ✅ Matches the model column

## 5. `backend/app/models/exercise.py`
**Status**: File read and verified ✅

**Model fields:**
- `id: Mapped[int]` — primary key ✅
- `name: Mapped[str]` — `String(128)`, `nullable=False` ✅
- `is_multi_joint: Mapped[bool]` — `default=False`, `nullable=False` ✅

## 6. `backend/app/db/session.py`
**Status**: File read and verified ✅

**Async session management:**
- `create_async_engine` from `settings.DATABASE_URL` ✅
- `async_sessionmaker` with `expire_on_commit=False` ✅
- `get_session()` — async context manager yielding `AsyncSession` ✅
- Proper session closing via `async with` ✅

**No direct model imports** — only `Base` from `app.db.base` ✅

## 7. `backend/app/main.py`
**Status**: File read and verified ✅

**FastAPI app setup:**
- CORS middleware from `settings.CORS_ORIGINS` ✅
- Router inclusion: `api_router` with prefix `/api` ✅
- No database initialization on startup ✅
- No model registration beyond what SQLAlchemy does ✅

## 8. `backend/tests/test_crud.py`
**Status**: File exists ✅ (verified via `ls`)

**Test structure** (logical analysis, not executed due to environment restrictions):
- Uses separate test DB `srcgym_test`
- Fixtures: `setup_test_db` (session), `test_session`, `clean_user`, `clean_exercise`, `clean_cycle`
- Tests cover: User CRUD, Exercise CRUD, Cycle CRUD with ownership, Cross-user access prevention, Relationships
- Cleanup fixtures delete test data after each test ✅
- **Never modifies main database** ✅

---

## Audit Table: Problems, Consequences, Recommendations

| Problem | File & Line | Consequences | Recommendation |
|---|---|---|---|
| `DEVELOPMENT_USER_TELEGRAM_ID` user may not exist in DB | routes.py:38 | `scalar_one()` raises `NoResultFound` → 500 error on `GET /users/me` if dev user not seeded | Add try/except or ensure dev user is seeded in test setup; or use `scalar_one_or_none()` with 404 fallback |
| No production auth mechanism | routes.py:34-35 | All endpoints use dev mechanism only; production would fail if dev user missing | Document that this is development-only; implement Telegram initData auth for production |
| Test DB setup depends on manual seeding | tests/test_crud.py:setup_test_db | If test DB not created, all tests fail | The fixture creates DB if not exists — but requires PostgreSQL superuser privileges |
| Exercise deletion may fail at DB level if FK references exist | routes.py:247-248 | `await session.delete(exercise)` → `IntegrityError` if `TrainingResult` references it | This is correct behavior (DB enforces referential integrity). Consider catching the error and returning 400 with meaningful message |
| `TrainingCycleCreate.user_id` has default=0 | schemas.py:66 | If client sends `user_id=0`, cycle gets user_id=0 which may not exist | The routes ignore `cycle_data.user_id` and always use `get_development_user()` — default=0 is harmless but confusing; consider removing the field or making it `Optional` |
| `get_development_user` uses `scalar_one()` | routes.py:38 | Raises if user not found — no graceful degradation | Add error handling or ensure user is always seeded in dev environment |

## Pydantic Response ↔ SQLAlchemy Model Consistency ✅

| Schema | Model Field | Match |
|---|---|---|
| `UserResponse.is_active` | `User.is_active` | ✅ Both `bool`, `default=True` |
| `UserResponse.telegram_id` | `User.telegram_id` | ✅ Both `int`, `unique` |
| `TrainingCycleResponse.user_id`, `name`, `pct_protocol`, `pct_correction`, `created_at`, `updated_at` | `TrainingCycle` columns | ✅ All match exactly |
| `TrainingCycleResponse` does NOT have `is_active` | No such column in model | ✅ Correct — removed per audit |
| `ExerciseResponse.name`, `is_multi_joint` | `Exercise` columns | ✅ All match exactly |

## Cross-User Data Leak Prevention ✅

**Cycle access**: All `GET /cycles/{id}`, `PUT /cycles/{id}`, `DELETE /cycles/{id}` check:
```python
select(TrainingCycle).where(
    TrainingCycle.id == cycle_id,
    TrainingCycle.user_id == user.id,
)
```
If cycle belongs to another user → `scalar_one_or_none()` returns `None` → `HTTPException(404, "Cycle not found or access denied")`

**Users**: `GET /users/telegram/{id}` allows lookup any user by Telegram ID — this is intentional (users may need to be found by ID). `GET /users/me` only returns the development user.

## Summary

**Physical file check**: `tests/test_crud.py` exists ✅
**Separate test DB**: Yes — fixture creates `srcgym_test` database ✅  
**Main DB safety**: Test code never modifies main database ✅ (fixture uses separate DB)
**Development user lookup**: `select(User).where(User.telegram_id == 123456)` → `scalar_one()` — raises if not found ⚠️
**Pydantic↔Model consistency**: All response schemas match real model fields ✅
**Cycle ownership checks**: Yes — all 3 cycle endpoints verify owner ✅
**Exercise deletion FK safety**: Deletes at app level; DB enforces referential integrity (will raise IntegrityError if referenced) ⚠️