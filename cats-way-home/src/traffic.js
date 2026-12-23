// Horse-drawn traffic of 1890s New York: horses, hansoms, broughams, carts, wagons, drays, horsecars, and the dray that blocks an exit.
// A vehicle (body, wheels, driver, lanterns, lit windows) is ONE rigidly skinned mesh; a horse with its harness and reins is one smoothly skinned mesh plus outline.
// Everything is authored in REST coordinates (origin on the road, front +z, left +x); a bone matrix moves its part from there, so bones need no inverses.
import { THREE, patchMaterial, RNG, clamp, lerp, damp, smooth, TAU, VEHICLES } from './shared.js';

const PI = Math.PI, { sin, cos, abs, max, min, sqrt, floor, exp, atan2, hypot } = Math;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
const fract = x => x - floor(x), noise = (t, s) => (sin(t + s) + sin(t * 2.17 + s * 1.7) * .6 + sin(t * .53 + s * 2.9) * .8) / 2.4;

// ============================================================ geometry
const BLACK = 0x1b1c1f, IRON = 0x34383c, STEEL = 0x7e8082, BRASS = 0x9c8048, WOOD = 0x6d553e, WOOD2 = 0x7f6850, OAK = 0x7a5b3c, HOOF = 0x2c2824, SKIN = 0xa9826a, ROPE = 0x8a7a5c, CANVAS = 0x8d877a, STRAW = 0x9a8452;
const FLAME = [3, 1.75, .62], PANE = [1.35, .7, .25], DIM = [.62, .33, .13]; // emissive colours at lamp.level 1
const MAT = { paint: 1, wood: 2, cloth: 3 };
const _c = new THREE.Color(), _m = new M4(), _nm = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new Q4(), _p = new V3(), _one = new V3(1, 1, 1), _a = new V3(), _b = new V3(), _n = new V3(), _up = new V3(0, 1, 0), _x = new V3(1, 0, 0);
class Build {
  constructor() { this.P = []; this.N = []; this.C = []; this.G = []; this.I = []; this.b = 0; }
  on(b) { this.b = b; return this; }
  mat(x, y, z, r) { _q.identity(); if (r) _q.setFromEuler(_e.set(r[0], r[1] || 0, r[2] || 0, 'YXZ')); return _m.compose(_p.set(x, y, z), _q, _one); }
  /** o.g = emissive colour, o.ch = its channel (0 lantern, 1 window), o.m = surface: paint, wood, cloth */
  col(hex, o = {}) { _c.set(hex); this.r = _c.r; this.g = _c.g; this.bl = _c.b; this.gl = o.g || null; this.ch = o.ch || 0; this.mt = MAT[o.m] || 0; return this; }
  vert(v, n, k = 1) { const G = this.gl; this.P.push(v.x, v.y, v.z); this.N.push(n.x, n.y, n.z); k *= n.y > .7 ? 1.12 : n.y < -.5 ? .7 : 1; this.C.push(this.r * k, this.g * k, this.bl * k); if (G) this.G.push(G[0], G[1], G[2], this.ch); else this.G.push(0, 0, 0, this.mt); this.I.push(this.b); }
  /** flat convex polygon facing away from c */
  poly(vs, c, k = 1) {
    _a.subVectors(vs[1], vs[0]); _b.subVectors(vs[2], vs[0]); _n.crossVectors(_a, _b).normalize(); let mx = 0, my = 0, mz = 0; for (const v of vs) { mx += v.x; my += v.y; mz += v.z; } const l = vs.length, flip = (mx / l - c.x) * _n.x + (my / l - c.y) * _n.y + (mz / l - c.z) * _n.z < 0; if (flip) _n.negate();
    for (let i = 1; i < l - 1; i++) { this.vert(vs[0], _n, k); this.vert(vs[flip ? i + 1 : i], _n, k); this.vert(vs[flip ? i : i + 1], _n, k); }
  }
  /** box with worn, lighter bevels. o: b bevel, tx tz = scale of the top, sz = shift of the top, r rotation, e brightness of the edges */
  bx(w, h, d, x, y, z, col, o = {}) {
    const m = this.mat(x, y, z, o.r), S = [w / 2, h / 2, d / 2], b = min(o.b ?? .025, S[0] * .5, S[1] * .5, S[2] * .5), V = [], ed = o.g ? 1 : o.e ?? 1.4; this.col(col, o);
    for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], q = []; for (let a = 0; a < 3; a++) { const f = [0, 1, 2].map(i => i === a ? s[i] : s[i] * (1 - b / S[i])), k = (f[1] + 1) / 2; q.push(new V3(f[0] * S[0] * lerp(1, o.tx ?? 1, k), f[1] * S[1], f[2] * S[2] * lerp(1, o.tz ?? 1, k) + (o.sz || 0) * k).applyMatrix4(m)); } V.push(q); }
    const C = new V3(0, 0, (o.sz || 0) / 2).applyMatrix4(m), bit = [1, 2, 4];
    for (let a = 0; a < 3; a++) { const u = bit[(a + 1) % 3], v = bit[(a + 2) % 3], A = bit[a], a1 = (a + 1) % 3; for (const s of [0, A]) this.poly([V[s][a], V[s | u][a], V[s | u | v][a], V[s | v][a]], C); if (b > .004) for (const i of [0, A]) for (const j of [0, u]) this.poly([V[i | j][a], V[i | j | v][a], V[i | j | v][a1], V[i | j][a1]], C, ed); }
    if (b > .004) for (let c = 0; c < 8; c++) this.poly(V[c], C, ed); return this;
  }
  /** round bar or cone from a to b, closed ends */
  tube(a, b, r0, r1, col, o = {}) {
    const A = new V3(...a), D = new V3(...b).sub(A), l = D.length(), n = o.seg || 6, R0 = [], R1 = [], N = []; D.multiplyScalar(1 / l); const Q = new Q4().setFromUnitVectors(_up, D), sl = (r0 - r1) / l;
    for (let i = 0; i <= n; i++) { const t = (i + .5) / n * TAU, c = cos(t), s = sin(t); R0.push(new V3(c * r0, 0, s * r0).applyQuaternion(Q).add(A)); R1.push(new V3(c * r1, l, s * r1).applyQuaternion(Q).add(A)); N.push(new V3(c, sl, s).normalize().applyQuaternion(Q)); }
    this.col(col, o); for (let i = 0; i < n; i++) { const j = i + 1; this.vert(R0[i], N[i]); this.vert(R1[i], N[i]); this.vert(R1[j], N[j]); this.vert(R0[i], N[i]); this.vert(R1[j], N[j]); this.vert(R0[j], N[j]); }
    const E = A.clone().addScaledVector(D, l), dn = D.clone().negate(); if (o.cap != null) this.col(o.cap, o); for (let i = 0; i < n; i++) { if (r0 > .012) { this.vert(A, dn); this.vert(R0[i], dn); this.vert(R0[i + 1], dn); } if (r1 > .012) { this.vert(E, D); this.vert(R1[i + 1], D); this.vert(R1[i], D); } } return this;
  }
  cy(ax, r, len, x, y, z, col, o = {}) { const h = len / 2, i = ax === 'x' ? 0 : ax === 'y' ? 1 : 2, a = [x, y, z], b = [x, y, z]; a[i] -= h; b[i] += h; return this.tube(a, b, r, o.r1 ?? r, col, o); }
  /** extruded convex outline. ax 'x': points (z,y), 'z': points (x,y), 'y': points (x,z); th = thickness; o.in: size of the two faces (bevelled rim) */
  ext(ax, pts, th, x, y, z, col, o = {}) {
    const m = this.mat(x, y, z, o.r).clone(), f = (p, t) => (ax === 'x' ? new V3(t, p[1], p[0]) : ax === 'y' ? new V3(p[0], t, p[1]) : new V3(p[0], p[1], t)).applyMatrix4(m), k = o.in ?? 1, b = o.b ?? .05, cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length, C = f([cx, cy], 0), q = pts.map(p => [lerp(cx, p[0], k), lerp(cy, p[1], k)]);
    const T = q.map(p => f(p, th / 2)), U = q.map(p => f(p, -th / 2)), T1 = pts.map(p => f(p, th / 2 - (k < 1 ? b : 0))), U1 = pts.map(p => f(p, -th / 2 + (k < 1 ? b : 0))); this.col(col, o); this.poly(T, C); this.poly(U, C); if (o.c2 != null) this.col(o.c2, o);
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; if (k < 1) { this.poly([T[i], T[j], T1[j], T1[i]], C, 1.35); this.poly([U[i], U[j], U1[j], U1[i]], C, 1.35); } this.poly([T1[i], T1[j], U1[j], U1[i]], C); } return this;
  }
  /** smooth sweep through points with a radius each. o.sq = stretch across, o.seg, o.closed */
  loft(pts, rad, col, o = {}) {
    const n = pts.length, s = o.seg || 6, P = pts.map(p => new V3(...p)), R = [], N = [], T = new V3(), U = new V3(), Q = new V3(), sx = o.sq || 1; this.col(col, o);
    for (let i = 0; i < n; i++) { T.subVectors(P[o.closed ? (i + 1) % n : min(n - 1, i + 1)], P[o.closed ? (i + n - 1) % n : max(0, i - 1)]).normalize(); U.crossVectors(T, abs(T.x) > .9 ? _up : _x).normalize(); Q.crossVectors(U, T).normalize(); const r = Array.isArray(rad) ? rad[i] : rad, a = [], b = []; for (let j = 0; j <= s; j++) { const t = j / s * TAU; a.push(new V3().addScaledVector(U, cos(t) * r).addScaledVector(Q, sin(t) * sx * r).add(P[i])); b.push(new V3().addScaledVector(U, cos(t)).addScaledVector(Q, sin(t) / sx).normalize()); } R.push(a); N.push(b); }
    for (let i = 0; i < (o.closed ? n : n - 1); i++) { const k = (i + 1) % n; for (let j = 0; j < s; j++) { this.vert(R[i][j], N[i][j]); this.vert(R[k][j + 1], N[k][j + 1]); this.vert(R[i][j + 1], N[i][j + 1]); this.vert(R[i][j], N[i][j]); this.vert(R[k][j], N[k][j]); this.vert(R[k][j + 1], N[k][j + 1]); } }
    if (!o.closed) for (const [i, d] of [[0, -1], [n - 1, 1]]) { T.subVectors(P[min(n - 1, i + 1)], P[max(0, i - 1)]).normalize().multiplyScalar(d); for (let j = 0; j < s; j++) { this.vert(P[i], T); this.vert(R[i][d > 0 ? j + 1 : j], T); this.vert(R[i][d > 0 ? j : j + 1], T); } } return this;
  }
  /** smooth surface f(u,v) -> [x,y,z]; u x v must point outward */
  grid(f, nu, nv, col, o = {}) {
    const p = [], n = [], e = 1e-3, V = a => new V3(...a), D = (u, v) => { const a = V(f(min(1, u + e), v)).sub(V(f(max(0, u - e), v))), b = V(f(u, min(1, v + e))).sub(V(f(u, max(0, v - e)))); return a.cross(b).normalize(); }; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { p.push(V(f(i / nu, j / nv))); n.push(D(i / nu, j / nv)); }
    this.col(col, o); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; for (const q of [a, b, b + 1, a, b + 1, a + 1]) this.vert(p[q], n[q], o.k ? o.k(i / nu, j / nv) : 1); } return this;
  }
  geo(g, x, y, z, col, o = {}) { const m = this.mat(x, y, z, o.r).clone(); if (o.s) m.scale(_a.set(...o.s)); g = g.index ? g.toNonIndexed() : g; _nm.getNormalMatrix(m); const P = g.attributes.position, N = g.attributes.normal, v = new V3(), n = new V3(); this.col(col, o); for (let i = 0; i < P.count; i++) this.vert(v.fromBufferAttribute(P, i).applyMatrix4(m), n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize()); return this; }
  ball(r, x, y, z, col, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.ws || 8, o.hs || 6, 0, TAU, 0, o.half ? PI / 2 : PI), x, y, z, col, o); }
  /** text of little squares on a wall; dir = outward normal '+x' '-x' '+z', plane = position of the wall, (y, along) = middle */
  text(str, dir, plane, y, along, px, col, o = {}) {
    const n = str.length, w = (n * 6 - 1) * px, N = dir === '+x' ? new V3(1, 0, 0) : dir === '-x' ? new V3(-1, 0, 0) : new V3(0, 0, 1), f = (u, v) => dir === '+x' ? new V3(plane, v, along - u) : dir === '-x' ? new V3(plane, v, along + u) : new V3(along + u, v, plane); this.col(col, o);
    for (let i = 0; i < n; i++) { const g = FONT[str[i]]; if (!g) continue; for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] >> (4 - c) & 1) { let e = c; while (e < 4 && g[r] >> (3 - e) & 1) e++; const u0 = (i * 6 + c) * px - w / 2, u1 = (i * 6 + e + 1) * px - w / 2, v1 = y + (3.5 - r) * px, v0 = v1 - px, A = f(u0, v0), B = f(u1, v0), C = f(u1, v1), D = f(u0, v1); for (const q of [A, B, C, A, C, D]) this.vert(q, N); c = e; } } return this;
  }
  build() {
    const g = new THREE.BufferGeometry(), n = this.I.length, F = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aGlow', this.G, 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.I[i]; sw[i * 4] = 255; } g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); return g;
  }
}
const FONT = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], Y: [17, 17, 10, 4, 4, 4, 4], '&': [12, 18, 20, 8, 21, 18, 13] };

