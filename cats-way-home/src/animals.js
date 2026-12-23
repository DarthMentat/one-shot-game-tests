// Street dogs, rats and pigeons: built and animated procedurally.
// Dogs: an implicit body (smooth union of bone-shaped lumps) is polygonised once per breed, so shoulders, haunches and neck flow into each other, and skinned by
// distance to those lumps. Bones are free matrices in model space (origin on the ground, front +z, left +x). Pose = damped channels per mood + procedural gait;
// paws are planted in WORLD space during stance, so they never slide. Rats and pigeons: one InstancedMesh each, deformed in the vertex shader.
import { THREE, patchMaterial, addOutline, RNG, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';

const PI = Math.PI, { sin, cos, abs, max, min, sqrt, hypot, floor, exp, sign } = Math;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
const fract = x => x - floor(x), HIDE = 22;
const noise = (t, s) => (sin(t + s) + sin(t * 2.17 + s * 1.7) * .6 + sin(t * .53 + s * 2.9) * .8) / 2.4;
const h3 = (x, y, z) => { const n = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - floor(n); };
function n3(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  return lerp(lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), lerp(lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}

// ============================================================ implicit bodies
const _c = new THREE.Color(), _v = new V3(), _w = new V3(), _nm = new THREE.Matrix3();
/** lump: a tapered capsule a -> c (radii ra, rb), stretched per axis by f. bs = bones along its length, k = softness of the union, tag = for painting */
const lump = (bs, a, c, ra, rb, o = {}) => { const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = o.f || [1, 1, 1]; return { bs, a, d, dd: d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9, ra, rb, f, mf: min(f[0], f[1], f[2], 1), k: o.k ?? .06, tag: o.tag || 'body', _d: 0, _t: 0 }; };
function dist(q, x, y, z) {
  const a = q.a, d = q.d, f = q.f; x -= a[0]; y -= a[1]; z -= a[2]; const t = clamp((x * d[0] + y * d[1] + z * d[2]) / q.dd, 0, 1); q._t = t;
  return q._d = (hypot((x - d[0] * t) / f[0], (y - d[1] * t) / f[1], (z - d[2] * t) / f[2]) - q.ra - (q.rb - q.ra) * t) * q.mf;
}
function field(L, x, y, z) { let r = 9; for (let i = 0; i < L.length; i++) { const q = L[i], d = dist(q, x, y, z), k = q.k, h = max(k - abs(r - d), 0) / k; r = min(r, d) - h * h * k * .25; } return r; }

/** collects vertices: position, normal, colour, glow, up to 4 bone weights */
class Mesher {
  constructor() { this.P = []; this.N = []; this.C = []; this.G = []; this.SI = []; this.SW = []; this.I = []; this.T = []; }
  get n() { return this.P.length / 3; }
  vert(x, y, z, nx, ny, nz, r, g, b, si, sw, gl = 0, tag = '') { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(r, g, b); this.G.push(gl); this.SI.push(si[0], si[1], si[2], si[3]); this.SW.push(sw[0], sw[1], sw[2], sw[3]); this.T.push(tag); }
  /** polygonise lumps with surface nets on a grid of h. paint(c, x,y,z, nx,ny,nz, tag, t) sets the colour */
  flesh(L, h, paint) {
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const q of L) for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], q.a[a] - q.ra * q.f[a], q.a[a] + q.d[a] - q.rb * q.f[a]); hi[a] = max(hi[a], q.a[a] + q.ra * q.f[a], q.a[a] + q.d[a] + q.rb * q.f[a]); }
    const n = [0, 1, 2].map(a => { lo[a] -= h * 2.3; return Math.ceil((hi[a] - lo[a]) / h) + 3; }), sx = 1, sy = n[0], sz = n[0] * n[1], V = new Float32Array(sz * n[2]), S = 4, skip = h * 2.7 + .03;
    for (let K = 0; K < n[2]; K += S) for (let J = 0; J < n[1]; J += S) for (let I = 0; I < n[0]; I += S) {
      const d = field(L, lo[0] + (I + 1.5) * h, lo[1] + (J + 1.5) * h, lo[2] + (K + 1.5) * h), far = abs(d) > skip;
      for (let k = K; k < min(K + S, n[2]); k++) for (let j = J; j < min(J + S, n[1]); j++) for (let i = I; i < min(I + S, n[0]); i++) V[i + j * sy + k * sz] = far ? d : field(L, lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    }
    const id = new Int32Array(V.length).fill(-1), st = [sx, sy, sz], near = [], si = [0, 0, 0, 0], sw = [0, 0, 0, 0], W = new Map(), c = new THREE.Color();
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      const o = i + j * sy + k * sz; let m = 0; for (let q = 0; q < 8; q++) if (V[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz] < 0) m |= 1 << q; if (!m || m === 255) continue;
      let x = 0, y = 0, z = 0, e = 0; for (let a = 0; a < 3; a++) for (let q = 0; q < 8; q++) { if (q >> a & 1) continue; const r = q | 1 << a; if ((m >> q & 1) === (m >> r & 1)) continue; const A = V[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz], B = V[o + (r & 1) + (r >> 1 & 1) * sy + (r >> 2) * sz], t = A / (A - B); x += (q & 1) + (a === 0 ? t : 0); y += (q >> 1 & 1) + (a === 1 ? t : 0); z += (q >> 2) + (a === 2 ? t : 0); e++; }
      x = lo[0] + (i + x / e) * h; y = lo[1] + (j + y / e) * h; z = lo[2] + (k + z / e) * h;
      field(L, x, y, z); near.length = 0; for (const q of L) if (q._d < .16) near.push(q); let nx = 0, ny = 1, nz = 0; const E = .005;
      for (let r = 0; r < 3; r++) { const d = field(near, x, y, z); nx = (field(near, x + E, y, z) - field(near, x - E, y, z)) / (2 * E); ny = (field(near, x, y + E, z) - field(near, x, y - E, z)) / (2 * E); nz = (field(near, x, y, z + E) - field(near, x, y, z - E)) / (2 * E); const l = hypot(nx, ny, nz) || 1; if (r < 2) { const s = clamp(d / l, -h * .5, h * .5) / l; x -= nx * s; y -= ny * s; z -= nz * s; } else { nx /= l; ny /= l; nz /= l; } }
      field(near, x, y, z); let best = near[0], dm = 9; for (const q of near) if (q._d < dm) { dm = q._d; best = q; } W.clear();
      for (const q of near) { const w = max(0, 1 - (q._d - dm) / .085) ** 2; if (!w) continue; const u = q._t * (q.bs.length - 1), a = min(floor(u), q.bs.length - 1), f = u - a, b = min(a + 1, q.bs.length - 1); W.set(q.bs[a], (W.get(q.bs[a]) || 0) + w * (1 - f)); W.set(q.bs[b], (W.get(q.bs[b]) || 0) + w * f); }
      const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, a) => s + a[1], 0); for (let q = 0; q < 4; q++) { si[q] = top[q] ? top[q][0] : 0; sw[q] = top[q] ? top[q][1] / sum : 0; }
      const ao = clamp(.35 + field(L, x + nx * .06, y + ny * .06, z + nz * .06) / .06 * .4 + field(L, x + nx * .16, y + ny * .16, z + nz * .16) / .16 * .27, .3, 1); paint(c, x, y, z, nx, ny, nz, best.tag, best._t); const s = ao * (.86 + .14 * ny);
      id[o] = this.n; this.vert(x, y, z, nx, ny, nz, c.r * s, c.g * s, c.b * s, si, sw, 0, best.tag);
    }
    for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const o = i + j * sy + k * sz, s = V[o] < 0; for (let a = 0; a < 3; a++) { if (s === V[o + st[a]] < 0) continue; const u = st[(a + 1) % 3], v = st[(a + 2) % 3], A = id[o - u - v], B = id[o - v], C = id[o], D = id[o - u]; if (s) this.I.push(A, B, C, A, C, D); else this.I.push(A, C, B, A, D, C); } }
    return this;
  }
  /** rigid part on one bone */
  part(geo, bone, m, col, gl = 0) {
    _nm.getNormalMatrix(m); _c.set(col); const P = geo.attributes.position, N = geo.attributes.normal, o = this.n, si = [bone, 0, 0, 0], sw = [1, 0, 0, 0];
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(m); _w.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); this.vert(_v.x, _v.y, _v.z, _w.x, _w.y, _w.z, _c.r, _c.g, _c.b, si, sw, gl); }
    if (geo.index) for (const i of geo.index.array) this.I.push(o + i); else for (let i = 0; i < P.count; i++) this.I.push(o + i); return this;
  }
  /** scruffy hair: little locks growing out of random vertices, combed back and down. pick(tag, x, y, z) = chance */
  hair(rng, pick, len, eye) {
    this.bald = this.I.length; const n = this.n, si = [0, 0, 0, 0], sw = [0, 0, 0, 0], a = new V3(), b = new V3(), d = new V3(), nn = new V3();
    for (let v = 0; v < n; v++) {
      const x = this.P[v * 3], y = this.P[v * 3 + 1], z = this.P[v * 3 + 2], p = pick(this.T[v], x, y, z); if (!this.T[v] || !p || !rng.chance(min(p, 1)) || this.SI[v * 4] === HEA && hypot(abs(x) - eye[0], (y - eye[1] - .01) * .8, z - eye[2] - .01) < .05) continue; nn.set(this.N[v * 3], this.N[v * 3 + 1], this.N[v * 3 + 2]); const k = .55 + .45 * min(p, 1.6);
      d.set(rng.range(-.25, .25), -.55 + rng.range(-.2, .2), this.T[v] === 'muzzle' ? .1 : -.65).addScaledVector(nn, .42 + rng.range(-.1, .3)).normalize(); a.crossVectors(nn, d).normalize(); b.crossVectors(a, d).normalize(); const L = len * k * rng.range(.7, 1.3), r = .034 * rng.range(.8, 1.25), s = rng.range(.82, 1.25);
      for (let q = 0; q < 4; q++) { si[q] = this.SI[v * 4 + q]; sw[q] = this.SW[v * 4 + q]; } const o = this.n, R = this.C[v * 3] * s, G = this.C[v * 3 + 1] * s, B = this.C[v * 3 + 2] * s;
      for (let q = 0; q < 3; q++) { const t = q / 3 * TAU, cx = cos(t) * r, cy = sin(t) * r * .7; this.vert(x + a.x * cx + b.x * cy - nn.x * .012, y + a.y * cx + b.y * cy - nn.y * .012, z + a.z * cx + b.z * cy - nn.z * .012, nn.x, nn.y, nn.z, R * .9, G * .9, B * .9, si, sw); }
      this.vert(x + d.x * L, y + d.y * L, z + d.z * L, nn.x, nn.y, nn.z, R * 1.15, G * 1.15, B * 1.15, si, sw); this.I.push(o + 1, o, o + 3, o + 2, o + 1, o + 3, o, o + 2, o + 3);
    }
    return this;
  }
  build(skin = true) {
    const g = new THREE.BufferGeometry(), F = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aGlow', this.G, 1);
    if (skin) { g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.SI, 4)); F('skinWeight', this.SW, 4); } g.setIndex(this.I); return g;
  }
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new M4().compose(new V3(x, y, z), new Q4().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(sx, sy, sz));

