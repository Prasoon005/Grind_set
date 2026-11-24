"""Module 3: run code (Judge0), template vault, solve replay snapshots, focus sessions."""

import uuid
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.core.security import utcnow
from app.models import CodeSubmission, CodeTemplate, FocusSession, Mistake, Problem, SolveSnapshot
from app.models.enums import Language, MistakeCategory
from app.schemas.auth import MessageResponse
from app.schemas.learning import (
    FocusOut,
    FocusStart,
    FocusStop,
    LanguageOut,
    MistakeOut,
    RunRequest,
    RunResult,
    SnapshotBatch,
    SnapshotOut,
    SubmissionOut,
    TemplateIn,
    TemplateOut,
)
from app.seed_data.templates import DEFAULT_TEMPLATES
from app.services import ai_service, judge_service
from app.services.problem_service import visible_to
from app.services.tracking_service import active_session

router = APIRouter(tags=["editor"])

FAILED_ATTEMPT = {judge_service.WRONG_ANSWER, judge_service.TLE, *judge_service.RUNTIME_ERRORS}


def _problem_title(db: DB, user_id: uuid.UUID, problem_id: uuid.UUID | None) -> str | None:
    if problem_id is None:
        return None
    title = db.scalar(select(Problem.title).where(Problem.id == problem_id, visible_to(user_id)))
    if title is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Problem not found")
    return title


@router.get("/editor/languages", response_model=list[LanguageOut])
def editor_languages(user: CurrentUser) -> list[LanguageOut]:
    try:
        langs = judge_service.languages()
    except judge_service.JudgeError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None
    return [LanguageOut(language=lang, name=name) for lang, (_, name) in langs.items()]


@router.post("/code/run", response_model=RunResult)
@limiter.limit("20/minute")
def run_code(request: Request, body: RunRequest, db: DB, user: CurrentUser) -> RunResult:
    title = _problem_title(db, user.id, body.problem_id)
    try:
        res = judge_service.run(body.language, body.code, body.stdin, body.expected)
    except judge_service.JudgeError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None

    sub = CodeSubmission(
        user_id=user.id, problem_id=body.problem_id, language=body.language, code=body.code, stdin=body.stdin,
        stdout=res["stdout"], stderr=res["stderr"] or res["compile_output"], status=res["status"], time_ms=res["time_ms"],
        memory_kb=res["memory_kb"], is_accepted=res["accepted"], source="editor",
    )
    db.add(sub)
    db.commit()

    # Mistake auto-classifier (spec Module 4): every failed attempt on a problem gets tagged.
    mistake_out = None
    recent_same = None
    if body.problem_id and res["status_id"] in FAILED_ATTEMPT:
        # Re-running the same failing code shouldn't flood the journal: one auto entry per verdict per 30 min.
        recent_same = db.scalar(
            select(Mistake.id).join(CodeSubmission, CodeSubmission.id == Mistake.submission_id).where(
                Mistake.user_id == user.id, Mistake.problem_id == body.problem_id, Mistake.source == "auto",
                CodeSubmission.status == res["status"], Mistake.created_at >= utcnow() - timedelta(minutes=30),
            ).limit(1)
        )
    if body.problem_id and res["status_id"] in FAILED_ATTEMPT and recent_same is None:
        out, _engine = ai_service.classify_failure(
            db, user.id, title=title, language=body.language.value, status_text=res["status"], code=body.code, stdin=body.stdin,
            expected=body.expected, stdout=res["stdout"], err=res["stderr"] or res["compile_output"], problem_id=body.problem_id,
        )
        try:
            cat = MistakeCategory(out.get("category"))
        except ValueError:
            cat = MistakeCategory.other
        m = Mistake(user_id=user.id, problem_id=body.problem_id, submission_id=sub.id, category=cat, description=str(out.get("explanation") or res["status"])[:2000], source="auto")
        db.add(m)
        db.commit()
        mistake_out = MistakeOut(id=m.id, problem_id=m.problem_id, problem_title=title, category=m.category, description=m.description, source=m.source, created_at=m.created_at)

    return RunResult(submission_id=sub.id, mistake=mistake_out, **{k: res[k] for k in RunResult.model_fields if k in res})


@router.get("/code/submissions", response_model=list[SubmissionOut])
def list_submissions(db: DB, user: CurrentUser, problem_id: uuid.UUID | None = None, limit: int = Query(20, ge=1, le=100)) -> list[CodeSubmission]:
    q = select(CodeSubmission).where(CodeSubmission.user_id == user.id)
    if problem_id:
        q = q.where(CodeSubmission.problem_id == problem_id)
    return list(db.scalars(q.order_by(CodeSubmission.created_at.desc()).limit(limit)))


# ---------------- template vault ----------------
def _ensure_defaults(db: DB, user_id: uuid.UUID) -> None:
    if db.scalar(select(CodeTemplate.id).where(CodeTemplate.user_id == user_id).limit(1)) is None:
        for name, shortcut, lang, desc, code in DEFAULT_TEMPLATES:
            db.add(CodeTemplate(user_id=user_id, name=name, shortcut=shortcut, language=lang, code=code, description=desc))
        db.commit()