// ============================================================ the horse: a distance field of muscles, meshed once (surface nets), smoothly skinned by nearness
const HB = { CH: 0, PV: 1, N1: 2, N2: 3, HD: 4, EL: 5, ER: 6, T1: 7, T2: 8, T3: 9, LEG: 10, R: 26, N: 30 }; // LEG + 4 * leg + segment; legs: front left, front right, hind left, hind right. R = reins: front part left, right, back part left, right
// joints [y, z] at rest. front: shoulder pivot, elbow, knee, fetlock, toe. hind: hip, stifle, hock, fetlock, toe
const JF = { S: [1.72, .24], E: [1.14, .3], K: [.645, .355], F: [.25, .335], T: [0, .48] }, JH = { H: [1.52, -.7], S: [1.14, -.5], K: [.74, -.99], F: [.27, -.93], T: [0, -.78] };
const NOSE = 1.23, PIV = { body: [0, 1.4, -.05], pel: [0, 1.6, -.3], n1: [0, 1.52, .3], n2: [0, 1.92, .6], hd: [0, 2.4, .86], earL: [.07, 2.5, .87], earR: [-.07, 2.5, .87], t1: [0, 1.67, -1.06], t2: [0, 1.42, -1.18], t3: [0, 1.12, -1.2] };
const BREED = { light: { g: 1, bx: 1, leg: 1, nk: 1, hd: 1, hx: .18 }, heavy: { g: 1.06, bx: 1.2, leg: 1.3, nk: 1.16, hd: 1.1, hx: .215 } };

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
function makeHorses() {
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
      const A = (k, a, s, nr) => g.setAttribute(k, new THREE.BufferAttribute(a, s, nr)), O = new Float32Array(t); O.fill(.022, 0, n); A('aOut', O, 1); A('position', P, 3); A('normal', N, 3); A('color', C, 3); A('skinIndex', SI, 4); A('skinWeight', SW, 4, true); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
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

// ============================================================ materials
/** lantern spill, wear, dirt and glow for vehicles; `clip` = where the street ends for the dray that drives off (dithered away). One program per class. */
const CLIP_V = '#include <common>\nvarying vec3 vCw;', CLIP_P = '#include <project_vertex>\nvCw = (modelMatrix*vec4(transformed,1.)).xyz;';
const CLIP_F = `#include <clipping_planes_fragment>
  { float c = dot(vCw.xz,uClip.xy)-uClip.z; if (c > -1.4 && c+1.4 > 1.4*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))) discard; }`;
const NOWHERE = { value: new V3(0, 0, 1e6) }, RIM = { color: 0x9ab4e8, strength: .42, power: 2.6 };
function finish(mat, key, clip, more) {
  const base = mat.onBeforeCompile, k0 = mat.customProgramCacheKey; mat.onBeforeCompile = sh => { base(sh); sh.uniforms.uClip = clip; sh.vertexShader = sh.vertexShader.replace('#include <common>', CLIP_V).replace('#include <project_vertex>', CLIP_P); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw; uniform vec3 uClip;').replace('#include <clipping_planes_fragment>', CLIP_F); more?.(sh); };
  mat.customProgramCacheKey = () => k0() + key; return mat;
}
const horseMat = clip => finish(patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 }), { rim: RIM, cutaway: .95 }), 'horse', clip);
function hullMat(clip) { const m = finish(patchMaterial(new THREE.MeshBasicMaterial({ color: 0x040507 }), { cutaway: .95 }), 'horsehull', clip, sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal*aOut;').replace('#include <common>', '#include <common>\nattribute float aOut;'); }); m.side = THREE.BackSide; return m; }
function vehicleMat(u) {
  return finish(patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05 }), { rim: { ...RIM, strength: .3 }, cutaway: .95 }), 'vehicle', u.clip, sh => {
    sh.uniforms.uGl = u.glow; sh.uniforms.uLan = u.lan; sh.uniforms.uDirt = u.dirt;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlow; varying vec4 vGl; varying vec3 vBp, vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = aGlow; vBp = position; vBn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vGl; varying vec3 vBp, vBn; uniform vec2 uGl; uniform vec4 uLan; uniform float uDirt;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { bool glows = vGl.r > 0.; float mt = glows ? 0. : vGl.a, a = n3(vBp*5.), b = n3(vBp*19.+4.7);
        if (mt > .5 && mt < 1.5) { diffuseColor.rgb *= .8+.25*a+.12*b; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.45+vec3(.05,.04,.03), uDirt*smoothstep(.6,.8,a*.55+b*.45)); }
        else if (mt > 1.5 && mt < 2.5) diffuseColor.rgb *= .62+.35*n3(vBp*vec3(17.,17.,1.3))+.35*a;
        else if (mt > 2.5 && mt < 3.5) diffuseColor.rgb *= .78+.3*a+.14*b;
        if (!glows) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12,.105,.09), (.2+.5*uDirt)*(mt > 3.5 ? .5*b : smoothstep(1.15,.1,vBp.y+b*.35))); }`)
      .replace('#include <opaque_fragment>', `{ float g = vGl.a < .5 ? uGl.x : uGl.y; if (vGl.r > 0.) outgoingLight = vGl.rgb*g;
        vec3 d = vec3(uLan.x*sign(vBp.x), uLan.yz)-vBp; if (uLan.w < 0.) d.z = 0.; float q = dot(d,d); outgoingLight += diffuseColor.rgb*vec3(1.,.55,.2)*uGl.x*abs(uLan.w)*max(0.,.3+.7*dot(normalize(vBn),d/sqrt(q+.001)))/(1.+9.*q); }
        #include <opaque_fragment>`);
  });
}

// ============================================================ vehicles: bones, parts
const VB = { CHAS: 0, BODY: 1, WF: 2, WR: 3, DT: 4, DH: 5, AL: 6, AR: 7, LAN: 8, N: 9 };
const hexk = (h, k) => new THREE.Color(h).multiplyScalar(k).getHex(), WHEEL = { m: 'wheel' };
MAT.wheel = 4;

function wheel(G, M, bone, x, z, r, o = {}) {
  const n = o.n || 12, w = o.w || .085, col = o.col, th = o.th || .075, seg = n * 2, s = Math.sign(x) || 1, V = (rr, a, xx) => new V3(xx, r + sin(a) * rr, z + cos(a) * rr); G.on(bone);
  for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, m = (a + b) / 2, C = V(r - th / 2, m, x), x0 = x - w / 2, x1 = x + w / 2, r1 = r - .022, r2 = r - th; G.col(STEEL, WHEEL); G.poly([V(r, a, x0), V(r, b, x0), V(r, b, x1), V(r, a, x1)], C); G.col(IRON, WHEEL); for (const q of [x0, x1]) G.poly([V(r, a, q), V(r, b, q), V(r1, b, q), V(r1, a, q)], C, 1.5); G.col(col, WHEEL); for (const q of [x0, x1]) G.poly([V(r1, a, q), V(r1, b, q), V(r2, b, q), V(r2, a, q)], C, i % 4 ? 1.15 : 1); G.poly([V(r2, a, x0), V(r2, b, x0), V(r2, b, x1), V(r2, a, x1)], C, .8); }
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU; G.tube([x + s * .02, r + sin(a) * .06, z + cos(a) * .06], [x, r + sin(a) * (r - th * .8), z + cos(a) * (r - th * .8)], o.sp || .026, (o.sp || .026) * .8, i % 2 ? col : hexk(col, 1.25), { seg: 4, m: 'wheel' }); }
  G.cy('x', o.hub || .1, w + .06, x, r, z, hexk(col, .8), { seg: 10, m: 'wheel' }); G.cy('x', .05, w + .1, x, r, z, BRASS, { seg: 8, m: 'wheel' });
  M.w[bone] = [r, z];
}
const wheels = (G, M, bone, x, z, r, o) => { wheel(G, M, bone, x, z, r, o); wheel(G, M, bone, -x, z, r, o); G.on(VB.CHAS).cy('x', .035, x * 2 - .1, 0, r, z, IRON); };
const spring = (G, x, y, z, l, h = .09) => { for (const s of [1, -1]) G.loft([[x, y, z - l], [x, y + s * h, z - l * .45], [x, y + s * h * 1.15, z], [x, y + s * h, z + l * .45], [x, y, z + l]], .024, IRON, { seg: 4 }); };

function lantern(G, x, y, z, k = 1, col = BRASS) {
  const a = .15 * k, h = .19 * k; G.bx(a + .03, .035, a + .03, x, y - h / 2, z, col, { b: .008 }); G.bx(a - .02, h, a - .02, x, y, z, 0xffffff, { g: FLAME, b: .02 }); for (const i of [-1, 1]) for (const j of [-1, 1]) G.bx(.02, h, .02, x + i * a / 2, y, z + j * a / 2, col, { b: 0 });
  G.tube([x, y + h / 2, z], [x, y + h / 2 + .09 * k, z], a * .78, .035, col, { seg: 6 }); G.tube([x, y + h / 2 + .09 * k, z], [x, y + h / 2 + .14 * k, z], .04, .045, IRON, { seg: 6 });
}
/** lantern hung on a hook, swinging */
function hung(G, M, x, y, z) { G.on(VB.LAN).loft([[x - .07, y + .1, z], [x - .05, y + .24, z], [x, y + .28, z], [x + .05, y + .24, z], [x + .07, y + .1, z]], .012, IRON, { seg: 4 }); lantern(G, x, y, z, 1, IRON); M.lan = [x, y + .28, z]; M.lamp = [x, y, z]; }

