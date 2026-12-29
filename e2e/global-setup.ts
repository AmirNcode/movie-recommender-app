/**
 * Seeds throwaway Supabase auth users for the e2e specs and deletes them
 * afterward. The smoke spec uses one user; the Movie Night spec (S6) needs
 * three (host, guest, and a third account for the RLS-denial check).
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
    details: ['DETAILS_EMAIL', 'DETAILS_PASSWORD'],
    a: ['MN_A_EMAIL', 'MN_A_PASSWORD'],
    b: ['MN_B_EMAIL', 'MN_B_PASSWORD'],
    c: ['MN_C_EMAIL', 'MN_C_PASSWORD'],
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

  return async function globalTeardown() {
    for (const id of createdIds) {
      await admin.auth.admin.deleteUser(id);
    }
  };
}
