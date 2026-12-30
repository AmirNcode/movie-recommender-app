import 'server-only';
import { logger } from '@/lib/logger';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * What this person called themselves in their latest Movie Night, or ''.
 * Only pass an id that came from the session.
 */
export async function lastNickname(userId: string): Promise<string> {
  try {
    const { data } = await createAdminClient()!
      .from('night_members')
      .select('nickname')
      .eq('account', userId)
      .order('joined_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .throwOnError();
    return data?.nickname ?? '';
  } catch (error) {
    logger.warn('LAST_NICKNAME_FAILED', { error: error instanceof Error ? error.name : 'unknown' });
    return '';
  }
}
