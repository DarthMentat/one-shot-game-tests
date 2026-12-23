// Seeded city generator (pure). A district is a stack of strips ("bands": piers, streets, yards, gardens) running along x and crossed from
// south (+z) to north (-z). Rows of buildings lie between them, pierced by passages that each need a different bit of cat. Half the seeds are mirrored (x <-> z).
import { RNG, LEVELS, PROPS, CURIOS, SLOPE, STOREY, clamp } from './data.js';
import { Nav } from './nav.js';

const over = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const H = Math.PI / 2, FAR = 18, mid = (a, b) => (a + b) / 2;
const DEPTH = { pier: 11.5, street: 14, yard: 12.8, court: 12.2, market: 13.4, garden: 13, crossing: 20.4, estate: 18.5, stable: 12.6 }, SW = 3.4; // SW = sidewalk depth
const PASS_W = { wagon: 3.1, fence: 2.9, gap: 2.7, wall: 2.9, plank: 2.9, ledge: 3.3, cat: 2.7, open: 2.5, gate: 3, cart: 2.9 };

// what leans on the walls and what stands in the open, by district
const BACK = { docks: ['crates', 'barrels', 'barrel', 'sacks', 'rope', 'baskets', 'crate'], industrial: ['crates', 'barrels', 'sacks', 'crate', 'ashcan', 'barrel'], tenement: ['ashcan', 'washtub', 'crate', 'barrel', 'hatch', 'stoop', 'crates', 'stoop'], market: ['crates', 'baskets', 'barrels', 'sacks', 'crate', 'newsstand', 'baskets'], townhouse: ['stoop', 'stoop', 'urn', 'bench', 'hatch', 'stoop'], mansion: ['urn', 'bench', 'hedge', 'urn'] };
const OPEN = {
  pier: ['crates', 'barrels', 'rope', 'baskets', 'crane', 'handcart', 'anchor', 'sacks', 'crate'], yard_docks: ['wagon', 'crates', 'handcart', 'barrels', 'rope', 'sacks', 'crate', 'crane'], yard_industrial: ['coal', 'machine', 'wagon', 'barrels', 'handcart', 'machine', 'crates'],
  court: ['shed', 'privy', 'washtub', 'crate', 'barrel', 'handcart', 'ashcan'], market: ['stall', 'stall', 'stall', 'pushcart', 'baskets', 'stall', 'crates', 'barrel'], garden: ['fountain', 'hedge', 'hedge', 'tree', 'bench', 'hedge', 'urn', 'tree'], estate: ['fountain', 'hedge', 'statue', 'hedge', 'tree', 'hedge', 'urn', 'tree', 'hedge'], stable: ['hay', 'carriage', 'shed', 'trough', 'hay', 'barrel', 'handcart'],
};
const TREAT = { docks: ['fish', 'fish', 'scrap'], industrial: ['scrap', 'sausage', 'fish'], tenement: ['scrap', 'milk', 'fish'], market: ['fish', 'cheese', 'sausage'], townhouse: ['cheese', 'milk', 'scrap'], mansion: ['cheese', 'milk', 'fish'] };
const VEH = { docks: ['wagon', 'dray', 'cart'], industrial: ['dray', 'wagon', 'cart'], tenement: ['cart', 'wagon', 'horsecar', 'hansom'], market: ['cart', 'hansom', 'wagon', 'horsecar'], townhouse: ['hansom', 'brougham', 'cart'], mansion: ['brougham', 'hansom', 'brougham'] };
const PEDS = { docks: ['sailor', 'docker', 'docker', 'worker', 'fishwife'], industrial: ['worker', 'worker', 'foreman', 'teamster', 'worker'], tenement: ['woman', 'worker', 'child', 'woman', 'oldman'], market: ['lady', 'woman', 'gent', 'worker', 'police', 'child'], townhouse: ['lady', 'gent', 'nurse', 'gent', 'maid'], mansion: ['gent', 'lady', 'footman', 'gent', 'lady'] };
const FRIEND = { docks: 'fishwife', industrial: 'foreman', tenement: 'woman', market: 'grocer', townhouse: 'maid', mansion: 'cook' };

export const rejects = {};
const why = (L, r) => { rejects[r] = (rejects[r] || 0) + 1; return null; };
export function generateLevel(index, seed) {
  for (let t = 0; t < 300; t++) { const L = build(index, (seed + t * 7919) >>> 0); if (L) { L.tries = t + 1; return L; } }
  throw new Error('district generation failed ' + index + '/' + seed);
}

/** world-space boxes of a prop */
export function propBoxes(p) {
  const P = PROPS[p.kind]; let b = P.boxes;
  if (P.sized) {
    const { w, d, h } = p; if (p.kind === 'fence') { const f = p.spiked ? 'n' : 'c', o = p.hole; b = o ? [[mid(-w / 2, o.x - o.w / 2), 0, o.x - o.w / 2 + w / 2, d, 0, h, f], [mid(w / 2, o.x + o.w / 2), 0, w / 2 - o.x - o.w / 2, d, 0, h, f], [o.x, 0, o.w, d, o.h, h, f]] : [[0, 0, w, d, 0, h, f]]; }
    else if (p.kind === 'plank') b = [[0, 0, w, d, -.1, h]]; else b = [[0, 0, w, d, 0, h, p.kind === 'wall' ? 'c' : p.kind === 'ledge' ? '' : 'n']];
  }
  const s = Math.round(Math.sin(p.rot)), c = Math.round(Math.cos(p.rot)), q = s !== 0;
  return b.map(([x, z, w, d, y0, y1, f = '']) => { const X = p.x + x * c + z * s, Z = p.z - x * s + z * c, hw = (q ? d : w) / 2, hd = (q ? w : d) / 2; return { x0: X - hw, x1: X + hw, z0: Z - hd, z1: Z + hd, y0: y0 + p.y, y1: y1 + p.y, climb: f.includes('c'), stand: !f.includes('n'), prop: p, on: true }; });
}

