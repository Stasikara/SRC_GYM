"""TrainingSession model — a completed workout session."""

from sqlalchemy import ForeignKey, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class TrainingSession(Base, TimestampMixin):
    __tablename__ = "training_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    training_day_id: Mapped[int] = mapped_column(
        ForeignKey("training_days.id"), nullable=False
    )
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    training_day: Mapped["TrainingDay"] = relationship("TrainingDay", back_populates="sessions")
    results: Mapped[list["TrainingResult"]] = relationship(
        "TrainingResult", back_populates="session", cascade="all, delete-orphan"
    )
