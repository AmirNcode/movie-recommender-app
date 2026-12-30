import { test, expect } from '@playwright/test';
import { logIn } from './helpers';
test.use({ contextOptions: { reducedMotion: 'reduce' } });
test('keyboard deck, reduced motion and responsive controls', async ({ page }) => {
  test.setTimeout(90000);
  await logIn(page, '/swipe', 'LAYOUT');
  const top = page.locator('article:not([inert]) h2');
  await expect(top).toBeVisible();
  const first = await top.innerText();
  for (const key of ['ArrowLeft', 'u', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']) {
    await page.keyboard.press(key);
    if (key === 'ArrowUp') {
      await page.getByRole('slider').press('End');
      await page.getByRole('button', { name: 'Save rating' }).click();
    }
    await page.waitForTimeout(375);
    if (key === 'u') await expect(top).toHaveText(first);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
  }
  for (const path of ['swipe', 'for-you', 'library', 'library/taste', 'profile', 'group', 'movie/900001', 'onboarding']) {
    await page.goto('/' + path);
    await page.waitForLoadState('networkidle');
    if (path === 'for-you') await expect(page.locator('article h2')).toBeVisible();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
      const bad = await page.evaluate(() =>
        Array.from(document.querySelectorAll('button,a,input'))
          .filter((el) => !el.closest('[inert]'))
          .flatMap((el) => {
            // A hidden radio button is tapped through its label.
            const target = el.matches('label input.sr-only') ? el.closest('label')! : el;
            const { width, height } = target.getBoundingClientRect();
            return width > 0 && (width < 44 || height < 44) ? [el.outerHTML.slice(0, 100)] : [];
          }),
      );
      expect.soft(bad, path + width).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), path + width).toBe(width);
      if (width === 390 || width === 1024)
        await page.screenshot({ path: test.info().outputPath(path.replace('/', '-') + width + '.png') });
    }
    await page.addStyleTag({ content: 'html{font-size:125%}' });
    await page.setViewportSize({ width: 390, height: 844 });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), path + ' enlarged').toBe(390);
  }
});
