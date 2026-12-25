"""API tests against a real PostgreSQL (DATABASE_URL). CI runs them with a Postgres 16 service.

Each test creates its own account and deletes it at the end.
"""
import copy
import os
import sys
import uuid
from pathlib import Path

import pytest
from psycopg.errors import RaiseException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as api  # noqa: E402

PASSWORD = "test-password-123"


def base_doc(revision, save=50):
    return {
        "schema": 21,
        "revision": revision,
        "save": save,
        "mode": "low",
        "recovery": 1,
        "settings": {
            "cap": 120, "weekend": 90, "start": 540, "end": 1320, "break": 10, "max": 50,
            "days": [0, 0, 0, 0, 0, 0, 0],
        },
        "rest": {},
        "session": None,
        "closed": [],
        "curricula": [{"id": "c1", "name": "시험", "end": "2026-12-31", "color": "#4c7ef3"}],
        "tasks": [{"id": "t1", "cur": "c1", "title": "기초", "total": 300, "chunk": 40, "position": 0, "pre": ""}],
        "slots": [],
        "fixed": [],
        "ledger": [],
    }


@pytest.fixture
def client():
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("DATABASE_URL is not set")
    c = TestClient(api.app, raise_server_exceptions=False)
    username = "t_" + uuid.uuid4().hex[:12]
    r = c.post("/api/v1/auth/register", json={"username": username, "password": PASSWORD}, headers={"X-Forwarded-For": "10." + str(uuid.uuid4().int % 250) + "." + str(uuid.uuid4().int % 250) + "." + str(uuid.uuid4().int % 250)})
    assert r.status_code == 201, r.text
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    c.username = username
    yield c
    c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})


def put(client, data, base=None, key=None):
    body = {"data": data}
    if base is not None:
        body["base_revision"] = base
    headers = {}
    if key is not None:
        headers["Idempotency-Key"] = key
    return client.put("/api/v1/state", json=body, headers=headers)


def test_save_then_load_round_trip(client):
    doc = base_doc(1)
    assert put(client, doc, key="k-1").status_code == 200
    got = client.get("/api/v1/state").json()
    assert got["revision"] == 1
    assert got["data"]["curricula"] == doc["curricula"]
    assert got["data"]["tasks"] == doc["tasks"]
    assert got["data"]["save"] == doc["save"]


def test_same_key_same_body_replays_stored_response(client):
    assert put(client, base_doc(1), key="k-same").json() == {"revision": 1}
    first = put(client, base_doc(2, save=49), base=1, key="k-2")
    assert first.status_code == 200
    again = put(client, base_doc(2, save=49), base=1, key="k-2")
    assert again.status_code == 200
    assert again.json() == first.json()


def test_same_key_different_body_is_rejected_with_409(client):
    assert put(client, base_doc(1), key="k-a").status_code == 200
    assert put(client, base_doc(2, save=40), base=1, key="k-b").status_code == 200
    conflict = put(client, base_doc(2, save=10), base=1, key="k-b")
    assert conflict.status_code == 409
    assert "Idempotency-Key" in conflict.json()["message"]
    assert client.get("/api/v1/state").json()["data"]["save"] == 40


def test_legacy_key_row_without_fingerprint_keeps_old_behavior(client):
    assert put(client, base_doc(1), key="k-first").status_code == 200
    with api.connect() as conn:
        user = conn.execute("SELECT user_id FROM users WHERE username = %s", (client.username,)).fetchone()
        conn.execute(
            "INSERT INTO idempotency_keys (user_id, idem_key, response, request_hash) VALUES (%s, %s, %s, NULL)",
            (user["user_id"], "k-legacy", api.Json({"revision": 7})),
        )
    legacy = put(client, base_doc(9), base=1, key="k-legacy")
    assert legacy.status_code == 200
    assert legacy.json() == {"revision": 7}


def test_stale_base_revision_is_rejected_with_409(client):
    assert put(client, base_doc(1)).status_code == 200
    assert put(client, base_doc(2), base=1).status_code == 200
    stale = put(client, base_doc(3), base=1)
    assert stale.status_code == 409


