"""이메일 인증·비밀번호 재설정 API 테스트 (실제 PostgreSQL 필요). 메일 발송은 가짜로 바꿔 끼운다."""
import os
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as api  # noqa: E402
import mailer  # noqa: E402

PASSWORD = "test-password-123"
NEW_PASSWORD = "brand-new-password-456"


def fresh_ip():
    return "10.%d.%d.%d" % tuple(uuid.uuid4().int % 250 for _ in range(3))


@pytest.fixture
def outbox(monkeypatch):
    sent = []

    def fake_send(to, subject, text, html):
        sent.append({"to": to, "subject": subject, "text": text})

    monkeypatch.setattr(mailer, "send_email", fake_send)
    return sent


def token_from(mail):
    link = next(w for w in mail["text"].split() if w.startswith("http"))
    assert "#" in link and "?" not in link  # 토큰은 쿼리가 아니라 fragment에 있다
    return link.split("=", 1)[1]


def make_user(prefix="t_"):
    c = TestClient(api.app, raise_server_exceptions=False)
    c.ip = fresh_ip()
    c.headers["X-Forwarded-For"] = c.ip
    c.username = prefix + uuid.uuid4().hex[:12]
    c.email = c.username + "@example.test"
    r = c.post("/api/v1/auth/register", json={"username": c.username, "password": PASSWORD})
    assert r.status_code == 201, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return c


@pytest.fixture
def client():
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("DATABASE_URL is not set")
    users = []

    def factory():
        c = make_user()
        users.append(c)
        return c

    factory.users = users
    yield factory
    for c in users:
        c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})
        c.request("DELETE", "/api/v1/auth/account", json={"password": NEW_PASSWORD})


def verified_user(client, outbox):
    c = client()
    assert c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD}).json()["sent"] is True
    assert c.post("/api/v1/auth/email/verify", json={"token": token_from(outbox[-1])}).json() == {"verified": True}
    return c


def test_set_email_sends_link_and_stays_unverified(client, outbox):
    c = client()
    r = c.put("/api/v1/auth/email", json={"email": c.email.upper(), "password": PASSWORD})
    assert r.status_code == 200 and r.json() == {"email": c.email, "verified": False, "sent": True}
    assert len(outbox) == 1 and outbox[0]["to"] == c.email
    assert c.get("/api/v1/auth/email").json()["verified"] is False


def test_set_email_requires_current_password_and_valid_format(client, outbox):
    c = client()
    assert c.put("/api/v1/auth/email", json={"email": c.email, "password": "wrong-password"}).status_code == 401
    assert c.put("/api/v1/auth/email", json={"email": "not-an-email", "password": PASSWORD}).status_code == 422
    assert outbox == []


