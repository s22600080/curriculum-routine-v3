"""Relational storage for the schema-21 state document (spec v2.1 DDL in schema `cr`).

Source of truth: cr.* tables. cr.client_map holds the client id <-> row id mapping and
client-only fields; cr.client_state holds per-user values that have no spec table.
"""
import uuid
from datetime import date, timedelta

from psycopg.types.json import Json

from migrations_cr import SPEC_DDL_PATH, EXTRAS_SQL

DIFFICULTY = {"쉬움": "EASY", "보통": "NORMAL", "어려움": "HARD"}
CANCEL = {
    "USER_PASS": "USER_PASS",
    "REST_DAY": "REST_DAY",
    "REPLAN": "REPLAN",
    "MASTERED": "REVIEW_MASTERED",
    "REVIEW_MASTERED": "REVIEW_MASTERED",
    "TASK_ARCHIVED": "USER_DELETE",
}
MODE = {"normal": "NORMAL", "low": "LOW_ENERGY", "recovery": "RECOVERY"}
DB_STATUS = {"PLANNED": "PLANNED", "DONE": "DONE", "PARTIAL": "DONE", "MISSED": "MISSED", "CANCELLED": "CANCELLED"}
STATE_KEYS = ("settings", "rest", "mode", "recovery", "session", "closed")


class RelationalError(Exception):
    pass


def ensure_cr_schema(conn):
    exists = conn.execute("SELECT 1 FROM information_schema.schemata WHERE schema_name = 'cr'").fetchone()
    if not exists:
        conn.execute("CREATE SCHEMA cr")
        conn.execute("SET LOCAL search_path TO cr, public")
        conn.execute(SPEC_DDL_PATH.read_text(encoding="utf-8"))
        conn.execute("SET LOCAL search_path TO public")
    conn.execute(EXTRAS_SQL)


def rescue_shadow_tables(conn):
    """예전에 search_path가 새어 cr 안에 잘못 생긴 앱 표의 내용을 public으로 옮긴다.

    학습 내용은 cr.* 관계형 표에 그대로 있고, 어긋난 것은 버전 번호를 담은 user_documents다.
    옮긴 뒤 원래 표는 지우지 않고 이름만 바꿔 남긴다(되돌리기: 이름을 다시 바꾼다).
    """
    def shadow(name):
        return conn.execute("SELECT to_regclass(%s) AS t", (f"cr.{name}",)).fetchone()["t"] is not None

    if shadow("user_documents"):
        conn.execute("LOCK TABLE cr.user_documents IN ACCESS EXCLUSIVE MODE")
        conn.execute(
            "INSERT INTO public.user_documents AS p (user_id, schema_version, revision, data, updated_at) "
            "SELECT s.user_id, s.schema_version, s.revision, s.data, s.updated_at FROM cr.user_documents s "
            "JOIN public.users u ON u.user_id = s.user_id "
            "ON CONFLICT (user_id) DO UPDATE SET "
            "revision = GREATEST(p.revision, EXCLUDED.revision) + 1, "
            "data = CASE WHEN EXCLUDED.updated_at > p.updated_at THEN EXCLUDED.data ELSE p.data END, "
            "updated_at = GREATEST(p.updated_at, EXCLUDED.updated_at)"
        )
        conn.execute("ALTER TABLE cr.user_documents RENAME TO user_documents_shadow_backup")
    if shadow("push_subscriptions"):
        conn.execute(
            "INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, device_label, created_at) "
            "SELECT s.user_id, s.endpoint, s.p256dh, s.auth, s.device_label, s.created_at FROM cr.push_subscriptions s "
            "JOIN public.users u ON u.user_id = s.user_id ON CONFLICT DO NOTHING"
        )
        conn.execute("ALTER TABLE cr.push_subscriptions RENAME TO push_subscriptions_shadow_backup")
    if shadow("auth_tokens"):
        conn.execute(
            "INSERT INTO public.auth_tokens (token_hash, user_id, created_at, expires_at) "
            "SELECT s.token_hash, s.user_id, s.created_at, s.expires_at FROM cr.auth_tokens s "
            "JOIN public.users u ON u.user_id = s.user_id WHERE s.expires_at > now() ON CONFLICT DO NOTHING"
        )
        conn.execute("ALTER TABLE cr.auth_tokens RENAME TO auth_tokens_shadow_backup")


