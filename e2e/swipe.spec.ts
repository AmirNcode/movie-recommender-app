import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { logIn } from './helpers';

// Streaming a reload can briefly keep a hidden copy of the same card.
const activeCard = (page: Page) => page.locator('article:not([inert]):visible');
const top = (page: Page) => activeCard(page).locator('h2');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The deck ignores a second tap for a moment after each swipe. */
const settle = (page: Page) => page.waitForTimeout(350);

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
}

async function userId(): Promise<string> {
  const { data, error } = await admin().auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  return data.users.find((user) => user.email === process.env.E2E_TEST_EMAIL)!.id;
}

async function saved(id: string): Promise<{ movie_title: string; action: string }[]> {
  const { data, error } = await admin()
    .from('swipe_events')
    .select('movie_title, action')
    .eq('user_id', id)
    .order('created_at');
  if (error) throw error;
  return data;
}

async function drag(page: Page, dx: number, dy: number) {
  const box = (await activeCard(page).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.waitForTimeout(120); // hold still, so that it is not a flick
  await page.mouse.up();
}

let id: string;
test.beforeEach(async ({ page }) => {
  id = await userId();
  for (const table of ['swipe_events', 'swipe_states', 'watchlists', 'user_movie_queue']) {
    const { error } = await admin().from(table).delete().eq('user_id', id);
    if (error) throw error;
  }
  // One account runs all of these tests, faster than any person opens decks.
  await admin().from('rate_limits').delete().eq('key', `user:${id}:getQueuedMovies`).throwOnError();
  await logIn(page);
  await expect(top(page)).toBeVisible({ timeout: 15_000 });
});

test('every action works by button and by drag, and undo reverses each', async ({ page }) => {
  const first = (await top(page).textContent())!;
  const rate = async () => {
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('slider').press('End');
    await button(page, 'Save rating').click();
  };
  const ways: [string, () => Promise<void>][] = [
    ['not_interested', () => button(page, 'Not for me').click()],
    ['want_to_watch', () => button(page, 'Want to watch').click()],
    ['loved', () => button(page, 'Seen it').click().then(rate)],
    ['not_interested', () => drag(page, -140, 0)],
    ['want_to_watch', () => drag(page, 140, 0)],
    ['loved', () => drag(page, 0, -140).then(rate)],
  ];
  for (const [action, act] of ways) {
    await act();
    await expect(top(page)).not.toHaveText(first);
    await expect.poll(() => saved(id)).toEqual([{ movie_title: first, action }]);
    await settle(page);
    await button(page, 'Undo').click();
    await expect(top(page)).toHaveText(first);
    await expect.poll(() => saved(id)).toEqual([]);
    await settle(page);
  }
  await page.reload();
  await expect(top(page)).toHaveText(first);
});

test('a short drag, a drag down and Cancel all keep the card', async ({ page }) => {
  const first = (await top(page).textContent())!;
  await drag(page, 60, 0);
  await drag(page, 0, 200);
  await drag(page, 0, -140);
  await button(page, 'Cancel').click();
  await page.waitForTimeout(500);
  await expect(top(page)).toHaveText(first);
  expect(await saved(id)).toEqual([]);
  await expect(page).toHaveURL('/swipe'); // and a drag does not open the details
});

test('Undo right after a swipe puts the card back where it was', async ({ page }) => {
  const card = () => activeCard(page).evaluate((node) => Math.round(node.getBoundingClientRect().x));
  const before = await card();
  for (const wait of [0, 100]) {
    const title = await top(page).innerText();
    await button(page, 'Want to watch').click();
    if (wait) await page.waitForTimeout(wait);
    await button(page, 'Undo').click();
    await expect(top(page)).toHaveText(title);
    await page.waitForTimeout(600);
    expect(await card()).toBe(before);
    await settle(page);
  }
});

test('a movie whose choice is still waiting to be saved does not show again', async ({ page }) => {
  const title = await top(page).innerText();
  await page.route('**/api/actions', (route) => route.abort());
  await button(page, 'Not for me').click();
  await expect(top(page)).not.toHaveText(title);
  await page.goto('/group'); // a new page: the deck starts over
  await page.evaluate(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    new MutationObserver(() => document.querySelectorAll('article h2').forEach((h) => seen.push(h.textContent!))).observe(
      document.body,
      { childList: true, subtree: true }
    );
  });
  await page.getByRole('link', { name: 'Swipe', exact: true }).click();
  await expect(top(page)).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen).not.toContain(title);
});

test('a double tap decides on one movie', async ({ page }) => {
  await button(page, 'Want to watch').dblclick();
  await expect.poll(() => saved(id)).toHaveLength(1);
  await page.waitForTimeout(1000);
  expect(await saved(id)).toHaveLength(1);
});

test('a movie without details shows its title, and no placeholders', async ({ page }) => {
  const { data } = await admin().from('movies_cache').select('*').eq('tmdb_movie_id', 900001).single();
  const bare = { title: 'Bare Movie', poster_url: null, director: 'Unknown Director', year: 0 };
  await admin().from('movies_cache').update(bare).eq('tmdb_movie_id', 900001);
  try {
    await admin().from('user_movie_queue').delete().eq('user_id', id);
    await admin().rpc('enqueue_user_movies', { p_user_id: id, p_movies: [{ tmdb_movie_id: 900001, source_tier: 'popular' }] });
    await page.reload();
    await expect(top(page)).toHaveText('Bare Movie');
    const card = activeCard(page);
    await expect(card).not.toContainText('Unknown');
    await expect(card).not.toContainText('0');
  } finally {
    await admin().from('movies_cache').update(data!).eq('tmdb_movie_id', 900001);
  }
});

test('swiping goes on without a connection, and all is saved after', async ({ page, context }) => {
  await context.setOffline(true);
  for (let i = 0; i < 5; i++) {
    const before = await top(page).textContent();
    await button(page, 'Not for me').click();
    await expect(top(page)).not.toHaveText(before!);
    await settle(page);
  }
  expect(await saved(id)).toEqual([]);
  await context.setOffline(false);
  await expect.poll(() => saved(id), { timeout: 15_000 }).toHaveLength(5);
});

test('the arrow keys and U do the same', async ({ page }) => {
  const first = (await top(page).textContent())!;
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => saved(id)).toMatchObject([{ action: 'want_to_watch' }]);
  await page.keyboard.press('u');
  await expect(top(page)).toHaveText(first);
  await expect.poll(() => saved(id)).toEqual([]);
});

for (const [width, height] of [
  [360, 640],
  [320, 568],
]) {
  test(`everything fits at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const size = await page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return { scrollWidth, scrollHeight };
    });
    expect(size).toEqual({ scrollWidth: width, scrollHeight: height });
    await expect(button(page, 'Want to watch')).toBeInViewport({ ratio: 1 });
  });
}
