// Everything flat or below street level: streets, pavement, road paint, kerbs, puddles, ground decals, hazard plates, bridges, canals, harbour, landing pad.
// Per level: one surface mesh (texture array, one draw call), one decal mesh, one puddle mesh, one water mesh, one emissive mesh, and solid relief split by region.
import { THREE, uniforms, RNG, TAU, clamp, lerp, smooth } from './shared.js';

// ---------------------------------------------------------------- noise
const TS = 1024, M = TS - 1, TILE = 12, NL = 6; // every surface tile is 1024 px = 12 units
let N0 = null, N1 = null;
function fbm(seed, octaves) {
  const f = new Float32Array(TS * TS), rng = new RNG(seed), x0 = new Uint16Array(TS), x1 = new Uint16Array(TS), xf = new Float32Array(TS);
  for (const [P, amp] of octaves) {
    const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = (rng.next() - .5) * 2 * amp;
    for (let x = 0; x < TS; x++) { const q = x * P / TS, i = q | 0, t = q - i; x0[x] = i; x1[x] = (i + 1) % P; xf[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < TS; y++) { const a = x0[y] * P, b = x1[y] * P, t = xf[y], o = y * TS; for (let x = 0; x < TS; x++) { const i = x0[x], j = x1[x], u = xf[x], p = g[a + i] + (g[a + j] - g[a + i]) * u, q = g[b + i] + (g[b + j] - g[b + i]) * u; f[o + x] += p + (q - p) * t; } }
  }
  let s = 0; for (let i = 0; i < f.length; i += 7) s += f[i] * f[i]; const k = 42 / Math.sqrt(s / (f.length / 7)), o = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) o[i] = clamp(128 + f[i] * k, 0, 255); return o;
}
const n0 = (x, y) => N0[((y & M) << 10) | (x & M)] / 127.5 - 1, n1 = (x, y) => N1[((y & M) << 10) | (x & M)] / 127.5 - 1;
const css = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`, grey = (v, a = 1) => css(v, v, v, a);
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };

// ---------------------------------------------------------------- tileable surfaces: painted masks + per-pixel recipes
const ASPHALT = 0, SLAB = 1, FLAGS = 2, PLAZA = 3, GRANITE = 4, DIRT = 5;
let oh = 0, ot = 1, or = .85, oq = 0;          // recipe output: height (px), tone, roughness, warmth
let cu = 0, cv = 0, cd = 0, ci = 0, cj = 0;    // cell() output: position 0..1, distance to the joint (px), index
function cell(x, y, nx, ny, shift) { const w = TS / nx, h = TS / ny; cj = Math.floor(y / h); const q = (x + shift * (cj & 1) * w) / w; ci = Math.floor(q); cu = q - ci; cv = y / h - cj; ci %= nx; cd = Math.min(Math.min(cu, 1 - cu) * w, Math.min(cv, 1 - cv) * h); }
/** draws in the three mask channels (R crack, G tar / dirt, B tone around 128), wrapping at the borders */
function masks(paint) {
  const g = canvas(TS); g.fillStyle = '#000080'; g.fillRect(0, 0, TS, TS); g.lineCap = g.lineJoin = 'round';
  const wrap = f => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { g.save(); g.translate(i * TS, j * TS); f(g); g.restore(); } };
  const path = (pts, w, col) => { g.globalCompositeOperation = 'lighter'; wrap(() => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); }); };
  const tone = (x, y, w, h, v) => { g.globalCompositeOperation = 'source-over'; wrap(() => { g.fillStyle = css(0, 0, v); g.fillRect(x, y, w, h); }); };
  paint({ g, wrap, path, tone }); return g.getImageData(0, 0, TS, TS).data;
}
function walk(rng, x, y, a, len, step = 9, bend = .5) { const p = [[x, y]]; let q = a; for (let l = 0; l < len; l += step) { q += rng.range(-bend, bend); q += (a - q) * .18; x += Math.cos(q) * step; y += Math.sin(q) * step; p.push([x, y]); } return p; }
function crack(rng, put, x, y, a, len, w, depth = 2) { const p = walk(rng, x, y, a, len); for (let i = 1; i < p.length; i++) put([p[i - 1], p[i]], Math.max(1, w * (1 - .75 * i / p.length))); if (depth) for (let i = 2; i < p.length - 1; i += rng.int(3, 7)) crack(rng, put, p[i][0], p[i][1], a + (rng.chance(.5) ? 1 : -1) * rng.range(.5, 1.3), len * rng.range(.2, .45), w * .6, depth - 1); }
const cells = (rng, n) => Array.from({ length: n * 4 }, () => rng.next());

const RECIPES = {
  [ASPHALT](rng) {
    const m = masks(({ path, tone }) => {
      for (let i = 0; i < 9; i++) { const w = rng.range(110, 330), h = rng.range(80, 240), x = rng.range(0, TS), y = rng.range(0, TS), v = 128 + rng.range(-52, 34); tone(x, y, w, h, v); path([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 3.5, 'rgb(0,150,0)'); }
      for (let i = 0; i < 6; i++) path(walk(rng, rng.range(0, TS), rng.range(0, TS), rng.int(0, 3) * 1.57 + rng.range(-.3, .3), rng.range(260, 620), 16, .35), rng.range(4, 6.5), 'rgb(0,170,0)');
      for (let i = 0; i < 13; i++) crack(rng, (p, w) => path(p, w, 'rgb(150,0,0)'), rng.range(0, TS), rng.range(0, TS), rng.range(0, TAU), rng.range(90, 260), 3.4);
    });
    return (x, y, k) => { const c = m[k] / 255, s = m[k + 1] / 255, p = (m[k + 2] - 128) / 128, a = n1(x * 2, y * 2), b = n1(x * 3 + 71, y * 3 + 19), st = b > .3 ? b - .3 : 0, g = Math.max(0, n0(x + 311, y + 97) - .12); oh = a * 1.1 + st * 2.4 - c * 6 + s * 1.2 + p * 2; ot = (1 + p * .62 + n0(x, y) * .17 + a * .14 + st * .75) * (1 - .62 * c); ot += (.52 - ot) * s * .85; ot *= 1 - g * .3; or = .9 - s * .32 - st * .1; oq = n0(x + 550, y + 230) * .05 + st * .05; };
  },
  [SLAB](rng) {
    const R = cells(rng, 36), W = TS / 6, m = masks(({ path, tone }) => {
      for (let i = 0; i < 7; i++) { const x = rng.int(0, 5) * W, y = rng.int(0, 5) * W; crack(rng, (p, w) => path(p, w, 'rgb(170,0,0)'), x + rng.range(0, W), y, 1.57 + rng.range(-.6, .6), W * rng.range(.8, 1.9), 3.6, 1); }
      for (let i = 0; i < 5; i++) { const x = rng.int(0, 5) * W + 20, y = rng.int(0, 5) * W + 20; tone(x, y, rng.range(50, 120), rng.range(40, 120), 128 + rng.range(-44, 30)); }
      for (let i = 0; i < 9; i++) path(walk(rng, rng.range(0, TS), rng.range(0, TS), rng.range(0, 6), rng.range(60, 200), 12, .3), rng.range(8, 20), 'rgb(0,34,0)');
    });
    return (x, y, k) => { cell(x, y, 6, 6, 0); const q = (cj * 6 + ci) * 4, c = m[k] / 255, s = m[k + 1] / 255, p = (m[k + 2] - 128) / 128, a = n1(x, y), b = n1(x * 3 + 7, y * 3 + 9), big = n0(x + 200, y + 640), d = cd + a * 2.6 - Math.max(0, big) * 3, j = d < 2.6 ? 1 : 0, e = d < 9 ? 1 - (d - 2.6) / 6.4 : 0; oh = j ? -7 : -e * e * 3.2 + a * 1.6 + b * .5 - c * 7 + ((cu - .5) * (R[q] - .5) + (cv - .5) * (R[q + 1] - .5)) * 13; ot = (1 + (R[q + 2] - .5) * .46 + p * .4 + n0(x, y) * .16 + a * .1 + b * .07 + (j ? 0 : e * .22)) * (1 - .66 * c) * (1 - s * 1.5); const st = Math.max(0, big - .16); ot *= 1 - st * .62; if (j) ot = .34; or = .86 + a * .06 - st * .25; oq = (R[q + 3] - .5) * .1 + st * .16; };
  },
  [FLAGS](rng) {
    const R = cells(rng, 144), W = TS / 12, m = masks(({ path }) => { for (let i = 0; i < 26; i++) { const x = rng.int(0, 11) * W, y = rng.int(0, 11) * W; crack(rng, (p, w) => path(p, w, 'rgb(170,0,0)'), x + rng.range(10, W), y, 1.57 + rng.range(-.9, .9), W * rng.range(.6, 1.2), 3.2, 1); } });
    return (x, y, k) => { cell(x, y, 12, 12, .5); const q = (cj * 12 + ci) * 4, c = m[k] / 255, a = n1(x, y), b = n1(x * 3 + 7, y * 3 + 9), gone = R[q + 3] < .045, d = cd + a * 2.4 - (R[q + 3] > .8 ? Math.max(0, n0(x * 2, y * 2)) * 14 : 0), j = d < 2.8 ? 1 : 0, e = d < 8 ? 1 - (d - 2.8) / 5.2 : 0; if (gone) { oh = -9 + a * 5 + b * 3; ot = .5 + a * .25 + b * .2; or = .95; oq = .16; return; } oh = j ? -7 : -e * e * 3 + a * 1.4 - c * 6 + ((cu - .5) * (R[q] - .5) + (cv - .5) * (R[q + 1] - .5)) * 11; ot = (1 + (R[q + 2] - .5) * .52 + n0(x, y) * .16 + a * .1 + b * .07 + (j ? 0 : e * .2)) * (1 - .6 * c); if (j) ot = .36; or = .86 + a * .06; oq = (R[q] - .5) * .16 + (j ? .1 : 0); };
  },
  [PLAZA](rng) {
    const R = cells(rng, 4096), m = masks(({ path }) => { for (let i = 0; i < 12; i++) crack(rng, (p, w) => path(p, w, 'rgb(170,0,0)'), rng.range(0, TS), rng.range(0, TS), rng.range(0, TAU), rng.range(90, 240), 3.2, 1); }), U = TS / 12;
    return (x, y, k) => { const ux = x / U, uy = y / U, mx = Math.floor(ux / 3), my = Math.floor(uy / 3), px = ux - mx * 3, py = uy - my * 3, c = m[k] / 255, a = n1(x, y), b = n1(x * 3 + 7, y * 3 + 9); let id, d, base;
      if (px < .5 || py < .5) { const i = Math.floor(ux * 2), j = Math.floor(uy * 2), fx = ux * 2 - i, fy = uy * 2 - j; d = Math.min(fx, 1 - fx, fy, 1 - fy) * U / 2; id = (i * 7 + j * 131) & 4095; base = px < .5 && py < .5 ? .95 : .6; }
      else { const ex = px - .5, ey = py - .5, f = Math.min(ex, 2.5 - ex, ey, 2.5 - ey) * U; let s = ex, t = ey, L = 2.5 / 3; if ((mx + my) & 1) { s = (ex + ey) * .7071; t = (ex - ey) * .7071 + 2.5; L = 1.7678 / 2; } const i = Math.floor(s / L), j = Math.floor(t / L), fx = s / L - i, fy = t / L - j; d = Math.min(Math.min(fx, 1 - fx, fy, 1 - fy) * U * L, f); id = ((mx * 5 + my) * 97 + i * 13 + j * 3 + 1500) & 4095; base = (mx + my) & 1 ? 1.12 : 1.02; }
      id = (id * 4) & 16383; d += a * 2.2; const j = d < 2.4 ? 1 : 0, e = d < 7 ? 1 - (d - 2.4) / 4.6 : 0, gone = R[id + 3] < .03; if (gone) { oh = -8 + a * 5; ot = .42 + a * .2 + b * .2; or = .95; oq = .12; return; }
      oh = j ? -5 : -e * e * 2.4 + a * 1.1 - c * 6 + (px * (R[id] - .5) + py * (R[id + 1] - .5)) * 5; ot = base * (1 + (R[id + 2] - .5) * .34 + n0(x, y) * .15 + a * .09 + b * .08 + (j ? 0 : e * .15)) * (1 - .6 * c); if (j) ot = .36; or = .78 + a * .08; oq = (base > 1.05 ? .06 : -.03) + (R[id] - .5) * .08; };
  },
  [GRANITE](rng) {
    const R = cells(rng, 32), m = masks(({ path }) => { for (let i = 0; i < 11; i++) crack(rng, (p, w) => path(p, w, 'rgb(180,0,0)'), rng.range(0, TS), rng.range(0, TS), rng.range(0, TAU), rng.range(120, 330), 3.6, 2); });
    return (x, y, k) => { cell(x, y, 4, 8, .5); const q = (cj * 4 + ci) * 4, c = m[k] / 255, a = n1(x, y), b = n1(x * 3 + 7, y * 3 + 9), v = n1(x * 4 + 90, y * 4), d = cd + a * 1.6, j = d < 2.4 ? 1 : 0, e = d < 7 ? 1 - (d - 2.4) / 4.6 : 0; oh = j ? -6 : -e * e * 2.6 + a * .8 - c * 7 + ((cu - .5) * (R[q] - .5) * 2 + (cv - .5) * (R[q + 1] - .5)) * 12; ot = (1 + (R[q + 2] - .5) * .5 + n0(x, y) * .14 + a * .06 + b * .08 + (v > .35 ? .16 : v < -.4 ? -.13 : 0) + (j ? 0 : e * .2)) * (1 - .66 * c); if (j) ot = .3; or = .7 + n0(x + 90, y + 400) * .14; oq = (R[q + 3] - .5) * .12; };
  },
  [DIRT](rng) { const R = cells(rng, 2); return (x, y) => { const a = n1(x, y), b = n1(x * 2 + 33, y * 2 + R[0] * 90), c = n0(x, y), st = Math.max(0, a - .28) * 2.2; oh = a * 5 + b * 3 + (st > 0 ? 5 * st + 2 : 0); ot = .86 + c * .25 + a * .3 + b * .18 + (st > 0 ? .22 : 0); or = .95; oq = .1 + c * .08 - st * .14; }; },
};
const T = { A: null, N: null, nz: null, done: new Set() };
function initTextures() {
  if (T.A) return; N0 = fbm(77, [[4, 1], [8, .8], [16, .55], [32, .38], [64, .24], [128, .12]]); N1 = fbm(78, [[32, .5], [64, .8], [128, .8], [256, .6], [512, .35]]);
  const arr = () => { const t = new THREE.DataArrayTexture(new Uint8Array(TS * TS * 4 * NL), TS, TS, NL); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; return t; }; T.A = arr(); T.N = arr();
  const n = 512, d = new Uint8Array(n * n * 4); for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) { d[k] = N0[y * 2 * TS + x * 2]; d[k + 1] = N0[(((y * 2 + 331) & M) << 10) | ((x * 2 + 677) & M)]; d[k + 2] = N1[y * 2 * TS + x * 2]; d[k + 3] = N1[(((y * 2 + 503) & M) << 10) | ((x * 2 + 219) & M)]; }
  const t = T.nz = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
}
/** albedo is stored as sqrt(factor / 2.5), a multiplier for the tint of the district */
function needLayer(id) {
  if (T.done.has(id)) return; T.done.add(id); const f = RECIPES[id](new RNG(900 + id * 17)), H = new Float32Array(TS * TS), o = id * TS * TS * 4, A = T.A.image.data, N = T.N.image.data;
  for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) { const k = i * 4; f(x, y, k); H[i] = oh; const t = Math.max(.06, ot), q = o + k; A[q] = Math.min(255, 255 * Math.sqrt(t * (1 + oq) / 2.5)); A[q + 1] = Math.min(255, 255 * Math.sqrt(t / 2.5)); A[q + 2] = Math.min(255, 255 * Math.sqrt(t * (1 - oq) / 2.5)); A[q + 3] = 255; N[q + 2] = clamp(or * 255, 0, 255); N[q + 3] = clamp(128 + oh * 9, 0, 255); }
  for (let y = 0, i = 0; y < TS; y++) { const u = ((y - 1) & M) << 10, d = ((y + 1) & M) << 10; for (let x = 0; x < TS; x++, i++) { const r = y << 10, nx = (H[r | ((x - 1) & M)] - H[r | ((x + 1) & M)]) * .17, ny = (H[u | x] - H[d | x]) * .17, l = 127 / Math.sqrt(nx * nx + ny * ny + 1), q = o + i * 4; N[q] = 128 + nx * l; N[q + 1] = 128 + ny * l; } }
  T.A.needsUpdate = T.N.needsUpdate = true;
}

// ---------------------------------------------------------------- decal atlas: 8 x 8 cells of 256 px
let atlas = null; const CELL = {};
function initAtlas() {
  if (atlas) return atlas; const S = 2048, g = canvas(S), rng = new RNG(4242); g.lineCap = g.lineJoin = 'round';
  const at = (name, c, r, w, h, f) => { CELL[name] = [c / 8 + .004, r / 8 + .004, (c + w) / 8 - .004, (r + h) / 8 - .004]; g.save(); g.beginPath(); g.rect(c * 256, r * 256, w * 256, h * 256); g.clip(); g.translate(c * 256 + w * 128, r * 256 + h * 128); f(w * 128, h * 128); g.restore(); };
  const blob = (x, y, r, col, a, hard = 0) => { const q = g.createRadialGradient(x, y, r * hard, x, y, r); q.addColorStop(0, css(...col, a)); q.addColorStop(1, css(...col, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const ragged = (R, k, n = 40) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * TAU, r = R * (1 - k + rng.next() * k); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); };
  const primer = () => { g.fillStyle = 'rgba(255,255,255,.006)'; g.fillRect(-256, -256, 512, 512); };
  for (let v = 0; v < 3; v++) at('crack' + v, v * 2, 0, 2, 2, R => {
    const lines = [], n = v === 2 ? 4 : 3, a0 = rng.range(0, 6); for (let i = 0; i < n; i++) crack(rng, (p, w) => lines.push([p, w]), rng.range(-14, 14), rng.range(-14, 14), a0 + i * TAU / n + rng.range(-.4, .4), R * .8, 13 - v * 2, 2);
    for (const [dx, col, k] of [[4, grey(120, .13), .8], [0, grey(9, .94), 1]]) for (const [p, w] of lines) { g.strokeStyle = col; g.lineWidth = w * k; g.beginPath(); g.moveTo(p[0][0] + dx, p[0][1] + dx); g.lineTo(p[1][0] + dx, p[1][1] + dx); g.stroke(); } });
  at('crater', 6, 0, 2, 2, R => {
    for (let i = 0; i < 9; i++) crack(rng, (p, w) => { g.strokeStyle = grey(10, .85); g.lineWidth = w; g.beginPath(); g.moveTo(...p[0]); g.lineTo(...p[1]); g.stroke(); }, 0, 0, i * .7 + rng.range(-.2, .2), R * .92, 8, 1);
    ragged(R * .74, .22, 26); g.fillStyle = grey(118, .8); g.fill(); ragged(R * .66, .2, 26); g.fillStyle = grey(44, 1); g.fill(); ragged(R * .54, .22, 24); g.fillStyle = grey(20, 1); g.fill(); ragged(R * .36, .3, 20); g.fillStyle = grey(8, 1); g.fill();
    for (let i = 0; i < 70; i++) { const a = rng.range(0, TAU), r = R * rng.range(.1, .7), s = rng.range(4, 13); g.fillStyle = grey(rng.range(20, 95), .9); g.fillRect(Math.cos(a) * r, Math.sin(a) * r, s, s * .7); } });
  for (let v = 0; v < 2; v++) at('scorch' + v, v * 2, 2, 2, 2, R => { for (let i = 0; i < 26; i++) { const a = rng.range(0, TAU), d = R * rng.range(0, .52); blob(Math.cos(a) * d, Math.sin(a) * d, R * rng.range(.18, .44), [7, 7, 9], .34); } for (let i = 0; i < 46; i++) { const a = rng.range(0, TAU), r = R * rng.range(.55, .97), w = rng.range(.015, .05); g.fillStyle = css(8, 8, 9, .22); g.beginPath(); g.moveTo(Math.cos(a - w) * R * .2, Math.sin(a - w) * R * .2); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a + w) * R * .2, Math.sin(a + w) * R * .2); g.fill(); } blob(0, 0, R * .3, [120, 112, 104], .3); });
  at('patch', 4, 2, 2, 2, R => { const w = R * .82, h = R * .62; g.beginPath(); for (const [x0, y0, x1, y1] of [[-w, -h, w, -h], [w, -h, w, h], [w, h, -w, h], [-w, h, -w, -h]]) for (let i = 0; i < 12; i++) g.lineTo(lerp(x0, x1, i / 12) + rng.range(-5, 5), lerp(y0, y1, i / 12) + rng.range(-5, 5)); g.closePath(); g.fillStyle = grey(38, .8); g.fill(); g.lineWidth = 9; g.strokeStyle = grey(10, .9); g.stroke(); for (let i = 0; i < 500; i++) { g.fillStyle = grey(rng.range(20, 100), .3); g.fillRect(rng.range(-w, w) * .96, rng.range(-h, h) * .96, 5, 5); } });
  at('stain', 6, 2, 2, 2, R => { for (let i = 0; i < 20; i++) { const a = rng.range(0, TAU), d = R * rng.range(0, .5); blob(Math.cos(a) * d, Math.sin(a) * d, R * rng.range(.2, .42), [16, 15, 14], .16, .5); } });
  at('manhole', 0, 4, 1, 1, R => { g.fillStyle = grey(14, .9); g.beginPath(); g.arc(0, 0, R * .96, 0, TAU); g.fill(); g.fillStyle = grey(105); g.beginPath(); g.arc(0, 0, R * .88, 0, TAU); g.fill(); g.fillStyle = grey(16); g.beginPath(); g.arc(0, 0, R * .78, 0, TAU); g.fill(); g.fillStyle = grey(74); g.beginPath(); g.arc(0, 0, R * .73, 0, TAU); g.fill(); g.save(); g.beginPath(); g.arc(0, 0, R * .66, 0, TAU); g.clip(); for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { g.fillStyle = grey((i + j) & 1 ? 104 : 42); g.fillRect(i * 38 - 16, j * 38 - 16, 32, 32); } g.restore(); });
  at('grate', 1, 4, 1, 1, R => { g.fillStyle = grey(98); g.fillRect(-R * .94, -R * .5, R * 1.88, R); g.fillStyle = grey(6); for (let i = 0; i < 7; i++) g.fillRect(-R * .82 + i * R * .24, -R * .38, R * .15, R * .76); });
  for (let v = 0; v < 2; v++) at('oil' + v, 2 + v, 4, 1, 1, R => { for (const [k, al] of [[1, .35], [.88, .8]]) { g.fillStyle = css(7, 7, 9, al); g.beginPath(); for (let i = 0; i < 90; i++) { const a = i / 90 * TAU, r = R * k * (.56 + .22 * Math.sin(a * 2 + v * 2 + 1) + .1 * Math.sin(a * 5 + v * 3) + .05 * Math.sin(a * 11 + v)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r * .85); } g.fill(); } for (let i = 0; i < 9; i++) { const a = rng.range(0, TAU), d = R * rng.range(.6, .9), r = R * rng.range(.015, .05); g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU); g.fill(); } });
  for (let v = 0; v < 2; v++) at('tuft' + v, 4 + v, 4, 1, 1, R => { for (let i = 0; i < 190; i++) { const a = rng.range(0, TAU), d = R * .55 * Math.sqrt(rng.next()), x = Math.cos(a) * d, y = Math.sin(a) * d, b = a + rng.range(-.9, .9), l = rng.range(14, 46), v = rng.range(.4, 1.15); g.strokeStyle = css(112 * v, 100 * v, 58 * v, .95); g.lineWidth = rng.range(3, 6); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke(); } });
  at('paper', 6, 4, 1, 1, R => { primer(); g.fillStyle = grey(188); g.fillRect(-R * .8, -R * .62, R * 1.6, R * 1.24); g.fillStyle = grey(72); for (let i = 0; i < 5; i++) g.fillRect(-R * .62, -R * .44 + i * R * .2, R * rng.range(.6, 1.2), R * .08); });
  at('glass', 7, 4, 1, 1, R => { for (let i = 0; i < 90; i++) { const a = rng.range(0, TAU), d = R * .85 * rng.next(), s = rng.range(4, 14); g.fillStyle = css(130, 158, 172, rng.range(.35, .9)); g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d); g.lineTo(Math.cos(a) * d + s, Math.sin(a) * d + rng.range(-s, s)); g.lineTo(Math.cos(a) * d + rng.range(-s, s), Math.sin(a) * d + s); g.fill(); } });
  const arrow = turn => R => { primer(); g.fillStyle = '#fff'; if (!turn) { g.fillRect(-R * .13, -R * .2, R * .26, R * 1.12); g.beginPath(); g.moveTo(0, -R * .94); g.lineTo(R * .42, -R * .12); g.lineTo(-R * .42, -R * .12); g.fill(); } else { g.scale(turn, 1); g.fillRect(-R * .5, -R * .22, R * .26, R * 1.14); g.fillRect(-R * .5, -R * .42, R * .7, R * .26); g.beginPath(); g.moveTo(R * .86, -R * .29); g.lineTo(R * .1, -R * .76); g.lineTo(R * .1, R * .18); g.fill(); } };
  at('arrow', 0, 5, 1, 1, arrow(0)); at('arrowR', 1, 5, 1, 1, arrow(1)); at('arrowL', 2, 5, 1, 1, arrow(-1));
  const stencil = (txt, fit) => (R, H) => { primer(); g.font = '900 220px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(txt).width; g.scale(R * fit / w, H * 1.75 / 220 * 1.05); g.fillStyle = '#fff'; g.fillText(txt, 0, 12); g.globalCompositeOperation = 'destination-out'; g.fillRect(-w, -5, w * 2, 11); };
  'ABCDE'.split('').forEach((c, i) => at(c, 3 + i, 5, 1, 1, stencil(c, 1.3))); '1234'.split('').forEach((c, i) => at(c, i, 6, 1, 1, stencil(c, 1)));
  at('tyre', 4, 6, 4, 1, (W, H) => { for (const s of [-1, 1]) for (let i = 0; i < 150; i++) { const x = lerp(-W, W, i / 150), k = Math.sin(i / 150 * Math.PI) * (.55 + .45 * n0(i * 9, s * 90 + 200)); g.fillStyle = grey(8, .55 * k); for (let j = 0; j < 4; j++) g.fillRect(x, s * H * .62 - 26 + j * 14 + (i & 1) * 3, 5, 9); g.fillStyle = grey(8, .3 * k); g.fillRect(x, s * H * .62 - 26, 7, 54); } });
  at('white', 0, 7, 1, 1, () => { g.fillStyle = '#fff'; g.fillRect(-128, -128, 256, 256); }); at('slow', 1, 7, 2, 1, stencil('SLOW', 1.8)); at('keep', 3, 7, 3, 1, stencil('KEEP CLEAR', 1.86));
  at('rust', 6, 7, 1, 1, R => { for (let i = 0; i < 20; i++) { const a = rng.range(0, TAU), d = R * rng.range(0, .5); blob(Math.cos(a) * d, Math.sin(a) * d, R * rng.range(.15, .42), [92, 54, 32], .2, .3); } });
  at('soft', 7, 7, 1, 1, R => blob(0, 0, R * .98, [8, 8, 10], 1));
  const w = CELL.white, c = [(w[0] + w[2]) / 2, (w[1] + w[3]) / 2]; CELL.white = [c[0], c[1], c[0], c[1]];
  atlas = new THREE.CanvasTexture(g.canvas); atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; return atlas;
}

// ---------------------------------------------------------------- materials (shared by all levels)
const U = { tA: { value: null }, tN: { value: null }, uNz: { value: null }, uWet: { value: .5 }, uTime: uniforms.uTime, uP: { value: Array.from({ length: 12 }, () => new THREE.Vector3()) } }; let MAT = null;
const COMMON = `varying vec3 vWp; uniform sampler2D uNz; uniform float uWet, uTime;
  float wetAt(vec2 p){ float n=texture2D(uNz,p/37.).r*.6+texture2D(uNz,p/11.+.37).g*.4; return smoothstep(.70-uWet*.24,.84-uWet*.16,n); }`;
// mirror image of every active lamp (they follow lamp.level already) as a wavering streak pointing at the camera
const STREAKS = `vec3 streaks(vec3 P, vec2 off, float wd, float ln, float far){ vec3 s=vec3(0.);
  #if NUM_POINT_LIGHTS > 0
    vec3 R=reflect(vec3(0.,0.,-1.),(viewMatrix*vec4(0.,1.,0.,0.)).xyz), al=normalize(cross(R,vec3(1.,0.,0.)));
    for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 c=pointLights[i].color; float li=max(c.r,max(c.g,c.b)); if(li<.01) continue; vec3 L=pointLights[i].position-P; float d=dot(L,R); if(d<=0.) continue; vec3 q=L-R*d; float a=q.x+off.x, b=dot(q,al)+off.y;
      s+=c/li*min(li,11.)*smoothstep(far,far*.3,d)*(.62*exp(-a*a/(wd*wd)-b*b/(ln*ln))+.085*exp(-a*a/1.6-b*b/12.)); }
  #endif
  return s; }`;
function patch(mat, key, { attrs = '', vert = '', pars = '', map = '', rough = '', normal = '', out = '' }) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; ${attrs}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvWp=position; ${vert}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\n${pars}`).replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${STREAKS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${map}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`);
  }; mat.customProgramCacheKey = () => 'ground-' + key; return mat;
}
function initMaterials() {
  if (MAT) return MAT; initTextures(); for (let i = 0; i < NL; i++) needLayer(i); U.tA.value = T.A; U.tN.value = T.N; U.uNz.value = T.nz; const std = o => new THREE.MeshStandardMaterial({ metalness: 0, vertexColors: true, ...o });
  const flat = (n, o = {}) => ({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 2, ...o }); MAT = {};
  MAT.surface = patch(std({}), 'surface', {
    attrs: 'attribute vec3 aG; varying vec3 vG; varying vec2 vGu;', vert: 'vG=aG; vGu=uv;',
    pars: `uniform mediump sampler2DArray tA, tN; varying vec3 vG; varying vec2 vGu; float gWet; vec4 gN;
      mat3 tbn(vec3 e, vec3 N, vec2 u){ vec3 a=dFdx(e),b=dFdy(e); vec2 s=dFdx(u),t=dFdy(u); vec3 p=cross(b,N),q=cross(N,a),X=p*s.x+q*t.x,Y=p*s.y+q*t.y; float d=max(dot(X,X),dot(Y,Y)); float k=d==0.?0.:inversesqrt(d); return mat3(X*k,Y*k,N); }`,
    map: `{ vec3 uv3=vec3(vGu,floor(vG.x+.5)); vec4 a=texture(tA,uv3); gN=texture(tN,uv3); vec2 p=vWp.xz+vWp.y*vec2(.6,.8); float m1=texture2D(uNz,p/63.).r-.5, m2=texture2D(uNz,p/19.+.21).g-.5, m3=texture2D(uNz,p/6.1).r-.5;
      vec3 c=a.rgb*a.rgb*2.5; c*=(1.+m1*1.0)*(1.+m2*.9)*(1.+m3*.45); c*=1.+vec3(.16,.02,-.14)*(m2+m3*.6);
      c*=1.-clamp(vG.y*(.72+m3*1.6+m2),0.,.8); gWet=clamp(wetAt(p)*(1.2-gN.a*.4)+vG.z,0.,1.); c*=1.-.40*gWet; diffuseColor.rgb*=max(c,0.); }`,
    rough: 'roughnessFactor=mix(gN.b,.27,gWet*.8);',
    normal: '{ vec3 q=vec3(gN.xy*2.-1.,0.); q.xy*=1.-.45*gWet; q.z=sqrt(max(0.,1.-dot(q.xy,q.xy))); normal=normalize(tbn(-vViewPosition,normal,vGu)*q); }',
    out: 'if(gWet>.02){ vec2 w=texture2D(uNz,vWp.xz*.9).ba-.5; outgoingLight+=streaks(-vViewPosition,w*vec2(.9,1.5),.34,1.5,8.)*gWet*(.35+gN.a)*.0105; }',
  });
  MAT.decal = patch(std({ map: initAtlas(), ...flat(1) }), 'decal', {
    attrs: 'attribute vec2 aW; varying vec2 vW;', vert: 'vW=aW;', pars: 'varying vec2 vW; float gWet;',
    map: `{ vec2 p=vWp.xz; float n=.5+(texture2D(uNz,p*.21).g-.5)*.8+(texture2D(uNz,p*.55).b-.5)*.8+(texture2D(uNz,p*1.7).a-.5)*.35; if(vW.y>0.) diffuseColor.a*=smoothstep(vW.y-.13,vW.y+.13,n); gWet=wetAt(p); diffuseColor.rgb*=(1.-.35*gWet)*(.72+.56*texture2D(uNz,p*.9).b); }`,
    rough: 'roughnessFactor=mix(vW.x,.3,gWet*.7);',
  });
  MAT.puddle = patch(std({ vertexColors: false, ...flat(2) }), 'puddle', {
    attrs: 'attribute vec3 aP; varying vec3 vP;', vert: 'vP=aP;', pars: 'varying vec3 vP; float gW; vec2 gR;',
    map: `{ vec2 p=vWp.xz; float t=uTime, n=texture2D(uNz,p*.085+vP.z).r*.5+texture2D(uNz,p*.21+vP.z).g*.35+texture2D(uNz,p*.5).b*.15, l=length(vP.xy), f=.86-l+(n-.5)*2.2; f=min(f,(1.32-l)*2.); gW=smoothstep(.05,.115,f); float damp=smoothstep(-.20,.08,f);
      vec2 a=texture2D(uNz,p*.23+t*vec2(.011,.007)).rg-.5, b=texture2D(uNz,p*.55-t*vec2(.017,-.013)).gr-.5, c=texture2D(uNz,p*.8+t*vec2(-.02,.031)).ab-.5; gR=a*.75+b*.5+c*.22; diffuseColor.rgb=mix(vec3(.010,.010,.011),vec3(.012,.015,.019),gW); diffuseColor.a=mix(damp*.5,.88,gW); }`,
    rough: 'roughnessFactor=mix(.5,.36,gW);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.05*gW);',
    out: `{ float br=.80+.9*gR.y+.5*gR.x; outgoingLight-=reflectedLight.directSpecular*.8*gW; outgoingLight+=streaks(-vViewPosition,gR*vec2(.42,.9),.20,1.25,10.)*gW*max(br,.1)*.105; float sky=texture2D(uNz,vWp.xz*.05+.3+gR*.02).r; float cl=smoothstep(.36,.68,sky+gR.y*.22); outgoingLight+=mix(vec3(.0014,.0021,.0034),vec3(.0095,.014,.022),cl)*gW*(1.+gR.x*1.6); outgoingLight+=vec3(.012,.013,.014)*smoothstep(.0,.3,gW)*smoothstep(1.,.7,gW)*1.5; }`,
  });
  MAT.water = patch(std({}), 'water', {
    pars: 'vec2 gR; float gC;',
    map: `{ vec2 p=vWp.xz; float t=uTime; vec4 a=texture2D(uNz,p*.041+t*vec2(.0045,.003)), b=texture2D(uNz,p*.12+t*vec2(-.009,.008)), c=texture2D(uNz,p*.31+t*vec2(.017,-.013)); gR=(a.rg-.5)*1.1+(b.gr-.5)*.9+(c.rg-.5)*.5; gC=(a.r-.5)+(b.g-.5)*.8+(c.r-.5)*.6; diffuseColor.rgb*=1.+gC*1.6; }`,
    rough: 'roughnessFactor=.2;', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.30);',
    out: `{ vec2 s=vec2(vWp.x-vWp.z,vWp.x+vWp.z)*.7071; float rp=texture2D(uNz,s*vec2(.10,.42)+uTime*vec2(.006,-.012)).b*.6+texture2D(uNz,s*vec2(.21,.71)-uTime*vec2(.009,.007)).a*.4; float br=smoothstep(.40,.62,rp)*1.5+.10; outgoingLight+=streaks(-vViewPosition,vec2((rp-.5)*1.5+gR.x*.35,gR.y*.8),.30,2.3,15.)*br*.070; outgoingLight+=vec3(.012,.019,.028)*smoothstep(.44,.66,rp)*(.5+gC); float g=texture2D(uNz,s*vec2(.16,.62)+uTime*vec2(.012,-.02)).b*.55+texture2D(uNz,s*vec2(.23,.8)-uTime*vec2(.015,.01)).a*.45; outgoingLight+=vec3(.20,.27,.38)*smoothstep(.64,.78,g+gC*.12)*.40; outgoingLight+=vec3(.0045,.0075,.0115)*(1.+gC*2.); }`,
  });
  MAT.solid = patch(std({ roughness: .86 }), 'solid', { map: '{ vec2 p=vWp.xz+vWp.y*vec2(1.1,.7); diffuseColor.rgb*=.62+.5*texture2D(uNz,p*.13).r+.42*texture2D(uNz,p*.7).b; }' });
  // hazard plates, live cable ends, small lamps: aS = (size x, size z, plate index or phase, kind 0 plate | 1 cable end | 2 landing light | 3 plate lamp)
  MAT.glow = new THREE.ShaderMaterial({ ...flat(3), blending: THREE.AdditiveBlending, uniforms: { uT: U.uTime, uP: U.uP },
    vertexShader: 'attribute vec4 aS; varying vec4 vS; varying vec2 vU; void main(){ vS=aS; vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec4 vS; varying vec2 vU; uniform float uT; uniform vec3 uP[12];
      float h1(float n){ return fract(sin(n*127.1)*43758.5453); } float ns(float x,float s){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i+s*17.),h1(i+1.+s*17.),f)-.5; }
      float bolt(vec2 p,float y,float s,float w){ y+=ns(p.x*1.9,s)*.62+ns(p.x*6.1,s+3.)*.26+ns(p.x*15.,s+5.)*.12; float d=abs(p.y-y); return w/(d+w*.55)*smoothstep(.38,.0,d); }
      void main(){ vec3 c=vec3(0.); float kd=floor(vS.w+.5);
        if(kd<.5){ vec3 q=uP[int(vS.z+.5)]; vec2 S=vS.xy,p=vU*S; float e=min(min(p.x,S.x-p.x),min(p.y,S.y-p.y)), in1=smoothstep(.06,.28,e), k=floor(uT*17.), a=0.;
          float idle=step(.90,h1(floor(uT*9.)+vS.z*3.1))*q.z; float buzz=q.x*(.35+.65*step(.45,h1(floor(uT*27.)+vS.z)));
          float amp=max(q.y,max(buzz*.55,idle*.5)); int n=q.y>.05?6:q.x>.05?3:1;
          if(amp>.01) for(int i=0;i<n;i++){ float fi=float(i),s=floor(uT*(13.+fi*2.3)+fi*.37)+fi*31.7,drift=fract(uT*.31+fi*.217); a+=mod(fi,2.)<.5? bolt(p,(.12+.76*fract(fi*.31+drift))*S.y,s,.019)*smoothstep(-.1,.3,sin(p.x*2.1+s)) : bolt(p.yx,(.12+.76*fract(fi*.27+drift*.8))*S.x,s,.019)*smoothstep(-.2,.3,sin(p.y*2.3+s*1.7)); }
          c+=mix(vec3(.13,.36,1.),vec3(.85,1.02,1.25),smoothstep(.7,1.6,a))*min(a,2.3)*1.15*amp*in1; c+=vec3(.014,.055,.16)*(q.y*(1.+.6*h1(k))+buzz*.5)*in1;
          float rim=smoothstep(.10,.02,abs(e-.09)); c+=vec3(.10,.34,.95)*rim*q.y*(.55+.5*h1(k+4.)); c+=vec3(.95,.36,.05)*rim*q.x*(.30+.55*step(.0,sin(uT*21.))); }
        else if(kd<1.5){ vec2 p=vU*2.-1.; float k=floor(uT*24.+vS.z*7.), on=step(.56,h1(floor(uT*2.3+vS.z*5.)))*step(.35,h1(k)); float l=length(p),an=atan(p.y,p.x),st=pow(max(0.,cos(an*2.+h1(k)*6.)*.5+.5),14.); c=vec3(.3,.62,1.3)*on*(st*smoothstep(1.,.1,l)*1.6+smoothstep(.34,.0,l)*2.6)+vec3(1.3,.35,.06)*smoothstep(.2,.05,l)*.5; }
        else { vec2 p=vU*2.-1.; float l=length(p),core=smoothstep(.55,.3,l),halo=.10*smoothstep(1.,.2,l); if(kd<2.5){ float w=fract(uT*.55-vS.z); c=mix(vec3(1.,.55,.18),vec3(1.2,.85,.45),core)*(core*2.2+halo)*(.35+1.5*smoothstep(.72,1.,w)); } else { vec3 q=uP[int(vS.z+.5)]; c=(vec3(.10,.30,.42)*q.z*.9+vec3(2.6,.85,.10)*q.x*step(0.,sin(uT*21.))+vec3(.5,1.1,2.6)*q.y)*(core+halo*1.5); } }
        gl_FragColor=vec4(c,1.); }` });
  return MAT;
}

