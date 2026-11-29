"""Module 9: analytics, contest calendar + upsolve, video links, GATE question log."""

import uuid

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import and_, select

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.models import Problem, Topic, UserProblem, VideoLink
from app.models.enums import ProblemDomain, ProblemStatus
from app.schemas.auth import MessageResponse
from app.schemas.extras import (
    AnalyticsOut,
    CalendarOut,
    GateIn,
    GateOut,
    ReminderIn,
    UpsolveDone,
    UpsolveImport,
    UpsolveIn,
    UpsolveOut,
    VideoIn,
    VideoOut,
)
from app.services import analytics_service, contest_service
from app.services.problem_service import visible_to

router = APIRouter(tags=["extras"])


@router.get("/analytics", response_model=AnalyticsOut)
def analytics(db: DB, user: CurrentUser) -> dict:
    return analytics_service.analytics(db, user)


# ---------------- contests ----------------
@router.get("/contests", response_model=CalendarOut)
@limiter.limit("30/minute")
def calendar(request: Request, db: DB, user: CurrentUser) -> dict:
    return contest_service.calendar(db, user.id)


@router.put("/contests/{contest_id}/reminder", response_model=MessageResponse)
def set_reminder(contest_id: uuid.UUID, body: ReminderIn, db: DB, user: CurrentUser) -> MessageResponse:
    contest_service.set_reminder(db, user.id, contest_id, body.minutes_before)
    return MessageResponse(message="We'll email you before it starts")


