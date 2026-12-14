# 커리큘럼 루틴 v3

계정별 학습 계획을 PostgreSQL에 저장하고, 여러 기기에서 같은 데이터를 보는 웹/PWA 앱입니다.

**라이브 데모**: https://curriculum-routine-v3.vercel.app

## 화면

<!-- TODO: 스크린샷 2~3장을 docs/screenshots/에 넣고 아래 줄의 주석을 푸세요.
![오늘 화면](docs/screenshots/today.png)
![주간 화면](docs/screenshots/week.png)
-->

## 구성

```
curriculum_routine_v3/
├─ backend/
│  ├─ app.py          FastAPI 서버 (인증, 상태 저장, 검증, 프론트 제공)
│  ├─ relational.py   상태 문서 ↔ cr.* 관계형 테이블 변환
│  ├─ migrations_cr.py  cr 스키마 보조 DDL
│  ├─ schema.sql      PostgreSQL 스키마 (서버 시작 시 자동 적용)
│  ├─ migrations/     일회성 마이그레이션 스크립트
│  └─ tests/          왕복 검증 (roundtrip_check.py, PostgreSQL 필요)
├─ api/               Vercel 진입점
├─ database/          통합 명세 v2.1 SQL
├─ docs/              전환·API 설계 문서
├─ frontend/
│  ├─ index.html      React 앱 (단일 파일)
│  ├─ privacy.html    개인정보 처리방침 (초안)
│  ├─ sw.js           서비스 워커 (오프라인 캐시)
│  ├─ manifest.webmanifest
│  └─ icon.svg
├─ requirements.txt
├─ vercel.json
└─ .env.example       환경 변수 예시 (값 없음)
```

## 실행

1. PostgreSQL 데이터베이스 생성

   ```
   createdb curriculum_routine
   ```

2. 백엔드 설치 및 실행 (프로젝트 루트에서)

   ```
   pip install -r requirements.txt
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/curriculum_routine"
   cd backend && uvicorn app:app --reload --port 8000
   ```

3. 브라우저에서 `http://localhost:8000` 접속 → 가입 후 사용

서버가 프론트엔드와 API를 함께 제공하므로 CORS 설정이나 별도 웹 서버가 필요 없습니다. PWA 설치와 서비스 워커는 `http://localhost` 또는 `https://` 에서 동작합니다.

## Vercel 배포

- 루트의 `vercel.json`이 `frontend/`를 정적 파일로, `api/index.py`를 FastAPI 함수로 배포합니다.
- Vercel 프로젝트 환경 변수에 `DATABASE_URL`(PostgreSQL 연결 문자열)을 등록해야 로그인과 저장이 동작합니다.

## 데이터 동기화 방식

- 웹 화면은 상태 문서(schema 21)를 주고받지만, 서버는 학습 데이터를 `cr` 관계형 테이블로 저장합니다. `public.user_documents`는 revision 및 레거시 백업에 사용합니다. 도메인별 API 전환은 아직 완료되지 않았습니다.
- 저장할 때 마지막으로 받은 `revision`을 함께 보내며, 서버 값과 다르면 `409`로 거부합니다. 다른 기기에서 먼저 바뀐 경우 화면에서 "최신 데이터 불러오기"로 서버 값을 받을 수 있습니다.
- 연결이 끊기면 변경은 브라우저에 남고, 다시 연결되면 자동으로 저장합니다.

## 알려진 제한

- **v4 형식 백업(구 `index_v2.1.html`에서 내보낸 파일)은 가져올 수 없습니다.** 구 앱은 별도 데이터 형식이므로 v3 가져오기에서 거부됩니다.
- React, Babel, Tailwind는 CDN에서 불러옵니다. 서비스 워커는 처음 방문 후에 캐시하므로, 첫 방문은 인터넷 연결이 필요합니다.
- `icon.svg` 하나만 사용합니다. 일부 기기의 홈 화면 아이콘은 PNG가 필요할 수 있습니다.
- 푸시 알림, AI 코치, 자원 검증은 아직 구현되지 않았습니다.
- 세부 규칙 전부가 서버에서 강제되는 것은 아닙니다. 현행 구현과 남은 범위는 `docs/MIGRATION_PLAN.md`, 도메인별 API 전환 방향은 `docs/API_TRANSITION.md`를 참고하세요.
- 개인정보 처리방침(`frontend/privacy.html`)은 검토·확정 전 **초안**입니다.
- 이메일 인증·비밀번호 재설정은 아직 없습니다. Resend 키와 검증된 발신 도메인이 준비되어야 발송을 검증할 수 있습니다.

## 관련 저장소 (같은 앱의 다른 구현)

"커리큘럼 루틴"은 아래처럼 여러 방식으로 만들어져 있습니다. 어느 쪽을 이어서 개발할지 정하면 이 표의 상태 칸에 적어 두세요.

| 저장소 | 구현 | 데이터 저장 | 상태 |
| --- | --- | --- | --- |
| [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3) | React(단일 HTML) + FastAPI + PostgreSQL, PWA | 서버(계정별, 여러 기기 동기화) | 배포 중 |
| [curriculum-app](https://github.com/s22600080/curriculum-app) | Expo / React Native + Supabase | Supabase(익명 로그인) | 초기 단계 |
| [unified-planner](https://github.com/s22600080/unified-planner) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 중 |
| [mycurren](https://github.com/s22600080/mycurren) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 종료 |

## 라이선스

<!-- 라이선스를 정한 뒤 LICENSE 파일을 추가하고 이 줄을 해당 내용으로 바꾸세요. -->
현재 별도 라이선스를 부여하지 않았습니다. 저장소 공개만으로 코드의 재사용·수정·재배포를 허가하는 것은 아닙니다. 코드와 자료의 권리 관계를 확인한 뒤 라이선스를 결정할 예정입니다.
