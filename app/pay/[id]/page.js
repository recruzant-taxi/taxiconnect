'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { UUID_RE } from '@/lib/labels';
import { formatDateTime, formatMoney } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';

// NAKLI (mock) payment page: sirf testing ke liye. Asli gateway (Razorpay/Cashfree) baad me yahin judega.
export default function PayPage() {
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
  if (!pay) return <div className="card text-sm text-slate-700">Payment not found.</div>;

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
    requested: "Payment pending",
    paid_held: "Paid (held safely)",
    released: "Released to the agent",
    refunded: "Refunded",
    forfeited: "Commission not refunded",
    cancelled: 'Cancel',
  };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <p className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
        TEST MODE: this is a fake payment, no real money will be charged.
      </p>

      <div className="card space-y-3">
        <h1 className="text-lg font-bold text-slate-800">Commission payment</h1>
        {booking && (
          <div className="text-sm text-slate-700">
            <p className="text-xs font-semibold text-slate-500">ID: TC{booking.booking_no} · {round ? "Round Trip" : "One Way"}</p>
            <p className="font-bold">{booking.from_city} {round ? '⇄' : '→'} {booking.to_city}</p>
            <p className="text-xs text-red-500">{formatDateTime(booking.pickup_time)}</p>
          </div>
        )}
        <div className="rounded-2xl bg-surface p-4 text-center">
          <p className="text-3xl font-bold text-brand">{formatMoney(pay.amount)}</p>
          <p className="text-xs text-slate-500">{STATUS[pay.status] || pay.status}</p>
        </div>

        <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
          <li>When the payment is made, the booking is assigned to you and the customer details appear in chat.</li>
          <li>If the agent cancels the booking, your payment is returned to you.</li>
          <li>If you cancel, the commission is not refunded.</li>
        </ul>

        {msg && <p className={`rounded-xl px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

        {iAmPayer && pay.status === 'requested' && !done && (
          <>
            {!request ? (
              <div className="space-y-2">
                <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">First accept the booking (by choosing a vehicle), then pay.</p>
                <Link href={`/bookings/${pay.booking_id}#accept`} className="btn-primary w-full">Accept</Link>
              </div>
            ) : (
              <div className="space-y-2">
                <button onClick={payNow} disabled={busy} className="btn-primary w-full">
                  {busy ? "Processing payment..." : `Pay ${formatMoney(pay.amount)} (test)`}
                </button>
                <button onClick={() => setMsg({ type: 'err', text: "Test: payment failed. Please try again." })} disabled={busy} className="btn-ghost w-full text-xs">
                  Test a failure
                </button>
              </div>
            )}
          </>
        )}

        {(done || pay.status === 'paid_held') && iAmPayer && (
          <div className="space-y-2 rounded-2xl bg-green-50 p-3">
            <p className="text-sm font-semibold text-green-800">Payment successful. The booking is assigned to you and the customer details were sent in chat.</p>
            <Link href={`/messages/${pay.payee_id}?booking=${pay.booking_id}`} className="btn-primary w-full">Open chat</Link>
          </div>
        )}
        {!iAmPayer && <p className="text-sm text-slate-600">Waiting for the driver to pay.</p>}

        <Link href={`/bookings/${pay.booking_id}`} className="block text-center text-sm font-semibold text-brand underline">View booking</Link>
      </div>
    </div>
  );
}
