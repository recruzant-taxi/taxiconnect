'use client';

import { formatINR, stateByCode } from '@/lib/invoiceCalc';
import { useT } from '@/lib/i18n/provider';

function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

export function StatusChips({ invoice }) {
  const tx = useT();
  const cancelled = invoice.status === 'cancelled';
  const paid = Number(invoice.amount_paid || 0);
  const total = Number(invoice.grand_total || 0);
  let pay = { text: tx("Payment due"), cls: 'bg-red-100 text-red-800' };
  if (total > 0 && paid >= total) pay = { text: tx("Paid"), cls: 'bg-green-100 text-green-800' };
  else if (paid > 0) pay = { text: tx("Part paid"), cls: 'bg-amber-100 text-amber-800' };

  return (
    <div className="flex flex-wrap gap-2 text-xs font-semibold">
      <span className="rounded-full bg-brand-light px-3 py-1 text-brand">
        {invoice.doc_type === 'tax_invoice' ? tx("GST Tax Invoice") : tx("Trip Bill (Non-GST)")}
      </span>
      {cancelled ? (
        <span className="rounded-full bg-red-100 px-3 py-1 text-red-800">{tx("Cancelled")}</span>
      ) : (
        <span className={`rounded-full px-3 py-1 ${pay.cls}`}>{tx(pay.text)}</span>
      )}
    </div>
  );
}

export default function InvoiceSummary({ invoice }) {
  const tx = useT();
  const t = invoice.totals || {};
  const trip = invoice.trip || {};
  const buyer = invoice.buyer || {};
  const seller = invoice.seller || {};
  const isTax = invoice.doc_type === 'tax_invoice';
  const paid = Number(invoice.amount_paid || 0);
  const balance = Math.max(Number(invoice.grand_total) - paid, 0);
  const pos = t.pos_state_code ? stateByCode(t.pos_state_code) : null;

  return (
    <div className="card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">{isTax ? tx("Tax Invoice") : tx("Trip Bill")}</p>
          <h1 className="text-xl font-bold text-brand">{invoice.invoice_no}</h1>
          <p className="text-sm text-slate-500">{tx("Date:")}{" "}{fmtDate(invoice.invoice_date)}</p>
        </div>
        <StatusChips invoice={invoice} />
      </div>

      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold text-slate-400">{tx("FROM")}</p>
          <p className="font-semibold text-slate-800">{seller.business_name}</p>
          {seller.gstin && <p className="text-slate-500">{tx("GSTIN:")}{" "}{seller.gstin}</p>}
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-400">{tx("BILL TO")}</p>
          <p className="font-semibold text-slate-800">{buyer.name}</p>
          {buyer.gstin && <p className="text-slate-500">{tx("GSTIN:")}{" "}{buyer.gstin}</p>}
        </div>
      </div>

      {(trip.from || trip.to) && (
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-slate-800">{trip.from} {" "}{tx("to")}{" "}{trip.to}</span>
          {trip.vehicle_type ? ` · ${trip.vehicle_type}` : ''}
          {trip.vehicle_no ? ` · ${trip.vehicle_no}` : ''}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">{tx("Description")}</th>
              <th className="py-1.5 px-2 text-right font-semibold">{tx("Qty")}</th>
              <th className="py-1.5 px-2 text-right font-semibold">{tx("Rate")}</th>
              <th className="py-1.5 pl-2 text-right font-semibold">{tx("Amount")}</th>
            </tr>
          </thead>
          <tbody>
            {(invoice.items || []).map((it, i) => (
              <tr key={i} className="border-b border-slate-100 align-top">
                <td className="py-1.5 pr-2">
                  {tx(it.desc)}
                  {isTax && it.taxable === false && <span className="block text-xs text-slate-400">{tx("non-taxable")}</span>}
                </td>
                <td className="py-1.5 px-2 text-right">{it.qty}</td>
                <td className="py-1.5 px-2 text-right">{formatINR(it.rate)}</td>
                <td className="py-1.5 pl-2 text-right">{formatINR(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ml-auto max-w-xs space-y-1 text-sm">
        {isTax ? (
          <>
            <div className="flex justify-between"><span className="text-slate-500">{tx("Taxable value")}</span><span>{formatINR(t.taxable_value)}</span></div>
            {Number(t.non_taxable_value) !== 0 && (
              <div className="flex justify-between"><span className="text-slate-500">{tx("Non-taxable")}</span><span>{formatINR(t.non_taxable_value)}</span></div>
            )}
            {t.tax_type === 'CGST_SGST' && (
              <>
                <div className="flex justify-between"><span className="text-slate-500">{tx("CGST @")}{" "}{t.gst_rate / 2}%</span><span>{formatINR(t.cgst)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">{tx("SGST @")}{" "}{t.gst_rate / 2}%</span><span>{formatINR(t.sgst)}</span></div>
              </>
            )}
            {t.tax_type === 'IGST' && (
              <div className="flex justify-between"><span className="text-slate-500">{tx("IGST @")}{" "}{t.gst_rate}%</span><span>{formatINR(t.igst)}</span></div>
            )}
            {pos && <p className="text-xs text-slate-400">{tx("Place of supply:")}{" "}{pos.name} ({pos.code})</p>}
          </>
        ) : (
          <div className="flex justify-between"><span className="text-slate-500">{tx("Sub total")}</span><span>{formatINR(t.subtotal)}</span></div>
        )}
        {Number(t.round_off) !== 0 && (
          <div className="flex justify-between"><span className="text-slate-500">{tx("Round off")}</span><span>{formatINR(t.round_off)}</span></div>
        )}
        <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold text-brand">
          <span>{tx("Total (Rs.)")}</span><span>{formatINR(invoice.grand_total)}</span>
        </div>
        {paid > 0 && (
          <>
            <div className="flex justify-between"><span className="text-slate-500">{tx("Received")}</span><span>{formatINR(paid)}</span></div>
            <div className="flex justify-between font-semibold"><span>{tx("Balance due")}</span><span>{formatINR(balance)}</span></div>
          </>
        )}
      </div>
    </div>
  );
}
