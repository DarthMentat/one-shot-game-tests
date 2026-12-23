// Viewer for src/fx.js. Default: the real game in blocks with a simple jointed stand-in cat (real paw contacts).
//   node test/shot.mjs test/t_fx.js shots/fx --at 1 --eval "FX.live(12, 1)"                       fast-forward 12 s in district 1
//   ... --eval "FX.sheet(['treat','bark'],[.05,.15,.3,.6])"    contact sheet: one row per scripted scene, one column per moment.   FX.list() = all scenes
//   ... --eval "FX.strip(2, 9, [0,.1,.2,.3], 6)"               contact sheet of the live game: district, seconds before, moments, width in units      FX.bench()
import { THREE, uniforms, CUT_Y, VIEW_H } from '../src/shared.js'; import { stage } from './stage.js'; import { createFx } from '../src/fx.js';
const { sin, cos, PI } = Math; let fx = null, cpu = 0, peak = 0; const V = () => new THREE.Vector3();

/** boxes with four legs; publishes out like cat.js */
function standCat(scene) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xb08050, roughness: .9 }), bx = (w, h, d, x, y, z) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
  const body = bx(.26, .26, .66, 0, .5, 0), head = bx(.24, .22, .24, 0, .74, .42), legs = [[-.09, .27], [.09, .27], [-.09, -.27], [.09, -.27]].map(([x, z]) => bx(.07, .4, .08, x, .2, z)); void body; scene.add(g);
  const out = { chest: V(), head: V(), paws: [V(), V(), V(), V()], step: [] }, was = [0, 0, 0, 0]; let ph = 0, lx = NaN, lz = 0;
  return { out, clear() { lx = NaN; }, update(dt, t, s) {
    const c = s.cat; out.step.length = 0; g.position.set(c.x, c.y, c.z); g.rotation.y = c.face; g.rotation.x = 0; g.scale.y = c.state === 'sleep' ? .5 : c.crouch > .5 ? .65 : 1; if (c.state === 'climb') g.rotation.x = 0; const d = lx === lx ? Math.hypot(c.x - lx, c.z - lz) : 0; lx = c.x; lz = c.z; const v = dt ? d / dt : 0; if (v < 20) ph += d / (v > 4 ? 1.5 : .8);
    for (let i = 0; i < 4; i++) { const p = (ph + [0, .5, .5, 0][i] + (v > 4 ? i * .06 : 0)) % 1, down = p < .55 ? 1 : 0, f = down ? .5 - p / .55 : (p - .55) / .45 - .5, z = (i < 2 ? .27 : -.27) + f * .3, x = i % 2 ? .09 : -.09; legs[i].position.z = z; legs[i].position.y = .2 + (down ? 0 : .08); out.paws[i].set(c.x + x * cos(c.face) + z * sin(c.face), c.y, c.z - x * sin(c.face) + z * cos(c.face)); if (down && !was[i] && d > .002) out.step.push(i); was[i] = down; }
    out.chest.set(c.x, c.y + .5, c.z); out.head.set(c.x + sin(c.face) * .42, c.y + .76, c.z + cos(c.face) * .42); head.visible = true;
  } };
}
/** window.FXMODS = { ground, props, gear, cats, animals, traffic }: optional real modules instead of blocks (set it before this entry runs) */
const MODS = window.FXMODS || {}, live = {}, keep = Object.fromEntries(['cats', 'animals', 'traffic', 'people'].filter(k => k === 'cats' || MODS[k]).map(k => [k, scene => live[k] = (MODS[k] || standCat)(scene)]));
const S = stage({ ...MODS, ...keep, fx: (scene, rig) => { const q = createFx(scene, rig), up = q.update; fx = q; return { ...q, update(...a) { const t0 = performance.now(); up(...a); cpu = performance.now() - t0; peak = Math.max(peak, cpu); } }; }});

