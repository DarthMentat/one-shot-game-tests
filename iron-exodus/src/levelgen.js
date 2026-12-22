// Seeded district generator (pure). Combat areas sit on a street grid; everything between them becomes building lots.
import { RNG, LEVELS, PROPS, SLOPE, STOREY, clamp } from './data.js';

const overlap = (a, b, g) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const inside = (r, x, z, m = 0) => x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;
const DIR = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };
const OPP = { N: 'S', S: 'N', W: 'E', E: 'W' };

// what stands in the open: big cover, medium cover, low cover; weights by repetition
const PALETTE = {
  docks: { big: ['container', 'containers', 'container', 'truck'], mid: ['container', 'crates', 'forklift', 'reel', 'generator'], low: ['crates', 'drums', 'barrier', 'drums', 'pipes'] },
  industrial: { big: ['machine', 'truck', 'machine', 'container'], mid: ['pipes', 'machine', 'generator', 'reel', 'transformer'], low: ['drums', 'pipes', 'drums', 'crates', 'barrier'] },
  residential: { big: ['bus', 'van', 'rubble', 'fountain'], mid: ['car', 'car', 'busstop', 'rubble', 'van'], low: ['barrier', 'planter', 'car', 'rubble', 'drums'] },
  commercial: { big: ['tram', 'bus', 'pillar', 'statue'], mid: ['kiosk', 'sign', 'car', 'rubble', 'pillar'], low: ['planter', 'barrier', 'car', 'busstop', 'drums'] },
  cbd: { big: ['apc', 'pillar', 'tram', 'mechwreck'], mid: ['mechwreck', 'checkpoint', 'pillar', 'car', 'apc'], low: ['barrier', 'sandbags', 'rubble', 'barrier', 'drums'] },
  military: { big: ['apc', 'missiles', 'containers', 'radar'], mid: ['mechwreck', 'checkpoint', 'missiles', 'apc', 'generator'], low: ['sandbags', 'hedgehog', 'sandbags', 'barrier', 'drums'] },
};
const BURN = { docks: ['truck', 'machine'], industrial: ['machine', 'truck'], residential: ['car', 'van', 'bus'], commercial: ['car', 'van'], cbd: ['apc', 'car'], military: ['apc', 'truck'] };

export function generateLevel(index, seed) {
  for (let t = 0; t < 120; t++) { const L = build(index, (seed + t * 7919) >>> 0); if (L) return L; }
  throw new Error('district generation failed ' + index + '/' + seed);
}

/** which grid cells are combat areas, and which of them are joined by a street */
function planCells(index, rng) {
  const cells = [{ i: 0, j: 0, kind: 'start' }], links = [], used = new Map([['0,0', 0]]);
  const n = index === 0 ? 2 : 3; let run = 0, last = null;
  for (let k = 1; k <= n; k++) {
    let d = rng.chance(.5) ? 'N' : 'W'; if (d === last && run >= 1) d = d === 'N' ? 'W' : 'N'; run = d === last ? run + 1 : 0; last = d;
    const c = cells[k - 1], q = { i: c.i + DIR[d][0], j: c.j + DIR[d][1], kind: k === n ? (index === 5 ? 'evac' : index === 2 ? 'boss' : 'exit') : 'block' };
    used.set(q.i + ',' + q.j, k); cells.push(q); links.push([k - 1, k, d]);
  }
  if (index !== 2) { // the access module lies in a side block
    const opts = []; for (let k = index === 0 ? 1 : 1; k < n; k++) for (const d of 'NSWE') { const i = cells[k].i + DIR[d][0], j = cells[k].j + DIR[d][1]; if (!used.has(i + ',' + j)) opts.push([k, d, i, j]); }
    if (!opts.length) return null; const [k, d, i, j] = rng.pick(opts); used.set(i + ',' + j, cells.length); cells.push({ i, j, kind: 'key', branch: true }); links.push([k, cells.length - 1, d]);
  }
  let exitDir = null; if (index !== 5) { const e = cells[n], o = ['N', 'W'].filter(d => !used.has((e.i + DIR[d][0]) + ',' + (e.j + DIR[d][1]))); if (!o.length) return null; exitDir = rng.pick(o); }
  return { cells, links, exitDir, exit: n, used };
}

