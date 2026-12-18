# 커리큘럼 루틴 v3

목표, 학습 일정, 실행 기록, 복습, 재계획을 연결하는 한국어 학습 계획 웹앱입니다. 데이터는 FastAPI와 PostgreSQL에 저장하고, 화면은 모바일·데스크톱 브라우저에서 사용할 수 있습니다.

> **상태: 공개 프리뷰 / 출시 준비 중.** 자동 빌드, 프런트 테스트, PostgreSQL 통합 테스트가 구성되어 있습니다. 다만 실제 사용자 파일럿과 운영 모니터링은 아직 없으므로, 상용·학교 운영이 검증된 제품으로 소개하지 않습니다.

**라이브 프리뷰:** https://curriculum-routine-v3.vercel.app  
**개인정보 처리방침:** https://curriculum-routine-v3.vercel.app/privacy.html

## 계보: 여섯 번의 시도 끝에 지금의 v3

이 저장소는 같은 주제로 만든 여러 시도를 하나로 모은 곳입니다. 지금의 앱은 v3이고, 앞선 시도들은 무엇이 막혀서 어떻게 바뀌었는지와 함께 [`history/HISTORY.md`](history/HISTORY.md)에 정리했습니다.

| 단계 | 형태 | 결과 |
|---|---|---|
| 단일 HTML 앱 (커리큘럼 루틴, MyCurren, unified-planner) | 브라우저 저장만 사용 | 데이터가 한 브라우저에만 남아 다기기·백업이 어려움 |
| HTML + 서버 (v2.1 통합 패키지) | FastAPI + PostgreSQL | 서버 오류와 인증 설계 부족 |
| 모바일 앱 시도 (curriculum-app) | Expo + Supabase | 별도 방향 |
| **v3 (이 앱)** | React + FastAPI + PostgreSQL | 계정, 서버 저장, 자동 테스트 |

## 제품이 해결하려는 문제

학습 목표를 실행 가능한 일정으로 나누고, 완료 기록을 보존하면서 다음 계획을 조정합니다. 사용자는 자동 배치 결과를 확인한 뒤 적용하며, 다른 기기에서 먼저 바뀐 데이터는 revision 충돌로 감지해 덮어쓰지 않습니다.

## 현재 동작하는 범위

- 계정 가입·로그인, 세션 관리, 비밀번호 변경
- 커리큘럼·학습 항목·일정·완료 기록 관리
- 자동 배치 제안과 사용자 확인 후 적용
- 서버의 PostgreSQL 저장 및 revision 기반 동기화
- JSON 백업·복원, 로그인 기기 확인 및 로그아웃
- PWA 서비스 워커로 정적 화면과 빌드 자산 캐시

- 이메일 인증과 비밀번호 재설정(코드 구현, **배포 검증 전**: Resend 키와 발신 도메인이 필요합니다. 아래 "메일 발송 설정" 참고)
- 일정 시작 전 푸시 알림 (코드 구현, **배포 검증 전**: VAPID 키와 주기 실행기가 필요합니다. `docs/PUSH_NOTIFICATIONS.md`)
- AI 코치 (코드 구현, **배포 검증 전**: 동의한 사용자가 직접 요청할 때만 숫자 요약을 보냅니다. `docs/AI_COACH.md`)

상세한 구현 상태와 제한은 `docs/MIGRATION_PLAN.md`, `docs/API_TRANSITION.md`를 참고하세요.

## 메일 발송 설정

이메일 인증과 비밀번호 재설정 메일은 Resend로 보냅니다. 아래 값은 Vercel 환경 변수에만 넣고 Git에는 올리지 않습니다.

| 변수 | 설명 |
|---|---|
| `RESEND_API_KEY` | Resend에서 발급한 API 키 |
| `MAIL_FROM` | Resend에서 검증한 발신 주소. 예: `커리큘럼 루틴 <noreply@내도메인>` |
| `APP_BASE_URL` | 메일 링크의 기준 주소 (기본값은 배포 주소) |

Resend의 테스트 발신 주소는 계정 소유자 본인에게만 보낼 수 있으므로, 실제 사용자에게 보내려면 도메인 검증이 필요합니다. 값이 없으면 가입과 로그인은 그대로 동작하고, 메일 발송 요청만 실패로 처리됩니다.

## 기술 구성

| 구간 | 기술 |
|---|---|
| 프런트엔드 | React 18, Vite, Tailwind CSS 4, lucide-react |
| 백엔드 | FastAPI, Pydantic |
| 데이터베이스 | PostgreSQL, psycopg 3 |
| 배포 | Vercel 정적 자산 + Python Functions |
| 검증 | Vitest 프런트 테스트, PostgreSQL 왕복 테스트, GitHub Actions |