/** lit window in a side wall (s = side), with the dark shape of a passenger; who: 0 nobody, 1 lady, 2 gentleman, 3 bare head */
function pane(G, s, x, y, z, w, h, frame, who = 0) {
  const X = s * x, q = (d, w1, h1, dy, col, o) => G.ext('x', [[-w1 / 2, -h1 / 2], [w1 / 2, -h1 / 2], [w1 / 2, h1 / 2], [-w1 / 2, h1 / 2]], .012, X + s * d, y + dy, z, col, o); q(.0, w, h, 0, 0xffffff, { g: DIM, ch: 1 }); q(.006, w * .72, h * .74, .03, 0xffffff, { g: PANE, ch: 1 });
  if (who) { const D = 0x0c0a0b, k = min(1, h / .52), zz = z + (who === 2 ? .02 : -.02), b = y - h / 2; G.ext('x', [[-.17 * k, 0], [.17 * k, 0], [.15 * k, .12 * k], [.05 * k, .19 * k], [-.05 * k, .19 * k], [-.15 * k, .12 * k]], .012, X + s * .013, b, zz, D); G.ext('x', [0, 1, 2, 3, 4, 5, 6, 7].map(i => [cos(i * PI / 4) * .07 * k, .26 * k + sin(i * PI / 4) * .085 * k]), .012, X + s * .013, b, zz, D);
    if (who === 1) G.ext('x', [[-.15 * k, .33 * k], [.15 * k, .31 * k], [.1 * k, .4 * k], [-.06 * k, .43 * k]], .012, X + s * .014, b, zz, D); if (who === 2) { G.ext('x', [[-.12 * k, .32 * k], [.12 * k, .32 * k], [.12 * k, .345 * k], [-.12 * k, .345 * k]], .012, X + s * .014, b, zz, D); G.ext('x', [[-.075 * k, .34 * k], [.075 * k, .34 * k], [.08 * k, .48 * k], [-.08 * k, .48 * k]], .012, X + s * .014, b, zz, D); } }
  for (const i of [-1, 1]) { G.bx(.05, h + .1, .045, X, y, z + i * (w / 2 + .015), frame, { b: .012 }); G.bx(.05, .045, w + .07, X, y + i * (h / 2 + .015), z, frame, { b: .012 }); }
}

/** driver. o: x y z = hip, s scale, stand (height of the hips above the floor), knee (reach), hy (height of the hands), hat, coat, legs, skin, beard, whip, rug */
function person(G, M, o) {
  const { x, y, z, coat } = o, s = o.s || .84, P = (a, b, c) => [x + a * s, y + b * s, z + c * s], kn = o.knee ?? .48, hy = o.hy ?? .34, dk = hexk(coat, .72), C = { m: 'cloth' }, R = a => a.map(v => v * s);
  M.seat = [x, y, z]; M.neck = P(0, .74, .02); M.shL = P(.25, .62, 0); M.shR = P(-.25, .62, 0); M.hand = [P(.09, hy, .43), P(-.09, hy + .02, .43)]; M.drv = o;
  G.on(o.stand ? VB.CHAS : VB.BODY);
  for (const i of [1, -1]) { if (o.stand) { G.loft([P(i * .11, .05, 0), P(i * .13, -.35, .03), P(i * .13, -o.stand / s + .1, 0)], R([.13, .1, .075]), o.legs, { seg: 6, ...C }); G.bx(.12 * s, .1 * s, .3 * s, ...P(i * .13, -o.stand / s + .05, .06), HOOF, { b: .03 }); } else { G.loft([P(i * .1, .06, -.02), P(i * .14, .1, kn * .6), P(i * .15, .06, kn), P(i * .15, -.18, kn + .05), P(i * .14, -.45, kn + .04)], R([.13, .125, .11, .09, .075]), o.legs, { seg: 6, ...C }); G.bx(.13 * s, .11 * s, .3 * s, ...P(i * .14, -.49, kn + .12), HOOF, { b: .035 }); } }
  if (o.rug != null) G.loft([P(0, .1, 0), P(0, .17, kn * .7), P(0, .1, kn + .08), P(0, -.12, kn + .14), P(0, -.33, kn + .12)], R([.15, .15, .14, .1, .05]), o.rug, { sq: 2, seg: 8, ...C });
  G.on(VB.DT).loft([P(0, -.06, -.02), P(0, .1, -.01), P(0, .36, .01), P(0, .55, .0), P(0, .67, .0), P(0, .74, .01)], R([.2, .195, .185, .185, .13, .075]), coat, { sq: 1.4, seg: 10, ...C }); if (o.stand) G.loft([P(0, .02, -.01), P(0, -.22, -.01), P(0, -.4, -.01)], R([.19, .2, .21]), coat, { sq: 1.35, seg: 10, ...C });
  if (o.cape) G.loft([P(0, .74, 0), P(0, .64, 0), P(0, .42, 0), P(0, .34, 0)], R([.09, .2, .235, .225]), dk, { sq: 1.5, seg: 10, ...C }); G.loft([P(0, .68, .02), P(0, .77, .02)], R([.115, .1]), o.scarf ?? dk, { seg: 8, ...C }); for (const i of [0, 1, 2]) G.ball(.018, ...P(.05, .2 + i * .14, .2), BRASS, { ws: 5, hs: 4 });
  // head and hat
  const hat = o.hat, HC = o.hatc ?? 0x232226; G.on(VB.DH).ball(.145 * s, ...P(0, .9, .035), SKIN, { s: [.88, 1.16, .98], ws: 10, hs: 8 }); G.bx(.035 * s, .06 * s, .05 * s, ...P(0, .89, .19), 0xb08468, { b: .01 }); for (const i of [1, -1]) G.ball(.03 * s, ...P(i * .13, .9, .02), SKIN, { ws: 5, hs: 4 });
  const hair = o.hair ?? 0x3a2c22; if (o.beard) G.geo(new THREE.SphereGeometry(.12 * s, 8, 6), ...P(0, .81, .09), hair, { s: [.95, .95, .75] }); G.loft([P(-.09, .835, .14), P(0, .86, .185), P(.09, .835, .14)], R([.012, .03, .012]), hair, { seg: 5 }); G.geo(new THREE.SphereGeometry(.15 * s, 8, 5), ...P(0, .93, -.005), hair, { s: [.93, .9, .95] });
  if (hat === 'top') { G.cy('y', .22 * s, .025 * s, ...P(0, 1.0, .02), HC, { seg: 12 }); G.tube(P(0, 1.0, .02), P(0, 1.27, .02), .138 * s, .15 * s, HC, { seg: 12 }); G.tube(P(0, 1.01, .02), P(0, 1.06, .02), .145 * s, .145 * s, 0x4a4648, { seg: 12 }); G.cy('y', .15 * s, .01, ...P(0, 1.275, .02), 0x3a393e, { seg: 12 }); }
  else if (hat === 'bowler') { G.cy('y', .205 * s, .025 * s, ...P(0, .99, .02), HC, { seg: 12 }); G.ball(.15 * s, ...P(0, 1.0, .02), HC, { s: [1, 1.05, 1.05], ws: 10, hs: 8, half: 1 }); }
  else if (hat === 'slouch') { G.tube(P(0, .97, .02), P(0, 1.0, .02), .26 * s, .24 * s, HC, { seg: 12 }); G.tube(P(0, .99, .02), P(0, 1.14, .01), .15 * s, .12 * s, HC, { seg: 10 }); }
  else { G.tube(P(0, .96, .02), P(0, 1.03, .0), .16 * s, .185 * s, HC, { seg: 10 }); G.tube(P(0, 1.03, .0), P(0, 1.075, .0), .185 * s, .1 * s, HC, { seg: 10 }); G.bx(.2 * s, .025 * s, .13 * s, ...P(0, .97, .19), hexk(HC, .7), { b: .01, r: [.25, 0, 0] }); }
  for (const [b, i, h] of [[VB.AL, 1, 0], [VB.AR, -1, .02]]) { G.on(b).loft([P(i * .24, .63, 0), P(i * .31, .5, .01), P(i * .33, hy - .02, .09), P(i * .2, hy - .02, .31), P(i * .12, hy + h, .4)], R([.09, .1, .085, .07, .06]), coat, { seg: 7, ...C }); G.ball(.062 * s, ...P(i * .1, hy + h, .43), 0x5a4230, { ws: 6, hs: 5 }); }
  if (o.whip) { const w = o.whip; G.loft([P(-.1, hy - .08, .42), P(-.16, hy + .5 * w, .55), P(-.2, hy + .95 * w, .75), P(-.2, hy + 1.05 * w, 1.0), P(-.18, hy + .85 * w, 1.14)], [.022, .016, .012, .009, .006], 0x5a4632, { seg: 4 }); }
}

// ------------------------------------------------------------ loads
function barrel(G, x, y, z, r, l, ax, col = OAK) { const n = 5, p = [], rr = [], O = { m: 'wood', seg: 12 }; for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1, a = [x, y, z]; a[ax === 'x' ? 0 : ax === 'y' ? 1 : 2] += t * l / 2; p.push(a); rr.push(r * (1 - .2 * t * t)); } G.loft(p, rr, col, O); for (const t of [-.88, -.42, .42, .88]) { const a = [x, y, z]; a[ax === 'x' ? 0 : ax === 'y' ? 1 : 2] += t * l / 2; G.cy(ax, r * (1 - .2 * t * t) + .012, .05, ...a, 0x5a564e, { seg: 12 }); } }
function crate(G, x, y, z, w, h, d, col = WOOD2, ry = 0) { G.bx(w - .04, h - .03, d - .04, x, y + h / 2, z, hexk(col, .55), { b: 0, r: [0, ry, 0], m: 'wood' }); const c = cos(ry), s = sin(ry), at = (a, b) => [x + a * c + b * s, z - a * s + b * c]; const n = max(2, Math.round(h / .17)); for (let i = 0; i < n; i++) { const yy = y + (i + .5) * h / n, hh = h / n - .025; for (const k of [-1, 1]) { let [a, b] = at(k * (w / 2 - .012), 0); G.bx(.03, hh, d, a, yy, b, col, { b: .008, r: [0, ry, 0], m: 'wood' }); [a, b] = at(0, k * (d / 2 - .012)); G.bx(w, hh, .03, a, yy, b, col, { b: .008, r: [0, ry, 0], m: 'wood' }); } } for (const i of [-1, 1]) for (const k of [-1, 1]) { const [a, b] = at(i * (w / 2), k * (d / 2)); G.bx(.07, h, .07, a, y + h / 2, b, hexk(col, 1.15), { b: .01, r: [0, ry, 0], m: 'wood' }); } }
function lid(G, x, y, z, w, d, col = WOOD2) { const n = max(3, Math.round(d / .18)); for (let i = 0; i < n; i++) G.bx(w, .03, d / n - .02, x, y, z - d / 2 + (i + .5) * d / n, hexk(col, i % 2 ? 1 : 1.18), { b: .008, m: 'wood' }); }
function heap(G, rng, x, y, z, w, d, n, r, cols, up = .8) { for (let i = 0; i < n; i++) { const a = rng.range(-1, 1), b = rng.range(-1, 1), k = r * rng.range(.75, 1.2); G.geo(new THREE.IcosahedronGeometry(k, r > .1 ? 1 : 0), x + a * w / 2, y + (1 - max(a * a, b * b)) * r * up * 1.6 + r * .3, z + b * d / 2, rng.pick(cols), { r: [rng.range(0, 3), rng.range(0, 3), 0] }); } }
function churn(G, x, y, z, h = .62, col = 0x8a8c8c) { const r = h * .27; G.tube([x, y, z], [x, y + h * .62, z], r, r, col, { seg: 10 }); G.tube([x, y + h * .62, z], [x, y + h * .8, z], r, r * .62, col, { seg: 10 }); G.tube([x, y + h * .8, z], [x, y + h * .92, z], r * .62, r * .66, col, { seg: 10 }); G.tube([x, y + h * .92, z], [x, y + h, z], r * .8, r * .5, hexk(col, 1.2), { seg: 10 }); G.tube([x, y + h * .3, z], [x, y + h * .36, z], r * 1.06, r * 1.06, BRASS, { seg: 10 }); }
function sack(G, x, y, z, rz = 0, col = 0x86765a, k = 1) { G.geo(new THREE.SphereGeometry(.2 * k, 9, 7), x, y + .15 * k, z, col, { s: [1.05, .82, 1.5], r: [0, rz, 0], m: 'cloth' }); G.ball(.05 * k, x + sin(rz) * .3 * k, y + .16 * k, z + cos(rz) * .3 * k, col, { ws: 5, hs: 4, m: 'cloth' }); }
function bale(G, x, y, z, w, h, d, col = 0x8c8168) { G.bx(w, h, d, x, y + h / 2, z, col, { b: .06, m: 'cloth', e: 1.1 }); for (const t of [-.28, .28]) G.bx(w + .02, h + .02, .035, x, y + h / 2, z + t * d, 0x4e4438, { b: .008 }); G.bx(.035, h + .015, d + .015, x, y + h / 2, z, 0x4e4438, { b: .008 }); }

