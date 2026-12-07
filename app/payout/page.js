'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { formatDateTime } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EMPTY = { type: 'upi', upi_id: '', bank_holder_name: '', bank_ifsc: '', bank_account_last4: '', qr: null, reason: '' };
const TYPE_LABEL = { upi: 'UPI ID', qr: 'QR code', bank: 'Bank account' };

// Account ki detail bharne wala form (pehli baar jodne aur badalne ki request dono me kaam aata hai)
function AccountForm({ form, setField, fileKey, showReason }) {
  const tx = useT();
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {['upi', 'qr', 'bank'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setField('type', t)}
            className={`rounded-lg py-2 ${form.type === t ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
          >
            {tx(TYPE_LABEL[t])}
          </button>
        ))}
      </div>

      {form.type === 'upi' && (
        <div>
          <label className="label" htmlFor="upi">{tx("UPI ID")}</label>
          <input id="upi" className="input" value={form.upi_id} onChange={(e) => setField('upi_id', e.target.value)} placeholder="naam@upi" />
          <p className="mt-1 text-xs text-slate-500">{tx("Yahi sabse aasan hai. UPI ID aapke KYC wale naam par honi chahiye.")}</p>
        </div>
      )}

      {form.type === 'qr' && (
        <div>
          <label className="label" htmlFor="qr">{tx("QR code ki photo")}</label>
          <input
            key={fileKey}
            id="qr"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setField('qr', e.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand"
          />
        </div>
      )}

      {form.type === 'bank' && (
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="holder">{tx("Account holder ka naam")}</label>
            <input id="holder" className="input" value={form.bank_holder_name} onChange={(e) => setField('bank_holder_name', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ifsc">{tx("IFSC code")}</label>
              <input id="ifsc" className="input uppercase" value={form.bank_ifsc} onChange={(e) => setField('bank_ifsc', e.target.value)} maxLength={11} />
            </div>
            <div>
              <label className="label" htmlFor="last4">{tx("Account ke aakhri 4 digit")}</label>
              <input id="last4" className="input" inputMode="numeric" maxLength={4} value={form.bank_account_last4} onChange={(e) => setField('bank_account_last4', e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
          <p className="text-xs text-slate-500">{tx("Suraksha ke liye poora account number app me save nahi kiya jata.")}</p>
        </div>
      )}

      {showReason && (
        <div>
          <label className="label" htmlFor="reason">{tx("Account badalne ki wajah")}</label>
          <textarea id="reason" rows={2} className="input" value={form.reason} onChange={(e) => setField('reason', e.target.value)} />
        </div>
      )}
    </div>
  );
}

// Form ko database ke row me badalta hai; galti ho to { error } deta hai
function buildRow(form) {
  const row = { type: form.type };
  if (form.type === 'upi') {
    const upi = form.upi_id.trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/.test(upi)) return { error: 'Sahi UPI ID likhein, jaise naam@upi.' };
    row.upi_id = upi;
  } else if (form.type === 'bank') {
    const ifsc = form.bank_ifsc.trim().toUpperCase();
    if (form.bank_holder_name.trim().length < 2) return { error: 'Account holder ka naam likhein.' };
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: 'Sahi IFSC code likhein.' };
    if (!/^\d{4}$/.test(form.bank_account_last4)) return { error: 'Account number ke aakhri 4 digit likhein.' };
    row.bank_holder_name = form.bank_holder_name.trim();
    row.bank_ifsc = ifsc;
    row.bank_account_last4 = form.bank_account_last4;
  } else {
    const file = form.qr;
    if (!file) return { error: 'QR code ki photo upload karein.' };
    if (!ALLOWED_TYPES.includes(file.type)) return { error: 'QR sirf JPG, PNG ya WEBP me upload karein.' };
    if (file.size > MAX_FILE_MB * 1024 * 1024) return { error: 'File must be smaller than {0} MB.', args: [MAX_FILE_MB] };
  }
  return { row };
}

async function uploadQr(userId, file) {
  const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'png';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${userId}/qr-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('qr-codes').upload(path, file, { contentType: file.type });
  if (error) throw error;
  return path;
}

export default function PayoutPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [account, setAccount] = useState(undefined);
  const [changes, setChanges] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showChange, setShowChange] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const [a, c] = await Promise.all([
      supabase.from('payout_accounts').select('*').eq('user_id', session.user.id).eq('is_active', true).maybeSingle(),
      supabase.from('payout_account_changes').select('*').eq('user_id', session.user.id).order('requested_at', { ascending: false }).limit(5),
    ]);
    setAccount(a.data || null);
    setChanges(c.data || []);
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && (profile === undefined || account === undefined))) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  const setField = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const pending = changes.find((c) => c.status === 'pending');

  async function save(e, mode) {
    e.preventDefault();
    setMsg(null);
    const built = buildRow(form);
    if (built.error) return setMsg({ type: 'err', text: tx(built.error, built.args) });
    const row = built.row;

    setSaving(true);
    let qrPath = null;
    try {
      if (form.type === 'qr') {
        qrPath = await uploadQr(session.user.id, form.qr);
      }

      let error;
      if (mode === 'new') {
        ({ error } = await supabase.from('payout_accounts').insert({
          user_id: session.user.id,
          ...row,
          ...(qrPath ? { qr_image_url: qrPath } : {}),
        }));
      } else {
        if (form.reason.trim().length < 3) throw new Error(tx("Badalne ki wajah likhein."));
        ({ error } = await supabase.from('payout_account_changes').insert({
          user_id: session.user.id,
          new_type: row.type,
          new_upi_id: row.upi_id || null,
          new_qr_image_url: qrPath,
          new_bank_holder_name: row.bank_holder_name || null,
          new_bank_ifsc: row.bank_ifsc || null,
          new_bank_account_last4: row.bank_account_last4 || null,
          reason: form.reason.trim(),
        }));
      }
      if (error) throw error;

      setForm(EMPTY);
      setFileKey((k) => k + 1);
      setShowChange(false);
      setMsg({
        type: 'ok',
        text:
          mode === 'new'
            ? tx("Payment account jud gaya. Admin verify karega, uske baad yeh lock ho jayega.")
            : tx("Change request bhej di gayi. Cooling period (24 ghante) ke baad admin approve karega. Tab tak purana account chalega."),
      });
      await load();
    } catch (err) {
      if (qrPath) await supabase.storage.from('qr-codes').remove([qrPath]);
      setMsg({ type: 'err', text: err.message || tx("Kuch gadbad ho gayi.") });
    }
    setSaving(false);
  }

  async function removeAccount() {
    if (!window.confirm(tx("Is payment account ko hatana hai?"))) return;
    const { error } = await supabase.from('payout_accounts').delete().eq('id', account.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: tx("Account hata diya gaya.") });
    await load();
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand">{tx("Payment account")}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {tx("Driver aapka commission isi account me dega. Verify hone ke baad yeh lock ho jata hai aur badalne par limit lagti hai, taaki koi doosra account na de sake.")}</p>
      </div>

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {tx(msg.text)}
        </p>
      )}

      {account ? (
        <div className="card space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-800">{tx(TYPE_LABEL[account.type])}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${account.verified ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
              {account.verified ? tx("Verified") : tx("Verify hone ka intezaar")}
            </span>
          </div>
          {account.upi_id && <p className="text-slate-700">{tx("UPI:")}{" "}<b>{account.upi_id}</b></p>}
          {account.type === 'bank' && (
            <p className="text-slate-700">{account.bank_holder_name} · {account.bank_ifsc} {" "}{tx("· A/c ****")}{account.bank_account_last4}</p>
          )}
          {account.type === 'qr' && <p className="text-slate-600">{tx("QR code upload ho chuka hai.")}</p>}

          {!account.verified && (
            <button onClick={removeAccount} className="text-xs font-semibold text-red-600">{tx("Galat hai? Hatayein")}</button>
          )}

          {account.verified && account.locked_until && (
            <p className="text-xs text-slate-500">
              {tx("Locked:")}{" "}{formatDateTime(account.locked_until)} {" "}{tx("tak badal nahi sakte.")}</p>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => save(e, 'new')} className="card space-y-4">
          <AccountForm form={form} setField={setField} fileKey={fileKey} />
          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? tx("Save ho raha hai...") : tx("Account jodein")}
          </button>
        </form>
      )}

      {account?.verified && (
        <div className="card space-y-3 text-sm">
          <h2 className="font-semibold text-slate-800">{tx("Account badalna hai?")}</h2>
          <p className="text-xs text-slate-500">
            {tx("Rules: lock khatam hone ke baad hi, 30 din me ek baar aur saal me maximum 3 baar. Agar koi commission pending ya dispute me hai to badal nahi sakte. Request ke 24 ghante baad admin approve karta hai.")}</p>
          {pending ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
              {tx("Ek change request pending hai (")}{tx(TYPE_LABEL[pending.new_type])}{tx("). Admin approve karega:")}{" "}{formatDateTime(pending.effective_after)} {" "}{tx("ke baad.")}</p>
          ) : !showChange ? (
            <button onClick={() => { setShowChange(true); setMsg(null); }} className="btn-ghost">{tx("Change request bhejein")}</button>
          ) : (
            <form onSubmit={(e) => save(e, 'change')} className="space-y-4">
              <AccountForm form={form} setField={setField} fileKey={fileKey} showReason />
              <div className="flex gap-2">
                <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? tx("Bhej raha hai...") : tx("Request bhejein")}</button>
                <button type="button" onClick={() => { setShowChange(false); setForm(EMPTY); }} className="btn-ghost">{tx("Cancel")}</button>
              </div>
            </form>
          )}
        </div>
      )}

      {changes.length > 0 && (
        <div className="card text-sm">
          <h2 className="font-semibold text-slate-800">{tx("Pichli requests")}</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {changes.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <span className="text-slate-600">{formatDateTime(c.requested_at)} · {tx(TYPE_LABEL[c.new_type])}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.status === 'approved' ? 'bg-green-100 text-green-800' : c.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                  {c.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
