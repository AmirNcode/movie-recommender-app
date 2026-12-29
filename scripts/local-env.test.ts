import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertLocalUrl, loadLocalEnv } from './local-env.mjs';

describe('assertLocalUrl', () => {
  it.each(['http://127.0.0.1:54321', 'http://localhost:54321', 'http://[::1]:54321'])('accepts %s', (u) =>
    expect(() => assertLocalUrl(u)).not.toThrow());

  it.each([
    undefined,
    '',
    'not a url',
    'https://abc.supabase.co',
    'http://localhost.evil.com',
    'http://127.0.0.1@evil.com',
  ])('refuses %s', (u) => expect(() => assertLocalUrl(u)).toThrow(/local/i));

  it('does not repeat the refused address, which may hold a password', () => {
    expect(() => assertLocalUrl('http://user:hunter2@evil.com')).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('hunter2') })
    );
  });
});

describe('loadLocalEnv', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'local-env-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function envFile(text: string): string {
    const path = join(dir, '.env.localdb');
    writeFileSync(path, text);
    return path;
  }

  it('keeps local builds apart, so that a live build is never served to a test', () => {
    const file = envFile('NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nNEXT_DIST_DIR=.next');
    expect(loadLocalEnv(file).NEXT_DIST_DIR).toBe('.next-local');
  });

  it('returns the values in the file', () => {
    const env = loadLocalEnv(envFile('NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nTMDB_API_KEY="abc"\n'));
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
    expect(env.TMDB_API_KEY).toBe('abc');
  });

  it('turns off paid and outside services even when the file sets them', () => {
    const env = loadLocalEnv(
      envFile(
        'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nBILLING_ENABLED=true\nSTRIPE_SECRET_KEY=x\nRESEND_API_KEY=x\nSENTRY_DSN=x\nNEXT_PUBLIC_SENTRY_DSN=x\nRECS_ENGINE=freeform\n'
      )
    );
    expect(env).toMatchObject({
      STRIPE_SECRET_KEY: '',
      RESEND_API_KEY: '',
      SENTRY_DSN: '',
      NEXT_PUBLIC_SENTRY_DSN: '',
      BILLING_ENABLED: 'false',
      RECS_ENGINE: 'closest',
    });
  });

  it('refuses a file that points at a hosted database', () => {
    expect(() => loadLocalEnv(envFile('NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\n'))).toThrow(/local/i);
  });

  it('says how to make the file when it is missing', () => {
    expect(() => loadLocalEnv(join(dir, 'missing'))).toThrow(/make-local-env/);
  });
});
