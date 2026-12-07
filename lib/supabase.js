import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && key);

// Keys na milne par bhi build fail na ho, isliye placeholder diya hai.
// Asli keys .env.local ya Vercel ke Environment Variables me daalni hain.
// Bound stalled network requests so a lost connection cannot leave UI actions
// spinning forever. Caller-provided abort signals are preserved.
// Normal requests 30 second; file upload (storage) ko 3 minute, kyunki 8 MB ki photo/PDF slow mobile data par 30 second se zyada leti hai.
const isStorageWrite = (input, init) => {
  const target = typeof input === 'string' ? input : (input && input.url) || '';
  return target.includes('/storage/v1/object') && String(init.method || 'GET').toUpperCase() !== 'GET';
};

const requestTimeoutFetch = (input, init = {}) => {
  const controller = new AbortController();
  const limit = isStorageWrite(input, init) ? 180000 : 30000;
  const timeoutId = setTimeout(() => controller.abort(new Error('Request timed out. Please check your connection and retry.')), limit);
  const externalSignal = init.signal;
  const abortFromCaller = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) abortFromCaller();
    else externalSignal.addEventListener('abort', abortFromCaller, { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal })
    .finally(() => {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', abortFromCaller);
    });
};

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  key || 'placeholder-key',
  { global: { fetch: requestTimeoutFetch } }
);
