// Hostile war machines, the two bosses and the evacuation dropship: built and animated procedurally.
// Every machine is ONE rigidly skinned mesh (lit and glowing parts together) = 1 draw call. Bones are free matrices in model space (origin on the ground,
// front +z, left +x); parts are authored in bone space. Poses are vectors: static key tables per state (ANIM), crossfaded, plus procedural layers on top.
import { THREE, patchMaterial, addOutline, RNG, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';

const PI = Math.PI, { sin, cos, abs, max, min, sqrt, hypot, floor, exp, sign } = Math;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
const fract = x => x - floor(x);
/** key table [p0,v0,p1,v1,...] with smoothstep easing between keys */
function kf(p, a) {
  if (p <= a[0]) return a[1];
  for (let i = 2; i < a.length; i += 2) if (p < a[i]) { let u = (p - a[i - 2]) / (a[i] - a[i - 2]); u = u * u * (3 - 2 * u); return a[i - 1] + (a[i + 1] - a[i - 1]) * u; }
  return a[a.length - 1];
}
const noise = (t, s) => (sin(t + s) + sin(t * 2.17 + s * 1.7) * .6 + sin(t * .53 + s * 2.9) * .8) / 2.4;

// ============================================================ geometry
// palette: GM gunmetal, OL olive, RU rust, FR dark frame, DK black, ST bare steel, LT light worn plate, RD / YL faded paint
const GM = 0x565e66, OL = 0x5a5d3e, RU = 0x70432e, FR = 0x2e3237, DK = 0x131518, ST = 0x84857f, LT = 0x75756a, RD = 0x84301f, YL = 0x94722f;
const PAINT = new Set([GM, OL, LT]);
const SENS = [2.2, .15, .02], MUZ = [2.6, .7, .12], HOT = [2.5, .32, .04], FIRE = [2.6, .75, .18], WARM = [1.5, .82, .36];
const _c = new THREE.Color(), _m = new M4(), _m2 = new M4(), _nm = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new Q4(), _p = new V3(), _s = new V3(1, 1, 1), _a = new V3(), _b = new V3(), _n = new V3(), _up = new V3(0, 1, 0);
class Build {
  constructor() { this.P = []; this.N = []; this.C = []; this.G = []; this.B = []; this.b = 0; }
  on(b) { this.b = b; return this; }
  mat(x, y, z, r) { _q.identity(); if (r) _q.setFromEuler(_e.set(r[0], r[1] || 0, r[2] || 0, 'YXZ')); return _m.compose(_p.set(x, y, z), _q, _s); }
  col(hex, o) { _c.set(hex); this.r = _c.r; this.g = _c.g; this.bl = _c.b; this.gl = o.g || null; this.ch = o.ch || 0; this.pt = PAINT.has(hex) ? 1 : 0; }
  vert(v, n, k) { const G = this.gl; this.P.push(v.x, v.y, v.z); this.N.push(n.x, n.y, n.z); k *= n.y > .7 ? 1.1 : n.y < -.5 ? .7 : 1; this.C.push(this.r * k, this.g * k, this.bl * k); if (G) this.G.push(G[0], G[1], G[2], this.ch); else this.G.push(0, 0, 0, this.pt); this.B.push(this.b); }
  /** flat polygon (convex) from an array of V3 (already transformed), oriented away from `c` */
  poly(vs, c, k = 1) {
    _a.subVectors(vs[1], vs[0]); _b.subVectors(vs[2], vs[0]); _n.crossVectors(_a, _b).normalize(); let mx = 0, my = 0, mz = 0; for (const v of vs) { mx += v.x; my += v.y; mz += v.z; } const l = vs.length, flip = (mx / l - c.x) * _n.x + (my / l - c.y) * _n.y + (mz / l - c.z) * _n.z < 0; if (flip) _n.negate();
    for (let i = 1; i < l - 1; i++) { this.vert(vs[0], _n, k); if (flip) { this.vert(vs[i + 1], _n, k); this.vert(vs[i], _n, k); } else { this.vert(vs[i], _n, k); this.vert(vs[i + 1], _n, k); } }
  }
  /** armour block with worn (lighter) bevels. o: b bevel, tx tz = scale of the top face, sx sz = shift of the top face, r rotation, g glow, ch glow channel, e edge brightness */
  bx(w, h, d, x, y, z, col, o = {}) {
    const m = this.mat(x, y, z, o.r), S = [w / 2, h / 2, d / 2], b = min(o.b ?? .025, S[0] * .6, S[1] * .6, S[2] * .6), V = [], ed = o.g ? 1 : o.e ?? 1.5; this.col(col, o);
    for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], q = []; for (let a = 0; a < 3; a++) { const f = [0, 1, 2].map(i => i === a ? s[i] : s[i] * (1 - b / S[i])), k = (f[1] + 1) / 2; q.push(new V3(f[0] * S[0] * lerp(1, o.tx ?? 1, k) + (o.sx || 0) * k, f[1] * S[1], f[2] * S[2] * lerp(1, o.tz ?? 1, k) + (o.sz || 0) * k).applyMatrix4(m)); } V.push(q); }
    const C = new V3((o.sx || 0) / 2, 0, (o.sz || 0) / 2).applyMatrix4(m), bit = [1, 2, 4];
    for (let a = 0; a < 3; a++) { const u = bit[(a + 1) % 3], v = bit[(a + 2) % 3], A = bit[a], a1 = (a + 1) % 3; for (const s of [0, A]) this.poly([V[s][a], V[s | u][a], V[s | u | v][a], V[s | v][a]], C); for (const i of [0, A]) for (const j of [0, u]) this.poly([V[i | j][a], V[i | j | v][a], V[i | j | v][a1], V[i | j][a1]], C, ed); }
    for (let c = 0; c < 8; c++) this.poly(V[c], C, ed); return this;
  }
  /** cylinder / cone from a to b. o: seg, cap = colour of the end cap (bores, lenses), g + ch = glowing, gc = only the end cap glows */
  tube(a, b, r0, r1, col, o = {}) {
    const A = new V3(...a), D = new V3(...b).sub(A), l = D.length(), n = o.seg || 8, R0 = [], R1 = [], N = []; D.multiplyScalar(1 / l); const Q = new Q4().setFromUnitVectors(_up, D), sl = (r0 - r1) / l;
    for (let i = 0; i <= n; i++) { const t = (i + .5) / n * TAU, c = cos(t), s = sin(t); R0.push(new V3(c * r0, 0, s * r0).applyQuaternion(Q).add(A)); R1.push(new V3(c * r1, l, s * r1).applyQuaternion(Q).add(A)); N.push(new V3(c, sl, s).normalize().applyQuaternion(Q)); }
    this.col(col, o); for (let i = 0; i < n; i++) { const j = i + 1; this.vert(R0[i], N[i], 1); this.vert(R1[i], N[i], 1); this.vert(R1[j], N[j], 1); this.vert(R0[i], N[i], 1); this.vert(R1[j], N[j], 1); this.vert(R0[j], N[j], 1); }
    const dn = D.clone().negate(); if (r0 > .001) for (let i = 0; i < n; i++) { this.vert(A, dn, 1); this.vert(R0[i], dn, 1); this.vert(R0[i + 1], dn, 1); }
    if (r1 > .001) { const E = A.clone().addScaledVector(D, l); if (o.cap != null || o.gc) { for (let i = 0; i < n; i++) { const p = R1[i].clone().lerp(E, .3), q = R1[i + 1].clone().lerp(E, .3); this.vert(R1[i], D, 1.5); this.vert(p, D, 1.5); this.vert(R1[i + 1], D, 1.5); this.vert(p, D, 1.5); this.vert(q, D, 1.5); this.vert(R1[i + 1], D, 1.5); R1[i] = p; if (i === n - 1) R1[n] = q; } this.col(o.cap ?? DK, { g: o.gc, ch: o.ch }); } for (let i = 0; i < n; i++) { this.vert(E, D, 1); this.vert(R1[i + 1].clone().lerp(R1[i + 1], 0), D, 1); this.vert(R1[i], D, 1); } } return this;
  }
  /** cylinder centred at x,y,z along axis 'x' | 'y' | 'z' */
  cy(ax, r, len, x, y, z, col, o = {}) { const h = len / 2, i = ax === 'x' ? 0 : ax === 'y' ? 1 : 2, a = [x, y, z], b = [x, y, z]; a[i] -= h; b[i] += h; return this.tube(a, b, r, o.r1 ?? r, col, o); }
  /** extruded convex outline. ax 'x': points (z,y), 'y': points (x,z), 'z': points (x,y); th = thickness along ax */
  ext(ax, pts, th, x, y, z, col, o = {}) {
    const m = this.mat(x, y, z, o.r), f = (p, t) => (ax === 'x' ? new V3(t, p[1], p[0]) : ax === 'y' ? new V3(p[0], t, p[1]) : new V3(p[0], p[1], t)).applyMatrix4(m), k = o.in ?? 1, cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length, C = f([cx, cy], 0);
    const T = pts.map(p => f([lerp(cx, p[0], k), lerp(cy, p[1], k)], th / 2)), U = pts.map(p => f(o.one ? p : [lerp(cx, p[0], k), lerp(cy, p[1], k)], -th / 2)); this.col(col, o); this.poly(T, C); this.poly(U, C); const ed = o.g ? 1 : o.e ?? 1.5;
    if (k < 1 && !o.one) { const Mi = pts.map(p => f(p, 0)); for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; this.poly([T[i], T[j], Mi[j], Mi[i]], C, ed); this.poly([U[i], U[j], Mi[j], Mi[i]], C, ed); } } else for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; this.poly([T[i], T[j], U[j], U[i]], C, ed); } return this;
  }
  geo(g, x, y, z, col, o = {}) { const m = this.mat(x, y, z, o.r).clone(); if (o.s) m.scale(_a.set(...o.s)); g = g.index ? g.toNonIndexed() : g; _nm.getNormalMatrix(m); const P = g.attributes.position, N = g.attributes.normal, v = new V3(), n = new V3(); this.col(col, o); for (let i = 0; i < P.count; i++) this.vert(v.fromBufferAttribute(P, i).applyMatrix4(m), n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(), 1); return this; }
  ball(r, x, y, z, col, o = {}) { return this.geo(new THREE.SphereGeometry(r, o.ws || 8, o.hs || 6), x, y, z, col, o); }
  ring(r, t, x, y, z, col, o = {}) { return this.geo(new THREE.TorusGeometry(r, t, o.ts || 5, o.seg || 12), x, y, z, col, o); }
  hose(pts, r, col, o = {}) { return this.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), o.n || 7, r, 5), 0, 0, 0, col, o); }
  build() {
    const g = new THREE.BufferGeometry(), n = this.B.length, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), F = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); for (let i = 0; i < n; i++) { si[i * 4] = this.B[i]; sw[i * 4] = 255; }
    F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aGlow', this.G, 4); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); return g;
  }
}

