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

-- 이메일 인증·비밀번호 재설정 (추가 전용 변경: 기존 컬럼·행은 건드리지 않는다)
-- 롤백: DROP TABLE email_tokens; DROP INDEX users_email_verified_uidx; ALTER TABLE users DROP COLUMN email, DROP COLUMN email_verified_at;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

-- 인증이 끝난 주소만 계정 하나에 묶는다. 미인증 주소는 중복을 허용해 남의 주소 선점을 막는다.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_verified_uidx ON users (lower(email)) WHERE email_verified_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash text PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    purpose    text NOT NULL CHECK (purpose IN ('verify', 'reset')),
    email      text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at    timestamptz
);

CREATE INDEX IF NOT EXISTS email_tokens_user_purpose_idx ON email_tokens (user_id, purpose, created_at);
