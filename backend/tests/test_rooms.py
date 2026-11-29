import pytest

from app.core import realtime
from app.models import Problem
from app.services import room_service


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(autouse=True)
def clean_rooms():
    room_service.reset()
    yield
    room_service.reset()


@pytest.fixture
def three(client, signup_and_verify):
    a = signup_and_verify()[0]
    b = signup_and_verify(email="x@grindset.app", username="buddy")[0]
    c = signup_and_verify(email="s@grindset.app", username="stranger")[0]
    client.post("/api/friends", headers=auth(a), json={"username": "buddy"})
    req = client.get("/api/friends", headers=auth(b)).json()["incoming"][0]
    client.post(f"/api/friends/{req['request_id']}/accept", headers=auth(b))
    buddy_id = client.get("/api/friends", headers=auth(a)).json()["friends"][0]["user"]["id"]
    return a, b, c, buddy_id


def make_room(client, a, invite, **extra):
    r = client.post("/api/rooms", headers=auth(a), json={"name": "Night grind", "invite": invite, **extra})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_only_invited_friends_can_enter(client, three):
    a, b, c, buddy = three
    rid = make_room(client, a, [buddy])
    assert client.get(f"/api/rooms/{rid}", headers=auth(c)).status_code == 404
    assert client.post(f"/api/rooms/{rid}/join", headers=auth(c)).status_code == 404
    assert client.get("/api/rooms", headers=auth(c)).json() == []
    assert client.get("/api/rooms", headers=auth(b)).json()[0]["joined"] is False
    assert any(n["kind"] == "room" for n in client.get("/api/notifications", headers=auth(b)).json())
    assert client.post(f"/api/rooms/{rid}/messages", headers=auth(b), json={"body": "hi"}).status_code == 409  # join first
    view = client.post(f"/api/rooms/{rid}/join", headers=auth(b)).json()
    assert len(view["members"]) == 2 and view["invited"] == []  # guests don't see the invite list
    # Unfriending removes access
    req = client.get("/api/friends", headers=auth(a)).json()["friends"][0]["request_id"]
    client.delete(f"/api/friends/{req}", headers=auth(a))
    assert client.get(f"/api/rooms/{rid}", headers=auth(b)).status_code == 404
    assert client.post("/api/rooms", headers=auth(c), json={"name": "x", "invite": [buddy]}).status_code == 404


def test_chat_status_timer_and_sealed_approaches(client, three):
    a, b, _, buddy = three
    rid = make_room(client, a, [buddy])
    client.post(f"/api/rooms/{rid}/join", headers=auth(b))
    url = f"/api/rooms/{rid}"
    client.post(f"{url}/messages", headers=auth(a), json={"body": "two pointers?"})
    client.put(f"{url}/status", headers=auth(b), json={"status": "stuck"})
    t = client.put(f"{url}/timer", headers=auth(b), json={"minutes": 25}).json()
    assert 1490 < t["seconds_left"] <= 1500 and t["timer_label"] == "focus"
    assert any("stuck" in m["body"] for m in t["messages"]) and any(m["body"] == "two pointers?" for m in t["messages"])

    first = client.post(f"{url}/approach", headers=auth(a), json={"body": "sort then scan"}).json()
    assert not first["revealed"]
    theirs = {m["username"]: m for m in client.get(url, headers=auth(b)).json()["members"]}
    assert theirs["dev"]["sealed"] and theirs["dev"]["approach"] is None  # sealed from others
    done = client.post(f"{url}/approach", headers=auth(b), json={"body": "hash map"}).json()
    assert done["revealed"] and {m["approach"] for m in done["members"]} == {"sort then scan", "hash map"}
    assert client.post(f"{url}/reveal", headers=auth(b), json={"new_round": True}).status_code == 403
    again = client.post(f"{url}/reveal", headers=auth(a), json={"new_round": True}).json()
    assert again["round"] == 2 and not again["revealed"] and all(m["approach"] is None for m in again["members"])


