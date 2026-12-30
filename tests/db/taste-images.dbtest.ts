import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { admin, createTestUser, deleteTestUsers } from './helpers';

const request = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }));
vi.mock('@/lib/request-ip', () => ({ getClientIp: async () => '127.0.0.1' }));

const own = await import('@/app/api/taste/card/route');
const shared = await import('@/app/t/[id]/image/route');
const { previewTasteCard, removeTasteCard, saveTasteCard } = await import('@/actions/taste-card');

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  user = await createTestUser();
  request.client = user.client;
});
afterAll(deleteTestUsers);

const rate = (count: number) =>
  admin
    .from('swipe_states')
    .insert(
      Array.from({ length: count }, (_, i) => ({
        user_id: user.id,
        tmdb_movie_id: 900001 + i,
        latest_action: 'loved' as const,
      }))
    )
    .throwOnError();
const save = (userId: unknown = user.id) =>
  own.POST(new Request('http://localhost/', {
      method: 'POST',
      headers: { origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
    }));
const image = (id: string) => shared.GET(new Request('http://localhost/'), { params: Promise.resolve({ id }) });
async function dimensions(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const png = Buffer.from(await response.arrayBuffer());
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

it('gives people a picture of their own card, and makes nothing public', async () => {
  await rate(5);
  const response = await save();
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="filmmoo-taste-card.png"');
  expect(await dimensions(response)).toEqual([1080, 1512]);
  expect((await admin.from('taste_cards').select('id').eq('user_id', user.id).throwOnError()).data).toEqual([]);
});

it('refuses when someone else has signed in since the page was opened', async () => {
  await rate(5);
  expect((await save(randomUUID())).status).toBe(401);
  expect((await save(null)).status).toBe(401);
});

it('has no picture without a card, or for someone signed out', async () => {
  await rate(4);
  expect((await save()).status).toBe(400);
  request.client = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
  expect((await save()).status).toBe(401);
});

it('serves the picture for a link until sharing stops', async () => {
  await rate(5);
  const preview = await previewTasteCard({ userId: user.id });
  if (!preview.ok) throw new Error(preview.message);
  const { fingerprint } = preview.data;
  const saved = await saveTasteCard({ userId: user.id, name: 'Popcorn 🍿', fingerprint, revision: null });
  if (!saved.ok) throw new Error(saved.message);
  const id = saved.data.url.slice(3).split('?')[0];

  expect(await dimensions(await image(id))).toEqual([1200, 630]);
  await removeTasteCard({ userId: user.id });
  const gone = await image(id);
  expect(gone.status).toBe(404);
  expect(gone.headers.get('cache-control')).toBe('private, no-store');
  expect((await image(randomUUID())).status).toBe(404);
});

it('lets someone share again after the way cards are stored has changed', async () => {
  await rate(5);
  await admin.from('taste_cards').insert({ user_id: user.id, card: { v: 0 } }).throwOnError();
  const preview = await previewTasteCard({ userId: user.id });
  if (!preview.ok) throw new Error(preview.message);
  const { fingerprint, shared: link } = preview.data;
  expect(link).not.toBeNull();
  expect(await saveTasteCard({ userId: user.id, name: '', fingerprint, revision: link!.revision })).toMatchObject({ ok: true });
});
