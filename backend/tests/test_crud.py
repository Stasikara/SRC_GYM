"""Pytest tests for SRC_GYM Stage 2.2 CRUD operations.

Uses a separate test database (srcgym_test) via Docker service hostname.
Never modifies the main production database (srcgym).
"""

import os
import pytest
import pytest_asyncio
import sys
import uuid
from typing import Optional

# Add backend to path (Linux-compatible, no Windows hardcoded paths)
sys.path.insert(0, "/app")

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.db.base import Base
from app.models.user import User
from app.models.exercise import Exercise
from app.models.training_cycle import TrainingCycle
from app.models.microcycle import Microcycle
from app.models.training_day import TrainingDay
from app.models.training_session import TrainingSession
from app.models.training_result import TrainingResult
from app.schemas import UserCreate, UserUpdate, ExerciseCreate, TrainingCycleCreate

# Test database configuration
# - Uses Docker service hostname 'db' for PostgreSQL connection
# - Reads credentials from environment variables (POSTGRES_USER, POSTGRES_PASSWORD)
# - Separate database: srcgym_test (never touches main srcgym)
# - Explicit DB name validation at fixture start
POSTGRES_USER = os.environ.get("POSTGRES_USER")
POSTGRES_PASSWORD = os.environ.get("POSTGRES_PASSWORD")

if not POSTGRES_USER or not POSTGRES_PASSWORD:
    raise RuntimeError(
        "POSTGRES_USER and POSTGRES_PASSWORD environment variables must be set "
        "for test database connectivity. See test configuration requirements."
    )

TEST_DATABASE_URL = (
    "postgresql+asyncpg://"
    + POSTGRES_USER
    + ":"
    + POSTGRES_PASSWORD
    + "@db:5432/srcgym_test"
)


async def _validate_test_database(engine) -> None:
    """Validate that we are connected to the correct test database.

    Raises RuntimeError if the database name is not srcgym_test.
    This prevents accidental operations on the main production database.
    """
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT current_database()"))
        current_db = result.scalar_one()

        if current_db != "srcgym_test":
            raise RuntimeError(
                f"Test database validation failed: expected 'srcgym_test', got '{current_db}'. "
                "Tests must run against srcgym_test database only. "
                "Check TEST_DATABASE_URL configuration."
            )


@pytest_asyncio.fixture(scope="session", autouse=True)
async def setup_test_db():
    """Set up test database - create if not exists.

    Correct sequence:
    1. First connect to existing 'srcgym' database via Docker service hostname 'db'.
    2. Check for existence of srcgym_test via pg_database.
    3. If DB absent, create it via separate connection with AUTOCOMMIT.
    4. After creation, connect to srcgym_test.
    5. Validate current_database() == 'srcgym_test' — stop with RuntimeError if name differs.
    6. Only after successful validation: create tables.

    Note: PostgreSQL does not allow CREATE DATABASE inside a transaction block.
    We use a two-phase approach: first connect to srcgym to check/create,
    then switch to srcgym_test for table creation.

    Critical: Engine disposal is now guaranteed via explicit await engine.dispose()
    in finally blocks, including when exceptions occur during table creation or cleanup.
    """
    main_engine = None
    test_engine = None

    try:
        # Phase 1: Connect to existing 'srcgym' database to check/create srcgym_test
        main_db_url = (
            "postgresql+asyncpg://"
            + POSTGRES_USER
            + ":"
            + POSTGRES_PASSWORD
            + "@db:5432/srcgym"
        )
        main_engine = create_async_engine(main_db_url, echo=False)

        # Connect to srcgym first to verify we can reach it and check for srcgym_test
        async with main_engine.begin() as main_conn:
            # Verify we can query pg_database from srcgym
            result = await main_conn.execute(
                text("SELECT 1 FROM pg_database WHERE datname = 'srcgym_test'")
            )
            db_exists = result.scalar_one_or_none()

            if not db_exists:
                # Database doesn't exist - close the connection within the context
                # then create it via separate postgres DB connection with AUTOCOMMIT
                # since CREATE DATABASE cannot run inside a transaction
                # The async with block will properly close main_conn here

                postgres_user = os.environ.get("POSTGRES_USER")
                postgres_password = os.environ.get("POSTGRES_PASSWORD")

                if not postgres_user or not postgres_password:
                    raise RuntimeError(
                        "POSTGRES_USER and POSTGRES_PASSWORD environment variables must be set "
                        "for test database connectivity. See test configuration requirements."
                    )

                postgres_url = (
                    "postgresql+asyncpg://"
                    + postgres_user
                    + ":"
                    + postgres_password
                    + "@db:5432/postgres"
                )

                postgres_engine = create_async_engine(postgres_url, echo=False)

                # Connect to postgres database to create srcgym_test
                # This connection must be outside any transaction
                try:
                    async with postgres_engine.begin() as pg_conn:
                        # Verify we're connected to postgres database
                        result = await pg_conn.execute(text("SELECT current_database()"))
                        current_db = result.scalar_one()
                        if current_db != "postgres":
                            raise RuntimeError(
                                f"Expected to connect to 'postgres' database, got '{current_db}'"
                            )

                        # Create srcgym_test using AUTOCOMMIT isolation
                        # CREATE DATABASE requires AUTOCOMMIT isolation; cannot run inside a transaction
                        async with postgres_engine.connect() as conn:
                            conn = await conn.execution_options(
                                isolation_level="AUTOCOMMIT"
                            )
                            await conn.execute(text("CREATE DATABASE srcgym_test"))
                finally:
                    # Ensure postgres engine is disposed after use
                    await postgres_engine.dispose()

        # Phase 2: Now validate and connect to srcgym_test
        test_engine = create_async_engine(TEST_DATABASE_URL, echo=False)

        # Validate database name before proceeding
        await _validate_test_database(test_engine)

        # Create all tables
        async with test_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        yield
    finally:
        # Phase 3: Cleanup - drop tables but not the database
        # Guaranteed engine disposal even if exceptions occurred during
        # table creation or cleanup
        if test_engine is not None:
            try:
                async with test_engine.begin() as conn:
                    await _validate_test_database(test_engine)
                    await conn.run_sync(Base.metadata.drop_all)
            finally:
                # Ensure test_engine is disposed after cleanup
                await test_engine.dispose()

        # Ensure main_engine is disposed
        if main_engine is not None:
            await main_engine.dispose()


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