def ensure_user(conn, user_id, username):
    conn.execute(
        "INSERT INTO cr.users (user_id, username) VALUES (%s, %s) "
        "ON CONFLICT (user_id) DO UPDATE SET username = EXCLUDED.username",
        (user_id, username),
    )


def _state(conn, uid, key, default=None):
    row = conn.execute("SELECT data FROM cr.client_state WHERE user_id = %s AND key = %s", (uid, key)).fetchone()
    return row["data"] if row else default


def _set_state(conn, uid, key, value):
    conn.execute(
        "INSERT INTO cr.client_state (user_id, key, data) VALUES (%s, %s, %s) "
        "ON CONFLICT (user_id, key) DO UPDATE SET data = EXCLUDED.data",
        (uid, key, Json(value)),
    )


def _map(conn, uid, entity):
    rows = conn.execute(
        "SELECT client_id, row_id, data FROM cr.client_map WHERE user_id = %s AND entity = %s", (uid, entity)
    ).fetchall()
    return {r["client_id"]: r for r in rows}


def _minutes_to_time(m):
    return f"{m // 60:02d}:{m % 60:02d}:00"


def _used_minutes(doc):
    used = {}
    for s in doc["slots"]:
        if s["status"] == "CANCELLED" or s.get("kind") == "review":
            continue
        amount = s["dur"] if s["status"] == "PLANNED" else (s.get("actual") or 0)
        used[s["task"]] = used.get(s["task"], 0) + amount
    return used


def _ledger_type(label, amount):
    if "방어" in label:
        return "DEFENSE"
    if "휴식일 지정" in label:
        return "REST_DAY"
    if "되돌" in label:
        return "REVERT"
    return "EARN" if amount > 0 else "ADJUST"


# ───────── write ─────────
def save_document(conn, uid, doc):
    conn.execute("SET LOCAL search_path TO public, cr")
    epoch = _state(conn, uid, "epoch", 1)
    ledger_rows = _map(conn, uid, "ledger")
    current = {cid.split(":", 1)[1] for cid, r in ledger_rows.items() if r["data"]["epoch"] == epoch}
    if current - {e["id"] for e in doc["ledger"]}:
        epoch += 1
        _set_state(conn, uid, "epoch", epoch)
        current = set()

    _save_curricula(conn, uid, doc)
    _save_tasks(conn, uid, doc)
    _save_fixed(conn, uid, doc)
    _save_slots(conn, uid, doc)
    _save_ledger(conn, uid, doc, epoch, current)
    for key in STATE_KEYS:
        _set_state(conn, uid, key, doc.get(key))
    conn.execute(
        "INSERT INTO cr.user_settings (user_id, current_mode, break_minutes, max_block_minutes) VALUES (%s, %s, %s, %s) "
        "ON CONFLICT (user_id) DO UPDATE SET current_mode = EXCLUDED.current_mode, "
        "break_minutes = EXCLUDED.break_minutes, max_block_minutes = EXCLUDED.max_block_minutes",
        (uid, MODE[doc["mode"]], doc["settings"]["break"], doc["settings"]["max"]),
    )


def _save_curricula(conn, uid, doc):
    cmap = _map(conn, uid, "curriculum")
    seen = set()
    for c in doc["curricula"]:
        seen.add(c["id"])
        meta = Json(c)
        row = cmap.get(c["id"])
        if row:
            conn.execute(
                "UPDATE cr.curricula SET name = %s, target_end_date = %s, deleted_at = NULL, updated_at = now() "
                "WHERE curriculum_id = %s",
                (c["name"], date.fromisoformat(c["end"]), row["row_id"]),
            )
            conn.execute("UPDATE cr.client_map SET data = %s WHERE user_id = %s AND entity = 'curriculum' AND client_id = %s",
                         (meta, uid, c["id"]))
        else:
            cur_id = conn.execute(
                "INSERT INTO cr.curricula (user_id, name, target_end_date) VALUES (%s, %s, %s) RETURNING curriculum_id",
                (uid, c["name"], date.fromisoformat(c["end"])),
            ).fetchone()["curriculum_id"]
            conn.execute(
                "INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'curriculum', %s, %s, %s)",
                (uid, c["id"], cur_id, meta),
            )
    for cid, row in cmap.items():
        if cid not in seen:
            conn.execute("UPDATE cr.curricula SET deleted_at = now() WHERE curriculum_id = %s AND deleted_at IS NULL",
                         (row["row_id"],))


