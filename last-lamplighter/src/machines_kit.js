// Mesh kit of machines.js: a small vertex buffer with a transform stack and worn-edged primitives, machine elements (wheels, gears, dials, belts) and the material.
// Everything is built from code; colours are linear [r,g,b]. y of a box or cylinder is its BOTTOM. Wheels have their axis along z.
import { THREE, patchMaterial, uniforms, clamp, lerp, TAU } from './shared.js';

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
let B = new Buf(60000);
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

export const st = { em: 0, rust: .3, ground: 0 }; // surface class (see SURF), rust 0..1, y of the ground (for the dirt gradient; moving parts: -9)
/** what was built since the last call, as a geometry */
export const take = () => B.geometry(), built = () => B.n;
/** surface classes of the shader. The brightness of GLOW, FIRE and DIAL is the glow level of the part (alpha of its instance colour). */
export const SURF = { IRON: 0, GLOW: 1, FIRE: 2, MIRROR: 3, DIAL: 4, WOOD: 5, STONE: 6, BRICK: 7 };
/** everything built inside fn has this surface class */
export const surf = (c, fn, rust = st.rust) => { const a = st.em, r = st.rust; st.em = c; st.rust = rust; fn(); st.em = a; st.rust = r; };
const lit = () => st.em < 1 || st.em > 3;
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
    const o = i === 0 ? A : (i === 1) !== flip ? D : E, n = B.n++, n3 = n * 3, n4 = n3, ny = V[o + 4], h = clamp((V[o + 1] - st.ground) * 1.8, 0, 1), k = !lit() ? 1 : (ny > .5 ? 1.14 : ny < -.4 ? .6 : 1) * (.66 + .34 * h);
    for (let j = 0; j < 3; j++) { B.p[n3 + j] = V[o + j]; B.nn[n3 + j] = V[o + 3 + j]; B.c[n3 + j] = col[j] * k; }
    B.s[n4] = st.em; B.s[n4 + 1] = ro; B.s[n4 + 2] = st.rust;
  }
};
export const quad = (col, ro) => { tri(0, 1, 2, col, ro); tri(0, 2, 3, col, ro); };
export const edge = col => { const l = (col[0] + col[1] + col[2]) / 3; return mix(mul(col, 1.6), [l * 1.9 + .05, l * 1.9 + .05, l * 1.95 + .05], .55); };
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], _p = [0, 0, 0], _n = [0, 0, 0];
/** box with worn chamfers. y = BOTTOM. o: {r:[rx,ry,rz] about the centre, c: chamfer, tx,tz: top scale, sx,sz: top shift, ro} */
export const box = (w, h, d, x, y, z, col, o = {}) => {
  const H = [w / 2, h / 2, d / 2], c = Math.min(o.c ?? (Math.min(w, h, d) > .11 ? .028 : 0), w * .3, h * .3, d * .3), r = o.r, ro = o.ro ?? .8, tx = o.tx ?? 1, tz = o.tz ?? 1, sx = o.sx || 0, sz = o.sz || 0, ed = lit() ? edge(col) : col;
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
export const cyl = (r0, r1, h, seg, x, y, z, col, o = {}) => { const c = r1 > .06 ? .022 : 0, e = lit() ? edge(col) : col; lathe([[0, 0], [r0, 0], [r1, h - c], [r1 - c, h, e], [0, h]], seg, x, y, z, col, o); };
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

// ------------------------------------------------------------------ machine elements
/** flat ring about z, centred: inner and outer radius, width */
export const ring = (ri, ro, w, seg, x, y, z, col, o = {}) => { const h = w / 2, c = Math.min(.03, w * .25, (ro - ri) * .3), e = edge(col); lathe([[ri, -h], [ro - c, -h], [ro, -h + c, e], [ro, h - c], [ro - c, h, e], [ri + c, h], [ri, h - c, e], [ri, -h]], seg, x, y, z, col, { ax: 'z', ...o }); };
/** disc about z, centred, with a worn rim */
export const plate = (r, w, seg, x, y, z, col, o = {}) => { const h = w / 2, c = Math.min(.03, w * .3), e = edge(col); lathe([[0, -h], [r - c, -h], [r, -h + c, e], [r, h - c], [r - c, h, e], [0, h]], seg, x, y, z, col, { ax: 'z', ...o }); };
/** wheel about z through the origin. o: w width, rim radial thickness, n spokes, sw their width, hub radius, hw hub length, teeth, th tooth height, tw tooth width at the root, hubCol, mark: colour of one spoke */
export const wheel = (r, col, o = {}) => {
  const w = o.w ?? .14, rim = o.rim ?? .12, n = o.n ?? 6, sw = o.sw ?? .09, hub = o.hub ?? .14, hw = o.hw ?? w * 1.4, seg = o.seg ?? Math.max(14, Math.round(r * 22)); ring(r - rim, r, w, seg, 0, 0, 0, col); plate(hub, hw, 10, 0, 0, 0, o.hubCol || col);
  for (let i = 0; i < n; i++) { push(0, 0, 0, 0, 0, (i + .5) / n * TAU); box(sw * 1.35, r - rim - hub + .06, w * .55, 0, hub - .03, 0, i === 0 && o.mark || col, { tx: .72, c: .018 }); pop(); }
  if (o.teeth) { const T = o.teeth, tw = o.tw ?? TAU * r / T * .56, th = o.th ?? .08; for (let i = 0; i < T; i++) { push(0, 0, 0, 0, 0, i / T * TAU); box(tw, th + .02, w * .94, 0, r - .02, 0, o.toothCol || edge(col), { tx: .62, c: 0 }); pop(); } }
};
/** square studs in a circle about z: rivets, bolts */
export const studs = (n, r, s, x, y, z, col, a0 = 0, a1 = TAU, h = .045) => { for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i + .5) / n; box(s, s, h, x + Math.cos(a) * r, y + Math.sin(a) * r - s / 2, z + h / 2, col, { r: [0, 0, a], c: 0, tx: .8 }); } };
/** row of rivets from a to b on a face */
export const rivets = (a, b, step, s, col) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / step)); for (let i = 0; i <= n; i++) { const k = i / n; box(s, s, s, lerp(a[0], b[0], k), lerp(a[1], b[1], k) - s / 2, lerp(a[2], b[2], k), col, { c: 0 }); } };
/** round instrument facing +z; the needle is a part of its own (see needle) */
export const dial = (r, x, y, z, rimCol, o = {}) => {
  lathe([[r * .9, -.06], [r * 1.12, -.02], [r * 1.12, .05], [r * .95, .08], [r * .9, .03]], 16, x, y, z, rimCol, { ax: 'z', ro: .45 }); const f = o.face || [.62, .58, .47];
  surf(SURF.DIAL, () => { disc(r * .95, x, y, z + .01, '+z', f, {}, 16); }, 0);
  for (let i = 0; i < 7; i++) { const a = (-.72 + 1.44 * i / 6) * Math.PI, m = i % 3 ? .1 : .2; dec(r * .13, r * (m + .08), x + Math.sin(a) * r * .74, y + Math.cos(a) * r * .74, z + .012, '+z', i > 4 ? [.3, .05, .03] : [.03, .03, .035], { a: -a, l: 1 }); }
};
export const needle = (r, col = [.03, .03, .035]) => { box(r * .17, r * .92, .03, 0, -r * .2, .045, col, { tx: .4, c: 0 }); plate(r * .16, .05, 8, 0, 0, .05, [.35, .26, .11]); };
/** closed path of a belt around two pulleys in the xy plane: [[x,y],...] equally spaced, .len */
export const beltPath = (x0, y0, r0, x1, y1, r1, n = 40) => {
  const a = Math.atan2(y1 - y0, x1 - x0), d = Math.hypot(x1 - x0, y1 - y0), g = Math.acos((r0 - r1) / d), p = [], arc = (x, y, r, s, e) => { const k = 12; for (let i = 0; i <= k; i++) { const q = s + (e - s) * i / k; p.push([x + Math.cos(q) * r, y + Math.sin(q) * r]); } };
  arc(x0, y0, r0, a + g, a - g + TAU); arc(x1, y1, r1, a - g, a + g); p.push(p[0]); const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const len = cum[cum.length - 1], out = []; let j = 0;
  for (let i = 0; i < n; i++) { const s = i / n * len; while (cum[j + 1] < s) j++; const k = (s - cum[j]) / (cum[j + 1] - cum[j]); out.push([lerp(p[j][0], p[j + 1][0], k), lerp(p[j][1], p[j + 1][1], k)]); } out.raw = p; out.len = len; return out;
};
export const belt = (path, w, z, col) => { const p = path.raw; for (let i = 0; i < p.length - 1; i++) if (Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) > .01) beam([p[i][0], p[i][1], z], [p[i + 1][0], p[i + 1][1], z], w, .035, col, { c: 0 }); };
/** pipe flange about the direction ax */
export const flange = (r, x, y, z, ax, col, w = .07) => lathe([[r * .5, 0], [r, 0], [r, w * .5], [r, w, edge(col)], [r * .5, w]], 12, x, y, z, col, { ax });

