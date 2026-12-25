import os
import secrets
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
if not os.environ.get("DATABASE_URL"):
    pytest.skip("DATABASE_URL is not set", allow_module_level=True)

import app as api  # noqa: E402
import vault  # noqa: E402

URL = "/api/v1/vault"
BLOB = "A" * 16 + "." + "Zm9v"


def key(token=None, ip=None):
    n = uuid.uuid4().int
    return {"Authorization": "Bearer " + (token or secrets.token_hex(32)), "X-Forwarded-For": ip or f"10.{n % 250}.{n // 250 % 250}.{n // 62500 % 250}"}


@pytest.fixture()
def client():
    return TestClient(api.app, raise_server_exceptions=False)


def test_two_devices_share_and_conflict(client):
    h = key()
    assert client.get(URL, headers=h).status_code == 404
    assert client.post(URL, json={"blob": BLOB}, headers=h).json() == {"rev": 1}
    assert client.post(URL, json={"blob": BLOB}, headers=h).status_code == 409
    assert client.put(URL, json={"blob": BLOB + "YmFy", "base": 1}, headers=h).json() == {"rev": 2}
    assert client.put(URL, json={"blob": BLOB, "base": 1}, headers=h).status_code == 409  # 늦은 기기
    assert client.get(URL, headers=h).json() == {"blob": BLOB + "YmFy", "rev": 2}
    with api.connect() as c:
        rows = str(c.execute("SELECT * FROM public.vaults").fetchall())
    assert h["Authorization"][7:] not in rows
    assert client.delete(URL, headers=h).status_code == 200
    assert client.put(URL, json={"blob": BLOB, "base": 2}, headers=h).status_code == 404


def test_bad_input_and_other_keys(client):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers={"Authorization": "Bearer x"}).status_code == 401
    assert client.post(URL, json={"blob": "평문"}, headers=key()).status_code == 422
    assert client.post(URL, json={"blob": "A" * 16 + "." + "A" * vault.MAX_BLOB}, headers=key()).status_code == 422


def test_creation_is_limited(client):
    ip = "10.77." + ".".join(str(uuid.uuid4().int % 250) for _ in range(2))
    got = [client.post(URL, json={"blob": BLOB}, headers=key(ip=ip)).status_code for _ in range(vault.CREATE_PER_HOUR + 1)]
    assert got == [201] * vault.CREATE_PER_HOUR + [429]


def test_unused_vaults_go_away(client):
    old, new = key(), key()
    for h in (old, new):
        assert client.post(URL, json={"blob": BLOB}, headers=h).status_code == 201
    with api.connect() as c:
        me = vault.owner(old["Authorization"])
        c.execute("UPDATE public.vaults SET used_on = current_date - 401 WHERE owner = %s", (me,))
    client.post(URL, json={"blob": BLOB}, headers=key())
    assert client.get(URL, headers=old).status_code == 404
    assert client.get(URL, headers=new).status_code == 200


def test_only_the_vault_is_open_to_other_sites(client):
    r = client.options(URL, headers={"Origin": "https://moreum.vercel.app", "Access-Control-Request-Method": "PUT"})
    assert r.status_code == 204 and "PUT" in r.headers["access-control-allow-methods"]
    assert client.get(URL).headers["access-control-allow-origin"] == "*"
    assert "access-control-allow-origin" not in client.get("/api/v1/state").headers
