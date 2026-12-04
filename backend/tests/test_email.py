import httpx
import pytest

from app.core.config import settings
from app.services import email_service


@pytest.fixture
def brevo(monkeypatch):
    monkeypatch.setattr(settings, "brevo_api_key", "test-key")
    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_user", "sender@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "app-password")
    monkeypatch.setattr(settings, "email_from", None)


def test_brevo_wins_over_smtp(brevo):
    # Render's free plan blocks SMTP ports, so the HTTP API must take priority when configured.
    assert settings.email_backend == "brevo"
    assert settings.email_sender == "Grindset <sender@gmail.com>"


def test_brevo_request(brevo, monkeypatch):
    calls = []

    def fake_post(url, headers, json, timeout):
        calls.append((url, headers, json))
        return httpx.Response(201, json={"messageId": "x"})

    monkeypatch.setattr(email_service.httpx, "post", fake_post)
    email_service._deliver("user@example.com", "123456 is your Grindset code", "<b>123456</b>", "123456")

    url, headers, body = calls[0]
    assert url == "https://api.brevo.com/v3/smtp/email"
    assert headers["api-key"] == "test-key"
    assert body["sender"] == {"name": "Grindset", "email": "sender@gmail.com"}
    assert body["to"] == [{"email": "user@example.com"}]
    assert body["textContent"] == "123456"


def test_brevo_error_is_logged_not_raised(brevo, monkeypatch, caplog):
    monkeypatch.setattr(email_service.httpx, "post", lambda *a, **k: httpx.Response(401, text="bad key"))
    email_service._deliver("user@example.com", "s", "<b>h</b>", "t")
    assert "Failed to send email" in caplog.text
    assert "bad key" in caplog.text
