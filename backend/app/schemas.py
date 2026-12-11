"""Pydantic schemas for SRC_GYM API."""

from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime


# User schemas
class UserCreate(BaseModel):
    telegram_id: int = Field(..., description="Telegram user ID")
    username: Optional[str] = Field(None, max_length=64, description="Telegram username")
    first_name: Optional[str] = Field(None, max_length=64, description="First name")
    last_name: Optional[str] = Field(None, max_length=64, description="Last name")
    body_weight_kg: Optional[float] = Field(None, description="Body weight in kg")


class UserUpdate(BaseModel):
    username: Optional[str] = Field(None, max_length=64)
    first_name: Optional[str] = Field(None, max_length=64)
    last_name: Optional[str] = Field(None, max_length=64)
    body_weight_kg: Optional[float] = Field(None)


class UserResponse(BaseModel):
    id: int
    telegram_id: int
    username: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    body_weight_kg: Optional[float] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Exercise schemas
class ExerciseCreate(BaseModel):
    name: str = Field(..., max_length=128, description="Exercise name")
    is_multi_joint: bool = Field(default=False, description="Whether exercise is multi-joint")


class ExerciseUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=128)
    is_multi_joint: Optional[bool] = Field(None)


class ExerciseResponse(BaseModel):
    id: int
    name: str
    is_multi_joint: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Training Cycle schemas
class TrainingCycleCreate(BaseModel):
    name: str = Field(..., max_length=128, description="Cycle name")
    pct_protocol: str = Field(default="none", max_length=32, description="Protocol percentage")
    pct_correction: Optional[float] = Field(None, ge=0, le=100, description="Correction percentage")


class TrainingCycleUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=128)
    pct_protocol: Optional[str] = Field(None, max_length=32)
    pct_correction: Optional[float] = Field(None, ge=0, le=100)


class TrainingCycleResponse(BaseModel):
    id: int
    user_id: int
    name: str
    pct_protocol: str
    pct_correction: Optional[float]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Microcycle schemas
class MicrocycleCreate(BaseModel):
    number: int = Field(..., ge=1, le=12, description="Microcycle number within the cycle (1..12)")


class MicrocycleUpdate(BaseModel):
    number: Optional[int] = Field(None, ge=1, le=12)


class MicrocycleResponse(BaseModel):
    id: int
    cycle_id: int
    number: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Training Day schemas
class TrainingDayCreate(BaseModel):
    day_of_week: str = Field(..., max_length=16, description="Day of week, e.g. Пн")
    is_hidden: bool = False


class TrainingDayUpdate(BaseModel):
    day_of_week: Optional[str] = Field(None, max_length=16)
    is_hidden: Optional[bool] = None


class TrainingDayResponse(BaseModel):
    id: int
    microcycle_id: int
    day_of_week: str
    is_hidden: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Exercise Block schemas
class ExerciseBlockCreate(BaseModel):
    exercise_id: int
    weight_kg: Optional[float] = Field(None, ge=0)
    reps: Optional[int] = Field(None, ge=0)
    sets_count: Optional[int] = Field(None, ge=0)
    percent: Optional[float] = Field(None, ge=0, le=200)


class ExerciseBlockUpdate(BaseModel):
    exercise_id: Optional[int] = None
    weight_kg: Optional[float] = Field(None, ge=0)
    reps: Optional[int] = Field(None, ge=0)
    sets_count: Optional[int] = Field(None, ge=0)
    percent: Optional[float] = Field(None, ge=0, le=200)


class ExerciseBlockResponse(BaseModel):
    id: int
    training_day_id: int
    exercise_id: int
    weight_kg: Optional[float]
    reps: Optional[int]
    sets_count: Optional[int]
    percent: Optional[float]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Training Session schemas
class TrainingSessionCreate(BaseModel):
    is_completed: bool = False


class TrainingSessionUpdate(BaseModel):
    is_completed: Optional[bool] = None


class TrainingSessionResponse(BaseModel):
    id: int
    training_day_id: int
    is_completed: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Training Result schemas
class TrainingResultCreate(BaseModel):
    exercise_id: int
    weight_kg: Optional[float] = Field(None, ge=0)
    reps: Optional[int] = Field(None, ge=0)
    sets_count: Optional[int] = Field(None, ge=0)


class TrainingResultUpdate(BaseModel):
    exercise_id: Optional[int] = None
    weight_kg: Optional[float] = Field(None, ge=0)
    reps: Optional[int] = Field(None, ge=0)
    sets_count: Optional[int] = Field(None, ge=0)


class TrainingResultResponse(BaseModel):
    id: int
    session_id: int
    exercise_id: int
    weight_kg: Optional[float]
    reps: Optional[int]
    sets_count: Optional[int]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Nested payloads (read-only views)
class TrainingResultNested(TrainingResultResponse):
    pass


class TrainingSessionNested(TrainingSessionResponse):
    results: List[TrainingResultNested] = []


class ExerciseBlockNested(ExerciseBlockResponse):
    pass


class TrainingDayNested(TrainingDayResponse):
    exercise_blocks: List[ExerciseBlockNested] = []
    sessions: List[TrainingSessionNested] = []


class MicrocycleNested(MicrocycleResponse):
    training_days: List[TrainingDayNested] = []


class TrainingCycleTree(TrainingCycleResponse):
    microcycles: List[MicrocycleNested] = []
