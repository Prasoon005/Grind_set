"""Module 8: XP and badges, friends, chat, sharing, leagues, duels, feedback, realtime nudges."""

import asyncio
import uuid

from fastapi import APIRouter, Request, WebSocket, WebSocketDisconnect, status

from app.api.deps import DB, CurrentUser
from app.core import realtime, security
from app.core.config import settings
from app.core.db import SessionLocal
from app.core.rate_limit import limiter
from app.models import Feedback, User
from app.schemas.auth import MessageResponse
from app.schemas.social import (
    ChatOut,
    DuelIn,
    DuelOut,
    FeedbackIn,
    FriendRequestIn,
    FriendsOut,
    GameProfile,
    InboxOut,
    LeagueIn,
    LeagueJoin,
    LeagueOut,
    LeagueSummary,
    MessageIn,
    SharedOut,
    ShareIn,
)
from app.services import game_service
from app.services import social_service as svc

router = APIRouter(tags=["social"])


@router.get("/game/profile", response_model=GameProfile)
def game_profile(db: DB, user: CurrentUser) -> dict:
    return game_service.profile(db, user)


@router.get("/social/inbox", response_model=InboxOut)
def inbox(db: DB, user: CurrentUser) -> dict:
    return svc.inbox_counts(db, user)


# ---------------- friends ----------------
@router.get("/friends", response_model=FriendsOut)
def friends(db: DB, user: CurrentUser) -> dict:
    return svc.friends_overview(db, user)


@router.post("/friends", response_model=MessageResponse)
@limiter.limit("15/minute")
def add_friend(request: Request, body: FriendRequestIn, db: DB, user: CurrentUser) -> MessageResponse:
    return MessageResponse(message=svc.send_request(db, user, body.username))


@router.post("/friends/{request_id}/accept", response_model=MessageResponse)
def accept_friend(request_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    svc.accept_request(db, user, request_id)
    return MessageResponse(message="You're now friends")


@router.delete("/friends/{request_id}", response_model=MessageResponse)
def remove_friend(request_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    svc.remove_friendship(db, user, request_id)
    return MessageResponse(message="Removed")


# ---------------- chat + sharing ----------------
@router.get("/chat/{friend_id}", response_model=list[ChatOut])
def chat_thread(friend_id: uuid.UUID, db: DB, user: CurrentUser) -> list:
    return svc.chat_thread(db, user, friend_id)


@router.post("/chat/{friend_id}", response_model=ChatOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("40/minute")
def chat_send(request: Request, friend_id: uuid.UUID, body: MessageIn, db: DB, user: CurrentUser):  # noqa: ANN201
    return svc.send_message(db, user, friend_id, body.body)


@router.get("/shares", response_model=list[SharedOut])
def shares(db: DB, user: CurrentUser) -> list[dict]:
    return svc.shared_with_me(db, user)


@router.post("/shares", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("20/minute")
def share(request: Request, body: ShareIn, db: DB, user: CurrentUser) -> MessageResponse:
    svc.share_problem(db, user, body.friend_id, body.problem_id, (body.message or "").strip() or None)
    return MessageResponse(message="Shared")


# ---------------- leagues ----------------
@router.get("/leagues", response_model=list[LeagueSummary])
def leagues(db: DB, user: CurrentUser) -> list[dict]:
    return svc.my_leagues(db, user)


@router.post("/leagues", response_model=LeagueOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def create_league(request: Request, body: LeagueIn, db: DB, user: CurrentUser) -> dict:
    return svc.leaderboard(db, user, svc.create_league(db, user, body.name).id)


@router.post("/leagues/join", response_model=LeagueOut)
@limiter.limit("10/minute")
def join_league(request: Request, body: LeagueJoin, db: DB, user: CurrentUser) -> dict:
    return svc.leaderboard(db, user, svc.join_league(db, user, body.code).id)


@router.get("/leagues/{league_id}", response_model=LeagueOut)
def leaderboard(league_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return svc.leaderboard(db, user, league_id)


@router.delete("/leagues/{league_id}", response_model=MessageResponse)
def leave_league(league_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    svc.leave_league(db, user, league_id)
    return MessageResponse(message="You left the league")


# ---------------- duels ----------------
@router.get("/duels", response_model=list[DuelOut])
def duels(db: DB, user: CurrentUser) -> list[dict]:
    return svc.my_duels(db, user)


@router.post("/duels", response_model=DuelOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def challenge(request: Request, body: DuelIn, db: DB, user: CurrentUser) -> dict:
    return svc.duel_view(db, user, svc.challenge(db, user, body.friend_id, body.difficulty))


@router.post("/duels/{duel_id}/accept", response_model=DuelOut)
def accept_duel(duel_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return svc.duel_view(db, user, svc.respond(db, user, duel_id, accept=True))


@router.post("/duels/{duel_id}/decline", response_model=DuelOut)
def decline_duel(duel_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return svc.duel_view(db, user, svc.respond(db, user, duel_id, accept=False))


@router.post("/duels/{duel_id}/solved", response_model=DuelOut)
def duel_solved(duel_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return svc.duel_view(db, user, svc.finish(db, user, duel_id, solved=True))


@router.post("/duels/{duel_id}/forfeit", response_model=DuelOut)
def duel_forfeit(duel_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return svc.duel_view(db, user, svc.finish(db, user, duel_id, solved=False))


# ---------------- feedback ----------------
@router.post("/feedback", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def send_feedback(request: Request, body: FeedbackIn, db: DB, user: CurrentUser) -> MessageResponse:
    db.add(Feedback(user_id=user.id, category=body.category, message=body.message, page=body.page))
    db.commit()
    return MessageResponse(message="Thanks, got it!")


# ---------------- realtime ----------------
def _user_from_token(token: str) -> uuid.UUID | None:
    try:
        user_id = uuid.UUID(security.decode_token(token, "access")["sub"])
    except (security.TokenError, ValueError, KeyError):
        return None
    with SessionLocal() as db:
        user = db.get(User, user_id)
        return user.id if user and user.is_active and user.is_verified else None


@router.websocket("/ws")
async def ws(socket: WebSocket) -> None:
    """The first message must be the access token (kept out of the URL so it never lands in logs)."""
    origin = socket.headers.get("origin")
    if origin and origin not in settings.cors_origins:
        await socket.close(code=4403)
        return
    await socket.accept()
    user_id = None
    try:
        first = await asyncio.wait_for(socket.receive_text(), timeout=10)
        user_id = await asyncio.to_thread(_user_from_token, first)
        if user_id is None:
            await socket.close(code=4401)
            return
        await realtime.register(user_id, socket)
        await socket.send_json({"type": "ready"})
        while True:
            text = await socket.receive_text()  # keep-alive pings, or "at:<area>" for friends' presence
            if text.startswith("at:"):
                realtime.set_activity(user_id, text[3:])
    except (WebSocketDisconnect, TimeoutError, RuntimeError):
        pass
    finally:
        if user_id:
            realtime.unregister(user_id, socket)