function build(index, seed) {
  const rng = new RNG(seed), def = LEVELS[index], th = def.theme, W = rng.range(22.5, 26.5);
  const L = { index, seed, def, W, bands: [], rows: [], passages: [], pockets: [], outer: [], floors: [], walk: [], lots: [], props: [], decor: [], lamps: [], hazards: [], people: [], dogs: [], cats: [], rats: [], pigeons: [], traffic: [], treats: [], curios: [], rests: [], warm: [], loose: [], solids: [], exit: null, home: null, friend: null, gates: [], start: null };
  let nid = 1; const id = () => nid++;

  // ---- strips and rows --------------------------------------------------------------------------------------------
  let z = 0; const n = def.bands.length;
  def.bands.forEach((kind, k) => {
    const d = DEPTH[kind] * rng.range(.96, 1.06), st = kind === 'street' || kind === 'crossing', a0 = st || kind === 'estate' ? 0 : rng.range(0, 2.5), a1 = st || kind === 'estate' ? W : W - rng.range(0, 2.5);
    const b = { id: k, kind, street: st, x0: a0, x1: a1, z0: z - d, z1: z, y: 0, seed: rng.int(1, 1e9), ground: st ? 'paving' : kind === 'pier' ? 'planks' : kind === 'garden' || kind === 'estate' ? 'garden' : kind === 'court' ? 'dirt' : 'cobble', roads: [], mouths: [] }; L.bands.push(b); L.walk.push(b); z -= d;
    if (st) { // carriageways, a little below the pavement
      const R = kind === 'street' ? [[b.z0 + SW, b.z1 - SW]] : [[b.z0 + SW, mid(b.z0, b.z1) - 1.25], [mid(b.z0, b.z1) + 1.25, b.z1 - SW]];
      for (const [r0, r1] of R) { const r = { x0: -FAR, x1: W + FAR, z0: r0, z1: r1, y: -.12, kind: 'road', band: k }; b.roads.push(r); L.floors.push(r); }
      for (const [o0, o1] of [[-FAR, 0], [W, W + FAR]]) L.outer.push({ x0: o0, x1: o1, z0: b.z0, z1: b.z1, y: 0, band: k });
    }
    if (k < n - 1) { const g = rng.range(7.5, 8.3); L.rows.push({ id: k, z0: z - g, z1: z }); z -= g; }
  });
  const last = L.bands[n - 1], north = { id: n - 1, z0: last.z0 - 10, z1: last.z0, final: true }; L.rows.push(north);

  // ---- passages ---------------------------------------------------------------------------------------------------
  const ways = rng.shuffle(['wagon', 'plank', 'fence', 'ledge', 'gap', 'wall', 'open']), blocked = index > 0 && rng.chance(.75) ? rng.int(0, n - 2) : -1; let side = rng.chance(.5) ? 1 : 0;
  if (index === 0) { const f = rng.shuffle([['wagon', 'fence'], ['plank', 'gap']]).flat(); ways.splice(0, ways.length, ...f, 'ledge', 'wall'); }
  L.start = { x: side ? 3.2 : W - 3.2, z: L.bands[0].z1 - rng.range(2.4, 3.4) };
  const passage = (row, kind, x, extra) => { const w = PASS_W[kind], p = { id: L.passages.length, kind, row: row.id, x0: x - w / 2, x1: x + w / 2, z0: row.z0, z1: row.z1, x, z: mid(row.z0, row.z1), w, y: 0, seed: rng.int(1, 1e9), ...extra }; L.passages.push(p); L.walk.push(p); return p; };
  for (let k = 0; k < n - 1; k++) {
    const A = L.bands[k], C = L.bands[k + 1], lo = Math.max(A.x0, C.x0) + 2.6, hi = Math.min(A.x1, C.x1) - 2.6, a = rng.range(.02, .22), xs = side ? [lo + (hi - lo) * (1 - a), lo + (hi - lo) * rng.range(.12, .5)] : [lo + (hi - lo) * a, lo + (hi - lo) * rng.range(.5, .88)];
    const k1 = ways[(k * 2) % ways.length], k2 = k === blocked ? 'cat' : ways[(k * 2 + 1) % ways.length]; const p = passage(L.rows[k], k1, xs[0]), q = passage(L.rows[k], k2, xs[1], { alt: true }); for (const m of [p, q]) { A.mouths.push([m.x, m.w, 0]); C.mouths.push([m.x, m.w, 1]); } side = 1 - side;
  }
  const exitKind = rng.pick(def.exits), ex = side ? last.x1 - rng.range(2.8, 6) : last.x0 + rng.range(2.8, 6);
  if (exitKind !== 'home') { const p = passage(north, exitKind, ex, { exit: true }); last.mouths.push([p.x, p.w, 0]); L.exit = { kind: exitKind, x: p.x, z: north.z1 - 6.6, passage: p.id, open: exitKind !== 'gate' && exitKind !== 'cart', found: false }; }
  else { // the kitchen behind the servants' entrance
    const w = 8.4, x0 = clamp(ex - w / 2, last.x0 + 1, last.x1 - w - 1), r = { x0, x1: x0 + w, z0: north.z1 - 6.6, z1: north.z1, y: .12, kitchen: true }; L.walk.push(r); const dx = x0 + w * .5; last.mouths.push([dx, 2.6, 0]);
    L.home = { rect: r, door: { x: dx, z: north.z1 - .2, w: 1.5, open: 0 }, bowl: { x: x0 + 2, z: r.z0 + 3.6 }, bed: { x: x0 + 2.4, z: r.z0 + 1.5 }, cook: { x: dx + 1.9, z: r.z1 - 1.6 } }; L.exit = { kind: 'home', x: dx, z: north.z1 - 2.4, open: false, found: false };
  }

  // ---- pockets: dead-end yards cut into the rows ------------------------------------------------------------------
  for (const row of L.rows) {
    const S = L.bands[row.id], N = L.bands[row.id + 1]; for (let t = 0, got = 0; t < 14 && got < (row.final ? 1 : 2); t++) {
      const w = rng.range(4.2, 5.4), d = rng.range(3.5, 4.1), toS = row.final || rng.chance(.55), B0 = toS ? S : N, x = rng.range(B0.x0 + w / 2 + .6, B0.x1 - w / 2 - .6), r = { x0: x - w / 2, x1: x + w / 2, z0: toS ? row.z1 - d : row.z0, z1: toS ? row.z1 : row.z0 + d }; if (!toS && B0.street && index < 2 && rng.chance(.5)) continue;
      const kit = L.home && row.final ? L.home.rect : null; if ([...L.passages, ...L.pockets, ...(kit ? [kit] : [])].some(p => over(r, p, 1.7))) continue;
      const closed = !row.final && got === 0 && rng.chance(.6); L.pockets.push({ id: L.pockets.length, kind: closed ? 'backyard' : 'nook', row: row.id, band: B0.id, south: toS, x, z: mid(r.z0, r.z1), y: 0, seed: rng.int(1, 1e9), closed, ...r }); L.walk.push(L.pockets.at(-1)); B0.mouths.push([x, w, toS ? 0 : 1, true]); got++;
    }
  }

  // ---- building lots ----------------------------------------------------------------------------------------------
  const zones = [...L.walk, ...L.outer]; const zone = (x, z) => { for (const r of zones) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true; return false; };
  /** tallest thing that may stand at x,z without hiding ground behind it */
  L.maxH = (x, z) => { for (let s = 0; s < 22; s += .4) if (zone(x - s * Math.SQRT1_2, z - s * Math.SQRT1_2)) return s * SLOPE + .7; return 99; };
  const raw = [], put = (x0, z0, x1, z1, o = {}) => { if (x1 - x0 > .05 && z1 - z0 > .05) raw.push({ x0, z0, x1, z1, ...o }); };
  const X0 = -FAR, X1 = W + FAR, wet = th === 'docks';
  for (const row of L.rows) {
    const cuts = [...L.passages.filter(p => p.row === row.id), ...L.pockets.filter(p => p.row === row.id)]; if (row.final && L.home) cuts.push(L.home.rect); cuts.sort((a, b) => a.x0 - b.x0); let x = X0;
    for (const c of cuts) { put(x, row.z0, c.x0, row.z1, { row: row.id }); if (c.z0 > row.z0 + .1) put(c.x0, row.z0, c.x1, c.z0, { row: row.id, behind: true }); if (c.z1 < row.z1 - .1) put(c.x0, c.z1, c.x1, row.z1, { row: row.id }); x = c.x1; } put(x, row.z0, X1, row.z1, { row: row.id });
  }
  { const p = L.passages.find(p => p.exit); L.exitRoad = p ? { x0: p.x0, x1: p.x1, z0: p.z0 - 9, z1: p.z0 } : null; if (p) { put(X0, p.z0 - 9, p.x0, p.z0); put(p.x1, p.z0 - 9, X1, p.z0); } else put(X0, north.z0 - 5, X1, north.z0); }
  for (const b of L.bands) if (!b.street) { const w = b.kind === 'pier'; if (w) { put(-9.5, b.z0 + .8, b.x0 - 1.3, b.z1 + 5, { kind: 'ship' }); put(X0, b.z0, -9.5, b.z1, { kind: 'water' }); put(-9.5, b.z0, b.x0, b.z0 + .8, { kind: 'water' }); put(b.x0 - 1.3, b.z0 + .8, b.x0, b.z1, { kind: 'water' }); put(b.x1, b.z0, X1, b.z1, { kind: 'water' }); } else { put(X0, b.z0, b.x0, b.z1); put(b.x1, b.z0, X1, b.z1); } }
  if (wet) { put(-9.5, 5, X1, 10, { kind: 'water' }); put(X0, 0, -9.5, 10, { kind: 'water' }); put(L.bands[0].x0 - 1.3, 0, X1, 5, { kind: 'water' }); } else put(X0, 0, X1, 8.4);
  const split = r => { if (r.kind) return [r]; const w = r.x1 - r.x0, d = r.z1 - r.z0; if (w > 8.6) { const m = r.x0 + w * rng.range(.38, .62); return [...split({ ...r, x1: m }), ...split({ ...r, x0: m })]; } if (d > 11) { const m = mid(r.z0, r.z1); return [...split({ ...r, z1: m }), ...split({ ...r, z0: m })]; } return [r]; };
  const bag = Object.entries(def.lots).flatMap(([k, m]) => Array(m).fill(k)), near = r => { let b = 1e9; for (const a of L.walk) b = Math.min(b, Math.hypot(Math.max(a.x0 - r.x1, r.x0 - a.x1, 0), Math.max(a.z0 - r.z1, r.z0 - a.z1, 0))); return b; };
  for (const r of raw.flatMap(split)) {
    if (near(r) > 14) continue; const w = r.x1 - r.x0, d = r.z1 - r.z0, lot = { id: id(), kind: r.kind || rng.pick(bag), row: r.row ?? null, behind: !!r.behind, x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, seed: rng.int(1, 1e9) };
    lot.low = lot.kind === 'water'; const nx = lot.nx = Math.max(1, Math.round(w / 2.6)), nz = lot.nz = Math.max(1, Math.round(d / 2.6)), top = rng.int(def.storeys[0], def.storeys[1]); lot.hs = []; lot.hm = []; const tall = r.row != null && !r.behind && w > 3.5 && rng.chance(.3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let m = lot.low ? 0 : L.maxH(r.x0 + i * w / nx, r.z0 + j * d / nz); if (tall && j === nz - 1 && m > 6 && m < 12) m += STOREY; lot.hm.push(m); lot.hs.push(lot.low ? 0 : Math.min(top, Math.floor(m / STOREY))); }
    L.lots.push(lot);
  }

  // ---- props ------------------------------------------------------------------------------------------------------
  const quarter = r => Math.round(r / H) & 1, bbox = (P, x, z, rot) => { const q = quarter(rot), w = q ? P.d : P.w, d = q ? P.w : P.d; return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }; };
  const add = (kind, x, z, rot, o = {}) => { const P = PROPS[kind], p = { id: id(), kind, x, z, y: 0, rot, w: o.w ?? P.w, d: o.d ?? P.d, h: o.h ?? P.h, variant: rng.int(0, 2), seed: rng.int(1, 1e9), band: null, gone: false, ...o }; p.bb = bbox(p, x, z, rot); L.props.push(p); return p; };
  const keep = []; // rectangles where nothing may stand
  for (const b of L.bands) for (const [x, w, s, pocket] of b.mouths) keep.push({ x0: x - w / 2 - .2, x1: x + w / 2 + .2, z0: s ? b.z1 - 2 : b.z0, z1: s ? b.z1 : b.z0 + (pocket ? 1.7 : 2) });
  keep.push({ x0: L.start.x - 1.2, x1: L.start.x + 1.2, z0: L.start.z - 1.2, z1: L.start.z + 1.2 });
  const place = (r, kind, x, z, rot, o = {}) => { const bb = bbox(PROPS[kind], x, z, rot), g = o.gap ?? 1.05; if (bb.x0 < r.x0 - .01 || bb.x1 > r.x1 + .01 || bb.z0 < r.z0 - .01 || bb.z1 > r.z1 + .01) return null; if (keep.some(k => over(bb, k)) || L.props.some(p => over(bb, p.bb, p.tight && o.tight ? .05 : g))) return null; if (!o.wall) for (const e of [bb.x0 - r.x0, r.x1 - bb.x1, bb.z0 - r.z0, r.z1 - bb.z1]) if (e > .2 && e < 1) return null; return add(kind, x, z, rot, { band: r.id ?? null, ...o }); };
  const lit = o => { const l = { id: id(), kind: 'gas', cold: false, color: def.lamp, intensity: 15, range: 10, flicker: .15, seed: rng.range(0, 99), shadow: true, on: 1, band: null, prop: null, y: 2.4, ...o }; L.lamps.push(l); return l; };
  const lamppost = (x, z, b, on = 1) => { const p = place({ ...b }, 'lamppost', x, z, 0, { gap: .55, wall: true }); if (p) p.lamp = lit({ x, z, y: 3.75, intensity: 24, range: 12, band: b.id, prop: p.id, on, color: def.lamp }).id; return p; };
  const back = (b, kind, o = {}) => { const P = PROPS[kind]; for (let t = 0; t < 26; t++) { const west = !b.street && rng.chance(.35), p = west ? place(b, kind, b.x0 + P.d / 2 + .04, rng.range(b.z0 + P.w / 2 + .3, b.z1 - P.w / 2 - .3), H, { wall: true, ...o }) : place(b, kind, rng.range(b.x0 + P.w / 2 + .3, b.x1 - P.w / 2 - .3), b.z0 + P.d / 2 + .04, 0, { wall: true, ...o }); if (p) return p; } return null; };
  const open = (b, kind, o = {}) => { for (let t = 0; t < 34; t++) { const p = place(b, kind, rng.range(b.x0 + 1, b.x1 - 1), rng.range(b.z0 + 1, b.z1 - 1), (o.quarter ? rng.int(0, 1) * 2 : rng.int(0, 3)) * H, o); if (p) return p; } return null; };
  const treat = (o, value = 1, kind = rng.pick(TREAT[th])) => { L.treats.push({ id: id(), kind, value, x: 0, y: 0, z: 0, taken: false, ...o }); }; // {on: prop, lx, lz} is resolved after mirroring
  const topOf = p => { const bs = PROPS[p.kind].boxes; if (!bs) return null; let m = null; for (const b of bs) if (!(b[6] || '').includes('n') && (!m || b[5] > m[5])) m = b; return m && { on: p, lx: m[0], lz: m[1], y: m[5] }; };
  const free = (r, x, z, m = .5) => !L.props.some(p => over({ x0: x, x1: x, z0: z, z1: z }, p.bb, m)) && x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;
  const spot = (r, m = .6, f) => { for (let t = 0; t < 40; t++) { const x = rng.range(r.x0 + m, r.x1 - m), z = rng.range(r.z0 + m, r.z1 - m); if (free(r, x, z, m) && (!f || f(x, z))) return { x, z }; } return null; };
  const curio = (r, x, z, rot = 0) => { const p = place(r, 'curio', x, z, rot, { gap: .5, wall: true, variant: rng.int(0, CURIOS.length - 1) }); if (p) L.curios.push({ id: id(), prop: p, kind: CURIOS[p.variant], found: false }); return p; };
  const person = (role, b, o) => { const p = { id: id(), role, band: b.id, seed: rng.int(1, 1e9), lantern: false, route: [], loop: true, speed: rng.range(1.15, 1.6), ...o }; L.people.push(p); return p; };

  // inside the passages
  for (const p of L.passages) {
    if (p.exit) p.z = p.z1 - 3.2; const { x, z, w } = p; const wl = (cold = rng.chance(.3)) => { const zz = p.z1 - rng.range(1.2, 2); lit({ kind: cold ? 'moon' : 'wall', cold, color: cold ? def.cold : def.lamp, x: p.x0 + .35, z: zz, y: 2.7, intensity: cold ? 9 : 13, range: cold ? 8 : 9, flicker: cold ? 0 : .2, shadow: !cold, wall: [1, 0] }); }; wl(p.exit ? false : undefined);
    const o = { band: null, passage: p.id, wall: true, tight: true };
    if (p.kind === 'wagon') add('wagon', x, z, rng.chance(.5) ? 0 : Math.PI, o);
    if (p.kind === 'fence' || p.kind === 'wall') { const f = p.kind === 'fence'; add(p.kind, x, z, 0, { ...o, w, d: f ? .34 : .5, h: f ? 2.2 : rng.range(1.75, 2.35) }); const s = rng.chance(.5) ? 1 : -1; if (f || rng.chance(.5)) add('crate', x + s * (w / 2 - .65), z + .85 + (f ? 0 : .1), 0, o); if (rng.chance(.6)) add(rng.pick(['barrel', 'crate']), x - s * (w / 2 - .65), z - .9, 0, o); }
    if (p.kind === 'gap') { const s = rng.pick([-1, 1]) * (w / 2 - rng.range(.6, .95)); add('fence', x, z, 0, { ...o, w, d: .34, h: 2.9, spiked: true, hole: { x: s, w: .86, h: .66 } }); p.hx = x + s; if (rng.chance(.7)) add('barrel', x - Math.sign(s) * (w / 2 - .5), z + 1, 0, o); }
    if (p.kind === 'plank') { const d = 3.9; L.floors.push({ x0: p.x0, x1: p.x1, z0: z - d / 2, z1: z + d / 2, y: -.7, kind: 'pit' }); L.hazards.push({ id: id(), kind: 'gutter', x0: p.x0, x1: p.x1, z0: z - d / 2, z1: z + d / 2, x, z, y: -.42, fx: 1, fz: 0, pit: true }); add('plank', x + rng.range(-.5, .5), z, 0, { ...o, w: .46, d: d + .9, h: .07 }); }
    if (p.kind === 'ledge') { add('ledge', p.x0 + .3, z, 0, { ...o, w: .6, d: 5.2, h: 1.45 }); add('cargo', p.x0 + .6 + (w - .6) / 2, z, 0, { ...o, w: w - .6, d: 3.8, h: 2.9 }); add('crate', p.x0 + 1.35, z + 2.65, 0, { ...o }); }
    if (p.kind === 'cat') L.cats.push({ id: id(), x, z: z + .4, post: true, passage: p.id, seed: rng.int(1, 1e9), face: 0 });
    if (p.kind === 'gate') L.gates.push(add('gate', x, p.z1 - 1.2, 0, { ...o, w, d: .24, h: 2.7, open: 0 }));
    if (p.kind === 'cart') { const d = add('dray', x, p.z1 - 3.4, Math.PI, { ...o }); d.leaves = true; L.exit.dray = d; }
    if (p.kind !== 'cat' && p.kind !== 'plank' && rng.chance(.5)) L.rats.push({ x: p.x1 - .5, z: p.z0 + 1.3, hx: p.x1 + .2, hz: p.z0 + 1.3 });
    if (!p.exit && rng.chance(.55)) treat({ x: x + rng.range(-.5, .5), z: p.z0 + .8 });
  }

  // the way out: shelter beside it, and somebody kind
  { const kx = L.exit.x, s = last.z0 + .62; let bed = null; for (const dx of rng.shuffle([-2.9, 2.9, -3.8, 3.8, 4.8, -4.8])) { bed = L.home ? null : place(last, 'bed', kx + dx, s, 0, { wall: true, gap: .35 }); if (bed) { keep.push({ x0: bed.x - .9, x1: bed.x + .9, z0: bed.z - .5, z1: bed.z + 1.6 }); break; } } if (!L.home) { if (!bed) return why(L, 'bed'); L.rests.push({ id: id(), prop: bed, x: bed.x, z: bed.z, y: .16, used: false }); lit({ kind: 'wall', x: bed.x, z: last.z0 + .3, y: 2.5, intensity: 9, range: 7, flicker: .2, shadow: false, wall: [0, 1], band: last.id }); }
    const needs = L.exit.kind === 'gate', fb = needs ? last : rng.pick(L.bands.slice(L.home ? 0 : 1, L.home ? 2 : n)); if (needs || rng.chance(.8)) { const s = spot({ x0: fb.x0 + 1, x1: fb.x1 - 1, z0: fb.street ? fb.z0 + .3 : fb.z0 + 1.4, z1: fb.street ? fb.z0 + 1.6 : fb.z1 - 2 }, .55, (x, z) => !keep.some(k => over({ x0: x - .6, x1: x + 1.2, z0: z - .3, z1: z + .9 }, k))); if (!s) return why(L, 'friendspot'); L.friend = { id: id(), role: FRIEND[th], band: fb.id, x: s.x, z: s.z, bx: s.x + .75, bz: s.z + .55, seed: rng.int(1, 1e9), gate: needs ? L.gates[0].id : null }; keep.push({ x0: s.x - .8, x1: s.x + 1.4, z0: s.z - .6, z1: s.z + 1.2 }); } }

  // ---- the strips --------------------------------------------------------------------------------------------------
  for (const b of L.bands) {
    const st = b.street, w = b.x1 - b.x0, late = index;
    if (st) {
      for (const r of b.roads) keep.push(r); const kN = b.z0 + SW - .45, kS = b.z1 - SW + .45, laneN = { z0: b.z0 + 1.62, z1: kN - .3, x0: -FAR, x1: W + FAR }, laneS = { z0: kS + .3, z1: b.z1 - 1.62, x0: -FAR, x1: W + FAR }; keep.push(laneN, laneS);
      const dark = rng.chance(.7), o = rng.range(2.5, 5), step = rng.range(8.5, 10.5); let c = 0; for (let x = b.x0 + o; x < b.x1 - 1; x += step) lamppost(x, kN, b, dark && c++ === 1 ? 0 : 1); lamppost(b.x0 + o + step * .5, kS, b); if (w > 24) lamppost(b.x0 + o + step * 1.5, kS, b);
      if (b.kind === 'crossing') { const m = mid(b.z0, b.z1); for (let x = 3.5; x < W - 1; x += rng.range(6.4, 7.4)) add('elpillar', x, m, 0, { band: b.id }); lamppost(6.9, m, b); lamppost(W - 6, m, b); person('police', b, { route: [{ x: W * .5, z: m, act: 'signal', dur: 1e9, face: 0 }] }); }
      const heavy = b.kind === 'crossing' ? .62 : 1; b.roads.forEach((r, i) => { const h = (r.z1 - r.z0) / 4, c = mid(r.z0, r.z1); L.traffic.push({ id: id(), band: b.id, z: c - h, dir: -1, x0: -FAR + .5, x1: W + FAR - .5, speed: rng.range(3.6, 4.6), gap: rng.range(4.6, 7) * heavy, kinds: VEH[th], seed: rng.int(1, 1e9) }, { id: id(), band: b.id, z: c + h, dir: 1, x0: -FAR + .5, x1: W + FAR - .5, speed: rng.range(3.4, 4.4), gap: rng.range(4.8, 7.5) * heavy, kinds: VEH[th], seed: rng.int(1, 1e9) }); });
      // pavements: people stream along both, coming from and going to where the city continues
      const nP = 3 + Math.min(3, Math.floor(index * .8)); for (let i = 0; i < nP; i++) { const N = i % 3 !== 2, L0 = N ? laneN : laneS, zz = rng.range(L0.z0 + .1, L0.z1 - .1), d = rng.chance(.5) ? 1 : -1, stop = rng.range(b.x0 + 2, b.x1 - 2); person(rng.pick(PEDS[th]), b, { lantern: rng.chance(.22), route: [{ x: d > 0 ? -FAR + 2 : W + FAR - 2, z: zz, act: 'pass', dur: rng.range(0, 3) }, { x: stop, z: zz, act: 'look', dur: rng.range(1.5, 4), face: N ? Math.PI : 0 }, { x: d > 0 ? W + FAR - 2 : -FAR + 2, z: zz, act: 'pass', dur: rng.range(1, 5) }], phase: rng.next() }); }
      if (dark) { const d = L.lamps.filter(l => l.band === b.id && l.on === 0)[0]; if (d) person('lamplighter', b, { route: [{ x: d.x + 6, z: laneN.z0 + .5, act: 'look', dur: 3 }, { x: d.x + .55, z: d.z - .62, act: 'lamp', dur: 3.5, face: -.7, lampId: d.id }, { x: Math.max(1, d.x - 7), z: laneN.z0 + .5, act: 'look', dur: 14 }], loop: true }); }
      const bk = rng.int(4, 6); for (let i = 0; i < bk; i++) back(b, rng.pick(BACK[th]), { gap: .75 }); for (let i = 0; i < 3; i++) { const k = rng.pick(BACK[th].filter(k => PROPS[k].d < 1.35)), P = PROPS[k]; place(b, k, rng.range(b.x0 + 1.4, b.x1 - 1.4), b.z1 - P.d / 2 - .04, Math.PI, { wall: true, gap: .8 }); }
      if (index < 5 && rng.chance(.6)) place(b, 'hydrant', rng.range(2, W - 2), kS, 0, { gap: .6, wall: true }); if (index > 3) for (let i = 0; i < 3; i++) place(b, 'tree', rng.range(1.5, W - 1.5), rng.chance(.6) ? kN : kS, 0, { gap: 1, wall: true });
      if (rng.chance(.6) && b.kind !== 'crossing') { const zz = b.roads[0].z1 - .3; L.hazards.push({ id: id(), kind: 'gutter', x0: 0, x1: W, z0: zz - .3, z1: zz + .3, x: W / 2, z: zz, y: -.1, fx: rng.pick([-1, 1]), fz: 0 }); }
      if (rng.chance(.55)) { const k = rng.range(4, W - 4), s = rng.pick(['sweeper', 'vendor', 'newsboy']); person(s === 'vendor' && th === 'mansion' ? 'footman' : s, b, s === 'sweeper' ? { route: [{ x: k, z: b.z0 + 1.9, act: 'sweep', dur: 5, face: .4 }, { x: clamp(k + 1.8, 1, W - 1), z: b.z0 + 1.9, act: 'sweep', dur: 6, face: -.5 }] } : { route: [{ x: k, z: b.z0 + 1.9, act: s === 'vendor' ? 'sell' : 'call', dur: 1e9, face: 0 }] }); }
      if (index === 0 || rng.chance(.75)) L.dogs.push({ id: id(), kind: 'stray', band: b.id, seed: rng.int(1, 1e9), route: [0, 1, 2].map(() => ({ x: rng.range(2, W - 2), z: rng.chance(.6) ? laneN.z0 + .5 : laneS.z0 + .5 })) });
      if (rng.chance(.5)) L.hazards.push({ id: id(), kind: 'drop', variant: 'pot', x: rng.range(3, W - 3), z: b.z0 + 1.1, r: .75, y: 0, top: 5.6, period: rng.range(6, 11), phase: 'idle', t: rng.range(0, 6) });
    } else {
      // one long climb with a beam to balance on, then the big pieces, then the clutter
      if (b.kind === 'estate') estate(b); const run = b.kind !== 'estate' && (b.id === 0 || rng.chance(.85)) ? (rng.chance(.7) ? open(b, 'beamrun', { quarter: true }) : open(b, 'beamrun')) : null; if (run) { run.variant = { docks: 0, industrial: 0, tenement: 1, market: 0, townhouse: 2, mansion: 2 }[th]; treat({ on: run, lx: .8, lz: 0, y: 1.9 }, 1); if (rng.chance(.6)) treat({ on: run, lx: 3.2, lz: 0, y: 1.9 }); }
      if (index === 0 && b.id === 0) { const q = open(b, 'shed'); if (q) { const t = topOf(q); if (t) treat(t, 2); } }
      const list = OPEN[b.kind === 'yard' ? 'yard_' + th : b.kind], k = rng.int(5, 7); const big = list.slice(0, 2); for (const q of big) open(b, q); for (let i = 0; i < k; i++) open(b, rng.pick(list)); const nb = rng.int(3, 5); for (let i = 0; i < nb; i++) back(b, rng.pick(BACK[th].filter(q => q !== 'stoop' && q !== 'newsstand' || b.kind === 'court')), { gap: .8 });
      for (const p of L.props) if (p.band === b.id && ['shed', 'crates', 'wagon', 'newsstand', 'crane'].includes(p.kind) && rng.chance(.5)) treat(topOf(p));
      // fires and lamps
      if (['pier', 'yard', 'stable'].includes(b.kind) || (b.kind === 'court' && rng.chance(.8)) || (b.kind === 'market' && rng.chance(.5))) { const p = open(b, 'brazier', { gap: 1.1 }); if (p) { p.lamp = lit({ kind: 'fire', x: p.x, z: p.z, y: 1.5, intensity: 19, range: 11, flicker: 1, band: b.id, prop: p.id, color: 0xff8630 }).id; const s = spot({ x0: p.x - 1.7, x1: p.x + 1.7, z0: p.z - 1.7, z1: p.z + 1.7 }, .3, (x, z) => free(b, x, z, .5) && Math.hypot(x - p.x, z - p.z) > 1.1); if (s) L.warm.push({ id: id(), x: s.x, z: s.z, y: 0, used: false }); } }
      if (['garden', 'market', 'pier', 'yard', 'court', 'stable'].includes(b.kind)) for (let i = 0, m = b.kind === 'garden' || b.kind === 'market' ? 2 : 1; i < m; i++) for (let t = 0; t < 12; t++) if (lamppost(rng.range(b.x0 + 2, b.x1 - 2), rng.range(b.z0 + 3, b.z1 - 1.5), b)) break;
      for (const p of L.props) if (p.kind === 'stall' && p.band === b.id) { const s = Math.sin(p.rot), c = Math.cos(p.rot); p.lamp = lit({ kind: 'lantern', x: p.x + s * .5, z: p.z + c * .5, y: 2.35, intensity: 10, range: 7, flicker: .3, shadow: false, band: b.id, prop: p.id }).id; const sx = p.x - s * 1.25, sz = p.z - c * 1.25; if (free(b, sx, sz, .3)) person(rng.pick(['fishmonger', 'grocer', 'baker', 'butcher']), b, { route: [{ x: sx, z: sz, act: rng.chance(.35) ? 'pack' : 'sell', dur: 1e9, face: p.rot }] }); p.variant = rng.int(0, 3); }
      workers(b);
      if (b.kind !== 'garden' && b.kind !== 'estate' && (b.id > 0 || index > 0) || b.kind === 'garden' && rng.chance(.5)) L.dogs.push({ id: id(), kind: 'stray', band: b.id, seed: rng.int(1, 1e9), route: [0, 1, 2].map(() => spot(b, .8) || { x: b.x0 + 2, z: b.z0 + 2 }) });
      if (['pier', 'yard'].includes(b.kind)) { const cr = L.props.find(p => p.kind === 'crane' && p.band === b.id), s = cr && spot({ x0: cr.x - 4, x1: cr.x + 4, z0: cr.z - 4, z1: cr.z + 4 }, .9, (x, z) => free(b, x, z, 1.25) && Math.hypot(x - cr.x, z - cr.z) > 2.4 && !keep.some(k => over({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }, k))); if (s) { cr.aim = Math.atan2(s.x - cr.x, s.z - cr.z); L.hazards.push({ id: id(), kind: 'drop', variant: 'bale', x: s.x, z: s.z, r: 1.15, y: 0, top: 5.2, period: rng.range(4, 6), phase: 'idle', t: rng.range(0, 4), prop: cr.id }); } }
      else if (b.kind === 'court') { const s = spot(b, 1, (x) => true); if (s) L.hazards.push({ id: id(), kind: 'drop', variant: 'pot', x: s.x, z: b.z0 + 1.1, r: .75, y: 0, top: 5.6, period: rng.range(6, 10), phase: 'idle', t: rng.range(0, 5) }); }
      if (rng.chance(.7)) { const s = L.props.filter(p => p.band === b.id && p.kind === 'crates' && !p.unstable); if (s.length) { const p = rng.pick(s); p.unstable = true; const c = Math.cos(p.rot), n = Math.sin(p.rot); L.hazards.push({ id: id(), kind: 'topple', prop: p.id, x: p.x - .6 * c, z: p.z + .6 * n, r: 1.2, phase: 'idle', t: 0, fx: n, fz: c }); } }
      const s = spot(b, 1); if (s && b.kind !== 'garden' && b.kind !== 'estate' && rng.chance(.8) && Math.hypot(s.x - L.start.x, s.z - L.start.z) > 5) L.hazards.push({ id: id(), kind: 'slick', x: s.x, z: s.z, r: rng.range(.8, 1.2), y: 0 });
      if (b.kind === 'court') { const q = []; for (let i = 0; i < 2; i++) { const a = open(b, 'post', { gap: .8 }); if (a) q.push(a); } if (q.length === 2) L.decor.push({ kind: 'laundry', x: q[0].x, z: q[0].z, x2: q[1].x, z2: q[1].z, y: 2.5, seed: rng.int(1, 1e9), band: b.id }); }
    }
    // living things and finds common to every strip
    { const m = rng.int(1, 2); for (let i = 0; i < m; i++) { const s = spot({ x0: b.x0, x1: b.x1, z0: st ? b.z0 : b.z0 + 1, z1: st ? b.z0 + SW : b.z1 - 1 }, .7); if (s) for (let j = 0, f = rng.int(4, 6); j < f; j++) L.pigeons.push({ x: s.x + rng.range(-1, 1), z: clamp(s.z + rng.range(-1, 1), b.z0 + .3, b.z1 - .3), flock: L.pigeons.length - j, seed: rng.int(1, 1e9) }); } }
    for (let i = 0, m = index < 4 ? 3 : 1; i < m; i++) { const p = rng.pick(L.props.filter(p => p.band === b.id && p.h < 2.5 && !PROPS[p.kind].sized)); if (p) { const x = p.bb.x1 + .4, z = rng.range(p.bb.z0, p.bb.z1); if (free(b, x, z, .25)) L.rats.push({ x, z, hx: p.x, hz: p.z }); } }
    { const c = spot(b, .9, (x, z) => !b.roads.some(r => z > r.z0 - .5 && z < r.z1 + .5)); if (c) { const zz = st ? b.z0 + .4 : c.z; curio(b, c.x, zz); } }
    for (let i = 0; i < 3; i++) { const s = spot(b, .55, (x, z) => !b.roads.some(r => z > r.z0 - .3 && z < r.z1 + .3)); if (s) treat(s); }
    for (let i = 0; i < 5; i++) { const s = spot(b, .5); if (s) L.loose.push({ id: id(), kind: rng.pick({ garden: ['leaves'], estate: ['leaves'], stable: ['leaves', 'can'], market: ['apple', 'papers', 'cabbage', 'papers'], street: ['papers', 'papers', 'can', 'leaves'], crossing: ['papers', 'can'], pier: ['papers', 'can', 'bottle', 'basket'], yard: ['papers', 'can', 'bottle'], court: ['papers', 'can', 'ball', 'basket'] }[b.kind]), x: s.x, z: s.z, seed: rng.int(1, 1e9) }); }
    const dn = rng.int(5, 8); for (let i = 0; i < dn; i++) { const x = rng.range(b.x0 + 1, b.x1 - 1), z = rng.range(b.z0 + .8, b.z1 - .8); L.decor.push({ kind: rng.chance(def.wet) ? 'puddle' : rng.pick(b.ground === 'garden' ? ['leaves', 'leaves', 'moss'] : ['crack', 'litter', 'straw', 'grate', 'stain', 'crack']), x, z, rot: rng.range(0, 6.28), s: rng.range(.6, 1.5), seed: rng.int(1, 1e9), band: b.id }); }
  }

  /** iron railings across the whole garden with a shut gate; the ways in are a hole in the hedge and the old wall */
  function estate(b) {
    const zz = b.z1 - 4.4, parts = rng.shuffle(['hedge', 'wall', 'rail']), gx = W / 2; const seg = (x0, x1, kind) => { const w = x1 - x0, x = mid(x0, x1), o = { band: b.id, estate: true }; if (kind === 'wall') { add('wall', x, zz, 0, { ...o, w, d: .5, h: 1.95 }); } else if (kind === 'hedge') { const p = add('fence', x, zz, 0, { ...o, w, d: .7, h: 2.3, spiked: true, hedge: true, hole: { x: rng.range(-w / 2 + 1, w / 2 - 1), w: .9, h: .7 } }); p.route = true; } else add('railing', x, zz, 0, { ...o, w, d: .16, h: 2.5 }); };
    const x1 = gx - 1.6, x2 = gx + 1.6, m = parts[0] === 'rail' || parts[1] === 'rail' ? x1 * .5 : x1 * .45; seg(0, m, parts[0]); seg(m, x1, parts[1]); add('gate', gx, zz, 0, { band: b.id, w: 3.2, d: .24, h: 2.9, shut: true, open: 0 }); const c = mid(x2, W); seg(x2, c, parts[2]); seg(c, W, parts[0] === 'rail' ? 'wall' : parts[0] === 'wall' ? 'hedge' : 'wall');
    for (const s of [-1, 1]) lit({ kind: 'gate', x: gx + s * 1.9, z: zz + .3, y: 3.1, intensity: 17, range: 10, band: b.id }); for (const x of [4, W - 4]) lamppost(x, b.z0 + 5, b); keep.push({ x0: 0, x1: W, z0: zz - 1.3, z1: zz + 1.3 }); open({ ...b, z1: zz - 1 }, 'doghouse', { gap: 1.2 });
    const pts = [[4, b.z0 + 2.4], [W - 4, b.z0 + 2.6], [W - 5, zz - 2.2], [5, zz - 2.2]].map(([x, z]) => ({ x, z })); L.dogs.push({ id: id(), kind: 'watchdog', band: b.id, seed: rng.int(1, 1e9), route: pts }); for (const p of pts) keep.push({ x0: p.x - .7, x1: p.x + .7, z0: p.z - .7, z1: p.z + .7 }); person('gardener', b, { route: [{ x: 3, z: b.z0 + 4, act: 'rake', dur: 7, face: .5 }, { x: 6, z: b.z0 + 6, act: 'rake', dur: 7, face: 1.5 }] });
  }
  function workers(b) {
    const A = spot(b, .9), C = spot(b, .9, (x, z) => A && Math.hypot(x - A.x, z - A.z) > 5), D = spot(b, .9), E = spot(b, .9), rt = (a, act, dur, face = rng.range(0, 6.28)) => ({ x: a.x, z: a.z, act, dur, face }); if (!A || !C || !D || !E) return; const f = {
      pier: () => { person('docker', b, { route: [rt(A, 'lift', 1.6), rt(C, 'drop', 1.6)], load: 'crate' }); person('sailor', b, { route: [rt(D, 'smoke', 7), rt(E, 'look', 4)] }); person('docker', b, { route: [rt(E, 'lift', 1.5), rt(A, 'drop', 1.4)], load: 'sack' }); },
      yard: () => { person(th === 'docks' ? 'docker' : 'worker', b, { route: [rt(A, 'lift', 1.6), rt(C, 'drop', 1.6)], load: rng.pick(['crate', 'sack']) }); person('worker', b, { route: [rt(D, 'roll', .6), rt(E, 'roll', .6)], load: 'barrel', speed: 1.1 }); person('foreman', b, { lantern: true, route: [rt(E, 'look', 5), rt(A, 'point', 4)] }); if (th === 'industrial') person('worker', b, { route: [rt(C, 'shovel', 9), rt(D, 'look', 3)] }); },
      court: () => { person('woman', b, { route: [rt(A, 'hang', 6), rt(C, 'hang', 6)] }); person('child', b, { route: [rt(D, 'play', 1), rt(E, 'play', 1), rt(A, 'play', 1.5)], speed: 2.4, load: 'hoop' }); person('oldman', b, { route: [rt(E, 'smoke', 1e9)] }); },
      market: () => { person('worker', b, { route: [rt(A, 'lift', 1.5), rt(C, 'drop', 1.5)], load: 'crate' }); person('lady', b, { route: [rt(D, 'look', 4), rt(E, 'look', 3), rt(A, 'look', 3)] }); person('sweeper', b, { route: [rt(E, 'sweep', 6), rt(C, 'sweep', 6)] }); person('woman', b, { route: [rt(C, 'look', 3), rt(D, 'look', 5)] }); },
      garden: () => { person('nurse', b, { route: [rt(A, 'look', 5), rt(C, 'look', 3)], load: 'pram' }); person('gardener', b, { route: [rt(D, 'rake', 8), rt(E, 'rake', 7)] }); person('gent', b, { route: [rt(E, 'smoke', 6), rt(A, 'look', 4)] }); },
      stable: () => { person('groom', b, { route: [rt(A, 'lift', 1.5), rt(C, 'drop', 1.5)], load: 'hay' }); person('coachman', b, { route: [rt(D, 'smoke', 1e9)] }); person('groom', b, { lantern: true, route: [rt(E, 'sweep', 7), rt(D, 'sweep', 5)] }); },
    }[b.kind]; if (f) f();
  }

  // pockets: the reward for looking around
  for (const p of L.pockets) {
    const r = { ...p, id: p.band }, cz = p.south ? p.z0 : p.z1; if (p.closed) { const zz = p.south ? p.z1 - .3 : p.z0 + .3, wall = rng.chance(.5); add(wall ? 'wall' : 'fence', p.x, zz, p.south ? 0 : Math.PI, { band: null, pocket: p.id, w: p.x1 - p.x0, d: wall ? .5 : .34, h: rng.range(1.75, 2.2) }); }
    const inZ = p.south ? p.z0 + .8 : p.z1 - .8; lit({ kind: 'window', x: p.x0 + .4, z: p.z, y: 2, intensity: 9, range: 7, flicker: .1, shadow: false, wall: [1, 0] }); treat({ x: p.x + .9, z: inZ }, 2); curio(r, p.x - 1, p.south ? p.z0 + .36 : p.z1 - .36, p.south ? 0 : Math.PI); if (rng.chance(.5)) place(r, rng.pick(['crate', 'barrel', 'washtub', 'ashcan']), p.x1 - .7, p.south ? p.z0 + .65 : p.z1 - .65, 0, { gap: .3, wall: true });
    if (!p.closed && rng.chance(.5)) L.cats.push({ id: id(), x: p.x, z: p.z, post: false, seed: rng.int(1, 1e9), face: rng.range(-1, 1) });
  }

  if (L.home) { const h = L.home, r = h.rect; add('stove', r.x0 + 1.1, r.z0 + .6, 0, { y: .12 }); add('dresser', r.x1 - 1.4, r.z0 + .45, 0, { y: .12 }); add('table', r.x1 - 1.7, r.z0 + 3, 0, { y: .12 }); h.bed.x = r.x0 + 3; h.bed.z = r.z0 + .9; lit({ kind: 'stove', x: r.x0 + 1.3, z: r.z0 + 1.7, y: 1.3, intensity: 17, range: 9, flicker: .8, color: 0xff8434 }); lit({ kind: 'window', x: h.door.x, z: r.z1 + .7, y: 2.7, intensity: 13, range: 9, wall: [0, 1], band: last.id }); lit({ kind: 'lantern', x: r.x1 - 1.7, z: r.z0 + 3, y: 2.6, intensity: 13, range: 9, flicker: .1 }); }

  // light and life on the facades that face the camera (south faces of rows, west side of yards)
  for (const lot of L.lots) {
    if (lot.low || lot.kind === 'ship') continue; for (const b of L.bands) {
      const S = Math.abs(lot.z1 - b.z0) < .1 && lot.x1 > b.x0 - 8 && lot.x0 < b.x1 + 8, E = !b.street && Math.abs(lot.x1 - b.x0) < .1 && lot.z1 > b.z0 + 1 && lot.z0 < b.z1 - 1; if (!S && !E) continue;
      const w = S ? lot.x1 - lot.x0 : lot.z1 - lot.z0, at = t => S ? { x: lot.x0 + w * t, z: lot.z1, nx: 0, nz: 1 } : { x: lot.x1, z: lot.z0 + w * t, nx: 1, nz: 0 }; if (w < 2.6) continue; const shop = ['shop'].includes(lot.kind) && b.kind !== 'pier'; const inside = S && lot.x1 > b.x0 && lot.x0 < b.x1 || E;
      if (shop && w > 3.6) { const p = at(.5), o = L.props.some(q => q.h > 1.6 && over({ x0: p.x - 1, x1: p.x + 1, z0: p.z - 1, z1: p.z + 1 }, q.bb)); L.decor.push({ kind: 'shopwindow', wall: true, ...p, y: 1.5, w: Math.min(3.4, w - 1.6), seed: rng.int(1, 1e9), lot: lot.id }); if (inside && !o) lit({ kind: 'window', x: p.x + p.nx * .9, z: p.z + p.nz * .9, y: 1.7, intensity: 12, range: 8, flicker: .05, shadow: false, wall: [p.nx, p.nz], band: b.id }); }
      else if (inside && rng.chance(.5)) { const p = at(rng.range(.25, .75)); L.decor.push({ kind: 'walllamp', wall: true, ...p, y: 2.7, w: .4, seed: rng.int(1, 1e9), lot: lot.id }); lit({ kind: 'wall', x: p.x + p.nx * .5, z: p.z + p.nz * .5, y: 2.75, intensity: 12, range: 8.5, flicker: .15, shadow: rng.chance(.5), wall: [p.nx, p.nz], band: b.id }); }
    }
  }
  { const p = L.passages.find(p => p.exit); if (p) lit({ kind: 'wall', x: p.x0 + .35, z: p.z0 - 2.2, y: 2.7, intensity: 13, range: 9, flicker: .2, wall: [1, 0] }); }
  if (L.passages.length) for (const l of L.lamps) if (l.kind === 'wall' && l.band == null) L.decor.push({ kind: 'walllamp', wall: true, x: l.x - .35 * (l.wall ? l.wall[0] : 1), z: l.z, nx: 1, nz: 0, y: l.y, w: .4, seed: 1, lamp: l.id });

  // ---- mirror half the seeds, then turn everything into boxes ------------------------------------------------------
  L.axis = rng.chance(.5) ? 'N' : 'W'; if (L.axis === 'W') mirror(L);
  const done = new Set(); L.maxH0 = L.maxH; if (L.axis === 'W') { const m = L.maxH0; L.maxH = (x, z) => m(z, x); }
  for (const p of L.props) { p.bb = bbox(p, p.x, p.z, p.rot); p.boxes = propBoxes(p); L.solids.push(...p.boxes); } void done;
  const local = o => { if (!o.on) return; const p = o.on, s = Math.sin(p.rot), c = Math.cos(p.rot); o.x = p.x + o.lx * c + o.lz * s; o.z = p.z - o.lx * s + o.lz * c; o.onId = p.id; delete o.on; }; L.treats.forEach(local);
  for (const h of L.hazards) if (h.kind === 'topple') { const p = L.props.find(p => p.id === h.prop), s = Math.sin(p.rot), c = Math.cos(p.rot); h.x = p.x - .6 * c; h.z = p.z + .6 * s; h.fx = Math.round(s); h.fz = Math.round(c); }
  for (const r of L.rests) { r.x = r.prop.x; r.z = r.prop.z; } for (const l of L.lots) if (!l.low) L.solids.push({ x0: l.x0, x1: l.x1, z0: l.z0, z1: l.z1, y0: -3, y1: 60, climb: false, stand: false, lot: l, on: true });
  if (L.home) kitchen(L);
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (const r of [...L.walk, ...L.outer]) { bx0 = Math.min(bx0, r.x0); bx1 = Math.max(bx1, r.x1); bz0 = Math.min(bz0, r.z0); bz1 = Math.max(bz1, r.z1); } L.bounds = { x0: bx0 - .6, x1: bx1 + .6, z0: bz0 - .6, z1: bz1 + .6 };
  L.bandAt = (x, z) => { const p = L.axis === 'W' ? x : z; for (const b of L.bands) { const e0 = L.axis === 'W' ? b.x0 : b.z0; if (p > e0 - 4) return b.id; } return n - 1; };

  // ---- is the whole journey possible for an untrained cat? ----------------------------------------------------------
  const nav = L.nav = new Nav(L), S = L.start, s0 = nav.node(S.x, 0, S.z), E = L.home ? { x: L.home.bowl.x, y: .12, z: L.home.bowl.z } : { x: L.exit.x, y: 0, z: L.exit.z }, e0 = nav.node(E.x, E.y, E.z); if (s0 < 0 || e0 < 0) return why(L, 'ends');
  const can = nav.flood(s0, 0, { gates: true }), ok = (x, y, z) => { const a = nav.node(x, y, z, 2); return a >= 0 && !!can[a]; }; if (!can[e0]) return why(L, 'exit');
  const traps = nav.traps(can, e0, 0); L.traps = traps; if (traps.length > 6) return why(L, 'traps'); for (const a of traps) nav.F[a] = 0;
  for (const p of L.passages) if (!p.exit) p.works = ok(p.x, p.kind === 'plank' ? .07 : 0, p.z) || p.kind === 'fence' || p.kind === 'wall' || p.kind === 'ledge';
  L.treats = L.treats.filter(t => ok(t.x, t.y, t.z)); L.curios = L.curios.filter(c => { const s = nav.standBy(c.prop, can); if (!s) return false; c.x = s.x; c.y = s.y; c.z = s.z; c.px = c.prop.x; c.pz = c.prop.z; return true; }); L.warm = L.warm.filter(w => ok(w.x, 0, w.z)); if (!L.rests.every(r => ok(r.x, r.y, r.z))) return why(L, 'rest'); if (L.friend && !ok(L.friend.bx, 0, L.friend.bz)) return why(L, 'friend');
  if (L.treats.length < 5 || L.curios.length < 2) return why(L, 'finds'); L.rats = L.rats.filter(r => nav.open2(r.x, r.z)); L.pigeons = L.pigeons.filter(r => nav.open2(r.x, r.z)); L.dogs = L.dogs.filter(d => { d.route = d.route.filter(q => nav.open2(q.x, q.z)); return d.route.length > 0; });
  L.people = L.people.filter(p => p.route.every((q, i) => nav.open2(q.x, q.z) && (i === 0 || nav.path2(p.route[i - 1].x, p.route[i - 1].z, q.x, q.z)))); L.loose = L.loose.filter(o => nav.open2(o.x, o.z)); return L;
}

