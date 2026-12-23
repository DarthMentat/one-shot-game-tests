// Catalogue and check of src/traffic.js.  node test/shot.mjs test/t_traffic.js shots/tr --at 1.5 --eval "SHOW('hansom')"
//   SHOW(kind, { rot, v, zoom }) four variants | SHOW('mix', { rot, v }) all kinds | GAME(district, seed, zoom, options) the real game, looking at the nearest vehicle
//   TRAIN({ k, w, zoom, seed, at }) / SHIP({...}) the arrival, frozen at finale.k = k (w true: mirrored axis) in the real district; k null = let it run | MODEL('train' | 'ship', { rot, zoom, at }) on the empty floor | CHECK() sliding hooves and wheels
import { stage } from './stage.js'; import { createTraffic } from '../src/traffic.js'; import { createTrain } from '../src/traffic_train.js'; import { createShip } from '../src/traffic_ship.js'; import { createGround } from '../src/ground.js'; import { createCity } from '../src/city.js'; import { createFx } from '../src/fx.js'; import { createSky } from '../src/sky.js'; import { createMan } from '../src/man.js'; import { createProps } from '../src/props.js'; import { createPeople } from '../src/people.js'; import { createGear } from '../src/gear.js'; import { createMachines } from '../src/machines.js'; import { createLandmarks } from '../src/landmarks.js'; import { createAnimals } from '../src/animals.js'; import { createCreatures } from '../src/creatures.js'; import { THREE, VEHICLES } from '../src/shared.js';
const KINDS = Object.keys(VEHICLES), P = Math.PI; let T = null, fake = null, list = [], drive = null;
const mods = { ground: createGround, city: createCity, sky: createSky, man: createMan, props: createProps, people: createPeople, gear: createGear, machines: createMachines, landmarks: createLandmarks, animals: createAnimals, creatures: createCreatures, fx: (sc, rig) => FX = createFx(sc, rig) }; let FX = null, TR = null; const traf = sc => TR = createTraffic(sc);
const S = stage({
  still: true, district: 1, zoom: 1, frame(dt, t, S) {
    if (S.sim) { if (FX && TR) FX.moving = TR.emitters; drive?.(S.sim); return; } T ??= createTraffic(S.scene); if (!fake || fake.level !== S.level) fake = { level: S.level, man: { x: 0, y: 0, z: 0 }, vehicles: list }; fake.vehicles = list; for (const v of list) v.dist += v.v * dt; T.update(dt, t, fake);
    S.level.base ??= S.level.lamps; S.level.lamps = [...S.level.base, ...T.lamps]; drive?.(null, dt, t);
  },
});
window.T = () => T;
window.SHOW = (what = 'mix', o = {}) => {
  const { rot = P / 2, v = 0, zoom = 1, district = 1 } = o; T?.clear(); drive = null; S.go({ still: true, district, zoom, look: null, ground: null, traffic: null }); list = []; const X = Math.abs(Math.sin(rot)) > .5;
  const car = (kind, variant, a, b, r) => list.push({ kind, variant, x: X ? a : b, z: X ? b : a, y: 0, rot: r, v, dist: 0, brake: 0, seed: 1234567 + variant * 8191 + kind.length * 104729, lantern: true });
  for (let i = 0; i < 4; i++) car(what === 'mix' ? KINDS[i] : what, what === 'mix' ? o.variant ?? i : i, i % 2 ? 4.6 : -4.6, i < 2 ? -2.6 : 2.4, i >= 2 && o.both ? rot + P : rot); return what;
};
const near = s => { let b = null, d = 26; for (const v of s.vehicles) { const q = Math.hypot(v.x - s.man.x, v.z - s.man.z); if (q < d) { d = q; b = v; } } return b; };
window.GAME = (district = 3, seed = 7, zoom = 1, o = {}) => { drive = null; T?.clear(); S.go({ still: false, district, seed, zoom, ...(window.BARE ? {} : mods), traffic: traf, restore: 1, warm: 2, look: near, ...o }); const L = S.sim.level, b = L.bands.find(q => L.traffic.some(l => l.band === q.id)) || L.bands.find(q => q.street), m = S.sim.man; if (b) { m.x = o.x ?? (b.x0 + b.x1) / 2; m.z = o.z ?? (b.z0 + b.z1) / 2; m.y = 0; S.sim.auto = null; for (let i = 0; i < (o.run ?? 14) * 60; i++) { S.sim.step(1 / 60); S.sim.events.length = 0; } } return [S.info(), L.traffic.length, S.sim.vehicles.map(v => [v.kind, v.x | 0, v.z | 0])]; };
const arrive = (district, { k = null, zoom = 1, seed = 1, at = null, warm = .5, done = false, man = [.6, 1.6] } = {}) => {
  let kx = 0, kz = 0; drive = null; T?.clear(); const spot = s => at ? { x: at[0], y: 0, z: at[1] } : s.man; S.go({ still: false, district, seed, zoom, ...(window.BARE ? {} : mods), traffic: traf, restore: 1, warm, look: s => ({ x: kx + man[0], y: 0, z: kz + man[1], ...(at && spot(s)) }) }); const L = S.sim.level, F = L.finale, m = S.sim.man, key = L.things.find(q => q.id === F.key); kx = F.x ?? key.x; kz = F.z ?? key.z; m.x = kx + man[0]; m.z = kz + man[1]; m.y = L.hAt(m.x, m.z) > -9 ? L.hAt(m.x, m.z) : 0; m.vx = m.vz = 0; S.sim.auto = null;
  if (k != null) drive = () => { F.state = k >= 1 || done ? 'done' : 'run'; F.k = k; F.t = k * F.dur; }; else { F.state = 'run'; F.k = F.t = 0; } return [S.info(), F.k, F.train || F.ship, kx, kz];
};
window.TRAIN = o => arrive(5, o); window.SHIP = o => arrive(0, o);
window.CHECK = () => {
  const Q = createTraffic(new THREE.Scene()), level = { def: S.level.def, traffic: [1], finale: {} }, sim = { level, man: { x: 0, y: 0, z: 0 }, vehicles: [] }, p = new THREE.Vector3(), out = {}; let slide = 0, wheel = 0;
  for (const kind of KINDS) for (let i = 0; i < 4; i++) {
    const v = { kind, variant: i, x: 0, z: 0, y: 0, rot: 0, v: 0, dist: 1, brake: 0, seed: 4000 + i * 37 }; sim.vehicles = [v]; let t = 0, old = null;
    for (let f = 0; f < 420; f++) {
      const dt = 1 / 60; t += dt; const want = f < 60 ? 0 : f < 260 ? 2.6 : 0; v.v = want > v.v ? Math.min(want, v.v + 1.8 * dt) : Math.max(want, v.v - 7 * dt); v.dist += v.v * dt; Q.update(dt, t, sim); const w = Q.views.get(v), h = w.horse, now = h.feet.map((q, k) => { p.set(0, 0, k > 1 ? -.78 : .48).applyMatrix4(h.B[10 + k * 4 + 3]); return [q.on, p.z + v.dist, p.y]; });
      if (old) now.forEach((q, k) => { if (q[0] && old[k][0]) slide = Math.max(slide, Math.abs(q[1] - old[k][1]), Math.abs(q[2])); }); old = now;
    }
    const w = Q.views.get(v); out[kind + i] = [w.mesh.geometry.attributes.position.count / 3, w.horse.mesh.geometry.index.count / 3];
  }
  return { slide: +slide.toFixed(4), tris: out };
};
window.MODEL = (what, { rot = 0, zoom = 1, at = [0, 0], dist = 0, level = 1, y = 0, ...o } = {}) => { T?.clear(); list = []; S.go({ still: true, district: what === 'train' ? 5 : 0, zoom, look: null, ground: null, traffic: null }); const m = window[what] ??= (what === 'train' ? createTrain : createShip)(S.scene); drive = (s, dt, t) => { S.level.lamps = [...S.level.base]; m.place?.({ x: at[0], y, z: at[1], rot, dist, t, dt, level, ...o }, S.level.lamps, []); }; };
