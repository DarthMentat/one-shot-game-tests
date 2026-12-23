// Everything flat: streets, pavements, kerbs, piers, the Hudson, channels, yards, gardens, the kitchen floor, puddles and ground decals.
// Everything is laid out in canonical coordinates (bands run along x, progress toward -z); a mirrored level ('W') only swaps x and z when vertices are written.
// Per level: one surface mesh (texture array), one decal mesh, one relief mesh (kerbs, beams, edgings), puddles, running water and the harbour = 6 draw calls.
import { THREE, uniforms, RNG, TAU, clamp, lerp, smooth } from './shared.js';

// ---------------------------------------------------------------- noise
const TS = 1024, M = TS - 1, TILE = 16, PX = TS / TILE; // every surface tile is 1024 px = 16 units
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
const walk = (rng, x, y, a, len, step = 9, bend = .5) => { const p = [[x, y]]; let q = a; for (let l = 0; l < len; l += step) { q += rng.range(-bend, bend); q += (a - q) * .18; x += Math.cos(q) * step; y += Math.sin(q) * step; p.push([x, y]); } return p; };
function crack(rng, put, x, y, a, len, w, depth = 2) { const p = walk(rng, x, y, a, len); for (let i = 1; i < p.length; i++) put([p[i - 1], p[i]], Math.max(1, w * (1 - .75 * i / p.length))); if (depth) for (let i = 2; i < p.length - 1; i += rng.int(3, 7)) crack(rng, put, p[i][0], p[i][1], a + (rng.chance(.5) ? 1 : -1) * rng.range(.5, 1.3), len * rng.range(.2, .45), w * .6, depth - 1); }

// ---------------------------------------------------------------- tileable surfaces, painted stone by stone into four float planes
const SETT = 0, COBBLE = 1, FAN = 2, SLAB = 3, FLAG = 4, BRICK = 5, PLANK = 6, DIRT = 7, LAWN = 8, GRAVEL = 9, PALE = 10, TILES = 11, NL = 12;
let HH, TT, QQ, RR; // height (px), tone (1 = the tint of the district), warmth, roughness
/** what shows between the stones */
function bed(h, t, q, sand = .3) { for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) { const a = n1(x * 2, y * 2), b = n0(x + 77, y + 301); HH[i] = h + a * 1.2 + b * 1.5; TT[i] = t * (1 + a * .35 + b * sand); QQ[i] = q; RR[i] = .95; } }
/** rectangular stones [x, y, w, h, tone, warmth] in px */
function stones(rng, list, { gap = 3, round = 4, dome = 7, top = 5, tilt = 2, vary = .3, warm = .1, rough = .82, wob = 1.2, grain = .12, chip = 0, edge = .16 }) {
  for (const [x, y, w, h, tm = 1, wm = 0] of list) {
    const t = tm * (1 + (rng.next() - .5) * vary * 2), q = wm + (rng.next() - .5) * warm * 2, tx = (rng.next() - .5) * tilt * 2 / w, ty = (rng.next() - .5) * tilt * 2 / h, ox = rng.int(0, M), oy = rng.int(0, M), ro = rough + (rng.next() - .5) * .1, sink = rng.next() < .08 ? rng.next() * 2.5 : 0, g2 = gap / 2, X1 = Math.ceil(x + w), Y1 = Math.ceil(y + h);
    for (let py = Math.floor(y); py < Y1; py++) for (let px = Math.floor(x); px < X1; px++) {
      const lx = px + .5 - x, ly = py + .5 - y, a = n1(px, py), dx = Math.min(lx, w - lx) - g2, dy = Math.min(ly, h - ly) - g2; let d = dx < round && dy < round ? round - Math.hypot(round - dx, round - dy) : Math.min(dx, dy);
      d += a * wob; if (chip) { const c = n0(px * 2 + 90, py * 2 + 40) - .35; if (c > 0) d -= c * chip; } if (d <= 0) continue;
      const e = d < dome ? 1 - d / dome : 0, i = ((py & M) << 10) | (px & M), b = N1[(((py * 2 + oy) & M) << 10) | ((px * 2 + ox) & M)] / 127.5 - 1;
      HH[i] = top * (1 - e * e) + (lx - w / 2) * tx + (ly - h / 2) * ty + a * .7 + b * .35 - sink; TT[i] = t * (1 + a * grain + b * grain * .8 + (d < 1.2 ? -.25 : e * edge)); QQ[i] = q; RR[i] = ro + a * .05;
    }
  }
}
/** darkens / cracks the finished stones along lines */
function scars(rng, n, len, w, deep = 5) { const put = (p, ww) => { const [a, b] = p, L = Math.hypot(b[0] - a[0], b[1] - a[1]), r = Math.max(.8, ww / 2); for (let s = 0; s < L; s += .7) { const x = a[0] + (b[0] - a[0]) * s / L, y = a[1] + (b[1] - a[1]) * s / L; for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const k = ((j & M) << 10) | (i & M); if (HH[k] > -deep) { HH[k] = -deep; TT[k] *= .42; } } } }; for (let i = 0; i < n; i++) crack(rng, put, rng.range(0, TS), rng.range(0, TS), rng.range(0, TAU), len * rng.range(.5, 1.3), w, 1); }
/** large soft stains */
function weather(k = .16, wk = .04) { for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) { TT[i] *= 1 + n0(x, y) * k; QQ[i] += n0(x + 550, y + 230) * wk; } }
function courses(rng, n, w0, w1, f) { const o = [], h = TS / n; for (let j = 0; j < n; j++) { const c = []; let s = 0; while (s < TS - w0 * .6) { const w = rng.range(w0, w1); c.push(w); s += w; } const k = TS / s; let x = rng.range(0, TS); for (const w of c) { o.push(f ? f(x, j * h, w * k, h, j) : [x, j * h, w * k, h]); x += w * k; } } return o; }
function pebbles(rng, n, r0, r1, vary, warm, sq = .75) {
  for (let i = 0; i < n; i++) { const x = rng.range(0, TS), y = rng.range(0, TS), a = rng.range(r0, r1), b = a * rng.range(sq, 1), c = Math.cos(i), s = Math.sin(i), t = 1 + (rng.next() - .5) * vary * 2, q = (rng.next() - .5) * warm * 2, z = a * .8;
    for (let py = Math.floor(y - a); py <= y + a; py++) for (let px = Math.floor(x - a); px <= x + a; px++) { const dx = px + .5 - x, dy = py + .5 - y, u = (dx * c + dy * s) / a, v = (dy * c - dx * s) / b, d = u * u + v * v; if (d >= 1) continue; const k = ((py & M) << 10) | (px & M), h = z * Math.sqrt(1 - d) + 1; if (h < HH[k]) continue; HH[k] = h; TT[k] = t * (d > .7 ? .72 : 1); QQ[k] = q; RR[k] = .85; } }
}
const RECIPES = {
  [SETT](rng) { bed(-5, .36, .08); stones(rng, courses(rng, 56, 20, 31), { gap: 3, round: 5, dome: 8.5, top: 5.5, tilt: 3.4, vary: .24, warm: .07, wob: 1.6, rough: .74 }); weather(.18); },
  [COBBLE](rng) { // rounded river cobbles
    bed(-6, .34, .12, .4); const n = 48, w = TS / n, P = []; for (let i = 0; i < n * n; i++) P.push([rng.range(.14, .86), rng.range(.14, .86), 1 + (rng.next() - .5) * .62, (rng.next() - .5) * .2, rng.range(-1, 1), rng.range(-1, 1)]);
    for (let y = 0, k = 0; y < TS; y++) for (let x = 0; x < TS; x++, k++) { const a = n1(x, y), gx = (x + a * 2) / w, gy = (y + n1(x + 400, y) * 2) / w, ix = Math.floor(gx), iy = Math.floor(gy); let d1 = 9, d2 = 9, m = 0, ux = 0, uy = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((iy + j + n) % n) * n + (ix + i + n) % n, p = P[q], dx = ix + i + p[0] - gx, dy = iy + j + p[1] - gy, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; m = q; ux = dx; uy = dy; } else if (d < d2) d2 = d; }
      const s1 = Math.sqrt(d1), d = Math.min((Math.sqrt(d2) - s1) * w * .5, (.62 - s1) * w) - 1.5 + a * .8; if (d <= 0) continue; const e = d < 9 ? 1 - d / 9 : 0, p = P[m]; HH[k] = 6.5 * (1 - e * e) - (ux * p[4] + uy * p[5]) * 3 + a * .4; TT[k] = p[2] * (1 + a * .1 + (d < 1.2 ? -.25 : 0)); QQ[k] = p[3]; RR[k] = .72 + a * .05; }
    weather(.2, .05);
  },
  [FAN](rng) { // overlapping fans of small setts, two units wide
    bed(-5, .38, .06); const W = 128, R = 64, ch = 16, V = Array.from({ length: 8 * 16 * 4 * 16 }, () => [1 + (rng.next() - .5) * .46, (rng.next() - .5) * .13, rng.range(-1, 1), rng.range(-1, 1)]);
    for (let y = 0, k = 0; y < TS; y++) for (let x = 0; x < TS; x++, k++) { const a = n1(x, y), px = x + .5, py = y + .5; let j = Math.floor(py / R) + 1, dx = 0, dy = 0, c = 0, ds = 0, cut = 99; for (; ; j--) { c = Math.round((px - (j & 1) * R) / W); dx = px - (j & 1) * R - c * W; dy = j * R - py; ds = Math.hypot(dx, dy); if (ds < R) break; cut = Math.min(cut, ds - R); const s = Math.abs(dx) - W; cut = Math.min(cut, Math.hypot(s, dy) - R); }
      const v = R - ds, g = Math.min(3, Math.floor(v / ch)), rm = R - (g + .5) * ch, n = Math.max(3, Math.round(rm * Math.PI / 19)), u = (Math.atan2(dx, dy) / Math.PI + .5) * n, i = Math.floor(u), fu = u - i, fv = v - g * ch, q = V[(((j + 16) % 16) * 8 + (c + 8) % 8) * 64 + g * 16 + clamp(i, 0, 15)]; const ex = Math.min(Math.min(fu, 1 - fu) * rm * Math.PI / n, cut + 1) - 1.4, ey = Math.min(fv, ch - fv) - 1.4, r = 4.5; let d = ex < r && ey < r ? r - Math.hypot(r - ex, r - ey) : Math.min(ex, ey); d += a * .8; if (d <= 0) continue; const e = d < 7.5 ? 1 - d / 7.5 : 0; HH[k] = 5 * (1 - e * e) + (dx / R) * q[2] * 1.5 + (fv / ch - .5) * q[3] * 3 + a * .5; TT[k] = q[0] * (1 + a * .12 + (d < 1.1 ? -.22 : e * .12)); QQ[k] = q[1]; RR[k] = .72 + a * .05; }
    weather(.16);
  },
  [SLAB](rng) { bed(-6, .34, .06); stones(rng, courses(rng, 12, 66, 112), { gap: 3.4, round: 3, dome: 6, top: 3.4, tilt: 7, vary: .17, warm: .05, wob: 1.5, chip: 13, grain: .09, rough: .84, edge: .12 }); scars(rng, 16, 90, 3); weather(.15); },
  [FLAG](rng) { // random ashlar flagstones
    bed(-6, .4, .12, .4); const o = [], cut = (x, y, w, h) => { const big = Math.max(w, h); if (big > 104 || big > 62 && rng.chance(.45)) { const t = rng.range(.38, .62); if (w > h) { cut(x, y, w * t, h); cut(x + w * t, y, w * (1 - t), h); } else { cut(x, y, w, h * t); cut(x, y + h * t, w, h * (1 - t)); } } else o.push([x, y, w, h]); }; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cut(i * 256 + (j & 1) * 90, j * 256, 256, 256);
    stones(rng, o, { gap: 5, round: 5, dome: 7, top: 4, tilt: 9, vary: .22, warm: .09, wob: 2.4, chip: 16, grain: .1, rough: .86, edge: .12 }); scars(rng, 12, 70, 3); weather(.18);
  },
  [BRICK](rng) { // herringbone, bricks .25 x .5
    bed(-4, .42, 0); const o = [], n = 64; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = ((i - j) % 4 + 4) % 4; if (k === 0) o.push([i * 16, j * 16, 32, 16]); else if (k === 3) o.push([i * 16, j * 16, 16, 32]); }
    for (const b of o) { const q = rng.next(); b.push(q < .1 ? .66 : q > .93 ? 1.3 : 1, 0); } stones(rng, o, { gap: 2.6, round: 2.5, dome: 4.5, top: 3.4, tilt: 2.4, vary: .19, warm: .07, wob: 1.1, rough: .85, chip: 7 }); weather(.2);
  },
  [PLANK](rng) { // boards along v
    bed(-14, .08, 0, 0); const n = 46, w = TS / n; for (let i = 0; i < n; i++) { let y = rng.range(0, TS), s = 0; const c = []; while (s < TS - 150) { const l = rng.range(210, 430); c.push(l); s += l; } const k = TS / s; for (let l of c) { l *= k; const x = i * w, t = 1 + (rng.next() - .5) * .44, q = (rng.next() - .5) * .12, ox = rng.int(0, M), tilt = rng.range(-1, 1) * .09, end = rng.range(0, .5);
      for (let py = Math.floor(y); py < y + l; py++) for (let px = Math.floor(x); px < x + w + 1; px++) { const lx = px + .5 - x, ly = py + .5 - y, a = n1(px * 3 + ox, (py >> 2) + ox), b = n0(px * 5 + ox, (py >> 1) + ox * 3), d = Math.min(Math.min(lx, w - lx) - 1.5 + n1(ox, py) * .9, Math.min(ly, l - ly) - 1.2 + a); if (d <= 0) continue; const e = d < 3.5 ? 1 - d / 3.5 : 0, m = ((py & M) << 10) | (px & M), en = Math.min(ly, l - ly); let h = 4.5 - e * e * 3 + a * 1.3 + b * .8 + (lx - w / 2) * tilt, tt = t * (1 + a * .16 + b * .17 + e * .1) * (en < 26 ? 1 - end * (1 - en / 26) : 1); const gr = ly % 64, nx = Math.min(Math.abs(lx - 5.5), Math.abs(lx - w + 5.5)), ny = Math.abs(gr - 32), nd = Math.hypot(nx, ny); if (nd < 2) { h -= 1.5; tt = .3; } else if (nd < 4) tt *= .78; HH[m] = h; TT[m] = tt; QQ[m] = q + b * .04; RR[m] = .84; }
      y += l; } }
    weather(.2, .03);
  },
  [DIRT](rng) { for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) { const a = n1(x, y), b = n1(x * 2 + 33, y * 2), c = n0(x, y), d = n0(x * 3, y * 3 + 90); HH[i] = a * 2.6 + b * 1.4 + d * 3.5; TT[i] = .95 + c * .3 + a * .2 + b * .16 + d * .2; QQ[i] = .02 + c * .05; RR[i] = .95; } pebbles(rng, 1500, 1.8, 5, .5, .14); pebbles(rng, 2600, 1, 2, .55, .1); },
  [LAWN](rng) { bed(-3, .5, .05, .3); for (let i = 0; i < 66000; i++) { let x = rng.next() * TS, y = rng.next() * TS; const c = n0(x | 0, y | 0), a = rng.next() * TAU, l = 6 + rng.next() * 9, t = (.7 + rng.next() * .62) * (1 + c * .16), q = c * .07 + (rng.next() < .1 ? .16 : 0), dx = Math.cos(a), dy = Math.sin(a), z = i / 66000 * 4; for (let s = 0; s < l; s++) { const k = (((y | 0) & M) << 10) | ((x | 0) & M), h = z + 5 * Math.sin(s / l * 2.6); if (h > HH[k] - 1.5) { HH[k] = h; TT[k] = t * (.62 + .6 * s / l); QQ[k] = q; RR[k] = .93; } x += dx; y += dy; } } weather(.2, .05); },
  [GRAVEL](rng) { bed(-1, .7, .04, .15); pebbles(rng, 30000, 1.8, 4.4, .3, .08); weather(.13, .03); },
  [PALE](rng) { // large sawn flags with dark corner stones
    bed(-4, .42, .02); const n = 10, w = TS / n, o = [], c = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { o.push([i * w, j * w, w, w, ((i + j) & 1) ? .97 : 1.05]); c.push([i * w - 10, j * w - 10, 20, 20, .5]); }
    stones(rng, o, { gap: 2.6, round: 1.5, dome: 4, top: 2.6, tilt: 2.4, vary: .08, warm: .03, wob: .7, grain: .05, rough: .7, chip: 4, edge: .1 }); for (const [x, y, s] of c) for (let j = -12; j < 32; j++) for (let i = -12; i < 32; i++) { const u = Math.abs(i - 10) + Math.abs(j - 10); if (u < 15) { const k = (((y + j) & M) << 10) | ((x + i) & M); HH[k] = u > 12.5 ? -4 : 2.4; TT[k] = u > 12.5 ? .34 : .46 + n1(i + x | 0, j + y | 0) * .05; QQ[k] = -.05; } } scars(rng, 5, 80, 2.4, 4); weather(.12);
  },
  [TILES](rng) { bed(-3, .5, .02); const o = [], w = 32; for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) o.push([i * w, j * w, w, w, ((i + j) & 1) ? .42 : 1.18, ((i + j) & 1) ? .02 : .2]); stones(rng, o, { gap: 2.4, round: 1.5, dome: 4, top: 2.4, tilt: 1.7, vary: .1, warm: .04, wob: .6, grain: .05, rough: .52, edge: .1, chip: 3 }); scars(rng, 6, 34, 2, 3); weather(.1); },
};
const T = { A: null, N: null, nz: null, done: new Set() };
function initTextures() {
  if (T.A) return; N0 = fbm(77, [[4, 1], [8, .8], [16, .55], [32, .38], [64, .24], [128, .12]]); N1 = fbm(78, [[32, .5], [64, .8], [128, .8], [256, .6], [512, .35]]);
  const arr = (c, f) => { const t = new THREE.DataArrayTexture(new Uint8Array(TS * TS * c * NL), TS, TS, NL); t.format = f; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t; }; T.A = arr(4, THREE.RGBAFormat); T.N = arr(2, THREE.RGFormat);
  const n = 512, d = new Uint8Array(n * n * 4); for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) { d[k] = N0[y * 2 * TS + x * 2]; d[k + 1] = N0[(((y * 2 + 331) & M) << 10) | ((x * 2 + 677) & M)]; d[k + 2] = N1[y * 2 * TS + x * 2]; d[k + 3] = N1[(((y * 2 + 503) & M) << 10) | ((x * 2 + 219) & M)]; }
  const t = T.nz = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
}
/** colour plane: sqrt(tone / 2.5), warmth, height, roughness; normal plane: xy */
function needLayers(ids) {
  let fresh = false; for (const id of ids) {
    if (T.done.has(id)) continue; T.done.add(id); fresh = true; HH ??= new Float32Array(TS * TS); TT ??= new Float32Array(TS * TS); QQ ??= new Float32Array(TS * TS); RR ??= new Float32Array(TS * TS); RECIPES[id](new RNG(900 + id * 17));
    const A = T.A.image.data, N = T.N.image.data; let p = id * TS * TS * 4, q = id * TS * TS * 2;
    for (let y = 0, i = 0; y < TS; y++) { const u = ((y - 1) & M) << 10, d = ((y + 1) & M) << 10, r = y << 10; for (let x = 0; x < TS; x++, i++) { A[p++] = Math.min(255, 255 * Math.sqrt(Math.max(.03, TT[i]) / 2.5)); A[p++] = clamp(128 + QQ[i] * 255, 0, 255); A[p++] = clamp(128 + HH[i] * 9, 0, 255); A[p++] = clamp(RR[i] * 255, 0, 255); const nx = (HH[r | ((x - 1) & M)] - HH[r | ((x + 1) & M)]) * .2, ny = (HH[u | x] - HH[d | x]) * .2, l = 127 / Math.sqrt(nx * nx + ny * ny + 1); N[q++] = 128 + nx * l; N[q++] = 128 + ny * l; } }
    if (T.up) { T.A.addLayerUpdate(id); T.N.addLayerUpdate(id); }
  }
  if (fresh) { T.A.needsUpdate = T.N.needsUpdate = true; T.N.onUpdate = () => { T.up = true; }; }
}

