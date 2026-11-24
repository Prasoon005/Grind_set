"""Module 2: auto-sync solved problems from LeetCode and Codeforces (server-side only).

- Codeforces: full accepted history (official API), including when each was solved, so the
  heatmap and streaks get backfilled.
- LeetCode: the public API only exposes the ~20 most recent accepted submissions. The
  scheduler re-syncs every few hours, so solves accumulate from the moment a handle is linked.
  Full history comes with the browser extension (Module 10).
"""

import logging
import re
import threading
import uuid
from datetime import UTC, datetime

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import PlatformAccount, ProblemLink, User
from app.models.enums import Platform
from app.services import platforms
from app.services.tracking_service import _get_or_create, mark_solved, recompute_streak

log = logging.getLogger("grindset.sync")

SYNCABLE = (Platform.leetcode, Platform.codeforces)
HANDLE_RE = re.compile(r"^[A-Za-z0-9_.\-]{2,40}$")


class SyncError(Exception):
    pass


# ---------------- fetchers ----------------
def leetcode_profile_exists(username: str) -> bool:
    r = httpx.post(
        platforms.LC_GRAPHQL,
        json={"query": "query q($u: String!) { matchedUser(username: $u) { username } }", "variables": {"u": username}},
        headers=platforms._LC_HEADERS,
        timeout=platforms.TIMEOUT,
    )
    r.raise_for_status()
    return bool((r.json().get("data") or {}).get("matchedUser"))


def leetcode_recent_ac(username: str) -> list[tuple[str, datetime]]:
    r = httpx.post(
        platforms.LC_GRAPHQL,
        json={
            "query": "query q($u: String!, $n: Int!) { recentAcSubmissionList(username: $u, limit: $n) { titleSlug timestamp } }",
            "variables": {"u": username, "n": 50},
        },
        headers=platforms._LC_HEADERS,
        timeout=platforms.TIMEOUT,
    )
    r.raise_for_status()
    rows = (r.json().get("data") or {}).get("recentAcSubmissionList") or []
    return [(row["titleSlug"], datetime.fromtimestamp(int(row["timestamp"]), UTC)) for row in rows]


def codeforces_profile_exists(handle: str) -> bool:
    r = httpx.get("https://codeforces.com/api/user.info", params={"handles": handle}, timeout=platforms.TIMEOUT, headers={"user-agent": platforms.UA})
    return r.status_code == 200 and r.json().get("status") == "OK"


def codeforces_accepted(handle: str) -> list[tuple[str, datetime]]:
    """(external id like '1520A', first accepted time)."""
    r = httpx.get("https://codeforces.com/api/user.status", params={"handle": handle}, timeout=httpx.Timeout(60.0), headers={"user-agent": platforms.UA})
    data = r.json()
    if data.get("status") != "OK":
        raise SyncError(data.get("comment") or "Codeforces API error")
    first: dict[str, datetime] = {}
    for s in data["result"]:
        p = s.get("problem", {})
        if s.get("verdict") != "OK" or "contestId" not in p:
            continue
        key = f"{p['contestId']}{p['index']}"
        at = datetime.fromtimestamp(int(s["creationTimeSeconds"]), UTC)
        if key not in first or at < first[key]:
            first[key] = at
    return list(first.items())


_PROFILE_PATTERNS = {
    Platform.leetcode: re.compile(r"leetcode\.(?:com|cn)/(?:u/)?([A-Za-z0-9_.\-]+)/?", re.I),
    Platform.codeforces: re.compile(r"codeforces\.com/profile/([A-Za-z0-9_.\-]+)", re.I),
}
_NOT_HANDLES = {"problems", "problemset", "contest", "discuss", "explore", "studyplan", "u"}


def handle_from_input(platform: Platform, raw: str) -> str:
    """Accepts a username or a profile link (leetcode.com/u/name, codeforces.com/profile/name)."""
    raw = raw.strip().rstrip("/")
    pat = _PROFILE_PATTERNS.get(platform)
    looks_like_link = "/" in raw or "leetcode." in raw.lower() or "codeforces." in raw.lower()
    if pat and looks_like_link:
        m = pat.search(raw)
        if m and m.group(1).lower() not in _NOT_HANDLES:
            return m.group(1)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Paste your profile link (e.g. leetcode.com/u/yourname) or just the username")
    return raw.lstrip("@")