@router.get("/templates", response_model=list[TemplateOut])
def list_templates(db: DB, user: CurrentUser, language: Language | None = None) -> list[CodeTemplate]:
    _ensure_defaults(db, user.id)
    q = select(CodeTemplate).where(CodeTemplate.user_id == user.id)
    if language:
        q = q.where(CodeTemplate.language == language)
    return list(db.scalars(q.order_by(CodeTemplate.language, CodeTemplate.name)))


def _own_template(db: DB, user_id: uuid.UUID, template_id: uuid.UUID) -> CodeTemplate:
    t = db.scalar(select(CodeTemplate).where(CodeTemplate.id == template_id, CodeTemplate.user_id == user_id))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Template not found")
    return t


def _check_shortcut(db: DB, user_id: uuid.UUID, body: TemplateIn, exclude: uuid.UUID | None = None) -> None:
    q = select(CodeTemplate.id).where(CodeTemplate.user_id == user_id, CodeTemplate.shortcut == body.shortcut, CodeTemplate.language == body.language)
    if exclude:
        q = q.where(CodeTemplate.id != exclude)
    if db.scalar(q) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You already have a {body.language.value} template with shortcut '{body.shortcut}'")


@router.post("/templates", response_model=TemplateOut, status_code=status.HTTP_201_CREATED)
def create_template(body: TemplateIn, db: DB, user: CurrentUser) -> CodeTemplate:
    _check_shortcut(db, user.id, body)
    t = CodeTemplate(user_id=user.id, **body.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.put("/templates/{template_id}", response_model=TemplateOut)
def update_template(template_id: uuid.UUID, body: TemplateIn, db: DB, user: CurrentUser) -> CodeTemplate:
    t = _own_template(db, user.id, template_id)
    _check_shortcut(db, user.id, body, exclude=t.id)
    for k, v in body.model_dump().items():
        setattr(t, k, v)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/templates/{template_id}", response_model=MessageResponse)
def delete_template(template_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    db.delete(_own_template(db, user.id, template_id))
    db.commit()
    return MessageResponse(message="Template deleted")


# ---------------- solve replay ----------------
MAX_SNAPSHOTS_PER_PROBLEM = 600


@router.post("/snapshots", response_model=MessageResponse)
@limiter.limit("30/minute")
def save_snapshots(request: Request, body: SnapshotBatch, db: DB, user: CurrentUser) -> MessageResponse:
    _problem_title(db, user.id, body.problem_id)
    s = active_session(db, user.id)
    session_id = s.id if s and s.problem_id == body.problem_id else None
    for it in body.items:
        db.add(SolveSnapshot(user_id=user.id, problem_id=body.problem_id, session_id=session_id, language=body.language, code=it.code, offset_ms=it.offset_ms))
    db.flush()
    # Keep only the most recent snapshots per problem.
    old = db.scalars(
        select(SolveSnapshot.id).where(SolveSnapshot.user_id == user.id, SolveSnapshot.problem_id == body.problem_id)
        .order_by(SolveSnapshot.created_at.desc(), SolveSnapshot.offset_ms.desc()).offset(MAX_SNAPSHOTS_PER_PROBLEM)
    ).all()
    if old:
        db.execute(delete(SolveSnapshot).where(SolveSnapshot.id.in_(old)))
    db.commit()
    return MessageResponse(message=f"Saved {len(body.items)} snapshots")


@router.get("/snapshots", response_model=list[SnapshotOut])
def list_snapshots(problem_id: uuid.UUID, db: DB, user: CurrentUser) -> list[SolveSnapshot]:
    _problem_title(db, user.id, problem_id)
    return list(db.scalars(
        select(SolveSnapshot).where(SolveSnapshot.user_id == user.id, SolveSnapshot.problem_id == problem_id)
        .order_by(SolveSnapshot.created_at, SolveSnapshot.offset_ms)
    ))


# ---------------- focus mode ----------------
@router.post("/focus/start", response_model=FocusOut)
def focus_start(body: FocusStart, db: DB, user: CurrentUser) -> FocusSession:
    f = FocusSession(user_id=user.id, started_at=utcnow(), planned_minutes=body.planned_minutes, completed_pomodoros=0)
    db.add(f)
    db.commit()
    db.refresh(f)
    return f


@router.post("/focus/{focus_id}/stop", response_model=FocusOut)
def focus_stop(focus_id: uuid.UUID, body: FocusStop, db: DB, user: CurrentUser) -> FocusSession:
    f = db.scalar(select(FocusSession).where(FocusSession.id == focus_id, FocusSession.user_id == user.id))
    if f is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Focus session not found")
    f.ended_at = f.ended_at or utcnow()
    f.completed_pomodoros = body.completed_pomodoros
    db.commit()
    db.refresh(f)
    return f