// ---------------------------------------------------------------- decal atlas: 8 x 8 cells of 256 px
let atlas = null; const CELL = {};
function initAtlas() {
  if (atlas) return atlas; const S = 2048, g = canvas(S), rng = new RNG(4242), rr = (a, b) => rng.range(a, b); g.lineCap = g.lineJoin = 'round';
  const at = (name, c, r, w, h, f) => { CELL[name] = [c / 8 + .003, r / 8 + .003, (c + w) / 8 - .003, (r + h) / 8 - .003]; g.save(); g.beginPath(); g.rect(c * 256, r * 256, w * 256, h * 256); g.clip(); g.translate(c * 256 + w * 128, r * 256 + h * 128); f(w * 128, h * 128); g.restore(); };
  const blob = (x, y, r, col, a, hard = 0) => { const q = g.createRadialGradient(x, y, r * hard, x, y, r); q.addColorStop(0, css(...col, a)); q.addColorStop(1, css(...col, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); }, stroke = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke(); };
  const pol = (R) => { const a = rr(0, TAU), d = R * Math.sqrt(rng.next()); return [Math.cos(a) * d, Math.sin(a) * d]; };
  for (let v = 0; v < 3; v++) at('crack' + v, v * 2, 0, 2, 2, R => { const L = [], n = v === 2 ? 4 : 2, a0 = rr(0, 6); for (let i = 0; i < n; i++) crack(rng, (p, w) => L.push([p, w]), rr(-14, 14), rr(-14, 14), a0 + i * TAU / n + rr(-.5, .5), R * .84, 15 - v * 2, 2); for (const [d, col, k] of [[5, grey(150, .22), .8], [0, grey(7, .92), 1]]) for (const [p, w] of L) stroke([[p[0][0] + d, p[0][1] + d], [p[1][0] + d, p[1][1] + d]], w * k, col); });
  for (const [v, c, r] of [[0, 6, 0], [1, 0, 2]]) at('stain' + v, c, r, 2, 2, R => { for (let i = 0; i < 26; i++) { const [x, y] = pol(R * .55); blob(x, y, R * rr(.16, .42), [16, 15, 14], .17, .55); } for (let i = 0; i < 16; i++) { const [x, y] = pol(R * .88); blob(x, y, R * rr(.02, .06), [14, 13, 12], .5, .7); } });
  for (let v = 0; v < 2; v++) at('straw' + v, 2 + v * 2, 2, 2, 2, R => { for (let i = 0; i < 26; i++) { const [x, y] = pol(R * .6); blob(x, y, R * .3, [92, 74, 40], .10); } for (let i = 0; i < 560; i++) { const [x, y] = pol(R * (i % 3 ? .62 : .9)), a = rr(0, TAU), l = rr(16, 52), k = rr(.45, 1.15), b = rr(-8, 8); stroke([[x, y], [x + Math.cos(a) * l * .5 - Math.sin(a) * b, y + Math.sin(a) * l * .5 + Math.cos(a) * b], [x + Math.cos(a) * l, y + Math.sin(a) * l]], rr(4, 7.5), css(196 * k, 164 * k, 96 * k, .96)); } });
  const leaf = (x, y, a, l, w, col) => { const c = Math.cos(a), s = Math.sin(a), q = (u, v) => [x + u * c - v * s, y + u * s + v * c]; g.fillStyle = col; g.beginPath(); g.moveTo(...q(-l, 0)); g.quadraticCurveTo(...q(0, -w * 1.5), ...q(l, 0)); g.quadraticCurveTo(...q(0, w * 1.5), ...q(-l, 0)); g.fill(); };
  at('leaves', 6, 2, 2, 2, R => { for (let i = 0; i < 150; i++) { const [x, y] = pol(R * (i % 3 ? .6 : .88)), k = rr(.5, 1.15), c = rng.pick([[150, 100, 48], [126, 72, 36], [116, 106, 52], [90, 58, 36]]), a = rr(0, TAU), l = rr(15, 25); leaf(x + 5, y + 5, a, l, l * .5, 'rgba(6,6,8,.5)'); leaf(x, y, a, l, l * .5, css(c[0] * k, c[1] * k, c[2] * k)); stroke([[x - Math.cos(a) * l * .7, y - Math.sin(a) * l * .7], [x + Math.cos(a) * l * .8, y + Math.sin(a) * l * .8]], 2.4, css(c[0] * k * .55, c[1] * k * .55, c[2] * k * .5)); } });
  for (let v = 0; v < 2; v++) at('news' + v, v, 4, 1, 1, R => { // newspaper sheet: crumpled outline, headline, columns, fold
    const W = R * .84, H = R * .66, E = []; for (const [x0, y0, x1, y1] of [[-W, -H, W, -H], [W, -H, W, H], [W, H, -W, H], [-W, H, -W, -H]]) for (let i = 0; i < 6; i++) E.push([lerp(x0, x1, i / 6) + rr(-7, 7), lerp(y0, y1, i / 6) + rr(-7, 7)]); g.save(); g.translate(6, 7); poly(E, 'rgba(4,4,6,.6)'); g.restore(); poly(E, '#c9c3b4'); g.save(); g.beginPath(); for (const p of E) g.lineTo(...p); g.clip(); g.fillStyle = '#4c4943'; for (const s of [-1, 1]) { const x0 = s < 0 ? -W + 9 : 9, w = W - 18; g.fillRect(x0, -H + 10, w, s < 0 ? 24 : 12); g.fillRect(x0, -H + (s < 0 ? 42 : 30), w * .8, 7); for (let c = 0; c < 2; c++) { if (c && (s > 0) !== !!v) { g.fillStyle = '#6e6a62'; g.fillRect(x0 + w * .53, -H + 58, w * .45, 48); g.fillStyle = '#4c4943'; } for (let y = -H + (c && (s > 0) !== !!v ? 116 : 58); y < H - 12; y += 11) g.fillRect(x0 + c * w * .53, y, w * rr(.32, .45), 5); } } const q = g.createLinearGradient(-26, 0, 26, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(.48, 'rgba(0,0,0,.38)'); q.addColorStop(.52, 'rgba(255,255,255,.4)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-26, -H, 52, H * 2); for (let i = 0; i < 4; i++) blob(rr(-W, W), rr(-H, H), R * .4, [90, 80, 62], .25); g.restore(); });
  at('scrap', 2, 4, 1, 1, R => { const E = [], n = 9; for (let i = 0; i < n; i++) { const a = i / n * TAU, r = R * rr(.45, .86); E.push([Math.cos(a) * r, Math.sin(a) * r * .8]); } g.save(); g.translate(8, 9); poly(E, 'rgba(4,4,6,.6)'); g.restore(); poly(E, '#cfc8b8'); poly([E[0], E[1], E[2], [0, 0]], '#a39c8c'); poly([E[4], E[5], [10, 8]], '#e2dccd'); });
  at('grate', 3, 4, 2, 1, (R, H) => { g.fillStyle = grey(8, .9); g.fillRect(-R * .97, -H * .95, R * 1.94, H * 1.9); g.fillStyle = grey(116); g.fillRect(-R * .93, -H * .87, R * 1.86, H * 1.74); g.fillStyle = grey(58); g.fillRect(-R * .87, -H * .75, R * 1.74, H * 1.5); for (let i = 0; i < 13; i++) { g.fillStyle = grey(4); g.fillRect(-R * .84 + i * R * .131, -H * .7, R * .078, H * 1.4); } g.fillStyle = grey(104); g.fillRect(-R * .87, -7, R * 1.74, 14); });
  at('coalhole', 5, 4, 1, 1, R => { const c = (r, v, a = 1) => { g.fillStyle = grey(v, a); g.beginPath(); g.arc(0, 0, R * r, 0, TAU); g.fill(); }; c(.97, 8, .85); c(.9, 118); c(.8, 14); c(.75, 84); for (let k = 0; k < 3; k++) for (let i = 0, n = 5 + k * 6; i < n; i++) { const a = i / n * TAU + k * .3, r = R * (.2 + k * .2); g.fillStyle = grey(k & 1 ? 128 : 26); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 10, 0, TAU); g.fill(); } });
  at('drain', 6, 4, 1, 1, R => { g.fillStyle = grey(8, .9); g.fillRect(-R * .92, -R * .92, R * 1.84, R * 1.84); g.fillStyle = grey(108); g.fillRect(-R * .84, -R * .84, R * 1.68, R * 1.68); g.fillStyle = grey(4); for (let j = 0; j < 2; j++) for (let i = 0; i < 5; i++) g.fillRect(-R * .7 + i * R * .3, -R * .7 + j * R * .74, R * .19, R * .64); });
  at('dung', 7, 4, 1, 1, R => { blob(0, 0, R * .95, [40, 30, 18], .55, .3); for (let i = 0; i < 26; i++) { const [x, y] = pol(R * .55), k = rr(.6, 1.2), r = rr(12, 24); g.fillStyle = css(66 * k, 50 * k, 30 * k); g.beginPath(); g.ellipse(x, y, r, r * .8, rr(0, 3), 0, TAU); g.fill(); g.fillStyle = css(104 * k, 82 * k, 50 * k, .8); g.beginPath(); g.ellipse(x - 4, y - 5, r * .5, r * .35, 0, 0, TAU); g.fill(); } });
  for (let v = 0; v < 2; v++) at('moss' + v, v, 5, 1, 1, R => { for (let i = 0; i < 26; i++) { const [x, y] = pol(R * .55); blob(x, y, R * rr(.12, .34), [58, 72, 38], .4, .5); } for (let i = 0; i < 420; i++) { const [x, y] = pol(R * .78), k = rr(.5, 1.3); g.fillStyle = css(84 * k, 102 * k, 50 * k, .7); g.fillRect(x, y, rr(4, 9), rr(4, 9)); } });
  at('mud', 2, 5, 2, 2, R => { for (let i = 0; i < 34; i++) { const [x, y] = pol(R * .56); blob(x, y, R * rr(.14, .4), [52, 44, 34], .3, .6); } for (let i = 0; i < 260; i++) { const [x, y] = pol(R * .8), k = rr(.5, 1.2); g.fillStyle = css(66 * k, 56 * k, 44 * k, .6); g.fillRect(x, y, rr(4, 12), rr(4, 9)); } });
  const PL = [[70, 92, 50], [92, 104, 62], [58, 80, 62], [88, 86, 48]]; for (let v = 0; v < 4; v++) at('plant' + v, 4 + v, 5, 1, 1, R => { const c = PL[v], n = v === 1 ? 46 : 32; blob(0, 0, R * .9, [6, 8, 7], .7, .45); for (let i = 0; i < n; i++) { const t = 1 - i / n, a = i * 2.4 + rr(-.2, .2), d = R * .56 * Math.sqrt(t), k = lerp(1.35, .55, t) * rr(.85, 1.15), l = v === 1 ? 40 : 30; leaf(Math.cos(a) * d, Math.sin(a) * d, a, l, l * (v === 1 ? .22 : .52), css(c[0] * k, c[1] * k, c[2] * k)); } if (v === 2 || v === 3) for (let i = 0; i < 13; i++) { const [x, y] = pol(R * .6); g.fillStyle = v === 2 ? css(178, 170, 158) : css(148, 92, 84); for (let j = 0; j < 5; j++) { g.beginPath(); g.arc(x + Math.cos(j * 1.257) * 8, y + Math.sin(j * 1.257) * 8, 7, 0, TAU); g.fill(); } g.fillStyle = '#8a7448'; g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); } });
  for (let v = 0; v < 2; v++) at('tuft' + v, v, 6, 1, 1, R => { blob(0, 0, R * .5, [10, 12, 8], .5); for (let i = 0; i < 150; i++) { const [x, y] = pol(R * .5), b = Math.atan2(y, x) + rr(-.8, .8), l = rr(18, 58), k = rr(.45, 1.2); stroke([[x, y], [x + Math.cos(b) * l, y + Math.sin(b) * l]], rr(4, 8), css(98 * k, 108 * k, 60 * k, .95)); } });
  at('leaf', 4, 6, 1, 1, R => { leaf(7, 9, .3, R * .8, R * .42, 'rgba(6,6,8,.55)'); leaf(0, 0, .3, R * .8, R * .42, '#c0b0a0'); stroke([[-R * .7, -R * .2], [R * .74, R * .22]], 9, '#6c5c50'); });
  at('scales', 5, 6, 2, 1, (R, H) => { for (let i = 0; i < 150; i++) { const [x, y] = pol(H * .92), k = rr(.6, 1.1); g.fillStyle = css(176 * k, 190 * k, 200 * k, .9); g.beginPath(); g.ellipse(x * 1.9, y, rr(5, 9), rr(3, 6), rr(0, 3), 0, TAU); g.fill(); } });
  at('soft', 7, 6, 1, 1, R => blob(0, 0, R * .98, [255, 255, 255], 1, .05));
  at('rut', 0, 7, 4, 1, (R, H) => { for (let i = 0; i < 90; i++) { const x = rr(-R, R), l = rr(40, 150), y = rr(-H, H) * .4; const q = g.createLinearGradient(0, y - 34, 0, y + 34); q.addColorStop(0, 'rgba(12,11,10,0)'); q.addColorStop(.5, 'rgba(12,11,10,.13)'); q.addColorStop(1, 'rgba(12,11,10,0)'); g.fillStyle = q; for (const o of [-2 * R, 0, 2 * R]) g.fillRect(x + o - l, y - 34, l * 2, 68); } });
  at('grime', 4, 7, 2, 1, (R, H) => { for (let i = 0; i < 70; i++) { const x = rr(-R, R), r = H * rr(.2, 1.1); blob(x, -H, r, [14, 13, 12], .22, .3); blob(x + (x > 0 ? -2 : 2) * R, -H, r, [14, 13, 12], .22, .3); } }); // dark along the upper edge (v = 0)
  at('white', 7, 7, 1, 1, R => { g.fillStyle = '#fff'; g.fillRect(-R, -R, R * 2, R * 2); }); { const [a, b, c, d] = CELL.white; CELL.white = [(a + c) / 2, (b + d) / 2]; }
  atlas = new THREE.CanvasTexture(g.canvas); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; atlas.flipY = false; return atlas;
}

// ---------------------------------------------------------------- materials (shared by all levels)
const U = { tA: { value: null }, tN: { value: null }, uNz: { value: null }, uWet: { value: .5 }, uTime: uniforms.uTime }; let MAT = null;
const COMMON = `varying vec3 vWp; uniform sampler2D uNz; uniform float uWet, uTime;
  float wetAt(vec2 p){ float n=texture2D(uNz,p/37.).r*.6+texture2D(uNz,p/11.+.37).g*.4; return smoothstep(.72-uWet*.22,.86-uWet*.14,n); }`;
// mirror image of every active lamp (it follows lamp.level already) as a wavering streak pointing at the camera
const STREAKS = `vec3 streaks(vec3 P, vec2 off, float wd, float ln, float far){ vec3 s=vec3(0.);
  #if NUM_POINT_LIGHTS > 0
    vec3 R=reflect(vec3(0.,0.,-1.),(viewMatrix*vec4(0.,1.,0.,0.)).xyz), al=normalize(cross(R,vec3(1.,0.,0.)));
    for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 c=pointLights[i].color; float li=max(c.r,max(c.g,c.b)); if(li<.01) continue; vec3 L=pointLights[i].position-P; float d=dot(L,R); if(d<=0.) continue; vec3 q=L-R*d; float a=q.x+off.x, b=dot(q,al)+off.y;
      s+=c/li*min(li,14.)*smoothstep(far,far*.3,d)*(.62*exp(-a*a/(wd*wd)-b*b/(ln*ln))+.085*exp(-a*a/1.6-b*b/12.)); }
  #endif
  return s; }`;
function patch(mat, key, { attrs = '', vert = '', pars = '', map = '', rough = '', normal = '', out = '' }) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; ${attrs}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvWp=position; ${vert}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\n${pars}`).replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${STREAKS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${map}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`);
  }; mat.customProgramCacheKey = () => 'cwh-ground-' + key; return mat;
}
function initMaterials() {
  if (MAT) return MAT; initTextures(); U.tA.value = T.A; U.tN.value = T.N; U.uNz.value = T.nz; const std = o => new THREE.MeshStandardMaterial({ metalness: 0, vertexColors: true, ...o });
  const flat = (n, o = {}) => ({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 2, ...o }); MAT = {};
  // aG = (layer A, layer B, mix, grime), aW = (wetness, polish, raggedness of the mix), aC = tint of B
  MAT.surface = patch(std({}), 'surface', {
    attrs: 'attribute vec4 aG; attribute vec3 aW, aC; varying vec4 vG; varying vec3 vW, vC; varying vec2 vGu;', vert: 'vG=aG; vW=aW; vC=aC; vGu=uv;',
    pars: `uniform mediump sampler2DArray tA, tN; varying vec4 vG; varying vec3 vW, vC; varying vec2 vGu; float gWet, gB; vec4 gA; vec2 gNa, gNb;
      mat3 tbn(vec3 e, vec3 N, vec2 u){ vec3 a=dFdx(e),b=dFdy(e); vec2 s=dFdx(u),t=dFdy(u); vec3 p=cross(b,N),q=cross(N,a),X=p*s.x+q*t.x,Y=p*s.y+q*t.y; float d=max(dot(X,X),dot(Y,Y)); float k=d==0.?0.:inversesqrt(d); return mat3(X*k,Y*k,N); }`,
    map: `{ vec2 p=vWp.xz+vWp.y*vec2(.6,.8); vec3 ua=vec3(vGu,floor(vG.x+.5)), ub=vec3(vWp.xz/16.,floor(vG.y+.5)); vec4 a=texture(tA,ua), b=texture(tA,ub); gNa=texture(tN,ua).xy*2.-1.; gNb=texture(tN,ub).xy*2.-1.;
      float m1=texture2D(uNz,p/63.).r-.5, m2=texture2D(uNz,p/19.+.21).g-.5, m3=texture2D(uNz,p/6.1).r-.5, m4=texture2D(uNz,p/2.3+.4).b-.5, k4=4.*vG.z*(1.-vG.z);
      float k=vG.z+k4*(vW.z*(m3*1.5+m4*.8)+(b.b-a.b)*.9); gB=smoothstep(.44,.56,k); gA=mix(a,b,gB); vec3 tint=mix(diffuseColor.rgb,vC,gB);
      float w=gA.g-.5, tone=gA.r*gA.r*2.5; vec3 c=tint*tone*(1.+w*vec3(1.,.08,-1.05)); c*=(1.+m1*.9)*(1.+m2*.8)*(1.+m3*.42); c*=1.+vec3(.14,.02,-.12)*(m2+m3*.6);
      float gr=clamp(vG.w*(.75+m3*1.5+m4*.7+m2),0.,.86); c*=1.-gr*(1.-.35*gA.b); c*=1.+vW.y*.22*(gA.b-.3); gWet=clamp(wetAt(p)*(1.25-gA.b*.55)+vW.x*(.75+m3*1.3+m4*.5),0.,1.); c*=1.-.42*gWet; diffuseColor.rgb=max(c,0.); }`,
    rough: 'roughnessFactor=mix(gA.a-vW.y*.16,.3,gWet*.75);',
    normal: `{ vec3 N0=normal; float f=(1.-.4*gWet)*(1.-.35*vW.y); vec3 q=vec3(gNa*f,0.); q.z=sqrt(max(0.,1.-dot(q.xy,q.xy))); vec3 r=vec3(gNb*f,0.); r.z=sqrt(max(0.,1.-dot(r.xy,r.xy))); vec3 A=tbn(-vViewPosition,N0,vGu)*q, B=tbn(-vViewPosition,N0,vWp.xz/16.)*r; normal=normalize(mix(A,B,gB)); }`,
    out: 'if(gWet>.02){ vec2 w=texture2D(uNz,vWp.xz*.9).ba-.5; outgoingLight+=streaks(-vViewPosition,(w+(gNa*.35))*vec2(.9,1.5),.34,1.5,9.)*gWet*(.25+gA.b*1.1)*.0100; }',
  });
  MAT.decal = patch(std({ map: initAtlas(), ...flat(1) }), 'decal', {
    attrs: 'attribute vec2 aW; varying vec2 vW;', vert: 'vW=aW;', pars: 'varying vec2 vW; float gWet;',
    map: `{ vec2 p=vWp.xz; float n=.5+(texture2D(uNz,p*.21).g-.5)*.8+(texture2D(uNz,p*.55).b-.5)*.8+(texture2D(uNz,p*1.7).a-.5)*.35; if(vW.y>0.) diffuseColor.a*=smoothstep(vW.y-.13,vW.y+.13,n); gWet=wetAt(p); diffuseColor.rgb*=(1.-.3*gWet)*(.74+.52*texture2D(uNz,p*.9).b); }`,
    rough: 'roughnessFactor=mix(vW.x,.35,gWet*.6);',
  });
  // aP = (local x, z; seed; kind 0 rain puddle | 1 fishy slick | 2 oily slick)
  MAT.puddle = patch(std({ vertexColors: false, ...flat(2) }), 'puddle', {
    attrs: 'attribute vec4 aP; varying vec4 vP;', vert: 'vP=aP;', pars: 'varying vec4 vP; float gW; vec2 gR;',
    map: `{ vec2 p=vWp.xz; float t=uTime, n=texture2D(uNz,p*.085+vP.z).r*.5+texture2D(uNz,p*.21+vP.z).g*.35+texture2D(uNz,p*.5).b*.15, l=length(vP.xy), f=.86-l+(n-.5)*2.2; f=min(f,(1.32-l)*2.); gW=smoothstep(.05,.115,f); float damp=smoothstep(-.20,.08,f);
      vec2 a=texture2D(uNz,p*.23+t*vec2(.011,.007)).rg-.5, b=texture2D(uNz,p*.55-t*vec2(.017,-.013)).gr-.5, c=texture2D(uNz,p*.8+t*vec2(-.02,.031)).ab-.5; gR=a*.75+b*.5+c*.22; diffuseColor.rgb=mix(vec3(.012,.012,.012),vec3(.012,.015,.019),gW); diffuseColor.a=mix(damp*.5,vP.w>.5?.74:.86,gW); }`,
    rough: 'roughnessFactor=mix(.5,.34,gW);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.05*gW);',
    out: `{ float br=.80+.9*gR.y+.5*gR.x; outgoingLight-=reflectedLight.directSpecular*.8*gW; outgoingLight+=streaks(-vViewPosition,gR*vec2(.42,.9),.20,1.25,11.)*gW*max(br,.1)*.085; float sky=texture2D(uNz,vWp.xz*.05+.3+gR*.02).r; float cl=smoothstep(.36,.68,sky+gR.y*.22); outgoingLight+=mix(vec3(.0016,.0024,.0038),vec3(.010,.0145,.0225),cl)*gW*(1.+gR.x*1.6); outgoingLight+=vec3(.012,.013,.014)*smoothstep(.0,.3,gW)*smoothstep(1.,.7,gW)*1.5;
      if(vP.w>.5){ vec2 q=vWp.xz; float s=texture2D(uNz,q*.42+.13).b*.55+texture2D(uNz,q*.31+gR*.03).r*.45; vec3 lit=(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/max(diffuseColor.rgb,vec3(.002))*.8+vec3(.02,.026,.034);
        if(vP.w<1.5){ vec2 g=q*13., i=floor(g), u=fract(g)-.5; float h=fract(sin(dot(i,vec2(12.9898,78.233)))*43758.5453), h2=fract(h*57.31); float tw=.45+.55*sin(uTime*(1.2+h*2.)+h*40.); float sc=step(.72,h)*smoothstep(.5,.2,length(u+(h2-.5)*.3)*(1.+h2)); outgoingLight+=lit*vec3(.75,.88,1.)*sc*(.35+tw*.9)*gW*smoothstep(1.2,.5,length(vP.xy)); float fm=abs(fract(s*7.+gR.x*.5)-.5); vec3 hu=.5+.5*cos(s*30.+vec3(0.,2.1,4.2)); outgoingLight+=lit*(mix(vec3(.6),hu,.5)*smoothstep(.13,.0,fm)*.34+vec3(.035,.045,.055)*smoothstep(.42,.6,s))*gW; }
        else { float ph=s*26.+gR.x*3.; vec3 ir=.5+.5*cos(ph+vec3(0.,2.1,4.2)); outgoingLight+=lit*mix(vec3(.45),ir,.62)*smoothstep(.40,.56,s)*.34*gW; } } }`,
  });
  // running water: aP = (distance along the flow, 0..1 across, width, 0 gutter | 1 channel)
  MAT.flow = patch(std({ roughness: .3 }), 'flow', {
    attrs: 'attribute vec4 aP; varying vec4 vP;', vert: 'vP=aP;', pars: 'varying vec4 vP; vec2 gR; float gF, gS;',
    map: `{ float t=uTime, w=vP.y*vP.z, big=vP.w; float mid=1.-abs(vP.y*2.-1.), v=mix(1.9,1.35,big); vec2 a=vec2(vP.x-t*v,w), wob=vec2(0.,(texture2D(uNz,vec2(vP.x*.05-t*.05,.3)).r-.5)*.5);
      float s1=texture2D(uNz,(a+wob)*vec2(.055,.42)).b, s2=texture2D(uNz,(a*vec2(1.,1.)-vec2(t*.9,0.)+wob)*vec2(.09,.75)+.37).a, s3=texture2D(uNz,vec2(vP.x-t*v*.8,w)*vec2(.16,.5)+.7).g, s4=texture2D(uNz,(a+wob)*vec2(.34,1.1)).a;
      gS=s1*.5+s2*.5; gR=vec2(s2-.5,s1-.5); float e=smoothstep(.34,.0,mid)*(big>.5?.7:1.); gF=smoothstep(.53,.64,gS+(s3-.5)*.5+e*.10)*.9+smoothstep(.60,.76,s4*.55+s3*.5+e*.16)*.8; gF=clamp(gF,0.,1.); float dk=smoothstep(.30,.55,gS);
      diffuseColor.rgb=mix(diffuseColor.rgb*mix(.6,1.5,dk),vec3(.46,.51,.54),gF*.9); }`,
    rough: 'roughnessFactor=mix(.24,.7,gF);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.9);',
    out: `outgoingLight+=streaks(-vViewPosition,gR*vec2(1.6,2.6),.26,1.7,11.)*(.25+smoothstep(.42,.62,gS)*1.3)*(1.-gF*.6)*.050; outgoingLight+=vec3(.075,.098,.118)*gF+vec3(.010,.016,.024)*smoothstep(.45,.6,gS);`,
  });
  MAT.water = patch(std({}), 'water', {
    attrs: 'attribute float aF; varying float vF;', vert: 'vF=aF;', pars: 'varying float vF; vec2 gR; float gC, gF;',
    map: `{ vec2 p=vWp.xz; float t=uTime; vec4 a=texture2D(uNz,p*.041+t*vec2(.0045,.003)), b=texture2D(uNz,p*.12+t*vec2(-.009,.008)), c=texture2D(uNz,p*.31+t*vec2(.017,-.013)); gR=(a.rg-.5)*1.1+(b.gr-.5)*.9+(c.rg-.5)*.5; gC=(a.r-.5)+(b.g-.5)*.8+(c.r-.5)*.6; diffuseColor.rgb*=1.+gC*1.6;
      float n=texture2D(uNz,p*.26+gR*.05+t*vec2(.006,-.004)).b*.5+texture2D(uNz,p*.09-t*vec2(.004,.003)).a*.5, lap=.5+.5*sin(t*1.1+a.r*14.); gF=smoothstep(.62,.72,n+vF*(.10+.10*lap)+max(0.,vF-.75)*.3); gF*=.35+.65*vF; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.29,.30),gF*.75); }`,
    rough: 'roughnessFactor=mix(.2,.8,gF);', normal: 'normal=normalize(normal+(viewMatrix*vec4(gR.x,0.,gR.y,0.)).xyz*.30);',
    out: `{ outgoingLight-=reflectedLight.directSpecular*.9; vec2 s=vec2(vWp.x-vWp.z,vWp.x+vWp.z)*.7071; float rp=texture2D(uNz,s*vec2(.10,.42)+uTime*vec2(.006,-.012)).b*.6+texture2D(uNz,s*vec2(.21,.71)-uTime*vec2(.009,.007)).a*.4; float br=smoothstep(.47,.60,rp)*1.5+.06; vec3 sk=streaks(-vViewPosition,vec2((rp-.5)*1.3+gR.x*.14,gR.y*.35),.27,2.5,15.); sk/=1.+.16*max(sk.r,max(sk.g,sk.b)); outgoingLight+=sk*br*.085*(1.-gF*.5); outgoingLight+=vec3(.012,.019,.028)*smoothstep(.44,.66,rp)*(.5+gC); float g=texture2D(uNz,s*vec2(.16,.62)+uTime*vec2(.012,-.02)).b*.55+texture2D(uNz,s*vec2(.23,.8)-uTime*vec2(.015,.01)).a*.45; outgoingLight+=vec3(.20,.27,.38)*smoothstep(.64,.78,g+gC*.12)*.40; outgoingLight+=vec3(.0045,.0075,.0115)*(1.+gC*2.); }`,
  });
  // relief: aK = 0 stone, 1 timber (grain along the longest side comes from the colours)
  MAT.solid = patch(std({ roughness: .86 }), 'solid', { map: '{ vec2 p=vWp.xz+vWp.y*vec2(1.1,.7); diffuseColor.rgb*=.60+.42*texture2D(uNz,p*.13).r+.36*texture2D(uNz,p*.7).b+.22*texture2D(uNz,p*1.9).a; }' });
  return MAT;
}

