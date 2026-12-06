# TaxiConnect code audit – 7 Dec 2026

## Changes made in this package

1. **Shared Supabase auth listener**
   - `useSession()` previously created an independent `getSession()` request and auth-state subscription for every mounted consumer.
   - Replaced it with one app-wide Supabase auth subscription and lightweight React subscribers. This reduces duplicate auth work and can improve navigation responsiveness.

2. **Razorpay checkout verification**
   - Validates the incoming order/payment/signature formats.
   - Verifies the checkout HMAC signature.
   - Fetches the payment directly from Razorpay and checks the order ID, payment ID, captured status, INR currency, and exact amount against the server-side payment record before activating a subscription.
   - Handles gateway/database failures without returning success.

3. **Razorpay webhook checks**
   - Checks the captured payment amount and currency against the stored payment record.
   - Checks database update errors before activating the subscription.

4. **Document OCR endpoint**
   - Adds an early request-size check and stricter base64 payload validation before forwarding document content to the AI provider.

5. **Supabase server configuration**
   - Fails clearly when required server-side Supabase configuration is absent instead of attempting to create an admin client with missing credentials.

6. **Language provider**
   - Moves locale mutation out of the React render phase and into an effect.

## Important issues that cannot be certified from this ZIP alone

- The archive does **not** contain the complete initial Supabase schema/bootstrap SQL. It contains incremental SQL files only. The database tables, constraints, triggers, storage policies, and complete Row Level Security (RLS) coverage therefore cannot be verified end-to-end.
- The available SQL migrations do not establish complete RLS coverage for the whole application. Do not expose this app publicly until every table and Storage bucket has been checked against least-privilege policies.
- No `package-lock.json` is included. Dependency resolution is therefore not reproducible. Generate and commit a lockfile using the intended Node/npm environment.
- Dependencies are not installed in this environment, so a full `next build`, browser test, or end-to-end test could not be run. The changed server/API JavaScript files passed Node syntax checks only.
- OCR endpoint has no durable per-user rate limit. Add a shared rate limiter (for example, database/Redis-backed) before enabling it for public traffic.
- The app's buttons/cards depend on Supabase, browser navigation, and external map/payment requests. A static ZIP audit cannot prove that every click works against the live database or deployed environment.

## Why cards/buttons may appear to hang

The repeated per-component Supabase auth listeners were a concrete source of avoidable work and have been consolidated. Other likely causes still need live diagnostics: slow or stalled Supabase queries, missing RLS permissions, unhandled rejected promises, long-running map/network calls, and loading states that are not cleared after errors. Check browser DevTools **Console** and **Network** while reproducing a stuck click, and inspect the corresponding Vercel function/Supabase logs.

## Required before production

1. Restore/provide the authoritative full Supabase schema and all migrations, then audit RLS on every table and Storage bucket.
2. Run `npm ci` after generating/committing `package-lock.json`, then `npm run build`.
3. Configure server-only secrets in the hosting provider; never put service-role or Razorpay secrets in `NEXT_PUBLIC_*`.
4. Test signup/login/logout, every role's permissions, booking create/accept/assign/edit/complete, chat, documents, invoice/PDF, subscription checkout, webhook retries, and mobile navigation.
5. Test slow/offline network behavior and confirm every loading state returns to an actionable state on success, failure, and timeout.

This is a targeted code-hardening update, not a claim that the entire production system has been certified.
