import { jsonFailure, jsonPrivate } from '@/lib/http';
import { parseLibraryQuery } from '@/lib/library-query';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { loadLibrary } from '@/lib/shelf';
import { createClient } from '@/lib/supabase/server';

/** One page of the signed-in person's library: ?list=&q=&beforeAt=&beforeId= */
export async function GET(request: Request) {
  const query = parseLibraryQuery(new URL(request.url).searchParams);
  if (!query) return jsonFailure({ ok: false, code: 'validation', message: 'That list does not exist.' });

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return jsonFailure({ ok: false, code: 'unauthorized', message: 'Please sign in to continue.' });

    const limit = await checkRateLimit(await getClientIp(), 'getLibrary', user.id);
    if (!limit.allowed) {
      return jsonFailure({
        ok: false,
        code: 'rate_limited',
        message: 'Too many requests. Try again in a moment.',
        retryAfter: limit.retryAfter,
      });
    }

    const result = await loadLibrary(supabase, query.list, query.search, query.before);
    return result.ok ? jsonPrivate(result.data) : jsonFailure(result);
  } catch (error) {
    logger.error('GET_LIBRARY_FAILED', { error: String(error) });
    return jsonFailure({ ok: false, code: 'load_failed', message: 'Your library did not load. Try again.' });
  }
}
