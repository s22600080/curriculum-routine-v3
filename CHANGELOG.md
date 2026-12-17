# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- AI coach (opt-in). A user who consents can ask for advice; the server builds a numbers-only summary of the last 14 days and the next 7 days, shows it for preview, and sends it to the Anthropic API only after the user confirms. Names are excluded unless the user turns them on. Questions and answers are not stored; only the consent record and usage timestamps are. Limits: 5 per user and 300 overall per 24 hours. Needs `ANTHROPIC_API_KEY`. Not yet verified against the real API or deployed service.
- `ai_consents` and `ai_usage` tables (additive schema change; rollback statements are in `backend/schema.sql`) and `docs/AI_COACH.md`.
- Tests: 32 PostgreSQL-backed API and summary tests and 7 frontend tests.

### Privacy
- The privacy policy no longer says learning data is never sent to an external AI service. It now describes exactly what the opt-in coach sends, to whom, and how consent is withdrawn. The in-app policy note and README were updated to match. **The policy text needs review and a new effective date before this ships.**

### Changed
- The frontend is now built with Vite (React 18, Tailwind CSS 4, lucide-react). The browser no longer downloads Babel, Tailwind, or React from a CDN, and JSX is no longer compiled at runtime. First-party JS is about 251 KB (77 KB gzip); CSS is about 28 KB (6.4 KB gzip).
- The service worker precaches the generated bundle and is regenerated on every build.
- The privacy policy now describes actual retention (login failures up to 60 minutes), deletion scope, hosting/processing, contact, and the under-14 policy.
- GitHub Actions runs frontend tests and the build, plus PostgreSQL-backed API tests.
- Vercel builds `frontend/dist` before deploying.

### Fixed
- Account deletion no longer conflicts with the immutable `save_ledger` trigger. The trigger continues to block updates and deletes in normal operation; only the confirmed account-deletion transaction may delete that user's ledger rows.
- Lighthouse SEO on the login screen is now 100 after adding `robots.txt` and a meta description.

### Security
- Account deletion now removes the user's `cr.save_ledger` rows explicitly inside the same transaction as the account row.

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
