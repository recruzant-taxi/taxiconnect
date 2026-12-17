# TaxiConnect Round 15 — Security and Performance Hardening

This patch is based on the read-only audit of the supplied TaxiConnect ZIP and the Supabase SQL results shared in the conversation.

## What changed in this ZIP

### Database migration

Run `sql/round15_security_performance_hardening.sql` in Supabase SQL Editor after the existing TaxiConnect migrations (including Round 14) and **before deploying this application code**.

The migration:

1. Updates `tc_is_admin()` so a blocked admin is not treated as an active admin.
2. Updates `protect_profile_columns()` so every authenticated non-admin is protected from changing role, KYC status, blocked status, strikes, ratings, payout-change count, ID, and account creation timestamp. It preserves intended self-service edits to name, city, company name, and KYC document paths; phone can still be set initially and then requires the existing approval workflow.
3. Removes unnecessary `anon` privileges from `profiles`; authenticated users retain SELECT/UPDATE subject to existing RLS and trigger rules. The application source contains no direct client-side profile INSERT/DELETE operation; profile creation is expected through the existing signup trigger.
4. Adds a shared database-backed per-user API rate limiter. It is used for document extraction, geocoding, place suggestions, route calculations, and subscription order/verification endpoints. If the migration has not been applied or the limiter cannot be reached, these endpoints fail closed with HTTP 503 rather than silently operating without limits.
5. Sets Storage bucket file-size and MIME-type restrictions to match the existing upload forms. Existing files are not changed or deleted.
6. Restricts `mock_release(..., p_force=true)` to an active admin, records an admin override in the existing audit log, and keeps normal user releases subject to completion, release time, and payment-hold rules. The scheduler-only `release_due_payments()` remains service-role only.

### Application code

- The PaymentPanel no longer sends `p_force: true`; the normal release button appears only after the release time and when there is no payment hold.
- Provider error details are no longer returned from Ola geocode, places, and route endpoints.
- Adds shared rate-limit checks to the expensive API endpoints listed above.
- Subscription order creation now has a timeout, validates the returned order amount/currency, and limits repeated requests.
- Subscription verification now checks the Razorpay payment directly and validates captured status, order ID, INR currency, and exact amount before activation.
- Razorpay webhook processing validates captured status and exact amount/currency, returns retryable server errors on database failures, and retries the existing idempotent plan-month application RPC even when payment activation was already completed.
- Message-thread polling changes from 6 seconds to 10 seconds; visibility-aware polling remains in place.
- Fixes literal `\n` text around the `OLA_MAPS_API_KEY` line in `.env.example`, so the example environment file is valid.

## Deployment order

1. Back up the Supabase project/database.
2. Review `sql/round15_security_performance_hardening.sql` and run it in Supabase SQL Editor.
3. Verify the SQL migration completed successfully. In particular, confirm the new `api_rate_limits` table and `tc_consume_api_rate_limit` function exist and that the `service_role` can execute the function.
4. Deploy the application code from this ZIP.
5. Smoke-test signup/login, profile edits, KYC upload and admin review, vehicle/RC upload, invoice attachments, QR upload, payment-proof upload, geocoding, places autocomplete, route distance, subscription checkout and webhook activation, booking cancellation, and mock payment release.

## Important limitations / items not changed

- This ZIP cannot change the live Supabase project by itself. The SQL migration must be applied separately.
- Booking commission payment remains a MOCK workflow. A database status of `refunded` or `released` is not evidence of a real Razorpay refund or payout. No real commission refund/payout integration was added.
- The `mock_release` admin override is an explicit test/admin override; it does not move real money.
- Storage bucket MIME and size limits are set to the existing client-side upload limits. MIME metadata alone is not malware scanning or file-content validation.
- The audit did not include live penetration testing, production browser/device testing, or verification of external Razorpay dashboard webhook configuration.
- Build verification could not be completed in this environment because dependency installation timed out and `next` was not available. JavaScript syntax checks passed for the modified server-side route/helper files; a full production build and regression test run remain required before production deployment.
