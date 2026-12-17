import { adminClient } from '@/lib/serverSupabase';

// Shared database-backed rate limiting; requires Round 15 SQL migration.
export async function consumeUserRateLimit(userId, action, limit, windowSeconds) {
  try {
    const { data, error } = await adminClient().rpc('tc_consume_api_rate_limit', {
      p_user_id: userId,
      p_action: action,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error || typeof data !== 'boolean') {
      return { allowed: false, unavailable: true };
    }
    return { allowed: data, unavailable: false };
  } catch {
    return { allowed: false, unavailable: true };
  }
}

export function rateLimitResponse(result) {
  if (result.unavailable) {
    return { status: 503, error: 'Security limit service is temporarily unavailable. Please try again shortly.' };
  }
  return { status: 429, error: 'Too many requests. Please wait a moment and try again.' };
}
