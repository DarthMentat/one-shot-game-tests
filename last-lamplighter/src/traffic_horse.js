// The horse: one distance field of muscles, meshed and smoothly skinned, four coats in two breeds, and the legs that walk and trot without sliding.
import { THREE, RNG, clamp, lerp, damp, smooth, TAU } from './shared.js';
import { Build, piv, makeSkinned, sin, cos, abs, max, min, sqrt, floor, exp, atan2, hypot, PI, V3, M4, fract, noise, BLACK, BRASS, HOOF, _v, _w } from './traffic_kit.js';

// ============================================================ the horse: a distance field of muscles, meshed once (surface nets), smoothly skinned by nearness
const HB = { CH: 0, PV: 1, N1: 2, N2: 3, HD: 4, EL: 5, ER: 6, T1: 7, T2: 8, T3: 9, LEG: 10, R: 26, N: 30 }; // LEG + 4 * leg + segment; legs: front left, front right, hind left, hind right. R = reins: front part left, right, back part left, right
// joints [y, z] at rest. front: shoulder pivot, elbow, knee, fetlock, toe. hind: hip, stifle, hock, fetlock, toe
const JF = { S: [1.72, .24], E: [1.14, .3], K: [.645, .355], F: [.25, .335], T: [0, .48] }, JH = { H: [1.52, -.7], S: [1.14, -.5], K: [.74, -.99], F: [.27, -.93], T: [0, -.78] };
export const NOSE = 1.23, PIV = { body: [0, 1.4, -.05], pel: [0, 1.6, -.3], n1: [0, 1.52, .3], n2: [0, 1.92, .6], hd: [0, 2.4, .86], earL: [.07, 2.5, .87], earR: [-.07, 2.5, .87], t1: [0, 1.67, -1.06], t2: [0, 1.42, -1.18], t3: [0, 1.12, -1.2] };
export const BREED = { light: { g: 1, bx: 1, leg: 1, nk: 1, hd: 1, hx: .18 }, heavy: { g: 1.06, bx: 1.2, leg: 1.3, nk: 1.16, hd: 1.1, hx: .215 } };

function muscles(q) {
  const L = [], g = q.g, w = q.bx, l = q.leg, n = q.nk, d = q.hd, X = q.hx, Y = X + .01, { CH, PV, N1, N2, HD } = HB;
  const E = (b, x, y, z, rx, ry, rz, k = .1) => L.push({ b, t: 0, x, y, z, rx, ry, rz, k }), C = (b, x, y, z, r, x1, y1, z1, r1, k = .1, sx = 1) => L.push({ b, t: 1, x, y, z, r, dx: x1 - x, dy: y1 - y, dz: z1 - z, r1, k, sx, l2: (x1 - x) ** 2 + (y1 - y) ** 2 + (z1 - z) ** 2 });
  // barrel, withers, croup, buttocks
  E(CH, 0, 1.4, .2, .32 * w, .46 * g, .46); E(CH, 0, 1.36, -.2, .37 * w, .43 * g, .48); E(PV, 0, 1.42, -.5, .33 * w, .39 * g, .42); C(CH, 0, 1.72, .26, .17, 0, 1.68, -.12, .14, .16, 1.2);
  E(PV, .135 * w, 1.55, -.7, .22 * w, .345 * g, .37, .09); C(PV, 0, 1.68, -.66, .17, 0, 1.6, -1.0, .1, .1); E(PV, .17 * w, 1.37, -.91, .165 * w, .33, .22, .08); C('t', .19 * w, 1.46, -.72, .25, X + .035, 1.14, -.55, .165, .08, 1.45);
  // breast, shoulder, front leg
  E(CH, .125 * w, 1.25, .48, .17 * w, .23 * g, .2, .06); C('s', .19 * w, 1.62, .26, .17, .225 * w, 1.28, .43, .165, .05, 1.15); C('s', .22 * w, 1.27, .42, .16, X + .01, 1.14, .3, .14 * sqrt(l), .06);
  C('f1', X, 1.13, .3, .132 * l, X, .74, .345, .074 * l, .05); C('f1', X, .69, .355, .078 * l, X, .645, .358, .078 * l, .03); C('f2', X, .63, .356, .076 * l, X, .56, .35, .058 * l, .03); C('f2', X, .57, .35, .053 * l, X, .3, .334, .052 * l, .03); C('f2', X, .27, .33, .07 * l, X, .25, .33, .07 * l, .03); C('f3', X, .24, .345, .06 * l, X, .1, .4, .078 * l, .03);
  // gaskin, hock with its point, cannon, pastern
  C('h1', X + .03, 1.15, -.55, .15 * sqrt(l), Y, .84, -.93, .074 * l, .06); C('h1', Y, 1.06, -.86, .06, Y, .84, -1.03, .04 * l, .05); C('h2', Y, .79, -.99, .076 * l, Y, .7, -.985, .074 * l, .03); C('h2', Y, .84, -1.05, .045 * l, Y, .7, -1.03, .04 * l, .03); C('h2', Y, .69, -.985, .06 * l, Y, .32, -.935, .055 * l, .03); C('h2', Y, .29, -.93, .073 * l, Y, .27, -.93, .073 * l, .03); C('h3', Y, .26, -.915, .062 * l, Y, .1, -.86, .08 * l, .03);
  // arched neck, head: poll, deep jowl, straight nose, muzzle, chin, brow
  C(N1, 0, 1.5, .33, .36 * sqrt(n), 0, 1.86, .57, .265 * n, .12, 1.6 / sqrt(w)); C(N2, 0, 1.86, .57, .26 * n, 0, 2.2, .745, .195 * n, .08, 1.6 / sqrt(w)); C(N2, 0, 2.2, .745, .19 * n, 0, 2.39, .84, .15 * n, .08, 1.45);
  C(HD, 0, 2.42, .885, .125 * d, 0, 2.24, .985, .132 * d, .05, 1.25); E(HD, .05, 2.2, .9, .07 * d, .165 * d, .135 * d, .04); C(HD, 0, 2.24, .99, .125 * d, 0, 1.93, 1.095, .083 * d, .05, 1.2); E(HD, 0, 1.885, 1.11, .085 * d, .098 * d, .095 * d, .04); C(HD, 0, 1.83, 1.05, .05 * d, 0, 1.95, 1.0, .05 * d, .04); E(HD, .092 * d, 2.28, .985, .035, .05, .05, .03); E(HD, .06, 1.87, 1.165, .03, .035, .03, .02);
  return L;
}
function dist1(m, x, y, z) {
  if (m.t === 0) { const a = (x - m.x) / m.rx, b = (y - m.y) / m.ry, c = (z - m.z) / m.rz, k0 = sqrt(a * a + b * b + c * c), d = a / m.rx, e = b / m.ry, f = c / m.rz, k1 = sqrt(d * d + e * e + f * f); return k1 < 1e-6 ? -min(m.rx, m.ry, m.rz) : k0 * (k0 - 1) / k1; }
  const a = x - m.x, b = y - m.y, c = z - m.z, t = clamp((a * m.dx + b * m.dy + c * m.dz) / m.l2, 0, 1), d = (a - m.dx * t) * m.sx, e = b - m.dy * t, f = c - m.dz * t; return (sqrt(d * d + e * e + f * f) - lerp(m.r, m.r1, t)) / (m.sx > 1 ? 1 + (m.sx - 1) * .5 : 1);
}
function field(L, x, y, z) { x = abs(x); let d = 9; for (let i = 0; i < L.length; i++) { const m = L[i], e = dist1(m, x, y, z), h = max(m.k - abs(d - e), 0) / m.k; d = min(d, e) - h * h * m.k * .25; } return d; }
const SEG = { s: [0, 0], f1: [0, 1], f2: [0, 2], f3: [0, 3], t: [2, 0], h1: [2, 1], h2: [2, 2], h3: [2, 3] };
const boneOf = (b, left) => typeof b === 'number' ? b : HB.LEG + (SEG[b][0] + (left ? 0 : 1)) * 4 + SEG[b][1];

