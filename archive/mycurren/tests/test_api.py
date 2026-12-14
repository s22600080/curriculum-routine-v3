import os, sys, tempfile, sqlite3, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
tmp = tempfile.mkdtemp()
os.environ["MYCURREN_DB"] = os.path.join(tmp, "t.db")
from fastapi.testclient import TestClient
from backend import main, db

H = lambda: {"X-Session": main.TOKEN}
def slot(i, status="PLANNED", **k): return {**dict(id=i, day="2026-12-14", status=status, min=30, act=None), **k}

class T(unittest.TestCase):
    @classmethod
    def setUpClass(c):
        c.cm = TestClient(main.app); c.client = c.cm.__enter__()
    @classmethod
    def tearDownClass(c): c.cm.__exit__(None, None, None)
    def setUp(self):
        self.client.post("/api/reset", headers=H())
        r = self.client.get("/api/state", headers=H()).json()
        self.rev = r["rev"]

    def put(self, state, rev=None, **kw):
        return self.client.put("/api/state", headers=H(), json={"base_rev": self.rev if rev is None else rev, "state": state, **kw})

    def test_auth_required(self):
        self.assertEqual(self.client.get("/api/state").status_code, 401)
        self.assertEqual(self.client.get("/api/state", headers={"X-Session": "x"}).status_code, 401)

    def test_host_guard(self):
        r = self.client.get("/api/health", headers={"host": "evil.com"})
        self.assertEqual(r.status_code, 403)

    def test_index_injects_token(self):
        r = self.client.get("/")
        self.assertIn('name="mc-session"', r.text); self.assertIn(main.TOKEN, r.text)

    def test_roundtrip_and_rev(self):
        r = self.put({"slots": [slot("a")], "notes": {"k": "한글"}}); self.assertEqual(r.status_code, 200)
        g = self.client.get("/api/state", headers=H()).json()
        self.assertEqual(g["state"]["notes"]["k"], "한글"); self.assertEqual(g["rev"], r.json()["rev"])

    def test_conflict_409(self):
        self.put({"slots": [slot("a")]})
        r = self.put({"slots": [slot("a")]}, rev=self.rev)  # stale
        self.assertEqual(r.status_code, 409)

    def test_validation(self):
        for bad in ({"slots": "x"}, {}, {"slots": [{"no": 1}]}):
            self.assertEqual(self.put(bad).status_code, 422)

    def test_done_slot_cannot_vanish(self):
        r = self.put({"slots": [slot("a", "DONE", act=25), slot("b")]}); self.rev = r.json()["rev"]
        r2 = self.put({"slots": [slot("b")]})
        self.assertEqual(r2.status_code, 409); self.assertIn("a", r2.json()["detail"]["missing"])
        # 완료 슬롯이 남아 있으면 통과
        self.assertEqual(self.put({"slots": [slot("a", "DONE", act=30), slot("b")]}).status_code, 200)

    def test_completion_table_append_only(self):
        self.put({"slots": [slot("z", "DONE", act=10)]})
        c = main.app.state.db
        with self.assertRaises(sqlite3.DatabaseError): c.execute("DELETE FROM completion_records WHERE slot_id='z'")
        with self.assertRaises(sqlite3.DatabaseError): c.execute("UPDATE completion_records SET day='x' WHERE slot_id='z'")
        c.execute("UPDATE completion_records SET actual_min=33 WHERE slot_id='z'")  # 실제 시간 보정은 허용

    def test_reset_keeps_history_and_unblocks(self):
        r = self.put({"slots": [slot("d", "DONE")]}); self.rev = r.json()["rev"]
        rr = self.client.post("/api/reset", headers=H()).json()
        self.assertEqual(self.client.get("/api/state", headers=H()).json()["state"], {"slots": []})
        self.assertIn("d", {x["slot_id"] for x in self.client.get("/api/completions", headers=H()).json()})
        rev = self.client.get("/api/state", headers=H()).json()["rev"]
        self.assertEqual(self.put({"slots": [slot("n")]}, rev=rev).status_code, 200)
        # 초기화 전 상태 복원 가능
        self.assertEqual(self.client.post(f"/api/restore/{rr['previous_rev']}", headers=H()).status_code, 200)

    def test_import_needs_confirm(self):
        self.put({"slots": [slot("a")]})
        r = self.client.post("/api/import", headers=H(), json={"state": {"slots": []}})
        self.assertEqual(r.status_code, 409)
        self.assertEqual(self.client.post("/api/import", headers=H(), json={"state": {"slots": []}, "confirm": True}).status_code, 200)

    def test_migration_idempotent(self):
        c = db.connect(os.path.join(tmp, "m.db")); db.migrate(c); db.migrate(c)
        self.assertEqual(c.execute("SELECT max(version) FROM schema_version").fetchone()[0], db.CURRENT_VERSION)
        c.execute("INSERT INTO schema_version(version) VALUES(999)")
        with self.assertRaises(RuntimeError): db.migrate(c)

    def test_snapshot_pruning_keeps_protected(self):
        for i in range(db.MAX_SNAPSHOTS + 5):
            self.rev = self.put({"slots": [slot(f"s{i}")]}).json()["rev"]
        n = len(self.client.get("/api/snapshots", headers=H()).json())
        self.assertLessEqual(n, db.MAX_SNAPSHOTS + 10)
if __name__ == "__main__": unittest.main()
