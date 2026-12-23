// WATCHERS: tall, terribly thin, stooped figures. One skinned mesh each (shared geometry); the pose is a set of numbers that chases the pose of the current state, limbs are solved with two-bone IK.
import { THREE, clamp, damp, smooth, angDiff, TAU, RNG } from './shared.js';
import { darkMaterial, dress, Lofter } from './creatures_kit.js';

const { sin, cos, max, min, sqrt, floor, PI, atan2, hypot } = Math;
const PEL = 0, WAI = 1, CHE = 2, NEK = 3, HEA = 4, UA = [5, 9], FA = [6, 10], HA = [7, 11], FI = [8, 12], TH = [13, 15], SH = [14, 16], NB = 17;
const Y = [2.15, 2.6, 3.05, 3.55, 3.88, 4.35], SX = .25, SY = 3.44, HX = .13, A1 = 1, A2 = 1.04, L1 = 1.05, L2 = 1.1;

function model() {
  const L = new Lofter({ skinIndex: 4, skinWeight: 4, aHang: 4, aX: 2 }), r = new RNG(4101); // aHang: rag offset + place along it (-1 = not a rag); aX: x fraying, y eye 1/0
  const w = (a, k = 1, b = 0) => ({ skinIndex: [a, b, 0, 0], skinWeight: [k, 1 - k, 0, 0], aHang: [0, 0, 0, -1] }), R = (x, y, z, u, v, W, f = 0) => ({ p: [x, y, z], u, v, aX: [f, 0], ...W });
  L.tube([R(0, 2, 0, .01, .01, w(PEL)), R(0, 2.05, 0, .12, .1, w(PEL)), R(0, 2.2, 0, .165, .13, w(PEL)), R(0, 2.42, 0, .13, .105, w(PEL, .5, WAI)), R(0, 2.62, .01, .115, .1, w(WAI)), R(0, 2.86, .02, .15, .125, w(WAI, .5, CHE)), R(0, 3.1, .02, .175, .145, w(CHE)), R(0, 3.32, 0, .225, .16, w(CHE)), R(0, 3.47, -.02, .215, .135, w(CHE)), R(0, 3.57, -.02, .15, .115, w(CHE, .7, NEK)), R(0, 3.68, 0, .08, .08, w(NEK)), R(0, 3.86, 0, .07, .07, w(NEK, .5, HEA)), R(0, 3.95, 0, .02, .02, w(HEA))], 9);
  L.tube([R(0, 3.76, .1, .01, .01, w(HEA)), R(0, 3.82, .09, .07, .07, w(HEA)), R(0, 3.95, .06, .125, .14, w(HEA)), R(0, 4.1, .02, .165, .185, w(HEA)), R(0, 4.24, -.03, .155, .18, w(HEA)), R(0, 4.36, -.1, .1, .12, w(HEA)), R(0, 4.44, -.2, .05, .06, w(HEA)), R(0, 4.47, -.32, .008, .008, w(HEA))], 9);
  for (const s of [1, -1]) { const e = (y, u, z) => ({ p: [s * .08, 4.08 + y, z], u, v: u * .6, aX: [0, 1], ...w(HEA) }); L.tube([e(-.075, .006, .17), e(-.05, .04, .195), e(0, .056, .205), e(.05, .04, .185), e(.075, .006, .15)], 6); }
  const rag = (x, y, z, W, wx, wz, len, wd) => { // a torn strip hanging from a point of the body
    const n = 5, i0 = L.n, ox = -wz, oz = wx, ph = r.range(.7, 1.25); for (let k = 0; k <= n; k++) { const s = k / n, q = wd * [1, 1.12, .86 * ph, .74, .42, .02][k] * r.range(.85, 1.15), d = -len * s, j = r.range(-.03, .03) * s; for (const [a, b] of [[1, 0], [0, .035], [-1, 0], [0, -.035]]) L.v(x, y, z, { ...W, aHang: [wx * (a * q + j) + ox * b, d, wz * (a * q + j) + oz * b, s], aX: [s * s * .5, 0] }); if (k) for (let i = 0; i < 4; i++) { const m = (i + 1) % 4, A = i0 + k * 4 - 4, B = i0 + k * 4; L.I.push(A + i, B + i, A + m, A + m, B + i, B + m); } }
  };
  [1, -1].forEach((s, i) => {
    const x = s * SX, X = s * HX;
    L.tube([R(x - s * .06, 3.55, 0, .02, .02, w(CHE)), R(x, 3.51, 0, .085, .085, w(CHE, .5, UA[i])), R(x, 3.4, 0, .092, .092, w(UA[i])), R(x, 3.0, 0, .066, .062, w(UA[i])), R(x, 2.5, 0, .05, .05, w(UA[i])), R(x, SY - A1, 0, .066, .062, w(UA[i], .5, FA[i])), R(x, 2.3, 0, .055, .055, w(FA[i])), R(x, 1.85, 0, .046, .046, w(FA[i])), R(x, 1.48, 0, .04, .04, w(FA[i])), R(x, 1.4, 0, .05, .04, w(FA[i], .5, HA[i])), R(x, 1.3, 0, .085, .04, w(HA[i])), R(x, 1.2, 0, .085, .034, w(HA[i], .5, FI[i])), R(x, 1.15, 0, .02, .02, w(FI[i]))], 7);
    for (let f = 0; f < 4; f++) { const q = (f - 1.5) * .05, l = [.44, .56, .54, .4][f], W = w(FI[i]); L.tube([R(x + q, 1.26, 0, .012, .012, w(HA[i])), R(x + q * 1.1, 1.19, 0, .032, .03, w(HA[i], .4, FI[i])), R(x + q * 2, 1.18 - l * .45, .03, .029, .028, W), R(x + q * 3, 1.18 - l * .8, .02, .02, .02, W), R(x + q * 3.3, 1.18 - l, -.02, .004, .004, W)], 5); }
    L.tube([R(x - s * .06, 1.36, .01, .01, .01, w(HA[i])), R(x - s * .1, 1.28, .05, .028, .028, w(HA[i])), R(x - s * .13, 1.14, .1, .022, .022, w(HA[i])), R(x - s * .13, 1.02, .12, .004, .004, w(HA[i]))], 5);
    L.tube([R(X, 2.28, 0, .02, .02, w(PEL)), R(X, 2.17, 0, .1, .1, w(PEL, .5, TH[i])), R(X, 1.9, 0, .083, .083, w(TH[i])), R(X, 1.35, 0, .056, .056, w(TH[i])), R(X, 1.1, .01, .068, .07, w(TH[i], .5, SH[i])), R(X, .92, 0, .055, .055, w(SH[i])), R(X, .5, 0, .043, .043, w(SH[i]), .12), R(X, .14, 0, .04, .045, w(SH[i]), .26), R(X, .05, .07, .055, .05, w(SH[i]), .32), R(X, .03, .24, .04, .03, w(SH[i]), .42), R(X, .02, .42, .004, .004, w(SH[i]), .5)], 7);
    for (const [y, l] of [[3.3, .95], [3.1, .62], [2.88, .9], [2.66, .55], [2.42, .85]]) rag(x, y, r.range(-.03, .03), w(UA[i]), .94, .34 * r.pick([-1, 1]), l * r.range(.85, 1.2), r.range(.075, .125));
    for (const [y, l] of [[2.2, .6], [2.0, .82], [1.8, .46], [1.7, .62], [1.54, .34]]) rag(x, y, 0, w(FA[i]), .94, .34 * r.pick([-1, 1]), l * r.range(.85, 1.2), r.range(.07, .11));
  });
  for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + .3, c = cos(a), s = sin(a); rag(c * .19, 3.44, s * .15 - .01, w(CHE), -s, c, s > .2 ? r.range(.4, .7) : r.range(.85, 1.45), r.range(.1, .15)); }
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, c = cos(a), s = sin(a); rag(c * .165, 2.32, s * .13, w(PEL), -s, c, r.range(.6, 1.35), r.range(.08, .125)); }
  for (const x of [-.09, .02, .1]) rag(x, 4.26, -.18, w(HEA), 1, 0, r.range(.4, .7), .06);
  const g = L.build('aHang'); return g;
}

