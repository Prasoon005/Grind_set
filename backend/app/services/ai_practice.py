"""AI features of Module 6. Like everything AI, it goes through ai_service (quota, logging, fallback).

Each feature has an offline fallback so it still works without a key; the `engine` in the result says which ran.
"""

import json
import re
import uuid

from sqlalchemy.orm import Session

from app.models.enums import AiRequestKind
from app.services import ai_service


def strip_code(text: str) -> str:
    """Hints, feedback and interviewer replies must never hand over code."""
    return re.sub(r"```.*?(```|$)", "(code hidden)", text or "", flags=re.S).strip()


def context(title: str, statement: str | None) -> str:
    return f"Problem: {title}\nStatement:\n{statement[:5000]}" if statement else f"Problem: {title} (statement not provided; rely on the well-known problem)"


# What each topic usually needs; drives the offline hints.
PATTERNS: dict[str, tuple[str, str, str]] = {
    "two-pointers": ("Two Pointers", "Kya array sorted hai, ya sort kar sakte ho? Do positions ek saath socho.", "Ek pointer start pe, ek end pe; condition dekh ke ek ko aage badhao."),
    "sliding-window": ("Sliding Window", "Answer kisi contiguous part pe hai? Har part dobara mat gino.", "Right se window badhao; condition toote toh left se ghatao, aur best update karte raho."),
    "binary-search": ("Binary Search", "Kuch monotonic hai kya: ek point ke baad sab true ya sab false?", "lo/hi set karo, mid check karo, aadha hissa phenk do. Boundary carefully."),
    "stack-queue": ("Stack / Queue", "Sabse recent cheez pehle kaam aati hai kya?", "Elements stack me rakho; naya element purane ko resolve kare toh pop karo."),
    "linked-list": ("Linked List pointers", "Values nahi, links badalne hain. Kaunsa node yaad rakhna padega?", "prev, curr, next rakho; dummy node edge cases bachata hai."),
    "trees": ("Tree DFS/BFS", "Har node ko apne children se kya jaanna hai?", "Recursive function likho jo subtree ka answer return kare; base case null."),
    "graphs": ("Graph traversal", "Nodes aur edges kya hain? Pehle model banao.", "Visited ke saath BFS/DFS; unweighted shortest path ke liye BFS."),
    "dp": ("Dynamic Programming", "Same sub-question baar baar aa raha hai kya?", "State define karo, recurrence likho, base case, phir memo ya table."),
    "greedy": ("Greedy", "Har step pe kaunsa local choice future ko kharab nahi karta?", "Sort karke ek pass me best choice lo; exchange argument se verify karo."),
    "heaps": ("Heap", "Baar baar sabse chhota/bada chahiye?", "Size-k heap maintain karo; top hi tumhara answer-maker hai."),
    "recursion-backtracking": ("Backtracking", "Har position pe kya kya choose kar sakte ho?", "Choose, recurse, undo. Invalid branch jaldi kaato."),
    "tries": ("Trie", "Prefix baar baar check ho raha hai?", "Har character ek child node; word end mark karo."),
    "bit-manipulation": ("Bit Manipulation", "Bits me dekhne se kya pattern dikhta hai?", "XOR se pairs cancel hote hain; masks se subsets."),
    "hashing": ("Hashing", "Kya cheez yaad rakhoge toh dobara dhundhna na pade?", "Ek pass: pehle map me dekho, phir current daalo."),
    "prefix-sum": ("Prefix Sum", "Range ka sum baar baar nikal rahe ho?", "prefix[r] - prefix[l-1]; counts ke liye prefix ko map me rakho."),
    "range-queries": ("Segment Tree / Fenwick", "Queries aur updates dono hain?", "Fenwick ya segment tree se dono O(log n)."),
    "sorting": ("Sorting", "Sort karne ke baad problem kaise dikhti hai?", "Sort karo, phir linear scan."),
    "math": ("Math", "Chhote cases haath se likho, pattern dhundo.", "Formula / gcd / modular arithmetic lagao; overflow dhyan se."),
}
# Most specific first, so "binary-search" wins over "arrays".
_PRIORITY = ["sliding-window", "two-pointers", "binary-search", "dp", "graphs", "trees", "tries", "heaps", "stack-queue", "linked-list",
             "recursion-backtracking", "range-queries", "prefix-sum", "bit-manipulation", "greedy", "hashing", "sorting", "math"]


