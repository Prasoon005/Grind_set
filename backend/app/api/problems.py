"""Module 1: topics, problem bank, companies, curated lists, add-by-link."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import selectinload

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.models import Company, Problem, ProblemLink, ProblemTopic, SeedList, SeedListItem, Topic, UserProblem, problem_companies
from app.models.enums import Difficulty, LadderTier, Platform, ProblemDomain, ProblemStatus
from app.schemas.problem import (
    AddProblemRequest,
    CompanyOut,
    ProblemOut,
    ProblemPage,
    ResolveLinkRequest,
    ResolveLinkResponse,
    SeedListOut,
    StatementIn,
    StatementOut,
    StatementResult,
    TierStat,
    TopicDetail,
    TopicNode,
    TopicRef,
)
from app.services import problem_service as svc
from app.services import statement_service

router = APIRouter(tags=["problems"])

SOLVED = case((UserProblem.status == ProblemStatus.solved, 1), else_=0)


def _topic_counts(db: DB, user_id: uuid.UUID) -> dict[uuid.UUID, tuple[int, int]]:
    rows = db.execute(
        select(ProblemTopic.topic_id, func.count(), func.coalesce(func.sum(SOLVED), 0))
        .join(Problem, Problem.id == ProblemTopic.problem_id)
        .outerjoin(UserProblem, and_(UserProblem.problem_id == Problem.id, UserProblem.user_id == user_id))
        .where(svc.visible_to(user_id))
        .group_by(ProblemTopic.topic_id)
    ).all()
    return {tid: (total, int(solved)) for tid, total, solved in rows}


def _node(t: Topic, counts: dict, children: list[Topic]) -> TopicNode:
    total, solved = counts.get(t.id, (0, 0))
    return TopicNode(
        slug=t.slug, name=t.name, description=t.description, icon=t.icon, total=total, solved=solved,
        children=[_node(c, counts, []) for c in children],
    )


@router.get("/topics", response_model=list[TopicNode])
def list_topics(db: DB, user: CurrentUser) -> list[TopicNode]:
    topics = db.scalars(select(Topic).order_by(Topic.order_index)).all()
    counts = _topic_counts(db, user.id)
    kids: dict[uuid.UUID, list[Topic]] = {}
    for t in topics:
        if t.parent_id:
            kids.setdefault(t.parent_id, []).append(t)
    return [_node(t, counts, kids.get(t.id, [])) for t in topics if t.parent_id is None]


@router.get("/topics/{slug}", response_model=TopicDetail)
def get_topic(slug: str, db: DB, user: CurrentUser) -> TopicDetail:
    topic = db.scalar(select(Topic).where(Topic.slug == slug).options(selectinload(Topic.children), selectinload(Topic.parent)))
    if topic is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
    counts = _topic_counts(db, user.id)
    base = (
        select(Problem.id)
        .join(ProblemTopic, and_(ProblemTopic.problem_id == Problem.id, ProblemTopic.topic_id == topic.id))
        .where(svc.visible_to(user.id))
    )
    tier_rows = db.execute(
        select(ProblemTopic.ladder_tier, func.count(), func.coalesce(func.sum(SOLVED), 0))
        .join(Problem, Problem.id == ProblemTopic.problem_id)
        .outerjoin(UserProblem, and_(UserProblem.problem_id == Problem.id, UserProblem.user_id == user.id))
        .where(ProblemTopic.topic_id == topic.id, svc.visible_to(user.id))
        .group_by(ProblemTopic.ladder_tier)
    ).all()
    by_tier = {tier: (n, int(s)) for tier, n, s in tier_rows}
    plat_rows = db.execute(
        select(ProblemLink.platform, func.count(func.distinct(ProblemLink.problem_id)))
        .where(ProblemLink.problem_id.in_(base), svc.visible_link(user.id))
        .group_by(ProblemLink.platform)
    ).all()
    node = _node(topic, counts, list(topic.children))
    return TopicDetail(
        **node.model_dump(),
        parent=TopicRef(slug=topic.parent.slug, name=topic.parent.name) if topic.parent else None,
        tiers=[TierStat(tier=t, total=by_tier.get(t, (0, 0))[0], solved=by_tier.get(t, (0, 0))[1]) for t in LadderTier],
        platforms={p.value: n for p, n in sorted(plat_rows, key=lambda r: -r[1])},
    )


@router.get("/problems", response_model=ProblemPage)
def list_problems(
    db: DB,
    user: CurrentUser,
    topic: str | None = None,
    difficulty: Annotated[list[Difficulty] | None, Query()] = None,
    platform: Annotated[list[Platform] | None, Query()] = None,
    company: str | None = None,
    list_: Annotated[str | None, Query(alias="list")] = None,
    status_: Annotated[Literal["solved", "unsolved", "attempted", "stuck", "revise", "todo"] | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    free: bool = False,
    domain: ProblemDomain = ProblemDomain.dsa,
    sort: Literal["ladder", "frequency", "difficulty", "title", "newest"] = "ladder",
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 30,
) -> ProblemPage:
    f = svc.ProblemFilters(
        topic=topic, difficulty=difficulty, platform=platform, company=company, seed_list=list_,
        status=status_, q=q, free_only=free, domain=domain, sort=sort, page=page, page_size=page_size,
    )
    items, total = svc.list_problems(db, user.id, f)
    return ProblemPage(items=[ProblemOut(**i) for i in items], total=total, page=page, page_size=page_size)


@router.get("/problems/{problem_id}", response_model=ProblemOut)
def get_problem(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> ProblemOut:
    row = db.execute(
        select(Problem, UserProblem.status, UserProblem.confidence)
        .outerjoin(UserProblem, and_(UserProblem.problem_id == Problem.id, UserProblem.user_id == user.id))
        .where(Problem.id == problem_id, svc.visible_to(user.id))
        .options(selectinload(Problem.links), selectinload(Problem.topics), selectinload(Problem.companies))
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    p, st, conf = row
    lists = db.scalars(select(SeedList.slug).join(SeedListItem).where(SeedListItem.problem_id == p.id)).all()
    return ProblemOut(**svc.serialize_problem(p, st, conf, user.id, list(lists)))


@router.post("/problems/resolve-link", response_model=ResolveLinkResponse)
@limiter.limit("30/minute")
def resolve_link(request: Request, body: ResolveLinkRequest, db: DB, user: CurrentUser) -> dict:
    return svc.resolve_link(db, user.id, body.url)


@router.post("/problems", response_model=ProblemOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
def add_problem(request: Request, body: AddProblemRequest, db: DB, user: CurrentUser) -> ProblemOut:
    p = svc.add_problem(
        db, user.id, url=body.url, title=body.title, difficulty=body.difficulty, topic_slugs=body.topic_slugs,
        own_answer=body.own_answer, merge_into=body.merge_into,
    )
    return get_problem(p.id, db, user)


@router.get("/companies", response_model=list[CompanyOut])
def list_companies(db: DB, user: CurrentUser) -> list[CompanyOut]:
    rows = db.execute(
        select(Company, func.count(problem_companies.c.problem_id))
        .outerjoin(problem_companies, problem_companies.c.company_id == Company.id)
        .group_by(Company.id)
        .order_by(func.count(problem_companies.c.problem_id).desc(), Company.name)
    ).all()
    return [CompanyOut(slug=c.slug, name=c.name, tier=c.tier.value, problem_count=n) for c, n in rows]


@router.get("/lists", response_model=list[SeedListOut])
def list_seed_lists(db: DB, user: CurrentUser) -> list[SeedListOut]:
    rows = db.execute(
        select(SeedList, func.count(SeedListItem.problem_id), func.coalesce(func.sum(SOLVED), 0))
        .outerjoin(SeedListItem, SeedListItem.seed_list_id == SeedList.id)
        .outerjoin(UserProblem, and_(UserProblem.problem_id == SeedListItem.problem_id, UserProblem.user_id == user.id))
        .group_by(SeedList.id)
    ).all()
    # Interview lists first (smallest to largest), whole problem sets last.
    order = ["neetcode-150", "leetcode-75", "top-interview-150", "top-100-liked", "leetcode-problemset", "cses"]
    rows = sorted(rows, key=lambda r: (order.index(r[0].slug) if r[0].slug in order else len(order), r[0].name))
    return [SeedListOut(slug=s.slug, name=s.name, source_url=s.source_url, problem_count=n, solved=int(sv)) for s, n, sv in rows]


# ---------------- statements ----------------
def _statement_out(s) -> StatementOut:  # noqa: ANN001
    return StatementOut(body=s.body, examples=s.examples, source=s.source, source_url=s.source_url)


@router.get("/problems/{problem_id}/statement", response_model=StatementResult)
@limiter.limit("60/minute")
def get_statement(request: Request, problem_id: uuid.UUID, db: DB, user: CurrentUser) -> StatementResult:
    found, error = statement_service.get_statement(db, user.id, problem_id)
    return StatementResult(statement=_statement_out(found) if found else None, error=error)


@router.put("/problems/{problem_id}/statement", response_model=StatementResult)
def save_statement(problem_id: uuid.UUID, body: StatementIn, db: DB, user: CurrentUser) -> StatementResult:
    row = statement_service.save_own(db, user.id, problem_id, body.body.strip(), [e.model_dump() for e in body.examples])
    return StatementResult(statement=_statement_out(row))


@router.delete("/problems/{problem_id}/statement", response_model=StatementResult)
def delete_statement(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> StatementResult:
    statement_service.delete_own(db, user.id, problem_id)
    found, error = statement_service.get_statement(db, user.id, problem_id)
    return StatementResult(statement=_statement_out(found) if found else None, error=error)
