// Mesh kit of gear.js: a small vertex buffer with a transform stack and worn-edged primitives, and the materials (iron and wood, lantern glass, pipes that
// come alive, sprites). Everything is built from code; colours are linear [r,g,b].
// attribute aS: x = 0 plain | .3 metal right beside a flame | n>0 glass of lamp channel n | 100+n iron of lamp n, 200+n the same beside its flame | -n = pipe channel n; y = roughness; z = rust 0..1 | kind of glass | way along the pipe (+1000 = a joint)
import { THREE, patchMaterial, uniforms, clamp, lerp, TAU } from './shared.js';

export const N_CH = 36, N_PI = 48; // lamp and pipe channels per level; 0 = none
const _col = new THREE.Color();
export const C = hex => { _col.set(hex); return [_col.r, _col.g, _col.b]; };
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ------------------------------------------------------------------ geometry kit
class Buf {
  constructor(cap = 6000) { this.n = 0; this.cap = cap; this.p = new Float32Array(cap * 3); this.nn = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3); this.s = new Float32Array(cap * 3); }
  grow() { this.cap *= 2; for (const k of ['p', 'nn', 'c', 's']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; } }
  geometry() {
    const g = new THREE.BufferGeometry(), at = (k, name, sz) => g.setAttribute(name, new THREE.BufferAttribute(this[k].slice(0, this.n * sz), sz));
    at('p', 'position', 3); at('nn', 'normal', 3); at('c', 'color', 3); at('s', 'aS', 3); g.computeBoundingSphere(); this.n = 0; return g;
  }
}
let B = new Buf(90000);
let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; const stack = [];
/** local frame: translate, then rotate by Ry * Rx * Rz */
export const push = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) => {
  stack.push(M); const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz), m = M, o = new Array(12);
  const r = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx];
  for (let i = 0; i < 3; i++) { const a = m[i * 4], b = m[i * 4 + 1], c = m[i * 4 + 2]; for (let j = 0; j < 3; j++) o[i * 4 + j] = (a * r[j] + b * r[3 + j] + c * r[6 + j]) * s; o[i * 4 + 3] = a * x + b * y + c * z + m[i * 4 + 3]; }
  M = o;
};
export const pop = () => { M = stack.pop(); };
export const at = (x, y, z, ry, rx, rz, fn) => { push(x, y, z, ry, rx, rz); fn(); pop(); };

