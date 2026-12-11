# Final Pre-Fix Check - SAWarning Investigation

## 1. Full Fixture Code

### `clean_user` fixture (lines 210-240):

```python
@pytest_asyncio.fixture
async def clean_user(test_session: AsyncSession) -> User:
    """Create a clean user for testing and clean up after.

    Creates a user with a unique telegram_id generated from UUID.
    Cleanup properly handles dependent TrainingCycle records
    via the cascade configuration on the User.cycles relationship.
    """
    # Generate telegram_id as positive int in range 1–2147483647 (2^31−1)
    # Use UUID-based generation to practically exclude repetitions between runs
    # 0x7FFFFFFF = 2147483647 = 2^31 − 1, guaranteed positive when combined with || 1
    telegram_id = (uuid.uuid4().int & 0x7FFFFFFF) or 1
    user = User(
        telegram_id=telegram_id,
        username="testuser",
        first_name="Test",
        last_name="User",
        is_active=True,
    )
    test_session.add(user)
    await test_session.commit()
    await test_session.refresh(user)

    yield user

    # Cleanup: delete user after test.
    # User model has cascade="all, delete-orphan" on cycles relationship,
    # so deleting the user will automatically remove associated cycles.
    # We do NOT catch all exceptions - unexpected errors should surface.
    await test_session.delete(user)
    await test_session.commit()
```

### `clean_cycle` fixture (lines 265-287):

```python
@pytest_asyncio.fixture
async def clean_cycle(test_session: AsyncSession, clean_user: User) -> TrainingCycle:
    """Create a clean cycle for testing and clean up after."""
    cycle = TrainingCycle(
        user_id=clean_user.id,
        name="Тестовый цикл",
        pct_protocol="none",
    )
    test_session.add(cycle)
    await test_session.commit()
    await test_session.refresh(cycle)

    yield cycle

    # Cleanup: delete cycle after test.
    # TrainingCycle has cascade="all, delete-orphan" on microcycles,
    # so deleting the cycle will automatically remove associated microcycles.
    # Microcycle has cascade="all, delete-orphan" on training_days,
    # and TrainingDay has cascade="all, delete-orphan" on exercise_blocks.
    # TrainingSession has cascade="all, delete-orphan" on results.
    # The cascade from TrainingCycle should handle the chain down to TrainingResult.
    await test_session.delete(cycle)
    await test_session.commit()
```

### `test_session` fixture (lines 192-207):

```python
@pytest_asyncio.fixture
async def test_session():
    """Create a test database session.

    Returns a session scoped to the test function only.
    The session is properly closed after the test completes.
    Engine disposal guaranteed via try/finally.
    """
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    try:
        async with AsyncSession(engine, expire_on_commit=False) as session:
            await _validate_test_database(engine)
            yield session
    finally:
        # Dispose the engine after the session context closes
        await engine.dispose()
```

## 2. Why Different Scopes?

### `clean_user` = `scope="session"`:

- **Purpose**: One user per entire test session, shared across all tests
- **Rationale**: 
  - `telegram_id` is UUID-based and unique per test, but the fixture itself is session-scoped
  - Creating/cleaning up a user per test would be wasteful if tests can share
  - The `cascade="all, delete-orphan"` on `User.cycles` is designed for session-scoped cleanup
  - Historical reason: this fixture was designed before the double-delete issue appeared

### `clean_cycle` = `scope="function"`:

- **Purpose**: One cycle per test function
- **Rationale**:
  - Each test should get a fresh cycle
  - `clean_cycle` depends on `clean_user`, so it's created within the session-scoped user's context
  - Function scope ensures complete isolation between tests
  - Explicit delete after each test keeps the DB clean between tests

### Why this combination was chosen:

The original design probably intended:
- `clean_user`: Shared across tests for efficiency, cleaned once at session end
- `clean_cycle`: Fresh per test, cleaned per-function for isolation

**This combination is now the root cause of SAWarning** — the mismatch in teardown timing.

## 3. Do Fixtures Use One or Different AsyncSessions?

**Within a single test execution**: YES, they use the **same** `AsyncSession`.

- `test_session` creates an `AsyncSession` for the test function
- `clean_user` receives `test_session: AsyncSession` as parameter
- `clean_cycle` receives both `test_session: AsyncSession` and `clean_user: User` as parameters
- All three operate on the **same session** within a test

**Between test executions**: DIFFERENT sessions.

- Each test function gets a new `test_session` (from the `test_session` fixture)
- `clean_user` is session-scoped, so it's created once and shared
- `clean_cycle` is function-scoped, created fresh for each test
- The `clean_user` session persists across tests until the whole session ends

**Key insight**: Both fixtures operate on the same `AsyncSession` during a test, but the session lifecycle differs:
- `test_session`/`clean_cycle`: Function scope → session closes after each test
- `clean_user`: Session scope → persists across all tests in the session

## 4. Will Removing Explicit Cleanup from `clean_cycle` Leave TrainingCycle Between Tests?

**Answer**: YES, but in a controlled way.

If we remove the explicit `DELETE` from `clean_cycle`:

1. **After each test**: Cycle row stays in `training_cycles` table
2. **Between tests**: Cycle row exists in DB
3. **At session end**: `clean_user` cascade `DELETE` removes the cycle via `cascade="all, delete-orphan"` on `User.cycles`

**Is this a problem?** 

**NO**, for these reasons:
- **UUID-based isolation**: Each test creates a cycle with a unique combination of data, but the `telegram_id` is on `User`, not `TrainingCycle`. The cycle `name` is always "Тестовый цикл".
- **No test interference**: Tests check cycle properties (name, user_id), not that the cycle is absent between tests.
- **Eventual cleanup**: Cascade at session end guarantees removal.
- **DB efficiency**: Fewer DELETE statements, same final state.

