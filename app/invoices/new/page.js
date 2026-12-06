'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { UUID_RE } from '@/lib/labels';
import { toLocalInputValue } from '@/lib/format';
import {
  INDIAN_STATES,
  TRIP_TYPES,
  SAC_OPTIONS,
  GST_RATES,
  QUICK_ITEMS,
  GSTIN_RE,
  isLatinText,
  stateByCode,
  lineAmount,
  computeTotals,
  formatINR,
  todayISO,
} from '@/lib/invoiceCalc';
import { useT } from '@/lib/i18n/provider';

const EMPTY_FORM = {
  invoice_date: todayISO(),
  buyer_name: '',
  buyer_address: '',
  buyer_city: '',
  buyer_pincode: '',
  buyer_state_code: '',
  buyer_gstin: '',
  buyer_phone: '',
  buyer_email: '',
  trip_type: TRIP_TYPES[0],
  from: '',
  to: '',
  start_at: '',
  end_at: '',
  vehicle_type: '',
  vehicle_no: '',
  driver_name: '',
  passenger_name: '',
  booking_ref: '',
  open_km: '',
  close_km: '',
  days: '1',
  gst_rate: '5',
  sac: '996601',
  pos_state_code: '',
  amount_paid: '',
  include_duty_slip: true,
};

const newItem = (desc = '', negative = false) => ({ desc, qty: '1', rate: '', taxable: true, negative });

