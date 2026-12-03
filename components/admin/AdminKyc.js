'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ROLE_LABELS, docTypesFor } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';

const FILTERS = ['pending', 'rejected', 'approved'];

export default function AdminKyc({ onChange }) {
  const [filter, setFilter] = useState('pending');
  const [rows, setRows] = useState(undefined);
  const [docs, setDocs] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, role, full_name, phone, city, company_name, kyc_status, kyc_doc_urls, created_at')
      .eq('kyc_status', filter)
      .neq('role', 'admin')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) setMsg({ type: 'err', text: error.message });
    setRows(data || []);
  }, [filter]);

  useEffect(() => {
    setRows(undefined);
    load();
  }, [load]);

  async function showDocs(p) {
    const out = [];
    for (const path of p.kyc_doc_urls || []) {
      const { data } = await supabase.storage.from('kyc-docs').createSignedUrl(path, 600);
      out.push({ label: path.split('/').pop().replace(/-\d+\.\w+$/, ''), url: data?.signedUrl });
    }
    setDocs((d) => ({ ...d, [p.id]: out }));
  }

  async function setStatus(p, status) {
    setMsg(null);
    const { error } = await supabase.from('profiles').update({ kyc_status: status }).eq('id', p.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: `${p.full_name || 'User'}: ${status}` });
    await load();
    onChange?.();
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600'}`}>
            {f}
          </button>
        ))}
      </div>
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
      {rows === undefined ? (
        <p className="py-6 text-center text-slate-500">Loading...</p>
      ) : rows.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">Nothing here.</div>
      ) : (
        rows.map((p) => {
          const required = docTypesFor(p.role).filter((d) => d.required);
          const uploaded = p.kyc_doc_urls || [];
          const missing = required.filter((d) => !uploaded.some((x) => x.includes(`/${d.key}-`)));
          return (
            <div key={p.id} className="card space-y-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-800">{p.full_name || '(no name)'}</p>
                  <p className="text-slate-500">{ROLE_LABELS[p.role]}{p.company_name ? ` · ${p.company_name}` : ''}</p>
                  <p className="text-slate-500">{p.phone ? `+${p.phone}` : 'No phone'} · {p.city || 'No city'}</p>
                  <p className="text-xs text-slate-400">Joined {formatDateTime(p.created_at)}</p>
                </div>
              </div>
              {missing.length > 0 && (
                <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">Missing: {missing.map((m) => m.label).join(', ')}</p>
              )}
              {docs[p.id] ? (
                <ul className="space-y-1">
                  {docs[p.id].map((d) => (
                    <li key={d.url}><a href={d.url} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">{d.label}</a></li>
                  ))}
                  {docs[p.id].length === 0 && <li className="text-slate-400">No documents uploaded.</li>}
                </ul>
              ) : (
                <button onClick={() => showDocs(p)} className="btn-ghost">Show documents ({uploaded.length})</button>
              )}
              <div className="flex flex-wrap gap-2">
                {p.kyc_status !== 'approved' && <button onClick={() => setStatus(p, 'approved')} className="btn-primary">Approve</button>}
                {p.kyc_status === 'pending' && <button onClick={() => setStatus(p, 'rejected')} className="btn-ghost text-red-600">Reject</button>}
                {p.kyc_status === 'rejected' && <button onClick={() => setStatus(p, 'pending')} className="btn-ghost">Reopen (pending)</button>}
                {p.kyc_status === 'approved' && <button onClick={() => setStatus(p, 'pending')} className="btn-ghost">Move back to pending</button>}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
