'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n/provider';

const OPTIONS = [
  { href: '/bookings/new', icon: '🚖', label: 'Booking post', hint: 'Customer ki booking daalein', cls: 'bg-accent text-brand-dark' },
  { href: '/availability/new', icon: '📍', label: 'Khali gaadi', hint: 'Apni khali gaadi post karein', cls: 'bg-brand text-white' },
  { href: '/invoices/new', icon: '🧾', label: 'Invoice', hint: 'Trip bill ya GST invoice banayein', cls: 'bg-white text-slate-800 ring-1 ring-slate-200' },
];

// + button dabane par neeche se khulne wali sheet: teeno option sabke liye
export default function PostSheet({ open, onClose }) {
  const tx = useT();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40" onClick={onClose}>
      <div
        className="mx-auto w-full max-w-3xl rounded-t-3xl bg-white px-5 pb-8 pt-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={tx("Naya post")}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800">{tx("Kya banana hai?")}</h2>
          <button onClick={onClose} aria-label={tx("Band karein")} className="rounded-full px-2 py-1 text-xl text-slate-500">
            ×
          </button>
        </div>
        <div className="mt-4 grid gap-3">
          {OPTIONS.map((o) => (
            <Link key={o.href} href={o.href} onClick={onClose} className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 ${o.cls}`}>
              <span className="text-2xl" aria-hidden="true">{o.icon}</span>
              <span>
                <span className="block text-base font-bold">{tx(o.label)}</span>
                <span className="block text-xs opacity-80">{tx(o.hint)}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
