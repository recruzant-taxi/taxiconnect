'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { FEATURE_OPTIONS, UUID_RE } from '@/lib/labels';
import { geocode } from '@/lib/maps';
import { getOlaRoute } from '@/lib/olaRoute';
import PlaceInput from '@/components/PlaceInput';
import { formatMoney, toLocalInputValue } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

export default function NewBookingPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [types, setTypes] = useState([]);
  const [maxPct, setMaxPct] = useState(20);
  const [payout, setPayout] = useState(undefined);
  const [fromPick, setFromPick] = useState(null); // PlaceInput se chuni hui jagah {lat, lon}
  const [toPick, setToPick] = useState(null);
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
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;
  if (!profile) {
    return <div className="card text-sm text-slate-700">{tx("Profile abhi load nahi hui. Page refresh karein.")}</div>;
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

  const rate = Number(form.driver_rate) || 0;
  const comm = Number(form.commission) || 0;
  const total = rate + comm;
  const pct = total > 0 ? (comm / total) * 100 : 0;
  const needsPayout = comm > 0 && !(payout && payout.verified);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setCreatedId('');

    if (!form.vehicle_type_id) return setError(tx("Gaadi ka type chunein."));
    if (!form.from_city.trim() || !form.to_city.trim()) return setError(tx("Kahan se aur kahan tak, dono likhein."));
    if (rate <= 0) return setError(tx("Driver ka rate likhein."));
    if (comm < 0) return setError(tx("Commission negative nahi ho sakta."));
    if (comm * (100 - maxPct) > rate * maxPct) {
      return setError(tx("Commission total ke {0}% se zyada nahi ho sakta.", [maxPct]));
    }
    const pickup = new Date(form.pickup_time);
    if (Number.isNaN(pickup.getTime()) || pickup <= new Date()) {
      return setError(tx("Pickup ka time aage ka hona chahiye."));
    }
    if (form.customer_name.trim().length < 2) {
      return setError(tx("Customer ka naam likhna zaroori hai."));
    }
    if (!/^[6-9]\d{9}$/.test(form.customer_phone)) {
      return setError(tx("Customer ka sahi 10 digit mobile number likhna zaroori hai."));
    }

    setSaving(true);

    // Location Ola Maps se: chuni hui jagah ke coordinates, warna naam se Ola dhundhta hai. Isi se km bhi nikalta hai.
    // Kuch na mile to bhi booking post hogi.
    let coords = {};
    let routeInfo = {};
    try {
      const r = await Promise.race([
        getOlaRoute({
          from: form.from_city.trim(),
          to: form.to_city.trim(),
          pickupAddress: form.pickup_address.trim(),
          fromCoord: fromPick,
          toCoord: toPick,
        }),
        new Promise((resolve) => setTimeout(() => resolve(null), 7000)),
      ]);
      if (r && !r.error) {
        coords = { from_lat: r.start.lat, from_lon: r.start.lon, to_lat: r.end.lat, to_lon: r.end.lon };
        routeInfo = { route_km: Math.round(r.km * 10) / 10, route_minutes: r.minutes != null ? Math.round(r.minutes) : null };
      }
    } catch {
      coords = {};
    }
    if (coords.from_lat === undefined) {
      // Ola na chale to purane tarike se (naam se) location
      try {
        const slow = (pr) => Promise.race([pr, new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
        const [a, b] = (await slow(Promise.all([geocode(`${form.from_city.trim()}, India`), geocode(`${form.to_city.trim()}, India`)]))) || [null, null];
        coords = { from_lat: a ? a.lat : null, from_lon: a ? a.lon : null, to_lat: b ? b.lat : null, to_lon: b ? b.lon : null };
      } catch {
        coords = {};
      }
    }

    const payload = {
        ...coords,
        trip_type: form.trip_type,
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
      };
    const insert = (extra) => supabase.from('bookings').insert({ ...payload, ...extra }).select('id').single();
    let { data, error: err } = await insert(routeInfo);
    // route_km column abhi database me nahi hai (SQL chalana baaki) to km ke bina post ho jaye
    if (err && /route_(km|minutes)/.test(err.message || '')) ({ data, error: err } = await insert({}));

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
        return setError(tx("Booking ban gayi, lekin customer ki detail save nahi hui: {0}", [privErr.message]));
      }
    }

    setSaving(false);
    router.push(`/bookings/${data.id}`);
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">{tx("Nayi booking post karein")}</h1>

        {offer && (
          <p className="rounded-lg bg-brand-light px-3 py-2 text-sm text-brand">
            {tx("Yeh booking sirf")}{" "}<b>{offer.name}</b> {" "}{tx("ko dikhegi (khali gaadi offer).")}</p>
        )}

        <div>
          <span className="label">{tx("Trip ka type")}</span>
          <div className="seg" role="radiogroup" aria-label={tx("Trip ka type")}>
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
          <label className="label" htmlFor="vtype">{tx("Gaadi ka type")}</label>
          <select
            id="vtype"
            className="input"
            value={form.vehicle_type_id}
            onChange={(e) => setField('vehicle_type_id', e.target.value)}
            required
          >
            <option value="">{tx("Chunein...")}</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.seats} {" "}{tx("seater)")}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">{tx("Sirf isi type ki gaadi wale driver accept kar paayenge.")}</p>
        </div>

        <div>
          <span className="label">{tx("Zaroori suvidhayen (optional)")}</span>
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
                {tx(f.label)}
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="from">{tx("Kahan se")}</label>
            <PlaceInput id="from" value={form.from_city} onChange={(v) => { setField('from_city', v); setFromPick(null); }} onPick={setFromPick} picked={Boolean(fromPick && fromPick.lat != null)} placeholder={tx("Delhi")} required />
          </div>
          <div>
            <label className="label" htmlFor="to">{tx("Kahan tak")}</label>
            <PlaceInput id="to" value={form.to_city} onChange={(v) => { setField('to_city', v); setToPick(null); }} onPick={setToPick} picked={Boolean(toPick && toPick.lat != null)} placeholder={tx("Haridwar")} required />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="pickup">{tx("Pickup ka time")}</label>
            <input id="pickup" type="datetime-local" className="input" value={form.pickup_time} onChange={(e) => setField('pickup_time', e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="days">{tx("Kitne din")}</label>
            <input id="days" type="number" min="1" max="30" className="input" value={form.trip_days} onChange={(e) => setField('trip_days', e.target.value)} />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="address">{tx("Pickup address (optional)")}</label>
          <input id="address" className="input" value={form.pickup_address} onChange={(e) => setField('pickup_address', e.target.value)} />
        </div>

        <div className="rounded-xl bg-slate-50 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="rate">{tx("Driver ka rate (₹)")}</label>
              <input id="rate" type="number" min="1" inputMode="numeric" className="input" value={form.driver_rate} onChange={(e) => setField('driver_rate', e.target.value)} placeholder="1200" required />
            </div>
            <div>
              <label className="label" htmlFor="comm">{tx("Aapka commission (₹)")}</label>
              <input id="comm" type="number" min="0" inputMode="numeric" className="input" value={form.commission} onChange={(e) => setField('commission', e.target.value)} placeholder="300" />
            </div>
          </div>
          <p className="mt-3 text-sm text-slate-700">
            {formatMoney(rate)} + {formatMoney(comm)} = <b className="text-lg text-slate-900">{formatMoney(total)}</b>
            <span className="ml-2 text-xs text-slate-500">{tx("(commission")}{" "}{pct.toFixed(0)}{tx("%, max")}{" "}{maxPct}%)</span>
          </p>
        </div>

        {needsPayout && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {tx("Commission wali booking driver ko assign karne se pehle aapka payment account verify hona zaroori hai.")}{' '}
            <Link href="/payout" className="font-semibold underline">{tx("Payment account jodein")}</Link>
          </p>
        )}

        <div>
          <span className="label">{tx("Customer ki detail (zaroori)")}</span>
          <div className="grid grid-cols-2 gap-3">
            <input className="input" placeholder={tx("Customer ka naam")} required value={form.customer_name} onChange={(e) => setField('customer_name', e.target.value)} />
            <input className="input" inputMode="numeric" maxLength={10} placeholder={tx("10 digit mobile")} required value={form.customer_phone} onChange={(e) => setField('customer_phone', e.target.value.replace(/\D/g, ''))} />
          </div>
          <p className="mt-1 text-xs text-slate-500">{tx("Yeh sirf aapko aur assign hue driver ko dikhegi, market me kisi ko nahi.")}</p>
        </div>

        <div>
          <label className="label" htmlFor="note">{tx("Note (optional)")}</label>
          <textarea id="note" rows={2} className="input" value={form.note} onChange={(e) => setField('note', e.target.value)} />
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}{' '}
            {createdId && <Link href={`/bookings/${createdId}`} className="font-semibold underline">{tx("Booking dekhein")}</Link>}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? tx("Post ho raha hai...") : tx("Booking post karein")}
        </button>
      </form>
    </div>
  );
}
