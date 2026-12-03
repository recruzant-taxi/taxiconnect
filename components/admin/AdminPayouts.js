'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';

const TYPE_LABEL = { upi: 'UPI', qr: 'QR code', bank: 'Bank account' };

function Details({ type, upi, bankName, ifsc, last4 }) {
  if (type === 'upi') return <b>{upi}</b>;
  if (type === 'bank') return <b>{bankName} · {ifsc} · ****{last4}</b>;
  return <b>QR code image</b>;
}

export default function AdminPayouts({ adminId, onChange }) {
  const [accounts, setAccounts] = useState(undefined);
  const [changes, setChanges] = useState([]);
  const [people, setPeople] = useState({});
  const [qr, setQr] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [a, c] = await Promise.all([
      supabase.from('payout_accounts').select('*').eq('verified', false).eq('is_active', true).order('created_at', { ascending: false }).limit(100),
      supabase.from('payout_account_changes').select('*').eq('status', 'pending').order('requested_at').limit(100),
    ]);
    const accs = a.data || [];
    const chs = c.data || [];
    const ids = [...new Set([...accs.map((x) => x.user_id), ...chs.map((x) => x.user_id)])];
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('id, full_name, phone, kyc_status').in('id', ids);
      setPeople(Object.fromEntries((data || []).map((x) => [x.id, x])));
    }
    setAccounts(accs);
    setChanges(chs);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function showQr(path) {
    const { data } = await supabase.storage.from('qr-codes').createSignedUrl(path, 600);
    setQr((q) => ({ ...q, [path]: data?.signedUrl || '' }));
  }

  async function verify(acc) {
    setMsg(null);
    const { error } = await supabase.from('payout_accounts').update({ verified: true }).eq('id', acc.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Account verified and locked.' });
    await load();
    onChange?.();
  }

  async function reject(acc) {
    if (!window.confirm('Reject this account? It will be removed and the user can add a new one.')) return;
    const { error } = await supabase.from('payout_accounts').delete().eq('id', acc.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    await load();
    onChange?.();
  }

  async function approveChange(ch) {
    setMsg(null);
    const { error } = await supabase.rpc('approve_payout_change', { p_change: ch.id });
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Change approved. New account is verified and locked for 30 days.' });
    await load();
    onChange?.();
  }

  async function rejectChange(ch) {
    const note = window.prompt('Reason for rejecting (optional):', '') ?? null;
    if (note === null) return;
    const { error } = await supabase
      .from('payout_account_changes')
      .update({ status: 'rejected', reviewed_by: adminId, reviewed_at: new Date().toISOString(), admin_note: note || null })
      .eq('id', ch.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    await load();
    onChange?.();
  }

  if (accounts === undefined) return <p className="py-6 text-center text-slate-500">Loading...</p>;

  return (
    <div className="space-y-5">
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      <section className="space-y-3">
        <h3 className="font-bold text-slate-800">Accounts waiting for verification ({accounts.length})</h3>
        {accounts.length === 0 && <div className="card text-center text-sm text-slate-500">Nothing here.</div>}
        {accounts.map((a) => {
          const p = people[a.user_id];
          return (
            <div key={a.id} className="card space-y-2 text-sm">
              <p className="font-semibold text-slate-800">{p?.full_name || '-'} <span className="font-normal text-slate-500">{p?.phone ? `+${p.phone}` : ''}</span></p>
              <p className="text-slate-600">{TYPE_LABEL[a.type]}: <Details type={a.type} upi={a.upi_id} bankName={a.bank_holder_name} ifsc={a.bank_ifsc} last4={a.bank_account_last4} /></p>
              {a.type === 'qr' && a.qr_image_url && (
                qr[a.qr_image_url] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr[a.qr_image_url]} alt="QR" className="max-h-52 rounded-lg border border-slate-200" />
                ) : (
                  <button onClick={() => showQr(a.qr_image_url)} className="btn-ghost">Show QR</button>
                )
              )}
              <p className="text-xs text-amber-700">Before verifying: the account holder name must match the user's KYC name ({p?.full_name || 'unknown'}). KYC: {p?.kyc_status}.</p>
              <div className="flex gap-2">
                <button onClick={() => verify(a)} className="btn-primary">Verify and lock</button>
                <button onClick={() => reject(a)} className="btn-ghost text-red-600">Reject</button>
              </div>
            </div>
          );
        })}
      </section>

      <section className="space-y-3">
        <h3 className="font-bold text-slate-800">Change requests ({changes.length})</h3>
        {changes.length === 0 && <div className="card text-center text-sm text-slate-500">Nothing here.</div>}
        {changes.map((c) => {
          const p = people[c.user_id];
          const ready = new Date(c.effective_after) <= new Date();
          return (
            <div key={c.id} className="card space-y-2 text-sm">
              <p className="font-semibold text-slate-800">{p?.full_name || '-'} <span className="font-normal text-slate-500">{p?.phone ? `+${p.phone}` : ''}</span></p>
              <p className="text-slate-600">New {TYPE_LABEL[c.new_type]}: <Details type={c.new_type} upi={c.new_upi_id} bankName={c.new_bank_holder_name} ifsc={c.new_bank_ifsc} last4={c.new_bank_account_last4} /></p>
              {c.new_qr_image_url && (
                qr[c.new_qr_image_url] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr[c.new_qr_image_url]} alt="QR" className="max-h-52 rounded-lg border border-slate-200" />
                ) : (
                  <button onClick={() => showQr(c.new_qr_image_url)} className="btn-ghost">Show QR</button>
                )
              )}
              <p className="text-slate-500">Reason: {c.reason}</p>
              <p className="text-xs text-slate-500">Requested {formatDateTime(c.requested_at)}. {ready ? 'Cooling period is over.' : `Can be approved after ${formatDateTime(c.effective_after)}.`}</p>
              <div className="flex gap-2">
                <button onClick={() => approveChange(c)} disabled={!ready} className="btn-primary">Approve</button>
                <button onClick={() => rejectChange(c)} className="btn-ghost text-red-600">Reject</button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
