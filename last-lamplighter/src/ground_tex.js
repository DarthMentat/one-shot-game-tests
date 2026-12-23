// Textures of the ground: noise, tileable surfaces painted stone by stone into a texture array, and the decal atlas. Everything procedural, drawn once and shared by all levels.
import { THREE, RNG, TAU, clamp, lerp } from './shared.js';

// ---------------------------------------------------------------- noise
export const TS = 1024, TILE = 16; const M = TS - 1; // every surface tile is 1024 px = 16 units
export let N0 = null; let N1 = null;
function fbm(seed, octaves) {
  const f = new Float32Array(TS * TS), rng = new RNG(seed), x0 = new Uint16Array(TS), x1 = new Uint16Array(TS), xf = new Float32Array(TS);
  for (const [P, amp] of octaves) {
    const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = (rng.next() - .5) * 2 * amp;
    for (let x = 0; x < TS; x++) { const q = x * P / TS, i = q | 0, t = q - i; x0[x] = i; x1[x] = (i + 1) % P; xf[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < TS; y++) { const a = x0[y] * P, b = x1[y] * P, t = xf[y], o = y * TS; for (let x = 0; x < TS; x++) { const i = x0[x], j = x1[x], u = xf[x], p = g[a + i] + (g[a + j] - g[a + i]) * u, q = g[b + i] + (g[b + j] - g[b + i]) * u; f[o + x] += p + (q - p) * t; } }
  }
  let s = 0; for (let i = 0; i < f.length; i += 7) s += f[i] * f[i]; const k = 42 / Math.sqrt(s / (f.length / 7)), o = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) o[i] = clamp(128 + f[i] * k, 0, 255); return o;
}
export const n0 = (x, y) => N0[((y & M) << 10) | (x & M)] / 127.5 - 1, n1 = (x, y) => N1[((y & M) << 10) | (x & M)] / 127.5 - 1;
const css = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`, grey = (v, a = 1) => css(v, v, v, a);
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
const walk = (rng, x, y, a, len, step = 9, bend = .5) => { const p = [[x, y]]; let q = a; for (let l = 0; l < len; l += step) { q += rng.range(-bend, bend); q += (a - q) * .18; x += Math.cos(q) * step; y += Math.sin(q) * step; p.push([x, y]); } return p; };
function crack(rng, put, x, y, a, len, w, depth = 2) { const p = walk(rng, x, y, a, len); for (let i = 1; i < p.length; i++) put([p[i - 1], p[i]], Math.max(1, w * (1 - .75 * i / p.length))); if (depth) for (let i = 2; i < p.length - 1; i += rng.int(3, 7)) crack(rng, put, p[i][0], p[i][1], a + (rng.chance(.5) ? 1 : -1) * rng.range(.5, 1.3), len * rng.range(.2, .45), w * .6, depth - 1); }

// ---------------------------------------------------------------- tileable surfaces, painted stone by stone into four float planes
export const SETT = 0, COBBLE = 1, FAN = 2, SLAB = 3, FLAG = 4, BRICK = 5, PLANK = 6, DIRT = 7, LAWN = 8, GRAVEL = 9, PALE = 10, TILES = 11, IRON = 12, BALLAST = 13, NL = 14;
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
  [SETT](rng) { bed(-5, .44, .06); stones(rng, courses(rng, 42, 27, 42), { gap: 3.4, round: 6, dome: 10, top: 5.5, tilt: 3.2, vary: .17, warm: .06, wob: 1.8, rough: .76, grain: .09 }); weather(.15); },
  [COBBLE](rng) { // rounded river cobbles
    bed(-6, .42, .10, .3); const n = 36, w = TS / n, P = []; for (let i = 0; i < n * n; i++) P.push([rng.range(.16, .84), rng.range(.16, .84), 1 + (rng.next() - .5) * .44, (rng.next() - .5) * .15, rng.range(-1, 1), rng.range(-1, 1)]);
    for (let y = 0, k = 0; y < TS; y++) for (let x = 0; x < TS; x++, k++) { const a = n1(x, y), gx = (x + a * 2) / w, gy = (y + n1(x + 400, y) * 2) / w, ix = Math.floor(gx), iy = Math.floor(gy); let d1 = 9, d2 = 9, m = 0, ux = 0, uy = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = ((iy + j + n) % n) * n + (ix + i + n) % n, p = P[q], dx = ix + i + p[0] - gx, dy = iy + j + p[1] - gy, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; m = q; ux = dx; uy = dy; } else if (d < d2) d2 = d; }
      const s1 = Math.sqrt(d1), d = Math.min((Math.sqrt(d2) - s1) * w * .5, (.62 - s1) * w) - 1.7 + a * .8; if (d <= 0) continue; const e = d < 11 ? 1 - d / 11 : 0, p = P[m]; HH[k] = 6.8 * (1 - e * e) - (ux * p[4] + uy * p[5]) * 3 + a * .4; TT[k] = p[2] * (1 + a * .09 + (d < 1.2 ? -.2 : 0)); QQ[k] = p[3]; RR[k] = .72 + a * .05; }
    weather(.16, .04);
  },
  [FAN](rng) { // overlapping fans of setts, four units wide
    bed(-5, .45, .05); const W = 256, R = 128, G = 5, ch = R / G, V = Array.from({ length: 4 * 8 * G * 24 }, () => [1 + (rng.next() - .5) * .32, (rng.next() - .5) * .1, rng.range(-1, 1), rng.range(-1, 1)]);
    for (let y = 0, k = 0; y < TS; y++) for (let x = 0; x < TS; x++, k++) { const a = n1(x, y), px = x + .5, py = y + .5; let j = Math.floor(py / R) + 1, dx = 0, dy = 0, c = 0, ds = 0, cut = 99; for (; ; j--) { c = Math.round((px - (j & 1) * R) / W); dx = px - (j & 1) * R - c * W; dy = j * R - py; ds = Math.hypot(dx, dy); if (ds < R) break; cut = Math.min(cut, ds - R); const s = Math.abs(dx) - W; cut = Math.min(cut, Math.hypot(s, dy) - R); }
      const v = R - ds, g = Math.min(G - 1, Math.floor(v / ch)), rm = R - (g + .5) * ch, n = Math.max(3, Math.round(rm * Math.PI / 30)), u = (Math.atan2(dx, dy) / Math.PI + .5) * n, i = Math.floor(u), fu = u - i, fv = v - g * ch, q = V[((((j + 8) % 8) * 4 + (c + 4) % 4) * G + g) * 24 + clamp(i, 0, 23)]; const ex = Math.min(Math.min(fu, 1 - fu) * rm * Math.PI / n, cut + 1) - 1.6, ey = Math.min(fv, ch - fv) - 1.6, r = 6; let d = ex < r && ey < r ? r - Math.hypot(r - ex, r - ey) : Math.min(ex, ey); d += a; if (d <= 0) continue; const e = d < 9.5 ? 1 - d / 9.5 : 0; HH[k] = 5.4 * (1 - e * e) + (dx / R) * q[2] * 1.5 + (fv / ch - .5) * q[3] * 3 + a * .5; TT[k] = q[0] * (1 + a * .1 + (d < 1.1 ? -.2 : e * .1)); QQ[k] = q[1]; RR[k] = .73 + a * .05; }
    weather(.14);
  },
  [SLAB](rng) { bed(-6, .4, .05); stones(rng, courses(rng, 10, 84, 140), { gap: 3.8, round: 3.4, dome: 7, top: 3.6, tilt: 7, vary: .12, warm: .045, wob: 1.6, chip: 12, grain: .08, rough: .84, edge: .1 }); scars(rng, 11, 90, 3); weather(.13); },
  [FLAG](rng) { // large, hollowed, random flagstones
    bed(-6, .42, .10, .3); const o = [], cut = (x, y, w, h) => { const big = Math.max(w, h); if (big > 176 || big > 104 && rng.chance(.55)) { const t = rng.range(.38, .62); if (w > h) { cut(x, y, w * t, h); cut(x + w * t, y, w * (1 - t), h); } else { cut(x, y, w, h * t); cut(x, y + h * t, w, h * (1 - t)); } } else o.push([x, y, w, h]); }; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cut(i * 256 + (j & 1) * 90, j * 256, 256, 256);
    stones(rng, o, { gap: 6.5, round: 9, dome: 11, top: 4.6, tilt: 12, vary: .17, warm: .08, wob: 3.4, chip: 18, grain: .09, rough: .84, edge: .1 }); scars(rng, 13, 80, 3); weather(.16);
  },
  [BRICK](rng) { // herringbone, bricks .25 x .5
    bed(-4, .48, 0); const o = [], n = 64; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = ((i - j) % 4 + 4) % 4; if (k === 0) o.push([i * 16, j * 16, 32, 16]); else if (k === 3) o.push([i * 16, j * 16, 16, 32]); }
    for (const b of o) { const q = rng.next(); b.push(q < .08 ? .76 : q > .94 ? 1.2 : 1, 0); } stones(rng, o, { gap: 2.6, round: 2.5, dome: 4.5, top: 3.4, tilt: 2.4, vary: .13, warm: .06, wob: 1.1, rough: .85, chip: 6 }); weather(.17);
  },
  [PLANK](rng) { // heavy boards along v, half a unit wide, with open joints
    bed(-14, .05, 0, 0); const n = 32, w = TS / n; for (let i = 0; i < n; i++) { let y = rng.range(0, TS), s = 0; const c = []; while (s < TS - 190) { const l = rng.range(250, 500); c.push(l); s += l; } const k = TS / s; for (let l of c) { l *= k; const x = i * w, t = 1 + (rng.next() - .5) * .34, q = (rng.next() - .5) * .10, ox = rng.int(0, M), tilt = rng.range(-1, 1) * .07, end = rng.range(0, .45);
      for (let py = Math.floor(y); py < y + l; py++) for (let px = Math.floor(x); px < x + w + 1; px++) { const lx = px + .5 - x, ly = py + .5 - y, a = n1(px * 2 + ox, (py >> 2) + ox), b = n0(px * 4 + ox, (py >> 1) + ox * 3), d = Math.min(Math.min(lx, w - lx) - 2 + n1(ox, py) * 1.1, Math.min(ly, l - ly) - 1.6 + a); if (d <= 0) continue; const e = d < 5 ? 1 - d / 5 : 0, m = ((py & M) << 10) | (px & M), en = Math.min(ly, l - ly); let h = 4.8 - e * e * 3.4 + a * 1.2 + b * .8 + (lx - w / 2) * tilt, tt = t * (1 + a * .14 + b * .15 + e * .08) * (en < 30 ? 1 - end * (1 - en / 30) : 1); const gr = ly % 96, nx = Math.min(Math.abs(lx - 8), Math.abs(lx - w + 8)), ny = Math.abs(gr - 48), nd = Math.hypot(nx, ny); if (nd < 2.4) { h -= 1.5; tt = .36; } else if (nd < 5) tt *= .82; HH[m] = h; TT[m] = tt; QQ[m] = q + b * .04; RR[m] = .82; }
      y += l; } }
    weather(.18, .03);
  },
  [DIRT](rng) { for (let y = 0, i = 0; y < TS; y++) for (let x = 0; x < TS; x++, i++) { const a = n1(x, y), b = n1(x * 2 + 33, y * 2), c = n0(x, y), d = n0(x * 3, y * 3 + 90); HH[i] = a * 2.2 + b * 1.1 + d * 3.5; TT[i] = .95 + c * .26 + a * .15 + b * .10 + d * .18; QQ[i] = .02 + c * .05; RR[i] = .95; } pebbles(rng, 1100, 2.2, 6, .4, .12); pebbles(rng, 1500, 1, 2.4, .4, .1); },
  [LAWN](rng) { bed(-3, .56, .05, .25); for (let i = 0; i < 56000; i++) { let x = rng.next() * TS, y = rng.next() * TS; const c = n0(x | 0, y | 0), a = rng.next() * TAU, l = 8 + rng.next() * 12, t = (.76 + rng.next() * .48) * (1 + c * .2), q = c * .07 + (rng.next() < .08 ? .12 : 0), dx = Math.cos(a), dy = Math.sin(a), z = i / 56000 * 4; for (let s = 0; s < l; s++) { const k = (((y | 0) & M) << 10) | ((x | 0) & M), h = z + 5 * Math.sin(s / l * 2.6); if (h > HH[k] - 1.5) { HH[k] = h; TT[k] = t * (.68 + .5 * s / l); QQ[k] = q; RR[k] = .93; } x += dx; y += dy; } } weather(.22, .05); },
  [GRAVEL](rng) { bed(-1, .75, .04, .12); pebbles(rng, 22000, 2.4, 5.4, .22, .06); weather(.12, .03); },
  [PALE](rng) { // large sawn flags with dark corner stones
    bed(-4, .46, .02); const n = 10, w = TS / n, o = [], c = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { o.push([i * w, j * w, w, w, ((i + j) & 1) ? .95 : 1.06]); c.push([i * w - 10, j * w - 10, 20, 20, .5]); }
    stones(rng, o, { gap: 3, round: 1.5, dome: 5, top: 2.6, tilt: 2.6, vary: .07, warm: .03, wob: .8, grain: .05, rough: .7, chip: 4, edge: .1 }); for (const [x, y] of c) for (let j = -12; j < 32; j++) for (let i = -12; i < 32; i++) { const u = Math.abs(i - 10) + Math.abs(j - 10); if (u < 18) { const k = (((y + j) & M) << 10) | ((x + i) & M); HH[k] = u > 15.5 ? -4 : 2.4; TT[k] = u > 15.5 ? .4 : .5 + n1(i + x | 0, j + y | 0) * .05; QQ[k] = -.05; } } scars(rng, 5, 80, 2.4, 4); weather(.12);
  },
  [TILES](rng) { // octagons in two stone colours with small dark squares between them
    const w = 64, n = TS / w, V = Array.from({ length: n * n * 2 }, () => [1 + (rng.next() - .5) * .16, (rng.next() - .5) * .05, rng.range(-1, 1), rng.range(-1, 1)]), ring = (u, v) => Math.max(Math.abs(u), Math.abs(v), (Math.abs(u) + Math.abs(v)) * .7071 * 1.06);
    bed(-3, .46, .02); for (let y = 0, k = 0; y < TS; y++) for (let x = 0; x < TS; x++, k++) { const a = n1(x, y), i = Math.floor(x / w), j = Math.floor(y / w), u = x + .5 - (i + .5) * w, v = y + .5 - (j + .5) * w, r = ring(u, v), p = (i + j) & 1; let d, q, t, wm;
      if (r < w / 2) { d = w / 2 - r - 1.3; q = V[j * n + i]; t = p ? .84 : 1.05; wm = p ? -.04 : .06; if (r > 19.5 && r < 21) t *= .86; }
      else { const c = Math.round(x / w) % n, e = Math.round(y / w) % n, U = Math.abs(x + .5 - Math.round((x + .5) / w) * w), W = Math.abs(y + .5 - Math.round((y + .5) / w) * w); d = 17.4 - U - W; q = V[n * n + e * n + c]; t = .62; wm = -.03; }
      d += a * .5; if (d <= 0) continue; const e = d < 4 ? 1 - d / 4 : 0; HH[k] = 2.4 * (1 - e * e) + (u * q[2] + v * q[3]) * .02 + a * .4; TT[k] = t * q[0] * (1 + a * .05 + e * .08); QQ[k] = q[1] + wm; RR[k] = .55 + a * .05; }
    scars(rng, 9, 40, 2.2, 3); weather(.12);
  },
  [IRON](rng) { // cast floor plates, two units square: chequered, ribbed or plain, all riveted along the rim
    bed(-7, .3, .08); const w = 128, n = TS / w, put = (x, y, h, t) => { const k = ((y & M) << 10) | (x & M); HH[k] += h; TT[k] *= t; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = i * w, Y = j * w, kind = rng.next(), tone = 1 + (rng.next() - .5) * .3, q0 = (rng.next() - .5) * .06, tx = rng.range(-1, 1) * .016, ty = rng.range(-1, 1) * .016, rot = rng.chance(.5), hx = rng.int(0, 900);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const px = X + x, py = Y + y, a = n1(px, py), b = n0(px * 2 + hx, py * 2), e0 = Math.min(x, y, w - 1 - x, w - 1 - y), d = e0 - 1.6; if (d <= 0) continue; const e = d < 4 ? 1 - d / 4 : 0, rust = clamp((b - .28) * 1.9 + (d < 9 ? .24 * (1 - d / 9) : 0), 0, 1), k = ((py & M) << 10) | (px & M); let h = 3 - e * e * 2.4 + (x - 64) * tx + (y - 64) * ty + a * .5, t = tone * (1 + a * .07 + e * .16);
        if (d > 17 && kind < .62) { const c = 24, u = rot ? x : y, v = rot ? y : x, cx = Math.floor(u / c), cy = Math.floor(v / c), fx = u - (cx + .5) * c, fy = v - (cy + .5) * c, s = (cx + cy) & 1, l = s ? fx + fy : fx - fy, m = s ? fx - fy : fx + fy, o = 1 - Math.hypot(l / 12, m / 4.2); if (o > 0) { h += Math.min(1, o * 2.4) * 2.2; t *= 1 + .22 * Math.min(1, o * 2); } } else if (d > 17 && kind < .8) { const u = (rot ? x : y) % 16; if (u > 2 && u < 9) { h += 1.8; t *= 1.10; } else t *= .92; }
        HH[k] = h; TT[k] = t * (1 - rust * .12); QQ[k] = q0 + rust * .30; RR[k] = .56 + rust * .3 + a * .05; }
      for (let s = 0; s < 4; s++) for (let r = 0; r < 5; r++) { const u = 10 + r * 27, [cx, cy] = s === 0 ? [u, 9] : s === 1 ? [u, w - 9] : s === 2 ? [9, u] : [w - 9, u]; for (let y = -6; y < 7; y++) for (let x = -6; x < 7; x++) { const l = Math.hypot(x, y); if (l < 4.6) put(X + cx + x | 0, Y + cy + y | 0, 2.6 * Math.sqrt(1 - (l / 4.8) ** 2), 1.16); else if (l < 6) put(X + cx + x | 0, Y + cy + y | 0, 0, .72); } } }
    scars(rng, 4, 60, 2.4, 3); weather(.16, .05);
  },
  [BALLAST](rng) { bed(-3, .5, .04, .2); pebbles(rng, 9000, 4, 9.5, .26, .07, .6); weather(.14, .04); },
};
export const T = { A: null, N: null, nz: null, done: new Set() };
export function initTextures() {
  if (T.A) return; N0 = fbm(77, [[4, 1], [8, .8], [16, .55], [32, .38], [64, .24], [128, .12]]); N1 = fbm(78, [[32, .5], [64, .8], [128, .8], [256, .6], [512, .35]]);
  const arr = (c, f) => { const t = new THREE.DataArrayTexture(new Uint8Array(TS * TS * c * NL), TS, TS, NL); t.format = f; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t; }; T.A = arr(4, THREE.RGBAFormat); T.N = arr(2, THREE.RGFormat);
  const n = 512, d = new Uint8Array(n * n * 4); for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) { d[k] = N0[y * 2 * TS + x * 2]; d[k + 1] = N0[(((y * 2 + 331) & M) << 10) | ((x * 2 + 677) & M)]; d[k + 2] = N1[y * 2 * TS + x * 2]; d[k + 3] = N1[(((y * 2 + 503) & M) << 10) | ((x * 2 + 219) & M)]; }
  const t = T.nz = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
}
/** colour plane: sqrt(tone / 2.5), warmth, height, roughness; normal plane: xy */
export function needLayers(ids) {
  let fresh = false; for (const id of ids) {
    if (T.done.has(id)) continue; T.done.add(id); fresh = true; HH ??= new Float32Array(TS * TS); TT ??= new Float32Array(TS * TS); QQ ??= new Float32Array(TS * TS); RR ??= new Float32Array(TS * TS); RECIPES[id](new RNG(900 + id * 17));
    const A = T.A.image.data, N = T.N.image.data; let p = id * TS * TS * 4, q = id * TS * TS * 2;
    for (let y = 0, i = 0; y < TS; y++) { const u = ((y - 1) & M) << 10, d = ((y + 1) & M) << 10, r = y << 10; for (let x = 0; x < TS; x++, i++) { A[p++] = Math.min(255, 255 * Math.sqrt(Math.max(.03, TT[i]) / 2.5)); A[p++] = clamp(128 + QQ[i] * 255, 0, 255); A[p++] = clamp(128 + HH[i] * 9, 0, 255); A[p++] = clamp(RR[i] * 255, 0, 255); const nx = (HH[r | ((x - 1) & M)] - HH[r | ((x + 1) & M)]) * .2, ny = (HH[u | x] - HH[d | x]) * .2, l = 127 / Math.sqrt(nx * nx + ny * ny + 1); N[q++] = 128 + nx * l; N[q++] = 128 + ny * l; } }
    if (T.up) { T.A.addLayerUpdate(id); T.N.addLayerUpdate(id); }
  }
  if (fresh) { T.A.needsUpdate = T.N.needsUpdate = true; T.N.onUpdate = () => { T.up = true; }; }
}

// ---------------------------------------------------------------- decal atlas: 8 x 8 cells of 256 px
let atlas = null; export const CELL = {};
export function initAtlas() {
  if (atlas) return atlas; const S = 2048, g = canvas(S), rng = new RNG(4242), rr = (a, b) => rng.range(a, b); g.lineCap = g.lineJoin = 'round';
  const at = (name, c, r, w, h, f) => { CELL[name] = [c / 8 + .003, r / 8 + .003, (c + w) / 8 - .003, (r + h) / 8 - .003]; g.save(); g.beginPath(); g.rect(c * 256, r * 256, w * 256, h * 256); g.clip(); g.translate(c * 256 + w * 128, r * 256 + h * 128); f(w * 128, h * 128); g.restore(); };
  const blob = (x, y, r, col, a, hard = 0) => { const q = g.createRadialGradient(x, y, r * hard, x, y, r); q.addColorStop(0, css(...col, a)); q.addColorStop(1, css(...col, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath(); g.fill(); }, stroke = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke(); };
  const pol = (R) => { const a = rr(0, TAU), d = R * Math.sqrt(rng.next()); return [Math.cos(a) * d, Math.sin(a) * d]; };
  for (let v = 0; v < 3; v++) at('crack' + v, v * 2, 0, 2, 2, R => { const L = [], n = v === 2 ? 4 : 2, a0 = rr(0, 6); for (let i = 0; i < n; i++) crack(rng, (p, w) => L.push([p, w]), rr(-14, 14), rr(-14, 14), a0 + i * TAU / n + rr(-.5, .5), R * .84, 15 - v * 2, 2); for (const [d, col, k] of [[5, grey(150, .22), .8], [0, grey(7, .92), 1]]) for (const [p, w] of L) stroke([[p[0][0] + d, p[0][1] + d], [p[1][0] + d, p[1][1] + d]], w * k, col); });
  for (const [v, c, r] of [[0, 6, 0], [1, 0, 2]]) at('stain' + v, c, r, 2, 2, R => { for (let i = 0; i < 26; i++) { const [x, y] = pol(R * .55); blob(x, y, R * rr(.16, .42), [24, 22, 20], .10, .3); } for (let i = 0; i < 16; i++) { const [x, y] = pol(R * .88); blob(x, y, R * rr(.02, .06), [22, 20, 18], .3, .5); } });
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
