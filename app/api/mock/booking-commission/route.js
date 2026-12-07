import { NextResponse } from 'next/server';
import { adminClient, userFromRequest } from '@/lib/serverSupabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (body, status = 200) => NextResponse.json(body, { status });

export async function POST(request) {
  // Mock success must never be available in production, even if a variable is mis-set.
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL_ENV === 'production' ||
    process.env.MOCK_PAYMENTS_ENABLED !== 'true'
  ) {
    return json({ error: 'Mock payments are disabled.' }, 404);
  }

  try {
    const user = await userFromRequest(request);
    if (!user) return json({ error: 'Login required.' }, 401);

    const body = await request.json();
    const bookingId = body?.bookingId;
    if (typeof bookingId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
      return json({ error: 'Invalid booking ID.' }, 400);
    }

    const admin = adminClient();
    const { data, error } = await admin.rpc('tc_mark_mock_commission_paid', {
      p_booking: bookingId,
      p_actor: user.id,
    });
    if (error) {
      const status = /Sirf assigned driver|valid nahi|nahi mila/i.test(error.message) ? 403 : 400;
      return json({ error: error.message || 'Mock payment failed.' }, status);
    }
    return json(data || { ok: true });
  } catch (error) {
    return json({ error: error?.message || 'Mock payment failed.' }, 500);
  }
}
