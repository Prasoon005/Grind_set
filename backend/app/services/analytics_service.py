"""Module 9: topic strength, splits, weekly solves, time per topic and suggestions.

All of it is computed from the user's own tracking rows; nothing is stored.
"""

import uuid
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Problem, ProblemLink, ProblemTopic, Topic, User, UserProblem
from app.models.enums import Platform, ProblemStatus
from app.services.company_service import solve_quality
from app.services.tracking_service import local_day

# The radar stays readable with a fixed set of the topics interviews lean on most.
RADAR_TOPICS = ("arrays", "binary-search", "strings", "trees", "graphs", "dp", "greedy", "stack-queue")
STRENGTH_TARGET = 12  # solid solves in a topic for full strength
WEEKS = 12


def strength(quality: float, struggled: int, attempted_total: int) -> int:
    """0-100: how much you've solved cleanly, pulled down by the share that went badly."""
    base = min(1.0, quality / STRENGTH_TARGET)
    trouble = struggled / (attempted_total + 2)  # +2: one bad problem shouldn't sink a topic
    return round(100 * base * (1 - 0.5 * trouble))


def week_buckets(days: list[date], today: date, weeks: int = WEEKS) -> list[dict]:
    """Solves per Monday-started week, oldest first, empty weeks included."""
    this_monday = today - timedelta(days=today.weekday())
    starts = [this_monday - timedelta(weeks=i) for i in range(weeks - 1, -1, -1)]
    counts = dict.fromkeys(starts, 0)
    for d in days:
        monday = d - timedelta(days=d.weekday())
        if monday in counts:
            counts[monday] += 1
    return [{"week": w, "solved": n} for w, n in counts.items()]


def analytics(db: Session, user: User) -> dict:
    rows = db.execute(
        select(UserProblem, Problem.difficulty).join(Problem, Problem.id == UserProblem.problem_id)
        .where(UserProblem.user_id == user.id, UserProblem.status != ProblemStatus.todo)
    ).all()
    ids = [up.problem_id for up, _ in rows]
    topics = db.execute(select(Topic.id, Topic.slug, Topic.name).where(Topic.parent_id.is_(None)).order_by(Topic.order_index)).all()
    slug_of = {t.id: t.slug for t in topics}
    topics_of: dict[uuid.UUID, list[str]] = defaultdict(list)
    platform_of: dict[uuid.UUID, list[Platform]] = defaultdict(list)
    if ids:
        for pid, tid in db.execute(select(ProblemTopic.problem_id, ProblemTopic.topic_id).where(ProblemTopic.problem_id.in_(ids))):
            if tid in slug_of:
                topics_of[pid].append(slug_of[tid])
        for pid, platform in db.execute(select(ProblemLink.problem_id, ProblemLink.platform).where(ProblemLink.problem_id.in_(ids))):
            platform_of[pid].append(platform)

    quality: dict[str, float] = defaultdict(float)
    solved: dict[str, int] = defaultdict(int)
    struggled: dict[str, int] = defaultdict(int)
    tracked: dict[str, int] = defaultdict(int)
    seconds: dict[str, int] = defaultdict(int)
    timed: dict[str, int] = defaultdict(int)
    difficulty = {"easy": 0, "medium": 0, "hard": 0, "unrated": 0}
    platforms: dict[str, int] = defaultdict(int)
    solve_days: list[date] = []
    order = list(Platform)

    for up, diff in rows:
        q = solve_quality(up.status, up.confidence)
        done = up.status in (ProblemStatus.solved, ProblemStatus.revise_later) and up.first_solved_at is not None
        bad = up.status in (ProblemStatus.stuck, ProblemStatus.attempted) or (up.confidence or 5) <= 2 or (up.lapse_count or 0) > 0
        for t in topics_of.get(up.problem_id, []):
            tracked[t] += 1
            quality[t] += q
            struggled[t] += bad
            solved[t] += done
            if done and up.total_time_seconds:
                seconds[t] += up.total_time_seconds
                timed[t] += 1
        if done:
            difficulty[diff.value if diff else "unrated"] += 1
            links = sorted(platform_of.get(up.problem_id, []), key=order.index)
            platforms[up.synced_from or (links[0].value if links else "other")] += 1
            solve_days.append(local_day(user, up.first_solved_at))

    table = [
        {"slug": t.slug, "name": t.name, "solved": solved[t.slug], "strength": strength(quality[t.slug], struggled[t.slug], tracked[t.slug]),
         "avg_minutes": round(seconds[t.slug] / timed[t.slug] / 60, 1) if timed[t.slug] else None, "timed": timed[t.slug]}
        for t in topics
    ]
    by_slug = {row["slug"]: row for row in table}
    radar = [by_slug[s] for s in RADAR_TOPICS if s in by_slug]

    # Suggest the weakest core topics, preferring ones already started (a struggle beats a blank).
    weak = sorted(radar, key=lambda r: (r["strength"], -struggled[r["slug"]], RADAR_TOPICS.index(r["slug"])))
    suggestions = []
    for row in weak:
        if row["strength"] >= 70 or len(suggestions) == 3:
            break
        if struggled[row["slug"]]:
            why = f"{struggled[row['slug']]} of your {row['name']} problems went badly"
        elif row["solved"]:
            why = f"only {row['solved']} solved so far"
        else:
            why = "not started yet"
        suggestions.append({"slug": row["slug"], "name": row["name"], "text": f"Solve 5 {row['name']} problems this week", "reason": why})

    return {
        "total_solved": len(solve_days),
        "topics": table,
        "radar": radar,
        "difficulty": difficulty,
        "platforms": [{"platform": p, "solved": n} for p, n in sorted(platforms.items(), key=lambda x: -x[1])],
        "weekly": week_buckets(solve_days, local_day(user)),
        "suggestions": suggestions,
    }
