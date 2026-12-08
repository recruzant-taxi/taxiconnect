'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

const STATUS = {
  requested: { text: 'Payment link bheja gaya', cls: 'bg-amber-100 text-amber-800' },
  paid_held: { text: 'Payment ho gaya (safe hold me)', cls: 'bg-blue-100 text-blue-800' },
  released: { text: 'Agent ko release ho gaya', cls: 'bg-green-100 text-green-800' },
  refunded: { text: 'Wapas (refund) ho gaya', cls: 'bg-green-100 text-green-800' },
  forfeited: { text: 'Commission wapas nahi hua', cls: 'bg-red-100 text-red-800' },
  cancelled: { text: 'Cancel', cls: 'bg-slate-100 text-slate-600' },
};

// Booking par payment ki sthiti (nakli/mock). Koi payment na ho to fallback (purana commission panel) dikhta hai.
export default function PaymentPanel({ booking, me, fallback }) {
  const tx = useT();
  const [rows, setRows] = useState(undefined);
  const [names, setNames] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('booking_payments').select('*').eq('booking_id', booking.id).order('created_at', { ascending: false });
    const list = data || [];
    setRows(list);
    const ids = [...new Set(list.flatMap((r) => [r.payer_id, r.payee_id]))];
    if (ids.length) {
      const { data: p } = await supabase.from('public_profiles').select('id, full_name').in('id', ids);
      setNames(Object.fromEntries((p || []).map((x) => [x.id, x.full_name])));
    }
  }, [booking.id]);

  useEffect(() => {
    load();
  }, [load, booking.status]);

  if (rows === undefined) return null;
  const visible = rows.filter((r) => r.status !== 'cancelled' || booking.agent_id === me);
  if (visible.length === 0) return fallback || null;

  const held = rows.some((r) => r.status === 'paid_held');
  async function release() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('mock_release', { p_booking: booking.id, p_force: true });
    setBusy(false);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: tx("Test: payment agent ko release ho gaya.") });
    load();
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800">{tx("Commission payment")}</h2>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">TEST</span>
      </div>
      {visible.map((r) => {
        const st = STATUS[r.status] || STATUS.cancelled;
        const mineAsPayer = r.payer_id === me;
        return (
          <div key={r.id} className="space-y-1 rounded-2xl bg-surface p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800">{formatMoney(r.amount)}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{tx(st.text)}</span>
            </div>
            <p className="text-xs text-slate-500">
              {mineAsPayer ? tx("Aap dene wale hain") : `${names[r.payer_id] || tx("Driver")}`}
              {r.paid_at ? ` · ${formatDateTime(r.paid_at)}` : ''}
            </p>
            {r.note && <p className="text-xs text-slate-500">{r.note}</p>}
            {mineAsPayer && r.status === 'requested' && (
              <Link href={`/pay/${r.id}`} className="btn-primary mt-1 w-full">{tx("Payment karein")}</Link>
            )}
          </div>
        );
      })}

      <p className="text-xs text-slate-500">
        {tx("Agent cancel kare to payment driver ko wapas. Driver cancel kare to commission wapas nahi milta.")}
      </p>
      {msg && <p className={`rounded-xl px-3 py-2 text-xs ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
      {held && booking.status === 'completed' && (
        <button onClick={release} disabled={busy} className="btn-ghost w-full text-xs">
          {tx("Test: 24 ghante guzar gaye, payment release karein")}
        </button>
      )}
    </div>
  );
}
