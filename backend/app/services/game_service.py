"""Module 8: XP, levels, badges, boss battles and streak freezes.

XP is *derived* from facts (solves, revisions, active days, boss badges, duel wins) and reconciled into
`xp_events`, the same way streaks are recomputed. So it is idempotent, covers history from before this
module and from platform sync, and undoing a solve takes the XP back.

`solve_xp`, `level_for` and `streak_bonuses` are pure so they can be tested directly.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import ActivityDay, Badge, Duel, Problem, ProblemTopic, RevisionLog, Topic, User, UserBadge, UserProblem, XpEvent
from app.models.base import as_utc
from app.models.enums import BadgeKind, Difficulty, DuelStatus, ProblemStatus
from app.services.tracking_service import MAX_FREEZES, effective_streak, local_day, recompute_streak, user_tz

BASE_XP = {Difficulty.easy: 10, Difficulty.medium: 20, Difficulty.hard: 20, None: 15}
HARD_BONUS = 20
REVISE_XP = 5
REVISE_DAILY_CAP = 20  # problems per day that earn revision XP
STREAK_DAY_XP = 5
STREAK_WEEK_XP = 50
BOSS_XP = 100
DUEL_WIN_XP = 30

SOLVE_MILESTONES = (10, 50, 100, 250, 500)
STREAK_MILESTONES = (7, 30, 100)


def solve_xp(difficulty: Difficulty | None, *, hints_used: int, solution_seen: bool) -> dict[str, int]:
    """XP for one solve, by reason. Hard problems and solving without help earn extra."""
    out = {"solve": BASE_XP[difficulty]}
    if difficulty == Difficulty.hard:
        out["hard_bonus"] = HARD_BONUS
    if not hints_used and not solution_seen:
        out["no_hint_bonus"] = max(5, sum(out.values()) // 4)
    return out


def xp_needed(level: int) -> int:
    """Total XP required to reach a level: 0, 100, 300, 600, 1000..."""
    return 50 * level * (level - 1)


def level_for(xp: int) -> int:
    level = 1
    while xp >= xp_needed(level + 1):
        level += 1
    return level


def streak_bonuses(active: list[date], frozen: set[date]) -> list[tuple[date, str, int]]:
    """(day, reason, amount): +5 for each day that extends a run, +50 on every 7th. Freezes bridge gaps."""
    out = []
    run = 0
    prev: date | None = None
    days = set(active)
    for d in sorted(days | frozen):
        if prev is None or (d - prev).days != 1:
            run = 0
        prev = d
        if d not in days:
            continue
        run += 1
        if run >= 2:
            out.append((d, "streak", STREAK_DAY_XP))
        if run % 7 == 0:
            out.append((d, "streak_week", STREAK_WEEK_XP))
    return out


# =====================================================================
# Badges
# =====================================================================
def ensure_badges(db: Session) -> None:
    """Creates the badge catalogue once: one boss per top-level topic with a hard problem, plus milestones."""
    have = set(db.scalars(select(Badge.slug)))
    new: list[Badge] = []
    # Every topic gets its own boss: one solve must not unlock several topic badges.
    taken = set(db.scalars(select(Badge.boss_problem_id).where(Badge.boss_problem_id.is_not(None))))
    for topic in db.scalars(select(Topic).where(Topic.parent_id.is_(None)).order_by(Topic.order_index)):
        slug = f"topic-{topic.slug}"
        if slug in have:
            continue
        boss = db.scalar(
            select(Problem.id).join(ProblemTopic, ProblemTopic.problem_id == Problem.id)
            .where(ProblemTopic.topic_id == topic.id, Problem.difficulty == Difficulty.hard,
                   Problem.is_custom.is_(False), Problem.is_premium.is_(False), Problem.id.not_in(taken))
            .order_by(Problem.frequency.desc(), Problem.title).limit(1)
        )
        if boss:
            taken.add(boss)
            new.append(Badge(slug=slug, name=f"{topic.name} Master", description=f"Beat the {topic.name} boss without seeing the solution.",
                             kind=BadgeKind.topic, topic_id=topic.id, boss_problem_id=boss, icon=topic.icon))
    for n in SOLVE_MILESTONES:
        if f"solved-{n}" not in have:
            new.append(Badge(slug=f"solved-{n}", name=f"{n} Solved", description=f"Solve {n} problems.", kind=BadgeKind.milestone, icon="trophy"))
    for n in STREAK_MILESTONES:
        if f"streak-{n}" not in have:
            new.append(Badge(slug=f"streak-{n}", name=f"{n} Day Streak", description=f"Keep a {n} day streak.", kind=BadgeKind.streak, icon="flame"))
    if new:
        try:
            db.add_all(new)
            db.commit()
        except IntegrityError:  # another request seeded them first
            db.rollback()


def _deserved(badge: Badge, solved: dict[uuid.UUID, UserProblem], longest_streak: int) -> bool:
    if badge.kind == BadgeKind.topic:
        up = solved.get(badge.boss_problem_id) if badge.boss_problem_id else None
        return up is not None and not up.solution_seen
    n = int(badge.slug.rsplit("-", 1)[1])
    return len(solved) >= n if badge.kind == BadgeKind.milestone else longest_streak >= n


def _sync_badges(db: Session, user: User, solved: dict[uuid.UUID, UserProblem]) -> tuple[list[Badge], list[tuple[Badge, datetime]]]:
    """Returns (newly earned, all earned with dates)."""
    badges = db.scalars(select(Badge)).all()
    have = {ub.badge_id: ub for ub in db.scalars(select(UserBadge).where(UserBadge.user_id == user.id))}
    new, earned = [], []
    for b in badges:
        row = have.get(b.id)
        if _deserved(b, solved, user.longest_streak or 0):
            if row is None:
                at = utcnow()
                if b.kind == BadgeKind.topic:
                    at = as_utc(solved[b.boss_problem_id].first_solved_at) or at
                row = UserBadge(user_id=user.id, badge_id=b.id, earned_at=at)
                db.add(row)
                new.append(b)
            earned.append((b, as_utc(row.earned_at)))
        elif row is not None:  # e.g. the boss solve was undone
            db.delete(row)
    return new, earned


# =====================================================================
# Reconcile
# =====================================================================
def _noon(user: User, d: date) -> datetime:
    return min(datetime.combine(d, time(12), tzinfo=user_tz(user)).astimezone(UTC), utcnow())


def reconcile(db: Session, user: User) -> list[Badge]:
    """Brings xp_events, badges, freezes and level in line with the user's history. Returns new badges."""
    ensure_badges(db)
    recompute_streak(db, user)  # also spends a freeze if yesterday was missed

    rows = db.execute(
        select(UserProblem, Problem.difficulty).join(Problem, Problem.id == UserProblem.problem_id)
        .where(UserProblem.user_id == user.id, UserProblem.status.in_((ProblemStatus.solved, ProblemStatus.revise_later)),
               UserProblem.first_solved_at.is_not(None))
    ).all()
    solved = {up.problem_id: up for up, _ in rows}
    new_badges, earned = _sync_badges(db, user, solved)

    # What should exist: key -> (amount, when)
    want: dict[tuple, tuple[int, datetime]] = {}
    for up, difficulty in rows:
        at = as_utc(up.first_solved_at)
        for reason, amount in solve_xp(difficulty, hints_used=up.hints_used or 0, solution_seen=bool(up.solution_seen)).items():
            want[(reason, up.problem_id, None)] = (amount, at)

    per_day: dict[date, int] = {}
    for pid, created in db.execute(
        select(RevisionLog.problem_id, RevisionLog.created_at).where(RevisionLog.user_id == user.id).order_by(RevisionLog.created_at)
    ):
        if pid not in solved:
            continue
        d = local_day(user, created)
        key = ("revise", pid, d)
        if key not in want and per_day.get(d, 0) < REVISE_DAILY_CAP:
            want[key] = (REVISE_XP, as_utc(created))
            per_day[d] = per_day.get(d, 0) + 1

    days = db.scalars(select(ActivityDay).where(ActivityDay.user_id == user.id)).all()
    active = [a.day for a in days if (a.solved_count or 0) + (a.revised_count or 0) > 0]
    for d, reason, amount in streak_bonuses(active, {a.day for a in days if a.freeze_used}):
        want[(reason, None, d)] = (amount, _noon(user, d))

    for badge, at in earned:
        if badge.kind == BadgeKind.topic:
            want[("boss", badge.id, None)] = (BOSS_XP, at)
    for duel_id, ended in db.execute(
        select(Duel.id, Duel.ended_at).where(Duel.winner_id == user.id, Duel.status == DuelStatus.finished)
    ):
        want[("duel", duel_id, None)] = (DUEL_WIN_XP, as_utc(ended) or utcnow())

    # Diff against what is stored.
    dated = {"revise", "streak", "streak_week"}
    have: dict[tuple, XpEvent] = {}
    stale: list[uuid.UUID] = []
    for e in db.scalars(select(XpEvent).where(XpEvent.user_id == user.id)):
        key = (e.reason, e.ref_id, local_day(user, e.created_at) if e.reason in dated else None)
        if key in have or key not in want:
            stale.append(e.id)
        else:
            have[key] = e
    if stale:
        db.execute(delete(XpEvent).where(XpEvent.id.in_(stale)))
    for key, (amount, at) in want.items():
        e = have.get(key)
        if e is None:
            db.add(XpEvent(user_id=user.id, reason=key[0], ref_id=key[1], amount=amount, created_at=at))
            # A fresh week of streak earns a freeze (old history doesn't).
            if key[0] == "streak_week" and (local_day(user) - key[2]).days <= 1:
                user.streak_freezes = min(MAX_FREEZES, (user.streak_freezes or 0) + 1)
        elif e.amount != amount:
            e.amount = amount

    user.xp = sum(amount for amount, _ in want.values())
    user.level = level_for(user.xp)
    try:
        db.commit()
    except IntegrityError:  # another request reconciled this user at the same moment
        db.rollback()
        return []
    return new_badges