def main_pattern(topics: list[str]) -> tuple[str, str, str] | None:
    return next((PATTERNS[t] for t in _PRIORITY if t in topics), None)


# =====================================================================
# Levelled hints
# =====================================================================
HINT_SCHEMA = {"type": "object", "properties": {"hint": {"type": "string"}}, "required": ["hint"]}
_LEVELS = {
    1: "a gentle nudge: one question or observation that points the right way. Do NOT name the pattern or data structure.",
    2: "name the pattern / data structure and why it fits, in 1-2 sentences. Do not describe the steps.",
    3: "the approach in 3-5 short numbered steps with target complexity. No code, no pseudo-code.",
}


def hint(db: Session, user_id: uuid.UUID, *, level: int, title: str, statement: str | None, topics: list[str], earlier: list[str], problem_id: uuid.UUID) -> tuple[str, str]:
    def fallback() -> dict:
        p = main_pattern(topics)
        if p is None:
            texts = ["Sabse chhota example haath se solve karo. Tum kaunsa step repeat kar rahe ho?",
                     "Constraints dekho: woh target complexity batate hain, aur complexity pattern batati hai.",
                     "1. Brute force likho. 2. Repeated work pehchano. 3. Use store ya sort karke hatao."]
            return {"hint": texts[level - 1]}
        name, nudge, approach = p
        return {"hint": [nudge, f"Pattern: {name}.", f"{name}: {approach}"][level - 1]}

    prompt = (f"You are a DSA mentor. Write in simple Hinglish (Roman script). Give hint level {level} of 3: {_LEVELS[level]}\n"
              f"Never include code.\nHints already given: {json.dumps(earlier, ensure_ascii=False)}\n{context(title, statement)}")
    out, engine = ai_service._call(db, user_id, AiRequestKind.hint, {"level": level}, prompt, HINT_SCHEMA, fallback, problem_id)
    return strip_code(str(out.get("hint") or fallback()["hint"])), engine


# =====================================================================
# Explain-it checker
# =====================================================================
VERDICTS = ["correct", "partly", "wrong", "unsure"]
EXPLAIN_SCHEMA = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": VERDICTS},
        "feedback": {"type": "string"},
        "missing": {"type": "array", "items": {"type": "string"}},
        "complexity": {"type": "string", "description": "Time and space of the described approach"},
    },
    "required": ["verdict", "feedback", "missing", "complexity"],
}


def explain_check(db: Session, user_id: uuid.UUID, *, approach: str, title: str, statement: str | None, topics: list[str], problem_id: uuid.UUID) -> tuple[dict, str]:
    def fallback() -> dict:
        low = approach.lower()
        missing = []
        if not re.search(r"o\(|complexity|linear|log", low):
            missing.append("Time / space complexity batao.")
        if not re.search(r"edge|empty|single|duplicate|negative|zero|overflow|n ?= ?1", low):
            missing.append("Edge cases ka zikr karo.")
        if len(approach.split()) < 25:
            missing.append("Thoda detail me: kya store karoge, kab update karoge?")
        p = main_pattern(topics)
        note = f" Is problem pe aksar {p[0]} lagta hai; apna approach usse compare karo." if p else ""
        return {"verdict": "unsure", "feedback": "Offline mode me sahi/galat judge nahi ho sakta, sirf checklist." + note, "missing": missing, "complexity": ""}

    prompt = ("You check a student's approach to a DSA problem. Reply in simple Hinglish. Say whether it is correct, partly correct or wrong "
              "(unsure if you don't know the problem), what is missing or breaks (a counter-example helps), and its complexity. "
              "Never give code or the full solution.\n"
              f"{context(title, statement)}\nStudent's approach:\n\"\"\"{approach[:4000]}\"\"\"")
    out, engine = ai_service._call(db, user_id, AiRequestKind.explain_check, {"approach": approach[:4000]}, prompt, EXPLAIN_SCHEMA, fallback, problem_id)
    return {
        "verdict": out.get("verdict") if out.get("verdict") in VERDICTS else "unsure",
        "feedback": strip_code(str(out.get("feedback") or "")),
        "missing": [strip_code(str(m)) for m in out.get("missing") or []][:6],
        "complexity": str(out.get("complexity") or "")[:200],
    }, engine


