// Draws media/cover.png (3:2) from the real app: the opening trip, blocked, next to the main claim. See shots.mjs for PLAYWRIGHT_DIR.
import { createRequire } from 'node:module'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const req = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'x.js') : import.meta.url), { chromium } = req('playwright');
const b = await chromium.launch({ channel: 'chrome' }), c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, offline: true }), p = await c.newPage();
await p.goto(pathToFileURL(path.resolve('dist/index.html')).href + '#who=cane'); await p.waitForTimeout(250);
const shot = async clip => 'data:image/png;base64,' + (await p.screenshot({ clip })).toString('base64');
const map = await shot({ x: 700, y: 105, width: 300, height: 370 }), side = await shot({ x: 1076, y: 344, width: 356, height: 232 });
const logo = await p.locator('.brand svg').evaluate(e => e.outerHTML);
await p.setViewportSize({ width: 1500, height: 1000 });
await p.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:1500px;height:1000px;background:#12263A;color:#fff;font-family:Bahnschrift,'Segoe UI',sans-serif;position:relative;overflow:hidden}
.t{position:absolute;left:80px;top:96px;width:640px}.b{display:flex;gap:24px;align-items:center;font-size:62px}.b svg{width:84px}h1{font-size:66px;line-height:1.08;font-weight:600;margin-top:56px}
.m{position:absolute;right:0;top:0;height:1000px;width:700px;object-fit:cover;object-position:62% 30%}.s{position:absolute;left:80px;bottom:72px;width:640px;border-radius:14px;border:12px solid #fff;background:#fff}</style>
<img class="m" src="${map}"><div class="t"><div class="b">${logo}CrossCue</div><h1>Barriers close trips in sets. Fixes must come in sets.</h1></div><img class="s" src="${side}">`);
await p.waitForTimeout(200); await p.screenshot({ path: 'media/cover.png', scale: 'css' }); await b.close(); console.log('media/cover.png');
