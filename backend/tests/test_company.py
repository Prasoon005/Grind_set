import uuid
from datetime import date

import pytest

from app.models import Company, Problem, ProblemTopic, Topic, problem_companies
from app.models.enums import CompanyTier, Difficulty, ProblemStatus
from app.services import company_service as svc


def auth(t):
    return {"Authorization": f"Bearer {t}"}


def q(weight=1, level=Difficulty.easy):
    return svc.Question(uuid.uuid4(), level, weight)


# ---------------- pure logic ----------------
def test_readiness_goes_from_zero_to_full_and_shaky_solves_count_half():
    questions = [q(3) for _ in range(10)]
    topics = {x.id: {"arrays"} for x in questions}
    assert svc.readiness(questions, topics, {})[0] == 0
    full, scores = svc.readiness(questions, topics, {x.id: 1.0 for x in questions})
    assert full == 100 and scores[0].score == 1.0
    half, _ = svc.readiness(questions, topics, {x.id: 0.5 for x in questions})
    assert 0 < half < 100
    assert svc.solve_quality(ProblemStatus.solved, 2) == 0.5
    assert svc.solve_quality(ProblemStatus.solved, None) == 1.0
    assert svc.solve_quality(ProblemStatus.attempted, None) == 0.0
    assert svc.readiness([], {}, {}) == (0, [])


def test_weak_topics_prefer_what_the_company_asks_most():
    often, rarely = [q(10) for _ in range(5)], [q(1) for _ in range(5)]
    topics = {**{x.id: {"dp"} for x in often}, **{x.id: {"math"} for x in rarely}}
    _, scores = svc.readiness(often + rarely, topics, {})
    assert [s.slug for s in svc.weak_topics(scores)] == ["dp", "math"]


def pool(n, topic, level=0, weight=1):
    return [svc.PlanQuestion(uuid.uuid4(), {topic}, level, weight) for _ in range(n)]


def test_build_days_rotates_focus_ramps_difficulty_and_ends_with_revision():
    questions = pool(6, "dp", 0) + pool(6, "dp", 2) + pool(6, "graphs", 0) + pool(6, "graphs", 2)
    old = [uuid.uuid4() for _ in range(3)]
    plan = svc.build_days(date(2026, 1, 1), 5, 2, ["dp", "graphs"], questions, old)
    assert [d["day"] for d in plan] == [1, 2, 3, 4, 5] and plan[-1]["date"] == "2026-01-05"
    assert [d["topic"] for d in plan[:4]] == ["dp", "graphs", "dp", "graphs"]
    ids = [pid for d in plan for pid in d["problem_ids"]]
    assert len(ids) == len(set(ids)) == 8
    level = {str(x.id): x.level for x in questions}
    assert all(level[p] == 0 for p in plan[0]["problem_ids"]) and all(level[p] == 2 for p in plan[3]["problem_ids"])
    assert plan[0]["revise_ids"] == [str(old[0])]
    assert plan[-1]["problem_ids"] == [] and plan[-1]["revise_ids"]


def test_build_days_short_notice_and_empty_pool():
    one = svc.build_days(date(2026, 1, 1), 1, 3, [], pool(5, "dp"), [])
    assert len(one) == 1 and len(one[0]["problem_ids"]) == 3
    assert all(d["problem_ids"] == [] for d in svc.build_days(date(2026, 1, 1), 2, 3, ["dp"], [], []))


# ---------------- API ----------------
@pytest.fixture
def bank(db_session):
    db = db_session()
    topics = {}
    for i, slug in enumerate(["arrays", "dp", "strings"]):
        t = Topic(slug=slug, name=slug.title(), order_index=i)
        db.add(t)
        db.flush()
        topics[slug] = t.id
    big = Company(slug="bigco", name="BigCo", tier=CompanyTier.product)
    service = Company(slug="serviceco", name="ServiceCo", tier=CompanyTier.service)
    db.add_all([big, service])
    db.flush()
    ids = []
    for i in range(30):
        topic = "dp" if i < 20 else "arrays" if i < 25 else "strings"
        p = Problem(title=f"P{i:02d}", slug=f"p{i}", difficulty=Difficulty.easy if i % 2 else Difficulty.medium, tags=[], meta={}, frequency=100 - i)
        db.add(p)
        db.flush()
        db.add(ProblemTopic(problem_id=p.id, topic_id=topics[topic]))
        if i < 25:  # BigCo has 25 reported questions
            db.execute(problem_companies.insert().values(problem_id=p.id, company_id=big.id, frequency=30 - i))
        ids.append(str(p.id))
    db.commit()
    db.close()
    return ids


