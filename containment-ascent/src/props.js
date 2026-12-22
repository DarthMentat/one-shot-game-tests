// All furniture / machinery / lamp fixtures of a level. One merged lit mesh (casts), one lit detail mesh (no cast),
// one HDR emissive mesh, one billboard mesh (flames + halos) and at most one glass mesh per room, plus a mesh per locker door.
import { THREE, RNG, uniforms, patchMaterial, clamp, lerp, damp, TAU } from './shared.js';

const N_CH = 96; // emissive brightness channels per level: 0 = steady, 1 = nervous flicker, 2.. = lamps, then lockers / stations
const _col = new THREE.Color();
const C = hex => { _col.set(hex); return [_col.r, _col.g, _col.b]; };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ------------------------------------------------------------------ geometry kit
class Buf {
  constructor(cap = 6000) { this.cap = cap; this.n = 0; this.p = new Float32Array(cap * 3); this.nn = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3); this.uv = new Float32Array(cap * 2); this.s = new Float32Array(cap * 4); }
  grow() { this.cap *= 2; for (const k of ['p', 'nn', 'c', 'uv', 's']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; } }
  geometry(margin = 0) {
    const g = new THREE.BufferGeometry(), n = this.n; const at = (k, name, sz) => g.setAttribute(name, new THREE.BufferAttribute(this[k].slice(0, n * sz), sz));
    at('p', 'position', 3); at('nn', 'normal', 3); at('c', 'color', 3); at('uv', 'uv', 2); at('s', 'aS', 4);
    g.computeBoundingSphere(); g.boundingSphere.radius += margin; this.n = 0; return g;
  }
}
const pool = []; const getBuf = () => pool.pop() || new Buf();

let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; const stack = [];
const push = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => {
  stack.push(M); const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Ry * Rx * Rz
  const r = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx], m = M, o = new Array(12);
  for (let i = 0; i < 3; i++) { const a = m[i * 4], b = m[i * 4 + 1], c = m[i * 4 + 2]; for (let j = 0; j < 3; j++) o[i * 4 + j] = (a * r[j] + b * r[3 + j] + c * r[6 + j]) * s; o[i * 4 + 3] = a * x + b * y + c * z + m[i * 4 + 3]; }
  M = o;
};
const pop = () => { M = stack.pop(); };
const world = (x, y, z) => [M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]];

// builder state
let B = null;            // current room's buffers
let T = 'cast';          // target buffer: cast | det | glass
let FY = 0, RUST = .3, MOSS = 0, CHAR = 0, KEEP = 0, OU = 0, OV = 0, WARP = null;
const V = new Float64Array(24);
const vtx = (i, x, y, z, nx, ny, nz) => {
  if (WARP) { const w = WARP(x, y, z); x = w[0]; y = w[1]; z = w[2]; }
  const o = i * 6, m = M; V[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; V[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; V[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  let a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[4] * nx + m[5] * ny + m[6] * nz, c = m[8] * nx + m[9] * ny + m[10] * nz; const l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
  V[o + 3] = a * l; V[o + 4] = b * l; V[o + 5] = c * l;
};
const _ord = [0, 0, 0];
/** lit triangle from temp vertices; colour gets height/facing gradients, uv is box projected */
const tri = (a, b, c, col, rough, rust, moss, flat = false) => {
  const buf = B[T]; if (buf.n + 3 > buf.cap) buf.grow();
  const A = a * 6, D = b * 6, E = c * 6; const ux = V[D] - V[A], uy = V[D + 1] - V[A + 1], uz = V[D + 2] - V[A + 2], vx = V[E] - V[A], vy = V[E + 1] - V[A + 1], vz = V[E + 2] - V[A + 2];
  const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
  const d = gx * (V[A + 3] + V[D + 3] + V[E + 3]) + gy * (V[A + 4] + V[D + 4] + V[E + 4]) + gz * (V[A + 5] + V[D + 5] + V[E + 5]);
  _ord[0] = A; _ord[1] = d < 0 ? E : D; _ord[2] = d < 0 ? D : E; const ax = Math.abs(gx), ay = Math.abs(gy), az = Math.abs(gz);
  for (let i = 0; i < 3; i++) {
    const o = _ord[i], n = buf.n++, x = V[o], y = V[o + 1], z = V[o + 2], ny = V[o + 4]; const n3 = n * 3, n2 = n * 2, n4 = n * 4;
    buf.p[n3] = x; buf.p[n3 + 1] = y; buf.p[n3 + 2] = z; buf.nn[n3] = V[o + 3]; buf.nn[n3 + 1] = ny; buf.nn[n3 + 2] = V[o + 5];
    const h = y - FY, s = h < 0 ? 0 : h > .7 ? 1 : h / .7; let k = flat ? 1.25 : ny > .55 ? 1.2 + .42 * s : (ny < -.4 ? .6 : 1.3) * (.58 + .42 * s);
    if (CHAR) { const q = .5 + .5 * Math.sin(x * 5.1 + y * 3.3) * Math.sin(z * 4.7 - y * 2.1); k *= lerp(1, .14, clamp(CHAR * (.55 + q * .7), 0, 1)); }
    buf.c[n3] = col[0] * k; buf.c[n3 + 1] = col[1] * k; buf.c[n3 + 2] = col[2] * k;
    if (ay >= ax && ay >= az) { buf.uv[n2] = x * .42 + OU; buf.uv[n2 + 1] = z * .42 + OV; } else { buf.uv[n2] = (ax > az ? z : x) * .42 + OU; buf.uv[n2 + 1] = y * .42 + OV; }
    buf.s[n4] = rough; buf.s[n4 + 1] = clamp(rust + (flat ? 0 : (1 - s) * RUST * .3), 0, 1); buf.s[n4 + 2] = moss * (ny > .3 ? 1 : .55 * (1 - s) + .12); buf.s[n4 + 3] = KEEP;
  }
};
const quad = (col, ro, ru, mo, fl) => { tri(0, 1, 2, col, ro, ru, mo, fl); tri(0, 2, 3, col, ro, ru, mo, fl); };
const opt = (o, col) => { const e = o.e ?? .5, l = (col[0] + col[1] + col[2]) / 3; return { ro: o.ro ?? .78, ru: o.ru ?? RUST, mo: o.mo ?? MOSS, ed: e ? mix(mul(col, 1.5), [l * 1.9 + .03, l * 1.9 + .03, l * 1.95 + .03], e) : col }; };
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
const _p = [0, 0, 0], _n = [0, 0, 0];
/** chamfered box with worn (lighter) edges. y = bottom. o:{r:[rx,ry,rz], c:chamfer, e:edge wear 0..1, ro, ru, mo, tx,tz: top scale, sx: top shift x, sz: top shift z} */
const box = (w, h, d, x, y, z, col, o = {}) => {
  const q = opt(o, col), H = [w / 2, h / 2, d / 2], c = Math.min(o.c ?? .03, w * .3, h * .3, d * .3), r = o.r, tx = o.tx ?? 1, tz = o.tz ?? 1, sx = o.sx || 0, sz = o.sz || 0; push(x, y + h / 2, z, r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0);
  const pt = (i, nx, ny, nz) => { const k = (_p[1] + H[1]) / h; vtx(i, _p[0] * lerp(1, tx, k) + sx * k, _p[1], _p[2] * lerp(1, tz, k) + sz * k, nx, ny, nz); };
  for (const [a, b, e, s] of FACES) { _n[0] = _n[1] = _n[2] = 0; _n[a] = s; for (let i = 0; i < 4; i++) { _p[a] = s * H[a]; _p[b] = (i === 1 || i === 2 ? 1 : -1) * (H[b] - c); _p[e] = (i > 1 ? 1 : -1) * (H[e] - c); pt(i, _n[0], _n[1], _n[2]); } quad(col, q.ro, q.ru, q.mo); }
  if (c > .004) {
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3; for (let k = 0; k < 4; k++) { const sa = k & 1 ? 1 : -1, sb = k & 2 ? 1 : -1; if (sa < 0 && a === 1 || sb < 0 && b === 1) { if (!o.under) continue; } _n[e] = 0; _n[a] = sa; _n[b] = sb; for (let i = 0; i < 4; i++) { const f = i < 2; _p[e] = (i === 1 || i === 2 ? 1 : -1) * (H[e] - c); _p[a] = sa * (f ? H[a] : H[a] - c); _p[b] = sb * (f ? H[b] - c : H[b]); pt(i, _n[0], _n[1], _n[2]); } quad(q.ed, q.ro, q.ru + .06, q.mo); } }
    for (let k = 0; k < 8; k++) { const s = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]; if (s[1] < 0) continue; for (let i = 0; i < 3; i++) { for (let a = 0; a < 3; a++) _p[a] = s[a] * (a === i ? H[a] : H[a] - c); pt(i, s[0], s[1], s[2]); } tri(0, 1, 2, q.ed, q.ro, q.ru, q.mo); }
  }
  pop();
};
/** surface of revolution. prof = [[r,y,(colour)],...] bottom->top. o:{r, ax:'x'|'z', seg0,seg1 (partial arc 0..1), ro,ru} (x,y,z)=origin */
const lathe = (prof, seg, x, y, z, col, o = {}) => {
  const q = opt(o, col), r = o.r; push(x, y, z, o.ax === 'z' ? Math.PI / 2 : r ? r[0] : 0, r ? r[1] : 0, o.ax === 'x' ? -Math.PI / 2 : r ? r[2] : 0); const s0 = o.s0 ?? 0, s1 = o.s1 ?? 1, ph = o.ph ?? .5 / seg;
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1, cc] = prof[i + 1]; const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy); if (l < 1e-5) continue; const nr = dy / l, ny = -dr / l, c1 = cc === 'e' ? q.ed : cc || col;
    for (let k = 0; k < seg; k++) {
      const f0 = (k + ph * seg) / seg, f1 = (k + 1 + ph * seg) / seg; if (k / seg < s0 || k / seg >= s1) continue; const a = f0 * TAU, b = f1 * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      vtx(0, ca * r0, y0, sa * r0, ca * nr, ny, sa * nr); vtx(1, cb * r0, y0, sb * r0, cb * nr, ny, sb * nr); vtx(2, cb * r1, y1, sb * r1, cb * nr, ny, sb * nr); vtx(3, ca * r1, y1, sa * r1, ca * nr, ny, sa * nr);
      if (r0 > 1e-4) tri(0, 1, 2, c1, q.ro, q.ru, q.mo); if (r1 > 1e-4) tri(0, 2, 3, c1, q.ro, q.ru, q.mo);
    }
  } pop();
};
/** capped cylinder with worn rims; y = bottom for vertical ones, (x,y,z) = one end for ax x/z */
const cyl = (rb, rt, h, seg, x, y, z, col, o = {}) => { const c = Math.min(o.c ?? .025, h * .3, rt * .4); lathe([[0, 0], [rb, 0], [rt, h - c], [rt - c, h, 'e'], [0, h]], seg, x, y, z, col, o); };
/** tube along points. rad = number or f(t) */
const tube = (pts, rad, seg, col, o = {}) => {
  const q = opt({ e: 0, ...o }, col), n = pts.length, fr = typeof rad === 'function' ? rad : () => rad; let px = 0, py = 0, pz = 0; const R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    if (!i) { if (Math.abs(ty) > .8) { px = 1; } else { py = 1; } } const dt = px * tx + py * ty + pz * tz; px -= tx * dt; py -= ty * dt; pz -= tz * dt; const m = Math.hypot(px, py, pz) || 1; px /= m; py /= m; pz /= m;
    const bx = ty * pz - tz * py, by = tz * px - tx * pz, bz = tx * py - ty * px, r = fr(i / (n - 1)), ring = [];
    for (let k = 0; k < seg; k++) { const an = k / seg * TAU, c = Math.cos(an), s = Math.sin(an), nx = px * c + bx * s, ny = py * c + by * s, nz = pz * c + bz * s; ring.push([pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz]); } R.push(ring);
  }
  const vv = (i, v) => vtx(i, v[0], v[1], v[2], v[3], v[4], v[5]);
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; vv(0, R[i][k]); vv(1, R[i][k2]); vv(2, R[i + 1][k2]); vv(3, R[i + 1][k]); quad(col, q.ro, q.ru, q.mo); }
  if (!o.open) for (const e of [0, n - 1]) { const p = pts[e], t = pts[e ? n - 2 : 1]; const nx = p[0] - t[0], ny = p[1] - t[1], nz = p[2] - t[2]; for (let k = 1; k < seg - 1; k++) { let j = 0; for (const v of [R[e][0], R[e][k], R[e][k + 1]]) vtx(j++, v[0], v[1], v[2], nx, ny, nz); tri(0, 1, 2, o.tip || col, q.ro, q.ru, q.mo); } }
};
/** Catmull-Rom smoothed tube */
const hose = (pts, rad, col, o = {}) => {
  const out = [], n = pts.length, st = o.st ?? 4; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)]; for (let k = 0; k < st; k++) { const t = k / st, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } } out.push(pts[n - 1]);
  tube(out, rad, o.seg ?? 5, col, o);
};
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 1), a = Float32Array.from(g.attributes.position.array); g.dispose(); return a; })();
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
/** lumpy organic blob */
const blob = (rx, ry, rz, x, y, z, col, o = {}) => {
  const n = o.n ?? .28, sd = o.sd ?? x * 3 + z; push(x, y, z, 0, o.ry || 0, o.rz || 0); const ro = o.ro ?? .35, ru = o.ru ?? 0, mo = o.mo ?? 0;
  for (let i = 0; i < ICO.length; i += 9) { for (let k = 0; k < 3; k++) { const a = ICO[i + k * 3], b = ICO[i + k * 3 + 1], c = ICO[i + k * 3 + 2], f = 1 + (hash3(Math.round(a * 50) + sd, Math.round(b * 50), Math.round(c * 50)) - .5) * 2 * n; vtx(k, a * rx * f, b * ry * f, c * rz * f, a / rx, b / ry, c / rz); } tri(0, 1, 2, col, ro, ru, mo); } pop();
};
/** extrude a convex-ish side profile [[z,y],...] (counter-clockwise or not) along x, with worn edge strips */
const extrudeX = (prof, len, x, y, z, col, o = {}) => {
  const q = opt(o, col), n = prof.length, c = o.c ?? .03; push(x, y, z, 0, o.ry || 0, 0); let cz = 0, cy = 0; for (const p of prof) { cz += p[0] / n; cy += p[1] / n; }
  for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n], c1 = b[2] === 'e' ? q.ed : col; let nz = b[1] - a[1], ny = -(b[0] - a[0]); if (nz * ((a[0] + b[0]) / 2 - cz) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nz = -nz; ny = -ny; } const L = len / 2, S = o.div || 1; for (let k = 0; k < S; k++) { const x0 = -L + len * k / S, x1 = -L + len * (k + 1) / S; vtx(0, x0, a[1], a[0], 0, ny, nz); vtx(1, x1, a[1], a[0], 0, ny, nz); vtx(2, x1, b[1], b[0], 0, ny, nz); vtx(3, x0, b[1], b[0], 0, ny, nz); quad(c1, q.ro, q.ru, q.mo); } }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n], X = s * len / 2; vtx(0, X, cy, cz, s, 0, 0); vtx(1, X, a[1], a[0], s, 0, 0); vtx(2, X, b[1], b[0], s, 0, 0); tri(0, 1, 2, col, q.ro, q.ru, q.mo); }
  pop();
};
const BAS = { '+z': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], '+x': [[0, 0, -1], [0, 1, 0], [1, 0, 0]], '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], '+y': [[1, 0, 0], [0, 0, -1], [0, 1, 0]] };
/** flat painted polygon on a surface (goes to the non-casting mesh). pts are 2D in the face plane, (x,y,z) = point on the surface */
const poly = (pts, x, y, z, face, col, o = {}) => {
  const keep = T; if (T === 'cast') T = 'det'; const [U, W, N] = typeof face === 'string' ? BAS[face] : face, off = .012 + (o.l || 0) * .008, ca = Math.cos(o.a || 0), sa = Math.sin(o.a || 0);
  const pv = (i, p) => { const u = p[0] * ca - p[1] * sa, v = p[0] * sa + p[1] * ca; vtx(i, x + U[0] * u + W[0] * v + N[0] * off, y + U[1] * u + W[1] * v + N[1] * off, z + U[2] * u + W[2] * v + N[2] * off, N[0], N[1], N[2]); };
  for (let i = 1; i < pts.length - 1; i++) { pv(0, pts[0]); pv(1, pts[i]); pv(2, pts[i + 1]); tri(0, 1, 2, col, o.ro ?? .8, o.ru ?? RUST * .8, o.mo ?? 0, o.flat); } T = keep;
};
const dec = (w, h, x, y, z, face, col, o) => poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, z, face, col, o);
const disc = (r, x, y, z, face, col, o = {}, seg = 9) => { const p = []; for (let i = 0; i < seg; i++) { const a = i / seg * TAU, k = o.rg ? 1 + (o.rg.next() - .5) * (o.j ?? .5) : 1; p.push([Math.cos(a) * r * k * (o.sx ?? 1), Math.sin(a) * r * k]); } poly(p, x, y, z, face, col, o); };
/** diagonal hazard stripes w x h centred at x,y,z */
const stripes = (w, h, x, y, z, face, a, b, o = {}) => {
  dec(w, h, x, y, z, face, a, o); const s = o.s ?? .16, n = Math.ceil((w + h) / (2 * s));
  for (let i = 0; i <= n; i++) { let p = [[-w / 2 - h + i * 2 * s, -h / 2], [-w / 2 - h + i * 2 * s + s, -h / 2], [-w / 2 + i * 2 * s + s, h / 2], [-w / 2 + i * 2 * s, h / 2]]; for (const [sg, lim] of [[1, w / 2], [-1, w / 2]]) { const out = []; for (let k = 0; k < p.length; k++) { const A = p[k], D = p[(k + 1) % p.length], ia = A[0] * sg <= lim, ib = D[0] * sg <= lim; if (ia) out.push(A); if (ia !== ib) { const t = (lim * sg - A[0]) / (D[0] - A[0]); out.push([lim * sg, A[1] + (D[1] - A[1]) * t]); } } p = out; } if (p.length > 2) poly(p, x, y, z, face, b, { ...o, l: (o.l || 0) + 1 }); }
};
const FONT = { 0: 'ptttp', 1: 'gcggp', 2: 'phpdp', 3: 'phphp', 4: 'ttphh', 5: 'pdphp', 6: 'pdptp', 7: 'phhgg', 8: 'ptptp', 9: 'ptphp', B: 'xtxtx', C: 'pdddp', X: 'ttgtt', H: 'ttptt', E: 'pdxdp', A: 'gtptt', V: 'ttttg', T: 'pgggg', '-': 'aapaa', '!': 'gggag', ' ': 'aaaaa' }, BITS = { p: [1, 1, 1], t: [1, 0, 1], g: [0, 1, 0], c: [1, 1, 0], d: [1, 0, 0], h: [0, 0, 1], x: [1, 1, 0], a: [0, 0, 0] };
/** 3x5 pixel stencil text, h = letter height */
const text = (str, h, x, y, z, face, col, o = {}) => { const u = h / 5, W = str.length * 4 * u - u, [U] = BAS[face]; str = String(str); for (let i = 0; i < str.length; i++) { const f = FONT[str[i]] || FONT[8]; for (let r = 0; r < 5; r++) { const b = BITS[f[r]]; for (let c = 0; c < 3; c++) { if (!b[c]) continue; let e = c; while (e < 2 && b[e + 1]) e++; const cx = -W / 2 + (i * 4 + (c + e + 1) / 2) * u, cy = h / 2 - (r + .5) * u; dec((e - c + 1) * u, u, x + U[0] * cx, y + cy, z + U[2] * cx, face, col, { l: 1, ...o }); c = e; } } } };
/** hazard diamond label */
const diamond = (s, x, y, z, face, bg, ink, o = {}) => { dec(s * 1.25, s * 1.25, x, y, z, face, ink, { a: Math.PI / 4, ...o }); dec(s, s, x, y, z, face, bg, { a: Math.PI / 4, ...o, l: (o.l || 0) + 1 }); const l = (o.l || 0) + 2; dec(s * .2, s * .5, x, y + s * .1, z, face, ink, { ...o, l }); dec(s * .2, s * .16, x, y - s * .34, z, face, ink, { ...o, l }); };
const cross = (s, x, y, z, face, col, o = {}) => { dec(s, s * .34, x, y, z, face, col, o); dec(s * .34, s, x, y, z, face, col, { ...o, l: (o.l || 0) + .5 }); };
const rivets = (pts, r, col) => { for (const [x, y, z, f] of pts) { const N = BAS[f][2]; const k = T; T = 'det'; box(N[0] ? r : r * 2, N[1] ? r : r * 2, N[2] ? r : r * 2, x + N[0] * r * .5, y - r, z + N[2] * r * .5, col, { c: r * .4, ru: .5 }); T = k; } };
/** glossy spill on the floor */
const puddle = (r, x, z, col, rg, o = {}) => { disc(r, x, .012, z, '+y', col, { rg, j: .7, ro: .16, ru: 0, flat: 1, ...o }, 12); };

