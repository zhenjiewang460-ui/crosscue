// Works out the "best single fix each time" baseline on the King's Cross map. It tries every candidate fix at
// every step, which is slow, so the tries are shared between 7 threads and the build reads the saved result.
// The steps match planSingles(..., 'marginal') in src/engine.js. `node tools/single-fix-kx.mjs check` proves
// that on the simulated district, where both versions are quick.
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { buildNetwork, PROFILES, planSingles, candidateFixes, search } from '../src/engine.js';
import { allTrips, makeCity, DEMO_SEED } from '../src/city.js';

const check = process.argv[2] === 'check' || workerData?.check, B = 60, N = 7, P = PROFILES.slice(1);
const net = buildNetwork(check ? makeCity(DEMO_SEED) : JSON.parse(fs.readFileSync('data/kings-cross.json'))), T = allTrips(net, P);
const cand = [...candidateFixes(net, P).values()], affects = new Map(P.map(p => [p.id, candidateFixes(net, [p])])), open = (t, done) => !!search(net, t.profile, t.from, t.to, { done });

if (!isMainThread) parentPort.on('message', ({ job, done, blocked, spent, a }) => {
  const d = new Set(done);
  if (job === 'least') return parentPort.postMessage(blocked.filter((_, i) => i % N === a).map(i => [i, search(net, T[i].profile, T[i].from, T[i].to, { mode: 'fix', done: d })?.points ?? Infinity]));
  const out = [];
  cand.forEach((b, i) => {
    if (i % N !== a || d.has(b.id) || spent + b.effort > B) return;
    const d2 = new Set(d).add(b.id); let g = 0;
    for (const [j, least] of blocked) if (least <= b.effort && affects.get(T[j].profile.id).has(b.id) && open(T[j], d2)) g++;
    if (g) out.push([i, g / b.effort]);
  });
  parentPort.postMessage(out);
});
else {
  const t0 = Date.now(), W = Array.from({ length: N }, () => new Worker(new URL(import.meta.url), { workerData: { check } }).on('error', e => { throw e; }));
  const all = m => Promise.all(W.map((w, a) => new Promise((ok, no) => { w.once('message', ok); w.postMessage({ ...m, a }); }))).then(r => r.flat());
  const done = new Set(); let spent = 0, n = T.filter(t => open(t, done)).length, blocked = T.map((_, i) => i).filter(i => !open(T[i], done)); const curve = [[0, n]];
  for (;;) {
    const m = { done: [...done], spent }, least = await all({ ...m, job: 'least', blocked }), r = await all({ ...m, job: 'gain', blocked: least });
    if (!r.length) break;
    const b = cand[r.sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0]]; done.add(b.id); spent += b.effort;
    blocked = blocked.filter(i => !open(T[i], done)); curve.push([spent, T.length - blocked.length]);
  }
  await Promise.all(W.map(w => w.terminate()));
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s, ${cand.length} candidates`, JSON.stringify(curve));
  if (check) { const same = JSON.stringify(planSingles(net, T, B, 'marginal').curve) === JSON.stringify(curve); console.log(same ? 'same as planSingles' : 'DIFFERENT from planSingles'); process.exitCode = same ? 0 : 1; }
  else fs.writeFileSync('results/kings-cross-single-fix.json', JSON.stringify({ curve }));
}
