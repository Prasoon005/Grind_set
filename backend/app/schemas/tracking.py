import uuid
from datetime import date, datetime

from pydantic import BaseModel, Field

from app.models.enums import Difficulty, Platform, ProblemStatus


class TrackUpdate(BaseModel):
    status: ProblemStatus | None = None
    confidence: int | None = Field(default=None, ge=1, le=5)
    add_seconds: int | None = Field(default=None, ge=-86_400, le=86_400)
    own_answer: str | None = Field(default=None, max_length=50_000)


class TrackState(BaseModel):
    problem_id: uuid.UUID
    status: ProblemStatus
    confidence: int | None
    attempts: int
    total_time_seconds: int
    first_solved_at: datetime | None
    last_solved_at: datetime | None
    next_review_at: datetime | None
    own_answer: str | None
    synced_from: str | None


class StreakOut(BaseModel):
    current: int
    longest: int
    freezes: int


class TrackResult(BaseModel):
    """Returned after a change, so the UI can celebrate (new solve, goal reached, streak)."""

    state: TrackState
    today_solved: int
    daily_goal: int
    streak: StreakOut


class TimerOut(BaseModel):
    problem_id: uuid.UUID
    problem_title: str
    started_at: datetime
    elapsed_seconds: int


class TimerStop(BaseModel):
    outcome: ProblemStatus | None = None


class TodayOut(BaseModel):
    day: date
    solved: int
    revised: int
    minutes: int


class RecentSolve(BaseModel):
    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    solved_at: datetime | None
    confidence: int | None


class SummaryOut(BaseModel):
    today: TodayOut
    daily_goal: int
    streak: StreakOut
    counts: dict[str, int]
    solved_by_difficulty: dict[str, int]
    total_minutes: int
    due_for_revision: int
    recent: list[RecentSolve]


class HeatDay(BaseModel):
    day: date
    solved: int
    revised: int
    minutes: int


class AccountIn(BaseModel):
    platform: Platform
    handle: str = Field(min_length=2, max_length=200, description="Username or profile link")


class AccountOut(BaseModel):
    platform: Platform
    handle: str
    last_synced_at: datetime | None
    sync_status: str | None
    sync_error: str | None


class SyncResult(BaseModel):
    platform: Platform
    found: int
    new: int
    not_in_bank: int
    error: str | None
