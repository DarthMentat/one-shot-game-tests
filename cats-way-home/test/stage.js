// Test stage: the real simulation in plain grey blocks. A t_*.js entry plugs its own module in and the matching blocks are left out.
//   import { stage } from './stage.js'; import { createPeople } from '../src/people.js';
//   stage({ district: 2, seed: 7, people: createPeople });      module keys: ground city props gear (static) | cats animals traffic people (actors) | fx
// Options: district 0-5, seed, warm (seconds simulated before the first picture), zoom (>1 = closer), look: sim => ({x,y,z}) follow something else than the cat (null = the cat),
//   freeze: true = the simulation stands still (animation time keeps running), still: true = catalogue mode: empty lit floor, no simulation; put your own things in S.scene and drive them in opts.frame(dt, t, S).
// In the page: window.S; S.go({...}) restarts with other options (for --eval); S.info() = draw calls, triangles, build ms; S.find(kind) = first prop, person or lot of that kind; S.sim = the simulation.
import { THREE, GeoBuilder, patchMaterial, uniforms, LEVELS, CUT_Y } from '../src/shared.js'; import { createRender } from '../src/render.js'; import { Sim } from '../src/sim.js';
const M = o => patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), o), RIM = { rim: { color: 0x9ab4e8, strength: .5 }, cutaway: .95 };
export function stage(opts = {}) {
  const R = createRender(document.getElementById('c')), S = window.S = { R, scene: R.scene, rig: R.rig, t: 0, sim: null, st: [], ms: {} }, actors = {}, ACT = ['cats', 'animals', 'traffic', 'people'], STAT = ['ground', 'city', 'props', 'gear'], mk = {}, focus = new THREE.Vector3(), boxes = [];
  let made = [], cur = null, o = {}, fx = null, snap = true, nb = 0;
  const mb = M({ cutaway: true }), mp = M({ cutaway: 1.1 }), mg = M({}), unit = new THREE.BoxGeometry(1, 1, 1); addEventListener('resize', () => R.resize());
  const block = (g, m) => { if (g.empty) return; const q = new THREE.Mesh(g.build(), m); q.castShadow = q.receiveShadow = true; R.scene.add(q); made.push({ dispose() { R.scene.remove(q); q.geometry.dispose(); } }); };
  function level(L) {
    for (const m of made) m.dispose(); made = []; const D = L.def; R.rig.setTheme(D); S.level = L; S.ms = {}; S.st = []; cur = L;
    if (!o.ground) {
      const g = new GeoBuilder(); [...L.outer, ...(L.exitRoad ? [L.exitRoad] : []), ...L.walk].forEach((w, i) => g.box(w.x1 - w.x0, .2, w.z1 - w.z0, { color: D.paving, pos: [(w.x0 + w.x1) / 2, (w.y || 0) - .1 - .002 * (i % 5), (w.z0 + w.z1) / 2] }));
      for (const r of L.floors) g.box(r.x1 - r.x0, .02, r.z1 - r.z0, { color: r.kind === 'pit' ? 0x1c2a34 : D.ground, pos: [(r.x0 + r.x1) / 2, .006, (r.z0 + r.z1) / 2] }); block(g, mg);
    }
    if (!o.city) {
      const g = new GeoBuilder(); for (const l of L.lots) { const w = (l.x1 - l.x0) / l.nx, d = (l.z1 - l.z0) / l.nz; for (let j = 0; j < l.nz; j++) for (let i = 0; i < l.nx; i++) { const k = i + j * l.nx, h = l.low ? .02 : Math.max(.9, Math.min(l.hs[k] * 3.3, l.hm[k] ?? 99)); g.box(w, h, d, { color: l.low ? 0x1c2a34 : l.id % 2 ? D.brick : D.brick2, pos: [l.x0 + (i + .5) * w, h / 2 - (l.low ? .6 : 0), l.z0 + (j + .5) * d] }); } } block(g, mb);
    }
    if (!o.props) { const g = new GeoBuilder(); for (const p of L.props) { if (['lamppost', 'gate', 'curio', 'bed', 'dray'].includes(p.kind)) continue; for (const b of p.boxes || []) g.box(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, { color: D.wood, pos: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2] }); } block(g, mp); }
    if (!o.gear) { const g = new GeoBuilder(); for (const p of L.props) if (p.kind === 'lamppost') g.cyl(.06, .1, 4.2, 6, { color: 0x30363a, pos: [p.x, 2.1, p.z] }); for (const t of L.treats) g.box(.3, .15, .3, { color: 0xb0a080, pos: [t.x, t.y + .08, t.z] }); block(g, mp); }
    for (const k of STAT) if (o[k]) { mk[k] ??= o[k](); const t0 = performance.now(), b = mk[k].build(L); S.ms[k] = +(performance.now() - t0).toFixed(1); R.scene.add(b.group); S.st.push(b); made.push({ dispose() { R.scene.remove(b.group); b.dispose(); } }); }
    for (const k in actors) actors[k].clear(); fx?.clear(); fx?.setLevel(L); snap = true;
  }
  const bx = (x, y, z, w, h, d, r, c) => { let m = boxes[nb++]; if (!m) { m = new THREE.Mesh(unit, patchMaterial(new THREE.MeshStandardMaterial({ roughness: .85 }), RIM)); m.castShadow = m.receiveShadow = true; R.scene.add(m); boxes.push(m); } m.visible = true; m.position.set(x, y + h / 2, z); m.scale.set(w, h, d); m.rotation.y = r; m.material.color.set(c); };
  S.go = (n = {}) => {
    o = { district: 0, seed: 7, warm: 4, zoom: 1, ...opts, ...n }; for (const k of ACT) if (o[k] && !actors[k]) actors[k] = o[k](R.scene); if (o.fx && !fx) fx = o.fx(R.scene, R.rig); S.t = 0;
    if (o.still) {
      S.sim = null; const D = LEVELS[o.district], lamp = ([x, y, z], i) => ({ id: i, kind: 'gas', x, y, z, color: D.lamp, intensity: 17, range: 11, flicker: .1, seed: i, shadow: true, on: 1 });
      const L = { def: D, walk: [{ x0: -14, x1: 14, z0: -14, z1: 14 }], outer: [], floors: [], lots: [], props: [], decor: [], treats: [], lamps: [[-4, 3.6, 1.5], [4.5, 3.2, 3], [2.5, 3.4, -5]].map(lamp), hazards: [], curios: [], bands: [], passages: [], rests: [], loose: [] };
      const keep = o; o = { district: o.district }; level(L); o = keep; return;
    }
    S.sim = new Sim(o.seed * 7919 + 1); S.sim.god = true; S.sim.startLevel = o.district; S.sim.newRun(); for (let i = 0; i < o.warm * 60; i++) { S.sim.step(1 / 60); S.sim.events.length = 0; } level(S.sim.level);
  };
  S.info = () => ({ calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, ms: S.ms, district: S.sim?.district, axis: S.level.axis, cat: S.sim && { x: +S.sim.cat.x.toFixed(1), y: +S.sim.cat.y.toFixed(2), z: +S.sim.cat.z.toFixed(1), state: S.sim.cat.state } });
  S.find = kind => { const p = S.level.props.find(p => p.kind === kind) || S.sim?.people.find(p => p.role === kind) || S.level.lots.find(l => l.kind === kind); return p && (p.x != null ? p : { x: (p.x0 + p.x1) / 2, y: 0, z: (p.z0 + p.z1) / 2 }); };
  S.go();
  (function f() {
    requestAnimationFrame(f); const dt = 1 / 60; S.t += dt; const t = S.t, s = S.sim; for (const b of boxes) b.visible = false; nb = 0; let fo = { x: 0, y: 0, z: 0 }, lamps = S.level.lamps;
    if (s) {
      if (!o.freeze) s.step(dt); if (s.level !== cur) level(s.level); const c = s.cat; lamps = [...s.level.lamps];
      for (const k in actors) { actors[k].update(dt, t, s); if (actors[k].lamps) lamps.push(...actors[k].lamps); }
      if (!o.cats) { bx(c.x, c.y, c.z, .3, c.crouch > .5 ? .45 : .7, .9, c.face, 0xb08050); for (const q of s.cats) bx(q.x, q.y, q.z, .3, .7, .9, q.face, 0x606060); }
      if (!o.animals) { for (const q of s.dogs) bx(q.x, q.y, q.z, .4, 1, 1.3, q.face, 0x806040); for (const q of s.rats) if (q.out) bx(q.x, 0, q.z, .16, .14, .3, q.face, 0x505050); for (const q of s.pigeons) if (q.state !== 'away') bx(q.x, q.y, q.z, .18, .22, .3, q.face, 0x8088a0); }
      if (!o.traffic) for (const v of s.vehicles) bx(v.x, v.y, v.z, v.w, 2, v.len, v.rot, 0x504038);
      if (!o.people) for (const p of s.people) bx(p.x, p.y || 0, p.z, .7, p.role === 'child' ? 1.8 : 2.7, .5, p.face, 0x707078);
      if (fx) { const V = (x, y, z) => new THREE.Vector3(x, y, z), ctx = { cat: actors.cats?.out || { chest: V(c.x, c.y + .5, c.z), head: V(c.x, c.y + .8, c.z), paws: [0, 1, 2, 3].map(() => V(c.x, c.y, c.z)), step: [] }, focus, lamps }; for (const e of s.events) fx.onEvent(e, s); fx.update(dt, t, s, ctx); }
      s.events.length = 0; for (const b of S.st) b.update(dt, t, s); fo = (o.look && o.look(s)) || c; uniforms.uPlayer.value.set(c.x, c.y + CUT_Y, c.z);
    } else uniforms.uPlayer.value.set(0, -50, 0);
    o.frame?.(dt, t, S); const k = snap ? 1 : 1 - Math.exp(-5 * dt); snap = false; focus.x += (fo.x - focus.x) * k; focus.y += ((fo.y || 0) - focus.y) * k; focus.z += (fo.z - focus.z) * k;
    R.focus.set(focus.x, focus.y + .9, focus.z); if (R.camera.zoom !== o.zoom) { R.camera.zoom = o.zoom; R.camera.updateProjectionMatrix(); } R.rig.update(dt, t, lamps, focus.x, focus.z); R.render(dt, t);
  })();
  return S;
}
