'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';
import { ROLE_LABELS, ROLE_HINTS, SIGNUP_ROLES, friendlyAuthError } from '@/lib/labels';

export default function LoginPage() {
  const router = useRouter();
  const session = useSession();

  const [mode, setMode] = useState('login'); // 'login' ya 'signup'
  const [role, setRole] = useState('driver');
  const [fullName, setFullName] = useState('');
  const [refCode, setRefCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Home page se "Free me shuru karein" dabane par signup form khule
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'signup') setMode('signup');
    const ref = params.get('ref');
    if (ref) {
      setRefCode(ref.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
      setMode('signup');
    }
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
      setError("Supabase keys are not set. See step 3 of the README.");
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        if (fullName.trim().length < 2) throw new Error("Enter your full name");
        if (password.length < 8) throw new Error("Keep the password at least 8 characters");

        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { role, full_name: fullName.trim(), ...(refCode.trim() ? { referral_code: refCode.trim().toUpperCase() } : {}) } },
        });
        if (err) throw err;

        if (data.session) {
          router.replace('/profile');
        } else {
          setInfo("Account created! Open the link sent to your email to confirm, then log in.");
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
      setError(friendlyAuthError(err.message));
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
          Login</button>
        <button
          type="button"
          onClick={() => { setMode('signup'); setError(''); setInfo(''); }}
          className={`rounded-lg py-2 ${mode === 'signup' ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
        >
          New account</button>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <h1 className="text-xl font-bold text-brand">
          {mode === 'signup' ? "Create a new account" : "Welcome back"}
        </h1>

        {mode === 'signup' && (
          <>
            <div>
              <span className="label">Who are you?</span>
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
                      <span className="block font-semibold text-slate-800">{ROLE_LABELS[r]}</span>
                      <span className="text-slate-500">{ROLE_HINTS[r]}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="label" htmlFor="fullName">Full name</label>
              <input
                id="fullName"
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="refCode">Referral code (optional)</label>
              <input
                id="refCode"
                className="input uppercase"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                placeholder="e.g. 7F3A9C2"
                autoComplete="off"
              />
            </div>
          </>
        )}

        <div>
          <label className="label" htmlFor="email">Email</label>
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
          <label className="label" htmlFor="password">Password</label>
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
            <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {info && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{info}</p>}

        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? "Wait..." : mode === 'signup' ? "Create account" : "Log in"}
        </button>
      </form>
    </div>
  );
}
