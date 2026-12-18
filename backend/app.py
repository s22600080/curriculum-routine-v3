import hashlib
import logging
import hmac
import json
import math
import os
import re
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import psycopg
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row
from psycopg.types.json import Json

import mailer
import push
import coach
import relational as R
from pydantic import BaseModel, Field

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/curriculum_routine")
BASE_DIR = Path(__file__).resolve().parent
FRONTEND_ROOT = BASE_DIR.parent / "frontend"
BUILT_FRONTEND_DIR = FRONTEND_ROOT / "dist"
FRONTEND_DIR = BUILT_FRONTEND_DIR if (BUILT_FRONTEND_DIR / "index.html").is_file() else FRONTEND_ROOT
SCHEMA_PATH = BASE_DIR / "schema.sql"
TOKEN_DAYS = 30
MAX_STATE_BYTES = 2_000_000
LOGIN_FAILURE_LIMIT = 10          # 같은 아이디 + 같은 IP에서의 실패 허용 횟수
LOGIN_IP_FAILURE_LIMIT = 50       # 같은 IP 전체의 실패 허용 횟수 (여러 아이디 시도 차단)
LOGIN_WINDOW_MINUTES = 15
REGISTER_LIMIT = 5                # max accounts one IP can create within REGISTER_WINDOW_MINUTES
REGISTER_WINDOW_MINUTES = 60
REGISTER_KEY = "[register]"      # marker stored in login_attempts.username (never matches a real username)
MAIL_KEY = "[mail]"              # 메일 발송 요청 횟수를 IP 단위로 세는 표식
MAIL_IP_LIMIT = 10               # 한 IP가 MAIL_WINDOW_MINUTES 안에 보낼 수 있는 메일 요청 수
MAIL_USER_LIMIT = 3              # 계정(또는 주소) 하나가 MAIL_WINDOW_MINUTES 안에 받을 수 있는 메일 수
MAIL_WINDOW_MINUTES = 60
VERIFY_TOKEN_HOURS = 24
RESET_TOKEN_MINUTES = 30
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
STATUS_KEYS = {"PLANNED", "DONE", "PARTIAL", "MISSED", "CANCELLED"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
USERNAME_RE = re.compile(r"^[a-z0-9_]{2,20}$")
ERROR_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    404: "NOT_FOUND",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    422: "VALIDATION_FAILED",
    429: "RATE_LIMITED",
    503: "UNAVAILABLE",
}

app = FastAPI(title="Curriculum Routine API", version="3.1.0")
logger = logging.getLogger("curriculum_routine")
hasher = PasswordHasher()
# 없는 아이디도 같은 시간만큼 해시 검증을 해서 응답 시간으로 가입 여부가 드러나지 않게 한다.
_DUMMY_HASH = hasher.hash("timing-equalizer-not-a-real-password")
_schema_ready = False
SCHEMA_SQL = SCHEMA_PATH.read_text(encoding="utf-8")


def connect():
    global _schema_ready
    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
    if not _schema_ready:
        with conn.transaction():
            conn.execute("SELECT pg_advisory_xact_lock(424242)")
            conn.execute(SCHEMA_SQL)
            R.ensure_cr_schema(conn)
        _schema_ready = True
    return conn


