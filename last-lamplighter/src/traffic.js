// The returning traffic: hansoms, broughams, carts and wagons in the restored streets, and the two great arrivals, the train of the railway quarter and the steamship of the docks.
// createTraffic(scene) -> { update(dt, t, sim), clear(), lamps, emitters }
//   lamps:    carriage lanterns, headlamp (beam: dir, angle), deck lamps; stable objects, the list is refilled every frame
//   emitters: { x, y, z, kind: 'horse' | 'loco' | 'funnel' | 'steam', k: 0..1, vx, vz, ly } mouths of breath, smoke and white steam for fx.js. The list never changes (it can be handed over once); what is not there has k = 0. vx, vz = speed of the mouth, ly = its height on the model (tells fx a cylinder cock from a whistle)
import { THREE, VEHICLES, clamp, damp, smooth } from './shared.js';
import { V3, sin, cos, min, max, hypot, noise, piv, makeSkinned, horseMat, hullMat, vehicleMat, _w } from './traffic_kit.js';
import { Horse, makeHorses, BREED, NOSE } from './traffic_horse.js';
import { makeVehicle, VB } from './traffic_carts.js';
import { createTrain } from './traffic_train.js';
import { createShip } from './traffic_ship.js';

const HEAVY = { wagon: 'heavy' }, FAR = 30, KINDS = Object.keys(VEHICLES), COAT_PICK = [0, 0, 1, 3, 2, 0, 3, 1, 2], WP = [0, 0, 0];
const K = 1.15; // the models are drawn a little larger than their collision boxes, so that horses and drivers match the people of 2.7 units

class View {
  constructor(scene, M, key) {
    this.key = key; this.M = M; this.u = { glow: { value: new V3(1, 1, 1) }, lan: { value: new THREE.Vector4(...M.spill) }, dirt: { value: M.dirt } };
    const s = makeSkinned(M.geo, vehicleMat(this.u), VB.N, 4.8, 1.4, 0); this.mesh = s.m; this.B = s.B; s.m.scale.setScalar(K); scene.add(s.m); this.horse = null;
    this.lamp = { id: '', kind: 'lantern', x: 0, y: 1, z: 0, color: 0, intensity: 12, range: 8, flicker: .15, seed: 0, shadow: false, on: 1, level: 1 };
  }
  start(v) { this.seed = v.seed % 61; this.acc = 0; this.v = v.v || 0; this.brk = 0; this.sw = 0; this.swv = 0; this.warm = .3; }
  pose(dt, t, dist, v, brake) {
    const B = this.B, M = this.M, s = this.seed, mv = clamp(v / 2, 0, 1); if (dt > 0) this.acc = damp(this.acc, clamp((v - this.v) / dt, -7, 3), 6, dt); this.v = v; this.brk = damp(this.brk, max(brake, clamp(-this.acc / 5, 0, 1)), 8, dt);
    const jolt = (noise(dist * 5.1, s) * .55 + noise(dist * 11.3, s * 2) * .45) * mv, a = this.acc, k = this.brk;
    piv(B[0], null, [0, .5, 0], jolt * .003, 0, noise(dist * 4.3, s * 3) * .006 * mv, 0, jolt * .009); piv(B[1], B[0], [0, .8, -1], a * -.0045 + noise(dist * 1.7, s) * .008 * mv, 0, noise(dist * 1.3, s * 4) * .014 * mv, 0, noise(dist * 2.3, s * 5) * .016 * mv);
    for (let w = 2; w < 4; w++) if (M.w[w]) { WP[1] = M.w[w][0]; WP[2] = M.w[w][1]; piv(B[w], B[0], WP, dist / WP[1]); }
    piv(B[4], B[M.drv.stand ? 0 : 1], M.seat, sin(t * 1.3 + s) * .012 - k * .24 + clamp(a, 0, 3) * .02 + noise(dist * 1.9, s) * .03 * mv, noise(t * .3, s) * .06, noise(dist * 1.5, s * 6) * .035 * mv);
    piv(B[5], B[4], M.neck, -.04 + k * .16, .3 * noise(t * .35, s * 2) * (1 - mv * .6), .04 * noise(t * .5, s)); const w = noise(t * .8, s * 3) * .03; piv(B[6], B[4], M.shL, -k * .2 + w); piv(B[7], B[4], M.shR, -k * .26 - w);
    this.swv += (-this.sw * 34 - this.swv * 1.6 - a * .9 + jolt * 26 * mv) * min(dt, .05); this.sw = clamp(this.sw + this.swv * min(dt, .05), -.5, .5); piv(B[8], B[0], M.lan, this.sw, 0, noise(dist * 2.1 + t * .4, s) * .1 * (.25 + mv));
    this.warm = damp(this.warm, .35 + .65 * mv, .5, dt);
  }
}

