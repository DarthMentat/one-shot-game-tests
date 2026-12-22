// Lamp fixtures and every interactive / animated object: gates, barricades, supply containers, stations, turrets, gas jets, the access module.
// Static parts are merged into one mesh per area; moving parts are single meshes. Everything shares two lit materials in which a vertex can be
// lit normally or be an emissive bulb whose colour is multiplied by a CHANNEL (uCh[i], rewritten every frame from lamp.level, door state ...).
import { THREE, RNG, patchMaterial, uniforms, clamp, lerp, damp, smooth, TAU } from './shared.js';

const N_CH = 110; // channels per level; 0 = not emissive
const _col = new THREE.Color();
const C = hex => { _col.set(hex); return [_col.r, _col.g, _col.b]; };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ------------------------------------------------------------------ geometry kit
class Buf {
  constructor(cap = 6000) { this.n = 0; this.cap = cap; this.p = new Float32Array(cap * 3); this.nn = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3); this.s = new Float32Array(cap * 4); }
  grow() { this.cap *= 2; for (const k of ['p', 'nn', 'c', 's']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; } }
  geometry() {
    const g = new THREE.BufferGeometry(), at = (k, name, sz) => g.setAttribute(name, new THREE.BufferAttribute(this[k].slice(0, this.n * sz), sz));
    at('p', 'position', 3); at('nn', 'normal', 3); at('c', 'color', 3); at('s', 'aS', 4); g.computeBoundingSphere(); this.n = 0; return g;
  }
}
let B = new Buf(60000);        // buffer being filled
const PART = new Buf(12000);   // scratch buffer for moving parts
let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; const stack = [];
/** local frame: translate, then rotate by Ry * Rx * Rz */
const push = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) => {
  stack.push(M); const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz), m = M, o = new Array(12);
  const r = [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, cx * sz, cx * cz, -sx, -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx];
  for (let i = 0; i < 3; i++) { const a = m[i * 4], b = m[i * 4 + 1], c = m[i * 4 + 2]; for (let j = 0; j < 3; j++) o[i * 4 + j] = (a * r[j] + b * r[3 + j] + c * r[6 + j]) * s; o[i * 4 + 3] = a * x + b * y + c * z + m[i * 4 + 3]; }
  M = o;
};
const pop = () => { M = stack.pop(); };
const at = (x, y, z, ry, rx, rz, fn) => { push(x, y, z, ry, rx, rz); fn(); pop(); };

