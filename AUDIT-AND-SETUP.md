# TaxiConnect code audit and handoff

Audit basis: the uploaded `taxiconnect-main (1).zip` archive. This is a static source review and hardening pass, not a live production or database certification.

## Code changes included in this revision

1. **Shared authentication state**
   - `lib/hooks.js` now maintains one Supabase auth-state subscription for the browser app and notifies mounted hook consumers.
   - Profile loading now catches request failures and resets cached UI state when the signed-in user changes.

2. **Booking action recovery**
   - Booking actions now catch thrown/rejected requests and always clear the busy state in `finally`.
   - Trip completion and drop confirmation handle GPS/network errors without leaving the action button stuck.
   - Similar busy-state recovery was added to rating, commission confirmation/dispute, invoice actions, document upload, signature processing and public invoice PDF download.

3. **Razorpay checkout verification**
   - Checkout HMAC is verified using timing-safe comparison.
   - The payment must belong to the logged-in user and a stored order.
   - The server fetches the payment from Razorpay and verifies captured status, payment/order IDs, INR currency and exact amount against the stored payment record.
   - Database lookup/update/RPC failures no longer return a false success.

4. **Razorpay webhook**
   - The endpoint accepts signed `payment.captured` events only.
   - It validates payment ID, order ID, captured status, INR currency and exact amount against the stored payment record.
   - Duplicate already-paid deliveries are handled idempotently at the endpoint level. The database activation RPC must still be checked for transaction-level idempotency.

5. **OCR endpoint**
   - Validates content length, strict base64 format and decoded file size.
   - Adds an upstream request timeout.
   - A durable shared per-user rate limiter is not included and must be added before enabling public OCR traffic.

6. **Browser safety and resilience**
   - Adds basic security response headers and Next.js route/global error boundaries.
   - Removes unused duplicate root-level map/location files.
   - The infinite-list observer no longer reattaches on every `shown` state update.

7. **Languages**
   - The language registry now provides English, Hindi and Hinglish (Roman Hindi).
   - Hindi dictionary coverage reported by `node scripts/check-i18n.mjs`: 641 of 745 source keys; 104 keys still fall back to the source text. Hinglish uses the source Hinglish strings.

8. **Supabase SQL support**
   - `sql/00_read_only_security_audit.sql` reports table RLS, policies, grants, security-definer functions, views and Storage bucket restrictions. It is read-only.
   - `sql/round12_rpc_privileges.sql` narrows execution of the known app RPCs to authenticated users and removes direct client execution of trigger functions.

## Important limitations / remaining work

- The ZIP does not contain the complete initial Supabase schema/bootstrap SQL. It contains incremental migrations only. Therefore the full table structure, all RLS policies, view security, Storage policies, RPC authorization and grants cannot be certified from this ZIP.
- Run the read-only SQL audit against the actual TaxiConnect Supabase project and review its result sets before applying any security changes. Do not run this against a different project.
- The app currently uses a `limit(300)` booking-market query; `useInfinite()` reveals more of those already-fetched rows and is not true database cursor pagination. A production-scale pagination redesign remains.
- OCR has no durable shared rate limit. A per-process memory counter would not be sufficient for multi-instance hosting.
- No `package-lock.json` was included. Dependency installation could not complete in this environment, so a reproducible dependency install, full Next.js build, browser test and end-to-end test were not run.
- Node syntax checks passed for all non-JSX JavaScript files. TypeScript's parser check passed for all JavaScript/JSX source files. `node scripts/check-i18n.mjs` completed with the Hindi coverage result above.
- Payment activation still depends on the actual database function `activate_monthly_subscription`. Confirm its transaction safety, payment ownership check, amount/currency assumptions and idempotency against the real schema before production.
- The webhook should be configured in Razorpay for `payment.captured`, with the same webhook secret configured server-side.
- External map/OCR APIs, Supabase RLS, environment variables, payment sandbox, role-specific screens, mobile behavior and live button responsiveness require deployed integration tests.

## Why cards/buttons may appear to hang

The source contained several async handlers that could leave a busy state active if a promise rejected. Those paths now use error handling and `finally` cleanup. Remaining likely causes include slow Supabase queries, RLS denials, external API latency, browser/network stalls and unhandled failures in other flows. Reproduce a stuck action with browser DevTools Console and Network open, then correlate the request with Vercel and Supabase logs.

## Recommended Supabase migration procedure

1. Back up the TaxiConnect database.
2. Run `sql/00_read_only_security_audit.sql` and save all result sets.
3. Confirm the original initial schema has already been applied. It is not included in this ZIP.
4. Apply the existing incremental migrations in the order documented in `README.md`; do not run both duplicate route-km migrations (`round10_route_km.sql` and `round11_route_km.sql`).
5. Review the read-only audit output, then apply `sql/round12_rpc_privileges.sql`.
6. Re-run the audit and verify expected grants/policies.
7. Test signup/login, every role, booking create/accept/assign/edit/start/complete, chat, documents, invoices, commission, payment sandbox and webhook retries before public production use.

## Hosting environment variables

Public/browser values:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Server-only secrets:
- `SUPABASE_SERVICE_ROLE_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `OLA_MAPS_API_KEY` (optional)
- `ANTHROPIC_API_KEY` (optional OCR)
- `ANTHROPIC_MODEL` (optional model override)

Never prefix a service-role, Razorpay secret, webhook secret, Ola key or Anthropic key with `NEXT_PUBLIC_`. Never paste secrets into chat or commit them to Git.
