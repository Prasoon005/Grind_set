"""Module 7: company question sets, readiness %, countdown plan, OA notes.

Honesty rule: a company only shows "reported" questions when the public dataset has enough of them.
Otherwise it gets a clearly labelled practice set. Nothing is ever invented as "asked at X".

`readiness` and `build_days` are pure so they can be tested directly.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.models import Company, CompanyOaNote, InterviewPlan, Problem, ProblemTopic, RevisionLog, Topic, User, UserProblem, problem_companies
from app.models.base import as_utc
from app.models.enums import CompanyTier, Difficulty, ProblemDomain, ProblemStatus
from app.services.tracking_service import local_day

MIN_REPORTED = 20  # below this the company data is too thin to describe what they ask
PRACTICE_SIZE = 60
TOP_QUESTIONS = 50
# What service-company coding rounds usually build on: the fundamentals.
BASIC_TOPICS = ("arrays", "strings", "math", "sorting", "binary-search", "two-pointers", "stack-queue", "linked-list")
DIFF_LEVEL = {Difficulty.easy: 0, Difficulty.medium: 1, Difficulty.hard: 2, None: 1}


def company_or_404(db: Session, slug: str) -> Company:
    c = db.scalar(select(Company).where(Company.slug == slug))
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    return c


# =====================================================================
# Question sets
# =====================================================================
@dataclass
class Question:
    id: uuid.UUID
    difficulty: Difficulty | None
    weight: int  # how often this company asks it (1 in practice sets)


def _public(stmt):  # noqa: ANN001, ANN202
    return stmt.where(Problem.is_custom.is_(False), Problem.domain == ProblemDomain.dsa)


def reported_questions(db: Session) -> dict[uuid.UUID, list[Question]]:
    """company_id -> its reported problems, most asked first."""
    rows = db.execute(
        _public(select(problem_companies.c.company_id, Problem.id, Problem.difficulty, problem_companies.c.frequency)
                .join(Problem, Problem.id == problem_companies.c.problem_id))
        .order_by(problem_companies.c.frequency.desc(), Problem.frequency.desc(), Problem.title)
    ).all()
    out: dict[uuid.UUID, list[Question]] = defaultdict(list)
    for cid, pid, diff, freq in rows:
        out[cid].append(Question(pid, diff, max(freq or 1, 1)))
    return out


def _popular(db: Session, difficulty: Difficulty, limit: int, topics: tuple[str, ...] | None) -> list[Question]:
    stmt = _public(select(Problem.id, Problem.difficulty)).where(Problem.difficulty == difficulty, Problem.is_premium.is_(False))
    if topics:
        stmt = stmt.where(Problem.id.in_(
            select(ProblemTopic.problem_id).join(Topic, Topic.id == ProblemTopic.topic_id).where(Topic.slug.in_(topics))))
    rows = db.execute(stmt.order_by(Problem.frequency.desc(), Problem.title).limit(limit)).all()
    return [Question(r.id, r.difficulty, 1) for r in rows]


def general_set(db: Session, tier: CompanyTier) -> list[Question]:
    basics = BASIC_TOPICS if tier == CompanyTier.service else None
    easy = PRACTICE_SIZE * 2 // 3 if basics else PRACTICE_SIZE // 3
    return _popular(db, Difficulty.easy, easy, basics) + _popular(db, Difficulty.medium, PRACTICE_SIZE - easy, basics)


def question_set(db: Session, company: Company, reported: list[Question], general: dict | None = None) -> tuple[str, list[Question]]:
    """("reported", their questions) or ("practice", any reported ones first, then a general set)."""
    if len(reported) >= MIN_REPORTED:
        return "reported", reported
    cache = general if general is not None else {}
    if company.tier not in cache:
        cache[company.tier] = general_set(db, company.tier)
    seen = {q.id for q in reported}
    return "practice", (reported + [q for q in cache[company.tier] if q.id not in seen])[:PRACTICE_SIZE]


# =====================================================================
# Readiness
# =====================================================================
def solve_quality(st: ProblemStatus, confidence: int | None) -> float:
    """A shaky solve counts half."""
    if st == ProblemStatus.revise_later or (st == ProblemStatus.solved and confidence is not None and confidence <= 2):
        return 0.5
    return 1.0 if st == ProblemStatus.solved else 0.0


@dataclass
class TopicScore:
    slug: str
    share: float  # of what the company asks
    solved: float
    target: int
    score: float


def readiness(questions: list[Question], topics_of: dict[uuid.UUID, set[str]], quality: dict[uuid.UUID, float]) -> tuple[int, list[TopicScore]]:
    """60% practice in the topics they ask (weighted by how much), 40% their most asked questions."""
    if not questions:
        return 0, []
    weight: dict[str, float] = defaultdict(float)
    count: dict[str, int] = defaultdict(int)
    for q in questions:
        for t in topics_of.get(q.id, ()):
            weight[t] += q.weight
            count[t] += 1
    main = sorted(weight, key=lambda t: (-weight[t], t))[:10]
    total = sum(weight[t] for t in main) or 1

    solved_in: dict[str, float] = defaultdict(float)
    for pid, value in quality.items():
        for t in topics_of.get(pid, ()):
            solved_in[t] += value

    scores = []
    for t in main:
        target = max(3, min(12, count[t]))
        scores.append(TopicScore(t, weight[t] / total, solved_in[t], target, min(1.0, solved_in[t] / target)))
    by_topic = sum(s.share * s.score for s in scores)

    top = questions[:TOP_QUESTIONS]
    covered = sum(quality.get(q.id, 0.0) for q in top)
    by_question = min(1.0, covered / (0.6 * len(top)))  # nobody needs every single one
    return round(100 * (0.6 * by_topic + 0.4 * by_question)), scores


def weak_topics(scores: list[TopicScore], limit: int = 4) -> list[TopicScore]:
    weak = [s for s in scores if s.score < 0.7]
    return sorted(weak, key=lambda s: -s.share * (1 - s.score))[:limit]


def user_quality(db: Session, user_id: uuid.UUID) -> dict[uuid.UUID, float]:
    rows = db.execute(select(UserProblem.problem_id, UserProblem.status, UserProblem.confidence).where(UserProblem.user_id == user_id)).all()
    return {pid: v for pid, st, conf in rows if (v := solve_quality(st, conf)) > 0}


def top_level_topics(db: Session, problem_ids: set[uuid.UUID]) -> dict[uuid.UUID, set[str]]:
    rows = db.execute(
        select(ProblemTopic.problem_id, Topic.slug).join(Topic, Topic.id == ProblemTopic.topic_id).where(Topic.parent_id.is_(None))
    )
    out: dict[uuid.UUID, set[str]] = defaultdict(set)
    for pid, slug in rows:  # one scan: cheaper than an IN list with thousands of ids
        if pid in problem_ids:
            out[pid].add(slug)
    return out


def overview(db: Session, user_id: uuid.UUID) -> list[dict]:
    companies = db.scalars(select(Company).order_by(Company.name)).all()
    reported = reported_questions(db)
    general: dict = {}
    sets = {c.id: question_set(db, c, reported.get(c.id, []), general) for c in companies}
    quality = user_quality(db, user_id)
    topics_of = top_level_topics(db, {q.id for _, qs in sets.values() for q in qs} | set(quality))
    out = []
    for c in companies:
        source, qs = sets[c.id]
        ready, _ = readiness(qs, topics_of, quality)
        out.append({"slug": c.slug, "name": c.name, "tier": c.tier.value, "source": source, "questions": len(qs),
                    "reported": len(reported.get(c.id, [])), "solved": sum(1 for q in qs if q.id in quality), "readiness": ready})
    return sorted(out, key=lambda x: (-x["reported"], x["name"]))


def detail(db: Session, user_id: uuid.UUID, slug: str) -> dict:
    c = company_or_404(db, slug)
    reported = reported_questions(db).get(c.id, [])
    source, qs = question_set(db, c, reported)
    quality = user_quality(db, user_id)
    topics_of = top_level_topics(db, {q.id for q in qs} | set(quality))
    ready, scores = readiness(qs, topics_of, quality)
    names = dict(db.execute(select(Topic.slug, Topic.name)).all())

    def out(s: TopicScore) -> dict:
        return {"slug": s.slug, "name": names.get(s.slug, s.slug), "share": round(100 * s.share), "solved": s.solved,
                "target": s.target, "score": round(100 * s.score)}

    mix = {d.value: 0 for d in Difficulty}
    for q in qs:
        if q.difficulty:
            mix[q.difficulty.value] += 1
    return {
        "slug": c.slug, "name": c.name, "tier": c.tier.value, "source": source, "questions": len(qs), "reported": len(reported),
        "solved": sum(1 for q in qs if q.id in quality), "readiness": ready, "difficulty": mix,
        "topics": [out(s) for s in scores], "weak": [out(s) for s in weak_topics(scores)],
    }


def question_page(db: Session, user_id: uuid.UUID, slug: str, page: int, page_size: int) -> tuple[list[dict], int]:
    from app.services.problem_service import _lists_for, serialize_problem

    c = company_or_404(db, slug)
    _, qs = question_set(db, c, reported_questions(db).get(c.id, []))
    ids = [q.id for q in qs[(page - 1) * page_size : page * page_size]]
    found = {
        p.id: p
        for p in db.scalars(select(Problem).where(Problem.id.in_(ids)).options(
            selectinload(Problem.links), selectinload(Problem.topics), selectinload(Problem.companies)))
    }
    states = {
        u.problem_id: u
        for u in db.scalars(select(UserProblem).where(UserProblem.user_id == user_id, UserProblem.problem_id.in_(ids)))
    }
    lists = _lists_for(db, ids)
    items = []
    for pid in ids:
        up = states.get(pid)
        items.append(serialize_problem(found[pid], up.status if up else None, up.confidence if up else None, user_id, lists.get(pid, [])))
    return items, len(qs)


# =====================================================================
# Countdown plan
# =====================================================================
@dataclass
class PlanQuestion:
    id: uuid.UUID
    topics: set[str]
    level: int  # 0 easy, 1 medium, 2 hard
    weight: int


def build_days(start: date, days: int, per_day: int, focus: list[str], pool: list[PlanQuestion], revise: list[uuid.UUID]) -> list[dict]:
    """One entry per day before the interview.

    Weak topics take turns being the focus, difficulty ramps up, one old solve is revised daily,
    and (with 3+ days) the last day is revision only.
    """
    used: set[uuid.UUID] = set()
    revise_queue = list(revise)
    plan: list[dict] = []
    study_days = days - 1 if days >= 3 else days
    for i in range(study_days):
        topic = focus[i % len(focus)] if focus else None
        progress = i / max(study_days - 1, 1)
        want = 0 if progress < 0.34 else 1 if progress < 0.75 else 2
        open_ = [q for q in pool if q.id not in used]
        # Focus topic first, then the right difficulty, then how often it's asked.
        open_.sort(key=lambda q: (topic not in q.topics, abs(q.level - want), -q.weight))
        picks = open_[:per_day]
        used.update(q.id for q in picks)
        plan.append({
            "day": i + 1, "date": (start + timedelta(days=i)).isoformat(), "topic": topic,
            "problem_ids": [str(q.id) for q in picks], "revise_ids": [str(revise_queue.pop(0))] if revise_queue else [],
        })
    if days >= 3:
        planned = [pid for d in plan for pid in d["problem_ids"]]
        again = [str(x) for x in revise_queue[:per_day]] + planned[::-1]
        plan.append({
            "day": days, "date": (start + timedelta(days=days - 1)).isoformat(), "topic": None,
            "problem_ids": [], "revise_ids": list(dict.fromkeys(again))[: per_day * 2],
        })
    return plan


def create_plan(db: Session, user: User, *, company: str | None, days: int, per_day: int) -> InterviewPlan:
    target = company_or_404(db, company) if company else None
    if target:
        _, qs = question_set(db, target, reported_questions(db).get(target.id, []))
    else:
        qs = general_set(db, CompanyTier.product) + _popular(db, Difficulty.hard, 20, None)
    quality = user_quality(db, user.id)
    topics_of = top_level_topics(db, {q.id for q in qs} | set(quality))
    _, scores = readiness(qs, topics_of, quality)
    focus = [s.slug for s in weak_topics(scores, limit=6)] or [s.slug for s in scores[:6]]

    open_qs = [PlanQuestion(q.id, topics_of.get(q.id, set()), DIFF_LEVEL[q.difficulty], q.weight) for q in qs if q.id not in quality]
    # Old solves to revisit: this company's first, then anything, oldest first.
    mine = db.scalars(
        select(UserProblem).where(UserProblem.user_id == user.id, UserProblem.status.in_((ProblemStatus.solved, ProblemStatus.revise_later)))
        .order_by(UserProblem.last_solved_at.asc().nulls_first())
    ).all()
    ids = {q.id for q in qs}
    revise = sorted((u.problem_id for u in mine), key=lambda pid: pid not in ids)

    today = local_day(user)
    if not open_qs and not revise:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No problems to plan. Import the question bank first.")
    db.execute(update(InterviewPlan).where(InterviewPlan.user_id == user.id, InterviewPlan.is_active.is_(True)).values(is_active=False))
    plan = InterviewPlan(user_id=user.id, company_id=target.id if target else None, interview_date=today + timedelta(days=days),
                         plan=build_days(today, days, per_day, focus, open_qs, revise), is_active=True)
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def active_plan(db: Session, user_id: uuid.UUID) -> InterviewPlan | None:
    return db.scalar(select(InterviewPlan).where(InterviewPlan.user_id == user_id, InterviewPlan.is_active.is_(True)))


def plan_view(db: Session, user: User, plan: InterviewPlan) -> dict:
    """Ticks come from real activity (solves and revisions), never from a stored flag."""
    ids = {uuid.UUID(x) for d in plan.plan for x in (*d["problem_ids"], *d["revise_ids"])}
    info = {r.id: r for r in db.execute(select(Problem.id, Problem.title, Problem.difficulty).where(Problem.id.in_(ids)))}
    solved = set(db.scalars(select(UserProblem.problem_id).where(
        UserProblem.user_id == user.id, UserProblem.problem_id.in_(ids), UserProblem.status == ProblemStatus.solved)))
    revised = set(db.scalars(select(RevisionLog.problem_id).where(
        RevisionLog.user_id == user.id, RevisionLog.problem_id.in_(ids), RevisionLog.created_at >= as_utc(plan.created_at))))
    names = dict(db.execute(select(Topic.slug, Topic.name)).all())
    company = db.get(Company, plan.company_id) if plan.company_id else None
    today = local_day(user)

    def item(pid: str, done: set) -> dict | None:
        p = info.get(uuid.UUID(pid))
        return {"id": p.id, "title": p.title, "difficulty": p.difficulty, "done": p.id in done} if p else None

    days = []
    total = completed = 0
    for d in plan.plan:
        problems = [x for pid in d["problem_ids"] if (x := item(pid, solved))]
        revise = [x for pid in d["revise_ids"] if (x := item(pid, revised))]
        total += len(problems) + len(revise)
        completed += sum(x["done"] for x in problems + revise)
        days.append({"day": d["day"], "date": d["date"], "topic": d["topic"], "topic_name": names.get(d["topic"]),
                     "problems": problems, "revise": revise})
    return {
        "id": plan.id, "company": company.slug if company else None, "company_name": company.name if company else None,
        "interview_date": plan.interview_date, "days_left": max(0, (plan.interview_date - today).days),
        "today": today, "total": total, "completed": completed, "days": days,
    }


def end_plan(db: Session, user_id: uuid.UUID) -> None:
    plan = active_plan(db, user_id)
    if plan:
        plan.is_active = False
        db.commit()


# =====================================================================
# OA notes (the user's own)
# =====================================================================
def list_notes(db: Session, user_id: uuid.UUID, slug: str) -> list[CompanyOaNote]:
    c = company_or_404(db, slug)
    q = select(CompanyOaNote).where(CompanyOaNote.company_id == c.id, CompanyOaNote.user_id == user_id)
    return list(db.scalars(q.order_by(CompanyOaNote.updated_at.desc())))


def note_or_404(db: Session, user_id: uuid.UUID, note_id: uuid.UUID) -> CompanyOaNote:
    n = db.scalar(select(CompanyOaNote).where(CompanyOaNote.id == note_id, CompanyOaNote.user_id == user_id))
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    return n
