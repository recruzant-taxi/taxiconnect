'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => reject(new Error('Could not load the payment window. Check your internet.'));
    document.body.appendChild(s);
  });
}

function daysLeft(date) {
  return Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 86400000));
}

export default function SubscriptionPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [data, setData] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const month = new Date().toISOString().slice(0, 7); // approx; DB IST month se match nahi bhi ho sakta
    const [sub, plans, usage, pays] = await Promise.all([
      supabase.from('subscriptions').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('subscription_plans').select('*').eq('is_active', true),
      supabase.from('ride_usage').select('month, rides_used').eq('user_id', session.user.id).order('month', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('payments').select('id, amount, status, created_at, paid_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(10),
    ]);
    setData({
      sub: sub.data,
      plans: plans.data || [],
      usage: usage.data,
      payments: pays.data || [],
      month,
    });
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && (profile === undefined || data === undefined))) {
    return <p className="py-10 text-center text-slate-500">{tx("Loading...")}</p>;
  }
  if (!session) return null;

  const monthly = data.plans.find((p) => p.code === 'monthly');
  const trial = data.plans.find((p) => p.code === 'trial');
  const { sub } = data;
  const now = new Date();
  const onTrial = sub && sub.status === 'trial' && new Date(sub.trial_end) > now;
  const onPaid = sub && sub.status === 'active' && new Date(sub.current_period_end) > now;
  const kycOk = profile && profile.kyc_status === 'approved';

  // Is mahine ki rides: ride_usage ka latest row tabhi gino jab wo isi mahine ka ho
  const thisMonthPrefix = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 7);
  const ridesUsed = data.usage && String(data.usage.month).startsWith(thisMonthPrefix) ? data.usage.rides_used : 0;

  async function pay() {
    setMsg(null);
    setBusy(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      const res = await fetch('/api/subscription/create-order', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const order = await res.json();
      if (!res.ok) throw new Error(order.error || tx("Could not start the payment."));

      await loadRazorpayScript();
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: 'TaxiConnect India',
        description: tx("{0} - 1 month", [order.planName]),
        order_id: order.orderId,
        prefill: { name: order.name, email: order.email },
        theme: { color: '#0B3A8F' },
        handler: async (resp) => {
          try {
            const verify = await fetch('/api/subscription/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
              body: JSON.stringify(resp),
            });
            const out = await verify.json();
            if (!verify.ok) throw new Error(out.error || tx("Verification failed."));
            setMsg({ type: 'ok', text: tx("Payment successful. Your plan is active.") });
            await load();
          } catch (e) {
            setMsg({ type: 'err', text: tx("{0} If money was deducted, it will be activated automatically within a few minutes, or contact support.", [e.message]) });
          }
          setBusy(false);
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      rzp.on('payment.failed', (r) => {
        setMsg({ type: 'err', text: r?.error?.description || tx("Payment failed. Please try again.") });
        setBusy(false);
      });
      rzp.open();
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold text-brand">{tx("Plan and payment")}</h1>

      <div className="card space-y-2 text-sm">
        {onPaid ? (
          <>
            <p className="text-lg font-bold text-green-700">{tx("Monthly plan active")}</p>
            <p className="text-slate-600">{tx("Valid until")}{" "}{formatDateTime(sub.current_period_end)} ({daysLeft(sub.current_period_end)} {" "}{tx("days left). Unlimited rides.")}</p>
          </>
        ) : onTrial ? (
          <>
            <p className="text-lg font-bold text-brand">{tx("Free trial")}</p>
            <p className="text-slate-600">
              {daysLeft(sub.trial_end)} {" "}{tx("days left. Rides this month:")}{" "}<b>{ridesUsed}</b> {" "}{tx("of")}{" "}{trial?.rides_per_month ?? 5}.
            </p>
          </>
        ) : kycOk ? (
          <>
            <p className="text-lg font-bold text-red-700">{tx("Plan expired")}</p>
            <p className="text-slate-600">{tx("Subscribe to continue taking bookings, chatting and posting.")}</p>
          </>
        ) : (
          <p className="text-slate-600">{tx("Your free trial starts as soon as your KYC is approved.")}</p>
        )}
      </div>

      {monthly && (
        <div className="card space-y-3">
          <div className="flex items-end justify-between">
            <div>
              <p className="font-semibold text-slate-800">{monthly.name}</p>
              <p className="text-sm text-slate-500">{tx("Unlimited rides, bookings, chat and khali gaadi posts")}</p>
            </div>
            <p className="text-2xl font-bold text-brand">{formatMoney(monthly.price_inr)}<span className="text-sm font-normal text-slate-500">{tx("/month")}</span></p>
          </div>
          <button onClick={pay} disabled={busy || !kycOk} className="btn-primary w-full">
            {busy ? tx("Please wait...") : onPaid || onTrial ? tx("Pay for next month") : tx("Subscribe now")}
          </button>
          {!kycOk && <p className="text-xs text-amber-700">{tx("Complete KYC first. Payment opens after verification.")}</p>}
          <p className="text-xs text-slate-500">
            {tx("Pay by UPI, card or net banking. Paying early never wastes your free days: they are kept and your paid month starts after them.")}</p>
        </div>
      )}

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{tx(msg.text)}</p>
      )}

      {data.payments.length > 0 && (
        <div className="card">
          <h2 className="font-semibold text-slate-800">{tx("Payment history")}</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {data.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span className="text-slate-600">{formatDateTime(p.paid_at || p.created_at)}</span>
                <span className="font-medium">{formatMoney(p.amount)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                  {p.status === 'paid' ? tx("Paid") : p.status === 'created' ? tx("Not completed") : p.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
