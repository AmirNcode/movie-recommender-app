'use client';

import { LogOut } from './profile';
import { useState, useTransition } from 'react';
import { Dna, Share2, Sparkles } from 'lucide-react';
import { updateDigestOptIn, updateEmail, updatePassword, updateProfileName } from '@/actions/library';
import { deleteAccount } from '@/actions/auth';
import { createCheckoutSession, createPortalSession } from '@/actions/billing';
import { getCinemaDna, shareCinemaDna } from '@/actions/cinema-dna';
import type { CinemaDna } from '@/lib/cinema-dna';
import type { ProfileDetails } from '@/types/library';

export function Account({ profile }: { profile: ProfileDetails | null }) {
  const [name, setName] = useState(profile?.name ?? '');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [password, setPassword] = useState('');
  const [digestOptIn, setDigestOptIn] = useState(profile?.digestOptIn ?? false);
  const [dna, setDna] = useState<CinemaDna | null>(profile?.cinemaDna ?? null);
  const [dnaGeneratedAt, setDnaGeneratedAt] = useState<string | null>(profile?.dnaGeneratedAt ?? null);
  const [isDnaPending, setIsDnaPending] = useState(false);
  const [isDigestPending, setIsDigestPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isBillingPending, setIsBillingPending] = useState(false);

  const handleBilling = async (action: 'upgrade' | 'manage') => {
    setMessage(null);
    setError(null);
    setIsBillingPending(true);
    try {
      const result = action === 'manage' ? await createPortalSession() : await createCheckoutSession('monthly');
      if (result.ok) {
        window.location.assign(result.data.url);
        return;
      }
      setError(result.message);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setIsBillingPending(false);
    }
  };

  const handleDigestToggle = async () => {
    const next = !digestOptIn;
    setDigestOptIn(next);
    setIsDigestPending(true);
    setMessage(null);
    setError(null);
    const result = await updateDigestOptIn(next);
    setIsDigestPending(false);
    if (result.status === 'error') {
      setDigestOptIn(!next);
      setError(result.error);
      return;
    }
    setMessage(next ? 'Weekly digest enabled.' : 'Weekly digest disabled.');
  };

  const handleGenerateDna = async (regenerate: boolean) => {
    setMessage(null);
    setError(null);
    setIsDnaPending(true);
    try {
      // The server regenerates at most weekly: a fresh cached report comes back
      // unchanged, which we surface honestly instead of pretending it's new.
      const wasFresh =
        regenerate &&
        dnaGeneratedAt !== null &&
        Date.now() - new Date(dnaGeneratedAt).getTime() < 7 * 24 * 60 * 60 * 1000;
      const result = await getCinemaDna(regenerate ? { regenerate: true } : undefined);
      if (result.ok) {
        setDna(result.data.dna);
        setDnaGeneratedAt(result.data.generatedAt || null);
        if (wasFresh) setMessage('Your Cinema DNA is fresh — regeneration reopens weekly.');
        return;
      }
      setError(result.message);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setIsDnaPending(false);
    }
  };

  const handleShareDna = async () => {
    setMessage(null);
    setError(null);
    setIsDnaPending(true);
    try {
      const result = await shareCinemaDna();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const url = `${window.location.origin}${result.data.url}`;
      if (navigator.share) {
        await navigator.share({ title: 'My Cinema DNA', url }).catch(() => undefined);
        setMessage('Share link created.');
      } else {
        await navigator.clipboard.writeText(url);
        setMessage('Share link copied to clipboard.');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setIsDnaPending(false);
    }
  };

  const handleDelete = () => {
    setMessage(null);
    setError(null);
    startDeleteTransition(async () => {
      // On success the action clears the session and redirects to /signup, so
      // control only returns here on failure.
      const result = await deleteAccount(deleteConfirmText);
      if (result.status === 'error') setError(result.error);
    });
  };

  const runAction = (
    fn: () => Promise<{ status: 'success'; message?: string } | { status: 'error'; error: string }>,
  ) => {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (result.status === 'error') {
        setError(result.error);
        return;
      }
      setMessage(result.message ?? 'Saved.');
      setPassword('');
    });
  };

  return (
    <div className="space-y-6 pb-8">
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="rounded-button bg-ink p-4 text-ground">
          {error}
        </p>
      )}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          runAction(async () => {
            const formData = new FormData();
            formData.set('name', name);
            return updateProfileName(formData);
          });
        }}
      >
        <div className="text-sm uppercase tracking-widest text-muted">Display name</div>
        <input
          aria-label="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full h-12 bg-surface border border-muted/40 rounded-button px-4 text-muted"
          placeholder="Your name"
        />
        <button
          disabled={isPending}
          className="w-full h-11 rounded-button bg-surface text-ink font-semibold disabled:opacity-60"
        >
          Save name
        </button>
      </form>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          runAction(async () => {
            const formData = new FormData();
            formData.set('email', email);
            return updateEmail(formData);
          });
        }}
      >
        <div className="text-sm uppercase tracking-widest text-muted">Email</div>
        <input
          aria-label="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          className="w-full h-12 bg-surface border border-muted/40 rounded-button px-4 text-muted"
          placeholder="you@example.com"
        />
        <button
          disabled={isPending}
          className="w-full h-11 rounded-button bg-surface border border-muted/40 text-muted font-semibold disabled:opacity-60"
        >
          Update email
        </button>
      </form>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          runAction(async () => {
            const formData = new FormData();
            formData.set('password', password);
            return updatePassword(formData);
          });
        }}
      >
        <div className="text-sm uppercase tracking-widest text-muted">Password</div>
        <input
          aria-label="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          className="w-full h-12 bg-surface border border-muted/40 rounded-button px-4 text-muted"
          placeholder="New password"
          minLength={8}
        />
        <button
          disabled={isPending || password.length < 8}
          className="w-full h-11 rounded-button bg-surface border border-muted/40 text-muted font-semibold disabled:opacity-60"
        >
          Update password
        </button>
      </form>
      <div className="flex items-center justify-between gap-3 p-4 rounded-button border border-muted/40 bg-surface">
        <div>
          <div className="text-sm font-semibold text-muted">Weekly digest email</div>
          <p className="text-sm text-muted mt-0.5">Your top 3 unseen picks, every Monday.</p>
        </div>
        <button
          onClick={() => void handleDigestToggle()}
          disabled={isDigestPending}
          role="switch"
          aria-checked={digestOptIn}
          aria-label="Toggle weekly digest email"
          className={`relative w-12 h-11 rounded-full transition-colors shrink-0 disabled:opacity-60 ${digestOptIn ? 'bg-surface' : 'bg-surface'}`}
        >
          <span
            className={`absolute top-3 left-0.5 w-5 h-5 rounded-full transition-transform ${digestOptIn ? 'translate-x-6 bg-ink' : 'translate-x-0 bg-muted'}`}
          />
        </button>
      </div>
      {(profile?.billingEnabled || profile?.isPro) && (
        <div className="p-4 rounded-button border border-muted/40 bg-surface space-y-3">
          <div className="flex items-center gap-2 text-muted">
            <Sparkles size={16} />
            <span className="text-sm font-semibold text-muted">
              {profile?.isPro ? 'Filmmoo Pro' : 'Upgrade to Pro'}
            </span>
          </div>
          <p className="text-sm text-muted">
            {profile?.isPro
              ? 'Unlimited recommendations, Movie Nights, and full deck filters are active.'
              : 'Unlock unlimited recommendations, Movie Nights, and full deck filters.'}
          </p>
          <button
            onClick={() => void handleBilling(profile?.isPro ? 'manage' : 'upgrade')}
            disabled={isBillingPending}
            className="w-full h-11 rounded-button bg-surface text-ink font-semibold disabled:opacity-60"
          >
            {isBillingPending ? 'Loading…' : profile?.isPro ? 'Manage billing' : 'Upgrade to Pro'}
          </button>
        </div>
      )}
      {(dna || profile?.billingEnabled) && (
        <div className="p-4 rounded-button border border-muted/40 bg-surface space-y-3">
          <div className="flex items-center gap-2 text-muted">
            <Dna size={16} />
            <span className="text-sm font-semibold text-muted">Cinema DNA</span>
          </div>

          {dna ? (
            <div className="space-y-3">
              <div>
                <div className="font-title text-xl font-bold text-muted">{dna.archetype}</div>
                <p className="mt-1 text-sm italic text-muted">{dna.headline}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {dna.traits.map((trait) => (
                  <span
                    key={trait}
                    className="rounded-full border border-muted/40 bg-surface px-3 py-1 text-sm text-muted"
                  >
                    {trait}
                  </span>
                ))}
              </div>
              <div className="space-y-1 text-sm text-muted">
                <p>
                  <span className="font-semibold text-muted">Guilty pleasure:</span> {dna.guilty_pleasure}
                </p>
                <p>
                  <span className="font-semibold text-muted">Blind spot:</span> {dna.blind_spot}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => void handleShareDna()}
                  disabled={isDnaPending}
                  className="flex-1 h-11 rounded-button bg-surface text-ink font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  <Share2 size={16} /> Share
                </button>
                {profile?.billingEnabled && (
                  <button
                    onClick={() => void handleGenerateDna(true)}
                    disabled={isDnaPending}
                    title="Regenerates at most once a week"
                    className="flex-1 h-11 rounded-button bg-surface border border-muted/40 text-muted font-semibold disabled:opacity-60"
                  >
                    {isDnaPending ? 'Working…' : 'Regenerate'}
                  </button>
                )}
              </div>
            </div>
          ) : profile?.isPro ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                A playful AI-written taste report — your archetype, traits, guilty pleasure, and blind spot. Shareable.
              </p>
              <button
                onClick={() => void handleGenerateDna(false)}
                disabled={isDnaPending}
                className="w-full h-11 rounded-button bg-surface text-ink font-semibold disabled:opacity-60"
              >
                {isDnaPending ? 'Analysing your taste…' : 'Generate my Cinema DNA'}
              </button>
            </div>
          ) : (
            <p className="text-sm text-muted">
              A shareable AI-written taste report of your movie personality — included with Pro.
            </p>
          )}
        </div>
      )}
      <LogOut />{' '}
      <div className="pt-4 border-t border-muted/40 space-y-3">
        <div className="text-sm uppercase tracking-widest text-muted">Danger zone</div>
        {!confirmingDelete ? (
          <button
            onClick={() => {
              setConfirmingDelete(true);
              setMessage(null);
              setError(null);
            }}
            className="w-full h-11 rounded-button bg-surface border border-muted/40 text-muted font-semibold"
          >
            Delete account
          </button>
        ) : (
          <div className="space-y-3 p-4 rounded-button border border-muted/40 bg-surface">
            <p className="text-sm leading-relaxed text-muted">
              This permanently deletes your account and all of your data — swipes, watchlist, and history. This cannot
              be undone. Type <span className=" font-bold text-muted">DELETE</span> to confirm.
            </p>
            <input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              aria-label="Type DELETE to confirm account deletion"
              autoComplete="off"
              className="w-full h-12 bg-surface border border-muted/40 rounded-button px-4 text-muted "
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setConfirmingDelete(false);
                  setDeleteConfirmText('');
                }}
                disabled={isDeleting}
                className="flex-1 h-11 rounded-button bg-surface border border-muted/40 text-muted font-semibold disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={isDeleting || deleteConfirmText !== 'DELETE'}
                className="flex-1 h-11 rounded-button bg-surface text-muted font-semibold disabled:opacity-40"
              >
                {isDeleting ? 'Deleting…' : 'Delete forever'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
