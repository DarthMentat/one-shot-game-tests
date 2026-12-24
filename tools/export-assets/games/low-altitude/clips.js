// Animation by formula: the game poses every part from a few numbers (time, distance driven, aim, recoil, doors ...). Every clip here is one of these numbers going through its range, all others at rest.
import { model } from '@game/rig';
const CH = ['rx', 'ry', 'rz', 'x', 'y', 'z'], NC = 7, PI = Math.PI, TAU = 2 * PI, { abs, max, min, sin, round } = Math;
const turnOf = d => d - TAU * round(d / TAU), smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
/** inputs that get a clip, and those that on purpose do not (they are states of a fight, or fixed for the whole file) */
const ANIMATED = new Set(['run', 'dist', 'speed', 'aim', 'aimP', 'recoil', 'open', 'charge', 'bank', 'vy', 'brake', 'gear', 'launch', 'lift', 'power', 'comps', 'dead', 'up']), FIXED = new Set(['wreck', 'damage', 'seed', 'engine']);
const UP = new Set(['cannon', 'missile', 'bomb', 'hull', 'engine']);
/** loops of kinds whose movements have unrelated rhythms: the length that keeps the main cycle exact */
const LENGTH = { fabhall: 42, carrier: 66, towercrane: 2 * TAU / .045 };
const RECOIL = { AIR: 6, GROUND: 8, NAVAL: 6, TURRETS: 6 };

/** the original animation of a model, also while an export has put its own in place */
const own = new WeakMap(); export const animOf = m => { if (!own.has(m)) own.set(m, m.anim || null); return own.get(m); };
/** poses of one look: at({ input: value }) -> flat array, 7 numbers per part */
export function poser(m, base) {
  const anim = animOf(m), names = m.parts.map(p => p.name), P = Object.fromEntries(names.map(n => [n, {}])), read = new Set();
  const spy = (o, known) => new Proxy(o, { get(t, k) { if (typeof k === 'string') { if (known && !known.has(k)) throw new Error(`${m.kind}: the animation reads "${k}", which the exporter does not know`); read.add(k); } return t[k]; } });
  const known = new Set([...ANIMATED, ...FIXED]);
  return { read, at(input = {}) {
    for (const n of names) Object.assign(P[n], { rx: 0, ry: 0, rz: 0, x: 0, y: 0, z: 0, hide: false }); const e = { ...base, ...input }, t = e.run ?? 0; if (e.comps) e.comps = spy(Object.fromEntries(Object.entries(e.comps).map(([n, c]) => [n, spy({ ...c, ...(input.comps?.[n] || {}) }, known)])), null); if (e.up) e.up = spy(e.up, UP);
    anim?.(spy(e, known), P, t); const o = new Float64Array(names.length * NC); names.forEach((n, i) => { CH.forEach((c, k) => { o[i * NC + k] = P[n][c]; }); o[i * NC + 6] = P[n].hide ? 1 : 0; }); return o;
  } };
}
export const applyPose = (m, o) => m.parts.forEach((p, i) => { const q = m.pose[i]; CH.forEach((c, k) => { q[c] = o[i * NC + k]; }); q.hide = o[i * NC + 6] > .5; });
const isAngle = d => d % NC < 3, diff = (a, b, d) => isAngle(d) ? abs(turnOf(a - b)) : abs(a - b), same = (a, b, tol = 1e-4) => a.every((v, d) => diff(v, b[d], d) < tol);

/** a loop of any length from movements that each have their own period: every movement is slowed or hurried by a few per cent so that all are back at the start together; what never repeats is faded over */
function loop(f, { limit = 110, want = null, least = 2 } = {}) {
  const S = 1 / 240, n = round(limit * 2 / S), F = Array.from({ length: n + 1 }, (_, i) => f(i * S)), D = F[0].length, act = []; for (let d = 0; d < D; d++) { let a = Infinity, b = -Infinity, step = 0; for (let i = 0; i <= n; i++) { const v = F[i][d]; if (v < a) a = v; if (v > b) b = v; if (i) step = max(step, diff(v, F[i - 1][d], d)); } if (b - a > 1e-6) { if (d % NC === 6) throw new Error('a part appears and disappears while idle'); act.push({ d, amp: isAngle(d) && b - a > TAU ? PI : b - a, step }); } }
  if (!act.length) return null; const probe = Array.from({ length: 97 }, (_, i) => (i * .61803399 % 1) * limit);
  for (const q of act) {
    const err = (P, exact) => { const e = probe.map(r => exact ? diff(f(r + P)[q.d], f(r)[q.d], q.d) : diff(F[round((r + P) / S)][q.d], F[round(r / S)][q.d], q.d)).sort((a, b) => a - b); return e[92] / q.amp; }; let away = false, best = null;
    for (let i = 1, a = err(S), b = err(2 * S); i * S < limit - 2 * S; i++) { const c = err((i + 2) * S); if (b > .3) away = true; if (away && b <= a && b <= c && b < .3) { let lo = i * S, hi = (i + 2) * S; for (let k = 0; k < 40; k++) { const u = lo + (hi - lo) / 3, v = hi - (hi - lo) / 3; if (err(u, true) < err(v, true)) hi = v; else lo = u; } if (err((lo + hi) / 2, true) < .012) { best = (lo + hi) / 2; break; } } a = b; b = c; } q.T = best;
  }
  const T = act.filter(q => q.T).map(q => q.T); let L = want; if (!L) { const top = max(least, ...T, act.some(q => !q.T) ? 12 : 0); let bad = Infinity; for (let x = top; x <= top * 2.2 && bad > .02; x += top / 400) { const e = max(0, ...T.map(P => abs(x / P / round(x / P) - 1))); if (e < bad - 1e-9) { bad = e; L = x; } } }
  let fast = false; for (const q of act) { q.k = q.T ? round(L / q.T) * q.T / L : 1; if (q.k === 0) q.k = q.T / L; if (q.T && q.T < .25 || q.step > .12 * (isAngle(q.d) ? 2 : 1) && q.step > q.amp * .2) fast = true; } const fade = L * .25, zero = f(0);
  const at = t => { const o = zero.slice(); for (const q of act) { if (q.T) { o[q.d] = f(t * q.k)[q.d]; continue; } let v = f(t)[q.d]; if (t > L - fade) { const w = f(t - L)[q.d], u = smooth((t - L + fade) / fade); v += (isAngle(q.d) ? turnOf(w - v) : w - v) * u; } o[q.d] = v; } return o; };
  return { L, at, fast, off: max(0, ...act.map(q => q.T ? abs(q.k - 1) : 0)), faded: act.filter(q => !q.T).length };
}

