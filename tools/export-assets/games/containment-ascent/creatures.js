// What was made down here: reanimated subjects (4 bodies), vermin (2), amorphous organisms (2 sizes, 2 colours; shaped in the vertex shader, so their clips are morph targets).
import { stage, plain, seedFor, buildOf, rigOf } from './_actors.js';
const HUM = 'hips,belly,chest,head,upper_arm_L,forearm_L,hand_L,upper_arm_R,forearm_R,hand_R,thigh_L,shin_L,foot_L,thigh_R,shin_R,foot_R'.split(','), HPAR = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14];
const BACK = Math.PI, away = (v) => ({ v: p => v * (1 - p), dir: BACK });
const SUBJ = ['patient', 'inmate', 'ripped', 'hooded'], sSeed = seedFor((a, b) => a > .14 && a < .2 && b < .5), sc = .97 + buildOf(sSeed) * .1;
const subject = v => ({ name: `creatures/subject_${v + 1}`, density: 420, setup({ scene }) {
  const S = stage(scene, { pre: ['idle'], ent: () => ({ kind: 'subject', variant: v, seed: sSeed, r: .42, hp: 9, maxHp: 9, gen: 0, aware: true }) }), run = v === 2 ? 2.3 : 1.95, back = ['chase', .3];
  return { rest: S.rest, origin: S.origin, wrap: plain, nameOf: () => 'subject', rig: rigOf('subject', [...HUM, 'jaw', 'gown_front', 'gown_back'], [...HPAR, 3, 0, 0]),
    clips: [S.loop('idle', 'idle', 6, {}, { blend: 1.5 }), S.loop('shamble', 'idle', 1.12 * sc / .7, { v: .7 }, { blend: .3 }), S.loop('chase', 'chase', 1.12 * sc / run, { v: run }, { blend: .12 }),
      S.seq('attack', [['windup', .66], ['swing', .18, { v: 2.4 }], ['recover', .7], back]), S.seq('block', [['block', .85], back], { pre: ['chase'] }), S.seq('stagger', [['stagger', .34, { flash: 1, ...away(3) }], back]), S.seq('stagger_heavy', [['stagger', .6, { flash: 1, ...away(6) }], back]), S.seq('recoil', [['recoil', 1.25, { v: 1.3, dir: BACK }], ['idle', .3]])] };
} });
const VN = 'hips,spine_mid,chest,head,jaw,tail_1,tail_2,tail_3,tail_4,front_upper_L,front_lower_L,front_upper_R,front_lower_R,hind_upper_L,hind_lower_L,hind_upper_R,hind_lower_R'.split(','), VP = [1, -1, 1, 2, 3, 0, 5, 6, 7, 2, 9, 2, 11, 0, 13, 0, 15], vSeed = seedFor((a, b) => a > .3 && a < .45 && b < .2), vs = .95 + buildOf(vSeed) * .13;
const vermin = v => ({ name: `creatures/vermin_${v + 1}`, density: 480, setup({ scene }) {
  const S = stage(scene, { pre: ['idle'], split: [0, 1, 2], ent: () => ({ kind: 'vermin', variant: v, seed: vSeed, r: .3, hp: 3, maxHp: 3, aware: true }) }), g = (n, st, s, b) => S.loop(n, st, .9 * vs / s, { v: s }, { blend: b }), back = ['prowl', .25];
  return { rest: S.rest, origin: S.origin, wrap: plain, nameOf: () => 'vermin', rig: rigOf('vermin', VN, VP, [0, 1, 2]),
    clips: [S.loop('idle', 'idle', 4, {}, { blend: 1 }), g('scurry', 'idle', 1.6, .15), g('prowl', 'prowl', 3.5, .06), g('run', 'prowl', 5, .05), g('flee', 'retreat', 4.8, .05), S.seq('lunge', [['dart', .56, { v: p => p < .34 ? 0 : 8.4 }], ['bite', .22], back], { pre: ['prowl'], extras: { distance: 3.1 } }), S.seq('bite', [['bite', .22], back], { pre: ['prowl'] }), S.seq('stagger', [['stagger', .34, { flash: 1, ...away(3) }], back]), S.seq('recoil', [['recoil', 1.25, { v: p => 3.6 * (1 - p), dir: BACK }], back])] };
} });
/** the eye spots inside the jelly are seen along the camera axis in the game; on a model each point looks straight inwards instead, so they sit right from every side */
const around = () => ({ fragment: f => f.replace('vec3 em = vec3(0.); float R = uSc.x;', 'vec3 em = vec3(0.); float R = uSc.x; vec3 mid = vec3(0.,uSc.y*.7,0.), out_ = normalize(vLoc-mid);').replace('float al = dot(q,uV); vec3 pe = q-al*uV; float r = uNuc[i].w, d = length(pe)', 'float al = dot(q,out_); vec3 pe = q-al*out_; float r = uNuc[i].w, d = length(pe)*clamp(length(vLoc-mid)/length(uNuc[i].xyz-mid),1.,1.8)') });
const amorph = (name, gen, lvl) => ({ name: `creatures/${name}`, density: 300, setup({ scene }) {
  const S = stage(scene, { lvl, pre: ['idle'], ent: () => ({ kind: 'amorph', gen, variant: 0, seed: 4, r: gen ? .42 : .62, hp: 5, maxHp: 5, aware: true, state: 'idle' }) }), v = gen ? 2.9 : 2.3;
  return { rest: S.rest, origin: S.origin, wrap: around, deform: true, morphTolerance: .006, nameOf: () => 'amorph', clips: [S.loop('idle', 'idle', 2 * Math.PI / 2.6 * 2, {}, { blend: 1.2 }), S.seq('hop', [['hop', .5, { v, hop: 1 }], ['idle', .45]], { extras: { distance: +(v * .5).toFixed(2) } }), S.seq('leap', [['squash', .55], ['leap', .5, { v: 5, hop: 1.7 }], ['idle', .6]], { extras: { distance: 2.5 } }), S.seq('stagger', [['stagger', .34, { flash: 1, ...away(4) }], ['idle', .4]]), S.seq('recoil', [['recoil', 1.25, { v: 1.3, dir: BACK }], ['idle', .4]])] };
} });
export const creatures = () => [...SUBJ.map((_, v) => subject(v)), vermin(0), vermin(1), amorph('amorph_teal', 0, 0), amorph('amorph_teal_small', 1, 0), amorph('amorph_magenta', 0, 4), amorph('amorph_magenta_small', 1, 4)];
