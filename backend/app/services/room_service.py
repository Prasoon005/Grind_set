"""Focus Rooms: solve together with invited friends.

Rooms live only in memory on purpose: room chat and approaches are never written to the database,
and an idle room disappears. (Single server process, like the realtime channel.)
"""

import secrets
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import realtime
from app.core.security import utcnow
from app.models import Problem, ProblemLink, User
from app.services import social_service

MAX_MEMBERS = 8
MAX_MESSAGES = 200
MAX_ROOMS_PER_OWNER = 3
IDLE_AFTER = timedelta(hours=3)
AWAY_AFTER = timedelta(seconds=45)
STATUSES = ("thinking", "coding", "stuck", "solved", "break")


@dataclass
class Member:
    user_id: UUID
    username: str
    name: str
    status: str = "thinking"
    seen: datetime = field(default_factory=utcnow)
    approach: str | None = None
    # Live code: only held while the member has sharing switched on.
    sharing: bool = False
    code: str = ""
    language: str = "cpp"
    line: int = 1
    version: int = 0
    asked_by: set[UUID] = field(default_factory=set)  # people asking to see this member's code


@dataclass
class Room:
    id: str
    name: str
    owner_id: UUID
    invited: set[UUID]
    problem: dict | None = None
    members: dict[UUID, Member] = field(default_factory=dict)
    messages: list[dict] = field(default_factory=list)
    timer_ends: datetime | None = None
    timer_label: str | None = None
    round: int = 1
    revealed: bool = False
    touched: datetime = field(default_factory=utcnow)


_rooms: dict[str, Room] = {}
_lock = threading.RLock()


def reset() -> None:
    with _lock:
        _rooms.clear()


def _fail(code: int, message: str):  # noqa: ANN202
    raise HTTPException(code, message)


def _prune() -> None:
    now = utcnow()
    for rid in [r.id for r in _rooms.values() if now - r.touched > IDLE_AFTER]:
        del _rooms[rid]


def _allowed(db: Session, room: Room, user_id: UUID) -> bool:
    """The owner, or someone invited who is still their friend."""
    return user_id == room.owner_id or (user_id in room.invited and social_service.are_friends(db, room.owner_id, user_id))


def _room(db: Session, room_id: str, user_id: UUID) -> Room:
    _prune()
    room = _rooms.get(room_id)
    if room is None or not _allowed(db, room, user_id):
        _fail(status.HTTP_404_NOT_FOUND, "Room not found. It may have closed.")
    return room


def _member(room: Room, user_id: UUID) -> Member:
    m = room.members.get(user_id)
    if m is None:
        _fail(status.HTTP_409_CONFLICT, "Join the room first")
    return m


def _nudge(room: Room, skip: UUID | None = None) -> None:
    room.touched = utcnow()
    for uid in {room.owner_id, *room.members}:
        if uid != skip:
            realtime.notify(uid, "rooms")


def _system(room: Room, text: str) -> None:
    _post(room, None, text)


def _post(room: Room, member: Member | None, text: str) -> None:
    room.messages.append({"id": secrets.token_hex(6), "user_id": member.user_id if member else None,
                          "name": member.name if member else None, "body": text, "at": utcnow()})
    del room.messages[:-MAX_MESSAGES]


def problem_ref(db: Session, problem_id: UUID | None) -> dict | None:
    """Only shared (non-custom) problems: a private question must not leak into a room."""
    if problem_id is None:
        return None
    p = db.scalar(select(Problem).where(Problem.id == problem_id, Problem.is_custom.is_(False)))
    if p is None:
        _fail(status.HTTP_404_NOT_FOUND, "That problem can't be used in a room")
    links = db.scalars(select(ProblemLink).where(ProblemLink.problem_id == p.id, ProblemLink.added_by_id.is_(None))).all()
    return {"id": p.id, "title": p.title, "difficulty": p.difficulty, "links": [{"platform": x.platform, "url": x.url} for x in links]}


def _join(room: Room, user: User) -> None:
    if user.id in room.members:
        room.members[user.id].seen = utcnow()
        return
    if len(room.members) >= MAX_MEMBERS:
        _fail(status.HTTP_409_CONFLICT, "This room is full")
    room.members[user.id] = Member(user.id, user.username, user.display_name or user.username)
    _system(room, f"{room.members[user.id].name} joined")


