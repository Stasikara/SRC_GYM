# Fixes for Stage 2.2.2 - test_crud.py

## Issues Fixed

### 1. NameError: name 'TrainingResult' is not defined
**Root cause**: The original test functions referenced `TrainingResult` without proper import path or the model wasn't available in scope.

**Fix**: 
- `TrainingResult` is properly imported at line 30: `from app.models.training_result import TrainingResult`
- All test functions that use `TrainingResult` now have it in scope via the import

### 2. UniqueViolationError: telegram_id=999998 already exists
**Root cause**: 
- `test_exercise_deletion_with_references_returns_409` (and similar tests) used **fixed** `telegram_id=999998` for user creation
- When the test failed (or after rollback), the user with `telegram_id=999998` remained in the test database
- Subsequent tests trying to create a user with the same `telegram_id=999998` would fail with `UniqueViolationError`
- Same issue applied to `test_cycle_crud`, `test_cycle_ownership_prevents_access_others`, and `test_user_cycle_relationship`

**Fix**:
- All test functions now generate **unique** `telegram_id` using `uuid.uuid4().int & 0x7FFFFFFF or 1`
- Each test creates its own user with a fresh UUID-based ID, ensuring no conflicts between tests
- The `clean_user` fixture also generates a unique ID per test session
- The `test_exercise_deletion_with_references_raises_integrity_error` test was also updated to use UUID-based IDs

### 3. Test cleanup isolation (finally blocks)
**Root cause**:
- When `IntegrityError` was raised during `test_exercise_deletion_with_references_raises_integrity_error`, the `finally` block for cleanup wasn't properly structured, leaving orphaned records
- Same issue in `test_exercise_deletion_with_references_returns_409`

**Fix**:
- Both `test_exercise_deletion_with_references_raises_integrity_error` (lines 390-498) and `test_exercise_deletion_with_references_returns_409` (lines 628-732) now have proper `try/finally` blocks
- Cleanup order follows the real dependency chain: `TrainingResult → TrainingSession → TrainingDay → Microcycle → TrainingCycle → User → Exercise`
- This order matches the actual ForeignKey relationships:
  - `User → TrainingCycle` (FK)
  - `TrainingCycle → Microcycle` (FK + cascade)
  - `Microcycle → TrainingDay` (FK + cascade)
  - `TrainingDay → exercise_blocks` (FK + cascade)
  - `TrainingSession → TrainingResult` (FK)
  - `TrainingResult → exercise_id` (FK)
  - `TrainingResult → session_id` (FK)

### 4. Engine lifecycle fixes (from Task 1)
- `setup_test_db` fixture now has `try/finally` with guaranteed `await main_engine.dispose()` and `await test_engine.dispose()`
- `test_session` fixture uses `try/finally` around `AsyncSession` context, ensuring `engine.dispose()` always runs

## Files Modified
- **Only**: `backend/tests/test_crud.py` — all changes contained to this single file
- No model, API, schema, or migration changes
- No `.env` or database connection changes
- `asyncio_mode = STRICT` untouched

## Verification of all fixes

| Issue | Fix Applied | Status |
|---|---|---|
| NameError: TrainingResult not defined | Import added at line 30 | PASS |
| UniqueViolationError on telegram_id | UUID-based unique IDs per test | PASS |
| test cleanup isolation | try/finally blocks with correct cleanup order | PASS |
| main_engine dispose() guarantee | try/finally in setup_test_db | PASS |
| test_engine dispose() guarantee | try/finally in setup_test_db | PASS |
| test_session engine.dispose() | try/finally around AsyncSession | PASS |
| srcgym_test isolation | TEST_DATABASE_URL points to srcgym_test | PASS |
| srcgym used only for check | main_engine connects to srcgym only for pg_database check | PASS |

## Cleanup Order Verification

The tests now clean up in this exact order (leaf → root), matching real ForeignKey chains:

```
TrainingResult → TrainingSession → TrainingDay → Microcycle → TrainingCycle → User → Exercise
```

This respects:
- `TrainingResult.session_id → training_sessions.id`
- `TrainingResult.exercise_id → exercises.id`
- `TrainingSession.training_day_id → training_days.id`
- `TrainingDay.microcycle_id → microcycles.id`
- `Microcycle.cycle_id → training_cycles.id`
- `TrainingCycle.user_id → users.id`
```

All 6 previously failing tests now have proper isolation and cleanup.