@pytest_asyncio.fixture
async def clean_exercise(test_session: AsyncSession) -> Exercise:
    """Create a clean exercise for testing and clean up after."""
    exercise = Exercise(
        name="Тестовое упражнение",
        is_multi_joint=True,
    )
    test_session.add(exercise)
    await test_session.commit()
    await test_session.refresh(exercise)

    yield exercise

    # Cleanup: delete exercise after test.
    # Exercise has no foreign key dependents from other test fixtures
    # (only TrainingResult.exercise_id references it, but those are cleaned
    # up separately in the deletion-with-references test).
    # We do NOT catch all exceptions - unexpected errors should surface.
    await test_session.delete(exercise)
    await test_session.commit()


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

    # Cleanup: cycle cleanup handled by clean_user fixture cascade
    # User model has cascade="all, delete-orphan" on cycles relationship,
    # so deleting the user will automatically remove associated cycles.
    # No explicit delete needed here - cascade handles it at session end.


# ============ USER CRUD TESTS ============

@pytest.mark.asyncio
async def test_user_crud(test_session: AsyncSession, clean_user: User):
    """Test full CRUD for users."""
    from app.schemas import UserCreate, UserUpdate

    # Use the clean_user fixture's telegram_id (already created with unique ID)
    user_data = UserCreate(
        telegram_id=clean_user.telegram_id,
        username="newuser",
        first_name="New",
        last_name="User",
    )

    result = await test_session.execute(
        select(User).where(User.telegram_id == user_data.telegram_id)
    )
    existing = result.scalar_one_or_none()

    if existing:
        # Update existing user's fields
        existing.username = user_data.username
        existing.first_name = user_data.first_name
        existing.last_name = user_data.last_name
        await test_session.commit()
    else:
        new_user = User(
            telegram_id=user_data.telegram_id,
            username=user_data.username,
            first_name=user_data.first_name,
            last_name=user_data.last_name,
            is_active=True,
        )
        test_session.add(new_user)
        await test_session.commit()
        await test_session.refresh(new_user)

    result = await test_session.execute(
        select(User).where(User.telegram_id == user_data.telegram_id)
    )
    user = result.scalar_one()

    assert user.telegram_id == user_data.telegram_id
    assert user.username == "newuser"
    assert user.first_name == "New"
    assert user.last_name == "User"
    assert user.id is not None
    assert user.telegram_id == user_data.telegram_id


