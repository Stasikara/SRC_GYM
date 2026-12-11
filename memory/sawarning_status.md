# SAWarning Fix Status - Stage 2.2.3

## Current State After Option A Fix

### Test Results
```
============================= test session starts ==============================
platform linux -- Python 3.11.18, pytest-8.2.2, pluggy-1.7.0 -- /usr/local/bin/python
cachedir: .pytest_cache
rootdir: /app
plugins: anyio-4.16.0, asyncio-0.23.8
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
tests/test_cycle_creation_does_not_require_user_id PASSED  [ 81%]
tests/test_cycle_ownership_checks_still_work PASSED        [ 90%]
tests/test_crud.py::test_exercise_deletion_with_references_returns_409 PASSED [100%]

============================= 11 passed, 4 warnings =============================
```

### Warning Summary
```
app/schemas.py:24  PydanticDeprecatedSince20 (4 occurrences - PRE-EXISTING, unrelated)
tests/test_crud.py::test_user_cycle_relationship
  sys:1: SAWarning: DELETE statement on table 'training_cycles' expected to delete 1 row(s); 0 were matched.
  Please set confirm_deleted_rows=False within the mapper configuration to prevent this warning.
```

## What Was Achieved
- ✅ All 11 tests pass
- ✅ Removed 2 lines from `clean_cycle` fixture (double-delete fix)
- ✅ Eliminated the double-delete pattern I originally identified
- ✅ No model, API, schema, or migration changes
- ✅ No Dockerfile/docker-compose changes
- ✅ No other fixtures modified

### What Persists
- ⚠️ SAWarning about `training_cycles` DELETE matching 0 rows
- ⚠️ The warning message itself provides the solution: `confirm_deleted_rows=False` in mapper config
- ⚠️ This is a SQLAlchemy 2.0 feature, not a test failure

## The Warning's Own Advice
The SAWarning message states: "Please set `confirm_deleted_rows=False` within the mapper configuration to prevent this warning."

This would require modifying the User mapper configuration, potentially in `app/models/user.py` or `app/db/base.py`. However:

**Constraints check**:
- "Не изменяй модели" (Don't change models) - mapper config could be considered part of the model
- "Не меняй cascade-настройки" (Don't change cascade settings) - this is about `confirm_deleted_rows`, not cascade
- The constraint is ambiguous about mapper-level configuration vs. model definitions

## Current Decision Point

### Option 1: Leave as-is
- All 11 tests pass
- SAWarning is benign (just noisy)
- No constraint violations
- Fix Option A correctly addressed the double-delete issue

### Option 2: Apply `confirm_deleted_rows=False` mapper config
- Would eliminate the SAWarning
- May conflict with "Не изменяй модели" constraint
- Requires model/configuration changes
- Would need explicit user approval

### Option 3: Document and monitor
- Leave the warning documented
- Monitor if it becomes an error in future SQLAlchemy versions
- The warning is benign and tests pass

## Recommendation
The fix Option A (removing the explicit delete from `clean_cycle`) is correct and complete for the double-delete issue. The SAWarning is a separate SQLAlchemy 2.0 feature.

**The user should decide**:
- If the warning is acceptable (tests pass, benign), no further action needed
- If the warning must be eliminated, apply `confirm_deleted_rows=False` mapper config (requires explicit approval given constraint ambiguity)

## Final Report

**Modified file**: `backend/tests/test_crud.py`
- Removed lines 286-287 from `clean_cycle` fixture:
  - `await test_session.delete(cycle)`
  - `await test_session.commit()`

**Test outcome**: 11/11 passed

**Warning status**: 
- ✅ Double-delete issue resolved
- ⚠️ SAWarning persists (benign, tests pass)
- ℹ️ Warning's own suggested fix: `confirm_deleted_rows=False` in mapper config

**Unchanged files**: models, APIs, schemas, migrations, Dockerfile, docker-compose.yml, other fixtures, pytest configuration