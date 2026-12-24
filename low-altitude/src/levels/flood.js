// 4. DROWNED INDUSTRIES: a flooded industrial valley. North (-z): the great dam with the silted reservoir behind it. Islands left and right of the main river: power station, treatment works, freight terminal and a drowned factory quarter,
// joined by viaducts. The cross channel carries the freighters, the warship patrols the main river, the gorge in the south is the way in and out.
import { SURF, lerp, smooth, clamp } from './build.js';
export default function flood(B) {
  const R = B.rng, n = B.noise, s = R.chance(.5) ? 1 : -1, land = 1.1, DECK = 7.93, VZ = -40, VX = -66 * s, CZ = -6, BZ = -57; // s: which side of the river the drowned quarter lies on; VZ, VX: the two viaducts; BZ: road bridge; CZ: freighter lane
  const damZ = x => -83 + (x / 45) ** 2 * 5, box = (x, z, cx, cz, rx, rz) => Math.max(Math.abs(x - cx) - rx, Math.abs(z - cz) - rz);
  const islets = [[-19, -57, 6, 5.5], [23 * s, 65, 5.5, 5.5], [0, 37, 2.6, 9.5], [21 * s, -21, 3, 3.4]], lag = [-44 * s, 35], marks = [[-22, -11], [22, -11], [-22, -1], [22, -1], [0, 1.5], [-16, 60], [16, 26, 1.4], [-16, 26, 1.4], [-31 * s, 26, 1.4], [0, 57]]; // marks: lit channel markers
  B.water(0);
  B.height((x, z) => {
    const ax = Math.abs(x), wob = (n.n(x * .12, z * .12) - .5) * 2; let h = -3.2;
    // the two northern islands and the freight island: straight quays toward the channels, ragged banks behind
    for (const [cx, cz, rx, rz] of [[-62, -39, 34, 23], [62, -39, 34, 23], [62 * s, 27, 32, 23]]) { const back = Math.max(smooth(70, 84, ax), cz < 0 ? smooth(-50, -58, z) : smooth(40, 47, z)), d = box(x, z, cx, cz, rx, rz) + wob * 2.4 * back; h = Math.max(h, lerp(land, -3.2, smooth(-.4, lerp(1, 4, back), d))); }
    // drowned quarter: a shelf just under water with a deep lagoon and heaps of rubble that stay dry
    { const d = box(x, z, -61 * s, 35, 33, 30) + wob * 4, q = Math.hypot(x - lag[0], z - lag[1]); h = Math.max(h, lerp(-1 + 1.5 * smooth(.62, .8, n.n(x * .13 + 40, z * .13)) * smooth(11, 14, q), -3.2, Math.max(smooth(-1, 5, d), smooth(12, 9, q)))); }
    for (const [cx, cz, rx, rz] of islets) h = Math.max(h, lerp(land, -3.2, smooth(-.8, 2.8, box(x, z, cx, cz, rx, rz) + wob)));
    for (const [cx, cz, m = 0] of marks) h = Math.max(h, lerp(.35, -3.2, smooth(.6 + m, 2.4 + m, Math.hypot(x - cx, z - cz))));
    // dam: apron, power house pier, spillway chutes; behind it the reservoir, silted up to just below the gates
    const lz = z - damZ(x); if (ax < 52 && z < -58) { let a = lerp(land, -3.2, smooth(5, 8, lz)); if (ax < 8.5) a = Math.max(a, lerp(land, -3.2, smooth(20, 22, lz))); const c = Math.abs(ax - 12); if (c < 4 && lz > 0) a = lerp(2.6, -2.6, smooth(1.5, 11, lz)); h = Math.max(h, a); }
    if (lz < -.7) h = Math.max(h, 4.2 + (n.fbm(x * .06, z * .06) - .5) * 1.1);
    // embankments of the road bridge, footings of the viaduct piers
    if (ax > 30 && ax < 48) h = Math.max(h, lerp(-3.2, lerp(4.75, land, smooth(33, 44, ax)), smooth(4.6, 1.8, Math.abs(z - BZ))));
    { const foot = (u, w) => smooth(2.6, 1.3, Math.max(Math.abs(u - 8 * Math.round(u / 8)), Math.abs(w))); const f = Math.max(foot(x, z - VZ), foot(z + 2, x - VX), ax < 30 ? foot(x - 4, z - BZ) : 0); h = Math.max(h, lerp(-3.2, .2, f)); }
    // valley sides: north of the islands, west and east with a gap for the channel, south with the gorge
    const nr = smooth(-66, -80, z) * smooth(45, 53, ax), far = smooth(-100, -122, z), we = smooth(97, 110, ax) * smooth(9, 17, Math.abs(z - CZ)), so = smooth(71, 86, z) * smooth(12, 19, ax + wob * 1.6), r = Math.max(nr, far, we, so);
    if (r > 0) h = lerp(Math.max(h, r > .3 ? 0 : h), 7.4 + 12 * n.ridge(x * .032 + 4, z * .032) * smooth(.3, 1, r), r); return h; });
  B.paint((x, z, h, sl) => { const ax = Math.abs(x), lz = z - damZ(x), g = n.n(x * .07 + 5, z * .07); if (h < -.25) return SURF.seabed; if (lz < -.5 && ax < 50 && h < 5.6) return SURF.seabed; if (ax < 50 && lz < 21 && z < -58) return SURF.concrete; if (h > 1.7 || ax > 97 || z > 72) return sl > .8 ? SURF.rock : g > .42 ? SURF.grass : SURF.dirt; if (x * s < -26 && z > 2) return g > .5 ? SURF.rubble : SURF.dirt; return g > .62 ? SURF.grass : g > .5 ? SURF.dirt : SURF.concrete; });

  // ---- the dam
  const row = (k, x, o = {}) => B.put(k, x, damZ(x), { yaw: -Math.atan(10 * x / 2025), y: 0, face: false, over: true, group: 'dam', ...o }); for (const x of [-38, -24, 0, 24, 38]) row('dam', x, { y: x % 12 ? 0 : .02 }); for (const x of [-12, 12]) solid(row('sluice', x, { variant: x > 0 ? 2 : 0 }));
  /** the lifting gate itself has no collision box in the catalogue: give this gate one */
  function solid(e, open = 0) { if (!e) return e; const y = 3.05 * smooth(0, 1, open); e.open = open; e.cat = { ...e.cat, hulls: [...e.cat.hulls, [0, 1.8 + y, 0, 3.4, 3.1, .3]] }; return e; }
  // ---- two railway viaducts, right across the valley and over the drowned quarter into the northern hills; the road bridge below the dam
  B.link('viaduct', -140, VZ, 140, VZ, { y: 0 }); B.link('viaduct', VX, 138, VX, -134, { y: 0 }); B.link('bridge', -32, BZ, 32, BZ, { y: .1, kinds: ['bridge', 'bridgespan'], group: 'dam' });
  const railA = B.road([[-138, VZ], [138, VZ]], { w: 2, y: DECK, level: 0 }), railB = B.road([[VX, 136], [VX, -132]], { w: 2, y: DECK, level: 0 }), S = (k, x, z, o = {}) => B.put(k, x * s, z, { ...o, yaw: (o.yaw || 0) * s }), D = (k, x, z, o) => S(k, -x, z, o); // S: power and freight side, D: drowned side
  B.train(railA, [0, 3, 1, 2], { at: R.range(.3, .6) }); B.train(railB, [0, 1, 2], { at: R.range(.3, .7) });
  const crest = B.road([-50, -36, -24, -12, 0, 12, 24, 36, 50].map(x => [x, damZ(x)]), { w: 2, y: 6.86, level: 0 });
  // ---- ground roads: a ring on each island, joined by the bridge
  const ring = (cx, z0, z1, x0, x1, o) => { const q = [[x0 + 3, z0], [x1 - 3, z0], [x1, z0 + 3], [x1, z1 - 3], [x1 - 3, z1], [x0 + 3, z1], [x0, z1 - 3], [x0, z0 + 3]]; return B.road(q.map(p => [p[0] * cx, p[1]]), { w: 2.6, loop: true, surf: SURF.asphalt, lamps: 11, ...o }); };
  const rp = ring(s, -46.6, -30, 36, 92, { group: 'plant' }), rw = ring(-s, -46.6, -30, 36, 92, { group: 'works' }), rf = ring(s, 14, 40, 36, 88, { group: 'freight' });
  const ramp = q => B.road([[q * 32, BZ], [q * 38, BZ], [q * 44, BZ + 1], [q * 47, BZ + 5], [q * 48, -46.6]], { w: 2.6, drape: false }), e1 = ramp(-1), e2 = ramp(1), over = { pts: [...e1.pts.slice().reverse(), ...[-28, -20, -12, -4, 4, 12, 20, 28].map(x => { const [X, Z] = B.T(x, BZ); return { x: X, z: Z, y: 4.84 }; }), ...e2.pts], loop: false, w: 2.6 }; B.routes.push(over);

  // ---- power house in front of the dam: control 1
  B.pad(0, -67.5, 15, 11, { mark: 'hazard', h: land, soft: 1.5 }); const c1 = B.put('power', 0, -69.5, { group: 'dam', gap: 0 }); B.put('laser', -5.8, -64, { group: 'dam' }); B.put('generator', 5.8, -65.4, { group: 'dam' }); B.put('floodmast', 6.8, -71.6, { group: 'dam' }); B.put('floodmast', -6.8, -71.6, { group: 'dam' }); B.put('pump', -6, -69.4, { group: 'dam', yaw: Math.PI / 2 }); B.put('drums', 1.6, -63.6, { soft: true }); B.put('crates', -2, -63.8, { soft: true });
  for (const q of [-1, 1]) { B.put('flak', q * 20, damZ(20) + 5.2, { group: 'dam' }); B.put('pump', q * 40, damZ(40) + 5.6, { group: 'dam' }); B.put('floodmast', q * 34, damZ(34) + 5, { group: 'dam' }); B.put('pipes', q * 34, damZ(34) + 3.6, { group: 'dam', soft: true, face: false }); B.put('crates', q * 25, damZ(25) + 5.6, { soft: true }); B.lamp(q * 12, 1.6, damZ(12) + 3.4, 'work', 'dam'); }
  B.pad(-19, BZ, 9, 8, { mark: 'grid', h: land, soft: 2 }); B.put('substation', -21, -53.6, { group: 'dam', soft: true, gap: 0 }); B.put('watchtower', -16, -60.4, { group: 'dam', soft: true, gap: 0 });
  // silted reservoir: stranded ships, an intake tower, dead trees
  { const y = (x, z) => B.h(x, z) - .5; B.put('ruin', -28, -97, { variant: 1, dy: -.8 }); B.put('refinery', -14, -98, { dy: -1.4, group: 'dam' }); B.put('silo', -38, -94, { dy: -1.6 }); B.put('rig', 22, -97, { y: y(22, -97) + .3, group: 'dam' }); B.put('pump', 2, -91, { group: 'dam', flat: false }); B.put('pipes', 2, -94.4, { group: 'dam', flat: false }); B.put('floodmast', -8, -90, { group: 'dam' }); B.put('watchtower', 36, -92, { group: 'dam' }); for (let i = 0; i < 9; i++) B.put(i % 3 ? 'container' : 'containers', R.range(-40, 12), R.range(-98, -89), { yaw: R.range(0, 6), variant: i % 4, dy: -.25, face: false, soft: true, flat: false }); B.scatter(['deadtree', 'rocks', 'boulder', 'drums'], 46, { area: [-44, -108, 44, -88], variants: 3, gap: 1 }); }

  // ---- power station: cooling towers, boiler houses, switchyard: control 2
  for (const [x, z] of [[73.5, -55.5], [82, -56.5], [90, -54]]) S('coolingtower', x, z, { group: 'plant', variant: R.int(0, 2) }); B.pad(61 * s, -54, 13, 10, { mark: 'lines', h: land }); const c2 = S('power', 61, -54.5, { group: 'plant' }); S('chimney', 53.4, -58, { group: 'plant' }); S('chimney', 53.4, -54.6, { group: 'plant' }); S('floodmast', 67.4, -50, { group: 'plant' }); S('sam', 54.6, -50.6, { group: 'plant' }); S('flak', 78, -50.4, { group: 'plant' });
  S('factory', 46, -22.4, { group: 'plant', variant: R.int(0, 2) }); S('refinery', 58, -22.4, { group: 'plant' }); for (const [x, z] of [[66, -26], [70, -26], [66, -22], [70, -22]]) S('fueltank', x, z, { group: 'plant', variant: R.int(0, 2) }); S('conveyor', 75, -22.8, { group: 'plant', soft: true }); S('silo', 79, -25, { group: 'plant' }); S('silo', 82, -25, { group: 'plant' }); S('silo', 85, -25, { group: 'plant' }); S('substation', 90, -23, { group: 'plant' }); S('generator', 82, -20.4, { group: 'plant' });
  for (const x of [44, 52, 68, 76, 84]) S(R.pick(['pipes', 'substation', 'pump', 'crates', 'fueltank', 'pipes']), x + 4, -34 + R.range(-.4, .4), { group: 'plant', soft: true, variant: R.int(0, 2) }); S('floodmast', 60, -33.4, { group: 'plant', soft: true });
  // ---- treatment works: basins, pumps, pipes: control 3
  for (const [x, z] of [[74, -53.4], [81.4, -53.4], [89, -53.4], [77.6, -23], [84.8, -23], [91.6, -23]]) D('treatment', x, z, { group: 'works', variant: R.int(0, 3) }); for (const x of [77.7, 85.2]) D('pump', x, -58.4, { group: 'works', soft: true }); D('factory', 58, -54.4, { group: 'works', variant: 1 }); D('pump', 49, -59, { group: 'works', soft: true });
  B.pad(-46 * s, -23, 13, 10, { mark: 'hazard', h: land }); const c3 = D('power', 46, -23.4, { group: 'works', variant: 1 }); D('flak', 38.4, -24, { group: 'works' }); D('laser', 53.6, -20, { group: 'works' }); D('generator', 54.4, -25.6, { group: 'works' }); D('floodmast', 40.4, -19.4, { group: 'works' }); D('tankfarm', 60.4, -23, { group: 'works' }); D('pipes', 71, -26.4, { group: 'works', yaw: Math.PI / 2, soft: true });
  for (const x of [44, 52, 74, 82]) D(R.pick(['pipes', 'pump', 'pipes', 'crates', 'substation']), x + 2, -34 + R.range(-.4, .4), { group: 'works', soft: true, variant: R.int(0, 2) });

  // ---- freight island: quays, cranes, containers, a helicopter field
  for (let x = 34; x < 92; x += 8) S('quay', x, 5, { yaw: Math.PI, y: .66, over: true, face: false }); for (let x = 32; x < 94; x += 8) S('quay', x, -17, { y: .66, over: true, face: false }), D('quay', x, -17, { y: .66, over: true, face: false }); for (let z = 10; z < 40; z += 8) S('quay', 31, z, { yaw: -Math.PI / 2, y: .66, over: true, face: false });
  for (const x of [44, 58, 74]) S('gantry', x + R.range(-1.5, 1.5), 8.2, { group: 'freight', face: false }); B.unit('cargo', 52 * s, 1.4, { yaw: Math.PI / 2, y: 0, role: 'moored' }); B.unit('escort', 74 * s, 1.6, { yaw: -Math.PI / 2, y: 0, role: 'moored' });
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) if (R.chance(.85)) S(R.chance(.6) ? 'containers2' : 'containers', 41.4 + i * 5.5 + (i > 3 ? 1.6 : 0), 18.6 + j * 4.3, { variant: R.int(0, 3), soft: true });
  S('warehouse', 46, 34, { group: 'freight' }); S('warehouse', 58, 34, { group: 'freight', variant: 1 }); S('towercrane', 69, 33.6, { group: 'freight' }); S('floodmast', 40, 11, { group: 'freight', soft: true }); S('floodmast', 66, 11, { group: 'freight', soft: true }); S('floodmast', 63.6, 27, { group: 'freight', soft: true }); S('flak', 78, 35, { group: 'freight' }); S('sam', 84, 34.6, { group: 'freight' });
  B.pad(48 * s, 45.4, 9, 7, { mark: 'H', h: land }); const hg = S('hangar', 62, 46.4, { group: 'freight' }); S('watchtower', 54.6, 44, { group: 'freight', soft: true }); S('fueltank', 70, 45, { soft: true }); S('fueltank', 73.4, 45, { soft: true }); S('barracks', 80, 45, { group: 'freight', soft: true }); B.gate(62 * s, 53, 0, { y: land + 2, door: hg });

  // ---- drowned quarter: works and stores up to their windows in the water round a lagoon
  const wet = (k, x, z, y, o) => D(k, x, z, { y, soft: true, gap: .8, ...o }), v = () => R.int(0, 3);
  wet('factory', 74.6, 14, -1.3, { variant: v() }); wet('warehouse', 88, 14, -1.5, { variant: v() }); wet('refinery', 56.6, 13.6, -1.2, { variant: v() }); wet('warehouse', 39, 14, -1.7, { variant: v() }); wet('ruin', 48.4, 14, -.8, { variant: v() }); wet('factory', 76, 29, -2.2, { variant: v() }); wet('chimney', 86, 24, -1); wet('silo', 60, 27, -1.2); wet('silo', 60, 31, -1.6); wet('warehouse', 88, 32, -1.1, { variant: v() }); wet('towercrane', 84.6, 41, -1); wet('ruin', 74, 40, -1, { variant: v() }); wet('refinery', 57, 49, -1.6, { variant: v() }); wet('factory', 76, 54, -1.5, { variant: v() }); wet('warehouse', 90, 52, -1.8, { variant: v() }); wet('warehouse', 42, 57, -1.6, { variant: v() }); wet('chimney', 50, 54, -1); wet('tankfarm', 60.6, 58, -.9); wet('ruin', 32.6, 52, -1.3, { variant: v() }); wet('silo', 33.6, 21, -1.4); wet('rig', 87, 63, -.6);
  for (const [x, z] of [[56, 39], [35, 45]]) { B.pad(-x * s, z, 5, 5, { mark: 'cross', h: .9, soft: 2.5 }); D(x > 40 ? 'flak' : 'laser', x, z); } B.scatter(['container', 'drums', 'deadtree', 'carwreck', 'antenna'], 40, { area: [Math.min(-94 * s, -28 * s), 6, Math.max(-94 * s, -28 * s), 64], variants: 3, where: (x, z, h) => h < 1.2 }); B.scatter(['streetlamp'], 12, { area: [Math.min(-94 * s, -30 * s), 8, Math.max(-94 * s, -30 * s), 62], wet: true, y: -.7, gap: 1.2, where: (x, z, h) => h > -1.6 });

  // ---- mid-river signal station, dredger islet, channel markers, forts at the mouth of the gorge, flotsam
  B.put('watchtower', 0, 44, { group: 'river' }); B.put('generator', 0, 36.6, { group: 'river' }); B.put('floodmast', 1.2, 40.4, { group: 'river' }); B.put('floodmast', -1, 29.6, { group: 'river' }); B.put('crates', 0, 32.6); B.put('beacon', 0, 28); B.put('beacon', 0, 46.6);
  S('pump', 21, -21.4, { group: 'plant' }); S('floodmast', 19, -19, { group: 'plant' }); S('drums', 23, -18.6, { soft: true }); marks.forEach(([x, z, m], i) => { if (!m) B.put('beacon', x, z, { flat: false }); B.lamp(x, 1.5, z, i & 1 ? 'red' : 'pad'); });
  for (const q of [-1, 1]) { B.put('bunker', q * 21, 80, { h: 3.4 }); B.put('floodmast', q * 17.4, 76.6, { flat: false }); B.put('watchtower', q * 20, 88, { h: 4 }); }
  B.scatter(['container', 'container', 'drums', 'crates'], 22, { area: [-26, -34, 26, 70], wet: true, y: -.3, gap: 1.5, variants: 4, where: (x, z, h) => h < -2 && Math.abs(Math.abs(x) - 9) > 4.6 && Math.abs(z - CZ) > 3.4 });
  for (let x = -56; x <= 56; x += 16) B.lamp(x, x % 32 ? 5.4 - B.h(x, VZ + 1.6) : 5.4 - B.h(x, VZ - 1.6), VZ + (x % 32 ? 1.6 : -1.6), 'sodium', 'rail'); for (let z = 62; z >= -30; z -= 16) B.lamp(VX + 1.6 * s, 5.4 - B.h(VX + 1.6 * s, z), z, 'work', 'rail');
  for (const [x, z] of [[77.8, -52], [86, -51], [82, -60]]) B.lamp(x * s, 1.6, z, 'sodium', 'plant');

  // ---- river: platforms, resupply islet, traffic, beacons
  const pl = [[27 * s, -66.5], [-13 * s, -26], [lag[0], lag[1]]].map(([x, z]) => B.unit('platform', x, z, { y: 0, role: 'moored', yaw: R.range(-.4, .4) })); B.put('resupply', islets[1][0], islets[1][1]);
  const freight = B.lane([[-139, CZ], [139, CZ]]), loop = B.lane([[-4 * s, 6], [-4 * s, -34], [-4 * s, -49], [12 * s, -49], [12 * s, -34], [12 * s, 6], [4 * s, 14]], { loop: true }), south = B.lane([[-20 * s, 8], [-24 * s, 60], [-8 * s, 70], [12 * s, 62], [22 * s, 46], [22 * s, 8]], { loop: true });
  B.convoy([['cargo', 0]], freight, { at: .42, ping: false }); B.convoy([['cargo', 1]], freight, { at: .86, ping: false }); B.convoy(['patrol', 'patrol'], loop, { at: .4, gap: 3 }); B.convoy(['hovercraft', 'hovercraft'], south, { at: .3, gap: 4 }); B.convoy(['patrol'], south, { at: .75 });
  B.convoy(['truck', 'apc', ['truck', 1]], over, { at: .55, ping: true }); B.convoy(['tank', 'aa'], rp, { at: .2 }); B.convoy(['truck', ['truck', 2], 'apc'], rp, { at: .7 }); B.convoy(['apc', 'truck', 'tank'], rw, { at: .35 }); B.convoy([['truck', 1], 'aa'], rw, { at: .8 }); B.convoy(['truck', 'truck', 'tank'], rf, { at: .4 }); B.convoy([['truck', 2], 'apc'], rf, { at: .85 }); B.convoy(['apc', 'apc'], crest, { at: .5, ping: true });
  // ---- power lines
  const line = (g, l) => B.wires(l.map(([x, z]) => S('pylon', x, z, { group: g, soft: true, gap: 0 }))); line('plant', [[33.6, -50.6], [33.6, -36], [33.6, -20], [33.6, 11], [33.6, 25.9]]); line('freight', [[33.6, 26], [16, 26], [-16, 26], [-31, 26]]); line('works', [[-33.6, -50.6], [-33.6, -36], [-33.6, -27]]);

  B.objective({ id: 'power', label: 'DESTROY THE POWER CONTROL STATIONS', short: 'POWER CONTROL', targets: [c1, c2, c3], effect: 'power', groups: ['dam', 'plant', 'works', 'freight'] });
  B.objective({ id: 'platforms', label: 'DISABLE THE ARMED PLATFORMS', short: 'PLATFORMS', targets: pl });
  B.objective({ id: 'warship', label: 'SINK THE RIVERINE WARSHIP', short: 'RIVER WARSHIP', after: ['power', 'platforms'], targets: [], effect: 'command', boss: { kind: 'riverine', x: 0, z: 96, yaw: Math.PI, route: B.lane([[0, 98], [8, 62], [9, 22], [0, 12], [-9, 22], [-8, 62]], { loop: true }) } });

  // ---- banks and hills
  B.scatter(['tree', 'tree', 'tree', 'deadtree', 'boulder', 'rocks', 'scrub'], 330, { where: (x, z, h, q) => h > 1.6 && q < 1.1 && !(Math.abs(x) < 52 && z < -70) && Math.abs(z - VZ) > 4 && Math.abs(x - VX) > 4, variants: 3 }); B.scatter(['drums', 'crates', 'container', 'barricade', 'antenna'], 60, { area: [-95, -61, 95, 50], where: (x, z, h) => h > 1 && h < 1.4 && Math.abs(z - VZ) > 2.6 && Math.abs(x - VX) > 2.6, variants: 3 });
  for (let z = 74; z <= 104; z += 7) for (const q of [-1, 1]) { let x = 8; while (x < 26 && B.h(x * q, z) < .5) x++; B.put('beacon', (x + .6) * q, z, { flat: false }); B.lamp((x + .6) * q, 1.4, z, z % 2 ? 'red' : 'sodium'); if (z % 2 === 0) { B.put('floodmast', (x + 1.6) * q, z + 2.4, { flat: false, soft: true, yaw: -q * Math.PI / 2 }); B.lamp((x - 1) * q, 4 - B.h((x - 1) * q, z + 2), z + 2, 'flood'); } }
  B.unit('interceptor', 6, 10, { y: 5, role: 'patrol', radius: 22 }); B.unit('interceptor', 10, 14, { y: 5, role: 'patrol', radius: 22 }); for (let i = 0; i < 2; i++) B.unit('drone', -20 * s + i * 2, 40 + i, { y: 4, role: 'patrol', radius: 18 }); B.unit('gunship', 50 * s, -34, { y: 9, role: 'patrol', radius: 26 });
  B.gate(100, CZ, -Math.PI / 2, { y: 4 }); B.gate(-100, CZ, Math.PI / 2, { y: 4 });
  B.air = { cap: 5, every: 19, mix: [['interceptor', 2], ['drone', 3], ['interceptor', 3], ['heavy', 1], ['gunship', 1]], first: 16 };
  B.spawn(0, 94, Math.PI); B.extract('pass', 0, 96, 0, { y: 5 });
}
