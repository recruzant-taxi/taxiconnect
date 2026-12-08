import { NextResponse } from 'next/server';
import { adminClient, userFromRequest, paymentsConfigured } from '@/lib/serverSupabase';
import { basicAuthHeader } from '@/lib/razorpay';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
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

  const amountPaise = Math.round(Number(plan.price_inr) * 100);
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
  });
  const order = await res.json();
  if (!res.ok || !order?.id) {
    return NextResponse.json({ error: order?.error?.description || 'Could not start the payment.' }, { status: 502 });
  }

  const { error: insErr } = await admin.from('payments').insert({
    user_id: user.id,
    amount: plan.price_inr,
    status: 'created',
    razorpay_order_id: order.id,
  });
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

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
