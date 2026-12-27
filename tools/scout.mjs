// Development aid: finds a demo district that shows every outcome. node tools/scout.mjs 1-20
import { buildNetwork, PROFILES, planTrip, planBundles } from '../src/engine.js';
import { makeCity, allTrips } from '../src/city.js';
const [a, b] = (process.argv[2] || '1-8').split('-').map(Number);
for (let s = a; s <= b; s++) {
  const net = buildNetwork(makeCity(s)), T = allTrips(net, PROFILES.slice(1)), mix = {}; let pair = '';
  for (const t of T) {
    const r = planTrip(net, t.profile, t.from, t.to), m = mix[t.profile.id] ??= [0, 0]; m[r.status === 'clear' ? 0 : 1]++;
    if (t.profile.id === 'cane' && r.status === 'blocked' && r.issues.length === 2 && ['audible', 'tactile'].every(k => r.issues.some(i => i.fix === k))) pair += `${new Set(r.issues.map(i => i.place)).size === 1 ? 'S' : 'd'}${Math.round(r.length)} `;
  }
  if (net.places.length < 7 || !pair) continue;
  const pb = planBundles(net, T, 30), f = planBundles(net, T, 30, { fair: true });
  console.log(s, 'parks', net.drawing.blocks.filter(k => k.park).length, JSON.stringify(mix), 'pairs', pair, `base ${pb.base} bundle ${pb.open} fair ${f.open} first ${pb.picked.slice(0, 4).map(k => k.items.length + '>' + k.opened.length).join(' ')}`);
}
