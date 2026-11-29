"""Schemas for Module 6 (practice and interview)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models.enums import ContestStatus, Difficulty, Language, Platform
from app.schemas.learning import MAX_CODE


class PracticeProblem(BaseModel):
    """No topics: they would give the pattern away."""

    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    links: list[dict[Literal["platform", "url"], str | Platform]]


# ---------------- mock contest ----------------
class ContestIn(BaseModel):
    duration_minutes: Literal[45, 60, 90] = 60
    count: Literal[2, 3] = 3
    topic: str | None = None
    company: str | None = None


class ContestProblemOut(BaseModel):
    problem: PracticeProblem
    solved: bool
    solved_at_seconds: int | None
    attempts: int


class ContestOut(BaseModel):
    id: uuid.UUID
    status: ContestStatus
    duration_minutes: int
    started_at: datetime
    seconds_left: int
    problems: list[ContestProblemOut]
    report: dict | None


class ContestSummary(BaseModel):
    id: uuid.UUID
    started_at: datetime
    duration_minutes: int
    solved: int
    total: int


class ContestMark(BaseModel):
    solved: bool


# ---------------- hints / explain ----------------
class HintIn(BaseModel):
    level: int = Field(ge=1, le=3)


class HintOut(BaseModel):
    level: int
    content: str


class ExplainIn(BaseModel):
    problem_id: uuid.UUID
    approach: str = Field(min_length=10, max_length=4000)


class ExplainOut(BaseModel):
    verdict: Literal["correct", "partly", "wrong", "unsure"]
    feedback: str
    missing: list[str]
    complexity: str
    engine: str


# ---------------- interviewer ----------------
class InterviewStart(BaseModel):
    problem_id: uuid.UUID | None = None
    language: Literal["english", "hinglish"] = "english"


class InterviewMessage(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    code: str | None = Field(default=None, max_length=MAX_CODE)


class Turn(BaseModel):
    role: Literal["interviewer", "candidate"]
    text: str
    code: str | None = None


class InterviewOut(BaseModel):
    id: uuid.UUID
    status: ContestStatus
    problem: PracticeProblem | None
    transcript: list[Turn]
    scorecard: dict | None
    engine: str | None = None
    language: Literal["english", "hinglish"] = "english"
    created_at: datetime


class InterviewSummary(BaseModel):
    id: uuid.UUID
    title: str
    status: ContestStatus
    verdict: str | None
    created_at: datetime


# ---------------- TLE + stress ----------------
class TleIn(BaseModel):
    constraints: str = Field(min_length=2, max_length=2000)
    code: str | None = Field(default=None, max_length=MAX_CODE)
    language: Language | None = None
    problem_id: uuid.UUID | None = None


class TleOut(BaseModel):
    target_complexity: str
    reason: str
    code_complexity: str
    will_tle: bool | None
    advice: str
    engine: str


class EdgeIn(BaseModel):
    problem_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=2000)


class EdgeCase(BaseModel):
    input: str
    why: str


class EdgeOut(BaseModel):
    cases: list[EdgeCase]
    generator: str
    engine: str


class Program(BaseModel):
    language: Language
    code: str = Field(min_length=1, max_length=MAX_CODE)


class StressIn(BaseModel):
    solution: Program
    brute: Program | None = None
    generator: str | None = Field(default=None, max_length=20_000)  # Python, reads a seed
    stdin: str | None = Field(default=None, max_length=20_000)  # fixed input instead of the generator
    seed: int = Field(default=1, ge=0, le=1_000_000)


class ProgramFailure(BaseModel):
    program: str
    verdict: str
    detail: str


class StressOut(BaseModel):
    seed: int
    input: str
    solution_output: str | None
    brute_output: str | None
    match: bool | None
    failed: ProgramFailure | None
