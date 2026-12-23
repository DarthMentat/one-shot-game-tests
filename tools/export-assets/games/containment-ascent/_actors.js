// Shared driver of all characters: one entity in an otherwise empty world, played through scripts of [state, seconds, {v: speed, dir: direction relative to its face, ...}].
import { createActors } from '@game/actors'; import { LEVELS, RNG } from '@game/shared'; import { at, THREE } from '../_util.js';
export const { sin, cos, PI } = Math, TAU = PI * 2;
/** the game paints glow and a faint constant fill depending on the view: a model gets the plain glow and no fill */
export const plain = () => ({ fragment: f => f.replace('vGlow*(.35+.75*gn*gn)', 'vGlow').replace('+ (diffuseColor.rgb+.02)*uFill*(.3+.7*gn)', '') });
/** the first seed whose three random numbers (phase, build, tint/side) satisfy f */
export const seedFor = f => { for (let seed = 1; ; seed++) { const r = new RNG(seed * 7919 + 31 + 5); r.next(); if (f(r.next(), r.next())) return seed; } };
export const buildOf = seed => { const r = new RNG(seed * 7919 + 36); r.next(); return r.next(); };
const SEC = (s) => s.reduce((a, q) => a + q[1], 0);
/** Bones that swell unevenly would shear their children (glTF cannot store that): each gets an unscaled twin which takes over its name, place and children; the swelling one becomes its leaf `<name>_flesh`. */
export function rigOf(name, names, parents, split = []) { const n = names.length, N = [...names], P = parents.map(p => split.includes(p) ? n + split.indexOf(p) : p); split.forEach((b, k) => { N[n + k] = names[b]; P[n + k] = P[b]; N[b] = names[b] + '_flesh'; P[b] = n + k; }); return () => ({ name, names: N, parents: P, rebind: true, shear: .08 }); }
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
/** clip builders, rest pose and origin for one entity; ent() = its fields, pre = the state it stands in before a clip */
export function stage(scene, { player = false, ent, pre, lvl = 0, split = [] }) {
  let A, e, sim, sk; const twins = () => { if (!split.length) return; if (!sk) { scene.traverse(o => { if (o.isSkinnedMesh) sk = o.skeleton; }); for (const _ of split) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; sk.bones.push(b); sk.boneInverses.push(new THREE.Matrix4()); } sk.init(); } const n = sk.bones.length - split.length; split.forEach((b, k) => { const m = sk.bones[b].matrixWorld, q = sk.bones[n + k].matrixWorld; m.extractBasis(X, Y, Z); q.makeBasis(X.normalize(), Y.normalize(), Z.normalize()).copyPosition(m); }); }; const start = () => { A ? A.clear() : A = createActors(scene); e = { id: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, face: 0, t: 0, dur: 1, p: 0, spd: 0, gait: 0, flash: 0, hop: 0, combo: 1, flareBoost: 0, ...ent(), }; sim = { player: player ? e : null, enemies: player ? [] : [e], level: { def: LEVELS[lvl], index: lvl } }; };
  const run = (st, dur, o, t, dt, abs, first) => {
    e.state = st; e.dur = dur; e.t = t; e.p = Math.min(1, t / dur); e.combo = o.combo || 1; e.blocking = st === 'block'; const v = typeof o.v === 'function' ? o.v(e.p) : o.v || 0, a = e.face + (o.dir || 0);
    e.vx = sin(a) * v; e.vz = cos(a) * v; e.spd = v; e.gait += v * dt; e.x += e.vx * dt; e.z += e.vz * dt; e.hop = o.hop ? sin(PI * e.p) * o.hop : 0;
    if (first && o.flash) e.flash = 1; e.flash = Math.max(0, e.flash - dt * 7); o.f?.(e, first, sim); if (e.flareBoost && !o.hold) e.flareBoost = Math.max(0, e.flareBoost - dt * 1.8); A.update(dt, abs, sim); twins(); };
  /** the states of a script one after another; before it the resting state */
  const seq = (name, script, o = {}) => { let k = -1; const T = SEC(script), P = o.pre || pre; return { name, dur: T, warm: 1.2, extras: { phases: script.map((q, i) => [q[0], +SEC(script.slice(0, i)).toFixed(3)]), ...o.extras }, start: () => { k = -1; start(); }, step: (t, dt, abs) => { if (t < 0) return run(P[0], P[1] || 99, P[2] || {}, abs % (P[1] || 99), dt, abs, false); let i = 0, s = 0; while (i < script.length - 1 && t >= s + script[i][1] - 1e-6) s += script[i++][1]; const q = script[i], n = i !== k; k = i; run(q[0], q[1], q[2] || {}, t - s, dt, abs, n); } }; };
  /** one state for as long as it lasts, as a loop */
  const loop = (name, st, dur, o = {}, more = {}) => ({ name, dur, loop: true, warm: 3, blend: Math.min(.5, dur * .3), ...(typeof o.v === 'number' ? { extras: { speed: o.v } } : {}), start, step: (t, dt, abs) => run(st, o.cycle || 99, o, o.cycle ? (abs % o.cycle) : abs, dt, abs, false), ...more });
  start(); return { start, seq, loop, origin: () => at(e.x, e.y, e.z), rest: () => { start(); for (let i = 0; i < 90; i++) run(pre[0], pre[1] || 99, pre[2] || {}, i / 60, i ? 1 / 60 : 0, i / 60, false); }, get e() { return e; } };
}
