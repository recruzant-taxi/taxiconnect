'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useT } from '@/lib/i18n/provider';

function safeNext(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return '/bookings';
  }
  return value;
}

export default function AuthCallbackPage() {
  const tx = useT();
  const router = useRouter();
  const started = useRef(false);
  const [message, setMessage] = useState('Email verify ho raha hai...');

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    let active = true;
    async function finishAuth() {
      try {
        const params = new URLSearchParams(window.location.search);
        const queryError = params.get('error_description') || params.get('error');
        if (queryError) throw new Error(queryError.replace(/\\+/g, ' '));

        const code = params.get('code');
        const tokenHash = params.get('token_hash');
        const type = params.get('type');
        let result;

        if (code) {
          result = await supabase.auth.exchangeCodeForSession(code);
        } else if (tokenHash && ['signup', 'email', 'magiclink', 'recovery', 'invite', 'email_change'].includes(type)) {
          result = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        } else {
          const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
          const access_token = hash.get('access_token');
          const refresh_token = hash.get('refresh_token');
          if (access_token && refresh_token) {
            result = await supabase.auth.setSession({ access_token, refresh_token });
          } else {
            throw new Error('Verification link invalid ya expire ho gaya hai. Naya email link mangwayein.');
          }
        }

        if (result?.error) throw result.error;
        const next = safeNext(params.get('next'));
        if (active) {
          setMessage('Verification successful. TaxiConnect khul raha hai...');
          router.replace(next);
        }
      } catch (error) {
        if (active) setMessage(error?.message || 'Email verification nahi ho payi. Naya link mangwayein.');
      }
    }

    finishAuth();
    return () => { active = false; };
  }, [router]);

  return (
    <div className="card mx-auto max-w-md text-center">
      <h1 className="text-xl font-bold text-brand">{tx('Email verification')}</h1>
      <p className="mt-3 text-sm text-slate-600">{message}</p>
      <a href="/login" className="btn-primary mt-5 inline-flex">{tx('Login karein')}</a>
    </div>
  );
}
