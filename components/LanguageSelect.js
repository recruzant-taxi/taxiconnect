'use client';

import { LANGS } from '@/lib/i18n';
import { useLang } from '@/lib/i18n/provider';

// Chhota language chunne wala dropdown (English, हिन्दी, Hinglish)
export default function LanguageSelect() {
  const { lang, setLang } = useLang();
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Language</span>
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        className="h-9 rounded-full bg-surface px-2 text-xs font-semibold text-slate-600 outline-none hover:bg-slate-200"
        aria-label="Language"
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>{l.label}</option>
        ))}
      </select>
    </label>
  );
}
