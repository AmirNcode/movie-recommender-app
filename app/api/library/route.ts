import { asUser } from '@/lib/api';
import { jsonFailure, jsonPrivate } from '@/lib/http';
import { parseLibraryQuery } from '@/lib/library-query';
import { loadLibrary } from '@/lib/shelf';

/** One page of the signed-in person's library: ?list=&q=&beforeAt=&beforeId= */
export async function GET(request: Request) {
  const query = parseLibraryQuery(new URL(request.url).searchParams);
  if (!query) return jsonFailure({ ok: false, code: 'validation', message: 'That list does not exist.' });

  return asUser('getLibrary', 'Your library did not load. Try again.', async ({ client }) => {
    const result = await loadLibrary(client, query.list, query.search, query.before);
    return result.ok ? jsonPrivate(result.data) : jsonFailure(result);
  });
}