// ---- emissive kit: aS = (channel, kind, seed, 0). kinds: 0 bulb, 1 screen, 2 specimen liquid, 3 porthole, 4 blinking LED, 5 embers/cracks
let CH = 0, KIND = 0, ESEED = 0;
const em = (ch, kind, seed, fn) => { const a = CH, b = KIND, c = ESEED; CH = ch; KIND = kind; ESEED = seed; fn(); CH = a; KIND = b; ESEED = c; };
const eTri = (a, b, c, col, uv) => {
  const buf = B.emis; if (buf.n + 3 > buf.cap) buf.grow(); let k = 0;
  for (const i of [a, b, c]) { const o = i * 6, n = buf.n++; for (let j = 0; j < 3; j++) { buf.p[n * 3 + j] = V[o + j]; buf.nn[n * 3 + j] = V[o + 3 + j]; buf.c[n * 3 + j] = col[j]; } buf.uv[n * 2] = uv ? uv[k * 2] : 0; buf.uv[n * 2 + 1] = uv ? uv[k * 2 + 1] : 0; k++; buf.s[n * 4] = CH; buf.s[n * 4 + 1] = KIND; buf.s[n * 4 + 2] = ESEED; buf.s[n * 4 + 3] = KEEP; }
};
const eQuad = (w, h, x, y, z, face, col, o = {}) => { const [U, W, N] = typeof face === 'string' ? BAS[face] : face, f = .014 + (o.l || 0) * .008; for (let i = 0; i < 4; i++) { const u = (i === 1 || i === 2 ? .5 : -.5) * w, v = (i > 1 ? .5 : -.5) * h; vtx(i, x + U[0] * u + W[0] * v + N[0] * f, y + U[1] * u + W[1] * v + N[1] * f, z + U[2] * u + W[2] * v + N[2] * f, N[0], N[1], N[2]); } eTri(0, 1, 2, col, [0, 0, 1, 0, 1, 1]); eTri(0, 2, 3, col, [0, 0, 1, 1, 0, 1]); };
const ePoly = (pts, x, y, z, face, col, o = {}) => { const [U, W, N] = BAS[face], f = .014 + (o.l || 0) * .008; const pv = (i, p) => vtx(i, x + U[0] * p[0] + W[0] * p[1] + N[0] * f, y + U[1] * p[0] + W[1] * p[1] + N[1] * f, z + U[2] * p[0] + W[2] * p[1] + N[2] * f, N[0], N[1], N[2]); for (let i = 1; i < pts.length - 1; i++) { pv(0, pts[0]); pv(1, pts[i]); pv(2, pts[i + 1]); eTri(0, 1, 2, col, [...pts[0], ...pts[i], ...pts[i + 1]]); } };
/** emissive body of revolution. uvMode 'view': uv = (metres across the view, height 0..1) for the specimen shader */
const eLathe = (prof, seg, x, y, z, col, o = {}) => {
  const r = o.r; push(x, y, z, o.ax === 'z' ? Math.PI / 2 : r ? r[0] : 0, r ? r[1] : 0, o.ax === 'x' ? -Math.PI / 2 : r ? r[2] : 0); const y0 = prof[0][1], y1 = prof[prof.length - 1][1], c = world(0, 0, 0), uv = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = k / seg * TAU, b = (k + 1) / seg * TAU, A = prof[i], D = prof[i + 1]; vtx(0, Math.cos(a) * A[0], A[1], Math.sin(a) * A[0], Math.cos(a), 0, Math.sin(a)); vtx(1, Math.cos(b) * A[0], A[1], Math.sin(b) * A[0], Math.cos(b), 0, Math.sin(b)); vtx(2, Math.cos(b) * D[0], D[1], Math.sin(b) * D[0], Math.cos(b), 0, Math.sin(b)); vtx(3, Math.cos(a) * D[0], D[1], Math.sin(a) * D[0], Math.cos(a), 0, Math.sin(a));
    for (let j = 0; j < 4; j++) { uv[j * 2] = ((V[j * 6] - c[0]) - (V[j * 6 + 2] - c[2])) * Math.SQRT1_2; uv[j * 2 + 1] = ((j < 2 ? A[1] : D[1]) - y0) / (y1 - y0); }
    eTri(0, 1, 2, col, [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]]); eTri(0, 2, 3, col, [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]]);
  } pop();
};
const eBox = (w, h, d, x, y, z, col, o = {}) => { push(x, y + h / 2, z, ...(o.r || [0, 0, 0])); eQuad(w, h, 0, 0, d / 2, '+z', col, { l: -1.75 }); eQuad(w, h, 0, 0, -d / 2, '-z', col, { l: -1.75 }); eQuad(d, h, w / 2, 0, 0, '+x', col, { l: -1.75 }); eQuad(d, h, -w / 2, 0, 0, '-x', col, { l: -1.75 }); eQuad(w, d, 0, h / 2, 0, '+y', col, { l: -1.75 }); pop(); };
// ---- billboards: aS = (corner x, corner y, seed, channel), uv = (type 0 flame / 1 halo, aspect) + color
const bill = (type, x, y, z, w, h, col, ch, seed) => { const buf = B.fx, p = world(x, y, z); if (buf.n + 6 > buf.cap) buf.grow(); for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { const n = buf.n++; buf.p.set(p, n * 3); buf.nn[n * 3] = w; buf.nn[n * 3 + 1] = h; buf.nn[n * 3 + 2] = 0; buf.c.set(col, n * 3); buf.uv[n * 2] = type; buf.uv[n * 2 + 1] = KEEP; buf.s[n * 4] = u; buf.s[n * 4 + 1] = v; buf.s[n * 4 + 2] = seed; buf.s[n * 4 + 3] = ch; } };
const flame = (x, y, z, w, h, ch, seed) => bill(0, x, y, z, w / 2, h, [1, 1, 1], ch, seed);
const halo = (x, y, z, r, col, ch) => bill(1, x, y, z, r, r, col, ch, 0);

// ------------------------------------------------------------------ palette (per level)
let P = null;
const palette = def => {
  const metal = C(def.metal), conc = C(def.concrete), accent = C(def.accent), th = def.theme; const t = (hex, k = .28) => mix(C(hex), metal, k);
  return {
    def, th, steel: mul(mix(metal, C(0x5d6b79), .45), 1.25), dark: mul(mix(metal, C(0x2a313a), .6), .75), black: C(0x16181c), rubber: C(0x1b1d21), conc: mul(conc, 1.05), concD: mul(conc, .62), accent: mix(accent, C(0x6a6a68), .15),
    ochre: t(0x94702c), olive: t(0x566039), white: t(0xa39f90, .22), rust: C(0x6a3a22), blue: t(0x3c5468), green: t(0x3f6a5c, .15), red: t(0x7c3226, .12), orange: t(0xa35a22, .1), hazY: t(0xa8842c, .1), ink: C(0x1a1a1c), paper: C(0x9c988a), wood: t(0x5d4632, .15), cloth: t(th === 'admin' ? 0x54483c : 0x46504e, .1),
    growth: C(def.growth), fluid: C(def.fluid), cold: C(def.cold), lamp: C(def.lamp), leaf: C(0x4b5f30), dead: C(0x5a4a30),
    rust0: { vault: .17, flooded: .25, genetics: .06, reactor: .2, admin: .05 }[th] ?? .25,
  };
};
const bolt = (x, y, z, f, col = P.steel) => rivets([[x, y, z, f]], .028, col);
// kinds something can grow on: [half extent x, half extent z, height] of the solid part, in local space (0 = skip that side)
const SOLID = { crate: [.46, .42, .75], crateStack: [.67, .63, .8], column: [.36, .36, 2.2], generator: [0, .47, 1], cabinet: [.6, .25, 1.5], vat: [1.04, 1.04, 1.9], tank: [.72, .72, .5], machine: [0, .39, 1.3], drum: [.35, .35, .9], barrier: [0, .25, .3], planter: [.8, .35, .5] };
/** something alive creeping up the camera-facing sides (called with an unrotated, translated matrix) */
const creep = (p, rg, n, col, leafy) => {
  const S = SOLID[p.kind]; if (!S) return; const q = Math.abs(Math.sin(p.rot)) > .5, hx = q ? S[1] : S[0], hz = q ? S[0] : S[1], round = p.shape === 'circle', keep = T; T = 'det';
  for (let i = 0; i < n; i++) {
    const top = rg.range(.4, 1) * S[2], pts = [], a = Math.PI / 4 + rg.range(-1.2, 1.2), side = !hz ? 1 : !hx ? 0 : rg.int(0, 1); let u = rg.range(-.85, .85);
    const at = (uu, y, o) => round ? [Math.cos(a + uu * .5) * (S[0] + o), y, Math.sin(a + uu * .5) * (S[0] + o)] : side ? [hx + o, y, uu * hz] : [uu * hx, y, hz + o];
    for (let k = 0; k <= 5; k++) { pts.push(at(u, top * k / 5 + .02, k ? .015 : .09)); u = clamp(u + rg.range(-.22, .22), -.95, .95); }
    const r0 = leafy ? .025 : rg.range(.045, .08); tube(pts, t => r0 * (1 - t * .75), 5, mul(col, leafy ? .7 : rg.range(.75, 1.15)), { ro: leafy ? .8 : .3, ru: 0, mo: 0 });
    if (leafy) for (let k = 0; k < 10; k++) { const v = pts[rg.int(0, 5)]; leaf(v[0] + rg.range(-.1, .1), v[1] + rg.range(-.05, .15), v[2] + rg.range(-.02, .08), rg.range(.08, .14), rg, col); }
    else { blob(r0 * 2.4, r0 * 1.3, r0 * 2, pts[0][0], .03, pts[0][2], col, { ry: rg.next() * 6 }); if (rg.chance(.6)) { const v = pts[rg.int(2, 4)]; blob(r0 * 1.5, r0 * 1.5, r0 * 1.3, v[0], v[1], v[2], mul(col, 1.25)); } }
  } T = keep;
};
const leaf = (x, y, z, s, rg, col) => { push(x, y, z, rg.range(-.9, .5), rg.next() * TAU, rg.range(-.4, .4)); const c = mul(col, rg.range(.7, 1.45)); vtx(0, 0, 0, -s * .2, 0, 1, 0); vtx(1, s * .55, s * .12, s * .5, 0, 1, 0); vtx(2, 0, 0, s * 1.3, 0, 1, 0); vtx(3, -s * .55, s * .12, s * .5, 0, 1, 0); quad(c, .75, 0, 0, 1); pop(); };
const papers = (rg, n, x, y, z, w, d) => { for (let i = 0; i < n; i++) dec(.17, .23, x + rg.range(-w, w), y, z + rg.range(-d, d), '+y', mul(P.paper, rg.range(.7, 1.1)), { a: rg.next() * 3, l: i * .4, ru: 0 }); };
/** flask / beaker in glass with coloured liquid */
const flask = (x, y, z, s, liq, kind) => { const k = T; T = 'glass'; const g = [.5, .62, .66]; if (kind) lathe([[.055 * s, 0], [.055 * s, .2 * s]], 7, x, y, z, g, { ru: 0, ro: .1 }); else lathe([[.09 * s, 0], [.03 * s, .15 * s], [.03 * s, .24 * s]], 7, x, y, z, g, { ru: 0, ro: .1 }); T = 'det'; if (liq) lathe(kind ? [[.05 * s, .005], [.05 * s, .12 * s], [0, .12 * s]] : [[.08 * s, .005], [.055 * s, .075 * s], [0, .075 * s]], 7, x, y, z, liq, { ru: 0, ro: .25 }); T = k; };
/** chunky CRT monitor facing +z, screen tilted up; ch = channel or null for a dead one */
const monitor = (w, h, x, y, z, ry, tilt, body, ch, col, seed) => {
  push(x, y, z, 0, ry, 0); box(w * .5, .06, .22, 0, 0, 0, P.dark, { ru: .1 }); push(0, h / 2 + .06, 0, -tilt, 0, 0); box(w, h, .16, 0, -h / 2, .04, body, { ru: .08, c: .035, e: .6 }); box(w * .7, h * .72, .2, 0, -h * .36, -.12, mul(body, .7), { ru: .08 });
  const sw = w - .1, sh = h - .12; dec(sw + .03, sh + .03, 0, .015, .12, '+z', P.black, { ro: .3, ru: 0 });
  if (ch != null) em(ch, 1, seed, () => eQuad(sw, sh, 0, .015, .13, '+z', col)); else { dec(sw, sh, 0, .015, .13, '+z', C(0x20262b), { ro: .15, ru: 0 }); const c = mul(P.steel, 1.2); for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed * 6; dec(.02, sh * .5, Math.cos(a) * sh * .22, .015 + Math.sin(a) * sh * .22, .14, '+z', c, { a: a - Math.PI / 2, ru: 0 }); } }
  pop(); pop();
};

