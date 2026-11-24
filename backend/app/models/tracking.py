"""Module 2: per-user progress on problems, solve sessions, daily activity (heatmap/streaks)."""

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, Created, Timestamps, UUIDPk, str_enum
from app.models.enums import ProblemStatus
from app.models.problem import Problem


class UserProblem(UUIDPk, Timestamps, Base):
    """A user's state on one problem, including spaced-repetition scheduling (Module 5)."""

    __tablename__ = "user_problems"
    __table_args__ = (UniqueConstraint("user_id", "problem_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)

    status: Mapped[ProblemStatus] = mapped_column(str_enum(ProblemStatus, "problem_status"), default=ProblemStatus.todo)
    confidence: Mapped[int | None] = mapped_column(Integer)  # 1..5
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    total_time_seconds: Mapped[int] = mapped_column(Integer, default=0)
    hints_used: Mapped[int] = mapped_column(Integer, default=0)
    solution_seen: Mapped[bool] = mapped_column(Boolean, default=False)
    own_answer: Mapped[str | None] = mapped_column(Text)
    first_solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    synced_from: Mapped[str | None] = mapped_column(String(32))  # leetcode / codeforces / extension

    # Spaced repetition: intervals 1, 3, 7, 21 days; failure resets.
    srs_stage: Mapped[int] = mapped_column(Integer, default=0)
    next_review_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    lapse_count: Mapped[int] = mapped_column(Integer, default=0)

    problem: Mapped[Problem] = relationship()


class SolveSession(UUIDPk, Created, Base):
    """One start/stop timer run on a problem."""

    __tablename__ = "solve_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    outcome: Mapped[ProblemStatus | None] = mapped_column(str_enum(ProblemStatus, "problem_status"))


class ActivityDay(Base):
    """One row per user per active day: feeds the heatmap, streaks and daily goal."""

    __tablename__ = "activity_days"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    solved_count: Mapped[int] = mapped_column(Integer, default=0)
    revised_count: Mapped[int] = mapped_column(Integer, default=0)
    minutes: Mapped[int] = mapped_column(Integer, default=0)
    xp_earned: Mapped[int] = mapped_column(Integer, default=0)
    freeze_used: Mapped[bool] = mapped_column(Boolean, default=False)
