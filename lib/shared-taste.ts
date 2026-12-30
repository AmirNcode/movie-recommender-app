import 'server-only';
import { cache } from 'react';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTasteCard, type TasteCard } from '@/lib/taste-card';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export type SharedTaste = { id: string; card: TasteCard; revision: string };

/** The link people share. It changes with every revision, so that chat apps fetch a new preview. */
export const tastePath = ({ id, revision }: Pick<SharedTaste, 'id' | 'revision'>) => `/t/${id}?v=${revision}`;

/**
 * A shared card, for anyone with its link, or null when there is none. Never
 * says whose it is. Throws when it cannot be read, which is not the same.
 */
export const getSharedTaste = cache(async (id: string): Promise<SharedTaste | null> => {
  if (!isUuid(id)) return null;
  const row = await readRow('id', id);
  return row && isTasteCard(row.card) ? { id: row.id, card: row.card, revision: row.revision } : null;
});

/** Null when this person never shared a card. `isShared` is false after they stopped. */
export async function getOwnSharedTaste(
  userId: string
): Promise<(Pick<SharedTaste, 'id' | 'revision'> & { name: string | null; isShared: boolean }) | null> {
  const row = await readRow('user_id', userId);
  if (!row) return null;
  // Also when the stored card can no longer be read, so that it can be replaced.
  return { id: row.id, revision: row.revision, isShared: row.card !== null, name: isTasteCard(row.card) ? row.card.name : null };
}

async function readRow(column: 'id' | 'user_id', value: string) {
  const { data, error } = await createAdminClient()!
    .from('taste_cards')
    .select('id, card, revision')
    .eq(column, value)
    .maybeSingle();
  if (error) throw new Error(`Could not read a shared card: ${error.message}`);
  // Read as unknown, because anything can be in a JSON column.
  return data && { ...data, card: data.card as unknown };
}
