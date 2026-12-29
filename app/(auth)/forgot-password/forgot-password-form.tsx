'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { requestPasswordReset } from '@/actions/auth';

export function ForgotPasswordForm({ linkFailed }: { linkFailed: boolean }) {
  const [error, setError] = useState<string | null>(
    linkFailed
      ? 'That reset link has expired, was already used, or was opened in a different browser. Request a new one below.'
      : null,
  );
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    try {
      const result = await requestPasswordReset(formData);
      if (result.status === 'error') setError(result.error);
      else setSentTo(String(formData.get('email') ?? ''));
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setIsLoading(false);
  };

  if (sentTo) {
    return (
      <div className="space-y-4 text-center" role="status">
        <p className="text-sm text-muted">
          If <span className="text-ink font-medium break-words">{sentTo}</span> has a Filmmoo account, a reset link is
          on its way.
        </p>
        <p className="text-sm text-muted leading-relaxed">
          Open it within 5 minutes, in this same browser. If nothing arrives, check your spam folder.
        </p>
        <button
          type="button"
          onClick={() => setSentTo(null)}
          className="w-full h-12 bg-red text-ink font-semibold rounded-button hover:bg-raised transition-colors"
        >
          Try again
        </button>
        <Link href="/login" className="min-h-11 inline-flex items-center text-sm text-ink font-medium hover:underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="p-3 text-sm text-ground bg-ink border border-ink rounded-xl">
            {error}
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="email" className="text-sm font-medium text-muted ml-1">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all"
            placeholder="you@example.com"
          />
        </div>

        <button
          disabled={isLoading}
          type="submit"
          className="w-full h-12 mt-4 bg-red text-ink font-semibold rounded-button flex items-center justify-center hover:bg-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? <Loader2 className="animate-spin w-5 h-5" aria-label="Sending" /> : 'Send reset link'}
        </button>
      </form>

      <div className="mt-6 text-center text-sm text-muted">
        Remembered it?{' '}
        <Link href="/login" className="min-h-11 inline-flex items-center text-ink font-medium hover:underline">
          Log in
        </Link>
      </div>
    </>
  );
}