// ---------------------------------------------------------------- mesh building
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; }, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
class Buf {
  constructor(spec) { this.spec = spec; this.n = 0; this.I = []; for (const k in spec) this[k] = []; }
  fan(n) { const a = this.n - n; for (let i = 1; i < n - 1; i++) this.I.push(a, a + i, a + i + 1); }
  build() { const g = new THREE.BufferGeometry(); for (const k in this.spec) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this[k]), this.spec[k])); g.setIndex(this.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.I), 1) : new THREE.BufferAttribute(new Uint16Array(this.I), 1)); g.computeBoundingSphere(); return g; }
}
class Surface extends Buf {
  constructor() { super({ position: 3, normal: 3, uv: 2, color: 3, aG: 3 }); }
  vert(x, y, z, nx, ny, nz, u, v, c, layer, grime, wet) { this.position.push(x, y, z); this.normal.push(nx, ny, nz); this.uv.push(u, v); this.color.push(c[0], c[1], c[2]); this.aG.push(layer, grime, wet); this.n++; }
  /** o: {layer, tint, ox, oz (texture origin), scale, swap, wet, grime(x,z)} */
  floor(x0, z0, x1, z1, o, step = 1.3) {
    const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step)), base = this.n, k = 1 / (TILE * (o.scale || 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz), u = (x - (o.ox || 0)) * k, v = (z - (o.oz || 0)) * k; this.vert(x, o.y || 0, z, 0, 1, 0, o.swap ? v : u, o.swap ? u : v, o.tint, o.layer, o.grime ? o.grime(x, z) : 0, o.wet || 0); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; this.I.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  /** vertical or sloped wall below the street: from (xa,za) to (xb,zb) at the top, moved out by `slope` at the bottom; grime grows downward */
  wall(xa, za, xb, zb, y1, y0, nx, nz, slope, tint, layer = SLAB) {
    const L = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.ceil(L / 3)), s = Math.hypot(slope, y1 - y0), ny = slope / s, h = (y1 - y0) / s;
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, P = [[a, 0], [a, 1], [b, 1], [b, 0]]; for (const [t, d] of P) this.vert(lerp(xa, xb, t) + nx * slope * d, lerp(y1, y0, d), lerp(za, zb, t) + nz * slope * d, nx * h, ny, nz * h, L * t / TILE, d * s / TILE + .02, mul(tint, lerp(1, .42, d)), layer, d * .75 + .1, d * .5); this.fan(4); }
  }
}
const _c = Array.from({ length: 8 }, () => [0, 0, 0]), FACES = [[2, 6, 7, 3], [1, 3, 7, 5], [0, 4, 6, 2], [4, 5, 7, 6], [0, 2, 3, 1], [0, 1, 5, 4]], FSH = [1.12, .92, .8, .8, .7, .5]; // corner index = x + 2y + 4z
class Solid extends Buf {
  constructor() { super({ position: 3, normal: 3, color: 3 }); }
  quad(a, b, c, d, col, k = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    this.position.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); for (let i = 0; i < 4; i++) { this.normal.push(x, y, z); this.color.push(col[0] * k, col[1] * k, col[2] * k); } this.n += 4; this.fan(4);
  }
  /** box by centre and full size; yaw about y, then pitch about its x and roll about its z; jit displaces the corners (rubble) */
  box(x, y, z, w, h, d, col, { yaw = 0, pitch = 0, roll = 0, jit = 0, rng = null, bottom = false } = {}) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let i = 0; i < 8; i++) { let a = (i & 1 ? .5 : -.5) * w, b = (i & 2 ? .5 : -.5) * h, c = (i & 4 ? .5 : -.5) * d; if (jit) { a *= 1 - rng.next() * jit; b *= 1 - rng.next() * jit; c *= 1 - rng.next() * jit; } const a1 = a * cr - b * sr, b1 = a * sr + b * cr, b2 = b1 * cp - c * sp, c2 = b1 * sp + c * cp, q = _c[i]; q[0] = x + a1 * cy + c2 * sy; q[1] = y + b2; q[2] = z - a1 * sy + c2 * cy; }
    for (let f = 0; f < (bottom ? 6 : 5); f++) { const q = FACES[f]; this.quad(_c[q[0]], _c[q[1]], _c[q[2]], _c[q[3]], col, FSH[f]); }
  }
  span(x0, y0, z0, x1, y1, z1, col, o) { this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, o); }
  chunk(x, y, z, r, rng, col) { this.box(x, y, z, r * rng.range(1.1, 2.2), r * rng.range(.6, 1.1), r * rng.range(.9, 1.7), mul(col, rng.range(.75, 1.25)), { yaw: rng.range(0, TAU), pitch: rng.range(-.4, .4), roll: rng.range(-.4, .4), jit: .55, rng }); }
  /** fix: constant side vector [x, z] for curves in a vertical plane */
  tube(pts, r, col, seg = 6, fix = null) {
    let prev = null; for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let sx = fix ? fix[0] : tz, sz = fix ? fix[1] : -tx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
      const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx, q = []; for (let k = 0; k < seg; k++) { const w = k / seg * TAU, c = Math.cos(w), s = Math.sin(w), nx = sx * c + ux * s, ny = uy * s, nz = sz * c + uz * s; q.push([p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz]); }
      if (prev) for (let k = 0; k < seg; k++) { const m = (k + 1) % seg; for (const v of [prev[k], prev[m], q[m], q[k]]) { const e = .7 + .6 * Math.max(0, v[4]); this.position.push(v[0], v[1], v[2]); this.normal.push(v[3], v[4], v[5]); this.color.push(col[0] * e, col[1] * e, col[2] * e); } this.n += 4; this.fan(4); } prev = q;
    }
  }
  cyl(x, y0, z, r, h, col, seg = 8, rt = r) { for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, A = [x + Math.cos(a) * r, y0, z + Math.sin(a) * r], B = [x + Math.cos(b) * r, y0, z + Math.sin(b) * r], C = [x + Math.cos(b) * rt, y0 + h, z + Math.sin(b) * rt], D = [x + Math.cos(a) * rt, y0 + h, z + Math.sin(a) * rt]; this.quad(B, A, D, C, col, .85); this.quad([x, y0 + h, z], C, D, [x, y0 + h, z], col, 1.12); } }
}
function clip(P, k, lim, sg) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - lim) * sg, db = (b[k] - lim) * sg; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]); } } return o; }
const clipRect = (P, r) => { if (!r) return P; for (const [k, l, s] of [[0, r.x0, 1], [0, r.x1, -1], [1, r.z0, 1], [1, r.z1, -1]]) { if (P.some(p => (p[k] - l) * s < 0)) P = clip(P, k, l, s); if (P.length < 3) return P; } return P; };
/** flat decals in five layers that are drawn in order: 0 stains, 1 paint, 2 damage, 3 metal, 4 litter */
class Decals {
  constructor() { this.L = Array.from({ length: 5 }, () => new Buf({ position: 3, normal: 3, uv: 2, color: 4, aW: 2 })); this.clip = null; }
  poly(l, P, col, a = 1, wear = 0, rough = .85) { P = clipRect(P, this.clip); if (P.length < 3) return; const b = this.L[l]; for (const p of P) { b.position.push(p[0], .012, p[1]); b.normal.push(0, 1, 0); b.uv.push(p[2], p[3]); b.color.push(col[0], col[1], col[2], a); b.aW.push(rough, wear); b.n++; } b.fan(P.length); }
  put(l, name, x, z, rot, hw, hd, col, a, wear, rough) { const c = Math.cos(rot), s = Math.sin(rot), u = CELL[name], q = (i, j) => [x + i * hw * c + j * hd * s, z - i * hw * s + j * hd * c, i < 0 ? u[0] : u[2], j < 0 ? u[1] : u[3]]; this.poly(l, [q(-1, -1), q(-1, 1), q(1, 1), q(1, -1)], col, a, wear, rough); }
  rect(l, x0, z0, x1, z1, col, a, wear, rough) { const [u, v] = CELL.white; this.poly(l, [[x0, z0, u, v], [x0, z1, u, v], [x1, z1, u, v], [x1, z0, u, v]], col, a, wear, rough); }
  line(l, xa, za, xb, zb, w, col, a, wear, rough) { const [u, v] = CELL.white, L = Math.hypot(xb - xa, zb - za) || 1, nx = -(zb - za) / L * w / 2, nz = (xb - xa) / L * w / 2; this.poly(l, [[xa + nx, za + nz, u, v], [xb + nx, zb + nz, u, v], [xb - nx, zb - nz, u, v], [xa - nx, za - nz, u, v]], col, a, wear, rough); }
  frame(l, r, w, col, a, wear) { this.rect(l, r.x0, r.z0, r.x1, r.z0 + w, col, a, wear); this.rect(l, r.x0, r.z1 - w, r.x1, r.z1, col, a, wear); this.rect(l, r.x0, r.z0 + w, r.x0 + w, r.z1 - w, col, a, wear); this.rect(l, r.x1 - w, r.z0 + w, r.x1, r.z1 - w, col, a, wear); }
  ring(l, x, z, r0, r1, col, a, wear, a0 = 0, a1 = TAU) { const [u, v] = CELL.white, n = Math.max(3, Math.ceil((a1 - a0) * r1 / .4)); for (let i = 0; i < n; i++) { const p = lerp(a0, a1, i / n), q = lerp(a0, a1, (i + 1) / n), A = Math.cos(p), B = Math.sin(p), C = Math.cos(q), D = Math.sin(q); this.poly(l, [[x + A * r0, z + B * r0, u, v], [x + C * r0, z + D * r0, u, v], [x + C * r1, z + D * r1, u, v], [x + A * r1, z + B * r1, u, v]], col, a, wear); } }
  /** diagonal warning stripes filling a rectangle */
  hatch(l, r, pitch, col, a, wear, dir = 1) { const [u, v] = CELL.white, w = r.x1 - r.x0, h = r.z1 - r.z0, keep = this.clip; this.clip = keep ? { x0: Math.max(keep.x0, r.x0), x1: Math.min(keep.x1, r.x1), z0: Math.max(keep.z0, r.z0), z1: Math.min(keep.z1, r.z1) } : r; for (let s = -h; s < w; s += pitch) { const p = r.x0 + s, k = pitch / 2, za = dir > 0 ? r.z1 : r.z0, zb = dir > 0 ? r.z0 : r.z1, P = [[p, za, u, v], [p + k, za, u, v], [p + k + h, zb, u, v], [p + h, zb, u, v]]; this.poly(l, dir > 0 ? P : P.reverse(), col, a, wear); } this.clip = keep; }
  build() { const o = this.L[0]; for (let i = 1; i < 5; i++) { const b = this.L[i]; for (const k in o.spec) { const s = b[k], d = o[k]; for (let j = 0; j < s.length; j++) d.push(s[j]); } for (const q of b.I) o.I.push(q + o.n); o.n += b.n; } return o.n ? o.build() : null; }
}