// ---------------------------------------------------------------- mesh building
const lin = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; }, mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], greyed = (c, t) => { const m = c[0] * .3 + c[1] * .55 + c[2] * .15; return mix3(c, [m, m, m], t); };
let FL = false; // mirrored level: swap x and z of everything written
class Buf {
  constructor(spec) { this.spec = spec; this.n = 0; this.I = []; for (const k in spec) this[k] = []; }
  pos(x, y, z, nx, ny, nz) { if (FL) { this.position.push(z, y, x); this.normal.push(nz, ny, nx); } else { this.position.push(x, y, z); this.normal.push(nx, ny, nz); } this.n++; }
  tri(a, b, c) { if (FL) this.I.push(a, c, b); else this.I.push(a, b, c); }
  fan(n) { const a = this.n - n; for (let i = 1; i < n - 1; i++) this.tri(a, a + i, a + i + 1); }
  build() { if (!this.n) return null; const g = new THREE.BufferGeometry(); for (const k in this.spec) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this[k]), this.spec[k])); g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); g.computeBoundingSphere(); return g; }
}
const V = { mix: 0, grime: 0, wet: 0, pol: 0, rag: 1, nx: 0, nz: 0, k: 1 };
class Surface extends Buf {
  constructor() { super({ position: 3, normal: 3, uv: 2, color: 3, aG: 4, aW: 3, aC: 3 }); }
  /** o: {y, a (layer), ta (tint), b, tb, ox, oz, s (texture scale), swap, sx, sz (grid step), f(x, z, V)} */
  floor(x0, z0, x1, z1, o) {
    if (x1 - x0 < .004 || z1 - z0 < .004) return; const nx = Math.max(1, Math.ceil((x1 - x0) / (o.sx || 1.3) - .01)), nz = Math.max(1, Math.ceil((z1 - z0) / (o.sz || o.sx || 1.3) - .01)), base = this.n, k = (o.s || 1) / TILE, y = o.y || 0, B = o.b ?? DIRT, ta = o.ta, tb = o.tb || ta;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz), u = (x - (o.ox || 0)) * k, v = (z - (o.oz || 0)) * k; V.mix = V.grime = V.wet = V.pol = V.nx = V.nz = 0; V.rag = V.k = 1; if (o.f) o.f(x, z, V);
      const l = 1 / Math.sqrt(1 + V.nx * V.nx + V.nz * V.nz); this.pos(x, y, z, V.nx * l, l, V.nz * l); if (o.swap) this.uv.push(v, u); else this.uv.push(u, v); this.color.push(ta[0] * V.k, ta[1] * V.k, ta[2] * V.k); this.aG.push(o.a, B, clamp(V.mix, 0, 1), V.grime); this.aW.push(V.wet, V.pol, V.rag); this.aC.push(tb[0] * V.k, tb[1] * V.k, tb[2] * V.k);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + nx + 1; this.tri(a, b, b + 1); this.tri(a, b + 1, a + 1); }
  }
}
const _c = Array.from({ length: 8 }, () => [0, 0, 0]), FACES = [[2, 6, 7, 3], [1, 3, 7, 5], [4, 5, 7, 6], [0, 4, 6, 2], [0, 2, 3, 1]], FSH = [1.12, .9, .8, .8, .7]; // corner index = x + 2y + 4z; the first three are the visible ones
class Solid extends Buf {
  constructor() { super({ position: 3, normal: 3, color: 3 }); }
  quad(a, b, c, d, col, k = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (const p of [a, b, c, d]) { this.pos(p[0], p[1], p[2], x, y, z); this.color.push(col[0] * k, col[1] * k, col[2] * k); } this.fan(4);
  }
  /** box by centre and full size; yaw about y, then pitch about its x and roll about its z; jit displaces the corners */
  box(x, y, z, w, h, d, col, { yaw = 0, pitch = 0, roll = 0, jit = 0, rng = null } = {}) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    for (let i = 0; i < 8; i++) { let a = (i & 1 ? .5 : -.5) * w, b = (i & 2 ? .5 : -.5) * h, c = (i & 4 ? .5 : -.5) * d; if (jit) { a *= 1 - rng.next() * jit; b *= 1 - rng.next() * jit; c *= 1 - rng.next() * jit; } const a1 = a * cr - b * sr, b1 = a * sr + b * cr, b2 = b1 * cp - c * sp, c2 = b1 * sp + c * cp, q = _c[i]; q[0] = x + a1 * cy + c2 * sy; q[1] = y + b2; q[2] = z - a1 * sy + c2 * cy; }
    for (let f = 0; f < (yaw ? 5 : 3); f++) { const q = FACES[f]; this.quad(_c[q[0]], _c[q[1]], _c[q[2]], _c[q[3]], col, FSH[f]); }
  }
  span(x0, y0, z0, x1, y1, z1, col, o) { this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, o); }
  /** dressed stone or squared beam: worn (bevelled) upper edges, only the visible sides */
  dressed(x0, y0, z0, x1, y1, z1, col, b = .03) {
    const h = y1 - b, a0 = x0 + b, a1 = x1 - b, c0 = z0 + b, c1 = z1 - b; this.quad([a0, y1, c0], [a0, y1, c1], [a1, y1, c1], [a1, y1, c0], col, 1.1);
    this.quad([a0, y1, c1], [x0, h, z1], [x1, h, z1], [a1, y1, c1], col, 1.3); this.quad([a1, y1, c1], [x1, h, z1], [x1, h, z0], [a1, y1, c0], col, 1.3); this.quad([a0, y1, c0], [a1, y1, c0], [x1, h, z0], [x0, h, z0], col, .8); this.quad([a0, y1, c1], [a0, y1, c0], [x0, h, z0], [x0, h, z1], col, .8);
    if (h > y0 + .01) { this.quad([x0, h, z1], [x0, y0, z1], [x1, y0, z1], [x1, h, z1], col, .8); this.quad([x1, h, z1], [x1, y0, z1], [x1, y0, z0], [x1, h, z0], col, .9); }
  }
  chunk(x, y, z, r, rng, col) { this.box(x, y, z, r * rng.range(1.1, 2.2), r * rng.range(.6, 1.1), r * rng.range(.9, 1.7), mul(col, rng.range(.75, 1.25)), { yaw: rng.range(.1, TAU), pitch: rng.range(-.4, .4), roll: rng.range(-.4, .4), jit: .55, rng }); }
  cyl(x, y0, z, r, h, col, seg = 8, rt = r, top = 1.12) { for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), C = [x + cb * rt, y0 + h, z + sb * rt], D = [x + ca * rt, y0 + h, z + sa * rt]; if (ca + sa + cb + sb > -.6) this.quad([x + cb * r, y0, z + sb * r], [x + ca * r, y0, z + sa * r], D, C, col, .85); this.quad([x, y0 + h, z], C, D, [x, y0 + h, z], col, top); } }
  tube(pts, r, col, seg = 5) {
    let prev = null; for (let i = 0; i < pts.length; i++) { const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; let sx = tz, sz = -tx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl; const ux = ty * sz, uy = tz * sx - tx * sz, uz = -ty * sx, q = [];
      for (let k = 0; k < seg; k++) { const w = k / seg * TAU, c = Math.cos(w), s = Math.sin(w), nx = sx * c + ux * s, ny = uy * s, nz = sz * c + uz * s; q.push([p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz]); }
      if (prev) for (let k = 0; k < seg; k++) { const m = (k + 1) % seg; for (const v of [prev[k], prev[m], q[m], q[k]]) { const e = .7 + .6 * Math.max(0, v[4]); this.pos(...v); this.color.push(col[0] * e, col[1] * e, col[2] * e); } this.fan(4); } prev = q; }
  }
  /** a few upright leaves */
  sprig(x, y, z, r, h, col, rng, n = 5) { for (let i = 0; i < n; i++) { const a = i / n * TAU + rng.range(-.5, .5), c = Math.cos(a), s = Math.sin(a), w = r * .34, q = h * rng.range(.7, 1.2), k = rng.range(.7, 1.25), P = [[x - s * w, y, z + c * w], [x + s * w, y, z - c * w], [x + c * r, y + q, z + s * r]]; for (const o of [1, -1]) { for (const p of o > 0 ? P : [P[1], P[0], P[2]]) { this.pos(p[0], p[1], p[2], c * .35, .85, s * .35); const e = k * (p === P[2] ? 1.35 : .5); this.color.push(col[0] * e, col[1] * e, col[2] * e); } this.fan(3); } } }
}
function clip(P, k, lim, sg) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[k] - lim) * sg, db = (b[k] - lim) * sg; if (da >= 0) o.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); o.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]); } } return o; }
const clipRect = (P, r) => { if (!r) return P; for (const [k, l, s] of [[0, r.x0, 1], [0, r.x1, -1], [1, r.z0, 1], [1, r.z1, -1]]) { if (P.some(p => (p[k] - l) * s < 0)) P = clip(P, k, l, s); if (P.length < 3) return P; } return P; };
/** flat decals in five layers drawn in order: 0 stains, 1 lines and rails, 2 cracks, plants, 3 iron, 4 litter. `at` = region (clip rectangle and height) */
class Decals {
  constructor() { this.L = Array.from({ length: 5 }, () => new Buf({ position: 3, normal: 3, uv: 2, color: 4, aW: 2 })); this.at = null; }
  poly(l, P, col, a = 1, wear = 0, rough = .85) { P = clipRect(P, this.at); if (P.length < 3) return; const b = this.L[l], y = (this.at ? this.at.y || 0 : 0) + .009 + l * .0006; for (const p of P) { b.pos(p[0], y, p[1], 0, 1, 0); b.uv.push(p[2], p[3]); b.color.push(col[0], col[1], col[2], a); b.aW.push(rough, wear); } b.fan(P.length); }
  put(l, name, x, z, rot, hw, hd, col = WHITE1, a = 1, wear = 0, rough = .85) { const c = Math.cos(rot), s = Math.sin(rot), u = CELL[name], q = (i, j) => [x + i * hw * c + j * hd * s, z - i * hw * s + j * hd * c, i < 0 ? u[0] : u[2], j < 0 ? u[1] : u[3]]; this.poly(l, [q(-1, -1), q(-1, 1), q(1, 1), q(1, -1)], col, a, wear, rough); }
  rect(l, x0, z0, x1, z1, col, a, wear, rough) { const [u, v] = CELL.white; this.poly(l, [[x0, z0, u, v], [x0, z1, u, v], [x1, z1, u, v], [x1, z0, u, v]], col, a, wear, rough); }
  /** a cell stretched over a rectangle; along: 'x' = the cell's u runs along x. flip = its upper edge lies at the far (max) side */
  strip(l, name, x0, z0, x1, z1, along, flip, col, a, len = 4) { const u = CELL[name], X = along === 'x', s0 = X ? x0 : z0, s1 = X ? x1 : z1, n = Math.max(1, Math.round((s1 - s0) / len)); for (let i = 0; i < n; i++) { const p = lerp(s0, s1, i / n), q = lerp(s0, s1, (i + 1) / n), v0 = flip ? u[3] : u[1], v1 = flip ? u[1] : u[3], ua = i & 1 ? u[2] : u[0], ub = i & 1 ? u[0] : u[2]; this.poly(l, X ? [[p, z0, ua, v0], [p, z1, ua, v1], [q, z1, ub, v1], [q, z0, ub, v0]] : [[x0, p, ua, v0], [x0, q, ub, v0], [x1, q, ub, v1], [x1, p, ua, v1]], col, a); } }
  build() { const o = this.L[0]; for (let i = 1; i < 5; i++) { const b = this.L[i]; for (const k in o.spec) { const s = b[k], d = o[k]; for (let j = 0; j < s.length; j++) d.push(s[j]); } for (const q of b.I) o.I.push(q + o.n); o.n += b.n; } return o.build(); }
}
const WHITE1 = [1, 1, 1];

