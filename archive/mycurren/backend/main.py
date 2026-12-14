"""MyCurren 백엔드: 상태 저장 API + 프론트 정적 서빙. 로컬 단일 사용자 전제."""
import json
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel

from . import ai, db

BASE = Path(__file__).resolve().parent.parent
DB_PATH = os.environ.get("MYCURREN_DB", str(BASE / "data" / "mycurren.db"))
HTML_PATH = Path(os.environ.get("MYCURREN_HTML", str(BASE / "MyCurren.server.html")))
MAX_BYTES = 4_000_000
REQUIRED_KEYS = ("slots",)
TOKEN = secrets.token_urlsafe(24)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    app.state.db = db.connect(DB_PATH)
    db.migrate(app.state.db)
    yield
    app.state.db.close()


app = FastAPI(title="MyCurren", lifespan=lifespan)


def _auth(tok):
    if not tok or not secrets.compare_digest(tok, TOKEN):
        raise HTTPException(401, "세션 토큰이 없거나 맞지 않아요. 페이지를 새로고침하세요.")


def _validate(state):
    if not isinstance(state, dict) or not isinstance(state.get("slots"), list):
        raise HTTPException(422, "상태 형식이 올바르지 않아요: slots 배열이 필요해요.")
    for s in state["slots"]:
        if not isinstance(s, dict) or "id" not in s:
            raise HTTPException(422, "slots 항목에 id가 없어요.")


class PutState(BaseModel):
    base_rev: int | None = None
    state: dict
    reason: str = "autosave"


class AiReq(BaseModel):
    prompt: str
    max_tokens: int = 1500


class ImportState(BaseModel):
    state: dict
    confirm: bool = False


@app.middleware("http")
async def guard(request: Request, call_next):
    host = request.headers.get("host", "").split(":")[0]
    if host not in ("127.0.0.1", "localhost", "testserver"):
        return JSONResponse({"detail": "허용되지 않는 Host"}, status_code=403)
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD") and origin:
        oh = origin.split("//")[-1].split(":")[0]
        if oh not in ("127.0.0.1", "localhost", "testserver"):
            return JSONResponse({"detail": "허용되지 않는 Origin"}, status_code=403)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.get("/", response_class=HTMLResponse)
def index():
    html = HTML_PATH.read_text(encoding="utf-8")
    meta = f'<meta name="mc-session" content="{TOKEN}">'
    return html.replace("<head>", "<head>" + meta, 1) if "<head>" in html else meta + html


@app.get("/api/health")
def health():
    c = app.state.db
    r = db.latest(c)
    return {"ok": True, "schema_version": db.CURRENT_VERSION, "rev": r["rev"] if r else 0}


@app.get("/api/state")
def get_state(x_session: str | None = Header(default=None)):
    _auth(x_session)
    r = db.latest(app.state.db)
    if not r:
        return {"rev": 0, "state": None}
    return {"rev": r["rev"], "schema_version": r["schema_version"], "state": json.loads(r["data"]), "saved_at": r["created_at"]}


@app.put("/api/state")
def put_state(body: PutState, x_session: str | None = Header(default=None)):
    _auth(x_session)
    _validate(body.state)
    if len(json.dumps(body.state)) > MAX_BYTES:
        raise HTTPException(413, "상태가 너무 커요.")
    c = app.state.db
    r = db.latest(c)
    cur_rev = r["rev"] if r else 0
    if body.base_rev is not None and body.base_rev != cur_rev:
        raise HTTPException(409, {"message": "다른 탭이나 기기에서 먼저 저장했어요.", "server_rev": cur_rev})
    # 완료 기록 보호: 직전 상태에서 완료된 슬롯이 사라지면 거부 (초기화는 /api/reset 사용)
    incoming = {str(s.get("id")) for s in body.state["slots"]}
    prev_done = set()
    if r:
        prev_done = {str(x.get("id")) for x in json.loads(r["data"]).get("slots", [])
                     if isinstance(x, dict) and x.get("status") == "DONE"}
    missing = prev_done - incoming
    if missing:
        raise HTTPException(409, {"message": "완료한 슬롯은 삭제할 수 없어요.", "missing": sorted(missing)[:20]})
    rev = db.save_snapshot(c, body.state, body.reason[:40])
    return {"rev": rev}


@app.post("/api/import")
def import_state(body: ImportState, x_session: str | None = Header(default=None)):
    """첫 이전(localStorage→서버)과 백업 가져오기. 기존 데이터가 있으면 confirm 필요."""
    _auth(x_session)
    _validate(body.state)
    c = app.state.db
    r = db.latest(c)
    if r and not body.confirm:
        raise HTTPException(409, {"message": "서버에 이미 데이터가 있어요. 덮어쓰려면 confirm=true.", "server_rev": r["rev"]})
    rev = db.save_snapshot(c, body.state, "import" if r else "migrate-localstorage")
    return {"rev": rev}


@app.post("/api/reset")
def reset(x_session: str | None = Header(default=None)):
    """초기화: 현재 상태를 'reset' 스냅샷으로 보존하고 빈 상태에서 시작. 완료 기록 표는 남는다."""
    _auth(x_session)
    c = app.state.db
    r = db.latest(c)
    if not r:
        return {"rev": 0}
    # 완료 기록 표는 삭제 불가이므로 새 상태가 비어도 기록은 유지된다. 가드 우회를 위해 별도 처리.
    with db.tx(c):
        cur = c.execute("INSERT INTO snapshots(schema_version,data,reason) VALUES(?,?,?)",
                        (db.CURRENT_VERSION, json.dumps({"slots": []}), "reset"))
    return {"rev": cur.lastrowid, "previous_rev": r["rev"]}


@app.get("/api/snapshots")
def snapshots(x_session: str | None = Header(default=None)):
    _auth(x_session)
    rows = app.state.db.execute("SELECT rev, reason, created_at, length(data) AS bytes FROM snapshots ORDER BY rev DESC LIMIT 50").fetchall()
    return [dict(r) for r in rows]


@app.post("/api/restore/{rev}")
def restore(rev: int, x_session: str | None = Header(default=None)):
    _auth(x_session)
    c = app.state.db
    r = c.execute("SELECT data FROM snapshots WHERE rev=?", (rev,)).fetchone()
    if not r:
        raise HTTPException(404, "해당 버전이 없어요.")
    new = db.save_snapshot(c, json.loads(r["data"]), f"restore-{rev}")
    return {"rev": new}


@app.get("/api/completions")
def completions(x_session: str | None = Header(default=None)):
    _auth(x_session)
    rows = app.state.db.execute("SELECT slot_id, day, planned_min, actual_min FROM completion_records ORDER BY day, slot_id").fetchall()
    return [dict(r) for r in rows]


@app.get("/api/ai/status")
def ai_status(x_session: str | None = Header(default=None)):
    _auth(x_session)
    return {"enabled": ai.enabled(), "model": ai.model() if ai.enabled() else None}


@app.post("/api/ai/json")
def ai_json(body: AiReq, x_session: str | None = Header(default=None)):
    """사용자가 직접 누른 AI 기능의 입력만 Anthropic으로 전송된다 (AGENTS.md 규칙 9)."""
    _auth(x_session)
    try:
        return {"result": ai.ask_json(body.prompt, body.max_tokens)}
    except ai.AiError as e:
        raise HTTPException(e.status, {"code": e.code, "message": e.message})