// ---------------------------------------------------------------- layout
const INSET = .42, KERB = .15; // sidewalk left on each side of a street, kerb stone width
const hit = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g, within = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m, grow = (r, m) => ({ x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m });
const gapTo = (r, x, z) => Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1); // < 0 inside
function carve(list, c) { return list.flatMap(r => { if (!hit(r, c, -1e-6)) return [r]; const o = [], x0 = Math.max(r.x0, c.x0), x1 = Math.min(r.x1, c.x1), z0 = Math.max(r.z0, c.z0), z1 = Math.min(r.z1, c.z1); if (r.x0 < x0) o.push({ ...r, x1: x0 }); if (r.x1 > x1) o.push({ ...r, x0: x1 }); if (r.z0 < z0) o.push({ x0, x1, z0: r.z0, z1: z0 }); if (r.z1 > z1) o.push({ x0, x1, z0: z1, z1: r.z1 }); return o; }); }
// ground = surface of 'concrete' / 'paving' areas; side = sidewalks; band = sidewalk width in asphalt areas; verge = dirt strip behind it; cs = slab scale; box = chance of a hatched junction; zebra = chance of a crossing per arm
const THEME = {
  docks: { paving: SLAB, side: SLAB, band: .8, verge: 0, cs: 1, zebra: .35, box: .4, road: 1.0, lot: 1.45, walk: 1.0 },
  industrial: { paving: SLAB, side: SLAB, band: .8, verge: 0, cs: 1, zebra: .35, box: .6, road: .95, lot: 1.5, walk: .92 },
  residential: { paving: FLAGS, side: FLAGS, band: 1.15, verge: .8, cs: 1, zebra: .8, box: 0, road: 1.05, lot: 1.5, walk: 1.0 },
  commercial: { paving: PLAZA, side: FLAGS, band: 1.2, verge: 0, cs: 1, zebra: 1, box: .3, road: .95, lot: 1.5, walk: 1.05 },
  cbd: { paving: GRANITE, side: GRANITE, band: 1.6, verge: 0, cs: 1, zebra: 1, box: .7, road: 1.0, lot: 1.6, walk: 1.25 },
  military: { paving: SLAB, side: SLAB, band: .8, verge: 0, cs: 1.5, zebra: .3, box: .5, road: 1.05, lot: 1.6, walk: 1.1 },
};
const STEEL = [.20, .21, .22], DARK = [.012, .012, .014], WHITE = [.40, .40, .37], RUBBER = [.022, .022, .025], COPPER = [.30, .13, .055], RUST = [.12, .055, .028];

