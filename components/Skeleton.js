'use client';

import { useT } from '@/lib/i18n/provider';
// Data aane se pehle card jaisa dhancha, taaki app tez lage
export default function CardSkeleton({ count = 3 }) {
  const tx = useT();
  return (
    <div className="space-y-3" aria-busy="true" aria-label={tx("Load ho raha hai")}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse rounded-3xl bg-white p-4 shadow-sm">
          <div className="h-3 w-1/3 rounded bg-slate-200" />
          <div className="mt-3 h-5 w-2/3 rounded bg-slate-200" />
          <div className="mt-3 h-3 w-1/2 rounded bg-slate-100" />
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="h-10 rounded-2xl bg-slate-100" />
            <div className="h-10 rounded-2xl bg-slate-100" />
            <div className="h-10 rounded-2xl bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
