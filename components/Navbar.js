'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';

export default function Navbar() {
  const session = useSession();
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut();
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold text-brand">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-base">
            🚖
          </span>
          <span>TaxiConnect India</span>
        </Link>

        <nav className="flex items-center gap-2 text-sm">
          {session ? (
            <>
              <Link href="/dashboard" className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100">
                Home
              </Link>
              <Link href="/profile" className="rounded-lg px-3 py-1.5 text-slate-700 hover:bg-slate-100">
                Profile
              </Link>
              <button onClick={logout} className="rounded-lg px-3 py-1.5 text-slate-500 hover:bg-slate-100">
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
