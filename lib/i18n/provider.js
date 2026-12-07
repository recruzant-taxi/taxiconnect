'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_LANG, getLang, isValidLang, loadDict, translateWith } from '@/lib/i18n';
import en from '@/lib/i18n/en';
import { setFormatLocale } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';

const Ctx = createContext({ lang: DEFAULT_LANG, setLang: async () => {}, t: (k) => k });

// initialDict: server (layout.js) us language ki dictionary bhej deta hai, taaki pehle English na chamke
export function LanguageProvider({ initialLang = DEFAULT_LANG, initialDict = null, children }) {
  const start = isValidLang(initialLang) ? initialLang : DEFAULT_LANG;
  const [lang, setLangState] = useState(start);
  const [dict, setDict] = useState(initialDict || (start === DEFAULT_LANG ? en : {}));
  useEffect(() => {
    setFormatLocale(getLang(lang).locale);
  }, [lang]);

  // persist=true: cookie + account (login hai to) me bhi save hota hai, taaki doosre phone par bhi wahi language rahe
  const setLang = useCallback(async (code, { persist = true } = {}) => {
    if (!isValidLang(code)) return;
    const next = await loadDict(code); // pehle dictionary aati hai, phir screen badalti hai (beech me English nahi chamakta)
    setDict(next);
    setLangState(code);
    setFormatLocale(getLang(code).locale);
    try {
      document.cookie = `tc_lang=${code}; path=/; max-age=31536000; samesite=lax`;
      document.cookie = `tc_lang_set=1; path=/; max-age=31536000; samesite=lax`; // language chun li gayi (pehli baar wali screen dobara nahi aayegi)
      window.localStorage.setItem('tc_lang', code);
      document.documentElement.lang = getLang(code).htmlLang;
    } catch {
      // cookie na likh paye to bhi is session me language badal jayegi
    }
    if (persist) {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data.session && data.session.user.user_metadata?.language !== code) {
            return supabase.auth.updateUser({ data: { language: code } });
          }
          return null;
        })
        .catch(() => {});
    }
  }, []);

  const value = useMemo(() => ({ lang, setLang, t: (key, args) => translateWith(dict, key, args) }), [lang, dict, setLang]);
  return (
    <Ctx.Provider value={value}>
      <LanguageSync />
      {children}
    </Ctx.Provider>
  );
}

// Login karte hi account me save ki hui language lagti hai. Pehli baar login ho to abhi ki language account me save ho jati hai.
function LanguageSync() {
  const session = useSession();
  const { lang, setLang } = useContext(Ctx);
  const done = useRef(false);

  useEffect(() => {
    if (!session) {
      done.current = false; // logout ke baad agla user apni language le sake
      return;
    }
    if (done.current) return;
    done.current = true;
    const saved = session.user.user_metadata?.language;
    if (isValidLang(saved)) {
      if (saved !== lang) setLang(saved, { persist: false });
    } else {
      setLang(lang); // account me abhi ki language save (purani/band ho chuki language ho to bhi yahin theek ho jati hai)
    }
  }, [session, lang, setLang]);

  return null;
}

export function useT() {
  return useContext(Ctx).t;
}

export function useLang() {
  const { lang, setLang } = useContext(Ctx);
  return { lang, setLang };
}
