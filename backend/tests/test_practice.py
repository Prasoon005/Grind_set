import uuid
from datetime import timedelta

import pytest

from app.core.security import utcnow
from app.models import CodeSubmission, MockContest, Problem, ProblemTopic, Topic, UserProblem
from app.models.enums import Difficulty
from app.services import ai_practice, ai_service, judge_service


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def bank(db_session):
    db = db_session()
    topic = Topic(slug="binary-search", name="Binary Search", order_index=0)
    db.add(topic)
    db.flush()
    out = {}
    for title, diff in [("Easy One", Difficulty.easy), ("Middle One", Difficulty.medium), ("Hard One", Difficulty.hard)]:
        p = Problem(title=title, slug=title.lower().replace(" ", "-"), difficulty=diff, tags=[], meta={})
        db.add(p)
        db.flush()
        db.add(ProblemTopic(problem_id=p.id, topic_id=topic.id))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


def two_users(signup_and_verify):
    return signup_and_verify()[0], signup_and_verify(email="x@grindset.app", username="other")[0]


# ---------------- pure logic ----------------
@pytest.mark.parametrize(
    "text,n",
    [("1 <= n <= 10^5", 100_000), ("1 ≤ n ≤ 2·10^5, 1 ≤ a_i ≤ 10^9", 200_000), ("1 <= nums.length <= 100,000\n-10^9 <= x <= 10^9", 100_000),
     ("n <= 1e6", 1_000_000), (r"$1 \le n \le 20$", 20), ("no limits here", None)],
)
def test_largest_n(text, n):
    assert ai_practice.largest_n(text) == n


def test_complexity_estimate_and_verdict():
    nested = "for (int i=0;i<n;i++) {\n  for (int j=i;j<n;j++) {\n    ans++;\n  }\n}"
    single = "for (int i=0;i<n;i++) {\n  ans += a[i];\n}\nfor (int j=0;j<n;j++) {\n  ans++;\n}"
    assert ai_practice.estimate_complexity(nested, "cpp") == "O(n^2)"
    assert ai_practice.estimate_complexity(single, "cpp") == "O(n)"
    assert ai_practice.estimate_complexity("for i in range(n):\n    for j in range(n):\n        x += 1\n", "python") == "O(n^2)"
    assert ai_practice.estimate_complexity("sort(a.begin(), a.end());\nfor (int i=0;i<n;i++) x++;", "cpp") == "O(n log n)"
    assert ai_practice.estimate_complexity("while (lo <= hi) {\n  int mid = (lo+hi)/2;\n}", "cpp") == "O(log n)"
    assert ai_practice.target_for(100_000) == "O(n log n)" and ai_practice.target_for(3000) == "O(n^2)"
    assert ai_practice.will_tle("O(n^2)", 100_000) and not ai_practice.will_tle("O(n^2)", 3000)


def test_code_is_stripped_from_ai_text():
    assert "int x" not in ai_practice.strip_code("Do this:\n```cpp\nint x;\n```\nok")


# ---------------- mock contest ----------------
def test_contest_flow(client, signup_and_verify, bank, db_session):
    t, other = two_users(signup_and_verify)
    r = client.post("/api/practice/contests", headers=auth(t), json={"duration_minutes": 45, "count": 3, "topic": "binary-search"})
    assert r.status_code == 201, r.text
    c = r.json()
    assert [p["problem"]["title"] for p in c["problems"]] == ["Easy One", "Middle One", "Hard One"]
    assert 2600 < c["seconds_left"] <= 2700
    assert client.post("/api/practice/contests", headers=auth(t), json={}).status_code == 409
    assert client.get(f"/api/practice/contests/{c['id']}", headers=auth(other)).status_code == 404

    url = f"/api/practice/contests/{c['id']}"
    assert client.put(f"{url}/problems/{bank['Easy One']}", headers=auth(t), json={"solved": True}).json()["problems"][0]["solved"]
    # A solve recorded elsewhere (editor drawer, platform sync) is picked up too
    client.put(f"/api/tracking/problems/{bank['Middle One']}", headers=auth(t), json={"status": "solved"})
    assert [p["solved"] for p in client.get(url, headers=auth(t)).json()["problems"]] == [True, True, False]

    done = client.post(f"{url}/finish", headers=auth(t)).json()
    assert done["status"] == "finished" and done["report"]["solved"] == 2 and done["report"]["total"] == 3
    assert client.get("/api/practice/contests/active", headers=auth(t)).json() is None
    assert client.get("/api/practice/contests", headers=auth(t)).json()[0]["solved"] == 2
    assert client.put(f"{url}/problems/{bank['Hard One']}", headers=auth(t), json={"solved": True}).status_code == 409
    # Solved problems aren't picked again
    again = client.post("/api/practice/contests", headers=auth(t), json={"count": 2})
    assert again.status_code == 400


