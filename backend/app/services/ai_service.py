"""The ONE place AI is called from (spec §8): swap Gemini for LangChain or another provider here.

Provider: Google Gemini (free tier) via REST, JSON output constrained by a response schema.
Without GEMINI_API_KEY every function falls back to a deterministic local heuristic, so the
features keep working offline; results say which engine produced them.
Every call is logged in ai_requests (also used for the per-user daily limit).
"""

import json
import logging
import random
import re
import time
import uuid
from datetime import timedelta
from typing import Any

import httpx
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import utcnow
from app.models import AiRequest
from app.models.enums import AiRequestKind, MistakeCategory

log = logging.getLogger("grindset.ai")
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def enabled() -> bool:
    return bool(settings.gemini_api_key)


def engine_name(model: str | None = None) -> str:
    return f"gemini:{model or settings.gemini_model}" if enabled() else "local"


class AiUnavailable(Exception):
    pass


def _check_quota(db: Session, user_id: uuid.UUID) -> None:
    since = utcnow() - timedelta(days=1)
    used = db.scalar(select(func.count()).where(AiRequest.user_id == user_id, AiRequest.created_at >= since, AiRequest.provider != "local")) or 0
    if used >= settings.ai_daily_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Daily AI limit reached ({settings.ai_daily_limit}). Resets in 24h.")


_last_model: str | None = None  # model that answered the last successful call


def _gemini_once(model: str, body: dict[str, Any]) -> dict[str, Any]:
    try:
        r = httpx.post(GEMINI_URL.format(model=model), params={"key": settings.gemini_api_key}, json=body, timeout=httpx.Timeout(40.0, connect=10.0))
    except httpx.HTTPError as e:
        raise AiUnavailable(f"{model}: {type(e).__name__}") from e
    if r.status_code != 200:
        raise AiUnavailable(f"{model}: Gemini {r.status_code}: {r.text[:160]}")
    try:
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)
    except (KeyError, IndexError, json.JSONDecodeError) as e:
        raise AiUnavailable(f"{model}: unexpected response ({e})") from e


def _gemini_json(prompt: str, schema: dict[str, Any], temperature: float = 0.4) -> dict[str, Any]:
    """Tries the main model, then the fallbacks; retries once on 'busy' (429/503/timeout). Bounded to ~2 min worst case."""
    global _last_model
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature, "responseMimeType": "application/json", "responseSchema": schema},
    }
    errors: list[str] = []
    for model in dict.fromkeys([settings.gemini_model, *settings.gemini_fallback_models]):
        for attempt in range(2):
            try:
                out = _gemini_once(model, body)
                _last_model = model
                return out
            except AiUnavailable as e:
                msg = str(e)
                errors.append(msg)
                busy = any(c in msg for c in ("429", "503", "Timeout", "timed out", "ReadTimeout"))
                if busy and attempt == 0:
                    time.sleep(1.5)
                    continue
                break  # 404 / 400 / second failure: try the next model
    raise AiUnavailable(" | ".join(errors)[:500])


def _call(db: Session, user_id: uuid.UUID, kind: AiRequestKind, inp: dict, prompt: str, schema: dict, fallback, problem_id=None) -> tuple[dict, str]:  # noqa: ANN001
    """Runs Gemini (or the local fallback), logs it, returns (output, engine)."""
    out, engine, _ = _run(db, user_id, kind, inp, prompt, schema, fallback, problem_id)
    return out, engine


def _run(db: Session, user_id: uuid.UUID, kind: AiRequestKind, inp: dict, prompt: str, schema: dict, fallback, problem_id=None, clean=None) -> tuple[dict, str, uuid.UUID]:  # noqa: ANN001
    """Like _call, plus: `clean` validates the model output (raise AiUnavailable to fall back); also returns the log row id."""
    t0 = time.time()
    engine, err = "local", None
    if enabled():
        _check_quota(db, user_id)
        try:
            out = _gemini_json(prompt, schema)
            if clean:
                out = clean(out)
            engine = engine_name(_last_model)
        except AiUnavailable as e:
            log.warning("AI fallback (%s): %s", kind.value, e)
            err = str(e)[:500]
            out = fallback()
    else:
        out = fallback()
    row = AiRequest(user_id=user_id, kind=kind, problem_id=problem_id, input=inp, output=out, provider=engine, latency_ms=int((time.time() - t0) * 1000), error=err)
    db.add(row)
    db.commit()
    return out, engine, row.id