// ---------------------------------------------------------------- layout
const FAR = 18, KW = .3, WATER = -.75; // outer streets reach FAR beyond the band; kerb stone width; level of the Hudson
const within = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m, gapTo = (r, x, z) => Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1), hit = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const grow = (r, m) => ({ ...r, x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m }), distTo = (r, x, z) => { const a = Math.max(r.x0 - x, 0, x - r.x1), b = Math.max(r.z0 - z, 0, z - r.z1); return Math.sqrt(a * a + b * b); };
function carve(list, c) { return list.flatMap(r => { if (!hit(r, c, -1e-6)) return [r]; const o = [], x0 = Math.max(r.x0, c.x0), x1 = Math.min(r.x1, c.x1); if (c.z0 > r.z0) o.push({ ...r, z1: c.z0 }); if (c.z1 < r.z1) o.push({ ...r, z0: c.z1 }); const z0 = Math.max(r.z0, c.z0), z1 = Math.min(r.z1, c.z1); if (x0 > r.x0) o.push({ ...r, x1: x0, z0, z1 }); if (x1 < r.x1) o.push({ ...r, x0: x1, z0, z1 }); return o; }); }
/** union of rectangles as disjoint rectangles plus its outline: [x0, z0, x1, z1, outward nx, nz] */
function union(rects) {
  const uq = k => [...new Set(rects.flatMap(r => [+r[k + '0'].toFixed(3), +r[k + '1'].toFixed(3)]))].sort((a, b) => a - b), X = uq('x'), Z = uq('z'), nx = X.length - 1, nz = Z.length - 1, at = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && C[j * nx + i], C = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) C.push(rects.some(r => within(r, (X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2)));
  const cells = [], edges = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (at(i, j)) { let e = i; while (at(e + 1, j)) e++; cells.push({ x0: X[i], x1: X[e + 1], z0: Z[j], z1: Z[j + 1] }); i = e; }
  for (let j = 0; j <= nz; j++) for (const s of [-1, 1]) for (let i = 0; i < nx; i++) { const on = q => at(q, s > 0 ? j - 1 : j) && !at(q, s > 0 ? j : j - 1); if (on(i)) { let e = i; while (on(e + 1)) e++; edges.push([X[i], Z[j], X[e + 1], Z[j], 0, s]); i = e; } }
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) for (let j = 0; j < nz; j++) { const on = q => at(s > 0 ? i - 1 : i, q) && !at(s > 0 ? i : i - 1, q); if (on(j)) { let e = j; while (on(e + 1)) e++; edges.push([X[i], Z[j], X[i], Z[e + 1], s, 0]); j = e; } }
  return { cells, edges };
}
const nf = (x, z, f) => N0 ? n0((x * f) | 0, (z * f + 5000) | 0) : 0, sq = x => x * x, bell = (d, s) => Math.exp(-(d * d) / (s * s));
// look of the districts: road stones (r = tone), dirt between them, slab courses per pavement, passage floor, lawns
const LOOK = {
  docks: { road: SETT, rk: 1.3, rs: .92, mud: .62, walk: 3, wk: 1.0, wg: .5, pass: COBBLE, pk: 1.05, pm: .45, layers: [SETT, SLAB, DIRT, PLANK, COBBLE], kerb: .95 },
  industrial: { road: SETT, rk: 1.5, rs: 1, mud: .5, walk: 3, wk: .86, wg: .75, pass: SETT, pk: .95, pm: .5, layers: [SETT, SLAB, DIRT, PLANK], kerb: .82 },
  tenement: { road: SETT, rk: 1.26, rs: 1, mud: .46, walk: 2.5, wk: 1.05, wg: .55, pass: FLAG, pk: 1, pm: .42, layers: [SETT, SLAB, DIRT, FLAG, BRICK], kerb: 1 },
  market: { road: SETT, rk: 1.26, rs: 1, mud: .34, walk: 2, wk: 1.12, wg: .4, pass: SETT, pk: 1.1, pm: .2, layers: [SETT, SLAB, DIRT, FAN], kerb: 1.08 },
  townhouse: { road: SETT, rk: 1.36, rs: 1.06, mud: .16, walk: 2, wk: 1.18, wg: .28, pass: BRICK, pk: 1, pm: .12, layers: [SETT, SLAB, DIRT, BRICK, LAWN, GRAVEL], kerb: 1.15 },
  mansion: { road: SETT, rk: 1.42, rs: 1.1, mud: .1, walk: 2, wk: 1.2, wg: .2, pass: BRICK, pk: 1.2, pm: .06, layers: [SETT, SLAB, DIRT, BRICK, LAWN, GRAVEL, PALE, TILES], kerb: 1.3 },
};
const IRON = [.055, .057, .06], STEEL = [.30, .315, .33], BLACK = [.008, .008, .009], TIMBER = [.115, .092, .07];

// preload() draws every texture layer up front (loading screen); otherwise the first build of a district draws the ones it needs
export function createGround() { return { build, preload() { initMaterials(); needLayers([...Array(NL).keys()]); } }; }
function build(L) {
  FL = L.axis === 'W'; initMaterials(); const def = L.def, name = def.theme, th = LOOK[name], rng = new RNG(L.seed + 101); needLayers(th.layers); U.uWet.value = def.wet;
  const R = r => FL ? { ...r, x0: r.z0, x1: r.z1, z0: r.x0, z1: r.x1, x: r.z, z: r.x } : r, P = p => FL ? { ...p, x: p.z, z: p.x, fx: p.fz, fz: p.fx } : p; // canonical copies
  const c = {
    L, def, name, th, rng, R, P, S: new Surface(), D: new Decals(), O: new Solid(), Q: new Buf({ position: 3, normal: 3, aP: 4 }), F: new Buf({ position: 3, normal: 3, color: 3, aP: 4 }), W: new Buf({ position: 3, normal: 3, color: 3, aF: 1 }), regs: [],
    bands: L.bands.map(b => ({ ...R(b), roads: b.roads.map(R) })), passages: L.passages.map(R), pockets: L.pockets.map(R), pits: L.floors.filter(f => f.kind === 'pit').map(R), props: L.props.map(p => ({ ...P(p), bb: R(p.bb) })), hazards: L.hazards.map(h => h.x0 != null ? { ...R(h), fx: FL ? h.fz : h.fx } : P(h)), decor: L.decor.map(P), lamps: L.lamps.map(P), home: L.home && { rect: R(L.home.rect), door: P(L.home.door) }, exitRoad: L.exitRoad && R(L.exitRoad),
    road: greyed(lin(def.ground, 1.3 * th.rk), .35), walk: greyed(lin(def.paving, 1.2 * th.wk), .3), kerb: greyed(lin(def.stone, 1.25 * th.kerb), .5), soil: [.118, .099, .079], mud: [.116, .099, .080],
  };
  c.region = (x, z) => c.regs.find(r => within(r, x, z)) || null; c.W0 = L.W;
  base(c); for (const b of c.bands) { c.b = b; c.br = new RNG(b.seed + 5); if (b.street) street(c, b); else ({ pier, yard, court, market, garden, estate, stable })[b.kind](c, b); }
  for (const p of c.passages) passage(c, p, new RNG(p.seed + 5)); for (const p of c.pockets) pocket(c, p, new RNG(p.seed + 5)); if (c.exitRoad) alley(c, c.exitRoad, rng); if (c.home) kitchen(c); hazards(c); dressing(c); decor(c);
  const group = new THREE.Group(), geos = [], add = (buf, mat, order = 0) => { const g = buf.build(); if (!g) return; geos.push(g); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); };
  add(c.S, MAT.surface); add(c.O, MAT.solid); add(c.D, MAT.decal, -4); add(c.Q, MAT.puddle, -3); add(c.F, MAT.flow); add(c.W, MAT.water); FL = false;
  return { group, update() {}, dispose() { group.removeFromParent(); geos.forEach(g => g.dispose()); geos.length = 0; } };
}
/** dirt below the buildings and beyond the map, slightly lower and reaching a little under every floor */
function base(c) {
  const b0 = c.bands[0], bn = c.bands.at(-1), X0 = -36, X1 = c.W0 + 36; let g = [{ x0: X0, x1: X1, z0: bn.z0 - 40, z1: b0.kind === 'pier' ? b0.z0 : b0.z1 + 34 }];
  for (const b of c.bands) if (b.kind !== 'pier') { g = carve(g, grow(b, -.15)); if (b.street) g = carve(g, { x0: -FAR + .15, x1: c.W0 + FAR - .15, z0: b.z0 + .15, z1: b.z1 - .15 }); } for (const p of [...c.passages, ...c.pockets, ...(c.exitRoad ? [c.exitRoad] : []), ...(c.home ? [c.home.rect] : [])]) g = carve(g, { x0: p.x0 + .1, x1: p.x1 - .1, z0: p.z0 + .1, z1: p.z1 - .1 }); for (const p of c.pits) g = carve(g, p);
  for (const r of g) c.S.floor(r.x0, r.z0, r.x1, r.z1, { y: -.034, a: DIRT, ta: mul(c.soil, .75), sx: 40 });
}

