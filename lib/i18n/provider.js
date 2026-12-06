'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { translate, LANGS } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/lib/hooks';

const Ctx = createContext({ lang: 'en', setLang: () => {}, t: (k) => k });
const valid = (code) => LANGS.some((l) => l.code === code);

export function LanguageProvider({ initialLang = 'en', children }) {
  const [lang, setLangState] = useState(valid(initialLang) ? initialLang : 'en');

  // persist=true: cookie + account (login hai to) me bhi save hota hai, taaki doosre phone par bhi wahi language rahe
  const setLang = useCallback((code, { persist = true } = {}) => {
    if (!valid(code)) return;
    setLangState(code);
    try {
      document.cookie = `tc_lang=${code}; path=/; max-age=31536000; samesite=lax`;
      window.localStorage.setItem('tc_lang', code);
      document.documentElement.lang = code === 'hi' ? 'hi' : 'en';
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

  const value = useMemo(() => ({ lang, setLang, t: (key, args) => translate(lang, key, args) }), [lang, setLang]);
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
    if (valid(saved)) {
      if (saved !== lang) setLang(saved, { persist: false });
    } else {
      setLang(lang); // account me abhi ki language save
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
