# TaxiConnect Round 13 — GPS drop review and commission hardening

## Included changes

- Adds `drop_approved_by`, `drop_approved_at`, and `drop_approval_note` to `bookings` for an auditable GPS exception approval.
- `complete_booking()` and `confirm_drop()` keep `payment_hold=true` when GPS is missing or farther than 30 km from the saved destination.
- Adds `approve_drop_exception(p_booking, p_note)`, callable by the booking agent or an active admin, after the driver has submitted drop confirmation.
- Blocks direct `set_booking_status(..., 'completed')`; trip completion must use `complete_booking()`.
- Fixes `commission_guard()` so only `pending` commissions can auto-transition to `paid`; disputed commissions require explicit admin resolution.
- Adds approval actions to the agent booking detail page and Admin Disputes screen.

## Supabase steps

1. Take a database backup/snapshot first.
2. In Supabase SQL Editor, run `sql/round13_booking_gps_and_commission_hardening.sql` once.
3. Confirm the query completes successfully. Do not rerun it if it reports success.

## App steps

1. Copy the updated project files from this ZIP into the existing `taxiconnect-stability-update` branch working folder, replacing files when prompted.
2. Commit and push to `taxiconnect-stability-update` only.
3. Do not merge to `main` or deploy production until the test checklist below passes.

## Test checklist

- Driver completes a trip with GPS <=30 km: hold clears and `release_after` is approximately 24 hours ahead.
- Driver completes a trip with GPS >30 km: hold remains; `release_after` stays NULL; agent and admin see approval action.
- Driver completes a trip with missing GPS: same hold/approval behavior.
- Agent completes a trip: hold remains until driver confirms.
- Driver confirms with valid GPS: hold clears and 24-hour release window starts.
- Driver confirms with invalid/missing GPS: hold remains until agent/admin approves with a reason.
- Non-agent/non-admin cannot call `approve_drop_exception` successfully.
- Direct `set_booking_status(..., 'completed')` fails; Start and Cancel still work.
- Two-sided confirmation on a `pending` commission can still mark it paid; a `disputed` commission never auto-marks paid.

## Important limitation

`release_after` is an application eligibility timestamp only. This change does not create escrow, hold money at a bank/payment gateway, or automatically transfer funds.
