// 6. CARRIER STORM: a battle fleet in the last evening light. The carrier lies at anchor in the middle, frigates and supply ships circle it, the command ship lies in the west. Round about: a fuel pier (south-west), oil rigs on bridges (south-east), a fortress island (east), arches and sea stacks (north-east, west), a lighthouse island (north-west), transports at anchor (north). The tanker comes in along the open water in the north.
import { SURF, TAU, lerp, smooth, clamp } from './build.js';
export default function sea(B) {
  const R = B.rng, n = B.noise, M = B.mir, deep = -3.4, j = (a, r = 2.5) => a + R.range(-r, r), wet = (kind, x, z, o = {}) => B.put(kind, x, z, { y: 0, flat: false, ...o });
  const cx = R.range(-3, 3), cz = R.range(-3, 3), fort = [j(77), j(-6), 18, 24], light = [j(-75), j(-41), 17, 18], pier = [j(-60), j(63)], rig = [j(54), j(58)], hut = [pier[0] - 33.5, pier[1] + 3, 7, 9], sup = [[j(28), -70 + R.range(-3, 3)], [j(-14), 70 + R.range(-3, 3)]];
  const hill = [fort[0] + 7, fort[1] - 4, 9.5], cape = [light[0] - 4, light[1] - 4, 8];
  const isles = [[...fort, 1.9], [...light, 1.8], [...hut, 1.4], [sup[0][0], sup[0][1], 6.4, 6.4, .8], [sup[1][0], sup[1][1], 6.4, 6.4, .8]];
  // ---- sea stacks: [x, z, kind, yaw, base height]; each one stands on a reef of its own
  const stacks = [], stack = (k, x, z, y = -.6, yaw = R.range(0, TAU)) => stacks.push([x, z, k, yaw, y]), nx = j(71, 2), nz = j(-62, 2), wx = j(-81, 2), wz = j(21, 2);
  stack('arch', nx, nz, -.9, .5); stack('arch', nx - 14, nz + 9, -1.1, 2.1); stack('spire1', nx + 10, nz + 9, -1); stack('spire1', nx - 11, nz - 7, -1); stack('spire2', nx - 3, nz + 14); stack('spire2', nx + 13, nz - 6); stack('spire2', nx - 17, nz - 3); stack('spire1', nx + 20, nz + 1, -1.6); stack('spire2', nx + 4, nz - 16);
  stack('arch', wx + 7, wz - 2, -.9, 1.2); stack('spire1', wx - 4, wz - 5, -1); stack('spire2', wx + 1, wz + 9); stack('spire1', wx - 13, wz + 7, -1.4); stack('spire2', wx + 17, wz + 6); stack('spire2', wx - 16, wz - 9);
  for (const [x, z] of [[-48, -80], [98, 18], [-103, 38], [58, 98], [8, -99], [40, -99], [-22, 99], [-86, -86]]) stack(R.pick(['spire2', 'spire2', 'boulder']), j(x, 4), j(z, 4));
  B.water(0);
  B.height((x, z) => {
    let h = deep; const w = (n.fbm(x * .075, z * .075, 3) - .5) * 1.15, cr = n.ridge(x * .16 + 9, z * .16);
    for (const [ix, iz, rx, rz, top] of isles) { const d = Math.hypot((x - ix) / rx, (z - iz) / rz) + w; if (d < 1.4) h = Math.max(h, lerp(top + (rx > 9 ? cr * 1.5 * smooth(.35, .8, d) : 0), deep, smooth(.86, 1.12, d))); }
    for (const [ix, iz, r] of [hill, cape]) { const d = Math.hypot(x - ix, z - iz) / r + w * .8; h += smooth(1.15, .4, d) * (4.2 + 3.4 * n.ridge(x * .11, z * .11)); }
    for (const [sx, sz, k] of stacks) { const r = k === 'arch' ? 7.5 : k === 'boulder' ? 3 : 4.2, d = Math.hypot(x - sx, z - sz) / r + w * .8 + (n.fbm(x * .22, z * .22, 2) - .5) * 1.1; if (d < 1.3) h = Math.max(h, lerp(.5 + cr * .6, deep, smooth(.4, 1.1, d))); }
    const e = Math.max(Math.abs(x), Math.abs(z)), k = smooth(103, 117, e) * smooth(.42, .56, n.fbm(x * .024 + 7, z * .024 - 3, 2)); if (k > 0) h = Math.max(h, lerp(deep, 2 + 15 * n.ridge(x * .035 + 4, z * .035), k)); // cliffs and skerries around the battlefield
    return h; });
  B.paint((x, z, h, s) => h < -.35 ? SURF.seabed : s > .75 ? SURF.rock : h < .75 ? (n.n(x * .12, z * .12) > .5 ? SURF.sand : SURF.rock) : n.n(x * .09 + 3, z * .09) > .52 ? SURF.grass : h > 4 ? SURF.rock : SURF.dirt);

  // ---- the carrier: bow to +z, island on its left side. Lamps are placed in ship coordinates
  const carrier = B.unit('carrier', cx, cz, { yaw: 0, y: 0, role: 'moored', tag: 'carrier' }), at = (x, z) => [cx + x * M, cz + z], lamp = (x, y, z, k, g = 'deck') => { const [a, b] = at(x, z); B.lamp(a, y - B.h(a, b), b, k, g); };
  for (const z of [-26, -15, -4, 7, 18, 27]) lamp(-5.4, 5.4, z, z % 2 ? 'sodium' : 'flood'); for (const z of [-24, -11, 5, 13, 24]) lamp(4.6, 6, z, 'flood'); lamp(3.6, 7.4, -4, 'flood'); lamp(5.6, 11, -4, 'red'); lamp(0, 4, 29.5, 'red'); lamp(-6, 4, -29.5, 'red'); for (const z of [-20, -8, 4, 16]) lamp(-8.4, 1.6, z, 'work');
  B.gate(...at(-1.5, 11), 0, { y: 3.9, unit: carrier }); B.gate(...at(-3.4, -17), -.12 * M, { y: 3.9, unit: carrier });
  // ---- the fleet
  const loop = (w, d, c = 9) => [[cx - w, cz - d + c], [cx - w + c, cz - d], [cx + w - c, cz - d], [cx + w, cz - d + c], [cx + w, cz], [cx + w, cz + d - c], [cx + w - c, cz + d], [cx - w + c, cz + d], [cx - w, cz + d - c], [cx - w, cz]];
  const inner = B.lane(loop(24, 45), { loop: true }), outer = B.lane(loop(36, 55, 14), { loop: true }), a0 = R.range(0, .3), esc = [0, 1, 2].map(i => B.convoy(['escort'], inner, { at: (a0 + .1 + i / 3) % 1, speed: .85 })[0]);
  B.convoy([['cargo', 0], ['cargo', 1]], outer, { at: .3 + R.range(0, .1), gap: 5 }); B.convoy([['cargo', 0]], outer, { at: .82 }); B.convoy(['patrol', 'patrol'], outer, { at: .56, gap: 3, speed: .27 });
  const plat = [[51, -33], [-45, 14], [38, 28]].map(([x, z]) => B.unit('platform', j(x, 2), j(z, 2), { y: 0, role: 'moored', yaw: R.range(0, TAU) }));
  const command = B.unit('flagship', -61 + R.range(-1, 1), j(-4, 1.5), { y: 0, role: 'moored', yaw: R.pick([0, Math.PI]) });
  for (const [a, b, k] of [[1.6, 8, 'flood'], [-1.6, -8, 'flood'], [2.6, 0, 'work'], [-2.6, 0, 'work']]) { const x = -61 + a, z = -4 + b; B.lamp(x, 4.4 - B.h(x, z), z, k, 'coast'); }
  // ---- objectives: escorts and carrier systems in any order, then the carrier itself
  B.objective({ id: 'escorts', label: 'DESTROY THE ESCORTS AND THEIR COMMAND SHIP', short: 'ESCORTS', targets: [...esc, command], effect: 'command' });
  B.objective({ id: 'systems', label: 'DISABLE THE FLEET DEFENCE SYSTEMS', short: 'FLEET SYSTEMS', targets: ['radar', 'launcherF', 'launcherR'].map(comp => ({ of: carrier, comp })), effect: ['radar', 'launch', 'power'], groups: ['coast'] });
  B.objective({ id: 'carrier', label: 'SINK THE CARRIER', short: 'CARRIER', targets: [carrier], after: ['escorts', 'systems'], effect: 'power', groups: ['deck'] });

  // ---- fuel pier with ships alongside
  { const [x, z] = pier, L = 44, W = 14; B.pad(x, z, L, W, { h: 1.1, soft: 1.6, mark: 'lines' }); for (let i = -L / 2 + 2; i < L / 2; i += 8) { B.put('quay', x + i + 2, z - W / 2 - .5, { y: .66, over: true }); B.put('quay', x + i + 2, z + W / 2 + .5, { y: .66, over: true }); }
    B.unit('cargo', x - 8, z - W / 2 - 4.4, { yaw: Math.PI / 2, y: 0, role: 'moored', variant: 1 }); B.unit('cargo', x + 11, z - W / 2 - 4.6, { yaw: -Math.PI / 2, y: 0, role: 'moored' }); B.unit('cargo', x + 2, z + W / 2 + 4.5, { yaw: Math.PI / 2, y: 0, role: 'moored' });
    for (const i of [-17.5, -13.5, -9.5]) for (const k of [-3.4, 1]) B.put('fueltank', x + i, z + k, { group: 'pier' }); B.put('pipes', x - 13.5, z + 4.8, { group: 'pier', face: false }); B.put('tankfarm', x - 4.4, z - 2.6, { group: 'pier' }); B.put('pump', x - 4.6, z + 3.4, { group: 'pier' });
    B.put('gantry', x + 3.6, z - 3.4, { group: 'pier', over: true }); B.put('gantry', x + 14, z - 3.4, { group: 'pier', over: true }); for (const i of [2.4, 7.2, 12, 16.8]) if (R.chance(.85)) B.put(R.chance(.5) ? 'containers2' : 'containers', x + i, z + 3.6, { variant: R.int(0, 3), soft: true }); B.put('flak', x + 20, z + 4); B.put('floodmast', x - .4, z + 5.6, { group: 'pier' }); B.put('floodmast', x + 20.4, z - 4.6, { group: 'pier' }); B.put('floodmast', x - 20.4, z - 5, { group: 'pier' }); B.put('watchtower', x - 20.4, z + 4.4, { group: 'pier' }); }
  { const [x, z] = hut; B.put('comms', x - 2, z - 2, { group: 'pier' }); B.put('barracks', x + 1, z + 2.6, { group: 'pier' }); B.link('bridge', x + 4.6, pier[1], pier[0] - 21.4, pier[1], { y: -3.1 }); }
  // ---- oil rigs, joined by bridges
  { const [x, z] = rig, br = (a, b, c, d) => B.link('bridge', x + a, z + b, x + c, z + d, { y: -1.5, kinds: ['bridgespan'] }); wet('rig', x - 8.5, z - 8.5); wet('rig', x + 16.5, z - 8.5, { yaw: Math.PI / 2 }); wet('rig', x - 8.5, z + 16.5, { yaw: Math.PI / 2 });
    B.pad(x + 16.5, z + 16.5, 17, 17, { h: 1.2, soft: 1.5, mark: 'hazard' }); B.put('refinery', x + 13.4, z + 13, { group: 'rigs' }); B.put('chimney', x + 22, z + 11.6, { group: 'rigs' }); B.put('fueltank', x + 20.6, z + 16.6, { group: 'rigs' }); B.put('fueltank', x + 20.6, z + 20.6, { group: 'rigs' }); B.put('flak', x + 11, z + 21.6); B.put('floodmast', x + 15.6, z + 22, { group: 'rigs' });
    br(-4, -8.5, 12, -8.5); br(-8.5, -4, -8.5, 12); br(16.5, -4, 16.5, 8.2); br(-4, 16.5, 8.2, 16.5); B.unit('platform', x + 4, z + 4, { y: 0, role: 'moored' }); }
  // ---- fortress island: coastal batteries round a hill with a gate into the rock
  { const [x, z] = fort; B.road([[x - 9, z + 15], [x - 9, z + 2], [x - 8, z - 14], [x + 2, z - 17]], { w: 2.2, kind: 'dirt', surf: SURF.dirt }); B.put('bastion', x - 13, z - 7, {}); B.put('bastion', x - 12.6, z + 9, {}); B.put('sam', x - 4.6, z - 10, {}); B.put('flak', x - 3, z + 16); B.pad(x + 1.6, z + 9.6, 9, 8, { mark: 'H' }); B.put('jetparked', x + .2, z + 9.4, { yaw: .4 }); B.put('jetparked', x + 3.2, z + 9.2, { yaw: .2 });
    B.put('bunker', x - 3.6, z - 2, { group: 'coast' }); B.put('barracks', x + 4.6, z + 15.6, { group: 'coast' }); B.put('generator', x - 4.4, z + 4, { group: 'coast' }); B.put('floodmast', x - 6.4, z + 12, { group: 'coast' }); B.put('floodmast', x - 5.6, z - 6.4, { group: 'coast' }); B.put('searchlight', x - 5.4, z - 15.6, { group: 'coast' }); B.put('radar', hill[0], hill[1], { group: 'coast' }); }
  // ---- lighthouse island
  { const [x, z] = light; B.put('searchlight', cape[0], cape[1], { group: 'coast' }); B.put('watchtower', cape[0] + 2.6, cape[1] + 1.4, { group: 'coast' }); B.put('bastion', x + 11.6, z + 2, {}); B.put('laser', x + 7, z - 11); B.put('bunker', x + 6, z + 8.6, { group: 'coast' }); B.put('barracks', x - 2.4, z + 11.6, { group: 'coast' }); B.put('floodmast', x + 10.6, z + 7, { group: 'coast' }); B.put('floodmast', x + 5, z - 6, { group: 'coast' }); B.put('comms', x + 5.6, z - .6, { group: 'coast' }); }
  // ---- a lookout post in each field of stacks, wrecks on the reefs
  { const [x, z] = [nx + 3, nz + 4]; B.put('watchtower', x - 1, z + 1.6, { y: .5, over: true }); wet('beacon', nx - 7, nz + 4.6, { y: 0 }); wet('beacon', nx + 8, nz - 2, { y: 0 }); B.lamp(nx, 3, nz + 1, 'flood', 'coast'); B.lamp(nx - 14, 3, nz + 9, 'sodium', 'coast'); B.lamp(wx + 7, 3, wz - 2, 'flood', 'coast'); B.lamp(wx - 4, 4, wz + 3, 'work', 'coast'); B.unit('platform', wx - 6, wz + 20, { y: 0, role: 'moored' }); }
  // ---- stacks, resupply, buoys, small craft
  for (const [x, z, k, yaw, y] of stacks) B.put(k, x, z, { y, yaw, over: true }); for (const [x, z] of sup) B.put('resupply', x, z, { y: .8 });
  for (const [x, z, rx, rz] of isles.slice(0, 3)) { const area = [x - rx * 1.2, z - rz * 1.2, x + rx * 1.2, z + rz * 1.2], k = rx / 18; B.scatter(['pines', 'pine', 'pine', 'deadtree'], 26 * k, { area, where: (x, z, h, s) => h > 1.3 && s < 1.3 && n.n(x * .1, z * .1) > .42 }); B.scatter(['rocks', 'boulder', 'rocks', 'scrub', 'crates', 'drums'], 34 * k, { area, where: (x, z, h, s) => h > .3 && s < 1.6 }); }
  for (const [x, z] of stacks) B.scatter(['rocks', 'boulder', 'scrub'], 3, { area: [x - 6, z - 6, x + 6, z + 6], where: (x, z, h) => h > .1 });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) wet('beacon', cx + s * 6 + 1, cz + 62 + i * 4, { y: -.12, soft: true });
  const l1 = B.lane([[-51, -10], [-40, -64], [0, -84], [40, -88], [43, -66], [43, -46], [45, -20], [49, 20], [66, 35], [86, 38], [90, 88], [24, 85], [-12, 86], [-27, 74], [-29, 58], [-40, 44], [-51, 34]], { loop: true }); B.convoy(['patrol', 'patrol', 'patrol'], l1, { at: .1, gap: 2.4 }); B.convoy(['hovercraft', 'hovercraft'], l1, { at: .45, gap: 4 }); B.convoy(['patrol', 'patrol'], l1, { at: .8, gap: 3 });
  const l2 = B.lane([[-99, -66], [-50, -68], [-50, -18], [-99, -12]], { loop: true }); B.convoy(['patrol', 'patrol'], l2, { at: R.range(0, 1), gap: 3 });
  // ---- transports at anchor in the north, marked by buoys
  { const x = j(-30), z = j(-62, 1.5); B.unit('cargo', x, z, { yaw: Math.PI / 2, y: 0, role: 'moored' }); B.unit('cargo', x + 3, z + 7, { yaw: Math.PI / 2, y: 0, role: 'moored', variant: 1 }); for (const [a, b] of [[-14, 0], [-13, 9], [15, 0], [17, 8]]) wet('beacon', x + a, z + b, { y: -.12 }); B.lamp(x - 4, 5, z + 3.5, 'flood', 'coast'); B.lamp(x + 6, 5, z + 3.5, 'work', 'coast'); }
  B.unit('interceptor', cx + 10, cz - 14, { y: 7, role: 'patrol', radius: 26 }); B.unit('interceptor', cx + 14, cz - 10, { y: 7, role: 'patrol', radius: 26 }); B.unit('gunship', 60, -30, { y: 7, role: 'patrol', radius: 26 }); B.unit('bomber', -40, -30, { y: 8, role: 'patrol', radius: 40 });
  B.air = { cap: 6, every: 14, mix: [['interceptor', 2], ['drone', 5], ['heavy', 1], ['interceptor', 3], ['bomber', 1], ['heavy', 2]], first: 9 };
  B.spawn(6, 96, Math.PI); B.extract('tanker', -14, -80, Math.PI / 2, { from: [-134, -80] });
}
