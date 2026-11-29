"""Module 4: AI notes (rough note -> structured), mistake journal, cheat sheets, AI status."""

import uuid
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import delete, func, or_, select

from app.api.deps import DB, CurrentUser
from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import utcnow
from app.models import AiRequest, CheatSheet, Mistake, Note, Problem, ProblemTopic, Topic
from app.models.enums import MistakeCategory
from app.schemas.auth import MessageResponse
from app.schemas.learning import AiStatus, CheatSheetOut, MistakeIn, MistakeOut, MistakeStats, NoteIn, NoteOut, NoteUpdate
from app.services import ai_service
from app.services.problem_service import visible_to

router = APIRouter(tags=["notes"])


def _note_out(db: DB, n: Note) -> NoteOut:
    title = db.scalar(select(Problem.title).where(Problem.id == n.problem_id)) if n.problem_id else None
    topic = db.scalar(select(Topic.slug).where(Topic.id == n.topic_id)) if n.topic_id else None
    engine = (n.structured or {}).get("_engine") if n.structured else None
    structured = {k: v for k, v in (n.structured or {}).items() if not k.startswith("_")} if n.structured else None
    return NoteOut(
        id=n.id, problem_id=n.problem_id, problem_title=title, topic_slug=topic, raw_text=n.raw_text, source=n.source,
        structured=structured, engine=engine, code_snippet=n.code_snippet, code_language=n.code_language,
        created_at=n.created_at, updated_at=n.updated_at,
    )


def _own_note(db: DB, user_id: uuid.UUID, note_id: uuid.UUID) -> Note:
    n = db.scalar(select(Note).where(Note.id == note_id, Note.user_id == user_id))
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    return n


def _sync_note_mistakes(db: DB, n: Note) -> None:
    """Every 'mistakes to avoid' point becomes a mistake-journal entry (replaced on each conversion)."""
    db.execute(delete(Mistake).where(Mistake.note_id == n.id))
    for g in (n.structured or {}).get("galti_mat_karna", [])[:10]:
        if isinstance(g, str) and g.strip():
            db.add(Mistake(user_id=n.user_id, problem_id=n.problem_id, note_id=n.id, category=ai_service.classify_text(g), description=g.strip()[:2000], source="note"))


def _convert(db: DB, n: Note) -> None:
    title = db.scalar(select(Problem.title).where(Problem.id == n.problem_id)) if n.problem_id else None
    out, engine = ai_service.convert_note(db, n.user_id, n.raw_text, title, n.problem_id)
    n.structured = {**out, "_engine": engine}
    _sync_note_mistakes(db, n)


@router.get("/ai/status", response_model=AiStatus)
def ai_status(db: DB, user: CurrentUser) -> AiStatus:
    used = db.scalar(select(func.count()).where(AiRequest.user_id == user.id, AiRequest.created_at >= utcnow() - timedelta(days=1), AiRequest.provider != "local")) or 0
    return AiStatus(enabled=ai_service.enabled(), engine=ai_service.engine_name(), daily_limit=settings.ai_daily_limit, used_today=used)


@router.get("/notes", response_model=list[NoteOut])
def list_notes(db: DB, user: CurrentUser, problem_id: uuid.UUID | None = None, topic: str | None = None, q: str | None = None) -> list[NoteOut]:
    stmt = select(Note).where(Note.user_id == user.id)
    if problem_id:
        stmt = stmt.where(Note.problem_id == problem_id)
    if topic:
        tid = db.scalar(select(Topic.id).where(Topic.slug == topic))
        stmt = stmt.where(or_(Note.topic_id == tid, Note.problem_id.in_(select(ProblemTopic.problem_id).where(ProblemTopic.topic_id == tid))))
    if q:
        stmt = stmt.where(func.lower(Note.raw_text).contains(q.lower()))
    return [_note_out(db, n) for n in db.scalars(stmt.order_by(Note.updated_at.desc()).limit(200))]


