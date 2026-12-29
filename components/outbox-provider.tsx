'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { createOutbox, type OpResult, type OutboxOp, type OutboxState, type SendResult } from '@/lib/outbox';
import type { CardAction } from '@/types/cards';

const SEND_TIMEOUT_MS = 20_000;
const NOTHING_WAITING: OutboxState = { waiting: 0, problem: 'none' };

type OutboxValue = {
  /** Saves a swipe, and returns the id to undo it with. */
  act: (tmdbId: number, action: CardAction) => string;
  undo: (opId: string) => void;
  forget: (tmdbId: number) => void;
  state: OutboxState;
  flush: () => Promise<void>;
  clear: () => void;
  pendingMovieIds: () => Set<number>;
};

const OutboxContext = createContext<OutboxValue | null>(null);

export function useOutbox(): OutboxValue {
  const value = useContext(OutboxContext);
  if (!value) throw new Error('useOutbox needs an OutboxProvider above it');
  return value;
}

async function send(userId: string, ops: OutboxOp[]): Promise<SendResult> {
  const response = await fetch('/api/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, ops }),
    // Lets a request finish after the page is closed.
    keepalive: true,
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (response.status === 401) return { kind: 'signed_out' };
  if (!response.ok) return { kind: 'failed' };
  const { results } = (await response.json()) as { results: OpResult[] };
  return { kind: 'ok', results };
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Saves the swipes of one person, and says so when that is not working. */
export function OutboxProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const outbox = useMemo(
    () =>
      createOutbox({
        userId,
        storage: typeof window === 'undefined' ? null : browserStorage(),
        send: (ops) => send(userId, ops),
        setTimer: (run, ms) => setTimeout(run, ms),
        exclusive: async (run) => {
          if (navigator.locks) await navigator.locks.request(`filmmoo.outbox.${userId}`, run);
          else await run();
        },
      }),
    [userId]
  );
  const state = useSyncExternalStore(outbox.subscribe, outbox.getState, () => NOTHING_WAITING);

  useEffect(() => {
    const flush = () => void outbox.flush();
    flush();
    window.addEventListener('online', flush);
    // Leaving the page, and coming back to it, perhaps signed in again.
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [outbox]);

  const value = useMemo<OutboxValue>(
    () => ({
      act: (tmdbId, action) => {
        const id = crypto.randomUUID();
        outbox.add({ id, kind: 'act', tmdbId, action });
        return id;
      },
      undo: outbox.undo,
      forget: (tmdbId) => outbox.add({ id: crypto.randomUUID(), kind: 'forget', tmdbId }),
      state,
      flush: outbox.flush,
      clear: outbox.clear,
      pendingMovieIds: outbox.pendingMovieIds,
    }),
    [outbox, state]
  );

  return (
    <OutboxContext.Provider value={value}>
      {children}
      <OutboxNotice state={state} onRetry={outbox.flush} />
    </OutboxContext.Provider>
  );
}

function OutboxNotice({ state, onRetry }: { state: OutboxState; onRetry: () => Promise<void> }) {
  const pathname = usePathname();
  const swipes = `${state.waiting} ${state.waiting === 1 ? 'swipe' : 'swipes'}`;
  const showing = state.waiting > 0 && state.problem !== 'none';

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
      {showing && (
        <div className="pointer-events-auto flex items-center gap-4 rounded-lg bg-white px-4 py-3 text-sm text-black">
          {state.problem === 'signed_out' ? (
            <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="font-semibold underline">
              Sign in to save {swipes}
            </Link>
          ) : (
            <>
              <span>{swipes} not saved</span>
              <button type="button" onClick={() => void onRetry()} className="min-h-11 font-semibold underline">
                Retry
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