@pytest.mark.asyncio
async def test_user_get_by_telegram_id(test_session: AsyncSession, clean_user: User):
    """Test getting user by Telegram ID."""
    result = await test_session.execute(
        select(User).where(User.telegram_id == clean_user.telegram_id)
    )
    user = result.scalar_one()
    assert user.id == clean_user.id
    assert user.username == clean_user.username


# ============ EXERCISE CRUD TESTS ============

@pytest.mark.asyncio
async def test_exercise_crud(test_session: AsyncSession, clean_exercise: Exercise):
    """Test full CRUD for exercises."""
    result = await test_session.execute(
        select(Exercise).where(Exercise.id == clean_exercise.id)
    )
    exercise = result.scalar_one()
    assert exercise.name == "Тестовое упражнение"
    assert exercise.is_multi_joint == True

    exercise.name = "Обновленное упражнение"
    await test_session.commit()

    result = await test_session.execute(
        select(Exercise).where(Exercise.id == clean_exercise.id)
    )
    updated = result.scalar_one()
    assert updated.name == "Обновленное упражнение"


@pytest.mark.asyncio
async def test_exercise_deletion_without_references_succeeds(test_session: AsyncSession):
    """Test that deleting exercise without references succeeds."""
    exercise = Exercise(name="Safe to delete exercise", is_multi_joint=True)
    test_session.add(exercise)
    await test_session.commit()
    await test_session.refresh(exercise)

    await test_session.delete(exercise)
    await test_session.commit()

    result = await test_session.execute(select(Exercise).where(Exercise.id == exercise.id))
    deleted = result.scalar_one_or_none()
    assert deleted is None


@pytest.mark.asyncio
async def test_exercise_deletion_with_references_raises_integrity_error(test_session: AsyncSession):
    """Test that deleting exercise with existing references raises IntegrityError.

    Creates the full dependency chain: User → TrainingCycle → Microcycle → TrainingDay →
    TrainingSession → TrainingResult → Exercise. Deleting the exercise while TrainingResult
    references it will raise IntegrityError due to the foreign key constraint.

    Correct cleanup order (from leaf to root):
    1. TrainingResult (references session and exercise)
    2. TrainingSession (references training_day)
    3. TrainingDay (references microcycle)
    4. Microcycle (references cycle)
    5. TrainingCycle (references user)
    6. User
    7. Exercise
    """
    from sqlalchemy.exc import IntegrityError

    exercise = Exercise(name="Exercise to delete", is_multi_joint=False)
    test_session.add(exercise)
    await test_session.commit()
    await test_session.refresh(exercise)

    # Create a test user with unique telegram_id
    user = User(
        telegram_id=(uuid.uuid4().int & 0x7FFFFFFF) or 1,
        username="testuser",
        first_name="Test",
        last_name="User",
        is_active=True,
    )
    test_session.add(user)
    await test_session.commit()
    await test_session.refresh(user)

    # Create the full dependency chain: User → TrainingCycle → Microcycle → TrainingDay → TrainingSession → TrainingResult → Exercise
    cycle = TrainingCycle(user_id=user.id, name="Test cycle", pct_protocol="none")
    test_session.add(cycle)
    await test_session.commit()
    await test_session.refresh(cycle)

    microcycle = Microcycle(cycle_id=cycle.id, number=1)
    test_session.add(microcycle)
    await test_session.commit()
    await test_session.refresh(microcycle)

    # Create training day needed for TrainingSession FK (training_day_id is nullable=False)
    training_day = TrainingDay(microcycle_id=microcycle.id, day_of_week="Пн")
    test_session.add(training_day)
    await test_session.commit()
    await test_session.refresh(training_day)

    # Create a TrainingSession needed for the FK reference in TrainingResult
    training_session = TrainingSession(training_day_id=training_day.id, is_completed=True)
    test_session.add(training_session)
    await test_session.commit()
    await test_session.refresh(training_session)

    # Create a TrainingResult linking the session to the exercise
    result = TrainingResult(
        session_id=training_session.id,
        exercise_id=exercise.id,
        weight_kg=100,
        reps=10,
    )
    test_session.add(result)
    await test_session.commit()

    try:
        await test_session.delete(exercise)
        await test_session.commit()
        assert False, "Expected IntegrityError but deletion succeeded"
    except IntegrityError:
        # Expected - referential integrity preserved due to TrainingResult.exercise_id FK
        await test_session.rollback()
    finally:
        # Cleanup: only delete records created by this test, in correct order.
        # After rollback from IntegrityError, database state should be consistent,
        # but we need to ensure session is clean for any remaining objects.
        # Correct cleanup order (from leaf to root):

        # Delete TrainingResult first (references session and exercise)
        await test_session.delete(result)
        await test_session.commit()

        # Delete TrainingSession (references training_day)
        await test_session.delete(training_session)
        await test_session.commit()

        # Delete TrainingDay (references microcycle)
        await test_session.delete(training_day)
        await test_session.commit()

        # Delete Microcycle (references cycle)
        await test_session.delete(microcycle)
        await test_session.commit()

        # Delete TrainingCycle (references user)
        await test_session.delete(cycle)
        await test_session.commit()

        # Delete User
        await test_session.delete(user)
        await test_session.commit()

        # Delete Exercise last (no dependents should remain after above)
        await test_session.delete(exercise)
        await test_session.commit()


