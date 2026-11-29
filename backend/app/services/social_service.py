"""Module 8: friends, leagues, sharing, chat, duels.

The only places one user may see something about another. Rules:
- only `public_user` fields ever leave (never email, notes, code or progress details);
- sharing and chat need an accepted friendship; leaderboards need a shared league.
"""

import random
import secrets
import uuid
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.core import realtime
from app.core.security import utcnow
from app.models import (
    ChatMessage,
    Duel,
    Friendship,
    League,
    LeagueMember,
    Problem,
    ProblemLink,
    SharedProblem,
    User,
    UserProblem,
    XpEvent,
)
from app.models.base import as_utc
from app.models.enums import Difficulty, DuelStatus, FriendshipStatus, ProblemDomain, ProblemStatus
from app.services import game_service, tracking_service
from app.services.problem_service import visible_to

MAX_LEAGUE_MEMBERS = 30
MAX_LEAGUES_PER_USER = 10
MAX_PENDING_REQUESTS = 50
DUEL_MINUTES = 60
DUEL_INVITE_HOURS = 24


def _fail(code: int, message: str):  # noqa: ANN202
    raise HTTPException(code, message)


def public_user(u: User) -> dict:
    return {"id": u.id, "username": u.username, "display_name": u.display_name, "level": u.level or 1, "xp": u.xp or 0,
            "streak": tracking_service.effective_streak(u)}


def presence(u: User) -> dict:
    """Online state as this person allows it: invisible hides everything, show_activity hides what they're doing."""
    prefs = u.settings or {}
    online = not prefs.get("invisible") and realtime.is_online(u.id)
    activity = realtime.activity_of(u.id) if online and prefs.get("show_activity", True) else None
    return {"online": online, "activity": activity}


def _users(db: Session, ids) -> dict[uuid.UUID, User]:  # noqa: ANN001
    return {u.id: u for u in db.scalars(select(User).where(User.id.in_(set(ids))))}


# =====================================================================
# Friends
# =====================================================================
def _between(a: uuid.UUID, b: uuid.UUID):  # noqa: ANN202
    return or_(and_(Friendship.requester_id == a, Friendship.addressee_id == b),
               and_(Friendship.requester_id == b, Friendship.addressee_id == a))


def are_friends(db: Session, a: uuid.UUID, b: uuid.UUID) -> bool:
    return db.scalar(select(Friendship.id).where(_between(a, b), Friendship.status == FriendshipStatus.accepted)) is not None


def require_friend(db: Session, user_id: uuid.UUID, other_id: uuid.UUID) -> User:
    if not are_friends(db, user_id, other_id):
        _fail(status.HTTP_404_NOT_FOUND, "Friend not found")
    other = db.get(User, other_id)
    if other is None:
        _fail(status.HTTP_404_NOT_FOUND, "Friend not found")
    return other


def friends_overview(db: Session, user: User) -> dict:
    rows = db.scalars(select(Friendship).where(or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id))).all()
    other = {f.id: f.addressee_id if f.requester_id == user.id else f.requester_id for f in rows}
    people = _users(db, other.values())
    unread = dict(db.execute(
        select(ChatMessage.sender_id, func.count()).where(ChatMessage.recipient_id == user.id, ChatMessage.read_at.is_(None))
        .group_by(ChatMessage.sender_id)
    ).all())
    out: dict = {"friends": [], "incoming": [], "outgoing": []}
    for f in rows:
        person = people.get(other[f.id])
        if person is None or not person.is_active:
            continue
        entry = {"request_id": f.id, "user": public_user(person), "unread": unread.get(person.id, 0), "online": False, "activity": None}
        if f.status == FriendshipStatus.accepted:
            entry.update(presence(person))
            out["friends"].append(entry)
        elif f.status == FriendshipStatus.pending:
            out["incoming" if f.addressee_id == user.id else "outgoing"].append(entry)
    out["friends"].sort(key=lambda e: (-e["unread"], not e["online"], e["user"]["username"]))
    return out


