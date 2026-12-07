# Security Policy

## Supported versions

Only the latest code on `main` receives security fixes.

## Reporting a vulnerability

Please do not open a public issue for security problems.
Use GitHub's private vulnerability reporting on this repository (Security → Report a vulnerability).

Include:
- what you found and where (file, endpoint, or screen)
- steps to reproduce
- the impact you expect

Do not include real passwords, tokens, or personal data in the report.

## Notes for contributors

- Never commit `.env` files or database credentials. `.env.example` contains placeholders only.
- Login throttling is per (username, IP) with a per-IP cap. Changes to it need a test.
- External scripts must be pinned by version and carry an SRI `integrity` attribute.
