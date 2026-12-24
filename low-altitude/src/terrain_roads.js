// Geometry of roads, runways, slabs and railways. Flat things are cut exactly along the triangles of the terrain, so they neither float nor flicker.
import { THREE, clamp } from './shared.js';

const G = 281, H0 = 140, ORDER = { dirt: 0, rail: 1, concrete: 2, taxi: 3, asphalt: 4, runway: 5 }, KIND = { dirt: 0, concrete: 1, taxi: 2, asphalt: 3, runway: 4, rail: 5 }, SHOULDER = { dirt: .25, asphalt: .45, rail: 0 }, MARK = { none: 0, H: 1, lines: 2, hazard: 3, cross: 4, grid: 5 }, PADK = { concrete: 10, asphalt: 11, metal: 12 };

/** cliffs: cells whose other diagonal is much flatter are cut the other way (no saw teeth along the edges); gentle cells keep the diagonal of L.h */
export const flipped = (h, o) => { const a = Math.abs(h[o + G + 1] - h[o]), b = Math.abs(h[o + 1] - h[o + G]); return a > .7 && a > b * 1.15; };

class Soup { // growing vertex list: position 3, normal 3, vR 4, vK 4
  constructor(n = 60000) { this.a = new Float32Array(n * 14); this.n = 0; }
  room(k) { if ((this.n + k) * 14 > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, (this.n + k) * 14)); b.set(this.a); this.a = b; } }
  v(x, y, z, nx, ny, nz, r0, r1, r2, r3, k0, k1, k2, k3) { const a = this.a, o = this.n++ * 14; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; a[o + 6] = r0; a[o + 7] = r1; a[o + 8] = r2; a[o + 9] = r3; a[o + 10] = k0; a[o + 11] = k1; a[o + 12] = k2; a[o + 13] = k3; }
  geometry() { const g = new THREE.BufferGeometry(), b = new THREE.InterleavedBuffer(this.a.slice(0, this.n * 14), 14), at = (n, o) => new THREE.InterleavedBufferAttribute(b, n, o); g.setAttribute('position', at(3, 0)); g.setAttribute('normal', at(3, 3)); g.setAttribute('aR', at(4, 6)); g.setAttribute('aK', at(4, 10)); g.computeBoundingSphere(); return g; }
}