/** list of { name, dur, loop, fps, pose(t), extras } for one look */
export function clipsOf(m, base, pose) {
  const c = m.cat, rest = pose.at(), out = [], add = (name, dur, f, o = {}) => { const g = t => pose.at(f(min(1, t / dur))); if ([0, .25, .5, .75, 1].every(u => same(g(u * dur), rest))) return null; out.push({ name, dur, loop: false, fps: 30, pose: g, ...o }); return true; };
  const cyc = (name, f, o, extras) => { const q = loop(f, o); if (q) out.push({ name, dur: q.L, loop: true, fps: q.fast ? 60 : 30, pose: q.at, extras: { ...extras, ...(q.off > .001 ? { tempoOff: +q.off.toFixed(3) } : {}) }, info: q }); }, comp = (n, v) => ({ comps: { [n]: v } }), has = k => pose.read.has(k);
  pose.at({ charge: .5, open: .5, recoil: .5, speed: 1, dist: 1, power: .5 });
  cyc('idle', r => pose.at({ run: r }), { want: LENGTH[m.kind] });
  const speed = c.speed || 16; if (has('dist')) cyc('drive', r => pose.at({ dist: r * speed, speed }), { limit: 12, least: .5 }, { unitsPerSecond: speed });
  if (has('speed')) { if (!has('dist')) add('accelerate', 1.5, u => ({ speed: speed * u }), { extras: { unitsPerSecond: [0, speed] } }); }
  const guns = (pre, set, rate, start, wide) => {
    const dur = TAU / rate, a = t => pose.at(set({ aim: start + TAU * min(1, t / dur) })); if (!same(a(dur / 4), a(0)) || !same(a(dur / 2), a(0))) out.push({ name: pre + 'turn', dur, loop: same(a(0), a(dur)), fps: 30, pose: a, extras: { radians: [0, TAU] } });
    const lo = wide ? -.8 : -.2, hi = 1.2; add(pre + 'elevate', 1.4, u => set({ aimP: lo + (hi - lo) * u }), { extras: { radians: [lo, hi] } });
  };
  if (m.anim !== null && has('aim')) guns('', v => v, c.turn && c.group === 'TURRETS' ? c.turn : 1.2, 0, c.air); const kick = c.kind === 'fighter' ? 14 : RECOIL[c.group] || 6; if (has('recoil')) add('fire', 1 / kick, u => ({ recoil: 1 - u }), { fps: 60 });
  add('open', c.kind === 'fighter' ? .125 : 1.2, u => ({ open: c.kind === 'fighter' ? u : smooth(u) }), { fps: c.kind === 'fighter' ? 60 : 30 }); add('charge', .85, u => ({ charge: u }));
  const wave = (k, a) => { const f = t => pose.at({ [k]: a * sin(TAU * t / 4) }); if (!same(f(1), rest)) out.push({ name: k === 'bank' ? 'bank' : 'climb', dur: 4, loop: true, fps: 30, pose: f, extras: { [k]: [a, -a] } }); }; wave('bank', 1); wave('vy', 5);
  add('brake', .2, u => ({ brake: u }), { fps: 60 }); add('gear', .625, u => ({ gear: u })); add('power_down', .9, u => ({ power: 1 - u })); for (const k of ['launch', 'lift']) add('launch', 4, u => ({ [k]: 45 * u * u }), { extras: { usedByGame: false } });
  for (const n of Object.keys(c.comps || {})) {
    const i = m.index[n], start = i == null ? 0 : rest[i * NC + 1]; guns(n + '_', v => comp(n, v.aim == null ? { ...v, aim: start } : v), 1.2, start); add(n + '_fire', .25, u => comp(n, { recoil: 1 - u }), { fps: 60 }); add(n + '_charge', .85, u => comp(n, { charge: u })); add(n + '_destroyed', .1, u => u > .4 ? comp(n, { dead: true }) : {}, { fps: 60 });
  }
  return { clips: out, rest };
}

/** does this look move by itself while nothing happens (that is: does its file have a clip `idle`)? */
const moving = new Map(); export function idles(kind, v) { const k = kind + v; if (!moving.has(k)) { const m = model(kind, v); let r = false; if (animOf(m)) { const c = m.cat.comps, p = poser(m, { ...REST, kind, variant: v, comps: c && Object.fromEntries(Object.keys(c).map(n => [n, { hp: 1, max: 1, dead: false }])) }), a = p.at({ run: 0 }); r = [.37, 1.9, 5.3, 13.1, 31.7, 77.7].some(t => !same(p.at({ run: t }), a, 1e-6)); } moving.set(k, r); } return moving.get(k); }
/** everything the animations read, at rest */
export const REST = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, seed: 0, run: 0, speed: 0, dist: 0, power: 1, engine: 1, damage: 0, wreck: 0, heat: 0, off: {} };