def create(db: Session, user: User, *, name: str, problem_id: UUID | None, invite: list[UUID]) -> Room:
    for friend_id in invite:
        social_service.require_friend(db, user.id, friend_id)
    with _lock:
        _prune()
        if sum(1 for r in _rooms.values() if r.owner_id == user.id) >= MAX_ROOMS_PER_OWNER:
            _fail(status.HTTP_409_CONFLICT, "Close one of your rooms first")
        room = Room(id=secrets.token_urlsafe(8), name=name, owner_id=user.id, invited=set(invite), problem=problem_ref(db, problem_id))
        _join(room, user)
        _rooms[room.id] = room
    for friend_id in invite:
        realtime.notify(friend_id, "rooms")
    return room


def mine(db: Session, user: User) -> list[dict]:
    with _lock:
        _prune()
        rooms = [r for r in _rooms.values() if _allowed(db, r, user.id)]
    owners = {u.id: u for u in db.scalars(select(User).where(User.id.in_([r.owner_id for r in rooms])))}
    return [
        {"id": r.id, "name": r.name, "owner": r.owner_id == user.id, "host": owners[r.owner_id].display_name or owners[r.owner_id].username,
         "members": len(r.members), "joined": user.id in r.members, "problem": r.problem["title"] if r.problem else None}
        for r in sorted(rooms, key=lambda r: r.touched, reverse=True) if r.owner_id in owners
    ]


def view(db: Session, user: User, room_id: str) -> dict:
    with _lock:
        room = _room(db, room_id, user.id)
        now = utcnow()
        if user.id in room.members:
            room.members[user.id].seen = now
            room.touched = now
        people = []
        for m in room.members.values():
            # Approaches stay sealed (only yours is visible) until the room reveals them together.
            approach = m.approach if room.revealed or m.user_id == user.id else None
            people.append({"user_id": m.user_id, "username": m.username, "name": m.name, "status": m.status,
                           "away": now - m.seen > AWAY_AFTER, "sealed": m.approach is not None, "approach": approach,
                           "sharing": m.sharing, "asked": user.id in m.asked_by,
                           "owner": m.user_id == room.owner_id})
        left = max(0, int((room.timer_ends - now).total_seconds())) if room.timer_ends else 0
        me = room.members.get(user.id)
        requests = [{"user_id": uid, "name": room.members[uid].name} for uid in (me.asked_by if me else ()) if uid in room.members]
        return {
            "requests": requests,
            "id": room.id, "name": room.name, "owner": user.id == room.owner_id, "joined": user.id in room.members,
            "problem": room.problem, "members": people, "messages": room.messages[-80:], "seconds_left": left,
            "timer_label": room.timer_label if left else None, "round": room.round, "revealed": room.revealed,
            "invited": list(room.invited) if user.id == room.owner_id else [],
        }


def join(db: Session, user: User, room_id: str) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        _join(room, user)
        _nudge(room, skip=user.id)


def leave(db: Session, user: User, room_id: str) -> None:
    """The host leaving closes the room for everyone."""
    with _lock:
        room = _room(db, room_id, user.id)
        if user.id == room.owner_id:
            _nudge(room, skip=user.id)
            for uid in room.invited:
                realtime.notify(uid, "rooms")
            del _rooms[room.id]
            return
        m = room.members.pop(user.id, None)
        if m:
            _system(room, f"{m.name} left")
            _nudge(room)


def invite(db: Session, user: User, room_id: str, friend_id: UUID) -> None:
    social_service.require_friend(db, user.id, friend_id)
    with _lock:
        room = _room(db, room_id, user.id)
        if user.id != room.owner_id:
            _fail(status.HTTP_403_FORBIDDEN, "Only the host can invite")
        room.invited.add(friend_id)
    realtime.notify(friend_id, "rooms")


def say(db: Session, user: User, room_id: str, text: str) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        _post(room, _member(room, user.id), text)
        _nudge(room, skip=user.id)


def set_status(db: Session, user: User, room_id: str, value: str) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        m = _member(room, user.id)
        if m.status != value:
            m.status = value
            if value == "stuck":
                _system(room, f"{m.name} is stuck and could use a nudge")
            elif value == "solved":
                _system(room, f"{m.name} solved it 🎉")
            _nudge(room, skip=user.id)