// ------------------------------------------------------------------ storage
const caseBox = (w, h, d, x, y, z, ry, col, rg, o = {}) => { // equipment case with metal corner posts, lid seam, straps, stencils
  push(x, y, z, 0, ry, 0); const m = mul(P.steel, .95), e = .045;
  box(w - .05, h - .05, d - .05, 0, .03, 0, col, { c: .02 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.1, h, .1, sx * (w / 2 - .05), 0, sz * (d / 2 - .05), m, { c: .025, e: .7 });
  const lid = h * .72; for (const sz of [-1, 1]) { box(w - .16, e * 1.6, .06, 0, h - .075, sz * (d / 2 - .03), m, { c: .02, e: .7 }); box(w - .16, .08, .06, 0, 0, sz * (d / 2 - .03), mul(m, .8), { c: .02 }); dec(w - .2, .03, 0, lid, sz * (d / 2 - .025), sz > 0 ? '+z' : '-z', P.black); }
  for (const sx of [-1, 1]) { box(.06, e * 1.6, d - .16, sx * (w / 2 - .03), h - .075, 0, m, { c: .02, e: .7 }); box(.06, .08, d - .16, sx * (w / 2 - .03), 0, 0, mul(m, .8), { c: .02 }); dec(d - .2, .03, sx * (w / 2 - .025), lid, 0, sx > 0 ? '+x' : '-x', P.black); }
  if (o.strap !== false && w > .6) for (const s of w > .85 ? [-1, 1] : [0]) { const X = s * w * .26, c = o.strapCol || P.rubber; box(.09, h + .012, d + .012, X, .004, 0, c, { c: .012, e: .15, ru: 0 }); T = 'det'; for (const sz of [-1, 1]) box(.13, .1, .05, X, lid - .05, sz * (d / 2 + .01), mul(P.steel, 1.3), { c: .015, e: .6 }); T = 'cast'; }
  const lab = String(rg.int(10, 99)), ink = o.ink || mix(col, P.white, .75), k = rg.int(0, 2), sy = h * .36;
  if (h > .4) for (const f of ['+z', '-z', '+x', '-x']) { const N = BAS[f][2], hw = N[0] ? d : w, X = N[0] * (w / 2 - .025), Z = N[2] * (d / 2 - .025); if (hw < .5) continue; if ((k + (N[0] ? 1 : 0)) % 2) text(lab, h * .3, X, sy, Z, f, ink, { ru: .5 }); else diamond(Math.min(h, hw) * .26, X, sy, Z, f, P.hazY, P.ink); }
  pop();
};
const crateCol = rg => mul(rg.pick([P.olive, P.steel, P.ochre, P.blue, P.white, P.accent, P.olive]), 1.25);
const D = {}; // drawing functions by prop kind
D.crate = (p, rg) => {
  const t = rg.range(-.07, .07); caseBox(.92, .8, .84, 0, 0, 0, t, crateCol(rg), rg);
  if (rg.chance(.55)) { const s = rg.range(.36, .46); caseBox(s, .15, s * .75, rg.range(-.12, .12), .8, rg.range(-.1, .1), rg.range(-.6, .6), crateCol(rg), rg, { strap: false }); } else { T = 'det'; box(.34, .035, .26, -.12, .8, .1, P.paper, { r: [0, .4, 0], ru: 0, c: .01 }); T = 'cast'; }
};
D.crateStack = (p, rg) => {
  for (const z of [-.5, 0, .5]) box(1.44, .1, .16, 0, 0, z, P.wood, { ru: 0 }); for (let i = 0; i < 6; i++) box(.18, .04, 1.3, -.62 + i * .248, .1, 0, mul(P.wood, rg.range(.85, 1.25)), { c: .012, ru: 0 });
  caseBox(1.3, .84, .86, .02, .14, -.2, rg.range(-.03, .03), crateCol(rg), rg); caseBox(.52, .42, .4, -.38, .14, .45, rg.range(-.15, .15), crateCol(rg), rg); caseBox(.6, .3, .38, .32, .14, .46, rg.range(-.1, .1), crateCol(rg), rg, { strap: false });
  caseBox(.82, .66, .72, -.16, .98, -.2, rg.range(-.18, .18), crateCol(rg), rg); caseBox(.36, .36, .4, .46, .98, -.22, rg.range(-.4, .4), crateCol(rg), rg, { strap: false });
  T = 'det'; hose([[-.62, 1.0, .22], [-.63, .7, .27], [-.55, .5, .3], [-.5, .62, .66]], .018, P.ochre, { ru: 0 }); T = 'cast';
};
const drumBody = (r, h, x, z, col, rg, o = {}) => {
  const rb = .014, d = [0, 1, 2].map(() => [rg.next() * TAU, rg.range(.2, .8) * h, rg.range(.05, .1), rg.range(.14, .24)]), keep = WARP, lean = o.r || [0, rg.next() * TAU, 0]; const band = rg.chance(.6) ? mix(P.white, col, .25) : col;
  push(x, o.y || 0, z, lean[0], lean[1], lean[2]); if (o.y0 != null) push(0, o.y0, 0);
  WARP = (a, y, b) => { const l = Math.hypot(a, b) || 1; let k = 1; for (const q of d) { const da = Math.cos(Math.atan2(b, a) - q[0]), e = Math.exp(-((1 - da) * 2 * r * r + (y - q[1]) ** 2) / (q[3] * q[3] * .5)); k -= q[2] / r * e; } return [a * k, y, b * k]; };
  const pr = [[r * .97, 0], [r * 1.03, .02, 'e'], [r * 1.03, .05, 'e'], [r * .97, .07]]; for (const f of [.34, .66]) { pr.push([r * .97, h * f - .05, f > .5 ? band : col], [r * 1.045, h * f - .015, 'e'], [r * 1.045, h * f + .015, 'e'], [r * .97, h * f + .05]); } pr.push([r * .97, h * .82], [r * .97, h - .06], [r * 1.04, h - .04, 'e'], [r * 1.04, h, 'e'], [r * .95, h, 'e'], [r * .93, h - .035, mul(col, .5)], [0, h - .035, o.lid || mul(col, 1.05)]);
  lathe(pr, 14, 0, 0, 0, col, { ru: RUST + rg.range(.02, .22), e: .55 }); WARP = keep; T = 'det'; cyl(.045, .045, .03, 7, r * .55, h - .035, 0, P.steel); cyl(.028, .028, .03, 6, -r * .5, h - .035, r * .1, P.dark);
  for (const a of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) { push(0, 0, 0, 0, a - lean[1] + (o.la || 0), 0); WARP = (x, y, z) => [Math.sin(x / z) * z, y, Math.cos(x / z) * z]; diamond(r * .66, 0, h * .5, r * 1.05, '+z', o.lab || P.hazY, P.ink); WARP = keep; pop(); } T = 'cast'; if (o.y0 != null) pop(); pop();
};
const drumCol = rg => mul(rg.pick([P.ochre, P.blue, P.olive, P.red, P.steel, P.ochre, P.accent]), 1.2);
D.drum = (p, rg) => { drumBody(.33, .96, 0, 0, drumCol(rg), rg, { la: rg.range(-.3, .3) }); if (rg.chance(.4)) puddle(.3, .2, .16, mul(P.fluid, .5), rg); };
D.drums = (p, rg) => {
  const c = [drumCol(rg), drumCol(rg), drumCol(rg)], th = p.rot; push(0, 0, 0, 0, -th + rg.range(-.2, .2), 0, .92); // keep the stack facing the camera
  drumBody(.285, .92, -.36, -.12, c[0], rg, { la: .3 }); drumBody(.285, .95, .16, -.36, c[1], rg, { la: .3 }); 
  push(.16, .28, .34, 0, .5, 0); push(0, 0, 0, Math.PI / 2, 0, 0); drumBody(.27, .8, 0, 0, c[2], rg, { y0: -.4, r: [0, 0, 0] }); pop(); pop();
  puddle(.34, .33, .55, mul(P.fluid, .75), rg, { l: 1 }); puddle(.42, .22, .42, mul(P.fluid, .4), rg); em(1, 5, 1, () => ePoly([[-.05, -.03], [.06, -.05], [.09, .04], [-.02, .06]], .36, .03, .58, '+y', mul(mix(P.fluid, P.cold, .2), .9), { l: 1 })); pop();
};
D.column = (p, rg) => {
  const c = P.conc, s = P.steel, H = p.h; box(.9, .3, .9, 0, 0, 0, mul(c, .9), { c: .05, ru: .08 }); box(.58, H - .3, .58, 0, .3, 0, c, { c: .04, ru: .04 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) { box(.17, H - .3, .17, x * .27, .3, z * .27, s, { c: .03, e: .65, ru: RUST + .1 }); }
  for (const y of [1.02, 2.0, 2.9]) { box(.78, .15, .78, 0, y, 0, mul(s, 1.05), { c: .03, e: .75, ru: RUST + .08 }); for (const f of ['+x', '+z', '-x', '-z']) { const N = BAS[f][2]; rivets([-.28, -.1, .1, .28].map(u => [N[0] ? N[0] * .39 : u, y + .075, N[2] ? N[2] * .39 : u, f]), .026, mul(s, 1.35)); } }
  for (const f of ['+x', '+z', '-x', '-z']) { const N = BAS[f][2]; stripes(.7, .5, N[0] * .358, .6, N[2] * .358, f, P.hazY, P.ink, { s: .13, ru: .35 }); dec(.22, .26, N[0] * .29, 1.5, N[2] * .29, f, mul(c, .55)); }
  const num = P.def.label; text(num, .26, 0, 1.5, .355, '+z', P.white, { ru: .2 }); text(num, .26, .355, 1.5, 0, '+x', P.white, { ru: .2 });
  if (rg.chance(.75)) { const a = rg.int(0, 1), z = a ? .3 : .36; for (const o of [-.07, .07]) { const q = [[0, .3], [0, H]]; tube(q.map(([, y]) => a ? [.4, y, .16 + o] : [.16 + o, y, .4]), .035, 6, o > 0 ? P.dark : P.rust, { ru: .4 }); } }
  T = 'det'; for (let i = 0; i < 3; i++) { const y = rg.range(2.2, 2.7), f = rg.pick(['+x', '+z']), N = BAS[f][2]; disc(.12, N[0] * .29, y, N[2] * .29, f, mul(c, .4), { rg }); } T = 'cast';
};

// ------------------------------------------------------------------ containment
const bars = (pts, r = .036) => tube(pts, r, 6, mul(P.steel, 1.12), { ru: RUST + .08, ro: .5 });
D.cell = (p, rg, L) => {
  const s = P.steel, dk = P.dark, W = 1.44, Dp = 1.12, top = 2.42; const ok = p.variant === 1, ch = L.lampCh(p, 0);
  box(3.0, .14, 2.4, 0, 0, 0, mul(dk, 1.15), { c: .035, e: .7 }); dec(2.7, 2.1, 0, .14, 0, '+y', mul(P.conc, ok ? 1.35 : 1.15), { ro: .5, ru: .08 });
  box(2.96, top - .14, .12, 0, .14, -1.12, mul(s, 1.05), { c: .02, ru: RUST * .6 }); for (let i = 0; i < 5; i++) box(.09, top - .2, .07, -1.2 + i * .6, .14, -1.03, mul(s, .85), { c: .02, e: .6 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(.2, 2.42, .2, x * 1.4, .1, z * 1.1, s, { c: .035, e: .75 });
  for (const z of [-1, 1]) box(3.0, .24, .22, 0, top, z * 1.09, s, { c: .04, e: .8 }); for (const x of [-1, 1]) box(.22, .24, 2.0, x * 1.39, top, 0, s, { c: .04, e: .8 });
  for (const x of [-.7, 0, .7]) box(.09, .1, 2.0, x, top + .06, 0, mul(s, .8), { c: .02, e: .7 }); // open roof grid
  for (const x of [-1, 1]) { box(.12, .1, 2.0, x * 1.39, .14, 0, s, { e: .7 }); box(.09, .08, 2.0, x * 1.39, 1.22, 0, s, { e: .7 }); for (let i = 1; i < 8; i++) bars([[x * 1.39, .2, -1.05 + i * .262], [x * 1.39, top, -1.05 + i * .262]]); }
  box(2.7, .1, .12, 0, .14, 1.09, s, { e: .7 });
  stripes(1.3, .19, 0, top + .12, 1.2, '+z', P.hazY, P.ink, { s: .1, ru: .3 }); text('B' + (rg.int(1, 9)) + rg.int(0, 9), .2, -1.0, top + .12, 1.2, '+z', P.white); text('X' + rg.int(1, 9), .2, 1.02, top + .12, 1.2, '+z', P.white);
  const n = 11, X = i => -1.27 + i * .254; const lock = (x) => { box(.3, .42, .24, x, 1.02, 1.1, mul(s, .8), { c: .04, e: .8 }); em(L.lampCh(p, 1), ok ? 0 : 4, rg.next(), () => eQuad(.09, .09, x, 1.32, 1.22, '+z', ok ? mul(P.cold, 1.7) : [1.5, .16, .06])); dec(.16, .1, x, 1.15, 1.22, '+z', P.black); };
  // slab cot + chain + drain
  box(1.2, .1, .62, -.72, .5, -.74, mul(s, .8), { c: .03, e: .7 }); box(.08, .4, .5, -1.2, .12, -.74, dk); box(.08, .4, .5, -.24, .12, -.74, dk); dec(.4, .4, .5, .145, .1, '+y', P.black, { ro: .4 });
  if (ok) {
    for (let i = 0; i < n; i++) bars([[X(i), .2, 1.09], [X(i), top, 1.09]], i === 4 || i === 8 ? .06 : .036); box(1.12, .1, .1, X(6), 1.18, 1.09, s, { e: .8 }); box(1.42, .08, .09, X(2) - .06, 1.19, 1.09, s, { e: .7 }); lock(X(8) - .02);
    em(ch, 0, 0, () => { eBox(2.3, .07, .09, 0, 2.2, -1.0, mul(P.cold, 1.7)); eQuad(2.6, .035, 0, .17, 1.2, '+z', mul(P.cold, .9)); });
    // the occupant: a hunched dark mass watching from the back
    push(.1, .14, .05, 0, Math.PI / 4 - p.rot, 0, 1.12); const f = mul(mix(P.growth, P.black, .6), 1.0), o = { ro: .3, n: .16, sd: 3 }; blob(.36, .42, .32, 0, .5, 0, f, o); blob(.42, .3, .3, 0, .95, .06, f, o); blob(.17, .2, .19, -.02, 1.2, .3, mul(f, 1.4), { ...o, n: .1 });
    for (const x of [-1, 1]) { tube([[x * .36, 1.02, .08], [x * .56, .62, .22], [x * .4, .04, .46]], t => .1 - t * .045, 6, f, { ro: .3 }); tube([[x * .18, .3, .1], [x * .4, .46, .34], [x * .26, .02, .3]], t => .12 - t * .05, 6, f, { ro: .3 }); for (let k = 0; k < 3; k++) tube([[x * .4 + (k - 1) * .05, .05, .46], [x * .4 + (k - 1) * .08, .01, .6]], t => .02 - t * .012, 4, P.white, { ru: 0 }); }
    em(1, 0, 0, () => { eQuad(.085, .06, -.11, 1.24, .52, '+z', [2.3, .95, .2], { l: 2 }); eQuad(.085, .06, .07, 1.24, .52, '+z', [2.3, .95, .2], { l: 2 }); }); pop();
  } else {
    const bx = .35; for (let i = 0; i < n; i++) {
      const x = X(i), d = (x - bx), a = Math.abs(d), z = 1.09; if (a > .8) { bars([[x, .2, z], [x, top, z]]); continue; } const sg = d < 0 ? -1 : 1, k = 1 - a / .8;
      if (a < .2) { hose([[x, .2, z], [x + sg * .04, .42, z + .02], [x + sg * .22, .66, z + .09]], .036, mul(s, 1.12), { tip: mul(s, 2) }); hose([[x, top, z], [x, 2.15, z], [x + sg * .1, 1.95, z + .1]], .036, mul(s, 1.12), { tip: mul(s, 2) }); }
      else hose([[x, .2, z], [x + sg * .06 * k, .55, z + .02], [x + sg * .42 * k, 1.2, z + .1 * k], [x + sg * .3 * k, 1.75, z + .08 * k], [x, 2.25, z], [x, top, z]], .036, mul(s, 1.12), { st: 3 });
    }
    lock(X(9)); box(.5, .08, .09, -1.05, 1.19, 1.09, s, { e: .7 });
    // door grille ripped off, lying across the threshold
    push(.2, .2, .55, -1.36, .22, 0); for (const x of [-.36, .36]) box(.08, 1.0, .07, x, -.5, 0, s, { e: .8 }); for (const y of [-.5, .42]) box(.8, .08, .07, 0, y, 0, s, { e: .8 }); for (let i = -1; i < 2; i++) hose([[i * .18, -.45, 0], [i * .2 + .03, 0, .1 * (i + 1)], [i * .18, .42, 0]], .032, mul(s, 1.1)); pop();
    // claw marks and residue
    const wound = mul(P.fluid, .7); T = 'det'; for (const [cx, cy, a, l] of [[-.55, 1.5, .5, .75], [.62, 1.35, -.35, .9]]) for (let k = 0; k < 4; k++) { const o = (k - 1.5) * .13; dec(.05, l * (1 - Math.abs(k - 1.5) * .15), cx + o, cy - o * .3, -1.0, '+z', P.black, { a, ru: 0 }); dec(.022, l * .9, cx + o + .034, cy - o * .3, -1.0, '+z', mul(s, 2), { a, ru: 0, l: 1 }); }
    disc(.42, .7, .95, -1.055, '+z', wound, { rg, ro: .25, ru: 0 }, 12); dec(.07, .6, .62, .55, -1.055, '+z', wound, { ro: .25, ru: 0 }); dec(.05, .5, .86, .6, -1.055, '+z', wound, { ro: .25, ru: 0 });
    push(0, .14, 0); puddle(.6, .42, .2, wound, rg, { a: 1 }); puddle(.3, .5, .85, mul(P.fluid, .6), rg, { l: 1 }); for (let i = 0; i < 6; i++) dec(.1, .3, .3 + i * .05 + rg.range(-.2, .2), .012, .45 + i * .1, '+y', wound, { a: rg.range(-.4, .4), ro: .2, ru: 0 }); pop();
    const g = P.growth; for (let i = 0; i < 7; i++) blob(rg.range(.1, .26), rg.range(.07, .2), rg.range(.1, .24), 1.28 - rg.next() * .5, .16, -1 + rg.next() * .7, mul(g, rg.range(.7, 1.3)), { ry: i }); for (let i = 0; i < 5; i++) { const x = 1.3 - i * .16; hose([[x, .15, -.8 + i * .1], [x - .06, .6 + i * .1, -.98], [x + .1 - i * .06, 1.2 + rg.next() * .7, -1.0]], t => .055 * (1 - t * .8), mul(g, 1.1), { ro: .3 }); } T = 'cast';
  }
  // power feed
  hose([[-1.35, 2.62, -1.05], [-1.2, 2.7, -.9], [-.8, 2.55, -1.0], [-.5, 2.62, -1.1]], .035, P.rubber, { ru: 0 });
};
D.tank = (p, rg, L) => {
  const s = P.steel, ok = p.variant === 1, ch = L.lampCh(p, 0), liq = P.cold; push(0, 0, 0, 0, -p.rot, 0); // round: always present the control panel to the camera side
  lathe([[.74, 0], [.74, .1, 'e'], [.7, .13], [.7, .4], [.74, .43, 'e'], [.74, .5, 'e'], [.68, .53, 'e'], [.56, .53, mul(s, .8)], [.55, .46, P.black]], 18, 0, 0, 0, s, { e: .7 });
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + .2; push(0, 0, 0, 0, a, 0); box(.12, .28, .06, 0, .12, .7, mul(s, .78), { c: .02 }); pop(); }
  lathe([[.6, 1.98, P.black], [.7, 1.98], [.73, 2.02, 'e'], [.73, 2.2], [.7, 2.24, 'e'], [.44, 2.32, mul(s, 1.05)], [.42, 2.42], [.38, 2.45, 'e'], [0, 2.45]], 18, 0, 0, 0, mul(s, 1.05), { e: .75 }); cyl(.13, .13, .08, 10, .12, 2.43, -.1, P.rust);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 2 + .02; push(0, 0, 0, 0, a, 0); box(.09, 1.5, .06, 0, .5, .64, mul(s, .95), { e: .8, c: .02 }); pop(); } // struts sit clear of the view line (front/right/back/left)
  push(0, 0, 0, 0, Math.PI / 4, 0); push(0, .3, .67, -.35, 0, 0); box(.46, .3, .14, 0, -.12, 0, P.dark, { c: .03, e: .8 }); dec(.2, .14, -.09, .06, .07, '+z', P.black); em(ok ? ch : 1, 1, rg.next(), () => eQuad(.18, .12, -.09, .06, .08, '+z', mul(liq, ok ? 1.2 : .35))); em(1, 4, rg.next(), () => eQuad(.06, .06, .12, .09, .07, '+z', ok ? [.3, 1.3, .5] : [1.6, .2, .08])); pop(); stripes(.5, .1, 0, 2.11, .735, '+z', P.hazY, P.ink, { s: .08 }); pop();
  for (const a of [2.3, 3.9, 5.4]) { const c = Math.cos(a), z = Math.sin(a); hose([[c * .5, 2.3, z * .5], [c * .74, 2.38, z * .74], [c * .73, 1.7, z * .73], [c * .69, .9, z * .69], [c * .71, .4, z * .71]], .042, a > 5 ? P.rust : P.rubber, { ru: a > 5 ? .5 : 0 }); }
  if (ok) {
    em(ch, 2, rg.next(), () => eLathe([[.55, .5], [.55, .8], [.55, 1.99]], 20, 0, 0, 0, mul(liq, .82))); em(ch, 0, 0, () => { eLathe([[.6, .535], [.57, .56], [.55, .56]], 18, 0, 0, 0, mul(liq, 1.5)); });
    T = 'glass'; lathe([[.6, .52], [.6, 1.98]], 18, 0, 0, 0, [.3, .4, .42], { ru: 0, ro: .06 }); T = 'cast';
  } else {
    const g = mix(P.growth, P.fluid, .4); T = 'det'; lathe([[.55, .5], [0, .5]], 14, 0, 0, 0, mul(P.fluid, .7), { ro: .12, ru: 0 }); // residue in the basin
    blob(.3, .14, .22, -.1, .52, .05, mul(g, 1.3), { sd: rg.next() }); blob(.16, .12, .16, .2, .54, -.12, mul(g, 1.2), { sd: rg.next() }); for (let i = 0; i < 4; i++) { const a = rg.range(-.4, 1.9), c = Math.cos(a), z = Math.sin(a); hose([[c * .2, .56, z * .2], [c * .58, .58, z * .58], [c * .75, .4, z * .75], [c * .72, .12, z * .72]], t => .05 - t * .03, mul(g, .9)); }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + .4; hose([[Math.cos(a) * .22, 2.0, Math.sin(a) * .22], [Math.cos(a) * .26, 1.7, Math.sin(a) * .24], [Math.cos(a) * .2 + .1, rg.range(1.25, 1.5), Math.sin(a) * .3]], .024, i & 1 ? P.rubber : P.rust, { ru: 0 }); }
    const nS = 17; for (let i = 0; i < nS; i++) { const a0 = i / nS * TAU, a1 = (i + 1) / nS * TAU, am = (a0 + a1) / 2 + rg.range(-.08, .08), h0 = rg.range(.1, .3), hh = rg.range(.3, .85) * (rg.chance(.25) ? .4 : 1), r = .58, q = [[a0, .5], [a1, .5], [a1, .5 + h0], [am, .5 + hh], [a0, .5 + rg.range(.1, .3)]]; const v = (j, [a, y]) => vtx(j, Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), .15, Math.sin(a));
      T = 'glass'; const gc = [.42, .56, .58]; v(0, q[0]); v(1, q[1]); v(2, q[2]); tri(0, 1, 2, gc, .08, 0, 0, 1); v(1, q[2]); v(2, q[3]); tri(0, 1, 2, gc, .08, 0, 0, 1); v(1, q[3]); v(2, q[4]); tri(0, 1, 2, gc, .08, 0, 0, 1);
      T = 'det'; for (const [A, E] of [[q[2], q[3]], [q[3], q[4]]]) tube([[Math.cos(A[0]) * r, A[1], Math.sin(A[0]) * r], [Math.cos(E[0]) * r, E[1], Math.sin(E[0]) * r]], .012, 3, [.5, .62, .64], { ru: 0, ro: .15, open: 1 }); }
    puddle(.5, .3, .28, mul(P.fluid, .45), rg); for (let i = 0; i < 8; i++) { const a = rg.range(-.5, 2.1), r = rg.range(.62, .74); push(Math.cos(a) * r, .02, Math.sin(a) * r, 0, rg.next() * 6, 0); poly([[-.08, -.05], [.09, -.02], [0, .11]], 0, .01, 0, '+y', [.42, .54, .55], { ro: .1, ru: 0, flat: 1 }); pop(); } T = 'cast';
    for (const q of [[.35, .6], [.7, .5], [1.1, .7], [1.5, .55]]) { const c = Math.cos(q[0]), z = Math.sin(q[0]); push(0, 0, 0, 0, -q[0] + Math.PI / 2, 0); dec(.08, .36 * q[1] * 2, 0, .3, .745, '+z', mul(P.fluid, .5), { ro: .2, ru: 0 }); pop(); }
  } pop();
};

