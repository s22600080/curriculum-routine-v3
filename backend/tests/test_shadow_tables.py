"""search_path가 새어 cr 안에 앱 표가 하나 더 생긴 DB에서 저장·복구가 되는지 본다."""
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app as api  # noqa: E402
from test_api_db import PASSWORD, base_doc, client, put  # noqa: E402,F401

pytestmark = pytest.mark.skipif(not os.environ.get("DATABASE_URL"), reason="DATABASE_URL is not set")


@pytest.fixture
def shadowed(client):  # noqa: F811
    """이미 저장한 사용자의 user_documents 행이 cr 쪽 표에만 있는 상태를 만든다."""
    assert put(client, base_doc(1), base=0).status_code == 200
    with api.connect() as conn:
        conn.execute("DROP TABLE IF EXISTS cr.user_documents_shadow_backup, cr.user_documents")
        conn.execute("CREATE TABLE cr.user_documents (LIKE public.user_documents INCLUDING ALL)")
        conn.execute("INSERT INTO cr.user_documents SELECT * FROM public.user_documents")
        conn.execute("DELETE FROM public.user_documents")
    yield client
    with api.connect() as conn:
        conn.execute("DROP TABLE IF EXISTS cr.user_documents_shadow_backup, cr.user_documents")
    api._schema_ready = True


def test_save_works_while_shadow_table_exists(shadowed):
    api._schema_ready = True  # 옮기기 전이라도 읽기와 쓰기가 같은 표를 본다
    assert shadowed.get("/api/v1/state").json()["data"] is None
    assert put(shadowed, base_doc(1), base=0).status_code == 200
    assert shadowed.get("/api/v1/state").json()["revision"] == 1


def test_rescue_brings_back_old_records_and_keeps_backup(shadowed):
    api._schema_ready = False
    got = shadowed.get("/api/v1/state").json()
    assert got["revision"] == 1
    assert got["data"]["curricula"] == base_doc(1)["curricula"]
    assert put(shadowed, {**got["data"], "revision": 2}, base=1).status_code == 200
    with api.connect() as conn:
        assert conn.execute("SELECT to_regclass('cr.user_documents') AS t").fetchone()["t"] is None
        assert conn.execute("SELECT count(*) AS n FROM cr.user_documents_shadow_backup").fetchone()["n"] >= 1
    api._schema_ready = False  # 두 번 실행해도 그대로다
    assert shadowed.get("/api/v1/state").json()["revision"] == 2


def test_rescue_when_both_tables_have_the_user(shadowed):
    with api.connect() as conn:
        conn.execute("INSERT INTO public.user_documents SELECT user_id, schema_version, 5, data, now() FROM cr.user_documents")
    api._schema_ready = False
    got = shadowed.get("/api/v1/state").json()
    assert got["revision"] == 6 and got["data"]["tasks"]


def test_leaked_search_path_does_not_reach_next_request(client, monkeypatch):  # noqa: F811
    real = api.psycopg.connect

    def leaky(*a, **k):
        conn = real(*a, **k)
        conn.execute("SET search_path TO cr, public")
        conn.commit()
        return conn

    monkeypatch.setattr(api.psycopg, "connect", leaky)
    assert put(client, base_doc(1), base=0).status_code == 200
    assert client.get("/api/v1/state").json()["revision"] == 1
    assert client.post("/api/v1/auth/login", json={"username": client.username, "password": PASSWORD}).status_code == 200
