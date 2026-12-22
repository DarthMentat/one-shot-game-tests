// Actor viewer. Live scene by default; `sheet(name)` (via --eval) shows a frozen contact sheet of poses.
//   node test/shot.mjs test/t_actors.js shots/live --w 1920 --h 1080 --at 1,2,3
//   node test/shot.mjs test/t_actors.js shots/walk --w 1920 --h 1080 --at .5 --eval "sheet('walk')"
import { THREE, GeoBuilder, patchMaterial, uniforms, LEVELS, TAU } from '../src/shared.js'; import { createRender } from '../src/render.js'; import { createActors } from '../src/actors.js';
const R = createRender(document.getElementById('c')); R.rig.setTheme(LEVELS[0]);
const gb = new GeoBuilder(); for (let x = -14; x < 14; x++) for (let z = -14; z < 14; z++) gb.box(.985, .4, .985, { color: (x * 7 + z * 3) % 5 ? 0x5a626b : 0x525a63, pos: [x + .5, -.2, z + .5] });
const floor = new THREE.Mesh(gb.build(), patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }))); floor.receiveShadow = true; R.scene.add(floor);
const lamps = [{ kind: 'wall', x: -6, y: 2.6, z: -5.6, color: 0xff9a42, intensity: 26, range: 9, flicker: 0, seed: 1, shadow: true }, { kind: 'fire', x: -6.4, y: 1.6, z: 5, color: 0xff7a2a, intensity: 26, range: 9, flicker: .5, seed: 2, shadow: true }, { kind: 'cold', x: 6, y: 1.8, z: -5.4, color: 0x4f9dff, intensity: 14, range: 7, flicker: 0, seed: 3 }];
const fl = new THREE.Vector3(), b0 = new THREE.Vector3(), b1 = new THREE.Vector3(); let nid = 1;
const mkP = (o) => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, face: 0, r: .38, hp: 100, maxHp: 100, upg: { health: 0, blade: 0, flare: 0 }, state: 'move', t: 0, dur: 0, p: 0, combo: 1, spd: 0, gait: 0, flash: 0, flareBoost: 0, ...o });
const mkE = (kind, o) => ({ id: nid++, kind, x: 0, y: 0, z: 0, vx: 0, vz: 0, face: 0, r: .4, hp: 9, maxHp: 9, state: 'idle', t: 0, dur: 1, p: 0, spd: 0, gait: 0, flash: 0, gen: 0, variant: 0, seed: nid * 13, hop: 0, blocking: false, aware: true, ...o });
/** script = [[state, dur, {speed, dir (relative to face), combo...}], ...]; advances entity by dt */
function play(e, script, dt) {
  if (e._i === undefined) { e._i = -1; e._e = 0; e.t = 1e9; }
  if (e._i < 0 || e.t + dt >= script[e._i][1]) { e._i = (e._i + 1) % script.length; e.t = 0; } else e.t += dt;
  const [st, dur, o = {}] = script[e._i]; e.state = st; e.dur = dur; e.p = e.t / dur; e.combo = o.combo || 1; const v = o.v || 0, a = e.face + (o.dir || 0) + (o.turn || 0) * e.t; if (o.turn) e.face += o.turn * dt;
  e.vx = Math.sin(a) * v; e.vz = Math.cos(a) * v; e.spd = v; e.gait += v * dt; e.x += e.vx * dt; e.z += e.vz * dt; e.hop = o.hop ? Math.sin(Math.PI * Math.min(1, e.p)) : 0; e.blocking = st === 'block';
  e.flash = o.flash && e.t < .12 ? 1 - e.t / .12 : 0; e.flareBoost = st === 'flare' ? Math.sin(Math.PI * e.p) : 0;
}
let sets = [], frozen = false, mode = 'live', T = 0;
const clearAll = () => { for (const s of sets) s.A.dispose(); sets = []; for (const l of lines) { R.scene.remove(l); l.geometry.dispose(); } lines.length = 0; };
const lines = [];
/** one isolated actor simulated for `until` seconds then moved back to (x,z) */
function still(ent, isP, script, until, x, z, arc) {
  const A = createActors(R.scene), sim = { player: isP ? ent : null, enemies: isP ? [] : [ent], level: { def: LEVELS[ent.lvl || 0], index: ent.lvl || 0 } }; let t = 0; const dt = 1 / 120, pts = [];
  const x0 = x, z0 = z; ent.x = x; ent.z = z; const pre = ent.pre || 0; if (pre) { for (; t < pre; t += dt) { play(ent, ent.preS, dt); ent.x = x0; ent.z = z0; A.update(dt, t, sim); } ent._i = undefined; }
  const te = t + until; for (; t < te; t += dt) { play(ent, script, dt); ent.x = x0; ent.z = z0; A.update(dt, t, sim); if (arc) { A.getBlade(b0, b1); pts.push(b0.clone(), b1.clone()); } }
  if (arc) { const g = new THREE.BufferGeometry().setFromPoints(pts.slice(-arc * 2)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: new THREE.Color(1.2, .35, .1) })); lines.push(l); R.scene.add(l); }
  sets.push({ A, sim });
}
const rt = R.right, dn = new THREE.Vector3(1, 0, 1).normalize();
/** grid of cells in screen axes */
const grid = (n, cols, sx, sy, f) => { const rows = Math.ceil(n / cols); for (let i = 0; i < n; i++) { const c = i % cols - (cols - 1) / 2, r = Math.floor(i / cols) - (rows - 1) / 2; f(i, rt.x * c * sx + dn.x * r * sy, rt.z * c * sx + dn.z * r * sy); } };
const F = Math.PI / 4; // facing the camera
const SHEETS = {
  walk: () => { cam(1.55); grid(16, 8, 2.05, 4.6, (i, x, z) => still(mkP({ face: i < 8 ? F + Math.PI / 2 : F }), true, [['move', 99, { v: 4.2 }]], .7142 + i % 8 / 8 * 1.5 / 4.2, x, z)); },
  walkslow: () => { cam(1.55); grid(16, 8, 2.05, 4.6, (i, x, z) => still(mkP({ face: i < 8 ? F + Math.PI / 2 : F + Math.PI }), true, [['move', 99, { v: 1.6 }]], 1.875 + i % 8 / 8 * 1.5 / 1.6, x, z)); },
  idle: () => { cam(1.9); grid(12, 6, 2.3, 4, (i, x, z) => still(mkP({ face: F + i * TAU / 6, upg: i < 6 ? { health: 0, blade: 0, flare: 0 } : { health: i % 5, blade: i % 5, flare: i % 5 } }), true, [['move', 99, {}]], 1 + i * .4, x, z)); },
  states: () => { cam(1.55); const S = [['dodge', .42, { v: 7 }], ['hurt', .35, {}], ['inject', .8, {}], ['flare', .5, {}], ['use', .8, {}]], n = 8; for (const [j, s] of S.entries()) for (let i = 0; i < n; i++) { const x = (i - 3.5) * 2, z = (j - 2) * 3; still(mkP({ face: F + .6, pre: .4, preS: [['move', 9, {}]] }), true, [s], s[1] * (i + .5) / n, rt.x * x + dn.x * z, rt.z * x + dn.z * z); } },
  dead: () => { cam(1.55); grid(16, 8, 2.05, 4.6, (i, x, z) => still(mkP({ face: i < 8 ? F + .8 : F - 2, pre: .4, preS: [['move', 9, {}]] }), true, [['dead', 99, {}]], .1 + i % 8 * .19, x, z)); },
};
for (const c of [1, 2, 3]) SHEETS['atk' + c] = () => { cam(1.3); grid(16, 8, 2.6, 5.6, (i, x, z) => { const d = c === 3 ? .6 : .42; still(mkP({ face: i < 8 ? F : F + Math.PI * .75, pre: .4, preS: c === 1 ? [['move', 9, {}]] : [['attack', .4, { combo: c - 1 }]] }), true, [['attack', d, { combo: c }]], d * (.06 + (i % 8) * .125), x, z, i % 8 === 7 ? 999 : 0); }); };
const E = (kind, o, list) => () => { cam(o.zoom || 1.5); const n = o.n || 8, rows = list.length; list.forEach((s, j) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (o.sx || 2), z = (j - (rows - 1) / 2) * (o.sz || 3.2), a = s[3] || 0; still(mkE(kind, { face: (o.face ?? F + .5) + (o.spin ? i * TAU / n : 0), variant: o.vars ? i % o.vars : o.variant || 0, seed: 11 + i * 7, gen: o.gen || 0, lvl: o.lvl || 0, pre: .5, preS: [['idle', 9, {}]] }), false, [[s[0], s[1], s[2]]], a + s[1] * (i + .5) / n, rt.x * x + dn.x * z, rt.z * x + dn.z * z); } }); };
Object.assign(SHEETS, {
  subj: E('subject', { zoom: 1.7, vars: 4, spin: 1 }, [['idle', 3, {}], ['chase', 1.2, { v: 1.9 }]]),
  subjA: E('subject', { zoom: 1.35 }, [['chase', .8, { v: 1.8 }, .8], ['windup', .65, {}], ['swing', .18, {}], ['recover', .7, {}]]),
  subjB: E('subject', { zoom: 1.35, vars: 4 }, [['block', .8, {}], ['stagger', .5, { v: 1.5, dir: Math.PI, flash: 1 }], ['recoil', .7, { v: 2, dir: Math.PI }], ['windup', .65, {}]]),
  verm: E('vermin', { zoom: 2, vars: 2, spin: 1, sz: 2.4 }, [['idle', 2, {}], ['prowl', 1, { v: 2.2 }]]),
  vermA: E('vermin', { zoom: 1.7, sz: 2 }, [['prowl', .4, { v: 3 }, .4], ['dart', .3, { v: 8 }], ['bite', .3, {}], ['stagger', .4, {}], ['recoil', .6, { v: 3.5, dir: Math.PI }]]),
  amor: E('amorph', { zoom: 1.5 }, [['idle', 3, {}], ['hop', .6, { v: 2, hop: 1 }], ['squash', .5, {}], ['leap', .5, { v: 6, hop: 1 }]]),
  amorB: E('amorph', { zoom: 1.7, gen: 1, lvl: 4 }, [['idle', 3, {}], ['stagger', .4, { flash: 1 }], ['recoil', .6, { v: 2, dir: Math.PI }]]),
});
for (const v of [0, 1, 2]) {
  SHEETS[`boss${v}`] = E('boss', { zoom: 1.15, variant: v, n: 6, sx: 4, sz: 6, spin: 1 }, [['idle', 3, {}], ['chase', 1.2, { v: 1.9 }, .5]]);
  SHEETS[`boss${v}A`] = E('boss', { zoom: .85, variant: v, n: 6, sx: 4.4, sz: 5 }, [['slamWind', .9, {}], ['slam', .5, {}], ['chargeWind', .8, {}], ['charge', .7, { v: 8 }]]);
  SHEETS[`boss${v}C`] = E('boss', { zoom: .85, variant: v, n: 6, sx: 4.4, sz: 5 }, [['stunned', .75, {}], ['stagger', .5, {}], ['slamWind', .9, {}]]);
  SHEETS[`boss${v}B`] = E('boss', { zoom: .85, variant: v, n: 6, sx: 4.4, sz: 5 }, [['spitWind', .7, {}], ['spit', .5, {}], ['summon', 1.2, {}], ['dying', 1.6, {}]]);
}
function cam(z) { R.camera.zoom = z; R.camera.updateProjectionMatrix(); }
window.sheet = (name) => { if (mode === name) return; clearAll(); if (ax) ax.dispose(); ax = null; mode = name; frozen = true; R.rig.hemi.intensity = 3.2; R.rig.key.intensity = 3.2; R.rig.key.color.set(0xffe2c0); R.rig.key.position.set(.2, 1, .75); SHEETS[name](); R.focus.set(0, .7, 0); return name; };
// ---------- live scene
const P = mkP({ face: F }), pScript = [['move', 1.2, {}], ['move', 1.4, { v: 4.2, turn: 1.2 }], ['attack', .42, { combo: 1, v: .8 }], ['attack', .42, { combo: 2, v: .8 }], ['attack', .6, { combo: 3, v: .6 }], ['move', .5, {}], ['flare', .5, {}], ['dodge', .42, { v: 7 }], ['hurt', .35, {}], ['inject', .8, {}], ['move', 1.2, { v: 4.2, turn: 2.4 }], ['use', .8, {}]];
const live = { player: P, enemies: [], level: { def: LEVELS[0], index: 0 } }, scr = new Map();
const add = (k, o, s) => { const e = mkE(k, o); live.enemies.push(e); scr.set(e, s); };
const sub = [['chase', 1.4, { v: 1.9 }], ['windup', .65, {}], ['swing', .18, {}], ['recover', .7, {}], ['block', .7, {}], ['chase', 1.4, { v: 1.9, dir: Math.PI }], ['stagger', .4, { flash: 1 }]];
[0, 1, 2, 3].forEach(v => add('subject', { variant: v, x: -3 + v * 2, z: v % 2 ? -2.6 : -3.4, face: v * .3 }, sub));
add('vermin', { x: 3, z: 1.5, face: -2, variant: 0 }, [['prowl', 1, { v: 2.5, turn: 1.5 }], ['dart', .3, { v: 8 }], ['bite', .3, {}], ['retreat', .7, { v: 3, dir: 3 }], ['idle', .7, {}]]);
add('vermin', { x: -3, z: 2.2, face: 2, variant: 1 }, [['idle', 1.2, {}], ['prowl', 1, { v: 2.5, turn: -1.5 }], ['recoil', .5, { v: 3, dir: 3 }]]);
add('amorph', { x: 1, z: 4, face: 2.5, r: .62 }, [['idle', 1, {}], ['hop', .6, { v: 1.5, hop: 1 }], ['squash', .5, {}], ['leap', .5, { v: 3, hop: 1 }]]); add('amorph', { x: -1.8, z: 4, face: 1.5, gen: 1, r: .42 }, [['hop', .6, { v: 1.2, hop: 1, turn: 2 }]]);
let last = performance.now(), ax = null, sample = [];
window.boss = (v) => { if (live.enemies.at(-1).kind === 'boss') live.enemies.pop(); add('boss', { variant: v, x: -4.6, z: -.4, face: 1.4, r: 1.15 }, [['idle', 1, {}], ['slamWind', .9, {}], ['slam', .5, {}], ['chase', 1.2, { v: 1.2, turn: .4 }], ['spitWind', .7, {}], ['spit', .5, {}]]); return v; };
(function frame() {
  requestAnimationFrame(frame); const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  if (!frozen) {
    if (!ax) ax = createActors(R.scene); play(P, pScript, dt); P.x *= .985; P.z *= .985; for (const e of live.enemies) play(e, scr.get(e), dt);
    const c0 = performance.now(); ax.update(dt, T, live); sample.push(performance.now() - c0); if (sample.length > 90) sample.shift(); ax.getFlare(fl); uniforms.uPlayer.value.set(P.x, 1, P.z); R.focus.set(P.x * .3, .6, P.z * .3); R.rig.setFlare(fl.x, fl.y + .3, fl.z, 1, P.flareBoost, T, dt);
  } else R.rig.setFlare(0, 60, 0, 1, 0, T, dt);
  R.rig.update(dt, T, frozen ? [] : lamps, 0, 0); R.render(dt, T);
  window.info = { calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, ms: +(sample.reduce((a, b) => a + b, 0) / sample.length).toFixed(3), state: P.state };
})();
