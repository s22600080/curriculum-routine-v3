# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Security
- Login throttling is now keyed by (username, IP), plus a per-IP cap, so one person cannot lock another user's account by failing logins on purpose.
- External CDN scripts are pinned to fixed versions with SRI `integrity` attributes.

### Changed
- Stale duplicates removed: `index_1.html`, `backend_app.py`, and the v2.1 package zip.
- `login_attempts` gained an `ip` column and index (idempotent `ALTER TABLE ... IF NOT EXISTS`). The column is added automatically on first connection.
- Service worker cache name bumped so existing users receive the new frontend.

### Added
- GitHub Actions CI: import check and save/load round-trip check against PostgreSQL 16.
- Dependabot updates for pip and GitHub Actions.
- `SECURITY.md`, `.env.example`.
