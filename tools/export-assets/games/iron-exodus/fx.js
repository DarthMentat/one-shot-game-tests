// Pickups, wrecks of destroyed machines and flying debris: the solid things of the effects module, each cut out of its shared mesh.
import { createFx } from '@game/fx'; import { THREE, still } from '../_util.js';
const { sin, PI } = Math, ITEM = ['salvage_gear', 'salvage_plates', 'energy_cell', 'repair_kit', 'security_module'], WRECK = ['hull_chunk', 'machine_leg', 'cannon', 'rotor_shroud', 'commander_hull_slab', 'carrier_carapace'], DEBRIS = ['armour_plate', 'gear_wheel', 'hydraulic_limb', 'barrel_part', 'machine_block', 'shard', 'girder', 'cable_end', 'shell_casing', 'stone', 'barrier_plank'];
const lin = h => new THREE.Color(h).toArray(), OLIVE = lin(0x5a5d3e), STEEL = lin(0x565e66), STONE = lin(0x85878a), YELLOW = lin(0x94722f); // the game's own paints
/** set 0 debris, 1 wrecks, 2 pickups, in the order fx.js makes them */
const meshes = () => { const s = new THREE.Scene(); createFx(s, { flash() {} }); const L = []; s.traverse(o => { if (o.isInstancedMesh && o.geometry.attributes.iVar) L.push(o); }); return L; };
function piece(set, v, heat, tint) {
  const src = meshes()[set], G = src.geometry, A = G.attributes, I = []; for (let i = 0; i < A.aVar.count; i++) if (Math.abs(A.aVar.getX(i) - v) < .5) I.push(i);
  const g = new THREE.BufferGeometry(); for (const k in A) if (k !== 'iVar') { const a = A[k], n = a.itemSize, d = new Float32Array(I.length * n); I.forEach((q, j) => { for (let c = 0; c < n; c++) d[j * n + c] = a.getComponent(q, c); }); g.setAttribute(k, new THREE.BufferAttribute(d, n)); }
  g.setAttribute('iVar', new THREE.InstancedBufferAttribute(new Float32Array([v, heat]), 2)); const m = new THREE.InstancedMesh(g, src.material, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color().setRGB(...tint)); m.name = 'part'; const node = new THREE.Group(), group = new THREE.Group(); node.add(m); group.add(node); return { group, node };
}
export function fx() {
  const L = [], TILT = [-.15, .45, .38, -.2, -.2], SCALE = [1.12, 1.12, 1.05, 1.12, 1.12], UP = [.28, .28, .36, .42, .28];
  ITEM.forEach((n, v) => { const spin = v === 3 ? null : v === 0 ? 2.2 : 1.4, set = (t, b) => { const o = b.node; o.position.y = UP[v] + sin(t * 2.6) * .04; o.rotation.set(TILT[v], spin ? t * spin : PI / 4 + sin(t * 1.3) * .75, 0, 'YXZ'); o.scale.setScalar(SCALE[v]); }; L.push(still('pickups/' + n, () => piece(2, v, .15, [1, 1, 1]), { density: 1100, set, clips: [{ name: 'hover', dur: spin ? 2 * PI / spin : 2 * PI / 1.3, loop: true, blend: .3, set }] })); });
  WRECK.forEach((n, v) => { L.push(still('wrecks/' + n, () => piece(1, v, 0, OLIVE), { density: v > 3 ? 420 : 560 }), still('wrecks/' + n + '_glowing', () => piece(1, v, 1, OLIVE), { density: v > 3 ? 420 : 560 })); });
  DEBRIS.forEach((n, v) => L.push(still('debris/' + n, () => piece(0, v, 0, v === 9 ? STONE : v === 10 ? YELLOW : STEEL), { density: 300 })));
  return L;
}