# =====================================================================
# TLE predictor
# =====================================================================
# (largest n, target) : rule of thumb for ~1 second
_TARGETS = [(11, "O(n!)"), (22, "O(2^n · n)"), (100, "O(n^4)"), (500, "O(n^3)"), (10_000, "O(n^2)"),
            (1_000_000, "O(n log n)"), (100_000_000, "O(n)")]
_RANK = ["O(1)", "O(log n)", "O(sqrt n)", "O(n)", "O(n log n)", "O(n^2)", "O(n^3)", "O(n^4)", "O(2^n)", "O(n!)"]


def largest_n(constraints: str) -> int | None:
    """Biggest size-like bound: understands 10^5, 10**5, 1e5, 2*10^5, 2·10^5 and 100,000."""
    text = constraints.replace("\\le", "<=").replace("≤", "<=").replace("{", "").replace("}", "").replace("\\cdot", "*").replace("·", "*").replace("×", "*")
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    found: list[tuple[str, int]] = []
    for m in re.finditer(r"([A-Za-z_][\w.\[\]]*)?\s*<=?\s*(?:(\d+)\s*\*\s*)?(10\s*(?:\^|\*\*)\s*\d+|\d+e\d+|\d+)", text):
        name, mult, num = m.group(1) or "", m.group(2), m.group(3).replace(" ", "")
        power = re.fullmatch(r"10(?:\^|\*\*)(\d+)", num)
        value = 10 ** min(int(power.group(1)), 18) if power else int(float(num)) if "e" in num else int(num)
        found.append((name, value * int(mult or 1)))
    if not found:
        return None
    # Prefer bounds on sizes (n, m, q, length) over bounds on values (a_i, k, x).
    sizes = [v for name, v in found if re.fullmatch(r"(n|m|q|t|v|e|len|length)\d?|.*\.(length|size\(\))", name, re.I)]
    return max(sizes or [v for _, v in found])


def target_for(n: int) -> str:
    return next((t for limit, t in _TARGETS if n <= limit), "O(log n) or O(1)")


def estimate_complexity(code: str, language: str) -> str:
    """Rough offline estimate from loop nesting, sorting and halving."""
    depth = deepest = 0
    stack: list[int] = []  # indent (python) or brace level of open loops
    braces = 0
    for raw in code.splitlines():
        line = re.sub(r"//.*$|\"[^\"]*\"|'[^']*'", "", raw)
        if language == "python":
            line = line.split("#")[0]
            if not line.strip():
                continue
            level = len(line) - len(line.lstrip())
        else:
            level = braces
        while stack and level <= stack[-1]:
            stack.pop()
        loops = len(re.findall(r"\b(for|while)\b", line))
        if loops:
            stack.append(level)
            deepest = max(deepest, len(stack) + loops - 1)
        braces += line.count("{") - line.count("}")
    depth = deepest
    halving = bool(re.search(r"\bmid\b|//=\s*2|/=\s*2|>>=?\s*1", code))
    sorting = bool(re.search(r"\bsort(ed)?\s*\(|\.sort\(|priority_queue|heapq|PriorityQueue", code))
    if depth == 0:
        return "O(n log n)" if sorting else "O(1)"
    if depth == 1:
        if halving and re.search(r"\bwhile\b", code):
            return "O(log n)"
        return "O(n log n)" if sorting else "O(n)"
    return f"O(n^{min(depth, 4)})"


