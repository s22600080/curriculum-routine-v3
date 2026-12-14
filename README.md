# MyCurren 풀스택 (복사본)

원본 `MyCurren.html`은 그대로 두고, 저장을 서버(SQLite)로 옮길 수 있게 한 버전입니다.
서버 없이 파일로 열면 지금처럼 localStorage만 씁니다.

## 단일 HTML 판과 서버판의 차이

| 항목 | `MyCurren.html` (단일 HTML) | `MyCurren.server.html` + `backend/` (서버판) |
|---|---|---|
| 실행 | 파일을 브라우저로 열기 | `uvicorn`으로 서버 실행 후 `http://127.0.0.1:8000` 접속 |
| 데이터 저장 | 브라우저 `localStorage` | 로컬 SQLite (`data/mycurren.db`, git 제외) |
| 외부 전송 | 없음 (PDF 가져오기의 pdf.js CDN 제외) | 없음. 단, 사용자가 누른 AI 기능의 입력만 Anthropic API로 전송 |
| AI | 규칙 기반 폴백 | 서버 환경변수 `ANTHROPIC_API_KEY`가 있으면 서버 경유 AI, 없으면 규칙 기반 |
| 여러 탭 | 탭별 독립 | 다른 탭이 먼저 저장하면 409로 거부 (덮어쓰지 않음) |

- 두 판 모두 `AGENTS.md`의 규칙을 따릅니다. 서버판의 예외(로컬 저장, AI 입력 전송, 키는 서버에만)는 `AGENTS.md`의 "서버판 예외" 절에 있습니다.
- 원본 `MyCurren.html`은 서버판 작업에서 수정하지 않습니다.

## 실행
    pip install -r requirements.txt
    python -m uvicorn backend.main:app --port 8000
    # 브라우저에서 http://127.0.0.1:8000 (127.0.0.1/localhost 외 Host는 거부)
DB 위치는 `data/mycurren.db`(환경변수 `MYCURREN_DB`로 변경).

## 구조
- `backend/db.py` 순번 마이그레이션(`schema_version`), 스냅샷 저장, 완료 기록 표(삭제·수정 금지 트리거)
- `backend/main.py` API. 세션 토큰(X-Session), Host/Origin 검사, 낙관적 동시성(rev), 완료 슬롯 소실 거부
- `MyCurren.server.html` (원본 `MyCurren.html` + 서버 연동 약 70줄; `serverInit/serverPush/serverFlush/serverReplace`)

## API
GET/POST `/api/ai/status|json` · GET/PUT `/api/state` · POST `/api/import` · POST `/api/reset` · GET `/api/snapshots` · POST `/api/restore/{rev}` · GET `/api/completions` · GET `/api/health`

## AI (선택)
서버를 켜기 전에 `ANTHROPIC_API_KEY` 환경변수를 설정하면 서버가 대신 Anthropic을 호출합니다(기본 모델 `claude-haiku-5-5`, `MYCURREN_MODEL`로 변경).
키는 서버에만 있고 브라우저로 나가지 않습니다. 키가 없으면 AI는 꺼지고 규칙 기반으로 동작합니다.
사용자가 직접 누른 AI 기능의 입력만 전송되며, 분당 20회·입력 2만 자 제한이 있습니다. 설정 화면에 전송 고지가 표시됩니다.

## 동작 규칙
- 서버 데이터가 있으면 서버가 기준, 서버가 비었고 브라우저에 데이터가 있으면 1회 이전
- 다른 탭이 먼저 저장하면 409로 거부하고 덮어쓰지 않음(새로고침 안내)
- 초기화·가져오기·복원은 이전 상태가 서버 스냅샷에 남음(최근 50개 + import/reset 보호)

## 테스트
    python -m unittest tests.test_api        # API 18건 (test_api, test_ai)
    node tests/e2e_jsdom.js                  # 서버를 띄운 뒤 (jsdom 필요, 포트 8765)
    # tests/e2e_ai_jsdom.js 는 가짜 AI 응답 서버(포트 8766)가 필요

## 확인하지 않은 것
실제 Chrome 화면 동작, 계정·다기기 인증(현재 로컬 단일 사용자), PostgreSQL 전환, Windows 실행, 실제 Anthropic API 호출(키가 없어 가짜 응답으로만 테스트), AI 응답 품질.
AGENTS.md 규칙 12(프레임워크 금지)는 프론트에만 적용했고 백엔드는 별도 폴더입니다. 규칙 9(외부 전송 금지): 서버는 127.0.0.1 로컬만 허용합니다.