/** carriageways: the road rectangles of the level, narrowed by the sidewalks, joined at the crossings, continued through the streets */
function roadRects(L) {
  const R = [], shrink = (r, m) => r.axis === 'z' ? { ...r, x0: r.x0 + m, x1: r.x1 - m } : { ...r, z0: r.z0 + m, z1: r.z1 - m };
  for (const r of L.roads) { const a = L.areas[r.area], q = shrink(r, INSET), k = r.axis, o = k === 'z' ? 'x' : 'z', pad = L.pad && L.pad.area === a.id; q.out = [Math.abs(r[k + 0] - a[k + 0]) < .01, Math.abs(r[k + 1] - a[k + 1]) < .01];
    for (const e of [0, 1]) if (!q.out[e]) { const v = r[k + e], c = L.roads.filter(p => p.area === r.area && p.axis !== k && p[k + 0] <= v + .01 && p[k + 1] >= v - .01 && p[o + 0] < r[o + 1] && p[o + 1] > r[o + 0]); if (pad) q[k + e] = L.pad[k] + (e ? -1 : 1) * (L.pad.r + .75); else if (c.length) q[k + e] = e ? Math.max(...c.map(p => p[k + 1])) - INSET : Math.min(...c.map(p => p[k + 0])) + INSET; else { q.dead = e; q[k + e] = clamp(v + (e ? 1.4 : -1.4), a[k + 0], a[k + 1]); } }
    R.push(q); }
  for (const s of [...L.streets, ...(L.exitRoad ? [{ ...L.exitRoad, kind: 'exit' }] : [])]) R.push({ ...shrink(s, s.kind === 'bridge' ? .3 : s.kind === 'alley' ? .35 : INSET), street: s, area: -1 });
  return R;
}

export function createGround() { return { build }; }

