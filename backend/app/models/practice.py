"""Modules 6-7: mock contests, hints, AI interviewer, AI request log, company prep."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Created, Timestamps, UUIDPk, str_enum
from app.models.enums import AiRequestKind, ContestStatus


# ---------- Module 6 ----------
class MockContest(UUIDPk, Created, Base):
    __tablename__ = "mock_contests"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="SET NULL"))
    company_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("companies.id", ondelete="SET NULL"))
    duration_minutes: Mapped[int] = mapped_column(Integer, default=60)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[ContestStatus] = mapped_column(str_enum(ContestStatus, "contest_status"), default=ContestStatus.active)
    report: Mapped[dict[str, Any] | None] = mapped_column(JSON)


class MockContestProblem(Base):
    __tablename__ = "mock_contest_problems"

    contest_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("mock_contests.id", ondelete="CASCADE"), primary_key=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)
    solved: Mapped[bool] = mapped_column(Boolean, default=False)
    solved_at_seconds: Mapped[int | None] = mapped_column(Integer)
    attempts: Mapped[int] = mapped_column(Integer, default=0)


class HintRequest(UUIDPk, Created, Base):
    """Levelled hints (1 nudge, 2 pattern, 3 approach); count feeds revision priority."""

    __tablename__ = "hint_requests"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    level: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)


class InterviewSession(UUIDPk, Created, Base):
    __tablename__ = "interview_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="SET NULL"))
    status: Mapped[ContestStatus] = mapped_column(str_enum(ContestStatus, "contest_status"), default=ContestStatus.active)
    transcript: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # [{role, text, at}]
    scorecard: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AiRequest(UUIDPk, Created, Base):
    """Log of every AI call (explain checker, TLE predictor, edge cases...). Also used for rate limiting."""

    __tablename__ = "ai_requests"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[AiRequestKind] = mapped_column(str_enum(AiRequestKind, "ai_request_kind"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="SET NULL"))
    input: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    output: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    provider: Mapped[str | None] = mapped_column(String(32))
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(512))


# ---------- Module 7 ----------
class InterviewPlan(UUIDPk, Timestamps, Base):
    """'Interview in 10 days' countdown plan."""

    __tablename__ = "interview_plans"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    company_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("companies.id", ondelete="SET NULL"))
    interview_date: Mapped[date] = mapped_column(Date)
    plan: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # [{day, date, problem_ids, topics, done}]
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class CompanyOaNote(UUIDPk, Timestamps, Base):
    """OA pattern notes; user_id NULL = shared/global note."""

    __tablename__ = "company_oa_notes"

    company_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("companies.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(128))
    content: Mapped[str] = mapped_column(Text)
