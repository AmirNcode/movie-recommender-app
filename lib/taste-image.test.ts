import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TasteCard } from './taste-card';
import { tasteImage } from './taste-image';

vi.mock('server-only', () => ({}));

const POSTER = 'https://image.tmdb.org/t/p/w500/a.jpg';
const card: TasteCard = {
  v: 1,
  name: 'Sam',
  trait: 'Hard-to-Please',
  character: 'Hopeless Romantic',
  finish: 'Gold reel',
  genres: [
    { name: 'Science Fiction', share: 1 },
    { name: 'Documentary', share: 0.8 },
  ],
  seen: 84,
  decade: 2010,
  director: 'Denis Villeneuve',
  loved: [
    { title: 'Alien', posterUrl: POSTER },
    { title: '七人の侍', posterUrl: null },
  ],
};
let saved = 0;
/** Width and height from the header of a PNG file. */
async function dimensions(response: Response) {
  const png = Buffer.from(await response.arrayBuffer());
  if (process.env.SAVE_PICTURES) writeFileSync(`${process.env.SAVE_PICTURES}/${++saved}.png`, png);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe('tasteImage', () => {
  const fetched: string[] = [];
  let answer: () => Promise<Response>;
  const realFetch = fetch;
  beforeEach(() => {
    fetched.length = 0;
    answer = async () => new Response(readFileSync('app/apple-icon.png'), { headers: { 'content-type': 'image/png' } });
    vi.stubGlobal('fetch', async (url: string) => {
      // The renderer loads its own parts this way. Nothing leaves the computer.
      if (String(url).startsWith('data:')) return realFetch(url);
      fetched.push(String(url));
      return answer();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is drawn in both shapes, and no cache may keep it', async () => {
    const wide = await tasteImage(card, 'wide');
    expect(wide.headers.get('content-type')).toBe('image/png');
    expect(wide.headers.get('cache-control')).toBe('private, no-store');
    expect(await dimensions(wide)).toEqual([1200, 630]);
    expect(await dimensions(await tasteImage(card, 'card'))).toEqual([1080, 1512]);
  });

  it('asks only for small posters, whatever is written on the card', async () => {
    for (const name of ['七人の侍', 'Popcorn 🍿', 'Zoë', null])
      await dimensions(await tasteImage({ ...card, name, director: '黒澤 明' }, 'wide'));
    expect(new Set(fetched)).toEqual(new Set(['https://image.tmdb.org/t/p/w185/a.jpg']));
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new Error('offline'))],
    ['is gone', async () => new Response('gone', { status: 404 })],
    ['is not a picture', async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
    ['is cut off', async () => new Response(Buffer.from('ffd8ffe000104a464946', 'hex'), { headers: { 'content-type': 'image/jpeg' } })],
    ['is a broken picture', async () => new Response('nope', { headers: { 'content-type': 'image/jpeg' } })],
  ])('is still drawn when a poster %s', async (_, reply) => {
    answer = reply;
    expect(await dimensions(await tasteImage(card, 'card'))).toEqual([1080, 1512]);
  });

  it('is drawn without genres, posters, decade and director', async () => {
    const bare = { ...card, name: null, genres: [], loved: [], decade: null, director: null };
    expect(await dimensions(await tasteImage(bare, 'card'))).toEqual([1080, 1512]);
  });
});
