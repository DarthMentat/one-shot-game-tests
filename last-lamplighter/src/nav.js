// Walkable grid with heights, light-aware route finding and circle collision (pure).
import { MAN, clamp } from './data.js';
export const NC = .4; // cell size
const SQ = Math.SQRT2, DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
export class Nav {
  constructor(L) {
    this.L = L; const b = L.bounds; this.x0 = b.x0 - 1; this.z0 = b.z0 - 1; this.nx = Math.ceil((b.x1 + 1 - this.x0) / NC); this.nz = Math.ceil((b.z1 + 1 - this.z0) / NC); const n = this.n = this.nx * this.nz;
    this.F = new Uint8Array(n); this.H = new Float32Array(n); this.D = new Uint8Array(n); // F: free for a person, H: ground height, D: closed by something that can change
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.stamp = new Uint32Array(n); this.done = new Uint32Array(n); this.run = 0; this.heap = []; this.rebuild();
  }
  rebuild() {
    const { L, nx, nz } = this, r = MAN.r + .06; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = i + j * nx, x = this.x0 + (i + .5) * NC, z = this.z0 + (j + .5) * NC, h = L.hAt(x, z); this.H[k] = h; this.F[k] = h > -90 && L.hAt(x - r, z) > -90 && L.hAt(x + r, z) > -90 && L.hAt(x, z - r) > -90 && L.hAt(x, z + r) > -90 ? 1 : 0; }
    for (const s of L.solids) if (!s.dyn) this.mark(s, this.F, 0); this.refresh();
  }
  /** after a gate or a bridge moved */
  refresh() { this.D.fill(0); for (const s of this.L.solids) if (s.dyn && s.on) this.mark(s, this.D, 1); this.version = (this.version || 0) + 1; }
  mark(s, A, v) { const r = MAN.r + .04, i0 = Math.max(0, Math.floor((s.x0 - r - this.x0) / NC - .5) + 1), i1 = Math.min(this.nx - 1, Math.ceil((s.x1 + r - this.x0) / NC - .5) - 1), j0 = Math.max(0, Math.floor((s.z0 - r - this.z0) / NC - .5) + 1), j1 = Math.min(this.nz - 1, Math.ceil((s.z1 + r - this.z0) / NC - .5) - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = i + j * this.nx, y = this.H[k]; if (s.y0 < y + 2.4 && s.y1 > y + .3) A[k] = v; } }
  cell(x, z) { const i = Math.floor((x - this.x0) / NC), j = Math.floor((z - this.z0) / NC); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : i + j * this.nx; }
  free(k) { return k >= 0 && this.F[k] && !this.D[k]; }
  open(x, z) { return this.free(this.cell(x, z)); }
  X(k) { return this.x0 + (k % this.nx + .5) * NC; } Z(k) { return this.z0 + (Math.floor(k / this.nx) + .5) * NC; }
  /** nearest free cell */
  near(x, z, r = 3) { const c = this.cell(x, z); if (this.free(c)) return c; let b = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const k = this.cell(x + i * NC, z + j * NC); if (this.free(k)) { const d = Math.hypot(this.X(k) - x, this.Z(k) - z); if (d < bd) { bd = d; b = k; } } } return b; }
  push(k, f) { const h = this.heap; let i = h.length; h.push([f, k]); while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
  pop() { const h = this.heap, t = h[0], e = h.pop(); if (h.length) { h[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c; } } return t; }
  /** Dijkstra (goal < 0) or A*. cost(k) = multiplier >= 1 of a cell, or Infinity. Returns true when the goal was reached; read distances with dist(k) */
  search(s, goal, cost, max = 1e9) {
    this.run++; this.heap.length = 0; if (s < 0) return false; const { nx, H, run } = this, gx = goal >= 0 ? this.X(goal) : 0, gz = goal >= 0 ? this.Z(goal) : 0; this.g[s] = 0; this.from[s] = -1; this.stamp[s] = run; this.push(s, 0);
    while (this.heap.length) {
      const [, k] = this.pop(); if (this.done[k] === run) continue; this.done[k] = run; if (k === goal) return true; if (this.g[k] > max) return false; const i = k % nx, j = (k - i) / nx;
      for (let q = 0; q < 8; q++) {
        const a = i + DX[q], c = j + DZ[q]; if (a < 0 || c < 0 || a >= nx || c >= this.nz) continue; const m = a + c * nx; if (!this.free(m) || this.done[m] === run || Math.abs(H[m] - H[k]) > .42) continue; if (q > 3 && (!this.free(i + c * nx) || !this.free(a + j * nx))) continue;
        const w = cost ? cost(m) : 1; if (w === Infinity) continue; const d = this.g[k] + NC * (q > 3 ? SQ : 1) * w; if (this.stamp[m] !== run || d < this.g[m]) { this.stamp[m] = run; this.g[m] = d; this.from[m] = k; this.push(m, d + (goal >= 0 ? Math.hypot(this.X(m) - gx, this.Z(m) - gz) : 0)); }
      }
    }
    return goal < 0;
  }
  reached(k) { return k >= 0 && this.done[k] === this.run; }
  dist(k) { return this.reached(k) ? this.g[k] : Infinity; }
  /** straight walk possible? */
  line(ax, az, bx, bz, cost, lim = 1.6) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .18); let h = null; for (let i = 0; i <= n; i++) { const k = this.cell(ax + (bx - ax) * i / n, az + (bz - az) * i / n); if (!this.free(k)) return false; if (h != null && Math.abs(this.H[k] - h) > .42) return false; h = this.H[k]; if (cost && cost(k) > lim) return false; } return true; }
  /** route as a list of corner points, or null */
  path(ax, az, bx, bz, cost) {
    const s = this.near(ax, az), e = this.near(bx, bz); if (s < 0 || e < 0 || !this.search(s, e, cost)) return null; const pts = []; for (let k = e; k >= 0; k = this.from[k]) pts.push(k); pts.reverse(); const out = []; let i = 0;
    while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 22); while (j > i + 1) { let mx = 1.2; if (cost) for (let q = i; q <= j; q += 2) mx = Math.max(mx, cost(pts[q])); if (this.line(this.X(pts[i]), this.Z(pts[i]), this.X(pts[j]), this.Z(pts[j]), cost, mx * 1.05)) break; j--; } i = j; out.push({ x: this.X(pts[i]), z: this.Z(pts[i]) }); }
    if (!out.length) out.push({ x: bx, z: bz }); else if (e === this.cell(bx, bz)) { out[out.length - 1].x = bx; out[out.length - 1].z = bz; } return out;
  }
}
/** moves a circle by (dx,dz) against the solids and ledges of a level; returns true when something was hit */
export function slide(L, o, dx, dz, r = MAN.r, hh = 2.4) {
  let hit = false; const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .14)), y0 = o.y; dx /= n; dz /= n; const ok = (x, z) => { const e = r * .75; for (const [a, b] of [[0, 0], [e, 0], [-e, 0], [0, e], [0, -e]]) { const h = L.hAt(x + a, z + b); if (h < -90 || Math.abs(h - o.y) > .55) return false; } return true; };
  for (let s = 0; s < n; s++) {
    let x = o.x + dx, z = o.z + dz; for (const b of L.near(x, z)) {
      if (b.dyn && !b.on || b.y0 > o.y + hh || b.y1 < o.y + .3) continue; const px = clamp(x, b.x0, b.x1), pz = clamp(z, b.z0, b.z1), qx = x - px, qz = z - pz, d2 = qx * qx + qz * qz; if (d2 >= r * r) continue; hit = true;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; x += qx * k; z += qz * k; } else { const e = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z], m = Math.min(...e); if (m === e[0]) x = b.x0 - r; else if (m === e[1]) x = b.x1 + r; else if (m === e[2]) z = b.z0 - r; else z = b.z1 + r; }
    }
    if (!ok(x, z)) { hit = true; if (ok(x, o.z)) z = o.z; else if (ok(o.x, z)) x = o.x; else break; } o.x = x; o.z = z; o.y += (L.hAt(x, z) - o.y) * .5;
  }
  const h = L.hAt(o.x, o.z); if (h > -90) o.y += (h - o.y) * .5; void y0; return hit;
}
