'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateTime, formatMoney } from '@/lib/format';

const FILTERS = ['open', 'resolved', 'rejected'];

export default function AdminDisputes({ adminId, onChange }) {
  const [filter, setFilter] = useState('open');
  const [rows, setRows] = useState(undefined);
  const [info, setInfo] = useState({ people: {}, bookings: {}, commissions: {} });
  const [proof, setProof] = useState({});
  const [notes, setNotes] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('disputes')
      .select('*')
      .eq('status', filter)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) setMsg({ type: 'err', text: error.message });
    const list = data || [];

    const userIds = [...new Set(list.flatMap((d) => [d.raised_by, d.against_user]).filter(Boolean))];
    const bookingIds = [...new Set(list.map((d) => d.booking_id))];
    const cpIds = [...new Set(list.map((d) => d.commission_payment_id).filter(Boolean))];

    const [p, b, c] = await Promise.all([
      userIds.length ? supabase.from('profiles').select('id, full_name, phone, strikes, is_blocked').in('id', userIds) : Promise.resolve({ data: [] }),
      bookingIds.length ? supabase.from('bookings').select('id, from_city, to_city, pickup_time, driver_rate, commission, total_amount, agent_id, assigned_driver_id').in('id', bookingIds) : Promise.resolve({ data: [] }),
      cpIds.length ? supabase.from('commission_payments').select('*').in('id', cpIds) : Promise.resolve({ data: [] }),
    ]);
    setInfo({
      people: Object.fromEntries((p.data || []).map((x) => [x.id, x])),
      bookings: Object.fromEntries((b.data || []).map((x) => [x.id, x])),
      commissions: Object.fromEntries((c.data || []).map((x) => [x.id, x])),
    });
    setRows(list);
  }, [filter]);

  useEffect(() => {
    setRows(undefined);
    load();
  }, [load]);

  async function showProof(path) {
    const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 600);
    setProof((s) => ({ ...s, [path]: data?.signedUrl || '' }));
  }

  async function markPaid(cp) {
    if (!window.confirm('Mark this commission as PAID? Do this only after checking the evidence.')) return;
    const { error } = await supabase.from('commission_payments').update({ status: 'paid' }).eq('id', cp.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Commission marked as paid.' });
    await load();
  }

  async function addStrike(d, userId) {
    const reason = window.prompt('Reason for the strike:', 'Commission dispute decided against this user');
    if (!reason) return;
    const { error } = await supabase.from('strikes').insert({ user_id: userId, reason, dispute_id: d.id, created_by: adminId });
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Strike added. At the strike limit the account is blocked automatically.' });
    await load();
  }

  async function close(d, status) {
    const decision = (notes[d.id] || '').trim();
    if (!decision) return setMsg({ type: 'err', text: 'Write your decision note first.' });
    const { error } = await supabase
      .from('disputes')
      .update({ status, admin_decision: decision, resolved_by: adminId, resolved_at: new Date().toISOString() })
      .eq('id', d.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    await load();
    onChange?.();
  }

  const name = (id) => info.people[id]?.full_name || '-';

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600'}`}>{f}</button>
        ))}
      </div>
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      {rows === undefined ? (
        <p className="py-6 text-center text-slate-500">Loading...</p>
      ) : rows.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">Nothing here.</div>
      ) : (
        rows.map((d) => {
          const b = info.bookings[d.booking_id];
          const cp = d.commission_payment_id ? info.commissions[d.commission_payment_id] : null;
          const raised = info.people[d.raised_by];
          const against = info.people[d.against_user];
          return (
            <div key={d.id} className="card space-y-2 text-sm">
              <p className="text-xs text-slate-400">Raised {formatDateTime(d.created_at)}</p>
              <p className="font-semibold text-slate-800">{name(d.raised_by)} vs {name(d.against_user)}</p>
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">“{d.reason}”</p>

              {b && (
                <p className="text-slate-600">
                  Booking: {b.from_city} to {b.to_city}, {formatDateTime(b.pickup_time)}. Rate {formatMoney(b.driver_rate)} + commission {formatMoney(b.commission)}.
                </p>
              )}
              {cp && (
                <div className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                  <p>Commission {formatMoney(cp.amount)}: <b>{cp.status}</b></p>
                  <p>Driver claim: {cp.driver_confirmed_at ? `${cp.payment_method === 'cash' ? 'Cash' : 'UPI'} on ${formatDateTime(cp.driver_confirmed_at)}` : 'none'}{cp.utr_number ? ` · UTR ${cp.utr_number}` : ''}</p>
                  <p>Agent confirmation: {cp.agent_confirmed_at ? formatDateTime(cp.agent_confirmed_at) : 'not confirmed'}</p>
                  {cp.screenshot_url && (
                    proof[cp.screenshot_url] ? (
                      <a href={proof[cp.screenshot_url]} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">Open screenshot</a>
                    ) : (
                      <button onClick={() => showProof(cp.screenshot_url)} className="font-semibold text-brand underline">Show screenshot</button>
                    )
                  )}
                </div>
              )}

              <p className="text-xs text-slate-500">
                Contacts: {raised?.full_name} {raised?.phone ? `+${raised.phone}` : ''} (strikes {raised?.strikes ?? 0}) · {against?.full_name} {against?.phone ? `+${against.phone}` : ''} (strikes {against?.strikes ?? 0}{against?.is_blocked ? ', BLOCKED' : ''})
              </p>

              {d.status === 'open' ? (
                <>
                  <textarea rows={2} className="input" placeholder="Your decision note (required)" value={notes[d.id] || ''} onChange={(e) => setNotes((n) => ({ ...n, [d.id]: e.target.value }))} />
                  <div className="flex flex-wrap gap-2">
                    {cp && cp.status !== 'paid' && <button onClick={() => markPaid(cp)} className="btn-ghost">Mark commission paid</button>}
                    {d.against_user && <button onClick={() => addStrike(d, d.against_user)} className="btn-ghost text-red-600">Strike: {name(d.against_user)}</button>}
                    {d.raised_by && <button onClick={() => addStrike(d, d.raised_by)} className="btn-ghost text-red-600">Strike: {name(d.raised_by)}</button>}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => close(d, 'resolved')} className="btn-primary">Resolve</button>
                    <button onClick={() => close(d, 'rejected')} className="btn-ghost">Reject dispute</button>
                  </div>
                </>
              ) : (
                <p className="text-slate-600">Decision: {d.admin_decision}</p>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
