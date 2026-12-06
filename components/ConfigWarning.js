'use client';

import { isSupabaseConfigured } from '@/lib/supabase';
import { useT } from '@/lib/i18n/provider';

export default function ConfigWarning() {
  const tx = useT();
  if (isSupabaseConfigured) return null;
  return (
    <div className="bg-red-50 px-4 py-3 text-center text-sm text-red-700">
      {tx("Supabase ki keys nahi mili. Vercel me NEXT_PUBLIC_SUPABASE_URL aur NEXT_PUBLIC_SUPABASE_ANON_KEY daalkar dobara deploy karein.")}</div>
  );
}
