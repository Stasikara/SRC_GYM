"""TrainingCycle model — a 12-microcycle training cycle."""

from sqlalchemy import String, Numeric, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import TimestampMixin


class TrainingCycle(Base, TimestampMixin):
    __tablename__ = "training_cycles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    pct_protocol: Mapped[str] = mapped_column(
        String(32), default="none", nullable=False
    )
    pct_correction: Mapped[float | None] = mapped_column(
        Numeric(4, 2), nullable=True
    )

    user: Mapped["User"] = relationship("User", back_populates="cycles")
    microcycles: Mapped[list["Microcycle"]] = relationship(
        "Microcycle", back_populates="cycle", cascade="all, delete-orphan"
    )
