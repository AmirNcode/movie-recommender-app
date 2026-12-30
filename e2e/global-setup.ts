/**
 * Seeds throwaway Supabase auth users for the e2e specs and deletes them
 * afterward. Only the Movie Night host needs an account.
 *
 * Runs only against the local database: loadLocalEnv throws, before any user is
 * created, when .env.localdb is missing or points anywhere else.
 */
import { createClient } from '@supabase/supabase-js';

const PASSWORD = 'e2e-smoke-test-password-1234';

function email(tag: string): string {
  return `filmmoo-e2e-${tag}-${Date.now()}@example.com`;
}

export default async function globalSetup() {
  // Playwright compiles static imports to CommonJS, which this module is not.
  const { loadLocalEnv } = await import('../scripts/local-env.mjs');
  const env = loadLocalEnv();
  // The specs read these too: test workers inherit this process's environment.
  Object.assign(process.env, env);

  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error('SUPABASE_SECRET_KEY is missing from .env.localdb.');

  const admin = createClient(url, secretKey, { auth: { persistSession: false } });

  // tag → [emailEnvVar, passwordEnvVar]
  const accounts: Record<string, [string, string]> = {
    perf: ['PERF_EMAIL', 'PERF_PASSWORD'],
    picks: ['PICKS_EMAIL', 'PICKS_PASSWORD'],
    smoke: ['E2E_TEST_EMAIL', 'E2E_TEST_PASSWORD'],
    lib: ['LIB_EMAIL', 'LIB_PASSWORD'],
    layout: ['LAYOUT_EMAIL', 'LAYOUT_PASSWORD'],
    taste: ['TASTE_EMAIL', 'TASTE_PASSWORD'],
    details: ['DETAILS_EMAIL', 'DETAILS_PASSWORD'],
    a: ['MN_A_EMAIL', 'MN_A_PASSWORD'],
  };

  const createdIds: string[] = [];

  for (const [tag, [emailVar, passwordVar]] of Object.entries(accounts)) {
    const addr = email(tag);
    const { data, error } = await admin.auth.admin.createUser({
      email: addr,
      password: PASSWORD,
      email_confirm: true,
    });
    if (error || !data.user) {
      throw new Error(`Failed to create e2e user "${tag}": ${error?.message}`);
    }
    process.env[emailVar] = addr;
    process.env[passwordVar] = PASSWORD;
    process.env[tag.toUpperCase() + '_ID'] = data.user.id;
    createdIds.push(data.user.id);
  }

  // Movie Night only deals movies with a poster, and the seeded ones have none.
  const { data: withPosters } = await admin
    .from('movies_cache')
    .update({ poster_url: '/icon-512.png' })
    .gte('tmdb_movie_id', 900001)
    .lte('tmdb_movie_id', 900100)
    .is('poster_url', null)
    .select('tmdb_movie_id')
    .throwOnError();

  return async function globalTeardown() {
    if (withPosters.length > 0) {
      await admin
        .from('movies_cache')
        .update({ poster_url: null })
        .in('tmdb_movie_id', withPosters.map((movie) => movie.tmdb_movie_id))
        .throwOnError();
    }
    for (const id of createdIds) {
      await admin.auth.admin.deleteUser(id);
    }
  };
}