// ------------------------------------------------------------ poses
// h height of the hips, pz pelvis forward, pitch of pelvis, waist, chest, neck, head (from the vertical), sc size, l* / r* hand from the shoulder (x outward), ld* / rd* direction of hand and fingers (x outward), sp spread fingers, sr shoulders up,
// ey eyes, fs feet apart, fz one foot forward, ox oy oz where the elbows point
const K = ['h', 'pz', 'a0', 'a1', 'a2', 'a3', 'a4', 'sc', 'lx', 'ly', 'lz', 'rx', 'ry', 'rz', 'ldx', 'ldy', 'ldz', 'rdx', 'rdy', 'rdz', 'sp', 'sr', 'ey', 'fs', 'fz', 'ox', 'oy', 'oz'], N = K.length, ix = Object.fromEntries(K.map((k, i) => [k, i]));
const BASE = { h: 2.11, pz: -.05, a0: .03, a1: .1, a2: .3, a3: .8, a4: .3, sc: 1.06, lx: .05, ly: -2.01, lz: .16, rx: .07, ry: -1.97, rz: .3, ldx: 0, ldy: -1, ldz: .1, rdx: 0, rdy: -1, rdz: .15, sp: .75, sr: 0, ey: .62, fs: .13, fz: .1, ox: .12, oy: 0, oz: -1 };
const pose = (o, b = BASE) => { const q = { ...b, ...o }; return Object.assign(new Float32Array(K.map(k => q[k])), { q }); };
const LURK = pose({}), STALK = pose({ h: 1.94, a0: .12, a1: .3, a2: .56, a3: .98, a4: .3, lx: .12, ly: -1.62, lz: .82, rx: .12, ry: -1.82, rz: .5, ldy: -.8, ldz: .6, rdy: -.9, rdz: .5, ey: .8, sp: .9 }),
  RISE = pose({ h: 2.14, pz: .05, a0: -.1, a1: -.12, a2: -.02, a3: .3, a4: .1, sc: 1.13, lx: 1.72, ly: .55, lz: -.1, rx: 1.76, ry: .66, rz: -.1, ldx: 1, ldy: .5, ldz: .2, rdx: 1, rdy: .5, rdz: .2, sp: 1.7, sr: .12, ey: 1.3, fs: .27, fz: .05, ox: .1, oy: 1, oz: -.5 }),
  LEAN = pose({ h: 2.12, pz: -.12, a0: .14, a1: .3, a2: .46, a3: .95, a4: .85, lx: 1.7, ly: .42, lz: .42, rx: 1.66, ry: .72, rz: .3, ldx: .7, ldy: -.4, ldz: .8, rdx: .7, rdy: -.3, rdz: .8, ey: 1.65 }, RISE.q),
  WIND = pose({ h: 1.95, pz: .1, a0: .2, a1: .3, a2: .4, a3: .8, a4: .5, sc: 1.1, lx: .9, ly: -.9, lz: -.9, rx: .7, ry: 1.75, rz: -.1, ldx: .4, ldy: -.4, ldz: -1, rdx: .2, rdy: .8, rdz: .7, sp: 1.6, sr: .1, ey: 1.65, fz: .5 }),
  STRIKE = pose({ h: 1.62, pz: .2, a0: .4, a1: .72, a2: 1.0, a3: 1.15, a4: .6, sc: 1.1, lx: .9, ly: -.3, lz: -1.4, rx: -.15, ry: -1.35, rz: 1.62, ldx: .3, ldy: .2, ldz: -1, rdx: -.3, rdy: -.75, rdz: .7, sp: 1.6, ey: 1.5, fz: .75 }),
  COVER = pose({ h: 1.5, pz: -.15, a0: .3, a1: .62, a2: 1.05, a3: 1.35, a4: 1.35, sc: .97, lx: -.22, ly: .12, lz: .8, rx: -.26, ry: .2, rz: .72, ldx: -.75, ldy: .8, ldz: -.1, rdx: -.75, rdy: .8, rdz: -.2, sp: 1.2, sr: .1, ey: .3, fs: .12, ox: .75, oy: -1, oz: .3 }),
  GONE = pose({ h: 2.12, a0: 0, a1: .02, a2: .1, a3: .2, a4: -.2, sc: 1.08, lx: .75, ly: -1.6, lz: .3, rx: .85, ry: -1.5, rz: .2, ldx: .4, ldy: -.6, ldz: .2, rdx: .4, rdy: -.6, rdz: .2, sp: 1.4, ey: .5 });

