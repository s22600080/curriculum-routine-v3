"""SQLite 저장소. 스키마 버전 관리(순번 마이그레이션)와 완료 기록 보호를 담당한다."""
import json
import sqlite3
from contextlib import contextmanager

# 순번 마이그레이션: 이미 적용된 번호는 다시 실행하지 않는다. 새 변경은 끝에 추가만 한다.
MIGRATIONS = [
    (1, """
    CREATE TABLE snapshots(
      rev INTEGER PRIMARY KEY AUTOINCREMENT,
      schema_version INTEGER NOT NULL,
      data TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE completion_records(
      slot_id TEXT PRIMARY KEY,
      day TEXT,
      planned_min INTEGER,
      actual_min INTEGER,
      first_seen_rev INTEGER NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    -- 완료 기록은 삭제할 수 없다 (AGENTS.md 규칙 2)
    CREATE TRIGGER completion_no_delete BEFORE DELETE ON completion_records
    BEGIN SELECT RAISE(ABORT, 'completion_records is append-only'); END;
    CREATE TRIGGER completion_no_update BEFORE UPDATE OF slot_id, day, planned_min, first_seen_rev
    ON completion_records
    BEGIN SELECT RAISE(ABORT, 'completion_records is append-only'); END;
    """),
]
CURRENT_VERSION = MIGRATIONS[-1][0]
MAX_SNAPSHOTS = 50


def connect(path):
    c = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA busy_timeout=5000")
    return c


def migrate(c):
    c.execute("CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))")
    done = {r[0] for r in c.execute("SELECT version FROM schema_version")}
    if done and max(done) > CURRENT_VERSION:
        raise RuntimeError("DB가 이 프로그램보다 새 버전입니다. 프로그램을 업데이트하세요.")
    for v, sql in MIGRATIONS:
        if v in done:
            continue
        c.execute("BEGIN IMMEDIATE")
        try:
            for stmt in _split(sql):
                c.execute(stmt)
            c.execute("INSERT INTO schema_version(version) VALUES(?)", (v,))
            c.execute("COMMIT")
        except Exception:
            c.execute("ROLLBACK")
            raise


def _split(sql):
    # 트리거 본문의 ';' 때문에 단순 split 하지 않고 sqlite3.complete_statement 로 나눈다
    buf, out = "", []
    for line in sql.splitlines():
        buf += line + "\n"
        if sqlite3.complete_statement(buf):
            if buf.strip():
                out.append(buf.strip())
            buf = ""
    return out


@contextmanager
def tx(c):
    c.execute("BEGIN IMMEDIATE")
    try:
        yield c
        c.execute("COMMIT")
    except Exception:
        c.execute("ROLLBACK")
        raise


def latest(c):
    r = c.execute("SELECT rev, schema_version, data, created_at FROM snapshots ORDER BY rev DESC LIMIT 1").fetchone()
    return r


def done_ids(c):
    return {r[0] for r in c.execute("SELECT slot_id FROM completion_records")}


def save_snapshot(c, state, reason):
    """저장 + 새로 완료된 슬롯을 완료 기록에 추가. 새 rev 반환."""
    with tx(c):
        cur = c.execute(
            "INSERT INTO snapshots(schema_version,data,reason) VALUES(?,?,?)",
            (CURRENT_VERSION, json.dumps(state, ensure_ascii=False, separators=(",", ":")), reason),
        )
        rev = cur.lastrowid
        for s in state.get("slots", []):
            if isinstance(s, dict) and s.get("status") == "DONE" and s.get("id") is not None:
                c.execute(
                    "INSERT OR IGNORE INTO completion_records(slot_id,day,planned_min,actual_min,first_seen_rev) VALUES(?,?,?,?,?)",
                    (str(s["id"]), str(s.get("day")), s.get("min"), s.get("act"), rev),
                )
                # 실제 시간 보정은 허용(이력은 snapshots 에 남음)
                c.execute("UPDATE completion_records SET actual_min=? WHERE slot_id=?", (s.get("act"), str(s["id"])))
        c.execute("DELETE FROM snapshots WHERE rev <= ? AND reason NOT IN ('import','reset','migrate-localstorage')", (rev - MAX_SNAPSHOTS,))
    return rev
