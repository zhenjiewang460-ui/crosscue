// Independent brute-force checker. Shares only barriers()/linkTime()/geometry with the engine;
// the search itself is written differently: every exact state is kept, nothing is pruned by dominance.
import { barriers, linkTime, isTurn, cueUsable, buildNetwork, EFFORT } from '../src/engine.js';
import { rng } from '../src/city.js';

export function bruteReach(net, p, from, to, done) {
  const best = new Map(), queue = [];
  const linkOk = l => l.features.every(f => barriers(f, p).every(b => done.has(b.id)));
  const go = (prev, at, rest, hold, t) => {
    const n = net.nodes.get(at);
    const seat = !prev || n.seat || done.has(`${at}:seat`), cue = cueUsable(n, p) || done.has(`${at}:cue`);
    for (const a of net.adj.get(at)) {
      if (!linkOk(a.l)) continue;
      let h = hold; if (cue) h = 0; else if (prev && isTurn(net, prev, a)) h++;
      if (p.hold === Infinity) h = 0; else if (h > p.hold) continue;
      let r = (seat ? 0 : rest) + a.l.len; if (r > p.rest) continue; if (p.rest === Infinity) r = 0;
      const nt = t + linkTime(a.l, p), key = `${a.d}|${r.toFixed(6)}|${h}`;
      if ((best.get(key) ?? Infinity) <= nt + 1e-9) continue;
      best.set(key, nt); queue.push([a, r, h, nt]);
    }
  };
  go(null, from, 0, 0, 0);
  // own detour limit: plain relaxation over nodes, twice the quickest time or three minutes over
  const q = new Map([[from, 0]]); for (let k = 0; k < net.nodes.size; k++) for (const l of net.links) for (const [u, v] of [[l.a, l.b], [l.b, l.a]]) q.set(v, Math.min(q.get(v) ?? Infinity, (q.get(u) ?? Infinity) + linkTime(l, p)));
  const cap = Math.max((p.maxDetour ?? 2) * q.get(to), q.get(to) + (p.detourFloor ?? 180)) + 1e-6;
  let win = Infinity;
  for (let i = 0; i < queue.length; i++) {
    const [a, r, h, t] = queue[i];
    if (best.get(`${a.d}|${r.toFixed(6)}|${h}`) < t - 1e-9) continue;
    if (a.to === to) { win = Math.min(win, t); continue; }
    go(a, a.to, r, h, t);
  }
  return win <= cap ? win : Infinity; // quickest time, Infinity when unreachable
}

/** Cheapest set of fixes that opens the trip, by trying every subset in order of cost. */
export function bruteFix(net, p, from, to, cap = 14) {
  const c = new Map();
  for (const f of net.features.values()) for (const b of barriers(f, p)) c.set(b.id, b.effort);
  for (const n of net.nodes.values()) {
    if (p.rest !== Infinity && !n.seat && n.id !== from && n.id !== to) c.set(`${n.id}:seat`, EFFORT.seat);
    if (p.hold !== Infinity && !cueUsable(n, p) && net.adj.get(n.id).length >= 3) c.set(`${n.id}:cue`, EFFORT.cue);
  }
  const items = [...c]; if (items.length > cap) return null;
  const sets = [];
  for (let m = 0; m < 1 << items.length; m++) { let s = 0; for (let i = 0; i < items.length; i++) if (m >> i & 1) s += items[i][1]; sets.push([s, m]); }
  sets.sort((a, b) => a[0] - b[0]);
  for (const [s, m] of sets) if (bruteReach(net, p, from, to, new Set(items.filter((_, i) => m >> i & 1).map(x => x[0]))) < Infinity) return s;
  return Infinity;
}

/** Small random network: 5-7 nodes, mixed barriers, seats and cues. */
export function tinyNetwork(seed, hard = false) {
  const R = rng(seed), P = q => R() < q, k = 5 + Math.floor(R() * 3), nodes = [], links = [], features = [];
  for (let i = 0; i < k; i++) nodes.push({ id: `n${i}`, x: Math.floor(R() * 90), y: Math.floor(R() * 90), seat: P(0.25), cues: P(hard ? 0.55 : 0.35) ? ['symbol', 'tactile'] : [] });
  const add = (i, j) => {
    const id = `L${links.length}`, fs = [], F = f => { features.push({ id: `f${features.length}`, x: 0, y: 0, ...f }); fs.push(features.at(-1).id); };
    if (P(hard ? 0.7 : 0.4)) {
      const width = 5 + Math.floor(R() * 14);
      F({ type: 'crossing', control: P(0.7) ? 'signal' : 'none', width, green: 6, clear: Math.ceil(width / 1.2), cycle: 90, audible: P(hard ? 0.3 : 0.5) });
      if (P(hard ? 0.85 : 0.5)) F({ type: 'kerb', kerb: P(0.3) ? 'raised' : 'flush', tactile: P(hard ? 0.35 : 0.6) });
    } else if (P(0.12)) F({ type: 'steps', count: 9 });
    links.push({ id, a: `n${i}`, b: `n${j}`, features: fs, len: 12 + Math.floor(R() * 33) });
  };
  for (let i = 1; i < k; i++) add(Math.floor(R() * i), i);
  for (let e = 0; e < 3; e++) { const i = Math.floor(R() * k), j = Math.floor(R() * k); if (i !== j) add(i, j); }
  return buildNetwork({ nodes, links, features });
}
