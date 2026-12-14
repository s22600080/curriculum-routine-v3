# unified-planner

> **보관용 안내**: 이 저장소는 단일 HTML 통합 버전입니다. 계정 기반의 최신 구현은 [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3)를 보세요.

커리큘럼 루틴 워크스페이스 + 디지털 플래너를 하나로 통합한 **단일 HTML 웹 앱**. 앱 표시 이름은 **MyCurren**입니다.

## 소개

2026-12-03 통합(G-40): `digital_planner (1).html`의 5일 주간표를 커리큘럼 루틴 워크스페이스 앱에 탭으로 추가했습니다. 원본 2개는 그대로 보존하고, 산출물은 `index.html` 한 파일로 동작합니다.

- 통합 소스(읽기 전용): `digital_planner (1).html`, `curriculum-routine/index.html`
- 산출물: `index.html` (~155 KB, 빌드 과정 없음). 외부 라이브러리는 PDF 가져오기에 쓰는 pdf.js(cdnjs) 하나뿐이며, PDF 기능을 쓸 때만 필요합니다. 나머지는 오프라인으로 동작합니다.
- 원본 백업: `_backup/` (저장소에는 포함하지 않음)

## 주요 기능

- 오늘 / 주간 / 목표 / 계획 / 공부 / 통계 / 설정 탭
- `🗓️ 주간 플래너` 탭 — 디지털 플래너 레이아웃 + 고정 일정·학습 슬롯 자동 연동
- 데이터 격리: 통합 앱은 `cr1`(`cr1_bk`, `cr1_fx`, `cr1_tm`, `cr1_ts`) 키 사용
- 서버 불필요 — 브라우저에서 바로 실행

## 원본 워크스페이스 HTML (workspace/)

통합 전 원본 파일을 참고용으로 보관합니다. 실행은 루트 index.html을 사용하세요.

- workspace/커리큘럼 루틴 워크스페이스 최종.html — 워크스페이스 최종본
- workspace/커리큘럼 루틴 워크스페이스 루틴실제.html — 실기본
- workspace/MyCurren_통합_플래너_v2.html — MyCurren 통합 플래너 v2

## 기술 스택

HTML + CSS + Vanilla JavaScript (단일 파일), `localStorage` 영속화. PDF 가져오기에만 pdf.js 3.11.174를 CDN에서 불러옵니다(무결성 해시 미적용).

외부 호출은 두 가지뿐입니다.

- pdf.js 3.11.174 (cdnjs): PDF 자료에서 텍스트를 읽을 때만 사용
- Google Fonts (Noto Sans KR): 글꼴 로딩

## 제한 사항

- AI 기능(학습 자료로 커리큘럼 만들기, 이해도 점검 퀴즈 생성, AI 약점 진단)과 기기 간 동기화는 claude.ai 환경의 `claude` 객체가 있을 때만 동작합니다. 그 밖의 호스팅(예: Vercel)에서는 AI 기능이 "사용할 수 없어요"를 표시하거나 규칙 기반 문항으로 대신하고, 동기화는 꺼진 상태로 동작합니다.
- 데이터는 이 브라우저의 `localStorage`에만 저장됩니다. 기기를 옮길 때는 설정 화면의 내보내기/가져오기로 수동 이동합니다.
- 고정 일정(요일별 수업·근무 시간)은 기본값이 없습니다. 설정 화면에서 직접 입력합니다. 설정의 초기화는 저장 데이터와 고정 일정을 모두 지우고 빈 상태로 되돌립니다(직전 백업은 남습니다).

## 설치 / 실행

설치가 필요 없습니다.

```bash
# 방법 1) 파일을 더블클릭
# 방법 2) 정적 서버
npx serve .
```

또는 Vercel 정적 배포: `https://unified-planner-steel.vercel.app`

## 관련 저장소 (같은 앱의 다른 구현)

"커리큘럼 루틴"은 아래처럼 여러 방식으로 만들어져 있습니다. 어느 쪽을 이어서 개발할지 정하면 이 표의 상태 칸에 적어 두세요.

| 저장소 | 구현 | 데이터 저장 | 상태 |
|---|---|---|---|
| [curriculum-routine-v3](https://github.com/s22600080/curriculum-routine-v3) | React + Vite + FastAPI + PostgreSQL, PWA | 서버(계정별, 여러 기기 동기화) | 배포 중 |
| [curriculum-app](https://github.com/s22600080/curriculum-app) | Expo / React Native + Supabase | Supabase(익명 로그인) | 초기 단계 |
| [unified-planner](https://github.com/s22600080/unified-planner) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 중 |
| [mycurren](https://github.com/s22600080/mycurren) | 순수 JS 단일 HTML | 브라우저 `localStorage` | 배포 종료 |

## 라이선스

MIT
