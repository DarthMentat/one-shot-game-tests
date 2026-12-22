// Procedurally built + procedurally animated characters.
// Every character is ONE rigidly skinned mesh (lit + glowing parts together); the survivor has a second, non-shadow-casting one (flare arm + flame).
// Bones are free matrices in model space (detached bind mode, identity inverses): parts are authored in bone-local space, solvers write bone matrices directly.
import { THREE, GeoBuilder, patchMaterial, CAM_V, clamp, lerp, damp, smooth, angDiff, TAU, RNG } from './shared.js';

const PI = Math.PI, sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
const fract = (x) => x - Math.floor(x);
/** keyframes [p0,v0,p1,v1,...] with smoothstep easing between keys */
function kf(p, a) {
  if (p <= a[0]) return a[1];
  for (let i = 2; i < a.length; i += 2) if (p < a[i]) { let u = (p - a[i - 2]) / (a[i] - a[i - 2]); u = u * u * (3 - 2 * u); return a[i - 1] + (a[i + 1] - a[i - 1]) * u; }
  return a[a.length - 1];
}
const bell = (p, a, b, c, d) => smooth(a, b, p) * (1 - smooth(c, d, p));
const noise1 = (t, s) => (sin(t + s) + sin(t * 2.17 + s * 1.7) * .6 + sin(t * .53 + s * 2.9) * .8) / 2.4;

// ============================================================ geometry helpers
/** lofted tube through elliptical / superelliptical rings. axis 'y': [y,rx,rz,cx,cz]; axis 'z': [z,rx,ry,cx,cy] */
function loftGeo(rings, seg = 8, pw = 2, axis = 'y', flat = false) {
  if (rings[0][0] > rings[rings.length - 1][0]) rings = rings.slice().reverse();
  const P = [], I = [], e = 2 / pw, n = rings.length, off = pw > 2.5 ? .5 : 0;
  for (const r of rings) for (let i = 0; i < seg; i++) {
    const a = (i + off) / seg * TAU, c = cos(a), s = sin(a), rz = r[2] ?? r[1];
    const X = Math.sign(c) * abs(c) ** e * r[1] + (r[3] || 0), Z = Math.sign(s) * abs(s) ** e * rz + (r[4] || 0);
    axis === 'y' ? P.push(X, r[0], Z) : P.push(X, Z, r[0]);
  }
  const c0 = n * seg; const a = rings[0], b = rings[n - 1];
  axis === 'y' ? P.push(a[3] || 0, a[0], a[4] || 0, b[3] || 0, b[0], b[4] || 0) : P.push(a[3] || 0, a[4] || 0, a[0], b[3] || 0, b[4] || 0, b[0]);
  const tri = axis === 'y' ? (x, y, z) => I.push(x, z, y) : (x, y, z) => I.push(x, y, z);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const i2 = (i + 1) % seg, A = j * seg + i, B = j * seg + i2, C = B + seg, D = A + seg; tri(A, B, C); tri(A, C, D); }
  for (let i = 0; i < seg; i++) { const i2 = (i + 1) % seg; tri(c0, i2, i); tri(c0 + 1, (n - 1) * seg + i, (n - 1) * seg + i2); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  if (flat) g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
const _up = new V3(0, 1, 0), _gd = new V3(), _gp = new V3(), _gq = new Q4(), _one = new V3(1, 1, 1);
class SkinBuilder extends GeoBuilder {
  constructor() { super(1); this.B = []; this.G = []; this.bone = 0; this.dirt = .16; }
  on(b) { this.bone = b; return this; }
  add(geo, o = {}, m = null) {
    const n0 = this.P.length / 3; if (o.glow) o = { ...o, color: 0x050505 };
    super.add(geo, o, m); const n1 = this.P.length / 3, G = o.glow, ch = o.ch || 0, dk = o.dirt ?? this.dirt, P = this.P, C = this.C;
    for (let i = n0; i < n1; i++) {
      this.B.push(this.bone); if (G) { this.G.push(G[0], G[1], G[2], ch); continue; } this.G.push(0, 0, 0, 0);
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], b = this.bone * 1.7;
      let k = 1 + dk * (sin(x * 17 + b) * sin(y * 13 + b * 2) + sin(z * 15 + y * 7 + b)) * .7;
      if (o.fade) k *= lerp(o.fade[2], o.fade[3], clamp((y - o.fade[0]) / (o.fade[1] - o.fade[0]), 0, 1)); // [y0,y1,k0,k1]
      C[i * 3] *= k; C[i * 3 + 1] *= k; C[i * 3 + 2] *= k;
    }
    return this;
  }
  loft(rings, o = {}, m = null) { return this.add(loftGeo(rings, o.seg || 8, o.pw || 2, 'y', o.flat), o, m); }
  loftZ(rings, o = {}) { return this.add(loftGeo(rings, o.seg || 8, o.pw || 2, 'z', o.flat), o); }
  /** limb hanging along -y: rings [t 0..1, rx, rz, cx, cz] */
  limb(len, rings, o) { return this.loft(rings.map(r => [-r[0] * len, r[1], r[2] ?? r[1], r[3] || 0, r[4] || 0]), o); }
  tube(a, b, r0, r1, seg, o) { _gd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const l = _gd.length(); _gd.multiplyScalar(1 / l); _gq.setFromUnitVectors(_up, _gd); _gp.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return this.add(new THREE.CylinderGeometry(r1, r0, l, seg), o, new M4().compose(_gp, _gq, _one)); }
  spike(p, d, len, r, o) { const k = len / Math.hypot(d[0], d[1], d[2]); return this.tube(p, [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k], r, r * .06, 5, o); }
  hose(pts, r, o, n = 8) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), n, r, 5), o); }
  blob(p, r, o) { return this.sphere(1, o.ws || 8, o.hs || 6, { ...o, pos: p, scale: Array.isArray(r) ? r : [r, r, r] }); }
  build() {
    const g = super.build(), n = this.B.length, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.B[i]; sw[i * 4] = 255; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.G, 4)); g.deleteAttribute('uv'); return g;
  }
}

// ============================================================ materials
/** vertex-coloured lit material + HDR glow attribute (rgb, channel) scaled by uniform uGlow[channel]; per entity flash + glow uniforms, one shared program */
function skinMat(rim, flash, glow, rough = .82, fill = .05) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: .05 }), { rim, flash });
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh) => {
    base(sh); sh.uniforms.uGlow = glow; sh.uniforms.uFill = { value: fill };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlow; uniform vec4 uGlow; varying vec3 vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow.rgb*(aGlow.a<.5?uGlow.x:aGlow.a<1.5?uGlow.y:aGlow.a<2.5?uGlow.z:uGlow.w);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow; uniform float uFill;').replace('#include <opaque_fragment>', '{ float gn = clamp(normalize(vNormal).z,0.,1.); outgoingLight += vGlow*(.35+.75*gn*gn) + (diffuseColor.rgb+.02)*uFill*(.3+.7*gn); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + 'actor'; return mat;
}

// ============================================================ math scratch + bone helpers
const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), v7 = new V3(), vA = new V3(), vT = new V3(), vP = new V3(), vE = new V3(), vF = new V3();
const eu = new THREE.Euler(), qa = new Q4(), qb = new Q4(), qc = new Q4(), qd = new Q4(), mt1 = new M4(), mt2 = new M4(), sOne = new V3(1, 1, 1);
const eul = (q, x, y, z) => q.setFromEuler(eu.set(x, y, z, 'YXZ'));
/** bone matrix from origin, y axis (unit), z hint */
function basis(M, o, y, zh, sx = 1, sy = 1, sz = 1) {
  v5.crossVectors(y, zh); const l = v5.length(); if (l < 1e-5) v5.set(1, 0, 0); else v5.multiplyScalar(1 / l); v6.crossVectors(v5, y);
  const e = M.elements; e[0] = v5.x * sx; e[1] = v5.y * sx; e[2] = v5.z * sx; e[3] = 0; e[4] = y.x * sy; e[5] = y.y * sy; e[6] = y.z * sy; e[7] = 0; e[8] = v6.x * sz; e[9] = v6.y * sz; e[10] = v6.z * sz; e[11] = 0; e[12] = o.x; e[13] = o.y; e[14] = o.z; e[15] = 1;
}
/** two-bone IK from A toward T, joint bends toward `pole`. zs = +1: local +z faces the pole (legs), -1: away from it (arms). Returns end point in vE */
function ik(Mu, Ml, A, T, l1, l2, pole, zs) {
  v1.subVectors(T, A); let len = v1.length(); if (len < 1e-4) { v1.set(0, -1, 0); len = 1e-4; } v1.multiplyScalar(1 / len);
  len = clamp(len, abs(l1 - l2) + .02, (l1 + l2) * .998);
  v2.copy(pole).addScaledVector(v1, -pole.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(0, 0, 1).addScaledVector(v1, -v1.z); v2.normalize();
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c);
  v3.copy(A).addScaledVector(v1, l1 * c).addScaledVector(v2, l1 * s); vE.copy(A).addScaledVector(v1, len);
  v7.copy(v2).multiplyScalar(zs);
  v4.subVectors(A, v3).normalize(); basis(Mu, A, v4, v7);
  v4.subVectors(v3, vE).normalize(); basis(Ml, v3, v4, v7);
}
const link = (M, a, b, zh, th = 1) => { v4.subVectors(a, b); const l = max(.001, v4.length()); v4.multiplyScalar(1 / l); basis(M, a, v4, zh, th, l, th); };

// ============================================================ humanoid rig (survivor, subject, boss 0 + 2)
const HIP = 0, BEL = 1, CHE = 2, HEAD = 3, UAL = 4, FAL = 5, HAL = 6, UAR = 7, FAR = 8, HAR = 9, THL = 10, SHL = 11, FTL = 12, THR = 13, SHR = 14, FTR = 15;
// pose vector layout
const HX = 0, HY = 1, HZ = 2, HP = 3, HW = 4, HR = 5, CP = 6, CW = 7, CR = 8, NP = 9, NW = 10, NR = 11, LX = 12, LPX = 15, LDX = 18, RX = 21, RPX = 24, RDX = 27, REX = 30, FL = 33, FR = 38, TUM = 43, PIV = 44, SPIN = 45, MSL = 46, MSR = 47, HOL = 48, INJ = 49, JAW = 50, SWL = 51, FLM = 52, GL0 = 53, GL1 = 54, GL2 = 55, GL3 = 56, NPOSE = 57;
const s3 = (T, i, x, y, z) => { T[i] = x; T[i + 1] = y; T[i + 2] = z; };
const hips = (T, x, y, z, p = 0, w = 0, r = 0) => { s3(T, HX, x, y, z); s3(T, HP, p, w, r); };
const chest = (T, p, w = 0, r = 0) => s3(T, CP, p, w, r);
const head = (T, p, w = 0, r = 0) => s3(T, NP, p, w, r);
const handL = (T, x, y, z, px, py, pz, dx, dy, dz) => { s3(T, LX, x, y, z); s3(T, LPX, px, py, pz); s3(T, LDX, dx, dy, dz); };
const handR = (T, x, y, z, px, py, pz, dx, dy, dz) => { s3(T, RX, x, y, z); s3(T, RPX, px, py, pz); s3(T, RDX, dx, dy, dz); };
const foot = (T, i, x, y, z, p = 0, w = 0) => { T[i] = x; T[i + 1] = y; T[i + 2] = z; T[i + 3] = p; T[i + 4] = w; };
const mix3 = (T, i, x, y, z, k) => { T[i] += (x - T[i]) * k; T[i + 1] += (y - T[i + 1]) * k; T[i + 2] += (z - T[i + 2]) * k; };

function legSolve(M, P, D, i, side, up, lo, ft) {
  const pitch = P[i + 3], yaw = P[i + 4], b = pitch > 0 ? D.ball : -D.heel, c = cos(pitch), s = sin(pitch), ah = D.ah;
  const ay = ah * c + b * s, az = b + ah * s - b * c, sy = sin(yaw), cy = cos(yaw);
  vT.set(P[i] + sy * az, P[i + 1] + ay, P[i + 2] + cy * az);
  vA.set(side * D.hw, -D.hy, 0).applyMatrix4(M[HIP]);
  vP.set(side * .12 + sy * .6, .25, cy).normalize(); // knee forward (relative to the foot), slightly outward
  v4.set(side * .1, .3, 1).transformDirection(M[HIP]); vP.lerp(v4, .4);
  ik(M[up], M[lo], vA, vT, D.th, D.sh, vP, 1);
  v4.set(sy * s, c, cy * s); vP.set(sy * c, -s, cy * c); basis(M[ft], vE, v4, vP);
}
function armSolve(M, P, D, side, up, lo, hd, iX, iP, iD, l1, l2, ms) {
  vA.set(side * D.sw, D.sy, D.sz || 0).applyMatrix4(M[CHE]);
  vT.set(P[iX], P[iX + 1] + D.sy, P[iX + 2]).applyMatrix4(M[CHE]); if (ms > 0) vT.lerp(vP.set(P[iX], P[iX + 1], P[iX + 2]), ms);
  vP.set(P[iP], P[iP + 1], P[iP + 2]); v4.set(P[iD], P[iD + 1], P[iD + 2]); if (v4.lengthSq() < 1e-4) v4.set(0, 0, 1);
  if (ms < 1) { vP.transformDirection(M[CHE]); vF.copy(v4).transformDirection(M[CHE]); if (ms > 0) vF.lerp(v4.normalize(), ms); } else vF.copy(v4);
  vF.normalize(); ik(M[up], M[lo], vA, vT, l1, l2, vP, -1);
}
/** writes all standard bones; leaves tool directions to the per-kind extras through vF (left first, then right) */
function solveHuman(m, P) {
  const M = m.M, D = m.D;
  eul(qa, P[HP], P[HW], P[HR]); M[HIP].compose(v1.set(P[HX], P[HY], P[HZ]), qa, sOne);
  eul(qb, P[CP] * .5, P[CW] * .5, P[CR] * .5).premultiply(qa); v1.set(0, D.hipUp, 0).applyMatrix4(M[HIP]); M[BEL].compose(v1, qb, sOne);
  eul(qc, P[CP], P[CW], P[CR]).premultiply(qa); v1.set(0, D.belly, 0).applyMatrix4(M[BEL]); M[CHE].compose(v1, qc, sOne);
  eul(qd, P[NP], P[NW], P[NR]).premultiply(qc); v1.set(0, D.ny, D.nz).applyMatrix4(M[CHE]); M[HEAD].compose(v1, qd, sOne);
  legSolve(M, P, D, FL, 1, THL, SHL, FTL); legSolve(M, P, D, FR, -1, THR, SHR, FTR);
  armSolve(M, P, D, 1, UAL, FAL, HAL, LX, LPX, LDX, D.la1, D.la2, P[MSL]);
  if (D.claw) { v4.copy(vF).negate(); vP.setFromMatrixColumn(M[FAL], 2); basis(M[HAL], vE, v4, vP); }
  else { vP.subVectors(vE, v3).normalize(); basis(M[HAL], vE, vF, vP); m.tipL.copy(vE); m.dirL.copy(vF); }
  armSolve(M, P, D, -1, UAR, FAR, HAR, RX, RPX, RDX, D.ra1, D.ra2, P[MSR]);
  if (D.claw) { v4.copy(vF).negate(); vP.setFromMatrixColumn(M[FAR], 2); basis(M[HAR], vE, v4, vP); }
  else { v4.set(-P[REX], -P[REX + 1], -P[REX + 2]); if (P[MSR] < 1) v4.transformDirection(M[CHE]); v4.addScaledVector(vF, -v4.dot(vF)).normalize(); basis(M[HAR], vE, v4, vF); }
  if (P[SWL] > 0) M[CHE].scale(v1.set(1 + P[SWL] * .2, 1 + P[SWL] * .06, 1 + P[SWL] * .28));
}
/** whole-body tumble (about an axis perpendicular to local direction ax,az at height PIV) + spin */
function globalRot(m, P, n) {
  const a = P[TUM], s = P[SPIN]; if (abs(a) < 1e-4 && abs(s) < 1e-4) return;
  qa.setFromAxisAngle(v1.set(m.tz, 0, -m.tx), a); qb.setFromAxisAngle(_up, s); qa.multiply(qb);
  mt1.makeRotationFromQuaternion(qa); v1.set(0, P[PIV], 0); v2.copy(v1).applyQuaternion(qa); mt1.setPosition(v1.sub(v2));
  for (let i = 0; i < n; i++) m.M[i].premultiply(mt1);
}

// one foot of a gait cycle. ph 0 = contact. Stance moves back by exactly duty*L (= body speed). Result in gz (along travel), gy, gp (pitch)
let gz = 0, gy = 0, gp = 0;
function gait(ph, L, duty, lift, heel = .75) {
  ph = fract(ph); const s = duty * L * .5;
  if (ph < duty) { const u = ph / duty; gz = s - 2 * s * u; gy = 0; gp = u < .2 ? -.3 * (1 - u / .2) : heel * smooth(.55, 1, u); }
  else { const u = (ph - duty) / (1 - duty), e = u * u * (3 - 2 * u); gz = lerp(-s, s, lerp(u, e, .6)); gy = lift * sin(PI * Math.pow(u, .85)); gp = u < .35 ? heel * (1 + .25 * sin(u / .35 * PI)) : lerp(heel, -.3, smooth(.35, .95, u)); }
}

// ============================================================ model base: blending, locomotion state, pooling helpers
class Model {
  constructor(kindKey, nBones, geo, opt) {
    this.key = kindKey; this.group = new THREE.Group(); this.flash = { value: 0 }; this.glow = { value: new THREE.Vector4(1, 1, 1, 1) };
    this.bones = []; const inv = []; for (let i = 0; i < nBones; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; this.bones.push(b); inv.push(new M4()); }
    this.M = this.bones.map(b => b.matrixWorld); this.skel = new THREE.Skeleton(this.bones, inv);
    this.mat = skinMat(opt.rim, this.flash, this.glow, opt.rough, opt.fill); this.nb = nBones; this.R = opt.R; this.cy = opt.cy;
    this.mesh = this.addMesh(geo, true); this.D = opt.D || null;
    const n = opt.nPose || NPOSE; this.cur = new Float32Array(n); this.from = new Float32Array(n); this.T = new Float32Array(n); this.wrap = opt.wrap || HWRAP;
    this.reset(null);
  }
  addMesh(geo, cast) {
    const s = new THREE.SkinnedMesh(geo, this.mat); s.bindMode = 'detached'; s.bind(this.skel, new M4()); s.castShadow = cast; s.receiveShadow = true;
    s.boundingSphere = new THREE.Sphere(new V3(0, this.cy, 0), this.R); this.group.add(s); return s;
  }
  reset(e) {
    this.fresh = true; this.st = ''; this.lt = 0; this.bt = 1; this.bd = .07; this.w = 0; this.dx = 0; this.dz = 1; this.turn = 0; this.tx = 0; this.tz = 1; this.age = 0; this.spd = 0; this.dg = 0; this.lgait = e ? e.gait || 0 : 0;
    if (e) { this.face = e.face || 0; const r = new RNG((e.seed || 1) * 7919 + e.id * 31 + 5); this.s0 = r.next() * 50; this.s1 = r.next(); this.s2 = r.next(); }
    this.px = e ? e.x : 0; this.pz = e ? e.z : 0;
  }
  /** common per-frame tracking; returns true when a new state begins */
  track(e, dt, faceK) {
    this.age += dt; const f = e.face || 0;
    const d = angDiff(this.face, f); this.face += faceK ? d * (1 - Math.exp(-faceK * dt)) : d;
    this.turn = damp(this.turn, dt > 0 ? clamp(d / max(dt, .004), -9, 9) : 0, 9, dt);
    const spd = e.spd || 0; this.spd = damp(this.spd, spd, 16, dt); this.w = damp(this.w, smooth(.12, .7, spd), 15, dt);
    const vl = Math.hypot(e.vx || 0, e.vz || 0);
    if (vl > .2) { const s = sin(this.face), c = cos(this.face), lx = (e.vx * c - e.vz * s) / vl, lz = (e.vx * s + e.vz * c) / vl, k = this.fresh ? 1 : 1 - Math.exp(-14 * dt); this.dx += (lx - this.dx) * k; this.dz += (lz - this.dz) * k; const l = Math.hypot(this.dx, this.dz); if (l > .05) { this.dx /= l; this.dz /= l; } }
    const et = e.t || 0, key = e.state, isNew = this.fresh || key !== this.st || et < this.lt - .02; this.lt = et;
    this.p = clamp(e.dur > 0 ? et / e.dur : (e.p || 0), 0, 1); this.et = et;
    if (isNew) { if (vl > .2) { this.tx = this.dx; this.tz = this.dz; } this.prev = this.st; this.st = key; }
    return isNew;
  }
  /** crossfade from the pose shown when the state began to the live target pose */
  blend(isNew, dur, dt) {
    const { cur, from, T } = this, n = cur.length;
    if (this.fresh) { cur.set(T); from.set(T); this.bt = 1; this.fresh = false; return; }
    if (isNew) { from.set(cur); for (const i of this.wrap) from[i] = T[i] + angDiff(T[i], cur[i]); this.bt = 0; this.bd = dur; }
    this.bt += dt; const u = clamp(this.bt / this.bd, 0, 1); if (u >= 1) { cur.set(T); return; }
    const w = u * u * (3 - 2 * u); for (let i = 0; i < n; i++) cur[i] = from[i] + (T[i] - from[i]) * w;
  }
  place(e) { const g = this.group; g.position.set(e.x, e.y || 0, e.z); g.rotation.y = this.face; this.flash.value = clamp(e.flash || 0, 0, 1) * .85; }
  /** floor height under a model-space point relative to the entity (stairs/ramps) */
  floorAt(sim, e, x, z) {
    const L = sim.level; if (!L || !L.floorY) return 0; const s = sin(this.face), c = cos(this.face), wx = e.x + x * c + z * s, wz = e.z - x * s + z * c;
    if (L.zoneAt && !L.zoneAt(wx, wz)) return 0; const k = L._ly, y = L.floorY(wx, wz); L._ly = k; return clamp(y - (e.y || 0), -.4, .45);
  }
  dispose() { this.mat.dispose(); this.skel.dispose(); }
}
const HWRAP = [HP, HW, HR, CP, CW, CR, TUM, SPIN];
/** gait-driven legs + hips for humanoids. Blends the stance already in T toward the walk by m.w */
function walkLegs(T, m, ph, L, duty, lift, wd, w, o) {
  const dx = m.dx, dz = m.dz, tau = TAU;
  for (let k = 0; k < 2; k++) {
    const i = k ? FR : FL, sd = k ? -1 : 1, lk = k ? (o.liftR ?? 1) : (o.liftL ?? 1); gait(ph + k * .5 + (k ? (o.offR || 0) : 0), L * (k ? (o.lenR || 1) : 1), duty, lift * lk, o.heel ?? .75);
    const fw = dz >= -.2 ? 1 : -1; T[i] = lerp(T[i], sd * wd + dx * gz, w); T[i + 1] = lerp(T[i + 1], gy, w); T[i + 2] = lerp(T[i + 2], dz * gz + (o.fz || 0), w);
    T[i + 3] = lerp(T[i + 3], fw > 0 ? gp : gp * .5, w); T[i + 4] = lerp(T[i + 4], clamp(dx * .7 * fw, -.7, .7) + sd * .08, w);
  }
  const c = cos(tau * ph), bob = -cos(2 * tau * (ph - duty * .5));
  T[HX] += w * (o.sway ?? .02) * cos(tau * (ph - duty * .5)); T[HY] += w * ((o.bob ?? .035) * bob - (o.drop ?? .03));
  T[HW] += w * (o.hw ?? .16) * -c * dz; T[HR] += w * (o.hr ?? .05) * cos(tau * (ph - duty * .5)); return c;
}
function conform(m, P, sim, e) { for (let k = 0; k < 2; k++) { const i = k ? FR : FL; P[i + 1] += m.floorAt(sim, e, P[i], P[i + 2]); } }

