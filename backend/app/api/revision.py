"""Module 5: Revise 2, spaced repetition, revise-only, topic revision, fill-in-the-blanks, Bug Hunt, Pattern Flash."""

import random
import uuid
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.models import Problem
from app.schemas.revision import (
    BlanksCheckIn,
    BlanksCheckOut,
    BlanksOut,
    BugHuntCheckIn,
    BugHuntCheckOut,
    BugHuntOut,
    BugHuntStart,
    CodeProblem,
    FlashAnswerIn,
    FlashAnswerOut,
    FlashCard,
    OverviewOut,
    QueueItemOut,
    QueueRequest,
    RevealNote,
    RevealOut,
    ReviewIn,
    ReviewOut,
    RevLink,
    RevProblem,
    SavedCodeOut,
)
from app.services import revision_service as svc
from app.services.tracking_service import local_day

router = APIRouter(prefix="/revision", tags=["revision"])


def _problem(db: DB, user_id: uuid.UUID, p: Problem) -> RevProblem:
    links = [RevLink(platform=link.platform, url=link.url) for link in svc.visible_links(db, user_id, p.id)]
    return RevProblem(id=p.id, title=p.title, difficulty=p.difficulty, links=links)


@router.get("/overview", response_model=OverviewOut)
def overview(db: DB, user: CurrentUser) -> dict:
    return svc.overview(db, user)


@router.post("/queue", response_model=list[QueueItemOut])
def queue(body: QueueRequest, db: DB, user: CurrentUser) -> list[QueueItemOut]:
    items = svc.build_queue(db, user, body.mode, topic=body.topic, problem_id=body.problem_id, count=body.count)
    return [
        QueueItemOut(
            problem=_problem(db, user.id, i.problem), reasons=i.reasons, confidence=i.state.confidence,
            last_solved_at=i.state.last_solved_at, review_count=i.state.review_count or 0, srs_stage=i.state.srs_stage or 0,
        )
        for i in items
    ]


@router.get("/reveal/{problem_id}", response_model=RevealOut)
def reveal(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> RevealOut:
    r = svc.reveal(db, user.id, problem_id)
    code = r["code"]
    return RevealOut(
        notes=[
            RevealNote(
                id=n.id, raw_text=n.raw_text,
                structured={k: v for k, v in n.structured.items() if not k.startswith("_")} if n.structured else None,
            )
            for n in r["notes"]
        ],
        own_answer=r["own_answer"],
        code=SavedCodeOut(code=code.code, language=code.language, source=code.source) if code else None,
        mistakes=r["mistakes"],
        topics=r["topics"],
    )


@router.post("/review", response_model=ReviewOut)
def review(body: ReviewIn, db: DB, user: CurrentUser) -> ReviewOut:
    if body.mode not in svc.RECALL_MODES:  # drills record themselves when they're graded
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That mode is recorded by its own check")
    up = svc.record_review(db, user, body.problem_id, body.mode, body.result, time_taken_seconds=body.time_taken_seconds)
    assert up is not None
    today = svc.overview(db, user)
    return ReviewOut(
        srs_stage=up.srs_stage, next_review_at=up.next_review_at, mastered=svc.is_mastered(up),
        revised_today=today["revised_today"], streak=today["streak"],
    )


# ---------------- fill in the blanks ----------------
@router.get("/code-problems", response_model=list[CodeProblem])
def code_problems(db: DB, user: CurrentUser) -> list[CodeProblem]:
    return [
        CodeProblem(problem=_problem(db, user.id, p), language=c.language, lines=len(c.code.splitlines()), source=c.source)
        for p, c in svc.problems_with_code(db, user.id)
    ]


@router.get("/fill-blanks/{problem_id}", response_model=BlanksOut)
def fill_blanks(problem_id: uuid.UUID, db: DB, user: CurrentUser, seed: Annotated[int, Query(ge=0, le=1_000_000)] = 0) -> BlanksOut:
    saved = svc.require_code(db, user.id, problem_id)
    blanks = svc.choose_blanks(saved.code, random.Random(f"{problem_id}:{local_day(user)}:{seed}"))
    if not blanks:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That code is too short to blank out.")
    lines = [None if i in blanks else line for i, line in enumerate(saved.code.splitlines(), start=1)]
    p = db.get(Problem, problem_id)
    assert p is not None
    return BlanksOut(problem=_problem(db, user.id, p), language=saved.language, source=saved.source, lines=lines, blanks=blanks)


@router.post("/fill-blanks/{problem_id}/check", response_model=BlanksCheckOut)
def check_fill_blanks(problem_id: uuid.UUID, body: BlanksCheckIn, db: DB, user: CurrentUser) -> BlanksCheckOut:
    saved = svc.require_code(db, user.id, problem_id)
    results = svc.check_blanks(saved.code, body.answers)
    return BlanksCheckOut(results=results, suggested=svc.suggest_result(sum(r["correct"] for r in results), len(results)))


# ---------------- bug hunt ----------------
@router.post("/bug-hunt", response_model=BugHuntOut)
@limiter.limit("12/minute")
def bug_hunt(request: Request, body: BugHuntStart, db: DB, user: CurrentUser) -> BugHuntOut:
    r = svc.start_bug_hunt(db, user, body.problem_id)
    return BugHuntOut(**{**r, "problem": _problem(db, user.id, r["problem"])})


@router.post("/bug-hunt/{challenge_id}/check", response_model=BugHuntCheckOut)
def check_bug_hunt(challenge_id: uuid.UUID, body: BugHuntCheckIn, db: DB, user: CurrentUser) -> dict:
    return svc.check_bug_hunt(db, user, challenge_id, body.lines, body.time_taken_seconds)


# ---------------- pattern flash ----------------
@router.get("/pattern-flash", response_model=list[FlashCard])
def pattern_flash(db: DB, user: CurrentUser, count: Annotated[int, Query(ge=1, le=20)] = 10) -> list[FlashCard]:
    return [FlashCard(problem=_problem(db, user.id, c["problem"]), options=c["options"]) for c in svc.pattern_flash(db, user, count)]


@router.post("/pattern-flash/answer", response_model=FlashAnswerOut)
def pattern_flash_answer(body: FlashAnswerIn, db: DB, user: CurrentUser) -> dict:
    return svc.answer_pattern(db, user, body.problem_id, body.choice, body.time_taken_seconds)
