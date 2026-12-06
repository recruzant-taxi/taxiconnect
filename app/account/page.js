'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, KYC_LABELS, ROLE_LABELS, VEHICLE_ROLES } from '@/lib/labels';
import InstallPrompt from '@/components/InstallPrompt';
import { useT, useLang } from '@/lib/i18n/provider';
import { LANGS } from '@/lib/i18n';
import LanguageChooser from '@/components/LanguageChooser';

const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d).getTime() - Date.now()) / 86400000));

function Row({ href, icon, label }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 border-b border-dashed border-slate-200 py-3 text-sm font-medium text-slate-800 last:border-0">
        <span className="w-6 text-center text-lg" aria-hidden="true">{icon}</span>
        <span className="flex-1">{label}</span>
        <span className="text-accent-dark">›</span>
      </Link>
    </li>
  );
}

function LanguageRow() {
  const tx = useT();
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const name = (LANGS.find((l) => l.code === lang) || LANGS[0]).label;
  return (
    <li className="border-b border-dashed border-slate-200 last:border-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-3 text-left text-sm font-medium text-slate-800"
      >
        <span className="w-6 text-center text-lg" aria-hidden="true">🌐</span>
        <span className="flex-1">{tx("Language")}</span>
        <span className="text-slate-500">{name}</span>
        <span className="text-accent-dark">{open ? '⌄' : '›'}</span>
      </button>
      {open && (
        <div className="pb-3">
          <LanguageChooser />
        </div>
      )}
    </li>
  );
}

export default function AccountPage() {
  const tx = useT();
  const router = useRouter();
  const session = useSession();
  const { profile, error } = useProfile(session);
  const [sub, setSub] = useState(undefined);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    if (!session) return;
    supabase
      .from('subscriptions')
      .select('status, trial_end, current_period_end')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setSub(data ?? null));
  }, [session]);

  async function logout() {
    await supabase.auth.signOut();
    router.push('/');
  }

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;
  if (error) return <div className="card text-sm text-red-700">{tx("Profile load nahi hui:")}{" "}{error}</div>;
  if (!profile) return <div className="card text-sm text-slate-700">{tx("Profile abhi ban rahi hai. Thodi der baad refresh karein.")}</div>;

  const isAdmin = profile.role === 'admin';
  const isVehicle = VEHICLE_ROLES.includes(profile.role);
  const isAgent = BOOKING_ROLES.includes(profile.role);
  const kyc = KYC_LABELS[profile.kyc_status] || KYC_LABELS.pending;

  let plan = tx('Plan dekhein');
  if (isAdmin) plan = tx('Admin account');
  else if (profile.kyc_status !== 'approved') plan = tx('KYC ke baad free trial');
  else if (sub && sub.status === 'trial' && new Date(sub.trial_end) > new Date()) plan = tx('Free trial: {0} din baaki', [daysLeft(sub.trial_end)]);
  else if (sub && sub.status === 'active' && new Date(sub.current_period_end) > new Date()) plan = tx('Monthly plan: {0} din baaki', [daysLeft(sub.current_period_end)]);
  else if (sub !== undefined) plan = tx('Trial ya plan khatam');

  return (
    <div className="space-y-4">
      <div className="card text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand text-3xl font-bold text-accent">
          {(profile.full_name || '?').trim().charAt(0).toUpperCase()}
        </div>
        <h1 className="mt-3 text-xl font-bold text-slate-800">{profile.full_name || tx("Aapka naam")}</h1>
        {profile.city && <p className="text-sm text-slate-500">{profile.city}</p>}
        <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">{tx(ROLE_LABELS[profile.role])}</span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{tx(kyc.text)}</span>
        </div>
      </div>

      {!isAdmin && (
        <Link href="/subscription" className="flex items-center justify-between rounded-3xl bg-accent px-5 py-4 text-brand-dark shadow-[0_2px_10px_rgba(11,58,143,0.08)]">
          <span className="font-bold">{tx("Subscription")}</span>
          <span className="text-sm font-semibold">{plan}</span>
        </Link>
      )}

      <InstallPrompt />

      <div className="card py-2">
        <h2 className="pt-2 text-sm font-bold text-slate-500">{tx("Account")}</h2>
        <ul>
          <Row href="/profile" icon="👤" label={tx("Personal Information")} />
          {!isAdmin && <Row href="/subscription" icon="⭐" label={tx("Plan aur payment")} />}
          <Row href="/vehicles" icon="🚗" label={tx("Meri gaadiyan")} />
          <Row href="/availability/new" icon="📍" label={tx("Khali gaadi post karo")} />
          {!isAdmin && <Row href="/commissions" icon="💰" label={tx("Commission")} />}
          {!isAdmin && <Row href="/payout" icon="💳" label={tx("Payment account (commission ke liye)")} />}
          <Row href="/documents" icon="📄" label={tx("Documents aur renewal")} />
          <Row href="/notifications" icon="🔔" label={tx("Notifications")} />
          <Row href="/invoices" icon="🧾" label={tx("Invoices aur Trip Bill")} />
          <Row href="/dashboard" icon="🏠" label={tx("Dashboard")} />
          {isAdmin && <Row href="/admin" icon="🛠️" label={tx("Admin panel")} />}
        </ul>
      </div>

      <div className="card py-2">
        <h2 className="pt-2 text-sm font-bold text-slate-500">{tx("General")}</h2>
        <ul>
          <LanguageRow />
          <Row href="/terms" icon="📋" label={tx("Terms aur Rules")} />
          <Row href="/privacy" icon="🔒" label={tx("Privacy Policy")} />
        </ul>
      </div>

      <button onClick={logout} className="btn-ghost w-full text-red-600">{tx("Logout")}</button>
    </div>
  );
}
