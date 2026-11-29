"""Module 6: mock contests, hints, explain-it checker, AI interviewer, TLE predictor, stress tester."""

import uuid

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.core.security import utcnow
from app.models import InterviewSession, MockContest, Problem
from app.models.base import as_utc
from app.models.enums import ContestStatus
from app.schemas.practice import (
    ContestIn,
    ContestMark,
    ContestOut,
    ContestProblemOut,
    ContestSummary,
    EdgeIn,
    EdgeOut,
    ExplainIn,
    ExplainOut,
    HintIn,
    HintOut,
    InterviewMessage,
    InterviewOut,
    InterviewStart,
    InterviewSummary,
    PracticeProblem,
    StressIn,
    StressOut,
    TleIn,
    TleOut,
)
from app.services import ai_practice
from app.services import practice_service as svc
from app.services.revision_service import visible_links

router = APIRouter(prefix="/practice", tags=["practice"])


def _problem(db: DB, user_id: uuid.UUID, problem_id: uuid.UUID) -> PracticeProblem:
    p = db.get(Problem, problem_id)
    assert p is not None
    links = [{"platform": link.platform, "url": link.url} for link in visible_links(db, user_id, p.id)]
    return PracticeProblem(id=p.id, title=p.title, difficulty=p.difficulty, links=links)


# ---------------- mock contest ----------------
def _contest_out(db: DB, user_id: uuid.UUID, c: MockContest) -> ContestOut:
    left = int((svc.deadline(c) - utcnow()).total_seconds()) if c.status == ContestStatus.active else 0
    items = [
        ContestProblemOut(problem=_problem(db, user_id, i.problem_id), solved=i.solved, solved_at_seconds=i.solved_at_seconds, attempts=i.attempts)
        for i in svc.contest_items(db, c.id)
    ]
    return ContestOut(id=c.id, status=c.status, duration_minutes=c.duration_minutes, started_at=as_utc(c.started_at),
                      seconds_left=max(0, left), problems=items, report=c.report)


@router.get("/contests/active", response_model=ContestOut | None)
def active_contest(db: DB, user: CurrentUser) -> ContestOut | None:
    c = svc.active_contest(db, user)
    return _contest_out(db, user.id, c) if c else None


@router.get("/contests", response_model=list[ContestSummary])
def contest_history(db: DB, user: CurrentUser) -> list[ContestSummary]:
    return [
        ContestSummary(id=c.id, started_at=c.started_at, duration_minutes=c.duration_minutes,
                       solved=(c.report or {}).get("solved", 0), total=(c.report or {}).get("total", 0))
        for c in svc.past_contests(db, user)
    ]


