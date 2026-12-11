"""API routes for SRC_GYM backend.

Authentication: Telegram Mini App initData is read from the ``Authorization``
header (``Authorization: initData <raw initData>``) or from the
``X-Telegram-Init-Data`` header. The initData hash is verified with HMAC-SHA256
using the bot token, and the user row is created/updated on first contact.
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth.telegram import get_telegram_user
from app.db.session import get_session
from app.models.exercise import Exercise
from app.models.exercise_block import ExerciseBlock
from app.models.microcycle import Microcycle
from app.models.training_cycle import TrainingCycle
from app.models.training_day import TrainingDay
from app.models.training_result import TrainingResult
from app.models.training_session import TrainingSession
from app.models.user import User
from app.schemas import (
    ExerciseBlockCreate,
    ExerciseBlockResponse,
    ExerciseBlockUpdate,
    ExerciseCreate,
    ExerciseResponse,
    ExerciseUpdate,
    MicrocycleCreate,
    MicrocycleResponse,
    MicrocycleUpdate,
    TrainingCycleCreate,
    TrainingCycleResponse,
    TrainingCycleTree,
    TrainingCycleUpdate,
    TrainingDayCreate,
    TrainingDayResponse,
    TrainingDayUpdate,
    TrainingResultCreate,
    TrainingResultResponse,
    TrainingResultUpdate,
    TrainingSessionCreate,
    TrainingSessionResponse,
    TrainingSessionUpdate,
    UserCreate,
    UserResponse,
)

logger = logging.getLogger("srcgym.api")

api_router = APIRouter(tags=["api"])


# --- Telegram WebApp initData authentication (REQUIRED, no dev fallback) ---

def _extract_init_data(
    authorization: Optional[str],
    x_telegram_init_data: Optional[str],
) -> str:
    """Pull raw initData out of the request headers.

    Accepted forms (first match wins):
    - ``Authorization: initData <raw>`` (what the Mini App sends)
    - ``Authorization: tma <raw>``
    - ``Authorization: Bearer <raw>``
    - ``X-Telegram-Init-Data: <raw>``
    - ``Authorization: <raw initData>``
    """
    if authorization:
        value = authorization.strip()
        lowered = value.lower()
        for prefix in ("initdata ", "tma ", "bearer "):
            if lowered.startswith(prefix):
                return value[len(prefix):].strip()
        return value
    if x_telegram_init_data:
        return x_telegram_init_data.strip()
    return ""


async def get_required_telegram_user(
    authorization: Optional[str] = Header(default=None),
    x_telegram_init_data: Optional[str] = Header(default=None),
    session: AsyncSession = Depends(get_session),
) -> User:
    """Authenticate the caller from Telegram WebApp initData (header based).

    Raises HTTPException(401) if initData is missing or invalid.
    """
    init_data = _extract_init_data(authorization, x_telegram_init_data)
    if not init_data:
        raise HTTPException(
            status_code=401,
            detail="Telegram WebApp initData is missing (send it in the Authorization header)",
        )

    try:
        user = await get_telegram_user(init_data, session)
    except HTTPException as exc:
        raise HTTPException(
            status_code=401,
            detail=exc.detail or "Invalid Telegram WebApp initData authentication",
        ) from exc

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing Telegram WebApp initData authentication",
        )
    return user


# --- Ownership helpers -------------------------------------------------------
# Every nested resource is reached through its cycle owner, so a single
# authenticated user can never read or modify somebody else's data.

async def _owned_cycle(session: AsyncSession, cycle_id: int, user: User) -> TrainingCycle:
    result = await session.execute(
        select(TrainingCycle).where(
            TrainingCycle.id == cycle_id,
            TrainingCycle.user_id == user.id,
        )
    )
    cycle = result.scalar_one_or_none()
    if cycle is None:
        raise HTTPException(status_code=404, detail="Cycle not found or access denied")
    return cycle


async def _owned_microcycle(session: AsyncSession, microcycle_id: int, user: User) -> Microcycle:
    result = await session.execute(
        select(Microcycle)
        .join(TrainingCycle, Microcycle.cycle_id == TrainingCycle.id)
        .where(Microcycle.id == microcycle_id, TrainingCycle.user_id == user.id)
    )
    microcycle = result.scalar_one_or_none()
    if microcycle is None:
        raise HTTPException(status_code=404, detail="Microcycle not found or access denied")
    return microcycle


async def _owned_day(session: AsyncSession, day_id: int, user: User) -> TrainingDay:
    result = await session.execute(
        select(TrainingDay)
        .join(Microcycle, TrainingDay.microcycle_id == Microcycle.id)
        .join(TrainingCycle, Microcycle.cycle_id == TrainingCycle.id)
        .where(TrainingDay.id == day_id, TrainingCycle.user_id == user.id)
    )
    day = result.scalar_one_or_none()
    if day is None:
        raise HTTPException(status_code=404, detail="Training day not found or access denied")
    return day


async def _owned_block(session: AsyncSession, block_id: int, user: User) -> ExerciseBlock:
    result = await session.execute(
        select(ExerciseBlock)
        .join(TrainingDay, ExerciseBlock.training_day_id == TrainingDay.id)
        .join(Microcycle, TrainingDay.microcycle_id == Microcycle.id)
        .join(TrainingCycle, Microcycle.cycle_id == TrainingCycle.id)
        .where(ExerciseBlock.id == block_id, TrainingCycle.user_id == user.id)
    )
    block = result.scalar_one_or_none()
    if block is None:
        raise HTTPException(status_code=404, detail="Exercise block not found or access denied")
    return block


async def _owned_session(session: AsyncSession, session_id: int, user: User) -> TrainingSession:
    result = await session.execute(
        select(TrainingSession)
        .join(TrainingDay, TrainingSession.training_day_id == TrainingDay.id)
        .join(Microcycle, TrainingDay.microcycle_id == Microcycle.id)
        .join(TrainingCycle, Microcycle.cycle_id == TrainingCycle.id)
        .where(TrainingSession.id == session_id, TrainingCycle.user_id == user.id)
    )
    training_session = result.scalar_one_or_none()
    if training_session is None:
        raise HTTPException(status_code=404, detail="Session not found or access denied")
    return training_session


async def _owned_result(session: AsyncSession, result_id: int, user: User) -> TrainingResult:
    result = await session.execute(
        select(TrainingResult)
        .join(TrainingSession, TrainingResult.session_id == TrainingSession.id)
        .join(TrainingDay, TrainingSession.training_day_id == TrainingDay.id)
        .join(Microcycle, TrainingDay.microcycle_id == Microcycle.id)
        .join(TrainingCycle, Microcycle.cycle_id == TrainingCycle.id)
        .where(TrainingResult.id == result_id, TrainingCycle.user_id == user.id)
    )
    training_result = result.scalar_one_or_none()
    if training_result is None:
        raise HTTPException(status_code=404, detail="Training result not found or access denied")
    return training_result


async def _ensure_exercise(session: AsyncSession, exercise_id: int) -> Exercise:
    exercise = await session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail=f"Exercise {exercise_id} not found")
    return exercise


# --- Health ------------------------------------------------------------------

@api_router.get("/health")
async def health() -> dict:
    """Liveness probe used by docker healthchecks."""
    return {"status": "ok"}


# --- Users API ---------------------------------------------------------------

@api_router.get("/users/me", tags=["users"], response_model=UserResponse)
async def get_current_user(
    user: User = Depends(get_required_telegram_user),
) -> UserResponse:
    """Get the profile of the authenticated Telegram user."""
    return UserResponse.model_validate(user)


@api_router.post("/users", tags=["users"], response_model=UserResponse)
async def create_user(
    user_data: UserCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> UserResponse:
    """Upsert the authenticated user's profile.

    The telegram_id in the body must match the authenticated user.
    """
    if user_data.telegram_id != user.telegram_id:
        raise HTTPException(
            status_code=403,
            detail="Cannot create/update user with telegram_id different from authorized user",
        )

    if user_data.username is not None:
        user.username = user_data.username
    if user_data.first_name is not None:
        user.first_name = user_data.first_name
    if user_data.last_name is not None:
        user.last_name = user_data.last_name
    if user_data.body_weight_kg is not None:
        user.body_weight_kg = user_data.body_weight_kg

    await session.commit()
    await session.refresh(user)
    return UserResponse.model_validate(user)


@api_router.get("/users/telegram/{telegram_id}", tags=["users"], response_model=UserResponse)
async def get_user_by_telegram_id(
    telegram_id: int,
    user: User = Depends(get_required_telegram_user),
) -> UserResponse:
    """Always returns the authenticated user; the path parameter is ignored."""
    return UserResponse.model_validate(user)


# --- Exercises API (public read, authenticated write) -----------------------

@api_router.get("/exercises", tags=["exercises"], response_model=List[ExerciseResponse])
async def list_exercises(
    session: AsyncSession = Depends(get_session),
) -> List[ExerciseResponse]:
    """List all exercises from PostgreSQL (public)."""
    result = await session.execute(select(Exercise).order_by(Exercise.name))
    return [ExerciseResponse.model_validate(ex) for ex in result.scalars().all()]


@api_router.get("/exercises/{exercise_id}", tags=["exercises"], response_model=ExerciseResponse)
async def get_exercise(
    exercise_id: int,
    session: AsyncSession = Depends(get_session),
) -> ExerciseResponse:
    """Get exercise by ID (public)."""
    exercise = await session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return ExerciseResponse.model_validate(exercise)


@api_router.post("/exercises", tags=["exercises"], response_model=ExerciseResponse)
async def create_exercise(
    exercise_data: ExerciseCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> ExerciseResponse:
    """Add an exercise to the shared catalog (requires authentication)."""
    existing = await session.execute(select(Exercise).where(Exercise.name == exercise_data.name))
    exercise = existing.scalar_one_or_none()
    if exercise is not None:
        return ExerciseResponse.model_validate(exercise)

    exercise = Exercise(
        name=exercise_data.name,
        is_multi_joint=exercise_data.is_multi_joint,
    )
    session.add(exercise)
    await session.commit()
    await session.refresh(exercise)
    return ExerciseResponse.model_validate(exercise)


@api_router.put("/exercises/{exercise_id}", tags=["exercises"], response_model=ExerciseResponse)
async def update_exercise(
    exercise_id: int,
    exercise_data: ExerciseUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> ExerciseResponse:
    """Update an exercise in the shared catalog (requires authentication)."""
    exercise = await session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")

    if exercise_data.name is not None:
        exercise.name = exercise_data.name
    if exercise_data.is_multi_joint is not None:
        exercise.is_multi_joint = exercise_data.is_multi_joint

    await session.commit()
    await session.refresh(exercise)
    return ExerciseResponse.model_validate(exercise)


@api_router.delete("/exercises/{exercise_id}", tags=["exercises"], status_code=204)
async def delete_exercise(
    exercise_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    """Delete an exercise that is not referenced by any block or result."""
    exercise = await session.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status_code=404, detail="Exercise not found")

    used_in_block = await session.execute(
        select(ExerciseBlock.id).where(ExerciseBlock.exercise_id == exercise_id).limit(1)
    )
    used_in_result = await session.execute(
        select(TrainingResult.id).where(TrainingResult.exercise_id == exercise_id).limit(1)
    )
    if used_in_block.scalar_one_or_none() or used_in_result.scalar_one_or_none():
        raise HTTPException(
            status_code=409,
            detail="Exercise is used by training blocks or results and cannot be deleted",
        )

    await session.delete(exercise)
    await session.commit()


# --- Training Cycles API -----------------------------------------------------

@api_router.post("/cycles", tags=["cycles"], response_model=TrainingCycleResponse)
async def create_cycle(
    cycle_data: TrainingCycleCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingCycleResponse:
    """Create a cycle for the authenticated user."""
    cycle = TrainingCycle(
        user_id=user.id,
        name=cycle_data.name,
        pct_protocol=cycle_data.pct_protocol,
        pct_correction=cycle_data.pct_correction,
    )
    session.add(cycle)
    await session.commit()
    await session.refresh(cycle)
    return TrainingCycleResponse.model_validate(cycle)


@api_router.get("/cycles", tags=["cycles"], response_model=List[TrainingCycleResponse])
async def list_user_cycles(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[TrainingCycleResponse]:
    """List cycles that belong to the authenticated user."""
    result = await session.execute(
        select(TrainingCycle)
        .where(TrainingCycle.user_id == user.id)
        .order_by(TrainingCycle.created_at.desc())
    )
    return [TrainingCycleResponse.model_validate(c) for c in result.scalars().all()]


@api_router.get("/cycles/{cycle_id}", tags=["cycles"], response_model=TrainingCycleResponse)
async def get_cycle(
    cycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingCycleResponse:
    """Get one of the authenticated user's cycles."""
    cycle = await _owned_cycle(session, cycle_id, user)
    return TrainingCycleResponse.model_validate(cycle)


