import { PROFILES, EFFORT, buildNetwork, planTrip, baselineRoute, auditRoute, crossingTime, cueUsable, linkTime, retimedClearance } from './engine.js';
import { makeCity, allTrips } from './city.js';
import { instructions, fixWord, markOf } from './guide.js';
/* global DATA, WORKER_SRC */

const $ = s => document.querySelector(s), INF = Infinity;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DET = [1.5, 2, 3, INF];
const mmss = s => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`), metres = m => `${Math.round(m / 5) * 5} m`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const MAPS = { sim: () => makeCity(DATA.seed), kx: () => DATA.kx };
const nets = {};
const S = { view: 'trip', map: 'sim', who: 'cane', custom: null, from: null, to: null, prefer: 'time', tired: false, one: false, step: 0, show: 'cc', applied: new Set(), answered: new Map(), sel: null, city: { budget: 30, who: PROFILES.slice(1).map(p => p.id), sel: 0, plans: {} } };
const net = () => (nets[S.map] ??= buildNetwork(structuredClone(MAPS[S.map]())));
const profile = () => {
  const p = { ...PROFILES.find(q => q.id === S.who), ...S.custom };
  if (S.tired) p.crossSpeed = p.speed * 0.8;
  return p;
};

/* ---------- symbols ---------- */
const G = {
  clear: '<circle cx="20" cy="20" r="18" fill="#0B6E45"/><path d="M11 21l6 6 12-14" fill="none" stroke="#fff" stroke-width="4"/>',
  blocked: '<path d="M20 1l19 19-19 19L1 20z" fill="#B3261E"/><path d="M13 13l14 14M27 13L13 27" stroke="#fff" stroke-width="4"/>',
  check: '<circle cx="20" cy="20" r="17" fill="#FFCB57" stroke="#7A4E00" stroke-width="3"/><text x="20" y="28" text-anchor="middle" font-size="23" font-weight="700" fill="#12263A">?</text>',
};
const icon = (k, a = 0) => {
  const b = '<rect width="40" height="40" rx="6" fill="#12263A"/>', st = 'fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"';
  const m = {
    walk: a > 35 ? `<path d="M13 32V18q0-5 5-5h11M23 7l7 6-7 6" ${st}/>` : a < -35 ? `<path d="M27 32V18q0-5-5-5H11M17 7l-7 6 7 6" ${st}/>` : `<path d="M20 33V8M12 15l8-8 8 8" ${st}/>`,
    cross: `<g fill="#fff"><rect x="6" y="9" width="5" height="22"/><rect x="14" y="9" width="5" height="22"/><rect x="22" y="9" width="5" height="22"/><rect x="30" y="9" width="5" height="22"/></g>`,
    steps: `<path d="M7 32h7v-7h7v-7h7v-7h6" ${st}/>`,
    lift: `<rect x="9" y="7" width="22" height="26" rx="2" ${st}/><path d="M16 18l4-5 4 5M16 23l4 5 4-5" ${st} stroke-width="2.6"/>`, grade: `<path d="M6 30L34 14v16z" ${st}/>`,
    end: `<path d="M20 34s11-11 11-18a11 11 0 10-22 0c0 7 11 18 11 18z" fill="#fff"/><circle cx="20" cy="16" r="4.4" fill="#12263A"/>` };
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${b}${m[k]}</svg>`;
};
const badge = k => `<svg viewBox="0 0 40 40" aria-hidden="true">${G[k === 'none' ? 'blocked' : k]}</svg>`;

/* ---------- trip model ---------- */
let R = null;
function solve() {
  const n = net(), p = profile();
  if (!n.nodes.has(S.from)) { S.from = n.places[0].node; S.to = n.places[1].node; }
  const cc = S.from === S.to ? { status: 'none', arcs: [], issues: [] } : planTrip(n, p, S.from, S.to, { done: S.applied, prefer: S.prefer });
  // The bundle stays on screen while its fixes are being tried, so it is computed without them.
  const plan = S.applied.size && S.from !== S.to ? planTrip(n, p, S.from, S.to, { prefer: S.prefer }) : cc;
  const base = k => { const r = S.from !== S.to && baselineRoute(n, p, S.from, S.to, k); return r ? { ...r, issues: auditRoute(n, p, r.arcs, S.applied).issues } : null; };
  // If the trip is blocked, is there a barrier-free way that is simply too long?
  const far = cc.status === 'blocked' && p.maxDetour !== INF ? planTrip(n, { ...p, maxDetour: INF }, S.from, S.to, { done: S.applied }) : null;
  R = { far: far?.status === 'clear' ? far : null, cc, plan, shortest: base('shortest'), stepfree: base('stepfree'), p };
  R.arcs = (S.show === 'cc' ? cc : R[S.show])?.arcs || [];
  R.shownIssues = S.show === 'cc' ? cc.issues : R[S.show]?.issues || [];
  R.steps = R.arcs.length ? instructions(n, p, R.arcs, S.applied) : [];
  S.step = Math.min(S.step, Math.max(0, R.steps.length - 1));
}

