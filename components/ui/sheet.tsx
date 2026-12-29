'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/** A panel that slides up over the screen. Escape, the X and a tap outside all close it. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  // Leaving the screen with the sheet open must not leave the page inert.
  useEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // Also runs for Escape. When `open` is already false, the owner closed it.
      onClose={() => open && onClose()}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg translate-y-full overflow-y-auto overscroll-contain rounded-t-card bg-surface text-ink transition-[translate,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-black/60 open:translate-y-0 motion-reduce:transition-none starting:open:translate-y-full"
    >
      <div className="px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+20px)]">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id={titleId} className="font-title text-3xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Close"
            className="-mr-2 grid size-11 shrink-0 place-items-center rounded-button text-muted hover:text-ink"
          >
            <X aria-hidden size={24} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
