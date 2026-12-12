'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { BOOKING_ROLES, KYC_LABELS, ROLE_LABELS, VEHICLE_ROLES } from '@/lib/labels';
import InstallPrompt from '@/components/InstallPrompt';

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

export default function AccountPage() {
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
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;
  if (error) return <div className="card text-sm text-red-700">Profile could not load:{" "}{error}</div>;
  if (!profile) return <div className="card text-sm text-slate-700">Your profile is being created. Please refresh after a while.</div>;

  const isAdmin = profile.role === 'admin';
  const isVehicle = VEHICLE_ROLES.includes(profile.role);
  const isAgent = BOOKING_ROLES.includes(profile.role);
  const kyc = KYC_LABELS[profile.kyc_status] || KYC_LABELS.pending;

  let plan = "View plan";
  if (isAdmin) plan = "Admin account";
  else if (profile.kyc_status !== 'approved') plan = "Free trial after KYC";
  else if (sub && sub.status === 'trial' && new Date(sub.trial_end) > new Date()) plan = `Free trial: ${daysLeft(sub.trial_end)} days left`;
  else if (sub && sub.status === 'active' && new Date(sub.current_period_end) > new Date()) plan = `Monthly plan: ${daysLeft(sub.current_period_end)} days left`;
  else if (sub !== undefined) plan = "Trial or plan ended";

  return (
    <div className="space-y-4">
      <div className="card text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand text-3xl font-bold text-accent">
          {(profile.full_name || '?').trim().charAt(0).toUpperCase()}
        </div>
        <h1 className="mt-3 text-xl font-bold text-slate-800">{profile.full_name || "Your name"}</h1>
        {profile.city && <p className="text-sm text-slate-500">{profile.city}</p>}
        <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">{ROLE_LABELS[profile.role]}</span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{kyc.text}</span>
        </div>
      </div>

      {!isAdmin && (
        <Link href="/subscription" className="flex items-center justify-between rounded-3xl bg-accent px-5 py-4 text-brand-dark shadow-[0_2px_10px_rgba(11,58,143,0.08)]">
          <span className="font-bold">Subscription</span>
          <span className="text-sm font-semibold">{plan}</span>
        </Link>
      )}

      <InstallPrompt />

      <div className="card py-2">
        <h2 className="pt-2 text-sm font-bold text-slate-500">Account</h2>
        <ul>
          <Row href="/profile" icon="👤" label="Personal Information" />
          {!isAdmin && <Row href="/subscription" icon="⭐" label="Plan and payment" />}
          <Row href="/vehicles" icon="🚗" label="My vehicles" />
          <Row href="/availability/new" icon="📍" label="Post a free vehicle" />
          {!isAdmin && <Row href="/commissions" icon="💰" label="Commission" />}
          {!isAdmin && <Row href="/payout" icon="💳" label="Payment account (for commission)" />}
          <Row href="/documents" icon="📄" label="Documents and renewal" />
          <Row href="/referrals" icon="🎁" label="Refer and earn" />
          <Row href="/notifications" icon="🔔" label="Notifications" />
          <Row href="/invoices" icon="🧾" label="Invoices and Trip Bill" />
          <Row href="/dashboard" icon="🏠" label="Dashboard" />
          {isAdmin && <Row href="/admin" icon="🛠️" label="Admin panel" />}
        </ul>
      </div>

      <div className="card py-2">
        <h2 className="pt-2 text-sm font-bold text-slate-500">General</h2>
        <ul>
          <Row href="/terms" icon="📋" label="Terms and Rules" />
          <Row href="/privacy" icon="🔒" label="Privacy Policy" />
        </ul>
      </div>

      <button onClick={logout} className="btn-ghost w-full text-red-600">Logout</button>
    </div>
  );
}