// ============================================================ THE SURVIVOR
const TOOL = 16, FLARE = 17, FLA1 = 18, FLA2 = 19, CAB1 = 20, CAB2 = 21, INJB = 22, NSURV = 23;
const D_SURV = { hw: .105, hy: .02, th: .42, sh: .40, ah: .09, ball: .12, heel: .06, hipUp: .08, belly: .12, ny: .37, nz: .015, sw: .245, sy: .315, la1: .30, la2: .29, ra1: .30, ra2: .29, claw: false };
const SUIT = 0xa4926a, SUIT2 = 0x877753, SUITD = 0x6b5936, ARM = 0x333b45, ARMT = 0x56616d, DARK = 0x1e2125, BOOT = 0x26282b, PALE = 0xc9c3ae, LEATH = 0x4f3b27, STEEL = 0x8d969e;
function survivorGeo(uh, ub) {
  const g = new SkinBuilder(); g.dirt = .2;
  // hips, belt, pouches
  g.on(HIP).loft([[-.15, .10, .09], [-.09, .165, .13], [0, .195, .145], [.08, .18, .135], [.13, .17, .125]], { color: SUIT2, seg: 10, pw: 2.4 });
  g.loft([[.045, .205, .155], [.115, .2, .15]], { color: 0x2b241d, seg: 10, pw: 2.6, flat: true });
  g.box(.075, .06, .03, { color: PALE, pos: [0, .08, .155] });
  g.box(.09, .13, .12, { color: LEATH, topColor: 0x7a5f40, pos: [.215, .03, .06], rot: [0, .2, .08] }); g.box(.09, .13, .12, { color: LEATH, topColor: 0x7a5f40, pos: [.2, .03, -.09], rot: [0, -.3, .08] });
  g.box(.1, .12, .08, { color: LEATH, topColor: 0x7a5f40, pos: [-.1, .02, .165], rot: [.05, -.2, 0] }); g.box(.08, .15, .11, { color: DARK, topColor: 0x4a5058, pos: [-.215, .02, -.03], rot: [0, 0, -.08] });
  g.on(BEL).loft([[-.05, .172, .13], [.05, .17, .125], [.16, .195, .14]], { color: SUIT2, seg: 10, pw: 2.3 });
  // chest
  g.on(CHE).loft([[-.05, .185, .135], [.08, .215, .155], [.22, .245, .16], [.31, .235, .15], [.375, .14, .11], [.42, .09, .09]], { color: SUIT, seg: 10, pw: 2.5 });
  g.loft([[.02, .13, .05, 0, .12], [.07, .185, .07, 0, .125], [.2, .195, .075, 0, .125], [.285, .175, .06, 0, .115], [.33, .1, .04, 0, .1]], { color: ARM, topColor: ARMT, seg: 8, pw: 4, flat: true });
  g.box(.30, .035, .03, { color: PALE, pos: [0, .235, .2] }); g.box(.07, .07, .03, { color: 0xa84a22, pos: [.1, .15, .2] });
  g.box(.055, .34, .03, { color: 0x3a3226, pos: [.155, .25, .145], rot: [-.35, 0, 0] }); g.box(.055, .34, .03, { color: 0x3a3226, pos: [-.155, .25, .145], rot: [-.35, 0, 0] });
  // backpack air unit
  g.box(.36, .40, .15, { color: 0x3f474c, topColor: 0x687178, pos: [0, .16, -.225] }); g.box(.30, .10, .13, { color: 0x2c3237, topColor: 0x525b63, pos: [0, -.07, -.215] });
  for (const s of [1, -1]) { g.loft([[-.06, .05, .05], [-.03, .085, .085], [.33, .085, .085], [.385, .045, .045]], { color: s > 0 ? 0x8a4a26 : 0x777f7a, seg: 8 }, new M4().makeTranslation(s * .1, .02, -.345)); g.cyl(.03, .03, .06, 6, { color: STEEL, pos: [s * .1, .43, -.345] }); g.cyl(.09, .09, .035, 8, { color: DARK, pos: [s * .1, .27, -.345] }); }
  g.box(.05, .05, .05, { glow: [.35, 1.5, .5], ch: 3, pos: [.155, .33, -.3] });
  g.hose([[.09, .43, .17], [.2, .38, .16], [.275, .37, .02], [.2, .38, -.16], [.1, .37, -.27]], .032, { color: 0x24282c });
  // hood + respirator
  g.on(HEAD).loft([[-.05, .15, .14, 0, -.02], [.02, .175, .17, 0, -.02], [.13, .185, .19, 0, -.02], [.22, .165, .18, 0, -.025], [.29, .115, .135, 0, -.045], [.325, .05, .07, 0, -.06]], { color: SUIT, seg: 10, pw: 2.2 });
  g.torus(.128, .034, 6, 12, { color: SUIT2, pos: [0, .135, .145], rot: [-.12, 0, 0], scale: [1, 1.12, 1.1] });
  g.blob([0, .13, .12], [.118, .135, .075], { color: 0x15181b });
  g.box(.185, .065, .05, { color: 0x0c1012, pos: [0, .165, .185] }); g.box(.155, .042, .03, { glow: [.30, .62, .62], ch: 0, pos: [.0, .167, .204] });
  g.loft([[-.02, .05, .05], [.05, .07, .06], [.1, .05, .05]], { color: 0x31363b, seg: 8 }, new M4().makeTranslation(0, .02, .205));
  for (const s of [1, -1]) g.cyl(.05, .055, .08, 8, { color: 0x59605f, topColor: 0x7c8380, pos: [s * .09, .035, .19], rot: [PI / 2 - .2, 0, s * -.7] });
  
  // right arm (caster)
  arm(g, UAR, FAR, -1); g.on(HAR); g.blob([0, -.005, .0], [.068, .072, .085], { color: DARK }); g.box(.08, .045, .07, { color: ARM, topColor: ARMT, pos: [0, .055, 0] });
  // legs
  for (const [t, s, f, sd] of [[THL, SHL, FTL, 1], [THR, SHR, FTR, -1]]) {
    g.on(t).limb(.42, [[-.06, .09, .09], [.05, .118, .122], [.35, .112, .118], [.85, .088, .092], [1.04, .08, .085]], { color: SUIT, seg: 8 });
    g.loft([[-.30, .105, .11], [-.25, .108, .114]], { color: PALE, seg: 8 });
    if (sd < 0) g.box(.06, .2, .1, { color: DARK, topColor: 0x4a5058, pos: [-.12, -.2, .01] }); else g.box(.05, .13, .11, { color: LEATH, topColor: 0x7a5f40, pos: [.125, -.17, .02] });
    g.on(s).limb(.40, [[-.05, .082, .088], [.12, .09, .096], [.35, .092, .1, 0, -.012], [.7, .078, .084], [.85, .075, .08]], { color: SUIT2, seg: 8 });
    g.loft([[-.045, .06, .05, 0, .06], [.0, .082, .06, 0, .065], [.05, .06, .05, 0, .06]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true }); // knee
    g.loft([[-.31, .06, .035, 0, .062], [-.27, .078, .045, 0, .068], [-.1, .088, .05, 0, .072], [-.06, .07, .04, 0, .066]], { color: ARM, topColor: ARMT, seg: 8, pw: 3.4, flat: true }); // shin plate
    g.limb(.40, [[.68, .088, .094], [.74, .094, .1], [1.0, .08, .088], [1.1, .07, .08]], { color: BOOT, seg: 8 });
    g.on(f).loftZ([[-.105, .05, .045, 0, -.035], [-.085, .07, .065, 0, -.025], [0, .078, .075, 0, -.015], [.1, .08, .052, 0, -.038], [.17, .072, .04, 0, -.05], [.205, .045, .028, 0, -.058]], { color: BOOT, topColor: 0x44474a, seg: 8, pw: 3 });
    g.box(.165, .03, .31, { color: 0x101214, pos: [0, -.077, .045] });
  }
  // health upgrades: extra plates
  if (uh >= 1) for (const s of [UAR]) g.on(s).loft([[-.27, .085, .09, -.02], [-.17, .105, .11, -.025], [-.14, .09, .1, -.02]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true });
  if (uh >= 1) { g.on(THL).loft([[-.32, .07, .05, 0, .085], [-.12, .095, .06, 0, .09], [-.07, .07, .05, 0, .08]], { color: ARM, topColor: ARMT, seg: 8, pw: 3.4, flat: true }); g.on(THR).loft([[-.32, .07, .05, 0, .085], [-.12, .095, .06, 0, .09], [-.07, .07, .05, 0, .08]], { color: ARM, topColor: ARMT, seg: 8, pw: 3.4, flat: true }); }
  if (uh >= 2) { g.on(CHE).loft([[-.02, .13, .04, 0, .185], [.13, .15, .05, 0, .19], [.19, .12, .04, 0, .18]], { color: 0x4a4238, topColor: 0x7b6f5e, seg: 8, pw: 4, flat: true }); g.loft([[.3, .21, .17], [.4, .2, .17], [.44, .17, .15]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true }); }
  if (uh >= 3) { g.on(HIP); for (const s of [1, -1]) g.loft([[-.2, .035, .1, s * .235, .03], [-.03, .05, .13, s * .225, .02], [.03, .04, .11, s * .21, .02]], { color: ARM, topColor: ARMT, seg: 8, pw: 3.4, flat: true }); g.on(FAR).loft([[-.2, .07, .075, -.02], [-.05, .095, .1, -.02]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true }); }
  if (uh >= 4) { g.on(HEAD).loft([[.2, .185, .2, 0, -.03], [.27, .15, .17, 0, -.04], [.35, .07, .1, 0, -.05]], { color: ARM, topColor: ARMT, seg: 8, pw: 2.6, flat: true }); g.on(UAR); g.box(.05, .06, .2, { color: PALE, pos: [-.15, .05, 0] }); }
  // powered cutting blade: +z forward, -y = edge
  const L = .96 + ub * .055, h = .15 + ub * .009; g.on(TOOL);
  g.cyl(.026, .026, .17, 6, { color: DARK, pos: [0, 0, 0], rot: [0, 0, 0] }); g.box(.05, .05, .2, { color: DARK, pos: [0, .1, .06] }); g.box(.05, .05, .2, { color: DARK, pos: [0, -.1, .06] });
  g.loftZ([[.09, .06, .09], [.12, .09, .125], [.27, .095, .13], [.32, .06, .1]], { color: 0x9a6f28, seg: 8, pw: 4, flat: true });
  g.cyl(.07, .07, .19, 8, { color: 0x3a4046, topColor: 0x6a737b, pos: [0, .03, .19], rot: [0, 0, PI / 2] }); g.box(.215, .05, .07, { color: DARK, pos: [0, -.06, .2] });
  g.box(.05, .05, .12, { color: 0x3a4046, pos: [0, .15, .2] });
  const sh = new THREE.Shape([[.3, -h * .45], [L - .12, -h * .45], [L, h * .1], [L - .03, h * .42], [.3, h * .55]].map(p => new THREE.Vector2(p[0], p[1])));
  const pl = new THREE.ExtrudeGeometry(sh, { depth: .034, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 1 }); pl.rotateY(-PI / 2); // x->z
  g.add(pl, { color: STEEL, pos: [.017, 0, 0] }); g.box(.07, .035, L * .55, { color: 0x3c4349, pos: [0, h * .32, .3 + L * .24] });
  const hot = [2.1, .55, .05], n = 7 + (ub > 1 ? 2 : 0) + (ub > 3 ? 2 : 0), z0 = .34, z1 = L - .13;
  g.box(.062, .062, z1 - z0 + .04, { glow: hot, ch: 2, pos: [0, -h * .45 - .005, (z0 + z1) / 2] });
  for (let i = 0; i < n; i++) { const z = lerp(z0, z1, (i + .5) / n); g.spike([0, -h * .42, z - .01], [0, -1, .35], .085 + ub * .008, .036, { color: STEEL, dirt: 0 }); }
  g.tube([0, -h * .45, L - .12], [0, h * .1, L + .005], .026, .02, 5, { glow: hot, ch: 2 });
  if (ub >= 2) for (let i = 0; i < 3 + ub; i++) g.spike([0, h * .5, lerp(.42, L - .1, i / (2 + ub))], [0, 1, .5], .075, .032, { color: 0x6d757c });
  // cable + injector
  g.on(CAB1).cyl(.021, .021, 1.02, 5, { color: 0x1a1c1f, pos: [0, -.5, 0] }); g.on(CAB2).cyl(.021, .021, 1.02, 5, { color: 0x1a1c1f, pos: [0, -.5, 0] });
  g.on(INJB); g.cyl(.038, .038, .15, 8, { color: 0xb9bdb8, pos: [0, -.02, 0] }); g.cyl(.03, .03, .09, 6, { glow: [.35, 2.0, .7], pos: [0, -.12, 0] }); g.cyl(.045, .045, .03, 8, { color: 0xa84a22, pos: [0, .07, 0] }); g.cyl(.01, .01, .1, 4, { color: STEEL, pos: [0, -.2, 0] });
  return g.build();
}
function arm(g, U, F, sd) {
  g.on(U).limb(.30, [[-.08, .07, .07], [.05, .092, .092], [.45, .084, .086], [1.05, .068, .07]], { color: SUIT, seg: 8 });
  g.loft([[-.225, .084, .086], [-.18, .088, .09]], { color: PALE, seg: 8 });
  g.loft([[-.15, .10, .115, sd * .03], [-.1, .125, .135, sd * .03], [0, .13, .14, sd * .025], [.07, .1, .11, sd * .01], [.105, .05, .06, 0]], { color: ARM, topColor: ARMT, seg: 8, pw: 2.6, flat: true });
  g.on(F).limb(.29, [[-.06, .066, .068], [.2, .078, .08], [.6, .07, .072], [.75, .06, .06]], { color: SUIT2, seg: 8 });
  g.limb(.29, [[.58, .076, .078], [.7, .08, .082], [1.0, .06, .062]], { color: DARK, seg: 8 }); g.blob([0, .0, -.05], [.06, .07, .045], { color: ARM });
}
function survivorArmGeo(uh) {
  const g = new SkinBuilder(); g.dirt = .2; arm(g, UAL, FAL, 1);
  if (uh >= 1) g.on(UAL).loft([[-.27, .085, .09, .02], [-.17, .105, .11, .025], [-.14, .09, .1, .02]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true });
  if (uh >= 3) g.on(FAL).loft([[-.2, .07, .075, .02], [-.05, .095, .1, .02]], { color: ARM, topColor: ARMT, seg: 8, pw: 3, flat: true });
  if (uh >= 4) { g.on(UAL); g.box(.05, .06, .2, { color: PALE, pos: [.15, .05, 0] }); }
  g.on(HAL).blob([0, 0, 0], [.07, .078, .078], { color: DARK });
  g.on(FLARE).cyl(.032, .032, .40, 7, { color: 0xb8401c, pos: [0, .09, 0] }); g.cyl(.037, .037, .05, 7, { color: PALE, pos: [0, .14, 0] }); g.cyl(.036, .036, .04, 7, { color: DARK, pos: [0, -.1, 0] });
  g.cyl(.036, .04, .06, 7, { glow: [2.6, .7, .15], ch: 1, pos: [0, .29, 0] });
  g.on(FLA1); g.loft([[-.03, .03, .03], [.03, .075, .075], [.1, .07, .07], [.2, .035, .035], [.3, .006, .006]], { glow: [1.55, .24, .02], ch: 1, seg: 7 });
  g.on(FLA2); g.loft([[-.03, .03, .03], [.02, .054, .054], [.08, .042, .042], [.17, .008, .008]], { glow: [2.9, 1.9, .9], ch: 1, seg: 7 });
  return g.build();
}

