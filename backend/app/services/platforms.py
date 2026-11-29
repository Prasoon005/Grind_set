"""External problem sources. Everything here runs server-side only (spec §8).

- parse_problem_url: recognise + canonicalise a problem link from any supported platform.
- LeetCode: unofficial GraphQL (metadata only). May break if LeetCode changes it.
- Codeforces: official public API.
- CSES: public problem-set page (titles + links).
- Company tags: public company-wise LeetCode frequency dataset on GitHub.
"""

import csv
import html
import io
import re
from dataclasses import dataclass, field
from urllib.parse import urlparse
from datetime import UTC, datetime, timedelta

import httpx

from app.models.enums import Difficulty, Platform

UA = "Mozilla/5.0 (compatible; GrindsetBot/0.1)"
TIMEOUT = httpx.Timeout(30.0)


@dataclass
class ParsedLink:
    platform: Platform
    url: str  # canonical
    external_id: str | None
    slug_title: str | None  # best-effort title from the URL


@dataclass
class ProblemMeta:
    title: str
    platform: Platform
    url: str
    external_id: str | None = None
    difficulty: Difficulty | None = None
    rating: int | None = None
    tags: list[str] = field(default_factory=list)
    paid: bool = False
    popularity: int = 0
    number: int | None = None  # LeetCode frontend question id


class UnsupportedLink(ValueError):
    pass


def _title_from_slug(slug: str) -> str:
    slug = re.sub(r"[-_]?\d{3,}$", "", slug)  # GFG/Code360 append numeric ids ("coin-change2448")
    words = [w for w in re.split(r"[-_]+", slug) if w]
    return " ".join(w.capitalize() if not w.isupper() else w for w in words)


