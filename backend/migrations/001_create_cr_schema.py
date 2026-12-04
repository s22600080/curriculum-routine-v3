"""One-off migration: create schema `cr` from the spec DDL (additive; does not touch public tables)."""
import os
import sys
from pathlib import Path

import psycopg

DDL = Path(__file__).resolve().parents[2] / "database" / "curriculum_routine_schema_v2.1.sql"


def apply(url: str) -> None:
    ddl = DDL.read_text(encoding="utf-8")
    with psycopg.connect(url, autocommit=True) as conn:
        exists = conn.execute(
            "SELECT 1 FROM information_schema.schemata WHERE schema_name = 'cr'"
        ).fetchone()
        if exists:
            print("schema cr already exists; nothing to do")
            return
        conn.execute("CREATE SCHEMA cr")
        conn.execute("SET search_path TO cr, public")
        conn.execute(ddl)
        print("schema cr created from spec DDL")


if __name__ == "__main__":
    apply(os.environ["DATABASE_URL"])
