// Gameplay illumination field (pure). One value per half-unit cell: the sum of every burning fixture, blocked by walls and tall machinery.
// The same grid is uploaded as a texture by render.js, so what is safe is also what LOOKS lit.
export const CELL = .5;
export const fall = (d, r) => { if (d >= r) return 0; const q = 1 - (d / r) * (d / r); return q * q; };
export class LightField {
  constructor(L) {
    const b = L.bounds; this.x0 = Math.floor(b.x0) - 6; this.z0 = Math.floor(b.z0) - 6; this.nx = Math.ceil((b.x1 + 6 - this.x0) / CELL); this.nz = Math.ceil((b.z1 + 6 - this.z0) / CELL);
    const n = this.nx * this.nz; this.block = new Uint8Array(n); this.S = new Float32Array(n); this.version = 0; this.spots = new Map(); this.dirty = [];
    for (const s of L.solids) if (s.opaque) this.solid(s, 1);
  }
  solid(s, v) { const i0 = Math.round((s.x0 - this.x0) / CELL), i1 = Math.round((s.x1 - this.x0) / CELL), j0 = Math.round((s.z0 - this.z0) / CELL), j1 = Math.round((s.z1 - this.z0) / CELL); for (let j = Math.max(0, j0); j < Math.min(this.nz, j1); j++) for (let i = Math.max(0, i0); i < Math.min(this.nx, i1); i++) this.block[i + j * this.nx] = v; }
  idx(x, z) { const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : i + j * this.nx; }
  /** free line between two points? */
  sees(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * .7)); if (n < 2) return true; const sx = (bx - ax) / n, sz = (bz - az) / n;
    for (let k = 1; k < n; k++) { const i = this.idx(ax + sx * k, az + sz * k); if (i >= 0 && this.block[i]) return false; } return true;
  }
  /** a lamp's own share of the grid, computed once per direction: {i0,j0,n,v}. l.beam = {side 0|1, dirs:[a,b]} for a lamp that can be turned */
  spot(l, side = l.beam ? l.beam.side : 0) {
    const key = l.id + ':' + side; let s = this.spots.get(key); if (s) return s; const r = l.range, i0 = Math.floor((l.x - r - this.x0) / CELL), j0 = Math.floor((l.z - r - this.z0) / CELL), n = Math.ceil(2 * r / CELL) + 1, v = new Float32Array(n * n), dir = l.beam && l.beam.dirs[side];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = i0 + i, gj = j0 + j; if (gi < 0 || gj < 0 || gi >= this.nx || gj >= this.nz) continue; const x = this.x0 + (gi + .5) * CELL, z = this.z0 + (gj + .5) * CELL, d = Math.hypot(x - l.x, z - l.z); let q = fall(d, r) * l.power; if (q < .004) continue;
      if (l.wall && (x - l.x) * l.wall[0] + (z - l.z) * l.wall[1] < -.6) continue;
      if (l.beam) { const c = d < 1 ? 1 : ((x - l.x) * Math.sin(dir) + (z - l.z) * Math.cos(dir)) / d; q = c > .84 ? q * 1.35 : d < 3 ? q * .4 : 0; if (!q) continue; }
      const k = this.block[gi + gj * this.nx] ? Math.max(0, d - .9) / (d || 1) : 1; // walls next to a lamp are lit too: test the point just in front of them
      if (this.sees(l.x, l.z, l.x + (x - l.x) * k, l.z + (z - l.z) * k)) v[i + j * n] = q;
    }
    s = { i0, j0, n, v }; this.spots.set(key, s); return s;
  }
  add(l, k, side) { // k = change of brightness
    const s = this.spot(l, side); for (let j = 0; j < s.n; j++) { const gj = s.j0 + j; if (gj < 0 || gj >= this.nz) continue; for (let i = 0; i < s.n; i++) { const q = s.v[i + j * s.n], gi = s.i0 + i; if (q && gi >= 0 && gi < this.nx) this.S[gi + gj * this.nx] += q * k; } } this.version++;
  }
  /** brings the grid up to date with l.on (0..1) and beam directions of the fixtures */
  sync(lamps) { for (const l of lamps) { const side = l.beam ? l.beam.side : 0, h = l._h || 0; if (h && side !== l._side) { this.add(l, -h, l._side); l._h = 0; } l._side = side; const c = l._h || 0; if (Math.abs(l.on - c) > .1 || (l.on !== c && (l.on === 1 || l.on === 0))) { this.add(l, l.on - c, side); l._h = l.on; } } }
  share(l, x, z) { const s = this.spot(l), i = Math.floor((x - this.x0) / CELL) - s.i0, j = Math.floor((z - this.z0) / CELL) - s.j0; return i < 0 || j < 0 || i >= s.n || j >= s.n ? 0 : s.v[i + j * s.n]; }
  /** light of the fixtures at a point */
  at(x, z) { const i = this.idx(x, z); return i < 0 ? 0 : Math.max(0, this.S[i]); }
}
