// IRON EXODUS: what there is to export and how each thing is brought to life.
import { uniforms } from '@game/shared'; import { createFx } from '@game/fx';
import { mech } from './iron-exodus/mech.js'; import { machines } from './iron-exodus/machines.js';
import { props } from './iron-exodus/props.js'; import { gear } from './iron-exodus/gear.js'; import { fx } from './iron-exodus/fx.js'; import { city } from './iron-exodus/city.js'; import { ground } from './iron-exodus/ground.js'; import { sounds } from './iron-exodus/sounds.js'; import { maps } from './iron-exodus/maps.js';
const GROUND = ['asphalt', 'concrete_slabs', 'flagstones', 'plaza_paving', 'granite', 'dirt'];
export default { title: 'IRON EXODUS', uniforms, density: 400, metresPerUnit: 3.6, async models() { return [...mech(), ...machines(), ...props(), ...gear(), ...fx(), ...city(), ...ground()]; }, sounds, maps,
  textures(THREE) { // the marks of the effects are drawn only in fights: ask their material
    const out = []; const s = new THREE.Scene(); createFx(s, { flash() {} }); s.traverse(m => { if (!m.material?.isMeshStandardMaterial || !m.material.polygonOffset) return; const sh = { uniforms: {}, vertexShader: '', fragmentShader: '' }; m.material.onBeforeCompile(sh); if (sh.uniforms.tS) out.push({ texture: sh.uniforms.tS.value, name: 'impact_marks', normal: [0, 1], channels: [null, null, null, 'height'] }); }); return out;
  },
  textureNames: {
    map: t => t.isCanvasTexture ? { name: 'ground_decals', topDown: true } : { name: 'city', topDown: true }, normalMap: { name: 'city_relief', topDown: true, normal: [0, 1, -1], channels: [] }, roughnessMap: { name: 'city_surface', topDown: true, channels: [null, 'roughness'] }, uNz: null, uGrime: { name: 'machines', channels: ['grime', 'scratches', 'rust'] },
    tA: { name: 'ground', layers: GROUND }, tN: { name: 'ground_relief', layers: GROUND, normal: [0, 1], channels: [null, null, 'roughness', 'height'] },
  },
};