const PARS = `attribute vec4 aHang; attribute vec2 aX; uniform vec4 uW; uniform vec3 uDrag; // uW: dissolve, eyes, seed, coming apart\n`;
const AFTER = `
  float cL = -aHang.y; if (aHang.w >= 0.) { vec3 o = aHang.xyz; float ph = uW.z+position.x*7.+position.y*5.;
    o.x += cL*(.07*sin(uTime*.9+ph)+.045*sin(uTime*1.9+ph*1.7+cL*4.)); o.z += cL*.06*sin(uTime*1.1+ph*1.3+cL*3.); o += uDrag*cL*(.45+cL); transformed += o; transformed.y = max(transformed.y,.015+.03*fract(ph)); }
  if (aX.y < .5) transformed += uW.w*uW.w*(vec3(cn3(position*1.6+uW.z)-.5, .35+.5*cn3(position*2.1+3.), cn3(position*1.6+11.)-.5))*vec3(1.1,.9,1.1);
  vNp = position*1.15+aHang.xyz*vec3(2.4,.7,2.4)+uW.z; vCr = vec3(uW.x+aX.x*(1.-uW.x), aX.y > .5 ? uW.y : -1., aHang.w >= 0. ? .8 : 1.);`;

const M = new Float32Array(16); let ex = 0, ey = 0, ez = 0;
/** where the middle joint goes: chain a -> target (pulled in when it is out of reach) with lengths p, q, bending toward o */
function ik(ax, ay, az, t, p, q, ox, oy, oz) {
  let dx = t[0] - ax, dy = t[1] - ay, dz = t[2] - az, d = hypot(dx, dy, dz) || 1e-4; const m = (p + q) * .998; dx /= d; dy /= d; dz /= d; if (d > m) { d = m; t[0] = ax + dx * d; t[1] = ay + dy * d; t[2] = az + dz * d; } d = max(d, .25);
  const k = ox * dx + oy * dy + oz * dz; ox -= dx * k; oy -= dy * k; oz -= dz * k; const l = hypot(ox, oy, oz) || 1, c = clamp((p * p + d * d - q * q) / (2 * p * d), -1, 1), s = p * sqrt(1 - c * c) / l; ex = ax + dx * p * c + ox * s; ey = ay + dy * p * c + oy * s; ez = az + dz * p * c + oz * s;
}

