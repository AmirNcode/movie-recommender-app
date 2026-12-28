'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { getSiteUrl } from '@/lib/site-url';
import { logger } from '@/lib/logger';
import type { AuthActionResult, SignupActionResult } from '@/types/auth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

const MIN_PASSWORD_LENGTH = 8;

/**
 * Link target for auth emails. Uses the configured site address, not the
 * request's Host header, which a client can forge.
 */
function authCallbackUrl(next: string): string {
  const url = new URL('/auth/callback', getSiteUrl());
  url.searchParams.set('next', next);
  return url.toString();
}

export async function login(formData: FormData): Promise<AuthActionResult> {
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { status: 'error', error: 'Email and password are required' };
  }

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { status: 'error', error: error.message };
  }

  revalidatePath('/', 'layout');
  return { status: 'success' };
}

export async function signup(formData: FormData): Promise<SignupActionResult> {
  const email = String(formData.get('email') ?? '');
  const password = String(formData.get('password') ?? '');
  const name = String(formData.get('name') ?? '').trim().slice(0, 100) || undefined;

  if (!email || !password) {
    return { status: 'error', error: 'Email and password are required' };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: authCallbackUrl('/onboarding'),
      data: {
        name,
      },
    },
  });

  if (error) {
    return { status: 'error', error: error.message };
  }

  revalidatePath('/', 'layout');

  if (data.session) {
    return { status: 'signed-in' };
  }

  return {
    status: 'email-confirmation-required',
    email,
  };
}

/**
 * Emails a password reset link. Answers the same way whether or not the address
 * has an account, so the form can't be used to find out who is registered.
 */
export async function requestPasswordReset(formData: FormData): Promise<AuthActionResult> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email) {
    return { status: 'error', error: 'Email is required' };
  }

  const rateCheck = await checkRateLimit(await getClientIp(), 'requestPasswordReset');
  if (!rateCheck.allowed) {
    return {
      status: 'error',
      error: `Too many attempts. Please try again in ${rateCheck.retryAfter} seconds.`,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: authCallbackUrl('/reset-password'),
  });
  if (error) {
    logger.warn('PASSWORD_RESET_EMAIL_FAILED', { reason: error.code ?? error.name });
  }

  return { status: 'success' };
}

/** Sets a new password for the signed-in user and signs out their other devices. */
export async function updatePassword(formData: FormData): Promise<AuthActionResult> {
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');

  if (password.length < MIN_PASSWORD_LENGTH) {
    return { status: 'error', error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  if (password !== confirmPassword) {
    return { status: 'error', error: 'Passwords do not match' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { status: 'error', error: 'Your reset link has expired. Please request a new one.' };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    // Only these two tell the user how to pick a password that will work.
    if (error.code === 'same_password' || error.code === 'weak_password') {
      return { status: 'error', error: error.message };
    }
    logger.warn('PASSWORD_UPDATE_FAILED', { reason: error.code ?? error.name });
    return { status: 'error', error: 'Could not save your password. Please try again.' };
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' });
  if (signOutError) {
    logger.warn('SIGN_OUT_OTHERS_FAILED', { reason: signOutError.code ?? signOutError.name });
  }

  revalidatePath('/', 'layout');
  return { status: 'success' };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/login');
}

/**
 * Permanently deletes the caller's account and all owned data.
 *
 * This is irreversible. The caller must pass the exact literal `DELETE`
 * (also enforced client-side). Deletion goes through the service-role admin
 * client's `auth.admin.deleteUser`; every user-owned table FK-cascades from
 * `auth.users`, so the row wipe is atomic at the DB level. The session is then
 * cleared and the user is redirected to `/signup`.
 */
export async function deleteAccount(confirmation: string): Promise<AuthActionResult> {
  if (confirmation !== 'DELETE') {
    return { status: 'error', error: 'Type DELETE to confirm account deletion.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: 'error', error: 'Unauthorized' };
  }

  const ip = await getClientIp();
  const rateCheck = await checkRateLimit(ip, 'deleteAccount', user.id);
  if (!rateCheck.allowed) {
    return {
      status: 'error',
      error: `Too many attempts. Please try again in ${rateCheck.retryAfter} seconds.`,
    };
  }

  const admin = createAdminClient();
  if (!admin) {
    logger.error('DELETE_ACCOUNT_NO_ADMIN_CLIENT');
    return { status: 'error', error: 'Account deletion is temporarily unavailable.' };
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    logger.error('DELETE_ACCOUNT_FAILED', { error: deleteError.message });
    return { status: 'error', error: 'Failed to delete your account. Please try again.' };
  }

  // Clear the now-orphaned session cookies; ignore any error (the user is gone).
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/signup');
}