def _save_tasks(conn, uid, doc):
    cmap = _map(conn, uid, "task")
    cur_rows = _map(conn, uid, "curriculum")
    used = _used_minutes(doc)
    seen = set()
    for pos, t in enumerate(doc["tasks"]):
        seen.add(t["id"])
        remaining = max(0, t["total"] - used.get(t["id"], 0))
        row = cmap.get(t["id"])
        cur_row = cur_rows[t["cur"]]["row_id"]
        if row:
            seg = conn.execute("SELECT segment_id FROM cr.tasks WHERE task_id = %s", (row["row_id"],)).fetchone()
            conn.execute("UPDATE cr.segments SET title = %s, position = %s, updated_at = now() WHERE segment_id = %s",
                         (t["title"], pos, seg["segment_id"]))
            conn.execute(
                "UPDATE cr.tasks SET title = %s, position = %s, total_minutes = %s, chunk_minutes = %s, "
                "remaining_minutes = %s, deleted_at = NULL, updated_at = now() WHERE task_id = %s",
                (t["title"], pos, t["total"], min(t["chunk"], t["total"]), remaining, row["row_id"]),
            )
            conn.execute("UPDATE cr.client_map SET data = %s WHERE user_id = %s AND entity = 'task' AND client_id = %s",
                         (Json(t), uid, t["id"]))
        else:
            seg_id = conn.execute(
                "INSERT INTO cr.segments (user_id, curriculum_id, title, position) VALUES (%s, %s, %s, %s) RETURNING segment_id",
                (uid, cur_row, t["title"], pos),
            ).fetchone()["segment_id"]
            task_id = conn.execute(
                "INSERT INTO cr.tasks (user_id, segment_id, title, position, total_minutes, chunk_minutes, remaining_minutes) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING task_id",
                (uid, seg_id, t["title"], pos, t["total"], min(t["chunk"], t["total"]), remaining),
            ).fetchone()["task_id"]
            conn.execute(
                "INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'task', %s, %s, %s)",
                (uid, t["id"], task_id, Json(t)),
            )
    for tid, row in cmap.items():
        if tid not in seen:
            conn.execute("UPDATE cr.tasks SET deleted_at = now() WHERE task_id = %s AND deleted_at IS NULL", (row["row_id"],))

    seg_of = {tid: _segment_of(conn, r["row_id"]) for tid, r in _map(conn, uid, "task").items()}
    conn.execute(
        "DELETE FROM cr.segment_dependencies WHERE successor_id IN (SELECT segment_id FROM cr.segments WHERE user_id = %s)",
        (uid,),
    )
    for t in doc["tasks"]:
        if t.get("pre") and t["pre"] in seg_of and t["id"] in seg_of:
            conn.execute("INSERT INTO cr.segment_dependencies (predecessor_id, successor_id) VALUES (%s, %s)",
                         (seg_of[t["pre"]], seg_of[t["id"]]))


def _segment_of(conn, task_id):
    return conn.execute("SELECT segment_id FROM cr.tasks WHERE task_id = %s", (task_id,)).fetchone()["segment_id"]