function build(L) {
  initMaterials(); const def = L.def, th = THEME[def.theme], rng = new RNG(L.seed + 101), name = def.theme; U.uWet.value = def.wet;
  const group = new THREE.Group(), S = new Surface(), D = new Decals(), G = new Buf({ position: 3, uv: 2, aS: 4 }), W = new Buf({ position: 3, normal: 3, color: 3 }), P = new Buf({ position: 3, normal: 3, aP: 3 }), low = new Solid(), solids = L.areas.map(() => new Solid());
  const cA = lin(def.asphalt), cC = lin(def.concrete), cP = lin(def.paving), YEL = mix3([.36, .24, .07], lin(def.accent), .25), CON = mul(cC, 1.25), cDirt = mix3(mul(cA, .9), [.075, .062, .048], .5);
  const R = roadRects(L), B = L.bounds, plates = L.hazards.filter(h => h.kind === 'plate'), annex = L.lots.filter(l => l.annex != null), walks = [...L.areas, ...L.streets, ...(L.exitRoad ? [L.exitRoad] : [])];
  const inRoad = (x, z, m = 0) => R.some(q => within(q, x, z, m)), roadGap = (x, z, list) => { let d = 9; for (const q of list) d = Math.min(d, gapTo(q, x, z)); return d; };
  const glow = (x, y, z, hw, hd, a, b, kind) => { for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { G.position.push(x + i * hw, y, z + j * hd); G.uv.push(i * .5 + .5, j * .5 + .5); if (kind === 0) G.aS.push(hw * 2, hd * 2, a, 0); else G.aS.push(a, b, a, kind); } G.n += 4; G.fan(4); };

  // ---- water: the harbour is a half plane, the canal a full strip of the map
  const ext = 21; let H = null, K = null; { const w = L.lots.filter(l => l.kind === 'water'), c = L.lots.filter(l => l.kind === 'canal'); if (w.length) { const s = L.waterSides[0] === 'S'; H = { x0: s ? B.x0 - ext : Math.min(...w.map(l => l.x0)), x1: B.x1 + ext, z0: s ? Math.min(...w.map(l => l.z0)) : B.z0 - ext, z1: B.z1 + ext, k: s ? 'z' : 'x' }; } if (c.length) { K = { x0: Math.min(...c.map(l => l.x0)), x1: Math.max(...c.map(l => l.x1)), z0: Math.min(...c.map(l => l.z0)), z1: Math.max(...c.map(l => l.z1)) }; K.k = K.x1 - K.x0 < K.z1 - K.z0 ? 'x' : 'z'; const o = K.k === 'x' ? 'z' : 'x'; K[o + 0] -= ext; K[o + 1] += ext; } }
  const wet = H || K; if (wet) waterWorks(L, wet, !!H, { S, D, W, low, rng, cC, cP, CON, YEL, def });

  // ---- base ground below the lots and beyond the map
  let base = [{ x0: B.x0 - ext, x1: B.x1 + ext, z0: B.z0 - ext, z1: B.z1 + ext }]; for (const w of [...walks, ...(wet ? [wet] : [])]) base = carve(base, w); for (const r of base) S.floor(r.x0, r.z0, r.x1, r.z1, { layer: DIRT, tint: cDirt, grime: () => .15 }, 40);

  // ---- areas
  const tint = { road: mul(cA, 1.38 * th.road), lot: mul(cA, 1.25 * th.lot), con: mul(cC, .80 * th.walk), pav: mul(cP, .84 * th.walk), verge: mix3(cDirt, [.085, .078, .04], .6) }, sideT = name === 'docks' || name === 'industrial' || name === 'military' ? mul(tint.con, 1.08) : mul(tint.pav, 1.08);
  for (const a of L.areas) {
    const mine = R.filter(q => hit(q, a, -.01)), ax = annex.filter(l => l.annex === a.id), asp = a.ground === 'asphalt', band = asp || name === 'residential' ? th.band : 0, verge = band ? th.verge : 0, sw = !!(a.seed & 1); a.mine = mine;
    const wetSide = s => wet && (s === 'N' ? Math.abs(a.z0 - wet.z1) : s === 'S' ? Math.abs(a.z1 - wet.z0) : s === 'W' ? Math.abs(a.x0 - wet.x1) : Math.abs(a.x1 - wet.x0)) < .05; a.clip = { x0: a.x0 - (wetSide('W') ? 0 : 3), x1: a.x1 + (wetSide('E') ? 0 : 3), z0: a.z0 - (wetSide('N') ? 0 : 3), z1: a.z1 + (wetSide('S') ? 0 : 3) };
    const sides = [['N', 'z0', 1], ['S', 'z1', -1], ['W', 'x0', 1], ['E', 'x1', -1]].filter(s => !wetSide(s[0]));
    const grime = (x, z) => { let g = 0; for (const [s, k, d] of sides) { const c = k[0] === 'z' ? x : z, e = ((k[0] === 'z' ? z : x) - a[k]) * d; if (e < 1.4 && !a.holes[s].some(h => c > h[0] - .1 && c < h[1] + .1)) g = Math.max(g, 1 - e / 1.4); } for (const l of ax) g = Math.max(g, 1 - Math.max(0, gapTo(l, x, z)) / 1.2); return clamp(g, 0, 1) ** 1.6 * .85; };
    const lines = k => { const s = [a[k + 0], a[k + 1]]; for (const q of mine) for (const m of [0, band, band + verge]) s.push(q[k + 0] - m, q[k + 1] + m); return [...new Set(s.map(v => +clamp(v, a[k + 0], a[k + 1]).toFixed(4)))].sort((p, q) => p - q); }, X = lines('x'), Z = lines('z');
    const o = { road: { layer: ASPHALT, tint: tint.road, wet: .04 }, side: { layer: th.side, tint: sideT, ox: a.x0, oz: a.z0, scale: th.side === SLAB ? .5 * th.cs : 1, swap: sw }, verge: { layer: DIRT, tint: tint.verge }, ground: asp ? { layer: ASPHALT, tint: tint.lot, ox: 5.3 + (a.seed % 7), oz: 3.1, swap: sw } : { layer: a.ground === 'concrete' ? SLAB : th.paving, tint: a.ground === 'concrete' ? tint.con : tint.pav, ox: a.x0 + (a.seed % 5) * 2, oz: a.z0 + (a.seed % 3) * 2, scale: a.ground === 'concrete' ? th.cs : 1, swap: sw } }; for (const k in o) o[k].grime = grime;
    for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) { if (X[i + 1] - X[i] < .002 || Z[j + 1] - Z[j] < .002) continue; const d = roadGap((X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2, mine), t = d <= 0 ? 'road' : d < band ? 'side' : d < band + verge ? 'verge' : 'ground'; S.floor(X[i], Z[j], X[i + 1], Z[j + 1], o[t]); }
    a.band = band; a.verge = verge;
  }
  for (const q of R) { const s = q.street; if (!s) continue; const z = s.axis === 'z', alley = s.kind === 'alley', br = s.kind === 'bridge', gr = (x, y) => { const e = z ? Math.min(x - s.x0, s.x1 - x) : Math.min(y - s.z0, s.z1 - y); return br ? .1 : clamp(1 - e / 1.1, 0, 1) * .6 + (alley ? .15 : 0); }, side = { layer: br ? SLAB : th.side, tint: br ? tint.con : sideT, ox: s.x0, oz: s.z0, scale: th.side === SLAB || br ? .5 : 1, grime: gr }, road = { layer: ASPHALT, tint: tint.road, grime: gr, wet: alley ? .12 : .04 };
    if (z) { S.floor(s.x0, s.z0, q.x0, s.z1, side); S.floor(q.x0, s.z0, q.x1, s.z1, road); S.floor(q.x1, s.z0, s.x1, s.z1, side); } else { S.floor(s.x0, s.z0, s.x1, q.z0, side); S.floor(s.x0, q.z0, s.x1, q.z1, road); S.floor(s.x0, q.z1, s.x1, s.z1, side); }
    s.clip = br ? s : null; }

  // ---- things that interrupt kerbs and paint
  const block = plates.map(h => grow(h, .12)), pad = L.pad, noLine = [], words = []; if (pad) block.push(grow({ x0: pad.x, x1: pad.x, z0: pad.z, z1: pad.z }, pad.r + .35));
  const near = (x, z) => { let b = 0, m = 1e9; for (const a of L.areas) { const d = gapTo(a, x, z); if (d < m) { m = d; b = a.id; } } return b; };
  const ctx = { L, S, D, G, P, R, rng, def, name, th, glow, solids, low, CON, YEL, cC, cA, cP, block, noLine, words, inRoad, annex, near, wet, H, walks, tint };
  tracks(ctx); roadPaint(ctx); kerbs(ctx); for (const a of L.areas) areaPaint(ctx, a); plates.forEach((h, i) => plate(ctx, h, i)); L.hazards.forEach(h => h.kind === 'jet' && jetStrip(ctx, h)); if (pad) landingPad(ctx, pad); L.doors.forEach(d => threshold(ctx, d)); decor(ctx);

  // ---- meshes
  const geos = [], add = (geo, mat, order = 0, cast = false) => { if (!geo) return; geos.push(geo); const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); return m; };
  add(S.build(), MAT.surface); add(D.build(), MAT.decal, -4); if (P.n) add(P.build(), MAT.puddle, -3); if (W.n) add(W.build(), MAT.water); if (G.n) add(G.build(), MAT.glow, -2); for (const s of [low, ...solids]) if (s.n) add(s.build(), MAT.solid, 0, true);
  const warm = plates.map(() => 0), hot = plates.map(() => 0); for (const v of U.uP.value) v.set(0, 0, 1);
  return {
    group,
    update(dt) { for (let i = 0; i < plates.length && i < 12; i++) { const h = plates[i]; warm[i] = h.phase === 'warn' ? Math.min(1, warm[i] + dt * 2.2) : 0; hot[i] = h.phase === 'on' ? 1 : Math.max(0, hot[i] - dt * 6); U.uP.value[i].set(warm[i], hot[i], h.phase === 'off' ? 1 : 0); } },
    dispose() { group.removeFromParent(); geos.forEach(g => g.dispose()); geos.length = 0; },
  };
}

// ---------------------------------------------------------------- harbour, canal, bridges
function waterWorks(L, r, sea, { S, D, W, low, rng, cC, CON, YEL, def }) {
  const k = r.k, o = k === 'x' ? 'z' : 'x', y = sea ? -.9 : -1, wall = mul(cC, .62), wood = [.075, .058, .042], pt = (c, l) => k === 'z' ? [l, c] : [c, l]; // c = across the bank, l = along it
  const wq = (x0, z0, x1, z1, c) => { for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]) { W.position.push(x, y, z); W.normal.push(0, 1, 0); W.color.push(...c); W.n++; } W.fan(4); }; wq(r.x0, r.z0, r.x1, r.z1, sea ? [.011, .018, .024] : [.013, .018, .019]);
  const face = (c, l0, l1, y1, y0, slope, tint) => k === 'z' ? S.wall(l0, c, l1, c, y1, y0, 0, 1, slope, tint) : S.wall(c, l1, c, l0, y1, y0, 1, 0, slope, tint);
  const bx = (c0, y0, l0, c1, y1, l1, col, q) => { const [a, b] = pt(c0, l0), [d, e] = pt(c1, l1); low.span(Math.min(a, d), y0, Math.min(b, e), Math.max(a, d), y1, Math.max(b, e), col, q); };
  const l0 = r[o + 0], l1 = r[o + 1], b0 = L.bounds[o + 0] - 4, b1 = L.bounds[o + 1] + 4, bank = r[k + 0], far = r[k + 1];
  if (sea) { // quay: cap beam with bollards, stained wall, tyres, ladders, pilings, drifting wreckage
    face(bank + .3, l0, l1, -.1, y - .15, .05, wall); S.floor(...(k === 'z' ? [l0, bank, l1, bank + .3] : [bank, l0, bank + .3, l1]), { y: -.12, layer: SLAB, tint: wall }, 40);
    for (let l = b0; l < b1; l += 2) { bx(bank, -.16, l + .015, bank + rng.range(.35, .38), rng.range(.045, .06), l + 1.985, mul(CON, rng.range(.72, 1.0))); if (rng.chance(.75)) bx(bank + .372, -.12, l + .1, bank + .384, .02, l + 1.9, mul(YEL, .5)); }
    for (let l = b0 + 1; l < b1; l += rng.range(2.2, 3)) { const [x, z] = pt(bank + .18, l); low.cyl(x, .05, z, .15, .05, mul(STEEL, .5)); low.cyl(x, .08, z, .085, .16, mul(STEEL, .75)); low.cyl(x, .22, z, .13, .07, mul(STEEL, 1.1), 8, .1); if (rng.chance(.4)) { const e = l + rng.range(-1.6, 1.6), q = []; for (let i = 0; i <= 7; i++) { const t = i / 7, [px, pz] = pt(bank + .2 + t * 1.5, lerp(l, e, t)); q.push([px, lerp(.17, y - .05, t) - Math.sin(t * Math.PI) * .22, pz]); } low.tube(q, .03, [.13, .11, .08], 5); } }
    for (let l = b0 + 2; l < b1; l += rng.range(1.7, 3.4)) { const q = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU, [x, z] = pt(bank + .42, l + Math.cos(a) * .2); q.push([x, -.42 + Math.sin(a) * .2, z]); } low.tube(q, .075, RUBBER, 6, k === 'z' ? [0, 1] : [1, 0]); }
    for (let l = b0 + 5; l < b1; l += rng.range(8, 12)) { for (const s of [0, .3]) bx(bank + .38, y, l + s, bank + .43, .04, l + s + .045, mul(RUST, 1.4)); for (let i = 0; i < 5; i++) bx(bank + .38, -.1 - i * .17, l, bank + .43, -.065 - i * .17, l + .34, mul(RUST, 1.5)); }
    for (let l = b0; l < b1; l += rng.range(2.6, 5)) { const n = rng.int(1, 3), c = bank + rng.range(1.2, 3.4); for (let i = 0; i < n; i++) { const [x, z] = pt(c + rng.range(-.2, .2) + i * .1, l + i * .34), h = rng.range(.35, .95); low.cyl(x, y - .1, z, .14, h, mul(wood, rng.range(.8, 1.3)), 8, .125); low.cyl(x, y - .1 + h, z, .1, .015, [.13, .12, .1], 8); } if (n > 1) { const [x, z] = pt(c, l + (n - 1) * .17); low.box(x, y + .18, z, k === 'z' ? .34 * n + .1 : .1, .1, k === 'z' ? .1 : .34 * n + .1, wood); } }
    for (let i = 0; i < 26; i++) { const [x, z] = pt(bank + rng.range(.9, 11), rng.range(b0, b1)), q = rng.next(), yaw = rng.range(0, TAU); if (q < .6) for (let j = rng.int(1, 3); j--;) low.box(x + rng.range(-.4, .4), y + .015, z + rng.range(-.4, .4), rng.range(.5, 1.3), .05, .13, mul(wood, rng.range(1, 2)), { yaw: yaw + rng.range(-.4, .4), roll: rng.range(-.04, .04) }); else if (q < .85) low.box(x, y + .06, z, .36, .3, .55, mul(lin(def.accent), .5), { yaw, roll: .5, pitch: .15, jit: .12, rng }); else low.box(x, y + .05, z, .7, .4, .7, mul(wood, 1.5), { yaw, roll: .3, pitch: .2 }); }
    { const l = rng.range(L.areas[0][o + 0], L.areas[0][o + 1] - 3), c = bank + 1.1, dk = mul(lin(def.metal), .6); bx(c, y - .1, l, c + 1.7, y + .3, l + 3.8, dk); bx(c + .08, y + .3, l + .08, c + 1.62, y + .33, l + 3.72, mul(dk, .5)); for (const [e, f, g, h] of [[c, l, c + .09, l + 3.8], [c + 1.61, l, c + 1.7, l + 3.8], [c, l, c + 1.7, l + .09], [c, l + 3.71, c + 1.7, l + 3.8]]) bx(e, y + .3, f, g, y + .4, h, mul(RUST, 1.8)); bx(c + .3, y + .3, l + .4, c + 1.3, y + .75, l + 1.3, mul(lin(def.accent), .55)); for (let i = 0; i < 7; i++) { const [x, z] = pt(c + rng.range(.3, 1.4), l + rng.range(1.6, 3.4)); low.chunk(x, y + .4, z, .13, rng, wood); } }
    return;
  }
  const cross = [...L.streets, ...(L.exitRoad ? [L.exitRoad] : [])].filter(s => hit(s, r, -.05)), open = l => cross.every(s => l < s[o + 0] - .2 || l > s[o + 1] + .2);
  face(bank, l0, l1, 0, y - .1, .34, wall); { const n = [bank + .22, bank + .62]; bx(n[0], y - .1, l0, n[1], y + .14, l1, mul(cC, .4)); }
  for (const [c, s] of [[bank, 1], [far, -1]]) for (let l = b0; l < b1; l += 1.6) { if (!open(l) || !open(l + 1.6) || !open(l + .8)) continue; bx(c, -.12, l + .02, c + s * rng.range(.2, .23), rng.range(.04, .06), l + 1.58, mul(CON, rng.range(.75, 1.05))); }
  // broken railing where an area borders the canal
  for (const [c, s] of [[bank, 1], [far, -1]]) for (const a of L.areas) { if (Math.abs((s > 0 ? a[k + 1] : a[k + 0]) - c) > .05) continue; for (let l = a[o + 0] + .1; l < a[o + 1] - .9; l += 1.15) { if (!open(l) || !open(l + 1.15)) continue; const q = c + s * .1, gone = rng.chance(.16), col = mul(lin(def.metal), .75), h = .5; bx(q - .03, 0, l - .03, q + .03, h, l + .03, col); if (gone) { const [x, z] = pt(q, l + .5); low.box(x, .12, z, k === 'z' ? 1 : .045, .045, k === 'z' ? .045 : 1, mul(RUST, 1.6), k === 'z' ? { roll: .22 } : { pitch: .22 }); continue; } bx(q - .02, h - .045, l, q + .02, h, l + 1.15, mul(col, 1.25)); bx(q - .015, .24, l, q + .015, .275, l + 1.15, col); } }
  for (let l = b0; l < b1; l += rng.range(3, 6)) { if (!open(l)) continue; const [x, z] = pt(bank + .2, l), q = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU, [px, pz] = pt(bank + .26, l + Math.cos(a) * .2); q.push([px, -.48 + Math.sin(a) * .2, pz]); } low.tube(q, .05, CON, 5, k === 'z' ? [0, 1] : [1, 0]); low.box(x, -.48, z, k === 'z' ? .3 : .1, .3, k === 'z' ? .1 : .3, [.004, .004, .005]); bx(bank + .27, y, l - .07, bank + .33, -.66, l + .07, [.05, .032, .02]); }
  for (let i = 0; i < 22; i++) { const c = lerp(bank + .9, far - .3, rng.next()), [x, z] = pt(c, rng.range(b0, b1)), q = rng.next(); if (q < .5) for (let j = 0; j < 4; j++) low.chunk(x + rng.range(-.5, .5), y + rng.range(-.05, .12), z + rng.range(-.5, .5), rng.range(.12, .3), rng, mul(cC, .7)); else if (q < .75) low.box(x, y + .1, z, 1.5, .14, .9, mul(cC, .8), { yaw: rng.range(0, 6), roll: .24, pitch: .1, jit: .15, rng }); else low.box(x, y + .02, z, 1.2, .05, .14, mul(wood, 1.6), { yaw: rng.range(0, 6) }); }
  for (const s of cross) { const e0 = s[o + 0], e1 = s[o + 1];
    if (s.kind !== 'bridge') { if (k === 'x') S.wall(bank, e1, far, e1, 0, y - .1, 0, 1, .1, wall); else S.wall(e1, far, e1, bank, 0, y - .1, 1, 0, .1, wall); for (let c = bank; c < far - .1; c += 1.1) for (const [e, d] of [[e0, -1], [e1, 1]]) bx(c + .02, -.1, e, Math.min(far, c + 1.08), .05, e + d * .2, mul(CON, rng.range(.75, 1))); continue; }
    // deck: slab with fascia, girders and piers, parapets just outside the walkable rectangle
    const W2 = .2, steel = mul(lin(def.metal), .62); bx(bank, -.26, e0 - W2, far, -.012, e1 + W2, mul(cC, .62), { bottom: true }); for (const e of [e1 + W2 - .05, e0 - W2 - .03, lerp(e0, e1, .35), lerp(e0, e1, .7)]) { bx(bank, -.55, e, far, -.26, e + .08, steel); bx(bank, -.58, e - .05, far, -.53, e + .13, mul(steel, 1.2)); }
    for (let c = bank + .5; c < far; c += .85) bx(c, -.52, e1 + W2 + .02, c + .06, -.28, e1 + W2 + .06, mul(steel, 1.3)); for (const t of [.5]) { const c = lerp(bank, far, t); bx(c - .28, y - .2, e0 + .1, c + .28, -.5, e1 + .1, mul(cC, .75)); bx(c - .4, -.62, e0 - .1, c + .4, -.5, e1 + .22, mul(cC, .9)); bx(c - .42, y - .2, e0 - .1, c + .42, y + .16, e1 + .25, mul(cC, .5)); }
    for (const [e, d] of [[e0, -1], [e1, 1]]) { for (let c = bank; c < far - .05; c += .98) { const q = Math.min(far, c + .96), hh = rng.chance(.14) ? rng.range(.05, .1) : .2; bx(c, -.24, e, q, hh, e + d * W2, mul(CON, rng.range(.78, 1.02))); const p = e + d * W2 / 2; if (hh < .15) { const [x, z] = pt(c + .4, p); for (let i = 0; i < 3; i++) low.box(x + rng.range(-.2, .2), .14, z + rng.range(-.05, .05), .022, .24, .022, mul(RUST, 1.5), { roll: rng.range(-.5, .5), pitch: rng.range(-.5, .5) }); continue; } bx(c + .05, .2, p - .03, c + .11, .52, p + .03, steel); bx(c, .48, p - .025, q, .53, p + .025, mul(steel, 1.5)); bx(c, .33, p - .015, q, .36, p + .015, mul(steel, 1.2)); } }
    for (const t of [0, .333, .667, 1]) { const c = clamp(lerp(bank, far, t), bank + .1, far - .1); for (const [w, col, ro] of [[.24, STEEL, .5], [.1, DARK, .9]]) { const [a, b] = pt(c, e0), [d, e] = pt(c, e1); D.line(3, a, b, d, e, w, col, t > .1 && t < .9 && w > .2 ? .55 : 1, 0, ro); } } }
}

