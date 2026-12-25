"""다른 앱(모름도 괜찮아, bored, 두뇌 탐험, 종이 교구)이 같이 쓰는 잠긴 보관함.

기록은 기기에서 AES-GCM으로 잠근 뒤 온다. 열쇠는 서버에 오지 않아서 내용을 읽을 수 없다.
열쇠에서 만든 확인값(Bearer)도 해시로만 저장한다. 계정과는 이어지지 않는다.
"""
import hashlib
import hmac
import os
import re

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field

MAX_BLOB = 600_000
CREATE_PER_HOUR = 10      # 한 주소에서
CREATE_PER_DAY = 1000     # 모두 합쳐서. 저장 공간을 채우는 장난을 막는다
KEEP_DAYS = 400           # 이만큼 열지 않은 보관함은 지운다
TOKEN = re.compile(r"Bearer ([0-9a-f]{64})")
BLOB = r"^[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]+={0,2}$"
# 쿠키를 쓰지 않고 열쇠가 있어야만 답하므로 어느 사이트에서 불러도 된다
CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
}
_SALT = hashlib.sha256(("vault-ip:" + os.environ.get("DATABASE_URL", "")).encode()).digest()


class NewVault(BaseModel):
    blob: str = Field(pattern=BLOB, max_length=MAX_BLOB)


class Update(NewVault):
    base: int = Field(ge=1)


def owner(authorization: str) -> str:
    m = TOKEN.fullmatch(authorization)
    if not m:
        raise HTTPException(401, "열쇠가 필요해요.")
    return hashlib.sha256(m[1].encode()).hexdigest()


def make_router(connect, client_ip) -> APIRouter:
    router = APIRouter(prefix="/api/v1/vault")

    @router.options("")
    def preflight():
        return Response(status_code=204)

    @router.post("", status_code=201)
    def create(body: NewVault, request: Request, authorization: str = Header(default="")):
        me = owner(authorization)
        who = hmac.new(_SALT, client_ip(request).encode(), "sha256").hexdigest()
        with connect() as conn, conn.transaction():
            conn.execute("SELECT pg_advisory_xact_lock(424243)")  # 세고 넣는 사이에 끼어들지 못하게
            conn.execute("DELETE FROM public.vault_creations WHERE made_at < now() - interval '1 day'")
            conn.execute("DELETE FROM public.vaults WHERE used_on < current_date - %s", (KEEP_DAYS,))
            n = conn.execute(
                "SELECT count(*) AS day, count(*) FILTER (WHERE who = %s AND made_at > now() - interval '1 hour') AS mine FROM public.vault_creations",
                (who,),
            ).fetchone()
            if n["mine"] >= CREATE_PER_HOUR or n["day"] >= CREATE_PER_DAY:
                raise HTTPException(429, "잠시 뒤에 다시 해주세요.")
            made = conn.execute(
                "INSERT INTO public.vaults (owner, blob) VALUES (%s, %s) ON CONFLICT DO NOTHING RETURNING rev", (me, body.blob)
            ).fetchone()
            if not made:
                raise HTTPException(409, "이미 있는 보관함이에요.")
            conn.execute("INSERT INTO public.vault_creations (who) VALUES (%s)", (who,))
        return {"rev": 1}

    @router.get("")
    def read(authorization: str = Header(default="")):
        me = owner(authorization)
        with connect() as conn:
            row = conn.execute("SELECT blob, rev, used_on < current_date AS old FROM public.vaults WHERE owner = %s", (me,)).fetchone()
            if row and row["old"]:
                conn.execute("UPDATE public.vaults SET used_on = current_date WHERE owner = %s", (me,))
        if not row:
            raise HTTPException(404, "보관함이 없어요.")
        return {"blob": row["blob"], "rev": row["rev"]}

    @router.put("")
    def update(body: Update, authorization: str = Header(default="")):
        me = owner(authorization)
        with connect() as conn, conn.transaction():
            row = conn.execute(
                "UPDATE public.vaults SET blob = %s, rev = rev + 1, used_on = current_date WHERE owner = %s AND rev = %s RETURNING rev",
                (body.blob, me, body.base),
            ).fetchone()
            there = row or conn.execute("SELECT 1 FROM public.vaults WHERE owner = %s", (me,)).fetchone()
        if not there:
            raise HTTPException(404, "보관함이 없어요.")
        if not row:
            raise HTTPException(409, "다른 기기가 먼저 저장했어요.")
        return {"rev": row["rev"]}

    @router.delete("")
    def remove(authorization: str = Header(default="")):
        me = owner(authorization)
        with connect() as conn, conn.transaction():
            gone = conn.execute("DELETE FROM public.vaults WHERE owner = %s", (me,)).rowcount
        if not gone:
            raise HTTPException(404, "보관함이 없어요.")
        return {"ok": True}

    return router
