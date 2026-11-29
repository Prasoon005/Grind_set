from datetime import date, timedelta

import httpx
import pytest

from app.core.security import utcnow
from app.models import Contest, PlatformAccount, Problem, ProblemLink, ProblemTopic, Topic, UpsolveItem, User
from app.models.enums import Difficulty, Platform, ProblemDomain
from app.services import analytics_service, contest_service, email_service, platforms


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def two(signup_and_verify):
    return signup_and_verify()[0], signup_and_verify(email="x@grindset.app", username="other")[0]


@pytest.fixture
def bank(db_session):
    db = db_session()
    t = Topic(slug="graphs", name="Graphs", order_index=0)
    db.add(t)
    db.flush()
    out = {}
    for title, diff in [("Islands", Difficulty.medium), ("Clone", Difficulty.hard)]:
        p = Problem(title=title, slug=title.lower(), difficulty=diff, tags=[], meta={})
        db.add(p)
        db.flush()
        db.add(ProblemTopic(problem_id=p.id, topic_id=t.id))
        db.add(ProblemLink(problem_id=p.id, platform=Platform.leetcode, url=f"https://leetcode.com/problems/{title.lower()}/"))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


# ---------------- analytics ----------------
def test_strength_and_week_buckets():
    assert analytics_service.strength(0, 0, 0) == 0
    assert analytics_service.strength(12, 0, 12) == 100
    assert analytics_service.strength(6, 0, 6) == 50
    assert analytics_service.strength(12, 12, 12) < 60
    today = date(2026, 3, 11)  # a Wednesday
    weeks = analytics_service.week_buckets([today, today - timedelta(days=2), today - timedelta(days=7), date(2000, 1, 1)], today, 3)
    assert [w["solved"] for w in weeks] == [0, 1, 2] and weeks[-1]["week"] == date(2026, 3, 9)


def test_analytics_endpoint(client, two, bank):
    t, other = two
    client.put(f"/api/tracking/problems/{bank['Islands']}", headers=auth(t), json={"status": "solved", "add_seconds": 600})
    client.put(f"/api/tracking/problems/{bank['Clone']}", headers=auth(t), json={"status": "stuck"})
    a = client.get("/api/analytics", headers=auth(t)).json()
    graphs = next(x for x in a["topics"] if x["slug"] == "graphs")
    assert a["total_solved"] == 1 and graphs["solved"] == 1 and graphs["avg_minutes"] == 10.0
    assert a["difficulty"]["medium"] == 1 and a["platforms"] == [{"platform": "leetcode", "solved": 1}]
    assert a["weekly"][-1]["solved"] == 1 and len(a["weekly"]) == 12
    assert a["suggestions"][0]["slug"] == "graphs" and "went badly" in a["suggestions"][0]["reason"]
    assert client.get("/api/analytics", headers=auth(other)).json()["total_solved"] == 0


# ---------------- contests ----------------
@pytest.fixture
def calendar(monkeypatch):
    soon, ago = utcnow() + timedelta(days=2), utcnow() - timedelta(days=2)
    rows = [
        {"external_id": "100", "name": "Next Round", "start": soon, "duration": 7200, "url": "https://codeforces.com/contests/100"},
        {"external_id": "99", "name": "Last <Round>", "start": ago, "duration": 7200, "url": "https://codeforces.com/contest/99"},
    ]

    def down():
        raise httpx.ConnectError("down")

    monkeypatch.setattr(contest_service, "FETCHERS", {Platform.codeforces: lambda: rows, Platform.leetcode: down})
    monkeypatch.setattr(contest_service, "_last_refresh", 0.0)
    return rows


def contest_ids(client, t):
    cal = client.get("/api/contests", headers=auth(t)).json()
    return cal, cal["upcoming"][0]["id"], cal["past"][0]["id"]


def test_calendar_and_reminders(client, two, calendar, db_session, monkeypatch):
    t, other = two
    cal, nxt, past = contest_ids(client, t)
    assert cal["unavailable"] == ["leetcode"] and cal["upcoming"][0]["name"] == "Next Round" and not cal["upcoming"][0]["running"]
    assert client.put(f"/api/contests/{past}/reminder", headers=auth(t), json={}).status_code == 400
    assert client.put(f"/api/contests/{nxt}/reminder", headers=auth(t), json={"minutes_before": 1440}).status_code == 200
    assert client.get("/api/contests", headers=auth(t)).json()["upcoming"][0]["remind_minutes"] == 1440
    assert client.get("/api/contests", headers=auth(other)).json()["upcoming"][0]["remind_minutes"] is None

    sent = []
    monkeypatch.setattr(email_service, "send_email", lambda to, subject, html, text: sent.append((to, subject)))
    db = db_session()
    assert contest_service.send_due_reminders(db) == 0  # more than a day away
    monkeypatch.setattr(contest_service, "utcnow", lambda: utcnow() + timedelta(days=1, hours=12))
    assert contest_service.send_due_reminders(db) == 1 and contest_service.send_due_reminders(db) == 0
    assert sent == [("dev@grindset.app", "Contest reminder: Next Round")]
    db.close()


