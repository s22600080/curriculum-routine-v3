import os
import sys
import unittest
from unittest import mock

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BACKEND)

import ai  # noqa: E402
import app as api  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


class AiModule(unittest.TestCase):
    def setUp(self):
        ai._calls.clear()

    def test_disabled_without_key(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(ai.enabled())
            with self.assertRaises(ai.AiError) as cm:
                ai.ask_json("hi")
            self.assertEqual(cm.exception.status, 503)

    def test_parse_fenced_json(self):
        self.assertEqual(ai.parse_json('```json\n{"a": 1}\n```'), {"a": 1})

    def test_parse_json_with_surrounding_text(self):
        self.assertEqual(ai.parse_json('설명 {"a": 2} 끝'), {"a": 2})

    def test_bad_output_raises_502(self):
        with self.assertRaises(ai.AiError) as cm:
            ai.parse_json("JSON이 아님")
        self.assertEqual(cm.exception.status, 502)

    def test_ask_json_uses_transport(self):
        fake = mock.Mock(return_value={"content": [{"type": "text", "text": '{"ok": true}'}]})
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "k"}), mock.patch.object(ai, "transport", fake):
            self.assertEqual(ai.ask_json("질문"), {"ok": True})
        payload = fake.call_args[0][0]
        self.assertEqual(payload["messages"][0]["content"], "질문")

    def test_prompt_too_large(self):
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "k"}):
            with self.assertRaises(ai.AiError) as cm:
                ai.ask_json("가" * (ai.MAX_PROMPT + 1))
            self.assertEqual(cm.exception.status, 413)

    def test_rate_limit(self):
        fake = mock.Mock(return_value={"content": [{"type": "text", "text": "{}"}]})
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "k"}), mock.patch.object(ai, "transport", fake):
            for _ in range(ai.RATE_LIMIT):
                ai.ask_json("q")
            with self.assertRaises(ai.AiError) as cm:
                ai.ask_json("q")
            self.assertEqual(cm.exception.status, 429)


class AiRoutes(unittest.TestCase):
    def setUp(self):
        ai._calls.clear()
        api.app.dependency_overrides[api.current_user_id] = lambda: "test-user"
        self.client = TestClient(api.app)

    def tearDown(self):
        api.app.dependency_overrides.clear()

    def test_status_disabled(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            r = self.client.get("/api/v1/ai/status")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"enabled": False, "model": None})

    def test_json_route_returns_result(self):
        fake = mock.Mock(return_value={"content": [{"type": "text", "text": '{"q": "1"}'}]})
        with mock.patch.dict(os.environ, {"ANTHROPIC_API_KEY": "k"}), mock.patch.object(ai, "transport", fake):
            r = self.client.post("/api/v1/ai/json", json={"prompt": "문제 만들어 줘"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"result": {"q": "1"}})

    def test_json_route_disabled_returns_503(self):
        with mock.patch.dict(os.environ, {}, clear=True):
            r = self.client.post("/api/v1/ai/json", json={"prompt": "x"})
        self.assertEqual(r.status_code, 503)

    def test_json_route_rejects_empty_prompt(self):
        r = self.client.post("/api/v1/ai/json", json={"prompt": ""})
        self.assertEqual(r.status_code, 422)

    def test_requires_login(self):
        api.app.dependency_overrides.clear()
        r = TestClient(api.app).get("/api/v1/ai/status")
        self.assertEqual(r.status_code, 401)


if __name__ == "__main__":
    unittest.main()