def test_verify_marks_verified_and_link_is_single_use(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    token = token_from(outbox[-1])
    assert c.post("/api/v1/auth/email/verify", json={"token": token}).status_code == 200
    assert c.get("/api/v1/auth/email").json()["verified"] is True
    assert c.post("/api/v1/auth/email/verify", json={"token": token}).status_code == 400


def test_verify_does_not_need_login_and_rejects_garbage(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    token = token_from(outbox[-1])
    other_browser = TestClient(api.app, raise_server_exceptions=False)
    assert other_browser.post("/api/v1/auth/email/verify", json={"token": "x" * 43}).status_code == 400
    assert other_browser.post("/api/v1/auth/email/verify", json={"token": token}).status_code == 200


def test_expired_verification_link_is_rejected(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    with api.connect() as conn:
        conn.execute("UPDATE email_tokens SET expires_at = now() - interval '1 minute'")
    assert c.post("/api/v1/auth/email/verify", json={"token": token_from(outbox[-1])}).status_code == 400
    assert c.get("/api/v1/auth/email").json()["verified"] is False


def test_changing_email_voids_old_links(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    old = token_from(outbox[-1])
    new_address = "new_" + c.email
    c.put("/api/v1/auth/email", json={"email": new_address, "password": PASSWORD})
    assert c.post("/api/v1/auth/email/verify", json={"token": old}).status_code == 400
    assert c.post("/api/v1/auth/email/verify", json={"token": token_from(outbox[-1])}).status_code == 200
    assert c.get("/api/v1/auth/email").json()["email"] == new_address


def test_resend_invalidates_previous_link(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    first = token_from(outbox[-1])
    assert c.post("/api/v1/auth/email/resend").json() == {"sent": True}
    assert c.post("/api/v1/auth/email/verify", json={"token": first}).status_code == 400
    assert c.post("/api/v1/auth/email/verify", json={"token": token_from(outbox[-1])}).status_code == 200
    assert c.post("/api/v1/auth/email/resend").status_code == 409


def test_resend_is_limited_per_account(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    statuses = [c.post("/api/v1/auth/email/resend").status_code for _ in range(4)]
    assert statuses[:2] == [200, 200]
    assert statuses[-1] == 429
    assert len(outbox) == api.MAIL_USER_LIMIT


def test_register_with_email_sends_verification_and_survives_mail_failure(client, outbox, monkeypatch):
    c = TestClient(api.app, raise_server_exceptions=False)
    c.headers["X-Forwarded-For"] = fresh_ip()
    name = "t_" + uuid.uuid4().hex[:12]
    r = c.post("/api/v1/auth/register", json={"username": name, "password": PASSWORD, "email": name + "@example.test"})
    assert r.status_code == 201 and r.json()["verification_sent"] is True
    assert outbox[-1]["to"] == name + "@example.test"
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})

    def boom(*args):
        raise mailer.MailError("down")

    monkeypatch.setattr(mailer, "send_email", boom)
    name2 = "t_" + uuid.uuid4().hex[:12]
    r2 = c.post("/api/v1/auth/register", json={"username": name2, "password": PASSWORD, "email": name2 + "@example.test"})
    assert r2.status_code == 201 and r2.json()["verification_sent"] is False
    c.headers["Authorization"] = "Bearer " + r2.json()["token"]
    c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})


def test_register_rejects_malformed_email_without_creating_account(client):
    c = TestClient(api.app, raise_server_exceptions=False)
    c.headers["X-Forwarded-For"] = fresh_ip()
    name = "t_" + uuid.uuid4().hex[:12]
    assert c.post("/api/v1/auth/register", json={"username": name, "password": PASSWORD, "email": "nope"}).status_code == 422
    assert c.post("/api/v1/auth/login", json={"username": name, "password": PASSWORD}).status_code == 401


def test_mail_failure_keeps_email_but_reports_not_sent(client, monkeypatch):
    def boom(*args):
        raise mailer.MailError("down")

    monkeypatch.setattr(mailer, "send_email", boom)
    c = client()
    r = c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    assert r.status_code == 200 and r.json()["sent"] is False
    assert c.get("/api/v1/auth/email").json()["email"] == c.email


def test_reset_flow_changes_password_and_revokes_sessions(client, outbox):
    c = verified_user(client, outbox)
    other_device = TestClient(api.app, raise_server_exceptions=False)
    other_device.headers["X-Forwarded-For"] = fresh_ip()
    login = other_device.post("/api/v1/auth/login", json={"username": c.username, "password": PASSWORD})
    other_device.headers["Authorization"] = "Bearer " + login.json()["token"]
    assert other_device.get("/api/v1/state").status_code == 200

    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    r = anonymous.post("/api/v1/auth/password-reset/request", json={"email": c.email})
    assert r.status_code == 200 and r.json()["accepted"] is True
    token = token_from(outbox[-1])
    assert outbox[-1]["subject"].endswith("비밀번호 재설정")

    assert anonymous.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": "short"}).status_code == 422
    done = anonymous.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD})
    assert done.status_code == 200 and done.json() == {"changed": True}

    assert other_device.get("/api/v1/state").status_code == 401
    assert c.get("/api/v1/state").status_code == 401
    assert anonymous.post("/api/v1/auth/login", json={"username": c.username, "password": PASSWORD}).status_code == 401
    assert anonymous.post("/api/v1/auth/login", json={"username": c.username, "password": NEW_PASSWORD}).status_code == 200
    # 링크는 한 번만 쓸 수 있다.
    assert anonymous.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": "another-password-789"}).status_code == 400


