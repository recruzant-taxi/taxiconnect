# TaxiConnect full update — audit and deployment notes

## Source inspected
- User-supplied `taxiconnect-main.zip` (176 archive entries; 128 files).
- Next.js 15.5.29, React 19.1.0, Supabase JS 2.x.
- No `package-lock.json`, no test script, and no project test files were present in this source archive.

## Changes made in this package
1. Added `/auth/callback` route. It handles Supabase PKCE `code`, `token_hash` verification links, and access/refresh-token hash redirects; it validates the local `next` path to avoid open redirects.
2. Signup now explicitly sets `emailRedirectTo` to the current TaxiConnect host at `/auth/callback?next=/profile`, instead of relying on an unknown Supabase Site URL.
3. Replaced the old signup roles (`driver`, `agent`, `owner`, `operator`) with the requested user-facing roles (`driver`, `operator`, `agency`). Admin is not offered as public signup.
4. Updated role labels, business-document logic, booking/vehicle role constants, and dashboard menus. Driver, Operator, and Agency receive the same marketplace menu.
5. Admin booking-market cards no longer show the Accept action.
6. Added `sql/round14_four_role_model.sql` to rename the legacy enum label `agent` to `agency` when possible, migrate old `agent` and `owner` profile records to `agency`, correct `is_client()`, and add server-side trigger guards preventing Admin marketplace inserts and booking acceptance/assignment.
7. Updated `.env.example` and README with the auth redirect and role migration steps.

## Checks performed
- `node scripts/check-i18n.mjs` passed.
- Hindi dictionary currently has 641/745 translations (104 keys fall back to English; no malformed or extra entries detected).
- Reviewed auth, shared session/profile hooks, role constants and dashboard, booking actions, Supabase server auth helper, OCR endpoint, Razorpay order verification and webhook code, and supplied SQL migration files.
- A dependency installation was attempted, but `npm install` did not finish within the available execution window. Therefore `npm run build`, runtime browser testing, and automated end-to-end tests are **not verified**.

## Important deployment steps (do not skip)
1. Take a fresh Supabase backup before running database changes.
2. The production database already has the earlier TaxiConnect migrations through Round 13 according to the operator's confirmation. Do not rerun those migrations. Run only `sql/round14_four_role_model.sql` after reviewing it against the live schema.
3. In Supabase → Authentication → URL Configuration:
   - Site URL: `https://taxiconnect-black.vercel.app`
   - Redirect allow-list: `https://taxiconnect-black.vercel.app/**`
   - Add the exact Vercel preview host pattern if preview deployments are used.
4. Deploy this package to a preview first. Confirm email signup redirects to `/auth/callback`, then `/profile`; test expired links and password login.
5. Test all four role accounts: Driver, Operator, Agency and Admin. For each regular role, test booking post/accept and free-vehicle post/accept. Confirm Admin cannot perform marketplace actions but can use admin management screens.
6. Only after preview and database checks pass should the changes be merged/deployed to production.

## Known limitations / items requiring live verification
- The supplied ZIP did not contain the original base schema migrations for every table/function, so the new role migration is written to fit the documented schema but must be reviewed against the actual Supabase database before execution.
- PostgreSQL enum labels cannot safely be removed in-place. The migration renames `agent` to `agency` and maps `owner` profiles to `agency`; the old `owner` enum label may remain unused in the enum definition.
- Trigger and RLS interactions, especially `assign_booking`, `booking_requests`, vehicle availability acceptance, and all storage policies, require a live Supabase test using real authenticated test accounts.
- Razorpay code was statically reviewed only. No real or sandbox transaction was run.
- OCR endpoint enforces authentication, type validation, payload size and timeout. Durable per-user rate limiting is not included in this package.
- App performance and hanging/button behaviour cannot be conclusively verified from static source alone; browser/device E2E testing is still required.
- The Supabase Site URL / allow-list values must be configured in the dashboard; code cannot change those remote settings.
- Never commit real `.env.local` values or server secrets. Keep `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secrets and third-party API keys server-only.
