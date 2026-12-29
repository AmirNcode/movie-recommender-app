import { test, expect } from '@playwright/test';
import { logIn } from './helpers';

test('login, onboarding, swipe', async ({ page }) => {
  await logIn(page);
  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Rate a few familiar movies' })).toBeVisible();

  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Want to watch' }).click();
    await page.waitForTimeout(360);
  }
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL('/swipe');
  // The deck shows a movie, and each action brings up the next one.
  const title = page.locator('article:not([inert]) h2');
  await expect(title).toBeVisible({ timeout: 15_000 });
  for (const label of ['Not for me', 'Want to watch']) {
    const before = await title.textContent();
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(title).not.toHaveText(before!);
    await page.waitForTimeout(350); // the deck ignores a second tap for a moment
  }
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');
});
