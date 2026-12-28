import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { createClient } from '@/lib/supabase/server';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password | Filmmoo' };

/** Reached from the reset email, through /auth/callback, which signs the user in. */
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/forgot-password');

  return (
    <AuthCard title="Choose a new password" subtitle={`For ${user.email ?? 'your account'}`}>
      <ResetPasswordForm />
    </AuthCard>
  );
}
