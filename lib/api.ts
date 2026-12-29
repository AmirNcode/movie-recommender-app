import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { jsonFailure } from '@/lib/http';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/types/supabase';

type SignedIn = { userId: string; client: SupabaseClient<Database> };

/**
 * Runs a route for whoever is signed in, within the rate limit of that name.
 * `failed` is what the person reads when it throws.
 */
export async function asUser(
  limit: string,
  failed: string,
  run: (user: SignedIn) => Promise<Response>
): Promise<Response> {
  try {
    const client = await createClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return jsonFailure({ ok: false, code: 'unauthorized', message: 'Please sign in to continue.' });

    const check = await checkRateLimit(await getClientIp(), limit, user.id);
    if (!check.allowed) {
      return jsonFailure({
        ok: false,
        code: 'rate_limited',
        message: 'Too many requests. Try again in a moment.',
        retryAfter: check.retryAfter,
      });
    }
    return await run({ userId: user.id, client });
  } catch (error) {
    logger.error('API_ROUTE_FAILED', { limit, error: String(error) });
    return jsonFailure({ ok: false, code: 'load_failed', message: failed });
  }
}
