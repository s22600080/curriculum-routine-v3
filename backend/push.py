"""Web Push 알림: 구독 관리와 학습 일정 시작 전 알림 발송.

환경 변수 (Vercel 환경 변수에만 보관, Git에 넣지 않는다):
  VAPID_PUBLIC_KEY   브라우저가 구독할 때 쓰는 공개키 (base64url)
  VAPID_PRIVATE_KEY  서버 서명용 비공개키 (base64url, 32바이트). scripts/generate_vapid_keys.py로 만든다
  VAPID_SUBJECT      연락처. 예: mailto:you@example.com
  CRON_SECRET        /api/v1/push/run을 호출할 수 있는 주기 실행기용 비밀값
  PUSH_LEAD_MINUTES  일정 시작 몇 분 전에 알릴지 (기본 10)

값이 없으면 푸시 기능만 꺼지고 나머지 서비스는 그대로 동작한다.
"""
import hmac
import json
import logging
import os
import time
from typing import Callable, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

logger = logging.getLogger("curriculum_routine.push")

# 서버가 사용자가 준 주소로 요청을 보내므로(SSRF) 알려진 푸시 서비스로만 허용한다.
ALLOWED_PUSH_HOSTS = (
    "fcm.googleapis.com",
    "push.services.mozilla.com",
    "push.apple.com",
    "notify.windows.com",
)
MAX_SUBSCRIPTIONS_PER_USER = 5
MAX_ENDPOINT_LENGTH = 2048
FAILURES_BEFORE_REMOVAL = 5
TEST_LIMIT = 5
TEST_WINDOW_MINUTES = 60
RUN_BATCH_LIMIT = 500
RUN_TIME_BUDGET_SECONDS = 20
SERVICE_TZ = "Asia/Seoul"  # relational.py의 일정 저장 기준과 같다
TEST_KEY = "[push-test]"


class PushGone(Exception):
    """구독이 만료됐다(404/410). 삭제해야 한다."""


class PushError(Exception):
    """일시적이거나 알 수 없는 발송 실패."""


def is_configured() -> bool:
    return bool(os.getenv("VAPID_PUBLIC_KEY") and os.getenv("VAPID_PRIVATE_KEY") and os.getenv("VAPID_SUBJECT"))


def lead_minutes() -> int:
    try:
        return max(1, min(120, int(os.getenv("PUSH_LEAD_MINUTES", "10"))))
    except ValueError:
        return 10


def endpoint_allowed(endpoint: str) -> bool:
    if len(endpoint) > MAX_ENDPOINT_LENGTH:
        return False
    try:
        parsed = urlparse(endpoint)
        host = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        return False
    if parsed.scheme != "https" or parsed.username or parsed.password or port not in (None, 443):
        return False
    return any(host == allowed or host.endswith("." + allowed) for allowed in ALLOWED_PUSH_HOSTS)


def send_web_push(subscription: dict, payload: str) -> None:
    """실제 발송. 테스트에서는 이 함수를 바꿔 끼운다."""
    from py_vapid import Vapid
    from pywebpush import WebPushException, webpush

    try:
        webpush(
            subscription_info=subscription,
            data=payload,
            vapid_private_key=Vapid.from_raw(os.environ["VAPID_PRIVATE_KEY"].encode()),
            vapid_claims={"sub": os.environ["VAPID_SUBJECT"]},  # pywebpush가 dict를 수정하므로 매번 새로 만든다
            ttl=600,
            timeout=10,
        )
    except WebPushException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            raise PushGone() from None
        logger.warning("web push failed: HTTP %s", status)
        raise PushError(str(status)) from None
    except OSError as exc:
        logger.warning("web push unreachable: %s", type(exc).__name__)
        raise PushError("network") from None


class Keys(BaseModel):
    p256dh: str = Field(..., min_length=20, max_length=200, pattern=r"^[A-Za-z0-9_-]+=*$")
    auth: str = Field(..., min_length=10, max_length=100, pattern=r"^[A-Za-z0-9_-]+=*$")


class SubscribeBody(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=MAX_ENDPOINT_LENGTH)
    keys: Keys


class UnsubscribeBody(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=MAX_ENDPOINT_LENGTH)


