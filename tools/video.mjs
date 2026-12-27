// Records the demo video from the real app, frame by frame, with a fake clock so every run is the same.
// Needs PLAYWRIGHT_DIR (see shots.mjs) and FFMPEG. Run tools/speak.ps1 first.
// node tools/video.mjs            all scenes, then assemble        node tools/video.mjs a   one scene only
import { createRequire } from 'node:module'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import fs from 'node:fs'; import { spawnSync, spawn } from 'node:child_process';
const req = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'x.js') : import.meta.url), { chromium } = req('playwright'), FF = process.env.FFMPEG || 'ffmpeg';
const B = 'media/build', FPS = 30, W = 1440, H = 735, url = pathToFileURL(path.resolve('dist/index.html')).href, S = JSON.parse(fs.readFileSync('media/narration.json', 'utf8'));
const wavLen = f => { const b = fs.readFileSync(f); let o = 12, rate = 0; while (o < b.length) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') rate = b.readUInt32LE(o + 16); if (id === 'data') return Math.min(n, b.length - o - 8) / rate; o += 8 + n + (n & 1); } };
const LEAD = 0.35, GAP = 0.4, TAIL = 0.55;
for (const c of S) { let t = LEAD; c.at = []; c.len = []; c.lines.forEach((_, i) => { const d = wavLen(`${B}/voice/${c.id}${i}.wav`); c.at.push(t); c.len.push(d); t += d + GAP; }); c.dur = Math.round((t - GAP + TAIL) * FPS) / FPS; }

const FULL = [0, 0, W, H], ease = x => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);
const box = (x, y, w) => [x, y, w, w * H / W];
const card = (big, small) => `<div id="card" style="position:fixed;inset:0;z-index:50;background:#12263A;color:#fff;display:grid;place-content:center;text-align:center;gap:22px;font-family:Bahnschrift,sans-serif"><svg viewBox="0 0 44 44" width="104" style="margin:auto"><rect width="44" height="44" rx="5" fill="#E3AE3A"/><g fill="#12263A">${[10, 22, 34].flatMap(y => [10, 22, 34].map(x => (x === 22 && y === 22 ? '' : `<circle cx="${x}" cy="${y}" r="3.4"/>`))).join('')}</g><circle cx="22" cy="22" r="5.6" fill="#1F4BD8"/></svg><div style="font-size:72px;line-height:1">CrossCue</div><div style="font-size:33px;max-width:900px">${big}</div><div style="font:20px 'Segoe UI';color:#C3D0DB">${small}</div></div>`;
const PLAN = {
  a: { hash: '#who=cane', cam: box(560, 70, 640), run: async r => { await r.cam(FULL, 1.2, r.at(1)); await r.to('.cmp tbody tr:nth-child(3)', r.at(1) + 0.9); await r.cam(box(740, 40, 700), 1, r.at(2) - 0.1); } },
  b: { hash: '#who=cane', cam: box(740, 40, 700), run: async r => { await r.cam(box(430, 62, 1010), 1, 0.3); for (const [i, k] of [[1, 0], [2, 1], [3, 0]]) { await r.to(`li:nth-child(${k + 1}) > label > [data-fix]`, r.at(i) + 0.1); if (i === 2) await r.click(`li:nth-child(1) > label > [data-fix]`, r.at(2) - 0.1); await r.click(`li:nth-child(${k + 1}) > label > [data-fix]`, r.at(i) + 0.75); } await r.cam(FULL, 0.9, r.at(3) + 1.1); } },
  c: { hash: '#who=cane', card: card('Barriers close trips in sets, so fixes have to come in sets', 'UrbanForge 2026') },
  d: { hash: '#who=stick&from=b13s1&to=b22s1', run: async r => { await r.to('[name=who][value=stick]', 0.8); await r.cam(box(290, 330, 790), 1.1, r.at(0) + 2.4); await r.to('.dockgrid h3', r.at(0) + 4.6); await r.cam(box(735, 480, 350), 1.1, r.at(1) - 0.2); await r.to('#play', r.at(1) + 0.8); await r.click('#play', r.at(1) + 1.6); await r.play(8.2); await r.cam(box(700, 40, 740), 1, r.at(3) - 0.35); await r.to('[data-fix]', r.at(3) + 0.35); await r.click('[data-fix]', r.at(3) + 0.8); } },
  e: { hash: '#who=onestep', run: async r => { await r.cam(box(710, 232, 730), 1.1, 0.4); await r.to('#next', 1.6); for (const t of [5.0, 6.1]) await r.click('#next', t); } },
  f: { hash: '#v=city', run: async r => { await r.to('#budget', 0.9); for (let v = 0; v <= 30; v++) await r.set('#budget', v, 1.2 + v * 0.07); await r.cam(box(860, 30, 580), 1, r.at(1)); await r.cam(FULL, 1, r.at(2) - 0.2); for (const [i, k] of [[0, 1], [1, 3], [2, 4]]) await r.click(`[data-b="${k}"]`, r.at(2) + 0.6 + i * 1.05); await r.to('#fair', r.at(3) + 0.3); await r.click('#fair', r.at(3) + 1.1); } },
  g: { hash: '#map=kx&who=wheel', run: async r => { await r.cam(box(860, 30, 580), 1.1, r.at(1) + 0.2); await r.click('[data-yes]', r.at(2) + 1.9); await r.cam(FULL, 0.9, r.at(2) + 2.6); } },
  h: { hash: '#v=evidence', run: async r => { await r.scroll(290, 0.9, 0.4); await r.cam(box(700, 60, 640), 1, r.at(0) + 2.6); await r.cam(box(150, 40, 700), 1, r.at(2) - 0.2); await r.cam(FULL, 1, r.at(3) - 0.2); await r.scroll(0, 1, r.at(3) + 0.1); } },
  i: { hash: '#who=cane', card: card('Find the set of fixes that opens the trip', 'Map data © OpenStreetMap contributors, ODbL. Tern Quay is simulated.<br>Built with AI assistance. The voice is synthetic.') },
};
const only = process.argv[2];
async function scene(c) {
  const P = PLAN[c.id], dir = `${B}/f-${c.id}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const b = await chromium.launch({ channel: 'chrome' }), x = await b.newContext({ viewport: { width: W, height: H }, offline: true }), p = await x.newPage(), cdp = await x.newCDPSession(p); p.setDefaultTimeout(8000); p.on('pageerror', e => console.log(c.id, 'ERROR', e.message));
  await p.addInitScript(() => { let q = [], id = 0; window.__now = 0; performance.now = () => window.__now; window.requestAnimationFrame = f => (q.push([++id, f]), id); window.cancelAnimationFrame = i => { q = q.filter(z => z[0] !== i); }; window.__tick = ms => { window.__now += ms; const z = q; q = []; z.forEach(([, f]) => f(window.__now)); }; });
  await p.goto(url + P.hash); await p.addStyleTag({ content: '*{transition:none!important;scroll-behavior:auto!important}::-webkit-scrollbar{width:0}' });
  if (P.card) await p.evaluate(h => document.body.insertAdjacentHTML('beforeend', h), P.card);
  await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<svg id="cur" viewBox="0 0 24 24" width="30" style="position:fixed;left:-50px;top:0;z-index:99;pointer-events:none;filter:drop-shadow(0 1px 2px #0008)"><circle id="ring" cx="5" cy="4" r="0" fill="#E3AE3A88"/><path d="M5 3l14 11-6.5 1L9 21z" fill="#fff" stroke="#12263A" stroke-width="1.6"/></svg>'); });
  let n = 0, frame = 0, cam = P.cam || FULL, cur = [W * 0.55, H * 0.6], list = [], shown = false;
  const now = () => frame / FPS, total = Math.round(c.dur * FPS);
  const shot = async (reps = 1) => { reps = Math.min(reps, total - frame); if (reps <= 0) return; const f = `${String(n++).padStart(4, '0')}.jpg`; const z = cam.map((v, i) => (i < 2 ? Math.max(0, v) : v)); if (z[0] + z[2] > W) z[0] = W - z[2]; if (z[1] + z[3] > H) z[1] = H - z[3];
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true, clip: { x: z[0], y: z[1], width: z[2], height: z[3], scale: 1920 / z[2] } }); fs.writeFileSync(`${dir}/${f}`, Buffer.from(data, 'base64')); list.push([f, reps]); frame += reps; };
  const until = async t => { const k = Math.round(t * FPS) - frame; if (k > 0) await shot(k); };
  const put = async ring => p.evaluate(([x, y, r]) => { const e = document.querySelector('#cur'); e.style.left = `${x - 6}px`; e.style.top = `${y - 4}px`; document.querySelector('#ring').setAttribute('r', r); }, [...cur, ring || 0]);
  const r = { at: i => c.at[i],
    cam: async (z, secs, t) => { await until(t); const a = cam.slice(), k = Math.round(secs * FPS); for (let i = 1; i <= k; i++) { const e = ease(i / k); cam = a.map((v, j) => v + (z[j] - v) * e); await shot(); } },
    to: async (sel, t) => { await until(t); const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const q = await l.boundingBox(), z = [q.x + Math.min(q.width / 2, 140), q.y + q.height / 2], a = shown ? cur : [z[0] - 170, z[1] + 150], k = 16; shown = true; if (Math.hypot(z[0] - a[0], z[1] - a[1]) < 3) return; for (let i = 1; i <= k; i++) { const e = ease(i / k); cur = a.map((v, j) => v + (z[j] - v) * e); await put(); await shot(); } },
    click: async (sel, t) => { await r.to(sel, t - 0.55 > now() ? t - 0.55 : now()); await until(t); await put(9); await shot(3); await p.locator(sel).first().click(); await put(); await shot(); },
    set: async (sel, v, t) => { await until(t); await p.locator(sel).fill(String(v)); await shot(); },
    play: async secs => { for (let i = 0; i < secs * FPS && frame < total; i++) { await p.evaluate(ms => window.__tick(ms), 1000 / FPS); await shot(); } },
    scroll: async (y, secs, t) => { await until(t); const k = Math.round(secs * FPS), a = await p.evaluate(() => document.querySelector('#evidence').scrollTop); for (let i = 1; i <= k; i++) { await p.evaluate(v => { document.querySelector('#evidence').scrollTop = v; }, a + (y - a) * ease(i / k)); await shot(); } } };
  if (P.run) await P.run(r); const late = frame >= total; await until(c.dur); await b.close();
  fs.writeFileSync(`${dir}/list.txt`, list.map(([f, k]) => `file '${f}'\nduration ${(k / FPS).toFixed(6)}`).join('\n') + `\nfile '${list.at(-1)[0]}'\n`);
  await new Promise((ok, no) => { const q = spawn(FF, ['-nostdin', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', `scale=1920:980:flags=lanczos,pad=1920:1080:0:0:0x12263A,fps=${FPS},format=yuv420p`, '-frames:v', String(total), '-c:v', 'libx264', '-crf', '14', '-preset', 'ultrafast', '-threads', '4', `${B}/${c.id}.mp4`], { stdio: ['ignore', 'ignore', 'pipe'] }); q.stderr.on('data', d => console.log(String(d))); q.on('close', k => (k ? no(new Error('ffmpeg')) : ok())); });
  console.log(c.id, c.dur.toFixed(2) + 's', n, 'frames drawn', late ? 'ACTIONS REACHED THE END' : '');
}
const q = S.filter(c => !only || only.includes(c.id)); await Promise.all(Array.from({ length: 5 }, async () => { while (q.length) { const c = q.shift(); try { await scene(c); } catch (e) { console.log(c.id, 'FAILED', e.message.split('\n')[0]); process.exitCode = 1; } } }));
