"""Transactional email via Resend (free tier). Without RESEND_API_KEY, emails are logged to the console."""

import logging

import httpx

from app.core.config import settings

log = logging.getLogger("grindset.email")


def send_email(to: str, subject: str, html: str, text: str) -> None:
    if not settings.resend_api_key:
        log.warning("[dev email] to=%s subject=%s\n%s", to, subject, text)
        print(f"\n[dev email] to={to} | {subject}\n{text}\n", flush=True)
        return
    try:
        r = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.resend_api_key}"},
            json={"from": settings.email_from, "to": [to], "subject": subject, "html": html, "text": text},
            timeout=10,
        )
        r.raise_for_status()
    except httpx.HTTPError:
        log.exception("Failed to send email to %s", to)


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
