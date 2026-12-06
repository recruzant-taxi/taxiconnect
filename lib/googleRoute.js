import { supabase } from '@/lib/supabase';

// Google Maps ke hisaab se road km aur samay (server route /api/route-km se).
// Kuch bhi gadbad ho to { error: 'wajah' } deta hai, aur map purane OpenStreetMap tarike par chala jata hai
// (wajah card par dikhai jati hai, taaki pata chale kya theek karna hai).
function cacheGet(key) {
  try {
    const v = window.localStorage.getItem(`tcmap:${key}`);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
function cacheSet(key, value) {
  try {
    window.localStorage.setItem(`tcmap:${key}`, JSON.stringify(value));
  } catch {
    // storage full ya band hai, koi baat nahi
  }
}

export async function getGoogleRoute({ from, to, pickupAddress }) {
  const key = `gr1:${(pickupAddress || '').trim().toLowerCase()}|${from.trim().toLowerCase()}|${to.trim().toLowerCase()}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) return { error: 'Login token nahi mila. Logout karke dobara login karein.' };
    const res = await fetch('/api/route-km', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ from, to, pickupAddress: pickupAddress || '' }),
    });
    if (!res.ok) {
      if (res.status === 404 && !(res.headers.get('content-type') || '').includes('json')) {
        return { error: 'Naya code deploy nahi hua (/api/route-km nahi mila). GitHub par files daal kar Vercel me deploy dekhein.' };
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 503) {
        return { error: 'GOOGLE_MAPS_API_KEY server par nahi mili. Vercel me daal kar Redeploy karein.' };
      }
      return { error: body.detail || body.error || `Google km nahi mila (code ${res.status}).` };
    }
    const out = await res.json();
    if (typeof out.km !== 'number') return { error: 'Google ka jawab samajh nahi aaya.' };
    cacheSet(key, out);
    return out;
  } catch {
    return { error: 'Server se jud nahi paaye. Internet check karein.' };
  }
}
