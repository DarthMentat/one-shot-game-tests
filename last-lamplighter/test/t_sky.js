// The view from the summit: S.dawn(k) runs the simulation on until the morning is that far and holds it there; S.view(k) puts the camera where main.js has it at that moment.
import { stage } from './stage.js'; import { createSky } from '../src/sky.js'; import { createLandmarks } from '../src/landmarks.js'; import { createCity } from '../src/city.js';
stage({ district: 6, seed: 7, restore: 0, warm: 1, sky: createSky, landmarks: createLandmarks, city: createCity, ...(window.OPTS || {}) });
const S = window.S, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** k 0..1 = moment of the dawn, null = the night before. cam: false = keep the usual play camera */
S.dawn = (k, seed = 7, cam = true) => {
  const z = k == null ? 1 : 1.3 + .35 * sm(0, .8, k), d = 4.5 * sm(.1, .8, k ?? 0); S.go({ seed, restore: 1, warm: 0, freeze: true, zoom: cam ? 1 / z : 1, look: s => { const W = s.level.axis === 'W', m = s.level.finale; return { x: m.x - (cam ? W ? d : d * .4 : 0), y: s.level.tower.y, z: m.z + 1.5 - (cam ? W ? d * .4 : d : 0) }; } });
  if (k != null) for (let i = 0; i < 60 * 60 && S.sim.dawn < k; i++) { S.sim.step(1 / 60); S.sim.events.length = 0; } return S.sim.dawn;
};
