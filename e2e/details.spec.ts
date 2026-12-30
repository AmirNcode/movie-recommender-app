import { createClient } from '@supabase/supabase-js';
import { test, expect, type Page } from '@playwright/test';
import { logIn } from './helpers';
test('back preserves the deck and trailer cannot delay a save', async ({ page }) => {
  await page.route('**/providers', (r) => r.abort());
  await logIn(page, '/swipe', 'DETAILS');
  const top = page.locator('article:not([inert]) h2');
  await expect(top).toBeVisible();
  const title = await top.innerText();
  await page.getByRole('button', { name: 'Details of ' + title }).click();
  await expect(page).toHaveURL(/movie\/\d+/);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.goBack();
  await expect(top).toHaveText(title);
  await page.route('**/trailer', async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await r.abort();
  });
  const pending = page.waitForRequest('**/trailer');
  await page.getByRole('button', { name: 'Details of ' + title }).click();
  await pending;
  const save = page.waitForResponse((r) => r.url().endsWith('/api/actions') && r.ok(), { timeout: 3000 });
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await save;
  await expect(page).toHaveURL('/swipe');
  for (const id of ['nope', '2147483647']) {
    await page.goto('/movie/' + id);
    await expect(page.getByText(/could not be found|movie not found/i)).toBeVisible();
  }
});

test('a choice on the movie page goes back to where the movie was opened', async ({ page }) => {
  await logIn(page, '/swipe', 'DETAILS');
  const top = page.locator('article:not([inert]) h2');

  // From Swipe: on to the next movie, and Undo brings this one back.
  for (const name of ['Not for me', 'Want to watch']) {
    await expect(top).toBeVisible();
    const title = await top.innerText();
    await page.getByRole('button', { name: 'Details of ' + title }).click();
    await expect(page).toHaveURL(/movie\/\d+\?from=swipe/);
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL('/swipe');
    await expect(top).not.toHaveText(title);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(top).toHaveText(title);
  }

  // Closing the rating sheet stays. A double tap saves one choice.
  const rated = await top.innerText();
  await page.getByRole('button', { name: 'Details of ' + rated }).click();
  await page.getByRole('button', { name: 'Seen it' }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/movie\/\d+/);
  const saved: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/actions')) saved.push(...r.postDataJSON().ops.map((op: { id: string }) => op.id));
  });
  await page.getByRole('button', { name: 'Not for me' }).dblclick();
  await expect(page).toHaveURL('/swipe');
  await page.waitForLoadState('networkidle');
  expect(new Set(saved).size).toBe(1);
});

test('a movie from the address bar goes to Swipe after a choice, whatever the address says', async ({ page }) => {
  await logIn(page, '/swipe', 'DETAILS');
  await page.goto('/movie/900050?from=https://evil.example');
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.getByRole('button', { name: 'Not for me' }).click();
  await expect(page).toHaveURL('/swipe');
  await expect(page.locator('article:not([inert]) h2')).not.toHaveText(title);
});

const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
const top = (page: Page) => page.locator('article:not([inert]) h2');
async function idOf(title: string): Promise<number> {
  const { data } = await admin().from('movies_cache').select('tmdb_movie_id').eq('title', title).single().throwOnError();
  return data!.tmdb_movie_id;
}
async function openDetails(page: Page, title: string) {
  await page.getByRole('button', { name: 'Details of ' + title }).click();
  await expect(page).toHaveURL(/movie\/\d+\?from=swipe/);
}

test('a choice already made in another tab still moves on to the next movie', async ({ page, baseURL }) => {
  await logIn(page, '/swipe', 'DETAILS');
  await expect(top(page)).toBeVisible();
  const title = await top(page).innerText();
  const op = { id: crypto.randomUUID(), kind: 'act', tmdbId: await idOf(title), action: 'not_interested' };
  const other = await page.request.post('/api/actions', {
    headers: { origin: baseURL! },
    data: { userId: process.env.DETAILS_ID!, ops: [op] },
  });
  expect(other.ok()).toBe(true);
  await openDetails(page, title);
  await page.getByRole('button', { name: 'Not for me' }).click();
  await expect(page).toHaveURL('/swipe');
  await expect(top(page)).not.toHaveText(title);
});

