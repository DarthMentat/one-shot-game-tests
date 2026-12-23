// The lamplighter, part 1: his body, clothes, tools and lantern as geometry. Everything hangs on one skeleton and is rebuilt when an upgrade changes how he looks.
// Mannequin space: feet y 0, crown 2.6, front +z, left +x, arms hanging. Vertex colours are the real colours; aMt says what the stuff is.
import { THREE, clamp, lerp, smooth } from './shared.js';

const { sin, cos, abs, max, min, hypot, PI, sign, pow, atan2 } = Math, V3 = THREE.Vector3;
export const PEL = 0, CHE = 1, HED = 2, UAL = 3, FAL = 4, HAL = 5, UAR = 6, FAR = 7, HAR = 8, THL = 9, SHL = 10, FTL = 11, THR = 12, SHR = 13, FTR = 14, SK = 15, NSK = 8, BAG = SK + NSK * 2, TA1 = BAG + 1, TA2 = BAG + 2, POL = BAG + 3, HTB = BAG + 4, SPA = BAG + 5, CAN = BAG + 6, WFL = BAG + 7, COG = BAG + 8, NB = BAG + 9;
const CLOTH = 0, GLOW = 1, METAL = 2, LEATHER = 3, SKIN = 4;
export const SHX = .335, HPX = .135, GRIP = .13, HIPY = 1.28, ANK = .13, L1 = .58, L2 = .57, ARM = .43, FORE = .41, WAIST = 1.42, MIDY = 1.06, HEMY = .66;
const R0 = []; const rest = (i, x, y, z = 0) => { R0[i] = [x, y, z]; };
rest(PEL, 0, 1.3); rest(CHE, 0, 1.55); rest(HED, 0, 2.13); for (const [u, s] of [[UAL, 1], [UAR, -1]]) { rest(u, s * SHX, 2.02); rest(u + 1, s * SHX, 2.02 - ARM); rest(u + 2, s * SHX, 2.02 - ARM - FORE); } for (const [u, s] of [[THL, 1], [THR, -1]]) { rest(u, s * HPX, HIPY); rest(u + 1, s * HPX, .7); rest(u + 2, s * HPX, ANK); }
/** coat skirt: eight panels round the hips, two joints each. Angle of panel i from the front toward the left */
export const panelA = i => (i + .5) * PI * 2 / NSK;
export const SKR = (y, a) => { const k = smooth(1.45, HEMY, y), rx = .278 + .13 * k, rz = .222 + .165 * k; return [rx * sin(a), rz * cos(a) - .012]; };
for (let i = 0; i < NSK; i++) { const a = panelA(i); for (let j = 0; j < 2; j++) { const y = j ? MIDY : WAIST, q = SKR(y, a); rest(SK + i * 2 + j, q[0], y, q[1]); } }
export const BAGP = [-.3, 1.36, -.09], TAILP = [-.12, 2.1, -.19], TAILL = [.3, .32];
rest(BAG, ...BAGP); rest(TA1, ...TAILP); rest(TA2, TAILP[0], TAILP[1] - TAILL[0], TAILP[2]); rest(POL, 0, 0); rest(HTB, 0, 2.5); rest(SPA, 0, 0); rest(CAN, 0, 0); rest(WFL, 0, 0); rest(COG, 0, 0);
export const REST = R0;

const _a = new V3(), _b = new V3(), _n = new V3(), _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(), _o = new V3(), P3 = [0, 0, 0];
const mix2 = (a, b, k) => k <= .001 ? a : k >= .999 ? b : [a, 1 - k, b, k];
const mul = (hex, k) => _c.set(hex).multiplyScalar(k).getHex(), tone = (a, b, k) => _c.set(a).lerp(new THREE.Color(b), k).getHex();
const wTorso = (x, y) => mix2(PEL, CHE, smooth(1.36, 1.72, y));
const wLeg = s => (x, y) => { const t = s > 0 ? THL : THR; return y > 1.05 ? mix2(t, PEL, .6 * smooth(1.08, 1.3, y)) : mix2(t + 1, t, smooth(.6, .8, y)); };
const wArm = s => (x, y) => { const u = s > 0 ? UAL : UAR; return mix2(u + 1, u, smooth(1.51, 1.67, y)); };
/** skirt cloth follows the two nearest panels; the front stays open, so nothing blends across it */
const wSkirt = (x, y, z) => {
  const a = (atan2(x, z + .012) / (PI * 2) + 1) % 1 * NSK - .5, i0 = clamp(Math.floor(a), 0, NSK - 1), i1 = clamp(i0 + 1, 0, NSK - 1), f = a < 0 ? 0 : clamp(a - i0, 0, 1), low = smooth(MIDY + .14, MIDY - .14, y), hip = smooth(WAIST - .16, WAIST + .02, y);
  if (hip > .999) return PEL; const u = 1 - f, A = SK + i0 * 2, B = SK + i1 * 2; return hip > 0 ? [A, u * (1 - hip), B, f * (1 - hip), PEL, hip] : [A, u * (1 - low), A + 1, u * low, B, f * (1 - low), B + 1, f * low];
};
const wCape = (x, y) => { const k = smooth(.13, .36, abs(x)) * (.42 + .3 * smooth(2.02, 1.7, y)); return mix2(CHE, x > 0 ? UAL : UAR, k); };

/** cross-section profile: rings [y, rx, rz, cz], rounded by the superellipse exponent e */
class Prof {
  constructor(rings, e = 2.3, mod = null) { this.r = rings.slice().sort((a, b) => a[0] - b[0]); this.e = 2 / e; this.mod = mod; this.o = [0, 0, 0]; }
  at(y) { const r = this.r, n = r.length - 1; let i = 0; while (i < n - 1 && y > r[i + 1][0]) i++; const a = r[i], b = r[i + 1], u = clamp((y - a[0]) / (b[0] - a[0] || 1), 0, 1); for (let k = 0; k < 3; k++) this.o[k] = lerp(a[k + 1], b[k + 1], u); return this.o; }
  pt(th, y, off = 0, out = [0, 0, 0]) { const [rx, rz, cz] = this.at(y), s = sin(th), c = cos(th), m = this.mod ? this.mod(th, y) : 1; out[0] = (rx * m + off) * sign(s) * pow(abs(s), this.e); out[1] = y; out[2] = cz + (rz * m + off) * sign(c) * pow(abs(c), this.e); return out; }
}
// a man of fifty in a thick coat: broad enough, a little round in the middle, no hero
const TORSO = new Prof([[1.1, .285, .21, -.01], [1.28, .292, .228, -.008], [1.42, .284, .226, .006], [1.56, .284, .224, .012], [1.7, .304, .228, .012], [1.86, .332, .232, .008], [1.97, .336, .218, -.004], [2.05, .29, .184, -.014], [2.11, .18, .138, -.012], [2.17, .1, .1, 0]]);
const HEAD = new Prof([[2.165, .03, .035, .085], [2.18, .08, .08, .07], [2.225, .118, .125, .045], [2.29, .142, .158, .022], [2.36, .155, .178, .008], [2.43, .16, .186, -.002], [2.5, .152, .178, -.01], [2.56, .118, .142, -.015], [2.592, .065, .08, -.015], [2.605, .004, .004, -.015]], 2.1);