// ============================================================ bones
const PEL = 0, LOI = 1, RIB = 2, CHE = 3, NEA = 4, NEB = 5, HEA = 6, JAW = 7, EAL = 8, EAR = 9, EYE = 10, TON = 11, TA = 12, FL = 16, FR = 21, HL = 26, HR = 30, CHN = 34, NB = 36; // front leg: scapula, humerus, radius, pastern, paw; hind leg: femur, tibia, metatarsus, paw
const mirBone = b => b === EAL ? EAR : b >= FL && b < FR ? b + 5 : b >= HL && b < HR ? b + 4 : b;
// pose channels
const CY = 0, CP = 1, CR = 2, BZ = 3, SF = 4, SY = 5, NP = 6, NY = 7, HP = 8, HY = 9, HT = 10, EL = 11, ER = 12, TP = 13, TC = 14, TY = 15, WA = 16, WF = 17, JO = 18, TO = 19, EY = 20, PL = 21, LS = 22, LC = 23, LD = 24, PN = 25, SW = 26, NC = 27;

const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), v7 = new V3(), vA = new V3(), vE = new V3(), vT = new V3(), vP = new V3(), vU = new V3(), vF = new V3(), vD = new V3();
const eu = new THREE.Euler(), qa = new Q4(), qb = new Q4(), q0 = new Q4(), mA = new M4(), mR = new M4(), one = new V3(1, 1, 1);
function basis(M, o, y, zh) {
  v5.crossVectors(y, zh); const l = v5.length(); if (l < 1e-5) v5.set(1, 0, 0); else v5.multiplyScalar(1 / l); v6.crossVectors(v5, y);
  const e = M.elements; e[0] = v5.x; e[1] = v5.y; e[2] = v5.z; e[3] = 0; e[4] = y.x; e[5] = y.y; e[6] = y.z; e[7] = 0; e[8] = v6.x; e[9] = v6.y; e[10] = v6.z; e[11] = 0; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[15] = 1;
}
/** two-bone IK from A toward T, the joint bends toward `pole`; bones hang along -y. End point in vE. A joint that would rise above `top` swings out to `side` instead */
function ik(Mu, Ml, A, T, l1, l2, pole, zs, top = 99, side = 1) {
  v1.subVectors(T, A); let len = v1.length(); if (len < 1e-4) { v1.set(0, -1, 0); len = 1e-4; } else v1.multiplyScalar(1 / len); len = clamp(len, abs(l1 - l2) + .03, (l1 + l2) * .996);
  v2.copy(pole).addScaledVector(v1, -pole.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(0, 0, 1); v2.normalize();
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = sqrt(1 - c * c);
  { const y = A.y + v1.y * l1 * c, up = v2.y * l1 * s; if (y + up > top && up > 1e-4) { const q = clamp((top - y) / up, .2, 1); v6.crossVectors(v1, v2); if (v6.x * side < 0) v6.negate(); v2.multiplyScalar(q).addScaledVector(v6, sqrt(1 - q * q)); } }
  v3.copy(A).addScaledVector(v1, l1 * c).addScaledVector(v2, l1 * s); vE.copy(A).addScaledVector(v1, len); v7.copy(v2).multiplyScalar(zs);
  v4.subVectors(A, v3).normalize(); basis(Mu, A, v4, v7); v4.subVectors(v3, vE).normalize(); basis(Ml, v3, v4, v7);
}
const fk = (M, i, p, x, y, z, rx, ry, rz, sc = 1) => { qb.setFromEuler(eu.set(rx, ry, rz, 'YXZ')); mA.compose(v1.set(x, y, z), qb, v2.set(sc, sc, sc)); M[i].multiplyMatrices(p, mA); };
const scaleCol = (M, c, k) => { const e = M.elements; e[c * 4] *= k; e[c * 4 + 1] *= k; e[c * 4 + 2] *= k; };

// ============================================================ breeds
/** joints of a breed in the standing pose */
function joints(o) {
  const u = (o.lr - 1) * .62, w = o.wd, y = o.lr, J = { mid: [0, .84 + u, -.06], pel: [0, .84 + u, -.30], che: [0, .82 + u, .17], neA: [0, .85 + u, .34], tail: [0, .88 + u, -.53] };
  J.neB = [0, J.neA[1] + .14 * o.nl, J.neA[2] + .12 * o.nl]; J.hea = [0, J.neA[1] + .28 * o.nl, J.neA[2] + .24 * o.nl];
  J.hip = [.10 * w, .75 + u, -.40]; J.knee = [.135 * w, .50 * y, -.27]; J.hock = [.12 * w, .27 * y, -.585]; J.pawH = [.12 * w, .045, -.52];
  J.scT = [.075 * w, .92 + u, .20]; J.sho = [.125 * w, .62 + u, .40]; J.elb = [.13 * w, .455 * y, .215]; J.wri = [.118 * w, .17 * y, .275]; J.pawF = [.118 * w, .045, .315]; J.up = u; return J;
}
const H = hex => new THREE.Color(hex), mixc = (c, d, k) => c.lerp(d, clamp(k, 0, 1));
const BREEDS = [
  { name: 'terrier', s: .92, lr: .84, wd: 1.08, dp: 1, tk: 1.12, nk: 1.12, nl: .84, hd: 1.04, mz: .22, mr: 1.12, ear: 'fold', tl: .36, tr: .042, tp: .95, tc: .16, hair: .1,
    pick: (t, x, y, z) => t === 'muzzle' ? 1.1 : t === 'ear' ? .1 : t === 'paw' ? .12 : t === 'tail' ? .8 : t === 'leg' ? .4 : .55,
    paint(c, x, y, z, nx, ny, nz, t) { c.set(0x8d7c62); mixc(c, H(0x4a4640), t === 'body' ? smooth(.62, .8, y + (n3(x * 9, y * 9, z * 9) - .5) * .16) * .9 : t === 'tail' ? .5 : t === 'ear' ? .75 : 0); if (t === 'muzzle') c.set(0xa3947a); if (t === 'brow') c.set(0xa69677); } },
  { name: 'hound', s: 1.0, lr: 1.1, wd: .9, dp: 1.06, tk: .78, nk: .84, nl: 1.12, hd: .94, mz: .29, mr: .9, ear: 'drop', tl: .6, tr: .036, tp: -.35, tc: .16,
    paint(c, x, y, z, nx, ny, nz, t, u) { c.set(0x6f4229); mixc(c, H(0x4b2a1b), t === 'ear' ? 1 : t === 'body' ? smooth(.85, 1, y) * .6 : 0); if (t === 'muzzle') mixc(c, H(0x9a7f66), .55); if (t === 'paw' || t === 'leg' && y < .2) mixc(c, H(0xa8957c), .8); if (t === 'body' && ny < .1 && z > .3 && abs(x) < .09) mixc(c, H(0xa8957c), .9); if (t === 'tail') mixc(c, H(0xa8957c), smooth(.75, .9, u)); } },
  { name: 'black and tan', s: 1.04, lr: 1, wd: 1, dp: 1.04, tk: .96, nk: 1.16, nl: .98, hd: .98, mz: .27, mr: .95, ear: 'prick', tl: .54, tr: .058, tp: -.55, tc: .1, hair: .1,
    pick: (t, x, y, z) => t === 'tail' ? 1.1 : t === 'neck' ? .4 : t === 'thigh' ? (z < -.42 ? .6 : 0) : t === 'body' ? .1 : 0,
    paint(c, x, y, z, nx, ny, nz, t) { c.set(0x2a2a2f); const tan = H(0x8a5a33); if (t === 'leg') mixc(c, tan, 1 - smooth(.38, .56, y + (n3(x * 9, y * 9, z * 9) - .5) * .12)); if (t === 'paw' || t === 'brow') c.copy(tan); if (t === 'muzzle') mixc(c, tan, .9 * smooth(.45, -.2, ny)); if (t === 'cheek') mixc(c, tan, .8); if (t === 'body' && z > .38 && y < .75 && ny < .3) mixc(c, tan, .85); if (t === 'body' && ny < -.6) mixc(c, tan, .4); } },
  { name: 'bulldog', s: 1.0, lr: .8, wd: 1.36, dp: 1.08, tk: 1.12, nk: 1.34, nl: .74, hd: 1.2, mz: .13, mr: 1.4, ear: 'rose', tl: .2, tr: .042, tp: .15, tc: .22,
    paint(c, x, y, z, nx, ny, nz, t) { c.set(0xb0a898); const br = H(0x54382a), n = n3(x * 3.1 + 4.3, y * 3.1 + 1.2, z * 3.1 + 7.7) + (n3(x * 14, y * 14, z * 14) - .5) * .12; if (t === 'body' || t === 'thigh' || t === 'neck' || t === 'tail') { if (n > .56) c.copy(br); } if (t === 'ear') c.copy(br); if ((t === 'skull' || t === 'brow' || t === 'cheek') && x > .025) c.copy(br); if (t === 'muzzle') mixc(c, H(0x8d7770), .35); if (t === 'paw') c.set(0xa09684); } },
  { name: 'watchdog', s: 1.2, lr: .97, wd: 1.24, dp: 1.12, tk: 1.12, nk: 1.34, nl: .92, hd: 1.2, mz: .19, mr: 1.32, ear: 'flap', tl: .56, tr: .048, tp: -.5, tc: .12, collar: true,
    paint(c, x, y, z, nx, ny, nz, t, u) { c.set(0x8b6c4a); const bl = H(0x26211f); if (t === 'muzzle') c.copy(bl); if (t === 'ear') c.copy(bl); if (t === 'brow' || t === 'cheek') mixc(c, bl, .5); if (t === 'body') { mixc(c, H(0x5c4632), smooth(.8, .98, y) * .7); if (ny < -.2 && z > .1) mixc(c, H(0xa58c69), .5); } if (t === 'tail') mixc(c, bl, u * .8); } },
];
const GEO = [];
function dogGeo(bi) {
  if (GEO[bi]) return GEO[bi]; const o = BREEDS[bi], J = joints(o), u = J.up, w = o.wd, L = [], add = (...a) => L.push(lump(...a)), hd = o.hd, mr = o.mr;
  const both = (bs, a, c, ra, rb, q) => { add(bs, a, c, ra, rb, q); L.push(lump(bs.map(mirBone), [-a[0], a[1], a[2]], [-c[0], c[1], c[2]], ra, rb, q)); }, hp = (x, y, z) => [x * hd, J.hea[1] + y * hd, J.hea[2] + z * hd], off = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
  // trunk
  add([PEL, LOI, RIB], [0, .80 + u, -.40], [0, .79 + u, .02], .145, .152, { f: [.86 * w, o.tk, 1], k: .1 });
  add([RIB, CHE], [0, .725 + u, .02], [0, .695 + u, .28], .19, .205, { f: [.8 * w, 1.06 * o.dp, 1], k: .1 });
  add([RIB, CHE], [0, .87 + u, .04], [0, .87 + u, .28], .085, .10, { f: [w, 1, 1], k: .1 });
  add([PEL], [0, .815 + u, -.36], [0, .80 + u, -.46], .14, .135, { f: [w, 1, 1], k: .08 });
  add([CHE], [0, .64 + u, .36], [0, .76 + u, .38], .10, .11, { f: [1.1 * w, 1, 1], k: .1 });
  add([CHE, NEA, NEB, HEA], [0, .80 + u, .29], off(J.hea, 0, .02, .02), .15 * o.nk, .098 * o.nk, { f: [.86, 1, 1], k: .1, tag: 'neck' });
  // legs
  both([FL, FL, FL + 1], J.scT, J.sho, .07, .085, { f: [.85, 1, 1.05], k: .07 }); both([FL + 1], J.sho, J.elb, .078, .058, { k: .05, tag: 'leg' });
  const lw = .5 + .5 * w; both([FL + 2], J.elb, J.wri, .056 * lw, .041 * lw, { k: .04, tag: 'leg' }); both([FL + 3], J.wri, off(J.pawF, 0, .012, -.005), .042 * lw, .042 * lw, { k: .03, tag: 'leg' }); both([FL + 4], off(J.pawF, 0, .002, .005), off(J.pawF, .004, -.004, .06), .047 * lw, .043 * lw, { f: [1.2, .92, 1], k: .03, tag: 'paw' });
  both([PEL, HL, HL], off(J.hip, -.005, .0, .0), J.knee, .135, .078, { f: [.62, 1, 1.08], k: .07, tag: 'thigh' }); both([HL, HL + 1, HL + 1], J.knee, J.hock, .07, .036 * lw, { f: [.9, 1, 1], k: .05, tag: 'leg' });
  both([HL + 2], off(J.hock, 0, .012, -.008), off(J.pawH, 0, .012, 0), .038 * lw, .04 * lw, { k: .03, tag: 'leg' }); both([HL + 3], off(J.pawH, 0, .002, .005), off(J.pawH, .004, -.004, .055), .046 * lw, .042 * lw, { f: [1.2, .92, 1], k: .03, tag: 'paw' });
  add([PEL, TA, TA + 1, TA + 2, TA + 3, TA + 3], off(J.tail, 0, -.02, .05), off(J.tail, 0, 0, -o.tl), o.tr * 1.15, o.tr * .5, { k: .05, tag: 'tail' });
  // head
  add([HEA], hp(0, .04, .03), hp(0, .04, .115), .115 * hd, .108 * hd, { f: [1 + (hd - 1) * .5, .98, 1], k: .05, tag: 'skull' }); both([HEA], hp(.055, -.005, .07), hp(.05, -.01, .12), .066 * hd, .055 * hd, { k: .05, tag: 'cheek' }); both([HEA], hp(.045, .085, .15), hp(.058, .08, .145), .032 * hd, .03 * hd, { k: .035, tag: 'brow' });
  const me = .13 + o.mz; add([HEA], hp(0, .008, .12), hp(0, -.008, me - .02), .076 * mr * hd, .054 * mr * hd, { f: [.95, .86, 1], k: mr > 1.2 ? .03 : .05, tag: 'muzzle' }); if (mr > 1.3) both([HEA], hp(.045, -.03, .16), hp(.045, -.045, me - .03), .05 * hd, .045 * hd, { k: .03, tag: 'muzzle' });
  const E = o.ear, ek = { k: .025, tag: 'ear' };
  if (E === 'drop') both([EAL], hp(.10, .07, .03), hp(.155, -.13, .045), .04 * hd, .062 * hd, { ...ek, f: [.5, 1, 1] });
  if (E === 'flap') both([EAL], hp(.10, .085, .03), hp(.15, -.02, .07), .04 * hd, .05 * hd, { ...ek, f: [.55, 1, 1] });
  if (E === 'prick') both([EAL], hp(.065, .11, .02), hp(.095, .25, .015), .056 * hd, .014 * hd, { ...ek, f: [1, 1, .6] });
  if (E === 'fold') { both([EAL], hp(.075, .10, .02), hp(.11, .185, .03), .045 * hd, .034 * hd, { ...ek, f: [1, 1, .6] }); both([EAL], hp(.11, .185, .035), hp(.125, .125, .10), .036 * hd, .018 * hd, { ...ek, f: [1, .8, 1] }); }
  if (E === 'rose') both([EAL], hp(.085, .10, .02), hp(.15, .135, -.03), .042 * hd, .022 * hd, { ...ek, f: [1, .8, 1] });
  const lips = H(0x2a1b1a), paint = (c, x, y, z, nx, ny, nz, t, k) => { o.paint(c, x, y, z, nx, ny, nz, t, k); if (t === 'muzzle' && ny < -.75) c.copy(lips); const s = .8 + .4 * n3(x * 26, y * 26, z * 13); c.multiplyScalar(s); };
  const m = new Mesher().flesh(L, .031, paint);
  m.flesh([lump([JAW], hp(0, -.062, .06), hp(0, -.066, me - .05), .05 * mr * hd, .036 * mr * hd, { f: [1.05, .72, 1], tag: 'jaw' })], .024, (c, x, y, z, nx, ny, nz, t, k) => { o.paint(c, x, y, z, nx, ny, nz, 'muzzle', k); c.multiplyScalar(.8); if (ny > .6) c.copy(lips); });
  const ball = new THREE.SphereGeometry(1, 10, 8);
  m.part(ball, HEA, at(...hp(0, .018, me + .015), .2, 0, 0, .037 * hd * mr, .031 * hd * sqrt(mr), .028 * hd), 0x0b0a0b);
  { const d = new V3(.60, .26, .72).normalize(), p = new V3(...hp(0, .045, .09)).addScaledVector(d, .3); for (let i = 0; i < 40; i++) p.addScaledVector(d, -max(0, field(L, p.x, p.y, p.z)) * .7); for (const s of [1, -1]) { m.part(ball, EYE, at(s * (p.x - .007), p.y - .002, p.z - .009, 0, 0, 0, .031 * sqrt(hd)), 0x0c0705, .5); m.part(ball, EYE, at(s * (p.x + .008), p.y + .013, p.z + .015, 0, 0, 0, .0105), 0xffffff, 1); } J.eye = [p.x, p.y, p.z]; }
  m.part(ball, TON, at(...hp(0, -.045, me - .07), 0, 0, 0, .03 * hd * sqrt(mr), .012, .075), 0x8e4a4a);
  J.collar = off(J.neA, 0, .13 * o.nl, .115 * o.nl);
  if (o.collar) {
    const cr = .128 * o.nk, C = at(J.collar[0], J.collar[1], J.collar[2], .82, 0, 0, .9, 1, 1.03), s = new THREE.CylinderGeometry(cr, cr * 1.06, .075, 18, 1, true), si = new THREE.CylinderGeometry(cr * 1.0, cr * 1.0, .01, 18); m.part(s, NEA, C, 0x3a221a); m.part(si, NEA, C, 0x1c100c);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; m.part(new THREE.ConeGeometry(.02, .045, 6), NEA, C.clone().multiply(at(sin(a) * cr * 1.05, 0, cos(a) * cr * 1.05)).multiply(at(0, 0, 0, PI / 2 * cos(a), 0, -PI / 2 * sin(a))), 0xb8b2a2); }
    J.chain = off(J.collar, 0, -.085 * o.nk, .10 * o.nk); const ring = new THREE.TorusGeometry(.026, .010, 5, 9); for (let i = 0; i < 5; i++) m.part(ring, CHN + (i > 1 ? 1 : 0), at(J.chain[0], J.chain[1] - .02 - i * .038, J.chain[2], 0, i % 2 ? PI / 2 : 0, 0, 1, 1.15, 1), 0x8a8d90);
  } else J.chain = J.collar;
  if (o.hair) m.hair(new RNG(77 + bi), o.pick, o.hair, J.eye); const g = m.build(), skin = m.bald ? new THREE.BufferGeometry().copy(g).setIndex(m.I.slice(0, m.bald)) : g; for (const k in g.attributes) skin.setAttribute(k, g.attributes[k]); // the outline follows the skin, the hair sticks out of it
  const D = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); g.boundingSphere = skin.boundingSphere = new THREE.Sphere(new V3(0, .65, .1), 1.7);
  const B = GEO[bi] = { ...o, bi, J, geo: g, skin, hp, l1: D(J.sho, J.elb), l2: D(J.elb, J.wri), l3: D(J.wri, J.pawF), h1: D(J.hip, J.knee), h2: D(J.knee, J.hock), h3: D(J.hock, J.pawH), aF: Math.asin((J.wri[2] - J.pawF[2]) / D(J.wri, J.pawF)), aH: Math.asin((J.hock[2] - J.pawH[2]) / D(J.hock, J.pawH)), belly: .695 + u - .205 * 1.06 * o.dp, half: .164 * w };
  // bind matrices = the solver's own standing pose
  const C = new Float32Array(NC), M = Array.from({ length: NB }, () => new M4()), F = new Float32Array(20); C[EY] = 1; [[J.pawF, 1, B.aF], [J.pawF, -1, B.aF], [J.pawH, 1, B.aH], [J.pawH, -1, B.aH]].forEach(([p, s, a], i) => F.set([p[0] * s, p[1], p[2], a, 0], i * 5)); B.bindF = F.slice(); trunk(B, C, M, true); legs(B, C, F, M); B.inv = M.map(m => m.clone().invert());
  B.lie = lying(B); return B;
}
/** paw targets for lying down, in the frame of the chest (front) and pelvis (hind), as offsets in standing coordinates: x, y, z, pastern angle, paw angle; FL FR HL HR */
function lying(B) {
  const g = B.belly + .035, x = B.J.pawF[0], hx = B.J.pawH[0], f = .53 + .31 * B.lr, h = -.52 + .22 * B.lr, legs = (l, r, hl, hr) => [x + .02, g, f + l, -1.3, 0, -x - .02, g, f + r, -1.3, 0, hx + .06, g, h + hl, -1.45, 0, -hx - .06, g, h + hr, -1.45, 0];
  return [legs(.02, -.02, .01, -.01), legs(-.20, -.24, .03, .06), legs(.02, -.05, -.02, .03)];
}
/** spine, neck, head, tail from the channels */
function trunk(B, C, M, bind) {
  const J = B.J, sf = C[SF], sy = C[SY], sw = C[SW], lc = C[LC], un = 1 - lc, p = bind ? 0 : 1; qb.setFromEuler(eu.set(C[CP], 0, C[CR], 'YXZ')); mR.compose(v1.set(J.mid[0], J.mid[1] - C[CY], J.mid[2] + C[BZ]), qb, one);
  fk(M, RIB, mR, 0, 0, 0, sf * .35, sy * .3 + sw * .5, 0); fk(M, CHE, M[RIB], 0, J.che[1] - J.mid[1], J.che[2] - J.mid[2], sf * .3, sy * .3 + sw * .5, 0);
  fk(M, LOI, mR, 0, 0, 0, -sf * .45, -sy * .3 - sw * .3, 0); fk(M, PEL, M[LOI], 0, 0, J.pel[2] - J.mid[2], -sf * .5, -sy * .32 - sw * .6, 0);
  fk(M, NEA, M[CHE], 0, J.neA[1] - J.che[1], J.neA[2] - J.che[2], C[NP] * .55, C[NY] * .5 + sy * .45 + lc * .75, 0); fk(M, NEB, M[NEA], 0, J.neB[1] - J.neA[1], J.neB[2] - J.neA[2], C[NP] * .45, (C[NY] * .5 + sy * .35) * un, C[HT] * .3); fk(M, HEA, M[NEB], 0, J.hea[1] - J.neB[1], J.hea[2] - J.neB[2], C[HP], (C[HY] + sy * .25) * un, C[HT] * .7);
  const h = J.hea, hd = B.hd; fk(M, JAW, M[HEA], 0, -.045 * hd, .05 * hd, C[JO] * .55, 0, 0);
  for (const s of [1, -1]) {
    const b = s > 0 ? EAL : EAR, k = C[s > 0 ? EL : ER], up = max(0, k), bk = max(0, -k), E = B.ear; let x = .10, y = .08, z = .03, rx = 0, rz = 0, ry = 0;
    if (E === 'drop' || E === 'flap') { rx = bk * .9 - up * .35; rz = s * (up * .75 + bk * .25); } else if (E === 'prick') { x = .065; y = .11; z = .02; rx = -bk * 1.25 + up * .12; rz = s * (bk * -.35 + up * .12); } else if (E === 'fold') { x = .075; y = .10; z = .02; rx = -bk * 1.1 - up * .45; rz = s * (-bk * .4 + up * .2); } else { x = .085; y = .10; z = .02; rx = -bk * .3; rz = s * (up * .7 - bk * .7); ry = s * up * .9; }
    fk(M, b, M[HEA], s * x * hd, y * hd, z * hd, rx, ry, rz);
  }
  fk(M, EYE, M[HEA], 0, J.eye[1] - h[1], J.eye[2] - h[2], 0, 0, 0); if (!bind) { const e = clamp(C[EY], .06, 1.15), q = min(1, .5 + e); scaleCol(M[EYE], 1, e); scaleCol(M[EYE], 2, q); scaleCol(M[EYE], 0, .8 + .2 * q); const shut = 1 - smooth(.06, .4, e), m = M[EYE].elements; for (let i = 12; i < 15; i++) m[i] -= m[i - 4] / q * .05 * shut; }
  const to = bind ? 1 : C[TO], me = .13 + B.mz; fk(M, TON, M[JAW], 0, 0, (me - .12) * hd - .05 + (bind ? .05 : to * .07), bind ? 0 : to * .55 - .1, 0, 0, max(.02, min(1, to * 1.4)));
  const l = B.tl / 4, tp = bind ? 0 : B.tp + C[TP], tc = bind ? 0 : B.tc + C[TC]; for (let i = 0; i < 4; i++) fk(M, TA + i, M[i ? TA + i - 1 : PEL], 0, i ? 0 : J.tail[1] - J.pel[1], i ? -l : J.tail[2] - J.pel[2], i ? tc : tp, C[TY] * (i ? .5 : .4) + (p ? tailW[i] : 0), 0);
  // chain: hangs straight down whatever the neck does
  vA.set(J.chain[0] - J.neA[0], J.chain[1] - J.neA[1], J.chain[2] - J.neA[2]).applyMatrix4(M[NEA]); M[CHN].makeRotationX(p * chainA); M[CHN].setPosition(vA); fk(M, CHN + 1, M[CHN], 0, -.076, 0, p * chainB, 0, 0);
}
const tailW = [0, 0, 0, 0]; let chainA = 0, chainB = 0;
const mul = (out, M, p, piv, s) => out.set(p[0] * s - piv[0], p[1] - piv[1], p[2] - piv[2]).applyMatrix4(M);
/** four legs onto the paw targets F (model space: x, y, z, pastern angle, paw angle) */
function legs(B, C, F, M) {
  const J = B.J, li = clamp(C[LS] + C[LC] + C[LD], 0, 1);
  for (let i = 0; i < 4; i++) {
    const front = i < 2, s = i % 2 ? -1 : 1, o = i * 5, b = front ? (s > 0 ? FL : FR) : (s > 0 ? HL : HR), P = M[front ? CHE : PEL], pv = front ? J.che : J.pel, al = F[o + 3];
    qa.setFromRotationMatrix(P); q0.identity().slerp(qa, li); vF.set(0, 0, 1).applyQuaternion(q0); vU.set(0, 1, 0).applyQuaternion(q0); vD.copy(vU).multiplyScalar(cos(al)).addScaledVector(vF, sin(al)); const l3 = front ? B.l3 : B.h3;
    vT.set(F[o], F[o + 1], F[o + 2]).addScaledVector(vD, l3);
    if (front) {
      const reach = clamp((F[o + 2] - J.pawF[2]) * .3, -.09, .10) * (1 - li); vA.set(J.sho[0] * s - pv[0], J.sho[1] - pv[1] + abs(reach) * .25, J.sho[2] - pv[2] + reach - li * .06).applyMatrix4(P); mul(vP, P, J.scT, pv, s); v4.subVectors(vP, vA).normalize(); v7.copy(vF); basis(M[b], vP, v4, v7);
      v7.set(s * (.12 + li * .15), li * .12, -1).applyQuaternion(q0); vP.copy(v7); ik(M[b + 1], M[b + 2], vA, vT, B.l1, B.l2, vP, -1);
    } else { mul(vA, P, J.hip, pv, s); vP.set(s * (.15 + li * .1), li * .1, 1).applyQuaternion(q0); ik(M[b], M[b + 1], vA, vT, B.h1, B.h2, vP, 1, P.elements[13] + .02 + li, s); }
    const k = front ? b + 3 : b + 2; basis(M[k], vE, vD, vF); vT.copy(vE).addScaledVector(vD, -l3); const fp = F[o + 4]; v4.copy(vU).multiplyScalar(cos(fp)).addScaledVector(vF, sin(fp)); v7.copy(vF).multiplyScalar(cos(fp)).addScaledVector(vU, -sin(fp)); basis(M[k + 1], vT, v4, v7);
  }
}

