// The cat's body: rest skeleton, one seamless skin (polygonised from soft-blended volumes), weights, coat and eye shader.
import { THREE, patchMaterial, addOutline, clamp, smooth } from './shared.js';
const { sin, cos, abs, max, min, hypot, sqrt, exp, PI } = Math, V3 = THREE.Vector3;

// ---- bones -----------------------------------------------------------------------------------------------------------
export const PEL = 0, LU1 = 1, LU2 = 2, THO = 3, CHE = 4, NK1 = 5, NK2 = 6, HEAD = 7, JAW = 8, EARL = 9, EARR = 10, LEG = [11, 16, 21, 25], TAIL = 29, NT = 9, NB = 38;
// front leg: scapula, upper arm, forearm, wrist-to-paw, toes; hind leg: thigh, shank, hock-to-paw, toes. Order of legs: FL FR HL HR
const v = (x, y, z) => new V3(x, y, z);
/** rest joints. Feet on y = 0, front +z, left +x. Legs are given for the left side */
export const R = {
  pel: v(0, .515, -.30), l1: v(0, .525, -.16), l2: v(0, .53, -.06), th: v(0, .525, .04), che: v(0, .515, .14), n1: v(0, .545, .25), n2: v(0, .63, .325), head: v(0, .705, .375), nose: v(0, .70, .575), jaw: v(0, .688, .435), chin: v(0, .668, .55),
  ear: v(.056, .785, .405), earT: v(.092, .906, .390),
  F: [v(.045, .605, .155), v(.074, .455, .245), v(.080, .315, .150), v(.068, .118, .180), v(.066, .028, .205), v(.066, .024, .255)],
  H: [v(.062, .50, -.285), v(.085, .335, -.185), v(.074, .150, -.372), v(.070, .028, -.298), v(.070, .024, -.245)],
  tail: v(0, .575, -.395), TS: .095,
};
const mir = p => v(-p.x, p.y, p.z), X = v(1, 0, 0), EARF = v(.42, .02, .9).normalize();
/** rest bones: [start, end, side vector] */
export const REST = (() => {
  const b = [], S = [R.pel, R.l1, R.l2, R.th, R.che, null, null]; for (let i = 0; i < 4; i++) b[i] = [S[i], S[i + 1], X]; b[CHE] = [R.che, R.n1, X]; b[NK1] = [R.n1, R.n2, X]; b[NK2] = [R.n2, R.head, X]; b[HEAD] = [R.head, R.nose, X]; b[JAW] = [R.jaw, R.chin, X];
  for (const s of [0, 1]) { const A = s ? mir(R.ear) : R.ear, B = s ? mir(R.earT) : R.earT, f = s ? mir(EARF) : EARF; b[EARL + s] = [A, B, v(0, 0, 0).crossVectors(f, v(0, 0, 0).subVectors(B, A)).normalize().negate()]; }
  LEG.forEach((o, l) => { const J = l < 2 ? R.F : R.H; for (let k = 0; k < J.length - 1; k++) b[o + k] = l & 1 ? [mir(J[k]), mir(J[k + 1]), X] : [J[k], J[k + 1], X]; });
  for (let i = 0; i < NT; i++) b[TAIL + i] = [v(0, R.tail.y, R.tail.z - i * R.TS), v(0, R.tail.y, R.tail.z - (i + 1) * R.TS), X]; return b;
})();

