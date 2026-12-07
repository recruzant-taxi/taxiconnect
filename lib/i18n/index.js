import en from '@/lib/i18n/en';

// ---------------------------------------------------------------------------
// Language registry: languages ki list sirf yahin hai (layout, login, Profile,
// Navbar, pehli baar wali screen, sab yahin se padhte hain).
//
// NAYI LANGUAGE JODNE KE LIYE (2 kaam):
//   1. lib/i18n/<code>.js banayein (hi.js jaisa: `const mr = {...}; export default mr;`)
//   2. neeche LANGS me ek line jodein. Example (Marathi):
//      { code: 'mr', label: 'मराठी', englishName: 'Marathi', htmlLang: 'mr', locale: 'mr-IN',
//        choose: 'भाषा निवडा', load: () => import('@/lib/i18n/mr').then((m) => m.default) },
//
// Dictionary ki chaabi (key) app ka original text hai. Kisi language me chaabi na mile to
// English dikhta hai, aur English me bhi na mile to key hi dikh jata hai.
// ---------------------------------------------------------------------------
export const LANGS = [
  {
    code: 'en',
    label: 'English',
    englishName: 'English',
    htmlLang: 'en-IN',
    locale: 'en-IN',
    choose: 'Choose your language',
    load: async () => en,
  },
  {
    code: 'hi',
    label: 'हिन्दी',
    englishName: 'Hindi',
    htmlLang: 'hi',
    locale: 'hi-IN',
    choose: 'अपनी भाषा चुनें',
    load: () => import('@/lib/i18n/hi').then((m) => m.default),
  },
  {
    code: 'hinglish',
    label: 'Hinglish',
    englishName: 'Hinglish',
    htmlLang: 'hi-Latn',
    locale: 'en-IN',
    choose: 'Apni language chunein',
    load: () => import('@/lib/i18n/hinglish').then((m) => m.default),
  },
];

export const DEFAULT_LANG = 'en';

export function isValidLang(code) {
  return typeof code === 'string' && LANGS.some((l) => l.code === code);
}

export function getLang(code) {
  return LANGS.find((l) => l.code === code) || LANGS[0];
}

// Is language ki dictionary (object). Load na ho paye to khali object (tab English dikhega).
export async function loadDict(code) {
  try {
    const dict = await getLang(code).load();
    return dict || {};
  } catch {
    return {};
  }
}

const has = (dict, key) => dict && Object.prototype.hasOwnProperty.call(dict, key);

function fill(text, args) {
  if (!args || !args.length) return text;
  return text.replace(/\{(\d+)\}/g, (m, i) => (args[Number(i)] !== undefined && args[Number(i)] !== null ? String(args[Number(i)]) : ''));
}

// dict me na mile -> English -> key
export function translateWith(dict, key, args) {
  if (typeof key !== 'string') return key;
  const text = has(dict, key) ? dict[key] : has(en, key) ? en[key] : key;
  return fill(text, args);
}
