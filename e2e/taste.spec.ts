import { createClient } from '@supabase/supabase-js';
import { test, expect, type Page } from '@playwright/test';
import { logIn } from './helpers';

const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);

async function rate(...numbers: number[]) {
  await admin()
    .from('swipe_states')
    .insert(
      numbers.map((n) => ({ user_id: process.env.TASTE_ID!, tmdb_movie_id: 900000 + n, latest_action: 'loved', score: 5 }))
    )
    .throwOnError();
}
async function fitsEveryWidth(page: Page) {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('the card opens at five ratings, can be shared, and is gone when sharing stops', async ({ page, browser, baseURL }) => {
  await rate(1, 2, 3, 4);
  await logIn(page, '/library/taste', 'TASTE');
  await expect(page.getByText('4 of 5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share card' })).toHaveCount(0);
  await fitsEveryWidth(page);

  await rate(5);
  await page.reload();
  await expect(page.getByText('Rate 20 more to earn Premiere.')).toBeVisible();
  await fitsEveryWidth(page);

  // A picture for yourself makes nothing public.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save image' }).click();
  expect((await download).suggestedFilename()).toBe('filmmoo-taste-card.png');
  const { data: links } = await admin().from('taste_cards').select('id').eq('user_id', process.env.TASTE_ID!).throwOnError();
  expect(links).toEqual([]);

  // Nothing is shared or drawn from ratings that are out of date.
  await page.route('**/api/actions', (route) => route.abort());
  await page.goto('/swipe');
  await page.getByRole('button', { name: 'Want to watch', exact: true }).click();
  await page.goto('/library/taste');
  await page.getByRole('button', { name: 'Save image' }).click();
  await expect(page.getByText('Some swipes are not saved yet. Try again.')).toBeVisible();
  await page.getByRole('button', { name: 'Share card' }).click();
  await expect(page.getByRole('dialog').getByText('Some swipes are not saved yet. Try again.')).toBeVisible();
  await page.unroute('**/api/actions');
  await page.getByRole('button', { name: 'Try again' }).click();

  await page.getByLabel('Card name (optional)').fill('Sam');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Link to your card').inputValue();

  const context = await browser.newContext();
  try {
    const friend = await context.newPage();
    await friend.goto(url);
    await expect(friend.getByRole('heading', { name: 'Sam shared a taste card. What’s yours?' })).toBeVisible();
    expect(await friend.content()).not.toContain(process.env.TASTE_EMAIL!);
    await fitsEveryWidth(friend);

    const revision = new URL(url).searchParams.get('v')!;
    const image = await friend.locator('meta[property="og:image"]').getAttribute('content');
    // Chat apps fetch this address, so it must be whole.
    expect(image).toBe(`${baseURL}${new URL(url).pathname}/image?v=${revision}`);
    expect(await friend.locator('meta[name="twitter:image"]').getAttribute('content')).toBe(image);
    const { pathname, search } = new URL(image!);
    const picture = await friend.request.get(image!);
    expect(picture.headers()['content-type']).toBe('image/png');
    expect((await friend.request.post('/api/taste/card', { data: { userId: process.env.TASTE_ID } })).status()).toBe(401);
    // The image optimizer would keep a copy for hours.
    const optimized = await friend.request.get(`/_next/image?url=${encodeURIComponent(pathname + search)}&w=640&q=75`);
    expect(optimized.status()).toBe(400);

    await page.reload();
    await page.getByRole('button', { name: 'Share card' }).click();
    await page.getByRole('button', { name: 'Stop sharing' }).click();
    await page.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(page.getByText('Your card is no longer shared.')).toBeVisible();
    expect((await friend.request.get(url)).status()).toBe(404);
    expect((await friend.request.get(pathname + search)).status()).toBe(404);

    // Sharing can also be stopped when there are no longer enough ratings for a card.
    await page.reload();
    await page.getByRole('button', { name: 'Share card' }).click();
    await page.getByRole('button', { name: 'Create link' }).click();
    const second = await page.getByLabel('Link to your card').inputValue();
    await admin().from('swipe_states').delete().match({ user_id: process.env.TASTE_ID!, tmdb_movie_id: 900005 }).throwOnError();
    await page.reload();
    await expect(page.getByText('4 of 5')).toBeVisible();
    expect((await friend.request.get(second)).status()).toBe(200);
    await page.getByRole('button', { name: 'Stop sharing' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Stop sharing' }).click();
    await expect(page.getByText('Your card is no longer shared.')).toBeVisible();
    expect((await friend.request.get(second)).status()).toBe(404);
  } finally {
    await context.close();
  }
});
