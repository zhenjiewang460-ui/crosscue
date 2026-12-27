// Mutation check: break the engine on purpose, one line at a time, in a temporary copy.
// A useful test suite must fail every time.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const M = [
  ['unknown counts as pass', "if (v == null) add(fix, 'unknown', why); else if", 'if'],
  ['no start delay when retiming', 'const need = START_DELAY_S + f.width / speed;', 'const need = f.width / speed;'],
  ['seat reserve never resets', "let rest = seat || !L ? 0 : L.rest", "let rest = !L ? 0 : L.rest"],
  ['seat reserve ignored', 'if (rest + l.len > p.rest) { const b', 'if (false) { const b'],
  ['cue memory off by one', '++hold > p.hold) {\n          const b', '++hold >= p.hold) {\n          const b'],
  ['cue does not refresh memory', 'if (cue) hold = 0;\n        else if (turn && ++hold > p.hold) {\n          const b', 'if (turn && ++hold > p.hold) {\n          const b'],
  ['dominance ignores seat reserve', '&& M.rest <= rest && M.hold', '&& M.hold'],
  ['dominance ignores cue memory', 'M.rest <= rest && M.hold <= hold &&', 'M.rest <= rest &&'],
  ['raised kerb also needs tactile', "if (p.nonVisual && f.kerb !== 'raised')", 'if (p.nonVisual)'],
  ['same barrier charged twice', '!done.has(b.id) && !ids.includes(b.id)', '!done.has(b.id)'],
  ['detour limit ignored', 'if (time + (left.get(arc.to) ?? INF) > limit) continue;', ''],
  ['planner ignores budget', 'if (spent + cost > budget) return null;', ''],
  ['fixes sorted by time before effort', 'x.pts !== y.pts ? x.pts < y.pts : x.cost < y.cost', 'x.cost < y.cost'],
];
const src = fs.readFileSync('src/engine.js', 'utf8').replace(/\r\n/g, '\n'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'crosscue-mut-'));
const run = ([name, from, to], i) => new Promise(ok => {
  if (src.split(from).length < 2) return ok([name, 'PATTERN NOT FOUND']);
  const d = path.join(root, String(i)); fs.cpSync('src', path.join(d, 'src'), { recursive: true }); fs.cpSync('tests', path.join(d, 'tests'), { recursive: true });
  fs.mkdirSync(path.join(d, 'data')); for (const f of ['osm-raw-kingscross.json', 'kings-cross.json']) fs.copyFileSync(`data/${f}`, path.join(d, 'data', f));
  fs.copyFileSync('package.json', path.join(d, 'package.json')); fs.writeFileSync(path.join(d, 'src/engine.js'), src.replace(from, () => to));
  const c = spawn(process.execPath, ['--test', 'tests/engine.test.js', 'tests/planner.test.js'], { cwd: d }), k = setTimeout(() => { c.kill(); }, 60000);
  let o = ''; c.stdout.on('data', x => o += x); c.on('close', code => { clearTimeout(k); ok([name, code ? 'caught' : 'SURVIVED', (o.match(/^\s*✖ .*?(?= \()/m) || o.match(/not ok \d+ - .*/) || [''])[0].trim()]); });
});
const res = [], q = M.map((m, i) => [m, i]);
await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const [m, i] = q.shift(); res[i] = await run(m, i); } }));
fs.rmSync(root, { recursive: true, force: true });
const text = res.map(r => `${r[1].padEnd(9)} ${r[0]}${r[2] ? '  <- ' + r[2] : ''}`).join('\n') + `\n${res.filter(r => r[1] === 'caught').length}/${M.length} mutations caught`;
console.log(text); fs.mkdirSync('results', { recursive: true }); fs.writeFileSync('results/mutation-log.txt', text + '\n');