/* ---------- map ---------- */
const V = {};
const path = pts => pts.map((q, i) => `${i ? 'L' : 'M'}${q[0]} ${q[1]}`).join('');
function bounds() {
  const n = net(); if (S.map === 'kx') return [0, 0, n.drawing.w, n.drawing.h];
  const xs = n.drawing.blocks.flatMap(b => b.poly.map(q => q[0])), ys = n.drawing.blocks.flatMap(b => b.poly.map(q => q[1]));
  return [Math.min(...xs) - 16, Math.min(...ys) - 16, Math.max(...xs) - Math.min(...xs) + 32, Math.max(...ys) - Math.min(...ys) + 32];
}
function fit(pad = 0) { // keeps the map clear of the notes at the top and bottom
  const b = bounds(), r = $('#mapwrap').getBoundingClientRect(), k = Math.max(b[2] / r.width, b[3] / (r.height - 128)) * (1 + pad);
  V.k = k; V.x = b[0] + b[2] / 2 - r.width * k / 2; V.y = b[1] + b[3] / 2 - (r.height - 48) * k / 2; view();
}
function view() {
  const r = $('#mapwrap').getBoundingClientRect(), s = $('#mapsvg');
  s.setAttribute('viewBox', `${V.x} ${V.y} ${r.width * V.k} ${r.height * V.k}`); s.style.setProperty('--k', V.k);
  // marks keep a steady size on screen
  s.querySelectorAll('[data-at]').forEach(g => { const [x, y] = g.dataset.at.split(','); g.setAttribute('transform', `translate(${x} ${y}) scale(${Math.min(g.dataset.max || 9, V.k)})`); });
  dodge(s, r);
}
/** Puts each place name where it covers the fewest marks and other names, and stays inside the map. */
function dodge(s, r) {
  const px = g => { const [x, y] = g.dataset.at.split(',').map(Number), m = Math.min(g.dataset.max || 9, V.k) / V.k; return [(x - V.x) / V.k, (y - V.y) / V.k, m]; };
  const box = [...s.querySelectorAll('.mk')].map(g => { const [x, y, m] = px(g), q = 13 * m; return [x - q, y - q, x + q, y + q, 3]; });
  for (const e of ['#credit', '#key', '.zoom']) { const q = $(e)?.getBoundingClientRect(); if (q?.width) box.push([q.left - r.left, q.top - r.top, q.right - r.left, q.bottom - r.top, 4]); }
  const labels = [...s.querySelectorAll('.lb')]; for (const l of labels) { const [x, y, m] = px(l.parentNode), q = 6 * m; box.push([x - q, y - q, x + q, y + q, 2]); }
  for (const l of labels) {
    const [x, y, m] = px(l.parentNode), w = +l.dataset.w, side = w / 2 + 12; let best = null;
    for (const [i, [dx, dy]] of [[0, 20], [0, -20], [side, 0], [-side, 0], [w / 2 - 8, 20], [8 - w / 2, 20], [w / 2 - 8, -20], [8 - w / 2, -20], [0, 38], [0, -38]].entries()) {
      const a = [x + (dx - w / 2) * m, y + (dy - 10) * m, x + (dx + w / 2) * m, y + (dy + 10) * m]; let c = i * 6;
      for (const b of box) c += b[4] * Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
      const out = Math.max(0, 4 - a[0]) + Math.max(0, a[2] - r.width + 4) + Math.max(0, 4 - a[1]) + Math.max(0, a[3] - r.height + 4); c += out * 60;
      const near = z => { const u = px(z.parentNode); return Math.hypot(Math.max(a[0] - u[0], 0, u[0] - a[2]), Math.max(a[1] - u[1], 0, u[1] - a[3])); }, own = near(l);
      for (const z of labels) if (z !== l && near(z) <= own + 1) c += 300; // a name must sit closest to its own dot
      if (!best || c < best.c) best = { c, dx, dy, a };
    }
    l.setAttribute('transform', `translate(${best.dx} ${best.dy})`); box.push([...best.a, 3]);
  }
}
function zoom(f, cx, cy) {
  const r = $('#mapwrap').getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2;
  const k = Math.max(0.1, Math.min(4, V.k * f)); V.x += cx * (V.k - k); V.y += cy * (V.k - k); V.k = k; view();
}
function baseMap() {
  const n = net(), d = n.drawing; let h = '';
  if (S.map === 'kx') {
    const w = { trunk: 15, primary: 13, secondary: 11, tertiary: 10, unclassified: 8, residential: 7, service: 4, pedestrian: 6 };
    h += `<rect x="-400" y="-400" width="2400" height="2400" fill="#E9EDED"/>`;
    h += d.canal.map(c => (c.area ? `<path d="${path(c.pts)}Z" fill="#B9D3E0"/>` : `<path d="${path(c.pts)}" fill="none" stroke="#B9D3E0" stroke-width="13"/>`)).join('');
    h += `<g fill="none" stroke="#C3CCD1" stroke-linecap="round" stroke-linejoin="round">${d.roads.map(q => `<path d="${path(q.pts)}" stroke-width="${w[q.c] || 5}"/>`).join('')}</g>`;
    h += `<path d="${d.buildings.map(b => path(b.poly) + 'Z').join('')}" fill="#FBFCFB" stroke="#AEB9BF" stroke-width=".8" fill-rule="evenodd"/>`;
    h += `<path d="${n.links.map(l => path(l.pts)).join('')}" fill="none" stroke="#8D9AA3" stroke-width="1.1" opacity=".55"/>`;
    const seen = new Set();
    h += d.roads.filter(q => /trunk|primary|secondary|tertiary/.test(q.c) && q.name && !seen.has(q.name) && q.pts.length > 3 && seen.add(q.name)).map(q => { const m = q.pts[q.pts.length >> 1]; return at(m[0], m[1], `<text font-size="13" text-anchor="middle" fill="#33475A" stroke="#E9EDED" stroke-width="3" paint-order="stroke">${esc(q.name)}</text>`, 1.05); }).join('');
  } else {
    h += `<path d="${path(d.rail)}Z" fill="#7F8C95"/>`; const m = d.rail.length / 2;
    for (const t of [0.3, 0.7]) h += `<path d="${path(d.rail.slice(0, m).map((q, i) => { const o = d.rail[2 * m - 1 - i]; return [q[0] + (o[0] - q[0]) * t, q[1] + (o[1] - q[1]) * t]; }))}" fill="none" stroke="#D5DCDF" stroke-width="1.6" stroke-dasharray="1.5 2.6"/>`;
    for (const b of d.blocks) {
      const c = b.poly.reduce((s, q) => [s[0] + q[0] / b.poly.length, s[1] + q[1] / b.poly.length], [0, 0]), sh = f => b.poly.map(q => [+(c[0] + (q[0] - c[0]) * f).toFixed(1), +(c[1] + (q[1] - c[1]) * f).toFixed(1)]);
      const out = b.poly.map(q => { const L = Math.hypot(q[0] - c[0], q[1] - c[1]); return [+(q[0] + (q[0] - c[0]) / L * 6).toFixed(1), +(q[1] + (q[1] - c[1]) / L * 6).toFixed(1)]; });
      h += `<path d="${path(out)}Z" fill="#F4F6F5"/>`;
      h += b.park ? `<path d="${path(sh(0.98))}Z" fill="#C6DAC0"/>` : `<path d="${path(b.poly)}Z" fill="${b.place ? '#C9D6E4' : '#DDE2E3'}"/><path d="${path(sh(0.62))}Z" fill="${b.place ? '#D9E3EE' : '#E9ECEB'}"/>`;
    }
    h += `<path d="${n.links.filter(l => l.kind === 'path').map(l => path(l.pts)).join('')}" stroke="#F4F6F5" stroke-width="4" fill="none"/>`;
    for (const l of n.links) if (l.kind === 'bridge') h += `<path d="${path(l.pts)}" stroke="#F4F6F5" stroke-width="7"/><path d="${path(l.pts)}" stroke="#12263A" stroke-width="7" stroke-dasharray="${l.features[0].type === 'steps' ? '1 2' : '0 9'}"/>`;
    for (const l of n.links) if (l.kind === 'crossing') {
      const x = l.features.find(f => f.type === 'crossing'), [a, b] = l.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], q = t => `${(a[0] + u[0] * t).toFixed(1)} ${(a[1] + u[1] * t).toFixed(1)}`;
      if (x.control !== 'none') h += `<path d="M${q(3.2)}L${q(L - 3.2)}" stroke="#fff" stroke-width="5" stroke-dasharray="${x.control === 'zebra' ? '1.6 1.4' : '.8 1.2'}"/>`;
      else h += `<path d="M${q(3.2)}L${q(L - 3.2)}" stroke="#8D9AA3" stroke-width=".7" stroke-dasharray="1 1.4"/>`;
      for (const [k, t] of [['a', 1.7], ['b', L - 1.7]]) { const f = l.features.find(z => z.id.endsWith(k) && z.type === 'kerb'); if (!f) continue; const c = q(t).split(' ');
        if (f.kerb === 'raised') h += `<path d="M${+c[0] - u[1] * 2.6} ${+c[1] + u[0] * 2.6}L${+c[0] + u[1] * 2.6} ${+c[1] - u[0] * 2.6}" stroke="#12263A" stroke-width="1.3"/>`;
        else if (f.tactile) for (let i = -1; i <= 1; i++) h += `<circle cx="${(+c[0] - u[1] * i * 1.7).toFixed(1)}" cy="${(+c[1] + u[0] * i * 1.7).toFixed(1)}" r=".72" fill="#B07A00"/>`; }
    }
  }
  return h;
}
const at = (x, y, inner, max, extra = '') => `<g data-at="${x},${y}" ${max ? `data-max="${max}"` : ''} ${extra}>${inner}</g>`;
function placeLabels() {
  return net().places.map(q => { const n = net().nodes.get(q.node), w = q.name.length * 7.1 + 14, on = S.view === 'trip' && (S.from === q.node || S.to === q.node);
    return at(n.x, n.y, `<circle class="dot" r="6.5" fill="${on ? '#1F4BD8' : '#12263A'}" stroke="#fff" stroke-width="2.4"/><g class="lb" data-w="${w}"><rect x="${-w / 2}" y="-10" width="${w}" height="20" rx="4" fill="${on ? '#1F4BD8' : '#12263A'}"/><text y="4.5" text-anchor="middle" fill="#fff" font-size="13.5">${esc(q.name)}</text></g>`, 1.4); }).join('');
}
function overlay() {
  let h = ''; const n = net();
  if (S.view === 'trip') {
    const p = R.p;
    for (const q of n.nodes.values()) { // the information layer: only cues this person can perceive stay solid
      if (q.seat) h += at(q.x, q.y, `<rect x="-4.5" y="-4.5" width="9" height="9" rx="2" fill="${p.rest === INF ? '#fff' : '#0B6E45'}" stroke="${p.rest === INF ? '#9AA7AF' : '#fff'}" stroke-width="1.4"/>`, 0.6);
      else if (q.cues?.length) h += cueUsable(q, p) ? at(q.x, q.y, '<path d="M0-6L5.4 3.6H-5.4z" fill="#8B4FB3" stroke="#fff" stroke-width="1.3"/>', 0.6) : at(q.x, q.y, '<path d="M0-5L4.6 3H-4.6z" fill="none" stroke="#8D9AA3" stroke-width="1"/>', 0.6);
    }
    if (p.nonVisual) for (const f of n.features.values()) if (f.type === 'crossing' && f.control === 'signal' && f.audible) h += at(f.x, f.y, '<g fill="none" stroke="#8B4FB3" stroke-width="2"><circle r="2" fill="#8B4FB3"/><path d="M-6-6a8.5 8.5 0 000 12M6-6a8.5 8.5 0 010 12"/></g>', 0.6);
    const line = (r, st, w, z = '') => r && r.arcs.length ? `<path d="${r.arcs.map(a => path(a.d % 2 ? a.l.pts.slice().reverse() : a.l.pts)).join('')}" fill="none" stroke="${st}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" ${z}/>` : '';
    const st = { cc: ['#1F4BD8', 7, ''], shortest: ['#55636E', 4.5, 'stroke-dasharray="10 8"'], stepfree: ['#8B4FB3', 4.5, 'stroke-dasharray="1.5 8"'] };
    const cur = { arcs: R.arcs };
    if (S.show !== 'cc') h += line(R.cc, '#1F4BD8', 4, 'opacity=".28"'); else h += line(R.shortest, ...st.shortest, 'opacity=".75"');
    h += line(cur, '#fff', st[S.show][1] + 5) + line(cur, ...st[S.show]);
    const step = R.steps[S.step]; if (step?.arcs.length) h += line(step, '#fff', 11) + line(step, '#E3AE3A', 7) ;
    h += '<!--labels-->'; for (const b of R.shownIssues) h += at(b.x, b.y, `<title>${esc(fixWord(b))}</title><g transform="scale(.6) translate(-20 -20)">${G[b.status === 'unknown' ? 'check' : 'blocked']}</g>`, 1.6, 'class="mk"');
  } else {
    const pl = cityPlan();
    if (pl) pl.picked.forEach((k, i) => { const on = i === S.city.sel;
      if (on) for (const t of k.opened) if (t.arcs) h += `<path d="${t.arcs.map(d => path(d % 2 ? n.links[d >> 1].pts.slice().reverse() : n.links[d >> 1].pts)).join('')}" fill="none" stroke="#1F4BD8" stroke-width="4" opacity=".3" vector-effect="non-scaling-stroke"/>`; });
    h += '<!--labels-->';
    if (pl) pl.picked.forEach((k, i) => k.items.forEach(b => { const on = i === S.city.sel;
      h += at(b.x, b.y, `<circle r="${on ? 15 : 10}" fill="${on ? '#1F4BD8' : '#12263A'}" stroke="#fff" stroke-width="2.5"/><text y="${on ? 6 : 4.5}" text-anchor="middle" fill="#fff" font-size="${on ? 17 : 12.5}" font-weight="600">${i + 1}</text>`, 1.5, 'class="mk"'); }));
  }
  return h.replace('<!--labels-->', placeLabels());
}
let mapDrawn = '';
function drawMap() {
  const s = $('#mapsvg');
  if (mapDrawn !== S.map) { s.innerHTML = `<g id="base">${baseMap()}</g><g id="over"></g>`; mapDrawn = S.map; $('#over').innerHTML = overlay(); fit(); } else { $('#over').innerHTML = overlay(); view(); }
  const n = net(), p = R.p; s.style.background = n.simulated ? '#D5DCDF' : '#E9EDED';
  s.setAttribute('aria-label', S.view === 'trip' ? `Map of ${n.name}. The route is also listed as steps in the result panel.` : `Map of ${n.name} with numbered fixes. The same list is in the result panel.`);
  $('#credit').innerHTML = n.simulated ? 'Tern Quay is an invented district. Every value on it is simulated.' : `Map data © OpenStreetMap contributors, ODbL. Snapshot ${n.osmTimestamp.slice(0, 10)}.`;
  const k = (d, t) => `<span><svg viewBox="-10 -10 20 20" aria-hidden="true">${d}</svg>${t}</span>`;
  $('#key').innerHTML = S.view !== 'trip' ? k('<circle r="8" fill="#12263A"/>', 'Fix, numbered by set') + k('<circle r="8" fill="#1F4BD8"/>', 'Selected set') + k('<path d="M-9 0H9" stroke="#1F4BD8" stroke-width="4" opacity=".4"/>', 'Trips it opens')
    : k('<path d="M-9 0H9" stroke="#1F4BD8" stroke-width="5"/>', 'CrossCue') + k('<path d="M-9 0H9" stroke="#55636E" stroke-width="4" stroke-dasharray="5 3"/>', 'Shortest')
    + (p.rest < INF ? k('<rect x="-6" y="-6" width="12" height="12" rx="2" fill="#0B6E45"/>', 'Place to rest') : '')
    + (p.nonVisual ? k('<g fill="none" stroke="#8B4FB3" stroke-width="2"><circle r="2" fill="#8B4FB3"/><path d="M-6-6a8.5 8.5 0 000 12M6-6a8.5 8.5 0 010 12"/></g>', 'Sound or cone') : '')
    + (n.complete.cue !== 'skip' ? k('<path d="M0-7L7 5H-7z" fill="#8B4FB3"/>', 'Cue this person can use') : '')
    + k(`<g transform="scale(.45) translate(-20 -20)">${G.blocked}</g>`, 'Barrier') + (n.simulated ? '' : k(`<g transform="scale(.45) translate(-20 -20)">${G.check}</g>`, 'Not known'));
}

