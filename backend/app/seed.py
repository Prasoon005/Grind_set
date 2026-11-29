"""Seed / import the question bank. Idempotent: safe to re-run (upserts by canonical link).

    python -m app.seed                 # everything
    python -m app.seed topics companies neetcode   # only some steps

Steps: topics, companies, leetcode, codeforces, cses, neetcode, company-tags, lists, frequency
Extra curated lists: drop JSON files in app/seed_data/lists/ (see README there).
"""

import json
import re
import sys
import time
import uuid
from pathlib import Path

from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.models import Company, Problem, ProblemLink, ProblemTopic, SeedList, SeedListItem, Topic, problem_companies
from app.models.enums import CompanyTier, Platform, ProblemDomain
from app.seed_data.neetcode150 import NEETCODE_150
from app.seed_data.topics import COMPANIES, CSES_SECTION_MAP, LC_PLAN_GROUP_MAP, LC_STUDY_PLANS, TOPICS
from app.services import platforms
from app.services.problem_service import TopicIndex, tier_for, topics_for_problem

LISTS_DIR = Path(__file__).parent / "seed_data" / "lists"
PROBLEM_SET_LISTS = ("leetcode-problemset", "cses")


def log(msg: str) -> None:
    print(f"> {msg}", flush=True)


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:256] or "problem"


# ---------------- static data ----------------
def seed_topics(db: Session) -> None:
    existing = {t.slug: t for t in db.scalars(select(Topic))}
    for i, (slug, name, icon, desc, children) in enumerate(TOPICS):
        t = existing.get(slug) or Topic(slug=slug)
        t.name, t.icon, t.description, t.order_index, t.parent_id = name, icon, desc, i, None
        db.add(t)
        db.flush()
        for j, (cslug, cname, cdesc) in enumerate(children):
            c = existing.get(cslug) or Topic(slug=cslug)
            c.name, c.description, c.order_index, c.parent_id, c.icon = cname, cdesc, j, t.id, None
            db.add(c)
    db.commit()
    log(f"topics: {db.scalar(select(func.count(Topic.id)))}")


def seed_companies(db: Session) -> None:
    existing = {c.slug: c for c in db.scalars(select(Company))}
    for slug, name, tier, _ in COMPANIES:
        c = existing.get(slug) or Company(slug=slug)
        c.name, c.tier = name, CompanyTier(tier)
        db.add(c)
    db.commit()
    log(f"companies: {len(COMPANIES)}")


# ---------------- bulk upsert ----------------
def upsert_metas(
    db: Session,
    idx: TopicIndex,
    metas: list[platforms.ProblemMeta],
    topic_fn=None,
    frequency_fn=None,
) -> dict[str, uuid.UUID]:
    """Insert new problems/links, refresh metadata on existing ones, add topics. Returns url -> problem_id."""
    url_to_pid = dict(db.execute(select(ProblemLink.url, ProblemLink.problem_id).where(ProblemLink.url.in_([m.url for m in metas]))).all())
    new_problems, new_links, updates = [], [], []
    for m in metas:
        pid = url_to_pid.get(m.url)
        meta_json = {"paid": True} if m.paid else {}
        if m.number is not None:
            meta_json["lc"] = m.number
        freq = frequency_fn(m) if frequency_fn else 0
        if pid is None:
            pid = uuid.uuid4()
            url_to_pid[m.url] = pid
            new_problems.append({
                "id": pid, "title": m.title, "slug": slugify(m.title), "difficulty": m.difficulty, "rating": m.rating,
                "tags": m.tags, "meta": meta_json, "frequency": freq, "is_custom": False, "domain": "dsa", "is_premium": m.paid,
            })
            new_links.append({"id": uuid.uuid4(), "problem_id": pid, "platform": m.platform, "url": m.url, "external_id": m.external_id})
        else:
            updates.append({"id": pid, "title": m.title, "difficulty": m.difficulty, "rating": m.rating, "tags": m.tags, "meta": meta_json, "frequency": freq, "is_premium": m.paid})

    for i in range(0, len(new_problems), 1000):
        db.execute(insert(Problem), new_problems[i:i + 1000])
        db.execute(insert(ProblemLink), new_links[i:i + 1000])
    if updates:
        db.execute(update(Problem), updates)

    # topics
    existing_pairs = set(db.execute(select(ProblemTopic.problem_id, ProblemTopic.topic_id).where(ProblemTopic.problem_id.in_(list(url_to_pid.values())))).all()) if url_to_pid else set()
    rows = []
    for m in metas:
        pid = url_to_pid[m.url]
        slugs = topic_fn(m) if topic_fn else topics_for_problem(m.platform, m.title, m.tags)
        tier = tier_for(m.difficulty)
        for slug in idx.with_ancestors(slugs):
            pair = (pid, idx.id_by_slug[slug])
            if pair not in existing_pairs:
                existing_pairs.add(pair)
                rows.append({"problem_id": pid, "topic_id": pair[1], "ladder_tier": tier, "ladder_order": 100_000})
    for i in range(0, len(rows), 2000):
        db.execute(insert(ProblemTopic), rows[i:i + 2000])
    db.commit()
    log(f"  +{len(new_problems)} new, {len(updates)} refreshed, +{len(rows)} topic tags")
    return url_to_pid


