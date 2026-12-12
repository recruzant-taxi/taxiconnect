'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format';

const FIELD_LABEL = { full_name: 'Name', phone: 'Mobile number' };
const show = (field, v) => (field === 'phone' && v ? `+${String(v).slice(0, 2)} ${String(v).slice(2)}` : v || '-');

// Users ke naam / number badalne ki requests: approve ya reject
export default function AdminChanges({ onChange }) {
  const [rows, setRows] = useState(undefined);
  const [names, setNames] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profile_change_requests').select('*').eq('status', 'pending').order('created_at');
    if (error) setMsg({ type: 'err', text: error.message });
    const list = data || [];
    setRows(list);
    const ids = [...new Set(list.map((r) => r.user_id))];
    if (ids.length) {
      const { data: p } = await supabase.from('profiles').select('id, full_name, role').in('id', ids);
      setNames(Object.fromEntries((p || []).map((x) => [x.id, x])));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(r, approve) {
    const note = approve ? null : window.prompt('Reason for rejecting (optional)') ;
    if (!approve && note === null) return;
    const { error } = await supabase.rpc('admin_decide_change', { p_request: r.id, p_approve: approve, p_note: note || null });
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: approve ? 'Approved and applied.' : 'Rejected.' });
    await load();
    if (onChange) onChange();
  }

  if (rows === undefined) return <p className="py-6 text-center text-slate-500">Loading...</p>;
  return (
    <div className="space-y-3">
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
      {rows.length === 0 && <div className="card text-center text-sm text-slate-500">No pending change requests.</div>}
      {rows.map((r) => (
        <div key={r.id} className="card space-y-2 text-sm">
          <p className="font-bold text-slate-800">{names[r.user_id]?.full_name || 'User'} <span className="font-normal text-slate-500">· {names[r.user_id]?.role}</span></p>
          <p className="text-slate-600">{FIELD_LABEL[r.field]}: <span className="line-through">{show(r.field, r.old_value)}</span> → <b>{show(r.field, r.new_value)}</b></p>
          <p className="text-xs text-slate-400">{formatDateTime(r.created_at)}</p>
          <div className="flex gap-2">
            <button onClick={() => decide(r, true)} className="btn-primary">Approve</button>
            <button onClick={() => decide(r, false)} className="btn-ghost text-red-600">Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