@api_router.get("/cycles/{cycle_id}/tree", tags=["cycles"], response_model=TrainingCycleTree)
async def get_cycle_tree(
    cycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingCycleTree:
    """Full cycle payload: microcycles -> days -> blocks and sessions -> results."""
    result = await session.execute(
        select(TrainingCycle)
        .where(TrainingCycle.id == cycle_id, TrainingCycle.user_id == user.id)
        .options(
            selectinload(TrainingCycle.microcycles)
            .selectinload(Microcycle.training_days)
            .selectinload(TrainingDay.exercise_blocks),
            selectinload(TrainingCycle.microcycles)
            .selectinload(Microcycle.training_days)
            .selectinload(TrainingDay.sessions)
            .selectinload(TrainingSession.results),
        )
    )
    cycle = result.scalar_one_or_none()
    if cycle is None:
        raise HTTPException(status_code=404, detail="Cycle not found or access denied")

    cycle.microcycles.sort(key=lambda m: m.number)
    for microcycle in cycle.microcycles:
        microcycle.training_days.sort(key=lambda d: d.id)
        for day in microcycle.training_days:
            day.exercise_blocks.sort(key=lambda b: b.id)
            day.sessions.sort(key=lambda s: s.id)
            for training_session in day.sessions:
                training_session.results.sort(key=lambda r: r.id)

    return TrainingCycleTree.model_validate(cycle)


@api_router.put("/cycles/{cycle_id}", tags=["cycles"], response_model=TrainingCycleResponse)
async def update_cycle(
    cycle_id: int,
    cycle_data: TrainingCycleUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingCycleResponse:
    """Update one of the authenticated user's cycles."""
    cycle = await _owned_cycle(session, cycle_id, user)

    if cycle_data.name is not None:
        cycle.name = cycle_data.name
    if cycle_data.pct_protocol is not None:
        cycle.pct_protocol = cycle_data.pct_protocol
    if cycle_data.pct_correction is not None:
        cycle.pct_correction = cycle_data.pct_correction

    await session.commit()
    await session.refresh(cycle)
    return TrainingCycleResponse.model_validate(cycle)


@api_router.delete("/cycles/{cycle_id}", tags=["cycles"], status_code=204)
async def delete_cycle(
    cycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    """Delete one of the authenticated user's cycles."""
    cycle = await _owned_cycle(session, cycle_id, user)
    await session.delete(cycle)
    await session.commit()


# --- Microcycles API ---------------------------------------------------------

@api_router.get(
    "/cycles/{cycle_id}/microcycles",
    tags=["microcycles"],
    response_model=List[MicrocycleResponse],
)
async def list_microcycles(
    cycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[MicrocycleResponse]:
    await _owned_cycle(session, cycle_id, user)
    result = await session.execute(
        select(Microcycle)
        .where(Microcycle.cycle_id == cycle_id)
        .order_by(Microcycle.number)
    )
    return [MicrocycleResponse.model_validate(m) for m in result.scalars().all()]


@api_router.post(
    "/cycles/{cycle_id}/microcycles",
    tags=["microcycles"],
    response_model=MicrocycleResponse,
)
async def create_microcycle(
    cycle_id: int,
    microcycle_data: MicrocycleCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> MicrocycleResponse:
    await _owned_cycle(session, cycle_id, user)

    duplicate = await session.execute(
        select(Microcycle.id).where(
            Microcycle.cycle_id == cycle_id,
            Microcycle.number == microcycle_data.number,
        )
    )
    if duplicate.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Microcycle number {microcycle_data.number} already exists in this cycle",
        )

    microcycle = Microcycle(cycle_id=cycle_id, number=microcycle_data.number)
    session.add(microcycle)
    await session.commit()
    await session.refresh(microcycle)
    return MicrocycleResponse.model_validate(microcycle)


@api_router.put("/microcycles/{microcycle_id}", tags=["microcycles"], response_model=MicrocycleResponse)
async def update_microcycle(
    microcycle_id: int,
    microcycle_data: MicrocycleUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> MicrocycleResponse:
    microcycle = await _owned_microcycle(session, microcycle_id, user)

    if microcycle_data.number is not None and microcycle_data.number != microcycle.number:
        duplicate = await session.execute(
            select(Microcycle.id).where(
                Microcycle.cycle_id == microcycle.cycle_id,
                Microcycle.number == microcycle_data.number,
            )
        )
        if duplicate.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="Microcycle number already exists in this cycle")
        microcycle.number = microcycle_data.number

    await session.commit()
    await session.refresh(microcycle)
    return MicrocycleResponse.model_validate(microcycle)


@api_router.delete("/microcycles/{microcycle_id}", tags=["microcycles"], status_code=204)
async def delete_microcycle(
    microcycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    microcycle = await _owned_microcycle(session, microcycle_id, user)
    await session.delete(microcycle)
    await session.commit()


# --- Training Days API -------------------------------------------------------

@api_router.get(
    "/microcycles/{microcycle_id}/days",
    tags=["days"],
    response_model=List[TrainingDayResponse],
)
async def list_training_days(
    microcycle_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[TrainingDayResponse]:
    await _owned_microcycle(session, microcycle_id, user)
    result = await session.execute(
        select(TrainingDay).where(TrainingDay.microcycle_id == microcycle_id).order_by(TrainingDay.id)
    )
    return [TrainingDayResponse.model_validate(d) for d in result.scalars().all()]


@api_router.post(
    "/microcycles/{microcycle_id}/days",
    tags=["days"],
    response_model=TrainingDayResponse,
)
async def create_training_day(
    microcycle_id: int,
    day_data: TrainingDayCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingDayResponse:
    await _owned_microcycle(session, microcycle_id, user)

    duplicate = await session.execute(
        select(TrainingDay.id).where(
            TrainingDay.microcycle_id == microcycle_id,
            TrainingDay.day_of_week == day_data.day_of_week,
        )
    )
    if duplicate.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Training day '{day_data.day_of_week}' already exists in this microcycle",
        )

    day = TrainingDay(
        microcycle_id=microcycle_id,
        day_of_week=day_data.day_of_week,
        is_hidden=day_data.is_hidden,
    )
    session.add(day)
    await session.commit()
    await session.refresh(day)
    return TrainingDayResponse.model_validate(day)


@api_router.put("/days/{day_id}", tags=["days"], response_model=TrainingDayResponse)
async def update_training_day(
    day_id: int,
    day_data: TrainingDayUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingDayResponse:
    day = await _owned_day(session, day_id, user)

    if day_data.day_of_week is not None and day_data.day_of_week != day.day_of_week:
        duplicate = await session.execute(
            select(TrainingDay.id).where(
                TrainingDay.microcycle_id == day.microcycle_id,
                TrainingDay.day_of_week == day_data.day_of_week,
            )
        )
        if duplicate.scalar_one_or_none() is not None:
            raise HTTPException(status_code=409, detail="Training day already exists in this microcycle")
        day.day_of_week = day_data.day_of_week
    if day_data.is_hidden is not None:
        day.is_hidden = day_data.is_hidden

    await session.commit()
    await session.refresh(day)
    return TrainingDayResponse.model_validate(day)


@api_router.delete("/days/{day_id}", tags=["days"], status_code=204)
async def delete_training_day(
    day_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    day = await _owned_day(session, day_id, user)
    await session.delete(day)
    await session.commit()


# --- Exercise Blocks API -----------------------------------------------------

@api_router.get(
    "/days/{day_id}/blocks",
    tags=["blocks"],
    response_model=List[ExerciseBlockResponse],
)
async def list_exercise_blocks(
    day_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[ExerciseBlockResponse]:
    await _owned_day(session, day_id, user)
    result = await session.execute(
        select(ExerciseBlock).where(ExerciseBlock.training_day_id == day_id).order_by(ExerciseBlock.id)
    )
    return [ExerciseBlockResponse.model_validate(b) for b in result.scalars().all()]


@api_router.post(
    "/days/{day_id}/blocks",
    tags=["blocks"],
    response_model=ExerciseBlockResponse,
)
async def create_exercise_block(
    day_id: int,
    block_data: ExerciseBlockCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> ExerciseBlockResponse:
    await _owned_day(session, day_id, user)
    await _ensure_exercise(session, block_data.exercise_id)

    block = ExerciseBlock(
        training_day_id=day_id,
        exercise_id=block_data.exercise_id,
        weight_kg=block_data.weight_kg,
        reps=block_data.reps,
        sets_count=block_data.sets_count,
        percent=block_data.percent,
    )
    session.add(block)
    await session.commit()
    await session.refresh(block)
    return ExerciseBlockResponse.model_validate(block)


@api_router.put("/blocks/{block_id}", tags=["blocks"], response_model=ExerciseBlockResponse)
async def update_exercise_block(
    block_id: int,
    block_data: ExerciseBlockUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> ExerciseBlockResponse:
    block = await _owned_block(session, block_id, user)

    if block_data.exercise_id is not None:
        await _ensure_exercise(session, block_data.exercise_id)
        block.exercise_id = block_data.exercise_id
    if block_data.weight_kg is not None:
        block.weight_kg = block_data.weight_kg
    if block_data.reps is not None:
        block.reps = block_data.reps
    if block_data.sets_count is not None:
        block.sets_count = block_data.sets_count
    if block_data.percent is not None:
        block.percent = block_data.percent

    await session.commit()
    await session.refresh(block)
    return ExerciseBlockResponse.model_validate(block)


@api_router.delete("/blocks/{block_id}", tags=["blocks"], status_code=204)
async def delete_exercise_block(
    block_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    block = await _owned_block(session, block_id, user)
    await session.delete(block)
    await session.commit()


# --- Training Sessions API ---------------------------------------------------

@api_router.get(
    "/days/{day_id}/sessions",
    tags=["sessions"],
    response_model=List[TrainingSessionResponse],
)
async def list_training_sessions(
    day_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[TrainingSessionResponse]:
    await _owned_day(session, day_id, user)
    result = await session.execute(
        select(TrainingSession).where(TrainingSession.training_day_id == day_id).order_by(TrainingSession.id)
    )
    return [TrainingSessionResponse.model_validate(s) for s in result.scalars().all()]


@api_router.post(
    "/days/{day_id}/sessions",
    tags=["sessions"],
    response_model=TrainingSessionResponse,
)
async def create_training_session(
    day_id: int,
    session_data: TrainingSessionCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingSessionResponse:
    await _owned_day(session, day_id, user)

    training_session = TrainingSession(
        training_day_id=day_id,
        is_completed=session_data.is_completed,
    )
    session.add(training_session)
    await session.commit()
    await session.refresh(training_session)
    return TrainingSessionResponse.model_validate(training_session)


@api_router.put("/sessions/{session_id}", tags=["sessions"], response_model=TrainingSessionResponse)
async def update_training_session(
    session_id: int,
    session_data: TrainingSessionUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingSessionResponse:
    training_session = await _owned_session(session, session_id, user)

    if session_data.is_completed is not None:
        training_session.is_completed = session_data.is_completed

    await session.commit()
    await session.refresh(training_session)
    return TrainingSessionResponse.model_validate(training_session)


@api_router.delete("/sessions/{session_id}", tags=["sessions"], status_code=204)
async def delete_training_session(
    session_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    training_session = await _owned_session(session, session_id, user)
    await session.delete(training_session)
    await session.commit()


# --- Training Results API ----------------------------------------------------

@api_router.get(
    "/sessions/{session_id}/results",
    tags=["results"],
    response_model=List[TrainingResultResponse],
)
async def list_training_results(
    session_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> List[TrainingResultResponse]:
    await _owned_session(session, session_id, user)
    result = await session.execute(
        select(TrainingResult).where(TrainingResult.session_id == session_id).order_by(TrainingResult.id)
    )
    return [TrainingResultResponse.model_validate(r) for r in result.scalars().all()]


@api_router.post(
    "/sessions/{session_id}/results",
    tags=["results"],
    response_model=TrainingResultResponse,
)
async def create_training_result(
    session_id: int,
    result_data: TrainingResultCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingResultResponse:
    await _owned_session(session, session_id, user)
    await _ensure_exercise(session, result_data.exercise_id)

    training_result = TrainingResult(
        session_id=session_id,
        exercise_id=result_data.exercise_id,
        weight_kg=result_data.weight_kg,
        reps=result_data.reps,
        sets_count=result_data.sets_count,
    )
    session.add(training_result)
    await session.commit()
    await session.refresh(training_result)
    return TrainingResultResponse.model_validate(training_result)


@api_router.put("/results/{result_id}", tags=["results"], response_model=TrainingResultResponse)
async def update_training_result(
    result_id: int,
    result_data: TrainingResultUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> TrainingResultResponse:
    training_result = await _owned_result(session, result_id, user)

    if result_data.exercise_id is not None:
        await _ensure_exercise(session, result_data.exercise_id)
        training_result.exercise_id = result_data.exercise_id
    if result_data.weight_kg is not None:
        training_result.weight_kg = result_data.weight_kg
    if result_data.reps is not None:
        training_result.reps = result_data.reps
    if result_data.sets_count is not None:
        training_result.sets_count = result_data.sets_count

    await session.commit()
    await session.refresh(training_result)
    return TrainingResultResponse.model_validate(training_result)


@api_router.delete("/results/{result_id}", tags=["results"], status_code=204)
async def delete_training_result(
    result_id: int,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_required_telegram_user),
) -> None:
    training_result = await _owned_result(session, result_id, user)
    await session.delete(training_result)
    await session.commit()
