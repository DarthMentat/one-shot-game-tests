// The battlefield's ground, roads, slabs, railways and water. createTerrain(R, models) -> { build(L) -> view }. Materials and noise textures are made once; per battlefield only maps and geometry change.
import { THREE, patchLit, uniforms, SURF, clamp, RNG } from './shared.js';
import { noiseTextures, digitTexture, levelMaps } from './terrain_tex.js';
import { PAL } from './terrain_pal.js';
import { GROUND, DECK, TAIL } from './terrain_glsl.js';
import { createScatter } from './terrain_scatter.js';
import { createWater } from './terrain_water.js';
import { buildRoads, flipped } from './terrain_roads.js';

const G = 281, H0 = 140, NC = 8, CELL = 35, RINGS = [0, 1.5, 4, 8, 14, 24, 40, 70, 130];

export function createTerrain(R) {
  const n = noiseTextures(), tx = { tN: { value: n.tN }, tG: { value: n.tG }, uCov: { value: new THREE.Vector4() }, uLine: { value: new THREE.Color() }, uFar: { value: 0 } };
  const cols = () => Array.from({ length: 10 }, () => new THREE.Color()), GU = { ...tx, tW0: { value: null }, tW1: { value: null }, tW2: { value: null }, tH: { value: null }, uPa: { value: cols() }, uPb: { value: cols() }, uTer: { value: new THREE.Vector4() }, uTer2: { value: new THREE.Vector4() } };
  const C = () => ({ value: new THREE.Color() }), DU = { ...tx, tDig: { value: digitTexture() }, uCa: C(), uCb: C(), uAa: C(), uAb: C(), uDa: C(), uDb: C(), uMa: C(), uMb: C(), uRa: C(), uRb: C() };
  const hooks = { rough: 'roughnessFactor=gR; ', normal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);', tail: TAIL };
  const ground = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff }), { ...hooks, key: 'ground', uniforms: GU, vpars: 'varying vec3 vNw;', vert: 'vNw=normal;', frag: GROUND, color: 'diffuseColor.rgb=groundColor();' });
  const dk = { ...hooks, uniforms: DU, vpars: 'attribute vec4 aR,aK; varying vec4 vR,vK; varying vec3 vNw;', vert: 'vNw=normal; vR=aR; vK=aK;', frag: DECK };
  const road = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { ...dk, key: 'road', color: 'diffuseColor.rgb=deckColor(); diffuseColor.a=clamp(gA,0.,1.);' });
  const slab = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff }), { ...dk, key: 'slab', color: 'diffuseColor.rgb=deckColor();' });
  for (const m of [ground, road, slab]) { const f = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { f(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gM;'); }; }
  const water = createWater(R, tx), scatter = createScatter(); let current = null;

  function build(L) {
    if (current) current.dispose(); // only one battlefield at a time: the water and the uniforms are shared
    const t0 = performance.now(), D = L.def, P = PAL[D.theme], h = L.hgt, wy = L.waterY, group = new THREE.Group(), geos = []; group.name = 'terrain';
    for (let i = 0; i < 10; i++) { GU.uPa.value[i].set(P.a[i]); GU.uPb.value[i].set(P.b[i]); }
    GU.uTer.value.set(P.strata[0], P.strata[1], P.steep, P.ripple); GU.uTer2.value.set(D.theme === 'snow' ? 1 : 0, D.theme === 'desert' ? 1 : 0, { flood: .8, port: .35, city: .5, sea: .5, terminus: .35 }[D.theme] || 0, 0); { const c = new THREE.Color(P.cover[0]); tx.uCov.value.set(c.r, c.g, c.b, P.cover[1]); } tx.uLine.value.set(P.line); tx.uFar.value = D.theme === 'sea' ? 1 : 0;
    const set = (k, i) => { DU['u' + k + 'a'].value.set(P.a[i]); DU['u' + k + 'b'].value.set(P.b[i]); }; set('C', SURF.concrete); set('A', SURF.asphalt); set('D', SURF.dirt); set('M', SURF.metal); set('R', SURF.rubble); DU.uRa.value.lerp(DU.uCa.value, .5); uniforms.uRock.value.set(P.rock);
    const maps = levelMaps(L); for (const k of ['tW0', 'tW1', 'tW2', 'tH']) GU[k].value = maps[k]; uniforms.uWaterY.value = wy ?? -99;

    // heights -> normals -> 8 x 8 chunks
    const nor = new Float32Array(G * G * 3); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const o = i + j * G, x = (h[o - (i ? 1 : 0)] - h[o + (i < G - 1 ? 1 : 0)]) * (i && i < G - 1 ? .5 : 1), z = (h[o - (j ? G : 0)] - h[o + (j < G - 1 ? G : 0)]) * (j && j < G - 1 ? .5 : 1), l = 1 / Math.sqrt(x * x + z * z + 1); nor[o * 3] = x * l; nor[o * 3 + 1] = l; nor[o * 3 + 2] = z * l; }
    const V = CELL + 1, add = (g, m, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); geos.push(g); return o; };
    for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) { const p = new Float32Array(V * V * 3), q = new Float32Array(V * V * 3); let k = 0; for (let j = 0; j < V; j++) for (let i = 0; i < V; i++, k += 3) { const x = ci * CELL + i, z = cj * CELL + j, o = x + z * G; p[k] = x - H0; p[k + 1] = h[o]; p[k + 2] = z - H0; q[k] = nor[o * 3]; q[k + 1] = nor[o * 3 + 1]; q[k + 2] = nor[o * 3 + 2]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); const idx = new Uint16Array(CELL * CELL * 6); k = 0; for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) { const a = i + j * V; if (flipped(h, ci * CELL + i + (cj * CELL + j) * G)) { idx[k++] = a; idx[k++] = a + V; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = a + V; idx[k++] = a + V + 1; } else { idx[k++] = a; idx[k++] = a + V + 1; idx[k++] = a + 1; idx[k++] = a; idx[k++] = a + V; idx[k++] = a + V + 1; } }
      g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); add(g, ground, true); }

    // the land goes on beyond the grid and sinks into darkness (or under the open sea)
    const N = L.noise, NR = RINGS.length; for (let s = 0; s < 4; s++) for (let part = 0; part < 4; part++) { const M = 71, p = new Float32Array(M * NR * 3), id = []; for (let a = 0; a < M; a++) for (let r = 0; r < NR; r++) { const e = part * 70 + a, i = s === 0 ? e : s === 1 ? 280 : s === 2 ? 280 - e : 0, j = s === 0 ? 0 : s === 1 ? e : s === 2 ? 280 : 280 - e, k = 1 + RINGS[r] / H0, x = (i - H0) * k, z = (j - H0) * k, h0 = h[i + j * G], f = clamp(RINGS[r] / 24, 0, 1), y = wy != null && h0 < wy ? h0 + (Math.min(h0, wy - 2.5) - h0) * f : h0 + (N.fbm(x * .06 + 9, z * .06 - 4, 3) - .5) * 5 * f * (h0 > 3 ? 1.6 : wy != null ? Math.min(1, h0 - wy) : 1), o = (a * NR + r) * 3; p[o] = x; p[o + 1] = wy != null && h0 >= wy ? Math.max(y, wy + .05) : y; p[o + 2] = z; if (a < M - 1 && r < NR - 1) { const q = a * NR + r; id.push(q, q + NR, q + 1, q + 1, q + NR, q + NR + 1); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); if (g.attributes.normal.getY(40) < 0) { for (let i = 0; i < id.length; i += 3) { const t = id[i]; id[i] = id[i + 1]; id[i + 1] = t; } g.setIndex(id); g.computeVertexNormals(); } g.computeBoundingSphere(); add(g, ground, false); }

    const T = { h, nor, at: L.h }, rd = buildRoads(L, T); if (rd.flat) add(rd.flat, road, false).renderOrder = -20; if (rd.solid) add(rd.solid, slab, false);
    const sc = scatter.build(L, P, nor, rd.paths); group.add(sc.group);
    if (wy != null) { water.set(L, P, maps); group.add(water.mesh); R.hideInRefl.push(water.mesh); R.waterY = wy; } else { water.clear(); R.waterY = null; }
    group.updateMatrixWorld(true); R.scene.add(group); const ms = performance.now() - t0; let dead = false;
    return current = {
      group, buildMs: ms,
      /** rotor wash, splashes: pushes the water down in a circle */
      disturb: (x, z, strength, radius) => water.disturb(x, z, strength, radius),
      /** a moving hull or a low aircraft: call every frame with its position and direction of travel */
      wake: (x, z, dx, dz, strength) => water.wake(x, z, dx, dz, strength),
      update(dt, t, sim) { if (wy != null) water.update(dt, sim); },
      dispose() { if (dead) return; dead = true; current = null; R.scene.remove(group); if (wy != null) { group.remove(water.mesh); const i = R.hideInRefl.indexOf(water.mesh); if (i >= 0) R.hideInRefl.splice(i, 1); water.clear(); } R.waterY = null; uniforms.uWaterY.value = -99; sc.dispose(); for (const g of geos) g.dispose(); for (const k of ['tW0', 'tW1', 'tW2', 'tH']) maps[k].dispose(); },
    };
  }
  return { build };
}
