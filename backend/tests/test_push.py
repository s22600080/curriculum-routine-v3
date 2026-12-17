"""푸시 알림 테스트. 구독·발송·중복 방지는 실제 PostgreSQL에서, 발송기는 가짜로 확인한다."""
import base64
import os
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
import requests
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as api  # noqa: E402
import push  # noqa: E402

PASSWORD = "test-password-123"
CRON = "cron-secret-for-tests-0123456789"
KST = ZoneInfo("Asia/Seoul")


def b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def make_vapid():
    key = ec.generate_private_key(ec.SECP256R1())
    private = b64url(key.private_numbers().private_value.to_bytes(32, "big"))
    public = b64url(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    return public, private


def browser_keys():
    """브라우저가 만들어 주는 구독 키(p256dh 공개키, auth 비밀값)를 흉내 낸다."""
    key = ec.generate_private_key(ec.SECP256R1())
    p256dh = b64url(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    return {"p256dh": p256dh, "auth": b64url(os.urandom(16))}


def new_endpoint():
    return "https://fcm.googleapis.com/fcm/send/" + uuid.uuid4().hex


def sub_body(endpoint=None):
    return {"endpoint": endpoint or new_endpoint(), "keys": browser_keys()}


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    public, private = make_vapid()
    monkeypatch.setenv("VAPID_PUBLIC_KEY", public)
    monkeypatch.setenv("VAPID_PRIVATE_KEY", private)
    monkeypatch.setenv("VAPID_SUBJECT", "mailto:test@example.test")
    monkeypatch.setenv("CRON_SECRET", CRON)
    monkeypatch.setenv("PUSH_LEAD_MINUTES", "10")
    return public


@pytest.fixture
def sent(monkeypatch):
    log = []

    def fake(subscription, payload):
        log.append({"endpoint": subscription["endpoint"], "payload": __import__("json").loads(payload)})

    monkeypatch.setattr(push, "send_web_push", fake)
    return log


def make_user():
    c = TestClient(api.app, raise_server_exceptions=False)
    c.headers["X-Forwarded-For"] = "10.%d.%d.%d" % tuple(uuid.uuid4().int % 250 for _ in range(3))
    c.username = "t_" + uuid.uuid4().hex[:12]
    r = c.post("/api/v1/auth/register", json={"username": c.username, "password": PASSWORD})
    assert r.status_code == 201, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return c


@pytest.fixture
def make():
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("DATABASE_URL is not set")
    users = []

    def factory():
        c = make_user()
        users.append(c)
        return c

    yield factory
    with api.connect() as conn:
        conn.execute("DELETE FROM push_sent WHERE user_id IN (SELECT user_id FROM users WHERE username = ANY(%s))", ([u.username for u in users],))
    for c in users:
        c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})


def doc_with_slot(minutes_from_now, status="PLANNED", revision=1):
    target = datetime.now(KST) + timedelta(minutes=minutes_from_now)
    return {
        "schema": 21, "revision": revision, "save": 50, "mode": "low", "recovery": 1,
        "settings": {"cap": 120, "weekend": 90, "start": 540, "end": 1320, "break": 10, "max": 50, "days": [0] * 7},
        "rest": {}, "session": None, "closed": [],
        "curricula": [{"id": "c1", "name": "시험", "end": "2027-12-31", "color": "#4c7ef3"}],
        "tasks": [{"id": "t1", "cur": "c1", "title": "선형대수 복습", "total": 300, "chunk": 40, "position": 0, "pre": ""}],
        "slots": [{"id": "s1", "task": "t1", "status": status, "start": target.hour * 60 + target.minute, "dur": 40,
                   "day": target.date().isoformat()}],
        "fixed": [], "ledger": [],
    }


def save(client, doc, base=None):
    body = {"data": doc}
    if base is not None:
        body["base_revision"] = base
    r = client.put("/api/v1/state", json=body)
    assert r.status_code == 200, r.text


def run(client=None):
    c = client or TestClient(api.app, raise_server_exceptions=False)
    return c.post("/api/v1/push/run", headers={"Authorization": "Bearer " + CRON})


def mine(log, client_subs):
    return [m for m in log if m["endpoint"] in client_subs]


# ───────── 순수 함수 ─────────
@pytest.mark.parametrize("endpoint,ok", [
    ("https://fcm.googleapis.com/fcm/send/abc", True),
    ("https://updates.push.services.mozilla.com/wpush/v2/abc", True),
    ("https://web.push.apple.com/abc", True),
    ("https://wns2-par02p.notify.windows.com/w/?token=abc", True),
    ("http://fcm.googleapis.com/fcm/send/abc", False),
    ("https://fcm.googleapis.com.evil.example/abc", False),
    ("https://evilfcm.googleapis.com.example/abc", False),
    ("https://notfcm-googleapis.com/abc", False),
    ("https://fcm.googleapis.com:8443/abc", False),
    ("https://user:pw@fcm.googleapis.com/abc", False),
    ("https://127.0.0.1/abc", False),
    ("https://169.254.169.254/latest/meta-data", False),
    ("https://localhost/abc", False),
    ("ftp://fcm.googleapis.com/abc", False),
    ("not a url", False),
    ("https://fcm.googleapis.com/" + "a" * 2100, False),
])
def test_endpoint_allowlist(endpoint, ok):
    assert push.endpoint_allowed(endpoint) is ok


