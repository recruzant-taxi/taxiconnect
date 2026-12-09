'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import { ROLE_LABELS, KYC_LABELS, docTypesFor } from '@/lib/labels';
import InstallPrompt from '@/components/InstallPrompt';

// href null = abhi bana nahi (agle round me aayega)
const MENU = {
  driver: [
    { label: "See new bookings", href: '/bookings' },
    { label: "My bookings", href: '/my-bookings' },
    { label: "My vehicles", href: '/vehicles' },
    { label: "Post a free vehicle", href: '/availability/new' },
    { label: "Commission (to pay)", href: '/commissions' },
    { label: 'Chat', href: '/messages' },
    { label: "Plan and payment", href: '/subscription' },
  ],
  owner: [
    { label: "See new bookings", href: '/bookings' },
    { label: "My bookings", href: '/my-bookings' },
    { label: "My vehicles", href: '/vehicles' },
    { label: "Post a free vehicle", href: '/availability/new' },
    { label: "Commission (to pay)", href: '/commissions' },
    { label: 'Chat', href: '/messages' },
    { label: "Plan and payment", href: '/subscription' },
  ],
  operator: [
    { label: "Post a booking", href: '/bookings/new' },
    { label: "My bookings", href: '/my-bookings' },
    { label: "See new bookings", href: '/bookings' },
    { label: "My vehicles", href: '/vehicles' },
    { label: "Free vehicles board", href: '/availability' },
    { label: 'Commissions', href: '/commissions' },
    { label: "Payment account (for commission)", href: '/payout' },
    { label: 'Chat', href: '/messages' },
    { label: "Plan and payment", href: '/subscription' },
  ],
  agent: [
    { label: "Post a booking", href: '/bookings/new' },
    { label: "My bookings", href: '/my-bookings' },
    { label: "See free vehicles", href: '/availability' },
    { label: "Commission (to receive)", href: '/commissions' },
    { label: "Payment account (for commission)", href: '/payout' },
    { label: 'Chat', href: '/messages' },
    { label: "Plan and payment", href: '/subscription' },
  ],
  admin: [
    { label: 'Admin panel', href: '/admin' },
    { label: 'Bookings', href: '/bookings' },
    { label: "See free vehicles", href: '/availability' },
  ],
};

function daysLeft(dateString) {
  const ms = new Date(dateString).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

export default function DashboardPage() {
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
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;

  if (error) {
    return (
      <div className="card text-sm text-red-700">
        Profile could not load:{" "}{error}. Check that the Supabase SQL setup has been run.</div>
    );
  }
  if (!profile) {
    return (
      <div className="card text-sm text-slate-700">
        Your profile is being created. Refresh the page in a few seconds.</div>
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
    planText = "Your 3-month free trial starts as soon as your KYC is approved.";
  } else if (sub === undefined) {
    planText = "Checking plan...";
  } else if (sub && sub.status === 'trial' && new Date(sub.trial_end) > new Date()) {
    planText = `Free trial is on: ${daysLeft(sub.trial_end)} days left (5 rides per month).`;
  } else if (sub && sub.status === 'active' && new Date(sub.current_period_end) > new Date()) {
    planText = `Monthly plan is active: ${daysLeft(sub.current_period_end)} days left.`;
  } else if (profile.role === 'admin') {
    planText = "Admin account.";
  } else {
    planText = "Your trial or plan has ended.";
  }

  const menu = MENU[profile.role] || [];

  return (
    <div className="space-y-4">
      <div className="card">
        <p className="text-sm text-slate-500">Hello,</p>
        <h1 className="text-2xl font-bold text-brand">{profile.full_name || "Your name"}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-brand-light px-3 py-1 text-brand">
            {ROLE_LABELS[profile.role]}
          </span>
          <span className={`rounded-full px-3 py-1 ${kyc.cls}`}>{kyc.text}</span>
        </div>
      </div>

      <InstallPrompt />

      <div className="card border-accent bg-yellow-50">
        <h2 className="font-semibold text-slate-800">Free Trip Bill and GST Invoice maker</h2>
        <p className="mt-1 text-sm text-slate-600">
          Create professional bills in English, merge duty slip and toll receipts into one PDF, and share on WhatsApp. No verification needed.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/invoices/new" className="btn-primary">Create a bill</Link>
          <Link href="/invoices" className="btn-ghost">My invoices</Link>
        </div>
      </div>

      {needsAction && (
        <div className="card border-accent bg-yellow-50">
          <h2 className="font-semibold text-slate-800">Next step: complete your profile and KYC</h2>
          <p className="mt-1 text-sm text-slate-600">
            Add your phone number, city and upload documents. The admin will check and verify you.</p>
          <Link href="/profile" className="btn-primary mt-3">
            Complete your profile</Link>
        </div>
      )}

      {!needsAction && profile.kyc_status === 'pending' && (
        <div className="card bg-amber-50 text-sm text-amber-900">
          Your documents are submitted. Please wait for admin verification.</div>
      )}

      {profile.kyc_status === 'rejected' && (
        <div className="card bg-red-50 text-sm text-red-800">
          Your KYC was rejected. Upload the correct documents again and inform the admin.</div>
      )}

      <div className="card">
        <h2 className="font-semibold text-slate-800">Your plan</h2>
        <p className="mt-1 text-sm text-slate-600">{planText}</p>
        {profile.role !== 'admin' && (
          <Link href="/subscription" className="mt-2 inline-block text-sm font-semibold text-brand underline">
            View plan and payment</Link>
        )}
      </div>

      <div className="card">
        <h2 className="font-semibold text-slate-800">What do you want to do?</h2>
        <ul className="mt-2 space-y-2">
          {menu.map((item) =>
            item.href ? (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  <span>{item.label}</span>
                  <span className="text-brand">→</span>
                </Link>
              </li>
            ) : (
              <li
                key={item.label}
                className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-500"
              >
                <span>{item.label}</span>
                <span className="text-xs">Soon</span>
              </li>
            )
          )}
        </ul>
      </div>
    </div>
  );
}