// ------------------------------------------------------------------ laboratory + machinery
D.console = (p, rg, L) => {
  const s = P.steel, body = mix(P.steel, P.white, P.th === 'vault' || P.th === 'reactor' ? .15 : .4), ch = L.lampCh(p, 1); const scr = i => mul(mix(P.cold, [[.35, 1, .55], [.5, .85, 1], [1, .62, .22]][i % 3], .45), 1.15);
  box(1.86, .12, .7, 0, 0, -.03, P.dark); box(1.8, .5, .56, 0, .1, -.1, mul(body, .8), { c: .03 }); box(1.9, .09, .5, 0, .58, .12, body, { r: [.2, 0, 0], c: .035, e: .75 }); box(1.86, .16, .34, 0, .58, -.22, mul(body, .7));
  for (const x of [-.62, .62]) { box(.52, .4, .04, x, .15, .19, body, { c: .025, e: .7 }); for (let i = 0; i < 3; i++) dec(.36, .035, x, .24 + i * .08, .21, '+z', P.black); }
  dec(.56, .42, 0, .35, .185, '+z', P.black, { ru: 0 }); T = 'det'; box(.5, .4, .025, -.12, .12, .33, body, { r: [-.2, .35, .06], e: .8, c: .012 }); for (let i = 0; i < 4; i++) hose([[-.15 + i * .1, .45, .2], [-.1 + i * .08, .3, .27 + i * .015], [-.12 + i * .09, .16, .22]], .016, [P.red, P.ochre, P.rubber, P.blue][i], { ru: 0 });
  // keyboard + switches on the sloped deck
  push(0, .665, .13, .2, 0, 0); box(.6, .035, .2, -.12, 0, .05, P.dark, { c: .012, e: .6, ru: 0 }); for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) dec(.05, .036, -.36 + i * .08, .035, -.01 + r * .06, '+y', mul(P.white, rg.range(.5, .9)), { ru: 0 });
  for (let i = 0; i < 5; i++) box(.05, .05, .05, .38 + i * .1, 0, .1, i & 1 ? P.red : P.white, { c: .012, ru: 0 }); for (let i = 0; i < 6; i++) em(i % 3 ? ch : 1, 4, rg.next(), () => eQuad(.05, .045, -.84 + i * .075, .0, -.02, '+y', i % 2 ? [1.5, .5, .1] : [.25, 1.2, .5])); papers(rg, 2, .62, .01, .02, .1, .04); pop(); T = 'cast';
  const dead = rg.int(0, 5), sd = rg.next() * .2; monitor(.6, .52, -.6, .72, -.12, .2, .22, body, dead === 0 ? null : ch, scr(0), .05 + sd); monitor(.62, .55, .02, .73, -.16, 0, .22, body, ch, scr(1), .3 + sd); monitor(.56, .5, .62, .72, -.12, -.2, .22, body, dead === 2 ? null : ch, scr(rg.int(0, 2)), .55 + sd);
  hose([[-.9, .02, .1], [-.88, .5, -.3], [-.7, .8, -.34], [-.4, .7, -.36]], .025, P.rubber, { ru: 0 });
};
D.bench = (p, rg, L) => {
  const top = mix(P.white, P.steel, .2), H = .76, body = mix(P.steel, P.white, .25), f = rg.chance(.5) ? 1 : -1; box(2.4, .075, .95, 0, H, 0, top, { c: .025, e: .8, ru: RUST * .4 }); dec(2.2, .78, 0, H + .072, 0, '+y', mul(top, .82), { ru: .1 });
  box(.6, .62, .8, f * .86, .1, 0, body, { c: .025, e: .65 }); for (const z of [1, -1]) for (let i = 0; i < 3; i++) { dec(.5, .17, f * .86, .2 + i * .2, z * .4, z > 0 ? '+z' : '-z', mul(body, 1.15)); T = 'det'; box(.2, .03, .04, f * .86, .22 + i * .2, z * .43, P.black, { c: .01 }); T = 'cast'; } box(.56, .1, .72, f * .86, 0, 0, P.black);
  for (const x of [-1.1, -.0]) for (const z of [-.4, .4]) box(.07, H, .07, -x * -f, 0, z, P.steel, { e: .7 }); box(1.5, .04, .74, -f * .42, .2, 0, mul(P.steel, .8), { e: .7 }); T = 'det'; caseBox(.4, .26, .34, -f * .8, .24, 0, .2, P.white, rg, { strap: false }); caseBox(.34, .2, .34, -f * .3, .24, .06, -.1, P.ochre, rg, { strap: false }); T = 'cast';
  const y = H + .075;
  // microscope: base, arm, tilted tube, stage
  push(-f * .84, y, -.02, 0, f * .5 + (p.rot ? .3 : 0), 0, 1.12); box(.24, .06, .32, 0, 0, 0, P.dark, { e: .8 }); box(.09, .34, .1, 0, .04, -.11, P.white, { e: .7, c: .025, r: [.08, 0, 0] }); box(.2, .035, .2, 0, .15, .03, P.black, { e: .6 }); tube([[0, .21, .05], [0, .33, 0]], .035, 7, P.steel); push(0, .36, -.03, -.6, 0, 0); box(.13, .12, .2, 0, -.06, 0, P.white, { e: .7, c: .03 }); tube([[-.035, .03, .0], [-.035, .2, .0]], .028, 6, P.black); tube([[.035, .03, .0], [.035, .2, .0]], .028, 6, P.black); pop(); pop();
  // sequencer with slanted face and lit readout
  push(f * .8, y, -.08, 0, 0, 0); box(.58, .34, .5, 0, 0, 0, P.white, { c: .035, e: .5, ru: .12, tz: .78, sz: -.05 }); box(.46, .06, .36, 0, .33, -.04, P.steel, { e: .7 }); dec(.3, .06, -.05, .08, .25, '+z', P.black); push(0, .2, .232, -.2, 0, 0); dec(.42, .17, 0, 0, 0, '+z', P.black, { ro: .3 }); em(1, 1, rg.next(), () => eQuad(.24, .13, -.07, 0, .01, '+z', mul(P.cold, .75))); em(1, 4, rg.next(), () => eQuad(.05, .05, .14, .02, .01, '+z', [.3, 1.3, .5])); pop(); pop();
  T = 'det'; const liq = [mul(P.fluid, 1.5), mul(P.cold, .5), P.ochre, mul(P.growth, 1.5), null];
  for (let i = 0; i < 5; i++) flask(-f * (.48 - i * .19), y, -.24 + rg.range(-.05, .08), rg.range(1.1, 1.5), rg.pick(liq), rg.chance(.3) ? 1 : 0);
  push(-f * .1, y, .16, 0, rg.range(-.4, .4), 0); box(.36, .03, .12, 0, 0, 0, P.steel, { e: .8 }); box(.36, .025, .12, 0, .1, 0, P.steel, { e: .8, c: .01 }); for (const x of [-.17, .17]) box(.025, .12, .12, x, 0, 0, P.steel, { e: .8 }); for (let i = 0; i < 5; i++) tube([[-.13 + i * .065, .03, 0], [-.13 + i * .065, .17, 0]], .02, 5, i % 2 ? mul(P.fluid, 1.4) : mul(P.white, 1.2), { ru: 0, ro: .2 }); pop();
  papers(rg, 3, f * .3, y, .3, .1, .06); papers(rg, 2, -f * .55, y, .3, .12, .06); disc(.15, -f * .3, y, .3, '+y', mul(P.fluid, .5), { rg, ro: .15, ru: 0 }); T = 'cast';
};
const gauge = (r, x, y, z, face, rg) => { const N = BAS[face][2]; T = 'det'; const a = N[2] ? 'z' : 'x'; lathe([[0, 0], [r, 0], [r, .05, 'e'], [r * .85, .06, 'e']], 10, x, y, z, mul(P.steel, 1.2), { ax: a, e: .8 }); T = 'cast'; disc(r * .82, x + N[0] * .045, y, z + N[2] * .045, face, mul(P.white, 1.2), { ru: .15 }, 10); dec(.022, r * .9, x + N[0] * .05, y, z + N[2] * .05, face, P.red, { a: rg.range(-2, 2), l: 1, ru: 0 }); };
D.machine = (p, rg, L) => {
  const s = P.steel, burn = p.variant === 1, paint = mix(rg.pick([P.ochre, P.olive, P.blue, P.accent]), s, .25), ch = L.lampCh(p, 1); if (burn) CHAR = .75;
  box(2.2, .16, 1.46, 0, 0, 0, P.dark, { e: .8, c: .04 }); for (const x of [-.8, 0, .8]) box(.16, .1, 1.5, x, .0, 0, s, { e: .6 });
  box(1.24, 1.2, 1.1, -.42, .16, -.18, paint, { c: .05, e: .7 }); box(1.32, .1, 1.18, -.42, 1.34, -.18, s, { c: .035, e: .85 }); // main casing + lid
  box(.8, .34, .7, -.5, 1.42, -.28, mul(paint, .85), { c: .05, e: .7 }); for (let i = 0; i < 6; i++) box(.05, .3, .74, -.8 + i * .12, 1.46, -.28, mul(s, .8), { c: .015, e: .8 });
  // motor barrel on the right, with ribs
  lathe([[0, 0], [.36, 0], [.4, .05, 'e'], [.4, .22], [.36, .24], [.36, .3], [.4, .32, 'e'], [.4, .5], [.36, .52], [.36, .6], [.4, .62, 'e'], [.4, .8], [.34, .86, 'e'], [.14, .9], [.14, 1.0], [0, 1.0]], 14, .64, .62, -.62, mul(s, .95), { ax: 'z', e: .7, ru: RUST + .15 }); box(.72, .36, .8, .64, .12, -.14, P.dark, { e: .7 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; rivets([[.64 + Math.cos(a) * .27, .62 + Math.sin(a) * .27 + .02, .24, '+z']], .03, mul(s, 1.5)); }
  // pipework
  const pr = { ru: .5 }, pipe = mul(P.rust, 1.25); hose([[.64, 1.0, -.45], [.64, 1.38, -.45], [.5, 1.52, -.45], [.2, 1.54, -.42]], .085, pipe, pr); hose([[.98, .3, -.5], [1.0, 1.1, -.52], [.98, 1.72, -.5], [.8, 1.8, -.52], [.1, 1.8, -.55], [-.1, 1.72, -.5]], .07, s, { ru: .3 }); cyl(.12, .12, .07, 9, .64, .98, -.45, s, { e: .9 }); cyl(.11, .11, .07, 9, 1.0, .9, -.52, s, { e: .9 }); lathe([[.1, 0], [.12, .02, 'e'], [.12, .06, 'e'], [.1, .08]], 9, .3, 1.54, -.43, s, { ax: 'x' });
  for (const [x, z] of [[-.94, .52]]) { tube([[x, .16, z], [x, 1.55, z]], .055, 7, pipe, pr); hose([[x, 1.52, z], [x, 1.64, z - .02], [x, 1.68, z - .2], [x + .05, 1.6, z - .4]], .055, pipe, pr); cyl(.09, .09, .06, 8, x, .72, z, s, { e: .9 }); cyl(.09, .09, .06, 8, x, 1.3, z, s, { e: .9 }); }
  // valve wheel, gauges, control box
  T = 'det'; push(.64, 1.2, -.3, .5, 0, 0); lathe([[.13, 0], [.16, .02], [.13, .04], [.1, .02], [.13, 0]], 10, 0, 0, 0, P.red, { ru: .4 }); box(.26, .025, .03, 0, .005, 0, P.red); box(.03, .025, .26, 0, .005, 0, P.red); pop(); T = 'cast';
  gauge(.1, -.72, 1.14, .38, '+z', rg); gauge(.1, -.48, 1.14, .38, '+z', rg); gauge(.075, .64, .92, .42, '+z', rg); box(.3, .4, .16, 1.0 - .12, .5, .42, mul(paint, .8), { e: .8 }); em(burn ? ch : 1, 4, rg.next(), () => { eQuad(.06, .06, .82, .8, .5, '+z', [1.6, .2, .06]); }); em(1, 4, rg.next(), () => eQuad(.06, .06, .95, .8, .5, '+z', [1.4, .7, .1])); dec(.18, .12, .88, .64, .5, '+z', P.black);
  // torn-open panel: dark cavity, bent sheet, hanging wires
  dec(.66, .62, -.34, .62, .37, '+z', P.black, { ru: 0 }); for (const x of [-.7, .02]) box(.07, .7, .05, x, .28, .38, mul(paint, 1.05), { e: .9, c: .02 }); push(.0, .3, .42, 0, .62, 0); WARP = (x, y, z) => [x, y, z + Math.max(0, y + .05) ** 2 * .55 + x * x * .25]; for (let i = 0; i < 3; i++) box(.2, .56 - i * .06, .03, -.42 + i * .2 + .3, .02, 0, paint, { e: .9, c: .012 }); WARP = null; pop();
  T = 'det'; for (let i = 0; i < 5; i++) { const x = -.58 + i * .11; hose([[x, .88, .36], [x + .04, .7, .46 + rg.range(0, .08)], [x + rg.range(-.08, .1), rg.range(.35, .55), .44]], .018, [P.red, P.ochre, P.rubber, P.blue, P.rubber][i], { ru: 0 }); } for (let i = 0; i < 3; i++) box(.12, .1, .06, -.54 + i * .17, .42, .36, mul(s, [1.2, .8, 1][i]), { e: .8 }); T = 'cast';
  stripes(1.1, .12, -.42, 1.39, .41, '+z', P.hazY, P.ink, { s: .08, ru: .35 }); text(String(rg.int(1, 9)) + '-' + rg.int(1, 9), .22, -.94 + .52, .3, .371, '+z', P.white, { l: 2 }); diamond(.17, .2, .7, -.18, '+x', P.hazY, P.ink);
  if (burn) {
    CHAR = 0; em(ch, 5, rg.next(), () => { const c = [2.0, .34, .035]; eQuad(.58, .52, -.34, .62, .38, '+z', mul(c, .8)); const crack = pts => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = pts[i], [c2, d] = pts[i + 1], l = Math.hypot(c2 - a, d - b), n = [-(d - b) / l * .02, (c2 - a) / l * .02]; ePoly([[a - n[0], b - n[1]], [c2 - n[0] * .7, d - n[1] * .7], [c2 + n[0] * .7, d + n[1] * .7], [a + n[0], b + n[1]]], 0, 0, .375, '+z', c); } }; crack([[-.95, .3], [-.86, .5], [-.92, .7], [-.78, .92]]); crack([[-.86, .5], [-.74, .56]]); crack([[.1, .95], [.16, .7], [.08, .5]]); eQuad(.5, .05, -.5, 1.47, .08, '+z', c); for (let i = 0; i < 5; i++) eQuad(.05, .62, -.74 + i * .12, 1.765, -.28, '+y', mul(c, i % 2 ? .75 : .4)); });
    const F = [[-.38, 1.5, .1, .62, .95], [-.75, 1.55, -.1, .5, .72], [-.08, 1.42, -.05, .46, .66], [-.4, .5, .46, .5, .62], [.0, 1.44, .22, .34, .45], [-.6, 1.4, .3, .34, .5]]; F.forEach((q, i) => flame(...q, ch, rg.next() * 40 + i));
  } else for (let i = 0; i < 3; i++) dec(.05, rg.range(.3, .6), -.7 + i * .35 + rg.range(-.1, .1), .9, .372, '+z', mul(P.rust, .5), { ru: .9 });
  puddle(.3, .5, .5, P.black, rg);
};
D.generator = (p, rg) => {
  const s = P.steel, paint = mix(rg.pick([P.ochre, P.olive, P.orange]), s, .12); for (const z of [-.5, .5]) box(2.0, .16, .14, 0, 0, z, P.dark, { e: .85 }); for (const x of [-.85, .85]) box(.14, .12, 1.1, x, .03, 0, P.dark, { e: .8 });
  box(1.12, .82, .92, -.36, .16, 0, paint, { c: .05, e: .75 }); box(1.16, .08, .96, -.36, .98, 0, mul(paint, 1.12), { c: .035, e: .9 });
  for (const z of [1, -1]) { dec(.62, .44, -.5, .6, z * .46, z > 0 ? '+z' : '-z', P.black); T = 'det'; for (let i = 0; i < 6; i++) box(.62, .045, .05, -.5, .39 + i * .075, z * .47, mul(paint, .9), { r: [z * .5, 0, 0], c: .01, e: .8 }); T = 'cast'; dec(.2, .5, .06, .55, z * .46, z > 0 ? '+z' : '-z', mul(paint, .75)); }
  dec(.8, .66, -.92, .58, 0, '-x', P.black); T = 'det'; for (let i = 0; i < 8; i++) box(.03, .66, .03, -.94, .25, -.36 + i * .103, s, { e: .8, c: .01 }); T = 'cast'; // radiator
  lathe([[0, 0], [.33, 0], [.36, .04, 'e'], [.36, .1], [.32, .13], [.32, .19], [.36, .22, 'e'], [.36, .3], [.32, .33], [.32, .39], [.36, .42, 'e'], [.36, .5], [.26, .6, 'e'], [.16, .62], [0, .62]], 14, .22, .56, 0, mul(s, .95), { ax: 'x', e: .75, ru: RUST + .1 }); box(.5, .2, .5, .5, .12, 0, P.dark);
  for (const x of [-.98, .92]) for (const z of [-.54, .54]) tube([[x, .1, z], [x, 1.3, z]], .035, 6, s, { ru: .3 }); for (const z of [-.54, .54]) tube([[-.98, 1.3, z], [.92, 1.3, z]], .035, 6, s, { ru: .3 }); for (const x of [-.98, .92]) tube([[x, 1.3, -.54], [x, 1.3, .54]], .035, 6, s, { ru: .3 });
  hose([[-.05, 1.02, -.2], [-.05, 1.22, -.2], [-.2, 1.3, -.2], [-.62, 1.28, -.2]], .06, mul(P.rust, 1.2), { ru: .6 }); lathe([[0, 0], [.12, .02], [.13, .4, 'e'], [0, .42]], 9, -.62, 1.14, .16, mul(P.rust, 1.1), { ax: 'x', ru: .5 }); cyl(.07, .07, .05, 8, -.5, 1.05, -.3, P.red);
  box(.3, .42, .12, .66, .72, .38, P.dark, { e: .85, r: [-.12, 0, 0] }); em(1, 4, rg.next(), () => { eQuad(.06, .06, .58, 1.05, .45, '+z', [.25, 1.2, .4]); eQuad(.06, .06, .74, 1.05, .45, '+z', [1.5, .5, .08]); }); gauge(.075, .66, .9, .45, '+z', rg); diamond(.17, .06, .62, .465, '+z', P.hazY, P.ink); diamond(.17, .06, .62, -.465, '-z', P.hazY, P.ink); text(String(rg.int(10, 99)), .2, -.5, .26, .462, '+z', P.ink);
  T = 'det'; hose([[.7, .3, .4], [.86, .1, .5], [.6, .03, .56], [.2, .03, .52], [-.1, .03, .58]], .032, P.rubber, { ru: 0 }); T = 'cast'; puddle(.32, .4, .2, P.black, rg);
};
D.vat = (p, rg) => {
  const s = P.steel, paint = mix(mix(P.steel, P.ochre, .22), P.white, .12), hoop = mul(s, 1.05); push(0, 0, 0, 0, Math.PI / 4 - p.rot, 0); // porthole always faces the camera
  lathe([[1.16, 0], [1.16, .16], [1.12, .2, 'e'], [1.0, .2]], 22, 0, 0, 0, mul(P.conc, .85), { ru: .15 }); lathe([[1.0, .2, P.dark], [1.0, .34], [1.02, .36]], 22, 0, 0, 0, P.dark);
  const pr = [[.98, .3]]; for (const y of [.5, 1.0, 1.5]) pr.push([1.0, y, paint], [1.0, y + .04], [1.07, y + .05, hoop], [1.07, y + .14, mul(hoop, 1.1)], [1.0, y + .16, 'e']); pr.push([1.0, 1.95], [1.06, 1.96, hoop], [1.06, 2.06, hoop], [1.0, 2.08, 'e'], [.86, 2.2, mul(paint, 1.05)], [.6, 2.3, mul(paint, 1.08)], [.42, 2.34], [.42, 2.4, hoop], [.38, 2.43, 'e'], [0, 2.43]); lathe(pr, 22, 0, 0, 0, paint, { e: .7, ru: RUST + .08 });
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; push(0, 0, 0, 0, a, 0); if (i % 5) box(.07, 1.5, .06, 0, .5, 1.02, mul(hoop, .9), { c: .02, e: .8 }); T = 'det'; box(.07, .06, .07, 0, 2.06, .98, mul(hoop, 1.5), { c: .02 }); T = 'cast'; pop(); }
  box(.34, .3, .3, 0, 2.32, -.02, P.dark, { e: .8 }); lathe([[0, 0], [.13, 0], [.15, .03, 'e'], [.15, .3], [0, .34]], 10, -.17, 2.5, -.02, P.accent, { ax: 'x' });
  // porthole
  lathe([[.24, 0], [.34, .0], [.34, .1, 'e'], [.3, .13, 'e'], [.24, .13, 'e'], [.24, .04, P.black]], 16, 0, 1.28, .96, hoop, { ax: 'z', e: .9 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; rivets([[Math.cos(a) * .295, 1.28 + Math.sin(a) * .295 + .02, 1.09, '+z']], .024, mul(s, 1.7)); }
  em(1, 3, rg.next(), () => { const q = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; q.push([Math.cos(a) * .25, Math.sin(a) * .25]); } ePoly(q, 0, 1.28, 1.03, '+z', mul(mix(P.fluid, P.ochre, .25), 2.1)); });
  // level gauge, warning, feed pipes
  push(0, 0, 0, 0, .62, 0); box(.14, 1.1, .1, 0, .62, 1.03, P.dark, { e: .8 }); em(1, 0, 0, () => eQuad(.05, .5, 0, .94, 1.08, '+z', mul(mix(P.fluid, P.ochre, .25), 1.8))); pop(); push(0, 0, 0, 0, -.6, 0); diamond(.28, 0, .78, 1.045, '+z', P.hazY, P.ink); text('V' + rg.int(1, 9), .28, 0, 1.75, 1.03, '+z', P.white); pop();
  for (const [a, x] of [[1.35, 0], [-1.25, 0]]) { push(0, 0, 0, 0, a, 0); const c = a > 0 ? mul(P.rust, 1.25) : s; hose([[0, .1, 1.12], [0, 1.0, 1.13], [0, 1.95, 1.12], [0, 2.26, 1.02], [0, 2.4, .7], [0, 2.32, .5]], .07, c, { seg: 7, ru: .4 }); lathe([[.09, 0], [.11, .02, 'e'], [.11, .07, 'e'], [.09, .09]], 9, 0, .8, 1.13, s); lathe([[.09, 0], [.11, .02, 'e'], [.11, .07, 'e'], [.09, .09]], 9, 0, 1.7, 1.13, s); pop(); }
  T = 'det'; for (let i = 0; i < 9; i++) { push(0, 0, 0, 0, rg.next() * TAU, 0); dec(rg.range(.05, .12), rg.range(.3, .8), 0, rg.pick([.85, 1.35, 1.8]) - .1, 1.01, '+z', mul(P.rust, .6), { ru: .9 }); pop(); } T = 'cast'; puddle(.34, .3, .92, mul(P.fluid, .45), rg); pop();
};