def will_tle(code_complexity: str, n: int) -> bool:
    target = target_for(n)
    norm = {"O(2^n · n)": "O(2^n)", "O(log n) or O(1)": "O(log n)"}.get(target, target)
    return _RANK.index(code_complexity) > _RANK.index(norm) if code_complexity in _RANK else False


TLE_SCHEMA = {
    "type": "object",
    "properties": {
        "target_complexity": {"type": "string"},
        "reason": {"type": "string"},
        "code_complexity": {"type": "string", "description": "Big-O of the given code, empty if no code"},
        "will_tle": {"type": "boolean"},
        "advice": {"type": "string"},
    },
    "required": ["target_complexity", "reason", "code_complexity", "will_tle", "advice"],
}


def predict_tle(db: Session, user_id: uuid.UUID, *, constraints: str, code: str | None, language: str | None, problem_id: uuid.UUID | None) -> tuple[dict, str]:
    def fallback() -> dict:
        n = largest_n(constraints)
        est = estimate_complexity(code, language or "cpp") if code else ""
        if n is None:
            return {"target_complexity": "", "reason": "Constraints me koi limit nahi mili. Aise likho: 1 <= n <= 10^5", "code_complexity": est, "will_tle": None, "advice": ""}
        target = target_for(n)
        tle = will_tle(est, n) if est else None
        return {
            "target_complexity": target,
            "reason": f"Largest limit {n:,}: roughly 10^8 simple operations per second chalte hain, toh {target} tak safe.",
            "code_complexity": est,
            "will_tle": tle,
            "advice": "Loop nesting se andaza hai; recursion aur hidden loops (find, slicing) khud check karo." if est else "",
        }

    prompt = ("You are a competitive programming coach. From the constraints, give the target time complexity for a ~1-2 s limit and why. "
              "If code is given, estimate its Big-O (count hidden costs) and whether it will TLE, with one line of advice. Simple Hinglish, no code.\n"
              f"Constraints:\n{constraints[:2000]}\n\nCode ({language or '-'}):\n{(code or '(none)')[:8000]}")
    out, engine = ai_service._call(db, user_id, AiRequestKind.tle_predict, {"constraints": constraints[:2000], "has_code": bool(code)}, prompt, TLE_SCHEMA, fallback, problem_id)
    return {
        "target_complexity": str(out.get("target_complexity") or ""),
        "reason": strip_code(str(out.get("reason") or "")),
        "code_complexity": str(out.get("code_complexity") or "") if code else "",
        "will_tle": out.get("will_tle") if code else None,
        "advice": strip_code(str(out.get("advice") or "")),
    }, engine


# =====================================================================
# Edge cases + random input generator for the stress tester
# =====================================================================
EDGE_SCHEMA = {
    "type": "object",
    "properties": {
        "cases": {"type": "array", "items": {"type": "object", "properties": {"input": {"type": "string"}, "why": {"type": "string"}}, "required": ["input", "why"]}},
        "generator": {"type": "string", "description": "Python 3 program: reads an integer seed from stdin, prints one small random valid input"},
    },
    "required": ["cases", "generator"],
}
GENERIC_GENERATOR = """# Reads a seed, prints ONE small random input. Edit it to match the problem's input format.
import random

random.seed(int(input()))
n = random.randint(1, 8)
print(n)
print(*[random.randint(-10, 10) for _ in range(n)])
"""
_GENERIC_CASES = [
    {"input": "1\n0", "why": "Sabse chhota size: n = 1"},
    {"input": "5\n7 7 7 7 7", "why": "Sab elements same (duplicates)"},
    {"input": "5\n-5 -4 -3 -2 -1", "why": "Sab negative"},
    {"input": "5\n5 4 3 2 1", "why": "Ulta sorted"},
    {"input": "4\n1000000000 1000000000 1000000000 1000000000", "why": "Bade values: overflow check"},
]


