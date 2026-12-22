// Collision + navigation on a static grid (pure).
import { clamp } from './data.js';
const S = .3, M = .56; // cell size; clearance kept by path-following machines (the player's mech has r = .5)
export class Nav {
  constructor(L) {
    this.L = L; const b = L.bounds; this.x0 = b.x0; this.z0 = b.z0; this.nx = Math.ceil((b.x1 - b.x0) / S); this.nz = Math.ceil((b.z1 - b.z0) / S); const n = this.nx * this.nz;
    this.blk = new Uint8Array(n).fill(1); this.vis = new Uint8Array(n).fill(1); this.big = null; this.cost = new Uint8Array(n); this.door = new Int16Array(n); this.dist = new Int32Array(n); this.q = new Int32Array(n);
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.mark = new Uint32Array(n); this.closed = new Uint32Array(n); this.stamp = 0; this.heap = new Int32Array(n * 4); this.hk = new Float32Array(n * 4);
    // low solids (water, canals) stop machines but not sight or shots; everything else stops all three
    this.solids = []; for (const w of L.lots) this.solids.push({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, low: w.low, lot: w });
    for (const p of L.props) if (p.shape === 'circle') this.solids.push({ c: true, x: p.x, z: p.z, r: p.w / 2, x0: p.x - p.w / 2, x1: p.x + p.w / 2, z0: p.z - p.w / 2, z1: p.z + p.w / 2, prop: p }); else this.solids.push({ ...p.bb, prop: p });
    for (const z of L.walk) this.raster(z.x0, z.z0, z.x1, z.z1, 0, k => { this.blk[k] = 0; });
    this.vis.fill(0); this.open = new Uint8Array(this.blk);
    if (L.index === 2 || L.index === 5) this.big = new Uint8Array(this.blk);
    for (const s of this.solids) { this.stampSolid(s, M, this.blk, 1); if (!s.low) this.stampSolid(s, .06, this.vis, 1); if (this.big) this.stampSolid(s, 1.32, this.big, 1); }
    for (const s of this.solids) this.raster(s.x0 - .95, s.z0 - .95, s.x1 + .95, s.z1 + .95, 0, k => { if (this.cost[k] < 2) this.cost[k] = 2; });
    for (const h of L.hazards) if (h.kind !== 'turret') this.raster(h.x0 - .45, h.z0 - .45, h.x1 + .45, h.z1 + .45, 0, k => { this.cost[k] = 40; });
    this.doorBoxes = L.doors.map((d, i) => { const t = d.kind === 'gate' ? .22 : .42, bx = d.axis === 'x' ? { x0: d.x - d.w / 2, x1: d.x + d.w / 2, z0: d.z - t, z1: d.z + t } : { x0: d.x - t, x1: d.x + t, z0: d.z - d.w / 2, z1: d.z + d.w / 2 }; this.raster(bx.x0, bx.z0, bx.x1, bx.z1, .35, k => { this.door[k] = i + 1; }); bx.d = d; return bx; });
    const C = 2; this.bC = C; this.bnx = Math.ceil(this.nx * S / C) + 1; this.bnz = Math.ceil(this.nz * S / C) + 1; this.buckets = Array.from({ length: this.bnx * this.bnz }, () => []);
    for (const s of this.solids) this.eachBucket(s, b => b.push(s));
    this.seal(L.entry.x, L.entry.z);
  }
  eachBucket(s, f) { const C = this.bC; for (let i = Math.max(0, Math.floor((s.x0 - 1.4 - this.x0) / C)); i <= Math.min(this.bnx - 1, Math.floor((s.x1 + 1.4 - this.x0) / C)); i++) for (let j = Math.max(0, Math.floor((s.z0 - 1.4 - this.z0) / C)); j <= Math.min(this.bnz - 1, Math.floor((s.z1 + 1.4 - this.z0) / C)); j++) f(this.buckets[i + j * this.bnx]); }
  /** nooks that cannot be reached from the start count as blocked, so nobody plans a route from or into one */
  seal(x, z) { const n = this.blk.length, seen = new Uint8Array(n), q = this.q; let h = 0, t = 0; const a0 = this.nearestOpen(x, z); if (a0 < 0) return; seen[a0] = 1; q[t++] = a0; while (h < t) { const k = q[h++]; for (const m of [k - 1, k + 1, k - this.nx, k + this.nx]) if (m >= 0 && m < n && !seen[m] && !this.blk[m]) { seen[m] = 1; q[t++] = m; } } for (let k = 0; k < n; k++) if (!seen[k]) this.blk[k] = 1; this.reach = t; }
  /** a prop was destroyed: take it out of collision and re-raster the ground around it */
  remove(prop) {
    const s = this.solids.find(s => s.prop === prop); if (!s) return; this.solids.splice(this.solids.indexOf(s), 1); this.eachBucket(s, b => { const i = b.indexOf(s); if (i >= 0) b.splice(i, 1); });
    const R = 1.8, box = [s.x0 - R, s.z0 - R, s.x1 + R, s.z1 + R], keep = new Map(); this.raster(...box, 0, k => { keep.set(k, 1); this.blk[k] = this.open[k]; this.vis[k] = 0; if (this.big) this.big[k] = this.open[k]; });
    const only = (r, grid) => o => this.stampSolid(o, r, { set: 0 }, 1, k => { if (keep.has(k)) grid[k] = 1; });
    for (const o of this.solids) { if (o.x0 > s.x1 + 4 || o.x1 < s.x0 - 4 || o.z0 > s.z1 + 4 || o.z1 < s.z0 - 4) continue; only(M, this.blk)(o); if (!o.low) only(.06, this.vis)(o); if (this.big) only(1.32, this.big)(o); }
  }
  /** a round solid that appears during play (the landed dropship) */
  addCircle(x, z, r) { const s = { c: true, x, z, r, x0: x - r, x1: x + r, z0: z - r, z1: z + r, prop: { kind: 'ship' } }; this.solids.push(s); this.eachBucket(s, b => b.push(s)); this.stampSolid(s, M, this.blk, 1); this.stampSolid(s, .06, this.vis, 1); if (this.big) this.stampSolid(s, 1.32, this.big, 1); }
  /** first solid (or shut door) a small projectile at x,z touches, or null */
  solidAt(x, z, r = .06) { const b = this.buckets[clamp(Math.floor((x - this.x0) / this.bC), 0, this.bnx - 1) + clamp(Math.floor((z - this.z0) / this.bC), 0, this.bnz - 1) * this.bnx]; for (const s of b) { if (s.low) continue; if (s.c ? Math.hypot(x - s.x, z - s.z) < s.r + r : x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return s; } for (const s of this.doorBoxes) if (s.d.open < .75 && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r) return s; return null; }
  /** nearest open cell a body of radius r can really slide to from x,z (never one on the far side of a wall or prop) */
  exitCell(x, z, r = .46) { const k = this.idx(x, z); if (!this.blk[k]) return k; const ci = k % this.nx, cj = (k / this.nx) | 0, C = []; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue; const m = a + b * this.nx; if (!this.blk[m]) C.push([Math.hypot(this.cx(m) - x, this.cz(m) - z), m]); }
    C.sort((a, b) => a[0] - b[0]); const o = this.ghost ||= { x: 0, z: 0 }; for (let i = 0; i < C.length && i < 60; i++) { const tx = this.cx(C[i][1]), tz = this.cz(C[i][1]); o.x = x; o.z = z; for (let n = Math.ceil(C[i][0] / .06) + 6; n > 0; n--) { const dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz); if (l < .12) return C[i][1]; const st = Math.min(.06, l); o.x += dx / l * st; o.z += dz / l * st; this.resolve(o, r); } } return this.nearestOpen(x, z); }
  raster(x0, z0, x1, z1, m, f) { const i0 = clamp(Math.floor((x0 - m - this.x0) / S + .5), 0, this.nx - 1), i1 = clamp(Math.ceil((x1 + m - this.x0) / S - .5), 0, this.nx), j0 = clamp(Math.floor((z0 - m - this.z0) / S + .5), 0, this.nz - 1), j1 = clamp(Math.ceil((z1 + m - this.z0) / S - .5), 0, this.nz); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) f(i + j * this.nx, this.x0 + (i + .5) * S, this.z0 + (j + .5) * S); }
  stampSolid(s, r, grid, v, f) { const put = f || (k => { grid[k] = v; }); this.raster(s.x0, s.z0, s.x1, s.z1, r + S, (k, x, z) => { if (s.c) { if (Math.hypot(x - s.x, z - s.z) < s.r + r) put(k); } else { const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1); if (dx * dx + dz * dz < r * r || (dx === 0 && dz === 0)) put(k); } }); }
  idx(x, z) { return clamp(Math.floor((x - this.x0) / S), 0, this.nx - 1) + clamp(Math.floor((z - this.z0) / S), 0, this.nz - 1) * this.nx; }
  cx(k) { return this.x0 + (k % this.nx + .5) * S; } cz(k) { return this.z0 + (((k / this.nx) | 0) + .5) * S; }
  doorShut(k) { const d = this.door[k]; return d > 0 && this.L.doors[d - 1].open < .75; }
  doorLocked(k) { const d = this.door[k]; return d > 0 && this.L.doors[d - 1].locked; }
  hazard(x, z) { return this.cost[this.idx(x, z)] >= 40; }
  nearestOpen(x, z, grid = this.blk) { const k = this.idx(x, z); if (!grid[k]) return k; const ci = k % this.nx, cj = (k / this.nx) | 0; let best = -1, bd = 1e9; for (let r = 1; r < 9 && best < 0; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue; const m = a + b * this.nx; if (!grid[m]) { const d = Math.hypot(this.cx(m) - x, this.cz(m) - z); if (d < bd) { bd = d; best = m; } } } return best; }
  /** straight walkable line? avoidHaz also rejects hazard cells */
  walkable(x0, z0, x1, z1, avoidHaz = true, grid = this.blk) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / .14)); for (let i = 1; i <= n; i++) { const t = i / n, k = this.idx(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (grid[k] || (avoidHaz && this.cost[k] >= 40) || this.doorLocked(k)) { if (i * d / n < .3 && !this.doorLocked(k)) continue; return false; } } return true; }
  sees(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / .2)); for (let i = 1; i < n; i++) { const t = i / n, k = this.idx(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); if (this.vis[k] || this.doorShut(k)) return false; } return true; }
  /** push a circle out of all solids + shut doors. returns true if touched */
  resolve(e, r) { let hit = false; for (let it = 0; it < 3; it++) { let any = false; const b = this.buckets[clamp(Math.floor((e.x - this.x0) / this.bC), 0, this.bnx - 1) + clamp(Math.floor((e.z - this.z0) / this.bC), 0, this.bnz - 1) * this.bnx];
      for (const s of b) if (this.push(e, r, s)) any = true;
      for (const s of this.doorBoxes) if ((s.d.open < .75 || (e !== this.pilot && s.d.exit)) && this.push(e, r, s)) any = true;
      if (!any) break; hit = true; } return hit; }
  push(e, r, s) { if (s.c) { const dx = e.x - s.x, dz = e.z - s.z, d = Math.hypot(dx, dz), m = s.r + r; if (d >= m) return false; if (d < 1e-4) { e.x += m; return true; } e.x = s.x + dx / d * m; e.z = s.z + dz / d * m; return true; }
    const px = clamp(e.x, s.x0, s.x1), pz = clamp(e.z, s.z0, s.z1); let dx = e.x - px, dz = e.z - pz; const q = dx * dx + dz * dz; if (q >= r * r) return false;
    if (q > 1e-8) { const d = Math.sqrt(q); e.x = px + dx / d * r; e.z = pz + dz / d * r; } else { const l = e.x - s.x0, ri = s.x1 - e.x, t = e.z - s.z0, bo = s.z1 - e.z, m = Math.min(l, ri, t, bo); if (m === l) e.x = s.x0 - r; else if (m === ri) e.x = s.x1 + r; else if (m === t) e.z = s.z0 - r; else e.z = s.z1 + r; } return true; }
  /** BFS distance field from the survivor, used by all creatures */
  flow(x, z, maxD = 90) { const D = this.dist, q = this.q, nx = this.nx; D.fill(-1); const s = this.nearestOpen(x, z); if (s < 0) return; let h = 0, t = 0; q[t++] = s; D[s] = 0; while (h < t) { const k = q[h++], d = D[k]; if (d >= maxD) continue; const i = k % nx; if (i > 0) t = this._f(k - 1, d, t); if (i < nx - 1) t = this._f(k + 1, d, t); if (k >= nx) t = this._f(k - nx, d, t); if (k + nx < D.length) t = this._f(k + nx, d, t); } }
  _f(m, d, t) { if (this.dist[m] < 0 && !this.blk[m] && !this.doorShut(m)) { this.dist[m] = d + 1; this.q[t++] = m; } return t; }
  flowDir(x, z, out) { const nx = this.nx; let k = this.idx(x, z); if (this.dist[k] < 0) { k = this.nearestOpen(x, z); if (k < 0) return -1; if (this.dist[k] < 0) return -1; } let best = k, bd = this.dist[k]; const ci = k % nx, cj = (k / nx) | 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= nx || b >= this.nz) continue; const m = a + b * nx, d = this.dist[m]; if (d >= 0 && d < bd && this.walkable(x, z, this.cx(m), this.cz(m), false)) { bd = d; best = m; } } const dx = this.cx(best) - x, dz = this.cz(best) - z, l = Math.hypot(dx, dz) || 1; out.x = dx / l; out.z = dz / l; return this.dist[k] * S; }
  /** A* -> smoothed list of [x,z] or null */
  path(x0, z0, x1, z1, grid = this.blk) {
    const s = grid === this.blk ? this.exitCell(x0, z0) : this.nearestOpen(x0, z0, grid), e = this.nearestOpen(x1, z1, grid); if (s < 0 || e < 0) return null; const st = ++this.stamp, nx = this.nx, ei = e % nx, ej = (e / nx) | 0, H = this.heap, K = this.hk; let n = 0;
    const hf = k => { const a = Math.abs(k % nx - ei), b = Math.abs(((k / nx) | 0) - ej); return Math.max(a, b) + .414 * Math.min(a, b); };
    const push = (k, f) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= f) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = k; K[i] = f; };
    const pop = () => { const r = H[0], k = H[--n], f = K[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= f) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = k; K[i] = f; return r; };
    this.mark[s] = st; this.g[s] = 0; this.from[s] = -1; push(s, hf(s)); let found = false;
    while (n > 0) { const k = pop(); if (this.closed[k] === st) continue; this.closed[k] = st; if (k === e) { found = true; break; } const i = k % nx, j = (k / nx) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nx || y >= this.nz) continue; const m = x + y * nx; if (grid[m] || this.closed[m] === st || this.doorLocked(m)) continue; if (a && b && (grid[i + a + j * nx] || grid[i + (j + b) * nx])) continue; const g = this.g[k] + (a && b ? 1.414 : 1) * (1 + this.cost[m] * .28); if (this.mark[m] !== st || g < this.g[m]) { this.mark[m] = st; this.g[m] = g; this.from[m] = k; if (n < H.length - 1) push(m, g + hf(m)); } } }
    if (!found) return null; const raw = []; for (let k = e; k >= 0; k = this.from[k]) raw.push([this.cx(k), this.cz(k)]); raw.reverse(); this.len = (raw.length - 1) * S * 1.15;
    const out = []; let a = 0; while (a < raw.length - 1) { let b = Math.min(raw.length - 1, a + 26); while (b > a + 1 && !this.walkable(raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--; out.push(raw[b]); a = b; } if (!out.length) out.push(raw[0]); else if (grid[this.idx(x0, z0)] && !this.walkable(x0, z0, out[0][0], out[0][1], false, grid)) out.unshift(raw[0]); return out;
  }
}
