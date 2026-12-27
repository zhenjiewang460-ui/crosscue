// Converts the raw OpenStreetMap extract into a CrossCue network.
// Rule: a tag that is missing stays null. Nothing is guessed.
import fs from 'node:fs';
import { component } from '../src/city.js';

const raw = JSON.parse(fs.readFileSync('data/osm-raw-kingscross.json', 'utf8'));
const N = new Map(), ways = [], rels = [];
for (const e of raw.elements) {
  if (e.type === 'node') N.set(e.id, { ...N.get(e.id), ...e, tags: e.tags || N.get(e.id)?.tags || {} });
  else if (e.type === 'way') ways.push({ ...e, tags: e.tags || {} }); else rels.push(e);
}
const BB = [51.5278, -0.1290, 51.5362, -0.1215], K = 111320, KX = K * Math.cos(51.532 * Math.PI / 180);
const XY = n => [+((n.lon - BB[1]) * KX).toFixed(1), +((BB[2] - n.lat) * K).toFixed(1)];
const inside = n => n.lat >= BB[0] && n.lat <= BB[2] && n.lon >= BB[1] && n.lon <= BB[3];

// 1. Walkable ways
const WALK = /^(footway|pedestrian|steps|path|corridor|residential|living_street|service|unclassified|tertiary|secondary|primary)$/;
const usable = w => {
  const t = w.tags, h = t.highway;
  if (!h || !WALK.test(h) || t.area === 'yes') return false;
  if (/^(no|private|customers|permit)$/.test(t.access || '') && !/^(yes|designated|permissive)$/.test(t.foot || '')) return false;
  if (/^(no|private|use_sidepath)$/.test(t.foot || '')) return false;
  const lv = (t.level || '').split(';').map(Number);
  if (t.level && Math.min(...lv) < -1) return false;                       // platforms and deep tunnels
  if (/^(residential|living_street|service|unclassified|tertiary|secondary|primary)$/.test(h)) {
    const side = ['sidewalk', 'sidewalk:both', 'sidewalk:left', 'sidewalk:right'].map(k => t[k]);
    if (side.includes('separate')) return false;                            // the pavement is mapped on its own
    if (/^(tertiary|secondary|primary)$/.test(h) && !side.some(s => /^(both|left|right|yes)$/.test(s || ''))) return false;
  }
  return true;
};
const gate = n => /^(turnstile|border_control)$/.test(n.tags.barrier || '') || (n.tags.barrier === 'gate' && /^(no|private|customers)$/.test(n.tags.access || ''));
const walk = ways.filter(usable);

// 2. Tag values, as recorded
const yn = v => (v == null ? null : /^(yes|contrasted|primitive|both)$/.test(v) ? true : v === 'no' || v === 'incorrect' ? false : null);
const kerbOf = v => (v == null ? null : /^(flush|no)$/.test(v) ? 'flush' : v === 'lowered' ? 'lowered' : v === 'raised' || v === 'regular' ? 'raised' : null);
const sound = t => { const s = yn(t['traffic_signals:sound']), v = yn(t['traffic_signals:vibration']) ; return s || v ? true : s === false && v === false ? false : s === false && v == null ? null : null; };
const control = t => {
  const c = t.crossing, s = t['crossing:signals'];
  if (s === 'yes' || c === 'traffic_signals') return 'signal';
  if (/zebra/.test(t.crossing_ref || '') || /zebra/.test(t['crossing:markings'] || '') || (c === 'uncontrolled')) return 'zebra';
  if (c === 'unmarked' || c === 'marked' || s === 'no') return 'none';
  return null;
};

// 3. Segment graph on raw OSM nodes
const deg = new Map(), segs = [];
for (const w of walk) for (let i = 1; i < w.nodes.length; i++) {
  const a = N.get(w.nodes[i - 1]), b = N.get(w.nodes[i]);
  if (!a || !b || !inside(a) || !inside(b) || gate(a) || gate(b)) continue;
  segs.push({ a: a.id, b: b.id, w }); deg.set(a.id, (deg.get(a.id) || 0) + 1); deg.set(b.id, (deg.get(b.id) || 0) + 1);
}
const features = new Map(), put = f => { if (!features.has(f.id)) features.set(f.id, f); return f.id; };
const streetNear = p => {                                                   // nearest named street, for labels only
  let best = '', bd = 45;
  for (const w of ways) if (w.tags.highway && w.tags.name && !/footway|steps|path|corridor/.test(w.tags.highway)) for (let i = 1; i < w.nodes.length; i++) {
    const a = N.get(w.nodes[i - 1]), b = N.get(w.nodes[i]); if (!a?.lat || !b?.lat) continue;
    const [ax, ay] = XY(a), [bx, by] = XY(b), t = Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / (((bx - ax) ** 2 + (by - ay) ** 2) || 1)));
    const d = Math.hypot(p[0] - ax - t * (bx - ax), p[1] - ay - t * (by - ay)); if (d < bd) { bd = d; best = w.tags.name; }
  }
  return best;
};