def set_timer(db: Session, user: User, room_id: str, minutes: int, label: str) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        m = _member(room, user.id)
        room.timer_ends = utcnow() + timedelta(minutes=minutes) if minutes else None
        room.timer_label = label if minutes else None
        _system(room, f"{m.name} started a {minutes} minute {label} timer" if minutes else f"{m.name} stopped the timer")
        _nudge(room, skip=user.id)


def set_problem(db: Session, user: User, room_id: str, problem_id: UUID) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        if user.id != room.owner_id:
            _fail(status.HTTP_403_FORBIDDEN, "Only the host can change the problem")
        room.problem = problem_ref(db, problem_id)
        _new_round(room)
        _system(room, f"New problem: {room.problem['title']}")
        _nudge(room, skip=user.id)


def _new_round(room: Room) -> None:
    room.round += 1
    room.revealed = False
    for m in room.members.values():
        m.approach, m.status = None, "thinking"


def seal_approach(db: Session, user: User, room_id: str, text: str) -> None:
    """Locks in your approach. When everyone present has sealed one, all are revealed at once."""
    with _lock:
        room = _room(db, room_id, user.id)
        m = _member(room, user.id)
        if room.revealed:
            _fail(status.HTTP_409_CONFLICT, "Approaches are already revealed. Start a new round.")
        m.approach = text
        _maybe_reveal(room)
        _nudge(room, skip=user.id)


def _maybe_reveal(room: Room) -> None:
    present = [m for m in room.members.values() if utcnow() - m.seen <= AWAY_AFTER]
    if len(present) >= 2 and all(m.approach for m in present):
        room.revealed = True
        _system(room, "Everyone is in. Approaches revealed!")


def reveal(db: Session, user: User, room_id: str, *, new_round: bool) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        if user.id != room.owner_id:
            _fail(status.HTTP_403_FORBIDDEN, "Only the host can do that")
        if new_round:
            _new_round(room)
            _system(room, f"Round {room.round} started")
        else:
            room.revealed = True
            _system(room, "The host revealed the approaches")
        _nudge(room, skip=user.id)


# ---------------- live code ----------------
def _wake(user_id: UUID) -> None:
    realtime.notify(user_id, "rooms")


def ask_to_see(db: Session, user: User, room_id: str, member_id: UUID) -> None:
    """Asking never reveals anything: the other person has to switch sharing on."""
    with _lock:
        room = _room(db, room_id, user.id)
        me = _member(room, user.id)
        target = room.members.get(member_id)
        if target is None or member_id == user.id:
            _fail(status.HTTP_404_NOT_FOUND, "They're not in the room")
        if not target.sharing and user.id not in target.asked_by:
            target.asked_by.add(user.id)
            _system(room, f"{me.name} asked to see {target.name}'s code")
            _nudge(room, skip=user.id)


def decline(db: Session, user: User, room_id: str, member_id: UUID) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        me = _member(room, user.id)
        me.asked_by.discard(member_id)
        _wake(member_id)


def set_sharing(db: Session, user: User, room_id: str, on: bool) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        me = _member(room, user.id)
        if me.sharing != on:
            me.sharing = on
            if not on:
                me.code, me.line = "", 1  # nothing lingers once you stop
            _system(room, f"{me.name} is sharing their code" if on else f"{me.name} stopped sharing")
            _nudge(room, skip=user.id)
        if on:
            me.asked_by.clear()


def push_code(db: Session, user: User, room_id: str, *, code: str, language: str, line: int) -> None:
    with _lock:
        room = _room(db, room_id, user.id)
        me = _member(room, user.id)
        if not me.sharing:
            _fail(status.HTTP_409_CONFLICT, "Sharing is off")
        me.code, me.language, me.line, me.seen, room.touched = code, language, line, utcnow(), utcnow()
        me.version += 1
        for uid in room.members:
            if uid != user.id:
                realtime.notify(uid, "code")


def read_code(db: Session, user: User, room_id: str, member_id: UUID) -> dict:
    with _lock:
        room = _room(db, room_id, user.id)
        _member(room, user.id)  # you must be inside the room to watch
        target = room.members.get(member_id)
        if target is None or not target.sharing:
            _fail(status.HTTP_404_NOT_FOUND, "They're not sharing")
        return {"code": target.code, "language": target.language, "line": target.line, "version": target.version, "name": target.name}