def send_request(db: Session, user: User, username: str) -> str:
    other = db.scalar(select(User).where(func.lower(User.username) == username.strip().lstrip("@").lower(),
                                         User.is_verified.is_(True), User.is_active.is_(True)))
    if other is None:
        _fail(status.HTTP_404_NOT_FOUND, "No user with that username")
    if other.id == user.id:
        _fail(status.HTTP_400_BAD_REQUEST, "That's you!")
    existing = db.scalar(select(Friendship).where(_between(user.id, other.id)))
    if existing:
        if existing.status == FriendshipStatus.accepted:
            _fail(status.HTTP_409_CONFLICT, "You're already friends")
        if existing.addressee_id == user.id:  # they asked first: this accepts it
            existing.status = FriendshipStatus.accepted
            db.commit()
            realtime.notify(other.id, "friends")
            return "You're now friends"
        _fail(status.HTTP_409_CONFLICT, "Request already sent")
    pending = db.scalar(select(func.count()).where(Friendship.requester_id == user.id, Friendship.status == FriendshipStatus.pending))
    if pending >= MAX_PENDING_REQUESTS:
        _fail(status.HTTP_429_TOO_MANY_REQUESTS, "Too many pending requests")
    db.add(Friendship(requester_id=user.id, addressee_id=other.id, status=FriendshipStatus.pending))
    db.commit()
    realtime.notify(other.id, "friends")
    return "Request sent"


def accept_request(db: Session, user: User, request_id: uuid.UUID) -> None:
    f = db.scalar(select(Friendship).where(Friendship.id == request_id, Friendship.addressee_id == user.id,
                                           Friendship.status == FriendshipStatus.pending))
    if f is None:
        _fail(status.HTTP_404_NOT_FOUND, "Request not found")
    f.status = FriendshipStatus.accepted
    db.commit()
    realtime.notify(f.requester_id, "friends")


def remove_friendship(db: Session, user: User, request_id: uuid.UUID) -> None:
    """Decline, cancel or unfriend."""
    f = db.scalar(select(Friendship).where(Friendship.id == request_id,
                                           or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id)))
    if f is None:
        _fail(status.HTTP_404_NOT_FOUND, "Not found")
    other = f.addressee_id if f.requester_id == user.id else f.requester_id
    db.delete(f)
    db.commit()
    realtime.notify(other, "friends")


# =====================================================================
# Chat + shared problems
# =====================================================================
def chat_thread(db: Session, user: User, friend_id: uuid.UUID, limit: int = 100) -> list[ChatMessage]:
    require_friend(db, user.id, friend_id)
    marked = db.execute(update(ChatMessage).where(ChatMessage.sender_id == friend_id, ChatMessage.recipient_id == user.id,
                                                  ChatMessage.read_at.is_(None)).values(read_at=utcnow()))
    if marked.rowcount:
        db.commit()
    rows = db.scalars(
        select(ChatMessage).where(or_(and_(ChatMessage.sender_id == user.id, ChatMessage.recipient_id == friend_id),
                                      and_(ChatMessage.sender_id == friend_id, ChatMessage.recipient_id == user.id)))
        .order_by(ChatMessage.created_at.desc(), ChatMessage.id).limit(limit)
    ).all()
    return list(reversed(rows))


def send_message(db: Session, user: User, friend_id: uuid.UUID, body: str) -> ChatMessage:
    require_friend(db, user.id, friend_id)
    m = ChatMessage(sender_id=user.id, recipient_id=friend_id, body=body, created_at=utcnow())
    db.add(m)
    db.commit()
    realtime.notify(friend_id, "chat")
    return m


def share_problem(db: Session, user: User, friend_id: uuid.UUID, problem_id: uuid.UUID, message: str | None) -> None:
    require_friend(db, user.id, friend_id)
    p = db.scalar(select(Problem).where(Problem.id == problem_id, visible_to(user.id)))
    if p is None:
        _fail(status.HTTP_404_NOT_FOUND, "Problem not found")
    if p.is_custom:
        _fail(status.HTTP_400_BAD_REQUEST, "Your own added questions are private and can't be shared")
    db.add(SharedProblem(sender_id=user.id, recipient_id=friend_id, problem_id=p.id, message=message))
    db.commit()
    realtime.notify(friend_id, "share")


