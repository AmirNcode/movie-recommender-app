import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
for (const count of [6, 2])
  test('sign up after ' + count + ' choices', async ({ page }) => {
    const email = 'trial-' + crypto.randomUUID() + '@example.com';
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
    try {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      for (let i = 0; i < count; i++) {
        await page.getByRole('button', { name: 'Want to watch' }).click();
        await page.waitForTimeout(360);
        if (i === 4) await page.getByRole('button', { name: 'Keep swiping' }).click();
      }
      await page.getByRole('link', { name: 'Sign up', exact: true }).click();
      await page.locator('[name=email]').fill(email);
      await page.locator('[name=password]').fill(crypto.randomUUID() + 'Aa1!');
      await page.getByRole('button', { name: 'Sign Up', exact: true }).click();
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('filmmoo.trial.v1')).catch(() => false), {
          timeout: 12000,
        })
        .toBeNull();
      await expect(page).toHaveURL(count >= 5 ? '/swipe' : '/onboarding');
      if (count < 5) await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
      await page.getByRole('link', { name: 'Library' }).click();
      await expect(page.getByText('Want to watch ' + count)).toBeVisible();
    } finally {
      const user = (await db.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email);
      if (user) await db.auth.admin.deleteUser(user.id);
    }
  });
