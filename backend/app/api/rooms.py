"""Focus Rooms and the notification centre."""

from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.core.security import utcnow
from app.models import ChatMessage, Contest, ContestReminder, Duel, Friendship, SharedProblem, User, UserProblem
from app.models.base import as_utc
from app.models.enums import Difficulty, DuelStatus, FriendshipStatus, Platform
from app.schemas.auth import MessageResponse
from app.services import room_service as rooms
from app.services.tracking_service import due_clause

router = APIRouter(tags=["rooms"])


def _clean(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Can't be empty")
    return v


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    problem_id: UUID | None = None
    invite: list[UUID] = Field(default_factory=list, max_length=7)

    _name = field_validator("name")(_clean)


class RoomSummary(BaseModel):
    id: str
    name: str
    owner: bool
    host: str
    members: int
    joined: bool
    problem: str | None


class RoomLink(BaseModel):
    platform: Platform
    url: str


class RoomProblem(BaseModel):
    id: UUID
    title: str
    difficulty: Difficulty | None
    links: list[RoomLink]


class RoomMember(BaseModel):
    user_id: UUID
    username: str
    name: str
    status: str
    away: bool
    sealed: bool
    approach: str | None
    owner: bool
    sharing: bool
    asked: bool  # you've asked to see their code


class RoomMessage(BaseModel):
    id: str
    user_id: UUID | None
    name: str | None
    body: str
    at: datetime


class ShareRequest(BaseModel):
    user_id: UUID
    name: str


class RoomOut(BaseModel):
    id: str
    name: str
    owner: bool
    joined: bool
    problem: RoomProblem | None
    members: list[RoomMember]
    messages: list[RoomMessage]
    seconds_left: int
    timer_label: str | None
    round: int
    revealed: bool
    invited: list[UUID]
    requests: list[ShareRequest]


class Text(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    _body = field_validator("body")(_clean)


class StatusIn(BaseModel):
    status: Literal["thinking", "coding", "stuck", "solved", "break"]


class TimerIn(BaseModel):
    minutes: int = Field(ge=0, le=120)  # 0 stops
    label: Literal["focus", "break"] = "focus"


class ProblemIn(BaseModel):
    problem_id: UUID


class InviteIn(BaseModel):
    friend_id: UUID


class RevealIn(BaseModel):
    new_round: bool = False


@router.get("/rooms", response_model=list[RoomSummary])
def list_rooms(db: DB, user: CurrentUser) -> list[dict]:
    return rooms.mine(db, user)


@router.post("/rooms", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def create_room(request: Request, body: RoomIn, db: DB, user: CurrentUser) -> dict:
    room = rooms.create(db, user, name=body.name, problem_id=body.problem_id, invite=body.invite)
    return rooms.view(db, user, room.id)


@router.get("/rooms/{room_id}", response_model=RoomOut)
def get_room(room_id: str, db: DB, user: CurrentUser) -> dict:
    return rooms.view(db, user, room_id)


@router.post("/rooms/{room_id}/join", response_model=RoomOut)
def join_room(room_id: str, db: DB, user: CurrentUser) -> dict:
    rooms.join(db, user, room_id)
    return rooms.view(db, user, room_id)


@router.post("/rooms/{room_id}/leave", response_model=MessageResponse)
def leave_room(room_id: str, db: DB, user: CurrentUser) -> MessageResponse:
    rooms.leave(db, user, room_id)
    return MessageResponse(message="Left the room")


@router.post("/rooms/{room_id}/invite", response_model=MessageResponse)
def invite(room_id: str, body: InviteIn, db: DB, user: CurrentUser) -> MessageResponse:
    rooms.invite(db, user, room_id, body.friend_id)
    return MessageResponse(message="Invited")


@router.post("/rooms/{room_id}/messages", response_model=RoomOut)
@limiter.limit("60/minute")
def say(request: Request, room_id: str, body: Text, db: DB, user: CurrentUser) -> dict:
    rooms.say(db, user, room_id, body.body)
    return rooms.view(db, user, room_id)


@router.put("/rooms/{room_id}/status", response_model=RoomOut)
def set_status(room_id: str, body: StatusIn, db: DB, user: CurrentUser) -> dict:
    rooms.set_status(db, user, room_id, body.status)
    return rooms.view(db, user, room_id)


@router.put("/rooms/{room_id}/timer", response_model=RoomOut)
def set_timer(room_id: str, body: TimerIn, db: DB, user: CurrentUser) -> dict:
    rooms.set_timer(db, user, room_id, body.minutes, body.label)
    return rooms.view(db, user, room_id)


@router.put("/rooms/{room_id}/problem", response_model=RoomOut)
def set_problem(room_id: str, body: ProblemIn, db: DB, user: CurrentUser) -> dict:
    rooms.set_problem(db, user, room_id, body.problem_id)
    return rooms.view(db, user, room_id)


@router.post("/rooms/{room_id}/approach", response_model=RoomOut)
def seal(room_id: str, body: Text, db: DB, user: CurrentUser) -> dict:
    rooms.seal_approach(db, user, room_id, body.body)
    return rooms.view(db, user, room_id)


@router.post("/rooms/{room_id}/reveal", response_model=RoomOut)
def reveal(room_id: str, body: RevealIn, db: DB, user: CurrentUser) -> dict:
    rooms.reveal(db, user, room_id, new_round=body.new_round)
    return rooms.view(db, user, room_id)


# ---------------- live code ----------------
class ShareIn(BaseModel):
    on: bool


class MemberIn(BaseModel):
    user_id: UUID


class CodeIn(BaseModel):
    code: str = Field(max_length=20_000)
    language: Literal["cpp", "java", "python"]
    line: int = Field(default=1, ge=1, le=100_000)


class CodeOut(CodeIn):
    version: int
    name: str


@router.post("/rooms/{room_id}/ask", response_model=RoomOut)
@limiter.limit("10/minute")
def ask(request: Request, room_id: str, body: MemberIn, db: DB, user: CurrentUser) -> dict:
    rooms.ask_to_see(db, user, room_id, body.user_id)
    return rooms.view(db, user, room_id)


@router.post("/rooms/{room_id}/decline", response_model=RoomOut)
def decline(room_id: str, body: MemberIn, db: DB, user: CurrentUser) -> dict:
    rooms.decline(db, user, room_id, body.user_id)
    return rooms.view(db, user, room_id)


@router.put("/rooms/{room_id}/share", response_model=RoomOut)
def share(room_id: str, body: ShareIn, db: DB, user: CurrentUser) -> dict:
    rooms.set_sharing(db, user, room_id, body.on)
    return rooms.view(db, user, room_id)


@router.put("/rooms/{room_id}/code", response_model=MessageResponse)
@limiter.limit("180/minute")
def push_code(request: Request, room_id: str, body: CodeIn, db: DB, user: CurrentUser) -> MessageResponse:
    rooms.push_code(db, user, room_id, code=body.code, language=body.language, line=body.line)
    return MessageResponse(message="ok")


@router.get("/rooms/{room_id}/code/{member_id}", response_model=CodeOut)
def read_code(room_id: str, member_id: UUID, db: DB, user: CurrentUser) -> dict:
    return rooms.read_code(db, user, room_id, member_id)


# ---------------- notification centre ----------------
class Notice(BaseModel):
    id: str
    kind: Literal["friend", "message", "share", "duel", "room", "revision", "contest"]
    title: str
    detail: str
    href: str
    at: datetime | None


@router.get("/notifications", response_model=list[Notice])
def notifications(db: DB, user: CurrentUser) -> list[Notice]:
    """Built from current state, so an item disappears once it has been dealt with."""
    out: list[Notice] = []
    now = utcnow()

    def name(uid: UUID) -> str:
        u = db.get(User, uid)
        return (u.display_name or u.username) if u else "Someone"

    for f in db.scalars(select(Friendship).where(Friendship.addressee_id == user.id, Friendship.status == FriendshipStatus.pending)):
        out.append(Notice(id=f"friend-{f.id}", kind="friend", title=f"{name(f.requester_id)} wants to be friends",
                          detail="Accept or decline", href="/leagues?tab=friends", at=as_utc(f.created_at)))
    for sender, count, at in db.execute(
        select(ChatMessage.sender_id, func.count(), func.max(ChatMessage.created_at))
        .where(ChatMessage.recipient_id == user.id, ChatMessage.read_at.is_(None)).group_by(ChatMessage.sender_id)
    ):
        out.append(Notice(id=f"message-{sender}-{count}", kind="message", title=f"{name(sender)} sent {count} message{'s' if count > 1 else ''}",
                          detail="Open the chat", href=f"/leagues?tab=friends&chat={sender}", at=as_utc(at) if isinstance(at, datetime) else None))
    for s in db.scalars(select(SharedProblem).where(SharedProblem.recipient_id == user.id, SharedProblem.read_at.is_(None)).limit(10)):
        out.append(Notice(id=f"share-{s.id}", kind="share", title=f"{name(s.sender_id)} shared a problem",
                          detail=s.message or "Have a look", href="/leagues?tab=friends", at=as_utc(s.created_at)))
    for d in db.scalars(select(Duel).where(Duel.opponent_id == user.id, Duel.status == DuelStatus.pending,
                                           Duel.created_at >= now - timedelta(hours=24))):
        out.append(Notice(id=f"duel-{d.id}", kind="duel", title=f"{name(d.challenger_id)} challenged you to a duel",
                          detail="Accept within 24 hours", href="/leagues?tab=duels", at=as_utc(d.created_at)))
    for r in rooms.mine(db, user):
        if not r["joined"]:
            out.append(Notice(id=f"room-{r['id']}", kind="room", title=f"{r['host']} invited you to “{r['name']}”",
                              detail=r["problem"] or "Focus room", href=f"/rooms?r={r['id']}", at=None))
    due = db.scalar(select(func.count()).where(UserProblem.user_id == user.id, due_clause(user))) or 0
    if due:
        out.append(Notice(id=f"revision-{now:%Y%m%d}-{due}", kind="revision", title=f"{due} problem{'s' if due > 1 else ''} due for revision",
                          detail="Keep them fresh", href="/revise?mode=spaced", at=None))
    for c in db.scalars(select(Contest).join(ContestReminder, ContestReminder.contest_id == Contest.id)
                        .where(ContestReminder.user_id == user.id, Contest.start_time > now, Contest.start_time <= now + timedelta(hours=24))):
        out.append(Notice(id=f"contest-{c.id}", kind="contest", title=f"{c.name} starts soon", detail="You asked to be reminded",
                          href="/contests", at=as_utc(c.start_time)))
    return out
