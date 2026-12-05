# curriculum-app

한동대학교 커리큘럼/공모전 매칭을 위한 Expo · React Native 모바일 앱 (개인 프로젝트).

## 소개

전공 커리큘럼과 공모전·프로젝트 정보를 한곳에서 탐색하고, 개인 학습 루틴과 연결하도록 설계한 크로스 플랫폼 앱입니다. 서버는 Supabase를 사용하며, 클라이언트 상태는 Zustand, 비동기 데이터는 React Query로 관리합니다.

## 주요 기능

- 커리큘럼/공모전 탐색 및 매칭 화면
- 개인 학습 루틴·목표 관리
- Supabase 기반 인증/데이터 동기화
- Expo Router 기반 스크린 네비게이션
- NativeWind(Tailwind) 스타일링, 다크/라이트 대응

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
```

## 환경 변수

| 변수 | 설명 |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon 키 |

`.env` 는 저장소에서 제외되며, 실제 값은 커밋하지 않습니다.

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
- E2E/CI 없음
- 백엔드 스키마는 별도 저장소 관리

## 라이선스

MIT