class Survivor extends Model {
  constructor(cache) {
    super('player', NSURV, cache.get('surv00', () => survivorGeo(0, 0)), { rim: { color: 0xb9c8e6, strength: .34, power: 2.3 }, fill: .17, R: 1.75, cy: 1.05, D: D_SURV });
    this.cache = cache; this.tipL = new V3(); this.dirL = new V3(); this.armMesh = this.addMesh(cache.get('arm0', () => survivorArmGeo(0)), false);
    this.uh = 0; this.ub = 0; this.bladeL = .96; this.flarePos = new V3(0, 2.2, 0); this.b0 = new V3(); this.b1 = new V3(); this.fv = new V3(); this.lp = new V3(); this.hot = 0; this.reset2();
  }
  reset2() { this.lookA = 0; this.lp.set(1e9, 0, 0); }
  setUpg(u) {
    const h = u?.health | 0, b = u?.blade | 0; if (h === this.uh && b === this.ub) return; this.uh = h; this.ub = b; this.bladeL = .96 + b * .055;
    this.mesh.geometry = this.cache.get(`surv${h}${b}`, () => survivorGeo(h, b)); this.armMesh.geometry = this.cache.get('arm' + h, () => survivorArmGeo(h));
  }
  update(dt, t, e, sim) {
    const isNew = this.track(e, dt, 0), T = this.T, st = e.state, p = this.p; this.setUpg(e.upg);
    this.base(T, e, t);
    let bd = .08;
    if (st === 'attack') { this.attack(T, e.combo | 0, p); bd = .055; }
    else if (st === 'dodge') { this.dodge(T, p); bd = .05; }
    else if (st === 'hurt') { this.hurt(T, p); bd = .045; }
    else if (st === 'inject') { this.inject(T, p); bd = .1; }
    else if (st === 'flare') { this.flareSwing(T, p); bd = .06; }
    else if (st === 'use') { this.use(T, p, t); bd = .12; }
    else if (st === 'dead') { this.dead(T, e.t || 0, t); bd = .12; }
    if (st !== 'dead' && st !== 'dodge') conform(this, T, sim, e);
    this.blend(isNew, bd, dt); this.place(e); this.solve(dt, t, e, sim);
  }
  base(T, e, t) {
    const w = this.w, run = smooth(1.2, 3.8, this.spd), climb = e.state === 'climb', ph = (e.gait || 0) / 1.5, br = sin(t * 1.9);
    T.fill(0); T[FLM] = 1; T[GL0] = 1; T[GL2] = .62 + .06 * sin(t * 37);
    // idle: braced stance, breathing, scanning
    const look = noise1(t * .55, 3) * (1 - w);
    hips(T, .015 * noise1(t * .6, 1) * (1 - w), .88 + .006 * br, 0, .04, -.22 * (1 - w), 0);
    foot(T, FL, .15, 0, .13, 0, .12); foot(T, FR, -.17, 0, -.13, 0, -.45);
    const c = walkLegs(T, this, ph, 1.5, lerp(.6, .42, run), lerp(.09, .2, run) + (climb ? .1 : 0), .095, w, { bob: lerp(.018, .04, run), drop: lerp(.01, .035, run), hw: .2, hr: .05, sway: .022, heel: lerp(.55, .95, run), fz: climb ? .06 : -.02 * run });
    const lean = w * (lerp(.06, .27, run) * this.dz + (climb ? .14 : 0)), side = w * lerp(.05, .2, run) * this.dx, tl = clamp(this.turn * .035, -.22, .22) * w;
    T[HP] += lean * .45; T[HR] += -side * .4 - tl * .5; T[HX] -= 0;
    chest(T, lerp(.07 + .018 * br, lean * .75 + .05, w), lerp(.12 + look * .12, c * .34 + this.turn * .03 * w, w), -side * .5 - tl);
    head(T, lerp(.04 - .02 * br, -lean * .9, w), lerp(look * .85, -c * .16, w), tl * .6);
    const sw2 = sin(TAU * ph * 2), sw1 = sin(TAU * ph);
    handL(T, .43 + .03 * w * sw1, .455 + .012 * br + w * (.035 * sw2 - .03), .17 + lean * -.35 + w * (.05 * -c + .06), 1, -.7, -.15, .16 + .05 * w * sw1 + .04 * noise1(t * 1.1, 7), 1, .12 - lean * 1.1 - .1 * w * c);
    // blade carried low at the right, tip forward/outward; swings with the stride
    handR(T, -.30 - .05 * w, -.40 + .01 * br + .03 * w * sw2, lerp(.17, .06 + c * .17, w), -.75, -.25, -.8, lerp(-.42, -.62, w), lerp(-.34, -.30 + .1 * sw2, w), lerp(.85, .75 + .2 * c, w));
    s3(T, REX, .25, -1, -.1);
  }
  stance(T, lx, lz, rx, rz, y, wl = .12, wr = -.45) {
    const k = 1 - smooth(1.2, 3, this.spd); // when still moving fast keep the running legs
    foot5(T, FL, lx, 0, lz, 0, wl, k); foot5(T, FR, rx, 0, rz, 0, wr, k); T[HY] = lerp(T[HY], y, k); T[HX] *= 1 - k; T[HW] *= 1 - k; T[HP] *= 1 - k; T[HR] *= 1 - k;
  }
  /** blade in the plane around the chest: a = direction angle (0 front, + left), el elevation, r reach, h height, dir = edge direction sign */
  sweep(T, a, el, r, h, dir) {
    const th = clamp(a * .62 - .1, -1.75, .85), ce = cos(el);
    s3(T, RX, -.02 + sin(th) * r, h, .02 + cos(th) * r * .95); s3(T, RDX, sin(a) * ce, sin(el), cos(a) * ce); s3(T, REX, cos(a) * dir, -.12, -sin(a) * dir);
    s3(T, RPX, -.75, -.7, a > .3 ? .3 : -.5);
  }
  attack(T, combo, p) {
    const hot = bell(p, .1, .27, .5, .95); T[GL2] = .62 + 1.0 * hot;
    if (combo === 3) {
      // spinning leap: a full turn with the blade rising overhead, slammed down in front
      T[SPIN] = kf(p, [0, -.5, .14, -.85, .5, TAU + .12, .62, TAU, 1, TAU]); const air = bell(p, .1, .26, .34, .5), dn = kf(p, [0, 0, .36, 0, .5, 1, .72, 1, 1, .15]);
      this.stance(T, .2, kf(p, [0, .1, .14, .05, .45, .3, 1, .2]), -.21, kf(p, [0, -.12, .2, -.1, .45, -.28, 1, -.18]), .86 - .1 * smooth(0, .12, p) * (1 - smooth(.12, .2, p)) + .02 * air - .2 * dn);
      const k = 1 - smooth(1.2, 3, this.spd); T[FL + 1] += .2 * air * k; T[FR + 1] += .26 * air * k; T[HY] += .22 * air; T[FL + 3] = .5 * air; T[FR + 3] = lerp(.6 * air, .5, dn * k);
      T[HP] += .22 * dn; T[HW] = 0; chest(T, kf(p, [0, .1, .16, .22, .33, -.3, .5, .62, .75, .6, 1, .1]), kf(p, [0, -.3, .15, -.6, .4, .1, 1, 0]), kf(p, [0, 0, .3, .1, .5, 0]));
      head(T, -.35 * dn, .1, 0);
      const a = kf(p, [0, -1.0, .15, -1.7, .36, -.5, .5, .06, 1, -.3]), el = kf(p, [0, -.2, .15, -.1, .27, .45, .36, 1.5, .43, .9, .5, .2, .8, .2, 1, -.2]);
      this.sweep(T, a, el, .5, kf(p, [0, -.25, .15, -.15, .35, .42, .42, .3, .5, -.22, .8, -.24, 1, -.35]), 1);
      const kk = smooth(.24, .36, p); s3(T, REX, lerp(cos(a), .1, kk), lerp(-.1, -1, kk), lerp(-sin(a), sin(el) + .1, kk));
      handL(T, .34, .30 + .12 * air, .08, 1, -.6, -.2, .45, 1, -.1 - .3 * dn);
      return;
    }
    const s = combo === 2 ? -1 : 1; // 1: right-to-left, 2: left-to-right backhand
    const tw = combo === 2 ? kf(p, [0, .35, .22, .78, .5, -.7, .68, -.62, 1, -.1]) : kf(p, [0, -.35, .22, -.85, .5, .72, .68, .64, 1, .1]);
    const a = combo === 2 ? kf(p, [0, 1.0, .22, 1.45, .5, -1.35, .68, -1.5, 1, -.55]) : kf(p, [0, -1.0, .22, -1.75, .5, 1.2, .68, 1.4, 1, -.1]);
    const st = smooth(.2, .45, p), wind = bell(p, 0, .2, .24, .4);
    combo === 2 ? this.stance(T, lerp(.16, .2, st), lerp(-.05, .36, st), -.18, lerp(.14, -.22, st), .85 - .05 * wind - .05 * bell(p, .3, .5, .6, 1), .3, -.5)
      : this.stance(T, lerp(.16, .19, st), lerp(.14, -.2, st), -.16, lerp(-.2, .34, st), .85 - .05 * wind - .05 * bell(p, .3, .5, .6, 1), .5, -.1);
    T[HW] = tw * .45; T[HP] += .1 * st; T[HZ] = -.05 * wind + .07 * st; T[HR] += .05 * s * wind;
    chest(T, .12 + .14 * bell(p, .22, .4, .6, 1), tw * .85, -s * .1 * wind + s * .08 * st); head(T, -.1, -tw * .75, 0);
    const reach = kf(p, [0, .42, .22, .4, .36, .56, .5, .5, 1, .4]);
    this.sweep(T, a, kf(p, [0, -.1, .22, combo === 2 ? .12 : .22, .37, -.12, .5, combo === 2 ? .1 : -.02, 1, -.3]), reach, kf(p, [0, -.25, .22, -.1, .37, -.22, .5, -.16, 1, -.38]), s);
    handL(T, .36, .36, .02 - .12 * bell(p, .2, .4, .6, 1), 1, -.6, -.3, .4, 1, -.1);
  }
  dodge(T, p) {
    const c = bell(p, 0, .12, .76, 1); T[TUM] = kf(p, [0, 0, .08, .35, .82, TAU - .25, 1, TAU]) ; T[PIV] = .43;
    hips(T, 0, lerp(.8, .40, c), lerp(0, -.12, c), .55 * c, 0, 0); chest(T, .15 + 1.15 * c, 0, 0); head(T, .55 * c, 0, 0);
    foot(T, FL, .11, .06 * c, lerp(.15, .2, c), .7 * c, .1); foot(T, FR, -.11, .02 * c, lerp(-.15, .12, c), .7 * c, -.1);
    handL(T, lerp(.34, .42, c), lerp(.36, -.06, c), lerp(.15, .2, c), 1, -.1, -.4, lerp(.2, 1, c), lerp(1, .35, c), .1);
    handR(T, lerp(-.34, -.36, c), lerp(-.38, -.26, c), .2, -1, 0, -.6, lerp(-.5, -.75, c), lerp(-.3, .15, c), lerp(.75, .55, c)); s3(T, REX, .2, -1, .2);
  }
  hurt(T, p) {
    const k = bell(p, 0, .12, .35, 1);
    this.stance(T, .17, .2, -.18, -.24, .85 - .06 * k); T[HZ] = -.1 * k; T[HP] = -.18 * k; T[HW] = .25 * k;
    chest(T, -.2 * k + .28 * smooth(.3, .8, p) * (1 - p), .5 * k, .16 * k); head(T, -.32 * k + .1, -.45 * k, .2 * k);
    mix3(T, LX, .46, .28, -.02, k); mix3(T, LDX, .7, .8, -.3, k); mix3(T, RX, -.42, -.18, .2, k); mix3(T, RDX, -.8, .1, .4, k);
  }
  inject(T, p) {
    const k = bell(p, .0, .2, .85, 1), jab = kf(p, [0, 0, .26, 0, .38, 1, .72, 1, .85, 0]);
    this.stance(T, .17, .16, -.17, -.12, .84, .15, -.4); T[HOL] = bell(p, .0, .14, .86, 1); T[INJ] = bell(p, .1, .2, .8, .92);
    T[HW] = -.1; chest(T, .1 + .22 * jab, .28 * jab, .06 * jab); head(T, .28 * k, .38 * k, 0);
    s3(T, RX, lerp(-.30, .12, jab), lerp(-.12, -.52, jab), lerp(.34, .27, jab)); s3(T, RPX, -.9, -.4, -.1); s3(T, RDX, lerp(.2, .25, jab), lerp(.6, -1, k), lerp(.6, .1, k)); s3(T, REX, 1, 0, 0);
  }
  flareSwing(T, p) {
    const a = kf(p, [0, .9, .16, 1.25, .5, -.75, .7, -.85, 1, .3]), k = bell(p, 0, .15, .72, 1), th = smooth(.15, .42, p);
    this.stance(T, .17, lerp(.05, .36, th), -.18, -.24, .85 - .05 * k, .15, -.5); T[HP] += .12 * k; T[HZ] = .06 * th * k;
    chest(T, .14 * k + .05, a * .45 * k, 0); head(T, -.1 * k, -a * .3 * k, 0); const b = a * .75;
    mix3(T, LX, sin(b) * .5 + .14, .05, .06 + cos(b) * .52, k); mix3(T, LDX, sin(b) * .55, .72, .75, k); mix3(T, LPX, .8, -.8, -.2, k); mix3(T, RX, -.42, -.3, -.12, k); mix3(T, RDX, -.7, -.25, .45, k); T[FLM] = 1 + .5 * k;
  }
  use(T, p, t) {
    const k = bell(p, 0, .22, .8, 1), n = sin(t * 13) * .02 * k;
    this.stance(T, .16, .2, -.16, -.12, .85, .1, -.35); T[HOL] = bell(p, 0, .15, .88, 1); T[HP] += .08 * k; T[HZ] = .04 * k; chest(T, .22 * k + .05, .28 * k, 0); head(T, -.05, -.18 * k, 0);
    mix3(T, RX, -.12 + n, -.12 + n, .56, k); mix3(T, RDX, .1, .1, 1, k); mix3(T, RPX, -.7, -.9, -.1, k);
  }
  dead(T, et, t) {
    const a = smooth(0, .42, et), b = smooth(.5, 1.05, et), st = kf(et, [.95, 0, 1.06, 1, 1.25, 0]); T[GL2] = .62 * (1 - smooth(.8, 1.6, et)); T[GL0] = 1 - .9 * smooth(1, 2, et); T[FLM] = 1 - .25 * b;
    hips(T, -.02, kf(et, [0, .86, .42, .5, .55, .48, 1.05, .145]) + .02 * st, kf(et, [0, 0, .42, -.05, 1.05, .02]), kf(et, [0, .05, .42, .05, .55, .1, 1.05, 1.42]), .05, .0);
    chest(T, kf(et, [0, .15, .42, .42, .6, .5, 1.05, .1]), lerp(0, .25, b), 0); head(T, kf(et, [0, .1, .45, .5, 1.05, -.12]), lerp(0, .7, b), 0);
    foot(T, FL, .14, .02 * a + .03 * b, lerp(.05, -.42, a) - .28 * b, lerp(0, 1.35, a), .15); foot(T, FR, -.15, .02 * a + .03 * b, lerp(-.1, -.46, a) - .32 * b, lerp(0, 1.4, a), -.25);
    T[MSL] = b; T[MSR] = b; handL(T, lerp(.36, .42, b), lerp(lerp(.36, .02, a), .07, b), lerp(.15, 1.0, b), .8, lerp(-.5, .6, b), -.3, lerp(.25, .75, b), lerp(1, .06, b), lerp(.1, .6, b));
    handR(T, lerp(-.32, -.5, b), lerp(-.42, .1, b), lerp(.12, .55, b), -.8, lerp(-.2, .7, b), -.4, lerp(-.4, -.75, b), lerp(-.35, 0, b), lerp(.8, .6, b)); s3(T, REX, lerp(.2, .7, b), lerp(-1, 0, b), .6 * b);
  }
  solve(dt, t, e, sim) {
    const M = this.M, P = this.cur; solveHuman(this, P);
    // blade in hand or holstered on the back
    M[TOOL].copy(M[HAR]); const ho = P[HOL];
    if (ho > .001) { v1.set(-.27, .46, -.47); v2.set(.55, -.82, -.1).normalize(); basis(mt1, v1, v3.set(-v2.y, v2.x, 0).normalize().negate(), v2); mt1.premultiply(M[CHE]); mt1.decompose(v1, qa, v3); mt2.copy(M[TOOL]).decompose(v2, qb, v3); M[TOOL].compose(v2.lerp(v1, ho), qb.slerp(qa, ho), sOne); }
    const ij = P[INJ]; v1.setFromMatrixPosition(M[HAR]); v2.setFromMatrixColumn(M[HAR], 2).negate(); v3.setFromMatrixColumn(M[HAR], 0); basis(M[INJB], v1.addScaledVector(v2, -.09), v2, v3, ij + 1e-4, ij + 1e-4, ij + 1e-4);
    // power cable pack -> motor
    v1.set(-.15, -.05, -.24).applyMatrix4(M[CHE]); v2.set(0, .1, .02).applyMatrix4(M[TOOL]); vA.addVectors(v1, v2).multiplyScalar(.5); vA.y -= max(.04, .30 - v1.distanceTo(v2) * .28); vA.x -= .1; vP.set(1, 0, 0); vT.copy(v2);
    link(M[CAB1], v1, vA, vP); link(M[CAB2], vA, vT, vP);
    // flare stick
    M[FLARE].copy(M[HAL]); globalRot(this, P, FLA1); if (P[TUM] || P[SPIN]) { M[CAB1].premultiply(mt1); M[CAB2].premultiply(mt1); M[INJB].premultiply(mt1); }
    this.group.updateMatrixWorld(true); const W = this.group.matrixWorld;
    // flame: rises in world space, trailing behind the motion of the flare head
    v1.set(0, .31, 0).applyMatrix4(M[FLARE]); this.flarePos.copy(v1).applyMatrix4(W);
    if (this.lp.x > 1e8 || this.lp.distanceToSquared(this.flarePos) > 4) { this.lp.copy(this.flarePos); this.fv.set(0, 0, 0); }
    if (dt > 0) { v2.subVectors(this.flarePos, this.lp).multiplyScalar(1 / dt); this.fv.lerp(v2, 1 - Math.exp(-12 * dt)); } this.lp.copy(this.flarePos);
    const up = (e.upg?.flare | 0), bo = e.flareBoost || 0, s0 = (1 + up * .16 + bo * .55) * P[FLM];
    const f1 = 1 + .16 * sin(t * 23) * sin(t * 13.7) + .1 * sin(t * 41), f2 = 1 + .14 * sin(t * 29 + 1);
    v2.copy(this.fv).multiplyScalar(-.16); v2.y = 1 + clamp(v2.y, -.5, .5); v2.x += .13 * sin(t * 11.3) + .06 * sin(t * 27); v2.z += .13 * sin(t * 9.1 + 2); const c = cos(this.face), s = sin(this.face); v3.set(v2.x * c - v2.z * s, v2.y, v2.x * s + v2.z * c).normalize(); v4.set(0, 0, 1);
    basis(M[FLA1], v1, v3, v4, s0 * (.96 + .08 * f2), s0 * f1 * 1.05, s0 * (.96 + .08 * f2)); v1.x += (CAM_V.x * c - CAM_V.z * s) * .07 * s0; v1.y += CAM_V.y * .05 * s0; v1.z += (CAM_V.x * s + CAM_V.z * c) * .07 * s0; basis(M[FLA2], v1, v3, v4, s0, s0 * f2, s0);
    this.flarePos.addScaledVector(v2.set(v3.x * c + v3.z * s, v3.y, -v3.x * s + v3.z * c), .07 * s0);
    this.b0.set(0, 0, .3).applyMatrix4(M[TOOL]).applyMatrix4(W); this.b1.set(0, 0, this.bladeL).applyMatrix4(M[TOOL]).applyMatrix4(W);
    this.glow.value.set(P[GL0], 1 + bo * .4, P[GL2] * (1 + .12 * this.ub), .5 + .5 * sin(t * 3));
  }
}
const foot5 = (T, i, x, y, z, p, w, k) => { T[i] = lerp(T[i], x, k); T[i + 1] = lerp(T[i + 1], y, k); T[i + 2] = lerp(T[i + 2], z, k); T[i + 3] = lerp(T[i + 3], p, k); T[i + 4] = lerp(T[i + 4], w, k); };

