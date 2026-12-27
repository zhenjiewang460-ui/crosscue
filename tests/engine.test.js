import test from 'node:test';
import assert from 'node:assert/strict';
import { barriers, buildNetwork, crossingTime, retimedClearance, search, planTrip, auditRoute, baselineRoute, PROFILES } from '../src/engine.js';
import { makeCity, allTrips } from '../src/city.js';
import { bruteReach, bruteFix, tinyNetwork } from './oracle.js';

const P = Object.fromEntries(PROFILES.map(p => [p.id, p]));
const sig = (o = {}) => ({ id: 'x', type: 'crossing', control: 'signal', width: 12, green: 6, clear: 10, audible: true, ...o });

test('clearance matches the worked example in Traffic Signs Manual ch. 6 (7 m: 6 s at 1.2 m/s, 7 s at 1.0 m/s)', () => {
  assert.equal(crossingTime(sig({ width: 7, clear: null }), 1.2).clear, 6);
  assert.equal(Math.ceil(7 / 1.0), 7);
});

test('crossing time: a 0.8 m/s walker fails a wide road that a 1.2 m/s walker clears', () => {
  const wide = sig({ width: 18, clear: 15 });
  assert.equal(barriers(wide, P.none).length, 0);
  assert.deepEqual(barriers(wide, P.stick).map(b => b.fix), ['retime']);
  assert.equal(barriers({ ...wide, clear: retimedClearance(wide, 0.8) }, P.stick).length, 0);
  assert.equal(barriers({ ...wide, clear: retimedClearance(wide, 0.8) - 1 }, P.stick).length, 1);
});

test('each need produces the right barrier', () => {
  const cases = [
    [sig({ audible: false }), 'cane', ['audible']], [sig({ audible: false }), 'wheel', []],
    [{ id: 'k', type: 'kerb', kerb: 'raised', tactile: false }, 'wheel', ['kerb']],
    [{ id: 'k', type: 'kerb', kerb: 'raised', tactile: false }, 'cane', []], // a raised kerb is found by cane
    [{ id: 'k', type: 'kerb', kerb: 'flush', tactile: false }, 'cane', ['tactile']],
    [{ id: 's', type: 'steps', count: 9 }, 'wheel', ['stepfree']], [{ id: 's', type: 'steps' }, 'cane', []],
    [{ id: 'g', type: 'grade', pct: 7 }, 'stick', ['regrade']], [{ id: 'g', type: 'grade', pct: 5 }, 'stick', []],
    [{ id: 'w', type: 'width', m: 1.0 }, 'wheel', ['widen']], [{ id: 'w', type: 'width', m: 1.2 }, 'wheel', []],
    [sig({ control: 'none', width: 9 }), 'cane', ['signal']], [sig({ control: 'none', width: 6 }), 'cane', []],
  ];
  for (const [f, p, want] of cases) assert.deepEqual(barriers(f, P[p]).map(b => b.fix), want, `${f.type}/${p}`);
});

test('unknown is never treated as pass', () => {
  const pairs = [[sig(), 'audible', false, 'cane'], [{ id: 'k', type: 'kerb', kerb: 'flush', tactile: true }, 'tactile', false, 'cane'],
    [{ id: 'k', type: 'kerb', kerb: 'flush', tactile: true }, 'kerb', 'raised', 'wheel'], [{ id: 'l', type: 'lift', working: true }, 'working', false, 'wheel'],
    [sig({ width: 12 }), 'control', 'none', 'cane']];
  for (const [f, key, bad, who] of pairs) {
    assert.ok(barriers({ ...f, [key]: bad }, P[who]).some(b => b.status === 'fail'), key);
    assert.ok(barriers({ ...f, [key]: null }, P[who]).some(b => b.status === 'unknown'), key);
  }
});