def edge_cases(db: Session, user_id: uuid.UUID, *, title: str | None, statement: str | None, notes: str, problem_id: uuid.UUID | None) -> tuple[dict, str]:
    def fallback() -> dict:
        return {"cases": _GENERIC_CASES, "generator": GENERIC_GENERATOR}

    prompt = ("Make tests for a stress tester. Give 4-7 tricky edge-case inputs (each must be valid stdin for the problem; keep them small) "
              "with a short Hinglish reason each, and a Python 3 generator that reads one integer seed from stdin, seeds random with it and "
              "prints one small random valid input. Use only the standard library; no file or network access.\n"
              f"{context(title or 'Custom problem', statement)}\nInput format notes from the student: {notes[:2000] or '(none)'}")
    out, engine = ai_service._call(db, user_id, AiRequestKind.edge_cases, {"notes": notes[:2000]}, prompt, EDGE_SCHEMA, fallback, problem_id)
    cases = [{"input": str(c.get("input") or "")[:5000], "why": str(c.get("why") or "")[:300]} for c in out.get("cases") or [] if c.get("input")]
    generator = re.sub(r"^```\w*\n|```\s*$", "", str(out.get("generator") or "").strip())
    return {"cases": cases[:8], "generator": generator or GENERIC_GENERATOR}, engine


# =====================================================================
# AI interviewer
# =====================================================================
REPLY_SCHEMA = {"type": "object", "properties": {"reply": {"type": "string"}}, "required": ["reply"]}
SCORE_KEYS = ["problem_solving", "communication", "code_quality", "complexity_analysis"]
CARD_SCHEMA = {
    "type": "object",
    "properties": {
        **{k: {"type": "integer"} for k in SCORE_KEYS},
        "verdict": {"type": "string", "enum": ["strong_hire", "hire", "lean_hire", "no_hire"]},
        "summary": {"type": "string"},
        "strengths": {"type": "array", "items": {"type": "string"}},
        "improvements": {"type": "array", "items": {"type": "string"}},
    },
    "required": [*SCORE_KEYS, "verdict", "summary", "strengths", "improvements"],
}


LANGUAGES = {
    "english": "Use clear, simple English only. No Hindi or Hinglish words.",
    "hinglish": "Use simple Hinglish (Hindi in Roman script, technical terms in English).",
}


def opening(title: str, language: str = "english") -> str:
    if language == "hinglish":
        return (f"Hi! Aaj ka question hai: {title}. Link se padh lo. Code se pehle apna approach samjhao: "
                "kya socha, kaunsa data structure, aur kyun?")
    return (f"Hi! Today's question is {title}. Please read it from the link. Before writing any code, walk me through "
            "your approach: what you noticed, which data structure you would use, and why.")


def _transcript(turns: list[dict]) -> str:
    return "\n".join(f"{'Interviewer' if t['role'] == 'interviewer' else 'Candidate'}: {t['text']}" for t in turns)[-9000:]


# Offline script: asked in order, one per candidate answer.
_SCRIPT = {
    "english": [
        "Okay. What are the time and space complexity of that?",
        "Can you do better? Less time, or O(1) extra space?",
        "Which edge cases could break your solution? Name at least two.",
        "Now write the code in the editor and send it.",
        "Take a small example and dry run your code for me.",
        "Good. Anything to add? If not, press End interview.",
    ],
    "hinglish": [
        "Theek hai. Iski time aur space complexity kya hogi?",
        "Kya isse better ho sakta hai? Kam time ya O(1) extra space?",
        "Kaunse edge cases todenge tumhara solution? Kam se kam do batao.",
        "Ab editor me code likh ke bhejo.",
        "Ek chhota example lekar apna code dry run karke dikhao.",
        "Good. Aur kuch add karna hai? Warna 'End interview' dabao.",
    ],
}