// ============================================================ SUBJECT: reanimated lab subject
const JAWB = 16, FLF = 17, FLB = 18, NSUBJ = 19;
const D_SUBJ = { hw: .095, hy: .02, th: .42, sh: .41, ah: .07, ball: .11, heel: .05, hipUp: .07, belly: .15, ny: .30, nz: .05, sw: .205, sy: .265, la1: .28, la2: .27, ra1: .38, ra2: .42, claw: true };
const SUBJ_KEYS = ['subject0', 'subject1', 'subject2', 'subject3'], RIM_COLD = { color: 0x9db8e8, strength: .5, power: 2.1 };
const SICK = [.80, 1.75, .10], EYE_Y = [2.2, 1.7, .3];
function subjectGeo(v) {
  const g = new SkinBuilder(); g.dirt = .28;
  const skin = [0xb0b0a0, 0xa9aca4, 0xb4a79a, 0xa2ab98][v], dk = [0x7a7266, 0x6a6e6a, 0x7d6258, 0x6a7260][v], bone = 0xc2b69a, gown = [0x8d9a8c, 0x9a9c96, 0x5d6a68, 0x8d8a70][v], gownD = [0x5f6b5f, 0x65696a, 0x3e4a4a, 0x5f5d4a][v], raw = 0x6a2f2c;
  // pelvis + spine
  g.on(HIP).loft([[-.12, .08, .08], [-.04, .145, .11], [.05, .14, .105], [.12, .11, .09]], { color: v === 0 ? gown : gownD, seg: 8 });
  g.on(BEL).loft([[-.06, .115, .09], [.06, .10, .078], [.2, .135, .1]], { color: v === 0 || v === 1 ? gown : skin, seg: 8 });
  // ribcage, torn open over glowing tissue
  g.on(CHE).loft([[-.06, .12, .10], [.06, .165, .125], [.18, .185, .13], [.265, .16, .115], [.32, .08, .08]], { color: v === 2 ? skin : gown, seg: 10, pw: 2.2 });
  g.blob([.05, .1, .085], [.10, .125, .075], { color: raw }); g.blob([.05, .10, .115], [.062, .088, .06], { glow: SICK, ch: 1 });
  for (let i = 0; i < 3; i++) g.tube([-.06, .035 + i * .065, .14], [.15, .02 + i * .07, .12], .016, .012, 4, { color: bone });
  // hunch: shoulder blades, vertebrae
  for (let i = 0; i < 4; i++) g.spike([0, .0 + i * .085, -.10 - (i === 2 ? .02 : 0)], [0, .35, -1], .10 + (v === 2 ? .06 : 0), .035, { color: i % 2 ? dk : bone });
  g.blob([.045, .17, -.115], [.05, .085, .03], { glow: SICK, ch: 1 }); g.blob([.045, .17, -.105], [.075, .11, .03], { color: raw });
  g.blob([-.13, .24, -.06], [.12, .11, .11], { color: dk }); g.blob([-.19, .29, -.03], [.085, .08, .085], { color: v === 1 ? gownD : skin });
  if (v === 1) { g.loft([[-.1, .175, .135], [.12, .2, .145], [.24, .19, .135]], { color: 0xa3a49c, seg: 8, pw: 2.4 }); g.blob([.05, .1, .11], [.08, .11, .06], { color: raw }); g.blob([.05, .1, .135], [.055, .08, .05], { glow: SICK, ch: 1 }); g.box(.09, .05, .02, { color: 0x3b5a6a, pos: [-.09, .17, .15] }); }
  if (v === 2) { g.blob([-.1, .3, -.12], [.15, .14, .14], { color: 0x7a5148 }); g.blob([-.13, .38, -.13], .07, { glow: SICK, ch: 1 }); g.blob([-.02, .33, -.2], .055, { glow: SICK, ch: 1 }); }
  if (v === 3) { g.loft([[-.02, .175, .135], [.03, .185, .14]], { color: 0x4a3a28, seg: 8 }); g.box(.05, .3, .03, { color: 0x4a3a28, pos: [-.09, .13, .125], rot: [0, 0, .5] }); g.torus(.1, .025, 5, 10, { color: 0x6d6a60, pos: [0, .31, .03], rot: [PI / 2 - .2, 0, 0] }); }
  // head: gaunt skull, thrust forward
  const hz = .06; g.on(HEAD).tube([0, -.05, -.03], [0, .07, .02], .055, .05, 6, { color: skin });
  g.loft([[.02, .07, .08, 0, hz + .02], [.09, .105, .125, 0, hz], [.17, .118, .14, 0, hz - .01], [.24, .09, .11, 0, hz - .02], [.27, .03, .05, 0, hz - .02]], { color: skin, seg: 9 });
  g.box(.17, .035, .05, { color: dk, pos: [0, .165, hz + .115], rot: [.15, 0, 0] });
  g.blob([.052, .135, hz + .10], [.042, .038, .045], { glow: EYE_Y, ch: 0, ws: 6, hs: 5 }); g.blob([-.052, .135, hz + .10], v === 2 ? [.055, .05, .055] : [.042, .038, .045], { glow: v === 2 ? SICK : EYE_Y, ch: 0, ws: 6, hs: 5 });
  g.box(.09, .05, .06, { color: 0x1a0f0e, pos: [0, .045, hz + .09] });
  if (v === 0) g.loft([[.15, .122, .14, 0, hz - .035], [.23, .1, .115, 0, hz - .04], [.285, .04, .05, 0, hz - .05]], { color: 0x2c2723, seg: 8 });
  if (v === 1) { g.blob([-.07, .22, hz - .02], [.1, .085, .1], { color: 0x7a5148 }); g.blob([-.1, .27, hz], .05, { glow: SICK, ch: 1 }); }
  if (v === 3) { g.box(.235, .05, .27, { color: 0xa29a80, pos: [0, .2, hz - .01], rot: [0, 0, .12] }); g.box(.1, .06, .12, { color: 0xa29a80, pos: [-.075, .14, hz + .06] }); }
  g.on(JAWB).loftZ([[-.03, .05, .03, 0, -.01], [.05, .06, .032, 0, -.015], [.11, .04, .022, 0, -.01]], { color: dk, seg: 6 }); g.box(.08, .03, .015, { color: bone, pos: [0, .02, .095] });
  // thin arm
  const slv = v === 2 ? skin : gown;
  g.on(UAL).limb(.28, [[-.1, .05, .05], [.05, .07, .07], [.4, .06, .06], [1, .042, .045]], { color: slv, seg: 7 }); g.on(FAL).limb(.27, [[-.05, .046, .046], [.25, .052, .052], [1, .034, .038]], { color: v === 1 ? slv : skin, seg: 7 });
  g.on(HAL).blob([0, -.04, 0], [.048, .06, .035], { color: skin }); for (let i = -1; i < 2; i++) g.spike([i * .028, -.07, 0], [i * .25, -1, .25], .13, .02, { color: dk });
  // mutated arm: swollen, too long, bony growths, claws
  g.on(UAR).limb(.38, [[-.12, .07, .07], [.02, .105, .105], [.35, .092, .098], [.7, .078, .08], [1.05, .08, .08]], { color: v === 1 ? gown : skin, seg: 8 });
  g.on(FAR).limb(.42, [[-.08, .07, .075], [.12, .095, .1], [.45, .118, .125], [.8, .105, .11], [1.02, .08, .08]], { color: skin, seg: 8 }); g.limb(.42, [[.5, .122, .128], [.68, .128, .134], [.9, .11, .115]], { color: dk, seg: 8 });
  g.spike([0, .02, -.05], [0, .55, -1], .26, .05, { color: bone }); g.spike([-.07, -.12, -.06], [-.6, .3, -1], .22, .045, { color: bone }); g.spike([-.05, -.24, -.08], [-.5, .1, -1], .18, .04, { color: bone });
  g.blob([.03, -.22, .10], [.045, .1, .04], { glow: SICK, ch: 1 });
  g.on(HAR).blob([0, -.05, 0], [.095, .10, .075], { color: dk }); for (let i = -1; i < 3; i++) g.spike([(i - .5) * .055, -.1, .01], [(i - .5) * .28, -1, .35], .26 - abs(i - .5) * .04, .036, { color: bone });
  // legs
  const tr = v === 0 ? skin : v === 3 ? gown : v === 1 ? 0x4b5258 : gownD;
  for (const [t, s, f, sd] of [[THL, SHL, FTL, 1], [THR, SHR, FTR, -1]]) {
    g.on(t).limb(.42, [[-.05, .07, .07], [.08, .092, .095], [.5, .075, .08], [1, .055, .06]], { color: tr, seg: 7 });
    g.on(s).limb(.41, [[-.04, .058, .064], [.25, .062, .072, 0, -.012], [.6, .05, .056]], { color: v === 2 && sd > 0 ? skin : tr, seg: 7 }); g.limb(.41, [[.5, .046, .05], [1.04, .038, .042]], { color: skin, seg: 7 });
    g.on(f).loftZ([[-.07, .035, .04, 0, -.03], [.02, .045, .05, 0, -.025], [.12, .052, .028, 0, -.045], [.17, .035, .018, 0, -.055]], { color: v === 1 ? 0x2a2a2a : dk, seg: 7 });
  }
  // cloth
  if (v < 2) {
    const c = v ? 0xa3a49c : gown, L = v ? .5 : .42;
    for (const [b, z] of [[FLF, 1], [FLB, -1]]) { if (v && b === FLF) { g.on(b).box(.09, L, .03, { color: c, pos: [.12, -L / 2, 0] }); g.box(.1, L * .8, .03, { color: gownD, pos: [-.12, -L * .4, 0] }); continue; } g.on(b).loft([[.04, .15, .03], [-L * .5, .175, .035], [-L * .8, .17, .028]], { color: c, seg: 8, pw: 3 }); for (let i = 0; i < 4; i++) g.spike([-.12 + i * .08, -L * .78, 0], [0, -1, 0], .1 + (i * 37 % 5) * .022, .045, { color: gownD }); }
  } else if (v === 3) for (const b of [FLF, FLB]) { g.on(b); g.box(.045, .34, .02, { color: 0x4a3a28, pos: [.06, -.17, 0] }); g.box(.045, .24, .02, { color: 0x4a3a28, pos: [-.09, -.12, 0] }); }
  return g.build();
}
const TINTS = [0xffffff, 0xe6ecff, 0xffeedd, 0xe4f0dc, 0xf6e6e6];
class Subject extends Model {
  constructor(cache, e) {
    const v = (e.variant | 0) % 4; super(SUBJ_KEYS[v], NSUBJ, cache.get(SUBJ_KEYS[v], () => subjectGeo(v)), { rim: RIM_COLD, fill: .08, R: 1.55, cy: .95, D: D_SUBJ });
  }
  acquire(e) { this.sc = .97 + this.s1 * .1; this.mir = this.s2 > .5 ? -1 : 1; this.group.scale.set(this.sc * this.mir, this.sc, this.sc); this.mat.color.set(TINTS[(this.s1 * 5) | 0]); }
  update(dt, t, e, sim) {
    const isNew = this.track(e, dt, 18), T = this.T, st = e.state, p = this.p, ss = this.s0; if (this.mir < 0) { if (isNew) this.tx = -this.tx; }
    const dx0 = this.dx; this.dx *= this.mir; this.base(T, e, t + ss); let bd = .09;
    if (st === 'windup') { this.windup(T, p, t); bd = .12; } else if (st === 'swing') { this.swing(T, p); bd = .03; }
    else if (st === 'recover') { this.recover(T, p); bd = .06; } else if (st === 'block' || e.blocking) { this.block(T, t); bd = .07; }
    else if (st === 'stagger') { this.stagger(T, p, e); bd = .045; } else if (st === 'recoil') { this.recoil(T, p, t); bd = .07; }
    this.dx = dx0;
    if (e.flash > 0) { T[CP] -= .25 * e.flash; T[NP] -= .3 * e.flash; }
    if (sim.level && sim.level.floorY) conform(this, T, sim, e);
    this.blend(isNew, bd, dt); this.place(e); this.finish(t + ss, e);
  }
  base(T, e, t) {
    const w = this.w, ph = (e.gait || 0) / (1.12 * this.sc), run = smooth(1.8, 3.2, this.spd), tw = max(0, sin(t * 1.31) * sin(t * .47 + 1) - .55) * 2.2, jit = tw * sin(t * 43), br = sin(t * 2.3);
    T.fill(0); T[GL0] = 1; T[GL1] = .8 + .25 * sin(t * 3.1); T[JAW] = .3 + .15 * sin(t * 1.7) + tw * .3;
    hips(T, .03 * sin(t * .7), .83 + .008 * br, 0, .10, .06, -.05); foot(T, FL, .12, 0, .10, 0, .2); foot(T, FR, -.14, 0, -.08, 0, -.5);
    // asymmetric shamble: the right leg drags, the body lurches onto the left
    const c = walkLegs(T, this, ph, 1.12, lerp(.62, .5, run), .10, .09, w, { bob: .03, drop: .02, hw: .2, hr: .10, sway: .045, heel: .6, liftR: .35, offR: .06, liftL: 1.2 });
    const s1 = sin(TAU * ph), lur = sin(TAU * ph + .9);
    chest(T, .50 + .02 * br + .08 * w * lur + .1 * run + jit * .05, .10 + c * .22 * w + .06 * sin(t * .8) + jit * .08, -.10 + .10 * w * s1);
    head(T, -.60 + .1 * w * -lur + jit * .1, .3 * noise1(t * .8, 2) * (1 - w * .6) - c * .1 * w + jit * .25, .18 + .1 * sin(t * .9) + jit * .3);
    handL(T, .22 + .02 * s1 * w, -.40 + .02 * br, .20 + w * (.12 - .12 * c), .5, -.2, -1, .05, -1, .35 + .2 * w);
    handR(T, -.30, -.62 + .02 * br + .02 * w * s1, .24 + w * (.02 + .14 * c), -.7, .1, -1, -.05, -1, .25);
  }
  stance(T, lx, lz, rx, rz, y) { const k = 1 - smooth(.8, 2, this.spd); foot5(T, FL, lx, 0, lz, 0, .15, k); foot5(T, FR, rx, 0, rz, 0, -.4, k); T[HY] = lerp(T[HY], y, k); }
  windup(T, p, t) {
    const k = smooth(0, .55, p), tr = smooth(.5, 1, p) * sin(t * 55) * .018;
    this.stance(T, .17, .26, -.19, -.24, .80); T[HX] = -.05 * k; T[HZ] = -.08 * k; hipsR(T, -.02, -.4 * k, .06);
    chest(T, lerp(.5, .02, k), -.75 * k, .28 * k); head(T, lerp(-.4, -.08, k), .85 * k, -.1);
    handR(T, lerp(-.3, -.46, k) + tr, lerp(-.6, .56, k) + tr, lerp(.2, -.34, k), -1, -.1, -.35, lerp(0, -.35, k), lerp(-1, .75, k), lerp(.3, -.45, k));
    handL(T, .26, lerp(-.38, -.10, k), .34, .6, -.6, -.5, .1, -.2, 1); T[JAW] = .3 + .7 * k; T[GL1] = .9 + 1.2 * k; T[GL0] = 1 + .5 * k;
  }
  swing(T, p) {
    const u = smooth(0, .8, p); this.stance(T, .17, lerp(.26, .16, u), -.17, lerp(-.24, .30, u), .76); T[HZ] = .10 * u; hipsR(T, .12, lerp(-.4, .35, u), 0);
    chest(T, lerp(.05, .62, u), lerp(-.75, .7, u), lerp(.28, -.1, u)); head(T, -.35, lerp(.8, -.5, u), 0);
    handR(T, kf(p, [0, -.46, .4, -.42, .85, .30]), kf(p, [0, .56, .4, .12, .85, -.42]), kf(p, [0, -.34, .4, .70, .85, .58]), -.8, .2, -.3, lerp(-.35, .45, u), lerp(.6, -.55, u), lerp(-.4, .7, u));
    handL(T, .30, -.25, -.12, .6, 0, -1, .3, -1, -.3); T[JAW] = 1; T[GL1] = 1.8; T[GL0] = 1.4;
  }
  recover(T, p) {
    const k = 1 - smooth(.25, .95, p), d = 1 - smooth(0, .5, p) * .4; this.stance(T, .17, lerp(.1, .16, k), -.17, lerp(-.08, .3, k), .80 - .04 * k);
    T[HP] += .06 * k; T[HW] = .3 * k; T[CP] = lerp(T[CP], .72 * d + .1, k); T[CW] = lerp(T[CW], .55, k); T[NP] = lerp(T[NP], -.1, k); T[NW] *= 1 - k; mix3(T, RX, .12, -.68, .42, k); mix3(T, RDX, .2, -1, .3, k); T[GL1] = lerp(T[GL1], .5, k);
  }
  block(T, t) {
    this.stance(T, .17, .16, -.18, -.14, .78); chest(T, .30, 0, 0); head(T, .02, 0, 0); const j = .008 * sin(t * 31);
    handL(T, -.13, .16 + j, .33, .7, -1, .1, -.45, 1, .1); handR(T, .15, .20 - j, .42, -.8, -.9, .1, .5, 1, .05); T[JAW] = .1; T[GL1] = .5;
  }
  stagger(T, p) {
    const k = bell(p, -.01, .1, .4, 1), s = this.s1 > .5 ? 1 : -1; this.stance(T, .18, .12, -.18, -.26, .80); T[HZ] -= .08 * k;
    T[HP] -= .22 * k; T[CP] -= .75 * k; T[CW] += .45 * k * s; T[CR] += .2 * k * s; T[NP] -= .25 * k; T[NR] += .4 * k; mix3(T, LX, .48, -.05, -.06, k); mix3(T, LDX, 1, .3, .2, k); mix3(T, RX, -.62, -.10, .12, k); mix3(T, RDX, -1, .2, .4, k); T[JAW] = lerp(T[JAW], 1, k);
  }
  recoil(T, p, t) {
    const k = bell(p, -.01, .15, .8, 1), j = .02 * sin(t * 37); T[HP] -= .16 * k; T[CP] = lerp(T[CP], -.02, k); T[CW] = lerp(T[CW], -.35, k); T[CR] += .1 * k; T[NP] = lerp(T[NP], .1, k); T[NW] = lerp(T[NW], -.55, k);
    mix3(T, RX, .04, .22 + j, .40, k); mix3(T, RDX, .7, .7, .1, k); mix3(T, RPX, -.9, -.6, .1, k); mix3(T, LX, .22, .28 - j, .36, k); mix3(T, LDX, -.1, 1, .3, k); mix3(T, LPX, .9, -.7, 0, k); T[JAW] = lerp(T[JAW], .9, k);
  }
  finish(t, e) {
    const M = this.M, P = this.cur; solveHuman(this, P);
    eul(qa, P[JAW] * .55, 0, 0); mt1.compose(v1.set(0, .03, .05), qa, sOne); M[JAWB].multiplyMatrices(M[HEAD], mt1);
    // gown flaps hang from the hips and are pushed by the thighs
    const a = M[THL].elements, b = M[THR].elements, fa = Math.atan2(-a[6], a[5]), fb = Math.atan2(-b[6], b[5]), w = .05 * sin(t * 3.1) + .06 * this.w * sin(TAU * (e.gait || 0) * 1.8), hp = P[HP];
    clothBone(M[FLF], M[HIP], .105, max(fa, fb, 0) + .10 + w * .5); clothBone(M[FLB], M[HIP], -.10, min(fa, fb, 0) - .08 + w * .5 - this.w * .1);
    globalRot(this, P, this.nb); this.glow.value.set(P[GL0], P[GL1], 1, 1);
  }
}
const hipsR = (T, p, w, r) => { T[HP] = p; T[HW] = w; T[HR] = r; };
/** cloth/chain plate hanging down from the hip front/back; `a` = forward swing angle from vertical in model space */
function clothBone(M, H, z, a) { vA.set(0, -.02, z).applyMatrix4(H); const e = H.elements; v7.set(e[8], 0, e[10]).normalize(); v4.set(-v7.x * sin(a), cos(a), -v7.z * sin(a)); basis(M, vA, v4, v7); }

// ============================================================ VERMIN: rat-like predator
const VERM_KEYS = ['vermin0', 'vermin1'], NV = 29;
const BX = 0, BY = 1, BZ = 2, BP = 3, BW = 4, BR = 5, FLX = 6, BND = 7, VHP = 8, VHW = 9, VJ = 10, TLF = 11, TAM = 12, STR = 13, VG0 = 14, VG1 = 15, VF = 16, VHR = 28;
const EYE_R = [2.9, .30, .03];
function verminGeo(v) {
  const g = new SkinBuilder(); g.dirt = .3; const flesh = v ? 0x9a8f86 : 0xa88a80, fur = v ? 0x4a443e : 0x3c3430, dk = 0x6b4a42, bone = 0xcbbf9f;
  // hips / rump (bone origin at the spine, geometry runs backwards)
  g.on(0).loftZ([[-.27, .05, .05, 0, -.02], [-.22, .10, .10, 0, -.03], [-.11, .14, .145, 0, -.03], [.0, .125, .13, 0, -.01], [.07, .10, .10, 0, 0]], { color: flesh, seg: 9 });
  g.loftZ([[-.17, .09, .055, 0, .065], [-.05, .115, .065, 0, .075], [.06, .10, .055, 0, .06]], { color: fur, seg: 8 });
  g.on(1).loftZ([[-.10, .105, .11, 0, -.005], [0, .12, .125, 0, 0], [.10, .115, .12, 0, -.005]], { color: v ? fur : flesh, seg: 9 });
  g.on(2).loftZ([[-.06, .11, .115, 0, 0], [.06, .145, .15, 0, -.005], [.16, .125, .13, 0, .0], [.24, .08, .085, 0, .02]], { color: fur, seg: 9 }); g.loftZ([[.02, .11, .07, 0, -.09], [.14, .10, .06, 0, -.08], [.2, .06, .04, 0, -.05]], { color: flesh, seg: 8 });
  g.blob([.085, .06, .06], [.06, .055, .07], { color: flesh }); g.blob([-.03, .115, .1], [.05, .035, .06], { glow: [1.8, .22, .04], ch: 1, ws: 6, hs: 4 });
  // dorsal spines
  for (const [b, z, y, l] of [[2, .12, .11, .17], [2, .0, .13, .24], [1, .02, .11, .27], [0, .0, .12, .24], [0, -.10, .10, .20], [0, -.18, .06, .13]]) { g.on(b).spike([0, y, z], [0, 1, -.75], l, .034, { color: 0x4a3a34, topColor: bone }); if (v) g.spike([.05, y - .02, z - .03], [.5, 1, -.7], l * .7, .026, { color: 0x4a3a34, topColor: bone }); }
  // head: long skull, heavy jaws, incisors
  g.on(3).loftZ([[-.05, .075, .08, 0, .01], [.03, .10, .10, 0, .02], [.12, .085, .075, 0, .015], [.22, .058, .05, 0, -.005], [.29, .035, .034, 0, -.01]], { color: flesh, seg: 8, pw: 2.3 });
  g.loftZ([[-.05, .07, .05, 0, .06], [.04, .085, .05, 0, .07], [.12, .05, .025, 0, .068]], { color: fur, seg: 7 });
  for (const s of [1, -1]) { g.loft([[-.02, .03, .02], [.05, .055, .02], [.10, .03, .012]], { color: dk, seg: 6, pos: [s * .085, .09, -.01], rot: [-.5, 0, s * -.6] }); g.blob([s * .072, .062, .095], [.042, .042, .048], { glow: EYE_R, ch: 0, ws: 6, hs: 5 }); g.spike([s * .02, -.035, .27], [0, -1, .15], .11, .02, { color: bone }); for (let i = 0; i < 3; i++) g.spike([s * .05, -.03, .20 - i * .05], [0, -1, .1], .05, .014, { color: bone }); }
  g.blob([0, .0, .295], .028, { color: 0x3a1c1a });
  g.on(4).loftZ([[-.03, .06, .04, 0, -.01], [.10, .058, .035, 0, -.015], [.21, .03, .022, 0, -.008]], { color: dk, seg: 7 }); g.blob([0, .012, .1], [.04, .016, .09], { color: 0x7a1f1c });
  for (const s of [1, -1]) { g.spike([s * .017, 0, .2], [0, 1, .3], .09, .018, { color: bone }); for (let i = 0; i < 2; i++) g.spike([s * .042, .01, .15 - i * .05], [0, 1, .1], .045, .013, { color: bone }); }
  // segmented tail
  for (let i = 0; i < 4; i++) { const r = .042 - i * .0085, r2 = .042 - (i + 1) * .0085; g.on(5 + i).loftZ([[-.155, r2, r2], [-.10, r * .92, r * .92], [-.07, r * .74, r * .74], [-.03, r, r], [.01, r * .8, r * .8]], { color: i % 2 ? 0x8f6a62 : 0xa5807a, seg: 6 }); if (i === 3) for (const s of [-1, 1]) g.spike([0, 0, -.13], [s * .7, .3, -1], .10, .018, { color: bone }); }
  // legs
  for (let k = 0; k < 4; k++) {
    const hind = k > 1, u = 9 + k * 2, l1 = hind ? .17 : .15, l2 = hind ? .18 : .15;
    g.on(u).limb(l1, hind ? [[-.15, .05, .06], [.1, .062, .092], [.5, .055, .08], [1, .034, .04]] : [[-.1, .04, .05], [.2, .05, .065], [1, .03, .034]], { color: hind ? flesh : fur, seg: 7 });
    g.on(u + 1).limb(l2, [[-.05, .032, .034], [.4, .026, .03], [.95, .022, .024]], { color: flesh, seg: 6 }); g.box(.06, .028, .10, { color: dk, pos: [0, -l2 + .012, .03] }); for (const s of [-1, 0, 1]) g.spike([s * .02, -l2 + .012, .07], [s * .25, -.3, 1], .055, .012, { color: bone });
  }
  return g.build();
}
const VPH = [0.5, .62, 0, .12], VX = [.105, -.105, .115, -.115], VZ = [.24, .24, -.22, -.22], VLP = [.0, .5, .5, .0];
class Vermin extends Model {
  constructor(cache, e) { const v = (e.variant | 0) % 2; super(VERM_KEYS[v], 17, cache.get(VERM_KEYS[v], () => verminGeo(v)), { rim: RIM_COLD, fill: .10, R: 1.1, cy: .35, nPose: NV, wrap: [BP, BW, BR] }); this.tl = 0; }
  acquire() { this.sc = .95 + this.s1 * .13; this.group.scale.setScalar(this.sc); this.mat.color.set(TINTS[(this.s2 * 5) | 0]); this.tYaw = 0; }
  update(dt, t, e, sim) {
    const isNew = this.track(e, dt, 22), T = this.T, st = e.state, p = this.p, tt = t + this.s0; this.base(T, e, tt); let bd = .07;
    if (st === 'dart') { this.dart(T, p); bd = .045; } else if (st === 'bite') { this.bite(T, p, tt); bd = .04; } else if (st === 'stagger') { this.stag(T, p, tt); bd = .04; } else if (st === 'recoil') { this.recoil(T, p, tt); bd = .05; }
    if (e.flash > 0) { T[BY] += .05 * e.flash; T[FLX] += .4 * e.flash; }
    if (sim.level && sim.level.floorY) { let a = 0, b = 0; for (let k = 0; k < 4; k++) { const i = VF + k * 3, h = this.floorAt(sim, e, T[i], T[i + 2]); T[i + 1] += h; k < 2 ? a += h * .5 : b += h * .5; } T[BY] += (a + b) * .5; T[BP] -= Math.atan2(a - b, .5); }
    this.tYaw = damp(this.tYaw, clamp(this.turn * .12, -.8, .8), 8, dt); this.blend(isNew, bd, dt); this.place(e); this.solve(tt);
  }
  base(T, e, t) {
    const w = this.w, run = smooth(1.6, 3.6, this.spd), L = lerp(.72, 1.05, run) * 1, ph = (e.gait || 0) / (.9 * this.sc), cy = cos(TAU * ph), sy = sin(TAU * ph), sn = noise1(t * 1.3, 4);
    T.fill(0); T[STR] = 1; T[VG0] = 1; T[VG1] = .7 + .3 * sin(t * 4);
    T[BY] = lerp(.255 + .008 * sin(t * 3), .265 + .035 * run * sin(TAU * ph + .6), w); T[BP] = lerp(-.05, .12 * run * sy, w); T[FLX] = lerp(.32, lerp(.2, .16 + .34 * cy, run), w); T[STR] = 1 + w * run * .10 * -cy;
    T[BND] = this.turn * .06 * w; T[BR] = -this.turn * .03 * w; T[VHP] = lerp(.30 + .22 * sn, .06 - .2 * run * cy * .5, w); T[VHW] = lerp(.6 * noise1(t * .9, 9), this.turn * .06, w); T[VJ] = lerp(.12 + .1 * max(0, sin(t * 7) * sn), .22 + .1 * sy, w);
    T[TLF] = lerp(.18, .30 + .15 * run * sy, w); T[TAM] = lerp(.30, .26, w);
    for (let k = 0; k < 4; k++) { const i = VF + k * 3; gait(ph + lerp(VLP[k], VPH[k], run), .9, lerp(.58, .36, run), lerp(.07, .13, run)); T[i] = lerp(VX[k] * 1.15, VX[k] + this.dx * gz, w); T[i + 1] = gy * w; T[i + 2] = VZ[k] + (k < 2 ? .02 : .06) + w * this.dz * gz * (L / 1.05); }
  }
  dart(T, p) {
    const k = bell(p, -.01, .22, .75, 1.05), air = sin(PI * clamp(p, 0, 1)); T[BY] = .24 + .13 * air; T[BP] = lerp(-.22, .16, p); T[FLX] = -.12 * k; T[STR] = 1 + .34 * k; T[VHP] = -.12; T[VHW] = 0; T[VJ] = .95; T[TLF] = .1; T[TAM] = .1; T[VHR] = .06; T[VG0] = 1.7; T[VG1] = 1.8;
    for (let q = 0; q < 4; q++) { const i = VF + q * 3; T[i] = VX[q] * .95; T[i + 1] = q < 2 ? .10 + .12 * air : .04 + .10 * air; T[i + 2] = q < 2 ? .48 : -.56; }
  }
  bite(T, p, t) {
    const up = bell(p, -.01, .22, .3, .5), sn = bell(p, .32, .5, .7, 1); T[BY] = .27 + .05 * up; T[BP] = -.42 * up + .1 * sn; T[FLX] = .3 * up; T[STR] = 1 + .14 * sn; T[VHP] = -.3 * up + .12 * sn; T[VHW] = .3 * sin(t * 38) * sn; T[VJ] = lerp(1.0, .05, smooth(.36, .5, p)); T[VHR] = .08 * sn; T[TLF] = .5; T[TAM] = .5; T[VG0] = 1.5;
    for (let q = 0; q < 4; q++) { const i = VF + q * 3; T[i] = VX[q] * 1.25; T[i + 1] = q < 2 ? .16 * up : 0; T[i + 2] = VZ[q] + (q < 2 ? .10 : -.02); }
  }
  stag(T, p, t) {
    const k = bell(p, -.01, .15, .5, 1), s = this.s1 > .5 ? 1 : -1; T[BR] = s * 1.25 * k; T[BY] = lerp(.25, .19, k); T[FLX] = lerp(.3, .6, k); T[BND] = .4 * s * k; T[VHP] = -.35 * k; T[VJ] = .8 * k; T[TAM] = .8; T[TLF] = .4;
    for (let q = 0; q < 4; q++) { const i = VF + q * 3; T[i] = lerp(VX[q], -s * (.16 + .05 * (q & 1)) * 1.2, k); T[i + 1] = lerp(0, .16 + .06 * sin(t * 26 + q * 2), k); }
  }
  recoil(T, p, t) {
    const k = bell(p, -.01, .12, .8, 1); T[BY] = lerp(T[BY], .20, k); T[BP] = lerp(T[BP], -.18, k); T[FLX] = lerp(T[FLX], .55, k); T[VHP] = lerp(T[VHP], .25, k); T[VHW] = lerp(T[VHW], .5 * sin(t * 9), k); T[VJ] = .85 * k; T[TLF] = -.1; T[TAM] = .7;
    for (let q = 0; q < 4; q++) { const i = VF + q * 3, a = t * 30 + (q === 0 || q === 3 ? 0 : PI); T[i] = lerp(T[i], VX[q] * 1.6, k); T[i + 1] = lerp(T[i + 1], max(0, sin(a)) * .08, k); T[i + 2] = lerp(T[i + 2], VZ[q] + (q < 2 ? .1 : 0) - cos(a) * .07, k); }
  }
  solve(t) {
    const M = this.M, P = this.cur, S = P[STR], th = 1 / Math.sqrt(S);
    eul(qa, P[BP], P[BW], P[BR]); M[1].compose(v1.set(P[BX], P[BY], P[BZ]), qa, v2.set(th, th, S));
    eul(qb, P[FLX], P[BND], 0).premultiply(qa); v1.set(0, 0, .10).applyMatrix4(M[1]); M[2].compose(v1, qb, v2.set(th, th, S));
    eul(qc, -P[FLX], -P[BND], 0).premultiply(qa); v1.set(0, 0, -.09).applyMatrix4(M[1]); M[0].compose(v1, qc, v2.set(th, th, S));
    eul(qd, P[VHP] - P[FLX] * .6, P[VHW] + P[BND], 0).premultiply(qb); v1.set(0, .035, .22 + P[VHR]).applyMatrix4(M[2]); M[3].compose(v1, qd, sOne);
    eul(qa, P[VJ] * .75, 0, 0).premultiply(qd); v1.set(0, -.035, .02).applyMatrix4(M[3]); M[4].compose(v1, qa, sOne);
    // whipping tail: each link lags the previous one
    eul(qa, P[TLF] * .9 + P[FLX] * .6, -this.tYaw, 0).premultiply(qc); v1.set(0, .0, -.25).applyMatrix4(M[0]); for (let i = 0; i < 4; i++) { eul(qb, (i ? -.20 : 0) + .08 * sin(t * 5 - i), P[TAM] * sin(t * (6 + 5 * this.w) - i * 1.05) - this.tYaw * .4, 0); qa.multiply(qb); M[5 + i].compose(v1, qa, sOne); v1.set(0, 0, -.145).applyMatrix4(M[5 + i]); }
    for (let k = 0; k < 4; k++) {
      const hind = k > 1, u = 9 + k * 2, i = VF + k * 3, B = hind ? M[0] : M[2]; vA.set(VX[k] * .9, -.035, hind ? -.13 : .10).applyMatrix4(B); vT.set(P[i], P[i + 1] + .015, P[i + 2]);
      vP.set(VX[k] * 2.5, .2, hind ? 1 : -1).transformDirection(B); ik(M[u], M[u + 1], vA, vT, hind ? .17 : .15, hind ? .18 : .15, vP, hind ? 1 : -1);
    }
    this.glow.value.set(P[VG0], P[VG1], 1, 1);
  }
}

