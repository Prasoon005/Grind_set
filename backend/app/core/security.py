import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import bcrypt
import jwt
import pyotp

from app.core.config import settings

ALGORITHM = "HS256"


def utcnow() -> datetime:
    return datetime.now(UTC)


# ---- passwords ----
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


# ---- JWT ----
class TokenError(Exception):
    pass


def _encode(sub: str, typ: str, ttl: timedelta, **extra: Any) -> tuple[str, str, datetime]:
    now = utcnow()
    exp = now + ttl
    jti = uuid.uuid4().hex
    payload = {"sub": sub, "type": typ, "iat": now, "exp": exp, "jti": jti, **extra}
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM), jti, exp


def create_access_token(user_id: uuid.UUID) -> str:
    return _encode(str(user_id), "access", timedelta(minutes=settings.access_token_minutes))[0]


def create_refresh_token(user_id: uuid.UUID) -> tuple[str, str, datetime]:
    return _encode(str(user_id), "refresh", timedelta(days=settings.refresh_token_days))


def create_totp_challenge(user_id: uuid.UUID) -> str:
    return _encode(str(user_id), "totp_challenge", timedelta(minutes=settings.totp_challenge_minutes))[0]


def decode_token(token: str, expected_type: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except jwt.PyJWTError as e:
        raise TokenError(str(e)) from e
    if payload.get("type") != expected_type:
        raise TokenError("wrong token type")
    return payload


# ---- one-time codes ----
def generate_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_code(code: str) -> str:
    return hmac.new(settings.secret_key.encode(), code.encode(), hashlib.sha256).hexdigest()


def codes_match(code: str, code_hash: str) -> bool:
    return hmac.compare_digest(hash_code(code), code_hash)


# ---- TOTP ----
def new_totp_secret() -> str:
    return pyotp.random_base32()


def totp_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="Grindset")


def verify_totp(secret: str, code: str) -> bool:
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)
