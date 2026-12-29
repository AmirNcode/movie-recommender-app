import { ratingArgs } from '../../lib/ratings';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLibrary } from '@/lib/shelf';
import type { CardAction } from '@/types/cards';
import type { LibraryList, LibraryPage } from '@/types/shelf';
import { admin, createTestUser, deleteTestUsers } from './helpers';

type User = Awaited<ReturnType<typeof createTestUser>>;

afterAll(deleteTestUsers);

async function act(user: User, movie: number, ...actions: CardAction[]) {
  for (const action of actions) {
    const { error } = await user.client.rpc('record_card_action', {
      p_op_id: randomUUID(),
      p_tmdb_movie_id: movie,
      ...ratingArgs(action),
    });
    expect(error).toBeNull();
  }
}

async function load(user: User, list: LibraryList, search = '', before: LibraryPage['next'] = null) {
  const result = await loadLibrary(user.client, list, search, before);
  if (!result.ok) throw new Error(result.message);
  return result.data;
}
const ids = (page: LibraryPage) => page.items.map((item) => item.tmdbId);

describe('the three lists', () => {
  let user: User;
  beforeAll(async () => {
    user = await createTestUser();
    await act(user, 900001, 'disliked', 'watched', 'loved');
    await act(user, 900002, 'want_to_watch');
    await act(user, 900003, 'loved', 'want_to_watch');
    await act(user, 900004, 'not_interested');
    await act(user, 900005, 'watched');
    const old = await admin.from('watchlists').insert({
      user_id: user.id,
      tmdb_movie_id: 800001,
      movie_title: 'Saved long ago',
      movie_director: 'Unknown Director',
      movie_genre: 'Unknown Genre',
      movie_year: 0,
      created_at: '2026-01-02T03:04:05Z',
    });
    expect(old.error).toBeNull();
    const passed = await admin
      .from('swipe_states')
      .insert({ user_id: user.id, tmdb_movie_id: 900006, latest_action: 'unwatched' });
    expect(passed.error).toBeNull();
  });

  it('lists a re-rated movie once, with its last rating', async () => {
    const seen = await load(user, 'seen');
    expect(ids(seen)).toEqual([900005, 900003, 900001]);
    expect(seen.items[2]).toMatchObject({ title: 'Seed Movie 001', year: 1971, rating: 'loved' });
  });

  it('reads the watchlist itself, so movies saved before this change count', async () => {
    const want = await load(user, 'want');
    expect(ids(want)).toEqual([900003, 900002, 800001]);
    expect(want.items[2]).toMatchObject({
      title: 'Saved long ago',
      year: null,
      director: null,
      genre: null,
      rating: null,
    });
  });

  it('shows a loved movie that is back on the list in both, with its rating', async () => {
    expect(ids(await load(user, 'loved'))).toEqual([900003, 900001]);
    expect((await load(user, 'want')).items[0]).toMatchObject({ tmdbId: 900003, rating: 'loved' });
  });

  it('leaves dismissed movies out, and counts each list', async () => {
    const pages = await Promise.all((['want', 'seen', 'loved'] as const).map((list) => load(user, list)));
    expect(pages.flatMap(ids)).not.toContain(900004);
    expect(pages.flatMap(ids)).not.toContain(900006);
    expect(pages[0].counts).toEqual({ want: 3, seen: 3, loved: 2 });
  });

  it('searches titles in any case, and the counts stay the same', async () => {
    const found = await load(user, 'want', ' SEED movie 002 ');
    expect(ids(found)).toEqual([900002]);
    expect(found.counts).toEqual({ want: 3, seen: 3, loved: 2 });
  });

  it("shows nothing of someone else's", async () => {
    const other = await createTestUser();
    const page = await load(other, 'seen');
    expect(page).toEqual({ items: [], next: null, counts: { want: 0, seen: 0, loved: 0 } });
    expect(ids(await load(other, 'want'))).toEqual([]);
  });
});

it('pages through 130 movies saved at the same moment without repeats', async () => {
  const user = await createTestUser();
  const { error } = await admin.from('watchlists').insert(
    Array.from({ length: 130 }, (_, i) => ({
      user_id: user.id,
      tmdb_movie_id: 700001 + i,
      movie_title: `Movie ${i}`,
      created_at: '2026-01-02T03:04:05.678901Z',
    }))
  );
  expect(error).toBeNull();

  const first = await load(user, 'want');
  const second = await load(user, 'want', '', first.next);
  const third = await load(user, 'want', '', second.next);
  expect([first, second, third].map((page) => page.items.length)).toEqual([60, 60, 10]);
  expect(third.next).toBeNull();
  expect(new Set([first, second, third].flatMap(ids)).size).toBe(130);
});

