'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// App-wide shared auth listener: dozens of components use useSession(), but only
// one Supabase subscription and one initial session request should exist.
let sessionCache;
let authStarted = false;
let authSubscription = null;
const sessionListeners = new Set();

function publishSession(next) {
  sessionCache = next;
  for (const listener of sessionListeners) listener(next);
}

function startAuthListener() {
  if (authStarted) return;
  authStarted = true;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    publishSession(session ?? null);
  });
  authSubscription = data?.subscription || null;
  // Fallback for SDK/configuration cases where INITIAL_SESSION is not emitted.
  supabase.auth.getSession().then(({ data: result, error }) => {
    if (!error && sessionCache === undefined) publishSession(result?.session ?? null);
  }).catch(() => {
    if (sessionCache === undefined) publishSession(null);
  });
}

export function useSession() {
  const [session, setSession] = useState(sessionCache);

  useEffect(() => {
    const listener = (next) => setSession(next);
    sessionListeners.add(listener);
    if (sessionCache !== undefined) setSession(sessionCache);
    startAuthListener();
    return () => {
      sessionListeners.delete(listener);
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
