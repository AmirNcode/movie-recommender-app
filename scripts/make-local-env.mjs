/**
 * Writes .env.localdb for the local Supabase started with `npm run db:start`.
 * Prints the names it wrote, never the values.
 *
 * Usage: node scripts/make-local-env.mjs --keys-from <file with TMDB_API_KEY>
 * Only TMDB_API_KEY is taken from that file.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs, parseEnv } from 'node:util';
import { assertLocalUrl, LOCAL_ENV_FILE } from './local-env.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const { values: options } = parseArgs({ options: { 'keys-from': { type: 'string' } } });
const keysFrom = options['keys-from'];
if (!keysFrom) fail('Usage: node scripts/make-local-env.mjs --keys-from <file with TMDB_API_KEY>');

let tmdbKey;
try {
  tmdbKey = parseEnv(readFileSync(keysFrom, 'utf8')).TMDB_API_KEY;
} catch {
  fail(`Could not read ${keysFrom}`);
}
if (!tmdbKey) fail(`TMDB_API_KEY is missing from ${keysFrom}`);

let status;
try {
  status = parseEnv(
    execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  );
} catch {
  fail('The local database is not running. Start it with `npm run db:start`.');
}

const env = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  TMDB_API_KEY: tmdbKey,
  GEMINI_API_KEY: 'unused-locally',
};
const missing = Object.keys(env).filter((name) => !env[name]);
if (missing.length) fail(`Could not find a value for: ${missing.join(', ')}`);
assertLocalUrl(env.NEXT_PUBLIC_SUPABASE_URL);

const text = Object.entries(env)
  .map(([name, value]) => `${name}=${JSON.stringify(value)}\n`)
  .join('');
writeFileSync(LOCAL_ENV_FILE, text, { mode: 0o600 });
chmodSync(LOCAL_ENV_FILE, 0o600);
console.log(`Wrote .env.localdb with ${Object.keys(env).join(', ')}`);