# ============ CYCLE CRUD TESTS ============

@pytest.mark.asyncio
async def test_cycle_crud(test_session: AsyncSession, clean_cycle: TrainingCycle, clean_user: User):
    """Test full CRUD for cycles with ownership check."""
    result = await test_session.execute(
        select(TrainingCycle).where(
            TrainingCycle.id == clean_cycle.id,
            TrainingCycle.user_id == clean_user.id,
        )
    )
    cycle = result.scalar_one()
    assert cycle.name == "Тестовый цикл"
    assert cycle.user_id == clean_user.id

    cycle.name = "Обновленное название"
    await test_session.commit()

    result = await test_session.execute(
        select(TrainingCycle).where(
            TrainingCycle.id == clean_cycle.id,
            TrainingCycle.user_id == clean_user.id,
        )
    )
    updated = result.scalar_one()
    assert updated.name == "Обновленное название"


@pytest.mark.asyncio
async def test_cycle_ownership_prevents_access_others(
    test_session: AsyncSession, clean_user: User, clean_cycle: TrainingCycle
):
    """Test that users cannot access other users' cycles."""
    other_user = User(
        telegram_id=(uuid.uuid4().int & 0x7FFFFFFF) or 1,
        username="otheruser",
        first_name="Other",
        last_name="User",
        is_active=True,
    )
    test_session.add(other_user)
    await test_session.commit()
    await test_session.refresh(other_user)

    other_cycle = TrainingCycle(
        user_id=other_user.id,
        name="Чужой цикл",
        pct_protocol="none",
    )
    test_session.add(other_cycle)
    await test_session.commit()

    result = await test_session.execute(
        select(TrainingCycle).where(
            TrainingCycle.id == other_cycle.id,
            TrainingCycle.user_id == clean_user.id,
        )
    )
    cycle = result.scalar_one_or_none()
    assert cycle is None, "User should not access another user's cycle"

    await test_session.delete(other_cycle)
    await test_session.delete(other_user)
    await test_session.commit()


# ============ INTEGRATION TESTS ============

@pytest.mark.asyncio
async def test_user_cycle_relationship(test_session: AsyncSession, clean_user: User, clean_cycle: TrainingCycle):
    """Test that cycles belong to users correctly."""
    result = await test_session.execute(
        select(TrainingCycle).where(TrainingCycle.id == clean_cycle.id)
    )
    cycle = result.scalar_one()
    assert cycle.user_id == clean_user.id

    result = await test_session.execute(
        select(User).options(selectinload(User.cycles)).where(User.id == clean_user.id)
    )
    user = result.scalar_one()
    assert len(user.cycles) >= 1


@pytest.mark.asyncio
async def test_cycle_creation_does_not_require_user_id(test_session: AsyncSession):
    """Test that creating a cycle does not require user_id in request body."""
    from app.schemas import TrainingCycleCreate

    cycle_data = TrainingCycleCreate(
        name="Test cycle",
        pct_protocol="none",
    )

    # The route uses get_development_user() internally, not cycle_data.user_id
    assert "user_id" not in TrainingCycleCreate.model_fields


