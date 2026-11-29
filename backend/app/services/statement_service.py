"""Problem statements shown beside the editor.

Only two sources are allowed (SPEC §8):
- text the user pastes, private to that user;
- openly licensed sources, with credit. Today: CSES (CC BY-NC-SA 4.0), fetched on first open and cached.

A user's own text always wins over the shared one.
"""

import logging
import re
import uuid
from html.parser import HTMLParser
from urllib.parse import urljoin

import httpx
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Problem, ProblemLink, ProblemStatement
from app.models.enums import Platform
from app.services import platforms
from app.services.problem_service import visible_to

log = logging.getLogger("grindset.statements")

MAX_EXAMPLES = 10


# =====================================================================
# CSES HTML -> Markdown (TeX kept as $...$ for KaTeX)
# =====================================================================
class _CsesParser(HTMLParser):
    """Converts the `<div class="md">` statement block and collects the example input/output pairs."""

    def __init__(self, base_url: str):
        super().__init__(convert_charrefs=True)
        self.base = base_url
        self.out: list[str] = []
        self.limits: list[str] = []
        self.examples: list[dict[str, str]] = []
        self.div_depth = 0  # > 0 while inside the statement block
        self.in_limits = False
        self.math: str | None = None  # "$" or "$$" while inside a math span
        self.pre: list[str] | None = None
        self.heading: list[str] | None = None
        self.section = ""
        self.label = ""  # last "Input:" / "Output:" seen in the example section
        self.lists: list[str] = []
        self.href: str | None = None

    def _emit(self, s: str) -> None:
        if self.heading is not None:
            self.heading.append(s)
        self.out.append(s)

    def handle_starttag(self, tag, attrs):  # noqa: ANN001
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag == "ul" and "task-constraints" in cls:
            self.in_limits = True
        elif self.in_limits and tag == "li":
            self.limits.append("")
        if not self.div_depth:
            if tag == "div" and "md" in cls:
                self.div_depth = 1
            return
        if tag == "div":
            self.div_depth += 1
        elif tag == "span" and "math" in cls:
            self.math = "$$" if "math-display" in cls else "$"
            self._emit("\n\n$$\n" if self.math == "$$" else "$")
        elif tag == "pre":
            self.pre = []
        elif re.fullmatch(r"h[1-6]", tag):
            self._emit("\n\n### ")
            self.heading = []
        elif tag == "p":
            self._emit("\n\n")
        elif tag in ("ul", "ol"):
            self.lists.append(tag)
            self._emit("\n")
        elif tag == "li":
            marker = "1." if self.lists and self.lists[-1] == "ol" else "-"
            self._emit("\n" + "  " * max(0, len(self.lists) - 1) + marker + " ")
        elif tag in ("b", "strong"):
            self._emit("**")
        elif tag in ("i", "em"):
            self._emit("*")
        elif tag == "code" and self.pre is None:
            self._emit("`")
        elif tag == "br":
            self._emit("  \n")
        elif tag == "a":
            self.href = urljoin(self.base, a.get("href") or "")
            self._emit("[")
        elif tag == "img" and a.get("src"):
            self._emit(f"\n\n![figure]({urljoin(self.base, a['src'])})\n\n")

    def handle_endtag(self, tag):  # noqa: ANN001
        if self.in_limits and tag == "ul":
            self.in_limits = False
        if not self.div_depth:
            return
        if tag == "div":
            self.div_depth -= 1
        elif tag == "span" and self.math:
            self._emit("\n$$\n\n" if self.math == "$$" else "$")
            self.math = None
        elif tag == "pre" and self.pre is not None:
            text = "".join(self.pre).strip("\n")
            self.pre = None
            self._emit(f"\n\n```\n{text}\n```\n\n")
            self._example(text)
        elif re.fullmatch(r"h[1-6]", tag) and self.heading is not None:
            self.section = "".join(self.heading).strip().lower()
            self.heading = None
            self._emit("\n\n")
        elif tag in ("ul", "ol") and self.lists:
            self.lists.pop()
            self._emit("\n")
        elif tag in ("b", "strong"):
            self._emit("**")
        elif tag in ("i", "em"):
            self._emit("*")
        elif tag == "code" and self.pre is None:
            self._emit("`")
        elif tag == "a" and self.href:
            self._emit(f"]({self.href})")
            self.href = None

    def handle_data(self, data):  # noqa: ANN001
        if self.in_limits and self.limits:
            self.limits[-1] += data
            return
        if not self.div_depth:
            return
        if self.pre is not None:
            self.pre.append(data)
        elif self.math:
            self._emit(data.strip())
        else:
            stripped = data.strip().lower()
            if stripped in ("input:", "output:"):
                self.label = stripped[:-1]
            text = re.sub(r"\s+", " ", data)
            self._emit(re.sub(r"([\\*_<$`\[\]])", r"\\\1", text))

    def _example(self, text: str) -> None:
        if not self.section.startswith("example"):
            return
        if self.label == "input":
            self.examples.append({"input": text, "output": ""})
        elif self.label == "output" and self.examples and not self.examples[-1]["output"]:
            self.examples[-1]["output"] = text
        self.label = ""

    def markdown(self) -> str:
        text = "".join(self.out)
        text = re.sub(r"[ \t]+\n(?![ \t]*\n)", "  \n", text)
        text = re.sub(r"\n[ \t]+(?=\n)", "\n", text)
        return re.sub(r"\n{3,}", "\n\n", text).strip()


