'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

const STATUS = {
  pending: { text: 'Pending', cls: 'bg-amber-100 text-amber-800' },
  paid: { text: 'Paid', cls: 'bg-green-100 text-green-800' },
  disputed: { text: 'Dispute', cls: 'bg-red-100 text-red-800' },
};

export default function CommissionsPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const [rows, setRows] = useState(undefined);
  const [bookings, setBookings] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    (async () => {
      const { data, error: err } = await supabase
        .from('commission_payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (err) setError(err.message);
      const list = data || [];
      const ids = list.map((x) => x.booking_id);
      if (ids.length) {
        const { data: b } = await supabase.from('bookings').select('id, booking_no, from_city, to_city, pickup_time').in('id', ids);
        setBookings(Object.fromEntries((b || []).map((x) => [x.id, x])));
      }
      setRows(list);
    })();
  }, [session]);

  if (session === undefined || (session && rows === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  const me = session.user.id;
  const toPay = rows.filter((r) => r.payer_id === me);
  const toReceive = rows.filter((r) => r.receiver_id === me);

  const Card = ({ r, mode }) => {
  const tx = useT();
    const b = bookings[r.booking_id];
    const st = STATUS[r.status];
    return (
      <Link href={`/bookings/${r.booking_id}`} className="card flex items-center justify-between gap-3 hover:border-brand">
        <div>
          <p className="font-semibold text-slate-800">{b ? `${b.from_city} → ${b.to_city}` : tx("Booking")}</p>
          <p className="text-xs text-slate-500">{b?.booking_no ? tx("TC{0} · ", [b.booking_no]) : ''}{b ? formatDateTime(b.pickup_time) : ''}</p>
          <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{tx(st.text)}</span>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-brand">{formatMoney(r.amount)}</p>
          <p className="text-xs text-slate-500">{mode === 'pay' ? tx("You pay") : tx("You receive")}</p>
        </div>
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-brand">{tx("Commissions")}</h1>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">{tx("To receive (")}{toReceive.length})</h2>
        {toReceive.length === 0 ? <div className="card text-center text-sm text-slate-500">{tx("Nothing here.")}</div> : toReceive.map((r) => <Card key={r.id} r={r} mode="get" />)}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-800">{tx("To pay (")}{toPay.length})</h2>
        {toPay.length === 0 ? <div className="card text-center text-sm text-slate-500">{tx("Nothing here.")}</div> : toPay.map((r) => <Card key={r.id} r={r} mode="pay" />)}
      </section>
    </div>
  );
}