def test_contest_ends_when_time_is_up(client, signup_and_verify, bank, db_session):
    t, _ = two_users(signup_and_verify)
    c = client.post("/api/practice/contests", headers=auth(t), json={"duration_minutes": 45, "count": 2}).json()
    db = db_session()
    row = db.get(MockContest, uuid.UUID(c["id"]))
    row.started_at = utcnow() - timedelta(minutes=50)
    db.commit()
    db.close()
    late = c["problems"][0]["problem"]["id"]
    client.put(f"/api/tracking/problems/{late}", headers=auth(t), json={"status": "solved"})  # after the deadline
    assert client.get("/api/practice/contests/active", headers=auth(t)).json() is None
    done = client.get(f"/api/practice/contests/{c['id']}", headers=auth(t)).json()
    assert done["status"] == "finished" and done["report"]["solved"] == 0 and done["report"]["seconds_used"] == 45 * 60


# ---------------- hints / explain / interviewer ----------------
def test_hints_unlock_in_order_and_feed_revision(client, signup_and_verify, bank, db_session):
    t, other = two_users(signup_and_verify)
    url = f"/api/practice/hints/{bank['Easy One']}"
    assert client.post(url, headers=auth(t), json={"level": 2}).status_code == 400
    one = client.post(url, headers=auth(t), json={"level": 1}).json()
    assert len(one) == 1 and "Binary Search" not in one[0]["content"]  # level 1 doesn't name the pattern
    two = client.post(url, headers=auth(t), json={"level": 2}).json()
    assert "Binary Search" in two[1]["content"] and two[0] == one[0]
    assert len(client.post(url, headers=auth(t), json={"level": 1}).json()) == 2  # not regenerated
    assert client.get(url, headers=auth(other)).json() == []
    db = db_session()
    assert db.query(UserProblem).one().hints_used == 2
    db.close()


def test_explain_offline_is_honest(client, signup_and_verify, bank):
    t, _ = two_users(signup_and_verify)
    r = client.post("/api/practice/explain", headers=auth(t), json={"problem_id": bank["Easy One"], "approach": "I will loop over the array once"}).json()
    assert r["verdict"] == "unsure" and r["engine"] == "local" and r["missing"]


def test_interview_flow(client, signup_and_verify, bank):
    t, other = two_users(signup_and_verify)
    s = client.post("/api/practice/interviews", headers=auth(t), json={"problem_id": bank["Easy One"]}).json()
    assert s["transcript"][0]["role"] == "interviewer" and "Easy One" in s["transcript"][0]["text"]
    assert s["language"] == "english" and "Aaj" not in s["transcript"][0]["text"]
    hi = client.post("/api/practice/interviews", headers=auth(t), json={"problem_id": bank["Easy One"], "language": "hinglish"}).json()
    assert hi["language"] == "hinglish" and "Aaj" in hi["transcript"][0]["text"]
    url = f"/api/practice/interviews/{s['id']}"
    assert client.post(f"{url}/message", headers=auth(other), json={"text": "hi"}).status_code == 404
    s = client.post(f"{url}/message", headers=auth(t), json={"text": "Binary search lagaunga, edge case empty array"}).json()
    assert len(s["transcript"]) == 3 and "complexity" in s["transcript"][-1]["text"]
    s = client.post(f"{url}/message", headers=auth(t), json={"text": "O(log n) time", "code": "int f(){return 0;}"}).json()
    assert s["transcript"][-2]["code"]
    done = client.post(f"{url}/finish", headers=auth(t)).json()
    card = done["scorecard"]
    assert done["status"] == "finished" and all(1 <= card[k] <= 5 for k in ai_practice.SCORE_KEYS) and card["engine"] == "local"
    assert client.post(f"{url}/message", headers=auth(t), json={"text": "more"}).status_code == 409
    assert card["verdict"] in [r["verdict"] for r in client.get("/api/practice/interviews", headers=auth(t)).json()]


