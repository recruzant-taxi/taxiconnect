'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatINR } from '@/lib/invoiceCalc';
import { StatusChips } from '@/components/InvoiceSummary';
import { useT } from '@/lib/i18n/provider';

export default function InvoicesPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const [rows, setRows] = useState(undefined);
  const [hasProfile, setHasProfile] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    Promise.all([
      supabase
        .from('invoices')
        .select('id, invoice_no, invoice_date, doc_type, status, amount_paid, grand_total, buyer, trip')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('invoice_profiles').select('user_id').eq('user_id', session.user.id).maybeSingle(),
    ]).then(([inv, prof]) => {
      if (inv.error) setError(inv.error.message);
      setRows(inv.data || []);
      setHasProfile(Boolean(prof.data));
    });
  }, [session]);

  if (session === undefined || (session && (rows === undefined || hasProfile === undefined))) {
    return <p className="py-10 text-center text-slate-500">{tx("Loading...")}</p>;
  }
  if (!session) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">{tx("Invoices and bills")}</h1>
        <div className="flex gap-2">
          <Link href="/invoices/profile" className="btn-ghost">{tx("Business profile")}</Link>
          <Link href={hasProfile ? '/invoices/new' : '/invoices/profile'} className="btn-accent">{tx("+ New")}</Link>
        </div>
      </div>

      {!hasProfile && (
        <div className="card border-accent bg-yellow-50 text-sm text-slate-700">
          <p className="font-semibold text-slate-800">{tx("Free taxi invoice maker")}</p>
          <p className="mt-1">
            {tx("Create GST invoices or simple trip bills in English, merge duty slip and toll receipts into one PDF, and share it on WhatsApp. First, set up your business profile (one time).")}</p>
          <Link href="/invoices/profile" className="btn-primary mt-3">{tx("Set up business profile")}</Link>
        </div>
      )}

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {rows.length === 0 ? (
        hasProfile && <div className="card text-center text-sm text-slate-500">{tx("No invoices yet. Create your first one.")}</div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Link key={r.id} href={`/invoices/${r.id}`} className="card block hover:border-brand">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800">{r.invoice_no}</p>
                  <p className="truncate text-sm text-slate-600">{r.buyer?.name}</p>
                  <p className="truncate text-xs text-slate-400">
                    {r.trip?.from && r.trip?.to ? tx("{0} to {1} · ", [r.trip.from, r.trip.to]) : ''}{r.invoice_date}
                  </p>
                </div>
                <p className="shrink-0 text-lg font-bold text-slate-900">{tx("Rs.")}{" "}{formatINR(r.grand_total)}</p>
              </div>
              <div className="mt-2"><StatusChips invoice={r} /></div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
