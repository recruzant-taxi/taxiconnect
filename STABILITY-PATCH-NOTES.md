# TaxiConnect stability patch — 7 Dec 2026

## Included
- Shared Supabase requests now abort after 30 seconds instead of leaving controls waiting indefinitely.
- Chat uses Supabase Realtime for message changes, a 45-second visible-tab recovery refresh, a 100-message query cap, and an in-flight load guard. This replaces the old 5-second repeated query loop.
- Chat sends now use `try/catch/finally`, so the send button is restored after network errors.
- Booking-detail mutations use a synchronous action lock to prevent rapid repeated clicks from creating duplicate requests.
- Mobile layout safeguards, focus-visible keyboard states, image overflow protection, and reduced-motion support.

## Validation
- 106 JavaScript/JSX files parsed without syntax errors.
- i18n check: 641/745 Hindi strings translated; 104 remain untranslated; 0 invalid placeholders; 0 extra keys.
- Full Next.js build not verified: npm dependency installation timed out in this environment. Run `npm install` and `npm run build` locally before merging/deploying.

## Payment timing and remaining provider dependency
- Existing Round 13 SQL schedules verified drop commission release after 24 hours, and an approved GPS exception also starts a 24-hour release window. Unverified GPS remains on hold pending approval. This meets the requested minimum 12-hour hold with a 24-hour safety window.
- Automatic Razorpay commission collection and agency bank payout are not enabled in this patch. Existing manual commission UI remains until Razorpay/RazorpayX account onboarding, webhook secrets, and payout API integration are available and tested. Do not interpret `release_after` as a bank transfer; it is the database eligibility timestamp.
- Existing subscription payment routes/webhook are kept unchanged.

## Apply safely
1. Create a separate branch from the current `main` commit.
2. Copy this ZIP's source files into the repository.
3. Run `npm install`, `npm run build`, and `npm run check:i18n`.
4. Test login, booking creation/request/assignment, chat, trip completion, GPS exception, and mobile UI in preview.
5. Do not deploy to production until build and preview checks pass.