def _save_fixed(conn, uid, doc):
    cmap = _map(conn, uid, "fixed")
    seen = set()
    for f in doc["fixed"]:
        seen.add(f["id"])
        if f["start"] == f["end"]:
            raise RelationalError("고정 일정의 시작과 끝이 같아요.")
        row = cmap.get(f["id"])
        if row:
            conn.execute(
                "UPDATE cr.fixed_blocks SET title = %s, start_time = %s, end_time = %s, weekdays = %s, deleted_at = NULL "
                "WHERE fixed_block_id = %s",
                (f["title"], _minutes_to_time(f["start"]), _minutes_to_time(f["end"]), f["days"], row["row_id"]),
            )
            conn.execute("UPDATE cr.client_map SET data = %s WHERE user_id = %s AND entity = 'fixed' AND client_id = %s",
                         (Json(f), uid, f["id"]))
        else:
            fid = conn.execute(
                "INSERT INTO cr.fixed_blocks (user_id, title, start_time, end_time, weekdays) VALUES (%s, %s, %s, %s, %s) "
                "RETURNING fixed_block_id",
                (uid, f["title"], _minutes_to_time(f["start"]), _minutes_to_time(f["end"]), f["days"]),
            ).fetchone()["fixed_block_id"]
            conn.execute(
                "INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'fixed', %s, %s, %s)",
                (uid, f["id"], fid, Json(f)),
            )
    for fid, row in cmap.items():
        if fid not in seen:
            conn.execute("UPDATE cr.fixed_blocks SET deleted_at = now() WHERE fixed_block_id = %s AND deleted_at IS NULL",
                         (row["row_id"],))


def _slot_target(s, day_start_sql_ok=True):
    status = DB_STATUS[s["status"]]
    return {
        "day": s["day"],
        "start": s["start"],
        "dur": s["dur"],
        "status": status,
        "confirmed": bool(s.get("pinned")),
        "slot_type": "REVIEW" if s.get("kind") == "review" else "STUDY",
        "cancel": CANCEL.get(s.get("cancelReason"), "REPLAN") if status == "CANCELLED" else None,
    }


def _start_at_sql():
    return "((%s::date + make_interval(mins => %s)) AT TIME ZONE 'Asia/Seoul')"


def _transitions(conn):
    return {(r["from_status"], r["to_status"]) for r in conn.execute("SELECT from_status, to_status FROM cr.slot_transitions").fetchall()}


def _set_status_path(conn, row_id, cur, target, cancel, trans):
    if cur == target:
        return
    if (cur, target) in trans:
        path = [target]
    elif (cur, "PLANNED") in trans and ("PLANNED", target) in trans:
        path = ["PLANNED", target]
    else:
        raise RelationalError(f"허용되지 않은 일정 상태 변경이에요: {cur} → {target}")
    for st in path:
        conn.execute(
            "UPDATE cr.slots SET status = %s, cancel_reason = %s WHERE slot_id = %s",
            (st, cancel if st == "CANCELLED" else None, row_id),
        )


