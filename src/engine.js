// CrossCue engine: needs, barriers, trip search and fix planning.
// No dependencies. Runs unchanged in Node (tests, experiments) and in the browser.
//
// A trip is checked against what a person needs, not against a diagnosis:
//   - physical limits   steps, kerbs, slope, clear width
//   - time              can they finish crossing inside green + clearance?
//   - information       can they perceive the signal, the kerb edge, the turn?
//   - reserves          metres since the last seat, turns since the last usable cue
//
// Every need resolves to pass / fail / unknown. Unknown is never treated as pass.

export const EFFORT = {
  retime: 1, cue: 1, audible: 2, tactile: 2, seat: 2, kerb: 3,
  widen: 6, signal: 12, regrade: 15, stepfree: 20, lift: 8,
};
export const CHECK_COST = 1;
export const START_DELAY_S = 2;    // seconds to notice green and step off (assumption)
export const DESIGN_SPEED = 1.2;   // m/s, Traffic Signs Manual ch. 6, 11.7.1
export const MIN_GREEN_S = 6;      // s, Traffic Signs Manual ch. 6, table 11-1, period 4 lower bound
export const TURN_DEG = 35;
export const MAX_DETOUR = 2;       // a route counts only within 2x the quickest time (assumption, adjustable)
const DETOUR_FLOOR_S = 180;        // short trips may always run three minutes over
const LIFT_WAIT_S = 45, INF = Infinity;

export const PROFILES = [
  { id: 'none', name: 'No specific needs', short: 'Baseline',
    speed: 1.2, rest: INF, hold: INF, steps: true, raisedKerb: true, maxGrade: 100, minWidth: 0.6,
    channels: ['text', 'symbol', 'landmark'], nonVisual: false, unsignalled: INF },
  { id: 'stick', name: 'Walks slowly with a stick', short: 'Stick',
    speed: 0.8, rest: 50, hold: INF, steps: false, raisedKerb: true, maxGrade: 5, minWidth: 0.9,
    channels: ['text', 'symbol', 'landmark'], nonVisual: false, unsignalled: INF },
  { id: 'wheel', name: 'Uses a wheelchair', short: 'Wheelchair',
    speed: 1.0, rest: 150, hold: INF, steps: false, raisedKerb: false, maxGrade: 5, minWidth: 1.2,
    channels: ['text', 'symbol', 'landmark'], nonVisual: false, unsignalled: INF },
  { id: 'cane', name: 'Blind, uses a long cane', short: 'Long cane',
    speed: 1.0, rest: 150, hold: 2, steps: true, raisedKerb: true, maxGrade: 100, minWidth: 0.9,
    channels: ['audio', 'tactile'], nonVisual: true, unsignalled: 7 },
  { id: 'onestep', name: 'Follows one step at a time', short: 'One step',
    speed: 1.0, rest: INF, hold: 1, steps: true, raisedKerb: true, maxGrade: 100, minWidth: 0.6,
    channels: ['symbol', 'landmark'], nonVisual: false, unsignalled: 9 },
  { id: 'nontext', name: 'Cannot read the local signs', short: 'No text',
    speed: 1.2, rest: INF, hold: 2, steps: true, raisedKerb: true, maxGrade: 100, minWidth: 0.6,
    channels: ['symbol', 'landmark'], nonVisual: false, unsignalled: INF },
];

/** Seconds a person needs, and seconds the crossing gives them. */
export function crossingTime(f, speed) {
  const assumed = f.green == null;
  const green = assumed ? MIN_GREEN_S : f.green;
  const clear = f.clear == null ? Math.ceil(f.width / DESIGN_SPEED) : f.clear;
  const need = START_DELAY_S + f.width / speed;
  return { need, have: green + clear, green, clear, assumed, margin: green + clear - need };
}

/** Clearance (s) that makes a crossing long enough for `speed`. */
export const retimedClearance = (f, speed) =>
  Math.ceil(START_DELAY_S + f.width / speed - (f.green ?? MIN_GREEN_S));

