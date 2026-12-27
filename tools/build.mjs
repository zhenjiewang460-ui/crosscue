// Builds one self-contained HTML file. No packages: each module is wrapped in a function and linked by hand.
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cityPlanData } from '../src/worker.js';
import { makeCity, allTrips, DEMO_SEED as SEED } from '../src/city.js';
import { buildNetwork, planTrip, PROFILES } from '../src/engine.js';

const WHO = PROFILES.slice(1).map(p => p.id);
if (!isMainThread) { // the four default city plans are worked out side by side
  const raw = workerData.map === 'kx' ? JSON.parse(fs.readFileSync('data/kings-cross.json')) : makeCity(SEED);
  parentPort.postMessage(cityPlanData(raw, WHO, workerData.fair)); process.exit();
}
const plan = (map, fair) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { map, fair } }).on('message', ok).on('error', no));
const wrap = files => files.map(f => {
  let s = fs.readFileSync(`src/${f}.js`, 'utf8').replace(/\r\n/g, '\n'); const names = [];
  s = s.replace(/^import \{([^}]+)\} from '\.\/(\w+)\.js';$/gm, (_, n, m) => `const {${n}} = M_${m};`);
  s = s.replace(/^export (async )?(function|const|class) (\w+)/gm, (_, a, k, n) => (names.push(n), `${a || ''}${k} ${n}`));
  if (/^(import|export)\b/m.test(s)) throw new Error(`unhandled module syntax in ${f}`);
  return `const M_${f} = (() => {\n${s}\nreturn { ${names.join(', ')} };\n})();`;
}).join('\n');
const safe = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--').replace(/\u2028|\u2029/g, ' ');

const kx = JSON.parse(fs.readFileSync('data/kings-cross.json')), sim = makeCity(SEED), nk = buildNetwork(kx), ns = buildNetwork(sim), kxCounts = {};
for (const t of allTrips(nk, PROFILES)) { const s = planTrip(nk, t.profile, t.from, t.to).status; (kxCounts[t.profile.id] ??= {})[s] = (kxCounts[t.profile.id][s] || 0) + 1; }
// Opening example: a two-fix trip that needs sound and tactile paving, if there is one
const same = r => +(new Set(r.issues.map(i => i.place)).size === 1), pair = r => +(r.issues.length === 2 && r.issues.some(i => i.fix === 'audible') && r.issues.some(i => i.fix === 'tactile'));
const cane = PROFILES.find(p => p.id === 'cane'), cand = allTrips(ns, [cane]).map(t => ({ t, r: planTrip(ns, cane, t.from, t.to) })).filter(q => q.r.status === 'blocked' && q.r.issues.length >= 2)
    .sort((a, b) => pair(b.r) - pair(a.r) || same(b.r) - same(a.r) || (a.r.issues.length - b.r.issues.length) || (new Set(b.r.issues.map(i => i.fix)).size - new Set(a.r.issues.map(i => i.fix)).size) || b.r.length - a.r.length);
const demo = { from: cand[0].t.from, to: cand[0].t.to };
const data = { seed: SEED, demo, kx, kxCounts, summary: JSON.parse(fs.readFileSync('results/summary.json')), city: {} };
[data.city.sim, data.city.kx, data.city.simFair, data.city.kxFair] = await Promise.all([plan('sim', false), plan('kx', false), plan('sim', true), plan('kx', true)]);
data.city.kx.curves.marginal = data.city.kxFair.curves.marginal = JSON.parse(fs.readFileSync('results/kings-cross-single-fix.json')).curve; // see tools/single-fix-kx.mjs
fs.writeFileSync('results/kings-cross-plan.json', JSON.stringify({ osmTimestamp: kx.osmTimestamp, stats: kx.stats, counts: kxCounts, base: data.city.kx.base, total: data.city.kx.total, bundles: data.city.kx.picked.map(k => ({ cost: k.cost, spent: k.spent, open: k.open, items: k.items.map(b => ({ do: b.fix, status: b.status, place: b.place, osm: nk.features.get(b.feature)?.osm })) })) }, null, 1));
const worker = wrap(['engine', 'city', 'worker']), js = `'use strict';\nconst DATA = ${JSON.stringify(data)};\nconst WORKER_SRC = ${JSON.stringify(worker)};\n${wrap(['engine', 'city', 'guide', 'app'])}`;
const html = fs.readFileSync('src/app.html', 'utf8').replace('/*CSS*/', () => fs.readFileSync('src/app.css', 'utf8')).replace('/*JS*/', () => safe(js));
fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', html);
console.log('dist/index.html', (html.length / 1024).toFixed(0), 'KB', 'demo', cand[0].t.from, cand[0].t.to, cand[0].r.issues.map(i => `${i.fix}@${i.place}`), 'pair', pair(cand[0].r), 'kx', kxCounts, data.city.kx.base, data.city.kx.picked.slice(0, 6).map(k => `${k.cost}:+${k.opened.length}`).join(' '), JSON.stringify(Object.fromEntries(Object.entries(data.city.kx.curves).map(([k, c]) => [k, c.at(-1)]))));
