"""Module 2: per-problem tracking (status, confidence, timer), daily activity, streaks.

Days are counted in the user's own timezone (settings.timezone, IANA name, sent by the browser).
Streaks are always recomputed from activity_days, so backfilled history (e.g. a Codeforces sync)
produces correct streaks too.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import ActivityDay, Problem, SolveSession, User, UserProblem
from app.models.base import as_utc
from app.models.enums import ProblemStatus

SRS_INTERVALS_DAYS = [1, 3, 7, 21]  # spec: revisit after 1, 3, 7, 21 days (Module 5 builds on this)
# Old solves imported by sync don't all become "due" at once; Revise 2 (Module 5) brings them back gradually.
SRS_SCHEDULE_WINDOW_DAYS = 30
MAX_SESSION_SECONDS = 6 * 3600  # a forgotten timer shouldn't log a whole day
MAX_FREEZES = 2


def user_tz(user: User) -> ZoneInfo:
    try:
        return ZoneInfo((user.settings or {}).get("timezone") or "UTC")
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def local_day(user: User, at: datetime | None = None) -> date:
    return (as_utc(at) or utcnow()).astimezone(user_tz(user)).date()


def due_cutoff(user: User) -> datetime:
    """Anything scheduled up to the end of the user's local today is due today (returned in UTC)."""
    return datetime.combine(local_day(user), time.max, tzinfo=user_tz(user)).astimezone(UTC)


def due_clause(user: User):  # noqa: ANN201
    """SQL condition on UserProblem: should be revised today."""
    return or_(UserProblem.status == ProblemStatus.revise_later, UserProblem.next_review_at <= due_cutoff(user))


def _activity(db: Session, user_id: uuid.UUID, day: date) -> ActivityDay:
    row = db.get(ActivityDay, (user_id, day))
    if row is None:
        row = ActivityDay(user_id=user_id, day=day, solved_count=0, revised_count=0, minutes=0, xp_earned=0, freeze_used=False)
        db.add(row)
        db.flush()  # sessions don't autoflush: a second change today must find this row, not add another
    return row


def record_activity(db: Session, user: User, day: date, *, solved: int = 0, revised: int = 0, seconds: int = 0) -> None:
    a = _activity(db, user.id, day)
    a.solved_count = max(0, (a.solved_count or 0) + solved)
    a.revised_count = max(0, (a.revised_count or 0) + revised)
    if seconds:
        a.minutes = max(0, (a.minutes or 0) + round(seconds / 60))


def _is_active(a: ActivityDay) -> bool:
    return (a.solved_count or 0) + (a.revised_count or 0) > 0


def apply_freezes(db: Session, user: User) -> None:
    """Covers missed days since the last active day, if a running streak is at stake and there are enough freezes."""
    if not user.streak_freezes:
        return
    today = local_day(user)
    rows = db.scalars(select(ActivityDay).where(ActivityDay.user_id == user.id, ActivityDay.day < today)).all()
    covered = {a.day for a in rows if _is_active(a) or a.freeze_used}
    if not covered:
        return
    last = max(covered)
    missed = (today - last).days - 1
    if not 0 < missed <= user.streak_freezes or (last - timedelta(days=1)) not in covered:
        return
    for i in range(1, missed + 1):
        _activity(db, user.id, last + timedelta(days=i)).freeze_used = True
    user.streak_freezes -= missed
    db.flush()


def recompute_streak(db: Session, user: User) -> None:
    """current = active days in the run ending today or yesterday; longest = best run ever.

    A frozen day keeps a run alive but doesn't add to it.
    """
    db.flush()
    apply_freezes(db, user)
    rows = db.scalars(select(ActivityDay).where(ActivityDay.user_id == user.id)).all()
    active = {a.day for a in rows if _is_active(a)}
    frozen = {a.day for a in rows if a.freeze_used}
    longest = run = 0
    prev: date | None = None
    for d in sorted(active | frozen):
        if not prev or d - prev != timedelta(days=1):
            run = 0
        if d in active:
            run += 1
        longest = max(longest, run)
        prev = d
    today = local_day(user)
    current = run if prev and (today - prev).days <= 1 else 0
    user.current_streak = current
    user.longest_streak = max(longest, user.longest_streak or 0)
    user.last_active_date = prev


