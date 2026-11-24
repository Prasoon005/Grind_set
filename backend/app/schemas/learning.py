"""Schemas for Module 3 (editor) and Module 4 (notes)."""

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import Language, MistakeCategory, NoteSource

MAX_CODE = 100_000


# ---------------- Module 3 ----------------
class LanguageOut(BaseModel):
    language: Language
    name: str


class RunRequest(BaseModel):
    language: Language
    code: str = Field(min_length=1, max_length=MAX_CODE)
    stdin: str | None = Field(default=None, max_length=50_000)
    expected: str | None = Field(default=None, max_length=50_000)
    problem_id: uuid.UUID | None = None


class MistakeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    problem_id: uuid.UUID | None
    problem_title: str | None = None
    category: MistakeCategory
    description: str
    source: str
    created_at: datetime


class RunResult(BaseModel):
    submission_id: uuid.UUID
    status: str
    status_id: int
    accepted: bool
    matched_expected: bool | None
    stdout: str | None
    stderr: str | None
    compile_output: str | None
    time_ms: int | None
    memory_kb: int | None
    language_name: str
    mistake: MistakeOut | None = None


class SubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    language: Language
    status: str | None
    is_accepted: bool
    time_ms: int | None
    created_at: datetime


class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=96)
    shortcut: str = Field(min_length=1, max_length=32, pattern=r"^[A-Za-z][A-Za-z0-9_]*$")
    language: Language
    code: str = Field(min_length=1, max_length=MAX_CODE)
    description: str | None = Field(default=None, max_length=500)


class TemplateOut(TemplateIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class SnapshotItem(BaseModel):
    code: str = Field(max_length=MAX_CODE)
    offset_ms: int = Field(ge=0)


class SnapshotBatch(BaseModel):
    problem_id: uuid.UUID
    language: Language
    items: list[SnapshotItem] = Field(min_length=1, max_length=60)


class SnapshotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    language: Language
    code: str
    offset_ms: int
    created_at: datetime


class FocusStart(BaseModel):
    planned_minutes: int = Field(default=25, ge=5, le=180)


class FocusStop(BaseModel):
    completed_pomodoros: int = Field(default=0, ge=0, le=50)


class FocusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    started_at: datetime
    ended_at: datetime | None
    planned_minutes: int
    completed_pomodoros: int


# ---------------- Module 4 ----------------
class Approach(BaseModel):
    brute: str = ""
    better: str = ""
    optimal: str = ""


class Structured(BaseModel):
    pehle_kya_socho: str = ""
    pattern: str = ""
    approach: Approach = Approach()
    galti_mat_karna: list[str] = []
    complexity: str = ""
    similar: list[str] = []


class NoteIn(BaseModel):
    raw_text: str = Field(min_length=1, max_length=20_000)
    problem_id: uuid.UUID | None = None
    topic_slug: str | None = None
    source: NoteSource = NoteSource.text
    code_snippet: str | None = Field(default=None, max_length=MAX_CODE)
    code_language: Language | None = None
    convert: bool = True


class NoteUpdate(BaseModel):
    raw_text: str | None = Field(default=None, min_length=1, max_length=20_000)
    code_snippet: str | None = Field(default=None, max_length=MAX_CODE)
    code_language: Language | None = None
    structured: Structured | None = None


class NoteOut(BaseModel):
    id: uuid.UUID
    problem_id: uuid.UUID | None
    problem_title: str | None
    topic_slug: str | None
    raw_text: str
    source: NoteSource
    structured: dict[str, Any] | None
    engine: str | None
    code_snippet: str | None
    code_language: Language | None
    created_at: datetime
    updated_at: datetime


class MistakeIn(BaseModel):
    description: str = Field(min_length=2, max_length=2000)
    category: MistakeCategory | None = None
    problem_id: uuid.UUID | None = None


class MistakeStats(BaseModel):
    total: int
    by_category: dict[str, int]
    by_source: dict[str, int]
    top_problems: list[dict[str, Any]]


class CheatSheetOut(BaseModel):
    topic_slug: str
    topic_name: str
    content_md: str
    note_count: int
    engine: str | None = None
    updated_at: datetime


class AiStatus(BaseModel):
    enabled: bool
    engine: str
    daily_limit: int
    used_today: int
