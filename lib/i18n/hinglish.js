import en from '@/lib/i18n/en';

// Source strings in TaxiConnect are written in everyday Hinglish.
// Returning each source key keeps the app in Hinglish instead of falling back to English.
const hinglish = Object.fromEntries(Object.keys(en).map((key) => [key, key]));

export default hinglish;
