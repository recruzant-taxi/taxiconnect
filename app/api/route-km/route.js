import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';
import { cleanText, drive, geocode, hasKey, okCoord, recall, remember } from '@/lib/serverOla';
import { consumeUserRateLimit, rateLimitResponse } from '@/lib/serverRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Ola Maps ke hisaab se road km aur samay.
// Body: { from, to, pickupAddress } (naam se) ya { fromLat, fromLon, toLat, toLon } (chuni hui jagah, sabse sahi).
// Dono me se kuch bhi mila-jula bhi chalta hai. OLA_MAPS_API_KEY na ho to 503, aur app purane tarike par chala jata hai.
export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  const limit = await consumeUserRateLimit(user.id, 'route_km', 20, 60);
  if (!limit.allowed) {
    const result = rateLimitResponse(limit);
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (!hasKey()) return NextResponse.json({ error: 'Ola km abhi chalu nahi hai.' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const from = cleanText(body && body.from);
  const to = cleanText(body && body.to);
  const pickup = cleanText(body && body.pickupAddress);
  const fc = okCoord(body && body.fromLat, body && body.fromLon);
  const tc = okCoord(body && body.toLat, body && body.toLon);
  if ((!fc && !from) || (!tc && !to)) return NextResponse.json({ error: 'Jagah ka naam chahiye.' }, { status: 400 });

  const cacheKey = `r3:${fc ? `${Number(body.fromLat).toFixed(4)},${Number(body.fromLon).toFixed(4)}` : `${pickup.toLowerCase()}|${from.toLowerCase()}`}>${
    tc ? `${Number(body.toLat).toFixed(4)},${Number(body.toLon).toFixed(4)}` : to.toLowerCase()
  }`;
  const hit = recall(cacheKey);
  if (hit) return NextResponse.json(hit);

  try {
    let start = fc ? { lat: Number(body.fromLat), lon: Number(body.fromLon) } : null;
    if (!start && pickup) start = await geocode(`${pickup}, ${from}, India`).catch(() => null);
    if (!start) start = await geocode(`${from}, India`);
    const end = tc ? { lat: Number(body.toLat), lon: Number(body.toLon) } : await geocode(`${to}, India`);
    if (!start || !end) {
      return NextResponse.json({ error: 'Ola ko jagah nahi mili.' }, { status: 404 });
    }
    const r = await drive(start, end);
    if (!r) {
      return NextResponse.json({ error: 'Ola se route nahi mila.' }, { status: 404 });
    }
    const value = { km: r.km, minutes: r.minutes, start, end };
    remember(cacheKey, value);
    return NextResponse.json(value);
  } catch {
    return NextResponse.json({ error: 'Ola se km nahi mil paaya.' }, { status: 502 });
  }
}
