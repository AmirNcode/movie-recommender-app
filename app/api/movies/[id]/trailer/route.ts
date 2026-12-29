import { asUser } from '@/lib/api';
import { jsonFailure, jsonPrivate } from '@/lib/http';
import { isMovieId } from '@/lib/movie-card';
import { loadTrailer } from '@/lib/movie-extras';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!isMovieId(id)) return jsonFailure({ ok: false, code: 'validation', message: 'That movie does not exist.' });
  return asUser('getTrailer', 'The trailer did not load. Try again.', async () =>
    jsonPrivate({ trailerKey: await loadTrailer(id) })
  );
}
