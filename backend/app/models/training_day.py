"""TrainingDay model — one training day within a microcycle (e.g. Пн, Ср, Пт)."""

from sqlalchemy import String, ForeignKey, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class TrainingDay(Base, TimestampMixin):
    __tablename__ = "training_days"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    microcycle_id: Mapped[int] = mapped_column(
        ForeignKey("microcycles.id"), nullable=False
    )
    day_of_week: Mapped[str] = mapped_column(String(16), nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    microcycle: Mapped["Microcycle"] = relationship("Microcycle", back_populates="training_days")
    exercise_blocks: Mapped[list["ExerciseBlock"]] = relationship(
        "ExerciseBlock", back_populates="training_day", cascade="all, delete-orphan"
    )
    sessions: Mapped[list["TrainingSession"]] = relationship(
        "TrainingSession", back_populates="training_day", cascade="all, delete-orphan"
    )
