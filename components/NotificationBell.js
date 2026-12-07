'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { syncReminders } from '@/lib/reminders';
import { useT } from '@/lib/i18n/provider';

async function showBrowserNotification(n) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const opts = { body: n.body || '', data: { link: n.link || '/notifications' } };
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(n.title, opts);
    } else {
      new Notification(n.title, opts);
    }
  } catch {
    // browser notification na chale to bhi app ke andar bell me dikhega
  }
}

export default function NotificationBell({ userId }) {
  const tx = useT();
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const lastRefresh = useRef(0);

  const refresh = useCallback(async () => {
    lastRefresh.current = Date.now();
    const { count: c } = await supabase
      .from('user_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null);
    setCount(c || 0);
  }, [userId]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await syncReminders(userId);
      } catch {
        // reminders na bane to baaki app chalta rahe
      }
      if (active) refresh();
    })();

    const channel = supabase
      .channel(`notif-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          setCount((c) => c + 1);
          showBrowserNotification(payload.new);
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  // Page badalne par bar bar na poochein: sirf notifications page se wapas aane par ya 60 second baad
  const prevPath = useRef(pathname);
  useEffect(() => {
    const leftNotifications = prevPath.current === '/notifications' && pathname !== '/notifications';
    prevPath.current = pathname;
    if (leftNotifications || Date.now() - lastRefresh.current > 60000) refresh();
  }, [pathname, refresh]);

  return (
    <Link
      href="/notifications"
      aria-label={count ? tx("{0} new notifications", [count]) : tx("Notifications")}
      className="relative flex h-9 w-9 items-center justify-center rounded-full bg-surface text-slate-600 hover:bg-slate-200"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
          {count > 9 ? '9+' : count}
        </span>
      )}
    </Link>
  );
}
