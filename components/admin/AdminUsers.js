'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ROLE_LABELS } from '@/lib/labels';

export default function AdminUsers() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);

  async function search(e) {
    e?.preventDefault();
    setMsg(null);
    const term = q.trim().replace(/[%,()]/g, '');
    let query = supabase
      .from('profiles')
      .select('id, role, full_name, phone, city, kyc_status, is_blocked, strikes, rating_avg, rating_count')
      .order('created_at', { ascending: false })
      .limit(40);
    if (term) query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,city.ilike.%${term}%`);
    const { data, error } = await query;
    if (error) setMsg({ type: 'err', text: error.message });
    setRows(data || []);
  }

  async function toggleBlock(u) {
    const next = !u.is_blocked;
    if (!window.confirm(`${next ? 'Block' : 'Unblock'} ${u.full_name || 'this user'}?`)) return;
    const { error } = await supabase.from('profiles').update({ is_blocked: next }).eq('id', u.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    await search();
  }

  return (
    <div className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <input className="input" placeholder="Search name, phone or city" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" className="btn-primary">Search</button>
      </form>
      {msg && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg.text}</p>}
      {rows && rows.length === 0 && <div className="card text-center text-sm text-slate-500">No users found.</div>}
      {(rows || []).map((u) => (
        <div key={u.id} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
          <div>
            <p className="font-bold text-slate-800">{u.full_name || '(no name)'} {u.is_blocked && <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">Blocked</span>}</p>
            <p className="text-slate-500">{ROLE_LABELS[u.role]} · KYC {u.kyc_status} · strikes {u.strikes}</p>
            <p className="text-slate-500">{u.phone ? `+${u.phone}` : 'No phone'} · {u.city || 'No city'} · ★ {Number(u.rating_avg).toFixed(1)} ({u.rating_count})</p>
          </div>
          {u.role !== 'admin' && (
            <button onClick={() => toggleBlock(u)} className={`btn-ghost ${u.is_blocked ? '' : 'text-red-600'}`}>
              {u.is_blocked ? 'Unblock' : 'Block'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
