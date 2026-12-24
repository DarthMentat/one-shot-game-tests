// The seven battlefields as maps: the game's own level data, land, roads, water and power lines of that level as geometry, everything else as placed models.
import * as THREE from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'; import { Sim } from '@game/sim'; import { LAMPS, LEVELS } from '@game/data'; import { World } from '@game/world';
import { createTerrain } from '@game/terrain'; import { createScatter } from '@game/terrain_scatter'; import { createWires } from '@game/wires'; import { still } from '../_util.js'; import { put } from '../../core/map.js'; import { lookName, twoMeshes } from './looks.js'; import { idles } from './clips.js';
const SIM = new WeakMap(), hex = c => '#' + new THREE.Color(c).getHexString();
/** a battlefield the way the game starts it, with its machines already standing in place */
const battlefield = (i, seed) => { const S = new Sim({ seed, start: i }); SIM.set(S.L, S); return S.L; };
const unplug = s => { const r = createTerrain({ scene: new THREE.Scene(), hideInRefl: [], waterY: null }).build(s); r.group.removeFromParent(); return r; };
/** one of the pieces createTerrain() makes; the others are thrown away */
const piece = (name, density, want, change) => ({ name, def: (file, make) => still(file, () => {
  const L = make(), r = unplug(L), group = new THREE.Group(); for (const o of [...r.group.children]) if (o.isMesh && want(o, L)) { group.add(o); change?.(o); } return { group, wet: L.def.wet || 0, dispose: () => r.dispose() };
}, { density, warm: 0, more: b => ({ wrap: () => ({ glow: 'emissive' }), uniforms: { uTime: .8, uWet: b.wet, uDust: new THREE.Vector4(.3, .3, .3, 0) } }) }) });
const isLand = o => o.material.customProgramCacheKey().includes('ground'), isRoad = o => o.renderOrder === -20, isSlab = o => o.material.customProgramCacheKey().includes('slab');
const statics = [
  piece('ground', 32, o => isLand(o) && o.castShadow), piece('surroundings', 6, o => isLand(o) && !o.castShadow),
  piece('roads', 48, isRoad, o => { o.geometry.translate(0, .02, 0); }), piece('slabs', 48, isSlab), // the game draws the roads into the ground, files cannot: they lie 0.02 units above it
  { name: 'water', def: (file, make) => still(file, () => { const L = make(), group = new THREE.Group(); if (L.waterY != null) { const g = new THREE.PlaneGeometry(540, 540); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(L.def.water).multiplyScalar(1.75), roughness: .17, transparent: true, opacity: .85 })); m.position.y = L.waterY; group.add(m); } return { group }; }, { density: .1, warm: 0 }) },
  { name: 'power_lines', def: (file, make) => still(file, () => {
    const s = new THREE.Scene(), L = make(), w = createWires(s); w.build(L); const group = new THREE.Group(), all = s.children[0]; if (all) { const M = new THREE.Matrix4(), list = Array.from({ length: all.count }, (_, i) => { all.getMatrixAt(i, M); return all.geometry.clone().applyMatrix4(M); }); group.add(new THREE.Mesh(mergeGeometries(list), all.material)); } w.clear(); return { group };
  }, { density: 24, warm: 0 }) },
];

// ---- loose stones and tufts: far too many for nodes, so the map only lists where they are
let loose = {}; const STUFF = ['stone_1', 'stone_2', 'stone_3', 'tuft_1', 'tuft_2'], NONE = new THREE.Vector4(.3, .3, .3, 0);
/** the five meshes of createScatter(); every patch of land has them in the same order, any number of them left out */
function shapes(snow) {
  if (loose[snow]) return loose[snow]; const r = unplug(battlefield(snow ? 2 : 0, 1)), sets = Map.groupBy(r.group.children.find(o => o.isGroup).children, o => `${o.boundingSphere.center.x} ${o.boundingSphere.center.z}`), full = [...sets.values()].find(a => a.length === 5); if (!full) throw new Error('no patch of land with all five kinds of loose things'); full[0].material.flatShading = false; return loose[snow] = full; // the stones have a normal per face anyway, and the bake needs the normals of the mesh
}
export const scatterModels = () => [false, true].flatMap(snow => STUFF.flatMap((n, k) => snow && k > 2 ? [] : [{ name: `scatter/${n}${snow ? '_snow' : ''}`, density: 128, setup({ scene }) {
  const o = shapes(snow)[k], m = new THREE.InstancedMesh(o.geometry, o.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(m); return { wrap: () => ({ glow: 'emissive' }), uniforms: { uTime: 0, uWet: 0, uDust: NONE }, dispose: () => m.dispose() };
} }]));
function scatter(L, k = 1) {
  const r = unplug(L), geo = shapes(false).map(o => o.geometry), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4(), C = new THREE.Color(), at = STUFF.map(() => []), sizes = geo.map(g => g.attributes.position.array.join());
  for (const m of r.group.children.find(o => o.isGroup).children) { const n = sizes.indexOf(m.geometry.attributes.position.array.join()); if (n < 0) throw new Error('unknown kind of loose thing'); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); M.decompose(P, Q, S); m.getColorAt(i, C); at[n].push(P.x * k, P.y * k, P.z * k, ...Q, ...S, C.r, C.g, C.b); } } r.dispose();
  return STUFF.map((n, i) => ({ file: `models/scatter/${n}${L.def.theme === 'snow' && i < 3 ? '_snow' : ''}.glb`, count: at[i].length / 13, each: 'x y z, quaternion x y z w, scale x y z, tint r g b (linear)', data: at[i].map(v => +v.toFixed(3)) })).filter(s => s.count);
}

