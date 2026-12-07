'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { UUID_RE } from '@/lib/labels';
import { ATTACHMENT_LABELS, formatINR, isLatinText } from '@/lib/invoiceCalc';
import { imageToJpegBlob, downloadBytes, sharePdf, whatsappShareLink } from '@/lib/fileTools';
import InvoiceSummary from '@/components/InvoiceSummary';
import { useT } from '@/lib/i18n/provider';

const MAX_FILE_MB = 8;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export default function InvoiceDetailPage() {
  const tx = useT();
  const { id } = useParams();
  const router = useRouter();
  const session = useSession();

  const [inv, setInv] = useState(undefined);
  const [selected, setSelected] = useState({});
  const [paidInput, setPaidInput] = useState('');
  const [label, setLabel] = useState(ATTACHMENT_LABELS[0]);
  const [customLabel, setCustomLabel] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [fileKey, setFileKey] = useState(0);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session || !id) return;
    if (!UUID_RE.test(id)) return setInv({ notFound: true });
    const { data, error } = await supabase.from('invoices').select('*').eq('id', id).maybeSingle();
    if (error) return setInv({ error: error.message });
    if (!data) return setInv({ notFound: true });
    setInv(data);
    setPaidInput(String(Number(data.amount_paid || 0) || ''));
  }, [session, id]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && inv === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Loading...")}</p>;
  }
  if (!session) return null;
  if (inv.error) return <div className="card text-sm text-red-700">{inv.error}</div>;
  if (inv.notFound) {
    return (
      <div className="card space-y-3 text-sm text-slate-700">
        <p>{tx("This invoice was not found.")}</p>
        <Link href="/invoices" className="btn-primary">{tx("Back to invoices")}</Link>
      </div>
    );
  }

  const attachments = Array.isArray(inv.attachments) ? inv.attachments : [];
  const cancelled = inv.status === 'cancelled';
  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/bill/${inv.share_token}` : '';
  const kindName = inv.doc_type === 'tax_invoice' ? 'Tax Invoice' : 'Trip Bill';

  async function updateInvoice(patch, okText) {
    const { error } = await supabase.from('invoices').update(patch).eq('id', inv.id);
    if (error) {
      setMsg({ type: 'err', text: error.message });
      return false;
    }
    if (okText) setMsg({ type: 'ok', text: okText });
    await load();
    return true;
  }

  async function savePayment(amount) {
    const n = Number(amount);
    if (Number.isNaN(n) || n < 0) return setMsg({ type: 'err', text: tx("Enter a valid amount.") });
    if (n > Number(inv.grand_total)) return setMsg({ type: 'err', text: tx("Amount cannot be more than the invoice total.") });
    setBusy('pay');
    try {
      await updateInvoice({ amount_paid: n }, 'Payment updated.');
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Could not update payment.") });
    } finally {
      setBusy('');
    }
  }

  async function cancelInvoice() {
    if (!window.confirm(tx("Cancel this invoice? It will stay in your records marked as CANCELLED."))) return;
    setBusy('cancel');
    try {
      await updateInvoice({ status: 'cancelled' }, 'Invoice cancelled.');
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Could not cancel invoice.") });
    } finally {
      setBusy('');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setMsg({ type: 'ok', text: tx("Link copied.") });
    } catch {
      window.prompt('Copy this link:', shareUrl);
    }
  }

  async function addDocument(file) {
    if (!file) return;
    setMsg(null);
    const finalLabel = (customLabel.trim() || label).slice(0, 60);
    if (!isLatinText(finalLabel)) return setMsg({ type: 'err', text: tx("Document label must use English letters.") });
    if (!ALLOWED.includes(file.type)) return setMsg({ type: 'err', text: tx("Upload a JPG, PNG, WEBP or PDF file.") });
    if (file.size > MAX_FILE_MB * 1024 * 1024) return setMsg({ type: 'err', text: tx("File must be smaller than {0} MB.", [MAX_FILE_MB]) });
    if (attachments.length >= 12) return setMsg({ type: 'err', text: tx("You can attach up to 12 documents.") });

    setBusy('upload');
    try {
      const isPdf = file.type === 'application/pdf';
      const body = isPdf ? file : await imageToJpegBlob(file);
      const path = `${session.user.id}/${inv.id}/${Date.now()}-${Math.floor(Math.random() * 1000)}.${isPdf ? 'pdf' : 'jpg'}`;
      const { error: upErr } = await supabase.storage
        .from('invoice-docs')
        .upload(path, body, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' });
      if (upErr) throw upErr;

      const next = [...attachments, { id: path, label: finalLabel, path, kind: isPdf ? 'pdf' : 'image' }];
      const ok = await updateInvoice({ attachments: next }, 'Document added.');
      if (!ok) await supabase.storage.from('invoice-docs').remove([path]);
      setCustomLabel('');
      setFileKey((k) => k + 1);
    } catch (e) {
      setMsg({ type: 'err', text: e.message || tx("Upload failed.") });
    } finally {
      setBusy('');
    }
  }

  async function removeDocument(att) {
    if (!window.confirm(tx("Remove \"{0}\"?", [att.label]))) return;
    setBusy('remove');
    try {
      const next = attachments.filter((a) => a.path !== att.path);
      const ok = await updateInvoice({ attachments: next }, 'Document removed.');
      if (ok) {
        const { error } = await supabase.storage.from('invoice-docs').remove([att.path]);
        if (error) setMsg({ type: 'err', text: error.message });
      }
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Could not remove document.") });
    } finally {
      setBusy('');
    }
  }

  async function moveDocument(index, dir) {
    const j = index + dir;
    if (j < 0 || j >= attachments.length) return;
    const next = [...attachments];
    [next[index], next[j]] = [next[j], next[index]];
    try {
      await updateInvoice({ attachments: next });
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Could not reorder documents.") });
    }
  }

  async function buildPdf() {
    const chosen = attachments.filter((a) => selected[a.path] !== false);
    const loaded = [];
    for (const a of chosen) {
      const { data, error } = await supabase.storage.from('invoice-docs').download(a.path);
      if (error) throw new Error(tx("Could not load \"{0}\": {1}", [a.label, error.message]));
      loaded.push({ label: a.label, kind: a.kind, bytes: new Uint8Array(await data.arrayBuffer()) });
    }
    const { generateMergedPdf, pdfFileName } = await import('@/lib/invoicePdf');
    const bytes = await generateMergedPdf({ invoice: inv, includeDutySlip: inv.include_duty_slip, attachments: loaded });
    return { bytes, name: pdfFileName(inv) };
  }

  async function downloadPdf() {
    setBusy('pdf');
    setMsg(null);
    try {
      const { bytes, name } = await buildPdf();
      downloadBytes(bytes, name);
    } catch (e) {
      setMsg({ type: 'err', text: e.message || tx("Could not create the PDF.") });
    } finally {
      setBusy('');
    }
  }

  async function shareMergedPdf() {
    setBusy('share');
    setMsg(null);
    try {
      const { bytes, name } = await buildPdf();
      const result = await sharePdf(bytes, name, `${kindName} ${inv.invoice_no}`, `${kindName} ${inv.invoice_no} from ${inv.seller?.business_name || ''}`);
      if (result === 'downloaded') setMsg({ type: 'ok', text: tx("PDF downloaded. You can attach it in WhatsApp or email.") });
    } catch (e) {
      setMsg({ type: 'err', text: e.message || tx("Could not create the PDF.") });
    } finally {
      setBusy('');
    }
  }

  const waText = `${kindName} ${inv.invoice_no} from ${inv.seller?.business_name || ''}\nAmount: Rs. ${formatINR(inv.grand_total)}\nView / download: ${shareUrl}`;

  return (
    <div className="space-y-4">
      <Link href="/invoices" className="text-sm text-brand">{tx("← All invoices")}</Link>

      <InvoiceSummary invoice={inv} />

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {tx(msg.text)}
        </p>
      )}

      {/* PDF + merge */}
      <div className="card space-y-4">
        <div>
          <h2 className="font-semibold text-slate-800">{tx("PDF and supporting documents")}</h2>
          <p className="text-xs text-slate-500">
            {tx("Tick what you want in the final PDF. The invoice is always first, then the documents in the order below.")}</p>
        </div>

        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
            <input type="checkbox" checked disabled />
            <span className="flex-1 font-medium">{kindName} {inv.invoice_no}</span>
          </li>
          <li className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
            <input
              type="checkbox"
              checked={inv.include_duty_slip}
              onChange={(e) => updateInvoice({ include_duty_slip: e.target.checked })}
            />
            <span className="flex-1">
              <span className="font-medium">{tx("Duty slip / trip sheet")}</span>
              <span className="block text-xs text-slate-500">{tx("Made automatically from the trip details")}</span>
            </span>
          </li>
          {attachments.map((a, i) => (
            <li key={a.path} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
              <input
                type="checkbox"
                checked={selected[a.path] !== false}
                onChange={(e) => setSelected((s) => ({ ...s, [a.path]: e.target.checked }))}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{tx(a.label)}</span>
                <span className="text-xs text-slate-500">{a.kind === 'pdf' ? tx("PDF") : tx("Photo")} {" "}{tx("· Annexure")}{" "}{i + 1}</span>
              </span>
              <button type="button" onClick={() => moveDocument(i, -1)} disabled={i === 0} className="px-1 text-slate-500 disabled:opacity-30" aria-label={tx("Move up")}>↑</button>
              <button type="button" onClick={() => moveDocument(i, 1)} disabled={i === attachments.length - 1} className="px-1 text-slate-500 disabled:opacity-30" aria-label={tx("Move down")}>↓</button>
              <button type="button" onClick={() => removeDocument(a)} className="px-1 text-xs font-semibold text-red-600">{tx("Remove")}</button>
            </li>
          ))}
        </ul>

        <div className="rounded-xl bg-slate-50 p-3">
          <p className="mb-2 text-sm font-medium text-slate-700">{tx("Add a document (toll slip, parking, permit...)")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <select className="input" value={label} onChange={(e) => setLabel(e.target.value)}>
              {ATTACHMENT_LABELS.map((l) => (<option key={l}>{l}</option>))}
            </select>
            <input className="input" placeholder={tx("Or custom label (optional)")} value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} />
          </div>
          <input
            key={fileKey}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            disabled={busy === 'upload'}
            onChange={(e) => { addDocument(e.target.files?.[0]); }}
            className="mt-2 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand"
          />
          {busy === 'upload' && <p className="mt-1 text-xs text-slate-500">{tx("Uploading...")}</p>}
          <p className="mt-1 text-xs text-slate-500">{tx("Photos are shrunk automatically. Maximum")}{" "}{MAX_FILE_MB} {" "}{tx("MB per file.")}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={downloadPdf} disabled={busy === 'pdf' || busy === 'share'} className="btn-primary">
            {busy === 'pdf' ? tx("Preparing PDF...") : tx("Download merged PDF")}
          </button>
          <button onClick={shareMergedPdf} disabled={busy === 'pdf' || busy === 'share'} className="btn-accent">
            {busy === 'share' ? tx("Preparing...") : tx("Share PDF")}
          </button>
        </div>
      </div>

      {/* Payment */}
      {!cancelled && (
        <div className="card space-y-3">
          <h2 className="font-semibold text-slate-800">{tx("Payment received")}</h2>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[140px] flex-1">
              <label className="label" htmlFor="paid">{tx("Amount received (Rs.)")}</label>
              <input id="paid" type="number" min="0" step="any" className="input" value={paidInput} onChange={(e) => setPaidInput(e.target.value)} />
            </div>
            <button onClick={() => savePayment(paidInput === '' ? 0 : paidInput)} disabled={busy === 'pay'} className="btn-primary">{tx("Save")}</button>
            <button onClick={() => savePayment(inv.grand_total)} disabled={busy === 'pay'} className="btn-ghost">{tx("Mark fully paid")}</button>
          </div>
        </div>
      )}

      {/* Share link */}
      <div className="card space-y-3">
        <div>
          <h2 className="font-semibold text-slate-800">{tx("Customer link")}</h2>
          <p className="text-xs text-slate-500">
            {tx("Anyone with this link can view and download the invoice (and duty slip). Your uploaded documents stay private; use \"Share PDF\" above to send them.")}</p>
        </div>
        <input className="input" readOnly value={shareUrl} onFocus={(e) => e.target.select()} />
        <div className="flex flex-wrap gap-2">
          <button onClick={copyLink} className="btn-ghost">{tx("Copy link")}</button>
          <a href={whatsappShareLink(waText)} target="_blank" rel="noreferrer" className="btn-primary">{tx("Send on WhatsApp")}</a>
        </div>
      </div>

      {/* Other actions */}
      <div className="flex flex-wrap gap-2">
        <Link href={`/invoices/new?copy=${inv.id}`} className="btn-ghost">{tx("Duplicate as new")}</Link>
        {!cancelled && (
          <button onClick={cancelInvoice} disabled={busy === 'cancel'} className="btn-ghost text-red-600">{tx("Cancel invoice")}</button>
        )}
      </div>
    </div>
  );
}
