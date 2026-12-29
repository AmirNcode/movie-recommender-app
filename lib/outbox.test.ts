import { describe, expect, it, vi } from 'vitest';
import { createOutbox, isOutboxOp, type OutboxOp, type SendResult } from './outbox';

class FakeStorage implements Storage {
  private items = new Map<string, string>();
  full = false;
  get length() {
    return this.items.size;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.full) throw new DOMException('full', 'QuotaExceededError');
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  clear() {
    this.items.clear();
  }
}

const act = (n: number): OutboxOp => ({ id: `act-${n}`, kind: 'act', tmdbId: n, action: 'watched' });
const allDone = (ops: OutboxOp[]): SendResult => ({
  kind: 'ok',
  results: ops.map(({ id }) => ({ id, status: 'done' })),
});

/** An outbox whose requests stay open until answered, and whose timers fire by hand. */
function setUp({ storage = new FakeStorage() as Storage | null, userId = 'anna' } = {}) {
  const sent: { ops: OutboxOp[]; answer: (result: SendResult) => Promise<void> }[] = [];
  const timers: { run: () => void; ms: number }[] = [];
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  const outbox = createOutbox({
    userId,
    storage,
    send: (ops) =>
      new Promise((resolve) => {
        sent.push({
          ops,
          answer: async (result) => {
            resolve(result);
            await settle();
          },
        });
      }),
    setTimer: (run, ms) => timers.push({ run, ms }),
  });
  const ids = () => sent.map((request) => request.ops.map((op) => op.id));
  const fireTimer = async () => {
    timers.at(-1)!.run();
    await settle();
  };
  return { outbox, sent, timers, ids, settle, fireTimer, storage };
}

describe('sending', () => {
  it('sends in order, one batch at a time, 20 at most', async () => {
    const { outbox, sent, ids, settle } = setUp();
    for (let n = 1; n <= 25; n++) outbox.add(act(n));
    await settle();
    expect(ids()).toEqual([['act-1']]);
    await sent[0].answer(allDone(sent[0].ops));
    expect(ids()[1]).toEqual(Array.from({ length: 20 }, (_, i) => `act-${i + 2}`));
    expect(sent).toHaveLength(2);
    await sent[1].answer(allDone(sent[1].ops));
    expect(ids()[2]).toEqual(['act-22', 'act-23', 'act-24', 'act-25']);
    await sent[2].answer(allDone(sent[2].ops));
    expect(sent).toHaveLength(3);
    expect(outbox.getState()).toEqual({ waiting: 0, problem: 'none' });
  });

  it('drops what the server rejects, and keeps the rest in order', async () => {
    const { outbox, sent, ids, settle, fireTimer } = setUp();
    outbox.add(act(1));
    outbox.add(act(2));
    outbox.add(act(3));
    outbox.add(act(4));
    await settle();
    await sent[0].answer(allDone(sent[0].ops));
    await sent[1].answer({
      kind: 'ok',
      results: [
        { id: 'act-2', status: 'rejected' },
        { id: 'act-3', status: 'retry' },
        { id: 'act-4', status: 'retry' },
      ],
    });
    expect(outbox.getState().waiting).toBe(2);
    await fireTimer();
    expect(ids()[2]).toEqual(['act-3', 'act-4']);
  });

  it('keeps an operation the server did not mention', async () => {
    const { outbox, sent, settle } = setUp();
    outbox.add(act(1));
    await settle();
    await sent[0].answer({ kind: 'ok', results: [] });
    expect(outbox.getState().waiting).toBe(1);
  });

  it('treats a request that throws as failed', async () => {
    const timers: number[] = [];
    const outbox = createOutbox({
      userId: 'anna',
      storage: null,
      send: () => Promise.reject(new Error('offline')),
      setTimer: (_, ms) => timers.push(ms),
    });
    outbox.add(act(1));
    await outbox.flush();
    expect(outbox.getState().waiting).toBe(1);
    expect(timers).toContain(1000);
  });
});

