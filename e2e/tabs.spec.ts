import { expect, test } from '@playwright/test';
import { logIn } from './helpers';

test('each tab opens its address, and Back returns', async ({ page }) => {
  await logIn(page);
  const tabs = page.getByRole('navigation', { name: 'Main' });

  let previous = '/swipe';
  for (const [name, path] of [
    ['For you', '/for-you'],
    ['Group', '/group'],
    ['Library', '/library'],
  ]) {
    await tabs.getByRole('link', { name }).click();
    await expect(page).toHaveURL(path);
    await expect(tabs.locator('[aria-current="page"]')).toHaveText(name);
    await page.goBack();
    await expect(page).toHaveURL(previous);
    await page.goForward();
    await expect(page).toHaveURL(path);
    previous = path;
  }
});

test('addresses send people to the right place', async ({ page }) => {
  await page.goto('/library?list=seen');
  await expect(page).toHaveURL('/login?next=%2Flibrary%3Flist%3Dseen');
  await logIn(page, '/library?list=seen');
  await page.goto('/');
  await expect(page).toHaveURL('/swipe');
  await page.goto('/night');
  await expect(page).toHaveURL('/group');
});
