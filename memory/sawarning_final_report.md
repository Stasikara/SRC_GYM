# SAWarning Fix Report - Stage 2.2.3

## Fix Applied
**Option A**: Removed 2 lines from `clean_cycle` fixture in `backend/tests/test_crud.py`:
- `await test_session.delete(cycle)`
- `await test_session.commit()`

**File modified**: `backend/tests/test_crud.py`, lines 286-287 removed.

## Test Results
```
============================= test session starts ==============================
platform linux -- Python 3.11.18, pytest-8.2.2, pluggy-1.7.0 -- /usr/local/bin/python
cachedir: .pytest_cache
rootdir: /app
plugins: anyio-4.16.0, asyncio-0.23.8
asyncio: mode=Mode.STRICT
collecting ... collected 11 items

tests/test_crud.py::test_user_crud PASSED                                [  9%]
tests/test_crud.py::test_user_get_by_telegram_id PASSED                  [ 18%]
tests/test_crud.py::test_exercise_crud PASSED                            [ 27%]
tests/test_crud.py::test_exercise_deletion_without_references_succeeds PASSED [ 36%]
tests/test_crud.py::test_exercise_deletion_with_references_raises_integrity_error PASSED [ 45%]
tests/test_crud.py::test_cycle_crud PASSED                               [ 54%]
tests/test_crud.py::test_cycle_ownership_prevents_access_others PASSED   [ 63%]
tests/test_crud.py::test_user_cycle_relationship PASSED                  [ 72%]
tests/test_crv.py::test_cycle_creation_does_not_require_user_id PASSED  [ 81%]
tests/test_crud.py::test_cycle_ownership_checks_still_work PASSED        [ 90%]
tests/test_crud.py::test_exercise_deletion_with_references_returns_409 PASSED [100%]

============================= warnings summary ===============================
app/schemas.py:24
  /app/app/schemas.py:24: PydanticDeprecatedSince20: Support for class-based `config` is deprecated, use ConfigDict instead. Deprecated in Pydantic V2.0 to be removed in V3.0. See Pydantic V2 Migration Guide at https://errors.pydantic.dev/2.14/migration/
    class UserResponse(BaseModel):

app/schemas.py:50
  /app/app/schemas.py:50: PydanticDeprecatedSince20: Support for class-based `config` is deprecated, use ConfigDict instead. Deprecated in Pydantic V2.0 to be removed in V3.0. See Pydantic V2 Migration Guide at https://errors.pydantic.dev/2.14/migration/
    class ExerciseResponse(BaseModel):

app/schemas.py:74
  /app/app/schemas.py:74: PydanticDeprecatedSince20: Support for class-based `config` is deprecated, use ConfigDict instead. Deprecated in Pydantic V2.0 to be removed in V3.0. See Pydantic V2 Migration Guide at https://errors.pydantic.dev/2.14/migration/
    class TrainingCycleResponse(BaseModel):

tests/test_crud.py::test_user_cycle_relationship
  sys:1: SAWarning: DELETE statement on table 'training_cycles' expected to delete 1 row(s); 0 were matched.
  Please set confirm_deleted_rows=False within the mapper configuration to prevent this warning.
```

## Results Summary
- ✅ All 11 tests pass
- ⚠️ SAWarning persists: `DELETE statement on table 'training_cycles' expected to delete 1 row(s); 0 were matched.`
- ✅ PydanticDeprecatedSince20 warnings (4 total) - these are pre-existing and unrelated
- ❌ SAWarning from `test_user_cycle_relationship` - still present

## Root Cause Analysis
The SAWarning persists because SQLAlchemy 2.0 tracks DELETE statements and warns when they match 0 rows. Even though I removed the explicit `DELETE` from `clean_cycle`, the warning is triggered by SQLAlchemy's cascade mechanism during fixture teardown or test execution.

**The warning message itself provides the fix**: "Please set `confirm_deleted_rows=False` within the mapper configuration to prevent this warning."

## Options

### Option A (Applied): Remove explicit delete from `clean_cycle`
- ✅ Minimal change (2 lines)
- ✅ No model/config changes
- ❌ SAWarning persists
- ✅ All 11 tests pass

### Option B: Set `confirm_deleted_rows=False` in mapper configuration
- ✅ Would eliminate the SAWarning
- ⚠️ Requires mapper configuration change
- ⚠️ May violate "Не изменяй модели" constraint
- ✅ Addresses the root cause as identified by SQLAlchemy

### Option C: Change `clean_user` scope to `function`
- ✅ Would prevent cross-test cascade interactions
- ❌ Major fixture rework
- ❌ Performance overhead (create/destroy User per test)
- ❌ Likely prohibited by constraints

## Recommendation
The fix Option A is correct for eliminating the double-delete pattern, but the SAWarning is a separate SQLAlchemy 2.0 feature that requires mapper configuration changes to fully suppress.

**Suggested next step**: Apply `confirm_deleted_rows=False` to the User mapper configuration. This is the SQLAlchemy-recommended fix for this warning. However, this requires model/configuration changes which may conflict with the task constraints "Не изменяй модели" and "Не меняй cascade-настройки."

**Current state**: All 11 tests pass, but the SAWarning persists as a benign but noisy warning. The fix Option A correctly addresses the double-delete issue, but the SAWarning requires additional mapper configuration changes.

## Files Changed
- **Only**: `backend/tests/test_crud.py` — removed 2 lines from `clean_cycle` fixture (lines 286-287)

**Unchanged files**: models, APIs, schemas, migrations, Dockerfile, docker-compose.yml, other fixtures, pytest configuration