# =====================================================================
# Note conversion: Hinglish rough note -> structured friendly note
# =====================================================================
NOTE_SCHEMA = {
    "type": "object",
    "properties": {
        "pehle_kya_socho": {"type": "string", "description": "The clue: what in the problem should trigger the idea"},
        "pattern": {"type": "string"},
        "approach": {
            "type": "object",
            "properties": {"brute": {"type": "string"}, "better": {"type": "string"}, "optimal": {"type": "string"}},
            "required": ["brute", "better", "optimal"],
        },
        "galti_mat_karna": {"type": "array", "items": {"type": "string"}},
        "complexity": {"type": "string"},
        "similar": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["pehle_kya_socho", "pattern", "approach", "galti_mat_karna", "complexity", "similar"],
}

NOTE_PROMPT = """You are a friendly DSA mentor for Indian students. Turn this rough note into a short,
structured revision note. Write in simple Hinglish (Roman script, the way Indian students talk),
keeping technical terms in English. Be concise: each field 1-3 short sentences.
Use only what the note says or what is standard for this problem; if a part isn't in the note,
fill it briefly from your knowledge of the problem. "galti_mat_karna" = concrete mistakes to avoid
(2-4 bullets). "similar" = 2-4 well-known similar problem names.

Problem: {title}
Rough note:
\"\"\"{raw}\"\"\"
"""

_SECTION_HINTS = {
    "pehle_kya_socho": r"(pehle|clue|observation|socho|notice|hint|idea)",
    "pattern": r"(pattern|technique|approach type|category)",
    "brute": r"(brute|naive|n\^?2|o\(n\^2\))",
    "better": r"(better|improve|optimi[sz]ed? a bit)",
    "optimal": r"(optimal|best|final|o\(n\)|o\(log)",
    "galti": r"(galti|mistake|dhyan|careful|edge|bug|wrong|mat karna|avoid|overflow|off.by.one)",
    "complexity": r"(complexity|time|space|o\()",
    "similar": r"(similar|related|same as|like )",
}
_PATTERN_WORDS = [
    "hashmap", "hash map", "hashset", "two pointers", "sliding window", "binary search", "prefix sum", "hashing", "hash map", "monotonic stack", "stack",
    "heap", "priority queue", "bfs", "dfs", "dijkstra", "union find", "dsu", "topological", "dynamic programming", "dp",
    "greedy", "backtracking", "recursion", "trie", "bit manipulation", "segment tree", "kadane", "intervals",
]


_LABEL = re.compile(
    r"^(pehle\s+(kya\s+)?socho|clue|observation|idea|pattern|brute(\s*force)?|naive|better|optimal|best|final|"
    r"galti\s+mat\s+karna|galti|mistakes?|dhyan\s+rakhna|careful|edge\s+cases?|complexity|similar|related)\s*[:\-=]\s*",
    re.I,
)


_ROMAN = {"ii", "iii", "iv", "vi", "vii"}


def _title(name: str) -> str:
    """'two sum ii' -> 'Two Sum II'."""
    return " ".join(w.upper() if w.lower() in _ROMAN else w[:1].upper() + w[1:] for w in name.strip().split())


def _strip_label(line: str) -> str:
    """'brute: do loops' -> 'do loops' (case kept: the text may start with code like dp[x])."""
    return _LABEL.sub("", line, count=1).strip() or line


def _local_note(raw: str) -> dict:
    """Heuristic structuring: assign each line of the rough note to the section it sounds like."""
    lines = [l.strip(" -•*\t") for l in re.split(r"[\n]+|(?<=[.!?])\s+", raw) if l.strip(" -•*\t")]
    out: dict[str, Any] = {"pehle_kya_socho": "", "pattern": "", "approach": {"brute": "", "better": "", "optimal": ""}, "galti_mat_karna": [], "complexity": "", "similar": []}
    unplaced: list[str] = []
    for line in lines:
        low = line.lower()
        text = _strip_label(line)
        if re.search(_SECTION_HINTS["galti"], low):
            out["galti_mat_karna"].append(text)
        elif re.search(_SECTION_HINTS["brute"], low):
            out["approach"]["brute"] += (" " if out["approach"]["brute"] else "") + text
        elif re.search(_SECTION_HINTS["better"], low):
            out["approach"]["better"] += (" " if out["approach"]["better"] else "") + text
        elif re.search(_SECTION_HINTS["optimal"], low) and not re.search(r"^(time|space)", low):
            out["approach"]["optimal"] += (" " if out["approach"]["optimal"] else "") + text
        elif re.search(_SECTION_HINTS["complexity"], low):
            out["complexity"] += (" " if out["complexity"] else "") + text
        elif re.search(_SECTION_HINTS["similar"], low):
            out["similar"].extend(_title(s) for s in re.split(r",|;|/|\band\b", text) if s.strip())
        elif re.search(_SECTION_HINTS["pehle_kya_socho"], low):
            out["pehle_kya_socho"] += (" " if out["pehle_kya_socho"] else "") + text
        else:
            unplaced.append(line)
    found = [w for w in _PATTERN_WORDS if w in raw.lower()]
    canon = {"hashmap": "Hashing", "hash map": "Hashing", "hashset": "Hashing", "dp": "DP", "dsu": "DSU", "bfs": "BFS", "dfs": "DFS"}
    out["pattern"] = ", ".join(dict.fromkeys(canon.get(w, w.title()) for w in found[:4]))
    if not out["pehle_kya_socho"] and unplaced:
        out["pehle_kya_socho"] = unplaced.pop(0)
    if not out["approach"]["optimal"] and unplaced:
        out["approach"]["optimal"] = " ".join(unplaced)
    return out


def convert_note(db: Session, user_id: uuid.UUID, raw: str, title: str | None, problem_id=None) -> tuple[dict, str]:  # noqa: ANN001
    return _call(
        db, user_id, AiRequestKind.note_convert, {"raw": raw[:4000], "title": title},
        NOTE_PROMPT.format(title=title or "(not linked to a problem)", raw=raw[:6000]), NOTE_SCHEMA,
        lambda: _local_note(raw), problem_id,
    )


# =====================================================================
# Cheat sheet: all notes of a topic -> one revision page (markdown)
# =====================================================================
SHEET_SCHEMA = {"type": "object", "properties": {"markdown": {"type": "string"}}, "required": ["markdown"]}
SHEET_PROMPT = """Make a one-page revision cheat sheet for the topic "{topic}" from these personal notes.
Write in simple Hinglish with technical terms in English, as Markdown:
## Kab use kare (signals in the problem)
## Core templates / patterns (short bullets, tiny pseudo-code only if essential)
## Galti mat karna (the student's own repeated mistakes first)
## Problems from my notes (one line each: name, the key trick)
Keep it under 400 words.

Notes:
{notes}
"""


def _local_sheet(topic: str, notes: list[dict]) -> dict:
    lines = [f"# {topic} cheat sheet", "", "## Patterns from my notes"]
    pats = sorted({n["structured"].get("pattern", "") for n in notes if n.get("structured") and n["structured"].get("pattern")})
    lines += [f"- {p}" for p in pats] or ["- (convert a few notes to see patterns here)"]
    lines += ["", "## Galti mat karna"]
    for n in notes:
        for g in (n.get("structured") or {}).get("galti_mat_karna", []):
            lines.append(f"- {g}" + (f"  _({n['title']})_" if n.get("title") else ""))
    lines += ["", "## Problems"]
    for n in notes:
        s = n.get("structured") or {}
        clue = s.get("pehle_kya_socho") or n["raw"][:120]
        lines.append(f"- **{n.get('title') or 'Untitled'}**: {clue}")
    return {"markdown": "\n".join(lines)}


def cheat_sheet(db: Session, user_id: uuid.UUID, topic: str, notes: list[dict]) -> tuple[dict, str]:
    compact = "\n\n".join(f"### {n.get('title') or 'Untitled'}\n{json.dumps(n.get('structured') or {'raw': n['raw']}, ensure_ascii=False)[:1500]}" for n in notes[:40])
    return _call(db, user_id, AiRequestKind.cheat_sheet, {"topic": topic, "notes": len(notes)}, SHEET_PROMPT.format(topic=topic, notes=compact), SHEET_SCHEMA, lambda: _local_sheet(topic, notes))


# =====================================================================
# Mistake classifier: failed run -> category
# =====================================================================
MISTAKE_SCHEMA = {
    "type": "object",
    "properties": {
        "category": {"type": "string", "enum": [c.value for c in MistakeCategory]},
        "explanation": {"type": "string", "description": "One Hinglish sentence: the likely bug, without giving the full fix"},
    },
    "required": ["category", "explanation"],
}
MISTAKE_PROMPT = """Classify the most likely mistake in this failed solution attempt into exactly one category:
off_by_one, overflow, wrong_pattern, edge_case, tle, other. Then explain the likely bug in one short Hinglish
sentence (don't paste the corrected code).

Problem: {title}
Language: {language}
Verdict: {status}
Error output: {err}
Input: {stdin}
Expected: {expected}
Got: {stdout}
Code:
{code}
"""


def classify_text(text: str) -> MistakeCategory:
    """Keyword classifier used for note bullets and as the offline fallback."""
    t = text.lower()
    if re.search(r"time limit|tle|too slow|n\^2|o\(n\^?2\)|nested loop", t):
        return MistakeCategory.tle
    if re.search(r"overflow|long long|int64|1e9|10\^9|mod |modulo|sigfpe|integer too large", t):
        return MistakeCategory.overflow
    if re.search(r"off.by.one|<=|< n|n-1|index|boundary|out of (range|bounds)|i\+1|sigsegv", t):
        return MistakeCategory.off_by_one
    if re.search(r"edge|empty|single|n ?= ?1|zero|negative|duplicate|null|corner", t):
        return MistakeCategory.edge_case
    if re.search(r"wrong (approach|pattern)|greedy fails|should be dp|pattern", t):
        return MistakeCategory.wrong_pattern
    return MistakeCategory.other


def classify_failure(db: Session, user_id: uuid.UUID, *, title: str | None, language: str, status_text: str, code: str, stdin: str | None,
                     expected: str | None, stdout: str | None, err: str | None, problem_id=None) -> tuple[dict, str]:  # noqa: ANN001
    def fallback() -> dict:
        if "time limit" in status_text.lower():
            cat = MistakeCategory.tle
        else:
            cat = classify_text(f"{status_text} {err or ''}")
            if cat == MistakeCategory.other and status_text.lower().startswith("wrong"):
                cat = MistakeCategory.edge_case
        return {"category": cat.value, "explanation": f"{status_text}: output check karo, especially edge cases aur boundaries."}

    prompt = MISTAKE_PROMPT.format(title=title or "?", language=language, status=status_text, err=(err or "")[:1500], stdin=(stdin or "")[:500],
                                   expected=(expected or "")[:500], stdout=(stdout or "")[:500], code=code[:6000])
    return _call(db, user_id, AiRequestKind.mistake_classify, {"status": status_text, "language": language}, prompt, MISTAKE_SCHEMA, fallback, problem_id)


# =====================================================================
# Bug Hunt: plant 1-2 small bugs in the user's own solution
# =====================================================================
BUG_SCHEMA = {
    "type": "object",
    "properties": {
        "bugs": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "line": {"type": "integer", "description": "1-based line number to replace"},
                    "buggy_line": {"type": "string", "description": "The whole replacement line"},
                    "explanation": {"type": "string", "description": "One Hinglish sentence: why this breaks"},
                },
                "required": ["line", "buggy_line", "explanation"],
            },
        }
    },
    "required": ["bugs"],
}
BUG_PROMPT = """Plant exactly {count} subtle bug(s) in this correct {language} solution so a student can practise debugging.
Each bug changes exactly ONE existing line (off-by-one, wrong comparison, wrong update, wrong initial value,
missing edge-case handling). The code must still compile. Don't add comments that reveal the bug, don't rename
things, don't change more than the one line per bug. Line numbers are shown before each line.

Problem: {title}
Code:
{numbered}
"""

