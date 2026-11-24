import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

from app.models import ActivityDay, Problem, ProblemLink, User
from app.models.enums import Difficulty, Platform
from app.services import sync_service, tracking_service


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def probs(db_session):
    db = db_session()
    out = {}
    for i, (title, diff, ext) in enumerate([("Two Sum", Difficulty.easy, "1A"), ("Coin Change", Difficulty.medium, "2B"), ("Burst", Difficulty.hard, "3C")]):
        p = Problem(title=title, slug=title.lower(), difficulty=diff, tags=[], meta={})
        db.add(p)
        db.flush()
        db.add(ProblemLink(problem_id=p.id, platform=Platform.codeforces, url=f"https://codeforces.com/problemset/problem/{i + 1}/{ext[-1]}", external_id=ext))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


def put(client, t, pid, **body):
    return client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json=body)


def test_solve_counts_today_and_starts_streak(client, signup_and_verify, probs):
    t, _, _ = signup_and_verify()
    r = put(client, t, probs["Two Sum"], status="solved", confidence=5)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["state"]["status"] == "solved" and body["state"]["attempts"] == 1
    assert body["state"]["next_review_at"] is not None  # spaced repetition starts at +1 day
    assert body["today_solved"] == 1 and body["streak"]["current"] == 1
    # Marking solved again doesn't double count
    assert put(client, t, probs["Two Sum"], status="solved").json()["today_solved"] == 1
    # Shows up in the problem list as solved
    items = client.get("/api/problems", params={"status": "solved"}, headers=auth(t)).json()["items"]
    assert [i["title"] for i in items] == ["Two Sum"]


def test_undo_solve_same_day(client, signup_and_verify, probs):
    t, _, _ = signup_and_verify()
    put(client, t, probs["Two Sum"], status="solved")
    r = put(client, t, probs["Two Sum"], status="todo").json()
    assert r["today_solved"] == 0 and r["state"]["first_solved_at"] is None and r["streak"]["current"] == 0


def test_attempts_and_confidence_flags(client, signup_and_verify, probs, db_session):
    t, _, _ = signup_and_verify()
    put(client, t, probs["Coin Change"], status="attempted")
    put(client, t, probs["Coin Change"], status="stuck")
    r = put(client, t, probs["Coin Change"], status="solved", confidence=2).json()
    assert r["state"]["attempts"] == 2 and r["state"]["confidence"] == 2
    db = db_session()
    from app.models import UserProblem

    up = db.query(UserProblem).one()
    assert up.solution_seen and up.hints_used >= 1
    db.close()
    # Clearing confidence explicitly
    assert put(client, t, probs["Coin Change"], confidence=None).json()["state"]["confidence"] is None


def test_timer_accumulates_and_switching_closes_previous(client, signup_and_verify, probs, db_session, monkeypatch):
    t, _, _ = signup_and_verify()
    base = datetime(2026, 1, 1, 10, 0, tzinfo=UTC)
    clock = {"now": base}
    monkeypatch.setattr(tracking_service, "utcnow", lambda: clock["now"])
    monkeypatch.setattr("app.api.tracking.utcnow", lambda: clock["now"])

    assert client.post(f"/api/tracking/problems/{probs['Two Sum']}/timer", headers=auth(t)).status_code == 200
    clock["now"] = base + timedelta(minutes=10)
    # Starting another problem closes the first one (10 min logged)
    client.post(f"/api/tracking/problems/{probs['Coin Change']}/timer", headers=auth(t))
    assert client.get(f"/api/tracking/problems/{probs['Two Sum']}", headers=auth(t)).json()["total_time_seconds"] == 600
    assert client.get("/api/tracking/timer", headers=auth(t)).json()["problem_title"] == "Coin Change"

    clock["now"] = base + timedelta(minutes=35)
    r = client.post("/api/tracking/timer/stop", headers=auth(t), json={"outcome": "solved"}).json()
    assert r["state"]["total_time_seconds"] == 1500 and r["state"]["status"] == "solved"
    assert client.get("/api/tracking/timer", headers=auth(t)).json() is None
    assert client.post("/api/tracking/timer/stop", headers=auth(t), json={}).status_code == 404