브라우저 런타임에서 JSX를 변환하거나 UI 프레임워크를 CDN에서 내려받지 않습니다. React, 아이콘, CSS는 빌드 산출물로 묶습니다. 로그인 데이터와 계정 정보는 외부 AI 서비스로 보내지 않습니다. 학습 요약은 AI 코치에 동의한 사용자가 직접 요청할 때만 전송합니다(`docs/AI_COACH.md`).

## 로컬 개발

필요한 것: Node.js 20 이상, Python 3.12 이상, PostgreSQL 16 이상.

1. 저장소 루트에서 Python 환경을 준비하고 의존성을 설치합니다.

   ```bash
   python -m venv .venv
   # Windows: .venv\Scripts\activate
   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. PostgreSQL 데이터베이스를 만들고 `DATABASE_URL`을 설정합니다.

   ```bash
   createdb curriculum_routine
   # 예시일 뿐입니다. 운영 비밀번호를 코드나 문서에 저장하지 마세요.
   # Windows PowerShell:
   $env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/curriculum_routine"
   ```

3. 터미널 하나에서 API를 실행합니다.

   ```bash
   cd backend
   uvicorn app:app --reload --port 8000
   ```

4. 다른 터미널에서 프런트엔드를 실행합니다.

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

   `http://127.0.0.1:5173`에서 접속합니다. 개발 서버는 `/api`와 `/health`를 FastAPI의 `127.0.0.1:8000`으로 프록시합니다.

## 검사와 빌드

```bash
cd frontend
npm ci
npm audit
npm test
npm run build
```

PostgreSQL 왕복 통합 테스트는 프로젝트 루트에서 실행하며 `DATABASE_URL`이 필요합니다.

```bash
python -m compileall -q backend api
python backend/tests/roundtrip_check.py
```

GitHub Actions는 프런트 의존성 감사·테스트·빌드와 PostgreSQL 서비스 컨테이너 기반 백엔드 검사를 실행합니다.

## 데이터·보안 설계

- `cr.*` 관계형 테이블이 학습 데이터의 원본입니다. `public.user_documents`는 revision 관리와 이전 데이터 백업 목적으로 유지됩니다.
- 저장 요청은 기반 revision을 확인합니다. 다른 기기에서 먼저 저장했으면 `409` 충돌로 처리하고 자동 덮어쓰지 않습니다.
- 비밀번호는 Argon2 해시로 저장합니다. 로그인 토큰 원문은 브라우저 저장소에 있고, 서버에는 해시가 저장됩니다.
- 실제 운영 전에는 Vercel의 `DATABASE_URL`, 신뢰 가능한 프록시 IP 처리, 계정 삭제와 불변 학습 원장 정책을 검증해야 합니다.
- 계정 삭제는 확인된 트랜잭션 안에서만 `cr.save_ledger` 삭제를 허용합니다. 평소 원장 수정·삭제는 트리거가 계속 차단합니다.

## 출시 전 남은 검증

현재 상태는 `docs/RELEASE_READINESS.md`에 기록합니다. 주요 미완료 항목:

- 모바일 실기기, 오프라인 재방문, 다른 기기 동시 저장, 계정 백업·복원 테스트
- 운영 DB의 백업·복원 절차와 실제 복원 시험
- Preview 배포에서 체크리스트를 실행한 뒤 Production 배포와 배포 커밋 SHA 확인
- 실제 사용자 파일럿과 피드백 기록 (아직 실시했다고 주장하지 않음)
- 개인정보 처리방침의 법률 검토 (내용은 구현에 맞춰 확정)

## 저장소의 현재 한계

- 프런트는 기존 단일 화면 구현을 빌드 파이프라인으로 옮기는 중입니다. UI 구성요소 분리와 전체 흐름 회귀 테스트는 계속 진행해야 합니다.
- 계정·학습 데이터 삭제 정책은 제품 출시 전에 확정해야 합니다. 현재 개인정보 처리방침은 초안입니다.
- 비밀번호 재설정은 **인증을 마친 이메일이 등록된 계정만** 쓸 수 있습니다. 이메일을 등록하지 않은 기존 계정은 비밀번호를 잊으면 복구 경로가 없습니다. 메일 발송은 운영 환경에서 Resend로 실제 전달되는지 아직 확인하지 않았습니다.

## 라이선스

별도 라이선스를 부여하지 않았습니다. 저장소 공개가 코드와 자료의 재사용·수정·재배포 허가를 뜻하지는 않습니다.
