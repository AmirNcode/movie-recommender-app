/**
 * Swipes waiting to be saved. Each is written down before it is sent and
 * crossed off when the server has answered for it, so a dropped connection, a
 * closed page or an expired session loses nothing. The server ignores an id it
 * has already seen, which makes sending twice harmless.
 */
import { isScore } from './ratings';
import { isMovieId } from '@/lib/movie-card';
import type { CardAction } from '@/types/cards';

export type OutboxOp =
  | { id: string; kind: 'act'; tmdbId: number; action: CardAction }
  | { id: string; kind: 'undo'; targetId: string }
  | { id: string; kind: 'forget'; tmdbId: number };

export type OpResult = { id: string; status: 'done' | 'rejected' | 'retry' };

export type SendResult = { kind: 'ok'; results: OpResult[] } | { kind: 'signed_out' } | { kind: 'failed' };

export type OutboxState = { waiting: number; problem: 'none' | 'retrying' | 'signed_out' };

export type Outbox = {
  add(op: OutboxOp): void;
  /** Reverses an act: takes it back if it was never sent, and otherwise sends an undo. */
  undo(targetId: string): void;
  /** Sends what is waiting now, even after a failure or an ended session. */
  flush(): Promise<void>;
  /** Movies with a swipe the server does not know about yet. */
  pendingMovieIds(): Set<number>;
  clear(): void;
  getState(): OutboxState;
  subscribe(listener: () => void): () => void;
};

type Deps = {
  userId: string;
  storage: Storage | null;
  send: (ops: OutboxOp[]) => Promise<SendResult>;
  setTimer: (run: () => void, ms: number) => void;
  /** Keeps two tabs from sending at the same time. */
  exclusive?: (run: () => Promise<void>) => Promise<void>;
};

/** `tried` means it may have reached the server, whatever came back. */
type Entry = { op: OutboxOp; tried: boolean };
type Listed = Entry & { key: string; time: number; n: number };

export const MAX_BATCH = 20;
const DELAYS_S = [1, 2, 4, 8, 16, 30];
const FAILURES_BEFORE_NOTICE = 3;

const ACTIONS: ReadonlySet<unknown> = new Set<CardAction>([
  'want_to_watch',
  'not_interested',
  'disliked',
  'watched',
  'meh',
  'loved',
]);

export function isOutboxOp(value: unknown): value is OutboxOp {
  if (typeof value !== 'object' || value === null) return false;
  const op = value as Record<string, unknown>;
  if (typeof op.id !== 'string') return false;
  switch (op.kind) {
    case 'act':
      return isMovieId(op.tmdbId) && (isScore(op.action) || ACTIONS.has(op.action));
    case 'undo':
      return typeof op.targetId === 'string';
    case 'forget':
      return isMovieId(op.tmdbId);
    default:
      return false;
  }
}

function parseEntry(text: string | null): Entry | null {
  try {
    const value = JSON.parse(text ?? 'null') as { op?: unknown; tried?: unknown } | null;
    return isOutboxOp(value?.op) ? { op: value.op, tried: value.tried === true } : null;
  } catch {
    return null;
  }
}

