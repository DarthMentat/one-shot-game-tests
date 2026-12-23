// The ten levels as maps: the generator's own level data, the shell of the level (floors, walls, steps, dirt and growth) as geometry, everything else as placed models.
// Seed n is the building the game shows with ?seed=n when the level is entered first; the creatures are those of that moment.
import { Sim } from '@game/sim'; import { createEnv } from '@game/env'; import { LEVELS, RNG } from '@game/shared'; import { still } from '../_util.js'; import { put } from '../../core/map.js';
import { slug, EVEN, labelled } from './architecture.js'; import { USE, TITLE, MORE, look, levelOf, seedOf } from './props.js'; import { seedFor, buildOf } from './_actors.js';
const { sin, cos, PI, hypot, min, max } = Math, T = .4, simOf = new WeakMap();
const make = i => seed => { const s = new Sim(seed); s.loadLevel(i); simOf.set(s.level, s); return s.level; };
// ---- decor: what stands as a model and what stays with the shell
const pictureOf = seed => { const r = new RNG(seed); return { tilt: r.range(-.05, .05), pic: r.pick(['sign0', 'sign1', 'sign2', 'corp', 'corp']) }; }, SIGNS = [1, 2, 11, 5].map(pictureOf);
const WALL = { sign: 1.75, vent: .7, window: 1.55, pipes: 0, hazardstripe: 0, vines: 0 }, NAME = { hazardstripe: 'hazard_rail' }, loose = d => new RNG(d.seed).chance(.6), fork = seed => new RNG(seed).chance(.5);
/** cables and rubble keep off walls and traps piece by piece in the game; where they come that close they stay with the shell, elsewhere they are models */
const clear = (L, d, r) => { const q = L.rooms[d.room]; return d.x - r > q.x0 && d.x + r < q.x1 && d.z - r > q.z0 && d.z + r < q.z1 && !L.hazards.some(h => { const [x0, z0, x1, z1] = h.kind === 'plate' ? [h.x0, h.z0, h.x1, h.z1] : [min(h.ax, h.bx) - .7, min(h.az, h.bz) - .7, max(h.ax, h.bx) + .7, max(h.az, h.bz) + .7]; return hypot(max(x0 - d.x, 0, d.x - x1), max(z0 - d.z, 0, d.z - z1)) < r; }); };
const placed = (L, d) => {
  if (typeof d.room !== 'number') return null; const at = (m, y, turn, o = {}) => [m, d.x, y, d.z, turn, o], s = d.s || 1;
  if (d.wall) {
    const y = d.y - WALL[d.kind]; if (d.kind === 'sign') { const q = pictureOf(d.seed), v = SIGNS.findIndex(p => p.pic === q.pic), a = q.tilt - SIGNS[v].tilt, k = 1.73 * sin(a); return ['sign_' + (v + 1), d.x + cos(d.rot) * k, y, d.z - sin(d.rot) * k, d.rot, { rotation: [0, d.rot, a] }]; }
    if (d.kind === 'window') return at(fork(d.seed) === fork(7) ? 'window_1' : 'window_2', y, d.rot); return d.kind in WALL ? at(NAME[d.kind] || d.kind, y, d.rot) : null;
  }
  if (d.kind === 'suit') return at('hazmat_suit', d.y, d.rot - .4);
  if (d.kind === 'cables') { const l = loose(d); return clear(L, d, (l ? 1.6 : 1) * s) ? at(l === loose({ seed: 6 }) ? 'cables_loose' : 'cables_coiled', d.y, d.rot - .4, { scale: [s, s, s] }) : null; }
  if (d.kind === 'debris' && clear(L, d, s * 1.1)) { const v = d.seed % 2, k = s / [.8, 1.1][v]; return at('debris_' + (v + 1), d.y, d.rot - .4, { scale: [k, k, k] }); }
  return null;
};
// ---- the shell: the game's own builder, told to leave out what is placed
const shell = L => createEnv().build({ ...L, doors: [], hazards: L.hazards.map(h => h.kind === 'plate' ? { ...h, room: -1 } : h), decor: L.decor.flatMap(d => !placed(L, d) ? [d] : d.wall && d.kind !== 'vines' && d.kind !== 'hazardstripe' ? [{ ...d, kind: 'placed' }] : []) });
/** what is written over each room door, asked from the game's builder: door id -> label */
const doorLabels = L => { const m = new Map(); let id; labelled(v => { m.set(id, v.toLowerCase()); }, () => createEnv().build({ ...L, doors: L.doors.map(d => ({ ...d, get h() { id = d.id; return d.h; } })) })).dispose(); return m; };
const kindOf = o => !o.parent.name ? 'blade' : o.parent.children[0] === o ? 'floors' : o.material.transparent || o.material.isMeshBasicMaterial ? 'dressing' : 'building';
const part = (name, density) => ({ name, def: (file, get) => still(file, () => shell(get()), { density, warm: .1, more: { skip: o => kindOf(o) !== name, nameOf: o => o.parent.name, wrap: () => EVEN } }) });
// ---- placed models
const MACHINE = new Set(['machine', 'generator', 'vat', 'tank', 'console', 'station']), LAMP = new Set(['worklight', 'firedrum']), BOSS = ['warden', 'matriarch', 'chimera'];
/** the prop's look: the same build as in the game where there are two, then the one made for this level */
const prop = (L, p) => {
  const t = L.def.theme, key = p.kind + (p.variant ?? '') in USE ? p.kind + p.variant : p.kind, q = look(p.kind, p.seed, L.def), n = MORE[key] || 2; let best = 0, top = -1;
  for (let v = 0; v < n; v++) { const own = look(p.kind, seedOf(key, t, v), LEVELS[levelOf(t, v)]), k = (own.f === q.f ? 4 : 0) + (v % 2 === L.index % 2 ? 2 : 0) + (v >> 1 === p.seed % 2 ? 1 : 0); if (k > top) { top = k; best = v; } }
  const own = look(p.kind, seedOf(key, t, best), LEVELS[levelOf(t, best)]), faces = p.kind === 'vat' || p.kind === 'tank' || p.kind === 'drums'; // these always show the same side to the camera
  return [`props/${t}/${TITLE[key] || key}_${best + 1}`, (p.kind === 'worklight' ? p.aim ?? 0 : faces ? 0 : p.rot) + q.t - own.t];
};
const builds = e => { const r = new RNG((e.seed || 1) * 7919 + e.id * 31 + 5); r.next(); return [r.next(), r.next()]; }, SUB = .97 + buildOf(seedFor((a, b) => a > .14 && a < .2 && b < .5)) * .1, VER = .95 + buildOf(seedFor((a, b) => a > .3 && a < .45 && b < .2)) * .13;
function placements(L) {
  const o = [], own = slug(L.def), ref = (k, i) => `#/level/${k}/${i}`, S = (m, x, y, z, turn, e) => o.push(put(m, x, y, z, turn, e)), sim = simOf.get(L), label = doorLabels(L);
  L.props.forEach((p, i) => { const [m, turn] = prop(L, p); S(m, p.x, p.y, p.z, turn, { id: p.id, kind: p.kind, layer: LAMP.has(p.kind) ? 'lamps' : MACHINE.has(p.kind) ? 'machines' : 'props', from: ref('props', i) }); });
  L.lamps.forEach((l, i) => { if (l.kind !== 'wall') return; const a = Math.atan2(l.nx, l.nz); S(`props/${L.def.theme}/wall_lamp_${L.index % 2 + 1}`, l.x - sin(a) * .55, l.y - 2.35, l.z - cos(a) * .55, a, { id: l.id, kind: 'wall_lamp', layer: 'lamps', from: ref('lamps', i) }); });
  L.doors.forEach((d, i) => S(`architecture/${own}/${d.kind === 'stair' ? 'exit_door_locked' : (d.broken ? 'door_broken_' : 'door_') + label.get(d.id)}`, d.x, d.y, d.z, d.axis === 'x' ? 0 : PI / 2, { id: d.id, kind: 'door', layer: 'doors', from: ref('doors', i) }));
  L.hazards.forEach((h, i) => { const e = { id: h.id, kind: h.kind, layer: 'hazards', from: ref('hazards', i) }; if (h.kind === 'plate') S(`hazards/${own}/electrified_plate_dead`, (h.x0 + h.x1) / 2, h.y, (h.z0 + h.z1) / 2, 0, { ...e, scale: [(h.x1 - h.x0) / 2.4, 1, (h.z1 - h.z0) / 2.2] }); else S(`hazards/${own}/saw_blade`, h.x, h.y, h.z, Math.abs(h.bx - h.ax) > Math.abs(h.bz - h.az) ? 0 : -PI / 2, { ...e, clip: 'spin' }); });
  L.decor.forEach((d, i) => { const q = placed(L, d); if (q) S(`decor/${own}/${q[0]}`, q[1], q[2], q[3], q[4], { id: d.id, kind: d.kind, layer: 'decor', from: ref('decor', i), ...q[5] }); });
  if (L.key) S('items/access_card', L.key.x, L.key.y, L.key.z, 0, { kind: 'access_card', layer: 'items', from: '#/level/key', clip: 'idle' });
  const p = sim.player, mag = L.def.theme === 'genetics' || L.def.theme === 'admin', A = (m, e, q) => S(m, e.x, e.y, e.z, e.face, { layer: 'actors', clip: 'idle', ...q }); A('characters/survivor/armour_0_blade_0', p, { kind: 'survivor', from: '#/level/entry' });
  sim.enemies.forEach((e, i) => { const [s1, s2] = builds(e), k = e.kind === 'subject' ? (.97 + s1 * .1) / SUB : e.kind === 'vermin' ? (.95 + s1 * .13) / VER : 1, m = e.kind === 'subject' ? `creatures/subject_${e.variant % 4 + 1}` : e.kind === 'vermin' ? `creatures/vermin_${e.variant % 2 + 1}` : e.kind === 'amorph' ? `creatures/amorph_${mag ? 'magenta' : 'teal'}` : `bosses/${BOSS[e.variant % 3]}`; A(m, e, { id: e.id, kind: e.kind, from: ref('spawns', i), scale: [e.kind === 'subject' && s2 > .5 ? -k : k, k, k] }); });
  return o;
}
const hex = c => '#' + c.toString(16).padStart(6, '0');
/** corridors and the stairwell are ramps to the feet; under their doorways the floor is level */
const floors = L => [...L.rooms.map(r => ({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, y: r.y, kind: 'room' })), ...[...L.corridors, L.stairwell].flatMap(c => { const st = c === L.stairwell, k = c.axis, a = c[k + '0'] + (st ? 0 : T), b = c[k + '1'] - T, kind = st ? 'stairwell' : 'corridor', cut = (u, v, o) => ({ x0: c.x0, z0: c.z0, x1: c.x1, z1: c.z1, [k + '0']: u, [k + '1']: v, ...o, kind }); return [cut(a, b, { y: c.ya, yb: c.yb, axis: k }), cut(b, c[k + '1'], { y: c.yb }), ...st ? [] : [cut(c[k + '0'], a, { y: c.ya })]]; })];
const colliders = L => [
  ...L.walls.map((w, i) => ({ min: [w.x0, w.y, w.z0], max: [w.x1, w.y + w.h, w.z1], blocksSight: w.kind === 'back', from: `#/level/walls/${i}` })),
  ...L.props.map((p, i) => { const r = p.w / 2, round = p.shape === 'circle', b = round ? { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r } : p.bb; return { min: [b.x0, p.y, b.z0], max: [b.x1, p.y + p.h, b.z1], ...round ? { shape: 'cylinder' } : {}, blocksSight: p.h > 1.3, from: `#/level/props/${i}` }; }),
  ...L.doors.flatMap((d, i) => { if (d.open >= .75) return []; const u = d.axis === 'x' ? d.w / 2 : .2, v = d.axis === 'x' ? .2 : d.w / 2; return [{ min: [d.x - u, d.y, d.z - v], max: [d.x + u, d.y + d.h, d.z + v], blocksSight: true, moves: true, from: `#/level/doors/${i}` }]; }),
];
export const maps = () => LEVELS.map((D, i) => ({
  name: `${i + 1}_${slug(D)}`, level: i, make: make(i), omit: ['_ly'], placements, colliders, floors, statics: [part('floors', 40), part('building', 36), part('dressing', 40)],
  lights: L => L.lamps.map((l, k) => ({ id: l.id, kind: l.kind, position: [l.x, l.y, l.z], color: hex(l.color), intensity: l.intensity ?? 1, range: l.range ?? 0, from: `#/level/lamps/${k}` })),
  points: L => { const S = L.stairwell, z = S.axis === 'z', b = L.spawns.find(s => s.kind === 'boss'), d = L.doors.find(q => q.kind === 'stair'); return { start: [L.entry.x, L.floorY(L.entry.x, L.entry.z), L.entry.z], key: L.key ? [L.key.x, L.key.y, L.key.z] : null, exitDoor: [d.x, d.y, d.z], exit: z ? [(S.x0 + S.x1) / 2, S.ya, S.z0] : [S.x0, S.ya, (S.z0 + S.z1) / 2], boss: b ? [b.x, L.floorY(b.x, b.z), b.z] : null }; },
  extra: L => ({ creatures: simOf.get(L).enemies.map(e => ({ id: e.id, kind: e.kind, variant: e.variant, health: e.hp, radius: e.r, room: e.room })) }),
}));
