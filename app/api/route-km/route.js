import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE = 'https://api.olamaps.io';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 500;

// Server ki yaad: wahi shehar/route dobara poochne par Ola ko call nahi jati (free limit bachti hai).
const cache = new Map();
function remember(key, value) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}
function recall(key) {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < TTL_MS ? hit.value : null;
}

function clean(s) {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

async function olaFetch(path, params, method = 'GET') {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('api_key', process.env.OLA_MAPS_API_KEY);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'X-Request-Id': crypto.randomUUID() },
      signal: ctl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const why =
        data.reason || data.message || data.error_message || (data.error && (data.error.message || data.error)) || '';
      const err = new Error(`Ola ${res.status}: ${String(why).slice(0, 200)}`.trim());
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Shehar/pata ka naam -> coordinates (Ola Geocoding). Na mile to null.
async function geocode(place) {
  const key = `g:${place.toLowerCase()}`;
  const hit = recall(key);
  if (hit) return hit;
  const data = await olaFetch('/places/v1/geocode', { address: place });
  const list = Array.isArray(data.geocodingResults) ? data.geocodingResults : [];
  // Shehar/kasbe (locality) ko tarjeeh, warna pehla result
  const best = list.find((r) => Array.isArray(r.layer) && r.layer.includes('locality')) || list[0];
  const loc = best && best.geometry && best.geometry.location;
  if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') return null;
  const out = { lat: loc.lat, lon: loc.lng };
  remember(key, out);
  return out;
}

// Do points ke beech road km aur samay (Ola Directions, gaadi ke hisaab se)
function readLeg(data) {
  const leg = data.routes && data.routes[0] && data.routes[0].legs && data.routes[0].legs[0];
  if (!leg || typeof leg.distance !== 'number') return null;
  return { km: leg.distance / 1000, minutes: Number.isFinite(Number(leg.duration)) ? Number(leg.duration) / 60 : null };
}

async function drive(a, b) {
  const params = {
    origin: `${a.lat},${a.lon}`,
    destination: `${b.lat},${b.lon}`,
    mode: 'driving', // saaf likha hai, taaki samay paidal ya cycle ka na aaye
    steps: 'false',
    overview: 'false',
    alternatives: 'false',
  };
  try {
    const full = readLeg(await olaFetch('/routing/v1/directions', params, 'POST'));
    if (full) return full;
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw e;
  }
  // Poora Directions na chale to Basic se sirf km lo (uska samay bharosemand nahi, isliye minutes null)
  const { mode, ...basicParams } = params;
  const basic = readLeg(await olaFetch('/routing/v1/directions/basic', basicParams, 'POST'));
  return basic ? { km: basic.km, minutes: null } : null;
}

// Ola Maps ke hisaab se road km aur samay. OLA_MAPS_API_KEY na ho to 503 deta hai
// aur app apne aap purane (OpenStreetMap) tarike par chala jata hai.
export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  if (!process.env.OLA_MAPS_API_KEY) {
    return NextResponse.json({ error: 'Ola km abhi chalu nahi hai.' }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const from = clean(body && body.from);
  const to = clean(body && body.to);
  const pickup = clean(body && body.pickupAddress);
  if (!from || !to) return NextResponse.json({ error: 'Shehar ka naam chahiye.' }, { status: 400 });

  const cacheKey = `r2:${pickup.toLowerCase()}|${from.toLowerCase()}|${to.toLowerCase()}`;
  const hit = recall(cacheKey);
  if (hit) return NextResponse.json(hit);

  try {
    let start = null;
    if (pickup) start = await geocode(`${pickup}, ${from}, India`).catch(() => null);
    if (!start) start = await geocode(`${from}, India`);
    const end = await geocode(`${to}, India`);
    if (!start || !end) {
      return NextResponse.json({ error: 'Ola ko shehar nahi mila.', detail: 'In shehron ki location Ola me nahi mili.' }, { status: 404 });
    }
    const r = await drive(start, end);
    if (!r) {
      return NextResponse.json({ error: 'Ola se route nahi mila.', detail: 'Dono jagah ke beech Ola ko road route nahi mila.' }, { status: 404 });
    }
    const value = { km: r.km, minutes: r.minutes, start, end };
    remember(cacheKey, value);
    return NextResponse.json(value);
  } catch (e) {
    return NextResponse.json(
      { error: 'Ola se km nahi mil paaya.', detail: e && e.message ? e.message : 'Ola se jud nahi paaye.' },
      { status: 502 }
    );
  }
}
