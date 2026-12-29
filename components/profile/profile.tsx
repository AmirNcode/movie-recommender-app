'use client';
import { useState } from 'react';
import { useOutbox } from '@/components/outbox-provider';
import { createClient } from '@/lib/supabase/client';
export function LogOut() {
  const { flush, waitingCount, clear } = useOutbox();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function leave() {
    setBusy(true);
    try {
      await Promise.race([flush(), new Promise((resolve) => setTimeout(resolve, 3000))]);
      const n = waitingCount();
      if (n && !confirm(n + (n === 1 ? " swipe isn't" : " swipes aren't") + ' saved. Log out anyway?')) return;
      clear();
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
      window.location.replace('/login');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="min-h-12 w-full rounded-button bg-raised font-semibold" disabled={busy} onClick={leave}>
        Log out
      </button>
      {error && <p role="alert">Could not log out. Try again.</p>}
    </>
  );
}
