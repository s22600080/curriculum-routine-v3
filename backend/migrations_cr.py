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

-- save_ledger direct UPDATE/DELETE stays blocked, but the cascading DELETE caused by account deletion is allowed.
CREATE OR REPLACE FUNCTION cr.forbid_ledger_change() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
RAISE EXCEPTION 'save_ledger can not be updated or deleted. Add a correcting entry';
END $fn$;
"""
