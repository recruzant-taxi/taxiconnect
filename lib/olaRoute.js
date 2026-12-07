import { supabase } from '@/lib/supabase';

// Browser se Ola Maps (server ke raaste): road km/samay, jagah ka coordinate, jagah ke suggestions.
// Kuch bhi gadbad ho to { error } ya null milta hai, aur app purane tarike par chala jata hai.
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

// India ke andar ki sahi coordinate? (null, 0,0 ya kachra nahi)
export function validCoord(c) {
  if (!c || c.lat === null || c.lat === undefined || c.lon === null || c.lon === undefined) return false;
  const a = Number(c.lat);
  const b = Number(c.lon);
  return Number.isFinite(a) && Number.isFinite(b) && a >= 5 && a <= 38 && b >= 67 && b <= 98;
}

async function token() {
  const { data } = await supabase.auth.getSession();
  return data && data.session ? data.session.access_token : null;
}

export async function getOlaRoute({ from, to, pickupAddress, fromCoord, toCoord }) {
  const fc = validCoord(fromCoord) ? { lat: Number(fromCoord.lat), lon: Number(fromCoord.lon) } : null;
  const tc = validCoord(toCoord) ? { lat: Number(toCoord.lat), lon: Number(toCoord.lon) } : null;
  if ((!fc && !(from || '').trim()) || (!tc && !(to || '').trim())) return { error: 'Place name missing.' };

  const a = fc ? `${fc.lat.toFixed(4)},${fc.lon.toFixed(4)}` : `${(pickupAddress || '').trim().toLowerCase()}|${from.trim().toLowerCase()}`;
  const b = tc ? `${tc.lat.toFixed(4)},${tc.lon.toFixed(4)}` : to.trim().toLowerCase();
  const key = `or3:${a}>${b}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  try {
    const t = await token();
    if (!t) return { error: 'Login token not found. Please log out and log in again.' };
    const res = await fetch('/api/route-km', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
      body: JSON.stringify({
        from: from || '',
        to: to || '',
        pickupAddress: pickupAddress || '',
        fromLat: fc ? fc.lat : null,
        fromLon: fc ? fc.lon : null,
        toLat: tc ? tc.lat : null,
        toLon: tc ? tc.lon : null,
      }),
    });
    if (!res.ok) {
      if (res.status === 404 && !(res.headers.get('content-type') || '').includes('json')) {
        return { error: 'New code is not deployed yet (/api/route-km not found).' };
      }
      const body = await res.json().catch(() => ({}));
      if (res.status === 503) return { error: 'OLA_MAPS_API_KEY is not set on the server. Add it in Vercel and redeploy.' };
      return { error: body.detail || body.error || `Km not available (code ${res.status}).` };
    }
    const out = await res.json();
    if (typeof out.km !== 'number') return { error: 'Unexpected reply from the distance service.' };
    cacheSet(key, out);
    return out;
  } catch {
    return { error: 'Could not reach the server. Check your internet.' };
  }
}

// Jagah ka naam -> { lat, lon } (Ola). Na mile to null.
export async function olaGeocode(place) {
  const q = (place || '').trim();
  if (q.length < 2) return null;
  const key = `og1:${q.toLowerCase()}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  try {
    const t = await token();
    if (!t) return null;
    const res = await fetch('/api/geocode', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` },
      body: JSON.stringify({ q }),
    });
    if (!res.ok) return null;
    const out = await res.json();
    if (!validCoord(out)) return null;
    cacheSet(key, out);
    return out;
  } catch {
    return null;
  }
}

// Type karte waqt suggestions: [{ id, text, short, main, secondary, lat, lon }]. Kuch gadbad ho to [].
export async function searchPlaces(q, signal) {
  try {
    const t = await token();
    if (!t) return [];
    const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`, { headers: { authorization: `Bearer ${t}` }, signal });
    if (!res.ok) return [];
    const out = await res.json();
    return Array.isArray(out.results) ? out.results : [];
  } catch {
    return [];
  }
}
