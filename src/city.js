// Seeded generator for simulated districts. Every value here is synthetic.
// Same seed, same city, on any machine.

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EW = ['Rope Walk', 'Tern Street', 'Saltmarket', 'Lantern Row', 'Quayside', 'Mast Lane'];
const NS = ['Gannet Street', 'Harbour Avenue', 'Pilot Street', 'Chandler Street', 'Beacon Road', 'Kelp Lane'];
const PLACES = ['Tram stop', 'Clinic', 'Library', 'Ferry pier', 'Market hall', 'School', 'Rail station', 'Job centre'];

export const DEMO_SEED = 29; // Tern Quay: picked from the first 80 seeds because it shows every kind of outcome

export const CITY_DEFAULTS = {
  cols: 5, rows: 4, maxLink: 42,
  pAudible: 0.45, pTactile: 0.68, pRaised: 0.16, pTight: 0.35, pMissingCrossing: 0.12,
  pSeat: 0.5, pCornerSeat: 0.4, pText: 0.3, pSymbol: 0.24, pLandmark: 0.26, pAudioCue: 0.1, pTactileCue: 0.24,
  pNarrow: 0.06,
};

export function makeCity(seed, opt = {}) {
  const o = { ...CITY_DEFAULTS, ...opt }, R = rng(seed), P = p => R() < p;
  const span = (a, b) => a + (b - a) * R();
  const phase = span(0, 6), phase2 = span(0, 6);
  const warp = ([x, y]) => [
    +(x + 15 * Math.sin(y / 120 + phase) + 0.07 * y).toFixed(2),
    +(y + 11 * Math.sin(x / 165 + phase2)).toFixed(2)];

  const avenue = 1 + Math.floor(R() * (o.cols - 2)), rail = 1;           // wide avenue column, rail cutting row
  const X = [], Y = []; let x = 0, y = 0;
  for (let c = 0; c < o.cols; c++) { const w = span(66, 112); X.push([x, x + w]); x += w + (c === avenue ? span(17, 21) : span(6, 9.5)) + 6; }
  for (let r = 0; r < o.rows; r++) { const h = span(50, 82); Y.push([y, y + h]); y += h + (r === rail ? 24 : r === 0 ? span(10, 13) : span(6, 9)) + 6; }

  const nodes = [], links = [], features = [], blocks = [], streets = [];
  const N = (id, p, extra = {}) => { const [a, b] = warp(p); nodes.push({ id, x: a, y: b, raw: p, ...extra }); return id; };
  const nsName = c => NS[c % NS.length], ewName = r => (r === rail ? 'the rail cutting' : EW[r % EW.length]);
  const cueSet = () => {
    const c = [];
    if (P(o.pText)) c.push('text'); if (P(o.pSymbol)) c.push('symbol'); if (P(o.pLandmark)) c.push('landmark');
    if (P(o.pAudioCue)) c.push('audio'); if (P(o.pTactileCue)) c.push('tactile');
    return c;
  };
  const near = (c, r) => (r < o.rows - 1 ? ewName(r) : r > 0 ? EW[(r + 1) % EW.length] : ewName(0));
  const place = (c, r, side) => {
    const col = side.includes('w') ? c - 1 : c, row = side.includes('n') ? r - 1 : r;
    const a = col < 0 ? 'West Parade' : col >= o.cols - 1 ? 'East Parade' : nsName(col);
    const b = row < 0 ? 'North Bank' : row >= o.rows - 1 ? 'South Bank' : ewName(row);
    return `${a} / ${b}`;
  };
  const F = f => { features.push(f); return f.id; };
  const link = (a, b, feats = [], kind = 'footway', name = '') => links.push({ id: `L${links.length}`, a, b, features: feats, kind, name });
  const get = id => nodes.find(n => n.id === id);

  // Blocks, with a footway on all four sides
  for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols; c++) {
    const [x0, x1] = X[c], [y0, y1] = Y[r], m = 3, k = `b${c}${r}`;
    const corner = { nw: [x0 - m, y0 - m], ne: [x1 + m, y0 - m], se: [x1 + m, y1 + m], sw: [x0 - m, y1 + m] };
    for (const s in corner) N(`${k}${s}`, corner[s], { name: place(c, r, s), cues: cueSet(), seat: P(o.pCornerSeat) });
    const park = P(0.12);
    blocks.push({ id: k, c, r, park, box: [x0, y0, x1, y1], poly: ring(x0, y0, x1, y1).map(warp) });
    const sides = [['nw', 'ne', 'n'], ['ne', 'se', 'e'], ['se', 'sw', 's'], ['sw', 'nw', 'w']];
    for (const [a, b, s] of sides) {
      const A = corner[a], B = corner[b], L = Math.hypot(B[0] - A[0], B[1] - A[1]), parts = Math.ceil(L / o.maxLink) + (L / o.maxLink > 0.7 ? 1 : 0);
      const street = s === 'n' ? (r ? ewName(r - 1) : 'North Bank') : s === 's' ? (r < o.rows - 1 ? ewName(r) : 'South Bank')
        : s === 'w' ? (c ? nsName(c - 1) : 'West Parade') : (c < o.cols - 1 ? nsName(c) : 'East Parade');
      let prev = `${k}${a}`;
      for (let i = 1; i <= parts; i++) {
        const last = i === parts, id = last ? `${k}${b}` : `${k}${s}${i}`;
        const t = i / parts, pt = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
        if (!last) N(id, pt, { name: street, seat: P(park ? 0.7 : o.pSeat), cues: [] });
        const feats = [];
        if (P(o.pNarrow)) { const q = warp([pt[0] - (B[0] - A[0]) / parts / 2, pt[1] - (B[1] - A[1]) / parts / 2]); feats.push(F({ id: `${k}${s}${i}w`, type: 'width', m: +span(0.75, 1.15).toFixed(2), x: q[0], y: q[1], place: street })); }
        link(prev, id, feats, 'footway', street); prev = id;
      }
    }
    if (park) { // diagonal path through the green
      const mid = N(`${k}mid`, [(x0 + x1) / 2, (y0 + y1) / 2], { name: 'park path', seat: true, cues: ['landmark'] });
      const q1 = N(`${k}q1`, [(3 * x0 + x1) / 4, (3 * y0 + y1) / 4], { name: 'park path', cues: [] });
      const q2 = N(`${k}q2`, [(x0 + 3 * x1) / 4, (y0 + 3 * y1) / 4], { name: 'park path', cues: [] });
      link(`${k}nw`, q1, [], 'path', 'park path'); link(q1, mid, [], 'path', 'park path'); link(mid, q2, [], 'path', 'park path'); link(q2, `${k}se`, [], 'path', 'park path');
    }
  }

  // Crossings between facing corners
  let nx = 0;
  const crossing = (a, b, width, street, at, major) => {
    const A = get(a), B = get(b), id = `x${nx++}`, pl = `${street} at ${at}`;
    const mid = [(A.x + B.x) / 2, (A.y + B.y) / 2];
    const control = major || width > 10 ? 'signal' : P(0.35) ? 'signal' : P(0.4) ? 'zebra' : 'none';
    const f = { id, type: 'crossing', control, width: +width.toFixed(1), x: mid[0], y: mid[1], place: pl };
    if (control === 'signal') Object.assign(f, {
      green: 6 + Math.floor(R() * 4), clear: Math.ceil(width / 1.2) + (P(o.pTight) ? 0 : 2), cycle: major ? 100 : 80, audible: P(o.pAudible) });
    const kerb = (n, s) => {
      const t = Math.min(0.42, 3 / Math.max(6, Math.hypot(A.x - B.x, A.y - B.y))), q = s === 'a' ? A : B, z = s === 'a' ? B : A;
      return F({ id: `${id}${s}`, type: 'kerb', kerb: P(o.pRaised * (control === 'signal' ? 0.4 : 1.5)) ? 'raised' : P(0.5) ? 'flush' : 'lowered', tactile: P(o.pTactile), x: q.x + (z.x - q.x) * t, y: q.y + (z.y - q.y) * t, place: pl });
    };
    link(a, b, [kerb(A, 'a'), F(f), kerb(B, 'b')], 'crossing', street);
  };
  for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols - 1; c++) {      // across north-south streets
    const w = X[c + 1][0] - X[c][1] - 6;
    streets.push({ ns: true, name: nsName(c), w });
    for (const [s, t, row] of [['ne', 'nw', r - 1], ['se', 'sw', r]]) {
      const at = row < 0 ? 'North Bank' : row >= o.rows - 1 ? 'South Bank' : ewName(row);
      if (P(o.pMissingCrossing)) continue;
      crossing(`b${c}${r}${s}`, `b${c + 1}${r}${t}`, w, nsName(c), at, c === avenue);
    }
  }
  const bridgeCols = new Set(); // rail cutting: a few bridges only
  for (let r = 0; r < o.rows - 1; r++) for (let c = 0; c < o.cols; c++) {
    const w = Y[r + 1][0] - Y[r][1] - 6;
    for (const [s, t, col] of [['sw', 'nw', c - 1], ['se', 'ne', c]]) {
      const at = col < 0 ? 'West Parade' : col >= o.cols - 1 ? 'East Parade' : nsName(col);
      if (r !== rail) { if (!P(o.pMissingCrossing)) crossing(`b${c}${r}${s}`, `b${c}${r + 1}${t}`, w, ewName(r), at, r === 0); continue; }
      bridgeCols.add(`${c}${s}`);
    }
  }
  const spots = [...bridgeCols].filter((_, i) => i % 2 === 0), kinds = ['steps', 'lift', 'grade', 'steps', 'flat'];
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  spots.slice(0, 5).forEach((s, i) => {
    const c = +s[0], side = s.slice(1), a = `b${c}${rail}${side}`, b = `b${c}${rail + 1}${side === 'sw' ? 'nw' : 'ne'}`, A = get(a), B = get(b);
    const f = { id: `br${i}`, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
    const kind = kinds[i], nm = { steps: 'footbridge', lift: 'lift bridge', grade: 'road bridge', flat: 'level bridge' }[kind];
    if (kind === 'steps') Object.assign(f, { type: 'steps', count: 24 }); else if (kind === 'lift') Object.assign(f, { type: 'lift', working: P(0.75) });
    else Object.assign(f, { type: 'grade', pct: kind === 'grade' ? 7 : 2 });
    f.place = nm; link(a, b, [F(f)], 'bridge', nm);
  });

  // Destinations sit on block sides, spread across the district
  const order = blocks.filter(b => !b.park).map(b => b.id);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const places = [];
  const used = [];
  for (const b of order) {
    if (places.length >= Math.min(PLACES.length, o.places ?? 7)) break;
    const B = blocks.find(q => q.id === b);
    if (used.some(u => Math.abs(u.c - B.c) + Math.abs(u.r - B.r) < 2)) continue;
    const id = `${b}s1`; if (!get(id)) continue;
    used.push(B); B.place = PLACES[places.length];
    Object.assign(get(id), { name: B.place, seat: true, cues: ['text', 'symbol', 'landmark'] });
    places.push({ node: id, name: B.place });
  }
  const railBand = { y0: Y[rail][1] + 7, y1: Y[rail + 1][0] - 7, x0: -30, x1: X.at(-1)[1] + 30 };
  const band = []; for (let i = 0; i <= 24; i++) band.push(warp([railBand.x0 + (railBand.x1 - railBand.x0) * i / 24, railBand.y0]));
  for (let i = 24; i >= 0; i--) band.push(warp([railBand.x0 + (railBand.x1 - railBand.x0) * i / 24, railBand.y1]));
  // keep only what connects to the first destination
  const main = component(nodes, links, places[0]?.node ?? nodes[0].id);
  return {
    id: `sim-${seed}`, name: 'Tern Quay', simulated: true, seed,
    nodes: nodes.filter(n => main.has(n.id)).map(({ raw, ...n }) => n), links: links.filter(l => main.has(l.a)),
    features, places: places.filter(p => main.has(p.node)), complete: { rest: true, cue: true },
    drawing: { blocks, rail: band },
  };
}

function ring(x0, y0, x1, y1) {
  const p = [], k = 6;
  for (let i = 0; i < k; i++) p.push([x0 + (x1 - x0) * i / k, y0]);
  for (let i = 0; i < k; i++) p.push([x1, y0 + (y1 - y0) * i / k]);
  for (let i = 0; i < k; i++) p.push([x1 - (x1 - x0) * i / k, y1]);
  for (let i = 0; i < k; i++) p.push([x0, y1 - (y1 - y0) * i / k]);
  return p;
}

export function component(nodes, links, start) {
  const adj = new Map(nodes.map(n => [n.id, []]));
  for (const l of links) { adj.get(l.a).push(l.b); adj.get(l.b).push(l.a); }
  const seen = new Set([start]), q = [start];
  while (q.length) for (const m of adj.get(q.pop())) if (!seen.has(m)) { seen.add(m); q.push(m); }
  return seen;
}

/** All place pairs for all given profiles, one direction each. */
export function allTrips(city, profiles) {
  const t = [];
  for (const profile of profiles) for (let i = 0; i < city.places.length; i++) for (let j = i + 1; j < city.places.length; j++)
    t.push({ profile, from: city.places[i].node, to: city.places[j].node });
  return t;
}
