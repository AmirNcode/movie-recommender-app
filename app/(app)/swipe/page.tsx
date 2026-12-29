import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getPreferences } from '@/actions/preferences';
import { SwipeLoading, SwipeScreen, type SwipeStart } from '@/components/swipe-screen';
import { loadDeck } from '@/lib/deck';
import { logger } from '@/lib/logger';
import { createClient } from '@/lib/supabase/server';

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
  return { movies, genres: preferences?.ok ? preferences.data.genres : [] };
}

async function loadMovies(): Promise<SwipeStart['movies']> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user ? await loadDeck(user.id) : null;
  } catch (error) {
    logger.error('DECK_LOAD_FAILED', { error: String(error) });
    return null;
  }
}
