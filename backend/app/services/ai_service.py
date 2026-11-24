"""The ONE place AI is called from (spec §8): swap Gemini for LangChain or another provider here.

Provider: Google Gemini (free tier) via REST, JSON output constrained by a response schema.
Without GEMINI_API_KEY every function falls back to a deterministic local heuristic, so the
features keep working offline; results say which engine produced them.
Every call is logged in ai_requests (also used for the per-user daily limit).
"""

import json
import logging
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
    t0 = time.time()
    engine, err = "local", None
    if enabled():
        _check_quota(db, user_id)
        try:
            out = _gemini_json(prompt, schema)
            engine = engine_name(_last_model)
        except AiUnavailable as e:
            log.warning("AI fallback (%s): %s", kind.value, e)
            err = str(e)[:500]
            out = fallback()
    else:
        out = fallback()
    db.add(AiRequest(user_id=user_id, kind=kind, problem_id=problem_id, input=inp, output=out, provider=engine, latency_ms=int((time.time() - t0) * 1000), error=err))
    db.commit()
    return out, engine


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
