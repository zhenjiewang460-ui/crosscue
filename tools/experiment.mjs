// Synthetic experiments. Usage: node tools/experiment.mjs <name> <firstSeed> <lastSeed> <out.json>
// Shards by seed so that several can run at once; tools/summarise.mjs merges them.
import fs from 'node:fs';
import { buildNetwork, PROFILES, EFFORT, search, planTrip, baselineRoute, auditRoute, planBundles, planSingles, openAt } from '../src/engine.js';
import { makeCity, allTrips, rng } from '../src/city.js';

const [name, a, b, out] = process.argv.slice(2), WHO = PROFILES.slice(1), rows = [];

/** Copy of a city with a share of its recorded values wrong, or blank. */
function degrade(city, rate, how, seed) {
  const R = rng(seed * 7919 + Math.round(rate * 1000)), c = structuredClone(city);
  for (const f of c.features) {
    const hit = () => R() < rate;
    if (f.type === 'kerb') {
      if (hit()) f.kerb = how === 'blank' ? null : f.kerb === 'raised' ? 'lowered' : 'raised';
      if (hit()) f.tactile = how === 'blank' ? null : !f.tactile;
    } else if (f.type === 'crossing' && f.control === 'signal') { if (hit()) f.audible = how === 'blank' ? null : !f.audible; }
  }
  return c;
}

for (let s = +a; s <= +b; s++) {
  const city = makeCity(s), net = buildNetwork(city), T = allTrips(net, WHO);
  if (name === 'routers') {
    for (const t of T) {
      const short = baselineRoute(net, t.profile, t.from, t.to, 'shortest'), free = baselineRoute(net, t.profile, t.from, t.to, 'stepfree'), cc = planTrip(net, t.profile, t.from, t.to);
      const issues = r => (r ? auditRoute(net, t.profile, r.arcs).issues : null);
      const kinds = {}; for (const i of issues(free) || []) kinds[i.fix] = 1;
      rows.push({ s, p: t.profile.id, short: issues(short).length, free: free ? issues(free).length : -1, kinds: Object.keys(kinds), cc: cc.status, n: cc.issues.length, detour: cc.status === 'clear' ? cc.length / short.length : null, detourFree: free ? free.length / short.length : null });
    }
  }
  if (name === 'planner') {
    const R = rng(s + 5), B = 60, tot = T.length, keep = T.map(() => R() < 0.5), A = T.filter((_, i) => keep[i]), H = T.filter((_, i) => !keep[i]);
    const row = { s, tot, curves: {}, held: {} }, groups = d => Object.fromEntries(WHO.map(p => { const g = T.filter(t => t.profile.id === p.id); return [p.id, g.filter(t => search(net, p, t.from, t.to, { done: d })).length / g.length]; }));
    const lo = d => Math.min(...Object.values(groups(d)));
    { const f = planBundles(net, T, 30, { fair: true }), g = planBundles(net, T, 30); row.fair = { open: f.open, plain: g.open, worst: lo(f.done), worstPlain: lo(g.done), worstBase: lo(new Set()) }; }
    row.curves.bundle = planBundles(net, T, B).curve;
    for (const k of ['marginal', 'busiest', 'cheapest']) row.curves[k] = planSingles(net, T, B, k).curve;
    row.curves.random = planSingles(net, T, B, 'random', rng(s + 99)).curve;
    // Held-out: plan on half of the trips, score on the half the planner never saw.
    const openH = d => H.filter(t => search(net, t.profile, t.from, t.to, { done: d })).length;
    row.held = { n: H.length, base: openH(new Set()), bundle: openH(planBundles(net, A, 30).done), marginal: openH(planSingles(net, A, 30, 'marginal').done), busiest: openH(planSingles(net, A, 30, 'busiest').done), cheapest: openH(planSingles(net, A, 30, 'cheapest').done) };
    rows.push(row);
  }
  if (name === 'weights') { // are the conclusions an artefact of the effort points?
    const R = rng(s + 31), keep = { ...EFFORT };
    for (const k in EFFORT) EFFORT[k] = +(keep[k] * 2 ** (R() * 2 - 1)).toFixed(2);
    const bu = planBundles(net, T, 30), bz = planSingles(net, T, 30, 'busiest'), ch = planSingles(net, T, 30, 'cheapest'), ma = planSingles(net, T, 30, 'marginal');
    rows.push({ s, tot: T.length, base: bu.base, bundle: bu.open, marginal: ma.open, busiest: bz.open, cheapest: ch.open });
    Object.assign(EFFORT, keep);
  }
  if (name === 'mapquality') {
    for (const how of ['wrong', 'blank']) for (const rate of [0, 0.02, 0.05, 0.1, 0.2]) {
      const seen = buildNetwork(degrade(city, rate, how, s)); let said = 0, bad = 0, check = 0, naive = 0, naiveBad = 0;
      for (const t of T.filter(t => t.profile.id === 'cane' || t.profile.id === 'wheel')) {
        const truth = arcs => auditRoute(net, t.profile, arcs.map(q => net.links[q.l.i].arcs[q.d % 2])).issues.length;
        const r = planTrip(seen, t.profile, t.from, t.to);
        if (r.status === 'clear') { said++; if (truth(r.arcs)) bad++; } else if (r.status === 'check') check++;
        if (how === 'blank') { // a planner that reads "no data" as "no problem"
          const all = new Set(); for (const f of seen.features.values()) { if (f.audible === null) all.add(`${f.id}:audible`); if (f.kerb === null) all.add(`${f.id}:kerb`); if (f.tactile === null) all.add(`${f.id}:tactile`); }
          const q = search(seen, t.profile, t.from, t.to, { done: all }); if (q) { naive++; if (truth(q.arcs)) naiveBad++; }
        }
      }
      rows.push({ s, how, rate, said, bad, check, naive, naiveBad });
    }
  }
  if (name === 'speed') { // plan at the stated speed, then walk slower than stated
    for (const t of T.filter(t => t.profile.id !== 'nontext')) {
      const r = search(net, t.profile, t.from, t.to); if (!r) continue;
      const slow = k => auditRoute(net, { ...t.profile, speed: t.profile.speed * k }, r.arcs).issues.some(i => i.fix === 'retime');
      const safe = search(net, { ...t.profile, speed: t.profile.speed * 0.8 }, t.from, t.to);
      rows.push({ s, p: t.profile.id, x90: slow(0.9), x80: slow(0.8), x70: slow(0.7), safe: !!safe });
    }
  }
}
fs.writeFileSync(out, JSON.stringify(rows));
