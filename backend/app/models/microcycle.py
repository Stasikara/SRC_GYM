"""Microcycle model — one microcycle within a training cycle (1..12)."""

from sqlalchemy import Integer, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class Microcycle(Base, TimestampMixin):
    __tablename__ = "microcycles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    cycle_id: Mapped[int] = mapped_column(
        ForeignKey("training_cycles.id"), nullable=False
    )
    number: Mapped[int] = mapped_column(Integer, nullable=False)  # 1..12

    cycle: Mapped["TrainingCycle"] = relationship("TrainingCycle", back_populates="microcycles")
    training_days: Mapped[list["TrainingDay"]] = relationship(
        "TrainingDay", back_populates="microcycle", cascade="all, delete-orphan"
    )
