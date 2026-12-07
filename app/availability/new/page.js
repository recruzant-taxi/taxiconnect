'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { VEHICLE_ROLES } from '@/lib/labels';
import { toLocalInputValue } from '@/lib/format';
import { geocode } from '@/lib/maps';
import PlaceInput from '@/components/PlaceInput';
import { useT } from '@/lib/i18n/provider';

export default function NewAvailabilityPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [vehicles, setVehicles] = useState(undefined);
  const [types, setTypes] = useState([]);
  const [fromPick, setFromPick] = useState(null); // PlaceInput se chuni hui jagah {lat, lon}
  const [form, setForm] = useState({
    vehicle_id: '',
    from_city: '',
    to_city: '',
    available_from: toLocalInputValue(new Date()),
    available_till: toLocalInputValue(new Date(Date.now() + 24 * 3600 * 1000)),
    expected_price: '',
    note: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    Promise.all([
      supabase
        .from('vehicles')
        .select('id, reg_number, model_name, vehicle_type_id')
        .eq('owner_id', session.user.id)
        .eq('status', 'approved'),
      supabase.from('vehicle_types').select('id, name'),
    ]).then(([v, t]) => {
      const list = v.data || [];
      setVehicles(list);
      setTypes(t.data || []);
      if (list.length === 1) setForm((f) => ({ ...f, vehicle_id: list[0].id }));
    });
  }, [session]);

  if (session === undefined || (session && (profile === undefined || vehicles === undefined))) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;
  if (!profile) {
    return <div className="card text-sm text-slate-700">{tx("Profile abhi load nahi hui. Page refresh karein.")}</div>;
  }
  if (vehicles.length === 0) {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>{tx("Khali gaadi post karne ke liye pehle koi gaadi add karni hogi aur admin se approve karwani hogi.")}</p>
        <Link href="/vehicles" className="btn-primary">{tx("Meri gaadiyan")}</Link>
      </div>
    );
  }

  const typeName = (id) => types.find((t) => t.id === id)?.name || '';

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!form.vehicle_id) {
      setError(tx("Gaadi chunein."));
      return;
    }
    if (!form.from_city.trim()) {
      setError(tx("Gaadi abhi kis shehar me khadi hai, wo likhein."));
      return;
    }
    const from = new Date(form.available_from);
    const till = new Date(form.available_till);
    if (Number.isNaN(from.getTime()) || Number.isNaN(till.getTime())) {
      setError(tx("Date aur time sahi bharein."));
      return;
    }
    if (till <= from) {
      setError(tx("Khatam hone ka time shuru hone ke baad ka hona chahiye."));
      return;
    }
    if (till <= new Date()) {
      setError(tx("Khatam hone ka time aage ka hona chahiye."));
      return;
    }

    setSaving(true);
    let at = fromPick && fromPick.lat != null ? { lat: fromPick.lat, lon: fromPick.lon } : null; // chuni hui jagah (Ola)
    try {
      if (!at) at = await Promise.race([geocode(`${form.from_city.trim()}, India`), new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
    } catch {
      at = null; // location na mile to bhi post ho jayegi
    }
    const { error: err } = await supabase.from('vehicle_availability').insert({
      lat: at ? at.lat : null,
      lon: at ? at.lon : null,
      driver_id: session.user.id,
      vehicle_id: form.vehicle_id,
      from_city: form.from_city.trim(),
      to_city: form.to_city.trim() || null,
      available_from: from.toISOString(),
      available_till: till.toISOString(),
      expected_price: form.expected_price === '' ? null : Number(form.expected_price),
      note: form.note.trim() || null,
    });
    setSaving(false);

    if (err) {
      setError(err.message);
      return;
    }
    router.push('/availability');
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">{tx("Khali gaadi post karein")}</h1>

        <div>
          <label className="label" htmlFor="vehicle">{tx("Kaun si gaadi?")}</label>
          <select
            id="vehicle"
            className="input"
            value={form.vehicle_id}
            onChange={(e) => setField('vehicle_id', e.target.value)}
            required
          >
            <option value="">{tx("Chunein...")}</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {typeName(v.vehicle_type_id)} - {v.reg_number}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="from_city">{tx("Gaadi abhi kahan khadi hai?")}</label>
          <PlaceInput
            id="from_city"
            value={form.from_city}
            onChange={(v) => {
              setField('from_city', v);
              setFromPick(null);
            }}
            onPick={setFromPick}
            picked={Boolean(fromPick && fromPick.lat != null)}
            placeholder={tx("jaise Delhi")}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="to_city">{tx("Kahan jaana hai? (optional)")}</label>
          <PlaceInput
            id="to_city"
            value={form.to_city}
            onChange={(v) => setField('to_city', v)}
            onPick={() => {}}
            placeholder={tx("jaise Haridwar. Khali chhodo to kahin bhi")}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="from">{tx("Kab se available?")}</label>
            <input
              id="from"
              type="datetime-local"
              className="input"
              value={form.available_from}
              onChange={(e) => setField('available_from', e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="till">{tx("Kab tak available?")}</label>
            <input
              id="till"
              type="datetime-local"
              className="input"
              value={form.available_till}
              onChange={(e) => setField('available_till', e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="price">{tx("Expected rate (optional)")}</label>
          <input
            id="price"
            type="number"
            min="0"
            inputMode="numeric"
            className="input"
            value={form.expected_price}
            onChange={(e) => setField('expected_price', e.target.value)}
            placeholder="₹"
          />
        </div>

        <div>
          <label className="label" htmlFor="note">{tx("Note (optional)")}</label>
          <textarea
            id="note"
            rows={2}
            className="input"
            value={form.note}
            onChange={(e) => setField('note', e.target.value)}
            placeholder={tx("jaise CNG hai, carrier hai")}
          />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? tx("Post ho raha hai...") : tx("Post karein")}
        </button>
      </form>
    </div>
  );
}