it('treats % and _ in a search as ordinary characters', async () => {
  const user = await createTestUser();
  const { error } = await admin.from('watchlists').insert([
    { user_id: user.id, tmdb_movie_id: 700001, movie_title: 'Give 100% Tonight' },
    { user_id: user.id, tmdb_movie_id: 700002, movie_title: '1000 Nights' },
    { user_id: user.id, tmdb_movie_id: 700003, movie_title: 'snake_case' },
  ]);
  expect(error).toBeNull();
  expect(ids(await load(user, 'want', '100%'))).toEqual([700001]);
  expect(ids(await load(user, 'want', '_'))).toEqual([700003]);
});

it('deals Movie Night cards that someone wants to watch, but not ones already rated or dismissed', async () => {
  const [host, guest] = await Promise.all([createTestUser(), createTestUser()]);
  const wanted = 700101;
  const wantedByGuest = 700102;
  const rated = 700103;
  const dismissed = 700104;
  const added = await admin.from('movies_cache').upsert(
    [wanted, wantedByGuest, rated, dismissed].map((id) => ({
      tmdb_movie_id: id,
      title: `Night ${id}`,
      poster_url: 'https://image.tmdb.org/t/p/w500/x.jpg',
      popularity: 99999,
    }))
  );
  expect(added.error).toBeNull();
  try {
    await act(host, wanted, 'want_to_watch');
    await act(guest, wantedByGuest, 'want_to_watch');
    await act(host, rated, 'watched');
    await act(guest, dismissed, 'not_interested');

    const night = await admin
      .from('movie_nights')
      .insert({ code: randomUUID().slice(0, 6).toUpperCase(), host_id: host.id, guest_id: guest.id, status: 'active' })
      .select('id')
      .single();
    expect(night.error).toBeNull();
    const filled = await admin.rpc('fill_movie_night_cards', {
      p_night_id: night.data!.id,
      p_host: host.id,
      p_guest: guest.id,
      p_count: 30,
    });
    expect(filled.error).toBeNull();

    const cards = await admin.from('movie_night_cards').select('tmdb_movie_id').eq('night_id', night.data!.id);
    const dealt = cards.data!.map((card) => card.tmdb_movie_id);
    expect(dealt).toEqual(expect.arrayContaining([wanted, wantedByGuest]));
    expect(dealt).not.toContain(rated);
    expect(dealt).not.toContain(dismissed);
  } finally {
    await admin.from('movies_cache').delete().in('tmdb_movie_id', [wanted, wantedByGuest, rated, dismissed]);
  }
});

it('requires both players’ allowed ratings and genres, rejecting unknown certificates', async () => {
  const [host, guest] = await Promise.all([createTestUser(), createTestUser()]);
  await admin.from('user_preferences').insert([
    { user_id: host.id, genres: [16], mpa_ratings: ['G', 'PG'] },
    { user_id: guest.id, genres: [], mpa_ratings: ['PG', 'PG-13'] },
  ]).throwOnError();
  const movies = ['G', 'PG', 'PG-13', null, 'PG'].map((rating, i) => ({
    tmdb_movie_id: 700201 + i,
    title: 'Filter fixture ' + i,
    mpa_rating: rating,
    genre: i === 4 ? 'Drama' : 'Family, Animation',
    poster_url: 'https://image.tmdb.org/t/p/w500/x.jpg',
    popularity: 99999,
  }));
  await admin.from('movies_cache').insert(movies).throwOnError();
  try {
    const { data: night } = await admin.from('movie_nights').insert({
      code: randomUUID().slice(0, 6).toUpperCase(), host_id: host.id, guest_id: guest.id, status: 'active',
    }).select('id').single().throwOnError();
    await admin.rpc('fill_movie_night_cards', {
      p_night_id: night.id, p_host: host.id, p_guest: guest.id, p_count: 30,
    }).throwOnError();
    const { data } = await admin.from('movie_night_cards').select('tmdb_movie_id')
      .eq('night_id', night.id).in('tmdb_movie_id', movies.map((m) => m.tmdb_movie_id)).throwOnError();
    expect(data).toEqual([{ tmdb_movie_id: 700202 }]);
  } finally {
    await admin.from('movies_cache').delete().in('tmdb_movie_id', movies.map((m) => m.tmdb_movie_id)).throwOnError();
  }
});
