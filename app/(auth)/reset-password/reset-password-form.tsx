'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { updatePassword } from '@/actions/auth';
import { HOME_PATH } from '@/lib/routes';

const INPUT_CLASS =
  'w-full h-12 bg-bar border border-muted/40 rounded-button px-4 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-muted/40 transition-all';

export function ResetPasswordForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const result = await updatePassword(new FormData(e.currentTarget));
      if (result.status === 'success') {
        router.push(HOME_PATH);
        router.refresh();
        return;
      }
      setError(result.error);
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setIsLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div role="alert" className="p-3 text-sm text-ground bg-ink border border-ink rounded-xl">
          {error}
        </div>
      )}

      <div className="space-y-1">
        <label htmlFor="password" className="text-sm font-medium text-muted ml-1">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={INPUT_CLASS}
          placeholder="At least 8 characters"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="confirmPassword" className="text-sm font-medium text-muted ml-1">
          Repeat new password
        </label>
        <input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className={INPUT_CLASS}
        />
      </div>

      <button
        disabled={isLoading}
        type="submit"
        className="w-full h-12 mt-4 bg-red text-ink font-semibold rounded-button flex items-center justify-center hover:bg-raised transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isLoading ? <Loader2 className="animate-spin w-5 h-5" aria-label="Saving" /> : 'Save password'}
      </button>
    </form>
  );
}
