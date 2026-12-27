import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildNetwork, planBundles, planSingles, candidateFixes, search, planTrip, PROFILES, openAt } from '../src/engine.js';
import { makeCity, allTrips } from '../src/city.js';
import { tinyNetwork } from './oracle.js';

test('planner stays in budget, never loses ground, and every trip it claims is really open', () => {
  for (let s = 1; s <= 4; s++) {
    const net = buildNetwork(makeCity(s)), T = allTrips(net, PROFILES.slice(1)), r = planBundles(net, T, 30);
    assert.ok(r.spent <= 30);
    r.curve.forEach((c, i) => i && assert.ok(c[1] > r.curve[i - 1][1] && c[0] > r.curve[i - 1][0]));
    assert.equal(T.filter(t => search(net, t.profile, t.from, t.to, { done: r.done })).length, r.open);
    const paid = [...r.done].map(id => r.picked.flatMap(k => k.items).find(b => b.id === id).effort).reduce((a, b) => a + b, 0);
    assert.equal(paid, r.spent);
  }
});

test('bundle planner against the true optimum on small networks', t => {
  let ratio = 0, n = 0, optimal = 0, single = 0;
  for (let s = 2000; n < 60 && s < 9000; s++) {
    const net = tinyNetwork(s, true), ids = [...net.nodes.keys()], T = [];
    for (const p of [PROFILES[1], PROFILES[3]]) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) T.push({ profile: p, from: ids[i], to: ids[j] });
    const c = [...candidateFixes(net, [PROFILES[1], PROFILES[3]]).values()]; if (c.length > 12 || c.length < 9) continue;
    const budget = 8, base = planBundles(net, T, 0).open; if (base === T.length) continue;
    let opt = 0;
    for (let m = 0; m < 1 << c.length; m++) {
      let cost = 0; const d = new Set(); c.forEach((b, i) => { if (m >> i & 1) { cost += b.effort; d.add(b.id); } }); if (cost > budget) continue;
      opt = Math.max(opt, T.filter(q => search(net, q.profile, q.from, q.to, { done: d })).length);
    }
    if (opt === base) continue;
    const got = planBundles(net, T, budget).open, one = planSingles(net, T, budget, 'marginal').open;
    assert.ok(got <= opt); n++; ratio += (got - base) / (opt - base); single += (one - base) / (opt - base); if (got === opt) optimal++;
  }
  t.diagnostic(`${n} networks: bundle planner reaches ${(100 * ratio / n).toFixed(1)}% of the optimal gain on average, optimal in ${optimal}; one-at-a-time reaches ${(100 * single / n).toFixed(1)}%`);
  assert.ok(n >= 40); assert.ok(ratio / n > 0.85);
});

test('complement case: neither fix alone opens the trip, both together do', () => {
  const net = buildNetwork({ nodes: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 12, y: 0 }], links: [{ id: 'l', a: 'a', b: 'b', features: ['k', 'x'] }],
    features: [{ id: 'k', type: 'kerb', kerb: 'flush', tactile: false, x: 0, y: 0 }, { id: 'x', type: 'crossing', control: 'signal', width: 8, green: 8, clear: 9, audible: false, x: 6, y: 0 }] });
  const T = [{ profile: PROFILES[3], from: 'a', to: 'b' }];
  const ok = d => !!search(net, PROFILES[3], 'a', 'b', { done: new Set(d) });
  assert.equal(ok(['k:tactile']), false); assert.equal(ok(['x:audible']), false); assert.equal(ok(['k:tactile', 'x:audible']), true);
  assert.equal(planSingles(net, T, 10, 'marginal').open, 0); assert.equal(planBundles(net, T, 10).open, 1);
});

test('fair mode spends its first bundle on the worst-served group and stays in budget', () => {
  for (let s = 1; s <= 4; s++) {
    const net = buildNetwork(makeCity(s)), T = allTrips(net, PROFILES.slice(1)), r = planBundles(net, T, 30, { fair: true }), share = {};
    for (const t of T) { const e = share[t.profile.id] ??= [0, 0]; e[1]++; if (search(net, t.profile, t.from, t.to)) e[0]++; }
    const worst = Math.min(...Object.values(share).map(e => e[0] / e[1])), low = Object.keys(share).filter(k => share[k][0] / share[k][1] === worst);
    assert.ok(r.spent <= 30); assert.ok(r.picked[0].opened.some(t => low.includes(t.profile.id)));
  }
});

test('openAt reads a curve', () => { assert.equal(openAt([[0, 3], [2, 5], [7, 9]], 6), 5); });

test('King’s Cross network keeps every missing OpenStreetMap tag as unknown', () => {
  const raw = JSON.parse(fs.readFileSync('data/osm-raw-kingscross.json')), km = JSON.parse(fs.readFileSync('data/kings-cross.json'));
  const tags = new Map(); for (const e of raw.elements) if (e.tags) tags.set(`${e.type}/${e.id}`, e.tags);
  let nulls = 0, known = 0;
  for (const f of km.features) {
    const g = tags.get(f.osm); assert.ok(g, f.osm);
    if (f.type === 'kerb') { if (g.tactile_paving == null && f.osm.startsWith('node')) { assert.equal(f.tactile, null); nulls++; } if (f.tactile === true) known++; }
    if (f.type === 'crossing') { assert.equal(f.green, null); if (f.audible === false) assert.equal(g['traffic_signals:sound'], 'no'); }
  }
  assert.ok(nulls > 5 && known > 50);
  const net = buildNetwork(km); assert.ok(net.places.length >= 6);
  for (const t of allTrips(net, PROFILES)) assert.notEqual(planTrip(net, t.profile, t.from, t.to).status, 'none');
});

test('every method pays the same price for the same item, also where the map has blanks', () => {
  const kx = buildNetwork(JSON.parse(fs.readFileSync(new URL('../data/kings-cross.json', import.meta.url))));
  const price = candidateFixes(kx, PROFILES.slice(1)); let n = 0;
  for (const t of allTrips(kx, PROFILES.slice(1))) for (const b of planTrip(kx, t.profile, t.from, t.to).issues) { n++; assert.equal(price.get(b.id)?.effort, b.effort, b.id); }
  assert.ok(n > 50);
});
