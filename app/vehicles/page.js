'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import {
  FEATURE_OPTIONS,
  FEATURE_LABELS,
  VEHICLE_STATUS,
  VEHICLE_ROLES,
  isValidRegNumber,
} from '@/lib/labels';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const EMPTY_FORM = { vehicle_type_id: '', reg_number: '', model_name: '', features: [], rc: null };

export default function VehiclesPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [types, setTypes] = useState([]);
  const [vehicles, setVehicles] = useState(undefined);
  const [loadError, setLoadError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const loadAll = useCallback(async () => {
    if (!session) return;
    const [t, v] = await Promise.all([
      supabase.from('vehicle_types').select('*').eq('is_active', true).order('sort_order'),
      supabase
        .from('vehicles')
        .select('*')
        .eq('owner_id', session.user.id)
        .order('created_at', { ascending: false }),
    ]);
    setTypes(t.data || []);
    if (v.error) {
      setLoadError(v.error.message);
      setVehicles([]);
    } else {
      setLoadError('');
      setVehicles(v.data || []);
    }
  }, [session]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;
  if (!profile) {
    return <div className="card text-sm text-slate-700">Profile abhi load nahi hui. Page refresh karein.</div>;
  }
  if (!VEHICLE_ROLES.includes(profile.role)) {
    return (
      <div className="card text-sm text-slate-700">
        Gaadi add karne ki suvidha sirf Driver, Vehicle Owner aur Taxi Operator ke liye hai.
      </div>
    );
  }

  const typeName = (id) => types.find((t) => t.id === id)?.name || '';

  function toggleFeature(key) {
    setForm((f) => ({
      ...f,
      features: f.features.includes(key) ? f.features.filter((k) => k !== key) : [...f.features, key],
    }));
  }

  async function addVehicle(e) {
    e.preventDefault();
    setMsg(null);

    const reg = form.reg_number.toUpperCase().replace(/[\s-]/g, '');
    if (!form.vehicle_type_id) {
      setMsg({ type: 'err', text: 'Gaadi ka type chunein.' });
      return;
    }
    if (!isValidRegNumber(reg)) {
      setMsg({ type: 'err', text: 'Gaadi ka number sahi likhein, jaise UK07AB1234.' });
      return;
    }
    const file = form.rc;
    if (!file) {
      setMsg({ type: 'err', text: 'RC ki photo ya PDF upload karna zaroori hai.' });
      return;
    }
    if (!ALLOWED_TYPES.includes(file.type)) {
      setMsg({ type: 'err', text: 'RC sirf JPG, PNG ya PDF me upload karein.' });
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setMsg({ type: 'err', text: `RC file ${MAX_FILE_MB} MB se chhoti honi chahiye.` });
      return;
    }

    setSaving(true);
    const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${session.user.id}/rc-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from('rc-photos')
      .upload(path, file, { contentType: file.type });
    if (upErr) {
      setSaving(false);
      setMsg({ type: 'err', text: `RC upload nahi hui: ${upErr.message}` });
      return;
    }

    const { error } = await supabase.from('vehicles').insert({
      owner_id: session.user.id,
      vehicle_type_id: Number(form.vehicle_type_id),
      reg_number: reg,
      model_name: form.model_name.trim() || null,
      rc_photo_url: path,
      features: form.features,
    });
    setSaving(false);

    if (error) {
      await supabase.storage.from('rc-photos').remove([path]);
      if (error.code === '23505') {
        setMsg({ type: 'err', text: 'Yeh gaadi number pehle se registered hai.' });
      } else {
        setMsg({ type: 'err', text: error.message });
      }
      return;
    }

    setForm(EMPTY_FORM);
    setFileKey((k) => k + 1);
    setShowForm(false);
    setMsg({ type: 'ok', text: 'Gaadi add ho gayi. Admin approve karega tab aap booking le paoge.' });
    await loadAll();
  }

  async function deleteVehicle(id) {
    if (!window.confirm('Is gaadi ko hatana hai?')) return;
    const { error } = await supabase.from('vehicles').delete().eq('id', id);
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return;
    }
    setMsg({ type: 'ok', text: 'Gaadi hata di gayi.' });
    await loadAll();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-brand">Meri gaadiyan</h1>
        {!showForm && (
          <button onClick={() => { setShowForm(true); setMsg(null); }} className="btn-primary">
            + Gaadi add karein
          </button>
        )}
      </div>

      <Link href="/documents" className="flex items-center justify-between rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span>Insurance, PUC, Permit aur RC ki expiry date jodein, renewal se pehle reminder milega.</span>
        <span className="ml-3 font-semibold underline">Documents</span>
      </Link>

      {msg && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </p>
      )}

      {showForm && (
        <form onSubmit={addVehicle} className="card space-y-4">
          <h2 className="text-lg font-semibold text-slate-800">Nayi gaadi</h2>

          <div>
            <label className="label" htmlFor="vtype">Gaadi ka type</label>
            <select
              id="vtype"
              className="input"
              value={form.vehicle_type_id}
              onChange={(e) => setForm((f) => ({ ...f, vehicle_type_id: e.target.value }))}
              required
            >
              <option value="">Chunein...</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.seats} seater)
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Admin approve karne ke baad type aur number badal nahi sakte, isliye sahi chunein.
            </p>
          </div>

          <div>
            <label className="label" htmlFor="reg">Gaadi ka number</label>
            <input
              id="reg"
              className="input uppercase"
              value={form.reg_number}
              onChange={(e) => setForm((f) => ({ ...f, reg_number: e.target.value }))}
              placeholder="UK07AB1234"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="model">Model (optional)</label>
            <input
              id="model"
              className="input"
              value={form.model_name}
              onChange={(e) => setForm((f) => ({ ...f, model_name: e.target.value }))}
              placeholder="jaise Swift Dzire 2021"
            />
          </div>

          <div>
            <span className="label">Khaas suvidhayen</span>
            <div className="flex flex-wrap gap-2">
              {FEATURE_OPTIONS.map((f) => (
                <label
                  key={f.key}
                  className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                    form.features.includes(f.key) ? 'border-brand bg-brand-light text-brand' : 'border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={form.features.includes(f.key)}
                    onChange={() => toggleFeature(f.key)}
                  />
                  {f.label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="rc">RC (photo ya PDF)</label>
            <input
              key={fileKey}
              id="rc"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setForm((f) => ({ ...f, rc: e.target.files?.[0] || null }))}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand"
            />
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Save ho raha hai...' : 'Gaadi save karein'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); setForm(EMPTY_FORM); setFileKey((k) => k + 1); }}
              className="btn-ghost"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loadError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}

      {vehicles === undefined ? (
        <p className="py-6 text-center text-slate-500">Load ho raha hai...</p>
      ) : vehicles.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          Abhi koi gaadi add nahi hai. Upar se pehli gaadi add karein.
        </div>
      ) : (
        <div className="space-y-3">
          {vehicles.map((v) => {
            const st = VEHICLE_STATUS[v.status] || VEHICLE_STATUS.pending;
            return (
              <div key={v.id} className="card">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold text-slate-800">{v.reg_number}</p>
                    <p className="text-sm text-slate-600">
                      {typeName(v.vehicle_type_id)}
                      {v.model_name ? ` · ${v.model_name}` : ''}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{st.text}</span>
                </div>

                {v.features?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {v.features.map((k) => (
                      <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                        {FEATURE_LABELS[k] || k}
                      </span>
                    ))}
                  </div>
                )}

                {v.status === 'pending' && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-amber-700">Admin RC check karke approve karega.</p>
                    <button onClick={() => deleteVehicle(v.id)} className="text-xs font-semibold text-red-600">
                      Hatayein
                    </button>
                  </div>
                )}
                {v.status === 'approved' && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/availability/new" className="btn-accent">
                      Khali gaadi post karein
                    </Link>
                  </div>
                )}
                {v.status === 'blocked' && (
                  <p className="mt-3 text-xs text-red-600">Yeh gaadi block hai. Admin se sampark karein.</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
