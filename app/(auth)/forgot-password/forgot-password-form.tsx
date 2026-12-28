'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { requestPasswordReset } from '@/actions/auth';

export function ForgotPasswordForm({ linkFailed }: { linkFailed: boolean }) {
  const [error, setError] = useState<string | null>(
    linkFailed
      ? 'That reset link has expired, was already used, or was opened in a different browser. Request a new one below.'
      : null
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
        <p className="text-sm text-gray-300">
          If <span className="text-white font-medium break-words">{sentTo}</span> has a Filmmoo account,
          a reset link is on its way.
        </p>
        <p className="text-xs text-gray-400 leading-relaxed">
          Open it within 5 minutes, in this same browser. If nothing arrives, check your spam folder.
        </p>
        <button
          type="button"
          onClick={() => setSentTo(null)}
          className="w-full h-12 bg-white text-black font-semibold rounded-2xl hover:bg-gray-100 transition-colors"
        >
          Try again
        </button>
        <Link href="/login" className="block text-sm text-white font-medium hover:underline">
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="p-3 text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-xl">
            {error}
          </div>
        )}

        <div className="space-y-1">
          <label htmlFor="email" className="text-sm font-medium text-gray-300 ml-1">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="w-full h-12 bg-black/40 border border-white/10 rounded-2xl px-4 text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all"
            placeholder="you@example.com"
          />
        </div>

        <button
          disabled={isLoading}
          type="submit"
          className="w-full h-12 mt-4 bg-white text-black font-semibold rounded-2xl flex items-center justify-center hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLoading ? <Loader2 className="animate-spin w-5 h-5" aria-label="Sending" /> : 'Send reset link'}
        </button>
      </form>

      <div className="mt-6 text-center text-sm text-gray-400">
        Remembered it?{' '}
        <Link href="/login" className="text-white font-medium hover:underline">
          Log in
        </Link>
      </div>
    </>
  );
}
