import os

os.environ["ENVIRONMENT"] = "test"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["SCHEDULER_ENABLED"] = "false"
os.environ["GEMINI_API_KEY"] = ""  # tests use the local AI fallback unless they mock Gemini
os.environ["DATABASE_URL"] = "sqlite://"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.db import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.services import auth_service  # noqa: E402


@pytest.fixture
def db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield Session
    engine.dispose()


@pytest.fixture
def outbox(monkeypatch):
    """Captures OTP emails: list of (email, code, purpose)."""
    sent: list[tuple[str, str, str]] = []
    monkeypatch.setattr(auth_service, "send_otp_email", lambda to, code, purpose: sent.append((to, code, purpose)))
    return sent


@pytest.fixture
def client(db_session, outbox, monkeypatch):
    # Background tasks open their own sessions: point them at the test database too.
    monkeypatch.setattr("app.api.tracking.SessionLocal", db_session)

    def override():
        db = db_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def signup_and_verify(client, outbox):
    """Creates a verified user and returns (access_token, email, password)."""

    def _make(email="dev@grindset.app", username="dev", password="grind1234"):
        r = client.post("/api/auth/signup", json={"email": email, "username": username, "password": password})
        assert r.status_code == 201, r.text
        code = next(c for (to, c, p) in reversed(outbox) if to == email)
        r = client.post("/api/auth/verify-email", json={"email": email, "code": code})
        assert r.status_code == 200, r.text
        return r.json()["access_token"], email, password

    return _make
