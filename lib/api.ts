import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { jsonFailure } from '@/lib/http';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { createClient } from '@/lib/supabase/server';
import type { ActionFailure } from '@/types/actions';
import type { Database } from '@/types/supabase';

type SignedIn = { userId: string; client: SupabaseClient<Database> };

/**
 * Whoever is signed in, if they are within the rate limit of that name. Throws
 * when we cannot tell, so that a short failure never looks like signing out.
 */
export async function signedInWithin(limit: string): Promise<({ ok: true } & SignedIn) | ActionFailure> {
  const client = await createClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (!user) {
    if (error && !isSignedOut(error)) throw error;
    return { ok: false, code: 'unauthorized', message: 'Please sign in to continue.' };
  }

  const check = await checkRateLimit(await getClientIp(), limit, user.id);
  if (!check.allowed) {
    return {
      ok: false,
      code: 'rate_limited',
      message: 'Too many requests. Try again in a moment.',
      retryAfter: check.retryAfter,
    };
  }
  return { ok: true, userId: user.id, client };
}

/** The session is missing or was refused, rather than the service failing. */
function isSignedOut({ status = 0 }: { status?: number }): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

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
    const user = await signedInWithin(limit);
    return user.ok ? await run(user) : jsonFailure(user);
  } catch (error) {
    logger.error('API_ROUTE_FAILED', { limit, error: String(error) });
    return jsonFailure({ ok: false, code: 'load_failed', message: failed });
  }
}
