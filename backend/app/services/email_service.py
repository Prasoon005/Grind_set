"""Transactional email.

Backends (picked by config, see Settings.email_backend):
- brevo: Brevo HTTP API (free, 300/day). Uses HTTPS, so it works where SMTP ports are blocked.
- smtp: any SMTP server. Gmail (app password) or Brevo's free SMTP relay; can mail any address.
- resend: Resend HTTP API.
- console: development fallback, prints the email to the API terminal.
"""

import logging
import smtplib
from email.utils import parseaddr
import ssl
import threading
from email.message import EmailMessage

import httpx

from app.core.config import settings

log = logging.getLogger("grindset.email")


def _send_smtp(to: str, subject: str, html: str, text: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.email_sender
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    ctx = ssl.create_default_context()
    assert settings.smtp_host and settings.smtp_user and settings.smtp_password
    if settings.smtp_port == 465:
        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=ctx, timeout=15) as s:
            s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
    else:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
            s.starttls(context=ctx)
            s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)


def _send_resend(to: str, subject: str, html: str, text: str) -> None:
    r = httpx.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {settings.resend_api_key}"},
        json={"from": settings.email_sender, "to": [to], "subject": subject, "html": html, "text": text},
        timeout=15,
    )
    r.raise_for_status()


def _send_brevo(to: str, subject: str, html: str, text: str) -> None:
    name, address = parseaddr(settings.email_sender)
    r = httpx.post(
        "https://api.brevo.com/v3/smtp/email",
        headers={"api-key": settings.brevo_api_key or "", "accept": "application/json"},
        json={
            "sender": {"name": name or "Grindset", "email": address},
            "to": [{"email": to}],
            "subject": subject,
            "htmlContent": html,
            "textContent": text,
        },
        timeout=15,
    )
    if r.status_code >= 400:
        raise RuntimeError(f"Brevo rejected the email ({r.status_code}): {r.text[:300]}")


def _deliver(to: str, subject: str, html: str, text: str) -> None:
    try:
        if settings.email_backend == "brevo":
            _send_brevo(to, subject, html, text)
        elif settings.email_backend == "smtp":
            _send_smtp(to, subject, html, text)
        else:
            _send_resend(to, subject, html, text)
        log.info("Email sent to %s via %s", to, settings.email_backend)
    except Exception:
        log.exception("Failed to send email to %s via %s", to, settings.email_backend)


def send_email(to: str, subject: str, html: str, text: str) -> None:
    if settings.email_backend == "console":
        log.warning("[dev email] to=%s subject=%s", to, subject)
        print(f"\n[dev email] to={to} | {subject}\n{text}\n", flush=True)
        return
    # Send off the request thread so signup/login responses stay fast.
    threading.Thread(target=_deliver, args=(to, subject, html, text), daemon=True).start()


def send_otp_email(to: str, code: str, purpose: str) -> None:
    title = "Verify your email" if purpose == "verify_email" else "Reset your password"
    text = f"{title}\n\nYour Grindset code is: {code}\nIt expires in {settings.otp_minutes} minutes.\n\nGrind smart."
    html = f"""
    <div style="font-family:Inter,system-ui,sans-serif;max-width:420px;margin:auto;padding:32px;
                background:#0b1020;color:#e6e9f2;border-radius:20px">
      <p style="font-family:monospace;color:#7dd3fc;margin:0 0 12px">&gt; grindset</p>
      <h2 style="margin:0 0 16px">{title}</h2>
      <p style="margin:0 0 8px;color:#a3abc2">Your code</p>
      <p style="font-family:monospace;font-size:32px;letter-spacing:8px;margin:0 0 16px">{code}</p>
      <p style="color:#a3abc2;font-size:13px">Expires in {settings.otp_minutes} minutes. If you didn't ask for this, ignore it.</p>
    </div>"""
    send_email(to, f"{code} is your Grindset code", html, text)
