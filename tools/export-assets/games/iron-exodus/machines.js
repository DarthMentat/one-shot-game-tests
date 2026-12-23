// The enemy: walkers, drones, crawlers, mortar carriers and the two commanders, intact and damaged, every state of the game's AI as a clip; and the evacuation ship.
import { createMachines } from '@game/machines'; import { THREE, at } from '../_util.js';
const { sin, cos, exp, max, min, floor, PI } = Math, clamp = (v, a, b) => min(b, max(a, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt));
const chain = (root, list, n) => { const names = Array(n).fill(null), parents = Array(n).fill(0); parents[0] = -1; names[0] = root; for (const q of list.trim().split(/\s+/)) { const [i, nm, p] = q.split(':'); names[+i] = nm; parents[+i] = +p; } return { names, parents }; };
const pads = (a, s) => Array.from({ length: 15 }, (_, i) => `${a + i}:track_pad_${s}_${i + 1}:0`).join(' ');
const RIG = {
  walker: chain('pelvis', '1:torso:0 2:head:1 3:upper_arm_R:1 4:forearm_R:3 5:gun:4 6:upper_arm_L:1 7:forearm_L:6 8:tool_L:7 9:thigh_L:0 10:shin_L:9 11:foot_L:10 12:thigh_R:0 13:shin_R:12 14:foot_R:13 15:piston_L:9 16:piston_R:12 17:gun_barrel:5', 18),
  drone0: chain('body', '1:duct_L:0 2:duct_R:0 3:rotor_L:1 4:rotor_R:2 7:gun:0 8:tail:0', 9), drone1: chain('body', '1:duct_front:0 2:duct_rear:0 3:rotor_front_R:1 4:rotor_front_L:1 5:rotor_rear_R:2 6:rotor_rear_L:2 7:gun:0 8:tail:0', 9),
  bit: chain('body', '1:thigh_front_L:0 2:shin_front_L:1 3:thigh_front_R:0 4:shin_front_R:3 5:thigh_rear_L:0 6:shin_rear_L:5 7:thigh_rear_R:0 8:shin_rear_R:7 9:eye_turret:0', 10),
  support: chain('hull', '1:turret:0 2:mortar_tube:1 3:barrel:2 4:crane_mast:0 5:crane_boom:4 6:crane_jib:5 7:crane_hook:0 8:wheel_L_1:0 9:wheel_L_2:0 10:wheel_L_3:0 11:wheel_R_1:0 12:wheel_R_2:0 13:wheel_R_3:0 ' + pads(14, 'L') + ' ' + pads(29, 'R'), 44),
  boss0: chain('pelvis', '1:torso:0 2:head:1 3:upper_arm_R:1 4:forearm_R:3 5:hammer:4 6:upper_arm_L:1 7:forearm_L:6 8:chaingun:7 9:thigh_L:0 10:shin_L:9 11:foot_L:10 12:thigh_R:0 13:shin_R:12 14:foot_R:13 15:leg_piston_L:9 16:leg_piston_R:12 17:rocket_pod_L:1 18:rocket_pod_R:1 19:pod_lid_L:17 20:pod_lid_R:18 21:chaingun_barrels:8 22:chest_plate:1 23:ram_pauldron:1 24:shin_plate:10 25:arm_piston_R:3 26:arm_piston_L:6', 27),
  boss1: chain('core', '1:turret:0 2:emitter:1 ' + ['front_L', 'front_R', 'rear_L', 'rear_R'].map((s, i) => `${3 + i * 3}:thigh_${s}:0 ${4 + i * 3}:shin_${s}:${3 + i * 3} ${5 + i * 3}:foot_${s}:${4 + i * 3}`).join(' ') + ' 15:hammer_arm_R:0 16:hammer_forearm_R:15 17:hammer_R:16 18:hammer_arm_L:0 19:hammer_forearm_L:18 20:hammer_L:19 21:cheek_gun_L:1 22:cheek_gun_R:1 23:bay_door_L:1 24:bay_door_R:1 25:rocket_cells:1 26:petal_1:2 27:petal_2:2 28:petal_3:2 29:petal_4:2 30:sensor_ring:1 31:orb:2 32:orb_shards:2 33:shed_plate:1 34:rocket_cell_lid:25 35:bay_drone_L:1 36:bay_drone_R:1', 37),
  ship: chain('hull', [1, 2, 3, 4].map(i => `${i}:engine_pod_${i}:0 ${4 + i}:exhaust_${i}:${i} ${9 + i}:landing_foot_${i}:0 ${13 + i}:landing_strut_${i}:0`).join(' ') + ' 9:ramp:0 18:ramp_piston_L:0 19:ramp_piston_R:0', 20),
};
// ---- clip kinds
const hold = (name, st, dur, more) => ({ name, st, dur, loop: true, blend: .5, ...more }), go = (name, st, v, dur, more) => ({ name, st, v, dur, loop: true, extras: { speed: v }, ...more });
/** a row of states with their lengths; `tail` seconds of the last ordinary state are kept at the end */
const acts = (name, seq, more = {}) => ({ name, seq, dur: +(seq.reduce((a, q) => a + q[1], 0) + (more.tail ?? .5)).toFixed(3), warm: 1.5, ...more });
const hits = (base, dirs = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }) => Object.entries(dirs).map(([k, d]) => acts('hit_from_' + k, [['stagger', .5]], { base, kick: d, tail: .4 }));
const sweep = (A, T) => t => A * sin(t / T * 2 * PI), step3 = (n, gap, k = 7) => (t) => { const i = floor(t / gap); return t < 0 || i >= n && t - (n - 1) * gap > 1 / k ? 0 : max(0, 1 - (t - min(i, n - 1) * gap) * k); };
/** rotors turn 6.5 times a second here, so that they are back after every two seconds */
const ROT = { min: 1.9, max: 8.1 }, SPIN = 13 * PI;
/** one round of the tracks; wheels have five spokes */
const TRK = [[.66, .4], [-.62, .42], [-.7, .3], [-.44, .045], [.44, .045], [.72, .28]].reduce((a, p, i, L) => a + Math.hypot(p[0] - L[(i + 1) % 6][0], p[1] - L[(i + 1) % 6][1]), 0), spokes = (r, sg) => new THREE.Matrix4().makeRotationX(sg * Math.round(TRK / r / (PI * .4)) * PI * .4);
/** a limb whose bending plane degenerates for a moment gets square axes again */
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), square = m => { m.extractBasis(X, Y, Z); if (Y.lengthSq() < .5) return; Y.normalize(); X.addScaledVector(Y, -X.dot(Y)).normalize(); const [x, y, z] = m.elements.slice(12); m.makeBasis(X, Y, Z.crossVectors(X, Y)).setPosition(x, y, z); };
/** a part that has no size at rest is laid out at this size */
const sized = (m, k) => { const p = new THREE.Vector3().setFromMatrixPosition(m); m.makeScale(k, k, k).setPosition(p); };
const W = 1.7, wl = (v, k = 1) => W * k / v;
const walker = V => [
  hold('dormant', 'idle', 1, { aware: false, base: 'idle' }), hold('idle', 'chase', { min: 4, max: 9 }, { near: 6 }), { name: 'wake_up', st: 'idle', dur: 1.2, warm: 1.5, wakeAt: 0, base: 'idle' },
  go('patrol', 'idle', .7, wl(.7), { aware: false }), go('walk', 'chase', 1.5, wl(1.5)), go('advance', 'chase', 2.1, wl(2.1)), go('rush', 'chase', 2.5, wl(2.5), { near: 2 }), go('walk_backward', 'chase', 1.5, wl(1.5), { dir: PI }), go('strafe_left', 'chase', 1.5, wl(1.5), { dir: PI / 2 }), go('strafe_right', 'chase', 1.5, wl(1.5), { dir: -PI / 2 }), go('run_to_cover', 'hide', 2.6, wl(2.6)),
  hold('take_cover', 'hide', { min: 3, max: 8 }), hold('aim_sweep', 'chase', 6, { aim: sweep(1.2, 6) }),
  acts('shoot', [['aimWind', .95], ['shoot', V === 2 ? .5 : .28], ['recover', .4]], { rec: V === 2 ? step3(3, .15) : step3(1, .15), recAt: .95, near: 6 }), acts('melee', [['windup', .72], ['swing', .2], ['recover', .75]], { near: 1.7, lunge: [.72, .2, 2.6], extras: { distance: .5 } }),
  hold('block_hold', 'block', { min: 2, max: 7 }, { near: 1.8, mid: .5 }), acts('block', [['block', 1]], { near: 1.8, tail: .5 }), acts('block_hit', [['block', .9]], { near: 1.8, kick: [0, -.6], kickAt: .4, flashOnly: true }), ...hits('chase'),
];
const drone = () => [
  hold('dormant', 'idle', ROT, { aware: false }), hold('idle', 'prowl', ROT), ...[['patrol', 'idle', 1.4, 0], ['fly_forward', 'prowl', 4.7, 0], ['strafe_left', 'prowl', 3.5, PI / 2], ['strafe_right', 'prowl', 3.5, -PI / 2]].map(([n, s, v, dir]) => go(n, s, v, ROT, { dir, aware: s !== 'idle' })),
  acts('shoot', [['shootWind', .42], ['shoot', .34]], { rec: step3(2, .16), recAt: .42 }), acts('dart', [['dart', .72], ['retreat', .5]], { near: 3.5, dart: true, extras: { distance: 3.4 } }), hold('disrupted', 'recoil', 1.5, { loop: false, warm: 1.5, seq: [['recoil', 1.5]], spin: 6, dur: 2 }), ...hits('prowl'),
];
const bit = () => [
  hold('dormant', 'idle', { min: 3, max: 7 }, { aware: false }), hold('idle', 'prowl', { min: 2, max: 6 }), ...[['crawl', 'idle', 1.4, 0], ['run', 'prowl', 3.8, 0], ['strafe_left', 'prowl', 3, PI / 2], ['strafe_right', 'prowl', 3, -PI / 2]].map(([n, s, v, dir]) => go(n, s, v, { min: .62 * 2 / v, max: 6 }, { dir, aware: s !== 'idle' })),
  acts('shoot', [['shootWind', .42], ['shoot', .34]], { rec: step3(1, .16), recAt: .42 }), acts('leap', [['dart', .72], ['retreat', .5]], { near: 3.5, dart: true, extras: { distance: 3.4 } }), acts('disrupted', [['recoil', 1.5]], { spin: 6 }), ...hits('prowl'),
];
const support = () => [
  hold('dormant', 'idle', { min: 4, max: 9 }, { aware: false }), hold('idle', 'chase', { min: 4, max: 9 }), hold('turret_sweep', 'chase', 8, { aim: sweep(1.6, 8), blend: .8 }), ...[['patrol', 'idle', .6, 0], ['drive', 'chase', 1.25, 0], ['drive_backward', 'chase', 1.1, PI]].map(([n, s, v, dir]) => go(n, s, v, TRK / v, { dir, aware: s !== 'idle', turn: (k, i) => i > 7 && i < 14 ? spokes(i % 3 === 0 ? .12 : .13, dir ? -1 : 1) : null })),
  acts('mortar', [['mortarWind', .6], ['shoot', .4]], { rec: step3(1, 1), recAt: .6, tail: .9 }), ...hits('chase'),
];
const boss0 = () => [
  hold('dormant', 'idle', { min: 4, max: 9 }, { aware: false }), hold('idle', 'chase', { min: 4, max: 9 }), { name: 'wake_up', st: 'idle', dur: 1.6, warm: 1.5, wakeAt: 0 }, go('walk', 'chase', 1.95, 3.4 / 1.95), go('walk_enraged', 'chase', 2.25, 3.4 / 2.25, { hp: .4 }), hold('aim_sweep', 'chase', 6, { aim: sweep(1, 6) }),
  acts('hammer_slam', [['slamWind', 1], ['slam', .35], ['stunned', .95]], { near: 2, tail: .7 }), acts('charge', [['chargeWind', .9], ['charge', .8], ['stunned', 1.5]], { lunge: [.9, .8, 10.5], near: 7, tail: .7, extras: { distance: 8.1 } }), acts('rockets', [['rocketWind', .6], ['rocket', .5]], { near: 6, tail: .8 }),
  acts('chaingun', [['burstWind', .85], ['burstshoot', .75]], { rec: step3(5, .13), recAt: .85, left: 5, near: 6, tail: .8 }), ...hits('chase', { front: [0, -1], left: [-1, 0], right: [1, 0] }), acts('dying', [['dying', 2]], { hp: .001, tail: 0 }),
];
const boss1 = () => [
  hold('dormant', 'idle', { min: 4, max: 9 }, { aware: false }), hold('idle', 'chase', { min: 4, max: 9 }), { name: 'wake_up', st: 'idle', dur: 1.6, warm: 1.5, wakeAt: 0 }, go('walk', 'chase', 1.5, 2.1 / 1.5), go('walk_enraged', 'chase', 1.8, 2.1 / 1.8, { hp: .4 }), go('walk_backward', 'chase', 1.5, 2.1 / 1.5, { dir: PI }), hold('aim_sweep', 'chase', 6, { aim: sweep(1.2, 6) }),
  acts('hammer_slam', [['slamWind', 1], ['slam', .35], ['stunned', .95]], { near: 2.2, tail: .7 }), acts('beam', [['beamWind', 1], ['beam', 1.75], ['stunned', 1.2]], { beam: true, near: 6, tail: .7 }), acts('rockets', [['rocketWind', .6], ['rocket', .5]], { near: 6, tail: .8 }), acts('guns', [['burstWind', .85], ['burstshoot', .75]], { rec: step3(5, .13), recAt: .85, left: 5, near: 6, tail: .8 }),
  acts('deploy_drones', [['deployWind', .8], ['deploy', .5]], { near: 6, tail: .8 }), ...hits('chase', { front: [0, -1], left: [-1, 0], right: [1, 0] }), acts('dying', [['dying', 2]], { hp: .001, tail: 0 }),
];
const KIND = { walker: [.55, 'chase'], drone: [.35, 'prowl'], bit: [.3, 'prowl'], support: [.72, 'chase'], boss: [1.2, 'chase'] };
function machine(name, kind, variant, rig, density, clips, hp = 1, seed = 5) {
  return { name, density, setup({ scene }) {
    const M = createMachines(scene), sim = { enemies: [], player: null, ship: null }; let e, T = 0, c, live; for (let i = 0; i < 4; i++) M.update(1 / 60, 0, sim); const [r, base] = KIND[kind];
    const start = k => { c = k; sim.enemies = []; M.update(1 / 60, T, sim); sim.player = { x: 0, y: 0, z: 6, vx: 0, vz: 0, hp: 9, maxHp: 10, state: 'move', p: 0, hidden: false }; e = { id: 7, kind, variant, x: 0, y: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: 0, aim: 0, r, state: '', t: 0, dur: 1, p: 0, spd: 0, gait: 0, hp: 100 * hp, maxHp: 100, flash: 0, recoil: 0, aware: true, blocking: false, seed, beamA: 0, beamLen: 6, sw: 1, left: 0 }; sim.enemies = [e]; };
    const step = (t, dt, abs) => {
      T += dt; let st = c.st || c.base || base, v = c.v || 0, dir = c.dir || 0, at0 = -10, dur = 1; e.aware = c.aware ?? true; if (c.wakeAt != null) e.aware = t >= c.wakeAt; if (c.base === 'idle' && c.aware === false) e.aware = false; if (c.hp) e.hp = 100 * (c.seq ? (t < 0 ? hp : min(hp, c.hp)) : min(hp, c.hp));
      if (c.seq) { st = c.base || base; let a = 0; for (const [s, d] of c.seq) { if (t >= a - 1e-6 && t < a + d - 1e-6 || s === 'dying' && t >= a) { st = s; at0 = a; dur = d; } a += d; } if (t >= a && st !== 'dying') at0 = a; if (c.lunge && t >= c.lunge[0] && t < c.lunge[0] + c.lunge[1]) v = c.lunge[2]; if (c.dart && st === 'dart') { const u = (t - at0) / dur; v = u < .42 ? -1.4 : 8.6; } if (c.dart && st === 'retreat') { v = 4.8; dir = PI + .6; } }
      if (e.state !== st) { e.state = st; e.t = 0; } else if (!c.mid || e.t < c.mid) e.t += dt; e.dur = dur; e.p = clamp(e.t / dur, 0, 1); e.blocking = st === 'block';
      const acc = c.v ? 100 : st === 'dart' || st === 'charge' || st === 'swing' ? 35 : 8; e.vx = damp(e.vx, sin(dir) * v, acc, dt); e.vz = damp(e.vz, cos(dir) * v, acc, dt); if (st === 'stunned') e.vx = e.vz = 0;
      if (c.kick) { const k = t - (c.kickAt || 0), q = k < 0 ? 0 : exp(-8 * k) * 5; e.kx = c.kick[0] * q; e.kz = c.kick[1] * q; e.flash = k < 0 ? 0 : max(0, 1 - 7 * k); }
      const mx = (e.vx + e.kx) * dt, mz = (e.vz + e.kz) * dt, m = Math.hypot(mx, mz); e.x += mx; e.z += mz; e.spd = damp(e.spd, m / dt, 20, dt); e.gait += m; if (c.spin && st === 'recoil') e.face += c.spin * dt;
      e.aim = c.aim ? c.aim(t) : e.face; if (c.rec) { const q = t - c.recAt; e.recoil = c.rec(q); if (c.left) e.left = clamp(c.left - 1 - floor(max(0, q) / .13), 0, 5); }
      if (c.beam) { const q = clamp(t - 1, 0, 1.75); if (t < 0) e.beamA = 0; else if (st === 'beamWind') e.beamA = -.85; else if (st === 'beam') e.beamA = -.85 + q; const w = t < 0 || st === 'chase' ? 0 : e.beamA; if (st !== 'stunned') e.face += clamp(w - e.face, -4.5 * dt, 4.5 * dt); e.aim += clamp((st === 'stunned' ? e.face : w) - e.aim, -6 * dt, 6 * dt); }
      sim.player.x = e.x; sim.player.z = e.z + (c.near || 6); if (live?.ent === e && kind === 'drone') live.spin += dt * (SPIN - (st === 'recoil' ? 9 : 41 + live.spd * 2)); M.update(dt, abs + 10, sim); live = M.models.find(q => q.ent === e);
      // the game never moves the walkers' feet (they glide); their gait is written and works, so it is switched on here
      if (kind === 'walker' && !live.trunk0) { live.trunk0 = live.trunk; live.trunk = function (...a) { this.feet.update(this, 1 / 60, this.dg); this.trunk0(...a); }; }
      if (rig === 'boss1') for (let i = 3; i < 15; i++) if (i % 3 !== 2) square(live.M[i]);
    };
    const idle = { st: 'idle', aware: false }; const list = hp < 1 ? clips.filter(q => /^(dormant|idle|walk|walk_enraged|run|drive|fly_forward|hit_from_front|dying)$/.test(q.name)) : clips;
    return { rest() { start(idle); for (let i = 0; i < 90; i++) step(0, 1 / 60, i / 60); if (rig === 'boss1') for (const i of [31, 32]) sized(live.M[i], .35); }, clips: list.map(k => ({ ...k, start: () => start(k), step })), origin: () => at(e.x, 0, e.z), skip: o => o.isInstancedMesh, nameOf: () => name.split('/').pop(), rig: () => ({ name: name.split('/').pop(), ...RIG[rig], rebind: true, shear: .06 }) };
  } };
}
function ship() {
  const D = 1 / 60, ph = (phase, f) => t => ({ phase: t < 0 && phase !== 'inbound' ? (phase === 'liftoff' ? 'landed' : phase) : phase, x: 0, z: 0, ...f(t) }), land = { y: 0, yaw: 0 };
  const inb = t => { const e = 1 - (1 - clamp(t / 5.5, 0, 1)) ** 2; return { phase: 'inbound', x: 0, z: 0, y: 16 * (1 - e), yaw: (1 - e) * 1.1, t: clamp(t, 0, 5.5), ramp: 0 }; }, ld = t => ({ phase: 'landed', x: 0, z: 0, ...land, t, ramp: min(1, max(0, t) * 1.2) }), lf = t => { const u = max(0, (t / 3.6 - .12) / .88); return { phase: 'liftoff', x: 0, z: 0, y: 17 * u * u, yaw: -.9 * u * u, t, ramp: max(0, 1 - 1.6 * t) }; };
  const CL = [{ name: 'inbound', dur: 5.5, warm: .5, at: t => inb(max(0, t)), extras: { height: 16 } }, { name: 'touchdown', dur: 2.5, warm: 6, at: t => t < 0 ? inb(5.5 + t) : ld(t) }, { name: 'landed', dur: 1, loop: true, warm: 5, blend: .3, at: t => ld(t + 5) }, { name: 'flight', dur: { min: 2, max: 6 }, loop: true, warm: 4, blend: .5, at: () => ({ ...inb(2), y: 4, yaw: 0 }) }, { name: 'liftoff', dur: 3.6, warm: 4, at: t => t < 0 ? ld(t + 4) : lf(t), extras: { height: 17 } }];
  return { name: 'vehicles/evacuation_ship', density: 220, setup({ scene }) { const M = createMachines(scene), sim = { enemies: [], player: { x: 0, z: 0 }, ship: null }; for (let i = 0; i < 4; i++) M.update(D, 0, sim); let c; const start = k => { c = k; sim.ship = null; M.update(D, 0, sim); }, step = (t, dt, abs) => { sim.ship = c.at(t); M.update(dt, abs, sim); };
    return { rest() { start({ at: ld }); for (let i = 0; i < 300; i++) step(i / 60, D, i / 60); }, clips: CL.map(k => ({ ...k, start: () => start(k), step })), skip: o => o.isInstancedMesh, nameOf: () => 'evacuation_ship', rig: () => ({ name: 'evacuation_ship', ...RIG.ship, rebind: true, shear: .06 }) }; } };
}
export function machines() {
  const L = [...['cannon_blade', 'shield', 'triple_barrel_claw'].map((n, v) => ['enemies/walker_' + n, 'walker', v, 'walker', 520, walker(v)]), ['enemies/drone_twin_rotor', 'drone', 0, 'drone0', 700, drone()], ['enemies/drone_quad_rotor', 'drone', 1, 'drone1', 700, drone()], ['enemies/crawler_bit', 'bit', 0, 'bit', 800, bit()], ['enemies/mortar_carrier', 'support', 0, 'support', 420, support()], ['bosses/siege_breaker', 'boss', 0, 'boss0', 300, boss0()], ['bosses/beam_fortress', 'boss', 1, 'boss1', 300, boss1()]];
  return [...L.map(q => machine(...q)), ...L.map(q => machine(q[0] + '_damaged', ...q.slice(1), .3)), ship()];
}