// polygon clipping work space: vertices are [x, z, u, v, J]
let PA = Array.from({ length: 12 }, () => new Float32Array(5)), PB = Array.from({ length: 12 }, () => new Float32Array(5));
function clip(n, ax, az, bx, bz) { // keeps the left side of a -> b
  let m = 0; const ex = bx - ax, ez = bz - az; let p = PA[n - 1], dp = (p[0] - ax) * ez - (p[1] - az) * ex;
  for (let i = 0; i < n; i++) { const q = PA[i], dq = (q[0] - ax) * ez - (q[1] - az) * ex; if (dq >= 0 !== dp >= 0) { const k = dp / (dp - dq), o = PB[m++]; for (let c = 0; c < 5; c++) o[c] = p[c] + (q[c] - p[c]) * k; } if (dq >= 0) PB[m++].set(q); p = q; dp = dq; } const t = PA; PA = PB; PB = t; return m;
}
/** drapes the triangle a b c ([x,z,u,v,J]) over the terrain */
function drape(S, T, a, b, c, hw, len, k0, k2, k3, lift) {
  if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) { const t = b; b = c; c = t; }
  const { h, nor } = T, x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) + H0)), x1 = Math.min(G - 2, Math.floor(Math.max(a[0], b[0], c[0]) + H0)), z0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) + H0)), z1 = Math.min(G - 2, Math.floor(Math.max(a[1], b[1], c[1]) + H0));
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) for (let t = 0; t < 2; t++) {
    const X = i - H0, Z = j - H0, o = i + j * G, h0 = h[o], h1 = h[o + 1], h2 = h[o + G], h3 = h[o + G + 1], F = flipped(h, o); PA[0].set(a); PA[1].set(b); PA[2].set(c); let n = 3; // t = 0: (0,0) (1,1) (1,0); t = 1: (0,0) (0,1) (1,1); flipped: (0,0) (0,1) (1,0) and (1,0) (0,1) (1,1)
    const ax = F && t ? X + 1 : X, bx = F ? X : t ? X : X + 1, bz = Z + 1, cx = X + 1, cz = t ? Z + 1 : Z; n = clip(n, ax, Z, bx, bz); if (n) n = clip(n, bx, bz, cx, cz); if (n) n = clip(n, cx, cz, ax, Z);
    if (n < 3) continue; S.room(n * 3);
    const put = q => { const fx = q[0] - X, fz = q[1] - Z, y = F ? (t ? h3 + (h2 - h3) * (1 - fx) + (h1 - h3) * (1 - fz) : h0 + (h1 - h0) * fx + (h2 - h0) * fz) : t ? h0 + (h2 - h0) * fz + (h3 - h2) * fx : h0 + (h1 - h0) * fx + (h3 - h1) * fz, w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz, e = o * 3, f = e + G * 3; S.v(q[0], y + lift, q[1], nor[e] * w0 + nor[e + 3] * w1 + nor[f] * w2 + nor[f + 3] * w3, nor[e + 1] * w0 + nor[e + 4] * w1 + nor[f + 1] * w2 + nor[f + 4] * w3, nor[e + 2] * w0 + nor[e + 5] * w1 + nor[f + 2] * w2 + nor[f + 5] * w3, q[2], q[3], hw, len, k0, q[4], k2, k3); };
    for (let q = 1; q < n - 1; q++) { put(PA[0]); put(PA[q]); put(PA[q + 1]); }
  }
}

/** rounds the corners of a polyline and samples it about every `ds`; returns { p: [x,z,tx,tz,s] ..., len } */
export function samplePath(pts, w, ds = 1) {
  const q = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const a = pts[i - 1], b = pts[i], c = pts[i + 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]); if (la < .01 || lc < .01) continue; const cs = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (la * lc), r = Math.min(la * .48, lc * .48, w * 1.1); if (cs > .995) { q.push(b); continue; } const A = [b[0] + (a[0] - b[0]) / la * r, b[1] + (a[1] - b[1]) / la * r], C = [b[0] + (c[0] - b[0]) / lc * r, b[1] + (c[1] - b[1]) / lc * r]; for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; q.push([u * u * A[0] + 2 * u * t * b[0] + t * t * C[0], u * u * A[1] + 2 * u * t * b[1] + t * t * C[1]]); } } q.push(pts[pts.length - 1]);
  const out = []; let s = 0; for (let i = 0; i < q.length - 1; i++) { const a = q[i], b = q[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-4) continue; const n = Math.max(1, Math.ceil(l / ds)); for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 0, 0, s + l * k / n]); s += l; } const e = q[q.length - 1]; out.push([e[0], e[1], 0, 0, s]);
  for (let i = 0; i < out.length; i++) { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; out[i][2] = (b[0] - a[0]) / l; out[i][3] = (b[1] - a[1]) / l; } return { p: out, len: s };
}
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k); };

const flip = (a, b, c, n) => { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2]; return (y * w - z * v) * n[0] + (z * u - x * w) * n[1] + (x * v - y * u) * n[2] < 0; };
function box(S, x, y, z, tx, tz, hl, hw, hh, col, k0, sd) { // l along the tangent; only top and the four sides
  const nx = tz, nz = -tx, P = (a, b, c) => [x + tx * a * hl + nx * b * hw, y + c * hh, z + tz * a * hl + nz * b * hw]; S.room(30);
  const quad = (a, b, c, d, n) => { if (flip(a, b, c, n)) { const t = b; b = d; d = t; } for (const q of [a, b, c, a, c, d]) S.v(q[0], q[1], q[2], n[0], n[1], n[2], 0, 0, hw, hl, k0, 0, col, sd); };
  quad(P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), P(1, -1, 1), [0, 1, 0]); quad(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), [tx, 0, tz]); quad(P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1), P(-1, -1, -1), [-tx, 0, -tz]); quad(P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), P(-1, 1, -1), [nx, 0, nz]); quad(P(-1, -1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, -1, -1), [-nx, 0, -nz]);
}

