"""Module 9: contest calendar, email reminders and the post-contest upsolve list."""

import logging
import time
import uuid
from datetime import timedelta
from html import escape

import httpx
from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.security import utcnow
from app.models import Contest, ContestReminder, PlatformAccount, Problem, ProblemLink, UpsolveItem, User, UserProblem
from app.models.base import as_utc
from app.models.enums import Platform, ProblemStatus
from app.services import email_service, platforms
from app.services.problem_service import TopicIndex, visible_to
from app.services.tracking_service import user_tz

log = logging.getLogger("grindset.contests")
REFRESH_SECONDS = 3600
_last_refresh = 0.0

FETCHERS = {
    Platform.codeforces: platforms.fetch_codeforces_contests,
    Platform.leetcode: platforms.fetch_leetcode_contests,
    Platform.codechef: platforms.fetch_codechef_contests,
}


def refresh(db: Session, *, force: bool = False) -> list[str]:
    """Updates the calendar at most hourly. Returns the platforms that couldn't be reached."""
    global _last_refresh
    if not force and time.monotonic() - _last_refresh < REFRESH_SECONDS and _last_refresh:
        return []
    failed = []
    for platform, fetch in FETCHERS.items():
        try:
            found = fetch()
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as e:
            log.warning("contest fetch %s: %s", platform.value, e)
            failed.append(platform.value)
            continue
        existing = {c.external_id: c for c in db.scalars(select(Contest).where(Contest.platform == platform))}
        for item in found:
            row = existing.get(item["external_id"])
            if row is None:
                row = existing[item["external_id"]] = Contest(platform=platform, external_id=item["external_id"])
                db.add(row)
            row.name, row.start_time, row.duration_seconds, row.url = item["name"][:256], item["start"], item["duration"], item["url"]
        try:
            db.commit()
        except IntegrityError:  # another request refreshed at the same moment
            db.rollback()
    _last_refresh = time.monotonic()
    return failed


def calendar(db: Session, user_id: uuid.UUID) -> dict:
    failed = refresh(db)
    now = utcnow()
    rows = db.scalars(select(Contest).where(Contest.start_time >= now - timedelta(days=14)).order_by(Contest.start_time)).all()
    reminders = dict(db.execute(select(ContestReminder.contest_id, ContestReminder.remind_at).where(ContestReminder.user_id == user_id)).all())
    upcoming, past = [], []
    for c in rows:
        start = as_utc(c.start_time)
        item = {
            "id": c.id, "platform": c.platform, "name": c.name, "start_time": start, "duration_seconds": c.duration_seconds,
            "url": c.url, "running": start <= now < start + timedelta(seconds=c.duration_seconds),
            "remind_minutes": round((start - as_utc(reminders[c.id])).total_seconds() / 60) if c.id in reminders else None,
        }
        (past if start + timedelta(seconds=c.duration_seconds) <= now else upcoming).append(item)
    return {"upcoming": upcoming, "past": past[::-1], "unavailable": failed}


def _contest(db: Session, contest_id: uuid.UUID) -> Contest:
    c = db.get(Contest, contest_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Contest not found")
    return c


# ---------------- reminders ----------------
def set_reminder(db: Session, user_id: uuid.UUID, contest_id: uuid.UUID, minutes_before: int) -> None:
    c = _contest(db, contest_id)
    remind_at = as_utc(c.start_time) - timedelta(minutes=minutes_before)
    if as_utc(c.start_time) <= utcnow():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "That contest has already started")
    r = db.scalar(select(ContestReminder).where(ContestReminder.user_id == user_id, ContestReminder.contest_id == c.id))
    if r is None:
        r = ContestReminder(user_id=user_id, contest_id=c.id)
        db.add(r)
    r.remind_at, r.sent_at = remind_at, None
    db.commit()


def remove_reminder(db: Session, user_id: uuid.UUID, contest_id: uuid.UUID) -> None:
    db.execute(delete(ContestReminder).where(ContestReminder.user_id == user_id, ContestReminder.contest_id == contest_id))
    db.commit()


