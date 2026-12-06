// Provider language badalte hi yeh set karta hai. Ank hamesha 0-9 (-u-nu-latn), taaki amount/phone sab jagah ek jaise dikhein.
let LOCALE = 'en-IN';
export function setFormatLocale(locale) {
  LOCALE = locale || 'en-IN';
}
const dateLocale = () => `${LOCALE}-u-nu-latn`;

export function formatDateTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString(dateLocale(), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatMoney(value) {
  if (value === null || value === undefined || value === '') return '';
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

// <input type="datetime-local"> ke liye value (local time)
export function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString(dateLocale(), {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}
