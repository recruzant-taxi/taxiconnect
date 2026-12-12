'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { FEATURE_OPTIONS, UUID_RE } from '@/lib/labels';
import { geocode } from '@/lib/maps';
import { placeholderRate } from '@/lib/rates';
import { formatMoney, toLocalInputValue } from '@/lib/format';

export default function NewBookingPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [types, setTypes] = useState([]);
  const [maxPct, setMaxPct] = useState(20);
  const [payout, setPayout] = useState(undefined);
  const [offer, setOffer] = useState(null); // { id, name } khali gaadi wale driver ko seedha offer
  const [form, setForm] = useState({
    vehicle_type_id: '',
    trip_type: 'one_way',
    required_features: [],
    from_city: '',
    to_city: '',
    pickup_time: toLocalInputValue(new Date(Date.now() + 3 * 3600 * 1000)),
    trip_days: '1',
    driver_rate: '',
    commission: '',
    rate_type: 'fixed',
    quote_budget: '',
    pickup_address: '',
    note: '',
    customer_name: '',
    customer_phone: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdId, setCreatedId] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    Promise.all([
      supabase.from('vehicle_types').select('id, name, seats').eq('is_active', true).order('sort_order'),
      supabase.from('app_settings').select('value').eq('key', 'max_commission_percent').maybeSingle(),
      supabase
        .from('payout_accounts')
        .select('id, verified')
        .eq('user_id', session.user.id)
        .eq('is_active', true)
        .maybeSingle(),
    ]).then(([t, s, p]) => {
      setTypes(t.data || []);
      if (s.data?.value) setMaxPct(Number(s.data.value));
      setPayout(p.data || null);
    });

    // Khali gaadi board se aaye to details pehle se bhar do
    const params = new URLSearchParams(window.location.search);
    const driverId = params.get('offer');
    setForm((f) => ({
      ...f,
      vehicle_type_id: params.get('vtype') || f.vehicle_type_id,
      from_city: params.get('from') || f.from_city,
      to_city: params.get('to') || f.to_city,
    }));
    if (driverId && UUID_RE.test(driverId)) {
      supabase
        .from('public_profiles')
        .select('id, full_name')
        .eq('id', driverId)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setOffer({ id: data.id, name: data.full_name });
        });
    }
  }, [session]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;
  if (!profile) {
    return <div className="card text-sm text-slate-700">Profile has not loaded yet. Please refresh the page.</div>;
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
  const rate = quotesMode ? placeholderRate(Number(form.commission) || 0, maxPct) : Number(form.driver_rate) || 0;
  const comm = Number(form.commission) || 0;
  const total = rate + comm;
  const pct = total > 0 ? (comm / total) * 100 : 0;
  const needsPayout = comm > 0 && !(payout && payout.verified);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setCreatedId('');

    if (!form.vehicle_type_id) return setError("Select the vehicle type.");
    if (!form.from_city.trim() || !form.to_city.trim()) return setError("Enter both: from where and to where.");
    if (!quotesMode && rate <= 0) return setError("Enter the driver rate.");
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

    // Shehron ki location save karte hain, taaki Market me nearby sort ho sake (na mile to bhi booking post hogi)
    let coords = {};
    try {
      const slow = (p) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
      const [a, b] = await slow(
        Promise.all([geocode(`${form.from_city.trim()}, India`), geocode(`${form.to_city.trim()}, India`)])
      ) || [null, null];
      coords = {
        from_lat: a ? a.lat : null,
        from_lon: a ? a.lon : null,
        to_lat: b ? b.lat : null,
        to_lon: b ? b.lon : null,
      };
    } catch {
      coords = {};
    }

    const { data, error: err } = await supabase
      .from('bookings')
      .insert({
        ...coords,
        trip_type: form.trip_type,
        rate_type: form.rate_type,
        quote_budget: quotesMode && form.quote_budget ? Number(form.quote_budget) : null,
        agent_id: session.user.id,
        vehicle_type_id: Number(form.vehicle_type_id),
        required_features: form.required_features,
        from_city: form.from_city.trim(),
        to_city: form.to_city.trim(),
        pickup_address: form.pickup_address.trim() || null,
        pickup_time: pickup.toISOString(),
        trip_days: Number(form.trip_days) || 1,
        driver_rate: rate,
        commission: comm,
        note: form.note.trim() || null,
        offered_to: offer?.id || null,
      })
      .select('id')
      .single();

    if (err) {
      setSaving(false);
      return setError(err.message);
    }

    if (form.customer_name.trim() || form.customer_phone) {
      const { error: privErr } = await supabase.from('booking_private').insert({
        booking_id: data.id,
        customer_name: form.customer_name.trim() || null,
        customer_phone: form.customer_phone ? `91${form.customer_phone}` : null,
      });
      if (privErr) {
        setSaving(false);
        setCreatedId(data.id);
        return setError(`Booking created, but the customer details were not saved: ${privErr.message}`);
      }
    }

    setSaving(false);
    router.push(`/bookings/${data.id}`);
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">Post a new booking</h1>

        {offer && (
          <p className="rounded-lg bg-brand-light px-3 py-2 text-sm text-brand">
            Only{" "}<b>{offer.name}</b> {" "}will see this booking (free vehicle offer).</p>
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

        <div>
          <span className="label">Rate</span>
          <div className="seg" role="radiogroup" aria-label="Rate type">
            {[['fixed', 'Fixed rate'], ['quotes', 'Get best quotes']].map(([val, label]) => (
              <button key={val} type="button" role="radio" aria-checked={form.rate_type === val} onClick={() => setField('rate_type', val)} className={`seg-item ${form.rate_type === val ? 'seg-item-on' : ''}`}>
                {label}
              </button>
            ))}
          </div>
          {quotesMode && <p className="mt-1 text-xs text-slate-500">Drivers send their price before accepting. You compare the quotes and choose.</p>}
        </div>

        <div className="rounded-xl bg-slate-50 p-3">
          <div className="grid grid-cols-2 gap-3">
            {quotesMode ? (
              <div>
                <label className="label" htmlFor="budget">Your budget (₹, optional)</label>
                <input id="budget" type="number" min="1" inputMode="numeric" className="input" value={form.quote_budget} onChange={(e) => setField('quote_budget', e.target.value)} placeholder="optional" />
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
            <p className="mt-3 text-sm text-slate-700">Commission {formatMoney(comm)}. Drivers will send their best price.</p>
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

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}{' '}
            {createdId && <Link href={`/bookings/${createdId}`} className="font-semibold underline">View booking</Link>}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? "Posting..." : "Post booking"}
        </button>
      </form>
    </div>
  );
}