/* ---------- left: settings ---------- */
function drawSide() {
  const n = net(), p = profile();
  if (S.view === 'city') return drawCitySide();
  const opts = v => n.places.map(q => `<option value="${q.node}" ${q.node === v ? 'selected' : ''}>${esc(q.name)}</option>`).join('');
  $('#side').innerHTML = `<h3 id="wl">Who is travelling?</h3><div class="who" role="radiogroup" aria-labelledby="wl">${PROFILES.map(q => `<label><input type="radio" name="who" value="${q.id}" ${q.id === S.who ? 'checked' : ''}>${q.name}</label>`).join('')}</div>
  <h3>Trip</h3><label class="fld">From<select id="from">${opts(S.from)}</select></label><label class="fld">To<select id="to">${opts(S.to)}</select></label><button class="swap" id="swap">Swap direction</button>
  <label class="fld">Prefer<select id="prefer">${[['time', 'Quickest'], ['turns', 'Fewer turns'], ['crossings', 'Fewer road crossings']].map(([v, t]) => `<option value="${v}" ${S.prefer === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label class="chk"><input type="checkbox" id="tired" ${S.tired ? 'checked' : ''}>Leave a margin for a tired day</label><p class="note">Checks crossings as if walking 20% slower.</p>
  <details id="needs" ${S.needsOpen ? 'open' : ''}><summary>Adjust needs</summary>
  <label class="rng">Walking speed<output>${p.speed.toFixed(1)} m/s</output><input type="range" data-n="speed" min="0.4" max="1.6" step="0.1" value="${p.speed}"></label>
  <label class="fld">Longest distance without a rest<select data-n="rest">${[50, 100, 150, INF].map(v => `<option value="${v}" ${v === p.rest ? 'selected' : ''}>${v === INF ? 'No limit' : v + ' m'}</option>`).join('')}</select></label>
  <label class="fld">Turns they can hold in mind without a cue<select data-n="hold">${[0, 1, 2, 3, INF].map(v => `<option value="${v}" ${v === p.hold ? 'selected' : ''}>${v === INF ? 'Any number' : v}</option>`).join('')}</select></label>
  <label class="fld">Longest detour they would accept<select data-n="maxDetour">${DET.map(v => `<option value="${v}" ${v === (p.maxDetour ?? 2) ? 'selected' : ''}>${v === INF ? 'Any length' : `${v} times the quickest`}</option>`).join('')}</select></label>
  ${[['steps', 'Can use steps'], ['raisedKerb', 'Can manage a raised kerb'], ['nonVisual', 'Needs sound or touch, not sight']].map(([k, t]) => `<label class="chk"><input type="checkbox" data-n="${k}" ${p[k] ? 'checked' : ''}>${t}</label>`).join('')}
  <p class="note" style="margin-top:12px">Cues they can use</p>${[['text', 'Written signs'], ['symbol', 'Picture signs'], ['landmark', 'Visual landmarks'], ['audio', 'Sound beacons'], ['tactile', 'Guiding strips']].map(([k, t]) => `<label class="chk"><input type="checkbox" data-c="${k}" ${p.channels.includes(k) ? 'checked' : ''}>${t}</label>`).join('')}
  <button class="btn" id="reset" style="margin-top:12px">Reset needs</button></details>
  <p class="note">These are starting points, not descriptions of real people. Needs vary a lot within every group.</p>`;
}

/* ---------- right: result ---------- */
function drawPanel() {
  if (S.view === 'city') return drawCityPanel();
  const n = net(), { cc, plan, shortest, stepfree, p } = R, el = $('#panel');
  if (S.from === S.to) { el.innerHTML = '<h2>Choose two different places</h2>'; return; }
  const fixes = plan.issues.filter(b => b.status === 'fail'), checks = plan.issues.filter(b => b.status === 'unknown'), tried = S.applied.size > 0;
  const word = { clear: tried ? 'This trip now works' : 'This trip works', check: 'Nobody has checked this trip', blocked: 'This trip is blocked', none: 'There is no way through' }[cc.status];
  const why = { clear: tried ? 'Every barrier on this route is dealt with.' : `Every ${((a) => a.slice(0, -1).join(', ') + ' and ' + a.at(-1))(['crossing', 'kerb', ...(p.rest < INF ? ['resting gap'] : []), ...(p.hold < INF && n.complete.cue !== 'skip' ? ['turn'] : [])])} on this route meets this person’s needs.`,
    check: `No barrier is recorded, but ${plan.issues.length === 1 ? 'one thing is' : plan.issues.length + ' things are'} missing from the map.`,
    blocked: tried ? `${plural(cc.issues.length, 'item')} still to deal with. Until then the trip stays closed.` : fixes.length > 1 ? `It needs ${fixes.length === 2 ? 'both fixes' : `all ${fixes.length} fixes`} below. ${fixes.length === 2 ? 'Neither' : 'None'} of them opens it alone.` : fixes.length ? 'One fix would open it.' : 'Something on this route does not work for this person.', none: 'No walking route joins these places.' }[cc.status];
  const row = (k, sw, name, r) => { const bad = k === 'cc' ? cc.issues : r?.issues, f = bad?.filter(b => b.status === 'fail').length, u = bad?.filter(b => b.status === 'unknown').length;
    return `<tr><th scope="row"><button data-show="${k}" aria-pressed="${S.show === k}" ${r ? '' : 'disabled'}><span class="sw ${sw}"></span>${name}</button></th><td class="num">${r ? metres(r.length) : '–'}</td><td class="num">${r ? mmss(r.time) : '–'}</td><td class="num">${!r ? 'no route' : f ? `<span class="bad">${plural(f, 'barrier')}</span>` : u ? `<span class="q">${u} unknown</span>` : '<span class="good">none</span>'}</td></tr>`; };
  const item = b => b.status === 'unknown'
    ? `<li>${esc(fixWord(b))}<small>${esc(b.place || 'On the marked route')}${n.features.get(b.feature)?.osm ? `, OSM ${n.features.get(b.feature).osm}` : ''}</small><div class="yn"><button data-yes="${b.id}">Yes, it’s fine</button><button data-no="${b.id}">No</button></div></li>`
    : `<li><label><input type="checkbox" data-fix="${b.id}" ${S.applied.has(b.id) ? 'checked' : ''}><span>${esc(fixWord(b))}<small>${esc(b.place)}. Now: ${esc(b.why)}.</small></span></label></li>`;
  const pending = checks.filter(b => !S.applied.has(b.id));
  let h = `<div class="verdict ${cc.status}">${badge(cc.status)}<div><h2>${word}</h2><p>${why}</p>${R.far ? `<p class="note">A way with no barriers does exist, but it is ${metres(R.far.length)} and takes ${mmss(R.far.time)}.</p>` : ''}</div></div>
  <table class="cmp"><thead><tr><th>Route</th><th class="num">Length</th><th class="num">Time</th><th class="num">In the way</th></tr></thead><tbody>${row('cc', '', 'CrossCue', cc.arcs.length ? cc : null)}${row('shortest', 's', 'Shortest', shortest)}${row('stepfree', 'f', 'Step-free only', stepfree)}</tbody></table>`;
  if (fixes.length) h += `<h3>Fixes that open it</h3><p class="note">Tick one, then the rest, to see what each does.</p><ul class="fix">${fixes.map(item).join('')}</ul>`;
  if (pending.length) h += `<h3>${fixes.length ? 'Also check on site' : 'Check on site'}</h3><p class="note">Answer what you know. The route updates each time.</p><ul class="fix">${pending.slice(0, 6).map(item).join('')}</ul>${pending.length > 6 ? `<p class="note">And ${pending.length - 6} more in the survey sheet.</p>` : ''}<div class="row"><button class="btn" id="csv">Download survey sheet</button></div>`;
  if (S.answered.size || S.applied.size) h += `<div class="row"><button class="btn" id="undo">Undo all changes</button></div>`;
  if (R.steps.length) {
    const cur = R.steps[S.step], warn = cc.status !== 'clear' || S.show !== 'cc' ? `<p class="note">${S.show !== 'cc' && R.shownIssues.length ? '<span class="bad">This is a comparison route. It does not work for this person.</span>' : cc.status === 'clear' ? '' : 'These steps apply once the items above are dealt with.'}</p>` : '';
    h += `<h3>Directions</h3>${warn}<div class="row"><button class="btn" id="one" aria-pressed="${S.one}">${S.one ? 'Show the whole list' : 'Show one step at a time'}</button><button class="btn" id="say">Read aloud</button><button class="btn" id="print">Print</button></div>`;
    const ang = s => (s.turn ? auditAngle(s) : 0);
    if (S.one) h += `<div class="one"><div class="big">${icon(cur.kind, ang(cur))}<div><p>${esc(cur.text)}</p></div></div>${cur.cue || cur.sub ? `<p class="sub">${esc([cur.cue, cur.sub].filter(Boolean).join(' '))}</p>` : ''}<div class="row"><button class="btn" id="prev" ${S.step ? '' : 'disabled'}>Back</button><span class="note">Step ${S.step + 1} of ${R.steps.length}</span><button class="btn pri" id="next" ${S.step < R.steps.length - 1 ? '' : 'disabled'}>Next</button></div></div>`;
    else h += `<ol class="steps">${R.steps.map((s, i) => `<li class="${i === S.step ? 'on' : ''}"><button data-step="${i}" ${i === S.step ? 'aria-current="step"' : ''}>${icon(s.kind, ang(s))}<span>${esc(s.text)}${s.cue ? `<span class="cue">${esc(s.cue)}</span>` : ''}${s.sub ? `<small>${esc(s.sub)}</small>` : ''}</span></button></li>`).join('')}</ol>`;
  }
  el.innerHTML = h; $('#live').textContent = `${word}. ${why}`;
}
const auditAngle = s => (/^Turn right/.test(s.text) ? 90 : /^Turn left/.test(s.text) ? -90 : 0);

/* ---------- dock: reserves and crossing clock ---------- */
function drawDock() {
  if (S.view === 'city') return drawCityDock();
  const d = $('#dock'), n = net(), p = R.p; if (!R.arcs.length) { d.innerHTML = ''; return; }
  const { steps } = auditRoute(n, p, R.arcs, S.applied), total = R.arcs.reduce((s, a) => s + a.l.len, 0) || 1;
  const W = Math.max(320, Math.round((d.clientWidth - 36 - 24) * (innerWidth > 1180 ? 1.7 / 2.7 : 1))), L = 118, X = m => L + (W - L - 12) * m / total; let y = 8, h = ''; const step = R.steps[S.step];
  const hi = step && step.to > step.from ? `<rect x="${X(step.from)}" y="0" width="${Math.max(3, X(step.to) - X(step.from))}" height="152" fill="#FFF1D2"/>` : '';
  const lab = (a, b, yy) => `<text x="0" y="${yy}" font-size="13" font-weight="600">${a}</text><text x="0" y="${yy + 15}" font-size="12" fill="#4A5B6B">${b}</text>`;
  { // seat reserve
    const H = 40, y0 = y + H, lim = p.rest === INF ? null : p.rest, Y = v => y0 - Math.min(1.25, v / (lim || 150)) * H / 1.25; let m = 0, f = `M${X(0)} ${y0}`, over = '';
    for (const s of steps) { const a = X(m), b = X(m += s.arc.l.len); f += `L${a} ${Y(s.restStart)}L${b} ${Y(s.restEnd)}`; if (lim && s.restEnd > lim + 0.01) over += `<path d="M${a} ${Y(s.restStart)}L${b} ${Y(s.restEnd)}V${y0}H${a}z" fill="#B3261E"/>`; }
    h += lab('Since a rest', lim ? `limit ${lim} m` : 'no limit set', y + 14) + `<path d="${f}L${X(total)} ${y0}z" fill="${lim ? '#0B6E45' : '#C9D1D6'}" opacity="${lim ? .8 : 1}"/>${over}<path d="M${L} ${y0}H${W - 12}" stroke="#8495A3"/>`;
    if (lim) h += `<path d="M${L} ${Y(lim)}H${W - 12}" stroke="#12263A" stroke-dasharray="4 3"/>`; y += H + 13;
  }
  { // cue reserve
    const H = 26, y0 = y + H, lim = p.hold, skip = n.complete.cue === 'skip'; let m = 0, g = '';
    for (const s of steps) { if (s.turn && !skip) { const ok = s.cue, bad = !ok && lim < INF && s.hold === 0 && !s.cue; g += ok ? `<path d="M${X(m)} ${y0 - 18}l7 13h-14z" fill="#8B4FB3"/>` : bad ? `<path d="M${X(m)} ${y0 - 20}l8 8-8 8-8-8z" fill="#B3261E"/>` : `<path d="M${X(m)} ${y0 - 17}l6 11h-12z" fill="#fff" stroke="#55636E" stroke-width="1.6"/>`; } m += s.arc.l.len; }
    h += lab('Turns', skip ? 'cues not on this map' : lim < INF ? `holds ${lim} without a cue` : 'filled = has a cue', y + 12) + `<path d="M${L} ${y0}H${W - 12}" stroke="#8495A3"/>${g}`; y += H + 15;
  }
  { // crossing margins
    const H = 34, y0 = y + H / 2; let m = 0, g = '';
    for (const s of steps) { const x = s.arc.l.features.find(f => f.type === 'crossing'), c = m + s.arc.l.len / 2; m += s.arc.l.len; if (!x) continue;
      if (x.control !== 'signal') { g += `<circle cx="${X(c)}" cy="${y0}" r="4" fill="#fff" stroke="#55636E" stroke-width="1.6"/>`; continue; }
      const t = crossingTime(x, p.crossSpeed ?? p.speed), v = Math.max(-H / 2, Math.min(H / 2, t.margin * 2.4)), idx = R.steps.findIndex(q => q.crossing === x);
      g += `<g data-step="${idx}" style="cursor:pointer"><rect x="${X(c) - 9}" y="${y0 - 17}" width="18" height="34" fill="transparent"/><rect x="${X(c) - 5}" y="${v > 0 ? y0 - v : y0}" width="10" height="${Math.max(2, Math.abs(v))}" rx="2" fill="${t.margin < 0 ? '#B3261E' : t.assumed ? '#C99A2E' : '#1F4BD8'}"/><text x="${X(c)}" y="${v > 0 ? y0 + 13 : y0 - 5}" text-anchor="middle" font-size="11.5">${t.margin > 0 ? '+' : ''}${Math.trunc(t.margin)}</text></g>`; }
    h += lab('Spare seconds', 'at each signal', y + 14) + `<path d="M${L} ${y0}H${W - 12}" stroke="#8495A3"/>${g}`;
  }
  const xs = R.steps.filter(s => s.crossing?.control === 'signal'), pick = step?.crossing?.control === 'signal' ? step : xs.slice().sort((a, b) => crossingTime(a.crossing, p.speed).margin - crossingTime(b.crossing, p.speed).margin)[0];
  d.innerHTML = `<div class="dockgrid"><div><h3>What this trip uses up</h3><svg viewBox="0 0 ${W} 152" role="img" aria-label="Along the route: metres since a place to rest, turns with and without cues, and spare seconds at each signal crossing.">${hi}${h}</svg></div><div id="clock"></div></div>`;
  clock(pick);
}
let raf = 0;
function clock(step) {
  cancelAnimationFrame(raf); const el = $('#clock'); if (!el) return;
  if (!step) { el.innerHTML = '<h3>Crossing clock</h3><p class="note">No signal crossings on this route.</p>'; return; }
  const x = step.crossing, p = R.p, v = p.crossSpeed ?? p.speed, t = crossingTime(x, v), W = 330, me = Math.max(t.need, t.have, 1.5 + x.width / 1.2) + 2, T = s => 6 + (W - 12) * s / me, fixed = S.applied.has(`${x.id}:retime`);
  const have = fixed ? Math.max(t.have, t.green + retimedClearance(x, v)) : t.have, spare = have - t.need;
  el.innerHTML = `<h3>${esc(x.place)}</h3><svg viewBox="0 0 ${W} 132" role="img" aria-label="${x.width} metre crossing. Time given ${have} seconds, time needed ${t.need.toFixed(0)} seconds.">
  <rect x="0" y="4" width="${W}" height="70" fill="#F4F6F5"/><rect x="34" y="4" width="${W - 68}" height="70" fill="#5C6A75"/>${Array.from({ length: 13 }, (_, i) => `<rect x="${40 + i * 19.7}" y="9" width="9" height="60" fill="#fff" opacity=".17"/>`).join('')}
  <g id="w1"><circle cx="0" cy="27" r="9" fill="#C3CCD1" stroke="#fff" stroke-width="2"/></g><g id="w2"><circle cx="0" cy="52" r="11" fill="#E3AE3A" stroke="#fff" stroke-width="2.5"/></g>
  <rect x="${T(0)}" y="84" width="${T(t.green) - T(0)}" height="13" fill="#0B6E45"/><rect x="${T(t.green)}" y="84" width="${T(have) - T(t.green)}" height="13" fill="#9CC9B2"/><rect x="${T(have)}" y="84" width="${T(me) - T(have)}" height="13" fill="#B3261E"/>
  <path id="ph" d="M0 80V101" stroke="#12263A" stroke-width="3"/><path d="M${T(t.need)} 103l5 8h-10z" fill="#12263A"/><text x="${Math.min(W - 64, Math.max(64, T(t.need)))}" y="124" text-anchor="middle" font-size="12.5">this person is across</text></svg>
  <p style="margin:2px 0 5px">${x.width} m wide. Needs ${Math.ceil(t.need)} s, gets ${have} s${t.assumed && !fixed ? ' if timed to the UK minimum' : ''}. ${spare < 0 ? `<span class="bad">Still in the road when traffic starts.</span>` : `<span class="good">${Math.floor(spare)} s to spare.</span>`}</p><button class="btn" id="play">Play crossing</button>`;
  const put = s => { const f = (d, vv) => 17 + Math.max(0, Math.min(1, (s - d) * vv / x.width)) * (W - 34); $('#w1')?.setAttribute('transform', `translate(${f(2, 1.2)} 0)`); $('#w2')?.setAttribute('transform', `translate(${f(2, v)} 0)`); $('#ph')?.setAttribute('transform', `translate(${T(Math.min(s, me))} 0)`); };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches; put(still ? have : 0);
  clock.play = () => { cancelAnimationFrame(raf); const t0 = performance.now(), go = now => { const s = (now - t0) / 1000 * 4; put(s); if (s < me && $('#ph')) raf = requestAnimationFrame(go); }; if (still) put(have); else raf = requestAnimationFrame(go); };
}

/* ---------- city ---------- */
let worker = null, job = 0;
const cityKey = () => `${S.map}|${S.city.fair ? 'fair' : ''}|${S.city.who.slice().sort().join()}`;
const NAMES = { bundle: ['#1F4BD8', 'CrossCue sets'], marginal: ['#C2541B', 'Best single fix'], busiest: ['#0B8A6A', 'Busiest first'], cheapest: ['#8B4FB3', 'Cheapest first'] };
const cityAll = () => S.city.plans[cityKey()] || (S.city.who.length === 5 ? DATA.city[S.map + (S.city.fair ? 'Fair' : '')] : null);
function cityPlan() { const a = cityAll(); return a ? { ...a, picked: a.picked.filter(k => k.spent <= S.city.budget) } : null; }
function runCity() {
  if (cityAll() || !S.city.who.length) return;
  worker?.terminate(); const id = ++job; worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
  worker.onmessage = e => { if (e.data.id !== id) return; S.city.plans[e.data.key] = e.data.plan; if (S.view === 'city') render(); };
  const { drawing, ...raw } = MAPS[S.map](); worker.postMessage({ id, key: cityKey(), raw, who: S.city.who, fair: !!S.city.fair });
}
function drawCitySide() {
  $('#side').innerHTML = `<h3>Work budget</h3><label class="rng">Effort points<output id="bo">${S.city.budget}</output><input type="range" id="budget" min="0" max="60" value="${S.city.budget}"></label>
  <p class="note">1 point is about one settings visit or one small sign. A new signal crossing is ${EFFORT.signal}. A step-free bridge is ${EFFORT.stepfree}. These costs are our assumptions${net().simulated ? '' : '. Checking one unknown on site is 1 point, and the plan assumes the answer is good'}.</p>
  <h3>Whose trips count?</h3><div class="who" id="cw">${PROFILES.slice(1).map(p => `<label><input type="checkbox" value="${p.id}" ${S.city.who.includes(p.id) ? 'checked' : ''}>${p.name}</label>`).join('')}</div>
  <p class="note">Every pair of the ${net().places.length} named places is one trip for each group. All trips count the same.</p>
  <h3>What comes first?</h3><label class="chk"><input type="checkbox" id="fair" ${S.city.fair ? 'checked' : ''}>Help the worst-served group first</label><p class="note">Off: the most trips for each point. On: each step first looks for work that helps the group with the smallest share of open trips.</p>`;
}
function drawCityPanel() {
  const pl = cityPlan(), el = $('#panel'); if (!S.city.who.length) { el.innerHTML = '<h2>Choose at least one group</h2>'; return; }
  if (!pl) { el.innerHTML = '<h2>Working out the plan…</h2><p class="note">This runs on your device.</p>'; return; }
  const last = pl.picked.at(-1), open = last ? last.open : pl.base, items = b => { const m = new Map(); b.items.forEach(i => { const k = fixWord(i); m.set(k, (m.get(k) || 0) + 1); }); return [...m].map(([k, c]) => (c > 1 ? `${k} ×${c}` : k)).join(' + '); };
  const by = {}; for (const k of pl.picked) for (const t of k.opened) by[t.p] = (by[t.p] || 0) + 1;
  const busy = DATA_open(pl.curves.busiest, S.city.budget);
  el.innerHTML = `<h2>${open} of ${pl.total} trips ${net().simulated ? 'work' : 'can be confirmed'}</h2><p>${pl.base} ${net().simulated ? 'do' : 'can'} today. Spending ${last?.spent ?? 0} points this way opens ${open - pl.base} more. Fixing the busiest spots first opens ${busy - pl.base}.${pl.curves.marginal ? ` Buying the best single fix each time opens ${DATA_open(pl.curves.marginal, S.city.budget) - pl.base}.` : ''}</p>
  ${S.city.who.map(w => { const a = pl.baseBy[w] || 0, b = a + (by[w] || 0), t = pl.totalBy[w]; return `<div class="bar"><span>${PROFILES.find(p => p.id === w).short}</span><i><u style="width:${100 * b / t}%"></u><b style="width:${100 * a / t}%"></b></i><span class="num">${a} → ${b} of ${t}</span></div>`; }).join('')}
  ${(() => { const nx = cityAll().picked[pl.picked.length]; return nx ? `<p class="note">The next set costs ${plural(nx.cost, 'point')} and opens ${plural(nx.opened.length, 'more trip')}.</p>` : ''; })()}
  ${(() => { const left = S.city.who.filter(w => !by[w] && (pl.baseBy[w] || 0) < pl.totalBy[w]); return left.length ? `<p class="note"><span class="bad">No gain at this budget:</span> ${left.map(w => PROFILES.find(p => p.id === w).name.toLowerCase()).join('; ')}.</p>` : ''; })()}
  <h3>Do these, in this order</h3>${pl.picked.length ? `<ol class="bundles">${pl.picked.map((k, i) => `<li><button data-b="${i}" aria-pressed="${i === S.city.sel}"><span class="pin">${i + 1}</span><span>${esc(items(k))}<small>${esc([...new Set(k.items.map(b => b.place).filter(Boolean))].slice(0, 3).join('; '))}</small></span><span class="gain"><b>+${k.opened.length}</b><small>${plural(k.cost, 'point')}</small></span></button></li>`).join('')}</ol><div class="row"><button class="btn" id="wcsv">Download work list</button></div>` : '<p class="note">Raise the budget to see the first set.</p>'}`;
  $('#live').textContent = `${open} of ${pl.total} trips open at ${S.city.budget} points.`;
}
const DATA_open = (c, b) => c.reduce((v, [s, o]) => (s <= b ? Math.max(v, o) : v), c[0][1]);
function lineChart(series, { W = 640, H = 176, max, xmax, yfmt, mark, xlab, ticks = 6 }) {
  const L = 40, B = 36, T = 10, RR = 128, X = v => L + (W - L - RR) * v / xmax, Y = v => H - B - (H - B - T) * (v - 0) / max; let h = '';
  for (let i = 0; i <= 4; i++) { const v = max * i / 4; h += `<path d="M${L} ${Y(v)}H${W - RR}" stroke="#E1E6E9"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="12">${yfmt(v)}</text>`; }
  for (let v = 0; v <= xmax; v += xmax / ticks) h += `<text x="${X(v)}" y="${H - B + 15}" text-anchor="middle" font-size="12">${v}</text>`;
  h += `<text x="${X(xmax / 2)}" y="${H - 3}" text-anchor="middle" font-size="12">${xlab}</text>`; if (mark != null) h += `<path d="M${X(mark)} ${T}V${H - B}" stroke="#12263A" stroke-dasharray="3 3"/>`;
  const ends = []; for (const s of series) { const pts = s.step ? s.pts.filter(q => q[0] <= xmax).flatMap((q, i, a) => (i ? [[q[0], a[i - 1][1]], q] : [q])) : s.pts; const last = pts.at(-1); if (s.step && last[0] < xmax) pts.push([xmax, last[1]]);
    if (s.band) h += `<path d="${path(s.band.map(q => [X(q[0]), Y(q[2])]).concat(s.band.slice().reverse().map(q => [X(q[0]), Y(q[1])])))}Z" fill="${s.c}" opacity=".13"/>`;
    h += `<path d="${path(pts.map(q => [X(q[0]), Y(q[1])]))}" fill="none" stroke="${s.c}" stroke-width="${s.w || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`; ends.push({ y: Y(pts.at(-1)[1]), s }); }
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16); const over = ends.at(-1).y - (H - B); if (over > 0) ends.forEach(e => (e.y -= over)); for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 16);
  for (const e of ends) h += `<rect x="${W - RR + 6}" y="${e.y - 2}" width="11" height="4" fill="${e.s.c}"/><text x="${W - RR + 21}" y="${e.y + 4}" font-size="12.5">${e.s.name}</text>`;
  const id = 'c' + (lineChart.n = (lineChart.n || 0) + 1); lineChart.reg ??= {}; lineChart.reg[id] = { series, L, RR, W, xmax, yfmt };
  return `<svg class="lc" data-c="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${xlab}. ${series.map(s => `${s.name} ends at ${yfmt(s.pts.at(-1)[1])}`).join('; ')}.">${h}</svg>`;
}
function drawCityDock() {
  const pl = cityPlan(); if (!pl) { $('#dock').innerHTML = ''; return; }
  $('#dock').innerHTML = `<h3>Trips that work as effort is spent</h3>${lineChart(Object.entries(NAMES).filter(([k]) => pl.curves[k]).map(([k, [c, name]]) => ({ c, name, pts: pl.curves[k], step: true, w: k === 'bundle' ? 3 : 2 })), { W: Math.max(340, $('#dock').clientWidth - 36), H: 186, max: Math.ceil(pl.total / 20) * 20, xmax: 60, yfmt: v => Math.round(v), mark: S.city.budget, xlab: 'Effort points' })}`;
}