def shared_with_me(db: Session, user: User) -> list[dict]:
    rows = db.execute(
        select(SharedProblem, Problem.title, Problem.difficulty).join(Problem, Problem.id == SharedProblem.problem_id)
        .where(SharedProblem.recipient_id == user.id).order_by(SharedProblem.created_at.desc()).limit(50)
    ).all()
    people = _users(db, [s.sender_id for s, _, _ in rows])
    out = [
        {"id": s.id, "from_user": public_user(people[s.sender_id]), "problem_id": s.problem_id, "title": t, "difficulty": d,
         "message": s.message, "unread": s.read_at is None, "at": s.created_at}
        for s, t, d in rows
    ]
    db.execute(update(SharedProblem).where(SharedProblem.recipient_id == user.id, SharedProblem.read_at.is_(None)).values(read_at=utcnow()))
    db.commit()
    return out


def inbox_counts(db: Session, user: User) -> dict:
    def count(*where) -> int:  # noqa: ANN002
        return db.scalar(select(func.count()).where(*where)) or 0

    invite_after = utcnow() - timedelta(hours=DUEL_INVITE_HOURS)
    return {
        "friend_requests": count(Friendship.addressee_id == user.id, Friendship.status == FriendshipStatus.pending),
        "messages": count(ChatMessage.recipient_id == user.id, ChatMessage.read_at.is_(None)),
        "shares": count(SharedProblem.recipient_id == user.id, SharedProblem.read_at.is_(None)),
        "duels": count(Duel.opponent_id == user.id, Duel.status == DuelStatus.pending, Duel.created_at >= invite_after),
    }


# =====================================================================
# Leagues
# =====================================================================
def _membership(db: Session, user_id: uuid.UUID, league_id: uuid.UUID) -> League:
    league = db.scalar(select(League).join(LeagueMember, LeagueMember.league_id == League.id)
                       .where(League.id == league_id, LeagueMember.user_id == user_id))
    if league is None:
        _fail(status.HTTP_404_NOT_FOUND, "League not found")
    return league


def _my_league_count(db: Session, user_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).where(LeagueMember.user_id == user_id)) or 0


def my_leagues(db: Session, user: User) -> list[dict]:
    rows = db.scalars(select(League).join(LeagueMember, LeagueMember.league_id == League.id)
                      .where(LeagueMember.user_id == user.id).order_by(League.name)).all()
    sizes = dict(db.execute(select(LeagueMember.league_id, func.count()).where(LeagueMember.league_id.in_([x.id for x in rows]))
                            .group_by(LeagueMember.league_id)).all())
    return [{"id": x.id, "name": x.name, "members": sizes.get(x.id, 0), "owner": x.owner_id == user.id} for x in rows]


def create_league(db: Session, user: User, name: str) -> League:
    if _my_league_count(db, user.id) >= MAX_LEAGUES_PER_USER:
        _fail(status.HTTP_409_CONFLICT, "You're in the maximum number of leagues")
    league = League(name=name, owner_id=user.id, invite_code=secrets.token_hex(5).upper())
    db.add(league)
    db.flush()
    db.add(LeagueMember(league_id=league.id, user_id=user.id, joined_at=utcnow()))
    db.commit()
    return league


def join_league(db: Session, user: User, code: str) -> League:
    league = db.scalar(select(League).where(League.invite_code == code.strip().upper()))
    if league is None:
        _fail(status.HTTP_404_NOT_FOUND, "No league with that invite code")
    if db.get(LeagueMember, (league.id, user.id)):
        return league
    if _my_league_count(db, user.id) >= MAX_LEAGUES_PER_USER:
        _fail(status.HTTP_409_CONFLICT, "You're in the maximum number of leagues")
    size = db.scalar(select(func.count()).where(LeagueMember.league_id == league.id))
    if size >= MAX_LEAGUE_MEMBERS:
        _fail(status.HTTP_409_CONFLICT, "That league is full")
    db.add(LeagueMember(league_id=league.id, user_id=user.id, joined_at=utcnow()))
    db.commit()
    return league


