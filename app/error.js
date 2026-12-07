'use client';

import { useT } from '@/lib/i18n/provider';

export default function AppError({ error, reset }) {
  const tx = useT();
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
      <h1 className="text-xl font-bold text-slate-900">{tx("Something went wrong")}</h1>
      <p className="text-sm text-slate-600">
        {tx("The page could not finish loading. Please retry. Your saved data has not been intentionally changed.")}
      </p>
      {process.env.NODE_ENV === 'development' && error?.message && (
        <pre className="overflow-auto rounded-xl bg-slate-100 p-3 text-left text-xs">{error.message}</pre>
      )}
      <button type="button" onClick={() => reset()} className="btn-primary">{tx("Try again")}</button>
    </main>
  );
}
