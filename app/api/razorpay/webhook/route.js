import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/serverSupabase';
import { verifyWebhookSignature } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Razorpay Dashboard > Webhooks me yeh URL daalna: https://<aapka-site>/api/razorpay/webhook
// Event: payment.captured (ya order.paid). Isse payment tab bhi chalu ho jata hai jab user ka browser beech me band ho jaye.
export async function POST(request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Webhook not configured.' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-razorpay-signature') || '';
  if (!verifyWebhookSignature({ rawBody, signature, webhookSecret: secret })) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Bad payload.' }, { status: 400 });
  }

  const entity = event?.payload?.payment?.entity;
  const orderId = entity?.order_id;
  const paymentId = entity?.id;
  const okEvent = event?.event === 'payment.captured' || event?.event === 'order.paid';
  if (!okEvent || !orderId || !paymentId || entity?.status !== 'captured' || entity?.captured !== true) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const admin = adminClient();
  const { data: pay, error: lookupError } = await admin
    .from('payments')
    .select('id, user_id, status, amount')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: 'Could not load the payment record.' }, { status: 500 });
  if (!pay) return NextResponse.json({ ok: true, ignored: true });
  const expectedPaise = Math.round(Number(pay.amount) * 100);
  if (entity.currency !== 'INR' || !Number.isFinite(expectedPaise) || entity.amount !== expectedPaise) {
    return NextResponse.json({ error: 'Payment amount or currency mismatch.' }, { status: 400 });
  }

  if (pay.status !== 'paid') {
    const { error: updateError } = await admin.from('payments').update({ razorpay_payment_id: paymentId }).eq('id', pay.id);
    if (updateError) return NextResponse.json({ error: 'Could not update the payment record.' }, { status: 500 });
    const { error } = await admin.rpc('activate_monthly_subscription', { p_user: pay.user_id, p_payment_id: pay.id });
    if (error) return NextResponse.json({ error: 'Subscription activation needs support review.' }, { status: 500 });
  }
  // Idempotent RPC: safe to retry even if payment activation succeeded earlier.
  const { error: monthsError } = await admin.rpc('apply_plan_months_once', { p_user: pay.user_id, p_payment: String(pay.id) });
  if (monthsError) return NextResponse.json({ error: 'Plan duration needs support review.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
