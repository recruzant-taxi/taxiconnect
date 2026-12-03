'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { VEHICLE_ROLES } from '@/lib/labels';

const linkClass = 'rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100';

export default function Navbar() {
  const session = useSession();
  const { profile } = useProfile(session);
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut();
    router.push('/');
  }

  const isVehicleRole = profile && VEHICLE_ROLES.includes(profile.role);
  const isAdmin = profile && profile.role === 'admin';

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-brand">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-base">
            🚖
          </span>
          <span>TaxiConnect India</span>
        </Link>

        <nav className="flex flex-wrap items-center gap-1 text-sm">
          {session ? (
            <>
              <Link href="/dashboard" className={linkClass}>Home</Link>
              {isAdmin && <Link href="/admin" className={`${linkClass} font-semibold text-brand`}>Admin</Link>}
              <Link href="/invoices" className={linkClass}>Invoices</Link>
              {isVehicleRole && <Link href="/vehicles" className={linkClass}>Gaadiyan</Link>}
              <Link href="/bookings" className={linkClass}>Bookings</Link>
              <Link href="/availability" className={linkClass}>Khali Gaadi</Link>
              <Link href="/messages" className={linkClass}>Chat</Link>
              <Link href="/profile" className={linkClass}>Profile</Link>
              <button onClick={logout} className="rounded-lg px-2.5 py-1.5 text-slate-500 hover:bg-slate-100">
                Logout
              </button>
            </>
          ) : (
            <Link href="/login" className="btn-primary">
              Login
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