function Field({ label, children, className = '' }) {
  return (
    <div className={className}>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

export default function NewInvoicePage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();

  const [prof, setProf] = useState(undefined);
  const [vtypes, setVtypes] = useState([]);
  const [previous, setPrevious] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [items, setItems] = useState([newItem('Base fare / Package charges')]);
  const [bookingId, setBookingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    const me = session.user.id;
    const params = new URLSearchParams(window.location.search);
    const copyId = params.get('copy');
    const bId = params.get('booking');

    (async () => {
      const [p, t, prev] = await Promise.all([
        supabase.from('invoice_profiles').select('*').eq('user_id', me).maybeSingle(),
        supabase.from('vehicle_types').select('name').eq('is_active', true).order('sort_order'),
        supabase.from('invoices').select('buyer').order('created_at', { ascending: false }).limit(60),
      ]);
      const profile = p.data || null;
      setProf(profile);
      setVtypes((t.data || []).map((x) => x.name));

      const seen = new Set();
      const list = [];
      (prev.data || []).forEach((r) => {
        const key = (r.buyer?.name || '').toLowerCase();
        if (key && !seen.has(key)) {
          seen.add(key);
          list.push(r.buyer);
        }
      });
      setPrevious(list);

      if (profile) {
        setForm((f) => ({
          ...f,
          gst_rate: String(Number(profile.default_gst_rate)),
          sac: profile.default_sac,
          pos_state_code: profile.state_code,
          buyer_state_code: profile.state_code,
        }));
      }

      // Duplicate: purane invoice se customer, trip aur charges copy
      if (copyId && UUID_RE.test(copyId)) {
        const { data } = await supabase.from('invoices').select('buyer, trip, items, totals').eq('id', copyId).maybeSingle();
        if (data) {
          const b = data.buyer || {};
          const tr = data.trip || {};
          setForm((f) => ({
            ...f,
            buyer_name: b.name || '',
            buyer_address: b.address || '',
            buyer_city: b.city || '',
            buyer_pincode: b.pincode || '',
            buyer_state_code: b.state_code || f.buyer_state_code,
            buyer_gstin: b.gstin || '',
            buyer_phone: b.phone || '',
            buyer_email: b.email || '',
            pos_state_code: data.totals?.pos_state_code || f.pos_state_code,
            trip_type: tr.trip_type || f.trip_type,
            from: tr.from || '',
            to: tr.to || '',
            vehicle_type: tr.vehicle_type || '',
            vehicle_no: tr.vehicle_no || '',
            driver_name: tr.driver_name || '',
            passenger_name: tr.passenger_name || '',
            days: String(tr.days || 1),
          }));
          setItems(
            (data.items || []).map((it) => ({
              desc: it.desc,
              qty: String(it.qty),
              rate: String(it.rate),
              taxable: it.taxable !== false,
              negative: Number(it.rate) < 0,
            }))
          );
        }
      }

      // Marketplace booking se bill: route, gaadi aur rate pehle se bhar do
      if (bId && UUID_RE.test(bId)) {
        const { data: b } = await supabase.from('bookings').select('*').eq('id', bId).maybeSingle();
        if (b) {
          const [vt, veh, drv, priv] = await Promise.all([
            supabase.from('vehicle_types').select('name').eq('id', b.vehicle_type_id).maybeSingle(),
            b.assigned_vehicle_id
              ? supabase.from('vehicles').select('reg_number').eq('id', b.assigned_vehicle_id).maybeSingle()
              : Promise.resolve({ data: null }),
            b.assigned_driver_id
              ? supabase.from('public_profiles').select('full_name').eq('id', b.assigned_driver_id).maybeSingle()
              : Promise.resolve({ data: null }),
            supabase.from('booking_private').select('customer_name').eq('booking_id', bId).maybeSingle(),
          ]);
          const amount = b.agent_id === me ? Number(b.total_amount) : Number(b.driver_rate);
          setBookingId(b.id);
          setForm((f) => ({
            ...f,
            from: b.from_city,
            to: b.to_city,
            start_at: toLocalInputValue(new Date(b.pickup_time)),
            vehicle_type: vt.data?.name || '',
            vehicle_no: veh.data?.reg_number || '',
            driver_name: drv.data?.full_name || '',
            passenger_name: priv.data?.customer_name || '',
            booking_ref: `BK-${b.id.slice(0, 8).toUpperCase()}`,
            days: String(b.trip_days || 1),
          }));
          setItems([
            {
              desc: tx("Taxi fare - {0} to {1}", [b.from_city, b.to_city]),
              qty: '1',
              rate: String(amount),
              taxable: true,
              negative: false,
            },
          ]);
        }
      }
    })();
  }, [session]);

  const isTax = Boolean(prof?.is_gst_registered);

  const computedItems = useMemo(
    () =>
      items.map((it) => ({
        desc: it.desc.trim(),
        sac: form.sac,
        qty: Number(it.qty) || 0,
        rate: Number(it.rate) || 0,
        amount: lineAmount(it.qty, it.rate),
        taxable: it.taxable,
      })),
    [items, form.sac]
  );

  const totals = useMemo(
    () =>
      computeTotals({
        docType: isTax ? 'tax_invoice' : 'trip_bill',
        items: computedItems,
        gstRate: form.gst_rate,
        sellerStateCode: prof?.state_code,
        posStateCode: form.pos_state_code || prof?.state_code,
      }),
    [computedItems, form.gst_rate, form.pos_state_code, isTax, prof]
  );

  if (session === undefined || (session && prof === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Loading...")}</p>;
  }
  if (!session) return null;
  if (!prof) {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>{tx("Please set up your business profile first. It takes one minute and is needed only once.")}</p>
        <Link href="/invoices/profile" className="btn-primary">{tx("Set up business profile")}</Link>
      </div>
    );
  }

  const set = (name, value) => setForm((f) => ({ ...f, [name]: value }));
  const setItem = (i, patch) => setItems((arr) => arr.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  const addItem = (desc = '', negative = false) => setItems((arr) => [...arr, newItem(desc, negative)]);
  const removeItem = (i) => setItems((arr) => arr.filter((_, k) => k !== i));

  function applyPrevious(index) {
    const b = previous[index];
    if (!b) return;
    setForm((f) => ({
      ...f,
      buyer_name: b.name || '',
      buyer_address: b.address || '',
      buyer_city: b.city || '',
      buyer_pincode: b.pincode || '',
      buyer_state_code: b.state_code || f.buyer_state_code,
      pos_state_code: b.state_code || f.pos_state_code,
      buyer_gstin: b.gstin || '',
      buyer_phone: b.phone || '',
      buyer_email: b.email || '',
    }));
  }

  const totalKm =
    form.open_km !== '' && form.close_km !== '' && Number(form.close_km) >= Number(form.open_km)
      ? Number(form.close_km) - Number(form.open_km)
      : '';

  async function submit(e) {
    e.preventDefault();
    setError('');
    const fail = (text) => {
      setError(text);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const buyerState = stateByCode(form.buyer_state_code);
    const gstin = form.buyer_gstin.trim().toUpperCase();
    const pos = stateByCode(form.pos_state_code || prof.state_code);

    if (!form.buyer_name.trim()) return fail('Enter the customer / company name.');
    if (!form.buyer_address.trim()) return fail('Enter the customer address.');
    if (isTax && !buyerState) return fail('Select the customer state.');
    if (gstin && !GSTIN_RE.test(gstin)) return fail('Customer GSTIN format is not valid.');
    if (!form.from.trim() || !form.to.trim()) return fail('Enter pickup and drop locations.');
    if (computedItems.length === 0) return fail('Add at least one charge.');
    if (computedItems.some((it) => !it.desc)) return fail('Every charge needs a description.');
    if (computedItems.some((it) => it.qty <= 0)) return fail('Quantity must be more than zero.');
    if (computedItems.some((it) => it.rate === 0)) return fail('Enter the rate for every charge.');
    if (totals.grand_total <= 0) return fail('Invoice total must be more than zero.');
    if (form.invoice_date > todayISO()) return fail('Invoice date cannot be in the future.');

    const paid = Number(form.amount_paid) || 0;
    if (paid < 0 || paid > totals.grand_total) return fail('Amount received cannot be more than the invoice total.');

    const textFields = [
      form.buyer_name, form.buyer_address, form.buyer_city, form.buyer_phone, form.buyer_email,
      form.from, form.to, form.vehicle_type, form.vehicle_no, form.driver_name, form.passenger_name,
      form.booking_ref, ...computedItems.map((i) => i.desc),
    ];
    if (textFields.some((t) => !isLatinText(t))) {
      return fail('Please use English letters only. Hindi text is not supported on PDF invoices yet.');
    }

    const buyer = {
      name: form.buyer_name.trim(),
      address: form.buyer_address.trim(),
      city: form.buyer_city.trim() || null,
      pincode: form.buyer_pincode.trim() || null,
      state_name: buyerState?.name || null,
      state_code: buyerState?.code || null,
      gstin: gstin || null,
      phone: form.buyer_phone.trim() || null,
      email: form.buyer_email.trim() || null,
    };
    const trip = {
      trip_type: form.trip_type,
      from: form.from.trim(),
      to: form.to.trim(),
      start_at: form.start_at ? new Date(form.start_at).toISOString() : null,
      end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
      vehicle_type: form.vehicle_type.trim() || null,
      vehicle_no: form.vehicle_no.trim().toUpperCase() || null,
      driver_name: form.driver_name.trim() || null,
      passenger_name: form.passenger_name.trim() || null,
      booking_ref: form.booking_ref.trim() || null,
      open_km: form.open_km === '' ? null : Number(form.open_km),
      close_km: form.close_km === '' ? null : Number(form.close_km),
      total_km: totalKm === '' ? null : totalKm,
      days: Number(form.days) || 1,
    };
    const cleanItems = computedItems.map((it) => ({
      desc: it.desc,
      sac: isTax ? it.sac : null,
      qty: it.qty,
      rate: it.rate,
      amount: it.amount,
      taxable: it.taxable,
    }));
    const fullTotals = {
      ...totals,
      pos_state_name: isTax ? pos?.name || null : null,
      pos_state_code: isTax ? pos?.code || null : null,
    };

    setSaving(true);
    const { data, error: err } = await supabase
      .from('invoices')
      .insert({
        user_id: session.user.id,
        invoice_date: form.invoice_date,
        buyer,
        trip,
        items: cleanItems,
        totals: fullTotals,
        grand_total: totals.grand_total,
        amount_paid: paid,
        include_duty_slip: form.include_duty_slip,
        booking_id: bookingId,
      })
      .select('id')
      .single();
    setSaving(false);

    if (err) return fail(err.message);
    router.push(`/invoices/${data.id}`);
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-brand">{isTax ? tx("New GST Tax Invoice") : tx("New Trip Bill")}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {isTax
            ? tx("GST invoice from {0} (GSTIN {1}).", [prof.business_name, prof.gstin])
            : tx("Simple bill without GST. To issue GST invoices, mark \"GST registered\" in your business profile.")}
        </p>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {/* Customer */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-slate-800">{tx("Bill to (customer / company)")}</h2>
        {previous.length > 0 && (
          <select className="input" defaultValue="" onChange={(e) => e.target.value !== '' && applyPrevious(Number(e.target.value))}>
            <option value="">{tx("Use a previous customer...")}</option>
            {previous.map((b, i) => (
              <option key={`${b.name}-${i}`} value={i}>{b.name}</option>
            ))}
          </select>
        )}
        <Field label={tx("Name")}><input className="input" value={form.buyer_name} onChange={(e) => set('buyer_name', e.target.value)} placeholder={tx("Company or customer name")} /></Field>
        <Field label={tx("Address")}><textarea rows={2} className="input" value={form.buyer_address} onChange={(e) => set('buyer_address', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("City")}><input className="input" value={form.buyer_city} onChange={(e) => set('buyer_city', e.target.value)} /></Field>
          <Field label={tx("Pincode")}><input className="input" inputMode="numeric" maxLength={6} value={form.buyer_pincode} onChange={(e) => set('buyer_pincode', e.target.value.replace(/\D/g, ''))} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("State")}>
            <select
              className="input"
              value={form.buyer_state_code}
              onChange={(e) => { set('buyer_state_code', e.target.value); set('pos_state_code', e.target.value); }}
            >
              <option value="">{tx("Select...")}</option>
              {INDIAN_STATES.map((s) => (<option key={s.code} value={s.code}>{s.name} ({s.code})</option>))}
            </select>
          </Field>
          <Field label={tx("Customer GSTIN (optional)")}><input className="input uppercase" maxLength={15} value={form.buyer_gstin} onChange={(e) => set('buyer_gstin', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Phone (optional)")}><input className="input" value={form.buyer_phone} onChange={(e) => set('buyer_phone', e.target.value)} /></Field>
          <Field label={tx("Email (optional)")}><input type="email" className="input" value={form.buyer_email} onChange={(e) => set('buyer_email', e.target.value)} /></Field>
        </div>
      </div>

      {/* Trip */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-slate-800">{tx("Trip details")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Invoice date")}><input type="date" className="input" max={todayISO()} value={form.invoice_date} onChange={(e) => set('invoice_date', e.target.value)} /></Field>
          <Field label={tx("Trip type")}>
            <select className="input" value={form.trip_type} onChange={(e) => set('trip_type', e.target.value)}>
              {TRIP_TYPES.map((t) => (<option key={t}>{t}</option>))}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Pickup (from)")}><input className="input" value={form.from} onChange={(e) => set('from', e.target.value)} placeholder={tx("Delhi")} /></Field>
          <Field label={tx("Drop (to)")}><input className="input" value={form.to} onChange={(e) => set('to', e.target.value)} placeholder={tx("Haridwar")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Trip start")}><input type="datetime-local" className="input" value={form.start_at} onChange={(e) => set('start_at', e.target.value)} /></Field>
          <Field label={tx("Trip end")}><input type="datetime-local" className="input" value={form.end_at} onChange={(e) => set('end_at', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Vehicle type")}>
            <input className="input" list="vt-list" value={form.vehicle_type} onChange={(e) => set('vehicle_type', e.target.value)} placeholder={tx("Innova Crysta")} />
            <datalist id="vt-list">{vtypes.map((v) => (<option key={v} value={v} />))}</datalist>
          </Field>
          <Field label={tx("Vehicle number")}><input className="input uppercase" value={form.vehicle_no} onChange={(e) => set('vehicle_no', e.target.value)} placeholder={tx("UK07AB1234")} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx("Driver name")}><input className="input" value={form.driver_name} onChange={(e) => set('driver_name', e.target.value)} /></Field>
          <Field label={tx("Passenger / guest name")}><input className="input" value={form.passenger_name} onChange={(e) => set('passenger_name', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label={tx("Opening km")}><input type="number" min="0" className="input" value={form.open_km} onChange={(e) => set('open_km', e.target.value)} /></Field>
          <Field label={tx("Closing km")}><input type="number" min="0" className="input" value={form.close_km} onChange={(e) => set('close_km', e.target.value)} /></Field>
          <Field label={tx("Total km")}><input className="input" value={totalKm} disabled /></Field>
          <Field label={tx("Days")}><input type="number" min="1" max="60" className="input" value={form.days} onChange={(e) => set('days', e.target.value)} /></Field>
        </div>
        <Field label={tx("Booking / PO reference (optional)")}><input className="input" value={form.booking_ref} onChange={(e) => set('booking_ref', e.target.value)} /></Field>
      </div>

      {/* Charges */}
      <div className="card space-y-3">
        <h2 className="font-semibold text-slate-800">{tx("Charges")}</h2>
        <div className="flex flex-wrap gap-2">
          {QUICK_ITEMS.map((q) => (
            <button key={q.desc} type="button" onClick={() => addItem(q.desc, q.negative)} className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
              + {tx(q.desc)}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {items.map((it, i) => (
            <div key={i} className="rounded-xl border border-slate-200 p-3">
              <input className="input" placeholder={tx("Description")} value={it.desc} onChange={(e) => setItem(i, { desc: e.target.value })} />
              <div className="mt-2 grid grid-cols-3 gap-2">
                <div>
                  <span className="text-xs text-slate-500">{tx("Qty")}</span>
                  <input type="number" step="any" min="0" className="input" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} />
                </div>
                <div>
                  <span className="text-xs text-slate-500">{tx("Rate (Rs.)")}{it.negative ? ' - enter as minus' : ''}</span>
                  <input type="number" step="any" className="input" value={it.rate} onChange={(e) => setItem(i, { rate: e.target.value })} />
                </div>
                <div>
                  <span className="text-xs text-slate-500">{tx("Amount")}</span>
                  <input className="input" disabled value={formatINR(lineAmount(it.qty, it.rate))} />
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between">
                {isTax ? (
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input type="checkbox" checked={it.taxable} onChange={(e) => setItem(i, { taxable: e.target.checked })} />
                    {tx("GST applies to this charge")}</label>
                ) : <span />}
                {items.length > 1 && (
                  <button type="button" onClick={() => removeItem(i)} className="text-xs font-semibold text-red-600">{tx("Remove")}</button>
                )}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => addItem()} className="btn-ghost w-full">{tx("+ Add another charge")}</button>
        {isTax && (
          <p className="text-xs text-slate-500">
            {tx("Toll, parking and permit charges: whether GST applies depends on how they are billed (reimbursement or part of your fare). Confirm with your CA and untick GST for such lines if needed.")}</p>
        )}
      </div>

      {/* Tax */}
      {isTax && (
        <div className="card space-y-3">
          <h2 className="font-semibold text-slate-800">{tx("GST")}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx("GST rate")}>
              <select className="input" value={form.gst_rate} onChange={(e) => set('gst_rate', e.target.value)}>
                {GST_RATES.map((r) => (<option key={r} value={r}>{r}%</option>))}
              </select>
            </Field>
            <Field label={tx("SAC code")}>
              <select className="input" value={form.sac} onChange={(e) => set('sac', e.target.value)}>
                {SAC_OPTIONS.map((s) => (<option key={s.code} value={s.code}>{tx(s.label)}</option>))}
              </select>
            </Field>
          </div>
          <Field label={tx("Place of supply (state)")}>
            <select className="input" value={form.pos_state_code} onChange={(e) => set('pos_state_code', e.target.value)}>
              {INDIAN_STATES.map((s) => (<option key={s.code} value={s.code}>{s.name} ({s.code})</option>))}
            </select>
          </Field>
          <p className="text-xs text-slate-500">
            {totals.tax_type === 'IGST'
              ? tx("Place of supply is in a different state, so IGST is charged.")
              : tx("Same state as you, so CGST + SGST is charged.")}
          </p>
        </div>
      )}

      {/* Summary */}
      <div className="card space-y-2 text-sm">
        {isTax ? (
          <>
            <div className="flex justify-between"><span className="text-slate-500">{tx("Taxable value")}</span><span>{tx("Rs.")}{" "}{formatINR(totals.taxable_value)}</span></div>
            {totals.non_taxable_value !== 0 && (<div className="flex justify-between"><span className="text-slate-500">{tx("Non-taxable")}</span><span>{tx("Rs.")}{" "}{formatINR(totals.non_taxable_value)}</span></div>)}
            {totals.tax_type === 'CGST_SGST' && (<><div className="flex justify-between"><span className="text-slate-500">{tx("CGST @")}{" "}{totals.gst_rate / 2}%</span><span>{tx("Rs.")}{" "}{formatINR(totals.cgst)}</span></div><div className="flex justify-between"><span className="text-slate-500">{tx("SGST @")}{" "}{totals.gst_rate / 2}%</span><span>{tx("Rs.")}{" "}{formatINR(totals.sgst)}</span></div></>)}
            {totals.tax_type === 'IGST' && (<div className="flex justify-between"><span className="text-slate-500">{tx("IGST @")}{" "}{totals.gst_rate}%</span><span>{tx("Rs.")}{" "}{formatINR(totals.igst)}</span></div>)}
          </>
        ) : (
          <div className="flex justify-between"><span className="text-slate-500">{tx("Sub total")}</span><span>{tx("Rs.")}{" "}{formatINR(totals.subtotal)}</span></div>
        )}
        {totals.round_off !== 0 && (<div className="flex justify-between"><span className="text-slate-500">{tx("Round off")}</span><span>{tx("Rs.")}{" "}{formatINR(totals.round_off)}</span></div>)}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-brand"><span>{tx("Total")}</span><span>{tx("Rs.")}{" "}{formatINR(totals.grand_total)}</span></div>

        <div className="grid grid-cols-2 gap-3 pt-2">
          <Field label={tx("Advance / amount received (optional)")}>
            <input type="number" min="0" step="any" className="input" value={form.amount_paid} onChange={(e) => set('amount_paid', e.target.value)} />
          </Field>
          <label className="flex items-end gap-2 pb-2 text-xs text-slate-600">
            <input type="checkbox" checked={form.include_duty_slip} onChange={(e) => set('include_duty_slip', e.target.checked)} />
            {tx("Include duty slip page in the PDF")}</label>
        </div>
        <p className="text-xs text-slate-500">
          {tx("Once issued, an invoice cannot be edited (as per GST practice). You can cancel it and use Duplicate to correct mistakes.")}</p>
      </div>

      <button type="submit" disabled={saving} className="btn-primary w-full">
        {saving ? tx("Creating...") : isTax ? tx("Create tax invoice") : tx("Create trip bill")}
      </button>
    </form>
  );
}
