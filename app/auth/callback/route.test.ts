import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth }) }));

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

  // Checked on the failure path: the success path queries swipes before going home.
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', '//['])(
    'never redirects off-site to %j',
    async (next) => {
      expect(await callback({ next })).toBe(`${ORIGIN}/login?error=missing_code`);
    }
  );
});
