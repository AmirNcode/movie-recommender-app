import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { createClient } from '@/lib/supabase/server';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password | Filmmoo' };

// Depends on the visitor's session. Without this the build tries to prerender
// the page, which fails where the Supabase variables are not set, such as CI.
export const dynamic = 'force-dynamic';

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