def build_router(connect: Callable, current_user_id: Callable, client_ip: Callable, device_label: Callable) -> APIRouter:
    router = APIRouter()

    def deliver(conn, user_id, payload: dict) -> dict:
        """사용자의 모든 구독으로 보낸다. 만료된 구독은 지운다."""
        subs = conn.execute(
            "SELECT sub_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = %s", (user_id,)
        ).fetchall()
        result = {"sent": 0, "removed": 0, "failed": 0}
        body = json.dumps(payload, ensure_ascii=False)
        for sub in subs:
            info = {"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}}
            try:
                send_web_push(info, body)
            except PushGone:
                conn.execute("DELETE FROM push_subscriptions WHERE sub_id = %s", (sub["sub_id"],))
                result["removed"] += 1
            except PushError:
                failures = conn.execute(
                    "UPDATE push_subscriptions SET failure_count = failure_count + 1 WHERE sub_id = %s RETURNING failure_count",
                    (sub["sub_id"],),
                ).fetchone()
                if failures and failures["failure_count"] >= FAILURES_BEFORE_REMOVAL:
                    conn.execute("DELETE FROM push_subscriptions WHERE sub_id = %s", (sub["sub_id"],))
                    result["removed"] += 1
                else:
                    result["failed"] += 1
            else:
                conn.execute(
                    "UPDATE push_subscriptions SET failure_count = 0, last_success_at = now() WHERE sub_id = %s",
                    (sub["sub_id"],),
                )
                result["sent"] += 1
        return result

    @router.get("/api/v1/push/config")
    def push_config():
        return {"enabled": is_configured(), "public_key": os.getenv("VAPID_PUBLIC_KEY") if is_configured() else None}

    @router.get("/api/v1/push/subscriptions")
    def list_subscriptions(user_id=Depends(current_user_id)):
        with connect() as conn:
            rows = conn.execute(
                "SELECT device_label, created_at, last_success_at FROM push_subscriptions WHERE user_id = %s ORDER BY created_at",
                (user_id,),
            ).fetchall()
        return {"subscriptions": [{
            "device": r["device_label"] or "알 수 없는 기기",
            "created_at": r["created_at"].isoformat(),
            "last_success_at": r["last_success_at"].isoformat() if r["last_success_at"] else None,
        } for r in rows]}

    @router.post("/api/v1/push/subscribe", status_code=201)
    def subscribe(body: SubscribeBody, request: Request, user_id=Depends(current_user_id)):
        if not is_configured():
            raise HTTPException(status_code=503, detail="이 서버에서는 푸시 알림을 아직 쓸 수 없어요.")
        if not endpoint_allowed(body.endpoint):
            raise HTTPException(status_code=422, detail="지원하지 않는 푸시 구독 주소예요.")
        with connect() as conn:
            with conn.transaction():
                existing = conn.execute("SELECT user_id FROM push_subscriptions WHERE endpoint = %s", (body.endpoint,)).fetchone()
                if not existing:
                    count = conn.execute("SELECT count(*) AS n FROM push_subscriptions WHERE user_id = %s", (user_id,)).fetchone()["n"]
                    if count >= MAX_SUBSCRIPTIONS_PER_USER:
                        raise HTTPException(status_code=409, detail=f"알림을 받는 기기는 {MAX_SUBSCRIPTIONS_PER_USER}대까지예요. 안 쓰는 기기의 알림을 먼저 꺼 주세요.")
                # 같은 브라우저에서 다른 계정으로 로그인한 경우 구독은 지금 계정으로 옮겨진다.
                conn.execute(
                    "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, device_label) VALUES (%s, %s, %s, %s, %s) "
                    "ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, "
                    "auth = EXCLUDED.auth, device_label = EXCLUDED.device_label, failure_count = 0",
                    (user_id, body.endpoint, body.keys.p256dh, body.keys.auth, device_label(request)),
                )
        return {"subscribed": True}

    @router.delete("/api/v1/push/subscribe")
    def unsubscribe(body: UnsubscribeBody, user_id=Depends(current_user_id)):
        with connect() as conn:
            conn.execute("DELETE FROM push_subscriptions WHERE endpoint = %s AND user_id = %s", (body.endpoint, user_id))
        return {"unsubscribed": True}

    @router.post("/api/v1/push/test")
    def send_test(request: Request, user_id=Depends(current_user_id)):
        if not is_configured():
            raise HTTPException(status_code=503, detail="이 서버에서는 푸시 알림을 아직 쓸 수 없어요.")
        with connect() as conn:
            with conn.transaction():
                key = f"{TEST_KEY}{user_id}"
                recent = conn.execute(
                    "SELECT count(*) AS n FROM login_attempts WHERE username = %s AND failed_at > now() - make_interval(mins => %s)",
                    (key, TEST_WINDOW_MINUTES),
                ).fetchone()["n"]
                if recent >= TEST_LIMIT:
                    raise HTTPException(status_code=429, detail="테스트 알림을 너무 자주 보냈어요. 잠시 뒤 다시 시도해 주세요.")
                conn.execute("INSERT INTO login_attempts (username, ip) VALUES (%s, %s)", (key, client_ip(request)))
            result = deliver(conn, user_id, {"title": "커리큘럼 루틴", "body": "알림이 잘 도착했어요.", "url": "/", "tag": "push-test"})
        if result["sent"] == 0:
            raise HTTPException(status_code=409 if result["removed"] and not result["failed"] else 502,
                                detail="알림을 보내지 못했어요. 이 기기에서 알림을 껐다가 다시 켜 보세요.")
        return result

    @router.api_route("/api/v1/push/run", methods=["GET", "POST"])
    def run_reminders(authorization: Optional[str] = Header(None)):
        """주기 실행기(Vercel Cron, GitHub Actions 등)가 부르는 엔드포인트. 곧 시작할 일정을 알린다."""
        secret = os.getenv("CRON_SECRET")
        if not secret:
            raise HTTPException(status_code=503, detail="주기 실행이 설정되지 않았어요.")
        supplied = authorization[7:] if authorization and authorization.startswith("Bearer ") else ""
        if not hmac.compare_digest(supplied.encode(), secret.encode()):
            raise HTTPException(status_code=401, detail="권한이 없어요.")
        if not is_configured():
            raise HTTPException(status_code=503, detail="푸시 알림이 설정되지 않았어요.")
        started = time.monotonic()
        totals = {"slots": 0, "notified": 0, "sent": 0, "removed": 0, "failed": 0}
        with connect() as conn:
            conn.execute("DELETE FROM push_sent WHERE sent_at < now() - interval '2 days'")
            due = conn.execute(
                "SELECT s.slot_id, s.user_id, s.start_at, COALESCE(t.title, '학습') AS title, "
                "to_char(s.start_at AT TIME ZONE %s, 'HH24:MI') AS hhmm "
                "FROM cr.slots s LEFT JOIN cr.tasks t ON t.task_id = s.task_id AND t.user_id = s.user_id "
                "WHERE s.deleted_at IS NULL AND s.status IN ('PLANNED', 'CONFIRMED') "
                "AND s.start_at > now() AND s.start_at <= now() + make_interval(mins => %s) "
                "AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = s.user_id) "
                "ORDER BY s.start_at LIMIT %s",
                (SERVICE_TZ, lead_minutes(), RUN_BATCH_LIMIT),
            ).fetchall()
            totals["slots"] = len(due)
            for slot in due:
                if time.monotonic() - started > RUN_TIME_BUDGET_SECONDS:
                    break  # 남은 일정은 다음 실행에서 처리한다
                claimed = conn.execute(
                    "INSERT INTO push_sent (slot_id, start_at, user_id) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING RETURNING 1",
                    (slot["slot_id"], slot["start_at"], slot["user_id"]),
                ).fetchone()
                if not claimed:
                    continue
                result = deliver(conn, slot["user_id"], {
                    "title": "곧 시작해요", "body": f"{slot['title']} · {slot['hhmm']}", "url": "/", "tag": str(slot["slot_id"]),
                })
                if result["sent"] == 0 and result["failed"]:
                    # 일시적 실패만 있었다면 기록을 지워 다음 실행에서 다시 시도한다.
                    conn.execute("DELETE FROM push_sent WHERE slot_id = %s AND start_at = %s", (slot["slot_id"], slot["start_at"]))
                else:
                    totals["notified"] += 1
                for key in ("sent", "removed", "failed"):
                    totals[key] += result[key]
        return totals

    return router
