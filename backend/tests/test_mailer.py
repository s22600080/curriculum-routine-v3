"""메일 모듈 단위 테스트 (DB·네트워크 불필요)."""
import json
import sys
import urllib.error
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import mailer  # noqa: E402


def test_unconfigured_mailer_refuses_to_send(monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("MAIL_FROM", raising=False)
    assert mailer.is_configured() is False
    with pytest.raises(mailer.MailError):
        mailer.send_email("a@example.test", "s", "t", "<p>h</p>")


def test_send_posts_expected_payload_to_resend(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("MAIL_FROM", "Routine <noreply@example.test>")
    seen = {}

    class Response:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    def fake_urlopen(request, timeout):
        seen["url"] = request.full_url
        seen["auth"] = request.get_header("Authorization")
        seen["body"] = json.loads(request.data)
        seen["timeout"] = timeout
        return Response()

    monkeypatch.setattr(mailer.urllib.request, "urlopen", fake_urlopen)
    mailer.send_email("user@example.test", "제목", "본문", "<p>본문</p>")
    assert seen["url"] == "https://api.resend.com/emails"
    assert seen["auth"] == "Bearer re_test_key"
    assert seen["body"]["to"] == ["user@example.test"] and seen["body"]["from"].startswith("Routine")
    assert seen["timeout"] == mailer.TIMEOUT_SECONDS


def test_provider_errors_become_mail_error_without_leaking_secrets(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "re_secret_value")
    monkeypatch.setenv("MAIL_FROM", "noreply@example.test")

    def reject(request, timeout):
        raise urllib.error.HTTPError(request.full_url, 403, "forbidden", {}, None)

    monkeypatch.setattr(mailer.urllib.request, "urlopen", reject)
    with pytest.raises(mailer.MailError) as info:
        mailer.send_email("user@example.test", "s", "t", "h")
    assert "re_secret_value" not in str(info.value) and "user@example.test" not in str(info.value)


def test_links_use_fragment_and_configured_base(monkeypatch):
    monkeypatch.setenv("APP_BASE_URL", "https://example.test/")
    assert mailer.base_url() == "https://example.test"
    subject, text, html = mailer.reset_message("https://example.test/#reset=abc")
    assert "https://example.test/#reset=abc" in text and "https://example.test/#reset=abc" in html
