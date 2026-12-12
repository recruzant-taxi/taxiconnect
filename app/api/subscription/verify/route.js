import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { verifyCheckoutSignature } from '@/lib/razorpay';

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
  const orderId = String(body.razorpay_order_id || '');
  const paymentId = String(body.razorpay_payment_id || '');
  const signature = String(body.razorpay_signature || '');

  const valid = verifyCheckoutSignature({
    orderId,
    paymentId,
    signature,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
  });
  if (!valid) return NextResponse.json({ error: 'Payment could not be verified.' }, { status: 400 });

  const admin = adminClient();
  const { data: pay } = await admin
    .from('payments')
    .select('id, user_id, status')
    .eq('razorpay_order_id', orderId)
    .maybeSingle();
  if (!pay || pay.user_id !== user.id) {
    return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 });
  }

  if (pay.status !== 'paid') {
    await admin.from('payments').update({ razorpay_payment_id: paymentId }).eq('id', pay.id);
    const { error } = await admin.rpc('activate_monthly_subscription', { p_user: user.id, p_payment_id: pay.id });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    // Plan me "months per purchase" 1 se zyada ho to baaki mahine bhi jodta hai (ek payment par sirf ek baar)
    await admin.rpc('apply_plan_months_once', { p_user: user.id, p_payment: String(pay.id) });
  }
  return NextResponse.json({ ok: true });
}
