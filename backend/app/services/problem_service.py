"""Question bank logic: topic mapping, ladder tiers, duplicate merging, filtered listing, add-by-link."""

import re
import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import Select, and_, case, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.security import utcnow
from app.models import Company, Problem, ProblemLink, ProblemTopic, SeedList, SeedListItem, Topic, UserProblem, problem_companies
from app.models.enums import Difficulty, LadderTier, Platform, ProblemDomain, ProblemStatus
from app.seed_data.topics import CF_TAG_MAP, LC_TAG_MAP
from app.services import platforms

TREE_TAGS = {"tree", "binary-tree", "binary-search-tree", "trees"}


# ---------------- topics ----------------
class TopicIndex:
    """In-memory slug <-> id <-> parent map (topics are a small, static table)."""

    def __init__(self, db: Session):
        rows = db.execute(select(Topic.id, Topic.slug, Topic.parent_id)).all()
        self.id_by_slug = {r.slug: r.id for r in rows}
        self.slug_by_id = {r.id: r.slug for r in rows}
        self.parent_slug = {r.slug: self.slug_by_id.get(r.parent_id) for r in rows if r.parent_id}

    def with_ancestors(self, slugs: Iterable[str]) -> set[str]:
        out: set[str] = set()
        for s in slugs:
            while s and s in self.id_by_slug and s not in out:
                out.add(s)
                s = self.parent_slug.get(s)  # type: ignore[assignment]
        return out


# Sub-patterns aren't tagged by any platform: infer them from tag combinations + title patterns.
_SUBPATTERN_TITLES: list[tuple[str, str, re.Pattern[str]]] = [
    ("dp", "lis", re.compile(r"increasing subsequence|russian doll|longest .*chain|largest divisible subset|bitonic|longest arithmetic subsequence", re.I)),
    ("dp", "knapsack", re.compile(r"subset sum|coin change|knapsack|target sum|partition equal|ones and zeroes|last stone weight ii|profitable schemes|combination sum iv|perfect squares|partition to k", re.I)),
    ("dp", "partition-dp", re.compile(r"burst balloon|matrix chain|cut (a|the) stick|merge stones|palindrome partitioning ii|boolean|scramble string|triangulation|minimum cost tree", re.I)),
    ("dp", "dp-1d", re.compile(r"house robber|climbing stairs|decode ways|fibonacci|tribonacci|min cost climbing|delete and earn|paint (house|fence)|frog|jump game|domino and tromino|best time to buy and sell", re.I)),
    ("binary-search", "bs-on-answer", re.compile(r"koko|capacity to ship|split array largest|minimi[sz]e (the )?(maximum|largest)|maximi[sz]e (the )?(minimum|smallest)|magnetic force|bouquets|minimum (time|speed|limit|days|number of days)|smallest divisor|kth smallest (number|element in a sorted matrix|product)|aggressive cows|allocate", re.I)),
    ("trees", "tree-traversal", re.compile(r"travers|view|level|depth|height|serializ|construct|boundary|zigzag|symmetric|invert|same tree|balanced|vertical|flatten|path sum", re.I)),
    ("strings", "palindromes", re.compile(r"palindrom", re.I)),
    ("greedy", "intervals", re.compile(r"interval|meeting|overlap|arrows to burst|my calendar|employee free time", re.I)),
    ("graphs", "mst", re.compile(r"spanning tree|connect all points|optimi[sz]e water distribution|connecting cities", re.I)),
]


def infer_subpatterns(title: str, topics: set[str], tags: set[str]) -> set[str]:
    out: set[str] = set()
    if "dp" in topics:
        if tags & TREE_TAGS:
            out.add("dp-trees")
        if tags & {"matrix"} or re.search(r"grid|matrix|unique paths|minimum path sum|triangle|dungeon|cherry pickup|falling path", title, re.I):
            out.add("dp-2d")
        if tags & {"string", "strings"} and re.search(r"subsequence|edit distance|common|interleav|wildcard|regular expression|matching|distinct|break|delete operation|shortest common", title, re.I):
            out.add("dp-strings")
    for parent, sub, pat in _SUBPATTERN_TITLES:
        if (parent in topics or parent == "strings" and "palindrom" in title.lower() and "dp" in topics) and pat.search(title):
            out.add(sub)
    if "binary-search" in topics and "bs-on-answer" not in out:
        out.add("bs-on-array")
    return out


def topics_for_problem(platform: Platform, title: str, tags: Iterable[str]) -> set[str]:
    tags = set(tags)
    topics = topics_for_tags(platform, tags)
    return topics | infer_subpatterns(title, topics, tags)