// ============================================================ AMORPH: translucent-looking organism (GPU-displaced sphere, fake refraction of glowing nuclei)
const NUC = 6, AMO_TEAL = [.17, .74, .53], AMO_MAG = [.80, .21, .37], AMO_VERT = `
  uniform float uT,uSeed,uWob; uniform vec3 uSc; uniform vec4 uPod[4]; varying vec3 vLoc; varying vec3 vDir;
  float blobR(vec3 n){
    float d = uWob*( .55*sin(n.x*3.3+uT*1.7+uSeed)*sin(n.y*2.9-uT*1.3)+ .45*sin(n.z*4.1-uT*1.9+uSeed*2.)*sin(n.x*2.3+uT*.9) + .28*sin(n.x*7.1+n.y*5.3+uT*2.6)*sin(n.z*6.3-uT*2.1) );
    float a = atan(n.z,n.x); d += (.20+.14*sin(a*3.+uSeed+uT*.5)+.12*sin(a*5.-uSeed-uT*.7))*smoothstep(.05,-.75,n.y);
    for(int i=0;i<4;i++) d += uPod[i].w*pow(max(dot(n,uPod[i].xyz),0.),9.);
    return 1.+d; }
  vec3 blobP(vec3 n){ vec3 p = n*blobR(n)*uSc; p.y += uSc.y*.70; float f = uSc.y*.05; p.y = p.y<f ? f*exp(p.y/f-1.) : p.y; return p; }`;
class Amorph {
  constructor(cache) {
    this.key = 'amorph'; this.group = new THREE.Group(); this.flash = { value: 0 };
    const pods = [], nuc = []; for (let i = 0; i < 4; i++) pods.push(new THREE.Vector4(0, 1, 0, 0)); for (let i = 0; i < NUC; i++) nuc.push(new THREE.Vector4());
    const U = this.U = { uT: { value: 0 }, uSeed: { value: 0 }, uWob: { value: .1 }, uSc: { value: new V3(1, 1, 1) }, uPod: { value: pods }, uNuc: { value: nuc }, uV: { value: new V3() }, uCol: { value: new V3() }, uGl: { value: 1 } };
    this.mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x2e3436, roughness: .5, metalness: 0 }), { rim: { color: 0x86c8c8, strength: .55, power: 2.0 }, flash: this.flash });
    const base = this.mat.onBeforeCompile, key = this.mat.customProgramCacheKey;
    const vtx = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + AMO_VERT).replace('#include <begin_vertex>', 'vec3 transformed = blobP(position); vLoc = transformed; vDir = position;'); };
    this.mat.onBeforeCompile = (sh) => {
      base(sh); vtx(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `vec3 bn = position, t1 = normalize(abs(bn.y)<.9 ? cross(vec3(0.,1.,0.),bn) : cross(vec3(1.,0.,0.),bn)), t2 = cross(bn,t1); vec3 b0 = blobP(bn);
        vec3 objectNormal = normalize(cross(blobP(normalize(bn+t1*.07))-b0, blobP(normalize(bn+t2*.07))-b0));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vLoc; varying vec3 vDir; uniform vec4 uNuc[${NUC}]; uniform vec3 uV,uCol,uSc; uniform float uGl,uT,uSeed;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float mot = sin(vDir.x*9.+uSeed)*sin(vDir.y*8.-uSeed)*sin(vDir.z*10.); diffuseColor.rgb *= .85+.55*mot; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16,.07,.075), smoothstep(.15,.6,mot)*.7);`)
        .replace('#include <opaque_fragment>', `{ vec3 em = vec3(0.); float R = uSc.x;
          for(int i=0;i<${NUC};i++){ vec3 q = uNuc[i].xyz-vLoc; float al = dot(q,uV); vec3 pe = q-al*uV; float r = uNuc[i].w, d = length(pe), at = exp(min(al,0.)*1.1/R);
            float ring = smoothstep(r,r*.72,d)*mix(.12,1.,smoothstep(r*.30,r*.52,d)); em += uCol*at*(ring*2.6 + .20*exp(-d*d/(r*r*5.))); }
          float s = sin(vDir.x*6.+sin(vDir.y*7.+uT*.6)*1.4+uSeed)+sin(vDir.z*7.+sin(vDir.x*5.-uT*.5)*1.3); float vein = pow(1.-min(abs(s),1.),7.); em += uCol*vein*(.16+.12*sin(uT*3.+vDir.y*6.));
          float th = pow(clamp(1.-abs(dot(normalize(vNormal),vec3(0.,0.,1.))),0.,1.),1.6); em += uCol*th*.10; // thin edges transmit light
          outgoingLight += em*uGl*(1.-clamp(uFlash,0.,1.)*.6); }
          #include <opaque_fragment>`);
    };
    this.mat.customProgramCacheKey = () => key() + 'amorph';
    this.dist = new THREE.MeshDistanceMaterial(); this.dist.onBeforeCompile = (sh) => { vtx(sh); }; this.dist.customProgramCacheKey = () => 'amorphDist';
    const m = this.mesh = new THREE.Mesh(cache.get('amorph', () => { const g = new THREE.IcosahedronGeometry(1, 9); g.deleteAttribute('uv'); g.boundingSphere = new THREE.Sphere(new V3(0, .7, 0), 2.1); return g; }), this.mat);
    m.customDistanceMaterial = this.dist; m.castShadow = m.receiveShadow = true; this.group.add(m); this.nd = []; this.nr = new Float32Array(NUC); for (let i = 0; i < NUC; i++) this.nd.push(new V3()); this.reset(null);
  }
  reset(e) { Model.prototype.reset.call(this, e); this.sy = 1; this.vy = 0; this.lh = 0; this.gl = 1; this.pod = 0; this.str = 0; }
  acquire(e, sim) {
    const r = new RNG((e.seed || 1) * 131 + e.id), th = sim.level && sim.level.def && sim.level.def.theme, mag = th === 'genetics' || th === 'admin'; this.U.uSeed.value = r.next() * 40; const c = mag ? AMO_MAG : AMO_TEAL; this.U.uCol.value.set(c[0], c[1], c[2]);
    this.mat.color.set(mag ? 0x3e2831 : 0x2b3632); this.pd = r.next() * 6; for (let i = 0; i < NUC; i++) { const a = i / NUC * TAU + r.next() * .8, y = i === 0 ? .55 : r.range(-.15, .55), q = Math.sqrt(1 - y * y) * (i === 0 ? .3 : .62); this.nd[i].set(sin(a) * q, y, cos(a) * q); this.nr[i] = i === 0 ? .30 : r.range(.13, .21); }
    if (e.state !== 'idle' && e.gen === 1) { this.sy = .5; this.vy = 4; }
  }
  update(dt, t, e) {
    const isNew = Model.prototype.track.call(this, e, dt, 12), r = e.r || .62, tt = t + this.s0, st = e.state, p = this.p, hop = e.hop || 0; this.fresh = false; this.bt = 1;
    // jelly spring for the vertical scale
    const vh = dt > 0 ? clamp((hop - this.lh) / dt, -8, 8) : 0; let tg = 1 + .045 * sin(tt * 2.6), gl = .85 + .25 * sin(tt * 2.6), wob = .13, pod = .12, str = 0;
    if (this.lh > .06 && hop <= .06) this.vy -= 6; this.lh = hop;
    if (st === 'hop') { tg = 1 + clamp(vh * .07, -.2, .28); pod = .2; str = .12; }
    else if (st === 'squash') { const k = smooth(0, .6, p); tg = lerp(1, .40, k); gl = 1 + 1.6 * k + .5 * k * sin(t * 40); pod = .05; wob = .13 + .05 * k; }
    else if (st === 'leap') { tg = 1.12 + clamp(vh * .06, -.15, .25); pod = .55; str = .42; gl = 1.8; wob = .1; }
    else if (st === 'stagger') { if (isNew) this.vy += 5; wob = .13 + .22 * (1 - p); gl = .5 + sin(t * 50) * .3; }
    else if (st === 'recoil') { tg = .8; str = -.22; wob = .24; gl = .6; pod = -.08; }
    if (e.flash > .8 && !this.hit) { this.vy -= 4; this.hit = true; } if (!(e.flash > .3)) this.hit = false;
    let h = min(dt, .05); while (h > 0) { const d = min(h, .012); this.vy += ((tg - this.sy) * 190 - this.vy * 11) * d; this.sy = clamp(this.sy + this.vy * d, .35, 1.7); h -= d; }
    this.gl = damp(this.gl, gl, 14, dt); this.pod = damp(this.pod, pod, 9, dt); this.str = damp(this.str, str, 12, dt);
    const sx = 1 / Math.sqrt(this.sy), U = this.U, S = U.uSc.value.set(r * 1.02 * sx * (1 - this.str * .3), r * .86 * this.sy, r * 1.02 * sx * (1 + this.str)); U.uT.value = tt; U.uWob.value = damp(U.uWob.value, wob, 12, dt); U.uGl.value = this.gl;
    // pseudopods: two reach forward, two drift around
    const P = U.uPod.value; for (let i = 0; i < 4; i++) { const a = i < 2 ? (i ? .55 : -.5) + .3 * sin(tt * 1.3 + i * 2) : this.pd + i * 2.1 + tt * .35, y = (i < 2 ? .12 : .5) + .3 * sin(tt * 1.7 + i * 1.9), q = Math.sqrt(max(.05, 1 - y * y)); P[i].set(sin(a) * q, y, cos(a) * q, (this.pod + .22 + .16 * sin(tt * 2.1 + i * 2.3)) * (i < 2 ? 1 : .75)); }
    const N = U.uNuc.value; for (let i = 0; i < NUC; i++) { const d = this.nd[i], j = .07; N[i].x = (d.x + j * sin(tt * 1.1 + i * 2)) * S.x; N[i].y = (d.y + j * sin(tt * 1.4 + i)) * S.y + S.y * .70; N[i].z = (d.z + j * cos(tt * .9 + i * 3)) * S.z; }
    for (let i = 0; i < NUC; i++) N[i].w = this.nr[i] * r * (.92 + .12 * sin(tt * 4 + i * 1.7));
    const c = cos(this.face), s = sin(this.face); U.uV.value.set(CAM_V.x * c - CAM_V.z * s, CAM_V.y, CAM_V.x * s + CAM_V.z * c);
    const g = this.group; g.position.set(e.x, (e.y || 0) + hop * (st === 'leap' ? 1.05 : .42) * (r / .62), e.z); g.rotation.y = this.face; this.flash.value = clamp(e.flash || 0, 0, 1) * .85;
  }
  dispose() { this.mat.dispose(); this.dist.dispose(); }
}

// ============================================================ BOSSES
const BOSS_KEYS = ['boss0', 'boss1', 'boss2'], RIM_BOSS = { color: 0xa8b8dc, strength: .42, power: 2.2 };
const kfs = (p, a, b) => smooth(a, b, p);
/** hanging chain / cable end: lags in world space, returns the model-space bone matrix through link() */
class Pend {
  constructor(len) { this.len = len; this.e = new V3(); this.on = false; }
  step(m, M, B, x, y, z, dt, th = 1) {
    const s = sin(m.face), c = cos(m.face), g = m.group.position, k = m.group.scale.x; vA.set(x, y, z).applyMatrix4(B);
    const ax = (vA.x * c + vA.z * s) * k + g.x, ay = vA.y * k + g.y, az = (vA.z * c - vA.x * s) * k + g.z, L = this.len * k, e = this.e;
    if (!this.on || Math.hypot(e.x - ax, e.y - ay, e.z - az) > L * 4) { e.set(ax, ay - L, az); this.on = true; }
    const q = 1 - Math.exp(-9 * dt); e.x += (ax - e.x) * q; e.z += (az - e.z) * q; e.y += (ay - L - e.y) * (1 - Math.exp(-18 * dt)); e.y = max(e.y, g.y + .05);
    let dx = e.x - ax, dy = e.y - ay, dz = e.z - az; const l = max(.001, Math.hypot(dx, dy, dz)), r = L / l; dx *= r; dy *= r; dz *= r; if (l > L) e.set(ax + dx, max(ay + dy, g.y + .05), az + dz);
    dx = (e.x - ax) / k; dy = (e.y - ay) / k; dz = (e.z - az) / k; const n = max(.001, Math.hypot(dx, dy, dz)); v4.set(-(dx * c - dz * s) / n, -dy / n, -(dx * s + dz * c) / n); v7.set(.3, 0, 1); basis(M, vA, v4, v7, th, th, th);
  }
}
const chain = (g, n, len, o) => { for (let i = 0; i < n; i++) g.torus(.052, .019, 4, 7, { ...o, pos: [0, -(i + .5) * len / n, 0], rot: [0, i % 2 ? PI / 2 : 0, 0], scale: [.8, 1.25, 1] }); };