// ============================================================ materials
let DOGMAT = null;
function dogMat() {
  if (DOGMAT) return DOGMAT; const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }), { rim: { color: 0xa9bfe6, strength: .5, power: 2.3 }, cutaway: .95 }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = sh => {
    base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGl; varying vec3 vBp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = aGlow; vBp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vGl; varying vec3 vBp;
      float h31(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n31(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vGl < .1) { float a = n31(vBp*vec3(42.,34.,15.)), b = n31(vBp*vec3(90.,60.,30.)+3.7); diffuseColor.rgb *= .72+.36*a+.2*b; }')
      .replace('#include <opaque_fragment>', '{ float gn = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*.07*(.3+.7*gn); if (vGl > .9) outgoingLight = vec3(1.5,1.25,.85); else if (vGl > .1) outgoingLight += vec3(.20,.085,.025)*pow(gn,2.); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + 'dog'; return DOGMAT = mat;
}

let OUTMAT = null;
/** the outline of shared.js, but cut away together with the dog (else a black silhouette stays when a dog stands in front of the cat); one material for all dogs */
function outMat(m) {
  if (OUTMAT) { m.dispose(); return OUTMAT; } const hull = m.onBeforeCompile; patchMaterial(m, { cutaway: .95 }); const cut = m.onBeforeCompile; m.side = THREE.BackSide; m.onBeforeCompile = sh => { hull(sh); cut(sh); }; m.customProgramCacheKey = () => 'dogoutline'; return OUTMAT = m;
}

// ============================================================ one dog
const T = new Float32Array(NC), W = new Float32Array(NC), FT = new Float32Array(20);
const OW = [.27, .77, 0, .5], OG = [.52, .64, 0, .12]; // phase of touch-down: walk (four-beat), gallop; FL FR HL HR
const ease = u => u * u * (3 - 2 * u), bump = u => sin(PI * clamp(u, 0, 1));
const barkP = x => x < 0 || x > .34 ? 0 : x < .07 ? x / .07 : 1 - ease((x - .07) / .27);
class Dog {
  constructor(bi) {
    const B = this.B = dogGeo(bi), bones = []; for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; bones.push(b); } this.M = bones.map(b => b.matrixWorld);
    const s = this.mesh = new THREE.SkinnedMesh(B.geo, dogMat()); s.bindMode = 'detached'; s.bind(new THREE.Skeleton(bones, B.inv), new M4()); s.castShadow = s.receiveShadow = true; s.boundingSphere = B.geo.boundingSphere; s.visible = false; s.scale.setScalar(B.s); const ol = addOutline(s, .02); ol.geometry = B.skin; ol.material = outMat(ol.material);
    this.C = new Float32Array(NC); this.px = new Float32Array(4); this.py = new Float32Array(4); this.pz = new Float32Array(4); this.ax = new Float32Array(4); this.az = new Float32Array(4); this.st = new Uint8Array(4); this.u = new Float32Array(4); this.dog = null; this.seen = false;
  }
  attach(d) { this.dog = d; this.fresh = true; this.seed = ((d.seed || 1) % 997) / 997 * 40; this.wag = this.seed; this.kind = (d.seed || 0) % 3 === 0 ? LD : LC; this.vx = this.vz = this.sp = this.tr = this.ox = this.oz = 0; this.ls = null; this.phi = (d.gait || 0) / 1.1 + this.seed; this.cs = this.cv = 0; }
  target(d, dt, t, sim) {
    const B = this.B, S = d.state, sd = this.seed, st = d.t || 0; T.fill(0); T[EY] = 1; T[WA] = .16; T[WF] = 5; T[HP] = .06; T[EL] = T[ER] = 0; let k = 7, ta = 0;
    const cat = sim.cat; let look = 0, lp = 0; if (cat) { const dx = cat.x - d.x, dz = cat.z - d.z, dl = hypot(dx, dz); look = clamp(angDiff(this.yaw, Math.atan2(dx, dz)), -1.5, 1.5); lp = clamp((B.J.hea[1] * B.s - (cat.y - d.y + .6)) / max(.7, dl), -.7, .6); }
    const slow = noise(t * .55, sd), hold = sign(slow) * smooth(.12, .4, abs(slow)); // looks one way, holds, looks the other way
    switch (S) {
      case 'idle': T[JO] = .55; T[TO] = 1; T[PN] = 1; T[NY] = hold * .5; T[HY] = hold * .45; T[NP] = -.05 + .1 * noise(t * .3, sd + 5); T[EL] = T[ER] = .25; T[TP] = .25; T[WA] = .4; T[WF] = 7; T[HT] = .1 * noise(t * .4, sd + 9); break;
      case 'sniff': { const s = sin(t * 1.9 + sd), r = 1 + (B.lr - 1) * .9; T[NP] = 1.5 * r; T[HP] = -.05 - .08 * sin(t * 9 + sd) * .5; T[CP] = .16; T[CY] = .05; T[BZ] = -.04; T[NY] = s * .35; T[HY] = s * .25; T[EL] = T[ER] = .1; T[TP] = .55; T[WA] = .42; T[WF] = 11; T[SY] = s * .12; break; }
      case 'sleep': { const br = sin(t * 1.5 + sd); T[EY] = 0; T[WA] = 0; k = 3.4; T[EL] = T[ER] = -.1 + .25 * smooth(.985, 1, sin(t * .9 + sd)); T[this.kind] = 1; if (this.kind === LC) { T[CY] = B.belly - .03; T[CR] = .14; T[SY] = 1.2; T[NP] = 2.4; T[HP] = -2.2; T[HT] = 0; T[TP] = -.75 - B.tp; T[TY] = -1.5; T[TC] = -B.tc; } else { T[CY] = B.belly - .045; T[NP] = 2.3; T[HP] = -2.12; T[NY] = .15; T[HY] = .12; T[HT] = .1; T[TP] = -.5 - B.tp; T[TY] = .5; } T[CY] -= .012 * br; break; }
      case 'walk': T[WA] = .38; T[WF] = 6.5; T[TP] = .2; T[NP] = .16; T[HP] = -.06; T[NY] = hold * .22; T[HY] = hold * .22; T[JO] = .22; T[TO] = .5; T[PN] = .5; break;
      case 'alert': k = 15; T[NP] = -.42; T[HP] = .3 + lp * .5; T[CP] = -.07; T[CY] = -.02; T[BZ] = .035; T[EL] = T[ER] = 1; T[TP] = max(0, .95 - B.tp); T[TC] = -.05; T[WA] = .035; T[WF] = 34; T[PL] = smooth(.12, .34, st); T[NY] = look * .5; T[HY] = look * .5; break;
      case 'chase': k = 9; T[NP] = .42; T[HP] = -.3 + lp * .3; T[EL] = T[ER] = -.55; T[TP] = .3 - B.tp * .6; T[TC] = -.06; T[WA] = .1; T[WF] = 9; T[JO] = .5; T[TO] = .9; T[NY] = look * .4; T[HY] = look * .4; break;
      case 'baffled': { const s = sin(st * 3.1 + .4), tilt = sin(st * 2.05); k = 9; T[NP] = -.34; T[HP] = -.12 + .15 * sin(st * 2.3); T[NY] = s * .5; T[HY] = s * .3; T[HT] = tilt > 0 ? .55 : -.45; T[EL] = tilt > 0 ? 1 : .1; T[ER] = tilt > 0 ? .1 : 1; T[TP] = -.35; T[WA] = .22; T[WF] = 4; ta = s * .7; break; }
      case 'sated': k = 5.5; T[LS] = 1; T[CY] = B.belly - .045; T[NP] = -.05; T[HP] = .06; T[NY] = hold * .3; T[EL] = T[ER] = -.12; T[TP] = -.05 - B.tp * .75; T[WA] = .75; T[WF] = 11; T[EY] = .55; T[HT] = .16 * sin(t * 1.3 + sd); if (st < .9) { T[JO] = .3 + .3 * sin(t * 17); } else { T[JO] = .6; T[TO] = 1; T[PN] = 1; } break;
      case 'flee': k = 10; T[NP] = .5; T[HP] = -.25; T[EL] = T[ER] = -1; T[TP] = -1.35 - B.tp; T[TC] = -.32 - B.tc; T[WA] = 0; T[CY] = .05; T[CP] = -.04; T[EY] = 1.15; break;
    }
    this.turn = ta; return k;
  }
  update(dt, t, sim, gy) {
    const d = this.dog, B = this.B, C = this.C, s = B.s, J = B.J, S = d.state, st = d.t || 0; if (this.fresh) { this.yaw = d.face; this.turn = 0; this.x = d.x; this.z = d.z; this.y = d.y || 0; }
    const k = this.target(d, dt, t, sim);
    // where the body is drawn: the sim's place + a little wandering about while it sniffs
    const sn = S === 'sniff' ? 1 : 0, wx = sn * .26 * sin(st * 1.15), wz = sn * .10 * (1 - cos(st * 1.15)), cf = cos(d.face), sf = sin(d.face), k1 = 1 - exp(-3 * dt); this.ox += (wx * sf + wz * cf - this.ox) * k1; this.oz += (wx * cf - wz * sf - this.oz) * k1;
    const nx = d.x + this.ox, nz = d.z + this.oz; let mx = nx - this.x, mz = nz - this.z; if (hypot(mx, mz) > 1.2) { this.fresh = true; mx = mz = 0; } this.x = nx; this.z = nz; this.y = d.y || 0;
    const yaw0 = this.yaw; this.yaw += angDiff(this.yaw, d.face + this.turn) * (this.fresh ? 1 : 1 - exp(-(S === 'baffled' ? 4 : 16) * dt)); const cy = cos(this.yaw), sy = sin(this.yaw);
    if (dt > 1e-5) { const q = 1 - exp(-12 * dt); this.vx += (mx / dt - this.vx) * q; this.vz += (mz / dt - this.vz) * q; this.tr += (clamp((this.yaw - yaw0) / dt, -7, 7) - this.tr) * q; } const sp = this.sp = hypot(this.vx, this.vz), gl = smooth(2.1, 3.7, sp / s), mv = smooth(.12, .7, sp), moving = sp > .14;
    T[SY] += S === 'sleep' ? 0 : clamp(this.tr * .13, -.5, .5); if (S === 'walk' || S === 'chase' || S === 'flee') T[NY] += clamp(this.tr * .1, -.4, .4);
    if (this.fresh) C.set(T); else for (let i = 0; i < NC; i++) C[i] += (T[i] - C[i]) * (1 - exp(-dt * (i === SY || i === JO || i === TO ? 9 : i >= LS && i <= LD || i === CY ? min(k, 8) : k))); W.set(C);
    // gait
    const stride = lerp(1.08, 2.35, gl) * s * lerp(1, B.lr, .6), duty = lerp(.62, .29, gl); this.phi += hypot(mx, mz) / stride; const ph = this.phi, li = clamp(C[LS] + C[LC] + C[LD], 0, 1), w2 = sin(ph * TAU * 2), w1 = sin(ph * TAU), gw = gl * mv * (1 - li), ww = (1 - gl) * mv * (1 - li);
    W[CY] += ww * (.028 + .012 * w2) + gw * (B.lr < .9 ? .45 : 1) * (.075 - .055 * cos(TAU * (ph - .42)) - .02 * cos(2 * TAU * (ph - .42))); W[CR] += ww * .035 * w1; W[SW] = ww * .055 * sin(ph * TAU + .6); W[NP] += ww * .05 * sin(ph * TAU * 2 + 1);
    const fx = cos(TAU * (ph - .95)); W[SF] += gw * (.62 * fx + .05); W[CP] += gw * .15 * sin(TAU * (ph - .52)); W[NP] -= gw * (.3 * fx + .16 * sin(TAU * (ph - .52))); W[HP] -= gw * .22 * fx; const flop = gw * .32 * sin(TAU * (ph - .2)) + ww * .1 * w2; if (S !== 'flee') { W[EL] += flop; W[ER] += flop; } W[TP] += gw * .3 * sin(TAU * (ph + .1)) * (S === 'flee' ? .2 : 1);
    // voice: the sim barks at the start of 'alert', then every .625 s of the chase; whines every .9 s while baffled
    let bk = 0; if (S === 'alert') bk = max(barkP(st), .75 * barkP(st - .42)); else if (S === 'chase') bk = barkP(fract((d.chaseT ?? st) * 1.6) / 1.6); else if (S === 'baffled' && st > .6) { const q = barkP((fract(st * 1.1) / 1.1) * .62); W[JO] += q * .28; W[HP] -= q * .3; W[NP] -= q * .1; }
    if (bk) { W[JO] = max(W[JO], bk * 1.15); W[TO] *= 1 - bk * .6; W[HP] -= bk * .34; W[NP] -= bk * .1; W[CP] -= bk * .07 * (1 - gw); W[BZ] += bk * .06 * (1 - gw); W[CY] -= bk * .035; }
    const pant = W[PN] * sin(t * 17 + this.seed); W[JO] += pant * .1; W[TO] += pant * .12; const br = S === 'sleep' ? .05 * sin(t * 1.5 + this.seed) : W[PN] > .3 ? .02 * sin(t * 17 + this.seed) : .015 * sin(t * 3 + this.seed); const bl = fract(t * .23 + this.seed) < .025; if (bl) W[EY] = min(W[EY], .06);
    this.wag += dt * C[WF]; for (let i = 0; i < 4; i++) tailW[i] = C[WA] * (i ? .55 : 1) * sin(this.wag - i * .55) * (B.tl < .3 ? 1.6 : 1); W[SW] += C[WA] * .07 * sin(this.wag) * (C[WF] > 9 && C[WF] < 20 ? 1 : .3);
    { const a = clamp(-gw * .9 - ww * .15 + .35 * gw * sin(TAU * ph), -1.2, 1.2) + bk * .5; this.cv += ((a - this.cs) * 90 - this.cv * 6) * dt; this.cs += this.cv * dt; chainA = this.cs + li * .5; chainB = this.cs * .5 - this.cv * .03 + li * .9; }
    trunk(B, W, this.M, false);
    // paws
    const bf = B.bindF, L = B.lie, kt = max(.01, C[LS] + C[LC] + C[LD]), dx = moving ? this.vx / sp : 0, dz = moving ? this.vz / sp : 0; let sw = 0; for (let i = 0; i < 4; i++) sw += this.st[i];
    for (let i = 0; i < 4; i++) {
      const o = i * 5, front = i < 2, low = B.lr < .9 && !front ? lerp(1, .4, gl) : 1, hx = bf[o] * lerp(1, .72, gl * mv) * s, hz = (bf[o + 2] + W[BZ] * .3 * mv) * s, Hx = this.x + hx * cy + hz * sy, Hz = this.z - hx * sy + hz * cy, a = fract(ph - lerp(OW[i], OG[i], gl)), inS = moving && a >= duty, pu = (a - duty) / (1 - duty);
      if (this.fresh) { this.px[i] = Hx; this.pz[i] = Hz; this.py[i] = gy(Hx, Hz); this.st[i] = 0; if (moving) { this.px[i] += dx * stride * duty * .5; this.pz[i] += dz * stride * duty * .5; } }
      const er = hypot(this.px[i] - Hx, this.pz[i] - Hz); if (!this.st[i]) { if (li > .5) { this.px[i] = Hx; this.pz[i] = Hz; this.py[i] = this.y; } else if (moving ? inS && pu < .6 || er > .62 * s : er > .085 && sw < 2 && !(this.st[i ^ 1]) && !this.st[i ^ 2]) { this.st[i] = 1; this.u[i] = 0; this.ax[i] = this.px[i]; this.az[i] = this.pz[i]; sw++; } }
      let x = this.px[i], z = this.pz[i], y = this.py[i], al = front ? B.aF : B.aH, fp = 0; const sb = clamp(((x - Hx) * -dx + (z - Hz) * -dz) / max(.1, stride * duty * .5), -1, 1) * mv;
      if (this.st[i]) {
        let u = this.u[i]; u = this.u[i] = min(1, inS ? max(u + dt * .5, pu) : u + dt / (moving ? .07 : .21)); const f = moving ? ((1 - u) * (1 - duty) + duty * .5) * stride : 0, tx = Hx + dx * f, tz = Hz + dz * f, e = ease(u), g = gy(tx, tz); x = lerp(this.ax[i], tx, e); z = lerp(this.az[i], tz, e); y = lerp(y, g, e) + bump(u ** .85) * (moving ? lerp(.12, .24, gl) * low : .075) * s; const m = moving ? 1 : .4;
        al += lerp(.42 * mv, -.12, u) + bump(u) * lerp(.75, 1.15, gl) * m * low; fp = lerp(.5 * mv, 0, u) + bump(u * .95) * .95 * m; if (u >= 1) { this.st[i] = 0; this.px[i] = tx; this.pz[i] = tz; this.py[i] = g; }
      } else { al += sb > 0 ? sb * .42 : sb * .12; fp = max(0, sb - .4) * .83; }
      const rx = (x - this.x) / s, rz = (z - this.z) / s; FT[o] = rx * cy - rz * sy; FT[o + 1] = (y - this.y) / s + J.pawF[1]; FT[o + 2] = rx * sy + rz * cy; FT[o + 3] = al; FT[o + 4] = fp;
      if (i === (this.seed % 1 < .5 ? 0 : 1)) { const p = C[PL]; if (p > .01) { FT[o + 1] += p * .27; FT[o + 2] += p * .02; FT[o + 3] += p * 1.15; FT[o + 4] += p * 1.35; } }
      if (li > .004) { let X = 0, Y = 0, Z = 0, A = 0, P = 0; for (let q = 0; q < 3; q++) { const w = C[LS + q] / kt; X += L[q][o] * w; Y += L[q][o + 1] * w; Z += L[q][o + 2] * w; A += L[q][o + 3] * w; P += L[q][o + 4] * w; } const pv = front ? J.che : J.pel; vT.set(X - pv[0], Y - pv[1], Z - pv[2]).applyMatrix4(this.M[front ? CHE : PEL]); const e = ease(li); FT[o] = lerp(FT[o], vT.x, e); FT[o + 1] = lerp(FT[o + 1], vT.y, e); FT[o + 2] = lerp(FT[o + 2], vT.z, e); FT[o + 3] = lerp(FT[o + 3], A, e); FT[o + 4] = lerp(FT[o + 4], P, e); }
    }
    legs(B, W, FT, this.M); scaleCol(this.M[RIB], 0, 1 + br); this.fresh = false;
    const m = this.mesh; m.position.set(this.x, this.y, this.z); m.rotation.y = this.yaw;
  }
}

// ============================================================ small fry: instanced, deformed in the vertex shader
/** one InstancedMesh; `glsl` defines void deform(inout vec3 p, inout vec3 n) using the instanced vec4 iA, iB; shadows deform too */
function swarm(geo, cap, glsl, attrs, rim) {
  const pre = `#include <common>\nattribute vec4 iA, iB; ${attrs}\n${glsl}`, a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iA', a); geo.setAttribute('iB', b);
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), { rim, cutaway: .95 }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = sh => {
    base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', pre + '\nattribute float aGlow; varying float vGl;').replace('#include <beginnormal_vertex>', 'vec3 dP = position, objectNormal = normal; deform(dP, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = dP; vGl = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGl;').replace('#include <opaque_fragment>', '{ float gn = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*.07*(.3+.7*gn) + diffuseColor.rgb*vGl*1.6; }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + attrs; const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false;
  const sm = M => { M.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', pre).replace('#include <begin_vertex>', 'vec3 transformed = position, dN = normal; deform(transformed, dN);'); }; M.customProgramCacheKey = () => 'sh' + attrs; return M; };
  m.customDepthMaterial = sm(new THREE.MeshDepthMaterial()); m.customDistanceMaterial = sm(new THREE.MeshDistanceMaterial()); return { m, a, b };
}
const ROT = 'void rx(inout vec3 p, inout vec3 n, float a, float y, float z){ float c=cos(a), s=sin(a); p.y-=y; p.z-=z; p.yz=vec2(p.y*c-p.z*s, p.y*s+p.z*c); p.y+=y; p.z+=z; n.yz=vec2(n.y*c-n.z*s, n.y*s+n.z*c); }\n';
function ratGeo() {
  const L = [lump([0], [0, .088, -.075], [0, .076, .05], .074, .056, { f: [.86, 1, 1], k: .04 }), lump([0], [0, .078, .06], [0, .058, .165], .046, .015, { k: .03, tag: 'head' })]; for (const s of [1, -1]) L.push(lump([0], [s * .027, .104, .085], [s * .034, .117, .08], .017, .015, { f: [1, 1, .6], k: .01, tag: 'ear' }), lump([0], [s * .045, .06, -.075], [s * .05, .015, -.05], .034, .013, { k: .02, tag: 'leg' }), lump([0], [s * .032, .05, .06], [s * .036, .013, .075], .02, .012, { k: .02, tag: 'leg' }));
  const m = new Mesher().flesh(L, .0145, (c, x, y, z, nx, ny, nz, t) => { c.set(0x5b5149); mixc(c, H(0x37322f), smooth(.09, .15, y)); if (ny < -.2) mixc(c, H(0x857a6c), .7); if (t === 'ear' || t === 'leg' && y < .025) c.set(0x84625b); if (t === 'head' && z > .163) c.set(0x9a6f66); });
  const ball = new THREE.SphereGeometry(1, 6, 5); for (const s of [1, -1]) { m.part(ball, 0, at(s * .029, .083, .116, 0, 0, 0, .0105), 0x050404); m.part(ball, 0, at(s * .034, .089, .121, 0, 0, 0, .005), 0xffc98a, .7); } const n0 = m.n, leg = []; for (let i = 0; i < n0; i++) { const x = m.P[i * 3], z = m.P[i * 3 + 2]; leg.push(m.T[i] === 'leg' ? (z > 0 ? 1 : 3) + (x < 0 ? 1 : 0) : 0, 0); }
  const N = 12, K = 5; _c.set(0x8d6a62); for (let i = 0; i <= N; i++) for (let j = 0; j < K; j++) { const u = i / N, a = j / K * TAU, r = lerp(.0165, .006, u), y = .05 * (1 - u) ** 2 + .012 + .006 * (1 - u); m.vert(cos(a) * r, y + sin(a) * r, -.125 - u * .36, cos(a), sin(a), 0, _c.r, _c.g, _c.b, [0, 0, 0, 0], [1, 0, 0, 0]); leg.push(0, max(u, .001)); if (i < N) { const p = n0 + i * K + j, q = n0 + i * K + (j + 1) % K; m.I.push(p, p + K, q, q, p + K, q + K); } }
  const g = m.build(false); g.setAttribute('aR', new THREE.Float32BufferAttribute(leg, 2)); return g;
}
// iA: run amount, phase, sit up 0..1, tail time; iB: nose twitch, head yaw
const RAT_GLSL = ROT + `void deform(inout vec3 p, inout vec3 n){
  float run=iA.x, ph=iA.y, sit=iA.z, tt=aR.y, lg=aR.x;
  if (lg > .5) { float k=clamp((.062-p.y)/.05,0.,1.), a=ph+(lg<1.5?0.:lg<2.5?.9:lg<3.5?3.1:4.0); p.z+=run*k*.05*cos(a); p.y+=run*k*.03*max(0.,sin(a)); }
  float hz=smoothstep(.06,.12,p.z); p.x+=hz*iB.y*(p.z-.06); p.y+=hz*iB.x*(p.z-.06);
  if (tt > 0.) { p.x+=tt*(.085*sin(iA.w-tt*4.2)*(1.-run*.55)+.05*run*sin(ph-tt*5.)); p.y+=run*tt*.03*(1.-tt*.4); }
  else { p.y+=run*(.014*sin(ph+p.z*13.)+.006); p.y*=1.-.1*run*step(lg,.5)*(.5+.5*sin(ph*1.+1.)); if (lg < 2.5) { float w=smoothstep(-.1,.05,p.z); rx(p,n,-sit*1.12*w,.055,-.065); float w2=smoothstep(.13,.2,p.y)*sit*step(-.12,p.z); rx(p,n,.55*w2,.15,-.02); } }
}`;
const WS = .046, WY = .155, W1 = .15; // wing: shoulder x and y, length of the arm
function pigeonGeo() {
  const L = [lump([0], [0, .135, .035], [0, .118, -.075], .074, .046, { k: .03 }), lump([0], [0, .15, .055], [0, .222, .088], .05, .031, { k: .035, tag: 'neck' }), lump([0], [0, .23, .092], [0, .229, .104], .034, .029, { k: .02, tag: 'head' }), lump([0], [0, .115, -.08], [0, .098, -.18], .034, .044, { f: [1, .3, 1], k: .03, tag: 'tail' })];
  const m = new Mesher().flesh(L, .0145, (c, x, y, z, nx, ny, nz, t) => { c.set(0x76828f); if (ny < 0) mixc(c, H(0x8d97a0), .4); if (t === 'neck' || y > .17) { c.set(0x47556a); const g = n3(x * 40, y * 40, z * 40); mixc(c, g > .5 ? H(0x3f7263) : H(0x71507a), smooth(.155, .175, y) * smooth(.215, .195, y) * .85); } if (t === 'head') c.set(0x55647a); if (t === 'body' && z < -.05 && ny > .2) c.set(0xb3b8bb); if (t === 'tail') c.set(z < -.175 ? 0x2c3238 : 0x75808b); });
  const ball = new THREE.SphereGeometry(1, 6, 5), cone = new THREE.ConeGeometry(1, 1, 5), O = [], A = []; m.part(cone, 0, at(0, .222, .149, PI / 2 + .25, 0, 0, .012, .045, .011), 0x3a3634); m.part(ball, 0, at(0, .231, .133, 0, 0, 0, .012, .009, .012), 0xb9b4aa); for (const s of [1, -1]) { m.part(ball, 0, at(s * .028, .238, .112, 0, 0, 0, .0095), 0xd2703a, .5); }
  const nb = m.n; for (let i = 0; i < nb; i++) { O.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); A.push(0, 0); }
  const leg = new THREE.CylinderGeometry(1, 1, 1, 5), n1 = m.n; for (const s of [1, -1]) { m.part(leg, 0, at(s * .03, .038, -.005, 0, 0, 0, .0095, .076, .0095), 0x9c5348); m.part(leg, 0, at(s * .031, .008, .012, PI / 2, 0, 0, .017, .05, .008), 0x9c5348); } for (let i = n1; i < m.n; i++) { O.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); A.push(0, m.P[i * 3] > 0 ? 1 : 2); }
  // wings: position = folded along the flank, aO = spread flat, two layers that meet at the rim
  const NS = 9, NCH = 4, spread = (s, c) => { const lead = .062 + .035 * sin(min(s * 1.5, 1) * PI * .5) - .10 * s * s * s, ch = lerp(.135, .125, s) * sqrt(max(0, 1 - s ** 5)) + .008; return [WS + .34 * s, lead - ch * c]; }, fold = (s, c) => { const z = .068 - .245 * s, k = lerp(1, .5, s * s), a = lerp(1.75 - .55 * s, .36, c) * (1 + .1 * sin(s * PI)); return [sin(a) * .083 * k + .004, .127 - .012 * s + cos(a) * .086 * k, z - .02 * c]; };
  for (const sd of [1, -1]) for (const up of [1, -1]) {
    const o = m.n; for (let i = 0; i <= NS; i++) for (let j = 0; j <= NCH; j++) {
      const s = i / NS, c = j / NCH, e = (i === 0 || i === NS || j === 0 || j === NCH) ? 0 : 1, q = fold(s, c), r = spread(s, c), a = lerp(1.6, .4, c), nx = sin(a) * sd, ny = cos(a), th = up * e * .007;
      _c.set(up > 0 ? 0x8f9aa5 : 0xb4babd); if (up > 0) { if (s > .62 || s > .5 && c > .8) _c.set(0x4a525c); if (c > .38 && c < .62 && s < .72 && s > .12) _c.set(0x353b44); if (c > .62 && c < .9 && s < .62) _c.set(0xc3c8ca); } const sh = .92 + .16 * h3(i, j, sd); m.vert(q[0] * sd + nx * th, q[1] + ny * th, q[2], nx * up, ny * up, 0, _c.r * sh, _c.g * sh, _c.b * sh, [0, 0, 0, 0], [1, 0, 0, 0]); O.push(r[0] * sd, WY + th, r[1]); A.push(sd * (up > 0 ? 1 : 2), 0);
      if (i < NS && j < NCH) { const p = o + i * (NCH + 1) + j, Q = p + NCH + 1; if (sd * up > 0) m.I.push(p, Q, p + 1, Q, Q + 1, p + 1); else m.I.push(p, p + 1, Q, Q, p + 1, Q + 1); }
    }
  }
  const g = m.build(false); g.setAttribute('aO', new THREE.Float32BufferAttribute(O, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 2)); return g;
}
// iA: arm angle, hand angle, spread 0..1, tuck legs 0..1; iB: bow (peck), head bob, leg phase, leg swing
const PIGEON_GLSL = ROT + `void deform(inout vec3 p, inout vec3 n){
  if (aW.x != 0.) { float sd=sign(aW.x); vec3 q=aO; q.x*=sd; float x=q.x-${WS}, y=q.y-${WY}, h=max(0.,x-${W1}), a=iA.x, b=iA.x+iA.y; x=min(x,${W1}); q.x=${WS}+cos(a)*x+cos(b)*h-sin(a)*y; q.y=${WY}+sin(a)*x+sin(b)*h+cos(a)*y; float k=h>0.?b:a; vec3 m=vec3(-sin(k)*sd,cos(k),0.)*(abs(aW.x)>1.5?-1.:1.); q.x*=sd; p=mix(p,q,iA.z); n=normalize(mix(n,m,iA.z)); }
  if (aW.y > .5) { float k=clamp((.075-p.y)/.07,0.,1.), a=iB.z+(aW.y>1.5?3.1416:0.); p.z+=iB.w*k*.04*cos(a); p.y+=iB.w*k*.025*max(0.,sin(a)); p.y=mix(p.y,.09+(p.y-.09)*.25,iA.w); p.z-=iA.w*.05; }
  else { float h=smoothstep(.15,.205,p.y)*step(0.,p.z)*(aW.x==0.?1.:0.); p.z+=h*iB.y; rx(p,n,h*iB.x*.35,.17,.06); rx(p,n,iB.x,.10,0.); }
}`;

