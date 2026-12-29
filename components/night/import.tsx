'use client';

import { useEffect, useState } from 'react';
import { claimNights } from '@/actions/movie-night';

export function NightImport() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void claimNights().then((count) => {
      if (count) location.reload();
    }).catch(() => setFailed(true));
  }, []);
  return failed ? (
    <button className="min-h-12 bg-ink text-ground" onClick={() => location.reload()}>
      Movie Night choices could not be saved. Retry
    </button>
  ) : null;
}