// ---------------------------------------------------------------- roads
function kerbs({ R, solids, rng, block, CON, near, D, name, walks }) {
  const uniq = k => [...new Set(R.flatMap(q => [+q[k + 0].toFixed(3), +q[k + 1].toFixed(3)]))].sort((a, b) => a - b), X = uniq('x'), Z = uniq('z'), nx = X.length - 1, nz = Z.length - 1, C = new Uint8Array((nx + 2) * (nz + 2)), at = (i, j) => C[i + 1 + (j + 1) * (nx + 2)];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2; if (R.some(q => within(q, x, z))) C[i + 1 + (j + 1) * (nx + 2)] = 1; }
  const tone = name === 'cbd' ? 1.0 : 1.12, run = (zAxis, c, s0, s1, dir) => { // dir: which side the pavement is on
    for (let l = s0; l < s1 - .02;) { const e = Math.min(s1, l + rng.range(.85, 1.1)), m = (l + e) / 2, x = zAxis ? c + dir * KERB / 2 : m, z = zAxis ? m : c + dir * KERB / 2; if (e - l > .05 && !block.some(b => within(b, x, z, .1)) && walks.some(w => within(w, x, z, .02)) && !rng.chance(.035)) { const h = rng.range(.045, .058), t = mul(CON, tone * rng.range(.72, 1.06)), o = rng.chance(.05) ? .03 : 0; solids[near(x, z)].box(x + (zAxis ? o * dir : 0), h / 2, z + (zAxis ? 0 : o * dir), zAxis ? KERB : e - l - .025, h, zAxis ? e - l - .025 : KERB, t, { yaw: o * rng.range(-3, 3) }); } l = e; }
    const g = c - dir * .1, a = zAxis ? [g, s0, g, s1] : [s0, g, s1, g]; D.line(0, ...a, .2, DARK, .42, 0, .5); };
  const sweep = (za, A, Bn, na, nb, get) => { for (let i = 0; i <= na; i++) { let from = null, dir = 0; for (let j = 0; j <= nb; j++) { const p = j < nb && get(i - 1, j), q = j < nb && get(i, j), d = j < nb && p !== q ? (p ? 1 : -1) : 0; if (d !== dir) { if (dir) { const lo = !get(i - 1, from - 1) && !get(i, from - 1) ? KERB : 0, hi = !get(i - 1, j) && !get(i, j) ? KERB : 0; run(za, A[i], Bn[from] - lo, Bn[j] + hi, dir); } from = j; dir = d; } } } };
  sweep(true, X, Z, nx, nz, (i, j) => at(i, j)); sweep(false, Z, X, nz, nx, (j, i) => at(i, j));
}

function roadPaint({ L, D, R, rng, th, name, block, noLine, words, YEL }) {
  const seen = new Set(), bar = (q, c0, c1, l0, l1, col, a, w) => q.axis === 'z' ? D.rect(1, c0, l0, c1, l1, col, a, w) : D.rect(1, l0, c0, l1, c1, col, a, w), box = (q, l0, l1) => q.axis === 'z' ? { x0: q.x0, x1: q.x1, z0: l0, z1: l1 } : { x0: l0, x1: l1, z0: q.z0, z1: q.z1 };
  for (const b of block) noLine.push(b); const cbd = name === 'cbd' || name === 'commercial', rough = name === 'docks' || name === 'industrial' || name === 'military';
  // crossings on the arms of every junction
  for (const q of R) { if (q.street) continue; const k = q.axis, c = k === 'z' ? 'x' : 'z', w = q[c + 1] - q[c + 0], a = L.areas[q.area], cr = R.filter(p => p.area === q.area && p.axis !== k && hit(p, q, -.1)); D.clip = a.clip; if (w < 1.6) continue;
    for (const p of cr) noLine.push({ x0: Math.max(p.x0, q.x0) - .1, x1: Math.min(p.x1, q.x1) + .1, z0: Math.max(p.z0, q.z0) - .1, z1: Math.min(p.z1, q.z1) + .1 });
    for (const e of [0, 1]) { if (!q.out[e]) continue; const s = e ? -1 : 1, edge = q[k + e], stop = cr.length ? (e ? Math.max(...cr.map(p => p[k + 1])) : Math.min(...cr.map(p => p[k + 0]))) : L.pad && L.pad.area === a.id ? q[k + (1 - e)] : edge + s * 5, len = (stop - edge) * s; if (len < 1.5) continue;
      const d = cbd ? 1.45 : 1.15; let far = stop - s * .3; if (rng.chance(th.zebra) && len > d + .4) { const n = Math.floor((w - .3) / .5), o = q[c + 0] + (w - (n - 1) * .5) / 2, z0 = Math.min(far, far - s * d), z1 = Math.max(far, far - s * d); for (let i = 0; i < n; i++) bar(q, o + i * .5 - .14, o + i * .5 + .14, z0, z1, WHITE, .85, .38); noLine.push(box(q, z0 - .15, z1 + .15)); far -= s * (d + .28); }
      bar(q, q[c + 0] + .15, q[c + 1] - .15, Math.min(far, far - s * .13), Math.max(far, far - s * .13), WHITE, .75, .42); const room = (far - edge) * s; if (room > 1.5 && w > 2.6) { const m = q[c + 0] + w * (s > 0 === (k === 'z') ? .27 : .73), l = far - s * .95, [x, z] = k === 'z' ? [m, l] : [l, m], rot = (k === 'z' ? (s > 0 ? Math.PI : 0) : (s > 0 ? -Math.PI / 2 : Math.PI / 2)); if (!block.some(b => within(b, x, z, .4))) D.put(1, rng.pick(cr.length > 1 ? ['arrow', 'arrowL', 'arrowR'] : ['arrow', 'arrow', 'arrowL']), x, z, rot, .36, .62, WHITE, .75, .42); if (rough && room > 3 && rng.chance(.5)) { const m2 = q[c + 0] + w / 2, l2 = l - s * 1.4, t = k === 'z' ? { x0: m2 - .85, x1: m2 + .85, z0: l2 - .42, z1: l2 + .42 } : { x0: l2 - .42, x1: l2 + .42, z0: m2 - .85, z1: m2 + .85 }; if (!block.some(b => hit(b, t, .1))) { noLine.push(grow(t, .3)); words.push(t); D.put(1, 'slow', (t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, k === 'z' ? 0 : Math.PI / 2, .85, .42, WHITE, .65, .46); } } } }
    if (q.dead !== undefined) { const v = q[k + q.dead], s = q.dead ? -1 : 1, z0 = Math.min(v + s * .35, v + s * .55), z1 = z0 + .2; bar(q, q[c + 0] + .2, q[c + 1] - .2, z0, z1, YEL, .8, .42); noLine.push(box(q, z0 - .3, z1 + .3)); } }
  // hatched junction boxes
  for (const a of L.areas) { const v = R.filter(q => q.area === a.id && q.axis === 'z'), h = R.filter(q => q.area === a.id && q.axis === 'x'); if (!v.length || !h.length || !rng.chance(th.box)) continue; const p = v[0], q = h[0], r = { x0: p.x0 + .25, x1: p.x1 - .25, z0: q.z0 + .25, z1: q.z1 - .25 }; if (!hit(p, q)) continue; D.clip = a.clip; D.frame(1, r, .09, YEL, .7, .46); D.hatch(1, r, .84, YEL, .5, .50, 1); }
  // lane lines
  for (const q of R) { const k = q.axis, c = k === 'z' ? 'x' : 'z', w = q[c + 1] - q[c + 0], s = q.street; if (w < 2.5 || (s && s.kind === 'alley')) continue; const m = +(q[c + 0] + w / 2).toFixed(2), col = cbd || name === 'residential' ? WHITE : YEL; D.clip = s ? s.clip : L.areas[q.area].clip;
    for (let l = Math.ceil(q[k + 0] / 1.3) * 1.3; l < q[k + 1] - .5; l += 1.3) { const key = k + m + '|' + l.toFixed(2), [x, z] = k === 'z' ? [m, l + .35] : [l + .35, m]; if (seen.has(key) || noLine.some(b => within(b, x, z, .3))) continue; seen.add(key); bar(q, m - .05, m + .05, l, l + .72, col, .8, .41); }
    for (const e of [q[c + 0] + .3, q[c + 1] - .3]) for (let l = q[k + 0]; l < q[k + 1] - .05; l += .5) { const n = Math.min(q[k + 1], l + .5), [x, z] = k === 'z' ? [e, (l + n) / 2] : [(l + n) / 2, e]; if (noLine.some(b => within(b, x, z, .12)) || R.some(p => p !== q && p.axis !== k && within(p, x, z, .1)) || R.some(p => p !== q && p.axis === k && Math.abs(p[c + 0] - q[c + 0]) > .05 && within(p, x, z, -.35))) continue; bar(q, e - .035, e + .035, l, n, WHITE, .6, .47); }
    // tyre marks, repairs, gutters
    const len = q[k + 1] - q[k + 0], put = (l, name, cc, ll, hw, hd, a, wear, alt = 0) => { const [x, z] = k === 'z' ? [cc, ll] : [ll, cc]; D.put(l, name, x, z, (k === 'z' ? Math.PI / 2 : 0) + alt, hw, hd, [1, 1, 1], a, wear); };
    for (let i = 0; i < Math.ceil(len / 3.5); i++) put(0, 'tyre', m + rng.range(-.28, .28) * w, rng.range(q[k + 0] + 1, q[k + 1] - 1), rng.range(1.2, 2.6), rng.range(.42, .5), rng.range(.45, .85), 0, rng.range(-.1, .1)); if (rng.chance(.7)) put(0, 'patch', m + rng.range(-.2, .2) * w, rng.range(q[k + 0] + 1, q[k + 1] - 1), rng.range(.8, 1.3), rng.range(.5, .9), .7, 0);
    for (let l = q[k + 0] + 1.3; l < q[k + 1]; l += rng.range(3.5, 6)) { const e = rng.chance(.5) ? 0 : 1, cc = q[c + e] + (e ? -.12 : .12), [x, z] = k === 'z' ? [cc, l] : [l, cc]; if (!noLine.some(b => within(b, x, z)) && !R.some(p => p !== q && within(p, x, z, .1))) put(3, 'grate', cc, l, .3, .2, 1, 0); } }
  D.clip = null;
}

/** steel rails sunk into the surface; docks: crane rails along the quay */
function tracks({ L, D, rng, name, block, H, YEL, cC }) {
  if (name !== 'docks' && name !== 'industrial') return;
  const rail = (pts, off) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * off, nz = (b[0] - a[0]) / l * off, q = [a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz]; D.line(2, ...q, .25, DARK, .55, 0, .7); D.line(3, ...q, .085, mul(STEEL, 1.15), 1, 0, .34); D.line(3, a[0] + nx * 1.0 - nx / Math.abs(off) * .075, a[1] + nz * 1.0 - nz / Math.abs(off) * .075, b[0] + nx - nx / Math.abs(off) * .075, b[1] + nz - nz / Math.abs(off) * .075, .06, [.004, .004, .005], 1, 0); } };
  const bed = (pts, g) => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; D.line(0, a[0], a[1], b[0], b[1], g * 2 + .55, [.02, .018, .016], .34, .3); D.line(0, a[0], a[1], b[0], b[1], g * 2 - .22, mul(cC, .5), .5, .38); } for (let i = 1; i < pts.length; i++) block.push({ x0: Math.min(pts[i - 1][0], pts[i][0]) - g - .05, x1: Math.max(pts[i - 1][0], pts[i][0]) + g + .05, z0: Math.min(pts[i - 1][1], pts[i][1]) - g - .05, z1: Math.max(pts[i - 1][1], pts[i][1]) + g + .05 }); };
  for (const a of L.areas) { D.clip = grow(a, 0);
    if (H && Math.abs(a[H.k + 1] - H[H.k + 0]) < .05) { const e = a[H.k + 1], k = H.k, o = k === 'z' ? 'x' : 'z', P = c => k === 'z' ? [[a[o + 0], c], [a[o + 1], c]] : [[c, a[o + 0]], [c, a[o + 1]]], ln = (c, w, col, al, wr) => { const [p, q] = P(c); D.line(1, p[0], p[1], q[0], q[1], w, col, al, wr); };
      for (const c of [.95, 2.75]) { const p = P(e - c); D.line(0, ...p[0], ...p[1], .62, mul(cC, .62), .75, .25); rail(p, .001); } ln(e - .14, .12, YEL, .85, .40); D.hatch(1, k === 'z' ? { x0: a.x0, x1: a.x1, z0: e - .56, z1: e - .28 } : { x0: e - .56, x1: e - .28, z0: a.z0, z1: a.z1 }, .56, YEL, .75, .43); continue; }
    if (!rng.chance(name === 'industrial' ? .9 : .5)) continue; const g = .48, x = rng.range(a.x0 + 2.4, a.x1 - 2.4), z = rng.range(a.z0 + 2.4, a.z1 - 2.4); let p; if (rng.chance(.55)) { const r = Math.min(3.4, a.x1 - x - .2, a.z1 - z - .2), sx = rng.chance(.5) ? 1 : -1; p = [[x, a.z0], [x, z]]; for (let i = 1; i <= 9; i++) { const t = i / 9 * Math.PI / 2; p.push([x + sx * r * (1 - Math.cos(t)), z + r * Math.sin(t)]); } p.push([sx > 0 ? a.x1 : a.x0, z + r]); } else p = rng.chance(.5) ? [[x, a.z0], [x, a.z1]] : [[a.x0, z], [a.x1, z]];
    bed(p, g); rail(p, g); rail(p, -g); }
  D.clip = null;
}

