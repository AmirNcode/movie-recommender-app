'use client';
import { googleSignInEnabled } from '@/lib/env';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Loader2, Film, MailCheck } from 'lucide-react';
import { signup } from '@/actions/auth';
import { SLOGAN } from '@/lib/brand';
import { createClient } from '@/lib/supabase/client';

export default function SignupPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setPendingEmail(null);

    const formData = new FormData(e.currentTarget);
    const result = await signup(formData);

    if (result.status === 'error') {
      setError(result.error);
      setIsLoading(false);
      return;
    }

    if (result.status === 'email-confirmation-required') {
      setPendingEmail(result.email);
      setIsLoading(false);
      return;
    }

    router.push('/onboarding');
    router.refresh();
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=/onboarding`;
    const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
      },
    });
    if (oauthError) {
      setError(oauthError.message);
      setIsGoogleLoading(false);
      return;
    }
    if (data?.url) {
      window.location.assign(data.url);
      return;
    }
    setError('Google sign-in failed. Please try again.');
    setIsGoogleLoading(false);
  };

  return (
    <div className="min-h-screen bg-ground flex flex-col items-center justify-center p-4 text-ink font-sans relative overflow-hidden">
      <motion.div initial={false} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm z-10">
        <div className="text-center mb-8">
          <Link href="/" className="min-h-11 inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-surface flex items-center justify-center shadow-lg">
              <Film className="text-ink" size={20} />
            </div>
            <span className="text-2xl font-bold tracking-tight">Filmmoo</span>
          </Link>
          <p className="mb-6 text-sm text-muted">{SLOGAN}</p>
          <h1 className="text-2xl font-semibold mb-2">{pendingEmail ? 'Check your email' : 'Create an account'}</h1>
          <p className="text-muted text-sm">
            {pendingEmail
              ? "One more step if you're new to Filmmoo."
              : 'Join to personalize your recommendations and save movies to your watchlist.'}
          </p>
        </div>

        <div className="bg-surface border border-muted/40 rounded-card p-6 backdrop-blur-xl shadow-2xl">
          {pendingEmail ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto w-14 h-14 rounded-full bg-surface text-muted flex items-center justify-center border border-muted/40">
                <MailCheck size={24} />
              </div>
              <div className="text-sm text-muted">
                If you&apos;re new, we sent a confirmation link to{' '}
                <span className="text-ink font-medium break-words">{pendingEmail}</span>. Open it to finish signing up.
              </div>
              <p className="text-sm text-muted leading-relaxed">
                Already have an account with this email? We won&apos;t send a link.{' '}
                <Link href="/login" className="min-h-11 inline-flex items-center text-ink font-medium hover:underline">
                  Log in
                </Link>{' '}
                or{' '}
                <Link
                  href="/forgot-password"
                  className="min-h-11 inline-flex items-center text-ink font-medium hover:underline"
                >
                  reset your password
                </Link>
                .
              </p>
              <button
                type="button"
                onClick={() => setPendingEmail(null)}
                className="w-full h-12 bg-red text-ink font-semibold rounded-button hover:bg-raised transition-colors"
              >
                Use a different email
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && <div className="p-3 text-sm text-ground bg-ink border border-ink rounded-xl">{error}</div>}

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted ml-1">Name (optional)</label>
                  <input
                    aria-label="name"
                    name="name"
                    type="text"
                    maxLength={100}
                    className="w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all"
                    placeholder="Jane Doe"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted ml-1">Email</label>
                  <input
                    aria-label="email"
                    name="email"
                    type="email"
                    required
                    className="w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all"
                    placeholder="you@example.com"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-muted ml-1">Password</label>
                  <input
                    aria-label="password"
                    name="password"
                    type="password"
                    required
                    minLength={8}
                    className="w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all"
                    placeholder="••••••••"
                  />
                </div>

                <button
                  disabled={isLoading}
                  type="submit"
                  className="w-full h-12 mt-4 bg-red text-ink font-semibold rounded-button flex items-center justify-center hover:bg-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Sign Up'}
                </button>

                {googleSignInEnabled && (
                  <button
                    disabled={isGoogleLoading}
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="w-full h-12 mt-2 bg-transparent border border-muted/40 text-ink font-semibold rounded-button flex items-center justify-center hover:bg-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isGoogleLoading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Continue with Google'}
                  </button>
                )}
              </form>

              <div className="mt-6 text-center text-sm text-muted">
                Already have an account?{' '}
                <Link href="/login" className="min-h-11 inline-flex items-center text-ink font-medium hover:underline">
                  Log in
                </Link>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
