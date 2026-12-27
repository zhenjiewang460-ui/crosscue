// Makes release/crosscue-1.0.0/ and a zip beside it. Stops if a file is missing or holds a private path or an email address.
// `node tools/release.mjs verify <folder>` checks a copy against its own list of SHA-256 hashes.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { spawnSync } from 'node:child_process';
const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
if (process.argv[2] === 'verify') {
  const d = process.argv[3], rows = fs.readFileSync(path.join(d, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').map(l => l.split('  '));
  const bad = rows.filter(([h, f]) => !fs.existsSync(path.join(d, f)) || sha(path.join(d, f)) !== h);
  console.log(bad.length ? `CHANGED OR MISSING: ${bad.map(b => b[1]).join(', ')}` : `${rows.length} files match`); process.exit(bad.length ? 1 : 0);
}
const NAME = 'crosscue-1.0.0', OUT = `release/${NAME}`;
const KEEP = ['README.md', 'LICENSE', 'package.json', 'src', 'tests', 'tools', 'data', 'dist', 'docs', 'results', 'media/screenshots', 'media/cover.png', 'media/crosscue-demo.mp4', 'media/crosscue-demo.srt', 'media/narration.json'];
fs.rmSync('release', { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
for (const k of KEEP) { if (!fs.existsSync(k)) throw new Error(`missing: ${k}`); fs.cpSync(k, `${OUT}/${k}`, { recursive: true }); }
const files = walk(OUT), bad = [];
for (const f of files) if (!/\.(png|mp4)$/.test(f)) { const t = fs.readFileSync(f, 'utf8'), m = t.match(/[A-Za-z]:[\\/]+Users[\\/]|\/home\/\w+\/|[\w.+-]+@[\w-]+\.(com|org|net|edu|ac\.uk)\b/g); if (m) bad.push(`${f}: ${[...new Set(m)].slice(0, 5).join(', ')}`); }
if (bad.length) { console.log('PRIVATE DATA?\n' + bad.join('\n')); process.exit(1); }
fs.writeFileSync(`${OUT}/SHA256SUMS.txt`, files.map(f => `${sha(f)}  ${path.relative(OUT, f).replace(/\\/g, '/')}`).join('\n') + '\n');
const z = spawnSync(process.platform === 'win32' ? `${process.env.SystemRoot}\\System32\\tar.exe` : 'zip', process.platform === 'win32' ? ['-a', '-cf', `${NAME}.zip`, NAME] : ['-qr', `${NAME}.zip`, NAME], { cwd: 'release', encoding: 'utf8' });
if (z.status) throw new Error(z.stderr || 'zip failed');
console.log(`${files.length} files, zip ${(fs.statSync(`release/${NAME}.zip`).size / 1e6).toFixed(1)} MB, sha256 ${sha(`release/${NAME}.zip`)}`);
