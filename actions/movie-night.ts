'use server';

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/request-ip';
import { isBillingEnabled } from '@/lib/stripe';
import { isPro } from '@/lib/billing';
import { generateMovieNightCode, normalizeMovieNightCode } from '@/lib/movie-night';
import { genreNamesForIds, isValidGenreId } from '@/lib/tmdb-genres';
import { MPA_RATINGS } from '@/lib/mpa.mjs';
import { isMovieId } from '@/lib/movie-card';
import type { NightCommand, NightResult, NightView } from '@/types/movie-night';
import type { Json } from '@/types/supabase';

const COOKIE = 'filmmoo-night';
const errors = new Map([
  ['name_taken', 'That nickname is taken. Try another.'],
  ['invalid_code', 'No room found. Check your invite code.'],
  ['host_only', 'Only the host can do that.'],
  ['room_full', 'This room already has 10 people.'],
  ['already_started', 'Voting has already started. Ask the host for the next invite.'],
  ['need_players', 'Wait for at least one other player.'],
  ['no_movies', 'No movies match these filters. Try another selection.'],
  ['stale_vote', 'Your deck has changed. Refresh to continue.'],
]);

export async function night(command: NightCommand): Promise<NightResult> {
  const failure = { error: 'Could not reach Movie Night. Please try again.' };
  try {
    const kind = command.kind;
    if (!['create', 'join', 'configure', 'start', 'end', 'vote', 'read', 'save'].includes(kind)) return failure;
    const code = kind === 'create' ? generateMovieNightCode() : normalizeMovieNightCode(command.code);
    if (!code) return { error: 'Enter a valid six-character code.' };
    const input: Record<string, Json> = {};
    if (kind === 'join' || kind === 'create') {
      const name = typeof command.nickname === 'string' ? command.nickname.trim().replace(/\s+/g, ' ') : '';
      if (!name || name.length > 24) return { error: 'Choose a nickname up to 24 characters.' };
      input.nickname = name;
    }
    if (kind === 'create') {
      if (command.rule !== 'everyone' && command.rule !== 'majority') return failure;
      input.rule = command.rule;
    }
    if (kind === 'configure' || kind === 'create') {
      const { genres, ratings } = command;
      if (!Array.isArray(genres) || genres.length > 19 || !genres.every(isValidGenreId) ||
          !Array.isArray(ratings) || ratings.length > 5 || !ratings.every((r) => MPA_RATINGS.includes(r))) return failure;
      input.genres = genreNamesForIds(genres);
      input.ratings = ratings;
    }
    if (kind === 'vote') {
      if (!isMovieId(command.movie) || typeof command.yes !== 'boolean') return failure;
      input.movie = command.movie;
      input.yes = command.yes;
    }

    const client = await createClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user && authError && authError.name !== 'AuthSessionMissingError') return failure;
    if (!user && ['create','start','configure','end','save'].includes(kind)) return { error: 'Please sign in.' };
    const store = await cookies();
    const existing = store.get(COOKIE)?.value;
    const secret = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(secret).digest('hex');
    const limit = kind === 'read' ? 'getMovieNight' : kind === 'join' ? 'joinMovieNight'
      : kind === 'create' ? 'createMovieNight' : 'voteMovieNight';
    const identity = user?.id ?? (existing && kind !== 'join' ? hash : undefined);
    if (!(await checkRateLimit(await getClientIp(), limit, identity)).allowed)
      return { error: 'Too many requests. Try again in a minute.' };

    const db = createAdminClient();
    if (!db) return failure;
    if (kind === 'create' && user && isBillingEnabled() && !(await isPro(user.id))) {
      const { count } = await db.from('night_rooms').select('code', { count: 'exact', head: true })
        .eq('host_id', user.id).gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()).throwOnError();
      if (count) return { error: 'Your weekly Movie Night has already been used.' };
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data, error } = await db.rpc('night_step', {
        p_code: attempt ? generateMovieNightCode() : code,
        p_command: kind === 'save' ? 'read' : kind,
        ...(user ? { p_account: user.id } : { p_guest_hash: hash }),
        p_input: input,
      });
      if (error?.code === '23505' && kind === 'create') continue;
      if (error) return { error: errors.get(error.message) ?? failure.error };
      const view = data as unknown as NightView;
      if (kind === 'join' && !user && view.phase !== 'ended') {
        store.set(COOKIE, secret, {
          httpOnly: true, sameSite: 'lax', path: '/', maxAge: 30 * 86400,
          secure: process.env.NODE_ENV === 'production' && process.env.NEXT_DIST_DIR !== '.next-local',
        });
      }
      if (kind === 'save' && user && view.phase === 'matched') {
        await client.rpc('record_card_action', {
          p_op_id: randomUUID(), p_tmdb_movie_id: view.cards[0].tmdbId, p_action: 'want_to_watch',
        }).throwOnError();
      }
      return { view, signedIn: !!user };
    }
    return failure;
  } catch {
    return failure;
  }
}

/** Called after signup, including a delayed email confirmation on this browser. */
export async function claimNights() {
  const store = await cookies();
  const secret = store.get(COOKIE)?.value;
  if (!secret) return 0;
  const client = await createClient();
  const { data } = await client.rpc('claim_night_choices', { p_secret: secret }).throwOnError();
  if (data) store.delete(COOKIE);
  return data;
}