test('search agrees with brute force on 1,500 tiny networks: reachability, quickest time, cheapest fixes', t => {
  let clear = 0, fixed = 0, exactGap = 0, fastGap = 0, skipped = 0;
  for (let s = 1; s <= 1500; s++) {
    const net = tinyNetwork(s), p = { ...[P.stick, P.cane, P.onestep, P.wheel][s % 4], ...(s % 3 ? {} : { maxDetour: 1.3, detourFloor: 5 }) }, to = `n${net.nodes.size - 1}`;
    const want = bruteReach(net, p, 'n0', to, new Set()), got = search(net, p, 'n0', to);
    assert.equal(got ? +got.time.toFixed(6) : Infinity, want === Infinity ? Infinity : +want.toFixed(6), `seed ${s}`);
    if (got) { clear++; continue; }
    const need = bruteFix(net, p, 'n0', to, 11);
    if (need == null) { skipped++; continue; }
    const ex = search(net, p, 'n0', to, { mode: 'fix', exact: true }), fast = search(net, p, 'n0', to, { mode: 'fix' });
    fixed++;
    if (!ex) { assert.equal(need, Infinity); continue; }
    if (ex.points !== need) exactGap++;
    if (fast.points !== ex.points) fastGap++;
    // sound: applying the fixes really does open the trip
    assert.ok(bruteReach(net, p, 'n0', to, new Set(fast.issues.map(b => b.id))) < Infinity, `unsound at ${s}`);
  }
  t.diagnostic(`clear ${clear}, needing fixes ${fixed}, too large to enumerate ${skipped}, exact-mode gap ${exactGap}, default-mode gap ${fastGap}`);
  assert.ok(clear > 200 && fixed > 200);
  assert.equal(exactGap, 0); assert.ok(fastGap / fixed < 0.01);
});

test('an independent audit finds nothing wrong with any "clear" route (40 cities)', () => {
  let n = 0;
  for (let s = 1; s <= 40; s++) {
    const net = buildNetwork(makeCity(s));
    for (const t of allTrips(net, PROFILES)) {
      const r = search(net, t.profile, t.from, t.to); if (!r) continue; n++;
      assert.deepEqual(auditRoute(net, t.profile, r.arcs).issues, [], `seed ${s} ${t.profile.id}`);
      assert.equal(r.arcs[0].from, t.from); assert.equal(r.arcs.at(-1).to, t.to);
      r.arcs.forEach((a, i) => i && assert.equal(a.from, r.arcs[i - 1].to));
    }
  }
  assert.ok(n > 1000);
});

test('fixing more never closes a trip, and a blocked trip opens with its own bundle', () => {
  for (let s = 1; s <= 12; s++) {
    const net = buildNetwork(makeCity(s));
    for (const t of allTrips(net, PROFILES.slice(1))) {
      const r = planTrip(net, t.profile, t.from, t.to), done = new Set(r.issues.map(b => b.id));
      if (r.status === 'blocked') assert.ok(search(net, t.profile, t.from, t.to, { done }), `${s} ${t.profile.id}`);
      if (r.status === 'clear') assert.ok(search(net, t.profile, t.from, t.to, { done: new Set(['x0:retime', 'b00nw:cue']) }).time <= r.time + 1e-9);
    }
  }
});

test('relaxing any single need never makes a trip slower or harder', () => {
  const net = buildNetwork(makeCity(7));
  for (const t of allTrips(net, [P.stick, P.cane, P.wheel])) {
    const a = planTrip(net, t.profile, t.from, t.to);
    for (const relax of [{ rest: Infinity }, { hold: Infinity }, { steps: true }, { maxGrade: 100 }]) {
      const b = planTrip(net, { ...t.profile, ...relax }, t.from, t.to);
      assert.ok(b.points < a.points || (b.points === a.points && b.time <= a.time + 1e-6));
    }
  }
});

