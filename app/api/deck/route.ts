import { asUser } from '@/lib/api';
import { loadDeck } from '@/lib/deck';
import { jsonPrivate } from '@/lib/http';

/** The next movies to swipe. */
export async function GET() {
  return asUser('getQueuedMovies', 'Movies did not load. Try again.', async ({ userId }) =>
    jsonPrivate({ movies: await loadDeck(userId) })
  );
}
