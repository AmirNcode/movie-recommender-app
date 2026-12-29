import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestUser, deleteTestUsers } from './helpers';

type User = Awaited<ReturnType<typeof createTestUser>>;

// Stands in for the request: the cookies and address that Next.js would give.
const request = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }));
vi.mock('@/lib/request-ip', () => ({ getClientIp: async () => '127.0.0.1' }));

const library = await import('@/app/api/library/route');
const picks = await import('@/app/api/picks/route');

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
