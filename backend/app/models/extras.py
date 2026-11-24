"""Module 9: contest calendar, upsolve list, video links. (SQL/GATE problems live in `problems` via `domain`.)"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Created, UUIDPk, str_enum
from app.models.enums import Platform


class Contest(UUIDPk, Created, Base):
    __tablename__ = "contests"
    __table_args__ = (UniqueConstraint("platform", "external_id"),)

    platform: Mapped[Platform] = mapped_column(str_enum(Platform, "platform"))
    external_id: Mapped[str] = mapped_column(String(64))
    name: Mapped[str] = mapped_column(String(256))
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    duration_seconds: Mapped[int] = mapped_column(Integer)
    url: Mapped[str | None] = mapped_column(String(512))


class ContestReminder(UUIDPk, Created, Base):
    __tablename__ = "contest_reminders"
    __table_args__ = (UniqueConstraint("user_id", "contest_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    contest_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("contests.id", ondelete="CASCADE"))
    remind_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UpsolveItem(UUIDPk, Created, Base):
    __tablename__ = "upsolve_items"
    __table_args__ = (UniqueConstraint("user_id", "problem_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    contest_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("contests.id", ondelete="SET NULL"))
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"))
    done: Mapped[bool] = mapped_column(Boolean, default=False)


class VideoLink(UUIDPk, Created, Base):
    """Video per problem/topic with timestamps; user_id NULL = curated/global."""

    __tablename__ = "video_links"

    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"), index=True)
    url: Mapped[str] = mapped_column(String(512))
    title: Mapped[str] = mapped_column(String(256))
    timestamps: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # [{t: seconds, label}]
    notes: Mapped[str | None] = mapped_column(Text)