/** surface nets over the field, right half mirrored from the left */
function meshHorse(L) {
  const h = .046, x0 = -h * .5, y0 = .07, z0 = -1.3, nx = 14, ny = 58, nz = 58, S = new Float32Array(nx * ny * nz).fill(1), at = (i, j, k) => i + nx * (j + ny * k), Bk = 4, far = h * Bk * .9 + .06;
  for (let k = 0; k < nz; k += Bk) for (let j = 0; j < ny; j += Bk) for (let i = 0; i < nx; i += Bk) { const m = h * (Bk - 1) / 2, d = field(L, x0 + i * h + m, y0 + j * h + m, z0 + k * h + m), away = abs(d) > far; if (away && d > 0) continue; for (let c = k; c < min(nz, k + Bk); c++) for (let b = j; b < min(ny, j + Bk); b++) for (let a = i; a < min(nx, i + Bk); a++) S[at(a, b, c)] = away ? -1 : field(L, x0 + a * h, y0 + b * h, z0 + c * h); }
  const P = [], N = [], I = [], W = [], idx = [], id = new Int32Array(nx * ny * nz).fill(-1), acc = new Float32Array(HB.N), e = .012, EG = []; for (let c = 0; c < 12; c++) { const ax = c >> 2, u = c & 1, v = c >> 1 & 1, a = ax === 0 ? [0, u, v] : ax === 1 ? [u, 0, v] : [u, v, 0], b = a.slice(); b[ax] = 1; EG.push([a, b]); }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, px = 0, py = 0, pz = 0; for (const [a, b] of EG) { const s = S[at(i + a[0], j + a[1], k + a[2])], q = S[at(i + b[0], j + b[1], k + b[2])]; if (s < 0 === q < 0) continue; const t = s / (s - q); px += a[0] + (b[0] - a[0]) * t; py += a[1] + (b[1] - a[1]) * t; pz += a[2] + (b[2] - a[2]) * t; n++; }
    if (!n) continue; let x = i ? x0 + (i + px / n) * h : 0, y = y0 + (j + py / n) * h, z = z0 + (k + pz / n) * h, gx, gy, gz;
    for (let r = 0; r < 3; r++) { gx = field(L, x + e, y, z) - field(L, x - e, y, z); gy = field(L, x, y + e, z) - field(L, x, y - e, z); gz = field(L, x, y, z + e) - field(L, x, y, z - e); const g = 1 / (hypot(gx, gy, gz) || 1); gx *= g; gy *= g; gz *= g; if (r === 2) break; const d = clamp(field(L, x, y, z), -h, h) * .8; if (i) x -= gx * d; y -= gy * d; z -= gz * d; }
    id[at(i, j, k)] = P.length / 3; P.push(x, y, z); N.push(i ? gx : 0, gy, gz);
    let dm = 9; for (const m of L) dm = min(dm, dist1(m, x, y, z)); acc.fill(0); for (const m of L) { acc[boneOf(m.b, 1)] += exp(-(dist1(m, x, y, z) - dm) / .028); if (typeof m.b !== 'number') acc[boneOf(m.b, 0)] += exp(-(dist1(m, -x, y, z) - dm) / .028); }
    let sum = 0; const bw = []; for (let c = 0; c < 4; c++) { let b = 0; for (let a = 1; a < HB.N; a++) if (acc[a] > acc[b]) b = a; I.push(b); bw.push(acc[b]); sum += acc[b]; acc[b] = 0; } for (const w of bw) W.push(w / sum);
  }
  const QD = [[[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]], [[-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]], [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]]];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const s = S[at(i, j, k)] < 0; for (let ax = 0; ax < 3; ax++) { if (!i) continue; const q = S[at(i + (ax === 0), j + (ax === 1), k + (ax === 2))] < 0; if (s === q) continue; const [a, b, c, d] = QD[ax].map(o => id[at(i + o[0], j + o[1], k + o[2])]); if (min(a, b, c, d) < 0) continue; if (s) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); } }
  const n = P.length / 3, mir = b => b >= HB.LEG && b < HB.R ? HB.LEG + ((b - HB.LEG >> 2) ^ 1) * 4 + (b - HB.LEG & 3) : b, map = new Int32Array(n);
  for (let i = 0; i < n; i++) { if (P[i * 3] === 0) { map[i] = i; continue; } map[i] = P.length / 3; P.push(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); N.push(-N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); for (let c = 0; c < 4; c++) { I.push(mir(I[i * 4 + c])); W.push(W[i * 4 + c]); } }
  for (let i = 0, l = idx.length; i < l; i += 3) idx.push(map[idx[i]], map[idx[i + 2]], map[idx[i + 1]]);
  return { P, N, I, W, idx };
}