def interviewer_reply(db: Session, user_id: uuid.UUID, *, title: str, statement: str | None, turns: list[dict], code: str | None, problem_id: uuid.UUID | None,
                      language: str = "english") -> tuple[str, str]:
    answered = sum(1 for t in turns if t["role"] == "candidate")

    def fallback() -> dict:
        script = _SCRIPT[language]
        return {"reply": script[min(answered, len(script)) - 1]}

    prompt = ("You are a friendly but rigorous technical interviewer. Reply in 1-3 short sentences, one question at a time. "
              f"{LANGUAGES[language]} The reply is read aloud, so avoid symbols and markdown where words work. "
              "Insist on the approach and complexity before code. Ask follow-ups (better complexity, O(1) space, edge cases, dry run). "
              "Never give the solution or any code; small nudges only if they are stuck.\n"
              f"{context(title, statement)}\n\nConversation so far:\n{_transcript(turns)}\n\n"
              f"Candidate's current code:\n{(code or '(none yet)')[:6000]}\n\nYour next reply:")
    out, engine = ai_service._call(db, user_id, AiRequestKind.interviewer, {"turn": answered}, prompt, REPLY_SCHEMA, fallback, problem_id)
    return strip_code(str(out.get("reply") or fallback()["reply"]))[:1200], engine


def scorecard(db: Session, user_id: uuid.UUID, *, title: str, turns: list[dict], code: str | None, problem_id: uuid.UUID | None,
              language: str = "english") -> tuple[dict, str]:
    said = " ".join(t["text"] for t in turns if t["role"] == "candidate").lower()

    def fallback() -> dict:
        words = len(said.split())
        has_cx, has_edge = bool(re.search(r"o\(", said)), bool(re.search(r"edge|empty|negative|duplicate|overflow", said))
        clamp = lambda x: max(1, min(5, x))  # noqa: E731
        return {
            "problem_solving": clamp(1 + (words >= 30) + (words >= 100) + has_edge),
            "communication": clamp(1 + min(words // 30, 4)),
            "code_quality": 3 if code else 1,
            "complexity_analysis": 4 if has_cx else 1,
            "verdict": "lean_hire" if has_cx and code and words >= 60 else "no_hire",
            "summary": "Offline scorecard: it only checks what you covered, not whether it was correct.",
            "strengths": [s for s, ok in [("Stated the complexity", has_cx), ("Thought about edge cases", has_edge), ("Wrote code", bool(code))] if ok],
            "improvements": [s for s, ok in [("Always state the complexity", has_cx), ("Bring up edge cases yourself", has_edge), ("Write the code after your approach", bool(code))] if not ok],
        }

    prompt = ("Score this mock interview honestly. Each score is 1-5. Mention concrete strengths and improvements. "
              f"{LANGUAGES[language]} "
              "If the candidate barely answered, score low.\n"
              f"Problem: {title}\nConversation:\n{_transcript(turns)}\n\nFinal code:\n{(code or '(none)')[:6000]}")
    out, engine = ai_service._call(db, user_id, AiRequestKind.interviewer, {"scorecard": True}, prompt, CARD_SCHEMA, fallback, problem_id)
    base = fallback()
    card = {k: max(1, min(5, int(out.get(k) or base[k]))) for k in SCORE_KEYS}
    card |= {
        "verdict": out.get("verdict") if out.get("verdict") in CARD_SCHEMA["properties"]["verdict"]["enum"] else base["verdict"],
        "summary": strip_code(str(out.get("summary") or base["summary"])),
        "strengths": [str(s) for s in out.get("strengths") or []][:5],
        "improvements": [str(s) for s in out.get("improvements") or []][:5],
    }
    return card, engine
