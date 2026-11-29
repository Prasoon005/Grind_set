"""Schemas for Module 5 (revision engine)."""

import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field

from app.models.enums import Difficulty, Language, Platform, RevisionMode, RevisionResult


class RevLink(BaseModel):
    platform: Platform
    url: str


class RevProblem(BaseModel):
    """Deliberately has no topics: they would give the pattern away before recall."""

    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    links: list[RevLink]


class QueueRequest(BaseModel):
    mode: RevisionMode
    topic: str | None = None
    problem_id: uuid.UUID | None = None
    count: int | None = Field(default=None, ge=1, le=20)


class QueueItemOut(BaseModel):
    problem: RevProblem
    reasons: list[str]
    confidence: int | None
    last_solved_at: datetime | None
    review_count: int
    srs_stage: int


class TopicName(BaseModel):
    slug: str
    name: str


class SavedCodeOut(BaseModel):
    code: str
    language: Language
    source: str


class RevealNote(BaseModel):
    id: uuid.UUID
    raw_text: str
    structured: dict | None


class RevealOut(BaseModel):
    notes: list[RevealNote]
    own_answer: str | None
    code: SavedCodeOut | None
    mistakes: list[str]
    topics: list[TopicName]


class ReviewIn(BaseModel):
    problem_id: uuid.UUID
    mode: RevisionMode
    result: RevisionResult
    time_taken_seconds: int | None = Field(default=None, ge=0, le=86_400)


class ReviewOut(BaseModel):
    srs_stage: int
    next_review_at: datetime | None
    mastered: bool
    revised_today: int
    streak: int


class UpcomingDay(BaseModel):
    day: date
    count: int


class RecentReview(BaseModel):
    problem_id: uuid.UUID
    title: str
    mode: RevisionMode
    result: RevisionResult
    at: datetime


class OverviewOut(BaseModel):
    pool: int
    due: int
    mastered: int
    revised_today: int
    retention_30d: int | None
    reviews_30d: int
    upcoming: list[UpcomingDay]
    streak: int
    recent: list[RecentReview]


class CodeProblem(BaseModel):
    problem: RevProblem
    language: Language
    lines: int
    source: str


class BlanksOut(BaseModel):
    problem: RevProblem
    language: Language
    source: str
    lines: list[str | None]  # None = blanked
    blanks: list[int]  # 1-based line numbers


class BlanksCheckIn(BaseModel):
    answers: dict[int, str] = Field(min_length=1, max_length=10)


class BlankResult(BaseModel):
    line: int
    expected: str
    correct: bool


class BlanksCheckOut(BaseModel):
    results: list[BlankResult]
    suggested: RevisionResult


class BugHuntStart(BaseModel):
    problem_id: uuid.UUID


class BugHuntOut(BaseModel):
    challenge_id: uuid.UUID
    problem: RevProblem
    language: Language
    code: str
    bug_count: int
    engine: str


class BugHuntCheckIn(BaseModel):
    lines: list[int] = Field(max_length=5)
    time_taken_seconds: int | None = Field(default=None, ge=0, le=86_400)


class BugResult(BaseModel):
    line: int
    original: str
    explanation: str
    found: bool


class BugHuntCheckOut(BaseModel):
    found: int
    total: int
    result: RevisionResult
    bugs: list[BugResult]


class FlashCard(BaseModel):
    problem: RevProblem
    options: list[TopicName]


class FlashAnswerIn(BaseModel):
    problem_id: uuid.UUID
    choice: str | None = None  # None = ran out of time
    time_taken_seconds: int | None = Field(default=None, ge=0, le=3600)


class FlashAnswerOut(BaseModel):
    correct: bool
    patterns: list[TopicName]
