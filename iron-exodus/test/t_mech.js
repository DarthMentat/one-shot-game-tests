// Mech viewer. Default: the real simulation (autopilot) in the plain block city, camera on the mech.
//   node test/shot.mjs test/t_mech.js shots/mech --w 1600 --h 900 --at 1,2,3 [--eval "zoom(3)"]
//   node test/shot.mjs test/t_mech.js shots/walk --w 1600 --h 900 --at .5 --eval "sheet('walk')"      sheets: see SHEETS below; sheet(name, zoom) overrides the zoom
//   node test/shot.mjs test/t_mech.js shots/m --at .5 --eval "slide()"                                  foot sliding, IK error, output deviations over 240 s of real play
import { THREE, GeoBuilder, patchMaterial, uniforms, clamp, angDiff } from '../src/shared.js'; import { createRender } from '../src/render.js'; import { Sim, ATK } from '../src/sim.js'; import { createMech } from '../src/mech.js';
const R = createRender(document.getElementById('c')), DT = 1 / 60, F = Math.PI / 4, live = new Sim(window.SEED ?? 11), hero = createMech(R.scene); let mode = 'live', z0 = 1, T = 0, city = null, blocks = null, lvl = null;
const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { cutaway: true }), show = g => { const m = new THREE.Mesh(g.build(), mat); m.castShadow = m.receiveShadow = true; R.scene.add(m); return m; };
function buildCity(L) {
  const g = new GeoBuilder(), D = L.def; for (const a of L.walk) g.box(a.x1 - a.x0, .2, a.z1 - a.z0, { color: D.asphalt, pos: [(a.x0 + a.x1) / 2, -.1, (a.z0 + a.z1) / 2] });
  for (const l of L.lots) { if (l.low) continue; const w = (l.x1 - l.x0) / l.nx, d = (l.z1 - l.z0) / l.nz; for (let j = 0; j < l.nz; j++) for (let i = 0; i < l.nx; i++) { const h = Math.max(.65, l.hs[i + j * l.nx]); g.box(w, h, d, { color: D.concrete, pos: [l.x0 + (i + .5) * w, h / 2, l.z0 + (j + .5) * d] }); } }
  for (const p of L.props) { const r = Math.abs(Math.sin(p.rot)) > .5; g.box(r ? p.d : p.w, p.h, r ? p.w : p.d, { color: D.accent2, pos: [p.x, p.h / 2, p.z] }); } return show(g);
}
const foe = (() => { const g = new GeoBuilder(); g.box(.8, .7, .7, { color: 0x3c4038, pos: [0, 1.05, 0] }); for (const s of [-1, 1]) g.box(.2, .7, .3, { color: 0x282b2c, pos: [s * .28, .35, 0] }); return g.build(); })(), foes = [];
const zoom = window.zoom = z => { z0 = z; R.camera.zoom = z; R.camera.updateProjectionMatrix(); return z; };
function frame() {
  requestAnimationFrame(frame); T += DT;
  if (mode === 'live') {
    live.step(DT); live.events.length = 0; const p = live.player, o = hero.out; if (live.level !== lvl) { lvl = live.level; if (city) { R.scene.remove(city); city.geometry.dispose(); } city = buildCity(lvl); R.rig.setTheme(lvl.def); }
    hero.update(DT, T, live); uniforms.uPlayer.value.set(p.x, 1, p.z); R.focus.set(p.x, .9, p.z); beam(o, p.aim, p); R.rig.update(DT, T, lvl.lamps, p.x, p.z);
    while (foes.length < live.enemies.length) { const m = new THREE.Mesh(foe, mat); m.castShadow = true; R.scene.add(m); foes.push(m); } foes.forEach((m, i) => { const e = live.enemies[i]; m.visible = !!e; if (e) { m.position.set(e.x, 0, e.z); m.rotation.y = e.face; m.scale.setScalar(e.r / .55); } });
  } else R.rig.update(DT, T, LAMPS, 0, 0);
  R.render(DT, T);
}
const beam = (o, aim, p) => R.rig.setMech((o.lampL.x + o.lampR.x) / 2, (o.lampL.y + o.lampR.y) / 2, (o.lampL.z + o.lampR.z) / 2, aim, o.tilt, o.roll, p.upg.light, p.pulse, p.state === 'dead' ? 0 : 1, T);
const LAMPS = [{ kind: 'fire', x: -7, y: 1.6, z: -6, color: 0xff8a3a, intensity: 26, range: 12, flicker: 0, shadow: true }, { kind: 'flood', x: 7, y: 2.6, z: 5, color: 0xffa050, intensity: 24, range: 12, flicker: 0, shadow: true }, { kind: 'post', x: 6, y: 2, z: -7, color: 0x7fb4e8, intensity: 14, range: 9, flicker: 0 }];