// 4. Chains between junctions become links; features collect along the way
const adj = new Map(); segs.forEach((s, i) => { for (const n of [s.a, s.b]) (adj.get(n) || adj.set(n, []).get(n)).push(i); });
const crossingWay = w => w.tags.footway === 'crossing' || w.tags.path === 'crossing' || w.tags.highway === 'footway' && w.tags.crossing != null;
const seats = [...N.values()].filter(n => n.lat && inside(n) && (n.tags.amenity === 'bench' || (n.tags.highway === 'bus_stop' && n.tags.bench === 'yes')));
const isKey = id => deg.get(id) !== 2 || N.get(id).tags.highway === 'elevator' || adj.get(id).some(i => crossingWay(segs[i].w) !== crossingWay(segs[adj.get(id)[0]].w) || (segs[i].w.tags.highway === 'steps') !== (segs[adj.get(id)[0]].w.tags.highway === 'steps'));
const used = new Set(), links = [], nodes = new Map();
const nodeOf = id => { if (!nodes.has(id)) { const [x, y] = XY(N.get(id)); nodes.set(id, { id: `n${id}`, x, y, name: '' }); } return nodes.get(id).id; };
const plen = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
let mid = 0;
for (const start of deg.keys()) if (isKey(start)) for (const first of adj.get(start)) {
  if (used.has(first)) continue;
  const ids = [start], ws = []; let cur = start, si = first;
  for (;;) {
    used.add(si); const s = segs[si]; ws.push(s.w); cur = s.a === cur ? s.b : s.a; ids.push(cur);
    if (isKey(cur)) break;
    const nx = adj.get(cur).find(i => i !== si && !used.has(i)); if (nx == null) break; si = nx;
  }
  const w = ws[0], pts = ids.map(i => XY(N.get(i))), L = plen(pts), fs = [];
  const isX = ws.some(crossingWay), xnode = ids.map(i => N.get(i)).find(n => n.tags.highway === 'crossing');
  if (isX || (xnode && L < 45)) {
    const t = { ...(isX ? ws.find(crossingWay).tags : {}), ...(xnode?.tags || {}) }, c = xnode ? XY(xnode) : pts[Math.floor(pts.length / 2)];
    const kerbs = ids.map(i => N.get(i)).filter(n => n.tags.barrier === 'kerb' || (n.tags.kerb && n !== xnode));
    fs.push(put({ id: xnode ? `osm${xnode.id}` : `osmw${w.id}`, type: 'crossing', control: control(t), width: +Math.max(3, isX ? L : Math.min(L, 8)).toFixed(1), audible: sound(t), green: null, clear: null, cycle: 90, x: c[0], y: c[1], osm: xnode ? `node/${xnode.id}` : `way/${w.id}` }));
    if (kerbs.length) for (const k of kerbs) { const q = XY(k); fs.push(put({ id: `osm${k.id}`, type: 'kerb', kerb: kerbOf(k.tags.kerb), tactile: yn(k.tags.tactile_paving), x: q[0], y: q[1], osm: `node/${k.id}` })); }
    else if (isX) fs.push(put({ id: `${xnode ? 'osm' + xnode.id : 'osmw' + w.id}k`, type: 'kerb', kerb: kerbOf(t.kerb), tactile: yn(t.tactile_paving), x: c[0], y: c[1], osm: xnode ? `node/${xnode.id}` : `way/${w.id}` }));
  } else for (const k of ids.map(i => N.get(i)).filter(n => n.tags.barrier === 'kerb')) { const q = XY(k); fs.push(put({ id: `osm${k.id}`, type: 'kerb', kerb: kerbOf(k.tags.kerb), tactile: yn(k.tags.tactile_paving), x: q[0], y: q[1], osm: `node/${k.id}` })); }
  const st = ws.find(z => z.tags.highway === 'steps');
  if (st) { const c = pts[Math.floor(pts.length / 2)]; fs.push(put({ id: `osmw${st.id}s`, type: 'steps', count: +st.tags.step_count || null, moving: !!st.tags.conveying, x: c[0], y: c[1], osm: `way/${st.id}` })); }
  const wd = ws.map(z => parseFloat(z.tags.width)).filter(Boolean); if (wd.length) { const c = pts[0]; fs.push(put({ id: `osmw${w.id}w`, type: 'width', m: Math.min(...wd), x: c[0], y: c[1], osm: `way/${w.id}` })); }
  const inc = parseFloat(w.tags.incline); if (Number.isFinite(inc) && !st) fs.push(put({ id: `osmw${w.id}g`, type: 'grade', pct: Math.abs(inc), x: pts[0][0], y: pts[0][1], osm: `way/${w.id}` }));
  for (const i of [ids[0], ids.at(-1)]) if (N.get(i).tags.highway === 'elevator') { const q = XY(N.get(i)); fs.push(put({ id: `osm${i}l`, type: 'lift', working: true, x: q[0], y: q[1], osm: `node/${i}` })); }
  // split long links so seat distances are tracked, and put seats on the network
  const cut = new Set(); if (!isX && !st) {
    for (const s of seats) { const q = XY(s); let bi = -1, bd = 8; let acc = 0;
      for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1; const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / len2)); const d = Math.hypot(q[0] - a[0] - t * (b[0] - a[0]), q[1] - a[1] - t * (b[1] - a[1])); if (d < bd) { bd = d; bi = acc + t * Math.sqrt(len2); } acc += Math.sqrt(len2); }
      if (bi > 1 && bi < L - 1) cut.add(+bi.toFixed(1)); else if (bi >= 0) { nodeOf(bi <= 1 ? ids[0] : ids.at(-1)); nodes.get(bi <= 1 ? ids[0] : ids.at(-1)).seat = true; } }
  }
  const seatCuts = [...cut].sort((a, b) => a - b), cuts = []; let last = 0;
  for (const c of [...seatCuts, L]) { const gap = c - last, k = Math.ceil(gap / 45); for (let i = 1; i < k; i++) cuts.push([last + gap * i / k, false]); if (c < L) cuts.push([c, true]); last = c; }
  const kind = isX ? 'crossing' : st ? 'steps' : w.tags.indoor === 'yes' || w.tags.highway === 'corridor' ? 'indoor' : 'footway';
  let from = nodeOf(ids[0]), rest = pts, pos = 0, firstPiece = true;
  const end = nodeOf(ids.at(-1));
  if (from === end) continue;
  for (const [c, seat] of [...cuts, [L, null]]) {
    const isEnd = seat === null, piece = [rest[0]]; let need = c - pos, i = 1;
    for (; i < rest.length; i++) { const d = Math.hypot(rest[i][0] - rest[i - 1][0], rest[i][1] - rest[i - 1][1]); if (!isEnd && need <= d) break; need -= d; piece.push(rest[i]); }
    let to = end;
    if (!isEnd) { const a = rest[i - 1], b = rest[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = [+(a[0] + (b[0] - a[0]) * need / d).toFixed(1), +(a[1] + (b[1] - a[1]) * need / d).toFixed(1)]; piece.push(q); rest = [q, ...rest.slice(i)]; to = `m${mid++}`; nodes.set(to, { id: to, x: q[0], y: q[1], name: '', ...(seat ? { seat: true } : {}) }); }
    links.push({ id: `L${links.length}`, a: from, b: to, pts: piece.length > 1 ? piece : [piece[0], piece[0]], features: firstPiece ? fs : [], kind, name: w.tags.name || '', len: +(isEnd ? plen(piece) : c - pos).toFixed(1) });
    firstPiece = false; from = to; pos = c;
  }
}

