import { asUser } from '@/lib/api';
import { jsonFailure, readJson } from '@/lib/http';
import { getOwnSharedTaste } from '@/lib/shared-taste';
import { loadTaste } from '@/lib/taste';
import { tasteImage } from '@/lib/taste-image';

/**
 * The signed-in person's card as a picture to save. Makes nothing public.
 * `userId` is who the page was opened for: someone else may have signed in since.
 */
export async function POST(request: Request) {
  const body = await readJson(request);
  return asUser('drawTasteCard', 'Your picture could not be made. Try again.', async ({ userId, client }) => {
    if (body?.userId !== userId) {
      return jsonFailure({ ok: false, code: 'unauthorized', message: 'Someone else is signed in. Reload the page.' });
    }
    const [{ card }, shared] = await Promise.all([loadTaste(client), getOwnSharedTaste(userId)]);
    if (!card) {
      return jsonFailure({ ok: false, code: 'validation', message: 'Rate a few more movies to get your card.' });
    }
    const image = await tasteImage({ ...card, name: shared?.name ?? null }, 'card');
    image.headers.set('Content-Disposition', 'attachment; filename="filmmoo-taste-card.png"');
    return image;
  });
}