/** What stops this person at this feature. [] means pass. */
export function barriers(f, p) {
  const out = [];
  const add = (fix, status, why) => out.push({
    id: `${f.id}:${fix}`, fix, status, why, feature: f.id, x: f.x, y: f.y, place: f.place || '',
    effort: status === 'unknown' ? CHECK_COST : EFFORT[fix],
  });
  const tri = (v, bad, fix, why) => {
    if (v == null) add(fix, 'unknown', why); else if (v === bad) add(fix, 'fail', why);
  };
  switch (f.type) {
    case 'crossing':
      if (f.control === 'signal') {
        if (p.nonVisual) tri(f.audible, false, 'audible', 'no sound or rotating cone to say it is green');
        const t = crossingTime(f, p.crossSpeed ?? p.speed);  // crossSpeed carries an optional tired-day margin
        if (t.margin < 0) add('retime', t.assumed ? 'unknown' : 'fail',
          `needs ${t.need.toFixed(0)} s to cross, gets ${t.have.toFixed(0)} s`);
      } else if (f.width > p.unsignalled) {
        if (f.control == null) add('signal', 'unknown', 'crossing type not recorded');
        else add('signal', 'fail', `${f.width.toFixed(0)} m of traffic with no signal`);
      }
      break;
    case 'kerb':
      if (!p.raisedKerb) tri(f.kerb == null ? null : f.kerb === 'raised', true, 'kerb', 'raised kerb');
      if (p.nonVisual && f.kerb !== 'raised') tri(f.tactile, false, 'tactile', 'no tactile paving at the kerb edge');
      break;
    case 'steps': if (!p.steps) add('stepfree', 'fail', f.count ? `${f.count} steps` : 'steps'); break;
    case 'lift': tri(f.working, false, 'lift', 'lift out of service'); break;
    case 'grade': if (f.pct > p.maxGrade) add('regrade', 'fail', `slope of ${f.pct}%`); break;
    case 'width': if (f.m < p.minWidth) add('widen', 'fail', `only ${f.m} m wide`); break;
  }
  return out;
}

/** Index a plain {nodes, links, features, complete} network for searching. */
export function buildNetwork(raw) {
  const nodes = new Map(raw.nodes.map(n => [n.id, n]));
  const features = new Map(raw.features.map(f => [f.id, f]));
  const adj = new Map(raw.nodes.map(n => [n.id, []]));
  const links = raw.links.map((l, i) => {
    const pts = l.pts || [[nodes.get(l.a).x, nodes.get(l.a).y], [nodes.get(l.b).x, nodes.get(l.b).y]];
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    const L = { ...l, i, pts, len: l.len ?? len, features: (l.features || []).map(id => features.get(id)) };
    return L;
  });
  const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  for (const l of links) {
    const n = l.pts.length;
    l.arcs = [
      { l, d: 2 * l.i, from: l.a, to: l.b, out: ang(l.pts[0], l.pts[1]), in: ang(l.pts[n - 2], l.pts[n - 1]) },
      { l, d: 2 * l.i + 1, from: l.b, to: l.a, out: ang(l.pts[n - 1], l.pts[n - 2]), in: ang(l.pts[1], l.pts[0]) },
    ];
    adj.get(l.a).push(l.arcs[0]); adj.get(l.b).push(l.arcs[1]);
  }
  return { ...raw, nodes, features, links, adj, complete: { rest: true, cue: true, ...raw.complete } };
}

export function turnAngle(prev, next) {
  let d = (next.out - prev.in) * 180 / Math.PI;
  while (d > 180) d -= 360; while (d <= -180) d += 360;
  return d;
}
/** A turn only needs a cue where there is a real choice. */
export const isTurn = (net, prev, next) =>
  net.adj.get(next.from).length >= 3 && Math.abs(turnAngle(prev, next)) > TURN_DEG;