# (pattern, replacement, why) for the offline mutator; only the first match on a line is changed.
_MUTATIONS: list[tuple[str, str, str]] = [
    (r"<=", "<", "<= ki jagah < : last element chhoot jata hai."),
    (r"(?<![<\-=])<(?![<=])(?=\s*[\w(])", "<=", "< ki jagah <= : ek step zyada (out of bounds)."),
    (r">=", ">", ">= ki jagah > : equal wala case miss hota hai."),
    (r"(?<![->=])>(?![>=])(?=\s*[\w(])", ">=", "> ki jagah >= : equal case galat side chala jata hai."),
    (r"\+\s*1\b", "- 1", "+1 ulta ho gaya: index / count off by one."),
    (r"-\s*1\b", "+ 1", "-1 ulta ho gaya: index / count off by one."),
    (r"&&", "||", "dono conditions chahiye thi (AND), OR nahi."),
    (r"\|\|", "&&", "koi ek condition kaafi thi (OR), AND nahi."),
    (r"\band\b", "or", "dono conditions chahiye thi (and), or nahi."),
    (r"\bor\b", "and", "koi ek condition kaafi thi (or), and nahi."),
    (r"\bmax(?=\s*\()", "min", "max chahiye tha, min nahi."),
    (r"\bmin(?=\s*\()", "max", "min chahiye tha, max nahi."),
    (r"\+=", "-=", "add karna tha, subtract nahi."),
    (r"\+\+", "--", "pointer / counter ulti direction me ja raha hai."),
    (r"==", "!=", "equality check ulta ho gaya."),
]


