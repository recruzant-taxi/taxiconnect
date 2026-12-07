import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { verifyCheckoutSignature, basicAuthHeader } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body, status = 200) => NextResponse.json(body, { status });

export async function POST(request) {
  try {
    const user = await userFromRequest(request);
    if (!user) return json({ error: 'Please log in again.' }, 401);
    if (!paymentsConfigured()) return json({ error: 'Payments are not set up.' }, 503);

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ error: 'Bad request.' }, 400);

    const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
    const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
    const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';
    if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/i.test(signature)) {
      return json({ error: 'Invalid payment details.' }, 400);
    }

    if (!verifyCheckoutSignature({
      orderId,
      paymentId,
      signature,
      keySecret: process.env.RAZORPAY_KEY_SECRET,
    })) return json({ error: 'Payment could not be verified.' }, 400);

    const admin = adminClient();
    const { data: pay, error: payError } = await admin
      .from('payments')
      .select('id, user_id, status, amount, razorpay_order_id, razorpay_payment_id')
      .eq('razorpay_order_id', orderId)
      .maybeSingle();
    if (payError) return json({ error: 'Could not verify the payment record.' }, 500);
    if (!pay || pay.user_id !== user.id) return json({ error: 'Payment record not found.' }, 404);

    // The checkout signature alone is not proof that the provider captured the money.
    const gatewayResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      method: 'GET',
      headers: { Authorization: basicAuthHeader(process.env.RAZORPAY_KEY_ID, process.env.RAZORPAY_KEY_SECRET) },
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    const gatewayPayment = await gatewayResponse.json().catch(() => null);
    if (!gatewayResponse.ok || !gatewayPayment) {
      return json({ error: 'Could not confirm payment status with Razorpay. Please retry.' }, 502);
    }

    const expectedPaise = Math.round(Number(pay.amount) * 100);
    if (
      gatewayPayment.id !== paymentId ||
      gatewayPayment.order_id !== orderId ||
      gatewayPayment.status !== 'captured' ||
      gatewayPayment.currency !== 'INR' ||
      !Number.isFinite(expectedPaise) ||
      expectedPaise <= 0 ||
      Number(gatewayPayment.amount) !== expectedPaise
    ) return json({ error: 'Payment amount or status does not match the order.' }, 400);

    if (pay.status === 'paid') {
      if (pay.razorpay_payment_id && pay.razorpay_payment_id !== paymentId) {
        return json({ error: 'This order is already linked to a different payment.' }, 409);
      }
      return json({ ok: true, alreadyPaid: true });
    }

    const { error: updateError } = await admin
      .from('payments')
      .update({ razorpay_payment_id: paymentId })
      .eq('id', pay.id)
      .eq('user_id', user.id)
      .neq('status', 'paid');
    if (updateError) return json({ error: 'Could not save payment confirmation.' }, 500);

    const { error: activateError } = await admin.rpc('activate_monthly_subscription', {
      p_user: user.id,
      p_payment_id: pay.id,
    });
    if (activateError) return json({ error: 'Payment was captured but subscription activation needs support review.' }, 500);

    return json({ ok: true });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return json({ error: timedOut ? 'Razorpay verification timed out. Please retry.' : 'Payment verification failed. Please try again.' }, 502);
  }
}
