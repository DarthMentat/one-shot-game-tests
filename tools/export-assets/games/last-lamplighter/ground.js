// The ground: the whole floor of one level of every district, and a flat 16 x 16 tile of every surface.
import * as THREE from 'three'; import { createGround } from '@game/ground'; import { Surface, MAT } from '@game/ground_mesh'; import { generateLevel } from '@game/levelgen'; import { LEVELS } from '@game/shared'; import { still } from '../_util.js';
export const SURFACES = ['setts', 'cobbles', 'fan_setts', 'slabs', 'flagstones', 'bricks', 'planks', 'dirt', 'lawn', 'gravel', 'pale_paving', 'tiles', 'iron_plates', 'ballast'];
const levels = new Map(), levelOf = d => { if (!levels.has(d)) { let L; for (let s = 1; s < 40; s++) { L = generateLevel(d, s * 7919 + 1); if (L.axis !== 'W') break; } levels.set(d, L); } return levels.get(d); };
/** the soil under the houses: big, dark and never seen */
export function trim(mesh, W, turned = false, margin = 8) { const g = mesh.geometry, p = g.attributes.position, a = g.attributes.aG, I = g.index.array, o = []; for (let i = 0; i < I.length; i += 3) { const [q, r, s] = [I[i], I[i + 1], I[i + 2]]; if (a.getX(q) === 7 && Math.abs((p.getY(q) % 1.32) + .034) < .002 || a.getX(q) === 7 && Math.abs((p.getY(q) + .034) % 1.32) < .002) continue; const A = turned ? 'getZ' : 'getX', x = (p[A](q) + p[A](r) + p[A](s)) / 3; if (x < -margin || x > W + margin) continue; o.push(q, r, s); } g.setIndex(o); }
/** the usual colour of a surface in a district: the middle one of all its corners */
function tintOf(mesh, id) { const g = mesh.geometry.attributes, c = []; for (let i = 0; i < g.aG.count; i++) if (g.aG.getX(i) === id && g.aG.getZ(i) < .1 && g.position.getY(i) % 1.32 > -.03) c.push([g.color.getX(i), g.color.getY(i), g.color.getZ(i)]); c.sort((a, b) => a[1] - b[1]); return c.length > 20 ? c[c.length >> 1] : null; }
const wrap = () => ({ glow: 'emissive' });
export function ground() {
  const out = LEVELS.map((D, d) => still(`ground/${D.theme}`, () => { const L = levelOf(d), b = createGround().build(L); b.group.children.forEach(m => { if (m.material === MAT.surface) trim(m, L.W); }); const z = [L.bands[0].z1, L.bands[2].z0]; b.group.position.set(-L.W / 2, 0, -(z[0] + z[1]) / 2); b.group.children.forEach(m => m.updateMatrix()); return b; }, { density: 40, warm: 0, more: { wrap } }));
  SURFACES.forEach((n, id) => out.push(still(`ground/tile_${n}`, () => {
    let ta = [.2, .19, .18]; for (let d = 0; d < LEVELS.length; d++) { const b = createGround().build(levelOf(d)), t = tintOf(b.group.children.find(m => m.material === MAT.surface), id); b.dispose(); if (t) { ta = t; break; } }
    createGround().preload(); const S = new Surface(); S.floor(-8, -8, 8, 8, { a: id, ta, sx: 16, ox: -8, oz: -8 }); const m = new THREE.Mesh(S.build(), MAT.surface), group = new THREE.Group(); m.name = n; group.add(m); return { group, dispose() { m.geometry.dispose(); } };
  }, { density: 64, warm: 0, more: { wrap } }))); return out;
}
