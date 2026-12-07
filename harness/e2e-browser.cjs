// Drives the built app in headless Chrome with a fake camera fed from a
// synthetic capture. Usage:
//   ffmpeg -loop 1 -i dataset/synth/p05-color__shadow.jpg -vf "scale=1440:1920,format=yuv420p" -t 6 -r 15 /tmp/e2e/page.y4m
//   npx vite build && npx vite preview --port 4173 &
//   node harness/e2e-browser.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/e2e/page.y4m'],
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  const page = await ctx.newPage();
  page.on('console', (m) => console.log('console:', m.text()));
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto('http://localhost:4173/doceye/');
  await page.waitForFunction(() => !document.querySelector('.shutter')?.disabled, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/e2e/camera.png' });
  await page.click('.shutter');
  await page.waitForSelector('.handles', { timeout: 30000 });
  await page.waitForTimeout(500);
  console.log('adjust:', await page.locator('.result .meta').textContent());
  await page.screenshot({ path: '/tmp/e2e/adjust.png' });
  await page.click('.primary');
  await page.waitForSelector('.result canvas:not(.adjust canvas)', { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('.result .meta')?.textContent?.includes('DPI'), null, { timeout: 60000 });
  console.log('result:', await page.locator('.result .meta').textContent());
  await page.screenshot({ path: '/tmp/e2e/result.png' });
  await browser.close();
})();
