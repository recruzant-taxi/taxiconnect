'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// Page badalne par dobara wait na karna pade, isliye last session/profile yaad rakhte hain
let sessionCache;
const profileCache = new Map();

// session: undefined = abhi check ho raha hai, null = login nahi hai, object = login hai
export function useSession() {
  const [session, setSessionState] = useState(sessionCache);
  const setSession = (s) => {
    sessionCache = s;
    setSessionState(s);
  };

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
  const userId = session?.user?.id;
  const [profile, setProfileState] = useState(() => (userId && profileCache.has(userId) ? profileCache.get(userId) : undefined));
  const [error, setError] = useState('');
  const setProfile = (p) => {
    if (userId && p) profileCache.set(userId, p);
    setProfileState(p);
  };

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
