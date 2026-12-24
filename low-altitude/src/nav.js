// Flight navigation: a layered occupancy grid (2 x 2 units, 8 altitudes) with A*, path smoothing, and a map of the tops of everything for the simpler enemy pilots.
import { clamp } from './data.js';
import { World } from './world.js';
export const NC = 112, CS = 2, NL = 8, Y0 = 1.15, DY = 1.55; const HN = 112, NN = NC * NC * NL, CLR = 1.2, CLY = .62;
const idx = v => clamp((v + HN) / CS | 0, 0, NC - 1), mid = i => i * CS - HN + CS / 2; export const layerY = k => Y0 + k * DY;
const DIRS = []; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) for (let k = -1; k <= 1; k++) DIRS.push([dx, dz, k, Math.hypot(dx * CS, dz * CS, k * DY * 1.35)]);

export class Nav {
  constructor(world) { this.w = world; this.occ = new Uint8Array(NN); this.near = new Uint8Array(NN); this.under = new Uint8Array(NC * NC); this.top = new Float32Array(NC * NC); this.danger = new Float32Array(NC * NC); this.g = new Float32Array(NN); this.from = new Int32Array(NN); this.gen = new Uint32Array(NN); this.done = new Uint32Array(NN); this.run = 0; this.heap = new Int32Array(NN * 2); this.key = new Float32Array(NN * 2); this.rebuild(0, 0, NC - 1, NC - 1); }
  /** recompute cells i0..i1, j0..j1 (after something was destroyed) */
  rebuild(i0, j0, i1, j1) {
    const w = this.w, L = NC * NC;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = mid(i), z = mid(j), h = Math.max(w.ground(x, z), w.ground(x - 1, z - 1), w.ground(x + 1, z - 1), w.ground(x - 1, z + 1), w.ground(x + 1, z + 1)), c = j * NC + i; this.top[c] = h; this.under[c] = 0; const edge = Math.max(Math.abs(x), Math.abs(z)) > 107; for (let k = 0; k < NL; k++) this.occ[k * L + c] = edge || h + .8 > layerY(k) ? 1 : 0; }
    const seen = new Set(), x0 = mid(i0) - 1, x1 = mid(i1) + 1, z0 = mid(j0) - 1, z1 = mid(j1) + 1;
    for (const list of w.boxes.values()) for (const b of list) { const [ex, ez] = World.ext(b); if (b.x + ex + CLR < x0 || b.x - ex - CLR > x1 || b.z + ez + CLR < z0 || b.z - ez - CLR > z1) continue; const a0 = Math.max(i0, idx(b.x - ex - CLR)), a1 = Math.min(i1, idx(b.x + ex + CLR)), c0 = Math.max(j0, idx(b.z - ez - CLR)), c1 = Math.min(j1, idx(b.z + ez + CLR));
      for (let j = c0; j <= c1; j++) for (let i = a0; i <= a1; i++) { const px = mid(i) - b.x, pz = mid(j) - b.z, dx = Math.max(0, Math.abs(px * b.c - pz * b.s) - b.hx), dz = Math.max(0, Math.abs(px * b.s + pz * b.c) - b.hz); if (dx * dx + dz * dz > CLR * CLR) continue; const c = j * NC + i, lo = b.y - b.hy, hi = b.y + b.hy; if (hi > this.top[c]) this.top[c] = hi; if (b.e.cat.link && lo > this.w.ground(b.x, b.z) + 2.4) this.under[c] = 1; for (let k = 0; k < NL; k++) { const y = layerY(k); if (y + CLY > lo && y - CLY < hi) this.occ[k * L + c] = 1; } } }
    for (let k = 0; k < NL; k++) for (let j = Math.max(0, j0 - 1); j <= Math.min(NC - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(NC - 1, i1 + 1); i++) { let n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = i + a, r = j + b; if (q < 0 || r < 0 || q >= NC || r >= NC || this.occ[k * L + r * NC + q]) n++; } this.near[k * L + j * NC + i] = n; }
  }
  touch(e) { const r = Math.max(e.cat.w, e.cat.d) / 2 + 2; this.rebuild(idx(e.x - r), idx(e.z - r), idx(e.x + r), idx(e.z + r)); }
  topAt(x, z) { return this.top[idx(z) * NC + idx(x)]; }
  /** highest top on the way from (x,z) along (dx,dz) for `len` units */
  topAhead(x, z, dx, dz, len) { let h = -9; for (let s = 0; s <= len; s += 1.7) h = Math.max(h, this.topAt(x + dx * s, z + dz * s)); return h; }
  free(x, y, z) { return !this.occ[clamp(Math.round((y - Y0) / DY), 0, NL - 1) * NC * NC + idx(z) * NC + idx(x)]; }
  clear(ax, ay, az, bx, by, bz) { const n = Math.ceil(Math.hypot(bx - ax, bz - az, (by - ay) * 1.3) / .9); for (let i = 1; i <= n; i++) { const t = i / n; if (!this.free(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return false; } return true; }
  snap(x, y, z) { // nearest free cell: up first, then around
    const L = NC * NC, i = idx(x), j = idx(z), k = clamp(Math.round((y - Y0) / DY), 0, NL - 1); for (let r = 0; r < 9; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const q = i + a, s = j + b; if (q < 0 || s < 0 || q >= NC || s >= NC) continue; for (let d = 0; d < NL; d++) { if (k + d < NL && !this.occ[(k + d) * L + s * NC + q]) return (k + d) * L + s * NC + q; if (d && k - d >= 0 && !this.occ[(k - d) * L + s * NC + q]) return (k - d) * L + s * NC + q; } } return -1; }
  /** list of points [{x,y,z}] from a to b, smoothed; null when there is no way. low: how much low flight is liked (0..1) */
  path(ax, ay, az, bx, by, bz, low = 1, max = 60000) {
    const L = NC * NC, s = this.snap(ax, ay, az), e = this.snap(bx, by, bz); if (s < 0 || e < 0) return null; const run = ++this.run, { g, from, gen, done, heap, key } = this; let n = 0;
    const ei = e % NC, ej = (e % L) / NC | 0, ek = e / L | 0, hh = (i, j, k) => { const a = Math.abs(i - ei), b = Math.abs(j - ej); return (Math.max(a, b) + .414 * Math.min(a, b)) * CS * 1.12 + Math.abs(k - ek) * .6; };
    const push = (id, f) => { let i = n++; while (i > 0) { const p = i - 1 >> 1; if (key[p] <= f) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = id; key[i] = f; };
    const pop = () => { const r = heap[0], id = heap[--n], f = key[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && key[c + 1] < key[c]) c++; if (key[c] >= f) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = id; key[i] = f; return r; };
    g[s] = 0; gen[s] = run; from[s] = -1; push(s, hh(s % NC, (s % L) / NC | 0, s / L | 0)); let count = 0, found = false;
    while (n && count++ < max) { const c = pop(); if (done[c] === run) continue; done[c] = run; if (c === e) { found = true; break; } const i = c % NC, j = (c % L) / NC | 0, k = c / L | 0;
      for (const d of DIRS) { const a = i + d[0], b = j + d[1], m = k + d[2]; if (a < 0 || b < 0 || m < 0 || a >= NC || b >= NC || m >= NL) continue; const q = m * L + b * NC + a; if (this.occ[q] || done[q] === run) continue; if (d[0] && d[1] && (this.occ[m * L + j * NC + a] || this.occ[m * L + b * NC + i])) continue; const fl = b * NC + a, cost = d[3] * (1 + m * .055 * low + this.near[q] * .06 + this.danger[fl]) * (this.under[fl] && m < 3 ? .72 : 1), v = g[c] + cost; if (gen[q] !== run || v < g[q]) { g[q] = v; gen[q] = run; from[q] = c; if (n < heap.length - 1) push(q, v + hh(a, b, m)); } } }
    if (!found) return null; const cells = []; for (let c = e; c >= 0; c = from[c]) cells.push(c); cells.reverse(); const P = cells.map(c => ({ x: mid(c % NC), y: layerY(c / L | 0), z: mid((c % L) / NC | 0) })); this.lastCost = g[e];
    // string pulling
    const out = [P[0]]; let a = 0; while (a < P.length - 1) { let b = Math.min(P.length - 1, a + 14); while (b > a + 1 && !this.clear(P[a].x, P[a].y, P[a].z, P[b].x, P[b].y, P[b].z)) b--; out.push(P[b]); a = b; } return out;
  }
  reach(ax, ay, az, bx, by, bz) { return !!this.path(ax, ay, az, bx, by, bz, .3); }
}
