import { createClient } from '@supabase/supabase-js';
import { test, expect } from '@playwright/test';
import { logIn } from './helpers';

test('lists, ratings, removal and server search', async ({ page }) => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const id = process.env.LIB_ID!;
  await db
    .from('watchlists')
    .insert(
      Array.from({ length: 62 }, (_, i) => ({
        user_id: id,
        tmdb_movie_id: 800000 + i,
        movie_title: 'Classic ' + i,
        movie_director: 'Director',
        movie_year: 2001,
        movie_genre: 'Drama',
        created_at: new Date(1700000000000 + i * 1000).toISOString(),
      })),
    )
    .throwOnError();
  await logIn(page, '/library', 'LIB');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(page.getByText('Want to watch 62')).toBeVisible();
  const cards = page.locator('main li button');
  await expect(cards).toHaveCount(60);
  const y = await cards.evaluateAll((nodes) => nodes.slice(0, 4).map((n) => n.getBoundingClientRect().y));
  expect(y[2]).toBe(y[0]);
  expect(y[3]).toBeGreaterThan(y[0]);
  const search = page.getByRole('searchbox');
  await search.fill('Classic 0');
  await expect(cards).toHaveCount(1);
  await search.fill('absent');
  await button('Clear search').click();
  await button('Classic 61').click();
  await button('Remove').click();
  await expect(button('Classic 61')).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          await db
            .from('swipe_states')
            .select('latest_action')
            .eq('user_id', id)
            .eq('tmdb_movie_id', 800061)
            .maybeSingle()
        ).data?.latest_action,
    )
    .toBe('not_interested');
  await button('Classic 60').click();
  await page.getByRole('slider').press('End');
  await button('Save rating').click();
  await page.getByText('Seen 1').click();
  await expect(page).toHaveURL('/library?list=seen');
  await page.reload();
  await button('Classic 60, Loved · 5/5').click();
  await page.getByRole('slider').press('ArrowLeft');
  await page.getByRole('slider').press('ArrowLeft');
  await button('Save rating').click();
  await button('Classic 60, Liked · 4/5').click();
  await button('Remove').click();
  await expect(page.getByText('Seen 0')).toBeVisible();
  await expect(page).toHaveURL('/library?list=seen');
  await page.getByText('Want to watch 60').click();
  await expect(page).toHaveURL('/library?list=want');
  await expect(cards).toHaveCount(60);
  await button('Classic 0').scrollIntoViewIfNeeded();
  await button('Classic 0').click();
  const scroll = await page.evaluate(() => scrollY);
  await page.getByRole('link', { name: 'Movie details' }).click();
  await expect(page).toHaveURL('/movie/800000?from=library&list=want');
  await page.goBack();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Swipe' }).click();
  await expect(button('Undo')).toBeDisabled();
});