def test_impossible_date_is_422_and_nothing_is_saved(client):
    assert put(client, base_doc(1)).status_code == 200
    bad = base_doc(2)
    bad["curricula"][0]["end"] = "2026-02-30"
    response = put(client, bad, base=1)
    assert response.status_code == 422
    assert client.get("/api/v1/state").json()["revision"] == 1


def test_unexpected_server_error_is_500_with_message_and_no_change(client, monkeypatch):
    assert put(client, base_doc(1)).status_code == 200

    def boom(conn, user_id, doc):
        raise RuntimeError("simulated failure")

    monkeypatch.setattr(api.R, "save_document", boom)
    response = put(client, base_doc(2), base=1)
    assert response.status_code == 500
    assert "잠시 후 다시" in response.json()["message"]
    monkeypatch.undo()
    assert client.get("/api/v1/state").json()["revision"] == 1


def test_account_delete_removes_ledger_only_in_confirmed_delete_flow(client):
    token = client.headers["Authorization"].split(" ", 1)[1]
    with api.connect() as conn:
        conn.execute("SET LOCAL search_path TO cr, public")
        user = conn.execute(
            "SELECT user_id FROM auth_tokens WHERE token_hash = %s",
            (api.token_hash(token),),
        ).fetchone()
        user_id = user["user_id"]
        conn.execute(
            "INSERT INTO cr.save_ledger (user_id, transaction_type, amount_minutes, idempotency_key) "
            "VALUES (%s, 'EARN', 30, %s)",
            (user_id, "delete-test-" + uuid.uuid4().hex),
        )
        try:
            with conn.transaction():
                conn.execute("DELETE FROM cr.save_ledger WHERE user_id = %s", (user_id,))
        except RaiseException as exc:
            assert "can not be updated or deleted" in str(exc)
        else:
            raise AssertionError("normal ledger deletion must stay blocked")

    response = client.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD})
    assert response.status_code == 200, response.text

    with api.connect() as conn:
        assert conn.execute("SELECT 1 FROM users WHERE user_id = %s", (user_id,)).fetchone() is None
        assert conn.execute("SELECT 1 FROM cr.users WHERE user_id = %s", (user_id,)).fetchone() is None
        assert conn.execute("SELECT 1 FROM cr.save_ledger WHERE user_id = %s", (user_id,)).fetchone() is None
        assert conn.execute(
            "SELECT 1 FROM auth_tokens WHERE token_hash = %s",
            (api.token_hash(token),),
        ).fetchone() is None


def test_concurrent_first_saves_never_500(client):
    """같은 계정의 첫 저장이 동시에 들어와도 하나만 저장되고 나머지는 409여야 한다(중복 키 500 금지)."""
    from concurrent.futures import ThreadPoolExecutor

    def one(i):
        return put(client, base_doc(1, save=50 + i), key="race-%d" % i).status_code

    with ThreadPoolExecutor(max_workers=8) as pool:
        codes = list(pool.map(one, range(8)))
    assert 500 not in codes, codes
    assert codes.count(200) == 1, codes
    assert set(codes) <= {200, 409}, codes
    assert client.get("/api/v1/state").json()["revision"] == 1


def test_finishing_fully_planned_task_with_reviews_still_saves(client):
    # 복습까지 총 분량에 세면, 전부 배치된 학습을 완료하는 순간 저장이 막힌다.
    doc = base_doc(1)
    task = doc["tasks"][0]
    task["total"] = 60
    common = {"task": task["id"], "pinned": False}
    doc["slots"] = [
        {**common, "id": "s1", "day": "2027-03-01", "start": 540, "dur": 30, "kind": "study", "status": "PLANNED", "actual": 0},
        {**common, "id": "s2", "day": "2027-03-02", "start": 540, "dur": 30, "kind": "study", "status": "PLANNED", "actual": 0},
    ]
    r = put(client, doc)
    assert r.status_code == 200, r.text
    doc["revision"] = 2
    doc["slots"][0].update(status="DONE", actual=30, difficulty="보통")
    doc["slots"].append({**common, "id": "r1", "day": "2027-03-04", "start": 540, "dur": 15, "kind": "review", "status": "PLANNED", "actual": 0, "parent": "s1", "source": "s1"})
    r = put(client, doc, base=1)
    assert r.status_code == 200, r.text
    loaded = client.get("/api/v1/state").json()
    assert "r1" in str(loaded)