export const cueUsable = (n, p) => !!n.cues && n.cues.some(c => p.channels.includes(c));

/** Travel time in seconds, including expected signal and lift waits. */
export function linkTime(l, p) {
  let t = l.len / p.speed;
  for (const f of l.features) {
    if (f.type === 'crossing' && f.control === 'signal') {
      const c = f.cycle || 90, g = f.green ?? MIN_GREEN_S;
      t += (c - g) ** 2 / (2 * c);           // expected wait for a uniformly random arrival
    } else if (f.type === 'crossing') t += f.control === 'zebra' ? 3 : 6;
    else if (f.type === 'lift') t += LIFT_WAIT_S;
    else if (f.type === 'steps') t += l.len / p.speed; // stairs taken at about half speed
  }
  return t;
}

/** Quickest seconds from every node to `to`, ignoring needs. Cached per walking speed. */
const potentials = new WeakMap();
function quickestTo(net, p, to) {
  if (!potentials.has(net)) potentials.set(net, new Map());
  const cache = potentials.get(net), key = `${p.speed}|${to}`;
  if (cache.has(key)) return cache.get(key);
  const d = new Map([[to, 0]]), heap = new Heap(); heap.push({ pts: 0, cost: 0, n: to });
  while (heap.size) {
    const { cost, n } = heap.pop(); if (cost > d.get(n)) continue;
    for (const a of net.adj.get(n)) { const c = cost + linkTime(a.l, p); if (c < (d.get(a.to) ?? INF)) { d.set(a.to, c); heap.push({ pts: 0, cost: c, n: a.to }); } }
  }
  cache.set(key, d); return d;
}
/** Longest time this person's trip may take and still count as usable. */
export function timeLimit(net, p, from, to) {
  const q = quickestTo(net, p, to).get(from) ?? INF, k = p.maxDetour ?? MAX_DETOUR;
  return Math.max(q * k, q + (p.detourFloor ?? DETOUR_FLOOR_S));
}