const sign = (G, str, y, z, px, col, board) => { for (const s of [1, -1]) { G.bx(.02, px * 9, (str.length * 6 + 3) * px, s * .972, y, z, hexk(board, .75), { m: 'paint', b: .008 }); G.text(str, s > 0 ? '+x' : '-x', s * .986, y, z, px, col); } };
const shafts = (G, M, hx, z0, y0, zr, y1 = 1.24) => { G.on(VB.CHAS); for (const s of [1, -1]) { G.loft([[s * hx * 1.02, y0, z0], [s * hx, (y0 + y1) / 2, z0 + .3], [s * hx * .98, y1 - .02, zr - .9], [s * hx, y1, zr], [s * hx * .92, y1 + .05, zr + .46]], [.045, .045, .042, .04, .03], 0x5e4630, { seg: 6, m: 'wood' }); G.ball(.045, s * hx * .92, y1 + .05, zr + .47, BRASS, { ws: 6, hs: 4 }); G.cy('z', .055, .1, s * hx, y1, zr, 0x3a2c22); G.tube([s * hx, y1, zr], [s * hx * .84, y1 + .38, zr], .016, .016, 0x3a2c22, { seg: 4 }); } G.bx(hx * 2 + .16, .07, .08, 0, y0 + .02, z0 + .06, 0x5e4630, { m: 'wood' }); };
const pole = (G, z0, y0, zr, w) => { G.on(VB.CHAS).loft([[0, y0, z0], [0, y0 + .08, zr - .6], [0, 1.02, zr + .55]], [.05, .045, .035], 0x5e4630, { seg: 6, m: 'wood' }); G.bx(w * 1.7, .06, .07, 0, y0 + .02, z0 + .18, 0x6a5038, { m: 'wood' }); for (const s of [1, -1]) G.bx(w * .8, .05, .05, s * w * .5, y0 + .09, z0 + .26, 0x6a5038, { m: 'wood' }); G.bx(w, .05, .05, 0, 1.03, zr + .53, 0x6a5038, { m: 'wood' }); };

// ------------------------------------------------------------ the six kinds (and the dray that blocks an exit), four variants each
// b body, t trim line, w wheels, d dirt; coat, legs, hat of the driver
const LOOK = {
  hansom: [{ b: 0x2a2e33, t: 0x8a6d38, w: 0x7a5a2c, d: .25, coat: 0x4a3d30, hat: 'top' }, { b: 0x314a3e, t: 0x9a8a5c, w: 0x34503f, d: .4, coat: 0x34363c, hat: 'bowler' }, { b: 0x602e2c, t: 0x9c7a42, w: 0x74302a, d: .3, coat: 0x5a4a38, hat: 'top' }, { b: 0x2f4060, t: 0x8f8f86, w: 0x8a7440, d: .55, coat: 0x3c3a34, hat: 'cap' }],
  brougham: [{ b: 0x2c313b, t: 0x7a2c26, w: 0x6e2822, d: .08, coat: 0x23262e, hat: 'top' }, { b: 0x2a4c40, t: 0x9c8a4c, w: 0x23302a, d: .1, coat: 0x2c3a30, hat: 'top' }, { b: 0x632c31, t: 0xa08a50, w: 0x3c1c1e, d: .12, coat: 0x4a3a2c, hat: 'top' }, { b: 0x38476f, t: 0x9a9a92, w: 0x8c7a44, d: .2, coat: 0x2a2e3a, hat: 'top' }],
  cart: [{ b: 0x4c6a4c, t: 0x9a8a50, w: 0x8a4a2c, d: .55, coat: 0x5c5040, hat: 'slouch' }, { b: 0x3a3634, t: 0x77726a, w: 0x5a4a38, d: .9, coat: 0x33302e, hat: 'cap' }, { b: 0x8a8672, t: 0x39557a, w: 0x44608a, d: .3, coat: 0x6c6a62, hat: 'cap' }, { b: 0x6d553e, t: 0x4a3a2a, w: 0x7a6040, d: .8, coat: 0x4c5240, hat: 'slouch' }],
  wagon: [{ b: 0x6a4a34, t: 0x9a7c48, w: 0x8c5230, d: .5, coat: 0x54483a, hat: 'slouch' }, { b: 0x35506a, t: 0x9c9474, w: 0x8a3c2a, d: .5, coat: 0x4a3c34, hat: 'cap' }, { b: 0x3f5a40, t: 0xa08e54, w: 0x86762e, d: .4, coat: 0x3c4048, hat: 'bowler' }, { b: 0x725c44, t: 0x50402e, w: 0x6a5238, d: .85, coat: 0x5a4c34, hat: 'cap' }],
  dray: [{ b: 0x7a2f26, t: 0xa88c4c, w: 0x9a7a34, d: .4, coat: 0x5c4c3a, hat: 'bowler' }, { b: 0x5c4c3a, t: 0x3c342a, w: 0x6e4a34, d: .8, coat: 0x3a3e46, hat: 'cap' }, { b: 0x2f4c40, t: 0xa09058, w: 0x7e3a28, d: .4, coat: 0x4a3a32, hat: 'bowler' }, { b: 0x3b4760, t: 0x8c866e, w: 0x7c6238, d: .65, coat: 0x54503e, hat: 'slouch' }],
  horsecar: [{ b: 0xa08648, t: 0x7a2f26, w: 0x5a4632, d: .4, coat: 0x2a3040, hat: 'cap' }, { b: 0x9a8a62, t: 0x2f4c44, w: 0x5a4632, d: .6, coat: 0x2a3040, hat: 'cap' }, { b: 0x8c6e34, t: 0x3b2a22, w: 0x4a4038, d: .8, coat: 0x33302e, hat: 'cap' }, { b: 0x9c9478, t: 0x6a3a22, w: 0x5a4632, d: .3, coat: 0x2a3040, hat: 'cap' }],
};
LOOK.xdray = LOOK.dray;
const SCARF = [0x7a2f2a, 0x6a6248, 0x39506a, 0x4a5a40];

