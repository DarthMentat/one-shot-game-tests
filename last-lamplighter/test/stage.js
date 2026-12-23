// Test stage: the real simulation in plain grey blocks. A t_*.js entry plugs its own module in and the matching blocks are left out.
//   import { stage } from './stage.js'; import { createPeople } from '../src/people.js';
//   stage({ district: 2, seed: 7, people: createPeople });      module keys: ground city landmarks sky props gear machines (static; city/landmarks: grey blocks stay for the lots the missing one draws) | man creatures animals traffic people (actors) | fx
// Options: district 0-6, seed, warm (seconds simulated before the first picture), restore 0..1 (share of the district's lamps and machines that is already done, 1 = all alive; the finale runs too), zoom (>1 = closer),
//   look: sim => ({x,y,z}) follow something else than the man (null = the man), freeze: true = the simulation stands still (animation time keeps running),
//   still: true = catalogue mode: empty lit floor, no simulation; put your own things in S.scene and drive them in opts.frame(dt, t, S).
// In the page: window.S; S.go({...}) restarts with other options (for --eval); S.info() = draw calls, triangles, build ms; S.find(kind) = first prop, person, lot or lamp of that kind; S.restore(f); S.sim = the simulation.
import { THREE, GeoBuilder, patchMaterial, uniforms, LEVELS, CUT_Y } from '../src/shared.js'; import { createRender } from '../src/render.js'; import { Sim } from '../src/sim.js';
const M = o => patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), o), RIM = { rim: { color: 0x9ab4e8, strength: .5 }, cutaway: 1.6 };
export function stage(opts = {}) {
  const R = createRender(document.getElementById('c')), S = window.S = { R, scene: R.scene, rig: R.rig, t: 0, sim: null, st: [], ms: {} }, actors = {}, ACT = ['man', 'creatures', 'animals', 'traffic', 'people'], STAT = ['ground', 'city', 'props', 'landmarks', 'gear', 'machines', 'sky'], mk = {}, focus = new THREE.Vector3(), boxes = [];
  let made = [], cur = null, o = {}, fx = null, snap = true, nb = 0;
  const mb = M({ cutaway: true }), mp = M({ cutaway: 1.8 }), mg = M({}), unit = new THREE.BoxGeometry(1, 1, 1); addEventListener('resize', () => R.resize());
  const block = (g, m) => { if (g.empty) return; const q = new THREE.Mesh(g.build(), m); q.castShadow = q.receiveShadow = true; R.scene.add(q); made.push({ dispose() { R.scene.remove(q); q.geometry.dispose(); } }); };
  function level(L) {
    for (const m of made) m.dispose(); made = []; const D = L.def; R.rig.setTheme(D); S.level = L; S.ms = {}; S.st = []; cur = L;
    if (!o.ground) {
      const g = new GeoBuilder(); [...L.outer, ...L.bands, ...L.walk].forEach((w, i) => g.box(w.x1 - w.x0, .2, w.z1 - w.z0, { color: D.paving, pos: [(w.x0 + w.x1) / 2, (w.y || 0) - .1 - .002 * (i % 5), (w.z0 + w.z1) / 2] }));
      for (const r of L.floors) g.box(r.x1 - r.x0, .02, r.z1 - r.z0, { color: r.y < -.2 ? 0x1c2a34 : D.ground, pos: [(r.x0 + r.x1) / 2, .006 + Math.max(0, r.y + .12), (r.z0 + r.z1) / 2] }); block(g, mg);
    }
    if (!o.city || !o.landmarks) {
      const g = new GeoBuilder(); for (const l of L.lots) { if (['water', 'void'].includes(l.kind) || (['ship', 'tower', 'dome', 'glasshouse', 'station', 'chapel'].includes(l.kind) ? o.landmarks : o.city)) continue; const w = (l.x1 - l.x0) / l.nx, d = (l.z1 - l.z0) / l.nz, y = l.y || 0; for (let j = 0; j < l.nz; j++) for (let i = 0; i < l.nx; i++) { const k = i + j * l.nx, h = Math.max(.9, Math.min((l.hs?.[k] ?? 1) * 3.3, l.hm?.[k] ?? 99)); g.box(w, h, d, { color: l.id % 2 ? D.brick : D.brick2, pos: [l.x0 + (i + .5) * w, y + h / 2, l.z0 + (j + .5) * d] }); } } block(g, mb);
    }
    const MACH = 'pipebreak valve lever winch boiler engine dynamo pump switchboard signal beacon clockwork telescope orrery heliostat apparatus'.split(' '), LAMP = 'gaspost oilpost industrial gardenlamp arclamp fire swivel'.split(' '), blocks = (ks, not, m, c) => { const g = new GeoBuilder(); for (const p of L.props) { if (ks.includes(p.kind) === not || p.kind === 'gate') continue; for (const b of p.boxes || []) g.box(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0, { color: c, pos: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2] }); } block(g, m); };
    if (!o.props) blocks([...MACH, ...LAMP], true, mp, D.wood); if (!o.gear) blocks(LAMP, false, mp, 0x30363a); if (!o.machines) blocks(MACH, false, mp, 0x6a5a40);
    for (const k of STAT) if (o[k]) { mk[k] ??= o[k](); const t0 = performance.now(), b = mk[k].build(L); S.ms[k] = +(performance.now() - t0).toFixed(1); R.scene.add(b.group); S.st.push(b); if (k === 'sky') S.sky = b; made.push({ dispose() { R.scene.remove(b.group); b.dispose(); } }); }
    for (const k in actors) actors[k].clear(); fx?.clear(); if (fx) { fx.setLevel(L); fx.emitters = S.st.flatMap(b => b.emitters || []); } R.rig.setField(L.field, L.lamps); snap = true;
  }
  const bx = (x, y, z, w, h, d, r, c) => { let m = boxes[nb++]; if (!m) { m = new THREE.Mesh(unit, patchMaterial(new THREE.MeshStandardMaterial({ roughness: .85 }), RIM)); m.castShadow = m.receiveShadow = true; R.scene.add(m); boxes.push(m); } m.visible = true; m.position.set(x, y + h / 2, z); m.scale.set(w, h, d); m.rotation.y = r; m.material.color.set(c); };
  S.go = (n = {}) => {
    o = { district: 0, seed: 7, warm: 2, restore: 0, zoom: 1, ...opts, ...n }; for (const k of ACT) if (o[k] && !actors[k]) actors[k] = o[k](R.scene); if (o.fx && !fx) fx = o.fx(R.scene, R.rig); S.t = 0;
    if (o.still) {
      S.sim = null; const D = LEVELS[o.district], lamp = ([x, y, z], i) => ({ id: i, kind: 'gas', x, y, z, color: D.lamp, intensity: 30, range: 13, power: 1, flicker: .1, seed: i, shadow: true, on: 1 });
      const L = { def: D, W: 28, axis: 'N', walk: [{ x0: -14, x1: 14, z0: -14, z1: 14 }], outer: [], floors: [], lots: [], props: [], decor: [], doors: [], decks: [], tracks: [], traffic: [], pipes: [], things: [], hollows: [], rows: [], pockets: [], lamps: [[-5, 3.95, 2], [5.5, 3.6, 4], [3, 3.9, -6]].map(lamp), hazards: [], bands: [], passages: [], finale: {}, bounds: { x0: -14, x1: 14, z0: -14, z1: 14 } };
      const keep = o; o = { district: o.district }; level(L); o = keep; return;
    }
    S.sim = new Sim(o.seed * 7919 + 1); S.sim.god = true; S.sim.startLevel = o.district; S.sim.newRun(); if (o.restore) S.restore(o.restore); for (let i = 0; i < o.warm * 60; i++) { S.sim.step(1 / 60); S.sim.events.length = 0; } level(S.sim.level);
  };
  S.restore = f => { const s = S.sim, L = s.level, q = L.things.filter(t => s.counts(t) || ['valve', 'part'].includes(t.kind)); q.slice(0, Math.round(q.length * f)).forEach(t => { if (t.done) return; if (t.kind === 'lamp') s.spark(t); else s.finish(t); }); };
  S.info = () => ({ calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles, ms: S.ms, district: S.sim?.district, axis: S.level.axis, man: S.sim && { x: +S.sim.man.x.toFixed(1), y: +S.sim.man.y.toFixed(2), z: +S.sim.man.z.toFixed(1), state: S.sim.man.state } });
  S.find = kind => { const p = S.level.props.find(p => p.kind === kind) || S.sim?.people.find(p => p.role === kind) || S.level.lots.find(l => l.kind === kind) || S.level.lamps.find(l => l.kind === kind); return p && (p.x != null ? p : { x: (p.x0 + p.x1) / 2, y: p.y || 0, z: (p.z0 + p.z1) / 2 }); };
  const own = { id: 'own', main: true, kind: 'lantern', x: 0, y: 0, z: 0, color: 0xffb45e, intensity: 20, range: 12, flicker: .3, seed: 5, shadow: true, on: 1, level: 1 };
  S.go();
  (function f() {
    requestAnimationFrame(f); const dt = 1 / 60; S.t += dt; const t = S.t, s = S.sim; for (const b of boxes) b.visible = false; nb = 0; let fo = { x: 0, y: 0, z: 0 }, lamps = S.level.lamps;
    if (s) {
      if (!o.freeze) s.step(dt); if (s.level !== cur) level(s.level); const c = s.man; lamps = [...s.level.lamps];
      for (const k in actors) { actors[k].update(dt, t, s); if (actors[k].lamps) lamps.push(...actors[k].lamps); }
      if (!o.man) { bx(c.x, c.y, c.z, .6, 2.7, .45, c.face, 0x7a6248); const r = c.raise, sx = Math.sin(c.face), sz = Math.cos(c.face); own.x = c.x + sz * .55 + sx * .45; own.z = c.z - sx * .55 + sz * .45; own.y = c.y + 1.25 + r * 1.7; own.on = c.flame; own.intensity = 20 * (1 + .6 * r); own.range = s.lampRange * 1.35; lamps.push(own); }
      if (!o.creatures) { for (const w of s.watchers) if (w.alpha > .05) bx(w.x, w.y, w.z, .5, 4, .5, w.face, 0x20242c); for (const p of s.skitters) for (const q of p.list) if (q.alpha > .05) bx(q.x, q.y, q.z, .5, .4, .8, q.face, 0x20242c); for (const h of s.level.hollows) if (h.k > .05) bx(h.x, h.y || 0, h.z, h.r * 1.6 * h.k, 3 * h.k, h.r * 1.6 * h.k, h.t, 0x14161c); }
      if (!o.animals) { for (const q of s.cats) if (q.show > .05) bx(q.x, q.y, q.z, .3, .6, .9, q.face, 0x606060); for (const q of s.pigeons) if (q.show > .05) bx(q.x, q.y, q.z, .18, .22, .3, q.face, 0x8088a0); }
      if (!o.traffic) for (const v of s.vehicles) bx(v.x, v.y, v.z, v.w, 2, v.len, v.rot, 0x504038);
      if (!o.people) for (const p of s.people) if (p.show > .05) bx(p.x, p.y || 0, p.z, .7, p.role === 'child' ? 1.8 : 2.7, .5, p.face, 0x707078);
      if (fx) { const V = (x, y, z) => new THREE.Vector3(x, y, z), ctx = { man: actors.man?.out || { chest: V(c.x, c.y + 1.6, c.z), head: V(c.x, c.y + 2.4, c.z), lantern: V(own.x, own.y, own.z), pole: V(c.x, c.y + 3, c.z), feet: [V(c.x, c.y, c.z), V(c.x, c.y, c.z)], hands: [V(own.x, own.y, own.z), V(c.x, c.y + 1.4, c.z)] }, focus, lamps }; for (const e of s.events) fx.onEvent(e, s); fx.update(dt, t, s, ctx); }
      s.events.length = 0; for (const b of S.st) b.update(dt, t, s); fo = (o.look && o.look(s)) || c; uniforms.uPlayer.value.set(c.x, c.y + CUT_Y, c.z); R.rig.setDawn(s.dawn, s.level.axis === 'W');
    } else uniforms.uPlayer.value.set(0, -50, 0);
    o.frame?.(dt, t, S); const k = snap ? 1 : 1 - Math.exp(-5 * dt); snap = false; focus.x += (fo.x - focus.x) * k; focus.y += ((fo.y || 0) - focus.y) * k; focus.z += (fo.z - focus.z) * k;
    R.focus.set(focus.x, focus.y + 1.2, focus.z); if (R.camera.zoom !== o.zoom) { R.camera.zoom = o.zoom; R.camera.updateProjectionMatrix(); } R.rig.update(dt, t, lamps, focus.x, focus.z); R.render(dt, t);
  })();
  return S;
}
