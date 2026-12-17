import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { basicAuthHeader } from '@/lib/razorpay';
import { consumeUserRateLimit, rateLimitResponse } from '@/lib/serverRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  const limit = await consumeUserRateLimit(user.id, 'subscription_create', 5, 300);
  if (!limit.allowed) {
    const result = rateLimitResponse(limit);
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (!paymentsConfigured()) {
    return NextResponse.json({ error: 'Online payment is not set up yet. Please contact support.' }, { status: 503 });
  }

  const admin = adminClient();
  const { data: profile } = await admin
    .from('profiles')
    .select('id, full_name, is_blocked')
    .eq('id', user.id)
    .maybeSingle();
  if (!profile || profile.is_blocked) {
    return NextResponse.json({ error: 'Your account cannot make payments.' }, { status: 403 });
  }

  const { data: plan } = await admin
    .from('subscription_plans')
    .select('id, price_inr, name')
    .eq('code', 'monthly')
    .maybeSingle();
  if (!plan) return NextResponse.json({ error: 'Plan not found.' }, { status: 500 });

  const priceInr = Number(plan.price_inr);
  if (!Number.isFinite(priceInr) || priceInr <= 0) {
    return NextResponse.json({ error: 'The subscription price is not configured correctly.' }, { status: 500 });
  }
  const amountPaise = Math.round(priceInr * 100);
  const keyId = process.env.RAZORPAY_KEY_ID;

  let res;
  try {
    res = await fetch('https://api.razorpay.com/v1/orders', {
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
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ error: 'Could not connect to the payment provider. Please try again.' }, { status: 502 });
  }
  const order = await res.json().catch(() => null);
  if (!res.ok || !order?.id || order.amount !== amountPaise || order.currency !== 'INR') {
    return NextResponse.json({ error: 'Could not start the payment.' }, { status: 502 });
  }

  const { error: insErr } = await admin.from('payments').insert({
    user_id: user.id,
    amount: plan.price_inr,
    status: 'created',
    razorpay_order_id: order.id,
  });
  if (insErr) return NextResponse.json({ error: 'Could not save the payment order. Please contact support before retrying.' }, { status: 500 });

  return NextResponse.json({
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId,
    name: profile.full_name || '',
    email: user.email || '',
    planName: plan.name,
  });
}
