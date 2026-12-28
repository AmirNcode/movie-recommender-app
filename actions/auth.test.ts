import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}));
const checkRateLimit = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => null }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit }));
vi.mock('@/lib/request-ip', () => ({ getClientIp: async () => '203.0.113.1' }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

import { requestPasswordReset, signup, updatePassword } from './auth';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://films.example');
  checkRateLimit.mockResolvedValue({ allowed: true });
  auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signOut.mockResolvedValue({ error: null });
});

describe('signup', () => {
  it('points the confirmation link at the site address', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const result = await signup(form({ email: 'a@example.com', password: 'long-enough' }));
    expect(result.status).toBe('email-confirmation-required');
    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      'https://films.example/auth/callback?next=%2Fonboarding'
    );
  });
});

describe('requestPasswordReset', () => {
  it('sends a link that leads to the reset page', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    expect(await requestPasswordReset(form({ email: ' a@example.com ' }))).toEqual({ status: 'success' });
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('a@example.com', {
      redirectTo: 'https://films.example/auth/callback?next=%2Freset-password',
    });
    // An action name missing from ACTION_LIMITS is allowed through unlimited.
    expect(checkRateLimit).toHaveBeenCalledWith('203.0.113.1', 'requestPasswordReset');
  });

  it('answers the same when Supabase reports an error', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: { code: 'user_not_found', name: 'AuthApiError' } });
    expect(await requestPasswordReset(form({ email: 'a@example.com' }))).toEqual({ status: 'success' });
  });

  it('sends nothing when rate limited', async () => {
    checkRateLimit.mockResolvedValue({ allowed: false, retryAfter: 60 });
    expect((await requestPasswordReset(form({ email: 'a@example.com' }))).status).toBe('error');
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe('updatePassword', () => {
  it.each([
    ['too short', 'short', 'short'],
    ['mismatched', 'long-enough-1', 'long-enough-2'],
  ])('rejects a %s password', async (_name, password, confirmPassword) => {
    expect((await updatePassword(form({ password, confirmPassword }))).status).toBe('error');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('refuses without a session', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    const result = await updatePassword(form({ password: 'long-enough', confirmPassword: 'long-enough' }));
    expect(result.status).toBe('error');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ['same_password', 'New password should be different from the old password.', /different/],
    ['unexpected_failure', 'Database error on host db-1', /^Could not save your password/],
  ])('shows a useful message for %s', async (code, message, shown) => {
    auth.updateUser.mockResolvedValue({ error: { code, message, name: 'AuthApiError' } });
    const result = await updatePassword(form({ password: 'long-enough', confirmPassword: 'long-enough' }));
    expect(result).toEqual({ status: 'error', error: expect.stringMatching(shown) });
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('saves the password and signs out other devices', async () => {
    const result = await updatePassword(form({ password: 'long-enough', confirmPassword: 'long-enough' }));
    expect(result).toEqual({ status: 'success' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'long-enough' });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' });
  });
});
