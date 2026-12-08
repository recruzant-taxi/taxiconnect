'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { UUID_RE } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';
import { useT } from '@/lib/i18n/provider';

// NAKLI (mock) payment page: sirf testing ke liye. Asli gateway (Razorpay/Cashfree) baad me yahin judega.
export default function PayPage() {
  const tx = useT();
  const { id } = useParams();
  const router = useRouter();
  const session = useSession();

  const [pay, setPay] = useState(undefined);
  const [booking, setBooking] = useState(null);
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session || !UUID_RE.test(String(id))) return;
    const { data } = await supabase.from('booking_payments').select('*').eq('id', id).maybeSingle();
    setPay(data || null);
    if (!data) return;
    const [b, r] = await Promise.all([
      supabase.from('bookings').select('id, booking_no, status, trip_type, from_city, to_city, pickup_time, total_amount, agent_id').eq('id', data.booking_id).maybeSingle(),
      supabase.from('booking_requests').select('id').eq('booking_id', data.booking_id).eq('driver_id', session.user.id).maybeSingle(),
    ]);
    setBooking(b.data || null);
    setRequest(r.data || null);
  }, [session, id]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && pay === undefined)) return <CardSkeleton count={2} />;
  if (!session) return null;
  if (!pay) return <div className="card text-sm text-slate-700">{tx("Payment nahi mila.")}</div>;

  const me = session.user.id;
  const iAmPayer = pay.payer_id === me;
  const round = booking && booking.trip_type === 'round_trip';

  async function payNow() {
    setBusy(true);
    setMsg(null);
    // Asli gateway me yahan checkout khulega. Abhi seedha nakli payment safal.
    await new Promise((r) => setTimeout(r, 700));
    const { error } = await supabase.rpc('mock_pay', { p_payment: id });
    setBusy(false);
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    setDone(true);
    await load();
  }

  const STATUS = {
    requested: 'Payment baaki hai',
    paid_held: 'Payment ho gaya (safe hold me)',
    released: 'Agent ko release ho gaya',
    refunded: 'Wapas (refund) ho gaya',
    forfeited: 'Commission wapas nahi hua',
    cancelled: 'Cancel',
  };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <p className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
        {tx("TEST MODE: yeh nakli payment hai, koi asli paisa nahi katega.")}
      </p>

      <div className="card space-y-3">
        <h1 className="text-lg font-bold text-slate-800">{tx("Commission payment")}</h1>
        {booking && (
          <div className="text-sm text-slate-700">
            <p className="text-xs font-semibold text-slate-500">{tx("ID: TC")}{booking.booking_no} · {round ? tx("Round Trip") : tx("One Way")}</p>
            <p className="font-bold">{booking.from_city} {round ? '⇄' : '→'} {booking.to_city}</p>
            <p className="text-xs text-red-500">{formatDateTime(booking.pickup_time)}</p>
          </div>
        )}
        <div className="rounded-2xl bg-surface p-4 text-center">
          <p className="text-3xl font-bold text-brand">{formatMoney(pay.amount)}</p>
          <p className="text-xs text-slate-500">{tx(STATUS[pay.status] || pay.status)}</p>
        </div>

        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
          <li>{tx("Payment hone par booking aapko assign ho jati hai aur customer ki details chat me aa jati hain.")}</li>
          <li>{tx("Agar agent booking cancel kare, to payment aapko wapas mil jata hai.")}</li>
          <li>{tx("Agar aap cancel karte hain, to commission wapas nahi milta.")}</li>
        </ul>

        {msg && <p className={`rounded-xl px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

        {iAmPayer && pay.status === 'requested' && !done && (
          <>
            {!request ? (
              <div className="space-y-2">
                <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{tx("Pehle booking accept karein (gaadi chunkar), phir payment karein.")}</p>
                <Link href={`/bookings/${pay.booking_id}#accept`} className="btn-primary w-full">{tx("Accept karein")}</Link>
              </div>
            ) : (
              <div className="space-y-2">
                <button onClick={payNow} disabled={busy} className="btn-primary w-full">
                  {busy ? tx("Payment ho raha hai...") : tx("Pay {0} (test)", [formatMoney(pay.amount)])}
                </button>
                <button onClick={() => setMsg({ type: 'err', text: tx("Test: payment fail ho gaya. Dobara try karein.") })} disabled={busy} className="btn-ghost w-full text-xs">
                  {tx("Fail hone ka test karein")}
                </button>
              </div>
            )}
          </>
        )}

        {(done || pay.status === 'paid_held') && iAmPayer && (
          <div className="space-y-2 rounded-2xl bg-green-50 p-3">
            <p className="text-sm font-semibold text-green-800">{tx("Payment safal. Booking aapko assign ho gayi, customer ki details chat me bhej di gayi hain.")}</p>
            <Link href={`/messages/${pay.payee_id}?booking=${pay.booking_id}`} className="btn-primary w-full">{tx("Chat kholein")}</Link>
          </div>
        )}
        {!iAmPayer && <p className="text-sm text-slate-600">{tx("Driver ke payment karne ka intezaar hai.")}</p>}

        <Link href={`/bookings/${pay.booking_id}`} className="block text-center text-sm font-semibold text-brand underline">{tx("Booking dekhein")}</Link>
      </div>
    </div>
  );
}