@router.post("/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
def create_note(request: Request, body: NoteIn, db: DB, user: CurrentUser) -> NoteOut:
    if body.problem_id and db.scalar(select(Problem.id).where(Problem.id == body.problem_id, visible_to(user.id))) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    topic_id = db.scalar(select(Topic.id).where(Topic.slug == body.topic_slug)) if body.topic_slug else None
    n = Note(user_id=user.id, problem_id=body.problem_id, topic_id=topic_id, raw_text=body.raw_text.strip(), source=body.source,
             code_snippet=body.code_snippet, code_language=body.code_language)
    db.add(n)
    db.flush()
    if body.convert:
        _convert(db, n)
    db.commit()
    db.refresh(n)
    return _note_out(db, n)


@router.get("/notes/{note_id}", response_model=NoteOut)
def get_note(note_id: uuid.UUID, db: DB, user: CurrentUser) -> NoteOut:
    return _note_out(db, _own_note(db, user.id, note_id))


@router.put("/notes/{note_id}", response_model=NoteOut)
def update_note(note_id: uuid.UUID, body: NoteUpdate, db: DB, user: CurrentUser) -> NoteOut:
    n = _own_note(db, user.id, note_id)
    data = body.model_dump(exclude_unset=True)
    if "raw_text" in data and data["raw_text"]:
        n.raw_text = data["raw_text"].strip()
    if "code_snippet" in data:
        n.code_snippet = data["code_snippet"]
    if "code_language" in data:
        n.code_language = data["code_language"]
    if body.structured is not None:
        n.structured = {**body.structured.model_dump(), "_engine": "edited"}
        _sync_note_mistakes(db, n)
    db.commit()
    db.refresh(n)
    return _note_out(db, n)


@router.post("/notes/{note_id}/convert", response_model=NoteOut)
@limiter.limit("20/minute")
def convert_note(request: Request, note_id: uuid.UUID, db: DB, user: CurrentUser) -> NoteOut:
    n = _own_note(db, user.id, note_id)
    _convert(db, n)
    db.commit()
    db.refresh(n)
    return _note_out(db, n)


@router.delete("/notes/{note_id}", response_model=MessageResponse)
def delete_note(note_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    db.delete(_own_note(db, user.id, note_id))
    db.commit()
    return MessageResponse(message="Note deleted")


# ---------------- mistake journal ----------------
def _mistake_out(m: Mistake, title: str | None) -> MistakeOut:
    return MistakeOut(id=m.id, problem_id=m.problem_id, problem_title=title, category=m.category, description=m.description, source=m.source, created_at=m.created_at)


@router.get("/mistakes", response_model=list[MistakeOut])
def list_mistakes(db: DB, user: CurrentUser, category: MistakeCategory | None = None, problem_id: uuid.UUID | None = None) -> list[MistakeOut]:
    stmt = select(Mistake, Problem.title).outerjoin(Problem, Problem.id == Mistake.problem_id).where(Mistake.user_id == user.id)
    if category:
        stmt = stmt.where(Mistake.category == category)
    if problem_id:
        stmt = stmt.where(Mistake.problem_id == problem_id)
    return [_mistake_out(m, t) for m, t in db.execute(stmt.order_by(Mistake.created_at.desc()).limit(300))]


@router.get("/mistakes/stats", response_model=MistakeStats)
def mistake_stats(db: DB, user: CurrentUser) -> MistakeStats:
    by_cat = dict(db.execute(select(Mistake.category, func.count()).where(Mistake.user_id == user.id).group_by(Mistake.category)).all())
    by_src = dict(db.execute(select(Mistake.source, func.count()).where(Mistake.user_id == user.id).group_by(Mistake.source)).all())
    top = db.execute(
        select(Problem.id, Problem.title, func.count()).join(Mistake, Mistake.problem_id == Problem.id)
        .where(Mistake.user_id == user.id).group_by(Problem.id, Problem.title).order_by(func.count().desc()).limit(5)
    ).all()
    return MistakeStats(
        total=sum(by_cat.values()),
        by_category={c.value: by_cat.get(c, 0) for c in MistakeCategory},
        by_source=by_src,
        top_problems=[{"id": str(i), "title": t, "count": n} for i, t, n in top],
    )


@router.post("/mistakes", response_model=MistakeOut, status_code=status.HTTP_201_CREATED)
def add_mistake(body: MistakeIn, db: DB, user: CurrentUser) -> MistakeOut:
    title = None
    if body.problem_id:
        title = db.scalar(select(Problem.title).where(Problem.id == body.problem_id, visible_to(user.id)))
        if title is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    m = Mistake(user_id=user.id, problem_id=body.problem_id, category=body.category or ai_service.classify_text(body.description), description=body.description.strip(), source="manual")
    db.add(m)
    db.commit()
    db.refresh(m)
    return _mistake_out(m, title)


@router.delete("/mistakes/{mistake_id}", response_model=MessageResponse)
def delete_mistake(mistake_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    m = db.scalar(select(Mistake).where(Mistake.id == mistake_id, Mistake.user_id == user.id))
    if m is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mistake not found")
    db.delete(m)
    db.commit()
    return MessageResponse(message="Removed")


# ---------------- cheat sheets ----------------
def _topic(db: DB, slug: str) -> Topic:
    t = db.scalar(select(Topic).where(Topic.slug == slug))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Topic not found")
    return t


@router.get("/cheatsheets/{topic_slug}", response_model=CheatSheetOut | None)
def get_cheatsheet(topic_slug: str, db: DB, user: CurrentUser) -> CheatSheetOut | None:
    t = _topic(db, topic_slug)
    cs = db.scalar(select(CheatSheet).where(CheatSheet.user_id == user.id, CheatSheet.topic_id == t.id))
    if cs is None:
        return None
    return CheatSheetOut(topic_slug=t.slug, topic_name=t.name, content_md=cs.content_md, note_count=cs.note_count, updated_at=cs.updated_at)


@router.post("/cheatsheets/{topic_slug}", response_model=CheatSheetOut)
@limiter.limit("10/minute")
def generate_cheatsheet(request: Request, topic_slug: str, db: DB, user: CurrentUser) -> CheatSheetOut:
    t = _topic(db, topic_slug)
    notes = list_notes(db, user, topic=topic_slug)
    if not notes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"No notes for {t.name} yet. Write a few notes on its problems first.")
    payload = [{"title": n.problem_title, "raw": n.raw_text, "structured": n.structured} for n in notes]
    out, engine = ai_service.cheat_sheet(db, user.id, t.name, payload)
    cs = db.scalar(select(CheatSheet).where(CheatSheet.user_id == user.id, CheatSheet.topic_id == t.id))
    if cs is None:
        cs = CheatSheet(user_id=user.id, topic_id=t.id, content_md="", note_count=0)
        db.add(cs)
    cs.content_md = str(out.get("markdown") or "")
    cs.note_count = len(notes)
    db.commit()
    db.refresh(cs)
    return CheatSheetOut(topic_slug=t.slug, topic_name=t.name, content_md=cs.content_md, note_count=cs.note_count, engine=engine, updated_at=cs.updated_at)
