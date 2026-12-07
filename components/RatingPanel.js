'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n/provider';

export default function RatingPanel({ booking, me }) {
  const tx = useT();
  const isAgent = booking.agent_id === me;
  const otherId = isAgent ? booking.assigned_driver_id : booking.agent_id;

  const [mine, setMine] = useState(undefined);
  const [received, setReceived] = useState(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('ratings').select('stars, comment').eq('booking_id', booking.id).eq('rater_id', me).maybeSingle(),
      supabase.from('ratings').select('stars, comment').eq('booking_id', booking.id).eq('ratee_id', me).maybeSingle(),
    ]);
    setMine(a.data || null);
    setReceived(b.data || null);
  }, [booking.id, me]);

  useEffect(() => {
    load();
  }, [load]);

  if (mine === undefined) return null;

  async function submit() {
    if (stars < 1) return setMsg({ type: 'err', text: tx("Choose 1 to 5 stars.") });
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await supabase.from('ratings').insert({
        booking_id: booking.id,
        rater_id: me,
        ratee_id: otherId,
        stars,
        comment: comment.trim() || null,
      });
      if (error) {
        setMsg({ type: 'err', text: error.message });
        return;
      }
      await load();
    } catch (error) {
      setMsg({ type: 'err', text: error?.message || tx("Network error. Please try again.") });
    } finally {
      setBusy(false);
    }
  }

  const starRow = (n, onPick) => (
    <div className="flex gap-1 text-3xl leading-none">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          onClick={onPick ? () => onPick(i) : undefined}
          className={i <= n ? 'text-amber-500' : 'text-slate-300'}
          aria-label={`${i} star`}
          disabled={!onPick}
        >
          ★
        </button>
      ))}
    </div>
  );

  return (
    <div className="card space-y-3 text-sm">
      <h2 className="font-semibold text-slate-800">{tx("Rating")}</h2>
      {mine ? (
        <div>
          <p className="text-slate-500">{tx("Your rating")}</p>
          {starRow(mine.stars)}
          {mine.comment && <p className="mt-1 text-slate-600">“{mine.comment}”</p>}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-slate-600">{tx("How was your experience with the")}{" "}{isAgent ? 'driver' : 'agent'}?</p>
          {starRow(stars, setStars)}
          <input className="input" placeholder={tx("Comment (optional)")} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} />
          <button onClick={submit} disabled={busy} className="btn-primary">{busy ? tx("Saving...") : tx("Submit rating")}</button>
        </div>
      )}
      {received && (
        <div className="border-t border-slate-100 pt-2">
          <p className="text-slate-500">{tx("You were rated")}</p>
          {starRow(received.stars)}
          {received.comment && <p className="mt-1 text-slate-600">“{received.comment}”</p>}
        </div>
      )}
      {msg && <p className={`rounded-lg px-3 py-2 ${msg.type === 'ok' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{tx(msg.text)}</p>}
    </div>
  );
}
