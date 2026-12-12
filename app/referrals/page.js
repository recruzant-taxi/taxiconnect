'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatDateTime } from '@/lib/format';
import CardSkeleton from '@/components/Skeleton';

// Refer & earn: har 3 successful referral (KYC approve) par 1 mahina free
export default function ReferralsPage() {
  const router = useRouter();
  const session = useSession();
  const [data, setData] = useState(undefined);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const me = session.user.id;
    const { data: code, error: cerr } = await supabase.rpc('ensure_referral_code');
    if (cerr) setError(cerr.message);
    await supabase.rpc('apply_my_referral_rewards'); // plan na hone ki wajah se ruke reward lagao
    const [refs, rewards, req, days] = await Promise.all([
      supabase.from('referrals').select('id, referred_id, status, reward_id, created_at, qualified_at').eq('referrer_id', me).order('created_at', { ascending: false }),
      supabase.from('referral_rewards').select('id, days, created_at, applied_at').eq('referrer_id', me).order('created_at', { ascending: false }),
      supabase.from('app_settings').select('value').eq('key', 'referral_required').maybeSingle(),
      supabase.from('app_settings').select('value').eq('key', 'referral_reward_days').maybeSingle(),
    ]);
    const list = refs.data || [];
    let names = {};
    if (list.length) {
      const { data: p } = await supabase.from('public_profiles').select('id, full_name').in('id', list.map((r) => r.referred_id));
      names = Object.fromEntries((p || []).map((x) => [x.id, x.full_name]));
    }
    const num = (row, def) => {
      const n = Number(String(row?.value ?? '').replace(/"/g, ''));
      return n > 0 ? n : def;
    };
    setData({
      code: code || '',
      refs: list.map((r) => ({ ...r, name: names[r.referred_id] })),
      rewards: rewards.data || [],
      required: num(req.data, 3),
      rewardDays: num(days.data, 30),
    });
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  if (session === undefined || (session && data === undefined)) return <CardSkeleton count={2} />;
  if (!session) return null;

  const link = typeof window !== 'undefined' ? `${window.location.origin}/login?ref=${data.code}` : '';
  const successful = data.refs.filter((r) => r.status === 'successful');
  const waiting = successful.filter((r) => !r.reward_id).length;
  const toNext = data.required - (waiting % data.required);
  const text = `Join TaxiConnect, the B2B taxi marketplace. Sign up with my code ${data.code}: ${link}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', link);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-center text-lg font-bold text-slate-800">Refer and earn</h1>
      {error && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="card space-y-3 text-center">
        <p className="text-sm text-slate-600">
          Get <b>{Math.round(data.rewardDays / 30) > 0 ? `${Math.round(data.rewardDays / 30)} month` : `${data.rewardDays} days`} free</b> for every <b>{data.required}</b> friends who sign up with your code and get their KYC verified.
        </p>
        <div className="rounded-2xl bg-surface py-4">
          <p className="text-xs text-slate-500">Your code</p>
          <p className="text-3xl font-bold tracking-widest text-brand">{data.code}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={copy} className="btn-ghost">{copied ? 'Copied!' : 'Copy link'}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="btn-primary">Share on WhatsApp</a>
        </div>
      </div>

      <div className="card space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-slate-800">Progress to next free month</span>
          <span className="font-bold text-brand">{waiting % data.required} / {data.required}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-accent" style={{ width: `${((waiting % data.required) / data.required) * 100}%` }} />
        </div>
        <p className="text-xs text-slate-500">{toNext} more verified referral{toNext > 1 ? 's' : ''} to go. Total successful: {successful.length}.</p>
      </div>

      {data.rewards.length > 0 && (
        <div className="card space-y-2 text-sm">
          <h2 className="font-semibold text-slate-800">Rewards earned</h2>
          {data.rewards.map((r) => (
            <p key={r.id} className="flex justify-between text-slate-600">
              <span>{r.days} days free</span>
              <span className={r.applied_at ? 'text-green-700' : 'text-amber-700'}>{r.applied_at ? `Added ${formatDateTime(r.applied_at)}` : 'Waiting for your plan to start'}</span>
            </p>
          ))}
        </div>
      )}

      <div className="card space-y-2 text-sm">
        <h2 className="font-semibold text-slate-800">Your referrals</h2>
        {data.refs.length === 0 && <p className="text-slate-500">No one has used your code yet.</p>}
        {data.refs.map((r) => (
          <p key={r.id} className="flex justify-between text-slate-600">
            <span>{(r.name || 'User').split(' ')[0]}</span>
            <span className={r.status === 'successful' ? 'font-semibold text-green-700' : 'text-slate-500'}>
              {r.status === 'successful' ? 'Verified' : 'Waiting for KYC'}
            </span>
          </p>
        ))}
      </div>
    </div>
  );
}
