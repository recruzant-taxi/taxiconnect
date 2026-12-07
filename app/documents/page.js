'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { VEHICLE_ROLES } from '@/lib/labels';
import { DOC_TYPES, REQUIRED_VEHICLE_DOCS, REQUIRED_PERSON_DOCS, docStatus, STATUS_STYLE } from '@/lib/docs';
import { imageToJpegBlob } from '@/lib/fileTools';
import { useT } from '@/lib/i18n/provider';

const MAX_MB = 5;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const EMPTY = { doc_type: 'insurance', vehicle_id: '', doc_number: '', issue_date: '', expiry_date: '' };

const fmt = (d) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });
}

function latest(docs, vehicleId, type) {
  return docs
    .filter((d) => (d.vehicle_id || '') === (vehicleId || '') && d.doc_type === type)
    .sort((a, b) => String(b.expiry_date || '').localeCompare(String(a.expiry_date || '')) || String(b.created_at).localeCompare(String(a.created_at)))[0];
}

export default function DocumentsPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);
  const uid = session?.user?.id;

  const [vehicles, setVehicles] = useState(undefined);
  const [docs, setDocs] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!uid) return;
    const [v, d] = await Promise.all([
      supabase.from('vehicles').select('id, reg_number, model_name').eq('owner_id', uid),
      supabase.from('documents').select('*').eq('owner_id', uid),
    ]);
    setVehicles(v.data || []);
    setDocs(d.data || []);
    if (d.error) setMsg({ type: 'err', text: d.error.message });
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  // Gaadi ya document type link se pehle se chuna ho
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const vehicle = p.get('vehicle');
    const type = p.get('type');
    if (vehicle || type) {
      setForm((f) => ({
        ...f,
        vehicle_id: vehicle || f.vehicle_id,
        doc_type: DOC_TYPES[type] ? type : f.doc_type,
      }));
      setShowForm(true);
    }
  }, []);

  if (session === undefined || (session && (profile === undefined || vehicles === undefined))) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  const isVehicleRole = profile && VEHICLE_ROLES.includes(profile.role);
  const scope = DOC_TYPES[form.doc_type].scope;
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function startAdd(type, vehicleId) {
    setForm({ ...EMPTY, doc_type: type, vehicle_id: vehicleId || (vehicles.length === 1 ? String(vehicles[0].id) : '') });
    setFile(null);
    setFileKey((k) => k + 1);
    setMsg(null);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function detect(f, type) {
    setDetecting(true);
    try {
      let blob = f;
      let media = f.type;
      if (f.type.startsWith('image/')) {
        blob = await imageToJpegBlob(f, 1600, 0.8);
        media = 'image/jpeg';
      }
      if (blob.size > 3 * 1024 * 1024) throw new Error(tx("File 3 MB se badi hai, isliye dates khud bharein."));
      const data = await blobToBase64(blob);
      const res = await fetch('/api/documents/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ doc_type: type, media_type: media, data }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || tx("Auto-detect nahi ho paaya. Dates khud bharein."));
      setForm((cur) => ({
        ...cur,
        issue_date: j.issue_date || cur.issue_date,
        expiry_date: j.expiry_date || cur.expiry_date,
        doc_number: j.doc_number || cur.doc_number,
      }));
      if (!j.issue_date && !j.expiry_date) {
        setMsg({ type: 'err', text: tx("Document se dates saaf nahi dikhi. Khud bharein.") });
      } else {
        setMsg({ type: 'ok', text: tx("Dates mil gayi. Document se milakar ek baar check kar lein, galat ho to badal dein.") });
      }
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    }
    setDetecting(false);
  }

  function onFile(f) {
    setMsg(null);
    if (!f) return setFile(null);
    if (!OK_TYPES.includes(f.type)) {
      setFile(null);
      return setMsg({ type: 'err', text: tx("Sirf JPG, PNG, WEBP ya PDF file upload karein.") });
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setFile(null);
      return setMsg({ type: 'err', text: tx("File {0} MB se chhoti honi chahiye.", [MAX_MB]) });
    }
    setFile(f);
    detect(f, form.doc_type);
  }

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    const meta = DOC_TYPES[form.doc_type];
    if (meta.scope === 'vehicle' && !form.vehicle_id) return setMsg({ type: 'err', text: tx("Gaadi chunein.") });
    if (!file) return setMsg({ type: 'err', text: tx("Document ki photo ya PDF upload karna zaroori hai.") });
    if (meta.needsExpiry && !form.expiry_date) return setMsg({ type: 'err', text: tx("Expiry date zaroori hai.") });
    if (form.issue_date && form.expiry_date && form.issue_date > form.expiry_date) {
      return setMsg({ type: 'err', text: tx("Issue date expiry date se pehle ki honi chahiye.") });
    }

    setSaving(true);
    const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${uid}/${form.doc_type}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('vehicle-docs').upload(path, file, { contentType: file.type });
    if (upErr) {
      setSaving(false);
      return setMsg({ type: 'err', text: tx("Upload nahi hua: {0}", [upErr.message]) });
    }
    const { error } = await supabase.from('documents').insert({
      owner_id: uid,
      vehicle_id: meta.scope === 'vehicle' ? form.vehicle_id : null,
      doc_type: form.doc_type,
      doc_number: form.doc_number.trim() || null,
      issue_date: form.issue_date || null,
      expiry_date: form.expiry_date || null,
      file_path: path,
    });
    setSaving(false);
    if (error) {
      await supabase.storage.from('vehicle-docs').remove([path]);
      return setMsg({ type: 'err', text: error.message });
    }
    setShowForm(false);
    setFile(null);
    setFileKey((k) => k + 1);
    setForm(EMPTY);
    setMsg({ type: 'ok', text: tx("Document save ho gaya.") });
    load();
  }

  async function view(d) {
    const w = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('vehicle-docs').createSignedUrl(d.file_path, 120);
    if (error || !data?.signedUrl) {
      if (w) w.close();
      return setMsg({ type: 'err', text: tx("File khul nahi paayi.") });
    }
    if (w) w.location.href = data.signedUrl;
  }

  async function remove(d) {
    if (!window.confirm(tx("Is document ko hatana hai?"))) return;
    if (d.file_path) await supabase.storage.from('vehicle-docs').remove([d.file_path]);
    const { error } = await supabase.from('documents').delete().eq('id', d.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    load();
  }

  function Row({ type, vehicleId }) {
  const tx = useT();
    const d = latest(docs, vehicleId, type);
    const st = d ? docStatus(d.expiry_date) : null;
    const style = d ? STATUS_STYLE[st.state] : { text: tx("Baaki"), cls: 'bg-red-100 text-red-800' };
    return (
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-dashed border-slate-200 py-3 last:border-0">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">{tx(DOC_TYPES[type].label)}</p>
          {d ? (
            <p className="text-xs text-slate-500">
              {d.issue_date ? tx("Issue {0} · ", [fmt(d.issue_date)]) : ''}{tx("Expiry")}{" "}{fmt(d.expiry_date)}
              {st.state === 'soon' ? tx(" ({0} din baaki)", [st.days]) : ''}
              {d.doc_number ? ` · ${d.doc_number}` : ''}
            </p>
          ) : (
            <p className="text-xs text-slate-500">{tx("Abhi upload nahi hua")}</p>
          )}
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.cls}`}>{tx(style.text)}</span>
        <div className="flex gap-3 text-sm font-semibold">
          {d && <button onClick={() => view(d)} className="text-brand">{tx("Dekhein")}</button>}
          <button onClick={() => startAdd(type, vehicleId)} className="text-brand">{d ? tx("Renew") : tx("Jodein")}</button>
          {d && <button onClick={() => remove(d)} className="text-red-600">{tx("Hatayein")}</button>}
        </div>
      </li>
    );
  }

  const extras = (vehicleId) =>
    Object.keys(DOC_TYPES).filter(
      (t) => DOC_TYPES[t].scope === 'vehicle' && !REQUIRED_VEHICLE_DOCS.includes(t) && latest(docs, vehicleId, t)
    );

  return (
    <div className="space-y-4">
      <h1 className="text-center text-lg font-bold text-slate-800">{tx("Documents aur renewal")}</h1>
      <p className="text-center text-xs text-slate-500">
        {tx("Expiry se 1 mahine pehle se screen par reminder dikhega.")}</p>

      {msg && (
        <p className={`rounded-2xl px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {tx(msg.text)}
        </p>
      )}

      {showForm && (
        <form onSubmit={save} className="card space-y-3">
          <h2 className="font-semibold text-slate-800">{tx("Document jodein")}</h2>
          <div>
            <label className="label" htmlFor="dtype">{tx("Document")}</label>
            <select
              id="dtype"
              className="input"
              value={form.doc_type}
              onChange={(e) => setForm((f) => ({ ...f, doc_type: e.target.value, vehicle_id: DOC_TYPES[e.target.value].scope === 'vehicle' ? f.vehicle_id : '' }))}
            >
              {Object.entries(DOC_TYPES)
                .filter(([k, v]) => v.scope === 'vehicle' || isVehicleRole || k === form.doc_type)
                .map(([k, v]) => <option key={k} value={k}>{tx(v.label)}</option>)}
            </select>
          </div>

          {scope === 'vehicle' && (
            <div>
              <label className="label" htmlFor="dveh">{tx("Kaun si gaadi")}</label>
              <select id="dveh" className="input" value={form.vehicle_id} onChange={(e) => setField('vehicle_id', e.target.value)} required>
                <option value="">{tx("Chunein...")}</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.reg_number}{v.model_name ? ` (${v.model_name})` : ''}</option>)}
              </select>
              {vehicles.length === 0 && <p className="mt-1 text-xs text-red-600">{tx("Pehle Meri gaadiyan me gaadi add karein.")}</p>}
            </div>
          )}

          <div>
            <label className="label" htmlFor="dfile">{tx("Photo ya PDF (zaroori)")}</label>
            <input
              key={fileKey}
              id="dfile"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="input"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            {file && (
              <button type="button" onClick={() => detect(file, form.doc_type)} disabled={detecting} className="mt-2 text-sm font-semibold text-brand underline">
                {detecting ? tx("Dates padh raha hai...") : tx("Dates dobara auto-detect karein")}
              </button>
            )}
            {detecting && !file && <p className="mt-1 text-xs text-slate-500">{tx("Dates padh raha hai...")}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="dissue">{tx("Issue date")}</label>
              <input id="dissue" type="date" className="input" value={form.issue_date} onChange={(e) => setField('issue_date', e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="dexp">{tx("Expiry date")}{DOC_TYPES[form.doc_type].needsExpiry ? ' *' : ''}</label>
              <input id="dexp" type="date" className="input" value={form.expiry_date} onChange={(e) => setField('expiry_date', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="dnum">{tx("Document number (optional)")}</label>
            <input id="dnum" className="input" value={form.doc_number} onChange={(e) => setField('doc_number', e.target.value)} />
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving || detecting} className="btn-primary flex-1">{saving ? tx("Save ho raha hai...") : tx("Save karein")}</button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-ghost">{tx("Band karein")}</button>
          </div>
        </form>
      )}

      {isVehicleRole && (
        <div className="card py-2">
          <h2 className="pt-2 text-sm font-bold text-slate-500">{tx("Driver ke documents")}</h2>
          <ul>{REQUIRED_PERSON_DOCS.map((t) => <Row key={t} type={t} vehicleId="" />)}</ul>
        </div>
      )}

      {vehicles.length === 0 ? (
        <div className="card text-sm text-slate-600">
          {tx("Gaadi ke documents jodne ke liye pehle gaadi add karein")}{isVehicleRole ? tx(" (Profile > Meri gaadiyan).") : tx(". Yeh option Driver, Owner aur Operator account ke liye hai.")}
        </div>
      ) : (
        vehicles.map((v) => (
          <div key={v.id} className="card py-2">
            <h2 className="pt-2 text-sm font-bold text-slate-500">
              {v.reg_number}{v.model_name ? ` · ${v.model_name}` : ''}
            </h2>
            <ul>
              {[...REQUIRED_VEHICLE_DOCS, ...extras(String(v.id))].map((t) => <Row key={t} type={t} vehicleId={String(v.id)} />)}
            </ul>
            <button onClick={() => startAdd('fitness', String(v.id))} className="pb-2 text-xs font-semibold text-brand underline">
              {tx("+ Fitness ya aur document jodein")}</button>
          </div>
        ))
      )}
    </div>
  );
}
