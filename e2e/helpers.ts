import { expect, type Page } from '@playwright/test';

/** Signs in as the throwaway user from global-setup, and ends on `next`. */
export async function logIn(page: Page, next = '/swipe', account = 'E2E_TEST') {
  const email = process.env[account + '_EMAIL'];
  const password = process.env[account + '_PASSWORD'];
  if (!email || !password) throw new Error('E2E_TEST_EMAIL/E2E_TEST_PASSWORD not set: global-setup did not run.');

  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.waitForLoadState('networkidle');
  await page.getByPlaceholder('you@example.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(next, { timeout: 15_000 });
}
