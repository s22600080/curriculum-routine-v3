import os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["MYCURREN_DB"] = os.path.join(tempfile.mkdtemp(), "a.db")
from fastapi.testclient import TestClient
from backend import main, ai
H = lambda: {"X-Session": main.TOKEN}

class T(unittest.TestCase):
    @classmethod
    def setUpClass(c): c.cm = TestClient(main.app); c.c = c.cm.__enter__()
    @classmethod
    def tearDownClass(c): c.cm.__exit__(None, None, None)
    def setUp(self):
        os.environ.pop("ANTHROPIC_API_KEY", None); ai._calls.clear(); self.orig = ai.transport
    def tearDown(self): ai.transport = self.orig

    def test_disabled_without_key(self):
        self.assertFalse(self.c.get("/api/ai/status", headers=H()).json()["enabled"])
        r = self.c.post("/api/ai/json", headers=H(), json={"prompt": "x"})
        self.assertEqual(r.status_code, 503); self.assertEqual(r.json()["detail"]["code"], "AI_DISABLED")

    def test_auth(self):
        self.assertEqual(self.c.post("/api/ai/json", json={"prompt": "x"}).status_code, 401)

    def test_success_and_key_not_leaked(self):
        os.environ["ANTHROPIC_API_KEY"] = "sk-test-secret"; seen = {}
        def fake(payload, key):
            seen["key"], seen["p"] = key, payload
            return {"content": [{"type": "text", "text": '```json\n{"items": [1]}\n```'}]}
        ai.transport = fake
        r = self.c.post("/api/ai/json", headers=H(), json={"prompt": "퀴즈"})
        self.assertEqual(r.json(), {"result": {"items": [1]}})
        self.assertEqual(seen["key"], "sk-test-secret"); self.assertNotIn("sk-test", r.text)
        self.assertNotIn("sk-test", self.c.get("/").text)
        self.assertEqual(seen["p"]["model"], "claude-haiku-5-5")

    def test_bad_output_and_upstream_error(self):
        os.environ["ANTHROPIC_API_KEY"] = "k"
        ai.transport = lambda p, k: {"content": [{"type": "text", "text": "죄송합니다"}]}
        self.assertEqual(self.c.post("/api/ai/json", headers=H(), json={"prompt": "x"}).status_code, 502)
        def boom(p, k): raise ai.AiError(502, "UPSTREAM_529", "AI 서비스 오류(529)")
        ai.transport = boom
        self.assertEqual(self.c.post("/api/ai/json", headers=H(), json={"prompt": "x"}).json()["detail"]["code"], "UPSTREAM_529")

    def test_limits(self):
        os.environ["ANTHROPIC_API_KEY"] = "k"
        ai.transport = lambda p, k: {"content": [{"type": "text", "text": "{}"}]}
        self.assertEqual(self.c.post("/api/ai/json", headers=H(), json={"prompt": "a" * 20001}).status_code, 413)
        for _ in range(ai.RATE_LIMIT): self.assertEqual(self.c.post("/api/ai/json", headers=H(), json={"prompt": "x"}).status_code, 200)
        self.assertEqual(self.c.post("/api/ai/json", headers=H(), json={"prompt": "x"}).status_code, 429)

    def test_parse_variants(self):
        self.assertEqual(ai.parse_json('앞말 {"a":1} 뒷말'), {"a": 1})
        with self.assertRaises(ai.AiError): ai.parse_json("없음")
if __name__ == "__main__": unittest.main()