// lamp channel, kind of light (0 gas mantle, 1 oil flame, 2 milk glass, 3 arc globe, 4 coals, 5 lens), rust 0..1, y of the ground (for the dirt gradient), head = close to a flame, pipe = [channel, x, z, dx, dz, s0, (dy, y)] or null, own = channel of the lamp this iron belongs to: the way along the pipe is s0 + (p - (x,y,z)) . d, joint
export const st = { em: 0, kind: 0, rust: .3, ground: 0, head: 0, pipe: null, joint: 0, own: 0 };
/** what was built since the last call, as a geometry */
export const take = () => B.geometry(), built = () => B.n;
/** everything built inside fn is glass lit by the flame of lamp channel ch */
export const em = (ch, fn, kind = 0) => { const a = st.em, k = st.kind; st.em = ch; st.kind = kind; fn(); st.em = a; st.kind = k; };
/** stretched along the local axes */
export const scl = (x, y, z, fn) => { const m = M; stack.push(M); M = [m[0] * x, m[1] * y, m[2] * z, m[3], m[4] * x, m[5] * y, m[6] * z, m[7], m[8] * x, m[9] * y, m[10] * z, m[11]]; fn(); pop(); };
let nmOf = null; const NM = new Float64Array(9);
const normalM = () => { const m = M; nmOf = m; const c = (i, a, b, d, e) => { NM[i] = m[a] * m[b] - m[d] * m[e]; }; c(0, 5, 10, 6, 9); c(1, 6, 8, 4, 10); c(2, 4, 9, 5, 8); c(3, 2, 9, 1, 10); c(4, 0, 10, 2, 8); c(5, 1, 8, 0, 9); c(6, 1, 6, 2, 5); c(7, 2, 4, 0, 6); c(8, 0, 5, 1, 4); if (m[0] * NM[0] + m[1] * NM[1] + m[2] * NM[2] < 0) for (let i = 0; i < 9; i++) NM[i] *= -1; };
const V = new Float64Array(48);
export const vtx = (i, x, y, z, nx, ny, nz) => {
  const o = i * 6, m = M; if (nmOf !== m) normalM(); V[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; V[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; V[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  const a = NM[0] * nx + NM[1] * ny + NM[2] * nz, b = NM[3] * nx + NM[4] * ny + NM[5] * nz, c = NM[6] * nx + NM[7] * ny + NM[8] * nz, l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
  V[o + 3] = a * l; V[o + 4] = b * l; V[o + 5] = c * l;
};
/** triangle from temp vertices; winding follows the normals */
export const tri = (a, b, c, col, ro) => {
  if (B.n + 3 > B.cap) B.grow(); const A = a * 6, D = b * 6, E = c * 6;
  const ux = V[D] - V[A], uy = V[D + 1] - V[A + 1], uz = V[D + 2] - V[A + 2], vx = V[E] - V[A], vy = V[E + 1] - V[A + 1], vz = V[E + 2] - V[A + 2];
  const flip = (uy * vz - uz * vy) * (V[A + 3] + V[D + 3] + V[E + 3]) + (uz * vx - ux * vz) * (V[A + 4] + V[D + 4] + V[E + 4]) + (ux * vy - uy * vx) * (V[A + 5] + V[D + 5] + V[E + 5]) < 0;
  for (let i = 0; i < 3; i++) {
    const o = i === 0 ? A : (i === 1) !== flip ? D : E, n = B.n++, n3 = n * 3, n4 = n3, ny = V[o + 4], h = clamp((V[o + 1] - st.ground) * 1.8, 0, 1), k = st.em ? 1 : (ny > .5 ? 1.12 : ny < -.4 ? .6 : 1) * (.66 + .34 * h);
    for (let j = 0; j < 3; j++) { B.p[n3 + j] = V[o + j]; B.nn[n3 + j] = V[o + 3 + j]; B.c[n3 + j] = col[j] * k; }
    const q = st.pipe; B.s[n4 + 1] = ro; if (q && !st.em) { B.s[n4] = -q[0]; B.s[n4 + 2] = Math.max(0, q[5] + (V[o] - q[1]) * q[3] + (V[o + 2] - q[2]) * q[4] + (q[6] ? (V[o + 1] - q[7]) * q[6] : 0)) + (st.joint ? 1000 : 0); } else { B.s[n4] = st.em || (st.own ? 100 + st.own + (st.head ? 100 : 0) : st.head ? .3 : 0); B.s[n4 + 2] = st.em ? st.kind : st.rust; }
  }
};
export const quad = (col, ro) => { tri(0, 1, 2, col, ro); tri(0, 2, 3, col, ro); };
export const edge = col => { const l = (col[0] + col[1] + col[2]) / 3; return mix(mul(col, 1.6), [l * 1.9 + .05, l * 1.9 + .05, l * 1.95 + .05], .55); };
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], _p = [0, 0, 0], _n = [0, 0, 0];
/** box with worn chamfers. y = BOTTOM. o: {r:[rx,ry,rz] about the centre, c: chamfer, tx,tz: top scale, sx,sz: top shift, ro} */
export const box = (w, h, d, x, y, z, col, o = {}) => {
  const H = [w / 2, h / 2, d / 2], c = Math.min(o.c ?? (Math.min(w, h, d) > .11 ? .028 : 0), w * .3, h * .3, d * .3), r = o.r, ro = o.ro ?? .8, tx = o.tx ?? 1, tz = o.tz ?? 1, sx = o.sx || 0, sz = o.sz || 0, ed = st.em ? col : edge(col);
  push(x, y + h / 2, z, r ? r[1] : 0, r ? r[0] : 0, r ? r[2] : 0);
  const pt = i => { const k = (_p[1] + H[1]) / h; vtx(i, _p[0] * lerp(1, tx, k) + sx * k, _p[1], _p[2] * lerp(1, tz, k) + sz * k, _n[0], _n[1], _n[2]); };
  for (const [a, b, e, s] of FACES) { _n[0] = _n[1] = _n[2] = 0; _n[a] = s; for (let i = 0; i < 4; i++) { _p[a] = s * H[a]; _p[b] = (i === 1 || i === 2 ? 1 : -1) * (H[b] - c); _p[e] = (i > 1 ? 1 : -1) * (H[e] - c); pt(i); } quad(col, ro); }
  if (c > .004) {
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3; for (let k = 0; k < 4; k++) { const sa = k & 1 ? 1 : -1, sb = k & 2 ? 1 : -1; if (!r && (sa < 0 && a === 1 || sb < 0 && b === 1)) continue; _n[e] = 0; _n[a] = sa; _n[b] = sb; for (let i = 0; i < 4; i++) { const f = i < 2; _p[e] = (i === 1 || i === 2 ? 1 : -1) * (H[e] - c); _p[a] = sa * (f ? H[a] : H[a] - c); _p[b] = sb * (f ? H[b] - c : H[b]); pt(i); } quad(ed, ro); } }
    for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; if (!r && s[1] < 0) continue; for (let a = 0; a < 3; a++) _n[a] = s[a]; for (let i = 0; i < 3; i++) { for (let a = 0; a < 3; a++) _p[a] = s[a] * (a === i ? H[a] : H[a] - c); pt(i); } tri(0, 1, 2, ed, ro); }
  }
  pop();
};
/** surface of revolution about y (ax 'x' | 'z': about that axis, growing towards +). prof = [[r, y, colour?], ...] */
export const lathe = (prof, seg, x, y, z, col, o = {}) => {
  push(x, y, z, o.ry || 0, o.ax === 'z' ? Math.PI / 2 : o.rx || 0, o.ax === 'x' ? -Math.PI / 2 : o.rz || 0); const ro = o.ro ?? .8, inn = o.inside ? -1 : 1, ph = o.ph ?? .5;
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1, cc] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-5) continue; const nr = (y1 - y0) / l * inn, ny = -(r1 - r0) / l * inn;
    for (let k = 0; k < seg; k++) {
      const a = (k + ph) / seg * TAU, b = (k + 1 + ph) / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), m = (a + b) / 2, f = o.flat, na = f ? Math.cos(m) : ca, ma = f ? Math.sin(m) : sa, nb = f ? na : cb, mb = f ? ma : sb;
      vtx(0, ca * r0, y0, sa * r0, na * nr, ny, ma * nr); vtx(1, cb * r0, y0, sb * r0, nb * nr, ny, mb * nr); vtx(2, cb * r1, y1, sb * r1, nb * nr, ny, mb * nr); vtx(3, ca * r1, y1, sa * r1, na * nr, ny, ma * nr);
      if (r0 > 1e-4) tri(0, 1, 2, cc || col, ro); if (r1 > 1e-4) tri(0, 2, 3, cc || col, ro);
    }
  } pop();
};
/** capped cylinder with worn rim; (x,y,z) = its base */
export const cyl = (r0, r1, h, seg, x, y, z, col, o = {}) => { const c = r1 > .06 ? .022 : 0, e = st.em ? col : edge(col); lathe([[0, 0], [r0, 0], [r1, h - c], [r1 - c, h, e], [0, h]], seg, x, y, z, col, o); };
const _A = [0, 0, 0];
/** tube along points, radius number or f(t) */
export const tube = (pts, rad, seg, col, ro = .8) => {
  const n = pts.length, R = []; let px = 0, py = 0, pz = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, tz = (b[2] - a[2]) / l;
    if (!i) { if (Math.abs(ty) > .8) px = 1; else py = 1; } const dt = px * tx + py * ty + pz * tz; px -= tx * dt; py -= ty * dt; pz -= tz * dt; const m = Math.hypot(px, py, pz) || 1; px /= m; py /= m; pz /= m;
    const bx = ty * pz - tz * py, by = tz * px - tx * pz, bz = tx * py - ty * px, r = typeof rad === 'function' ? rad(i / (n - 1)) : rad, ring = [];
    for (let k = 0; k < seg; k++) { const an = k / seg * TAU, c = Math.cos(an), s = Math.sin(an), nx = px * c + bx * s, ny = py * c + by * s, nz = pz * c + bz * s; ring.push([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz]); } R.push(ring);
  }
  const v = (i, q) => vtx(i, q[0], q[1], q[2], q[3], q[4], q[5]);
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const q = (k + 1) % seg; v(0, R[i][k]); v(1, R[i][q]); v(2, R[i + 1][q]); v(3, R[i + 1][k]); quad(col, ro); }
  for (const e of [0, n - 1]) { const p = pts[e], t = pts[e ? n - 2 : 1]; for (let j = 0; j < 3; j++) _A[j] = p[j] - t[j]; for (let k = 1; k < seg - 1; k++) { const q = [R[e][0], R[e][k], R[e][k + 1]]; for (let j = 0; j < 3; j++) vtx(j, q[j][0], q[j][1], q[j][2], _A[0], _A[1], _A[2]); tri(0, 1, 2, col, ro); } }
};
/** smooth (Catmull-Rom) cable */
export const hose = (pts, rad, col, seg = 5, st = 4) => {
  const out = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)]; for (let k = 0; k < st; k++) { const t = k / st, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } }
  out.push(pts[n - 1]); tube(out, rad, seg, col);
};
/** square bar from a to b */
export const beam = (a, b, w, h, col, o = {}) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz); push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz), -Math.asin(dy / l), o.roll || 0); box(w, h, l, 0, -h / 2, 0, col, o); pop(); };
/** convex side profile [[z,y],...] extruded along x, centred at x */
export const prism = (prof, len, x, y, z, col, o = {}) => {
  const n = prof.length, e = edge(col), ro = o.ro ?? .85; push(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0); let cz = 0, cy = 0; for (const p of prof) { cz += p[0] / n; cy += p[1] / n; }
  for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n]; let nz = b[1] - a[1], ny = a[0] - b[0]; if (nz * ((a[0] + b[0]) / 2 - cz) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nz = -nz; ny = -ny; } const L = len / 2; vtx(0, -L, a[1], a[0], 0, ny, nz); vtx(1, L, a[1], a[0], 0, ny, nz); vtx(2, L, b[1], b[0], 0, ny, nz); vtx(3, -L, b[1], b[0], 0, ny, nz); quad(b[2] ? e : col, ro); }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n], X = s * len / 2; vtx(0, X, cy, cz, s, 0, 0); vtx(1, X, a[1], a[0], s, 0, 0); vtx(2, X, b[1], b[0], s, 0, 0); tri(0, 1, 2, col, ro); }
  pop();
};
const BAS = { '+z': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], '+x': [[0, 0, -1], [0, 1, 0], [1, 0, 0]], '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], '+y': [[1, 0, 0], [0, 0, -1], [0, 1, 0]] };
/** flat convex polygon painted on a surface: pts in the plane of the face, (x,y,z) a point on it, o.l = layer, o.a = angle */
export const poly = (pts, x, y, z, face, col, o = {}) => {
  const [U, W, N] = BAS[face], f = .012 + (o.l || 0) * .007, ca = Math.cos(o.a || 0), sa = Math.sin(o.a || 0);
  const pv = (i, p) => { const u = p[0] * ca - p[1] * sa, v = p[0] * sa + p[1] * ca; vtx(i, x + U[0] * u + W[0] * v + N[0] * f, y + U[1] * u + W[1] * v + N[1] * f, z + U[2] * u + W[2] * v + N[2] * f, N[0], N[1], N[2]); };
  for (let i = 1; i < pts.length - 1; i++) { pv(0, pts[0]); pv(1, pts[i]); pv(2, pts[i + 1]); tri(0, 1, 2, col, o.ro ?? .88); }
};
export const dec = (w, h, x, y, z, face, col, o) => poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, z, face, col, o);
export const disc = (r, x, y, z, face, col, o = {}, seg = 9) => { const p = []; for (let i = 0; i < seg; i++) { const a = (i + .5) / seg * TAU, k = o.rg ? 1 + (o.rg.next() - .5) * .6 : 1; p.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); } poly(p, x, y, z, face, col, o); };

