import pyotp

from app.api.auth import REFRESH_COOKIE


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def use_refresh(client, token: str) -> None:
    client.cookies.clear()
    # Same domain/path as the server-set cookie, so the next Set-Cookie replaces it.
    client.cookies.set(REFRESH_COOKIE, token, domain="testserver.local", path="/api/auth")


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_signup_verify_and_me(client, signup_and_verify):
    token, email, _ = signup_and_verify()
    r = client.get("/api/users/me", headers=auth(token))
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == email
    assert body["is_verified"] is True
    assert body["settings"]["theme"] == "dark"
    assert REFRESH_COOKIE in client.cookies


def test_signup_validation(client):
    r = client.post("/api/auth/signup", json={"email": "a@b.co", "username": "x", "password": "short"})
    assert r.status_code == 422
    r = client.post("/api/auth/signup", json={"email": "a@b.co", "username": "valid_name", "password": "onlyletters"})
    assert r.status_code == 422


def test_duplicate_email_and_username(client, signup_and_verify):
    signup_and_verify()
    r = client.post("/api/auth/signup", json={"email": "dev@grindset.app", "username": "other", "password": "grind1234"})
    assert r.status_code == 409
    r = client.post("/api/auth/signup", json={"email": "new@grindset.app", "username": "dev", "password": "grind1234"})
    assert r.status_code == 409


def test_wrong_otp_and_attempt_limit(client, outbox):
    client.post("/api/auth/signup", json={"email": "x@grindset.app", "username": "xx_user", "password": "grind1234"})
    real = outbox[-1][1]
    wrong = "000000" if real != "000000" else "111111"
    for _ in range(5):
        assert client.post("/api/auth/verify-email", json={"email": "x@grindset.app", "code": wrong}).status_code == 400
    # Locked after max attempts, even with the right code.
    assert client.post("/api/auth/verify-email", json={"email": "x@grindset.app", "code": real}).status_code == 400


def test_unverified_cannot_login(client):
    client.post("/api/auth/signup", json={"email": "u@grindset.app", "username": "unv", "password": "grind1234"})
    r = client.post("/api/auth/login", json={"email": "u@grindset.app", "password": "grind1234"})
    assert r.status_code == 403
    assert r.json()["detail"] == "email_not_verified"


def test_login_wrong_password(client, signup_and_verify):
    signup_and_verify()
    r = client.post("/api/auth/login", json={"email": "dev@grindset.app", "password": "nope12345"})
    assert r.status_code == 401


def test_refresh_rotation_and_reuse_detection(client, signup_and_verify, db_session):
    signup_and_verify()
    old = client.cookies.get(REFRESH_COOKIE)
    r = client.post("/api/auth/refresh")
    assert r.status_code == 200
    new = client.cookies.get(REFRESH_COOKIE)
    assert new and new != old

    # Within the grace window (two tabs refreshing at once) the old token still works.
    use_refresh(client, old)
    assert client.post("/api/auth/refresh").status_code == 200
    new = client.cookies.get(REFRESH_COOKIE)

    # After the grace window, replaying the old token ends every session.
    from datetime import timedelta

    from app.core.security import utcnow
    from app.models import RefreshToken

    db = db_session()
    db.query(RefreshToken).filter(RefreshToken.revoked_at.isnot(None)).update({"revoked_at": utcnow() - timedelta(minutes=5)})
    db.commit()
    db.close()
    use_refresh(client, old)
    assert client.post("/api/auth/refresh").status_code == 401
    use_refresh(client, new)
    assert client.post("/api/auth/refresh").status_code == 401


def test_logout_revokes_refresh(client, signup_and_verify):
    signup_and_verify()
    token = client.cookies.get(REFRESH_COOKIE)
    assert client.post("/api/auth/logout").status_code == 200
    use_refresh(client, token)
    assert client.post("/api/auth/refresh").status_code == 401


def test_protected_routes_need_token(client):
    assert client.get("/api/users/me").status_code == 401
    assert client.get("/api/users/me", headers=auth("garbage")).status_code == 401


def test_refresh_token_is_not_an_access_token(client, signup_and_verify):
    signup_and_verify()
    refresh = client.cookies.get(REFRESH_COOKIE)
    assert client.get("/api/users/me", headers=auth(refresh)).status_code == 401


def test_totp_flow(client, signup_and_verify):
    token, email, password = signup_and_verify()
    setup = client.post("/api/auth/totp/setup", headers=auth(token)).json()
    totp = pyotp.TOTP(setup["secret"])
    assert client.post("/api/auth/totp/enable", headers=auth(token), json={"code": "123456" if totp.now() != "123456" else "654321"}).status_code == 400
    assert client.post("/api/auth/totp/enable", headers=auth(token), json={"code": totp.now()}).json()["totp_enabled"]

    r = client.post("/api/auth/login", json={"email": email, "password": password}).json()
    assert r["status"] == "totp_required"
    r2 = client.post("/api/auth/login/totp", json={"challenge_token": r["challenge_token"], "code": totp.now()})
    assert r2.status_code == 200 and r2.json()["access_token"]

    # The challenge token can't be used as an access token.
    assert client.get("/api/users/me", headers=auth(r["challenge_token"])).status_code == 401


def test_password_reset(client, signup_and_verify, outbox):
    signup_and_verify()
    client.post("/api/auth/forgot-password", json={"email": "dev@grindset.app"})
    to, code, purpose = outbox[-1]
    assert purpose == "reset_password"
    r = client.post("/api/auth/reset-password", json={"email": to, "code": code, "new_password": "newgrind99"})
    assert r.status_code == 200
    assert client.post("/api/auth/login", json={"email": to, "password": "grind1234"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": to, "password": "newgrind99"}).status_code == 200


def test_update_settings_and_isolation(client, signup_and_verify):
    t1, _, _ = signup_and_verify()
    t2, _, _ = signup_and_verify(email="two@grindset.app", username="two")
    r = client.patch("/api/users/me", headers=auth(t1), json={"display_name": "Grinder", "settings": {"theme": "light", "daily_goal": 5}})
    assert r.status_code == 200
    assert r.json()["settings"]["theme"] == "light" and r.json()["settings"]["motion"] is True
    # User two is untouched.
    me2 = client.get("/api/users/me", headers=auth(t2)).json()
    assert me2["display_name"] is None and me2["settings"]["theme"] == "dark"


def test_personalisation_settings(client, signup_and_verify):
    t, _, _ = signup_and_verify()
    head = {"Authorization": f"Bearer {t}"}
    patch = {"tour_version": 1, "accent": "ocean", "voice_name": "", "speech_rate": 1.1, "narration": True, "hidden_widgets": ["due"]}
    r = client.patch("/api/users/me", headers=head, json={"settings": patch})
    assert r.status_code == 200, r.text
    s = r.json()["settings"]
    assert s["accent"] == "ocean" and s["tour_version"] == 1 and s["hidden_widgets"] == ["due"] and s["daily_goal"] == 3
    assert client.patch("/api/users/me", headers=head, json={"settings": {"accent": "neon"}}).status_code == 422
    assert client.patch("/api/users/me", headers=head, json={"settings": {"speech_rate": 9}}).status_code == 422
