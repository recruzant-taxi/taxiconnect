'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { ROLE_LABELS, KYC_LABELS } from '@/lib/labels';
import { formatDateTime } from '@/lib/format';

function UserPanel({ user, onSaved }) {
  const [form, setForm] = useState({
    full_name: user.full_name || '',
    phone: user.phone ? String(user.phone).replace(/^91/, '') : '',
    city: user.city || '',
    role: user.role,
    kyc_status: user.kyc_status,
    strikes: String(user.strikes ?? 0),
  });
  const [info, setInfo] = useState(null);
  const [days, setDays] = useState('');
  const [rides, setRides] = useState('');
  const [limits, setLimits] = useState({ max_vehicles: '', max_open_bookings: '' });
  const [msg, setMsg] = useState(null);

  const loadInfo = useCallback(async () => {
    const [s, u, l, r] = await Promise.all([
      supabase.from('subscriptions').select('status, trial_end, current_period_end').eq('user_id', user.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('ride_usage').select('rides_used, month').eq('user_id', user.id).order('month', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('user_limits').select('max_vehicles, max_open_bookings').eq('user_id', user.id).maybeSingle(),
      supabase.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', user.id).eq('status', 'successful'),
    ]);
    setInfo({ sub: s.data, usage: u.data, referrals: r.count || 0 });
    if (l.data) setLimits({ max_vehicles: l.data.max_vehicles ?? '', max_open_bookings: l.data.max_open_bookings ?? '' });
  }, [user.id]);

  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const done = (text) => {
    setMsg({ type: 'ok', text });
    loadInfo();
    if (onSaved) onSaved();
  };
  const fail = (error) => setMsg({ type: 'err', text: error.message });

  async function saveProfile() {
    setMsg(null);
    const data = {};
    if (form.full_name.trim() !== (user.full_name || '')) data.full_name = form.full_name.trim();
    if (form.city.trim() !== (user.city || '')) data.city = form.city.trim();
    const oldPhone = user.phone ? String(user.phone).replace(/^91/, '') : '';
    if (form.phone !== oldPhone) {
      if (form.phone && !/^[6-9]\d{9}$/.test(form.phone)) return setMsg({ type: 'err', text: 'Enter a valid 10-digit mobile number.' });
      data.phone = form.phone ? `91${form.phone}` : '';
    }
    if (form.role !== user.role) data.role = form.role;
    if (form.kyc_status !== user.kyc_status) data.kyc_status = form.kyc_status;
    if (Number(form.strikes) !== Number(user.strikes ?? 0)) data.strikes = Number(form.strikes) || 0;
    if (!Object.keys(data).length) return setMsg({ type: 'ok', text: 'Nothing changed.' });
    const { error } = await supabase.rpc('admin_update_profile', { p_user: user.id, p_data: data });
    if (error) return fail(error);
    done('Profile updated.');
  }

  async function extend() {
    setMsg(null);
    const n = Number(days);
    if (!n) return setMsg({ type: 'err', text: 'Enter the number of days (use a negative number to reduce).' });
    const { error } = await supabase.rpc('admin_extend_subscription', { p_user: user.id, p_days: n });
    if (error) return fail(error);
    setDays('');
    done(`Subscription changed by ${n} days.`);
  }

  async function setRidesUsed() {
    setMsg(null);
    if (rides === '' || Number(rides) < 0) return setMsg({ type: 'err', text: 'Enter the number of rides used this month.' });
    const { error } = await supabase.rpc('admin_set_rides_used', { p_user: user.id, p_rides: Number(rides) });
    if (error) return fail(error);
    setRides('');
    done('Rides used updated.');
  }

  async function saveLimits() {
    setMsg(null);
    const toNum = (v) => (v === '' || v === null ? null : Number(v));
    const { error } = await supabase.rpc('admin_set_limits', { p_user: user.id, p_max_vehicles: toNum(limits.max_vehicles), p_max_open_bookings: toNum(limits.max_open_bookings) });
    if (error) return fail(error);
    done('Limits saved. Empty means the default limit.');
  }

  const sub = info && info.sub;
  const subText = !info
    ? 'Loading...'
    : !sub
    ? 'No subscription yet'
    : sub.status === 'trial'
    ? `Free trial until ${formatDateTime(sub.trial_end)}`
    : `${sub.status}, until ${formatDateTime(sub.current_period_end)}`;

  return (
    <div className="mt-3 space-y-4 border-t border-slate-200 pt-3 text-sm">
      {msg && <p className={`rounded-lg px-3 py-2 ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

      <div className="space-y-2">
        <h3 className="font-semibold text-slate-700">Edit profile</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="input" aria-label="Name" placeholder="Name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} />
          <input className="input" aria-label="City" placeholder="City" value={form.city} onChange={(e) => set('city', e.target.value)} />
          <input className="input" aria-label="Mobile" placeholder="10-digit mobile" inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => set('phone', e.target.value.replace(/\D/g, ''))} />
          <input className="input" aria-label="Strikes" type="number" min="0" placeholder="Strikes" value={form.strikes} onChange={(e) => set('strikes', e.target.value)} />
          <select className="input" aria-label="Role" value={form.role} onChange={(e) => set('role', e.target.value)}>
            {Object.keys(ROLE_LABELS).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <select className="input" aria-label="KYC status" value={form.kyc_status} onChange={(e) => set('kyc_status', e.target.value)}>
            {Object.keys(KYC_LABELS).map((k) => <option key={k} value={k}>KYC: {k}</option>)}
          </select>
        </div>
        <button onClick={saveProfile} className="btn-primary">Save profile</button>
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold text-slate-700">Subscription and rides</h3>
        <p className="text-slate-600">{subText}</p>
        <p className="text-slate-600">Rides used this month: <b>{info && info.usage ? info.usage.rides_used : 0}</b></p>
        <div className="flex gap-2">
          <input className="input" type="number" placeholder="Days (+/-)" value={days} onChange={(e) => setDays(e.target.value)} />
          <button onClick={extend} className="btn-dark shrink-0">Extend</button>
        </div>
        <div className="flex gap-2">
          <input className="input" type="number" min="0" placeholder="Rides used" value={rides} onChange={(e) => setRides(e.target.value)} />
          <button onClick={setRidesUsed} className="btn-dark shrink-0">Set rides</button>
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold text-slate-700">Limits (empty = default)</h3>
        <div className="grid grid-cols-2 gap-2">
          <input className="input" type="number" min="0" aria-label="Max vehicles" placeholder="Max vehicles" value={limits.max_vehicles} onChange={(e) => setLimits((l) => ({ ...l, max_vehicles: e.target.value }))} />
          <input className="input" type="number" min="0" aria-label="Max open bookings" placeholder="Max open bookings" value={limits.max_open_bookings} onChange={(e) => setLimits((l) => ({ ...l, max_open_bookings: e.target.value }))} />
        </div>
        <button onClick={saveLimits} className="btn-dark">Save limits</button>
      </div>

      <p className="text-xs text-slate-500">Successful referrals: {info ? info.referrals : '...'}</p>
    </div>
  );
}

export default function AdminUsers() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState(null);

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
    const { error } = await supabase.rpc('admin_update_profile', { p_user: u.id, p_data: { is_blocked: next } });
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
        <div key={u.id} className="card text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-slate-800">{u.full_name || '(no name)'} {u.is_blocked && <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">Blocked</span>}</p>
              <p className="text-slate-500">{ROLE_LABELS[u.role]} · KYC {u.kyc_status} · strikes {u.strikes}</p>
              <p className="text-slate-500">{u.phone ? `+${u.phone}` : 'No phone'} · {u.city || 'No city'} · ★ {Number(u.rating_avg).toFixed(1)} ({u.rating_count})</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setOpen(open === u.id ? null : u.id)} className="btn-dark">{open === u.id ? 'Close' : 'Manage'}</button>
              {u.role !== 'admin' && (
                <button onClick={() => toggleBlock(u)} className={`btn-ghost ${u.is_blocked ? '' : 'text-red-600'}`}>{u.is_blocked ? 'Unblock' : 'Block'}</button>
              )}
            </div>
          </div>
          {open === u.id && <UserPanel user={u} onSaved={search} />}
        </div>
      ))}
    </div>
  );
}
