// Modelling kit for props.js: solids written straight into a flat vertex buffer (template), with worn edges, baked shading, paint slots and surface types.
import { THREE, RNG, clamp, lerp, TAU } from './shared.js';
export { THREE, RNG, clamp, lerp, TAU };
export const PI = Math.PI, HP = PI / 2;

// ------------------------------------------------------------------ colours: linear [r,g,b]; .s = paint slot + .9 * weight, filled in per instance; .t = surface type for the shader
const _c = new THREE.Color();
export const WOODY = 1, IRONY = 2, STONY = 3, CLOTHY = 4, GLASSY = 5, LEAFY = 6;
export const C = (hex, t = 0) => { _c.set(hex); return Object.assign([_c.r, _c.g, _c.b], { t }); };
export const slot = (i, t = 0, k = 1, w = 1) => Object.assign([k, k, k], { s: i + .9 * w, t });
const like = (o, a) => { if (a.s) o.s = a.s; o.t = a.t || 0; return o; };
export const mul = (a, k) => like([a[0] * k, a[1] * k, a[2] * k], a);
export const mix = (a, b, k) => like([lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)], a);
/** a slot colour pulled w (0..1) towards a fixed colour b */
export const tint = (a, b, w) => Object.assign([lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)], { s: Math.floor(a.s) + (a.s % 1) * (1 - w), t: a.t });
export const edgeOf = (col, e) => { if (!e) return col; const k = 1 + .75 * e; return like([col[0] * k + .01, col[1] * k + .01, col[2] * k + .01], col); };
export const SLOTS = 9, PA = slot(1), PB = slot(2), WO = slot(3, WOODY), ME = slot(4, IRONY), ST = slot(5, STONY), BR = slot(6, STONY), B2 = slot(7, STONY), TR = slot(8, STONY);
export const PAW = slot(1, WOODY), PBW = slot(2, WOODY), PAI = slot(1, IRONY), PBI = slot(2, IRONY), PAC = slot(1, CLOTHY), PBC = slot(2, CLOTHY);
export const BLACK = C(0x15171a), DARK = C(0x272a2e, IRONY), IRON = C(0x4a4e52, IRONY), STEEL = C(0x7d8386, IRONY), BRASS = C(0x8c7038, IRONY), COPPER = C(0x90593a, IRONY), CREAM = C(0xa89c82), CHALK = C(0xb5b2a6), INK = C(0x221f1c), OAK = C(0x7d6345, WOODY), PINE = C(0x94795a, WOODY), GREYW = C(0x777066, WOODY), DARKW = C(0x453628, WOODY),
  ROPE = C(0x9a835c, CLOTHY), ROPE2 = C(0x7c6846, CLOTHY), SACK = C(0x9a8867, CLOTHY), CANVAS = C(0x8a8472, CLOTHY), TARP = C(0x5f6a62, CLOTHY), STRAW = C(0xa08a50, CLOTHY), LEATHER = C(0x5a3c28), GLASS = C(0x26323a, GLASSY), SHINE = C(0x7c8c94, GLASSY), WATER = C(0x34505a, GLASSY), SOIL = C(0x33281f, STONY), COAL = C(0x1b1c20, STONY), PAPER = C(0xc4ba9e), MOSS = C(0x46502e, STONY), BRONZE = C(0x4f665a, STONY), PORC = C(0xb2b4ae), LINEN = C(0xaaa698, CLOTHY);

// ------------------------------------------------------------------ template buffers and transform stack
export const STR = 20; // position 3, normal 3, colour 3, uv 2 (u along the grain), roughness, rust | glow seed, glow kind, paint slot, surface type, offset to the lifeless position 3, life code (0 = never changes, else 1 + phase)
let out = new Float32Array(STR * 60000), nv = 0, M, GLOW = 0, LW = null, MO = null, GR = 0, OU = 0, OV = 0, oc = 0;
const RUST = .3, ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const seam = () => { oc = (oc * 1.61803 + .377) % 1; OU = oc * 7; OV = (oc * 13.7) % 7; };
/** runs fn and returns what it modelled: { a: packed vertices, n } */
export const record = fn => { nv = 0; M = ID; GLOW = 0; LW = null; MO = null; oc = .1; stack.length = 0; fn(); return { a: out.slice(0, nv * STR), n: nv }; };
/** everything made inside fn changes with the life of its band (0 dead .. 1 restored). ph 0..1 = when in the course of the restoration.
 *  grow: comes out of the point x,y,z; fade: is there in the dead district and shrinks into the point; morph: f(X, Y, Z) -> lifeless position, in prop coordinates */
