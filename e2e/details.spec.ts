import { test, expect } from '@playwright/test';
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
  for (const id of ['nope', '2147483647']) {
    await page.goto('/movie/' + id);
    await expect(page.getByText(/could not be found|movie not found/i)).toBeVisible();
  }
});