// ---------------------------------------------------------------- paint and wear of the open areas
function areaPaint({ L, D, rng, name, YEL, block, words, annex, inRoad, cP, R, solids }, a) {
  const taken = [], ax = annex.filter(l => l.annex === a.id), pads = L.pad && L.pad.area === a.id, W3 = [1, 1, 1]; D.clip = a.clip;
  const free = (w, d, m = .25, tries = 40) => { for (let t = 0; t < tries; t++) { const x = rng.range(a.x0 + .3, a.x1 - w - .3), z = rng.range(a.z0 + .3, a.z1 - d - .3), r = { x0: x, x1: x + w, z0: z, z1: z + d }; if (R.some(q => hit(r, q, m)) || ax.some(q => hit(r, q, .1)) || block.some(q => hit(r, q, .1)) || taken.some(q => hit(r, q, .4))) continue; taken.push(r); return r; } return null; };
  const anywhere = () => [rng.range(a.x0 + .5, a.x1 - .5), rng.range(a.z0 + .5, a.z1 - .5)], mark = (n, l, name, s0, s1, al, asp = 1) => { for (let i = 0; i < n; i++) { const [x, z] = anywhere(), s = rng.range(s0, s1); D.put(l, name, x, z, rng.range(0, TAU), s * rng.range(.8, 1.3), s * asp, W3, al, 0); } };
  mark(7, 0, 'stain', .9, 2.4, .8); if (a.ground === 'asphalt') for (let i = 0; i < 3; i++) { const [x, z] = anywhere(); D.put(0, 'patch', x, z, rng.int(0, 1) * Math.PI / 2, rng.range(.7, 1.5), rng.range(.5, 1.1), W3, .7, 0); }
  mark(4, 0, 'tyre', 1.4, 2.6, .55, .22);
  const bays = (col, txt) => { const n = rng.int(2, 4), v = rng.chance(.5), w = 1.35, d = 2.4, r = free(v ? n * w : d, v ? d : n * w, .3); if (!r) return; for (let i = 0; i <= n; i++) if (v) D.rect(1, r.x0 + i * w - .045, r.z0, r.x0 + i * w + .045, r.z1, col, .75, .43); else D.rect(1, r.x0, r.z0 + i * w - .045, r.x1, r.z0 + i * w + .045, col, .75, .43); if (v) D.rect(1, r.x0, r.z0, r.x1, r.z0 + .09, col, .75, .43); else D.rect(1, r.x0, r.z0, r.x0 + .09, r.z1, col, .75, .43); if (txt) for (let i = 0; i < n; i++) D.put(1, '1234'[i], v ? r.x0 + (i + .5) * w : r.x1 - .5, v ? r.z1 - .5 : r.z0 + (i + .5) * w, v ? 0 : Math.PI / 2, .3, .36, col, .7, .43); };
  const zone = (col, w, d, letter) => { const r = free(w, d); if (!r) return; D.frame(1, r, .1, col, .8, .42); if (letter) D.put(1, letter, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, rng.int(0, 1) * Math.PI / 2, .62, .72, col, .72, .43); else D.hatch(1, grow(r, -.1), .7, col, .5, .47); };
  const letter = 'ABCDE'[a.id % 5];
  if (name === 'docks') { bays(YEL, true); zone(WHITE, 3, 2, letter); zone(YEL, 1.8, 1.8); mark(5, 0, 'rust', .5, 1.3, .8); }
  if (name === 'industrial') { zone(YEL, 2.8, 1.7); bays(YEL, true); mark(5, 0, 'oil0', .5, 1.2, .5); mark(4, 0, 'oil1', .4, 1, .55); mark(5, 0, 'rust', .5, 1.4, .8); }
  if (name === 'residential') { if (a.ground === 'asphalt') bays(WHITE); bays(WHITE); if (a.verge) for (let i = 0; i < 90; i++) { const [x, z] = anywhere(); let d = 9; for (const q of a.mine) d = Math.min(d, gapTo(q, x, z)); const v = d > a.band - .05 && d < a.band + a.verge + .05; if (!v && !(i % 6 === 0 && d > .2)) continue; const s = v ? rng.range(.28, .5) : .2; D.put(4, 'tuft' + (i & 1), x, z, rng.range(0, TAU), s, s, mul(W3, rng.range(.55, 1.05)), .95, 0); if (v) for (let j = 0; j < 3; j++) { const bx = x + rng.range(-.2, .2), bz = z + rng.range(-.2, .2), h = rng.range(.1, .2); solids[a.id].box(bx, h / 2, bz, .035, h, .035, mul([.10, .088, .045], rng.range(.7, 1.3)), { roll: rng.range(-.5, .5), pitch: rng.range(-.5, .5) }); } } }
  if (name === 'commercial') { const m = free(4.6, 4.6, .05, 60) || free(3.4, 3.4, .05, 60); if (m) { const x = (m.x0 + m.x1) / 2, z = (m.z0 + m.z1) / 2, r = (m.x1 - m.x0) / 2, dk = mul(cP, .34), lt = mul(cP, 1.25); D.ring(1, x, z, 0, r, mul(cP, .62), .8, .2); D.ring(1, x, z, r - .3, r, dk, .92, .12); D.ring(1, x, z, r * .5, r * .5 + .16, dk, .92, .12); for (let i = 0; i < 16; i++) D.ring(1, x, z, r * .5 + .2, r - .34, i & 1 ? lt : mul(cP, .8), .62, .2, i / 16 * TAU + .02, (i + 1) / 16 * TAU - .02); D.ring(1, x, z, 0, r * .25, lt, .8, .2); } bays(WHITE, false); mark(6, 4, 'glass', .3, .7, .5); }
  if (name === 'cbd') { const dk = mul(cP, .30); for (const q of a.mine) { const k = q.axis, c = k === 'z' ? 'x' : 'z'; for (const e of [q[c + 0] - .62, q[c + 1] + .62]) for (let l = Math.max(a[k + 0], q[k + 0]); l < Math.min(a[k + 1], q[k + 1]) - .3; l += .75) { const [x, z] = k === 'z' ? [e, l + .37] : [l + .37, e]; if (inRoad(x, z, .3) || block.some(b => within(b, x, z, .1))) continue; if (k === 'z') D.rect(1, e - .11, l, e + .11, l + .73, dk, .9, .14); else D.rect(1, l, e - .11, l + .73, e + .11, dk, .9, .14); } } zone(WHITE, 2.6, 1.6); mark(6, 4, 'glass', .3, .8, .5); }
  if (name === 'military') { // hazard-striped edges, zone letters, arrows
    for (const [s, k, d] of [['N', 'z0', 1], ['S', 'z1', -1], ['W', 'x0', 1], ['E', 'x1', -1]]) { const h = k[0] === 'z', p0 = h ? a.x0 : a.z0, p1 = h ? a.x1 : a.z1, c = a[k] + d * .42; for (let p = p0 + .3; p < p1 - 1.6; p += 1.5) { const m = p + .75, [x, z] = h ? [m, c] : [c, m]; if (a.holes[s].some(q => m > q[0] - .8 && m < q[1] + .8) || ax.some(q => within(q, x, z, .6)) || block.some(b => within(b, x, z, .7))) continue; const r = h ? { x0: p, x1: p + 1.5, z0: c - .17, z1: c + .17 } : { x0: c - .17, x1: c + .17, z0: p, z1: p + 1.5 }; D.rect(1, r.x0, r.z0, r.x1, r.z1, [.02, .02, .022], .62, .36); D.hatch(1, r, .5, YEL, .85, .40); } }
    if (!pads) { zone(YEL, 3, 2.2, letter); zone(WHITE, 2.6, 1.6); } else for (const [i, j] of [[-1, -1], [1, -1], [-1, 1]]) D.put(1, letter, L.pad.x + i * 4.9, L.pad.z + j * 4.9, 0, .7, .8, WHITE, .7, .42); mark(3, 0, 'rust', .5, 1.1, .7); }
  if (rng.chance(.5) && !pads) { const r = free(3.2, 1); if (r) { const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2; words.push({ x0: x - 1.55, x1: x + 1.55, z0: z - .42, z1: z + .42 }); D.put(1, 'keep', x, z, 0, 1.55, .42, name === 'residential' ? WHITE : YEL, .7, .44); } }
  D.clip = null;
}

