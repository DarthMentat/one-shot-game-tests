// THE LAST LAMPLIGHTER: what there is to export and how each thing is brought to life.
import { uniforms } from '@game/shared'; import { man } from './last-lamplighter/man.js'; import { creatures } from './last-lamplighter/creatures.js'; import { animals } from './last-lamplighter/animals.js'; import { people } from './last-lamplighter/people.js'; import { traffic } from './last-lamplighter/traffic.js';
import { sounds } from './last-lamplighter/sounds.js';
import { props } from './last-lamplighter/props.js';
import { machines } from './last-lamplighter/machines.js'; import { town } from './last-lamplighter/town.js'; import { gear } from './last-lamplighter/gear.js'; import { maps } from './last-lamplighter/maps.js'; import { ground, SURFACES } from './last-lamplighter/ground.js';
const PIC = { topDown: true, normal: null, channels: ['tone', 'roughness', 'glow'] }; // drawn layers: light in blue instead of a normal
export default { title: 'THE LAST LAMPLIGHTER', uniforms, density: 256, metresPerUnit: .648, async models() { return [...man(), ...people(), ...creatures(), ...animals(), ...traffic(), ...props(), ...machines(), ...gear(), ...town(), ...ground()]; }, sounds, maps, textureNames: {
  map: t => t.isCanvasTexture ? 'ground_decals' : 'city', normalMap: { name: 'city', normal: [0, 1], channels: [null, null, 'roughness'] }, uNz: 'noise',
  tA: { name: 'ground', layers: SURFACES, channels: ['tone', 'warmth', 'height', 'roughness'] }, tN: { name: 'ground_normal', layers: SURFACES, normal: [0, 1] },
  uTexA: { name: 'landmarks', layers: ['plain', 'brick', 'ashlar', 'rubble', 'slate', 'lead', 'plank', 'stucco', 'plate', 'leaf', 'windows', 'signs', 'clock', 'crest'], channels: ['tone', 'roughness', null, null], normal: [2, 3], by: { windows: PIC, signs: PIC, clock: PIC, crest: { ...PIC, channels: ['tone'] } } },
} };
