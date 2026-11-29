import uuid
from datetime import date, timedelta

import pytest

from app.models import ActivityDay, Duel, Feedback, Problem, ProblemTopic, Topic, User, UserProblem, XpEvent
from app.models.enums import Difficulty
from app.services import game_service as game
from app.services import tracking_service


def auth(t):
    return {"Authorization": f"Bearer {t}"}


# ---------------- XP (pure) ----------------
def test_solve_xp_bonuses():
    assert game.solve_xp(Difficulty.easy, hints_used=0, solution_seen=False) == {"solve": 10, "no_hint_bonus": 5}
    assert game.solve_xp(Difficulty.medium, hints_used=1, solution_seen=False) == {"solve": 20}
    assert game.solve_xp(Difficulty.hard, hints_used=0, solution_seen=False) == {"solve": 20, "hard_bonus": 20, "no_hint_bonus": 10}
    assert game.solve_xp(None, hints_used=0, solution_seen=True) == {"solve": 15}


def test_levels():
    assert [game.xp_needed(n) for n in (1, 2, 3, 4)] == [0, 100, 300, 600]
    assert [game.level_for(x) for x in (0, 99, 100, 299, 300, 1000)] == [1, 1, 2, 2, 3, 5]


def test_streak_bonuses_and_freeze_bridges_without_counting():
    start = date(2026, 1, 1)
    days = [start + timedelta(days=i) for i in range(7)]
    got = game.streak_bonuses(days, set())
    assert sum(a for _, r, a in got if r == "streak") == 6 * 5
    assert [d for d, r, _ in got if r == "streak_week"] == [days[6]]
    gap = [start, start + timedelta(days=2)]
    assert game.streak_bonuses(gap, set()) == []
    assert game.streak_bonuses(gap, {start + timedelta(days=1)}) == [(gap[1], "streak", 5)]


# ---------------- fixtures ----------------
@pytest.fixture
def bank(db_session):
    db = db_session()
    t = Topic(slug="arrays", name="Arrays", order_index=0)
    db.add(t)
    db.flush()
    out = {}
    for title, diff, freq in [("Easy", Difficulty.easy, 5), ("Medium", Difficulty.medium, 5), ("Boss", Difficulty.hard, 9), ("Medium2", Difficulty.medium, 1)]:
        p = Problem(title=title, slug=title.lower(), difficulty=diff, tags=[], meta={}, frequency=freq)
        db.add(p)
        db.flush()
        db.add(ProblemTopic(problem_id=p.id, topic_id=t.id))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


@pytest.fixture
def pair(client, signup_and_verify):
    a = signup_and_verify()[0]
    b = signup_and_verify(email="x@grindset.app", username="buddy")[0]
    return a, b


def befriend(client, a, b):
    assert client.post("/api/friends", headers=auth(a), json={"username": "buddy"}).status_code == 200
    req = client.get("/api/friends", headers=auth(b)).json()["incoming"][0]
    assert client.post(f"/api/friends/{req['request_id']}/accept", headers=auth(b)).status_code == 200
    return client.get("/api/friends", headers=auth(a)).json()["friends"][0]["user"]["id"]


def solve(client, t, pid, status="solved"):
    assert client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json={"status": status}).status_code == 200


def profile(client, t):
    r = client.get("/api/game/profile", headers=auth(t))
    assert r.status_code == 200, r.text
    return r.json()


# ---------------- XP, badges, boss, freeze ----------------
def test_profile_xp_boss_badge_and_undo(client, pair, bank, db_session):
    a, _ = pair
    assert profile(client, a)["xp"] == 0
    solve(client, a, bank["Easy"])
    p = profile(client, a)
    assert p["xp"] == 15 and p["week_xp"] == 15
    assert profile(client, a)["xp"] == 15  # idempotent

    boss = next(b for b in p["badges"] if b["slug"] == "topic-arrays")
    assert boss["boss_title"] == "Boss" and boss["earned_at"] is None
    solve(client, a, bank["Boss"])
    p = profile(client, a)
    assert p["new_badges"] == ["Arrays Master"] and p["xp"] == 15 + 50 + 100 and p["level"] == 2
    assert profile(client, a)["new_badges"] == []

    solve(client, a, bank["Boss"], "todo")  # same-day undo takes XP and badge back
    p = profile(client, a)
    assert p["xp"] == 15 and next(b for b in p["badges"] if b["slug"] == "topic-arrays")["earned_at"] is None
    db = db_session()
    assert db.query(XpEvent).count() == 2
    db.close()


