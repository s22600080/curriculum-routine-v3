"""Round-trip check: schema-21 document -> cr.* tables -> schema-21 document must be identical.

Usage: DATABASE_URL=... python backend/tests/roundtrip_check.py
Creates a temporary user in schema cr and removes it afterwards.
"""
import os
import sys
import uuid
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import relational as R  # noqa: E402


def settings():
    return {"cap": 120, "weekend": 90, "start": 540, "end": 1320, "break": 10, "max": 50,
            "days": [0, 0, 0, 0, 0, 0, 0]}


def sample_doc(rev):
    return {
        "schema": 21, "revision": rev, "save": 50, "mode": "low", "recovery": 1,
        "settings": settings(), "rest": {}, "session": None, "closed": [],
        "curricula": [
            {"id": "c1", "name": "시험 준비", "end": "2026-12-31", "color": "#4c7ef3"},
            {"id": "c2", "name": "독서", "end": "2027-01-15", "color": "#1f9d6b"},
        ],
        "tasks": [
            {"id": "t1", "cur": "c1", "title": "기초", "total": 300, "chunk": 40, "position": 0, "url": "", "pre": ""},
            {"id": "t2", "cur": "c1", "title": "문제풀이", "total": 240, "chunk": 40, "position": 1, "url": "https://example.com", "pre": "t1"},
            {"id": "t3", "cur": "c2", "title": "책 읽기", "total": 100, "chunk": 30, "position": 0, "url": "", "pre": ""},
        ],
        "slots": [
            {"id": "s1", "task": "t1", "day": "2026-12-07", "start": 570, "dur": 40, "kind": "study", "status": "DONE",
             "actual": 40, "pinned": False, "difficulty": "보통", "saveEarned": 10},
            {"id": "s2", "task": "t2", "day": "2026-12-07", "start": 630, "dur": 40, "kind": "study", "status": "PARTIAL",
             "actual": 20, "pinned": False, "difficulty": "어려움", "saveEarned": 0},
            {"id": "s3", "task": "t3", "day": "2026-12-07", "start": 1140, "dur": 30, "kind": "study", "status": "MISSED",
             "actual": 0, "pinned": True, "difficulty": None, "saveEarned": 0, "defended": True},
            {"id": "s4", "task": "t1", "day": "2026-12-08", "start": 600, "dur": 40, "kind": "study", "status": "PLANNED",
             "actual": 0, "pinned": True},
            {"id": "s5", "task": "t1", "day": "2026-12-09", "start": 700, "dur": 10, "kind": "review", "status": "PLANNED",
             "actual": 0, "pinned": False, "parent": "s1"},
            {"id": "s6", "task": "t2", "day": "2026-12-09", "start": 800, "dur": 40, "kind": "study", "status": "CANCELLED",
             "actual": 0, "pinned": False, "cancelReason": "USER_PASS"},
        ],
        "fixed": [
            {"id": "f1", "title": "수업", "days": [1, 2, 3, 4, 5], "start": 720, "end": 780},
            {"id": "f2", "title": "야간", "days": [1, 2], "start": 1380, "end": 60},
        ],
        "ledger": [
            {"id": "l2", "label": "학습 세이브 방어", "amount": -30, "day": "2026-12-07"},
            {"id": "l1", "label": "학습 완료 세이브", "amount": 80, "day": "2026-12-06"},
        ],
    }


def normalize(doc):
    out = dict(doc)
    for key in ("curricula", "tasks", "slots", "fixed"):
        out[key] = sorted(doc[key], key=lambda x: x["id"])
    out["ledger"] = list(doc["ledger"])
    out["settings"] = doc["settings"]
    return out


def diff(a, b, path=""):
    problems = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in set(a) | set(b):
            if k not in a or k not in b:
                problems.append(f"{path}.{k}: missing on one side ({k in a} / {k in b})")
            else:
                problems += diff(a[k], b[k], f"{path}.{k}")
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            problems.append(f"{path}: length {len(a)} != {len(b)}")
        else:
            for i, (x, y) in enumerate(zip(a, b)):
                problems += diff(x, y, f"{path}[{i}]")
    elif a != b:
        problems.append(f"{path}: {a!r} != {b!r}")
    return problems


def main():
    url = os.environ["DATABASE_URL"]
    uid = uuid.uuid4()
    failures = []
    with psycopg.connect(url, row_factory=dict_row) as conn:
        R.ensure_cr_schema(conn)
        conn.commit()  # commit schema first so the finally-block rollback does not undo it
        try:
            R.ensure_user(conn, uid, f"rt_{uid.hex[:8]}")
            doc = sample_doc(3)
            R.save_document(conn, uid, doc)
            back = R.load_document(conn, uid, 3)
            problems = diff(normalize(doc), normalize(back))
            failures += [f"round1: {p}" for p in problems]

            doc2 = sample_doc(4)
            doc2["slots"] = [s for s in doc2["slots"] if s["id"] != "s6"]
            doc2["slots"][3]["start"] = 900
            doc2["slots"][0]["status"] = "PLANNED"
            doc2["slots"][0]["actual"] = 0
            doc2["ledger"] = [{"id": "l3", "label": "학습 기록 되돌리기", "amount": -10, "day": "2026-12-08"}] + doc2["ledger"]
            doc2["save"] = 40
            doc2["fixed"] = doc2["fixed"][:1]
            R.save_document(conn, uid, doc2)
            back2 = R.load_document(conn, uid, 4)
            problems = diff(normalize(doc2), normalize(back2))
            failures += [f"round2: {p}" for p in problems]

            doc3 = {**sample_doc(5), "curricula": [], "tasks": [], "slots": [], "fixed": [], "ledger": [],
                    "save": 0, "mode": "normal", "recovery": 0, "rest": {}}
            R.save_document(conn, uid, doc3)
            back3 = R.load_document(conn, uid, 5)
            problems = diff(normalize(doc3), normalize(back3))
            failures += [f"reset: {p}" for p in problems]
        finally:
            conn.rollback()
            conn.execute("DELETE FROM cr.users WHERE user_id = %s", (uid,))
            conn.commit()

    if failures:
        print("FAILED")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("round-trip OK (3 scenarios: initial save, edit+revert+new ledger, reset)")


if __name__ == "__main__":
    main()
