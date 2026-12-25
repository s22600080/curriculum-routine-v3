# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Security
- Vercel now sends Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy, and Permissions-Policy. The account-deletion script moved to its own file so inline scripts can stay blocked.

### Added
- Shared encrypted vault (`/api/v1/vault`) that sibling apps use to link app and web. Content is encrypted on the device; new `vaults` and `vault_creations` tables (additive; rollback is `DROP TABLE vaults, vault_creations`). Creation is limited per address and per day.
- Recovery codes: sign-up shows a one-time code that resets a forgotten password without email. Using it signs out every device and issues a new code. Existing accounts can create one in the security dialog. New `recovery_codes` table stores only a hash (additive; rollback is `DROP TABLE recovery_codes`). Attempts share the login failure limit.
- Terms of service (`/terms.html`), linked from sign-up and the footer.

### Fixed
- Offline, the home page could show the privacy page: the service worker stored every visited page as `/`.
- iPhone no longer zooms in when an input is focused (from #26).

### Fixed
- Saving returned 500 (`user_documents_pkey`) when a leaked `search_path` had created a second `user_documents` inside schema `cr`: reads used one table and writes the other. Every request now pins `search_path`, app tables are read and written as `public.*`, and rows from the stray tables are moved to `public` once on startup. The stray tables are kept as `cr.*_shadow_backup`; rollback is renaming them back.
- The screen now shows failed saves, really retries them every 15 seconds, and no longer discards work that was never saved when the page is reloaded.

### Added
- Push reminders: a device can opt in from the new notifications dialog and gets a Web Push message 10 minutes before a planned study slot starts. Each slot (at a given start time) is announced once. Needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`, and a scheduler (`.github/workflows/push-reminders.yml` or Vercel Cron). Not yet verified on real devices or the deployed service.
- `push_subscriptions` and `push_sent` tables (additive schema change; rollback statements are in `backend/schema.sql`).
- `scripts/generate_vapid_keys.py` and `docs/PUSH_NOTIFICATIONS.md`.
- Tests: 37 PostgreSQL-backed push tests (including the real VAPID signing and payload encryption path) and 12 frontend tests (settings dialog and service-worker handlers).

### Security
- Subscription endpoints are restricted to HTTPS URLs on known push services so the server cannot be pointed at internal addresses.

### Added
- `scripts/backup_restore_drill.sh` and `docs/BACKUP_RESTORE.md`: dump the database, restore it into an empty scratch database, and compare row counts and the ledger triggers. Verified locally only; not yet run against production.
- `docs/MOBILE_TEST_CHECKLIST.md`: real-device checklist for sign-in, offline revisit, multi-device conflict, and layout. Not yet run.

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
