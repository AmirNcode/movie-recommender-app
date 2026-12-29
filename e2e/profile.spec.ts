import { test, expect } from '@playwright/test';
import { logIn } from './helpers';
test('warn before losing unsaved swipes on logout', async ({ page }) => {
  await logIn(page);
  await page.route('**/api/actions', (r) => r.abort());
  await page.getByRole('button', { name: 'Want to watch' }).click();
  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Want to watch 0' })).toBeVisible();
  await page.getByRole('link', { name: 'Profile' }).click();
  const logout = page.getByRole('button', { name: 'Log out' });
  await expect(logout).toBeVisible();
  await expect(page.getByText(/upgrade|cinema dna/i)).toHaveCount(0);
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toMatch(/1 swipe isn't saved/);
    await dialog.dismiss();
  });
  await logout.click();
  await expect(logout).toBeEnabled();
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 500, json: { message: 'Unavailable' } }));
  page.once('dialog', (d) => d.accept());
  await logout.click();
  await expect(page.locator('main [role=alert]')).toContainText('Could not log out');
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('filmmoo.outbox.v1.'))),
  ).toHaveLength(1);
  await page.unroute('**/auth/v1/logout*');
  page.once('dialog', (d) => d.accept());
  await logout.click();
  await expect(page).toHaveURL('/login', { timeout: 10000 });
  await page.goto('/profile');
  await expect(page).toHaveURL(/login/);
});
