import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE = 500;

// Server ki yaad: ek hi route baar-baar poochne par Google ko dobara call nahi jati (paise bachte hain).
const cache = new Map();

function clean(s) {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

async function askGoogle(originAddress, destAddress) {
  const res = await fetch(ROUTES_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Goog-Api-Key': process.env.GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.legs.startLocation,routes.legs.endLocation',
    },
    body: JSON.stringify({
      origin: { address: originAddress },
      destination: { address: destAddress },
      travelMode: 'DRIVE',
      regionCode: 'IN',
      languageCode: 'en-IN',
      units: 'METRIC',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data && data.error && data.error.message) || '';
    return { ok: false, status: res.status, message: String(message).slice(0, 300) };
  }
  const r = data.routes && data.routes[0];
  const leg = r && r.legs && r.legs[0];
  if (!r || !leg || typeof r.distanceMeters !== 'number') return { ok: false, status: 404 };
  return {
    ok: true,
    km: r.distanceMeters / 1000,
    minutes: parseInt(String(r.duration || '0').replace('s', ''), 10) / 60,
    start: { lat: leg.startLocation.latLng.latitude, lon: leg.startLocation.latLng.longitude },
    end: { lat: leg.endLocation.latLng.latitude, lon: leg.endLocation.latLng.longitude },
  };
}

// Google Maps ke hisaab se road km aur samay. GOOGLE_MAPS_API_KEY na ho to 503 deta hai
// aur app apne aap purane (OpenStreetMap) tarike par chala jata hai.
export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  if (!process.env.GOOGLE_MAPS_API_KEY) {
    return NextResponse.json({ error: 'Google km abhi chalu nahi hai.' }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const from = clean(body && body.from);
  const to = clean(body && body.to);
  const pickup = clean(body && body.pickupAddress);
  if (!from || !to) return NextResponse.json({ error: 'Shehar ka naam chahiye.' }, { status: 400 });

  const cacheKey = `${pickup.toLowerCase()}|${from.toLowerCase()}|${to.toLowerCase()}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) return NextResponse.json(hit.value);

  const dest = `${to}, India`;
  let out = null;
  try {
    // Pehle pickup address ke saath, na mile to sirf shehar ke naam se
    if (pickup) out = await askGoogle(`${pickup}, ${from}, India`, dest);
    if (!out || !out.ok) out = await askGoogle(`${from}, India`, dest);
  } catch {
    return NextResponse.json({ error: 'Google se km nahi mil paaya.' }, { status: 502 });
  }
  if (!out.ok) {
    const status = out.status === 404 || out.status === 400 ? 404 : 502;
    return NextResponse.json(
      { error: 'Google se km nahi mil paaya.', detail: `Google ${out.status}: ${out.message || ''}`.trim() },
      { status }
    );
  }

  const value = { km: out.km, minutes: out.minutes, start: out.start, end: out.end };
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, { at: Date.now(), value });
  return NextResponse.json(value);
}