// ---------------------------------------------------------------- streets
function street(c, b) {
  const { S, O, D, th, name, br } = c, X0 = -FAR, X1 = c.W0 + FAR, roads = [...b.roads].sort((p, q) => p.z0 - q.z0), wear = c.def.wear, mouths = b.mouths || [];
  const horsecar = (name === 'tenement' || name === 'market') && (br.chance(.6) || b.kind === 'crossing');
  roads.forEach((r, ri) => {
    const m = (r.z0 + r.z1) / 2, hw = (r.z1 - r.z0) / 2, lane = hw / 2, y = r.y, sd = br.range(0, 90); c.regs.push({ ...r, y, road: true });
    const f = (x, z, v) => { const d = z - m, e = hw - Math.abs(d), ld = Math.abs(d) - lane, wt = Math.abs(ld) - .72, g = bell(wt, .22), h = bell(ld, .4), n = nf(x, z, 26), n2 = nf(x + sd, z, 60), gut = smooth(0, 1, 1 - e / .75);
      v.nz = d / hw * .1 - 2 * .028 * wt / .0484 * g * Math.sign(d) * Math.sign(ld || 1); v.nx = n2 * .03; v.pol = g * .9 + h * .35; v.mix = clamp(gut * (.35 + th.mud * .8) + h * th.mud * .42 + g * th.mud * .3 + Math.max(0, n + .1) * th.mud * .55 + .05, 0, .92); v.rag = .8; v.wet = gut * .55 + g * .22 * c.def.wet + Math.max(0, n2 - .3) * .3; v.grime = gut * .32 + Math.max(0, -n) * .22; v.k = 1 + h * .08 + n2 * .06; };
    S.floor(X0, r.z0, X1, r.z1, { y, a: th.road, ta: c.road, b: DIRT, tb: c.mud, s: th.rs, sx: 1.6, sz: .19, ox: sd, oz: r.z0, f });
    // stone crossings in front of the passages
    const crossings = []; for (const [x, w, side, pocket] of mouths) { if (pocket || crossings.some(q => Math.abs(q - x) < 1.9) || ri && side || !ri && !side && roads.length > 1 && br.chance(.3)) continue; crossings.push(x); for (const o of [-.52, .52]) S.floor(x + o - .36, r.z0 + .02, x + o + .36, r.z1 - .02, { y: y + .007, a: SLAB, ta: mul(c.walk, br.range(.86, 1.02)), tb: c.mud, s: 1.85, swap: true, sx: .72, sz: .19, ox: x + o - .36, oz: br.range(0, 9), f: (px, pz, v) => { f(px, pz, v); v.mix *= .62; v.pol = .5; v.grime += .12; } }); D.at = { ...r }; for (const e of [-.92, 0, .92]) D.rect(0, x + e - .045, r.z0, x + e + .045, r.z1, BLACK, .5, .3); }
    // tracks of iron tyres, dung
    D.at = r; for (const s of [-1, 1]) for (const t of [-.72, .72]) D.strip(0, 'rut', X0, m + s * lane + t - .3, X1, m + s * lane + t + .3, 'x', false, WHITE1, .75, 7);
    for (let i = 0, n = br.int(5, 9); i < n; i++) D.put(2, 'dung', br.range(X0 + 4, X1 - 4), m + br.pick([-1, 1]) * lane + br.range(-.35, .35), br.range(0, 6), .3, .24, WHITE1, .95);
    if (horsecar) for (const s of [-1, 1]) for (const t of [-.7, .7]) { const z = m + s * lane + t; D.rect(1, X0, z - .1, X1, z + .1, [.02, .019, .018], .78, 0, .8); D.rect(1, X0, z - .05, X1, z + .045, mul(STEEL, .62), 1, 0, .34); D.rect(1, X0, z - .012, X1, z + .02, BLACK, .9, 0, .5); }
    for (let i = 0; i < 3 + wear * 5; i++) { const x = br.range(X0 + 3, X1 - 3), z = br.range(r.z0 + 1, r.z1 - 1), s = br.range(.5, 1.3); D.put(0, 'stain' + br.int(0, 1), x, z, br.range(0, 6), s, s, WHITE1, .75); }
    // iron drains in the gutters
    for (let x = X0 + br.range(3, 8); x < X1; x += br.range(9, 13)) for (const s of [0, 1]) { const z = s ? r.z1 - .3 : r.z0 + .3; if (c.hazards.some(h => h.kind === 'gutter' && within(h, x, z, .3)) && s) continue; D.put(3, 'grate', x + s * 3, z, 0, .46, .24, WHITE1, 1, 0, .5); }
    kerbRow(c, X0, X1, r.z0 - KW, r.z0, br); kerbRow(c, X0, X1, r.z1, r.z1 + KW, br);
  });
  // pavements
  const strips = [[b.z0, roads[0].z0 - KW, -1], [roads.at(-1).z1 + KW, b.z1, 1]]; if (roads.length > 1) strips.push([roads[0].z1 + KW, roads[1].z0 - KW, 0]);
  for (const [z0, z1, side] of strips) {
    const d = z1 - z0, n = side ? th.walk : 1.5, s = n / d * (TILE / 12), sd = br.range(0, 60), wall = side < 0 ? z0 : z1, kz = side < 0 ? z1 : z0; c.regs.push({ x0: X0, x1: X1, z0, z1, y: 0, walk: true, side });
    const f = (x, z, v) => { const e = side ? Math.abs(z - wall) : 9, k = side ? Math.abs(z - kz) : Math.min(z - z0, z1 - z), n1 = nf(x + sd, z, 30), n2 = nf(x, z + sd, 70); v.grime = clamp(1 - e / 1.1, 0, 1) * th.wg + clamp(1 - k / .5, 0, 1) * th.wg * .45 + Math.max(0, n1) * th.wg * .4; v.pol = clamp(1 - Math.abs(e - 1.6) / 1.1, 0, 1) * .7; v.mix = clamp(1 - e / .5, 0, 1) * th.wg * .55 + Math.max(0, n1 - .25) * wear * .5; v.wet = Math.max(0, n2 - .45) * .5 + clamp(1 - e / .6, 0, 1) * .12; v.k = 1 + n2 * .07; };
    S.floor(X0, z0, X1, z1, { a: SLAB, ta: c.walk, b: DIRT, tb: mul(c.mud, .95), s, ox: sd, oz: z0, sx: 1.5, sz: .52, f }); D.at = c.regs.at(-1);
    if (side < 0) D.strip(0, 'grime', X0, z0, X1, z0 + .75, 'x', false, WHITE1, .5 + wear * .4, 5); else if (side > 0) D.strip(0, 'grime', X0, z1 - .55, X1, z1, 'x', true, WHITE1, .4 + wear * .3, 5);
    // repairs in brick and setts, cellar gratings and coal-hole covers along the houses
    const fixes = []; if (wear > .4) for (let i = 0, k = br.int(2, 5); i < k; i++) { const w = br.range(.8, 2.4), h = br.range(.7, Math.min(1.5, d - .4)), x = br.range(X0 + 3, X1 - 4), z = br.range(z0, z1 - h); if (c.props.some(p => hit(p.bb, { x0: x, x1: x + w, z0: z, z1: z + h }, -.05) && p.kind === 'lamppost')) continue; const area = { x0: x, x1: x + w, z0: z, z1: z + h }; if (fixes.some(q => hit(q, area, 0))) continue; fixes.push(area); const t = name === 'tenement' ? BRICK : SETT; S.floor(x, z, x + w, z + h, { y: .004, a: t, ta: t === BRICK ? greyed(lin(c.def.brick2, .85), .25) : mul(c.road, .9), tb: c.mud, sx: .6, ox: x, oz: z, f: (px, pz, v) => { const e = Math.min(px - x, x + w - px, pz - z, z + h - pz); v.mix = .25 + clamp(1 - e / .3, 0, 1) * .3; v.grime = .15; } }); }
    if (side) for (let x = X0 + br.range(2, 5); x < X1; x += br.range(3.5, 7)) { const z = side < 0 ? z0 + br.range(.42, .6) : z1 - .5; if (mouths.some(m => Math.abs(m[0] - x) < m[1] / 2 + .6)) continue; if (br.chance(.5)) D.put(3, 'grate', x, z, 0, br.range(.55, .8), .3, WHITE1, 1, 0, .5); else D.put(3, 'coalhole', x, side < 0 ? z1 - br.range(.5, .9) : z0 + br.range(.5, .9), br.range(0, 6), .27, .27, WHITE1, 1, 0, .45); }
    // soil squares around the street trees
    for (const p of c.props) if (p.kind === 'tree' && p.z > z0 && p.z < z1) { const r = { x0: p.x - .62, x1: p.x + .62, z0: Math.max(z0, p.z - .62), z1: Math.min(z1, p.z + .62) }; S.floor(r.x0, r.z0, r.x1, r.z1, { y: .005, a: DIRT, ta: c.soil, sx: .7 }); edging(c, r, .09, .035, mul(c.kerb, .8), br); for (let i = 0; i < 5; i++) D.put(4, 'leaf', p.x + br.range(-1, 1), p.z + br.range(-1, 1), br.range(0, 6), .1, .1, [.5, .3, .14]); }
  }
  // granite sills where the passages open
  for (const [x, w, side, pocket] of mouths) { const z = side ? b.z1 : b.z0, a = side ? z : z - .34; for (let s = x - w / 2; s < x + w / 2 - .05;) { const e = Math.min(x + w / 2, s + br.range(.8, 1.3)); O.dressed(s + .012, -.02, a, e - .012, .014, a + .34, mul(c.kerb, br.range(.8, 1.05)), .025); s = e; } }
  if (roads.length > 1) { const z = (roads[0].z1 + roads[1].z0) / 2; for (let x = X0 + 2; x < X1; x += 6) D.put(0, 'moss' + (x & 1), x + br.range(-2, 2), z + br.range(-.6, .6), br.range(0, 6), .4, .4, WHITE1, .7); }
}
/** granite kerb stones, one to two units long, worn and slightly out of line; the face toward the carriageway reaches below it */
function kerbRow(c, x0, x1, z0, z1, br) {
  const { O } = c; O.quad([x0, -.012, z0], [x0, -.012, z1], [x1, -.012, z1], [x1, -.012, z0], [.025, .023, .021]); O.quad([x0, -.012, z1 - .012], [x0, -.14, z1 - .012], [x1, -.14, z1 - .012], [x1, -.012, z1 - .012], BLACK);
  for (let x = x0; x < x1 - .05;) { const e = Math.min(x1, x + br.range(1, 2.1)), t = br.range(.8, 1.12), o = br.chance(.12) ? br.range(-.018, .018) : 0; O.dressed(x + .014, -.14, z0 - .035, e - .014, .012 + br.range(-.008, .008), z1 + o * .5, mul(c.kerb, t), br.range(.022, .045)); x = e; }
}
const NONE = [], inAny = (L, x, z) => L.some(r => within(r, x, z, .02));
/** a row of small stones or bricks around a rectangle, left out inside the `skip` rectangles */
function edging(c, r, w, h, col, rng, len = .42, skip = NONE) {
  const { O } = c, run = (x0, z0, x1, z1) => { const X = x1 - x0 > z1 - z0, a = X ? x0 : z0, b = X ? x1 : z1; for (let s = a; s < b - .03;) { const e = Math.min(b, s + len * rng.range(.8, 1.25)), k = rng.range(.78, 1.15), q = h + rng.range(-.006, .006), m = (s + e) / 2; if (skip.length && inAny(skip, X ? m : (x0 + x1) / 2, X ? (z0 + z1) / 2 : m)) { s = e; continue; } if (X) O.dressed(s + .008, -.01, z0, e - .008, q, z1, mul(col, k), .016); else O.dressed(x0, -.01, s + .008, x1, q, e - .008, mul(col, k), .016); s = e; } };
  run(r.x0, r.z0, r.x1, r.z0 + w); run(r.x0, r.z1 - w, r.x1, r.z1); run(r.x0, r.z0 + w, r.x0 + w, r.z1 - w); run(r.x1 - w, r.z0 + w, r.x1, r.z1 - w);
}

// ---------------------------------------------------------------- passages and pockets
function alley(c, p, rng) {
  const { S, D, th, name } = c, pits = c.pits.filter(q => hit(q, p, -.05)), mx = (p.x0 + p.x1) / 2, sd = rng.range(0, 60), long = p.z1 - p.z0 > 6; c.regs.push({ ...p, y: 0 });
  let parts = [{ x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 }]; for (const q of pits) parts = carve(parts, q);
  const lay = th.pass, ta = lay === BRICK ? greyed(lin(name === 'mansion' ? c.def.brick2 : c.def.brick, 1.05 * th.pk), .3) : lay === FLAG ? mul(c.walk, .95) : mul(c.road, .96), run = long ? mx + .3 : null;
  const f = (x, z, v) => { const e = Math.min(x - p.x0, p.x1 - x), n = nf(x + sd, z, 34); v.grime = clamp(1 - e / .7, 0, 1) * .55 + Math.max(0, n) * .3; v.mix = clamp(clamp(1 - e / .6, 0, 1) * th.pm * 1.2 + (n + .2) * th.pm + (run == null ? 0 : -bell(x - run, .3) * .3), 0, .9); if (run != null) { const g = bell(x - run, .2); v.wet = g * .75; v.nx = -(x - run) * g * 1.1; v.grime += g * .25; } v.pol = clamp(1 - Math.abs(x - mx) / .9, 0, 1) * .6; };
  for (const q of parts) S.floor(q.x0, q.z0, q.x1, q.z1, { a: lay, ta, b: DIRT, tb: c.mud, sx: .3, sz: .9, ox: p.x0, oz: p.z0, f, s: lay === SLAB ? 1.4 : 1 });
  D.at = c.regs.at(-1); if (th.wg > .3) { D.strip(0, 'grime', p.x0, p.z0, p.x0 + .5, p.z1, 'z', false, WHITE1, .7); D.strip(0, 'grime', p.x1 - .5, p.z0, p.x1, p.z1, 'z', true, WHITE1, .7); }
  for (const q of pits) pit(c, q, rng);
  if (name !== 'industrial') for (let i = 0, n = rng.int(1, 3) + (c.def.wet > .5 ? 1 : 0); i < n; i++) D.put(0, 'moss' + rng.int(0, 1), rng.chance(.7) ? p.x0 + .2 : p.x1 - .2, rng.range(p.z0 + .5, p.z1 - .5), rng.range(0, 6), rng.range(.3, .6), rng.range(.3, .5), WHITE1, .85);
}
const passage = (c, p, rng) => alley(c, p, rng);
function pocket(c, p, rng) {
  const { S, D, th, name } = c, sd = rng.range(0, 60), soft = name === 'townhouse' || name === 'mansion', lay = soft ? FLAG : name === 'market' ? BRICK : name === 'docks' ? COBBLE : name === 'tenement' ? FLAG : BRICK; needLayers([lay]); c.regs.push({ ...p, y: 0 });
  const ta = lay === BRICK ? greyed(lin(c.def.brick, .95), .35) : lay === FLAG ? mul(c.walk, soft ? 1.02 : .9) : c.road, wall = p.south ? p.z0 : p.z1, back = z => Math.abs(z - wall);
  S.floor(p.x0, p.z0, p.x1, p.z1, { a: lay, ta, b: DIRT, tb: mul(c.soil, 1.05), sx: .4, ox: p.x0, oz: p.z0, f: (x, z, v) => { const e = Math.min(x - p.x0, p.x1 - x, back(z)), n = nf(x + sd, z, 40); v.mix = clamp((soft ? .5 : .62) * clamp(1.25 - e / (soft ? .5 : .9), 0, 1) + (n - .1) * .5, 0, 1); v.grime = clamp(1 - e / .8, 0, 1) * .45 + Math.max(0, n) * .2; v.wet = Math.max(0, n - .3) * .4; } });
  D.at = c.regs.at(-1); for (let i = 0; i < 6; i++) { const s = rng.int(0, 2), x = s === 0 ? p.x0 + .3 : s === 1 ? p.x1 - .3 : rng.range(p.x0, p.x1), z = s === 2 ? wall + (p.south ? .3 : -.3) : rng.range(p.z0, p.z1); D.put(2, (rng.chance(.6) ? 'tuft' : 'moss') + rng.int(0, 1), x, z, rng.range(0, 6), .34, .34, WHITE1, .9); if (rng.chance(.5)) c.O.sprig(x, 0, z, .16, .13, [.085, .1, .045], rng, 6); }
}
/** open channel under a plank: block walls, coping, running water */
function pit(c, r, rng) {
  const { O, F, name } = c, y = -.42, timber = name === 'docks' || name === 'industrial' && rng.chance(.5), col = timber ? TIMBER : mul(c.kerb, .8), h = c.hazards.find(q => q.pit && hit(q, r, -.1)), n = 2; c.regs.unshift({ ...r, y, pit: true });
  O.quad([r.x0, 0, r.z0 - .02], [r.x0, -.8, r.z0 - .02], [r.x1, -.8, r.z0 - .02], [r.x1, 0, r.z0 - .02], BLACK); O.quad([r.x0 - .02, 0, r.z1], [r.x0 - .02, -.8, r.z1], [r.x0 - .02, -.8, r.z0], [r.x0 - .02, 0, r.z0], BLACK);
  for (let k = 0; k < n; k++) { const y1 = -.03 - k * .27, y0 = y1 - .255; for (const side of [0, 1]) { const a = side ? r.z0 : r.x0, b = side ? r.z1 : r.x1; for (let s = a - (k & 1) * .3; s < b;) { const e = Math.min(b, s + (timber ? 9 : rng.range(.5, 1))), s0 = Math.max(a, s) + .01, t = mul(mix3(col, [.05, .065, .04], k ? .55 : .15), rng.range(.72, 1.1)), q = rng.range(0, .035); if (e - s0 > .06) { if (side) O.dressed(r.x0 - .1, y0, s0, r.x0 + q, y1, e - .01, t, .02); else O.dressed(s0, y0, r.z0 - .1, e - .01, y1, r.z0 + q, t, .02); } s = e; } } }
  if (timber) for (let x = r.x0 + .3; x < r.x1; x += .85) O.dressed(x, -.8, r.z0, x + .14, .012, r.z0 + .1, mul(TIMBER, rng.range(.8, 1.2)), .02);
  { const z = (r.z0 + r.z1) / 2, k = 9, A = []; for (let i = 0; i <= k; i++) { const a = Math.PI * i / k; A.push([z + Math.cos(a) * .62, -.44 + Math.sin(a) * .34]); } for (let i = 0; i < k; i++) O.quad([r.x0 + .042, -.6, A[i][0]], [r.x0 + .042, -.6, A[i + 1][0]], [r.x0 + .042, A[i + 1][1], A[i + 1][0]], [r.x0 + .042, A[i][1], A[i][0]], [.003, .004, .005]); }
  for (const z of [r.z0 - .36, r.z1]) for (let x = r.x0; x < r.x1 - .05;) { const e = Math.min(r.x1, x + (timber ? 9 : rng.range(.7, 1.15))); O.dressed(x + .012, z ? -.5 : 0, z, e - .012, .03 + rng.range(-.004, .004), z + .36, mul(timber ? mul(TIMBER, 1.25) : c.kerb, rng.range(.82, 1.08)), .02); x = e; }
  flow(c, r.x0, r.z0, r.x1, r.z1, y, h && h.fx < 0 ? -1 : 1, 1, [.020, .026, .027]);
}
/** strip of running water along x */
function flow(c, x0, z0, x1, z1, y, dir, kind, col) { const F = c.F; for (const [x, z, v] of [[x0, z0, 0], [x0, z1, 1], [x1, z1, 1], [x1, z0, 0]]) { F.pos(x, y, z, 0, 1, 0); F.color.push(...col); F.aP.push((dir > 0 ? x - x0 : x1 - x) + (x0 * 7.3) % 5, v, z1 - z0, kind); } F.fan(4); }

