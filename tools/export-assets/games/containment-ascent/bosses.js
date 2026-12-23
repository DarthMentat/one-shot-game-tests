// The three bosses: warden, matriarch, security chimera. Attacks are complete (wind-up, blow, daze); the charge comes in parts because its length depends on the room.
import { stage, plain, rigOf } from './_actors.js';
const HUM = 'hips,belly,chest,head,upper_arm_L,forearm_L,hand_L,upper_arm_R,forearm_R,hand_R,thigh_L,shin_L,foot_L,thigh_R,shin_R,foot_R'.split(','), HPAR = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
const LEGS = ['front', 'mid', 'hind'].flatMap(r => ['L', 'R'].flatMap(s => [`leg_${r}_upper_${s}`, `leg_${r}_lower_${s}`]));
const KIND = [
  ['warden', 2.1, 3.0, [...HUM, 'jaw', 'chain_forearm_L', 'chain_chest', 'chain_forearm_R', 'twin_head'], [...HPAR, 3, 5, 2, 8, 2], [2]],
  ['matriarch', 1.7, 2.4, ['thorax', 'abdomen', 'abdomen_tip', 'head', 'mandible_L', 'mandible_R', 'neck_sac', ...LEGS], [-1, 0, 1, 0, 3, 3, 0, ...[0, 1, 2, 3, 4, 5].flatMap(k => [0, 7 + 2 * k])], [1]],
  ['chimera', 2.2, 3.4, [...HUM, 'jaw', 'cable_chest', 'cable_shoulder'], [...HPAR, 3, 2, 2], [2]],
];
const boss = (v) => ({ name: `bosses/${KIND[v][0]}`, density: 330, setup({ scene }) {
  const [name, L, C, names, parents, split] = KIND[v], S = stage(scene, { pre: ['idle'], split, ent: () => ({ kind: 'boss', variant: v, seed: 3, r: 1.1, hp: 60, maxHp: 60, aware: true }) }), back = ['chase', .4];
  return { rest: S.rest, origin: S.origin, wrap: plain, nameOf: () => name, rig: rigOf(name, names, parents, split),
    clips: [S.loop('idle', 'idle', 7, {}, { blend: 2 }), S.loop('walk', 'chase', L / 2.05, { v: 2.05 }, { blend: .25 }), S.loop('charge', 'charge', C / 10.5, { v: 10.5 }, { blend: .05 }),
      S.seq('slam', [['slamWind', .92], ['slam', .3], ['stunned', .75], back]), S.seq('charge_windup', [['chargeWind', .85]]), S.seq('charge_impact', [['stunned', 1.35], back], { pre: ['charge', .9, { v: 10.5 }] }), S.seq('spit', [['spitWind', .6], ['spit', .35], back]), S.seq('summon', [['summonWind', .7], ['summon', .5], back]), S.seq('stagger', [['stagger', .35, { flash: 1 }], back]), S.seq('death', [['dying', 1.6]])] };
} });
export const bosses = () => [0, 1, 2].map(boss);
