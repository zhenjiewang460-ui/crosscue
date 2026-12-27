// Turns a route into short, plain instructions that use only cues this person can perceive.
import { auditRoute, crossingTime, cueUsable, barriers } from './engine.js';

const MARKS = ['a blue clock', 'a red post box', 'a tall brick chimney', 'a heron mural', 'a stone arch', 'a yellow crane', 'a round window', 'a green kiosk'];
const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const markOf = n => MARKS[hash(n.id) % MARKS.length];

/** The cue to mention at a node: best one this person can use, in plain words. */
export function cueText(n, p) {
  const has = c => n.cues?.includes(c) && p.channels.includes(c);
  if (has('landmark')) return `Look for ${markOf(n)}.`;
  if (has('symbol')) return 'Look for the picture sign.';
  if (has('text')) return 'Look for the street sign.';
  if (has('audio')) return 'Listen for the sound beacon.';
  if (has('tactile')) return 'Feel for the guiding strips underfoot.';
  return '';
}

const side = a => (a > 0 ? 'right' : 'left');
const m5 = d => (d < 10 ? `${Math.max(1, Math.round(d))} m` : `${Math.round(d / 5) * 5} m`);

export function instructions(net, p, arcs, done = new Set()) {
  const { steps } = auditRoute(net, p, arcs, done), out = [];
  let at = 0;
  const label = a => a.l.name || net.nodes.get(a.to).name || net.nodes.get(a.from).name || '';
  steps.forEach((s, i) => {
    const l = s.arc.l, n = net.nodes.get(s.arc.from), pos = at; at += l.len;
    const x = l.features.find(f => f.type === 'crossing'), last = out.at(-1), street = label(s.arc);
    const cue = s.cue ? cueText(n, p) : '';
    if (s.seat && i && last && p.rest !== Infinity) last.rests = (last.rests || 0) + 1;
    const turn = s.turn ? `Turn ${side(s.angle)}. ` : '';
    if (x) {
      const how = { signal: 'at the signals', zebra: 'at the zebra crossing', none: 'here. There are no signals' }[x.control] || 'here';
      const t = x.control === 'signal' ? crossingTime(x, p.crossSpeed ?? p.speed) : null;
      const notes = [];
      if (t) {
        if (p.nonVisual && x.audible) notes.push('Wait for the sound, or feel the cone under the button box.');
        notes.push(t.assumed ? `Green time is not on the map. You need about ${Math.ceil(t.need)} seconds.` : `You need ${Math.ceil(t.need)} seconds. You get ${t.have}.`);
      } else notes.push('Wait until the road is clear.');
      const open = l.features.flatMap(f => barriers(f, p)).filter(b => !done.has(b.id));
      out.push({ kind: 'cross', text: `${turn}Cross ${street || 'the road'} ${how}.`, sub: notes.join(' '), cue: s.turn ? cue : '', crossing: x, barriers: open, from: pos, to: at, arcs: [s.arc], turn: s.turn, angle: s.turn ? s.angle : 0 });
      return;
    }
    const f = l.features.find(q => q.type === 'steps' || q.type === 'lift' || q.type === 'grade');
    if (f) {
      const text = f.type === 'steps' ? `${turn}Take the steps${f.count ? `. There are ${f.count}` : ''}.` : f.type === 'lift' ? `${turn}Take the lift${net.simulated ? ' over the railway' : ''}.` : `${turn}Go over the ${street}.`;
      out.push({ kind: f.type, text, sub: f.type === 'grade' ? `The slope is ${f.pct}%.` : '', cue: s.turn ? cue : '', from: pos, to: at, arcs: [s.arc], turn: s.turn, barriers: barriers(f, p).filter(b => !done.has(b.id)) });
      return;
    }
    if (last?.kind === 'walk' && !s.turn && last.street === street) { last.arcs.push(s.arc); last.to = at; last.len += l.len; last.text = `${last.head}${m5(last.len)}.`; return; }
    const head = `${turn}${i && !s.turn && !street ? 'Keep going for ' : `Go along ${street || 'the path'} for `}`;
    out.push({ kind: 'walk', street, head, len: l.len, text: `${head}${m5(l.len)}.`, sub: '', cue: s.turn || i === 0 ? cue : '', from: pos, to: at, arcs: [s.arc], turn: s.turn, angle: s.turn ? s.angle : 0 });
  });
  // Very short walks between two turns are folded into the next instruction.
  for (let i = out.length - 2; i >= 0; i--) {
    const a = out[i], b = out[i + 1];
    if (a.kind !== 'walk' || !['walk', 'cross'].includes(b.kind) || a.len >= 9 || a.cue) continue;
    const ang = (a.angle || 0) + (b.angle || 0), t = Math.abs(ang) > 35, len = a.len + b.len;
    if (b.kind === 'cross') { out.splice(i, 2, { ...b, text: `${t ? `Turn ${side(ang)}. ` : ''}${b.text.replace(/^Turn (left|right)\. /, '')}`, from: a.from, arcs: [...a.arcs, ...b.arcs], turn: t, angle: ang, rests: (a.rests || 0) + (b.rests || 0) }); continue; }
    const head = `${t ? `Turn ${side(ang)}. ` : ''}Go along ${b.street || 'the path'} for `;
    out.splice(i, 2, { ...b, head, len, text: `${head}${m5(len)}.`, from: a.from, arcs: [...a.arcs, ...b.arcs], turn: t, angle: ang, rests: (a.rests || 0) + (b.rests || 0) });
  }
  for (const s of out) if (s.rests) s.sub = [s.sub, s.rests > 1 ? `You can rest at ${s.rests} places on the way.` : s.kind === 'walk' ? 'You can rest on the way.' : 'You can rest on the far side.'].filter(Boolean).join(' ');
  out.push({ kind: 'end', text: `You have arrived at ${net.nodes.get(arcs.at(-1).to).name}.`, sub: '', from: at, to: at, arcs: [] });
  return out;
}

export const FIX_WORDS = {
  retime: ['Give a longer green', 'Is the green long enough?'], cue: ['Add a clear direction cue', 'Is there a sign or landmark?'],
  audible: ['Add a sound and cone unit', 'Is there a sound or a cone?'], tactile: ['Lay tactile paving', 'Is there tactile paving?'],
  seat: ['Add a place to rest', 'Is there a place to stop and rest?'], kerb: ['Lower the kerb', 'Is the kerb lowered?'], widen: ['Widen the footway', 'Is it wide enough?'],
  signal: ['Put in a signal crossing', 'Is there a signal crossing?'], regrade: ['Build a gentler ramp', 'Is the slope gentle?'],
  stepfree: ['Build a step-free way', 'Is there a step-free way?'], lift: ['Repair the lift', 'Does the lift work?'],
};
export const fixWord = b => FIX_WORDS[b.fix][b.status === 'unknown' ? 1 : 0];