const E = new THREE.Euler();
function placements(L) {
  const S = SIM.get(L), T = L.def.theme, out = [], add = (e, layer, from, name) => {
    if (!name) throw new Error(`${T}: there is no model for ${e.kind}, look ${e.variant}`); E.set(-(e.pitch || 0), e.yaw || 0, e.roll || 0, 'YXZ').reorder('XYZ');
    out.push(put(name, e.x, e.y, e.z, 0, { id: e.id, kind: e.kind, layer, from, clip: idles(e.kind, e.variant || 0) ? 'idle' : null, rotation: [E.x, E.y, E.z], scale: [e.scale || 1, e.scale || 1, e.scale || 1], ...(twoMeshes(e.kind, e.variant || 0) ? { lod1: `models/${name}_lod1.glb` } : {}) }));
  };
  L.structs.forEach((e, i) => add(e, e.cat.rock ? 'rocks' : 'structures', `#/level/structs/${i}`, lookName(e.kind, e.variant || 0, T))); S.units.forEach((e, i) => add(e, e.friendly ? 'friends' : 'units', i < L.units.length ? `#/level/units/${i}` : null, lookName(e.kind, e.variant || 0, T))); add(S.ship, 'player', '#/level/spawn', 'aircraft/fighter'); return out;
}
/** hulls are turned boxes: min and max enclose them, center, half and turn (round y) describe them exactly */
function colliders(L) {
  const out = [], add = (e, from) => { for (const h of e.cat.hulls) { const b = World.box(e, h), c = Math.abs(b.c), s = Math.abs(b.s), x = b.hx * c + b.hz * s, z = b.hx * s + b.hz * c; out.push({ min: [b.x - x, b.y - b.hy, b.z - z], max: [b.x + x, b.y + b.hy, b.z + z], center: [b.x, b.y, b.z], half: [b.hx, b.hy, b.hz], turn: +Math.atan2(b.s, b.c).toFixed(5), from }); } };
  L.structs.forEach((e, i) => add(e, `#/level/structs/${i}`)); SIM.get(L).units.forEach((e, i) => { if (e.static && i < L.units.length) add(e, `#/level/units/${i}`); }); return out;
}
export const maps = () => LEVELS.map((_, i) => ({
  name: `${i + 1}_${LEVELS[i].theme}`, level: i, make: seed => battlefield(i, seed), statics, placements, colliders, omit: ['world', 'nav', 'noise', 'structs.cat', 'units.cat', 'structs.fields', 'lamps.e', 'cat'],
  lights: L => L.lamps.map((l, k) => { const D = LAMPS[l.kind]; return { kind: l.kind, position: [l.x, l.y, l.z], color: hex(l.color ?? D.color), intensity: l.i ?? D.i, range: l.range ?? D.range, from: `#/level/lamps/${k}` }; }),
  points: L => { const S = SIM.get(L), s = S.ship, x = S.extraction, y = (a, b) => S.world.ground(a, b); return { start: [s.x, s.y, s.z], extraction: [x.x, y(x.x, x.z), x.z] }; },
  extra: (L, k) => ({ bounds: { x0: -140 * k, z0: -140 * k, x1: 140 * k, z1: 140 * k }, waterLevel: L.waterY == null ? null : L.waterY * k, scatter: scatter(L, k) }),
}));
