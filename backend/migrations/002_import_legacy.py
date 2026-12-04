"""Move existing JSON-document users into the spec tables (schema cr).

Usage: DATABASE_URL=... python backend/migrations/002_import_legacy.py [--dry-run]
Each user is migrated in its own transaction. Failures are reported and that user's
JSON document is left untouched. Prints counts only (no personal content).
"""
import os
import sys
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import relational as R  # noqa: E402


def main():
    dry = "--dry-run" in sys.argv
    url = os.environ["DATABASE_URL"]
    ok, failed, skipped = 0, [], 0
    with psycopg.connect(url, row_factory=dict_row, autocommit=True) as conn:
        R.ensure_cr_schema(conn)
        rows = conn.execute(
            "SELECT d.user_id, d.revision, d.data, u.username FROM user_documents d "
            "JOIN public.users u ON u.user_id = d.user_id"
        ).fetchall()
    for row in rows:
        with psycopg.connect(url, row_factory=dict_row) as conn:
            if R._state(conn, row["user_id"], "migrated"):
                skipped += 1
                continue
            if dry:
                ok += 1
                continue
            try:
                with conn.transaction():
                    R.ensure_user(conn, row["user_id"], row["username"])
                    R.save_document(conn, row["user_id"], row["data"])
                    R._set_state(conn, row["user_id"], "migrated", True)
                ok += 1
            except Exception as exc:  # noqa: BLE001
                failed.append((str(row["user_id"])[:8], type(exc).__name__, str(exc)[:160]))
    print(f"migrated={ok} skipped_already={skipped} failed={len(failed)} dry_run={dry}")
    for uid, kind, msg in failed:
        print(f" failed user {uid}…: {kind}: {msg}")


if __name__ == "__main__":
    main()
