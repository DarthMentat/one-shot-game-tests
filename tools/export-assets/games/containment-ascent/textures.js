// The painted textures, collected from the materials: floor and trim sheet of each level, the sheet of signs and stains, the grime mask of the props, the fluid splats.
import { createEnv } from '@game/env'; import { createFx } from '@game/fx'; import { LEVELS } from '@game/shared';
const uniformOf = (mat, name) => { const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; mat.onBeforeCompile(sh, null); return sh.uniforms[name]?.value; };
const ORM = [null, 'roughness', 'metalness'];
export const textures = THREE => {
  const out = [], room = { id: 0, kind: 'mid', x0: -4, z0: -4, x1: 4, z1: 4, y: 0, cx: 0, cz: 0, seed: 5, holes: { N: [], S: [], W: [], E: [] } }; let sheet = null;
  LEVELS.forEach((def, index) => {
    const e = createEnv().build({ def, index, rooms: [room], corridors: [], stairwell: { axis: 'x', x0: -300, x1: -294, z0: -300, z1: -297, ya: 3, yb: 0, door: -1 }, doors: [], walls: [], decor: [{ id: 3, kind: 'stain', x: 0, z: 0, y: 0, rot: 0, s: 1, seed: 7, room: 0, wall: false }], hazards: [], lamps: [] }), seen = new Set(), id = `${def.label}_${def.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    e.group.traverse(o => { const m = o.material; if (!m?.map || seen.has(m)) return; seen.add(m); if (!m.normalMap) { sheet ||= m.map; return; } const n = `levels/${id}/${seen.size === 1 ? 'floor' : 'trim'}`; out.push({ texture: m.map, name: n }, { texture: m.normalMap, name: n + '_normal' }, { texture: m.roughnessMap, name: n, channels: ORM }); });
  });
  if (sheet) out.push({ texture: Object.assign(sheet.clone(), { flipY: true }), name: 'signs_and_stains' }); // painted top row first, so that the writing is upright in the picture
  const scene = new THREE.Scene(), fx = createFx(scene, { flash() {} }), splats = uniformOf(fx.group.children[0].material, 'tS'); if (splats) out.push({ texture: splats, name: 'fluid_splats', channels: Object.assign([null, null, null, 'height'], { keep: true }) });
  return out;
};
export const textureNames = { uGrime: { name: 'prop_wear', channels: ['grime', 'scratches', 'rust', 'moss'] }, map: null, normalMap: null, roughnessMap: null, metalnessMap: null, tS: null };
