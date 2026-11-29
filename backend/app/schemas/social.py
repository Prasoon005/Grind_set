"""Schemas for Module 8 (gamification and social)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import Difficulty, DuelStatus, Platform


def _clean(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Can't be empty")
    return v


class PublicUser(BaseModel):
    """Everything another user is ever allowed to see."""

    id: uuid.UUID
    username: str
    display_name: str | None
    level: int
    xp: int
    streak: int


# ---------------- game ----------------
class BadgeOut(BaseModel):
    slug: str
    name: str
    description: str
    kind: str
    icon: str | None
    earned_at: datetime | None
    boss_problem_id: uuid.UUID | None
    boss_title: str | None


class XpOut(BaseModel):
    reason: str
    amount: int
    at: datetime
    title: str | None


class GameProfile(BaseModel):
    xp: int
    level: int
    level_floor: int
    next_level_at: int
    week_xp: int
    streak: int
    freezes: int
    max_freezes: int
    badges: list[BadgeOut]
    new_badges: list[str]
    recent: list[XpOut]


# ---------------- friends / chat / share ----------------
class FriendEntry(BaseModel):
    request_id: uuid.UUID
    user: PublicUser
    unread: int
    online: bool = False
    activity: str | None = None


class FriendsOut(BaseModel):
    friends: list[FriendEntry]
    incoming: list[FriendEntry]
    outgoing: list[FriendEntry]


class FriendRequestIn(BaseModel):
    username: str = Field(min_length=2, max_length=40)


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    _body = field_validator("body")(_clean)


class ChatOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    sender_id: uuid.UUID
    body: str
    created_at: datetime
    read_at: datetime | None


class ShareIn(BaseModel):
    friend_id: uuid.UUID
    problem_id: uuid.UUID
    message: str | None = Field(default=None, max_length=500)


class SharedOut(BaseModel):
    id: uuid.UUID
    from_user: PublicUser
    problem_id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    message: str | None
    unread: bool
    at: datetime


class InboxOut(BaseModel):
    friend_requests: int
    messages: int
    shares: int
    duels: int


# ---------------- leagues ----------------
class LeagueIn(BaseModel):
    name: str = Field(min_length=2, max_length=64)

    _name = field_validator("name")(_clean)


class LeagueJoin(BaseModel):
    code: str = Field(min_length=4, max_length=16)


class LeagueSummary(BaseModel):
    id: uuid.UUID
    name: str
    members: int
    owner: bool


class LeaderRow(BaseModel):
    rank: int
    user: PublicUser
    week_xp: int
    me: bool


class LeagueOut(BaseModel):
    id: uuid.UUID
    name: str
    invite_code: str
    owner: bool
    week_start: datetime
    week_ends: datetime
    rows: list[LeaderRow]


# ---------------- duels ----------------
class DuelIn(BaseModel):
    friend_id: uuid.UUID
    difficulty: Difficulty = Difficulty.medium


class DuelProblem(BaseModel):
    id: uuid.UUID
    title: str
    difficulty: Difficulty | None
    links: list[dict[Literal["platform", "url"], str | Platform]]


class DuelOut(BaseModel):
    id: uuid.UUID
    status: DuelStatus
    opponent: PublicUser
    incoming: bool
    problem: DuelProblem | None
    difficulty: Difficulty | None
    seconds_left: int
    won: bool | None
    created_at: datetime


# ---------------- feedback ----------------
class FeedbackIn(BaseModel):
    category: Literal["bug", "idea", "other"]
    message: str = Field(min_length=3, max_length=4000)
    page: str | None = Field(default=None, max_length=256)

    _message = field_validator("message")(_clean)
