'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, VEHICLE_ROLES } from '@/lib/labels';
import PostSheet from '@/components/PostSheet';

const HIDE_ON = ['/', '/login', '/terms', '/privacy'];

function Icon({ name }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };
  const paths = {
    market: <><path d="M3 10l1.5-5h15L21 10" /><path d="M4 10v9h16v-9" /><path d="M9 19v-5h6v5" /></>,
    bookings: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 9h6M9 13h6M9 17h3" /></>,
    chat: <path d="M4 5h16v11H9l-5 4z" />,
    profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  };
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...p}>{paths[name]}</svg>;
}

export default function BottomNav() {
  const pathname = usePathname() || '/';
  const session = useSession();
  const { profile } = useProfile(session);
  const [sheet, setSheet] = useState(false);

  if (!session || HIDE_ON.includes(pathname) || pathname.startsWith('/bill')) return null;

  const isVehicle = profile && VEHICLE_ROLES.includes(profile.role);
  const isAgent = profile && BOOKING_ROLES.includes(profile.role);
  const marketHref = isVehicle ? '/bookings' : '/availability';

  const items = [
    { key: 'market', label: 'Market', href: marketHref, icon: 'market',
      on: pathname === '/bookings' || pathname.startsWith('/availability') },
    { key: 'my', label: 'My Bookings', href: '/my-bookings', icon: 'bookings',
      on: pathname.startsWith('/my-bookings') || (pathname.startsWith('/bookings/') && pathname !== '/bookings/new') },
    { key: 'plus' },
    { key: 'chat', label: 'Chat', href: '/messages', icon: 'chat', on: pathname.startsWith('/messages') },
    { key: 'profile', label: 'Profile', href: '/account', icon: 'profile',
      on: ['/account', '/profile', '/vehicles', '/subscription', '/payout', '/commissions', '/invoices', '/admin', '/dashboard']
        .some((x) => pathname.startsWith(x)) },
  ];

  return (
    <>
      <PostSheet open={sheet} onClose={() => setSheet(false)} canBooking={Boolean(isAgent)} canFreeVehicle={Boolean(isVehicle)} />
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-100 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgba(11,58,143,0.08)]">
        <ul className="mx-auto flex max-w-3xl items-end justify-around px-2">
          {items.map((it) =>
            it.key === 'plus' ? (
              <li key="plus" className="-mt-5">
                <button
                  onClick={() => setSheet(true)}
                  aria-label="Naya post"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-brand text-3xl font-light text-accent shadow-lg ring-4 ring-white"
                >
                  +
                </button>
              </li>
            ) : (
              <li key={it.key} className="flex-1">
                <Link
                  href={it.href}
                  className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${it.on ? 'text-brand' : 'text-slate-400'}`}
                >
                  <span className={`rounded-full px-4 py-0.5 ${it.on ? 'bg-accent' : ''}`}><Icon name={it.icon} /></span>
                  {it.label}
                </Link>
              </li>
            )
          )}
        </ul>
      </nav>
    </>
  );
}
