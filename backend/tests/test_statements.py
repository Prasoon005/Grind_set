import pytest

from app.models import Problem, ProblemLink, ProblemStatement
from app.models.enums import Difficulty, Platform
from app.services import platforms, statement_service

PAGE = r"""<html><body><div class="content">
<ul class="task-constraints"><li><b>Time limit:</b> 1.00 s</li><li><b>Memory limit:</b> 512 MB</li></ul>
<div class="md"><p>Given <span class="math math-inline">n</span> numbers, print their *sum*.</p>
<h1 id="input">Input</h1><p>An integer <span class="math math-inline">n</span>.</p>
<h1 id="constraints">Constraints</h1><ul><li><span class="math math-inline">1 \le n \le 10^6</span></li></ul>
<h1 id="example">Example</h1>
<p>Input:</p><pre>3
1 2 3
</pre><p>Output:</p><pre>6
</pre></div></div>
<div class="nav sidebar"><h4>Introductory Problems</h4></div></body></html>"""


def auth(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture
def probs(db_session):
    db = db_session()
    out = {}
    for title, platform, ext in [("Sum Task", Platform.cses, "1068"), ("Two Sum", Platform.leetcode, "1")]:
        p = Problem(title=title, slug=title.lower(), difficulty=Difficulty.easy, tags=[], meta={})
        db.add(p)
        db.flush()
        db.add(ProblemLink(problem_id=p.id, platform=platform, url=f"https://example.test/{ext}", external_id=ext))
        out[title] = str(p.id)
    db.commit()
    db.close()
    return out


@pytest.fixture
def cses(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(platforms, "fetch_cses_task", lambda tid: calls.append(tid) or PAGE)
    return calls


def test_parse_cses_page():
    body, examples = statement_service.parse_cses(PAGE, "https://cses.fi/problemset/task/1068")
    assert body.startswith("*Time limit: 1.00 s · Memory limit: 512 MB*")
    assert "$n$ numbers" in body and r"$1 \le n \le 10^6$" in body and "### Constraints" in body
    assert r"\*sum\*" in body  # page text can't turn into markdown formatting
    assert "Introductory Problems" not in body
    assert examples == [{"input": "3\n1 2 3", "output": "6"}]
    with pytest.raises(ValueError):
        statement_service.parse_cses("<html>nope</html>", "https://cses.fi/x")


def test_cses_is_fetched_once_and_shared(client, signup_and_verify, probs, cses):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    url = f"/api/problems/{probs['Sum Task']}/statement"
    r = client.get(url, headers=auth(t)).json()["statement"]
    assert r["source"] == "cses" and r["source_url"].endswith("/1068") and r["examples"][0]["output"] == "6"
    assert client.get(url, headers=auth(other)).json()["statement"]["source"] == "cses"
    assert cses == ["1068"]


def test_pasted_statement_is_private_and_overrides(client, signup_and_verify, probs, cses, db_session):
    t, _, _ = signup_and_verify()
    other, _, _ = signup_and_verify(email="x@grindset.app", username="other")
    url = f"/api/problems/{probs['Two Sum']}/statement"
    assert client.get(url, headers=auth(t)).json() == {"statement": None, "error": None}  # not CSES: nothing auto-loaded

    body = {"body": "my pasted statement", "examples": [{"input": "1", "output": "2"}]}
    assert client.put(url, headers=auth(t), json=body).json()["statement"]["source"] == "user"
    assert client.get(url, headers=auth(t)).json()["statement"]["body"] == "my pasted statement"
    assert client.get(url, headers=auth(other)).json()["statement"] is None

    # Overriding a CSES statement, then removing the override brings the original back
    url = f"/api/problems/{probs['Sum Task']}/statement"
    client.put(url, headers=auth(t), json=body)
    assert client.get(url, headers=auth(t)).json()["statement"]["source"] == "user"
    assert client.get(url, headers=auth(other)).json()["statement"]["source"] == "cses"
    assert client.delete(url, headers=auth(t)).json()["statement"]["source"] == "cses"
    db = db_session()
    assert db.query(ProblemStatement).count() == 2  # one pasted (Two Sum) + one shared CSES
    db.close()


def test_failures_and_validation(client, signup_and_verify, probs, monkeypatch):
    t, _, _ = signup_and_verify()
    monkeypatch.setattr(platforms, "fetch_cses_task", lambda tid: "<html>changed layout</html>")
    r = client.get(f"/api/problems/{probs['Sum Task']}/statement", headers=auth(t)).json()
    assert r["statement"] is None and "CSES" in r["error"]
    url = f"/api/problems/{probs['Two Sum']}/statement"
    assert client.put(url, headers=auth(t), json={"body": ""}).status_code == 422
    assert client.put(url, headers=auth(t), json={"body": "x", "examples": [{}] * 11}).status_code == 422
    assert client.get(url).status_code == 401