def parse_cses(html: str, url: str) -> tuple[str, list[dict[str, str]]]:
    p = _CsesParser(url)
    p.feed(html)
    body = p.markdown()
    if not body:
        raise ValueError("no statement found on the page")
    limits = " · ".join(re.sub(r"\s+", " ", x).strip() for x in p.limits if x.strip())
    return (f"*{limits}*\n\n{body}" if limits else body), p.examples[:MAX_EXAMPLES]


# =====================================================================
# Lookup / save
# =====================================================================
def _problem(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> Problem:
    p = db.scalar(select(Problem).where(Problem.id == problem_id, visible_to(user_id)))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    return p


def _row(db: Session, problem_id: uuid.UUID, user_id: uuid.UUID | None) -> ProblemStatement | None:
    owner = ProblemStatement.user_id.is_(None) if user_id is None else ProblemStatement.user_id == user_id
    return db.scalar(select(ProblemStatement).where(ProblemStatement.problem_id == problem_id, owner))


def _cses_task_id(db: Session, p: Problem) -> str | None:
    """Only links everyone shares (or the user's own private problem) may feed the shared cache."""
    q = select(ProblemLink.external_id).where(ProblemLink.problem_id == p.id, ProblemLink.platform == Platform.cses)
    if not p.is_custom:
        q = q.where(ProblemLink.added_by_id.is_(None))
    task = db.scalar(q.limit(1))
    return task if task and task.isdigit() else None


def _load_cses(db: Session, problem_id: uuid.UUID, task_id: str) -> ProblemStatement:
    url = platforms.cses_task_url(task_id)
    body, examples = parse_cses(platforms.fetch_cses_task(task_id), url)
    row = ProblemStatement(problem_id=problem_id, user_id=None, body=body, examples=examples, source="cses", source_url=url)
    try:
        db.add(row)
        db.commit()
    except IntegrityError:  # someone else cached it at the same moment
        db.rollback()
        existing = _row(db, problem_id, None)
        assert existing is not None
        return existing
    return row


def get_statement(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> tuple[ProblemStatement | None, str | None]:
    """Returns (statement, error). The error only means auto-loading failed; pasting still works."""
    p = _problem(db, user_id, problem_id)
    found = _row(db, p.id, user_id) or _row(db, p.id, None)
    if found:
        return found, None
    task_id = _cses_task_id(db, p)
    if task_id is None:
        return None, None
    try:
        return _load_cses(db, p.id, task_id), None
    except (httpx.HTTPError, ValueError) as e:
        log.warning("CSES statement %s: %s", task_id, e)
        return None, "Couldn't load the statement from CSES. Try again later, or paste it yourself."


def save_own(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID, body: str, examples: list[dict[str, str]]) -> ProblemStatement:
    _problem(db, user_id, problem_id)
    row = _row(db, problem_id, user_id)
    if row is None:
        row = ProblemStatement(problem_id=problem_id, user_id=user_id, source="user")
        db.add(row)
    row.body, row.examples = body, examples
    db.commit()
    return row


def delete_own(db: Session, user_id: uuid.UUID, problem_id: uuid.UUID) -> None:
    _problem(db, user_id, problem_id)
    row = _row(db, problem_id, user_id)
    if row:
        db.delete(row)
        db.commit()