// 5. Largest connected piece, labels, places
let all = [...nodes.values()], best = new Set(); const seen = new Set();
for (const n of all) if (!seen.has(n.id)) { const c = component(all, links, n.id); c.forEach(i => seen.add(i)); if (c.size > best.size) best = c; }
all = all.filter(n => best.has(n.id)); const ls = links.filter(l => best.has(l.a));
const usedF = new Set(ls.flatMap(l => l.features)); const fl = [...features.values()].filter(f => usedF.has(f.id));
for (const f of fl) f.place = streetNear([f.x, f.y]) || 'unnamed path';
for (const n of all) n.name = streetNear([n.x, n.y]) || '';
const incident = new Map(); for (const l of ls) for (const i of [l.a, l.b]) incident.set(i, [...(incident.get(i) || []), l]);
const snap = (lat, lon) => { const p = XY({ lat, lon }); return all.filter(n => (incident.get(n.id) || []).every(l => l.kind === 'footway')).reduce((b, n) => { const d = Math.hypot(n.x - p[0], n.y - p[1]); return d < b.d ? { d, n } : b; }, { d: 1e9 }); };
const PL = [ // map positions read from OSM object centroids below
  ['King’s Cross station', /^London King's Cross Railway Station$/], ['St Pancras International', /^St Pancras International Station$/],
  ['British Library', /^British Library$/], ['Francis Crick Institute', /^The Francis Crick Institute$/], ['Camden Town Hall', /^Camden Town Hall$/],
  ['Central Saint Martins', /Central Saint Martins/], ['German Gymnasium', /^German Gymnasium$/], ['The Lighthouse Building', /^The Lighthouse Building$/]];
const poly = w => w.nodes.map(i => N.get(i)).filter(n => n?.lat);
const places = [];
for (const [name, re] of PL) {
  const w = ways.find(q => re.test(q.tags.name || '')) || (() => { const r = rels.find(q => re.test(q.tags?.name || '')); return r && ways.find(q => r.members.some(m => m.ref === q.id && m.role === 'outer')); })();
  if (!w) { console.log('no shape for', name); continue; }
  // entrance nodes on the outline when mapped, else the outline vertex nearest the walking network
  const vs = poly(w).filter(inside), ent = vs.filter(n => /^(main|yes)$/.test(n.tags.entrance || '')), cand = ent.filter(n => n.tags.entrance === 'main').length ? ent.filter(n => n.tags.entrance === 'main') : ent.length ? ent : vs;
  let b = { d: 1e9 }; for (const v of cand) { const s = snap(v.lat, v.lon); if (s.d < b.d) b = s; }
  if (b.n && b.d < 40 && !places.some(p => p.node === b.n.id)) { b.n.name = name; places.push({ node: b.n.id, name }); } else console.log('not placed', name, b.d);
}
const simp = p => p.filter((q, i) => i === 0 || i === p.length - 1 || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 1.2);
const buildings = [...ways.filter(w => w.tags.building), ...rels.flatMap(r => (r.members || []).filter(m => m.role === 'outer').map(m => ways.find(w => w.id === m.ref)).filter(Boolean).map(w => ({ ...w, tags: r.tags })))]
  .map(w => ({ name: w.tags.name || '', poly: simp(poly(w).map(XY)) })).filter(b => b.poly.length > 2);
const roads = ways.filter(w => /^(trunk|primary|secondary|tertiary|unclassified|residential|service|pedestrian)$/.test(w.tags.highway || '')).map(w => ({ c: w.tags.highway, name: w.tags.name || '', pts: poly(w).map(XY) })).filter(r => r.pts.length > 1);
const canal = ways.filter(w => w.tags.waterway === 'canal' || w.tags.water === 'canal').map(w => ({ area: !!w.tags.water, pts: poly(w).map(XY) }));
const c = (arr, f) => arr.filter(f).length, X = fl.filter(f => f.type === 'crossing'), S = X.filter(f => f.control === 'signal'), KB = fl.filter(f => f.type === 'kerb');
const stats = { nodes: all.length, links: ls.length, km: +(ls.reduce((s, l) => s + l.len, 0) / 1000).toFixed(1), crossings: X.length, signals: S.length,
  soundYes: c(S, f => f.audible === true), soundNo: c(S, f => f.audible === false), soundUnknown: c(S, f => f.audible == null), timingKnown: 0,
  controlUnknown: c(X, f => f.control == null), kerbs: KB.length, kerbUnknown: c(KB, f => f.kerb == null), kerbRaised: c(KB, f => f.kerb === 'raised'), tactileYes: c(KB, f => f.tactile === true), tactileNo: c(KB, f => f.tactile === false), tactileUnknown: c(KB, f => f.tactile == null),
  steps: c(fl, f => f.type === 'steps'), lifts: c(fl, f => f.type === 'lift'), seats: all.filter(n => n.seat).length };
const out = { id: 'kings-cross', name: 'King’s Cross, London', simulated: false, osmTimestamp: raw.osm3s.timestamp_osm_base, complete: { rest: false, cue: 'skip' }, stats, places, nodes: all, links: ls.map(l => ({ ...l, pts: l.pts })), features: fl, drawing: { buildings, roads, canal, w: +((BB[3] - BB[1]) * KX).toFixed(0), h: +((BB[2] - BB[0]) * K).toFixed(0) } };
fs.writeFileSync('data/kings-cross.json', JSON.stringify(out));
console.log(stats, places, (fs.statSync('data/kings-cross.json').size / 1024).toFixed(0) + ' KB');
