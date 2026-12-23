// The seven districts as maps: the generator's own level data, the ground, buildings and pipes of that level as geometry, everything else as placed models.
import { createGround } from '@game/ground'; import { createCity } from '@game/city'; import { createLandmarks } from '@game/landmarks'; import { createGear } from '@game/gear'; import { generateLevel } from '@game/levelgen'; import { LEVELS } from '@game/shared'; import { still } from '../_util.js'; import { put } from '../../core/map.js';
import { propName } from './props.js'; import { MACHINES } from '@game/machines'; import { PROP_KINDS } from '@game/props'; import { ROLES } from '@game/people_body'; import { RNG } from '@game/shared'; import { trim } from './ground.js'; import { MAT } from '@game/ground_mesh';
const FIXED = new Set(['telescope', 'heliostat', 'crane']); // never mirrored by the game
const LAMP = new Set(['gas', 'oil', 'industrial', 'garden', 'arc', 'fire', 'swivel', 'lantern']), MACH = new Set(MACHINES), PROP = new Set(PROP_KINDS);
/** the turn the game gives round things by their seed, and the one that is already in the dumped model */
const SPIN = new Set(['barrel', 'rope', 'ashcan', 'tree']), spin = (kind, seed) => SPIN.has(kind) ? new RNG((seed || 1) ^ 0x5bd1).range(0, 6.28) : 0, dumped = (kind, v) => spin(kind, 4321 + v * 7919 + kind.length * 131);
/** which of the `n` looks of a role a seed gives */
const look = (seed, n) => { const s = Math.sin(seed % 9973 * 127.1 + 311.7) * 43758.5453; return Math.floor((s - Math.floor(s)) * 64) % n + 1; };
function placements(L) {
  const t = L.def.theme, o = [], S = q => o.push(q), ref = (k, i) => `#/level/${k}/${i}`;
  L.props.forEach((p, i) => {
    const e = { id: p.id, kind: p.kind, layer: 'props', from: ref('props', i) }; let m = null; if (p.kind === 'gate') { m = p.exit ? `props/gate_exit_${t}` : `props/gate_${t}_${p.variant % 3 + 1}`; e.scale = [p.w / (p.exit ? 3.2 : 3.5), 1, 1]; } else if (p.kind === 'rail') { m = `props/rail_${p.variant % 3 + 1}`; e.scale = [p.w / 3, 1, 1]; }
    else if (MACH.has(p.kind)) { m = `machines/${p.kind}`; e.layer = 'machines'; e.clip = p.thing == null || L.things.find(q => q.id === p.thing)?.done ? 'run' : null; if (!FIXED.has(p.kind) && Math.cos(p.rot || 0) < .5) e.scale = [-1, 1, 1]; } else if (PROP.has(p.kind)) m = propName(p.kind, p.variant, t); else return; // the posts of lamps stand under `lamps`
    S(put(m, p.x, p.y, p.z, p.rot + spin(p.kind, p.seed) - dumped(p.kind, p.variant % 3), e));
  });
  L.lamps.forEach((l, i) => { if (!LAMP.has(l.kind)) return; const p = L.props.find(q => q.id === l.prop), wall = l.kind === 'lantern', e = { id: l.id, kind: l.kind, layer: 'lamps', from: ref('lamps', i) }; if (wall) S(put('lamps/lantern_wall', l.x, l.y - 2.6, l.z, l.wall ? Math.atan2(l.wall[0], l.wall[1]) : 0, e)); else S(put(`lamps/${l.kind}`, l.x, p?.y ?? 0, l.z, 0, e)); });
  L.things.forEach((q, i) => { const e = { id: q.id, kind: q.kind, layer: 'items', from: ref('things', i) }; if (q.kind === 'can') S(put('items/oil_can', q.x, q.y, q.z, (q.id - 3) * .7 % .8, e)); else if (q.kind === 'part') S(put(`items/part_${(q.variant || 0) % 3 + 1}`, q.x, q.y, q.z, 0, e)); });
  L.decks.forEach((d, i) => { const m = d.unstable ? ['planks', 1.45, 3.8] : d.crossing ? ['crossing', 3.4, 4.2] : d.passage ? ['drawbridge_narrow', 2.1, 3.8] : ['drawbridge', 2.3, 4.6], N = L.axis !== 'W', w = N ? d.x1 - d.x0 : d.z1 - d.z0, l = N ? d.z1 - d.z0 : d.x1 - d.x0, south = d.hinge !== 'N', turn = N ? (south ? 0 : Math.PI) : south ? -Math.PI * 1.5 : -Math.PI / 2; S(put('bridges/' + m[0], (d.x0 + d.x1) / 2, (d.y || 0) - 1.34, (d.z0 + d.z1) / 2, turn, { id: d.id, kind: 'bridge', layer: 'bridges', from: ref('decks', i), scale: [w / m[1], 1, l / m[2]] })); });
  L.hazards.forEach((h, i) => { if (h.kind === 'steam') S(put(h.up ? 'machines/grate' : 'machines/jet', h.x, h.up ? h.y || 0 : (h.y || 0) - .9, h.z, h.up ? 0 : Math.atan2(h.dx || 0, h.dz ?? 1), { id: h.id, kind: 'steam', layer: 'machines', from: ref('hazards', i) })); });
  // the living, where they start; what they do afterwards is in the level data (routes, triggers)
  const A = (k, i, m, x, z, turn, clip, q = {}) => S(put(m, x, L.hAt(x, z), z, turn, { id: L[k][i].id, kind: k, layer: 'actors', from: ref(k, i), clip, ...q }));
  L.people.forEach((p, i) => { const r = p.route[0]; if (r) A('people', i, `characters/${p.role}_${look(p.seed, ROLES[p.role].n)}`, r.x, r.z, r.face ?? 0, 'idle', { role: p.role }); });
  L.things.forEach((q, i) => { if (q.kind === 'resident') A('things', i, `characters/stranded/${q.role}_${look(q.id * 77, ROLES[q.role]?.n || 1)}`, q.x, q.z, q.face || 0, 'huddle', { role: q.role }); });
  L.cats.forEach((c, i) => A('cats', i, `animals/cat_${c.coat % 5 + 1}`, c.x, c.z, c.seed % 628 / 100, 'sit')); L.pigeons.forEach((c, i) => A('pigeons', i, 'animals/pigeon', c.x, c.z, c.seed % 628 / 100, 'peck'));
  L.watchers.forEach((c, i) => A('watchers', i, 'creatures/watcher', c.x, c.z, 0, 'lurk')); L.hollows.forEach((c, i) => A('hollows', i, 'creatures/hollow', c.x, c.z, 0, 'breathe')); L.packs.forEach((c, i) => { for (let k = 0; k < c.n; k++) A('packs', i, 'creatures/skitterer', c.x + Math.sin(k * 2.1) * .7 * (k > 0), c.z + Math.cos(k * 2.1) * .7 * (k > 0), k * 2.1, 'idle'); });
  return o;
}
const hex = c => '#' + c.toString(16).padStart(6, '0'), lit = L => { for (const b of L.bands) b.life = 1; L.finale.k = 1; L.finale.state = 'done'; for (const l of L.lamps) l.level = 1; return L; }, wrap = () => ({ glow: 'emissive' });
const part = (name, density, build, more) => ({ name, def: (file, make) => still(file, () => build(lit(make())), { density, warm: 1, more }) });
const statics = [
  part('ground', 40, L => { const b = createGround().build(L); for (const m of b.group.children) if (m.material === MAT.surface) trim(m, L.W, L.axis === 'W', 25); return b; }, { wrap }),
  part('buildings', 32, L => createCity().build(L)), part('landmarks', 32, L => createLandmarks().build(L)),
  part('pipes', 60, L => createGear().build({ ...L, lamps: [], decks: [], things: [], pipes: L.pipes.map(p => ({ ...p, live: 1 })) }), { skip: o => !!o.geometry?.isInstancedBufferGeometry }),
];
export const maps = () => LEVELS.map((D, d) => ({ name: `${d + 1}_${D.theme}`, level: d, make: seed => generateLevel(d, seed), omit: ['nav', 'byId', 'field', 'ok', 'full'], placements, lights: L => L.lamps.map((l, i) => ({ id: l.id, kind: l.kind, position: [l.x, l.y, l.z], color: hex(l.color), intensity: l.intensity, range: l.range, from: `#/level/lamps/${i}` })), extra: L => ({ blocksLight: { x0: L.field.x0, z0: L.field.z0, columns: L.field.nx, rows: L.field.nz, cells: L.field.block } }), statics,
  colliders: L => L.solids.map(s => ({ min: [s.x0, s.y0, s.z0], max: [s.x1, s.y1, s.z1], blocksLight: !!s.opaque, moves: !!s.dyn, on: s.on !== false, from: s.prop ? `#/level/props/${L.props.indexOf(s.prop)}` : null })),
  floors: L => [...L.walk, ...(L.room ? [L.room] : [])].map(w => ({ x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, y: w.y, kind: w.kind || 'room' })),
  points: L => ({ start: [L.start.x, L.hAt(L.start.x, L.start.z), L.start.z], exit: L.exit ? [L.exit.x, L.exit.y, L.exit.z] : null, landmark: L.finale ? [L.finale.x, 0, L.finale.z] : null }) }));
