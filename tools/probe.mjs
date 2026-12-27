// Prints the facts the demo video states, straight from the engine, so the script cannot drift from the product.
import { buildNetwork, PROFILES, planTrip, baselineRoute, auditRoute, crossingTime } from '../src/engine.js';
import { makeCity, DEMO_SEED as SEED } from '../src/city.js';
const net = buildNetwork(makeCity(SEED)), P = Object.fromEntries(PROFILES.map(p => [p.id, p]));
for (const a of net.places) for (const b of net.places) if (a !== b) {
  const s = planTrip(net, P.stick, a.node, b.node), r = baselineRoute(net, P.stick, a.node, b.node, 'shortest'), i = auditRoute(net, P.stick, r.arcs).issues, x = r.arcs.flatMap(q => q.l.features).find(f => f.type === 'crossing' && f.control === 'signal' && crossingTime(f, 0.8).margin < 0);
  if (x) console.log(s.status, s.issues.map(k => k.fix).join('+'), 'stick', a.name, a.node, b.name, b.node, Math.round(s.length), 'shortest', Math.round(r.length), i.map(k => k.fix).join(), x.place, x.width, JSON.stringify(crossingTime(x, 0.8)), 'at 1.2', crossingTime(x, 1.2).margin.toFixed(1));
}