def _save_slots(conn, uid, doc):
    cmap = _map(conn, uid, "slot")
    task_rows = _map(conn, uid, "task")
    trans = _transitions(conn)
    current = {r["slot_id"]: r for r in conn.execute(
        "SELECT slot_id, status, deleted_at IS NOT NULL AS gone, "
        "to_char(start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day, "
        "(EXTRACT(HOUR FROM start_at AT TIME ZONE 'Asia/Seoul') * 60 + EXTRACT(MINUTE FROM start_at AT TIME ZONE 'Asia/Seoul'))::int AS start "
        "FROM cr.slots WHERE user_id = %s", (uid,)).fetchall()}
    seen = {s["id"] for s in doc["slots"]}
    existing = {sid: cmap[sid]["row_id"] for sid in seen if sid in cmap}

    parked = set()
    for row_id in list(existing.values()) + [row["row_id"] for sid, row in cmap.items() if sid not in seen]:
        cur = current.get(row_id)
        if cur and cur["status"] == "PLANNED" and row_id not in parked:
            conn.execute("UPDATE cr.slots SET status = 'CANCELLED', cancel_reason = 'REPLAN' WHERE slot_id = %s", (row_id,))
            parked.add(row_id)

    for s in doc["slots"]:
        t = _slot_target(s)
        task_row = task_rows[s["task"]]
        seg_id = _segment_of(conn, task_row["row_id"])
        if s["id"] in existing:
            row_id = existing[s["id"]]
            conn.execute(
                "UPDATE cr.slots SET task_id = %s, segment_id = %s, service_date = %s, start_at = " + _start_at_sql() +
                ", end_at = " + _start_at_sql() + " + make_interval(mins => %s), planned_minutes = %s, slot_type = %s, "
                "is_user_confirmed = %s, deleted_at = NULL WHERE slot_id = %s",
                (task_row["row_id"], seg_id, t["day"], t["day"], t["start"], t["day"], t["start"], t["dur"], t["dur"],
                 t["slot_type"], t["confirmed"], row_id),
            )
        else:
            row_id = conn.execute(
                "INSERT INTO cr.slots (user_id, task_id, segment_id, service_date, start_at, end_at, planned_minutes, "
                "slot_type, status, is_user_confirmed) VALUES (%s, %s, %s, %s, " + _start_at_sql() + ", " + _start_at_sql() +
                " + make_interval(mins => %s), %s, %s, 'CANCELLED', %s) RETURNING slot_id",
                (uid, task_row["row_id"], seg_id, t["day"], t["day"], t["start"], t["day"], t["start"], t["dur"], t["dur"],
                 t["slot_type"], t["confirmed"]),
            ).fetchone()["slot_id"]
            conn.execute("INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'slot', %s, %s, %s)",
                         (uid, s["id"], row_id, Json(s)))
            cmap[s["id"]] = {"row_id": row_id}
        conn.execute("UPDATE cr.client_map SET data = %s WHERE user_id = %s AND entity = 'slot' AND client_id = %s",
                     (Json(s), uid, s["id"]))
        if row_id in parked:
            cur_status = "CANCELLED"
        else:
            cur_status = current[row_id]["status"] if row_id in current else "CANCELLED"
        _set_status_path(conn, row_id, cur_status, t["status"], t["cancel"], trans)
        if t["status"] == "CANCELLED":
            conn.execute("UPDATE cr.slots SET cancel_reason = %s WHERE slot_id = %s", (t["cancel"], row_id))

    for sid, row in cmap.items():
        if sid not in seen:
            conn.execute("UPDATE cr.slots SET deleted_at = now() WHERE slot_id = %s AND deleted_at IS NULL", (row["row_id"],))

    for s in doc["slots"]:
        parent = cmap.get(s.get("parent")) if s.get("parent") else None
        if parent:
            conn.execute("UPDATE cr.slots SET origin_slot_id = %s WHERE slot_id = %s",
                         (parent["row_id"], cmap[s["id"]]["row_id"]))

    for s in doc["slots"]:
        _sync_log(conn, uid, s, cmap[s["id"]]["row_id"])


def _sync_log(conn, uid, s, row_id):
    live = conn.execute(
        "SELECT execution_log_id FROM cr.execution_logs WHERE slot_id = %s AND reverted_at IS NULL", (row_id,)
    ).fetchone()
    if s["status"] in ("DONE", "PARTIAL", "MISSED"):
        actual = int(s.get("actual") or 0)
        if s["status"] == "MISSED":
            result = "FAILED"
        elif s["status"] == "PARTIAL" or actual < s["dur"]:
            result = "PARTIAL"
        else:
            result = "COMPLETE"
        ratio = round(min(1.0, actual / s["dur"]), 2) if s["dur"] else 0
        difficulty = DIFFICULTY.get(s.get("difficulty"))
        if live:
            conn.execute(
                "UPDATE cr.execution_logs SET actual_minutes = %s, completion_ratio = %s, result = %s, "
                "perceived_difficulty = %s WHERE execution_log_id = %s",
                (actual, ratio, result, difficulty, live["execution_log_id"]),
            )
        else:
            conn.execute(
                "INSERT INTO cr.execution_logs (slot_id, user_id, completion_ratio, actual_minutes, result, "
                "perceived_difficulty, idempotency_key) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (row_id, uid, ratio, actual, result, difficulty, str(uuid.uuid4())),
            )
    elif live:
        conn.execute("UPDATE cr.execution_logs SET reverted_at = clock_timestamp() WHERE execution_log_id = %s",
                     (live["execution_log_id"],))


