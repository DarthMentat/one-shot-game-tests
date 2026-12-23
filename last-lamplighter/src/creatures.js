// What lives in the dark: Watchers, Skitterers, Hollows. They are born of darkness, shy of light, and only ever withdraw.
import { createShreds, createGloom } from './creatures_kit.js'; import { createWatchers } from './creatures_watcher.js'; import { createSkitters } from './creatures_skitter.js'; import { createHollows } from './creatures_hollow.js';

export function createCreatures(scene) {
  const shreds = createShreds(scene), gloom = createGloom(scene), watchers = createWatchers(scene, shreds), skitters = createSkitters(scene, shreds), hollows = createHollows(scene, shreds), parts = [watchers, skitters, hollows]; let warm = 0;
  /** the first frames draw one of each kind, dissolved to nothing, so that no shader is compiled in the middle of a chase */
  function compile(m) {
    warm++; const w = watchers.pool[0], h = hollows.pool[0], s = skitters.mesh;
    if (!w.w) { w.mesh.visible = true; w.U.uW.value.x = 1.1; w.mesh.position.set(m.x, m.y, m.z); } if (!h.h) { h.mesh.visible = true; h.U.uB.value.y = 1.1; h.mesh.position.set(m.x, m.y, m.z); }
    if (!s.visible) { s.visible = true; s.count = 1; s.geometry.attributes.iA.setXYZW(0, 0, 0, 0, 1.1); s.geometry.attributes.iA.needsUpdate = true; s.boundingSphere.center.set(m.x, m.y, m.z); s.boundingSphere.radius = 2; }
    if (!shreds.mesh.visible) shreds.add(m.x, m.y, m.z, 0, 0, 0, .001, .05);
  }
  return {
    update(dt, t, sim) { gloom.begin(); for (const p of parts) p.update(dt, t, sim, gloom); if (warm < 3) compile(sim.man); else if (warm === 3) { warm++; for (const q of [watchers.pool[0], hollows.pool[0]]) if (!(q.w || q.h)) q.mesh.visible = false; } shreds.update(dt, t); gloom.end(); },
    clear() { for (const p of parts) p.clear(); shreds.clear(); gloom.begin(); gloom.end(); },
  };
}
