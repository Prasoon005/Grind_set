"""Module 2: tracking, timer, summary, heatmap, platform sync."""

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.db import SessionLocal
from app.core.rate_limit import limiter
from app.core.security import utcnow
from app.models import PlatformAccount, Problem, User, UserProblem
from app.models.base import as_utc
from app.models.enums import Platform, ProblemStatus
from app.schemas.auth import MessageResponse
from app.schemas.tracking import (
    AccountIn,
    AccountOut,
    HeatDay,
    StreakOut,
    SummaryOut,
    SyncResult,
    TimerOut,
    TimerStop,
    TrackResult,
    TrackState,
    TrackUpdate,
)
from app.services import sync_service
from app.services import tracking_service as svc

router = APIRouter(tags=["tracking"])


def _state(problem_id: uuid.UUID, up: UserProblem | None) -> TrackState:
    if up is None:
        return TrackState(problem_id=problem_id, status=ProblemStatus.todo, confidence=None, attempts=0, total_time_seconds=0,
                          first_solved_at=None, last_solved_at=None, next_review_at=None, own_answer=None, synced_from=None)
    return TrackState(
        problem_id=problem_id, status=up.status, confidence=up.confidence, attempts=up.attempts or 0,
        total_time_seconds=up.total_time_seconds or 0, first_solved_at=up.first_solved_at, last_solved_at=up.last_solved_at,
        next_review_at=up.next_review_at, own_answer=up.own_answer, synced_from=up.synced_from,
    )


def _result(db: DB, user: User, problem_id: uuid.UUID, up: UserProblem) -> TrackResult:
    s = svc.summary(db, user)
    return TrackResult(
        state=_state(problem_id, up), today_solved=s["today"]["solved"], daily_goal=s["daily_goal"], streak=StreakOut(**s["streak"])
    )


@router.get("/tracking/problems/{problem_id}", response_model=TrackState)
def get_tracking(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> TrackState:
    from app.services.problem_service import visible_to

    if db.scalar(select(Problem.id).where(Problem.id == problem_id, visible_to(user.id))) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    return _state(problem_id, svc.get_state(db, user.id, problem_id))


@router.put("/tracking/problems/{problem_id}", response_model=TrackResult)
def update_tracking(problem_id: uuid.UUID, body: TrackUpdate, db: DB, user: CurrentUser) -> TrackResult:
    up = svc.update_problem(
        db, user, problem_id, new_status=body.status, confidence=body.confidence, add_seconds=body.add_seconds,
        own_answer=body.own_answer, fields_set=body.model_fields_set,
    )
    return _result(db, user, problem_id, up)


# ---------------- timer ----------------
def _timer_out(db: DB, s) -> TimerOut:  # noqa: ANN001
    title = db.scalar(select(Problem.title).where(Problem.id == s.problem_id)) or ""
    elapsed = int((utcnow() - as_utc(s.started_at)).total_seconds())  # type: ignore[operator]
    return TimerOut(problem_id=s.problem_id, problem_title=title, started_at=s.started_at, elapsed_seconds=max(0, elapsed))


@router.get("/tracking/timer", response_model=TimerOut | None)
def get_timer(db: DB, user: CurrentUser) -> TimerOut | None:
    s = svc.active_session(db, user.id)
    return _timer_out(db, s) if s else None


@router.post("/tracking/problems/{problem_id}/timer", response_model=TimerOut)
def start_timer(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> TimerOut:
    return _timer_out(db, svc.start_timer(db, user, problem_id))


@router.post("/tracking/timer/stop", response_model=TrackResult)
def stop_timer(body: TimerStop, db: DB, user: CurrentUser) -> TrackResult:
    s, up = svc.stop_timer(db, user, body.outcome)
    return _result(db, user, s.problem_id, up)


@router.delete("/tracking/timer", response_model=MessageResponse)
def discard_timer(db: DB, user: CurrentUser) -> MessageResponse:
    svc.discard_timer(db, user)
    return MessageResponse(message="Timer discarded")


# ---------------- summary ----------------
@router.get("/tracking/summary", response_model=SummaryOut)
def get_summary(db: DB, user: CurrentUser) -> dict:
    return svc.summary(db, user)


@router.get("/tracking/heatmap", response_model=list[HeatDay])
def get_heatmap(db: DB, user: CurrentUser, days: Annotated[int, Query(ge=7, le=371)] = 371) -> list[HeatDay]:
    return [HeatDay(day=a.day, solved=a.solved_count, revised=a.revised_count, minutes=a.minutes) for a in svc.heatmap(db, user, days)]


# ---------------- platform sync ----------------
def _account_out(a: PlatformAccount) -> AccountOut:
    return AccountOut(platform=a.platform, handle=a.handle, last_synced_at=a.last_synced_at, sync_status=a.sync_status, sync_error=a.sync_error)


def _sync_in_background(user_id: uuid.UUID, platform: Platform) -> None:
    with SessionLocal() as db:
        user = db.get(User, user_id)
        acct = db.scalar(select(PlatformAccount).where(PlatformAccount.user_id == user_id, PlatformAccount.platform == platform))
        if user and acct:
            sync_service.sync_account_locked(db, user, acct)


@router.get("/sync/accounts", response_model=list[AccountOut])
def list_accounts(db: DB, user: CurrentUser) -> list[AccountOut]:
    return [_account_out(a) for a in db.scalars(select(PlatformAccount).where(PlatformAccount.user_id == user.id).order_by(PlatformAccount.platform))]


@router.put("/sync/accounts", response_model=AccountOut)
@limiter.limit("10/minute")
def link_account(request: Request, body: AccountIn, background: BackgroundTasks, db: DB, user: CurrentUser) -> AccountOut:
    handle = sync_service.handle_from_input(body.platform, body.handle)
    sync_service.validate_handle(body.platform, handle)
    acct = db.scalar(select(PlatformAccount).where(PlatformAccount.user_id == user.id, PlatformAccount.platform == body.platform))
    if acct is None:
        acct = PlatformAccount(user_id=user.id, platform=body.platform, handle=handle)
        db.add(acct)
    else:
        acct.handle = handle
    acct.sync_status, acct.sync_error, acct.last_synced_at = "pending", None, None
    db.commit()
    db.refresh(acct)
    background.add_task(_sync_in_background, user.id, body.platform)  # first import runs right after linking
    return _account_out(acct)


@router.delete("/sync/accounts/{platform}", response_model=MessageResponse)
def unlink_account(platform: Platform, db: DB, user: CurrentUser) -> MessageResponse:
    acct = db.scalar(select(PlatformAccount).where(PlatformAccount.user_id == user.id, PlatformAccount.platform == platform))
    if acct:
        db.delete(acct)
        db.commit()
    return MessageResponse(message="Unlinked. Problems already synced stay solved.")


@router.post("/sync/run", response_model=list[SyncResult])
@limiter.limit("6/minute")
def run_sync(request: Request, db: DB, user: CurrentUser) -> list[dict]:
    return sync_service.sync_user(db, user)
