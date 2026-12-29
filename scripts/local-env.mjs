/**
 * Keeps local work away from the live database.
 *
 * As a command, runs another command with the values from .env.localdb in its
 * environment, and refuses unless the database is on this computer:
 *   node scripts/local-env.mjs next dev
 *
 * Real environment variables win over .env files in Next.js, so these values
 * hold even if someone copies a live .env into the folder.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { constants } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const LOCAL_ENV_FILE = join(ROOT, '.env.localdb');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Always applied last, so the file cannot turn any of these back on. */
const FORCED = {
  STRIPE_SECRET_KEY: '',
  RESEND_API_KEY: '',
  SENTRY_DSN: '',
  NEXT_PUBLIC_SENTRY_DSN: '',
  BILLING_ENABLED: 'false',
  RECS_ENGINE: 'closest',
  // A build keeps the database address it was made with. Local builds have a
  // folder of their own, so `start:local` can never serve a live one.
  NEXT_DIST_DIR: '.next-local',
};

/**
 * @param {string | undefined} url
 * @returns {void}
 */
export function assertLocalUrl(url) {
  const host = url && URL.canParse(url) ? new URL(url).hostname : null;
  if (host === null || !LOCAL_HOSTS.has(host)) {
    // The address itself is left out, because it can hold a password.
    throw new Error('Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not a local database address.');
  }
}

/**
 * @param {string} [file]
 * @returns {Record<string, string>}
 */
export function loadLocalEnv(file = LOCAL_ENV_FILE) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new Error(
      'No local database settings found. Run `npm run db:start`, then `node scripts/make-local-env.mjs --keys-from <file with TMDB_API_KEY>`.'
    );
  }
  const values = /** @type {Record<string, string>} */ (parseEnv(text));
  assertLocalUrl(values.NEXT_PUBLIC_SUPABASE_URL);
  // Only explicit interactive preview runs may opt in. Test workers stay offline.
  const gemini = process.env.FILMMOO_LOCAL_GEMINI === '1' && !process.env.VITEST;
  return { ...values, ...FORCED, RECS_ENGINE: gemini ? 'gemini' : 'closest' };
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    console.error('Usage: node scripts/local-env.mjs <command> [arguments]');
    process.exit(2);
  }

  let env;
  try {
    env = loadLocalEnv();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  const child = spawn(command, args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      ...env,
      PATH: [join(ROOT, 'node_modules', '.bin'), process.env.PATH].join(delimiter),
    },
  });
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.on(signal, () => child.kill(signal));
  }
  child.on('error', (error) => {
    console.error(`Could not run ${command}: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    process.exit(code ?? 128 + (signal ? constants.signals[signal] : 1));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