def profile(db: Session, user: User) -> dict:
    new = reconcile(db, user)
    earned = dict(db.execute(select(UserBadge.badge_id, UserBadge.earned_at).where(UserBadge.user_id == user.id)).all())
    badges = db.execute(
        select(Badge, Problem.title, Topic.order_index)
        .outerjoin(Problem, Problem.id == Badge.boss_problem_id)
        .outerjoin(Topic, Topic.id == Badge.topic_id)
    ).all()
    kind_order = {BadgeKind.topic: 0, BadgeKind.milestone: 1, BadgeKind.streak: 2}
    badges.sort(key=lambda r: (kind_order.get(r[0].kind, 9), r[2] or 0, len(r[0].slug), r[0].slug))
    level = user.level
    recent = db.scalars(select(XpEvent).where(XpEvent.user_id == user.id).order_by(XpEvent.created_at.desc()).limit(12)).all()
    titles = dict(db.execute(select(Problem.id, Problem.title).where(Problem.id.in_([e.ref_id for e in recent if e.ref_id]))).all())
    week = db.scalars(select(XpEvent.amount).where(XpEvent.user_id == user.id, XpEvent.created_at >= week_start())).all()
    return {
        "xp": user.xp, "level": level, "level_floor": xp_needed(level), "next_level_at": xp_needed(level + 1), "week_xp": sum(week),
        "streak": effective_streak(user), "freezes": user.streak_freezes or 0, "max_freezes": MAX_FREEZES,
        "badges": [
            {"slug": b.slug, "name": b.name, "description": b.description, "kind": b.kind.value, "icon": b.icon,
             "earned_at": earned.get(b.id), "boss_problem_id": b.boss_problem_id, "boss_title": title}
            for b, title, _ in badges
        ],
        "new_badges": [b.name for b in new],
        "recent": [{"reason": e.reason, "amount": e.amount, "at": e.created_at, "title": titles.get(e.ref_id)} for e in recent],
    }


def week_start(now: datetime | None = None) -> datetime:
    """Monday 00:00 UTC: one shared week for everyone in a league."""
    now = now or utcnow()
    return datetime.combine((now - timedelta(days=now.weekday())).date(), time.min, tzinfo=UTC)
