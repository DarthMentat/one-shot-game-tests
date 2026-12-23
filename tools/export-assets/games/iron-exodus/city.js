// The architecture: single buildings of every kind out of real districts, landmarks, highway, and what hangs on the walls.
// The game only builds the sides its fixed camera sees (south, east, roof). `backs` adds the other two from a copy of the building turned by half a turn.
import { createCity } from '@game/city'; import { generateLevel } from '@game/levelgen'; import { LEVELS, SLOPE } from '@game/data'; import { THREE, still } from '../_util.js';
/** builds the city without leaving out the faces that point away from the game's camera */
export function whole(level) { const P = Object.prototype; Object.defineProperty(P, 'keep', { get: () => true, set() {}, configurable: true }); try { return createCity().build(level); } finally { delete P.keep; } }
const FAR = { x0: 900, x1: 901, z0: 900, z1: 901, cx: 900, cz: 900 }, ALL = { x0: -999, x1: 999, z0: -999, z1: 999 };
/** a level with these lots and nothing around them */
export const bare = (def, lots, o = {}) => ({ def, lots, lamps: [], decor: [], hazards: [], walk: [], areas: [FAR], exitRoad: ALL, bounds: { x0: Math.min(...lots.map(l => l.x0)) - 1, x1: Math.max(...lots.map(l => l.x1)) + 1, z0: Math.min(...lots.map(l => l.z0)) - 1, z1: Math.max(...lots.map(l => l.z1)) + 1 }, ...o });
const single = m => { const q = m.clone(); q.onBeforeCompile = m.onBeforeCompile; q.customProgramCacheKey = m.customProgramCacheKey; q.side = THREE.FrontSide; return q; };
/** keeps the quads for which ok(centre, normal, position accessor, first vertex) holds */
function sift(geo, ok, lift) {
  const P = geo.attributes.position, n = P.count, I = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Vector3(); for (let i = 0; i < n; i += 4) { a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2); d.fromBufferAttribute(P, i + 3); M.copy(a).add(b).add(c).add(d).multiplyScalar(.25); N.crossVectors(c.sub(a), d.sub(b)).normalize(); const k = ok(M, N); if (k) { I.push(i, i + 1, i + 2, i, i + 2, i + 3); if (k === 2) for (let q = 0; q < 4; q++) P.setY(i + q, P.getY(i + q) + lift); } }
  geo.setIndex(I); geo.setDrawRange(0, I.length); return I.length;
}
const TOPLESS = new Set(['stack', 'tanks', 'rubble', 'freighter']);
/** the north and west sides of these lots (hs = the storeys really built), as a group in place */
export function backs(def, lots) {
  const L = lots.filter(l => !l.low && !TOPLESS.has(l.kind)); if (!L.length) return null; const turned = L.map(l => ({ ...l, x0: -l.x1, x1: -l.x0, z0: -l.z1, z1: -l.z0, hs: [...l.hs].reverse(), seed: l.kind === 'tower' ? l.seed - l.seed % 10 + 9 : l.seed })), b = createCity().build(bare(def, turned)), mats = new Map();
  const lotAt = (x, z) => turned.find(l => x >= l.x0 && x < l.x1 && z >= l.z0 && z < l.z1), top = (x, z) => { let t = -1; for (const [p, q] of [[-.13, 0], [.13, 0], [0, -.13], [0, .13]]) { const l = lotAt(x + p, z + q); if (l) t = Math.max(t, l.hs[Math.min(l.nx - 1, Math.floor((x + p - l.x0) / (l.x1 - l.x0) * l.nx)) + Math.min(l.nz - 1, Math.floor((z + q - l.z0) / (l.z1 - l.z0) * l.nz)) * l.nx]); } return t; };
  for (const m of [...b.group.children]) { if (!mats.has(m.material)) mats.set(m.material, single(m.material)); m.material = mats.get(m.material); const n = sift(m.geometry, (c, N) => { const t = top(c.x, c.z); if (t < 1) return 0; const solid = lotAt(c.x, c.z); if (c.y > t + .32 || N.y > .5 && solid && Math.abs(c.y - t) < .35) return 0; return N.y > .5 && solid ? 2 : 1; }, .008); if (!n) b.group.remove(m); }
  b.group.rotation.y = Math.PI; b.group.name = 'back'; return b;
}
/** the storeys of a tower after the setback the game gives most of them */
export const stepped = l => l.kind === 'tower' && l.nx > 2 && l.nz > 2 && l.seed % 10 < 7 ? l.hs.map((h, q) => { const i = q % l.nx, j = q / l.nx | 0; return h > 3 && (i === l.nx - 1 || j === l.nz - 1 || (l.seed % 3 && !i)) ? Math.ceil(h * .6) : h; }) : [...l.hs];
/** the lots of a level with the storeys the game really builds: nothing may hide the streets from its camera */
export function built(L) { const cap = capOf(L.walk); return L.lots.map(l => { if (l.low) return l; const q = { ...l, hs: l.hs.map((h, k) => { let c = 99; for (let n = 0; n < 9; n++) c = Math.min(c, cap(l.x0 + (k % l.nx + (n % 3) / 2) * (l.x1 - l.x0) / l.nx, l.z0 + ((k / l.nx | 0) + (n / 3 | 0) / 2) * (l.z1 - l.z0) / l.nz)); return Math.min(h, Math.floor(c + 1e-4)); }) }; q.hs = stepped(q); return q; }); }
const capOf = walk => (x, z) => { let b = 1e9; for (const r of walk) { const t0 = Math.max(x - r.x1, z - r.z1, 0), t1 = Math.min(x - r.x0, z - r.z0); if (t0 < t1 - .02 && t0 < b) b = t0; } b *= Math.SQRT2; return b >= 16.6 ? 99 : b * SLOPE + .7; };
const levels = new Map(), levelOf = (d, s) => { const k = d + '.' + s; if (!levels.has(k)) levels.set(k, generateLevel(d, s * 7919 + 1)); return levels.get(k); }, area = l => (l.x1 - l.x0) * (l.z1 - l.z0);
/** n lots of a kind from small to large that no view limit has cut down */
function pick(d, kind, n) {
  const c = []; for (let s = 1; s <= 16; s++) { const L = levelOf(d, s); for (const l of L.lots) if (l.kind === kind && l.annex == null && (kind === 'freighter' || Math.min(...l.hm) > 8 && Math.min(l.x1 - l.x0, l.z1 - l.z0) > 2.6)) c.push({ L, l, deco: L.decor.filter(q => q.lot === l.id).length }); }
  c.sort((a, b) => area(a.l) - area(b.l)); const out = []; for (let i = 0; i < Math.min(n, c.length); i++) { const w = c.slice(Math.floor(i * c.length / n), Math.max(1, Math.floor((i + 1) * c.length / n))); out.push(w.sort((a, b) => b.deco - a.deco)[0]); } return out.filter(Boolean);
}
function building(name, { L, l: l0 }) {
  return still(name, () => {
    const cx = (l0.x0 + l0.x1) / 2, cz = (l0.z0 + l0.z1) / 2, l = { ...l0, hs: [...l0.hs], x0: l0.x0 - cx, x1: l0.x1 - cx, z0: l0.z0 - cz, z1: l0.z1 - cz }; if (l.kind === 'tower') { l.hs = stepped(l); l.seed += 9 - l.seed % 10; } // the setback, then a seed that does not apply it again
    const deco = L.decor.filter(q => q.lot === l0.id).map(q => ({ ...q, x: q.x - cx, z: q.z - cz })), lamps = L.lamps.filter(q => deco.some(d => d.id === q.decor)).map(q => ({ ...q, level: 1 })), A = whole(bare(L.def, [l], { decor: deco, lamps, bounds: { x0: l.x0 - 1, x1: l.x1 + 1, z0: l.z0 - 1, z1: l.z1 + 1 } })), B = backs(L.def, [l]), group = new THREE.Group(); group.add(A.group); if (B) group.add(B.group);
    return { group, update(dt, t) { A.update(dt, 0); B?.update(dt, 0); } };
  }, { density: area(l0) > 45 ? 80 : 100 });
}
const lot = (x0, x1, z0, z1, seed, o = {}) => ({ id: 1, kind: 'rubble', x0, x1, z0, z1, nx: Math.max(1, Math.round((x1 - x0) / 1.6)), nz: Math.max(1, Math.round((z1 - z0) / 1.6)), seed, annex: null, side: null, ...o }), zeros = l => ({ ...l, hs: Array(l.nx * l.nz).fill(0), hm: Array(l.nx * l.nz).fill(99) });
/** one landmark: a lot just large enough for it. Lot and landmark end up in different meshes because the edge of a mesh tile runs between their centres; the lot's is the last one */
function landmark(name, d, kind, w, h, nth = 0) {
  return still(name, () => {
    let n = 0; for (let s = 1; s < 900; s++) { const l = zeros(lot(-w / 2 - .149, w / 2 + .151, -h / 2 - .15, h / 2 + .15, s)), a = { x0: -.2, x1: .2, z0: h / 2 + .151 + .7, z1: h / 2 + 2, cx: 0, cz: 3 }, b = whole(bare(LEVELS[d], [l], { areas: [a] })), M = b.group.userData.landmarks; if (M.length === 1 && M[0][0] === kind && M[0][1] < 0 && n++ === nth) { b.group.remove(b.group.children.at(-1)); b.group.position.set(-M[0][1], 0, -M[0][2]); return b; } b.dispose(); } throw new Error('no place for ' + kind);
  }, { density: 150 });
}
const highway = (name, d, seed) => still(name, () => { const l = zeros(lot(-6, 6, -1.21, 1.22, seed)), b = whole(bare(LEVELS[d], [l], { areas: [{ x0: -6, x1: 6, z0: 8, z1: 9, cx: 0, cz: 8 }], bounds: { x0: -6, x1: 6, z0: -1.45, z1: 1.4 } })); if (b.group.userData.landmarks[0]?.[0] !== 'way') throw new Error('no highway'); b.group.remove(b.group.children.at(-1)); return b; }, { density: 150 });
const deco = (name, d, o, lamp) => still(name, () => { const D = LEVELS[d], l0 = lot(-3, 5, -4, 0, 41, { kind: d === 4 ? 'office' : 'apartment' }), l = { ...l0, hs: Array(l0.nx * l0.nz).fill(4) }, q = { id: 9, wall: true, x: -1, z: 0, nx: 0, nz: 1, w: 1, y: 1.6, lot: 1, seed: 3, ...o }, b = whole(bare(D, [l], { decor: [q], lamps: lamp ? [{ id: 8, decor: 9, color: lamp === 'cold' ? D.cold : D.lamp, level: 1 }] : [], bounds: { x0: -4, x1: 6, z0: -5, z1: 1 } })); for (const m of [...b.group.children]) { m.geometry.computeBoundingBox(); if (m.geometry.boundingBox.min.z < -1) b.group.remove(m); } b.group.position.x = 1; return b; }, { density: 420 });
export function city() {
  const out = [], N = { warehouse: 4, factory: 4, apartment: 6, shop: 4, office: 4, tower: 5, hangar: 3, bunker: 3, stack: 4, tanks: 3 };
  LEVELS.forEach((D, d) => { for (const kind of Object.keys(D.lots)) pick(d, kind, N[kind]).forEach((q, i) => out.push(building(`architecture/buildings/${D.theme}_${kind}_${i + 1}`, q))); }); pick(0, 'freighter', 2).forEach((q, i) => out.push(building(`architecture/landmarks/freighter_${i + 1}`, q)));
  const A = 'architecture/landmarks/'; out.push(landmark(A + 'harbour_crane_1', 0, 'crane', 5, 3.6), landmark(A + 'harbour_crane_2', 0, 'crane', 5, 3.6, 1), landmark(A + 'cooling_tower', 1, 'cooling', 5, 5), landmark(A + 'chimneys', 1, 'chimney', 3, 2), landmark(A + 'water_tower', 2, 'watertower', 2.8, 2.8), landmark(A + 'billboard_1', 3, 'billboard', 4.2, 1.6), landmark(A + 'billboard_2', 3, 'billboard', 4.2, 1.6, 1), landmark(A + 'fallen_tower', 4, 'fallen', 4.4, 4.4), landmark(A + 'radio_mast', 4, 'lattice', 2.4, 2.4), landmark(A + 'radar_station', 5, 'radar', 4, 4));
  [[1, 'industrial'], [2, 'residential'], [3, 'commercial'], [4, 'cbd']].forEach(([d, t]) => out.push(highway(`architecture/highway/highway_${t}`, d, 5 + d)));
  const W = 'architecture/wall_details/'; out.push(deco(W + 'wall_lamp', 0, { kind: 'walllamp', w: .5 }, 'warm'), deco(W + 'wall_lamp_cold', 0, { kind: 'walllamp', w: .5 }, 'cold'), deco(W + 'fire_escape', 2, { kind: 'fireescape', w: 1.4, y: 0 }), deco(W + 'pipes_1', 1, { kind: 'pipes', w: .8, y: 0 }), deco(W + 'pipes_2', 1, { kind: 'pipes', w: .8, y: 0, seed: 8 }));
  for (let i = 0; i < 4; i++) out.push(deco(W + 'posters_' + (i + 1), 3, { kind: 'poster', w: 1, y: .75, seed: 3 + i * 5 }), deco(W + 'lit_window_' + (i + 1), 2, { kind: 'litwindow', w: 1.1, y: 1.4, seed: i * 3 + 1 }, i % 2 ? 'cold' : 'warm')); LEVELS.forEach((D, d) => { for (let i = 0; i < 3; i++) out.push(deco(`${W}sign_${D.theme}_${i + 1}`, d, { kind: 'signage', w: 1.45, y: 2.2, seed: 5 * i + i + 1 })); });
  return out;
}