// ------------------------------------------------------------------ offices, storage, waiting room
D.desk = (p, rg, L) => {
  const top = mul(P.wood, 1.15), m = P.steel, H = .72, f = rg.chance(.5) ? 1 : -1; box(1.7, .07, .62, 0, H, -.115, top, { c: .025, e: .55, ru: 0 }); box(.46, H, .54, f * .58, 0, -.12, m, { e: .6 }); box(.07, H, .52, -f * .78, 0, -.12, m, { e: .6 }); box(1.4, .42, .04, 0, .28, -.36, mul(m, .8));
  for (let i = 0; i < 3; i++) { const o = i === 1 && rg.chance(.6) ? .14 : 0; box(.4, .19, .05 + o, f * .58, .06 + i * .22, .16 + o / 2, mul(m, 1.15), { e: .8, c: .02 }); T = 'det'; box(.14, .03, .04, f * .58, .15 + i * .22, .2 + o, P.black, { c: .01 }); T = 'cast'; }
  const y = H + .07, on = rg.chance(.65); monitor(.48, .42, f * .42, y, -.18, -f * .25 + (p.rot ? .15 : 0), .15, P.white, on ? 1 : null, mul(mix(P.cold, [.4, 1, .6], .5), .85), rg.next()); T = 'det'; box(.42, .035, .16, f * .36, y, .1, P.white, { ru: 0, c: .012, r: [0, -f * .2, 0] }); dec(.36, .1, f * .36, y + .035, .1, '+y', P.dark, { a: -f * .2, ru: 0 });
  papers(rg, 5, -f * .3, y, -.08, .3, .14); box(.24, .09, .3, -f * .62, y, -.2, P.accent, { r: [0, .3, 0], ru: 0, e: .3, c: .01 }); box(.24, .05, .3, -f * .6, y + .09, -.2, P.white, { r: [0, .1, 0], ru: 0, c: .01 }); cyl(.04, .045, .1, 7, -f * .1, y, -.24, P.red, { ru: 0 }); if (P.def.contam > .1 && rg.chance(.6)) disc(.13, -f * .2, y, .06, '+y', mul(P.fluid, .4), { rg, l: 3, ru: 0, ro: .3 }); T = 'cast';
  // swivel chair, half pushed in (some knocked over)
  push(-f * .2, 0, .2, 0, rg.range(-.7, .7) + Math.PI, 0); const c = mix(P.cloth, P.black, .3); for (let i = 0; i < 5; i++) { push(0, .05, 0, 0, i / 5 * TAU, 0); box(.05, .05, .2, 0, 0, .1, P.dark, { e: .5 }); pop(); } tube([[0, .08, 0], [0, .42, 0]], .035, 6, P.steel); box(.42, .09, .4, 0, .42, .02, c, { c: .04, e: .3, ru: 0 }); box(.4, .42, .07, 0, .56, -.18, c, { c: .035, e: .3, ru: 0, r: [-.12, 0, 0] }); pop();
};
D.barrier = (p, rg) => {
  const cn = mul(P.conc, 1.08), kind = rg.next() < .6;
  if (kind) {
    const pf = [[-.25, 0], [.25, 0], [.25, .16], [.23, .2, 'e'], [.13, .42], [.11, .47, 'e'], [.085, .93], [.055, .97, 'e'], [-.055, .97, 'e'], [-.085, .93, 'e'], [-.11, .47], [-.13, .42, 'e'], [-.23, .2], [-.25, .16, 'e']]; const chip = [rg.range(-.8, .8), rg.range(-.8, .8)];
    WARP = (x, y, z) => { let k = 0; for (const c of chip) k += Math.exp(-((x - c) ** 2) * 60) * Math.max(0, y - .3); return [x, y - k * .16, z]; }; extrudeX(pf, 1.96, 0, 0, 0, cn, { div: 14, ru: .06, e: .5 }); WARP = null;
    for (const f of [1, -1]) { const k = Math.atan2(.025, .46), F = [[f, 0, 0], [0, Math.cos(k), -f * Math.sin(k)], [0, Math.sin(k), f * Math.cos(k)]]; push(0, .7, f * .1); stripes(1.84, .34, 0, 0, 0, F, P.hazY, P.ink, { s: .17, ru: .3 }); pop(); const q = Math.atan2(.1, .22), G = [[f, 0, 0], [0, Math.cos(q), -f * Math.sin(q)], [0, Math.sin(q), f * Math.cos(q)]]; for (let i = 0; i < 3; i++) dec(.1, .2, rg.range(-.8, .8), .31, f * .18, G, mul(cn, .55), { ru: .4 }); }
    for (const x of [-.7, .7]) { T = 'det'; hose([[x - .08, .93, 0], [x - .06, 1.03, 0], [x + .06, 1.03, 0], [x + .08, .93, 0]], .02, P.rust, { ru: .6 }); T = 'cast'; } em(1, 4, rg.next(), () => eBox(.09, .06, .09, 0, .98, 0, [1.9, .55, .08]));
  } else { // riot barricade: steel plates on an A-frame
    for (const x of [-.8, .8]) { tube([[x, 0, .23], [x, .92, 0], [x, 0, -.23]], .035, 6, P.steel, { ru: .4 }); box(.12, .06, .5, x, 0, 0, P.dark); } box(1.96, .3, .06, 0, .66, .02, P.white, { c: .02, e: .8, r: [-.06, 0, 0] }); box(1.96, .24, .06, 0, .26, .09, P.white, { c: .02, e: .8, r: [-.2, 0, 0] });
    for (const [f, z] of [['+z', .055], ['-z', -.02]]) stripes(1.86, .24, 0, .81, z, f, P.red, P.white, { s: .16, ru: .3, l: 1 }); stripes(1.86, .18, 0, .38, .135, '+z', P.red, P.white, { s: .16, ru: .3, l: 1 }); em(1, 4, rg.next(), () => { for (const x of [-.8, .8]) eBox(.1, .09, .1, x, .97, .02, [1.9, .55, .08]); });
  }
};
D.cabinet = (p, rg) => {
  const m = mix(P.steel, rg.pick([P.green, P.white, P.steel, P.olive]), .45), W = 1.2; const files = p.seed % 2 === 0;
  if (files) { for (const s of [-1, 1]) { const h = s > 0 ? 1.62 : 1.3; box(.58, h, .5, s * .3, 0, -.02, m, { e: .7 }); const n = s > 0 ? 4 : 3, dh = (h - .1) / n, op = rg.int(0, n); for (let i = 0; i < n; i++) { const o = i === op ? .2 : 0, y = .05 + i * dh; if (o) { box(.48, dh * .55, .22, s * .3, y + .04, .2, P.paper, { ru: 0, e: .2 }); } box(.5, dh - .045, .05, s * .3, y + .02, .24 + o, mul(m, 1.12), { e: .8, c: .02 }); T = 'det'; box(.18, .035, .04, s * .3, y + dh * .62, .275 + o, P.black, { c: .01 }); dec(.14, .07, s * .3, y + dh * .36, .265 + o, '+z', P.paper, { ru: 0 }); T = 'cast'; } } T = 'det'; box(.4, .16, .34, -.3, 1.3, -.04, P.wood, { r: [0, .2, 0], ru: 0 }); papers(rg, 3, .3, 1.62, 0, .12, .1); T = 'cast'; }
  else {
    box(W, .08, .5, 0, 0, -.02, P.dark); box(W, 1.6, .05, 0, .06, -.24, mul(m, .5)); for (const s of [-1, 1]) box(.05, 1.6, .48, s * .575, .06, -.03, m, { e: .7 }); box(W, .07, .52, 0, 1.63, -.02, m, { e: .85 }); for (const y of [.08, .46, .84, 1.22]) box(W - .1, .04, .42, 0, y, -.02, mul(m, .9), { e: .9, c: .015 });
    T = 'det'; for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) { if (rg.chance(.3)) continue; const x = -.46 + i * .22, y = .12 + r * .38, z = rg.range(-.08, .06); if (rg.chance(.5)) box(.17, rg.range(.12, .24), .2, x, y, z, rg.pick([P.white, P.paper, P.accent, P.olive, P.red]), { ru: 0, c: .015, r: [0, rg.range(-.2, .2), 0] }); else cyl(.065, .065, rg.range(.14, .24), 7, x, y, z, rg.pick([P.white, P.blue, P.ochre, P.steel]), { ru: .1 }); } T = 'cast';
    const door = (s, a) => { push(s * .59, .08, .2, 0, s * a, 0); box(.56, 1.52, .04, -s * .28, 0, 0, mul(m, 1.08), { e: .85, c: .02 }); for (let i = 0; i < 4; i++) dec(.3, .03, -s * .28, 1.12 + i * .08, .02, '+z', P.black); T = 'det'; box(.04, .2, .05, -s * .48, .68, .03, P.black, { c: .01 }); T = 'cast'; diamond(.16, -s * .28, .85, .02, '+z', P.hazY, P.ink); pop(); }; if (rg.chance(.5)) { door(-1, .08); door(1, .62); } else { door(-1, .62); door(1, .25); }
  }
};
D.planter = (p, rg) => {
  const c = P.th === 'admin' ? mul(P.conc, .9) : P.steel, over = P.def.nature > .6; box(1.6, .5, .7, 0, 0, 0, c, { c: .04, e: .6, ru: .1 }); for (const z of [-.31, .31]) box(1.6, .1, .08, 0, .47, z, mul(c, 1.1), { e: .8, ru: .1 }); for (const x of [-.76, .76]) box(.08, .1, .56, x, .47, 0, mul(c, 1.1), { e: .8, ru: .1 }); dec(1.44, .54, 0, .5, 0, '+y', C(0x241c15), { ru: 0 });
  T = 'det'; for (let i = 0; i < 9; i++) blob(rg.range(.06, .13), .05, rg.range(.06, .12), rg.range(-.65, .65), .5, rg.range(-.2, .2), C(0x2e241a), { ro: .95 }); const col = over ? P.leaf : P.dead;
  T = 'cast'; for (let i = 0; i < 9; i++) { const x = -.64 + i * .16, h = rg.range(.35, .8) * (over ? 1.15 : .95), lx = rg.range(-.25, .25), lz = rg.range(-.15, .3), pt = t => [x + lx * t * t, .5 + h * t * (over ? 1 : 1 - .35 * t * t), lz * t * t]; tube([0, .3, .6, .85, 1].map(pt), t => .025 * (1 - t * .7), 4, over ? C(0x3f4a28) : C(0x55452e), { ru: 0 }); const nl = over ? 11 : rg.int(3, 5); for (let k = 0; k < nl; k++) { const q = pt(rg.range(.3, 1)); leaf(q[0], q[1], q[2], over ? rg.range(.13, .24) : rg.range(.1, .17), rg, col); } }
  if (over) for (let i = 0; i < 26; i++) leaf(rg.range(-.75, .75), rg.range(.3, .56), rg.pick([-.34, .34, .36]), rg.range(.1, .18), rg, P.leaf); else for (let i = 0; i < 6; i++) { push(rg.range(-.6, .6), .52, rg.range(-.2, .3)); leaf(0, 0, 0, .12, rg, P.dead); pop(); }
  dec(.05, .34, rg.range(-.6, .6), .28, .35, '+z', mul(c, .4), { a: .2 }); dec(.24, .3, rg.range(-.5, .5), .2, .35, '+z', mul(c, .6)); T = 'cast';
};
D.sofa = (p, rg) => {
  const c = rg.pick([C(0x5a3a2c), C(0x3f4a48), C(0x4f4a3c)]), o = { c: .07, e: .22, ru: 0, ro: .7 }, foam = C(0x9a8a62); for (const x of [-.85, .85]) for (const z of [-.33, .33]) box(.07, .1, .07, x, 0, z, P.steel);
  box(1.86, .24, .8, 0, .09, 0, mul(c, .75), o); box(1.8, .5, .22, 0, .26, -.31, c, { ...o, r: [-.1, 0, 0] }); for (const x of [-1, 1]) box(.2, .5, .8, x * .84, .09, 0, mul(c, .95), o);
  const t = rg.int(0, 2); for (let i = 0; i < 3; i++) { const x = -.5 + i * .5; if (i === t) { box(.47, .15, .52, x, .3, .08, mul(c, 1.1), { ...o, r: [rg.range(-.12, .02), rg.range(-.2, .2), .08] }); } else box(.48, .15, .54, x, .3, .06, mul(c, 1.12), o); box(.46, .32, .15, x, .42, -.21, mul(c, 1.08), { ...o, r: [-.2, 0, i === t ? .08 : 0] }); }
  T = 'det'; const X = -.5 + ((t + 1) % 3) * .5; poly([[-.18, -.03], [-.05, -.09], [.14, -.05], [.2, .04], [.02, .06], [-.1, .1]], X, .45, .1, '+y', mul(foam, .45), { ru: 0 }); blob(.12, .05, .06, X, .45, .1, foam, { ro: .95, n: .4 }); blob(.06, .05, .05, X + .12, .46, .13, foam, { ro: .95 }); dec(.05, .3, X - .3, .6, -.12, [[1, 0, 0], [0, .98, .2], [0, -.2, .98]], foam, { a: .5, ru: 0, l: 3 }); blob(.05, .1, .05, .84, .55, .2, foam, { ro: .95 }); disc(.2, -X * .7, .45, .1, '+y', mul(P.fluid, .35), { rg, ru: 0 }); for (let i = 0; i < 2; i++) dec(.1, .04, .845, .33 + i * .1, .4, '+z', mul(c, .5), { ru: 0 }); papers(rg, 1, X, .45, .2, .1, .04); T = 'cast';
};