class Boss extends Model {
  acquire() { this.group.scale.setScalar(1); this.pend && this.pend.forEach(p => p.on = false); }
  pose(st, T, p, t, e) {
    switch (st) {
      case 'slamWind': this.slamWind(T, p, t); return p > .85 ? .03 : .14; case 'slam': this.slam(T, p, t); return .03;
      case 'chargeWind': this.chargeWind(T, p, t); return .14; case 'charge': this.charge(T, p, t, e); return .07; case 'stunned': this.stunned(T, p, t); return .16;
      case 'spitWind': this.spitWind(T, p, t); return .14; case 'spit': this.spit(T, p, t); return .04; case 'summonWind': this.summonWind(T, p, t); return .16; case 'summon': this.summon(T, p, t); return .06;
      case 'stagger': this.stagger(T, p, t); return .05; case 'dying': this.dying(T, p, t); return .08;
    } return .16;
  }
  update(dt, t, e, sim) {
    const isNew = this.track(e, dt, e.state === 'dying' ? 0 : 12), T = this.T, tt = t + this.s0; this.base(T, e, tt); const bd = this.pose(e.state, T, this.p, t, e);
    if (e.flash > 0 && e.state !== 'dying') this.flinch(T, e.flash); this.fit(T, sim, e); this.blend(isNew, bd, dt); this.place(e); this.finish(tt, dt, e);
  }
}
// ------------------------------------------------------------ 0 THE WARDEN SUBJECT
const D_WARD = { hw: .25, hy: .04, th: .54, sh: .54, ah: .12, ball: .20, heel: .12, hipUp: .1, belly: .25, ny: .60, nz: .34, sw: .52, sy: .42, la1: .50, la2: .48, ra1: .60, ra2: .60, claw: true };
const W_CH1 = 17, W_CH2 = 18, W_CH3 = 19, W_TWIN = 20, NWARD = 21, AMBR = [2.2, .36, .03], EYE_A = [2.9, .95, .08];
function wardenGeo() {
  const g = new SkinBuilder(); g.dirt = .3; const skin = 0x9d9184, dk = 0x6a4b42, raw = 0x6e2a24, bone = 0xc9bb98, st = 0x59626b, stT = 0x87929b, cloth = 0x4d5a58, strap = 0x3a2d22, haz = 0xa88324;
  g.on(HIP).loft([[-.24, .16, .15], [-.1, .33, .25], [.06, .34, .26], [.18, .29, .23]], { color: cloth, seg: 10, pw: 2.3 }); g.loft([[.07, .355, .275], [.17, .33, .26]], { color: strap, seg: 10, flat: true }); g.box(.16, .12, .05, { color: st, topColor: stT, pos: [0, .12, .275] });
  for (let i = 0; i < 5; i++) g.spike([-.24 + i * .12, .02, i % 2 ? .24 : -.24], [0, -1, i % 2 ? .12 : -.12], .42 + (i * 7 % 3) * .06, .11, { color: i % 2 ? cloth : 0x3e4846 });
  g.on(BEL).loft([[-.12, .29, .23], [.08, .31, .27, 0, .02], [.3, .40, .32]], { color: skin, seg: 10 });
  // torso: two ribcages grown together, split by a glowing wound
  g.on(CHE).loft([[-.14, .34, .28], [.06, .46, .36], [.26, .54, .38], [.42, .52, .34], [.54, .36, .26], [.62, .18, .16]], { color: skin, seg: 12, pw: 2.3 });
  g.blob([.17, .22, .27], [.25, .20, .15], { color: skin }); g.blob([-.22, .24, .27], [.26, .21, .15], { color: skin });
  g.blob([-.02, .16, .33], [.12, .24, .10], { color: raw }); g.blob([-.02, .16, .375], [.06, .19, .085], { glow: AMBR, ch: 1 }); g.blob([-.16, .02, .33], [.075, .06, .05], { glow: AMBR, ch: 1 });
  for (let i = 0; i < 4; i++) { g.tube([-.16, .0 + i * .105, .39], [.12, .035 + i * .105, .41], .026, .02, 5, { color: bone }); }
  // hump with growths on the club side
  g.blob([-.26, .46, -.14], [.42, .34, .34], { color: dk }); g.blob([.18, .42, -.2], [.32, .26, .26], { color: skin }); g.blob([-.34, .70, -.22], [.13, .12, .13], { glow: AMBR, ch: 1 }); g.blob([-.34, .66, -.23], [.18, .14, .18], { color: raw }); g.blob([-.02, .60, -.38], [.10, .09, .09], { glow: AMBR, ch: 1 });
  for (const [x, y, z, a, b, l] of [[-.5, .62, -.2, -.8, 1, .42], [-.2, .74, -.28, -.2, 1, .46], [-.38, .54, -.42, -.4, .4, .4], [.05, .60, -.4, .1, .6, .34], [.05, .32, -.44, 0, .2, .30], [-.62, .46, -.06, -1, .7, .34]]) g.spike([x, y, z], [a, b, -.7], l, .085, { color: dk, topColor: bone });
  // restraint harness
  g.box(.11, .74, .04, { color: strap, pos: [.24, .24, .385], rot: [-.02, 0, .32] }); g.box(.11, .74, .04, { color: strap, pos: [-.3, .24, .38], rot: [-.02, 0, -.3] }); g.box(.17, .13, .05, { color: st, topColor: stT, pos: [.30, .44, .37], rot: [-.3, 0, .3] });
  // containment collar
  g.torus(.27, .075, 6, 12, { color: st, topColor: stT, pos: [0, .53, .20], rot: [PI / 2 - .35, 0, 0], scale: [1.05, 1, 1.15], flat: true }); g.box(.17, .14, .09, { color: haz, pos: [0, .43, .43], rot: [-.5, 0, 0] }); g.box(.075, .05, .04, { glow: [2.6, .12, .05], ch: 3, pos: [0, .44, .487], rot: [-.5, 0, 0] });
  // head
  g.on(HEAD).loft([[-.1, .13, .13, 0, .0], [.04, .165, .18, 0, .07], [.15, .18, .205, 0, .06], [.25, .15, .175, 0, .04], [.31, .06, .08, 0, .03]], { color: skin, seg: 10 }); g.box(.29, .065, .08, { color: dk, pos: [0, .165, .235], rot: [.2, 0, 0] });
  g.blob([.075, .115, .235], [.055, .045, .05], { glow: EYE_A, ch: 0 }); g.blob([-.075, .115, .235], [.055, .045, .05], { glow: EYE_A, ch: 0 }); g.box(.17, .09, .1, { color: 0x1a0c0a, pos: [0, .0, .19] }); g.box(.05, .36, .4, { color: st, topColor: stT, pos: [.12, .15, .05], rot: [0, 0, .12] });
  g.on(16).loftZ([[-.05, .10, .055, 0, -.02], [.10, .12, .065, 0, -.03], [.20, .085, .045, 0, -.02]], { color: dk, seg: 8 }); for (const s of [1, -1]) g.spike([s * .075, .02, .17], [s * .2, 1, .2], .13, .03, { color: bone });
  // twin: half absorbed second subject on the left shoulder
  g.on(W_TWIN).tube([0, -.1, 0], [0, .06, .02], .09, .08, 6, { color: dk }); g.loft([[0, .085, .10, 0, .04], [.1, .12, .135, 0, .04], [.19, .10, .12, 0, .03], [.24, .04, .05, 0, .02]], { color: 0xb1a596, seg: 8 }); g.blob([.045, .09, .155], .036, { glow: EYE_A, ch: 0, ws: 6, hs: 5 }); g.blob([-.045, .09, .155], .036, { glow: EYE_A, ch: 0, ws: 6, hs: 5 }); g.box(.07, .06, .05, { color: 0x1a0c0a, pos: [0, .015, .14] });
  // left arm: shackled, clawed
  g.on(UAL).blob([.02, .02, 0], [.21, .19, .20], { color: skin }); g.limb(.50, [[-.05, .14, .15], [.2, .165, .17], [.6, .13, .14], [1, .10, .11]], { color: skin, seg: 9 }); g.on(FAL).limb(.48, [[-.05, .11, .12], [.25, .145, .15], [.7, .11, .115], [1, .09, .09]], { color: skin, seg: 9 }); g.limb(.48, [[.68, .155, .155], [.92, .15, .15]], { color: st, topColor: stT, seg: 8, flat: true });
  g.on(HAL).blob([0, -.09, 0], [.12, .13, .10], { color: dk }); for (let i = -1; i < 3; i++) g.spike([(i - .5) * .07, -.16, .02], [(i - .5) * .25, -1, .3], .24, .045, { color: bone });
  // right arm: the gigantic club
  g.on(UAR).blob([-.04, .03, 0], [.30, .27, .28], { color: dk }); g.limb(.60, [[-.08, .20, .21], [.2, .235, .24], [.65, .20, .20], [1.02, .19, .19]], { color: skin, seg: 10 }); g.spike([-.2, -.08, -.08], [-1, .35, -.5], .34, .08, { color: dk, topColor: bone });
  g.on(FAR).limb(.60, [[-.08, .19, .19], [.2, .24, .25], [.6, .28, .29], [1.02, .30, .30]], { color: skin, seg: 10 }); g.limb(.60, [[.42, .30, .31], [.6, .325, .33], [.72, .32, .33]], { color: st, topColor: stT, seg: 10, flat: true }); g.blob([.05, -.2, .24], [.075, .14, .06], { glow: AMBR, ch: 1 }); g.spike([-.18, -.12, -.1], [-1, .3, -.8], .36, .09, { color: dk, topColor: bone });
  g.on(HAR).blob([0, -.26, 0], [.44, .42, .42], { color: dk, ws: 10, hs: 8 }); g.blob([.2, -.42, .12], [.26, .24, .26], { color: skin }); g.blob([-.2, -.44, -.08], [.25, .24, .26], { color: raw }); g.blob([.02, -.32, .36], [.15, .12, .10], { glow: AMBR, ch: 1 }); g.blob([-.30, -.2, .22], [.10, .12, .09], { glow: AMBR, ch: 1 });
  for (const [x, y, z, a, b, c, l] of [[.3, -.4, .2, 1, -.6, .4, .36], [-.32, -.4, .1, -1, -.5, .3, .40], [0, -.6, .1, .1, -1, .3, .30], [.1, -.4, -.34, .2, -.5, -1, .38], [-.25, -.1, -.28, -.7, .3, -1, .36], [.34, -.12, -.1, 1, .4, -.4, .34], [-.12, -.52, .32, -.3, -.7, 1, .34], [.18, -.2, .38, .4, .3, 1, .28]]) g.spike([x, y, z], [a, b, c], l, .095, { color: dk, topColor: bone });
  // legs
  for (const [t, s, f] of [[THL, SHL, FTL], [THR, SHR, FTR]]) {
    g.on(t).limb(.54, [[-.08, .17, .18], [.12, .21, .225], [.6, .165, .175], [1.02, .125, .135]], { color: cloth, seg: 9 }); g.on(s).limb(.54, [[-.06, .13, .14], [.25, .15, .165, 0, -.02], [.7, .11, .12], [1.02, .095, .10]], { color: skin, seg: 9 }); g.limb(.54, [[.62, .15, .155], [.82, .145, .15]], { color: st, topColor: stT, seg: 8, flat: true });
    g.on(f).loftZ([[-.15, .08, .07, 0, -.05], [.02, .12, .10, 0, -.03], [.2, .14, .065, 0, -.06], [.28, .09, .04, 0, -.08]], { color: dk, seg: 8 }); for (const x of [-.08, 0, .08]) g.spike([x, -.08, .24], [x, -.1, 1], .13, .035, { color: bone });
  }
  const ch = { color: 0x6b7580 }; g.on(W_CH1); chain(g, 6, .62, ch); g.box(.12, .09, .1, { color: st, pos: [0, -.66, 0] }); g.on(W_CH2); chain(g, 5, .5, ch); g.on(W_CH3); chain(g, 4, .42, ch);
  return g.build();
}
class Warden extends Boss {
  constructor(cache) { super(BOSS_KEYS[0], NWARD, cache.get(BOSS_KEYS[0], wardenGeo), { rim: RIM_BOSS, fill: .07, R: 2.6, cy: 1.4, D: D_WARD }); this.pend = [new Pend(.70), new Pend(.5), new Pend(.42)]; }
  base(T, e, t) {
    const w = this.w, L = 2.1, ph = (e.gait || 0) / L, br = sin(t * 1.7), s1 = sin(TAU * ph); T.fill(0); T[GL0] = 1; T[GL1] = .8 + .22 * sin(t * 2.4); T[GL3] = fract(t * .8) < .5 ? 1.2 : .25; T[MSR] = 1; T[JAW] = .25 + .12 * br;
    hips(T, .05 * sin(t * .6), 1.08 + .012 * br, 0, .10, .05, 0); foot(T, FL, .34, 0, .16, 0, .25); foot(T, FR, -.36, 0, -.14, 0, -.4);
    const c = walkLegs(T, this, ph, L, .62, .20, .30, w, { bob: .05, drop: .02, hw: .22, hr: .07, sway: .10, heel: .6 });
    chest(T, .26 + .025 * br + .08 * w + .05 * w * s1, .08 * sin(t * .5) + c * .16 * w, -.06); head(T, -.34 - .02 * br, .35 * noise1(t * .6, 3) * (1 - w * .7), .06 * sin(t));
    handL(T, .26 + .02 * br, -.72, .22 - .22 * c * w, 1, .1, -.7, .1, -1, .35); handR(T, -.92 + .03 * s1 * w, .66 + .015 * br + .05 * abs(s1) * w, .34 + .16 * c * w, -1, .2, -.4, -.12, -1, .22);
  }
  stand(T, lx, lz, rx, rz, y, hz, k = 1) { foot5(T, FL, lx, 0, lz, 0, .2, k); foot5(T, FR, rx, 0, rz, 0, -.35, k); T[HY] = lerp(T[HY], y, k); T[HZ] = lerp(T[HZ], hz, k); T[HX] *= 1 - k; }
  clubDown(T, k, y = .62) { mix3(T, RX, -.12, y, 1.32, k); mix3(T, RPX, -1, .5, -.1, k); mix3(T, RDX, .05, -.85, .5, k); }
  slamWind(T, p, t) {
    const k = kfs(p, 0, .55), d = Math.pow(kfs(p, .86, 1), 1.4), tr = kfs(p, .4, .8) * (1 - d) * sin(t * 60) * .02; this.stand(T, .42, lerp(.16, .48, k), -.44, lerp(-.14, -.34, k), lerp(1.12, .84, d), lerp(-.12, .22, d) * k, k);
    T[HP] = lerp(lerp(.1, -.22, k), .30, d); T[HW] = lerp(-.25 * k, .2, d); chest(T, lerp(lerp(.36, -.28, k), .62, d), lerp(-.35 * k, .3, d), .1 * k * (1 - d)); head(T, lerp(lerp(-.3, .1, k), -.45, d), .3 * k * (1 - d), 0);
    mix3(T, RX, -.42 + tr, 2.98 + tr, -.38, k); mix3(T, RPX, -1, .1, .5, k); mix3(T, RDX, .1, .8, -.6, k); this.clubDown(T, d); mix3(T, LX, .55, lerp(.1, -.55, d), .42, k); mix3(T, LDX, .3, lerp(.8, -1, d), .5, k); T[JAW] = lerp(.25, 1.1, k); T[GL1] = 1 + 1.8 * k; T[GL0] = 1 + .7 * k;
  }
  slam(T, p, t) { const s = (1 - p) * sin(p * 40) * .03; this.stand(T, .42, .48, -.44, -.34, .80 + s, .24); T[HP] = .32; T[HW] = .2; chest(T, .70 + s * 2, .3, 0); head(T, -.5, -.1, 0); this.clubDown(T, 1, .58 + s); mix3(T, LX, .55, -.55, .1, 1); T[JAW] = 1; T[GL1] = lerp(2.4, 1, p); }
  chargeWind(T, p, t) {
    const k = kfs(p, 0, .35), a = t * 11, pw = kfs(p, .2, .35); this.stand(T, .38, .34, -.36, -.42, .84, -.16, k); T[FR + 2] = lerp(T[FR + 2], -.42 - .26 * sin(a), pw); T[FR + 1] = pw * max(0, cos(a)) * .16; T[FR + 3] = pw * .5 * max(0, -sin(a));
    T[HP] = lerp(T[HP], .50, k); chest(T, lerp(.36, .56, k), .22 * k, 0); head(T, lerp(-.3, -.75, k) + .05 * sin(t * 23), -.15 * k, 0); mix3(T, RX, -.98, .74, -.40, k); mix3(T, RDX, -.3, -.7, -.7, k); mix3(T, LX, .42, -.70, .42, k); T[JAW] = lerp(.2, .7, k); T[GL1] = 1 + k + .4 * sin(t * 24) * k; T[GL0] = 1 + k;
  }
  charge(T, p, t, e) {
    const ph = (e.gait || 0) / 3.0; T[HX] = 0; T[HY] = .98; T[HZ] = 0; T[HP] = .46; foot(T, FL, .3, 0, 0); foot(T, FR, -.3, 0, 0); const dx = this.dx, dz = this.dz; this.dx = 0; this.dz = 1; const c = walkLegs(T, this, ph, 3.0, .34, .32, .27, 1, { bob: .09, drop: .06, hw: .26, hr: .06, sway: .05, heel: 1.0, fz: -.05 }); this.dx = dx; this.dz = dz;
    chest(T, .50, -.45 + c * .12, 0); head(T, -.75, .4, 0); s3(T, RX, -.60, 1.15 + .08 * c, .82); s3(T, RDX, .5, -.25, 1); s3(T, RPX, -1, .3, -.3); mix3(T, LX, .45, -.45, -.25 - .2 * c, 1); T[JAW] = 1; T[GL1] = 2; T[GL0] = 1.8;
  }
  stunned(T, p, t) {
    const k = 1 - kfs(p, .75, 1), s = sin(t * 3.4), c = cos(t * 3.4); this.stand(T, .42, .3, -.44, -.22, .94, .02, k); T[HX] += .08 * s * k; T[HP] = lerp(T[HP], .22, k); T[CP] = lerp(T[CP], .52, k); T[CW] = lerp(T[CW], .15 * s, k); T[CR] = lerp(T[CR], .16 * c, k); head(T, .15 * k + .16 * s, .35 * c, .35 * s * k); this.clubDown(T, k * (1 - .4 * kfs(p, .3, .8)), .60); mix3(T, LX, .34, -.80, .20, k); T[JAW] = .7; T[GL1] = lerp(T[GL1], .4 + .15 * sin(t * 31), k); T[GL0] = .5;
  }
  spitWind(T, p, t) { const k = kfs(p, 0, .6); this.stand(T, .40, .30, -.42, -.24, 1.04, -.14, k); T[HP] = lerp(.1, -.18, k); chest(T, lerp(.36, -.18, k), 0, 0); head(T, lerp(-.3, -.45, k), .05 * sin(t * 30) * k, 0); T[SWL] = k * (1.0 + .15 * sin(t * 26)); mix3(T, LX, .72, -.35, -.15, k); mix3(T, RX, -1.12, .80, -.1, k); T[JAW] = .15; T[GL1] = 1 + 2.4 * k; T[GL0] = 1 + k; }
  spit(T, p, t) { const k = 1 - kfs(p, .5, 1), h = bell(p, -.01, .15, .5, 1); this.stand(T, .40, .38, -.42, -.3, .96, .14, 1); T[HP] = .24; chest(T, .36 + .34 * h, 0, 0); head(T, -.62 * h - .1, 0, 0); mix3(T, LX, .7, -.35, -.35, k); mix3(T, RX, -1.05, .72, -.15, k); T[JAW] = 1.4 * h; T[SWL] = .3 * k; T[GL1] = 1 + 1.6 * k; }
  summonWind(T, p, t) { const k = kfs(p, 0, .6); this.stand(T, .44, .2, -.46, -.1, .92, -.05, k); T[HP] = .22 * k; chest(T, lerp(.36, .62, k), 0, 0); head(T, lerp(-.3, .25, k), 0, 0); mix3(T, LX, .1, -.45, .55, k); mix3(T, RX, -.45, .95, .85, k); mix3(T, RDX, .3, -.5, .8, k); T[GL1] = 1 + 1.4 * k; T[SWL] = .5 * k; }
  summon(T, p, t) { const k = bell(p, -.01, .12, .75, 1), j = sin(t * 47) * .02 * k; this.stand(T, .44, .2, -.46, -.1, 1.12, 0, k); T[HP] = -.14 * k; chest(T, lerp(.36, -.42, k) + j, 0, j); head(T, lerp(-.3, -.35, k) + j * 2, j * 2, 0); mix3(T, LX, .86, .15, .1, k); mix3(T, LDX, .8, .8, .2, k); mix3(T, RX, -1.45, 1.75, .15, k); mix3(T, RDX, -.8, .3, .4, k); T[JAW] = 1.5 * k; T[SWL] = .6 * k; T[GL1] = 1 + 2 * k; T[GL0] = 1 + k; }
  stagger(T, p) { const k = bell(p, -.01, .12, .4, 1); this.stand(T, .42, .2, -.44, -.42, .98, -.16, k); T[HP] -= .2 * k; T[CP] -= .55 * k; T[CW] += .4 * k; T[NP] -= .2 * k; T[NR] += .35 * k; mix3(T, LX, .8, -.1, 0, k); mix3(T, RX, -1.15, .95, -.1, k); T[JAW] = 1; }
  dying(T, p, t) {
    const a = bell(p, -.01, .06, .18, .36), kn = kfs(p, .24, .46), f = Math.pow(kfs(p, .52, .82), 1.5), b = p > .82 ? .03 * Math.exp(-(p - .82) * 30) * abs(sin((p - .82) * 60)) : 0; foot5(T, FL, .34, 0, lerp(.16, -.62, kn), 1.35 * kn, .2, 1); foot5(T, FR, -.36, 0, lerp(-.1, -.72, kn), 1.35 * kn, -.2, 1);
    T[HX] = 0; T[HY] = lerp(lerp(1.08, .62, kn), .30, f) + b; T[HZ] = lerp(0, .12, f); T[HP] = lerp(lerp(.1 - .25 * a, .12, kn), 1.34, f); T[HW] = .1 * f; chest(T, lerp(lerp(.3 - .75 * a, .5, kn), .12, f), .1, lerp(.25 * a, .12, f)); head(T, lerp(-.4 * a + .3 * kn, -.35, f), .5 * f, .3 * kn); T[MSL] = kn;
    mix3(T, LX, lerp(.75, .8, kn), lerp(.1, lerp(.3, .16, f), kn), lerp(.2, lerp(.35, 1.25, f), kn), max(a, kn)); mix3(T, RX, lerp(-1.1, -.75, f), lerp(1.2 - .55 * kn, .38, f), lerp(.1 + .4 * kn, 1.45, f), max(a, kn)); mix3(T, RDX, -.1, -.35, 1, f); mix3(T, LDX, .1, -.2, 1, f); T[JAW] = 1.2; T[GL1] = lerp(2.6 + sin(t * 50), .12, kfs(p, .3, .95)); T[GL0] = lerp(1.6, .05, kfs(p, .5, .95)); T[GL3] = p < .5 ? 1 : 0;
  }
  flinch(T, f) { T[CP] -= .10 * f; T[NP] -= .15 * f; }
  fit(T, sim, e) { if (sim.level && sim.level.floorY) conform(this, T, sim, e); }
  finish(t, dt) {
    const M = this.M, P = this.cur; solveHuman(this, P); eul(qa, P[JAW] * .5, 0, 0); mt1.compose(v1.set(0, -.03, .06), qa, sOne); M[16].multiplyMatrices(M[HEAD], mt1);
    eul(qa, -.15 + .2 * noise1(t * 2.1, 7), .3 + .5 * noise1(t * 1.3, 5), -.35 + .1 * sin(t * 2.7)); mt1.compose(v1.set(.40, .58, .06), qa, sOne); M[W_TWIN].multiplyMatrices(M[CHE], mt1);
    this.pend[0].step(this, M[W_CH1], M[FAL], .13, -.40, .06, dt); this.pend[1].step(this, M[W_CH2], M[CHE], .30, .42, .42, dt); this.pend[2].step(this, M[W_CH3], M[FAR], -.2, -.42, .26, dt); this.glow.value.set(P[GL0], P[GL1], 1, P[GL3]);
  }
}
// ------------------------------------------------------------ 1 BROOD MATRIARCH
const MB = 0, MA = 1, MA2 = 2, MH = 3, MJL = 4, MJR = 5, MNK = 6, ML = 7, NMAT = 19, qX = 0, qY = 1, qZ = 2, qP = 3, qW = 4, qR = 5, qAP = 6, qAW = 7, qAS = 8, qNP = 9, qNW = 10, qJ = 11, qNK = 12, qG0 = 13, qG1 = 14, qG2 = 15, qNZ = 16, qF = 17, NQ = 35;
const PINK = [1.15, .05, .24], EYE_M = [2.6, .10, .05], MLX = [.36, .44, .36], MLZ = [.40, .05, -.28], MFX = [.98, 1.34, 1.08], MFZ = [1.22, .12, -.98], ML1 = .98, ML2 = 1.32;
function matriarchGeo() {
  const g = new SkinBuilder(); g.dirt = .3; const fl = 0x9a7a76, pale = 0xb59c92, dk = 0x4a3036, sh = 0x3a3038, shT = 0x6d5a62, bone = 0xc6b494, fur = 0x382c2c;
  // thorax with chitin saddle
  g.on(MB).loftZ([[-.52, .22, .22, 0, .06], [-.3, .40, .36, 0, .04], [0, .50, .43, 0, .02], [.3, .44, .38, 0, 0], [.52, .27, .26, 0, -.02], [.62, .14, .14, 0, -.02]], { color: fl, seg: 12 });
  for (const [z, w, y] of [[-.26, .40, .2], [.0, .50, .24], [.26, .44, .19]]) g.loftZ([[z - .18, w * .7, .20, 0, y], [z, w, .26, 0, y - .01], [z + .15, w * .8, .20, 0, y - .02]], { color: sh, topColor: shT, seg: 9, pw: 2.4 });
  for (const [x, z, l] of [[0, .22, .5], [.18, .02, .52], [-.18, .02, .52], [0, -.2, .6], [.22, .26, .36], [-.22, .26, .36]]) g.spike([x, .40, z], [x * 1.6, 1, -.6], l, .08, { color: dk, topColor: bone });
  g.blob([0, -.26, .2], [.3, .2, .34], { color: pale }); for (const s of [1, -1]) for (let i = 0; i < 3; i++) g.blob([s * .13, -.40, .34 - i * .17], [.055, .075, .055], { color: 0xc48a86 });
  // vestigial rat arms
  for (const s of [1, -1]) { g.tube([s * .22, -.18, .46], [s * .30, -.42, .70], .06, .045, 6, { color: pale }); g.tube([s * .30, -.42, .70], [s * .20, -.40, .92], .045, .035, 6, { color: pale }); for (const q of [-.4, 0, .4]) g.spike([s * .20, -.40, .92], [q, -.5, 1], .14, .02, { color: bone }); }
  // abdomen: bloated brood sac (bone origin at the waist, grows to -z)
  g.on(MA).loftZ([[.1, .20, .20, 0, 0], [-.12, .36, .34, 0, .06], [-.42, .68, .62, 0, .14], [-.80, .80, .72, 0, .18], [-1.14, .68, .62, 0, .15]], { color: pale, seg: 14 }); g.loftZ([[-.30, .46, .22, 0, .52], [-.60, .52, .24, 0, .68], [-.95, .46, .22, 0, .68], [-1.2, .3, .16, 0, .56]], { color: sh, topColor: shT, seg: 10, pw: 2.3 });
  for (const [x, y, z, r] of [[.56, .30, -.50, .20], [.70, .10, -.88, .24], [-.60, .26, -.56, .22], [-.68, .06, -.96, .20], [.40, .62, -.92, .18], [-.42, .60, -.78, .20], [.48, -.22, -.72, .18], [-.50, -.24, -.70, .17]]) { g.blob([x, y, z], r * 1.02, { glow: PINK, ch: 1, ws: 10, hs: 7 }); g.torus(r * .98, .045, 5, 10, { color: dk, pos: [x * .95, y * .95 + .01, z], rot: [0, Math.atan2(x, .001 + abs(y) * .2), 0] }); g.blob([x * 1.16, y + r * .1, z + r * .3], r * .42, { color: 0x4a1030, ws: 6, hs: 5 }); }
  for (const [x, z, l] of [[0, -.45, .5], [.16, -.72, .46], [-.16, -.72, .46], [0, -1.0, .42]]) g.spike([x, .84, z], [x, 1, -.7], l, .08, { color: dk, topColor: bone });
  g.on(MA2).loftZ([[.12, .60, .54, 0, 0], [-.14, .46, .42, 0, -.03], [-.36, .2, .2, 0, -.1], [-.48, .1, .1, 0, -.18]], { color: pale, seg: 12 }); g.blob([.2, .16, -.2], .16, { glow: PINK, ch: 1 }); g.blob([-.24, .02, -.2], .15, { glow: PINK, ch: 1 }); g.spike([0, -.18, -.44], [0, -.5, -1], .42, .09, { color: dk, topColor: bone });
  // neck sac
  g.on(MNK).blob([0, 0, 0], [.21, .19, .22], { glow: [1.3, .10, .5], ch: 2 }); for (const s of [-1, 0, 1]) g.tube([s * .12, .12, -.16], [s * .15, -.05, .2], .035, .03, 5, { color: dk });
  // head: rat skull with insect mandibles, six eyes
  g.on(MH).loftZ([[-.14, .20, .20, 0, .04], [.06, .27, .25, 0, .05], [.26, .22, .19, 0, .03], [.46, .14, .12, 0, -.02], [.58, .09, .075, 0, -.05]], { color: fl, seg: 10, pw: 2.3 }); g.loftZ([[-.12, .18, .14, 0, .15], [.08, .22, .15, 0, .19], [.28, .13, .07, 0, .17]], { color: fur, seg: 9 });
  for (const s of [1, -1]) { g.blob([s * .185, .15, .23], [.085, .075, .08], { glow: EYE_M, ch: 0 }); g.blob([s * .11, .20, .34], [.05, .045, .05], { glow: EYE_M, ch: 0, ws: 6, hs: 5 }); g.blob([s * .235, .06, .13], [.05, .05, .05], { glow: EYE_M, ch: 0, ws: 6, hs: 5 }); g.loft([[-.03, .07, .04], [.12, .13, .05], [.26, .06, .025]], { color: dk, seg: 7, pos: [s * .19, .22, -.04], rot: [-.5, 0, s * -.75] }); g.spike([s * .05, -.10, .54], [s * .1, -1, .2], .26, .04, { color: bone }); g.spike([s * .12, -.06, .42], [s * .2, -1, .1], .16, .035, { color: bone }); }
  g.box(.2, .07, .3, { color: 0x4a1216, pos: [0, -.10, .28] });
  for (const [b, s] of [[MJL, 1], [MJR, -1]]) { g.on(b).tube([0, 0, 0], [s * .12, -.06, .26], .07, .055, 6, { color: sh, topColor: shT }); g.spike([s * .12, -.06, .26], [s * -.45, -.1, 1], .36, .055, { color: dk, topColor: bone }); g.spike([s * .10, -.05, .24], [s * -1, 0, .5], .14, .03, { color: bone }); }
  // legs: fleshy haunch then chitin spear
  for (let k = 0; k < 6; k++) {
    const u = ML + k * 2, fr = k < 2 ? 1.12 : 1; g.on(u).limb(ML1, [[-.06, .12, .12], [.12, .165 * fr, .17 * fr], [.5, .11, .12], [.92, .075, .085], [1.03, .085, .09]], { color: fl, seg: 8 }); g.limb(ML1, [[.42, .115, .125, 0, .03], [.7, .10, .105, 0, .03], [1.0, .09, .095, 0, .02]], { color: sh, topColor: shT, seg: 7 }); g.spike([0, -ML1 * .96, .06], [0, .35, 1], .26, .055, { color: dk, topColor: bone });
    g.on(u + 1).limb(ML2, [[-.04, .085, .09], [.18, .105 * fr, .115 * fr], [.55, .06, .07], [.85, .04, .045], [1, .012, .012]], { color: sh, topColor: shT, seg: 7 }); for (let i = 1; i < 4; i++) g.spike([0, -ML2 * (.2 + i * .15), .04], [0, -.5, 1], .13, .03, { color: bone });
  }
  return g.build();
}
const MPH = [0, .5, .5, 0, .04, .54];
class Matriarch extends Boss {
  constructor(cache) { super(BOSS_KEYS[1], NMAT, cache.get(BOSS_KEYS[1], matriarchGeo), { rim: RIM_BOSS, fill: .07, R: 2.7, cy: 1.2, nPose: NQ, wrap: [qP, qW, qR] }); }
  base(T, e, t) {
    const w = this.w, L = 1.7, ph = (e.gait || 0) / L, br = sin(t * 1.9); T.fill(0); T[qG0] = 1; T[qG1] = .8 + .28 * sin(t * 2.6); T[qG2] = .35; T[qNK] = .72;
    T[qX] = .04 * sin(t * .7) + .03 * w * sin(TAU * ph); T[qY] = 1.10 + .02 * br + .03 * w * cos(2 * TAU * ph); T[qP] = -.05 + .015 * br; T[qW] = .05 * w * cos(TAU * ph); T[qR] = .035 * sin(t * .8) + .03 * w * sin(TAU * ph); T[qAP] = .06 + .03 * sin(t * 1.9 - .8); T[qAW] = -.10 * w * cos(TAU * ph - .7) + .04 * sin(t * .9) - this.turn * .06; T[qAS] = .03 * sin(t * 2.6); T[qNP] = .12 + .05 * sin(t * 1.4); T[qNW] = .35 * noise1(t * .8, 2) * (1 - w * .6) + this.turn * .06; T[qJ] = .3 + .25 * max(0, sin(t * 5) * sin(t * 1.3));
    for (let k = 0; k < 6; k++) { const s = k & 1 ? -1 : 1, r = k >> 1, i = qF + k * 3; gait(ph + MPH[k], L, .60, .32); T[i] = s * MFX[r] + this.dx * gz * w; T[i + 1] = gy * w + (1 - w) * max(0, sin(t * .9 + k * 1.9) - .93) * 1.2; T[i + 2] = MFZ[r] + this.dz * gz * w; }
  }
  legs(T, k, f) { for (let q = 0; q < 6; q++) { const s = q & 1 ? -1 : 1, r = q >> 1, i = qF + q * 3; f(r, s, q); mix3(T, i, s * v1.x, v1.y, v1.z, k); } }
  slamWind(T, p, t) {
    const k = kfs(p, 0, .55), d = Math.pow(kfs(p, .86, 1), 1.4), tr = k * (1 - d) * sin(t * 55) * .02; T[qP] = lerp(lerp(-.05, -1.12, k), .30, d); T[qY] = lerp(lerp(1.1, 1.72, k), .84, d); T[qZ] = lerp(-.34 * k, .36, d); T[qAP] = lerp(lerp(.06, .72, k), .40, d); T[qNP] = lerp(lerp(.12, .62, k), -.1, d); T[qG2] = lerp(.35, 1.3, k); T[qNK] = lerp(.72, 1.2, k); T[qNW] = 0; T[qJ] = lerp(.3, 1.1, k); T[qG1] = 1 + 1.5 * k; T[qG0] = 1 + .8 * k;
    this.legs(T, k, (r, s, q) => { r === 0 ? v1.set(lerp(1.35 + tr, .42, d), lerp(3.7 + tr, .0, d), lerp(1.0, 2.0, d)) : r === 1 ? v1.set(lerp(1.75 + tr, 1.15, d), lerp(1.75, .0, d), lerp(1.15, .6, d)) : v1.set(1.15, 0, -1.0); });
  }
  slam(T, p) { const s = (1 - p) * sin(p * 40) * .03; T[qP] = .30; T[qY] = .84 + s; T[qZ] = .36; T[qAP] = .40 + s; T[qNP] = -.15; T[qNW] = 0; T[qJ] = .9; T[qG1] = lerp(2.2, 1, p); this.legs(T, 1, (r) => r === 0 ? v1.set(.42, 0, 2.0) : r === 1 ? v1.set(1.15, 0, .6) : v1.set(1.15, 0, -1.0)); }
  chargeWind(T, p, t) { const k = kfs(p, 0, .35), a = t * 12; T[qP] = lerp(T[qP], .16, k); T[qY] = lerp(1.1, .74, k) + .012 * sin(t * 40) * k; T[qZ] = -.28 * k; T[qAP] = lerp(.06, .42, k); T[qNP] = lerp(.12, -.12, k); T[qNW] = .06 * sin(t * 25); T[qJ] = lerp(.3, 1, k); T[qG0] = 1 + k; T[qG1] = 1 + k + .5 * sin(t * 24) * k; this.legs(T, k, (r, s, q) => r === 0 ? v1.set(.95, max(0, cos(a + (s > 0 ? 0 : PI))) * .22, 1.1 - .24 * sin(a + (s > 0 ? 0 : PI))) : r === 1 ? v1.set(1.45, 0, .1) : v1.set(1.2, 0, -.95)); }
  charge(T, p, t, e) { const ph = (e.gait || 0) / 2.4; T[qP] = .16 + .07 * cos(TAU * 2 * ph); T[qY] = .82 + .11 * sin(TAU * 2 * ph); T[qZ] = .1; T[qAP] = .22 + .08 * sin(TAU * 2 * ph + 1); T[qAW] = .12 * sin(TAU * ph); T[qNP] = -.1; T[qNW] = 0; T[qJ] = 1.1; T[qG0] = 1.9; T[qG1] = 1.8; this.legs(T, 1, (r, s, q) => { gait(ph + MPH[q], 2.4, .40, .42); v1.set(MFX[r], gy, MFZ[r] + gz); }); }
  stunned(T, p, t) { const k = 1 - kfs(p, .75, 1), s = sin(t * 3.4), c = cos(t * 3.4); T[qX] += .08 * s * k; T[qY] = lerp(1.1, .74, k); T[qR] = .12 * s * k; T[qP] = .12 * k; T[qNP] = .3 * k + .14 * c; T[qNW] = .4 * s * k; T[qJ] = .5; T[qAP] = .12; T[qG1] = lerp(.8, .4 + .15 * sin(t * 30), k); T[qG0] = .5; this.legs(T, k * .8, (r) => v1.set(MFX[r] * 1.18, 0, MFZ[r] * 1.08)); }
  spitWind(T, p, t) { const k = kfs(p, 0, .6); T[qP] = lerp(-.05, -.62, k); T[qY] = 1.1 + .30 * k; T[qZ] = -.22 * k; T[qAP] = lerp(.06, .30, k); T[qNP] = lerp(.12, -.18, k); T[qNW] = .05 * sin(t * 30) * k; T[qNK] = lerp(.72, 1.85, k) + .08 * sin(t * 26) * k; T[qG2] = lerp(.35, 1.7, k); T[qG1] = 1 + k; T[qJ] = .2; T[qAS] = -.05 * k; }
  spit(T, p) { const h = bell(p, -.01, .15, .5, 1); T[qP] = -.05 + .16 * h; T[qZ] = .26 * h; T[qY] = 1.02; T[qNP] = -.25 * h + .1; T[qNZ] = .18 * h; T[qNW] = 0; T[qNK] = lerp(1.0, .6, p); T[qJ] = 1.3 * h; T[qG2] = 1.4 * (1 - p); }
  summonWind(T, p, t) { const k = kfs(p, 0, .6); T[qP] = lerp(-.05, .28, k); T[qY] = lerp(1.1, 1.0, k); T[qAP] = lerp(.06, .72, k); T[qAS] = k * (.10 + .05 * sin(t * 22)); T[qNP] = -.1; T[qJ] = .3; T[qG1] = 1 + 2.2 * k; T[qAW] = .05 * sin(t * 28) * k; }
  summon(T, p, t) { const k = bell(p, -.01, .12, .75, 1), j = sin(t * 47) * .02 * k; T[qP] = -.05 - .35 * k + j; T[qY] = 1.18; T[qAP] = .10 + .2 * k; T[qAS] = -.06 * k; T[qNP] = -.35 * k + j; T[qNW] = .3 * sin(t * 13) * k; T[qJ] = 1.4 * k; T[qG1] = 1 + 1.8 * k; T[qG0] = 1 + k; this.legs(T, k, (r) => r === 0 ? v1.set(1.25, .9 + j * 3, 1.35) : v1.set(MFX[r] * 1.05, 0, MFZ[r])); }
  stagger(T, p) { const k = bell(p, -.01, .12, .4, 1); T[qP] -= .22 * k; T[qR] += .18 * k; T[qZ] -= .2 * k; T[qNP] -= .3 * k; T[qNW] = .5 * k; T[qJ] = 1.1; }
  dying(T, p, t) {
    const a = bell(p, -.01, .08, .25, .42), f = Math.pow(kfs(p, .34, .66), 1.4), cu = kfs(p, .55, .95); T[qP] = -.45 * a + .06 * f; T[qR] = .1 * a + .34 * f; T[qY] = lerp(1.12, .44, f); T[qAP] = .1 + .25 * a - .12 * f; T[qAS] = .10 * a - .10 * cu; T[qNP] = -.4 * a + .42 * f; T[qNW] = .5 * a - .5 * f; T[qJ] = 1.2 - .4 * cu; T[qG1] = lerp(2.6 + sin(t * 50), .10, kfs(p, .35, .95)); T[qG0] = lerp(1.6, .05, kfs(p, .5, .95)); T[qG2] = .3 * (1 - cu);
    this.legs(T, max(a, f), (r, s, q) => { const j = (1 - cu) * a * sin(t * 30 + q * 2) * .12; v1.set(lerp(MFX[r] * 1.25, r === 1 ? .80 : .62, cu) + j, lerp(.1 * a + max(0, j), .50 + .16 * (q % 3), cu) , lerp(MFZ[r] * 1.15, MFZ[r] * .72 + .1, cu)); });
  }
  flinch(T, f) { T[qP] -= .06 * f; T[qNP] -= .12 * f; }
  fit(T, sim, e) { if (sim.level && sim.level.floorY) for (let k = 0; k < 6; k++) { const i = qF + k * 3; T[i + 1] += this.floorAt(sim, e, T[i], T[i + 2]); } }
  finish(t) {
    const M = this.M, P = this.cur; eul(qa, P[qP], P[qW], P[qR]); M[MB].compose(v1.set(P[qX], P[qY], P[qZ] + .22), qa, sOne);
    const a = 1 + P[qAS]; eul(qb, P[qAP], P[qAW], 0).premultiply(qa); v1.set(0, .06, -.42).applyMatrix4(M[MB]); M[MA].compose(v1, qb, v2.set(a, a, 1 + P[qAS] * .5)); eul(qc, -.12 + .06 * sin(t * 2.2), P[qAW] * .8, 0).premultiply(qb); v1.set(0, .15, -1.10).applyMatrix4(M[MA]); M[MA2].compose(v1, qc, v2.set(a, a, 1));
    eul(qd, P[qNP] - P[qP] * .55, P[qNW], 0).premultiply(qa); v1.set(0, .04, .60 + P[qNZ]).applyMatrix4(M[MB]); M[MH].compose(v1, qd, sOne); for (const s of [1, -1]) { eul(qb, 0, s * (P[qJ] * .55 - .1), 0).premultiply(qd); v1.set(s * .15, -.05, .30).applyMatrix4(M[MH]); M[s > 0 ? MJL : MJR].compose(v1, qb, sOne); }
    const n = P[qNK]; v1.set(0, -.12 - .05 * n, .60).applyMatrix4(M[MB]); M[MNK].compose(v1, qa, v2.set(n, n, n));
    for (let k = 0; k < 6; k++) { const s = k & 1 ? -1 : 1, r = k >> 1, i = qF + k * 3, u = ML + k * 2; vA.set(s * MLX[r], -.06, MLZ[r]).applyMatrix4(M[MB]); vT.set(P[i], P[i + 1], P[i + 2]); vP.set(s * .55, 1, r === 0 ? -.1 : r === 2 ? -.15 : 0); ik(M[u], M[u + 1], vA, vT, ML1, ML2, vP, 1); }
    this.glow.value.set(P[qG0], P[qG1], P[qG2], 1);
  }
}
// ------------------------------------------------------------ 2 SECURITY CHIMERA
const D_CHIM = { hw: .22, hy: .03, th: .48, sh: .46, ah: .12, ball: .18, heel: .1, hipUp: .1, belly: .32, ny: .50, nz: .16, sw: .58, sy: .40, la1: .68, la2: .70, ra1: .70, ra2: .72, claw: true };
const C_CB1 = 17, C_CB2 = 18, NCHIM = 19, REDE = [2.8, .03, .02], VENT = [2.2, .42, .04];
function chimeraGeo() {
  const g = new SkinBuilder(); g.dirt = .24; const fl = 0x8a6a62, dk = 0x54363a, arm = 0x2f3a46, armT = 0x5d6e7e, st = 0x6d767d, stT = 0x9aa4aa, bone = 0xc4b698, blk = 0x1b1e22, haz = 0xb48a22, wht = 0xb9bdb8;
  g.on(HIP).loft([[-.2, .16, .15], [-.06, .31, .25], [.1, .31, .26], [.2, .28, .24]], { color: fl, seg: 10 }); g.loft([[-.02, .33, .27], [.12, .33, .275]], { color: blk, seg: 9, flat: true }); for (const s of [1, -1]) g.box(.14, .26, .30, { color: arm, topColor: armT, pos: [s * .33, .0, 0], rot: [0, 0, s * .18] });
  g.on(BEL).loft([[-.14, .27, .23], [.1, .30, .26], [.34, .42, .33]], { color: dk, seg: 10 }); for (let i = 0; i < 3; i++) g.torus(.30 + i * .035, .035, 5, 10, { color: st, pos: [0, -.02 + i * .13, 0], rot: [PI / 2, 0, 0], scale: [1, .85, 1] });
  // chest: flesh bursting through a riot cuirass
  g.on(CHE).loft([[-.16, .38, .30], [.06, .52, .38], [.28, .60, .40], [.42, .52, .35], [.54, .30, .24]], { color: fl, seg: 12, pw: 2.4 });
  g.loft([[-.10, .38, .10, 0, .27], [.08, .50, .12, 0, .32], [.28, .52, .13, 0, .33], [.42, .40, .10, 0, .29]], { color: arm, topColor: armT, seg: 10, pw: 4, flat: true }); g.box(.42, .09, .03, { color: wht, pos: [.02, .27, .465] }); g.blob([-.24, .08, .42], [.15, .13, .08], { color: 0x6a2622 }); g.blob([-.24, .08, .455], [.09, .08, .06], { glow: VENT, ch: 1 });
  // machine hump (-z = up when prowling)
  g.box(.66, .56, .30, { color: st, topColor: stT, pos: [.04, .20, -.46], rot: [.1, 0, 0] }); g.box(.50, .36, .20, { color: arm, topColor: armT, pos: [.04, .26, -.66], rot: [.1, 0, 0] }); g.box(.68, .07, .31, { color: haz, pos: [.04, .40, -.465], rot: [.1, 0, 0] });
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) g.box(.12, .05, .06, { glow: VENT, ch: 1, pos: [.04 + s * .14, .14 + i * .1, -.765], rot: [.1, 0, 0] });
  for (const [x, l] of [[.30, .52], [.16, .40]]) { g.tube([x, .02, -.62], [x * 1.12, -.10, -.62 - l], .07, .065, 8, { color: blk }); g.tube([x * 1.10, -.085, -.60 - l], [x * 1.14, -.12, -.72 - l], .09, .09, 8, { color: st }); g.blob([x * 1.14, -.115, -.70 - l], .055, { glow: VENT, ch: 1, ws: 6, hs: 5 }); }
  g.blob([-.34, .30, -.34], [.30, .30, .28], { color: dk }); for (const [x, y, z, a, b, c, l] of [[-.42, .4, -.5, -.6, .3, -1, .42], [-.24, .12, -.6, -.2, -.3, -1, .40], [-.54, .2, -.4, -1, 0, -.8, .36], [-.3, .5, -.4, -.3, 1, -.8, .32]]) g.spike([x, y, z], [a, b, c], l, .085, { color: dk, topColor: bone });
  g.hose([[.36, .36, -.42], [.62, .5, -.3], [.60, .42, .1], [.34, .34, .36]], .05, { color: blk }); g.hose([[-.1, .44, -.5], [-.12, .66, -.3], [-.06, .62, -.05]], .045, { color: 0x6a2a22 });
  // head: cracked riot helmet with offset sensor
  g.on(HEAD).tube([0, -.16, -.05], [0, .04, .03], .17, .14, 8, { color: dk }); g.loft([[-.06, .16, .18, 0, .08], [.06, .215, .24, 0, .08], [.20, .21, .245, 0, .06], [.31, .15, .18, 0, .03], [.36, .06, .08, 0, .02]], { color: arm, topColor: armT, seg: 10, pw: 2.5 });
  g.box(.36, .17, .06, { color: 0x11161b, pos: [0, .13, .30], rot: [.1, 0, 0] }); g.box(.06, .10, .44, { color: wht, pos: [0, .335, .05], rot: [.12, 0, 0] });
  g.cyl(.115, .125, .12, 10, { color: st, topColor: stT, pos: [.085, .15, .32], rot: [PI / 2, 0, 0] }); g.blob([.085, .15, .375], [.085, .085, .05], { glow: REDE, ch: 0 }); g.blob([-.10, .13, .325], [.045, .032, .03], { glow: REDE, ch: 0, ws: 6, hs: 5 }); g.tube([-.15, .3, -.05], [-.22, .66, -.16], .016, .01, 4, { color: st });
  g.on(16).loftZ([[-.06, .13, .07, 0, -.02], [.12, .16, .08, 0, -.03], [.26, .10, .055, 0, -.01]], { color: fl, seg: 8 }); for (const s of [1, -1]) { g.spike([s * .10, .02, .20], [s * .3, 1, .3], .20, .04, { color: bone }); g.spike([s * .05, .02, .25], [s * .1, 1, .3], .12, .028, { color: bone }); }
  // left arm with the fused riot shield
  g.on(UAL).loft([[-.22, .17, .20], [.0, .27, .27], [.16, .20, .21], [.2, .08, .1]], { color: arm, topColor: armT, seg: 9, pw: 3, flat: true }); g.limb(.68, [[0, .17, .18], [.3, .185, .19], [.8, .13, .14], [1.03, .13, .13]], { color: fl, seg: 9 }); g.on(FAL).limb(.70, [[-.06, .14, .14], [.25, .175, .18], [.75, .14, .145], [1.02, .12, .12]], { color: fl, seg: 9 });
  g.box(.075, .98, .66, { color: arm, topColor: armT, pos: [.21, -.32, .0], rot: [0, 0, .05] }); g.box(.05, .86, .54, { color: 0x3c4a58, topColor: 0x74889a, pos: [.245, -.32, 0], rot: [0, 0, .05] }); g.box(.03, .11, .56, { color: haz, pos: [.278, -.12, 0], rot: [0, 0, .05] }); g.box(.03, .16, .40, { color: 0x10151a, pos: [.283, .02, 0], rot: [0, 0, .05] }); g.box(.09, .16, .2, { color: fl, pos: [.24, -.62, .24], rot: [.5, 0, .05] });
  g.on(HAL).blob([0, -.06, 0], [.16, .15, .17], { color: dk }); for (let i = -1; i < 2; i++) g.blob([i * .09, -.13, .10], [.055, .07, .08], { color: fl });
  // right arm: piston driven, over-grown claw
  g.on(UAR).blob([-.02, .02, 0], [.27, .24, .26], { color: dk }); g.limb(.70, [[0, .19, .2], [.3, .20, .21], [.8, .145, .15], [1.03, .14, .15]], { color: fl, seg: 9 }); g.tube([-.17, -.05, -.10], [-.16, -.56, -.12], .045, .045, 6, { color: st }); g.tube([-.16, -.5, -.12], [-.10, -.76, -.10], .028, .028, 6, { color: stT }); g.spike([-.14, .1, -.1], [-.8, 1, -.3], .34, .08, { color: dk, topColor: bone });
  g.on(FAR).limb(.72, [[-.06, .15, .16], [.25, .22, .23], [.7, .18, .19], [1.02, .15, .15]], { color: fl, seg: 9 }); g.limb(.72, [[.16, .235, .245], [.36, .24, .25], [.46, .22, .23]], { color: st, topColor: stT, seg: 9, flat: true }); g.blob([-.05, -.42, .17], [.06, .13, .05], { glow: VENT, ch: 1 }); g.spike([-.1, -.1, -.18], [-.4, .5, -1], .36, .08, { color: dk, topColor: bone });
  g.on(HAR).blob([0, -.06, 0], [.19, .17, .17], { color: dk }); for (let i = -1; i < 3; i++) g.spike([(i - .5) * .10, -.12, .08], [(i - .5) * .35, -.55, 1], .46, .06, { color: bone }); g.spike([.12, -.06, -.02], [1, -.5, .5], .30, .055, { color: bone });
  // hind legs
  for (const [t, s, f, sd] of [[THL, SHL, FTL, 1], [THR, SHR, FTR, -1]]) {
    g.on(t).limb(.48, [[-.1, .17, .19], [.15, .21, .24], [.6, .16, .18], [1.02, .115, .13]], { color: sd > 0 ? blk : fl, seg: 9 }); g.box(.24, .26, .06, { color: arm, topColor: armT, pos: [0, -.26, .19], rot: [-.1, 0, 0] });
    g.on(s).limb(.46, [[-.06, .12, .13], [.25, .135, .155, 0, -.02], [.7, .10, .11], [1.02, .09, .1]], { color: sd > 0 ? blk : fl, seg: 9 }); g.box(.19, .32, .07, { color: arm, topColor: armT, pos: [0, -.20, .13] }); g.on(f).loftZ([[-.13, .09, .08, 0, -.04], [.02, .12, .11, 0, -.02], [.2, .13, .065, 0, -.06], [.27, .09, .045, 0, -.075]], { color: blk, topColor: 0x3a4048, seg: 8, pw: 2.6 });
  }
  g.on(C_CB1).tube([0, .02, 0], [0, -.55, 0], .035, .028, 5, { color: blk }); g.box(.07, .1, .07, { color: st, pos: [0, -.56, 0] }); g.blob([0, -.63, 0], .042, { glow: [.5, 1.2, 2.4], ch: 3, ws: 6, hs: 5 }); g.on(C_CB2).tube([0, .02, 0], [0, -.42, 0], .03, .024, 5, { color: 0x6a2a22 }); g.box(.05, .07, .05, { color: st, pos: [0, -.43, 0] });
  return g.build();
}
class Chimera extends Boss {
  constructor(cache) { super(BOSS_KEYS[2], NCHIM, cache.get(BOSS_KEYS[2], chimeraGeo), { rim: RIM_BOSS, fill: .07, R: 2.6, cy: 1.3, D: D_CHIM, rough: .7 }); this.pend = [new Pend(.62), new Pend(.42)]; }
  /** knuckle on the floor */
  kn(T, i, sd, x, y, z, k) { mix3(T, i, sd * x, y + .20, z, k); mix3(T, i + 3, sd * .7, .15, -1, k); mix3(T, i + 6, 0, -1, .12, k); }
  base(T, e, t) {
    const w = this.w, L = 2.2, ph = (e.gait || 0) / L, br = sin(t * 1.8), s1 = sin(TAU * ph); T.fill(0); T[GL0] = 1.1 + .1 * sin(t * 9); T[GL1] = .8 + .25 * sin(t * 2.2); T[GL3] = sin(t * 23) * sin(t * 7.3) > .4 ? 2 : .3; T[MSL] = T[MSR] = 1; T[JAW] = .22 + .12 * br;
    hips(T, .04 * sin(t * .6), .96 + .012 * br, -.50, .40, .04, 0); foot(T, FL, .32, 0, -.40, 0, .3); foot(T, FR, -.34, 0, -.62, 0, -.4); const c = walkLegs(T, this, ph, L * .9, .60, .17, .28, w, { bob: .04, drop: .01, hw: .12, hr: .06, sway: .07, heel: .6, fz: -.5 });
    chest(T, .42 + .03 * br, .05 * sin(t * .5) - .10 * c * w, .05 * s1 * w); head(T, -.72 + .03 * br, .5 * noise1(t * .7, 3) * (1 - w * .7), .1 * sin(t * 1.1));
    for (const s of [1, -1]) { gait(ph + (s > 0 ? .62 : .12), L * .9, .60, .24); this.kn(T, s > 0 ? LX : RX, s, .80 + this.dx * gz * w * s, gy * w, lerp(s > 0 ? .62 : .44, .52 + this.dz * gz, w), 1); }
  }
  hind(T, y, z, k, a = -.3, b = -.62) { foot5(T, FL, .36, 0, a, 0, .3, k); foot5(T, FR, -.38, 0, b, 0, -.4, k); T[HY] = lerp(T[HY], y, k); T[HZ] = lerp(T[HZ], z, k); T[HX] *= 1 - k; }
  slamWind(T, p, t) {
    const k = kfs(p, 0, .55), d = Math.pow(kfs(p, .86, 1), 1.4), tr = k * (1 - d) * sin(t * 58) * .02; this.hind(T, lerp(1.02, .80, d), lerp(-.34, -.05, d), k, -.05, -.5); T[HP] = lerp(lerp(.4, -.16, k), .5, d); chest(T, lerp(lerp(.42, -.22, k), .55, d), 0, 0); head(T, lerp(lerp(-.72, .15, k), -.85, d), 0, 0);
    mix3(T, LX, .50 + tr, 3.05, -.12, k); mix3(T, RX, -.50 + tr, 3.12, -.16, k); mix3(T, LPX, 1, 0, .6, k); mix3(T, RPX, -1, 0, .6, k); mix3(T, LDX, 0, .8, -.5, k); mix3(T, RDX, 0, .8, -.5, k); this.kn(T, LX, 1, .42, .06, 1.42, d); this.kn(T, RX, -1, .42, .06, 1.42, d); T[JAW] = lerp(.2, 1.1, k); T[GL1] = 1 + 1.7 * k; T[GL0] = 1 + k;
  }
  slam(T, p) { const s = (1 - p) * sin(p * 40) * .03; this.hind(T, .78 + s, -.05, 1, -.05, -.5); T[HP] = .52; chest(T, .58 + s, 0, 0); head(T, -.85, 0, 0); this.kn(T, LX, 1, .42, .04, 1.42, 1); this.kn(T, RX, -1, .42, .04, 1.42, 1); T[JAW] = 1; T[GL1] = lerp(2.4, 1, p); }
  chargeWind(T, p, t) { const k = kfs(p, 0, .35), a = t * 12, pw = kfs(p, .2, .35); this.hind(T, .74, -.66, k, -.55, -.80); T[HP] = lerp(.4, .58, k); chest(T, lerp(.42, .48, k), .1 * k, 0); head(T, -.86, -.1 * k + .04 * sin(t * 27), 0); this.kn(T, LX, 1, .84, 0, .50, k); this.kn(T, RX, -1, .78, pw * max(0, cos(a)) * .26, .40 - .30 * sin(a) * pw, k); T[JAW] = lerp(.2, .8, k); T[GL0] = 1 + 1.2 * k; T[GL1] = 1 + 1.2 * k + .5 * k * sin(t * 26); }
  charge(T, p, t, e) {
    const ph = (e.gait || 0) / 3.4, cy = cos(TAU * ph), sy = sin(TAU * ph); T[HX] = 0; T[HY] = .92 + .10 * sy; T[HZ] = -.46; T[HP] = .46 - .14 * cy; T[HW] = 0; T[HR] = 0; chest(T, .42 + .26 * cy, -.1, 0); head(T, -.82 - .1 * cy, .08, 0);
    for (let k = 0; k < 2; k++) { const i = k ? FR : FL, s = k ? -1 : 1; gait(ph + .5 + k * .1, 3.4, .30, .34, .9); foot(T, i, s * .3, gy, -.42 + gz, gp, 0); gait(ph + k * .12, 3.4, .32, .42); this.kn(T, k ? RX : LX, s, .66, gy, .52 + gz * .9, 1); } T[JAW] = 1; T[GL0] = 2; T[GL1] = 2.2;
  }
  stunned(T, p, t) { const k = 1 - kfs(p, .75, 1), s = sin(t * 3.4), c = cos(t * 3.4); this.hind(T, .82, -.42, k); T[HX] += .09 * s * k; T[HR] = .08 * s * k; T[HP] = lerp(.4, .5, k); T[CR] = .14 * c * k; T[CP] = lerp(.42, .52, k); head(T, lerp(-.72, -.25, k) + .14 * s, .4 * c * k, .35 * s * k); this.kn(T, LX, 1, .88, 0, .66, k); this.kn(T, RX, -1, .86, 0, .70, k); T[JAW] = .8; T[GL0] = sin(t * 41) > 0 ? 1.1 : .15; T[GL1] = .4; T[GL3] = 2; }
  spitWind(T, p, t) { const k = kfs(p, 0, .6); this.hind(T, .98, -.52, k, -.3, -.7); T[HP] = lerp(.4, .06, k); chest(T, lerp(.42, .02, k), 0, 0); head(T, lerp(-.72, -.42, k), .05 * sin(t * 30) * k, 0); T[SWL] = k * (1 + .15 * sin(t * 26)); mix3(T, LX, 1.02, .85, .25, k); mix3(T, RX, -1.02, .80, .2, k); T[JAW] = .1; T[GL1] = 1 + 2.4 * k; T[GL0] = 1 + k; }
  spit(T, p) { const h = bell(p, -.01, .15, .5, 1); this.hind(T, .92, -.30, 1, -.25, -.65); T[HP] = .42; chest(T, .42, 0, 0); head(T, -.75 - .15 * h, 0, 0); this.kn(T, LX, 1, .90, 0, .72, 1); this.kn(T, RX, -1, .88, 0, .74, 1); T[JAW] = 1.5 * h; T[SWL] = .4 * (1 - p); T[GL1] = 1 + 1.6 * (1 - p); }
  summonWind(T, p, t) { const k = kfs(p, 0, .6); this.hind(T, .82, -.5, k); T[HP] = lerp(.4, .55, k); chest(T, lerp(.42, .6, k), 0, 0); head(T, lerp(-.72, -.2, k), 0, 0); T[GL1] = 1 + 1.6 * k; T[SWL] = .5 * k; T[GL0] = 1 + k * (sin(t * 34) > 0 ? 1.4 : -.6); }
  summon(T, p, t) { const k = bell(p, -.01, .12, .75, 1), j = sin(t * 47) * .02 * k; this.hind(T, 1.02, -.40, k, -.1, -.6); T[HP] = lerp(.4, -.05, k); chest(T, lerp(.42, -.26, k) + j, 0, j); head(T, lerp(-.72, -.45, k) + j * 2, j * 2, 0); mix3(T, LX, 1.45, 1.75, .25, k); mix3(T, LDX, .7, .7, .3, k); mix3(T, LPX, .3, -1, -.4, k); mix3(T, RX, -1.45, 1.80, .25, k); mix3(T, RDX, -.7, .7, .3, k); mix3(T, RPX, -.3, -1, -.4, k); T[JAW] = 1.5 * k; T[SWL] = .5 * k; T[GL1] = 1 + 2 * k; T[GL0] = 1 + 1.4 * k; }
  stagger(T, p) { const k = bell(p, -.01, .12, .4, 1); T[HP] -= .25 * k; T[HZ] -= .1 * k; T[CP] -= .35 * k; T[CW] += .35 * k; T[NW] += .5 * k; T[NR] += .3 * k; mix3(T, RX, -1.15, 1.0, .3, k); T[JAW] = 1; T[GL0] = sin(p * 90) > 0 ? 1.4 : .2; }
  dying(T, p, t) {
    const a = bell(p, -.01, .07, .2, .38), f = Math.pow(kfs(p, .30, .62), 1.5), b = p > .62 ? .03 * Math.exp(-(p - .62) * 28) * abs(sin((p - .62) * 55)) : 0; foot5(T, FL, .40, 0, lerp(-.35, -.95, f), 1.2 * f, .5, 1); foot5(T, FR, -.40, 0, lerp(-.6, -1.0, f), 1.2 * f, -.5, 1); T[HX] = 0; T[HY] = lerp(.96, .36, f) + b; T[HZ] = -.42; T[HP] = lerp(.4 - .5 * a, 1.12, f); T[HR] = .1 * f;
    chest(T, lerp(.42 - .4 * a, .32, f), .1 * f, lerp(.2 * a, .14, f)); head(T, lerp(-.72, -.55, f), .55 * f, .35 * f); mix3(T, LX, lerp(1.2, 1.15, f), lerp(1.3, .16, f), lerp(.4, .85, f), max(a, f)); mix3(T, RX, lerp(-1.2, -.85, f), lerp(1.4, .16, f), lerp(.3, 1.35, f), max(a, f)); mix3(T, LDX, .6, -.1, 1, f); mix3(T, RDX, -.1, -.1, 1, f); T[JAW] = 1.1;
    T[GL1] = lerp(2.6 + sin(t * 50), .08, kfs(p, .3, .95)); T[GL0] = p > .92 ? .04 : (sin(t * 37) * sin(t * 11) > -.2 ? 1.6 : .1) * (1 - p * .6); T[GL3] = p < .9 ? 2.2 * abs(sin(t * 33)) : 0;
  }
  flinch(T, f) { T[CP] -= .08 * f; T[NP] -= .12 * f; }
  fit(T, sim, e) { if (!(sim.level && sim.level.floorY)) return; conform(this, T, sim, e); if (T[LX + 1] < .5) T[LX + 1] += this.floorAt(sim, e, T[LX], T[LX + 2]); if (T[RX + 1] < .5) T[RX + 1] += this.floorAt(sim, e, T[RX], T[RX + 2]); }
  finish(t, dt) {
    const M = this.M, P = this.cur; solveHuman(this, P); eul(qa, P[JAW] * .5, 0, 0); mt1.compose(v1.set(0, -.04, .10), qa, sOne); M[16].multiplyMatrices(M[HEAD], mt1);
    this.pend[0].step(this, M[C_CB1], M[CHE], .42, .12, -.52, dt); this.pend[1].step(this, M[C_CB2], M[CHE], -.16, .0, .40, dt); this.glow.value.set(P[GL0], P[GL1], 1, P[GL3]);
  }
}