def _save_ledger(conn, uid, doc, epoch, current):
    lmap = _map(conn, uid, "ledger")
    pending = [e for e in doc["ledger"] if e["id"] not in current]
    for e in reversed(pending):
        amount = int(e["amount"])
        if amount == 0:
            raise RelationalError("모은 휴식의 변동이 0분인 기록은 저장할 수 없어요.")
        row_id = conn.execute(
            "INSERT INTO cr.save_ledger (user_id, transaction_type, amount_minutes, idempotency_key, created_at) "
            "VALUES (%s, %s, %s, %s, clock_timestamp()) RETURNING ledger_id",
            (uid, _ledger_type(e["label"], amount), amount, f"{epoch}:{e['id']}"),
        ).fetchone()["ledger_id"]
        conn.execute(
            "INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'ledger', %s, %s, %s)",
            (uid, f"{epoch}:{e['id']}", row_id, Json({**e, "epoch": epoch})),
        )
    total = conn.execute(
        "SELECT COALESCE(sum(l.amount_minutes), 0) AS b FROM cr.save_ledger l WHERE l.user_id = %s "
        "AND l.idempotency_key LIKE %s", (uid, f"{epoch}:%")
    ).fetchone()["b"]
    gap = int(doc["save"]) - int(total)
    if gap:
        adj_id = f"adj:{uuid.uuid4()}"
        row_id = conn.execute(
            "INSERT INTO cr.save_ledger (user_id, transaction_type, amount_minutes, idempotency_key, created_at) "
            "VALUES (%s, 'ADJUST', %s, %s, clock_timestamp()) RETURNING ledger_id",
            (uid, gap, f"{epoch}:{adj_id}"),
        ).fetchone()["ledger_id"]
        conn.execute(
            "INSERT INTO cr.client_map (user_id, entity, client_id, row_id, data) VALUES (%s, 'ledger', %s, %s, %s)",
            (uid, f"{epoch}:{adj_id}", row_id, Json({"id": adj_id, "label": "잔액 보정", "amount": gap,
                                                     "day": date.today().isoformat(), "epoch": epoch})),
        )


