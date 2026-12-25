-- 커리큘럼 루틴 v3 통합 스키마 (PostgreSQL 13+)
-- 데이터 기준: 프론트엔드 상태 문서 schema=21 (revision 기반 낙관적 동시성 제어)

CREATE TABLE IF NOT EXISTS users (
    user_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username      text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{2,20}$'),
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash text PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS auth_tokens_user_idx ON auth_tokens (user_id);

CREATE TABLE IF NOT EXISTS user_documents (
    user_id        uuid PRIMARY KEY REFERENCES users (user_id) ON DELETE CASCADE,
    schema_version int NOT NULL DEFAULT 21 CHECK (schema_version = 21),
    revision       int NOT NULL CHECK (revision >= 1),
    data           jsonb NOT NULL,
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS login_attempts (
    attempt_id bigserial PRIMARY KEY,
    username   text NOT NULL,
    failed_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE login_attempts ADD COLUMN IF NOT EXISTS ip text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS login_attempts_user_time_idx ON login_attempts (username, failed_at);
CREATE INDEX IF NOT EXISTS login_attempts_ip_time_idx ON login_attempts (ip, failed_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id    uuid NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    idem_key   text NOT NULL,
    response   jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, idem_key)
);

ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS request_hash text;

ALTER TABLE auth_tokens ADD COLUMN IF NOT EXISTS device_label text;

-- 푸시 알림 (추가 전용 변경)
-- 롤백: DROP TABLE push_sent; DROP TABLE push_subscriptions;
CREATE TABLE IF NOT EXISTS push_subscriptions (
    sub_id          bigserial PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    endpoint        text NOT NULL UNIQUE,
    p256dh          text NOT NULL,
    auth            text NOT NULL,
    device_label    text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_success_at timestamptz,
    failure_count   int NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);

-- 같은 일정(같은 시작 시각)에 알림을 한 번만 보내기 위한 기록. 일정이 옮겨지면 새 시작 시각으로 다시 알린다.
CREATE TABLE IF NOT EXISTS push_sent (
    slot_id  uuid NOT NULL,
    start_at timestamptz NOT NULL,
    user_id  uuid NOT NULL,
    sent_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (slot_id, start_at)
);

CREATE INDEX IF NOT EXISTS push_sent_time_idx ON push_sent (sent_at);

-- 비밀번호를 잊었을 때 쓰는 복구 코드 (추가 전용 변경). 원문은 저장하지 않는다. 계정마다 하나, 쓰면 새것으로 바뀐다.
-- 롤백: DROP TABLE recovery_codes;
CREATE TABLE IF NOT EXISTS recovery_codes (
    user_id    uuid PRIMARY KEY REFERENCES users (user_id) ON DELETE CASCADE,
    code_hash  text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 다른 앱이 같이 쓰는 잠긴 보관함 (추가 전용 변경, backend/vault.py). 내용은 기기에서 잠겨 와서 읽을 수 없다.
-- 롤백: DROP TABLE vaults, vault_creations;
CREATE TABLE IF NOT EXISTS vaults (
    owner   text PRIMARY KEY CHECK (length(owner) = 64),
    blob    text NOT NULL,
    rev     integer NOT NULL DEFAULT 1,
    used_on date NOT NULL DEFAULT current_date
);
CREATE TABLE IF NOT EXISTS vault_creations (
    who     text NOT NULL,
    made_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vault_creations_time_idx ON vault_creations (made_at);