export function createOutbox({ userId, storage, send, setTimer, exclusive = (run) => run() }: Deps): Outbox {
  // One key per operation, so that two tabs never overwrite each other's.
  const prefix = `filmmoo.outbox.v1.${userId}.`;
  /** Holds what storage would not take. */
  const memory = new Map<string, Entry>();
  const listeners = new Set<() => void>();

  let lastTime = 0;
  let failures = 0;
  let problem: OutboxState['problem'] = 'none';
  /** After a failure, or the end of the session: new swipes wait too. */
  let paused = false;
  let running: Promise<void> | null = null;
  let timerId = 0;
  let state: OutboxState = { waiting: list().length, problem };

  /** Everything waiting, oldest first, including what other tabs added. */
  function list(): Listed[] {
    const found = new Map<string, Entry>(memory);
    try {
      for (let i = 0; storage && i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix) || found.has(key)) continue;
        const entry = parseEntry(storage.getItem(key));
        if (entry) found.set(key, entry);
      }
    } catch {
      // Blocked storage: go on with what is in memory.
    }
    return [...found]
      .flatMap(([key, entry]) => {
        const place = /^(\d+)\.(\d+)$/.exec(key.slice(prefix.length));
        return place ? [{ ...entry, key, time: Number(place[1]), n: Number(place[2]) }] : [];
      })
      .sort((a, b) => a.time - b.time || a.n - b.n);
  }

  function write(key: string, entry: Entry) {
    try {
      if (!storage) throw new Error('No storage');
      storage.setItem(key, JSON.stringify(entry));
      memory.delete(key);
    } catch {
      memory.set(key, entry);
    }
  }

  function remove(key: string) {
    memory.delete(key);
    try {
      storage?.removeItem(key);
    } catch {
      // Blocked storage never held it.
    }
  }

  function newKey(): string {
    const waiting = list();
    // Never before anything that is waiting, even if the clock has moved back.
    lastTime = Math.max(Date.now(), lastTime, waiting.at(-1)?.time ?? 0);
    const n = waiting.filter((entry) => entry.time === lastTime).reduce((max, entry) => Math.max(max, entry.n + 1), 0);
    return `${prefix}${lastTime}.${n}`;
  }

  function changed() {
    const waiting = list().length;
    if (waiting === state.waiting && problem === state.problem) return;
    state = { waiting, problem };
    for (const listener of listeners) listener();
  }

  function fail() {
    failures += 1;
    problem = failures >= FAILURES_BEFORE_NOTICE ? 'retrying' : 'none';
    paused = true;
    const id = ++timerId;
    setTimer(
      () => {
        if (id === timerId && paused) void flush();
      },
      DELAYS_S[Math.min(failures, DELAYS_S.length) - 1] * 1000
    );
  }

  async function sendAll(): Promise<void> {
    while (!paused) {
      const batch = list().slice(0, MAX_BATCH);
      if (batch.length === 0) {
        failures = 0;
        problem = 'none';
        break;
      }
      for (const { key, op, tried } of batch) if (!tried) write(key, { op, tried: true });

      const result = await send(batch.map((entry) => entry.op)).catch((): SendResult => ({ kind: 'failed' }));

      if (result.kind === 'signed_out') {
        problem = 'signed_out';
        paused = true;
      } else if (result.kind === 'failed') {
        fail();
      } else {
        const status = new Map(result.results.map((item) => [item.id, item.status]));
        const settled = batch.filter(({ op }) => status.get(op.id) === 'done' || status.get(op.id) === 'rejected');
        for (const { key } of settled) remove(key);
        if (settled.length < batch.length) {
          fail();
        } else {
          failures = 0;
          problem = 'none';
        }
      }
      changed();
    }
    changed();
  }

  function pump(): Promise<void> {
    running ??= exclusive(sendAll)
      .catch(() => {
        // Not expected, but trying again at once would never end.
        fail();
        changed();
      })
      .finally(() => {
        running = null;
        // Something may have been added just as the last batch finished.
        if (!paused && list().length > 0) void pump();
      });
    return running;
  }

  function flush(): Promise<void> {
    paused = false;
    timerId += 1;
    return pump();
  }

  function add(op: OutboxOp) {
    write(newKey(), { op, tried: false });
    changed();
    if (!paused) void pump();
  }

  return {
    add,
    undo(targetId) {
      const unsent = list().find(({ op, tried }) => op.id === targetId && op.kind === 'act' && !tried);
      if (!unsent) {
        add({ id: crypto.randomUUID(), kind: 'undo', targetId });
        return;
      }
      remove(unsent.key);
      changed();
    },
    flush,
    pendingMovieIds() {
      const movies = new Map<string, number>();
      for (const { op } of list()) {
        if (op.kind === 'act') movies.set(op.id, op.tmdbId);
        else if (op.kind === 'undo') movies.delete(op.targetId);
        else for (const [id, tmdbId] of movies) if (tmdbId === op.tmdbId) movies.delete(id);
      }
      return new Set(movies.values());
    },
    clear() {
      for (const { key } of list()) remove(key);
      changed();
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