describe('when something unexpected goes wrong', () => {
  const setUpBroken = (deps: Partial<Parameters<typeof createOutbox>[0]>) => {
    const send = vi.fn(async (ops: OutboxOp[]) => allDone(ops));
    const setTimer = vi.fn();
    return { outbox: createOutbox({ userId: 'anna', storage: null, send, setTimer, ...deps }), setTimer };
  };

  it('waits before trying again when the lock is refused', async () => {
    const exclusive = vi.fn(() => Promise.reject(new Error('no lock')));
    const { outbox, setTimer } = setUpBroken({ exclusive });
    outbox.add(act(1));
    await outbox.flush();
    await new Promise((resolve) => setImmediate(resolve));
    expect(exclusive.mock.calls.length).toBeLessThanOrEqual(2);
    expect(setTimer).toHaveBeenCalled();
    expect(outbox.getState().waiting).toBe(1);
  });

  it('waits before trying again when the answer makes no sense', async () => {
    const send = vi.fn(async () => ({ kind: 'ok' }) as SendResult);
    const { outbox, setTimer } = setUpBroken({ send });
    outbox.add(act(1));
    await outbox.flush();
    await new Promise((resolve) => setImmediate(resolve));
    expect(send.mock.calls.length).toBeLessThanOrEqual(2);
    expect(setTimer).toHaveBeenCalled();
    expect(outbox.getState().waiting).toBe(1);
  });
});

describe('undo', () => {
  it('forgets a swipe that was never sent', async () => {
    const { outbox, sent, ids, settle } = setUp();
    outbox.add(act(1));
    outbox.add(act(2));
    outbox.undo('act-2');
    await settle();
    await sent[0].answer(allDone(sent[0].ops));
    expect(ids()).toEqual([['act-1']]);
    expect(outbox.getState().waiting).toBe(0);
  });

  it('follows a swipe that is on its way, or has arrived', async () => {
    const { outbox, sent, settle } = setUp();
    outbox.add(act(1));
    await settle();
    outbox.undo('act-1');
    await sent[0].answer(allDone(sent[0].ops));
    expect(sent[1].ops).toMatchObject([{ kind: 'undo', targetId: 'act-1' }]);
    await sent[1].answer(allDone(sent[1].ops));
    outbox.undo('act-1');
    await settle();
    expect(sent[2].ops).toMatchObject([{ kind: 'undo', targetId: 'act-1' }]);
  });

  it('follows a swipe whose request failed, since it may have arrived', async () => {
    const { outbox, sent, storage, settle } = setUp();
    outbox.add(act(1));
    await settle();
    await sent[0].answer({ kind: 'failed' });
    // Another tab, or the same page after a reload.
    const next = setUp({ storage });
    next.outbox.undo('act-1');
    void next.outbox.flush();
    await next.settle();
    expect(next.sent[0].ops).toMatchObject([
      { id: 'act-1', kind: 'act' },
      { kind: 'undo', targetId: 'act-1' },
    ]);
  });
});

