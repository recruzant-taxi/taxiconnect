import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { basicAuthHeader } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body, status = 200) => NextResponse.json(body, { status });

export async function POST(request) {
  try {
    const user = await userFromRequest(request);
    if (!user) return json({ error: 'Please log in again.' }, 401);
    if (!paymentsConfigured()) return json({ error: 'Online payment is not set up yet. Please contact support.' }, 503);

    const admin = adminClient();
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, full_name, is_blocked')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) return json({ error: 'Could not verify your account.' }, 500);
    if (!profile || profile.is_blocked) return json({ error: 'Your account cannot make payments.' }, 403);

    const { data: plan, error: planError } = await admin
      .from('subscription_plans')
      .select('id, price_inr, name')
      .eq('code', 'monthly')
      .maybeSingle();
    if (planError) return json({ error: 'Could not load the subscription plan.' }, 500);
    if (!plan || !Number.isFinite(Number(plan.price_inr)) || Number(plan.price_inr) <= 0) {
      return json({ error: 'Plan not found or price is invalid.' }, 500);
    }

    const amountPaise = Math.round(Number(plan.price_inr) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) return json({ error: 'Invalid plan price.' }, 500);

    const keyId = process.env.RAZORPAY_KEY_ID;
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: basicAuthHeader(keyId, process.env.RAZORPAY_KEY_SECRET),
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: `sub_${user.id.slice(0, 8)}_${Date.now()}`,
        notes: { user_id: user.id, plan: 'monthly' },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    const order = await res.json().catch(() => null);
    if (!res.ok || !order?.id || Number(order.amount) !== amountPaise || order.currency !== 'INR') {
      return json({ error: order?.error?.description || 'Could not start the payment.' }, 502);
    }

    const { error: insErr } = await admin.from('payments').insert({
      user_id: user.id,
      amount: plan.price_inr,
      status: 'created',
      razorpay_order_id: order.id,
    });
    if (insErr) return json({ error: 'Order created but its payment record could not be saved. Contact support before retrying.' }, 500);

    return json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      name: profile.full_name || '',
      email: user.email || '',
      planName: plan.name,
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return json({ error: timedOut ? 'Razorpay request timed out. Please retry.' : 'Could not create payment order.' }, 502);
  }
}
