'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { downloadBytes } from '@/lib/fileTools';
import InvoiceSummary from '@/components/InvoiceSummary';

export default function PublicBillPage() {
  const { token } = useParams();
  const [inv, setInv] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    supabase.rpc('get_public_invoice', { p_token: token }).then(({ data, error: err }) => {
      if (err) setError(err.message);
      setInv(data || null);
    });
  }, [token]);

  async function download() {
    setBusy(true);
    setError('');
    try {
      const { generateMergedPdf, pdfFileName } = await import('@/lib/invoicePdf');
      const bytes = await generateMergedPdf({ invoice: inv, includeDutySlip: inv.include_duty_slip, attachments: [] });
      downloadBytes(bytes, pdfFileName(inv));
    } catch (e) {
      setError(e.message || 'Could not create the PDF.');
    }
    setBusy(false);
  }

  if (inv === undefined) return <p className="py-10 text-center text-slate-500">Loading...</p>;
  if (!inv) {
    return (
      <div className="card text-sm text-slate-700">
        This invoice link is not valid.
        {error && <span className="block text-red-700">{error}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <InvoiceSummary invoice={inv} />
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button onClick={download} disabled={busy} className="btn-primary w-full">
        {busy ? 'Preparing PDF...' : 'Download PDF'}
      </button>

      <div className="card bg-brand-light text-center text-sm text-slate-700">
        <p className="font-semibold text-brand">Made with TaxiConnect India</p>
        <p className="mt-1">Taxi operator, driver or travel agent? Create GST invoices and trip bills for free, in English, and merge duty slips and toll receipts into one PDF.</p>
        <Link href="/login?mode=signup" className="btn-accent mt-3">Create your free account</Link>
      </div>
    </div>
  );
}