const KINDS = {
  hansom(G, M, L, v) {
    const { CHAS, BODY } = VB, z = -1.42; wheels(G, M, VB.WR, .86, z, .9, { n: 14, col: L.w, w: .08, th: .07 }); G.on(CHAS).loft([[-.8, .9, z], [-.5, .9, z], [-.4, .62, z], [.4, .62, z], [.5, .9, z], [.8, .9, z]], .04, IRON, { seg: 5 }); for (const s of [1, -1]) spring(G, s * .68, 1.0, z, .42);
    shafts(G, M, .44, -.02, .86, 1.52); G.on(BODY); const P = { m: 'paint' };
    G.ext('x', [[-2.2, 1.0], [-2.24, 1.6], [-2.12, 2.24], [-.86, 2.24], [-.66, 1.5], [-.72, .66], [-1.9, .66]], 1.16, 0, 0, 0, L.b, { in: .965, b: .05, ...P }); // cab
    G.ext('x', [[-2.3, 2.22], [-2.2, 2.32], [-1.5, 2.37], [-.86, 2.31], [-.68, 2.2]], 1.3, 0, 0, 0, hexk(L.b, 1.25), { in: .97, b: .04, ...P }); // roof
    G.ext('x', [[-.75, .56], [-.75, .68], [.0, .68], [.0, .56]], 1.1, 0, 0, 0, hexk(L.b, .8)); G.ext('x', [[-.76, .66], [-.76, 1.44], [-.56, 1.42], [-.3, 1.1], [-.22, .66]], 1.12, 0, 0, 0, L.b, { in: .95, ...P }); // floor, folding doors over the knees
    G.grid((u, w) => { const a = u * 1.25; return [lerp(.56, -.56, w), .62 + sin(a) * .74, -.16 + .24 * (1 - cos(a)) * 1.2 + .06]; }, 8, 2, hexk(L.b, 1.1), P); G.grid((u, w) => { const a = u * 1.25; return [lerp(-.56, .56, w), .62 + sin(a) * .74, -.18 + .24 * (1 - cos(a)) * 1.2 + .06]; }, 8, 2, hexk(L.b, .7), P); G.loft([[-.57, 1.33, .09], [0, 1.35, .09], [.57, 1.33, .09]], .022, BRASS, { seg: 5 }); // splashboard
    for (const s of [1, -1]) {
      pane(G, s, .59, 1.8, -1.32, .5, .46, L.t, v === 1 ? 0 : v % 2 ? 1 : 2); G.bx(.02, .035, 1.44, s * .59, 1.42, -1.42, L.t, { b: .006 }); G.bx(.02, .03, 1.1, s * .59, .8, -1.35, L.t, { b: .006 }); G.bx(.04, .82, .05, s * .57, 1.85, -.78, hexk(L.b, 1.5), { r: [-.26, 0, 0], b: .01 });
      G.grid((u, w) => { const a = lerp(.5, 2.72, u), r = .97; return [s * lerp(.72, .93, s > 0 ? 1 - w : w), .92 + sin(a) * r, z + cos(a) * r]; }, 12, 1, hexk(L.b, 1.15), P); G.loft([[s * .6, 1.6, z + .5], [s * .74, 1.74, z + .54]], .015, IRON, { seg: 4 });
      lantern(G, s * .71, 1.62, -.72, .95); G.tube([s * .58, 1.6, -.76], [s * .71, 1.5, -.72], .018, .018, BRASS, { seg: 4 }); }
    const F = (d, w1, h1, dy, o) => G.bx(w1, h1, .012, 0, 1.82 + dy, -.735 + d, 0xffffff, { r: [-.255, 0, 0], b: 0, ...o }); F(-.01, .98, .7, 0, { g: [.34, .16, .06], ch: 1 }); F(-.004, .5, .3, .16, { g: [.62, .3, .11], ch: 1 }); // open front: dim inside, the fare sits there
    if (v !== 1) { const D = v % 2 ? 0x54404a : 0x202226; G.loft([[0, 1.4, -.72], [0, 1.72, -.72], [0, 1.82, -.74]], [.2, .19, .08], D, { sq: 1.35, m: 'cloth' }); G.ball(.11, 0, 1.94, -.7, SKIN, { s: [.9, 1.15, .95] }); if (v % 2) { G.cy('y', .21, .03, 0, 2.02, -.7, 0x6a4a50, { seg: 10 }); G.ball(.1, .03, 2.05, -.7, 0x8a5a60, { half: 1 }); } else { G.cy('y', .16, .02, 0, 2.02, -.68, BLACK, { seg: 10 }); G.cy('y', .1, .16, 0, 2.1, -.69, BLACK, { seg: 10 }); } }
    for (const s of [1, -1]) { G.loft([[s * .3, 1.5, -2.16], [s * .26, 1.62, -2.36], [s * .24, 1.72, -2.6]], .025, IRON, { seg: 4 }); G.loft([[s * .24, 1.76, -2.64], [s * .25, 2.02, -2.68], [s * .2, 2.1, -2.68]], .018, IRON, { seg: 4 }); } G.bx(.56, .09, .32, 0, 1.76, -2.5, 0x3a2a20, { b: .03 }); G.bx(.5, .05, .2, 0, 1.34, -2.32, IRON); G.bx(.5, .2, .05, 0, 2.02, -2.69, 0x3a2a20, { b: .02 });
    person(G, M, { x: 0, y: 1.82, z: -2.48, s: .8, coat: L.coat, legs: 0x2a2a2e, hat: L.hat, hatc: 0x26252a, cape: 1, knee: .14, hy: .5, whip: .8, beard: v === 3, scarf: SCARF[v], hair: v === 1 ? 0x77736c : 0x3a2c22 });
    M.spill = [.71, 1.62, -.72, 1]; hung(G, M, 0, .42, -.5);
  },
  brougham(G, M, L, v) {
    const { CHAS, BODY } = VB, P = { m: 'paint' }; wheels(G, M, VB.WR, .9, -2.2, .7, { n: 14, col: L.w, w: .075, th: .065 }); wheels(G, M, VB.WF, .9, -.22, .5, { n: 10, col: L.w, w: .075, th: .06 }); for (const s of [1, -1]) { spring(G, s * .7, .84, -2.2, .46); spring(G, s * .6, .66, -.22, .4); } G.on(CHAS).loft([[0, .66, -.2], [0, .52, -.9], [0, .5, -1.6], [0, .72, -2.2]], .04, IRON, { seg: 5 });
    shafts(G, M, .44, .3, .82, 1.77); G.on(BODY);
    G.ext('x', [[-2.62, .98], [-2.66, 1.5], [-2.5, 1.5], [-1.04, 1.5], [-1.02, .62], [-1.3, .5], [-1.95, .5]], 1.3, 0, 0, 0, L.b, { in: .955, b: .06, ...P }); G.ext('x', [[-2.65, 1.48], [-2.62, 1.95], [-2.5, 2.3], [-1.06, 2.3], [-1.04, 1.48]], 1.22, 0, 0, 0, hexk(L.b, .85), { in: .96, b: .05, ...P }); // lower body, upper part
    G.ext('x', [[-2.62, 2.26], [-2.5, 2.38], [-1.8, 2.44], [-1.04, 2.37], [-.94, 2.27]], 1.32, 0, 0, 0, hexk(L.b, 1.3), { in: .965, b: .05, ...P }); G.bx(1.34, .035, 1.7, 0, 2.27, -1.8, L.t, { b: .01 });
    for (const s of [1, -1]) { pane(G, s, .615, 1.88, -1.48, .56, .56, L.t, [1, 2, 1, 2][v]); G.bx(.02, .03, 1.6, s * .655, 1.48, -1.84, L.t, { b: .006 }); for (const zz of [-1.12, -1.84]) G.bx(.02, 1.0, .022, s * .652, 1.0, zz, hexk(L.t, .8), { b: .004 }); G.bx(.03, .03, .12, s * .67, 1.36, -1.74, BRASS, { b: .008 }); G.ext('z', [[-.11, 0], [0, .12], [.11, 0], [0, -.14]], .012, s * .653, 1.08, -1.48, L.t, { r: [0, PI / 2, 0] }); G.bx(.2, .04, .34, s * .72, .44, -1.45, IRON); G.ext('x', [[-2.42, 1.7], [-2.42, 2.12], [-2.02, 2.12], [-2.02, 1.7]], .012, s * .617, 0, 0, hexk(L.b, .55));
      G.grid((u, w) => { const a = lerp(.55, 2.75, u), r = .79; return [s * lerp(.68, .97, s > 0 ? 1 - w : w), .72 + sin(a) * r, -2.2 + cos(a) * r]; }, 12, 1, hexk(L.b, 1.2), P); G.grid((u, w) => { const a = lerp(.5, 2.6, u), r = .59; return [s * lerp(.62, .97, s > 0 ? 1 - w : w), .52 + sin(a) * r, -.22 + cos(a) * r]; }, 10, 1, hexk(L.b, 1.2), P);
      lantern(G, s * .77, 1.72, -.92, 1.05); G.tube([s * .6, 1.6, -1.05], [s * .77, 1.6, -.92], .02, .02, BRASS, { seg: 4 }); }
    G.ext('x', [[-1.04, .62], [-1.04, 1.34], [-.36, 1.34], [-.3, 1.05], [-.5, .74]], .98, 0, 0, 0, L.b, { in: .95, ...P }); G.bx(1.0, .12, .5, 0, 1.4, -.66, 0x3a2620, { b: .04 }); G.bx(.98, .3, .06, 0, 1.6, -.93, 0x3a2620, { b: .025, r: [-.12, 0, 0] }); G.ext('x', [[-.4, .84], [-.36, .92], [.34, 1.06], [.38, .98]], .94, 0, 0, 0, hexk(L.b, .9)); G.ext('x', [[.3, .98], [.34, .98], [.5, 1.44], [.46, 1.45]], .96, 0, 0, 0, hexk(L.b, 1.1), P); G.cy('x', .02, .98, 0, 1.46, .48, BRASS);
    person(G, M, { x: 0, y: 1.47, z: -.66, s: .86, coat: L.coat, legs: 0x8a8578, hat: 'top', hatc: 0x242328, cape: v !== 1, knee: .46, hy: .4, whip: .9, scarf: 0x9a968c, hair: [0x3a2c22, 0x8a867e, 0x5a3a24, 0x2a2422][v], rug: v & 1 ? hexk(L.b, 1.3) : null });
    M.spill = [.77, 1.72, -.92, 1]; hung(G, M, 0, .36, -.95);
  },
  cart(G, M, L, v) {
    const { CHAS, BODY } = VB, W = { m: 'wood' }, P = { m: v === 2 || v === 0 ? 'paint' : 'wood' }, rng = new RNG(v + 5), y = .98, z0 = -2.38, z1 = -.02, zc = (z0 + z1) / 2, sd = v === 1 ? .52 : .4; wheels(G, M, VB.WR, .85, -1.25, .74, { n: 12, col: L.w, w: .1, th: .085, sp: .032, hub: .12 }); for (const s of [1, -1]) { G.bx(.1, .12, 2.3, s * .56, y - .1, zc, hexk(L.b, .7), W); spring(G, s * .66, .84, -1.25, .36, .07); }
    shafts(G, M, .46, .02, .92, 1.27); G.on(BODY); lid(G, 0, y, zc, 1.42, z1 - z0, 0x6a5840);
    for (const s of [1, -1]) { const n = v === 2 ? 2 : 3; for (let i = 0; i < n; i++) G.bx(.045, sd / n - .02, z1 - z0, s * (.7 + .02 * i), y + .03 + (i + .5) * sd / n, zc, hexk(L.b, 1 - i * .08), P); for (const z of [z0 + .08, zc, z1 - .08]) G.bx(.05, sd + .1, .07, s * .745, y + sd / 2, z, hexk(L.b, .75), { r: [0, 0, -s * .05], ...W }); G.bx(.03, .035, z1 - z0, s * .77, y + sd + .03, zc, L.t, { b: .008 }); }
    for (const [z, h] of [[z0, sd * .85], [z1, sd + .06]]) G.bx(1.42, h, .05, 0, y + h / 2 + .02, z, hexk(L.b, .95), P); G.bx(1.36, .05, .34, 0, 1.46, -.22, 0x5c4a36, W); G.bx(1.1, .05, .24, 0, .92, .22, 0x5c4a36, W); for (const s of [1, -1]) G.bx(.05, .05, .3, s * .5, .92, .08, IRON);
    if (v === 0) { for (const [x, z, c] of [[-.36, -2.05, [0x5f7a3c, 0x6c8a48, 0x55703a]], [.34, -2.05, [0x9a4030, 0xa45038, 0x8a3428]], [-.34, -1.5, [0xa87434, 0xb07c38]], [.36, -1.5, [0x64803e, 0x5a7440]], [-.35, -.92, [0x9a4030, 0xa8683a]], [.35, -.92, [0x8f8a5c, 0x7a8a4c]]]) { crate(G, x, y + .02, z, .62, .32, .5, 0x8a7450, rng.range(-.05, .05)); heap(G, rng, x, y + .3, z, .5, .38, 12, .105, c, .5); } }
    else if (v === 1) { heap(G, rng, 0, y + .32, -1.36, 1.22, 1.75, 90, .15, [0x1c1d21, 0x26272c, 0x141518, 0x303238], 1.5); G.bx(1.25, .3, 1.8, 0, y + .22, -1.36, 0x17181b); sack(G, .36, y + .58, -.72, 1.3, 0x3a3632); sack(G, -.3, y + .6, -.7, 1.7, 0x33302d); G.tube([.5, y + .5, -2.2], [.1, y + 1.02, -1.0], .022, .022, 0x7a6448, { seg: 5 }); G.bx(.26, .04, .32, .52, y + .56, -2.24, IRON, { r: [-.4, .3, 0] }); for (const s of [1, -1]) { G.bx(.02, .3, .9, s * .782, y + .27, -1.25, 0x4a4541, P); G.text('COAL', s > 0 ? '+x' : '-x', s * .796, y + .27, -1.25, .032, 0x9a968a); } }
    else if (v === 2) { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) if (i * 2 + j !== 5) churn(G, (j - .5) * .66 + rng.range(-.04, .04), y + .02, -2.02 + i * .44, .74, i & 1 ? 0x8a8d8f : 0x787c80); churn(G, 0, y + .02, -1.8, .7); churn(G, .02, y + .02, -.98, .66, 0x74787c); for (const s of [1, -1]) { G.bx(.02, .34, 1.2, s * .752, y + .23, -1.2, 0x39557a, P); G.text('MILK', s > 0 ? '+x' : '-x', s * .766, y + .23, -1.2, .038, 0xb4b0a2); } }
    else { const pw = (q, e) => Math.sign(q) * abs(q) ** e, hay = (a, b) => { const u = a * TAU, w = b * PI / 2, n = 1 + sin(w) ** 2 * (.045 * sin(u * 5 + w * 7) + .03 * sin(u * 11 - w * 5) - .04 * abs(sin(w * 8))), r = pw(sin(w), .62) * n; return [pw(cos(u), .7) * .76 * r, y + .1 + pw(cos(w), .55) * 1.0 * n, -1.38 + pw(sin(u), .7) * .98 * r]; }; { const q = hay(0, 0); G.geo(new THREE.SphereGeometry(1, 10, 5), 0, q[1] - .05, -1.38, hexk(STRAW, .58), { s: [.16, .055, .18], m: 'cloth' }); } G.grid((a, b) => hay(a, .006 + b * .994), 40, 14, STRAW, { m: 'cloth', k: (a, b) => .56 + .1 * sin(a * 97 + b * 9) + .1 * sin(a * 41 - b * 23) }); for (let i = 0; i < 260; i++) { const a = rng.range(0, 1), b = rng.range(.1, .95), p = hay(a, b), q = hay(a + rng.range(-.03, .03), b + rng.range(.05, .14)), o = rng.range(.02, .09); G.tube(p, [q[0] * (1 + o), q[1] + o, (q[2] + 1.38) * (1 + o * .3) - 1.38], .013, .006, rng.pick([0xb8a468, 0x8a7648, 0xa48c56, 0x776540]), { seg: 3 }); } G.tube([.45, y + .7, -.75], [.2, y + 1.6, -1.1], .02, .02, 0x7a6448, { seg: 5 }); }
    person(G, M, { x: .0, y: 1.5, z: -.22, s: .84, coat: L.coat, legs: 0x3c3830, hat: L.hat, hatc: [0x5a4c38, 0x242326, 0x39455a, 0x6a5a3c][v], knee: .42, hy: .36, whip: v & 1 ? .8 : 0, beard: v === 3, scarf: SCARF[v], hair: [0x4a3420, 0x1c1a1a, 0x7a5030, 0x8a857c][v] });
    M.spill = [.7, 1.2, .1, .6]; lantern(G.on(BODY), .74, 1.62, .0); G.tube([.72, 1.36, 0], [.74, 1.54, 0], .02, .02, IRON, { seg: 4 }); hung(G, M, 0, .5, -.55);
  },
  wagon(G, M, L, v) {
    const { CHAS, BODY } = VB, W = { m: 'wood' }, P = { m: 'paint' }, rng = new RNG(v + 15), y = 1.06, z0 = -3.38, z1 = .82, zc = (z0 + z1) / 2, sd = v === 3 ? .3 : .42; wheels(G, M, VB.WR, .99, -2.5, .7, { n: 12, col: L.w, w: .11, th: .09, sp: .034, hub: .13 }); wheels(G, M, VB.WF, .99, .1, .54, { n: 10, col: L.w, w: .11, th: .085, sp: .034, hub: .12 });
    G.on(CHAS).bx(.12, .12, 3.0, 0, .72, -1.2, 0x5a4634, W); for (const [z, h] of [[-2.5, .8], [.1, .68]]) { G.bx(1.7, .12, .14, 0, h, z, 0x5a4634, W); for (const s of [1, -1]) spring(G, s * .72, .9, z, .42, .08); } shafts(G, M, .5, .5, .84, 2.27, 1.28);
    G.on(BODY); lid(G, 0, y, zc, 1.72, z1 - z0, 0x6a5840); for (const s of [1, -1]) { G.bx(.1, .12, z1 - z0, s * .6, y - .08, zc, hexk(L.b, .6), W); for (let i = 0; i < 2; i++) G.bx(.05, sd / 2 - .02, z1 - z0, s * (.87 + .02 * i), y + .03 + (i + .5) * sd / 2, zc, hexk(L.b, 1 - i * .1), P); for (let i = 0; i < 5; i++) G.bx(.05, sd + .12, .08, s * .925, y + sd / 2 - .02, lerp(z0 + .1, z1 - .1, i / 4), hexk(L.t, .7), W); G.bx(.03, .04, z1 - z0, s * .935, y + sd + .03, zc, L.t, { b: .008 }); }
    for (const z of [z0, z1]) G.bx(1.76, sd, .05, 0, y + sd / 2 + .02, z, L.b, P); G.bx(1.5, .06, .36, 0, 1.68, .5, 0x5c4a36, W); G.bx(1.5, .26, .05, 0, 1.86, .3, 0x5c4a36, { r: [-.15, 0, 0], ...W }); for (const s of [1, -1]) G.bx(.06, .5, .3, s * .66, 1.44, .46, hexk(L.b, .8), W); G.bx(1.5, .05, .34, 0, 1.12, 1.04, 0x5c4a36, { r: [-.35, 0, 0], ...W });
    const T = y + .03; if (v === 0) { for (let i = 0; i < 5; i++) for (const s of [-1, 1]) barrel(G, s * .4 + rng.range(-.02, .02), T + .42, -3.0 + i * .68, .33, .84, 'y', i + s & 1 ? OAK : 0x6c5238); for (let i = 0; i < 3; i++) barrel(G, rng.range(-.1, .1), T + 1.1, -2.6 + i * .72, .3, .74, 'x', 0x846242); }
    else if (v === 1) { crate(G, -.4, T, -2.95, .78, .72, .72, 0x8a7450); crate(G, .4, T, -2.9, .74, .56, .8, 0x766044); crate(G, .0, T, -2.0, 1.5, .62, .8, 0x7f6a4a); crate(G, -.36, T, -1.1, .8, .86, .76, 0x8a7654); crate(G, .44, T, -1.1, .7, .5, .74, 0x6e5a42); crate(G, -.3, T + .72, -2.9, .7, .5, .62, 0x7f6a4a, .15); crate(G, .25, T + .62, -2.0, .8, .56, .66, 0x8f7a56, -.1); crate(G, -.38, T, -.3, .74, .5, .6, 0x766044); sack(G, .4, T, -.35, .2); sack(G, .42, T + .5, -1.08, 1.4); G.loft([[.93, T + .4, -2.0], [.7, T + 1.2, -2.0], [-.2, T + 1.2, -2.0], [-.7, T + .66, -2.0], [-.93, T + .4, -2.0]], .018, ROPE, { seg: 4 }); }
    else if (v === 2) { const hoop = (u, k = 1) => { const a = lerp(-.12, PI + .12, u); return [cos(a) * .9 * k, y + sd + .28 + (sin(a) > 0 ? sin(a) * .92 : sin(a) * 2) * k]; }; for (const [k, col, fl] of [[1, 0x8d877a, 0], [.965, 0x4a463e, 1]]) G.grid((a, b) => { const u = fl ? b : 1 - b, w = a, rib = abs(sin(w * 4 * PI)) * .035, p = hoop(u, k - rib); return [p[0], p[1], lerp(z0 + .06, .2, w)]; }, 24, 14, col, { m: 'cloth' }); for (const z of [z0 + .06, .2]) G.loft(Array.from({ length: 13 }, (_, i) => { const p = hoop(i / 12, 1.0); return [p[0], p[1], z]; }), .035, 0x6a6250, { seg: 5 }); sign(G, 'ICE', y + .24, -1.28, .045, 0xb4aa84, L.b); crate(G, 0, T, -3.0, 1.4, .7, .5, 0x766044); G.bx(1.5, .9, .05, 0, y + .5, .1, 0x2a2620); G.ext('z', Array.from({ length: 9 }, (_, i) => hoop(i / 8, .93)), .03, 0, 0, .12, 0x2a2622); }
    else { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) sack(G, (j - 1) * .54, T, -3.0 + i * .74, rng.range(-.25, .25), rng.pick([0x86765a, 0x7a6c54, 0x948464]), 1.22); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) sack(G, (j - .5) * .58, T + .3, -2.7 + i * .74, rng.range(-.4, .4), rng.pick([0x86765a, 0x7a6c54, 0x948464]), 1.22); sack(G, .05, T + .62, -2.0, .8, 0x948464, 1.2); sack(G, -.1, T + .6, -2.6, -.4, 0x86765a, 1.2); }
    if (v < 2) sign(G, v ? 'FREIGHT' : 'CIDER', y + .24, -1.28, .042, 0xaaa07c, L.b);
    person(G, M, { x: v === 1 ? 0 : .2, y: 1.73, z: .5, s: .86, coat: L.coat, legs: 0x3c3830, hat: L.hat, hatc: [0x5a4c38, 0x3a3230, 0x232226, 0x5a5040][v], knee: .44, hy: .32, whip: v === 1 ? 0 : .85, beard: v !== 1, scarf: SCARF[v], hair: [0x6a4a2c, 0x3a2c22, 0x8a857c, 0x4a3420][v], rug: v === 3 ? 0x4a4438 : null });
    G.on(BODY); lantern(G, .84, 1.78, .84); lantern(G, -.84, 1.78, .84); for (const s of [1, -1]) G.tube([s * .84, 1.4, .84], [s * .84, 1.7, .84], .022, .022, IRON, { seg: 4 }); M.spill = [.84, 1.78, .84, .8]; hung(G, M, 0, .42, -.75);
  },
  dray(G, M, L, v) {
    const { CHAS, BODY } = VB, W = { m: 'wood' }, P = { m: 'paint' }, rng = new RNG(v + 25), y = 1.12, z0 = -3.6, z1 = 1.02, zc = (z0 + z1) / 2, wo = { col: L.w, w: .15, th: .1, sp: .042, hub: .15, n: 10 }; wheels(G, M, VB.WR, .99, -2.7, .5, wo); wheels(G, M, VB.WF, .99, .1, .5, wo);
    G.on(CHAS).bx(.16, .16, 3.4, 0, .66, -1.3, 0x5a4634, W); for (const z of [-2.7, .1]) { G.bx(1.7, .16, .18, 0, .62, z, 0x5a4634, W); for (const s of [1, -1]) spring(G, s * .66, .84, z, .44, .08); } pole(G, .9, .78, 2.47, 1.1);
    G.on(BODY); lid(G, 0, y, zc, 2.06, z1 - z0, 0x6e5a42); for (const s of [1, -1]) { G.bx(.09, .2, z1 - z0, s * 1.05, y - .04, zc, L.b, P); G.bx(.02, .04, z1 - z0 - .3, s * 1.1, y - .04, zc, L.t, { b: .006 }); for (let i = 0; i < 6; i++) { const z = lerp(z0 + .15, .2, i / 5); G.bx(.06, .34, .08, s * 1.05, y + .2, z, hexk(L.b, .8), W); } G.loft([[s * 1.05, y + .36, z0 + .15], [s * 1.05, y + .33, -1.7], [s * 1.05, y + .36, .2]], .022, IRON, { seg: 4 }); } for (const z of [z0, z1]) G.bx(2.1, .2, .08, 0, y - .04, z, L.b, P);
    G.bx(1.2, .07, .4, 0, 1.82, .7, 0x4a3628, { b: .025 }); G.bx(1.2, .3, .06, 0, 2.0, .5, 0x4a3628, { r: [-.15, 0, 0], b: .02 }); for (const s of [1, -1]) G.loft([[s * .5, y + .04, .6], [s * .54, 1.5, .84], [s * .5, 1.8, .7]], .035, IRON, { seg: 5 }); G.bx(1.3, .06, .36, 0, 1.24, 1.12, L.b, { r: [-.3, 0, 0], ...P });
    const T = y + .02; load(G, rng, v, T, -3.45, .25, .98, 2.5, L);
    person(G, M, { x: 0, y: 1.88, z: .7, s: .88, coat: L.coat, legs: 0x3c3830, hat: L.hat, hatc: [0x232226, 0x4a3c30, 0x3a2c26, 0x5a4c38][v], knee: .46, hy: .32, whip: v & 1 ? .85 : 0, beard: v !== 1, scarf: SCARF[v], hair: [0x6a3a22, 0x3a2c22, 0x77726a, 0x2c2420][v], rug: v === 0 ? 0x5a4630 : null });
    G.on(BODY); for (const s of [1, -1]) { lantern(G, s * .92, 1.6, .98); G.tube([s * .92, 1.1, .98], [s * .92, 1.5, .98], .025, .025, IRON, { seg: 4 }); } M.spill = [.92, 1.6, .98, .8]; hung(G, M, .3, .42, -.75);
  },
  /** parked across the way out: its box is 2.5 wide, 5 long, 2.4 high, closed beneath */
  xdray(G, M, L, v) {
    const { CHAS, BODY } = VB, W = { m: 'wood' }, P = { m: 'paint' }, rng = new RNG(v + 35), y = 1.0, z0 = -2.45, z1 = 2.45, wo = { col: L.w, w: .16, th: .11, sp: .045, hub: .16, n: 10 }; wheels(G, M, VB.WR, 1.14, -1.55, .5, wo); wheels(G, M, VB.WF, 1.14, 1.6, .5, wo);
    G.on(CHAS); for (const z of [-1.55, 1.6]) G.bx(2.0, .16, .2, 0, .5, z, 0x5a4634, W); pole(G, 2.3, .74, 3.87, 1.1); G.on(BODY); for (const s of [1, -1]) { for (let i = 0; i < 4; i++) G.bx(.05, .15, 4.8, s * .98, .24 + i * .18, 0, hexk(0x5c4a36, 1 - .06 * (i & 1)), W); G.bx(.1, .24, 4.9, s * 1.15, y - .04, 0, L.b, P); G.bx(.02, .045, 4.6, s * 1.205, y - .04, 0, L.t, { b: .006 }); for (let i = 0; i < 6; i++) G.bx(.07, .4, .09, s * 1.14, y + .22, lerp(-2.3, 1.2, i / 5), hexk(L.b, .8), W); G.loft([[s * 1.14, y + .4, -2.3], [s * 1.14, y + .37, -.5], [s * 1.14, y + .4, 1.2]], .024, IRON, { seg: 4 }); } for (const z of [z0, z1]) { G.bx(2.2, .24, .08, 0, y - .04, z, L.b, P); for (let i = 0; i < 4; i++) G.bx(1.9, .15, .05, 0, .24 + i * .18, z * .97, 0x5c4a36, W); } lid(G, 0, y + .06, 0, 2.2, 4.86, 0x6e5a42);
    G.bx(1.5, .5, .5, 0, y + .32, 1.86, hexk(L.b, .85), P); G.bx(1.4, .1, .5, 0, y + .62, 1.86, 0x4a3628, { b: .03 }); G.bx(1.4, .36, .07, 0, y + .84, 1.6, 0x4a3628, { r: [-.15, 0, 0], b: .02 }); G.bx(1.7, .06, .4, 0, y + .16, 2.42, L.b, { r: [-.45, 0, 0], ...P });
    load(G, rng, v, y + .08, -2.35, 1.4, 1.06, 2.42, L); person(G, M, { x: .1, y: y + .69, z: 1.84, s: .88, coat: L.coat, legs: 0x3c3830, hat: L.hat, hatc: [0x232226, 0x4a3c30, 0x3a2c26, 0x5a4c38][v], knee: .46, hy: .3, beard: 1, scarf: SCARF[v], hair: 0x6a3a22, rug: 0x5a4630 });
    G.on(BODY); for (const s of [1, -1]) { lantern(G, s * 1.02, 1.5, 2.36, 1.1); G.tube([s * 1.02, 1.0, 2.36], [s * 1.02, 1.4, 2.36], .026, .026, IRON, { seg: 4 }); lantern(G, s * 1.0, 1.42, -2.4, 1); G.tube([s * 1.0, 1.0, -2.38], [s * 1.0, 1.33, -2.4], .024, .024, IRON, { seg: 4 }); } M.spill = [1.02, 1.5, 2.36, .8]; hung(G, M, 0, .42, 2.62); M.lampB = [1.0, 1.42, -2.72];
  },
  horsecar(G, M, L, v) {
    const { CHAS, BODY } = VB, P = { m: 'paint' }, z0 = -3.3, z1 = .72, zc = (z0 + z1) / 2, l = z1 - z0, y0 = .62; wheels(G, M, VB.WR, .72, -2.35, .4, { n: 8, col: 0xa88c5c, w: .1, th: .1, sp: .036, hub: .12 }); wheels(G, M, VB.WF, .72, -.2, .4, { n: 8, col: 0xa88c5c, w: .1, th: .1, sp: .036, hub: .12 });
    G.on(CHAS); for (const s of [1, -1]) { G.bx(.08, .16, 3.6, s * .84, .5, zc, IRON); for (const z of [-2.35, -.2]) { G.bx(.12, .24, .24, s * .84, .42, z, 0x44484c); spring(G, s * .86, .62, z, .3, .05); } } pole(G, 1.62, .74, 2.97, 1.05);
    G.on(BODY).bx(1.9, .12, 4.96 + .34, 0, y0, -1.32, 0x4a3c30, { m: 'wood' }); // floor with both platforms
    for (const s of [1, -1]) {
      G.ext('z', s > 0 ? [[.5, .66], [.84, .66], [.96, .98], [1.02, 1.42], [.5, 1.42]] : [[-.5, .66], [-.84, .66], [-.96, .98], [-1.02, 1.42], [-.5, 1.42]], l, 0, 0, zc, L.b, P); G.bx(.06, .05, l + .02, s * 1.01, 1.43, zc, hexk(L.b, 1.25), { b: .015 }); G.bx(.02, .04, l - .06, s * .975, 1.02, zc, L.t, { b: .006 });
      const n = 6, dw = l / n; for (let i = 0; i < n; i++) pane(G, s, .965, 1.86, z0 + (i + .5) * dw, dw - .13, .66, hexk(L.b, .9), [1, 2, 0, 3, 2, 1, 0, 2, 3, 1, 0, 2][(i * 5 + v * 3 + (s > 0 ? 0 : 5)) % 12]); G.bx(.07, .28, l + .04, s * .99, 2.34, zc, L.t, P); G.text('BROADWAY', s > 0 ? '+x' : '-x', s * 1.028, 2.345, zc, .025, 0xe0d098); G.bx(.02, .3, 1.9, s * 1.0, 1.23, zc, hexk(L.b, .82), P); G.text(['FULTON', 'BLEECKER', 'FERRY', 'CITY HALL'][v], s > 0 ? '+x' : '-x', s * 1.02, 1.23, zc, .03, L.t);
    }
    G.bx(1.86, 1.8, l - .04, 0, 1.56, zc, 0x2a2019, { b: 0 }); for (const [z, s] of [[z0, -1], [z1, 1]]) { G.bx(2.0, .8, .05, 0, 1.06, z, L.b, P); G.bx(2.0, .3, .05, 0, 2.34, z, L.t, P); for (const x of [-.96, -.36, .36, .96]) G.bx(.09, 1.7, .07, x, 1.5, z, hexk(L.b, .9), P); for (const x of [-.66, 0, .66]) G.bx(x ? .5 : .62, .66, .03, x, 1.84, z + s * .005, 0xffffff, { g: x ? PANE : DIM, ch: 1, b: 0 }); G.bx(.66, .8, .04, 0, 1.06, z + s * .02, hexk(L.b, .75), P); } G.ext('z', [0, 1, 2, 3, 4, 5].map(i => [cos(i * PI / 3) * .1, sin(i * PI / 3) * .11]), .012, .66, 1.86, z1 + .026, 0x0c0a0b); G.ext('z', [[-.2, 0], [.2, 0], [.15, .2], [-.15, .2]], .012, .66, 1.54, z1 + .026, 0x0c0a0b);
    const arc = (w, h, y, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * PI; return [cos(a) * w, y + sin(a) * h]; }); G.ext('z', arc(1.08, .2, 2.5), 5.36, 0, 0, -1.3, 0x6c6a62, { in: .97, b: .06, m: 'cloth' }); // roof over the platforms
    G.bx(1.08, .26, l - .3, 0, 2.78, zc, hexk(L.b, .8), P); for (const s of [1, -1]) for (let i = 0; i < 7; i++) G.bx(.015, .13, .36, s * .545, 2.8, z0 + .42 + i * (l - .84) / 6, 0xffffff, { g: i % 3 ? DIM : PANE, ch: 1, b: 0 }); G.ext('z', arc(.62, .13, 2.9), l - .1, 0, 0, zc, 0x747168, { in: .97, b: .05, m: 'cloth' });
    for (const [z, s] of [[1.3, 1], [-3.92, -1]]) { G.grid((a, b) => { const t = lerp(-1.25, 1.25, s > 0 ? 1 - b : b); return [sin(t) * .96, lerp(.62, 1.42, a), z + s * (cos(t) - .3) * .28]; }, 1, 10, L.b, P); G.grid((a, b) => { const t = lerp(1.25, -1.25, s > 0 ? 1 - b : b); return [sin(t) * .94, lerp(.62, 1.42, a), z - s * .02 + s * (cos(t) - .3) * .28]; }, 1, 10, hexk(L.b, .5), P); G.loft(Array.from({ length: 9 }, (_, i) => { const t = lerp(-1.25, 1.25, i / 8); return [sin(t) * .96, 1.43, z + s * (cos(t) - .3) * .28]; }), .028, BRASS, { seg: 5 }); for (const x of [-.9, .9]) G.cy('y', .022, 1.9, x, 1.58, z + s * -.02, BRASS); G.bx(1.0, .06, .3, 0, .34, z - s * .35, IRON); }
    G.bx(.05, .05, .05, 0, .9, 1.5, BRASS); lantern(G, 0, 1.0, 1.62, 1.15); G.loft([[.38, .66, 1.36], [.38, 1.5, 1.36], [.38, 1.55, 1.36], [.24, 1.56, 1.36]], .022, BRASS, { seg: 4 }); // brake handle
    person(G, M, { x: 0, y: 1.32, z: 1.2, s: .76, stand: .64, coat: L.coat, legs: 0x23262e, hat: 'cap', hatc: 0x23283a, hy: .3, beard: v & 1, scarf: SCARF[v], hair: [0x3a2c22, 0x8a857c, 0x5a3a24, 0x2a2422][v] });
    M.spill = [1.55, 1.9, 0, -1.7]; M.lan = [0, 3, 0]; M.lamp = [0, 1.0, 1.66];
  },
};
/** freight for the drays: 0 beer barrels lying in two layers, 1 bales, 2 barrels standing under a rope, 3 crates and a tarpaulin */
function load(G, rng, v, T, z0, z1, hw, top, L) {
  const l = z1 - z0; if (v === 0) { const r = min(.36, (top - T) / 3.6), n = floor(l / (r * 2 + .02)), st = l / n; for (let i = 0; i < n; i++) for (const s of [-1, 1]) barrel(G, s * hw * .5, T + r, z0 + (i + .5) * st, r, hw * .95, 'x', (i + s) % 3 ? OAK : 0x6a5036); for (let i = 0; i < n - 1; i++) for (const s of [-1, 1]) barrel(G, s * hw * .5, T + r * 2.68, z0 + (i + 1) * st, r, hw * .95, 'x', i % 2 ? 0x846242 : 0x74583c); for (const s of [1, -1]) G.text('BREWERY', s > 0 ? '+x' : '-x', s * (hw + .165), T - .06, (z0 + z1) / 2 + .3, .023, 0xc0b080); }
  else if (v === 1) { const n = Math.round(l / .92), st = l / n, h = (top - T) / 2 - .02; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { bale(G, s * hw * .5, T, z0 + (i + .5) * st, hw - .06, h, st - .06, rng.pick([0x8c8168, 0x7c735c, 0x968a6e])); if (i && i < n - (s > 0 ? 0 : 1)) bale(G, s * hw * .48, T + h, z0 + (i + .5) * st + rng.range(-.03, .03), hw - .1, h * .95, st - .08, rng.pick([0x8c8168, 0x7c735c, 0x968a6e])); } }
  else if (v === 2) { const r = hw / 2 - .02, n = floor(l / (r * 2)), st = l / n, h = min(1.05, top - T - .14); for (let i = 0; i < n; i++) for (const s of [-1, 1]) barrel(G, s * hw * .5, T + h / 2, z0 + (i + .5) * st, r, h, 'y', (i * 2 + s) % 3 ? 0x7a5b3c : 0x5e4a34); for (let i = 0; i < n; i++) for (const s of [-1, 1]) G.cy('y', r * .74, .02, s * hw * .5, T + h - .02, z0 + (i + .5) * st, 0x8a6e4c, { m: 'wood', seg: 10 }); }
  else { let z = z0; while (z < z1 - .5) { const d = min(z1 - z, rng.range(.7, .95)), a = rng.range(-.15, .15); for (const s of [-1, 1]) { const w = hw + s * a, x = s > 0 ? hw - w / 2 : -hw + w / 2, h = (top - T) * rng.range(.48, .62); crate(G, x, T, z + d / 2, w - .05, h, d - .05, rng.pick([0x7f6a4a, 0x8a7450, 0x6e5a42])); if (rng.chance(.75)) crate(G, x * .95, T + h, z + d / 2, (w - .1) * .9, top - T - h - .03, d * .8, rng.pick([0x7f6a4a, 0x8f7a56, 0x6e5a42]), rng.range(-.08, .08)); } z += d; } }
}
function makeVehicle(kind, variant) { const G = new Build(), M = { w: [], kind }; KINDS[kind](G, M, LOOK[kind][variant], variant); M.geo = G.build(); M.dirt = LOOK[kind][variant].d; return M; }

