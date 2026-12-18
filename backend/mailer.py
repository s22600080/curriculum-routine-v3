"""Resend로 메일을 보내는 얇은 래퍼. 표준 라이브러리만 쓴다.

필요한 환경 변수 (Vercel 환경 변수에만 보관하고 Git에 넣지 않는다):
  RESEND_API_KEY  Resend에서 발급한 API 키
  MAIL_FROM       Resend에서 검증한 발신 주소, 예: "커리큘럼 루틴 <noreply@your-domain>"
  APP_BASE_URL    메일 링크의 기준 주소 (기본값: 배포 주소)

Resend 테스트 발신 주소(onboarding@resend.dev)는 계정 소유자 본인에게만 보낼 수 있다.
실제 사용자에게 보내려면 도메인 검증이 필요하다.
"""
import json
import logging
import os
import urllib.error
import urllib.request

logger = logging.getLogger("curriculum_routine.mailer")

RESEND_URL = "https://api.resend.com/emails"
DEFAULT_BASE_URL = "https://curriculum-routine-v3.vercel.app"
TIMEOUT_SECONDS = 10


class MailError(Exception):
    """메일을 보내지 못했다. 메시지에 수신자 주소나 키를 넣지 않는다."""


def is_configured() -> bool:
    return bool(os.getenv("RESEND_API_KEY") and os.getenv("MAIL_FROM"))


def base_url() -> str:
    return (os.getenv("APP_BASE_URL") or DEFAULT_BASE_URL).rstrip("/")


def send_email(to: str, subject: str, text: str, html: str) -> None:
    api_key = os.getenv("RESEND_API_KEY")
    sender = os.getenv("MAIL_FROM")
    if not api_key or not sender:
        raise MailError("메일 발송이 설정되지 않았어요.")
    payload = json.dumps({"from": sender, "to": [to], "subject": subject, "text": text, "html": html}).encode("utf-8")
    request = urllib.request.Request(
        RESEND_URL,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "curriculum-routine/3",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            if response.status >= 300:
                raise MailError(f"메일 서비스가 {response.status}를 돌려줬어요.")
    except urllib.error.HTTPError as exc:
        logger.warning("resend rejected the message: HTTP %s", exc.code)
        raise MailError(f"메일 서비스가 {exc.code}를 돌려줬어요.") from None
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("resend unreachable: %s", type(exc).__name__)
        raise MailError("메일 서비스에 연결하지 못했어요.") from None


def verification_message(link: str) -> tuple:
    subject = "[커리큘럼 루틴] 이메일 주소를 확인해 주세요"
    text = (
        "커리큘럼 루틴 계정에 이 이메일 주소를 연결하려면 아래 링크를 열어 주세요. 링크는 24시간 동안 유효해요.\n\n"
        f"{link}\n\n본인이 요청하지 않았다면 이 메일을 무시해 주세요."
    )
    html = (
        "<p>커리큘럼 루틴 계정에 이 이메일 주소를 연결하려면 아래 링크를 열어 주세요. 링크는 24시간 동안 유효해요.</p>"
        f'<p><a href="{link}">이메일 주소 확인하기</a></p>'
        "<p>본인이 요청하지 않았다면 이 메일을 무시해 주세요.</p>"
    )
    return subject, text, html


def reset_message(link: str) -> tuple:
    subject = "[커리큘럼 루틴] 비밀번호 재설정"
    text = (
        "비밀번호 재설정을 요청하셨어요. 아래 링크에서 새 비밀번호를 정해 주세요. 링크는 30분 동안, 한 번만 쓸 수 있어요.\n\n"
        f"{link}\n\n본인이 요청하지 않았다면 이 메일을 무시해 주세요. 비밀번호는 바뀌지 않아요."
    )
    html = (
        "<p>비밀번호 재설정을 요청하셨어요. 아래 링크에서 새 비밀번호를 정해 주세요. 링크는 30분 동안, 한 번만 쓸 수 있어요.</p>"
        f'<p><a href="{link}">새 비밀번호 정하기</a></p>'
        "<p>본인이 요청하지 않았다면 이 메일을 무시해 주세요. 비밀번호는 바뀌지 않아요.</p>"
    )
    return subject, text, html
