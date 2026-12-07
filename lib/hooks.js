'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

// One shared auth subscription avoids a network listener per mounted page/component.
let sessionCache;
let authSubscription = null;
let authInitPromise = null;
const sessionListeners = new Set();

function publishSession(session) {
  sessionCache = session ?? null;
  sessionListeners.forEach((listener) => listener(sessionCache));
}

function ensureAuthListener() {
  if (authSubscription) return authInitPromise;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    publishSession(session);
  });
  authSubscription = data.subscription;

  authInitPromise = supabase.auth.getSession()
    .then(({ data: result, error }) => {
      if (!error) publishSession(result?.session ?? null);
      else publishSession(null);
    })
    .catch(() => publishSession(null));
  return authInitPromise;
}

export function useSession() {
  const [session, setSession] = useState(sessionCache);

  useEffect(() => {
    let active = true;
    const listener = (next) => {
      if (active) setSession(next);
    };
    sessionListeners.add(listener);
    if (sessionCache !== undefined) setSession(sessionCache);
    ensureAuthListener();
    return () => {
      active = false;
      sessionListeners.delete(listener);
    };
  }, []);

  return session;
}

// profile: undefined = load ho raha hai, null = nahi mili, object = mil gayi
const profileCache = new Map();

export function useProfile(session) {
  const userId = session?.user?.id;
  const [profile, setProfileState] = useState(() => (
    userId && profileCache.has(userId) ? profileCache.get(userId) : undefined
  ));
  const [error, setError] = useState('');
  const requestVersion = useRef(0);

  const reload = useCallback(async () => {
    const version = ++requestVersion.current;
    if (!userId) {
      setProfileState(undefined);
      setError('');
      return;
    }
    for (let i = 0; i < 5; i += 1) {
      try {
        const { data, error: err } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        if (version !== requestVersion.current) return;
        if (err) {
          setError(err.message);
          setProfileState(null);
          return;
        }
        if (data) {
          profileCache.set(userId, data);
          setError('');
          setProfileState(data);
          return;
        }
      } catch (err) {
        if (version !== requestVersion.current) return;
        setError(err?.message || 'Profile load failed.');
        setProfileState(null);
        return;
      }
      if (i < 4) await new Promise((resolve) => setTimeout(resolve, 800));
    }
    if (version === requestVersion.current) setProfileState(null);
  }, [userId]);

  useEffect(() => {
    requestVersion.current += 1;
    setError('');
    setProfileState(userId && profileCache.has(userId) ? profileCache.get(userId) : undefined);
    reload();
    return () => { requestVersion.current += 1; };
  }, [userId, reload]);

  return { profile, error, reload };
}
