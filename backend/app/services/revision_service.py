"""Module 5: revision engine.

- Revise 2 weighting: old solves, low confidence, hints/solution used, lapses and weak topics come back first.
- Spaced repetition: 1, 3, 7, 21 days; forgetting resets to the start.
- Recall queues (revise2 / due / topic / single problem) move the schedule; drills (Bug Hunt, Pattern Flash)
  are logged and count as activity but don't move it.

`pick_weight`, `weighted_sample`, `schedule`, `choose_blanks` are pure so they can be tested directly.
"""

import math
import random
import re
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.security import utcnow
from app.models import (
    ActivityDay,
    AiRequest,
    CodeSubmission,
    Mistake,
    Note,
    Problem,
    ProblemLink,
    ProblemTopic,
    RevisionLog,
    Topic,
    User,
    UserProblem,
)
from app.models.base import as_utc
from app.models.enums import AiRequestKind, Language, ProblemStatus, RevisionMode, RevisionResult
from app.services import ai_service
from app.services.problem_service import visible_link, visible_to
from app.services.tracking_service import (
    SRS_INTERVALS_DAYS,
    due_cutoff,
    effective_streak,
    local_day,
    record_activity,
    recompute_streak,
    user_tz,
)

# Problems the user has learnt once and should not forget.
REVISABLE = (ProblemStatus.solved, ProblemStatus.revise_later)
RECALL_MODES = {RevisionMode.revise2, RevisionMode.spaced, RevisionMode.revise_only, RevisionMode.topic, RevisionMode.fill_blanks}


def is_due(user: User, up: UserProblem) -> bool:
    if up.status == ProblemStatus.revise_later:
        return True
    at = as_utc(up.next_review_at)
    return at is not None and at <= due_cutoff(user)


def is_mastered(up: UserProblem) -> bool:
    return up.next_review_at is None and (up.srs_stage or 0) >= len(SRS_INTERVALS_DAYS)


# =====================================================================
# Spaced repetition
# =====================================================================
def schedule(stage: int, result: RevisionResult, *, due: bool, scheduled: bool, now: datetime) -> tuple[int, datetime | None, bool]:
    """Returns (new_stage, next_review_at, changed).

    stage 0..3 = waiting 1/3/7/21 days; stage 4 = mastered (no more automatic reviews).
    Remembering *early* doesn't advance: the point is to recall after the gap.
    """
    top = len(SRS_INTERVALS_DAYS)
    if result == RevisionResult.forgot:
        return 0, now + timedelta(days=SRS_INTERVALS_DAYS[0]), True
    if result == RevisionResult.partial:
        stage = min(stage, top - 1)
        return stage, now + timedelta(days=SRS_INTERVALS_DAYS[stage]), True
    if scheduled and not due:
        return stage, None, False  # caller keeps the existing date
    new_stage = min(stage + 1, top)
    next_at = now + timedelta(days=SRS_INTERVALS_DAYS[new_stage]) if new_stage < top else None
    return new_stage, next_at, True


# =====================================================================
# Revise 2 weighting
# =====================================================================
@dataclass
class Candidate:
    problem_id: uuid.UUID
    days_since: float  # since last solved or reviewed
    confidence: int | None = None
    hints_used: int = 0
    solution_seen: bool = False
    lapses: int = 0
    weakness: float = 0.0  # 0..1, worst topic of this problem
    due: bool = False
    flagged: bool = False  # marked "revise later"


def pick_weight(c: Candidate) -> tuple[float, list[str]]:
    """How strongly a solved problem should come back, plus the human reasons for it."""
    w = 1.0
    reasons: list[tuple[float, str]] = []

    def add(amount: float, reason: str) -> None:
        nonlocal w
        if amount > 0:
            w += amount
            reasons.append((amount, reason))

    add(min(c.days_since / 30, 3.0), f"not touched in {int(c.days_since)} days" if c.days_since >= 7 else "")
    add({5: 0.0, 4: 0.5, 3: 1.0, 2: 1.8, 1: 2.5}.get(c.confidence, 0.6) if c.confidence else 0.6, "low confidence" if c.confidence and c.confidence <= 3 else "")
    if c.solution_seen:
        add(1.0, "you saw the solution")
    elif c.hints_used:
        add(min(c.hints_used, 3) * 0.4, "solved with hints")
    add(min(c.lapses, 3) * 0.6, "forgotten before")
    add(c.weakness * 1.5, "weak topic" if c.weakness >= 0.34 else "")
    add(1.0 if c.due else 0.0, "due today")
    add(1.5 if c.flagged else 0.0, "marked revise later")

    if c.days_since < 1:  # just seen: very unlikely to be useful right now
        w *= 0.1
    reasons.sort(key=lambda r: -r[0])
    return w, [r for _, r in reasons if r][:3]


