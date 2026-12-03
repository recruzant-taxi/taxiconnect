'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { FEATURE_LABELS } from '@/lib/labels';

const FILTERS = ['pending', 'approved', 'blocked'];

export default function AdminVehicles({ onChange }) {
  const [filter, setFilter] = useState('pending');
  const [rows, setRows] = useState(undefined);
  const [owners, setOwners] = useState({});
  const [types, setTypes] = useState({});
  const [rc, setRc] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [v, t] = await Promise.all([
      supabase.from('vehicles').select('*').eq('status', filter).order('created_at', { ascending: false }).limit(100),
      supabase.from('vehicle_types').select('id, name'),
    ]);
    if (v.error) setMsg({ type: 'err', text: v.error.message });
    const list = v.data || [];
    setTypes(Object.fromEntries((t.data || []).map((x) => [x.id, x.name])));
    const ids = [...new Set(list.map((x) => x.owner_id))];
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('id, full_name, phone, kyc_status').in('id', ids);
      setOwners(Object.fromEntries((data || []).map((x) => [x.id, x])));
    }
    setRows(list);
  }, [filter]);

  useEffect(() => {
    setRows(undefined);
    load();
  }, [load]);

  async function showRc(v) {
    if (!v.rc_photo_url) return setRc((r) => ({ ...r, [v.id]: '' }));
    const { data } = await supabase.storage.from('rc-photos').createSignedUrl(v.rc_photo_url, 600);
    setRc((r) => ({ ...r, [v.id]: data?.signedUrl || '' }));
  }

  async function setStatus(v, status) {
    setMsg(null);
    const { error } = await supabase.from('vehicles').update({ status }).eq('id', v.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: `${v.reg_number}: ${status}` });
    await load();
    onChange?.();
  }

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
        rows.map((v) => {
          const o = owners[v.owner_id];
          return (
            <div key={v.id} className="card space-y-2 text-sm">
              <p className="text-lg font-bold text-slate-800">{v.reg_number}</p>
              <p className="text-slate-600">{types[v.vehicle_type_id]}{v.model_name ? ` · ${v.model_name}` : ''}</p>
              {v.features?.length > 0 && <p className="text-xs text-slate-500">{v.features.map((k) => FEATURE_LABELS[k] || k).join(', ')}</p>}
              <p className="text-slate-500">
                Owner: {o?.full_name || '-'} {o?.phone ? `(+${o.phone})` : ''}{' '}
                <span className={o?.kyc_status === 'approved' ? 'text-green-700' : 'text-amber-700'}>KYC {o?.kyc_status}</span>
              </p>
              {rc[v.id] !== undefined ? (
                rc[v.id] ? <a href={rc[v.id]} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">Open RC</a> : <p className="text-slate-400">No RC file.</p>
              ) : (
                <button onClick={() => showRc(v)} className="btn-ghost">Show RC</button>
              )}
              <p className="text-xs text-slate-500">Check: RC number and owner name, and that the vehicle type chosen matches the RC.</p>
              <div className="flex flex-wrap gap-2">
                {v.status !== 'approved' && <button onClick={() => setStatus(v, 'approved')} className="btn-primary">Approve</button>}
                {v.status !== 'blocked' && <button onClick={() => setStatus(v, 'blocked')} className="btn-ghost text-red-600">Block</button>}
                {v.status !== 'pending' && <button onClick={() => setStatus(v, 'pending')} className="btn-ghost">Back to pending</button>}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
