import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn(), getUser: vi.fn() }));
const swipes = vi.hoisted(() => ({ count: 0 }));

vi.mock('@/lib/supabase/server', () => {
  const query = { select: () => query, eq: () => query, limit: async () => ({ count: swipes.count, error: null }) };
  return { createClient: async () => ({ auth, from: () => query }) };
});

import { GET } from './route';

const ORIGIN = 'https://films.example';

async function callback(params: Record<string, string>): Promise<string | null> {
  const url = new URL('/auth/callback', ORIGIN);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return (await GET(new Request(url))).headers.get('location');
}

beforeEach(() => {
  vi.resetAllMocks();
  auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  auth.getUser.mockResolvedValue({ data: { user: { id: 'anna' } } });
  swipes.count = 0;
});

describe('auth callback', () => {
  it('sends a working reset link to the reset page', async () => {
    expect(await callback({ code: 'abc', next: '/reset-password' })).toBe(`${ORIGIN}/reset-password`);
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  it('asks for a new reset link when Supabase rejects the old one', async () => {
    const location = await callback({
      next: '/reset-password',
      error: 'access_denied',
      error_code: 'otp_expired',
      error_description: 'Email link is invalid or has expired',
    });
    expect(location).toBe(`${ORIGIN}/forgot-password?error=link_failed`);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('asks for a new reset link when the code exchange fails', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: 'flow_state_expired' } });
    expect(await callback({ code: 'abc', next: '/reset-password' })).toBe(
      `${ORIGIN}/forgot-password?error=link_failed`
    );
  });

  it('sends other failures to login and keeps the destination', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: 'bad_code_verifier' } });
    expect(await callback({ code: 'abc', next: '/onboarding' })).toBe(
      `${ORIGIN}/login?error=oauth_callback_failed&next=%2Fonboarding`
    );
  });

  it.each(['/', '/swipe', '/onboarding'])('sends a new account to onboarding from %s', async (next) => {
    expect(await callback({ code: 'abc', next })).toBe(`${ORIGIN}/onboarding`);
  });

  it.each(['/', '/swipe', '/onboarding'])('sends someone with swipes to the deck from %s', async (next) => {
    swipes.count = 3;
    expect(await callback({ code: 'abc', next })).toBe(`${ORIGIN}/swipe`);
  });

  it('keeps any other destination', async () => {
    expect(await callback({ code: 'abc', next: '/library?list=seen' })).toBe(`${ORIGIN}/library?list=seen`);
  });

  // Checked on the failure path: the success path queries swipes before going home.
  it.each(['https://evil.example', '/\\evil.example', '/.//evil.example'])(
    'never redirects off-site to %j',
    async (next) => {
      expect(await callback({ next })).toBe(`${ORIGIN}/login?error=missing_code`);
    }
  );
});
