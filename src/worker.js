import { PROFILES, buildNetwork, search, planBundles, planSingles } from './engine.js';
import { allTrips } from './city.js';

/** Everything the city view needs, as plain data. Also used by tools/build.mjs to precompute the default plan. */
export function cityPlanData(raw, who, fair = false) {
  const net = buildNetwork(raw), P = PROFILES.filter(p => who.includes(p.id)), T = allTrips(net, P), B = 60;
  const r = planBundles(net, T, B, { fair }), baseBy = {}, totalBy = {};
  for (const t of T) { totalBy[t.profile.id] = (totalBy[t.profile.id] || 0) + 1; if (search(net, t.profile, t.from, t.to)) baseBy[t.profile.id] = (baseBy[t.profile.id] || 0) + 1; }
  const done = new Set();
  const picked = r.picked.map(k => {
    k.items.forEach(b => done.add(b.id));
    return { ...k, opened: k.opened.map(t => ({ p: t.profile.id, from: t.from, to: t.to, arcs: search(net, t.profile, t.from, t.to, { done }).arcs.map(a => a.d) })) };
  });
  const curves = { bundle: r.curve };
  for (const s of net.simulated ? ['marginal', 'busiest', 'cheapest'] : ['busiest', 'cheapest']) curves[s] = planSingles(net, T, B, s).curve;
  return { total: T.length, base: r.base, picked, baseBy, totalBy, curves };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope)
  self.onmessage = e => self.postMessage({ id: e.data.id, key: e.data.key, plan: cityPlanData(e.data.raw, e.data.who, e.data.fair) });