// ---------------------------------------------------------------- the Hudson and the pier
function pier(c, b) {
  const { S, O, D, W, br } = c, X0 = -46, X1 = c.W0 + 46, Z1 = b.z1 + 44, ship = c.L.lots.map(c.R).find(l => l.kind === 'ship'), wood = greyed(lin(c.def.wood, 1.0), .42), q0 = b.z0; c.regs.push({ ...b, y: 0 });
  // deck: planks across, a runway of heavier planks laid lengthwise between iron straps
  const m = (b.mouths || []).filter(q => !q[2] && !q[3]).map(q => q[0]), rw = 1.25, run = clamp(m[0] ?? (b.x0 + b.x1) / 2, b.x0 + 1.6, b.x1 - 1.6), sd = br.range(0, 40);
  const f = (x, z, v) => { const e = Math.min(b.x1 - x, b.z1 - z, x - b.x0), n = nf(x + sd, z, 30), n2 = nf(x, z + sd, 64); v.k = 1 + n * .16 + n2 * .1; v.grime = clamp(1 - (z - b.z0) / 1.2, 0, 1) * .5 + Math.max(0, n) * .35; v.wet = clamp(1 - e / 1.1, 0, 1) * .35 + Math.max(0, n2 - .2) * .75; v.pol = bell(x - run, 2) * .5; v.mix = Math.max(0, n2 - .45) * .7 + clamp(1 - (z - b.z0) / .5, 0, 1) * .4; };
  const deck = (x0, x1) => S.floor(x0, b.z0, x1, b.z1, { a: PLANK, ta: wood, b: DIRT, tb: mul(c.mud, .8), sx: .8, ox: b.x0, f }); deck(b.x0, run - rw); deck(run + rw, b.x1);
  S.floor(run - rw, b.z0, run + rw, b.z1, { a: PLANK, ta: mul(wood, .86), tb: mul(c.mud, .8), swap: true, sx: .5, sz: .8, oz: br.range(0, 9), ox: 3.1, f: (x, z, v) => { f(x, z, v); const w = Math.abs(Math.abs(x - run) - .72), g = bell(w, .2); v.pol = .8; v.k *= 1 + g * .2; v.nx = (Math.abs(x - run) - .72) * Math.sign(x - run) * g * -1.2; v.grime *= .8; } });
  D.at = c.regs.at(-1); for (const x of [run - rw, run + rw]) { D.rect(1, x - .09, b.z0, x + .09, b.z1, BLACK, .55, 0); D.rect(1, x - .05, b.z0, x + .05, b.z1, [.10, .085, .075], 1, 0, .55); for (let z = b.z0 + .3; z < b.z1; z += .6) D.rect(2, x - .022, z - .022, x + .022, z + .022, [.02, .018, .016], 1); }
  const mended = []; for (let i = 0; i < 5; i++) { const w = .348 * br.int(2, 5), h = br.range(.8, 2), x = b.x0 + .348 * br.int(2, Math.floor((b.x1 - b.x0) / .348) - 8), z = br.range(b.z0 + .8, b.z1 - 2.4), t = br.range(.62, 1.45); if (x < run + rw + .1 && x + w > run - rw - .1) continue; const area = { x0: x, x1: x + w, z0: z, z1: z + h }; if (mended.some(q => hit(q, area, 0))) continue; mended.push(area); S.floor(x, z, x + w, z + h, { y: .004, a: PLANK, ta: mul(wood, t), ox: x, oz: br.range(0, 9), sx: 3 }); D.rect(1, x, z - .02, x + w, z + .02, BLACK, .8); D.rect(1, x, z + h - .02, x + w, z + h + .02, BLACK, .8); }
  for (let i = 0; i < 9; i++) { const s = br.range(.5, 1.5); D.put(0, 'stain' + br.int(0, 1), br.range(b.x0, b.x1), br.range(b.z0, b.z1), br.range(0, 6), s, s, WHITE1, .8); }
  // stringpiece along the water, fenders and piles below
  const beam = (x0, z0, x1, z1) => { const X = x1 - x0 > z1 - z0, a = X ? x0 : z0, e1 = X ? x1 : z1; for (let s = a; s < e1 - .05;) { const e = Math.min(e1, s + br.range(2.6, 4.4)), k = br.range(.85, 1.15), t = mul(wood, k), h = .15 + br.range(-.012, .012); if (X) { O.dressed(s + .015, -.02, z0, e - .015, h, z1, t, .04); O.dressed(s, -.36, z0 - .02, e, -.03, z1 - .05, mul(t, .62), .02); } else { O.dressed(x0, -.02, s + .015, x1, h, e - .015, t, .04); O.dressed(x0 - .02, -.36, s, x1 - .05, -.03, e, mul(t, .62), .02); } for (const u of [s + .2, e - .2]) { const x = X ? u : (x0 + x1) / 2, z = X ? (z0 + z1) / 2 : u; O.cyl(x, h - .004, z, .045, .02, mul(IRON, 1.6), 6); } s = e; } };
  beam(b.x0, b.z1, b.x1 + .3, b.z1 + .3); beam(b.x1, b.z0, b.x1 + .3, b.z1);
  O.quad([b.x0, -.02, b.z1 + .02], [b.x0, -1, b.z1 + .02], [b.x1 + .02, -1, b.z1 + .02], [b.x1 + .02, -.02, b.z1 + .02], [.006, .007, .008]); O.quad([b.x1 + .02, -.02, b.z1], [b.x1 + .02, -1, b.z1], [b.x1 + .02, -1, b.z0], [b.x1 + .02, -.02, b.z0], [.006, .007, .008]);
  const pile = (x, z, top) => { const t = mul(wood, br.range(.5, .8)); O.cyl(x, WATER - .1, z, .165, top - WATER + .1, t, 9, .15, 1.5); O.cyl(x, WATER - .1, z, .172, .3, [.03, .042, .028], 9, .17, .5); };
  for (let x = b.x0 + .3; x < b.x1; x += br.range(1.5, 2.1)) { pile(x, b.z1 + .2, -.05); if (br.chance(.3)) pile(x + .1, b.z1 + .43, br.range(.2, .32)); } for (let z = b.z0 + .9; z < b.z1; z += br.range(1.5, 2.1)) { pile(b.x1 + .2, z, -.05); if (br.chance(.3)) pile(b.x1 + .43, z, br.range(.2, .32)); }
  // bollards on the beam, hawsers down to the water, and clusters of mooring piles
  for (const [ax, az] of [[b.x0 + br.range(3, 6), 0], [b.x1 - br.range(3, 6), 0], [0, b.z0 + br.range(3.5, 7)]]) { const x = ax || b.x1 + .15, z = ax ? b.z1 + .15 : az; O.cyl(x, .13, z, .13, .05, mul(IRON, 1.3), 9); O.cyl(x, .17, z, .085, .2, mul(IRON, 1.7), 9); O.cyl(x, .35, z, .14, .08, mul(IRON, 2.3), 9, .11); const q = [], e = br.range(-1.4, 1.4); for (let i = 0; i <= 8; i++) { const t = i / 8, s = .12 + t * 2.1; q.push([ax ? x + e * t : x + s, lerp(.24, WATER, t) - Math.sin(t * Math.PI) * .2, ax ? z + s : z + e * t]); } O.tube(q, .035, [.16, .135, .095]); }
  const cluster = (x, z) => { for (const [i, j, k] of [[0, 0, .55], [.3, .05, .42], [.12, .3, .3]]) pile(x + i, z + j, k + br.range(-.1, .1)); O.cyl(x + .14, .06, z + .12, .36, .1, [.05, .042, .034], 10, .36); };
  for (let i = 0; i < 6; i++) cluster(br.range(b.x0 + 2, b.x1 + 9), b.z1 + br.range(1.8, 6.5)); for (let i = 0; i < 4; i++) cluster(b.x1 + br.range(1.8, 8), br.range(b.z0 + 2, b.z1));
  // quay wall behind the slip
  const quay = (x0, x1) => { O.quad([x0, 0, q0 + .04], [x0, -1, q0 + .04], [x1, -1, q0 + .04], [x1, 0, q0 + .04], [.02, .021, .022]); for (let k = 0; k < 3; k++) for (let x = x0 - (k & 1) * .5; x < x1;) { const e = Math.min(x1, x + br.range(.9, 1.6)), s0 = Math.max(x0, x) + .012, t = mul(mix3(mul(c.kerb, .7), [.035, .05, .032], k * .42), br.range(.75, 1.1)); if (e - s0 > .05) O.dressed(s0, -.29 - k * .27, q0 - .1, e - .012, -.04 - k * .27, q0 + .07 + br.range(0, .03), t, .025); x = e; } for (let x = x0; x < x1;) { const e = Math.min(x1, x + br.range(1.2, 2)); O.dressed(x + .015, -.05, q0 - .3, e - .015, .05, q0 + .16, mul(c.kerb, br.range(.8, 1.08)), .04); x = e; } };
  quay(-24, b.x0); quay(b.x1 + .3, c.W0 + 24);
  // water with foam where it laps against timber and stone
  const xs = [X0, -24, -10.4, -9.5, -7, b.x0 - 1.3, b.x0 - .5, b.x0, b.x1 + .3, b.x1 + .9, b.x1 + 1.7, b.x1 + 5, X1], zs = [b.z0, b.z0 + .5, b.z0 + 1.2, b.z0 + 4, b.z1 - 2, b.z1 + .3, b.z1 + .9, b.z1 + 1.7, b.z1 + 5, b.z1 + 5.9, b.z1 + 12, Z1].sort((p, q) => p - q), solid = [{ x0: b.x0, x1: b.x1 + .3, z0: b.z0, z1: b.z1 + .3 }, ...(ship ? [ship] : [])], n = W.n;
  for (const z of zs) for (const x of xs) { let g = clamp(1 - (z - b.z0) / 1.1, 0, 1); for (const s of solid) g = Math.max(g, clamp(1 - distTo(s, x, z) / 1.1, 0, 1)); W.pos(x, WATER, z, 0, 1, 0); W.color.push(.011, .018, .024); W.aF.push(g); }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = n + j * xs.length + i, e = a + xs.length; W.tri(a, e, e + 1); W.tri(a, e + 1, a + 1); }
  for (let i = 0; i < 46; i++) { const side = br.chance(.5), x = side ? br.range(b.x0 - 1, b.x1 + 12) : b.x1 + br.range(.7, 7), z = side ? b.z1 + br.range(.6, 7) : br.range(b.z0 + .6, b.z1), q = br.next(), yaw = br.range(.1, TAU); if (ship && within(ship, x, z, .5)) continue; if (q < .5) for (let j = br.int(1, 3); j--;) O.box(x + br.range(-.4, .4), WATER + .012, z + br.range(-.4, .4), br.range(.4, 1.2), .05, .12, mul(wood, br.range(.6, 1.1)), { yaw: yaw + br.range(-.4, .4), roll: br.range(-.04, .04) }); else if (q < .8) for (let j = 0; j < 7; j++) O.box(x + br.range(-.5, .5), WATER + .008, z + br.range(-.4, .4), br.range(.06, .16), .03, br.range(.05, .12), j & 1 ? [.17, .13, .06] : [.05, .06, .035], { yaw: yaw + j }); else if (q < .9) O.box(x, WATER + .02, z, .5, .3, .5, mul(wood, 1.1), { yaw, roll: .3, pitch: .2 }); else for (let j = 0; j < 4; j++) O.box(x + br.range(-.3, .3), WATER + .01, z + br.range(-.3, .3), .13, .06, .13, [.2, .07, .04], { yaw: j }); }
}