def import_leetcode(db: Session, idx: TopicIndex) -> None:
    log("leetcode: fetching problem list (GraphQL)...")
    metas = platforms.fetch_leetcode_all()
    log(f"  {len(metas)} problems")
    upsert_metas(db, idx, metas)


def mark_sql_problems(db: Session) -> None:
    """LeetCode's database problems arrive with the main import; they belong to the SQL section, not DSA."""
    rows = db.execute(select(Problem.id, Problem.tags).where(Problem.is_custom.is_(False), Problem.domain == ProblemDomain.dsa)).all()
    ids = [pid for pid, tags in rows if "database" in (tags or [])]
    for i in range(0, len(ids), 500):
        db.execute(update(Problem).where(Problem.id.in_(ids[i:i + 500])).values(domain=ProblemDomain.sql))
    db.commit()
    log(f"sql: moved {len(ids)} database problems to the SQL section")


def import_codeforces(db: Session, idx: TopicIndex) -> None:
    log("codeforces: fetching problemset (rating <= 2200)...")
    metas = platforms.fetch_codeforces_all()
    log(f"  {len(metas)} problems")
    upsert_metas(db, idx, metas, frequency_fn=lambda m: min(100, m.popularity // 1000))


def get_list(db: Session, slug: str, name: str, source_url: str | None) -> SeedList:
    sl = db.scalar(select(SeedList).where(SeedList.slug == slug))
    if sl is None:
        sl = SeedList(slug=slug, name=name, source_url=source_url)
        db.add(sl)
        db.flush()
    sl.name, sl.source_url = name, source_url
    return sl


def set_list_items(db: Session, sl: SeedList, problem_ids: list[uuid.UUID]) -> None:
    db.execute(delete(SeedListItem).where(SeedListItem.seed_list_id == sl.id))
    seen, rows = set(), []
    for pid in problem_ids:
        if pid not in seen:
            seen.add(pid)
            rows.append({"seed_list_id": sl.id, "problem_id": pid, "position": len(rows)})
    if rows:
        db.execute(insert(SeedListItem), rows)


def apply_curated_order(db: Session, idx: TopicIndex, items: list[tuple[uuid.UUID, list[str]]]) -> None:
    """Curated problems get topics (with ancestors) and rank first on the ladder, in list order."""
    pids = [pid for pid, _ in items]
    existing = {(pt.problem_id, pt.topic_id): pt for pt in db.scalars(select(ProblemTopic).where(ProblemTopic.problem_id.in_(pids)))}
    diffs = dict(db.execute(select(Problem.id, Problem.difficulty).where(Problem.id.in_(pids))).all())
    for pos, (pid, slugs) in enumerate(items):
        # slugs[0] is the list category: the problem ranks at `pos` there and in its own extra sub-patterns.
        # Parents reached only through an extra tag (e.g. DP via "DP on Trees" for a tree problem) rank after
        # that topic's own curated problems.
        primary = idx.with_ancestors(slugs[:1]) | set(slugs[1:])
        for slug in idx.with_ancestors(slugs):
            order = pos if slug in primary else 50_000 + pos
            key = (pid, idx.id_by_slug[slug])
            pt = existing.get(key)
            if pt is None:
                pt = ProblemTopic(problem_id=pid, topic_id=key[1], ladder_tier=tier_for(diffs.get(pid)), ladder_order=order)
                db.add(pt)
                existing[key] = pt
            else:
                pt.ladder_order = order if pt.ladder_order >= 50_000 else min(pt.ladder_order, order)


def import_cses(db: Session, idx: TopicIndex) -> None:
    log("cses: fetching problem set...")
    rows = platforms.fetch_cses()
    log(f"  {len(rows)} problems")
    by_url = {m.url: sec for sec, m in rows}
    url_to_pid = upsert_metas(
        db, idx, [m for _, m in rows],
        topic_fn=lambda m: {CSES_SECTION_MAP[by_url[m.url]]} if by_url[m.url] in CSES_SECTION_MAP else set(),
    )
    sl = get_list(db, "cses", "CSES Problem Set", "https://cses.fi/problemset/")
    set_list_items(db, sl, [url_to_pid[m.url] for _, m in rows])
    db.commit()


def lc_url(slug: str) -> str:
    return f"https://leetcode.com/problems/{slug}/"


def seed_neetcode(db: Session, idx: TopicIndex) -> None:
    urls = [lc_url(s) for _, items in NEETCODE_150 for s, _ in items]
    url_to_pid = dict(db.execute(select(ProblemLink.url, ProblemLink.problem_id).where(ProblemLink.url.in_(urls))).all())
    items, missing = [], []
    for cat, entries in NEETCODE_150:
        for slug, extra in entries:
            pid = url_to_pid.get(lc_url(slug))
            if pid is None:
                missing.append(slug)
                continue
            items.append((pid, [cat, *extra]))
    apply_curated_order(db, idx, items)
    sl = get_list(db, "neetcode-150", "NeetCode 150", "https://neetcode.io/practice")
    set_list_items(db, sl, [pid for pid, _ in items])
    db.commit()
    log(f"neetcode-150: {len(items)} linked" + (f", missing: {', '.join(missing)}" if missing else ""))


def seed_leetcode_lists(db: Session, idx: TopicIndex) -> None:
    """LeetCode's official study plans (grouped by topic) + the full free problem set in LeetCode order."""
    lc = dict(db.execute(select(ProblemLink.url, ProblemLink.problem_id).where(ProblemLink.platform == Platform.leetcode)).all())
    for plan_slug, source in LC_STUDY_PLANS:
        name, groups = platforms.fetch_leetcode_study_plan(plan_slug)
        items, missing = [], []
        for group, slugs in groups:
            topics = LC_PLAN_GROUP_MAP.get(group, [])
            for s in slugs:
                pid = lc.get(lc_url(s))
                if pid is None:
                    missing.append(s)
                elif topics:
                    items.append((pid, topics))
                else:
                    items.append((pid, []))
        apply_curated_order(db, idx, [(pid, t) for pid, t in items if t])
        sl = get_list(db, plan_slug, name, source)
        set_list_items(db, sl, [pid for pid, _ in items])
        db.commit()
        log(f"{plan_slug}: {len(items)} linked" + (f", missing: {', '.join(missing)}" if missing else ""))

    # Every free LeetCode problem, ordered by LeetCode number (no ladder boost: it's the whole catalogue).
    rows = db.execute(
        select(Problem.id, Problem.meta)
        .join(ProblemLink, ProblemLink.problem_id == Problem.id)
        .where(ProblemLink.platform == Platform.leetcode, Problem.is_premium.is_(False), Problem.is_custom.is_(False))
    ).all()
    ordered = sorted(rows, key=lambda r: (r.meta or {}).get("lc", 10**9))
    sl = get_list(db, "leetcode-problemset", "LeetCode Problem Set", "https://leetcode.com/problemset/")
    set_list_items(db, sl, [r.id for r in ordered])
    db.commit()
    log(f"leetcode-problemset: {len(ordered)} free problems")


def seed_extra_lists(db: Session, idx: TopicIndex) -> None:
    """JSON lists in seed_data/lists/: {"slug","name","source_url","items":[{"url","topics":[...]}]}"""
    for path in sorted(LISTS_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        items, missing = [], 0
        for it in data["items"]:
            try:
                url = platforms.parse_problem_url(it["url"]).url
            except platforms.UnsupportedLink:
                missing += 1
                continue
            pid = db.scalar(select(ProblemLink.problem_id).where(ProblemLink.url == url))
            if pid is None:
                missing += 1
                continue
            items.append((pid, it.get("topics", [])))
        apply_curated_order(db, idx, items)
        sl = get_list(db, data["slug"], data["name"], data.get("source_url"))
        set_list_items(db, sl, [pid for pid, _ in items])
        db.commit()
        log(f"{data['slug']}: {len(items)} linked, {missing} not found")


def seed_company_tags(db: Session) -> None:
    lc_pids = {
        url.removeprefix("https://leetcode.com/problems/").rstrip("/"): pid
        for url, pid in db.execute(select(ProblemLink.url, ProblemLink.problem_id).where(ProblemLink.platform == Platform.leetcode))
    }
    companies = {c.slug: c.id for c in db.scalars(select(Company))}
    total = 0
    for slug, _, _, prefix in COMPANIES:
        if not prefix:
            continue
        rows = platforms.fetch_company_problems(prefix)
        cid = companies[slug]
        db.execute(delete(problem_companies).where(problem_companies.c.company_id == cid))
        seen, batch = set(), []
        for lc_slug, freq in rows:
            pid = lc_pids.get(lc_slug)
            if pid and pid not in seen:
                seen.add(pid)
                batch.append({"problem_id": pid, "company_id": cid, "frequency": max(1, round(freq * 10))})
        if batch:
            db.execute(insert(problem_companies), batch)
        db.commit()
        total += len(batch)
        log(f"  {slug}: {len(batch)} problems")
    log(f"company tags: {total}")


def recompute_frequency(db: Session) -> None:
    """LeetCode/CSES popularity from how many companies ask it (and how often) + curated lists containing it.
    Codeforces uses solve counts."""
    comp = {
        pid: (n, int(f or 0))
        for pid, n, f in db.execute(
            select(problem_companies.c.problem_id, func.count(), func.sum(problem_companies.c.frequency)).group_by(problem_companies.c.problem_id)
        )
    }
    # Whole-catalogue lists ("problem sets") don't signal popularity; only hand-picked interview lists do.
    picked = select(SeedList.id).where(SeedList.slug.notin_(PROBLEM_SET_LISTS))
    lists = dict(
        db.execute(
            select(SeedListItem.problem_id, func.count()).where(SeedListItem.seed_list_id.in_(picked)).group_by(SeedListItem.problem_id)
        ).all()
    )
    pids = set(comp) | set(lists)
    cf = set(db.scalars(select(ProblemLink.problem_id).where(ProblemLink.platform == Platform.codeforces)))
    updates = [
        {"id": pid, "frequency": comp.get(pid, (0, 0))[0] * 4 + comp.get(pid, (0, 0))[1] // 10 + lists.get(pid, 0) * 25}
        for pid in pids
        if pid not in cf
    ]
    # Start from zero so problems that lost their signal don't keep a stale score.
    db.execute(update(Problem).where(Problem.id.notin_(select(ProblemLink.problem_id).where(ProblemLink.platform == Platform.codeforces))).values(frequency=0))
    for i in range(0, len(updates), 1000):
        db.execute(update(Problem), updates[i:i + 1000])
    db.commit()
    log(f"frequency: {len(updates)} problems scored")


STEPS = ["topics", "companies", "leetcode", "sql", "codeforces", "cses", "neetcode", "leetcode-lists", "company-tags", "lists", "frequency"]


def run(steps: list[str]) -> None:
    t0 = time.time()
    with SessionLocal() as db:
        if "topics" in steps:
            seed_topics(db)
        if "companies" in steps:
            seed_companies(db)
        idx = TopicIndex(db)
        if "leetcode" in steps:
            import_leetcode(db, idx)
        if "sql" in steps:
            mark_sql_problems(db)
        if "codeforces" in steps:
            import_codeforces(db, idx)
        if "cses" in steps:
            import_cses(db, idx)
        if "neetcode" in steps:
            seed_neetcode(db, idx)
        if "leetcode-lists" in steps:
            seed_leetcode_lists(db, idx)
        if "lists" in steps:
            seed_extra_lists(db, idx)
        if "company-tags" in steps:
            log("company tags: fetching company-wise dataset...")
            seed_company_tags(db)
        if "frequency" in steps:
            recompute_frequency(db)
    log(f"done in {time.time() - t0:.1f}s. let's grind.")


if __name__ == "__main__":
    args = sys.argv[1:] or STEPS
    bad = [a for a in args if a not in STEPS]
    if bad:
        sys.exit(f"Unknown step(s): {', '.join(bad)}. Steps: {', '.join(STEPS)}")
    run(args)