def test_streak_from_activity(db_session):
    db = db_session()
    u = User(email="s@x.app", username="s", password_hash="x", is_verified=True, settings={"timezone": "UTC"})
    db.add(u)
    db.flush()
    today = tracking_service.local_day(u)
    for back in [0, 1, 2, 5, 6, 7, 8]:  # current run 3, best run 4
        db.add(ActivityDay(user_id=u.id, day=today - timedelta(days=back), solved_count=1, revised_count=0, minutes=0, xp_earned=0, freeze_used=False))
    db.flush()
    tracking_service.recompute_streak(db, u)
    assert (u.current_streak, u.longest_streak) == (3, 4)
    # A streak ending yesterday still counts; two days ago it's broken
    u.last_active_date = today - timedelta(days=1)
    assert tracking_service.effective_streak(u) == 3
    u.last_active_date = today - timedelta(days=2)
    assert tracking_service.effective_streak(u) == 0
    db.close()


def test_local_day_uses_timezone():
    u = User(settings={"timezone": "Asia/Kolkata"})
    # 20:00 UTC is 01:30 next day in India
    assert tracking_service.local_day(u, datetime(2026, 3, 1, 20, 0, tzinfo=UTC)) == date(2026, 3, 2)
    assert tracking_service.local_day(User(settings={"timezone": "Not/AZone"}), datetime(2026, 3, 1, 20, 0, tzinfo=UTC)) == date(2026, 3, 1)


def test_timezone_setting_validated(client, signup_and_verify):
    t, _, _ = signup_and_verify()
    assert client.patch("/api/users/me", headers=auth(t), json={"settings": {"timezone": "Asia/Kolkata"}}).status_code == 200
    assert client.patch("/api/users/me", headers=auth(t), json={"settings": {"timezone": "Mars/Base"}}).status_code == 422


def test_codeforces_sync_backfills_history(client, signup_and_verify, probs, monkeypatch):
    t, _, _ = signup_and_verify()
    monkeypatch.setattr(sync_service, "codeforces_profile_exists", lambda h: True)
    now = datetime.now(UTC)
    monkeypatch.setattr(
        sync_service,
        "codeforces_accepted",
        lambda h: [("1A", now - timedelta(days=2)), ("2B", now - timedelta(days=1)), ("999Z", now)],
    )
    r = client.put("/api/sync/accounts", headers=auth(t), json={"platform": "codeforces", "handle": "tourist"})
    assert r.status_code == 200, r.text
    res = client.post("/api/sync/run", headers=auth(t)).json()
    assert res[0]["new"] == 0  # the background task after linking already imported them
    s = client.get("/api/tracking/summary", headers=auth(t)).json()
    assert s["counts"]["solved"] == 2 and s["streak"]["longest"] >= 2
    heat = client.get("/api/tracking/heatmap", headers=auth(t)).json()
    assert sum(d["solved"] for d in heat) == 2
    assert s["due_for_revision"] <= 2  # recent solves only
    acct = client.get("/api/sync/accounts", headers=auth(t)).json()[0]
    assert acct["sync_status"] == "ok" and acct["handle"] == "tourist"


@pytest.mark.parametrize(
    "platform, raw, handle",
    [
        (Platform.leetcode, "https://leetcode.com/u/neal_wu/", "neal_wu"),
        (Platform.leetcode, "leetcode.com/neal_wu", "neal_wu"),
        (Platform.leetcode, "@neal_wu", "neal_wu"),
        (Platform.codeforces, "https://codeforces.com/profile/tourist", "tourist"),
        (Platform.codeforces, "tourist", "tourist"),
    ],
)
def test_handle_from_profile_link(platform, raw, handle):
    assert sync_service.handle_from_input(platform, raw) == handle


def test_handle_from_problem_link_rejected():
    from fastapi import HTTPException

    with pytest.raises(HTTPException):
        sync_service.handle_from_input(Platform.leetcode, "https://leetcode.com/problems/two-sum/")


def test_link_rejects_unknown_handle(client, signup_and_verify, monkeypatch):
    t, _, _ = signup_and_verify()
    monkeypatch.setattr(sync_service, "leetcode_profile_exists", lambda h: False)
    assert client.put("/api/sync/accounts", headers=auth(t), json={"platform": "leetcode", "handle": "nobody_here"}).status_code == 404
    assert client.put("/api/sync/accounts", headers=auth(t), json={"platform": "gfg", "handle": "x_y"}).status_code == 422


def test_tracking_is_per_user(client, signup_and_verify, probs):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    put(client, t1, probs["Two Sum"], status="solved")
    assert client.get(f"/api/tracking/problems/{probs['Two Sum']}", headers=auth(t2)).json()["status"] == "todo"
    assert client.get("/api/tracking/summary", headers=auth(t2)).json()["counts"]["solved"] == 0
    assert put(client, t1, str(uuid.uuid4()), status="solved").status_code == 404
