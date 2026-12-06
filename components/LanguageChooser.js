'use client';

import { LANGS } from '@/lib/i18n';
import { useLang } from '@/lib/i18n/provider';

// Saari languages ke buttons (2 column). Signup aur Profile > Language me.
export default function LanguageChooser() {
  const { lang, setLang } = useLang();
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Language">
      {LANGS.map((l) => {
        const on = lang === l.code;
        return (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={on}
            lang={l.htmlLang}
            onClick={() => setLang(l.code)}
            className={`rounded-xl border px-3 py-2.5 text-center text-sm font-semibold leading-snug transition ${
              on ? 'border-brand bg-brand-light text-brand' : 'border-slate-200 bg-white text-slate-700 active:bg-slate-50'
            }`}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}
