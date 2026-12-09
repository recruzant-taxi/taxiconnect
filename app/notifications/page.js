'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatDateTime } from '@/lib/format';
import NotifyToggle from '@/components/NotifyToggle';

export default function NotificationsPage() {
  const router = useRouter();
  const session = useSession();
  const [rows, setRows] = useState(undefined);
  const [error, setError] = useState('');
  const uid = session?.user?.id;

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!uid) return;
    const { data, error: err } = await supabase
      .from('user_notifications')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(60);
    if (err) setError(err.message);
    setRows(data || []);
  }, [uid]);

  useEffect(() => {
    load();
  }, [load]);

  async function open(n) {
    if (!n.read_at) {
      await supabase.from('user_notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
    }
    router.push(n.link || '/notifications');
  }

  async function readAll() {
    await supabase
      .from('user_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', uid)
      .is('read_at', null);
    load();
  }

  if (session === undefined) return <p className="py-10 text-center text-slate-500">Loading...</p>;
  if (!session) return null;

  const icon = { new_booking: '🚖', new_vehicle: '📍', doc_expiry: '📄', subscription: '⭐', booking_activity: '💬', payment_request: '💳', payment_paid: '✅', booking_update: '🔔' };
  const unread = (rows || []).filter((n) => !n.read_at).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-800">Notifications</h1>
        <NotifyToggle />
      </div>
      <p className="text-xs text-slate-500">
        With Alerts on, you get a notification for every new booking and free vehicle. Document and plan renewal reminders always come.</p>

      {unread > 0 && (
        <button onClick={readAll} className="btn-ghost w-full">Mark all as read ({unread})</button>
      )}
      {error && <p className="rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {rows === undefined && <p className="py-6 text-center text-slate-500">Loading...</p>}
      {rows && rows.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No notifications yet</p>}

      <ul className="space-y-2">
        {(rows || []).map((n) => (
          <li key={n.id}>
            <button
              onClick={() => open(n)}
              className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left shadow-sm ${n.read_at ? 'bg-white' : 'bg-white ring-2 ring-accent'}`}
            >
              <span className="text-xl" aria-hidden="true">{icon[n.kind] || '🔔'}</span>
              <span className="flex-1">
                <span className="block text-sm font-semibold text-slate-800">{n.title}</span>
                {n.body && <span className="block text-xs text-slate-600">{n.body}</span>}
                <span className="mt-0.5 block text-[11px] text-slate-400">{formatDateTime(n.created_at)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
