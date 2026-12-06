import { supabase } from '@/lib/supabase';

// Google Maps ke hisaab se road km aur samay (server route /api/route-km se).
// Kuch bhi gadbad ho (key nahi, internet nahi, jagah nahi mili) to null deta hai,
// aur map purane OpenStreetMap tarike par chala jata hai.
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
    if (!token) return null;
    const res = await fetch('/api/route-km', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ from, to, pickupAddress: pickupAddress || '' }),
    });
    if (!res.ok) return null;
    const out = await res.json();
    if (typeof out.km !== 'number') return null;
    cacheSet(key, out);
    return out;
  } catch {
    return null;
  }
}