@router.post("/contests", response_model=ContestOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def create_contest(request: Request, body: ContestIn, db: DB, user: CurrentUser) -> ContestOut:
    c = svc.create_contest(db, user, duration=body.duration_minutes, count=body.count, topic=body.topic, company=body.company)
    return _contest_out(db, user.id, c)


@router.get("/contests/{contest_id}", response_model=ContestOut)
def get_contest(contest_id: uuid.UUID, db: DB, user: CurrentUser) -> ContestOut:
    return _contest_out(db, user.id, svc.get_contest(db, user, contest_id))


@router.put("/contests/{contest_id}/problems/{problem_id}", response_model=ContestOut)
def mark_problem(contest_id: uuid.UUID, problem_id: uuid.UUID, body: ContestMark, db: DB, user: CurrentUser) -> ContestOut:
    return _contest_out(db, user.id, svc.mark_contest_problem(db, user, contest_id, problem_id, body.solved))


@router.post("/contests/{contest_id}/finish", response_model=ContestOut)
def finish_contest(contest_id: uuid.UUID, db: DB, user: CurrentUser, abandon: bool = False) -> ContestOut:
    return _contest_out(db, user.id, svc.end_contest(db, user, contest_id, abandon=abandon))


# ---------------- hints + explain ----------------
@router.get("/hints/{problem_id}", response_model=list[HintOut])
def list_hints(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> list[HintOut]:
    return [HintOut(level=h.level, content=h.content) for h in svc.hints_for(db, user.id, problem_id)]


@router.post("/hints/{problem_id}", response_model=list[HintOut])
@limiter.limit("20/minute")
def take_hint(request: Request, problem_id: uuid.UUID, body: HintIn, db: DB, user: CurrentUser) -> list[HintOut]:
    return [HintOut(level=h.level, content=h.content) for h in svc.take_hint(db, user, problem_id, body.level)]


@router.post("/explain", response_model=ExplainOut)
@limiter.limit("15/minute")
def explain(request: Request, body: ExplainIn, db: DB, user: CurrentUser) -> ExplainOut:
    p = svc.problem_or_404(db, user.id, body.problem_id)
    out, engine = ai_practice.explain_check(
        db, user.id, approach=body.approach, title=p.title, statement=svc.statement_text(db, user.id, p.id),
        topics=svc.topic_slugs(db, p.id), problem_id=p.id,
    )
    return ExplainOut(**out, engine=engine)


# ---------------- interviewer ----------------
def _interview_out(db: DB, user_id: uuid.UUID, s: InterviewSession, engine: str | None = None) -> InterviewOut:
    return InterviewOut(
        id=s.id, status=s.status, problem=_problem(db, user_id, s.problem_id) if s.problem_id else None,
        transcript=s.transcript, scorecard=s.scorecard, engine=engine, language=svc.interview_language(s), created_at=s.created_at,
    )


@router.get("/interviews", response_model=list[InterviewSummary])
def interview_history(db: DB, user: CurrentUser) -> list[InterviewSummary]:
    rows = svc.past_interviews(db, user)
    titles = dict(db.execute(select(Problem.id, Problem.title).where(Problem.id.in_([r.problem_id for r in rows]))).all())
    return [
        InterviewSummary(id=r.id, title=titles.get(r.problem_id, "Problem"), status=r.status,
                         verdict=(r.scorecard or {}).get("verdict"), created_at=r.created_at)
        for r in rows
    ]


@router.post("/interviews", response_model=InterviewOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def start_interview(request: Request, body: InterviewStart, db: DB, user: CurrentUser) -> InterviewOut:
    return _interview_out(db, user.id, svc.start_interview(db, user, body.problem_id, language=body.language))


@router.get("/interviews/{session_id}", response_model=InterviewOut)
def get_interview(session_id: uuid.UUID, db: DB, user: CurrentUser) -> InterviewOut:
    return _interview_out(db, user.id, svc.interview(db, user.id, session_id))


@router.post("/interviews/{session_id}/message", response_model=InterviewOut)
@limiter.limit("20/minute")
def interview_message(request: Request, session_id: uuid.UUID, body: InterviewMessage, db: DB, user: CurrentUser) -> InterviewOut:
    s, engine = svc.answer_interview(db, user, session_id, body.text.strip(), body.code)
    return _interview_out(db, user.id, s, engine)


@router.post("/interviews/{session_id}/finish", response_model=InterviewOut)
@limiter.limit("10/minute")
def finish_interview(request: Request, session_id: uuid.UUID, db: DB, user: CurrentUser) -> InterviewOut:
    return _interview_out(db, user.id, svc.finish_interview(db, user, session_id))


# ---------------- TLE predictor + stress tester ----------------
@router.post("/tle", response_model=TleOut)
@limiter.limit("15/minute")
def tle(request: Request, body: TleIn, db: DB, user: CurrentUser) -> TleOut:
    if body.problem_id:
        svc.problem_or_404(db, user.id, body.problem_id)
    out, engine = ai_practice.predict_tle(
        db, user.id, constraints=body.constraints, code=body.code, language=body.language.value if body.language else None,
        problem_id=body.problem_id,
    )
    return TleOut(**out, engine=engine)


@router.post("/edge-cases", response_model=EdgeOut)
@limiter.limit("10/minute")
def edge_cases(request: Request, body: EdgeIn, db: DB, user: CurrentUser) -> EdgeOut:
    title = statement = None
    if body.problem_id:
        title = svc.problem_or_404(db, user.id, body.problem_id).title
        statement = svc.statement_text(db, user.id, body.problem_id)
    out, engine = ai_practice.edge_cases(db, user.id, title=title, statement=statement, notes=body.notes, problem_id=body.problem_id)
    return EdgeOut(**out, engine=engine)


@router.post("/stress", response_model=StressOut)
@limiter.limit("30/minute")
def stress(request: Request, body: StressIn, user: CurrentUser) -> dict:
    """One test per call, so the browser can show progress and stop at the first mismatch."""
    if body.stdin is None and not body.generator:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Provide a generator or an input")
    return svc.stress_case(
        generator=body.generator, seed=body.seed, stdin=body.stdin,
        solution=(body.solution.language, body.solution.code),
        brute=(body.brute.language, body.brute.code) if body.brute else None,
    )
