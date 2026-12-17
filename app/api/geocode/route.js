import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';
import { cleanText, geocode, hasKey } from '@/lib/serverOla';
import { consumeUserRateLimit, rateLimitResponse } from '@/lib/serverRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Jagah ka naam -> coordinates (Ola Maps). Body: { q }. Na mile to 404 (app tab purane tarike par chala jata hai).
export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  const limit = await consumeUserRateLimit(user.id, 'geocode', 30, 60);
  if (!limit.allowed) {
    const result = rateLimitResponse(limit);
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  if (!hasKey()) return NextResponse.json({ error: 'Ola abhi chalu nahi hai.' }, { status: 503 });
  const body = await request.json().catch(() => null);
  const q = cleanText(body && body.q, 160);
  if (q.length < 2) return NextResponse.json({ error: 'Jagah ka naam chahiye.' }, { status: 400 });
  try {
    const out = await geocode(q);
    if (!out) return NextResponse.json({ error: 'Jagah nahi mili.' }, { status: 404 });
    return NextResponse.json(out);
  } catch {
    return NextResponse.json({ error: 'Ola se jud nahi paaye.' }, { status: 502 });
  }
}
