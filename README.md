# curriculum-app

> **참고**: 같은 학습 루틴 주제를 다룬 Expo(React Native) 앱입니다. 웹 쪽 최신 구현은 [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3)를 보세요.

한동대학교 커리큘럼/공모전 매칭을 위한 Expo · React Native 모바일 앱 (개인 프로젝트).

## 소개

전공 커리큘럼과 공모전·프로젝트 정보를 한곳에서 탐색하고, 개인 학습 루틴과 연결하도록 설계한 크로스 플랫폼 앱입니다. 서버는 Supabase를 사용하며, 클라이언트 상태는 Zustand, 비동기 데이터는 React Query로 관리합니다.

## 주요 기능

- 커리큘럼/공모전 탐색 및 매칭 화면
- 개인 학습 루틴·목표 관리
- Supabase 기반 인증/데이터 동기화
- Expo Router 기반 스크린 네비게이션
- NativeWind(Tailwind) 스타일링 (라이트 모드 기준, `app.json`의 `userInterfaceStyle: light`)

## 기술 스택

| 구분 | 기술 |
|---|---|
| 프레임워크 | Expo (React Native), Expo Router |
| 언어 | TypeScript |
| 스타일 | NativeWind / Tailwind CSS |
| 상태 관리 | Zustand, React Query |
| 백엔드 | Supabase (`@supabase/supabase-js`) |
| UI | lucide-react-native, react-native-svg |

## 설치

```bash
git clone https://github.com/s22600080/curriculum-app.git
cd curriculum-app
npm install
```

## 실행

```bash
# 로컬 환경 변수 복사 후 값 채우기 (.env 는 git 제외)
cp .env.example .env

npx expo start          # 개발 서버
npx expo start --web    # 웹
npm run typecheck       # TypeScript 타입 검사 (tsc --noEmit)
```

## 보안 (Supabase RLS)

앱은 공개 키(`EXPO_PUBLIC_SUPABASE_ANON_KEY`)로 DB에 직접 접근하고 익명 로그인을 쓰므로, **데이터 보호는 Row Level Security 정책에 달려 있습니다.**

- [`supabase/policies.sql`](supabase/policies.sql)을 Supabase 대시보드 SQL Editor에서 실행하세요. 여러 번 실행해도 안전합니다.
  - `users`, `user_missions`: 본인(`auth.uid()`) 행만 조회·생성·수정·삭제
  - `curriculum_templates`, `activities`: 로그인한 사용자는 읽기만 가능
- 적용 후 대시보드 > Authentication > Policies에서 네 테이블 모두 RLS가 켜져 있는지 확인하세요.
- 익명 로그인은 누구나 계정을 만들 수 있으므로, 대시보드 > Authentication > Sign In / Providers에서 CAPTCHA와 속도 제한을 켜는 것을 권장합니다.
- 익명 계정은 앱 데이터를 지우거나 기기를 바꾸면 사라집니다. 이메일/소셜 계정 연결(`linkIdentity`)은 아직 없습니다.
- `service_role` 키는 서버에서만 쓰고 앱에 넣지 마세요.

## 환경 변수

| 변수 | 설명 |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon 키 |

두 값이 없으면 `lib/supabase.ts`에서 시작 시 오류가 납니다. `.env` 는 저장소에서 제외되며, 실제 값은 커밋하지 않습니다.

앱은 익명 로그인(`signInAnonymously`)을 사용하므로, Supabase 대시보드에서 Anonymous sign-ins가 켜져 있어야 합니다.

## 프로젝트 구조

```
app/          # Expo Router 스크린
components/   # 재사용 컴포넌트
services/     # Supabase/데이터 접근 계층
hooks/        # 커스텀 훅
lib/          # 유틸리티
types/        # 타입 정의
```

## 상태

작업 중인 개인 프로젝트입니다. 아래 항목은 아직 미완료일 수 있습니다.

- 자동 배포 파이프라인 없음 (수동 빌드)
- 테스트 및 CI 없음 (타입 검사 `npm run typecheck`만 있음)
- 이 저장소에는 DB 스키마와 RLS 정책이 없습니다. `types/database.types.ts`는 수기로 작성된 타입이므로 실제 DB와 다를 수 있습니다.
- 미션 재생성은 기존 미션 삭제 후 삽입으로 처리되어 중간 실패 시 미션이 사라질 수 있습니다.
- 데이터 조회 실패 시 오류 안내 없이 빈 화면이 나올 수 있습니다.
- `app.json`에 `ios.bundleIdentifier`, `android.package`가 없어 네이티브 빌드 전에 설정이 필요합니다.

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
