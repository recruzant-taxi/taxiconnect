'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import NotificationBell from '@/components/NotificationBell';
import LanguageSelect from '@/components/LanguageSelect';
import { useT } from '@/lib/i18n/provider';

export default function Navbar() {
  const tx = useT();
  const session = useSession();
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut();
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-20 bg-white/95 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2 font-bold text-brand">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-base">🚖</span>
          <span>{tx("TaxiConnect")}</span>
        </Link>
        {session ? (
          <div className="flex items-center gap-2">
            <NotificationBell userId={session.user.id} />
            <button
              onClick={logout}
              className="rounded-full bg-surface px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200"
            >
              {tx("Logout")}</button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <LanguageSelect />
            <Link href="/login" className="btn-primary">{tx("Login")}</Link>
          </div>
        )}
      </div>
    </header>
  );
}
