// Small generated textures for ground, roads and water: one tiling noise set (made once) and the per-battlefield maps (surface weights, heights, shore distance).
import { THREE, SURF, clamp } from './shared.js';

const NT = 512, half = THREE.DataUtils.toHalfFloat;
const hash = (i, j, s) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const tex = (data, w, h, type, wrap, filter = THREE.LinearFilter, format = THREE.RGBAFormat) => { const t = new THREE.DataTexture(data, w, h, format, type); t.wrapS = t.wrapT = wrap; t.minFilter = t.magFilter = filter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
const mips = t => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }; // gradients must be averaged, or fine waves turn into speckle

/** tiling value noise added to `out`: period = lattice cells over the tile */
function addValue(out, period, amp, seed) {
  const L = new Float32Array(period * period), c = NT / period, S = new Float32Array(NT), I = new Int16Array(NT); for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) L[i + j * period] = hash(i, j, seed);
  for (let i = 0; i < NT; i++) { const x = i / c, f = x - Math.floor(x); I[i] = Math.floor(x); S[i] = f * f * f * (f * (f * 6 - 15) + 10); }
  for (let y = 0; y < NT; y++) { const j0 = I[y] * period, j1 = (I[y] + 1) % period * period, v = S[y]; for (let x = 0; x < NT; x++) { const a = I[x], b = (a + 1) % period, u = S[x], p = L[a + j0] + (L[b + j0] - L[a + j0]) * u, q = L[a + j1] + (L[b + j1] - L[a + j1]) * u; out[x + y * NT] += amp * (p + (q - p) * v); } }
}
/** tN: r = smooth fractal noise, g = pebbles (domes), b = distance to the next crack (0 = in the crack), a = fine grain. tG: gradients of r (xy) and g (zw) */
export function noiseTextures() {
  const n = NT * NT, F = new Float32Array(n), G = new Float32Array(n), C = new Float32Array(n), A = new Float32Array(n), W = new Float32Array(n), W2 = new Float32Array(n);
  addValue(F, 8, .5, 1); addValue(F, 16, .27, 2); addValue(F, 32, .14, 3); addValue(F, 64, .07, 4); addValue(F, 128, .035, 5); addValue(A, 256, .6, 6); addValue(A, 128, .4, 7); addValue(W, 16, 1, 8); addValue(W2, 16, 1, 9); addValue(W, 64, .3, 10); addValue(W2, 64, .3, 11);
  let lo = 9, hi = -9; for (let i = 0; i < n; i++) { if (F[i] < lo) lo = F[i]; if (F[i] > hi) hi = F[i]; } for (let i = 0; i < n; i++) { const v = (F[i] - lo) / (hi - lo); F[i] = clamp((v - .5) * 1.25 + .5, 0, 1); }
  { const P = 64, c = NT / P; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const k = hash(i, j, 21); if (k < .35) continue; const r = c * (.22 + .5 * hash(i, j, 22) ** 2), cx = (i + hash(i, j, 23)) * c, cy = (j + hash(i, j, 24)) * c, el = .75 + .5 * hash(i, j, 25), an = hash(i, j, 26) * 3.14, ca = Math.cos(an), sa = Math.sin(an);
    for (let y = Math.floor(cy - r * 1.4); y <= cy + r * 1.4; y++) for (let x = Math.floor(cx - r * 1.4); x <= cx + r * 1.4; x++) { const dx = x - cx, dy = y - cy, a = (dx * ca + dy * sa) * el, b = (dy * ca - dx * sa) / el, d = 1 - (a * a + b * b) / (r * r); if (d <= 0) continue; const o = (x & NT - 1) + (y & NT - 1) * NT, v = Math.sqrt(d) * (.45 + .55 * r / (c * .72)); if (v > G[o]) G[o] = v; } } }
  { const P = 9, c = NT / P, px = [], py = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { px.push(i + .1 + .8 * hash(i, j, 31)); py.push(j + .1 + .8 * hash(i, j, 32)); }
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) { const o = x + y * NT, u = x / c + (W[o] - .65) * .55, v = y / c + (W2[o] - .65) * .55, i0 = Math.floor(u), j0 = Math.floor(v); let a = 9, b = 9; for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const ii = (i + P) % P, jj = (j + P) % P, k = ii + jj * P, dx = px[k] + i - ii - u, dy = py[k] + j - jj - v, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } C[o] = clamp((Math.sqrt(b) - Math.sqrt(a)) * 1.6, 0, 1); } }
  const D = new Uint8Array(n * 4), H = new Uint16Array(n * 4), m = NT - 1;
  for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) { const o = x + y * NT, q = o * 4, l = ((x - 1) & m) + y * NT, r = ((x + 1) & m) + y * NT, u = x + ((y - 1) & m) * NT, d = x + ((y + 1) & m) * NT; D[q] = F[o] * 255; D[q + 1] = G[o] * 255; D[q + 2] = C[o] * 255; D[q + 3] = clamp((A[o] - .5) * 1.3 + .5, 0, 1) * 255; H[q] = half((F[r] - F[l]) * 16); H[q + 1] = half((F[d] - F[u]) * 16); H[q + 2] = half((G[r] - G[l]) * 2); H[q + 3] = half((G[d] - G[u]) * 2); }
  return { tN: tex(D, NT, NT, THREE.UnsignedByteType, THREE.RepeatWrapping), tG: mips(tex(H, NT, NT, THREE.HalfFloatType, THREE.RepeatWrapping)) };
}

