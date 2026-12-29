import { AuthApiError } from '@supabase/supabase-js';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit } from '@/lib/rate-limit';
import { admin, createTestUser, deleteTestUsers } from './helpers';

type User = Awaited<ReturnType<typeof createTestUser>>;

// Stands in for the request: the cookies and address that Next.js would give.
const request = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }));
vi.mock('@/lib/request-ip', () => ({ getClientIp: async () => '127.0.0.1' }));

vi.mock('next/server', () => ({ after: () => {} }));

const library = await import('@/app/api/library/route');
const picks = await import('@/app/api/picks/route');
const deck = await import('@/app/api/deck/route');
const trailer = await import('@/app/api/movies/[id]/trailer/route');
const providers = await import('@/app/api/movies/[id]/providers/route');

const ORIGIN = 'http://localhost:3000';
const today = () => new Date().toISOString().slice(0, 10);

const get = (path: string) => new Request(ORIGIN + path);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(ORIGIN + path, {
    method: 'POST',
    headers: { origin: ORIGIN, host: 'localhost:3000', 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

let user: User;
beforeEach(async () => {
  user = await createTestUser();
  request.client = user.client;
});
afterAll(deleteTestUsers);

const signedOut = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };

describe('GET /api/library', () => {
  it('answers with the list, for this person only', async () => {
    const response = await library.GET(get('/api/library?list=want'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ items: [], next: null, counts: { want: 0, seen: 0, loved: 0 } });
  });

  it('refuses a list that does not exist, and visitors', async () => {
    expect((await library.GET(get('/api/library?list=x'))).status).toBe(400);
    request.client = signedOut;
    expect((await library.GET(get('/api/library?list=want'))).status).toBe(401);
  });
});

describe('/api/picks', () => {
  it('reads without making anything', async () => {
    const response = await picks.GET(get(`/api/picks?date=${today()}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'needs_swipes', remaining: 5 });
  });

  it('makes them when asked to', async () => {
    const response = await picks.POST(post('/api/picks', { date: today() }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ status: 'needs_swipes', remaining: 5 });
  });

  it('refuses other sites, forms, other days and visitors', async () => {
    const body = { date: today() };
    const status = async (sent: Request) => (await picks.POST(sent)).status;
    expect(await status(post('/api/picks', body, { origin: 'https://evil.test' }))).toBe(400);
    expect(await status(post('/api/picks', body, { 'content-type': 'text/plain' }))).toBe(400);
    expect(await status(post('/api/picks', { date: '2020-01-01' }))).toBe(400);
    expect(await status(post('/api/picks', 'null'))).toBe(400);
    expect(await status(post('/api/picks', '{'))).toBe(400);
    expect((await picks.GET(get('/api/picks?date=2020-01-01'))).status).toBe(400);
    request.client = signedOut;
    expect(await status(post('/api/picks', body))).toBe(401);
    expect((await picks.GET(get(`/api/picks?date=${today()}`))).status).toBe(401);
  });

  it('stops after six tries in a minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await picks.POST(post('/api/picks', { date: today() }))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

describe('GET /api/deck', () => {
  it('answers with cards', async () => {
    const response = await deck.GET();
    expect(response.status).toBe(200);
    const { movies } = await response.json();
    expect(movies).toHaveLength(20);
    expect(movies[0]).toMatchObject({ title: 'Seed Movie 001', year: 1971 });
  });

  it('refuses visitors', async () => {
    request.client = signedOut;
    expect((await deck.GET()).status).toBe(401);
  });
});

describe('GET /api/movies/:id/…', () => {
  const movie = 900001;
  const at = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });
  const offer = { provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg' };

  it('answers from what is stored', async () => {
    const stored = await admin
      .from('movies_cache')
      .update({
        trailer_key: 'abc123',
        watch_providers: { CA: { link: 'https://www.themoviedb.org/movie/1/watch', flatrate: [offer] } },
        watch_providers_fetched_at: new Date().toISOString(),
      })
      .eq('tmdb_movie_id', movie);
    expect(stored.error).toBeNull();
    try {
      const found = await trailer.GET(get(`/api/movies/${movie}/trailer`), at(movie));
      expect(await found.json()).toEqual({ trailerKey: 'abc123' });

      const sent = new Request(ORIGIN, { headers: { 'accept-language': 'en-CA' } });
      const offers = await providers.GET(sent, at(movie));
      expect(await offers.json()).toEqual({
        providers: {
          country: 'CA',
          link: 'https://www.themoviedb.org/movie/1/watch?utm_source=filmmoo&utm_medium=app',
          stream: [offer],
          rent: [],
          buy: [],
        },
      });
    } finally {
      await admin
        .from('movies_cache')
        .update({ trailer_key: null, watch_providers: null, watch_providers_fetched_at: null })
        .eq('tmdb_movie_id', movie);
    }
  });

  it('refuses ids that are not one, and visitors', async () => {
    for (const id of ['0', '-1', 'x', '1.5', '99999999999']) {
      expect((await trailer.GET(get('/'), at(id))).status).toBe(400);
      expect((await providers.GET(get('/'), at(id))).status).toBe(400);
    }
    request.client = signedOut;
    expect((await trailer.GET(get('/'), at(movie))).status).toBe(401);
    expect((await providers.GET(get('/'), at(movie))).status).toBe(401);
  });
});

it('does not call someone signed out when the sign-in service fails', async () => {
  for (const status of [0, 429, 503]) {
    const error = new AuthApiError('Service unavailable', status, undefined);
    request.client = { auth: { getUser: async () => ({ data: { user: null }, error }) } };
    expect((await deck.GET()).status).toBe(500);
  }
  const error = new AuthApiError('Session not found', 403, 'session_not_found');
  request.client = { auth: { getUser: async () => ({ data: { user: null }, error }) } };
  expect((await deck.GET()).status).toBe(401);
});

it('opens the Swipe page within the same limit as its route', async () => {
  const { default: SwipePage } = await import('@/app/(app)/swipe/page');
  const open = async () => (await SwipePage().props.children.props.initial).movies;
  expect(await open()).toHaveLength(20);
  for (let i = 0; i < 30; i++) await checkRateLimit('127.0.0.1', 'getQueuedMovies', user.id);
  expect(await open()).toBeNull();
});