describe('when saving fails', () => {
  it('waits longer each time, and says so after the third', async () => {
    const { outbox, sent, timers, settle, fireTimer } = setUp();
    outbox.add(act(1));
    await settle();
    const problems: string[] = [];
    for (let n = 0; n < 7; n++) {
      await sent[n].answer({ kind: 'failed' });
      problems.push(outbox.getState().problem);
      if (n < 6) await fireTimer();
    }
    expect(timers.map((timer) => timer.ms)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(problems).toEqual(['none', 'none', 'retrying', 'retrying', 'retrying', 'retrying', 'retrying']);

    await fireTimer();
    await sent[7].answer(allDone(sent[7].ops));
    expect(outbox.getState()).toEqual({ waiting: 0, problem: 'none' });
  });

  it('does not hurry because of a new swipe, but does when asked to', async () => {
    const { outbox, sent, settle, fireTimer } = setUp();
    outbox.add(act(1));
    await settle();
    await sent[0].answer({ kind: 'failed' });
    outbox.add(act(2));
    await settle();
    expect(sent).toHaveLength(1);
    void outbox.flush();
    await settle();
    expect(sent).toHaveLength(2);
    await sent[1].answer(allDone(sent[1].ops));
    await fireTimer();
    expect(sent).toHaveLength(2);
  });

  it('keeps everything when the session has ended, until the next flush', async () => {
    const { outbox, sent, timers, ids, settle } = setUp();
    outbox.add(act(1));
    await settle();
    await sent[0].answer({ kind: 'signed_out' });
    outbox.add(act(2));
    await settle();
    expect(outbox.getState()).toEqual({ waiting: 2, problem: 'signed_out' });
    expect(sent).toHaveLength(1);
    expect(timers).toHaveLength(0);

    const flushed = outbox.flush();
    await settle();
    expect(ids()[1]).toEqual(['act-1', 'act-2']);
    await sent[1].answer(allDone(sent[1].ops));
    await flushed;
    expect(outbox.getState()).toEqual({ waiting: 0, problem: 'none' });
  });
});

describe('storage', () => {
  it('goes on with what was waiting when the page was closed', async () => {
    const first = setUp();
    first.outbox.add(act(1));
    first.outbox.add(act(2));
    const second = setUp({ storage: first.storage });
    expect(second.outbox.getState().waiting).toBe(2);
    second.outbox.add(act(3));
    void second.outbox.flush();
    await second.settle();
    const all = second.ids().flat();
    expect(all.slice(0, 2)).toEqual(['act-1', 'act-2']);
  });

  it('never touches what someone else left in this browser', async () => {
    const anna = setUp();
    anna.outbox.add(act(1));
    const ben = setUp({ storage: anna.storage, userId: 'ben' });
    expect(ben.outbox.getState().waiting).toBe(0);
    await ben.outbox.flush();
    expect(ben.sent).toHaveLength(0);
    expect(ben.outbox.pendingMovieIds().size).toBe(0);
    ben.outbox.clear();
    expect(setUp({ storage: anna.storage }).outbox.getState().waiting).toBe(1);
  });

  it('does not mix up two people when one id begins with the other', () => {
    const long = setUp({ userId: 'ann.a' });
    long.outbox.add(act(1));
    expect(setUp({ storage: long.storage, userId: 'ann' }).outbox.getState().waiting).toBe(0);
  });

  it.each([
    ['there is none', () => null],
    [
      'it is full',
      () => {
        const storage = new FakeStorage();
        storage.full = true;
        return storage;
      },
    ],
    [
      'it is blocked',
      () =>
        new Proxy({} as Storage, {
          get() {
            throw new DOMException('blocked', 'SecurityError');
          },
        }),
    ],
  ])('works from memory when %s', async (_, make) => {
    const { outbox, sent, settle } = setUp({ storage: make() });
    outbox.add(act(1));
    outbox.add(act(2));
    await settle();
    await sent[0].answer(allDone(sent[0].ops));
    expect(sent[1].ops).toEqual([act(2)]);
    await sent[1].answer(allDone(sent[1].ops));
    expect(outbox.getState().waiting).toBe(0);
  });

  it('skips entries it cannot read', () => {
    const storage = new FakeStorage();
    storage.setItem('filmmoo.outbox.v1.anna.1.0', '{');
    storage.setItem('filmmoo.outbox.v1.anna.2.0', '{"op":{"id":"x","kind":"dance"}}');
    expect(setUp({ storage }).outbox.getState().waiting).toBe(0);
  });

  it('forgets everything of this person when cleared', async () => {
    const { outbox, storage } = setUp();
    outbox.add(act(1));
    outbox.clear();
    expect(outbox.getState().waiting).toBe(0);
    expect(storage!.length).toBe(0);
  });
});

it('knows which movies have an unsaved swipe', async () => {
  const { outbox } = setUp();
  outbox.add(act(1));
  outbox.add(act(2));
  outbox.add(act(3));
  outbox.add({ id: 'f', kind: 'forget', tmdbId: 3 });
  outbox.add({ id: 'u', kind: 'undo', targetId: 'act-1' });
  expect([...outbox.pendingMovieIds()]).toEqual([2]);
});

it('tells its listeners, and keeps the same state object between changes', () => {
  const { outbox } = setUp();
  const listener = vi.fn();
  const stop = outbox.subscribe(listener);
  outbox.add(act(1));
  expect(listener).toHaveBeenCalled();
  expect(outbox.getState()).toBe(outbox.getState());
  stop();
  listener.mockClear();
  outbox.add(act(2));
  expect(listener).not.toHaveBeenCalled();
});

describe('isOutboxOp', () => {
  const id = '3f2b8c1e-9d4a-4e6b-8f1a-2c3d4e5f6a7b';
  it.each([
    { id, kind: 'act', tmdbId: 603, action: 'want_to_watch' },
    { id, kind: 'undo', targetId: id },
    { id, kind: 'forget', tmdbId: 603 },
  ])('accepts $kind', (op) => expect(isOutboxOp(op)).toBe(true));
  it.each([
    null,
    [],
    { id: 7, kind: 'forget', tmdbId: 603 },
    { id, kind: 'act', tmdbId: 603, action: 'unwatched' },
    { id, kind: 'act', tmdbId: 0, action: 'loved' },
    { id, kind: 'act', tmdbId: '603', action: 'loved' },
    { id, kind: 'undo' },
    { id, kind: 'dance' },
  ])('refuses %j', (op) => expect(isOutboxOp(op)).toBe(false));
});