// ------------------------------------------------------------------ light fixtures
const hot = (c, k) => mul(mix(c, [1, .82, .5], .25), k);
D.worklight = (p, rg, L) => {
  const l = L.lampOf(p), ch = L.lampCh(p, 0), col = l ? C(l.color) : P.lamp, y = P.ochre; for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .5, c = Math.cos(a), s = Math.sin(a); tube([[c * .28, .02, s * .28], [c * .04, .95, s * .04]], .03, 6, y, { ru: .35 }); tube([[c * .04, .5, s * .04], [c * .17, .42, s * .17]], .018, 5, P.dark); T = 'det'; box(.08, .05, .08, c * .27, 0, s * .27, P.rubber, { c: .015 }); T = 'cast'; }
  tube([[0, .4, 0], [0, 1.52, 0]], .032, 7, P.steel); T = 'det'; cyl(.055, .055, .1, 8, 0, .9, 0, P.red, { e: .7 }); hose([[0, 1.45, -.03], [-.1, 1.0, -.07], [.02, .5, .1], [.2, .03, .16], [.28, .02, -.05]], .018, P.rubber, { ru: 0 });
  push(0, 1.6, 0, .12, (p.aim ?? 0) - p.rot, 0); box(.66, .05, .06, 0, -.09, -.02, P.dark, { e: .7 }); for (const x of [-.33, .33]) box(.035, .22, .06, x, -.07, -.02, P.dark, { e: .7, c: .01 });
  box(.6, .36, .13, 0, -.02, -.07, y, { c: .035, e: .85 }); for (let i = 0; i < 5; i++) box(.035, .3, .06, -.22 + i * .11, .01, -.155, mul(y, .75), { c: .01, e: .9 }); // housing with cooling fins
  em(ch, 0, 0, () => { eBox(.54, .3, .13, 0, .01, .06, hot(col, 2.5)); for (let i = 0; i < 4; i++) eQuad(.03, .22, -.165 + i * .11, .16, -.135, '-z', hot(col, 1.3)); });
  for (const x of [-.29, .29]) box(.03, .34, .16, x, -.01, .07, P.dark, { c: .008 }); for (const yy of [.02, .16, .3]) box(.6, .022, .022, 0, yy, .14, P.dark, { c: .004 }); for (const x of [-.1, .1]) { box(.022, .33, .022, x, 0, .14, P.dark, { c: .004 }); box(.022, .022, .15, x, .315, .07, P.dark, { c: .004 }); }
  halo(0, .22, .1, .44, mul(col, .5), ch); pop(); T = 'cast';
};
D.firedrum = (p, rg, L) => {
  const ch = L.lampCh(p, 1), r = .34, c = mix(P.rust, P.dark, .45); CHAR = .35; lathe([[r * .95, .0], [r, .03, 'e'], [r, .07], [r * .96, .1], [r * .96, .3], [r * 1.05, .33, 'e'], [r * 1.05, .37, 'e'], [r * .96, .4], [r * .96, .5]], 14, 0, 0, 0, c, { ru: .7 }); T = 'det';
  lathe([[r * .96, .5], [r * .96, .62], [r * 1.05, .65, 'e'], [r * 1.05, .69, 'e'], [r * .96, .72], [r * .97, .9], [r * 1.05, .93, 'e'], [r * 1.05, .98, 'e'], [r * .92, .98, 'e'], [r * .9, .8, C(0x3a1d10)]], 14, 0, 0, 0, c, { ru: .65 }); CHAR = 0;
  em(ch, 5, rg.next(), () => { eLathe([[r * .9, .8], [r * .9, .955]], 12, 0, 0, 0, [1.4, .24, .03]); push(0, .82, 0); ePoly(Array.from({ length: 10 }, (_, i) => [Math.cos(i / 10 * TAU) * r * .9, Math.sin(i / 10 * TAU) * r * .9]), 0, 0, 0, '+y', [2.0, .42, .05]); pop(); for (let i = 0; i < 7; i++) { push(0, 0, 0, 0, i / 7 * TAU + .3, 0); const k = i & 1; ePoly([[-.045, -.04], [.04, -.05], [.055, .03], [-.02, .055]], 0, k ? .5 : .2, r * .965, '+z', [1.9, .36, .04]); pop(); } });
  for (let i = 0; i < 5; i++) { const a = i * 1.3; tube([[Math.cos(a) * .05, .78, Math.sin(a) * .05], [Math.cos(a) * .3, 1.0 + (i % 3) * .05, Math.sin(a) * .3]], .028, 4, C(0x1a120c), { ru: 0 }); }
  const F = [[0, .8, 0, .62, .95], [-.12, .8, .08, .42, .66], [.14, .8, .04, .4, .74], [.04, .82, .16, .36, .5], [-.04, .85, -.14, .4, .6]]; F.forEach((q, i) => flame(...q, ch, rg.next() * 50 + i * 3)); T = 'cast'; halo(0, 1.05, 0, .45, [.32, .11, .02], ch);
};
/** caged emergency lamp on a bracket; the light itself sits .55 m off the wall at lamp.x/z */
const wallLamp = (l, ch) => {
  const col = C(l.color), rg = new RNG(1 + Math.floor((l.seed || 0) * 977)); T = 'det'; push(l.x, l.y, l.z, 0, Math.atan2(l.nx, l.nz), 0);
  box(.34, .5, .07, 0, -.27, -.52, P.dark, { c: .025, e: .8 }); rivets([[-.12, .17, -.485, '+z'], [.12, .17, -.485, '+z'], [-.12, -.21, -.485, '+z'], [.12, -.21, -.485, '+z']], .022, P.steel); tube([[.0, .32, -.5], [.0, .85, -.5]], .03, 6, P.steel, { ru: .5 }); // conduit up the wall
  box(.1, .1, .26, 0, .12, -.36, P.steel, { c: .02, e: .8 }); lathe([[0, 0], [.13, 0], [.15, .03, 'e'], [.13, .09, 'e'], [.06, .12], [0, .12]], 10, 0, .11, -.2, P.steel, { e: .9, ru: .5 }); // small cap, does not hide the bulb
  em(ch, 0, 0, () => eLathe([[0, -.21], [.075, -.2], [.13, -.13], [.145, .0], [.13, .11]], 10, 0, 0, -.2, hot(col, 2.5)));
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3, c = Math.cos(a), s = Math.sin(a); tube([[c * .16, .12, s * .16 - .2], [c * .18, -.1, s * .18 - .2], [c * .08, -.26, s * .08 - .2]], .012, 4, P.dark, { ru: 0, open: 1 }); } lathe([[.175, -.06], [.19, -.045], [.175, -.03]], 10, 0, 0, -.2, P.dark); lathe([[.09, -.25], [.09, -.23], [0, -.225]], 8, 0, 0, -.2, P.dark);
  halo(0, -.03, -.16, .43, mul(col, .5), ch); pop(); T = 'cast';
};