// ============================================================ material
/** worn painted metal: grime, scratches, char marks growing with uDmg, 9 glow channels, per-machine paint tint. One shared program. */
function machineMat(u) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .74, metalness: .12 }), { rim: { color: 0x9db8e6, strength: .5, power: 2.4 }, flash: u.flash }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uGl = u.glow; sh.uniforms.uTint = u.tint; sh.uniforms.uAlt = u.alt; sh.uniforms.uDmg = u.dmg;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlow; uniform float uGl[9]; uniform vec4 uAlt; varying vec3 vGl, vBp; varying float vPt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ int ch = int(aGlow.a+.5); vGl = ch==0 ? mix(aGlow.rgb, uAlt.rgb*step(.01,aGlow.r), uAlt.a) : aGlow.rgb; vGl *= uGl[ch]; vPt = aGlow.r > 0. ? 0. : aGlow.a; vBp = position + skinIndex.x*vec3(1.71,.93,2.37); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGl, vBp; varying float vPt; uniform vec3 uTint; uniform float uDmg;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float a = n3(vBp*7.), b = n3(vBp*23.+4.7); diffuseColor.rgb *= mix(vec3(1.), uTint, vPt)*(.66+.42*a+.3*b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.085,.045), vPt*.75*smoothstep(.62,.78,a*.6+b*.4)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.32,.31,.29), vPt*.5*smoothstep(.8,.92,b));
        diffuseColor.rgb *= 1.-.8*smoothstep(1.02-uDmg*.62, 1.2-uDmg*.62, n3(vBp*4.3+9.1)*.75+b*.3); }`)
      .replace('#include <opaque_fragment>', '{ float gn = clamp(normalize(vNormal).z,0.,1.); outgoingLight += vGl*(.45+.7*gn*gn) + (diffuseColor.rgb+.015)*.1*(.35+.65*gn); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + 'machine'; return mat;
}

// ============================================================ bone maths (module scratch, nothing allocates per frame)
const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), v7 = new V3(), vA = new V3(), vT = new V3(), vP = new V3(), vE = new V3(), vD = new V3(), vU = new V3();
const eu = new THREE.Euler(), qa = new Q4(), qb = new Q4(), mA = new M4(), one = new V3(1, 1, 1), ID = new M4();
/** bone matrix from origin, y axis (unit) and z hint */
function basis(M, o, y, zh, sy = 1) {
  v5.crossVectors(y, zh); const l = v5.length(); if (l < 1e-5) v5.set(1, 0, 0); else v5.multiplyScalar(1 / l); v6.crossVectors(v5, y);
  const e = M.elements; e[0] = v5.x; e[1] = v5.y; e[2] = v5.z; e[3] = 0; e[4] = y.x * sy; e[5] = y.y * sy; e[6] = y.z * sy; e[7] = 0; e[8] = v6.x; e[9] = v6.y; e[10] = v6.z; e[11] = 0; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[15] = 1;
}
/** two-bone IK from A toward T, the joint bends toward `pole`. Both bones hang along -y; zs +1: their +z faces the pole, -1: away from it. End point in vE */
function ik(Mu, Ml, A, T, l1, l2, pole, zs) {
  v1.subVectors(T, A); let len = v1.length(); if (len < 1e-4) { v1.set(0, -1, 0); len = 1e-4; } else v1.multiplyScalar(1 / len); len = clamp(len, abs(l1 - l2) + .03, (l1 + l2) * .998);
  v2.copy(pole).addScaledVector(v1, -pole.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(0, 0, 1).addScaledVector(v1, -v1.z); v2.normalize();
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = sqrt(1 - c * c);
  v3.copy(A).addScaledVector(v1, l1 * c).addScaledVector(v2, l1 * s); vE.copy(A).addScaledVector(v1, len); v7.copy(v2).multiplyScalar(zs);
  v4.subVectors(A, v3).normalize(); basis(Mu, A, v4, v7); v4.subVectors(v3, vE).normalize(); basis(Ml, v3, v4, v7);
}
/** child bone: parent * T(x,y,z) * R(rx,ry,rz) */
function fk(M, i, p, x, y, z, rx = 0, ry = 0, rz = 0, sc = 1) { qb.setFromEuler(eu.set(rx, ry, rz, 'YXZ')); mA.compose(v1.set(x, y, z), qb, v2.set(sc, sc, sc)); M[i].multiplyMatrices(p < 0 ? ID : M[p], mA); }
/** hydraulic cylinder stretched from a point on bone pa to a point on bone pb; authored from y = 0 to y = -1 */
function link(M, i, pa, ax, ay, az, pb, bx, by, bz) { vA.set(ax, ay, az).applyMatrix4(M[pa]); vE.set(bx, by, bz).applyMatrix4(M[pb]); v4.subVectors(vA, vE); const l = max(.001, v4.length()); v4.multiplyScalar(1 / l); v7.setFromMatrixColumn(M[pa], 2); basis(M[i], vA, v4, v7, l); }

// pose vector: body offset + pitch/yaw/roll, torso, head, left arm, right arm, extras, glow channels
const BX = 0, BY = 1, BZ = 2, BP = 3, BW = 4, BR = 5, TP = 6, TW = 7, TR = 8, HP = 9, HW = 10, HR = 11, AL = 12, AR = 25, X0 = 38, X1 = 39, X2 = 40, X3 = 41, X4 = 42, X5 = 43, X6 = 44, G0 = 48, G1 = 49, G2 = 50, G3 = 51, G4 = 52, G5 = 53, G6 = 54, G7 = 55, G8 = 56, NP = 57;
/** arm key: hand position (torso space, y measured from the ground at rest), elbow pole, tool direction (+z of the hand bone), tool up, space 0 = moves with the torso, 1 = level aim space on the ground */
const arm = (T, i, K) => { for (let j = 0; j < 13; j++) T[i + j] = K[j]; };
const armMix = (T, i, K, k) => { for (let j = 0; j < 13; j++) T[i + j] += (K[j] - T[i + j]) * k; };
/** ANIM tables: { state: [[channel, p0,v0, p1,v1..], [AL | AR, p0,KEY0, p1,KEY1..]] } */
function track(T, p, a) {
  const i = a[0]; if (typeof a[2] === 'number') { if (p <= a[1]) { T[i] = a[2]; return; } for (let k = 3; k < a.length; k += 2) if (p < a[k]) { let u = (p - a[k - 2]) / (a[k] - a[k - 2]); u = u * u * (3 - 2 * u); T[i] = a[k - 1] + (a[k + 1] - a[k - 1]) * u; return; } T[i] = a[a.length - 1]; return; }
  if (p <= a[1]) return arm(T, i, a[2]); for (let k = 3; k < a.length; k += 2) if (p < a[k]) { let u = (p - a[k - 2]) / (a[k] - a[k - 2]); u = u * u * (3 - 2 * u); arm(T, i, a[k - 1]); return armMix(T, i, a[k + 1], u); } arm(T, i, a[a.length - 1]);
}
const tracks = (T, p, L) => { if (L) for (let i = 0; i < L.length; i++) track(T, p, L[i]); };
/** mirrored arm key (left <-> right) */
const mir = K => K.map((v, i) => i === 0 || i === 3 || i === 6 || i === 9 ? -v : v);

// ============================================================ feet: planted in the WORLD, stepping in time with the walked distance
class Feet {
  /** H = [[x, z, phase, group]]; cycle = distance walked per full cycle, duty = planted share, lift = step height, tol = allowed drift at rest */
  constructor(H, cycle, duty, lift, tol, idle = .3) { this.H = H; this.n = H.length; this.cycle = cycle; this.duty = duty; this.lift = lift; this.tol = tol; this.idle = idle; const f = () => new Float32Array(this.n); this.x = new Float64Array(this.n); this.z = new Float64Array(this.n); this.a = new Float64Array(this.n); this.sx = new Float64Array(this.n); this.sz = new Float64Array(this.n); this.sa = new Float64Array(this.n); this.u = f(); this.y = f(); this.p = f(); this.hx = f(); this.hz = f(); this.mx = f(); this.my = f(); this.mz = f(); this.myaw = f(); this.land = 0; }
  home(m, i) { const c = m.c, s = m.s, h = this.H[i], k = m.spread || 1; this.hx[i] = 0; _a.set(m.x + (h[0] * c + h[1] * s) * k, 0, m.z + (h[1] * c - h[0] * s) * k); return _a; }
  reset(m) { for (let i = 0; i < this.n; i++) { const h = this.home(m, i); this.x[i] = h.x; this.z[i] = h.z; this.a[i] = m.face; this.u[i] = -1; this.y[i] = this.p[i] = 0; } this.land = 0; this.out(m); }
  busy(g) { for (let i = 0; i < this.n; i++) if (this.H[i][3] !== g && this.u[i] >= 0 && this.u[i] < .8) return true; return false; }
  update(m, dt, dg) {
    this.land = max(0, this.land - dt * 6); const mv = m.spd > .25, cyc = this.cycle * (m.long || 1), sw = (1 - this.duty) * cyc, st = this.duty * cyc;
    for (let i = 0; i < this.n; i++) {
      const H = this.H[i], h = this.home(m, i), hx = h.x, hz = h.z, err = hypot(this.x[i] - hx, this.z[i] - hz); if (err > cyc * 1.3 + this.tol) { this.x[i] = hx; this.z[i] = hz; this.a[i] = m.face; this.u[i] = -1; }
      if (this.u[i] < 0) { const ph = fract(m.gait / this.cycle + H[2]); let go = false; if (mv) go = ph > this.duty && ph < this.duty + (1 - this.duty) * .5; const da = abs(angDiff(this.a[i], m.face)); if (!go && (err > (mv ? st * .62 : this.tol) || da > .55) && !this.busy(H[3])) go = true; if (go && dt > 0) { this.u[i] = 0; this.sx[i] = this.x[i]; this.sz[i] = this.z[i]; this.sa[i] = this.a[i]; } }
      if (this.u[i] >= 0) {
        const r = max(dg / sw, dt / this.idle * (1 + min(err, 1))), left = r > 1e-6 ? (1 - this.u[i]) / r * dt : 0, u = this.u[i] = min(1, this.u[i] + r), a = mv ? min(st * .5, m.spd * .3) + min(m.spd * left, sw) : 0, tx = hx + m.wx * a, tz = hz + m.wz * a, k = u * u * (3 - 2 * u) * .7 + u * .3, L = this.lift * clamp(hypot(tx - this.sx[i], tz - this.sz[i]) / .35 + .3, .3, 1);
        this.x[i] = lerp(this.sx[i], tx, k); this.z[i] = lerp(this.sz[i], tz, k); this.a[i] = this.sa[i] + angDiff(this.sa[i], m.face) * k; this.y[i] = L * sin(PI * u ** .8); this.p[i] = m.fwd * (u < .4 ? .55 * sin(u / .4 * PI) : -.28 * sin((u - .4) / .6 * PI)); if (u >= 1) { this.u[i] = -1; this.y[i] = this.p[i] = 0; this.land = 1; }
      }
    }
    this.out(m);
  }
  out(m) { for (let i = 0; i < this.n; i++) { const dx = this.x[i] - m.x, dz = this.z[i] - m.z; this.mx[i] = dx * m.c - dz * m.s; this.mz[i] = dx * m.s + dz * m.c; this.my[i] = this.y[i]; this.myaw[i] = angDiff(m.face, this.a[i]); } }
}
/** leg i: hip (in bone `root`), thigh, shin, foot bones. back = knees point backwards (digitigrade) */
function leg(M, F, i, root, hx, hy, hz, up, lo, ft, l1, l2, ah, toe, px, py, pz, zs) {
  const pt = F.p[i], yw = F.myaw[i]; vA.set(hx, hy, hz).applyMatrix4(M[root]); vT.set(F.mx[i], F.my[i] + ah + abs(sin(pt)) * toe, F.mz[i]); vP.set(px, py, pz); ik(M[up], M[lo], vA, vT, l1, l2, vP, zs);
  if (ft >= 0) { const sy = sin(yw), cy = cos(yw), s = sin(pt), c = cos(pt); v4.set(sy * s, c, cy * s); vP.set(sy * c, -s, cy * c); basis(M[ft], vE, v4, vP); }
}

// ============================================================ model base
const TINTS = [[1, 1, 1], [1.02, .98, .82], [1.1, .88, .74], [.84, .92, 1], [.94, 1.02, .84]];
class Model {
  constructor(key, geo, nb, R, cy, feet) {
    this.key = key; this.flash = { value: 0 }; this.glow = { value: new Float32Array(9).fill(1) }; this.tint = { value: new V3(1, 1, 1) }; this.alt = { value: new THREE.Vector4(1.4, 2, 3, 0) }; this.dmg = { value: 0 };
    this.bones = []; const inv = []; for (let i = 0; i < nb; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; this.bones.push(b); inv.push(new M4()); } this.M = this.bones.map(b => b.matrixWorld); this.skel = new THREE.Skeleton(this.bones, inv);
    const s = this.mesh = new THREE.SkinnedMesh(geo, machineMat(this)); s.bindMode = 'detached'; s.bind(this.skel, new M4()); s.castShadow = s.receiveShadow = true; s.boundingSphere = new THREE.Sphere(new V3(0, cy, 0), R); s.visible = false; addOutline(s, .028);
    this.T = new Float32Array(NP); this.cur = new Float32Array(NP); this.from = new Float32Array(NP); this.P = new Float32Array(NP); this.feet = feet; this.x = this.z = this.face = this.gait = this.spd = this.wx = this.fwd = 0; this.wz = this.c = 1; this.s = 0; this.st = ''; this.live = false;
  }
  reset(e) {
    this.fresh = true; this.st = this.prev = ''; this.lt = 0; this.age = 0; this.bt = this.bd = 1; this.spd = e.spd || 0; this.w = 0; this.face = e.face || 0; this.c = cos(this.face); this.s = sin(this.face); this.x = e.x; this.z = e.z; this.gait = e.gait || 0; this.wx = this.s; this.wz = this.c; this.fwd = 1; this.lvx = this.lvz = this.ax = this.az = this.turn = this.knx = this.knz = 0; this.wake = e.aware ? 1 : 0; this.hurt = 0; this.spin = 0; this.long = 1; this.spread = 1;
    const r = new RNG(((e.seed || 1) * 7919 + (e.id || 0) * 31) >>> 0); this.s0 = r.next() * 50; this.s1 = r.next(); const t = TINTS[r.int(0, TINTS.length - 1)]; this.tint.value.set(t[0], t[1], t[2]).multiplyScalar(r.range(.9, 1.08)); if (this.feet) this.feet.reset(this); this.init(e);
  }
  init() {}
  begin(e, dt, t) {
    this.age += dt; this.t = t; const dg = clamp((e.gait || 0) - this.gait, 0, 1.2), f = e.face || 0; this.turn = dt > 0 ? damp(this.turn, clamp(angDiff(this.face, f) / dt, -8, 8), 9, dt) : this.turn; this.gait = e.gait || 0; this.face = f; this.c = cos(f); this.s = sin(f); this.x = e.x; this.z = e.z;
    const vx = e.vx || 0, vz = e.vz || 0, v = hypot(vx, vz); this.spd = damp(this.spd, e.spd || 0, 14, dt); this.w = smooth(.15, 1, this.spd); if (v > .2) { this.wx = vx / v; this.wz = vz / v; } const lx = vx * this.c - vz * this.s, lz = vx * this.s + vz * this.c, ox = this.lvx, oz = this.lvz; this.fwd = v > .2 ? (this.wx * this.s + this.wz * this.c > -.3 ? 1 : -1) : this.fwd; this.lvx = damp(ox, lx, 9, dt); this.lvz = damp(oz, lz, 9, dt); this.ax = damp(this.ax, lx - this.lvx, 9, dt); this.az = damp(this.az, lz - this.lvz, 9, dt);
    const kx = e.kx || 0, kz = e.kz || 0; this.knx = damp(this.knx, clamp(kx * this.c - kz * this.s, -7, 7), 16, dt); this.knz = damp(this.knz, clamp(kx * this.s + kz * this.c, -7, 7), 16, dt); this.hurt = max(damp(this.hurt, 0, 9, dt), (e.flash || 0));
    const isNew = this.fresh || e.state !== this.st || (e.t || 0) < this.lt - .02; this.lt = e.t || 0; if (isNew) { this.prev = this.st; this.st = e.state; } this.p = clamp(e.dur > 0 ? (e.t || 0) / e.dur : e.p || 0, 0, 1); this.isNew = isNew; this.dg = dg; this.aimL = clamp(angDiff(f, e.aim ?? f), -2.6, 2.6);
    this.wake = e.aware ? min(1, this.wake + dt * 2.2) : max(0, this.wake - dt); const hp = e.maxHp ? clamp(e.hp / e.maxHp, 0, 1) : 1; this.hp = hp; this.dmg.value = damp(this.dmg.value, .12 + (1 - hp) * .8, this.fresh ? 1e3 : 4, dt || .016);
  }
  /** crossfade from the pose shown when the state began to the live target pose; result in P */
  blend(d, dt) {
    const { cur, from, T, P } = this; if (this.fresh) { cur.set(T); from.set(T); this.bt = this.bd = 1; this.fresh = false; } else { if (this.isNew) { from.set(cur); this.bt = 0; this.bd = d; } this.bt += dt; const u = clamp(this.bt / this.bd, 0, 1); if (u >= 1) cur.set(T); else { const w = u * u * (3 - 2 * u); for (let i = 0; i < NP; i++) cur[i] = from[i] + (T[i] - from[i]) * w; } } P.set(cur);
  }
  /** pelvis, torso ring and head bones 0, 1, 2 */
  trunk(P, hy, ty, tz, hx, hdy, hdz) { const M = this.M; fk(M, 0, -1, P[BX], hy + P[BY], P[BZ], P[BP], P[BW], P[BR]); fk(M, 1, 0, 0, ty, tz, P[TP], P[TW] + this.aimL, P[TR]); fk(M, 2, 1, hx, hdy, hdz, P[HP], P[HW], P[HR]); }
  /** i = AL / AR in the pose, shoulder in bone `root`, ry = rest height of that bone, ya = yaw of the level space */
  armIK(P, i, root, ry, sx, sy, sz, up, lo, hd, l1, l2, ya) {
    const M = this.M, ms = P[i + 12], c = cos(ya), s = sin(ya); vA.set(sx, sy, sz).applyMatrix4(M[root]); vT.set(P[i], P[i + 1] - ry, P[i + 2]).applyMatrix4(M[root]); vP.set(P[i + 3], P[i + 4], P[i + 5]).transformDirection(M[root]); vD.set(P[i + 6], P[i + 7], P[i + 8]).normalize(); vU.set(P[i + 9], P[i + 10], P[i + 11]).normalize();
    if (ms > 0) { const x = P[i], z = P[i + 2]; v1.set(x * c + z * s, P[i + 1], z * c - x * s); vT.lerp(v1, ms); v1.set(vD.x * c + vD.z * s, vD.y, vD.z * c - vD.x * s); v2.set(vU.x * c + vU.z * s, vU.y, vU.z * c - vU.x * s); vD.transformDirection(M[root]).lerp(v1, ms); vU.transformDirection(M[root]).lerp(v2, ms); } else { vD.transformDirection(M[root]); vU.transformDirection(M[root]); }
    ik(M[up], M[lo], vA, vT, l1, l2, vP, -1); vD.normalize(); v4.copy(vU).addScaledVector(vD, -vU.dot(vD)); if (v4.lengthSq() < 1e-5) v4.set(0, 1, 0).addScaledVector(vD, -vD.y); v4.normalize(); basis(M[hd], vE, v4, vD);
  }
  end(e, P, fl = .7) { const g = this.glow.value; for (let i = 0; i < 9; i++) g[i] = max(0, P[G0 + i]); this.flash.value = clamp(e.flash || 0, 0, 1) * fl; const s = this.mesh; s.position.set(e.x, e.y || 0, e.z); s.rotation.y = this.face; }
}

// ============================================================ WALKER
const WK = { hy: .72, ty: .13, sh: 1.12 }, W_TY = .85;
const wB = {
  rest: [.52, .74, .3, .7, -.1, -1, -.1, -.2, 1, .25, 1, .2, 0], slump: [.46, .52, .16, .8, 0, -1, -.05, -.34, 1, .3, 1, .4, 0], brace: [.6, .7, .06, .9, 0, -1, .5, -.35, 1, .3, 1, .3, 0],
  wind: [.62, 1.55, -.22, 1, -.1, -.4, .12, .8, -.62, 0, -.62, -.8, 0], wind2: [.6, 1.62, -.34, 1, -.1, -.4, .06, .66, -.86, 0, -.8, -.6, 0], mid: [.42, 1.04, .62, 1, .1, -.3, .5, .02, 1, .8, .6, -.4, 0], end: [-.16, .74, .6, 1, -.2, .2, -.9, -.22, .55, .3, .9, .3, 0], end2: [-.2, .62, .52, 1, -.2, .2, -.95, -.34, .3, .3, .9, .3, 0],
  block: [.36, 1.0, .5, 1, -.4, 0, -1, .32, .22, .1, .8, -.6, 0], fling: [.78, 1.2, -.1, .6, -.5, -1, .8, .5, .5, 0, 1, 0, 0], tuck: [.36, .72, .34, .8, -.2, -.6, -.2, .7, .7, 0, .7, -.7, 0],
};
const wS = {
  rest: [.46, .86, .38, .8, -.3, -.8, .5, -.04, 1, 0, 1, 0, 0], slump: [.48, .66, .3, .8, -.3, -.8, .7, -.25, 1, 0, 1, .2, 0], brace: [.42, .86, .44, .8, -.3, -.8, .3, 0, 1, 0, 1, 0, 0],
  wind: [.64, 1.5, -.12, 1, 0, -.4, .7, .5, -.5, .1, .7, .7, 0], wind2: [.62, 1.56, -.26, 1, 0, -.4, .66, .5, -.7, .1, .7, .7, 0], mid: [.36, 1.0, .66, 1, 0, -.2, .35, -.1, 1, -.35, 1, .1, 0], end: [-.12, .84, .64, 1, 0, .1, -.6, -.2, .9, -.5, 1, 0, 0], end2: [-.16, .76, .56, 1, 0, .1, -.72, -.25, .8, -.5, 1, 0, 0],
  block: [.14, .76, .52, 1, -.3, -.2, .02, .04, 1, 0, 1, 0, 1], fling: [.74, 1.1, .04, .6, -.5, -1, 1, .3, .5, 0, 1, 0, 0], tuck: [.2, .7, .46, .9, -.3, -.4, .1, .1, 1, 0, 1, 0, 0],
};
const wG = {
  rest: [-.44, .86, .12, -.7, -.2, -1, .04, -.24, 1, 0, 1, 0, 0], slump: [-.44, .72, .08, -.7, 0, -1, 0, -1, .55, 0, .6, 1, 0], aim: [-.4, .95, .1, -.8, -.4, -1, .1, 0, 1, 0, 1, 0, 1], back: [-.46, .88, -.04, -.8, 0, -1, .2, -.1, 1, 0, 1, 0, 0],
  block: [-.34, .98, .34, -1, -.4, 0, .8, .34, .7, 0, 1, 0, 0], fling: [-.62, 1.06, -.04, -.6, -.5, -1, -.6, .5, .7, 0, 1, 0, 0], tuck: [-.36, .8, .16, -.8, -.2, -1, .1, .7, .6, 0, 1, -1, 0],
};
const walkerAnim = L => ({
  idle: [[BY, 0, -.13], [BP, 0, .1], [TP, 0, .4], [HP, 0, .45], [TW, 0, .1], [TR, 0, .06], [AL, 0, L.slump], [AR, 0, wG.slump]],
  aimWind: [[BY, 0, 0, .35, -.09], [BZ, 0, 0, .35, -.05], [BP, 0, .04], [TP, 0, .08, .35, .05], [HP, 0, 0, .3, -.06], [AL, 0, L.rest, .35, L.brace], [AR, 0, wG.rest, .32, wG.aim], [G0, 0, 1, .4, 1.5, 1, 2], [G1, 0, 0, .3, .12, .9, 1.25, 1, 1.5]],
  shoot: [[BY, 0, -.09, 1, -.05], [BZ, 0, -.05], [BP, 0, .04], [TP, 0, .05], [HP, 0, -.06], [AL, 0, L.brace], [AR, 0, wG.aim], [G0, 0, 1.6], [G1, 0, .9, 1, .25]],
  windup: [[BY, 0, 0, .4, -.1, 1, -.13], [BZ, 0, 0, .45, -.12, 1, -.17], [BP, 0, .02, .5, -.08], [BW, 0, 0, .5, .3], [TP, 0, .08, .5, -.1, 1, -.16], [TW, 0, 0, .45, .55, 1, .72], [TR, 0, 0, .5, -.12], [HW, 0, 0, .5, -.75], [AL, 0, L.rest, .42, L.wind, 1, L.wind2], [AR, 0, wG.rest, .4, wG.back], [G0, 0, 1, .3, 1.9], [G2, 0, 0, .2, .15, .75, 1.1, 1, 1.4]],
  swing: [[BY, 0, -.13, .5, -.16], [BZ, 0, -.17, .4, .2, 1, .26], [BP, 0, -.08, .4, .16], [BW, 0, .3, .5, -.2], [TP, 0, -.16, .45, .22, 1, .26], [TW, 0, .72, .55, -.6, 1, -.85], [TR, 0, -.12, .5, .1], [HW, 0, -.75, .5, .5], [AL, 0, L.wind2, .32, L.mid, .75, L.end, 1, L.end2], [AR, 0, wG.back], [G0, 0, 1.9], [G2, 0, 1.4, 1, 1.1]],
  recover: [[BY, 0, -.16, .35, -.17, .8, -.02], [BZ, 0, .26, .35, .22, .85, 0], [BP, 0, .16, .8, 0], [BW, 0, -.2, .8, 0], [TP, 0, .26, .35, .32, .85, .08], [TW, 0, -.85, .35, -.8, .85, 0], [HW, 0, .5, .8, 0], [AL, 0, L.end2, .35, L.end2, .85, L.rest], [AR, 0, wG.back, .8, wG.rest], [G0, 0, 1], [G2, 0, 1, .5, .15, .8, 0]],
  block: [[BY, 0, 0, .12, -.17], [BZ, 0, 0, .12, -.06], [BP, 0, .1], [TP, 0, .16], [HP, 0, -.16], [TW, 0, 0, .12, -.12], [AL, 0, L.rest, .1, L.block, .9, L.block, 1, L.rest], [AR, 0, wG.rest, .1, wG.block, .9, wG.block, 1, wG.rest], [G0, 0, 1.3]],
  hide: [[BY, 0, -.25], [BP, 0, .16], [TP, 0, .24], [HP, 0, -.3], [AL, 0, L.tuck], [AR, 0, wG.tuck], [G0, 0, .8]],
  stagger: [[BY, 0, -.02, .25, -.13, 1, -.02], [BZ, 0, 0, .2, -.14, 1, 0], [BP, 0, 0, .15, -.24, .55, .06, 1, 0], [TP, 0, .08, .16, -.42, .5, .2, 1, .08], [TW, 0, 0, .2, .42, .7, -.1, 1, 0], [TR, 0, 0, .2, .2, .7, 0], [HP, 0, 0, .15, -.3, .45, .4, 1, 0], [AL, 0, L.rest, .2, L.fling, 1, L.rest], [AR, 0, wG.rest, .2, wG.fling, 1, wG.rest], [G0, 0, .4]],
});
const WALK_ANIM = [walkerAnim(wB), walkerAnim(wS), walkerAnim(wB)], W_BD = { windup: .1, swing: .04, shoot: .05, block: .09, stagger: .05, chase: .22, hide: .25, idle: .5, aimWind: .12, recover: .06 };

function walkerGeo(v) {
  const g = new Build(), A = [OL, GM, GM][v], B = [GM, OL, RU][v], wide = v === 1 ? 1.12 : 1;
  // pelvis + ring
  g.on(0).bx(.34, .16, .28, 0, 0, 0, FR).cy('y', .19, .07, 0, .1, 0, ST, { seg: 10 }).bx(.18, .2, .1, 0, -.05, .16, A, { tx: 1.3 }).bx(.2, .16, .1, 0, -.02, -.17, FR).cy('x', .09, .56, 0, -.02, 0, FR);
  for (const s of [1, -1]) {
    const T = s > 0 ? 9 : 12;
    // digitigrade legs: thigh forward-down from the hip to a knee at the back, shin forward to the ankle
    g.on(T).bx(.17, .38, .24, 0, -.19, .02, A, { tx: 1.15, tz: 1.1, b: .035 }).bx(.05, .24, .16, s * .1, -.17, .02, B, { r: [0, 0, s * .06] }).cy('x', .085, .22, 0, -.4, 0, ST).cy('x', .05, .25, 0, -.4, 0, FR).bx(.1, .1, .1, 0, -.32, -.12, FR);
    g.on(T + 1).bx(.12, .38, .13, 0, -.21, 0, FR).bx(.2 * wide, .3, .13, 0, -.23, .07, B, { tx: .8, b: .035 }).bx(.14, .08, .06, 0, -.1, .1, LT).tube([.05, -.05, -.07], [.05, -.36, -.07], .022, .022, ST).tube([-.05, -.05, -.07], [-.05, -.36, -.07], .022, .022, ST);
    g.on(T + 2).cy('x', .065, .2, 0, 0, 0, ST).bx(.25 * wide, .09, .3, 0, -.08, .04, A, { tx: .75, tz: .75, b: .03 }).bx(.09, .07, .18, .075, -.095, .24, FR, { tz: .6, sz: -.03 }).bx(.09, .07, .18, -.075, -.095, .24, FR, { tz: .6, sz: -.03 }).bx(.12, .07, .12, 0, -.095, -.16, FR);
    g.on(s > 0 ? 15 : 16).tube([0, 0, 0], [0, -.6, 0], .034, .034, FR).tube([0, -.5, 0], [0, -1, 0], .018, .018, ST);
  }
  // torso: hunched hull, engine pack behind
  g.on(1).bx(.4, .14, .36, 0, .03, 0, FR);
  g.bx(.54 * wide, .32, .46, 0, .2, .03, A, { tx: 1.05, tz: .8, sz: .02, b: .04 }).bx(.5 * wide, .15, .44, 0, .43, -.02, v === 1 ? OL : LT, { tx: .72, tz: .7, sz: -.05, b: .04 }).bx(.3, .12, .1, 0, .08, .27, B, { tx: 1.2, sz: .03 });
  g.bx(.42, .38, .2, 0, .26, -.3, FR, { b: .035 }).bx(.34, .05, .03, 0, .34, -.41, DK).bx(.34, .05, .03, 0, .24, -.41, DK).bx(.2, .035, .03, 0, .14, -.41, DK, { g: FIRE, ch: 5 });
  for (const s of [1, -1]) if (v !== 2 || s > 0) g.tube([s * .15, .38, -.33], [s * .17, .68, -.4], .05, .04, RU, { cap: DK });
  g.cy('x', .1, .86 * wide, 0, .27, 0, FR).hose([[.2, .2, -.3], [.34, .1, -.24], [.3, .05, -.02]], .025, DK).hose([[-.2, .16, -.32], [-.33, .02, -.2], [-.24, -.02, 0]], .025, DK);
  if (v === 1) g.bx(.3, .06, .3, 0, .52, -.05, GM).tube([-.24, .4, -.3], [-.3, .95, -.34], .014, .008, FR);
  if (v === 2) g.bx(.26, .2, .3, .1, .52, -.1, OL, { tx: .8, tz: .7, b: .03 }).bx(.06, .05, .31, .1, .56, -.1, RD).tube([.28, .4, -.28], [.34, .92, -.34], .014, .008, FR);
  if (v === 0) g.bx(.06, .02, .3, .12, .515, -.06, RD, { b: .005 });
  // head: low armoured cowl between the shoulders
  g.on(2).bx(.28, .17, .24, 0, 0, .05, B, { tx: .75, tz: .7, sz: -.04, b: .03 }).bx(.2, .06, .1, 0, -.09, .1, FR);
  if (v === 0) g.tube([.045, .01, .12], [.045, .01, .2], .062, .055, FR, { gc: SENS }).bx(.05, .04, .03, -.075, .02, .175, DK, { g: SENS });
  if (v === 1) g.bx(.22, .045, .04, 0, .012, .165, DK, { g: SENS, b: .008 }).bx(.3, .05, .1, 0, .06, .12, FR);
  if (v === 2) for (const [x, y] of [[-.075, .02], [0, .045], [.075, .02]]) g.tube([x, y, .1], [x, y, .19], .042, .036, FR, { gc: SENS });
  // left upper arm, forearm
  g.on(6).cy('x', .09, .2, 0, 0, 0, ST).bx(.13, .32, .14, 0, -.17, 0, FR).bx(v === 0 ? .26 : .22, .24, .36, .04, 0, 0, v === 0 ? RU : A, { tx: .8, tz: .75, b: .04, r: [0, 0, .16] }).bx(.03, .1, .2, .17, 0, 0, LT, { r: [0, 0, .16] });
  g.on(7).cy('x', .075, .18, 0, 0, 0, ST).bx(.15, .34, .17, 0, -.18, .01, B, { tx: .85, tz: .9, b: .035 }).tube([0, -.02, .1], [0, -.3, .1], .025, .02, ST);
  g.on(8);
  if (v === 0) { g.bx(.13, .17, .2, 0, 0, .02, FR).cy('x', .06, .17, 0, 0, .06, ST).ext('x', [[.04, .06], [.74, .13], [.94, .02], [.84, -.16], [.12, -.1]], .06, 0, 0, 0, ST, { in: .86 }).bx(.075, .07, .5, 0, .09, .34, RU, { b: .015 }).ext('x', [[.12, -.09], [.12, -.125], [.86, -.2], [.98, .02], [.93, .03], [.83, -.15]].slice(0, 6), .035, 0, 0, 0, LT, { g: HOT, ch: 2 }); }
  if (v === 1) { g.bx(.14, .16, .16, 0, 0, .03, FR).bx(.44, 1.02, .06, 0, 0, .15, GM, { b: .02 }); for (const s of [1, -1]) g.bx(.2, .92, .055, s * .3, -.02, .105, OL, { r: [0, s * .5, 0], b: .02 }).bx(.035, .9, .07, s * .4, -.02, .05, LT, { g: HOT, ch: 2, r: [0, s * .5, 0], b: .01 }); g.bx(.4, .05, .075, 0, -.53, .14, LT, { g: HOT, ch: 2, b: .012 }).bx(.48, .07, .1, 0, .5, .13, LT).bx(.26, .06, .08, 0, .3, .16, DK).bx(.3, .2, .03, 0, -.2, .175, RD, { b: .01 }).bx(.46, .05, .09, 0, .08, .14, FR).bx(.46, .05, .09, 0, -.38, .14, FR); for (const x of [-.17, .17]) for (const y of [.42, -.44]) g.cy('z', .026, .04, x, y, .185, LT, { seg: 6 }); }
  if (v === 2) { g.bx(.16, .17, .18, 0, 0, .02, FR).cy('z', .1, .08, 0, 0, .12, ST); for (const [x, y, r] of [[.085, .05, 0], [-.085, .05, 0], [0, -.1, PI]]) g.ext('x', [[.1, .05], [.36, .1], [.58, -.02], [.36, -.02], [.1, -.05]], .07, x, y, 0, B, { r: [0, 0, r], in: .85 }).ext('x', [[.4, .06], [.6, -.025], [.36, -.045], [.36, .0]], .05, x, y, 0, LT, { r: [0, 0, r], g: HOT, ch: 2 }); }
  // right (gun) arm
  g.on(3).cy('x', .085, .18, 0, 0, 0, ST).bx(.12, .24, .13, 0, -.12, 0, FR).bx(.2, .2, .3, -.03, .02, 0, v === 0 ? A : B, { tx: .8, tz: .75, b: .035, r: [0, 0, -.14] });
  g.on(4).cy('x', .07, .16, 0, 0, 0, ST).bx(.12, .24, .13, 0, -.13, 0, FR);
  g.on(5);
  if (v === 0) g.bx(.2, .22, .44, 0, .02, .04, A, { tx: .85, tz: .9, b: .03 }).bx(.21, .06, .2, 0, -.02, -.02, RD, { b: .012 }).cy('x', .1, .1, -.13, -.03, .08, FR, { seg: 10 }).bx(.07, .05, .3, 0, .15, .02, FR).hose([[0, .1, -.16], [.04, .22, -.28], [.16, .2, -.34]], .028, DK);
  if (v === 1) g.bx(.19, .2, .34, 0, .01, .04, GM, { tz: .85, b: .03 }).bx(.1, .2, .12, 0, -.15, .02, FR).bx(.2, .05, .1, 0, .06, .1, LT);
  if (v === 2) { g.bx(.42, .36, .34, 0, .05, -.02, OL, { tx: .85, tz: .85, b: .04 }).bx(.36, .1, .2, 0, .24, -.04, LT, { tx: .8, b: .03 }).bx(.43, .06, .1, 0, .04, .06, RD, { b: .012 }).cy('x', .13, .36, 0, .06, -.22, FR, { seg: 10 }); }
  g.on(17);
  if (v === 0) g.cy('z', .062, .46, 0, .02, .42, FR).cy('z', .082, .16, 0, .02, .32, ST).tube([0, .02, .54], [0, .02, .68], .088, .088, GM, { gc: MUZ, ch: 1 }).bx(.2, .05, .06, 0, .02, .6, FR);
  if (v === 1) g.cy('z', .07, .26, 0, .01, .32, FR).tube([0, .01, .4], [0, .01, .52], .095, .1, ST, { gc: MUZ, ch: 1 });
  if (v === 2) for (const [x, y] of [[-.11, -.03], [.11, -.03], [0, .14]]) g.cy('z', .072, .46, x, y, .32, FR).tube([x, y, .5], [x, y, .66], .09, .09, ST, { gc: MUZ, ch: 1 });
  return g.build();
}
class Walker extends Model {
  constructor(v, geo) { super('walker' + v, geo, 18, 1.75, .9, new Feet([[.27, 0, 0, 0], [-.27, 0, .5, 1]], 1.7, .6, .19, .16, .26)); this.v = v; this.A = WALK_ANIM[v]; this.L = v === 1 ? wS : wB; this.rc = 0; }
  update(dt, t, e) {
    this.begin(e, dt, t); const { T, P, M, v, w } = this, st = e.state, L = this.L, p = this.p; T.fill(0); T[TP] = .08; T[G0] = 1; T[G5] = .55; arm(T, AL, L.rest); arm(T, AR, wG.rest);
    if (st === 'idle') { const k = (1 - this.wake) * (1 - w * .75); tracks(T, 0, this.A.idle); for (let i = 0; i < G0; i++) if (i < AL) T[i] = lerp(i === TP ? .08 : 0, T[i], k); if (k < 1) { armMix(T, AL, L.rest, 1 - k); armMix(T, AR, wG.rest, 1 - k); } T[G0] = lerp(1, .22 + .1 * sin(t * 1.7 + this.s0), 1 - this.wake); T[G5] = .12; }
    else if (st === 'recover' && this.prev !== 'swing') { T[BY] = -.05 * (1 - p); arm(T, AR, wG.aim); armMix(T, AR, wG.rest, smooth(.2, 1, p)); arm(T, AL, L.brace); armMix(T, AL, L.rest, p); T[G1] = .25 * (1 - p); }
    else if (st === 'hide') { tracks(T, 0, this.A.hide); const k = 1 - w * .6; T[BY] *= k; }
    else tracks(T, p, this.A[st]);
    this.blend(this.prev === 'idle' && st === 'chase' ? .45 : W_BD[st] || .14, dt);
    // procedural layers: walk, lean, knock-back, recoil, servo tremble
    const F = this.feet, ph = this.gait / .85, s = fract(ph), sd = floor(ph) & 1 ? -1 : 1, still = 1 - w, rc = this.rc = max(damp(this.rc, 0, 11, dt), e.recoil || 0), wk = this.wake < 1 && this.wake > 0 ? sin(this.wake * PI) : 0;
    P[BY] += w * (-.035 - .055 * exp(-s * 7) + .035 * sin(s * PI)) - F.land * .02 * still - abs(this.knx) * .008 - abs(this.knz) * .012; P[BX] += w * .05 * sd * sin(s * PI) + clamp(this.knx * .02, -.12, .12); P[BR] += -w * .075 * sd * sin(s * PI) - this.lvx * .035 - this.knx * .045; P[BP] += this.lvz * .04 + this.az * .05 + this.knz * .055 + w * .05 * exp(-s * 6); P[BW] += w * .12 * sd * cos(s * PI);
    P[TW] -= w * .16 * sd * cos(s * PI); P[TP] += w * .05 + this.knz * .05 + w * .05 * exp(-max(0, s - .06) * 6) - rc * .13; P[TR] += w * .04 * sd * sin(s * PI) - this.knx * .04; P[BZ] -= rc * .05; P[HW] += still * noise(t * .9, this.s0) * .22 * this.wake; P[HP] -= P[TP] * .5 + w * .06; P[TP] -= wk * .3;
    if (P[AL + 12] < .5) { P[AL + 2] -= w * .07 * sd * cos(s * PI); P[AL + 1] += w * .02 * sin(s * TAU); } P[AR + 1] += rc * .03; P[AR + 2] -= rc * .06; P[AR + 7] += rc * .16;
    if (st === 'aimWind' || st === 'windup') { const k = (st === 'windup' ? .012 : .005) * p; P[BX] += sin(t * 61) * k; P[AL + 1] += sin(t * 53) * k; }
    if (st === 'stagger') P[G0] *= sin(t * 60 + this.s0) > 0 ? 1.6 : .2; P[G0] += wk * 2;
    F.update(this, dt, this.dg); this.trunk(P, WK.hy, WK.ty, 0, 0, .27, .25); const M0 = M; this.armIK(P, AL, 1, W_TY, .39 * (v === 1 ? 1.08 : 1), .27, 0, 6, 7, 8, .34, .34, this.aimL); this.armIK(P, AR, 1, W_TY, -.37, .27, 0, 3, 4, 5, .26, .27, this.aimL);
    fk(M0, 17, 5, 0, 0, -rc * .13); const bk = v === 1 ? 1.1 : 1;
    leg(M, F, 0, 0, .22 * bk, -.02, 0, 9, 10, 11, .4, .42, .13, .12, .16, .15, -1, -1); leg(M, F, 1, 0, -.22 * bk, -.02, 0, 12, 13, 14, .4, .42, .13, .12, -.16, .15, -1, -1);
    link(M, 15, 9, 0, -.12, .13, 10, 0, -.2, .1); link(M, 16, 12, 0, -.12, .13, 13, 0, -.2, .1); this.end(e, P);
  }
}

// ============================================================ DRONE and BIT: light machines
/** kick of the shots fired n x gap apart since the state began */
const kick = (t, n, gap) => { let k = 0; for (let i = 0; i < n; i++) if (t >= i * gap) k = max(k, exp(-(t - i * gap) * 13)); return k; };
const LIGHT_ANIM = {
  shootWind: [[BP, 0, 0, .7, -.16], [BZ, 0, 0, .8, -.12], [G0, 0, 1, 1, 2.3], [G1, 0, .1, .8, 1.1, 1, 1.7]], shoot: [[BP, 0, -.1, 1, 0], [BZ, 0, -.08, 1, 0], [G0, 0, 1.9, 1, 1], [G1, 0, .4]],
  dart: [[BZ, 0, 0, .28, -.32, .42, -.4, .5, .24, 1, .08], [BY, 0, 0, .28, .2, .42, .22, .54, -.2, 1, -.14], [BP, 0, 0, .28, -.62, .42, -.72, .5, .42, 1, .22], [G0, 0, 1, .12, 1.8, .42, 3.6, .6, 3, 1, 1.5], [G5, 0, .6, .4, .5, .46, 3.2, 1, 1.4], [G2, 0, 0, .12, .5, .42, 1.6, .7, 1.4, 1, 0], [X0, 0, 0, .28, -.5, .42, -.6, .5, 1, 1, .6]],
  retreat: [[BP, 0, -.35, 1, -.1], [G5, 0, 1.3], [G2, 0, .5, .5, 0]], stagger: [[BP, 0, 0, .25, -.7, 1, -.1], [BR, 0, 0, .25, .8, 1, 0], [BY, 0, 0, .3, -.12, 1, 0], [G0, 0, 2.4, 1, .6]],
};
// drone bones: 0 body, 1 2 duct pairs / sides, 3-6 blades, 7 gun, 8 tail
function droneGeo(v) {
  const g = new Build(), duct = (x, y, z, r) => g.ring(r, .026, x, y + .03, z, v ? RU : GM, { r: [PI / 2, 0, 0], seg: 12 }).ring(r, .02, x, y - .045, z, FR, { r: [PI / 2, 0, 0], seg: 12 }).tube([x, y - .06, z], [x, y - .03, z], r * .8, r * .95, DK, { seg: 10 }).cy('y', .03, .1, x, y, z, ST, { seg: 6 });
  const blades = (b, r) => { g.on(b); for (let i = 0; i < 3; i++) g.bx(r * 1.9, .01, .035, 0, 0, 0, i ? FR : LT, { r: [.25, i * PI / 3, 0], b: .003 }); };
  if (v === 0) { // hornet: a slim arrow between two side ducts, long stinger gun, V tail
    g.ext('y', [[0, .33], [.09, .2], [.125, -.02], [.07, -.24], [-.07, -.24], [-.125, -.02], [-.09, .2]], .13, 0, 0, 0, GM, { in: .7 }).bx(.12, .07, .3, 0, .075, -.05, OL, { tx: .5, tz: .7, b: .02 }).bx(.05, .02, .16, 0, .115, -.05, RD, { b: .005 });
    g.tube([0, .01, .22], [0, -.005, .335], .075, .062, FR, { gc: SENS, seg: 10 }).bx(.17, .03, .12, 0, .075, .235, LT, { tx: .8, r: [.25, 0, 0], b: .01 }).bx(.07, .06, .14, 0, -.08, -.08, FR).bx(.03, .03, .05, .07, .055, .24, DK, { g: SENS });
    g.on(8).tube([0, 0, 0], [0, .045, -.26], .05, .024, FR).tube([0, .02, -.02], [0, .02, -.1], .05, .045, DK, { gc: FIRE, ch: 5 }); for (const s of [1, -1]) g.bx(.02, .2, .13, s * .075, .12, -.22, RU, { r: [-.35, 0, -s * .6], tz: .6, b: .006 }).bx(.022, .03, .1, s * .125, .2, -.25, LT, { r: [-.35, 0, -s * .6], g: HOT, ch: 2, b: .004 });
    for (const s of [1, -1]) { g.on(s > 0 ? 1 : 2); duct(s * .1, 0, 0, .115); g.bx(.12, .04, .07, -s * .06, 0, 0, FR).bx(.05, .06, .16, s * .225, .005, 0, OL, { b: .012 }).bx(.02, .02, .04, s * .245, .03, .07, DK, { g: SENS }); blades(s > 0 ? 3 : 4, .1); }
    g.on(7).bx(.06, .07, .16, 0, 0, 0, FR).cy('z', .022, .3, 0, 0, .2, ST).tube([0, 0, .3], [0, 0, .38], .036, .036, FR, { gc: MUZ, ch: 1 });
  } else { // quad: boxy rust-coloured body slung under four small ducts, twin guns, wide visor
    g.bx(.24, .15, .32, 0, 0, 0, OL, { tx: .75, tz: .7, b: .03 }).bx(.18, .06, .2, 0, .09, -.03, RU, { tx: .7, tz: .7, b: .02 }).bx(.2, .1, .1, 0, -.02, .18, FR, { tx: .85, tz: .6 }).tube([0, -.01, .19], [0, -.02, .265], .066, .058, FR, { gc: SENS, seg: 10 }).bx(.24, .025, .1, 0, .055, .19, LT, { r: [.3, 0, 0], b: .008 }).bx(.14, .05, .05, 0, 0, -.18, DK, { g: FIRE, ch: 5 }).tube([.07, .1, -.1], [.09, .3, -.16], .01, .006, FR).bx(.18, .03, .06, 0, -.09, .02, LT, { g: HOT, ch: 2 });
    for (const [b, z] of [[1, .16], [2, -.17]]) { g.on(b).cy('x', .025, .42, 0, 0, 0, FR); for (const s of [1, -1]) duct(s * .23, .02, 0, .088); } blades(3, .076); blades(4, .076); blades(5, .076); blades(6, .076);
    g.on(7); for (const s of [1, -1]) g.bx(.045, .06, .14, s * .09, 0, 0, FR).cy('z', .018, .2, s * .09, 0, .15, ST).tube([s * .09, 0, .22], [s * .09, 0, .28], .03, .03, FR, { gc: MUZ, ch: 1 }); g.on(8).bx(.03, .1, .1, 0, .06, -.02, RD, { tz: .5, b: .006 });
  }
  return g.build();
}
class Drone extends Model {
  constructor(v, geo) { super('drone' + v, geo, 9, .75, .8, null); this.v = v; }
  update(dt, t, e) {
    this.begin(e, dt, t); const { T, P, M, v } = this, st = e.state, ek = e.t || 0, s0 = this.s0; T.fill(0); T[G0] = 1; T[G5] = .8; tracks(T, this.p, LIGHT_ANIM[st]); this.blend(st === 'dart' || st === 'shoot' ? .05 : .16, dt);
    const dis = st === 'recoil', a = this.alt.value; a.w = damp(a.w, dis ? 1 : 0, 14, dt); P[BP] += clamp(this.lvz * .075 + this.az * .05, -.6, .6) + this.knz * .08; P[BR] -= clamp(this.lvx * .11 + this.ax * .06, -.75, .75) + this.knx * .08; P[BW] += this.turn * -.02;
    P[BY] += (sin(t * 3.1 + s0) * .035 + sin(t * 7.3 + s0) * .012) - (1 - this.wake) * .16; P[BX] += sin(t * 2.3 + s0) * .02; if (st === 'shoot') { const k = kick(ek, 2, .16); P[BZ] -= k * .13; P[BP] -= k * .25; P[G1] = .2 + k * 2; } if (st === 'dart' && this.p < .42) { const k = this.p * .05; P[BX] += sin(t * 71) * k; P[BY] += sin(t * 63) * k; }
    if (dis) { const k = smooth(0, .12, this.p) * (1 - smooth(.8, 1, this.p)); P[BP] += k * (sin(t * 9 + s0) * .8 + .3); P[BR] += k * (sin(t * 7.1 + s0) * 1.1 + .4); P[BY] -= k * (.26 + .14 * abs(sin(t * 5.3 + s0))); P[BX] += k * sin(t * 11) * .08; P[G0] = sin(t * 47 + s0) + sin(t * 31) > .1 ? 2 : .1; P[G5] = sin(t * 38) > 0 ? 1.5 : .1; } P[G0] *= .3 + .7 * this.wake;
    fk(M, 0, -1, P[BX], .82 + P[BY], P[BZ], P[BP], P[BW], P[BR]); const tilt = P[X0] * .6 + this.lvz * .03, spin = this.spin += dt * (dis ? 9 : 41 + this.spd * 2);
    if (v === 0) { fk(M, 1, 0, .15, .015, -.03, tilt, 0, .22 + P[X0] * .25); fk(M, 2, 0, -.15, .015, -.03, tilt, 0, -.22 - P[X0] * .25); fk(M, 3, 1, .1, .01, 0, 0, spin, 0); fk(M, 4, 2, -.1, .01, 0, 0, -spin, 0); fk(M, 5, 0, 0, 0, 0, 0, 0, 0, 0); fk(M, 6, 0, 0, 0, 0, 0, 0, 0, 0); fk(M, 7, 0, 0, -.11, .08, -P[BP] * .4); fk(M, 8, 0, 0, .01, -.2, -P[BP] * .3 + sin(t * 5 + s0) * .06, sin(t * 3 + s0) * .1); }
    else { fk(M, 1, 0, 0, .06, .16, tilt); fk(M, 2, 0, 0, .06, -.17, tilt); for (let i = 0; i < 4; i++) fk(M, 3 + i, i < 2 ? 1 : 2, i & 1 ? .23 : -.23, .03, 0, 0, i & 1 ? spin : -spin, 0); fk(M, 7, 0, 0, -.075, .06, -P[BP] * .4); fk(M, 8, 0, 0, .06, -.14); }
    this.end(e, P); this.shR = .34;
  }
}
// bit bones: 0 body, 1-8 legs (thigh, shin), 9 eye turret
const BIT_H = [[.25, .2, 0, 0], [-.25, .2, .5, 1], [.25, -.2, .5, 1], [-.25, -.2, 0, 0]];
const bitBody = (g, x, y, z, ry = 0) => { const r = [0, ry, 0]; return g.ext('y', [[.07, .16], [.15, .07], [.15, -.07], [.07, -.16], [-.07, -.16], [-.15, -.07], [-.15, .07], [-.07, .16]], .12, x, y, z, GM, { in: .72, r }).bx(.16, .07, .17, x, y + .07, z, OL, { tx: .65, tz: .65, b: .02, r }); };
function bitGeo() {
  const g = new Build(); bitBody(g, 0, 0, 0).bx(.08, .05, .1, 0, -.07, 0, FR).bx(.05, .02, .12, 0, .108, -.02, RD, { b: .005 }).bx(.1, .035, .02, 0, 0, -.165, DK, { g: FIRE, ch: 5 });
  for (let i = 0; i < 4; i++) { g.on(1 + i * 2).ball(.035, 0, 0, 0, ST, { ws: 6, hs: 4 }).bx(.05, .17, .055, 0, -.09, .01, RU, { b: .012 }); g.on(2 + i * 2).ball(.03, 0, 0, 0, ST, { ws: 6, hs: 4 }).tube([0, 0, 0], [0, -.26, 0], .028, .009, FR, { seg: 6 }).bx(.045, .12, .025, 0, -.08, .022, LT, { tx: .8, b: .006 }); }
  g.on(9).tube([0, 0, .06], [0, 0, .17], .075, .06, FR, { gc: SENS, seg: 10 }).bx(.16, .03, .1, 0, .065, .1, LT, { b: .008, r: [.15, 0, 0] }).cy('z', .016, .2, .085, -.045, .15, ST).tube([.085, -.045, .2], [.085, -.045, .27], .026, .026, FR, { gc: MUZ, ch: 1 }).bx(.05, .02, .05, 0, -.075, .1, LT, { g: HOT, ch: 2 }); return g.build();
}
class Bit extends Model {
  constructor(geo) { super('bit0', geo, 10, .55, .3, new Feet(BIT_H, .62, .55, .1, .07, .14)); }
  update(dt, t, e) {
    this.begin(e, dt, t); const { T, P, M } = this, F = this.feet, st = e.state, ek = e.t || 0, s0 = this.s0; T.fill(0); T[G0] = 1; T[G5] = .5; tracks(T, this.p, LIGHT_ANIM[st]); this.blend(st === 'dart' || st === 'shoot' ? .05 : .14, dt); this.spread = 1 + (st === 'dart' && this.p < .42 ? .18 : 0);
    F.update(this, dt, this.dg); const dis = st === 'recoil', a = this.alt.value, leap = st === 'dart' ? smooth(.4, .5, this.p) * (1 - smooth(.9, 1, this.p)) : 0; a.w = damp(a.w, dis ? 1 : 0, 14, dt); P[BY] = P[BY] * .45 + sin(this.gait * 20) * .018 * this.w - (1 - this.wake) * .1 + leap * .22; P[BZ] *= .5; P[BP] = P[BP] * .6 + this.az * .04 + this.knz * .1; P[BR] -= this.lvx * .05 + this.knx * .1; if (st === 'shoot') { const k = kick(ek, 1, 1); P[BZ] -= k * .1; P[BP] -= k * .2; P[G1] = k * 2; }
    let flip = 0; if (dis) { flip = smooth(0, .15, this.p) * (1 - smooth(.72, .9, this.p)); P[BR] += flip * (PI + sin(t * 13) * .25); P[BY] += -flip * .06 + sin(clamp(this.p / .15, 0, 1) * PI) * .3 + sin(clamp((this.p - .72) / .18, 0, 1) * PI) * .3; P[G0] = sin(t * 47 + s0) + sin(t * 31) > .1 ? 2 : .1; } P[G0] *= .3 + .7 * this.wake;
    fk(M, 0, -1, P[BX], .3 + P[BY], P[BZ], P[BP], P[BW], P[BR]); fk(M, 9, 0, 0, .02, .02, clamp(-P[BP] * .5, -.4, .4), sin(t * 1.9 + s0) * .15);
    const tuck = max(leap, flip); for (let i = 0; i < 4; i++) { const h = BIT_H[i], sx = sign(h[0]), sz = sign(h[1]); if (tuck > .01) { const w = sin(t * 27 + i * 2) * .06 * flip; v1.set(sx * (.24 + w), flip > .1 ? .06 + w : -.1, sz * .2 - leap * .16).applyMatrix4(M[0]); F.mx[i] = lerp(F.mx[i], v1.x, tuck); F.my[i] = lerp(F.my[i], v1.y, tuck); F.mz[i] = lerp(F.mz[i], v1.z, tuck); v1.set(sx, flip > .5 ? -1.6 : 1.6, sz * .6).transformDirection(M[0]); } else v1.set(sx, 1.6, sz * .6); leg(M, F, i, 0, sx * .11, -.02, sz * .09, 1 + i * 2, 2 + i * 2, -1, .18, .27, 0, 0, v1.x, v1.y, v1.z, 1); }
    this.end(e, P); this.shR = .32;
  }
}

// ============================================================ SUPPORT: tracked mortar carrier with a crane and two docked bits
// bones: 0 hull, 1 mortar turret, 2 tube, 3 barrel, 4 crane mast, 5 boom, 6 jib, 7 hook, 8-13 wheels, 14.. track pads (left, right)
const PADS = 15, TRK = [[.66, .4], [-.62, .42], [-.7, .3], [-.44, .045], [.44, .045], [.72, .28]], TRK_L = TRK.map((p, i) => { const q = TRK[(i + 1) % TRK.length]; return hypot(q[0] - p[0], q[1] - p[1]); }), TRK_S = TRK_L.reduce((a, b) => a + b, 0), WHEELS = [[.52, .29, .13], [0, .17, .12], [-.52, .3, .13]];
/** point of the track loop at distance d, into v1 */
const trk = d => { d = fract(d / TRK_S) * TRK_S; let i = 0; while (d > TRK_L[i] && i < TRK.length - 1) d -= TRK_L[i++]; const p = TRK[i], q = TRK[(i + 1) % TRK.length], u = d / TRK_L[i]; v1.set(0, lerp(p[1], q[1], u), lerp(p[0], q[0], u)); };
function supportGeo() {
  const g = new Build();
  for (const s of [1, -1]) { // running gear frame, fenders with rust-red corners
    g.on(0).ext('x', TRK.map(p => [p[0] * .86, (p[1] - .23) * .8 + .23 - .5]), .1, s * .43, 0, 0, DK).bx(.34, .05, 1.24, s * .46, .01, -.02, OL, { tx: .94, tz: .96, b: .02 }).bx(.34, .05, .2, s * .46, -.03, .68, RU, { r: [.5, 0, 0], b: .015 }).bx(.03, .15, .8, s * .63, -.06, -.06, GM, { b: .01 }).bx(.034, .1, .2, s * .632, -.07, .1, RD, { b: .008 });
    bitBody(g, s * .6, .26, .02, s * PI / 2).tube([s * .7, .27, .02], [s * .8, .26, .02], .062, .05, FR, { gc: SENS, ch: 3 }); for (const z of [.2, -.16]) g.bx(.2, .06, .05, s * .52, .15, z + .0, YL, { b: .01 }).bx(.045, .22, .05, s * .62, .2, z * 1.12, RU, { r: [z > 0 ? -.3 : .3, 0, 0], b: .01 }).bx(.05, .05, .16, s * .7, .1, z * .9, FR);
    for (let w = 0; w < 3; w++) { const r = WHEELS[w][2]; g.on((s > 0 ? 8 : 11) + w).cy('x', r, .16, 0, 0, 0, FR, { seg: 10 }).cy('x', r * .62, .2, 0, 0, 0, GM, { seg: 6 }).cy('x', r * .25, .24, 0, 0, 0, ST, { seg: 6 }); for (let i = 0; i < 5; i++) g.bx(.21, .03, .03, 0, sin(i / 5 * TAU) * r * .78, cos(i / 5 * TAU) * r * .78, DK, { b: .004 }); }
    for (let i = 0; i < PADS; i++) g.on(14 + i + (s > 0 ? 0 : PADS)).bx(.3, .035, .125, 0, 0, 0, i % 5 ? FR : 0x4a4034, { b: .01, e: 1.7 }).bx(.26, .03, .03, 0, .025, 0, ST, { b: .005 });
  }
  // hull, authored around y = .5
  g.on(0).bx(.62, .3, 1.16, 0, .02, 0, FR).bx(.66, .24, 1.0, 0, .2, -.02, OL, { tx: .84, tz: .84, sz: -.04, b: .04 }).bx(.6, .22, .22, 0, .06, .6, GM, { tx: .9, tz: .4, sz: -.06, b: .03 }).bx(.5, .035, .05, 0, .13, .665, DK, { g: SENS, b: .008 }).bx(.64, .05, .1, 0, -.03, .7, RU).bx(.12, .1, .06, .2, .0, .7, FR).bx(.12, .1, .06, -.2, .0, .7, FR);
  g.bx(.54, .22, .3, 0, .2, -.56, FR, { b: .03 }).bx(.4, .04, .03, 0, .23, -.72, DK, { g: FIRE, ch: 5 }).bx(.4, .04, .03, 0, .15, -.72, DK).tube([-.24, .28, -.6], [-.26, .58, -.66], .045, .035, RU, { cap: DK }).bx(.16, .1, .3, -.2, .36, -.28, GM).hose([[.2, .3, -.5], [.3, .36, -.35], [.22, .32, -.2]], .025, DK);
  g.on(1).cy('y', .29, .09, 0, 0, 0, FR, { seg: 12 }).cy('y', .24, .06, 0, .06, 0, ST, { seg: 12 }); for (const s of [1, -1]) g.bx(.09, .28, .34, s * .19, .18, -.02, GM, { tz: .55, b: .025 }).bx(.05, .1, .12, s * .25, .22, -.02, RD, { b: .01 }); g.bx(.13, .13, .1, .3, .16, .14, FR).tube([.3, .16, .18], [.3, .16, .24], .05, .045, FR, { gc: SENS });
  g.on(2).cy('x', .1, .34, 0, 0, 0, ST).cy('z', .165, .34, 0, 0, .02, GM, { seg: 10 }).cy('z', .19, .07, 0, 0, .16, OL, { seg: 10 }).cy('z', .185, .08, 0, 0, -.16, FR, { seg: 10 }).bx(.06, .06, .34, 0, .19, .02, FR);
  g.on(3).cy('z', .125, .5, 0, 0, .36, FR, { seg: 10 }).cy('z', .145, .06, 0, 0, .3, LT, { seg: 10 }).tube([0, 0, .5], [0, 0, .66], .15, .165, GM, { gc: MUZ, ch: 1, seg: 10 });
  g.on(4).cy('y', .1, .1, 0, .02, 0, FR).bx(.13, .4, .14, 0, .22, 0, YL, { tx: .8, tz: .8, b: .02 }).bx(.14, .06, .15, 0, .16, 0, DK, { b: .01 }); g.on(5).cy('x', .06, .18, 0, 0, 0, ST).bx(.1, .56, .1, 0, .28, 0, YL, { tx: .75, tz: .75, b: .018 }).bx(.105, .07, .105, 0, .22, 0, DK, { b: .008 }).bx(.105, .07, .105, 0, .4, 0, DK, { b: .008 }).tube([0, .04, -.09], [0, .42, -.07], .025, .018, ST);
  g.on(6).cy('x', .05, .14, 0, 0, 0, ST).bx(.07, .07, .42, 0, 0, .2, YL, { tz: 1, b: .015 }).bx(.1, .1, .08, 0, 0, .4, FR); g.on(7).tube([0, 0, 0], [0, -.2, 0], .012, .012, ST, { seg: 5 }).bx(.1, .09, .1, 0, -.23, 0, RU).bx(.03, .13, .04, .05, -.32, 0, FR, { r: [0, 0, .3] }).bx(.03, .13, .04, -.05, -.32, 0, FR, { r: [0, 0, -.3] });
  return g.build();
}
const SUP_ANIM = {
  idle: [[X0, 0, -.12], [X1, 0, 1], [G0, 0, 1]], chase: [[X0, 0, -.42], [X1, 0, .3]], mortarWind: [[X0, 0, -.42, .5, -1.2, 1, -1.16], [X1, 0, .3, .5, 1], [BY, 0, 0, .55, -.07], [BP, 0, 0, .55, -.05], [G0, 0, 1, 1, 2.2], [G1, 0, 0, .3, .4, 1, 1.9]],
  shoot: [[X0, 0, -1.16, .5, -1.1, 1, -.7], [X1, 0, 1, 1, .5], [BY, 0, -.07, 1, 0], [G0, 0, 1.8, 1, 1], [G1, 0, 1.7, .6, 0]], stagger: [[X0, 0, -.42, .3, -.1, 1, -.42], [BP, 0, 0, .2, -.14, .6, .04, 1, 0], [BR, 0, 0, .25, .1, 1, 0], [G0, 0, .3]],
};
class Support extends Model {
  constructor(geo) { super('support0', geo, 14 + PADS * 2, 1.35, .7, null); }
  init() { this.dl = this.dr = 0; this.rc = this.hk = this.hv = this.hr = this.hw = 0; }
  update(dt, t, e) {
    this.begin(e, dt, t); const { T, P, M } = this, st = e.state, s0 = this.s0; T.fill(0); T[G0] = 1; T[G3] = .8; T[G5] = .7; tracks(T, this.p, SUP_ANIM[st] || SUP_ANIM.chase); this.blend(.2, dt); const rc = this.rc = max(damp(this.rc, 0, 6, dt), e.recoil || 0), g = this.gait, w = this.w;
    P[BY] += sin(g * 9 + s0) * .014 * w - rc * .1; P[BP] += sin(g * 5.1 + s0) * .035 * w - this.az * .09 + this.knz * .03 - rc * .06; P[BR] += sin(g * 3.7 + s0) * .05 * w + this.turn * .03 - this.knx * .04; P[BX] += sin(t * 43) * .003; P[G0] *= .3 + .7 * this.wake; P[G3] *= .5 + .5 * (sin(t * 2.4 + s0) > -.2 ? 1 : 0);
    fk(M, 0, -1, P[BX], .5 + P[BY], P[BZ], P[BP], P[BW], P[BR]); fk(M, 1, 0, 0, .36, .1, 0, this.aimL * this.wake, 0); fk(M, 2, 1, 0, .24, -.02, P[X0]); fk(M, 3, 2, 0, 0, -rc * .24);
    // crane: swings with the hull, hook is a damped pendulum
    const dd = min(dt, .05); this.hv += (-this.hk * 26 - this.hv * 2.2 - this.az * 5 - this.lvz * sin(g * 5) * 1.5) * dd; this.hk = clamp(this.hk + this.hv * dd, -.7, .7); this.hw += (-this.hr * 26 - this.hw * 2.2 + (this.turn * 3 + P[BR] * 14)) * dd; this.hr = clamp(this.hr + this.hw * dd, -.7, .7);
    const k = P[X1]; fk(M, 4, 0, .3, .28, -.42, 0, .5 + sin(t * .5 + s0) * .15 * (1 - k)); fk(M, 5, 4, 0, .42, 0, lerp(.15, -.75, k) + rc * .1); fk(M, 6, 5, 0, .56, 0, lerp(.3, .9, k)); v1.set(0, 0, .4).applyMatrix4(M[6]); fk(M, 7, -1, v1.x, v1.y - .02, v1.z, this.hk, .5, this.hr);
    this.dl += this.dg * this.fwd - this.turn * dt * .45; this.dr += this.dg * this.fwd + this.turn * dt * .45; for (let s = 0; s < 2; s++) { const d = s ? this.dr : this.dl, x = s ? -.46 : .46; for (let i = 0; i < 3; i++) { const W = WHEELS[i]; fk(M, 8 + s * 3 + i, -1, x, W[1], W[0], d / W[2]); } for (let i = 0; i < PADS; i++) { const a = -d + i / PADS * TRK_S; trk(a + .035); const y1 = v1.y, z1 = v1.z; trk(a - .035); const dy = y1 - v1.y, dz = z1 - v1.z; fk(M, 14 + s * PADS + i, -1, x, (y1 + v1.y) / 2, (z1 + v1.z) / 2, Math.atan2(dy, -dz)); } }
    this.end(e, P); this.shR = .95;
  }
}
// ============================================================ BOSS 0: heavy assault mech
// bones: 0 pelvis, 1 torso, 2 head, 3-5 hammer arm (right), 6-8 chaingun arm (left), 9-11 left leg, 12-14 right leg, 15 16 leg pistons, 17 18 missile pods, 19 20 pod lids, 21 spinning barrels, 22 chest plate, 23 ram pauldron, 24 shin plate, 25 26 arm pistons
const B0 = { hy: 1.24, ty: .2 }, B0_TY = 1.44;
const hR = {
  rest: [-1.22, 1.2, .3, -1, .1, -.8, .1, -1, .32, 0, .3, 1, 0], wind: [-.78, 2.86, -.36, -1, .3, -.2, .12, .62, -.76, 0, -.76, -.62, 0], wind2: [-.74, 2.94, -.5, -1, .3, -.2, .1, .5, -.86, 0, -.86, -.5, 0], mid: [-.7, 2.3, .85, -1, .3, 0, .06, -.1, 1, 0, 1, .1, .5], hit: [-.5, .98, 1.12, -1, .3, 0, .12, -.94, .32, 0, .32, .94, 1],
  tuck: [-.86, 1.5, .5, -1, -.1, -.6, .5, -.2, .85, 0, 1, .2, 0], aim: [-.8, 1.1, .56, -1, -.2, -.6, 0, 0, 1, 0, 1, 0, 1], brace: [-1.3, 1.02, .5, -1, .2, -.4, -.1, -.95, .4, 0, .4, .95, 0], hang: [-1.06, 1.02, .42, -1, 0, -.6, 0, -1, .1, 0, .1, 1, 0], fling: [-1.7, 2.2, -.1, -.3, -1, -.6, -.7, .5, .3, 0, .4, -.5, 0],
};
const cL = {
  rest: [1.16, 1.32, .42, 1, .1, -1, -.06, -.3, 1, 0, 1, .3, 0], aim: [.8, 1.07, .58, 1, -.2, -.7, 0, 0, 1, 0, 1, 0, 1], back: [1.3, 1.5, -.1, 1, 0, -1, .4, -.2, 1, 0, 1, .2, 0], brace: [1.22, 1.1, .4, 1, .2, -.6, .1, -.7, .7, 0, .7, .7, 0], hang: [1.02, 1.04, .3, 1, 0, -.7, 0, -1, .3, 0, .3, 1, 0], fling: [1.7, 2.1, .1, .4, -1, -.6, .9, .4, .4, 0, 1, -.4, 0],
};
const BOSS0_ANIM = {
  idle: [[BY, 0, -.24], [TP, 0, .42], [HP, 0, .4], [AR, 0, hR.hang], [AL, 0, cL.hang], [G0, 0, .25], [G5, 0, .15]], chase: [[AR, 0, hR.rest], [AL, 0, cL.rest]],
  slamWind: [[BY, 0, 0, .3, -.2, .55, .04, .82, .05, .97, -.34], [BZ, 0, 0, .5, -.3, .82, -.34, .97, .36], [BP, 0, 0, .5, -.12, .84, -.14, .97, .24], [TP, 0, .06, .5, -.24, .84, -.3, .97, .52], [TW, 0, 0, .5, -.42, .84, -.5, .97, .36], [TR, 0, 0, .5, -.12, .97, .06], [HP, 0, 0, .5, .16, .97, -.4], [HW, 0, 0, .5, .4, .97, -.2], [AR, 0, hR.rest, .5, hR.wind, .84, hR.wind2, .91, hR.mid, .98, hR.hit], [AL, 0, cL.rest, .5, cL.brace], [G0, 0, 1, .2, 2.4], [G2, 0, 0, .15, .5, .7, 1.7, .98, 2], [G5, 0, .6, .8, 1.8]],
  slam: [[BY, 0, -.36, .3, -.4, 1, -.36], [BZ, 0, .36], [BP, 0, .24], [TP, 0, .52, .2, .6, 1, .54], [TW, 0, .36], [HP, 0, -.4], [AR, 0, hR.hit], [AL, 0, cL.brace], [G0, 0, 1.6], [G2, 0, 1.8, 1, .7]],
  stuck: [[BY, 0, -.36, .45, -.3, .6, -.36, 1, 0], [BZ, 0, .36, .5, .28, 1, 0], [BP, 0, .24, .5, .2, 1, 0], [TP, 0, .54, .3, .5, .42, .36, .5, .5, 1, .06], [TW, 0, .36, .35, .3, .45, .12, .52, .3, 1, 0], [HP, 0, -.35, 1, 0], [AR, 0, hR.hit, .55, hR.hit, 1, hR.rest], [AL, 0, cL.brace, .5, cL.brace, 1, cL.rest], [G0, 0, 1], [G2, 0, .7, .6, .1], [G5, 0, 1.6]],
  chargeWind: [[BY, 0, 0, .35, -.3, 1, -.36], [BZ, 0, 0, .4, -.24, .75, -.38, 1, -.3], [BP, 0, 0, .5, .16], [TP, 0, .06, .5, .42], [TW, 0, 0, .4, .7], [TR, 0, 0, .5, -.1], [HW, 0, 0, .4, -.6], [HP, 0, 0, .5, -.4], [AR, 0, hR.rest, .4, hR.tuck], [AL, 0, cL.rest, .5, cL.back], [X2, 0, 0, .45, 1], [G0, 0, 1, .3, 2.6], [G3, 0, 0, .4, .5, 1, 1.7], [G5, 0, .6, .5, 2, 1, 3.4]],
  charge: [[BY, 0, -.3], [BZ, 0, .3], [BP, 0, .22], [TP, 0, .48], [TW, 0, .72], [TR, 0, -.1], [HW, 0, -.62], [HP, 0, -.5], [AR, 0, hR.tuck], [AL, 0, cL.back], [X2, 0, 1], [G0, 0, 2.4], [G3, 0, 1.6], [G5, 0, 3.4]],
  stunned: [[BY, 0, -.1, .12, -.46, .75, -.42, 1, -.04], [BZ, 0, .3, .1, -.3, .8, -.12, 1, 0], [BP, 0, -.2, .15, .12, .8, .1, 1, 0], [TP, 0, .2, .08, -.3, .22, .72, .78, .64, 1, .08], [TW, 0, .5, .2, .16, 1, 0], [TR, 0, 0, .2, .16, .8, .12, 1, 0], [HP, 0, 0, .22, .5, .75, .45, 1, 0], [AR, 0, hR.tuck, .1, hR.fling, .24, hR.hang, .75, hR.hang, 1, hR.rest], [AL, 0, cL.back, .1, cL.fling, .24, cL.hang, .75, cL.hang, 1, cL.rest], [X2, 0, .8, .3, 0], [G0, 0, .5, .75, .5, 1, 1], [G5, 0, 2, .4, .4], [G6, 0, 1.6, .7, 1.2, 1, 0]],
  rocketWind: [[BY, 0, 0, .6, -.16], [BZ, 0, 0, .6, .05], [TP, 0, .06, .6, .02], [HP, 0, 0, .5, -.2], [AR, 0, hR.rest, .5, hR.brace], [AL, 0, cL.rest, .5, cL.brace], [X0, 0, 0, .6, 1], [X1, 0, 0, .4, 1], [G0, 0, 1, .5, 2], [G4, 0, 0, .3, .3, 1, 2.2]],
  rocket: [[BY, 0, -.2, .3, -.26, 1, -.1], [TP, 0, -.1, .3, -.12, 1, .04], [HP, 0, -.2], [AR, 0, hR.brace], [AL, 0, cL.brace], [X0, 0, 1], [X1, 0, 1], [G0, 0, 2], [G4, 0, 2.6, .5, 1, 1, .2]],
  burstWind: [[BY, 0, 0, .4, -.2], [BZ, 0, 0, .4, -.1], [TP, 0, .06, .4, .04], [HP, 0, 0, .4, -.1], [AR, 0, hR.rest, .4, hR.aim], [AL, 0, cL.rest, .4, cL.aim], [G0, 0, 1, .4, 2.2], [G1, 0, 0, .3, .2, 1, 1.9]],
  burstshoot: [[BY, 0, -.2, 1, -.14], [BZ, 0, -.12], [TP, 0, .04], [AR, 0, hR.aim, .9, hR.aim, 1, hR.rest], [AL, 0, cL.aim, .9, cL.aim, 1, cL.rest], [G0, 0, 2], [G1, 0, .5, 1, .1]],
  stagger: [[BZ, 0, 0, .2, -.2, 1, 0], [TP, 0, .06, .2, -.3, .6, .2, 1, .06], [AR, 0, hR.rest, .25, hR.fling, 1, hR.rest], [AL, 0, cL.rest, .25, cL.fling, 1, cL.rest], [G0, 0, .5]],
  dying: [[BY, 0, -.1, .15, -.2, .5, -.3, .8, -.56, 1, -.64], [BZ, 0, 0, .1, -.25, .5, -.05, 1, .16], [BP, 0, 0, .1, -.16, .6, .04, 1, .2], [TP, 0, .1, .1, -.42, .3, .2, .45, -.24, .7, .35, 1, .66], [TW, 0, 0, .12, .5, .35, -.45, .6, .25, 1, .16], [TR, 0, 0, .3, .2, .6, -.12, 1, .3], [HP, 0, 0, .1, -.5, .5, .2, 1, .7], [HW, 0, 0, .25, .6, .45, -.5, 1, .3], [AR, 0, hR.fling, .3, hR.wind, .5, hR.fling, .8, hR.hang], [AL, 0, cL.fling, .4, cL.back, .6, cL.fling, .85, cL.hang], [X0, 0, 0, .3, .7, 1, .5], [X1, 0, 0, .3, 1], [G0, 0, 2, .8, .6, 1, 0], [G4, 0, .2, 1, 1.5], [G5, 0, 3, 1, 1], [G6, 0, 1.5, 1, 3], [G7, 0, .4, .5, 1.2, 1, 3]],
};
const ARC = [1.2, 1.8, 2.8];
function boss0Geo() {
  const g = new Build();
  // pelvis: turntable, skirt plates, crotch block
  g.on(0).bx(.62, .3, .46, 0, 0, 0, FR, { b: .04 }).cy('y', .36, .12, 0, .17, 0, ST, { seg: 12 }).bx(.34, .34, .16, 0, -.1, .25, GM, { tx: 1.25, b: .04 }).bx(.16, .08, .05, 0, -.02, .345, RD, { b: .01 }).cy('x', .17, 1.02, 0, -.02, 0, FR, { seg: 10 }).bx(.4, .3, .14, 0, -.06, -.27, OL, { b: .03 });
  for (const s of [1, -1]) {
    const T = s > 0 ? 9 : 12; // legs: forward knees, very heavy greaves
    g.on(T).bx(.32, .66, .38, 0, -.3, 0, FR, { b: .04 }).bx(.42, .54, .42, s * .05, -.24, .06, s > 0 ? OL : GM, { tx: 1.1, tz: 1.12, b: .06 }).bx(.08, .36, .3, s * .27, -.24, .04, GM, { r: [0, 0, s * .05], b: .025 }).bx(.085, .1, .12, s * .275, -.16, .04, s > 0 ? YL : RD, { b: .01 }).cy('x', .17, .42, 0, -.68, 0, ST, { seg: 10 }).cy('x', .1, .5, 0, -.68, 0, FR);
    g.on(T + 1).bx(.26, .64, .3, 0, -.34, 0, FR, { b: .04 }).bx(.46, .5, .2, 0, -.36, .17, OL, { tx: .84, sz: .04, b: .06 }).bx(.4, .26, .2, 0, .02, .2, s > 0 ? GM : RU, { tx: .7, tz: .6, b: .05 }).bx(.1, .5, .3, s * .23, -.4, .0, GM, { b: .03 }); for (const q of [1, -1]) g.tube([q * .09, -.06, -.17], [q * .1, -.58, -.15], .045, .045, ST).tube([q * .09, -.3, -.165], [q * .1, -.6, -.15], .062, .062, FR);
    if (s > 0) g.on(24).bx(.32, .3, .07, 0, -.36, .3, LT, { tx: .85, sz: .03, b: .02 }).bx(.33, .06, .075, 0, -.3, .305, RD, { b: .008 });
    g.on(T + 2).cy('x', .13, .4, 0, 0, 0, ST, { seg: 10 }).bx(.52, .16, .58, 0, -.15, .06, GM, { tx: .8, tz: .75, sz: -.03, b: .04 }); for (const q of [1, 0, -1]) g.bx(.14, .12, .26, q * .175, -.17, .42, FR, { tz: .6, sz: -.05, b: .02 }); g.bx(.3, .12, .16, 0, -.17, -.3, FR, { b: .02 });
    g.on(s > 0 ? 15 : 16).tube([0, 0, 0], [0, -.6, 0], .06, .06, FR).tube([0, -.5, 0], [0, -1, 0], .034, .034, ST);
    // shoulders, pods
    g.on(1).cy('x', .24, .3, s * .78, .7, 0, FR, { seg: 10 }).cy('y', .13, .3, s * .56, 1.02, -.12, ST);
    const pod = s > 0 ? 17 : 18; g.on(pod).bx(.5, .42, .62, 0, .14, 0, s > 0 ? OL : GM, { b: .04 }).bx(.52, .07, .3, 0, .14, -.1, s > 0 ? YL : RD, { b: .012 }).bx(.42, .34, .04, 0, .14, .3, DK, { b: .01 }).bx(.3, .2, .1, 0, .14, -.34, FR); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .135, y = .14 + (i < 3 ? .08 : -.08); g.tube([x, y, .28], [x, y, .345], .058, .058, FR, { gc: MUZ, ch: 4 }); }
    g.on(s > 0 ? 19 : 20).bx(.5, .42, .05, 0, -.2, .03, s > 0 ? OL : GM, { b: .015 }).bx(.4, .05, .06, 0, -.12, .035, LT, { b: .01 }).bx(.4, .05, .06, 0, -.3, .035, LT, { b: .01 });
  }
  // torso: a wide armoured wedge, low head, engine deck with four stacks
  g.on(1).bx(.86, .24, .66, 0, .04, 0, FR, { b: .04 }).bx(1.3, .62, .82, 0, .46, .02, GM, { tx: 1.08, tz: .86, b: .07 }).bx(1.16, .3, .8, 0, .9, -.05, OL, { tx: .7, tz: .72, sz: -.05, b: .06 }).bx(.24, .34, .1, .46, .42, .43, OL, { r: [.1, .12, 0], b: .03 }).bx(.24, .34, .1, -.46, .42, .43, OL, { r: [.1, -.12, 0], b: .03 });
  g.bx(.56, .34, .06, 0, .4, .4, DK).bx(.4, .05, .05, 0, .5, .42, DK, { g: FIRE, ch: 7 }).bx(.4, .05, .05, 0, .36, .42, DK, { g: FIRE, ch: 7 }).hose([[-.2, .28, .42], [0, .22, .5], [.22, .3, .42]], .035, RU).bx(.05, .05, .05, .2, .44, .45, DK, { g: ARC, ch: 6 }).bx(.05, .05, .05, -.22, .3, .45, DK, { g: ARC, ch: 6 });
  g.bx(.9, .56, .3, 0, .52, -.52, FR, { b: .05 }).bx(.74, .07, .04, 0, .66, -.68, DK, { g: FIRE, ch: 5 }).bx(.74, .07, .04, 0, .5, -.68, DK, { g: FIRE, ch: 5 }).bx(.74, .07, .04, 0, .34, -.68, DK).bx(.8, .05, .36, 0, .82, -.5, RU); for (const x of [-.34, -.17, .17, .34]) g.tube([x, .76, -.6], [x * 1.1, 1.16, -.74], .075, .062, RU, { cap: DK });
  g.bx(.12, .03, .5, .3, 1.055, -.08, YL, { b: .006 }).bx(.12, .03, .5, .1, 1.055, -.08, DK, { b: .006 }).hose([[.5, .7, -.4], [.72, .5, -.3], [.8, .62, -.1]], .05, DK).hose([[-.5, .7, -.4], [-.74, .5, -.3], [-.82, .62, -.1]], .05, DK).bx(.05, .05, .05, .62, .86, .1, DK, { g: ARC, ch: 6 });
  g.on(22).bx(.7, .44, .12, 0, .4, .47, LT, { tx: 1.1, tz: .7, sz: -.03, b: .045 }).bx(.18, .24, .03, .2, .4, .535, RD, { b: .008, r: [-.06, 0, 0] }).bx(.5, .06, .14, 0, .2, .47, RU, { b: .015 });
  g.on(2).bx(.44, .28, .36, 0, 0, .04, OL, { tx: .72, tz: .66, sz: -.07, b: .045 }).bx(.36, .12, .2, 0, -.13, .12, FR, { b: .03 }).bx(.36, .05, .1, 0, .02, .2, DK).tube([.09, .01, .16], [.09, .01, .262], .062, .056, FR, { gc: SENS }).tube([-.03, .01, .16], [-.03, .01, .256], .042, .038, FR, { gc: SENS }).tube([-.12, .01, .16], [-.12, .01, .256], .042, .038, FR, { gc: SENS }).bx(.46, .05, .16, 0, .085, .16, GM, { r: [.2, 0, 0], b: .012 }).tube([.2, .08, -.08], [.24, .5, -.16], .014, .008, ST);
  // hammer arm
  g.on(3).cy('x', .2, .34, 0, 0, 0, ST, { seg: 10 }).bx(.26, .56, .3, 0, -.3, 0, FR, { b: .04 }).bx(.34, .3, .36, -.04, -.34, 0, GM, { b: .05 }); g.on(4).cy('x', .16, .36, 0, 0, 0, ST, { seg: 10 }).bx(.32, .54, .36, 0, -.3, 0, OL, { tx: .85, tz: .85, b: .05 }).bx(.07, .34, .26, -.18, -.28, 0, RD, { b: .015 }).tube([.1, -.05, .19], [.1, -.5, .2], .05, .05, ST).tube([-.08, -.05, .19], [-.08, -.5, .2], .05, .05, ST);
  g.on(5).cy('z', .2, .2, 0, 0, .02, FR, { seg: 10 }).bx(.62, .6, .5, 0, 0, .34, GM, { b: .08 }).bx(.68, .66, .14, 0, 0, .64, LT, { b: .05 }).bx(.66, .12, .3, 0, 0, .3, RU, { b: .02 }).bx(.12, .64, .3, 0, 0, .3, RU, { b: .02 }).tube([0, 0, .68], [0, 0, .76], .15, .14, FR, { gc: MUZ, ch: 1, seg: 10 }); for (const x of [-1, 1]) for (const y of [-1, 1]) g.bx(.16, .16, .1, x * .22, y * .22, .73, FR, { b: .03 }).bx(.05, .05, .24, x * .32, y * .31, .42, DK, { g: HOT, ch: 2, b: .008 }); g.bx(.5, .035, .06, 0, .345, .5, DK, { g: HOT, ch: 2 }).bx(.5, .035, .06, 0, -.345, .5, DK, { g: HOT, ch: 2 });
  g.on(25).tube([0, 0, 0], [0, -.55, 0], .055, .055, FR).tube([0, -.45, 0], [0, -1, 0], .03, .03, ST); g.on(26).tube([0, 0, 0], [0, -.55, 0], .05, .05, FR).tube([0, -.45, 0], [0, -1, 0], .028, .028, ST);
  g.on(23).bx(.32, .74, .8, -.12, -.03, .0, RU, { tx: .72, tz: .66, sx: .06, b: .07 }).bx(.1, .17, .82, -.27, .08, 0, GM, { b: .03, r: [0, 0, -.12] }).bx(.1, .17, .82, -.29, -.2, 0, GM, { b: .03, r: [0, 0, -.06] }); for (const z of [-.26, 0, .26]) g.tube([-.28, -.08, z], [-.5, -.1, z], .085, .02, ST, { seg: 6 }).bx(.04, .1, .14, -.3, .24, z, DK, { g: HOT, ch: 3, b: .01 });
  // chaingun arm
  g.on(6).cy('x', .2, .34, 0, 0, 0, ST, { seg: 10 }).bx(.24, .54, .28, 0, -.29, 0, FR, { b: .04 }).bx(.42, .46, .62, .1, 0, 0, GM, { tx: .7, tz: .74, sx: -.05, b: .06, r: [0, 0, .12] }).bx(.05, .16, .3, .3, 0, 0, YL, { r: [0, 0, .16], b: .012 }); g.on(7).cy('x', .15, .34, 0, 0, 0, ST, { seg: 10 }).bx(.3, .5, .32, 0, -.28, 0, GM, { tx: .85, tz: .9, b: .05 }).bx(.32, .1, .34, 0, -.34, 0, OL, { b: .02 });
  g.on(8).bx(.36, .4, .44, 0, .02, .02, OL, { b: .05 }).cy('x', .2, .2, .24, -.04, -.04, FR, { seg: 12 }).cy('x', .13, .23, .24, -.04, -.04, RU, { seg: 12 }).hose([[.24, .16, -.04], [.2, .34, -.1], [.05, .3, -.2]], .05, YL).cy('z', .2, .14, 0, 0, .3, FR, { seg: 12 }).bx(.1, .06, .5, 0, .24, .1, FR);
  g.on(21).cy('z', .06, .6, 0, 0, .3, ST).cy('z', .175, .05, 0, 0, .3, GM, { seg: 12 }).cy('z', .175, .06, 0, 0, .58, GM, { seg: 12 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, x = cos(a) * .115, y = sin(a) * .115; g.tube([x, y, 0], [x, y, .7], .046, .042, FR, { gc: MUZ, ch: 1, seg: 6 }); }
  return g.build();
}
class Boss0 extends Model {
  constructor(geo) { super('boss0', geo, 27, 3.1, 1.6, new Feet([[.44, 0, 0, 0], [-.44, 0, .5, 1]], 3.4, .56, .32, .26, .38)); this.rc = 0; }
  init() { this.sp = 0; this.rc = 0; this.kn = 0; this.broke = 0; }
  update(dt, t, e, sim) {
    this.begin(e, dt, t); const { T, P, M, w } = this, st = e.state, p = this.p, F = this.feet, s0 = this.s0; T.fill(0); T[TP] = .06; T[G0] = 1; T[G5] = .7; arm(T, AR, hR.rest); arm(T, AL, cL.rest);
    if (st === 'idle') { const k = 1 - this.wake; tracks(T, 0, BOSS0_ANIM.idle); for (let i = 0; i < G0; i++) if (i < AL) T[i] = lerp(i === TP ? .06 : 0, T[i], k); armMix(T, AR, hR.rest, 1 - k); armMix(T, AL, cL.rest, 1 - k); T[G0] = lerp(.25 + .1 * sin(t * 1.5), 1.6, this.wake); T[G5] = .15 + this.wake; } else tracks(T, p, BOSS0_ANIM[st === 'stunned' && this.prev === 'slam' ? 'stuck' : st] || BOSS0_ANIM.chase);
    const run = st === 'charge'; this.blend(run || st === 'slam' || st === 'burstshoot' || st === 'rocket' ? .08 : st === 'stunned' ? .06 : .24, dt); this.long = damp(this.long, run ? 1.5 : 1, 10, dt); this.spread = damp(this.spread, st === 'chase' || run ? 1 : 1.14, 5, dt);
    const ph = this.gait / 1.7, s = fract(ph), sd = floor(ph) & 1 ? -1 : 1, still = 1 - w, rc = this.rc = max(damp(this.rc, 0, 12, dt), e.recoil || 0), low = this.hp < .5 && st !== 'idle';
    // heavy walk: weight over the planted leg, a drop on every footfall, counter-swinging shoulders
    P[BY] += w * (-.05 - .09 * exp(-s * 6) + .05 * sin(s * PI)) - F.land * .03 * still; P[BX] += w * .09 * sd * sin(s * PI) + this.knx * .012; P[BR] += -w * .06 * sd * sin(s * PI) - this.lvx * .02 - this.knx * .02; P[BP] += this.lvz * .025 * (run ? 0 : 1) + this.az * .03 + w * .05 * exp(-s * 5) + this.knz * .02; P[BW] += w * .1 * sd * cos(s * PI);
    P[TW] -= w * .15 * sd * cos(s * PI) * (run ? .3 : 1); P[TP] += w * .05 * exp(-max(0, s - .05) * 5) + sin(t * 1.3) * .012 - this.hurt * .03; P[TR] += w * .035 * sd * sin(s * PI); P[HW] += still * noise(t * .6, s0) * .22 * this.wake; P[HP] -= P[TP] * .4; if (P[AR + 12] < .5 && !run) { P[AR + 2] += w * .14 * sd * cos(s * PI); P[AL + 2] -= w * .1 * sd * cos(s * PI); }
    if (/Wind$/.test(st)) { const k = p * p * .014; P[BX] += sin(t * 57) * k; P[BY] += sin(t * 49) * k * .6; P[AR + 1] += sin(t * 61) * k; }
    const side = (e.left | 0) % 2 ? 1 : -1; if (st === 'burstshoot') { P[TW] += side * -rc * .06; P[AL + 2] -= side > 0 ? rc * .16 : 0; P[AR + 2] -= side < 0 ? rc * .18 : 0; P[G1] += rc * 1.6; P[BZ] -= rc * .03; }
    if (st === 'dying') { const k = (1 - p) * .9 + .1, j = sin(t * 23) * sin(t * 7.7); P[TW] += j * .14 * k; P[TR] += sin(t * 31) * .06 * k; P[AR + 1] += j * .2 * k; P[AL] += j * .15 * k; P[G0] *= sin(t * 43) > 0 ? 1 : .2; }
    const fl = sin(t * 51) + sin(t * 33.7) > .7 ? 1 : .06; if (low) { P[G6] = max(P[G6], 1.4); P[G7] = max(P[G7], .8 + .4 * sin(t * 6)); } P[G6] *= fl; if (st === 'stunned') P[G0] *= sin(t * 39) > .2 ? 1.5 : .2;
    F.update(this, dt, this.dg); this.trunk(P, B0.hy, B0.ty, 0, 0, .74, .46); this.armIK(P, AR, 1, B0_TY, -.96, .68, 0, 3, 4, 5, .62, .62, this.aimL); this.armIK(P, AL, 1, B0_TY, .96, .68, 0, 6, 7, 8, .58, .56, this.aimL);
    leg(M, F, 0, 0, .4, -.02, 0, 9, 10, 11, .68, .7, .24, .22, .22, 0, 1, 1); leg(M, F, 1, 0, -.4, -.02, 0, 12, 13, 14, .68, .7, .24, .22, -.22, 0, 1, 1); link(M, 15, 9, 0, -.12, -.24, 10, 0, -.26, -.2); link(M, 16, 12, 0, -.12, -.24, 13, 0, -.26, -.2);
    const X = P[X0], O = P[X1]; fk(M, 17, 1, .6, 1.2, -.12, -.62 * X, .06); fk(M, 18, 1, -.6, 1.2, -.12, -.62 * X, -.06); fk(M, 19, 17, 0, .35, .32, -2.05 * O); fk(M, 20, 18, 0, .35, .32, -2.05 * O);
    this.sp = damp(this.sp, st === 'burstWind' ? 26 * p + 6 : st === 'burstshoot' ? 34 : 0, 5, dt); this.spin += this.sp * dt; fk(M, 21, 8, 0, 0, .34 - (side > 0 ? rc * .05 : 0), 0, 0, this.spin);
    // broken plates fall away below half strength
    this.broke = this.fresh2 !== e.id ? (low ? 1 : 0) : min(1, this.broke + (low || st === 'dying' ? dt * 1.6 : 0)); this.fresh2 = e.id; const b = this.broke, sc = b >= 1 ? 0 : 1; fk(M, 22, 1, 0, -b * b * 1.6, b * .5, b * 1.4, 0, b * .5, sc); fk(M, 24, 10, b * .4, -b * b * .5, b * .3, b, 0, b, sc);
    const q = P[X2]; fk(M, 23, 1, -.98 - q * .1, .86, 0, 0, q * .12, -.1 - q * .06 + (P[AR + 1] > 2.2 ? -.5 * smooth(2.2, 2.8, P[AR + 1]) : 0)); link(M, 25, 3, .1, -.2, .17, 4, .1, -.22, .16); link(M, 26, 6, -.06, -.2, .16, 7, -.06, -.22, .15); this.end(e, P, .34); this.shR = 1.35;
  }
}

// ============================================================ BOSS 1: autonomous war machine (crab)
// bones: 0 core, 1 turret, 2 emitter head, 3-14 legs (thigh, shin, foot x4), 15-17 right hammer limb, 18-20 left, 21 22 cheek guns, 23 24 bay doors, 25 rocket cells, 26-29 petals, 30 sensor ring, 31 orb, 32 shards, 33 shed plate, 34 cell lid, 35 36 bay drones
const B1_FEET = [[1.22, .86, 0, 0], [-1.22, .86, .5, 1], [1.2, -1.0, .5, 1], [-1.2, -1.0, 0, 0]], B1_HIP = [[.56, 0, .42], [-.56, 0, .42], [.56, 0, -.5], [-.56, 0, -.5]];
const kL = {
  rest: [.66, .92, 1.0, 1, .9, -.2, -.2, -.75, .62, 0, .62, .75, 0], wind: [.92, 2.5, .72, 1, -.1, -.6, -.25, .6, .55, 0, .5, -.6, 0], wind2: [.96, 2.62, .56, 1, -.1, -.6, -.25, .75, .3, 0, .3, -.75, 0], mid: [.6, 1.9, 1.5, 1, .8, -.2, -.1, -.3, 1, 0, 1, .3, 0], hit: [.42, .62, 1.52, 1, .9, 0, -.05, -.92, .4, 0, .4, .92, 0],
  plant: [1.0, .52, 1.14, 1, .9, -.2, .1, -.95, .3, 0, .3, .95, 0], open: [1.12, 1.3, .9, 1, .9, -.4, .5, .2, .8, 0, 1, -.2, 0], hang: [.6, .56, .96, 1, .8, 0, -.1, -.9, .4, 0, .4, .9, 0], fling: [1.4, 1.9, .5, .4, .5, -1, .8, .6, .2, 0, .4, -.6, 0],
}, kR = Object.fromEntries(Object.entries(kL).map(([k, v]) => [k, mir(v)]));
const both = (...a) => [[AL, ...a.map(x => typeof x === 'string' ? kL[x] : x)], [AR, ...a.map(x => typeof x === 'string' ? kR[x] : x)]];
const BOSS1_ANIM = {
  idle: [[BY, 0, -.3], [TP, 0, .16], ...both(0, 'hang'), [G0, 0, .25], [G5, 0, .15]], chase: both(0, 'rest'),
  slamWind: [[BY, 0, 0, .4, .16, .84, .22, .97, -.24], [BZ, 0, 0, .5, -.34, .84, -.4, .97, .3], [BP, 0, 0, .5, -.24, .84, -.3, .97, .2], [TP, 0, 0, .5, -.06, .97, .12], ...both(0, 'rest', .5, 'wind', .84, 'wind2', .91, 'mid', .98, 'hit'), [G0, 0, 1, .2, 2.4], [G2, 0, 0, .15, .5, .7, 1.7, .98, 2], [G5, 0, .6, .8, 1.6]],
  slam: [[BY, 0, -.24, .3, -.3, 1, -.24], [BZ, 0, .3], [BP, 0, .2], [TP, 0, .12], ...both(0, 'hit'), [G0, 0, 1.6], [G2, 0, 1.8, 1, .7]],
  stuck: [[BY, 0, -.24, .4, -.12, .55, -.24, 1, 0], [BZ, 0, .3, .5, .22, 1, 0], [BP, 0, .2, .42, .06, .55, .18, 1, 0], [TP, 0, .12, 1, 0], ...both(0, 'hit', .55, 'hit', 1, 'rest'), [G0, 0, 1], [G2, 0, .7, .6, 0], [G5, 0, 1.4]],
  stunned: [[BY, 0, -.1, .2, -.42, .78, -.4, 1, 0], [BP, 0, 0, .2, .14, .8, .12, 1, 0], [BR, 0, 0, .2, .07, .8, .07, 1, 0], [TP, 0, 0, .2, .2, .8, .18, 1, 0], ...both(0, 'plant', .25, 'hang', .75, 'hang', 1, 'rest'), [X0, 0, 1, .4, .5, 1, .55], [G0, 0, .4, .7, .4, 1, 1], [G8, 0, .5, .4, 0], [G3, 0, .9, .6, .2, 1, 0], [G4, 0, .5, .4, 0], [G5, 0, 2, .7, .6], [G6, 0, 1.5, .7, 1, 1, 0]],
  rocketWind: [[BY, 0, 0, .6, -.2], [BP, 0, 0, .6, .06], ...both(0, 'rest', .5, 'plant'), [X1, 0, 0, .55, 1], [G0, 0, 1, .5, 2], [G7, 0, 0, .3, .4, 1, 2.2]], rocket: [[BY, 0, -.22, .25, -.32, 1, -.12], [BP, 0, .1, .25, .16, 1, .05], ...both(0, 'plant'), [X1, 0, 1], [G0, 0, 2], [G7, 0, 2.6, .5, 1, 1, .2]],
  burstWind: [[BY, 0, 0, .4, -.16], [BZ, 0, 0, .4, -.1], ...both(0, 'rest', .4, 'open'), [X3, 0, 0, .4, 1], [G0, 0, 1, .4, 2.2], [G1, 0, 0, .3, .2, 1, 1.9]], burstshoot: [[BY, 0, -.16], [BZ, 0, -.1], ...both(0, 'open', .9, 'open', 1, 'rest'), [X3, 0, 1], [G0, 0, 2], [G1, 0, .5, 1, .1]],
  beamWind: [[BY, 0, 0, .4, -.24, 1, -.3], [BZ, 0, 0, .4, -.14, 1, -.2], ...both(0, 'rest', .4, 'plant'), [X0, 0, .55, .35, 1], [X2, 0, 0, .3, .25, .92, 1, 1, 1.25], [G0, 0, 1, .4, 2], [G8, 0, 0, .12, 1.3, .5, 1, 1, 1.5], [G3, 0, .4, .3, .5, .6, 1.4, 1, 1.8], [G4, 0, 0, .3, .5, .8, 2, 1, 3], [G5, 0, .7, 1, 2.4]],
  beam: [[BY, 0, -.28], [BZ, 0, -.34, .1, -.26], [BP, 0, -.03], ...both(0, 'plant'), [X0, 0, 1], [X2, 0, 1.3], [G0, 0, 2], [G8, 0, 1.5], [G3, 0, 1.8], [G4, 0, 3], [G5, 0, 3]],
  deployWind: [[BY, 0, 0, .5, .14], ...both(0, 'rest', .5, 'open'), [X4, 0, 0, .15, .1, .75, 1], [G0, 0, 1, .5, 2], [G7, 0, 0, .3, .3, 1, .6], [G5, 0, .7, 1, 1.6]], deploy: [[BY, 0, .14, .2, .2, 1, 0], ...both(0, 'open'), [X4, 0, 1, .6, 1, 1, .3], [X5, 0, 0, .25, 1], [G0, 0, 2], [G7, 0, .6]],
  stagger: [[BZ, 0, 0, .2, -.24, 1, 0], [BP, 0, 0, .2, -.16, 1, 0], ...both(0, 'rest', .25, 'fling', 1, 'rest'), [G0, 0, .4]],
  dying: [[BY, 0, 0, .12, .16, .3, -.1, .45, .08, .75, -.5, 1, -.66], [BP, 0, 0, .12, -.2, .35, .12, .5, -.14, 1, .2], [BR, 0, 0, .2, .14, .4, -.16, .7, .1, 1, .2], [TP, 0, 0, .5, -.12, 1, .24], [TR, 0, 0, .5, .1, 1, -.14], ...both(0, 'fling', .35, 'wind', .5, 'fling', .85, 'hang'), [X0, 0, 0, .3, 1, 1, .6], [X1, 0, 0, .4, .8], [X4, 0, 0, .35, .9, 1, .6], [G0, 0, 2, .8, .5, 1, 0], [G3, 0, .5, 1, 2], [G4, 0, .2, .7, 1, 1, 2.4], [G5, 0, 3, 1, 1], [G6, 0, 1.5, 1, 3], [G7, 0, .3, 1, 2]],
};
function boss1Geo() {
  const g = new Build(), oct = (a, b, c, d) => [[a, d], [b, c], [b, -c], [a, -d], [-a, -d], [-b, -c], [-b, c], [-a, d]];
  // core: flat octagonal hull carrying hips and hammer limbs
  g.on(0).ext('y', oct(.44, .72, .42, .82), .36, 0, 0, 0, GM, { in: .84 }).ext('y', oct(.36, .56, .34, .66), .16, 0, -.22, 0, FR, { in: .8 }).cy('y', .56, .12, 0, .22, 0, FR, { seg: 16 }).cy('y', .5, .1, 0, .3, 0, ST, { seg: 16 }).bx(.5, .14, .1, 0, .02, .8, OL, { b: .03 }).bx(.4, .05, .05, 0, .0, .86, DK, { g: SENS }).bx(.5, .2, .14, 0, 0, -.8, FR).bx(.38, .05, .04, 0, .04, -.88, DK, { g: FIRE, ch: 5 }).bx(.38, .05, .04, 0, -.05, -.88, DK, { g: FIRE, ch: 5 }).bx(.05, .05, .05, .6, .16, .2, DK, { g: ARC, ch: 6 }).bx(.05, .05, .05, -.5, .16, -.5, DK, { g: ARC, ch: 6 });
  for (let i = 0; i < 4; i++) {
    const s = sign(B1_HIP[i][0]), z = B1_HIP[i][2], T = 3 + i * 3, A = i === 1 ? RU : i === 2 ? OL : GM; g.on(0).cy('y', .2, .3, s * .56, 0, z, FR, { seg: 10 }).cy('y', .13, .36, s * .56, 0, z, ST);
    g.on(T).cy('x', .15, .3, 0, 0, 0, ST, { seg: 10 }).bx(.2, .84, .22, 0, -.42, 0, FR, { b: .035 }).bx(.34, .66, .2, 0, -.42, .11, A, { tx: .8, tz: .8, b: .055 }).bx(.2, .2, .04, 0, -.34, .22, i === 0 ? YL : i === 3 ? RD : LT, { b: .012 }).tube([.0, -.14, -.14], [.0, -.7, -.12], .05, .05, ST).cy('x', .155, .34, 0, -.85, 0, ST, { seg: 10 }).cy('x', .09, .4, 0, -.85, 0, FR);
    g.on(T + 1).bx(.19, 1.36, .2, 0, -.72, 0, FR, { tx: 1.1, tz: 1.1, b: .035 }).bx(.3, .74, .16, 0, -.5, .12, A, { tx: .92, b: .05 }).bx(.24, .4, .12, 0, -1.1, .1, OL, { tx: 1.1, b: .035 }).bx(.3, .22, .2, 0, .02, .12, LT, { tx: .6, tz: .6, b: .04 }).bx(.31, .06, .17, 0, -.7, .125, RD, { b: .01 }).tube([.06, -.12, -.13], [.05, -.9, -.12], .035, .035, ST).tube([-.06, -.12, -.13], [-.05, -.9, -.12], .035, .035, ST);
    g.on(T + 2).ball(.13, 0, 0, 0, ST).tube([0, -.14, 0], [0, .02, 0], .24, .12, GM, { seg: 8 }); for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; g.bx(.13, .1, .26, sin(a) * .22, -.11, cos(a) * .22, FR, { r: [0, a, 0], tz: .6, b: .02 }); }
  }
  // turret: wedge body, open emitter throat in front, bays on the flanks
  g.on(1).ext('y', [[.42, .62], [.68, .3], [.68, -.42], [.44, -.74], [-.44, -.74], [-.68, -.42], [-.68, .3], [-.42, .62]], .5, 0, .28, 0, GM, { in: .86 }).ext('y', [[.3, .5], [.52, .2], [.52, -.4], [.34, -.62], [-.34, -.62], [-.52, -.4], [-.52, .2], [-.3, .5]], .34, 0, .62, -.02, OL, { in: .74 }).bx(.5, .1, .5, 0, .8, -.2, FR).bx(.3, .04, .2, .1, .8, .18, RD, { b: .008 });
  g.bx(.62, .5, .3, 0, .4, -.78, FR, { b: .05 }).bx(.5, .06, .04, 0, .52, -.94, DK, { g: FIRE, ch: 5 }).bx(.5, .06, .04, 0, .4, -.94, DK, { g: FIRE, ch: 5 }).tube([-.42, .5, -.7], [-.5, 1.2, -.86], .07, .055, RU, { cap: DK }).tube([-.24, .5, -.8], [-.29, 1.08, -.96], .07, .055, RU, { cap: DK }).hose([[.36, .62, .46], [.5, .5, .68], [.26, .34, .72]], .045, DK).hose([[-.36, .62, .46], [-.5, .5, .68], [-.26, .34, .72]], .045, DK).bx(.06, .06, .06, .4, .8, .1, DK, { g: ARC, ch: 6 }).bx(.06, .06, .06, .3, .56, .56, DK, { g: ARC, ch: 6 });
  for (const s of [1, -1]) { // drone bays: lit recess in the flank
    g.on(1).bx(.1, .36, .56, s * .665, .34, -.08, DK).bx(.03, .04, .5, s * .715, .19, -.08, DK, { g: FIRE, ch: 7 }).bx(.03, .04, .5, s * .715, .49, -.08, DK, { g: FIRE, ch: 7 }).bx(.16, .5, .08, s * .68, .32, .26, FR).bx(.16, .5, .08, s * .68, .32, -.42, FR);
    g.on(s > 0 ? 35 : 36).ball(.13, 0, 0, 0, RU, { s: [.7, .8, 1.4] }).cy('x', .1, .05, s * .06, 0, .14, GM, { seg: 10 }).cy('x', .1, .05, s * .06, 0, -.14, GM, { seg: 10 }).bx(.04, .05, .05, s * .12, 0, 0, DK, { g: SENS }); g.on(s > 0 ? 23 : 24).bx(.09, .5, .64, s * .03, -.24, 0, s > 0 ? OL : RU, { tx: .8, b: .03 }).bx(.05, .1, .5, s * .08, -.2, 0, s > 0 ? YL : LT, { b: .012 }).bx(.05, .06, .3, s * .08, -.4, 0, FR);
    g.on(s > 0 ? 21 : 22).bx(.2, .24, .5, 0, 0, 0, GM, { b: .04 }).bx(.21, .07, .2, 0, .06, 0, RD, { b: .01 }).cy('z', .06, .44, .0, .05, .42, FR).tube([0, .05, .56], [0, .05, .7], .075, .075, ST, { gc: MUZ, ch: 1 }).cy('z', .06, .44, .0, -.07, .4, FR).tube([0, -.07, .54], [0, -.07, .68], .075, .075, ST, { gc: MUZ, ch: 1 });
    // hammer limbs
    const L = s > 0 ? 18 : 15; g.on(0).cy('x', .17, .2, s * .44, .1, .72, ST, { seg: 10 }); g.on(L).cy('x', .13, .28, 0, 0, 0, ST, { seg: 10 }).bx(.18, .74, .2, 0, -.37, 0, FR, { b: .03 }).bx(.26, .5, .16, 0, -.38, -.1, s > 0 ? GM : OL, { b: .04 }).cy('x', .12, .28, 0, -.75, 0, ST); g.on(L + 1).bx(.18, .8, .2, 0, -.42, 0, FR, { b: .03 }).bx(.27, .56, .16, 0, -.4, -.1, s > 0 ? OL : RU, { b: .04 }).tube([0, -.1, .13], [0, -.7, .13], .045, .045, ST);
    g.on(L + 2).cy('x', .13, .3, 0, 0, 0, ST).ext('x', [[-.12, .2], [.3, .24], [.66, .06], [.7, -.06], [.3, -.24], [-.12, -.18]], .34, 0, 0, 0, GM, { in: .8 }).bx(.4, .16, .3, 0, 0, .22, LT, { b: .03 }).bx(.36, .1, .3, 0, .19, .42, LT, { r: [.42, 0, 0], b: .02 }).bx(.37, .03, .05, 0, .235, .38, DK, { r: [.42, 0, 0], g: HOT, ch: 2, b: .005 }).bx(.37, .03, .05, 0, .175, .52, DK, { r: [.42, 0, 0], g: HOT, ch: 2, b: .005 }).bx(.36, .06, .06, 0, .06, .7, DK, { g: HOT, ch: 2, b: .01 }).bx(.36, .035, .28, 0, -.2, .42, DK, { r: [-.42, 0, 0], g: HOT, ch: 2 }).bx(.24, .1, .1, 0, 0, .7, ST, { b: .03 });
  }
  // emitter: heavy collar, lens rings lighting from outside in, four petals
  const E = (r0, r1, z, ch, G) => { for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, b = (i + 1) / 16 * TAU, q = (r, t) => new V3(cos(t) * r, sin(t) * r, z); g.col(DK, { g: G, ch }); g.poly([q(r0, a), q(r1, a), q(r1, b), q(r0, b)].slice(r0 ? 0 : 1), new V3(0, 0, z - 1)); } };
  g.on(2).cy('z', .4, .34, 0, 0, .0, FR, { seg: 14 }).cy('z', .34, .5, 0, 0, .3, GM, { seg: 14 }).cy('z', .4, .1, 0, 0, .34, OL, { seg: 14 }).cy('z', .385, .08, 0, 0, .54, ST, { seg: 14 }).bx(.16, .12, .6, 0, .38, .2, RU, { b: .02 }).tube([.3, -.2, -.1], [.3, -.2, .5], .055, .055, ST).tube([-.3, -.2, -.1], [-.3, -.2, .5], .055, .055, ST); E(.24, .35, .586, 8, HOT); E(.13, .22, .588, 3, HOT); E(0, .12, .59, 4, [2.6, 1.1, .5]); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.bx(.03, .03, .2, cos(a) * .4, sin(a) * .4, .44, DK, { g: HOT, ch: 8, b: .005 }); }
  for (let i = 0; i < 4; i++) g.on(26 + i).bx(.42, .34, .07, 0, .15, 0, i & 1 ? GM : LT, { tx: .45, b: .025 }).bx(.1, .3, .09, 0, .15, .01, FR, { tx: .5, b: .015 });
  g.on(31).ball(.2, 0, 0, 0, DK, { g: [2.6, 1.0, .4], ch: 4, ws: 10, hs: 8 }); g.on(32); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = i & 1 ? .8 : .58; g.bx(.03, .16, .03, cos(a) * r, sin(a) * r, .1 + (i % 3) * .12, DK, { g: HOT, ch: 3, r: [0, 0, a - PI / 2], b: .006 }); }
  // rocket cells, sensor ring, shed plate
  g.on(25).bx(.62, .36, .5, 0, .14, 0, OL, { b: .04 }).bx(.64, .08, .2, 0, .14, -.05, YL, { b: .012 }); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .18, z = i < 3 ? .11 : -.11; g.tube([x, .3, z], [x, .35, z], .075, .075, FR, { gc: MUZ, ch: 7 }); } g.on(34).bx(.62, .05, .5, 0, 0, .25, GM, { b: .015 }).bx(.5, .06, .06, 0, .01, .12, LT, { b: .01 }).bx(.5, .06, .06, 0, .01, .36, LT, { b: .01 });
  g.on(30).ring(.56, .05, 0, 0, 0, FR, { r: [PI / 2, 0, 0], seg: 20 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.bx(.16, .13, .1, sin(a) * .57, 0, cos(a) * .57, i % 3 ? GM : RU, { r: [0, a, 0], b: .02 }).bx(.06, .04, .03, sin(a) * .625, 0, cos(a) * .625, DK, { g: SENS, r: [0, a, 0] }); }
  g.on(33).bx(.44, .1, .5, 0, 0, 0, LT, { b: .03, tx: .9 }).bx(.12, .11, .5, .1, .005, 0, RD, { b: .01 }); return g.build();
}
class Boss1 extends Model {
  constructor(geo) { super('boss1', geo, 37, 3.3, 1.5, new Feet(B1_FEET, 2.1, .62, .34, .3, .3)); this.rc = 0; }
  init() { this.rc = 0; this.broke = 0; this.nb = true; this.ring = 0; }
  update(dt, t, e) {
    this.begin(e, dt, t); const { T, P, M, w } = this, st = e.state, p = this.p, F = this.feet, s0 = this.s0; T.fill(0); T[G0] = 1; T[G5] = .7; arm(T, AR, kR.rest); arm(T, AL, kL.rest); T[X0] = .55; T[G3] = .55 * this.wake; T[G4] = .25;
    if (st === 'idle') { const k = 1 - this.wake; tracks(T, 0, BOSS1_ANIM.idle); T[BY] *= k; T[TP] *= k; armMix(T, AR, kR.rest, 1 - k); armMix(T, AL, kL.rest, 1 - k); T[G0] = lerp(.25 + .1 * sin(t * 1.5), 1.6, this.wake); T[G5] = .15 + this.wake; } else tracks(T, p, BOSS1_ANIM[st === 'stunned' && this.prev === 'slam' ? 'stuck' : st] || BOSS1_ANIM.chase);
    this.blend(st === 'slam' || st === 'burstshoot' || st === 'rocket' || st === 'beam' ? .07 : .24, dt); this.spread = damp(this.spread, /^(beam|slam|rocket|burst|dying|stun)/.test(st) ? 1.08 : 1, 5, dt);
    const g = this.gait / 1.05, still = 1 - w, rc = this.rc = max(damp(this.rc, 0, 12, dt), e.recoil || 0), low = this.hp < .5 && st !== 'idle', side = (e.left | 0) % 2 ? 1 : -1, wind = /Wind$/.test(st);
    P[BY] += w * (.03 * cos(g * TAU) - .03) - F.land * .035 + sin(t * 1.4 + s0) * .015 * still * this.wake; P[BR] += w * .035 * sin(g * PI) - this.lvx * .02 - this.knx * .015; P[BP] += w * .02 * sin(g * TAU + 1) + this.az * .02 + this.knz * .015; P[BX] += w * .05 * sin(g * PI); P[TP] += this.hurt * -.03; P[AL + 1] += w * .05 * sin(g * TAU) + sin(t * 1.7 + s0) * .02 * still; P[AR + 1] += w * .05 * sin(g * TAU + 2) + sin(t * 1.9 + s0) * .02 * still;
    if (wind) { const k = p * p * .014; P[BX] += sin(t * 57) * k; P[BY] += sin(t * 49) * k; } if (st === 'beam') { P[BZ] += sin(t * 70) * .012; P[BY] += sin(t * 61) * .01; const f = .85 + .15 * sin(t * 47); P[G4] *= f; P[G3] *= f; P[X2] *= .9 + .12 * sin(t * 39); } if (st === 'burstshoot') { P[TW] -= side * rc * .05; P[G1] += rc * 1.6; P[BZ] -= rc * .04; }
    if (st === 'dying') { const k = 1 - p * .85, j = sin(t * 23) * sin(t * 7.7); P[BR] += j * .07 * k; P[BP] += sin(t * 29) * .04 * k; P[TW] += j * .4 * k; P[AL + 1] += j * .3 * k; P[AR + 1] -= j * .3 * k; P[G0] *= sin(t * 43) > 0 ? 1 : .2; }
    if (low) P[G6] = max(P[G6], 1.4); P[G6] *= sin(t * 51) + sin(t * 33.7) > .7 ? 1 : .06; if (st === 'stunned') P[G0] *= sin(t * 39) > .2 ? 1.5 : .2;
    F.update(this, dt, this.dg); fk(M, 0, -1, P[BX], .98 + P[BY], P[BZ], P[BP], P[BW], P[BR]); const aw = st === 'beam' || st === 'beamWind' ? angDiff(this.face, e.beamA ?? this.face) : this.aimL; fk(M, 1, 0, 0, .34, 0, P[TP], P[TW] + clamp(aw, -2.6, 2.6), P[TR]);
    fk(M, 2, 1, 0, .16 - P[BY] * .55, .74 - (st === 'beam' ? .05 : 0), -P[BP] * .8 - P[TP] * .6, sin(t * .8 + s0) * .12 * still * (st === 'chase' ? 1 : 0));
    for (let i = 0; i < 4; i++) { const h = B1_HIP[i], H = B1_FEET[i], s = sign(h[0]), q = sign(h[2]); if (st === 'dying') { const k = smooth(.55, 1, p) * .42; F.mx[i] += s * k; F.mz[i] += q * k * .6; } leg(M, F, i, 0, h[0], h[1], h[2], 3 + i * 3, 4 + i * 3, 5 + i * 3, .85, 1.42, .16, .05, s * .8, 1.1, q * .5, 1); }
    this.armIK(P, AR, 0, .98, -.44, .1, .72, 15, 16, 17, .75, .82, 0); this.armIK(P, AL, 0, .98, .44, .1, .72, 18, 19, 20, .75, .82, 0);
    const G = P[X3]; for (const s of [1, -1]) { fk(M, s > 0 ? 21 : 22, 1, s * lerp(.6, .8, G), lerp(-.02, -.08 - P[BY] * .6, G), lerp(.5, .66, G) - (side === s ? rc * .16 : 0), -P[BP] - P[TP], 0); const o = P[X4]; fk(M, s > 0 ? 23 : 24, 1, s * .73, .58, -.08, 0, 0, s * o * 1.95); fk(M, s > 0 ? 35 : 36, 1, s * (.7 + P[X5] * .3), .33, -.08, 0, 0, 0, P[X5] > .8 ? 0 : 1); }
    fk(M, 25, 1, 0, .84 + P[X1] * .16, -.42, P[X1] * .12); fk(M, 34, 25, 0, .355, -.25, -1.9 * P[X1]); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4, o = P[X0]; v1.set(-sin(a) * .36, cos(a) * .36, .56).applyMatrix4(M[2]); qb.setFromEuler(eu.set(0, 0, a, 'YXZ')); mA.makeRotationFromQuaternion(qb); mA.setPosition(-sin(a) * lerp(.37, .4, o), cos(a) * lerp(.37, .4, o), .6); M[26 + i].multiplyMatrices(M[2], mA); qb.setFromEuler(eu.set(lerp(2.95, .75, o), 0, 0, 'YXZ')); mA.makeRotationFromQuaternion(qb); M[26 + i].multiply(mA); }
    const c = P[X2], sh = st === 'beamWind' ? 1.25 - 1.1 * fract(p * 3.2) : st === 'beam' ? .7 + .25 * fract(t * 5) : 0; fk(M, 31, 2, 0, 0, .62, t * 7, t * 5, 0, c); fk(M, 32, 2, 0, 0, .62 + sh * .1, 0, 0, t * 5, sh * min(1, p * 8 + (st === 'beam' ? 1 : 0)));
    this.ring += dt * (st === 'stunned' || st === 'dying' ? .3 : 1.3 + (wind ? 5 * p : 0)) * this.wake; fk(M, 30, 1, 0, .6, -.06, 0, this.ring); this.broke = this.nb ? (low ? 1 : 0) : min(1, this.broke + (low || st === 'dying' ? dt * 1.5 : 0)); this.nb = false; const b = this.broke; fk(M, 33, 1, .3 + b, .8 + b * .7 - b * b * 2.4, .2 + b * .3, b * 3, 0, -.16 - b * 4, b >= 1 ? 0 : 1);
    this.end(e, P, .34); this.shR = 1.75;
  }
}

// ============================================================ evacuation dropship (nose -z, ramp +z)
// bones: 0 hull, 1-4 engine pods (exhaust along -y), 5-8 exhaust cones, 9 ramp, 10-13 feet, 14-17 leg struts, 18 19 ramp pistons
const POD = [[1.47, 1.72, -1.3], [-1.47, 1.72, -1.3], [1.47, 1.72, .72], [-1.47, 1.72, .72]], SLEG = [[.86, -1.35], [-.86, -1.35], [.98, .86], [-.98, .86]];
const NAVR = [3, .15, .05], NAVG = [.1, 2.4, .7], WHITE = [2.4, 2.4, 2.2], BLUE = [.05, .13, .19], JET = [2.2, .62, .1], CORE = [2.4, 1.5, .6], ROOM = [.42, .23, .09];
function shipGeo() {
  const g = new Build().on(0), HU = 0x6c706a, HD = 0x4b5250;
  // cargo cell: floor, walls, roof; open at the back
  g.bx(1.94, .16, 2.44, 0, .4, .02, FR, { b: .03 }).bx(1.5, .22, 3.3, 0, .27, -.5, HD, { b: .05 }).bx(1.96, .2, 2.4, 0, 2.18, 0, HU, { tx: .84, tz: .97, b: .05 }).bx(1.6, 1.6, .06, 0, 1.28, -.75, DK);
  for (const s of [1, -1]) {
    g.bx(.14, 1.6, 2.4, s * .91, 1.3, 0, HU, { b: .03 }).bx(.22, .5, 2.2, s * 1.02, .72, -.02, HD, { tx: .6, sx: -s * .04, b: .05 }).bx(.1, .34, .66, s * 1.0, 1.62, -.02, OL, { b: .025 }).bx(.06, .5, .5, s * 1.0, 1.24, -.62, HD, { b: .02 }).bx(.05, .16, .5, s * 1.01, 1.25, .1, RD, { b: .01 }).bx(.05, .3, .3, s * .995, 1.28, .62, LT, { b: .012 }).bx(.055, .1, .3, s * .998, 1.28, .62, RD, { b: .008 }); for (const z of [-.95, -.7, -.45]) g.bx(.04, .1, .12, s * 1.0, 1.86, z, DK, { g: WARM, ch: 3, b: .01 });
    g.bx(.2, 1.72, .2, s * .88, 1.3, 1.2, LT, { b: .035 }); for (let i = 0; i < 4; i++) g.bx(.21, .12, .205, s * .88, .68 + i * .36, 1.203, i & 1 ? DK : YL, { b: .01 }); g.bx(.05, 1.3, .04, s * .76, 1.25, 1.12, DK, { g: WARM, ch: 4 });
    g.bx(.06, .06, 1.7, s * .8, 1.98, .25, DK, { g: WARM, ch: 4 }).bx(.24, .07, 1.3, s * .72, .86, .1, RU, { b: .015 }).bx(.05, .5, 1.3, s * .82, 1.2, .1, FR).bx(.03, .03, 1.7, s * .55, .49, .3, DK, { g: WARM, ch: 4 });
    // tail fins, side armour, stub wings
    g.ext('x', [[.72, 2.2], [1.42, 3.0], [1.82, 3.0], [1.5, 2.12]], .1, s * .82, 0, 0, HD, { in: .88, r: [0, 0, -s * .16] }).bx(.12, .16, .3, s * 1.27, 2.86, 1.62, RD, { b: .02 }).bx(.07, .06, .07, s * 1.31, 3.0, 1.66, DK, { g: s > 0 ? NAVG : NAVR, ch: s > 0 ? 6 : 5 }); g.bx(.3, .3, .9, s * .78, 2.02, 1.35, HD, { tx: .7, tz: .8, b: .05 }).tube([s * .78, 2.0, 1.75], [s * .78, 2.0, 1.86], .1, .1, FR, { gc: FIRE, ch: 2 });
    for (const z of [POD[0][2], POD[2][2]]) g.bx(.66, .16, .5, s * 1.14, 1.72, z, HU, { b: .04, tz: .8 }).cy('x', .13, .3, s * 1.24, 1.72, z, ST).tube([s * .92, 1.3, z], [s * 1.25, 1.64, z], .05, .05, FR); g.bx(.08, .06, .1, s * 1.05, 1.9, -1.3, DK, { g: s > 0 ? NAVG : NAVR, ch: s > 0 ? 6 : 5 });
    for (const [x, z] of [SLEG[0], SLEG[2]]) g.bx(.26, .34, .3, s * x, .46, z, FR, { b: .04 });
  }
  g.bx(1.6, 1.5, .03, 0, 1.28, -.71, FR, { g: ROOM, ch: 4, b: .01 }).bx(1.6, .02, 1.9, 0, .49, .25, FR, { g: ROOM, ch: 4, b: .005 }); for (const s of [1, -1]) g.bx(.02, 1.4, 1.9, s * .835, 1.25, .2, FR, { g: ROOM, ch: 4, b: .005 }); for (const x of [-.45, 0, .45]) g.bx(.08, 1.4, .05, x, 1.28, -.68, FR, { b: .01 });
  // lintel, spine, roof gear
  g.bx(1.96, .26, .24, 0, 2.1, 1.2, LT, { b: .04 }); for (let i = 0; i < 6; i++) g.bx(.16, .27, .245, -.7 + i * .28, 2.1, 1.203, i & 1 ? DK : YL, { b: .01 }); g.bx(1.3, .05, .06, 0, 1.95, 1.27, DK, { g: WARM, ch: 4 });
  g.bx(.76, .2, 2.7, 0, 2.34, -.2, HD, { tx: .8, tz: .95, b: .05 }).bx(.5, .16, .6, 0, 2.48, -.5, FR, { b: .03 }).cy('y', .2, .06, 0, 2.46, .5, FR, { seg: 12 }).cy('y', .15, .08, 0, 2.47, .5, DK, { seg: 12 }).bx(.42, .05, .42, .62, 2.3, .55, LT, { b: .015, r: [0, 0, -.05] }).bx(.12, .055, .42, .62, 2.303, .55, RD, { b: .01, r: [0, 0, -.05] }).bx(.5, .06, .6, -.62, 2.3, .1, RU, { b: .02, r: [0, 0, .05] }).tube([-.2, 2.5, -.6], [-.26, 3.2, -.78], .02, .01, ST).tube([.12, 2.5, -.7], [.14, 2.95, -.8], .02, .01, ST).bx(.08, .1, .08, 0, 2.48, 1.02, DK, { g: WHITE, ch: 7 }).hose([[.3, 2.4, .3], [.6, 2.34, -.1], [.38, 2.4, -.6]], .035, DK);
  // nose and cockpit, chin turret
  g.ext('x', [[-1.12, .34], [-1.12, 2.2], [-1.66, 2.12], [-2.28, 1.5], [-2.5, .96], [-2.2, .42]], 1.62, 0, 0, 0, HU, { in: .84 }).ext('x', [[-1.5, 2.2], [-1.72, 2.16], [-2.26, 1.62], [-2.2, 1.46], [-1.5, 1.6]], 1.2, 0, .02, 0, DK, { in: .9, g: BLUE, ch: 3 }); for (const x of [-.36, 0, .36]) g.bx(.06, .04, .74, x, 1.915, -1.995, HD, { r: [-PI / 4, 0, 0], b: .01 }); for (const s of [1, -1]) g.bx(.06, .3, .6, s * .8, 1.1, -1.75, OL, { b: .02 }).bx(.05, .1, .4, s * .84, .82, -1.7, RD, { b: .01 }).tube([s * .5, .7, -2.3], [s * .5, .68, -2.5], .1, .09, FR, { gc: WHITE, ch: 3 }); g.ball(.2, 0, .3, -1.9, FR).tube([.06, .26, -2.0], [.06, .2, -2.5], .035, .03, ST).tube([-.06, .26, -2.0], [-.06, .2, -2.5], .035, .03, ST);
  for (let i = 0; i < 4; i++) {
    const s = sign(POD[i][0]); g.on(1 + i).tube([0, -.36, 0], [0, .28, 0], .3, .34, i === 2 ? RU : HU, { seg: 12 }).tube([0, .28, 0], [0, .42, 0], .34, .29, LT, { seg: 12, cap: DK }).cy('y', .35, .1, 0, .06, 0, i & 1 ? RD : YL, { seg: 12 }).tube([0, -.36, 0], [0, -.56, 0], .27, .21, FR, { seg: 12, gc: JET, ch: 1 }).bx(.12, .5, .26, s * .32, 0, 0, HD, { b: .03 }).bx(.16, .4, .16, -s * .3, 0, 0, FR, { b: .03 }).cy('y', .07, .06, 0, .43, 0, ST); for (let k = 0; k < 4; k++) g.bx(.5, .025, .04, 0, .415, 0, FR, { r: [0, k * PI / 4, 0], b: .005 });
    g.on(5 + i).tube([0, 0, 0], [0, -1, 0], .17, .01, DK, { g: JET, ch: 1, seg: 8 }).tube([0, .02, 0], [0, -.5, 0], .1, .01, DK, { g: CORE, ch: 1, seg: 6 });
    g.on(10 + i).bx(.34, .08, .44, 0, .04, 0, FR, { tx: .7, tz: .7, b: .025 }).ball(.07, 0, .1, 0, ST); g.on(14 + i).tube([0, 0, 0], [0, -.65, 0], .085, .085, HD).tube([0, -.4, 0], [0, -1, 0], .052, .052, ST);
  }
  g.on(9).bx(1.56, .08, 1.47, 0, -.02, .74, FR, { b: .025 }).bx(1.4, .05, 1.3, 0, -.08, .74, HD, { b: .02 }); for (let i = 0; i < 6; i++) g.bx(1.16, .03, .05, 0, .03, .16 + i * .22, ST, { b: .008 }); for (const s of [1, -1]) { g.bx(.1, .1, 1.44, s * .74, .03, .74, YL, { b: .015 }); for (let i = 0; i < 4; i++) g.bx(.105, .105, .16, s * .74, .032, .2 + i * .36, DK, { b: .01 }); g.bx(.04, .025, 1.3, s * .65, .035, .74, DK, { g: WARM, ch: 4, b: .005 }).bx(.2, .03, .9, s * .4, -.12, .74, RD, { b: .01 }); }
  for (const b of [18, 19]) g.on(b).tube([0, 0, 0], [0, -.6, 0], .045, .045, FR).tube([0, -.5, 0], [0, -1, 0], .028, .028, ST);
  return g.build();
}
class Ship extends Model {
  constructor(geo) { super('ship', geo, 20, 3.4, 1.5, null); this.on = false; this.tint.value.set(1, 1, 1); this.dmg.value = .34; this.til = 0; this.thr = 0; }
  update(dt, t, s) {
    const M = this.M, g = this.glow.value, ph = s.phase, fly = ph !== 'landed'; if (!this.on) { this.on = true; this.til = ph === 'inbound' ? -1 : 0; this.thr = fly ? 1 : .1; this.lt = 0; }
    // pods: swept back in flight, swing upright to brake, then lean back again for the climb
    const k = clamp(ph === 'inbound' ? s.t / 5.5 : s.t / 3.6, 0, 1), til = ph === 'inbound' ? -1.1 * (1 - smooth(.38, .76, k)) + .3 * smooth(.6, .78, k) * (1 - smooth(.84, .98, k)) : ph === 'liftoff' ? -1.05 * smooth(.18, .62, k) : 0, th = ph === 'inbound' ? .75 + .35 * smooth(.45, .7, k) - .25 * smooth(.93, 1, k) : ph === 'liftoff' ? smooth(0, .12, k) * 1.25 : .13 + .7 * exp(-s.t * 2.2);
    this.til = damp(this.til, til, 6, dt); this.thr = damp(this.thr, th, 5, dt); const T = this.thr, air = smooth(0, .8, s.y || 0), land = ph === 'landed' ? exp(-s.t * 4.2) * cos(s.t * 13) : ph === 'liftoff' ? -.5 * smooth(0, .12, k) * (1 - air) : 0;
    fk(M, 0, -1, sin(t * 1.7) * .05 * air, -.1 * land + sin(t * 2.3) * .06 * air + (fly || s.t < .4 ? sin(t * 63) * .006 * T : 0), 0, sin(t * 1.1) * .025 * air + (ph === 'inbound' ? .12 * smooth(.35, .6, k) * (1 - smooth(.82, 1, k)) : ph === 'liftoff' ? -.13 * smooth(.35, .7, k) : 0), 0, sin(t * 1.43 + 1) * .035 * air);
    for (let i = 0; i < 4; i++) { const P = POD[i], q = SLEG[i]; fk(M, 1 + i, 0, P[0], P[1], P[2], this.til + sin(t * 2.1 + i * 2) * .05 * air, 0, sign(P[0]) * .06 * air); const L = max(.02, (T - .1) * (.62 + .1 * sin(t * 47 + i * 1.9) + .07 * sin(t * 71 + i))); fk(M, 5 + i, 1 + i, 0, -.53, 0); const e = M[5 + i].elements; e[4] *= L; e[5] *= L; e[6] *= L;
      const up = smooth(1.2, 3.2, s.y || 0); v1.set(q[0], .56, q[1]).applyMatrix4(M[0]); const gy = up * (v1.y - .28); fk(M, 10 + i, -1, v1.x + sign(q[0]) * .1 * (1 - up), gy, v1.z); link(M, 14 + i, 0, q[0], .6, q[1], 10 + i, 0, .1, 0); }
    const r = clamp(s.ramp || 0, 0, 1), o = r * r * (3 - 2 * r); fk(M, 9, 0, 0, .47, 1.2, lerp(-PI / 2, .31, o)); link(M, 18, 0, .84, 1.25, 1.24, 9, .74, .02, .85); link(M, 19, 0, -.84, 1.25, 1.24, 9, -.74, .02, .85);
    g[0] = 1; g[1] = .25 + T * 1.1; g[2] = .3 + T; g[3] = .7; g[4] = .1 + 1.15 * o; const b = fract(t * .8); g[5] = b < .12 ? 2 : .25; g[6] = fract(t * .8 + .5) < .12 ? 2 : .25; g[7] = b > .3 && b < .35 || b > .42 && b < .47 ? 2.4 : .05;
    const m = this.mesh; m.position.set(s.x, s.y || 0, s.z); m.rotation.y = s.yaw || 0;
  }
}

// ============================================================ factory
/** soft contact shadows under everything: one instanced draw call */
function makeBlobs(n) {
  const P = [], C = [], I = [], S = 20, rings = [[.0, 1], [.45, .82], [.72, .4], [1, 0]]; for (const [r, a] of rings) for (let i = 0; i < S; i++) { P.push(cos(i / S * TAU) * r, 0, sin(i / S * TAU) * r); C.push(0, 0, 0, a); } for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < S; i++) { const j = (i + 1) % S, a = k * S; I.push(a + i, a + j, a + S + i, a + j, a + S + j, a + S + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: .62, side: THREE.DoubleSide }), n); m.frustumCulled = false; m.renderOrder = 1; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; return m;
}
const MAKE = { walker0: [6, g => new Walker(0, g), () => walkerGeo(0)], walker1: [6, g => new Walker(1, g), () => walkerGeo(1)], walker2: [4, g => new Walker(2, g), () => walkerGeo(2)], drone0: [10, g => new Drone(0, g), () => droneGeo(0)], drone1: [10, g => new Drone(1, g), () => droneGeo(1)], bit0: [6, g => new Bit(g), bitGeo], support0: [3, g => new Support(g), supportGeo], boss0: [1, g => new Boss0(g), boss0Geo], boss1: [1, g => new Boss1(g), boss1Geo], ship: [1, g => new Ship(g), shipGeo] };
const KEY = { walker: ['walker0', 'walker1', 'walker2'], drone: ['drone0', 'drone1'], bit: ['bit0'], support: ['support0'], boss: ['boss0', 'boss1'] };
export function createMachines(scene) {
  const pool = {}, live = [], byId = new Map(), blobs = makeBlobs(40), all = []; let tick = 0, warmLeft = 3; scene.add(blobs);
  const make = k => { const D = MAKE[k], m = D[1](D[3] ||= D[2]()); m.mesh.name = k; scene.add(m.mesh); all.push(m); return m; };
  for (const k in MAKE) { const a = pool[k] = []; for (let i = 0; i < MAKE[k][0]; i++) a.push(make(k)); }
  const ship = pool.ship[0], blob = (x, y, z, r) => { if (blobs.count >= 40) return; const E = blobs.instanceMatrix.array, o = blobs.count++ * 16; E.fill(0, o, o + 16); E[o] = E[o + 10] = r; E[o + 5] = 1; E[o + 12] = x; E[o + 13] = y; E[o + 14] = z; E[o + 15] = 1; };
  /** draw one machine of every type, tiny and under the ground, for the first frames: programs, buffers and shadow variants are ready before the first enemy appears */
  const warm = on => { for (const k in pool) { const m = pool[k][0]; if (!m) continue; m.mesh.visible = on; m.mesh.frustumCulled = !on; if (on) { m.mesh.position.set(0, -3, 0); m.mesh.scale.setScalar(.01); } else m.mesh.scale.setScalar(1); } };
  warm(true);
  return {
    models: all, warm() { warmLeft = 3; warm(true); },
    update(dt, t, sim) {
      if (warmLeft > 0 && --warmLeft === 0) warm(false); tick++; blobs.count = 0; const E = sim.enemies, pl = sim.player; // only machines near the player are bound to a model (the view reaches about 17 units)
      for (let i = 0; i < E.length; i++) {
        const e = E[i], K = KEY[e.kind]; if (!K || e.dead) continue; let m = byId.get(e.id); if (pl && e.kind !== 'boss' && max(abs(e.x - pl.x), abs(e.z - pl.z)) > (m ? 25 : 22)) continue; const k = K[(e.variant | 0) % K.length];
        if (!m || m.key !== k || m.ent !== e) { m = pool[k].pop() || make(k); byId.set(e.id, m); m.id = e.id; m.ent = e; live.push(m); m.reset(e); m.mesh.visible = true; m.mesh.frustumCulled = true; m.mesh.scale.setScalar(1); } m.tick = tick; m.update(dt, t, e, sim); blob(e.x, .022, e.z, m.shR || e.r * 1.25);
      }
      for (let i = live.length - 1; i >= 0; i--) { const m = live[i]; if (m.tick === tick) continue; m.mesh.visible = false; if (byId.get(m.id) === m) byId.delete(m.id); m.ent = null; pool[m.key].push(m); live[i] = live[live.length - 1]; live.pop(); }
      const S = sim.ship; if (S) { if (!ship.on) { ship.mesh.visible = true; ship.mesh.frustumCulled = true; ship.mesh.scale.setScalar(1); } ship.update(dt, t, S); if (S.y < 7) blob(S.x, .021, S.z, 2.5 * (1 - S.y / 7)); } else if (ship.on) { ship.on = false; ship.mesh.visible = false; }
      blobs.instanceMatrix.needsUpdate = true;
    },
  };
}
