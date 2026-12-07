import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';
import { autocomplete, cleanText, hasKey, okCoord } from '@/lib/serverOla';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Jagah ke suggestions (Ola Maps autocomplete). GET /api/places?q=roor&lat=..&lon=.. (lat/lon optional, paas ki jagah upar aati hai)
export async function GET(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  if (!hasKey()) return NextResponse.json({ error: 'Ola abhi chalu nahi hai.' }, { status: 503 });
  const { searchParams } = new URL(request.url);
  const q = cleanText(searchParams.get('q') || '', 80);
  if (q.length < 3) return NextResponse.json({ results: [] });
  const lat = searchParams.get('lat');
  const lon = searchParams.get('lon');
  const bias = okCoord(lat, lon) ? { lat: Number(lat), lon: Number(lon) } : null;
  try {
    return NextResponse.json({ results: await autocomplete(q, bias) });
  } catch (e) {
    return NextResponse.json({ error: 'Suggestions nahi mile.', detail: e && e.message ? e.message : '' }, { status: 502 });
  }
}
