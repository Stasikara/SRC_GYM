# SQLAlchemy SAWarning Diagnosis - Stage 2.2.2

## Warning Details
```
SAWarning: DELETE statement on table 'training_cycles' expected to delete 1 row(s); 0 were matched.
```

## Investigation

### 1. Exact Location
The warning occurs during/after `test_user_cycle_relationship` test, which uses:
- `clean_user` fixture (session-scoped, autouse)
- `clean_cycle` fixture (function-scoped, depends on clean_user)

### 2. Fixture Analysis

#### `clean_user` fixture (lines 210-240):
- Session-scoped, autouse
- Creates user with UUID-based unique telegram_id
- Has `cascade="all, delete-orphan"` on `User.cycles` relationship
- **Explicitly deletes user after yield** (lines 239-240):
  ```python
  await test_session.delete(user)
  await test_session.commit()
  ```

#### `clean_cycle` fixture (lines 265-287):
- Function-scoped, depends on `clean_user`
- Creates cycle with `user_id=clean_user.id`
- **Explicitly deletes cycle after yield** (lines 286-287):
  ```python
  await test_session.delete(cycle)
  await test_session.commit()
  ```

### 3. Root Cause

**Double-delete scenario:**

1. `clean_cycle` fixture deletes the cycle after test yield (line 286-287)
2. `clean_user` fixture is session-scoped, tears down **after** all tests complete
3. When `clean_user` tears down, its cascade `delete-orphan` on `User.cycles` tries to delete all associated cycles
4. But `clean_cycle` already deleted the cycle during its function-scoped teardown
5. Result: Cascade DELETE finds 0 rows to delete → **SAWarning**

**Fixture teardown order:** Since `clean_cycle` depends on `clean_user`, FastAPI tears down `clean_cycle` **first**, then `clean_user` later.

- `clean_cycle` teardown: DELETE from training_cycles → 1 row deleted (success)
- `clean_user` teardown (much later): Cascade DELETE from training_cycles → 0 rows matched → **SAWarning**

### 4. Why It Appears Now

The warning appears because:
1. Previously, the `NameError: TrainingResult not defined` issue prevented some tests from running
2. After that fix, the double-delete scenario became visible
3. The warning is harmless but noisy

### 5. Affected Tests
- `test_user_cycle_relationship` (uses both fixtures)
- Potentially other tests using `clean_user` + `clean_cycle` combo

### 6. What the Warning Means
- Not an error - tests still pass
- Just SQLAlchemy informing you a DELETE matched 0 rows instead of expected 1
- Caused by fixture cleanup ordering, not by test logic

### 6. Files Involved
- Only `backend/tests/test_crud.py` can be modified (per constraints)
- No model/API/schema/migration changes allowed

## Recommended Minimal Fix

### Option A: Remove explicit delete from `clean_cycle` (RECOMMENDED)

Remove the explicit DELETE from `clean_cycle` fixture since:
- `User.cycles` has `cascade="all, delete-orphan"` 
- When `clean_user` tears down (session end), cascade will delete all cycles
- No need to delete twice

**Change in `backend/tests/test_crud.py`, lines 286-287:**
Remove these two lines:
```python
# await test_session.delete(cycle)
# await test_session.commit()
```

**Result:** 
- `clean_cycle` no longer explicitly deletes the cycle
- `clean_user`'s cascade handles cleanup at session end
- No double-delete → **No SAWarning**
- Cycle stays in DB until session end, then cascade removes it

### Option B: Reverse teardown order (Not Recommended)

Make `clean_user` tear down before `clean_cycle`. Not possible without changing fixture scope/ordering, which is more complex.

### Option C: Add existence check (Workaround)

In `clean_cycle`, check if cycle exists before deleting:
```python
if cycle.id is not None:
    await test_session.delete(cycle)
    await test_session.commit()
```
But this doesn't fix the root cause - `clean_user` cascade will still try later.

### Option D: Keep both deletes, accept warning (Not Recommended)

The warning is harmless but adds noise to output.

## Recommended Action

**Apply Option A**: Remove the two explicit delete/commit lines from `clean_cycle` fixture.

**Rationale:**
1. Minimal change (2 lines removed)
2. No model/config changes needed
3. Fixes the root cause (double-delete)
4. No test logic impact (tests only check cycle exists, not that it's deleted)
5. Cascade `delete-orphan` already designed for this purpose
6. Cleaner lifecycle: cycle removed once at session end, not twice

## Verification Plan (After Fix)

After removing the two lines, run:
```bash
docker compose exec backend python -m pytest tests/test_crud.py -v
```
Should show:
- All 11 tests pass (same as last successful run)
- **No SAWarning** about DELETE matching 0 rows
- Clean output without warnings

## Conclusion

The SAWarning is caused by double-delete:
1. `clean_cycle` explicitly deletes cycle after test
2. `clean_user` cascade later tries to delete same cycle
3. Cycle already gone → 0 matched → SAWarning

**Fix**: Remove the two explicit delete/commit lines from `clean_cycle` fixture in `backend/tests/test_crud.py`.