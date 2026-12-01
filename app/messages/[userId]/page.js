'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { UUID_RE } from '@/lib/labels';
import { formatTime } from '@/lib/format';

export default function ChatThreadPage() {
  const { userId } = useParams();
  const router = useRouter();
  const session = useSession();

  const [other, setOther] = useState(null);
  const [msgs, setMsgs] = useState(undefined);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [ctx, setCtx] = useState({ booking: null, availability: null });
  const bottomRef = useRef(null);

  const valid = typeof userId === 'string' && UUID_RE.test(userId);

  useEffect(() => {
    if (session === null) router.replace('/login');
  }, [session, router]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const booking = p.get('booking');
    const availability = p.get('availability');
    setCtx({
      booking: booking && UUID_RE.test(booking) ? booking : null,
      availability: availability && UUID_RE.test(availability) ? availability : null,
    });
  }, []);

  useEffect(() => {
    if (!session || !valid) return;
    supabase
      .from('public_profiles')
      .select('id, full_name, role, city')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => setOther(data));
  }, [session, userId, valid]);

  const load = useCallback(async () => {
    if (!session || !valid) return;
    const me = session.user.id;
    const { data, error: err } = await supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me})`)
      .order('created_at', { ascending: true })
      .limit(300);
    if (err) {
      setError(err.message);
      setMsgs([]);
      return;
    }
    setMsgs(data || []);
    const unread = (data || []).filter((m) => m.receiver_id === me && !m.read_at).map((m) => m.id);
    if (unread.length) {
      await supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread);
    }
  }, [session, userId, valid]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const count = msgs ? msgs.length : 0;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [count]);

  if (!valid) return <div className="card text-sm text-slate-700">Yeh chat link sahi nahi hai.</div>;
  if (session === undefined || (session && msgs === undefined)) {
    return <p className="py-10 text-center text-slate-500">Load ho raha hai...</p>;
  }
  if (!session) return null;

  const me = session.user.id;

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError('');
    const { error: err } = await supabase.from('messages').insert({
      sender_id: me,
      receiver_id: userId,
      body,
      booking_id: ctx.booking,
      availability_id: ctx.availability,
    });
    setSending(false);
    if (err) {
      setError(err.message);
      return;
    }
    setText('');
    await load();
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/messages" className="text-sm text-brand">← Chat</Link>
          <h1 className="text-xl font-bold text-slate-800">{other?.full_name || 'User'}</h1>
          {other?.city && <p className="text-xs text-slate-500">{other.city}</p>}
        </div>
        {ctx.booking && (
          <Link href={`/bookings/${ctx.booking}`} className="btn-ghost">Booking dekhein</Link>
        )}
      </div>

      <div className="card h-[55vh] space-y-2 overflow-y-auto bg-slate-50">
        {msgs.length === 0 && (
          <p className="py-10 text-center text-sm text-slate-400">Abhi koi message nahi. Pehla message bhejein.</p>
        )}
        {msgs.map((m) => {
          const mine = m.sender_id === me;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${mine ? 'bg-brand text-white' : 'bg-white text-slate-800 shadow-sm'}`}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`mt-1 text-[10px] ${mine ? 'text-blue-200' : 'text-slate-400'}`}>
                  {formatTime(m.created_at)}{mine && m.read_at ? ' · dekha' : ''}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <form onSubmit={send} className="flex gap-2">
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message likhein..."
          maxLength={2000}
        />
        <button type="submit" disabled={sending || !text.trim()} className="btn-primary">
          Bhejein
        </button>
      </form>
    </div>
  );
}