// ---------------------------------------------------------------- yards, courts, the market
/** ways through a band as segments: every mouth to the common centre line */
function ways(c, b, zc = (b.z0 + b.z1) / 2) { const o = []; for (const [x, w, side, pocket] of b.mouths || []) { const X = clamp(x, b.x0 + .5, b.x1 - .5); o.push({ x: X, w, side, pocket, z: side ? b.z1 : b.z0 }); } return { list: o, zc }; }
const segDist = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
function trail(W, x, z) { let d = 1e9, lo = 1e9, hi = -1e9; for (const m of W.list) { if (m.pocket) continue; d = Math.min(d, segDist(x, z, m.x, m.z, m.x, W.zc)); lo = Math.min(lo, m.x); hi = Math.max(hi, m.x); } return hi < lo ? d : Math.min(d, segDist(x, z, lo, W.zc, hi, W.zc)); }
const rim = (b, x, z) => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
function tufts(c, b, n, names = ['tuft0', 'tuft1', 'moss0', 'moss1']) { const { D, br } = c; D.at = c.regs.at(-1); for (let i = 0; i < n; i++) { const s = br.int(0, 3), q = br.range(.12, .4), x = s === 0 ? b.x0 + q : s === 1 ? b.x1 - q : br.range(b.x0, b.x1), z = s === 2 ? b.z0 + q : s === 3 ? b.z1 - q : br.range(b.z0, b.z1); if ((b.mouths || []).some(m => Math.abs(m[0] - x) < m[1] / 2 && Math.abs(z - (m[2] ? b.z1 : b.z0)) < 1)) continue; const k = br.range(.22, .42); D.put(2, br.pick(names), x, z, br.range(0, 6), k, k, WHITE1, .9); if (br.chance(.35)) c.O.sprig(x, 0, z, .15, .12, [.085, .1, .045], br, 6); } }
function stains(c, b, n, s0 = .5, s1 = 1.5, a = .75) { const { D, br } = c; D.at = c.regs.at(-1); for (let i = 0; i < n; i++) { const s = br.range(s0, s1); D.put(0, 'stain' + br.int(0, 1), br.range(b.x0, b.x1), br.range(b.z0, b.z1), br.range(0, 6), s, s * br.range(.6, 1), WHITE1, a); } }
function yard(c, b) {
  const { S, D, O, br, name } = c, W = ways(c, b, b.z0 + (b.z1 - b.z0) * br.range(.42, .58)), sd = br.range(0, 80), docks = name === 'docks'; c.regs.push({ ...b, y: 0 });
  const cinder = [.215, .205, .200];
  S.floor(b.x0, b.z0, b.x1, b.z1, { a: docks ? COBBLE : SETT, ta: mul(c.road, docks ? 1 : .92), b: DIRT, tb: docks ? mul(c.mud, .95) : cinder, sx: .45, ox: b.x0, oz: b.z0, f: (x, z, v) => {
    const t = trail(W, x, z), e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 62), way = clamp(1.7 - t, 0, 1), r = Math.abs(t - .72), g = bell(r, .2);
    v.mix = docks ? clamp(.12 + n * .75 + clamp(1 - e / .8, 0, 1) * .4 + g * .3 - way * .1, 0, .95) : clamp(1.02 - way * .85 + n * .5 + g * .2, 0, 1); v.pol = way * .45; v.grime = clamp(1 - e / .9, 0, 1) * .45 + Math.max(0, n2) * .35 + g * .12; v.wet = Math.max(0, n2 - .12) * .9 + g * .3 * c.def.wet; v.nx = n * .05; v.nz = n2 * .06; v.k = 1 + n2 * .12; } });
  D.at = c.regs.at(-1); stains(c, b, 9, .6, 1.8, .85); tufts(c, b, docks ? 14 : 8);
  for (const m of W.list) if (!m.pocket) for (const s of [-.72, .72]) D.strip(0, 'rut', m.x + s - .3, Math.min(m.z, W.zc), m.x + s + .3, Math.max(m.z, W.zc), 'z', false, WHITE1, .8, 5);
  if (docks) return;
  // narrow-gauge tub track let into the ground, with worn sleepers
  const z = clamp(W.zc + br.pick([-1, 1]) * br.range(2.6, 3.4), b.z0 + 1.5, b.z1 - 1.5), g = .42; for (let x = b.x0 + .3; x < b.x1; x += .62) { D.rect(1, x - .13, z - .72, x + .13, z + .72, [.04, .034, .028], .9, .32); D.rect(1, x - .1, z - .68, x + .1, z + .68, mul([.115, .092, .07], br.range(.7, 1.25)), .95, .3); for (const s of [-g, g]) D.rect(2, x - .05, z + s - .085, x + .05, z + s + .085, [.05, .045, .042], 1); }
  for (const s of [-g, g]) { D.rect(1, b.x0, z + s - .11, b.x1, z + s + .11, BLACK, .5); O.span(b.x0, -.02, z + s - .035, b.x1, .03, z + s + .035, mul(STEEL, .55)); }
  for (let i = 0; i < 90; i++) { const x = br.range(b.x0 + .1, b.x1 - .1), q = br.range(b.z0 + .1, b.z1 - .1); if (trail(W, x, q) > 1.1) O.chunk(x, .006, q, br.range(.02, .05), br, br.chance(.2) ? [.16, .08, .05] : [.05, .05, .053]); }
}
function court(c, b) {
  const { S, D, O, br, name } = c, W = ways(c, b), sd = br.range(0, 80), town = name === 'townhouse'; c.regs.push({ ...b, y: 0 });
  if (town) S.floor(b.x0, b.z0, b.x1, b.z1, { a: BRICK, ta: greyed(lin(c.def.brick, 1.35), .12), b: DIRT, tb: c.soil, sx: .7, ox: b.x0, oz: b.z0, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 64); v.mix = clamp(clamp(1 - e / .7, 0, 1) * .5 + (n - .25) * .7, 0, 1); v.grime = clamp(1 - e / 1.1, 0, 1) * .4 + Math.max(0, n) * .35; v.pol = clamp(1.4 - trail(W, x, z), 0, 1) * .7; v.wet = Math.max(0, n2 - .2) * .6; v.nx = n2 * .07; v.nz = n * .07; v.k = 1 + n2 * .14; } });
  else { S.floor(b.x0, b.z0, b.x1, b.z1, { a: FLAG, ta: mul(c.walk, .92), b: DIRT, tb: mul(c.soil, 1.9), sx: .5, ox: b.x0, oz: b.z0, f: (x, z, v) => { const e = Math.min(x - b.x0, z - b.z0, b.z1 - z), n = nf(x + sd, z, 24), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.mix = clamp(clamp((e - 1.2) / 1.6, 0, 1) * 1.15 + n * .55 - .1, 0, 1); v.grime = clamp(1 - e / .8, 0, 1) * .4 + Math.max(0, n) * .3; v.wet = Math.max(0, n2 - .1) * .8; v.pol = clamp(1.3 - t, 0, 1) * .5; v.nx = n2 * .12; v.nz = n * .12; v.k = 1 + n2 * .18 + clamp(1.2 - t, 0, 1) * .12; } });
    // brick path between the doors of the tenements
    const path = []; let lo = 1e9, hi = -1e9; for (const m of W.list) if (!m.pocket) { path.push({ x0: m.x - .7, x1: m.x + .7, z0: Math.min(m.z, W.zc - .7), z1: Math.max(m.z, W.zc + .7) }); lo = Math.min(lo, m.x); hi = Math.max(hi, m.x); } if (hi > lo) path.push({ x0: lo - .7, x1: hi + .7, z0: W.zc - .7, z1: W.zc + .7 });
    if (path.length) for (const q of union(path).cells) S.floor(q.x0, q.z0, q.x1, q.z1, { y: .005, a: BRICK, ta: greyed(lin(c.def.brick, 1.0), .28), b: DIRT, tb: mul(c.soil, 1.35), sx: .35, ox: b.x0, oz: b.z0, f: (x, z, v) => { const t = trail(W, x, z), n = nf(x + sd, z, 40); v.mix = clamp((t > .42 ? .34 : 0) + n * .7 + .12, 0, 1); v.grime = .12 + Math.max(0, n) * .3; v.pol = clamp(1 - t / .5, 0, 1) * .5; } }); }
  D.at = c.regs.at(-1); stains(c, b, 7); tufts(c, b, town ? 26 : 16); if (town) for (let i = 0; i < 40; i++) D.put(4, 'leaf', br.range(b.x0, b.x1), b.z0 + (b.z1 - b.z0) * br.next() ** 1.6, br.range(0, 6), .1, .1, br.pick([[.5, .3, .13], [.42, .2, .1], [.46, .4, .16]])); D.put(3, 'drain', clamp((b.x0 + b.x1) / 2 + br.range(-3, 3), b.x0 + 1, b.x1 - 1), W.zc + br.range(1.2, 2.2), 0, .36, .36, WHITE1, 1, 0, .5);
}
function market(c, b) {
  const { S, D, O, br } = c, W = ways(c, b), sd = br.range(0, 80), n = Math.max(2, Math.round((b.x1 - b.x0) / 6)), st = (b.x1 - b.x0) / n, zm = (b.z0 + b.z1) / 2; c.regs.push({ ...b, y: 0 });
  S.floor(b.x0, b.z0, b.x1, b.z1, { a: FAN, ta: mul(c.road, .92), b: DIRT, tb: mul(c.mud, 1.1), sx: .7, ox: b.x0, oz: b.z0, f: (x, z, v) => { const e = rim(b, x, z), n1 = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60); v.mix = clamp(n1 * .6 - .02 + clamp(1 - e / .6, 0, 1) * .3, 0, .85); v.grime = clamp(1 - e / 1, 0, 1) * .4 + Math.max(0, n1) * .35; v.wet = Math.max(0, n2 - .05) * .95; v.pol = clamp(1.6 - trail(W, x, z), 0, 1) * .6; v.k = 1 + n2 * .13; v.nx = n2 * .05; } });
  // pale granite bands mark out the stands
  const band = (x0, z0, x1, z1, sw) => S.floor(x0, z0, x1, z1, { y: .005, a: SLAB, ta: mul(c.kerb, .92), b: DIRT, tb: c.mud, s: 2.6, swap: sw, sx: .8, ox: x0, oz: z0, f: (x, z, v) => { const q = nf(x + sd, z, 40); v.mix = Math.max(0, q) * .5; v.grime = .1 + Math.max(0, q) * .3; v.pol = .3; } }), bw = .513;
  for (let i = 1; i < n; i++) band(b.x0 + i * st - bw / 2, b.z0, b.x0 + i * st + bw / 2, b.z1, true); for (let i = 0; i < n; i++) band(b.x0 + i * st + (i ? bw / 2 : 0), zm - bw / 2, b.x0 + (i + 1) * st - (i < n - 1 ? bw / 2 : 0), zm + bw / 2, false);
  D.at = c.regs.at(-1); stains(c, b, 8); for (const p of c.props) if (p.kind === 'stall' && within(b, p.x, p.z)) { for (let i = 0; i < 4; i++) { const k = br.pick(['straw0', 'straw1', 'scrap']), q = k === 'scrap'; D.put(4, k, p.x + br.range(-1.9, 1.9), p.z + br.range(-1.7, 1.7), br.range(0, 6), q ? .15 : .6, q ? .12 : .5, q ? [.5, .46, .38] : WHITE1, q ? .95 : .7); } for (let i = 0; i < 9; i++) { const x = p.x + br.range(-1.9, 1.9), z = p.z + br.range(-1.7, 1.7); if (within(b, x, z, -.1) && !within(p.bb, x, z, -.05)) O.chunk(x, .012, z, br.range(.03, .06), br, br.pick([[.10, .17, .06], [.13, .2, .08], [.3, .11, .05], [.27, .2, .09]])); } }
  for (const x of [b.x0 + st * .5, b.x1 - st * .5]) D.put(3, 'grate', x, zm, 0, .5, .25, WHITE1, 1, 0, .5);
}

// ---------------------------------------------------------------- gardens and the estate
const LAWNC = [.100, .128, .066];
function lawn(c, r, sd, tint = LAWNC, stripes = 0) { c.S.floor(r.x0, r.z0, r.x1, r.z1, { a: LAWN, ta: tint, b: DIRT, tb: c.soil, sx: .9, f: (x, z, v) => { const n = nf(x + sd, z, 28), n2 = nf(x, z + sd, 66); v.mix = clamp((n - .32) * .9, 0, .8); v.k = 1 + n2 * .22 + (stripes ? Math.sign(Math.sin((x + z) * stripes)) * .07 : 0); v.nx = n2 * .12; v.nz = n * .1; v.grime = Math.max(0, -n) * .2; } }); }
function gravel(c, cells, clear, y, tint, sd) { for (const q of cells) c.S.floor(q.x0, q.z0, q.x1, q.z1, { y, a: GRAVEL, ta: tint, b: DIRT, tb: mul(c.soil, 1.3), sx: .45, f: (x, z, v) => { const e = clear(x, z), n = nf(x + sd, z, 40); v.grime = clamp(1 - e / .4, 0, 1) * .35 + Math.max(0, n) * .2; v.mix = clamp(Math.max(0, n - .2) * .6 + clamp(1 - e / .3, 0, 1) * .3, 0, .7); v.pol = clamp(e / .8, 0, 1) * .5; v.wet = Math.max(0, -n - .3) * .6; v.k = 1 + bell(e - .75, .3) * .1; } }); }
/** planted bed with edging stones, foliage decals and a few upright leaves; stays below 8 cm where the cat walks */
function flowerbed(c, r, b, dens = 1, col = null, cuts = NONE) {
  const { S, D, O, br } = c, q = { x0: Math.max(b.x0, r.x0), x1: Math.min(b.x1, r.x1), z0: Math.max(b.z0, r.z0), z1: Math.min(b.z1, r.z1) }; if (q.x1 - q.x0 < .4 || q.z1 - q.z0 < .4) return; for (const w of carveAll([q], cuts)) S.floor(w.x0, w.z0, w.x1, w.z1, { y: .006, a: DIRT, ta: mul(c.soil, .95), sx: .6, f: (x, z, v) => { v.wet = .15; v.nx = nf(x, z, 90) * .2; } }); edging(c, q, .1, .05, col || mul(c.kerb, .85), br, .34, cuts);
  const free = (x, z) => !inAny(cuts, x, z); D.at = { ...q, y: 0 }; const area = (q.x1 - q.x0) * (q.z1 - q.z0); for (let i = 0, n = area * 3 * dens; i < n; i++) { const k = br.range(.22, .4), x = br.range(q.x0 + .15, q.x1 - .15), z = br.range(q.z0 + .15, q.z1 - .15); if (free(x, z)) D.put(2, 'plant' + br.int(0, 3), x, z, br.range(0, 6), k, k, WHITE1, 1); } for (let i = 0, n = area * 2.2 * dens; i < n; i++) { const x = br.range(q.x0 + .2, q.x1 - .2), z = br.range(q.z0 + .2, q.z1 - .2); if (free(x, z)) O.sprig(x, 0, z, .16, .11, br.pick([[.07, .105, .045], [.09, .12, .05], [.06, .085, .05]]), br, 6); }
}
/** ground that belongs to the furniture of a garden: paved rings, soil under hedges and trees; the most important first */
const FURN = { fountain: .95, statue: .6, bench: .3, urn: .3, tree: .6, hedge: .34 }, FURNS = Object.keys(FURN);
function furniture(c, b) { return c.props.filter(p => FURN[p.kind] && within(b, p.x, p.z)).sort((p, q) => FURNS.indexOf(p.kind) - FURNS.indexOf(q.kind)).map(p => { const r = grow(p.bb, FURN[p.kind]); return { p, kind: p.kind, x0: Math.max(b.x0, r.x0), x1: Math.min(b.x1, r.x1), z0: Math.max(b.z0, r.z0), z1: Math.min(b.z1, r.z1) }; }); }
function plantings(c, b, F) {
  const { S, D, br } = c; F.forEach((w, i) => { const cuts = F.slice(0, i).filter(q => hit(q, w)), p = w.p, hard = w.kind === 'fountain' || w.kind === 'statue'; if (w.kind === 'hedge' || w.kind === 'tree') flowerbed(c, w, b, .8, null, cuts);
    else { const m = FURN[w.kind]; for (const q of carveAll([{ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1 }], cuts)) S.floor(q.x0, q.z0, q.x1, q.z1, { y: .009, a: SLAB, ta: mul(hard ? c.kerb : c.walk, .92), b: DIRT, tb: c.mud, s: 1.8, sx: .6, ox: w.x0, oz: w.z0, f: (x, z, v) => { const e = Math.min(x - w.x0, w.x1 - x, z - w.z0, w.z1 - z); v.wet = w.kind === 'fountain' ? clamp(e / m, 0, 1) * .6 : 0; v.grime = .1 + clamp(e / m, 0, 1) * .2; v.mix = hard ? .05 : .2; } }); if (hard) edging(c, w, .12, .045, c.kerb, br, .5, cuts); }
    if (w.kind === 'tree') { D.at = { ...b, y: 0 }; for (let k = 0; k < 22; k++) { const a = br.range(0, TAU), d = br.range(.6, 3); D.put(4, 'leaf', p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, br.range(0, 6), .1, .1, br.pick([[.5, .3, .13], [.42, .2, .1], [.46, .4, .16]])); } } });
}
function garden(c, b) {
  const { D, O, br } = c, zc = (b.z0 + b.z1) / 2 + br.range(-.8, .8), W = ways(c, b, zc), sd = br.range(0, 80), hw = .95; c.regs.push({ ...b, y: 0, lawn: true }); lawn(c, b, sd);
  const R = []; let lo = b.x0 + 2.2, hi = b.x1 - 2.2; for (const m of W.list) { const s = m.pocket ? m.w / 2 : Math.max(hw, m.w / 2), z = m.pocket ? (m.side ? b.z1 - 1 : b.z0 + 1) : zc; R.push({ x0: Math.max(b.x0, m.x - s), x1: Math.min(b.x1, m.x + s), z0: Math.min(m.z, z), z1: Math.max(m.z, z) }); if (!m.pocket) { lo = Math.min(lo, m.x - hw); hi = Math.max(hi, m.x + hw); } }
  R.push({ x0: lo, x1: hi, z0: zc - hw, z1: zc + hw }); for (const s of [0, 1]) R.push({ x0: b.x0, x1: b.x1, z0: s ? b.z1 - 1.5 : b.z0, z1: s ? b.z1 : b.z0 + 1.5 }); const U1 = union(R), cl = (x, z) => { let d = 9; for (const e of U1.edges) if (rim(b, e[0], e[1]) > .02 || rim(b, e[2], e[3]) > .02) d = Math.min(d, segDist(x, z, e[0], e[1], e[2], e[3])); return d; };
  const F = furniture(c, b); gravel(c, U1.cells, cl, .005, [.250, .232, .205], sd); const brick = greyed(lin(c.def.brick, .95), .2);
  for (const [x0, z0, x1, z1, nx, nz] of U1.edges) { if (rim(b, (x0 + x1) / 2, (z0 + z1) / 2) < .05) continue; for (let s = 0, L = Math.hypot(x1 - x0, z1 - z0); s < L - .05; s += .27) { const e = Math.min(L, s + .27), k = mul(brick, br.range(.75, 1.2)); if (inAny(F, nz ? x0 + s + .13 : x0, nz ? z0 : z0 + s + .13)) continue; if (nz) O.dressed(x0 + s + .008, -.01, z0 - (nz > 0 ? 0 : .12), x0 + e - .008, .032 + br.range(0, .012), z0 + (nz > 0 ? .12 : 0), k, .014); else O.dressed(x0 - (nx > 0 ? 0 : .12), -.01, z0 + s + .008, x0 + (nx > 0 ? .12 : 0), .032 + br.range(0, .012), z0 + e - .008, k, .014); } }
  // long beds against the lawns' outer sides
  const free = carveAll([{ x0: b.x0 + .5, x1: b.x1 - .5, z0: b.z0 + 1.62, z1: b.z0 + 2.5 }, { x0: b.x0 + .5, x1: b.x1 - .5, z0: b.z1 - 2.5, z1: b.z1 - 1.62 }], R.slice(0, -2).map(r => grow(r, .5)).concat(F.map(q => grow(q, .2)), c.props.filter(p => within(b, p.x, p.z)).map(p => grow(p.bb, .4)))); for (const r of free) if (r.x1 - r.x0 > 1.4 && r.z1 - r.z0 > .7) flowerbed(c, r, b, 1.1);
  plantings(c, b, F); D.at = { ...b, y: 0 }; for (let i = 0; i < 26; i++) D.put(2, 'tuft' + br.int(0, 1), br.range(b.x0, b.x1), br.range(b.z0, b.z1), br.range(0, 6), .28, .28, [.7, .9, .6], .55);
}
const carveAll = (list, cuts) => { for (const q of cuts) list = carve(list, q); return list; };
function estate(c, b) {
  const { S, D, O, br } = c, zz = b.z1 - 4.4, gx = c.W0 / 2, sd = br.range(0, 80), W = ways(c, b), pale = greyed(lin(c.def.stone, 1.12), .42), grav = [.33, .312, .28]; c.regs.push({ ...b, y: 0, lawn: true });
  const paved = (z0, z1) => S.floor(b.x0, z0, b.x1, z1, { a: PALE, ta: pale, b: DIRT, tb: c.mud, sx: .8, ox: gx - .8, oz: z0, f: (x, z, v) => { const n = nf(x + sd, z, 30), n2 = nf(x, z + sd, 60), e = Math.min(z - z0, z1 - z); v.grime = clamp(1 - e / .5, 0, 1) * .28 + Math.max(0, n) * .22; v.mix = Math.max(0, n - .3) * .25; v.wet = Math.max(0, n2 - .3) * .5; v.pol = .3; v.k = 1 + n2 * .1; } });
  paved(zz + .3, b.z1); paved(b.z0, b.z0 + 2.6); const mid = { x0: b.x0, x1: b.x1, z0: b.z0 + 2.6, z1: zz + .3 }; lawn(c, mid, sd, [.092, .132, .066], 2.1);
  const F = furniture(c, b), J = c.props.find(p => p.kind === 'fountain' && within(b, p.x, p.z)), zc = (b.z0 + 2.6 + zz) / 2, R = [{ x0: gx - 1.75, x1: gx + 1.75, z0: mid.z0, z1: mid.z1 }, { x0: b.x0, x1: b.x1, z0: zc - .95, z1: zc + .95 }]; if (J) R.push({ x0: Math.max(b.x0, J.x - 2.9), x1: Math.min(b.x1, J.x + 2.9), z0: Math.max(mid.z0, J.z - 2.9), z1: Math.min(mid.z1, J.z + 2.9) });
  const U1 = union(R), cl = (x, z) => { let d = 9; for (const e of U1.edges) d = Math.min(d, segDist(x, z, e[0], e[1], e[2], e[3])); return d; }; gravel(c, U1.cells, cl, .005, grav, sd);
  for (const [x0, z0, x1, z1, nx, nz] of U1.edges) { if (nz && (Math.abs(z0 - mid.z0) < .02 || Math.abs(z0 - mid.z1) < .02) || nx && Math.min(x0 - b.x0, b.x1 - x0) < .05) continue; for (let s = 0, L = Math.hypot(x1 - x0, z1 - z0); s < L - .05;) { const e = Math.min(L, s + br.range(.7, 1.05)), k = mul(c.kerb, br.range(.85, 1.08)), m = (s + e) / 2; if (inAny(F, nz ? x0 + m : x0, nz ? z0 : z0 + m)) { s = e; continue; } if (nz) O.dressed(x0 + s + .01, -.01, z0 - (nz > 0 ? 0 : .15), x0 + e - .01, .045, z0 + (nz > 0 ? .15 : 0), k, .02); else O.dressed(x0 - (nx > 0 ? 0 : .15), -.01, z0 + s + .01, x0 + (nx > 0 ? .15 : 0), .045, z0 + e - .01, k, .02); s = e; } }
  // plinth below railings, hedge and wall; open at the gate
  for (const [a, e] of [[b.x0, gx - 1.6], [gx + 1.6, b.x1]]) for (let x = a; x < e - .05;) { const q = Math.min(e, x + br.range(1.1, 1.9)); O.dressed(x + .012, -.02, zz - .3, q - .012, .06, zz + .3, mul(c.kerb, br.range(.85, 1.08)), .03); x = q; } S.floor(gx - 1.6, zz - .3, gx + 1.6, zz + .3, { y: .008, a: SLAB, ta: mul(c.kerb, 1), tb: c.mud, s: 1.8, sx: .8, ox: gx - 1.6, oz: zz - .3 });
  O.dressed(b.x0, -.01, mid.z0 - .01, gx - 1.75, .045, mid.z0 + .15, mul(c.kerb, .95), .02); O.dressed(gx + 1.75, -.01, mid.z0 - .01, b.x1, .045, mid.z0 + .15, mul(c.kerb, .95), .02);
  const cuts = [...U1.cells.map(r => grow(r, .45)), ...F.map(q => grow(q, .2)), ...c.props.filter(p => within(b, p.x, p.z)).map(p => grow(p.bb, .4))]; for (const r of carveAll([{ x0: gx - 3.1, x1: gx - 2.15, z0: mid.z0 + .6, z1: zz - .9 }, { x0: gx + 2.15, x1: gx + 3.1, z0: mid.z0 + .6, z1: zz - .9 }], [...R.slice(1).map(r => grow(r, .45)), ...cuts.slice(U1.cells.length)])) if (r.x1 - r.x0 > .7 && r.z1 - r.z0 > 1) flowerbed(c, r, b, 1.3);
  plantings(c, b, F); D.at = { ...b, y: 0 }; for (let i = 0; i < 20; i++) D.put(4, 'leaf', br.range(b.x0, b.x1), br.range(b.z0, b.z1), br.range(0, 6), .1, .1, [.46, .34, .15]);
}
function stable(c, b) {
  const { S, D, br } = c, W = ways(c, b), sd = br.range(0, 80), zm = (b.z0 + b.z1) / 2; c.regs.push({ ...b, y: 0 });
  S.floor(b.x0, b.z0, b.x1, b.z1, { a: BRICK, ta: greyed(lin(c.def.stone, 1.12), .15), b: DIRT, tb: mul(c.mud, 1.25), sx: .6, s: .8, ox: b.x0, oz: b.z0, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 28), n2 = nf(x, z + sd, 60), g = bell(z - zm, .28); v.mix = clamp((n - .2) * .7 + clamp(1 - e / .5, 0, 1) * .25, 0, .8); v.grime = clamp(1 - e / 1, 0, 1) * .3 + Math.max(0, n) * .28 + g * .3; v.wet = g * .8 + Math.max(0, n2 - .25) * .5; v.nz = -(z - zm) * g * .9; v.pol = clamp(1.6 - trail(W, x, z), 0, 1) * .6; v.k = 1 + n2 * .13; } });
  const band = (x0, z0, x1, z1, sw) => S.floor(x0, z0, x1, z1, { y: .005, a: SLAB, ta: mul(c.kerb, .82), tb: c.mud, s: 2.4, swap: sw, sx: 1, ox: x0, oz: z0, f: (x, z, v) => { const q = nf(x + sd, z, 40); v.mix = Math.max(0, q) * .35; v.grime = .1 + Math.max(0, q) * .25; } }); band(b.x0, b.z0, b.x1, b.z0 + 1.1, false); for (const s of [-1, 1]) band(b.x0, zm + s * .42 - .16, b.x1, zm + s * .42 + .16, false);
  D.at = c.regs.at(-1); for (let i = 0; i < 26; i++) { const k = br.range(.5, .95); D.put(4, 'straw' + br.int(0, 1), br.range(b.x0, b.x1), br.chance(.6) ? b.z0 + br.range(.3, 3) : br.range(b.z0, b.z1), br.range(0, 6), k, k, WHITE1, br.range(.45, .85)); } for (let i = 0; i < 4; i++) D.put(2, 'dung', br.range(b.x0 + 1, b.x1 - 1), br.range(b.z0 + 2, b.z1 - 1), br.range(0, 6), .28, .24, WHITE1, .9); for (const x of [b.x0 + 4, b.x1 - 5]) D.put(3, 'drain', x, zm, 0, .3, .3, WHITE1, 1, 0, .5); stains(c, b, 5);
}
function kitchen(c) {
  const { S, O, D } = c, r = c.home.rect, d = c.home.door, w = (d.w || 1.5) / 2, rng = c.rng; needLayers([TILES]); c.regs.unshift({ ...r, y: .12, home: true }); const e = r.z1 - .4, warm = [.42, .36, .29];
  S.floor(r.x0 - .1, r.z0 - .1, r.x1 + .1, e, { y: .12, a: TILES, ta: warm, b: DIRT, tb: mul(c.mud, .8), sx: .6, ox: r.x0, oz: r.z0, f: (x, z, v) => { const q = Math.min(x - r.x0, r.x1 - x, z - r.z0), n = nf(x, z, 40); v.grime = clamp(1 - q / .5, 0, 1) * .3 + Math.max(0, n) * .16; v.pol = clamp(1.3 - Math.abs(x - d.x), 0, 1) * .5 + .15; v.k = 1 + n * .08; } });
  S.floor(r.x0 - .1, e - .04, r.x1 + .1, r.z1, { y: .116, a: SLAB, ta: mul(c.walk, .7), tb: c.mud, sx: 2, ox: r.x0, oz: e });
  O.dressed(d.x - w - .05, .02, e - .06, d.x + w + .05, .135, r.z1 + .04, mul(c.kerb, .4), .025); O.dressed(d.x - w - .35, -.02, r.z1 + .02, d.x + w + .35, .07, r.z1 + .46, mul(c.kerb, .45), .03); O.quad([r.x0, .12, r.z1 + .002], [r.x0, -.05, r.z1 + .002], [r.x1, -.05, r.z1 + .002], [r.x1, .12, r.z1 + .002], mul(c.kerb, .7));
  D.at = { x0: r.x0, x1: r.x1, z0: r.z0, z1: e, y: .12 }; D.strip(0, 'grime', r.x0, r.z0, r.x1, r.z0 + .5, 'x', false, WHITE1, .5); D.strip(0, 'grime', r.x0, r.z0, r.x0 + .4, e, 'z', false, WHITE1, .4); D.rect(1, d.x - .75, e - 1.15, d.x + .75, e - .25, [.05, .03, .02], .55); D.rect(1, d.x - .72, e - 1.12, d.x + .72, e - .28, [.26, .19, .11], 1, 0, .95); D.rect(1, d.x - .62, e - 1.02, d.x + .62, e - .38, [.16, .06, .045], 1, 0, .95); D.rect(1, d.x - .55, e - .95, d.x + .55, e - .45, [.27, .2, .12], 1, 0, .95); for (let i = 0; i < 3; i++) D.put(0, 'soft', r.x0 + 1.2 + rng.range(-.6, .6), r.z0 + 1.6 + rng.range(-.3, .5), 0, .5, .4, [.03, .025, .02], .5);
}

