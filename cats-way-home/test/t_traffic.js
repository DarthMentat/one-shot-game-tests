// Catalogue and check of src/traffic.js.  node test/shot.mjs test/t_traffic.js shots/tr --at 1.5 --eval "SHOW('hansom')"
//   SHOW(kind, { rot, v, zoom }) four variants side by side | SHOW('mix', {rot}) all kinds | SHOW('strip', { v, breed }) one horse, its stride frozen in eight steps | SHOW('exit', { state, t, off }) the parked dray
//   GAME(district, seed, zoom) the real game, looking at the nearest vehicle | EXIT(district 1/3, seed, zoom, state, off) the real parked dray of that level, if it has one | CHECK() numbers: sliding hooves and wheels, leg reach, bounds against the collision rectangle, triangles
import { stage } from './stage.js'; import { createTraffic } from '../src/traffic.js'; import { THREE, VEHICLES } from '../src/shared.js';
const KINDS = Object.keys(VEHICLES), P = Math.PI; let T = null, fake = null, list = [], dray = null, run = null, hold = false;
const car = (kind, variant, x, z, rot, v, o = {}) => ({ id: list.length, kind, variant, x, z, y: -.12, rot, v, dist: 0, brake: 0, seed: 1234567 + variant * 8191 + kind.length * 104729, len: VEHICLES[kind].len, w: VEHICLES[kind].w, lantern: true, ...o });
const S = stage({
  still: true, district: 1, zoom: 1, frame(dt, t, S) {
    T ??= createTraffic(S.scene); if (!list.length && !dray) return; if (!fake || fake.level !== S.level) fake = { level: S.level, cat: { x: 0, y: 0, z: 0 }, vehicles: list, dray: null }; fake.vehicles = list; fake.dray = dray;
    if (run) run(dt, t); else for (const v of list) v.dist += v.v * dt; T.update(hold ? 0 : dt, t, fake); S.level.lamps = S.level.base ??= S.level.lamps; S.level.lamps = [...S.level.base, ...T.lamps];
  },
});
window.T = () => T;
window.SHOW = (what = 'mix', o = {}) => {
  const { rot = P / 2, v = 0, zoom = 1, district = 1 } = o; T?.clear(); S.go({ still: true, district, zoom, look: null }); list = []; dray = null; run = null; hold = false; const X = Math.abs(Math.sin(rot)) > .5, at = (a, b) => X ? [a, b] : [b, a];
  if (what === 'mix') KINDS.forEach((k, i) => { const [x, z] = at((i % 2 ? 4.6 : -4.6), -5.4 + (i >> 1) * 4.6); list.push(car(k, o.variant ?? i % 4, x, z, rot, v)); });
  else if (what === 'strip') { for (let i = 0; i < 8; i++) { const [x, z] = at(i < 4 ? -4.6 : 1.6, -4.2 + (i % 4) * 2.5); list.push(car(o.breed || 'cart', o.breed ? 3 : 2, x, z, rot, v, { seed: o.seed || 1000, warm: i })); } const V = v || 4, st = 1.25 + .28 * V; hold = false; let f = 0; run = () => { for (const q of list) { if (f < 240 + q.warm * 60) { q.dist += V / 60 * (f >= 240 ? st * 60 / V / 8 / 60 : 1); q.v = V; } } f++; }; }
  else if (what === 'exit') { dray = { p: { x: 0, y: 0, z: 0, rot: o.rot ?? P }, state: o.state || 'wait', t: o.t || 0, off: o.off || 0, v: o.v || 0, seed: o.seed ?? 4 }; }
  else for (let i = 0; i < 4; i++) { const [x, z] = at(i % 2 ? 4.4 : -4.4, i < 2 ? -2.2 : 2.4); list.push(car(what, i, x, z, i >= 2 && o.both ? rot + P : rot, v)); }
  return what;
};
window.EXIT = (district = 1, seed = 1, zoom = 1.3, state = 'wait', off = 0) => { GAME(district, seed, zoom, { freeze: state !== 'mount', warm: 1, look: s => s.dray ? { x: s.dray.p.x, y: 0, z: s.dray.p.z } : null }); const d = S.sim.dray; if (d) { Object.assign(d, { state, off, t: 0 }); const c = S.sim.cat, r = d.p.rot; c.x = d.p.x - Math.sin(r) * 4; c.z = d.p.z - Math.cos(r) * 4; c.y = 0; } return d && [d.p.x, d.p.z, d.p.rot]; };
window.GAME = (district = 0, seed = 7, zoom = 1.3, o = {}) => { T?.clear(); list = []; dray = null; S.go({ still: false, district, seed, zoom, traffic: createTraffic, warm: 8, look: s => { let b = null, d = 22; for (const v of s.vehicles) { const q = Math.hypot(v.x - s.cat.x, v.z - s.cat.z); if (q < d) { d = q; b = v; } } return b; }, ...o }); return S.info(); };
window.CHECK = () => {
  const out = {}, sc = new THREE.Scene(), t0 = performance.now(), Q = createTraffic(sc), ms = performance.now() - t0, level = { def: S.level.def, traffic: [{ kinds: KINDS }] }, sim = { level, cat: { x: 0, y: 0, z: 0 }, vehicles: [], dray: null }; const t1 = performance.now(); Q.update(0, 0, sim); out.ms = { horses: +ms.toFixed(0), vehicles: +(performance.now() - t1).toFixed(0) };
  const p = new THREE.Vector3(), M = new THREE.Matrix4(); out.over = {}; let slide = 0, wheel = 0, reach = 0, reachH = 0;
  for (const kind of [...KINDS, 'xdray']) for (let i = 0; i < 4; i++) {
    const V = VEHICLES[kind] || { len: 5, w: 2.5, h: 2.4 }, v = { kind, variant: i, x: 0, z: 0, y: 0, rot: 0, v: 0, dist: 1, brake: 0, seed: 4000 + i * 37 }; sim.vehicles = kind === 'xdray' ? [] : [v]; sim.dray = kind === 'xdray' ? { p: { x: 0, y: 0, z: 0, rot: 0 }, state: 'wait', off: 0, v: 0, t: 0, seed: i } : null; let bx = 0, bz0 = 9, bz1 = -9, by = 0, t = 0, old = null; const tris = [];
    for (let f = 0; f < 420; f++) {
      const dt = 1 / 60; t += dt; const want = f < 60 ? 0 : f < 260 ? 4.2 : 0; v.v = want > v.v ? Math.min(want, v.v + 1.8 * dt) : Math.max(want, v.v - 7 * dt); v.dist += v.v * dt; Q.update(dt, t, sim); const w = [...Q.views.values()][0];
      if (kind !== 'xdray') { const h = w.horses[0], now = h.feet.map((q, k) => { p.set(0, 0, k > 1 ? -.78 : .48).applyMatrix4(h.B[10 + k * 4 + 3]); return [q.on, p.z + v.dist, p.y]; }); if (old) now.forEach((q, k) => { if (q[0] && old[k][0]) slide = Math.max(slide, Math.abs(q[1] - old[k][1]), Math.abs(q[2])); }); old = now; reach = Math.max(reach, h.reach); reachH = Math.max(reachH, h.reachH);
        for (const b of [2, 3]) if (w.M.w[b]) { const [r, z] = w.M.w[b]; p.set(0, r, z + r).applyMatrix4(w.B[b]); const a = Math.atan2(p.y - r, p.z - z); wheel = Math.max(wheel, Math.abs(Math.sin((a + v.dist / r) / 2)) * r); } }
      if (f % 23 === 0) for (const m of [w.mesh, ...w.horses.filter(Boolean).map(h => h.mesh)]) { if (kind === 'xdray' && m !== w.mesh) continue; const g = m.geometry, A = g.attributes, B = m === w.mesh ? w.B : w.horses.find(h => h?.mesh === m).B, n = A.position.count; for (let j = 0; j < n; j += 1) { let X = 0, Y = 0, Z = 0; for (let c = 0; c < 4; c++) { const q = A.skinWeight.getComponent(j, c); if (!q) continue; p.fromBufferAttribute(A.position, j).applyMatrix4(B[A.skinIndex.getComponent(j, c)]); X += p.x * q; Y += p.y * q; Z += p.z * q; } X += m.position.x; Z += m.position.z; bx = Math.max(bx, Math.abs(X)); by = Math.max(by, Y); bz0 = Math.min(bz0, Z); bz1 = Math.max(bz1, Z); } }
      if (f === 0) tris.push(w.mesh.geometry.attributes.position.count / 3, w.horses[0].mesh.geometry.index.count / 3);
    }
    out.over[kind + i] = `side ${(bx - V.w / 2).toFixed(2)} back ${(-bz0 - V.len / 2).toFixed(2)} front ${(bz1 - V.len / 2).toFixed(2)} top ${by.toFixed(2)}/${V.h} tris ${tris.map(Math.round)}`;
  }
  out.slide = +slide.toFixed(4); out.wheel = +wheel.toFixed(4); out.reach = [reach.toFixed(3), reachH.toFixed(3)]; return out;
};