/** stencil digits 0..9 in one row (cells 1 : 1.5) */
export function digitTexture() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 640, 96); g.strokeStyle = '#fff'; g.lineWidth = 13; g.lineJoin = 'miter';
  const seg = { a: [10, 10, 54, 10], b: [54, 10, 54, 48], c: [54, 48, 54, 86], d: [10, 86, 54, 86], e: [10, 48, 10, 86], f: [10, 10, 10, 48], g: [10, 48, 54, 48] }, D = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  D.forEach((s, i) => { for (const k of s) { const [a, b, x, y] = seg[k], dx = Math.sign(x - a) * 6.5, dy = Math.sign(y - b) * 6.5; g.beginPath(); g.moveTo(i * 64 + a - dx, b - dy); g.lineTo(i * 64 + x + dx, y + dy); g.stroke(); } });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t;
}

const G = 281, H0 = 140;
/** per-battlefield maps. w0 = rock dirt sand snow | w1 = grass concrete asphalt metal | w2 = rubble seabed cavity shore | hm = height, height blurred */
export function levelMaps(L) {
  const n = G * G, h = L.hgt, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4), c = new Uint8Array(n * 4), hf = new Uint16Array(n * 2), S = SURF;
  const slot = { [S.rock]: [a, 0], [S.dirt]: [a, 1], [S.sand]: [a, 2], [S.snow]: [a, 3], [S.grass]: [b, 0], [S.concrete]: [b, 1], [S.asphalt]: [b, 2], [S.metal]: [b, 3], [S.rubble]: [c, 0], [S.seabed]: [c, 1] };
  for (let i = 0; i < n; i++) { const s = slot[L.surf[i]] || slot[1]; s[0][i * 4 + s[1]] = 255; }
  const blur = (src, r) => { const t = new Float32Array(n), o = new Float32Array(n), k = 1 / (2 * r + 1); for (let j = 0; j < G; j++) { let s = 0; for (let i = -r; i <= r; i++) s += src[clamp(i, 0, G - 1) + j * G]; for (let i = 0; i < G; i++) { t[i + j * G] = s * k; s += src[Math.min(G - 1, i + r + 1) + j * G] - src[Math.max(0, i - r) + j * G]; } } for (let i = 0; i < G; i++) { let s = 0; for (let j = -r; j <= r; j++) s += t[i + clamp(j, 0, G - 1) * G]; for (let j = 0; j < G; j++) { o[i + j * G] = s * k; s += t[i + Math.min(G - 1, j + r + 1) * G] - t[i + Math.max(0, j - r) * G]; } } return o; };
  const b1 = blur(h, 1), b2 = blur(h, 4); for (let i = 0; i < n; i++) { c[i * 4 + 2] = clamp(.5 + (h[i] - b1[i]) * .55 + (h[i] - b2[i]) * .13, 0, 1) * 255; hf[i * 2] = half(h[i]); hf[i * 2 + 1] = half(b2[i]); }
  // signed distance to the shoreline: + in the water, - on land, stored as (d + 4) / 12
  const wy = L.waterY; if (wy != null) {
    const d = new Float32Array(n).fill(99); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const o = i + j * G, v = h[o] - wy; for (const q of [i < G - 1 ? o + 1 : o, j < G - 1 ? o + G : o]) { const w = h[q] - wy; if (v < 0 !== w < 0) { const k = v / (v - w); d[o] = Math.min(d[o], k); d[q] = Math.min(d[q], 1 - k); } } }
    for (const s of L.structs || []) { const C = s.cat; if (!C || C.air || !C.hulls || L.h(s.x, s.z) >= wy) continue; const cs = Math.cos(s.yaw || 0), sn = Math.sin(s.yaw || 0); for (const q of C.hulls) { if ((s.y || 0) + q[1] - q[4] > wy + .4) continue; const x = s.x + q[0] * cs + q[2] * sn, z = s.z - q[0] * sn + q[2] * cs, r = Math.ceil(Math.max(q[3], q[5]) + 2); for (let j = Math.max(0, Math.round(z) - r + H0); j <= Math.min(G - 1, Math.round(z) + r + H0); j++) for (let i = Math.max(0, Math.round(x) - r + H0); i <= Math.min(G - 1, Math.round(x) + r + H0); i++) { const o = i + j * G; if (h[o] >= wy) continue; const ex = i - H0 - x, ez = j - H0 - z, lx = Math.abs(ex * cs - ez * sn) - q[3], lz = Math.abs(ex * sn + ez * cs) - q[5]; d[o] = Math.min(d[o], Math.max(.02, Math.hypot(Math.max(lx, 0), Math.max(lz, 0)))); } } }
    const D = Math.SQRT2; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const o = i + j * G; let v = d[o]; if (i) v = Math.min(v, d[o - 1] + 1); if (j) { v = Math.min(v, d[o - G] + 1); if (i) v = Math.min(v, d[o - G - 1] + D); if (i < G - 1) v = Math.min(v, d[o - G + 1] + D); } d[o] = v; }
    for (let j = G - 1; j >= 0; j--) for (let i = G - 1; i >= 0; i--) { const o = i + j * G; let v = d[o]; if (i < G - 1) v = Math.min(v, d[o + 1] + 1); if (j < G - 1) { v = Math.min(v, d[o + G] + 1); if (i < G - 1) v = Math.min(v, d[o + G + 1] + D); if (i) v = Math.min(v, d[o + G - 1] + D); } d[o] = v; c[o * 4 + 3] = clamp(((h[o] < wy ? v : -v) + 4) / 12, 0, 1) * 255; }
  }
  const U = THREE.UnsignedByteType, E = THREE.ClampToEdgeWrapping; return { tW0: tex(a, G, G, U, E), tW1: tex(b, G, G, U, E), tW2: tex(c, G, G, U, E), tH: tex(hf, G, G, THREE.HalfFloatType, E, THREE.LinearFilter, THREE.RGFormat), blur: b2 };
}