// body, underside, lower legs, mane and tail, muzzle; blaze = width, socks = bitmask of white feet
const COATS = [
  { body: 0x6f442e, low: 0x5c3826, legs: 0x211d1c, mane: 0x1d1a1a, nose: 0x2c2422, blaze: .5, socks: 4 },          // bay
  { body: 0x37363b, low: 0x2f2e33, legs: 0x29282b, mane: 0x1f1f23, nose: 0x242326, blaze: 1, socks: 12 },          // black
  { body: 0x8d8f93, low: 0xa3a4a6, legs: 0x4c4c50, mane: 0xb4b1aa, nose: 0x47474b, blaze: 0, socks: 0, dapple: 1 }, // dapple grey
  { body: 0x86512f, low: 0x774a2f, legs: 0x7a4b30, mane: 0xa88a60, nose: 0x5e4438, blaze: 1.3, socks: 15 },        // chestnut
];
export function makeHorses() {
  const out = {}; for (const type in BREED) {
    const q = BREED[type], heavy = type === 'heavy', L = muscles(q), M = meshHorse(L), rng = new RNG(heavy ? 91 : 47), spots = []; for (let i = 0; i < 260; i++) spots.push([rng.range(-1.2, .7), rng.range(.95, 2.2), rng.range(.035, .062), rng.chance(.5) ? 1 : -1]);
    out[type] = COATS.map(c => {
      const G = new Build(), n = M.P.length / 3, hx = h => new THREE.Color(h), col = hx(0), K = { body: hx(c.body), low: hx(c.low), legs: hx(c.legs), nose: hx(c.nose), white: hx(0xb9b4aa), dark: hx(0x5b5e64), lt: hx(0xb8b9ba) }, vc = [];
      for (let i = 0; i < n; i++) {
        const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2], ny = M.N[i * 3 + 1], nz = M.N[i * 3 + 2], hd = M.I[i * 4] === HB.HD, ax = abs(x); col.copy(K.body).lerp(K.low, clamp(.5 - ny, 0, 1) * .8);
        if (c.dapple && !hd) { col.lerp(K.dark, .25 + .3 * smooth(1.2, .1, y - 1.05)); let s = 0; for (const p of spots) if (p[3] * x > -.02) s = max(s, 1 - smooth(p[2] * .55, p[2], hypot(z - p[0], y - p[1]))); col.lerp(K.lt, s * .75 * smooth(.85, 1.15, y)); }
        if (!hd && y < 1.05) { col.lerp(K.legs, smooth(.95, .62, y)); if (c.socks >> (z > -.2 ? 0 : 2) + (x > 0 ? 0 : 1) & 1) col.lerp(K.white, smooth(.46, .38, y)); }
        if (hd) { const u = clamp((2.42 - y) / .55, 0, 1); col.lerp(K.nose, smooth(.72, .95, u)); if (c.blaze && nz > .25 && u > 0 && c.blaze * (1 - smooth(.022 + .02 * c.blaze, .05 + .025 * c.blaze, ax)) * smooth(1, .9, u) > .3) col.lerp(K.white, .95); if (hypot(ax - .1 * q.hd, y - 2.28, z - 1) < .045) col.set(0x08080a); if (hypot(ax - .07, (y - 1.87) * .8, z - 1.18) < .035) col.set(0x0c0a0a); }
        const k = .82 + .18 * clamp(ny + .5, 0, 1); vc.push(col.r * k, col.g * k, col.b * k);
      }
      dress(G, L, q, heavy, c, rng);
      const g = new THREE.BufferGeometry(), nb = G.I.length, t = n + nb, P = new Float32Array(t * 3), N = new Float32Array(t * 3), C = new Float32Array(t * 3), SI = new Uint8Array(t * 4), SW = new Uint8Array(t * 4), l = M.idx.length, ix = new Uint16Array(l + nb);
      P.set(M.P); P.set(G.P, n * 3); N.set(M.N); N.set(G.N, n * 3); C.set(vc); C.set(G.C, n * 3); SI.set(M.I); for (let i = 0; i < n * 4; i++) SW[i] = Math.round(M.W[i] * 255); ix.set(M.idx); for (let i = 0; i < nb; i++) { SI[(n + i) * 4] = G.I[i]; SW[(n + i) * 4] = 255; ix[l + i] = n + i; }
      const A = (k, a, s, nr) => g.setAttribute(k, new THREE.BufferAttribute(a, s, nr)), O = new Float32Array(t); O.fill(.034, 0, n); A('aOut', O, 1); A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('skinIndex', SI, 4); A('skinWeight', SW, 4, true); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
    });
  } return out;
}

