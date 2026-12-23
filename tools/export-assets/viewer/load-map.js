// Rebuilds a map of the dump in three.js: const map = await loadMap(url of maps/<name>.json, url of the game's folder). Written to be copied into other projects.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

/**
 * options: layers (Set of the layers wanted, default all), lights (how many point lights, default 12), onProgress(done, total)
 * returns { group, data, mixers, lights, layers: { name: Group }, missing: [files that are not in the dump], update(dt) }
 */
export async function loadMap(url, base, { layers = null, lights = 12, onProgress = () => { } } = {}) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = await res.json(), loader = new GLTFLoader(), group = new THREE.Group(), missing = [], mixers = [], byLayer = {};
  const layer = n => { if (!byLayer[n]) { byLayer[n] = new THREE.Group(); byLayer[n].name = n; group.add(byLayer[n]); } return byLayer[n]; };
  group.name = data.name;
  const placed = data.placements.filter(p => p.file && (!layers || layers.has(p.layer)));
  const files = [...new Set([...data.static.map(s => s.file), ...placed.map(p => p.file)])], models = new Map();
  let done = 0, next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < files.length) {
      const f = files[next++];
      try { models.set(f, await loader.loadAsync(base + '/' + f)); } catch { missing.push(f); }
      onProgress(++done, files.length);
    }
  }));
  const shade = o => o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
  for (const s of data.static) { const g = models.get(s.file); if (g) { shade(g.scene); layer('static').add(g.scene); } }
  for (const p of placed) {
    const g = models.get(p.file); if (!g) continue;
    const o = clone(g.scene), pivot = new THREE.Group(); // the pivot keeps whatever transform the model's own root has
    pivot.name = `${p.kind} ${p.id ?? ''}`; pivot.userData = p; pivot.add(o);
    pivot.position.fromArray(p.position); pivot.rotation.set(...p.rotation); pivot.scale.fromArray(p.scale);
    shade(o); layer(p.layer).add(pivot);
    const c = p.clip && g.animations.find(a => a.name === p.clip);
    if (c) { const m = new THREE.AnimationMixer(o); m.clipAction(c).play(); m.setTime(Math.random() * c.duration); mixers.push(m); }
  }
  // the lamps of the map: only the nearest few are real lights at any moment (see update)
  const lit = Array.from({ length: Math.min(lights, data.lights.length) }, () => { const l = new THREE.PointLight(); group.add(l); return l; });
  const update = (dt, focus) => {
    for (const m of mixers) m.update(dt);
    if (!focus) return;
    const near = data.lights.map(l => [Math.hypot(l.position[0] - focus.x, l.position[2] - focus.z), l]).sort((a, b) => a[0] - b[0]);
    lit.forEach((l, i) => { const q = near[i][1]; l.position.fromArray(q.position); l.color.set(q.color); l.intensity = q.intensity; l.distance = q.range; });
  };
  return { group, data, mixers, lights: lit, layers: byLayer, missing, update };
}