def test_boss_needs_no_solution_peek(client, pair, bank):
    a, _ = pair
    client.put(f"/api/tracking/problems/{bank['Boss']}", headers=auth(a), json={"status": "solved", "confidence": 2})
    p = profile(client, a)
    assert p["new_badges"] == [] and p["xp"] == 40  # no no-hint bonus either


def test_freeze_saves_streak(client, signup_and_verify, db_session):
    t, email, _ = signup_and_verify()
    db = db_session()
    user = db.query(User).filter(User.email == email).one()
    today = tracking_service.local_day(user)
    for back in (3, 2):
        db.add(ActivityDay(user_id=user.id, day=today - timedelta(days=back), solved_count=1, revised_count=0, minutes=0, xp_earned=0))
    db.commit()
    assert profile(client, t)["streak"] == 0  # yesterday missed, no freeze
    db.query(User).filter(User.id == user.id).update({"streak_freezes": 1})
    db.commit()
    p = profile(client, t)
    assert p["streak"] == 2 and p["freezes"] == 0
    assert profile(client, t)["freezes"] == 0
    db.close()


# ---------------- friends, privacy, chat, share ----------------
def test_friends_chat_share_and_privacy(client, pair, signup_and_verify, bank):
    a, b = pair
    stranger = signup_and_verify(email="s@grindset.app", username="stranger")[0]
    assert client.post("/api/friends", headers=auth(a), json={"username": "dev"}).status_code == 400
    assert client.post("/api/friends", headers=auth(a), json={"username": "nobody"}).status_code == 404
    buddy = befriend(client, a, b)
    entry = client.get("/api/friends", headers=auth(a)).json()["friends"][0]["user"]
    assert set(entry) == {"id", "username", "display_name", "level", "xp", "streak"}  # never the email
    me = client.get("/api/friends", headers=auth(b)).json()["friends"][0]["user"]["id"]

    assert client.post(f"/api/chat/{buddy}", headers=auth(stranger), json={"body": "hi"}).status_code == 404
    assert client.get(f"/api/chat/{buddy}", headers=auth(stranger)).status_code == 404
    assert client.post(f"/api/chat/{buddy}", headers=auth(a), json={"body": "   "}).status_code == 422
    assert client.post(f"/api/chat/{buddy}", headers=auth(a), json={"body": "hello"}).status_code == 201
    assert client.get("/api/social/inbox", headers=auth(b)).json()["messages"] == 1
    assert [m["body"] for m in client.get(f"/api/chat/{me}", headers=auth(b)).json()] == ["hello"]
    assert client.get("/api/social/inbox", headers=auth(b)).json()["messages"] == 0

    share = {"friend_id": buddy, "problem_id": bank["Easy"], "message": "try this"}
    assert client.post("/api/shares", headers=auth(a), json=share).status_code == 201
    assert client.post("/api/shares", headers=auth(stranger), json=share).status_code == 404
    got = client.get("/api/shares", headers=auth(b)).json()
    assert got[0]["title"] == "Easy" and got[0]["unread"] and got[0]["from_user"]["username"] == "dev"

    # Unfriending closes the chat
    req = client.get("/api/friends", headers=auth(a)).json()["friends"][0]["request_id"]
    client.delete(f"/api/friends/{req}", headers=auth(b))
    assert client.get(f"/api/chat/{buddy}", headers=auth(a)).status_code == 404


def test_custom_problems_cannot_be_shared(client, pair, db_session):
    a, b = pair
    buddy = befriend(client, a, b)
    db = db_session()
    me = db.query(User).filter(User.username == "dev").one()
    p = Problem(title="Secret", slug="secret", tags=[], meta={}, is_custom=True, created_by_id=me.id)
    db.add(p)
    db.commit()
    pid = str(p.id)
    db.close()
    assert client.post("/api/shares", headers=auth(a), json={"friend_id": buddy, "problem_id": pid}).status_code == 400


def test_leagues(client, pair, signup_and_verify, bank):
    a, b = pair
    stranger = signup_and_verify(email="s@grindset.app", username="stranger")[0]
    lg = client.post("/api/leagues", headers=auth(a), json={"name": "Hostel"}).json()
    assert lg["owner"] and len(lg["rows"]) == 1
    assert client.get(f"/api/leagues/{lg['id']}", headers=auth(stranger)).status_code == 404
    assert client.post("/api/leagues/join", headers=auth(b), json={"code": "WRONGCODE"}).status_code == 404
    client.post("/api/leagues/join", headers=auth(b), json={"code": lg["invite_code"].lower()})
    solve(client, b, bank["Medium"])
    board = client.get(f"/api/leagues/{lg['id']}", headers=auth(a)).json()
    assert [(r["user"]["username"], r["week_xp"], r["rank"]) for r in board["rows"]] == [("buddy", 25, 1), ("dev", 0, 2)]
    client.delete(f"/api/leagues/{lg['id']}", headers=auth(a))  # owner leaves -> ownership moves
    assert client.get(f"/api/leagues/{lg['id']}", headers=auth(b)).json()["owner"] is True
    client.delete(f"/api/leagues/{lg['id']}", headers=auth(b))
    assert client.get("/api/leagues", headers=auth(b)).json() == []