# ───────── 복구 코드 ─────────
def test_recovery_code_resets_password_once_and_logs_out_everywhere(client):
    assert put(client, base_doc(1), key="r-1").status_code == 200
    assert client.get("/api/v1/auth/recovery-code").json()["created_at"]  # 가입할 때 이미 하나 생긴다
    assert client.post("/api/v1/auth/recovery-code", json={"password": "wrong-password"}).status_code == 401
    code = client.post("/api/v1/auth/recovery-code", json={"password": PASSWORD}).json()["recovery_code"]
    assert len(code) == 23
    with api.connect() as conn:
        kept = conn.execute("SELECT code_hash FROM recovery_codes r JOIN users u USING (user_id) WHERE u.username = %s", (client.username,)).fetchone()["code_hash"]
    assert code.replace("-", "") not in kept

    old = client.headers["Authorization"]
    anon = TestClient(api.app, raise_server_exceptions=False)
    bad = anon.post("/api/v1/auth/recover", json={"username": client.username, "code": "AAAAA-AAAAA-AAAAA-AAAAA", "new_password": "brand-new-pass-1"})
    assert bad.status_code == 401
    ok = anon.post("/api/v1/auth/recover", json={"username": client.username, "code": " " + code.lower().replace("-", " "), "new_password": "brand-new-pass-1"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["recovery_code"] != code
    assert client.get("/api/v1/state").status_code == 401  # 전에 로그인한 기기는 끊긴다
    client.headers["Authorization"] = "Bearer " + ok.json()["token"]
    assert client.headers["Authorization"] != old
    assert client.get("/api/v1/state").json()["revision"] == 1  # 기록은 그대로다
    again = anon.post("/api/v1/auth/recover", json={"username": client.username, "code": code, "new_password": "brand-new-pass-2"})
    assert again.status_code == 401
    assert anon.post("/api/v1/auth/login", json={"username": client.username, "password": PASSWORD}).status_code == 401
    assert anon.post("/api/v1/auth/login", json={"username": client.username, "password": "brand-new-pass-1"}).status_code == 200
    r = client.post("/api/v1/auth/password", json={"current_password": "brand-new-pass-1", "new_password": PASSWORD})
    assert r.status_code == 200


def test_recovery_guessing_is_limited_and_does_not_reveal_accounts(client):
    anon = TestClient(api.app, raise_server_exceptions=False)
    ip = {"X-Forwarded-For": "10.9." + str(uuid.uuid4().int % 250) + "." + str(uuid.uuid4().int % 250)}
    guess = {"code": "AAAAA-AAAAA-AAAAA-AAAAA", "new_password": "whatever-123"}
    nobody = anon.post("/api/v1/auth/recover", json={"username": "nobody_" + uuid.uuid4().hex[:8], **guess}, headers=ip)
    first = anon.post("/api/v1/auth/recover", json={"username": client.username, **guess}, headers=ip)
    assert (nobody.status_code, nobody.json()["message"]) == (first.status_code, first.json()["message"]) == (401, "아이디 또는 복구 코드가 맞지 않아요.")
    for _ in range(api.LOGIN_FAILURE_LIMIT - 1):
        anon.post("/api/v1/auth/recover", json={"username": client.username, **guess}, headers=ip)
    assert anon.post("/api/v1/auth/recover", json={"username": client.username, **guess}, headers=ip).status_code == 429


def test_account_delete_removes_recovery_code():
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("DATABASE_URL is not set")
    c = TestClient(api.app)
    name = "t_" + uuid.uuid4().hex[:12]
    made = c.post("/api/v1/auth/register", json={"username": name, "password": PASSWORD}, headers={"X-Forwarded-For": "10.8." + str(uuid.uuid4().int % 250) + "." + str(uuid.uuid4().int % 250)}).json()
    c.headers["Authorization"] = "Bearer " + made["token"]
    with api.connect() as conn:
        uid = conn.execute("SELECT user_id FROM users WHERE username = %s", (name,)).fetchone()["user_id"]
    assert c.request("DELETE", "/api/v1/auth/account", json={"password": PASSWORD}).status_code == 200
    with api.connect() as conn:
        assert not conn.execute("SELECT 1 FROM recovery_codes WHERE user_id = %s", (uid,)).fetchone()
