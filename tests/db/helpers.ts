import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { loadLocalEnv } from '../../scripts/local-env.mjs';

const env = loadLocalEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const auth = { persistSession: false, autoRefreshToken: false };

/** Skips row-level security. Use it to set up and inspect, not to test access. */
export const admin: SupabaseClient<Database> = createClient<Database>(url, env.SUPABASE_SECRET_KEY, { auth });

const createdIds = new Set<string>();

/** A new person in the local database, with a client signed in as them. */
export async function createTestUser(): Promise<{ id: string; client: SupabaseClient<Database> }> {
  const email = `dbtest-${randomUUID()}@example.com`;
  const password = randomUUID();

  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const { id } = created.data.user;
  createdIds.add(id);

  const client = createClient<Database>(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { id, client };
}

/** Call in afterAll. Deleting a person removes their rows too. */
export async function deleteTestUsers(): Promise<void> {
  for (const id of createdIds) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw error;
    createdIds.delete(id);
  }
}