def topics_for_tags(platform: Platform, tags: Iterable[str]) -> set[str]:
    tags = set(tags)
    tag_map = LC_TAG_MAP if platform == Platform.leetcode else CF_TAG_MAP if platform == Platform.codeforces else {}
    is_tree = bool(tags & TREE_TAGS)
    is_dp = bool(tags & {"dynamic-programming", "dp"})
    out: set[str] = set()
    for t in tags:
        topic = tag_map.get(t)
        if not topic:
            continue
        if topic == "bfs-dfs" and is_tree:
            continue  # BFS/DFS on trees belongs to Trees, not Graphs
        if t in ("bitmask", "bitmasks") and is_dp:
            topic = "bitmask-dp"
        out.add(topic)
    return out


def tier_for(difficulty: Difficulty | None) -> LadderTier:
    return {Difficulty.easy: LadderTier.easy, Difficulty.hard: LadderTier.hard}.get(difficulty, LadderTier.classic)  # type: ignore[arg-type]


def set_problem_topics(db: Session, idx: TopicIndex, problem: Problem, slugs: Iterable[str], ladder_order: int | None = None) -> None:
    """Adds topics (and their ancestors) to a problem; never removes existing ones."""
    existing = {pt.topic_id: pt for pt in db.scalars(select(ProblemTopic).where(ProblemTopic.problem_id == problem.id))}
    tier = tier_for(problem.difficulty)
    for slug in idx.with_ancestors(slugs):
        tid = idx.id_by_slug[slug]
        pt = existing.get(tid)
        if pt is None:
            db.add(ProblemTopic(problem_id=problem.id, topic_id=tid, ladder_tier=tier, ladder_order=ladder_order if ladder_order is not None else 100_000))
        elif ladder_order is not None and ladder_order < pt.ladder_order:
            pt.ladder_order = ladder_order


# ---------------- visibility ----------------
def visible_to(user_id: uuid.UUID):
    """Global problems + the user's own custom ones."""
    return or_(Problem.is_custom.is_(False), Problem.created_by_id == user_id)


def visible_link(user_id: uuid.UUID):
    return or_(ProblemLink.added_by_id.is_(None), ProblemLink.added_by_id == user_id)


# ---------------- listing ----------------
@dataclass
class ProblemFilters:
    topic: str | None = None
    difficulty: list[Difficulty] | None = None
    platform: list[Platform] | None = None
    company: str | None = None
    seed_list: str | None = None
    status: str | None = None  # solved | unsolved | attempted | stuck | revise | todo
    q: str | None = None
    free_only: bool = False
    domain: ProblemDomain = ProblemDomain.dsa
    sort: str = "ladder"  # ladder | frequency | difficulty | title | newest
    page: int = 1
    page_size: int = 30


TIER_RANK = case(
    (ProblemTopic.ladder_tier == LadderTier.easy, 0),
    (ProblemTopic.ladder_tier == LadderTier.classic, 1),
    else_=2,
)
DIFF_RANK = case(
    (Problem.difficulty == Difficulty.easy, 0),
    (Problem.difficulty == Difficulty.medium, 1),
    (Problem.difficulty == Difficulty.hard, 2),
    else_=1,
)