def validate_handle(platform: Platform, handle: str) -> None:
    if platform not in SYNCABLE:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Only LeetCode and Codeforces can be synced")
    if not HANDLE_RE.match(handle):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That doesn't look like a valid username")
    try:
        ok = leetcode_profile_exists(handle) if platform == Platform.leetcode else codeforces_profile_exists(handle)
    except httpx.HTTPError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Couldn't reach {platform.value}. Try again in a bit.") from None
    if not ok:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No {platform.value} user called '{handle}'")


# ---------------- sync ----------------
def sync_account(db: Session, user: User, account: PlatformAccount) -> dict:
    """Marks accepted problems as solved. Returns counts; never raises for platform errors (records them)."""
    try:
        if account.platform == Platform.codeforces:
            accepted = codeforces_accepted(account.handle)
        else:
            accepted = leetcode_recent_ac(account.handle)
    except (httpx.HTTPError, SyncError, ValueError, KeyError) as e:
        account.sync_status, account.sync_error = "error", str(e)[:500]
        db.commit()
        return {"platform": account.platform, "found": 0, "new": 0, "not_in_bank": 0, "error": account.sync_error}

    ids = [ext for ext, _ in accepted]
    # Map platform ids to problems (only shared links, or links this user added).
    rows = db.execute(
        select(ProblemLink.external_id, ProblemLink.problem_id).where(
            ProblemLink.platform == account.platform,
            ProblemLink.external_id.in_(ids),
            (ProblemLink.added_by_id.is_(None)) | (ProblemLink.added_by_id == user.id),
        )
    ).all()
    by_ext = {ext: pid for ext, pid in rows}
    new = 0
    for ext, at in accepted:
        pid = by_ext.get(ext)
        if pid is None:
            continue
        up = _get_or_create(db, user, pid)
        if mark_solved(db, user, up, at, synced_from=account.platform.value):
            new += 1
    db.flush()
    recompute_streak(db, user)
    account.last_synced_at = utcnow()
    account.sync_status, account.sync_error = "ok", None
    db.commit()
    return {"platform": account.platform, "found": len(accepted), "new": new, "not_in_bank": len(accepted) - len(by_ext), "error": None}


_locks: dict[uuid.UUID, threading.Lock] = {}
_locks_guard = threading.Lock()


def _user_lock(user_id: uuid.UUID) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(user_id, threading.Lock())


def sync_account_locked(db: Session, user: User, account: PlatformAccount) -> dict | None:
    """Runs one account sync unless another sync for this user is already running (returns None then)."""
    lock = _user_lock(user.id)
    if not lock.acquire(blocking=False):
        return None
    try:
        return sync_account(db, user, account)
    finally:
        lock.release()


def sync_user(db: Session, user: User) -> list[dict]:
    """Syncs every linked account. If a sync is already running for this user, reports nothing new."""
    lock = _user_lock(user.id)
    if not lock.acquire(blocking=False):
        return []
    try:
        accounts = db.scalars(select(PlatformAccount).where(PlatformAccount.user_id == user.id)).all()
        return [sync_account(db, user, a) for a in accounts]
    finally:
        lock.release()


def sync_all_users() -> None:
    """Scheduler job: re-sync every linked account."""
    from app.core.db import SessionLocal

    with SessionLocal() as db:
        user_ids: list[uuid.UUID] = list(dict.fromkeys(db.scalars(select(PlatformAccount.user_id))))
        for uid in user_ids:
            user = db.get(User, uid)
            if user is None or not user.is_active:
                continue
            try:
                for res in sync_user(db, user):
                    if res["new"]:
                        log.info("sync %s %s: +%s", uid, res["platform"], res["new"])
            except Exception:  # noqa: BLE001 - one bad account mustn't stop the rest
                db.rollback()
                log.exception("sync failed for user %s", uid)
