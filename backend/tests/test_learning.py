"""Module 3 (editor) + Module 4 (notes). Judge0 and Gemini are mocked: no network."""

import pytest

from app.models import Problem, ProblemLink, Topic
from app.models.enums import Difficulty, Language, MistakeCategory, Platform
from app.seed import seed_topics
from app.services import ai_service, judge_service
from app.services.problem_service import TopicIndex, set_problem_topics


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def problem(db_session):
    db = db_session()
    seed_topics(db)
    p = Problem(title="Coin Change", slug="coin-change", difficulty=Difficulty.medium, tags=[], meta={})
    db.add(p)
    db.flush()
    db.add(ProblemLink(problem_id=p.id, platform=Platform.leetcode, url="https://leetcode.com/problems/coin-change/", external_id="coin-change"))
    set_problem_topics(db, TopicIndex(db), p, ["knapsack"])
    db.commit()
    pid = str(p.id)
    db.close()
    return pid


@pytest.fixture
def fake_judge(monkeypatch):
    state = {"status_id": 3, "status": "Accepted", "stdout": "42\n"}

    def run(language, code, stdin, expected):
        sid, st = state["status_id"], state["status"]
        if sid == 3 and expected and expected.strip() != state["stdout"].strip():
            sid, st = 4, "Wrong Answer"
        return {"status_id": sid, "status": st, "accepted": sid == 3, "matched_expected": None if not expected else sid == 3,
                "stdout": state["stdout"], "stderr": None, "compile_output": None, "time_ms": 12, "memory_kb": 3000, "language_name": "Python (3.12.5)"}

    monkeypatch.setattr(judge_service, "run", run)
    monkeypatch.setattr(judge_service, "languages", lambda: {Language.cpp: (105, "C++ (GCC 14.1.0)"), Language.python: (100, "Python (3.12.5)")})
    return state


def test_run_accepted_and_wrong_answer_creates_mistake(client, signup_and_verify, problem, fake_judge):
    t, _, _ = signup_and_verify()
    r = client.post("/api/code/run", headers=auth(t), json={"language": "python", "code": "print(42)", "stdin": "", "problem_id": problem})
    assert r.status_code == 200, r.text
    assert r.json()["accepted"] and r.json()["mistake"] is None

    r = client.post("/api/code/run", headers=auth(t), json={"language": "python", "code": "print(42)", "expected": "41", "problem_id": problem}).json()
    assert r["status"] == "Wrong Answer" and r["mistake"]["source"] == "auto"

    fake_judge.update(status_id=5, status="Time Limit Exceeded")
    r = client.post("/api/code/run", headers=auth(t), json={"language": "python", "code": "while 1: pass", "problem_id": problem}).json()
    assert r["mistake"]["category"] == "tle"

    # Same verdict again within 30 min: no duplicate journal entry
    again = client.post("/api/code/run", headers=auth(t), json={"language": "python", "code": "while 1: pass", "problem_id": problem}).json()
    assert again["mistake"] is None
    stats = client.get("/api/mistakes/stats", headers=auth(t)).json()
    assert stats["total"] == 2 and stats["by_category"]["tle"] == 1 and stats["top_problems"][0]["title"] == "Coin Change"
    assert len(client.get(f"/api/code/submissions?problem_id={problem}", headers=auth(t)).json()) == 4


def test_run_without_problem_never_creates_mistakes(client, signup_and_verify, fake_judge):
    t, _, _ = signup_and_verify()
    fake_judge.update(status_id=11, status="Runtime Error (NZEC)")
    r = client.post("/api/code/run", headers=auth(t), json={"language": "cpp", "code": "int main(){return 1;}"}).json()
    assert r["mistake"] is None and not r["accepted"]


def test_templates_defaults_crud_and_shortcut_conflict(client, signup_and_verify):
    t, _, _ = signup_and_verify()
    ts = client.get("/api/templates", headers=auth(t)).json()
    assert {x["shortcut"] for x in ts if x["language"] == "cpp"} >= {"dsu", "segtree", "dijkstra", "bfsgrid", "trie"}
    body = {"name": "Fast IO", "shortcut": "fastio", "language": "cpp", "code": "ios::sync_with_stdio(false);"}
    r = client.post("/api/templates", headers=auth(t), json=body)
    assert r.status_code == 201
    assert client.post("/api/templates", headers=auth(t), json=body).status_code == 409
    tid = r.json()["id"]
    assert client.put(f"/api/templates/{tid}", headers=auth(t), json={**body, "name": "Fast I/O"}).json()["name"] == "Fast I/O"
    assert client.post("/api/templates", headers=auth(t), json={**body, "shortcut": "1bad"}).status_code == 422
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    assert client.delete(f"/api/templates/{tid}", headers=auth(t2)).status_code == 404
    assert client.delete(f"/api/templates/{tid}", headers=auth(t)).status_code == 200


def test_snapshots_roundtrip(client, signup_and_verify, problem):
    t, _, _ = signup_and_verify()
    items = [{"code": f"v{i}", "offset_ms": i * 1000} for i in range(3)]
    assert client.post("/api/snapshots", headers=auth(t), json={"problem_id": problem, "language": "python", "items": items}).status_code == 200
    snaps = client.get(f"/api/snapshots?problem_id={problem}", headers=auth(t)).json()
    assert [s["code"] for s in snaps] == ["v0", "v1", "v2"]
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    assert client.get(f"/api/snapshots?problem_id={problem}", headers=auth(t2)).json() == []


