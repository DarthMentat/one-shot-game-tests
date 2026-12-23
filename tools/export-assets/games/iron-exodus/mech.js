// The player's mech: five stages of refit and battle-worn versions, with every way of moving, weapon and collapse as a clip.
import { createMech } from '@game/mech'; import { THREE, at } from '../_util.js';
const { sin, cos, exp, max, min, floor, PI, hypot } = Math, clamp = (v, a, b) => min(b, max(a, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt)), wrapA = a => a - 2 * PI * Math.round(a / (2 * PI));
const NAMES = 'pelvis torso gun gun_barrel upper_arm_R forearm_R blade thigh_L shin_L foot_L toe_L thigh_R shin_R foot_R toe_R pauldron_L pauldron_R antenna exhaust_flap repair_arm_upper repair_arm_lower cheek_panel shin_panel skirt thruster_flame'.split(' '), PAR = [-1, 0, 1, 2, 1, 4, 5, 0, 7, 8, 9, 0, 11, 12, 13, 1, 1, 1, 1, 1, 19, 1, 8, 0, 1];
for (const [n, a, b] of [['hip_L', 0, 7], ['knee_L', 7, 8], ['ankle_L', 8, 9], ['hip_R', 0, 11], ['knee_R', 11, 12], ['ankle_R', 12, 13], ['elbow_R', 4, 5]]) { NAMES.push(`piston_${n}_sleeve`, `piston_${n}_rod`); PAR.push(a, b); }
const ATK = [null, { dur: .4, step: 2.8 }, { dur: .4, step: 2.6 }, { dur: .6, step: 3.6 }];
const hold = (name, more) => ({ name, dur: { min: 3, max: 8 }, loop: true, blend: .6, ...more }), go = (name, v, dir, more = {}) => ({ name, v, dir, face: dir, dur: 1.9 / v * (more.n || 1), loop: true, extras: { speed: v, ...(more.aimOff == null ? {} : { travel: dir }) }, ...more });
/** acts: [state, start, length, more]; moves are counted from the first frame of the clip */
const act = (name, acts, dur, more) => ({ name, acts, dur, warm: 1.5, ...more });
const hit = (n, a, big) => act(`hit_${big ? 'heavy' : 'light'}_from_${n}`, [['hurt', 0, big ? .34 : .18]], big ? .8 : .5, { knock: [-sin(a) * 4.5, -cos(a) * 4.5] });
const near = { near: 2 }, V = 3.65;
const CLIPS = [
  hold('idle', { dur: { min: 5, max: 10 } }), hold('ready', { near: 2.5 }), hold('idle_low_power', { hp: .2 }), hold('look_around', { dur: 6, aim: t => .9 * sin(t / 6 * 2 * PI), near: 6 }),
  go('walk', 1.8, 0), go('run', V, 0), go('run_wounded', V, 0, { hp: .2 }), go('walk_ready', 1.8, 0, near), ...[['forward', 0], ['left', PI / 2], ['right', -PI / 2], ['back', PI]].map(([n, a]) => go('run_aim_' + n, V, 0, { aimOff: a, shoot: 0, near: 6 })),
  act('turn_left', [], 1, { face: t => t < 0 ? 0 : min(PI / 2, 8.5 * t) }), act('turn_right', [], 1, { face: t => t < 0 ? 0 : max(-PI / 2, -8.5 * t) }), act('start_run', [], .8, { run: [0, 9], extras: { distance: 2.5 } }), act('stop_run', [], .9, { run: [-9, 0], extras: { distance: .43 } }),
  act('shoot', [], .7, { burst: 0, near: 6 }), { name: 'shoot_loop', dur: 1.2, loop: true, blend: .2, every: .6, near: 6 }, go('run_shoot', V, 0, { every: 1.9 / V, aimOff: 0, near: 6 }), go('run_shoot_left', V, 0, { every: 1.9 / V, aimOff: PI / 2, near: 6 }), go('run_shoot_right', V, 0, { every: 1.9 / V, aimOff: -PI / 2, near: 6 }),
  ...[1, 2, 3].map(i => act('attack_' + i, [['attack', 0, ATK[i].dur, i]], ATK[i].dur + .45, { near: 1.8, extras: { distance: +(ATK[i].step * ATK[i].dur * .42).toFixed(2) } })), act('attack_combo', [['attack', 0, .27, 1], ['attack', .27, .27, 2], ['attack', .54, .6, 3]], 1.6, { near: 1.8, extras: { distance: 1.7 } }),
  ...[['forward', 0], ['back', PI], ['left', PI / 2], ['right', -PI / 2]].map(([n, a]) => act('dash_' + n, [['dash', 0, .4]], .8, { dash: a, extras: { distance: 2.94 } })), act('dash_attack', [['dash', 0, .3], ['attack', .3, .6, 3]], 1.35, { dash: 0, near: 1.8, extras: { distance: 3.3 } }),
  act('pulse', [['pulse', 0, .5]], 1.3, near), act('repair', [['repair', 0, .8]], 1.3, { hp: .45, heal: .45 }), act('use', [['use', 0, .6]], 1), hit('front', 0, 1), hit('back', PI, 1), hit('left', PI / 2, 1), hit('right', -PI / 2, 1), hit('front', 0, 0), act('collapse', [['dead', 0, 1.5]], 3.2, { die: true }),
];
const FULL = new Set(CLIPS.map(c => c.name)), WORN = new Set(['idle', 'ready', 'run', 'walk', 'hit_heavy_from_front', 'collapse']);
/** the lamp channels of the mech's shader; thruster and status lamp are painted switched on (they are hidden or blink at rest) */
const lamps = mat => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; mat.onBeforeCompile(sh); return Object.values(sh.uniforms).find(u => u.value instanceof Float32Array && u.value.length === 8).value; };
function make(name, lv, hp) {
  return { name, density: 600, setup({ scene }) {
    const M = createMech(scene), glow = lamps(M.mesh.material); let p, sim, c, gun; const upg = () => ({ armor: lv, weapon: lv, light: lv });
    const start = k => { c = k; gun = {}; const h = min(hp, k.hp || 1); p = { x: 0, y: 0, z: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: 0, aim: 0, r: .5, hp: 10 * h, maxHp: 10, kits: 1, hasKey: false, upg: upg(), state: 'move', t: 0, dur: 1, p: 0, combo: 0, spd: 0, gait: 0, flash: 0, pulse: 0, recoil: 0, burst: 0, hidden: false, act: null }; sim = { player: p, target: null, level: 1, run: 1, phase: 'play', ship: null, hitstop: 0 }; };
    const step = (t, dt, abs) => {
      let st = 'move', a = null; for (const q of c.acts || []) if (t >= q[1] - 1e-6 && (t < q[1] + q[2] - 1e-6 || q[0] === 'dead')) { st = q[0]; a = q; }
      const id = a ? a[0] + a[1] : 'move'; if (gun.id !== id) { gun.id = id; p.state = st; p.t = 0; p.dur = a ? (st === 'attack' ? ATK[a[3]].dur : st === 'dash' ? .4 : a[2]) : 1; p.combo = a?.[3] || 0; if (st === 'hurt') { p.kx = c.knock[0]; p.kz = c.knock[1]; p.flash = 1; } if (st === 'dead') { sim.phase = 'dead'; p.hp = 0; p.flash = 1; } } else p.t += dt; p.p = clamp(p.t / p.dur, 0, 1);
      p.flash = max(0, p.flash - 7 * dt); p.recoil = max(0, p.recoil - 7 * dt); p.pulse = max(0, p.pulse - 1.8 * dt);
      let tx = 0, tz = 0, acc = 8.5; const d = c.dir || 0; if (c.v) { tx = sin(d) * c.v; tz = cos(d) * c.v; } if (c.run && t >= c.run[0] && t < c.run[1]) tz = V;
      if (st === 'attack') { acc = 22; tz = p.p < .42 ? ATK[p.combo].step : 0; } else if (st === 'dash') { const v = 10.5 * (1 - .6 * p.p); p.vx = tx = sin(c.dash) * v; p.vz = tz = cos(c.dash) * v; acc = 1e3; } else if (st === 'dead') acc = 6; if (st === 'pulse' && p.p > .3 && !gun.pulse) { gun.pulse = true; p.pulse = 1; } if (st === 'repair' && p.p > .55 && c.heal) p.hp = 10 * min(hp, c.hp + c.heal);
      // three shots, .09 s apart
      const shots = c.burst != null ? t - c.burst : c.every ? ((t % c.every) + c.every) % c.every : -1, n = shots < 0 ? -1 : floor((shots + 1e-6) / .09); if (n >= 0 && n < 3 && n !== gun.n) { p.recoil = 1; p.kx -= sin(p.aim) * .55; p.kz -= cos(p.aim) * .55; } gun.n = n; p.burst = n >= 0 && n < 3 ? 2 - n : 0;
      p.vx = damp(p.vx, tx, acc, dt); p.vz = damp(p.vz, tz, acc, dt); if (c.v && t < -1) { p.vx = tx; p.vz = tz; } const mx = (p.vx + p.kx) * dt, mz = (p.vz + p.kz) * dt; p.kx = damp(p.kx, 0, 9, dt); p.kz = damp(p.kz, 0, 9, dt);
      // recoil must not lengthen the stride of a loop
      const L = c.loop && c.v; p.x += L ? p.vx * dt : mx; p.z += L ? p.vz * dt : mz; const m = L ? c.v * dt : hypot(mx, mz); p.spd = damp(p.spd, m / dt, 25, dt); if (st !== 'dash') p.gait += m;
      const f = typeof c.face === 'function' ? c.face(t) : c.dash != null && st === 'dash' && c.dash === 0 ? 0 : p.face; p.face = f; const want = c.aim ? c.aim(t) : c.aimOff != null ? c.aimOff : p.face; p.aim = c.aim ? want : p.aim + clamp(wrapA(want - p.aim), -7.5 * dt, 7.5 * dt);
      sim.target = c.near ? { x: p.x + sin(want) * c.near, y: 0, z: p.z + cos(want) * c.near, r: .5, hp: 1, kind: 'walker', state: 'chase' } : null; M.update(dt, abs + 5, sim);
    };
    const all = hp < 1 ? WORN : FULL, idle = { warm: 1 }; return { rest() { start(idle); for (let i = 0; i < 120; i++) step(-9, 1 / 60, i / 60); const f = M.bones[24], q = new THREE.Vector3(), r = new THREE.Quaternion(), z = new THREE.Vector3(); f.decompose(q, r, z); f.compose(q, r, z.setScalar(.16)); glow[3] = 1.3; glow[5] = 1.2; }, clips: CLIPS.filter(k => all.has(k.name)).map(k => ({ ...k, start: () => start(k), step })), origin: () => at(p.x, 0, p.z), nameOf: () => 'mech', rig: () => ({ name: 'mech', names: NAMES, parents: PAR, rebind: true, shear: .06 }), dispose: () => M.dispose?.() };
  } };
}
export const mech = () => [...[0, 1, 2, 3, 4].map(l => make('player/mech_stage_' + (l + 1), l, 1)), make('player/mech_stage_1_worn', 0, .4), make('player/mech_stage_1_wrecked', 0, .1), make('player/mech_stage_5_wrecked', 4, .1)];
