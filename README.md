# MyCurren

> **보관용 안내**: 이 저장소는 단일 HTML 구현입니다. 계정 기반의 최신 구현은 [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3)를 보세요.

노트북 없이 브라우저 하나로 쓰는 **개인 학습 운영 단일 HTML 앱** — 오늘 할 일, 일정, 분석, 목표, 지식 지도, 커리큘럼, 자료, 리듬 조정까지 한 파일에.

## 소개

`MyCurren.html` 하나로 동작하는 오프라인 우선(offline-first) 웹앱입니다. 서버·빌드 없이 파일을 열면 바로 실행되고 (PDF 가져오기에만 pdf.js를 CDN에서 불러옵니다), 데이터는 `localStorage`에 저장됩니다. 학습 루틴 운영에 필요한 기능을 Phase A~H로 나눠 점진적으로 만들었습니다.

- 결과물: `MyCurren.html` (단일 파일, 약 130 KB)
- 라이브 사이트: 배포 종료 (Vercel 프로젝트 삭제, 2026-12-05). `MyCurren.html`을 직접 열어 사용합니다.

## 주요 기능

| 영역 | 내용 |
|---|---|
| 📅 오늘 / 🕒 일정 | 고정 일정·타임블록, 시작 시각 정확 입력 + `manualTime` 자동 시간 보정 |
| 📊 분석 | 규칙 기반 링크·자료 통계, 축적 상태(`st`/`stDay`) 정확 가산 |
| 🎯 목표 | 목표 추적·마감 연동 |
| 🧠 지식 지도 | 노드/링크 구조 시각화 |
| 📚 커리큘럼 | `curriculum-routine` 데이터 구조 재사용 |
| 📎 자료 | 자료 저장·링크 |
| 🧭 조정 | 리듬 제안 + 저장 제안, 커리큘럼 자동 조율, 임계치 알림 |
| 🤖 AI | `claude` CLI가 있으면 활용, 없으면 규칙 기반 폴백 (실제 실행 환경 미검증) |

## 기술 스타일

- Vanilla JavaScript + HTML + CSS (단일 파일)
- `localStorage` 영속화, 외부 라이브러리 없음
- `node --check` 구문 검증 + `verify_h.js` (19개 항목 자동 검증)

## 설치

설치 불필요.

```bash
git clone https://github.com/s22600080/mycurren.git
```

## 실행

```bash
# 방법 1) MyCurren.html 더블클릭
# 방법 2) 정적 서버
npx serve .
# 방법 3) 자동 검증
node verify_h.js
```

## 문서

- `TODO.md` — Phase A~H 구현·검증 현황
- `CHANGELOG.md` — 작업 이력
- `VERIFICATION.md` — Phase H 검증 결과 (일부 항목은 미검증으로 명시)
- `AGENTS.md` — 프로젝트 운영 규칙

## 상태 (정직한 표현)

- Phase A~B: `Implemented / Tested`
- Phase C~G: `Implemented / Partially Tested` (부분 검증)
- AI API 연동, PDF 저장, 실시간 동기화는 **미검증**

## 서버판 (풀스택 복사본)

원본 `MyCurren.html`은 그대로 두고, 저장을 서버(SQLite)로 옮길 수 있게 한 버전입니다. 서버 없이 파일로 열면 지금처럼 localStorage만 씁니다.

### 단일 HTML 판과 서버판의 차이

| 항목 | `MyCurren.html` (단일 HTML) | `MyCurren.server.html` + `backend/` (서버판) |
|---|---|---|
| 실행 | 파일을 브라우저로 열기 | `uvicorn`으로 서버 실행 후 `http://127.0.0.1:8000` 접속 |
| 데이터 저장 | 브라우저 `localStorage` | 로컬 SQLite (`data/mycurren.db`, git 제외) |
| 외부 전송 | 없음 (PDF 가져오기의 pdf.js CDN 제외) | 없음. 단, 사용자가 누른 AI 기능의 입력만 Anthropic API로 전송 |
| AI | 규칙 기반 폴백 | 서버 환경변수 `ANTHROPIC_API_KEY`가 있으면 서버 경유 AI, 없으면 규칙 기반 |
| 여러 탭 | 탭별 독립 | 다른 탭이 먼저 저장하면 409로 거부 (덮어쓰지 않음) |