// ============================================================ module
export function createAnimals(scene) {
  const dogs = [], pool = [], fry = new Map(), mt = new M4(), ps = new V3(), qt = new Q4(), sc = new V3(), CAP = 64; let roads = null, level = null;
  for (let i = 0; i < BREEDS.length; i++) dogGeo(i); // all breeds now, so no hitch when the first dog of a kind appears
  const rats = swarm(ratGeo(), CAP, RAT_GLSL, 'attribute vec2 aR;', { color: 0xa9bfe6, strength: .7, power: 2 }), birds = swarm(pigeonGeo(), CAP, PIGEON_GLSL, 'attribute vec3 aO; attribute vec2 aW;', { color: 0xa9bfe6, strength: .45, power: 2.2 }); scene.add(rats.m, birds.m);
  const ground = (x, z) => { if (roads) for (let i = 0; i < roads.length; i++) { const r = roads[i]; if (r.kind === 'road' && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return r.y; } return 0; };
  const release = i => { const v = dogs[i]; v.dog = null; v.mesh.visible = false; pool.push(v); dogs[i] = dogs[dogs.length - 1]; dogs.pop(); };
  const acquire = d => { const bi = d.kind === 'watchdog' ? 4 : (d.coat | 0) & 3; let v = null; for (let i = 0; i < pool.length; i++) if (pool[i].B.bi === bi) { v = pool[i]; pool[i] = pool[pool.length - 1]; pool.pop(); break; } if (!v) { v = new Dog(bi); scene.add(v.mesh); } v.attach(d); dogs.push(v); return v; };
  /** view state of a rat or a pigeon, created once per entity */
  const mind = e => { let m = fry.get(e); if (!m) { m = { s: fry.size * 2.399 % 40, ph: fry.size * 1.7, a: 0, b: 0, c: 0, face: e.face || 0, tw: 0, st: e.state, t: 0, x: e.x, z: e.z, k: .92 + .18 * fract(fry.size * .618) }; fry.set(e, m); } return m; };
  const put = (S, i, x, y, z, face, pitch, roll, k, a0, a1, a2, a3, b0, b1, b2, b3) => { qt.setFromEuler(eu.set(pitch, face, roll, 'YXZ')); mt.compose(ps.set(x, y, z), qt, sc.set(k, k, k)); S.m.setMatrixAt(i, mt); const A = S.a.array, B = S.b.array, o = i * 4; A[o] = a0; A[o + 1] = a1; A[o + 2] = a2; A[o + 3] = a3; B[o] = b0; B[o + 1] = b1; B[o + 2] = b2; B[o + 3] = b3; };
  const done = (S, n) => { S.m.count = n; S.m.visible = n > 0; if (n) { S.m.instanceMatrix.needsUpdate = S.a.needsUpdate = S.b.needsUpdate = true; } };
  const near = (e, c) => !c || (e.x - c.x) ** 2 + (e.z - c.z) ** 2 < HIDE * HIDE;
  function rat(q, dt, t, i) {
    const m = mind(q), run = q.state === 'run' || q.state === 'flee', sp = q.state === 'flee' ? 6 : 3; m.a = damp(m.a, run ? 1 : 0, 14, dt); m.ph += dt * (run ? sp * 7.5 : 3); m.tw += dt * (run ? 7 : 1.6); m.face += angDiff(m.face, q.face) * (1 - exp(-16 * dt));
    const sit = q.state === 'nose' ? smooth(-.25, .25, sin(t * .9 + m.s * 3)) : 0; m.b = damp(m.b, sit, 8, dt); const nose = 1 - m.a, tw = nose * (.10 * sin(t * 31 + m.s) * (sin(t * 5 + m.s) > -.2 ? 1 : .2)), yaw = nose * .5 * noise(t * 1.6, m.s) + m.a * .12 * sin(m.ph * .5);
    put(rats, i, q.x, q.y ?? 0, q.z, m.face + m.a * .1 * sin(m.ph * .5), 0, 0, 1.08 * m.k, m.a, m.ph, m.b, m.tw + m.s, tw, yaw, 0, 0);
  }
  function pigeon(q, dt, t, i) {
    const m = mind(q); if (m.st !== q.state) { m.st = q.state; m.t = 0; m.a = 0; } m.t += dt; m.face += angDiff(m.face, q.face) * (1 - exp(-10 * dt)); const k = m.k; let a1 = 0, a2 = 0, op = 0, tk = 0, bow = 0, bob = 0, sw = 0, pitch = 0, roll = 0;
    if (q.state === 'fly') { const T = m.t, f = T < .55 ? 1 : T < 2.2 ? .8 : .8 - .8 * smooth(.2, .5, sin(T * 2.1 + m.s)); m.ph += dt * (T < .5 ? 58 : 44); const s = sin(m.ph), amp = T < .6 ? 1.25 : .85; a1 = lerp(.22, s * amp + .12, f); a2 = lerp(-.1, sin(m.ph - 1.1) * amp * .75 - .12, f); op = smooth(0, .09, T); tk = smooth(.08, .3, T); pitch = lerp(-.75, -.18, smooth(.1, .8, T)); bob = .012; roll = .12 * sin(T * 3 + m.s); m.c = 1; }
    else if (q.state === 'return') { const u = clamp((q.t ?? m.t) / 1.8, 0, 1), f = smooth(.62, .8, u); m.ph += dt * 50; a1 = lerp(.3 + .05 * sin(t * 9 + m.s), sin(m.ph) * .95 + .25, f); a2 = lerp(-.14, sin(m.ph - 1.1) * .7 - .1, f); op = 1; tk = 1 - smooth(.7, .95, u); pitch = lerp(.12, -.7, f); roll = .1 * sin(t * 2.3 + m.s) * (1 - f); m.c = 1; }
    else {
      m.c = damp(m.c, 0, 11, dt); op = m.c; a1 = m.c * .7; const walk = q.v > .05; if (walk) m.ph += dt * 15; sw = walk ? 1 : 0; const c = fract(m.ph / TAU); bob = walk ? (c < .5 ? lerp(-.022, .026, smooth(0, .16, c)) : c < 1 ? lerp(.026, -.022, (c - .5) * 2) : 0) : 0;
      const cy = fract(t * .33 + m.s), pk = !walk && cy < .62 ? max(0, sin(fract(cy / .62 * 3) * PI)) ** .8 : 0; m.b = damp(m.b, pk, 22, dt); bow = m.b * 1.18; m.tw = damp(m.tw, walk || cy < .62 ? 0 : sin(floor(t * 1.7 + m.s) * 2.4) * .35, 14, dt);
    }
    put(birds, i, q.x, q.y, q.z, m.face + (q.state === 'peck' ? m.tw : 0), pitch, roll, 1.02 * k, a1, a2, op, tk, bow, bob, m.ph, sw);
  }
  return {
    /** meshes, for tests */
    dogs, rats: rats.m, birds: birds.m,
    update(dt, t, sim) {
      if (sim.level !== level) { this.clear(); level = sim.level; roads = level?.floors || null; } const c = sim.cat; let n = 0;
      for (let i = 0; i < dogs.length; i++) dogs[i].seen = false;
      if (sim.dogs) for (const d of sim.dogs) { if (!near(d, c)) continue; let v = null; for (let i = 0; i < dogs.length; i++) if (dogs[i].dog === d) { v = dogs[i]; break; } v ||= acquire(d); v.seen = true; v.update(dt, t, sim, ground); v.mesh.visible = true; }
      for (let i = dogs.length - 1; i >= 0; i--) if (!dogs[i].seen) release(i);
      n = 0; if (sim.rats) for (const q of sim.rats) if (q.out && n < CAP && near(q, c)) rat(q, dt, t, n++); done(rats, n);
      n = 0; if (sim.pigeons) for (const q of sim.pigeons) if (q.state !== 'away' && n < CAP && near(q, c)) pigeon(q, dt, t, n++); done(birds, n);
    },
    clear() { for (let i = dogs.length - 1; i >= 0; i--) release(i); fry.clear(); done(rats, 0); done(birds, 0); level = null; },
  };
}