def build_problem_query(db: Session, user_id: uuid.UUID, f: ProblemFilters) -> tuple[Select, TopicIndex | None]:
    up = UserProblem
    stmt = (
        select(Problem, up.status, up.confidence)
        .outerjoin(up, and_(up.problem_id == Problem.id, up.user_id == user_id))
        .where(visible_to(user_id), Problem.domain == f.domain)
    )
    idx = None
    if f.topic:
        idx = TopicIndex(db)
        tid = idx.id_by_slug.get(f.topic)
        if tid is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
        stmt = stmt.join(ProblemTopic, and_(ProblemTopic.problem_id == Problem.id, ProblemTopic.topic_id == tid))
    if f.difficulty:
        stmt = stmt.where(Problem.difficulty.in_(f.difficulty))
    if f.free_only:
        stmt = stmt.where(Problem.is_premium.is_(False))
    if f.platform:
        stmt = stmt.where(
            exists().where(ProblemLink.problem_id == Problem.id, ProblemLink.platform.in_(f.platform), visible_link(user_id))
        )
    if f.company:
        company_id = db.scalar(select(Company.id).where(Company.slug == f.company))
        if company_id is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
        stmt = stmt.join(problem_companies, and_(problem_companies.c.problem_id == Problem.id, problem_companies.c.company_id == company_id))
    if f.seed_list:
        sl_id = db.scalar(select(SeedList.id).where(SeedList.slug == f.seed_list))
        if sl_id is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "List not found")
        stmt = stmt.join(SeedListItem, and_(SeedListItem.problem_id == Problem.id, SeedListItem.seed_list_id == sl_id))
    if f.status:
        s = f.status
        if s == "solved":
            stmt = stmt.where(up.status == ProblemStatus.solved)
        elif s == "unsolved":
            stmt = stmt.where(or_(up.status.is_(None), up.status != ProblemStatus.solved))
        elif s == "revise":
            stmt = stmt.where(or_(up.status == ProblemStatus.revise_later, up.next_review_at <= utcnow()))
        elif s in ("attempted", "stuck", "todo"):
            stmt = stmt.where(up.status == ProblemStatus(s))
    if f.q:
        q = f.q.strip().lower()
        if q.isdigit() or re.fullmatch(r"\d+[a-z]\d?", q):
            # "1" (LeetCode #), "1520a" (Codeforces id)
            stmt = stmt.where(
                or_(
                    func.lower(Problem.title).contains(q),
                    exists().where(ProblemLink.problem_id == Problem.id, func.lower(ProblemLink.external_id) == q),
                )
            )
        else:
            stmt = stmt.where(func.lower(Problem.title).contains(q))

    if f.sort == "frequency" and f.company:  # "most asked at <company>"
        stmt = stmt.order_by(problem_companies.c.frequency.desc(), Problem.frequency.desc(), Problem.title)
    elif f.sort == "frequency":
        stmt = stmt.order_by(Problem.frequency.desc(), DIFF_RANK, Problem.title)
    elif f.sort == "difficulty":
        stmt = stmt.order_by(DIFF_RANK, Problem.rating.asc().nulls_last(), Problem.frequency.desc())
    elif f.sort == "title":
        stmt = stmt.order_by(Problem.title)
    elif f.sort == "newest":
        stmt = stmt.order_by(Problem.created_at.desc())
    elif f.seed_list and not f.topic:  # a curated list in its own order
        stmt = stmt.order_by(SeedListItem.position)
    elif f.topic:  # ladder: easy -> classic -> hard; curated first; then popularity
        stmt = stmt.order_by(TIER_RANK, ProblemTopic.ladder_order, Problem.frequency.desc(), Problem.rating.asc().nulls_last(), Problem.title)
    else:
        stmt = stmt.order_by(Problem.frequency.desc(), DIFF_RANK, Problem.title)
    return stmt, idx


def list_problems(db: Session, user_id: uuid.UUID, f: ProblemFilters) -> tuple[list[dict], int]:
    stmt, _ = build_problem_query(db, user_id, f)
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows = db.execute(
        stmt.options(selectinload(Problem.links), selectinload(Problem.topics), selectinload(Problem.companies))
        .offset((f.page - 1) * f.page_size)
        .limit(f.page_size)
    ).all()
    lists = _lists_for(db, [p.id for p, _, _ in rows])
    return [serialize_problem(p, st, conf, user_id, lists.get(p.id, [])) for p, st, conf in rows], total


def _lists_for(db: Session, problem_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[str]]:
    out: dict[uuid.UUID, list[str]] = {}
    if not problem_ids:
        return out
    for pid, slug in db.execute(
        select(SeedListItem.problem_id, SeedList.slug).join(SeedList, SeedList.id == SeedListItem.seed_list_id).where(SeedListItem.problem_id.in_(problem_ids))
    ):
        out.setdefault(pid, []).append(slug)
    return out


def serialize_problem(p: Problem, st: ProblemStatus | None, conf: int | None, user_id: uuid.UUID, lists: list[str]) -> dict:
    links = sorted(
        (lk for lk in p.links if lk.added_by_id in (None, user_id)),
        key=lambda lk: list(Platform).index(lk.platform),
    )
    return {
        "id": p.id,
        "title": p.title,
        "difficulty": p.difficulty,
        "tier": tier_for(p.difficulty),
        "rating": p.rating,
        "frequency": p.frequency,
        "paid": p.is_premium,
        "is_custom": p.is_custom,
        "links": [{"platform": lk.platform, "url": lk.url} for lk in links],
        "topics": sorted(({"slug": t.slug, "name": t.name} for t in p.topics), key=lambda t: t["name"]),
        "companies": [c.slug for c in sorted(p.companies, key=lambda c: c.name)][:8],
        "lists": lists,
        "status": st or ProblemStatus.todo,
        "confidence": conf,
    }


