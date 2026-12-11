# Task 1 & 2 Summary - SRC_GYM Stage 2.2.2

## Task 1: SQLAlchemy Engine Lifecycle

### Modified: `backend/tests/test_crud.py`

#### `setup_test_db` fixture changes:
- Added `main_engine = None` and `test_engine = None` tracking
- Added `try/finally` around the entire fixture body
- Added `finally` block that:
  - Disposes `test_engine` with nested `try/finally` around `drop_all`
  - Disposes `main_engine` unconditionally

#### `test_session` fixture changes:
- Changed from `async with AsyncSession(engine...) as session:` + post-context `dispose()`
- To `try:` / `finally:` pattern around the session context
- Ensures `engine.dispose()` always runs even on exceptions

### Guarantees met:
1. `main_engine` → guaranteedly disposed via `await main_engine.dispose()` in `finally`
2. `test_engine` → guaranteedly disposed via `await test_engine.dispose()` in `finally`, even if `drop_all` or `_validate_test_database` raises
3. `test_session` → engine guaranteedly disposed via `try/finally` around `AsyncSession` context
4. `dispose()` NOT called inside active connection/transaction
5. AUTOCOMMIT for CREATE DATABASE preserved
6. `srcgym_test` validation logic preserved

## Task 2: Cascade Relationships Analysis

### Real cascades (exist in models):
- `User.cycles`: `cascade="all, delete-orphan"` ✅
- `TrainingCycle.microcycles`: `cascade="all, delete-orphan"` ✅
- `Microcycle.training_days`: `cascade="all, delete-orphan"` ✅
- `TrainingDay.exercise_blocks`: `cascade="all, delete-orphan"` ✅
- `TrainingSession.results`: `cascade="all, delete-orphan"` ✅

### Missing cascades (per constraints: do NOT add to models):
- `TrainingSession.training_day`: No cascade (plain `relationship("TrainingDay")`)
- `TrainingResult.session` / `TrainingResult.exercise_id`: No cascade

### `TrainingDay → TrainingSession` relationship:
The `TrainingSession.training_day` relationship has **no cascade** specified. A ForeignKey alone does not create cascade — confirmed by examining the code:
```python
training_day: Mapped["TrainingDay"] = relationship("TrainingDay")
```
This is intentionally cascade-less per the task requirements.

### Correct manual cleanup order (leaf → root):
1. `TrainingResult` (references `session` + `exercise`)
2. `TrainingSession` (references `training_day`)
3. `TrainingDay` (references `microcycle`)
4. `Microcycle` (references `cycle`)
5. `TrainingCycle` (references `user`)
6. `User`
7. `Exercise`

This order was already documented in `test_exercise_deletion_with_references_raises_integrity_error` and is the required cleanup sequence when cascades are not fully configured.

### Confirmations:
- ✅ No model changes made (only READ-ONLY analysis)
- ✅ No DB connections executed
- ✅ No tests removed or modified
- ✅ No API, schema, or migration changes
- ✅ `asyncio_mode = STRICT` untouched
- ✅ `AUTOCOMMIT` for CREATE DATABASE preserved
- ✅ `srcgym_test` validation logic preserved
- ✅ Only `backend/tests/test_crud.py` was modified