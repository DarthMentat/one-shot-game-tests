// The six districts as maps: level data of the game's generator, ground and buildings of that level as geometry, everything else as placed models.
import { createGround } from '@game/ground'; import { generateLevel } from '@game/levelgen'; import { LEVELS, RNG } from '@game/data'; import { Sim } from '@game/sim'; import { THREE, still } from '../_util.js'; import { put } from '../../core/map.js';
import { propOf } from './props.js'; import { whole, backs, built } from './city.js'; import { crop, parts, wrap } from './ground.js';
const PI = Math.PI, hex = c => '#' + c.toString(16).padStart(6, '0'), ref = (k, i) => `#/level/${k}/${i}`, LAMPS = { streetlight: 'street_light', floodlight: 'flood_light', firebarrel: 'fire_barrel' };
const GEAR = { generator: 'industrial/generator', pipes: 'industrial/pipe_stack', turret: 'military/defence_turret', supply: 'military/supply_container', station: 'military/field_station' };
const FOES = { walker: ['enemies/walker_cannon_blade', 'enemies/walker_shield', 'enemies/walker_triple_barrel_claw'], drone: ['enemies/drone_twin_rotor', 'enemies/drone_quad_rotor'], support: ['enemies/mortar_carrier'], bit: ['enemies/crawler_bit'], boss: ['bosses/siege_breaker', 'bosses/beam_fortress'] };
/** the machines as the game's own simulation sets them up (kind of walker, direction, moved out of walls) */
function foes(d, L) { const s = new Sim(1); s.runSeed = (L.seed - d * 104729) >>> 0; s.rng = new RNG(L.seed); s.loadLevel(d); return s.enemies; }
const placements = d => L => {
  const o = [], S = (...a) => o.push(put(...a));
  L.props.forEach((p, i) => {
    const e = { id: p.id, kind: p.kind, layer: 'props', from: ref('props', i) }, lamp = L.lamps.some(l => l.prop === p.id), h = L.hazards.find(q => q.prop === p.id), q = propOf(p); let m = GEAR[p.kind], turn = p.rot || 0;
    if (q) { m = q.model.slice(6); turn = q.turn; if (q.mirror) e.scale = [-1, 1, 1]; if (p.kind === 'radar') e.clip = 'rotate'; }
    else if (LAMPS[p.kind]) { e.layer = 'lamps'; turn = p.aim ?? turn; m = 'lamps/' + LAMPS[p.kind] + (p.kind === 'floodlight' ? p.seed % 2 ? '_tripod' : '_trailer' : lamp ? '' : p.kind === 'firebarrel' ? '_cold' : '_dead'); } else if (p.kind === 'transformer') m = `industrial/transformer_${p.seed % 2 + 1}`;
    if (h) { e.layer = 'hazards'; turn = h.aim; e.baseTurn = p.rot || 0; } // a turret looks along its aim, the foot is nearly the same from all sides
    S('props/' + (m || p.kind), p.x, p.y || 0, p.z, turn, e);
  });
  L.lamps.forEach((l, i) => { if (l.kind === 'post' && l.prop == null) S('props/lamps/post_lamp', l.x, 0, l.z, (L.streets.find(s => 's' + s.id === l.area)?.axis ?? 'z') === 'z' ? 0 : -PI / 2, { id: l.id, kind: 'post', layer: 'lamps', from: ref('lamps', i) }); });
  L.hazards.forEach((h, i) => { if (h.kind === 'jet') S('props/industrial/gas_jet_pipe', h.x, 0, h.z, h.nx ? PI / 2 : 0, { id: h.id, kind: 'jet', layer: 'hazards', from: ref('hazards', i) }); });
  L.doors.forEach((g, i) => S('architecture/' + (g.kind === 'gate' ? `gates/security_gate_${L.def.theme}_${g.locked ? 'locked' : 'unlocked'}` : 'barricades/barricade_intact'), g.x, 0, g.z, g.axis === 'x' ? 0 : PI / 2, { id: g.id, kind: g.kind, layer: 'doors', from: ref('doors', i), scale: [g.w / 4, 1, 1] }));
  if (L.key) S('pickups/access_module', L.key.x, 0, L.key.z, 0, { kind: 'key', layer: 'items', from: '#/level/key', clip: 'hover' });
  S('player/mech_stage_1', L.entry.x, 0, L.entry.z, L.entry.face, { kind: 'player', layer: 'actors', from: '#/level/entry', clip: 'idle' });
  foes(d, L).forEach((e, i) => S(FOES[e.kind][e.variant % FOES[e.kind].length], e.x, 0, e.z, e.face, { kind: e.kind, layer: 'actors', from: ref('spawns', i), clip: 'idle' }));
  return o;
};
const lit = L => { for (const l of L.lamps) l.level = 1; return L; }, part = (name, density, build, more) => ({ name, def: (file, make) => still(file, () => build(lit(make())), { density, warm: 0, more }) });
const grow = (r, d) => ({ x0: r.x0 - d, x1: r.x1 + d, z0: r.z0 - d, z1: r.z1 + d }), town = L => { const l = [L.bounds, ...L.lots]; return { x0: Math.min(...l.map(q => q.x0)) - .3, x1: Math.max(...l.map(q => q.x1)) + .3, z0: Math.min(...l.map(q => q.z0)) - .3, z1: Math.max(...l.map(q => q.z1)) + .3 }; };
/** the houses inside (or outside) r */
const side = (b, r, want) => { for (const m of [...b.group.children]) { const g = m.geometry, p = g.attributes.position, I = g.index.array, n = Math.min(g.drawRange.count, I.length), o = []; for (let i = 0; i < n; i += 6) { let x = 0, z = 0; for (const k of [0, 1, 2, 5]) { x += p.getX(I[i + k]) / 4; z += p.getZ(I[i + k]) / 4; } if ((x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) === want) for (let k = 0; k < 6; k++) o.push(I[i + k]); } if (!o.length) { b.group.remove(m); continue; } g.setIndex(o); g.setDrawRange(0, o.length); } return b; };
const soil = (L, r, rest) => { const b = createGround().build(L); for (const m of [...b.group.children]) { const A = m.geometry.attributes; if (m.castShadow) rest ? parts(m, r) : b.group.remove(m); else if (A.aW || A.aP) rest || b.group.remove(m); else if (!A.aS) crop(m, r); } return b; };
const statics = [
  part('ground', 34, L => soil(L, town(L), true), { wrap }), part('buildings', 20, L => side(whole(L), town(L), true)),
  part('building_backs', 14, L => backs(L.def, built(L)) || { group: new THREE.Group() }), // the sides the game never shows and does not build
  part('surroundings', 10, L => { const t = town(L), o = grow(t, 15), group = new THREE.Group(); for (const r of [{ ...o, z1: t.z0 }, { ...o, z0: t.z1 }, { ...t, x0: o.x0, x1: t.x0 }, { ...t, x0: t.x1, x1: o.x1 }]) group.add(soil(L, r).group); const b = side(whole(L), t, false); group.add(b.group); return { group, update: (dt, t) => b.update(dt, t) }; }, { wrap }), // dirt and dark blocks around the district
];
const door = g => { const t = g.kind === 'gate' ? .22 : .42, w = g.w / 2, [a, b] = g.axis === 'x' ? [w, t] : [t, w]; return { min: [g.x - a, 0, g.z - b], max: [g.x + a, g.h, g.z + b] }; };
export const maps = () => LEVELS.map((D, d) => ({ name: `${d + 1}_${D.theme}`, level: d, make: seed => generateLevel(d, seed), placements: placements(d), statics,
  lights: L => L.lamps.map((l, i) => ({ id: l.id, kind: l.kind, position: [l.x, l.y, l.z], color: hex(l.color), intensity: l.intensity, range: l.range, flicker: l.flicker, from: ref('lamps', i) })),
  colliders: L => [...built(L).map((l, i) => ({ kind: l.kind, min: [l.x0, l.low ? -1 : 0, l.z0], max: [l.x1, l.low ? .3 : Math.max(1, ...l.hs), l.z1], blocksShots: !l.low, from: ref('lots', i) })), ...L.props.map((p, i) => ({ kind: p.kind, ...(p.shape === 'circle' ? { min: [p.x - p.w / 2, 0, p.z - p.w / 2], max: [p.x + p.w / 2, p.h, p.z + p.w / 2], radius: p.w / 2 } : { min: [p.bb.x0, 0, p.bb.z0], max: [p.bb.x1, p.h, p.bb.z1] }), blocksShots: true, from: ref('props', i) })), ...L.doors.map((g, i) => ({ kind: g.kind, ...door(g), blocksShots: true, moves: true, from: ref('doors', i) }))],
  floors: L => L.walk.map(w => ({ x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, y: 0, kind: w.kind || 'street' })),
  points: L => { const x = L.exitway, a = L.areas[L.exitArea]; return { start: [L.entry.x, 0, L.entry.z], key: L.key ? [L.key.x, 0, L.key.z] : null, exit: x ? [(x.x0 + x.x1) / 2, 0, (x.z0 + x.z1) / 2] : null, finalArea: a ? [a.cx, 0, a.cz] : null, landingPad: L.pad ? [L.pad.x, 0, L.pad.z] : null }; } }));