/** ears, mane, tail, feathering, hooves and harness */
function dress(G, L, q, heavy, c, rng) {
  const X = q.hx, w = q.bx, { CH, PV, N1, N2, HD } = HB, M = c.mane, shade = (h, k) => new THREE.Color(h).multiplyScalar(k).getHex();
  const skin = (o, d) => { let s = 0; for (let i = 0; i < 28; i++) { const f = -field(L, o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s); s += max(f, .002) * .8; if (f < .003) break; } return s; }; // distance along a ray to the skin
  /** points on the skin round o in the plane of u and v, angles a0..a1 */
  const ring = (o, u, v, a0, a1, n, off = .012) => { const r = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), d = u.map((_, k) => u[k] * cos(a) + v[k] * sin(a)), s = skin(o, d) + off; r.push([o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s, d]); } return r; };
  const strap = (r, wd, wid, col, bone) => { G.on(bone).col(col); const f = (p, s, t) => new V3(p[0] + wd[0] * s * wid / 2 + p[3][0] * t, p[1] + wd[1] * s * wid / 2 + p[3][1] * t, p[2] + wd[2] * s * wid / 2 + p[3][2] * t); for (let i = 0; i < r.length - 1; i++) { const a = r[i], b = r[i + 1], C = new V3((a[0] + b[0]) / 2 - a[3][0] * .1, (a[1] + b[1]) / 2 - a[3][1] * .1, (a[2] + b[2]) / 2 - a[3][2] * .1); G.poly([f(a, -1, .012), f(a, 1, .012), f(b, 1, .012), f(b, -1, .012)], C); for (const s of [-1, 1]) G.poly([f(a, s, .012), f(b, s, .012), f(b, s, -.03), f(a, s, -.03)], C); } };
  for (const s of [1, -1]) { G.on(s > 0 ? HB.EL : HB.ER).loft([[s * .062, 2.47, .875], [s * .078, 2.57, .885], [s * .08, 2.68, .905]], [.042, .046, .008], c.body, { seg: 6 }); G.loft([[s * .064, 2.5, .905], [s * .08, 2.58, .922], [s * .081, 2.64, .918]], [.018, .022, .006], 0x2a2220, { seg: 4 }); }
  // mane: locks falling to both sides of the crest, forelock
  const cr = [[1.79, .0], [1.94, .2], [2.09, .37], [2.25, .52], [2.4, .65], [2.54, .8]], hw = [.13, .18, .17, .145, .12, .085].map(v => v * (heavy ? 1.14 : 1)), jag = Array.from({ length: 40 }, () => rng.range(0, 1)), J = (u, n) => { const a = u * n, i = floor(a), t = a - i; return lerp(jag[i % 40], jag[(i + 1) % 40], t * t * (3 - 2 * t)); }, crest = u => { const f = u * (cr.length - 1), a = min(cr.length - 2, floor(f)), t = f - a; return [lerp(cr[a][0], cr[a + 1][0], t) + (heavy ? .02 : 0), lerp(cr[a][1], cr[a + 1][1], t), lerp(hw[a], hw[a + 1], t)]; };
  for (const s of [1, -1]) for (const [u0, u1, bone] of [[0, .4, N1], [.4, 1, N2]]) G.on(bone).grid((a, b) => { const u = lerp(u0, u1, s > 0 ? a : 1 - a), [y, z, h] = crest(u), len = (s > 0 ? .4 : .3) * (.72 + .5 * J(u, 17)) * (1 - .35 * u), q = sin(b * PI / 2), str = (J(u + .3, 23) - .5) * .03; return [s * (q * (h + .03) + str * b), y + .055 - len * b * b - .02 * b, z - .015 + b * len * .32]; }, bone === N1 ? 14 : 20, 5, M, { k: (a, b) => { const u = lerp(u0, u1, s > 0 ? a : 1 - a); return (.72 + .75 * J(u + .1, 31)) * (1.1 - .3 * b); } });
  for (const s of [-1, 0, 1]) G.on(HD).loft([[s * .03, 2.54, .87], [s * .035, 2.5, .97], [s * .04, 2.36, 1.04]], [.035, .035, .008], shade(M, 1.1 + s * .12), { seg: 5 });
  for (let j = 0; j < 5; j++) { const s = (j - 2) / 2, k = [.85, 1.15, 1, 1.2, .9][j], x = s * .055, r = j === 2 ? 1.1 : .85, P = [[0, 1.67, -1.04], [x * .8, 1.62, -1.13], [x, 1.42, -1.18], [x * 1.25, 1.12, -1.2 + abs(s) * .02], [x * 1.1, .86, -1.17], [x * .7, .68 + abs(s) * .1, -1.14]], R = [.045, .055, .06, .066, .055, .012].map(v => v * r); G.on(HB.T1).loft(P.slice(0, 3), R.slice(0, 3), shade(M, k), { seg: 5 }); G.on(HB.T2).loft(P.slice(2, 4), R.slice(2, 4), shade(M, k), { seg: 5 }); G.on(HB.T3).loft(P.slice(3), R.slice(3), shade(M, k), { seg: 5 }); }
  // hooves, and the long hair round a draught horse's feet
  for (let leg = 0; leg < 4; leg++) { const s = leg & 1 ? -1 : 1, hind = leg > 1, x = s * (X + (hind ? .01 : 0)), z = hind ? -.86 : .4, lg = sqrt(q.leg), sock = c.socks >> leg & 1; G.on(HB.LEG + leg * 4 + 3); G.tube([x, .125, z - .01], [x, 0, z + .025], .085 * lg, .112 * lg, sock ? 0x5a5044 : HOOF, { seg: 9 });
    if (heavy) { const col = sock ? 0xaaa498 : c.dapple ? 0x8a8a88 : shade(c.legs, 1.5), seed = leg * 5; G.grid((u, v) => { const a = PI - u * TAU, back = .5 + .5 * cos(a - PI), w = sin(v * PI * .62), r = .072 + w * (.045 + .05 * back) - .012 * v, e = .06 - .035 * back + .035 * abs(sin(a * 4.5 + seed)); return [x + sin(a) * r, lerp(.4, e, v), z - .055 + v * .05 + cos(a) * r]; }, 18, 4, col, { k: (u, v) => .82 + .4 * fract(sin(u * 18 * 12.9 + leg) * 437.5) - .12 * v }); } }
  // harness: girth, pad, breeching, collar with hames, traces, rein rings, bridle with blinkers
  const LT = heavy ? 0x4a3527 : 0x242226, U = [0, 1, 0], R = [1, 0, 0], Z = [0, 0, 1];
  strap(ring([0, 1.4, 0], R, U, 0, TAU, 26), Z, .075, LT, CH); strap(ring([0, 1.4, 0], R, U, .35, PI - .35, 14, .03), Z, .2, heavy ? 0x5e4531 : 0x2f2c30, CH);
  strap(ring([0, 1.3, -.7], R, [0, 0, -1], .1, PI - .1, 14), U, .075, LT, PV); strap(ring([0, 1.35, -.72], R, U, .02, PI - .02, 14), Z, .055, LT, PV);
  { const y0 = 1.55, z0 = .5, a = .5, u = [0, cos(a), -sin(a)], f = [0, sin(a), cos(a)], r = ring([0, y0, z0], R, u, 0, TAU, 22, heavy ? .03 : .022).slice(0, -1), th = heavy ? .078 : .055, sh = (o, b) => r.map(p => [0, 1, 2].map(k => p[k] + p[3][k] * o + f[k] * b)); G.on(CH).loft(sh(0, 0), th, heavy ? 0x5a4130 : 0x26242a, { closed: true, seg: 7 }); G.loft(sh(-.03, -.055), th * .75, heavy ? 0x8a7350 : 0x35323a, { closed: true, seg: 5 });
    const rim = sh(.035, .05); for (const s of [1, -1]) { const h = rim.filter(p => p[0] * s >= -.01).sort((p, b) => p[1] - b[1]), top = h[h.length - 1]; h.push([s * .07, top[1] + (heavy ? .16 : .07), top[2] - .05]); G.loft(h, .024, heavy ? 0x8a6f45 : BRASS, { seg: 4 }); G.ball(.034, s * .07, top[1] + (heavy ? .18 : .08), top[2] - .05, BRASS, { ws: 6, hs: 4 }); G.tube([r[s > 0 ? 0 : 11][0] + s * .05, 1.42, .52], [s * (.345 * w + .03), 1.2, -1.2], .02, .02, LT, { seg: 4 }); } }
  for (const s of [1, -1]) { const t = skin([0, 1.4, 0], [s * .28, .96, 0]); G.on(CH).ball(.035, s * .28 * t, 1.4 + .96 * t + .05, 0, BRASS, { ws: 6, hs: 4 }); }
  for (const [y, z] of [[1.98, 1.06], [2.33, .93]]) strap(ring([0, y, z], R, [0, .33, .944], 0, TAU, 14, .006), [0, -.944, .33], .045, LT, HD);
  for (const s of [1, -1]) { const x = .115 * q.hd; G.on(HD).tube([s * x * .95, 2.3, .93], [s * x * .78, 1.98, 1.05], .018, .018, LT, { seg: 4 }); G.ext('x', [[-.075, -.06], [-.06, .07], [.07, .06], [.085, -.05]], .02, s * (x + .04), 2.28, 1.0, heavy ? 0x3a2a20 : BLACK, { r: [.3, s * .28, 0] }); G.ball(.026, s * .088 * q.hd, 1.955, 1.075, BRASS, { ws: 6, hs: 4 }); }
  for (let i = 0; i < 4; i++) G.on(HB.R + i).bx(.024, 1, .024, 0, -.5, 0, heavy ? 0x4a3a2c : 0x2a2628, { b: 0 }); // reins: unit bars along -y, stretched between their ends every frame
}