let EM = 0, FL = 0, KIND = 0, RUST = .3, GROUND = 0; // emissive channel, flash/scorch channel, emissive kind (0 bulb, 1 embers, 2 screen), rust 0..1, y of the ground (for the dirt gradient)
/** everything built inside fn glows with channel ch */
const em = (ch, fn, kind = 0) => { const a = EM, k = KIND; EM = ch; KIND = kind; fn(); EM = a; KIND = k; };
const V = new Float64Array(48);
const vtx = (i, x, y, z, nx, ny, nz) => {
  const o = i * 6, m = M; V[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; V[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; V[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
  const a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[4] * nx + m[5] * ny + m[6] * nz, c = m[8] * nx + m[9] * ny + m[10] * nz, l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
  V[o + 3] = a * l; V[o + 4] = b * l; V[o + 5] = c * l;
};
/** triangle from temp vertices; winding follows the normals */
const tri = (a, b, c, col, ro) => {
  if (B.n + 3 > B.cap) B.grow(); const A = a * 6, D = b * 6, E = c * 6;
  const ux = V[D] - V[A], uy = V[D + 1] - V[A + 1], uz = V[D + 2] - V[A + 2], vx = V[E] - V[A], vy = V[E + 1] - V[A + 1], vz = V[E + 2] - V[A + 2];
  const flip = (uy * vz - uz * vy) * (V[A + 3] + V[D + 3] + V[E + 3]) + (uz * vx - ux * vz) * (V[A + 4] + V[D + 4] + V[E + 4]) + (ux * vy - uy * vx) * (V[A + 5] + V[D + 5] + V[E + 5]) < 0;
  for (let i = 0; i < 3; i++) {
    const o = i === 0 ? A : (i === 1) !== flip ? D : E, n = B.n++, n3 = n * 3, n4 = n * 4, ny = V[o + 4], h = clamp((V[o + 1] - GROUND) * 1.8, 0, 1), k = EM ? 1 : (ny > .5 ? 1.12 : ny < -.4 ? .6 : 1) * (.66 + .34 * h);
    for (let j = 0; j < 3; j++) { B.p[n3 + j] = V[o + j]; B.nn[n3 + j] = V[o + 3 + j]; B.c[n3 + j] = col[j] * k; }
    B.s[n4] = EM; B.s[n4 + 1] = FL; B.s[n4 + 2] = ro; B.s[n4 + 3] = EM ? KIND : RUST;
  }
};
const quad = (col, ro) => { tri(0, 1, 2, col, ro); tri(0, 2, 3, col, ro); };
const edge = col => { const l = (col[0] + col[1] + col[2]) / 3; return mix(mul(col, 1.6), [l * 1.9 + .05, l * 1.9 + .05, l * 1.95 + .05], .55); };
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], _p = [0, 0, 0], _n = [0, 0, 0];
/** box with worn chamfers. y = BOTTOM. o: {r:[rx,ry,rz] about the centre, c: chamfer, tx,tz: top scale, sx,sz: top shift, ro} */
const box = (w, h, d, x, y, z, col, o = {}) => {
  const H = [w / 2, h / 2, d / 2], c = Math.min(o.c ?? (Math.min(w, h, d) > .11 ? .028 : 0), w * .3, h * .3, d * .3), r = o.r, ro = o.ro ?? .8, tx = o.tx ?? 1, tz = o.tz ?? 1, sx = o.sx || 0, sz = o.sz || 0, ed = EM ? col : edge(col);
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
const lathe = (prof, seg, x, y, z, col, o = {}) => {
  push(x, y, z, o.ry || 0, o.ax === 'z' ? Math.PI / 2 : o.rx || 0, o.ax === 'x' ? -Math.PI / 2 : o.rz || 0); const ro = o.ro ?? .8, inn = o.inside ? -1 : 1, ph = o.ph ?? .5;
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, y0] = prof[i], [r1, y1, cc] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-5) continue; const nr = (y1 - y0) / l * inn, ny = -(r1 - r0) / l * inn;
    for (let k = 0; k < seg; k++) {
      const a = (k + ph) / seg * TAU, b = (k + 1 + ph) / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      vtx(0, ca * r0, y0, sa * r0, ca * nr, ny, sa * nr); vtx(1, cb * r0, y0, sb * r0, cb * nr, ny, sb * nr); vtx(2, cb * r1, y1, sb * r1, cb * nr, ny, sb * nr); vtx(3, ca * r1, y1, sa * r1, ca * nr, ny, sa * nr);
      if (r0 > 1e-4) tri(0, 1, 2, cc || col, ro); if (r1 > 1e-4) tri(0, 2, 3, cc || col, ro);
    }
  } pop();
};
/** capped cylinder with worn rim; (x,y,z) = its base */
const cyl = (r0, r1, h, seg, x, y, z, col, o = {}) => { const c = r1 > .06 ? .022 : 0, e = EM ? col : edge(col); lathe([[0, 0], [r0, 0], [r1, h - c], [r1 - c, h, e], [0, h]], seg, x, y, z, col, o); };
const _A = [0, 0, 0];
/** tube along points, radius number or f(t) */
const tube = (pts, rad, seg, col, ro = .8) => {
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
const hose = (pts, rad, col, seg = 5, st = 4) => {
  const out = [], n = pts.length; for (let i = 0; i < n - 1; i++) { const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)]; for (let k = 0; k < st; k++) { const t = k / st, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } }
  out.push(pts[n - 1]); tube(out, rad, seg, col);
};
/** square bar from a to b */
const beam = (a, b, w, h, col, o = {}) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz); push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz), -Math.asin(dy / l), o.roll || 0); box(w, h, l, 0, -h / 2, 0, col, o); pop(); };
/** steel I-beam from a to b */
const ibeam = (a, b, s, col, roll = 0) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz); push((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.atan2(dx, dz), -Math.asin(dy / l), roll); const e = edge(col); box(s, s * .24, l, 0, s * .3, 0, mix(col, e, .4)); box(s, s * .24, l, 0, -s * .54, 0, col); box(s * .28, s * .7, l, 0, -s * .35, 0, mul(col, .6)); pop(); };
/** convex side profile [[z,y],...] extruded along x, centred at x */
const prism = (prof, len, x, y, z, col, o = {}) => {
  const n = prof.length, e = edge(col), ro = o.ro ?? .85; push(x, y, z, o.ry || 0, o.rx || 0, o.rz || 0); let cz = 0, cy = 0; for (const p of prof) { cz += p[0] / n; cy += p[1] / n; }
  for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n]; let nz = b[1] - a[1], ny = a[0] - b[0]; if (nz * ((a[0] + b[0]) / 2 - cz) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nz = -nz; ny = -ny; } const L = len / 2; vtx(0, -L, a[1], a[0], 0, ny, nz); vtx(1, L, a[1], a[0], 0, ny, nz); vtx(2, L, b[1], b[0], 0, ny, nz); vtx(3, -L, b[1], b[0], 0, ny, nz); quad(b[2] ? e : col, ro); }
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = prof[i], b = prof[(i + 1) % n], X = s * len / 2; vtx(0, X, cy, cz, s, 0, 0); vtx(1, X, a[1], a[0], s, 0, 0); vtx(2, X, b[1], b[0], s, 0, 0); tri(0, 1, 2, col, ro); }
  pop();
};
const BAS = { '+z': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], '+x': [[0, 0, -1], [0, 1, 0], [1, 0, 0]], '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], '+y': [[1, 0, 0], [0, 0, -1], [0, 1, 0]] };
/** flat convex polygon painted on a surface: pts in the plane of the face, (x,y,z) a point on it, o.l = layer, o.a = angle */
const poly = (pts, x, y, z, face, col, o = {}) => {
  const [U, W, N] = BAS[face], f = .012 + (o.l || 0) * .007, ca = Math.cos(o.a || 0), sa = Math.sin(o.a || 0);
  const pv = (i, p) => { const u = p[0] * ca - p[1] * sa, v = p[0] * sa + p[1] * ca; vtx(i, x + U[0] * u + W[0] * v + N[0] * f, y + U[1] * u + W[1] * v + N[1] * f, z + U[2] * u + W[2] * v + N[2] * f, N[0], N[1], N[2]); };
  for (let i = 1; i < pts.length - 1; i++) { pv(0, pts[0]); pv(1, pts[i]); pv(2, pts[i + 1]); tri(0, 1, 2, col, o.ro ?? .88); }
};
const dec = (w, h, x, y, z, face, col, o) => poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, z, face, col, o);
const disc = (r, x, y, z, face, col, o = {}, seg = 9) => { const p = []; for (let i = 0; i < seg; i++) { const a = (i + .5) / seg * TAU, k = o.rg ? 1 + (o.rg.next() - .5) * .6 : 1; p.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); } poly(p, x, y, z, face, col, o); };
/** diagonal hazard stripes, w x h centred at x,y,z; s = stripe width */
const stripes = (w, h, x, y, z, face, o = {}) => {
  dec(w, h, x, y, z, face, P.hazK, o); const s = o.s ?? .13, W = w / 2, sl = Math.min(h, 1) * .9;
  for (let u = -W - sl; u < W; u += s * 2) { // a slanted quad clipped at both ends
    const q = [[u, -h / 2], [u + s, -h / 2], [u + s + sl, h / 2], [u + sl, h / 2]]; let p = q;
    for (const sg of [1, -1]) { const out = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = W - sg * a[0], db = W - sg * b[0]; if (da >= 0) out.push(a); if (da * db < 0) { const t = da / (da - db); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } } p = out; }
    if (p.length > 2) poly(p, x, y, z, face, P.hazY, { ...o, l: (o.l || 0) + 1 });
  }
};
const FONT = { A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', K: '55655', L: '44447', M: '57755', N: '9db99', O: '75557', P: '65644', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', X: '55255', Y: '55222', Z: '71247', 0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71111', 8: '75757', 9: '75717', '-': '00700', '>': '42124', '!': '22202' };
/** 3 x 5 stencil letters of height h, centred; rows are hex bit patterns, N is 4 columns wide */
const text = (str, h, x, y, z, face, col, o = {}) => {
  const u = h / 5, U = BAS[face][0], wide = ch => ch === 'N' ? 4 : 3; let W = -1, left = 0; for (const ch of str) W += wide(ch) + 1;
  for (const ch of str) {
    const f = FONT[ch], n = wide(ch);
    for (let r = 0; f && r < 5; r++) for (let b = parseInt(f[r], 16), c = 0, e; c < n; c = e + 1) {
      for (e = c; e < n && b >> (n - 1 - e) & 1;) e++;
      const q = (left + (c + e) / 2 - W / 2) * u; if (e > c) dec((e - c) * u, u * 1.02, x + U[0] * q, y + h / 2 - (r + .5) * u, z + U[2] * q, face, col, o);
    }
    left += n + 1;
  }
};

// ------------------------------------------------------------------ palette and materials
let P = null;
const palette = def => {
  const metal = C(def.metal), t = (hex, k = .22) => mix(C(hex), metal, k);
  return {
    def, steel: t(0x858d94), dark: t(0x4a5159), black: C(0x24272b), rubber: C(0x2a2b2e), conc: mix(C(0x85867f), C(def.concrete), .4), concD: mix(C(0x5f6060), C(def.concrete), .4), accent: mix(C(def.accent), C(0x77736a), .25), accent2: mix(C(def.accent2), C(0x77736a), .25),
    hazY: t(0xb08a34, .1), hazK: C(0x25262a), ochre: t(0x9a7838), sand: t(0xa39878, .1), olive: t(0x6c7456), white: t(0xb4b0a4, .1), rust: C(0x7a4a32), red: t(0x8e4234, .1), blue: t(0x506a80), copper: C(0xa0683c), ceramic: C(0xa08c78), ink: C(0x1c1d20), grate: C(0x33373c),
    lamp: C(def.lamp), cold: C(def.cold), warnA: [2.6, 1.15, .22], warnR: [2.5, .3, .13], okG: [.75, 1.5, .62],
  };
};
/** colour of a lit lens under a lamp colour: nearly white-hot, tinted */
const hot = (c, k = 2.6, w = .3) => mul(mix(c, [1, .93, .82], w), k);

const NOISE = `float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
  float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0.,1.); return mix(mix(mix(h31(i),h31(i+e.yxx),f.x),mix(h31(i+e.xyx),h31(i+e.yyx),f.x),f.y),mix(mix(h31(i+e.xxy),h31(i+e.yxy),f.x),mix(h31(i+e.xyy),h31(i+e.yyy),f.x),f.y),f.z); }`;
const litMaterial = (u, cutaway) => {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .12 }), { cutaway }), prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = sh => {
    prev(sh); sh.uniforms.uCh = u.uCh; sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aS; uniform vec3 uCh[${N_CH}]; varying vec3 vE,vF,vO; varying vec2 vS;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vO=position; vS=aS.zw; vE=aS.x>.5?uCh[int(aS.x+.5)]:vec3(-1.); vF=aS.y>.5?uCh[int(aS.y+.5)]:vec3(0.);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vE,vF,vO; varying vec2 vS; uniform float uTime; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 emC=diffuseColor.rgb; float isE=step(-.5,vE.x);
        if(isE<.5){ float n=n3(vO*2.7), m=n3(vO*9.), s=n3(vO*vec3(10.,1.3,10.)); diffuseColor.rgb*=.72+.34*n+.26*m; diffuseColor.rgb*=1.-.3*smoothstep(.55,.85,s);
          float r=smoothstep(.66-.42*vS.y,.78-.42*vS.y,n*.55+m*.25+s*.2)*step(.02,vS.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.078,.036)*(.55+.9*m),r*.75);
          diffuseColor.rgb*=mix(1.,.1+.12*m,clamp(vF.g*1.6-n*.7,0.,1.)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=vS.x;')
      .replace('#include <opaque_fragment>', `if(isE>.5&&gl_FrontFacing){ vec3 e=emC*vE;
          if(vS.y>1.5) e*=.3+1.1*step(.35,n3(vec3(floor(vO.xz*16.),floor(vO.y*17.+uTime*1.5))))*step(.3,fract(vO.y*17.+uTime*1.5));
          else if(vS.y>.5) e*=.25+1.6*smoothstep(.3,.8,n3(vO*8.+vec3(0.,-uTime*.7,uTime*.3))*.65+n3(vO*19.-uTime*.5)*.35);
          outgoingLight=e; }
        outgoingLight=mix(outgoingLight,vec3(2.2),clamp(vF.r,0.,1.)*(1.-isE));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'gear' + key; return mat;
};
const makeMats = () => {
  const u = { uCh: { value: new Float32Array(N_CH * 3) } };
  return {
    u, prop: litMaterial(u, 1.25), gate: litMaterial(u, true), flash: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, .8), side: THREE.DoubleSide }),
    glint: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uCh: u.uCh, uPlayer: uniforms.uPlayer, uCutV: uniforms.uCutV },
      vertexShader: `attribute vec4 aS; attribute vec3 color; uniform vec3 uCh[${N_CH}]; uniform vec3 uCutV; varying vec3 vC; varying vec2 vU; void main(){ vC=color*uCh[int(aS.w+.5)]; vU=aS.xy; vec3 r=vec3(.70710678,0.,-.70710678), up=cross(uCutV,r); gl_Position=projectionMatrix*viewMatrix*vec4((modelMatrix*vec4(position,1.)).xyz+uCutV*.3+(r*aS.x+up*aS.y)*aS.z,1.); }`,
      fragmentShader: `varying vec3 vC; varying vec2 vU; void main(){ float g=max(0.,1.-length(vU)); gl_FragColor=vec4(vC*(g*g*g*.34+g*.03),1.); }`,
    }),
  };
};

// ------------------------------------------------------------------ props. (p, rg, X): local frame of the prop, front = +z. X = channel allocator of the level
const D = {};
const bolts = (n, w, x, y, z, face, r = .045) => { const [U, , N] = BAS[face]; for (let i = 0; i < n; i++) { const q = n > 1 ? (i / (n - 1) - .5) * w : 0; box(N[0] ? .03 : r, r, N[2] ? .03 : r, x + U[0] * q + N[0] * .012, y - r / 2, z + U[2] * q + N[2] * .012, P.steel, { c: 0 }); } };
/** street lamp head, origin = centre of the light, arm side = -z. The glass hangs below the hood, so it is seen from every side */
const lampHead = (ch, col, w = .26, len = .5, dead = false) => {
  box(w * 1.3, .08, len + .16, 0, .13, -.04, P.dark, { c: .03, tx: .8, tz: .88 }); box(w * .5, .07, len * .75, 0, .2, -.06, P.steel);
  const g = () => box(w, .21, len, 0, -.08, 0, dead ? C(0x2c3036) : col, { c: .035, ro: .4 }); dead ? g() : em(ch, g);
  box(w * 1.12, .22, .05, 0, -.09, -len / 2 - .015, P.dark, { c: 0 }); box(w * 1.12, .03, len + .04, 0, -.1, .01, P.dark, { c: 0 }); if (len > .4) box(w * 1.12, .035, len + .03, 0, .0, .01, P.dark, { c: 0 });
};
D.streetlight = (p, rg, X) => {
  const [ch, lc, raw] = X.lamp(p, .5), k = rg.range(-.2, .2), b = rg.range(.02, .1); GROUND = 0;
  at(0, 0, 0, (p.aim ?? p.rot) - p.rot, 0, 0, () => {
    cyl(.27, .24, .12, 8, 0, 0, 0, P.conc); box(.32, .62, .3, 0, .1, 0, P.dark, { c: .04 }); box(.2, .34, .03, 0, .26, .15, P.steel); box(.03, .34, .18, .165, .26, 0, P.steel); em(X.steady, () => box(.05, .05, .02, .05, .5, .168, P.warnA)); stripes(.31, .1, 0, .16, .15, '+z', { s: .07 }); stripes(.29, .1, .16, .16, 0, '+x', { s: .07 });
    const pts = [[0, .7, 0], [0, 1.5, -b], [k, 2.2, -b * 1.6], [k * .9, 2.62, -b * .3], [k * .55, 2.9, .2], [k * .2, 2.97, .5]]; tube(pts, t => lerp(.095, .055, t), 6, P.steel); cyl(.12, .11, .12, 6, 0, .7, 0, P.dark);
    at(k * .5, 1.86, -b * 1.3, 0, 0, -k * 1.4, () => { box(.24, .13, .22, 0, -.06, 0, P.ochre); }); beam([0, 1.5, -b], [k * .7, 2.62, .16], .035, .035, P.dark);
    at(k * .7, 2.72, -.02, 0, -.5 + rg.range(-.2, .2), rg.range(-.3, .3), () => { box(.42, .035, .36, 0, 0, -.2, P.blue); dec(.36, .3, 0, .035, -.2, '+y', P.ink); dec(.02, .3, 0, .035, -.2, '+y', P.steel, { l: 1 }); });
    at(0, 2.75, .8, 0, .05, rg.range(-.12, .12), () => lampHead(ch, lc)); hose([[k * .8, 2.6, .02], [k + .12, 2.3, .1], [k * .3 + .06, 1.95, .1], [.03, 1.5, .08]], .018, P.rubber, 4);
    box(.16, .2, .1, 0, 1.1, .12, P.dark); X.glint(0, 2.72, .82, .5, mul(raw, 1.9), ch);
  });
};
/** one floodlight: housing with bezel, bulging lens and a glowing slot behind the bezel (visible from the back). s = lens width, looks along +z */
const flood = (s, ch, col, dead) => {
  box(s * .8, s * .74, .1, 0, -s * .37, -.17, P.dark); for (let i = -1; i < 2; i++) box(s * .84, .035, .14, 0, i * s * .24 - .015, -.17, P.black, { c: 0 });
  box(s, s * .92, .13, 0, -s * .46, -.075, P.ochre, { c: .025 }); const g = () => { box(s * .98, s * .9, .035, 0, -s * .45, .005, col, { c: 0 }); lathe([[s * .4, 0], [s * .3, .045], [0, .06]], 8, 0, 0, .055, col, { ax: 'z' }); };
  for (const q of [-1, 1]) { box(s * 1.06, .045, .06, 0, q * s * .48 - .022, .05, P.dark, { c: 0 }); box(.045, s * .98, .06, q * s * .5, -s * .49, .05, P.dark, { c: 0 }); }
  box(s * 1.08, .03, .17, 0, s * .5, .13, P.dark, { c: 0, r: [.25, 0, 0] }); if (dead) { box(s * .9, s * .8, .03, 0, -s * .4, .02, P.ink, { c: 0 }); } else em(ch, () => { g(); box(s * .3, .03, .02, 0, s * .12 - .015, -.225, mul(col, .45), { c: 0 }); for (const q of [-1, 1]) box(.02, s * .7, .035, q * s * .51, -s * .35, -.005, mul(col, .7), { c: 0 }); });
};
D.floodlight = (p, rg, X) => {
  const [ch, lc, raw] = X.lamp(p), trailer = p.seed % 2 === 0; GROUND = 0;
  at(0, 0, 0, (p.aim ?? p.rot) - p.rot, 0, 0, () => {
    if (trailer) {
      box(.6, .3, .62, 0, .16, -.05, P.ochre, { c: .04 }); box(.5, .05, .5, 0, .46, -.05, P.dark); for (const s of [-1, 1]) { lathe([[0, 0], [.15, 0], [.17, .03], [.17, .08], [.15, .11], [.07, .11, P.steel], [0, .12, P.steel]], 9, s * .29 - (s < 0 ? .11 : 0), .17, -.08, P.rubber, { ax: 'x' }); box(.05, .22, .05, s * .24, 0, .3, P.steel, { c: 0 }); box(.12, .03, .12, s * .24, 0, .3, P.dark, { c: 0 }); }
      for (let i = 0; i < 4; i++) box(.4, .025, .02, 0, .22 + i * .055, .265, P.ink, { c: 0 }); em(X.steady, () => box(.06, .05, .03, .2, .5, .18, P.warnA)); box(.13, 1.1, .13, 0, .48, -.05, P.steel); box(.08, .5, .08, 0, 1.5, -.05, P.dark); hose([[.1, .5, -.1], [.2, .9, -.06], [.05, 1.4, -.06], [.12, 1.7, -.03]], .022, P.rubber, 4);
    } else {
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .5, x = Math.sin(a) * .38, z = Math.cos(a) * .38; beam([0, 1.15, 0], [x, .03, z], .065, .065, P.ochre); box(.13, .035, .13, x, 0, z, P.dark, { c: 0 }); beam([0, .5, 0], [x * .62, .46, z * .62], .035, .035, P.steel); }
      cyl(.09, .09, .16, 8, 0, 1.08, 0, P.dark); cyl(.05, .05, .75, 6, 0, 1.1, 0, P.steel); cyl(.045, .045, .75, 6, 0, .42, 0, P.steel); box(.24, .24, .18, -.12, 0, -.14, P.dark, { r: [0, .4, 0] }); em(X.steady, () => box(.05, .04, .02, -.09, .24, -.12, P.okG)); hose([[-.1, .2, -.1], [.02, .5, .1], [.05, 1, -.08], [.08, 1.6, -.06]], .022, P.rubber, 4);
    }
    box(.86, .06, .06, 0, 1.63, -.07, P.dark); box(.7, .05, .05, 0, 2.0, -.07, P.dark); beam([0, 1.4, -.05], [.34, 1.64, -.07], .04, .04, P.steel); beam([0, 1.4, -.05], [-.34, 1.64, -.07], .04, .04, P.steel); const bad = trailer ? rg.int(0, 5) : 9;
    for (let i = 0; i < 4; i++) { const x = i & 1 ? .2 : -.2, y = i & 2 ? 2.06 : 1.67; at(x, y, .13, x * .5, .24 + (i & 2 ? 0 : .08) + rg.range(-.05, .05), 0, () => flood(.36, ch, lc, bad === i)); if (bad !== i) X.glint(x, y, .22, .34, mul(raw, 1.7), ch); }
  });
};
D.firebarrel = (p, rg, X) => {
  const [ch] = X.lamp(p, 0), H = .74, R = .3, em1 = [2.3, .62, .08], em2 = [1.5, .27, .03]; GROUND = 0; const r0 = RUST; RUST = .75;
  const col = rg.pick([P.accent, P.blue, P.rust, P.dark]); disc(.36, 0, 0, 0, '+y', mix(P.ink, P.concD, .2), { rg });
  lathe([[R - .01, 0], [R, .03], [R - .01, .22], [R + .025, .24], [R + .025, .27], [R - .01, .29], [R - .01, .47], [R + .025, .49], [R + .025, .52], [R - .01, .54], [R - .01, H - .05], [R + .03, H - .03], [R + .03, H, edge(col)], [R - .035, H, edge(col)]], 12, 0, .02, 0, col); lathe([[R - .035, H], [R - .05, .5]], 12, 0, .02, 0, P.ink, { inside: 1 }); RUST = r0;
  em(ch, () => { lathe([[R - .04, .56], [.16, .62], [0, .66]], 10, 0, 0, 0, em1); }, 1);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) { const a = (i + (j & 1) * .5) / 9 * TAU, y = [.13, .38, .61][j]; if (rg.chance(.12)) continue; at(0, y, 0, a, 0, 0, () => em(ch, () => { box(.085, j ? .085 : .12, .012, 0, -.04, R - .004, j === 2 ? em1 : em2, { c: 0 }); })); }
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + rg.next(), x = Math.sin(a) * .15, z = Math.cos(a) * .15; beam([-x * .6, .5, -z * .6], [x * 1.5, rg.range(.88, 1.02), z * 1.5], .06, .045, i & 1 ? P.ink : C(0x4a3626)); }
  em(ch, () => { for (let i = 0; i < 3; i++) { const a = i * 2.2 + .4; box(.07, .05, .05, Math.sin(a) * .13, .68, Math.cos(a) * .13, em1, { r: [.4, a, .3] }); } }, 1); X.glint(0, .72, 0, .42, [1, .4, .08], ch);
};
D.generator = (p, rg, X) => {
  const burning = X.has(p), run = burning ? X.lamp(p, 0)[0] : X.hum, c = burning ? P.dark : rg.pick([P.ochre, P.olive, P.accent2]); GROUND = 0; if (burning) FL = X.ch(0, .75, 0);
  for (const s of [-1, 1]) { box(1.86, .1, .16, 0, 0, s * .4, P.dark); box(.14, .16, .2, s * .7, 0, s * .4, P.steel, { c: 0 }); } box(1.8, .06, 1, 0, .1, 0, P.black);
  box(.8, .6, .84, -.46, .15, 0, c, { c: .05 }); box(.7, .08, .74, -.46, .75, 0, P.dark); for (const [f, x, z] of [['+z', -.46, .42], ['-z', -.46, -.42]]) { dec(.62, .4, x, .45, z, f, P.ink); em(run, () => { for (let i = 0; i < 4; i++) dec(.54, .03, x, .32 + i * .09, z, f, burning ? [2.4, .7, .1] : [.9, .3, .06], { l: 1 }); }, burning ? 1 : 0); for (let i = 0; i < 5; i++) dec(.035, .4, x - .26 + i * .13, .45, z, f, P.steel, { l: 2 }); }
  lathe([[.27, 0], [.27, .05], [.24, .05], [.24, .01], [0, .01]], 12, -.86, .48, 0, P.dark, { rz: Math.PI / 2 }); lathe([[.32, 0], [.32, .06, edge(c)], [.27, .06], [.27, 0], [0, 0]], 12, -.87, .46, 0, P.dark, { rz: Math.PI / 2 }); for (let i = 0; i < 5; i++) box(.02, .52, .03, -.94, .2, -.2 + i * .1, P.steel, { c: 0 });
  box(.42, .46, .7, .18, .15, 0, P.dark, { c: .04 }); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) box(.09, .2, .16, .05 + i * .13, .56, s * .17, P.steel, { r: [s * .5, 0, 0] }); lathe([[.23, 0], [.25, .04], [.25, .42], [.23, .46, edge(P.steel)], [0, .46]], 12, .4, .4, 0, P.steel, { ax: 'x' }); for (let i = 0; i < 3; i++) lathe([[.25, 0], [.275, .01], [.275, .04], [.25, .05]], 12, .46 + i * .13, .4, 0, P.dark, { ax: 'x' });
  tube([[-.2, .8, -.22], [-.2, .98, -.22], [-.2, 1.02, -.2]], .06, 7, P.rust); at(-.2, 1.0, -.22, 0, 0, -.6, () => cyl(.075, .06, .14, 7, 0, 0, 0, P.black)); lathe([[0, 0], [.13, .02], [.13, .4], [0, .42]], 9, -.8, .92, .2, P.red, { ax: 'x' }); box(.06, .12, .3, -.7, .8, .2, P.dark, { c: 0 }); box(.06, .12, .3, -.48, .8, .2, P.dark, { c: 0 });
  box(.3, .62, .24, .72, .3, .34, P.sand, { c: .03 }); box(.24, .2, .03, .72, .66, .465, P.ink, { c: 0 }); em(run, () => { dec(.07, .07, .66, .78, .48, '+z', P.okG); dec(.07, .07, .78, .78, .48, '+z', P.warnA); }); em(X.blink, () => { cyl(.06, .05, .1, 7, .72, .95, .34, P.warnA); }); X.glint(.72, 1, .34, .3, [1, .45, .1], X.blink); cyl(.075, .075, .03, 7, .72, .92, .34, P.dark);
  hose([[.72, .4, .46], [.5, .1, .52], [.1, .05, .53], [-.3, .04, .5]], .035, P.rubber); hose([[.8, .4, -.05], [.88, .15, -.2], [.7, .04, -.45]], .035, P.rubber); beam([.88, .15, -.45], [.88, .78, -.45], .05, .05, P.steel); beam([-.9, .72, -.45], [.88, .78, -.45], .05, .05, P.steel); FL = 0;
};
D.transformer = (p, rg, X) => {
  const [ch, , lc] = X.lamp(p, .4), l3 = (lc[0] + lc[1] + lc[2]) / 3, sat = lc.map(v => Math.max(.02, l3 + (v - l3) * 1.3)), blue = mul(sat, 2.1); GROUND = 0;
  box(1.5, .12, 1.08, 0, 0, 0, P.conc, { c: .035 }); box(1.02, .92, .5, 0, .12, -.22, P.dark, { c: .04 }); box(1.1, .09, 1.0, 0, 1.0, -.01, P.steel, { c: .03 });
  for (const s of [-1, 1]) { box(.09, .9, .1, s * .5, .12, .43, P.steel); for (let i = 0; i < 5; i++) box(.15, .66, .06, s * .63, .24, -.38 + i * .16, i === 3 && s > 0 ? P.rust : P.steel, { r: [0, i === 3 && s > 0 ? .35 : 0, 0], c: 0 }); for (const y of [.26, .8]) box(.06, .06, .82, s * .63, y, -.06, P.dark, { c: 0 }); }
  em(ch, () => { dec(.9, .8, 0, .57, .032, '+z', mul(blue, .55)); });
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .31; cyl(.05, .05, .84, 6, x, .14, .24, P.black); for (let j = 0; j < 5; j++) { const y = .2 + j * .145; lathe([[.05, 0], [.14, .008], [.14, .085, edge(P.copper)], [.05, .095]], 10, x, y, .24, i === 1 && j > 2 ? P.ink : P.copper); } em(ch, () => cyl(.105, .105, .7, 8, x, .2, .24, blue, { c: 0 })); }
  for (let i = 0; i < 3; i++) { const x = (i - 1) * .34, bad = i === (p.seed % 2 ? 0 : 2); at(x, 1.08, -.12, 0, bad ? .3 : 0, bad ? .5 * Math.sign(x) : 0, () => { cyl(.12, .11, .06, 9, 0, 0, 0, P.dark); const n = bad ? 2 : 3; for (let j = 0; j < n; j++) lathe([[.05, 0], [.115, .02], [.09, .07], [.05, .08]], 9, 0, .06 + j * .085, 0, P.ceramic); cyl(.04, .035, .08, 6, 0, .06 + n * .085, 0, P.steel); em(ch, () => box(.1, .05, .1, 0, .13 + n * .085, 0, blue, { c: .02 })); if (!bad) X.glint(0, .16 + n * .085, 0, .34, mul(sat, 1.8), ch); }); }
  hose([[-.34, 1.45, -.12], [-.2, 1.3, .1], [0, 1.44, -.12]], .02, P.rubber, 4); hose([[.4, 1.2, .1], [.62, 1.0, .5], [.66, .4, .54], [.6, .04, .5]], .028, P.rubber); em(ch, () => box(.05, .05, .05, .6, .03, .52, blue));
  at(-.33, .1, .5, .5, -.18, .06, () => { box(.42, .62, .035, 0, 0, 0, P.ochre); poly([[-.15, -.1], [.15, -.1], [0, .17]], 0, .36, .018, '+z', P.hazK); poly([[-.09, -.065], [.09, -.065], [0, .1]], 0, .36, .018, '+z', P.hazY, { l: 1 }); dec(.03, .1, 0, .35, .018, '+z', P.hazK, { l: 2 }); }); dec(.4, .3, .1, 1.09, .25, '+y', P.ink); X.glint(0, .6, .4, .7, mul(sat, 1.2), ch);
};
D.pipes = (p, rg) => {
  GROUND = 0; const W = 1.3, c1 = rg.pick([P.accent, P.ochre, P.accent2]), flange = (x, y, z, r, c = P.dark) => cyl(r + .05, r + .05, .09, 10, x - .045, y, z, c, { ax: 'x' });
  for (const s of [-1, 1]) { const x = s * .74; box(.18, .1, .96, x, 0, 0, P.conc); for (const z of [-.42, .42]) box(.1, .5, .07, x, .1, z, P.dark, { c: 0 }); box(.13, .08, .96, x, .3, 0, P.steel); }
  const run = (z, y, r, c, down) => { const L = down ? W - r - .14 : W - .1; cyl(r, r, L * 2, 10, -L, y, z, c, { ax: 'x', c: 0 }); if (down) for (const s of [-1, 1]) { tube([[s * L, y, z], [s * (L + r * .5), y - .01, z], [s * (L + r * .92), y - r * .4, z], [s * (L + r), y - r, z], [s * (L + r), 0, z]], r, 10, c); cyl(r + .05, r + .05, .07, 10, s * (L + r), .02, z, P.dark); } else for (const s of [-1, 1]) flange(s * L, y, z, r); for (const x of [-.36, .36]) flange(x + rg.range(-.05, .05), y, z, r); };
  run(-.26, .58, .19, P.steel, true); run(.2, .52, .135, c1, true); run(.42, .24, .07, P.rust, false);
  const wheel = (x, y, z, r, face) => { const o = face ? { ax: 'z' } : {}; lathe([[r - .035, 0], [r, .02], [r, .045, edge(P.red)], [r - .035, .06], [r - .035, 0]], 10, x, y, z, P.red, o); at(x, y, z, 0, face ? Math.PI / 2 : 0, 0, () => { for (let i = 0; i < 2; i++) box(r * 1.8, .03, .035, 0, .015, 0, P.red, { r: [0, i * Math.PI / 2 + .4, 0], c: 0 }); }); };
  box(.26, .3, .3, .02, .42, .2, P.dark, { c: .05 }); cyl(.035, .035, .16, 6, .02, .72, .2, P.steel); wheel(.02, .8, .2, .15); box(.22, .22, .16, -.62, .43, .24, P.dark); cyl(.03, .03, .14, 6, -.62, .54, .3, P.steel, { ax: 'z' }); wheel(-.62, .54, .42, .11, 1);
  cyl(.08, .08, .05, 9, .5, .6, .28, P.white, { ax: 'z' }); disc(.06, .5, .6, .33, '+z', P.ink); dec(.015, .07, .51, .61, .33, '+z', P.red, { l: 1, a: .6 }); stripes(.34, .14, .5, .7, -.26, '+y', { s: .08 }); for (const x of [-.85, .1, .85]) box(.07, .02, .38, x, .765, -.26, P.white, { c: 0 }); hose([[.3, .3, .42], [.5, .12, .46], [.9, .05, .42]], .03, P.rubber);
};
D.supply = (p, rg, X) => {
  const st = X.ch(1, 1, 1), inn = X.ch(), c = P.sand, amb = [2.5, 1.15, .24]; GROUND = 0; const r0 = RUST; RUST *= .6;
  for (const x of [-.55, .55]) box(.26, .08, .94, x, 0, 0, P.dark); box(1.5, .4, .9, 0, .07, 0, c, { c: .04 }); for (const s of [-1, 1]) { box(1.5, .26, .09, 0, .44, s * .405, c); box(.09, .26, .9, s * .705, .44, 0, c); }
  dec(1.32, .72, 0, .46, 0, '+y', P.ink);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { box(.17, .2, .17, x * .725, .04, z * .425, P.dark, { c: .04 }); box(.17, .18, .17, x * .725, .54, z * .425, P.dark, { c: .04 }); box(.1, .4, .1, x * .73, .2, z * .43, P.steel); }
  for (const z of [-1, 1]) { box(.62, .3, .05, 0, .13, z * .455, P.accent, { c: .015 }); const f = z > 0 ? '+z' : '-z'; poly([[-.13, .02], [.13, .02], [0, -.12]], 0, .31, z * .48, f, P.white); dec(.1, .1, 0, .36, z * .48, f, P.white); dec(.32, .03, 0, .17, z * .48, f, P.white); for (const x of [-.48, .48]) { box(.07, .24, .04, x, .15, z * .46, P.dark, { c: 0 }); box(.13, .11, .07, x, .56, z * .47, P.steel); } em(st, () => box(.66, .055, .03, 0, .6, z * .455, amb, { c: 0 })); }
  for (const x of [-1, 1]) { em(st, () => box(.03, .055, .42, x * .755, .6, 0, amb, { c: 0 })); beam([x * .8, .36, -.2], [x * .8, .36, .2], .045, .045, P.steel); for (const z of [-.2, .2]) box(.09, .045, .045, x * .775, .338, z, P.steel, { c: 0 }); }
  em(inn, () => { for (const s of [-1, 1]) box(1.2, .035, .015, 0, .63, s * .355, [2.2, 1.3, .5], { c: 0 }); }); X.glint(0, .63, .52, .42, mul(amb, .3), st); X.glint(.8, .63, 0, .3, mul(amb, .3), st); RUST = r0;
  const node = X.node(p), lid = s => X.mesh(() => { // origin = hinge line, the panel reaches towards the middle
    box(1.5, .1, .455, 0, .0, -s * .225, c, { c: .035 }); for (const x of [-.725, .725]) box(.17, .13, .17, x, 0, -s * .03, P.dark, { c: .03 }); for (const x of [-.36, .36]) box(.12, .05, .4, x, .09, -s * .22, P.dark, { c: .015 }); box(.46, .03, .26, 0, .095, -s * .22, P.accent, { c: 0 }); dec(1.3, .36, 0, -.004, -s * .23, '+y', P.ink, { l: -1.7 });
    em(st, () => box(.5, .035, .05, 0, .09, -s * .415, amb, { c: 0 })); box(1.34, .02, .36, 0, -.02, -s * .22, P.dark, { c: 0 }); em(inn, () => box(.9, .016, .04, 0, -.032, -s * .3, [2.2, 1.3, .5], { c: 0 }));
  }, node); const front = lid(1), back = lid(-1); front.position.set(0, .72, .45); back.position.set(0, .72, -.45);
  const tray = X.mesh(() => {
    for (let i = 0; i < 4; i++) cyl(.065, .05, .2, 7, -.52 + i * .125, .02, .16 - (i & 1) * .03, i & 1 ? P.copper : P.steel); box(.46, .16, .24, -.36, .02, -.16, P.olive); box(.2, .03, .05, -.36, .18, -.16, P.dark, { c: 0 });
    for (let i = 0; i < 2; i++) { cyl(.085, .085, .2, 8, .06 + i * .2, .02, -.17, P.dark); em(inn, () => cyl(.07, .07, .05, 8, .06 + i * .2, .2, -.17, [.9, 1.7, 2.4])); } box(.34, .17, .26, .1, .02, .16, P.white); dec(.2, .06, .1, .19, .16, '+y', P.red, { l: 1 }); dec(.06, .18, .1, .19, .16, '+y', P.red, { l: 1.5 }); lathe([[.05, 0], [.13, 0], [.13, .16], [.05, .16], [.05, 0]], 9, .5, .02, .02, P.blue);
  }, node);
  let k = clamp(p.open || 0, 0, 1), v = 0; X.anim((dt, t) => {
    const goal = clamp(p.open || 0, 0, 1) > .02 ? 1 : 0, n = 1 + (dt > .02 ? 2 : 0), h = Math.min(dt, .06) / n; for (let i = 0; i < n; i++) { v += (110 * (goal - k) - 12.5 * v) * h; k += v * h; } if (k < 0) { k = 0; v = 0; }
    front.rotation.x = 2.45 * k; back.rotation.x = -1.72 * Math.min(k, 1.08); tray.position.y = .3 + .2 * clamp(k, 0, 1); const b = lerp(.72 + .28 * Math.sin(t * 2.6 + p.seed), .1, clamp(k * 1.6, 0, 1)); X.set(st, b, b, b); const g = clamp(k * 1.3, 0, 1) * (.75 + .06 * Math.sin(t * 5)); X.set(inn, g, g, g);
  });
};
D.turret = (p, rg, X) => {
  const h = X.hazard(p), eye = X.ch(), hit = X.ch(); GROUND = 0; FL = hit;
  for (let i = 0; i < 4; i++) at(0, 0, 0, i * Math.PI / 2 + Math.PI / 4, 0, 0, () => { box(.22, .09, .24, 0, 0, .4, P.dark, { c: .03 }); beam([0, .1, .42], [0, .42, .2], .14, .1, P.steel); cyl(.035, .03, .05, 6, 0, .09, .44, P.steel); });
  lathe([[.44, .02], [.45, .16], [.34, .36, edge(P.olive)], [.3, .4], [0, .4]], 8, 0, 0, 0, P.olive); for (const [f, x, z] of [['+z', 0, .34], ['+x', .34, 0]]) at(0, 0, 0, f === '+x' ? Math.PI / 2 : 0, 0, 0, () => { box(.3, .2, .05, 0, .12, .39, P.dark, { r: [-.42, 0, 0] }); });
  cyl(.22, .19, .36, 10, 0, .38, 0, P.dark); lathe([[.24, 0], [.25, .03], [.25, .09], [.2, .1]], 10, 0, .62, 0, P.steel); hose([[.12, .5, .2], [.3, .42, .3], [.42, .2, .34], [.46, .03, .2]], .035, P.rubber); hose([[-.18, .7, .05], [-.33, .5, .1], [-.42, .2, .02]], .028, P.rubber); FL = 0;
  const node = X.node(p); node.rotation.y = 0; const head = X.mesh(() => {
    FL = hit; prism([[-.34, 0], [.14, 0], [.25, .1, 1], [.2, .26, 1], [-.02, .4, 1], [-.32, .37, 1], [-.4, .2, 1]], .4, 0, 0, 0, P.olive); box(.5, .06, .6, 0, -.03, -.02, P.dark);
    box(.2, .34, .46, -.3, .02, -.1, P.dark, { c: .045 }); box(.05, .24, .36, -.42, .07, -.11, P.ochre, { c: .02 }); for (let i = 0; i < 3; i++) box(.21, .03, .08, -.3, .36, -.24 + i * .13, P.steel, { c: 0 }); box(.2, .26, .36, .31, .06, -.02, P.dark, { c: .04 }); box(.24, .04, .3, .31, .33, .06, P.olive, { c: .015 }); for (const s of [-1, 1]) box(.17, .2, .3, s * .13, .22, .08, P.steel, { c: .035 });
    lathe([[0, 0], [.17, 0], [.19, .03], [.19, .2], [.17, .23], [0, .23]], 10, -.115, .36, -.28, P.dark, { ax: 'x' }); box(.26, .025, .16, .02, .435, -.08, P.accent, { c: 0, r: [0, 0, .06] });  stripes(.36, .08, 0, .1, .235, '+z', { s: .06 });
    em(eye, () => { lathe([[.09, 0], [.08, .035], [0, .06]], 9, .31, .19, .2, [1, 1, 1], { ax: 'z' }); cyl(.06, .05, .09, 8, -.02, .4, -.2, [1, 1, 1]); box(.012, .05, .2, .418, .16, -.04, [1, 1, 1], { c: 0 }); box(.012, .05, .2, -.45, .17, -.1, [1, 1, 1], { c: 0 }); }); lathe([[.125, 0], [.135, .05], [.095, .05]], 9, .31, .19, .16, P.dark, { ax: 'z' }); cyl(.085, .085, .02, 8, -.02, .39, -.2, P.dark);
    beam([-.2, .4, -.3], [-.26, .82, -.36], .022, .022, P.steel); box(.12, .04, .1, -.255, .72, -.355, P.dark, { c: 0 }); hose([[.2, .38, -.2], [.3, .5, -.1], [.36, .36, .05], [.3, .24, .2]], .02, P.copper, 4); hose([[-.1, .1, -.38], [-.05, -.1, -.44], [.08, -.2, -.36]], .02, P.rubber, 4); FL = 0;
  }, node); head.rotation.order = 'YXZ'; head.position.y = .82;
  const gun = X.mesh(() => { FL = hit; box(.13, .13, .2, 0, -.065, -.02, P.dark); cyl(.055, .048, .5, 8, 0, 0, -.03, P.steel, { ax: 'z', c: 0 }); for (let i = 0; i < 2; i++) lathe([[.05, 0], [.072, .006], [.072, .04], [.05, .045]], 8, 0, 0, .1 + i * .1, P.dark, { ax: 'z' }); cyl(.08, .076, .13, 8, 0, 0, .36, P.dark, { ax: 'z' }); disc(.045, 0, 0, .49, '+z', P.ink); FL = 0; }, head), guns = [gun, X.clone(gun, head)]; guns.forEach((g, i) => g.position.set(i ? -.12 : .12, .32, .12));
  const star = X.mesh(() => { for (let i = 0; i < 3; i++) at(0, 0, 0, 0, 0, i * 1.05, () => { poly([[-.16, 0], [0, -.035], [.16, 0], [0, .035]], 0, 0, .03, '+z', [1, 1, 1]); }); lathe([[.05, 0], [.075, .08], [0, .3]], 6, 0, 0, 0, [1, 1, 1], { ax: 'z' }); }, head, 'flash'); star.castShadow = star.receiveShadow = false; star.visible = false;
  let last = h.shots, side = 0, dead = h.dead ? 1 : 0, yaw = h.aim, fl = 0; const kick = [0, 0]; X.anim((dt, t) => {
    dead = h.dead ? Math.min(1, dead + dt * 2.6) : 0; const wrap = Math.atan2(Math.sin(h.aim - yaw), Math.cos(h.aim - yaw)); yaw += wrap * (1 - Math.exp(-16 * dt)); const warn = h.phase === 'warn', on = h.phase === 'on';
    if (on && h.shots < last) { side ^= 1; kick[side] = 1; fl = .06; star.position.set(guns[side].position.x, .32, .64); star.rotation.z = t * 40; } last = h.shots; fl -= dt; star.visible = fl > 0;
    for (let i = 0; i < 2; i++) { kick[i] = Math.max(0, kick[i] - dt * 9); guns[i].position.z = .12 - .13 * kick[i]; guns[i].rotation.x = dead * (i ? .1 : .32); }
    const b = dead * dead * (1 + .35 * Math.sin(Math.min(dead, 1) * 9) * (1 - dead)), jit = warn ? Math.sin(t * 63) * .012 : Math.sin(t * 2.1 + p.seed) > .93 ? Math.sin(t * 50) * .03 : 0; head.rotation.set(b * .5 - (on ? Math.max(kick[0], kick[1]) * .035 : 0), yaw + jit * (1 - dead), b * .3 + .03); head.position.y = .82 - b * .09;
    if (h.dead) { const e = .12 * Math.max(0, Math.sin(t * 1.3)) * (Math.sin(t * 37) > 0 ? 1 : .3); X.set(eye, e * 2, e * .5, e * .1); } else if (warn) { const q = .55 + .45 * Math.sin(t * 26); X.set(eye, 1.5 + 1.8 * q, .5 + .9 * q, .1 + .25 * q); } else if (on) X.set(eye, 3, 1.1, .5); else { const q = Math.sin(t * 5 + p.seed) > -.75 ? .95 : .3; X.set(eye, 1.35 * q, .17 * q, .06 * q); }
    X.set(hit, (h.flash || 0) * .85, b, 0);
  });
};
D.station = (p, rg, X) => {
  const [ch, , lc] = X.lamp(p, .5), k = X.ch(), work = X.ch(), st = X.ch(), weld = [X.ch(), X.ch()], cold = mul(P.cold, 1.5); GROUND = 0; const r0 = RUST; RUST *= .6; X.follow(work, ch, k);
  box(2.2, .09, 1.1, 0, 0, 0, P.dark, { c: .025 }); for (let i = 0; i < 9; i++) dec(1.9, .025, 0, .09, -.34 + i * .08, '+y', P.ink); stripes(2.14, .17, 0, .09, .445, '+y', { s: .13 }); stripes(2.14, .07, 0, .045, .55, '+z', { s: .13 });
  box(1.76, 1.5, .16, 0, .09, -.45, mul(mix(P.blue, P.dark, .5), .8), { c: .03 }); for (const s of [-1, 1]) { box(.2, 1.86, .24, s * .99, .09, -.4, P.sand, { c: .035 }); box(.24, .3, .34, s * .99, .09, -.36, P.dark); box(.14, .34, .3, s * .97, 1.58, -.2, P.sand, { r: [.7, 0, 0] }); for (let i = 0; i < 3; i++) box(.205, .03, .245, s * .99, .6 + i * .3, -.4, P.dark, { c: 0 }); }
  box(2.2, .2, .36, 0, 1.88, -.34, P.sand, { c: .035 }); stripes(1.5, .13, 0, 1.98, -.16, '+z', { s: .1 }); box(1.4, .07, .2, 0, 2.08, -.36, P.dark); em(st, () => { for (const x of [-.95, .95]) box(.13, .1, .13, x, 2.08, -.28, [1, 1, 1], { c: .03 }); }); for (const x of [-.95, .95]) box(.17, .03, .17, x, 2.07, -.28, P.dark, { c: 0 });
  for (const x of [-.16, .16]) beam([x, 2.06, -.3], [x * .8, 2.04, .78], .06, .07, P.steel); beam([0, 1.75, -.34], [0, 2.02, .3], .06, .06, P.dark); at(0, 1.9, 1.0, 0, .04, 0, () => lampHead(work, hot(lc, 2.4, .45), .34, .46)); X.glint(0, 1.86, 1.0, .5, mul(lc, 1.5), work); hose([[.1, 2.08, -.2], [.16, 2.14, .2], [.08, 2.1, .7]], .022, P.rubber, 4);
  box(.7, .6, .04, -.4, 1.06, -.355, P.ink, { c: 0 }); for (let i = 0; i < 5; i++) { const x = -.66 + i * .13, l = [.36, .28, .42, .3, .24][i]; box(.04, l, .035, x, 1.58 - l, -.32, P.steel, { c: 0 }); box(i & 1 ? .1 : .075, .09, .05, x, 1.56 - l, -.31, i === 2 ? P.red : i === 4 ? P.ochre : P.steel, { c: 0 }); }
  box(.62, .46, .12, .4, 1.1, -.33, P.dark, { c: .03 }); em(ch, () => dec(.5, .34, .4, 1.33, -.268, '+z', cold), 2); box(.5, .05, .16, .4, 1.02, -.27, P.steel, { r: [.3, 0, 0], c: 0 }); em(st, () => { for (let i = 0; i < 3; i++) box(.05, .05, .02, .26 + i * .13, .94, -.36, [1, 1, 1], { c: 0 }); });
  for (const [x, c] of [[-.62, P.accent], [-.12, P.rubber]]) { lathe([[.09, 0], [.24, 0], [.24, .035, edge(P.steel)], [.13, .035], [.13, .2], [.24, .2], [.24, .235, edge(P.steel)], [.06, .235], [.06, .2], [0, .2]], 12, x, .42, -.36, P.steel, { ax: 'z' }); lathe([[.2, 0], [.215, .04], [.2, .08], [.215, .12], [.2, .16]], 12, x, .42, -.325, c, { ax: 'z' }); } hose([[-.5, .26, -.2], [-.36, .13, -.05], [-.5, .12, .2], [-.7, .12, .25]], .025, P.accent, 4);
  for (const [x, c] of [[.36, P.red], [.58, P.olive]]) { lathe([[.1, 0], [.1, .56], [.07, .66], [.035, .69], [.035, .75], [0, .75]], 9, x, .09, -.24, c); box(.09, .05, .05, x, .82, -.24, P.steel, { c: 0 }); } box(.72, .04, .06, .47, .5, -.16, P.dark, { c: 0 });
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { dec(.36, .075, a * .5, 0, 1.52 + b * .62, '+y', P.hazY); dec(.075, .36, a * .645, 0, 1.52 + b * .48, '+y', P.hazY); }
  for (const s of [-1, 1]) { box(.3, .5, .3, s * .8, .09, .04, P.dark, { c: .04 }); cyl(.13, .11, .62, 9, s * .8, .58, .04, P.steel); lathe([[.15, 0], [.16, .03], [.16, .07], [.12, .09]], 9, s * .8, 1.14, .04, P.dark); } RUST = r0;
  const node = X.node(p), arms = [-1, 1].map((s, i) => {
    const up = X.mesh(() => { cyl(.115, .115, .26, 10, -.13, 0, 0, P.dark, { ax: 'x' }); for (const q of [-1, 1]) box(.05, .17, .62, q * .075, -.085, .29, P.ochre, { c: .02 }); cyl(.035, .035, .34, 6, 0, .06, .1, P.steel, { ax: 'z' }); box(.13, .1, .12, 0, -.05, .32, P.dark); cyl(.09, .09, .24, 9, -.12, 0, .58, P.dark, { ax: 'x' }); }, node);
    const fore = X.mesh(() => { box(.095, .13, .36, 0, -.065, .2, P.ochre, { c: .02, tz: 1 }); box(.13, .12, .1, 0, -.06, .36, P.dark); cyl(.05, .035, .13, 7, 0, 0, .4, P.steel, { ax: 'z' }); hose([[.04, .05, .02], [.08, .12, .2], [.03, .06, .4]], .018, P.rubber, 4); em(weld[i], () => box(.05, .05, .07, 0, -.025, .53, [1, 1, 1], { c: 0 })); }, node);
    up.rotation.order = fore.rotation.order = 'YXZ'; up.position.set(s * .8, 1.3, .04); return { s, up, fore, x: s * .5, y: .8, z: .6 };
  });
  const L1 = .58, L2 = .6, tips = X.tips(p); let on = 0; X.anim((dt, t, sim) => {
    on = damp(on, clamp(p.active || 0, 0, 1), 4, dt); const pl = sim && sim.player, near = pl && p.use ? clamp(1.6 - Math.hypot(pl.x - p.use[0], pl.z - p.use[1]) * 1.1, 0, 1) * on : 0; X.set(k, on, on, on);
    if (near > .3) { const q = .55 + .45 * Math.sin(t * 9); X.set(st, 1.9 * q, .95 * q, .2 * q); } else X.set(st, .7, lerp(.28, 1.25, on), lerp(.06, .55, on));
    for (let i = 0; i < 2; i++) {
      const a = arms[i], c = t * .55 + i * .47, n = Math.floor(c), f = c - n, busy = f > .3 && f < .92 ? near : 0, r1 = Math.sin(n * 12.9 + i * 4) * .5 + .5, r2 = Math.sin(n * 7.7 + i * 2) * .5 + .5;
      const tx = a.s * lerp(.52 + .02 * Math.sin(t * .9 + i), lerp(.6 - .1 * Math.sin(t * .7 + i), .2 + .34 * r1, near), on) + busy * Math.sin(t * 31) * .012, ty = lerp(.62, lerp(1.05 + .06 * Math.sin(t * 1.1 + i * 2), .72 + .55 * r2, near), on), tz = lerp(.42, lerp(.74, 1.02, near), on), q = 1 - Math.exp(-dt * (2.5 + 5 * near)); a.x += (tx - a.x) * q; a.y += (ty - a.y) * q; a.z += (tz - a.z) * q;
      const sx = a.up.position.x, sy = 1.3, sz = .04, dx = a.x - sx, dy = a.y - sy, dz = a.z - sz, hz = Math.hypot(dx, dz), d = Math.min(Math.hypot(hz, dy), L1 + L2 - .01), yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, hz) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), eh = Math.cos(pitch) * L1, ey = sy + Math.sin(pitch) * L1;
      a.up.rotation.set(-pitch, yaw, 0); a.fore.position.set(sx + Math.sin(yaw) * eh, ey, sz + Math.cos(yaw) * eh); a.fore.rotation.set(-Math.atan2(a.y - ey, hz - eh), yaw, 0); const w = busy > .4 ? (Math.sin(t * 71 + i) + Math.sin(t * 43 + i * 3) > -.4 ? 1.5 : .25) : .05 + .1 * on; X.set(weld[i], w * 1.7, w * 1.9, w * 2.2);
      const T = tips[i], cr = Math.cos(p.rot), sr = Math.sin(p.rot); T.x = p.x + a.x * cr + a.z * sr; T.y = a.y; T.z = p.z - a.x * sr + a.z * cr; T.on = busy > .4;
    }
  });
};

// ------------------------------------------------------------------ doors. Local frame: spans along x, the side the player comes from (and the camera sees) is +z
const IN = .34; // how far the pylons reach into the street
const gate = (d, rg, X, level) => {
  const W = d.w / 2, st = X.ch(), pulse = X.ch(), a = (W - IN + .12) / 2, pw = a + .1, lamp = level.lamps.find(l => l.kind === 'gate' && Math.hypot(l.x - d.x, l.z - d.z) < 6), lit = lamp ? X.lampCh(lamp) : X.steady; GROUND = 0; const r0 = RUST; RUST *= .6;
  const white = [1, 1, 1], body = P.dark, plate = P.steel;
  box(W * 2 - .1, .03, 1.1, 0, 0, 0, P.dark, { c: 0 }); stripes(W * 2 - .7, .2, 0, .022, .42, '+y', { s: .16 }); for (const z of [-.02, -.24]) dec(W * 2 - .7, .06, 0, .02, z, '+y', P.ink); stripes(W * 2 - .7, .2, 0, .022, -.44, '+y', { s: .16 });
  for (const s of [-1, 1]) {
    const x = s * (W - IN + pw / 2), xi = s * (W - IN); // centre and inner face of the pylon
    box(pw + .06, .5, 1.12, x + s * .02, 0, 0, P.conc, { c: .06 }); stripes(pw - .02, .26, x, .24, .56, '+z', { s: .13 }); if (s > 0) stripes(.9, .26, x + pw / 2 + .05, .24, 0, '+x', { s: .13 });
    box(pw, 2.12, .86, x, .5, 0, body, { c: .05 }); prism([[.4, .5], [.6, .5, 1], [.6, 1.55, 1], [.4, 2.05, 1]], pw - .42, x + s * .12, 0, 0, plate); prism([[-.4, .5], [-.55, .5], [-.55, 1.55], [-.4, 2.05]], pw - .3, x, 0, 0, plate); box(pw - .3, .5, .07, x + s * .05, 2.08, .42, plate, { c: .025 });
    box(pw + .14, .2, 1.04, x + s * .03, 2.6, 0, plate, { c: .05 }); box(pw * .6, .16, .6, x + s * .1, 2.8, -.08, body, { c: .04 }); for (let i = 0; i < 4; i++) box(.05, .03, .5, x + s * .1 - .2 + i * .13, 2.955, -.08, P.ink, { c: 0 });
    box(.03, 2.1, .52, xi - s * .012, .32, -.1, P.ink, { c: 0 }); box(.13, 1.7, .07, xi + s * .09, .62, .45, P.ink, { c: .02 }); em(st, () => { for (let i = 0; i < 4; i++) box(.075, .32, .035, xi + s * .09, .7 + i * .395, .485, white, { c: 0 }); });
    if (s > 0) { const X1 = x + pw / 2; for (let i = 0; i < 6; i++) box(.05, .035, .3, X1 + .06, .66 + i * .3, -.18, P.steel, { c: 0 }); for (const z of [-.33, -.03]) box(.05, 1.8, .035, X1 + .05, .6, z, P.steel, { c: 0 }); box(.08, .5, .24, X1 + .03, 1.25, .24, plate, { c: .02 }); for (let i = 0; i < 4; i++) box(.02, .03, .19, X1 + .075, 1.33 + i * .1, .24, P.ink, { c: 0 }); hose([[X1 + .04, 1.25, .28], [X1 + .1, .9, .32], [X1 + .06, .55, .3], [X1 + .1, .1, .34]], .035, P.rubber); }
    em(pulse, () => cyl(.085, .07, .13, 8, x - s * .25, 2.99, .26, white, { c: .03 })); cyl(.12, .12, .19, 8, x - s * .25, 2.8, .26, P.dark); X.glint(x - s * .25, 3.05, .26, .42, white, pulse);
  }
  // lintel with the checkpoint sign
  const top = W - IN + .1; box(top * 2, .4, .62, 0, 2.3, -.02, body, { c: .05 }); box(top * 2, .09, .74, 0, 2.7, -.02, plate, { c: .025 }); for (let i = -2; i < 3; i++) box(.12, .34, .68, i * top * .43, 2.31, -.02, plate, { c: .025 }); tube([[-top, 2.84, -.2], [top, 2.84, -.2]], .05, 6, P.rust); box(.5, .16, .34, -W * .45, 2.79, -.1, P.olive); box(.3, .1, .3, W * .4, 2.79, -.08, P.steel); beam([W * .4, 2.88, -.1], [W * .44, 3.35, -.14], .025, .025, P.steel);
  const label = 'CHECKPOINT', sw = Math.min(W * 1.78, 3.9), th = sw / (label.length * 4 + 1) * 5; box(sw + .1, .58, .09, 0, 2.23, .4, P.dark, { c: .025 }); dec(sw, .5, 0, 2.52, .445, '+z', P.ink); em(lit, () => text(label, th, 0, 2.52, .445, '+z', mul(mix(P.lamp, white, .4), .95), { l: 1 })); for (const s of [-1, 1]) box(.06, .13, .2, s * sw * .38, 2.74, .36, P.steel, { c: 0 });
  em(st, () => box(sw * .96, .075, .04, 0, 2.15, .41, white, { c: 0 })); for (let i = -1; i < 2; i++) box(.1, .09, .06, i * sw * .32, 2.135, .41, P.dark, { c: 0 });
  // scanner panel on the right pylon
  at(W + .02, 1.0, .6, -.12, 0, 0, () => { box(.52, .7, .16, 0, 0, .04, P.sand, { c: .035 }); box(.58, .07, .26, 0, .7, .06, P.dark); dec(.4, .36, 0, .46, .12, '+z', P.ink); em(st, () => dec(.35, .31, 0, .46, .12, '+z', [.9, .9, .9], { l: 1 }), 2); box(.3, .06, .05, -.04, .14, .12, P.ink, { c: 0 }); em(pulse, () => dec(.06, .06, .18, .17, .12, '+z', white)); box(.12, .6, .1, 0, -.55, .0, P.dark); });
  if (lamp) { // lamp arms: the lit one carries the level's lamp, its twin is broken
    const c = Math.cos(d.axis === 'x' ? 0 : Math.PI / 2), s = Math.sin(d.axis === 'x' ? 0 : Math.PI / 2), dx = lamp.x - d.x, dz = lamp.z - d.z, lx = dx * c - dz * s, lz = dx * s + dz * c, ly = lamp.y, col = hot(P.lamp, 2.6);
    const arm = x => { const S = Math.sign(x), y = ly + .18; box(.22, .2, .2, S * W * .97, 2.42, .52, P.steel); beam([S * W * .97, 2.56, .5], [x, y, lz - .28], .09, .09, P.steel); beam([S * W * .97, 2.1, .56], [lerp(S * W * .97, x, .6), lerp(2.56, y, .6) - .03, lerp(.5, lz - .28, .6)], .05, .05, P.dark); at(x, ly, lz, 0, .04, 0, () => lampHead(lit, col, .3, .5)); };
    arm(lx); X.glint(lx, ly - .04, lz, .6, mul(P.lamp, 1.7), lit);
  }
  at(W + .1, 2.38, .56, -.7, .35, 0, () => { box(.16, .16, .36, 0, -.08, .14, P.sand, { c: .03 }); box(.19, .03, .3, 0, .09, .2, P.dark, { c: 0 }); disc(.055, 0, 0, .32, '+z', P.ink); em(pulse, () => dec(.035, .035, .05, .05, .32, '+z', white, { l: 1 })); beam([0, 0, 0], [-.1, .02, -.2], .06, .06, P.dark); });
  // leaves: two telescoping armoured panels per side, and two locking bars across the seam
  const node = X.node({ x: d.x, z: d.z, rot: d.axis === 'x' ? 0 : Math.PI / 2 }), LH = 2.26, num = '0' + (level.index + 1);
  const leaves = [-1, 1].map(s => {
    const lead = X.mesh(() => { // x from 0 (seam) outwards
      const cx = s * a / 2; box(a, LH, .17, cx, .035, 0, plate, { c: .03 }); box(.15, LH, .25, s * .08, .035, 0, body, { c: .035 }); box(a - .2, .56, .06, cx + s * .07, .1, .1, body, { c: .02 }); stripes(a - .22, .2, cx + s * .07, .5, .13, '+z', { s: .12 }); box(a - .26, .84, .055, cx + s * .07, .86, .1, mix(P.olive, plate, .45), { c: .025 }); box(a - .2, .34, .06, cx + s * .07, 1.86, .1, body, { c: .02 });
      text(num[s < 0 ? 0 : 1], .58, cx + s * .07, 1.28, .128, '+z', mix(P.white, plate, .25)); for (const y of [.18, .62]) bolts(3, a - .34, cx + s * .07, y, .13, '+z'); bolts(2, a - .34, cx + s * .07, 1.62, .128, '+z'); for (let i = 0; i < 5; i++) box(.18, .05, .03, s * .08, .3 + i * .42, .125, P.hazY, { c: 0, r: [0, 0, s * .6] });
      box(.3, .24, .1, s * .33, s < 0 ? 1.84 : .68, .15, P.dark, { c: .03 }); box(.17, .24, .12, s * .13, s < 0 ? .68 : 1.84, .16, P.dark, { c: .03 }); em(st, () => cyl(.055, .05, .035, 8, s * .36, s < 0 ? .8 : 1.96, .19, white, { ax: 'z', c: 0 }));
    }, node, 'gate');
    const trail = X.mesh(() => { const cx = s * a / 2; box(a, LH - .04, .13, cx, .035, -.17, mul(plate, .85), { c: .03 }); for (let i = 0; i < 4; i++) box(a - .1, .15, .07, cx, .2 + i * .54, -.09, body, { c: .025 }); for (const q of [.2, .8]) box(.09, LH - .1, .08, s * a * q, .05, -.09, plate, { c: 0 }); }, node, 'gate');
    const bar = X.mesh(() => { box(.96, .17, .11, 0, -.085, 0, P.hazY, { c: .03 }); for (let i = 0; i < 3; i++) box(.09, .174, .114, -.24 + i * .24, -.087, 0, P.hazK, { c: 0 }); box(.1, .23, .14, -s * .47, -.115, 0, P.steel, { c: .02 }); }, node, 'gate');
    return { s, lead, trail, bar, y: s < 0 ? 1.96 : .8 };
  }); RUST = r0;
  const travel = W - IN + .02, slow = travel - (a - .1); X.anim((dt, t, sim) => {
    const o = clamp(d.open || 0, 0, 1), b = smooth(0, .24, o), e = smooth(.14, .96, o), sh = o > 0 && o < .4 ? (1 - o / .4) : 0, jx = Math.sin(t * 83) * .012 * sh, jy = Math.abs(Math.sin(t * 61)) * .016 * sh;
    for (let i = 0; i < 2; i++) { const l = leaves[i], x = l.s * (e * travel + .004); l.lead.position.set(x + jx, jy, 0); l.trail.position.set(l.s * (a - .1 + e * slow) + jx, jy * .5, 0); l.bar.position.set(x + l.s * (.02 + b * .52) + jx, l.y + jy, .235 - b * .02); }
    if (d.locked) { const key = sim && sim.player && sim.player.hasKey, q = .5 + .5 * Math.sin(t * (key ? 7 : 2.2)); if (key) { X.set(st, 1.3 + .9 * q, .6 + .4 * q, .12); X.set(pulse, 2.4 * q + .2, 1.05 * q + .08, .16 * q); } else { X.set(st, 1.25 + .3 * q, .16 + .04 * q, .08); X.set(pulse, .5 + 1.5 * q, .06 + .2 * q, .03 + .09 * q); } }
    else if (o < 1) { const q = Math.sin(t * 17) > -.1 ? 1 : .15; X.set(st, 2.0, .95, .18); X.set(pulse, 2.7 * q, 1.2 * q, .2 * q); } else { X.set(st, .5, 1.0, .5); X.set(pulse, .55, 1.05, .5); }
  });
};
/** improvised barrier: three layers of junk that disappear one after the other as hp falls */
const barricade = (d, rg, X) => {
  const W = d.w / 2, fx = X.ch(), rot = d.axis === 'x' ? 0 : Math.PI / 2, node = X.node({ x: d.x, z: d.z, rot }), n = Math.max(2, Math.round(d.w / 1.25)), sg = d.w / n, px = i => -W + (i + .5) * sg;
  GROUND = 0; for (const s of [-1, 1]) { disc(.42, s * (W - .45), 0, 0, '+y', P.ink, { rg }); for (let i = 0; i < 7; i++) box(rg.range(.1, .3), rg.range(.025, .06), rg.range(.08, .2), s * (W - rg.range(.15, .75)), 0, rg.range(-.4, .4), rg.pick([P.rust, P.concD, P.steel, P.dark]), { r: [0, rg.range(0, 3), 0], c: 0 }); }
  const mesh = fn => { const m = X.mesh(() => { GROUND = 0; FL = fx; fn(); FL = 0; }, node); m.position.y = 0; return m; };
  const tyre = (x, y, z, r, rx = 0, rz = 0) => lathe([[r * .5, .02], [r * .88, 0], [r, .04], [r, .13], [r * .88, .17], [r * .5, .15], [r * .5, .02]], 10, x, y, z, P.rubber, { rx, rz });
  const core = mesh(() => {
    for (let i = 0; i < n; i++) { const L = sg * .8, z = rg.range(-.08, .08), ry = rg.range(-.13, .13), c = i & 1 ? P.concD : P.conc; prism([[-.32, 0], [.32, 0], [.32, .14, 1], [.17, .32, 1], [.12, .7, 1], [-.12, .7, 1], [-.17, .32], [-.32, .14]], L, px(i), 0, z, c, { ry, rz: rg.range(-.05, .05) }); at(px(i), 0, z, ry, 0, 0, () => { stripes(L * .7, .13, 0, .6, .15, '+z', { s: .1 }); box(.09, .07, .26, -L * .3, .69, 0, P.dark, { c: 0 }); box(.09, .07, .26, L * .3, .69, 0, P.dark, { c: 0 }); }); }
    for (let i = 0; i <= n; i++) { const x = clamp(-W + i * sg, -W + .16, W - .16); for (let k = 0; k < 4; k++) box(rg.range(.14, .3), rg.range(.1, .22), rg.range(.14, .3), x + rg.range(-.12, .12), k * .1, rg.range(-.26, .26), rg.pick([P.conc, P.concD, P.rust]), { r: [rg.range(-.4, .4), rg.range(0, 3), rg.range(-.4, .4)], c: .02 }); }
    ibeam([-W + .1, .1, .34], [W * .1, .16, .4], .12, P.rust, .1);
  });
  const mid = mesh(() => {
    const q = rg.int(0, n - 1), cx = px(q), paint = rg.pick([P.blue, P.accent2, P.white]); // the front half of a car
    at(cx, .12, .06, rg.range(-.15, .15), 0, rg.range(-.08, .08), () => { prism([[-.36, .1], [.36, .1], [.38, .38, 1], [.3, .5, 1], [-.36, .62, 1]], .98, 0, 0, 0, paint); box(.78, .13, .04, 0, .24, .365, P.ink, { c: 0 }); for (const s of [-1, 1]) { box(.15, .1, .04, s * .38, .3, .375, P.white, { c: 0 }); tyre(s * .5, .12, -.05, .19, 0, Math.PI / 2 * -s); } box(1.02, .1, .08, 0, .1, .38, P.steel, { c: .02 }); dec(.5, .4, .05, .56, -.02, '+y', mul(paint, .55), { l: 3 }); });
    const o = (q + 1) % n, ox = px(o); for (let i = 0; i < 3; i++) tyre(ox + rg.range(-.04, .04) - .2, .5 + i * .17, .04 + rg.range(-.05, .05), .27); tyre(ox + .3, .3, .36, .27, 1.15, 0); ibeam([ox - .55, .08, .3], [ox + .6, 1.02, -.22], .13, P.steel, .2); ibeam([ox + .5, .06, .34], [ox - .5, 1.0, -.1], .11, P.rust, -.2);
    for (let i = 0; i < n; i++) { const x = px(i) + sg * .46; if (Math.abs(x) < W - .2) at(x - .24, .82, -.04, rg.range(-.35, .35), 0, rg.range(-.25, .25), () => { const c = rg.pick([P.ochre, P.olive, P.accent2]); for (let q = 0; q < 3; q++) lathe([[.17, 0], [.19, .01], [.19, .03], [.17, .04], [.17, .16]], 9, q * .16, 0, 0, c, { ax: 'x' }); disc(.17, .48, 0, 0, '+x', mul(c, .7)); disc(.17, 0, 0, 0, '-x', mul(c, .7)); }); }
  });
  const top = mesh(() => {
    for (let i = 0; i < n; i++) { const x = px(i) + rg.range(-.1, .1), c = [P.accent, P.steel, P.blue, P.ochre][(i + d.id) % 4]; at(x + sg * .24, .06, .36, rg.range(-.2, .2), -.3, rg.range(-.18, .18), () => { if (i & 1) { box(.6, .4, .05, 0, .0, 0, c); beam([-.27, .4, 0], [-.14, .68, 0], .05, .05, c); beam([-.14, .68, 0], [.24, .68, 0], .05, .05, c); beam([.27, .4, 0], [.24, .68, 0], .05, .05, c); dec(.12, .04, .17, .3, .025, '+z', P.ink); } else { box(.7, .74, .035, 0, 0, 0, c, { c: 0 }); for (let k = 0; k < 5; k++) box(.05, .74, .035, -.28 + k * .14, 0, .02, c, { c: 0 }); } }); }
    beam([-W + .12, .84, -.12], [W - .12, .98, .02], .09, .09, P.rust); const pts = []; for (let i = 0; i <= 54; i++) { const f = i / 54, a = f * TAU * 9; pts.push([lerp(-W + .15, W - .15, f), 1.04 + Math.cos(a) * .15, Math.sin(a) * .15 - .02]); } tube(pts, .016, 3, P.steel); for (const s of [-1, 0, 1]) beam([s * (W - .25), .5, -.1], [s * (W - .25) + .04, 1.25, -.06], .05, .05, P.dark);
    box(.16, .2, .12, W * .3, .92, .08, P.ochre, { c: .02 }); em(X.blink, () => lathe([[0, 0], [.08, .01], [.08, .05], [0, .07]], 8, W * .3, 1.14, .12, P.warnA, { ax: 'z' }));
  });
  let shake = 0, burn = 0, sag = 0; X.anim((dt, t) => {
    const f = d.maxHp ? clamp(d.hp / d.maxHp, 0, 1) : 1, fl = d.flash || 0; node.visible = !d.broken; if (d.broken) return; top.visible = f > .67; mid.visible = f > .34; shake = Math.max(fl, shake - dt * 4); burn = damp(burn, 1 - f, 6, dt); sag = damp(sag, f > .67 ? 0 : 1, 9, dt);
    node.position.set(d.x + Math.sin(t * 71) * .035 * shake, 0, d.z + Math.sin(t * 57 + 1) * .035 * shake); node.rotation.z = Math.sin(t * 47) * .012 * shake; mid.position.y = -.05 * sag; mid.rotation.x = .07 * sag; core.rotation.x = .04 * smooth(.34, .3, f); X.set(fx, fl * .55, burn * .75, 0);
  });
};
/** ruptured gas pipe in a facade: valve, warning plate, torn glowing mouth */
const jet = (h, X) => {
  const ch = X.ch(), wl = X.ch(), g1 = [2.6, 1.0, .22], g2 = [2.2, .45, .08]; GROUND = 0; at(h.x, 0, h.z, h.nx ? Math.PI / 2 : 0, 0, 0, () => {
    box(.86, .86, .05, 0, .16, .02, mix(P.ochre, P.steel, .5), { c: .015 }); stripes(.82, .13, 0, .95, .045, '+z', { s: .1 }); stripes(.82, .1, 0, .22, .045, '+z', { s: .1 }); for (const s of [-1, 1]) stripes(.1, .6, s * .36, .58, .045, '+z', { s: .1 }); disc(.28, 0, .6, .045, '+z', P.ink, { l: 2 });
    tube([[-.62, 0, .12], [-.62, .4, .12], [-.58, .53, .12], [-.5, .57, .12], [-.1, .57, .12]], .085, 8, P.rust); cyl(.13, .13, .06, 9, -.62, .02, .12, P.dark); cyl(.135, .135, .06, 9, -.36, .57, .12, P.dark, { ax: 'x' }); tube([[.1, .57, .12], [.62, .57, .12], [.62, 1.3, .12]], .085, 8, P.rust); cyl(.135, .135, .06, 9, .3, .57, .12, P.dark, { ax: 'x' });
    box(.3, .3, .24, 0, .42, .12, P.steel, { c: .04 }); cyl(.19, .19, .05, 10, 0, .57, .22, P.dark, { ax: 'z' }); cyl(.125, .125, .16, 10, 0, .57, .26, P.rust, { ax: 'z', c: 0 }); for (let i = 0; i < 6; i++) if (i !== 2) at(0, .57, .4, 0, 0, i / 6 * TAU, () => box(.11, .05, .14, 0, .1, .02 + (i & 1) * .02, i & 1 ? P.rust : P.steel, { r: [-.5 + (i % 3) * .25, 0, 0], c: 0 }));
    em(ch, () => { disc(.115, 0, .57, .41, '+z', g1, {}, 10); lathe([[.128, 0], [.128, .05]], 10, 0, .57, .37, g2, { ax: 'z' }); for (let i = 0; i < 3; i++) at(0, .57, .445, 0, 0, i * 2.1, () => box(.035, .06, .05, 0, .09, 0, g2, { c: 0 })); }); X.glint(0, .57, .5, .5, [1, .5, .15], ch);
    cyl(.035, .035, .2, 6, 0, .7, .14, P.steel); lathe([[.12, 0], [.16, .02], [.16, .045, edge(P.red)], [.12, .06], [.12, 0]], 10, 0, .86, .14, P.red); for (const r of [.3, 1.87]) box(.28, .03, .035, 0, .875, .14, P.red, { r: [0, r, 0], c: 0 }); box(.13, .16, .1, .42, .82, .1, P.dark, { c: .02 }); em(wl, () => box(.08, .09, .05, .42, .855, .16, [1, 1, 1], { c: 0 }));
  });
  X.anim((dt, t) => { if (h.phase === 'on') { const q = .9 + .12 * Math.sin(t * 41); X.set(ch, q * 1.1, q * 1.25, q * 1.5); X.set(wl, 2.6, .3, .1); } else if (h.phase === 'warn') { const q = .32 + .2 * Math.sin(t * 23) + .12 * Math.sin(t * 57), b = Math.sin(t * 24) > 0 ? 1 : .15; X.set(ch, q, q * .8, q * .7); X.set(wl, 2.6 * b, 1.2 * b, .2 * b); } else { X.set(ch, .1, .05, .04); X.set(wl, .5, .16, .04); } });
};
/** bridge lamp: the post stands outside the walkway, the arm reaches over it */
const post = (l, X, s) => {
  const ch = X.lampCh(l), z = s && s.axis === 'z' || !s; GROUND = -.3; at(l.x, 0, l.z, z ? Math.PI / 2 : 0, 0, 0, () => {
    const o = -.68; box(.26, .5, .24, 0, -.3, o, P.concD); box(.2, .3, .2, 0, .2, o, P.dark); tube([[0, .4, o], [.02, 1.2, o], [.05, 1.75, o + .03], [.04, 1.95, o + .2], [0, l.y + .2, -.22]], .05, 6, P.steel); beam([.02, 1.25, o], [.02, 1.88, o + .26], .035, .035, P.dark); at(0, l.y, 0, 0, .04, 0, () => lampHead(ch, hot(mix(P.lamp, [1, 1, 1], .1)), .24, .36)); hose([[.05, 1.85, o + .06], [.12, 1.5, o + .16], [.03, 1.0, o + .05]], .016, P.rubber, 4); X.glint(0, l.y - .03, 0, .55, mul(P.lamp, 1.7), ch);
  }); GROUND = 0;
};
/** security access module hovering over its broken case; level.key may appear (or move) at any time */
const accessKey = (level, X) => {
  const amb = X.ch(), cold = X.ch(), bl = X.ch(), node = X.node({ x: 0, z: 0, rot: 0 }); X.mesh(() => {
    GROUND = 0; at(0, 0, 0, .35, 0, 0, () => { box(.66, .13, .46, 0, 0, 0, P.olive, { c: .035 }); dec(.54, .34, 0, .13, 0, '+y', P.ink); box(.3, .05, .06, 0, .13, -.12, P.dark, { c: 0 }); em(cold, () => { dec(.4, .03, 0, .135, .12, '+y', [.5, 1.2, 1.9]); dec(.4, .03, 0, .135, -.03, '+y', [.5, 1.2, 1.9]); }); at(.02, .1, -.24, .12, -1.95, 0, () => { box(.62, .07, .42, 0, 0, .22, P.olive, { c: .03 }); dec(.44, .1, 0, .07, .2, '+y', P.hazY); }); for (const x of [-.3, .3]) for (const z of [-.2, .2]) box(.09, .15, .09, x, 0, z, P.dark, { c: .02 }); });
    beam([-.36, 0, -.2], [-.42, .92, -.24], .035, .035, P.steel); box(.12, .06, .12, -.42, .9, -.24, P.dark, { c: 0 }); em(bl, () => cyl(.055, .05, .12, 7, -.42, .96, -.24, [2.8, 1.3, .25], { c: .02 })); hose([[-.36, .5, -.22], [-.3, .2, -.05], [-.2, .12, .02]], .018, P.rubber, 4);
  }, node); const mod = X.mesh(() => {
    box(.34, .44, .11, 0, -.2, 0, P.sand, { c: .03 }); box(.38, .1, .15, 0, .17, 0, P.dark, { c: .025 }); for (const x of [-.12, .12]) box(.05, .12, .06, x, .26, 0, P.steel, { c: 0 }); box(.3, .05, .07, 0, .36, 0, P.steel, { c: .015 }); box(.24, .09, .08, 0, -.28, 0, P.copper, { c: 0 });
    for (const [f, z] of [['+z', .055], ['-z', -.055]]) { dec(.24, .2, 0, .02, z, f, P.ink); em(cold, () => { dec(.19, .045, 0, .075, z, f, [1.1, 2, 2.7], { l: 1 }); dec(.19, .03, 0, -.0, z, f, [.6, 1.2, 1.8], { l: 1 }); }); em(amb, () => dec(.19, .05, 0, -.055, z, f, [2.8, 1.25, .2], { l: 1 })); dec(.26, .05, 0, -.135, z, f, P.accent); } em(amb, () => { for (const s of [-1, 1]) box(.02, .2, .05, s * .175, -.08, 0, [2.8, 1.25, .2], { c: 0 }); });
  }, node); X.glint(0, .7, 0, 1.1, [1, .5, .12], amb, node); mod.scale.setScalar(1.5); node.visible = false; let gone = 1; X.anim((dt, t) => {
    const k = level.key, here = k && !k.taken; gone = here ? 0 : Math.min(1, gone + dt * 5); const vis = k && gone < 1; node.visible = !!vis; const g = vis ? 1 - gone : 0; if (!vis) { X.set(amb, 0, 0, 0); return; }
    node.position.set(k.x, 0, k.z); node.scale.setScalar(Math.max(.001, g)); mod.position.y = .82 + .05 * Math.sin(t * 1.9) + gone * .8; mod.rotation.set(.12, t * 1.15, .1); const b = .35 + .75 * Math.max(0, Math.sin(t * 4.2)), f = Math.sin(t * 4.2 + 2.4) > .45 ? 1 : .1, c = .85 + .15 * Math.sin(t * 2.7); X.set(amb, b, b, b); X.set(bl, f, f, f); X.set(cold, c, c, c);
  });
};

// ------------------------------------------------------------------ level assembly
export function createGear() {
  const pool = [];
  return {
    build(level) {
      const mats = pool.pop() || makeMats(), ch = mats.u.uCh.value; ch.fill(0); P = palette(level.def); EM = FL = KIND = 0;
      const group = new THREE.Group(); group.name = 'gear'; const geos = new Set(), anims = [], links = [], byLamp = new Map(), weldTips = [], glints = []; let nCh = 1;
      const lampOf = new Map(), hazardOf = new Map(); for (const l of level.lamps) if (l.prop != null) lampOf.set(l.prop, l); for (const h of level.hazards) if (h.prop != null) hazardOf.set(h.prop, h);
      const solid = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mats[mat]); m.castShadow = m.receiveShadow = true; geos.add(geo); parent.add(m); return m; };
      const glintMesh = (list, parent) => {
        const n = list.length, p = new Float32Array(n * 18), c = new Float32Array(n * 18), s = new Float32Array(n * 24), Q = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
        list.forEach((g, i) => { for (let k = 0; k < 6; k++) { const o = i * 6 + k; p.set(g.p, o * 3); c.set(g.c, o * 3); s[o * 4] = Q[k * 2]; s[o * 4 + 1] = Q[k * 2 + 1]; s[o * 4 + 2] = g.s; s[o * 4 + 3] = g.ch; } });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4)); geos.add(g);
        const m = new THREE.Mesh(g, mats.glint); m.frustumCulled = false; m.renderOrder = 5; parent.add(m);
      };
      const X = {
        ch(r = 0, g = 0, b = 0) { const c = Math.min(nCh++, N_CH - 1); X.set(c, r, g, b); return c; },
        set(c, r, g, b) { c *= 3; ch[c] = r; ch[c + 1] = g; ch[c + 2] = b; },
        lampCh(l) { let c = byLamp.get(l); if (!c) { byLamp.set(l, c = X.ch(1, 1, 1)); links.push({ l, c, k: 0 }); } return c; },
        /** [channel, white-hot lens colour, raw colour] of the lamp carried by prop p */
        lamp(p, w = .3) { const l = lampOf.get(p.id), raw = l ? C(l.color) : P.lamp; return [l ? X.lampCh(l) : X.steady, hot(raw, 2.6, w), raw]; },
        has: p => lampOf.has(p.id), hazard: p => hazardOf.get(p.id) || { aim: p.rot, shots: 0, phase: 'off', flash: 0, dead: false },
        follow(c, from, k) { const e = links.find(q => q.c === from); links.push({ l: e ? e.l : null, c, k }); },
        glint(x, y, z, s, c, chn, parent) { const m = M, g = { p: parent ? [x, y, z] : [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]], s, c, ch: chn }; parent ? glintMesh([g], parent) : glints.push(g); },
        node(p) { const n = new THREE.Group(); n.position.set(p.x, 0, p.z); n.rotation.y = p.rot || 0; group.add(n); return n; },
        mesh(fn, parent, mat = 'prop') { const b = B, m = M, g = GROUND, e = EM, f = FL; B = PART; B.n = 0; M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; GROUND = -9; EM = FL = 0; fn(); const geo = B.geometry(); B = b; M = m; GROUND = g; EM = e; FL = f; return solid(geo, mat, parent); },
        clone: (m, parent) => solid(m.geometry, 'prop', parent), anim: fn => anims.push(fn),
        tips(p) { const t = [0, 1].map(() => ({ x: p.x, y: 1, z: p.z, on: false })); weldTips.push(...t); return t; },
      };
      X.steady = X.ch(1, 1, 1); X.hum = X.ch(1, 1, 1); X.blink = X.ch(1, 1, 1);
      const zones = new Map(), zone = k => { let z = zones.get(k); if (!z) zones.set(k, z = []); return z; }, base = .16 + .3 * (level.def.damage ?? .5), flush = mat => { if (B.n) solid(B.geometry(), mat, group); };
      for (const p of level.props) if (D[p.kind]) zone(p.area).push(() => { const rg = new RNG(p.seed || p.id + 1); RUST = clamp(base + rg.range(-.12, .15), 0, .8); push(p.x, 0, p.z, p.rot || 0); D[p.kind](p, rg, X); pop(); });
      for (const h of level.hazards) if (h.kind === 'jet') zone(h.area).push(() => { RUST = base + .15; jet(h, X); });
      for (const l of level.lamps) if (l.kind === 'post' && l.prop == null) zone(l.area).push(() => { RUST = base; post(l, X, level.streets.find(s => 's' + s.id === l.area)); });
      for (const d of level.doors) if (d.kind === 'barricade') zone('b' + d.id).push(() => { RUST = base; push(d.x, 0, d.z, d.axis === 'x' ? 0 : Math.PI / 2); barricade(d, new RNG(d.id * 31 + level.seed), X); pop(); });
      for (const z of zones.values()) { for (const fn of z) { GROUND = 0; fn(); } flush('prop'); }
      for (const d of level.doors) if (d.kind === 'gate') { RUST = base; push(d.x, 0, d.z, d.axis === 'x' ? 0 : Math.PI / 2); gate(d, new RNG(d.id + 9), X, level); pop(); flush('gate'); }
      accessKey(level, X); if (glints.length) glintMesh(glints, group); if (nCh > N_CH) console.warn('gear: out of light channels', nCh);
      return {
        group, weldTips, channels: nCh,
        update(dt, t, sim) {
          for (let i = 0; i < links.length; i++) { const e = links[i], v = e.l ? e.l.level ?? 1 : 1, q = e.k ? v * (.55 + .75 * ch[e.k * 3]) : v; X.set(e.c, q, q, q); }
          const h = .9 + .1 * Math.sin(t * 31), b = Math.sin(t * 5.2) > .2 ? 1 : .12; X.set(X.hum, h, h, h); X.set(X.blink, b, b, b); for (let i = 0; i < anims.length; i++) anims[i](dt, t, sim);
        },
        dispose() { for (const g of geos) g.dispose(); group.removeFromParent(); pool.push(mats); },
      };
    },
  };
}
