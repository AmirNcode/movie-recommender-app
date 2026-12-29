import { asUser } from '@/lib/api';
import { jsonFailure, jsonPrivate } from '@/lib/http';
import { isMovieId } from '@/lib/movie-card';
import { countryFrom, loadProviders } from '@/lib/movie-extras';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!isMovieId(id)) return jsonFailure({ ok: false, code: 'validation', message: 'That movie does not exist.' });
  return asUser('getWatchProviders', 'Streaming services did not load. Try again.', async () =>
    jsonPrivate({ providers: await loadProviders(id, countryFrom(request.headers.get('accept-language'))) })
  );
}