// ---- volumes: [bone (left side), type, ...]; ellipsoid c,r ; cone a,b,ra,rb,(flattening in x) -----------------------------
const E = (b, x, y, z, a, h, c) => ({ b, e: 1, x, y, z, a, h, c }), K = (b, A, B, ra, rb, fx = 1) => ({ b, A, B, ra, rb, fx, dx: B.x - A.x, dy: B.y - A.y, dz: B.z - A.z, l2: A.distanceToSquared(B) });
const [fl, , hl] = LEG, F = R.F, H = R.H;
const VOL = [
  // trunk: rounded rump, narrow loin with a tucked belly, deep chest, prow of the breastbone
  E(PEL, 0, .505, -.300, .090, .104, .128), E(LU1, 0, .530, -.165, .076, .082, .11), E(LU2, 0, .518, -.055, .080, .096, .11), E(THO, 0, .500, .070, .088, .117, .13), E(CHE, 0, .487, .175, .086, .124, .105), E(CHE, 0, .470, .262, .056, .074, .052),
  K(NK1, v(0, .550, .24), v(0, .635, .325), .080, .070), K(NK2, v(0, .635, .325), v(0, .712, .392), .070, .066), 
  // head: round skull, wide cheeks, short muzzle with whisker pads, straight little nose bridge
  E(HEAD, 0, .742, .418, .090, .078, .092), E(HEAD, .048, .712, .440, .048, .046, .055), K(HEAD, v(0, .752, .475), v(0, .717, .560), .030, .017), E(HEAD, 0, .698, .512, .040, .032, .050), E(HEAD, .0185, .693, .541, .0245, .0225, .026),
  // front leg
  K(fl, v(.046, .582, .165), v(.070, .478, .232), .042, .050, .82), K(fl + 1, F[1], F[2], .050, .039), K(fl + 2, F[2], F[3], .0385, .0285), K(fl + 3, F[3], F[4], .0290, .0305), E(fl + 4, .066, .030, .224, .037, .030, .045),
  // hind leg
  K(hl, v(.054, .478, -.290), v(.080, .350, -.205), .088, .061, .78), K(hl + 1, H[1], H[2], .050, .0245), K(hl + 2, H[2], H[3], .0265, .028), E(hl + 3, .070, .030, -.276, .037, .030, .047),
];
for (let i = 0; i < NT; i++) VOL.push(K(TAIL + i, REST[TAIL + i][0], REST[TAIL + i][1], .0375 - i * .0012, .0375 - (i + 1) * .0012));
const dist = (q, x, y, z) => {
  if (q.e) { const X = (x - q.x) / q.a, Y = (y - q.y) / q.h, Z = (z - q.z) / q.c, k0 = sqrt(X * X + Y * Y + Z * Z), k1 = hypot(X / q.a, Y / q.h, Z / q.c); return k1 < 1e-6 ? -min(q.a, q.h, q.c) : k0 * (k0 - 1) / k1; }
  const px = x - q.A.x, py = y - q.A.y, pz = z - q.A.z, t = clamp((px * q.dx + py * q.dy + pz * q.dz) / q.l2, 0, 1); return hypot((px - q.dx * t) / q.fx, py - q.dy * t, pz - q.dz * t) * (q.fx < 1 ? .5 + .5 * q.fx : 1) - (q.ra + (q.rb - q.ra) * t);
};
const smn = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
/** blend radius: big in the trunk, small at the limbs and in the face so that details stay crisp */
const blend = b => b <= NK2 ? .055 : b === HEAD ? .026 : b >= TAIL ? .035 : b === fl || b === hl ? .045 : b === fl + 1 ? .036 : .022;
const sdf = (x, y, z) => { x = abs(x); let d = 9; for (const q of VOL) d = smn(d, dist(q, x, y, z), blend(q.b)); return d; };
/** the four bones that move a point */
function weigh(x, y, z, only) {
  const s = x < 0, w = weigh.w ||= new Float32Array(NB); w.fill(0); let lo = 9; const D = weigh.d ||= []; const ax = abs(x); VOL.forEach((q, i) => { D[i] = dist(q, ax, y, z); lo = min(lo, D[i]); });
  VOL.forEach((q, i) => { let b = q.b; const k = exp(-(D[i] - lo) / (b < HEAD || b === fl || b === hl ? .024 : b === HEAD ? .017 : .013)); if (b >= fl && b < TAIL && s) b += b < hl ? 5 : 4; w[b] += k; });
  const r = []; let t = 0; for (let n = 0; n < 4; n++) { let j = 0; for (let i = 1; i < NB; i++) if (w[i] > w[j]) j = i; r.push(j, w[j]); t += w[j]; w[j] = 0; } for (let n = 0; n < 4; n++) r[n * 2 + 1] /= t; return r;
}

