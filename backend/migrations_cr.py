from pathlib import Path

SPEC_DDL_PATH = Path(__file__).resolve().parents[1] / "database" / "curriculum_routine_schema_v2.1.sql"

EXTRAS_SQL = """
ALTER TABLE cr.users ADD COLUMN IF NOT EXISTS username text UNIQUE;

CREATE TABLE IF NOT EXISTS cr.client_map (
    user_id   uuid NOT NULL REFERENCES cr.users (user_id) ON DELETE CASCADE,
    entity    text NOT NULL CHECK (entity IN ('curriculum', 'task', 'slot', 'fixed', 'ledger')),
    client_id text NOT NULL,
    row_id    uuid,
    data      jsonb NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (user_id, entity, client_id)
);

CREATE TABLE IF NOT EXISTS cr.client_state (
    user_id uuid NOT NULL REFERENCES cr.users (user_id) ON DELETE CASCADE,
    key     text NOT NULL,
    data    jsonb,
    PRIMARY KEY (user_id, key)
);

""" + (Path(__file__).resolve().parent / "migrations" / "003_account_deletion_ledger.sql").read_text(encoding="utf-8")
