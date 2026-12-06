'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n/provider';

const TILES = [
  { href: '/invoices/new', icon: '🧾', label: 'Trip Bill' },
  { href: '/commissions', icon: '💰', label: 'Commission' },
  { href: '/terms', icon: '📋', label: 'Rules' },
];

export default function ShortcutTiles() {
  const tx = useT();
  return (
    <div className="grid grid-cols-3 gap-3">
      {TILES.map((t) => (
        <Link key={t.href} href={t.href} className="rounded-3xl bg-white px-2 py-3 text-center shadow-[0_2px_10px_rgba(11,58,143,0.08)]">
          <span className="block text-2xl">{t.icon}</span>
          <span className="mt-1 block text-xs font-semibold text-slate-700">{tx(t.label)}</span>
        </Link>
      ))}
    </div>
  );
}
