import random
import uuid
from datetime import timedelta

import pytest

from app.core.security import utcnow
from app.models import ActivityDay, Problem, ProblemTopic, RevisionLog, Topic, UserProblem
from app.models.enums import Difficulty, RevisionResult
from app.services import ai_service
from app.services import revision_service as svc

CODE = """int solve(vector<int>& a, int target) {
    int lo = 0, hi = a.size() - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] == target) return mid;
        if (a[mid] < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1;
}"""


def auth(t):
    return {"Authorization": f"Bearer {t}"}


# ---------------- pure logic ----------------
def test_schedule_follows_1_3_7_21_and_failure_resets():
    now = utcnow()
    stage, gaps = 0, []
    for _ in range(4):
        stage, nxt, changed = svc.schedule(stage, RevisionResult.remembered, due=True, scheduled=True, now=now)
        assert changed
        gaps.append((nxt - now).days if nxt else None)
    assert gaps == [3, 7, 21, None] and stage == 4  # first gap (1 day) is set when the problem is solved
    assert svc.schedule(3, RevisionResult.forgot, due=True, scheduled=True, now=now) == (0, now + timedelta(days=1), True)
    assert svc.schedule(2, RevisionResult.partial, due=True, scheduled=True, now=now) == (2, now + timedelta(days=7), True)
    # Remembering before it's due doesn't advance; forgetting early still resets
    assert svc.schedule(1, RevisionResult.remembered, due=False, scheduled=True, now=now) == (1, None, False)
    assert svc.schedule(1, RevisionResult.forgot, due=False, scheduled=True, now=now)[0] == 0
    # A mastered problem stays mastered
    assert svc.schedule(4, RevisionResult.remembered, due=False, scheduled=False, now=now) == (4, None, True)


def cand(**kw):
    return svc.Candidate(problem_id=uuid.uuid4(), **{"days_since": 10, "confidence": 5, **kw})


@pytest.mark.parametrize(
    "harder",
    [{"days_since": 80}, {"confidence": 2}, {"hints_used": 2}, {"solution_seen": True}, {"lapses": 2}, {"weakness": 0.8}, {"due": True}, {"flagged": True}],
)
def test_revise2_weight_goes_up_for_each_signal(harder):
    assert svc.pick_weight(cand(**harder))[0] > svc.pick_weight(cand())[0]


def test_revise2_weight_reasons_and_just_seen():
    w, reasons = svc.pick_weight(cand(days_since=60, confidence=1, solution_seen=True, weakness=0.5))
    assert "low confidence" in reasons and len(reasons) == 3
    assert svc.pick_weight(cand(days_since=0.1, confidence=1))[0] < svc.pick_weight(cand(days_since=5))[0]


def test_weighted_sample_prefers_heavy_items_without_replacement():
    rng = random.Random(1)
    hits = {"a": 0, "b": 0, "c": 0}
    for _ in range(2000):
        picked = svc.weighted_sample(["a", "b", "c"], [8.0, 1.0, 1.0], 2, rng)
        assert len(set(picked)) == 2
        hits[picked[0]] += 1
    assert hits["a"] > 1400 and hits["b"] > 0 and hits["c"] > 0
    assert svc.weighted_sample([], [], 2, rng) == []


def test_choose_blanks_and_checking():
    blanks = svc.choose_blanks(CODE, random.Random(3))
    lines = CODE.splitlines()
    assert blanks and all(lines[i - 1].strip() not in ("}", "{") and i != 1 for i in blanks)
    assert all(b - a > 1 for a, b in zip(blanks, blanks[1:]))
    res = svc.check_blanks(CODE, {3: "while(lo<=hi)", 6: "if (a[mid] < target) lo = mid;"})
    assert [r["correct"] for r in res] == [True, False]
    assert svc.suggest_result(2, 2) == RevisionResult.remembered
    assert svc.suggest_result(1, 2) == RevisionResult.partial
    assert svc.suggest_result(0, 2) == RevisionResult.forgot