- 두 판 모두 `AGENTS.md`의 규칙을 따릅니다. 서버판의 예외(로컬 저장, AI 입력 전송, 키는 서버에만)는 `AGENTS.md`의 "서버판 예외" 절에 있습니다.
- 원본 `MyCurren.html`은 서버판 작업에서 수정하지 않습니다.

### 실행

```bash
pip install -r requirements.txt
python -m uvicorn backend.main:app --port 8000
# 브라우저에서 http://127.0.0.1:8000 (127.0.0.1/localhost 외 Host는 거부)
```

DB 위치는 `data/mycurren.db`(환경변수 `MYCURREN_DB`로 변경).

### 구조

- `backend/db.py` 순번 마이그레이션(`schema_version`), 스냅샷 저장, 완료 기록 표(삭제·수정 금지 트리거)
- `backend/main.py` API. 세션 토큰(X-Session), Host/Origin 검사, 낙관적 동시성(rev), 완료 슬롯 소실 거부
- `MyCurren.server.html` (원본 `MyCurren.html` + 서버 연동 약 70줄)

### API

GET/POST `/api/ai/status|json` · GET/PUT `/api/state` · POST `/api/import` · POST `/api/reset` · GET `/api/snapshots` · POST `/api/restore/{rev}` · GET `/api/completions` · GET `/api/health`

### AI (선택)

서버를 켜기 전에 `ANTHROPIC_API_KEY` 환경변수를 설정하면 서버가 대신 Anthropic을 호출합니다(기본 모델 `claude-haiku-5-5`, `MYCURREN_MODEL`로 변경). 키는 서버에만 있고 브라우저로 나가지 않습니다. 키가 없으면 AI는 꺼지고 규칙 기반으로 동작합니다. 사용자가 직접 누른 AI 기능의 입력만 전송되며, 분당 20회·입력 2만 자 제한이 있습니다. 설정 화면에 전송 고지가 표시됩니다.

### 동작 규칙

- 서버 데이터가 있으면 서버가 기준, 서버가 비었고 브라우저에 데이터가 있으면 1회 이전
- 다른 탭이 먼저 저장하면 409로 거부하고 덮어쓰지 않음(새로고침 안내)
- 초기화·가져오기·복원은 이전 상태가 서버 스냅샷에 남음(최근 50개 + import/reset 보호)

### 테스트

```bash
python -m unittest tests.test_api tests.test_ai   # API·AI 테스트 18건
node tests/e2e_jsdom.js                           # 서버를 띄운 뒤 (jsdom 필요, 포트 8765)
# tests/e2e_ai_jsdom.js 는 가짜 AI 응답 서버(포트 8766)가 필요
```

### 확인하지 않은 것

실제 Chrome 화면 동작, 계정·다기기 인증(현재 로컬 단일 사용자), PostgreSQL 전환, Windows 실행, 실제 Anthropic API 호출(키가 없어 가짜 응답으로만 테스트), AI 응답 품질.

AGENTS.md 규칙 12(프레임워크 금지)는 프론트에만 적용했고 백엔드는 별도 폴더입니다. 규칙 9(외부 전송 금지): 서버는 127.0.0.1 로컬만 허용합니다.

## 라이선스

MIT

## 관련 저장소 (같은 앱의 다른 구현)

"커리큘럼 루틴"은 아래처럼 여러 방식으로 만들어져 있습니다. 어느 쪽을 이어서 개발할지 정하면 이 표의 상태 칸에 적어 두세요.

| 저장소 | 구현 | 데이터 저장 | 상태 |
|---|---|---|---|
| [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3) | React(단일 HTML) + FastAPI + PostgreSQL, PWA | 서버(계정별, 여러 기기 동기화) | 배포 중 |
| [curriculum-app](https://github.com/s22600080/curriculum-app) | Expo / React Native + Supabase | Supabase(익명 로그인) | 초기 단계 |
| [unified-planner](https://github.com/s22600080/unified-planner) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 중 |
| [mycurren](https://github.com/s22600080/mycurren) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 종료 |