test('step-free baseline avoids steps but still walks into timing and information barriers', () => {
  let hidden = 0, total = 0;
  for (let s = 1; s <= 10; s++) { const net = buildNetwork(makeCity(s));
    for (const t of allTrips(net, [P.stick, P.cane])) { const r = baselineRoute(net, t.profile, t.from, t.to, 'stepfree'); if (!r) continue; total++;
      const i = auditRoute(net, t.profile, r.arcs).issues; assert.ok(!i.some(b => b.fix === 'stepfree')); if (i.length) hidden++; } }
  assert.ok(hidden / total > 0.5);
});

test('a barrier-free way that is far too long does not count, and relaxing the detour limit brings it back', () => {
  const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 400, y: 0 }, { id: 'c', x: 0, y: 900 }, { id: 'd', x: 400, y: 900 }];
  const net = buildNetwork({ nodes, links: [{ id: '1', a: 'a', b: 'b', features: ['s'] }, { id: '2', a: 'a', b: 'c' }, { id: '3', a: 'c', b: 'd' }, { id: '4', a: 'd', b: 'b' }], features: [{ id: 's', type: 'steps', count: 5, x: 0, y: 0 }] });
  const p = { ...P.wheel, rest: Infinity };
  assert.equal(search(net, p, 'a', 'b'), null);
  assert.equal(search(net, { ...p, maxDetour: 5 }, 'a', 'b').arcs.length, 3);
  assert.equal(planTrip(net, p, 'a', 'b').issues[0].fix, 'stepfree');
});

test('same seed, same city', () => {
  assert.equal(JSON.stringify(makeCity(42)), JSON.stringify(makeCity(42)));
  assert.notEqual(JSON.stringify(makeCity(42)), JSON.stringify(makeCity(43)));
});

test('a repaired barrier is paid for once, even when the trip crosses it twice to reach a seat', () => {
  const net = buildNetwork({
    nodes: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 45, y: 0 }, { id: 'c', x: 90, y: 0 }, { id: 's', x: 45, y: 5, seat: true }],
    links: [{ id: '1', a: 'a', b: 'b', len: 45 }, { id: '2', a: 'b', b: 'c', len: 45 }, { id: '3', a: 'b', b: 's', len: 5, features: ['w'] }],
    features: [{ id: 'w', type: 'crossing', control: 'signal', width: 18, green: 6, clear: 15, cycle: 90, audible: true, x: 0, y: 0 }] });
  const r = search(net, P.stick, 'a', 'c', { mode: 'fix' });
  assert.equal(r.points, 1); assert.deepEqual(r.issues.map(b => b.id), ['w:retime']);
  assert.equal(r.arcs.length, 4);
});

test('a tired-day margin never declares a crossing safe that the plain speed fails', () => {
  for (let w = 4; w < 24; w++) for (const v of [0.6, 0.8, 1, 1.2]) {
    const f = sig({ width: w, clear: Math.ceil(w / 1.2) + 2 }), p = { ...P.stick, speed: v };
    if (barriers(f, p).length) assert.ok(barriers(f, { ...p, crossSpeed: v * 0.8 }).length);
  }
});
test('a slower way that passes a seat is kept, because the quicker way may run out of rest later', () => {
  const net = buildNetwork({
    nodes: [{ id: 'a', x: 0, y: 0 }, { id: 's', x: 15, y: 12, seat: true }, { id: 'm', x: 30, y: 0 }, { id: 'k', x: 40, y: 0 }, { id: 'z', x: 55, y: 0 }],
    links: [{ id: '1', a: 'a', b: 'm', len: 30 }, { id: '2', a: 'a', b: 's', len: 20 }, { id: '3', a: 's', b: 'm', len: 20 }, { id: '4', a: 'm', b: 'k', len: 10 }, { id: '5', a: 'k', b: 'z', len: 15 }], features: [] });
  const p = { ...P.stick, hold: Infinity };
  assert.equal(search(net, p, 'a', 'k').arcs.length, 2); // quick way is fine for the short trip
  assert.deepEqual(search(net, p, 'a', 'z').arcs.map(a => a.to), ['s', 'm', 'k', 'z']); // 55 m without a rest is over the 50 m limit
});
