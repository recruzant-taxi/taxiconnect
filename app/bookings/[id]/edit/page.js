'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { FEATURE_OPTIONS, UUID_RE } from '@/lib/labels';
import { geocode } from '@/lib/maps';
import { getOlaRoute, validCoord } from '@/lib/olaRoute';
import PlaceInput from '@/components/PlaceInput';
import { formatMoney, toLocalInputValue } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';
import { useT } from '@/lib/i18n/provider';

// Booking edit: sirf booking post karne wala, aur sirf tab jab tak driver assign nahi hua
export default function EditBookingPage() {
  const tx = useT();
  const router = useRouter();
  const { id } = useParams();
  const session = useSession();

  const [types, setTypes] = useState([]);
  const [maxPct, setMaxPct] = useState(20);
  const [payout, setPayout] = useState(undefined);
  const [original, setOriginal] = useState(undefined); // booking jaisi ab hai
  const [requestCount, setRequestCount] = useState(0);
  const [form, setForm] = useState(null);
  const [fromPick, setFromPick] = useState(null); // PlaceInput se nayi chuni hui jagah
  const [toPick, setToPick] = useState(null);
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
  if (!original || !form) return <div className="card text-sm text-slate-700">{tx("Booking nahi mili.")}</div>;
  if (original.agent_id !== session.user.id) {
    return <div className="card text-sm text-slate-700">{tx("Sirf booking post karne wala ise badal sakta hai.")}</div>;
  }
  if (original.status !== 'open') {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>{tx("Driver assign hone ke baad booking badli nahi ja sakti. Zarurat ho to booking cancel karke nayi post karein.")}</p>
        <Link href={`/bookings/${id}`} className="btn-ghost">{tx("Wapas jayein")}</Link>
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

  const rate = Number(form.driver_rate) || 0;
  const comm = Number(form.commission) || 0;
  const total = rate + comm;
  const pct = total > 0 ? (comm / total) * 100 : 0;
  const needsPayout = comm > 0 && !(payout && payout.verified);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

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

    // Jagah ya pickup address badla ho to Ola se nayi location aur km nikalte hain (na mile to purani rehti hai)
    const coords = {};
    let routeInfo = null;
    const fromChanged = form.from_city.trim().toLowerCase() !== (original.from_city || '').toLowerCase();
    const toChanged = form.to_city.trim().toLowerCase() !== (original.to_city || '').toLowerCase();
    const addrChanged = form.pickup_address.trim() !== (original.pickup_address || '').trim();
    const routeChanged = fromChanged || toChanged || addrChanged;
    if (routeChanged) {
      try {
        const oldFrom = { lat: original.from_lat, lon: original.from_lon };
        const oldTo = { lat: original.to_lat, lon: original.to_lon };
        const r = await Promise.race([
          getOlaRoute({
            from: form.from_city.trim(),
            to: form.to_city.trim(),
            pickupAddress: form.pickup_address.trim(),
            fromCoord: fromPick || (!fromChanged && validCoord(oldFrom) ? oldFrom : null),
            toCoord: toPick || (!toChanged && validCoord(oldTo) ? oldTo : null),
          }),
          new Promise((resolve) => setTimeout(() => resolve(null), 7000)),
        ]);
        if (r && !r.error) {
          Object.assign(coords, { from_lat: r.start.lat, from_lon: r.start.lon, to_lat: r.end.lat, to_lon: r.end.lon });
          routeInfo = { km: r.km, minutes: r.minutes != null ? Math.round(r.minutes) : null };
        } else {
          // Ola na chale to purane tarike se (naam se)
          const slow = (pr) => Promise.race([pr, new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
          if (fromChanged) {
            const a2 = await slow(geocode(`${form.from_city.trim()}, India`));
            if (a2) Object.assign(coords, { from_lat: a2.lat, from_lon: a2.lon });
          }
          if (toChanged) {
            const b2 = await slow(geocode(`${form.to_city.trim()}, India`));
            if (b2) Object.assign(coords, { to_lat: b2.lat, to_lon: b2.lon });
          }
        }
      } catch {
        // location na mile to bhi badlav save hoga
      }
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
        commission: comm,
        note: form.note.trim(),
        customer_name: form.customer_name.trim(),
        customer_phone: form.customer_phone ? `91${form.customer_phone}` : '',
      },
    });
    if (err) {
      setSaving(false);
      return setError(err.message);
    }
    if (routeChanged) {
      // Naya km save (na mile to purana km hat jata hai, taaki galat km na dikhe). SQL abhi na chala ho to chupchap ignore.
      try {
        await supabase.rpc('save_route_info', { p_booking: id, p_km: routeInfo ? routeInfo.km : null, p_minutes: routeInfo ? routeInfo.minutes : null });
      } catch {
        // km save na ho to bhi badlav ho chuka hai
      }
    }
    setSaving(false);
    router.push(`/bookings/${id}`);
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">{tx("Booking edit karein")}</h1>
        {requestCount > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {requestCount} {" "}{tx("driver ne is booking ko accept kar rakha hai. Badlav save karne par unhe notification jayega.")}</p>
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

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? tx("Save ho raha hai...") : tx("Badlav save karein")}
          </button>
          <Link href={`/bookings/${id}`} className="btn-ghost">{tx("Wapas")}</Link>
        </div>
      </form>
    </div>
  );
}
