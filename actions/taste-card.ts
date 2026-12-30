'use server';

import { createHash, randomUUID } from 'node:crypto';
import { signedInWithin } from '@/lib/api';
import { parseCardName, suggestCardName } from '@/lib/card-name';
import { lastNickname } from '@/lib/last-nickname';
import { logger } from '@/lib/logger';
import { getOwnSharedTaste, isUuid, tastePath } from '@/lib/shared-taste';
import { createAdminClient } from '@/lib/supabase/admin';
import { loadTaste } from '@/lib/taste';
import type { TasteCard } from '@/lib/taste-card';
import type { ActionFailure, ActionResult } from '@/types/actions';

export type Shared = { url: string; revision: string };
export type SharePreview = {
  card: TasteCard;
  fingerprint: string;
  shared: Shared | null;
  /** What a save must name, so that it cannot undo what happened elsewhere since. */
  revision: string | null;
};

type SignedIn = Extract<Awaited<ReturnType<typeof signedInWithin>>, { ok: true }>;

const CHANGED: ActionFailure = {
  ok: false,
  code: 'changed',
  message: 'Your card has changed. Have another look before you share it.',
};

/**
 * Runs for whoever is signed in. `owner` is who the page was opened for. It
 * never decides whose card is used: it only refuses when someone else has
 * signed in to this browser since.
 */
async function asOwner<T>(
  owner: unknown,
  limit: string,
  run: (user: SignedIn) => Promise<ActionResult<T>>
): Promise<ActionResult<T>> {
  if (!isUuid(owner)) return { ok: false, code: 'validation', message: 'That request could not be read.' };
  try {
    const user = await signedInWithin(limit);
    if (!user.ok) return user;
    if (user.userId !== owner) {
      return { ok: false, code: 'unauthorized', message: 'Someone else is signed in. Reload the page.' };
    }
    return await run(user);
  } catch (error) {
    logger.error('TASTE_CARD_FAILED', { limit, error: String(error) });
    return { ok: false, code: 'save_failed', message: 'That did not work. Try again.' };
  }
}

/** The card without its name, and a fingerprint to tell whether it changed. */
async function buildCard({ client }: SignedIn): Promise<ActionResult<{ card: TasteCard; fingerprint: string }>> {
  const { card } = await loadTaste(client);
  if (!card) return { ok: false, code: 'no_taste_profile', message: 'Rate a few more movies to get your card.' };
  return { ok: true, data: { card, fingerprint: createHash('sha256').update(JSON.stringify(card)).digest('hex') } };
}

/** The card as others would see it, and the link if there is one. Publishes nothing. */
export async function previewTasteCard(input: { userId: string }): Promise<ActionResult<SharePreview>> {
  return asOwner(input?.userId, 'previewTasteCard', async (user) => {
    const [built, own] = await Promise.all([buildCard(user), getOwnSharedTaste(user.userId)]);
    if (!built.ok) return built;
    const shared = own?.isShared ? own : null;
    const name = shared ? shared.name : suggestCardName(await lastNickname(user.userId));
    return {
      ok: true,
      data: {
        card: { ...built.data.card, name },
        fingerprint: built.data.fingerprint,
        shared: shared && { url: tastePath(shared), revision: shared.revision },
        revision: own?.revision ?? null,
      },
    };
  });
}

/**
 * Publishes the card, or updates what is behind the link. The server makes the
 * card itself. Saves nothing when the card is not the one that was looked at,
 * or when the link was made, changed or removed elsewhere since.
 */
export async function saveTasteCard(input: {
  userId: string;
  name: string;
  fingerprint: string;
  /** The one that came with the preview. */
  revision: string | null;
}): Promise<ActionResult<Shared>> {
  return asOwner(input?.userId, 'saveTasteCard', async (user) => {
    const { fingerprint, revision } = input;
    const name = parseCardName(input.name);
    if (!name.ok) return { ok: false, code: 'validation', message: name.message };
    if (typeof fingerprint !== 'string' || (revision !== null && !isUuid(revision))) {
      return { ok: false, code: 'validation', message: 'That request could not be read.' };
    }

    const built = await buildCard(user);
    if (!built.ok) return built;
    if (built.data.fingerprint !== fingerprint) return CHANGED;

    const card = { ...built.data.card, name: name.name };
    const cards = createAdminClient()!.from('taste_cards');
    const saved = await (revision === null
      ? cards.upsert({ user_id: user.userId, card }, { onConflict: 'user_id', ignoreDuplicates: true })
      : cards
          .update({ card, revision: randomUUID(), updated_at: new Date().toISOString() })
          .eq('user_id', user.userId)
          .eq('revision', revision)
    )
      .select('id, revision')
      .maybeSingle();
    if (saved.error) throw new Error(saved.error.message);
    if (!saved.data) return CHANGED;
    return { ok: true, data: { url: tastePath(saved.data), revision: saved.data.revision } };
  });
}

/** Stops sharing. The link stops working at once, and a later one is different. */
export async function removeTasteCard(input: { userId: string }): Promise<ActionResult<null>> {
  return asOwner(input?.userId, 'removeTasteCard', async ({ userId }) => {
    const { error } = await createAdminClient()!
      .from('taste_cards')
      .update({ card: null, id: randomUUID(), revision: randomUUID(), updated_at: new Date().toISOString() })
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return { ok: true, data: null };
  });
}