def leaderboard(db: Session, user: User, league_id: uuid.UUID) -> dict:
    league = _membership(db, user.id, league_id)
    ids = db.scalars(select(LeagueMember.user_id).where(LeagueMember.league_id == league.id)).all()
    people = _users(db, ids)
    for person in people.values():
        game_service.reconcile(db, person)
    week = game_service.week_start()
    earned = dict(db.execute(select(XpEvent.user_id, func.sum(XpEvent.amount))
                             .where(XpEvent.user_id.in_(ids), XpEvent.created_at >= week).group_by(XpEvent.user_id)).all())
    rows = sorted(people.values(), key=lambda u: (-(earned.get(u.id) or 0), -(u.xp or 0), u.username))
    return {
        "id": league.id, "name": league.name, "invite_code": league.invite_code, "owner": league.owner_id == user.id,
        "week_start": week, "week_ends": week + timedelta(days=7),
        "rows": [{"rank": i, "user": public_user(u), "week_xp": int(earned.get(u.id) or 0), "me": u.id == user.id} for i, u in enumerate(rows, start=1)],
    }


def leave_league(db: Session, user: User, league_id: uuid.UUID) -> None:
    """The owner leaving hands the league to the longest-standing member; an empty league is deleted."""
    league = _membership(db, user.id, league_id)
    db.delete(db.get(LeagueMember, (league.id, user.id)))
    db.flush()
    heir = db.scalar(select(LeagueMember.user_id).where(LeagueMember.league_id == league.id).order_by(LeagueMember.joined_at).limit(1))
    if heir is None:
        db.delete(league)
    elif league.owner_id == user.id:
        league.owner_id = heir
    db.commit()


# =====================================================================
# Duels
# =====================================================================
def _expire_duels(db: Session, user_id: uuid.UUID) -> None:
    now = utcnow()
    mine = or_(Duel.challenger_id == user_id, Duel.opponent_id == user_id)
    for d in db.scalars(select(Duel).where(mine, Duel.status.in_((DuelStatus.pending, DuelStatus.active)))):
        if d.status == DuelStatus.pending and now - as_utc(d.created_at) > timedelta(hours=DUEL_INVITE_HOURS):
            d.status = DuelStatus.expired
        elif d.status == DuelStatus.active and now - as_utc(d.started_at) > timedelta(minutes=DUEL_MINUTES):
            d.status, d.ended_at = DuelStatus.expired, now
    db.commit()


def _duel(db: Session, user_id: uuid.UUID, duel_id: uuid.UUID) -> Duel:
    d = db.scalar(select(Duel).where(Duel.id == duel_id, or_(Duel.challenger_id == user_id, Duel.opponent_id == user_id)))
    if d is None:
        _fail(status.HTTP_404_NOT_FOUND, "Duel not found")
    return d


def _pick_duel_problem(db: Session, a: uuid.UUID, b: uuid.UUID, difficulty: Difficulty, rng: random.Random) -> uuid.UUID:
    done = select(UserProblem.problem_id).where(UserProblem.user_id.in_((a, b)),
                                                UserProblem.status.in_((ProblemStatus.solved, ProblemStatus.revise_later)))
    pool = db.scalars(
        select(Problem.id).where(Problem.is_custom.is_(False), Problem.is_premium.is_(False), Problem.domain == ProblemDomain.dsa,
                                 Problem.difficulty == difficulty, Problem.id.not_in(done))
        .order_by(Problem.frequency.desc(), Problem.title).limit(100)
    ).all()
    if not pool:
        _fail(status.HTTP_400_BAD_REQUEST, "No unsolved problem left at that difficulty for both of you")
    return rng.choice(pool)


def challenge(db: Session, user: User, friend_id: uuid.UUID, difficulty: Difficulty, rng: random.Random | None = None) -> Duel:
    require_friend(db, user.id, friend_id)
    _expire_duels(db, user.id)
    open_ = db.scalar(select(Duel.id).where(
        Duel.status.in_((DuelStatus.pending, DuelStatus.active)),
        or_(and_(Duel.challenger_id == user.id, Duel.opponent_id == friend_id),
            and_(Duel.challenger_id == friend_id, Duel.opponent_id == user.id))))
    if open_:
        _fail(status.HTTP_409_CONFLICT, "You already have a duel open with them")
    pid = _pick_duel_problem(db, user.id, friend_id, difficulty, rng or random.Random())
    d = Duel(problem_id=pid, challenger_id=user.id, opponent_id=friend_id, status=DuelStatus.pending, created_at=utcnow())
    db.add(d)
    db.commit()
    realtime.notify(friend_id, "duel")
    return d