# ---------------- add by link ----------------
def find_by_url(db: Session, url: str) -> Problem | None:
    return db.scalar(select(Problem).join(ProblemLink).where(ProblemLink.url == url))


def find_by_title(db: Session, user_id: uuid.UUID, title: str) -> Problem | None:
    key = platforms.normalise_title(title)
    if not key:
        return None
    candidates = db.scalars(
        select(Problem).where(visible_to(user_id), func.lower(Problem.title).contains(key.split()[0])).limit(200)
    ).all()
    for c in candidates:
        if platforms.normalise_title(c.title) == key or key in [platforms.normalise_title(a) for a in (c.meta or {}).get("aliases", [])]:
            return c
    return None


def resolve_link(db: Session, user_id: uuid.UUID, url: str) -> dict:
    try:
        parsed = platforms.parse_problem_url(url)
    except platforms.UnsupportedLink as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from None

    existing = find_by_url(db, parsed.url)
    if existing and (not existing.is_custom or existing.created_by_id == user_id):
        return {"url": parsed.url, "platform": parsed.platform, "existing_id": existing.id, "title": existing.title,
                "difficulty": existing.difficulty, "topic_slugs": [], "duplicate_of": None, "autofilled": True}

    meta: platforms.ProblemMeta | None = None
    try:
        if parsed.platform == Platform.leetcode and parsed.external_id:
            meta = platforms.fetch_leetcode_one(parsed.external_id)
        elif parsed.platform == Platform.codeforces and parsed.external_id:
            m = re.fullmatch(r"(\d+)([A-Z]\d?)", parsed.external_id)
            if m:
                meta = platforms.fetch_codeforces_one(m.group(1), m.group(2))
    except Exception:  # noqa: BLE001 - network issues just mean no autofill
        meta = None

    title = meta.title if meta else (parsed.slug_title or "")
    topic_slugs = sorted(topics_for_problem(parsed.platform, meta.title, meta.tags)) if meta else []
    dup = find_by_title(db, user_id, title) if title else None
    return {
        "url": parsed.url,
        "platform": parsed.platform,
        "existing_id": None,
        "title": title,
        "difficulty": meta.difficulty if meta else None,
        "topic_slugs": topic_slugs,
        "duplicate_of": {"id": dup.id, "title": dup.title} if dup else None,
        "autofilled": meta is not None,
    }


def add_problem(
    db: Session,
    user_id: uuid.UUID,
    *,
    url: str | None,
    title: str,
    difficulty: Difficulty | None,
    topic_slugs: list[str],
    own_answer: str | None,
    merge_into: uuid.UUID | None,
) -> Problem:
    idx = TopicIndex(db)
    unknown = set(topic_slugs) - set(idx.id_by_slug)
    if unknown:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Unknown topics: {', '.join(sorted(unknown))}")

    parsed = None
    if url:
        try:
            parsed = platforms.parse_problem_url(url)
        except platforms.UnsupportedLink as e:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e)) from None

    problem: Problem | None = None
    if parsed:
        problem = find_by_url(db, parsed.url)
        if problem and problem.is_custom and problem.created_by_id != user_id:
            # Someone else's private problem: don't reveal or reuse it.
            raise HTTPException(status.HTTP_409_CONFLICT, "That link can't be added")

    if problem is None and merge_into:
        problem = db.scalar(select(Problem).where(Problem.id == merge_into, visible_to(user_id)))
        if problem is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem to merge into not found")

    if problem is None:
        problem = Problem(
            title=title.strip(),
            slug=re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:256] or "problem",
            difficulty=difficulty,
            is_custom=True,
            created_by_id=user_id,
            tags=[],
            meta={},
        )
        db.add(problem)
        db.flush()

    if parsed and not find_by_url(db, parsed.url):
        # Links a user adds to a shared problem are visible only to them.
        db.add(ProblemLink(
            problem_id=problem.id,
            platform=parsed.platform,
            url=parsed.url,
            external_id=parsed.external_id,
            added_by_id=None if problem.is_custom else user_id,
        ))

    if topic_slugs and (problem.is_custom and problem.created_by_id == user_id):
        set_problem_topics(db, idx, problem, topic_slugs)

    if own_answer is not None:
        up = db.scalar(select(UserProblem).where(UserProblem.user_id == user_id, UserProblem.problem_id == problem.id))
        if up is None:
            up = UserProblem(user_id=user_id, problem_id=problem.id)
            db.add(up)
        up.own_answer = own_answer or None

    db.commit()
    db.refresh(problem)
    return problem
