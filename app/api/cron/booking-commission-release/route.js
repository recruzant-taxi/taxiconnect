import { NextResponse } from 'next/server';
import { adminClient } from '@/lib/serverSupabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const admin = adminClient();
    const { data, error } = await admin.rpc('tc_release_due_booking_commissions');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, released: data || 0 });
  } catch (error) {
    return NextResponse.json({ error: error?.message || 'Release check failed.' }, { status: 500 });
  }
}
