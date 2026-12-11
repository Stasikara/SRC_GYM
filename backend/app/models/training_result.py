"""TrainingResult model — per-exercise result within a training session."""

from sqlalchemy import ForeignKey, Numeric, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class TrainingResult(Base, TimestampMixin):
    __tablename__ = "training_results"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("training_sessions.id"), nullable=False
    )
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercises.id"), nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    reps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sets_count: Mapped[int | None] = mapped_column(Integer, nullable=True)

    session: Mapped["TrainingSession"] = relationship("TrainingSession", back_populates="results")