def weighted_sample(items: list, weights: list[float], k: int, rng: random.Random) -> list:
    """Weighted sampling without replacement (Efraimidis-Spirakis)."""
    keyed = [(math.log(1.0 - rng.random()) / max(w, 1e-9), i) for i, w in enumerate(weights)]
    return [items[i] for _, i in sorted(keyed, reverse=True)[:k]]


def _solved_rows(db: Session, user_id: uuid.UUID, statuses=REVISABLE) -> list[UserProblem]:  # noqa: ANN001
    return list(
        db.scalars(
            select(UserProblem)
            .join(Problem, Problem.id == UserProblem.problem_id)
            .where(UserProblem.user_id == user_id, UserProblem.status.in_(statuses), visible_to(user_id))
        )
    )


def topic_weakness(db: Session, user_id: uuid.UUID) -> dict[uuid.UUID, float]:
    """Per topic: share of the user's tracked problems that went badly (stuck, failed, low confidence, forgotten)."""
    rows = db.execute(
        select(ProblemTopic.topic_id, UserProblem.status, UserProblem.confidence, UserProblem.lapse_count)
        .join(UserProblem, and_(UserProblem.problem_id == ProblemTopic.problem_id, UserProblem.user_id == user_id))
        .where(UserProblem.status != ProblemStatus.todo)
    ).all()
    total: dict[uuid.UUID, int] = {}
    bad: dict[uuid.UUID, int] = {}
    for tid, st, conf, lapses in rows:
        total[tid] = total.get(tid, 0) + 1
        if st in (ProblemStatus.stuck, ProblemStatus.attempted) or (conf and conf <= 2) or (lapses or 0) > 0:
            bad[tid] = bad.get(tid, 0) + 1
    # +2 smoothing so one bad problem doesn't make a whole topic look weak.
    return {tid: bad.get(tid, 0) / (n + 2) for tid, n in total.items()}


def _candidates(db: Session, user: User, ups: list[UserProblem]) -> list[Candidate]:
    weakness = topic_weakness(db, user.id)
    topics_of: dict[uuid.UUID, list[uuid.UUID]] = {}
    if ups:
        for pid, tid in db.execute(
            select(ProblemTopic.problem_id, ProblemTopic.topic_id).where(ProblemTopic.problem_id.in_([u.problem_id for u in ups]))
        ):
            topics_of.setdefault(pid, []).append(tid)
    now = utcnow()
    out = []
    for up in ups:
        seen = [as_utc(d) for d in (up.last_reviewed_at, up.last_solved_at) if d]
        days = (now - max(seen)).total_seconds() / 86400 if seen else 60.0
        out.append(
            Candidate(
                problem_id=up.problem_id, days_since=max(days, 0.0), confidence=up.confidence, hints_used=up.hints_used or 0,
                solution_seen=bool(up.solution_seen), lapses=up.lapse_count or 0,
                weakness=max((weakness.get(t, 0.0) for t in topics_of.get(up.problem_id, [])), default=0.0),
                due=is_due(user, up), flagged=up.status == ProblemStatus.revise_later,
            )
        )
    return out


# =====================================================================
# Queues
# =====================================================================
@dataclass
class QueueItem:
    problem: Problem
    state: UserProblem
    reasons: list[str] = field(default_factory=list)