const life = (o, fn) => { const m = MO; MO = o; fn(); MO = m; }, pt3 = (x, y, z) => [0, 1, 2].map(i => M[i * 4] * x + M[i * 4 + 1] * y + M[i * 4 + 2] * z + M[i * 4 + 3]);
export const grow = (x, y, z, ph, fn) => life({ a: pt3(x, y, z), ph }, fn);
export const fade = (x, y, z, ph, fn) => life({ a: pt3(x, y, z), ph, inv: true }, fn);
export const morph = (f, ph, fn) => life({ f, ph }, fn);
/** everything made inside fn shines: kind 1 = steady with its lamp, 2 = coals with its lamp, 3 = steady with the life of the band */
export const glow = (kind, fn) => { const g = GLOW; GLOW = kind; fn(); GLOW = g; };
/** everything made inside fn is bent by w(q, x, y, z) -> q[0..2] in its own local frame */
export const warp = (w, fn) => { const o = LW; LW = w; fn(); LW = o; };
const stack = [];
const post = (r, x, y, z) => { const m = M, o = new Array(12); for (let i = 0; i < 3; i++) { const a = m[i * 4], b = m[i * 4 + 1], c = m[i * 4 + 2]; for (let j = 0; j < 3; j++) o[i * 4 + j] = a * r[j] + b * r[3 + j] + c * r[6 + j]; o[i * 4 + 3] = a * x + b * y + c * z + m[i * 4 + 3]; } stack.push(m); M = o; };
/** enter a local frame (rotation order: z, x, then y) */
export const push = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz); post([cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx], x, y, z); };
export const pop = () => { M = stack.pop(); };
export const at = (x, y, z, rx, ry, rz, fn, k = 0) => { push(x, y, z, rx, ry, rz); if (k) post([k, 0, 0, 0, k, 0, 0, 0, k], 0, 0, 0); fn(); if (k) pop(); pop(); };
/** everything made inside fn stretched by sx, sy, sz */
export const stretch = (sx, sy, sz, fn) => { post([sx, 0, 0, 0, sy, 0, 0, 0, sz], 0, 0, 0); fn(); pop(); };
/** frame at a whose +z runs to b; fn(length) */
export const along = (a, b, fn, roll = 0) => {
  let zx = b[0] - a[0], zy = b[1] - a[1], zz = b[2] - a[2]; const l = Math.hypot(zx, zy, zz) || 1e-6; zx /= l; zy /= l; zz /= l; const v = Math.abs(zy) > .97; let xx = v ? 1 : zz, xy = 0, xz = v ? 0 : -zx; const d = xx * zx + xy * zy + xz * zz; xx -= zx * d; xy -= zy * d; xz -= zz * d; const q = Math.hypot(xx, xy, xz); xx /= q; xy /= q; xz /= q;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx, c = Math.cos(roll), s = Math.sin(roll); post([xx * c + yx * s, -xx * s + yx * c, zx, xy * c + yy * s, -xy * s + yy * c, zy, xz * c + yz * s, -xz * s + yz * c, zz], a[0], a[1], a[2]); fn(l); pop();
};
const V = new Float64Array(48), _w = [0, 0, 0];
const vtx = (i, x, y, z, nx, ny, nz) => {
  if (LW) { LW(_w, x, y, z); x = _w[0]; y = _w[1]; z = _w[2]; } const o = i * 12, m = M;
  V[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; V[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; V[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; const a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[4] * nx + m[5] * ny + m[6] * nz, c = m[8] * nx + m[9] * ny + m[10] * nz, l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
  V[o + 3] = a * l; V[o + 4] = b * l; V[o + 5] = c * l; V[o + 6] = x; V[o + 7] = y; V[o + 8] = z; V[o + 9] = Math.abs(nx); V[o + 10] = Math.abs(ny); V[o + 11] = Math.abs(nz);
};
const _o = [0, 0, 0];
/** emit a triangle of temp vertices, wound to match its normals. Baked shading: light tops, dark undersides, darker toward the ground */
const tri = (a, b, c, col, ro = .85, ru = RUST) => {
  if ((nv + 3) * STR > out.length) { const q = new Float32Array(out.length * 2); q.set(out); out = q; } const A = a * 12, D = b * 12, E = c * 12, ux = V[D] - V[A], uy = V[D + 1] - V[A + 1], uz = V[D + 2] - V[A + 2], vx = V[E] - V[A], vy = V[E + 1] - V[A + 1], vz = V[E + 2] - V[A + 2], gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
  if (gx * gx + gy * gy + gz * gz < 1e-12) return; const d = gx * (V[A + 3] + V[D + 3] + V[E + 3]) + gy * (V[A + 4] + V[D + 4] + V[E + 4]) + gz * (V[A + 5] + V[D + 5] + V[E + 5]); _o[0] = A; _o[1] = d < 0 ? E : D; _o[2] = d < 0 ? D : E;
  const t = col.t || 0, sl = col.s || 0, n0 = V[A + 9] + V[D + 9] + V[E + 9], n1 = V[A + 10] + V[D + 10] + V[E + 10], n2 = V[A + 11] + V[D + 11] + V[E + 11], dom = n1 >= n0 && n1 >= n2 ? 1 : n0 > n2 ? 0 : 2, iu = dom === GR ? (GR + 1) % 3 : GR, iv = 3 - iu - dom;
  for (let i = 0; i < 3; i++) {
    const o = _o[i], n = nv++ * STR, y = V[o + 1], ny = V[o + 4], s = clamp(y / 1.1, 0, 1), k = GLOW ? 1 : ny > .55 ? 1.22 + .28 * s : (ny < -.4 ? .45 : 1) * (.72 + .28 * s);
    out[n] = V[o]; out[n + 1] = y; out[n + 2] = V[o + 2]; out[n + 3] = V[o + 3]; out[n + 4] = ny; out[n + 5] = V[o + 5]; out[n + 6] = col[0] * k; out[n + 7] = col[1] * k; out[n + 8] = col[2] * k; out[n + 9] = V[o + 6 + iu] + OU; out[n + 10] = V[o + 6 + iv] + OV; out[n + 11] = ro; out[n + 12] = GLOW ? ru : t === IRONY ? ru + (1 - s) * Math.max(0, ru) * .5 : ru; out[n + 13] = GLOW; out[n + 14] = sl; out[n + 15] = t;
    if (MO) { const q = MO.f ? MO.f(V[o], y, V[o + 2]) : MO.a; for (let j = 0; j < 3; j++) { const v = V[o + j]; if (MO.inv) { out[n + j] = q[j]; out[n + 16 + j] = v - q[j]; } else out[n + 16 + j] = q[j] - v; } out[n + 19] = 1 + MO.ph; } else out[n + 16] = out[n + 17] = out[n + 18] = out[n + 19] = 0;
  }
};
const quad = (col, ro, ru) => { tri(0, 1, 2, col, ro, ru); tri(0, 2, 3, col, ro, ru); };

// ------------------------------------------------------------------ solids. Common options o: r [rx,ry,rz], c chamfer, e edge wear 0..1, ro roughness, ru rust
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], _p = [0, 0, 0], _n = [0, 0, 0];
/** chamfered box with worn edges, y = bottom. tx,tz: scale of the top face; sx,sz: shift of the top face */
export const box = (w, h, d, x, y, z, col, o = {}) => {
  const ed = edgeOf(col, o.e ?? .5), ro = o.ro ?? .8, ru = o.ru ?? RUST, H = [w / 2, h / 2, d / 2], c = Math.min(o.c ?? .025, w * .3, h * .3, d * .3), r = o.r, tx = o.tx ?? 1, tz = o.tz ?? 1, sx = o.sx || 0, sz = o.sz || 0; seam(); GR = o.g ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2); push(x, y + h / 2, z, r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0);
  const pt = i => { const k = (_p[1] + H[1]) / h; vtx(i, _p[0] * lerp(1, tx, k) + sx * k, _p[1], _p[2] * lerp(1, tz, k) + sz * k, _n[0], _n[1], _n[2]); };
  for (const [a, b, e, s] of FACES) { _n[0] = _n[1] = _n[2] = 0; _n[a] = s; for (let i = 0; i < 4; i++) { _p[a] = s * H[a]; _p[b] = (i === 1 || i === 2 ? 1 : -1) * (H[b] - c); _p[e] = (i > 1 ? 1 : -1) * (H[e] - c); pt(i); } quad(col, ro, ru); }
  if (c > .004) {
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3; for (let k = 0; k < 4; k++) { const sa = k & 1 ? 1 : -1, sb = k & 2 ? 1 : -1; _n[e] = 0; _n[a] = sa; _n[b] = sb; for (let i = 0; i < 4; i++) { const f = i < 2; _p[e] = (i === 1 || i === 2 ? 1 : -1) * (H[e] - c); _p[a] = sa * (f ? H[a] : H[a] - c); _p[b] = sb * (f ? H[b] - c : H[b]); pt(i); } quad(ed, ro, ru + .05); } }
    for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; for (let i = 0; i < 3; i++) { for (let a = 0; a < 3; a++) { _p[a] = s[a] * (a === i ? H[a] : H[a] - c); _n[a] = s[a]; } pt(i); } tri(0, 1, 2, ed, ro, ru); }
  } pop();
};
/** surface of revolution about y (or o.ax 'x' | 'z'). prof [[r,y,colour|'e'],...]; o.s0,s1 = partial arc 0..1 */
export const lathe = (prof, seg, x, y, z, col, o = {}) => {
  const ed = edgeOf(col, o.e ?? .5), ro = o.ro ?? .8, ru = o.ru ?? RUST, r = o.r; seam(); GR = 1; push(x, y, z, o.ax === 'z' ? HP : r ? r[0] : 0, r ? r[1] : 0, o.ax === 'x' ? -HP : r ? r[2] : 0); const s0 = o.s0 ?? 0, s1 = o.s1 ?? 1, ph = o.ph ?? .5;
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1, cc] = prof[i + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy); if (l < 1e-5) continue; const nr = dy / l, ny = -dr / l, c1 = cc === 'e' ? ed : cc || col;
    for (let k = 0; k < seg; k++) { if (k / seg < s0 || k / seg >= s1) continue; const a = (k + ph) / seg * TAU, b = (k + 1 + ph) / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); if (o.flat) { const q = (a + b) / 2, cq = Math.cos(q) * nr, sq = Math.sin(q) * nr; vtx(0, ca * r0, y0, sa * r0, cq, ny, sq); vtx(1, cb * r0, y0, sb * r0, cq, ny, sq); vtx(2, cb * r1, y1, sb * r1, cq, ny, sq); vtx(3, ca * r1, y1, sa * r1, cq, ny, sq); } else { vtx(0, ca * r0, y0, sa * r0, ca * nr, ny, sa * nr); vtx(1, cb * r0, y0, sb * r0, cb * nr, ny, sb * nr); vtx(2, cb * r1, y1, sb * r1, cb * nr, ny, sb * nr); vtx(3, ca * r1, y1, sa * r1, ca * nr, ny, sa * nr); } quad(c1, ro, ru); }
  } pop();
};
export const cyl = (rb, rt, h, seg, x, y, z, col, o = {}) => { const c = Math.min(o.c ?? .025, h * .3, rt * .4); lathe([[0, 0], [rb, 0], [rt, h - c], [rt - c, h, 'e'], [0, h]], seg, x, y, z, col, o); };
/** tube along points; rad number or f(0..1) */
export const tube = (pts, rad, seg, col, o = {}) => {
  const n = pts.length, fr = typeof rad === 'function' ? rad : () => rad, R = [], ro = o.ro ?? .8, ru = o.ru ?? RUST; let px = 0, py = 0, pz = 0; seam();
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l; if (!i) { if (Math.abs(ty) > .8) px = 1; else py = 1; } const dt = px * tx + py * ty + pz * tz; px -= tx * dt; py -= ty * dt; pz -= tz * dt; const m = Math.hypot(px, py, pz) || 1; px /= m; py /= m; pz /= m;
    const bx = ty * pz - tz * py, by = tz * px - tx * pz, bz = tx * py - ty * px, r = fr(i / (n - 1)), g = []; for (let k = 0; k < seg; k++) { const an = k / seg * TAU, c = Math.cos(an), s = Math.sin(an), nx = px * c + bx * s, ny = py * c + by * s, nz = pz * c + bz * s; g.push([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz]); } R.push(g);
  }
  const vv = (i, v) => vtx(i, v[0], v[1], v[2], v[3], v[4], v[5]); for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; vv(0, R[i][k]); vv(1, R[i][k2]); vv(2, R[i + 1][k2]); vv(3, R[i + 1][k]); quad(o.alt && i & 1 ? o.alt : col, ro, ru); }
  for (const e of [0, n - 1]) { const p = pts[e], t = pts[e ? n - 2 : 1], N = [p[0] - t[0], p[1] - t[1], p[2] - t[2]]; for (let k = 1; k < seg - 1; k++) { [R[e][0], R[e][k], R[e][k + 1]].forEach((v, j) => vtx(j, v[0], v[1], v[2], ...N)); tri(0, 1, 2, o.tip || col, ro, ru); } }
};
/** Catmull-Rom smoothed tube */
export const hose = (pts, rad, col, o = {}) => { const q = [], n = pts.length, st = o.st ?? 4; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)]; for (let k = 0; k < st; k++) { const t = k / st, t2 = t * t, t3 = t2 * t; q.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } } q.push(pts[n - 1]); tube(q, rad, o.seg ?? 5, col, o); };
/** flat triangle facing away from the point q */
export const t3 = (a, b, c, q, col, o = {}) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * (a[0] + b[0] + c[0] - 3 * q[0]) + ny * (a[1] + b[1] + c[1] - 3 * q[1]) + nz * (a[2] + b[2] + c[2] - 3 * q[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; } vtx(0, a[0], a[1], a[2], nx, ny, nz); vtx(1, b[0], b[1], b[2], nx, ny, nz); vtx(2, c[0], c[1], c[2], nx, ny, nz); tri(0, 1, 2, col, o.ro, o.ru); };
export const q4 = (a, b, c, d, q, col, o) => { t3(a, b, c, q, col, o); t3(a, c, d, q, col, o); };
/** skin over rings of 3D points (same count each) with flat caps; o.cols[i] = colour of the band after ring i, o.edge[k] = strip k is a worn edge */
export const loft = (rings, col, o = {}) => {
  const mid = r => [0, 1, 2].map(j => r.reduce((s, p) => s + p[j], 0) / r.length), ed = edgeOf(col, .6), n = rings[0].length, m = rings.map(mid);
  for (let i = 0; i < rings.length - 1; i++) { const q = [0, 1, 2].map(j => (m[i][j] + m[i + 1][j]) / 2); for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; q4(rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k], q, o.edge && o.edge.includes(k) ? ed : o.cols && o.cols[i] || col, o); } }
  if (!o.open) for (const [e, f] of [[0, 1], [rings.length - 1, rings.length - 2]]) for (let k = 0; k < n; k++) t3(rings[e][k], rings[e][(k + 1) % n], m[e], m[f], o.cap || col, o);
};
/** extrude a 2D outline [[z,y],...] (concave is fine) along x, with bevelled worn ends */
export const ext = (prof, len, x, y, z, col, o = {}) => {
  const n = prof.length, c = o.c ?? .025, ed = edgeOf(col, o.e ?? .5), ro = o.ro ?? .8, ru = o.ru ?? RUST, r = o.r, L = len / 2; seam(); GR = 0; push(x, y, z, r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0); let ar = 0; for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; } const sg = ar > 0 ? 1 : -1;
  const N = prof.map((a, i) => { const b = prof[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg]; }), I = prof.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = c / Math.max(.5, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k]; }), D = o.div || 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = prof[i], b = prof[j], [nz, ny] = N[i], cc = b[2] === 'e' ? ed : b[2] || col; for (let k = 0; k < D; k++) { const x0 = lerp(-L + c, L - c, k / D), x1 = lerp(-L + c, L - c, (k + 1) / D); vtx(0, x0, a[1], a[0], 0, ny, nz); vtx(1, x1, a[1], a[0], 0, ny, nz); vtx(2, x1, b[1], b[0], 0, ny, nz); vtx(3, x0, b[1], b[0], 0, ny, nz); quad(cc, ro, ru); }
    if (c) for (const s of [-1, 1]) { const f = s * (L - c); vtx(0, f, a[1], a[0], s, ny, nz); vtx(1, f, b[1], b[0], s, ny, nz); vtx(2, s * L, I[j][1], I[j][0], s, ny, nz); vtx(3, s * L, I[i][1], I[i][0], s, ny, nz); quad(ed, ro, ru); }
  }
  const T = THREE.ShapeUtils.triangulateShape(I.map(p => new THREE.Vector2(p[0], p[1])), []); for (const s of [-1, 1]) for (const f of T) { f.forEach((k, i) => vtx(i, s * L, I[k][1], I[k][0], s, 0, 0)); tri(0, 1, 2, o.cap || col, ro, ru); } pop();
};
/** box-section bar between two points */
export const bar = (a, b, w, h, col, o = {}) => along(a, b, l => box(w, h, l, 0, -h / 2, l / 2, col, { c: .012, ...o }), o.roll);
/** limb: bar tapering from w0 to w1 */
export const limb = (a, b, w0, w1, col, o = {}) => along(a, b, l => { push(0, 0, 0, HP, 0, 0); box(w0, l, w0 * (o.f ?? 1), 0, 0, 0, col, { c: .03, tx: w1 / w0, tz: w1 / w0, ...o }); pop(); }, o.roll);
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 0), a = Array.from(g.attributes.position.array); g.dispose(); return a; })();
/** broken chunk of masonry */
export const rock = (rx, ry, rz, x, y, z, col, rg, o = {}) => { const sd = rg.range(0, 99), j = (a, b, c) => { const s = Math.sin(a * 12.7 + b * 31.1 + c * 7.4 + sd) * 4375.5; return .72 + .5 * (s - Math.floor(s)); }; push(x, y, z, rg.range(-.4, .4), rg.range(0, 6), rg.range(-.4, .4)); for (let i = 0; i < 180; i += 9) { const p = [0, 3, 6].map(k => { const a = ICO[i + k], b = ICO[i + k + 1], c = ICO[i + k + 2], f = j(Math.round(a * 9), Math.round(b * 9), Math.round(c * 9)); return [a * rx * f, b * ry * f, c * rz * f]; }); t3(p[0], p[1], p[2], [0, 0, 0], i % 36 ? col : edgeOf(col, .4), o); } pop(); };

