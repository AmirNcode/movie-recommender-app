import { test, expect } from '@playwright/test';
import { logIn } from './helpers';
// A reproducible local comparison, not a hosted cold start or a Gemini call.
test('mobile 4G timing sample', async ({ page, context }) => {
  test.setTimeout(90000);
  await logIn(page, '/library', 'PERF');
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await session.send('Network.enable');
  await session.send('Network.setCacheDisabled', { cacheDisabled: true });
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 1600000 / 8,
    uploadThroughput: 750000 / 8,
    connectionType: 'cellular4g',
  });
  // Capture the frame inside the page, independent of runner polling delays.
  await page.addInitScript(() => {
    function frame() {
      const heading = document.querySelector('article:not([inert]) h2');
      if (heading?.getBoundingClientRect().height) performance.mark('visible-card');
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  async function visible(path: string, selector: string) {
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.locator(selector)).toBeVisible({ timeout: 20000 });
    await page.waitForFunction(() => performance.getEntriesByName('visible-card').length > 0);
    return Math.round(await page.evaluate(() => performance.getEntriesByName('visible-card')[0].startTime));
  }
  const first = await visible('/swipe', 'article:not([inert]) h2');
  const next = [];
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(425);
    next.push(
      await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const top = () => document.querySelector('article:not([inert]) h2')?.textContent;
            const before = top();
            const button = Array.from(document.querySelectorAll('button')).find(
              (b) => b.textContent === 'Want to watch',
            )!;
            const start = performance.now();
            button.click();
            function frame() {
              if (top() && top() !== before) resolve(Math.round(performance.now() - start));
              else requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
          }),
      ),
    );
  }
  await page.waitForLoadState('networkidle');
  const make = await visible('/for-you', 'article h2');
  const ready = await visible('/for-you', 'article h2');
  console.log('4G timings ms', JSON.stringify({ first, next, make, ready }));
});
