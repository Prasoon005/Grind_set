"""Modules 3-5: code editor, AI notes, revision engine."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, Created, Timestamps, UUIDPk, str_enum
from app.models.enums import Language, MistakeCategory, NoteSource, RevisionMode, RevisionResult


# ---------- Module 3: code editor ----------
class CodeSubmission(UUIDPk, Created, Base):
    """A Judge0 run (custom input) or an accepted solution logged by the extension."""

    __tablename__ = "code_submissions"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="SET NULL"), index=True)
    language: Mapped[Language] = mapped_column(str_enum(Language, "language"))
    code: Mapped[str] = mapped_column(Text)
    stdin: Mapped[str | None] = mapped_column(Text)
    stdout: Mapped[str | None] = mapped_column(Text)
    stderr: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str | None] = mapped_column(String(64))  # Judge0 status description
    time_ms: Mapped[int | None] = mapped_column(Integer)
    memory_kb: Mapped[int | None] = mapped_column(Integer)
    is_accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(32), default="editor")  # editor / extension


class CodeTemplate(UUIDPk, Timestamps, Base):
    """Personal template vault: DSU, segment tree, Dijkstra... insertable by shortcut."""

    __tablename__ = "code_templates"
    __table_args__ = (UniqueConstraint("user_id", "shortcut", "language"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(96))
    shortcut: Mapped[str] = mapped_column(String(32))
    language: Mapped[Language] = mapped_column(str_enum(Language, "language"))
    code: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)


class SolveSnapshot(UUIDPk, Created, Base):
    """Periodic editor snapshots for solve replay."""

    __tablename__ = "solve_snapshots"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("solve_sessions.id", ondelete="CASCADE"), index=True)
    language: Mapped[Language] = mapped_column(str_enum(Language, "language"))
    code: Mapped[str] = mapped_column(Text)
    offset_ms: Mapped[int] = mapped_column(Integer, default=0)


class FocusSession(UUIDPk, Created, Base):
    """Zen editor + Pomodoro."""

    __tablename__ = "focus_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    planned_minutes: Mapped[int] = mapped_column(Integer, default=25)
    completed_pomodoros: Mapped[int] = mapped_column(Integer, default=0)


# ---------- Module 4: AI notes ----------
class Note(UUIDPk, Timestamps, Base):
    """Rough Hinglish note + AI-structured version (toggle between both)."""

    __tablename__ = "notes"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="SET NULL"), index=True)
    raw_text: Mapped[str] = mapped_column(Text)
    source: Mapped[NoteSource] = mapped_column(str_enum(NoteSource, "note_source"), default=NoteSource.text)
    # {pehle_kya_socho, pattern, approach:{brute,better,optimal}, galti_mat_karna:[...], complexity, similar:[...]}
    structured: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    code_snippet: Mapped[str | None] = mapped_column(Text)
    code_language: Mapped[Language | None] = mapped_column(str_enum(Language, "language"))


class CheatSheet(UUIDPk, Timestamps, Base):
    """AI-combined revision page for one topic."""

    __tablename__ = "cheat_sheets"
    __table_args__ = (UniqueConstraint("user_id", "topic_id"),)

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("topics.id", ondelete="CASCADE"))
    content_md: Mapped[str] = mapped_column(Text)
    note_count: Mapped[int] = mapped_column(Integer, default=0)


class Mistake(UUIDPk, Created, Base):
    """Mistake journal entry: from a note's 'galti mat karna' or auto-classified from a failed attempt."""

    __tablename__ = "mistakes"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    note_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("notes.id", ondelete="CASCADE"))
    submission_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("code_submissions.id", ondelete="SET NULL"))
    category: Mapped[MistakeCategory] = mapped_column(str_enum(MistakeCategory, "mistake_category"), default=MistakeCategory.other)
    description: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(16), default="note")  # note / auto / manual


# ---------- Module 5: revision engine ----------
class RevisionLog(UUIDPk, Created, Base):
    """Every revision attempt in every mode (Revise 2, spaced, Bug Hunt, Pattern Flash...)."""

    __tablename__ = "revision_logs"

    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("problems.id", ondelete="CASCADE"), index=True)
    mode: Mapped[RevisionMode] = mapped_column(str_enum(RevisionMode, "revision_mode"))
    result: Mapped[RevisionResult] = mapped_column(str_enum(RevisionResult, "revision_result"))
    score: Mapped[int | None] = mapped_column(Integer)
    time_taken_seconds: Mapped[int | None] = mapped_column(Integer)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
