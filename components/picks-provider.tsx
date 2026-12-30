'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDeck } from '@/components/deck-provider';
import { useOutbox } from '@/components/outbox-provider';
import { localDate } from '@/lib/local-date';
import { isNewDay, nextUndecided } from '@/lib/pick-order';
import type { CardAction, Decision } from '@/types/cards';
import type { DailyPick, PicksResponse } from '@/types/picks';

const ASK_AGAIN_MS = 2_000;
const GET_TIMEOUT_MS = 30_000;
/** As long as the route may run. */
const POST_TIMEOUT_MS = 60_000;
/** Enough for one attempt that died, which takes a minute to notice, and one more. */
const GIVE_UP_MS = 150_000;

type Answer = Exclude<PicksResponse, { status: 'none' | 'making' }>;
type PicksView = Answer | { status: 'loading' | 'choosing' | 'error' };

type PicksValue = {
  view: PicksView;
  /** The pick on screen, or null when all five are decided. */
  current: DailyPick | null;
  select: (position: number) => void;
  /** Loads today's picks and makes them if needed. When they are shown, only brings them up to date. */
  open: () => Promise<void>;
  /** Saves a choice and moves on. The same choice again reverses it. */
  choose: (pick: DailyPick, action: CardAction) => 'saved' | 'undone' | 'cannot_undo';
  /** Saves a choice and moves on, also when it is the same one again. */
  keep: (pick: DailyPick, action: CardAction) => void;
};

const PicksContext = createContext<PicksValue | null>(null);

export function usePicks(): PicksValue {
  const value = useContext(PicksContext);
  if (!value) throw new Error('usePicks needs a PicksProvider above it');
  return value;
}

/** Holds the day's picks above the screens, so that coming back shows them at once. */
export function PicksProvider({ children }: { children: ReactNode }) {
  const { flush, hasWaiting } = useOutbox();
  const { act, undoOne } = useDeck();
  const [view, setView] = useState<PicksView>({ status: 'loading' });
  const [selected, setSelected] = useState<number | null>(null);
  // What the latest event left, for events that follow before the next render.
  const latest = useRef(view);
  const running = useRef<{ date: string; isRefresh: boolean; abort: AbortController } | null>(null);
  /** Counts choices, to notice an answer that was on its way when one was made. */
  const choices = useRef(0);

  const update = useCallback((next: PicksView) => {
    latest.current = next;
    setView(next);
  }, []);

  const open = useCallback(async () => {
    const shown = latest.current;
    const date = localDate();
    const isRefresh = shown.status === 'ready' && !isNewDay(shown.date, new Date());
    // Already on its way.
    if (!isRefresh && running.current?.date === date && !running.current.isRefresh) return;

    running.current?.abort.abort();
    const abort = new AbortController();
    const run = { date, isRefresh, abort };
    running.current = run;
    if (!isRefresh) {
      setSelected(null);
      update({ status: 'loading' });
    }

    try {
      // The server only knows of swipes that are saved.
      if (hasWaiting()) await flush();
      if (isRefresh && hasWaiting()) return;
      const before = choices.current;
      const answer = await askForPicks(date, abort.signal, () => {
        if (!isRefresh && !abort.signal.aborted) update({ status: 'choosing' });
      });
      if (!abort.signal.aborted && choices.current === before) update(answer);
    } catch {
      // Picks that are on screen stay there.
      if (!abort.signal.aborted && !isRefresh) update({ status: 'error' });
    } finally {
      if (running.current === run) running.current = null;
    }
  }, [flush, hasWaiting, update]);

  /** Shows a decision on a pick, and returns all five as they are now. */
  const decide = useCallback(
    (pick: DailyPick, decision: Decision | null) => {
      const shown = latest.current;
      if (shown.status !== 'ready') return [];
      choices.current += 1;
      const picks = shown.picks.map((item) => (item.position === pick.position ? { ...item, decision } : item));
      update({ ...shown, picks });
      return picks;
    },
    [update]
  );

  const keep = useCallback(
    (pick: DailyPick, action: CardAction) => {
      const picks = decide(pick, { action, opId: act(pick, action) });
      setSelected(nextUndecided(picks, pick.position));
    },
    [act, decide]
  );

  const choose = useCallback(
    (pick: DailyPick, action: CardAction) => {
      if (latest.current.status !== 'ready') return 'cannot_undo';
      if (pick.decision?.action !== action) {
        keep(pick, action);
        return 'saved';
      }
      if (typeof action === 'number') return 'saved';
      if (!pick.decision.opId) return 'cannot_undo';
      undoOne(pick.decision.opId);
      decide(pick, null);
      setSelected(pick.position);
      // An earlier choice may hold again, and only the server knows which.
      void open();
      return 'undone';
    },
    [decide, keep, open, undoOne]
  );

  const value = useMemo<PicksValue>(() => {
    const picks = view.status === 'ready' ? view.picks : [];
    const position = selected ?? nextUndecided(picks, 0);
    return {
      view,
      current: picks.find((pick) => pick.position === position) ?? null,
      select: setSelected,
      open,
      choose,
      keep,
    };
  }, [choose, keep, open, selected, view]);

  return <PicksContext.Provider value={value}>{children}</PicksContext.Provider>;
}

/** Asks until there is an answer to show, and has the picks made if there are none. */
async function askForPicks(date: string, signal: AbortSignal, onChoosing: () => void): Promise<Answer> {
  const giveUpAt = Date.now() + GIVE_UP_MS;
  let answer = await get(date, signal);
  while (Date.now() < giveUpAt) {
    if (answer.status === 'none') {
      onChoosing();
      answer = await make(date, signal);
      if (answer.status === 'none') break;
    } else if (answer.status === 'making') {
      // Another tab or device is making them. If it dies, this turns into `none`.
      onChoosing();
      await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS));
      answer = await get(date, signal);
    } else {
      return answer;
    }
  }
  throw new Error('The picks were not made in time');
}

function get(date: string, signal: AbortSignal): Promise<PicksResponse> {
  return read(fetch(`/api/picks?date=${date}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(GET_TIMEOUT_MS)]) }));
}

function make(date: string, signal: AbortSignal): Promise<PicksResponse> {
  return read(
    fetch('/api/picks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(POST_TIMEOUT_MS)]),
    })
  );
}

async function read(request: Promise<Response>): Promise<PicksResponse> {
  const response = await request;
  if (!response.ok) throw new Error(`Picks answered ${response.status}`);
  return (await response.json()) as PicksResponse;
}