// ------------------------------------------------------------------ material
export const N_GL = 4; // small fires that light the machines themselves
export const glows = { uGl: { value: Array.from({ length: N_GL }, () => new THREE.Vector4(0, -99, 0, 0)) } };
const NOISE = `float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0.,1.); return mix(mix(mix(h31(i),h31(i+e.yxx),f.x),mix(h31(i+e.xyx),h31(i+e.yyx),f.x),f.y),mix(mix(h31(i+e.xxy),h31(i+e.yxy),f.x),mix(h31(i+e.xyy),h31(i+e.yyy),f.x),f.y),f.z); }`;
/** the one material of all machines; drawn as a BatchedMesh. Vertex attribute aS = surface class, roughness, rust. Instance colour = tint, alpha = glow level. */
export const machineMaterial = cutaway => {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .12 }), { cutaway }), prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = sh => {
    prev(sh); sh.uniforms.uTime = uniforms.uTime; sh.uniforms.uGl = glows.uGl;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aS; varying vec3 vO,vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position; vS=aS;')
      .replace('vec4 cw = vec4(transformed,1.);', 'vec4 cw = vec4(transformed,1.);\n#ifdef USE_BATCHING\ncw = batchingMatrix*cw;\n#endif\n');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO,vS; uniform float uTime; uniform vec4 uGl[${N_GL}]; ${NOISE}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb*=vColor.rgb; float gK=vColor.a; int cl=int(vS.x+.5); vec3 emC=diffuseColor.rgb; float nA=n3(vO*2.7), nB=n3(vO*9.);
        if(cl==1||cl==2) diffuseColor.rgb=cl==1?vec3(.06,.072,.082):vec3(.02);
        else if(cl==3) diffuseColor.rgb=vec3(.05,.06,.07);
        else if(cl==4) diffuseColor.rgb*=.86+.2*nB;
        else if(cl==5) { float g=n3(vO*vec3(13.,1.6,13.)); diffuseColor.rgb*=.62+.5*g+.24*nA; }
        else if(cl==6) diffuseColor.rgb*=.72+.34*nA+.24*nB;
        else if(cl==7) { vec2 q=abs(vNrmO.x)>.6?vO.zy:abs(vNrmO.y)>.6?vO.xz:vO.xy; q/=vec2(.42,.17); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q); float m=smoothstep(.0,.07,min(f.x,1.-f.x))*smoothstep(.0,.16,min(f.y,1.-f.y)); diffuseColor.rgb*=mix(.5,.74+.55*h31(vec3(floor(q),3.)),m)*(.8+.3*nA); }
        else { float s=n3(vO*vec3(11.,1.4,11.)); diffuseColor.rgb*=.74+.3*nA+.26*nB; diffuseColor.rgb*=1.-.22*smoothstep(.55,.85,s);
          float r=smoothstep(.66-.42*vS.z,.78-.42*vS.z,nA*.55+nB*.25+s*.2)*step(.02,vS.z); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.085,.048)*(.55+.9*nB),r*.62); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vS.y;')
      .replace('#include <opaque_fragment>', `{ vec3 wn=inverseTransformDirection(normalize(normal),viewMatrix);
          for(int i=0;i<${N_GL};i++) if(uGl[i].w>0.){ vec3 d=uGl[i].xyz-vCutW; float q=dot(d,d); outgoingLight+=diffuseColor.rgb*vec3(1.,.52,.2)*uGl[i].w*max(0.,.12+.88*dot(wn,d/sqrt(q+.001)))/(.35+q*q*.6+q); }
          float L=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)); outgoingLight/=1.+max(0.,L-.45)*.7;
          if(cl==1){ float sh=smoothstep(.55,1.,dot(wn,normalize(vec3(.35,.8,.5)))); outgoingLight=outgoingLight*.7+vec3(.03,.045,.066)*(.35+1.5*sh)*(1.-.7*min(gK,1.))+emC*gK*(.34+.86*pow(max(0.,dot(wn,uCutV)),1.6)); }
          else if(cl==2){ float f=n3(vec3(vO.xy*6.,vO.z*6.)+vec3(0.,-uTime*2.4,uTime*.6)), y=n3(vO*2.5+vec3(uTime*.35,0.,0.)); outgoingLight=vec3(.012,.012,.014)+emC*gK*(.35+1.5*f*f+.5*y)*mix(vec3(1.),vec3(1.1,1.5,2.),smoothstep(.5,.9,f)*.5); }
          else if(cl==3){ vec3 r=reflect(-uCutV,wn); float s=smoothstep(-.25,.95,r.y), m=max(0.,dot(r,normalize(vec3(-.25,.9,-.2)))); outgoingLight+=emC*(mix(vec3(.022,.03,.045),vec3(.13,.19,.3),s)*(.6+.5*smoothstep(-.7,.7,vO.y))+vec3(.9,1.05,1.3)*(pow(m,6.)*.25+pow(m,60.))*(.35+gK)+vec3(.42,.54,.72)*gK*.22*(smoothstep(.12,.3,vO.x*.55+vO.y*.8)-smoothstep(.5,.6,vO.x*.55+vO.y*.8))); }
          else if(cl==4) outgoingLight+=emC*vec3(1.,.74,.42)*gK*.55; }
        #include <opaque_fragment>`)
      .replace('varying vec3 vO,vS;', 'varying vec3 vO,vS,vNrmO;');
    sh.vertexShader = sh.vertexShader.replace('varying vec3 vO,vS;', 'varying vec3 vO,vS,vNrmO;').replace('vS=aS;', 'vS=aS; vNrmO=normal;');
  };
  mat.customProgramCacheKey = () => 'machines' + key; return mat;
};
/** point light shadows: whatever is this close to the lamp casts none, and a lamp at the top of a tower is not blocked by its own tower */
export const nearShadow = r => { const m = new THREE.MeshDistanceMaterial(); m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `{ vec3 d=vWorldPosition-referencePosition; if(length(d)<${r.toFixed(2)} || referencePosition.y>6.2 && length(d.xz)<1.7) discard; }\n#include <map_fragment>`); }; m.customProgramCacheKey = () => 'machnear' + r; return m; };
