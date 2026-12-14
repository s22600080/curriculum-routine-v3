# TODO — MyCurren

프로젝트: `C:\ai-projects\mycurren`
결과물: `MyCurren.html` (단일 HTML, 130KB)
갱신: 2026-11-30

## Phase 상태

| Phase | 내용 | 상태 | 완료 기준 / 확인 |
|---|---|---|---|
| A | 환경 확인, AGENTS/TODO/CHANGELOG, HTML 셸·CSS 토큰·상태·저장·날짜·화면전환 | Implemented / Tested | 브라우저에서 10개 화면 로딩·전환, 새로고침 후 `S.slots`/`S.curs` 유지 확인 |
| B | 일정 엔진: 주간 그리드, 드래그 이동+고정, 시작 시각 직접 지정, 상세 패널, 일/주/월, 자동 배치, 로드맵 | Implemented / Tested | `09:30` 직접 지정 → `st=570, manualTime=true`; 리듬 변경 후에도 유지; 완료 슬롯 이동 차단; 월 보기 렌더 확인 |
| C | 오늘/루틴: 우선순위, 타이머, 완료·일부 완료, 복습 생성, 롤오버, 정리 대기, 하루 마감, 여유 원장, 피로도 | Implemented / Partially Tested | 완료 기록 `u 40→48`, `src` 구분 확인; 오래된 정리 대기 만료 → `arch MISSED`; 타이머·원장·4단계 마감 구현(일부 수동 시나리오 미실행) |
| D | 지식 엔진: 약한 개념 TOP3, 선행 그래프, 퀴즈(폴백+AI), 오답, 코치 진단 | Implemented / Partially Tested | 자가 점검 3문항 제출 → `u 48→74, tested=false`; AI 없이 동작 확인; AI 경로는 런타임 없어 미실행 |
| E | 커리큘럼 입력: 직접/재생목록/자료+설계, 미리보기→승인→배치 | Implemented / Partially Tested | 직접 생성·단위·일정 추가 확인; 재생목록 HTTPS 필터·미리보기 구현; 자료 업로드/AI 설계 경로는 파일 업로드 시나리오 미실행 |
| F | 재배치·조정·설정·분석·목표, 되돌리기, 만료 | Implemented / Partially Tested | 제안이 직접 지정 시각 슬롯을 건드리지 않음 확인; 항목별 승인·거절·만료·되돌리기 구현 |
| G | 모바일 UI, 웹/모바일/함께 보기, 전역 검색, 플래너, 로드맵 | Implemented / Partially Tested | 모바일 전환 후 가로 스크롤 없음 확인; 검색 확장·모바일 6탭 구현 |
| H | 12장 검증 시나리오 | Tested | `verify_h.js` 19개 항목 전부 통과 — `VERIFICATION.md` 참조 |

## 운영 지침 반영 확인

| 항목 | 반영 위치 | 상태 |
|---|---|---|
| `claude` 없음/거부 시 즉시 비활성화 + 규칙 폴백 | `detectRuntime()`, `aiJson()`, `fallbackQuiz()`, `coachText()` | 확인 |
| 시작 시각 `st`/`stDay` 직접 입력 + `manualTime` 보호 | 상세 패널 `d-st`/`d-manual`, 모바일 `data-mst`, `recalcRhythm()`, `makeProposal()` | 확인 |
| 기존 파일 구간 편집·백업 | 모든 파괴적 작업 전 `backup()` (`cr1_bk`) | 확인 |
| 사실/추정 구분 | `src:USER/DEFAULT`, `tested:true/false`, `act/min`, `outcome` | 확인 |

## 검증 로그 (실제 실행)

| 항목 | 결과 |
|---|---|
| `node --check` (추출 스크립트) | 통과 (exit 0) |
| 브라우저 로딩 (HTTP 127.0.0.1:8766) | 통과 — 10개 화면, 오류 0 |
| 새로고침 후 상태 유지 | 통과 — 슬롯·커리큘럼 보존 |
| 직접 시작 시각 보호 | 통과 — 리듬 변경 후 `st=570` 유지 |
| 재배치가 직접 지정 슬롯 회피 | 통과 |
| 완료 기록·이해도 반영 | 통과 — `DONE`, `u=48`, `c=44` |
| 04:00 서비스 날짜 | 통과 — 03:59→`2026-11-29`, 04:00→`2026-11-30` |
| 자가 점검 퀴즈 (AI 없음) | 통과 — `u=74`, `tested=false` |
| 목적별 복습 생성 | 통과 — 개념 이해 3회 생성 |
| 정리 대기 2일 만료 | 통과 — `arch`에 `MISSED` 보관 |
| XSS 이스케이프 | 통과 — `<img onerror>` 실행 안 됨, 텍스트로 표시 |
| 모바일 가로 스크롤 | 통과 — 없음 |
| AI API 경로 / PDF 업로드 / 실제 포인터 드래그 / 장시간 타이머 / 브라우저 동기화 | 미실행 — 런타임·API 키·수동 조작 필요 (`VERIFICATION.md`에 명시) |
| Phase H 12장 시나리오 19개 항목 | 통과 — `verify_h.js` 실행, 결과는 `VERIFICATION.md` |

## 알려진 제약
- AI 런타임(`claude`) 없음 → 모든 AI 기능은 규칙 기반 폴백만 검증.
- 학습 기록은 브라우저 로컬에만 저장(동기화 비활성).
- `2.txt` 15장의 미결정 사항(예상 완료일 보정 공식, 주 10시간 고정값 등)은 임의 확정하지 않음.
