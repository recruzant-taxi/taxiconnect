'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { ROLE_LABELS, ROLE_HINTS, SIGNUP_ROLES, friendlyAuthError } from '@/lib/labels';
import { useT, useLang } from '@/lib/i18n/provider';
import LanguageChooser from '@/components/LanguageChooser';

export default function LoginPage() {
  const tx = useT();
  const { lang } = useLang();
  const router = useRouter();
  const session = useSession();

  const [mode, setMode] = useState('login'); // 'login' ya 'signup'
  const [role, setRole] = useState('driver');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Home page se "Free me shuru karein" dabane par signup form khule
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'signup') setMode('signup');
  }, []);

  // Pehle se login hai to seedha dashboard
  useEffect(() => {
    if (session) router.replace('/bookings');
  }, [session, router]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!isSupabaseConfigured) {
      setError(tx("Supabase ki keys set nahi hain. README ka step 3 dekhein."));
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        if (fullName.trim().length < 2) throw new Error(tx("Apna poora naam likhein"));
        if (password.length < 8) throw new Error(tx("Password kam se kam 8 akshar ka rakhein"));

        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { role, full_name: fullName.trim(), language: lang },
            // Supabase email confirmation/magic link must return to this app, never the Vercel dashboard.
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/profile`,
          },
        });
        if (err) throw err;

        if (data.session) {
          router.replace('/profile');
        } else {
          setInfo(tx('Account ban gaya! Email mein aaye link par click karein. Verification ke baad TaxiConnect khul jayega.'));
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
        router.replace('/bookings');
      }
    } catch (err) {
      setError(tx(friendlyAuthError(err.message)));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        <button
          type="button"
          onClick={() => { setMode('login'); setError(''); setInfo(''); }}
          className={`rounded-lg py-2 ${mode === 'login' ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
        >
          {tx("Login")}</button>
        <button
          type="button"
          onClick={() => { setMode('signup'); setError(''); setInfo(''); }}
          className={`rounded-lg py-2 ${mode === 'signup' ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
        >
          {tx("Naya account")}</button>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">
          {mode === 'signup' ? tx("Naya account banayein") : tx("Wapas aapka swagat hai")}
        </h1>

        {mode === 'signup' && (
          <>
            <div>
              <span className="label">Language / भाषा</span>
              <LanguageChooser />
            </div>
            <div>
              <span className="label">{tx("Aap kaun hain?")}</span>
              <div className="grid gap-2">
                {SIGNUP_ROLES.map((r) => (
                  <label
                    key={r}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${
                      role === r ? 'border-brand bg-brand-light' : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r}
                      checked={role === r}
                      onChange={() => setRole(r)}
                      className="mt-1"
                    />
                    <span>
                      <span className="block font-semibold text-slate-800">{tx(ROLE_LABELS[r])}</span>
                      <span className="text-slate-500">{tx(ROLE_HINTS[r])}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="label" htmlFor="fullName">{tx("Poora naam")}</label>
              <input
                id="fullName"
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>
          </>
        )}

        <div>
          <label className="label" htmlFor="email">{tx("Email")}</label>
          <input
            id="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="password">{tx("Password")}</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            minLength={mode === 'signup' ? 8 : undefined}
            required
          />
          {mode === 'signup' && (
            <p className="mt-1 text-xs text-slate-500">{tx("Kam se kam 8 akshar.")}</p>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {info && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{info}</p>}

        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? tx("Ruko...") : mode === 'signup' ? tx("Account banayein") : tx("Login karein")}
        </button>
      </form>
    </div>
  );
}
