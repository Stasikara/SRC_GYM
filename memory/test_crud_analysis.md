# Task 1: SQLAlchemy Engine Lifecycle Fix

## Changes to `backend/tests/test_crud.py`

### `setup_test_db` fixture
- **Before**: Engine disposal happened "via natural context manager cleanup" - uncertain guarantee
- **After**: Explicit `try/finally` blocks with `await test_engine.dispose()` and `await main_engine.dispose()` in the `finally` clause, guaranteeing disposal even when exceptions occur during table creation or cleanup
- Added `main_engine = None` / `test_engine = None` tracking variables
- Added `finally` block that disposes both engines, with nested `try/finally` for test_engine cleanup inside the yield block

### `test_session` fixture
- **Before**: Engine disposed after `async with AsyncSession(engine, expire_on_commit=False) as session` block exits
- **After**: Engine disposal moved into `finally` block after the `async with` context, guaranteeing disposal even if the session context raises an exception
- Changed from `async with AsyncSession(engine, expire_on_commit=False) as session:` followed by `await engine.dispose()` after, to `try:` / `finally:` pattern around the session context

## Guarantees
1. `main_engine` → guaranteedly disposed via `await main_engine.dispose()` in `finally` block of `setup_test_db`
2. `test_engine` → guaranteedly disposed via `await test_engine.dispose()` in `finally` block of `setup_test_db`, including when exceptions occur during `create_all` or `drop_all`
3. `test_session` → engine guaranteedly disposed via `try/finally` around the `AsyncSession` context
4. `dispose()` is NOT called inside active connection or transaction - the `finally` blocks run after all contexts have closed
5. `AUTOCOMMIT` preserved for `CREATE DATABASE` (unchanged - uses `isolation_level="AUTOCOMMIT"`)
6. `srcgym_test` validation logic preserved unchanged

---

# Task 2: Cascade Relationships Analysis

## Model Relationships and Cascade Configuration

| Relationship | Cascade | Status |
|---|---|---|
| `User.cycles` | `cascade="all, delete-orphan"` | ✅ Exists |
| `TrainingCycle.microcycles` | `cascade="all, delete-orphan"` | ✅ Exists |
| `Microcycle.training_days` | `cascade="all, delete-orphan"` | ✅ Exists |
| `TrainingDay.exercise_blocks` | `cascade="all, delete-orphan"` | ✅ Exists |
| `TrainingSession.results` | `cascade="all, delete-orphan"` | ✅ Exists |
| `TrainingDay.training_session` (inverse) | **None** | ❌ Missing |
| `TrainingResult.session` | **None** | ❌ Missing |
| `TrainingResult.exercise_id` | **None** (FK only) | ❌ Missing |

## Key Finding: `TrainingDay → TrainingSession`

The `TrainingSession.training_day` relationship has **no cascade** specified:
```python
training_day: Mapped["TrainingDay"] = relationship("TrainingDay")
```
This is just a plain relationship without `cascade`. Meanwhile, `TrainingSession.training_day_id` has `ForeignKey("training_days.id")`, nullable=False.

**Cascade is NOT present** just because a ForeignKey exists. The relationship explicitly omits cascade.

## Correct Manual Cleanup Order

Since some cascades are missing (`TrainingDay → TrainingSession` and `TrainingResult → TrainingSession`), the following cleanup order from leaf to root is required:

1. **TrainingResult** (references `session` and `exercise`)
2. **TrainingSession** (references `training_day`)
3. **TrainingDay** (references `microcycle`)
4. **Microcycle** (references `cycle`)
5. **TrainingCycle** (references `user`)
6. **User**
7. **Exercise**

This order respects the dependency chain: `User → TrainingCycle → Microcycle → TrainingDay → TrainingSession → TrainingResult → Exercise`.

**Note**: The existing cascades handle `User → TrainingCycle → Microcycle → TrainingDay → exercise_blocks`, but `TrainingDay → TrainingSession` and `TrainingSession → TrainingResult` require manual cleanup in the correct order.

### Why the test `test_exercise_deletion_with_references_raises_integrity_error` works
The test documents this exact cleanup order and deletes in the correct sequence from leaf to root, which is why it successfully raises `IntegrityError` when trying to delete the exercise first (due to FK constraints), then cleans up in the correct order.

### No model changes needed
As per the constraints: "If cascade does not exist, do not change models. Propose correct order of manual test record cleanup."