class Heap {
  constructor() { this.a = []; }
  static lt(x, y) { return x.pts !== y.pts ? x.pts < y.pts : x.cost < y.cost; }
  push(v) {
    const a = this.a; let i = a.length; a.push(v);
    while (i) { const j = (i - 1) >> 1; if (!Heap.lt(a[i], a[j])) break; [a[i], a[j]] = [a[j], a[i]]; i = j; }
  }
  pop() {
    const a = this.a, top = a[0], v = a.pop();
    if (a.length) {
      a[0] = v; let i = 0;
      for (;;) {
        let j = 2 * i + 1; if (j >= a.length) break;
        if (j + 1 < a.length && Heap.lt(a[j + 1], a[j])) j++;
        if (!Heap.lt(a[j], a[i])) break;
        [a[i], a[j]] = [a[j], a[i]]; i = j;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

const subset = (a, b) => { // sorted arrays
  if (a.length > b.length) return false;
  let j = 0;
  for (const x of a) { while (j < b.length && b[j] < x) j++; if (b[j] !== x) return false; j++; }
  return true;
};

const PREFER = { time: () => 0, turns: (l, turn) => (turn ? 45 : 0), crossings: l => (l.features.some(f => f.type === 'crossing') ? 90 : 0) };

/**
 * Label-setting search over (arc, seat reserve, cue reserve, set of barriers used).
 * mode 'clear'  no barrier and no unknown allowed
 * mode 'check'  unknowns allowed; fewest things to check first, then quickest
 * mode 'fix'    failures allowed too; least total effort first, then quickest
 * `done` is a Set of barrier ids already fixed or checked.
 * Routes longer than timeLimit() are not considered: a barrier-free way three times as long is not a usable answer.
 *
 * A barrier is paid for once per trip. With `exact`, labels are only discarded when their barrier set is a
 * superset of the winner's, which is provably optimal but slow. The default compares total effort instead; it can
 * differ only when the best trip crosses the same repaired barrier twice. tests/ measures how often that happens.
 */
export function search(net, p, from, to, { mode = 'clear', done = new Set(), prefer = 'time', exact = false, maxLabels = 400000 } = {}) {
  if (from === to) return null;
  const extra = PREFER[prefer], left = quickestTo(net, p, to), limit = timeLimit(net, p, from, to) + 1e-6;
  const memo = new Map();
  const info = l => {
    let v = memo.get(l.i);
    if (!v) {
      const need = [];
      let ok = true;
      for (const f of l.features) for (const b of barriers(f, p)) {
        if (done.has(b.id)) continue;
        if (mode === 'clear' || (mode === 'check' && b.status === 'fail')) { ok = false; break; }
        need.push(b);
      }
      memo.set(l.i, v = { ok, need, time: linkTime(l, p) });
    }
    return v;
  };
  const reserveStatus = kind => (net.complete[kind] ? 'fail' : 'unknown');
  const nodeBarrier = (kind, n) => {
    const st = kind === 'seat' && n.noSeat ? 'fail' : reserveStatus(kind === 'seat' ? 'rest' : 'cue'); // noSeat: someone looked and there is none
    return { id: `${n.id}:${kind}`, fix: kind, status: st, node: n.id, x: n.x, y: n.y, place: n.name || '',
      why: kind === 'seat' ? `more than ${p.rest} m without a place to rest` : 'a turn with no cue this person can use',
      effort: st === 'unknown' ? CHECK_COST : EFFORT[kind] };
  };
  const allowed = b => done.has(b.id) || (mode === 'fix') || (mode === 'check' && b.status === 'unknown');

  const labels = new Map(), heap = new Heap();
  let made = 0;
  const seatAt = n => n.seat || done.has(`${n.id}:seat`);
  const cueAt = n => cueUsable(n, p) || done.has(`${n.id}:cue`);
  const useCue = p.hold !== INF && net.complete.cue !== 'skip';

  const expand = L => {
    const at = L ? L.arc.to : from, n = net.nodes.get(at);
    const seat = seatAt(n), cue = useCue && cueAt(n);
    for (const arc of net.adj.get(at)) {
      const l = arc.l, v = info(l);
      if (!v.ok || l.len > p.rest) continue;
      const time = (L ? L.time : 0) + v.time;
      if (time + (left.get(arc.to) ?? INF) > limit) continue; // too long a way round
      const turn = L ? isTurn(net, L.arc, arc) : false;
      let rest = seat || !L ? 0 : L.rest, hold = L ? L.hold : 0;
      const add = v.need.slice();
      if (useCue) {
        if (cue) hold = 0;
        else if (turn && ++hold > p.hold) {
          const b = nodeBarrier('cue', n); if (!allowed(b)) continue; add.push(b); hold = 0;
        }
      }
      if (p.rest !== INF) {
        if (rest + l.len > p.rest) { const b = nodeBarrier('seat', n); if (!allowed(b)) continue; add.push(b); rest = 0; }
        rest += l.len;
      } else rest = 0;
      let ids = L ? L.ids : [], pts = L ? L.pts : 0, used = L ? L.used : null;
      for (const b of add) if (!done.has(b.id) && !ids.includes(b.id)) {
        ids = [...ids, b.id].sort(); pts += b.effort; used = { b, prev: used };
      }
      const cost = (L ? L.cost : 0) + v.time + extra(l, turn);
      const N = { arc, rest, hold, ids, pts, cost, used, prev: L, time };
      const bag = labels.get(arc.d) || []; if (!bag.length) labels.set(arc.d, bag);
      if (bag.some(M => M.pts <= pts && M.cost <= cost && M.time <= time && M.rest <= rest && M.hold <= hold && (!exact || subset(M.ids, ids)))) continue;
      for (let i = bag.length - 1; i >= 0; i--) {
        const M = bag[i];
        if (pts <= M.pts && cost <= M.cost && time <= M.time && rest <= M.rest && hold <= M.hold && (!exact || subset(ids, M.ids))) { M.dead = true; bag.splice(i, 1); }
      }
      bag.push(N); heap.push(N); made++;
    }
  };
  expand(null);
  while (heap.size) {
    const L = heap.pop();
    if (L.dead) continue;
    if (L.arc.to === to) {
      const arcs = []; for (let q = L; q; q = q.prev) arcs.unshift(q.arc);
      const issues = []; for (let u = L.used; u; u = u.prev) issues.unshift(u.b);
      return { arcs, issues, points: L.pts, time: L.time, length: arcs.reduce((s, a) => s + a.l.len, 0), labels: made };
    }
    if (made > maxLabels) return { overflow: true, labels: made };
    expand(L);
  }
  return null;
}

/** Full three-way answer: 'clear', 'check' or 'blocked' (with the cheapest set of fixes). */
export function planTrip(net, p, from, to, opt = {}) {
  for (const [mode, status] of [['clear', 'clear'], ['check', 'check'], ['fix', 'blocked']]) {
    const r = search(net, p, from, to, { ...opt, mode });
    if (r && !r.overflow) return { status, ...r };
  }
  return { status: 'none', arcs: [], issues: [], points: INF, time: INF, length: INF };
}

/** Comparison routers. 'shortest' ignores needs; 'stepfree' avoids steps, raised kerbs, steep and narrow links. */
export function baselineRoute(net, p, from, to, kind) {
  const dist = new Map([[from, 0]]), prev = new Map(), heap = new Heap();
  heap.push({ pts: 0, cost: 0, n: from });
  while (heap.size) {
    const { cost, n } = heap.pop();
    if (cost > dist.get(n)) continue;
    if (n === to) {
      const arcs = []; for (let q = to; q !== from;) { const a = prev.get(q); arcs.unshift(a); q = a.from; }
      return { arcs, time: arcs.reduce((s, a) => s + linkTime(a.l, p), 0), length: arcs.reduce((s, a) => s + a.l.len, 0) };
    }
    for (const a of net.adj.get(n)) {
      if (kind === 'stepfree' && a.l.features.some(f =>
        barriers(f, p).some(b => b.status === 'fail' && ['stepfree', 'kerb', 'regrade', 'widen', 'lift'].includes(b.fix)))) continue;
      const c = cost + a.l.len;
      if (c < (dist.get(a.to) ?? INF)) { dist.set(a.to, c); prev.set(a.to, a); heap.push({ pts: 0, cost: c, n: a.to }); }
    }
  }
  return null;
}

/** Walk a fixed route and list everything that would stop this person on it. */
export function auditRoute(net, p, arcs, done = new Set()) {
  const issues = [], steps = []; let rest = 0, hold = 0;
  const seen = new Set();
  const put = b => { if (!done.has(b.id) && !seen.has(b.id)) { seen.add(b.id); issues.push(b); } };
  arcs.forEach((a, i) => {
    const n = net.nodes.get(a.from), prev = arcs[i - 1];
    const seat = n.seat || done.has(`${n.id}:seat`);
    if (seat) rest = 0;
    const turn = prev ? isTurn(net, prev, a) : false;
    const cue = cueUsable(n, p) || done.has(`${n.id}:cue`);
    if (net.complete.cue !== 'skip') {
      if (cue) hold = 0;
      else if (turn && ++hold > p.hold) {
        put({ id: `${n.id}:cue`, fix: 'cue', status: net.complete.cue ? 'fail' : 'unknown', x: n.x, y: n.y, node: n.id, place: n.name || '', why: 'a turn with no cue this person can use', effort: EFFORT.cue });
        hold = 0;
      }
    }
    if (rest + a.l.len > p.rest && i) {
      put({ id: `${n.id}:seat`, fix: 'seat', status: net.complete.rest || n.noSeat ? 'fail' : 'unknown', x: n.x, y: n.y, node: n.id, place: n.name || '', why: `more than ${p.rest} m without a place to rest`, effort: net.complete.rest || n.noSeat ? EFFORT.seat : CHECK_COST });
      rest = 0;
    }
    const restStart = rest;
    rest += a.l.len;
    for (const f of a.l.features) for (const b of barriers(f, p)) put(b);
    steps.push({ arc: a, turn, angle: prev ? turnAngle(prev, a) : 0, cue, seat, restStart, restEnd: rest, hold });
  });
  return { issues, steps };
}

/* ------------------------------------------------------------------ */
/* City side: choose fixes for many trips at once                      */
/* ------------------------------------------------------------------ */

export const tripKey = t => `${t.profile.id}|${t.from}|${t.to}`;
const isOpen = (net, t, done) => !!search(net, t.profile, t.from, t.to, { mode: 'clear', done });
const w = t => t.weight ?? 1;

/** Every fix or check that could matter to any of these profiles. */
export function candidateFixes(net, profiles) {
  const m = new Map();
  for (const p of profiles) {
    for (const f of net.features.values()) for (const b of barriers(f, p)) if (!m.has(b.id)) m.set(b.id, b);
    for (const n of net.nodes.values()) {
      const known = net.complete.rest || n.noSeat; // where seats are not mapped, a site check is the first step and costs the same for every method
      if (p.rest !== INF && !n.seat) m.set(`${n.id}:seat`, { id: `${n.id}:seat`, fix: 'seat', status: known ? 'fail' : 'unknown', effort: known ? EFFORT.seat : CHECK_COST, x: n.x, y: n.y, node: n.id, place: n.name || '' });
      if (p.hold !== INF && net.complete.cue !== 'skip' && !cueUsable(n, p) && net.adj.get(n.id).length >= 3)
        m.set(`${n.id}:cue`, { id: `${n.id}:cue`, fix: 'cue', status: 'fail', effort: EFFORT.cue, x: n.x, y: n.y, node: n.id, place: n.name || '' });
    }
  }
  return m;
}

/**
 * Bundle planner. Each blocked trip names its own cheapest complete bundle; the planner
 * repeatedly buys the bundle that opens the most trips per point of new effort.
 * With `fair`, each round first looks for an affordable bundle for the group with the lowest share of open trips.
 */
export function planBundles(net, trips, budget, { fair = false } = {}) {
  const done = new Set(), picked = [], curve = [[0, 0]];
  let spent = 0, open = 0, blocked = [];
  for (const t of trips) { if (isOpen(net, t, done)) open += w(t); else blocked.push(t); }
  curve[0][1] = open;
  const base = open;
  while (blocked.length) {
    const bundles = new Map(), need = [];
    for (const t of blocked) {
      const r = search(net, t.profile, t.from, t.to, { mode: 'fix', done });
      if (!r || r.overflow) { need.push(null); continue; }
      need.push(r.issues.map(b => b.id).sort());
      bundles.set(need.at(-1).join(), r.issues);
    }
    const list = [...bundles.values()];
    const score = (items) => {
      const ids = items.map(b => b.id).sort(), cost = items.reduce((s, b) => s + b.effort, 0);
      if (spent + cost > budget) return null;
      let gain = 0; need.forEach((n, i) => { if (n && subset(n, ids)) gain += w(blocked[i]); });
      return { items, cost, gain, rate: gain / cost };
    };
    let best = null;
    const better = (a, b) => !b || a.rate > b.rate + 1e-9 || (Math.abs(a.rate - b.rate) < 1e-9 && a.gain > b.gain);
    const pick = (l, of) => { for (const items of l) { const s = score(items); if (!s) continue; if (of) { s.rate = 0; const ids = items.map(b => b.id).sort(); need.forEach((n, i) => { if (n && blocked[i].profile.id === of && subset(n, ids)) s.rate += w(blocked[i]) / s.cost; }); } if (better(s, best)) best = s; } };
    if (fair) {
      const share = new Map(); for (const t of trips) { const e = share.get(t.profile.id) || share.set(t.profile.id, [0, 0]).get(t.profile.id); e[1] += w(t); if (!blocked.includes(t)) e[0] += w(t); }
      for (const [g] of [...share].filter(([, [o, n]]) => o < n).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])) {
        pick([...new Set(blocked.flatMap((t, i) => (t.profile.id === g && need[i] ? [need[i].join()] : [])))].map(k => bundles.get(k)), g); if (best) break;
      }
    } else pick(list);
    if (!best) break;
    best.items.forEach(b => done.add(b.id)); spent += best.cost;
    const still = [], opened = [];
    for (const t of blocked) if (isOpen(net, t, done)) { open += w(t); opened.push(t); } else still.push(t);
    blocked = still;
    picked.push({ items: best.items, cost: best.cost, opened, spent, open });
    curve.push([spent, open]);
  }
  return { picked, curve, spent, open, base, done, blocked };
}

/** Comparison strategies that buy one fix at a time. `rank(b, state)` returns a score; highest goes first. */
export function planSingles(net, trips, budget, strategy, rng = Math.random) {
  const profiles = [...new Map(trips.map(t => [t.profile.id, t.profile])).values()];
  const cand = candidateFixes(net, profiles), done = new Set();
  const affects = new Map(profiles.map(p => [p.id, candidateFixes(net, [p])]));
  // Exposure: how many trips would meet this barrier on their plain shortest route.
  const hits = new Map();
  for (const t of trips) {
    const r = baselineRoute(net, t.profile, t.from, t.to, 'shortest');
    if (r) for (const b of auditRoute(net, t.profile, r.arcs).issues) {
      hits.set(b.id, (hits.get(b.id) || 0) + w(t)); if (!cand.has(b.id)) cand.set(b.id, b);
    }
  }
  let list = [...cand.values()].filter(b => strategy === 'random' || hits.has(b.id));
  if (strategy === 'random') for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  if (strategy === 'cheapest') list.sort((a, b) => a.effort - b.effort || hits.get(b.id) - hits.get(a.id) || (a.id < b.id ? -1 : 1));
  if (strategy === 'busiest') list.sort((a, b) => hits.get(b.id) - hits.get(a.id) || a.effort - b.effort || (a.id < b.id ? -1 : 1));
  let open = 0, blocked = [];
  for (const t of trips) { if (isOpen(net, t, done)) open += w(t); else blocked.push(t); }
  const curve = [[0, open]]; let spent = 0;
  const buy = b => {
    done.add(b.id); spent += b.effort;
    const still = []; for (const t of blocked) if (affects.get(t.profile.id).has(b.id) && isOpen(net, t, done)) open += w(t); else still.push(t);
    blocked = still; curve.push([spent, open]);
  };
  if (strategy === 'marginal') {
    // One-step lookahead: buys the single fix that opens the most trips right now; stops when none does.
    for (;;) {
      let best = null;
      // A single fix can only open a trip whose cheapest complete bundle costs no more than that fix.
      const least = new Map(blocked.map(t => [t, search(net, t.profile, t.from, t.to, { mode: 'fix', done })?.points ?? INF]));
      for (const b of cand.values()) {
        if (done.has(b.id) || spent + b.effort > budget) continue;
        const d2 = new Set(done).add(b.id); let g = 0;
        const helps = new Set(profiles.filter(p => affects.get(p.id).has(b.id)).map(p => p.id));
        for (const t of blocked) if (helps.has(t.profile.id) && least.get(t) <= b.effort && isOpen(net, t, d2)) g += w(t);
        if (g && (!best || g / b.effort > best.r)) best = { b, r: g / b.effort };
      }
      if (!best) break; buy(best.b);
    }
  } else for (const b of list) if (spent + b.effort <= budget) buy(b);
  return { curve, spent, open, done, blocked };
}

export const openAt = (curve, budget) => { let v = curve[0][1]; for (const [s, o] of curve) if (s <= budget) v = Math.max(v, o); return v; };
