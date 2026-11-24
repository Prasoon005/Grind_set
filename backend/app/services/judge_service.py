"""Module 3: code execution via Judge0 (server-side only, spec §8).

Default: the free public Judge0 CE instance (https://ce.judge0.com, no key, rate limited).
Set JUDGE0_URL to a self-hosted instance, or JUDGE0_URL=https://judge0-ce.p.rapidapi.com +
JUDGE0_RAPIDAPI_KEY for RapidAPI.
"""

import logging
import time

import httpx

from app.core.config import settings
from app.models.enums import Language

log = logging.getLogger("grindset.judge")

# Preferred Judge0 language ids, newest first (resolved against /languages once).
PREFERRED = {
    Language.cpp: [105, 54, 53, 52],  # GCC 14.1, 9.2, 8.3, 7.4
    Language.java: [91, 62],  # JDK 17, OpenJDK 13
    Language.python: [100, 92, 109, 71],  # Python 3.12, 3.11, 3.13, 3.8
}
_resolved: dict[Language, tuple[int, str]] = {}
_resolved_at = 0.0

# Judge0 status ids
ACCEPTED, WRONG_ANSWER, TLE, COMPILE_ERROR = 3, 4, 5, 6
RUNTIME_ERRORS = range(7, 13)


class JudgeError(Exception):
    pass


def _headers() -> dict[str, str]:
    h = {"content-type": "application/json"}
    if settings.judge0_rapidapi_key:
        h["X-RapidAPI-Key"] = settings.judge0_rapidapi_key
        h["X-RapidAPI-Host"] = httpx.URL(settings.judge0_url).host
    return h


def languages() -> dict[Language, tuple[int, str]]:
    """(judge0 id, display name) per language; cached for an hour."""
    global _resolved_at
    if _resolved and time.time() - _resolved_at < 3600:
        return _resolved
    try:
        r = httpx.get(f"{settings.judge0_url}/languages", headers=_headers(), timeout=15)
        r.raise_for_status()
        available = {l["id"]: l["name"] for l in r.json()}
    except httpx.HTTPError as e:
        if _resolved:
            return _resolved
        raise JudgeError(f"Code runner unreachable: {e}") from e
    for lang, ids in PREFERRED.items():
        for i in ids:
            if i in available:
                _resolved[lang] = (i, available[i])
                break
    _resolved_at = time.time()
    return _resolved


def _normalise(s: str | None) -> str:
    return "\n".join(line.rstrip() for line in (s or "").strip().splitlines())


def run(language: Language, code: str, stdin: str | None, expected: str | None) -> dict:
    """Runs code once. If `expected` is given, a mismatch is reported as Wrong Answer."""
    langs = languages()
    if language not in langs:
        raise JudgeError(f"{language.value} isn't available on the code runner")
    lang_id, lang_name = langs[language]
    payload = {
        "source_code": code,
        "language_id": lang_id,
        "stdin": stdin or "",
        "cpu_time_limit": 5,
        "wall_time_limit": 10,
        "memory_limit": 256000,
    }
    try:
        r = httpx.post(
            f"{settings.judge0_url}/submissions",
            params={"base64_encoded": "false", "wait": "true"},
            json=payload,
            headers=_headers(),
            timeout=40,
        )
    except httpx.HTTPError as e:
        raise JudgeError(f"Code runner unreachable: {e}") from e
    if r.status_code == 429:
        raise JudgeError("The free code runner is busy (rate limit). Try again in a few seconds.")
    if r.status_code >= 400:
        raise JudgeError(f"Code runner error ({r.status_code})")
    d = r.json()
    status_id = d.get("status", {}).get("id", 0)
    status_desc = d.get("status", {}).get("description", "Unknown")
    stdout = d.get("stdout")
    matched: bool | None = None
    if status_id == ACCEPTED and expected is not None and expected.strip():
        matched = _normalise(stdout) == _normalise(expected)
        if not matched:
            status_id, status_desc = WRONG_ANSWER, "Wrong Answer"
    return {
        "status_id": status_id,
        "status": status_desc,
        "accepted": status_id == ACCEPTED,
        "matched_expected": matched,
        "stdout": stdout,
        "stderr": d.get("stderr"),
        "compile_output": d.get("compile_output"),
        "time_ms": round(float(d["time"]) * 1000) if d.get("time") else None,
        "memory_kb": d.get("memory"),
        "language_name": lang_name,
    }