def _problem(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> Problem:
    p = db.scalar(select(Problem).where(Problem.id == problem_id, visible_to(user_id)).options(selectinload(Problem.links)))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    return p


def visible_links(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> list:
    return list(db.scalars(select(ProblemLink).where(ProblemLink.problem_id == problem_id, visible_link(user_id)).order_by(ProblemLink.platform)))


def build_queue(
    db: Session,
    user: User,
    mode: RevisionMode,
    *,
    topic: str | None = None,
    problem_id: uuid.UUID | None = None,
    count: int | None = None,
    rng: random.Random | None = None,
) -> list[QueueItem]:
    rng = rng or random.Random()

    if mode == RevisionMode.revise_only:
        if problem_id is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "problem_id is required")
        p = _problem(db, user.id, problem_id)
        up = db.scalar(select(UserProblem).where(UserProblem.user_id == user.id, UserProblem.problem_id == p.id))
        if up is None or up.status not in REVISABLE:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Solve this problem first, then revise it.")
        return [QueueItem(p, up, pick_weight(_candidates(db, user, [up])[0])[1])]

    ups = _solved_rows(db, user.id)
    if mode == RevisionMode.topic:
        tid = db.scalar(select(Topic.id).where(Topic.slug == topic)) if topic else None
        if tid is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
        in_topic = set(db.scalars(select(ProblemTopic.problem_id).where(ProblemTopic.topic_id == tid)))
        ups = [u for u in ups if u.problem_id in in_topic]
    elif mode == RevisionMode.spaced:
        ups = [u for u in ups if is_due(user, u)]
    elif mode != RevisionMode.revise2:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That mode has its own screen")

    cands = _candidates(db, user, ups)
    weighted = [pick_weight(c) for c in cands]
    k = count or {RevisionMode.revise2: 2, RevisionMode.topic: 5}.get(mode, 20)
    if mode == RevisionMode.spaced:  # most overdue first, deterministic
        order = sorted(range(len(ups)), key=lambda i: (as_utc(ups[i].next_review_at) or utcnow(), -weighted[i][0]))[:k]
    else:
        order = weighted_sample(list(range(len(ups))), [w for w, _ in weighted], k, rng)
    return [QueueItem(_problem(db, user.id, ups[i].problem_id), ups[i], weighted[i][1]) for i in order]


# =====================================================================
# Recording a review
# =====================================================================
def record_review(
    db: Session,
    user: User,
    problem_id: uuid.UUID,
    mode: RevisionMode,
    result: RevisionResult,
    *,
    time_taken_seconds: int | None = None,
    score: int | None = None,
    details: dict | None = None,
) -> UserProblem | None:
    """Logs the attempt; recall modes also move the spaced-repetition schedule."""
    _problem(db, user.id, problem_id)
    up = db.scalar(select(UserProblem).where(UserProblem.user_id == user.id, UserProblem.problem_id == problem_id))
    revisable = up is not None and up.status in REVISABLE
    if mode in RECALL_MODES and not revisable:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Solve this problem first, then revise it.")

    now = utcnow()
    today = local_day(user)
    # One problem counts once per day towards activity, however many drills are run on it.
    day_start = datetime.combine(today, time.min, tzinfo=user_tz(user))
    already = db.scalar(
        select(func.count()).where(
            RevisionLog.user_id == user.id, RevisionLog.problem_id == problem_id,
            RevisionLog.created_at >= day_start.astimezone(UTC),
        )
    )
    db.add(RevisionLog(
        user_id=user.id, problem_id=problem_id, mode=mode, result=result, score=score,
        time_taken_seconds=time_taken_seconds, details=details or {}, created_at=now,
    ))

    if mode in RECALL_MODES:
        assert up is not None
        stage, next_at, changed = schedule(
            up.srs_stage or 0, result, due=is_due(user, up), scheduled=up.next_review_at is not None, now=now
        )
        if changed:
            up.srs_stage, up.next_review_at = stage, next_at
        up.last_reviewed_at = now
        up.review_count = (up.review_count or 0) + 1
        if result == RevisionResult.forgot:
            up.lapse_count = (up.lapse_count or 0) + 1
        if up.status == ProblemStatus.revise_later and up.first_solved_at and result == RevisionResult.remembered:
            up.status = ProblemStatus.solved

    if revisable and not already:
        record_activity(db, user, today, revised=1)
    db.flush()
    recompute_streak(db, user)
    db.commit()
    return up


# =====================================================================
# Reveal + saved code
# =====================================================================
def _looks_like_code(text: str) -> bool:
    return len(text.splitlines()) >= 4 and bool(re.search(r"[{};]|\bdef |\breturn\b|\bfor\b.*:", text))


def guess_language(code: str) -> Language:
    if re.search(r"#include|std::|cout|vector<|->", code) and "def " not in code:
        return Language.cpp
    if re.search(r"\bpublic\s+(static\s+)?\w|System\.out|ArrayList|HashMap<", code):
        return Language.java
    if re.search(r"^\s*(def|class)\s+\w+.*:\s*$", code, re.M) or "self." in code:
        return Language.python
    return Language.cpp


@dataclass
class SavedCode:
    code: str
    language: Language
    source: str  # accepted / note / answer


def saved_code(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> SavedCode | None:
    """The user's own solution: last accepted run, else a note snippet, else their written answer."""
    sub = db.scalar(
        select(CodeSubmission)
        .where(CodeSubmission.user_id == user_id, CodeSubmission.problem_id == problem_id, CodeSubmission.is_accepted.is_(True))
        .order_by(CodeSubmission.created_at.desc())
        .limit(1)
    )
    if sub:
        return SavedCode(sub.code, sub.language, "accepted")
    note = db.scalar(
        select(Note)
        .where(Note.user_id == user_id, Note.problem_id == problem_id, Note.code_snippet.is_not(None), Note.code_snippet != "")
        .order_by(Note.updated_at.desc())
        .limit(1)
    )
    if note and note.code_snippet:
        return SavedCode(note.code_snippet, note.code_language or guess_language(note.code_snippet), "note")
    answer = db.scalar(select(UserProblem.own_answer).where(UserProblem.user_id == user_id, UserProblem.problem_id == problem_id))
    if answer and _looks_like_code(answer):
        return SavedCode(answer, guess_language(answer), "answer")
    return None


def require_code(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> SavedCode:
    _problem(db, user_id, problem_id)
    found = saved_code(db, user_id, problem_id)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No saved code for this problem yet. Solve it in the editor or add code to a note.")
    return found


def problems_with_code(db: Session, user_id: uuid.UUID) -> list[tuple[Problem, SavedCode]]:
    ups = _solved_rows(db, user_id)
    out = []
    for up in sorted(ups, key=lambda u: as_utc(u.last_solved_at) or utcnow(), reverse=True):
        code = saved_code(db, user_id, up.problem_id)
        if code:
            out.append((_problem(db, user_id, up.problem_id), code))
        if len(out) >= 60:
            break
    return out


def reveal(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> dict:
    _problem(db, user_id, problem_id)
    notes = db.scalars(select(Note).where(Note.user_id == user_id, Note.problem_id == problem_id).order_by(Note.updated_at.desc()).limit(10)).all()
    mistakes = db.scalars(
        select(Mistake.description).where(Mistake.user_id == user_id, Mistake.problem_id == problem_id).order_by(Mistake.created_at.desc()).limit(8)
    ).all()
    topics = db.execute(
        select(Topic.slug, Topic.name).join(ProblemTopic, ProblemTopic.topic_id == Topic.id)
        .where(ProblemTopic.problem_id == problem_id).order_by(Topic.order_index)
    ).all()
    return {
        "notes": list(notes),
        "own_answer": db.scalar(select(UserProblem.own_answer).where(UserProblem.user_id == user_id, UserProblem.problem_id == problem_id)),
        "code": saved_code(db, user_id, problem_id),
        "mistakes": list(dict.fromkeys(mistakes)),
        "topics": [{"slug": s, "name": n} for s, n in topics],
    }


# =====================================================================
# Overview
# =====================================================================
def overview(db: Session, user: User) -> dict:
    ups = _solved_rows(db, user.id)
    due = [u for u in ups if is_due(user, u)]
    upcoming: dict = {}
    for u in ups:
        at = as_utc(u.next_review_at)
        if at and not is_due(user, u):
            d = local_day(user, at)
            upcoming[d] = upcoming.get(d, 0) + 1
    today = local_day(user)
    since = utcnow() - timedelta(days=30)
    results = dict(
        db.execute(
            select(RevisionLog.result, func.count())
            .where(RevisionLog.user_id == user.id, RevisionLog.created_at >= since, RevisionLog.mode.in_(RECALL_MODES))
            .group_by(RevisionLog.result)
        ).all()
    )
    total_reviews = sum(results.values())
    retention = None
    if total_reviews:
        retention = round(100 * (results.get(RevisionResult.remembered, 0) + 0.5 * results.get(RevisionResult.partial, 0)) / total_reviews)
    recent = db.execute(
        select(RevisionLog, Problem.title)
        .join(Problem, Problem.id == RevisionLog.problem_id)
        .where(RevisionLog.user_id == user.id)
        .order_by(RevisionLog.created_at.desc())
        .limit(8)
    ).all()
    activity_today = db.get(ActivityDay, (user.id, today))
    return {
        "pool": len(ups),
        "due": len(due),
        "mastered": sum(1 for u in ups if is_mastered(u)),
        "revised_today": activity_today.revised_count if activity_today else 0,
        "retention_30d": retention,
        "reviews_30d": total_reviews,
        "upcoming": [{"day": today + timedelta(days=i), "count": upcoming.get(today + timedelta(days=i), 0)} for i in range(1, 8)],
        "streak": effective_streak(user),
        "recent": [
            {"problem_id": log.problem_id, "title": title, "mode": log.mode, "result": log.result, "at": log.created_at}
            for log, title in recent
        ],
    }


# =====================================================================
# Fill in the blanks
# =====================================================================
_SKIP_LINE = re.compile(
    r"^\s*($|[{}()\[\];,]+\s*$|//|/\*|\*|#|import\b|from\b|using\b|package\b|public:|private:|class\b|struct\b|else\s*\{?\s*$|try\b|return\s*;?\s*$|break\s*;?\s*$|continue\s*;?\s*$)"
)
_KEY_PATTERNS: list[tuple[int, re.Pattern[str]]] = [
    (5, re.compile(r"\bwhile\b")),
    (5, re.compile(r"\b(dp|memo|best|ans|res|result|dist)\w*\b.*=")),
    (4, re.compile(r"\b(max|min)\s*\(")),
    (4, re.compile(r"\b(mid|lo|hi|left|right|l|r)\s*=")),
    (3, re.compile(r"\bif\b|\belif\b")),
    (3, re.compile(r"[+\-*/^|&]=|\+\+|--")),
    (3, re.compile(r"\.(push|pop|append|add|insert|emplace|offer|poll|erase|remove)\w*\(")),
    (2, re.compile(r"\bfor\b")),
    (2, re.compile(r"\breturn\b")),
    (1, re.compile(r"=")),
]


def choose_blanks(code: str, rng: random.Random) -> list[int]:
    """1-based line numbers of the "key lines" to hide: loop conditions, updates, recurrences."""
    lines = code.splitlines()
    scored = []
    for i, line in enumerate(lines, start=1):
        if _SKIP_LINE.match(line) or len(line.strip()) < 3 or re.match(r"^\s*(def\s|[\w<>\[\], :*&]+\s+\w+\s*\([^;=]*\)\s*\{?\s*$)", line) and not re.match(r"^\s*(if|while|for|else|return|switch)\b", line):
            continue
        score = sum(s for s, pat in _KEY_PATTERNS if pat.search(line))
        if score:
            scored.append((score + rng.random() * 2, i))
    if not scored:
        return []
    want = max(1, min(5, round(len(scored) * 0.3)))
    chosen: list[int] = []
    for _, i in sorted(scored, reverse=True):
        if all(abs(i - j) > 1 for j in chosen):
            chosen.append(i)
        if len(chosen) == want:
            break
    return sorted(chosen)


def normalise_code(line: str) -> str:
    """Ignore spacing, a trailing semicolon / brace and comments when comparing answers."""
    line = re.sub(r"\s*(//|#(?!include)).*$", "", line)
    return re.sub(r"\s+", "", line).rstrip("{;:")


def check_blanks(code: str, answers: dict[int, str]) -> list[dict]:
    lines = code.splitlines()
    out = []
    for n, given in sorted(answers.items()):
        if not 1 <= n <= len(lines):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Line {n} doesn't exist")
        out.append({"line": n, "expected": lines[n - 1].strip(), "correct": normalise_code(given) == normalise_code(lines[n - 1])})
    return out


def suggest_result(right: int, total: int) -> RevisionResult:
    if total and right == total:
        return RevisionResult.remembered
    return RevisionResult.partial if right * 2 >= total and right else RevisionResult.forgot


# =====================================================================
# Pattern Flash
# =====================================================================
# Too broad to be "the pattern" when something more specific is also tagged.
GENERIC_TOPICS = {"arrays", "strings", "math", "sorting", "matrix", "hashing"}


@dataclass
class TopicMap:
    names: dict[str, str]
    top_level: list[str]
    of_problem: dict[uuid.UUID, set[str]]  # top-level slugs per problem


def _topic_map(db: Session, problem_ids: list[uuid.UUID]) -> TopicMap:
    rows = db.execute(select(Topic.id, Topic.slug, Topic.name, Topic.parent_id).order_by(Topic.order_index)).all()
    slug_by_id = {r.id: r.slug for r in rows}
    top = [r.slug for r in rows if r.parent_id is None]
    of_problem: dict[uuid.UUID, set[str]] = {}
    if problem_ids:
        for pid, tid in db.execute(select(ProblemTopic.problem_id, ProblemTopic.topic_id).where(ProblemTopic.problem_id.in_(problem_ids))):
            if slug_by_id.get(tid) in top:
                of_problem.setdefault(pid, set()).add(slug_by_id[tid])
    return TopicMap({r.slug: r.name for r in rows}, top, of_problem)


def correct_patterns(topics: set[str]) -> set[str]:
    specific = topics - GENERIC_TOPICS
    return specific or topics


def pattern_flash(db: Session, user: User, count: int, rng: random.Random | None = None) -> list[dict]:
    """Solved problems first; topped up with popular bank problems so new users can play too."""
    rng = rng or random.Random()
    solved = [u.problem_id for u in _solved_rows(db, user.id)]
    rng.shuffle(solved)
    has_topic = select(ProblemTopic.problem_id)
    pool = solved[: count * 2]
    if len(pool) < count * 2:
        popular = db.scalars(
            select(Problem.id).where(visible_to(user.id), Problem.id.in_(has_topic), Problem.id.not_in(solved), Problem.is_premium.is_(False))
            .order_by(Problem.frequency.desc(), Problem.title).limit(150)
        ).all()
        extra = list(popular)
        rng.shuffle(extra)
        pool += extra
    tm = _topic_map(db, pool)
    out = []
    for pid in pool:
        topics = tm.of_problem.get(pid)
        if not topics:
            continue
        right = rng.choice(sorted(correct_patterns(topics)))
        wrong = [t for t in tm.top_level if t not in topics and t not in GENERIC_TOPICS]
        if len(wrong) < 3:
            wrong = [t for t in tm.top_level if t not in topics]
        if len(wrong) < 1:
            continue
        options = rng.sample(wrong, min(3, len(wrong))) + [right]
        rng.shuffle(options)
        out.append({"problem": _problem(db, user.id, pid), "options": [{"slug": s, "name": tm.names[s]} for s in options]})
        if len(out) == count:
            break
    return out


def answer_pattern(db: Session, user: User, problem_id: uuid.UUID, choice: str | None, seconds: int | None) -> dict:
    _problem(db, user.id, problem_id)
    tm = _topic_map(db, [problem_id])
    topics = tm.of_problem.get(problem_id, set())
    right = correct_patterns(topics)
    correct = choice in right
    record_review(
        db, user, problem_id, RevisionMode.pattern_flash, RevisionResult.remembered if correct else RevisionResult.forgot,
        time_taken_seconds=seconds, score=int(correct), details={"choice": choice},
    )
    return {"correct": correct, "patterns": [{"slug": s, "name": tm.names[s]} for s in tm.top_level if s in right]}


# =====================================================================
# Bug Hunt
# =====================================================================
MIN_BUG_HUNT_LINES = 4


def start_bug_hunt(db: Session, user: User, problem_id: uuid.UUID) -> dict:
    p = _problem(db, user.id, problem_id)
    saved = require_code(db, user.id, problem_id)
    lines = saved.code.rstrip().splitlines()
    if len(lines) < MIN_BUG_HUNT_LINES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That code is too short to hide a bug in.")
    bugs, engine, request_id = ai_service.plant_bugs(
        db, user.id, code="\n".join(lines), language=saved.language.value, title=p.title, problem_id=p.id
    )
    if not bugs:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Couldn't hide a bug in that code. Try another problem.")
    key = []
    for b in bugs:
        key.append({**b, "original": lines[b["line"] - 1]})
        lines[b["line"] - 1] = b["buggy_line"]
    # The answer key stays on the server, in the request log row.
    row = db.get(AiRequest, request_id)
    assert row is not None
    row.output = {"bugs": key}
    db.commit()
    return {"challenge_id": request_id, "problem": p, "language": saved.language, "code": "\n".join(lines), "bug_count": len(bugs), "engine": engine}


def check_bug_hunt(db: Session, user: User, challenge_id: uuid.UUID, picked: list[int], seconds: int | None) -> dict:
    row = db.scalar(select(AiRequest).where(AiRequest.id == challenge_id, AiRequest.user_id == user.id, AiRequest.kind == AiRequestKind.bug_hunt))
    if row is None or row.problem_id is None or not row.output:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Challenge not found")
    bugs = row.output["bugs"]
    lines = {b["line"] for b in bugs}
    chosen = set(picked[: len(lines)])  # only as many guesses as there are bugs
    found = len(lines & chosen)
    result = suggest_result(found, len(lines))
    record_review(
        db, user, row.problem_id, RevisionMode.bug_hunt, result, time_taken_seconds=seconds, score=found,
        details={"found": found, "total": len(lines)},
    )
    return {
        "found": found,
        "total": len(lines),
        "result": result,
        "bugs": [{"line": b["line"], "original": b["original"].strip(), "explanation": b["explanation"], "found": b["line"] in chosen} for b in bugs],
    }
