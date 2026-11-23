# Holbæk Marina – crane booking (Wasp app)

Read `../README.md` first: it explains the booking domain (queue-per-block, change deadline,
crane sizing, member/non-member pricing) and how to run the app.

## Rules for working in this codebase

- Code, identifiers and comments are in **English**. User-facing text will be **Danish first**
  (i18n to be added); don't hard-code UI strings in new code paths once i18n exists.
- Follow the conventions at the top of `schema.prisma`: money in øre (Int), dates as `@db.Date`
  local calendar dates, times of day as minutes since local midnight, cm/kg integers.
- Business rules are data (Settings, Season, Price, Crane, ScheduleTemplate…), never constants.
- Every server operation checks the role with `requireUser` / `requireStaff` / `requireAdmin`
  from `src/server/auth.ts`. Client-side checks are only UX.
- Staff actions that change bookings, memberships or roles write an `AuditLog` row.
- UX target: older, non-technical users on phone, iPad and desktop. Large text and tap targets,
  few steps, plain language.

## Framework docs

Built on Wasp 0.26 (TypeScript spec: `main.wasp.ts` + `src/**/*.wasp.ts`), started from Open SaaS.
When unsure about Wasp APIs, check the Wasp docs index: https://wasp.sh/llms.txt
Note: `REACT_APP_API_URL`, `WASP_WEB_CLIENT_URL` and `WASP_SERVER_URL` are managed by Wasp. Set
them with `wasp start --client-url/--server-url`, not in env files.