// ---------------------------------------------------------------- hazards, traces of use, decor
function puddle(c, x, z, s, rot, sx, seed, kind, r) { const C = Math.cos(rot), n = Math.sin(rot), w = s * 1.32 * sx, d = s * 1.32 / sx; let q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, j]) => [x + i * w * C + j * d * n, z - i * w * n + j * d * C, i * 1.32, j * 1.32]); q = clipRect(q, r); if (q.length < 3) return; const y = (r.y || 0) + .014 + (kind ? .002 : 0); for (const v of q) { c.Q.pos(v[0], y, v[1], 0, 1, 0); c.Q.aP.push(v[2], v[3], seed, kind); } c.Q.fan(q.length); }
function hazards(c) {
  const { D, rng } = c; for (const h of c.hazards) {
    if (h.kind === 'gutter' && !h.pit) { const r = c.regs.find(q => q.road && within(q, h.x, h.z)) || { y: -.12, z1: h.z1 }; flow(c, -FAR, h.z0 - .04, c.W0 + FAR, r.z1, r.y + .018, h.fx, 0, [.022, .028, .030]); D.at = { x0: -FAR, x1: c.W0 + FAR, z0: h.z0 - .6, z1: r.z1, y: r.y }; D.strip(0, 'grime', -FAR, h.z0 - .42, c.W0 + FAR, h.z0 + .06, 'x', true, WHITE1, .8, 5); for (const x of [h.fx > 0 ? c.W0 + 3 : -3]) D.put(3, 'grate', x, h.z, 0, .5, .27, WHITE1, 1, 0, .5); }
    else if (h.kind === 'slick') { const r = c.region(h.x, h.z) || { x0: h.x - 3, x1: h.x + 3, z0: h.z - 3, z1: h.z + 3, y: 0 }, oily = c.name === 'industrial'; D.at = r; D.put(0, 'stain1', h.x, h.z, rng.range(0, 6), h.r * 1.5, h.r * 1.5, WHITE1, .9); puddle(c, h.x, h.z, h.r * 1.18, rng.range(0, 6), rng.range(.95, 1.1), rng.next() * 9, oily ? 2 : 1, r); if (!oily) for (let i = 0; i < 3; i++) D.put(4, 'scales', h.x + rng.range(-.7, .7) * h.r, h.z + rng.range(-.7, .7) * h.r, rng.range(0, 6), .5, .25, WHITE1, .85, 0, .3); }
  }
}
function dressing(c) {
  const { D, O, S, rng } = c; for (const p of c.props) { const r = c.region(p.x, p.z), q = p.bb; if (!r || r.pit || p.y > .3) continue; D.at = r; const hw = (q.x1 - q.x0) / 2, hd = (q.z1 - q.z0) / 2, y = r.y || 0, scatter = (n, m, f) => { for (let i = 0; i < n; i++) { const x = p.x + rng.range(-1, 1) * (hw + m), z = p.z + rng.range(-1, 1) * (hd + m); if (within(r, x, z, -.08) && !within(q, x, z, .02)) f(x, z); } };
    if (p.kind === 'hay') { for (let i = 0; i < 6; i++) D.put(4, 'straw' + rng.int(0, 1), p.x + rng.range(-1, 1) * (hw + .4), p.z + rng.range(-1, 1) * (hd + .4), rng.range(0, 6), .8, .8, WHITE1, .9); }
    else if (p.kind === 'coal') { D.put(0, 'soft', p.x, p.z, 0, hw + 1, hd + 1, [.012, .012, .013], .85); scatter(26, .7, (x, z) => O.chunk(x, y + .01, z, rng.range(.03, .07), rng, [.028, .028, .032])); }
    else if (p.kind === 'brazier') { D.put(0, 'soft', p.x, p.z, 0, 1, 1, [.015, .013, .012], .75); scatter(9, .4, (x, z) => O.chunk(x, y + .006, z, .03, rng, [.09, .085, .08])); }
    else if (p.kind === 'trough' || p.kind === 'washtub') D.put(0, 'stain1', p.x + .2, p.z + .2, rng.range(0, 6), hw + .7, hd + .7, WHITE1, .9); else if (p.kind === 'machine' || p.kind === 'wagon') D.put(0, 'stain0', p.x, p.z, rng.range(0, 6), 1.3, 1.1, WHITE1, .85);
    if (!p.fence && q.x1 - q.x0 < 6 && q.z1 - q.z0 < 6 && p.kind !== 'gate') D.put(0, 'soft', p.x + .08, p.z + .08, 0, hw + .28, hd + .28, [.01, .01, .011], .5); }
}
function decor(c) {
  const { D, O, L, rng: R0, def } = c, TK = Math.SQRT1_2 / Math.tan(40 * Math.PI / 180), taken = [];
  const wet = (x, z, s, rot, sx, seed, forced) => { const r = c.region(x, z); if (!r || r.pit || r.home) return; if (r.lawn) s *= .7; if (r.x1 - r.x0 < 4) s = Math.min(s, .9); for (const h of c.hazards) if (h.x0 != null ? within(h, x, z, s * .8) : Math.hypot(h.x - x, h.z - z) < h.r + s) return; if (taken.some(t => Math.hypot(t[0] - x, t[1] - z) < (t[2] + s) * .75)) return; taken.push([x, z, s]); puddle(c, x, z, s, rot, sx, seed, 0, r.road || r.walk ? { ...r, z0: r.z0 + .02, z1: r.z1 - .02 } : r); };
  for (const l of c.lamps) { if (l.y > 5 || c.home && within(c.home.rect, l.x, l.z, .4) || !R0.chance(.25 + def.wet * .65)) continue; const k = l.y * TK, x = l.x + k + R0.range(-.4, .4), z = l.z + k + R0.range(-.4, .4); if (c.props.some(p => p.h > .3 && within(p.bb, x, z, -.1))) continue; wet(x, z, R0.range(1, 1.7), -Math.PI / 4 + R0.range(-.5, .5), R0.range(1, 1.35), R0.next() * 9); }
  for (const d of c.decor) {
    if (d.wall) continue; const { x, z, rot = 0, s = 1 } = d, r = c.region(x, z), rng = new RNG(d.seed || 1); if (!r || r.pit) continue; D.at = r; const y = r.y || 0, at = q => [x + rng.range(-q, q) * s, z + rng.range(-q, q) * s];
    switch (d.kind) {
      case 'puddle': wet(x, z, s * 1.05, rot, rng.range(.8, 1.3), rng.next() * 9); break;
      case 'crack': if (r.lawn) break; D.put(2, 'crack' + rng.int(0, 2), x, z, rot, s, s, WHITE1, .9); break;
      case 'stain': D.put(0, 'stain' + rng.int(0, 1), x, z, rot, s * 1.1, s * 1.1, WHITE1, .9); break;
      case 'litter': { const [a, b] = at(.4); D.put(4, 'news' + rng.int(0, 1), x, z, rot, .36, .28, mul([.74, .69, .60], rng.range(.7, 1)), 1, 0, .95); if (rng.chance(.6)) D.put(4, 'news' + rng.int(0, 1), a, b, rng.range(0, 6), .3, .23, mul([.74, .69, .60], rng.range(.55, .85)), 1, 0, .95); for (let i = 0; i < 4; i++) { const [u, v] = at(.8); D.put(4, 'scrap', u, v, rng.range(0, 6), rng.range(.07, .16), rng.range(.06, .14), mul([.62, .57, .48], rng.range(.5, .95)), .95); } break; }
      case 'straw': for (let i = 0; i < 3; i++) { const [u, v] = at(.5); D.put(4, 'straw' + rng.int(0, 1), u, v, rng.range(0, 6), s * .75, s * .7, WHITE1, .85); } break;
      case 'grate': if (r.lawn || r.road) break; D.put(3, rng.chance(.5) ? 'grate' : 'drain', x, z, 0, rng.chance(.5) ? .6 : .42, .34, WHITE1, 1, 0, .5); break;
      case 'leaves': D.put(4, 'leaves', x, z, rot, s * .9, s * .9, WHITE1, .95); for (let i = 0; i < 9; i++) { const [u, v] = at(1.2); D.put(4, 'leaf', u, v, rng.range(0, 6), .1, .1, rng.pick([[.5, .3, .13], [.42, .2, .1], [.46, .4, .16]])); } break;
      case 'moss': for (let i = 0; i < 2; i++) { const [u, v] = at(.5); D.put(2, 'moss' + rng.int(0, 1), u, v, rng.range(0, 6), s * .6, s * .5, WHITE1, .9); } break;
    }
  }
  D.at = null;
}
