// The things in the dark: watcher (skeleton), skitterer and hollow (their shapes are made in shaders: morph targets).
import { createCreatures } from '@game/creatures'; import { THREE, TAU } from '@game/shared'; import { at } from '../_util.js';
const { sin, cos, max, exp } = Math, NAMES = 'pelvis,waist,chest,neck,head,upper_arm_L,forearm_L,hand_L,fingers_L,upper_arm_R,forearm_R,hand_R,fingers_R,thigh_L,shin_L,thigh_R,shin_R'.split(','), PAR = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 0, 15];
const world = o => ({ man: { x: 0, y: 0, z: 9, face: 0 }, watchers: [], skitters: [], level: { hollows: [], hAt: () => 0, bands: [{ y: 0 }] }, ...o });
// their edges dissolve into smoke in the game: a model gets the whole body
const solid = () => ({ fragment: f => f.replace('vCr.x > .001', 'false') });
const watcher = () => ({ name: 'creatures/watcher', density: 300, setup({ scene }) {
  let C, w, sim; const start = () => { C?.clear(); C ||= createCreatures(scene); w = { x: 0, z: 0, y: 0, face: 0, state: 'lurk', t: 0, v: 0, gait: 0, alpha: 1, bold: 0, reach: 0, lit: 0, band: 0, seed: 1000 }; sim = world({ watchers: [w] }); };
  const step = f => (t, dt, abs) => { w.t += dt; f?.(t, dt, w, sim); C.update(dt, abs, sim); }, set = (s, a) => { if (w.state !== s) { w.state = s; w.t = 0; } if (a) Object.assign(w, a); }; start();
  const go = (name, v, st, f) => ({ name, dur: 2.7 * 2 / v, loop: true, blend: .3, warm: 3, extras: { speed: v }, start, step: step((t, dt) => { set(st); w.gait += v * dt; w.z += v * dt; sim.man.z = w.z + 9; f?.(); }) });
  return { rest() { start(); const s = step(() => { }); for (let i = 0; i < 90; i++) s(0, 1 / 60, i / 60); }, origin: () => at(w.x, 0, w.z), skip: o => o.isInstancedMesh || o.isMesh && !o.isSkinnedMesh, rig: () => ({ name: 'watcher', names: NAMES, parents: PAR }), wrap: solid, nameOf: () => 'watcher',
    clips: [{ name: 'lurk', dur: 8, loop: true, blend: 1.2, start, step: step() }, go('stalk', 2.6, 'stalk'), { name: 'warn', dur: 2, warm: 1.5, start, step: step(t => { sim.man.z = 3.4; set(t < 0 ? 'stalk' : 'warn'); }) }, { name: 'lunge', dur: 1, warm: 1.5, extras: { distance: 2.3 }, start, step: step((t, dt) => { sim.man.z = 3.2; set(t < 0 ? 'warn' : 'lunge'); if (t > 0 && sim.man.z - w.z > .95) w.z += 8.2 * dt; }) }, { name: 'recoil', dur: 1.2, warm: 1.5, start, step: step((t, dt) => { sim.man.z = w.z0 ??= 3; set(t < 0 ? 'stalk' : 'recoil'); if (w.state === 'recoil' && w.t > .5) { w.face = Math.min(3, w.face + 5 * dt); w.z -= dt * 2.4; w.gait += dt * 2.5; } }) }] };
} });
const skitter = () => ({ name: 'creatures/skitterer', density: 420, setup({ scene }) {
  let C, q, p, sim; const start = () => { C?.clear(); C ||= createCreatures(scene); q = { x: 0, z: 0, y: 0, face: 0, v: 0, gait: 0, alpha: 1, seed: 77 }; p = { x: 0, z: 0, band: 0, state: 'gather', t: 0, list: [q] }; sim = world({ skitters: [p] }); };
  const step = (st, v) => (t, dt, abs) => { p.state = st; p.t += dt; q.v = v; q.gait += dt * v; q.z += dt * v; p.z = q.z; sim.man.z = q.z + 9; C.update(dt, abs, sim); }; start();
  return { deform: true, morphTolerance: .004, rest() { start(); const s = step('gather', 0); for (let i = 0; i < 60; i++) s(0, 1 / 60, i / 60); }, origin: () => at(q.x, 0, q.z), skip: o => o.isMesh && (o.isSkinnedMesh || !o.isInstancedMesh || !o.geometry.attributes.iA || o.count !== 1), wrap: solid, nameOf: () => 'skitterer',
    clips: [{ name: 'idle', dur: 2, loop: true, blend: .5, start, step: step('gather', 0) }, { name: 'run', dur: { min: .25, max: 2 }, loop: true, blend: .1, warm: 1, extras: { speed: 6.3 }, start, step: step('rush', 6.3) }] };
} });
const hollow = () => ({ name: 'creatures/hollow', density: 200, setup({ scene }) {
  let C, h, sim; const start = () => { C?.clear(); C ||= createCreatures(scene); h = { id: 3, x: 0, z: 0, x0: 0, z0: 0, r: 2.2, k: 1, t: 0, state: 'block', lit: 0, L: [0, 1], seed: 11 }; sim = world({}); sim.level.hollows.push(h); };
  const step = f => (t, dt, abs) => { h.t += dt; f?.(t); C.update(dt, abs, sim); }; start();
  return { deform: true, morphTolerance: .035, rest() { start(); const s = step(); for (let i = 0; i < 60; i++) s(0, 1 / 60, i / 60); }, skip: o => o.isMesh && (o.isSkinnedMesh || o.isInstancedMesh), wrap: solid, nameOf: () => 'hollow',
    clips: [{ name: 'breathe', dur: 6, loop: true, blend: 1.5, start, step: step() }, { name: 'shrink', dur: 3.4, warm: 1, fps: 20, start, step: step(t => { if (t > 0) { h.state = 'shrink'; h.lit = .4; h.k = max(0, 1 - t / 2.6); } }) }] };
} });
export const creatures = () => [watcher(), skitter(), hollow()];
