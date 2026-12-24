// Solid world: height field + yaw-turned boxes in a spatial hash (static things) + the hulls of big moving machines. All tests are swept, nothing tunnels.
import { clamp } from './data.js';
export const G = 281, HG = 140; // height grid
const CELL = 4, N = 70;

export class World {
  constructor(L) { this.L = L; this.cells = Array.from({ length: N * N }, () => []); this.stamp = 0; this.movers = []; this.boxes = new Map(); this.hit = { t: 1, nx: 0, ny: 1, nz: 0, e: null, terrain: false, x: 0, y: 0, z: 0 }; }
  /** terrain height; ground() also counts the water surface */
  h(x, z) { return this.L.h(x, z); }
  ground(x, z) { const h = this.L.h(x, z), w = this.L.waterY; return w !== null && w > h ? w : h; }
  isWater(x, z) { return this.L.waterY !== null && this.L.h(x, z) < this.L.waterY - .02; }
  normal(x, z, o) { const e = .6, a = this.ground(x + e, z) - this.ground(x - e, z), b = this.ground(x, z + e) - this.ground(x, z - e), l = 1 / Math.hypot(a, 2 * e, b); o.nx = -a * l; o.ny = 2 * e * l; o.nz = -b * l; return o; }
  /** world box of one hull of an entity */
  static box(e, h, o = {}) { const c = Math.cos(e.yaw || 0), s = Math.sin(e.yaw || 0), a = (e.yaw || 0) + (h[6] || 0), k = e.scale || 1; o.x = e.x + (h[0] * c + h[2] * s) * k; o.y = e.y + h[1] * k; o.z = e.z + (-h[0] * s + h[2] * c) * k; o.hx = h[3] * k; o.hy = h[4] * k; o.hz = h[5] * k; o.c = Math.cos(a); o.s = Math.sin(a); o.e = e; o.m = 0; return o; }
  put(e, hulls = e.cat.hulls) { this.take(e); const list = []; for (const h of hulls) { const b = World.box(e, h); list.push(b); this.each(b, 0, c => c.push(b)); } this.boxes.set(e, list); return list; }
  take(e) { const list = this.boxes.get(e); if (!list) return; for (const b of list) this.each(b, 0, c => { const i = c.indexOf(b); if (i >= 0) { c[i] = c[c.length - 1]; c.pop(); } }); this.boxes.delete(e); }
  /** burnt remains: only the lowest part stays solid */
  shrink(e, f) { const top = e.cat.h * f, hs = []; for (const h of e.cat.hulls) { const y0 = h[1] - h[4]; if (y0 > top * .8) continue; const y1 = Math.min(h[1] + h[4], top); hs.push([h[0], (y0 + y1) / 2, h[2], h[3] * .92, Math.max(.05, (y1 - y0) / 2), h[5] * .92, h[6] || 0]); } this.put(e, hs); }
  static ext(b) { const c = Math.abs(b.c), s = Math.abs(b.s); return [b.hx * c + b.hz * s, b.hx * s + b.hz * c]; }
  each(b, r, f) { const [ex, ez] = World.ext(b), i0 = clamp((b.x - ex - r + HG) / CELL | 0, 0, N - 1), i1 = clamp((b.x + ex + r + HG) / CELL | 0, 0, N - 1), j0 = clamp((b.z - ez - r + HG) / CELL | 0, 0, N - 1), j1 = clamp((b.z + ez + r + HG) / CELL | 0, 0, N - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(this.cells[j * N + i]); }

  /** first contact of a ball of radius r moving from a to b; null = free. skip: entity to ignore. opt.noTerrain, opt.noMovers */
  seg(ax, ay, az, bx, by, bz, r, skip = null, opt = 0) {
    const H = this.hit; H.t = 2; H.e = null; H.terrain = false; const st = ++this.stamp;
    const i0 = clamp((Math.min(ax, bx) - r + HG) / CELL | 0, 0, N - 1), i1 = clamp((Math.max(ax, bx) + r + HG) / CELL | 0, 0, N - 1), j0 = clamp((Math.min(az, bz) - r + HG) / CELL | 0, 0, N - 1), j1 = clamp((Math.max(az, bz) + r + HG) / CELL | 0, 0, N - 1), long = (i1 - i0) * (j1 - j0) > 12, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (long) { const px = (i + .5) * CELL - HG - ax, pz = (j + .5) * CELL - HG - az; if (Math.abs(px * dz - pz * dx) / len > r + 3) continue; }
      const c = this.cells[j * N + i]; for (let k = 0; k < c.length; k++) { const b = c[k]; if (b.m === st) continue; b.m = st; if (b.e !== skip) this.boxSeg(b, ax, ay, az, bx, by, bz, r); }
    }
    if (!(opt & 2)) for (const e of this.movers) { if (e === skip) continue; const R = e.solidR + r; if (Math.abs(e.y - (ay + by) / 2) > R + Math.abs(by - ay)) continue; const u = clamp(((e.x - ax) * dx + (e.z - az) * dz) / (len * len), 0, 1); if (Math.hypot(ax + dx * u - e.x, az + dz * u - e.z) > R) continue; for (const h of e.hullsNow || e.cat.hulls) this.boxSeg(World.box(e, h, MB), ax, ay, az, bx, by, bz, r); }
    if (!(opt & 1)) { const l3 = Math.hypot(dx, by - ay, dz), n = Math.max(1, Math.ceil(l3 / .6)); let pt = 0; for (let k = 1; k <= n; k++) { const t = k / n; if (t - 1 / n > H.t) break; if (ay + (by - ay) * t - r < this.ground(ax + dx * t, az + dz * t)) { let a = pt, b = t; for (let q = 0; q < 5; q++) { const m = (a + b) / 2; if (ay + (by - ay) * m - r < this.ground(ax + dx * m, az + dz * m)) b = m; else a = m; } if (a < H.t) { H.t = a; H.e = null; H.terrain = true; this.normal(ax + dx * b, az + dz * b, H); } break; } pt = t; } }
    if (H.t > 1) return null; H.x = ax + dx * H.t; H.y = ay + (by - ay) * H.t; H.z = az + dz * H.t; return H;
  }
  boxSeg(b, ax, ay, az, bx, by, bz, r) {
    let px = ax - b.x, pz = az - b.z, qx = bx - b.x, qz = bz - b.z; const ox = px * b.c - pz * b.s, oz = px * b.s + pz * b.c, ex = qx * b.c - qz * b.s, ez = qx * b.s + qz * b.c, oy = ay - b.y, ey = by - b.y;
    let t0 = -1, t1 = 2, ax_ = 0, sg = 1; const hx = b.hx + r, hy = b.hy + r, hz = b.hz + r;
    for (let k = 0; k < 3; k++) { const o = k === 0 ? ox : k === 1 ? oy : oz, d = (k === 0 ? ex : k === 1 ? ey : ez) - o, h = k === 0 ? hx : k === 1 ? hy : hz; if (Math.abs(d) < 1e-9) { if (o < -h || o > h) return; continue; } let a = (-h - o) / d, c = (h - o) / d, s = -1; if (a > c) { const q = a; a = c; c = q; s = 1; } if (a > t0) { t0 = a; ax_ = k; sg = s; } if (c < t1) t1 = c; if (t0 > t1) return; }
    if (t1 < 0 || t0 > 1) return; const H = this.hit;
    if (t0 < 0) { // already inside: leave by the nearest face
      const dx = hx - Math.abs(ox), dy = hy - Math.abs(oy), dz = hz - Math.abs(oz); t0 = 0; if (dy < dx && dy < dz) { ax_ = 1; sg = oy < 0 ? -1 : 1; } else if (dx < dz) { ax_ = 0; sg = ox < 0 ? -1 : 1; } else { ax_ = 2; sg = oz < 0 ? -1 : 1; } H.in = Math.min(dx, dy, dz); } else H.in = 0;
    if (t0 >= H.t) return; H.t = t0; H.e = b.e; H.terrain = false; if (ax_ === 1) { H.nx = 0; H.ny = sg; H.nz = 0; } else if (ax_ === 0) { H.nx = b.c * sg; H.ny = 0; H.nz = -b.s * sg; } else { H.nx = b.s * sg; H.ny = 0; H.nz = b.c * sg; } H.inside = H.in;
  }
  /** can a see b? target = entity at the far end that does not count */
  los(ax, ay, az, bx, by, bz, target = null, skip = null) { const h = this.seg(ax, ay, az, bx, by, bz, .05, skip); return !h || h.e === target && target !== null || h.t > .985; }
  /** everything solid in reach of a point, f(entity, distance to its nearest box) */
  near(x, y, z, r, f) { const st = ++this.stamp, seen = NEAR; seen.clear(); const i0 = clamp((x - r + HG) / CELL | 0, 0, N - 1), i1 = clamp((x + r + HG) / CELL | 0, 0, N - 1), j0 = clamp((z - r + HG) / CELL | 0, 0, N - 1), j1 = clamp((z + r + HG) / CELL | 0, 0, N - 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const b of this.cells[j * N + i]) { if (b.m === st) continue; b.m = st; const d = World.dist(b, x, y, z); if (d < r) { const o = seen.get(b.e); if (o === undefined || d < o) seen.set(b.e, d); } } for (const [e, d] of [...seen]) f(e, d); }
  static dist(b, x, y, z) { const px = x - b.x, pz = z - b.z, dx = Math.max(0, Math.abs(px * b.c - pz * b.s) - b.hx), dz = Math.max(0, Math.abs(px * b.s + pz * b.c) - b.hz), dy = Math.max(0, Math.abs(y - b.y) - b.hy); return Math.hypot(dx, dy, dz); }
  /** top of whatever stands here (terrain, water or a building), looking down from y */
  top(x, z, from = 99) { let h = this.ground(x, z); const c = this.cells[clamp((z + HG) / CELL | 0, 0, N - 1) * N + clamp((x + HG) / CELL | 0, 0, N - 1)]; for (const b of c) { if (b.y - b.hy > from) continue; const px = x - b.x, pz = z - b.z; if (Math.abs(px * b.c - pz * b.s) < b.hx && Math.abs(px * b.s + pz * b.c) < b.hz) h = Math.max(h, b.y + b.hy); } return h; }
}
const MB = {}, NEAR = new Map();
