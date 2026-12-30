import { test, expect } from '@playwright/test';

test('a host invites a nickname-only guest and both see the unanimous match', async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await page.locator('input[name=email]').fill(process.env.MN_A_EMAIL!);
    await page.locator('input[name=password]').fill(process.env.MN_A_PASSWORD!);
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page).toHaveURL(/\/swipe$/);
    await page.goto('/group');
    await page.getByLabel('Your nickname').fill('Host');
    await page.getByRole('button', { name: 'Create room' }).click();
    const code = await page.getByTestId('night-code').innerText();
    expect(page.url()).toContain('/join/' + code);
    const start = page.getByRole('button', { name: 'Start Movie Night' });
    await expect(start).toBeDisabled();
    await guest.goto(page.url());
    await guest.getByLabel('Your nickname').fill('Guest');
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(guest.getByText('Movie Night lobby')).toBeVisible();
    await guest.reload();
    await expect(guest.getByText('Guest (you)')).toBeVisible();
    await expect(guest.getByText('End night')).toHaveCount(0);
    await start.click();
    await guest.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    for (const player of [page, guest])
      await expect(player.getByRole('heading', { name: 'It’s a match!' })).toBeVisible({ timeout: 8000 });
    await expect(guest.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');

    // The host's name is remembered, and can still be changed.
    await page.goto('/group');
    const nickname = page.getByLabel('Your nickname');
    await expect(nickname).toHaveValue('Host');
    await nickname.fill('Popcorn');
    await page.getByRole('button', { name: 'Create room' }).click();
    await expect(page.getByTestId('night-code')).toBeVisible();
    await page.goto('/group');
    await expect(page.getByLabel('Your nickname')).toHaveValue('Popcorn');
  } finally {
    await guest.close();
  }
});