@pytest.mark.parametrize("seed", range(8))
def test_local_bug_planter_changes_existing_lines(seed):
    bugs = ai_service._local_bugs(CODE, 2, random.Random(seed))["bugs"]
    lines = CODE.splitlines()
    assert 1 <= len(bugs) <= 2
    assert all(b["buggy_line"] != lines[b["line"] - 1] for b in bugs)
    assert all(b["line"] != 1 for b in bugs)  # vector<int> isn't a comparison


# ---------------- API ----------------
@pytest.fixture
def bank(db_session):
    """Three problems in three topics."""
    db = db_session()
    topics = {}
    for i, slug in enumerate(["arrays", "binary-search", "dp", "graphs", "greedy"]):
        t = Topic(slug=slug, name=slug.title(), order_index=i)
        db.add(t)
        db.flush()
        topics[slug] = t.id
    out = {}
    for title, slugs in [("Find Target", ["arrays", "binary-search"]), ("Coin Change", ["dp"]), ("Islands", ["graphs"])]:
        p = Problem(title=title, slug=title.lower().replace(" ", "-"), difficulty=Difficulty.medium, tags=[], meta={})
        db.add(p)
        db.flush()
        for s in slugs:
            db.add(ProblemTopic(problem_id=p.id, topic_id=topics[s]))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


def solve(client, t, pid, confidence=None):
    body = {"status": "solved"} | ({"confidence": confidence} if confidence else {})
    assert client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json=body).status_code == 200


def make_due(db_session, pid):
    db = db_session()
    up = db.query(UserProblem).filter(UserProblem.problem_id == uuid.UUID(pid)).one()
    up.next_review_at = utcnow() - timedelta(days=1)
    db.commit()
    db.close()


def queue(client, t, **body):
    return client.post("/api/revision/queue", headers=auth(t), json=body)


def review(client, t, pid, result, mode="revise2"):
    return client.post("/api/revision/review", headers=auth(t), json={"problem_id": pid, "mode": mode, "result": result})


def test_queue_modes_and_review_schedule(client, signup_and_verify, bank, db_session):
    t, _, _ = signup_and_verify()
    assert queue(client, t, mode="revise2").json() == []
    for pid in bank.values():
        solve(client, t, pid, confidence=3)

    two = queue(client, t, mode="revise2").json()
    assert len(two) == 2 and len({i["problem"]["id"] for i in two}) == 2
    assert "topics" not in two[0]["problem"]  # no spoilers before recall
    assert [i["problem"]["title"] for i in queue(client, t, mode="topic", topic="dp").json()] == ["Coin Change"]
    assert queue(client, t, mode="spaced").json() == []  # solved today: first review is tomorrow

    pid = bank["Coin Change"]
    make_due(db_session, pid)
    assert [i["problem"]["id"] for i in queue(client, t, mode="spaced").json()] == [pid]
    assert client.get("/api/revision/overview", headers=auth(t)).json()["due"] == 1
    assert client.get("/api/tracking/summary", headers=auth(t)).json()["due_for_revision"] == 1

    r = review(client, t, pid, "remembered", "spaced").json()
    assert r["srs_stage"] == 1 and r["revised_today"] == 1 and r["streak"] == 1 and not r["mastered"]
    r = review(client, t, pid, "forgot").json()
    assert r["srs_stage"] == 0 and r["revised_today"] == 1  # same problem, same day: counted once

    ov = client.get("/api/revision/overview", headers=auth(t)).json()
    assert ov["pool"] == 3 and ov["due"] == 0 and ov["retention_30d"] == 50 and len(ov["recent"]) == 2
    db = db_session()
    up = db.query(UserProblem).filter(UserProblem.problem_id == uuid.UUID(pid)).one()
    assert up.review_count == 2 and up.lapse_count == 1
    assert db.query(ActivityDay).one().revised_count == 1
    db.close()


