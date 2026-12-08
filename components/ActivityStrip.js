'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { usePolling } from '@/lib/usePolling';
import { formatTime } from '@/lib/format';
import { useT } from '@/lib/i18n/provider';

// Market ke upar: "driver ne accept ki / chat ki" (agent ke liye) aur "payment link aaya hai" (driver ke liye)
export default function ActivityStrip() {
  const tx = useT();
  const session = useSession();
  const [items, setItems] = useState([]);
  const uid = session?.user?.id;

  const load = useCallback(async () => {
    if (!uid) return;
    const out = [];

    const { data: mine } = await supabase
      .from('bookings')
      .select('id, booking_no, from_city, to_city')
      .eq('agent_id', uid)
      .eq('status', 'open')
      .gt('pickup_time', new Date().toISOString())
      .limit(50);
    const byId = Object.fromEntries((mine || []).map((b) => [b.id, b]));
    const ids = Object.keys(byId);

    if (ids.length) {
      const [reqs, msgs] = await Promise.all([
        supabase.from('booking_requests').select('booking_id, driver_id, created_at').in('booking_id', ids).order('created_at', { ascending: false }).limit(30),
        supabase.from('messages').select('booking_id, sender_id, created_at, read_at').eq('receiver_id', uid).in('booking_id', ids).order('created_at', { ascending: false }).limit(60),
      ]);
      const map = new Map();
      (reqs.data || []).forEach((r) => {
        const k = `${r.booking_id}|${r.driver_id}`;
        map.set(k, { key: k, booking: byId[r.booking_id], driver: r.driver_id, kind: 'accepted', at: r.created_at, unread: 0 });
      });
      (msgs.data || []).forEach((m) => {
        const k = `${m.booking_id}|${m.sender_id}`;
        const cur = map.get(k) || { key: k, booking: byId[m.booking_id], driver: m.sender_id, kind: 'chat', at: m.created_at, unread: 0 };
        if (m.created_at > cur.at) cur.at = m.created_at;
        if (!m.read_at) cur.unread += 1;
        map.set(k, cur);
      });
      const list = [...map.values()].filter((x) => x.booking);
      const driverIds = [...new Set(list.map((x) => x.driver))];
      let names = {};
      if (driverIds.length) {
        const { data: p } = await supabase.from('public_profiles').select('id, full_name').in('id', driverIds);
        names = Object.fromEntries((p || []).map((x) => [x.id, x.full_name]));
      }
      list.forEach((x) =>
        out.push({
          key: x.key,
          at: x.at,
          href: `/messages/${x.driver}?booking=${x.booking.id}`,
          title: tx(x.kind === 'accepted' ? '{0} ne booking accept ki' : '{0} ne chat ki', [names[x.driver] || tx('Driver')]),
          sub: `TC${x.booking.booking_no} · ${x.booking.from_city} → ${x.booking.to_city}`,
          unread: x.unread,
        })
      );
    }

    // Driver ke liye: agent ne payment link bheja hai
    const { data: pays } = await supabase
      .from('booking_payments')
      .select('id, booking_id, amount, created_at')
      .eq('payer_id', uid)
      .eq('status', 'requested')
      .order('created_at', { ascending: false })
      .limit(5);
    if (pays && pays.length) {
      const { data: bs } = await supabase.from('bookings').select('id, booking_no, from_city, to_city').in('id', pays.map((p) => p.booking_id));
      const bm = Object.fromEntries((bs || []).map((b) => [b.id, b]));
      pays.forEach((p) => {
        const b = bm[p.booking_id];
        if (b) {
          out.push({
            key: `pay-${p.id}`,
            at: p.created_at,
            href: `/pay/${p.id}`,
            title: tx('Payment link aaya hai: ₹{0}', [Math.round(p.amount)]),
            sub: `TC${b.booking_no} · ${b.from_city} → ${b.to_city}`,
            unread: 1,
          });
        }
      });
    }

    out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    setItems(out.slice(0, 5));
  }, [uid, tx]);

  useEffect(() => {
    load();
  }, [load]);
  usePolling(load, 30000);

  if (!items.length) return null;
  return (
    <div className="card space-y-2 p-4">
      <h2 className="text-sm font-bold text-slate-800">{tx("Aapki bookings par activity")}</h2>
      {items.map((it) => (
        <Link key={it.key} href={it.href} className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-3 py-2 active:bg-slate-200">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-800">{it.title}</span>
            <span className="block truncate text-xs text-slate-500">{it.sub}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-[11px] text-slate-400">{formatTime(it.at)}</span>
            {it.unread > 0 && <span className="mt-0.5 inline-block rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-brand-dark">{it.unread}</span>}
          </span>
        </Link>
      ))}
    </div>
  );
}
