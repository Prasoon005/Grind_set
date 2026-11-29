"""Module 7: company lists, readiness, countdown plan, OA notes."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request, status

from app.api.deps import DB, CurrentUser
from app.core.rate_limit import limiter
from app.models import CompanyOaNote
from app.schemas.auth import MessageResponse
from app.schemas.company import CompanyCard, CompanyDetail, OaNoteIn, OaNoteOut, PlanIn, PlanOut
from app.schemas.problem import ProblemOut, ProblemPage
from app.services import company_service as svc

router = APIRouter(prefix="/company-prep", tags=["company prep"])


@router.get("", response_model=list[CompanyCard])
def overview(db: DB, user: CurrentUser) -> list[dict]:
    return svc.overview(db, user.id)


# ---------------- countdown plan (declared before /{slug} so "plan" isn't read as a company) ----------------
@router.get("/plan", response_model=PlanOut | None)
def get_plan(db: DB, user: CurrentUser) -> dict | None:
    plan = svc.active_plan(db, user.id)
    return svc.plan_view(db, user, plan) if plan else None


@router.post("/plan", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def create_plan(request: Request, body: PlanIn, db: DB, user: CurrentUser) -> dict:
    return svc.plan_view(db, user, svc.create_plan(db, user, company=body.company, days=body.days, per_day=body.per_day))


@router.delete("/plan", response_model=MessageResponse)
def end_plan(db: DB, user: CurrentUser) -> MessageResponse:
    svc.end_plan(db, user.id)
    return MessageResponse(message="Plan removed")


# ---------------- OA notes ----------------
@router.put("/notes/{note_id}", response_model=OaNoteOut)
def update_note(note_id: uuid.UUID, body: OaNoteIn, db: DB, user: CurrentUser) -> CompanyOaNote:
    n = svc.note_or_404(db, user.id, note_id)
    n.title, n.content = body.title.strip(), body.content.strip()
    db.commit()
    db.refresh(n)
    return n


@router.delete("/notes/{note_id}", response_model=MessageResponse)
def delete_note(note_id: uuid.UUID, db: DB, user: CurrentUser) -> MessageResponse:
    db.delete(svc.note_or_404(db, user.id, note_id))
    db.commit()
    return MessageResponse(message="Note deleted")


@router.get("/{slug}", response_model=CompanyDetail)
def detail(slug: str, db: DB, user: CurrentUser) -> dict:
    return svc.detail(db, user.id, slug)


@router.get("/{slug}/questions", response_model=ProblemPage)
def questions(
    slug: str,
    db: DB,
    user: CurrentUser,
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 30,
) -> ProblemPage:
    items, total = svc.question_page(db, user.id, slug, page, page_size)
    return ProblemPage(items=[ProblemOut(**i) for i in items], total=total, page=page, page_size=page_size)


@router.get("/{slug}/notes", response_model=list[OaNoteOut])
def list_notes(slug: str, db: DB, user: CurrentUser) -> list[CompanyOaNote]:
    return svc.list_notes(db, user.id, slug)


@router.post("/{slug}/notes", response_model=OaNoteOut, status_code=status.HTTP_201_CREATED)
def add_note(slug: str, body: OaNoteIn, db: DB, user: CurrentUser) -> CompanyOaNote:
    c = svc.company_or_404(db, slug)
    n = CompanyOaNote(company_id=c.id, user_id=user.id, title=body.title.strip(), content=body.content.strip())
    db.add(n)
    db.commit()
    db.refresh(n)
    return n