def test_unsolved_problems_cannot_be_revised(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    assert queue(client, t, mode="revise_only", problem_id=bank["Islands"]).status_code == 400
    assert review(client, t, bank["Islands"], "remembered").status_code == 400
    assert review(client, t, bank["Islands"], "remembered", "bug_hunt").status_code == 422


def test_reveal_shows_own_material_only(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    pid = bank["Find Target"]
    solve(client, t, pid)
    client.post("/api/notes", headers=auth(t), json={"raw_text": "galti mat karna: overflow in mid", "problem_id": pid, "code_snippet": CODE, "code_language": "cpp"})

    mine = client.get(f"/api/revision/reveal/{pid}", headers=auth(t)).json()
    assert len(mine["notes"]) == 1 and mine["code"]["source"] == "note" and mine["mistakes"]
    assert "binary-search" in [x["slug"] for x in mine["topics"]]

    theirs = client.get(f"/api/revision/reveal/{pid}", headers=auth(other)).json()
    assert theirs["notes"] == [] and theirs["code"] is None and theirs["mistakes"] == []
    assert queue(client, other, mode="revise2").json() == []
    assert client.get(f"/api/revision/fill-blanks/{pid}", headers=auth(other)).status_code == 404
    assert client.post("/api/revision/bug-hunt", headers=auth(other), json={"problem_id": pid}).status_code == 404


def test_fill_blanks_and_bug_hunt(client, signup_and_verify, bank, db_session):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    pid = bank["Find Target"]
    solve(client, t, pid)
    assert client.get(f"/api/revision/fill-blanks/{pid}", headers=auth(t)).status_code == 404  # no code yet
    client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json={"own_answer": CODE})
    assert [c["problem"]["id"] for c in client.get("/api/revision/code-problems", headers=auth(t)).json()] == [pid]

    ch = client.get(f"/api/revision/fill-blanks/{pid}", headers=auth(t)).json()
    assert ch["blanks"] and all(ch["lines"][i - 1] is None for i in ch["blanks"])
    answers = {str(i): CODE.splitlines()[i - 1] for i in ch["blanks"]}
    res = client.post(f"/api/revision/fill-blanks/{pid}/check", headers=auth(t), json={"answers": answers}).json()
    assert res["suggested"] == "remembered" and all(r["correct"] for r in res["results"])

    hunt = client.post("/api/revision/bug-hunt", headers=auth(t), json={"problem_id": pid}).json()
    assert hunt["engine"] == "local" and hunt["code"] != CODE and hunt["bug_count"] == 1
    wrong = [i for i, (a, b) in enumerate(zip(CODE.splitlines(), hunt["code"].splitlines()), start=1) if a != b]
    url = f"/api/revision/bug-hunt/{hunt['challenge_id']}/check"
    assert client.post(url, headers=auth(other), json={"lines": wrong}).status_code == 404
    r = client.post(url, headers=auth(t), json={"lines": wrong}).json()
    assert r["found"] == r["total"] == 1 and r["result"] == "remembered" and r["bugs"][0]["original"]
    db = db_session()
    assert db.query(RevisionLog).one().mode.value == "bug_hunt"
    assert db.query(UserProblem).one().srs_stage == 0  # drills don't move the schedule
    db.close()


def test_bug_hunt_rejects_bad_ai_output_and_falls_back(client, signup_and_verify, bank, monkeypatch):
    t, _, _ = signup_and_verify()
    pid = bank["Find Target"]
    solve(client, t, pid)
    client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json={"own_answer": CODE})
    monkeypatch.setattr(ai_service, "enabled", lambda: True)
    monkeypatch.setattr(ai_service, "_gemini_json", lambda *a, **k: {"bugs": [{"line": 999, "buggy_line": "x", "explanation": ""}]})
    hunt = client.post("/api/revision/bug-hunt", headers=auth(t), json={"problem_id": pid}).json()
    assert hunt["engine"] == "local" and hunt["code"] != CODE


def test_pattern_flash(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    cards = client.get("/api/revision/pattern-flash", headers=auth(t)).json()
    assert len(cards) == 3  # nothing solved yet: tops up from the bank
    card = next(c for c in cards if c["problem"]["title"] == "Find Target")
    slugs = [o["slug"] for o in card["options"]]
    assert "binary-search" in slugs and "arrays" not in slugs
    body = {"problem_id": card["problem"]["id"], "choice": "binary-search"}
    assert client.post("/api/revision/pattern-flash/answer", headers=auth(t), json=body).json()["correct"] is True
    wrong = client.post("/api/revision/pattern-flash/answer", headers=auth(t), json=body | {"choice": None}).json()
    assert wrong["correct"] is False and wrong["patterns"][0]["slug"] == "binary-search"
