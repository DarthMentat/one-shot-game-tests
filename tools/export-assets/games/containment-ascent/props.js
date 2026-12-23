// Furniture, laboratory gear and lamps. Every kind in the colours of each kind of level that has it: _1 as on its lower level, _2 on its upper one (more
// rust, moss or growth), each from another seed. A fixture gets its lamp entry as the level generator writes it, or it stays dark.
import { createProps } from '@game/props'; import { PROPS, LEVELS, RNG } from '@game/shared'; import { still } from '../_util.js';
export const THEMES = ['vault', 'flooded', 'genetics', 'reactor', 'admin'], ALL = THEMES.join(' ');
/** kind and variant: the themes in which the generator places it */
export const USE = {
  crate: 'vault flooded genetics reactor', crateStack: 'vault', drum: 'vault flooded genetics', drums: 'vault flooded reactor', column: ALL, cell0: 'vault flooded genetics', cell1: 'vault flooded', tank0: 'vault flooded genetics', tank1: 'vault flooded genetics', console: ALL,
  bench: 'genetics', machine0: ALL, machine1: ALL, generator: 'vault flooded reactor', vat: 'reactor', desk: 'admin', barrier: 'vault reactor admin', cabinet: ALL, planter: 'admin', sofa: 'admin', worklight: ALL, firedrum: ALL, locker: ALL, station: ALL, wall_lamp: ALL,
};
export const TITLE = { crateStack: 'crate_stack', cell0: 'cell_dark', cell1: 'cell_lit', tank0: 'tank_empty', tank1: 'tank_specimen', machine0: 'machine_cold', machine1: 'machine_burning', firedrum: 'fire_drum', station: 'upgrade_station' }, MORE = { bench: 4, desk: 4, cabinet: 4, crate: 4, barrier: 4, drum: 3 };
const FIRE = 0xff7a2a, LAMP = { cell1: ['cell', 1.7, .3, 9], tank1: ['tank', 1.6, .75, 8, .75], console: ['monitor', 1.35, .75, 5], station: ['station', 1.7, .9, 6], machine1: ['fire', 2.2, .5, 15], firedrum: ['fire', 1.5, 0, 13], worklight: ['work', 1.85, .4, 14] };
const clamp = x => Math.max(0, Math.min(1, x));
/** what the random numbers of a prop decide first: f = which of two builds it is (small case on top, drawers left or right, concrete block or barricade, files or shelves), t = a turn of its own */
export const look = (kind, seed, def) => {
  const r = new RNG(seed || 1), n = def.nature, c = def.contam; r.next(); if (r.chance(Math.max(n * .8, c * .4))) r.next(); r.next(); r.next(); // rust, moss, offset of the surface
  if (kind === 'crate') { const t = r.range(-.07, .07); for (let i = 0; i < 3; i++) r.next(); return { t, f: r.chance(.55) }; } if (kind === 'drums') { for (let i = 0; i < 3; i++) r.next(); return { t: r.range(-.2, .2), f: true }; }
  return { t: 0, f: kind === 'cabinet' ? seed % 2 === 0 : kind === 'barrier' ? r.chance(.6) : kind === 'bench' || kind === 'desk' ? r.chance(.5) : true };
};
export const levelOf = (theme, v) => THEMES.indexOf(theme) * 2 + v % 2;
/** seed of look v; looks 3 and 4 are the other build of 1 and 2 */
export const seedOf = (key, theme, v) => { const kind = key.replace(/\d$/, ''), i = levelOf(theme, v), def = LEVELS[i], first = 7919 * (v + 1) + i * 131 + key.length; let s = first; if (MORE[key] === 4 && v > 1) { const f = look(kind, seedOf(key, theme, v - 2), def).f; while (look(kind, s, def).f === f) s++; } return s; };
const make = (key, theme, v, used) => {
  const variant = +(key.match(/\d$/)?.[0] ?? 0), kind = key.replace(/\d$/, ''), index = levelOf(theme, v), def = LEVELS[index], P = PROPS[kind], wall = kind === 'wall_lamp'; let p;
  const build = () => {
    const L = { def, index, props: [], lamps: [], walls: [] }; p = { id: 1, kind, variant, seed: seedOf(key, theme, v), x: 0, y: 0, z: 0, rot: 0, aim: 0, room: 0, open: used ? 1 : 0, used: !!used, active: 0, w: P?.w, d: P?.d, h: P?.h, shape: P?.shape };
    const lamp = (kind, y, z, intensity, x = 0) => L.lamps.push({ id: 9, kind, x, y, z, nx: 0, nz: 1, color: kind === 'fire' ? FIRE : kind === 'work' || kind === 'wall' ? def.lamp : def.cold, intensity, range: 9, flicker: 0, seed: 3, level: 1, room: 0, prop: wall ? null : 1 });
    if (wall) lamp('wall', 2.35, .55, 15); else { L.props.push(p); if (LAMP[key]) lamp(...LAMP[key]); } return createProps().build(L);
  };
  const clips = [], open = f => t => { p.open = f(t); }; if (kind === 'locker' && !used) clips.push({ name: 'open', dur: .6, warm: .5, set: open(t => clamp(t * 4)) }, { name: 'close', dur: .6, warm: .5, set: open(t => 1 - clamp(t * 4)) });
  return still(`props/${theme}/${TITLE[key] || key}${used ? '_looted' : ''}_${v + 1}`, build, { density: 200, warm: .5, clips, set: () => { p.open = used ? 1 : 0; p.active = 1; }, more: b => { const names = new Map(); b.group.traverse(o => { if (o.isMesh && o.matrixAutoUpdate) names.set(o, 'door_' + (names.size + 1)); }); return { nameOf: o => names.get(o) || kind, skip: o => o.material?.blending === 5 }; } });
};
export const props = () => Object.entries(USE).flatMap(([key, th]) => th.split(' ').flatMap(t => [...Array.from({ length: MORE[key] || 2 }, (_, v) => make(key, t, v)), ...(key === 'locker' ? [make(key, t, 0, true)] : [])]));
