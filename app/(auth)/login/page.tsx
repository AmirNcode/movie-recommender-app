'use client';
import { googleSignInEnabled } from '@/lib/env';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { Loader2, Film } from 'lucide-react';
import { login } from '@/actions/auth';
import { SLOGAN } from '@/lib/brand';
import { HOME_PATH, pathAfterLogin } from '@/lib/routes';
import { createClient } from '@/lib/supabase/client';

function readNextFromLocation(): string {
  if (typeof window === 'undefined') return HOME_PATH;
  return pathAfterLogin(new URLSearchParams(window.location.search).get('next'));
}

/** Shown when /auth/callback could not sign the user in from an email link or Google. */
function CallbackErrorNotice() {
  if (!useSearchParams().has('error')) return null;
  return (
    <div role="status" className="p-3 text-sm text-amber-200 bg-amber-400/10 border border-amber-400/20 rounded-xl">
      We couldn&apos;t sign you in automatically. If you just confirmed your email, log in below.
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const result = await login(formData);

    if (result.status === 'error') {
      setError(result.error);
      setIsLoading(false);
      return;
    }

    router.push(readNextFromLocation());
    router.refresh();
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    const supabase = createClient();
    const next = readNextFromLocation();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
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
          <h1 className="text-2xl font-semibold mb-2">Welcome back</h1>
          <p className="text-muted text-sm">Sign in to save your taste profile and access your watchlist.</p>
        </div>

        <div className="bg-surface border border-muted/40 rounded-card p-6 backdrop-blur-xl shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <Suspense fallback={null}>
              <CallbackErrorNotice />
            </Suspense>
            {error && <div className="p-3 text-sm text-ground bg-ink border border-ink rounded-xl">{error}</div>}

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
                className="w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all"
                placeholder="••••••••"
              />
              <div className="text-right">
                <Link
                  href="/forgot-password"
                  className="min-h-11 inline-flex items-center text-sm text-muted hover:text-ink hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
            </div>

            <button
              disabled={isLoading}
              type="submit"
              className="w-full h-12 mt-4 bg-red text-ink font-semibold rounded-button flex items-center justify-center hover:bg-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? <Loader2 className="animate-spin w-5 h-5" /> : 'Log In'}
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
            Don&apos;t have an account?{' '}
            <Link href="/signup" className="min-h-11 inline-flex items-center text-ink font-medium hover:underline">
              Sign up
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