export const BAS = { '+z': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], '+x': [[0, 0, -1], [0, 1, 0], [1, 0, 0]], '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], '+y': [[1, 0, 0], [0, 0, -1], [0, 1, 0]] };
export const poly = (pts, x, y, z, face, col, o = {}) => {
  GR = o.g ?? 0;
  const [U, W, N] = typeof face === 'string' ? BAS[face] : face, off = .012 + (o.l || 0) * .008, ca = Math.cos(o.a || 0), sa = Math.sin(o.a || 0);
  const pv = (i, p) => { const u = p[0] * ca - p[1] * sa, v = p[0] * sa + p[1] * ca; vtx(i, x + U[0] * u + W[0] * v + N[0] * off, y + U[1] * u + W[1] * v + N[1] * off, z + U[2] * u + W[2] * v + N[2] * off, N[0], N[1], N[2]); }; for (let i = 1; i < pts.length - 1; i++) { pv(0, pts[0]); pv(1, pts[i]); pv(2, pts[i + 1]); tri(0, 1, 2, col, o.ro ?? .85, o.ru ?? RUST * .8); }
};
export const dec = (w, h, x, y, z, face, col, o) => poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, z, face, col, o);
export const disc = (r, x, y, z, face, col, o = {}, seg = 8, rg = null) => { const p = []; for (let i = 0; i < seg; i++) { const a = i / seg * TAU, k = rg ? rg.range(.65, 1.25) : 1; p.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); } poly(p, x, y, z, face, col, o); };
const clipU = (p, s, lim) => { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = s * a[0] - lim, db = s * b[0] - lim; if (da <= 0) q.push(a); if (da * db < 0) { const t = da / (da - db); q.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } } return q; };
const GLYPH = { '0': 31599, '1': 11415, '2': 29671, '3': 29647, '4': 23497, '5': 31183, '6': 31215, '7': 29257, '8': 31727, '9': 31695, A: 11245, B: 27566, C: 14627, D: 27502, E: 31207, H: 23533, K: 23469, L: 18727, M: 24429, N: 27501, O: 11114, P: 27556, R: 27565, S: 14478, T: 29842, U: 23403, X: 23213, V: 23378, I: 29847, W: 23421, G: 14699, F: 31140, Y: 23186, '-': 448, Q: 11097, J: 4714, Z: 29351, '.': 2, ' ': 0, '&': 10923, '>': 17492, '<': 5393 };
/** stencilled 3 x 5 pixel lettering, px = pixel size */
export const txt = (str, px, x, y, z, face, col, o = {}) => { const [U, W] = BAS[face], n = str.length, w = n * 4 - 1; [...str].forEach((ch, i) => { const g = GLYPH[ch]; if (!g) return; for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) { if (!(g >> (14 - r * 3 - c) & 1)) continue; let e = c; while (e < 2 && g >> (14 - r * 3 - e - 1) & 1) e++; const u = (i * 4 + (c + e + 1) / 2 - w / 2) * px, v = (2 - r) * px; dec((e - c + 1) * px, px * 1.02, x + U[0] * u + W[0] * v, y + U[1] * u + W[1] * v, z + U[2] * u + W[2] * v, face, col, o); c = e; } }); };
/** small ellipsoid */
export const egg = (rx, ry, rz, x, y, z, col, o = {}) => { LW = (q, a, b, c) => { q[0] = a * rx; q[1] = b * ry; q[2] = c * rz; }; lathe([[0, -1], [.7, -.7], [1, 0], [.7, .7], [0, 1]], o.seg || 7, x, y, z, col, { ru: 0, e: 0, ...o }); LW = null; };