// ============================================================ manager
class Cache {
  constructor() { this.m = new Map(); }
  get(k, f) { let g = this.m.get(k); if (!g) this.m.set(k, g = f()); return g; }
  dispose() { for (const g of this.m.values()) g.dispose(); this.m.clear(); }
}
const FACTORY = {
  subject: (c, e) => new Subject(c, e), vermin: (c, e) => new Vermin(c, e), amorph: (c, e) => new Amorph(c, e),
  boss: (c, e) => e.variant === 1 ? new Matriarch(c, e) : e.variant === 2 ? new Chimera(c, e) : new Warden(c, e),
};
export function createActors(scene) {
  const cache = new Cache(), live = new Map(), pool = new Map(); let player = null, tick = 0;
  const release = (m) => { scene.remove(m.group); let a = pool.get(m.key); if (!a) pool.set(m.key, a = []); a.push(m); };
  const keyOf = (e) => e.kind === 'subject' ? SUBJ_KEYS[(e.variant | 0) % 4] : e.kind === 'vermin' ? VERM_KEYS[(e.variant | 0) % 2] : e.kind === 'amorph' ? 'amorph' : BOSS_KEYS[(e.variant | 0) % 3];
  return {
    update(dt, t, sim) {
      tick++; const p = sim.player;
      if (p) { if (!player) { player = new Survivor(cache); } if (!player.group.parent) scene.add(player.group); if (player.ent !== p) { player.ent = p; player.reset(p); player.reset2(); } player.update(dt, t, p, sim); }
      else if (player && player.group.parent) scene.remove(player.group);
      const E = sim.enemies || [];
      for (let i = 0; i < E.length; i++) {
        const e = E[i]; let m = live.get(e.id); const k = keyOf(e);
        if (m && (m.key !== k || m.ent !== e)) { release(m); live.delete(e.id); m = null; }
        if (!m) { const a = pool.get(k); m = a && a.length ? a.pop() : FACTORY[e.kind](cache, e); m.ent = e; m.reset(e); m.acquire(e, sim); live.set(e.id, m); scene.add(m.group); }
        m.tick = tick; m.update(dt, t, e, sim);
      }
      for (const [id, m] of live) if (m.tick !== tick) { live.delete(id); m.ent = null; release(m); }
    },
    getFlare(out) { return player ? out.copy(player.flarePos) : out.set(0, 2.3, 0); },
    getBlade(a, b) { if (player) { a.copy(player.b0); b.copy(player.b1); } return a; },
    clear() { for (const m of live.values()) { m.ent = null; release(m); } live.clear(); if (player) { player.ent = null; scene.remove(player.group); } },
    dispose() { this.clear(); for (const a of pool.values()) for (const m of a) m.dispose(); pool.clear(); if (player) player.dispose(); player = null; cache.dispose(); },
  };
}
