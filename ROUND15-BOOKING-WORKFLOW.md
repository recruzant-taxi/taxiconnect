# TaxiConnect Round 15 — Booking assignment and commission workflow

## Included
- Driver booking request creates an in-app notification for the agency with booking number, route, and a booking-specific chat URL.
- Agency can open that booking chat, assign the requesting driver, and share commission details in the thread.
- Assignment creates a separate `booking_commission_orders` ledger row. Subscription billing remains in `public.payments`; legacy `commission_payments` history is retained but is no longer written by `assign_booking`.
- Driver can test a commission payment through the mock endpoint in local development only.
- Customer details remain protected by RLS until the booking is assigned to that driver AND the commission order is marked paid.
- If the agency cancels after payment, the ledger records `refund_due`. If the driver cancels after payment, it records `non_refundable`.
- When a driver-confirmed trip is completed, the commission remains on hold for at least 12 hours. A scheduled endpoint marks it `eligible` after the hold. This is eligibility tracking, not a bank payout.

## Apply database migration
1. Take a fresh Supabase backup first.
2. Confirm Round 6b through Round 14 have already been applied.
3. Run `sql/round15_booking_commission_mock_workflow.sql` in Supabase SQL Editor.
4. Review the SQL result and inspect the new table and policies before testing.

Do not re-run older migrations. Do not run this in production until reviewed and backed up.

## Local mock payment
In local `.env.local` only:
```
MOCK_PAYMENTS_ENABLED=true
```
Keep `MOCK_PAYMENTS_ENABLED=false` in every production environment. The API also refuses mock success when `NODE_ENV=production` or `VERCEL_ENV=production`. Mock payment is not a real charge and must never be used to unlock real customer data in a live service.

## 12-hour payout hold
Add a long random `CRON_SECRET` to the deployment environment. `vercel.json` schedules `/api/cron/booking-commission-release` every 15 minutes. The route only changes the ledger to `eligible`; it does not transfer money. A real Razorpay/RazorpayX payout/refund integration and webhook verification must be added after the merchant account is opened. Do not describe `eligible` as paid.

## Cancellation semantics
The migration records:
- Agency cancellation after successful driver payment: `refund_due` (refund still needs gateway integration).
- Driver cancellation after successful driver payment: `non_refundable`.
The mock workflow records these states only; it does not move real money.

## Important verification before production
- Test two separate accounts (agency and driver) with approved KYC and a valid approved vehicle.
- Verify the driver cannot read `booking_private` before payment.
- Verify payment success unlocks customer details only for the assigned driver.
- Verify duplicate mock requests do not duplicate payment (the order is unique per booking and already-paid requests are idempotent).
- Verify the agency cancellation and driver cancellation states.
- Verify no payout becomes eligible before a driver-confirmed completion plus 12 hours.
- Run `npm run build` and test mobile/desktop navigation, cards, chat, and booking actions.