def test_overview_detail_and_honest_labels(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    cards = {c["slug"]: c for c in client.get("/api/company-prep", headers=auth(t)).json()}
    assert cards["bigco"]["source"] == "reported" and cards["bigco"]["questions"] == 25 and cards["bigco"]["readiness"] == 0
    # No reported data: a practice set of fundamentals (no DP), labelled as such
    assert cards["serviceco"]["source"] == "practice" and cards["serviceco"]["reported"] == 0
    assert cards["serviceco"]["questions"] == 10

    d = client.get("/api/company-prep/bigco", headers=auth(t)).json()
    assert d["weak"][0]["slug"] == "dp" and d["topics"][0]["share"] > 50
    page = client.get("/api/company-prep/bigco/questions?page=1&page_size=10", headers=auth(t)).json()
    assert page["total"] == 25 and [p["title"] for p in page["items"][:2]] == ["P00", "P01"]  # most asked first
    assert client.get("/api/company-prep/nope", headers=auth(t)).status_code == 404

    for pid in bank[:10]:
        client.put(f"/api/tracking/problems/{pid}", headers=auth(t), json={"status": "solved"})
    after = client.get("/api/company-prep/bigco", headers=auth(t)).json()
    assert after["readiness"] > 30 and after["solved"] == 10


def test_plan_ticks_from_real_solves_and_is_private(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    assert client.get("/api/company-prep/plan", headers=auth(t)).json() is None
    r = client.post("/api/company-prep/plan", headers=auth(t), json={"company": "bigco", "days": 4, "per_day": 2})
    assert r.status_code == 201, r.text
    plan = r.json()
    assert plan["days_left"] == 4 and plan["company_name"] == "BigCo" and len(plan["days"]) == 4
    assert plan["completed"] == 0 and plan["days"][0]["topic"] == "dp"
    assert client.get("/api/company-prep/plan", headers=auth(other)).json() is None

    first = plan["days"][0]["problems"][0]["id"]
    client.put(f"/api/tracking/problems/{first}", headers=auth(t), json={"status": "solved"})
    plan = client.get("/api/company-prep/plan", headers=auth(t)).json()
    assert plan["days"][0]["problems"][0]["done"] and plan["completed"] >= 1

    # A new plan replaces the old one; deleting leaves none
    client.post("/api/company-prep/plan", headers=auth(t), json={"days": 2})
    assert client.get("/api/company-prep/plan", headers=auth(t)).json()["company"] is None
    client.delete("/api/company-prep/plan", headers=auth(t))
    assert client.get("/api/company-prep/plan", headers=auth(t)).json() is None
    assert client.post("/api/company-prep/plan", headers=auth(t), json={"days": 0}).status_code == 422


def test_oa_notes_are_private(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    n = client.post("/api/company-prep/bigco/notes", headers=auth(t), json={"title": "OA", "content": "2 questions, 90 min"}).json()
    assert client.get("/api/company-prep/bigco/notes", headers=auth(t)).json()[0]["title"] == "OA"
    assert client.get("/api/company-prep/bigco/notes", headers=auth(other)).json() == []
    url = f"/api/company-prep/notes/{n['id']}"
    assert client.put(url, headers=auth(other), json={"title": "x", "content": "y"}).status_code == 404
    assert client.delete(url, headers=auth(other)).status_code == 404
    assert client.put(url, headers=auth(t), json={"title": "OA round", "content": "updated"}).json()["title"] == "OA round"
    assert client.delete(url, headers=auth(t)).status_code == 200