def test_upsolve_from_codeforces_and_by_hand(client, two, calendar, bank, db_session, monkeypatch):
    t, other = two
    _, _, past = contest_ids(client, t)
    url = f"/api/contests/{past}/upsolve"
    assert "handle" in client.post(url, headers=auth(t)).json()["detail"]
    db = db_session()
    me = db.query(User).filter(User.username == "dev").one()
    db.add(PlatformAccount(user_id=me.id, platform=Platform.codeforces, handle="tourist"))
    db.commit()
    metas = [
        platforms.ProblemMeta(title=f"Q{i}", platform=Platform.codeforces, url=f"https://codeforces.com/problemset/problem/99/{i}", external_id=f"99{i}")
        for i in "ABC"
    ]
    monkeypatch.setattr(platforms, "fetch_codeforces_contest_problems", lambda cid: metas)
    monkeypatch.setattr(platforms, "fetch_codeforces_accepted", lambda cid, handle: {"99A"})
    assert client.post(url, headers=auth(t)).json() == {"added": 2, "solved_in_contest": 1, "total": 3}
    assert client.post(url, headers=auth(t)).json()["added"] == 0
    items = client.get("/api/upsolve", headers=auth(t)).json()
    assert sorted(i["title"] for i in items) == ["QB", "QC"]
    assert items[0]["contest"] == "Last <Round>" and client.get("/api/upsolve", headers=auth(other)).json() == []

    assert client.put(f"/api/upsolve/{items[0]['id']}", headers=auth(other), json={"done": True}).status_code == 404
    client.put(f"/api/upsolve/{items[0]['id']}", headers=auth(t), json={"done": True})
    client.post("/api/upsolve", headers=auth(t), json={"problem_id": bank["Islands"]})
    client.put(f"/api/tracking/problems/{bank['Islands']}", headers=auth(t), json={"status": "solved"})
    done = {i["title"]: i["done"] for i in client.get("/api/upsolve", headers=auth(t)).json()}
    assert done["Islands"] is True and sum(done.values()) == 2  # solving ticks it automatically
    db.close()


def test_codechef_and_codeforces_parsing(monkeypatch):
    class R:
        def __init__(self, data):
            self.data = data

        def raise_for_status(self):
            pass

        def json(self):
            return self.data

    monkeypatch.setattr(httpx, "get", lambda url, **k: R({"future_contests": [
        {"contest_code": "START1", "contest_name": "Starters 1", "contest_start_date_iso": "2026-12-02T20:00:00+05:30", "contest_duration": "120"}]}))
    c = platforms.fetch_codechef_contests()[0]
    assert c["duration"] == 7200 and c["start"].hour == 14 and c["start"].minute == 30  # converted to UTC
    monkeypatch.setattr(httpx, "get", lambda url, **k: R({"status": "OK", "result": [
        {"id": 5, "name": "Round", "phase": "BEFORE", "durationSeconds": 60, "startTimeSeconds": int(utcnow().timestamp()) + 100},
        {"id": 1, "name": "Ancient", "phase": "FINISHED", "durationSeconds": 60, "startTimeSeconds": 0}]}))
    assert [x["external_id"] for x in platforms.fetch_codeforces_contests()] == ["5"]


# ---------------- videos ----------------
def test_videos_are_private_and_validated(client, two, bank):
    t, other = two
    body = {"problem_id": bank["Islands"], "url": "https://youtu.be/abc", "title": "BFS walkthrough",
            "timestamps": [{"t": 90, "label": "idea"}, {"t": 10, "label": "intro"}]}
    v = client.post("/api/videos", headers=auth(t), json=body).json()
    assert [x["label"] for x in v["timestamps"]] == ["intro", "idea"]
    assert client.post("/api/videos", headers=auth(t), json=body | {"url": "javascript:alert(1)"}).status_code == 422
    assert client.post("/api/videos", headers=auth(t), json=body | {"topic_slug": "graphs"}).status_code == 422
    assert client.post("/api/videos", headers=auth(t), json={"topic_slug": "graphs", "url": "https://x.y", "title": "t"}).status_code == 201
    assert len(client.get(f"/api/videos?problem_id={bank['Islands']}", headers=auth(t)).json()) == 1
    assert client.get(f"/api/videos?problem_id={bank['Islands']}", headers=auth(other)).json() == []
    assert client.delete(f"/api/videos/{v['id']}", headers=auth(other)).status_code == 404


# ---------------- SQL + GATE ----------------
def test_sql_problems_are_separate_from_dsa(client, two, bank, db_session):
    t, _ = two
    db = db_session()
    db.add(Problem(title="Duplicate Emails", slug="duplicate-emails", tags=["database"], meta={}))
    db.commit()
    from app.seed import mark_sql_problems

    mark_sql_problems(db)
    assert db.query(Problem).filter(Problem.domain == ProblemDomain.sql).count() == 1
    db.close()
    assert "Duplicate Emails" not in [p["title"] for p in client.get("/api/problems", headers=auth(t)).json()["items"]]
    assert [p["title"] for p in client.get("/api/problems?domain=sql", headers=auth(t)).json()["items"]] == ["Duplicate Emails"]


def test_gate_log(client, two):
    t, other = two
    body = {"year": 2025, "paper": "cs1", "number": 12, "topic": "Graphs", "marks": 2, "note": "BFS order"}
    q = client.post("/api/gate", headers=auth(t), json=body).json()
    assert q["paper"] == "CS1" and q["status"] == "todo" and q["note"] == "BFS order"
    assert client.post("/api/gate", headers=auth(t), json=body).status_code == 409
    assert client.post("/api/gate", headers=auth(t), json=body | {"topic": "Biology"}).status_code == 422
    client.put(f"/api/tracking/problems/{q['id']}", headers=auth(t), json={"status": "solved"})
    assert client.get("/api/gate", headers=auth(t)).json()[0]["status"] == "solved"
    assert client.get("/api/gate", headers=auth(other)).json() == []
    assert client.delete(f"/api/gate/{q['id']}", headers=auth(other)).status_code == 404
    assert client.get("/api/problems", headers=auth(t)).json()["total"] == 0  # not mixed into the DSA bank
    assert client.delete(f"/api/gate/{q['id']}", headers=auth(t)).status_code == 200
