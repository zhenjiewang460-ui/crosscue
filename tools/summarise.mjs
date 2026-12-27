// Merges experiment shards into results/summary.json. Intervals: 95% bootstrap over cities.
import fs from 'node:fs';
import { rng } from '../src/city.js';
import { PROFILES, openAt } from '../src/engine.js';
const load = n => { const r = read(n); if (!r.length) throw new Error(`no results for ${n}: run tools/run-all.mjs experiments first`); return r; };
const read = n => fs.readdirSync('results/raw').filter(f => f.startsWith(n + '-')).flatMap(f => JSON.parse(fs.readFileSync(`results/raw/${f}`)));
const R = rng(2026);
/** groups: one [numerator, denominator] per city */
const ratio = g => {
  const f = s => { let a = 0, b = 0; for (const [x, y] of s) { a += x; b += y; } return b ? a / b : 0; };
  const bs = Array.from({ length: 1000 }, () => f(g.map(() => g[Math.floor(R() * g.length)]))).sort((a, b) => a - b);
  return { v: +f(g).toFixed(4), lo: +bs[25].toFixed(4), hi: +bs[974].toFixed(4) };
};
const byCity = (rows, num, den = () => 1) => { const m = new Map(); for (const r of rows) { const e = m.get(r.s) || m.set(r.s, [0, 0]).get(r.s); e[0] += num(r); e[1] += den(r); } return [...m.values()]; };
const median = a => { a = a.slice().sort((x, y) => x - y); return a.length ? +a[a.length >> 1].toFixed(3) : null; };
const out = { note: 'All results are computed on simulated districts. They test the method, not people.' };

const ro = load('routers'); out.routers = { cities: new Set(ro.map(r => r.s)).size, trips: ro.length, byProfile: {} };
for (const p of ['all', ...PROFILES.slice(1).map(q => q.id)]) {
  const q = ro.filter(r => p === 'all' || r.p === p), clear = q.filter(r => r.cc === 'clear');
  out.routers.byProfile[p] = {
    shortestHasBarrier: ratio(byCity(q, r => +(r.short > 0))), stepfreeHasBarrierOrNoRoute: ratio(byCity(q, r => +(r.free !== 0))),
    clear: ratio(byCity(q, r => +(r.cc === 'clear'))), missedByStepfree: ratio(byCity(clear, r => +(r.free !== 0))),
    medianDetour: median(clear.map(r => r.detour)), p90Detour: clear.length ? +clear.map(r => r.detour).sort((a, b) => a - b)[Math.floor(clear.length * 0.9)].toFixed(3) : null,
    multiFix: ratio(byCity(q.filter(r => r.cc === 'blocked'), r => +(r.n > 1))),
  };
}
const kinds = {}; for (const r of ro) for (const k of r.kinds) kinds[k] = (kinds[k] || 0) + 1; out.routers.stepfreeMisses = kinds;

const pl = load('planner'); const B = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];
out.planner = { cities: pl.length, budgets: B, curves: {} };
for (const k of ['bundle', 'marginal', 'busiest', 'cheapest', 'random']) out.planner.curves[k] = B.map(b => ratio(pl.map(r => [openAt(r.curves[k], b), r.tot])));
out.planner.heldOut = Object.fromEntries(['base', 'bundle', 'marginal', 'busiest', 'cheapest'].map(k => [k, ratio(pl.map(r => [r.held[k], r.held.n]))]));
out.planner.winsAt30 = pl.filter(r => openAt(r.curves.bundle, 30) > Math.max(...['marginal', 'busiest', 'cheapest', 'random'].map(k => openAt(r.curves[k], 30)))).length;
out.planner.worstAt30 = Math.min(...pl.map(r => openAt(r.curves.bundle, 30) - Math.max(...['marginal', 'busiest', 'cheapest', 'random'].map(k => openAt(r.curves[k], 30)))));

out.planner.fair = { open: ratio(pl.map(r => [r.fair.open, r.tot])), plain: ratio(pl.map(r => [r.fair.plain, r.tot])), worst: ratio(pl.map(r => [r.fair.worst, 1])), worstPlain: ratio(pl.map(r => [r.fair.worstPlain, 1])), worstBase: ratio(pl.map(r => [r.fair.worstBase, 1])) };

const we = load('weights'); out.weights = { cities: we.length, wins: we.filter(r => r.bundle >= Math.max(r.busiest, r.cheapest)).length, winsAll: we.filter(r => r.bundle >= Math.max(r.marginal, r.busiest, r.cheapest)).length, ...Object.fromEntries(['base', 'bundle', 'marginal', 'busiest', 'cheapest'].map(k => [k, ratio(we.map(r => [r[k], r.tot]))])) };
const mq = load('mapquality'); out.mapQuality = [];
for (const how of ['wrong', 'blank']) for (const rate of [0, 0.02, 0.05, 0.1, 0.2]) { const q = mq.filter(r => r.how === how && r.rate === rate);
  out.mapQuality.push({ how, rate, cities: q.length, clearTrips: q.reduce((s, r) => s + r.said, 0), falseClear: ratio(q.map(r => [r.bad, r.said])), naiveFalseClear: how === 'blank' ? ratio(q.map(r => [r.naiveBad, r.naive])) : null, check: q.reduce((s, r) => s + r.check, 0) }); }
const sp = load('speed'); out.speed = {}; for (const p of ['stick', 'wheel', 'cane', 'onestep']) { const q = sp.filter(r => r.p === p); out.speed[p] = { trips: q.length, at90: ratio(byCity(q, r => +r.x90)), at80: ratio(byCity(q, r => +r.x80)), at70: ratio(byCity(q, r => +r.x70)), alternativeAt80: ratio(byCity(q, r => +r.safe)) }; }
fs.writeFileSync('results/summary.json', JSON.stringify(out, null, 1));
const pc = x => `${(100 * x.v).toFixed(1)} [${(100 * x.lo).toFixed(1)}-${(100 * x.hi).toFixed(1)}]`;
console.log('routers', out.routers.cities, out.routers.trips); for (const [k, v] of Object.entries(out.routers.byProfile)) console.log(k.padEnd(8), 'short', pc(v.shortestHasBarrier), '| stepfree', pc(v.stepfreeHasBarrierOrNoRoute), '| clear', pc(v.clear), '| missed', pc(v.missedByStepfree), '| detour', v.medianDetour, v.p90Detour, '| multi', pc(v.multiFix));
console.log(out.routers.stepfreeMisses); for (const k in out.planner.curves) console.log(k.padEnd(9), out.planner.curves[k].map(x => (100 * x.v).toFixed(0)).join(' ')); console.log('held', Object.entries(out.planner.heldOut).map(([k, v]) => k + ' ' + pc(v)).join(' | '), 'wins', out.planner.winsAt30, 'worst', out.planner.worstAt30);
console.log('fair', JSON.stringify(out.planner.fair)); console.log('weights', out.weights.wins, 'vs all', out.weights.winsAll, '/', out.weights.cities, pc(out.weights.base), pc(out.weights.bundle), pc(out.weights.marginal), pc(out.weights.busiest), pc(out.weights.cheapest)); for (const m of out.mapQuality) console.log(m.how, m.rate, m.clearTrips, 'falseClear', pc(m.falseClear), m.naiveFalseClear ? 'naive ' + pc(m.naiveFalseClear) : '', 'check', m.check); for (const [k, v] of Object.entries(out.speed)) console.log(k, v.trips, pc(v.at90), pc(v.at80), pc(v.at70), 'alt', pc(v.alternativeAt80));
