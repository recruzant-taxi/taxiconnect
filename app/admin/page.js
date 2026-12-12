'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession, useProfile } from '@/lib/hooks';
import AdminKyc from '@/components/admin/AdminKyc';
import AdminVehicles from '@/components/admin/AdminVehicles';
import AdminPayouts from '@/components/admin/AdminPayouts';
import AdminDisputes from '@/components/admin/AdminDisputes';
import AdminUsers from '@/components/admin/AdminUsers';
import AdminPlans from '@/components/admin/AdminPlans';
import AdminChanges from '@/components/admin/AdminChanges';
import AdminBookings from '@/components/admin/AdminBookings';

const TABS = [
  { key: 'kyc', label: 'KYC' },
  { key: 'vehicles', label: 'Vehicles' },
  { key: 'payouts', label: 'Payouts' },
  { key: 'disputes', label: 'Disputes' },
  { key: 'changes', label: 'Changes' },
  { key: 'users', label: 'Users' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'plans', label: 'Plans & settings' },
];

export default function AdminPage() {
  const router = useRouter();
  const session = useSession();
  const { profile } = useProfile(session);
  const [tab, setTab] = useState('kyc');
  const [counts, setCounts] = useState({});

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const isAdmin = profile?.role === 'admin';

  const loadCounts = useCallback(async () => {
    const head = { count: 'exact', head: true };
    const [k, v, a, c, d, pc] = await Promise.all([
      supabase.from('profiles').select('id', head).eq('kyc_status', 'pending').neq('role', 'admin'),
      supabase.from('vehicles').select('id', head).eq('status', 'pending'),
      supabase.from('payout_accounts').select('id', head).eq('verified', false).eq('is_active', true),
      supabase.from('payout_account_changes').select('id', head).eq('status', 'pending'),
      supabase.from('disputes').select('id', head).eq('status', 'open'),
      supabase.from('profile_change_requests').select('id', head).eq('status', 'pending'),
    ]);
    setCounts({
      kyc: k.count || 0,
      vehicles: v.count || 0,
      payouts: (a.count || 0) + (c.count || 0),
      disputes: d.count || 0,
      changes: pc.count || 0,
    });
  }, []);

  useEffect(() => {
    if (isAdmin) loadCounts();
  }, [isAdmin, loadCounts]);

  if (session === undefined || (session && profile === undefined)) {
    return <p className="py-10 text-center text-slate-500">Loading...</p>;
  }
  if (!session) return null;
  if (!isAdmin) {
    return <div className="card text-sm text-slate-700">This page is only for admins.</div>;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Admin panel</h1>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t.key ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600'}`}
          >
            {t.label}
            {counts[t.key] > 0 && (
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${tab === t.key ? 'bg-white text-brand' : 'bg-accent text-brand-dark'}`}>{counts[t.key]}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'kyc' && <AdminKyc onChange={loadCounts} />}
      {tab === 'vehicles' && <AdminVehicles onChange={loadCounts} />}
      {tab === 'payouts' && <AdminPayouts adminId={session.user.id} onChange={loadCounts} />}
      {tab === 'disputes' && <AdminDisputes adminId={session.user.id} onChange={loadCounts} />}
      {tab === 'changes' && <AdminChanges onChange={loadCounts} />}
      {tab === 'users' && <AdminUsers />}
      {tab === 'bookings' && <AdminBookings />}
      {tab === 'plans' && <AdminPlans />}
    </div>
  );
}
