import en from '@/lib/i18n/en';
import hi from '@/lib/i18n/hi';

export const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'hinglish', label: 'Hinglish' },
];

const DICTS = { en, hi };

function fill(text, args) {
  if (!args || !args.length) return text;
  return text.replace(/\{(\d+)\}/g, (m, i) => (args[Number(i)] !== undefined && args[Number(i)] !== null ? String(args[Number(i)]) : ''));
}

// App ke saare text pehle Hinglish me likhe gaye the, wahi "key" hai.
// hinglish = key jaisa hi, en/hi = dictionary se. Dictionary me na mile to Hinglish hi dikhta hai.
export function translate(lang, key, args) {
  if (typeof key !== 'string') return key;
  const dict = DICTS[lang];
  const text = dict && Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  return fill(text, args);
}
