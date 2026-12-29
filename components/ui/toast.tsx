'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

const VISIBLE_MS = 4000;

const ToastContext = createContext<((message: string) => void) | null>(null);

/** Shows a short message, and has screen readers say it. A new one replaces the last. */
export function useToast(): (message: string) => void {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider above it');
  return show;
}

/**
 * Messages sit at the top, clear of the action buttons and the tabs. `notice`
 * shares the space, so that the two never cover each other.
 */
export function ToastProvider({ notice, children }: { notice?: ReactNode; children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => setToast((last) => ({ id: (last?.id ?? 0) + 1, message })), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast((current) => (current === toast ? null : current)), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+12px)] z-50 flex flex-col items-center gap-2 px-4">
        {notice}
        <div role="status">
          {toast && (
            <p key={toast.id} className="rounded-button bg-ink px-4 py-3 font-semibold text-ground">
              {toast.message}
            </p>
          )}
        </div>
      </div>
    </ToastContext.Provider>
  );
}