@router.delete("/contests/{contest_id}/reminder", response_model=MessageResponse)
def remove_reminder(contest_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    contest_service.remove_reminder(db, user.id, contest_id)
    return MessageResponse(message="Reminder removed")


@router.post("/contests/{contest_id}/upsolve", response_model=UpsolveImport)
@limiter.limit("6/minute")
def import_upsolve(request: Request, contest_id: uuid.UUID, db: DB, user: CurrentUser) -> dict:
    return contest_service.import_codeforces_upsolve(db, user, contest_id)


@router.get("/upsolve", response_model=list[UpsolveOut])
def upsolve(db: DB, user: CurrentUser) -> list[dict]:
    return contest_service.upsolve_list(db, user.id)


@router.post("/upsolve", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
def add_upsolve(body: UpsolveIn, db: DB, user: CurrentUser) -> MessageResponse:
    added = contest_service.add_upsolve(db, user.id, body.problem_id)
    return MessageResponse(message="Added to upsolve" if added else "Already on your list")


@router.put("/upsolve/{item_id}", response_model=MessageResponse)
def mark_upsolve(item_id: uuid.UUID, body: UpsolveDone, db: DB, user: CurrentUser) -> MessageResponse:
    contest_service.set_upsolve_done(db, user.id, item_id, body.done)
    return MessageResponse(message="Saved")


@router.delete("/upsolve/{item_id}", response_model=MessageResponse)
def remove_upsolve(item_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    contest_service.remove_upsolve(db, user.id, item_id)
    return MessageResponse(message="Removed")


# ---------------- videos (each user's own) ----------------
def _video_out(v: VideoLink) -> VideoOut:
    return VideoOut(id=v.id, problem_id=v.problem_id, url=v.url, title=v.title, timestamps=v.timestamps or [], notes=v.notes)


def _target(db: DB, user_id: uuid.UUID, problem_id: uuid.UUID | None, topic_slug: str | None) -> tuple[uuid.UUID | None, uuid.UUID | None]:
    """Exactly one of problem / topic."""
    if (problem_id is None) == (topic_slug is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Give either a problem or a topic")
    if problem_id:
        if db.scalar(select(Problem.id).where(Problem.id == problem_id, visible_to(user_id))) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
        return problem_id, None
    tid = db.scalar(select(Topic.id).where(Topic.slug == topic_slug))
    if tid is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
    return None, tid


def _own_video(db: DB, user_id: uuid.UUID, video_id: uuid.UUID) -> VideoLink:
    v = db.scalar(select(VideoLink).where(VideoLink.id == video_id, VideoLink.user_id == user_id))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Video not found")
    return v


@router.get("/videos", response_model=list[VideoOut])
def list_videos(db: DB, user: CurrentUser, problem_id: uuid.UUID | None = None, topic: str | None = None) -> list[VideoOut]:
    pid, tid = _target(db, user.id, problem_id, topic)
    where = VideoLink.problem_id == pid if pid else VideoLink.topic_id == tid
    return [_video_out(v) for v in db.scalars(select(VideoLink).where(VideoLink.user_id == user.id, where).order_by(VideoLink.created_at))]


@router.post("/videos", response_model=VideoOut, status_code=status.HTTP_201_CREATED)
def add_video(body: VideoIn, db: DB, user: CurrentUser) -> VideoOut:
    pid, tid = _target(db, user.id, body.problem_id, body.topic_slug)
    v = VideoLink(user_id=user.id, problem_id=pid, topic_id=tid, url=body.url, title=body.title.strip(),
                  timestamps=[t.model_dump() for t in sorted(body.timestamps, key=lambda t: t.t)], notes=body.notes)
    db.add(v)
    db.commit()
    return _video_out(v)


@router.delete("/videos/{video_id}", response_model=MessageResponse)
def delete_video(video_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    db.delete(_own_video(db, user.id, video_id))
    db.commit()
    return MessageResponse(message="Removed")


# ---------------- GATE previous-year questions the user practises ----------------
def _gate_out(p: Problem, state: ProblemStatus | None, note: str | None) -> GateOut:
    m = p.meta or {}
    return GateOut(id=p.id, year=m.get("year", 0), paper=m.get("paper", "CS"), number=m.get("number", 0), topic=m.get("topic", ""),
                   marks=m.get("marks", 1), note=note, status=state or ProblemStatus.todo)


@router.get("/gate", response_model=list[GateOut])
def list_gate(db: DB, user: CurrentUser) -> list[GateOut]:
    rows = db.execute(
        select(Problem, UserProblem.status, UserProblem.own_answer)
        .outerjoin(UserProblem, and_(UserProblem.problem_id == Problem.id, UserProblem.user_id == user.id))
        .where(Problem.domain == ProblemDomain.gate, Problem.is_custom.is_(True), Problem.created_by_id == user.id)
    ).all()
    out = [_gate_out(*r) for r in rows]
    return sorted(out, key=lambda g: (-g.year, g.paper, g.number))


@router.post("/gate", response_model=GateOut, status_code=status.HTTP_201_CREATED)
def add_gate(body: GateIn, db: DB, user: CurrentUser) -> GateOut:
    paper = body.paper.strip().upper()
    title = f"GATE {body.year} {paper} Q{body.number}: {body.topic}"
    slug = f"gate-{body.year}-{paper}-{body.number}".lower()
    if db.scalar(select(Problem.id).where(Problem.created_by_id == user.id, Problem.domain == ProblemDomain.gate, Problem.slug == slug)):
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already logged that question")
    p = Problem(title=title, slug=slug, domain=ProblemDomain.gate, tags=["gate"], is_custom=True, created_by_id=user.id,
                meta={"year": body.year, "paper": paper, "number": body.number, "topic": body.topic, "marks": body.marks})
    db.add(p)
    db.flush()
    note = (body.note or "").strip() or None
    db.add(UserProblem(user_id=user.id, problem_id=p.id, status=ProblemStatus.todo, own_answer=note, attempts=0, total_time_seconds=0,
                       hints_used=0, solution_seen=False, srs_stage=0, review_count=0, lapse_count=0))
    db.commit()
    return _gate_out(p, ProblemStatus.todo, note)


@router.delete("/gate/{problem_id}", response_model=MessageResponse)
def delete_gate(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    p = db.scalar(select(Problem).where(Problem.id == problem_id, Problem.domain == ProblemDomain.gate, Problem.created_by_id == user.id))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Question not found")
    db.delete(p)
    db.commit()
    return MessageResponse(message="Removed")