// ---------------------------------------------------------- pose sheets: every cell is its own real simulation, run twice (the first run finds out where it ends)
/** o: {at: seconds, face, aim, upg:[a,w,l], hp, move:t=>[x,z], act:[[t, fn(sim,p)]], tgt: melee target ahead} */
function cell(o, x, z) {
  const go = (ox, oz, M) => {
    const s = new Sim(5), p = s.player, a = s.level.areas[0]; s.mode = 'player'; s.hunt = () => {}; s.updateWorld = () => {}; s.interact = () => {}; s.nav.resolve = () => false; s.enemies = []; p.x = a.cx; p.z = a.cz; p.hp = o.hp ?? 10; p.kits = 0; p.face = p.aim = o.face ?? 0; if (o.upg) [p.upg.armor, p.upg.weapon, p.upg.light] = o.upg;
    if (o.tgt) s.aimTarget = () => ({ x: p.x + Math.sin(p.face) * o.tgt, z: p.z + Math.cos(p.face) * o.tgt, r: .5, vx: 0, vz: 0 }); if (o.aim != null) s.aimTarget = () => ({ x: p.x + Math.sin(o.aim) * 5, z: p.z + Math.cos(o.aim) * 5, r: .5, vx: 0, vz: 0 });
    let t = 0, i = 0; const acts = o.act || [], view = Object.create(s); view.player = Object.create(p); Object.defineProperties(view.player, { x: { get: () => p.x + ox }, z: { get: () => p.z + oz } });
    for (; t < o.at; t += DT) { const inp = { mx: 0, mz: 0 }, m = o.move && o.move(t); if (m) [inp.mx, inp.mz] = m; while (i < acts.length && t >= acts[i][0]) acts[i++][1](s, p, inp); s.step(DT, inp); if (M) M.update(DT, t, view); } return [p, view.player];
  };
  const [p] = go(0, 0, null), M = createMech(R.scene), [, q] = go(x - p.x, z - p.z, M); cells.push(M); if (o.beam) beam(M.out, p.aim, p); return [M, q];
}
let cells = []; const rt = R.right, dn = new THREE.Vector3(1, 0, 1).normalize(), dir = a => [Math.sin(a), Math.cos(a)], st = (n, d, o) => (s, p) => { Object.assign(p, o); s.set(p, n, d); p.fired = false; p.hitSet = new Set(); p.swung = false; }, atk = c => (s, p) => { p.combo = c; st('attack', ATK[c].dur)(s, p); };
const grid = (n, cols, sx, sy, f) => { const rows = Math.ceil(n / cols); for (let i = 0; i < n; i++) { const c = i % cols - (cols - 1) / 2, r = Math.floor(i / cols) - (rows - 1) / 2; f(i, rt.x * c * sx + dn.x * r * sy, rt.z * c * sx + dn.z * r * sy); } };
const hit = (s, p) => { p.invuln = 0; s.hurtPlayer(2, p.x + Math.sin(p.face), p.z + Math.cos(p.face), 5); }, kill = (s, p) => { p.hp = 1; hit(s, p); };
const SHEETS = {
  turn: [2, () => grid(8, 4, 2.9, 3.6, (i, x, z) => cell({ at: 1 + i * .3, face: F + i * Math.PI / 4, beam: i === 0 }, x, z))],
  big: [4.2, () => grid(2, 2, 2.6, 3, (i, x, z) => cell({ at: 1, face: F + (i ? 2.6 : .35), beam: i === 0 }, x, z))],
  side: [3.6, () => grid(8, 4, 1.9, 2.1, (i, x, z) => { const a = i < 4 ? F + Math.PI / 2 : F - Math.PI / 2; cell({ at: 1.2 + i % 4 / 4 * .95 / 3.55, face: a, move: () => dir(a) }, x, z); })],
  weld: [3.4, () => grid(6, 3, 2.3, 2.5, (i, x, z) => cell({ at: 1.1 + i % 3 * .25, face: F + (i < 3 ? -.9 : 2.2), act: [[1, st('repair', .8)]] }, x, z))],
  ready: [2.4, () => grid(6, 3, 3, 3.2, (i, x, z) => cell({ at: 1.5, face: F + i * Math.PI / 3, tgt: 1.6 }, x, z))],
  walk: [2, () => grid(16, 8, 1.55, 3.2, (i, x, z) => { const a = i < 8 ? F + Math.PI / 2 : F; cell({ at: 1.2 + i % 8 / 8 * 1.9 / 3.55, face: a, move: () => dir(a) }, x, z); })],
  walk2: [2, () => grid(16, 8, 1.55, 3.2, (i, x, z) => { const a = i < 8 ? F - Math.PI / 2 : F + Math.PI; cell({ at: 1.2 + i % 8 / 8 * 1.9 / 3.55, face: a, aim: i < 8 ? a + 1.2 : a, move: () => dir(a) }, x, z); })],
  start: [2, () => grid(16, 8, 1.55, 3.2, (i, x, z) => { const a = F + Math.PI / 2; cell({ at: i < 8 ? .5 + i * .05 : 1.0 + (i - 8) * .07, face: a, move: t => t > .5 && t < 1.0 ? dir(a) : null }, x, z); })],
  reverse: [2, () => grid(16, 8, 1.55, 3.2, (i, x, z) => cell({ at: 1.0 + i * .045, face: F + Math.PI / 2, move: t => dir(t < 1 ? F + Math.PI / 2 : F - Math.PI / 2) }, x, z))],
  burst: [2.4, () => grid(8, 4, 2.6, 3.2, (i, x, z) => cell({ at: 1 + i * .034, face: F + (i < 4 ? Math.PI / 2 : 0), aim: F + (i < 4 ? Math.PI / 2 : 0), act: [[1 - .001, (s, p) => { p.burst = 3; p.burstT = 0; }]] }, x, z))],
  dash: [1.7, () => grid(10, 5, 2.8, 4, (i, x, z) => { const a = F + (i < 5 ? Math.PI / 2 : 0); cell({ at: 1 + (i % 5 + .5) * .1, face: a, act: [[1, (s, p, n) => { n.dash = true; [n.mx, n.mz] = dir(i < 5 ? a : a + Math.PI / 2); }]] }, x, z); })],
  pulse: [2.2, () => grid(8, 4, 2.8, 3.4, (i, x, z) => cell({ at: 1 + i * .07 + .03, face: F + .3, beam: i === 3, act: [[1, (s, p, n) => { n.pulse = true; }]] }, x, z))],
  misc: [2.0, () => grid(12, 6, 2.2, 3.4, (i, x, z) => cell({ at: 1 + (i % 6 + .5) * (i < 6 ? .13 : .1), face: F + (i < 6 ? 2.4 : .5), act: [[1, i < 6 ? st('repair', .8) : st('use', .6, { act: null })]] }, x, z))],
  hurt: [2.2, () => grid(8, 4, 2.6, 3.2, (i, x, z) => cell({ at: 1.02 + i * .05, face: F + (i < 4 ? .3 : 2), act: [[1, hit]] }, x, z))],
  dead: [1.9, () => grid(10, 5, 2.8, 4, (i, x, z) => cell({ at: 1 + [.05, .25, .5, .75, .9, 1.0, 1.15, 1.3, 1.7, 3][i], face: F + .5, act: [[1, kill]] }, x, z))],
  dead2: [2.4, () => grid(6, 3, 2.9, 3.4, (i, x, z) => cell({ at: 4, face: F + i * Math.PI / 3, act: [[1, kill]] }, x, z))],
  upg: [2, () => grid(10, 5, 2.4, 3.6, (i, x, z) => cell({ at: 1, face: F + (i < 5 ? .5 : 3), upg: [i % 5, i % 5, i % 5] }, x, z))],
  dmg: [2.2, () => grid(8, 4, 2.6, 3.4, (i, x, z) => cell({ at: 1.6, hp: [10, 6, 4, 2][i % 4], face: F + (i < 4 ? .5 : 2.6) }, x, z))],
};
for (const c of [1, 2, 3]) SHEETS['combo' + c] = [1.7, () => grid(12, 6, 2.6, 4.4, (i, x, z) => cell({ at: 1 + (i + .5) / 12 * ATK[c].dur + DT, face: F + .4, tgt: 1.9, act: [[1, atk(c)]] }, x, z))];
SHEETS.chain = [1.35, () => grid(18, 9, 2.05, 4.8, (i, x, z) => cell({ at: 1 + (i + .5) / 18 * 1.25, face: F + Math.PI / 2, tgt: 1.9, act: [[1, atk(1)], [1.27, atk(2)], [1.54, atk(3)]] }, x, z))];
window.sheet = (n, z) => {
  for (const c of cells) c.dispose(); cells = []; mode = 'sheet'; hero.mesh.visible = false; foes.forEach(m => m.visible = false); if (city) R.scene.remove(city); city = null; lvl = live.level; R.rig.setTheme(lvl.def); R.rig.beam.intensity = 0; R.rig.fill.position.set(0, 5, 0); R.rig.fill.intensity = 30; R.rig.fill.distance = 14;
  if (!blocks) { const g = new GeoBuilder(); for (let x = -14; x < 14; x++) for (let k = -14; k < 14; k++) g.box(.99, .2, .99, { color: (x * 7 + k * 3) % 5 ? 0x3e434a : 0x393e45, pos: [x + .5, -.1, k + .5] }); blocks = show(g); }
  uniforms.uPlayer.value.set(0, 1, 0); R.focus.set(0, .7, 0); const S = SHEETS[n]; zoom(z || S[0]); S[1](); return cells.length;
};
/** plays the real game headless and measures the rig: drift of planted feet, foot contact at step events, muzzle error when a shot leaves, blade reach while hits count */
window.slide = (secs = 240, seed = 77) => {
  const s = new Sim(seed), M = createMech(R.scene), b = new THREE.Vector3(), a = M.feet.map(() => ({ on: false })), r = { frames: 0, maxDrift: 0, over02: 0, maxLiftErr: 0, muzzle: 0, step: 0, stepOK: 0, nan: 0, reach: [0, 0, 0, 0], ms: 0, minTip: 9, worst: {}, bad: {} }; let el = 0, px = 0, pz = 0, lv = null, rec = 0; s.god = true;
  for (let k = 0; k < secs * 60; k++) {
    s.step(DT); const p = s.player, t0 = performance.now(); M.update(DT, k * DT, s); el += performance.now() - t0; const jump = s.level !== lv || Math.hypot(p.x - px, p.z - pz) > 1; px = p.x; pz = p.z; lv = s.level; if (jump) a.forEach(q => q.on = false); if (p.hidden) { s.events.length = 0; continue; }
    M.feet.forEach((f, i) => {
      const e = M.bones[i ? 13 : 9], q = a[i], heel = f.pit > 0; b.set(0, -.13, heel ? .13 : -.12).applyMatrix4(e); if (f.sw) { q.on = false; return; } r.frames++; const g = s.phase === 'evac' ? 0 : Math.abs(b.y);
      if (q.on && q.heel === heel) { const d = Math.hypot(b.x - q.x, b.z - q.z); if (d > r.maxDrift) { r.maxDrift = d; r.worst.drift = [p.state, p.combo, +p.p.toFixed(2), i, +p.spd.toFixed(2), Math.round(k)]; } if (d > .02) { r.over02++; r.bad[p.state] = (r.bad[p.state] || 0) + 1; } } else { q.x = b.x; q.z = b.z; q.heel = heel; } q.on = true;
      if (g > r.maxLiftErr) { r.maxLiftErr = g; r.worst.lift = [p.state, p.combo, +p.p.toFixed(2), +p.spd.toFixed(2)]; }
    });
    for (const e of s.events) if (e.type === 'step') { r.step++; const f = M.feet[e.left ? 0 : 1]; if (!f.sw || f.u > .8) r.stepOK++; else r.bad['step ' + p.state] = (r.bad['step ' + p.state] || 0) + 1; } s.events.length = 0;
    const c = Math.cos(p.aim), n = Math.sin(p.aim), o = M.out; if (p.recoil > rec + .2) { const d = Math.hypot(o.muzzle.x - p.x - n * .62 - c * .42, o.muzzle.y - .95, o.muzzle.z - p.z - c * .62 + n * .42); if (d > .15) r.bad['muzzle ' + p.state] = (r.bad['muzzle ' + p.state] || 0) + 1; if (d > r.muzzle) r.worst.muzzle = [p.state, +p.t.toFixed(2), +(o.muzzle.x - p.x - n * .62 - c * .42).toFixed(2), +(o.muzzle.y - .95).toFixed(2), +(o.muzzle.z - p.z - c * .62 + n * .42).toFixed(2), +angDiff(p.aim, o.yaw).toFixed(2), +o.yaw.toFixed(2)]; r.muzzle = Math.max(r.muzzle, d); r.mAvg = (r.mAvg || 0) + (d - (r.mAvg || 0)) / (r.shots = (r.shots || 0) + 1); } rec = p.recoil; if (p.state === 'attack' && p.p > .27 && p.p < .52) r.reach[p.combo] = Math.max(r.reach[p.combo], Math.hypot(o.bladeTip.x - p.x, o.bladeTip.z - p.z)); r.minTip = Math.min(r.minTip, o.bladeTip.y); if (!Number.isFinite(o.bladeTip.x + o.lampL.y + o.muzzle.z)) r.nan++;
  }
  r.ms = el / secs / 60; M.dispose(); return r;
};
/** height, draw calls, build time, hitstop, hidden, restart */
window.facts = () => {
  const s = new Sim(3), M = createMech(R.scene), v = new THREE.Vector3(), r = {}, p = s.player, run = n => { for (let i = 0; i < n; i++) { s.step(DT); s.events.length = 0; M.update(DT, i * DT, s); } }; s.mode = 'player'; s.enemies = []; run(30);
  const g = M.mesh.geometry, P = g.attributes.position, B = g.attributes.skinIndex; let top = 0, body = 0, low = 9; for (let i = 0; i < P.count; i++) { const b = B.getX(i); v.fromBufferAttribute(P, i).applyMatrix4(M.bones[b]); top = Math.max(top, v.y); if (b !== 17) body = Math.max(body, v.y); low = Math.min(low, v.y); } r.top = top; r.body = body; r.low = low; r.tris = P.count / 3;
  const snap = () => M.bones.reduce((a, m) => a + m.elements.reduce((x, y) => x + Math.abs(y), 0), 0), a = snap(); M.update(0, 1, s); r.frozen = Math.abs(snap() - a); let t = performance.now(); p.upg.armor = p.upg.weapon = p.upg.light = 4; M.update(DT, 1, s); r.buildMs = performance.now() - t; r.tris4 = M.mesh.geometry.attributes.position.count / 3;
  p.hidden = true; M.update(DT, 1, s); r.hidden = !M.mesh.visible; p.hidden = false; M.update(DT, 1, s); r.shown = M.mesh.visible; r.meshes = 0; M.mesh.traverse(o => { if (o.isMesh) r.meshes++; }); r.materials = [].concat(M.mesh.material).length; M.dispose(); return r;
};
window.mech = hero; window.sim = live; window.info = () => ({ calls: R.renderer.info.render.calls, tris: hero.mesh.geometry.attributes.position.count / 3 }); frame();
