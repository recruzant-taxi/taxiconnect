'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { VEHICLE_ROLES } from '@/lib/labels';
import { toLocalInputValue } from '@/lib/format';
import { geocode } from '@/lib/maps';

export default function NewAvailabilityPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [vehicles, setVehicles] = useState(undefined);
  const [types, setTypes] = useState([]);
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
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;
  if (!profile) {
    return <div className="card text-sm text-slate-700">Profile has not loaded yet. Please refresh the page.</div>;
  }
  if (vehicles.length === 0) {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>To post a free vehicle, first add a vehicle and get it approved by the admin.</p>
        <Link href="/vehicles" className="btn-primary">My vehicles</Link>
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
      setError("Select a vehicle.");
      return;
    }
    if (!form.from_city.trim()) {
      setError("Enter the city where the vehicle is currently standing.");
      return;
    }
    const from = new Date(form.available_from);
    const till = new Date(form.available_till);
    if (Number.isNaN(from.getTime()) || Number.isNaN(till.getTime())) {
      setError("Enter a valid date and time.");
      return;
    }
    if (till <= from) {
      setError("The end time must be after the start time.");
      return;
    }
    if (till <= new Date()) {
      setError("The end time must be in the future.");
      return;
    }

    setSaving(true);
    let at = null;
    try {
      at = await Promise.race([geocode(`${form.from_city.trim()}, India`), new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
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
        <h1 className="text-xl font-bold text-brand">Post free vehicle</h1>

        <div>
          <label className="label" htmlFor="vehicle">Which vehicle?</label>
          <select
            id="vehicle"
            className="input"
            value={form.vehicle_id}
            onChange={(e) => setField('vehicle_id', e.target.value)}
            required
          >
            <option value="">Select...</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {typeName(v.vehicle_type_id)} - {v.reg_number}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="from_city">Where is the vehicle right now?</label>
          <input
            id="from_city"
            className="input"
            value={form.from_city}
            onChange={(e) => setField('from_city', e.target.value)}
            placeholder="e.g. Delhi"
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="to_city">Where to go? (optional)</label>
          <input
            id="to_city"
            className="input"
            value={form.to_city}
            onChange={(e) => setField('to_city', e.target.value)}
            placeholder="e.g. Haridwar. Leave empty for anywhere"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="from">Available from when?</label>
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
            <label className="label" htmlFor="till">Available until when?</label>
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
          <label className="label" htmlFor="price">Expected rate (optional)</label>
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
          <label className="label" htmlFor="note">Note (optional)</label>
          <textarea
            id="note"
            rows={2}
            className="input"
            value={form.note}
            onChange={(e) => setField('note', e.target.value)}
            placeholder="e.g. has CNG, has carrier"
          />
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? "Posting..." : "Post"}
        </button>
      </form>
    </div>
  );
}
