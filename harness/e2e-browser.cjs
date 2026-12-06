// Drives the built app in headless Chrome with a fake camera fed from a
// synthetic capture. Usage:
//   ffmpeg -loop 1 -i dataset/synth/p05-color__shadow.jpg -vf "scale=1440:1920,format=yuv420p" -t 6 -r 15 /tmp/e2e/page.y4m
//   npx vite build && npx vite preview --port 4173 &
//   node harness/e2e-browser.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/e2e/page.y4m'],
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'] });
  const page = await ctx.newPage();
  page.on('console', (m) => console.log('console:', m.text()));
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto('http://localhost:4173/doceye/');
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(1000);
    const hint = await page.locator('.hint').textContent().catch(() => null);
    const dbg = await page.locator('.debug').textContent().catch(() => null);
    const res = await page.locator('.result .meta').textContent().catch(() => null);
    console.log(i, '|', hint, '|', dbg, '|', res);
    if (i === 6) await page.screenshot({ path: '/tmp/e2e/camera.png' });
    if (res) { await page.waitForTimeout(500); await page.screenshot({ path: '/tmp/e2e/result.png' }); break; }
  }
  await browser.close();
})();
