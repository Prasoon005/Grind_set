from fastapi import APIRouter, HTTPException, status

from app.api.deps import DB, CurrentUser
from app.core import security
from app.models import User
from app.schemas.auth import MessageResponse, UserOut
from app.schemas.user import ChangePasswordRequest, UserUpdate
from app.services import auth_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserOut)
def update_me(body: UserUpdate, db: DB, user: CurrentUser) -> User:
    if body.display_name is not None:
        user.display_name = body.display_name
    if body.settings is not None:
        # Reassign (not mutate) so SQLAlchemy detects the JSON change.
        user.settings = {**(user.settings or {}), **body.settings.model_dump(exclude_none=True)}
    db.commit()
    return user


@router.post("/me/password", response_model=MessageResponse)
def change_password(body: ChangePasswordRequest, db: DB, user: CurrentUser) -> MessageResponse:
    if not security.verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is wrong")
    user.password_hash = security.hash_password(body.new_password)
    db.commit()
    auth_service.revoke_all(db, user.id)
    return MessageResponse(message="Password changed. Other devices have been logged out.")
