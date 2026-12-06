'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import SignaturePad from '@/components/SignaturePad';
import {
  INDIAN_STATES,
  SAC_OPTIONS,
  GST_RATES,
  GSTIN_RE,
  PAN_RE,
  isLatinText,
  stateByCode,
} from '@/lib/invoiceCalc';
import { useT } from '@/lib/i18n/provider';

const EMPTY = {
  business_name: '',
  address: '',
  city: '',
  pincode: '',
  state_code: '',
  is_gst_registered: false,
  gstin: '',
  pan: '',
  phone: '',
  email: '',
  invoice_prefix: 'INV',
  default_gst_rate: '5',
  default_sac: '996601',
  bank_details: '',
  terms: '',
  signatory_name: '',
  signature_data: '',
};

export default function InvoiceProfilePage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);

  const [form, setForm] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [hasExisting, setHasExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session || profile === undefined) return;
    supabase
      .from('invoice_profiles')
      .select('*')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          setMsg({ type: 'err', text: error.message });
        } else if (data) {
          setHasExisting(true);
          setForm({
            business_name: data.business_name || '',
            address: data.address || '',
            city: data.city || '',
            pincode: data.pincode || '',
            state_code: data.state_code || '',
            is_gst_registered: data.is_gst_registered,
            gstin: data.gstin || '',
            pan: data.pan || '',
            phone: data.phone || '',
            email: data.email || '',
            invoice_prefix: data.invoice_prefix || 'INV',
            default_gst_rate: String(Number(data.default_gst_rate)),
            default_sac: data.default_sac || '996601',
            bank_details: data.bank_details || '',
            terms: data.terms || '',
            signatory_name: data.signatory_name || '',
            signature_data: data.signature_data || '',
          });
        } else if (profile) {
          // Pehli baar: profile se kuch cheezein bhar do
          setForm((f) => ({
            ...f,
            business_name: profile.company_name || profile.full_name || '',
            city: profile.city || '',
            phone: profile.phone ? `+91 ${profile.phone.replace(/^91/, '')}` : '',
            signatory_name: profile.full_name || '',
            email: session.user.email || '',
          }));
        }
        setLoaded(true);
      });
  }, [session, profile]);

  if (session === undefined || (session && !loaded)) {
    return <p className="py-10 text-center text-slate-500">{tx("Loading...")}</p>;
  }
  if (!session) return null;

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    const fail = (text) => setMsg({ type: 'err', text });

    const st = stateByCode(form.state_code);
    const gstin = form.gstin.trim().toUpperCase();
    const pan = form.pan.trim().toUpperCase();
    const prefix = form.invoice_prefix.trim().toUpperCase();

    if (form.business_name.trim().length < 2) return fail('Enter your business name.');
    if (form.address.trim().length < 3) return fail('Enter your address.');
    if (!st) return fail('Select your state.');
    if (form.pincode && !/^\d{6}$/.test(form.pincode)) return fail('Pincode must be 6 digits.');
    if (!/^[A-Z0-9]{1,5}$/.test(prefix)) return fail('Invoice prefix must be 1 to 5 letters or digits (for example TC).');
    if (gstin && !GSTIN_RE.test(gstin)) return fail('GSTIN format is not valid.');
    if (gstin && gstin.slice(0, 2) !== form.state_code) return fail('The first 2 digits of GSTIN must match your state code.');
    if (form.is_gst_registered && !gstin) return fail('Enter your GSTIN, or switch off "GST registered".');
    if (pan && !PAN_RE.test(pan)) return fail('PAN format is not valid.');

    const texts = [form.business_name, form.address, form.city, form.phone, form.email, form.bank_details, form.terms, form.signatory_name];
    if (texts.some((t) => !isLatinText(t))) {
      return fail('Please use English letters only. Hindi text is not supported on PDF invoices yet.');
    }

    setSaving(true);
    const { error } = await supabase.from('invoice_profiles').upsert(
      {
        user_id: session.user.id,
        business_name: form.business_name.trim(),
        address: form.address.trim(),
        city: form.city.trim() || null,
        pincode: form.pincode || null,
        state_name: st.name,
        state_code: st.code,
        gstin: gstin || null,
        pan: pan || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        is_gst_registered: form.is_gst_registered,
        invoice_prefix: prefix,
        default_gst_rate: Number(form.default_gst_rate),
        default_sac: form.default_sac,
        bank_details: form.bank_details.trim() || null,
        terms: form.terms.trim() || null,
        signatory_name: form.signatory_name.trim() || null,
        signature_data: form.signature_data || null,
      },
      { onConflict: 'user_id' }
    );
    setSaving(false);

    if (error) return fail(error.message);
    setMsg({ type: 'ok', text: tx("Business profile saved.") });
    setHasExisting(true);
    if (!hasExisting) router.push('/invoices/new');
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-lg space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand">{tx("Business profile")}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {tx("These details are printed on every invoice. Use English letters only, because invoices go to companies.")}</p>
      </div>

      <div className="card space-y-4">
        <div>
          <label className="label" htmlFor="bn">{tx("Business / Travel agency name")}</label>
          <input id="bn" className="input" value={form.business_name} onChange={(e) => set('business_name', e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="addr">{tx("Address")}</label>
          <textarea id="addr" rows={2} className="input" value={form.address} onChange={(e) => set('address', e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="city">{tx("City")}</label>
            <input id="city" className="input" value={form.city} onChange={(e) => set('city', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pin">{tx("Pincode")}</label>
            <input id="pin" className="input" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, ''))} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="state">{tx("State")}</label>
          <select id="state" className="input" value={form.state_code} onChange={(e) => set('state_code', e.target.value)} required>
            <option value="">{tx("Select state...")}</option>
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ph">{tx("Phone")}</label>
            <input id="ph" className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" />
          </div>
          <div>
            <label className="label" htmlFor="em">{tx("Email")}</label>
            <input id="em" type="email" className="input" value={form.email} onChange={(e) => set('email', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card space-y-4">
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={form.is_gst_registered}
            onChange={(e) => set('is_gst_registered', e.target.checked)}
          />
          <span>
            <span className="block font-semibold text-slate-800">{tx("I am GST registered")}</span>
            <span className="text-slate-500">
              {tx("Your bills will be GST Tax Invoices. If you are not registered, leave this off and your bills will be simple Trip Bills without GST.")}</span>
          </span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="gstin">{tx("GSTIN")}{" "}{form.is_gst_registered ? '' : '(optional)'}</label>
            <input id="gstin" className="input uppercase" maxLength={15} value={form.gstin} onChange={(e) => set('gstin', e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pan">{tx("PAN (optional)")}</label>
            <input id="pan" className="input uppercase" maxLength={10} value={form.pan} onChange={(e) => set('pan', e.target.value)} />
          </div>
        </div>

        {form.is_gst_registered && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="rate">{tx("Default GST rate")}</label>
              <select id="rate" className="input" value={form.default_gst_rate} onChange={(e) => set('default_gst_rate', e.target.value)}>
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sac">{tx("Default SAC")}</label>
              <select id="sac" className="input" value={form.default_sac} onChange={(e) => set('default_sac', e.target.value)}>
                {SAC_OPTIONS.map((s) => (
                  <option key={s.code} value={s.code}>{s.code}</option>
                ))}
              </select>
            </div>
            <p className="col-span-2 text-xs text-slate-500">
              {tx("Cab services are generally charged at 5% (without input tax credit) or 18% (with input tax credit). Please confirm the rate and SAC with your CA.")}</p>
          </div>
        )}
      </div>

      <div className="card space-y-4">
        <div>
          <label className="label" htmlFor="pre">{tx("Invoice number prefix")}</label>
          <input id="pre" className="input uppercase" maxLength={5} value={form.invoice_prefix} onChange={(e) => set('invoice_prefix', e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">
            {tx("Numbers are made automatically, for example")}{" "}{form.invoice_prefix.toUpperCase() || tx("INV")}/26-27/0001.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="bank">{tx("Payment details (shown on invoice)")}</label>
          <textarea id="bank" rows={3} className="input" value={form.bank_details} onChange={(e) => set('bank_details', e.target.value)} placeholder={'UPI: name@upi\nBank: ..., A/c no ..., IFSC ...'} />
        </div>
        <div>
          <label className="label" htmlFor="terms">{tx("Terms and conditions (optional)")}</label>
          <textarea id="terms" rows={3} className="input" value={form.terms} onChange={(e) => set('terms', e.target.value)} placeholder={tx("1. Payment due within 7 days.")} />
        </div>
        <div>
          <label className="label" htmlFor="sig">{tx("Authorised signatory name")}</label>
          <input id="sig" className="input" value={form.signatory_name} onChange={(e) => set('signatory_name', e.target.value)} />
        </div>
        <SignaturePad value={form.signature_data} onChange={(v) => set('signature_data', v)} />
      </div>

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {tx(msg.text)}
        </p>
      )}

      <button type="submit" disabled={saving} className="btn-primary w-full">
        {saving ? tx("Saving...") : tx("Save business profile")}
      </button>
    </form>
  );
}