// ============================================================ movement
const _T = new M4(), _v = new V3(), _w = new V3(), _I = new M4(), _h0 = new V3(), _h1 = new V3();
/** out = parent, turned about point p (rest coordinates) */
function piv(out, parent, p, rx, ry = 0, rz = 0, dx = 0, dy = 0, dz = 0) { _T.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')); const e = _T.elements; _v.set(p[0], p[1], p[2]).applyMatrix4(_T); e[12] = p[0] + dx - _v.x; e[13] = p[1] + dy - _v.y; e[14] = p[2] + dz - _v.z; return parent ? out.multiplyMatrices(parent, _T) : out.copy(_T); }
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

function makeSkinned(geo, mat, n, r, cy, cz) {
  const bones = Array.from({ length: n }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), sk = new THREE.Skeleton(bones, bones.map(() => new M4())), m = new THREE.SkinnedMesh(geo, mat);
  m.bindMode = 'detached'; m.bind(sk, new M4()); m.boundingSphere = new THREE.Sphere(new V3(0, cy, cz), r); m.castShadow = m.receiveShadow = true; return { m, B: bones.map(b => b.matrixWorld), sk };
}

class Horse {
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
  dispose() { this.mesh.parent?.remove(this.mesh); }
}
/** matrix of a unit bar (along -y from the origin) that reaches from a to b */
function bar(M, a, b) { _v.subVectors(a, b); const l = _v.length() || 1; _v.divideScalar(l); _w.set(_v.z, 0, -_v.x).normalize(); const x = _w.x, z = _w.z, cx = _v.y * z, cy = _v.z * x - _v.x * z, cz = -_v.y * x; M.set(x, _v.x * l, -cx, a.x, 0, _v.y * l, -cy, a.y, z, _v.z * l, -cz, a.z, 0, 0, 0, 1); }

// ============================================================ the module
const BREED_OF = { hansom: 'light', brougham: 'light', cart: 'light', wagon: 'heavy', dray: 'heavy', horsecar: 'heavy', xdray: 'heavy' }, PAIR = { dray: .52, horsecar: .5, xdray: .52 }, FAR = 24;

class View {
  constructor(scene, M, key) {
    this.key = key; this.M = M; this.u = { glow: { value: new THREE.Vector2(1, 1) }, lan: { value: new THREE.Vector4(M.spill[0], M.spill[1], M.spill[2], M.spill[3]) }, dirt: { value: M.dirt }, clip: NOWHERE }; const s = makeSkinned(M.geo, vehicleMat(this.u), VB.N, 4.8, 1.4, 0); this.mesh = s.m; this.B = s.B; scene.add(s.m); this.horses = [null, null]; this.lamp = null; this.on = false;
  }
  start(v) { this.seed = v.seed % 61; this.acc = 0; this.v = v.v || 0; this.brk = 0; this.up = 1; this.sw = 0; this.swv = 0; }
  pose(dt, t, dist, v, brake, up, flick) {
    const B = this.B, M = this.M, s = this.seed, mv = clamp(v / 2, 0, 1); if (dt > 0) this.acc = damp(this.acc, clamp((v - this.v) / dt, -7, 3), 6, dt); this.v = v; this.brk = damp(this.brk, max(brake, clamp(-this.acc / 5, 0, 1)), 8, dt); this.up = up;
    const jolt = (noise(dist * 5.1, s) * .55 + noise(dist * 11.3, s * 2) * .45) * mv, a = this.acc, k = this.brk;
    piv(B[0], null, [0, .5, 0], jolt * .003, 0, noise(dist * 4.3, s * 3) * .006 * mv, 0, jolt * .009); piv(B[1], B[0], [0, .8, -1], a * -.0045 + noise(dist * 1.7, s) * .008 * mv, 0, noise(dist * 1.3, s * 4) * .014 * mv, 0, noise(dist * 2.3, s * 5) * .016 * mv);
    for (const w of [2, 3]) if (M.w[w]) { const [r, z] = M.w[w]; WP[1] = r; WP[2] = z; piv(B[w], B[0], WP, dist / r); }
    const slump = 1 - up, br = sin(t * 1.3 + s) * .012; piv(B[4], B[M.drv.stand ? 0 : 1], M.seat, slump * .3 + br - k * .24 + clamp(a, 0, 3) * .02 + noise(dist * 1.9, s) * .03 * mv, noise(t * .3, s) * .06 * up, noise(dist * 1.5, s * 6) * .035 * mv + slump * .1);
    piv(B[5], B[4], M.neck, slump * .55 - .04 * up + k * .16, up * (.3 * noise(t * .35, s * 2) * (1 - mv * .6)), slump * .22 + .04 * noise(t * .5, s)); const f = flick * sin(t * 16) * .22, w = noise(t * .8, s * 3) * .03; piv(B[6], B[4], M.shL, -k * .2 + w + f + slump * .22, 0, 0); piv(B[7], B[4], M.shR, -k * .26 - w + f + slump * .22, 0, 0);
    this.swv += (-this.sw * 34 - this.swv * 1.6 - a * .9 + jolt * 26 * mv) * min(dt, .05); this.sw = clamp(this.sw + this.swv * min(dt, .05), -.5, .5); piv(B[8], B[0], M.lan, this.sw, 0, noise(dist * 2.1 + t * .4, s) * .1 * (.25 + mv));
  }
  /** driver's hand (i: 0 left, 1 right) in vehicle coordinates */
  hand(i, out) { const h = this.M.hand[i]; return out.set(h[0], h[1], h[2]).applyMatrix4(this.B[i ? 7 : 6]); }
}
const WP = [0, 0, 0];

/** horse-drawn traffic. update() reads sim.vehicles and sim.dray; `lamps` = one moving lantern per visible vehicle */
export function createTraffic(scene) {
  const lamps = [], models = new Map(), free = new Map(), herd = [], views = new Map(), stable = { horses: null }, matH = horseMat(NOWHERE), matO = hullMat(NOWHERE), uEnd = { value: new V3(0, 0, 1e6) }, matHX = horseMat(uEnd), matOX = hullMat(uEnd); let level = null, frame = 0, uid = 0;
  const coats = () => stable.horses ??= makeHorses(), model = (kind, v) => { const k = kind + v; let m = models.get(k); if (!m) models.set(k, m = makeVehicle(kind, v)); return m; };
  function take(obj, kind, variant) {
    const key = kind + variant; let w = free.get(key)?.pop(); if (!w) { w = new View(scene, model(kind, variant), key); if (kind === 'xdray') w.u.clip = uEnd; if (kind === 'xdray') { w.mesh.material = vehicleMat(w.u); } } w.start(obj); w.kind = kind; const H = coats(), type = BREED_OF[kind], n = PAIR[kind] ? 2 : 1; w.n = n;
    for (let i = 0; i < n; i++) { const h = herd.pop() || new Horse(scene, matH, matO, H.light[0]), sd = (obj.seed || 1) + i * 7919, c = COAT_PICK[((obj.seed || 1) >>> 3) % COAT_PICK.length]; h.geometry(H[type][i && (obj.seed >>> 7) % 3 === 0 ? (c + 1) % 4 : c], BREED[type].hx); h.mesh.material = kind === 'xdray' ? matHX : matH; h.hull.material = kind === 'xdray' ? matOX : matO; h.reset(obj.dist || 0, sd % 9973); w.horses[i] = h; }
    w.lamp = { id: 'veh' + ++uid, kind: 'lantern', color: level.def.lamp, x: 0, y: 1, z: 0, intensity: 13.5, range: 8, flicker: .15, seed: (obj.seed || 1) % 100, shadow: false, on: 1, level: 1 }; w.on = true; w.mesh.visible = true; views.set(obj, w); return w;
  }
  function give(obj, w) { w.mesh.visible = false; w.on = false; for (let i = 0; i < w.n; i++) { const h = w.horses[i]; h.mesh.visible = false; herd.push(h); w.horses[i] = null; } if (!free.has(w.key)) free.set(w.key, []); free.get(w.key).push(w); views.delete(obj); }
  function show(w, dt, t, x, y, z, rot, dist, v, brake, up, flick, zoff, D) {
    w.seen = frame; w.mesh.position.set(x, y, z); w.mesh.rotation.y = rot; w.pose(dt, t, dist, v, brake, up, flick); const c = cos(rot), s = sin(rot), px = PAIR[w.kind] || 0;
    for (let i = 0; i < w.n; i++) { const h = w.horses[i], ox = w.n > 1 ? (i ? -px : px) : 0; h.mesh.visible = true; h.mesh.position.set(x + ox * c + zoff * s, y, z - ox * s + zoff * c); h.mesh.rotation.y = rot; for (let j = 0; j < 2; j++) { w.hand(j, h.hands[j]); h.hands[j].x -= ox; h.hands[j].z -= zoff; } h.pose(dt, t, dist, v, brake); }
    const L = w.lamp, M = w.M, q = D ? M.lampB : M.lamp; _w.set(q[0], q[1], q[2]).applyMatrix4(w.B[D ? 1 : w.kind === 'horsecar' ? 1 : 8]); L.x = x + _w.x * c + _w.z * s; L.y = y + _w.y; L.z = z - _w.x * s + _w.z * c; const lv = L.level; w.u.glow.value.set(lv, .15 + .85 * min(1, lv)); lamps.push(L);
  }
  function sweep() { for (const [o, w] of views) if (w.seen !== frame) give(o, w); }
  function clear() { for (const [o, w] of views) give(o, w); lamps.length = 0; level = null; }
  function enter(L) { level = L; coats(); for (const l of L.traffic || []) for (const k of l.kinds || []) for (let i = 0; i < 4; i++) model(k, i); }
  coats();
  return {
    lamps, clear, views,
    update(dt, t, sim) {
      if (sim.level !== level) { clear(); enter(sim.level); } frame++; lamps.length = 0; const c = sim.cat;
      for (const v of sim.vehicles) { const d = hypot(v.x - c.x, v.z - c.z); if (d > FAR) continue; const w = views.get(v) || take(v, v.kind, v.variant & 3), V = VEHICLES[v.kind]; show(w, dt, t, v.x, v.y ?? -.12, v.z, v.rot, v.dist, v.v, clamp(v.brake * 2, 0, 1), 1, 0, V.len / 2 - NOSE, false); w.d = d; w.lamp.on = v.lantern === false ? 0 : smooth(FAR, FAR - 4, d); }
      const D = sim.dray; if (D && D.state !== 'gone' && D.p) {
        const p = D.p, fx = sin(p.rot), fz = cos(p.rot), x = p.x + fx * D.off, z = p.z + fz * D.off, d = hypot(x - c.x, z - c.z), R = level.exitRoad, end = R ? max(R.x0 * fx, R.x1 * fx) + max(R.z0 * fz, R.z1 * fz) : p.x * fx + p.z * fz + 24; uEnd.value.set(fx, fz, end);
        if (d < FAR + 4) { D.seed ??= floor(abs(p.x * 31 + p.z * 17)) + 5; const w = views.get(D) || take(D, 'xdray', D.seed % 4), up = D.state === 'wait' ? 0 : D.state === 'mount' ? smooth(.1, .8, D.t) : 1, fl = D.state === 'mount' ? smooth(.6, .9, D.t) : D.state === 'go' ? 1 - smooth(.3, 1.2, D.off) : 0; show(w, dt, t, x, p.y || 0, z, p.rot, D.off, D.v || 0, 0, up, fl, 2.5 + 1.38, true); w.d = d; w.lamp.on = smooth(FAR + 4, FAR, d) * smooth(0, 2, end - (x * fx + z * fz)); } }
      sweep(); let a = null, b = null, da = 99, db = 99; for (const w of views.values()) { const d = w.d - (w.lamp.shadow ? .8 : 0); if (d < da) { b = a; db = da; a = w; da = d; } else if (d < db) { b = w; db = d; } } for (const w of views.values()) w.lamp.shadow = w === a || w === b;
    },
  };
}
const COAT_PICK = [0, 0, 1, 3, 2, 0, 3, 1, 2];