/** T = { h: heights, nor: smooth normals, at(x,z) }. Returns { flat, solid } geometries (null when empty) */
export function buildRoads(L, T) {
  const flat = new Soup(), solid = new Soup(20000), roads = (L.roads || []).filter(r => r.pts && r.pts.length > 1).map((r, i) => ({ ...r, i, w: r.w || (r.kind === 'rail' ? 1.4 : 3), path: samplePath(r.pts, r.w || 2, 1), o: ORDER[r.kind] ?? 0 })).sort((a, b) => a.o - b.o || a.w - b.w);
  for (const r of roads) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of r.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } r.box = [x0 - r.w, x1 + r.w, z0 - r.w, z1 + r.w]; }
  const junction = (r, x, z, min) => { let J = 0; for (const q of roads) { if (q === r || q.o < min || x < q.box[0] - 2 || x > q.box[1] + 2 || z < q.box[2] - 2 || z > q.box[3] + 2) continue; for (let i = 1; i < q.pts.length; i++) { const d = segD(x, z, q.pts[i - 1], q.pts[i]) - q.w / 2; if (d < .9) J = Math.max(J, clamp(1 - (d - .1) / .7, 0, 1)); } if (J >= 1) break; } return J; };
  for (const r of roads) {
    const hw = r.w / 2, ho = hw + (SHOULDER[r.kind] ?? 0), P = r.path.p, len = r.path.len, k0 = KIND[r.kind] ?? 0, seed = (r.i * .377) % 1, a = r.pts[0], b = r.pts[r.pts.length - 1]; let num = 0; if (r.kind === 'runway') num = ((Math.round(Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 18 / Math.PI) + 35) % 36 + 36) % 36 + 1;
    const min = r.kind === 'asphalt' ? 4 : r.kind === 'dirt' ? 9 : r.kind === 'runway' ? 9 : r.kind === 'rail' ? 2 : 2, V = P.map(([x, z, tx, tz, s]) => [-1, 0, 1].map(k => { const X = x + tz * ho * k, Z = z - tx * ho * k; return new Float32Array([X, Z, ho * k, s, min > 5 ? 0 : junction(r, X, Z, min)]); })), lift = .012;
    for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 2; k++) { const A = V[i][k], B = V[i][k + 1], C = V[i + 1][k + 1], D = V[i + 1][k]; drape(flat, T, A, B, C, hw, len, k0, num, seed, lift); drape(flat, T, A, C, D, hw, len, k0, num, seed, lift); }
    if (r.kind === 'rail') { // raised ballast, sleepers, two rails; at level crossings only the rails remain
      const R = samplePath(r.pts, r.w * 3, .5).p, E = R.map(p => { const x = p[0], z = p[1], y = T.at(x, z), J = junction(r, x, z, 2) > .3 ? 1 : 0; return { x, z, y, nx: p[3], nz: -p[2], tx: p[2], tz: p[3], s: p[4], J }; });
      const strip = (o, y0, y1, w0, w1, n, k, sd) => { for (let i = 0; i < E.length - 1; i++) { const a = E[i], b = E[i + 1]; if (k < 21 && (a.J || b.J)) continue; solid.room(6); const v = (e, w, y) => solid.v(e.x + e.nx * (o + w), e.y + y, e.z + e.nz * (o + w), e.nx * n[0], n[1], e.nz * n[0], o + w, e.s, .5, r.path.len, k, 0, 0, sd); const pt = (e, w, y) => [e.x + e.nx * (o + w), e.y + y, e.z + e.nz * (o + w)], fl = flip(pt(a, w0, y0), pt(a, w1, y1), pt(b, w1, y1), [a.nx * n[0], n[1], a.nz * n[0]]); v(a, w0, y0); if (fl) { v(b, w1, y1); v(a, w1, y1); } else { v(a, w1, y1); v(b, w1, y1); } v(a, w0, y0); if (fl) { v(b, w0, y0); v(b, w1, y1); } else { v(b, w1, y1); v(b, w0, y0); } } };
      strip(0, .075, .075, -.36, .36, [0, 1], 20, 0); strip(0, .075, -.02, .36, .54, [.6, .8], 20, 0); strip(0, -.02, .075, -.54, -.36, [-.6, .8], 20, 0);
      let next = .1; for (let i = 0; i < E.length - 1; i++) { const a = E[i], b = E[i + 1], l = b.s - a.s; while (next < b.s) { const k = (next - a.s) / l; if (!a.J && !b.J) box(solid, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k + .08, a.z + (b.z - a.z) * k, a.nx, a.nz, .31, .06, .03, ((next * 7.31) % 1), 21, seed > .5 ? 1 : 0); next += .27; } }
      for (const o of [-.165, .165]) { strip(o, .165, .165, -.026, .026, [0, 1], 22, 0); strip(o, .165, .02, .026, .03, [1, .1], 22, 0); strip(o, .02, .165, -.03, -.026, [-1, .1], 22, 0); }
    }
  }
  for (const p of L.pads || []) { // slabs: top + chamfer; on uneven ground they are draped like roads
    const hw = p.w / 2, hd = p.d / 2, cs = Math.cos(p.yaw || 0), sn = Math.sin(p.yaw || 0), W = (u, v) => [p.x + u * cs + v * sn, p.z - u * sn + v * cs], k = PADK[p.kind] ?? 10, sd = MARK[p.mark] ?? 0; let lo = 1e9, hi = -1e9; const nu = Math.ceil(hw), nv = Math.ceil(hd); for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) { const q = W(hw * i / nu, hd * j / nv), y = T.at(q[0], q[1]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (hi - lo < .25) { const y = hi + .05, b = .05, n2 = [[0, 1], [1, 0], [0, -1], [-1, 0]]; solid.room(60); const v = (u, w, yy, n) => { const q = W(u, w), nx = n[0] * cs + n[2] * sn, nz = -n[0] * sn + n[2] * cs; solid.v(q[0], yy, q[1], nx, n[1], nz, u, w, hw, hd, k, 0, 0, sd); }, tri = (A, B, C, n) => { v(...A, n); v(...B, n); v(...C, n); };
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]], top = c.map(([a, e]) => [a * (hw - b), e * (hd - b), y]), mid = c.map(([a, e]) => [a * hw, e * hd, y - b]), bot = c.map(([a, e]) => [a * hw, e * hd, lo - .1]); tri(top[0], top[1], top[2], [0, 1, 0]); tri(top[0], top[2], top[3], [0, 1, 0]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = n2[i]; tri(mid[i], mid[j], top[j], [n[0] * .7, .71, n[1] * .7]); tri(mid[i], top[j], top[i], [n[0] * .7, .71, n[1] * .7]); tri(bot[i], bot[j], mid[j], [n[0], 0, n[1]]); tri(bot[i], mid[j], mid[i], [n[0], 0, n[1]]); } }
    else { const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, e]) => { const q = W(a * hw, e * hd); return new Float32Array([q[0], q[1], a * hw, e * hd, 0]); }); drape(flat, T, c[0], c[1], c[2], hw, hd, k, 0, sd, .02); drape(flat, T, c[0], c[2], c[3], hw, hd, k, 0, sd, .02); }
  }
  return { paths: roads.map(r => ({ p: r.path.p, w: r.w })), flat: flat.n ? flat.geometry() : null, solid: solid.n ? solid.geometry() : null };
}