def test_real_sender_encrypts_and_signs_the_payload(monkeypatch):
    captured = {}

    def fake_post(url, data=None, headers=None, timeout=None, **kwargs):
        captured.update(url=url, data=data, headers=headers, timeout=timeout)
        response = requests.Response()
        response.status_code = 201
        return response

    monkeypatch.setattr(requests, "post", fake_post)
    sub = {"endpoint": new_endpoint(), "keys": browser_keys()}
    push.send_web_push(sub, '{"title":"비밀 제목"}')
    assert captured["url"] == sub["endpoint"]
    assert captured["headers"]["content-encoding"] == "aes128gcm"
    assert captured["headers"]["authorization"].startswith("vapid ")
    assert captured["data"] and "비밀 제목".encode() not in captured["data"]  # 푸시 서비스는 내용을 읽지 못한다


@pytest.mark.parametrize("status,error", [(410, push.PushGone), (404, push.PushGone), (500, push.PushError), (429, push.PushError)])
def test_real_sender_maps_http_status(monkeypatch, status, error):
    def fake_post(url, data=None, headers=None, timeout=None, **kwargs):
        response = requests.Response()
        response.status_code = status
        response._content = b"gone"
        return response

    monkeypatch.setattr(requests, "post", fake_post)
    with pytest.raises(error):
        push.send_web_push({"endpoint": new_endpoint(), "keys": browser_keys()}, "{}")


def test_config_reports_disabled_without_keys(monkeypatch):
    c = TestClient(api.app)
    assert c.get("/api/v1/push/config").json()["enabled"] is True
    monkeypatch.delenv("VAPID_PRIVATE_KEY")
    assert c.get("/api/v1/push/config").json() == {"enabled": False, "public_key": None}


# ───────── 구독 ─────────
def test_subscribe_validates_endpoint_and_keys(make):
    c = make()
    assert c.post("/api/v1/push/subscribe", json=sub_body("https://127.0.0.1/x")).status_code == 422
    bad_keys = sub_body()
    bad_keys["keys"]["auth"] = "###"
    assert c.post("/api/v1/push/subscribe", json=bad_keys).status_code == 422
    assert c.post("/api/v1/push/subscribe", json=sub_body()).status_code == 201
    anonymous = TestClient(api.app)
    assert anonymous.post("/api/v1/push/subscribe", json=sub_body()).status_code == 401


def test_subscribe_is_unavailable_when_not_configured(make, monkeypatch):
    c = make()
    monkeypatch.delenv("VAPID_PUBLIC_KEY")
    assert c.post("/api/v1/push/subscribe", json=sub_body()).status_code == 503


def test_subscribe_same_endpoint_twice_keeps_one_row_and_limit_is_enforced(make):
    c = make()
    body = sub_body()
    assert c.post("/api/v1/push/subscribe", json=body).status_code == 201
    assert c.post("/api/v1/push/subscribe", json=body).status_code == 201
    assert len(c.get("/api/v1/push/subscriptions").json()["subscriptions"]) == 1
    for _ in range(push.MAX_SUBSCRIPTIONS_PER_USER - 1):
        assert c.post("/api/v1/push/subscribe", json=sub_body()).status_code == 201
    assert c.post("/api/v1/push/subscribe", json=sub_body()).status_code == 409
    assert c.post("/api/v1/push/subscribe", json=body).status_code == 201  # 이미 있는 기기는 갱신 가능


def test_unsubscribe_only_removes_own_subscription(make):
    a, b = make(), make()
    body = sub_body()
    a.post("/api/v1/push/subscribe", json=body)
    b.request("DELETE", "/api/v1/push/subscribe", json={"endpoint": body["endpoint"]})
    assert len(a.get("/api/v1/push/subscriptions").json()["subscriptions"]) == 1
    a.request("DELETE", "/api/v1/push/subscribe", json={"endpoint": body["endpoint"]})
    assert a.get("/api/v1/push/subscriptions").json()["subscriptions"] == []


def test_same_browser_signing_in_as_another_account_moves_the_subscription(make, sent):
    a, b = make(), make()
    body = sub_body()
    a.post("/api/v1/push/subscribe", json=body)
    b.post("/api/v1/push/subscribe", json=body)
    assert a.get("/api/v1/push/subscriptions").json()["subscriptions"] == []
    assert len(b.get("/api/v1/push/subscriptions").json()["subscriptions"]) == 1