/** the servants' entrance: wall, door, and the warm room behind it */
function kitchen(L) {
  const h = L.home, r = h.rect, W = L.axis === 'W', d = h.door, a0 = W ? r.z0 : r.x0, a1 = W ? r.z1 : r.x1, c = W ? d.z : d.x, e = W ? r.x1 : r.z1, box = (p, q, y1, o) => { const b = W ? { x0: e - .4, x1: e, z0: p, z1: q } : { x0: p, x1: q, z0: e - .4, z1: e }; const s = { ...b, y0: 0, y1, climb: false, stand: false, on: true, home: true, ...o }; L.solids.push(s); return s; };
  box(a0, c - d.w / 2, 60); box(c + d.w / 2, a1, 60); d.solid = box(c - d.w / 2, c + d.w / 2, 60, { door: true });
}

function mirror(L) {
  const r = o => { [o.x0, o.x1, o.z0, o.z1] = [o.z0, o.z1, o.x0, o.x1]; }, p = o => { [o.x, o.z] = [o.z, o.x]; };
  for (const o of [...L.bands, ...L.passages, ...L.pockets]) { r(o); if (o.x != null) p(o); } for (const b of L.bands) for (const q of b.roads) if (!L.floors.includes(q)) r(q); for (const o of [...L.outer, ...L.floors, ...L.rows]) r(o); if (L.home) r(L.home.rect); if (L.exitRoad) r(L.exitRoad);
  for (const l of L.lots) { r(l); const { nx, nz, hs, hm } = l, h2 = [], m2 = []; for (let j = 0; j < nx; j++) for (let i = 0; i < nz; i++) { h2.push(hs[j + i * nx]); m2.push(hm[j + i * nx]); } l.nx = nz; l.nz = nx; l.hs = h2; l.hm = m2; }
  const f = a => H - a; for (const q of L.props) { p(q); q.rot = f(q.rot); if (q.hole) q.hole.x = -q.hole.x; if (q.aim != null) q.aim = f(q.aim); }
  for (const d of L.decor) { p(d); if (d.x2 != null) [d.x2, d.z2] = [d.z2, d.x2]; if (d.nx != null) [d.nx, d.nz] = [d.nz, d.nx]; } for (const l of L.lamps) { p(l); if (l.wall) l.wall = [l.wall[1], l.wall[0]]; }
  for (const h of L.hazards) { p(h); if (h.x0 != null) r(h); if (h.fx != null) [h.fx, h.fz] = [h.fz, h.fx]; } for (const q of L.people) for (const s of q.route) { p(s); if (s.face != null) s.face = f(s.face); }
  for (const d of L.dogs) d.route.forEach(p); for (const c of L.cats) { p(c); c.face = f(c.face); } for (const q of L.rats) { p(q); [q.hx, q.hz] = [q.hz, q.hx]; } L.pigeons.forEach(p); L.treats.forEach(t => { if (!t.on) p(t); }); L.loose.forEach(p); L.warm.forEach(p); p(L.start); p(L.exit);
  if (L.friend) { p(L.friend); [L.friend.bx, L.friend.bz] = [L.friend.bz, L.friend.bx]; } if (L.home) for (const k of ['door', 'bowl', 'bed', 'cook']) p(L.home[k]); for (const t of L.traffic) { t.axis = 'z'; t.x = t.z; delete t.z; }
}
