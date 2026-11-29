"""Schemas for Module 7 (company prep)."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import Difficulty


class CompanyCard(BaseModel):
    slug: str
    name: str
    tier: str
    source: Literal["reported", "practice"]
    questions: int
    reported: int
    solved: int
    readiness: int


class CompanyTopic(BaseModel):
    slug: str
    name: str
    share: int
    solved: float
    target: int
    score: int


class CompanyDetail(CompanyCard):
    difficulty: dict[str, int]
    topics: list[CompanyTopic]
    weak: list[CompanyTopic]


class PlanIn(BaseModel):
    company: str | None = None
    days: int = Field(ge=1, le=60)
    per_day: int = Field(default=3, ge=1, le=6)


class PlanItem(BaseModel):
    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    done: bool


class PlanDay(BaseModel):
    day: int
    date: date
    topic: str | None
    topic_name: str | None
    problems: list[PlanItem]
    revise: list[PlanItem]


class PlanOut(BaseModel):
    id: uuid.UUID
    company: str | None
    company_name: str | None
    interview_date: date
    days_left: int
    today: date
    total: int
    completed: int
    days: list[PlanDay]


class OaNoteIn(BaseModel):
    title: str = Field(min_length=1, max_length=128)
    content: str = Field(min_length=1, max_length=20_000)


class OaNoteOut(OaNoteIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    updated_at: datetime