/** builds one skinned geometry out of lofted surfaces */
class Body {
  constructor() { this.P = []; this.N = []; this.C = []; this.H = []; this.SI = []; this.SW = []; this.I = []; this.J = []; this.xf = null; }
  /** the following parts are moved with this transform (nothing = off) */
  at(pos, rot, scl) { if (!pos) { this.xf = null; return this; } _e.set(...(rot || [0, 0, 0])); this.xf = new THREE.Matrix4().compose(_a.fromArray(pos), _q.setFromEuler(_e), _s.setScalar(scl || 1)); return this; }
  _v(p, c, mt, k, w) {
    const q = typeof w === 'function' ? w(p[0], p[1], p[2]) : w; if (this.xf) { _a.fromArray(p).applyMatrix4(this.xf); p = [_a.x, _a.y, _a.z]; } this.P.push(p[0], p[1], p[2]); this.N.push(0, 0, 0); this.H.push(mt); _c.set(c); this.C.push(_c.r * k, _c.g * k, _c.b * k);
    if (typeof q === 'number') { this.SI.push(q, 0, 0, 0); this.SW.push(1, 0, 0, 0); } else for (let i = 0; i < 4; i++) { this.SI.push(q[i * 2] || 0); this.SW.push(q[i * 2 + 1] || 0); }
  }
  /** grid surface f(u, v, out): nu points around (closed unless open), nv rings; ref = a point inside, used to find the outside */
  surf(nu, nv, f, { w = 0, c = 0x808080, mt = CLOTH, shade = null, open = false, ref = null, hull = true, flip = false } = {}) {
    const n0 = this.P.length / 3, w1 = open ? nu + 1 : nu, i0 = this.I.length;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < w1; i++) { const p = f(i / nu, j / nv, P3); this._v(p, c, mt, shade ? shade(i / nu, j / nv, p) : 1, w); }
    const P = this.P, N = this.N, I = this.I, n1 = P.length / 3; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = n0 + j * w1 + i, b = n0 + j * w1 + (i + 1) % w1, d = a + w1, e = b + w1; this._t(a, b, e); this._t(a, e, d); }
    let vol = 0; if (ref) { _o.fromArray(ref); if (this.xf) _o.applyMatrix4(this.xf); } else { _o.set(0, 0, 0); for (let i = n0; i < n1; i++) { _o.x += P[i * 3]; _o.y += P[i * 3 + 1]; _o.z += P[i * 3 + 2]; } _o.multiplyScalar(1 / (n1 - n0)); }
    for (let k = i0; k < I.length; k += 3) { const [A, B, C] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3]; _a.set(P[A] - _o.x, P[A + 1] - _o.y, P[A + 2] - _o.z); _b.set(P[B] - _o.x, P[B + 1] - _o.y, P[B + 2] - _o.z); _n.set(P[C] - _o.x, P[C + 1] - _o.y, P[C + 2] - _o.z); vol += _a.cross(_b).dot(_n); }
    if ((vol < 0) !== flip) for (let k = i0; k < I.length; k += 3) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; }
    for (let k = i0; k < I.length; k += 3) { const [A, B, C] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3]; _a.set(P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]); _b.set(P[C] - P[A], P[C + 1] - P[A + 1], P[C + 2] - P[A + 2]); _a.cross(_b); for (const q of [A, B, C]) { N[q] += _a.x; N[q + 1] += _a.y; N[q + 2] += _a.z; } }
    if (hull) for (let k = i0; k < I.length; k++) this.J.push(I[k]);
    for (const j of [0, nv]) { const q = (n0 + j * w1) * 3; if (hypot(P[q] - P[q + 3 * (nu >> 1)], P[q + 1] - P[q + 1 + 3 * (nu >> 1)], P[q + 2] - P[q + 2 + 3 * (nu >> 1)]) < .012) { let x = 0, y = 0, z = 0; for (let i = 0; i < w1; i++) { x += N[q + i * 3]; y += N[q + i * 3 + 1]; z += N[q + i * 3 + 2]; } for (let i = 0; i < w1; i++) { N[q + i * 3] = x; N[q + i * 3 + 1] = y; N[q + i * 3 + 2] = z; } } }
    return this;
  }
  _t(a, b, c) { const P = this.P, d = (i, j) => abs(P[i * 3] - P[j * 3]) + abs(P[i * 3 + 1] - P[j * 3 + 1]) + abs(P[i * 3 + 2] - P[j * 3 + 2]); if (d(a, b) > 1e-6 && d(b, c) > 1e-6 && d(a, c) > 1e-6) this.I.push(a, b, c); }
  /** closed body of rings [y, rx, rz, cz, cx]; a ring repeated = a sharp edge; ends are capped. mod(p, th, j) bends points */
  loft(r, { nu = 12, e = 2, mod, caps = 3, ...o } = {}) {
    const R = [], x = 2 / e, cap = q => [q[0], 0, 0, q[3], q[4]]; if (caps & 1) R.push(cap(r[0]), r[0]); R.push(...r); const l = r[r.length - 1]; if (caps & 2) R.push(l, cap(l));
    return this.surf(nu, R.length - 1, (u, v, p) => { const j = Math.round(v * (R.length - 1)), q = R[j], th = u * PI * 2, s = sin(th), c = cos(th); p[0] = (q[4] || 0) + q[1] * sign(s) * pow(abs(s), x); p[1] = q[0]; p[2] = (q[3] || 0) + (q[2] ?? q[1]) * sign(c) * pow(abs(c), x); mod && mod(p, th, j - (caps & 1 ? 2 : 0)); return p; }, o);
  }
  /** cloth lying on a profile: y0 -> y1, angles ang(v) = [from, to] (none = all around), `off` above it */
  shell(pr, y0, y1, { nv = 4, nu = 14, ang = null, off = 0, ys = null, ...o } = {}) { const O = typeof off === 'function' ? off : () => off; return this.surf(nu, nv, (u, v, p) => { const y = ys ? ys(v) : lerp(y0, y1, v); if (ang) { const [a, b] = typeof ang === 'function' ? ang(v) : ang; return pr.pt(lerp(a, b, u), y, O(v, u), p); } return pr.pt(u * PI * 2, y, O(v, u), p); }, { ref: ang ? [0, (y0 + y1) / 2, pr.at((y0 + y1) / 2)[2] - .02] : null, open: !!ang, hull: !ang, ...o }); }
  /** tube along points [[x,y,z],...] with radius r(v) or a number */
  tube(pts, r, { nu = 6, flat = 1, ...o } = {}) {
    const n = pts.length - 1, R = typeof r === 'function' ? r : () => r, T = pts.map((p, i) => { const a = pts[max(0, i - 1)], b = pts[min(n, i + 1)]; return new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); }), X = [], Y = []; let x = abs(T[0].y) > .9 ? new V3(1, 0, 0) : new V3(0, 1, 0); for (const t of T) { x = x.clone().addScaledVector(t, -x.dot(t)).normalize(); X.push(x); Y.push(new V3().crossVectors(t, x)); }
    return this.surf(nu, n + 2, (u, v, p) => { const k = Math.round(v * (n + 2)), j = clamp(k - 1, 0, n), a = u * PI * 2, q = k === 0 || k === n + 2 ? 0 : R(j / n), c = cos(a) * q, s = sin(a) * q * flat; for (let d = 0; d < 3; d++) p[d] = pts[j][d] + X[j].getComponent(d) * c + Y[j].getComponent(d) * s; return p; }, o);
  }
  ell(x, y, z, rx, ry, rz, { rot = null, nu = 7, nv = 4, ...o } = {}) { const M = rot ? _m.clone().makeRotationFromEuler(_e.set(...rot)) : null; return this.surf(nu, nv, (u, v, p) => { const a = u * PI * 2, b = (v - .5) * PI, c = cos(b); _b.set(rx * c * sin(a), ry * sin(b), rz * c * cos(a)); if (M) _b.applyMatrix4(M); p[0] = x + _b.x; p[1] = y + _b.y; p[2] = z + _b.z; return p; }, { hull: max(rx, ry, rz) > .075, ...o }); }
  box(w, h, d, { pos = [0, 0, 0], rot = null, taper = 1, ...o } = {}) {
    const M = rot ? _m.clone().makeRotationFromEuler(_e.set(...rot)) : null, q = (X, Y, Z) => { _b.set(X * w / 2 * (Y > 0 ? taper : 1), Y * h / 2, Z * d / 2 * (Y > 0 ? taper : 1)); if (M) _b.applyMatrix4(M); return [_b.x + pos[0], _b.y + pos[1], _b.z + pos[2]]; };
    for (const f of [[[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]]) { const v = f.map(a => q(...a)); this.surf(1, 1, (a, b, p) => { const s = v[b ? (a ? 2 : 3) : (a ? 1 : 0)]; p[0] = s[0]; p[1] = s[1]; p[2] = s[2]; return p; }, { open: true, ref: pos, hull: false, ...o }); } return this;
  }
  both(f) { f(1); f(-1); return this; }
  build(skin = true) {
    const n = this.P.length / 3, { P, N, C, H } = this; for (let i = 0; i < n; i++) { const k = i * 3, l = hypot(N[k], N[k + 1], N[k + 2]) || 1; N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; if (H[i] !== GLOW) { const s = .74 + .3 * smooth(-.9, .75, N[k + 1]); C[k] *= s; C[k + 1] *= s; C[k + 2] *= s; } }
    const g = new THREE.BufferGeometry(), B = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); B('position', P, 3); B('normal', N, 3); B('color', C, 3); B('aMt', H, 1); g.setIndex(this.I); if (!skin) { g.computeBoundingSphere(); return g; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(this.SI), 4)); B('skinWeight', this.SW, 4); const h = g.userData.hull = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(this.J); return g;
  }
}

