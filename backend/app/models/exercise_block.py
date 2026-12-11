"""ExerciseBlock model — an exercise performed within a training day."""

from sqlalchemy import Integer, ForeignKey, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class ExerciseBlock(Base, TimestampMixin):
    __tablename__ = "exercise_blocks"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    training_day_id: Mapped[int] = mapped_column(
        ForeignKey("training_days.id"), nullable=False
    )
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"), nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    reps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sets_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    percent: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)

    training_day: Mapped["TrainingDay"] = relationship("TrainingDay", back_populates="exercise_blocks")
