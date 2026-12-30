import { TastePage } from '@/components/taste/taste-page';
import { logger } from '@/lib/logger';
import { getOwnSharedTaste } from '@/lib/shared-taste';
import { createClient } from '@/lib/supabase/server';
import { loadTaste } from '@/lib/taste';

export const metadata = { title: 'Taste card | Filmmoo' };

async function load() {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  const failed = (error: unknown) => {
    logger.error('TASTE_PAGE_FAILED', { error: String(error) });
    return null;
  };
  const [taste, shared] = await Promise.all([loadTaste(client).catch(failed), getOwnSharedTaste(user.id).catch(failed)]);
  return { userId: user.id, taste, isShared: shared?.isShared ?? false };
}

export default async function Taste() {
  const loaded = await load();
  // The layout sends signed-out visitors to the login page.
  return loaded && <TastePage {...loaded} />;
}