const _h0 = new V3(), _h1 = new V3();
/** limb segment in the plane x = const: rest a0 -> b0 becomes a -> b; k = sideways shear (body sway over planted feet) */
function segM(M, k, ay0, az0, by0, bz0, ay, az, by, bz) {
  const l0 = hypot(by0 - ay0, bz0 - az0), l = hypot(by - ay, bz - az), th = atan2(bz - az, by - ay) - atan2(bz0 - az0, by0 - ay0), c = cos(th), s = sin(th), q = l / l0 - 1, u = (by0 - ay0) / l0, w = (bz0 - az0) / l0, a = 1 + q * u * u, b = q * u * w, d = 1 + q * w * w;
  const yy = c * a - s * b, yz = c * b - s * d, zy = s * a + c * b, zz = s * b + c * d, ty = ay - yy * ay0 - yz * az0, tz = az - zy * ay0 - zz * az0; M.set(1, k * yy, k * yz, k * ty, 0, yy, yz, ty, 0, zy, zz, tz, 0, 0, 0, 1);
}
const _ik = [0, 0];
/** middle joint of a two-bone limb a -> b, on the forward (+z) side */
function mid(ay, az, by, bz, l1, l2) { let dy = by - ay, dz = bz - az, d = hypot(dy, dz) || 1e-4; dy /= d; dz /= d; const m = l1 + l2; if (d > m * .999) { _ik[0] = ay + dy * d * l1 / m; _ik[1] = az + dz * d * l1 / m; return; } const a = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1), h = sqrt(max(0, l1 * l1 - a * a)); _ik[0] = ay + dy * a + dz * h; _ik[1] = az + dz * a - dy * h; }
const LEN = (a, b) => hypot(a[0] - b[0], a[1] - b[1]);
const F1 = LEN(JF.E, JF.K), F2 = LEN(JF.K, JF.F), HA = [JH.S[0] - JH.H[0] + JH.F[0] - JH.K[0], JH.S[1] - JH.H[1] + JH.F[1] - JH.K[1]], H1 = hypot(...HA), H2 = LEN(JH.S, JH.K), HTH = [JH.S[0] - JH.H[0], JH.S[1] - JH.H[1]], HGA = [JH.K[0] - JH.S[0], JH.K[1] - JH.S[1]];
const HOME = [.42, .42, -.76, -.76], OFFW = [.25, .75, 0, .5], OFFT = [.5, 0, 0, .5]; // phase of each leg in walk and trot (front left, front right, hind left, hind right)