// ---------------------------------------------------------------- hazards, landing pad, gates
function plate({ D, glow, solids, CON, cC, YEL, near }, h, idx) {
  const s = solids[near(h.x, h.z)], rng = new RNG(h.id * 977 + 5), w = h.x1 - h.x0, d = h.z1 - h.z0, b = .24, I = grow(h, -b), long = w > d, st = mul(STEEL, .55); D.clip = null;
  D.rect(2, h.x0 - .06, h.z0 - .06, h.x1 + .06, h.z1 + .06, [.012, .012, .014], .85, .05); D.rect(3, I.x0, I.z0, I.x1, I.z1, [.010, .011, .014], .96, 0, .6);
  for (const r of [{ x0: h.x0, x1: h.x1, z0: h.z0, z1: I.z0 }, { x0: h.x0, x1: h.x1, z0: I.z1, z1: h.z1 }, { x0: h.x0, x1: I.x0, z0: I.z0, z1: I.z1 }, { x0: I.x1, x1: h.x1, z0: I.z0, z1: I.z1 }]) D.hatch(3, r, .46, mul(YEL, 1.25), .95, .30);
  for (const [x0, z0, x1, z1] of [[I.x0, I.z0, I.x1, I.z0 + .055], [I.x0, I.z1 - .055, I.x1, I.z1], [I.x0, I.z0, I.x0 + .055, I.z1], [I.x1 - .055, I.z0, I.x1, I.z1]]) s.span(x0, 0, z0, x1, .055, z1, mul(STEEL, .9));
  // bus bars on insulators, loose cables
  const n = 3, A = long ? 'x' : 'z', C = long ? 'z' : 'x'; for (let i = 0; i < n; i++) { const c = lerp(I[C + 0], I[C + 1], (i + .5) / n), a0 = I[A + 0] + .12, a1 = I[A + 1] - .12, cut = i === 1 ? rng.range(.4, .6) : 2; for (const [p, q] of cut < 1 ? [[a0, lerp(a0, a1, cut - .09)], [lerp(a0, a1, cut + .09), a1]] : [[a0, a1]]) { if (long) s.span(p, .055, c - .045, q, .1, c + .045, COPPER); else s.span(c - .045, .055, p, c + .045, .1, q, COPPER); } for (let k = 0; k < 4; k++) { const l = lerp(a0 + .1, a1 - .1, k / 3), [x, z] = long ? [l, c] : [c, l]; s.cyl(x, 0, z, .1, .06, [.24, .22, .19], 7, .075); s.box(x, .105, z, .13, .03, .13, st); } }
  for (let i = 0; i < 2; i++) { const p = []; let x = lerp(I.x0, I.x1, rng.range(.1, .4)), z = i ? I.z1 - .15 : I.z0 + .15, a = i ? -.8 : .8; for (let k = 0; k < 9; k++) { p.push([clamp(x, I.x0 + .08, I.x1 - .08), .04 + (k % 3 === 1 ? .02 : 0), clamp(z, I.z0 + .08, I.z1 - .08)]); a += rng.range(-.8, .8); x += Math.cos(a) * .24; z += Math.sin(a) * .24; } s.tube(p, .032, i ? [.16, .045, .03] : RUBBER, 5); }
  // slabs of the torn pavement leaning over the rim
  for (let i = 0; i < 11; i++) { const e = i % 4, t = rng.range(.08, .92), o = rng.range(-.02, .16), x = e === 0 ? I.x0 + o : e === 1 ? I.x1 - o : lerp(I.x0, I.x1, t), z = e === 2 ? I.z0 + o : e === 3 ? I.z1 - o : lerp(I.z0, I.z1, t), k = rng.range(.22, .46); s.box(x, .045, z, k, .06, k * rng.range(.6, 1), mul(cC, rng.range(.75, 1.2)), { yaw: rng.range(0, TAU), pitch: rng.range(-.12, .12), roll: rng.range(-.12, .12), jit: .42, rng }); } for (let i = 0; i < 9; i++) s.chunk(rng.range(h.x0 - .15, h.x1 + .15), .03, rng.range(h.z0 - .15, h.z1 + .15), rng.range(.04, .08), rng, CON);
  for (const x of [h.x0 + b / 2, h.x1 - b / 2]) for (const z of [h.z0 + b / 2, h.z1 - b / 2]) { s.box(x, .05, z, .24, .1, .24, mul(STEEL, .7)); if (idx < 12) glow(x, .112, z, .17, .17, idx, idx, 3); } if (idx < 12) glow(h.x, .115, h.z, w / 2, d / 2, idx, 0, 0);
}
function jetStrip({ D, YEL }, h) {
  const a = h.nx ? 0 : Math.PI / 2, mx = h.x + h.nx * h.len / 2, mz = h.z + h.nz * h.len / 2; D.put(2, 'scorch0', mx - h.nx * .2, mz - h.nz * .2, a, h.len * .62, .95, [1, 1, 1], .95, 0); D.put(2, 'scorch1', h.x + h.nx * .8, h.z + h.nz * .8, a, 1.2, .8, [1, 1, 1], .9, 0); D.put(2, 'rust', h.x + h.nx * .9, h.z + h.nz * .9, a, .9, .6, [1.3, 1, .8], .7, 0);
  const e = .11; for (const s of [h.nx ? { x0: h.x0, x1: h.x1, z0: h.z0, z1: h.z0 + e * 2 } : { x0: h.x0, x1: h.x0 + e * 2, z0: h.z0, z1: h.z1 }, h.nx ? { x0: h.x0, x1: h.x1, z0: h.z1 - e * 2, z1: h.z1 } : { x0: h.x1 - e * 2, x1: h.x1, z0: h.z0, z1: h.z1 }, h.nx ? { x0: h.x1 - e * 2, x1: h.x1, z0: h.z0 + e * 2, z1: h.z1 - e * 2 } : { x0: h.x0 + e * 2, x1: h.x1 - e * 2, z0: h.z1 - e * 2, z1: h.z1 }]) { D.rect(2, s.x0, s.z0, s.x1, s.z1, [.015, .015, .016], .6, .3); D.hatch(2, s, .44, YEL, .85, .40); }
}
function landingPad({ D, glow, solids, cA, YEL }, p) {
  const { x, z, r } = p, s = solids[p.area], q = Math.PI / 4, c = Math.cos(q), n = Math.sin(q), loc = (a, b) => [x + a * c + b * n, z - a * n + b * c]; D.clip = null; // the H stands upright on screen
  D.ring(0, x, z, 0, r + .12, mul(cA, .9), .78, .12); const PW = mul(WHITE, 1.5); D.ring(1, x, z, r - .30, r - .08, PW, .9, .36); D.ring(1, x, z, r - .98, r - .90, YEL, .85, .40); for (let i = 0; i < 24; i++) if (i % 2) D.ring(1, x, z, r + .16, r + .42, YEL, .85, .38, i / 24 * TAU, (i + 1) / 24 * TAU); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, A = Math.cos(a), B = Math.sin(a); D.line(1, x + A * (r - .62), z + B * (r - .62), x + A * (r - .34), z + B * (r - .34), .11, WHITE, .85, .38); }
  const L = (a, b, e, f, w) => D.line(1, ...loc(a, b), ...loc(e, f), w, PW, .95, .33); L(-.72, -1.15, -.72, 1.15, .36); L(.72, -1.15, .72, 1.15, .36); L(-.54, 0, .54, 0, .34);
  D.put(2, 'scorch0', x + .15, z - .1, .4, 2.5, 2.3, [1, 1, 1], .85, 0); D.put(2, 'scorch1', x - .3, z + .3, 2, 1.7, 1.5, [1, 1, 1], .75, 0); D.put(2, 'crack1', x + .9, z + .7, 1, 1.4, 1.4, [1, 1, 1], .8, 0);
  for (let i = 0; i < 20; i++) { const a = (i + .5) / 20 * TAU, lx = x + Math.cos(a) * (r + .62), lz = z + Math.sin(a) * (r + .62); s.cyl(lx, 0, lz, .13, .05, mul(STEEL, .8), 8, .1); glow(lx, .062, lz, .24, .24, i / 20, 0, 2); }
}
function threshold({ D, YEL }, d) {
  const x = d.axis === 'x', w = d.w / 2, c = x ? d.z : d.x, m = x ? d.x : d.z, R = (a, b) => x ? { x0: m - w, x1: m + w, z0: c + a, z1: c + b } : { x0: c + a, x1: c + b, z0: m - w, z1: m + w }; D.clip = null;
  if (d.kind === 'gate') { const r = R(-.2, .2), g = R(-.05, .05); D.rect(3, r.x0, r.z0, r.x1, r.z1, mul(STEEL, .5), .95, 0, .5); D.rect(3, g.x0, g.z0, g.x1, g.z1, DARK, 1, 0); } for (const [a, b] of [[-.95, -.55], [.55, .95]]) { const r = R(a, b); D.rect(1, r.x0, r.z0, r.x1, r.z1, [.02, .02, .022], .55, .36); D.hatch(1, r, .62, YEL, .85, .40); }
}

// ---------------------------------------------------------------- decor of the level
function decor({ L, D, P, rng: R0, solids, glow, near, CON, def, walks, block, words, annex }) {
  const owner = d => typeof d.area === 'number' ? L.areas[d.area] : L.streets[+String(d.area).slice(1)] || null, ONE = [1, 1, 1], ground = (x, z) => walks.some(w => within(w, x, z, -.1)) && !annex.some(l => within(l, x, z, .1));
  const puddle = (x, z, s, rot, sx, seed, cl) => { for (const h of L.hazards) if (h.kind === 'plate') s = Math.min(s, gapTo(h, x, z) / 1.25); for (const t of words) s = Math.min(s, gapTo(t, x, z) / 1.1); if (s < .45) return; const c = Math.cos(rot), n = Math.sin(rot), w = s * 1.32 * sx, d = s * 1.32 / sx; let q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, j]) => [x + i * w * c + j * d * n, z - i * w * n + j * d * c, i * 1.32, j * 1.32]); q = clipRect(q, cl); if (q.length < 3) return; for (const v of q) { P.position.push(v[0], .018, v[1]); P.normal.push(0, 1, 0); P.aP.push(v[2], v[3], seed); P.n++; } P.fan(q.length); };
  // water collects where a lamp mirrors itself toward the camera: this is what makes the streets glow
  const chance = .35 + def.wet * .6; for (const l of L.lamps) { if (l.y > 3 || !R0.chance(l.cold ? chance * .6 : chance)) continue; const k = l.y / Math.tan(40 * Math.PI / 180) * Math.SQRT1_2, s = R0.range(1.3, 2), x = l.x + k + R0.range(-.3, .3), z = l.z + k + R0.range(-.3, .3); if (!ground(x, z) || L.props.some(p => within(p.bb, x, z, -.1)) || block.some(b => b.x1 - b.x0 > 1.5 && within(b, x, z, .2))) continue; const o = L.areas.find(a => within(a, x, z)); puddle(x, z, s, -Math.PI / 4 + R0.range(-.5, .5), R0.range(1, 1.3), R0.next() * 9, o ? o.clip : L.streets.find(q => within(q, x, z))?.clip); }
  for (const d of L.decor) {
    if (d.wall) continue; const { x, z, s, rot } = d, rng = new RNG(d.seed), o = owner(d), S = solids[near(x, z)]; D.clip = o && o.clip || null; const lim = D.clip, ok = (px, pz) => (!lim || within(lim, px, pz, -.12)) && (!annex.length || !annex.some(l => within(l, px, pz)));
    switch (d.kind) {
      case 'puddle': puddle(x, z, s, rot, rng.range(.75, 1.3), rng.next() * 9, lim); break;
      case 'crack': D.put(2, 'crack' + rng.int(0, 2), x, z, rot, s * 1.1, s * 1.1, ONE, .92, 0); for (let i = 0; i < 4; i++) { const a = rng.range(0, TAU), q = s * rng.range(0, .5), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (ok(px, pz)) S.chunk(px, .018, pz, rng.range(.035, .07), rng, CON); } break;
      case 'crater': { D.put(2, 'scorch' + rng.int(0, 1), x, z, rot, s * 1.7, s * 1.7, ONE, .8, 0); D.put(2, 'crater', x, z, rot, s * 1.25, s * 1.25, ONE, 1, 0); for (let i = 0; i < 19; i++) { const a = i / 19 * TAU + rng.range(-.3, .3), q = s * rng.range(.76, 1.08); if (n0(i * 57, d.seed) < -.35) continue; const px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, k = rng.range(.07, .3) * (.6 + s * .5); if (ok(px, pz)) S.box(px, .032, pz, k, .055, k * rng.range(.7, 1.3), mul(CON, rng.range(.6, 1)), { yaw: -a + rng.range(-.5, .5), roll: rng.range(.08, .3), jit: .5, rng }); } for (let i = 0; i < 12; i++) { const a = rng.range(0, TAU), q = s * rng.range(1.05, 1.7), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (ok(px, pz)) S.chunk(px, .02, pz, rng.range(.035, .08), rng, CON); } break; }
      case 'debris': D.put(0, 'stain', x, z, rot, s * 1.1, s * 1.1, ONE, .8, 0); D.put(4, 'glass', x + .2, z, rot, s * .6, s * .6, ONE, .55, 0); for (let i = 0; i < 20; i++) { const a = rng.range(0, TAU), q = s * rng.next() ** .7, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (ok(px, pz)) S.chunk(px, .028, pz, rng.range(.04, .115) * (1.25 - q / s * .5), rng, rng.chance(.25) ? lin(def.brick) : mul(CON, .9)); } for (let i = 0; i < 2; i++) { const px = x + rng.range(-.5, .5) * s, pz = z + rng.range(-.5, .5) * s; if (ok(px, pz)) S.box(px, .045, pz, rng.range(.35, .7), .025, rng.range(.2, .4), mul(lin(def.metal), rng.range(.6, 1.1)), { yaw: rng.range(0, TAU), roll: rng.range(-.1, .1), pitch: rng.range(-.08, .08), jit: .2, rng }); } for (let i = 0; i < 3; i++) { const px = x + rng.range(-.7, .7) * s, pz = z + rng.range(-.7, .7) * s; if (ok(px, pz)) S.box(px, .05, pz, rng.range(.5, .95), .032, .032, mul(RUST, 1.5), { yaw: rng.range(0, TAU), roll: rng.range(-.06, .06) }); } break;
      case 'cables': { const n = rng.int(2, 3); for (let i = 0; i < n; i++) { const p = [], a0 = rot + rng.range(-.35, .35) + i * .22, thick = i ? rng.range(.034, .046) : .06; let a = a0, px = x - Math.cos(a0) * s, pz = z - Math.sin(a0) * s + i * .16; const m = 16, w = rng.range(.25, .6), f = rng.range(0, 6); for (let k = 0; k <= m; k++) { p.push([px, thick * .9 + (k % 5 === 2 ? .012 : 0), pz]); a = a0 + Math.sin(k * .62 + f) * w; px += Math.cos(a) * s * 2.3 / m; pz += Math.sin(a) * s * 2.3 / m; } if (p.some(q => !ok(q[0], q[2]))) continue; D.clip = null; for (let k = 1; k < p.length; k++) D.line(0, p[k - 1][0], p[k - 1][2], p[k][0], p[k][2], thick * 4.5, DARK, .32, 0); S.tube(p, thick, i === 1 ? [.05, .05, .055] : RUBBER, 6); D.clip = lim; const e = p[m]; S.box(e[0], .05, e[2], .13, .05, .05, mul(COPPER, 1.6), { yaw: -a }); if (i === 0 || rng.chance(.3)) { D.put(2, 'soft', e[0], e[2], 0, .4, .4, ONE, .7, 0); glow(e[0] + Math.cos(a) * .06, .09, e[2] + Math.sin(a) * .06, .42, .42, rng.next() * 9, 0, 1); } } break; }
      case 'scorch': D.put(2, 'scorch' + rng.int(0, 1), x, z, rot, s * 1.25, s * 1.25, ONE, .9, 0); break;
      case 'oil': D.put(2, 'oil' + rng.int(0, 1), x, z, rot, s * 1.1, s * 1.1, ONE, .85, 0, .16); break;
      case 'manhole': if (block.some(b => gapTo(b, x, z) < .5) || L.decor.some(q => q.kind === 'crater' && Math.hypot(q.x - x, q.z - z) < q.s * 1.2 + .5)) break; D.put(3, 'manhole', x, z, rot, .46, .46, ONE, 1, 0, .5); break;
      case 'litter': for (let i = 0; i < 15; i++) { const a = rng.range(0, TAU), q = s * Math.sqrt(rng.next()), k = rng.range(.07, .13); D.put(4, 'paper', x + Math.cos(a) * q, z + Math.sin(a) * q, rng.range(0, TAU), k, k * .8, mul([1, .97, .9], rng.range(.35, .8)), .9, 0); } for (let i = 0; i < 4; i++) { const px = x + rng.range(-s, s) * .7, pz = z + rng.range(-s, s) * .7; if (ok(px, pz)) S.box(px, .035, pz, .16, .06, .1, mul([.16, .12, .08], rng.range(.6, 1.3)), { yaw: rng.range(0, TAU), roll: rng.range(-.3, .3), jit: .2, rng }); } break;
    }
  }
  D.clip = null;
}
