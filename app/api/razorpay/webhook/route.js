import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/serverSupabase';
import { verifyWebhookSignature } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body, status = 200) => NextResponse.json(body, { status });

// Configure Razorpay for payment.captured. Never activate a plan from an unsigned event.
export async function POST(request) {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return json({ error: 'Webhook not configured.' }, 503);
    }

    const rawBody = await request.text();
    if (rawBody.length > 256_000) return json({ error: 'Payload too large.' }, 413);
    const signature = request.headers.get('x-razorpay-signature') || '';
    if (!verifyWebhookSignature({ rawBody, signature, webhookSecret: secret })) {
      return json({ error: 'Invalid signature.' }, 400);
    }

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return json({ error: 'Bad payload.' }, 400);
    }

    // payment.captured contains the authoritative captured payment entity.
    if (event?.event !== 'payment.captured') return json({ ok: true, ignored: true });
    const payment = event?.payload?.payment?.entity;
    const orderId = payment?.order_id;
    const paymentId = payment?.id;
    if (
      typeof orderId !== 'string' ||
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      typeof paymentId !== 'string' ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      payment?.status !== 'captured' ||
      payment?.currency !== 'INR' ||
      !Number.isSafeInteger(Number(payment?.amount)) ||
      Number(payment.amount) <= 0
    ) return json({ error: 'Invalid captured payment payload.' }, 400);

    const admin = adminClient();
    const { data: pay, error: lookupError } = await admin
      .from('payments')
      .select('id, user_id, status, amount, razorpay_order_id, razorpay_payment_id')
      .eq('razorpay_order_id', orderId)
      .maybeSingle();
    if (lookupError) return json({ error: 'Could not read payment record.' }, 500);
    if (!pay) return json({ ok: true, ignored: true });

    const expectedPaise = Math.round(Number(pay.amount) * 100);
    if (!Number.isFinite(expectedPaise) || expectedPaise <= 0 || Number(payment.amount) !== expectedPaise) {
      return json({ error: 'Captured amount does not match the stored order.' }, 400);
    }
    if (pay.status === 'paid') {
      if (pay.razorpay_payment_id && pay.razorpay_payment_id !== paymentId) {
        return json({ error: 'Order is already linked to another payment.' }, 409);
      }
      return json({ ok: true, alreadyPaid: true });
    }

    const { error: updateError } = await admin
      .from('payments')
      .update({ razorpay_payment_id: paymentId })
      .eq('id', pay.id)
      .eq('razorpay_order_id', orderId)
      .neq('status', 'paid');
    if (updateError) return json({ error: 'Could not save captured payment.' }, 500);

    const { error: activateError } = await admin.rpc('activate_monthly_subscription', {
      p_user: pay.user_id,
      p_payment_id: pay.id,
    });
    if (activateError) return json({ error: 'Subscription activation failed; retry delivery.' }, 500);

    return json({ ok: true });
  } catch {
    return json({ error: 'Webhook processing failed.' }, 500);
  }
}
