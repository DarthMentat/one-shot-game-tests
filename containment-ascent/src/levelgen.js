// Pure level generator (no three.js). See CONTRACT.md for the schema.
import { RNG, LEVELS, PROPS, clamp } from './data.js';
export const WALL_T = .4, WALL_H = 3.2, STUB_H = .5, COR_W = 2.9;
const DIRS = { N: [0, -1], W: [-1, 0], S: [0, 1], E: [1, 0] };

export function generateLevel(index, seed) {
  for (let a = 0; a < 60; a++) { const L = tryLevel(index, (seed + a * 7919) >>> 0); if (L) return L; }
  throw new Error('levelgen failed');
}

function tryLevel(index, seed) {
  const rng = new RNG(seed), def = LEVELS[index], boss = index % 3 === 2;
  const L = { index, seed, def, boss, rooms: [], corridors: [], walls: [], doors: [], props: [], decor: [], lamps: [], hazards: [], spawns: [], stairwell: null, entry: null, key: null };
  let nid = 1; const id = () => nid++;
  // ---- rooms ----
  const size = k => k === 'start' ? [rng.int(9, 10), rng.int(9, 10)] : k === 'boss' ? [16, 15] : k === 'exit' ? [rng.int(11, 13), rng.int(11, 12)] : [rng.int(11, 14), rng.int(10, 13)];
  const mk = (kind, x0, z0, w, d, y) => { const r = { id: L.rooms.length, kind, x0, z0, x1: x0 + w, z1: z0 + d, y, cx: x0 + w / 2, cz: z0 + d / 2, seed: rng.int(1, 1e9), links: [] }; L.rooms.push(r); return r; };
  const overlap = (a, b, m) => a.x0 - m < b.x1 && a.x1 + m > b.x0 && a.z0 - m < b.z1 && a.z1 + m > b.z0;
  const attach = (A, dirK, kind) => {
    const [dx, dz] = DIRS[dirK], [w, d] = size(kind), len = rng.range(4.2, 5.4), h = COR_W / 2, mg = h + .9;
    for (let t = 0; t < 14; t++) {
      let R, C;
      if (dz) { const c = rng.range(A.x0 + mg, A.x1 - mg), x0 = c - rng.range(mg, w - mg), z0 = dz < 0 ? A.z0 - len - d : A.z1 + len; R = { x0, z0, x1: x0 + w, z1: z0 + d }; C = { axis: 'z', x0: c - h, x1: c + h, z0: dz < 0 ? R.z1 : A.z1, z1: dz < 0 ? A.z0 : R.z0 }; }
      else { const c = rng.range(A.z0 + mg, A.z1 - mg), z0 = c - rng.range(mg, d - mg), x0 = dx < 0 ? A.x0 - len - w : A.x1 + len; R = { x0, z0, x1: x0 + w, z1: z0 + d }; C = { axis: 'x', z0: c - h, z1: c + h, x0: dx < 0 ? R.x1 : A.x1, x1: dx < 0 ? A.x0 : R.x0 }; }
      if (L.rooms.some(o => o !== A && overlap(R, o, 3)) || overlap(R, A, 2) || L.corridors.some(o => overlap(R, o, 1.6) || overlap(C, o, 1.2)) || L.rooms.some(o => o !== A && overlap(C, o, 1.2))) continue;
      const up = dx + dz < 0; const B = mk(kind, R.x0, R.z0, w, d, A.y + (up ? .9 : -.54));
      const lowIsB = up; C.id = L.corridors.length; C.a = A.id; C.b = B.id; C.ya = lowIsB ? B.y : A.y; C.yb = lowIsB ? A.y : B.y; C.seed = rng.int(1, 1e9); // ya: floor height at min coord end, yb: at max coord end
      L.corridors.push(C); A.links.push(C.id); B.links.push(C.id);
      const at = C.axis === 'z' ? C.z1 : C.x1; // door always sits in the BACK wall (max-coord end of the corridor)
      const door = { id: id(), kind: 'room', axis: C.axis === 'z' ? 'x' : 'z', x: C.axis === 'z' ? (C.x0 + C.x1) / 2 : at - WALL_T / 2, z: C.axis === 'z' ? at - WALL_T / 2 : (C.z0 + C.z1) / 2, y: C.yb, w: COR_W, h: 2.5, open: 0, locked: false, broken: rng.chance(def.damage * .35), corridor: C.id };
      if (door.broken) door.open = 1; L.doors.push(door); C.door = door.id; return B;
    } return null;
  };
  const mainN = [2, 3, 2, 3, 3, 2, 3, 3, 2, 3][index], branches = [0, 1, 1, 1, 1, 1, 1, 1, 1, 1][index];
  const [sw, sd] = size('start'); let cur = mk('start', 0, 0, sw, sd, 0); let last = rng.pick(['N', 'W']);
  const main = [cur];
  for (let i = 0; i < mainN; i++) { const other = last === 'N' ? 'W' : 'N', d = rng.chance(.62) ? other : last; const k = 'lab'; const B = attach(cur, d, k) || attach(cur, d === 'N' ? 'W' : 'N', k); if (!B) return null; last = d; cur = B; main.push(B); }
  const exK = boss ? 'boss' : 'exit'; const ex = attach(cur, rng.pick(['N', 'W']), exK) || attach(cur, 'N', exK) || attach(cur, 'W', exK); if (!ex) return null;
  for (let i = 0; i < branches; i++) { let ok = null; const host = rng.pick(main.slice(1)); for (const d of rng.shuffle(['N', 'W', 'S', 'E'])) if ((ok = attach(host, d, 'lab'))) break; if (!ok) return null; ok.branch = true; }
  // key room: a branch if there is one, else the last lab. Boss levels: the boss carries the card.
  const labs = L.rooms.filter(r => r.kind === 'lab'); const keyRoom = boss ? null : (labs.find(r => r.branch) || labs[labs.length - 1]); if (keyRoom) keyRoom.kind = 'key';
  // ---- stairwell behind the exit room's back wall ----
  { const opts = rng.shuffle(['N', 'W']); let ok = false;
    for (const d of opts) for (let t = 0; t < 10 && !ok; t++) {
      const len = 6, h = 1.4; let S;
      if (d === 'N') { const c = rng.range(ex.x0 + 2.4, ex.x1 - 2.4); S = { axis: 'z', x0: c - h, x1: c + h, z0: ex.z0 - len, z1: ex.z0 }; } else { const c = rng.range(ex.z0 + 2.4, ex.z1 - 2.4); S = { axis: 'x', z0: c - h, z1: c + h, x0: ex.x0 - len, x1: ex.x0 }; }
      if (L.rooms.some(o => o !== ex && overlap(S, o, 1.2)) || L.corridors.some(o => overlap(S, o, 1))) continue;
      S.ya = ex.y + 3; S.yb = ex.y; ok = true; L.stairwell = S;
      const door = { id: id(), kind: 'stair', axis: S.axis === 'z' ? 'x' : 'z', x: S.axis === 'z' ? (S.x0 + S.x1) / 2 : S.x1 - WALL_T / 2, z: S.axis === 'z' ? S.z1 - WALL_T / 2 : (S.z0 + S.z1) / 2, y: ex.y, w: 2.8, h: 2.6, open: 0, locked: true, broken: false };
      L.doors.push(door); S.door = door.id;
    } if (!ok) return null; }
  // ---- walls ----
  const wall = (x0, z0, x1, z1, y, h, kind, style, side, owner) => { if (x1 - x0 > .02 && z1 - z0 > .02) L.walls.push({ x0, z0, x1, z1, y, h, kind, style, side, room: owner }); };
  const cut = (a, b, holes) => { holes.sort((p, q) => p[0] - q[0]); const out = []; let s = a; for (const [p, q] of holes) { if (p > s) out.push([s, p]); s = Math.max(s, q); } if (b > s) out.push([s, b]); return out; };
  const passages = [...L.corridors, L.stairwell];
  for (const r of L.rooms) {
    const T = WALL_T, e = .05; const hol = (side) => passages.filter(c => side === 'N' || side === 'S' ? c.axis === 'z' && c.x0 > r.x0 && c.x1 < r.x1 && Math.abs((side === 'N' ? c.z1 - r.z0 : c.z0 - r.z1)) < e : c.axis === 'x' && c.z0 > r.z0 && c.z1 < r.z1 && Math.abs((side === 'W' ? c.x1 - r.x0 : c.x0 - r.x1)) < e).map(c => side === 'N' || side === 'S' ? [c.x0, c.x1] : [c.z0, c.z1]);
    r.holes = { N: hol('N'), S: hol('S'), W: hol('W'), E: hol('E') };
    for (const [a, b] of cut(r.x0 - T, r.x1 + T, hol('N'))) wall(a, r.z0 - T, b, r.z0, r.y, WALL_H, 'back', 'room', 'N', r.id);
    for (const [a, b] of cut(r.z0, r.z1 + T, hol('W'))) wall(r.x0 - T, a, r.x0, b, r.y, WALL_H, 'back', 'room', 'W', r.id);
    for (const [a, b] of cut(r.x0, r.x1 + T, hol('S'))) wall(a, r.z1, b, r.z1 + T, r.y, STUB_H, 'front', 'room', 'S', r.id);
    for (const [a, b] of cut(r.z0, r.z1, hol('E'))) wall(r.x1, a, r.x1 + T, b, r.y, STUB_H, 'front', 'room', 'E', r.id);
  }
  for (const c of passages) {
    const T = WALL_T, lo = Math.min(c.ya, c.yb), hi = Math.max(c.ya, c.yb), st = c === L.stairwell, bh = hi - lo + (st ? 2.4 : 2.7), fh = hi - lo + .3; const own = st ? 'stairwell' : 'c' + c.id;
    if (c.axis === 'z') { wall(c.x0 - T, c.z0 + (st ? 0 : T), c.x0, c.z1 - T, lo, bh, 'back', 'corridor', 'W', own); wall(c.x1, c.z0 + (st ? 0 : T), c.x1 + T, c.z1 - T, lo, fh, 'front', 'corridor', 'E', own); if (st) wall(c.x0 - T, c.z0 - T, c.x1 + T, c.z0, lo, bh, 'back', 'corridor', 'N', own); }
    else { wall(c.x0 + (st ? 0 : T), c.z0 - T, c.x1 - T, c.z0, lo, bh, 'back', 'corridor', 'N', own); wall(c.x0 + (st ? 0 : T), c.z1, c.x1 - T, c.z1 + T, lo, fh, 'front', 'corridor', 'S', own); if (st) wall(c.x0 - T, c.z0 - T, c.x0, c.z1 + T, lo, bh, 'back', 'corridor', 'W', own); }
  }
  // ---- furnishing ----
  const pal = {
    vault: { wall: ['cell', 'cell', 'machine', 'console', 'cabinet'], mid: ['column', 'crateStack', 'drums', 'generator', 'tank'], low: ['crate', 'drum', 'drums', 'barrier'] },
    flooded: { wall: ['machine', 'console', 'cabinet', 'cell'], mid: ['tank', 'tank', 'column', 'tank', 'generator'], low: ['drum', 'crate', 'drums'] },
    genetics: { wall: ['console', 'cabinet', 'cabinet', 'machine', 'cell'], mid: ['bench', 'bench', 'tank', 'column', 'bench'], low: ['bench', 'crate', 'drum'] },
    reactor: { wall: ['machine', 'machine', 'console', 'cabinet'], mid: ['vat', 'generator', 'column', 'vat', 'drums'], low: ['drums', 'crate', 'generator', 'barrier'] },
    admin: { wall: ['cabinet', 'console', 'cabinet', 'machine'], mid: ['desk', 'desk', 'column', 'barrier', 'desk'], low: ['sofa', 'planter', 'desk', 'barrier'] },
  }[def.theme];
  const anchors = r => { const a = []; for (const [p, q] of r.holes.N) a.push([(p + q) / 2, r.z0 + .5]); for (const [p, q] of r.holes.S) a.push([(p + q) / 2, r.z1 - .5]); for (const [p, q] of r.holes.W) a.push([r.x0 + .5, (p + q) / 2]); for (const [p, q] of r.holes.E) a.push([r.x1 - .5, (p + q) / 2]); return a; };
  for (const r of L.rooms) {
    const mine = [], anc = anchors(r), hz = [], keep = []; // keep: points that must stay reachable
    const box = (k, x, z, rot) => { const P = PROPS[k], q = Math.round(rot / (Math.PI / 2)) & 1, w = q ? P.d : P.w, d = q ? P.w : P.d; return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }; };
    const connected = (extra) => { // flood fill with .55 clearance; hazards count as blocked
      const s = .4, nx = Math.floor((r.x1 - r.x0) / s), nz = Math.floor((r.z1 - r.z0) / s), g = new Uint8Array(nx * nz), c = .55;
      const obs = mine.map(p => p.bb).concat(hz, extra ? [extra] : []);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = r.x0 + (i + .5) * s, z = r.z0 + (j + .5) * s; if (x < r.x0 + .4 || x > r.x1 - .4 || z < r.z0 + .4 || z > r.z1 - .4 || obs.some(b => x > b.x0 - c && x < b.x1 + c && z > b.z0 - c && z < b.z1 + c)) g[i + j * nx] = 1; }
      const cell = ([x, z]) => clamp(Math.floor((x - r.x0) / s), 1, nx - 2) + clamp(Math.floor((z - r.z0) / s), 1, nz - 2) * nx;
      const pts = anc.concat(keep).map(cell); if (!pts.length) return true; if (pts.some(p => g[p])) return false;
      const st = [pts[0]]; g[pts[0]] = 2; let n = 1; while (st.length) { const k = st.pop(), i = k % nx, j = (k / nx) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nx || y >= nz) continue; const m = x + y * nx; if (g[m] === 0) { g[m] = 2; n++; st.push(m); } } }
      let free = 0; for (const v of g) if (v !== 1) free++; return pts.every(p => g[p] === 2) && n > free * .985;
    };
    const put = (k, x, z, rot, variant = 0, gap = 1.35) => {
      const bb = box(k, x, z, rot); if (bb.x0 < r.x0 - .01 || bb.x1 > r.x1 + .01 || bb.z0 < r.z0 - .01 || bb.z1 > r.z1 + .01) return null;
      if (anc.some(([ax, az]) => ax > bb.x0 - 1.7 && ax < bb.x1 + 1.7 && az > bb.z0 - 1.7 && az < bb.z1 + 1.7)) return null;
      if (keep.some(([ax, az]) => ax > bb.x0 - .7 && ax < bb.x1 + .7 && az > bb.z0 - .7 && az < bb.z1 + .7)) return null;
      if (mine.some(p => overlap(bb, p.bb, gap)) || hz.some(h => overlap(bb, h, .5)) || !connected(bb)) return null;
      const P = PROPS[k], p = { id: id(), kind: k, x, z, y: r.y, rot, w: P.w, d: P.d, h: P.h, shape: P.shape, variant, seed: rng.int(1, 1e9), room: r.id, bb }; mine.push(p); L.props.push(p); return p;
    };
    const onWall = (k, variant = 0, gap = .25) => { const P = PROPS[k]; for (let t = 0; t < 24; t++) { const n = rng.chance((r.x1 - r.x0) / (r.x1 - r.x0 + r.z1 - r.z0)); const p = n ? put(k, rng.range(r.x0 + P.w / 2 + .1, r.x1 - P.w / 2 - .1), r.z0 + P.d / 2 + .06, 0, variant, gap) : put(k, r.x0 + P.d / 2 + .06, rng.range(r.z0 + P.w / 2 + .1, r.z1 - P.w / 2 - .1), Math.PI / 2, variant, gap); if (p) return p; } return null; };
    const warm = (o) => L.lamps.push({ id: id(), cold: false, color: def.lamp, intensity: def.theme === 'reactor' ? 21 : def.theme === 'vault' ? 17 : 15, range: 10, flicker: rng.chance(.35) ? rng.range(.3, .8) : .12, seed: rng.range(0, 99), shadow: true, room: r.id, prop: null, ...o });
    const cold = (o) => L.lamps.push({ id: id(), cold: true, color: def.cold, intensity: 7, range: 6, flicker: .15, seed: rng.range(0, 99), shadow: false, room: r.id, prop: null, ...o });
    // interactives first
    if (r.kind === 'exit' || r.kind === 'boss') { let s = null; for (let i = 0; i < 6 && !s; i++) s = onWall('station'); if (!s) return null; const f = Math.round(s.rot / (Math.PI / 2)) ? [1, 0] : [0, 1]; s.use = [s.x + f[0] * 1.15, s.z + f[1] * 1.15]; keep.push(s.use); cold({ kind: 'station', x: s.x + f[0] * .9, y: r.y + 1.7, z: s.z + f[1] * .9, prop: s.id, intensity: 6 }); }
    const nLock = r.kind === 'start' ? 1 : r.kind === 'boss' ? 1 : r.kind === 'exit' ? (index === 0 ? 1 : 0) : (r.branch || rng.chance(.7) || index === 0 ? 1 : 0);
    for (let i = 0; i < nLock; i++) { const s = onWall('locker'); if (s) { const f = Math.round(s.rot / (Math.PI / 2)) ? [1, 0] : [0, 1]; s.use = [s.x + f[0] * 1.0, s.z + f[1] * 1.0]; keep.push(s.use); s.open = 0; s.used = false; s.loot = { credits: rng.int(12, 17) + index, med: rng.chance(index === 0 && r.kind === 'start' ? 1 : .3) ? 1 : 0 }; } }
    if (r.kind === 'key') { let ok = false; for (let t = 0; t < 40 && !ok; t++) { const x = rng.range(r.x0 + 2, r.x1 - 2), z = rng.range(r.z0 + 2, r.z1 - 2); if (anc.every(([a, b]) => Math.hypot(a - x, b - z) > 4.5)) { L.key = { x, z, y: r.y, room: r.id, taken: false }; keep.push([x, z]); ok = true; } } if (!ok) return null; }
    // hazards
    const wantHz = r.kind === 'start' ? 0 : r.kind === 'boss' ? 0 : index === 0 ? (r.id === 1 ? 1 : 0) : rng.chance(.5) ? 1 : 0;
    for (let i = 0; i < wantHz; i++) for (let t = 0; t < 30; t++) {
      const saw = index > 0 && rng.chance(.45); let bb, H;
      if (saw) { const ax = rng.chance(.5), len = rng.range(3, 4.2), x = rng.range(r.x0 + 2.2, r.x1 - 2.2 - (ax ? len : 0)), z = rng.range(r.z0 + 2.2, r.z1 - 2.2 - (ax ? 0 : len)); H = { id: id(), kind: 'saw', ax: x, az: z, bx: x + (ax ? len : 0), bz: z + (ax ? 0 : len), y: r.y, x, z, r: .55, t: rng.range(0, 6), dir: 1, room: r.id }; bb = { x0: x - 1.1, x1: H.bx + 1.1, z0: z - 1.1, z1: H.bz + 1.1 }; }
      else { const w = rng.range(1.9, 2.8), d = rng.range(1.9, 2.8), x = rng.range(r.x0 + 1.6, r.x1 - 1.6 - w), z = rng.range(r.z0 + 1.6, r.z1 - 1.6 - d); bb = { x0: x, z0: z, x1: x + w, z1: z + d }; H = { id: id(), kind: 'plate', ...bb, y: r.y, phase: 'off', t: rng.range(0, 2), room: r.id }; }
      if (anc.some(([a, b]) => a > bb.x0 - 1.6 && a < bb.x1 + 1.6 && b > bb.z0 - 1.6 && b < bb.z1 + 1.6) || keep.some(([a, b]) => a > bb.x0 - 1 && a < bb.x1 + 1 && b > bb.z0 - 1 && b < bb.z1 + 1) || mine.some(p => overlap(bb, p.bb, .9)) || !connected(bb)) continue;
      hz.push(bb); L.hazards.push(H); break;
    }
    // props
    const nw = r.kind === 'start' ? 1 : r.kind === 'boss' ? 2 : rng.int(2, 3), nm = r.kind === 'start' ? 1 : r.kind === 'boss' ? 0 : rng.int(1, 3), nl = r.kind === 'start' ? 2 : r.kind === 'boss' ? 2 : rng.int(2, 4);
    let burning = 0, glow = 0;
    for (let i = 0; i < nw; i++) { let k = i === 0 ? pal.wall[0] : rng.pick(pal.wall); if (r.kind === 'start' && k === 'cell') k = 'console'; const p = onWall(k, 0); if (!p) continue; const f = Math.round(p.rot / (Math.PI / 2)) ? [1, 0] : [0, 1];
      if (k === 'machine' && !burning && rng.chance(.6)) { p.variant = 1; burning++; warm({ kind: 'fire', x: p.x + f[0] * .5, y: r.y + 2.2, z: p.z + f[1] * .5, prop: p.id, color: 0xff7a2a, flicker: 1, intensity: 15 }); }
      if (k === 'cell' && glow < 1 && rng.chance(.55)) { p.variant = 1; glow++; cold({ kind: 'cell', x: p.x + f[0] * .3, y: r.y + 1.7, z: p.z + f[1] * .3, prop: p.id, intensity: 9, range: 7 }); }
      if (k === 'console' && glow < 2) { glow++; cold({ kind: 'monitor', x: p.x + f[0] * .75, y: r.y + 1.35, z: p.z + f[1] * .75, prop: p.id, flicker: .9, intensity: 5, range: 5 }); } }
    const tall = k => PROPS[k].h > 1.5;
    if (r.kind === 'boss') for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put('column', r.cx + sx * 4.4, r.cz + sz * 4, 0, 0, .8);
    for (let i = 0; i < nm; i++) { const k = i === 0 ? pal.mid[0] : rng.pick(pal.mid); for (let t = 0; t < 24; t++) { const x = rng.range(r.x0 + 1.8, r.x1 - 1.8), z = rng.range(r.z0 + 1.8, r.z1 - 1.8); if (tall(k) && (x - r.cx) + (z - r.cz) > 2.5) continue; const p = put(k, x, z, rng.int(0, 1) * Math.PI / 2, 0); if (p) { if (k === 'tank') { p.variant = glow < 2 && rng.chance(.6) ? 1 : 0; if (p.variant) { glow++; cold({ kind: 'tank', x: p.x + .75, y: r.y + 1.6, z: p.z + .75, prop: p.id, intensity: 8, range: 6.5 }); } } break; } } }
    for (let i = 0; i < nl; i++) { const k = rng.pick(pal.low); for (let t = 0; t < 24; t++) { const P = PROPS[k]; const side = rng.int(0, 3), m = .12; let x, z, rot = 0; if (side === 0) { x = rng.range(r.x0 + 1, r.x1 - 1); z = r.z1 - P.d / 2 - m; rot = Math.PI; } else if (side === 1) { x = r.x1 - P.d / 2 - m; z = rng.range(r.z0 + 1, r.z1 - 1); rot = -Math.PI / 2; } else if (side === 2) { x = r.x0 + P.d / 2 + m; z = rng.range(r.z0 + 1, r.z1 - 1); rot = Math.PI / 2; } else { x = rng.range(r.x0 + 1, r.x1 - 1); z = r.z0 + P.d / 2 + m; } if (put(k, x, z, rot, 0, .5)) break; } }
    // warm lamps: 2 wall lamps on different back walls + one floor lamp toward the front
    const blockedN = x => r.holes.N.some(([a, b]) => x > a - .5 && x < b + .5) || mine.some(p => p.h > 1.6 && p.bb.z0 < r.z0 + .8 && x > p.bb.x0 - .4 && x < p.bb.x1 + .4), blockedW = z => r.holes.W.some(([a, b]) => z > a - .5 && z < b + .5) || mine.some(p => p.h > 1.6 && p.bb.x0 < r.x0 + .8 && z > p.bb.z0 - .4 && z < p.bb.z1 + .4);
    for (let t = 0; t < 40; t++) { const x = rng.range(r.x0 + 1.5, r.x1 - 1.2); if (!blockedN(x)) { warm({ kind: 'wall', x, y: r.y + 2.35, z: r.z0 + .55, nx: 0, nz: 1 }); break; } }
    for (let t = 0; t < 40; t++) { const z = rng.range(r.z0 + 1.5, r.z1 - 1.2); if (!blockedW(z)) { warm({ kind: 'wall', x: r.x0 + .55, y: r.y + 2.35, z, nx: 1, nz: 0 }); break; } }
    { const k = rng.chance(.6) ? 'worklight' : 'firedrum'; for (let t = 0; t < 40; t++) { const side = rng.chance(.5); const x = side ? r.x1 - rng.range(.7, 1.6) : rng.range(r.cx - 1, r.x1 - .8), z = side ? rng.range(r.cz - 1, r.z1 - .8) : r.z1 - rng.range(.7, 1.6); const p = put(k, x, z, 0, 0, .4); if (p) { const dx = r.cx - x, dz = r.cz - z, dl = Math.hypot(dx, dz) || 1; p.aim = Math.atan2(dx, dz); warm(k === 'worklight' ? { kind: 'work', x: x + dx / dl * .4, y: r.y + 1.85, z: z + dz / dl * .4, prop: p.id, intensity: 14 } : { kind: 'fire', x, y: r.y + 1.5, z, prop: p.id, color: 0xff7a2a, flicker: 1, intensity: 13 }); break; } } }
    // decor (never collides)
    const dec = (kind, o = {}) => { for (let t = 0; t < 12; t++) { const x = rng.range(r.x0 + .8, r.x1 - .8), z = rng.range(r.z0 + .8, r.z1 - .8); if (!o.any && mine.some(p => overlap({ x0: x, x1: x, z0: z, z1: z }, p.bb, o.m ?? .5))) continue; L.decor.push({ id: id(), kind, x, z, y: r.y, rot: rng.range(0, 6.28), s: rng.range(o.a ?? .6, o.b ?? 1.2), seed: rng.int(1, 1e9), room: r.id, wall: false }); return; } };
    const wdec = (kind, y, w) => { for (let t = 0; t < 20; t++) { const n = rng.chance(.5); const x = n ? rng.range(r.x0 + w, r.x1 - w) : r.x0, z = n ? r.z0 : rng.range(r.z0 + w, r.z1 - w); if (n ? blockedN(x - w / 2) || blockedN(x + w / 2) || blockedN(x) : blockedW(z - w / 2) || blockedW(z + w / 2) || blockedW(z)) continue; if (L.lamps.some(l => l.kind === 'wall' && l.room === r.id && Math.hypot(l.x - x, l.z - z) < w / 2 + .7) || L.decor.some(q => q.wall && q.room === r.id && Math.hypot(q.x - x, q.z - z) < (w + q.w) / 2 + .2)) continue; const D = { id: id(), kind, x, z, y: r.y + y, nx: n ? 0 : 1, nz: n ? 1 : 0, rot: n ? 0 : Math.PI / 2, s: 1, w, seed: rng.int(1, 1e9), room: r.id, wall: true }; L.decor.push(D); return D; } };
    const N = (v) => Math.floor(v + rng.next());
    for (let i = N(def.contam * 4); i--;) dec('growth', { a: .7, b: 1.7, any: true }); for (let i = N(def.theme === 'flooded' ? 4 : 1.6); i--;) dec('puddle', { a: .8, b: def.theme === 'flooded' ? 2.4 : 1.4 });
    for (let i = N(def.damage * 3); i--;) dec('crack', { a: .8, b: 1.8, any: true }); for (let i = N(1.2); i--;) dec('cables', { a: .8, b: 1.4 }); if (rng.chance(.5)) dec('suit'); for (let i = N(def.damage * 2.4); i--;) dec('debris'); for (let i = N(1.5); i--;) dec('stain', { a: .6, b: 1.4 }); if (rng.chance(.6)) dec('marking', { a: 1, b: 1.6, m: .9 });
    for (let i = N(def.nature * 5); i--;) dec('leaves', { a: .7, b: 1.6, any: true });
    if (def.nature > .4) { const w = wdec('window', 1.55, 2.2); if (w) cold({ kind: 'daylight', x: w.x + w.nx * 1.1, y: w.y + .5, z: w.z + w.nz * 1.1, intensity: 7 + def.nature * 6, range: 8, flicker: 0, color: index === 9 ? 0xffd9b0 : def.cold, prop: null }); wdec('vines', 0, 1.6); }
    wdec('sign', 1.75, 1.2); if (rng.chance(.7)) wdec('sign', 1.75, 1.2); wdec('pipes', 0, .9); if (rng.chance(.5)) wdec('hazardstripe', 0, 2); if (glow < 1 || rng.chance(.3)) { const v = wdec('vent', .7, 1.4); if (v) cold({ kind: 'vent', x: v.x + v.nx * .6, y: v.y + .1, z: v.z + v.nz * .6, intensity: 6, range: 5.5, flicker: .5 }); }
    // spawns
    const free = (rad, minD) => { for (let t = 0; t < 60; t++) { const x = rng.range(r.x0 + 1, r.x1 - 1), z = rng.range(r.z0 + 1, r.z1 - 1); if (mine.some(p => overlap({ x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad }, p.bb, .15)) || hz.some(h => overlap({ x0: x, x1: x, z0: z, z1: z }, h, .4))) continue; if (anc.some(([a, b]) => Math.hypot(a - x, b - z) < minD)) continue; return [x, z]; } return null; };
    const spawn = (kind, n = 1, at = null) => { for (let i = 0; i < n; i++) { const rad = kind === 'boss' ? 1.3 : .6; let p = at ? [at[0] + rng.range(-1, 1), at[1] + rng.range(-1, 1)] : free(rad, r.kind === 'start' ? 1.5 : 3.2); if (at && mine.some(q => overlap({ x0: p[0] - .3, x1: p[0] + .3, z0: p[1] - .3, z1: p[1] + .3 }, q.bb, .1))) p = free(.4, 3); if (p) L.spawns.push({ kind, x: p[0], z: p[1], room: r.id }); } };
    r.anchors = anc;
    if (r.kind === 'boss') { L.spawns.push({ kind: 'boss', x: r.cx, z: r.cz, room: r.id }); spawn('vermin', 2 + (index > 4 ? 1 : 0)); }
    else if (r.kind === 'start') { const f = free(.5, 1.5) || [r.cx, r.cz]; L.entry = { x: f[0], z: f[1], face: Math.PI * 1.25 }; const s = L.spawns.length; for (let i = 0; i < 2; i++) { const p = free(.4, 1); if (p && Math.hypot(p[0] - f[0], p[1] - f[1]) > 3) L.spawns.push({ kind: index % 2 ? 'subject' : 'vermin', x: p[0], z: p[1], room: r.id }); } }
    else { let budget = 3.2 + index * .32 + (r.kind === 'exit' ? -.6 : .3); const w = [['vermin', .4], ['subject', .36], ['amorph', .24]]; const forced = index === 0 ? [null, ['subject', 'vermin'], ['amorph', 'subject'], ['vermin', 'subject']][r.id] || [] : []; for (const k of forced) { spawn(k, k === 'vermin' ? 3 : 1); } budget -= forced.length * 1.5;
      while (budget > .4) { let q = rng.next(), k = 'subject'; for (const [n, p] of w) { if (q < p) { k = n; break; } q -= p; } if (k === 'vermin') { const p = free(.5, 3.4); if (p) spawn('vermin', rng.int(2, 3) + (index > 5 ? 1 : 0), p); budget -= 1.5; } else { spawn(k); budget -= k === 'amorph' ? 1.3 : 1; } } }
    r.props = mine.map(p => p.id);
  }
  // corridors: a lamp, something alive, some mess
  for (const c of L.corridors) {
    const mx = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2, my = (c.ya + c.yb) / 2; const zx = c.axis === 'z';
    L.lamps.push({ id: id(), kind: 'wall', cold: false, color: def.lamp, intensity: 10, range: 8, flicker: rng.chance(.5) ? .7 : .15, seed: rng.range(0, 99), shadow: true, room: 'c' + c.id, prop: null, x: zx ? c.x0 + .5 : mx, y: my + 2.2, z: zx ? mz : c.z0 + .5, nx: zx ? 1 : 0, nz: zx ? 0 : 1 });
    if (rng.chance(.65)) { const k = rng.chance(.6) ? 'vermin' : 'subject'; for (let i = 0; i < (k === 'vermin' ? 2 : 1); i++) L.spawns.push({ kind: k, x: mx + (zx ? rng.range(-.7, .7) : (i - .5) * 1.2), z: mz + (zx ? (i - .5) * 1.2 : rng.range(-.7, .7)), room: 'c' + c.id }); }
    for (const k of ['stain', 'debris', 'growth', 'crack']) if (rng.chance(.45)) L.decor.push({ id: id(), kind: k, x: rng.range(c.x0 + .6, c.x1 - .6), z: rng.range(c.z0 + .8, c.z1 - .8), y: null, rot: rng.range(0, 6.28), s: rng.range(.5, .9), seed: rng.int(1, 1e9), room: 'c' + c.id, wall: false });
  }
  const S = L.stairwell; L.lamps.push({ id: id(), kind: 'wall', cold: false, color: index === 9 ? 0xffe2b8 : def.lamp, intensity: 14, range: 9, flicker: .1, seed: 5, shadow: true, room: 'stairwell', prop: null, x: S.axis === 'z' ? S.x0 + .55 : S.x0 + 2.6, y: S.yb + 3.6, z: S.axis === 'z' ? S.z0 + 2.6 : S.z0 + .55, nx: S.axis === 'z' ? 1 : 0, nz: S.axis === 'z' ? 0 : 1 });
  if (!L.entry) return null; L.keyRoom = keyRoom ? keyRoom.id : ex.id; L.exitRoom = ex.id;
  const xs = L.walls.flatMap(w => [w.x0, w.x1]), zs = L.walls.flatMap(w => [w.z0, w.z1]); L.bounds = { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 };
  L.zoneAt = (x, z) => { for (const c of L.corridors) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c; if (x >= S.x0 && x <= S.x1 && z >= S.z0 && z <= S.z1) return S; for (const r of L.rooms) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r; return null; };
  L.floorY = (x, z) => { const c = L.zoneAt(x, z); if (!c) return L._ly || 0; let y; if (c.axis) { const T = c === S ? .4 : WALL_T, a = c.axis === 'z' ? c.z0 : c.x0, b = c.axis === 'z' ? c.z1 : c.x1, v = c.axis === 'z' ? z : x; y = c.ya + (c.yb - c.ya) * clamp((v - a - (c === S ? 0 : T)) / (b - a - (c === S ? T : 2 * T)), 0, 1); } else y = c.y; return L._ly = y; };
  for (const d of L.decor) if (d.y === null) d.y = L.floorY(d.x, d.z);
  return L;
}
