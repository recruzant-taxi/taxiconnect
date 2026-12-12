'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { ROLE_LABELS, KYC_LABELS, docTypesFor } from '@/lib/labels';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export default function ProfilePage() {
  const router = useRouter();
  const session = useSession();
  const { profile, error, reload } = useProfile(session);

  const [form, setForm] = useState({ full_name: '', city: '', company_name: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // { type: 'ok' | 'err', text }
  const [uploading, setUploading] = useState('');
  const [docMsg, setDocMsg] = useState(null);
  const [pendingChanges, setPendingChanges] = useState([]);
  const [showPhoneReq, setShowPhoneReq] = useState(false);
  const [phoneReq, setPhoneReq] = useState('');

  const loadPending = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase
      .from('profile_change_requests')
      .select('field, new_value')
      .eq('user_id', session.user.id)
      .eq('status', 'pending');
    setPendingChanges(data || []);
  }, [session]);
  useEffect(() => {
    loadPending();
  }, [loadPending]);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name || '',
      city: profile.city || '',
      company_name: profile.company_name || '',
      phone: profile.phone ? profile.phone.replace(/^91/, '') : '',
    });
  }, [profile]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;
  if (error) {
    return <div className="card text-sm text-red-700">Profile could not load:{" "}{error}</div>;
  }
  if (!profile) {
    return (
      <div className="card text-sm text-slate-700">
        Your profile is being created. Refresh the page in a few seconds.</div>
    );
  }

  const phoneLocked = Boolean(profile.phone);
  const showCompany = profile.role !== 'driver';
  const docs = docTypesFor(profile.role);
  const uploaded = profile.kyc_doc_urls || [];
  const kyc = KYC_LABELS[profile.kyc_status] || KYC_LABELS.pending;

  async function requestPhoneChange() {
    if (!/^[6-9]\d{9}$/.test(phoneReq)) {
      setMsg({ type: 'err', text: 'Enter a valid 10-digit mobile number (without +91).' });
      return;
    }
    const { error: rerr } = await supabase.rpc('request_profile_change', { p_field: 'phone', p_value: `91${phoneReq}` });
    if (rerr) {
      setMsg({ type: 'err', text: rerr.message });
      return;
    }
    setMsg({ type: 'ok', text: 'Your number change was sent to the admin for approval.' });
    setShowPhoneReq(false);
    setPhoneReq('');
    loadPending();
  }

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function saveProfile(e) {
    e.preventDefault();
    setMsg(null);

    if (form.full_name.trim().length < 2) {
      setMsg({ type: 'err', text: "Enter your full name." });
      return;
    }
    if (!form.city.trim()) {
      setMsg({ type: 'err', text: "Enter your city." });
      return;
    }

    // KYC verify hone ke baad naam badalne ke liye admin ki approval chahiye
    const newName = form.full_name.trim();
    const nameChange = profile.kyc_status === 'approved' && newName !== (profile.full_name || '');
    const update = {
      ...(nameChange ? {} : { full_name: newName }),
      city: form.city.trim(),
      company_name: showCompany ? form.company_name.trim() || null : null,
    };

    if (!phoneLocked) {
      if (!/^[6-9]\d{9}$/.test(form.phone)) {
        setMsg({ type: 'err', text: "Enter a valid 10-digit mobile number (without +91)." });
        return;
      }
      update.phone = `91${form.phone}`;
    }

    setSaving(true);
    const { error: err } = await supabase.from('profiles').update(update).eq('id', session.user.id);
    setSaving(false);

    if (err) {
      if (err.code === '23505') {
        setMsg({ type: 'err', text: "This phone number is already used in another account." });
      } else {
        setMsg({ type: 'err', text: err.message });
      }
      return;
    }
    let note = '';
    if (nameChange) {
      const { error: rerr } = await supabase.rpc('request_profile_change', { p_field: 'full_name', p_value: newName });
      if (rerr) {
        setMsg({ type: 'err', text: rerr.message });
        return;
      }
      note = ' Your name change was sent to the admin for approval.';
      loadPending();
    }
    setMsg({ type: 'ok', text: `Profile saved.${note}` });
    await reload();
  }

  async function uploadDoc(docKey, file) {
    setDocMsg(null);
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setDocMsg({ type: 'err', text: "Upload only JPG, PNG or PDF files." });
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setDocMsg({ type: 'err', text: `File must be smaller than ${MAX_FILE_MB} MB.` });
      return;
    }

    setUploading(docKey);
    const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${session.user.id}/${docKey}-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from('kyc-docs')
      .upload(path, file, { contentType: file.type });
    if (upErr) {
      setUploading('');
      setDocMsg({ type: 'err', text: `Upload failed: ${upErr.message}` });
      return;
    }

    // Isi type ki purani file hata kar nayi file ka path rakhte hain
    const kept = uploaded.filter((p) => !p.includes(`/${docKey}-`));
    const { error: dbErr } = await supabase
      .from('profiles')
      .update({ kyc_doc_urls: [...kept, path] })
      .eq('id', session.user.id);

    setUploading('');
    if (dbErr) {
      setDocMsg({ type: 'err', text: dbErr.message });
      return;
    }
    setDocMsg({ type: 'ok', text: "Document uploaded." });
    await reload();
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">
            {ROLE_LABELS[profile.role]}
          </span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{kyc.text}</span>
        </div>
        <p className="mt-2 text-sm text-slate-500">Email:{" "}{session.user.email}</p>
      </div>

      <form onSubmit={saveProfile} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">Your details</h1>

        <div>
          <label className="label" htmlFor="full_name">Full name</label>
          <input
            id="full_name"
            className="input"
            value={form.full_name}
            onChange={(e) => setField('full_name', e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="city">City</label>
          <input
            id="city"
            className="input"
            value={form.city}
            onChange={(e) => setField('city', e.target.value)}
            placeholder="e.g. Dehradun"
            required
          />
        </div>

        {showCompany && (
          <div>
            <label className="label" htmlFor="company_name">Company / Agency name</label>
            <input
              id="company_name"
              className="input"
              value={form.company_name}
              onChange={(e) => setField('company_name', e.target.value)}
            />
          </div>
        )}

        <div>
          <label className="label" htmlFor="phone">Mobile number</label>
          <div className="flex items-center gap-2">
            <span className="rounded-xl bg-slate-100 px-3 py-2.5 text-sm text-slate-600">+91</span>
            <input
              id="phone"
              className="input"
              inputMode="numeric"
              maxLength={10}
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value.replace(/\D/g, ''))}
              disabled={phoneLocked}
              placeholder="10-digit number"
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {phoneLocked
              ? "To change the number, send a request. The admin approves it."
              : "Write carefully, once saved you cannot change this yourself."}
          </p>
          {phoneLocked && (
            <div className="mt-2">
              {!showPhoneReq ? (
                <button type="button" onClick={() => setShowPhoneReq(true)} className="text-xs font-semibold text-brand underline">
                  Request a number change
                </button>
              ) : (
                <div className="flex gap-2">
                  <input
                    className="input"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="New 10-digit number"
                    value={phoneReq}
                    onChange={(e) => setPhoneReq(e.target.value.replace(/\D/g, ''))}
                  />
                  <button type="button" onClick={requestPhoneChange} className="btn-dark shrink-0">Send</button>
                </div>
              )}
            </div>
          )}
          {pendingChanges.length > 0 && (
            <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {pendingChanges.map((c) => (
                <p key={c.field}>Waiting for admin approval: {c.field === 'phone' ? `mobile number → +91 ${String(c.new_value).slice(2)}` : `name → ${c.new_value}`}</p>
              ))}
            </div>
          )}
        </div>

        {msg && (
          <p
            className={`rounded-lg px-3 py-2 text-sm ${
              msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {msg.text}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? "Saving..." : "Save"}
        </button>
      </form>

      <div className="card space-y-4">
        <div>
          <h2 className="text-xl font-bold text-brand">KYC documents</h2>
          <p className="mt-1 text-sm text-slate-500">
            JPG, PNG or PDF, maximum{" "}{MAX_FILE_MB} {" "}MB. Only you and the admin can see your documents.</p>
        </div>

        {profile.kyc_status === 'approved' ? (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
            Your KYC is verified.</p>
        ) : (
          <div className="space-y-3">
            {docs.map((d) => {
              const done = uploaded.some((p) => p.includes(`/${d.key}-`));
              return (
                <div key={d.key} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {d.label}
                        {!d.required && <span className="text-slate-400"> {" "}(optional)</span>}
                      </p>
                      <p className={`text-xs ${done ? 'text-green-600' : 'text-slate-500'}`}>
                        {uploading === d.key ? "Uploading..." : done ? "Uploaded" : "Not uploaded yet"}
                      </p>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    disabled={Boolean(uploading)}
                    onChange={(e) => {
                      uploadDoc(d.key, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="mt-2 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand"
                  />
                </div>
              );
            })}
          </div>
        )}

        {docMsg && (
          <p
            className={`rounded-lg px-3 py-2 text-sm ${
              docMsg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {docMsg.text}
          </p>
        )}
      </div>
    </div>
  );
}
