'use client';

import { CloudOff } from 'lucide-react';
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
  /** Whether anything is unsaved right now, also between two renders. */
  waitingCount: () => number;
  hasWaiting: () => boolean;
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
      waitingCount: () => outbox.getState().waiting,
      hasWaiting: () => outbox.getState().waiting > 0,
    }),
    [outbox, state]
  );

  return (
    <OutboxContext.Provider value={value}>
      {children}
    </OutboxContext.Provider>
  );
}

/** Says when swipes are not being saved, and what to do about it. */
export function OutboxNotice() {
  const { state, flush } = useOutbox();
  const pathname = usePathname();
  const swipes = `${state.waiting} ${state.waiting === 1 ? 'swipe' : 'swipes'}`;
  const showing = state.waiting > 0 && state.problem !== 'none';

  return (
    <div role="status">
      {showing && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-button bg-ink pl-4 text-ground">
          <CloudOff aria-hidden size={20} className="shrink-0" />
          {state.problem === 'signed_out' ? (
            <Link
              href={`/login?next=${encodeURIComponent(pathname)}`}
              className="flex min-h-11 items-center pr-4 font-semibold underline underline-offset-4"
            >
              Sign in to save {swipes}
            </Link>
          ) : (
            <>
              <span>{swipes} not saved</span>
              <button
                type="button"
                onClick={() => void flush()}
                className="min-h-11 px-4 font-semibold underline underline-offset-4"
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