// ------------------------------------------------------------------ interactives
D.locker = (p, rg, L) => {
  const m = mul(P.green, 1.55), dk = mul(m, .7), str = P.white, W = 1.1, inner = mul(mix(m, P.black, .55), 1.1); const ch = L.extra(p, 'locker');
  box(W, .1, .62, 0, 0, 0, P.dark, { e: .7 }); box(W, 1.72, .06, 0, .08, -.27, dk); for (const s of [-1, 1]) box(.09, 1.72, .58, s * .505, .08, -.01, m, { c: .03, e: .85 }); box(W + .02, .13, .63, 0, 1.76, -.005, m, { c: .04, e: .9 }); box(W, .1, .58, 0, .08, -.01, m, { e: .85 });
  dec(.92, 1.56, 0, .97, -.24, '+z', inner, { ru: .1 }); for (const y of [.55, .97, 1.37]) box(.93, .04, .46, 0, y, -.03, mul(P.steel, 1.1), { e: .9, c: .012 });
  T = 'det'; // supplies
  const med = (x, y, s) => { box(s, s * .72, .2, x, y, .02, mul(P.white, 1.25), { ru: 0, c: .02, e: .4 }); cross(s * .48, x, y + s * .36, .12, '+z', P.red, { ru: 0 }); };
  med(-.24, 1.41, .3); for (let i = 0; i < 3; i++) cyl(.055, .055, .22, 7, .06 + i * .14, 1.41, .04, i === 1 ? P.accent : P.ochre, { ru: 0 }); caseBox(.36, .2, .3, .2, 1.01, .02, .05, P.olive, rg, { strap: false }); for (let i = 0; i < 3; i++) cyl(.05, .05, .24, 7, -.34 + i * .13, 1.01, .04, P.white, { ru: 0 }); med(.22, .59, .32); caseBox(.36, .22, .3, -.22, .59, .02, -.06, P.ochre, rg, { strap: false }); caseBox(.6, .26, .34, 0, .18, .02, .04, P.steel, rg, { strap: false });
  // side stripes + status lamp housing on top
  for (const s of ['+x', '-x']) { stripes(.5, .22, (s === '+x' ? 1 : -1) * .55, 1.42, 0, s, P.orange, P.white, { s: .1, ru: .15 }); }
  box(.34, .13, .2, 0, 1.87, .14, P.dark, { c: .03, e: .8 }); em(ch, 0, 1, () => { eBox(.26, .1, .06, 0, 1.89, .25, [.3, 1.9, .6]); eQuad(.26, .1, 0, 2.004, .15, '+y', [.2, 1.3, .42]); }); halo(0, 1.94, .28, .26, [.06, .3, .11], ch); em(ch + 1, 0, 0, () => eQuad(.86, .03, 0, 1.735, .1, '+z', [.9, .75, .5])); T = 'cast';
  // door (own mesh, hinged on the side away from the camera)
  const h = Math.abs(p.rot) < .1 ? -1 : 1; const keep = [M, FY, OU]; M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; FY = -.16; const X = -h * .47; T = 'door'; box(.94, 1.56, .06, X, 0, 0, m, { c: .03, e: .95 }); box(.7, .5, .03, X, .12, .03, mul(m, .9), { c: .02, e: .9 }); 
  stripes(.9, .24, X, 1.24, .03, '+z', P.orange, P.white, { s: .12, ru: .15 }); for (let i = 0; i < 3; i++) dec(.5, .035, X, .92 + i * .07, .03, '+z', P.black); cross(.3, X, .36, .062, '+z', P.white, { ru: .1 }); box(.07, .26, .07, X - h * .36, .66, .05, P.steel, { e: .9 }); box(.13, .07, .1, X - h * .33, .75, .06, P.black, { c: .02 }); dec(.88, 1.46, X, .78, -.03, '-z', dk); box(.6, .4, .03, X, .5, -.045, mul(m, .8)); T = 'cast';
  [M, FY, OU] = keep; L.door(p, h * .47, .18, .3, h);
};
D.station = (p, rg, L) => {
  const m = mix(P.white, P.steel, .3), dk = P.dark, ch = L.extra(p, 'station'), g = mix([.25, 1, .6], P.cold, .4); box(1.7, .12, .78, 0, 0, 0, dk, { e: .8, c: .035 }); stripes(1.5, .09, 0, .06, .39, '+z', P.hazY, P.ink, { s: .08 });
  box(1.02, .72, .56, -.3, .12, -.08, m, { c: .04, e: .75, ru: .1 }); box(1.06, .1, .6, -.3, .82, .0, mul(P.steel, 1.05), { r: [.16, 0, 0], c: .03, e: .85 }); box(1.7, 1.86, .12, 0, .12, -.33, mul(m, .8), { c: .03, e: .8, ru: .12 }); for (const x of [-.8, .8]) box(.11, 1.92, .2, x, .1, -.28, P.steel, { e: .85 }); box(1.7, .16, .42, 0, 1.95, -.18, P.steel, { c: .04, e: .85 });
  // big tilted screen
  push(-.3, 1.0, -.12, -.2, 0, 0); box(.98, .66, .14, 0, 0, 0, dk, { c: .04, e: .85 }); em(ch, 1, .71, () => eQuad(.84, .52, 0, .33, .07, '+z', mul(g, 1.15))); pop(); push(-.3, .875, .1, .16, 0, 0); dec(.54, .2, -.1, .045, .06, '+y', P.black); for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) dec(.055, .055, -.3 + i * .08, .045, .02 + r * .08, '+y', mul(m, .9), { l: 1 }); em(ch, 4, .3, () => { eQuad(.09, .09, .3, .045, .06, '+y', [.3, 1.6, .7]); eQuad(.07, .07, .42, .045, .06, '+y', [1.5, .5, .1]); }); pop();
  // illuminated medical cross on the canopy and a painted one on the kiosk front
  dec(.38, .38, -.62, .48, .2, '+z', mul(P.white, 1.3), { ru: .05 }); cross(.29, -.62, .48, .2, '+z', P.red, { l: 1, ru: .05 }); for (let i = 0; i < 4; i++) dec(.34, .03, -.05, .34 + i * .08, .2, '+z', P.black);
  box(.4, .4, .12, -.3, 1.74, .02, dk, { c: .04, e: .8 }); em(ch, 0, 0, () => { eQuad(.33, .33, -.3, 1.94, .08, '+z', [.62, .72, .68]); }); em(ch, 0, 0, () => { eQuad(.26, .085, -.3, 1.94, .088, '+z', [1.0, .09, .06], { l: 1 }); eQuad(.085, .26, -.3, 1.94, .088, '+z', [1.0, .09, .06], { l: 1.5 }); });
  // equipment bay on the right: lit alcove, tool arm holding a cutting blade above a fitting cradle
  box(.56, .8, .5, .5, .12, -.08, mul(P.steel, .85), { c: .035, e: .85 }); dec(.5, .9, .5, 1.42, -.27, '+z', P.black); em(ch, 0, 0, () => { eBox(.46, .05, .05, .5, 1.86, -.2, mul(g, 1.5)); eQuad(.03, .8, .265, 1.42, -.255, '+z', mul(g, .8)); eQuad(.03, .8, .735, 1.42, -.255, '+z', mul(g, .8)); });
  box(.4, .06, .3, .5, .92, .0, P.black, { e: .7 }); T = 'det'; cyl(.1, .09, .1, 9, .66, .92, -.12, P.orange, { e: .8 }); tube([[.66, 1.0, -.12], [.72, 1.38, -.02]], .05, 7, P.orange, { ru: .3 }); push(.72, 1.38, -.02); blob(.075, .075, .075, 0, 0, 0, P.steel, { n: 0, ro: .5 }); pop(); tube([[.72, 1.38, -.02], [.44, 1.5, .12]], .042, 7, P.orange, { ru: .3 }); blob(.06, .06, .06, .44, 1.5, .12, P.steel, { n: 0, ro: .5 }); tube([[.44, 1.5, .12], [.42, 1.28, .14]], .032, 6, dk); box(.12, .06, .06, .42, 1.23, .14, P.steel, { e: .9 });
  push(.46, .99, .06, 0, .25, 0); box(.42, .1, .03, 0, 0, 0, mul(P.steel, 1.7), { c: .015, e: .9, ru: 0, ro: .3, tx: .8 }); box(.12, .07, .07, -.24, .01, 0, P.rubber, { c: .02 }); pop(); for (let i = 0; i < 3; i++) { cyl(.055, .055, .2, 7, .32 + i * .16, .5, .2, i === 1 ? mul(P.white, 1.2) : P.red, { ru: 0 }); } dec(.46, .3, .5, .6, .17, '+z', P.black); T = 'cast';
  hose([[.78, 2.0, -.1], [.9, 1.6, .0], [.84, 1.0, .05], [.72, .5, .1]], .035, P.rubber, { ru: 0 });
};

