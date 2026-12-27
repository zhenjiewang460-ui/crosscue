// Runs tests or experiments in parallel shards (at most 8 processes), with a per-job time limit.
// node tools/run-all.mjs tests | experiments
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const what = process.argv[2] || 'tests', LIMIT = 100_000, WORKERS = 8;
fs.mkdirSync('results/raw', { recursive: true });
const shard = (name, a, b, k) => { const n = Math.ceil((b - a + 1) / k); return Array.from({ length: k }, (_, i) => [name, a + i * n, Math.min(b, a + (i + 1) * n - 1)]).filter(x => x[1] <= x[2]).map(([m, p, q]) => ['tools/experiment.mjs', m, p, q, `results/raw/${m}-${p}.json`]); };
let jobs;
if (what === 'tests') jobs = fs.readdirSync('tests').filter(f => f.endsWith('.test.js')).map(f => ['--test', '--test-reporter=spec', `tests/${f}`]);
else { fs.rmSync('results/raw', { recursive: true }); fs.mkdirSync('results/raw'); jobs = [...shard('planner', 1001, 1040, 14), ...shard('routers', 1001, 1200, 4), ...shard('weights', 1001, 1040, 8), ...shard('mapquality', 1001, 1080, 3), ...shard('speed', 1001, 1100, 1)]; }
const t0 = Date.now(); let failed = 0;
const run = args => new Promise(ok => {
  const s = Date.now(), c = spawn(process.execPath, args.map(String)); let o = '';
  c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d);
  const k = setTimeout(() => { c.kill(); o += '\nTIME LIMIT'; }, LIMIT);
  c.on('close', code => { clearTimeout(k); if (code !== 0) failed++; console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${args.slice(what === 'tests' ? 2 : 1).join(' ')} ${((Date.now() - s) / 1000).toFixed(1)}s`); if (what === 'tests' || code !== 0) console.log(o.trim()); ok(o); });
});
const q = jobs.slice(), logs = [];
await Promise.all(Array.from({ length: WORKERS }, async () => { while (q.length) logs.push(await run(q.shift())); }));
if (what === 'tests') fs.writeFileSync('results/test-log.txt', logs.join('\n').replace(/\x1b\[[0-9;]*m/g, ''));
console.log(`${what}: ${jobs.length} jobs, ${failed} failed, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
process.exitCode = failed ? 1 : 0;