def send_due_reminders(db: Session) -> int:
    now = utcnow()
    due = db.execute(
        select(ContestReminder, Contest, User)
        .join(Contest, Contest.id == ContestReminder.contest_id)
        .join(User, User.id == ContestReminder.user_id)
        .where(ContestReminder.sent_at.is_(None), ContestReminder.remind_at <= now)
    ).all()
    sent = 0
    for reminder, contest, user in due:
        reminder.sent_at = now  # marked first: a mail hiccup must not cause repeats every 5 minutes
        db.commit()
        start = as_utc(contest.start_time)
        if start <= now or not user.is_active:
            continue
        when = start.astimezone(user_tz(user)).strftime("%a %d %b, %I:%M %p")
        text = f"{contest.name} starts {when}.\n{contest.url or ''}\n\nGrind smart."
        html = f"<p><b>{escape(contest.name)}</b> starts {escape(when)}.</p><p><a href=\"{escape(contest.url or '')}\">Open contest</a></p>"
        email_service.send_email(user.email, f"Contest reminder: {contest.name}", html, text)
        sent += 1
    return sent


def run_reminder_job() -> None:
    with SessionLocal() as db:
        send_due_reminders(db)


def run_refresh_job() -> None:
    with SessionLocal() as db:
        refresh(db, force=True)


# ---------------- upsolve ----------------
def upsolve_list(db: Session, user_id: uuid.UUID) -> list[dict]:
    rows = db.execute(
        select(UpsolveItem, Problem.title, Problem.difficulty, Contest.name, UserProblem.status)
        .join(Problem, Problem.id == UpsolveItem.problem_id)
        .outerjoin(Contest, Contest.id == UpsolveItem.contest_id)
        .outerjoin(UserProblem, (UserProblem.problem_id == UpsolveItem.problem_id) & (UserProblem.user_id == user_id))
        .where(UpsolveItem.user_id == user_id, visible_to(user_id))
        .order_by(UpsolveItem.done, UpsolveItem.created_at.desc(), Problem.title)
    ).all()
    return [
        {"id": item.id, "problem_id": item.problem_id, "title": title, "difficulty": diff, "contest": contest,
         "done": item.done or state == ProblemStatus.solved}
        for item, title, diff, contest, state in rows
    ]


def add_upsolve(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID, contest_id: uuid.UUID | None = None) -> bool:
    if db.scalar(select(Problem.id).where(Problem.id == problem_id, visible_to(user_id))) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    if contest_id:
        _contest(db, contest_id)
    if db.scalar(select(UpsolveItem.id).where(UpsolveItem.user_id == user_id, UpsolveItem.problem_id == problem_id)):
        return False
    db.add(UpsolveItem(user_id=user_id, problem_id=problem_id, contest_id=contest_id, done=False))
    db.commit()
    return True


def _item(db: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> UpsolveItem:
    item = db.scalar(select(UpsolveItem).where(UpsolveItem.id == item_id, UpsolveItem.user_id == user_id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not on your list")
    return item


def set_upsolve_done(db: Session, user_id: uuid.UUID, item_id: uuid.UUID, done: bool) -> None:
    _item(db, user_id, item_id).done = done
    db.commit()


def remove_upsolve(db: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> None:
    db.delete(_item(db, user_id, item_id))
    db.commit()


def import_codeforces_upsolve(db: Session, user: User, contest_id: uuid.UUID) -> dict:
    """Puts the contest problems you haven't solved on the upsolve list (uses the linked Codeforces handle)."""
    from app.seed import upsert_metas

    c = _contest(db, contest_id)
    if c.platform != Platform.codeforces:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Automatic upsolve lists only work for Codeforces. Add problems by hand.")
    handle = db.scalar(select(PlatformAccount.handle).where(PlatformAccount.user_id == user.id, PlatformAccount.platform == Platform.codeforces))
    if not handle:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Link your Codeforces handle on the dashboard first.")
    try:
        metas = platforms.fetch_codeforces_contest_problems(c.external_id)
        accepted = platforms.fetch_codeforces_accepted(c.external_id, handle)
    except (httpx.HTTPError, ValueError, KeyError) as e:
        log.warning("upsolve %s: %s", c.external_id, e)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Couldn't reach Codeforces. Try again in a bit.") from None
    if not metas:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Codeforces hasn't published this contest's problems yet.")

    urls = [m.url for m in metas]
    have = set(db.scalars(select(ProblemLink.url).where(ProblemLink.url.in_(urls))))
    missing = [m for m in metas if m.url not in have]
    if missing:  # newer than the last import of the question bank
        upsert_metas(db, TopicIndex(db), missing)
    by_url = dict(db.execute(select(ProblemLink.url, ProblemLink.problem_id).where(ProblemLink.url.in_(urls))).all())

    added = 0
    for m in metas:
        if m.external_id not in accepted and m.url in by_url:
            added += add_upsolve(db, user.id, by_url[m.url], c.id)
    return {"added": added, "solved_in_contest": sum(1 for m in metas if m.external_id in accepted), "total": len(metas)}