def test_reset_response_is_identical_for_unknown_and_unverified_addresses(client, outbox):
    unverified = client()
    unverified.put("/api/v1/auth/email", json={"email": unverified.email, "password": PASSWORD})
    outbox.clear()
    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    unknown = anonymous.post("/api/v1/auth/password-reset/request", json={"email": "nobody_" + uuid.uuid4().hex + "@example.test"})
    pending = anonymous.post("/api/v1/auth/password-reset/request", json={"email": unverified.email})
    assert unknown.status_code == pending.status_code == 200
    assert unknown.json() == pending.json()
    assert outbox == []


def test_expired_reset_link_is_rejected(client, outbox):
    c = verified_user(client, outbox)
    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    anonymous.post("/api/v1/auth/password-reset/request", json={"email": c.email})
    token = token_from(outbox[-1])
    with api.connect() as conn:
        conn.execute("UPDATE email_tokens SET expires_at = now() - interval '1 second' WHERE purpose = 'reset'")
    assert anonymous.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD}).status_code == 400
    assert anonymous.post("/api/v1/auth/login", json={"username": c.username, "password": PASSWORD}).status_code == 200


def test_verification_link_cannot_be_used_to_reset_password(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    token = token_from(outbox[-1])
    r = c.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD})
    assert r.status_code == 400
    assert c.post("/api/v1/auth/login", json={"username": c.username, "password": NEW_PASSWORD}).status_code == 401


def test_changing_email_after_reset_request_voids_reset_link(client, outbox):
    c = verified_user(client, outbox)
    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    anonymous.post("/api/v1/auth/password-reset/request", json={"email": c.email})
    token = token_from(outbox[-1])
    c.put("/api/v1/auth/email", json={"email": "other_" + c.email, "password": PASSWORD})
    assert anonymous.post("/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD}).status_code == 400


def test_verified_address_cannot_be_claimed_by_second_account(client, outbox):
    first = verified_user(client, outbox)
    second = client()
    second.put("/api/v1/auth/email", json={"email": first.email, "password": PASSWORD})
    r = second.post("/api/v1/auth/email/verify", json={"token": token_from(outbox[-1])})
    assert r.status_code == 409
    assert second.get("/api/v1/auth/email").json()["verified"] is False


def test_remove_email_disables_reset(client, outbox):
    c = verified_user(client, outbox)
    assert c.request("DELETE", "/api/v1/auth/email", json={"password": "wrong-password"}).status_code == 401
    assert c.request("DELETE", "/api/v1/auth/email", json={"password": PASSWORD}).status_code == 200
    assert c.get("/api/v1/auth/email").json()["email"] is None
    outbox.clear()
    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    assert anonymous.post("/api/v1/auth/password-reset/request", json={"email": c.email}).status_code == 200
    assert outbox == []


def test_reset_requests_are_limited_per_ip(client, outbox):
    anonymous = TestClient(api.app, raise_server_exceptions=False)
    anonymous.headers["X-Forwarded-For"] = fresh_ip()
    codes = [anonymous.post("/api/v1/auth/password-reset/request", json={"email": f"x{i}@example.test"}).status_code
             for i in range(api.MAIL_IP_LIMIT + 1)]
    assert codes[:-1] == [200] * api.MAIL_IP_LIMIT
    assert codes[-1] == 429


def test_account_deletion_removes_email_tokens(client, outbox):
    c = client()
    c.put("/api/v1/auth/email", json={"email": c.email, "password": PASSWORD})
    with api.connect() as conn:
        uid = conn.execute("SELECT user_id FROM users WHERE username = %s", (c.username,)).fetchone()["user_id"]
    assert c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD}).status_code == 200
    with api.connect() as conn:
        assert conn.execute("SELECT count(*) AS n FROM email_tokens WHERE user_id = %s", (uid,)).fetchone()["n"] == 0
