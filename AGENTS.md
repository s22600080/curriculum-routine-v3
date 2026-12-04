# Curriculum Routine v3 — web service

This directory is the **web learning-routine service**, not the Expo career-roadmap app in `C:\ai\curriculum-app`.

- Stack: FastAPI (`backend/`, `api/`), PostgreSQL (`database/`, `backend/schema.sql`), web/PWA (`frontend/`), Vercel.
- Preserve existing accounts and learning records. Treat `cr.*` as the relational learning-data source of truth; `public.user_documents` is retained for revision tracking and legacy backup until a verified replacement exists.
- Do not change production schema, authentication requirements, or deployment without migration, rollback, and regression tests. Never commit credentials or downloaded Vercel environment files.
- Follow `docs/MIGRATION_PLAN.md` and the supplied integrated specification v2.0. Distinguish implemented behavior from proposed policies that still await approval.
- Before declaring an external integration complete, verify it against the deployed service. A Resend test-domain sender does not establish unrestricted delivery to users.
- Keep the Expo project's files and uncommitted work untouched.
