'use client';

import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { formatDateTime, formatMoney } from '@/lib/format';
import { BOOKING_STATUS } from '@/lib/labels';

// Booking dhundhna (TC ID ya shehar se) aur zarurat par admin cancel
export default function AdminBookings() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [pays, setPays] = useState({});
  const [msg, setMsg] = useState(null);

  async function search(e) {
    e?.preventDefault();
    setMsg(null);
    const term = q.trim().replace(/[%,()]/g, '');
    let query = supabase
      .from('bookings')
      .select('id, booking_no, status, from_city, to_city, pickup_time, commission, driver_rate, agreed_rate, rate_type, trip_type')
      .order('created_at', { ascending: false })
      .limit(30);
    const num = term.replace(/^tc/i, '');
    if (term) {
      query = /^\d+$/.test(num)
        ? query.eq('booking_no', Number(num))
        : query.or(`from_city.ilike.%${term}%,to_city.ilike.%${term}%`);
    }
    const { data, error } = await query;
    if (error) setMsg({ type: 'err', text: error.message });
    const list = data || [];
    setRows(list);
    if (list.length) {
      const { data: p } = await supabase.from('booking_payments').select('booking_id, status, amount').in('booking_id', list.map((b) => b.id));
      const m = {};
      (p || []).forEach((x) => { (m[x.booking_id] = m[x.booking_id] || []).push(x); });
      setPays(m);
    }
  }

  async function cancel(b) {
    if (!window.confirm(`Cancel TC${b.booking_no}? Any held payment will be refunded.`)) return;
    const note = window.prompt('Reason (optional)') || null;
    const { data, error } = await supabase.rpc('admin_cancel_booking', { p_booking: b.id, p_note: note });
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: data && data.refunded ? 'Booking cancelled and payment refunded.' : 'Booking cancelled.' });
    search();
  }

  return (
    <div className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <input className="input" placeholder="Booking ID (TC1000123) or city" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn-primary">Search</button>
      </form>
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
      {rows && rows.length === 0 && <div className="card text-center text-sm text-slate-500">No bookings found.</div>}
      {(rows || []).map((b) => {
        const st = BOOKING_STATUS[b.status] || BOOKING_STATUS.open;
        return (
          <div key={b.id} className="card space-y-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-800">TC{b.booking_no} · {b.from_city} → {b.to_city}</p>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.text}</span>
            </div>
            <p className="text-xs text-slate-500">
              {formatDateTime(b.pickup_time)} · {b.trip_type === 'round_trip' ? 'Round Trip' : 'One Way'} · commission {formatMoney(b.commission)}
              {b.rate_type === 'quotes' && b.agreed_rate === null ? ' · best quotes' : ''}
            </p>
            {(pays[b.id] || []).map((p, i) => (
              <p key={i} className="text-xs text-slate-600">Payment {formatMoney(p.amount)}: {p.status}</p>
            ))}
            <div className="flex gap-2 pt-1">
              <Link href={`/bookings/${b.id}`} className="btn-ghost">Open</Link>
              {['open', 'assigned', 'started'].includes(b.status) && (
                <button onClick={() => cancel(b)} className="btn-ghost text-red-600">Cancel booking</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
