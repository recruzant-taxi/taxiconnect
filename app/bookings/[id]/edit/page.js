'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { FEATURE_OPTIONS, UUID_RE } from '@/lib/labels';
import { geocode } from '@/lib/maps';
import { formatMoney, toLocalInputValue } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';

// Booking edit: sirf booking post karne wala, aur sirf tab jab tak driver assign nahi hua
export default function EditBookingPage() {
  const router = useRouter();
  const { id } = useParams();
  const session = useSession();

  const [types, setTypes] = useState([]);
  const [maxPct, setMaxPct] = useState(20);
  const [payout, setPayout] = useState(undefined);
  const [original, setOriginal] = useState(undefined); // booking jaisi ab hai
  const [requestCount, setRequestCount] = useState(0);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session || !UUID_RE.test(String(id))) return;
    const [bk, pv, t, s, p, rq] = await Promise.all([
      supabase.from('bookings').select('*').eq('id', id).maybeSingle(),
      supabase.from('booking_private').select('customer_name, customer_phone').eq('booking_id', id).maybeSingle(),
      supabase.from('vehicle_types').select('id, name, seats').eq('is_active', true).order('sort_order'),
      supabase.from('app_settings').select('value').eq('key', 'max_commission_percent').maybeSingle(),
      supabase.from('payout_accounts').select('id, verified').eq('user_id', session.user.id).eq('is_active', true).maybeSingle(),
      supabase.from('booking_requests').select('id', { count: 'exact', head: true }).eq('booking_id', id),
    ]);
    setTypes(t.data || []);
    if (s.data && s.data.value) setMaxPct(Number(s.data.value));
    setPayout(p.data || null);
    setRequestCount(rq.count || 0);
    const b = bk.data;
    setOriginal(b || null);
    if (!b) return;
    setForm({
      vehicle_type_id: String(b.vehicle_type_id || ''),
      trip_type: b.trip_type || 'one_way',
      required_features: b.required_features || [],
      from_city: b.from_city || '',
      to_city: b.to_city || '',
      pickup_time: toLocalInputValue(new Date(b.pickup_time)),
      trip_days: String(b.trip_days || 1),
      driver_rate: String(b.driver_rate ?? ''),
      rate_type: b.rate_type || 'fixed',
      quote_budget: b.quote_budget === null || b.quote_budget === undefined ? '' : String(b.quote_budget),
      commission: String(b.commission ?? ''),
      pickup_address: b.pickup_address || '',
      note: b.note || '',
      customer_name: (pv.data && pv.data.customer_name) || '',
      customer_phone: pv.data && pv.data.customer_phone ? String(pv.data.customer_phone).replace(/^91/, '') : '',
    });
  }, [session, id]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && original === undefined)) return <CardSkeleton count={2} />;
  if (!session) return null;
  if (!original || !form) return <div className="card text-sm text-slate-700">Booking not found.</div>;
  if (original.agent_id !== session.user.id) {
    return <div className="card text-sm text-slate-700">Only the person who posted the booking can change it.</div>;
  }
  if (original.status !== 'open') {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>A booking cannot be changed after a driver is assigned. If needed, cancel it and post a new one.</p>
        <Link href={`/bookings/${id}`} className="btn-ghost">Go back</Link>
      </div>
    );
  }

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }
  function toggleFeature(key) {
    setForm((f) => ({
      ...f,
      required_features: f.required_features.includes(key)
        ? f.required_features.filter((k) => k !== key)
        : [...f.required_features, key],
    }));
  }

  const quotesMode = form.rate_type === 'quotes';
  const rate = quotesMode ? Number(original.driver_rate) || 0 : Number(form.driver_rate) || 0;
  const comm = Number(form.commission) || 0;
  const total = rate + comm;
  const pct = total > 0 ? (comm / total) * 100 : 0;
  const needsPayout = comm > 0 && !(payout && payout.verified);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!form.vehicle_type_id) return setError("Select the vehicle type.");
    if (!form.from_city.trim() || !form.to_city.trim()) return setError("Enter both: from where and to where.");
    if (rate <= 0) return setError("Enter the driver rate.");
    if (comm < 0) return setError("Commission cannot be negative.");
    if (!quotesMode && comm * (100 - maxPct) > rate * maxPct) {
      return setError(`Commission cannot be more than ${maxPct}% of the total.`);
    }
    const pickup = new Date(form.pickup_time);
    if (Number.isNaN(pickup.getTime()) || pickup <= new Date()) {
      return setError("Pickup time must be in the future.");
    }
    if (form.customer_name.trim().length < 2) {
      return setError("Customer name is required.");
    }
    if (!/^[6-9]\d{9}$/.test(form.customer_phone)) {
      return setError("A valid 10-digit customer mobile number is required.");
    }

    setSaving(true);

    // Shehar badla ho to hi nayi location nikalte hain (na mile to purani rehti hai)
    const coords = {};
    try {
      const slow = (p) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
      if (form.from_city.trim().toLowerCase() !== (original.from_city || '').toLowerCase()) {
        const a = await slow(geocode(`${form.from_city.trim()}, India`));
        if (a) Object.assign(coords, { from_lat: a.lat, from_lon: a.lon });
      }
      if (form.to_city.trim().toLowerCase() !== (original.to_city || '').toLowerCase()) {
        const b = await slow(geocode(`${form.to_city.trim()}, India`));
        if (b) Object.assign(coords, { to_lat: b.lat, to_lon: b.lon });
      }
    } catch {
      // location na mile to bhi badlav save hoga
    }

    const { error: err } = await supabase.rpc('edit_booking', {
      p_booking: id,
      p_data: {
        ...coords,
        vehicle_type_id: Number(form.vehicle_type_id),
        trip_type: form.trip_type,
        required_features: form.required_features,
        from_city: form.from_city.trim(),
        to_city: form.to_city.trim(),
        pickup_address: form.pickup_address.trim(),
        pickup_time: pickup.toISOString(),
        trip_days: Number(form.trip_days) || 1,
        driver_rate: rate,
        quote_budget: quotesMode ? form.quote_budget : undefined,
        commission: comm,
        note: form.note.trim(),
        customer_name: form.customer_name.trim(),
        customer_phone: form.customer_phone ? `91${form.customer_phone}` : '',
      },
    });
    setSaving(false);
    if (err) return setError(err.message);
    router.push(`/bookings/${id}`);
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">Edit booking</h1>
        {requestCount > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {requestCount} {" "}driver(s) have accepted this booking. They will be notified when you save the changes.</p>
        )}

        <div>
          <span className="label">Trip type</span>
          <div className="seg" role="radiogroup" aria-label="Trip type">
            {[['one_way', 'One Way'], ['round_trip', 'Round Trip']].map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="radio"
                aria-checked={form.trip_type === val}
                onClick={() => {
                  setField('trip_type', val);
                  if (val === 'round_trip' && Number(form.trip_days) < 2) setField('trip_days', '2');
                  if (val === 'one_way' && form.trip_days === '2') setField('trip_days', '1');
                }}
                className={`seg-item ${form.trip_type === val ? 'seg-item-on' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="vtype">Vehicle type</label>
          <select
            id="vtype"
            className="input"
            value={form.vehicle_type_id}
            onChange={(e) => setField('vehicle_type_id', e.target.value)}
            required
          >
            <option value="">Select...</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.seats} {" "}seater)</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">Only drivers with this type of vehicle can accept.</p>
        </div>

        <div>
          <span className="label">Required features (optional)</span>
          <div className="flex flex-wrap gap-2">
            {FEATURE_OPTIONS.map((f) => (
              <label
                key={f.key}
                className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                  form.required_features.includes(f.key) ? 'border-brand bg-brand-light text-brand' : 'border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={form.required_features.includes(f.key)}
                  onChange={() => toggleFeature(f.key)}
                />
                {f.label}
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="from">From where</label>
            <input id="from" className="input" value={form.from_city} onChange={(e) => setField('from_city', e.target.value)} placeholder="Delhi" required />
          </div>
          <div>
            <label className="label" htmlFor="to">To where</label>
            <input id="to" className="input" value={form.to_city} onChange={(e) => setField('to_city', e.target.value)} placeholder="Haridwar" required />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="pickup">Pickup time</label>
            <input id="pickup" type="datetime-local" className="input" value={form.pickup_time} onChange={(e) => setField('pickup_time', e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="days">How many days</label>
            <input id="days" type="number" min="1" max="30" className="input" value={form.trip_days} onChange={(e) => setField('trip_days', e.target.value)} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="address">Pickup address (optional)</label>
          <input id="address" className="input" value={form.pickup_address} onChange={(e) => setField('pickup_address', e.target.value)} />
        </div>

        <div className="rounded-xl bg-slate-50 p-3">
          <div className="grid grid-cols-2 gap-3">
            {quotesMode ? (
              <div>
                <label className="label" htmlFor="budget">Your budget (₹, optional)</label>
                <input id="budget" type="number" min="1" inputMode="numeric" className="input" value={form.quote_budget} onChange={(e) => setField('quote_budget', e.target.value)} />
              </div>
            ) : (
            <div>
              <label className="label" htmlFor="rate">Driver rate (₹)</label>
              <input id="rate" type="number" min="1" inputMode="numeric" className="input" value={form.driver_rate} onChange={(e) => setField('driver_rate', e.target.value)} placeholder="1200" required />
            </div>
            )}
            <div>
              <label className="label" htmlFor="comm">Your commission (₹)</label>
              <input id="comm" type="number" min="0" inputMode="numeric" className="input" value={form.commission} onChange={(e) => setField('commission', e.target.value)} placeholder="300" />
            </div>
          </div>
          {quotesMode ? (
            <p className="mt-3 text-sm text-slate-700">Commission {formatMoney(comm)}. This booking collects best quotes from drivers.</p>
          ) : (
          <p className="mt-3 text-sm text-slate-700">
            {formatMoney(rate)} + {formatMoney(comm)} = <b className="text-lg text-slate-900">{formatMoney(total)}</b>
            <span className="ml-2 text-xs text-slate-500">(commission{" "}{pct.toFixed(0)}%, max{" "}{maxPct}%)</span>
          </p>
          )}
        </div>

        {needsPayout && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Your payment account must be verified before you assign a commission booking to a driver.{' '}
            <Link href="/payout" className="font-semibold underline">Add payment account</Link>
          </p>
        )}

        <div>
          <span className="label">Customer details (required)</span>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" placeholder="Customer name" required value={form.customer_name} onChange={(e) => setField('customer_name', e.target.value)} />
            <input className="input" inputMode="numeric" maxLength={10} placeholder="10-digit mobile" required value={form.customer_phone} onChange={(e) => setField('customer_phone', e.target.value.replace(/\D/g, ''))} />
          </div>
          <p className="mt-1 text-xs text-slate-500">This is visible only to you and the assigned driver, not to anyone in the market.</p>
        </div>

        <div>
          <label className="label" htmlFor="note">Note (optional)</label>
          <textarea id="note" rows={2} className="input" value={form.note} onChange={(e) => setField('note', e.target.value)} />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? "Saving..." : "Save changes"}
          </button>
          <Link href={`/bookings/${id}`} className="btn-ghost">Back</Link>
        </div>
      </form>
    </div>
  );
}