# ───────── read ─────────
def load_document(conn, uid, revision):
    conn.execute("SET LOCAL search_path TO public, cr")
    epoch = _state(conn, uid, "epoch", 1)
    cur_rows = conn.execute(
        "SELECT m.client_id, m.data, c.name, c.target_end_date FROM cr.curricula c "
        "JOIN cr.client_map m ON m.row_id = c.curriculum_id AND m.entity = 'curriculum' "
        "WHERE c.user_id = %s AND c.deleted_at IS NULL", (uid,)).fetchall()
    curricula = [{**r["data"], "id": r["client_id"], "name": r["name"], "end": r["target_end_date"].isoformat()}
                 for r in cur_rows]
    cur_map = conn.execute(
        "SELECT c.curriculum_id, m.client_id FROM cr.curricula c JOIN cr.client_map m ON m.row_id = c.curriculum_id "
        "AND m.entity = 'curriculum' WHERE c.user_id = %s", (uid,)).fetchall()
    cur_of = {r["curriculum_id"]: r["client_id"] for r in cur_map}

    task_rows = conn.execute(
        "SELECT t.task_id, t.title, t.total_minutes, t.chunk_minutes, s.segment_id, s.curriculum_id, m.client_id, m.data "
        "FROM cr.tasks t JOIN cr.segments s ON s.segment_id = t.segment_id "
        "JOIN cr.client_map m ON m.row_id = t.task_id AND m.entity = 'task' "
        "WHERE t.user_id = %s AND t.deleted_at IS NULL", (uid,)).fetchall()
    task_client = {r["segment_id"]: r["client_id"] for r in task_rows}
    pre_of = {r["successor_id"]: r["predecessor_id"] for r in conn.execute(
        "SELECT successor_id, predecessor_id FROM cr.segment_dependencies").fetchall()}
    tasks = []
    for r in task_rows:
        pre_seg = pre_of.get(r["segment_id"])
        obj = {**r["data"], "id": r["client_id"], "cur": cur_of[r["curriculum_id"]], "title": r["title"],
               "total": r["total_minutes"], "chunk": r["chunk_minutes"],
               "pre": task_client.get(pre_seg, "") if pre_seg else ""}
        tasks.append(obj)

    slot_rows = conn.execute(
        "SELECT s.slot_id, s.task_id, s.origin_slot_id, s.planned_minutes, s.slot_type, s.status, s.is_user_confirmed, "
        "to_char(s.start_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day, "
        "(EXTRACT(HOUR FROM s.start_at AT TIME ZONE 'Asia/Seoul') * 60 + EXTRACT(MINUTE FROM s.start_at AT TIME ZONE 'Asia/Seoul'))::int AS start, "
        "m.client_id, m.data, t.task_id AS tid, mt.client_id AS task_client, "
        "l.actual_minutes, l.perceived_difficulty "
        "FROM cr.slots s JOIN cr.client_map m ON m.row_id = s.slot_id AND m.entity = 'slot' "
        "JOIN cr.tasks t ON t.task_id = s.task_id "
        "JOIN cr.client_map mt ON mt.row_id = t.task_id AND mt.entity = 'task' "
        "LEFT JOIN cr.execution_logs l ON l.slot_id = s.slot_id AND l.reverted_at IS NULL "
        "WHERE s.user_id = %s AND s.deleted_at IS NULL", (uid,)).fetchall()
    origin_client = {r["slot_id"]: r["client_id"] for r in slot_rows}
    slots = []
    for r in slot_rows:
        status = r["status"]
        meta = r["data"]
        if meta.get("status") in DB_STATUS and DB_STATUS[meta["status"]] == status:
            status = meta["status"]
        obj = {**meta, "id": r["client_id"], "task": r["task_client"], "day": r["day"], "start": r["start"],
               "dur": r["planned_minutes"], "kind": "review" if r["slot_type"] == "REVIEW" else "study",
               "status": status, "pinned": r["is_user_confirmed"],
               "actual": int(r["actual_minutes"] or 0) if r["actual_minutes"] is not None else 0}
        if r["origin_slot_id"] and r["origin_slot_id"] in origin_client:
            obj["parent"] = origin_client[r["origin_slot_id"]]
        slots.append(obj)

    fixed = [{**r["data"], "id": r["client_id"], "title": r["title"],
              "days": list(r["weekdays"]),
              "start": r["start_h"] * 60 + r["start_m"], "end": r["end_h"] * 60 + r["end_m"]}
             for r in conn.execute(
                 "SELECT f.title, f.weekdays, m.client_id, m.data, "
                 "EXTRACT(HOUR FROM f.start_time)::int AS start_h, EXTRACT(MINUTE FROM f.start_time)::int AS start_m, "
                 "EXTRACT(HOUR FROM f.end_time)::int AS end_h, EXTRACT(MINUTE FROM f.end_time)::int AS end_m "
                 "FROM cr.fixed_blocks f JOIN cr.client_map m ON m.row_id = f.fixed_block_id AND m.entity = 'fixed' "
                 "WHERE f.user_id = %s AND f.deleted_at IS NULL", (uid,)).fetchall()]

    ledger = []
    for r in conn.execute(
        "SELECT m.client_id, m.data, l.amount_minutes FROM cr.save_ledger l "
        "JOIN cr.client_map m ON m.row_id = l.ledger_id AND m.entity = 'ledger' "
        "WHERE l.user_id = %s ORDER BY l.created_at DESC", (uid,)).fetchall():
        if r["data"]["epoch"] == epoch:
            ledger.append({"id": r["client_id"].split(":", 1)[1], "label": r["data"]["label"],
                           "amount": r["amount_minutes"], "day": r["data"]["day"]})
    save = sum(e["amount"] for e in ledger)

    states = {r["key"]: r["data"] for r in conn.execute(
        "SELECT key, data FROM cr.client_state WHERE user_id = %s", (uid,)).fetchall()}
    doc = {
        "schema": 21,
        "revision": revision,
        "curricula": curricula,
        "tasks": tasks,
        "slots": slots,
        "fixed": fixed,
        "ledger": ledger,
        "save": save,
        "mode": states.get("mode", "normal"),
        "recovery": states.get("recovery", 0),
        "settings": states.get("settings"),
        "rest": states.get("rest", {}),
        "session": states.get("session"),
        "closed": states.get("closed", []),
    }
    return doc