def test_deleting_account_removes_subscriptions(make):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)
    assert c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD}).status_code == 200
    with api.connect() as conn:
        assert conn.execute("SELECT count(*) AS n FROM push_subscriptions WHERE endpoint = %s", (body["endpoint"],)).fetchone()["n"] == 0


# ───────── 테스트 알림 ─────────
def test_test_notification_reaches_every_device_and_is_rate_limited(make, sent):
    c = make()
    endpoints = []
    for _ in range(2):
        body = sub_body()
        endpoints.append(body["endpoint"])
        c.post("/api/v1/push/subscribe", json=body)
    r = c.post("/api/v1/push/test")
    assert r.status_code == 200 and r.json()["sent"] == 2
    assert {m["endpoint"] for m in mine(sent, endpoints)} == set(endpoints)
    for _ in range(push.TEST_LIMIT - 1):
        assert c.post("/api/v1/push/test").status_code == 200
    assert c.post("/api/v1/push/test").status_code == 429


def test_test_notification_drops_expired_subscription(make, monkeypatch):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)

    def gone(subscription, payload):
        raise push.PushGone()

    monkeypatch.setattr(push, "send_web_push", gone)
    assert c.post("/api/v1/push/test").status_code == 409
    assert c.get("/api/v1/push/subscriptions").json()["subscriptions"] == []


# ───────── 일정 알림 (주기 실행) ─────────
def test_run_requires_the_cron_secret(make, monkeypatch):
    anonymous = TestClient(api.app)
    assert anonymous.post("/api/v1/push/run").status_code == 401
    assert anonymous.post("/api/v1/push/run", headers={"Authorization": "Bearer wrong"}).status_code == 401
    c = make()  # 사용자 토큰으로는 실행할 수 없다
    assert anonymous.post("/api/v1/push/run", headers={"Authorization": c.headers["Authorization"]}).status_code == 401
    monkeypatch.delenv("CRON_SECRET")
    assert run().status_code == 503


def test_run_notifies_once_about_a_slot_starting_soon(make, sent):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)
    save(c, doc_with_slot(7))
    first = run()
    assert first.status_code == 200
    got = mine(sent, [body["endpoint"]])
    assert len(got) == 1
    assert got[0]["payload"]["title"] == "곧 시작해요"
    assert "선형대수 복습" in got[0]["payload"]["body"]
    run()
    assert len(mine(sent, [body["endpoint"]])) == 1  # 다시 실행해도 중복 발송하지 않는다


def test_run_skips_far_cancelled_and_unsubscribed(make, sent):
    far, cancelled, silent = make(), make(), make()
    endpoints = []
    for user in (far, cancelled):
        body = sub_body()
        endpoints.append(body["endpoint"])
        user.post("/api/v1/push/subscribe", json=body)
    save(far, doc_with_slot(45))
    save(cancelled, doc_with_slot(7, status="CANCELLED"))
    save(silent, doc_with_slot(7))  # 구독이 없다
    run()
    assert mine(sent, endpoints) == []


def test_moving_a_slot_notifies_again_for_the_new_time(make, sent):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)
    save(c, doc_with_slot(7))
    run()
    save(c, doc_with_slot(9, revision=2), base=1)
    run()
    assert len(mine(sent, [body["endpoint"]])) == 2


def test_transient_failure_is_retried_on_the_next_run(make, monkeypatch):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)
    save(c, doc_with_slot(7))
    calls = {"n": 0}
    delivered = []

    def flaky(subscription, payload):
        calls["n"] += 1
        if calls["n"] == 1:
            raise push.PushError("503")
        delivered.append(subscription["endpoint"])

    monkeypatch.setattr(push, "send_web_push", flaky)
    assert run().json()["failed"] == 1
    assert run().json()["sent"] == 1
    assert delivered == [body["endpoint"]]


def test_expired_subscription_is_removed_during_a_run(make, monkeypatch):
    c = make()
    c.post("/api/v1/push/subscribe", json=sub_body())
    save(c, doc_with_slot(7))

    def gone(subscription, payload):
        raise push.PushGone()

    monkeypatch.setattr(push, "send_web_push", gone)
    assert run().json()["removed"] == 1
    assert c.get("/api/v1/push/subscriptions").json()["subscriptions"] == []


def test_repeated_failures_eventually_remove_the_subscription(make, monkeypatch):
    c = make()
    body = sub_body()
    c.post("/api/v1/push/subscribe", json=body)

    def broken(subscription, payload):
        raise push.PushError("500")

    monkeypatch.setattr(push, "send_web_push", broken)
    for _ in range(push.FAILURES_BEFORE_REMOVAL):
        c.post("/api/v1/push/test")
        with api.connect() as conn:  # 테스트 알림 한도에 걸리지 않게 기록만 지운다
            conn.execute("DELETE FROM login_attempts WHERE username LIKE %s", (push.TEST_KEY + "%",))
    assert c.get("/api/v1/push/subscriptions").json()["subscriptions"] == []
