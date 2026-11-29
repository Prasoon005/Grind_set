import uuid

from pydantic import BaseModel, Field, field_validator

from app.models.enums import Difficulty, LadderTier, Platform, ProblemStatus


class TopicRef(BaseModel):
    slug: str
    name: str


class Progress(BaseModel):
    total: int = 0
    solved: int = 0


class TopicNode(BaseModel):
    slug: str
    name: str
    description: str | None
    icon: str | None
    total: int
    solved: int
    children: list["TopicNode"] = []


class TierStat(BaseModel):
    tier: LadderTier
    total: int
    solved: int


class TopicDetail(TopicNode):
    parent: TopicRef | None
    tiers: list[TierStat]
    platforms: dict[str, int]


class LinkOut(BaseModel):
    platform: Platform
    url: str


class ProblemOut(BaseModel):
    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    tier: LadderTier
    rating: int | None
    frequency: int
    paid: bool
    is_custom: bool
    links: list[LinkOut]
    topics: list[TopicRef]
    companies: list[str]
    lists: list[str]
    status: ProblemStatus
    confidence: int | None


class ProblemPage(BaseModel):
    items: list[ProblemOut]
    total: int
    page: int
    page_size: int


class CompanyOut(BaseModel):
    slug: str
    name: str
    tier: str
    problem_count: int


class SeedListOut(BaseModel):
    slug: str
    name: str
    source_url: str | None
    problem_count: int
    solved: int


class ResolveLinkRequest(BaseModel):
    url: str = Field(min_length=8, max_length=512)


class DuplicateRef(BaseModel):
    id: uuid.UUID
    title: str


class ResolveLinkResponse(BaseModel):
    url: str
    platform: Platform
    existing_id: uuid.UUID | None
    title: str
    difficulty: Difficulty | None
    topic_slugs: list[str]
    duplicate_of: DuplicateRef | None
    autofilled: bool


class AddProblemRequest(BaseModel):
    url: str | None = Field(default=None, max_length=512)
    title: str = Field(min_length=2, max_length=256)
    difficulty: Difficulty | None = None
    topic_slugs: list[str] = Field(default_factory=list, max_length=12)
    own_answer: str | None = Field(default=None, max_length=50_000)
    merge_into: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Title is too short")
        return v


class Example(BaseModel):
    input: str = Field(default="", max_length=20_000)
    output: str = Field(default="", max_length=20_000)


class StatementIn(BaseModel):
    body: str = Field(min_length=1, max_length=50_000)
    examples: list[Example] = Field(default_factory=list, max_length=10)


class StatementOut(BaseModel):
    body: str
    examples: list[Example]
    source: str
    source_url: str | None


class StatementResult(BaseModel):
    statement: StatementOut | None
    error: str | None = None
