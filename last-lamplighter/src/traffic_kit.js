// Shared by horses, vehicles, the train and the steamship: a builder of rigidly skinned geometry, painted surfaces with wear and glow, small bone maths.
// Everything is authored in REST coordinates (origin on the ground, front +z, left +x); a bone matrix moves its part from there, so bones need no inverses.
import { THREE, patchMaterial, lerp, TAU } from './shared.js';
export { THREE } from './shared.js';

export const PI = Math.PI, { sin, cos, abs, max, min, sqrt, floor, exp, atan2, hypot } = Math;
export const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
export const fract = x => x - floor(x), noise = (t, s) => (sin(t + s) + sin(t * 2.17 + s * 1.7) * .6 + sin(t * .53 + s * 2.9) * .8) / 2.4;

// ============================================================ geometry
export const BLACK = 0x1b1c1f, IRON = 0x34383c, STEEL = 0x7e8082, BRASS = 0x9c8048, WOOD = 0x6d553e, WOOD2 = 0x7f6850, OAK = 0x7a5b3c, HOOF = 0x2c2824, SKIN = 0xa9826a, ROPE = 0x8a7a5c, CANVAS = 0x8d877a, STRAW = 0x9a8452;
export const FLAME = [3, 1.75, .62], PANE = [1.35, .7, .25], DIM = [.62, .33, .13]; // emissive colours at lamp.level 1
export const MAT = { paint: 1, wood: 2, cloth: 3 };
export const _c = new THREE.Color(), _m = new M4(), _nm = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new Q4(), _p = new V3(), _one = new V3(1, 1, 1), _a = new V3(), _b = new V3(), _n = new V3(), _up = new V3(0, 1, 0), _x = new V3(1, 0, 0);
export class Build {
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
export const FONT = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 27, 17], Y: [17, 17, 10, 4, 4, 4, 4], '&': [12, 18, 20, 8, 21, 18, 13] };
FONT.J = [7, 2, 2, 2, 2, 18, 12]; FONT.X = [17, 17, 10, 4, 10, 17, 17]; FONT.Q = [14, 17, 17, 17, 21, 18, 13]; FONT.Z = [31, 1, 2, 4, 8, 16, 31]; FONT['1'] = [4, 12, 4, 4, 4, 4, 14]; FONT['2'] = [14, 17, 1, 6, 8, 16, 31]; FONT['3'] = [30, 1, 1, 14, 1, 1, 30]; FONT['4'] = [2, 6, 10, 18, 31, 2, 2]; FONT['7'] = [31, 1, 2, 4, 8, 8, 8]; FONT['.'] = [0, 0, 0, 0, 0, 12, 12];

// ============================================================ materials
export const RIM = { color: 0x9ab4e8, strength: .5, power: 2.5 }, CUT = 1.6;
function finish(mat, key, more) { const base = mat.onBeforeCompile, k0 = mat.customProgramCacheKey; mat.onBeforeCompile = sh => { base(sh); more?.(sh); }; mat.customProgramCacheKey = () => k0() + key; return mat; }
export const horseMat = () => patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 }), { rim: RIM, cutaway: CUT });
/** black inverted hull, as thick as the attribute aOut */
export function hullMat(cut = CUT) { const m = finish(patchMaterial(new THREE.MeshBasicMaterial({ color: 0x040507 }), { cutaway: cut }), 'horsehull', sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal*aOut;').replace('#include <common>', '#include <common>\nattribute float aOut;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvec3 normal = vec3(0.,1.,0.);'); }); // the light map in patchMaterial asks for a normal, basic materials have none
  m.side = THREE.BackSide; return m; }
/** paint, wood, cloth and metal with wear and dirt; glow: x lanterns, y windows, z furnace (channel 2); lan: the lantern that spills light on the body (w = strength, negative: a strip along z) */
export function vehicleMat(u, cut = CUT, rim = .34) {
  return finish(patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05 }), { rim: { ...RIM, strength: rim }, cutaway: cut }), 'vehicle', sh => {
    sh.uniforms.uGl = u.glow; sh.uniforms.uLan = u.lan; sh.uniforms.uDirt = u.dirt;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlow; varying vec4 vGl; varying vec3 vBp, vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = aGlow; vBp = position; vBn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vGl; varying vec3 vBp, vBn; uniform vec3 uGl; uniform vec4 uLan; uniform float uDirt;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { bool glows = vGl.r > 0.; float mt = glows ? 0. : vGl.a, a = n3(vBp*5.), b = n3(vBp*19.+4.7);
        if (mt > .5 && mt < 1.5) { diffuseColor.rgb *= .8+.25*a+.12*b; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.45+vec3(.05,.04,.03), uDirt*smoothstep(.6,.8,a*.55+b*.45)); }
        else if (mt > 1.5 && mt < 2.5) diffuseColor.rgb *= .62+.35*n3(vBp*vec3(17.,17.,1.3))+.35*a;
        else if (mt > 2.5 && mt < 3.5) diffuseColor.rgb *= .78+.3*a+.14*b;
        if (!glows) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12,.105,.09), (.2+.5*uDirt)*(mt > 3.5 ? .5*b : smoothstep(1.15,.1,vBp.y+b*.35))); }`)
      .replace('#include <opaque_fragment>', `{ float g = vGl.a < .5 ? uGl.x : vGl.a < 1.5 ? uGl.y : uGl.z; if (vGl.r > 0.) outgoingLight = vGl.rgb*g;
        vec3 d = vec3(uLan.x*sign(vBp.x), uLan.yz)-vBp; if (uLan.w < 0.) d.z = 0.; float q = dot(d,d); outgoingLight += diffuseColor.rgb*vec3(1.,.55,.2)*uGl.x*abs(uLan.w)*max(0.,.3+.7*dot(normalize(vBn),d/sqrt(q+.001)))/(1.+9.*q); }
        #include <opaque_fragment>`);
  });
}

export const _T = new M4(), _v = new V3(), _w = new V3();
/** out = parent, turned about point p (rest coordinates) */
export function piv(out, parent, p, rx, ry = 0, rz = 0, dx = 0, dy = 0, dz = 0) { _T.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')); const e = _T.elements; _v.set(p[0], p[1], p[2]).applyMatrix4(_T); e[12] = p[0] + dx - _v.x; e[13] = p[1] + dy - _v.y; e[14] = p[2] + dz - _v.z; return parent ? out.multiplyMatrices(parent, _T) : out.copy(_T); }
export function makeSkinned(geo, mat, n, r, cy, cz) {
  const bones = Array.from({ length: n }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), sk = new THREE.Skeleton(bones, bones.map(() => new M4())), m = new THREE.SkinnedMesh(geo, mat);
  m.bindMode = 'detached'; m.bind(sk, new M4()); m.boundingSphere = new THREE.Sphere(new V3(0, cy, cz), r); m.castShadow = m.receiveShadow = true; return { m, B: bones.map(b => b.matrixWorld), sk };
}
export const hexk = (h, k) => new THREE.Color(h).multiplyScalar(k).getHex();