// ------------------------------------------------------------------ materials
/** tileable 256px mask: R grime (multiplier), G scratches + chips, B rust coverage threshold (equalised), A second noise */
let _grime = null;
const grimeTexture = () => {
  if (_grime) return _grime; const S = 256, rg = new RNG(77), lat = Array.from({ length: 4 }, () => Float32Array.from({ length: 4096 }, () => rg.next()));
  const vn = (l, x, y, f) => { const px = x * f, py = y * f, ix = Math.floor(px), iy = Math.floor(py); let u = px - ix, v = py - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const L = lat[l], g = (i, j) => L[((i % f + f) % f) + ((j % f + f) % f) * 64 & 4095]; return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v; };
  const n = S * S, A = new Float32Array(n), R = new Float32Array(n), Q = new Float32Array(n), G = new Float32Array(n);
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) { const x = i / S, y = j / S; A[k] = .5 * vn(0, x, y, 5) + .3 * vn(1, x, y, 13) + .2 * vn(2, x, y, 40); const st = vn(3, x, y * .125 + .1 * vn(1, x, y, 4), 48); A[k] = A[k] * .7 + st * .3; R[k] = .45 * vn(1, x, y, 6) + .3 * vn(2, x, y, 15) + .25 * vn(3, x, y, 34); Q[k] = .5 * vn(2, x, y, 7) + .5 * vn(0, x, y, 22); }
  const eq = a => { const id = Uint32Array.from({ length: n }, (_, i) => i); id.sort((p, q) => a[p] - a[q]); const o = new Uint8Array(n); for (let i = 0; i < n; i++) o[id[i]] = i * 255 / n; return o; }; const e = [eq(A), eq(R), eq(Q)];
  for (let s = 0; s < 70; s++) { let x = rg.next() * S, y = rg.next() * S; const a = rg.range(-.5, .5) + (rg.chance(.3) ? 1.5 : 0), l = rg.range(12, 60), b = rg.range(.35, 1); for (let q = 0; q < l; q++) { x += Math.cos(a); y += Math.sin(a); const k = ((Math.floor(x) % S) + S) % S + (((Math.floor(y) % S) + S) % S) * S; G[k] = Math.max(G[k], b * Math.sin(Math.PI * q / l)); } }
  const d = new Uint8Array(n * 4); for (let k = 0; k < n; k++) { const chip = e[2][k] > 243 ? .75 : 0; d[k * 4] = e[0][k]; d[k * 4 + 1] = Math.max(G[k], chip) * 255; d[k * 4 + 2] = e[1][k]; d[k * 4 + 3] = e[2][k]; }
  _grime = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); _grime.wrapS = _grime.wrapT = THREE.RepeatWrapping; _grime.magFilter = THREE.LinearFilter; _grime.minFilter = THREE.LinearMipmapLinearFilter; _grime.generateMipmaps = true; _grime.needsUpdate = true; return _grime;
};
const NOISE = `float h21(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;
const LOW = new Set(['crate', 'drum', 'drums', 'bench', 'desk', 'barrier', 'planter', 'sofa', 'worklight', 'firedrum']); // too low / thin to hide the survivor: never cut away
const CUT = `{ vec3 d=vW-uPlayer; float al=dot(d,uCutV); float pr=length(d-al*uCutV); if(vN<.5 && al>.45 && vW.y-(uPlayer.y-1.)>.42 && pr<uCutR-.25) discard; }`;
const makeMats = () => {
  const u = { uCh: { value: new Float32Array(N_CH).fill(1) }, uMoss: { value: new THREE.Color(0x4a5c34) }, uGrime: { value: grimeTexture() } }, cu = { uPlayer: uniforms.uPlayer, uCutV: uniforms.uCutV, uCutR: uniforms.uCutR, uTime: uniforms.uTime, uCh: u.uCh };
  const extend = (mat, key, glass) => {
    patchMaterial(mat, { cutaway: true }); const base = mat.onBeforeCompile; mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (sh, r) => {
      base(sh, r); sh.uniforms.uMoss = u.uMoss; sh.uniforms.uGrime = u.uGrime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS; varying vec3 vS; varying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aS.xyz; vG = uv;').replace('vCutW = (modelMatrix*cw).xyz;', 'vCutW = (modelMatrix*cw).xyz; if (aS.w > .5) vCutW.y = -1e4;');
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uMoss; uniform sampler2D uGrime; varying vec3 vS; varying vec2 vG;');
      if (glass) f = f.replace('if (!gl_FrontFacing) outgoingLight = vec3(.012,.015,.02);', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vS.x;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = clamp(.13+.42*pow(1.-abs(normalize(vNormal).z),2.)+dot(reflectedLight.directSpecular,vec3(.5)),0.,.85);\n#include <opaque_fragment>');
      else f = f.replace('#include <color_fragment>', `#include <color_fragment>
        vec4 gr = texture2D(uGrime, vG); float rm = smoothstep(-.02,.09,vS.y-gr.b), mm = smoothstep(-.1,.26,vS.z-gr.a);
        diffuseColor.rgb *= mix(.62,1.2,gr.r); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.5+.035, gr.g*.65*(1.-rm));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.052,.019,.009),vec3(.19,.072,.028),gr.r)*(.5+6.*dot(diffuseColor.rgb,vec3(.33))), rm*.88);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb*.8, uMoss, .72)*mix(.45,1.5,gr.r), mm*.85);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vS.x+(gr.r-.5)*.25+rm*.2+mm*.15,.08,1.);');
      sh.fragmentShader = f;
    }; return mat;
  };
  const lit = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05 }), 'props-lit', false);
  const glass = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .1, metalness: 0, transparent: true, depthWrite: false }), 'props-glass', true); glass.forceSinglePass = true;
  const emis = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: cu,
    vertexShader: `attribute vec4 aS; attribute vec3 color; uniform float uCh[${N_CH}]; varying vec3 vC,vW; varying vec2 vU; varying float vL,vK,vD,vN; void main(){ vN=aS.w; vC=color; vU=uv; vK=aS.y; vD=aS.z; vL=uCh[int(aS.x+.5)]; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uPlayer,uCutV; uniform float uCutR,uTime; varying vec3 vC,vW; varying vec2 vU; varying float vL,vK,vD,vN; ${NOISE}
      float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
      void main(){ ${CUT} vec3 c=vC*vL; float t=uTime;
        if(vK>5.5) {} else if(vK>4.5){ float n=vn(vW.xz*7.+vW.y*5.+vec2(0.,-t*.9))*.6+vn(vW.zx*15.-vW.y*9.+t*.5)*.4; c*=.35+1.15*smoothstep(.25,.8,n); c.g*=.75+.6*n; }
        else if(vK>3.5){ c*=.12+.95*step(.42,fract(t*(.35+vD*.9)+vD*7.)); }
        else if(vK>2.5){ float r=length(vU)/.25; float n=vn(vU*9.+vec2(sin(t*.2),t*.12))*.6+vn(vU*20.-t*.2)*.4; c*=(.3+.9*n)*(1.-.55*r*r); c*=.55+.45*smoothstep(-.2,.12,vU.y+.05*sin(vU.x*14.+t)); c+=vC*.6*smoothstep(.045,.02,length(vU-vec2(-.1,.12))); }
        else if(vK>1.5){ // specimen liquid + floating silhouette (view aligned coordinates in metres)
          float x=vU.x/.55, y=vU.y, h=(y-.5)*1.5; float b=sqrt(max(0.,1.-x*x)); float cau=vn(vec2(vU.x*5.,h*4.-t*.16))*.6+vn(vec2(vU.x*11.+4.,h*8.-t*.3))*.4;
          float L=(.22+.5*b)*(.55+.85*exp(-y*5.)+.5*exp(-(1.-y)*6.))*(.75+.5*cau);
          vec2 p=vec2(vU.x-.02*sin(t*.4),h-.04*sin(t*.55)); float a=.12*sin(t*.31); p=mat2(cos(a),-sin(a),sin(a),cos(a))*p; if(vD>.5) p.x=-p.x;
          float d=length((p-vec2(.05,.33))*vec2(1.,.86))-.135; d=min(d,seg(p,vec2(-.02,.2),vec2(-.07,-.1))-.115); d=min(d,seg(p,vec2(-.07,-.12),vec2(.15,-.18))-.075); d=min(d,seg(p,vec2(.15,-.18),vec2(.03,-.42))-.05); d=min(d,seg(p,vec2(.03,-.42),vec2(.1,-.5))-.035);
          d=min(d,seg(p,vec2(.0,.14),vec2(.2,.02))-.042); d=min(d,seg(p,vec2(.2,.02),vec2(.16,.17))-.034); d=min(d,seg(p,vec2(-.14,.1),vec2(-.24,-.12+.02*sin(t*.7)))-.035); d=min(d,seg(p,vec2(-.12,-.12),vec2(-.2+.03*sin(t*.5),-.5))-.028); d+= (vn(p*26.)-.5)*.03;
          float s=smoothstep(.03,-.012,d); c*=L; c=mix(c,c*.09+vC*vL*.05*smoothstep(-.08,.0,d),s);
          for(int i=0;i<6;i++){ float f=float(i), hh=h21(vec2(f,vD*9.)), yy=fract(t*(.05+.06*hh)+hh*7.); vec2 q=vec2(vU.x-(hh-.5)*.75-.02*sin(t*2.+f*3.),(y-yy)*1.5); float r=.018+.018*fract(hh*13.); c+=vC*vL*.9*smoothstep(r,r*.4,length(q))*(1.-yy*.4); }
          c+=vC*vL*.5*smoothstep(.06,.02,abs(x+.72))*smoothstep(.04,.12,y)*smoothstep(.97,.8,y); c+=vC*vL*.25*smoothstep(.04,.01,abs(x-.8))*step(.3,y); }
        else if(vK>.5){ // CRT: glyph rows, waveform, bar graph - cells sized to survive the low-res render
          float m=fract(vD*7.31), k=0.; vec2 q=vU; vec2 e=min(q,1.-q); float fr=smoothstep(.0,.07,min(e.x,e.y));
          if(m<.36){ vec2 g=floor(vec2(q.x*9.,q.y*6.+floor(t*1.6)*1.)); float len=.35+.6*h21(vec2(g.y,vD*31.)); k=step(q.x,len)*step(.34,h21(g+vD*17.))*step(.3,fract(q.y*6.))*(.6+.5*h21(g+3.)); }
          else if(m<.72){ float w=.5+.22*sin(q.x*9.+t*2.2)*sin(q.x*3.1-t*.9+vD*20.)+.2*exp(-pow((fract(q.x-t*.22)-.5)*14.,2.))*sin((fract(q.x-t*.22)-.5)*40.); k=smoothstep(.13,.03,abs(q.y-w))*1.25+.2*step(.86,fract(q.x*5.))+.2*step(.86,fract(q.y*4.)); }
          else { float i=floor(q.x*6.); float hgt=.2+.65*vn(vec2(i*3.7+vD*50.,t*.8)); k=step(q.y,hgt)*step(.25,fract(q.x*6.))*(.5+.6*q.y)+.8*step(.86,q.y)*step(q.x,.6); }
          float roll=smoothstep(.12,.0,abs(q.y-fract(t*.13+vD))); float gl=step(.965,h21(vec2(floor(t*9.),vD*3.))); c*=(.17+k*1.25+roll*.14)*fr*(1.-.6*gl)*(.93+.07*sin(t*40.+vD*9.)); }
        gl_FragColor=vec4(c,1.); }`,
  });
  const fx = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: cu,
    vertexShader: `attribute vec4 aS; attribute vec3 color; uniform float uCh[${N_CH}],uTime; uniform vec3 uCutV; varying vec3 vC,vW; varying vec2 vU; varying float vL,vT,vD,vN; void main(){ vN=uv.y; vC=color; vT=uv.x; vD=aS.z; vL=uCh[int(aS.w+.5)]; vec3 r=vec3(.70710678,0.,-.70710678), up=vec3(0.,1.,0.), p=position; float v=aS.y;
      if(vT>.5){ up=cross(uCutV,r); v=v*2.-1.; p+=uCutV*.35; } vec2 s=normal.xy; if(vT<.5) s.y*=.62+.42*vL+.1*sin(uTime*7.+vD*5.); vW=p; vU=vec2(aS.x,v); p+=r*aS.x*s.x+up*v*s.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform vec3 uPlayer,uCutV; uniform float uCutR,uTime; varying vec3 vC,vW; varying vec2 vU; varying float vL,vT,vD,vN; ${NOISE}
      void main(){ ${CUT} if(vT>.5){ float r=length(vU); float g=max(0.,1.-r); gl_FragColor=vec4(vC*vL*g*g*g,0.); return; }
        float y=vU.y, t=uTime*1.15+vD; float w=(vn(vec2(vU.x*1.3+vD,y*2.2-t*2.1))-.5)*1.1*(y+.12)+(vn(vec2(vU.x*3.+9.,y*4.6-t*3.6+vD))-.5)*.6*y; float x=vU.x+w;
        float half_=.74*pow(max(0.,1.-y),.75)*smoothstep(-.12,.2,y); float d=1.-abs(x)/max(half_,.001); float n=vn(vec2(vU.x*3.2+vD*3.,y*3.4-t*3.1)); float e=d*(1.12-y*.62)-(1.-n)*.52*(y*1.25+.2);
        if(e<.03) discard; vec3 c=e>.6?vec3(2.2,.86,.13):e>.34?vec3(1.9,.42,.04):e>.14?vec3(1.15,.16,.015):vec3(.42,.045,.008); gl_FragColor=vec4(c*(.55+.5*vL),1.); }`,
  });
  return { u, lit, glass, emis, fx };
};

// ------------------------------------------------------------------ level assembly
export function createProps() {
  const free = [];
  return {
    build(level) {
      const mats = free.pop() || makeMats(), ch = mats.u.uCh.value; ch.fill(1); P = palette(level.def);
      const nat = level.def.nature, con = level.def.contam; mats.u.uMoss.value.set(nat > .3 ? 0x46562c : level.def.growth); if (nat > .3) mats.u.uMoss.value.lerp(_col.set(level.def.growth), .3);
      const group = new THREE.Group(), geos = [], lamps = level.lamps, lampIx = new Map(), byProp = new Map(), extras = [], doors = []; let nch = 2;
      for (const l of lamps) if (l.kind !== 'vent' && l.kind !== 'daylight' && nch < N_CH - 1) { lampIx.set(l, nch++); if (l.prop != null) byProp.set(l.prop, l); }
      const lampList = [...lampIx.entries()];
      const L = {
        lampOf: p => byProp.get(p.id), lampCh: (p, fb) => { const l = byProp.get(p.id); return l ? lampIx.get(l) : fb; },
        extra: (p, type) => { if (nch > N_CH - 3) return 1; const e = { p, type, ch: nch, lamp: byProp.get(p.id) || null, k: 0 }; nch += type === 'locker' ? 2 : 1; extras.push(e); return e.ch; },
        door: (p, x, y, z, h) => { const w = world(x, y, z), g = B.door.geometry(); geos.push(g); const m = new THREE.Mesh(g, mats.lit); m.castShadow = m.receiveShadow = true; m.position.set(...w); m.rotation.y = p.rot; B.group.add(m); doors.push({ m, p, h, k: -1 }); },
      };
      const zones = new Map(), zone = id => { let z = zones.get(id); if (!z) { z = { props: [], lamps: [] }; zones.set(id, z); } return z; };
      for (const p of level.props) zone(p.room).props.push(p); for (const [l] of lampList) if (l.kind === 'wall') zone(l.room).lamps.push(l);
      const N = ['cast', 'det', 'glass', 'emis', 'fx', 'door']; B = {}; for (const k of N) B[k] = getBuf();
      for (const [id, z] of zones) {
        const g = new THREE.Group(); g.name = 'props-' + id; B.group = g; group.add(g);
        for (const p of z.props) {
          const rg = new RNG(p.seed || 1); RUST = clamp(P.rust0 + rg.range(-.1, .12), .03, .6); MOSS = rg.chance(Math.max(nat * .8, con * .4)) ? rg.range(.1, .22 + .2 * Math.max(nat, con * .7)) : 0; if (p.kind === 'locker' || p.kind === 'station') { MOSS *= .4; RUST *= .5; } CHAR = 0; KEEP = LOW.has(p.kind) ? 1 : 0; WARP = null; T = 'cast'; FY = p.y; OU = rg.next(); OV = rg.next(); M = [1, 0, 0, p.x, 0, 1, 0, p.y, 0, 0, 1, p.z];
          push(0, 0, 0, 0, p.rot || 0, 0); (D[p.kind] || D.crate)(p, rg, L); pop(); CHAR = 0; T = 'cast';
          if (con > .5 && rg.chance(con * .55)) creep(p, rg, rg.int(2, 4), P.growth, false); if (nat > .3 && rg.chance(nat * .6)) creep(p, rg, rg.int(2, 5), P.leaf, true);
        }
        RUST = P.rust0 + .1; MOSS = KEEP = 0; OU = OV = 0; for (const l of z.lamps) { FY = l.y - 2; M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; wallLamp(l, lampIx.get(l)); }
        const add = (k, mat, cast, recv, margin, order) => { if (!B[k].n) return; const geo = B[k].geometry(margin); geos.push(geo); const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; m.matrixAutoUpdate = false; m.renderOrder = order; g.add(m); };
        add('cast', mats.lit, true, true, 0, 0); add('det', mats.lit, false, true, 0, 0); add('emis', mats.emis, false, false, 0, 0); add('glass', mats.glass, false, false, 0, 2); add('fx', mats.fx, false, false, 1.2, 3);
      }
      for (const k of N) { B[k].n = 0; pool.push(B[k]); } B = null; let dead = false;
      return {
        group,
        update(dt, t, sim) {
          if (dead) return; const s1 = Math.sin(t * 2.3) + Math.sin(t * 3.7 + 1) + Math.sin(t * .71); ch[0] = 1; ch[1] = (s1 > 1.7 && Math.sin(t * 53) > 0 ? .35 : 1) * (.93 + .07 * Math.sin(t * 9));
          for (const [l, i] of lampList) ch[i] = l.level ?? 1;
          for (const e of extras) {
            if (e.type === 'locker') { const o = e.p.open || 0; ch[e.ch] = (.8 + .2 * Math.sin(t * 2.6)) * (e.p.used ? 0 : clamp(1 - o * 3, 0, 1)); ch[e.ch + 1] = Math.sin(Math.PI * clamp(o, 0, 1)); }
            else { const q = sim && sim.player, n = q ? clamp(1 - (Math.hypot(q.x - e.p.x, q.z - e.p.z) - 1.6) / 2.6, 0, 1) : 0; e.k = damp(e.k, Math.max(n * .5, e.p.active || 0), 6, dt); ch[e.ch] = (e.lamp ? e.lamp.level ?? 1 : 1) * (.72 + .55 * e.k); }
          }
          for (const d of doors) { const o = clamp(d.p.open || 0, 0, 1); if (o !== d.k) { d.k = o; d.m.rotation.y = d.p.rot + d.h * o * 1.95; } }
        },
        dispose() { if (dead) return; dead = true; for (const g of geos) g.dispose(); group.removeFromParent(); group.clear(); free.push(mats); },
      };
    },
  };
}
