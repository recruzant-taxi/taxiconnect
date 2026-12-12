'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const SETTINGS = [
  { key: 'max_commission_percent', label: 'Max commission (% of total)', def: 20 },
  { key: 'referral_required', label: 'Successful referrals needed for a reward', def: 3 },
  { key: 'referral_reward_days', label: 'Free days per reward', def: 30 },
  { key: 'default_max_vehicles', label: 'Default max vehicles per user', def: 10 },
  { key: 'default_max_open_bookings', label: 'Default max open bookings per user', def: 100 },
];

const FIELDS = [
  { key: 'price_inr', label: 'Price (₹, incl. GST)', type: 'number' },
  { key: 'duration_months', label: 'Months per purchase', type: 'number' },
  { key: 'rides_per_month', label: 'Rides per month', type: 'number' },
];

// Subscription plans (price, months, rides) aur global settings edit karna
export default function AdminPlans() {
  const [plans, setPlans] = useState(undefined);
  const [edits, setEdits] = useState({});
  const [settings, setSettings] = useState({});
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from('subscription_plans').select('*').order('price_inr'),
      supabase.from('app_settings').select('key, value').in('key', SETTINGS.map((x) => x.key)),
    ]);
    setPlans(p.data || []);
    if (p.error) setMsg({ type: 'err', text: p.error.message });
    const m = {};
    SETTINGS.forEach((x) => { m[x.key] = String(x.def); });
    (s.data || []).forEach((r) => { m[r.key] = String(r.value).replace(/"/g, ''); });
    setSettings(m);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const val = (plan, key) => (edits[plan.id] && key in edits[plan.id] ? edits[plan.id][key] : plan[key] ?? '');
  const setVal = (plan, key, v) => setEdits((e) => ({ ...e, [plan.id]: { ...(e[plan.id] || {}), [key]: v } }));

  async function savePlan(plan) {
    setMsg(null);
    const ch = edits[plan.id] || {};
    const payload = {};
    FIELDS.forEach((f) => {
      if (f.key in plan && f.key in ch) payload[f.key] = ch[f.key] === '' ? null : Number(ch[f.key]);
    });
    if ('is_active' in ch) payload.is_active = ch.is_active;
    if (!Object.keys(payload).length) return setMsg({ type: 'ok', text: 'Nothing to save.' });
    if ('price_inr' in payload && !(payload.price_inr >= 0)) return setMsg({ type: 'err', text: 'Enter a valid price.' });
    const { error } = await supabase.from('subscription_plans').update(payload).eq('id', plan.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setEdits((e) => ({ ...e, [plan.id]: {} }));
    setMsg({ type: 'ok', text: `${plan.name || plan.code} updated.` });
    load();
  }

  async function saveSetting(key) {
    setMsg(null);
    const { error } = await supabase.rpc('admin_set_setting', { p_key: key, p_value: String(settings[key]).trim() });
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Setting saved.' });
  }

  if (plans === undefined) return <p className="py-6 text-center text-slate-500">Loading...</p>;

  return (
    <div className="space-y-4">
      {msg && <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      <h2 className="text-lg font-bold text-slate-800">Subscription plans</h2>
      {plans.length === 0 && <div className="card text-sm text-slate-500">No plans found.</div>}
      {plans.map((plan) => (
        <div key={plan.id} className="card space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-bold text-slate-800">{plan.name || plan.code} <span className="font-normal text-slate-400">({plan.code})</span></p>
            {'is_active' in plan && (
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={Boolean(val(plan, 'is_active'))} onChange={(e) => setVal(plan, 'is_active', e.target.checked)} />
                Active
              </label>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {FIELDS.filter((f) => f.key in plan).map((f) => (
              <div key={f.key}>
                <label className="label text-xs" htmlFor={`${plan.id}-${f.key}`}>{f.label}</label>
                <input id={`${plan.id}-${f.key}`} type="number" min="0" className="input" value={val(plan, f.key)} onChange={(e) => setVal(plan, f.key, e.target.value)} />
              </div>
            ))}
          </div>
          <button onClick={() => savePlan(plan)} className="btn-primary">Save plan</button>
        </div>
      ))}
      <p className="text-xs text-slate-500">
        A price change applies to the next payment. Months per purchase extends the paid period of new payments. Rides per month is the monthly ride limit stored on the plan.
      </p>

      <h2 className="pt-2 text-lg font-bold text-slate-800">Settings and limits</h2>
      <div className="card space-y-3 text-sm">
        {SETTINGS.map((x) => (
          <div key={x.key} className="flex items-end gap-2">
            <div className="flex-1">
              <label className="label text-xs" htmlFor={x.key}>{x.label}</label>
              <input id={x.key} type="number" min="0" className="input" value={settings[x.key] ?? ''} onChange={(e) => setSettings((s) => ({ ...s, [x.key]: e.target.value }))} />
            </div>
            <button onClick={() => saveSetting(x.key)} className="btn-dark">Save</button>
          </div>
        ))}
        <p className="text-xs text-slate-500">Per-user limits can be changed from Users, which override these defaults.</p>
      </div>
    </div>
  );
}
