'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { LANGS } from '@/lib/i18n';
import { useLang } from '@/lib/i18n/provider';
import { useSession } from '@/lib/hooks';

// Public pages jahan customer bina app ke aata hai (bill link, terms, privacy): wahan language screen nahi aati
const SKIP = ['/bill', '/terms', '/privacy'];

// Pehli baar app kholne par poori screen ka "Choose your language".
// needsChoice: server batata hai (na tc_lang cookie hai, na tc_lang_set). Login hai to account ki language lagti hai, screen nahi aati.
export default function LanguageGate({ needsChoice }) {
  const pathname = usePathname() || '';
  const session = useSession();
  const { lang, setLang } = useLang();
  const [done, setDone] = useState(false);

  if (!needsChoice || done) return null;
  if (SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  if (session) return null;
  // session abhi check ho raha hai: safed parda (neeche ka page chamke nahi)
  if (session === undefined) return <div className="fixed inset-0 z-[100] bg-white" aria-hidden="true" />;

  async function choose(code) {
    await setLang(code);
    setDone(true);
  }

  const others = LANGS.filter((l) => l.code !== 'en').map((l) => l.choose);

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-label="Choose your language">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-5 py-10">
        <div className="text-center">
          <div className="text-4xl" aria-hidden="true">🌐</div>
          <h1 className="mt-3 text-2xl font-bold text-brand">Choose your language</h1>
          {others.length > 0 && <p className="mt-2 text-sm leading-relaxed text-slate-500">{others.join(' · ')}</p>}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Language">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={lang === l.code}
              onClick={() => choose(l.code)}
              className="rounded-2xl border border-slate-200 bg-white px-3 py-4 text-center transition hover:border-brand active:bg-brand-light"
            >
              <span lang={l.htmlLang} className="block text-lg font-bold leading-snug text-slate-900">{l.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{l.englishName}</span>
            </button>
          ))}
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">You can change this later in Profile › Language.</p>
      </div>
    </div>
  );
}
