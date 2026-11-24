"""Signup / email OTP verification / login (+ optional TOTP) / refresh / logout / password reset."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Request, Response, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core import security
from app.core.config import settings
from app.core.rate_limit import AUTH_LIMIT, OTP_LIMIT, limiter
from app.models import User
from app.models.enums import OtpPurpose
from app.schemas.auth import (
    EmailRequest,
    LoginRequest,
    MessageResponse,
    ResetPasswordRequest,
    SignupRequest,
    TokenResponse,
    TotpCodeRequest,
    TotpLoginRequest,
    TotpRequiredResponse,
    TotpSetupResponse,
    UserOut,
    VerifyEmailRequest,
)
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "grindset_refresh"
RefreshCookie = Annotated[str | None, Cookie(alias=REFRESH_COOKIE)]


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=settings.refresh_token_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,  # type: ignore[arg-type]
        path=f"{settings.api_prefix}/auth",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        REFRESH_COOKIE,
        path=f"{settings.api_prefix}/auth",
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,  # type: ignore[arg-type]
        httponly=True,
    )


def _login_response(db: DB, user: User, request: Request, response: Response) -> TokenResponse:
    access, refresh = auth_service.create_session(db, user, request.headers.get("user-agent"))
    _set_refresh_cookie(response, refresh)
    return TokenResponse(
        access_token=access, expires_in=settings.access_token_minutes * 60, user=UserOut.model_validate(user)
    )


# ---------- signup + verification ----------
@router.post("/signup", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(AUTH_LIMIT)
def signup(request: Request, body: SignupRequest, db: DB) -> MessageResponse:
    email = body.email.lower()
    existing = auth_service.get_user_by_email(db, email)
    if existing and existing.is_verified:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")

    username_owner = db.scalar(select(User).where(User.username == body.username))
    if username_owner and (existing is None or username_owner.id != existing.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "That username is taken")

    if existing:  # unverified account: let the person restart signup
        existing.username = body.username
        existing.password_hash = security.hash_password(body.password)
        user = existing
    else:
        user = User(email=email, username=body.username, password_hash=security.hash_password(body.password))
        db.add(user)
    db.commit()
    auth_service.issue_otp(db, user, OtpPurpose.verify_email, enforce_cooldown=False)
    if settings.email_backend == "console":
        return MessageResponse(message="Email isn't set up yet: your code is printed in the API terminal")
    return MessageResponse(message="We sent a 6-digit code to your email")


@router.post("/verify-email", response_model=TokenResponse)
@limiter.limit(OTP_LIMIT)
def verify_email(request: Request, response: Response, body: VerifyEmailRequest, db: DB) -> TokenResponse:
    user = auth_service.get_user_by_email(db, body.email)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired code")
    if not user.is_verified:
        auth_service.consume_otp(db, user, OtpPurpose.verify_email, body.code)
        user.is_verified = True
        db.commit()
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Email already verified, please log in")
    return _login_response(db, user, request, response)


@router.post("/resend-otp", response_model=MessageResponse)
@limiter.limit(OTP_LIMIT)
def resend_otp(request: Request, body: EmailRequest, db: DB) -> MessageResponse:
    user = auth_service.get_user_by_email(db, body.email)
    if user and not user.is_verified:
        auth_service.issue_otp(db, user, OtpPurpose.verify_email)
    # Same answer either way: don't reveal which emails exist.
    return MessageResponse(message="If that account needs verification, a new code is on its way")


# ---------- login ----------
@router.post("/login", response_model=TokenResponse | TotpRequiredResponse)
@limiter.limit(AUTH_LIMIT)
def login(request: Request, response: Response, body: LoginRequest, db: DB) -> TokenResponse | TotpRequiredResponse:
    user = auth_service.get_user_by_email(db, body.email)
    if user is None or not security.verify_password(body.password, user.password_hash) or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    if not user.is_verified:
        try:
            auth_service.issue_otp(db, user, OtpPurpose.verify_email)
        except HTTPException:
            pass  # cooldown: a recent code is still valid
        raise HTTPException(status.HTTP_403_FORBIDDEN, "email_not_verified")
    if user.totp_enabled:
        return TotpRequiredResponse(challenge_token=security.create_totp_challenge(user.id))
    return _login_response(db, user, request, response)


@router.post("/login/totp", response_model=TokenResponse)
@limiter.limit(OTP_LIMIT)
def login_totp(request: Request, response: Response, body: TotpLoginRequest, db: DB) -> TokenResponse:
    invalid = HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid code")
    try:
        payload = security.decode_token(body.challenge_token, "totp_challenge")
        user = db.get(User, uuid.UUID(payload["sub"]))
    except (security.TokenError, ValueError, KeyError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Login expired, please start again") from None
    if user is None or not user.totp_enabled or not user.totp_secret:
        raise invalid
    if not security.verify_totp(user.totp_secret, body.code):
        raise invalid
    return _login_response(db, user, request, response)


@router.post("/refresh", response_model=TokenResponse)
def refresh(request: Request, response: Response, db: DB, token: RefreshCookie = None) -> TokenResponse:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not logged in")
    try:
        user, access, new_refresh = auth_service.rotate_refresh(db, token, request.headers.get("user-agent"))
    except HTTPException:
        _clear_refresh_cookie(response)
        raise
    _set_refresh_cookie(response, new_refresh)
    return TokenResponse(
        access_token=access, expires_in=settings.access_token_minutes * 60, user=UserOut.model_validate(user)
    )


@router.post("/logout", response_model=MessageResponse)
def logout(response: Response, db: DB, token: RefreshCookie = None) -> MessageResponse:
    if token:
        auth_service.revoke_refresh(db, token)
    _clear_refresh_cookie(response)
    return MessageResponse(message="Logged out")


@router.post("/logout-all", response_model=MessageResponse)
def logout_all(response: Response, db: DB, user: CurrentUser) -> MessageResponse:
    auth_service.revoke_all(db, user.id)
    _clear_refresh_cookie(response)
    return MessageResponse(message="Logged out of all devices")


# ---------- password reset ----------
@router.post("/forgot-password", response_model=MessageResponse)
@limiter.limit(OTP_LIMIT)
def forgot_password(request: Request, body: EmailRequest, db: DB) -> MessageResponse:
    user = auth_service.get_user_by_email(db, body.email)
    if user and user.is_verified:
        try:
            auth_service.issue_otp(db, user, OtpPurpose.reset_password)
        except HTTPException:
            pass
    return MessageResponse(message="If that email is registered, a reset code is on its way")


@router.post("/reset-password", response_model=MessageResponse)
@limiter.limit(OTP_LIMIT)
def reset_password(request: Request, body: ResetPasswordRequest, db: DB) -> MessageResponse:
    user = auth_service.get_user_by_email(db, body.email)
    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired code")
    auth_service.consume_otp(db, user, OtpPurpose.reset_password, body.code)
    user.password_hash = security.hash_password(body.new_password)
    db.commit()
    auth_service.revoke_all(db, user.id)
    return MessageResponse(message="Password updated. Please log in.")


# ---------- TOTP management ----------
@router.post("/totp/setup", response_model=TotpSetupResponse)
def totp_setup(db: DB, user: CurrentUser) -> TotpSetupResponse:
    if user.totp_enabled:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Authenticator is already enabled")
    user.totp_secret = security.new_totp_secret()
    db.commit()
    return TotpSetupResponse(secret=user.totp_secret, otpauth_uri=security.totp_uri(user.totp_secret, user.email))


@router.post("/totp/enable", response_model=UserOut)
def totp_enable(body: TotpCodeRequest, db: DB, user: CurrentUser) -> User:
    if not user.totp_secret or not security.verify_totp(user.totp_secret, body.code):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid code")
    user.totp_enabled = True
    db.commit()
    return user


@router.post("/totp/disable", response_model=UserOut)
def totp_disable(body: TotpCodeRequest, db: DB, user: CurrentUser) -> User:
    if not user.totp_enabled or not user.totp_secret or not security.verify_totp(user.totp_secret, body.code):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid code")
    user.totp_enabled = False
    user.totp_secret = None
    db.commit()
    return user
