import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getPreferences } from '@/actions/preferences';
import { SwipeLoading, SwipeScreen, type SwipeStart } from '@/components/swipe-screen';
import { signedInWithin } from '@/lib/api';
import { loadDeck } from '@/lib/deck';
import { logger } from '@/lib/logger';

export const metadata: Metadata = { title: 'Swipe | Filmmoo' };

export default function SwipePage() {
  // Not awaited: someone coming back to an open deck never waits for this.
  return (
    <Suspense fallback={<SwipeLoading />}>
      <SwipeScreen initial={loadStart()} />
    </Suspense>
  );
}

async function loadStart(): Promise<SwipeStart> {
  const [movies, preferences] = await Promise.all([loadMovies(), getPreferences().catch(() => null)]);
  return { movies, ratings: preferences?.ok ? preferences.data.ratings : [], genres: preferences?.ok ? preferences.data.genres : [] };
}

async function loadMovies(): Promise<SwipeStart['movies']> {
  try {
    const user = await signedInWithin('getQueuedMovies');
    return user.ok ? await loadDeck(user.userId) : null;
  } catch (error) {
    logger.error('DECK_LOAD_FAILED', { error: String(error) });
    return null;
  }
}