# ---------------- duels ----------------
def test_duel_flow(client, pair, signup_and_verify, bank, db_session):
    a, b = pair
    stranger = signup_and_verify(email="s@grindset.app", username="stranger")[0]
    buddy = befriend(client, a, b)
    solve(client, a, bank["Medium"])  # already solved by one side: not eligible
    d = client.post("/api/duels", headers=auth(a), json={"friend_id": buddy, "difficulty": "medium"}).json()
    assert d["status"] == "pending" and d["problem"] is None  # hidden until it starts
    assert client.post("/api/duels", headers=auth(a), json={"friend_id": buddy}).status_code == 409
    url = f"/api/duels/{d['id']}"
    assert client.post(f"{url}/accept", headers=auth(a)).status_code == 403
    assert client.post(f"{url}/accept", headers=auth(stranger)).status_code == 404
    assert client.post(f"{url}/solved", headers=auth(a)).status_code == 409
    live = client.post(f"{url}/accept", headers=auth(b)).json()
    assert live["status"] == "active" and live["problem"]["title"] == "Medium2" and 3500 < live["seconds_left"] <= 3600

    won = client.post(f"{url}/solved", headers=auth(b)).json()
    assert won["status"] == "finished" and won["won"] is True
    assert client.post(f"{url}/solved", headers=auth(a)).status_code == 409
    assert client.get("/api/duels", headers=auth(a)).json()[0]["won"] is False
    assert any(e["reason"] == "duel" and e["amount"] == 30 for e in profile(client, b)["recent"])
    db = db_session()
    assert db.query(Duel).one().winner_id is not None
    assert db.query(UserProblem).filter(UserProblem.problem_id == uuid.UUID(bank["Medium2"])).count() == 1
    db.close()


def test_feedback(client, pair, db_session):
    a, _ = pair
    assert client.post("/api/feedback", headers=auth(a), json={"category": "bug", "message": "it broke", "page": "/editor"}).status_code == 201
    assert client.post("/api/feedback", headers=auth(a), json={"category": "spam", "message": "x"}).status_code == 422
    assert client.post("/api/feedback", json={"category": "bug", "message": "no auth"}).status_code == 401
    db = db_session()
    assert db.query(Feedback).one().page == "/editor"
    db.close()


# ---------------- realtime ----------------
def test_websocket_auth_and_nudge(client, pair, db_session, monkeypatch):
    a, b = pair
    buddy = befriend(client, a, b)
    monkeypatch.setattr("app.api.social.SessionLocal", db_session)
    with client.websocket_connect("/api/ws") as ws:
        ws.send_text("not-a-token")
        assert ws.receive()["code"] == 4401
    with client.websocket_connect("/api/ws") as ws:
        ws.send_text(b)
        assert ws.receive_json() == {"type": "ready"}
        client.post(f"/api/chat/{buddy}", headers=auth(a), json={"body": "ping"})
        assert ws.receive_json() == {"type": "chat"}


def test_each_topic_gets_a_different_boss(db_session):
    db = db_session()
    topics = [Topic(slug=s, name=s, order_index=i) for i, s in enumerate(["arrays", "two-pointers", "strings"])]
    db.add_all(topics)
    db.flush()
    for title, freq, in_topics in [("Famous", 9, topics), ("Other", 1, topics[:2])]:
        prob = Problem(title=title, slug=title.lower(), difficulty=Difficulty.hard, tags=[], meta={}, frequency=freq)
        db.add(prob)
        db.flush()
        db.add_all([ProblemTopic(problem_id=prob.id, topic_id=t.id) for t in in_topics])
    db.commit()
    game.ensure_badges(db)
    game.ensure_badges(db)  # idempotent
    bosses = [b.boss_problem_id for b in db.query(game.Badge).filter(game.Badge.boss_problem_id.is_not(None))]
    assert len(bosses) == len(set(bosses)) == 2  # the third topic has no unused hard problem, so no badge
    db.close()