def duel_view(db: Session, user: User, d: Duel) -> dict:
    other_id = d.opponent_id if d.challenger_id == user.id else d.challenger_id
    other = db.get(User, other_id)
    problem = None
    if d.status in (DuelStatus.active, DuelStatus.finished) or (d.status == DuelStatus.expired and d.started_at):
        # Hidden until the race starts, so nobody can prepare.
        p = db.get(Problem, d.problem_id)
        links = db.scalars(select(ProblemLink).where(ProblemLink.problem_id == p.id, ProblemLink.added_by_id.is_(None))).all()
        problem = {"id": p.id, "title": p.title, "difficulty": p.difficulty, "links": [{"platform": x.platform, "url": x.url} for x in links]}
    left = 0
    if d.status == DuelStatus.active:
        left = max(0, int((as_utc(d.started_at) + timedelta(minutes=DUEL_MINUTES) - utcnow()).total_seconds()))
    return {
        "id": d.id, "status": d.status, "opponent": public_user(other), "incoming": d.opponent_id == user.id, "problem": problem,
        "difficulty": db.scalar(select(Problem.difficulty).where(Problem.id == d.problem_id)),
        "seconds_left": left, "won": None if d.winner_id is None else d.winner_id == user.id, "created_at": d.created_at,
    }


def my_duels(db: Session, user: User) -> list[dict]:
    _expire_duels(db, user.id)
    rows = db.scalars(select(Duel).where(or_(Duel.challenger_id == user.id, Duel.opponent_id == user.id))
                      .order_by(Duel.created_at.desc()).limit(20)).all()
    return [duel_view(db, user, d) for d in rows]


def respond(db: Session, user: User, duel_id: uuid.UUID, accept: bool) -> Duel:
    _expire_duels(db, user.id)
    d = _duel(db, user.id, duel_id)
    if d.status != DuelStatus.pending:
        _fail(status.HTTP_409_CONFLICT, "This invite is no longer open")
    if accept and d.opponent_id != user.id:
        _fail(status.HTTP_403_FORBIDDEN, "Only the challenged player can accept")
    if accept:
        busy = db.scalar(select(Duel.id).where(Duel.status == DuelStatus.active, or_(
            Duel.challenger_id.in_((d.challenger_id, d.opponent_id)), Duel.opponent_id.in_((d.challenger_id, d.opponent_id)))))
        if busy:
            _fail(status.HTTP_409_CONFLICT, "One of you is already in a live duel")
        d.status, d.started_at = DuelStatus.active, utcnow()
    else:  # decline, or the challenger cancelling
        d.status = DuelStatus.declined
    db.commit()
    realtime.notify(d.challenger_id if user.id == d.opponent_id else d.opponent_id, "duel")
    return d


def finish(db: Session, user: User, duel_id: uuid.UUID, *, solved: bool) -> Duel:
    """First "I solved it" wins; giving up hands the win to the other player."""
    _expire_duels(db, user.id)
    d = _duel(db, user.id, duel_id)
    other = d.opponent_id if d.challenger_id == user.id else d.challenger_id
    # Conditional update so two simultaneous claims can't both win.
    won = db.execute(update(Duel).where(Duel.id == d.id, Duel.status == DuelStatus.active)
                     .values(status=DuelStatus.finished, winner_id=user.id if solved else other, ended_at=utcnow()))
    if not won.rowcount:
        _fail(status.HTTP_409_CONFLICT, "This duel is already over")
    db.commit()
    db.refresh(d)
    if solved:
        tracking_service.update_problem(db, user, d.problem_id, new_status=ProblemStatus.solved, confidence=None,
                                        add_seconds=None, own_answer=None, fields_set=set())
    realtime.notify(other, "duel")
    return d