// ------------------------------------------------------------------ parts used by many props
/** rope / hoop: torus round y (o.r to tilt); a second colour makes twisted strands */
export const ring = (R, r, x, y, z, col, col2 = null, o = {}) => {
  const n = o.n ?? 22, m = o.m ?? 6, ro = o.ro ?? .9; seam(); push(x, y, z, o.r ? o.r[0] : 0, o.r ? o.r[1] : 0, o.r ? o.r[2] : 0); const p = (k, i, j) => { const a = i / n * TAU, b = j / m * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), q = R + r * cb; vtx(k, ca * q, sb * r * (o.f ?? 1), sa * q * (o.e ?? 1), ca * cb, sb, sa * cb); };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { p(0, i, j); p(1, i + 1, j); p(2, i + 1, j + 1); p(3, i, j + 1); quad(col2 && (i + j) % 3 === 0 ? col2 : col, ro, o.ru); } pop();
};
/** twisted rope along points */
export const cord = (pts, r, o = {}) => hose(pts, r, o.col || ROPE, { seg: 5, st: o.st ?? 4, alt: o.alt || ROPE2, ro: .95 });
/** stuffed sack or bale: rounded box, w x h x d, resting on y; the top is pressed flat */
export const pillow = (w, h, d, x, y, z, ry, col, o = {}) => at(x, y, z, o.rx || 0, ry, o.rz || 0, () => {
  const e = o.e ?? .5, f = v => Math.sign(v) * Math.pow(Math.abs(v), e), top = o.flat === false ? 9 : h; warp((q, a, b, c) => { const l = Math.hypot(a, c) || 1, k = Math.max(Math.abs(a), Math.abs(c)) / l, u = lerp(1, 1 / (k || 1), .72); q[0] = a * u * w / 2; q[1] = Math.min(top, h * .5 + f(b) * h * .53); q[2] = c * u * d / 2; }, () => lathe([[0, -1], [.72, -.95], [.93, -.55], [1, 0], [.93, .55], [.74, .93], [0, 1]], o.seg ?? 14, 0, 0, 0, col, { ru: 0, e: 0, ro: .95 }));
});
/** a sack: pillow with tied ears */
export const sack = (w, h, d, x, y, z, ry, col, o = {}) => { pillow(w, h, d, x, y, z, ry, col, o); at(x, y, z, 0, ry, 0, () => { const L = w > d; for (const s of [-1, 1]) box(L ? .07 : .13, .07, L ? .13 : .07, (L ? s * w / 2 : s * w * .33) * .97, h * .42, (L ? s * d * .3 : d / 2) * .97, mul(col, 1.15), { c: .02 }); }); };
/** wooden packing case whose lid is exactly at y + h. st: 0 battens with a brace, 1 horizontal boards with iron corners, 2 vertical boards, rope round it */
export const kase = (w, h, d, x, y, z, ry, rg, o = {}) => at(x, y, z, 0, ry, 0, () => {
  const c = o.col || (rg.chance(.5) ? WO : mul(WO, rg.range(.78, 1.2))), st = o.st ?? rg.int(0, 2), b = .13, t = .05, v = () => mul(c, rg.range(.84, 1.14)); box(w - .1, h - .06, d - .1, 0, .01, 0, mul(c, .3), { c: 0 });
  const n = Math.max(2, Math.round(h / .25)); for (const s of [-1, 1]) {
    if (st < 2) for (let i = 0; i < n; i++) { const q = h / n; box(w - .06, q - .035, t, 0, i * q + .015, s * (d / 2 - .06), v(), { c: 0 }); box(t, q - .035, d - .06, s * (w / 2 - .06), i * q + .015, 0, v(), { c: 0 }); }
    else { const m = Math.round(w / .22), k = Math.round(d / .22); for (let i = 0; i < m; i++) box(w / m - .03, h - .03, t, (i + .5) * w / m - w / 2, .01, s * (d / 2 - .06), v(), { c: 0 }); for (let i = 0; i < k; i++) box(t, h - .03, d / k - .03, s * (w / 2 - .06), .01, (i + .5) * d / k - d / 2, v(), { c: 0 }); }
    const f = mul(c, 1.22); for (const y0 of st === 1 ? [] : [0, h - b]) { box(w, b, t, 0, y0, s * (d / 2 - .025), f, { c: .015 }); box(t, b, d - .1, s * (w / 2 - .025), y0, 0, f, { c: .015 }); }
    if (st === 0) { bar([-w / 2 + .1, b * .6, s * (d / 2 - .03)], [w / 2 - .1, h - b * .6, s * (d / 2 - .03)], .05, b * .9, f, { roll: 0 }); bar([s * (w / 2 - .03), b * .6, -d / 2 + .1], [s * (w / 2 - .03), h - b * .6, d / 2 - .1], .05, b * .9, f); }
    for (const q of [-1, 1]) if (st === 1) { box(.14, .16, .14, s * (w / 2 - .06), .0, q * (d / 2 - .06), ME, { c: .01 }); box(.14, .16, .14, s * (w / 2 - .06), h - .165, q * (d / 2 - .06), ME, { c: .01 }); } else box(b, h - .02, .06, s * (w / 2 - b / 2), 0, q * (d / 2 - .03), f, { c: .015 });
  }
  const m = Math.max(3, Math.round(d / .24)); for (let i = 0; i < m; i++) box(w - .02, .08, d / m - .032, 0, h - .08, (i + .5) * d / m - d / 2, v(), { c: .012 }); if (st !== 1) for (const s of [-1, 1]) for (let i = 0; i < m; i++) box(.035, .012, .035, s * (w / 2 - .08), h - .004, (i + .5) * d / m - d / 2, DARK, { c: 0 });
  if (o.rope) { for (const s of [-1, 1]) { cord([[s * w * .24, .02, d / 2 + .01], [s * w * .24, h + .012, d / 2 - .01], [s * w * .24, h + .012, -d / 2 + .01], [s * w * .24, .02, -d / 2 - .01]], .022, { st: 1 }); } }
  if (o.text) for (const f of ['+z', '+x', '-z', '-x']) { const q = f[1] === 'z' ? w : d, px = o.px ?? .055, e = f[0] === '+' ? 1 : -1; if (o.text.length * 4 * px > q - .1) continue; txt(o.text, px, f[1] === 'x' ? e * (w / 2 - (st ? .03 : -.005)) : 0, h * .52, f[1] === 'z' ? e * (d / 2 - (st ? .03 : -.005)) : 0, f, o.ink || mul(CREAM, .85), { l: 1 }); }
});
/** upright barrel, r at the belly, lid flat at y + h */
export const cask = (x, y, z, r, h, ry, rg, o = {}) => at(x, y, z, o.rx || 0, ry, o.rz || 0, () => {
  const c = o.col || mul(WO, rg.range(.85, 1.2)), n = o.seg ?? 14, q = r * .84, hp = o.hoop || mul(ME, .8), R = t => q + (r - q) * Math.sin(t * PI) ** .8; for (let k = 0; k < n; k++) lathe([[R(0), 0], [R(.2), h * .2], [R(.5), h * .5], [R(.8), h * .8], [R(1), h - .012], [R(1) - .02, h, 'e'], [R(1) - .055, h, 'e'], [R(1) - .06, h - .03]], n, 0, 0, 0, mul(c, rg.range(.78, 1.18)), { ru: 0, s0: k / n - .001, s1: (k + .5) / n, ph: 0, e: .6 });
  const m = 5, L = q - .05; for (let i = 0; i < m; i++) { const z0 = -L + i * 2 * L / m, z1 = z0 + 2 * L / m - .02, g = z => Math.sqrt(Math.max(0, L * L - z * z)) * .99; poly([[-g(z0), -z0], [-g(z1), -z1], [g(z1), -z1], [g(z0), -z0]], 0, h - .036, 0, '+y', mul(c, rg.range(.9, 1.15)), { ru: 0 }); } poly(Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * (q - .03), Math.sin(i / n * TAU) * (q - .03)]), 0, h - .044, 0, '+y', mul(c, .4), { ru: 0 });
  for (const t of [.06, .27, .73, .94]) { const e = R(t) + .014, d = .034; lathe([[e - .03, t * h - d], [e, t * h - d], [e, t * h + d], [e - .03, t * h + d]], n, 0, 0, 0, hp, { ph: 0, ru: .55, e: .3 }); }
  if (o.band) lathe([[R(.5) + .006, h * .4], [R(.5) + .006, h * .6]], n, 0, 0, 0, o.band, { ph: 0 }); if (o.tap) { cyl(.035, .03, .1, 6, 0, h * .24, R(.2) - .02, BRASS, { ax: 'z' }); box(.03, .1, .03, 0, h * .24, R(.2) + .05, BRASS, { c: 0 }); }
});
/** spoked cart wheel with its axle along x, hub centre at x,y,z; s = outward side */
export const cartwheel = (x, y, z, r, w, s, col, o = {}) => at(x, y, z, 0, s < 0 ? PI : 0, 0, () => {
  const n = o.n ?? 10, t = Math.max(.05, r * .17), sg = o.seg ?? 18, sp = o.sp ?? .055; lathe([[r - t, -w / 2], [r - .022, -w / 2], [r - .022, w / 2, 'e'], [r - t, w / 2], [r - t, -w / 2]], sg, 0, 0, 0, col, { ax: 'x', ru: 0 }); lathe([[r - .025, -w / 2 - .006], [r, -w / 2 - .006], [r, w / 2 + .006, 'e'], [r - .025, w / 2 + .006]], sg, 0, 0, 0, STEEL, { ax: 'x', ru: .5 });
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU; at(0, 0, 0, a, 0, 0, () => box(w * .5, r - t * .7, sp, 0, 0, 0, mul(col, 1.1), { c: 0, tz: .75 })); } const h = r * .22; lathe([[0, -w * .7], [h * .8, -w * .7], [h, -w * .2], [h, w * .3], [h * .7, w * .75, 'e'], [h * .45, w * .78, STEEL], [h * .4, w * 1.0, STEEL], [0, w * 1.0, STEEL]], 8, 0, 0, 0, mul(col, .85), { ax: 'x', ru: .2 });
});
/** running-bond brickwork on a flat face, centred on x, bottom y. skip(u, v) leaves bricks out */
export const bricks = (w, h, x, y, z, face, col, rg, o = {}) => {
  const bh = o.bh ?? .17, n = Math.max(1, Math.round(h / bh)), q = h / n, bl = o.bl ?? .4, [U, , N] = BAS[face]; dec(w, h, x - N[0] * .012, y + h / 2, z - N[2] * .012, face, mul(col, o.mortar ?? .5));
  for (let j = 0; j < n; j++) { let u = -w / 2 - (j & 1 ? bl / 2 : 0); while (u < w / 2 - .02) { const a = Math.max(u, -w / 2) + .012, b = Math.min(u + bl, w / 2) - .012, v = (j + .5) * q; u += bl; if (b - a < .05 || (o.skip && o.skip((a + b) / 2, v))) continue; const m = (a + b) / 2, k = rg.range(.74, 1.2), c = mul(rg.chance(.12) ? o.col2 || mul(col, .7) : col, k); if (rg.chance(o.out ?? .06)) box(N[0] ? .07 : b - a, q - .03, N[0] ? b - a : .07, x + U[0] * m, y + v - q / 2 + .015, z + U[2] * m, mul(c, 1.15), { c: .015 }); else dec(b - a, q - .03, x + U[0] * m, y + v, z + U[2] * m, face, c); } }
};
/** clipped leafy box, top flat at y1: jittered facets in several greens. skip(u, v) opens the faces along x */
export const foliage = (w, y0, y1, d, x, z, cols, rg, o = {}) => {
  const c = o.cell ?? .17, sd = rg.int(1, 999), hs = (a, b, e) => { const s = Math.sin(a * 12.99 + b * 78.23 + e * 37.7 + sd) * 43758.5; return s - Math.floor(s); }, nx = Math.max(2, Math.round(w / c)), ny = Math.max(2, Math.round((y1 - y0) / c)), nz = Math.max(2, Math.round(d / c)), J = o.j ?? .075, h = y1 - y0;
  const P = (i, j, k) => { const u = i / nx - .5, t = j / ny, v = k / nz - .5, e = hs(i, j, k), f = hs(k, i, j), X = 1 - (Math.abs(u) > .499 ? e * J * 2 / w : 0), Z = 1 - (Math.abs(v) > .499 ? f * J * 2 / d : 0), g = j === ny ? -(Math.abs(u) > .499 || Math.abs(v) > .499 ? .5 + .5 * e : .35 * e) * (o.jt ?? .07) : 0, m = o.shape ? o.shape(t) : 1; return [x + (u * X + (hs(j, k, i) - .5) * .45 / nx * (Math.abs(u) > .499 ? 0 : 1)) * w * m, y0 + t * h + g + (j && j < ny ? (f - .5) * .4 * h / ny : 0), z + (v * Z + (hs(j, i, k) - .5) * .45 / nz * (Math.abs(v) > .499 ? 0 : 1)) * d * m]; };
  const q = [x, (y0 + y1) / 2, z], face = (a, b, e, f, n) => { const l = hs(a[0], b[1], e[2]), k = cols[Math.floor(l * cols.length)], m = .72 + .6 * hs(b[0], e[1], a[2]), r = [(a[0] + e[0]) / 2 + n[0] * 5, (a[1] + e[1]) / 2 + n[1] * 5, (a[2] + e[2]) / 2 + n[2] * 5], s = [2 * a[0] - r[0], 2 * a[1] - r[1], 2 * a[2] - r[2]]; if (l > .5) { t3(a, b, e, s, mul(k, m)); t3(a, e, f, s, mul(k, m * .8)); } else { t3(a, b, f, s, mul(k, m)); t3(b, e, f, s, mul(k, m * 1.2)); } }; GR = 0;
  for (let i = 0; i < nx; i++) { for (let k = 0; k < nz; k++) face(P(i, ny, k), P(i + 1, ny, k), P(i + 1, ny, k + 1), P(i, ny, k + 1), [0, 1, 0]); for (let j = 0; j < ny; j++) for (const k of [0, nz]) { if (o.skip && o.skip((i + .5) / nx * w - w / 2, y0 + (j + .5) / ny * h)) continue; face(P(i, j, k), P(i + 1, j, k), P(i + 1, j + 1, k), P(i, j + 1, k), [0, 0, k ? 1 : -1]); } }
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (const i of [0, nx]) face(P(i, j, k), P(i, j, k + 1), P(i, j + 1, k + 1), P(i, j + 1, k), [i ? 1 : -1, 0, 0]); void q;
};
/** loose sprigs / wisps: thin blades lying on or sticking out of a surface point */
export const wisp = (x, y, z, l, a, up, col, w = .03) => { const c = Math.cos(a), s = Math.sin(a), e = [x + c * l, y + up, z + s * l], n = [-s * w / 2, 0, c * w / 2], q = [x + c * l / 2, y - 5, z + s * l / 2]; q4([x - n[0], y, z - n[2]], [x + n[0], y, z + n[2]], [e[0] + n[0], e[1], e[2] + n[2]], [e[0] - n[0], e[1], e[2] - n[2]], q, col); };
/** cloth sheet over a grid: f(u, v) -> [x, y, z], u,v 0..1; seen from above only */
export const sheet = (nu, nv, f, col, o = {}) => { seam(); GR = 0; const cf = typeof col === 'function' ? col : () => col, g = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(f(i / nu, j / nv)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i, a = g[k], b = g[k + 1], c = g[k + nu + 2], d = g[k + nu + 1], q = o.q || [(a[0] + c[0]) / 2, Math.min(a[1], c[1]) - 9, (a[2] + c[2]) / 2]; q4(a, b, c, d, q, cf(i, j), { ro: .95 }); } };
/** glowing coals heaped inside radius r */
export const coals = (x, y, z, r, rg, n = 12, s = .3) => { for (let i = 0; i < n; i++) { const a = i * 2.4, k = r * Math.sqrt(i / n), lit = i % 4 !== 3, f = () => rock(r * s, r * s * .75, r * s, x + Math.cos(a) * k, y + rg.range(0, .05) + (1 - k / r) * .06, z + Math.sin(a) * k, lit ? [2.3, .62, .1] : COAL, rg, { ru: rg.next() }); lit ? glow(2, f) : f(); } };
