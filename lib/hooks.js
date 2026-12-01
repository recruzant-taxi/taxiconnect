'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// session: undefined = abhi check ho raha hai, null = login nahi hai, object = login hai
export function useSession() {
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s ?? null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return session;
}

// profile: undefined = load ho raha hai, null = nahi mili, object = mil gayi
export function useProfile(session) {
  const [profile, setProfile] = useState(undefined);
  const [error, setError] = useState('');
  const userId = session?.user?.id;

  const reload = useCallback(async () => {
    if (!userId) return;
    // Signup ke turant baad profile banne me 1-2 second lag sakte hain, isliye thoda retry
    for (let i = 0; i < 5; i++) {
      const { data, error: err } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      if (err) {
        setError(err.message);
        setProfile(null);
        return;
      }
      if (data) {
        setError('');
        setProfile(data);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    setProfile(null);
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { profile, error, reload };
}
