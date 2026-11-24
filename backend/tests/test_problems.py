import uuid

import pytest

from app.models import Company, Problem, ProblemLink, SeedList, SeedListItem, UserProblem, problem_companies
from app.models.enums import Difficulty, Platform, ProblemStatus
from app.seed import seed_topics
from app.services import problem_service
from app.services.problem_service import TopicIndex, set_problem_topics


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def bank(db_session):
    """Topics + a tiny bank: 3 DP problems on different tiers, one LeetCode/GFG duplicate, a company, a list."""
    db = db_session()
    seed_topics(db)
    idx = TopicIndex(db)

    def mk(title, diff, topics, platform=Platform.leetcode, slug=None, freq=0):
        p = Problem(title=title, slug=slug or title.lower().replace(" ", "-"), difficulty=diff, frequency=freq, tags=[], meta={})
        db.add(p)
        db.flush()
        url = f"https://leetcode.com/problems/{p.slug}/" if platform == Platform.leetcode else f"https://codeforces.com/problemset/problem/1/{p.slug[:1].upper()}"
        db.add(ProblemLink(problem_id=p.id, platform=platform, url=url, external_id=p.slug))
        set_problem_topics(db, idx, p, topics)
        return p

    hard = mk("Burst Balloons", Difficulty.hard, ["partition-dp"], freq=50)
    hard.is_premium = True
    easy = mk("Climbing Stairs", Difficulty.easy, ["dp-1d"], freq=10)
    med = mk("Coin Change", Difficulty.medium, ["knapsack"], freq=90)
    cf = mk("Frog", Difficulty.easy, ["dp"], platform=Platform.codeforces, slug="frog")
    amazon = Company(slug="amazon", name="Amazon")
    db.add(amazon)
    db.flush()
    db.execute(problem_companies.insert().values(problem_id=med.id, company_id=amazon.id, frequency=5))
    sl = SeedList(slug="neetcode-150", name="NeetCode 150")
    db.add(sl)
    db.flush()
    db.add(SeedListItem(seed_list_id=sl.id, problem_id=easy.id, position=0))
    db.commit()
    ids = {"hard": hard.id, "easy": easy.id, "med": med.id, "cf": cf.id}
    db.close()
    return ids


def test_topic_tree_counts_include_subpatterns(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    topics = client.get("/api/topics", headers=auth(t)).json()
    dp = next(x for x in topics if x["slug"] == "dp")
    assert dp["total"] == 4 and dp["solved"] == 0
    assert {c["slug"]: c["total"] for c in dp["children"]}["knapsack"] == 1


def test_ladder_order_easy_classic_hard(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    items = client.get("/api/problems", params={"topic": "dp"}, headers=auth(t)).json()["items"]
    tiers = [i["tier"] for i in items]
    assert tiers == sorted(tiers, key=["easy", "classic", "hard"].index)
    assert items[-1]["title"] == "Burst Balloons"


def test_filters(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    get = lambda **p: client.get("/api/problems", params={"topic": "dp", **p}, headers=auth(t)).json()  # noqa: E731
    assert [i["title"] for i in get(difficulty="medium")["items"]] == ["Coin Change"]
    assert get(platform="codeforces")["total"] == 1
    assert [i["title"] for i in get(company="amazon")["items"]] == ["Coin Change"]
    assert [i["title"] for i in get(list="neetcode-150")["items"]] == ["Climbing Stairs"]
    assert get(q="coin")["total"] == 1
    assert get(free="true")["total"] == 3  # Burst Balloons is premium in the fixture
    assert get(sort="frequency")["items"][0]["title"] == "Coin Change"
    assert client.get("/api/problems", params={"topic": "nope"}, headers=auth(t)).status_code == 404


def test_status_filter_is_per_user(client, signup_and_verify, bank, db_session):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    me1 = client.get("/api/users/me", headers=auth(t1)).json()
    db = db_session()
    db.add(UserProblem(user_id=uuid.UUID(me1["id"]), problem_id=bank["med"], status=ProblemStatus.solved))
    db.commit()
    db.close()
    assert client.get("/api/problems", params={"status": "solved"}, headers=auth(t1)).json()["total"] == 1
    assert client.get("/api/problems", params={"status": "solved"}, headers=auth(t2)).json()["total"] == 0
    dp1 = next(x for x in client.get("/api/topics", headers=auth(t1)).json() if x["slug"] == "dp")
    assert dp1["solved"] == 1


def test_custom_problem_is_private(client, signup_and_verify, bank):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    r = client.post(
        "/api/problems",
        headers=auth(t1),
        json={"url": "https://www.naukri.com/code360/problems/my-secret_123", "title": "My Secret", "difficulty": "easy", "topic_slugs": ["knapsack"], "own_answer": "use dp"},
    )
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["is_custom"] and {"knapsack", "dp"} <= {x["slug"] for x in p["topics"]}
    assert client.get(f"/api/problems/{p['id']}", headers=auth(t2)).status_code == 404
    assert client.get("/api/problems", params={"q": "secret"}, headers=auth(t2)).json()["total"] == 0
    # Another user can't hijack the link either
    r2 = client.post("/api/problems", headers=auth(t2), json={"url": "https://www.naukri.com/code360/problems/my-secret_123", "title": "Not mine"})
    assert r2.status_code == 409


def test_add_link_merges_into_existing_problem(client, signup_and_verify, bank, monkeypatch):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="b@grindset.app", username="bee")
    gfg = "https://www.geeksforgeeks.org/problems/coin-change2448/1"
    res = client.post("/api/problems/resolve-link", headers=auth(t1), json={"url": gfg}).json()
    assert res["platform"] == "gfg" and res["duplicate_of"]["title"] == "Coin Change"

    r = client.post("/api/problems", headers=auth(t1), json={"url": gfg, "title": "Coin Change", "merge_into": str(bank["med"])})
    assert r.status_code == 201
    assert r.json()["id"] == str(bank["med"])
    assert {lk["platform"] for lk in r.json()["links"]} == {"leetcode", "gfg"}
    # The merged link is visible only to the user who added it
    other = client.get(f"/api/problems/{bank['med']}", headers=auth(t2)).json()
    assert {lk["platform"] for lk in other["links"]} == {"leetcode"}


def test_resolve_existing_link_short_circuits(client, signup_and_verify, bank, monkeypatch):
    monkeypatch.setattr(problem_service.platforms, "fetch_leetcode_one", lambda slug: pytest.fail("should not fetch"))
    t, _, _ = signup_and_verify()
    res = client.post("/api/problems/resolve-link", headers=auth(t), json={"url": "leetcode.com/problems/coin-change"}).json()
    assert res["existing_id"] == str(bank["med"])


def test_unsupported_link_422(client, signup_and_verify, bank):
    t, _, _ = signup_and_verify()
    assert client.post("/api/problems/resolve-link", headers=auth(t), json={"url": "https://example.com/x"}).status_code == 422


def test_problems_require_auth(client, bank):
    assert client.get("/api/problems").status_code == 401
    assert client.get("/api/topics").status_code == 401