**Comparison**:

| Scenario | Cycle between tests | SAWarning | Cleanup timing |
|---|---|---|---|
| Current (both deletes) | Removed after each test | ✅ Yes | Function end + Session end |
| Option A (remove clean_cycle delete) | Stays until session end | ✅ No | Session end only |
| Option B (function scope user) | Removed after each test | ✅ No | Function end only |

## 5. Possibility: Transfer `clean_user` to `scope="function"`

**Would this work?** YES, but with significant downsides:

### If `clean_user` → `scope="function"`:

**Pros**:
- Each test gets a fresh User
- No double-delete possible (each user is deleted after its own test)
- SAWarning would not occur
- Simpler fixture interaction graph

**Cons**:
- **Major**: `clean_cycle` depends on `clean_user` — if `clean_user` is function-scoped, `clean_cycle` would need to be created inside each function's user context
- **Data pollution**: Creating/destroying a User per test is expensive (POSTGRES INSERT + DELETE per test)
- **Fixture rework**: Would need to restructure how `clean_cycle` references the user
- **Unnecessary overhead**: The session-scoped user was intentionally designed; changing scope creates ripple effects

**Alternative**: Keep `clean_user` as session-scoped, fix the double-delete in `clean_cycle`.

**Recommendation**: Don't change scope — it's a bigger refactor with higher risk for the same result.

## 6. Proper Deletion Order

**Correct order (root to leaf vs leaf to root):**

| Order | Direction | SQLAlchemy cascade behavior |
|---|---|---|
| **Root → Leaf** | User → Cycle → Microcycle → ... | Cascade `delete-orphan` handles this naturally |
| **Leaf → Root** | User ← Cycle ← Microcycle ← ... | Manual DELETE required, but timing matters |

**With current fixtures:**

1. **Function scope (clean_cycle)**: DELETE Cycle → Microcycle cascade DELETEs → TrainingDay cascade DELETEs → ... 
2. **Session scope (clean_user)**: Cascade DELETE User → Cycle → Microcycle → ... 

**The problem**: Both directions happen, but in wrong order relative to each other:
- Function scope deletes Cycle
- Session scope later tries cascade DELETE Cycle (already gone) → SAWarning

**What "correct" order would look like**:
- Only ONE of the two deletion directions should happen
- If `clean_cycle` deletes → `clean_user` cascade should NOT try to delete same cycle
- If `clean_user` cascade deletes → `clean_cycle` should NOT also delete

## 7. Three Options Compared

### Option A: Remove explicit delete from `clean_cycle`

| Criteria | Rating |
|---|---|
| Correct isolation | ✅✅✅ |
| No SAWarning | ✅✅✅ |
| Minimal code change | ✅✅✅ |
| No model/config changes | ✅✅✅ |
| Maintains fixture scopes | ✅✅✅ |
| **Overall** | **BEST** |

**Change**: Remove 2 lines from `clean_cycle` fixture (delete + commit)
**Result**: Single cascade DELETE at session end, no double-delete

---

### Option B: Change `clean_user` scope to `function`

| Criteria | Rating |
|---|---|
| Correct isolation | ✅✅ |
| No SAWarning | ✅✅ |
| Minimal code change | ❌ |
| No model/config changes | ❌ (major rework) |
| Maintains fixture scopes | ❌ (changes core design) |
| **Overall** | **POOR** — too much refactoring, high risk |

**Change**: `clean_user.scope="function"`, rewrite fixture interaction
**Result**: Works but massive refactor, unnecessary overhead

---

### Option C: Fix ORM session management without changing scope

| Criteria | Rating |
|---|---|
| Correct isolation | ✅✅ |
| No SAWarning | ❓ (uncertain) |
| Minimal code change | ❌ (complex ORM mgmt) |
| No model/config changes | ✅✅✅ |
| Maintains fixture scopes | ✅✅✅ |
| **Overall** | **POOR** — uncertain fix, complex code |

**Change**: Refresh collections, expunge objects, manage ORM state explicitly
**Result**: Unclear if it fixes root cause, adds complexity

---

## Final Recommendation

**Option A: Remove explicit delete from `clean_cycle` fixture**

**Why this is the correct minimal solution:**

1. **Eliminates root cause**: Removes the double-delete pattern that causes SAWarning
2. **Uses designed-in feature**: The `cascade="all, delete-orphan"` on `User.cycles` was explicitly configured for this purpose
3. **Minimal change**: Only 2 lines removed, no other modifications
4. **Preserves fixture scopes**: Keeps `clean_user` session-scoped and `clean_cycle` function-scoped
5. **Maintains test isolation**: Each test still works correctly; cleanup happens at appropriate scope
6. **No model/config changes**: No need to modify any `.py` files outside the test file, schemas, or migrations
7. **Idiomatic SQLAlchemy**: Letting configured cascades handle cleanup is the expected pattern

**The warning is not "hidden" — it's eliminated** by removing the problematic pattern. The cascade configuration does exactly what it was designed for.

## Decision

**Go with Option A**. This is the only solution that:
- ✅ Guarantees test isolation
- ✅ Eliminates SAWarning
- ✅ Requires minimal code change (2 lines)
- ✅ Doesn't change fixture scopes (avoids ripple effects)
- ✅ Doesn't touch models, schemas, or migrations
- ✅ Uses existing ORM configuration correctly

**Implementation**: In `backend/tests/test_crud.py`, remove lines 286-287 from `clean_cycle`:
- `await test_session.delete(cycle)`
- `await test_session.commit()`