/* ---------- evidence ---------- */
function drawEvidence() {
  const E = DATA.summary, P = v => `${Math.round(100 * v.v)}%`, CI = v => `${Math.round(100 * v.lo)}–${Math.round(100 * v.hi)}%`, k = DATA.kx.stats, el = $('#evidence'); if (el.dataset.done) return; el.dataset.done = 1;
  const pr = PROFILES.slice(1), rb = E.routers.byProfile, pB = E.planner.budgets, cur = E.planner.curves, i30 = pB.indexOf(30);
  const rows = pr.map(p => { const r = rb[p.id]; return { n: p.name, a: r.shortestHasBarrier, b: r.stepfreeHasBarrierOrNoRoute, c: r.clear }; });
  const dots = (() => { const W = 540, L = 178, X = v => L + (W - L - 20) * v; return `<svg viewBox="0 0 ${W} 236" role="img" aria-label="Share of trips with a barrier, by group. Values are in the table below.">${[0, .25, .5, .75, 1].map(v => `<path d="M${X(v)} 6V200" stroke="#E1E6E9"/><text x="${X(v)}" y="217" text-anchor="middle" font-size="12">${v * 100}%</text>`).join('')}${rows.map((r, i) => { const y = 24 + i * 38; return `<text x="${L - 12}" y="${y + 4}" text-anchor="end" font-size="12.5">${r.n}</text><path d="M${X(Math.min(r.a.v, r.b.v))} ${y}H${X(Math.max(r.a.v, r.b.v))}" stroke="#AEB9BF" stroke-width="2"/><circle cx="${X(r.a.v)}" cy="${y - 6}" r="6" fill="#C2541B" stroke="#fff" stroke-width="2" data-t="Shortest route: ${P(r.a)} (${CI(r.a)})"/><rect x="${X(r.b.v) - 5}" y="${y + 2}" width="10" height="10" fill="#0B8A6A" stroke="#fff" stroke-width="2" data-t="Step-free route: ${P(r.b)} (${CI(r.b)})"/>`; }).join('')}<circle cx="${L + 6}" cy="230" r="5" fill="#C2541B"/><text x="${L + 16}" y="234" font-size="12.5">Shortest route</text><rect x="${L + 122}" y="225" width="10" height="10" fill="#0B8A6A"/><text x="${L + 138}" y="234" font-size="12.5">Step-free route</text></svg>`; })();
  const mq = E.mapQuality.filter(m => m.how === 'blank'), ser = f => mq.map(m => [m.rate * 100, 100 * f(m).v]);
  el.innerHTML = `<div class="ev"><div class="wide"><h2>Barriers close trips in sets, so fixes have to come in sets</h2>
  <p class="hd">A blind person may need the sound at a signal and the tactile paving at its kerb. Either one alone opens nothing. A priority list that scores fixes one by one cannot see this. CrossCue asks each blocked trip for its cheapest complete set of fixes, then buys the sets that open the most trips.</p>
  <p>Everything in the four studies below comes from simulated districts. They test the method. No people took part, and nothing here is a safety certificate.</p></div>
  <figure><h3>Sets open more trips for the same effort</h3>${lineChart(Object.entries(NAMES).map(([id, [c, name]]) => ({ c, name, w: id === 'bundle' ? 3 : 2, pts: cur[id].map((v, i) => [pB[i], 100 * v.v]), band: cur[id].map((v, i) => [pB[i], 100 * v.lo, 100 * v.hi]) })), { W: 540, H: 250, max: 100, xmax: 60, yfmt: v => `${Math.round(v)}%`, xlab: 'Effort points' })}<figcaption>Share of trips that work, ${E.planner.cities} simulated districts, bands are 95% intervals. At 30 points: ${P(cur.bundle[i30])} with sets, ${P(cur.marginal[i30])} with the best single fix each time, ${P(cur.busiest[i30])} busiest first.</figcaption></figure>
  <div><h3>It holds for trips the planner never saw</h3><p>We planned with half the trips and scored the other half.</p><table><thead><tr><th>At 30 points</th><th class="num">Unseen trips that work</th></tr></thead><tbody>${[['base', 'Nothing fixed'], ['busiest', 'Busiest first'], ['cheapest', 'Cheapest first'], ['marginal', 'Best single fix each time'], ['bundle', 'CrossCue sets']].map(([q, t]) => `<tr><td>${t}</td><td class="num">${P(E.planner.heldOut[q])} (${CI(E.planner.heldOut[q])})</td></tr>`).join('')}</tbody></table>
  <p>We also changed every effort cost at random, between half and double. At 30 points, sets did at least as well as every other method in ${E.weights.winsAll} of ${E.weights.cities} districts.</p><p>For 5 to 10 points the best single fix does slightly better. It then runs out of fixes that open anything alone.</p><p>Helping the worst-served group first costs little. At 30 points the share of all trips that work goes from ${P(E.planner.fair.plain)} to ${P(E.planner.fair.open)}. The share for the worst-served group goes from ${P(E.planner.fair.worstPlain)} to ${P(E.planner.fair.worst)}.</p></div>
  <figure><h3>Step-free is not the same as usable</h3>${dots}<figcaption>Trips where the suggested route has at least one barrier for that person, or no route is found. ${E.routers.trips.toLocaleString('en')} trips in ${E.routers.cities} districts.</figcaption></figure>
  <figure><h3>“No data” must not read as “no problem”</h3>${lineChart([{ c: '#C2541B', name: 'Treats blank as fine', pts: ser(m => m.naiveFalseClear), w: 2 }, { c: '#1F4BD8', name: 'CrossCue', pts: ser(m => m.falseClear), w: 3 }], { W: 540, H: 220, max: 40, xmax: 20, yfmt: v => `${Math.round(v)}%`, ticks: 4, xlab: 'Map values left blank (%)' })}<figcaption>Trips called clear that really have a barrier. CrossCue asks for a check instead. If map values are wrong rather than blank it cannot tell: with 5% wrong, ${P(E.mapQuality.find(m => m.how === 'wrong' && m.rate === 0.05).falseClear)} of its clear trips have a barrier.</figcaption></figure>
  <div class="wide"><h3>What the real map says</h3><p>The King’s Cross network has ${k.km} km of walkable links from OpenStreetMap, ${k.crossings} crossings and ${k.kerbs} kerb points. Of ${k.signals} signal crossings, ${k.soundYes} are recorded with sound or vibration, ${k.soundNo} without, and ${k.soundUnknown} are blank. None records how long the green lasts. A person who walks at 0.8 m/s cannot be told from this map that they have time to cross.</p>
  <div class="scroll"><table><thead><tr><th>21 trips between named places</th><th class="num">Confirmed</th><th class="num">Needs a check</th><th class="num">Known barrier</th></tr></thead><tbody>${PROFILES.map(p => { const c = DATA.kxCounts[p.id]; return `<tr><td>${p.name}</td><td class="num">${c.clear || 0}</td><td class="num">${c.check || 0}</td><td class="num">${c.blocked || 0}</td></tr>`; }).join('')}</tbody></table></div>
  <p>These counts describe the map on ${DATA.kx.osmTimestamp.slice(0, 10)}, not the street. A gap may be a gap in the data. Direction cues and slopes are mostly missing from OpenStreetMap here, so CrossCue does not judge them on this map.</p></div>
  <div><h3>Numbers we rely on</h3><ul><li>UK crossings are conventionally timed for 1.2 m/s, with 1.0 m/s allowed. Green for 6 to 12 s at far-side signals. Traffic Signs Manual, chapter 6, sections 11.6 to 11.8.</li><li>Rest limits of 50 m for stick users and 150 m for wheelchair users and people with impaired vision. Slopes up to 1 in 20. Inclusive Mobility, sections 3.4 and 4.3.</li><li>Mean walking speed over 65 is 0.9 m/s for men and 0.8 m/s for women. Asher and others, Age and Ageing, 2012.</li></ul></div>
  <div><h3>What we assumed</h3><ul><li>Two seconds to notice green and step off.</li><li>How many turns someone can hold in mind, and the widest road they will cross without signals. No standard gives these. They are sliders.</li><li>A trip counts only if it takes no more than twice the quickest time, or three minutes over it.</li><li>Effort points, and that every trip counts the same.</li><li>Conditions that change by the hour are left out: crowds, works, weather, noise.</li></ul></div></div>`;
}

