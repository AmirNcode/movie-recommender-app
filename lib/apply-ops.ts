import 'server-only';
import { ratingArgs } from './ratings';

import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';
import type { OpResult, OutboxOp } from '@/lib/outbox';
import type { Database } from '@/types/supabase';

type Client = SupabaseClient<Database>;

/**
 * Saves swipes in order, as whoever `client` is signed in as. Stops at the
 * first one that may work later, because the ones after it can depend on it.
 */
export async function applyOps(client: Client, ops: OutboxOp[]): Promise<OpResult[]> {
  const results: OpResult[] = [];
  for (const op of ops) {
    const status = await applyOne(client, op);
    if (status === 'retry') break;
    results.push({ id: op.id, status });
  }
  return [...results, ...ops.slice(results.length).map(({ id }): OpResult => ({ id, status: 'retry' }))];
}

async function applyOne(client: Client, op: OutboxOp): Promise<OpResult['status']> {
  let message: string;
  try {
    const { error } = await call(client, op);
    if (!error) return 'done';
    message = error.message;
  } catch (error) {
    message = String(error);
  }
  logger.warn('CARD_ACTION_FAILED', { kind: op.kind, error: message });
  return message === 'unknown_movie' ? 'rejected' : 'retry';
}

function call(client: Client, op: OutboxOp) {
  switch (op.kind) {
    case 'act':
      return client.rpc('record_card_action', { p_op_id: op.id, p_tmdb_movie_id: op.tmdbId, ...ratingArgs(op.action) });
    case 'undo':
      // 'not_found' and 'superseded' are answers, not errors: nothing is left to do.
      // An undo needs no id of its own: a second one finds nothing to reverse.
      return client.rpc('undo_card_action', { p_op_id: op.targetId });
    case 'forget':
      return client.rpc('forget_movie', { p_op_id: op.id, p_tmdb_movie_id: op.tmdbId });
  }
}
