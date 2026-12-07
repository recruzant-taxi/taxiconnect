import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function requireServerConfig() {
  if (!url || !/^https:\/\//i.test(url)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is missing or invalid.');
  }
}

export function adminClient() {
  requireServerConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured.');
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Authenticate the bearer token with Supabase; never trust a user id sent in JSON.
export async function userFromRequest(request) {
  requireServerConfig();
  if (!anonKey) throw new Error('NEXT_PUBLIC_SUPABASE_ANON_KEY is not configured.');
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return null;
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(match[1]);
  if (error || !data?.user) return null;
  return data.user;
}

export function paymentsConfigured() {
  return Boolean(
    url &&
    anonKey &&
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}