test('a choice made again after an undo the server has not seen yet is saved', async ({ page }) => {
  await logIn(page, '/swipe', 'DETAILS');
  await expect(top(page)).toBeVisible();
  const title = await top(page).innerText();
  const want = page.getByRole('button', { name: 'Want to watch', exact: true });
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/actions') && r.ok());
  await want.click();
  await sent;
  await page.waitForTimeout(350); // the card has left
  await page.route('**/api/actions', (route) => route.abort());
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(top(page)).toHaveText(title);
  await openDetails(page, title);
  await want.click();
  await expect(page).toHaveURL('/swipe');
  await page.unroute('**/api/actions');
  const waiting = () =>
    page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('filmmoo.outbox.v1.')).length);
  await expect.poll(waiting, { timeout: 15_000 }).toBe(0);
  const { data } = await admin()
    .from('swipe_states')
    .select('latest_action')
    .match({ user_id: process.env.DETAILS_ID!, tmdb_movie_id: await idOf(title) })
    .throwOnError();
  expect(data).toEqual([{ latest_action: 'want_to_watch' }]);
});

test('ratings from Swipe and Library are saved, and lead back to where they came from', async ({ page }) => {
  await logIn(page, '/swipe', 'DETAILS');
  await expect(top(page)).toBeVisible();
  const title = await top(page).innerText();
  const tmdb_movie_id = await idOf(title);
  const stored = async () =>
    (
      await admin()
        .from('swipe_states')
        .select('latest_action, score')
        .match({ user_id: process.env.DETAILS_ID!, tmdb_movie_id })
        .throwOnError()
    ).data;
  const rate = async (key: string) => {
    await page.getByRole('button', { name: 'Seen it' }).click();
    await page.getByRole('slider').press(key);
    await page.getByRole('button', { name: 'Save rating' }).click();
  };

  await openDetails(page, title);
  await rate('End');
  await expect(page).toHaveURL('/swipe');
  await expect(top(page)).not.toHaveText(title);
  await expect.poll(stored).toEqual([{ latest_action: 'loved', score: 5 }]);

  await page.goto('/library?list=seen');
  await page.getByRole('button', { name: title + ', Loved · 5/5' }).click();
  await page.getByRole('link', { name: /details/i }).click();
  await expect(page).toHaveURL(/from=library&list=seen/);
  await rate('Home');
  await expect(page).toHaveURL('/library?list=seen');
  await expect(page.getByRole('button', { name: title + ', Disliked · 1/5' })).toBeVisible();
  await expect.poll(stored).toEqual([{ latest_action: 'disliked', score: 1 }]);

  // Choices made while nothing can be saved: the last one counts, also when it is the one from before.
  await page.route('**/api/actions', (route) => route.abort());
  const address = `/movie/${tmdb_movie_id}?from=library&list=seen`;
  await page.goto(address);
  await page.getByRole('button', { name: 'Want to watch', exact: true }).click();
  await expect(page).toHaveURL('/library?list=seen');
  await page.goto(address);
  await rate('Home');
  await expect(page).toHaveURL('/library?list=seen');
  await page.unroute('**/api/actions');
  const events = async () =>
    (
      await admin()
        .from('swipe_events')
        .select('action')
        .match({ user_id: process.env.DETAILS_ID!, tmdb_movie_id })
        .order('created_at')
        .throwOnError()
    ).data!.map(({ action }) => action);
  await expect.poll(events, { timeout: 15_000 }).toEqual(['loved', 'disliked', 'want_to_watch', 'disliked']);
  expect(await stored()).toEqual([{ latest_action: 'disliked', score: 1 }]);
});
