# 커리큘럼 루틴 v3

계정별 학습 계획을 PostgreSQL에 저장하고, 여러 기기에서 같은 데이터를 보는 웹/PWA 앱입니다.

## 구성

```
curriculum_routine_v3/
├─ backend/
│  ├─ app.py          FastAPI 서버 (인증, 상태 저장, 검증, 프론트 제공)
│  ├─ schema.sql      PostgreSQL 스키마 (서버 시작 시 자동 적용)
│  └─ requirements.txt
└─ frontend/
   ├─ index.html      React 앱 (단일 파일)
   ├─ sw.js           서비스 워커 (오프라인 캐시)
   ├─ manifest.webmanifest
   └─ icon.svg
```

## 실행

1. PostgreSQL 데이터베이스 생성

   ```bash
   createdb curriculum_routine
   ```

2. 백엔드 설치 및 실행 (프로젝트 루트에서)

   ```bash
   pip install -r requirements.txt
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/curriculum_routine"
   cd backend && uvicorn app:app --reload --port 8000
   ```

## Vercel 배포

- 루트의 `vercel.json`이 `frontend/`를 정적 파일로, `api/index.py`를 FastAPI 함수로 배포합니다.
- Vercel 프로젝트 환경 변수에 `DATABASE_URL`(PostgreSQL 연결 문자열)을 등록해야 로그인과 저장이 동작합니다.

3. 브라우저에서 `http://localhost:8000` 접속 → 가입 후 사용

서버가 프론트엔드와 API를 함께 제공하므로 CORS 설정이나 별도 웹 서버가 필요 없습니다.
PWA 설치와 서비스 워커는 `http://localhost` 또는 `https://` 에서 동작합니다.

## 데이터 동기화 방식

- 학습 데이터는 한 계정당 하나의 상태 문서(schema 21)로 저장됩니다.
- 저장할 때 마지막으로 받은 `revision`을 함께 보내며, 서버 값과 다르면 `409`로 거부합니다.
  다른 기기에서 먼저 바뀐 경우 화면에서 "최신 데이터 불러오기"로 서버 값을 받을 수 있습니다.
- 연결이 끊기면 변경은 브라우저에 남고, 다시 연결되면 자동으로 저장합니다.

## 알려진 제한

- **v4 형식 백업(구 `index_v2.1.html`에서 내보낸 파일)은 가져올 수 없습니다.** 구 앱은 별도 데이터 형식이므로 v3 가져오기에서 거부됩니다.
- React, Babel, Tailwind는 CDN에서 불러옵니다. 서비스 워커는 처음 방문 후에 캐시하므로, 첫 방문은 인터넷 연결이 필요합니다.
- `icon.svg` 하나만 사용합니다. 일부 기기의 홈 화면 아이콘은 PNG가 필요할 수 있습니다.
- 푸시 알림, AI 코치, 자원 검증은 아직 구현되지 않았습니다.
- 구 v2.1 백엔드의 관계형 테이블(slots, execution_logs 등)과 규칙 엔진은 이 버전에 포함되지 않았습니다. 상태 문서 단위로 검증하며, 세부 불변식은 프론트엔드 규칙에 따릅니다.