export class Horse {
  constructor(scene, mat, hull, geo) {
    const s = makeSkinned(geo, mat, HB.N, 2.2, 1.35, 0); this.mesh = s.m; this.B = s.B; this.hull = new THREE.SkinnedMesh(geo, hull); this.hull.bindMode = 'detached'; this.hull.bind(s.sk, new M4()); this.hull.boundingSphere = s.m.boundingSphere; this.mesh.add(this.hull); scene.add(this.mesh);
    this.feet = [0, 1, 2, 3].map(() => ({ W: 0, y: 0, on: true, u: 0, u0: 0, W0: 0, W1: 0, mode: 0, heel: 0, fold: 0, lift: 0, k: 0, h0: 0 })); this.hands = [new V3(), new V3()]; this.reset(0, 1);
  }
  geometry(g, hx) { this.mesh.geometry = this.hull.geometry = g; this.hx = hx; }
  reset(dist, seed) { this.dist = dist; this.seed = seed % 97 + 1; this.ph = fract(seed * .618); this.acc = 0; this.v = 0; this.up = 0; this.tr = 0; this.st = 0; this.next = 1 + seed % 3; this.brk = 0; this.idle = 1; for (let i = 0; i < 4; i++) { const f = this.feet[i]; f.W = dist + HOME[i]; f.y = 0; f.on = true; f.mode = 0; f.heel = f.fold = 0; } }
  /** feet live in distance space: a planted toe never moves over the ground */
  step(dt, dist, v) {
    let dd = dist - this.dist; if (dd < -.01 || dd > 2) { this.reset(dist, this.seed); dd = 0; } this.dist = dist; const sp = max(v, dt > 0 ? dd / dt : 0), tr = this.tr = smooth(1.9, 2.9, sp), stride = this.stride = 1.25 + .28 * sp, duty = lerp(.64, .46, tr), half = duty * stride / 2, slow = sp < .3; this.ph = fract(this.ph + dd / stride); this.next -= dt;
    let air = 0; for (const f of this.feet) if (!f.on) air++;
    for (let i = 0; i < 4; i++) {
      const f = this.feet[i], home = HOME[i], hind = i > 1, p = fract(this.ph + lerp(OFFW[i], OFFT[i], tr)), u = (p - duty) / (1 - duty);
      if (f.on) {
        const z = f.W - dist; f.heel = slow ? damp(f.heel, 0, 8, dt) : smooth(home - half * .35, home - half * 1.05, z) * .75; f.fold = 0;
        if (!slow && u >= 0 && u < .6) { f.on = false; f.mode = 0; f.u0 = u; f.W0 = z; } else if (!slow && z < home - half - .16) { f.on = false; f.mode = 1; f.u = 0; f.W0 = z; f.W1 = home + half * .6; }
        else if (slow && this.next < 0 && air < 1 && abs(z - home) > .1) { f.on = false; f.mode = 2; f.u = 0; f.W0 = z; f.W1 = home; air++; this.next = .12; } else if (slow && this.next < -2.5 - this.seed % 5 && air < 1 && !hind && fract(this.seed * .37 + this.st) > .5 === !!i) { f.on = false; f.mode = 2; f.u = 0; f.W0 = z; f.W1 = z; air++; this.next = .3; this.st += .387; } // stamp
        if (!f.on) f.h0 = f.heel; continue;
      }
      let k; if (f.mode === 0) { if (slow) { f.mode = 2; f.u = f.k; f.W1 = min(home + half, home + .2); } else if (u < 0) { f.W = dist + home + half - p * stride; f.on = true; f.y = f.k = f.heel = f.fold = 0; continue; } else { k = f.k = clamp((u - f.u0) / (1 - f.u0), 0, 1); f.W1 = home + half; } }
      if (f.mode > 0) { f.u += f.mode === 1 ? dd / (.36 * stride) + dt * .6 : dt / .34; k = f.k = min(1, f.u); }
      const e = lerp(k, k * k * (3 - 2 * k), .7), s = sin(PI * min(1, k * 1.06)); f.W = dist + lerp(f.W0, f.W1, e); f.lift = f.mode === 2 ? (hind ? .08 : .13) : lerp(hind ? .1 : .15, hind ? .2 : .3, tr); f.y = max(0, s) * f.lift; f.fold = max(0, sin(PI * k ** .75)) * (hind ? .75 : 1.15) * min(1, f.lift / .2); f.heel = (f.h0 || 0) * max(0, 1 - k * 4);
      if (k >= 1) { f.W = dist + f.W1; f.on = true; f.y = f.mode = f.k = f.fold = 0; }
    }
  }
  /** opts: brake 0-1, start 0-1 (pulling away), doze */
  pose(dt, t, dist, v, brake) {
    this.step(dt, dist, v); const B = this.B, F = this.feet, s = this.seed, tr = this.tr; if (dt > 0) this.acc = damp(this.acc, clamp((v - this.v) / dt, -7, 3), 7, dt); this.v = v; this.idle = damp(this.idle, v < .15 ? 1 : 0, 3, dt); this.brk = damp(this.brk, max(brake, clamp(-this.acc / 5, 0, 1)), 9, dt);
    const idle = this.idle, brk = this.brk, go = 1 - idle, pull = clamp(this.acc / 2, 0, 1), P2 = this.ph * TAU * 2, wk = go * (1 - tr), sx = go * .03 * sin(this.ph * TAU + 2.4) * (1 - tr * .4) + idle * .045 * noise(t * .22, s);
    const toss = idle * max(0, sin(t * .31 + s) - .93) * 14, tb = sin(t * 9), rest = idle * smooth(.2, .6, sin(t * .19 + s * 2.3)), legR = sin(t * .19 / 2 + s * 1.15) > 0 ? 2 : 3; // toss the head; rest a hind foot on its toe
    const by = -.015 + go * tr * .035 * cos(P2 + 2.6) + wk * .012 * cos(P2) - brk * .035 - pull * .02 + idle * .006 * sin(t * 1.5 + s), pitch = -brk * .06 + pull * .035 + go * .012 * sin(P2 + 1);
    piv(B[HB.CH], null, PIV.body, pitch, 0, sx * -.3, sx, by); piv(B[HB.PV], B[HB.CH], PIV.pel, -brk * .13 + go * .03 * sin(P2 + .6), 0, go * .035 * sin(this.ph * TAU) + rest * (legR === 2 ? -.06 : .06), 0, -rest * .02);
    const nod = wk * .07 * sin(P2 + .5) + go * tr * .025 * sin(P2 + 1.4), look = idle * .22 * noise(t * .27, s * 3) + go * .04 * noise(t * .5, s), low = idle * .16 * (1 + .8 * noise(t * .13, s * 5));
    piv(B[HB.N1], B[HB.CH], PIV.n1, nod * .8 + low * .7 - brk * .26 - toss * .22 + pull * .1, look * .4); piv(B[HB.N2], B[HB.N1], PIV.n2, nod * .5 + low * .3 - brk * .12 - toss * .15 * tb, look * .5); piv(B[HB.HD], B[HB.N2], PIV.hd, -nod * .7 - low * .5 + brk * .2 + toss * .3 * tb - go * .05 + .03 * noise(t * 1.3, s), look * .5, toss * .1 * sin(t * 13));
    const fl = max(0, sin(t * .9 + s * 4) - .8) * 5 * sin(t * 24), fr = max(0, sin(t * .7 + s * 6) - .8) * 5 * sin(t * 22), ear = brk * -.55 + noise(t * .4, s * 7) * .2; piv(B[HB.EL], B[HB.HD], PIV.earL, ear + fl * .3, fl * .4, -.06); piv(B[HB.ER], B[HB.HD], PIV.earR, ear + fr * .3, fr * .4, .06);
    const sw = idle * .32 * sin(t * 2.1 + s) * max(0, noise(t * .3, s * 2) + .45) + go * .1 * sin(this.ph * TAU + 1), tl = go * (.08 + .14 * tr) + brk * .1; piv(B[HB.T1], B[HB.PV], PIV.t1, tl, 0, sw * .7); piv(B[HB.T2], B[HB.T1], PIV.t2, -tl * .2 + go * .05 * sin(P2), 0, sw * .8 - go * .05 * sin(this.ph * TAU)); piv(B[HB.T3], B[HB.T2], PIV.t3, -tl * .3 + go * .08 * sin(P2 - 1), 0, sw * .9 - go * .08 * sin(this.ph * TAU - .6));
    const k = sx / 1.65; for (let i = 0; i < 4; i++) {
      const f = F[i], hind = i > 1, J = hind ? JH : JF, L = HB.LEG + i * 4, r = i === legR ? rest : 0, tz = f.W - dist, ty = f.y, th = f.heel + f.fold + r * .55, fy0 = J.F[0] - J.T[0], fz0 = J.F[1] - J.T[1], c = cos(th), n = sin(th), fy = ty + fy0 * c - fz0 * n, fz = tz + fy0 * n + fz0 * c;
      if (!hind) { _v.set(0, JF.S[0], JF.S[1]).applyMatrix4(B[HB.CH]); const Sy = _v.y, Sz = _v.z, a = clamp((tz - .42) * -.42 - ty * .5, -.34, .3), ey0 = JF.E[0] - JF.S[0], ez0 = JF.E[1] - JF.S[1], ey = Sy + ey0 * cos(a) - ez0 * sin(a), ez = Sz + ey0 * sin(a) + ez0 * cos(a); mid(ey, ez, fy, fz, F1, F2); const ky = _ik[0], kz = _ik[1];
        segM(B[L], k, ...JF.S, ...JF.E, Sy, Sz, ey, ez); segM(B[L + 1], k, ...JF.E, ...JF.K, ey, ez, ky, kz); segM(B[L + 2], k, ...JF.K, ...JF.F, ky, kz, fy, fz); segM(B[L + 3], k, ...JF.F, ...JF.T, fy, fz, ty, tz); this.reach = max(this.reach || 0, hypot(fy - ey, fz - ez) / (F1 + F2)); }
      else { _v.set(0, JH.H[0], JH.H[1]).applyMatrix4(B[HB.PV]); const Hy = _v.y, Hz = _v.z; mid(Hy, Hz, fy, fz, H1, H2); const jy = _ik[0], jz = _ik[1], g = atan2(jz - Hz, jy - Hy) - atan2(HA[1], HA[0]), q = hypot(jy - Hy, jz - Hz) / H1, sy = Hy + q * (HTH[0] * cos(g) - HTH[1] * sin(g)), sz = Hz + q * (HTH[0] * sin(g) + HTH[1] * cos(g)), hy = sy + (fy - jy), hz = sz + (fz - jz);
        segM(B[L], k, ...JH.H, ...JH.S, Hy, Hz, sy, sz); segM(B[L + 1], k, ...JH.S, ...JH.K, sy, sz, hy, hz); segM(B[L + 2], k, ...JH.K, ...JH.F, hy, hz, fy, fz); segM(B[L + 3], k, ...JH.F, ...JH.T, fy, fz, ty, tz); this.reachH = max(this.reachH || 0, hypot(fy - Hy, fz - Hz) / (H1 + H2)); }
    }
    for (let i = 0; i < 2; i++) { const q = i ? -1 : 1; _h0.set(q * .1, 1.95, 1.06).applyMatrix4(B[HB.HD]); _h1.set(q * .3, 1.83, .0).applyMatrix4(B[HB.CH]); bar(B[HB.R + i], _h0, _h1); bar(B[HB.R + 2 + i], _h1, this.hands[i]); }
  }
  /** the nostrils in horse coordinates */
  muzzle(out) { return out.set(0, 1.86, 1.36).applyMatrix4(this.B[HB.HD]); }
}
/** matrix of a unit bar (along -y from the origin) that reaches from a to b */
function bar(M, a, b) { _v.subVectors(a, b); const l = _v.length() || 1; _v.divideScalar(l); _w.set(_v.z, 0, -_v.x).normalize(); const x = _w.x, z = _w.z, cx = _v.y * z, cy = _v.z * x - _v.x * z, cz = -_v.y * x; M.set(x, _v.x * l, -cx, a.x, 0, _v.y * l, -cy, a.y, z, _v.z * l, -cz, a.z, 0, 0, 0, 1); }
