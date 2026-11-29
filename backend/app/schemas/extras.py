"""Schemas for Module 9 (analytics and extras)."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models.enums import Difficulty, Platform, ProblemStatus


# ---------------- analytics ----------------
class TopicStat(BaseModel):
    slug: str
    name: str
    solved: int
    strength: int
    avg_minutes: float | None
    timed: int


class WeekStat(BaseModel):
    week: date
    solved: int


class PlatformStat(BaseModel):
    platform: str
    solved: int


class Suggestion(BaseModel):
    slug: str
    name: str
    text: str
    reason: str


class AnalyticsOut(BaseModel):
    total_solved: int
    topics: list[TopicStat]
    radar: list[TopicStat]
    difficulty: dict[str, int]
    platforms: list[PlatformStat]
    weekly: list[WeekStat]
    suggestions: list[Suggestion]


# ---------------- contests ----------------
class ContestEvent(BaseModel):
    id: uuid.UUID
    platform: Platform
    name: str
    start_time: datetime
    duration_seconds: int
    url: str | None
    running: bool
    remind_minutes: int | None


class CalendarOut(BaseModel):
    upcoming: list[ContestEvent]
    past: list[ContestEvent]
    unavailable: list[str]


class ReminderIn(BaseModel):
    minutes_before: Literal[15, 60, 1440] = 60


class UpsolveOut(BaseModel):
    id: uuid.UUID
    problem_id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    contest: str | None
    done: bool


class UpsolveIn(BaseModel):
    problem_id: uuid.UUID


class UpsolveDone(BaseModel):
    done: bool


class UpsolveImport(BaseModel):
    added: int
    solved_in_contest: int
    total: int


# ---------------- videos ----------------
class Timestamp(BaseModel):
    t: int = Field(ge=0, le=86_400)
    label: str = Field(max_length=200)


class VideoIn(BaseModel):
    problem_id: uuid.UUID | None = None
    topic_slug: str | None = None
    url: str = Field(max_length=512)
    title: str = Field(min_length=1, max_length=256)
    timestamps: list[Timestamp] = Field(default_factory=list, max_length=60)
    notes: str | None = Field(default=None, max_length=10_000)

    @field_validator("url")
    @classmethod
    def http_only(cls, v: str) -> str:
        v = v.strip()
        if not v.lower().startswith(("https://", "http://")) or " " in v:
            raise ValueError("Paste a full link starting with https://")
        return v


class VideoOut(BaseModel):
    id: uuid.UUID
    problem_id: uuid.UUID | None
    url: str
    title: str
    timestamps: list[Timestamp]
    notes: str | None


# ---------------- GATE ----------------
GateTopic = Literal[
    "Programming in C", "Recursion", "Arrays", "Stacks & Queues", "Linked Lists", "Trees & BST", "Binary Heaps", "Graphs",
    "Searching & Sorting", "Hashing", "Asymptotic Complexity", "Greedy", "Dynamic Programming", "Divide & Conquer",
    "Graph Traversals", "Spanning Trees", "Shortest Paths",
]


class GateIn(BaseModel):
    year: int = Field(ge=1991, le=2100)
    paper: str = Field(default="CS", min_length=1, max_length=16)
    number: int = Field(ge=1, le=200)
    topic: GateTopic
    marks: Literal[1, 2] = 1
    note: str | None = Field(default=None, max_length=10_000)


class GateOut(BaseModel):
    id: uuid.UUID
    year: int
    paper: str
    number: int
    topic: str
    marks: int
    note: str | None
    status: ProblemStatus
