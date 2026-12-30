'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { previewTasteCard, removeTasteCard, saveTasteCard, type SharePreview } from '@/actions/taste-card';
import { useOutbox } from '@/components/outbox-provider';
import { Sheet } from '@/components/ui/sheet';
import { parseCardName } from '@/lib/card-name';
import { MAX_CARD_NAME } from '@/lib/taste-card';
import { TasteCardImage } from './taste-card';

const main = 'grid min-h-13 w-full place-items-center rounded-button bg-red px-4 font-bold disabled:opacity-60';
const other = 'grid min-h-13 w-full place-items-center rounded-button bg-raised px-4 font-bold disabled:opacity-60';
/** The server makes the card, and would make it without these. */
export const UNSAVED = 'Some swipes are not saved yet. Try again.';
const FAILED = 'That did not work. Check your connection and try again.';

type Props = {
  userId: string;
  /** Goes straight to the end, for when there is no card to show. */
  isStopping: boolean;
  onClose: () => void;
};

/** Shows the card as others will see it, and only then makes the link. */
export function ShareSheet({ open, ...props }: Props & { open: boolean }) {
  return (
    <Sheet open={open} onClose={props.onClose} title={props.isStopping ? 'Stop sharing' : 'Share your card'}>
      {/* Starts over each time, because the card may have changed. */}
      {open && <Steps {...props} />}
    </Sheet>
  );
}

function Steps({ userId, isStopping, onClose }: Props) {
  const router = useRouter();
  const { flush, hasWaiting } = useOutbox();
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [name, setName] = useState('');
  const [step, setStep] = useState<'card' | 'link' | 'stop' | 'stopped'>(isStopping ? 'stop' : 'card');
  const [error, setError] = useState('');
  const [isBusy, setBusy] = useState(!isStopping);
  const nameId = useId();
  const hasStarted = useRef(false);

  /** `keepName` when someone was already typing one. */
  const look = useCallback(
    async (keepName: boolean) => {
      setBusy(true);
      try {
        await flush();
        if (hasWaiting()) return setError(UNSAVED);
        const result = await previewTasteCard({ userId });
        if (!result.ok) return setError(result.message);
        setPreview(result.data);
        if (!keepName) setName(result.data.card.name ?? '');
      } catch {
        setError(FAILED);
      } finally {
        setBusy(false);
      }
    },
    [flush, hasWaiting, userId]
  );
  useEffect(() => {
    if (isStopping || hasStarted.current) return;
    hasStarted.current = true;
    void look(false);
  }, [isStopping, look]);

  async function save() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const result = await saveTasteCard({
        userId,
        name,
        fingerprint: preview.fingerprint,
        revision: preview.revision,
      });
      if (result.ok) {
        setPreview({ ...preview, shared: result.data, revision: result.data.revision });
        setStep('link');
        return;
      }
      setError(result.message);
      if (result.code === 'changed') {
        await look(true);
        router.refresh();
      }
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    setError('');
    try {
      const result = await removeTasteCard({ userId });
      if (result.ok) setStep('stopped');
      else setError(result.message);
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  const alert = error && (
    <p role="alert" className="rounded-button bg-raised p-3">
      {error}
    </p>
  );

  if (step === 'stopped') return <p role="status">Your card is no longer shared. The old link has stopped working.</p>;
  if (step === 'stop') {
    return (
      <div className="grid gap-3">
        <p>The link stops working for everyone. Pictures already sent in a chat may stay there.</p>
        {alert}
        <button type="button" className={main} disabled={isBusy} onClick={() => void stop()}>
          Stop sharing
        </button>
        <button type="button" className={other} disabled={isBusy} onClick={() => (isStopping ? onClose() : setStep('card'))}>
          Keep sharing
        </button>
      </div>
    );
  }
  if (!preview) {
    return (
      <div className="grid gap-3">
        {alert || <p role="status">Making your card…</p>}
        {error && (
          <button
            type="button"
            className={other}
            disabled={isBusy}
            onClick={() => {
              setError('');
              void look(false);
            }}
          >
            Try again
          </button>
        )}
      </div>
    );
  }
  if (step === 'link' && preview.shared) return <YourLink url={location.origin + preview.shared.url} />;

  const parsed = parseCardName(name);
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <TasteCardImage card={{ ...preview.card, name: parsed.ok ? parsed.name : null }} className="mx-auto max-w-72" />
      {alert}
      <div>
        <label htmlFor={nameId} className="font-semibold">
          Card name (optional)
        </label>
        <input
          id={nameId}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_CARD_NAME}
          autoComplete="off"
          aria-invalid={!parsed.ok}
          aria-describedby={`${nameId}-hint`}
          className="mt-1 min-h-12 w-full rounded-button bg-ground px-4 text-base"
        />
        <p id={`${nameId}-hint`} className="mt-1 text-sm text-muted">
          {parsed.ok ? 'Anyone with the link sees this card, as it is above.' : parsed.message}
        </p>
      </div>
      <button className={main} disabled={isBusy}>
        {isBusy ? 'One moment…' : preview.shared ? 'Update link' : 'Create link'}
      </button>
      {preview.shared && (
        <button type="button" className={other} disabled={isBusy} onClick={() => setStep('stop')}>
          Stop sharing
        </button>
      )}
    </form>
  );
}

/** A step of its own, so that the share menu opens straight from a tap, as browsers demand. */
function YourLink({ url }: { url: string }) {
  const [notice, setNotice] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Link copied');
    } catch {
      setNotice('Select the link above to copy it.');
    }
  }
  async function share() {
    try {
      await navigator.share({ title: 'My taste card', text: 'This is my movie taste. What’s yours?', url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setNotice('Sharing did not work. Copy the link.');
    }
  }
  return (
    <div className="grid gap-3">
      <p role="status">Your link is ready.</p>
      <input
        readOnly
        aria-label="Link to your card"
        value={url}
        onFocus={(event) => event.target.select()}
        className="min-h-12 w-full rounded-button bg-ground px-4 text-base"
      />
      {'share' in navigator && (
        <button type="button" className={main} onClick={() => void share()}>
          Share
        </button>
      )}
      <button type="button" className={'share' in navigator ? other : main} onClick={() => void copy()}>
        Copy link
      </button>
      <p role="status" className="min-h-6 text-muted">
        {notice}
      </p>
    </div>
  );
}