/* ---------- wiring ---------- */
function csv(name, rows) { const u = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(c => { let s = String(c ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n')], { type: 'text/csv' })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
function render() {
  const ev = S.view === 'evidence'; $('main').hidden = ev; $('#evidence').hidden = !ev;
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === S.view));
  $('.mapsel').style.visibility = ev ? 'hidden' : ''; $('#map').value = S.map;
  if (ev) return drawEvidence();
  const f = document.activeElement, keep = f && f !== document.body && ['id', 'data-n', 'data-c', 'data-step', 'data-fix', 'data-yes', 'data-show', 'data-b'].map(a => f.getAttribute(a) && `[${a}="${CSS.escape(f.getAttribute(a))}"]`).find(Boolean) || (f?.name === 'who' && `[name=who][value=${f.value}]`), ty = $('#panel').scrollTop, sy = $('#side').scrollTop;
  solve(); drawSide(); drawPanel(); drawDock(); drawMap(); if (S.view === 'city') runCity();
  $('#panel').scrollTop = ty; $('#side').scrollTop = sy; if (keep) document.querySelector(keep)?.focus({ preventScroll: true });
  history.replaceState(null, '', `#${new URLSearchParams({ v: S.view, map: S.map, who: S.who, from: S.from, to: S.to })}`);
}
function clearEdits() { S.applied = new Set(); S.answered = new Map(); delete nets[S.map]; S.show = 'cc'; S.step = 0; }
function retrip() { if (S.answered.size) delete nets[S.map]; S.applied = new Set(); S.answered = new Map(); S.show = 'cc'; S.step = 0; $('#panel').scrollTop = 0; }

document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-step]'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.view) { S.view = d.view; return render(); }
  if (d.show) { S.show = d.show; S.step = 0; return render(); }
  if (d.step != null) { S.step = +d.step; return render(); }
  if (d.b != null) { S.city.sel = +d.b; return render(); }
  if (d.yes) { S.answered.set(d.yes, true); S.applied = new Set(S.applied).add(d.yes); return render(); }
  if (d.no) { // record what was seen on site, then plan again
    const i = d.no.lastIndexOf(':'), id = d.no.slice(0, i), k = d.no.slice(i + 1), f = net().features.get(id), n = net().nodes.get(id);
    if (k === 'seat') n.noSeat = true; else if (k === 'retime') { f.green = 6; f.clear = Math.ceil(f.width / 1.2); } else if (f) Object.assign(f, { audible: { audible: false }, kerb: { kerb: 'raised' }, tactile: { tactile: false }, signal: { control: 'none' }, lift: { working: false } }[k]);
    S.answered.set(d.no, false); return render();
  }
  const go = { swap: () => { [S.from, S.to] = [S.to, S.from]; retrip(); }, reset: () => { S.custom = null; }, undo: clearEdits, one: () => { S.one = !S.one; }, prev: () => S.step--, next: () => S.step++,
    zin: () => zoom(0.75), zout: () => zoom(1.33), zfit: () => fit(), play: () => clock.play(), print: () => print(),
    say: () => { if (!window.speechSynthesis) return; speechSynthesis.cancel(); const t = S.one ? [R.steps[S.step]] : R.steps; for (const s of t) { const u = new SpeechSynthesisUtterance([s.text, s.cue, s.sub].filter(Boolean).join(' ')); u.lang = 'en-GB'; u.rate = 0.95; speechSynthesis.speak(u); } },
    csv: () => csv('crosscue-survey.csv', [['Question', 'Place', 'OSM object', 'Answer (yes/no)', 'x (m)', 'y (m)'], ...R.plan.issues.filter(i => i.status === 'unknown').map(i => [fixWord(i), i.place, net().features.get(i.feature)?.osm || '', S.answered.get(i.id) ?? '', Math.round(i.x), Math.round(i.y)])]),
    wcsv: () => csv('crosscue-work-list.csv', [['Set', 'Work', 'Place', 'Effort points', 'Trips the set opens', 'x (m)', 'y (m)'], ...cityPlan().picked.flatMap((k, i) => k.items.map(q => [i + 1, fixWord(q), q.place, q.effort, k.opened.length, Math.round(q.x), Math.round(q.y)]))]) }[b.id];
  if (!go) return; go(); if (['swap', 'reset', 'undo', 'one', 'prev', 'next'].includes(b.id)) render();
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.name === 'who') { S.who = t.value; S.custom = null; S.one = t.value === 'onestep'; retrip(); }
  else if (t.id === 'from' || t.id === 'to') { S[t.id] = t.value; retrip(); }
  else if (t.id === 'prefer') { S.prefer = t.value; retrip(); } else if (t.id === 'tired') { S.tired = t.checked; retrip(); }
  else if (t.id === 'map') { retrip(); S.map = t.value; S.from = S.to = null; S.city.sel = 0; }
  else if (d.fix) { const s = new Set(S.applied); t.checked ? s.add(d.fix) : s.delete(d.fix); S.applied = s; }
  else if (d.n) { S.custom = { ...S.custom, [d.n]: t.type === 'checkbox' ? t.checked : +t.value }; retrip(); }
  else if (d.c) { const c = new Set(profile().channels); t.checked ? c.add(d.c) : c.delete(d.c); S.custom = { ...S.custom, channels: [...c] }; retrip(); }
  else if (t.id === 'fair') { S.city.fair = t.checked; S.city.sel = 0; }
  else if (t.closest('#cw')) { S.city.who = [...document.querySelectorAll('#cw input:checked')].map(i => i.value); S.city.sel = 0; }
  else return; render();
});
document.addEventListener('input', e => { if (e.target.id === 'budget') { S.city.budget = +e.target.value; S.city.sel = Math.min(S.city.sel, Math.max(0, (cityPlan()?.picked.length || 1) - 1)); $('#bo').textContent = S.city.budget; drawCityPanel(); drawCityDock(); drawMap(); } else if (e.target.dataset.n === 'speed') e.target.previousElementSibling.textContent = `${(+e.target.value).toFixed(1)} m/s`; });
document.addEventListener('toggle', e => { if (e.target.id === 'needs') S.needsOpen = e.target.open; }, true);
{ const s = $('#mapsvg'); let g = null; const ps = new Map();
  s.addEventListener('pointerdown', e => { ps.set(e.pointerId, e); g = { x: e.clientX, y: e.clientY }; s.setPointerCapture(e.pointerId); });
  s.addEventListener('pointermove', e => { if (!ps.has(e.pointerId)) return; if (ps.size === 2) { const o = [...ps.values()].find(q => q.pointerId !== e.pointerId), p = ps.get(e.pointerId), D = q => Math.hypot(q.clientX - o.clientX, q.clientY - o.clientY), r = s.getBoundingClientRect(); zoom(D(p) / Math.max(1, D(e)), (e.clientX + o.clientX) / 2 - r.left, (e.clientY + o.clientY) / 2 - r.top); } else { V.x -= (e.clientX - g.x) * V.k; V.y -= (e.clientY - g.y) * V.k; g = { x: e.clientX, y: e.clientY }; view(); } ps.set(e.pointerId, e); });
  const up = e => { ps.delete(e.pointerId); const r = [...ps.values()][0]; if (r) g = { x: r.clientX, y: r.clientY }; }; s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  s.addEventListener('wheel', e => { e.preventDefault(); const r = s.getBoundingClientRect(); zoom(e.deltaY > 0 ? 1.15 : 0.87, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  s.addEventListener('keydown', e => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (m) { V.x += m[0] * 60 * V.k; V.y += m[1] * 60 * V.k; view(); e.preventDefault(); } else if (e.key === '+' || e.key === '=') zoom(0.8); else if (e.key === '-') zoom(1.25); }); }
document.addEventListener('pointermove', e => { // chart tooltips
  const tip = $('#tip'), c = e.target.closest?.('.lc'), t = e.target.dataset?.t; if (!c && !t) { tip.hidden = true; return; }
  if (t) tip.textContent = t; else { const g = lineChart.reg[c.dataset.c], r = c.getBoundingClientRect(), v = ((e.clientX - r.left) / r.width * g.W - g.L) / (g.W - g.L - g.RR) * g.xmax; if (v < 0 || v > g.xmax) { tip.hidden = true; return; }
    const val = s => (s.step ? DATA_open(s.pts, v) : s.pts.reduce((b, q) => (Math.abs(q[0] - v) < Math.abs(b[0] - v) ? q : b))[1]); tip.innerHTML = `At ${Math.round(v)}<br>` + g.series.map(s => `${s.name}: ${g.yfmt(val(s))}`).join('<br>'); }
  tip.hidden = false; tip.style.left = `${Math.min(innerWidth - 230, e.clientX + 14)}px`; tip.style.top = `${Math.max(6, e.clientY - 20 - tip.offsetHeight)}px`;
});
addEventListener('resize', () => { if (S.view !== 'evidence') fit(); });

{ const q = new URLSearchParams(location.hash.slice(1)); if (MAPS[q.get('map')]) S.map = q.get('map'); if (['trip', 'city', 'evidence'].includes(q.get('v'))) S.view = q.get('v'); if (PROFILES.some(p => p.id === q.get('who'))) S.who = q.get('who');
  const ok = i => net().places.some(p => p.node === i); if (ok(q.get('from')) && ok(q.get('to'))) { S.from = q.get('from'); S.to = q.get('to'); } else if (S.map === 'sim') { S.from = DATA.demo.from; S.to = DATA.demo.to; } S.one = S.who === 'onestep'; }
render();
window.CrossCue = { S, render, net, get result() { return R; } };
