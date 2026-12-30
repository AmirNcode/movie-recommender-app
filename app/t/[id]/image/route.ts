import { getSharedTaste } from '@/lib/shared-taste';
import { tasteImage } from '@/lib/taste-image';

/**
 * The picture chat apps show for a link. A plain route and not the
 * opengraph-image convention, which would cache it: a card someone stops
 * sharing must be gone from here at once.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const taste = await getSharedTaste((await params).id);
  if (!taste) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  return tasteImage(taste.card, 'wide');
}