def test_interview_reply_from_ai_never_contains_code(client, signup_and_verify, bank, monkeypatch):
    t, _ = two_users(signup_and_verify)
    s = client.post("/api/practice/interviews", headers=auth(t), json={"problem_id": bank["Easy One"]}).json()
    monkeypatch.setattr(ai_service, "enabled", lambda: True)
    monkeypatch.setattr(ai_service, "_gemini_json", lambda *a, **k: {"reply": "Try ```python\nsecret = 1\n``` ok?"})
    r = client.post(f"/api/practice/interviews/{s['id']}/message", headers=auth(t), json={"text": "help"}).json()
    assert "secret" not in r["transcript"][-1]["text"]


# ---------------- TLE + stress ----------------
def test_tle_endpoint(client, signup_and_verify):
    t, _ = two_users(signup_and_verify)
    code = "for i in range(n):\n    for j in range(n):\n        pass\n"
    r = client.post("/api/practice/tle", headers=auth(t), json={"constraints": "1 <= n <= 10^5", "code": code, "language": "python"}).json()
    assert r["target_complexity"] == "O(n log n)" and r["code_complexity"] == "O(n^2)" and r["will_tle"] is True
    assert client.post("/api/practice/tle", headers=auth(t), json={"constraints": "n <= 100"}).json()["will_tle"] is None


def test_stress_finds_mismatch_and_saves_nothing(client, signup_and_verify, db_session, monkeypatch):
    t, _ = two_users(signup_and_verify)

    def fake(language, code, stdin, expected):
        ok = "crash" not in code
        out = {"GEN": f"{stdin}\n", "BRUTE": "1\n", "SOL": "2\n" if stdin.strip() == "7" else "1  \n"}.get(code, "")
        return {"accepted": ok, "status": "Accepted" if ok else "Runtime Error", "stdout": out, "stderr": "boom" if not ok else None, "compile_output": None}

    monkeypatch.setattr(judge_service, "run", fake)
    base = {"solution": {"language": "python", "code": "SOL"}, "brute": {"language": "python", "code": "BRUTE"}, "generator": "GEN"}
    assert client.post("/api/practice/stress", headers=auth(t), json=base | {"seed": 3}).json()["match"] is True
    bad = client.post("/api/practice/stress", headers=auth(t), json=base | {"seed": 7}).json()
    assert bad["match"] is False and bad["input"].strip() == "7" and bad["solution_output"].strip() == "2"
    crashed = client.post("/api/practice/stress", headers=auth(t), json=base | {"solution": {"language": "python", "code": "crash"}}).json()
    assert crashed["failed"]["program"] == "solution" and crashed["match"] is None
    assert client.post("/api/practice/stress", headers=auth(t), json={"solution": base["solution"]}).status_code == 422
    db = db_session()
    assert db.query(CodeSubmission).count() == 0
    db.close()


def test_edge_cases_offline(client, signup_and_verify):
    t, _ = two_users(signup_and_verify)
    r = client.post("/api/practice/edge-cases", headers=auth(t), json={}).json()
    assert r["cases"] and "seed" in r["generator"] and r["engine"] == "local"
