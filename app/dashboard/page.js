'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { ROLE_LABELS, KYC_LABELS, docTypesFor } from '@/lib/labels';
import InstallPrompt from '@/components/InstallPrompt';
import { useT } from '@/lib/i18n/provider';

// href null = abhi bana nahi (agle round me aayega)
const MENU = {
  driver: [
    { label: 'Naye bookings dekho', href: '/bookings' },
    { label: 'Meri bookings', href: '/my-bookings' },
    { label: 'Meri gaadiyan', href: '/vehicles' },
    { label: 'Khali gaadi post karo', href: '/availability/new' },
    { label: 'Commission (dena hai)', href: '/commissions' },
    { label: 'Chat', href: '/messages' },
    { label: 'Plan aur payment', href: '/subscription' },
  ],
  owner: [
    { label: 'Naye bookings dekho', href: '/bookings' },
    { label: 'Meri bookings', href: '/my-bookings' },
    { label: 'Meri gaadiyan', href: '/vehicles' },
    { label: 'Khali gaadi post karo', href: '/availability/new' },
    { label: 'Commission (dena hai)', href: '/commissions' },
    { label: 'Chat', href: '/messages' },
    { label: 'Plan aur payment', href: '/subscription' },
  ],
  operator: [
    { label: 'Booking post karo', href: '/bookings/new' },
    { label: 'Meri bookings', href: '/my-bookings' },
    { label: 'Naye bookings dekho', href: '/bookings' },
    { label: 'Meri gaadiyan', href: '/vehicles' },
    { label: 'Khali gaadiyan board', href: '/availability' },
    { label: 'Commissions', href: '/commissions' },
    { label: 'Payment account (commission ke liye)', href: '/payout' },
    { label: 'Chat', href: '/messages' },
    { label: 'Plan aur payment', href: '/subscription' },
  ],
  agent: [
    { label: 'Booking post karo', href: '/bookings/new' },
    { label: 'Meri bookings', href: '/my-bookings' },
    { label: 'Khali gaadiyan dekho', href: '/availability' },
    { label: 'Commission (milna hai)', href: '/commissions' },
    { label: 'Payment account (commission ke liye)', href: '/payout' },
    { label: 'Chat', href: '/messages' },
    { label: 'Plan aur payment', href: '/subscription' },
  ],
  admin: [
    { label: 'Admin panel', href: '/admin' },
    { label: 'Bookings', href: '/bookings' },
    { label: 'Khali gaadiyan dekho', href: '/availability' },
  ],
};

function daysLeft(dateString) {
  const ms = new Date(dateString).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

export default function DashboardPage() {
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

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">{tx("Load ho raha hai...")}</p>;
  }
  if (!session) return null;

  if (error) {
    return (
      <div className="card text-sm text-red-700">
        {tx("Profile load nahi hui:")}{" "}{error}{tx(". Check karein ki Supabase me SQL setup chal chuka hai.")}</div>
    );
  }
  if (!profile) {
    return (
      <div className="card text-sm text-slate-700">
        {tx("Aapki profile abhi ban rahi hai. Kuch second baad page refresh karein.")}</div>
    );
  }

  const kyc = KYC_LABELS[profile.kyc_status] || KYC_LABELS.pending;
  const requiredDocs = docTypesFor(profile.role).filter((d) => d.required);
  const uploaded = profile.kyc_doc_urls || [];
  const allDocsUploaded = requiredDocs.every((d) => uploaded.some((p) => p.includes(`/${d.key}-`)));
  const profileDone = Boolean(profile.full_name && profile.city && profile.phone);
  const needsAction = profile.kyc_status !== 'approved' && (!profileDone || !allDocsUploaded);

  let planText = '';
  if (profile.kyc_status !== 'approved') {
    planText = tx('KYC approve hote hi aapka 3 mahine ka free trial shuru ho jayega.');
  } else if (sub === undefined) {
    planText = tx('Plan check ho raha hai...');
  } else if (sub && sub.status === 'trial' && new Date(sub.trial_end) > new Date()) {
    planText = tx('Free trial chalu hai: {0} din baaki (mahine me 5 rides).', [daysLeft(sub.trial_end)]);
  } else if (sub && sub.status === 'active' && new Date(sub.current_period_end) > new Date()) {
    planText = tx('Monthly plan chalu hai: {0} din baaki.', [daysLeft(sub.current_period_end)]);
  } else if (profile.role === 'admin') {
    planText = tx('Admin account.');
  } else {
    planText = tx('Aapka trial ya plan khatam ho chuka hai.');
  }

  const menu = MENU[profile.role] || [];

  return (
    <div className="space-y-4">
      <div className="card">
        <p className="text-sm text-slate-500">{tx("Namaste,")}</p>
        <h1 className="text-2xl font-bold text-brand">{profile.full_name || tx("Aapka naam")}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">
            {tx(ROLE_LABELS[profile.role])}
          </span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{tx(kyc.text)}</span>
        </div>
      </div>

      <InstallPrompt />

      <div className="card border-accent bg-yellow-50">
        <h2 className="font-semibold text-slate-800">{tx("Free Trip Bill and GST Invoice maker")}</h2>
        <p className="mt-1 text-sm text-slate-600">
          {tx("Create professional bills in English, merge duty slip and toll receipts into one PDF, and share on WhatsApp. No verification needed.")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/invoices/new" className="btn-primary">{tx("Create a bill")}</Link>
          <Link href="/invoices" className="btn-ghost">{tx("My invoices")}</Link>
        </div>
      </div>

      {needsAction && (
        <div className="card border-accent bg-yellow-50">
          <h2 className="font-semibold text-slate-800">{tx("Agla kaam: profile aur KYC poora karein")}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {tx("Phone number, shehar aur documents upload karein. Admin check karke aapko verify karega.")}</p>
          <Link href="/profile" className="btn-primary mt-3">
            {tx("Profile poori karein")}</Link>
        </div>
      )}

      {!needsAction && profile.kyc_status === 'pending' && (
        <div className="card bg-amber-50 text-sm text-amber-900">
          {tx("Aapke documents submit ho gaye hain. Admin verification ka intezaar karein.")}</div>
      )}

      {profile.kyc_status === 'rejected' && (
        <div className="card bg-red-50 text-sm text-red-800">
          {tx("Aapka KYC reject hua hai. Sahi documents dobara upload karein aur admin ko batayein.")}</div>
      )}

      <div className="card">
        <h2 className="font-semibold text-slate-800">{tx("Aapka plan")}</h2>
        <p className="mt-1 text-sm text-slate-600">{planText}</p>
        {profile.role !== 'admin' && (
          <Link href="/subscription" className="mt-2 inline-block text-sm font-semibold text-brand underline">
            {tx("Plan aur payment dekhein")}</Link>
        )}
      </div>

      <div className="card">
        <h2 className="font-semibold text-slate-800">{tx("Aap kya karna chahte hain?")}</h2>
        <ul className="mt-2 space-y-2">
          {menu.map((item) =>
            item.href ? (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  <span>{tx(item.label)}</span>
                  <span className="text-brand">→</span>
                </Link>
              </li>
            ) : (
              <li
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-500"
              >
                <span>{tx(item.label)}</span>
                <span className="text-xs">{tx("Jaldi")}</span>
              </li>
            )
          )}
        </ul>
      </div>
    </div>
  );
}
