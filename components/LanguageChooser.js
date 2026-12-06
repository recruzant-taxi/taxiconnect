'use client';

import { LANGS } from '@/lib/i18n';
import { useLang } from '@/lib/i18n/provider';

// Teen buttons: English | हिन्दी | Hinglish (signup aur Profile > Language me)
export default function LanguageChooser() {
  const { lang, setLang } = useLang();
  return (
    <div className="seg" role="radiogroup" aria-label="Language">
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={lang === l.code}
          onClick={() => setLang(l.code)}
          className={`seg-item ${lang === l.code ? 'seg-item-on' : ''}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
