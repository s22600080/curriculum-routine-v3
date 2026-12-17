# 관계형 전환 계획 (명세 v2.0 §11 기준)

## 현재 상태

- 운영 DB의 `public` 스키마: 기존 서비스 테이블 (users, auth_tokens, user_documents, login_attempts, idempotency_keys). 실제 서비스가 읽고 쓰는 곳.
- 운영 DB의 `cr` 스키마: 명세 DDL(`database/curriculum_routine_schema_v2.1.sql`) 적용 완료. 테이블 45개, ENUM 17개, 트리거 6개. `backend/relational.py`가 상태 문서를 이 스키마에 저장합니다(아래 '완료 상태' 참고).
- 생성 스크립트: `backend/migrations/001_create_cr_schema.py` (멱등).

## 매핑 결정

| 화면 데이터 | 명세 테이블 | 비고 |
|---|---|---|
| 계정 | `cr.users` + `cr.user_sessions` | 명세 `users`에는 로그인 아이디가 없어 `username` 컬럼을 추가. 계획안. 실제 로그인 토큰은 `public.auth_tokens`에 SHA-256 해시로 저장 |
| 설정(cap, weekend, start, end, break, max, days) | `user_settings` + `day_availability`(요일 7행) | `daily_cap_minutes`는 30~480 CHECK 준수 |
| 모드 | `user_settings.current_mode` | 회복 단계 카운터는 client_meta |
| 커리큘럼 | `curricula` | `end` → `target_end_date`, 보관 → `deleted_at` |
| 학습 항목 | `segments`(1 학습 = 1 단원) + `tasks` | 명세는 단원 단위 의존성이므로 학습 1개당 단원 1개로 둠. `remaining = total − 사용량` |
| 선행 학습 | `segment_dependencies` | DAG 트리거가 순환을 DB에서 거부 |
| 일정 | `slots` | `start_at/end_at`은 서비스 날짜 + 분을 Asia/Seoul로 변환. `pinned` → `is_user_confirmed` |
| 일정 상태 | `slots.status` | PARTIAL은 DB에 없으므로 DONE + 실행 기록 `PARTIAL`로 저장 |
| 결과 기록 | `execution_logs` | `completion = actual/planned`, 되돌리면 `reverted_at` 기록 (부분 인덱스 한 건만 유효) |
| 고정 일정 | `fixed_blocks` | `weekdays` 배열, 자정 넘김 지원 |
| 휴식일 | `rest_days` + 세이브 원장 `REST_DAY` | `cost_minutes`는 60/90/120 |
| 세이브 | `save_ledger` | 행 수정·삭제 불가 (트리거). 잔액 음수 불가 (트리거) |
| 클라이언트 전용 필드 | `client_meta` (신규 보조 테이블) | 원본 객체를 손실 없이 복원하기 위한 보관소 |
| 클라이언트 ID | `client_id_map` (신규 보조 테이블) | 화면 ID는 UUID라고 보장할 수 없어 서버 UUID와 매핑 |

## 화면 쪽에서 먼저 고쳐야 할 것

1. **세이브 적립 기록:** 상한(240) 때문에 실제로 늘어난 양만 원장에 남겨야 잔액과 원장 합이 맞습니다. 지금은 요청량을 그대로 기록합니다.
2. **일정 삭제:** 화면은 예정 일정을 배열에서 지웁니다. 명세에서는 `CANCELLED`(사유 `USER_DELETE`)로 바꿔야 합니다.

## 위험

- 명세의 `slots_no_overlap` 제약은 **겹침만** 막고, 화면이 쓰는 휴식 간격은 강제하지 않습니다. 기존 데이터에 겹침이 있으면 옮길 때 실패하므로, 옮기기 전에 목록으로 뽑아 확인해야 합니다.
- 기존 `user_documents`는 옮긴 뒤에도 백업으로 남깁니다. 옮기기 실패 시 원본을 보존합니다.

## 완료 상태 (갱신)

- 저장 원본: cr.* 명세 테이블 (backend/relational.py). public.user_documents는 revision 관리와 백업용으로만 남김.
- 왕복 테스트: backend/tests/roundtrip_check.py 3개 시나리오 통과 (초기 저장, 수정·되돌리기·원장 추가, 초기화).
- 실서버 테스트 통과: 빈 상태 조회, 저장, 겹침 422, 오래된 revision 409, 멱등 재전송, 삭제 후 cr 행 정리.
- 기존 사용자 이전: backend/migrations/002_import_legacy.py 실행 완료 (실패 0건).
- 잔액 불일치는 거부하지 않고 '잔액 보정' 원장 행을 추가함.

## 남은 과제 (명세 기준)

1. 명세 §12 엔드포인트별 API (현재는 문서 단위 저장만 제공).
2. 이메일 인증, 비밀번호 재설정 (§14): API·화면·테스트는 구현했습니다(`docs/API_TRANSITION.md`). 운영 환경에서 Resend 실제 전달을 확인하기 전까지 완료로 표시하지 않습니다. 기기별 세션·강제 로그아웃·비밀번호 변경·계정 삭제는 코드에 구현되어 있습니다.
3. 계정 삭제와 세이브 원장 불변 트리거: `cr.forbid_ledger_change()`가 트랜잭션 로컬 설정 `app.allow_account_ledger_delete=on`일 때만 DELETE를 허용하도록 변경했습니다. 계정 삭제 API만 이 설정을 켜고, 일반 경로의 원장 UPDATE/DELETE는 계속 차단합니다. PostgreSQL 통합 테스트로 확인합니다(`backend/tests/test_api_db.py`).
4. 개인정보 안내 문서(`frontend/public/privacy.html`): 수집 항목, 보관 기간(로그인 실패 최대 60분), 삭제 범위, 문의 경로, 만 14세 미만 가입 불가를 실제 구현에 맞춰 확정했습니다. 법률 검토는 별도로 필요합니다.
5. §16 핵심 테스트 중 나머지 (경계 시각, 동시 세션, 자정 넘김 등).

## 이전 계획 (참고)

1. `backend/relational.py`: 문서 → 명세 테이블 쓰기, 명세 테이블 → 문서 읽기.
2. 왕복 테스트: 문서 → DB → 문서가 원본과 같은지 확인 (임시 스키마에서 실행 후 삭제).
3. 기존 사용자 이전 스크립트: 실패 사용자는 목록으로 보고하고 원본 유지.
4. `public` 쓰기 경로를 `cr`로 전환하고, 전환 후 실서버 테스트.