export function createWatchers(scene, shreds, max_ = 5) {
  const geo = model(), pool = [], T = [0, 0, 0], S3 = [0, 0, 0], J = new Float32Array(18), inv = Array.from({ length: NB }, () => new THREE.Matrix4()), sphere = new THREE.Sphere(new THREE.Vector3(0, 2.1, 0), 3.3);
  for (let i = 0; i < max_; i++) {
    const U = { uW: { value: new THREE.Vector4(1.02, 0, 0, 0) }, uDrag: { value: new THREE.Vector3() } }, m = darkMaterial(U, { key: 'watch', cutaway: 0, rim: .3, power: 2.3, pars: PARS, skinNormal: 'if (aHang.w >= 0.) objectNormal = normal;', viewNormal: 'if (aHang.w >= 0.) transformedNormal = normalize(mix(normalize(transformedNormal),vec3(0.,.22,.97),.68));', after: AFTER });
    const bones = inv.map(() => new THREE.Bone()), mesh = dress(new THREE.SkinnedMesh(geo, m.mat), m); mesh.bindMode = 'detached'; mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); mesh.boundingSphere = sphere; mesh.visible = false; scene.add(mesh);
    pool.push({ mesh, U, bones, w: null, P: new Float32Array(N), f: 0, y: 0, hy: 0, st: '', shed: 0, px: 0, pz: 0, vx: 0, vz: 0, s: 0, mv: 0, sw: 0, yaw: 0, awx: 0, awz: 0 });
  }
  /** bone b: its joint was at (0x, 0y, 0) and points along +y or -y (sg) at rest; now it is at x,y,z and points along d */
  function bone(a, b, x0, y0, sg, x, y, z, dx, dy, dz, yaw = 0, sx = 1) {
    const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const vx = sg * dz, vz = -sg * dx, c = max(-.98, sg * dy), k = 1 / (1 + c); let a0 = vx * vx * k + c, a1 = vz, a2 = vx * vz * k, c0 = a2, c1 = vx, c2 = vz * vz * k + c; const b0 = -vz, b1 = c, b2 = vx; c1 = -vx;
    if (yaw) { const C = cos(yaw), S = sin(yaw), p = a0, q = a1, r = a2; a0 = p * C - c0 * S; a1 = q * C - c1 * S; a2 = r * C - c2 * S; c0 = p * S + c0 * C; c1 = q * S + c1 * C; c2 = r * S + c2 * C; }
    a0 *= sx; a1 *= sx; a2 *= sx; const e = a.bones[b].matrixWorld.elements; e[0] = a0; e[1] = a1; e[2] = a2; e[4] = b0; e[5] = b1; e[6] = b2; e[8] = c0; e[9] = c1; e[10] = c2; e[12] = x - a0 * x0 - b0 * y0; e[13] = y - a1 * x0 - b1 * y0; e[14] = z - a2 * x0 - b2 * y0; return e;
  }
  const at = (e, x, y, z, o) => { o[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; o[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; o[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; return o; };
  function solve(a, w, t) {
    const P = a.P, s = a.s, sg = s % 2 < 1 ? 1 : -1, mv = a.mv, S = w.state === 'recoil' ? 3.3 : 2.7, ph = w.gait / S, calm = 1 - mv, tr = w.state === 'warn' ? sin(t * 31 + s) * .012 * smooth(.2, .8, w.t) : w.state === 'recoil' ? sin(t * 37) * .014 : 0;
    // hips: the long leg carries, the other one drags
    const c2 = cos(ph * TAU), hyp = -.1 * mv * (.5 + .5 * cos(ph * TAU * 2 + .6)) - .06 * mv * max(0, c2), hx = .07 * mv * sin(ph * TAU) + .025 * calm * sin(t * .37 + s), px = hx, py = P[0] + hyp, pz = P[1];
    let roll = -.06 * mv * sin(ph * TAU) + .022 * calm * sin(t * .41 + s * 2) + .05 * sg + a.awx * .42 * a.sw, x = px, y = py, z = pz; const lean = a.awz * .3 * a.sw, sway = .014 * sin(t * .53 + s * 3), yw = a.yaw;
    J[0] = x; J[1] = y; J[2] = z; let eC = null; const e0 = bone(a, PEL, 0, Y[0], 1, x, y, z, sin(roll * .4) * cos(P[2]), cos(P[2]), sin(P[2] + lean * .5), .06 * mv * c2), hL = at(e0, HX, Y[0], 0, T), hlx = hL[0], hly = hL[1], hlz = hL[2], hR = at(e0, -HX, Y[0], 0, T), hrx = hR[0], hry = hR[1], hrz = hR[2];
    for (let k = 0; k < 5; k++) {
      const p = P[2 + k] + lean * (k + 1) * .5 + sway * (k + 1) + (k < 3 ? tr : -tr * 2), q = roll * (.5 + .5 * k) + (k > 2 ? -roll * .9 + .1 * sg * (k - 2) : 0), len = Y[k + 1] - Y[k]; let dx = sin(q) * cos(p), dy = cos(p) * cos(q), dz = sin(p); const y1 = k === 2 ? yw * .22 : k === 3 ? yw * .45 : k === 4 ? yw * .9 : 0;
      if (k > 2) { const C = cos(y1), Q = sin(y1), u = dx * C + dz * Q; dz = -dx * Q + dz * C; dx = u; } if (k) { const e = bone(a, k, 0, Y[k], 1, x, y, z, dx, dy, dz, y1 + (k === 2 ? -.07 * mv * c2 : 0)); if (k === 2) eC = e; } x += dx * len; y += dy * len; z += dz * len; J[k * 3 + 3] = x; J[k * 3 + 4] = y; J[k * 3 + 5] = z;
    }
    // arms
    for (let i = 0; i < 2; i++) {
      const o = i ? -1 : 1, b = i ? 11 : 8, d = i ? 17 : 14; at(eC, o * SX, SY, 0, S3); const sx = S3[0], sy = S3[1] + P[ix.sr] + .04 * o * sg, sz = S3[2], k = mv * (w.state === 'recoil' ? .2 : 1), sn = sin(ph * TAU + (i ? 0 : PI) + .5);
      T[0] = sx + o * P[b] + .012 * sin(t * .6 + i * 2 + s); T[1] = sy + P[b + 1] + .05 * k * sn + tr; T[2] = sz + P[b + 2] + .3 * k * sn + .02 * sin(t * .47 + i + s); ik(sx, sy, sz, T, A1, A2, o * P[ix.ox], P[ix.oy], P[ix.oz]);
      const fx = T[0] - ex, fy = T[1] - ey, fz = T[2] - ez; bone(a, UA[i], o * SX, SY, -1, sx, sy, sz, ex - sx, ey - sy, ez - sz); bone(a, FA[i], o * SX, SY - A1, -1, ex, ey, ez, fx, fy, fz);
      const q = i ? 1 : 0, wv = .16 * sin(t * (w.state === 'warn' ? 9 : .8) + i * 2 + s) * (w.state === 'warn' ? .8 : .5); let ux = o * P[d], uy = P[d + 1], uz = P[d + 2]; const hx = fx / A2 * .6 + ux * .5, hy = fy / A2 * .6 + uy * .5, hz = fz / A2 * .6 + uz * .5, hl = hypot(hx, hy, hz) || 1; bone(a, HA[i], o * SX, SY - A1 - A2, -1, T[0], T[1], T[2], hx, hy, hz); const L = .2 / hl;
      bone(a, FI[i], o * SX, SY - A1 - A2 - .2, -1, T[0] + hx * L, T[1] + hy * L, T[2] + hz * L, hx / hl * .5 + ux, hy / hl * .5 + uy + wv, hz / hl * .5 + uz, 0, P[ix.sp] * (1 + .06 * q));
    }
    // legs
    for (let i = 0; i < 2; i++) {
      const o = i ? -1 : 1, u0 = ph + (i ? .43 : 0), u = u0 - floor(u0), st = .6, A = S * st / 2, slow = i === (sg > 0 ? 0 : 1); let fz, fy = 0; if (u < st) fz = A - 2 * A * (u / st); else { const q = (u - st) / (1 - st); fz = -A + 2 * A * (q * q * (3 - 2 * q)); fy = (slow ? .16 : .4) * sin(q * PI); }
      const sx = i ? hrx : hlx, sy = i ? hry : hly, sz = i ? hrz : hlz, z0 = P[ix.fz] * o * sg - .04; T[0] = o * P[ix.fs] * (1 - .35 * mv) + sx * .15; T[1] = fy * mv + .02; T[2] = z0 + (fz - z0) * mv * .92; ik(sx, sy, sz, T, L1, L2, o * .25, .1, 1);
      bone(a, TH[i], o * HX, Y[0], -1, sx, sy, sz, ex - sx, ey - sy, ez - sz); bone(a, SH[i], o * HX, Y[0] - L1, -1, ex, ey, ez, T[0] - ex, T[1] - ey, T[2] - ez);
    }
  }
  function shed(a, w, q, ux, uz, n, sp, up) { const r = shreds.r; for (let i = 0; i < n; i++) { const y = r.range(.3, 3.9), o = r.range(0, TAU), g = r.range(.05, .4); shreds.add(w.x + sin(o) * g, a.y + y * q * (w.state === 'recoil' ? .7 : 1), w.z + cos(o) * g, ux * sp * r.range(.3, 1.3) + sin(o) * .5, up * r.range(.2, 1), uz * sp * r.range(.3, 1.3) + cos(o) * .5, r.range(.22, .55), r.range(.8, 2.1), r.range(.1, .7)); } }
  function one(a, w, dt, t, sim) {
    const m = sim.man, L = sim.level, h = L.hAt(w.x, w.z), gy = h > -50 ? h : L.bands?.[w.band]?.y ?? w.y, first = a.w !== w, dx = m.x - w.x, dz = m.z - w.z, d = hypot(dx, dz), st = w.state, v = dt > 0 && !first ? hypot(w.x - a.px, w.z - a.pz) / dt : 0;
    if (first) { a.w = w; a.f = w.face; a.y = gy; a.hy = 0; a.s = (w.seed || 0) % 97 * .61; a.P.set(LURK); a.mv = 0; a.sw = 0; a.vx = a.vz = 0; a.yaw = 0; a.shed = 1; a.ap = 0; a.px = w.x; a.pz = w.z; a.eb = 1; }
    if (a.st !== st || first) { if (st === 'gone' && w.alpha > .3) a.burst = 1; if (st === 'recoil') a.burst = .35; a.st = st; }
    a.f += angDiff(a.f, w.face) * (1 - Math.exp(-14 * dt)); a.y = damp(a.y, gy, 12, dt); a.mv = damp(a.mv, smooth(.15, 1.1, v), 7, dt);
    const near = smooth(R1, R0, d), A = st === 'stalk' ? STALK : st === 'warn' ? (w.t < .5 ? RISE : LEAN) : st === 'lunge' ? (d > 2.6 && w.t < .75 && !(w.t > 9) ? WIND : STRIKE) : st === 'recoil' ? COVER : st === 'gone' ? GONE : LURK, k = 1 - Math.exp(-dt * (st === 'warn' ? (w.t < .5 ? 10 : 7) : st === 'lunge' ? (A === WIND ? 17 : 24) : st === 'recoil' ? (w.t < .16 && a.P[ix.lz] > 1.3 ? 6 : 13) : st === 'gone' ? 2.5 : 3.2)); for (let i = 0; i < N; i++) a.P[i] += (A[i] - a.P[i]) * k;
    const yaw = st === 'recoil' || st === 'gone' ? 0 : clamp(angDiff(a.f, atan2(dx, dz)), -1.35, 1.35) * near; a.yaw = damp(a.yaw, yaw, st === 'lurk' ? 2.2 : 6, dt);
    a.sw = damp(a.sw, st === 'recoil' ? 1 : 0, 8, dt); { const l = d || 1, wx = -dx / l, wz = -dz / l, C = cos(a.f), S = sin(a.f); a.awx = wx * C - wz * S; a.awz = wx * S + wz * C; }
    // rags lag behind the movement
    { const C = cos(a.f), S = sin(a.f), wx = dt > 0 ? (w.x - a.px) / dt : 0, wz = dt > 0 ? (w.z - a.pz) / dt : 0; a.vx = damp(a.vx, wx, 5, dt); a.vz = damp(a.vz, wz, 5, dt); a.U.uDrag.value.set(-(a.vx * C - a.vz * S) * .1, min(.3, hypot(a.vx, a.vz) * .03), -(a.vx * S + a.vz * C) * .1); } a.px = w.x; a.pz = w.z;
    solve(a, w, t);
    const q = a.P[7] * (.95 + .1 * (a.s % 1)), al = clamp(w.alpha, 0, 1), u = a.U.uW.value; a.ap = st === 'gone' ? min(1, a.ap + dt * .8) : 0; const bl = (t * .23 + a.s) % 1; u.x = st === 'gone' ? min(1.02, .12 + (1 - al) * 1.15) : al > .985 ? 0 : (1 - smooth(0, 1, al)) * 1.02; u.y = a.P[ix.ey] * smooth(.02, .35, al) * (st === 'gone' ? al : 1) * (bl > .985 || bl > .93 && bl < .945 ? .1 : 1); u.z = a.s; u.w = a.ap;
    a.mesh.position.set(w.x, a.y, w.z); a.mesh.rotation.y = a.f; a.mesh.scale.setScalar(q); a.mesh.visible = al > .015 && d < 32;
    // shreds
    if (a.mesh.visible) { if (a.burst) { shed(a, w, q, -dx / (d || 1), -dz / (d || 1), a.burst === 1 ? 20 : 9, a.burst === 1 ? .7 : 2.2, .8); a.burst = 0; } a.shed -= dt * (st === 'gone' ? 26 * al : st === 'recoil' ? 9 : st === 'stalk' ? 1.6 : al < .9 ? 5 : .5); if (a.shed < 0) { a.shed = shreds.r.range(.6, 1.4); shed(a, w, q, -dx / (d || 1), -dz / (d || 1), 1, st === 'recoil' ? 1.6 : .2, .4); } }
  }
  const R0 = 13, R1 = 17;
  return {
    pool, geo,
    update(dt, t, sim, gloom) {
      for (const a of pool) if (a.w && (!sim.watchers.includes(a.w) || a.w.alpha <= .01 || hypot(a.w.x - sim.man.x, a.w.z - sim.man.z) > 33)) { a.w = null; a.mesh.visible = false; }
      for (const w of sim.watchers) { let a = null, f = null; if (w.alpha <= .01 || hypot(w.x - sim.man.x, w.z - sim.man.z) > 32) continue; for (const q of pool) if (q.w === w) a = q; else if (!q.w) f ||= q; a ||= f; if (!a) continue; one(a, w, dt, t, sim); const k = clamp(w.alpha, 0, 1); gloom.add(w.x, a.y, w.z, 1.25, 1.25, a.f, .72 * k, a.s, .05); }
    },
    clear() { for (const a of pool) { a.w = null; a.mesh.visible = false; } },
  };
}
