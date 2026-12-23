// The ground: the floor of one whole level of every district, a length of street of each, an open channel, and a flat 16 x 16 tile of every surface.
import { THREE, LEVELS } from '@game/shared'; import { createGround } from '@game/ground'; import { generateLevel } from '@game/levelgen'; import { still } from '../_util.js';
export const SURFACES = ['setts', 'cobbles', 'fan_setts', 'slabs', 'flagstones', 'bricks', 'planks', 'dirt', 'lawn', 'gravel', 'pale_paving', 'tiles'];
const levels = new Map(), W = r => r.x1 - r.x0, D = r => r.z1 - r.z0;
/** the level of a district that shows the most kinds of ground */
const levelOf = d => { if (!levels.has(d)) { let best = null, top = -1; for (let s = 1; s <= 16; s++) { const L = generateLevel(d, s * 7919 + 1); if (L.axis === 'W') continue; const k = new Set(L.bands.map(b => b.kind)).size * 3 + (L.pockets.length > 0) + (L.passages.length > 0) + 2 * L.floors.some(f => f.kind === 'pit'); if (k > top) { top = k; best = L; } } levels.set(d, best); } return levels.get(d); };
const isSurface = m => !!m.geometry.attributes.aG;
/** what lies within a rectangle, cut clean at its edges; without the dark soil under the houses */
function cut(m, r) {
  const g = m.geometry, A = Object.entries(g.attributes), I = g.index.array, P = g.attributes.position, soil = isSurface(m), out = Object.fromEntries(A.map(([k]) => [k, []])), idx = []; let n = 0;
  const read = i => A.map(([, a]) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k])), pi = A.findIndex(([k]) => k === 'position'), mix = (a, b, t) => a.map((v, i) => v.map((x, k) => x + (b[i][k] - x) * t)), sides = [[0, r.x0, 1], [0, r.x1, -1], [2, r.z0, 1], [2, r.z1, -1]];
  for (let i = 0; i < I.length; i += 3) {
    if (soil && Math.abs(P.getY(I[i]) + .034) < .001 && g.attributes.aG.getX(I[i]) === 7) continue; let f = [read(I[i]), read(I[i + 1]), read(I[i + 2])];
    for (const [k, lim, s] of sides) { const o = []; f.forEach((a, j) => { const b = f[(j + 1) % f.length], da = (a[pi][k] - lim) * s, db = (b[pi][k] - lim) * s; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) o.push(mix(a, b, da / (da - db))); }); f = o; if (f.length < 3) break; }
    if (f.length < 3) continue; for (const v of f) v.forEach((q, j) => out[A[j][0]].push(...q)); for (let j = 1; j < f.length - 1; j++) idx.push(n, n + j, n + j + 1); n += f.length;
  }
  if (!n) return null; const q = new THREE.BufferGeometry(); for (const [k, a] of A) q.setAttribute(k, new THREE.BufferAttribute(new Float32Array(out[k]), a.itemSize)); q.setIndex(idx); q.computeBoundingSphere(); return q;
}
/** the ground of a rectangle of a level, still where it lies in the level */
export function floorOf(L, r) { const b = createGround().build(L), geos = []; for (const m of [...b.group.children]) { const g = cut(m, r); if (g) { geos.push(g); m.geometry = g; } else m.removeFromParent(); } return { group: b.group, dispose() { b.dispose(); geos.forEach(g => g.dispose()); } }; }
export const isGround = mat => /cwh-ground-/.test(mat.customProgramCacheKey?.() || ''), wrap = () => ({ glow: 'emissive' });
const piece = (name, make, density) => still('ground/' + name, () => { const [L, r] = make(), b = floorOf(L, r); b.group.position.set(-(r.x0 + r.x1) / 2, 0, -(r.z0 + r.z1) / 2); return b; }, { density, warm: 0, more: { wrap } });
const all = L => ({ x0: -6, x1: L.W + 6, z0: Math.min(...L.bands.map(b => b.z0)) - 3, z1: Math.max(...L.bands.map(b => b.z1)) + 3 });
/** a length of street without a passage mouth in the way if there is one */
const length = L => { const b = L.bands.find(q => q.street), m = (b.mouths || []).map(q => q[0]); let x = 8, far = -1; for (let c = 7; c < L.W - 7; c += .5) { const d = Math.min(...m.map(v => Math.abs(v - c)), 9); if (d > far) { far = d; x = c; } } return { x0: x - 6, x1: x + 6, z0: b.z0, z1: b.z1 }; };
const channel = () => { for (let d = 0; d < 6; d++) for (let s = 1; s <= 16; s++) { const L = generateLevel(d, s * 7919 + 1), p = L.axis !== 'W' && L.floors.find(f => f.kind === 'pit'); if (p) return [L, { x0: p.x0 - (W(p) > D(p) ? 0 : 1.2), x1: p.x1 + (W(p) > D(p) ? 0 : 1.2), z0: p.z0 - 1.2, z1: p.z1 + 1.2 }]; } };
/** the usual colour of a surface: the middle one of all its corners in the first district that has it */
function tintOf(id) { for (let d = 0; d < 6; d++) { const b = createGround().build(levelOf(d)), g = b.group.children.find(isSurface).geometry.attributes, c = []; for (let i = 0; i < g.aG.count; i++) if (g.aG.getX(i) === id && g.aG.getZ(i) < .1 && Math.abs(g.position.getY(i) + .034) > .001) c.push([g.color.getX(i), g.color.getY(i), g.color.getZ(i)]); b.dispose(); c.sort((a, b) => a[1] - b[1]); if (c.length > 12) return c[c.length >> 1]; } return [.2, .19, .18]; }
function tile(id) {
  const ta = tintOf(id), t = createGround(); t.preload(); const s = t.build(levelOf(0)), mat = s.group.children.find(isSurface).material; s.dispose();
  const g = new THREE.PlaneGeometry(16, 16, 8, 8).rotateX(-Math.PI / 2), n = g.attributes.position.count, fill = (k, v) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => v).flat()), v.length)), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < n; i++) uv.setXY(i, (p.getX(i) + 8) / 16, (p.getZ(i) + 8) / 16);
  fill('color', ta); fill('aG', [id, id, 0, 0]); fill('aW', [0, 0, 1]); fill('aC', ta); const group = new THREE.Group(), m = new THREE.Mesh(g, mat); m.name = SURFACES[id]; group.add(m); return { group, dispose: () => g.dispose() };
}
export const ground = () => [
  ...LEVELS.map((def, d) => piece(def.theme, () => { const L = levelOf(d); return [L, all(L)]; }, 40)), ...LEVELS.map((def, d) => piece('street_' + def.theme, () => { const L = levelOf(d); return [L, length(L)]; }, 90)),
  piece('open_channel', channel, 120), ...SURFACES.map((n, id) => still('ground/tile_' + n, () => tile(id), { density: 64, warm: 0, more: { wrap } }))];