// ---- scripted scenes on the empty lit floor ----
const cat = o => ({ x: 0, y: 0, z: 0, gy: 0, face: PI / 4 + PI / 2, state: 'move', on: null, ...o }), ev = (Q, type, o = {}) => fx.onEvent({ type, x: Q.cat.x, y: Q.cat.y, z: Q.cat.z, ...o }, Q);
const one = (type, o, init) => ({ init, at: [[0, Q => ev(Q, type, typeof o === 'function' ? o(Q) : o)]] }), run = (v, init) => ({ init(Q) { Q.cat.x = -sin(Q.cat.face) * v * .5; Q.cat.z = -cos(Q.cat.face) * v * .5; init?.(Q); }, step(Q, t, dt) { Q.cat.x += sin(Q.cat.face) * v * dt; Q.cat.z += cos(Q.cat.face) * v * dt; } });
const dog = Q => { Q.dogs.push({ x: -.3, y: 0, z: .3, face: Q.cat.face }); Q.cat.x = 40; }, deco = (kind, s) => Q => { S.level.decor.push({ kind, x: 0, z: 0, s, rot: 0, seed: 1 }); };
const scenes = {
  treat: one('treat', { x: .5, z: .5, y: 0, kind: 'fish' }), curio: one('discover', { kind: 'curio', x: .5, z: .5, y: .5 }), route: one('discover', { kind: 'route' }), ability: one('ability', { kind: 'leap' }), escape: one('escape'), scare: one('scare', { amount: .6 }), crossed: one('crossed'),
  bark: one('bark', { x: -.3, y: .8, z: .3, kind: 'alert' }, dog), hiss: one('hiss', { who: 'cat' }), meow: one('meow'), purr: one('purr'), sleep: one('sleep', {}, Q => { Q.cat.state = 'sleep'; }), swipe: one('swipe', { x: -.3, y: .5, z: .3 }, Q => { Q.cats.push({ x: -.3, z: .3, face: Q.cat.face }); }), yelp: one('yelp', { y: .5 }),
  crate: one('crash', { kind: 'crate', x: .6, z: .6 }), bale: one('crash', { kind: 'bale', x: .6, z: .6 }), pot: one('crash', { kind: 'pot', x: .6, z: .6 }), creakT: one('creak', { kind: 'topple', x: .6, y: 1.4, z: .6 }), creakB: one('creak', { kind: 'bale', x: .6, y: 2, z: .6 }), creakP: one('creak', { kind: 'pot', x: .6, y: 2, z: .6 }),
  thud: one('thud', { x: .6, z: .6 }), bump: one('bump'), flutter: one('flutter', { x: .6, y: .4, z: .6 }), rustle: one('rustle', { kind: 'leaves', x: .5, z: .5 }), whoa: one('whoa', { x: 0, y: 1.6, z: 0 }, Q => { Q.cat.x = 40; Q.vehicles.push({ x: -1.5, z: 1.5, y: 0, rot: PI * .75, len: 5.5, horse: 2.5, v: 0 }); }), lampLit: one('lampLit', { x: 0, y: 1.2, z: 0 }), gate: one('gateOpen', { x: 0, y: 1, z: 0 }), door: one('homeDoor', { x: 0, y: 1, z: 0 }),
  splash: one('splash'), slip: one('slip'), jump: one('jump'), land: one('land', { drop: 1.2 }), hard: one('land', { drop: 3, hard: true }), dash: one('dash'), leavesLand: one('land', { drop: 2 }, deco('leaves', 1.5)), strawLand: one('land', { drop: 2 }, deco('straw', 1.5)), scratch: one('scratch', {}, Q => { Q.cat.face = PI; wall.visible = true; }),
  shovel: one('work', { act: 'shovel' }), sweep: one('work', { act: 'sweep' }), rake: one('work', { act: 'rake' }),
  run: run(5.7), runLeaves: run(5.7, deco('leaves', 4)), runWet: run(5.7, deco('puddle', 2.2)), wetWalk: { ...run(1.8, Q => { S.level.decor.push({ kind: 'puddle', x: -.9, z: .9, s: .9, rot: 0, seed: 1 }); }) },
  climb: { init(Q) { Q.cat.face = PI; Q.cat.state = 'climb'; Q.cat.part = 1; Q.cat.jump = { nx: 0, nz: -1 }; wall.visible = true; }, step(Q, t, dt) { Q.cat.y = Math.min(1.6, t * 1.6); } },
  fire: { init(Q) { S.level.lamps.push({ id: 9, kind: 'fire', x: 0, y: 1.5, z: 0, color: 0xff8630, intensity: 19, range: 11, flicker: .5, seed: 4, shadow: true, on: 1 }); basket.visible = true; Q.cat.x = 40; } },
  steam: { init(Q) { S.level.emitters = [{ kind: 'steam', x: 0, y: .03, z: 0, r: .2 }]; Q.cat.x = 40; } }, pot: null, horse: { init(Q) { Q.cat.x = 40; Q.vehicles.push({ x: -1.5, z: 1.5, y: -.12, rot: PI * .75, len: 5.5, horse: 2.5, v: 1 }); } }, motes: { init(Q) { Q.cat.x = 40; } },
};
scenes.pot = one('crash', { kind: 'pot', x: .6, z: .6 });
const box = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: .9 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; m.visible = false; S.scene.add(m); return m; };
const wall = box(4, 2.4, .3, 0, 1.2, -.39, 0x6a4a3a), basket = box(.6, .95, .6, 0, .47, 0, 0x24201e); let actor = null;
const overlay = (w, h) => { let o = document.getElementById('sheet'); if (!o) { o = document.createElement('canvas'); o.id = 'sheet'; o.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9;image-rendering:pixelated;background:#000'; document.body.append(o); } o.width = w; o.height = h; const g = o.getContext('2d'); g.imageSmoothingEnabled = false; g.font = '13px monospace'; return g; };
/** copy `units` world units around the middle of the picture into a cell */
function cell(g, x, y, w, h, units, label, dy = 0) { const c = S.R.renderer.domElement, sw = units * c.height / VIEW_H, sh = sw * h / w; g.drawImage(c, (c.width - sw) / 2, (c.height - sh) / 2 + dy * c.height / VIEW_H, sw, sh, x, y, w - 2, h - 2); g.fillStyle = '#fff'; g.fillText(label, x + 5, y + 14); }
const draw = (dt, t, lamps, x, y, z) => { S.R.focus.set(x, y, z); S.R.rig.update(dt, t, lamps, x, z); S.R.render(dt, t); };
window.FX = {
  list: () => Object.keys(scenes), get cpu() { return cpu; }, get fx() { return fx; },
  sheet(names, times = [.05, .15, .3, .6], { units = 4.6, district = 2, dy = 0 } = {}) {
    const W = innerWidth, H = innerHeight, g = overlay(W, H), cw = W / times.length, ch = H / names.length; actor ??= standCat(S.scene); const dt = 1 / 60;
    names.forEach((name, row) => {
      S.go({ still: true, district }); wall.visible = basket.visible = false; const sc = scenes[name], Q = { cat: cat(), dogs: [], cats: [], people: [], vehicles: [], level: S.level }; sc.init?.(Q); fx.clear(); fx.setLevel(S.level); actor.clear(); const ctx = { cat: actor.out, focus: S.R.focus, lamps: S.level.lamps }; let t = 0, k = 0, done = 0; uniforms.uPlayer.value.set(0, -50, 0);
      for (let i = 0; i < 40; i++) { actor.update(0, t, Q); fx.update(0, t, Q, ctx); S.R.focus.set(0, .6, 0); S.R.rig.update(dt, t, S.level.lamps, 0, 0); } if (['fire', 'steam', 'horse', 'motes'].includes(name)) for (let i = 0; i < 180; i++) { t += dt; fx.update(dt, t, Q, ctx); } const t0 = t;
      while (k < times.length) { const u = t - t0; while (sc.at && done < sc.at.length && u >= sc.at[done][0]) sc.at[done++][1](Q); sc.step?.(Q, u, dt); actor.update(dt, t, Q); fx.update(dt, t, Q, ctx); draw(dt, t, S.level.lamps, 0, .6, 0); if (u >= times[k] - 1e-6) { cell(g, k * cw, row * ch, cw, ch, units, name + ' ' + times[k], dy); k++; } t += dt; }
    }); return names.join(' ');
  },
  /** the live game, rendered now: { calls with and without fx } */
  live(sec = 8, district = 0, seed = 7, o = {}) { document.getElementById('sheet')?.remove(); wall.visible = basket.visible = false; S.go({ still: false, district, seed, warm: 3, ...o }); for (let i = 0; i < sec * 60; i++) step(1 / 60, i > sec * 60 - 30); return { ...S.info(), fx: fx.stats() }; },
  strip(district, sec, times, units = 7, { seed = 7, look = null, when = null, dy = 0 } = {}) {
    FX.live(.5, district, seed); if (when) { for (let i = 0; i < sec * 60 && !when(S.sim, last); i++) step(1 / 60, false); } else for (let i = 0; i < sec * 60; i++) step(1 / 60, false);
    const cols = Math.ceil(Math.sqrt(times.length)), rows = Math.ceil(times.length / cols), g = overlay(innerWidth, innerHeight), w = innerWidth / cols, h = innerHeight / rows; let t = 0; const p = typeof look === 'string' ? S.find(look) : look && look(S); for (let i = 0; i < 30; i++) step(0, true, p); times.forEach((q, k) => { do { step(1 / 60, true, p); t += 1 / 60; } while (t < q); cell(g, (k % cols) * w, Math.floor(k / cols) * h, w, h, units, `d${district} +${q}`, dy); }); return JSON.stringify({ ...S.info(), look: p && [p.x, p.z], ev: last.join(' ') });
  },
  bench(district = 1, sec = 40) { FX.live(1, district); const a = []; peak = 0; for (let i = 0; i < sec * 60; i++) { step(1 / 60, false); a.push(cpu); } const q = [...a].sort((x, y) => x - y); step(1 / 60, true); const w = S.R.renderer.info.render.calls; fx.group.visible = false; step(1 / 60, true); const wo = S.R.renderer.info.render.calls; fx.group.visible = true; return JSON.stringify({ mean: +(a.reduce((x, y) => x + y) / a.length).toFixed(3), p99: +q[a.length * .99 | 0].toFixed(3), max: +q.at(-1).toFixed(2), draws: w - wo, ...fx.stats() }); },
};
const last = [], foc = V(); let vt = 0;
/** one frame of the live game outside the animation loop */
function step(dt, render, at = null) { const s = S.sim; vt += dt; if (dt) s.step(dt); const c = s.cat; for (const k in live) live[k].update(dt, vt, s); last.length = 0; for (const e of s.events) { last.push(e.type); fx.onEvent(e, s); } s.events.length = 0; const F = at || c; foc.set(F.x, (F.y || 0) + .9, F.z); S.R.focus.copy(foc); uniforms.uPlayer.value.set(c.x, c.y + CUT_Y, c.z); S.R.rig.update(dt || 1 / 60, vt, s.level.lamps, foc.x, foc.z); const t0 = performance.now(); fx.update(dt, vt, s, { cat: live.cats.out, focus: S.R.focus, lamps: s.level.lamps }); cpu = performance.now() - t0; if (render) S.R.render(dt, vt); }

