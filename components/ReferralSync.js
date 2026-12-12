'use client';

import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';

// Signup me daala gaya referral code login ke baad ek baar apne aap lagta hai
export default function ReferralSync() {
  const session = useSession();
  const uid = session?.user?.id;
  const code = session?.user?.user_metadata?.referral_code;

  useEffect(() => {
    if (!uid || !code) return;
    const key = `tc:ref-applied:${uid}`;
    try {
      if (window.localStorage.getItem(key)) return;
    } catch {
      // storage na ho to bhi chalta hai
    }
    supabase
      .rpc('apply_referral', { p_code: String(code) })
      .then(() => {
        try {
          window.localStorage.setItem(key, '1');
        } catch {
          // ignore
        }
      })
      .catch(() => {});
  }, [uid, code]);

  return null;
}
