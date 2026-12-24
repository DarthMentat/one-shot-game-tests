// Rebuilds a map of the dump in three.js: const map = await loadMap(url of maps/<name>.json, url of the game's folder). Written to be copied into other projects.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

/**
 * options: layers (Set of the layers wanted, default all), lights (how many point lights, default 12), onProgress(done, total),
 *   lod1From (distance from the camera at which the simple version of a model takes over, for models that have one; 0 = always the simple one, default never)
 * returns { group, data, mixers, lights, layers: { name: Group }, missing: [files that are not in the dump], update(dt) }
 */
export async function loadMap(url, base, { layers = null, lights = 12, lod1From = Infinity, onProgress = () => { } } = {}) {
  const res = await fetch(url); if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = await res.json(), loader = new GLTFLoader(), group = new THREE.Group(), missing = [], mixers = [], byLayer = {};
  const layer = n => { if (!byLayer[n]) { byLayer[n] = new THREE.Group(); byLayer[n].name = n; group.add(byLayer[n]); } return byLayer[n]; };
  group.name = data.name;
  const placed = data.placements.filter(p => p.file && (!layers || layers.has(p.layer)));
  // which files a placement needs: [near, far], or only one of them
  const levels = p => !p.lod1 || lod1From === Infinity ? [p.file] : lod1From <= 0 ? [p.lod1] : [p.file, p.lod1], loose = !layers || layers.has('scatter') ? data.extra?.scatter || [] : [];
  const files = [...new Set([...data.static.map(s => s.file), ...placed.flatMap(levels), ...loose.map(s => s.file)])], models = new Map();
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
    const found = levels(p).map(f => models.get(f)).filter(Boolean); if (!found.length) continue;
    const pivot = new THREE.Group(), at = Math.random(); // the pivot keeps whatever transform the model's own root has
    const parts = found.map(g => {
      const o = clone(g.scene), c = p.clip && g.animations.find(a => a.name === p.clip); shade(o);
      if (c) { const m = new THREE.AnimationMixer(o); m.clipAction(c).play(); m.setTime(at * c.duration); mixers.push(m); }
      return o;
    });
    if (parts.length > 1) { const lod = new THREE.LOD(); lod.addLevel(parts[0], 0); lod.addLevel(parts[1], lod1From, .05); pivot.add(lod); } else pivot.add(parts[0]);
    pivot.name = `${p.kind} ${p.id ?? ''}`; pivot.userData = p;
    pivot.position.fromArray(p.position); pivot.rotation.set(...p.rotation); pivot.scale.fromArray(p.scale); layer(p.layer).add(pivot);
  }
  // loose stones, grass and the like: thousands of copies of a few small models, drawn as instances
  for (const s of loose) {
    const g = models.get(s.file), n = 13, d = s.data; if (!g) continue; g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => {
      if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, o.material, s.count), M = new THREE.Matrix4(), C = new THREE.Color();
      for (let i = 0, k = 0; i < s.count; i++, k += n) { m.setMatrixAt(i, M.compose(new THREE.Vector3(d[k], d[k + 1], d[k + 2]), new THREE.Quaternion(d[k + 3], d[k + 4], d[k + 5], d[k + 6]), new THREE.Vector3(d[k + 7], d[k + 8], d[k + 9])).multiply(o.matrixWorld)); m.setColorAt(i, C.setRGB(d[k + 10], d[k + 11], d[k + 12])); }
      m.receiveShadow = true; layer('scatter').add(m);
    });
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
