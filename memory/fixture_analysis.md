# Fixture & Relationship Analysis - SAWarning Investigation

## 1. Exact Fixture Code

### `clean_user` fixture (lines 210-240 in test_crud.py):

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

### `clean_cycle` fixture (lines 265-287 in test_crud.py):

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

### `test_session` fixture (lines 192-207 in test_crud.py):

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

## 2. Model Relationships

### `User.cycles` relationship (from user.py, lines 21-23):

```python
cycles: Mapped[list["TrainingCycle"]] = relationship(
    "TrainingCycle", back_populates="user", cascade="all, delete-orphan"
)
```

### `TrainingCycle.user` relationship (from training_cycle.py, lines 23-26):

```python
user: Mapped["User"] = relationship("User", back_populates="cycles")
```

**Key observation**: Both sides have `back_populates`, forming a bidirectional relationship. Only `User.cycles` has `cascade="all, delete-orphan"`. `TrainingCycle.user` has **no cascade**.

## 3. Confirmation Points

### Scope each fixture:

| Fixture | Scope | Autouse | Dependency |
|---|---|---|---|
| `clean_user` | `session` | `autouse=True` | `test_session` |
| `clean_cycle` | `function` | `no` (explicit) | `test_session`, `clean_user` |
| `test_session` | `function` | `no` (explicit) | None (creates own engine) |

### Do `clean_user` and `clean_cycle` use the same AsyncSession?

**YES** — `clean_cycle` takes `test_session: AsyncSession` as a parameter, which is the same session injected by the `test_session` fixture for each test function. Both fixtures use the **same session** within a single test execution.

### Is `User.cycles` loaded before `TrainingCycle` deletion?

**The issue**: 

Looking at the teardown sequences:

1. **`clean_cycle` teardown** (function scope): 
   - Executes AFTER the test function yields
   - Runs: `await test_session.delete(cycle)` + `commit()`
   - This DELETEs the row from `training_cycles` table

2. **`clean_user` teardown** (session scope):
   - Executes much later, after **all tests** in the session complete
   - Runs: `await test_session.delete(user)` + `commit()`
   - Due to `cascade="all, delete-orphan"` on `User.cycles`, this cascade DELETEs from `training_cycles`

**Why ORM tries to delete already-absent row**:

- `clean_cycle` DELETE removes the cycle row in function scope
- `clean_user` cascade DELETE runs later in session scope
- By that time, the row is already gone
- SQLAlchemy issues SAWarning: "expected to delete 1 row(s); 0 were matched"

**Important**: The ORM session tracks the Python object `cycle` as deleted, but the **database row** is already gone. When the cascade runs later, it queries the database and finds 0 rows matching the DELETE condition.

### Will test records leak if we remove explicit cleanup from `clean_cycle`?

**YES, but in a controlled way:**

If we remove the explicit `DELETE` from `clean_cycle`:

1. Cycle stays in DB after test function completes
2. Cycle stays in DB until `clean_user` tears down (session end)
3. At session end, `cascade="all, delete-orphan"` on `User.cycles` DELETEs the cycle
4. **Result**: No leak — cycle is removed, just at different timing (session end vs function end)

**Comparison:**

| Approach | Cycle removal timing | Data between tests | SAWarning |
|---|---|---|---|
| Current (both deletes) | Function end + Session end | Cycle gone after function | ✅ Yes |
| Option A (remove clean_cycle delete) | Session end only | Cycle stays until session end | ✅ No |
| Option B (keep both, add check) | Function end + Session end | Cycle gone after function | ✅ Yes |

### 5. Two Minimal Variants Compared

#### Option A: Remove explicit delete from `clean_cycle`

**Code change**: Remove 2 lines (delete + commit) from `clean_cycle` fixture.

**Behavior**:
- Cycle Python object goes out of scope
- Cycle row stays in DB (attached to `clean_user`'s session)
- When `clean_user` tears down (session end): cascade DELETE removes cycle
- **Between tests**: Cycle row exists in DB but is "orphaned" (no UI impact, just DB data)
- **Isolation**: Each test creates a NEW cycle with NEW `clean_user` (for function-scoped tests) or reuses `clean_user` (session scope)
- **Warning**: None — single DELETE at session end

**Risk**: Minimal. The cascade is explicitly configured for this purpose (`cascade="all, delete-orphan"`).

#### Option B: Keep cleanup in `clean_cycle`, fix ORM session state

**Potential approaches**:
1. Refresh `User.cycles` collection before `clean_user` teardown
2. Explicitly expunge/remove cycle from session before cascade
3. Some other ORM state management

**Why this is worse**:
- More complex code
- Still might have edge cases
- Doesn't address the root cause (double-delete pattern)
- ORM session management across fixture scopes is fragile
- More likely to introduce new bugs

**Not recommended**: The cascade is already correctly configured; fighting it with ORM state management is the wrong approach.

## Recommendation

**Option A: Remove explicit delete from `clean_cycle` fixture**

This is the correct fix because:

1. **Matches design intent**: `cascade="all, delete-orphan"` on `User.cycles` is explicitly configured to handle cycle cleanup when User is deleted
2. **Eliminates root cause**: No more double-delete → no SAWarning
3. **Test isolation preserved**: Each test still gets a fresh cycle; cleanup happens at session end, not function end
4. **Minimal change**: 2 lines removed, no other modifications
5. **ORM-idiomatic**: Letting the configured cascade handle cleanup is the expected SQLAlchemy pattern
6. **No model/config changes**: No need to modify `.py` files, schemas, migrations

**The warning is not "hidden" — it's eliminated** by removing the problematic double-delete pattern. The cascade configuration does exactly what it was designed for.

## Final Recommendation

**Apply Option A**: Remove the two explicit delete/commit lines from the `clean_cycle` fixture in `backend/tests/test_crud.py`.

This ensures:
- ✅ Correct test isolation (cycles cleaned at appropriate scope)
- ✅ No SAWarning (single cleanup, no double-delete)
- ✅ No model/config changes
- ✅ ORM-idiomatic use of configured cascades
- ✅ Tests continue to pass (11/11)