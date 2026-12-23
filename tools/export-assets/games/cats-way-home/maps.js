// The six districts as maps: the level the game itself makes, its ground, houses and made-to-measure barriers as geometry, everything else as placed models.
import { Sim } from '@game/sim'; import { createGround } from '@game/ground'; import { createCity } from '@game/city'; import { createProps, PROP_KINDS } from '@game/props'; import { roleModel, ROLES } from '@game/people_body'; import { LEVELS, CURIOS, RNG, TAU } from '@game/shared'; import { still } from '../_util.js'; import { put } from '../../core/map.js';
import { THEMES, TWIN, ONE } from './props.js'; import { seedFor } from './people.js'; import { COAT } from './cats.js'; import { BREED } from './animals.js';
const PI = Math.PI, SIZED = new Set(['fence', 'wall', 'railing', 'plank', 'ledge', 'cargo', 'crane']), KINDS = new Set(PROP_KINDS), sims = new WeakMap(); // the barriers are cut to the length of their gap, the crane reaches for the place it feeds
/** the game's simulation sets up the level: it also decides where everybody stands at the start. seed = the seed of this level; in a run that is run seed + 7907 * district */
const make = (d, seed) => { const s = new Sim(1); s.runSeed = (seed - d * 7907) >>> 0; s.loadLevel(d); for (const l of s.level.lamps) l.level = 1; sims.set(s.level, s); return s.level; };
/** the turn the game gives round things by their seed */
const SPIN = new Set(['barrel', 'rope', 'ashcan', 'washtub', 'brazier', 'tree']), spin = (k, seed) => SPIN.has(k) ? new RNG((seed || 1) ^ 0x5bd1).range(0, 6.28) : 0;
const hash = m => { const s = Math.sin(m * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, BED = { docks: 'straw', industrial: 'straw', tenement: 'basket', market: 'basket', townhouse: 'cushion', mansion: 'cushion' };
/** number and size of a person: both come from the seed */
const person = (role, seed) => { const m = roleModel(role, Math.floor(hash(seed % 9973) * 64)), [a, b] = m.st.size, size = s => a + (b - a) * hash(s % 7919 + 3), n = ROLES[role].n, v = Math.floor(hash(seed % 9973) * 64) % n; return [`characters/${role}_${v + 1}`, size(seed) / size(seedFor(v, n))]; };
const ACT = new Set(['smoke', 'sell', 'hang', 'sweep', 'rake', 'shovel', 'pack', 'call', 'point', 'cook', 'wait']), clipOf = p => p.load === 'pram' ? 'idle_with_pram' : p.load === 'hoop' ? 'play_hoop' : p.act === 'signal' ? 'signal_stop' : p.state !== 'walk' && ACT.has(p.act) ? p.act : 'idle';
/** height of the building at a point (0 = none), as gear.js asks for it */
const wallAt = (L, x, z) => { let h = 0; for (const l of L.lots) if (!l.low && x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) h = Math.max(h, 3.3 * l.hs[Math.min(l.nx - 1, Math.floor((x - l.x0) / (l.x1 - l.x0) * l.nx)) + l.nx * Math.min(l.nz - 1, Math.floor((z - l.z0) / (l.z1 - l.z0) * l.nz))]); return h; };
/** where the flower pot stands that falls at h: a window sill, a shelf on the wall, or a stand before a low wall */
function ledge(L, h) {
  const X = L.axis !== 'W', nx = X ? 0 : 1, nz = X ? 1 : 0, wx = h.x - nx * 1.1, wz = h.z - nz * 1.1; let best = null;
  for (let i = 0; i < 13; i++) { const a = (i & 1 ? 1 : -1) * Math.ceil(i / 2) * .5, x = wx + nz * a, z = wz + nx * a, b = Math.min(wallAt(L, x + nz * .7 - nx * .3, z + nx * .7 - nz * .3), wallAt(L, x - nz * .7 - nx * .3, z - nx * .7 - nz * .3)), s = b > 5 ? 3 : b > 3 ? 2 : 1, c = s * 10 - Math.abs(a); if (!best || c > best.c) best = { c, s, x, z }; }
  return best;
}
function placements(L) {
  const s = sims.get(L), t = L.def.theme, W = L.axis === 'W', rich = t === 'townhouse' || t === 'mansion', o = [], ref = (k, i) => `#/level/${k}/${i}`, S = (m, x, y, z, turn, layer, kind, k, i, e = {}) => o.push(put(m, x, y, z, turn, { ...(L[k]?.[i]?.id == null ? {} : { id: L[k][i].id }), kind, layer, from: i < 0 ? null : ref(k, i), ...e }));
  L.props.forEach((p, i) => {
    const k = p.kind, P = (m, layer, e, turn = 0) => S(m, p.x, p.y || 0, p.z, (p.rot || 0) + turn, layer, k, 'props', i, e);
    if (k === 'gate') return P('gates/' + (p.shut || p.estate ? 'estate' : t === 'market' || rich ? 'iron' : 'timber'), 'doors', { scale: p.shut || p.estate ? [p.w / 3.2, p.h / 2.9, 1] : [p.w / 3, p.h / 2.7, 1] }); if (k === 'bed') return P('items/bed_' + BED[t], 'decor'); if (k === 'curio') { const c = L.curios.find(c => c.prop === p || c.prop === p.id); return P('curios/' + (c?.kind || CURIOS[p.variant]), 'items'); }
    if (k === 'dray') return P(`vehicles/homeward_dray_${(Math.floor(Math.abs(p.x * 31 + p.z * 17)) + 5) % 4 + 1}`, 'actors', { clip: 'wait_driver_asleep' }); if (!KINDS.has(k) || SIZED.has(k)) return; // lamp posts stand under `lamps`, the barriers in the static part
    const v = ONE.has(k) ? 0 : (p.variant | 0) % (k === 'stall' ? 4 : 3), twin = TWIN.has(k) && p.seed & 1, th = THEMES[k]; if (k === 'machine') return P(`props/machine_${v === 2 && p.seed & 1 ? 4 : v + 1}`, 'machines');
    P(`props/${[k, p.unstable && 'without_top', th && t, v + 1].filter(Boolean).join('_')}${twin ? 'b' : ''}`, 'props', {}, spin(k, p.seed) - spin(k, 4320 + v * 7918 + (twin ? 1 : 0)));
  });
  L.lamps.forEach((l, i) => {
    const P = (m, y, turn = 0) => S('lamps/' + m, l.x, y, l.z, turn, 'lamps', l.kind, 'lamps', i); if (l.kind === 'gas') P(rich ? 'gas_rich' : 'gas', 0); else if (l.kind === 'gate') P('gate', l.y - 3.1, W ? PI / 2 : 0); else if (l.kind === 'lantern') { const h = L.home?.rect, k = h && l.x > h.x0 && l.x < h.x1 && l.z > h.z0 && l.z < h.z1; P(k ? 'kitchen' : 'lantern', l.y - (k ? 2.6 : 2.35)); }
    else if (l.kind === 'wall') { const [nx, nz] = l.wall; let d = 0; for (const w of L.decor) if (w.kind === 'walllamp' && w.nx === nx && w.nz === nz) { const a = (l.x - w.x) * nx + (l.z - w.z) * nz; if (a > .1 && a < .9 && Math.abs((l.x - w.x) * nz) + Math.abs((l.z - w.z) * nx) < .15) d = Math.max(d, a); } d ||= .3; P('wall' + (t === 'docks' || t === 'industrial' ? '' : rich ? '_carriage' : '_bracket') + (d < .43 ? '_near' : '') + (wallAt(L, l.x - nx * (d + .25), l.z - nz * (d + .25)) < l.y + .3 ? '_on_post' : ''), l.y - 2.75, Math.atan2(nx, nz)); }
  });
  L.treats.forEach((q, i) => S('items/' + q.kind, q.x, q.y, q.z, q.id * 2.399 % TAU, 'items', q.kind, 'treats', i)); s.loose.forEach((q, i) => S('items/loose_' + q.kind, q.x, s.groundY(q.x, q.z), q.z, q.rot, 'items', q.kind, 'loose', i));
  L.hazards.forEach((h, i) => { const P = (m, x, z, turn) => S('hazards/' + m, x, 0, z, turn, 'hazards', h.kind, 'hazards', i); if (h.kind === 'topple') P('toppling_crate', h.x, h.z, Math.atan2(h.fx, h.fz)); else if (h.kind === 'drop' && h.variant === 'bale') P('crane_bale', h.x, h.z, h.id % 7 - 20 % 7); else if (h.kind === 'drop') { const b = ledge(L, h); P('flowerpot_on_' + ['stand', 'shelf', 'sill'][b.s - 1], b.x + (W ? 1.1 : 0), b.z + (W ? 0 : 1.1), W ? PI / 2 : 0); } });
  const H = L.home; if (H) { S('items/bed_home', H.bed.x, .12, H.bed.z, 0, 'decor', 'bed', 'home', 'bed'); S('items/bowl', H.bowl.x, .12, H.bowl.z, .6, 'items', 'bowl', 'home', 'bowl', { scale: [1.1, 1.1, 1.1] }); }
  // the living, where the game sets them down at the start; their routes are in the level data
  const c = s.cat, A = (k, i, m, q, clip, e) => S(m, q.x, q.y || s.groundY(q.x, q.z), q.z, q.face ?? 0, 'actors', k, k, i, { clip, ...e }); S('characters/cat_hero', c.x, 0, c.z, c.face, 'actors', 'hero', 'start', -1, { clip: 'idle' });
  for (const p of s.people) { const [m, k] = person(p.role, p.seed ?? Math.abs(p.id || 0) * 131 + 7), i = L.people.findIndex(q => q.id === p.id), e = { role: p.role, scale: [k, k, k] }; if (i >= 0) A('people', i, m, p, clipOf(p), e); else S(m, p.x, p.y || 0, p.z, p.face, 'actors', p === s.cook ? 'cook' : 'friend', 'x', -1, { from: p === s.cook ? '#/level/home/cook' : '#/level/friend', clip: p === s.cook ? 'cook' : 'wait', ...e }); }
  s.dogs.forEach((q, i) => A('dogs', i, 'animals/dog_' + BREED[q.kind === 'watchdog' ? 4 : q.coat & 3][0], q, 'idle')); s.cats.forEach((q, i) => A('cats', i, 'characters/cat_rival_' + COAT[q.coat % 5], q, q.act)); s.rats.forEach((q, i) => A('rats', i, 'animals/rat', q, 'nose_about')); s.pigeons.forEach((q, i) => A('pigeons', i, 'animals/pigeon', q, 'peck'));
  for (const v of s.vehicles) S(`vehicles/${v.kind}_${(v.variant & 3) + 1}`, v.x, v.y ?? -.12, v.z, v.rot, 'actors', 'vehicle', 'traffic', L.traffic.findIndex(q => q.id === v.lane.id), { id: v.id, clip: 'trot', speed: v.v }); // from = its lane
  return o;
}
const part = (name, density, build, more) => ({ name, def: (file, make) => still(file, () => build(make()), { density, warm: .5, more }) }), hex = c => '#' + c.toString(16).padStart(6, '0');
const statics = [part('ground', 32, L => createGround().build(L), { wrap: () => ({ glow: 'emissive' }) }), part('city', 27, L => createCity().build(L)), part('barriers', 60, L => createProps().build({ ...L, props: L.props.filter(p => SIZED.has(p.kind)) }))];
export const maps = () => LEVELS.map((D, d) => ({ name: `${d + 1}_${D.theme}`, level: d, make: seed => make(d, seed), omit: ['nav', 'tries'], placements, statics,
  lights: L => L.lamps.map((l, i) => ({ id: l.id, kind: l.kind, position: [l.x, l.y, l.z], color: hex(l.color), intensity: l.intensity, range: l.range, from: `#/level/lamps/${i}` })),
  colliders: L => L.solids.map(s => ({ min: [s.x0, s.y0, s.z0], max: [s.x1, s.y1, s.z1], climb: !!s.climb, stand: !!s.stand, on: s.on !== false, ...(s.door ? { door: true } : {}), from: s.prop ? `#/level/props/${L.props.indexOf(s.prop)}` : null })),
  floors: L => [...L.walk, ...L.floors].map(w => ({ x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, y: w.y || 0, kind: w.kitchen ? 'kitchen' : w.kind })),
  points: L => ({ start: [L.start.x, 0, L.start.z], exit: [L.exit.x, 0, L.exit.z], ...(L.home ? { homeDoor: [L.home.door.x, .12, L.home.door.z], homeBowl: [L.home.bowl.x, .12, L.home.bowl.z], homeBed: [L.home.bed.x, .12, L.home.bed.z] } : {}) }) }));