def test_note_local_conversion_and_mistakes(client, signup_and_verify, problem):
    t, _, _ = signup_and_verify()
    raw = (
        "pehle socho ki min coins chahiye toh dp lagega\n"
        "brute: recursion try all coins, exponential\n"
        "optimal: dp[x] = min(dp[x-c]+1) bottom up\n"
        "galti mat karna: dp ko INF se init karo, 0 se nahi\n"
        "overflow dhyan rakhna INF+1 pe\n"
        "time O(n*amount), space O(amount)\n"
        "similar: coin change 2, perfect squares"
    )
    r = client.post("/api/notes", headers=auth(t), json={"raw_text": raw, "problem_id": problem, "source": "voice"})
    assert r.status_code == 201, r.text
    n = r.json()
    s = n["structured"]
    assert n["engine"] == "local" and n["problem_title"] == "Coin Change" and n["source"] == "voice"
    assert "Dynamic Programming" in s["pattern"] or "DP" in s["pattern"]
    assert s["approach"]["brute"].startswith("recursion") and "dp[x]" in s["approach"]["optimal"]
    assert s["similar"] == ["Coin Change 2", "Perfect Squares"]
    assert len(s["galti_mat_karna"]) == 2 and "O(n*amount)" in s["complexity"]
    mistakes = client.get("/api/mistakes", headers=auth(t)).json()
    assert {m["source"] for m in mistakes} == {"note"} and any(m["category"] == "overflow" for m in mistakes)

    # Editing the structured note replaces its journal entries
    edited = {**s, "galti_mat_karna": ["off by one in loop bound"]}
    client.put(f"/api/notes/{n['id']}", headers=auth(t), json={"structured": edited})
    ms = client.get("/api/mistakes", headers=auth(t)).json()
    assert len(ms) == 1 and ms[0]["category"] == "off_by_one"


def test_note_uses_gemini_when_configured(client, signup_and_verify, problem, monkeypatch):
    monkeypatch.setattr(ai_service.settings, "gemini_api_key", "test-key")
    fake = {"pehle_kya_socho": "Min coins = DP", "pattern": "Unbounded knapsack", "approach": {"brute": "b", "better": "m", "optimal": "o"},
            "galti_mat_karna": ["INF se init karo"], "complexity": "O(n*A)", "similar": ["Perfect Squares"]}
    monkeypatch.setattr(ai_service, "_gemini_json", lambda prompt, schema, temperature=0.4: fake)
    t, _, _ = signup_and_verify()
    n = client.post("/api/notes", headers=auth(t), json={"raw_text": "coin change dp", "problem_id": problem}).json()
    assert n["engine"].startswith("gemini") and n["structured"]["pattern"] == "Unbounded knapsack"
    assert client.get("/api/ai/status", headers=auth(t)).json()["used_today"] == 1


def test_gemini_failure_falls_back(client, signup_and_verify, monkeypatch):
    monkeypatch.setattr(ai_service.settings, "gemini_api_key", "test-key")

    def boom(*a, **k):
        raise ai_service.AiUnavailable("quota")

    monkeypatch.setattr(ai_service, "_gemini_json", boom)
    t, _, _ = signup_and_verify()
    n = client.post("/api/notes", headers=auth(t), json={"raw_text": "two pointers lagao sorted array pe"}).json()
    assert n["engine"] == "local" and "Two Pointers" in n["structured"]["pattern"]


def test_cheatsheet_and_notes_by_topic(client, signup_and_verify, problem):
    t, _, _ = signup_and_verify()
    assert client.post("/api/cheatsheets/knapsack", headers=auth(t)).status_code == 400  # no notes yet
    client.post("/api/notes", headers=auth(t), json={"raw_text": "galti mat karna: dp INF init", "problem_id": problem})
    assert len(client.get("/api/notes?topic=dp", headers=auth(t)).json()) == 1  # via the problem's topics
    cs = client.post("/api/cheatsheets/knapsack", headers=auth(t)).json()
    assert cs["note_count"] == 1 and "Mistakes to avoid" in cs["content_md"]
    assert client.get("/api/cheatsheets/knapsack", headers=auth(t)).json()["topic_name"] == "Knapsack"


def test_notes_are_private(client, signup_and_verify):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    n = client.post("/api/notes", headers=auth(t1), json={"raw_text": "secret trick", "convert": False}).json()
    assert n["structured"] is None
    assert client.get(f"/api/notes/{n['id']}", headers=auth(t2)).status_code == 404
    assert client.get("/api/notes", headers=auth(t2)).json() == []


def test_classify_text():
    assert ai_service.classify_text("int overflow, use long long") == MistakeCategory.overflow
    assert ai_service.classify_text("loop should be i < n not i <= n") == MistakeCategory.off_by_one
    assert ai_service.classify_text("empty array edge case") == MistakeCategory.edge_case
    assert ai_service.classify_text("nested loop gave TLE") == MistakeCategory.tle
