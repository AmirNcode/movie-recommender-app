import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildTaste, type TasteEntry } from '@/lib/taste-card';
import type { Database } from '@/types/supabase';

/** The card and stats of whoever `client` is signed in as. Throws when they cannot be read. */
export async function loadTaste(client: SupabaseClient<Database>): Promise<ReturnType<typeof buildTaste>> {
  const { data, error } = await client.rpc('get_taste_entries');
  if (error) throw new Error(`Could not read the taste: ${error.message}`);
  // The shape is set by the function, see its migration.
  const { seen, entries } = data as unknown as { seen: number; entries: TasteEntry[] };
  return buildTaste(entries, seen);
}