def _local_bugs(code: str, count: int, rng: random.Random) -> dict:
    options: list[tuple[int, str, str]] = []
    for i, line in enumerate(code.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith(("#", "//", "/*", "*", "import ", "from ", "using ", "package ")):
            continue
        if re.search(r"\b(vector|map|set|pair|priority_queue|List|Map|Set|ArrayList|HashMap|unordered_\w+)\s*<", line):
            continue  # generics: < > aren't comparisons
        for pattern, repl, why in _MUTATIONS:
            mutated, n = re.subn(pattern, repl, line, count=1)
            if n:
                options.append((i, mutated, why))
    rng.shuffle(options)
    bugs: list[dict] = []
    for line, mutated, why in options:
        if all(abs(line - b["line"]) > 1 for b in bugs):
            bugs.append({"line": line, "buggy_line": mutated, "explanation": why})
        if len(bugs) == count:
            break
    return {"bugs": bugs}


def plant_bugs(db: Session, user_id: uuid.UUID, *, code: str, language: str, title: str, problem_id=None,  # noqa: ANN001
               rng: random.Random | None = None) -> tuple[list[dict], str, uuid.UUID]:
    """Returns (bugs, engine, request_id). Each bug: {line, buggy_line, explanation}. Empty if none could be planted."""
    rng = rng or random.Random()
    lines = code.splitlines()
    count = 2 if len(lines) >= 18 else 1

    def clean(out: dict) -> dict:
        bugs: dict[int, dict] = {}
        for b in out.get("bugs") or []:
            n, new = b.get("line"), str(b.get("buggy_line") or "").strip()
            if not isinstance(n, int) or not 1 <= n <= len(lines) or not new or "\n" in new or new == lines[n - 1].strip():
                continue
            indent = lines[n - 1][: len(lines[n - 1]) - len(lines[n - 1].lstrip())]
            bugs[n] = {"line": n, "buggy_line": indent + new, "explanation": str(b.get("explanation") or "")[:400]}
        if not bugs:
            raise AiUnavailable("no usable bugs in response")
        return {"bugs": [bugs[n] for n in sorted(bugs)][:2]}

    numbered = "\n".join(f"{i}| {line}" for i, line in enumerate(lines, start=1))
    out, engine, request_id = _run(
        db, user_id, AiRequestKind.bug_hunt, {"language": language, "lines": len(lines)},
        BUG_PROMPT.format(count=count, language=language, title=title, numbered=numbered[:8000]), BUG_SCHEMA,
        lambda: _local_bugs(code, count, rng), problem_id, clean,
    )
    return sorted(out["bugs"], key=lambda b: b["line"]), engine, request_id