function build(index, seed) {
  const rng = new RNG(seed), def = LEVELS[index], plan = planCells(index, rng); if (!plan) return null;
  const L = { index, seed, def, areas: [], streets: [], doors: [], lots: [], props: [], decor: [], lamps: [], hazards: [], spawns: [], roads: [], key: null, exitway: null, pad: null, waterSides: [] };
  let nid = 1; const id = () => nid++;

  // ---- grid lines -------------------------------------------------------------------------------------------------
  const I = plan.cells.map(c => c.i), J = plan.cells.map(c => c.j), i0 = Math.min(...I) - 1, i1 = Math.max(...I) + 1, j0 = Math.min(...J) - 1, j1 = Math.max(...J) + 1;
  const axis = (a, b, sizes) => { const out = new Map(); let p = 0; for (let k = a; k <= b; k++) { const w = k === a || k === b ? 10 : sizes(k), g = rng.range(4.7, 5.8); out.set(k, { a: p, b: p + w, g }); p += w + g; } return out; };
  const special = plan.cells[plan.exit], big = index === 2 || index === 5;
  const X = axis(i0, i1, k => big && k === special.i ? 16.5 : rng.range(12.8, 15.2)), Z = axis(j0, j1, k => big && k === special.j ? 16.5 : rng.range(12.8, 15.2));

  // ---- combat areas -----------------------------------------------------------------------------------------------
  const GROUND = { docks: ['concrete', 'asphalt'], industrial: ['concrete', 'asphalt'], residential: ['asphalt', 'paving'], commercial: ['paving', 'asphalt'], cbd: ['asphalt', 'paving'], military: ['concrete', 'asphalt'] }[def.theme];
  plan.cells.forEach((c, k) => { const x = X.get(c.i), z = Z.get(c.j); L.areas.push({ id: k, kind: c.kind, branch: !!c.branch, x0: x.a, x1: x.b, z0: z.a, z1: z.b, y: 0, cx: (x.a + x.b) / 2, cz: (z.a + z.b) / 2, i: c.i, j: c.j, holes: { N: [], S: [], W: [], E: [] }, ground: c.kind === 'evac' ? 'concrete' : rng.pick(GROUND), seed: rng.int(1, 1e9) }); });

  // ---- streets ---------------------------------------------------------------------------------------------------
  const canalAt = new Set(); // grid gaps that are flooded cuts: streets over them become bridges
  for (const [a, b, d] of plan.links) {
    const A = L.areas[a], B = L.areas[b], bridge = index > 0 && index < 5 && rng.chance(.3) && !canalAt.size, kind = bridge ? 'bridge' : index > 0 && rng.chance(.25) ? 'alley' : 'street', w = kind === 'alley' ? 3 : rng.range(4, 4.8);
    let S; if (d === 'N' || d === 'S') { const x = rng.range(A.x0 + 2.6, A.x1 - 2.6 - w), up = d === 'N' ? A : B, dn = d === 'N' ? B : A; S = { axis: 'z', x0: x, x1: x + w, z0: dn.z1, z1: up.z0 }; up.holes.N.push([x, x + w]); dn.holes.S.push([x, x + w]); if (bridge) canalAt.add('z' + dn.j); }
    else { const z = rng.range(A.z0 + 2.6, A.z1 - 2.6 - w), lf = d === 'W' ? B : A, rt = d === 'W' ? A : B; S = { axis: 'x', x0: lf.x1, x1: rt.x0, z0: z, z1: z + w }; rt.holes.W.push([z, z + w]); lf.holes.E.push([z, z + w]); if (bridge) canalAt.add('x' + lf.i); }
    L.streets.push({ id: L.streets.length, kind, a, b, w, y: 0, seed: rng.int(1, 1e9), ...S });
  }
  const gateOn = (S, kind, extra) => { const z = S.axis === 'z'; const D = { id: id(), kind, axis: z ? 'x' : 'z', x: z ? (S.x0 + S.x1) / 2 : (S.x0 + S.x1) / 2, z: (S.z0 + S.z1) / 2, y: 0, w: S.w, h: kind === 'gate' ? 2.6 : 1.1, open: 0, locked: kind === 'gate', broken: false, ...extra }; L.doors.push(D); return D; };
  if (index === 5) gateOn(L.streets.find(s => s.b === plan.exit), 'gate', { checkpoint: true });
  else {
    const E = L.areas[plan.exit], d = plan.exitDir, w = 4.4; let S;
    if (d === 'N') { const x = rng.range(E.x0 + 2.6, E.x1 - 2.6 - w), g = E.z0 - Z.get(E.j - 1).b; S = { axis: 'z', x0: x, x1: x + w, z0: E.z0 - g, z1: E.z0 }; E.holes.N.push([x, x + w]); } else { const z = rng.range(E.z0 + 2.6, E.z1 - 2.6 - w), g = E.x0 - X.get(E.i - 1).b; S = { axis: 'x', x0: E.x0 - g, x1: E.x0, z0: z, z1: z + w }; E.holes.W.push([z, z + w]); }
    L.exitway = { id: 'exit', kind: 'exit', w, y: 0, ...S }; const D = gateOn(L.exitway, 'gate', { checkpoint: true, exit: true }); if (D.axis === 'x') D.z = S.z1 - 1; else D.x = S.x1 - 1;
  }
  if (index === 1 || index > 2) { const c = L.streets.filter(s => s.kind !== 'bridge' && s.b !== plan.exit && s.a !== 0); const s = c.find(s => L.areas[s.b].kind === 'key') || c[0]; if (s) gateOn(s, 'barricade', { hp: 7 + index, maxHp: 7 + index, flash: 0, locked: true }); }

  // ---- lots: everything that is neither area nor street -----------------------------------------------------------
  const walk = [...L.areas, ...L.streets]; if (L.exitway) walk.push(L.exitway);
  const carveR = [...L.streets]; if (L.exitway) { const e = L.exitway, long = { ...e }; if (e.axis === 'z') long.z0 -= 7; else long.x0 -= 7; carveR.push(long); L.exitRoad = long; }
  const carve = (r, c) => { if (!overlap(r, c, -1e-6)) return [r]; const o = [], x0 = Math.max(r.x0, c.x0), x1 = Math.min(r.x1, c.x1), z0 = Math.max(r.z0, c.z0), z1 = Math.min(r.z1, c.z1); if (r.x0 < x0) o.push({ ...r, x1: x0 }); if (r.x1 > x1) o.push({ ...r, x0: x1 }); if (r.z0 < z0) o.push({ ...r, x0, x1, z1: z0 }); if (r.z1 > z1) o.push({ ...r, x0, x1, z0: z1 }); return o; };
  const water = new Set(); let ship = null; const has = (i, j) => plan.used.has(i + ',' + j);
  if (def.theme === 'docks') { // harbour in the foreground, and a stranded freighter against a back quay
    L.waterSides = rng.chance(.5) ? ['S'] : ['E']; const c = []; for (const a of L.areas) for (const d of 'NW') { const i = a.i + DIR[d][0], j = a.j + DIR[d][1]; if (!has(i, j) && !(a.id === plan.exit && d === plan.exitDir)) c.push([a, d, i, j]); }
    if (c.length) { const [a, d, i, j] = rng.pick(c); ship = { a, d, i, j }; }
  }
  const raw = []; const put = (x0, z0, x1, z1, o) => { if (x1 - x0 > .01 && z1 - z0 > .01) raw.push({ x0, z0, x1, z1, ...o }); };
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const x = X.get(i), z = Z.get(j), nx = X.get(i + 1), nz = Z.get(j + 1), S = L.waterSides.includes('S') && j === j1, E = L.waterSides.includes('E') && i === i1, wet = S || E;
    const isShip = ship && ship.i === i && ship.j === j;
    if (!has(i, j)) put(x.a, z.a, isShip && ship.d === 'W' ? nx.a : x.b, isShip && ship.d === 'N' ? nz.a : z.b, isShip ? { kind: 'freighter', side: ship.d } : wet ? { kind: 'water' } : { cell: true });
    if (nx && !(isShip && ship.d === 'W')) put(x.b, z.a, nx.a, z.b, canalAt.has('x' + i) ? { kind: 'canal' } : (L.waterSides.includes('E') && i + 1 === i1) || S ? { kind: 'water' } : {});
    if (nz && !(isShip && ship.d === 'N')) put(x.a, z.b, x.b, nz.a, canalAt.has('z' + j) ? { kind: 'canal' } : (L.waterSides.includes('S') && j + 1 === j1) || E ? { kind: 'water' } : {});
    if (nx && nz) put(x.b, z.b, nx.a, nz.a, canalAt.has('x' + i) || canalAt.has('z' + j) ? { kind: 'canal' } : (L.waterSides.includes('S') && j + 1 === j1) || (L.waterSides.includes('E') && i + 1 === i1) || wet ? { kind: 'water' } : {});
  }
  let parts = raw; for (const c of carveR) parts = parts.flatMap(r => carve(r, c));
  // long strips become several buildings
  const split = r => { if (r.kind) return [r]; const w = r.x1 - r.x0, d = r.z1 - r.z0; if (w > 9 && w >= d) { const m = r.x0 + w * rng.range(.4, .6); return [...split({ ...r, x1: m }), ...split({ ...r, x0: m })]; } if (d > 9) { const m = r.z0 + d * rng.range(.4, .6); return [...split({ ...r, z1: m }), ...split({ ...r, z0: m })]; } return [r]; };
  parts = parts.flatMap(split);
  // annexes: ruins that bite a corner out of an area, so no two areas have the same outline
  const annex = [];
  for (const a of L.areas) { if (a.kind === 'boss' || a.kind === 'evac' || !rng.chance(.75)) continue; const w = rng.range(2.6, 4.2), d = rng.range(2.6, 4.2); for (const [sx, sz] of rng.shuffle([[0, 0], [1, 0], [0, 1], [1, 1]])) { const x0 = sx ? a.x1 - w : a.x0, z0 = sz ? a.z1 - d : a.z0, r = { x0, z0, x1: x0 + w, z1: z0 + d, annex: a.id }; const hit = (H, p, q) => H.some(([m, n]) => p < n + 1.8 && q > m - 1.8); if (hit(sz ? a.holes.S : a.holes.N, r.x0, r.x1) || hit(sx ? a.holes.E : a.holes.W, r.z0, r.z1)) continue; annex.push(r); break; } }
  parts.push(...annex);
  const zone = (x, z) => walk.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  /** tallest thing that may stand at x,z without hiding walkable ground behind it */
  L.maxH = (x, z) => { for (let s = 0; s < 17; s += .35) if (zone(x - s * Math.SQRT1_2, z - s * Math.SQRT1_2)) return s * SLOPE + .7; return 99; };
  const near = r => { let b = 1e9; for (const a of walk) b = Math.min(b, Math.hypot(Math.max(a.x0 - r.x1, r.x0 - a.x1, 0), Math.max(a.z0 - r.z1, r.z0 - a.z1, 0))); return b; };
  const bag = Object.entries(def.lots).flatMap(([k, n]) => Array(n).fill(k));
  for (const r of parts) {
    if (near(r) > 13) continue; const w = r.x1 - r.x0, d = r.z1 - r.z0; if (w < .02 || d < .02) continue;
    const lot = { id: id(), kind: r.kind || (Math.min(w, d) < 1.6 ? 'rubble' : rng.pick(bag)), x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, seed: rng.int(1, 1e9), annex: r.annex ?? null, side: r.side || null }; if (r.annex != null && (lot.kind === 'tanks' || lot.kind === 'stack')) lot.kind = def.theme === 'docks' ? 'warehouse' : 'factory';
    lot.low = lot.kind === 'water' || lot.kind === 'canal';
    // bays: the building is a grid of columns of storeys; damage bites into it and the view limit caps it
    const nx = lot.nx = Math.max(1, Math.round(w / 1.6)), nz = lot.nz = Math.max(1, Math.round(d / 1.6)), top = rng.int(def.storeys[0], def.storeys[1]); lot.hs = []; lot.hm = [];
    const bx = rng.range(0, nx), bz = rng.range(0, nz), bite = rng.chance(def.damage) ? rng.range(1.2, 3.2) : 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const m = lot.low ? 0 : L.maxH(r.x0 + i * w / nx, r.z0 + j * d / nz); let h = Math.min(top, Math.floor(m / STOREY)); const q = Math.hypot(i + .5 - bx, j + .5 - bz); if (q < bite) h = Math.min(h, Math.floor(q * 1.3)); if (h > 0 && rng.chance(def.damage * .16)) h--; lot.hs.push(h); lot.hm.push(m); }
    L.lots.push(lot);
  }

  // ---- roads through the areas (paint + kerbs only) ---------------------------------------------------------------
  for (const a of L.areas) { const v = [...a.holes.N.map(h => [h, 'N']), ...a.holes.S.map(h => [h, 'S'])], h = [...a.holes.W.map(h => [h, 'W']), ...a.holes.E.map(h => [h, 'E'])]; const mid = ([p, q]) => (p + q) / 2, hz = h.length ? mid(h[0][0]) : a.cz, hx = v.length ? mid(v[0][0]) : a.cx, W = 2.1;
    for (const [q, s] of v) L.roads.push({ area: a.id, axis: 'z', x0: q[0], x1: q[1], z0: s === 'N' ? a.z0 : hz, z1: s === 'N' ? hz : a.z1 }); for (const [q, s] of h) L.roads.push({ area: a.id, axis: 'x', z0: q[0], z1: q[1], x0: s === 'W' ? a.x0 : hx, x1: s === 'W' ? hx : a.x1 });
    const vx = v.map(q => mid(q[0])).concat(h.length ? [hx] : []), hzs = h.map(q => mid(q[0])).concat(v.length ? [hz] : []); if (vx.length > 1 && Math.max(...vx) - Math.min(...vx) > .5) L.roads.push({ area: a.id, axis: 'x', z0: hz - W, z1: hz + W, x0: Math.min(...vx) - W, x1: Math.max(...vx) + W }); if (hzs.length > 1 && Math.max(...hzs) - Math.min(...hzs) > .5) L.roads.push({ area: a.id, axis: 'z', x0: hx - W, x1: hx + W, z0: Math.min(...hzs) - W, z1: Math.max(...hzs) + W });
  }
  for (const r of L.roads) { const a = L.areas[r.area]; r.x0 = clamp(r.x0, a.x0, a.x1); r.x1 = clamp(r.x1, a.x0, a.x1); r.z0 = clamp(r.z0, a.z0, a.z1); r.z1 = clamp(r.z1, a.z0, a.z1); }

  // ---- furnishing -------------------------------------------------------------------------------------------------
  const pal = PALETTE[def.theme], late = index;
  const anchorsOf = r => { const a = []; for (const [p, q] of r.holes.N) a.push([(p + q) / 2, r.z0 + .8]); for (const [p, q] of r.holes.S) a.push([(p + q) / 2, r.z1 - .8]); for (const [p, q] of r.holes.W) a.push([r.x0 + .8, (p + q) / 2]); for (const [p, q] of r.holes.E) a.push([r.x1 - .8, (p + q) / 2]); return a; };
  for (const r of L.areas) {
    const mine = [], anc = r.anchors = anchorsOf(r), hz = [], keep = [], fixed = L.lots.filter(l => l.annex === r.id), arena = r.kind === 'boss' || r.kind === 'evac';
    const box = (k, x, z, rot) => { const P = PROPS[k], q = Math.round(rot / (Math.PI / 2)) & 1, w = q ? P.d : P.w, d = q ? P.w : P.d; return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }; };
    const connected = extra => { // flood fill with mech clearance; hazards count as blocked
      const s = .5, nx = Math.floor((r.x1 - r.x0) / s), nz = Math.floor((r.z1 - r.z0) / s), g = new Uint8Array(nx * nz), c = arena ? .95 : .72, obs = mine.map(p => p.bb).concat(hz, fixed, extra ? [extra] : []);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = r.x0 + (i + .5) * s, z = r.z0 + (j + .5) * s; if (x < r.x0 + .5 || x > r.x1 - .5 || z < r.z0 + .5 || z > r.z1 - .5 || obs.some(b => x > b.x0 - c && x < b.x1 + c && z > b.z0 - c && z < b.z1 + c)) g[i + j * nx] = 1; }
      const cell = ([x, z]) => clamp(Math.floor((x - r.x0) / s), 1, nx - 2) + clamp(Math.floor((z - r.z0) / s), 1, nz - 2) * nx, pts = anc.concat(keep).map(cell).map(k => g[k] ? [k - 1, k + 1, k - nx, k + nx].find(m => !g[m]) ?? k : k); if (pts.some(p => g[p])) return false;
      const st = [pts[0]]; g[pts[0]] = 2; let n = 1; while (st.length) { const k = st.pop(), i = k % nx, j = (k / nx) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= nx || y >= nz) continue; const m = x + y * nx; if (g[m] === 0) { g[m] = 2; n++; st.push(m); } } }
      let free = 0; for (const v of g) if (v !== 1) free++; return pts.every(p => g[p] === 2) && n > free * .97;
    };
    const put = (k, x, z, rot, o = {}) => {
      const gap = o.gap ?? 1.7, bb = box(k, x, z, rot); if (!(bb.x0 > r.x0 - .01 && bb.x1 < r.x1 + .01 && bb.z0 > r.z0 - .01 && bb.z1 < r.z1 + .01)) return null;
      if (anc.some(([ax, az]) => overlap(bb, { x0: ax, x1: ax, z0: az, z1: az }, 2)) || keep.some(([ax, az]) => overlap(bb, { x0: ax, x1: ax, z0: az, z1: az }, .85))) return null;
      if (mine.some(p => overlap(bb, p.bb, p.touch && o.touch ? .06 : gap)) || fixed.some(f => overlap(bb, f, o.wall ? .02 : gap)) || hz.some(h => overlap(bb, h, .7))) return null;
      // either flush with a building or a mech's width away from it: no dead slots in between
      if (!o.wall) for (const e of [bb.x0 - r.x0, r.x1 - bb.x1, bb.z0 - r.z0, r.z1 - bb.z1]) if (e > .35 && e < 1.6) return null;
      if (!connected(bb)) return null; const P = PROPS[k], p = { id: id(), kind: k, x, z, y: 0, rot, w: P.w, d: P.d, h: P.h, shape: P.shape, variant: o.variant || 0, seed: rng.int(1, 1e9), area: r.id, bb, gone: false, touch: !!o.touch }; mine.push(p); L.props.push(p); return p;
    };
    const back = (k, o = {}) => { const P = PROPS[k]; for (let t = 0; t < 40; t++) { const n = rng.chance(.5), p = n ? put(k, rng.range(r.x0 + P.w / 2 + .2, r.x1 - P.w / 2 - .2), r.z0 + P.d / 2 + .05, 0, { wall: true, ...o }) : put(k, r.x0 + P.d / 2 + .05, rng.range(r.z0 + P.w / 2 + .2, r.z1 - P.w / 2 - .2), Math.PI / 2, { wall: true, ...o }); if (p) return p; } return null; };
    const edge = (k, o = {}) => { const P = PROPS[k]; for (let t = 0; t < 24; t++) { const s = rng.int(0, 3), al = rng.chance(.7); const q = al ? P.w : P.d, e = (al ? P.d : P.w) / 2 + .12; let x, z, rot; if (s === 0) { x = rng.range(r.x0 + 1, r.x1 - 1); z = r.z1 - e; rot = al ? Math.PI : Math.PI / 2; } else if (s === 1) { x = r.x1 - e; z = rng.range(r.z0 + 1, r.z1 - 1); rot = al ? -Math.PI / 2 : 0; } else if (s === 2) { x = r.x0 + e; z = rng.range(r.z0 + 1, r.z1 - 1); rot = al ? Math.PI / 2 : 0; } else { x = rng.range(r.x0 + 1, r.x1 - 1); z = r.z0 + e; rot = al ? 0 : Math.PI / 2; } void q; const p = put(k, x, z, rot, { gap: 1.7, ...o }); if (p) return p; } return null; };
    const open = (k, o = {}) => { for (let t = 0; t < 30; t++) { const x = rng.range(r.x0 + 2.6, r.x1 - 2.6), z = rng.range(r.z0 + 2.6, r.z1 - 2.6); if (o.back && (x - r.cx) + (z - r.cz) > 1) continue; if (o.minC && Math.hypot(x - r.cx, z - r.cz) < o.minC) continue; const p = put(k, x, z, rng.int(0, 3) * Math.PI / 2, o); if (p) return p; } return null; };
    const front = s => { const q = Math.round(s.rot / (Math.PI / 2)); return [[0, 1], [1, 0], [0, -1], [-1, 0]][((q % 4) + 4) % 4]; };
    const lamp = o => { const l = { id: id(), kind: 'fire', cold: false, color: def.lamp, intensity: 15, range: 10, flicker: .15, seed: rng.range(0, 99), shadow: true, area: r.id, prop: null, y: 1.4, ...o }; L.lamps.push(l); return l; };
    const cold = o => lamp({ cold: true, color: def.cold, intensity: 8, range: 7, shadow: false, ...o });
    if (arena) { keep.push([r.cx, r.cz]); if (r.kind === 'evac') { L.pad = { x: r.cx, z: r.cz, r: 2.9, area: r.id }; for (const [a, b] of [[-2.6, 0], [2.6, 0], [0, 2.6], [0, -2.6]]) keep.push([r.cx + a, r.cz + b]); } }

    // interactives first
    if (r.kind === 'exit' || r.kind === 'boss' || (index === 5 && r.id === plan.exit - 1)) { const s = back('station'); if (!s) return null; const f = front(s); s.use = [s.x + f[0] * 1.5, s.z + f[1] * 1.5]; s.active = 0; keep.push(s.use); cold({ kind: 'station', x: s.x + f[0] * 1.0, y: 1.9, z: s.z + f[1] * 1.0, prop: s.id, intensity: 7 }); }
    const nSup = r.kind === 'start' ? 1 : arena ? 0 : r.branch ? 1 : r.kind === 'exit' ? (rng.chance(.5) ? 1 : 0) : (index === 0 || rng.chance(.75) ? 1 : 0);
    for (let i = 0; i < nSup; i++) for (let t = 0; t < 8; t++) { const s = edge('supply') || open('supply'); if (!s) continue; const f = front(s), ux = s.x + f[0] * 1.35, uz = s.z + f[1] * 1.35; if (ux < r.x0 + .6 || ux > r.x1 - .6 || uz < r.z0 + .6 || uz > r.z1 - .6 || mine.some(p => p !== s && overlap({ x0: ux, x1: ux, z0: uz, z1: uz }, p.bb, .8)) || fixed.some(p => overlap({ x0: ux, x1: ux, z0: uz, z1: uz }, p, .8))) { mine.pop(); L.props.pop(); continue; } s.use = [ux, uz]; keep.push(s.use); s.open = 0; s.used = false; s.loot = { salvage: rng.int(14, 20) + index * 3, kit: rng.chance(index === 0 && r.kind === 'start' ? 1 : .35) ? 1 : 0 }; break; }
    if (r.kind === 'key') { let ok = false; for (let t = 0; t < 60 && !ok; t++) { const x = rng.range(r.x0 + 2.4, r.x1 - 2.4), z = rng.range(r.z0 + 2.4, r.z1 - 2.4); if (anc.every(([a, b]) => Math.hypot(a - x, b - z) > 5) && !fixed.some(f => overlap({ x0: x, x1: x, z0: z, z1: z }, f, 1)) && !mine.some(f => overlap({ x0: x, x1: x, z0: z, z1: z }, f.bb, 1))) { L.key = { x, z, y: 0, area: r.id, taken: false }; keep.push([x, z]); ok = true; } } if (!ok) return null; }

    // hazards: electrified pavement, ruptured pipes, malfunctioning defence turrets
    const wants = []; if (r.kind !== 'start' && !arena) { if (index === 0) { if (r.id === 1) wants.push('plate'); } else { const k = rng.shuffle(['plate', 'jet', 'turret']); if (rng.chance(.8)) wants.push(k[0]); if (rng.chance(.12 * index)) wants.push(k[1]); } }
    const hzOk = bb => !(anc.some(([a, b]) => overlap(bb, { x0: a, x1: a, z0: b, z1: b }, 1.7)) || keep.some(([a, b]) => overlap(bb, { x0: a, x1: a, z0: b, z1: b }, 1.1)) || mine.some(p => overlap(bb, p.bb, .7)) || fixed.some(p => overlap(bb, p, .7)) || !connected(bb));
    for (const w of wants) for (let t = 0; t < 40; t++) {
      if (w === 'turret') { const p = open('turret', { back: true }); if (p) L.hazards.push({ id: id(), kind: 'turret', prop: p.id, x: p.x, z: p.z, y: 1.15, aim: rng.range(-3, 3), phase: 'off', t: rng.range(0, 2), hp: 12, dead: false, flash: 0, shots: 0, area: r.id }); break; }
      let bb, H; if (w === 'plate') { const a = rng.range(2.2, 3.2), b = rng.range(2.2, 3.2), x = rng.range(r.x0 + 1.8, r.x1 - 1.8 - a), z = rng.range(r.z0 + 1.8, r.z1 - 1.8 - b); bb = { x0: x, z0: z, x1: x + a, z1: z + b }; H = { kind: 'plate', x: x + a / 2, z: z + b / 2 }; }
      else { const n = rng.chance(.5), len = rng.range(3, 4), c = n ? rng.range(r.x0 + 1.6, r.x1 - 1.6) : rng.range(r.z0 + 1.6, r.z1 - 1.6); bb = n ? { x0: c - .65, x1: c + .65, z0: r.z0, z1: r.z0 + len } : { x0: r.x0, x1: r.x0 + len, z0: c - .65, z1: c + .65 }; H = { kind: 'jet', x: n ? c : r.x0, z: n ? r.z0 : c, nx: n ? 0 : 1, nz: n ? 1 : 0, len }; }
      if (!hzOk(bb)) continue; hz.push(bb); L.hazards.push({ id: id(), ...H, ...bb, y: 0, phase: 'off', t: rng.range(0, 2), area: r.id }); break;
    }

    // warm light first (it matters most): something burning, then floodlights / street lamps / barrels
    const s0 = L.lamps.length; let warm = 0; const want = arena ? 4 : rng.int(3, 4);
    { const k = rng.pick(BURN[def.theme]), p = (arena ? edge(k, { variant: 1 }) : null) || open(k, { variant: 1, minC: arena ? 5 : 0 }) || edge(k, { variant: 1 }); if (p) { warm++; lamp({ kind: 'fire', x: p.x, y: p.h + .75, z: p.z, prop: p.id, color: 0xff7a2a, flicker: 1, intensity: 19, range: 11 }); } }
    const post = def.theme === 'docks' || def.theme === 'industrial' || def.theme === 'military' ? ['floodlight', 'firebarrel', 'floodlight', 'streetlight'] : ['streetlight', 'firebarrel', 'streetlight', 'floodlight'];
    for (let t = 0, q = 0; t < 30 && warm < want; t++) { const k = post[q % post.length], p = edge(k, { gap: 1.5 }); if (!p || L.lamps.slice(s0).some(l => Math.hypot(l.x - p.x, l.z - p.z) < 4.8)) { if (p) { mine.pop(); L.props.pop(); } if (t % 8 === 7) q++; continue; } q++; warm++;
      const dx = r.cx - p.x, dz = r.cz - p.z, dl = Math.hypot(dx, dz) || 1; p.aim = Math.atan2(dx, dz);
      if (k === 'firebarrel') lamp({ kind: 'fire', x: p.x, y: 1.45, z: p.z, prop: p.id, color: 0xff7a2a, flicker: 1, intensity: 14 }); else if (k === 'floodlight') lamp({ kind: 'flood', x: p.x + dx / dl * .5, y: 2.15, z: p.z + dz / dl * .5, prop: p.id, intensity: 18, range: 11 }); else lamp({ kind: 'street', x: p.x + dx / dl * .8, y: 2.75, z: p.z + dz / dl * .8, prop: p.id, intensity: 18, range: 10.5, flicker: rng.chance(.5) ? rng.range(.4, .8) : .1 }); }
    if (warm < 2) return null;
    // cold accents: a sparking transformer, a dying sign, a lit interior, a buzzing wall panel
    let chill = 0; if (rng.chance(.5)) { const p = back('transformer'); if (p) { chill++; const f = front(p); cold({ kind: 'transformer', x: p.x + f[0] * .8, y: 1.3, z: p.z + f[1] * .8, prop: p.id, color: 0x5aa2ff, flicker: .8, intensity: 11, range: 7.5 }); } }
    if ((def.theme === 'commercial' || def.theme === 'cbd' || def.theme === 'residential') && rng.chance(.7)) { const p = edge('sign', { variant: 1 }); if (p) { chill++; cold({ kind: 'sign', x: p.x, y: 1.7, z: p.z + .5, prop: p.id, flicker: .8, intensity: 6 }); } }

    // cover
    const nB = arena ? 0 : r.kind === 'start' ? 1 : 2, nM = arena ? 1 : r.kind === 'start' ? 1 : rng.int(2, 3), nL = arena ? 4 : rng.int(2, 4);
    if (r.kind === 'boss') for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put('pillar', r.cx + a * 4.7, r.cz + b * 4.5, 0);
    for (let i = 0; i < nB; i++) open(i ? rng.pick(pal.big) : pal.big[rng.int(0, 1)], { back: rng.chance(.6), touch: true });
    for (let i = 0; i < nM; i++) { const k = rng.pick(pal.mid); rng.chance(.5) ? open(k, { minC: arena ? 5.5 : 0 }) || edge(k) : edge(k) || open(k, { minC: arena ? 5.5 : 0 }); }
    for (let i = 0; i < nL; i++) { const k = rng.pick(pal.low); rng.chance(arena ? .2 : .6) ? open(k, { minC: arena ? 5.5 : 0 }) : edge(k); }

    // decor (never collides)
    const dec = (kind, o = {}) => { for (let t = 0; t < 14; t++) { const x = rng.range(r.x0 + .8, r.x1 - .8), z = rng.range(r.z0 + .8, r.z1 - .8), b = { x0: x, x1: x, z0: z, z1: z }; if (!o.any && (mine.some(p => overlap(b, p.bb, o.m ?? .5)) || fixed.some(p => overlap(b, p, o.m ?? .5)))) continue; L.decor.push({ id: id(), kind, x, z, y: 0, rot: rng.range(0, 6.28), s: rng.range(o.a ?? .6, o.b ?? 1.2), seed: rng.int(1, 1e9), area: r.id, wall: false }); return; } };
    const N = v => Math.floor(v + rng.next());
    for (let i = N(1.5 + def.wet * 3.4); i--;) dec('puddle', { a: .8, b: 2.1 }); for (let i = N(2 + def.damage * 3); i--;) dec('crack', { a: .9, b: 2.1, any: true }); for (let i = N(1 + def.damage); i--;) dec('crater', { a: .6, b: 1.2 }); for (let i = N(1.6); i--;) dec('cables', { a: .9, b: 1.7 }); for (let i = N(2 + def.damage * 3); i--;) dec('debris', { a: .6, b: 1.3 }); for (let i = N(2); i--;) dec('scorch', { a: .8, b: 1.8, any: true }); for (let i = N(1.6); i--;) dec('oil', { a: .5, b: 1.2, any: true }); for (let i = N(1.2); i--;) dec('manhole', { a: .4, b: .45 }); for (let i = N(1.6); i--;) dec('litter', { a: .8, b: 1.6 });
    // things on the facades behind the area (back sides only, so the camera sees them)
    const taken = [...L.lamps.filter(l => l.area === r.id)]; const wdec = (kind, y, w, o = {}) => { for (let t = 0; t < 24; t++) { const n = rng.chance(.5), x = n ? rng.range(r.x0 + w, r.x1 - w) : r.x0, z = n ? r.z0 : rng.range(r.z0 + w, r.z1 - w); const H = n ? r.holes.N : r.holes.W, c = n ? x : z; if (H.some(([p, q]) => c + w / 2 > p - .5 && c - w / 2 < q + .5) || fixed.some(f => overlap({ x0: x, x1: x, z0: z, z1: z }, f, w / 2 + .1))) continue; const lot = L.lots.find(l => n ? Math.abs(l.z1 - r.z0) < .05 && x - w / 2 > l.x0 && x + w / 2 < l.x1 : Math.abs(l.x1 - r.x0) < .05 && z - w / 2 > l.z0 && z + w / 2 < l.z1); if (!lot || lot.low || lot.kind === 'rubble' || lot.kind === 'tanks') continue; const a = lot, bi = n ? clamp(Math.floor((x - a.x0) / (a.x1 - a.x0) * a.nx), 0, a.nx - 1) + (a.nz - 1) * a.nx : a.nx - 1 + clamp(Math.floor((z - a.z0) / (a.z1 - a.z0) * a.nz), 0, a.nz - 1) * a.nx; if (a.hs[bi] < (o.st || 1)) continue; if (L.decor.some(q => q.wall && Math.hypot(q.x - x, q.z - z) < (w + q.w) / 2 + .25) || taken.some(l => l.wall && Math.hypot(l.x - x, l.z - z) < 1.6)) continue; const D = { id: id(), kind, x, z, y, nx: n ? 0 : 1, nz: n ? 1 : 0, rot: n ? 0 : Math.PI / 2, s: 1, w, seed: rng.int(1, 1e9), area: r.id, lot: lot.id, wall: true }; L.decor.push(D); return D; } };
    { const w = wdec('walllamp', 1.75, .5); if (w) lamp({ kind: 'wall', x: w.x + w.nx * .45, y: 1.7, z: w.z + w.nz * .45, decor: w.id, wall: true, intensity: 12, range: 8.5, flicker: rng.chance(.4) ? .6 : .1 }); }
    if (chill < 2) { const w = wdec('litwindow', .55, 1.5); if (w) cold({ kind: 'window', x: w.x + w.nx * .8, y: .9, z: w.z + w.nz * .8, decor: w.id, flicker: .5, intensity: 7 }); }
    if (rng.chance(.8)) wdec('signage', 1.45, 2.2, { st: 2 }); if (rng.chance(.6)) wdec('poster', .75, 1); if (rng.chance(.6)) wdec('pipes', 0, .8); if (rng.chance(.5)) wdec('fireescape', 0, 1.4, { st: 2 });

    // hostile machines
    const free = (rad, minD) => { for (let t = 0; t < 80; t++) { const x = rng.range(r.x0 + 1, r.x1 - 1), z = rng.range(r.z0 + 1, r.z1 - 1), b = { x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad }; if (mine.some(p => overlap(b, p.bb, .15)) || fixed.some(p => overlap(b, p, .15)) || hz.some(h => overlap({ x0: x, x1: x, z0: z, z1: z }, h, .5)) || anc.some(([a, c]) => Math.hypot(a - x, c - z) < minD)) continue; return [x, z]; } return null; };
    const spawn = (kind, n = 1) => { const c = free(.8, r.kind === 'start' ? 1.5 : 4); if (!c) return; for (let i = 0; i < n; i++) L.spawns.push({ kind, x: clamp(c[0] + (n > 1 ? rng.range(-1, 1) : 0), r.x0 + .8, r.x1 - .8), z: clamp(c[1] + (n > 1 ? rng.range(-1, 1) : 0), r.z0 + .8, r.z1 - .8), area: r.id }); };
    if (arena) { L.spawns.push({ kind: 'boss', x: r.cx, z: r.cz - 2, area: r.id }); spawn('drone', index === 5 ? 3 : 2); }
    else if (r.kind === 'start') { let far = null; for (let t = 0; t < 30 && !far; t++) { const f = free(.7, 2); if (f && anc.every(([a, b]) => Math.hypot(a - f[0], b - f[1]) > 5)) far = f; } far ||= free(.7, 1.5) || [r.cx, r.cz]; const o = anc[0]; L.entry = { x: far[0], z: far[1], face: Math.atan2(o[0] - far[0], o[1] - far[1]) }; for (const k of index === 0 ? ['drone', 'drone', 'walker'] : ['drone', 'drone', 'drone', 'walker']) for (let t = 0; t < 40; t++) { const p = free(.6, 1); if (p && Math.hypot(p[0] - far[0], p[1] - far[1]) > (k === 'walker' ? 6 : 4.5)) { L.spawns.push({ kind: k, x: p[0], z: p[1], area: r.id }); break; } } }
    else { let budget = 3.4 + late * .55 + (r.kind === 'exit' ? -.4 : 0); const forced = index === 0 ? { 1: ['support', 'walker'], 2: ['walker', 'drone'], 3: ['drone', 'walker'] }[r.id] || [] : []; for (const k of forced) { spawn(k, k === 'drone' ? 3 : 1); budget -= 1.5; }
      while (budget > .5) { const q = rng.next(); if (q < .38) { spawn('drone', rng.int(2, 3) + (index > 3 ? 1 : 0)); budget -= 1.4; } else if (q < .78) { spawn('walker'); budget -= 1.2; } else { spawn('support'); budget -= 1.6; } } }
  }

  // ---- streets: a light, a bit of a mess, something hostile --------------------------------------------------------
  for (const s of L.streets) {
    const z = s.axis === 'z', mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, tag = 's' + s.id;
    if (s.kind !== 'bridge') L.decor.push({ id: id(), kind: 'walllamp', x: z ? s.x0 : mx + 1.2, z: z ? mz + 1.2 : s.z0, y: 1.6, nx: z ? 1 : 0, nz: z ? 0 : 1, rot: z ? Math.PI / 2 : 0, s: 1, w: .5, seed: 1, area: tag, lot: null, wall: true });
    L.lamps.push({ id: id(), kind: s.kind === 'bridge' ? 'post' : 'wall', cold: false, color: def.lamp, intensity: 12, range: 8.5, flicker: rng.chance(.5) ? .7 : .15, seed: rng.range(0, 99), shadow: true, area: tag, prop: null, decor: s.kind === 'bridge' ? null : nid - 2, x: z ? s.x0 + .45 : mx + 1.2, y: s.kind === 'bridge' ? 1.7 : 1.55, z: z ? mz + 1.2 : s.z0 + .45 });
    if (rng.chance(.7) && !L.doors.some(d => inside(s, d.x, d.z, -.1))) { const k = rng.chance(.55) ? 'drone' : 'walker'; for (let i = 0; i < (k === 'drone' ? 2 : 1); i++) L.spawns.push({ kind: k, x: mx + (z ? (i ? .7 : -.7) : 0) * (k === 'drone' ? 1 : 0), z: mz + (z ? 0 : (i ? .7 : -.7)) * (k === 'drone' ? 1 : 0), area: tag }); }
    for (const k of ['debris', 'crack', 'scorch', 'puddle', 'litter']) if (rng.chance(.5)) L.decor.push({ id: id(), kind: k, x: rng.range(s.x0 + .6, s.x1 - .6), z: rng.range(s.z0 + .6, s.z1 - .6), y: 0, rot: rng.range(0, 6.28), s: rng.range(.5, 1), seed: rng.int(1, 1e9), area: tag, wall: false });
  }
  if (L.exitway) { const s = L.exitway, z = s.axis === 'z'; L.lamps.push({ id: id(), kind: 'gate', cold: false, color: def.lamp, intensity: 15, range: 9.5, flicker: .1, seed: 5, shadow: true, area: 'exit', prop: null, x: z ? s.x0 + .5 : s.x1 + .5, y: 2.6, z: z ? s.z1 + .5 : s.z0 + .5 }); }
  if (!L.entry) return null; L.exitArea = plan.exit; L.keyArea = L.key ? L.key.area : plan.exit;
  const xs = L.lots.flatMap(w => [w.x0, w.x1]), zs = L.lots.flatMap(w => [w.z0, w.z1]); L.bounds = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  L.walk = walk; L.zoneAt = (x, z) => { for (const r of walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r; return null; };
  L.floorY = () => 0;
  return L;
}
