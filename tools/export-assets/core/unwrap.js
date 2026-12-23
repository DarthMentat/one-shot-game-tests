// Gives every surface of a model its own place in one texture (xatlas).
import * as watlas from 'watlas';
let ready = null; const init = () => ready ||= watlas.Initialize();

/** merges the vertices of a triangle soup that are alike in every respect. extra: more Float32Array xyz per vertex (deformed positions...) */
export function weld(soup, extra = []) {
  const n = soup.attributes.position.count, cols = []; for (const k in soup.attributes) { const a = soup.attributes[k], u = new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength), s = a.array.BYTES_PER_ELEMENT * a.itemSize; cols.push([u, s]); } for (const e of extra) cols.push([new Uint8Array(e.buffer, e.byteOffset, e.byteLength), 12]);
  const w = Math.ceil(cols.reduce((s, c) => s + c[1], 0) / 4), K = new Uint8Array(n * w * 4); let o = 0; for (const [u, s] of cols) { for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) K[i * w * 4 + o + j] = u[i * s + j]; o += s; } const Q = new Uint32Array(K.buffer);
  const size = 1 << Math.ceil(Math.log2(n * 2 + 2)), tab = new Int32Array(size).fill(-1), index = new Uint32Array(n), ids = []; for (let i = 0; i < n; i++) { let h = 2166136261; for (let j = 0; j < w; j++) h = Math.imul(h ^ Q[i * w + j], 16777619); h ^= h >>> 15; let s = h & size - 1; for (; ;) { const t = tab[s]; if (t < 0) { tab[s] = ids.length; index[i] = ids.length; ids.push(i); break; } const q = ids[t]; let same = true; for (let j = 0; j < w; j++) if (Q[q * w + j] !== Q[i * w + j]) { same = false; break; } if (same) { index[i] = t; break; } s = s + 1 & size - 1; } }
  return { index, ids: Uint32Array.from(ids) };
}
/** meshes: [{ pos, nrm (xyz per vertex, in model scale), index }], density = pixels per unit -> { width, height, pages, meshes: [{ xref, uv, page, index, tri (which input triangles are left) }] } */
export async function unwrapMeshes(meshes, density, { padding = 4, maxSize = 4096 } = {}) {
  await init(); const at = new watlas.Atlas(); for (const m of meshes) at.addMesh({ vertexPositionData: m.pos, vertexNormalData: m.nrm, vertexCount: m.pos.length / 3, vertexPositionStride: 12, vertexNormalStride: 12, indexData: m.index, indexCount: m.index.length });
  at.computeCharts({ maxIterations: 1, normalSeamWeight: 1, normalDeviationWeight: 2, maxCost: 2.4, fixWinding: true }); const pk = { padding, texelsPerUnit: density, bilinear: true, rotateCharts: true, rotateChartsToAxis: true, bruteForce: false }; at.packCharts(pk); if (Math.max(at.width, at.height) > maxSize) at.packCharts({ ...pk, resolution: maxSize });
  const W = Math.max(4, at.width + 3 & ~3), H = Math.max(4, at.height + 3 & ~3), out = []; let flipped = 0, lost = 0;
  meshes.forEach((m, k) => {
    const q = at.getMesh(k), n = q.vertexCount, xref = new Uint32Array(n), uv = new Float32Array(n * 2), page = new Int32Array(n), I = new Uint32Array(q.indexCount); q.getIndexArray(I); for (let i = 0; i < n; i++) { const v = q.getVertex(i); xref[i] = v.xref; uv[i * 2] = v.uv[0] / W; uv[i * 2 + 1] = v.uv[1] / H; page[i] = v.atlasIndex; }
    const keep = [], tri = []; for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2]; if (page[a] < 0 || page[b] < 0 || page[c] < 0) { lost++; continue; } const s = (uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]); if (s < -1e-12) flipped++; keep.push(a, b, c); tri.push(i / 3); }
    out.push({ xref, uv, page, index: Uint32Array.from(keep), tri: Uint32Array.from(tri) });
  });
  const pages = Math.max(1, at.atlasCount), charts = at.chartCount; at.delete(); return { width: W, height: H, pages, charts, flipped, lost, meshes: out };
}
