'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { formatDateTime } from '@/lib/format';

const MAX_FILE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const EMPTY = { type: 'upi', upi_id: '', bank_holder_name: '', bank_ifsc: '', bank_account_last4: '', qr: null, reason: '' };
const TYPE_LABEL = { upi: 'UPI ID', qr: 'QR code', bank: 'Bank account' };

// Account ki detail bharne wala form (pehli baar jodne aur badalne ki request dono me kaam aata hai)
function AccountForm({ form, setField, fileKey, showReason }) {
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
            {TYPE_LABEL[t]}
          </button>
        ))}
      </div>

      {form.type === 'upi' && (
        <div>
          <label className="label" htmlFor="upi">UPI ID</label>
          <input id="upi" className="input" value={form.upi_id} onChange={(e) => setField('upi_id', e.target.value)} placeholder="name@upi" />
          <p className="mt-1 text-xs text-slate-500">This is the easiest. The UPI ID must be in the name used in your KYC.</p>
        </div>
      )}

      {form.type === 'qr' && (
        <div>
          <label className="label" htmlFor="qr">QR code photo</label>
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
            <label className="label" htmlFor="holder">Account holder name</label>
            <input id="holder" className="input" value={form.bank_holder_name} onChange={(e) => setField('bank_holder_name', e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ifsc">IFSC code</label>
              <input id="ifsc" className="input uppercase" value={form.bank_ifsc} onChange={(e) => setField('bank_ifsc', e.target.value)} maxLength={11} />
            </div>
            <div>
              <label className="label" htmlFor="last4">Last 4 digits of account</label>
              <input id="last4" className="input" inputMode="numeric" maxLength={4} value={form.bank_account_last4} onChange={(e) => setField('bank_account_last4', e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
          <p className="text-xs text-slate-500">For safety, the full account number is not saved in the app.</p>
        </div>
      )}

      {showReason && (
        <div>
          <label className="label" htmlFor="reason">Reason for changing account</label>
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
    if (!/^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/.test(upi)) return { error: 'Enter a valid UPI ID, like name@upi.' };
    row.upi_id = upi;
  } else if (form.type === 'bank') {
    const ifsc = form.bank_ifsc.trim().toUpperCase();
    if (form.bank_holder_name.trim().length < 2) return { error: "Enter the account holder name." };
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: "Enter a valid IFSC code." };
    if (!/^\d{4}$/.test(form.bank_account_last4)) return { error: "Enter the last 4 digits of the account number." };
    row.bank_holder_name = form.bank_holder_name.trim();
    row.bank_ifsc = ifsc;
    row.bank_account_last4 = form.bank_account_last4;
  } else {
    const file = form.qr;
    if (!file) return { error: "Upload the QR code photo." };
    if (!ALLOWED_TYPES.includes(file.type)) return { error: 'Upload the QR only as JPG, PNG or WEBP.' };
    if (file.size > MAX_FILE_MB * 1024 * 1024) return { error: `File must be smaller than ${MAX_FILE_MB} MB.` };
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
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;

  const setField = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const pending = changes.find((c) => c.status === 'pending');

  async function save(e, mode) {
    e.preventDefault();
    setMsg(null);
    const built = buildRow(form);
    if (built.error) return setMsg({ type: 'err', text: built.error });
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
        if (form.reason.trim().length < 3) throw new Error("Enter the reason for the change.");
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
            ? "Payment account added. The admin will verify it, after which it gets locked."
            : "Change request sent. Admin will approve after the cooling period (24 hours). Until then the old account stays active.",
      });
      await load();
    } catch (err) {
      if (qrPath) await supabase.storage.from('qr-codes').remove([qrPath]);
      setMsg({ type: 'err', text: err.message || "Something went wrong." });
    }
    setSaving(false);
  }

  async function removeAccount() {
    if (!window.confirm("Remove this payment account?")) return;
    const { error } = await supabase.from('payout_accounts').delete().eq('id', account.id);
    if (error) return setMsg({ type: 'err', text: error.message });
    setMsg({ type: 'ok', text: "Account removed." });
    await load();
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand">Payment account</h1>
        <p className="mt-1 text-sm text-slate-500">
          The driver will pay your commission to this account. Once verified it gets locked and changes are limited so nobody can substitute another account.</p>
      </div>

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {msg.text}
        </p>
      )}

      {account ? (
        <div className="card space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-800">{TYPE_LABEL[account.type]}</p>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${account.verified ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
              {account.verified ? "Verified" : "Waiting for verification"}
            </span>
          </div>
          {account.upi_id && <p className="text-slate-700">UPI:{" "}<b>{account.upi_id}</b></p>}
          {account.type === 'bank' && (
            <p className="text-slate-700">{account.bank_holder_name} · {account.bank_ifsc} {" "}· A/c ****{account.bank_account_last4}</p>
          )}
          {account.type === 'qr' && <p className="text-slate-600">The QR code is already uploaded.</p>}

          {!account.verified && (
            <button onClick={removeAccount} className="text-xs font-semibold text-red-600">Wrong? Remove</button>
          )}

          {account.verified && account.locked_until && (
            <p className="text-xs text-slate-500">
              Locked:{" "}{formatDateTime(account.locked_until)} {" "}— cannot be changed.</p>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => save(e, 'new')} className="card space-y-4">
          <AccountForm form={form} setField={setField} fileKey={fileKey} />
          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Saving..." : "Add account"}
          </button>
        </form>
      )}

      {account?.verified && (
        <div className="card space-y-3 text-sm">
          <h2 className="font-semibold text-slate-800">Want to change account?</h2>
          <p className="text-xs text-slate-500">
            Rules: only after the lock ends, once in 30 days and at most 3 times a year. You cannot change it if any commission is pending or in dispute. The admin approves 24 hours after the request.</p>
          {pending ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">
              A change request is pending ({TYPE_LABEL[pending.new_type]}). Admin will approve it:{" "}{formatDateTime(pending.effective_after)} {" "}.</p>
          ) : !showChange ? (
            <button onClick={() => { setShowChange(true); setMsg(null); }} className="btn-ghost">Send change request</button>
          ) : (
            <form onSubmit={(e) => save(e, 'change')} className="space-y-4">
              <AccountForm form={form} setField={setField} fileKey={fileKey} showReason />
              <div className="flex gap-2">
                <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? "Sending..." : "Send request"}</button>
                <button type="button" onClick={() => { setShowChange(false); setForm(EMPTY); }} className="btn-ghost">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {changes.length > 0 && (
        <div className="card text-sm">
          <h2 className="font-semibold text-slate-800">Previous requests</h2>
          <ul className="mt-2 divide-y divide-slate-100">
            {changes.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <span className="text-slate-600">{formatDateTime(c.requested_at)} · {TYPE_LABEL[c.new_type]}</span>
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
