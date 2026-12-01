'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { formatTime } from '@/lib/format';

export default function MessagesPage() {
  const router = useRouter();
  const session = useSession();
  const [chats, setChats] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  const load = useCallback(async () => {
    if (!session) return;
    const me = session.user.id;
    const { data, error: err } = await supabase
      .from('messages')
      .select('id, sender_id, receiver_id, body, created_at, read_at')
      .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
      .order('created_at', { ascending: false })
      .limit(300);
    if (err) {
      setError(err.message);
      setChats([]);
      return;
    }
    setError('');

    const byUser = new Map();
    (data || []).forEach((m) => {
      const other = m.sender_id === me ? m.receiver_id : m.sender_id;
      if (!byUser.has(other)) byUser.set(other, { other, last: m, unread: 0 });
      if (m.receiver_id === me && !m.read_at) byUser.get(other).unread += 1;
    });

    const ids = [...byUser.keys()];
    let names = {};
    if (ids.length) {
      const { data: people } = await supabase.from('public_profiles').select('id, full_name, role').in('id', ids);
      names = Object.fromEntries((people || []).map((p) => [p.id, p]));
    }
    setChats([...byUser.values()].map((c) => ({ ...c, person: names[c.other] })));
  }, [session]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  if (session === undefined || (session && chats === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand">Chat</h1>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {chats.length === 0 ? (
        <div className="card text-center text-sm text-slate-500">
          Abhi koi chat nahi hai. Khali gaadi board ya booking se chat shuru karein.
        </div>
      ) : (
        <div className="space-y-2">
          {chats.map((c) => (
            <Link key={c.other} href={`/messages/${c.other}`} className="card flex items-center justify-between gap-3 hover:border-brand">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{c.person?.full_name || 'User'}</p>
                <p className="truncate text-sm text-slate-500">{c.last.body}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs text-slate-400">{formatTime(c.last.created_at)}</p>
                {c.unread > 0 && (
                  <span className="mt-1 inline-block rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-brand-dark">
                    {c.unread}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
