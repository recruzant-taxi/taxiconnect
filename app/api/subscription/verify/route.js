import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { verifyCheckoutSignature, basicAuthHeader } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  if (!paymentsConfigured()) return NextResponse.json({ error: 'Payments are not set up.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Bad request.' }, { status: 400 });
  }
  const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
  const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
  const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Payment details are invalid.' }, { status: 400 });
  }

  const valid = verifyCheckoutSignature({
    orderId,
    paymentId,
    signature,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  });
  if (!valid) return NextResponse.json({ error: 'Payment could not be verified.' }, { status: 400 });

  const admin = adminClient();
  const { data: pay, error: paymentRecordError } = await admin
    .from('payments')
    .select('id, user_id, status, amount')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();
  if (paymentRecordError) return NextResponse.json({ error: 'Could not verify payment record.' }, { status: 500 });
  if (!pay || pay.user_id !== user.id) {
    return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 });
  }

  // Signature alone does not prove that the payment was captured for the expected amount.
  // Confirm the payment directly with Razorpay before granting a subscription.
  let gatewayPayment;
  try {
    const gatewayRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: {
        Authorization: basicAuthHeader(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    gatewayPayment = await gatewayRes.json().catch(() => null);
    if (!gatewayRes.ok) {
      return NextResponse.json({ error: 'Payment status could not be confirmed with Razorpay.' }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ error: 'Payment gateway is temporarily unavailable. Please retry.' }, { status: 502 });
  }

  const expectedPaise = Math.round(Number(pay.amount) * 100);
  if (
    gatewayPayment?.id !== paymentId ||
    gatewayPayment?.order_id !== orderId ||
    gatewayPayment?.status !== 'captured' ||
    gatewayPayment?.currency !== 'INR' ||
    !Number.isFinite(expectedPaise) ||
    Number(gatewayPayment?.amount) !== expectedPaise
  ) {
    return NextResponse.json({ error: 'Payment is not captured for the expected amount.' }, { status: 400 });
  }

  if (pay.status !== 'paid') {
    const { error: updateError } = await admin
      .from('payments')
      .update({ razorpay_payment_id: paymentId })
      .eq('id', pay.id)
      .eq('user_id', user.id);
    if (updateError) return NextResponse.json({ error: 'Could not update payment record.' }, { status: 500 });

    const { error } = await admin.rpc('activate_monthly_subscription', { p_user: user.id, p_payment_id: pay.id });
    if (error) return NextResponse.json({ error: 'Subscription activation failed. Please contact support.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
