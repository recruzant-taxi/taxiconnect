import { NextResponse } from 'next/server';
import { userFromRequest } from '@/lib/serverSupabase';
import { DOC_TYPES } from '@/lib/docs';
import { consumeUserRateLimit, rateLimitResponse } from '@/lib/serverRateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Document ki photo/PDF se issue date, expiry date aur number padhta hai.
// ANTHROPIC_API_KEY na ho to 503 deta hai aur app me dates khud bharni hoti hain.
export async function POST(request) {
  const user = await userFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 });
  const limit = await consumeUserRateLimit(user.id, 'document_extract', 8, 600);
  if (!limit.allowed) {
    const result = rateLimitResponse(limit);
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 4_500_000) return NextResponse.json({ error: 'The file is too large. Please enter the dates yourself.' }, { status: 413 });
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'Auto-detect is not available right now. Please enter the dates yourself.' }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  if (!body || !DOC_TYPES[body.doc_type] || !ALLOWED.includes(body.media_type) || typeof body.data !== 'string') {
    return NextResponse.json({ error: 'The file is not valid.' }, { status: 400 });
  }
  if (body.data.length > 4_200_000) {
    return NextResponse.json({ error: 'The file is too large (keep it under 3 MB). Please enter the dates yourself.' }, { status: 413 });
  }

  const label = DOC_TYPES[body.doc_type].label;
  const prompt =
    `This is an Indian vehicle/driver document: ${label}. Read it and reply with ONLY a JSON object, no other text:\n` +
    `{"issue_date": "YYYY-MM-DD" or null, "expiry_date": "YYYY-MM-DD" or null, "doc_number": string or null}\n` +
    `issue_date is the date of issue or the start of validity (for insurance, the policy start date). ` +
    `expiry_date is the "valid until" or expiry date (for insurance, the policy end date). ` +
    `Indian dates like 05/03/2026 are DD/MM/YYYY (day first). ` +
    `If a value is not clearly visible, use null. Do not guess.`;

  const block =
    body.media_type === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: body.media_type, data: body.data } }
      : { type: 'image', source: { type: 'base64', media_type: body.media_type, data: body.data } };

  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        messages: [{ role: 'user', content: [block, { type: 'text', text: prompt }] }],
      }),
    });
  } catch {
    return NextResponse.json({ error: "Auto-detect failed. Please enter the dates yourself." }, { status: 502 });
  }
  if (!res.ok) {
    return NextResponse.json({ error: "Auto-detect failed. Please enter the dates yourself." }, { status: 502 });
  }

  const out = await res.json();
  const text = (out.content || []).map((c) => c.text || '').join('');
  const match = text.match(/\{[\s\S]*\}/);
  let parsed = {};
  try {
    parsed = match ? JSON.parse(match[0]) : {};
  } catch {
    parsed = {};
  }
  const clean = (v) => (typeof v === 'string' && DATE_RE.test(v) ? v : null);
  return NextResponse.json({
    issue_date: clean(parsed.issue_date),
    expiry_date: clean(parsed.expiry_date),
    doc_number: typeof parsed.doc_number === 'string' ? parsed.doc_number.slice(0, 40) : null,
  });
}
