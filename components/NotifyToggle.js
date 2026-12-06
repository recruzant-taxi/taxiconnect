'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { useT } from '@/lib/i18n/provider';

// "Alerts" on/off: on karne par har nayi booking aur khali gaadi ki notification milti hai
export default function NotifyToggle() {
  const tx = useT();
  const session = useSession();
  const [enabled, setEnabled] = useState(undefined);
  const [note, setNote] = useState('');
  const uid = session?.user?.id;

  useEffect(() => {
    if (!uid) return;
    supabase
      .from('notification_settings')
      .select('enabled')
      .eq('user_id', uid)
      .maybeSingle()
      .then(({ data }) => setEnabled(Boolean(data?.enabled)));
  }, [uid]);

  async function toggle() {
    if (!uid || enabled === undefined) return;
    const next = !enabled;
    setNote('');
    const { error } = await supabase
      .from('notification_settings')
      .upsert({ user_id: uid, enabled: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) {
      setNote(error.message);
      return;
    }
    setEnabled(next);
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // permission na mile to app ke andar bell me notification dikhegi
      }
    }
  }

  if (!uid) return null;
  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(enabled)}
        onClick={toggle}
        disabled={enabled === undefined}
        className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-sm disabled:opacity-60"
      >
        {tx("Alerts")}<span className={`relative h-6 w-11 rounded-full transition ${enabled ? 'bg-accent' : 'bg-slate-300'}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`} />
        </span>
      </button>
      {note && <span className="mt-1 max-w-[14rem] text-right text-xs text-red-600">{note}</span>}
    </div>
  );
}
