'use client';
import { useEffect, useState } from 'react';
import { clearTrial, readTrial, storage } from '@/lib/trial';
export function TrialImport({ userId }: { userId: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const store = storage(),
      swipes = readTrial(store, Date.now());
    if (!swipes.length) return;
    let active = true;
    async function run() {
      setBusy(true);
      const response = await fetch('/api/trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ swipes, userId }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw Error();
      const { total } = await response.json();
      if (!active) return;
      clearTrial(store);
      // Refresh the signed-in deck and all counts after the import.
      if (!readTrial(store, Date.now()).length)
        location.replace(location.pathname === '/onboarding' && total >= 5 ? '/swipe' : location.href);
      else fail(true);
    }
    void run().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [userId]);
  return failed ? (
    <button className="min-h-12 bg-ink text-ground" onClick={() => location.reload()}>
      Trial swipes not saved. Retry
    </button>
  ) : busy ? (
    <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-ground">
      Saving your swipes…
    </div>
  ) : null;
}