def effective_streak(user: User) -> int:
    """Streak as of now (the stored value can be stale if the user hasn't been active since)."""
    if not user.last_active_date or (local_day(user) - user.last_active_date).days > 1:
        return 0
    return user.current_streak or 0


def get_state(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> UserProblem | None:
    return db.scalar(select(UserProblem).where(UserProblem.user_id == user_id, UserProblem.problem_id == problem_id))


def _get_or_create(db: Session, user: User, problem_id: uuid.UUID) -> UserProblem:
    from app.services.problem_service import visible_to

    if db.scalar(select(Problem.id).where(Problem.id == problem_id, visible_to(user.id))) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    up = get_state(db, user.id, problem_id)
    if up is None:
        up = UserProblem(
            user_id=user.id, problem_id=problem_id, status=ProblemStatus.todo, attempts=0, total_time_seconds=0,
            hints_used=0, solution_seen=False, srs_stage=0, review_count=0, lapse_count=0,
        )
        try:
            with db.begin_nested():  # another request may create the same row at the same moment
                db.add(up)
        except IntegrityError:
            up = get_state(db, user.id, problem_id)
            assert up is not None
    return up


def mark_solved(db: Session, user: User, up: UserProblem, at: datetime, *, synced_from: str | None = None) -> bool:
    """Returns True if this was a new solve (counted in activity)."""
    if up.status == ProblemStatus.solved and up.first_solved_at:
        up.last_solved_at = max(as_utc(up.last_solved_at) or at, at)
        return False
    up.status = ProblemStatus.solved
    prev = as_utc(up.first_solved_at)
    up.first_solved_at = min(prev, at) if prev else at
    up.last_solved_at = at
    up.attempts = max(up.attempts or 0, 1)
    if synced_from:
        up.synced_from = synced_from
    if up.next_review_at is None and (utcnow() - at).days <= SRS_SCHEDULE_WINDOW_DAYS:
        up.srs_stage = 0
        up.next_review_at = at + timedelta(days=SRS_INTERVALS_DAYS[0])
    record_activity(db, user, local_day(user, at), solved=1)
    return True


def update_problem(
    db: Session,
    user: User,
    problem_id: uuid.UUID,
    *,
    new_status: ProblemStatus | None,
    confidence: int | None,
    add_seconds: int | None,
    own_answer: str | None,
    fields_set: set[str],
) -> UserProblem:
    up = _get_or_create(db, user, problem_id)
    now = utcnow()

    if new_status is not None and new_status != up.status:
        old = up.status
        if new_status == ProblemStatus.solved:
            mark_solved(db, user, up, now)
        else:
            if old == ProblemStatus.solved and up.first_solved_at and local_day(user, up.first_solved_at) == local_day(user):
                # Undo of a solve made today (misclick): take it back out of today's count.
                record_activity(db, user, local_day(user), solved=-1)
                up.first_solved_at = up.last_solved_at = None
                up.next_review_at = None
            if new_status in (ProblemStatus.attempted, ProblemStatus.stuck):
                up.attempts = (up.attempts or 0) + 1
            up.status = new_status

    if "confidence" in fields_set:
        up.confidence = confidence
        if confidence is not None:
            # 3 = "hint li", 2 or less = "solution dekha" (feeds revision priority in Module 5)
            up.hints_used = max(up.hints_used or 0, 1) if confidence <= 3 else up.hints_used
            up.solution_seen = confidence <= 2

    if add_seconds:
        up.total_time_seconds = max(0, (up.total_time_seconds or 0) + add_seconds)
        record_activity(db, user, local_day(user), seconds=add_seconds)

    if "own_answer" in fields_set:
        up.own_answer = own_answer or None

    db.flush()
    recompute_streak(db, user)
    db.commit()
    db.refresh(up)
    return up


# ---------------- timer ----------------
def active_session(db: Session, user_id: uuid.UUID) -> SolveSession | None:
    return db.scalar(
        select(SolveSession).where(SolveSession.user_id == user_id, SolveSession.ended_at.is_(None)).order_by(SolveSession.started_at.desc()).limit(1)
    )


def _close(db: Session, user: User, s: SolveSession, outcome: ProblemStatus | None) -> int:
    now = utcnow()
    secs = int(min(MAX_SESSION_SECONDS, max(0, (now - as_utc(s.started_at)).total_seconds())))  # type: ignore[operator]
    s.ended_at = now
    s.duration_seconds = secs
    s.outcome = outcome
    up = _get_or_create(db, user, s.problem_id)
    up.total_time_seconds = (up.total_time_seconds or 0) + secs
    record_activity(db, user, local_day(user, s.started_at), seconds=secs)
    return secs


def start_timer(db: Session, user: User, problem_id: uuid.UUID) -> SolveSession:
    _get_or_create(db, user, problem_id)
    current = active_session(db, user.id)
    if current is not None:
        if current.problem_id == problem_id:
            return current
        _close(db, user, current, None)
    s = SolveSession(user_id=user.id, problem_id=problem_id, started_at=utcnow(), duration_seconds=0)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def stop_timer(db: Session, user: User, outcome: ProblemStatus | None) -> tuple[SolveSession, UserProblem]:
    s = active_session(db, user.id)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No timer running")
    _close(db, user, s, outcome)
    db.commit()
    up = update_problem(db, user, s.problem_id, new_status=outcome, confidence=None, add_seconds=None, own_answer=None, fields_set=set())
    db.refresh(s)
    return s, up


def discard_timer(db: Session, user: User) -> None:
    s = active_session(db, user.id)
    if s is not None:
        db.delete(s)
        db.commit()


# ---------------- summary / heatmap ----------------
def heatmap(db: Session, user: User, days: int) -> list[ActivityDay]:
    start = local_day(user) - timedelta(days=days - 1)
    return list(
        db.scalars(select(ActivityDay).where(ActivityDay.user_id == user.id, ActivityDay.day >= start).order_by(ActivityDay.day))
    )


def summary(db: Session, user: User) -> dict:
    today = local_day(user)
    a = db.get(ActivityDay, (user.id, today))
    counts = dict(
        db.execute(select(UserProblem.status, func.count()).where(UserProblem.user_id == user.id).group_by(UserProblem.status)).all()
    )
    by_diff = dict(
        db.execute(
            select(Problem.difficulty, func.count())
            .join(UserProblem, UserProblem.problem_id == Problem.id)
            .where(UserProblem.user_id == user.id, UserProblem.status == ProblemStatus.solved)
            .group_by(Problem.difficulty)
        ).all()
    )
    recent = db.execute(
        select(Problem.id, Problem.title, Problem.difficulty, UserProblem.last_solved_at, UserProblem.confidence)
        .join(UserProblem, UserProblem.problem_id == Problem.id)
        .where(UserProblem.user_id == user.id, UserProblem.status == ProblemStatus.solved)
        .order_by(UserProblem.last_solved_at.desc().nulls_last())
        .limit(6)
    ).all()
    total_seconds = db.scalar(select(func.coalesce(func.sum(UserProblem.total_time_seconds), 0)).where(UserProblem.user_id == user.id)) or 0
    due = db.scalar(
        select(func.count()).where(UserProblem.user_id == user.id, due_clause(user))
    ) or 0
    return {
        "today": {"day": today, "solved": a.solved_count if a else 0, "revised": a.revised_count if a else 0, "minutes": a.minutes if a else 0},
        "daily_goal": int((user.settings or {}).get("daily_goal", 3)),
        "streak": {"current": effective_streak(user), "longest": user.longest_streak or 0, "freezes": user.streak_freezes or 0},
        "counts": {s.value: counts.get(s, 0) for s in ProblemStatus if s != ProblemStatus.todo},
        "solved_by_difficulty": {(d.value if d else "unrated"): n for d, n in by_diff.items()},
        "total_minutes": round(total_seconds / 60),
        "due_for_revision": due,
        "recent": [
            {"id": r.id, "title": r.title, "difficulty": r.difficulty, "solved_at": r.last_solved_at, "confidence": r.confidence} for r in recent
        ],
    }
