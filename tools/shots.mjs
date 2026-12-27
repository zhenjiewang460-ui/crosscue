// Screenshots of the built file in installed Chrome, opened from disk with the network off.
// Needs Playwright: set PLAYWRIGHT_DIR to a folder that contains node_modules/playwright, or install it locally.
import { createRequire } from 'node:module'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import fs from 'node:fs';
const req = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'x.js') : import.meta.url), { chromium } = req('playwright');
const url = pathToFileURL(path.resolve('dist/index.html')).href, only = process.argv[2], out = process.argv[3] || 'media/screenshots'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), jobs = {
  '1-trip-blocked': { hash: '#who=cane', act: async p => { } },
  '2-trip-opened': { hash: '#who=cane', act: async p => { for (let i = 0; i < await p.locator('[data-fix]').count(); i++) await p.locator('[data-fix]').nth(i).check(); await p.locator('[data-step]').filter({ hasText: 'Cross' }).first().click(); } },
  '3-one-step': { hash: '#who=onestep', act: async p => { for (let i = 0; i < 3; i++) await p.click('#next'); } },
  '4-city': { hash: '#v=city', act: async () => { } },
  '5-kings-cross-trip': { hash: '#map=kx&who=wheel', act: async () => { } },
  '6-kings-cross-city': { hash: '#v=city&map=kx', act: async p => { await p.locator('[data-b="1"]').click(); } },
  '7-evidence': { hash: '#v=evidence', act: async () => { }, full: true },
  '8-phone': { hash: '#who=wheel', size: { width: 390, height: 844 }, act: async () => { }, full: true },
};
await Promise.all(Object.entries(jobs).filter(([k]) => !only || only === 'all' || k.startsWith(only)).map(async ([k, j]) => {
  const c = await b.newContext({ viewport: j.size || { width: 1440, height: 900 }, offline: true }), p = await c.newPage(); p.on('pageerror', e => console.log(k, 'ERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log(k, m.text()));
  await p.goto(url + j.hash); await j.act(p); await p.waitForTimeout(250);
  if (k === '7-evidence') { const h = await p.evaluate(() => document.querySelector('.ev').scrollHeight); await p.setViewportSize({ width: 1440, height: h + 80 }); }
  await p.screenshot({ path: `${out}/${k}.png`, fullPage: !!j.full }); await c.close();
}));
await b.close(); console.log('done');