def parse_problem_url(raw: str) -> ParsedLink:
    raw = raw.strip()
    if not re.match(r"^https?://", raw, re.I):
        raw = "https://" + raw
    u = urlparse(raw)
    host = (u.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    parts = [p for p in u.path.split("/") if p]

    def seg(i: int) -> str | None:
        return parts[i] if len(parts) > i else None

    if host == "leetcode.com" or host == "leetcode.cn":
        if seg(0) == "problems" and seg(1):
            slug = seg(1).lower()  # type: ignore[union-attr]
            return ParsedLink(Platform.leetcode, f"https://leetcode.com/problems/{slug}/", slug, _title_from_slug(slug))

    if host == "codeforces.com":
        cid = idx = None
        if seg(0) == "problemset" and seg(1) == "problem":
            cid, idx = seg(2), seg(3)
        elif seg(0) in ("contest", "gym") and seg(2) == "problem":
            cid, idx = seg(1), seg(3)
        if cid and idx and cid.isdigit():
            idx = idx.upper()
            return ParsedLink(Platform.codeforces, f"https://codeforces.com/problemset/problem/{cid}/{idx}", f"{cid}{idx}", None)

    if host == "cses.fi" and seg(0) == "problemset" and seg(1) == "task" and (seg(2) or "").isdigit():
        tid = seg(2)
        return ParsedLink(Platform.cses, f"https://cses.fi/problemset/task/{tid}", tid, None)

    if host in ("geeksforgeeks.org", "practice.geeksforgeeks.org") and "problems" in parts:
        slug = parts[parts.index("problems") + 1] if len(parts) > parts.index("problems") + 1 else None
        if slug:
            slug = slug.lower()
            return ParsedLink(Platform.gfg, f"https://www.geeksforgeeks.org/problems/{slug}/1", slug, _title_from_slug(slug))

    if host in ("naukri.com", "codingninjas.com") and "problems" in parts:
        i = parts.index("problems")
        slug = seg(i + 1)
        if slug:
            slug = slug.lower()
            return ParsedLink(Platform.codingninjas, f"https://www.naukri.com/code360/problems/{slug}", slug, _title_from_slug(slug))

    if host == "interviewbit.com" and seg(0) == "problems" and seg(1):
        slug = seg(1).lower()  # type: ignore[union-attr]
        return ParsedLink(Platform.interviewbit, f"https://www.interviewbit.com/problems/{slug}/", slug, _title_from_slug(slug))

    if host == "codechef.com" and "problems" in parts:
        code = seg(parts.index("problems") + 1)
        if code:
            code = code.upper()
            return ParsedLink(Platform.codechef, f"https://www.codechef.com/problems/{code}", code, None)

    if host == "hackerrank.com" and seg(0) == "challenges" and seg(1):
        slug = seg(1).lower()  # type: ignore[union-attr]
        return ParsedLink(Platform.hackerrank, f"https://www.hackerrank.com/challenges/{slug}/problem", slug, _title_from_slug(slug))

    if host == "atcoder.jp" and seg(0) == "contests" and seg(2) == "tasks" and seg(3):
        task = seg(3).lower()  # type: ignore[union-attr]
        return ParsedLink(Platform.atcoder, f"https://atcoder.jp/contests/{seg(1)}/tasks/{task}", task, None)

    raise UnsupportedLink(
        "That link isn't from a supported platform (LeetCode, Codeforces, CSES, GFG, Code360, InterviewBit, CodeChef, HackerRank, AtCoder)"
    )


def normalise_title(title: str) -> str:
    """Key used for cross-platform duplicate detection."""
    t = title.lower().replace("&", " and ")
    t = re.sub(r"[^a-z0-9]+", " ", t)
    t = re.sub(r"\b(the|a|an|problem|of)\b", " ", t)
    return " ".join(t.split())


# ---------------- LeetCode ----------------
LC_GRAPHQL = "https://leetcode.com/graphql"
_LC_HEADERS = {"user-agent": UA, "referer": "https://leetcode.com/problemset/", "content-type": "application/json"}

_LC_LIST_QUERY = """
query q($skip: Int, $limit: Int) {
  questionList(categorySlug: "", limit: $limit, skip: $skip, filters: {}) {
    total: totalNum
    data { frontendQuestionId: questionFrontendId title titleSlug difficulty acRate isPaidOnly topicTags { slug } }
  }
}"""

_LC_ONE_QUERY = """
query q($slug: String!) {
  question(titleSlug: $slug) { questionFrontendId title titleSlug difficulty isPaidOnly topicTags { slug } }
}"""

_LC_DIFF = {"Easy": Difficulty.easy, "Medium": Difficulty.medium, "Hard": Difficulty.hard}


def _lc_meta(q: dict) -> ProblemMeta:
    return ProblemMeta(
        title=q["title"],
        platform=Platform.leetcode,
        url=f"https://leetcode.com/problems/{q['titleSlug']}/",
        external_id=q["titleSlug"],
        difficulty=_LC_DIFF.get(q.get("difficulty") or ""),
        tags=[t["slug"] for t in q.get("topicTags") or []],
        paid=bool(q.get("isPaidOnly")),
        number=int(q["frontendQuestionId"]) if str(q.get("frontendQuestionId", "")).isdigit() else None,
    )


def fetch_leetcode_all(client: httpx.Client | None = None, page: int = 500) -> list[ProblemMeta]:
    c = client or httpx.Client(timeout=TIMEOUT, headers=_LC_HEADERS)
    out: list[ProblemMeta] = []
    skip = 0
    while True:
        r = c.post(LC_GRAPHQL, json={"query": _LC_LIST_QUERY, "variables": {"skip": skip, "limit": page}})
        r.raise_for_status()
        data = r.json()["data"]["questionList"]
        rows = data["data"] or []
        out.extend(_lc_meta(q) for q in rows)
        skip += len(rows)
        if not rows or skip >= data["total"]:
            break
    return out


def fetch_leetcode_one(slug: str) -> ProblemMeta | None:
    with httpx.Client(timeout=TIMEOUT, headers=_LC_HEADERS) as c:
        r = c.post(LC_GRAPHQL, json={"query": _LC_ONE_QUERY, "variables": {"slug": slug}})
        r.raise_for_status()
        q = (r.json().get("data") or {}).get("question")
        return _lc_meta(q) if q else None


_LC_PLAN_QUERY = """
query q($slug: String!) {
  studyPlanV2Detail(planSlug: $slug) { name planSubGroups { name questions { titleSlug } } }
}"""


def fetch_leetcode_study_plan(plan_slug: str) -> tuple[str, list[tuple[str, list[str]]]]:
    """Official LeetCode study plan: (name, [(group name, [question slugs])])."""
    headers = {**_LC_HEADERS, "referer": f"https://leetcode.com/studyplan/{plan_slug}/"}
    r = httpx.post(LC_GRAPHQL, json={"query": _LC_PLAN_QUERY, "variables": {"slug": plan_slug}}, headers=headers, timeout=TIMEOUT)
    r.raise_for_status()
    plan = r.json()["data"]["studyPlanV2Detail"]
    return plan["name"], [(g["name"], [q["titleSlug"] for q in g["questions"]]) for g in plan["planSubGroups"]]


# ---------------- Codeforces ----------------
def cf_difficulty(rating: int | None) -> Difficulty | None:
    if rating is None:
        return None
    if rating <= 1200:
        return Difficulty.easy
    if rating <= 1800:
        return Difficulty.medium
    return Difficulty.hard


def fetch_codeforces_all(max_rating: int = 2200) -> list[ProblemMeta]:
    r = httpx.get("https://codeforces.com/api/problemset.problems", timeout=TIMEOUT, headers={"user-agent": UA})
    r.raise_for_status()
    res = r.json()["result"]
    solved = {(s["contestId"], s["index"]): s.get("solvedCount", 0) for s in res["problemStatistics"]}
    out: list[ProblemMeta] = []
    for p in res["problems"]:
        rating = p.get("rating")
        if rating is None or rating > max_rating or "contestId" not in p or "*special" in p.get("tags", []):
            continue
        cid, idx = p["contestId"], p["index"]
        out.append(
            ProblemMeta(
                title=p["name"],
                platform=Platform.codeforces,
                url=f"https://codeforces.com/problemset/problem/{cid}/{idx}",
                external_id=f"{cid}{idx}",
                difficulty=cf_difficulty(rating),
                rating=rating,
                tags=p.get("tags", []),
                popularity=solved.get((cid, idx), 0),
            )
        )
    return out


def fetch_codeforces_one(contest_id: str, index: str) -> ProblemMeta | None:
    return next((m for m in fetch_codeforces_contest_problems(contest_id) if m.external_id.upper() == f"{contest_id}{index}".upper()), None)


# ---------------- CSES ----------------
def fetch_cses() -> list[tuple[str, ProblemMeta]]:
    """Returns (section name, problem) in problem-set order."""
    r = httpx.get("https://cses.fi/problemset/", timeout=TIMEOUT, headers={"user-agent": UA})
    r.raise_for_status()
    out: list[tuple[str, ProblemMeta]] = []
    # Sections are <h2>Name</h2> followed by a list of task links.
    for sec in re.finditer(r"<h2>(.*?)</h2>(.*?)(?=<h2>|$)", r.text, re.S):
        name = html.unescape(sec.group(1)).strip()
        if name == "General":
            continue
        for m in re.finditer(r'href="/problemset/task/(\d+)/?"[^>]*>([^<]+)</a>', sec.group(2)):
            tid, title = m.group(1), html.unescape(m.group(2)).strip()
            out.append((name, ProblemMeta(title=title, platform=Platform.cses, url=f"https://cses.fi/problemset/task/{tid}", external_id=tid)))
    return out


# ---------------- company tags ----------------
COMPANY_DATASET = "https://raw.githubusercontent.com/krishnadey30/LeetCode-Questions-CompanyWise/master/{prefix}_alltime.csv"


def fetch_company_problems(prefix: str) -> list[tuple[str, float]]:
    """(leetcode slug, frequency) for one company. Empty list if the company isn't in the dataset."""
    r = httpx.get(COMPANY_DATASET.format(prefix=prefix), timeout=TIMEOUT, headers={"user-agent": UA})
    if r.status_code != 200:
        return []
    out = []
    for row in csv.DictReader(io.StringIO(r.text)):
        link = (row.get("Leetcode Question Link") or "").strip()
        m = re.search(r"leetcode\.com/problems/([^/?#]+)", link)
        if not m:
            continue
        try:
            freq = float(row.get("Frequency") or 0)
        except ValueError:
            freq = 0.0
        out.append((m.group(1).lower(), freq))
    return out


def cses_task_url(task_id: str) -> str:
    return f"https://cses.fi/problemset/task/{task_id}"


def fetch_cses_task(task_id: str) -> str:
    """HTML of one task page (statement is CC BY-NC-SA 4.0)."""
    r = httpx.get(cses_task_url(task_id), timeout=TIMEOUT, headers={"user-agent": UA})
    r.raise_for_status()
    return r.text


# ---------------- contest calendar ----------------
CONTEST_LOOKBACK = timedelta(days=14)


def _get_json(url: str, **params) -> dict:  # noqa: ANN003
    r = httpx.get(url, params=params or None, timeout=httpx.Timeout(20.0, connect=8.0), headers={"user-agent": UA})
    r.raise_for_status()
    return r.json()


def fetch_codeforces_contests() -> list[dict]:
    cutoff = datetime.now(UTC) - CONTEST_LOOKBACK
    out = []
    for c in _get_json("https://codeforces.com/api/contest.list")["result"]:
        if "startTimeSeconds" not in c:
            continue
        start = datetime.fromtimestamp(c["startTimeSeconds"], UTC)
        if start >= cutoff:
            page = "contests" if c.get("phase") == "BEFORE" else "contest"
            out.append({"external_id": str(c["id"]), "name": c["name"], "start": start, "duration": c["durationSeconds"],
                        "url": f"https://codeforces.com/{page}/{c['id']}"})
    return out


def fetch_leetcode_contests() -> list[dict]:
    """The next weekly and biweekly contests."""
    r = httpx.post(LC_GRAPHQL, json={"query": "{ topTwoContests { title titleSlug startTime duration } }"},
                   headers={**_LC_HEADERS, "referer": "https://leetcode.com/contest/"}, timeout=httpx.Timeout(20.0, connect=8.0))
    r.raise_for_status()
    return [
        {"external_id": c["titleSlug"], "name": c["title"], "start": datetime.fromtimestamp(c["startTime"], UTC),
         "duration": c["duration"], "url": f"https://leetcode.com/contest/{c['titleSlug']}/"}
        for c in r.json()["data"]["topTwoContests"]
    ]


def fetch_codechef_contests() -> list[dict]:
    data = _get_json("https://www.codechef.com/api/list/contests/all")
    out = []
    for c in [*data.get("present_contests", []), *data.get("future_contests", [])]:
        out.append({"external_id": c["contest_code"], "name": c["contest_name"],
                    "start": datetime.fromisoformat(c["contest_start_date_iso"]).astimezone(UTC),
                    "duration": int(c["contest_duration"]) * 60, "url": f"https://www.codechef.com/{c['contest_code']}"})
    return out


def fetch_codeforces_contest_problems(contest_id: str) -> list[ProblemMeta]:
    """One contest's problems, from the public problemset (contest.standings no longer allows small requests)."""
    out = []
    for p in _get_json("https://codeforces.com/api/problemset.problems")["result"]["problems"]:
        if str(p.get("contestId")) != str(contest_id):
            continue
        rating = p.get("rating")
        out.append(ProblemMeta(title=p["name"], platform=Platform.codeforces,
                               url=f"https://codeforces.com/problemset/problem/{contest_id}/{p['index']}",
                               external_id=f"{contest_id}{p['index']}", difficulty=cf_difficulty(rating), rating=rating, tags=p.get("tags", [])))
    return sorted(out, key=lambda m: m.external_id)


def fetch_codeforces_accepted(contest_id: str, handle: str) -> set[str]:
    """External ids (e.g. "1520A") the handle has solved in that contest, during or after it."""
    data = _get_json("https://codeforces.com/api/contest.status", contestId=contest_id, handle=handle)
    return {f"{contest_id}{s['problem']['index']}" for s in data["result"] if s.get("verdict") == "OK"}