def error_response(status: int, message: str, details: Any = None, headers: Optional[dict] = None):
    return JSONResponse(
        status_code=status,
        content={
            "code": ERROR_CODES.get(status, "ERROR"),
            "message": message,
            "details": details,
            "request_id": str(uuid.uuid4()),
        },
        headers=headers,
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    message = exc.detail if isinstance(exc.detail, str) else "요청을 처리하지 못했어요."
    return error_response(exc.status_code, message, headers=exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return error_response(422, "입력 값을 다시 확인해 주세요.", details=exc.errors())


@app.exception_handler(Exception)
async def unexpected_exception_handler(request: Request, exc: Exception):
    logger.exception("unhandled error on %s %s", request.method, request.url.path)
    return error_response(500, "서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.")


# ───────── 비밀번호·토큰 ─────────
def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password: str, stored: str) -> bool:
    if stored.startswith("$argon2"):
        try:
            return hasher.verify(stored, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False
    try:
        _, iterations, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations))
    except ValueError:
        return False
    return hmac.compare_digest(digest.hex(), digest_hex)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def client_ip(request: Request) -> str:
    """Vercel/프록시 뒤에서의 클라이언트 IP. 헤더가 없으면 소켓 주소를 쓴다."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    real = request.headers.get("x-real-ip", "").strip()
    if real:
        return real[:64]
    return (request.client.host if request.client else "")[:64]


def device_label(request: Request) -> str:
    ua = request.headers.get("user-agent", "")
    for key, name in (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows PC"), ("Macintosh", "Mac"), ("Linux", "Linux")):
        if key in ua:
            return name
    return "알 수 없는 기기"


def issue_token(conn, user_id, device: str = "알 수 없는 기기") -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=TOKEN_DAYS)
    conn.execute(
        "INSERT INTO auth_tokens (token_hash, user_id, expires_at, device_label) VALUES (%s, %s, %s, %s)",
        (token_hash(token), user_id, expires, device),
    )
    return token


def current_user_id(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="로그인이 필요해요.")
    with connect() as conn:
        row = conn.execute(
            "SELECT user_id FROM auth_tokens WHERE token_hash = %s AND expires_at > now()",
            (token_hash(authorization[7:]),),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="로그인이 만료됐어요. 다시 로그인해 주세요.")
    return row["user_id"]


# ───────── 상태 문서 검증 (프론트 validData와 동일 규칙) ─────────
def is_finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def is_valid_date(value: Any) -> bool:
    if not isinstance(value, str) or not DATE_RE.match(value):
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def validate_state(d: Any) -> Optional[str]:
    if not isinstance(d, dict) or d.get("schema") != 21:
        return "schema 21 형식이 아니에요."
    if not is_finite_number(d.get("revision")) or d["revision"] < 1:
        return "revision이 올바르지 않아요."
    if not is_finite_number(d.get("save")) or not 0 <= d["save"] <= 240:
        return "세이브 잔액이 범위를 벗어났어요."
    for key in ("curricula", "tasks", "slots", "fixed", "ledger", "closed"):
        if not isinstance(d.get(key), list):
            return f"{key} 목록이 없어요."
    settings = d.get("settings")
    if not isinstance(settings, dict) or not isinstance(settings.get("days"), list) or len(settings["days"]) != 7:
        return "설정 값이 올바르지 않아요."
    if not isinstance(d.get("rest"), dict):
        return "휴식 설정이 올바르지 않아요."
    numeric = [settings.get(k) for k in ("cap", "weekend", "start", "end", "break", "max")]
    if not all(is_finite_number(v) for v in numeric):
        return "설정 숫자 값이 올바르지 않아요."
    if settings["start"] >= settings["end"] or settings["cap"] < 30 or settings["max"] < 10:
        return "학습 시간 설정이 올바르지 않아요."
    curricula = d["curricula"]
    if not all(
        isinstance(c, dict) and isinstance(c.get("id"), str) and isinstance(c.get("name"), str)
        and is_valid_date(c.get("end"))
        for c in curricula
    ):
        return "커리큘럼 정보가 올바르지 않아요."
    curriculum_ids = {c["id"] for c in curricula}
    tasks = d["tasks"]
    if not all(
        isinstance(t, dict) and t.get("cur") in curriculum_ids
        and is_finite_number(t.get("total")) and t["total"] >= 10
        and is_finite_number(t.get("chunk")) and t["chunk"] >= 10
        for t in tasks
    ):
        return "학습 항목 정보가 올바르지 않아요."
    task_ids = {t.get("id") for t in tasks}
    for s in d["slots"]:
        if not isinstance(s, dict) or s.get("task") not in task_ids:
            return "학습 일정이 존재하지 않는 항목을 가리켜요."
        if s.get("status") not in STATUS_KEYS:
            return "학습 일정 상태가 올바르지 않아요."
        if not (is_finite_number(s.get("start")) and is_finite_number(s.get("dur"))):
            return "학습 일정 시간이 올바르지 않아요."
        if not (0 <= s["start"] <= 1440 and 0 < s["dur"] <= 1440):
            return "학습 일정 시간이 하루 범위를 벗어났어요."
        if not is_valid_date(s.get("day")):
            return "학습 일정 날짜가 올바르지 않아요."
    return None


# ───────── 요청 모델 ─────────
class Credentials(BaseModel):
    username: str = Field(..., min_length=2, max_length=20)
    password: str = Field(..., min_length=8, max_length=200)


class RegisterBody(Credentials):
    email: Optional[str] = Field(None, max_length=254)


class PasswordConfirm(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


class StateWrite(BaseModel):
    base_revision: Optional[int] = None
    data: dict


# ───────── 인증 API ─────────
@app.post("/api/v1/auth/register", status_code=201)
def register(body: RegisterBody, request: Request):
    username = body.username.strip().lower()
    if not USERNAME_RE.match(username):
        raise HTTPException(status_code=422, detail="아이디는 영문 소문자·숫자·_ 2~20자로 입력해 주세요.")
    email = normalize_email(body.email) if body.email and body.email.strip() else None
    with connect() as conn:
        with conn.transaction():
            ip = client_ip(request)
            recent = conn.execute("SELECT count(*) AS n FROM login_attempts WHERE username = %s AND ip = %s AND failed_at > now() - make_interval(mins => %s)", (REGISTER_KEY, ip, REGISTER_WINDOW_MINUTES)).fetchone()["n"]
            if recent >= REGISTER_LIMIT: raise HTTPException(status_code=429, detail=f"가입 요청이 너무 많아요. {REGISTER_WINDOW_MINUTES}분 뒤 다시 시도해 주세요.")
            row = conn.execute(
                "INSERT INTO users (username, password_hash) VALUES (%s, %s) "
                "ON CONFLICT (username) DO NOTHING RETURNING user_id",
                (username, hash_password(body.password)),
            ).fetchone()
            if not row:
                raise HTTPException(status_code=409, detail="이미 사용 중인 아이디예요.")
            R.ensure_user(conn, row["user_id"], username)
            conn.execute("INSERT INTO login_attempts (username, ip) VALUES (%s, %s)", (REGISTER_KEY, ip))
            token = issue_token(conn, row["user_id"], device_label(request))
            if email:
                conn.execute("UPDATE users SET email = %s WHERE user_id = %s", (email, row["user_id"]))
    result = {"token": token, "username": username}
    if email:
        # 메일이 안 가도 가입은 성공이다. 설정 화면에서 다시 보낼 수 있다.
        result["verification_sent"] = send_token_mail(row["user_id"], email, "verify") == "sent"
    return result


@app.post("/api/v1/auth/login")
def login(body: Credentials, request: Request):
    username = body.username.strip().lower()
    ip = client_ip(request)
    with connect() as conn:
        with conn.transaction():
            # 오래된 실패 기록은 지워서 테이블이 계속 커지지 않게 한다.
            conn.execute(
                "DELETE FROM login_attempts WHERE failed_at < now() - make_interval(mins => %s)",
                (LOGIN_WINDOW_MINUTES * 4,),
            )
            # 제한은 '아이디+IP' 단위다. 다른 사람이 내 아이디로 실패를 쌓아도 내 IP는 막히지 않는다.
            pair_failures = conn.execute(
                "SELECT count(*) AS n FROM login_attempts WHERE username = %s AND ip = %s "
                "AND failed_at > now() - make_interval(mins => %s)",
                (username, ip, LOGIN_WINDOW_MINUTES),
            ).fetchone()["n"]
            ip_failures = conn.execute(
                "SELECT count(*) AS n FROM login_attempts WHERE ip = %s "
                "AND failed_at > now() - make_interval(mins => %s)",
                (ip, LOGIN_WINDOW_MINUTES),
            ).fetchone()["n"]
            if pair_failures >= LOGIN_FAILURE_LIMIT or ip_failures >= LOGIN_IP_FAILURE_LIMIT:
                raise HTTPException(status_code=429, detail=f"로그인 실패가 많아요. {LOGIN_WINDOW_MINUTES}분 뒤 다시 시도해 주세요.")
            user = conn.execute(
                "SELECT user_id, password_hash FROM users WHERE username = %s", (username,)
            ).fetchone()
            valid = verify_password(body.password, user["password_hash"] if user else _DUMMY_HASH) and bool(user)
            if not valid:
                conn.execute("INSERT INTO login_attempts (username, ip) VALUES (%s, %s)", (username, ip))
            else:
                conn.execute("DELETE FROM login_attempts WHERE username = %s AND ip = %s", (username, ip))
                R.ensure_user(conn, user["user_id"], username)
                token = issue_token(conn, user["user_id"], device_label(request))
    if not valid:
        raise HTTPException(status_code=401, detail="아이디 또는 비밀번호가 맞지 않아요.")
    return {"token": token, "username": username}


@app.post("/api/v1/auth/logout")
def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        with connect() as conn:
            conn.execute("DELETE FROM auth_tokens WHERE token_hash = %s", (token_hash(authorization[7:]),))
    return {"ok": True}


class PasswordChange(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=200)
    new_password: str = Field(..., min_length=8, max_length=200)


@app.get("/api/v1/auth/sessions")
def list_sessions(authorization: Optional[str] = Header(None), user_id=Depends(current_user_id)):
    current = token_hash(authorization[7:])
    with connect() as conn:
        rows = conn.execute(
            "SELECT token_hash, device_label, created_at, expires_at FROM auth_tokens "
            "WHERE user_id = %s AND expires_at > now() ORDER BY created_at DESC", (user_id,)
        ).fetchall()
    return {"sessions": [{
        "id": r["token_hash"], "device": r["device_label"] or "알 수 없는 기기",
        "created_at": r["created_at"].isoformat(), "expires_at": r["expires_at"].isoformat(),
        "current": r["token_hash"] == current,
    } for r in rows]}


@app.delete("/api/v1/auth/sessions/{session_id}")
def revoke_session(session_id: str, user_id=Depends(current_user_id)):
    with connect() as conn:
        done = conn.execute("DELETE FROM auth_tokens WHERE token_hash = %s AND user_id = %s RETURNING token_hash",
                            (session_id, user_id)).fetchone()
    if not done:
        raise HTTPException(status_code=404, detail="해당 기기 로그인을 찾을 수 없어요.")
    return {"revoked": True}


@app.post("/api/v1/auth/logout-all")
def logout_all(user_id=Depends(current_user_id)):
    with connect() as conn:
        conn.execute("DELETE FROM auth_tokens WHERE user_id = %s", (user_id,))
    return {"revoked": True}


@app.post("/api/v1/auth/password")
def change_password(body: PasswordChange, authorization: Optional[str] = Header(None), user_id=Depends(current_user_id)):
    current = token_hash(authorization[7:])
    with connect() as conn:
        with conn.transaction():
            user = conn.execute("SELECT password_hash FROM users WHERE user_id = %s", (user_id,)).fetchone()
            if not user or not verify_password(body.current_password, user["password_hash"]):
                raise HTTPException(status_code=401, detail="현재 비밀번호가 맞지 않아요.")
            conn.execute("UPDATE users SET password_hash = %s WHERE user_id = %s", (hash_password(body.new_password), user_id))
            conn.execute("DELETE FROM auth_tokens WHERE user_id = %s AND token_hash <> %s", (user_id, current))
    return {"changed": True}



# ───────── 이메일 인증 · 비밀번호 재설정 ─────────
class EmailSet(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=1, max_length=200)


class TokenBody(BaseModel):
    token: str = Field(..., min_length=10, max_length=200)


class ResetRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)


class ResetConfirm(BaseModel):
    token: str = Field(..., min_length=10, max_length=200)
    new_password: str = Field(..., min_length=8, max_length=200)


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="이메일 주소 형식을 확인해 주세요.")
    return email


def _mail_ip_limited(conn, ip: str) -> bool:
    """이 IP의 메일 요청을 한 건 기록하고, 한도를 넘었는지 알려 준다."""
    recent = conn.execute(
        "SELECT count(*) AS n FROM login_attempts WHERE username = %s AND ip = %s "
        "AND failed_at > now() - make_interval(mins => %s)",
        (MAIL_KEY, ip, MAIL_WINDOW_MINUTES),
    ).fetchone()["n"]
    if recent >= MAIL_IP_LIMIT:
        return True
    conn.execute("INSERT INTO login_attempts (username, ip) VALUES (%s, %s)", (MAIL_KEY, ip))
    return False


def send_token_mail(user_id, email: str, purpose: str) -> str:
    """토큰을 만들어 저장하고 메일을 보낸다. 'sent' | 'limited'(계정별 한도) | 'failed'(발송 실패). 예외는 밖으로 내지 않는다."""
    token = secrets.token_urlsafe(32)
    ttl = timedelta(hours=VERIFY_TOKEN_HOURS) if purpose == "verify" else timedelta(minutes=RESET_TOKEN_MINUTES)
    with connect() as conn:
        with conn.transaction():
            recent = conn.execute(
                "SELECT count(*) AS n FROM email_tokens WHERE user_id = %s AND purpose = %s "
                "AND created_at > now() - make_interval(mins => %s)",
                (user_id, purpose, MAIL_WINDOW_MINUTES),
            ).fetchone()["n"]
            if recent >= MAIL_USER_LIMIT:
                return "limited"
            # 같은 용도의 이전 링크는 새 링크가 나가면 쓸 수 없게 한다.
            conn.execute(
                "UPDATE email_tokens SET used_at = now() WHERE user_id = %s AND purpose = %s AND used_at IS NULL",
                (user_id, purpose),
            )
            conn.execute(
                "INSERT INTO email_tokens (token_hash, user_id, purpose, email, expires_at) VALUES (%s, %s, %s, %s, %s)",
                (token_hash(token), user_id, purpose, email, datetime.now(timezone.utc) + ttl),
            )
    # 링크는 #fragment에 넣는다. 서버 로그와 Referer로 토큰이 새지 않게 하기 위해서다.
    link = f"{mailer.base_url()}/#{'verify' if purpose == 'verify' else 'reset'}={token}"
    subject, text, html = mailer.verification_message(link) if purpose == "verify" else mailer.reset_message(link)
    try:
        mailer.send_email(email, subject, text, html)
    except mailer.MailError as exc:
        logger.warning("%s mail not sent: %s", purpose, exc)
        return "failed"
    return "sent"


@app.get("/api/v1/auth/email")
def get_email(user_id=Depends(current_user_id)):
    with connect() as conn:
        row = conn.execute("SELECT email, email_verified_at FROM users WHERE user_id = %s", (user_id,)).fetchone()
    return {"email": row["email"], "verified": bool(row["email_verified_at"]), "mail_configured": mailer.is_configured()}


@app.put("/api/v1/auth/email")
def set_email(body: EmailSet, request: Request, user_id=Depends(current_user_id)):
    email = normalize_email(body.email)
    with connect() as conn:
        with conn.transaction():
            user = conn.execute("SELECT password_hash FROM users WHERE user_id = %s", (user_id,)).fetchone()
            if not user or not verify_password(body.password, user["password_hash"]):
                raise HTTPException(status_code=401, detail="비밀번호가 맞지 않아요.")
            if _mail_ip_limited(conn, client_ip(request)):
                raise HTTPException(status_code=429, detail="메일 요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.")
            # 주소가 바뀌면 이전 주소로 나간 인증·재설정 링크는 모두 무효가 된다.
            conn.execute("UPDATE email_tokens SET used_at = now() WHERE user_id = %s AND used_at IS NULL", (user_id,))
            conn.execute("UPDATE users SET email = %s, email_verified_at = NULL WHERE user_id = %s", (email, user_id))
    sent = send_token_mail(user_id, email, "verify") == "sent"
    return {"email": email, "verified": False, "sent": sent}


@app.delete("/api/v1/auth/email")
def remove_email(body: PasswordConfirm, user_id=Depends(current_user_id)):
    with connect() as conn:
        with conn.transaction():
            user = conn.execute("SELECT password_hash FROM users WHERE user_id = %s", (user_id,)).fetchone()
            if not user or not verify_password(body.password, user["password_hash"]):
                raise HTTPException(status_code=401, detail="비밀번호가 맞지 않아요.")
            conn.execute("DELETE FROM email_tokens WHERE user_id = %s", (user_id,))
            conn.execute("UPDATE users SET email = NULL, email_verified_at = NULL WHERE user_id = %s", (user_id,))
    return {"removed": True}


@app.post("/api/v1/auth/email/resend")
def resend_verification(request: Request, user_id=Depends(current_user_id)):
    with connect() as conn:
        with conn.transaction():
            user = conn.execute("SELECT email, email_verified_at FROM users WHERE user_id = %s", (user_id,)).fetchone()
            if not user["email"]:
                raise HTTPException(status_code=404, detail="등록된 이메일이 없어요.")
            if user["email_verified_at"]:
                raise HTTPException(status_code=409, detail="이미 인증된 이메일이에요.")
            if _mail_ip_limited(conn, client_ip(request)):
                raise HTTPException(status_code=429, detail="메일 요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.")
    status = send_token_mail(user_id, user["email"], "verify")
    if status == "limited":
        raise HTTPException(status_code=429, detail="인증 메일을 너무 자주 요청했어요. 잠시 뒤 다시 시도해 주세요.")
    if status == "failed":
        raise HTTPException(status_code=503, detail="인증 메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.")
    return {"sent": True}


def _consume_token(conn, token: str, purpose: str):
    """유효한 토큰을 한 번만 쓰도록 표시하고 행을 돌려준다. 없거나 만료·사용됐으면 None."""
    return conn.execute(
        "UPDATE email_tokens SET used_at = now() WHERE token_hash = %s AND purpose = %s "
        "AND used_at IS NULL AND expires_at > now() RETURNING user_id, email",
        (token_hash(token), purpose),
    ).fetchone()


@app.post("/api/v1/auth/email/verify")
def verify_email(body: TokenBody):
    with connect() as conn:
        with conn.transaction():
            row = _consume_token(conn, body.token, "verify")
            if not row:
                raise HTTPException(status_code=400, detail="링크가 만료됐거나 이미 사용됐어요. 설정에서 인증 메일을 다시 받아 주세요.")
            user = conn.execute("SELECT email FROM users WHERE user_id = %s", (row["user_id"],)).fetchone()
            if not user or user["email"] != row["email"]:
                raise HTTPException(status_code=400, detail="링크가 만료됐거나 이미 사용됐어요. 설정에서 인증 메일을 다시 받아 주세요.")
            taken = conn.execute(
                "SELECT 1 FROM users WHERE lower(email) = %s AND email_verified_at IS NOT NULL AND user_id <> %s",
                (row["email"], row["user_id"]),
            ).fetchone()
            if taken:
                raise HTTPException(status_code=409, detail="이미 다른 계정에서 인증된 이메일이에요.")
            conn.execute("UPDATE users SET email_verified_at = now() WHERE user_id = %s", (row["user_id"],))
    return {"verified": True}


RESET_ACCEPTED = {"accepted": True, "message": "인증된 이메일로 가입한 계정이라면 재설정 메일을 보냈어요. 메일함을 확인해 주세요."}


@app.post("/api/v1/auth/password-reset/request")
def request_password_reset(body: ResetRequest, request: Request):
    """가입 여부가 드러나지 않도록 주소가 있든 없든 같은 응답을 준다."""
    email = normalize_email(body.email)
    with connect() as conn:
        with conn.transaction():
            if _mail_ip_limited(conn, client_ip(request)):
                raise HTTPException(status_code=429, detail="요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.")
            user = conn.execute(
                "SELECT user_id FROM users WHERE lower(email) = %s AND email_verified_at IS NOT NULL", (email,)
            ).fetchone()
    if user:
        send_token_mail(user["user_id"], email, "reset")
    return RESET_ACCEPTED


@app.post("/api/v1/auth/password-reset/confirm")
def confirm_password_reset(body: ResetConfirm):
    with connect() as conn:
        with conn.transaction():
            row = _consume_token(conn, body.token, "reset")
            if not row:
                raise HTTPException(status_code=400, detail="링크가 만료됐거나 이미 사용됐어요. 재설정 메일을 다시 요청해 주세요.")
            user = conn.execute(
                "SELECT email, email_verified_at FROM users WHERE user_id = %s", (row["user_id"],)
            ).fetchone()
            if not user or not user["email_verified_at"] or user["email"] != row["email"]:
                raise HTTPException(status_code=400, detail="링크가 만료됐거나 이미 사용됐어요. 재설정 메일을 다시 요청해 주세요.")
            conn.execute("UPDATE users SET password_hash = %s WHERE user_id = %s", (hash_password(body.new_password), row["user_id"]))
            # 비밀번호를 잃어버린 상황이므로 모든 기기의 로그인과 남은 링크를 끊는다.
            conn.execute("DELETE FROM auth_tokens WHERE user_id = %s", (row["user_id"],))
            conn.execute("UPDATE email_tokens SET used_at = now() WHERE user_id = %s AND used_at IS NULL", (row["user_id"],))
            username = conn.execute("SELECT username FROM users WHERE user_id = %s", (row["user_id"],)).fetchone()["username"]
            conn.execute("DELETE FROM login_attempts WHERE username = %s", (username,))
    return {"changed": True}


@app.delete("/api/v1/auth/account")
def delete_account(body: PasswordConfirm, user_id=Depends(current_user_id)):
    with connect() as conn:
        with conn.transaction():
            user = conn.execute("SELECT username, password_hash FROM users WHERE user_id = %s", (user_id,)).fetchone()
            if not user or not verify_password(body.password, user["password_hash"]):
                raise HTTPException(status_code=401, detail="비밀번호가 맞지 않아요.")
            conn.execute("DELETE FROM login_attempts WHERE username = %s", (user["username"],))
            conn.execute("SELECT set_config('app.allow_account_ledger_delete', 'on', true)")
            conn.execute("DELETE FROM cr.save_ledger WHERE user_id = %s", (user_id,))
            conn.execute("DELETE FROM users WHERE user_id = %s", (user_id,))
            conn.execute("DELETE FROM cr.users WHERE user_id = %s", (user_id,))
    return {"deleted": True}


# ───────── 학습 상태 API ─────────
def ensure_migrated(conn, uid):
    if R._state(conn, uid, "migrated"):
        return
    row = conn.execute("SELECT data FROM user_documents WHERE user_id = %s", (uid,)).fetchone()
    try:
        if row:
            R.save_document(conn, uid, row["data"])
    except R.RelationalError as exc:
        raise HTTPException(status_code=422, detail=f"기존 데이터를 옮기지 못했어요: {exc}")
    R._set_state(conn, uid, "migrated", True)


@app.get("/api/v1/state")
def get_state(user_id=Depends(current_user_id)):
    with connect() as conn:
        with conn.transaction():
            ensure_migrated(conn, user_id)
            row = conn.execute("SELECT revision FROM user_documents WHERE user_id = %s", (user_id,)).fetchone()
            if not row:
                return {"data": None}
            doc = R.load_document(conn, user_id, row["revision"])
    return {"data": doc, "revision": row["revision"]}

# ───────── 배치 규칙 (화면 규칙과 동일, 이번 저장으로 새로 생긴 위반만 거부) ─────────
def _day_capacity(d: dict, day: str) -> int:
    if (d.get("rest") or {}).get(day):
        return 0
    if d.get("mode") == "recovery":
        return 30
    idx = (date.fromisoformat(day).weekday() + 1) % 7
    value = d["settings"]["days"][idx]
    if value:
        return value
    return d["settings"]["weekend"] if idx in (0, 6) else d["settings"]["cap"]


def rule_violations(d: dict) -> set:
    v = set()
    brk = d["settings"]["break"]
    for key in ("curricula", "tasks", "slots", "fixed"):
        ids = [x.get("id") for x in d.get(key, [])]
        if len(ids) != len(set(ids)):
            v.add(f"duplicate:{key}")
    used = {}
    for s in d["slots"]:
        if s["status"] == "CANCELLED":
            continue
        amount = s["dur"] if s["status"] == "PLANNED" else (s.get("actual") or 0)
        used[s["task"]] = used.get(s["task"], 0) + amount
    for t in d["tasks"]:
        if used.get(t["id"], 0) > t["total"]:
            v.add(f"total:{t['id']}")
        seen, cur, steps = set(), t.get("pre"), 0
        while cur and steps <= len(d["tasks"]):
            if cur == t["id"]:
                v.add(f"cycle:{t['id']}")
                break
            if cur in seen:
                break
            seen.add(cur)
            nxt = next((x.get("pre") for x in d["tasks"] if x.get("id") == cur), None)
            cur, steps = nxt, steps + 1
    by_day = {}
    for s in d["slots"]:
        if s["status"] in ("CANCELLED", "MISSED"):
            continue
        by_day.setdefault(s["day"], []).append(s)
    for day, items in by_day.items():
        items.sort(key=lambda s: s["start"])
        for i, a in enumerate(items):
            for b in items[i + 1:]:
                if b["start"] >= a["start"] + a["dur"] + brk:
                    break
                v.add(f"overlap:{a['id']}:{b['id']}")
        load = sum(s["dur"] for s in items)
        if load > _day_capacity(d, day) + 30:
            v.add(f"capacity:{day}")
    return v


def transition_violation(new: dict, old: Optional[dict]) -> Optional[str]:
    added = rule_violations(new) - (rule_violations(old) if old else set())
    if added:
        return "배치 규칙에 어긋나는 변경이에요: " + ", ".join(sorted(added)[:3])
    return None


def request_fingerprint(base: Optional[int], data: dict) -> str:
    raw = json.dumps({"base": base, "data": data}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@app.put("/api/v1/state")
def put_state(
    body: StateWrite,
    user_id=Depends(current_user_id),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    if_match: Optional[str] = Header(None, alias="If-Match"),
):
    error = validate_state(body.data)
    if error:
        raise HTTPException(status_code=422, detail=error)
    if len(json.dumps(body.data).encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=413, detail="학습 데이터가 너무 커요.")
    base = body.base_revision
    if base is None and if_match is not None:
        try:
            base = int(if_match.strip('"'))
        except ValueError:
            raise HTTPException(status_code=400, detail="If-Match 값이 올바르지 않아요.")
    new_revision = int(body.data["revision"])
    fingerprint = request_fingerprint(base, body.data)
    with connect() as conn:
        with conn.transaction():
            if idempotency_key:
                done = conn.execute(
                    "SELECT response, request_hash FROM idempotency_keys WHERE user_id = %s AND idem_key = %s",
                    (user_id, idempotency_key),
                ).fetchone()
                if done:
                    if done["request_hash"] not in (None, fingerprint):
                        raise HTTPException(
                            status_code=409,
                            detail="같은 Idempotency-Key로 다른 요청이 이미 처리됐어요.",
                        )
                    return done["response"]
            current = conn.execute(
                "SELECT revision FROM user_documents WHERE user_id = %s FOR UPDATE", (user_id,)
            ).fetchone()
            if current is not None:
                if base != current["revision"]:
                    raise HTTPException(
                        status_code=409,
                        detail="다른 기기에서 먼저 바뀌었어요. 최신 데이터를 불러와 주세요.",
                    )
                if new_revision <= current["revision"]:
                    raise HTTPException(status_code=422, detail="revision은 기존보다 커야 해요.")
                ensure_migrated(conn, user_id)
                old = R.load_document(conn, user_id, current["revision"])
            else:
                old = None
            try:
                problem = transition_violation(body.data, old)
            except ValueError:
                raise HTTPException(status_code=422, detail="학습 데이터의 날짜나 시간을 해석할 수 없어요.")
            if problem:
                raise HTTPException(status_code=422, detail=problem)
            try:
                R.save_document(conn, user_id, body.data)
            except R.RelationalError as exc:
                raise HTTPException(status_code=422, detail=str(exc))
            if current is None:
                conn.execute(
                    "INSERT INTO user_documents (user_id, revision, data) VALUES (%s, %s, %s)",
                    (user_id, new_revision, Json(body.data)),
                )
                R._set_state(conn, user_id, "migrated", True)
            else:
                conn.execute(
                    "UPDATE user_documents SET revision = %s, data = %s, updated_at = now() WHERE user_id = %s",
                    (new_revision, Json(body.data), user_id),
                )
            response = {"revision": new_revision}
            if idempotency_key:
                conn.execute(
                    "INSERT INTO idempotency_keys (user_id, idem_key, response, request_hash) VALUES (%s, %s, %s, %s)",
                    (user_id, idempotency_key, Json(response), fingerprint),
                )
    return response

app.include_router(push.build_router(connect, current_user_id, client_ip, device_label))
app.include_router(coach.build_router(connect, current_user_id, ensure_migrated, R.load_document))


@app.get("/health")
def health():
    return {"status": "ok", "version": "3.1.0"}


if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
