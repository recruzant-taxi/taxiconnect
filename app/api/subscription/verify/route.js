import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { basicAuthHeader, verifyCheckoutSignature } from '@/lib/razorpay';
import { consumeUserRateLimit, rateLimitResponse } from '@/lib/serverRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  const limit = await consumeUserRateLimit(user.id, 'subscription_verify', 10, 300);
  if (!limit.allowed) {
    const result = rateLimitResponse(limit);
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (!paymentsConfigured()) return NextResponse.json({ error: 'Payments are not set up.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Bad request.' }, { status: 400 });
  }
  const orderId = String(body.razorpay_order_id || '').slice(0, 100);
  const paymentId = String(body.razorpay_payment_id || '').slice(0, 100);
  const signature = String(body.razorpay_signature || '').slice(0, 256);
  if (!orderId || !paymentId || !signature) {
    return NextResponse.json({ error: 'Payment details are incomplete.' }, { status: 400 });
  }

  const valid = verifyCheckoutSignature({
    orderId,
    paymentId,
    signature,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  });
  if (!valid) return NextResponse.json({ error: 'Payment could not be verified.' }, { status: 400 });

  const admin = adminClient();
  const { data: pay, error: payError } = await admin
    .from('payments')
    .select('id, user_id, status, amount')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();
  if (payError) return NextResponse.json({ error: 'Could not verify the payment record.' }, { status: 500 });
  if (!pay || pay.user_id !== user.id) {
    return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 });
  }

  // Verify the payment directly with Razorpay as well as checking the checkout HMAC.
  let gatewayPayment;
  try {
    const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: basicAuthHeader(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET) },
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    gatewayPayment = await response.json().catch(() => null);
    if (!response.ok || !gatewayPayment) {
      return NextResponse.json({ error: 'The payment provider could not confirm this payment yet.' }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ error: 'The payment provider could not be reached. Please retry verification.' }, { status: 502 });
  }

  const expectedPaise = Math.round(Number(pay.amount) * 100);
  if (
    gatewayPayment.id !== paymentId ||
    gatewayPayment.order_id !== orderId ||
    gatewayPayment.status !== 'captured' ||
    gatewayPayment.captured !== true ||
    gatewayPayment.currency !== 'INR' ||
    !Number.isFinite(expectedPaise) ||
    gatewayPayment.amount !== expectedPaise
  ) {
    return NextResponse.json({ error: 'The payment is not captured or its amount does not match the order.' }, { status: 400 });
  }

  if (pay.status !== 'paid') {
    const { error: updateError } = await admin.from('payments').update({ razorpay_payment_id: paymentId }).eq('id', pay.id);
    if (updateError) return NextResponse.json({ error: 'Could not update the payment record.' }, { status: 500 });
    const { error } = await admin.rpc('activate_monthly_subscription', { p_user: user.id, p_payment_id: pay.id });
    if (error) return NextResponse.json({ error: 'Payment was verified, but subscription activation needs support.' }, { status: 500 });
  }
  // Idempotent RPC: also retry it when the payment was already marked paid but a prior attempt failed.
  const { error: monthsError } = await admin.rpc('apply_plan_months_once', { p_user: user.id, p_payment: String(pay.id) });
  if (monthsError) return NextResponse.json({ error: 'Subscription plan duration needs support review.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
