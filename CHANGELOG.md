# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed
- Impossible calendar dates (for example `2026-02-29` in a non-leap year) are rejected with 422 instead of failing later in the calculation step.
- Study-slot times must fit within one day (0–1440 minutes).
- Any unexpected error while checking schedule rules returns 422 instead of 500.
- Idempotency keys now store a fingerprint of the request. Reusing a key with different content returns 409. Rows saved before this change keep their old behavior.
- `docs/MIGRATION_PLAN.md` now matches the code: `cr` tables are the storage source, and session management endpoints already exist.

### Removed
- `backend_app.py`, a legacy backend that trusted an `X-User-Id` header. It was not used by the deployed entry point.

### Security
- Login throttling is now keyed by (username, IP), plus a per-IP cap, so one person cannot lock another user's account by failing logins on purpose.
- External CDN scripts are pinned to fixed versions with SRI `integrity` attributes.

### Changed
- README project tree now matches the repository. The draft privacy policy (`frontend/privacy.html`) now reflects the implementation: IP logging on failed logins, 60-minute retention, and browser storage.
- Stale duplicates removed: `index_1.html`, `backend_app.py`, and the v2.1 package zip.
- `login_attempts` gained an `ip` column and index (idempotent `ALTER TABLE ... IF NOT EXISTS`). The column is added automatically on first connection.
- Service worker cache name bumped so existing users receive the new frontend.

### Added
- GitHub Actions CI: import check and save/load round-trip check against PostgreSQL 16.
- Dependabot updates for pip and GitHub Actions.
- `SECURITY.md`, `.env.example`.
- Device sessions list, forced logout, password change, account deletion, and a draft privacy policy (`frontend/privacy.html`).

### Fixed
- `.env.example` was ignored by the `.env*` rule in `.gitignore`, so the file never reached the repository. Added an exception.
