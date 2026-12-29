'use server';

import { createClient } from '@/lib/supabase/server';
import type { ProfileDetails } from '@/types/library';
import type { ActionResult } from '@/types/actions';
import { logger } from '@/lib/logger';
import {isBillingEnabled} from '@/lib/stripe';
import { isPro } from '@/lib/billing';
import { capCinemaDna, isValidCinemaDna } from '@/lib/cinema-dna';

export async function getCurrentUserProfile(): Promise<ActionResult<ProfileDetails>> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, code: 'unauthorized', message: 'Please sign in to continue.' };
  }

  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('name, digest_opt_in, cinema_dna, dna_generated_at')
      .eq('id', user.id)
      .maybeSingle();

    return {
      ok: true,
      data: {
        email: user.email ?? null,
        name: profile?.name ?? null,
        digestOptIn: profile?.digest_opt_in ?? false,
        billingEnabled: isBillingEnabled(),
        isPro: await isPro(user.id),
        cinemaDna: isValidCinemaDna(profile?.cinema_dna) ? capCinemaDna(profile.cinema_dna) : null,
        dnaGeneratedAt: profile?.dna_generated_at ?? null,
      },
    };
  } catch (error) {
    logger.error('GET_PROFILE_FAILED', { error: String(error) });
    return { ok: false, code: 'load_failed', message: 'Failed to load your profile.' };
  }
}

export async function updateDigestOptIn(optIn: boolean): Promise<{ status: 'success' } | { status: 'error'; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) return { status: 'error', error: authError.message };
  if (!user) return { status: 'error', error: 'Unauthorized' };

  const { error } = await supabase.from('profiles').upsert({ id: user.id, digest_opt_in: optIn });
  if (error) return { status: 'error', error: error.message };

  return { status: 'success' };
}

export async function updateProfileName(formData: FormData): Promise<{ status: 'success' } | { status: 'error'; error: string }> {
  const name = String(formData.get('name') ?? '').trim().slice(0, 100);
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) return { status: 'error', error: authError.message };
  if (!user) return { status: 'error', error: 'Unauthorized' };

  const { error } = await supabase.from('profiles').upsert({ id: user.id, name: name || null });
  if (error) return { status: 'error', error: error.message };

  return { status: 'success' };
}

export async function updateEmail(formData: FormData): Promise<{ status: 'success'; message: string } | { status: 'error'; error: string }> {
  const email = String(formData.get('email') ?? '').trim();
  if (!email) return { status: 'error', error: 'Email is required' };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ email });
  if (error) return { status: 'error', error: error.message };

  return { status: 'success', message: 'Email update requested. Check your inbox if confirmation is required.' };
}

export async function updatePassword(formData: FormData): Promise<{ status: 'success' } | { status: 'error'; error: string }> {
  const password = String(formData.get('password') ?? '');
  if (password.length < 8) return { status: 'error', error: 'Password must be at least 8 characters long' };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { status: 'error', error: error.message };

  return { status: 'success' };
}
