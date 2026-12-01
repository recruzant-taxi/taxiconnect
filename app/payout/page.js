'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { formatDateTime } from '@/lib/format';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EMPTY = { type: 'upi', upi_id: '', bank_holder_name: '', bank_ifsc: '', bank_account_last4: '', qr: null };

export default function PayoutPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [account, setAccount] = useState(undefined);
  const [form, setForm] = useState(EMPTY);
  const [fileKey, setFileKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase
      .from('payout_accounts')
      .select('*')
      .eq('user_id', session.user.id)
      .eq('is_active', true)
      .maybeSingle();
    setAccount(data || null);
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && (profile === undefined || account === undefined))) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  async function save(e) {
    e.preventDefault();
    setMsg(null);

    const row = { user_id: session.user.id, type: form.type };
    let qrPath = null;

    if (form.type === 'upi') {
      const upi = form.upi_id.trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/.test(upi)) {
        return setMsg({ type: 'err', text: 'Sahi UPI ID likhein, jaise naam@upi.' });
      }
      row.upi_id = upi;
    } else if (form.type === 'bank') {
      const ifsc = form.bank_ifsc.trim().toUpperCase();
      if (form.bank_holder_name.trim().length < 2) return setMsg({ type: 'err', text: 'Account holder ka naam likhein.' });
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return setMsg({ type: 'err', text: 'Sahi IFSC code likhein.' });
      if (!/^\d{4}$/.test(form.bank_account_last4)) return setMsg({ type: 'err', text: 'Account number ke aakhri 4 digit likhein.' });
      row.bank_holder_name = form.bank_holder_name.trim();
      row.bank_ifsc = ifsc;
      row.bank_account_last4 = form.bank_account_last4;
    } else {
      const file = form.qr;
      if (!file) return setMsg({ type: 'err', text: 'QR code ki photo upload karein.' });
      if (!ALLOWED_TYPES.includes(file.type)) return setMsg({ type: 'err', text: 'QR sirf JPG, PNG ya WEBP me upload karein.' });
      if (file.size > MAX_FILE_MB * 1024 * 1024) return setMsg({ type: 'err', text: `File ${MAX_FILE_MB} MB se chhoti honi chahiye.` });
    }

    setSaving(true);
    if (form.type === 'qr') {
      const file = form.qr;
      const rawExt = file.name.includes('.') ? file.name.split('.').pop() : 'png';
      const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      qrPath = `${session.user.id}/qr-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('qr-codes').upload(qrPath, file, { contentType: file.type });
      if (upErr) {
        setSaving(false);
        return setMsg({ type: 'err', text: `QR upload nahi hua: ${upErr.message}` });
      }
      row.qr_image_url = qrPath;
    }

    const { error } = await supabase.from('payout_accounts').insert(row);
    setSaving(false);
    if (error) {
      if (qrPath) await supabase.storage.from('qr-codes').remove([qrPath]);
      return setMsg({ type: 'err', text: error.message });
    }

    setForm(EMPTY);
    setFileKey((k) => k + 1);
    setMsg({ type: 'ok', text: 'Payment account jud gaya. Admin verify karega, uske baad yeh lock ho jayega.' });
    await load();
  }

  async function removeAccount() {
    if (!window.confirm('Is payment account ko hatana hai?')) return;
    const { error } = await supabase.from('payout_accounts').delete().eq('id', account.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: 'Account hata diya gaya.' });
    await load();
  }

  const typeLabel = { upi: 'UPI ID', qr: 'QR code', bank: 'Bank account' };

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand">Payment account</h1>
        <p className="mt-1 text-sm text-slate-500">
          Driver aapka commission isi account me dega. Verify hone ke baad yeh lock ho jata hai aur
          badalne par limit lagti hai, taaki koi doosra account na de sake.
        </p>
      </div>

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
        </p>
      )}

      {account ? (
        <div className="card space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-800">{typeLabel[account.type]}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${account.verified ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
              {account.verified ? 'Verified' : 'Verify hone ka intezaar'}
            </span>
          </div>
          {account.upi_id && <p className="text-slate-700">UPI: <b>{account.upi_id}</b></p>}
          {account.type === 'bank' && (
            <p className="text-slate-700">
              {account.bank_holder_name} · {account.bank_ifsc} · A/c ****{account.bank_account_last4}
            </p>
          )}
          {account.type === 'qr' && <p className="text-slate-600">QR code upload ho chuka hai.</p>}
          {account.verified && account.locked_until && (
            <p className="text-xs text-slate-500">
              Locked: {formatDateTime(account.locked_until)} tak badal nahi sakte. Uske baad badalne ke liye request jayegi (jaldi aayega).
            </p>
          )}
          {!account.verified && (
            <button onClick={removeAccount} className="text-xs font-semibold text-red-600">
              Galat hai? Hatayein
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={save} className="card space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            {['upi', 'qr', 'bank'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setField('type', t)}
                className={`rounded-lg py-2 ${form.type === t ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
              >
                {typeLabel[t]}
              </button>
            ))}
          </div>

          {form.type === 'upi' && (
            <div>
              <label className="label" htmlFor="upi">UPI ID</label>
              <input id="upi" className="input" value={form.upi_id} onChange={(e) => setField('upi_id', e.target.value)} placeholder="naam@upi" />
              <p className="mt-1 text-xs text-slate-500">Yahi sabse aasan hai. UPI ID aapke KYC wale naam par honi chahiye.</p>
            </div>
          )}

          {form.type === 'qr' && (
            <div>
              <label className="label" htmlFor="qr">QR code ki photo</label>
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
                <label className="label" htmlFor="holder">Account holder ka naam</label>
                <input id="holder" className="input" value={form.bank_holder_name} onChange={(e) => setField('bank_holder_name', e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="ifsc">IFSC code</label>
                  <input id="ifsc" className="input uppercase" value={form.bank_ifsc} onChange={(e) => setField('bank_ifsc', e.target.value)} maxLength={11} />
                </div>
                <div>
                  <label className="label" htmlFor="last4">Account ke aakhri 4 digit</label>
                  <input id="last4" className="input" inputMode="numeric" maxLength={4} value={form.bank_account_last4} onChange={(e) => setField('bank_account_last4', e.target.value.replace(/\D/g, ''))} />
                </div>
              </div>
              <p className="text-xs text-slate-500">Suraksha ke liye poora account number app me save nahi kiya jata.</p>
            </div>
          )}

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? 'Save ho raha hai...' : 'Account jodein'}
          </button>
        </form>
      )}
    </div>
  );
}