// ---- mesh ------------------------------------------------------------------------------------------------------------
class Skin {
  constructor() { this.P = []; this.N = []; this.C = []; this.SI = []; this.SW = []; this.F = []; this.Y = []; this.I = []; }
  /** w: [bone,weight,...] or a bone; fur: stripe coordinate, stripe strength, white, dark; eye: u,v,_,1 | kind of a plain part 0,0,0,2 */
  vert(p, n, c, w, fur = [0, 0, 0, 0], eye = [0, 0, 0, 0]) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c[0], c[1], c[2]); if (typeof w === 'number') w = [w, 1, 0, 0, 0, 0, 0, 0]; this.SI.push(w[0], w[2], w[4], w[6]); this.SW.push(w[1], w[3], w[5], w[7]); this.F.push(...fur); this.Y.push(...eye); return this.P.length / 3 - 1; }
  add(g, bone, col, eye = [0, 0, 0, 2], fur) { const c = new THREE.Color(col), p = g.attributes.position, n = g.attributes.normal, o = this.P.length / 3; for (let i = 0; i < p.count; i++) this.vert([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], [c.r, c.g, c.b], bone, fur, eye); for (const i of g.index.array) this.I.push(i + o); }
  build() { const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); A('position', this.P, 3); A('normal', this.N, 3); A('color', this.C, 3); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4)); A('skinWeight', this.SW, 4); A('aFur', this.F, 4); A('aEye', this.Y, 4); g.setIndex(this.I); return g; }
}
const axis = (...s) => { const a = [s[0]]; for (let i = 1; i < s.length; i += 2) { const n = Math.round((s[i + 1] - a.at(-1)) / s[i]), o = a.at(-1); for (let k = 1; k <= n; k++) a.push(o + (s[i + 1] - o) * k / n); } return a; };
const mix3 = (w, f) => { let r = 0; for (let i = 0; i < 8; i += 2) r += w[i + 1] * f(w[i]); return r; };
const bell4 = m => clamp(m * (1 - m) * 5, 0, 1);
/** coat drawing of a rest position: [stripe coordinate, stripe strength, white 0..1 (edge at .5), dark] */
function coat(x, y, z, w) {
  const ax = abs(x), leg = b => b >= fl && b < TAIL, front = b => b < hl, k = b => leg(b) ? (front(b) ? (b - fl) % 5 : (b - hl) % 4) : -1;
  const s = mix3(w, b => b >= TAIL ? (z - R.tail.z) * 10.4 - 4.09 : b === HEAD || b === JAW ? (y > .755 ? ax * 27 + .28 : (ax * 9 - y * 16 + 13.1)) : leg(b) && k(b) > 0 ? y * 8.6 : (z + (y - .5) * (z < -.15 ? -.55 : .22)) * 9.6 + .1);
  const st = mix3(w, b => b >= TAIL ? 1 : b === HEAD ? (z > .5 ? 0 : .8) : b === JAW ? 0 : leg(b) ? (k(b) > 1 ? .75 : .95) : b >= NK1 ? .55 : 1) * smooth(.36, .44, y + (w[0] >= fl ? .4 : 0)) * (1 - .95 * bell4(mix3(w, b => leg(b) && k(b) > 0 ? 1 : 0)));
  let wh = mix3(w, b => {
    if (b >= TAIL) return smooth(.655, .765, R.tail.z - z);                                            // tail tip
    if (b === HEAD) return max(smooth(.075, .01, ax * .9 + max(0, .47 - z) * 1.0 + max(0, y - .712) * 1.45) , smooth(.725, .675, y) * smooth(.36, .46, z)); // muzzle, narrow blaze, chin
    if (b === JAW) return 1; if (b === NK1 || b === NK2) return smooth(.0, .09, (z - .30) - (y - .60) * 1.05 - ax * .35 + .01);
    if (leg(b)) return k(b) === 0 ? 0 : front(b) ? smooth(.215, .12, y) : smooth(.150, .065, y);       // socks
    return max(smooth(.02, .15, (z - .12) - (y - .43) * 1.0 - ax * .75), smooth(.435, .385, y + ax * .35));                      // bib and belly
  });
  const dk = mix3(w, b => b >= TAIL ? .35 : b < NK2 ? smooth(.035, .0, ax) * smooth(.55, .6, y) : 0); return [s, st, wh, dk];
}
let cache = null, wcache = null;
export function catGeometry() {
  if (cache) return cache; const S = new Skin();
  // surface nets on a graded grid: fine in the head, coarse along the tail
  const xs = axis(-.17, .024, -.05, .0167, .05, .024, .17), ys = axis(-.03, .023, .08, .038, .36, .034, .60, .0215, .86), zs = axis(-1.32, .055, -.5, .033, -.40, .032, .27, .0215, .62), nx = xs.length, ny = ys.length, nz = zs.length, D = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[at(i, j, k)] = i > nx - 1 - i ? D[at(nx - 1 - i, j, k)] : sdf(xs[i], ys[j], zs[k]);
  const ED = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, x = 0, y = 0, z = 0; for (const e of ED) { const a = D[at(i + e[0], j + e[1], k + e[2])], b = D[at(i + e[3], j + e[4], k + e[5])]; if (a < 0 === b < 0) continue; const t = a / (a - b), L = (q, o, c0, c1) => q[o + c0] + (q[o + c1] - q[o + c0]) * t; x += L(xs, i, e[0], e[3]); y += L(ys, j, e[1], e[4]); z += L(zs, k, e[2], e[5]); n++; }
    if (!n) continue; x /= n; y /= n; z /= n; const h = .004; let gx, gy, gz;
    for (let q = 0; q < 3; q++) { const d = sdf(x, y, z); gx = sdf(x + h, y, z) - sdf(x - h, y, z); gy = sdf(x, y + h, z) - sdf(x, y - h, z); gz = sdf(x, y, z + h) - sdf(x, y, z - h); const l = hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; if (q < 2) { const m = clamp(d / (l / (2 * h)), -.012, .012); x -= gx * m; y -= gy * m; z -= gz * m; } }
    const w = weigh(x, y, z), ao = clamp(.80 + .22 * gy, .5, 1.02) * (y < .42 && y > .2 && abs(x) < .05 ? .8 : 1); id[at(i, j, k)] = S.vert([x, y, z], [gx, gy, gz], [ao, ao, ao], w, coat(x, y, z, w));
  }
  const quad = (a, b, c, d, f) => { if (min(a, b, c, d) < 0) return; const P = S.P, l = (p, q) => (P[p * 3] - P[q * 3]) ** 2 + (P[p * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[p * 3 + 2] - P[q * 3 + 2]) ** 2; const T = l(a, c) < l(b, d) ? [a, b, c, a, c, d] : [b, c, d, b, d, a]; if (f) T.reverse(); S.I.push(...T); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = D[at(i, j, k)] < 0; if (a !== D[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== D[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a); if (a !== D[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  const ell = (x, y, z, a, h, c, ws = 10, hs = 7) => new THREE.SphereGeometry(1, ws, hs).scale(a, h, c).translate(x, y, z);
  // ears: thin curved triangles, hollow in front
  for (const s of [0, 1]) {
    const [A, B, W] = REST[EARL + s], up = new V3().subVectors(B, A), len = up.length(), fr = new V3().crossVectors(up, W).normalize(); if (fr.z < 0) fr.negate(); const g = [], rows = 6, ring = 12, o = S.P.length / 3, inner = new THREE.Color(0xb98a78), p = new V3();
    for (let r = 0; r <= rows; r++) { const h = r / rows, hw = .059 * (1 - h) ** .78 * (r ? 1 : .72) + .005, dp = .027 * (1 - h) + .006, y = h * 1.12 - .12; for (let i = 0; i < ring; i++) { const a = i / ring * 2 * PI, c = cos(a), q = sin(a), f = q > 0 ? .30 - .70 * (1 - c * c) * (1 - h) : 1; p.copy(A).addScaledVector(up, y).addScaledVector(W, c * hw * (s ? -1 : 1)).addScaledVector(fr, q * dp * f - h * h * .012 + (c * c) * .012 * (1 - h)); g.push(p.x, p.y, p.z); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g, 3)); const I = []; for (let r = 0; r < rows; r++) for (let i = 0; i < ring; i++) { const a = r * ring + i, b = r * ring + (i + 1) % ring, T = [a, b, a + ring, b, b + ring, a + ring]; if (s) T.reverse(); I.push(...T); } for (let i = 1; i < ring - 1; i++) { const a = rows * ring, T = [a, a + i, a + i + 1]; if (s) T.reverse(); I.push(...T); }
    // make the winding point outwards
    { const q = (i, k) => g[I[i] * 3 + k], e1 = v(q(1, 0) - q(0, 0), q(1, 1) - q(0, 1), q(1, 2) - q(0, 2)), e2 = v(q(2, 0) - q(0, 0), q(2, 1) - q(0, 1), q(2, 2) - q(0, 2)), n = e1.cross(e2), out = v(q(0, 0), q(0, 1), q(0, 2)).sub(A).addScaledVector(up, .1); if (n.dot(out) < 0) I.reverse(); }
    geo.setIndex(I); geo.computeVertexNormals(); const n = geo.attributes.normal;
    for (let i = 0; i < n.count; i++) { const r = Math.floor(i / ring), a = (i % ring) / ring * 2 * PI, q = sin(a), inn = q > .6 && r < rows - 1 && r > 0, h = r / rows, wt = r === 0 ? [HEAD, 1, 0, 0, 0, 0, 0, 0] : r === 1 ? [EARL + s, .55, HEAD, .45, 0, 0, 0, 0] : EARL + s; S.vert([g[i * 3], g[i * 3 + 1], g[i * 3 + 2]], [n.getX(i), n.getY(i), n.getZ(i)], inn ? [inner.r, inner.g, inner.b] : [.95, .95, .95], wt, [0, 0, 0, q < 0 ? .25 + .5 * h : .1], [0, 0, inn ? 1 : 0, 0]); }
    for (const i of I) S.I.push(i + o);
  }
  // eyes: discs that follow the skull with a slight bulge; the shader draws iris, slit and lids
  for (const s of [1, -1]) {
    const c = v(s * .0465, .7440, .50), n = v(s * .50, .16, .85).normalize(), U = v(0, 1, 0).cross(n).normalize(), W = n.clone().cross(U), er = .0295, seg = 14, o = S.P.length / 3, tilt = s * .22;
    for (let r = 0; r <= 4; r++) for (let i = 0; i < (r ? seg : 1); i++) { const a = i / seg * 2 * PI, u = cos(a) * r / 4, w = sin(a) * r / 4, p = c.clone().addScaledVector(U, u * er).addScaledVector(W, w * er).addScaledVector(n, .05); for (let q = 0; q < 14; q++) { const d = sdf(p.x, p.y, p.z); p.addScaledVector(n, -d); } p.addScaledVector(n, .0015 + .0085 * (1 - (r / 4) ** 2)); const nn = n.clone().addScaledVector(U, u * .5).addScaledVector(W, w * .5).normalize(); S.vert([p.x, p.y, p.z], [nn.x, nn.y, nn.z], [1, 1, 1], HEAD, [0, 0, .15, 0], [(u * cos(tilt) + w * sin(tilt)) * s, -u * sin(tilt) + w * cos(tilt), s, 1]); }
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; S.I.push(o, o + 1 + i, o + 1 + j); for (let r = 1; r < 4; r++) { const a = o + 1 + (r - 1) * seg; S.I.push(a + i, a + seg + i, a + j, a + j, a + seg + i, a + seg + j); } }
  }
  // nose, mouth, jaw, teeth
  S.add(ell(0, .7165, .5745, .0145, .0105, .0105, 8, 6), HEAD, 0x8c5048); S.add(ell(0, .6800, .505, .024, .011, .044), HEAD, 0x2e0f0e); S.add(ell(0, .6690, .502, .0275, .0185, .049, 12, 8), JAW, 0xe6e6e6, [0, 0, 0, 0], [0, 0, 1, 0]); S.add(ell(0, .6815, .505, .017, .0060, .038, 8, 5), JAW, 0x9c4a48);
  for (const s of [1, -1]) { S.add(new THREE.ConeGeometry(.0055, .026, 5).rotateX(PI).translate(s * .0165, .668, .5425), HEAD, 0xd8d2c0); }
  cache = S.build(); cache.boundingSphere = new THREE.Sphere(v(0, .4, 0), 1.7); return cache;
}
/** the outline shares the skin but is thinner in the face, on ears and paws */
let hcache = null;
function hullGeometry() {
  if (hcache) return hcache; const g = catGeometry(), h = new THREE.BufferGeometry(), n = g.attributes.normal.clone(), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, e = g.attributes.aEye; for (const k of ['position', 'skinIndex', 'skinWeight']) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index);
  for (let i = 0; i < n.count; i++) { let k = 0; for (let j = 0; j < 4; j++) { const b = si.getComponent(i, j); k += sw.getComponent(i, j) * (b === HEAD || b === JAW ? .62 : b === EARL || b === EARR ? .55 : b === LEG[0] + 4 || b === LEG[1] + 4 || b === LEG[2] + 3 || b === LEG[3] + 3 ? .5 : 1); } if (e.getW(i) > .5) k = -.3; else if (g.attributes.position.getZ(i) > .52) k *= .5; n.setXYZ(i, n.getX(i) * k, n.getY(i) * k, n.getZ(i) * k); }
  h.setAttribute('normal', n); return hcache = h;
}
/** whiskers and brow hairs: thin tapering blades */
function whiskers() {
  if (wcache) return wcache; const P = [], N = [], I = [], SI = [], SW = []; const hair = (x, y, z, X, Y, Z, w) => { for (const s of [1, -1]) { const o = P.length / 3; P.push(s * x, y - w, z, s * x, y + w, z, s * (x + X * .55), y + Y * .55 + .008 - w * .7, z + Z * .55, s * (x + X * .55), y + Y * .55 + .008 + w * .7, z + Z * .55, s * (x + X), y + Y, z + Z); for (let i = 0; i < 5; i++) { N.push(0, 0, 1); SI.push(HEAD, 0, 0, 0); SW.push(1, 0, 0, 0); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); } };
  hair(.034, .702, .548, .125, .022, -.02, .0032); hair(.036, .695, .542, .135, -.008, -.03, .0032); hair(.034, .687, .540, .115, -.036, -.03, .0032); hair(.040, .785, .487, .045, .055, .0, .0026);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4)); g.setIndex(I); return wcache = g;
}

// ---- coats -----------------------------------------------------------------------------------------------------------
// base, stripe, white, patch colour, eye, [stripes, white size, patches], sock/bib offset
export const COATS = {
  hero: { base: 0xe2a660, dark: 0xb06a34, white: 0xf2e6cf, patch: 0xe2a660, eye: 0xa8b83e, k: [1, 0, 0], glow: .12, rim: [.44, 2.7] },
  0: { base: 0x26272b, dark: 0x1a1b1f, white: 0x9a9894, patch: 0x26272b, eye: 0xd6a02a, k: [.5, -.62, 0], glow: .05 },      // black, a trace of white
  1: { base: 0x5a636f, dark: 0x4a525d, white: 0x7a828c, patch: 0x5a636f, eye: 0xd88a22, k: [.35, -.9, 0], glow: .05 },     // blue-grey
  2: { base: 0x5b5247, dark: 0x25211d, white: 0x8d8272, patch: 0x5b5247, eye: 0xb9b040, k: [1, -.35, 0], glow: .05 },       // dark brown tabby
  3: { base: 0x232429, dark: 0x191a1e, white: 0xb9bab8, patch: 0x232429, eye: 0xc8b838, k: [.3, .12, 0], glow: .05 },       // black and white
  4: { base: 0x8a8c8c, dark: 0x6c6e70, white: 0xb4b4b0, patch: 0x33302f, eye: 0x86b0b8, k: [.25, .1, 1], glow: .05 },       // dirty white with dark patches
};
export function catMaterial(coatDef, U) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }), { rim: { color: 0xaec4f4, strength: coatDef.rim?.[0] ?? .62, power: coatDef.rim?.[1] ?? 2.1 } }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey, C = h => new THREE.Color(h);
  Object.assign(U, { uB: { value: C(coatDef.base) }, uD: { value: C(coatDef.dark) }, uW: { value: C(coatDef.white) }, uPa: { value: C(coatDef.patch) }, uI: { value: C(coatDef.eye) }, uK: { value: new V3(...coatDef.k) }, uGlow: { value: coatDef.glow }, uEye: { value: new THREE.Vector4(1, .3, 0, 0) }, uShine: { value: new THREE.Vector2() } });
  mat.onBeforeCompile = sh => {
    base(sh); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFur, aEye; varying vec4 vFur, vEye; varying vec3 vBp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = aFur; vEye = aEye; vBp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vFur, vEye; varying vec3 vBp; uniform vec3 uB,uD,uW,uPa,uI,uK; uniform vec4 uEye; uniform vec2 uShine; uniform float uGlow; vec3 gEye;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `gEye = vec3(0.); if (vEye.w < 1.5) {
        float a = n3(vBp*9.), b = n3(vBp*vec3(60.,60.,22.)); vec3 c = uB*(.88+.24*a);
        c = mix(c, uPa, uK.z*smoothstep(.52,.60,n3(vBp*5.3+3.7)+.12*a));
        float w = sin(6.2832*(vFur.x + .30*(n3(vBp*7.+5.)-.5))); c = mix(c, uD, clamp(smoothstep(.28,.72,w+.35*(a-.5))*vFur.y + vFur.w,0.,1.)*uK.x);
        c = mix(c, uW, smoothstep(.46,.56, vFur.z + uK.y + (a-.5)*.16)); c *= .90+.20*b; c *= vEye.z > .02 && vEye.w < .5 ? mix(vec3(1.), vColor.rgb*1.7, smoothstep(.2,.8,vEye.z)) : vColor.rgb;
        if (vEye.w > .5) { // eye: lids, iris, slit pupil, catch light. uEye = open, pupil width, gaze x, y
          vec2 q = vEye.xy; float op = uEye.x*(1.-.42*q.x*q.x), hi = op*.98-.05*(1.-uEye.x), lo = -op*.86-.02, r = length(q), in_ = min(hi-q.y, q.y-lo); vec2 g = vec2(uEye.z*vEye.z, uEye.w), p = q-g;
          vec3 iris = uI*(.55+.75*smoothstep(-.8,.7,-p.y))*(1.-.45*smoothstep(.5,.85,length(p))); float pu = smoothstep(.10,-.06, abs(p.x)-uEye.y*sqrt(max(0.,1.-p.y*p.y*1.35))); vec3 e = mix(iris, vec3(.004), pu);
          float k = smoothstep(-.02,.10,in_)*(1.-smoothstep(.80,.92,r)), rim = smoothstep(-.42,-.05,in_)*(1.-smoothstep(.92,1.,r)); c = mix(mix(c, uB*.10, rim*.9), e, k);
          float cl = 1.-smoothstep(.13,.24,length(q-vec2(.26*vEye.z,.36))); gEye = k*(iris*(1.-pu)*(.12+uShine.x*.85) + vec3(1.,.95,.82)*cl*(.35+uShine.x) + mix(vec3(.55,.95,.45),uI,.5)*pu*uShine.y); }
        diffuseColor.rgb = c; } else diffuseColor.rgb = vColor.rgb;`)
      .replace('#include <opaque_fragment>', '{ float nz = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*uGlow*(.35+.65*nz)*vec3(1.,.97,.92) + gEye; }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + 'cat'; return mat;
}
const wMat = () => { const m = new THREE.MeshBasicMaterial({ color: 0x8f8a80, side: THREE.DoubleSide }); return m; };
/** one skinned cat: mesh, bones (their matrixWorld is written by cat.js), eye and coat uniforms */
export function catMesh(scene, coatDef, inverses, hairs = true) {
  const bones = Array.from({ length: NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), skel = new THREE.Skeleton(bones, inverses), U = {}, mesh = new THREE.SkinnedMesh(catGeometry(), catMaterial(coatDef, U)), I = new THREE.Matrix4();
  mesh.bindMode = 'detached'; mesh.bind(skel, I); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; mesh.boundingSphere = new THREE.Sphere(new V3(), 1.6); const hull = addOutline(mesh, .017, 0x06070a); hull.geometry = hullGeometry(); hull.frustumCulled = false;
  let hair = null; if (hairs) { hair = new THREE.SkinnedMesh(whiskers(), wMat()); hair.bindMode = 'detached'; hair.bind(skel, I); hair.boundingSphere = mesh.boundingSphere; hair.frustumCulled = false; mesh.add(hair); }
  scene.add(mesh); return { mesh, hair, hull, bones, U, M: bones.map(b => b.matrixWorld), dispose() { scene.remove(mesh); mesh.material.dispose(); hull.material.dispose(); hair?.material.dispose(); skel.dispose(); } };
}
