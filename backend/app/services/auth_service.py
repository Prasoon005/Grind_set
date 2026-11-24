"""Auth business logic: OTPs, refresh-token rotation, user lookup."""

import uuid
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core import security
from app.core.config import settings
from app.models import EmailOtp, RefreshToken, User
from app.models.base import as_utc
from app.models.enums import OtpPurpose
from app.services.email_service import send_otp_email


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email.lower()))


# ---------- OTP ----------
def issue_otp(db: Session, user: User, purpose: OtpPurpose, *, enforce_cooldown: bool = True) -> None:
    now = security.utcnow()
    latest = db.scalar(
        select(EmailOtp)
        .where(EmailOtp.user_id == user.id, EmailOtp.purpose == purpose, EmailOtp.consumed_at.is_(None))
        .order_by(EmailOtp.created_at.desc())
        .limit(1)
    )
    if enforce_cooldown and latest is not None:
        created = as_utc(latest.created_at)
        if created and (now - created).total_seconds() < settings.otp_resend_cooldown_seconds:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Please wait a minute before requesting a new code")

    # Invalidate older codes for this purpose.
    db.execute(
        update(EmailOtp)
        .where(EmailOtp.user_id == user.id, EmailOtp.purpose == purpose, EmailOtp.consumed_at.is_(None))
        .values(consumed_at=now)
    )
    code = security.generate_otp()
    db.add(
        EmailOtp(
            user_id=user.id,
            purpose=purpose,
            code_hash=security.hash_code(code),
            expires_at=now + timedelta(minutes=settings.otp_minutes),
            created_at=now,
        )
    )
    db.commit()
    send_otp_email(user.email, code, purpose.value)


def consume_otp(db: Session, user: User, purpose: OtpPurpose, code: str) -> None:
    invalid = HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired code")
    otp = db.scalar(
        select(EmailOtp)
        .where(EmailOtp.user_id == user.id, EmailOtp.purpose == purpose, EmailOtp.consumed_at.is_(None))
        .order_by(EmailOtp.created_at.desc())
        .limit(1)
    )
    now = security.utcnow()
    if otp is None or as_utc(otp.expires_at) < now or otp.attempts >= settings.otp_max_attempts:
        raise invalid
    if not security.codes_match(code, otp.code_hash):
        otp.attempts += 1
        db.commit()
        raise invalid
    otp.consumed_at = now
    db.commit()


# ---------- refresh tokens ----------
def create_session(db: Session, user: User, user_agent: str | None) -> tuple[str, str]:
    """Returns (access_token, refresh_token) and stores the refresh token's jti."""
    refresh, jti, exp = security.create_refresh_token(user.id)
    db.add(RefreshToken(user_id=user.id, jti=jti, expires_at=exp, user_agent=(user_agent or "")[:256]))
    db.commit()
    return security.create_access_token(user.id), refresh


# Two tabs refreshing at the same moment both send the same cookie; the slower one must not
# be mistaken for token theft. A token rotated less than this long ago is still accepted once more.
ROTATION_GRACE_SECONDS = 30


def rotate_refresh(db: Session, token: str, user_agent: str | None) -> tuple[User, str, str]:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please log in again")
    try:
        payload = security.decode_token(token, "refresh")
    except security.TokenError:
        raise unauthorized from None

    stored = db.scalar(select(RefreshToken).where(RefreshToken.jti == payload["jti"]))
    if stored is None:
        raise unauthorized
    if stored.revoked_at is not None:
        # revoked_at is only ever set by rotation (logout/revoke_all delete rows).
        age = (security.utcnow() - as_utc(stored.revoked_at)).total_seconds()  # type: ignore[operator]
        if age > ROTATION_GRACE_SECONDS:
            # Reuse of an old rotated token: likely theft. End every session of this user.
            revoke_all(db, stored.user_id)
            raise unauthorized

    user = db.get(User, stored.user_id)
    if user is None or not user.is_active:
        raise unauthorized

    if stored.revoked_at is None:
        stored.revoked_at = security.utcnow()
        db.commit()
    access, refresh = create_session(db, user, user_agent)
    return user, access, refresh


def revoke_refresh(db: Session, token: str) -> None:
    try:
        payload = security.decode_token(token, "refresh")
    except security.TokenError:
        return
    db.execute(delete(RefreshToken).where(RefreshToken.jti == payload["jti"]))
    db.commit()


def revoke_all(db: Session, user_id: uuid.UUID) -> None:
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user_id))
    db.commit()
