import 'server-only';
import { ratingArgs } from './ratings';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import type { ActionResult } from '@/types/actions';
import { validTrial, type TrialSwipe } from './trial';
export async function importTrial(
  client: SupabaseClient<Database>,
  swipes: TrialSwipe[],
): Promise<ActionResult<{ imported: number; total: number; rated: number; unavailable?: number }>> {
  if (!validTrial(swipes)) return { ok: false, code: 'validation', message: 'Invalid trial choices.' };
  let imported = 0;
  let unavailable = 0;
  try {
    for (const swipe of swipes) {
      const { data, error } = await client.rpc('import_trial_action', {
        p_op_id: swipe.opId,
        ...ratingArgs(swipe.action),
        p_tmdb_movie_id: swipe.tmdbId,
      });
      // A trial can outlive a catalogue entry. Only skip this permanent failure.
      if (error?.message === 'unknown_movie') {
        unavailable++;
        continue;
      }
      if (error) throw error;
      if (data === 'recorded') imported++;
    }
    const states = () => client.from('swipe_states').select('id', { count: 'exact', head: true });
    const [all, rated] = await Promise.all([
      states().throwOnError(),
      states().in('latest_action', ['disliked', 'meh', 'watched', 'loved']).throwOnError(),
    ]);
    return { ok: true, data: { imported, total: all.count ?? 0, rated: rated.count ?? 0, ...(unavailable ? { unavailable } : {}) } };
  } catch {
    return { ok: false, code: 'save_failed', message: 'Could not save trial choices.' };
  }
}