export function createTraffic(scene) {
  const lamps = [], train = createTrain(scene), ship = createShip(scene), breath = Array.from({ length: 8 }, () => ({ x: 0, y: -50, z: 0, kind: 'horse', k: 0, vx: 0, vz: 0 })), emitters = [...train.emitters, ...ship.emitters, ...breath], models = new Map(), free = new Map(), herd = [], views = new Map(), matH = horseMat(), matO = hullMat(); let level = null, frame = 0, uid = 0, horses = null, nb = 0;
  const model = (kind, v) => { const k = kind + v; let m = models.get(k); if (!m) models.set(k, m = makeVehicle(kind, v)); return m; };
  function take(v) {
    const i = v.variant & 3, key = v.kind + i, H = horses ??= makeHorses(), type = HEAVY[v.kind] || 'light', w = free.get(key)?.pop() || new View(scene, model(v.kind, i), key); w.start(v);
    const h = w.horse = herd.pop() || new Horse(scene, matH, matO, H.light[0]); h.mesh.scale.setScalar(K); h.geometry(H[type][COAT_PICK[(v.seed >>> 3) % COAT_PICK.length]], BREED[type].hx); h.reset((v.dist || 0) / K, v.seed % 9973);
    const L = w.lamp; L.id = 'veh' + ++uid; L.color = level.def.lamp; L.seed = v.seed % 100; L.shadow = false; w.mesh.visible = true; views.set(v, w); return w;
  }
  function give(v, w) { w.mesh.visible = w.horse.mesh.visible = false; herd.push(w.horse); w.horse = null; if (!free.has(w.key)) free.set(w.key, []); free.get(w.key).push(w); views.delete(v); }
  function show(w, dt, t, v, d) {
    const V = VEHICLES[v.kind], x = v.x, y = v.y ?? -.12, z = v.z, br = clamp(v.brake * 2, 0, 1), off = V.len / 2 - NOSE, dist = v.dist / K, sp = v.v / K, c = cos(v.rot), s = sin(v.rot), h = w.horse, M = w.M, L = w.lamp, q = M.lamp; w.seen = frame; w.d = d;
    w.mesh.position.set(x, y, z); w.mesh.rotation.y = v.rot; w.pose(dt, t, dist, sp, br);
    h.mesh.visible = true; h.mesh.position.set(x + off * K * s, y, z + off * K * c); h.mesh.rotation.y = v.rot; for (let j = 0; j < 2; j++) { h.hands[j].fromArray(M.hand[j]).applyMatrix4(w.B[j ? 7 : 6]); h.hands[j].z -= off; } h.pose(dt, t, dist, sp, br);
    _w.set(q[0], q[1], q[2]).applyMatrix4(w.B[8]).multiplyScalar(K); L.x = x + _w.x * c + _w.z * s; L.y = y + _w.y; L.z = z - _w.x * s + _w.z * c; L.on = v.lantern === false ? 0 : smooth(FAR, FAR - 5, d); const lv = L.level; w.u.glow.value.set(lv, .15 + .85 * min(1, lv), 1); lamps.push(L);
    if (nb === breath.length) return; const E = breath[nb++]; h.muzzle(_w).multiplyScalar(K); E.x = x + _w.x * c + (_w.z + off * K) * s; E.y = y + _w.y; E.z = z - _w.x * s + (_w.z + off * K) * c; E.vx = s * (v.v + .5); E.vz = c * (v.v + .5); E.k = w.warm * max(0, sin(t * (1.7 + w.warm * 1.6) + w.seed));
  }
  function clear() { for (const [v, w] of views) give(v, w); train.hide(); ship.hide(); for (const e of emitters) e.k = 0; lamps.length = 0; level = null; }
  function enter(L) {
    level = L; if (L.traffic?.length) { horses ??= makeHorses(); for (const k of KINDS) for (let i = 0; i < 4; i++) model(k, i); }
    if (L.finale?.train) train.enter(L); if (L.finale?.ship) ship.enter(L);
  }
  return {
    lamps, emitters, clear, views,
    /** one vehicle and one horse, ready before the first ones drive past */
    warm() { horses ??= makeHorses(); const key = KINDS[0] + 0, w = new View(scene, model(KINDS[0], 0), key), h = new Horse(scene, matH, matO, horses.light[0]); w.mesh.visible = h.mesh.visible = false; free.set(key, [w]); herd.push(h); },
    update(dt, t, sim) {
      if (sim.level !== level) { clear(); enter(sim.level); } frame++; lamps.length = nb = 0; const c = sim.man; let best = null, bd = 99;
      for (const v of sim.vehicles) { const d = hypot(v.x - c.x, v.z - c.z); if (d < FAR) show(views.get(v) || take(v), dt, t, v, d); }
      for (let i = nb; i < breath.length; i++) breath[i].k = 0;
      for (const [v, w] of views) if (w.seen !== frame) give(v, w); else { const d = w.d - (w.lamp.shadow ? .8 : 0); if (d < bd) { bd = d; best = w; } }
      for (const w of views.values()) w.lamp.shadow = w === best && bd < 14;
      const F = level.finale; if (F?.train) train.update(dt, t, sim, lamps); if (F?.ship) ship.update(dt, t, sim, lamps);
    },
  };
}
