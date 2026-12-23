// Collision + navigation (pure). The cat walks on layered surfaces: every grid cell holds up to 4 standable heights. Walking joins neighbouring surfaces,
// everything else goes through jump(), the very function the Space key uses, so the autopilot can only plan what the cat can really do.
import { CAT, agility, clamp } from './data.js';
const S = .25, N4 = 4, R = .3, RB = .15, ST = CAT.step; // cell size; clearance walking / balancing
const OK = 1, LOW = 2, NARROW = 4, NEAR = 8, D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const isDoor = s => !!(s.door || (s.prop && ((s.prop.kind === 'gate' && !s.prop.shut) || s.prop.leaves)));
const rd = (s, x, z) => { const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1); return dx * dx + dz * dz; };

export class Nav {
  constructor(L) {
    this.L = L; const b = L.bounds; this.x0 = b.x0; this.z0 = b.z0; this.nx = Math.ceil((b.x1 - b.x0) / S); this.nz = Math.ceil((b.z1 - b.z0) / S); const n = this.n = this.nx * this.nz;
    this.C = 1.5; this.bnx = Math.ceil(this.nx * S / this.C) + 1; this.bnz = Math.ceil(this.nz * S / this.C) + 1; this.buckets = Array.from({ length: this.bnx * this.bnz }, () => []);
    this.solids = L.solids; for (const s of this.solids) this.eachBucket(s, .8, q => q.push(s)); this.doors = this.solids.filter(isDoor);
    this.fl = new Float32Array(n).fill(NaN); this.cost = new Uint8Array(n); this.door = new Uint8Array(n); this.road = new Uint8Array(n); this.blk2 = new Uint8Array(n).fill(1);
    for (const w of L.walk) this.raster(w, 0, k => { this.fl[k] = w.y; this.blk2[k] = 0; }); for (const o of L.outer) this.raster(o, 0, k => { this.blk2[k] = 0; });
    for (const f of L.floors) this.raster(f, 0, k => { if (!Number.isNaN(this.fl[k])) this.fl[k] = f.y; if (f.kind === 'road') { this.road[k] = 1; this.cost[k] = 2; } else this.blk2[k] = 1; });
    for (const h of L.hazards) { if (h.kind === 'gutter') this.raster(h, .1, k => { this.cost[k] = h.pit ? 30 : 9; }); else if (h.kind !== 'topple') this.raster({ x0: h.x - h.r, x1: h.x + h.r, z0: h.z - h.r, z1: h.z + h.r }, 0, (k, x, z) => { if (Math.hypot(x - h.x, z - h.z) < h.r + .2) this.cost[k] = h.kind === 'drop' ? 26 : 12; }); }
    this.Y = new Float32Array(n * N4); this.F = new Uint8Array(n * N4); this.base = Uint8Array.from(this.blk2);
    for (const s of this.solids) this.stamp2(s); this.doors.forEach((s, i) => this.raster(s, R, k => { this.door[k] = i + 1; }));
    for (let k = 0; k < n; k++) this.cell(k);
    const m = n * N4; this.g = new Float32Array(m); this.from = new Int32Array(m); this.via = new Array(m); this.mark = new Uint32Array(m); this.closed = new Uint32Array(m); this.stamp = 0; this.H = new Int32Array(m * 2); this.K = new Float32Array(m * 2); this.links = new Map();
    this.g2 = new Float32Array(n); this.from2 = new Int32Array(n); this.mark2 = new Uint32Array(n); this.closed2 = new Uint32Array(n);
  }
  eachBucket(s, m, f) { const C = this.C; for (let i = Math.max(0, Math.floor((s.x0 - m - this.x0) / C)); i <= Math.min(this.bnx - 1, Math.floor((s.x1 + m - this.x0) / C)); i++) for (let j = Math.max(0, Math.floor((s.z0 - m - this.z0) / C)); j <= Math.min(this.bnz - 1, Math.floor((s.z1 + m - this.z0) / C)); j++) f(this.buckets[i + j * this.bnx]); }
  near(x, z) { return this.buckets[clamp(Math.floor((x - this.x0) / this.C), 0, this.bnx - 1) + clamp(Math.floor((z - this.z0) / this.C), 0, this.bnz - 1) * this.bnx]; }
  raster(r, m, f) { const i0 = clamp(Math.floor((r.x0 - m - this.x0) / S + .5), 0, this.nx), i1 = clamp(Math.ceil((r.x1 + m - this.x0) / S - .5), 0, this.nx), j0 = clamp(Math.floor((r.z0 - m - this.z0) / S + .5), 0, this.nz), j1 = clamp(Math.ceil((r.z1 + m - this.z0) / S - .5), 0, this.nz); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) f(i + j * this.nx, this.x0 + (i + .5) * S, this.z0 + (j + .5) * S); }
  stamp2(s) { if (s.on && !isDoor(s) && s.y0 < 1.9 && s.y1 > .2) this.raster(s, .5, (k, x, z) => { if (rd(s, x, z) < .19) this.blk2[k] = 1; }); }
  idx(x, z) { return clamp(Math.floor((x - this.x0) / S), 0, this.nx - 1) + clamp(Math.floor((z - this.z0) / S), 0, this.nz - 1) * this.nx; }
  cx(k) { return this.x0 + (k % this.nx + .5) * S; } cz(k) { return this.z0 + (((k / this.nx) | 0) + .5) * S; }

  // ---- continuous geometry: used by the physics, by jump() and to fill the grid ------------------------------------
  /** height of the ground (street, pavement, pit), NaN where the cat may not go */
  floor(x, z) { return x < this.x0 || z < this.z0 ? NaN : this.fl[this.idx(x, z)]; }
  /** highest surface under x,z that is not above y + step */
  ground(x, z, y) { let g = this.floor(x, z); if (Number.isNaN(g) || g > y + ST) return NaN; for (const s of this.near(x, z)) if (s.on && s.stand && s.y1 > g && s.y1 <= y + ST && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) g = s.y1; return g; }
  support(x, z, y) { for (const s of this.near(x, z)) if (s.on && s.stand && Math.abs(s.y1 - y) < .06 && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s; return null; }
  narrowAt(x, z, y) { const s = this.support(x, z, y); return !!s && Math.min(s.x1 - s.x0, s.z1 - s.z0) < .62 && s.y1 > this.floor(x, z) + .02 && !this.wideNext(s, x, z, y); }
  wideNext(s, x, z, y) { const v = s.x1 - s.x0 > s.z1 - s.z0; for (const k of [-.42, .42]) { const g = this.ground(v ? x : x + k, v ? z + k : z, y); if (!(g > y - .1)) return false; } return true; }
  /** 0 = blocked, 1 = room to stand, 2 = only crouching */
  room(x, z, y, r = R) { let low = 1; const rr = r * r; for (const s of this.near(x, z)) { if (!s.on || s.y1 <= y + ST || s.y0 >= y + CAT.stand || rd(s, x, z) >= rr) continue; if (s.y0 < y + CAT.low) return 0; low = 2; } return low; }
  /** pushes a standing cylinder out of everything beside it; returns the solid it touched last */
  resolve(e, r, h) { let hit = null; for (let it = 0; it < 4; it++) { let any = false; for (const s of this.near(e.x, e.z)) { if (!s.on || s.y1 <= e.y + ST || s.y0 >= e.y + h) continue; const px = clamp(e.x, s.x0, s.x1), pz = clamp(e.z, s.z0, s.z1), dx = e.x - px, dz = e.z - pz, q = dx * dx + dz * dz; if (q >= r * r - 1e-7) continue; any = true; hit = s; if (q > 1e-9) { const d = Math.sqrt(q); e.x = px + dx / d * r; e.z = pz + dz / d * r; } else { const a = e.x - s.x0, b = s.x1 - e.x, c = e.z - s.z0, d = s.z1 - e.z, m = Math.min(a, b, c, d); if (m === a) e.x = s.x0 - r; else if (m === b) e.x = s.x1 + r; else if (m === c) e.z = s.z0 - r; else e.z = s.z1 + r; } } if (!any) break; } return hit; }
  sees(x0, y0, z0, x1, y1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / .3)); for (let i = 1; i < n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t; for (const s of this.near(x, z)) if (s.on && y > s.y0 && y < s.y1 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) return false; } return true; }

  /** is there somewhere to land at x,z near the direction dx,dz? list of heights, lowest first */
  tops(x, z, dx, dz) { const f = this.floor(x, z), o = []; if (Number.isNaN(f)) return o; o.push(f); for (const s of this.near(x, z)) if (s.on && s.stand && s.y1 > f + .02 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) { const e = .13, X = x + dx * e, Z = z + dz * e, x2 = x - dx * e, z2 = z - dz * e; if ((X < s.x1 && X > s.x0 && Z > s.z0 && Z < s.z1 && x2 < s.x1 && x2 > s.x0 && z2 > s.z0 && z2 < s.z1) || Math.min(s.x1 - s.x0, s.z1 - s.z0) < .62) o.push(s.y1); } return o.sort((a, b) => a - b); }
  landable(x, z, y) { const s = this.support(x, z, y), nar = s && Math.min(s.x1 - s.x0, s.z1 - s.z0) < .62; return this.room(x, z, y, nar ? RB : R - .02) > 0; }
  /** flight from a to b: returns apex bonus A if the body passes over everything, else -1 */
  arc(x0, y0, z0, x1, y1, z1, p, top) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(10, Math.ceil((d + Math.abs(y1 - y0)) / .11)); for (let A = .28 + d * .1; A < 2.4; A += .16) { let ok = true, hi = -9;
      for (let i = 1; i < n && ok; i++) { const t = i / n, u = p >= 1 ? t ** p : 1 - (1 - t) ** (1 / p), x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = y0 + (y1 - y0) * t + 4 * A * t * (1 - t); hi = Math.max(hi, y); const f = this.floor(x, z); if (Number.isNaN(f)) { return -1; } if (y < f - .02 && t < .94) { ok = false; break; } for (const s of this.near(x, z)) if (s.on && s.y1 > y + .03 && s.y0 < y + .52 && rd(s, x, z) < .024) { ok = false; break; } }
      if (hi > top) return -1; if (ok) return A; } return -1;
  }
  /** what a leap from here in direction dx,dz does: {kind:'up'|'climb'|'across'|'down', x,y,z, A,p,T,...} or null */
  jump(x, y, z, dx, dz, ag) {
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; let up = null, across = null, down = null, broke = false; const top = y + ag.up + .55, mk = (kind, X, Z, Y, p, q) => { const A = this.arc(x, y, z, X, Y, Z, p, top); if (A < 0) return null; const D = Math.hypot(X - x, Z - z), hi = Math.max(.12, Y - y + A * .6); return { kind, x0: x, y0: y, z0: z, x: X, y: Y, z: Z, A, p, dx, dz, T: clamp(.2 + Math.sqrt(hi) * .24 + D * .055 + Math.max(0, y - Y) * .05, .3, .8), dist: D, ...q }; };
    for (let d = .3; d <= ag.range + .01; d += .1) {
      const X = x + dx * d, Z = z + dz * d, T = this.tops(X, Z, dx, dz); let same = false; for (const Y of T) if (Math.abs(Y - y) <= ST && this.landable(X, Z, Y)) same = true; if (!same) broke = true;
      for (const Y of T) { const h = Y - y; if (h > ST && h <= ag.climb && !up && (d < 1.75 || (d < ag.range * .8 && h < 1.3))) { if (!this.landable(X, Z, Y)) continue; if (h <= ag.up) up = mk('up', X, Z, Y, 1.7); if (!up && d < 1.1) up = this.climb(x, y, z, dx, dz, X, Y, Z); } }
      if (same && broke && !across) { const Y = T.filter(Y => Math.abs(Y - y) <= ST).pop(); across = mk('across', X, Z, Y, 1); }
      if (!down && !same) for (let i = T.length - 1; i >= 0; i--) { const Y = T[i]; if (Y < y - ST && Y > y - 4.2 && this.landable(X, Z, Y)) { down = mk('down', X, Z, Y, .62); if (down) break; } }
      if (up || (across && !up && d > 1.8)) break;
    }
    if (up && up.dist < 1.8) return up; return across || up || down;
  }
  climb(x, y, z, dx, dz, X, Y, Z) { // needs a climbable face straight ahead, all the way up
    let face = null; for (let d = .1; d < 1.05 && !face; d += .06) { const a = x + dx * d, b = z + dz * d; for (const s of this.near(a, b)) if (s.on && s.y1 > y + ST && s.y0 < y + 1.4 && a > s.x0 && a < s.x1 && b > s.z0 && b < s.z1) { face = s; break; } } if (!face || !face.climb || Math.abs(face.y1 - Y) > .06) return null;
    const nx = x < face.x0 ? -1 : x > face.x1 ? 1 : 0, nz = nx ? 0 : z < face.z0 ? -1 : 1, wx = nx ? (nx < 0 ? face.x0 : face.x1) + nx * .24 : clamp(x + dx * .3, face.x0 + .15, face.x1 - .15), wz = nx ? clamp(z + dz * .3, face.z0 + .15, face.z1 - .15) : (nz < 0 ? face.z0 : face.z1) + nz * .24; const tx = nx ? clamp(X, face.x0 + .15, face.x1 - .15) : wx, tz = nx ? wz : clamp(Z, face.z0 + .15, face.z1 - .15), ix = nx ? (nx < 0 ? Math.min(face.x0 + .3, (face.x0 + face.x1) / 2) : Math.max(face.x1 - .3, (face.x0 + face.x1) / 2)) : tx, iz = nx ? tz : nz < 0 ? Math.min(face.z0 + .3, (face.z0 + face.z1) / 2) : Math.max(face.z1 - .3, (face.z0 + face.z1) / 2);
    if (!this.landable(ix, iz, Y)) return null; for (const s of this.near(wx, wz)) if (s.on && s !== face && s.y1 > y + ST && s.y0 < Y + .5 && rd(s, wx, wz) < .02) return null; const h0 = Math.min(Y - .55, y + 1.15); return { kind: 'climb', x0: x, y0: y, z0: z, wx, wz, h0, x: ix, y: Y, z: iz, nx: -nx, nz: -nz, dx, dz, T: .26 + (Y - h0) / 2.7 + .3, dist: Math.hypot(ix - x, iz - z) };
  }

  // ---- grid ----------------------------------------------------------------------------------------------------------
  cell(k) {
    const o = k * N4; this.F[o] = this.F[o + 1] = this.F[o + 2] = this.F[o + 3] = 0; const f = this.fl[k]; if (Number.isNaN(f)) return; const x = this.cx(k), z = this.cz(k), c = [[f, null]];
    for (const s of this.near(x, z)) if (s.on && s.stand && s.y1 > f + .02 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) c.push([s.y1, s]); c.sort((a, b) => a[0] - b[0]); let i = 0, last = -9;
    for (let q = 0; q < c.length; q++) { const [y, s] = c[q]; if (y - last < .05 || i === N4 || (c[q + 1] && c[q + 1][0] - y > .01 && c[q + 1][0] - y <= ST)) continue; const nar = s && Math.min(s.x1 - s.x0, s.z1 - s.z0) < .62 && !this.wideNext(s, x, z, y); let low = 1; const r = nar ? RB : R; let near = 0; for (const q of this.near(x, z)) { if (!q.on || isDoor(q) || q.y1 <= y + ST || q.y0 >= y + CAT.stand) continue; const d = rd(q, x, z); if (d < .27) near = NEAR; if (d >= r * r) continue; if (q.y0 < y + CAT.low) { low = 0; break; } low = 2; } if (!low) continue; this.Y[o + i] = y; this.F[o + i] = OK | (low === 2 ? LOW : 0) | (nar ? NARROW : 0) | near; last = y; i++; }
  }
  /** something moved: recompute the grid around it */
  refresh(r) { const q = { x0: r.x0 - .8, x1: r.x1 + .8, z0: r.z0 - .8, z1: r.z1 + .8 }; this.raster(q, 0, k => { this.cell(k); this.blk2[k] = this.base[k]; }); const keep = new Map(); void keep; for (const s of this.solids) if (s.x0 < q.x1 + .6 && s.x1 > q.x0 - .6 && s.z0 < q.z1 + .6 && s.z1 > q.z0 - .6) this.stamp2(s); this.links.clear(); }
  /** surface slot at cell k nearest height y (within tol) or -1 */
  slot(k, y, tol = ST) { let b = -1, bd = tol + .001; for (let i = k * N4, e = i + N4; i < e; i++) if (this.F[i]) { const d = Math.abs(this.Y[i] - y); if (d < bd) { bd = d; b = i; } } return b; }
  node(x, y, z, reach = 3) { const k = this.idx(x, z), a = this.slot(k, y); if (a >= 0) return a; const ci = k % this.nx, cj = (k / this.nx) | 0; let best = -1, bd = 1e9; for (let r = 1; r <= reach && best < 0; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const X = ci + i, Z = cj + j; if (X < 0 || Z < 0 || X >= this.nx || Z >= this.nz) continue; const m = X + Z * this.nx, s = this.slot(m, y); if (s < 0) continue; const d = Math.hypot(this.cx(m) - x, this.cz(m) - z); if (d < bd) { bd = d; best = s; } } return best; }
  walkTo(a, i, j) { const k = (a / N4) | 0, x = k % this.nx + i, z = ((k / this.nx) | 0) + j; return x < 0 || z < 0 || x >= this.nx || z >= this.nz ? -1 : this.slot(x + z * this.nx, this.Y[a]); }
  hops(a, lv) { const key = a * 8 + lv; let l = this.links.get(key); if (l) return l; l = []; const k = (a / N4) | 0, x = this.cx(k), z = this.cz(k), y = this.Y[a], ag = agility(lv); if (!(this.F[a] & LOW)) for (const [i, j] of D8) { if (this.walkTo(a, i, j) >= 0) continue; const J = this.jump(x, y, z, i, j, ag); if (!J) continue; const b = this.node(J.x, J.y, J.z, 1); if (b < 0 || b === a || Math.abs(this.Y[b] - J.y) > .06) continue; l.push([b, (J.kind === 'climb' ? 14 : J.kind === 'down' ? 6 : 8) + J.dist / S, J]); } this.links.set(key, l); return l; }
  /** A* over walking and leaping. goal: a node, or test(node) -> true. opts: gates (ignore shut gates), avoid [{x,z,r,c}], max (cost limit) */
  search(s, goal, lv, o = {}) {
    if (s < 0 || (typeof goal === 'number' && goal < 0)) return -1; const st = ++this.stamp, nx = this.nx, H = this.H, K = this.K, F = this.F, one = typeof goal === 'number', gk = one ? (goal / N4) | 0 : 0, ei = gk % nx, ej = (gk / nx) | 0; let n = 0;
    const hf = a => { if (!one) return 0; const k = (a / N4) | 0, p = Math.abs(k % nx - ei), q = Math.abs(((k / nx) | 0) - ej); return Math.max(p, q) + .414 * Math.min(p, q); };
    const push = (k, f) => { if (n >= H.length - 1) return; let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= f) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = k; K[i] = f; };
    const pop = () => { const r = H[0], k = H[--n], f = K[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= f) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = k; K[i] = f; return r; };
    const shut = k => { const d = this.door[k]; return d > 0 && !o.gates && this.doors[d - 1].on; }, av = this.av = o.avoid && o.avoid.length ? o.avoid : null;
    const relax = (a, b, c, J) => { const k = (b / N4) | 0; if (this.closed[b] === st || shut(k)) return; if (av) { const x = this.cx(k), z = this.cz(k); for (const v of av) if ((x - v.x) ** 2 + (z - v.z) ** 2 < v.r * v.r) c += v.c; } const g = this.g[a] + c; if (o.max && g > o.max) return; if (this.mark[b] !== st || g < this.g[b]) { this.mark[b] = st; this.g[b] = g; this.from[b] = a; this.via[b] = J; push(b, g + hf(b)); } };
    this.mark[s] = st; this.g[s] = 0; this.from[s] = -1; this.via[s] = null; push(s, 0);
    while (n > 0) { const a = pop(); if (this.closed[a] === st) continue; this.closed[a] = st; if (one ? a === goal : goal && goal(a, this.g[a])) return a; if (o.visit) o.visit(a); const w = [0, 0, 0, 0];
      for (let q = 0; q < 8; q++) { const [i, j] = D8[q]; if (q > 3 && (w[i > 0 ? 0 : 1] < 0 || w[j > 0 ? 2 : 3] < 0)) continue; const b = this.walkTo(a, i, j); if (q < 4) w[q] = b; if (b < 0) continue; const f = F[b]; relax(a, b, (q > 3 ? 1.414 : 1) * (1 + this.cost[(b / N4) | 0] * .3 * (this.Y[b] > .5 ? 0 : 1) + (f & LOW ? .8 : 0) + (f & NARROW ? .5 : 0) + (f & NEAR ? .45 : 0)), null); }
      for (const [b, c, J] of this.hops(a, lv)) relax(a, b, c + this.cost[(b / N4) | 0] * .6 * (this.Y[b] > .5 ? 0 : 1), J); }
    return -1;
  }
  /** straight walk without leaving the surface? */
  line(a, b) { const ka = (a / N4) | 0, kb = (b / N4) | 0, x0 = this.cx(ka), z0 = this.cz(ka), dx = this.cx(kb) - x0, dz = this.cz(kb) - z0, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .1)), c0 = Math.max(this.cost[ka], this.cost[kb]), f0 = (this.F[a] | this.F[b]) & (LOW | NARROW); let y = this.Y[a]; for (let i = 1; i <= n; i++) { const k = this.idx(x0 + dx * i / n, z0 + dz * i / n), s = this.slot(k, y); if (s < 0 || this.cost[k] > c0 + 1 || ((this.F[s] & (LOW | NARROW)) | f0) !== f0) return false; y = this.Y[s]; } return Math.abs(y - this.Y[b]) < .06; }
  /** [{x,y,z,jump?,low,narrow}] from here to there, or null */
  path(x0, y0, z0, x1, y1, z1, lv = 0, o = {}) { const s = this.node(x0, y0, z0, 4), e = o.goal || this.node(x1, y1, z1); const r = this.search(s, e, lv, o); return r < 0 ? null : this.unroll(r); }
  /** does the straight line a-b cut closer through a circle to avoid than both of its ends? */
  cutsAvoid(a, b) { if (!this.av) return false; const ka = (a / N4) | 0, kb = (b / N4) | 0, x0 = this.cx(ka), z0 = this.cz(ka), x1 = this.cx(kb), z1 = this.cz(kb), dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz || 1; for (const v of this.av) { const t = clamp(((v.x - x0) * dx + (v.z - z0) * dz) / l, 0, 1), d = Math.hypot(x0 + dx * t - v.x, z0 + dz * t - v.z); if (d < Math.min(v.r, Math.hypot(x0 - v.x, z0 - v.z) - .02, Math.hypot(x1 - v.x, z1 - v.z) - .02)) return true; } return false; }
  unroll(e) {
    const raw = []; this.len = this.g[e] * S; for (let a = e; a >= 0; a = this.from[a]) raw.push([a, this.via[a]]); raw.reverse(); const out = [], pt = (a, J) => { const k = (a / N4) | 0, f = this.F[a]; return { x: J ? J.x : this.cx(k), y: this.Y[a], z: J ? J.z : this.cz(k), jump: J || null, low: !!(f & LOW), narrow: !!(f & NARROW), node: a }; };
    let i = 0; out.push(pt(raw[0][0], null)); while (i < raw.length - 1) { if (raw[i + 1][1]) { out.push({ ...pt(raw[i + 1][0], raw[i + 1][1]), from: pt(raw[i][0], null) }); i++; continue; } let b = i + 1; for (let c = i + 2; c < raw.length && c < i + 60 && !raw[c][1]; c++) if (this.line(raw[i][0], raw[c][0]) && !this.cutsAvoid(raw[i][0], raw[c][0])) b = c; else if (c > b + 8) break; out.push(pt(raw[b][0], null)); i = b; } return out;
  }
  flags(x, y, z) { const a = this.slot(this.idx(x, z), y); return a < 0 ? 0 : this.F[a]; }
  /** everything the cat can get to from here / everything that can get back to there */
  flood(s, lv, o = {}) { const m = new Uint8Array(this.n * N4); this.search(s, null, lv, { ...o, visit: a => { m[a] = 1; } }); return m; }
  traps(reach, goal, lv) { // nodes one can get into but never out of again
    const rev = new Map(), add = (b, a) => { let l = rev.get(b); if (!l) rev.set(b, l = []); l.push(a); }; let n = 0; for (let a = 0; a < reach.length; a++) if (reach[a]) { n++; for (let q = 0; q < 4; q++) { const b = this.walkTo(a, D8[q][0], D8[q][1]); if (b >= 0) add(b, a); } for (const [b] of this.hops(a, lv)) add(b, a); }
    const ok = new Set([goal]), q = [goal]; while (q.length) { const a = q.pop(); for (const b of rev.get(a) || []) if (!ok.has(b)) { ok.add(b); q.push(b); } } const bad = []; for (let a = 0; a < reach.length; a++) if (reach[a] && !ok.has(a)) bad.push(a); this.total = n; return bad;
  }
  /** where to stand to examine a prop */
  standBy(p, m) { const b = p.bb || p, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; let best = null, bd = 1e9; this.raster(b, .75, (k, x, z) => { const a = this.slot(k, 0); if (a < 0 || (m && !m[a]) || this.F[a] & (LOW | NARROW)) return; const d = Math.hypot(x - cx, z - cz) + this.cost[k]; if (d > .5 && d < bd) { bd = d; best = { x, y: this.Y[a], z, node: a }; } }); return best; }

  // ---- people and dogs: plain ground --------------------------------------------------------------------------------
  open2(x, z) { return x > this.x0 && z > this.z0 && !this.blk2[this.idx(x, z)]; }
  line2(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / .12)); for (let i = 1; i <= n; i++) if (this.blk2[this.idx(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)]) return false; return true; }
  near2(x, z, R0 = 6) { const k = this.idx(x, z); if (!this.blk2[k]) return k; const ci = k % this.nx, cj = (k / this.nx) | 0; for (let r = 1; r < R0; r++) { let b = -1, bd = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const X = ci + i, Z = cj + j; if (X < 0 || Z < 0 || X >= this.nx || Z >= this.nz || this.blk2[X + Z * this.nx]) continue; const m = X + Z * this.nx, d = Math.hypot(this.cx(m) - x, this.cz(m) - z); if (d < bd) { bd = d; b = m; } } if (b >= 0) return b; } return -1; }
  path2(x0, z0, x1, z1, roads = false) {
    const s = this.near2(x0, z0), e = this.near2(x1, z1); if (s < 0 || e < 0) return null; if (this.line2(x0, z0, x1, z1) && (roads || !this.road[this.idx((x0 + x1) / 2, (z0 + z1) / 2)] || this.road[s])) return [[x1, z1]]; const st = ++this.stamp, nx = this.nx, ei = e % nx, ej = (e / nx) | 0, H = this.H, K = this.K; let n = 0;
    const hf = k => { const a = Math.abs(k % nx - ei), b = Math.abs(((k / nx) | 0) - ej); return Math.max(a, b) + .414 * Math.min(a, b); }, push = (k, f) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= f) break; H[i] = H[p]; K[i] = K[p]; i = p; } H[i] = k; K[i] = f; }, pop = () => { const r = H[0], k = H[--n], f = K[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= f) break; H[i] = H[c]; K[i] = K[c]; i = c; } H[i] = k; K[i] = f; return r; };
    this.mark2[s] = st; this.g2[s] = 0; this.from2[s] = -1; push(s, hf(s)); let ok = false; while (n > 0) { const k = pop(); if (this.closed2[k] === st) continue; this.closed2[k] = st; if (k === e) { ok = true; break; } const i = k % nx, j = (k / nx) | 0; for (const [a, b] of D8) { const X = i + a, Z = j + b; if (X < 0 || Z < 0 || X >= nx || Z >= this.nz) continue; const m = X + Z * nx; if (this.blk2[m] || this.closed2[m] === st || (a && b && (this.blk2[i + a + j * nx] || this.blk2[i + (j + b) * nx]))) continue; const dr = this.door[m]; if (dr && this.doors[dr - 1].on) continue; const g = this.g2[k] + (a && b ? 1.414 : 1) * (this.road[m] && !roads ? 5 : 1); if (this.mark2[m] !== st || g < this.g2[m]) { this.mark2[m] = st; this.g2[m] = g; this.from2[m] = k; push(m, g + hf(m)); } } }
    if (!ok) return null; const raw = []; for (let k = e; k >= 0; k = this.from2[k]) raw.push([this.cx(k), this.cz(k)]); raw.reverse(); const out = []; let a = 0; while (a < raw.length - 1) { let b = Math.min(raw.length - 1, a + 40); while (b > a + 1 && !this.line2(raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--; out.push(raw[b]); a = b; } if (!this.blk2[this.idx(x1, z1)]) { if (out.length) out[out.length - 1] = [x1, z1]; else out.push([x1, z1]); } return out;
  }
}
