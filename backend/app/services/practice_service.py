"""Module 6: mock contests, levelled hints, AI interviewer, stress tester."""

import random
import uuid
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    CodeSubmission,
    Company,
    HintRequest,
    InterviewSession,
    MockContest,
    MockContestProblem,
    Problem,
    ProblemStatement,
    ProblemTopic,
    Topic,
    User,
    UserProblem,
    problem_companies,
)
from app.models.base import as_utc
from app.models.enums import ContestStatus, Difficulty, Language, ProblemDomain, ProblemStatus
from app.services import ai_practice, judge_service, tracking_service
from app.services.problem_service import visible_to

DURATIONS = (45, 60, 90)
# Difficulty of each slot, easiest first.
SLOTS = {2: [(Difficulty.easy, Difficulty.medium), (Difficulty.medium, Difficulty.hard)],
         3: [(Difficulty.easy,), (Difficulty.medium,), (Difficulty.hard, Difficulty.medium)]}
MAX_INTERVIEW_ANSWERS = 15


def problem_or_404(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> Problem:
    p = db.scalar(select(Problem).where(Problem.id == problem_id, visible_to(user_id)))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    return p


def statement_text(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> str | None:
    """Context for the AI: the user's own pasted text first, else the shared openly licensed one."""
    own = db.scalar(select(ProblemStatement.body).where(ProblemStatement.problem_id == problem_id, ProblemStatement.user_id == user_id))
    return own or db.scalar(select(ProblemStatement.body).where(ProblemStatement.problem_id == problem_id, ProblemStatement.user_id.is_(None)))


def topic_slugs(db: Session, problem_id: uuid.UUID) -> list[str]:
    q = select(Topic.slug).join(ProblemTopic, ProblemTopic.topic_id == Topic.id).where(ProblemTopic.problem_id == problem_id)
    return list(db.scalars(q.order_by(Topic.order_index)))


def _unsolved(user_id: uuid.UUID):
    done = select(UserProblem.problem_id).where(
        UserProblem.user_id == user_id, UserProblem.status.in_((ProblemStatus.solved, ProblemStatus.revise_later))
    )
    return select(Problem.id, Problem.difficulty).where(
        visible_to(user_id), Problem.domain == ProblemDomain.dsa, Problem.is_premium.is_(False), Problem.id.not_in(done)
    )


def pick_problems(db: Session, user_id: uuid.UUID, count: int, *, topic: str | None, company: str | None, rng: random.Random) -> list[uuid.UUID]:
    """Unsolved problems with a difficulty ramp, drawn from the most popular ones that match."""
    stmt = _unsolved(user_id)
    if topic:
        tid = db.scalar(select(Topic.id).where(Topic.slug == topic))
        if tid is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
        stmt = stmt.where(Problem.id.in_(select(ProblemTopic.problem_id).where(ProblemTopic.topic_id == tid)))
    if company:
        cid = db.scalar(select(Company.id).where(Company.slug == company))
        if cid is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
        stmt = stmt.where(Problem.id.in_(select(problem_companies.c.problem_id).where(problem_companies.c.company_id == cid)))
    stmt = stmt.order_by(Problem.frequency.desc(), Problem.title)

    chosen: list[uuid.UUID] = []
    for difficulties in SLOTS[count]:
        pool: list[uuid.UUID] = []
        for d in difficulties:
            pool = [r.id for r in db.execute(stmt.where(Problem.difficulty == d, Problem.id.not_in(chosen)).limit(80))]
            if pool:
                break
        if not pool:  # this topic has nothing at that level: take anything left
            pool = [r.id for r in db.execute(stmt.where(Problem.id.not_in(chosen)).limit(80))]
        if pool:
            chosen.append(rng.choice(pool))
    return chosen


# =====================================================================
# Mock contest
# =====================================================================
def _contest(db: Session, user_id: uuid.UUID, contest_id: uuid.UUID) -> MockContest:
    c = db.scalar(select(MockContest).where(MockContest.id == contest_id, MockContest.user_id == user_id))
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Contest not found")
    return c


def contest_items(db: Session, contest_id: uuid.UUID) -> list[MockContestProblem]:
    return list(db.scalars(select(MockContestProblem).where(MockContestProblem.contest_id == contest_id).order_by(MockContestProblem.position)))


def deadline(c: MockContest):  # noqa: ANN201
    return as_utc(c.started_at) + timedelta(minutes=c.duration_minutes)  # type: ignore[operator]


def _refresh(db: Session, user: User, c: MockContest) -> MockContest:
    """Pick up solves (tracking or platform sync) and runs made during the contest; close it when time is up."""
    if c.status != ContestStatus.active:
        return c
    start, end = as_utc(c.started_at), deadline(c)
    for item in contest_items(db, c.id):
        up = tracking_service.get_state(db, user.id, item.problem_id)
        solved_at = as_utc(up.first_solved_at) if up and up.status == ProblemStatus.solved else None
        if not item.solved and solved_at and start <= solved_at <= end:  # type: ignore[operator]
            item.solved, item.solved_at_seconds = True, int((solved_at - start).total_seconds())  # type: ignore[operator]
        item.attempts = db.scalar(
            select(func.count()).where(CodeSubmission.user_id == user.id, CodeSubmission.problem_id == item.problem_id,
                                       CodeSubmission.created_at >= start)
        ) or 0
    db.flush()
    if utcnow() >= end:
        _finish(db, user, c, ContestStatus.finished, end)
    db.commit()
    return c


def build_report(db: Session, user: User, c: MockContest) -> dict:
    items = contest_items(db, c.id)
    solved = [i for i in items if i.solved]
    previous = 0
    per_problem = []
    # Time spent on a solved problem = gap since the previous solve.
    took = {}
    for i in sorted(solved, key=lambda x: x.solved_at_seconds or 0):
        took[i.problem_id] = max(0, (i.solved_at_seconds or 0) - previous)
        previous = i.solved_at_seconds or 0
    for i in items:
        hints = db.scalar(
            select(func.count()).where(HintRequest.user_id == user.id, HintRequest.problem_id == i.problem_id, HintRequest.created_at >= c.started_at)
        ) or 0
        per_problem.append({"problem_id": str(i.problem_id), "solved": i.solved, "solved_at_seconds": i.solved_at_seconds,
                            "took_seconds": took.get(i.problem_id), "attempts": i.attempts, "hints": hints})
    used = int((as_utc(c.ended_at) - as_utc(c.started_at)).total_seconds()) if c.ended_at else 0  # type: ignore[operator]
    if items and len(solved) == len(items):
        headline = "Full solve. Interview ready mode. 🏆"
    elif solved:
        headline = f"{len(solved)} of {len(items)} done. Baaki ko upsolve karo."
    else:
        headline = "Koi nahi. Upsolve karo, agli baar pakka."
    return {"solved": len(solved), "total": len(items), "seconds_used": used, "headline": headline, "problems": per_problem}


def _finish(db: Session, user: User, c: MockContest, final: ContestStatus, at) -> None:  # noqa: ANN001
    c.status, c.ended_at = final, at
    c.report = build_report(db, user, c)


def active_contest(db: Session, user: User) -> MockContest | None:
    c = db.scalar(select(MockContest).where(MockContest.user_id == user.id, MockContest.status == ContestStatus.active))
    if c is None:
        return None
    _refresh(db, user, c)
    return c if c.status == ContestStatus.active else None


def create_contest(db: Session, user: User, *, duration: int, count: int, topic: str | None, company: str | None,
                   rng: random.Random | None = None) -> MockContest:
    if active_contest(db, user):
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a contest running. Finish or abandon it first.")
    picked = pick_problems(db, user.id, count, topic=topic, company=company, rng=rng or random.Random())
    if len(picked) < 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Not enough unsolved problems for that choice. Try a wider topic.")
    topic_id = db.scalar(select(Topic.id).where(Topic.slug == topic)) if topic else None
    company_id = db.scalar(select(Company.id).where(Company.slug == company)) if company else None
    c = MockContest(user_id=user.id, topic_id=topic_id, company_id=company_id, duration_minutes=duration, started_at=utcnow(), status=ContestStatus.active)
    db.add(c)
    db.flush()
    for position, pid in enumerate(picked):
        db.add(MockContestProblem(contest_id=c.id, problem_id=pid, position=position, solved=False, attempts=0))
    db.commit()
    return c


def get_contest(db: Session, user: User, contest_id: uuid.UUID) -> MockContest:
    return _refresh(db, user, _contest(db, user.id, contest_id))


def mark_contest_problem(db: Session, user: User, contest_id: uuid.UUID, problem_id: uuid.UUID, solved: bool) -> MockContest:
    c = get_contest(db, user, contest_id)
    if c.status != ContestStatus.active:
        raise HTTPException(status.HTTP_409_CONFLICT, "This contest is over.")
    item = db.get(MockContestProblem, (c.id, problem_id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem isn't part of this contest")
    item.solved = solved
    item.solved_at_seconds = int((utcnow() - as_utc(c.started_at)).total_seconds()) if solved else None  # type: ignore[operator]
    db.flush()
    # Keep tracking (heatmap, streak, revision schedule) in step with the contest.
    tracking_service.update_problem(
        db, user, problem_id, new_status=ProblemStatus.solved if solved else ProblemStatus.attempted,
        confidence=None, add_seconds=None, own_answer=None, fields_set=set(),
    )
    return c


def end_contest(db: Session, user: User, contest_id: uuid.UUID, *, abandon: bool) -> MockContest:
    c = get_contest(db, user, contest_id)
    if c.status == ContestStatus.active:
        _finish(db, user, c, ContestStatus.abandoned if abandon else ContestStatus.finished, utcnow())
        db.commit()
    return c


def past_contests(db: Session, user: User) -> list[MockContest]:
    q = select(MockContest).where(MockContest.user_id == user.id, MockContest.status == ContestStatus.finished)
    return list(db.scalars(q.order_by(MockContest.started_at.desc()).limit(10)))


# =====================================================================
# Levelled hints
# =====================================================================
def hints_for(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> list[HintRequest]:
    problem_or_404(db, user_id, problem_id)
    rows = db.scalars(select(HintRequest).where(HintRequest.user_id == user_id, HintRequest.problem_id == problem_id).order_by(HintRequest.level))
    return list(rows)


def take_hint(db: Session, user: User, problem_id: uuid.UUID, level: int) -> list[HintRequest]:
    """Levels unlock in order; an already taken hint is never regenerated."""
    p = problem_or_404(db, user.id, problem_id)
    have = hints_for(db, user.id, problem_id)
    taken = {h.level for h in have}
    if level in taken:
        return have
    if level != len(taken) + 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Take hint {len(taken) + 1} first.")
    content, _engine = ai_practice.hint(
        db, user.id, level=level, title=p.title, statement=statement_text(db, user.id, p.id), topics=topic_slugs(db, p.id),
        earlier=[h.content for h in have], problem_id=p.id,
    )
    db.add(HintRequest(user_id=user.id, problem_id=p.id, level=level, content=content))
    up = tracking_service._get_or_create(db, user, p.id)
    up.hints_used = max(up.hints_used or 0, level)  # feeds Revise 2 priority
    db.commit()
    return hints_for(db, user.id, problem_id)


# =====================================================================
# AI interviewer
# =====================================================================
def _turn(role: str, text: str, **extra) -> dict:  # noqa: ANN003
    return {"role": role, "text": text, "at": utcnow().isoformat(), **extra}


def interview(db: Session, user_id: uuid.UUID, session_id: uuid.UUID) -> InterviewSession:
    s = db.scalar(select(InterviewSession).where(InterviewSession.id == session_id, InterviewSession.user_id == user_id))
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Interview not found")
    return s


def interview_language(s: InterviewSession) -> str:
    """Kept on the opening turn; English unless the user chose otherwise."""
    return (s.transcript[0].get("lang") if s.transcript else None) or "english"


def start_interview(db: Session, user: User, problem_id: uuid.UUID | None, rng: random.Random | None = None,
                    language: str = "english") -> InterviewSession:
    if problem_id is None:
        rng = rng or random.Random()
        pool = [r.id for r in db.execute(
            _unsolved(user.id).where(Problem.difficulty.in_((Difficulty.easy, Difficulty.medium))).order_by(Problem.frequency.desc()).limit(80))]
        if not pool:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "No unsolved problems left to interview on.")
        problem_id = rng.choice(pool)
    p = problem_or_404(db, user.id, problem_id)
    s = InterviewSession(user_id=user.id, problem_id=p.id, status=ContestStatus.active, transcript=[_turn("interviewer", ai_practice.opening(p.title, language), lang=language)])
    db.add(s)
    db.commit()
    return s


def answer_interview(db: Session, user: User, session_id: uuid.UUID, text: str, code: str | None) -> tuple[InterviewSession, str]:
    s = interview(db, user.id, session_id)
    if s.status != ContestStatus.active or s.problem_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This interview has ended.")
    if sum(1 for t in s.transcript if t["role"] == "candidate") >= MAX_INTERVIEW_ANSWERS:
        raise HTTPException(status.HTTP_409_CONFLICT, "That's a long interview! End it to get your scorecard.")
    p = problem_or_404(db, user.id, s.problem_id)
    mine = _turn("candidate", text, **({"code": code} if code else {}))
    turns = [*s.transcript, mine]
    reply, engine = ai_practice.interviewer_reply(
        db, user.id, title=p.title, statement=statement_text(db, user.id, p.id), turns=turns, code=code or _last_code(turns), problem_id=p.id,
        language=interview_language(s),
    )
    s.transcript = [*turns, _turn("interviewer", reply)]  # new list so the JSON column is saved
    db.commit()
    return s, engine


def _last_code(turns: list[dict]) -> str | None:
    return next((t["code"] for t in reversed(turns) if t.get("code")), None)


def finish_interview(db: Session, user: User, session_id: uuid.UUID) -> InterviewSession:
    s = interview(db, user.id, session_id)
    if s.status != ContestStatus.active:
        return s
    if not any(t["role"] == "candidate" for t in s.transcript):
        s.status, s.ended_at = ContestStatus.abandoned, utcnow()
    else:
        title = db.scalar(select(Problem.title).where(Problem.id == s.problem_id)) or "Problem"
        card, engine = ai_practice.scorecard(db, user.id, title=title, turns=s.transcript, code=_last_code(s.transcript), problem_id=s.problem_id,
                                             language=interview_language(s))
        s.scorecard = {**card, "engine": engine}
        s.status, s.ended_at = ContestStatus.finished, utcnow()
    db.commit()
    return s


def past_interviews(db: Session, user: User) -> list[InterviewSession]:
    q = select(InterviewSession).where(InterviewSession.user_id == user.id, InterviewSession.status != ContestStatus.abandoned)
    return list(db.scalars(q.order_by(InterviewSession.created_at.desc()).limit(10)))


# =====================================================================
# Stress tester
# =====================================================================
def _run(language: Language, code: str, stdin: str, label: str) -> str:
    """Runs one program and returns stdout. Deliberately not saved as a submission."""
    try:
        res = judge_service.run(language, code, stdin, None)
    except judge_service.JudgeError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None
    if not res["accepted"]:
        detail = (res["compile_output"] or res["stderr"] or "").strip()[:600]
        raise ProgramFailed(label, res["status"], detail)
    return res["stdout"] or ""


class ProgramFailed(Exception):
    def __init__(self, program: str, verdict: str, detail: str):
        super().__init__(f"{program}: {verdict}")
        self.program, self.verdict, self.detail = program, verdict, detail


def stress_case(*, generator: str | None, seed: int, stdin: str | None, solution: tuple[Language, str], brute: tuple[Language, str] | None) -> dict:
    """One test: input from the seeded generator (or given), run both programs, compare."""
    out: dict = {"seed": seed, "input": stdin or "", "solution_output": None, "brute_output": None, "match": None, "failed": None}
    try:
        if stdin is None:
            out["input"] = _run(Language.python, generator or "", str(seed), "generator")
        if brute:
            out["brute_output"] = _run(brute[0], brute[1], out["input"], "brute")
        out["solution_output"] = _run(solution[0], solution[1], out["input"], "solution")
        if brute:
            norm = judge_service._normalise
            out["match"] = norm(out["solution_output"]) == norm(out["brute_output"])
    except ProgramFailed as e:
        out["failed"] = {"program": e.program, "verdict": e.verdict, "detail": e.detail}
    return out
