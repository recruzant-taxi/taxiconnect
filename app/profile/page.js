'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { ROLE_LABELS, KYC_LABELS, docTypesFor } from '@/lib/labels';
import { useT } from '@/lib/i18n/provider';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export default function ProfilePage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile, error, reload } = useProfile(session);

  const [form, setForm] = useState({ full_name: '', city: '', company_name: '', phone: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // { type: 'ok' | 'err', text }
  const [uploading, setUploading] = useState('');
  const [docMsg, setDocMsg] = useState(null);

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
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;
  if (error) {
    return <div className="card text-sm text-red-700">{tx("Profile load nahi hui:")}{" "}{error}</div>;
  }
  if (!profile) {
    return (
      <div className="card text-sm text-slate-700">
        {tx("Aapki profile abhi ban rahi hai. Kuch second baad page refresh karein.")}</div>
    );
  }

  const phoneLocked = Boolean(profile.phone);
  const showCompany = profile.role !== 'driver';
  const docs = docTypesFor(profile.role);
  const uploaded = profile.kyc_doc_urls || [];
  const kyc = KYC_LABELS[profile.kyc_status] || KYC_LABELS.pending;

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function saveProfile(e) {
    e.preventDefault();
    setMsg(null);

    if (form.full_name.trim().length < 2) {
      setMsg({ type: 'err', text: tx("Apna poora naam likhein.") });
      return;
    }
    if (!form.city.trim()) {
      setMsg({ type: 'err', text: tx("Apna shehar likhein.") });
      return;
    }

    const update = {
      full_name: form.full_name.trim(),
      city: form.city.trim(),
      company_name: showCompany ? form.company_name.trim() || null : null,
    };

    if (!phoneLocked) {
      if (!/^[6-9]\d{9}$/.test(form.phone)) {
        setMsg({ type: 'err', text: tx("Sahi 10 digit ka mobile number likhein (bina +91 ke).") });
        return;
      }
      update.phone = `91${form.phone}`;
    }

    setSaving(true);
    const { error: err } = await supabase.from('profiles').update(update).eq('id', session.user.id);
    setSaving(false);

    if (err) {
      if (err.code === '23505') {
        setMsg({ type: 'err', text: tx("Yeh phone number kisi aur account me pehle se hai.") });
      } else {
        setMsg({ type: 'err', text: err.message });
      }
      return;
    }
    setMsg({ type: 'ok', text: tx("Profile save ho gayi.") });
    await reload();
  }

  async function uploadDoc(docKey, file) {
    setDocMsg(null);
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setDocMsg({ type: 'err', text: tx("Sirf JPG, PNG ya PDF file upload karein.") });
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setDocMsg({ type: 'err', text: tx("File {0} MB se chhoti honi chahiye.", [MAX_FILE_MB]) });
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
      setDocMsg({ type: 'err', text: tx("Upload nahi hua: {0}", [upErr.message]) });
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
    setDocMsg({ type: 'ok', text: tx("Document upload ho gaya.") });
    await reload();
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">
            {tx(ROLE_LABELS[profile.role])}
          </span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{tx(kyc.text)}</span>
        </div>
        <p className="mt-2 text-sm text-slate-500">{tx("Email:")}{" "}{session.user.email}</p>
      </div>

      <form onSubmit={saveProfile} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">{tx("Aapki jaankari")}</h1>

        <div>
          <label className="label" htmlFor="full_name">{tx("Poora naam")}</label>
          <input
            id="full_name"
            className="input"
            value={form.full_name}
            onChange={(e) => setField('full_name', e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="city">{tx("Shehar")}</label>
          <input
            id="city"
            className="input"
            value={form.city}
            onChange={(e) => setField('city', e.target.value)}
            placeholder={tx("jaise Dehradun")}
            required
          />
        </div>

        {showCompany && (
          <div>
            <label className="label" htmlFor="company_name">{tx("Company / Agency ka naam")}</label>
            <input
              id="company_name"
              className="input"
              value={form.company_name}
              onChange={(e) => setField('company_name', e.target.value)}
            />
          </div>
        )}

        <div>
          <label className="label" htmlFor="phone">{tx("Mobile number")}</label>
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
              placeholder={tx("10 digit number")}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {phoneLocked
              ? tx("Number badalne ke liye admin se sampark karein.")
              : tx("Dhyan se likhein, ek baar save hone ke baad aap ise khud nahi badal paoge.")}
          </p>
        </div>

        {msg && (
          <p
            className={`rounded-lg px-3 py-2 text-sm ${
              msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {tx(msg.text)}
          </p>
        )}

        <button type="submit" disabled={saving} className="btn-primary w-full">
          {saving ? tx("Save ho raha hai...") : tx("Save karein")}
        </button>
      </form>

      <div className="card space-y-4">
        <div>
          <h2 className="text-xl font-bold text-brand">{tx("KYC documents")}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {tx("JPG, PNG ya PDF, maximum")}{" "}{MAX_FILE_MB} {" "}{tx("MB. Aapke documents sirf aap aur admin dekh sakte hain.")}</p>
        </div>

        {profile.kyc_status === 'approved' ? (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
            {tx("Aapka KYC verify ho chuka hai.")}</p>
        ) : (
          <div className="space-y-3">
            {docs.map((d) => {
              const done = uploaded.some((p) => p.includes(`/${d.key}-`));
              return (
                <div key={d.key} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {tx(d.label)}
                        {!d.required && <span className="text-slate-400"> {" "}{tx("(optional)")}</span>}
                      </p>
                      <p className={`text-xs ${done ? 'text-green-600' : 'text-slate-500'}`}>
                        {uploading === d.key ? tx("Upload ho raha hai...") : done ? tx("Upload ho gaya") : tx("Abhi upload nahi hua")}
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
            {tx(docMsg.text)}
          </p>
        )}
      </div>
    </div>
  );
}