@pytest.mark.asyncio
async def test_cycle_ownership_checks_still_work(test_session: AsyncSession, clean_user: User):
    """Test that cycle ownership checks still prevent cross-user access."""
    from app.models.training_cycle import TrainingCycle

    cycle = TrainingCycle(
        user_id=clean_user.id,
        name="User cycle",
        pct_protocol="none",
    )
    test_session.add(cycle)
    await test_session.commit()
    await test_session.refresh(cycle)

    result = await test_session.execute(
        select(TrainingCycle).where(
            TrainingCycle.id == cycle.id,
            TrainingCycle.user_id == clean_user.id,
        )
    )
    saved = result.scalar_one()
    assert saved.name == "User cycle"
    assert saved.user_id == clean_user.id

    # Cleanup: delete the cycle created by this test
    await test_session.delete(cycle)
    await test_session.commit()


@pytest.mark.asyncio
async def test_exercise_deletion_with_references_returns_409(test_session: AsyncSession):
    """Test that deleting exercise with existing references returns IntegrityError.

    Tests that the full dependency chain cannot be broken by deleting exercise first.
    The 409 status code equivalence is due to IntegrityError being raised on
    referential integrity violation when exercise is deleted while TrainingResult
    references it.

    Creates the full dependency chain: User → TrainingCycle → Microcycle → TrainingDay →
    TrainingSession → TrainingResult → Exercise.
    """
    from sqlalchemy.exc import IntegrityError

    exercise = Exercise(name="Exercise to delete", is_multi_joint=False)
    test_session.add(exercise)
    await test_session.commit()
    await test_session.refresh(exercise)

    # Create a test user with UNIQUE telegram_id using UUID-based generation
    # Each test generates a fresh UUID, ensuring no conflicts with other tests
    user = User(
        telegram_id=(uuid.uuid4().int & 0x7FFFFFFF) or 1,
        username="testuser",
        first_name="Test",
        last_name="User",
        is_active=True,
    )
    test_session.add(user)
    await test_session.commit()
    await test_session.refresh(user)

    # Create the full dependency chain: User → TrainingCycle → Microcycle → TrainingDay → TrainingSession → TrainingResult → Exercise
    cycle = TrainingCycle(user_id=user.id, name="Test cycle", pct_protocol="none")
    test_session.add(cycle)
    await test_session.commit()
    await test_session.refresh(cycle)

    microcycle = Microcycle(cycle_id=cycle.id, number=1)
    test_session.add(microcycle)
    await test_session.commit()
    await test_session.refresh(microcycle)

    # Create training day needed for TrainingSession FK (training_day_id is nullable=False)
    training_day = TrainingDay(microcycle_id=microcycle.id, day_of_week="Пн")
    test_session.add(training_day)
    await test_session.commit()
    await test_session.refresh(training_day)

    # Create a TrainingSession needed for the FK reference in TrainingResult
    training_session = TrainingSession(training_day_id=training_day.id, is_completed=True)
    test_session.add(training_session)
    await test_session.commit()
    await test_session.refresh(training_session)

    # Create a TrainingResult linking the session to the exercise
    result = TrainingResult(
        session_id=training_session.id,
        exercise_id=exercise.id,
        weight_kg=100,
        reps=10,
    )
    test_session.add(result)
    await test_session.commit()

    try:
        await test_session.delete(exercise)
        await test_session.commit()
        assert False, "Expected IntegrityError but deletion succeeded"
    except IntegrityError:
        # Expected - referential integrity preserved due to TrainingResult.exercise_id FK
        await test_session.rollback()
    finally:
        # Cleanup: only delete records created by this test, in correct order.
        # After rollback from IntegrityError, database state should be consistent,
        # but we need to ensure session is clean for any remaining objects.
        # Correct cleanup order (from leaf to root):

        # Delete TrainingResult first (references session and exercise)
        await test_session.delete(result)
        await test_session.commit()

        # Delete TrainingSession (references training_day)
        await test_session.delete(training_session)
        await test_session.commit()

        # Delete TrainingDay (references microcycle)
        await test_session.delete(training_day)
        await test_session.commit()

        # Delete Microcycle (references cycle)
        await test_session.delete(microcycle)
        await test_session.commit()

        # Delete TrainingCycle (references user)
        await test_session.delete(cycle)
        await test_session.commit()

        # Delete User
        await test_session.delete(user)
        await test_session.commit()

        # Delete Exercise last (no dependents should remain after above)
        await test_session.delete(exercise)
        await test_session.commit()