// ------------------------------------------------------------ colours
const C = { vest: 0x6a4434, shirt: 0xb9b09a, trousers: 0x44444c, boot: 0x4a3424, glove: 0x6e5036, scarf: 0xa2432e, hat: 0x3b3733, ribbon: 0x6c4a34, bag: 0x7c5230, strap: 0x5e3e24, brass: 0xc79a4a, copper: 0xb06a3c, wood: 0x9c7448, iron: 0x5a5e62, steel: 0x8e959a, skin: 0xc69478, hair: 0x5c4838 };
const COATS = [0x978569, 0x9a8668, 0x988262, 0x9a7f5a, 0x997a52, 0x9c7a4e]; // from thin worn wool to good heavy cloth
export const poleLen = lv => 3 + .09 * lv, lanternScale = lv => 1 + .065 * lv;

function headGeo(b) {
  b.shell(HEAD, 2.165, 2.605, { nv: 8, nu: 12, w: HED, c: C.skin, mt: SKIN, shade: (u, v) => 1 - .2 * smooth(.35, .1, v) });
  b.loft([[2.06, .1, .1, -.015], [2.14, .09, .092, -.005], [2.24, .086, .09, 0]], { caps: 0, nu: 10, w: (x, y) => mix2(CHE, HED, smooth(2.08, 2.2, y)), c: mul(C.skin, .8), mt: SKIN });
  b.ell(0, 2.352, .2, .032, .052, .046, { w: HED, c: mul(C.skin, 1.06), mt: SKIN, nu: 6 }).ell(0, 2.332, .218, .04, .027, .033, { w: HED, c: mul(0xc68468, 1), mt: SKIN, nu: 6 });
  b.both(s => {
    b.ell(s * .061, 2.386, .174, .019, .021, .016, { w: HED, c: 0x15130f, nu: 6, nv: 3 }).ell(s * .066, 2.43, .177, .042, .013, .018, { w: HED, c: mul(C.hair, .8), nu: 6, nv: 3, rot: [0, 0, -s * .2] }); // brows: a little up in the middle, a kind tired face
    b.ell(s * .16, 2.37, 0, .022, .048, .032, { w: HED, c: C.skin, mt: SKIN, nu: 6 }).ell(s * .098, 2.322, .118, .042, .036, .036, { w: HED, c: mul(0xc48a6e, 1), mt: SKIN, nu: 6 });
    b.ell(s * .05, 2.293, .186, .07, .027, .032, { w: HED, c: C.hair, rot: [0, s * .35, -s * .34], nu: 7 }).ell(s * .115, 2.282, .15, .036, .018, .022, { w: HED, c: C.hair, rot: [0, s * .6, s * .3], nu: 6 }); // a full moustache
    b.ell(s * .148, 2.33, .055, .026, .075, .05, { w: HED, c: mul(C.hair, .9), nu: 6 }); // sideburns
  });
  b.shell(HEAD, 2.22, 2.5, { nv: 4, nu: 10, off: v => .008 + .024 * sin(min(1, v + .25) * PI * .6), ang: v => { const a = lerp(1.8, 1.3, v); return [a, PI * 2 - a]; }, w: HED, c: C.hair }); b.shell(HEAD, 2.47, 2.6, { nv: 4, nu: 12, off: .018, w: HED, c: mul(C.hair, .95), ys: v => v < .3 ? 2.47 : lerp(2.47, 2.606, v) });
}
/** a round-crowned felt hat that has seen weather: dented crown, brim curled at the sides */
function hatGeo(b) {
  const y = 2.478, r0 = .168, rx = .288, rz = .318, bend = (p, t) => { p[1] += .085 * pow(abs(sin(t)), 2) - .018 + .016 * cos(t) + .008 * sin(3 * t + 1); };
  b.loft([[y, r0, r0 * 1.14, -.005], [y - .004, rx * .97, rz * .97, 0], [y + .013, rx, rz, 0], [y + .027, rx * .96, rz * .96, 0], [y + .027, r0, r0 * 1.14, -.005]], { nu: 20, w: HTB, c: C.hat, caps: 0, mod: (p, t, j) => { if (j > 0 && j < 4) bend(p, t); }, shade: (u, v) => v > .3 && v < .8 ? 1.35 : 1 });
  b.loft([[y + .01, .176, .2, -.005], [y + .1, .186, .21, -.006], [y + .18, .174, .198, -.01], [y + .235, .13, .15, -.012], [y + .255, .06, .07, -.012]], { nu: 14, w: HTB, c: C.hat, mod: (p, t) => { p[1] -= .035 * smooth(.6, 1, cos(t - 2.3)) * smooth(y + .1, y + .2, p[1]); }, shade: (u, v) => .95 + .2 * smooth(.5, 1, v) });
  b.loft([[y + .02, .186, .211, -.005], [y + .075, .189, .213, -.005]], { nu: 14, w: HTB, c: C.ribbon, caps: 0 }); b.ell(.192, y + .055, .02, .014, .034, .04, { w: HTB, c: mul(C.ribbon, .8), nu: 5, nv: 3 });
}
function handsGeo(b) {
  b.both(s => {
    const w = s > 0 ? HAL : HAR, x = s * SHX, o = { w, c: C.glove, mt: LEATHER }, wy = 2.02 - ARM - FORE; b.surf(7, 7, (u, v, p) => { const R = [[.03, 0, 0], [.028, .058, .062], [-.03, .05, .06], [-.085, .046, .074], [-.135, .041, .072], [-.17, .038, .06], [-.186, .024, .04], [-.188, 0, 0]][Math.round(v * 7)], a = u * PI * 2, cu = smooth(-.07, -.18, R[0]); p[0] = x - s * cu * .05 + R[1] * sin(a); p[1] = wy + R[0]; p[2] = R[2] * cos(a) + .004; return p; }, o);
    b.ell(x - s * .038, wy - .09, .068, .027, .06, .03, { ...o, rot: [-.35, 0, 0], nu: 5, nv: 3 }); b.loft([[wy + .055, .074, .078, 0, x], [wy - .012, .062, .066, 0, x]], { ...o, nu: 8, c: mul(C.glove, .78), caps: 0 });
  });
}
function coatGeo(b, lv, bootTop) {
  const c = COATS[lv], dark = mul(c, .78), edge = lv > 3 ? 0x5a3a26 : mul(c, .62), col = lv > 1 ? 0x5e4632 : mul(c, .82); void bootTop;
  b.shell(TORSO, 1.14, 2.17, { nv: 9, nu: 18, w: wTorso, c, shade: (u, v) => .92 + .08 * cos(u * PI * 12) * (1 - v) });
  // sleeves with a turned cuff
  b.both(s => {
    const x = s * SHX, w = wArm(s), o = { nu: 9, w, c }; b.loft([[2.125, .03], [2.1, .09], [2.04, .124], [1.95, .128], [1.86, .118], [1.76, .11], [1.66, .105], [1.59, .108], [1.48, .1], [1.34, .095], [1.21, .098], [1.195, .09]].map(([y, q]) => [y, q * .9, q * .94, 0, x]), o);
    b.loft([[1.34, .092], [1.335, .104], [1.215, .11], [1.205, .092]].map(([y, q]) => [y, q, q * 1.04, 0, x]), { ...o, c: lv > 3 ? edge : dark }); b.ell(x - s * -.1, 1.27, -.03, .016, .02, .02, { w, c: C.brass, mt: METAL, nu: 5, nv: 3 });
    if (lv > 0) b.ell(x, 1.6, -.075, .058, .092, .04, { w, c: C.strap, mt: LEATHER, nu: 8 }); // elbow patch
    if (lv > 0 && lv < 3) b.surf(8, 4, (u, v, p) => { const a = lerp(-1.5, 1.5, u), q = lerp(-.95, .5, v), r = .142 + .012 * lv / 5; p[0] = s * (SHX - .02 + r * 1.02 * cos(a) * cos(q)); p[1] = 2.0 - r * .98 * sin(q) * .9; p[2] = r * 1.12 * sin(a) * cos(q * .8); return p; }, { open: true, ref: [s * (SHX - .04), 1.98, 0], w: s > 0 ? [CHE, .55, UAL, .45] : [CHE, .55, UAR, .45], c: C.strap, mt: LEATHER, hull: false }); // leather over the shoulders
  });
  // skirts: open in front, a few heavy folds
  const nv = 9, gap = v => lerp(.13, .05, v); b.surf(28, nv, (u, v, p) => { const y = lerp(HEMY, 1.52, v), g = gap(v), a = lerp(g, PI * 2 - g, u), q = SKR(y, a), k = smooth(1.36, HEMY, y), f = 1 + .05 * k * cos(8 * a + PI) + (y > 1.36 ? .035 : 0); p[0] = q[0] * f; p[1] = y - .025 * k * abs(cos(a)) * .5; p[2] = (q[1] + .012) * f - .012; return p; }, { open: true, w: wSkirt, c, ref: [0, 1.1, -.012], shade: (u, v) => (.84 + .16 * smooth(0, .4, v)) * (1 + .09 * cos(8 * lerp(.13, PI * 2 - .13, u) + PI) * (1 - v)) });
  b.surf(28, nv, (u, v, p) => { const y = lerp(HEMY + .004, 1.5, v), g = gap(v), a = lerp(g, PI * 2 - g, u), q = SKR(y, a), k = smooth(1.36, HEMY, y), f = .955 + .05 * k * cos(8 * a + PI); p[0] = q[0] * f; p[1] = y; p[2] = (q[1] + .012) * f - .012; return p; }, { open: true, w: wSkirt, c: mul(lv > 2 ? 0x6a3c2e : c, .5), ref: [0, 1.1, -.012], flip: true, hull: false }); // lining
  b.surf(28, 1, (u, v, p) => { const y = HEMY + .01 + v * .05, g = .13, a = lerp(g, PI * 2 - g, u), q = SKR(y, a), k = smooth(1.36, HEMY, y), f = 1.018 + .05 * k * cos(8 * a + PI); p[0] = q[0] * f; p[1] = y - .025 * k * abs(cos(a)) * .5; p[2] = (q[1] + .012) * f - .012; return p; }, { open: true, w: wSkirt, c: edge, ref: [0, .7, 0], hull: false });
  b.both(s => { const y = 1.24, a = s * 1.02, q = SKR(y, a); b.box(.19, .085, .035, { pos: [q[0] * 1.08, y, (q[1] + .012) * 1.1], rot: [0, a, 0], w: wSkirt(q[0], y, q[1]), c: dark }); }); // pocket flaps
  // open front: waistcoat, shirt, lapels, buttons
  b.shell(TORSO, 1.3, 1.94, { nv: 4, nu: 6, off: .014, ang: v => { const g = lerp(.12, .42, v); return [-g, g]; }, w: wTorso, c: C.vest }); b.shell(TORSO, 1.9, 2.1, { nv: 2, nu: 6, off: .018, ang: v => { const g = lerp(.06, .42, v); return [-g, g]; }, w: wTorso, c: C.shirt });
  b.both(s => b.shell(TORSO, 1.52, 2.1, { nv: 6, nu: 2, off: (v, u) => .03 + .016 * u, ang: v => { const g = lerp(.1, .43, v), h = g + .4 * sin(PI * (.12 + .72 * v)); return s > 0 ? [g, h] : [-g, -h]; }, w: wTorso, c: lv > 3 ? edge : mul(c, .9) }));
  for (const y of [1.4, 1.52, 1.64, 1.76, 1.87]) { const p = TORSO.pt(0, y, .026); b.ell(p[0], p[1], p[2], .02, .02, .014, { w: wTorso(0, y), c: C.brass, mt: METAL, nu: 5, nv: 2 }); }
  b.both(s => { for (const y of lv > 2 ? [1.42, 1.56, 1.7] : [1.42, 1.58]) { const p = TORSO.pt(s * (lerp(.16, .3, (y - 1.4) / .3) + .2), y, .024); b.ell(p[0], p[1], p[2], .028, .028, .018, { w: wTorso(0, y), c: lv > 2 ? C.brass : 0x3a2c20, mt: lv > 2 ? METAL : CLOTH, nu: 6, nv: 2 }); } });
  b.tube([[-.055, 1.62, .243], [.0, 1.585, .252], [.07, 1.57, .25], [.11, 1.6, .238]], .011, { w: CHE, c: C.brass, mt: METAL, nu: 4, hull: false }); // watch chain
  // the collar stands up against the wind
  b.loft([[2.04, .2, .165, -.02], [2.12, .19, .168, -.025], [2.23, .182, .172, -.034], [2.235, .16, .15, -.03], [2.1, .14, .13, -.02]], { nu: 16, w: CHE, c: col, caps: 0, mod: (p, t, j) => { p[1] -= .12 * pow(max(0, cos(t)), 1.5) * (j > 0 ? 1 : .3); } });
  if (lv > 2) { // short cape, deeper and lined with leather later
    const y1 = lv > 3 ? 1.6 : 1.72, F = (t, y) => 1 + .03 * smooth(2, y1, y) * cos(7 * t), P = new Prof([[y1, .53, .37, .0], [lerp(y1, 1.9, .5), .515, .345, .005], [1.9, .49, .31, .005], [2.0, .46, .275, 0], [2.08, .4, .225, -.01], [2.125, .29, .178, -.014], [2.165, .15, .14, -.01]], 2.2, F);
    const cap = (off, o) => b.surf(22, 6, (u, v, p) => { const a = lerp(.42, .2, v); return P.pt(lerp(a, PI * 2 - a, u), lerp(y1, 2.165, v), off, p); }, { open: true, ref: [0, 1.85, 0], w: wCape, ...o }); cap(0, { c: mul(c, 1.04), shade: (u, v) => .84 + .16 * smooth(0, .35, v) }); cap(-.022, { c: mul(c, .45), flip: true, hull: false }); b.surf(22, 1, (u, v, p) => P.pt(lerp(.42, PI * 2 - .42, u), y1 + .005 + v * .045, .01, p), { open: true, ref: [0, 1.7, 0], w: wCape, c: edge, hull: false });
  }
  // half belt at the back
  b.shell(TORSO, 1.42, 1.5, { nv: 1, nu: 8, off: .04, ang: [PI - .8, PI + .8], w: wTorso, c: dark }); b.both(s => { const p = TORSO.pt(PI + s * .72, 1.46, .05); b.ell(...p, .026, .026, .02, { w: PEL, c: C.brass, mt: METAL, nu: 5, nv: 2 }); });
}
function scarfGeo(b) {
  const c = C.scarf, knit = (u, v) => .86 + .16 * cos(v * 40), stripe = 0xc9a468;
  b.loft([[2.045, .176, .16, 0], [2.085, .205, .19, .012], [2.14, .198, .186, .014], [2.185, .16, .155, .012], [2.19, .12, .12, .006]], { nu: 16, w: CHE, c, mod: (p, t) => { p[1] += .02 * sin(t * 2 + .6) - .02 * cos(t); }, shade: u => .92 + .1 * cos(u * PI * 14) }); b.ell(.075, 2.075, .182, .06, .05, .045, { w: CHE, c: mul(c, .9), nu: 7, rot: [0, 0, .5] });
  b.surf(6, 5, (u, v, p) => { const a = u * PI * 2, w = lerp(.05, .085, v); p[0] = .085 + .03 * v + w * sin(a); p[1] = 2.06 - v * .34; p[2] = .235 + .012 * v + .022 * cos(a); return p; }, { w: wTorso, c, shade: knit });
  // the long end over the right shoulder, loose in the wind
  const [x, y, z] = TAILP, wT = (X, Y) => { const k = smooth(y - TAILL[0] + .1, y - TAILL[0] - .1, Y); return mix2(TA1, TA2, k); }, L = TAILL[0] + TAILL[1]; b.tube([[-.17, 2.12, .06], [-.17, 2.155, -.04], [-.14, 2.13, -.15], [x, y - .02, z + .02]], .06, { w: CHE, c, nu: 7, flat: .6 });
  b.surf(8, 8, (u, v, p) => { const a = u * PI * 2, w = lerp(.055, .095, smooth(0, .5, v)); p[0] = x + w * sin(a); p[1] = y + .03 - v * (L + .03); p[2] = z + .024 * cos(a); return p; }, { w: wT, c, shade: knit }); for (const v of [.78, .9]) b.surf(8, 1, (u, k, p) => { const a = u * PI * 2; p[0] = x + .098 * sin(a); p[1] = y + .03 - (v + k * .05) * (L + .03); p[2] = z + .029 * cos(a); return p; }, { w: TA2, c: stripe, hull: false });
}
function legsGeo(b, lv) {
  const c = C.trousers, bt = lv > 2 ? .64 : lv > 0 ? .54 : .44, bc = [0x553c28, 0x553826, 0x523420, 0x54341e, 0x58351e, 0x5c361c][lv];
  b.both(s => {
    const x = s * HPX, w = wLeg(s), F = s > 0 ? FTL : FTR, o = { nu: 9, w, c }; b.loft([[bt - .14, .1, .104], [bt - .02, .124, .13], [.6, .118, .124], [.72, .122, .128, .008], [.88, .134], [1.05, .15, .158], [1.2, .15, .175, -.01], [1.33, .12, .15]].map(([y, q, z, cz]) => [y, q, z ?? q, cz || 0, x]), o);
    const S = [[-.135, .03, .03], [-.125, .074, .1], [-.075, .086, .15], [0, .087, .165], [.08, .09, .135], [.155, .1, .112], [.225, .092, .096], [.275, .06, .07], [.287, .025, .04]], big = 1 + .02 * lv;
    b.surf(8, 8, (u, v, p) => { const q = S[Math.round(v * 8)], a = u * PI * 2, sa = sin(a); p[0] = x + q[1] * big * sign(cos(a)) * pow(abs(cos(a)), .7); p[1] = sa > 0 ? .035 + (q[2] * big - .035) * sa : .035 + .035 * sign(sa) * pow(-sa, .5); p[2] = q[0] * big + .02; return p; }, { w: F, c: bc, mt: LEATHER });
    b.surf(8, 2, (u, v, p) => { const a = u * PI * 2, q = .012 + .035 * v; p[0] = x + (.103 + .008 * lv / 5) * sign(cos(a)) * pow(abs(cos(a)), .8); p[1] = q - .012; p[2] = .1 + .215 * sin(a) * big; return p; }, { w: F, c: lv > 1 ? 0x2a1e16 : 0x33261c, mt: LEATHER, hull: false }); // sole
    b.loft([[.1, .1, .106, -.004], [.2, .108, .116, -.01], [bt - .08, .124, .13, -.012], [bt - .02, .132, .138, -.008], [bt, .14, .146, -.006], [bt + .008, .12, .126, -.004]].map(([y, a, z, cz]) => [y, a, z, cz, x]), { nu: 10, w, c: bc, mt: LEATHER }); b.loft([[bt - .045, .139, .145, -.007, x], [bt + .012, .146, .152, -.005, x]], { nu: 10, w, c: lv > 3 ? C.brass : mul(bc, .72), mt: lv > 3 ? METAL : LEATHER, caps: 0, hull: false });
    if (lv > 0) for (let i = 0; i < (lv > 2 ? 3 : 2); i++) { const y = .2 + i * .12; b.loft([[y, .121, .127, -.01, x], [y + .035, .123, .129, -.01, x]], { nu: 10, w, c: mul(bc, .6), mt: LEATHER, caps: 0, hull: false }); b.ell(x + s * .122, y + .018, .02, .02, .026, .028, { w, c: C.brass, mt: METAL, nu: 5, nv: 2 }); }
    if (lv > 1) b.ell(x, .055, .2, .1, .062, .1, { w: F, c: lv > 3 ? C.brass : C.iron, mt: METAL, nu: 8, hull: false }); // toe cap
  });
}
/** satchel at the right hip on a strap from the left shoulder, tool belt */
function bagGeo(b, lv) {
  const g = 1 + .07 * lv, [x, y, z] = BAGP, X = x - .09 * g, w = .2 + .012 * lv, L = LEATHER;
  b.shell(TORSO, 1.4, 2.08, { nv: 7, nu: 2, off: v => .05 + .012 * smooth(.6, 1, v), ang: v => { const m = lerp(-1.25, .78, smooth(0, 1, v)); return [m - .12, m + .12]; }, w: wTorso, c: C.strap, mt: L }); b.shell(TORSO, 1.4, 2.08, { nv: 7, nu: 2, off: v => .05 + .012 * smooth(.6, 1, v), ang: v => { const m = PI + lerp(1.25, -.85, smooth(0, 1, v)); return [m - .12, m + .12]; }, w: wTorso, c: C.strap, mt: L }); b.ell(.235, 2.095, -.01, .05, .036, .17, { w: CHE, c: C.strap, mt: L, nu: 6, rot: [0, 0, -.35] });
  b.at([X, y - .27, z], [0, -PI / 2 - .12, 0]); const o = { w: BAG, c: C.bag, mt: L }, H = .33 * g, W = .4 * g, D = w; b.loft([[-H / 2, W * .47, D * .4], [-H / 2 + .03, W * .52, D * .52], [H / 2 - .04, W * .5, D * .48], [H / 2, W * .46, D * .36]], { ...o, nu: 14, e: 4 });
  b.surf(8, 6, (u, v, p) => { const t = lerp(-.7, 1, v), k = v < .4 ? v / .4 : 1; p[0] = (u - .5) * W * 1.06; p[1] = v < .4 ? H / 2 + .012 + .02 * sin(k * PI / 2) : lerp(H / 2 + .03, -H * .12, (v - .4) / .6) - .03 * (1 - pow(abs(u - .5) * 2, 3)) * smooth(.6, 1, v); p[2] = v < .4 ? lerp(-D * .42, D * .5, k) : D * .56 + .012; void t; return p; }, { ...o, c: mul(C.bag, .84), open: true, ref: [0, 0, 0] });
  b.both(s => { b.box(.045, H * .72, .016, { pos: [s * W * .26, -.02, D * .56 + .022], ...o, c: C.strap }); b.box(.06, .045, .02, { pos: [s * W * .26, -H * .2, D * .56 + .032], ...o, c: C.brass, mt: METAL }); });
  if (lv > 2) b.both(s => b.both(t => b.ell(s * W * .47, t * H * .42, D * .42, .05, .05, .05, { ...o, c: C.brass, mt: METAL, nu: 6 }))); if (lv > 0) { b.tube([[-W * .3, H * .3, -.01], [-W * .34, H * .78, .0]], .022, { ...o, c: C.steel, mt: METAL }); b.ell(-W * .345, H * .82, 0, .045, .05, .022, { ...o, c: C.steel, mt: METAL, nu: 6 }); } if (lv > 3) { b.tube([[W * .24, H * .3, 0], [W * .3, H * .85, 0]], .024, { ...o, c: C.wood }); b.box(.15, .06, .06, { pos: [W * .3, H * .88, 0], ...o, c: C.iron, mt: METAL }); } b.at();
  for (const s of [.1, -.1]) b.tube([[x + .02, y + .03, z + s], [X + .01, y - .1, z + s * 1.6]], .022, { w: BAG, c: C.strap, mt: L, nu: 5, hull: false });
  if (lv > 1) { // tool belt over the coat
    b.shell(TORSO, 1.36, 1.44, { nv: 1, nu: 20, off: .058, w: PEL, c: C.strap, mt: L, hull: false }); const p = TORSO.pt(0, 1.4, .07); b.box(.1, .085, .03, { pos: p, w: PEL, c: C.brass, mt: METAL });
    const pouch = (a, w, h, c) => { const q = TORSO.pt(a, 1.33, .1); b.box(w, h, .09, { pos: q, rot: [0, a, 0], w: PEL, c, mt: L }); b.box(w * 1.06, h * .4, .1, { pos: [q[0], q[1] + h * .32, q[2]], rot: [0, a, 0], w: PEL, c: mul(c, .8), mt: L }); }; pouch(.62, .13, .16, C.bag); if (lv > 3) pouch(-.62, .13, .16, C.bag); if (lv > 2) { const q = TORSO.pt(1.25, 1.3, .1); b.tube([[q[0], 1.42, q[2]], [q[0] + .02, 1.12, q[2]]], .022, { w: PEL, c: C.wood }); b.box(.06, .07, .16, { pos: [q[0], 1.44, q[2]], w: PEL, c: C.iron, mt: METAL }); }
  }
}
/** oil reservoir: a flask on the belt, later a copper tank on the back with a gauge and a brass pipe */
function tankGeo(b, lv) {
  if (!lv) return; const o = { c: lv > 2 ? C.copper : C.brass, mt: METAL };
  if (lv < 3) { const g = .9 + .22 * lv, q = TORSO.pt(PI - .62, 1.38, .1); b.at(q, [0, PI - .62, 0], g); b.loft([[-.15, .085, .055], [-.13, .11, .07], [.06, .11, .07], [.11, .05, .045], [.13, .03, .03], [.17, .03, .03]], { ...o, w: PEL, nu: 12, e: 2.6 }); b.loft([[.16, .042, .042], [.2, .042, .042]], { ...o, w: PEL, nu: 8, c: C.iron }); b.box(.24, .035, .16, { pos: [0, -.03, 0], w: PEL, c: C.strap, mt: LEATHER }); b.at(); return; }
  const h = [.44, .52, .6][lv - 3], r = [.13, .145, .16][lv - 3]; b.at([.07, 1.76, -.4 - (r - .13)], [.05, 0, -.1]); const ring = (y, k) => b.loft([[y - .018, k, k], [y - .018, k + .012, k + .012], [y + .018, k + .012, k + .012], [y + .018, k, k]], { ...o, w: CHE, nu: 14, c: C.brass, caps: 0, hull: false });
  b.loft([[-h / 2 - .05, r * .55, r * .55], [-h / 2, r, r], [h / 2, r, r], [h / 2 + .06, r * .6, r * .6], [h / 2 + .08, .035, .035], [h / 2 + .13, .035, .035]], { ...o, w: CHE, nu: 14 }); ring(-h * .36, r); ring(h * .36, r); b.loft([[h / 2 + .12, .055, .055], [h / 2 + .165, .055, .055]], { ...o, c: C.brass, w: CHE, nu: 8 }); b.at([.07, 1.8, -.4 - (r - .13) - r - .012], [0, 0, 0]); b.loft([[-.045, .045, .012], [.045, .045, .012]], { w: CHE, c: 0xd8d0b8, nu: 8, e: 2 }); b.at();
  b.tube([[.2, 1.55, -.4], [.32, 1.45, -.3], [.36, 1.42, -.1], [.33, 1.4, .08]], .022, { w: wTorso, c: C.brass, mt: METAL, nu: 6 }); b.both(s => b.shell(TORSO, 1.5, 2.06, { nv: 5, nu: 1, off: .055, ang: v => { const m = s * lerp(1.0, .75, v); return [m - .1, m + .1]; }, w: wTorso, c: C.strap, mt: LEATHER }));
}
/** the pole: own space, y 0 = butt, up the shaft; the wick is at (0, L, 0), the hook points forward (+z) */
function poleGeo(b, lv) {
  const L = poleLen(lv), o = { w: POL }, M = { ...o, c: C.brass, mt: METAL }, r = .029; b.tube([[0, .04, 0], [0, .8, 0], [0, 1.6, 0], [0, 2.3, 0], [0, L - .26, 0]], v => r * (1.08 - .2 * v), { ...o, c: lv > 3 ? 0x7c4e2c : C.wood, nu: 7, shade: (u, v) => .92 + .1 * sin(v * 31) }); b.loft([[0, .02, .02], [.03, .038, .038], [.16, .038, .038], [.17, .03, .03]], { ...M, c: lv > 0 ? C.brass : C.iron, nu: 8 });
  for (let i = 0; i < min(4, lv); i++) { const y = [1.98, .62, 2.36, 1.62][i]; b.loft([[y - .05, .03, .03], [y - .045, .041, .041], [y + .045, .041, .041], [y + .05, .03, .03]], { ...M, nu: 8 }); } b.loft([[.98, .034, .034], [1.02, .039, .039], [1.3, .039, .039], [1.34, .034, .034]], { ...o, c: C.strap, mt: LEATHER, nu: 8 }); // grip
  const g = 1 + .1 * lv; b.loft([[L - .3, .03, .03], [L - .28, .046 * g, .046 * g], [L - .2, .046 * g, .046 * g], [L - .18, .03, .03], [L - .07, .03, .03], [L - .055, .045 * g, .045 * g], [L - .02, .036 * g, .036 * g], [L - .015, .02, .02]], { ...M, nu: 9 });
  b.tube([[0, L - .24, .02], [0, L - .22, .1 * g], [0, L - .13, .17 * g], [0, L - .02, .17 * g], [0, L + .04, .11 * g], [0, L + .03, .07 * g]], .018 + .002 * lv, { ...M, nu: 6 }); if (lv > 1) b.tube([[0, L - .22, -.02], [0, L - .16, -.09], [0, L - .06, -.1]], .017, { ...M, nu: 5 }); if (lv > 3) b.both(s => b.tube([[s * .02, L - .2, 0], [s * .075, L - .12, 0], [s * .07, L + .02, 0]], .014, { ...M, nu: 5 })); // guard round the flame
  b.ell(0, L - .01, 0, .017, .035, .017, { ...o, c: 0x2c241c, nu: 6 }); b.loft([[-.03, .012, .012], [.0, .04, .04], [.045, .036, .036], [.1, .018, .018], [.15, .002, .002]], { w: WFL, c: 0xffffff, mt: GLOW, nu: 7, hull: false });
}
function toolGeo(b) {
  const S = { w: SPA, c: C.steel, mt: METAL }; b.tube([[0, -.1, 0], [0, .12, 0], [0, .3, 0]], .024, { ...S, flat: .7 }); b.ell(0, -.12, 0, .05, .05, .02, S); b.surf(8, 3, (u, v, p) => { const a = lerp(-2.5, 2.5, u), r = [.045, .085, .085, .045][Math.round(v * 3)]; p[0] = r * sin(a); p[1] = .37 - r * cos(a); p[2] = Math.round(v * 3) < 2 ? .022 : -.022; return p; }, { ...S, open: true });
  const O = { w: CAN, c: C.copper, mt: METAL }; b.loft([[-.2, .1, .1], [-.19, .115, .115], [-.02, .105, .105], [.05, .05, .05], [.08, .03, .03], [.1, .03, .03]], { ...O, nu: 12 }); b.tube([[0, .02, .04], [0, .1, .16], [0, .15, .28]], v => .02 - .008 * v, { ...O, c: C.brass }); b.tube([[0, .04, -.05], [0, .06, -.14], [0, -.04, -.18], [0, -.14, -.12]], .016, { ...O, c: C.brass, nu: 5 });
  // a found machine part: a small cog tied on for the way
  const G = { w: COG, c: C.brass, mt: METAL }; b.surf(24, 4, (u, v, p) => { const a = u * PI * 2, j = Math.round(v * 4) % 4, r = j === 1 || j === 2 ? (Math.floor(u * 24 + .5) % 3 ? .19 : .155) : .115; p[0] = r * sin(a); p[1] = r * cos(a); p[2] = j < 2 ? .03 : -.03; return p; }, { ...G }); for (let i = 0; i < 2; i++) b.box(.036, .25, .03, { pos: [0, 0, 0], rot: [0, 0, i * PI / 2 + .4], ...G }); b.ell(0, 0, 0, .045, .045, .05, { ...G, nu: 8 });
}
const cache = new Map();
/** geometry of the whole man for a set of upgrades */
export function manModel(up) {
  const key = [up.tank, up.pole, up.tools, up.coat, up.boots].join(); let g = cache.get(key); if (g) return g; if (cache.size > 12) cache.delete(cache.keys().next().value);
  const b = new Body(); headGeo(b); hatGeo(b); coatGeo(b, up.coat, up.boots); legsGeo(b, up.boots); handsGeo(b); scarfGeo(b); bagGeo(b, up.tools); tankGeo(b, up.tank); poleGeo(b, up.pole); toolGeo(b); g = b.build(); cache.set(key, g); return g;
}
export const FLAME_Y = -.4; // below the grip, before scaling
/** the lantern: hangs from the origin (his grip), base at y -.66. More brass, a taller chimney and a fatter lens with every level */
export function lanternModel(lv) {
  const key = 'L' + lv; let g = cache.get(key); if (g) return g; const b = new Body(), I = lv > 0 ? C.brass : tone(C.brass, C.iron, .55), D = lv > 2 ? C.brass : C.iron, M = { mt: METAL, c: I }, A = { mt: METAL, c: C.brass };
  b.tube([[-.135, -.26, 0], [-.145, -.14, 0], [-.085, -.03, 0], [0, 0, 0], [.085, -.03, 0], [.145, -.14, 0], [.135, -.26, 0]], .015, { c: D, mt: METAL, nu: 5 });
  b.loft([[-.29, .15, .15], [-.275, .158, .158], [-.215, .085, .085], [-.185, .08, .08], [-.18, .1, .1], [-.155, .1, .1], [-.13, .045, .045]], { nu: 12, ...M }); b.loft([[-.665, .15, .15], [-.65, .165, .165], [-.585, .16, .16], [-.555, .115, .115], [-.535, .115, .115], [-.525, .14, .14], [-.51, .14, .14]], { nu: 12, ...M });
  const n = lv > 1 ? 4 : 3; for (let i = 0; i < n; i++) { const a = i * PI * 2 / n + .785; b.tube([[.138 * sin(a), -.52, .138 * cos(a)], [.15 * sin(a), -.4, .15 * cos(a)], [.138 * sin(a), -.275, .138 * cos(a)]], .0115, { ...M, nu: 4 }); }
  if (lv > 1) b.loft([[-.625, .17, .17], [-.605, .17, .17]], { nu: 12, ...A, caps: 0 }); if (lv > 3) { b.surf(12, 3, (u, v, p) => { const a = u * PI * 2, r = [.09, .13, .13, .09][Math.round(v * 3)]; p[0] = r * sin(a); p[1] = -.4 + r * cos(a); p[2] = Math.round(v * 3) < 2 ? .15 : .115; return p; }, { ...A }); b.ell(0, -.128, 0, .035, .03, .035, A); }
  if (lv > 0) b.ell(.15, -.6, .05, .032, .032, .032, A);
  const r = .108 + .005 * lv; b.loft([[-.53, .08, .08], [-.485, r, r], [-.4, r * 1.1, r * 1.1], [-.32, r, r], [-.28, .075, .075]], { nu: 14, mt: GLOW, c: 0xffffff }); g = b.build(false); cache.set(key, g); return g;
}
