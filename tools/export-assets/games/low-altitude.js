// LOW ALTITUDE: what there is to export and how each thing is brought to life.
import { uniforms } from '@game/shared'; import { loadRefined } from '@game/refined'; import { models } from './low-altitude/models.js'; import { maps } from './low-altitude/maps.js'; import { sounds } from './low-altitude/sounds.js';
export default { title: 'LOW ALTITUDE', uniforms, density: 160, metresPerUnit: 5, async models() { await loadRefined(); return models(); }, sounds, async maps() { await loadRefined(); return maps(); } };
