// End-to-end checks of dist/index.html in installed Chrome, from file://, with the network off. See shots.mjs for PLAYWRIGHT_DIR.
import { createRequire } from 'node:module'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import fs from 'node:fs';
const req = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'x.js') : import.meta.url), { chromium } = req('playwright');
const url = pathToFileURL(path.resolve(process.argv[2] || 'dist/index.html')).href, b = await chromium.launch({ channel: 'chrome' }), log = []; let fail = 0;
const page = async (hash, size = { width: 1440, height: 900 }, o = {}) => { const c = await b.newContext({ viewport: size, offline: true, acceptDownloads: true, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.net = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); p.on('request', r => !/^(file|blob|data):/.test(r.url()) && p.net.push(r.url())); await p.goto(url + hash); return p; };
const T = {
  'blocked trip: one fix is not enough, both open it': async () => {
    const p = await page('#who=cane'), h = () => p.locator('.verdict h2').innerText(), n = await p.locator('[data-fix]').count();
    ok(n === 2, `two fixes offered (${n})`); ok(/blocked/.test(await h()), 'starts blocked');
    await p.locator('[data-fix]').nth(0).check(); ok(/blocked/.test(await h()), 'first alone: still blocked'); await p.locator('[data-fix]').nth(0).uncheck();
    await p.locator('[data-fix]').nth(1).check(); ok(/blocked/.test(await h()), 'second alone: still blocked'); await p.locator('[data-fix]').nth(0).check(); ok(/now works/.test(await h()), 'both: works');
    await p.click('#undo'); ok(/blocked/.test(await h()), 'undo'); return p;
  },
  'every person, every place pair renders on both maps': async () => {
    const p = await page(''), r = await p.evaluate(() => { const { S, render, net } = CrossCue, out = { n: 0, bad: [] }; for (const m of ['sim', 'kx']) { S.map = m; S.from = null; render(); const pl = net().places; for (const who of ['none', 'stick', 'wheel', 'cane', 'onestep', 'nontext']) for (let i = 0; i < pl.length; i++) { const a = pl[i], z = pl[(i + 2) % pl.length]; Object.assign(S, { who, from: a.node, to: z.node, step: 0 }); render(); out.n++; const t = document.querySelector('#panel').innerText + document.querySelector('#dock').innerHTML; if (/undefined|NaN|Infinity|null/.test(t)) out.bad.push([m, who, a.name, z.name, t.match(/.{30}(undefined|NaN|Infinity|null).{20}/)?.[0]]); } } return out; });
    ok(r.n === 84 && !r.bad.length, `${r.n} renders, bad: ${JSON.stringify(r.bad.slice(0, 3))}`); return p;
  },
  'survey answers change the verdict; survey sheet downloads': async () => {
    const p = await page('#map=kx&who=wheel'); ok(/checked/.test(await p.locator('.verdict h2').innerText()), 'needs a check');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]), t = fs.readFileSync(await d.path(), 'utf8'); ok(/Question/.test(t) && t.split('\n').length > 1, 'csv');
    let k = 0; while (await p.locator('[data-yes]').count() && k++ < 30) await p.locator('[data-yes]').first().click(); ok(/now works/.test(await p.locator('.verdict h2').innerText()), 'all answered yes: works');
    await p.click('#undo'); await p.locator('[data-no]').first().click(); ok(!p.errs.length && await p.locator('.verdict h2').count() === 1, 'answer no re-plans'); return p;
  },
  'city: budget, groups (worker), fairness, work list': async () => {
    const p = await page('#v=city'), open = async () => +(await p.locator('#panel h2').innerText()).split(' ')[0]; const a = await open(); await p.locator('#budget').fill('45'); const z = await open(); ok(z > a, `more budget, more trips ${a} to ${z}`);
    await p.locator('#fair').check(); ok(await open() >= 60, 'fair plan'); await p.locator('#fair').uncheck(); await p.locator('#cw input[value=stick]').uncheck(); await p.waitForFunction(() => /of 84/.test(document.querySelector('#panel h2').innerText), null, { timeout: 20000 }); ok(true, 'worker replans for four groups');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#wcsv')]); ok(/Effort/.test(fs.readFileSync(await d.path(), 'utf8')), 'csv'); return p;
  },
  'keyboard only: change person, step through directions, pan map': async () => {
    const p = await page('#who=none'); await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement.className) === 'skip', 'skip link first'); await p.focus('[name=who][value=none]'); await p.keyboard.press('ArrowDown'); ok(await p.evaluate(() => CrossCue.S.who) === 'stick', 'arrow picks next person'); ok(await p.evaluate(() => document.activeElement.value) === 'stick', 'focus kept after redraw');
    await p.goto(url + '#who=onestep&x=1'); await p.reload(); await p.focus('#next'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); ok(await p.evaluate(() => CrossCue.S.step) === 2, 'Enter, Enter moves two steps'); const v = await p.getAttribute('#mapsvg', 'viewBox'); await p.focus('#mapsvg'); await p.keyboard.press('ArrowRight'); ok(v !== await p.getAttribute('#mapsvg', 'viewBox'), 'map pans'); return p;
  },
  'accessibility: names, contrast, targets, headings, no sideways scroll': async () => {
    for (const [hash, size] of [['#who=cane', undefined], ['#v=city', undefined], ['#v=evidence', undefined], ['#map=kx&who=stick', undefined], ['#who=wheel', { width: 390, height: 844 }], ['#v=evidence', { width: 390, height: 844 }], ['#v=city', { width: 390, height: 844 }], ['#who=cane', { width: 720, height: 450 }]]) {
      const p = await page(hash, size); const r = await p.evaluate(() => {
        const vis = e => { const q = e.getBoundingClientRect(), s = getComputedStyle(e); return q.width > 1 && q.height > 1 && s.visibility !== 'hidden'; }, rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, bad = [];
        const bg = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length && (c[3] ?? 1) > .9) return c; } return [255, 255, 255]; };
        for (const e of document.querySelectorAll('body *:not(svg *)')) { if (!vis(e) || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.disabled || e.classList.contains('skip')) continue; const c = lum(rgb(getComputedStyle(e).color)), g = lum(bg(e)), k = (Math.max(c, g) + .05) / (Math.min(c, g) + .05); if (k < 4.5) bad.push(`contrast ${k.toFixed(1)} ${e.textContent.slice(0, 30)}`); }
        for (const e of document.querySelectorAll('button,select,input,[role=img]')) { if (!vis(e)) continue; const n = e.getAttribute('aria-label') || e.textContent.trim() || e.closest('label')?.textContent.trim() || e.labels?.[0]?.textContent; if (!n) bad.push('no name ' + e.outerHTML.slice(0, 80)); const q = (e.closest('label') || e).getBoundingClientRect(); if (e.matches('button,select,input') && (q.height < 24 || q.width < 24)) bad.push(`small ${q.width}x${q.height} ${n}`); }
        if (document.querySelectorAll('h1').length !== 1) bad.push('h1'); if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`sideways scroll ${document.documentElement.scrollWidth}`); return bad; });
      ok(!r.length, `${hash} ${size?.width || 1440}: ${r.slice(0, 5).join(' | ') || 'clean'}`); ok(!p.errs.length, p.errs[0] || 'no errors'); await p.context().close();
    }
  },
  'reduced motion and crossing clock': async () => { const p = await page('#who=stick', undefined, { reducedMotion: 'reduce' }); if (await p.locator('#play').count()) await p.click('#play'); ok(!p.errs.length, 'plays'); return p; },
};
import { AsyncLocalStorage } from 'node:async_hooks'; const als = new AsyncLocalStorage();
function ok(c, m) { als.getStore().push(`${c ? '  ok  ' : '  FAIL'} ${m}`); if (!c) fail++; }
await Promise.all(Object.entries(T).map(([n, f], i) => { const cur = [n], t0 = Date.now(); return als.run(cur, async () => { try { const p = await f(); if (p) { ok(!p.errs.length, p.errs[0] || 'no script errors'); ok(!p.net.length, p.net[0] || 'no network requests'); await p.context().close(); } } catch (e) { fail++; cur.push('  FAIL threw: ' + e.message.split('\n')[0]); } cur[0] += ` (${((Date.now() - t0) / 1000).toFixed(1)}s)`; log[i] = cur.join('\n'); }); }));
await b.close(); const text = `${log.join('\n')}\n\n${fail ? fail + ' FAILED' : 'all passed'}`; console.log(text); fs.writeFileSync('results/ui-test-log.txt', text + '\n'); process.exitCode = fail ? 1 : 0;
