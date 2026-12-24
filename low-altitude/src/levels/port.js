// 1. BLACKWATER NAVAL YARDS: a twilight harbour. Sea in the south (+z), a deep basin cut into the land with the command battleship in it, a container terminal, a tank farm, a naval airfield, two fortified islands.
import { SURF, lerp, smooth } from './build.js';
export default function port(B) {
  const R = B.rng, n = B.noise, bx = R.range(-6, 6), W = 24, coast = 14, land = 1.1; // basin centre, half width
  const inBasin = (x, z) => x > bx - W && x < bx + W && z > -40 && z <= coast + 1;
  const isl = [[-62, 56, 19, 15], [60, 60, 17, 16], [8 + R.range(-6, 6), 58, 8, 7]];
  B.water(0);
  B.height((x, z) => {
    let h = z < coast && !inBasin(x, z) ? land : -3.2; for (const [ix, iz, rx, rz] of isl) { const d = Math.max(Math.abs(x - ix) - rx, Math.abs(z - iz) - rz) + (n.n(x * .11, z * .11) - .5) * 2.5; h = Math.max(h, lerp(1.4, -3.2, smooth(-1, 3.5, d))); }
    const ridge = Math.max(smooth(-86, -112, z), z < coast + 6 ? smooth(92, 114, Math.abs(x)) * smooth(24, -14, z) : 0); if (ridge > 0) h += ridge * (8 + 17 * n.ridge(x * .03 + 4, z * .03)); // hills behind the port
    const hill = Math.hypot(x - 78, z + 60); h += smooth(17, 8, hill) * 3.4; return h; });
  B.paint((x, z, h, s) => h < -.3 ? SURF.seabed : z < -84 || Math.abs(x) > 93 ? (s > .8 ? SURF.rock : n.n(x * .06, z * .06) > .45 ? SURF.grass : SURF.dirt) : z > coast + 2 ? (s > .5 ? SURF.rock : SURF.concrete) : n.n(x * .05 + 9, z * .05) > .62 && z < -46 ? SURF.dirt : SURF.concrete);
  // ---- roads and the harbour railway
  const ring = B.road([[-80, -48], [-34, -48], [34, -48], [82, -44], [84, -20], [84, 2], [40, 3], [bx + W + 7, -2], [bx + W + 7, -42], [bx - W - 7, -42], [bx - W - 7, 0], [-50, 3], [-84, 0], [-86, -30]], { w: 3, loop: true, kind: 'asphalt', surf: SURF.asphalt, lamps: 17 });
  const rail = B.road([[-138, -64], [-70, -61], [0, -58], [70, -30], [92, -26], [138, -24]], { w: 2, kind: 'rail' });
  B.road([[-46, -80], [46, -80]], { w: 8, kind: 'runway', curve: false }); B.road([[-40, -72], [40, -72]], { w: 3, kind: 'taxi' }); B.road([[-30, -72], [-30, -48]], { w: 2.6 }); B.road([[34, -48], [34, -72]], { w: 2.6 });
  // ---- command battleship at the west wall of the basin, quays all round
  for (let z = -36; z <= 10; z += 8) { B.put('quay', bx - W, z, { yaw: Math.PI / 2, y: .66, over: true }); B.put('quay', bx + W, z, { yaw: -Math.PI / 2, y: .66, over: true }); } for (let x = bx - W + 4; x < bx + W; x += 8) B.put('quay', x, -40, { y: .66, over: true });
  for (let x = bx + W + 5; x < 90; x += 8) B.put('quay', x, coast, { y: .66, over: true }); for (let x = bx - W - 5; x > -90; x -= 8) B.put('quay', x, coast, { y: .66, over: true });
  const flag = B.unit('flagship', bx - W + 5.4, -15, { yaw: 0, y: 0, role: 'moored', tag: 'flagship' });
  B.unit('escort', bx + W - 4, -20, { yaw: Math.PI, y: 0, role: 'moored' });
  for (const z of [-26, -6]) B.put('gantry', bx - W - 3.4, z, { yaw: Math.PI / 2, face: false, group: 'yard', over: true });
  B.put('flak', bx - W - 3.4, -16, { group: 'yard' }); B.put('laser', bx + W + 3, -30); B.put('flak', bx + 3, -43.6);
  // bridge across the mouth of the basin: fly over it or under it
  B.link('bridge', bx - W - 8, 9, bx + W + 8, 9, { y: .1, kinds: ['bridge', 'bridgespan'] }); B.link('elrail', -84, -53.5, -36, -53.5, { y: land });
  // ---- container terminal in the east
  for (const [x, z] of [[46, 9.2], [62, 9.2], [78, 9.2]]) B.put('gantry', x + R.range(-2, 2), z, { yaw: 0, group: 'yard', over: true }); B.unit('cargo', 52, coast + 4.6, { yaw: Math.PI / 2, y: 0, role: 'moored' }); B.unit('cargo', 77, coast + 4.6, { yaw: Math.PI / 2, y: 0, role: 'moored', variant: 1 });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) if (R.chance(.86)) B.put(R.chance(.6) ? 'containers2' : 'containers', 43 + j * 5.7 + (j > 3 ? 1.6 : 0) + R.range(-.2, .2), -2 - i * 4.4, { variant: R.int(0, 3), soft: true, yaw: 0 });
  B.put('warehouse', 58, -38, { group: 'yard' }); B.put('warehouse', 72, -37, { group: 'yard', variant: 1 }); B.put('towercrane', 40, -37, { group: 'yard' }); B.put('flak', 66, -29, {}); B.put('floodmast', 40, -14, { group: 'yard' }); B.put('floodmast', 74, -14, { group: 'yard' });
  // ---- tank farm in the west: burns well
  for (const [x, z] of [[-60, -8], [-66, -8], [-72, -8], [-60, -15], [-66, -15], [-78, -12]]) B.put('fueltank', x + R.range(-.5, .5), z, { group: 'west' }); B.put('tankfarm', -47, -10, { group: 'west' }); B.put('tankfarm', -47, -18, { group: 'west' }); B.put('pipes', -66, -20.5, { group: 'west' }); B.put('refinery', -58, -29, { group: 'west' }); B.put('pump', -48, -27, { group: 'west' }); B.put('flak', -72, -17); B.put('floodmast', -54, -4, { group: 'west' });
  B.put('power', -74, -38, { group: 'west' }); B.put('substation', -64, -39, { group: 'west' }); B.put('warehouse', -48, -39, { group: 'west' });
  // ---- naval airfield in the north
  const hg = B.put('hangar', -14, -64.5, { group: 'air' }), h2 = B.put('hangar', 8, -65, { group: 'air' }); B.gate(-44, -80, Math.PI / 2, { y: land + 1.2, door: hg }); B.gate(44, -80, -Math.PI / 2, { y: land + 1.2, door: h2 });
  for (const x of [-26, -22, 18, 22]) B.put('jetparked', x, -67.5, { yaw: R.range(-.3, .3), soft: true }); B.put('comms', 28, -66, { group: 'air' }); B.put('sam', 0, -74.8 + 6, { soft: true }); B.put('watchtower', -36, -68); B.put('searchlight', 40, -68, { group: 'air' });
  for (let x = -44; x <= 44; x += 8) { B.put('beacon', x, -75.4, { group: 'air', soft: true }); B.put('beacon', x, -84.6, { group: 'air', soft: true }); }
  // ---- objectives
  B.pad(-66, 56, 12, 12, { mark: 'grid' }); const r1 = B.put('radar', -66, 56, { over: true }); B.put('sam', -56, 62); B.put('flak', -74, 48); B.put('barracks', -58, 50); B.put('generator', -74, 62); B.put('searchlight', -52, 52);
  B.pad(78, -60, 11, 11, { mark: 'lines' }); const r2 = B.put('radar', 78, -60, { over: true }); B.put('flak', 70, -58, {}); B.put('laser', 84, -52); B.put('watchtower', 72, -66);
  B.pad(16, -52.5 + 26, 1, 1, {}); // keeps the inner quay level
  const dx = 52, dz = -62; B.pad(dx, dz, 22, 15, { mark: 'hazard' }); const deps = [B.put('depot', dx - 6.5, dz - 3), B.put('depot', dx + .5, dz - 3), B.put('depot', dx + 7, dz - 3)]; B.put('crates', dx - 4, dz + 2.6, { soft: true }); B.put('drums', dx + 1, dz + 2.4, { soft: true }); B.put('drums', dx + 4, dz + 3, { soft: true }); B.put('flak', dx - 2, dz + 5.2); B.put('watchtower', dx + 9, dz + 5);
  B.objective({ id: 'radar', label: 'DESTROY THE EARLY WARNING RADARS', short: 'WARNING RADARS', targets: [r1, r2], effect: 'radar' });
  B.objective({ id: 'supply', label: 'DESTROY THE SUPPLY DEPOTS', short: 'SUPPLY DEPOTS', targets: deps, effect: 'launch' });
  B.objective({ id: 'flag', label: 'SINK THE COMMAND VESSEL', short: 'COMMAND VESSEL', targets: [flag], effect: ['command', 'power'], groups: ['yard'] });
  // ---- islands and the sea
  B.put('bunker', 60, 58); B.put('sam', 52, 66); B.put('flak', 68, 68); B.put('fieldpylon', 70, 52, {}); B.put('crates', 54, 52, { soft: true }); B.put('resupply', isl[2][0], isl[2][1]);
  const sea1 = B.lane([[-30, 30], [30, 32], [38, 78], [-34, 80]], { loop: true }), sea2 = B.lane([[-88, 28], [-34, 24], [30, 24], [90, 32], [88, 88], [-88, 88]], { loop: true }); B.convoy(['patrol', 'patrol'], sea1, { at: .22, gap: 3 }); B.convoy(['patrol'], sea1, { at: .7 }); B.convoy(['hovercraft', 'hovercraft'], sea2, { at: .55, gap: 4 }); B.convoy([['cargo', 0]], sea2, { at: .9 }); B.unit('platform', -20, 46, { y: 0, role: 'moored' });
  // ---- traffic
  B.convoy(['apc', 'truck', ['truck', 1], 'tank'], ring, { at: .3 }); B.convoy(['tank', 'aa'], ring, { at: .62 }); B.convoy([['truck', 2], 'truck', 'apc'], ring, { at: .92 }); B.train(rail, [0, 1, 1, 2, 3], { at: .35 }); B.unit('hover', 30, -24, { role: 'guard' }); B.unit('aa', 60, -53.6, { role: 'guard' });
  B.scatter(['drums', 'crates', 'container', 'barricade'], 46, { where: (x, z) => z < 10 && z > -56 && Math.abs(x) < 88, variants: 3 }); B.scatter(['scrub', 'rocks', 'tree', 'boulder'], 120, { where: (x, z, h, s) => (z < -86 || Math.abs(x) > 94) && s < 1.2 }); B.scatter(['antenna', 'floodmast'], 8, { where: (x, z) => z < 8 && z > -56 && Math.abs(x) < 88, gap: 1 });
  B.unit('interceptor', 20, 40, { y: 5, role: 'patrol', radius: 24 }); B.unit('interceptor', 24, 44, { y: 5, role: 'patrol', radius: 24 }); for (let i = 0; i < 4; i++) B.unit('drone', -14 + i * 2, 52 + i, { y: 4, role: 'patrol', radius: 18 }); B.unit('gunship', -40, -30, { y: 7, role: 'patrol', radius: 30 });
  B.air = { cap: 6, every: 15, mix: [['interceptor', 2], ['drone', 5], ['interceptor', 3], ['heavy', 1]], first: 16 };
  B.spawn(isl[2][0] + 2, 92, Math.PI); B.extract('ship', bx * .5 - 22, 74, Math.PI / 2, { from: [-134, 74] });
}
