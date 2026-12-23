// CAT'S WAY HOME: what there is to export and how each thing is brought to life.
import { uniforms } from '@game/shared'; import { cats } from './cats-way-home/cats.js'; import { animals } from './cats-way-home/animals.js'; import { people } from './cats-way-home/people.js'; import { traffic } from './cats-way-home/traffic.js';
import { props } from './cats-way-home/props.js'; import { gear } from './cats-way-home/gear.js'; import { city } from './cats-way-home/city.js'; import { ground, SURFACES } from './cats-way-home/ground.js'; import { sounds } from './cats-way-home/sounds.js'; import { maps } from './cats-way-home/maps.js';
export default { title: "CAT'S WAY HOME", uniforms, density: 256, metresPerUnit: .648, async models() { return [...cats(), ...people(), ...animals(), ...traffic(), ...props(), ...gear(), ...city(), ...ground()]; }, sounds, maps, textureNames: {
  map: t => ({ name: t.isCanvasTexture ? 'ground_decals' : 'city', topDown: true }), normalMap: { name: 'city_relief', topDown: true, normal: [0, 1, -1], channels: [null, null, 'roughness'] }, uNz: 'noise', uGrime: { name: 'props', channels: ['grime', 'scratches', 'rust', 'wood_grain'] },
  tA: { name: 'ground', layers: SURFACES, channels: ['tone', 'warmth', 'height', 'roughness'] }, tN: { name: 'ground_normal', layers: SURFACES, normal: [0, 1] },
} };
