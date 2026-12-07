# TaxiConnect update review and test status

## Files included
- Latest full source from the supplied TaxiConnect main ZIP.
- The 11 changed files supplied in `taxiconnect-fixes-changed-files (1).zip` merged into the full source.
- Booking-specific agency notification and chat actions.
- Separate booking commission order ledger and local mock-payment API.
- Customer-detail RLS gate requiring both agency assignment and paid commission; cancellation also locks driver access.
- Cancellation state tracking: agency cancellation => refund_due; driver cancellation => non_refundable.
- Minimum 12-hour post-completion hold, with the existing Round 13 24-hour safety hold preserved when present, plus scheduled eligibility endpoint.
- Chat-list polling reduced from 8 seconds to 45 seconds with Realtime refresh and duplicate-load lock.
- Chat page session guard, request lock, visibility-aware refresh, and payment status refresh.

## Checks completed
- ZIP/source files assembled.
- `node --check` passed for both new API route files.
- `node scripts/check-i18n.mjs` completed: 679/784 Hindi entries translated; 105 untranslated entries remain; 0 placeholder errors; 0 stale/extra entries.
- ZIP integrity checked after packaging.

## Not yet verified
- Full Next.js production build was not run: `npm install` timed out in this environment.
- SQL migration was not executed against the user's Supabase project; it must be reviewed and applied after a fresh backup.
- Live end-to-end test with separate agency and driver accounts has not been performed.
- Razorpay/Cashfree are not connected. Mock payment is local development only.
- `refund_due` is a refund ledger state, not a bank refund. A real gateway refund API is still required.
- `eligible` means payout hold expired and the amount may be sent for payout; it does not mean money has been transferred. RazorpayX/marketplace payout integration is still required.
- Production must keep `MOCK_PAYMENTS_ENABLED=false`.

## Required before production
1. Back up Supabase.
2. Apply `sql/round15_booking_commission_mock_workflow.sql` after Round 14.
3. Test agency request notification, booking-specific chat, agency assignment, mock driver payment, customer-detail lock/unlock, agency cancel and driver cancel.
4. Verify the scheduled release endpoint is configured with `CRON_SECRET` and the hosting plan supports the configured cron frequency.
5. Complete Razorpay/RazorpayX payment, refund, and payout integration after opening the merchant account.
6. Run `npm install`, `npm run build`, and full mobile/desktop regression testing.