// ------------------------------------------------------------------ materials
const NOISE = `float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0.,1.); return mix(mix(mix(h31(i),h31(i+e.yxx),f.x),mix(h31(i+e.xyx),h31(i+e.yyx),f.x),f.y),mix(mix(h31(i+e.xxy),h31(i+e.yxy),f.x),mix(h31(i+e.xyy),h31(i+e.yyy),f.x),f.y),f.z); }`;
/** one lit material for everything. A vertex with a lamp channel is lantern glass: the shader looks along the view ray for the flame (uFl = x,y,z,brightness of the lamp),
 *  so the flame hangs inside the lantern and the panes glow around it; at brightness 0 it is sooty glass with a cold sheen. A vertex with a pipe channel carries its way along
 *  the pipe; uPi = live, length, net (0 gas 1 steam 2 water 3 shaft 4 wire). */
export const litMaterial = (u, cutaway) => {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05 }), { cutaway }), prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = sh => {
    prev(sh); sh.uniforms.uFl = u.uFl; sh.uniforms.uPi = u.uPi; sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aS; uniform vec4 uFl[${N_CH}]; uniform vec4 uPi[${N_PI}]; varying vec4 vFl; varying vec3 vO,vS;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position; vS=aS; vFl=aS.x<-.5 ? uPi[int(.5-aS.x)] : uFl[int(mod(max(aS.x,0.),100.)+.5)];')
      .replace('vec4 cw = vec4(transformed,1.);', 'vec4 cw = vec4(transformed,1.);\n#ifdef USE_BATCHING\ncw = batchingMatrix*cw;\n#endif\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vFl; varying vec3 vO,vS; uniform float uTime; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 emC=diffuseColor.rgb; bool isE=vS.x>.5&&vS.x<99., isP=vS.x<-.5; float rus=isP?.34:vS.z;
        if(isE) diffuseColor.rgb=vS.z>3.5&&vS.z<4.5 ? emC : vec3(.05,.06,.072)*(vS.z>1.5?2.6:1.);
        else { float n=n3(vO*2.3), m=n3(vO*7.), s=n3(vO*vec3(9.,1.4,9.)); diffuseColor.rgb*=.72+.32*n+.28*m; diffuseColor.rgb*=1.-.22*smoothstep(.55,.85,s);
          float r=smoothstep(.66-.42*rus,.78-.42*rus,n*.55+m*.25+s*.2)*step(.02,rus); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.082,.048)*(.55+.9*m),r*.65); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vS.y;')
      .replace('#include <opaque_fragment>', `
        { float L=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)); if(vS.x>.1&&vS.x<.5||vS.x>199.) outgoingLight/=1.+max(0.,L-.05)*5.; else outgoingLight/=1.+max(0.,L-.28)*1.9; } // iron right beside a flame must not burn out
        if(vS.x>99.){ vec3 nw=inverseTransformDirection(normalize(normal),viewMatrix); float lv=min(vFl.w,1.), e=1.-clamp(dot(nw,uCutV),0.,1.), h=vFl.y-vCutW.y; // what the pavement throws back at a lit lamp; a cold edge on one that waits
          outgoingLight+=diffuseColor.rgb*vec3(1.,.64,.35)*lv*(.16+.3*smoothstep(.5,3.6,h))*(.75-.25*nw.y)+vec3(.05,.075,.115)*(1.-lv)*(e*e*.9+.12*max(0.,nw.y)+.1*smoothstep(1.2,0.,h)); }
        if(isP){ float jo=step(500.,vS.z), s=vS.z-jo*1000., lv=vFl.x, len=vFl.y, x=s-(lv*(len+1.6)-.8), go=smoothstep(0.,.04,lv)*(1.-smoothstep(.96,1.,lv)), up=.45+.55*max(0.,inverseTransformDirection(normalize(normal),viewMatrix).y);
          float p=(exp(-x*x*3.5)+.45*exp(min(x,0.)*.9)*step(x,0.))*go, on=1.-smoothstep(-.6,.4,x); on*=step(.001,lv);
          if(vFl.z<.5) outgoingLight+=vec3(1.,.5,.19)*up*(p*.3+on*jo*(.075+.02*sin(uTime*1.3+s)));
          else if(vFl.z<1.5) outgoingLight+=vec3(.74,.8,.86)*up*(p*.32+on*(.018+jo*.04+.03*smoothstep(.55,.9,n3(vec3(s*.8-uTime*.9,1.,2.)))));
          else if(vFl.z<2.5) outgoingLight+=vec3(.34,.5,.66)*up*(p*.4+on*(.02+.07*smoothstep(.55,.85,n3(vec3(s*1.6-uTime*2.2,3.,1.)))));
          else if(vFl.z>3.5) outgoingLight+=vec3(.55,.75,1.)*up*(exp(-x*x*9.)*go*.8+on*jo*.03); }
        if(isE){ vec3 R=vec3(.70710678,0.,-.70710678), U=cross(uCutV,R), d=vCutW-vFl.xyz; vec2 s=vec2(dot(d,R),dot(d,U)); float lv=vFl.w, g=dot(s,s), a=0., core=0., nz=clamp(normalize(normal).z,0.,1.), big=1.+.45*max(0.,lv-1.), dead=1.-min(lv*1.5,1.);
          float wob=n3(vec3(vFl.xz*3.,uTime*4.))-.5; vec3 hot=vec3(3.,2.3,1.3), wick=vec3(0.);
          if(vS.z>4.5){ float rr=length(vO.xy), ri=.5+.5*sin(rr*70.); core=1.-smoothstep(.05,.1,length(s)); a=(.5+.5*ri)*(.35+1.3*exp(-rr*rr*30.)); wick=vec3(.035,.05,.07)*ri; }
          else if(vS.z>3.5){ float n=n3(vO*7.+vec3(0.,uTime*.25,0.)), m=n3(vO*15.); a=0.; outgoingLight+=mix(vec3(.5,.07,.012),vec3(2.4,1.,.26),smoothstep(.4,.8,n))*(.35+.8*m)*min(lv,1.3)*smoothstep(.22,.62,n); }
          else if(vS.z>2.5){ float buzz=.94+.06*sin(uTime*61.+vS.x)*sin(uTime*37.); s+=vec2(wob*.05,.03); core=1.-smoothstep(.05,.095*big,length(s)); hot=vec3(3.1,2.9,2.5); a=(.42+.75*exp(-g*16.))*(.6+.4*nz)*buzz; wick=vec3(.05,.065,.085)*pow(1.-nz,1.6)*2.; }
          else if(vS.z>1.5){ a=(.75+.5*exp(-g*10.)); }
          else if(vS.z>.5){ float y=(s.y+.1)/(.28*big); s.x-=wob*.06*max(y,0.); float w=.085*big*sqrt(max(y,.001))*(1.25-y)+.001; core=(1.-smoothstep(.6,1.,abs(s.x)/w))*step(0.,y)*step(y,1.15); a=.24+.95*exp(-g*20.); wick=vec3(.09,.08,.07)*step(abs(s.x),.035)*step(abs(s.y+.1),.05); }
          else { float y=clamp(s.y,-.075,.07); float q=length(s-vec2(wob*.012,y)); core=1.-smoothstep(.05,.088*big,q); a=.21+.62*exp(-g*14.); wick=vec3(.13,.135,.135)*(1.-smoothstep(.05,.075,q)); }
          a*=.86+.28*n3(vO*vec3(11.,4.,11.));
          vec3 gl=mix(emC,vec3(dot(emC,vec3(.4,.4,.2)))*vec3(1.25,.98,.6),.45*exp(-g*22.));
          float sh=smoothstep(.62,1.,sin((vCutW.y*.9+(vCutW.x-vCutW.z)*.8)*8.+vS.x*1.7)), soot=smoothstep(-.12,.34,vCutW.y-vFl.y);
          if(vS.z<3.5||vS.z>4.5) outgoingLight=outgoingLight*(.35+.65*dead)*(1.-.45*soot)+(vec3(.036,.053,.08)*(.5+sh*2.5)*(1.-.6*soot)+wick)*dead;
          outgoingLight+=gl*a*min(lv,1.35)+hot*core*min(1.,lv*1.6); }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'llgear' + key; return mat;
};
/** point-light shadows ignore whatever is this close to the lamp: a lantern must not black out its own pool of light */
export const nearDepth = r => { const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `if(vHighPrecisionZW.y<${r.toFixed(2)}&&abs(vHighPrecisionZW.y-1.)>1e-5) discard;\n#include <map_fragment>`); }; m.customProgramCacheKey = () => 'llneard' + r; return m; }; // the same for spot lights; the moon's flat view (w = 1) keeps everything
export const nearShadow = r => { const m = new THREE.MeshDistanceMaterial(); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `if(length(vWorldPosition-referencePosition)<${r.toFixed(2)}) discard;\n#include <map_fragment>`); }; m.customProgramCacheKey = () => 'llnear' + r; return m; };
/** all sprites in one draw call. kinds: 0 halo, 1 star glint, 2 mote (additive, facing the camera), 4 tongue of an open fire (colour = seed, width, heat) */
export const spriteMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uCutV: uniforms.uCutV, uTime: uniforms.uTime },
  vertexShader: `attribute vec4 aP; attribute vec4 aC; attribute float aK; uniform vec3 uCutV; varying vec4 vC; varying vec2 vU; varying float vK;
    void main(){ vC=aC; vU=position.xy; vK=aK; vec3 r=vec3(.70710678,0.,-.70710678), up=cross(uCutV,r), p=aP.xyz; if(aK>3.5) p+=r*position.x*aP.w*aC.g+vec3(0.,1.,0.)*(position.y+.9)*aP.w; else p+=uCutV*(aK>.5?.3:.42)+(r*position.x+up*position.y)*aP.w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); if(aC.a<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
  fragmentShader: `varying vec4 vC; varying vec2 vU; varying float vK; uniform float uTime; ${NOISE}
    void main(){ float l=length(vU), g=max(0.,1.-l);
      if(vK>3.5){ float y=vU.y*.5+.5, t=uTime*2.1+vC.r*17.; float n=n3(vec3(vU.x*1.6+vC.r*9.,y*2.3-t,vC.r*5.))-.5, m=n3(vec3(vU.x*3.5,y*5.-t*1.7,vC.r*3.))-.5; float x=vU.x+(n*1.1+m*.4)*y; float w=(1.-y)*(.55+.45*sqrt(y*4.+.05))*.92; float q=1.-abs(x)/max(w,.001); q-=.35*max(0.,m)*y;
        float a=smoothstep(.02,.16,q)*step(y,.98); if(a<.02) discard; float h=clamp(q*1.25-y*.75+.18,0.,1.); vec3 c=mix(vec3(1.,.2,.035),mix(vec3(1.9,.72,.14),vec3(2.9,2.1,1.),smoothstep(.45,.9,h)),smoothstep(.02,.45,h)); gl_FragColor=vec4(c*a*vC.a,a*.85*min(1.,vC.a)); return; }
      float a; if(vK<.5) a=g*g*(.25+.75*g); else if(vK<1.5){ vec2 q=abs(vU); a=g*g*(exp(-q.x*14.)*.8+exp(-q.y*14.)*.8+2.2*exp(-l*11.)); } else a=smoothstep(0.,.8,g);
      gl_FragColor=vec4(vC.rgb*a*vC.a,0.); }`,
});