def test_host_leaving_closes_room_and_private_problems_are_refused(client, three, db_session):
    a, b, _, buddy = three
    db = db_session()
    p = Problem(title="Secret", slug="secret", tags=[], meta={}, is_custom=True)
    db.add(p)
    db.commit()
    pid = str(p.id)
    db.close()
    assert client.post("/api/rooms", headers=auth(a), json={"name": "x", "problem_id": pid}).status_code == 404
    rid = make_room(client, a, [buddy])
    client.post(f"/api/rooms/{rid}/join", headers=auth(b))
    client.post(f"/api/rooms/{rid}/leave", headers=auth(a))
    assert client.get(f"/api/rooms/{rid}", headers=auth(b)).status_code == 404


def test_presence_respects_privacy(client, three, monkeypatch):
    a, b, _, _ = three
    monkeypatch.setattr(realtime, "is_online", lambda uid: True)
    monkeypatch.setattr(realtime, "activity_of", lambda uid: "in the editor")
    seen = client.get("/api/friends", headers=auth(a)).json()["friends"][0]
    assert seen["online"] and seen["activity"] == "in the editor"
    client.patch("/api/users/me", headers=auth(b), json={"settings": {"show_activity": False}})
    seen = client.get("/api/friends", headers=auth(a)).json()["friends"][0]
    assert seen["online"] and seen["activity"] is None
    client.patch("/api/users/me", headers=auth(b), json={"settings": {"invisible": True}})
    seen = client.get("/api/friends", headers=auth(a)).json()["friends"][0]
    assert not seen["online"] and seen["activity"] is None


def test_notifications(client, three):
    a, b, _, buddy = three
    assert client.get("/api/notifications", headers=auth(b)).json() == []
    client.post(f"/api/chat/{buddy}", headers=auth(a), json={"body": "yo"})
    n = client.get("/api/notifications", headers=auth(b)).json()
    assert n[0]["kind"] == "message" and "1 message" in n[0]["title"]
    assert client.get("/api/notifications").status_code == 401


def test_code_is_only_visible_while_shared_and_only_inside_the_room(client, three):
    a, b, c, buddy = three
    rid = make_room(client, a, [buddy])
    client.post(f"/api/rooms/{rid}/join", headers=auth(b))
    url = f"/api/rooms/{rid}"
    ids = {m["username"]: m["user_id"] for m in client.get(url, headers=auth(a)).json()["members"]}
    code = {"code": "int main() {}", "language": "cpp", "line": 1}

    assert client.put(f"{url}/code", headers=auth(a), json=code).status_code == 409  # sharing is off
    assert client.get(f"{url}/code/{ids['dev']}", headers=auth(b)).status_code == 404

    # The stuck friend asks; the other sees the request and decides
    asked = client.post(f"{url}/ask", headers=auth(b), json={"user_id": ids["dev"]}).json()
    assert next(m for m in asked["members"] if m["username"] == "dev")["asked"]
    mine = client.get(url, headers=auth(a)).json()
    assert [r["name"] for r in mine["requests"]] == ["buddy"]
    assert client.post(f"{url}/decline", headers=auth(a), json={"user_id": ids["buddy"]}).json()["requests"] == []
    assert client.get(f"{url}/code/{ids['dev']}", headers=auth(b)).status_code == 404

    client.put(f"{url}/share", headers=auth(a), json={"on": True})
    client.put(f"{url}/code", headers=auth(a), json=code)
    seen = client.get(f"{url}/code/{ids['dev']}", headers=auth(b)).json()
    assert seen["code"] == "int main() {}" and seen["version"] == 1
    assert client.get(f"{url}/code/{ids['dev']}", headers=auth(c)).status_code == 404  # not in the room
    assert client.put(f"{url}/code", headers=auth(a), json=code | {"code": "x" * 20_001}).status_code == 422

    client.put(f"{url}/share", headers=auth(a), json={"on": False})
    assert client.get(f"{url}/code/{ids['dev']}", headers=auth(b)).status_code == 404
    assert room_service._rooms[rid].members[__import__("uuid").UUID(ids["dev"])].code == ""
