// Every floor of the seven districts: decks, setts, slabs, iron plates, flags, tiles, gardens, ballast; carriageways and kerbs, passages and their stairs, pockets, canals, the sea, the pond, the railway trench, rails, puddles and ground decals.
// Everything is laid out in canonical coordinates (bands run along x, progress toward -z); a mirrored level ('W') only swaps x and z when vertices are written (G.flip). G.y = height of the floor being built.
// Per level: paving (texture array), relief (kerbs, steps, rails, walls), decals, puddles, water and in the gardens the pond = 5 or 6 draw calls. Helpers: ground_tex.js (textures), ground_mesh.js (materials, buffers).
import { THREE, RNG, TAU, clamp, lerp, smooth, damp } from './shared.js';
import { TILE, SETT, COBBLE, FAN, SLAB, FLAG, BRICK, PLANK, DIRT, LAWN, GRAVEL, PALE, TILES, IRON, BALLAST, NL, N0, n0, needLayers } from './ground_tex.js';
import { G, U, MAT, initMaterials, lin, mul, mix3, greyed, Buf, Surface, Solid, Decals, clipRect, WHITE1 } from './ground_mesh.js';

export const SEA = -.9, GAUGE = 2; // level of the harbour water (canals: the same); distance between the rails
const FAR = 24, OUT = 60, KW = .32, CAST = [.055, .057, .06], STEEL = [.34, .35, .37], BRASS = [.42, .31, .14], BLACK = [.008, .008, .009], TIMBER = [.115, .092, .07], COAL = [.034, .034, .037], NONE = [];

// ---------------------------------------------------------------- layout helpers
const within = (r, x, z, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m, hit = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const grow = (r, m) => ({ ...r, x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m }), rect = (x0, x1, z0, z1, o) => ({ x0, x1, z0, z1, ...o }), inAny = (L, x, z) => L.some(r => within(r, x, z, .02));
function carve(list, c) { return list.flatMap(r => { if (!hit(r, c, -1e-6)) return [r]; const o = [], x0 = Math.max(r.x0, c.x0), x1 = Math.min(r.x1, c.x1); if (c.z0 > r.z0) o.push({ ...r, z1: c.z0 }); if (c.z1 < r.z1) o.push({ ...r, z0: c.z1 }); const z0 = Math.max(r.z0, c.z0), z1 = Math.min(r.z1, c.z1); if (x0 > r.x0) o.push({ ...r, x1: x0, z0, z1 }); if (x1 < r.x1) o.push({ ...r, x0: x1, z0, z1 }); return o; }); }
const carveAll = (list, cuts) => { for (const q of cuts) list = carve(list, q); return list; };
/** union of rectangles as disjoint rectangles plus its outline: [x0, z0, x1, z1, outward nx, nz] */
function union(rects) {
  const uq = k => [...new Set(rects.flatMap(r => [+r[k + '0'].toFixed(3), +r[k + '1'].toFixed(3)]))].sort((a, b) => a - b), X = uq('x'), Z = uq('z'), nx = X.length - 1, nz = Z.length - 1, at = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && C[j * nx + i], C = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) C.push(rects.some(r => within(r, (X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2)));
  const cells = [], edges = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (at(i, j)) { let e = i; while (at(e + 1, j)) e++; cells.push({ x0: X[i], x1: X[e + 1], z0: Z[j], z1: Z[j + 1] }); i = e; }
  for (let j = 0; j <= nz; j++) for (const s of [-1, 1]) for (let i = 0; i < nx; i++) { const on = q => at(q, s > 0 ? j - 1 : j) && !at(q, s > 0 ? j : j - 1); if (on(i)) { let e = i; while (on(e + 1)) e++; edges.push([X[i], Z[j], X[e + 1], Z[j], 0, s]); i = e; } }
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) for (let j = 0; j < nz; j++) { const on = q => at(s > 0 ? i - 1 : i, q) && !at(s > 0 ? i : i - 1, q); if (on(j)) { let e = j; while (on(e + 1)) e++; edges.push([X[i], Z[j], X[i], Z[e + 1], s, 0]); j = e; } }
  return { cells, edges };
}
const nf = (x, z, f) => N0 ? n0((x * f) | 0, (z * f + 5000) | 0) : 0, bell = (d, s) => Math.exp(-(d * d) / (s * s)), up = (d, w) => clamp(1 - d / w, 0, 1);
const rim = (b, x, z) => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z), segDist = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
/** ways through a band as segments: every mouth to the common centre line; trail = distance to the nearest one */
function ways(b, zc = (b.z0 + b.z1) / 2) { const list = []; for (const [x, w, side, pocket] of b.mouths || []) list.push({ x: clamp(x, b.x0 + .5, b.x1 - .5), w, side, pocket, z: side ? b.z1 : b.z0 }); const m = list.filter(q => !q.pocket).map(q => q.x); return { list, zc, lo: Math.min(...m), hi: Math.max(...m) }; }
function trail(W, x, z) { let d = 1e9; for (const m of W.list) if (!m.pocket) d = Math.min(d, segDist(x, z, m.x, m.z, m.x, W.zc)); return W.hi < W.lo ? d : Math.min(d, segDist(x, z, W.lo, W.zc, W.hi, W.zc)); }
const pathCells = (b, W, w) => { const o = []; for (const m of W.list) if (!m.pocket) o.push(rect(m.x - w, m.x + w, Math.min(m.z, W.zc - w), Math.max(m.z, W.zc + w))); if (W.hi > W.lo) o.push(rect(W.lo - w, W.hi + w, W.zc - w, W.zc + w)); return union(o.map(q => rect(Math.max(b.x0, q.x0), Math.min(b.x1, q.x1), Math.max(b.z0, q.z0), Math.min(b.z1, q.z1)))); };

// look of the districts: brightness of road, pavement and kerb, mud between the stones, courses of the pavement, grime, floor of passages (with mud) and niches, moss
const LOOK = {
  docks: { rk: 1.35, wk: 1, kerb: .95, mud: .6, wg: .5, pass: COBBLE, pm: .42, nook: COBBLE, moss: 1, layers: [PLANK, COBBLE, DIRT, SLAB] },
  foundry: { rk: 1.45, wk: .92, kerb: .85, mud: .5, wg: .7, pass: SETT, pm: .5, nook: IRON, moss: 0, layers: [SETT, BRICK, IRON, DIRT, PLANK, SLAB] },
  oldtown: { rk: 1.4, wk: 1.08, kerb: 1, mud: .4, wg: .5, pass: COBBLE, pm: .34, nook: FLAG, moss: 1, layers: [COBBLE, FLAG, DIRT, PLANK, SLAB, SETT] },
  market: { rk: 1.4, wk: 1.12, kerb: 1.05, mud: .3, wg: .4, pass: SETT, pm: .2, nook: BRICK, moss: .4, layers: [SETT, SLAB, DIRT, FAN, TILES, BRICK, PLANK] },
  gardens: { rk: 1.4, wk: 1.1, kerb: 1.05, mud: .16, wg: .25, pass: BRICK, pm: .14, nook: FLAG, moss: 1, layers: [GRAVEL, LAWN, BRICK, FLAG, SLAB, DIRT, PLANK] },
  railway: { rk: 1.5, wk: 1.12, kerb: 1.02, mud: .3, wg: .45, pass: SETT, pm: .3, nook: SLAB, moss: .3, layers: [SETT, SLAB, TILES, BALLAST, DIRT, PLANK, BRICK] },
  observatory: { rk: 1.4, wk: 1.12, kerb: 1.05, mud: .12, wg: .2, pass: SLAB, pm: .1, nook: PALE, moss: .6, layers: [PALE, SLAB, FLAG, GRAVEL, LAWN, DIRT, BRICK] },
};

// preload() draws every texture layer up front (loading screen); otherwise the first build of a district draws the ones it needs
export function createGround() { return { build, preload() { initMaterials(); needLayers([...Array(NL).keys()]); } }; }
function build(L) {
  G.flip = L.axis === 'W'; G.y = 0; G.rough = .86; initMaterials(); const def = L.def, name = def.theme, th = LOOK[name], rng = new RNG(L.seed + 101); needLayers(th.layers); U.uWet.value = def.wet;
  const R = r => G.flip ? { ...r, x0: r.z0, x1: r.z1, z0: r.x0, z1: r.x1, x: r.z, z: r.x } : r, P = p => G.flip ? { ...p, x: p.z, z: p.x } : p; // canonical copies
  const c = {
    L, def, name, th, rng, W0: L.W, S: new Surface(), D: new Decals(), O: new Solid(), Q: new Buf({ position: 3, normal: 3, aP: 4 }), W: new Buf({ position: 3, normal: 3, color: 3, aF: 1 }), PW: new Buf({ position: 3, normal: 3, color: 3, aF: 1 }), regs: [],
    bands: L.bands.map(b => ({ ...R(b), roads: b.roads.map(R) })), rows: L.rows.map(R), passages: L.passages.map(R), pockets: L.pockets.map(R), room: L.room && R(L.room), lots: L.lots.map(R), pits: L.floors.filter(f => f.kind === 'pit').map(R), decks: L.decks.map(R), tracks: L.tracks.map(R), props: L.props.map(p => ({ ...P(p), bb: R(p.bb) })), decor: L.decor.map(P), lamps: L.lamps.map(P),
    road: greyed(lin(def.ground, 1.3 * th.rk), .35), walk: greyed(lin(def.paving, 1.2 * th.wk), .3), kerb: greyed(lin(def.stone, 1.2 * th.kerb), .45), wood: greyed(lin(def.wood, 1.05), .4), brick: greyed(lin(def.brick, 1), .35), soil: [.112, .095, .076], mud: [.112, .098, .082],
  };
  c.region = (x, z) => c.regs.find(r => within(r, x, z)) || null; c.free = (r, g = .1) => !c.props.some(p => p.h > .05 && hit(p.bb, r, g));
  base(c); if (name === 'docks') harbour(c);
  for (const b of c.bands) { c.b = b; c.br = new RNG(b.seed + 5); G.y = b.y; ({ street, pier, yard, works, court, lane, square, arcade, market, garden, pond: garden, railyard, station, terrace, summit })[b.kind](c, b); if (!['pier', 'garden', 'pond'].includes(b.kind)) sills(c, b); }
  for (const p of c.passages) passage(c, p, new RNG(p.seed + 5)); for (const p of c.pockets) { G.y = p.y; pocket(c, p, new RNG(p.seed + 5)); } if (c.room) { G.y = c.room.y; workshop(c, c.room, rng); }
  for (const p of c.pits) { G.y = 0; pit(c, p, new RNG(L.seed + 7)); } for (const t of c.tracks) { G.y = t.y; track(c, t, rng); }
  dressing(c); decor(c); G.y = 0;
  const group = new THREE.Group(), geos = [], add = (buf, mat, order = 0) => { const g = buf.build(); if (!g) return null; geos.push(g); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); return m; };
  add(c.S, MAT.surface); add(c.O, MAT.solid); add(c.D, MAT.decal, -4); add(c.Q, MAT.puddle, -3); add(c.W, MAT.water); const pw = add(c.PW, MAT.pond); G.flip = false;
  // the pond of the gardens fills when the fountain plays
  let k = L.finale.k || 0; const fill = () => { U.uPk.value = k; pw.position.y = lerp(0, .42, smooth(.1, 1, k)); pw.updateMatrix(); }; if (pw) fill();
  return { group, update(dt) { if (!pw) return; const q = L.finale.k || 0; if (Math.abs(q - k) > 1e-4) { k = damp(k, q, 1.2, dt); fill(); } }, dispose() { group.removeFromParent(); geos.forEach(g => g.dispose()); geos.length = 0; } };
}
/** dark soil below the buildings and beyond the map, slightly lower and reaching a little under every floor; faces between bands of different height */
function base(c) {
  const B = c.bands, no = c.lots.filter(l => l.kind === 'water' || l.kind === 'void' || l.kind === 'ship'), holes = [...B.map(b => b.outer || ['street', 'railyard', 'station'].includes(b.kind) ? rect(-FAR + .15, c.W0 + FAR - .15, b.z0 + .15, b.z1 - .15) : grow(b, -.15)), ...[...c.passages, ...c.pockets, ...(c.room ? [c.room] : [])].map(p => grow(p, -.1)), ...c.pits, ...no];
  const zones = []; B.forEach((b, i) => { zones.push([b.y, b.z0, i ? b.z1 : b.z1 + 34]); if (B[i + 1]) zones.push([b.y, B[i + 1].z1, b.z0]); }); zones.push([B[2].y, B[2].z0 - (c.name === 'observatory' ? 9 : 40), B[2].z0]);
  for (const [y, z0, z1] of zones) { G.y = y; const sea = c.name === 'docks' && z1 > 5; for (const r of carveAll([rect(c.name === 'observatory' ? -FAR : -OUT, c.W0 + OUT, z0, sea ? 0 : z1)], holes)) c.S.floor(r.x0, r.z0, r.x1, r.z1, { y: -.034, a: DIRT, ta: mul(c.soil, .7), sx: 60 }); }
  for (let i = 1; i < 3; i++) if (B[i].y > B[i - 1].y) { G.y = B[i - 1].y; stoneFace(c, -FAR, B[i].z1 - .02, c.W0 + FAR, B[i].z1 - .02, B[i].y - B[i - 1].y - .04, 0, 3, 9, mul(c.kerb, .7), c.rng); } G.y = 0;
}
/** wall of stones or bricks from y1 down to y0, seen from the front: along x it faces +z, along z it faces +x */
function stoneFace(c, x0, z0, x1, z1, y1, y0, rows, len, col, rng, wet = 0) {
  const { O } = c, X = x1 - x0 > z1 - z0, a = X ? x0 : z0, b = X ? x1 : z1, h = (y1 - y0) / rows, f = (s, e, p, q, o, k, t) => X ? O.quad([s, q, z0 + o], [s, p, z0 + o], [e, p, z0 + o], [e, q, z0 + o], t, k) : O.quad([x0 + o, q, e], [x0 + o, p, e], [x0 + o, p, s], [x0 + o, q, s], t, k);
  f(a, b, y0, y1, 0, 1, [.02, .02, .021]); for (let r = 0; r < rows; r++) for (let s = a - (r & 1) * len * .4; s < b;) { const e = Math.min(b, s + len * rng.range(.75, 1.3)), q0 = Math.max(a, s) + .014, t = mix3(col, [.032, .048, .028], wet * r / Math.max(1, rows - 1)); if (e - q0 > .05) f(q0, e - .014, y1 - (r + 1) * h + .012, y1 - r * h - .012, .012 + rng.range(0, .02), rng.range(.72, 1.08), t); s = e; }
}
/** a row of worn kerb or coping stones with its long side along x or z */
function stones(c, x0, z0, x1, z1, y0, y1, len, col, rng, { bevel = .03, jit = .006, gap = .013 } = {}) { const { O } = c, X = x1 - x0 > z1 - z0, a = X ? x0 : z0, b = X ? x1 : z1; for (let s = a; s < b - .05;) { let e = s + len * rng.range(.75, 1.3); if (b - e < len * .4) e = b; const y = y1 + rng.range(-jit, jit), t = mul(col, rng.range(.84, 1.1)); if (X) O.dressed(s + gap, y0, z0, e - gap, y, z1, t, bevel); else O.dressed(x0, y0, s + gap, x1, y, e - gap, t, bevel); s = e; } }
/** a row of small stones or bricks around a rectangle, left out inside the `skip` rectangles */
function edging(c, r, w, h, col, rng, len = .5, skip = NONE) {
  const { O } = c, run = (x0, z0, x1, z1) => { const X = x1 - x0 > z1 - z0, a = X ? x0 : z0, b = X ? x1 : z1; for (let s = a; s < b - .03;) { const e = Math.min(b, s + len * rng.range(.8, 1.25)), k = rng.range(.84, 1.12), q = h + rng.range(-.005, .005), m = (s + e) / 2; if (skip.length && inAny(skip, X ? m : (x0 + x1) / 2, X ? (z0 + z1) / 2 : m)) { s = e; continue; } if (X) O.dressed(s + .008, -.01, z0, e - .008, q, z1, mul(col, k), .016); else O.dressed(x0, -.01, s + .008, x1, q, e - .008, mul(col, k), .016); s = e; } };
  run(r.x0, r.z0, r.x1, r.z0 + w); run(r.x0, r.z1 - w, r.x1, r.z1); run(r.x0, r.z0 + w, r.x0 + w, r.z1 - w); run(r.x1 - w, r.z0 + w, r.x1, r.z1 - w);
}
/** ring of n flat stones let into the paving; f(i) = tint */
function annulus(c, cx, cz, r0, r1, n, y, f, gap = .02, lim = null) { const { O } = c; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, m = Math.max(1, Math.ceil(TAU / n / .14)); for (let k = 0; k < m; k++) { const p = lerp(a, b, k / m) + (k ? 0 : gap / 2 / r1), q = lerp(a, b, (k + 1) / m) - (k < m - 1 ? 0 : gap / 2 / r1), P = [[p, r0], [q, r0], [q, r1], [p, r1]].map(([w, r]) => [cx + Math.cos(w) * r, y, cz + Math.sin(w) * r]); if (lim && P.some(v => !within(lim, v[0], v[2]))) continue; O.quad(P[2], P[3], P[0], P[1], f(i), 1); } } }
/** the floor of a band, minus the pits in it; every part becomes a region for decals. o as for Surface.floor */
function lay(c, r, o, reg = {}) { for (const q of carveAll([r], c.pits.filter(p => hit(p, r, -.05)))) { c.S.floor(q.x0, q.z0, q.x1, q.z1, { ox: r.x0, oz: r.z0, ...o }); if (reg) c.regs.push({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, y: 0, Y: G.y, ...reg }); } }
const wide = (c, b) => ({ ...b, x0: -FAR, x1: c.W0 + FAR });
/** points the decals at the piece of floor under (x, z) of the band being built; false over a pit */
const on = (c, x, z) => { const r = c.regs.find(q => within(q, x, z)); c.D.at = r; return !!r && !r.stairs; };
function stains(c, b, n, s0 = .5, s1 = 1.5, a = .7) { const { D, br } = c; for (let i = 0; i < n; i++) { const s = br.range(s0, s1), x = br.range(b.x0, b.x1), z = br.range(b.z0, b.z1); if (on(c, x, z)) D.put(0, 'stain' + br.int(0, 1), x, z, br.range(0, 6), s, s * br.range(.6, 1), WHITE1, a); } }
function tufts(c, b, n, names = ['tuft0', 'tuft1', 'moss0', 'moss1']) { const { D, br } = c; for (let i = 0; i < n; i++) { const s = br.int(0, 3), q = br.range(.12, .4), x = s === 0 ? b.x0 + q : s === 1 ? b.x1 - q : br.range(b.x0, b.x1), z = s === 2 ? b.z0 + q : s === 3 ? b.z1 - q : br.range(b.z0, b.z1); if ((b.mouths || []).some(m => Math.abs(m[0] - x) < m[1] / 2 && Math.abs(z - (m[2] ? b.z1 : b.z0)) < 1) || !on(c, x, z)) continue; const k = br.range(.24, .46); D.put(2, br.pick(names), x, z, br.range(0, 6), k, k, WHITE1, .85); if (br.chance(.35)) c.O.sprig(x, 0, z, .16, .13, [.085, .1, .045], br, 6); } }
/** worn stone sills where the passages open */
function sills(c, b) { for (const [x, w, side, pocket] of b.mouths || []) { if (pocket) continue; const z = side ? b.z1 : b.z0, a = side ? z : z - .36; stones(c, x - w / 2, a, x + w / 2, a + .36, -.02, .014, 1.15, c.kerb, c.br, { bevel: .025, jit: 0 }); } }

// ---------------------------------------------------------------- streets
function street(c, b) {
  const { S, O, D, th, name, br } = c, X0 = -FAR, X1 = c.W0 + FAR, r = b.roads[0], wear = c.def.wear, mouths = b.mouths || [], m = (r.z0 + r.z1) / 2, hw = (r.z1 - r.z0) / 2, lane = hw / 2, y = r.y - b.y, sd = br.range(0, 90); c.regs.push(rect(X0, X1, r.z0, r.z1, { y, Y: G.y, road: true }));
  const f = (x, z, v) => { const d = z - m, e = hw - Math.abs(d), ld = Math.abs(d) - lane, wt = Math.abs(ld) - .8, g = bell(wt, .26), h = bell(ld, .45), n = nf(x, z, 26), n2 = nf(x + sd, z, 60), gut = smooth(0, 1, 1 - e / .85);
    v.nz = d / hw * .12 - .9 * wt * g * Math.sign(d) * Math.sign(ld || 1); v.nx = n2 * .03; v.pol = g * .9 + h * .3; v.mix = clamp(gut * (.35 + th.mud * .7) + h * th.mud * .4 + Math.max(0, n + .1) * th.mud * .5, 0, .88); v.rag = .7; v.wet = gut * .6 + g * .2 * c.def.wet + Math.max(0, n2 - .3) * .3; v.grime = gut * .3 + Math.max(0, -n) * .18; v.k = 1 + h * .06 + n2 * .06; };
  S.floor(X0, r.z0, X1, r.z1, { y, a: SETT, ta: c.road, b: DIRT, tb: c.mud, sx: 1.7, sz: .22, ox: sd, oz: r.z0, f }); D.at = c.regs.at(-1);
  // flagstone crossings in front of the passages
  const cr = []; for (const [x, , , pocket] of mouths) { if (pocket || cr.some(q => Math.abs(q - x) < 2.4)) continue; cr.push(x); for (const o of [-.62, .62]) S.floor(x + o - .46, r.z0 + .02, x + o + .46, r.z1 - .02, { y: y + .007, a: SLAB, ta: mul(c.walk, br.range(.86, 1)), b: DIRT, tb: c.mud, s: 1.74, swap: true, sx: .92, sz: .22, ox: x + o - .46, oz: br.range(0, 9), f: (px, pz, v) => { f(px, pz, v); v.mix *= .6; v.pol = .5; v.grime += .1; } }); for (const e of [-1.1, 0, 1.1]) D.rect(0, x + e - .05, r.z0, x + e + .05, r.z1, BLACK, .5, .3); }
  for (const s of [-1, 1]) for (const t of [-.8, .8]) D.strip(0, 'rut', X0, m + s * lane + t - .34, X1, m + s * lane + t + .34, 'x', false, WHITE1, .75, 8);
  for (let i = 0, n = br.int(5, 9); i < n; i++) D.put(2, 'dung', br.range(X0 + 4, X1 - 4), m + br.pick([-1, 1]) * lane + br.range(-.4, .4), br.range(0, 6), .32, .26, WHITE1, .95);
  for (let i = 0; i < 5 + wear * 5; i++) { const s = br.range(.6, 1.5); D.put(0, 'stain' + br.int(0, 1), br.range(X0 + 3, X1 - 3), br.range(r.z0 + 1, r.z1 - 1), br.range(0, 6), s, s, WHITE1, .7); }
  if (name === 'foundry') for (let i = 0; i < 14; i++) { const s = br.range(.8, 2.2); D.put(0, 'soft', br.range(X0, X1), br.pick([r.z0 + .5, r.z1 - .5]), 0, s, .5, COAL, .7, .45); }
  for (let x = X0 + br.range(3, 8); x < X1; x += br.range(9, 13)) for (const s of [0, 1]) D.put(3, 'grate', x + s * 3, s ? r.z1 - .34 : r.z0 + .34, 0, .52, .27, WHITE1, 1, 0, .5);
  for (const [a, e] of [[r.z0 - KW, r.z0], [r.z1, r.z1 + KW]]) { O.quad([X0, -.012, a], [X0, -.012, e], [X1, -.012, e], [X1, -.012, a], [.025, .023, .021]); O.quad([X0, -.012, e - .012], [X0, -.14, e - .012], [X1, -.14, e - .012], [X1, -.012, e - .012], BLACK); stones(c, X0, a - .03, X1, e, -.14, .012, 1.8, c.kerb, br, { bevel: .035, jit: .007, gap: .014 }); }
  // pavements: slabs, in the foundry district hard blue bricks
  const blue = name === 'foundry';
  for (const [z0, z1, side] of [[b.z0, r.z0 - KW, -1], [r.z1 + KW, b.z1, 1]]) {
    const d = z1 - z0, sl = br.range(0, 60), wall = side < 0 ? z0 : z1, kz = side < 0 ? z1 : z0; c.regs.push(rect(X0, X1, z0, z1, { y: 0, Y: G.y, walk: true, side }));
    S.floor(X0, z0, X1, z1, { a: blue ? BRICK : SLAB, ta: blue ? mix3(mul(c.brick, 1.1), c.walk, .6) : c.walk, b: DIRT, tb: mul(c.mud, .95), s: blue ? .8 : 3 / d * (TILE / 10), ox: sl, oz: z0, sx: 1.6, sz: .52, f: (x, z, v) => { const e = Math.abs(z - wall), k = Math.abs(z - kz), n1 = nf(x + sl, z, 30), n2 = nf(x, z + sl, 70); v.grime = up(e, 1.2) * th.wg * .9 + up(k, .5) * th.wg * .4 + Math.max(0, n1) * th.wg * .35; v.pol = up(Math.abs(e - 1.9), 1.3) * .7; v.mix = up(e, .5) * th.wg * .5 + Math.max(0, n1 - .28) * wear * .4; v.wet = Math.max(0, n2 - .4) * .6 + up(e, .6) * .12; v.k = 1 + n2 * .07; } }); D.at = c.regs.at(-1);
    D.strip(0, 'grime', X0, side < 0 ? z0 : z1 - .7, X1, side < 0 ? z0 + .8 : z1, 'x', side > 0, WHITE1, .4 + wear * .3, 6);
    const fixes = []; for (let i = 0, k = Math.round(wear * 5); i < k; i++) { const w = br.range(1, 2.6), h = br.range(.9, 1.7), x = br.range(X0 + 3, X1 - 4), z = br.range(z0, z1 - h), q = rect(x, x + w, z, z + h); if (fixes.some(o => hit(o, q, 0))) continue; fixes.push(q); S.floor(x, z, x + w, z + h, { y: .004, a: SETT, ta: mul(c.road, .95), b: DIRT, tb: c.mud, sx: .7, ox: x, oz: z, f: (px, pz, v) => { v.mix = .15 + up(rim(q, px, pz), .3) * .35; v.grime = .1; } }); }
    for (let x = X0 + br.range(2, 5); x < X1; x += br.range(4.5, 8)) { if (mouths.some(q => Math.abs(q[0] - x) < q[1] / 2 + .7)) continue; if (br.chance(.5)) D.put(3, 'grate', x, side < 0 ? z0 + .6 : z1 - .55, 0, br.range(.6, .9), .33, WHITE1, 1, 0, .5); else D.put(3, 'coalhole', x, side < 0 ? z1 - br.range(.6, 1) : z0 + br.range(.6, 1), br.range(0, 6), .3, .3, WHITE1, 1, 0, .45); }
    for (const p of c.props) if (p.kind === 'tree' && p.z > z0 && p.z < z1) { const q = rect(p.x - .75, p.x + .75, Math.max(z0, p.z - .75), Math.min(z1, p.z + .75)); S.floor(q.x0, q.z0, q.x1, q.z1, { y: .005, a: DIRT, ta: c.soil, sx: .8 }); edging(c, q, .1, .03, mul(c.kerb, .8), br); }
  }
}

// ---------------------------------------------------------------- passages, stairs, niches, the workshop
function passage(c, p, rng) {
  const { S, D, O, th, name } = c, q = p.ramp, mx = (p.x0 + p.x1) / 2, sd = rng.range(0, 60), run = p.z1 - p.z0 > 6 && !q ? mx + .3 : null, a = p.kind === 'exit' || p.kind === 'back' ? (name === 'gardens' ? BRICK : th.pass) : th.pass;
  const ta = a === BRICK ? mul(c.brick, 1.1) : a === SLAB || a === FLAG ? mul(c.walk, .96) : mul(c.road, .98), o = { a, ta, b: DIRT, tb: c.mud, sx: .4, sz: .9, ox: p.x0, oz: p.z0, s: a === BRICK ? .85 : a === SLAB ? 1.2 : 1, f: (x, z, v) => { const e = Math.min(x - p.x0, p.x1 - x), n = nf(x + sd, z, 34); v.grime = up(e, .8) * .45 + Math.max(0, n) * .25; v.mix = clamp(up(e, .6) * th.pm * 1.1 + (n + .1) * th.pm, 0, .85); if (run != null) { const g = bell(x - run, .22); v.wet = g * .75; v.nx = -(x - run) * g; v.grime += g * .2; v.mix -= g * .3; } v.pol = up(Math.abs(x - mx), 1.1) * .6; } };
  const floor = r => { lay(c, r, o); for (const g of c.regs.slice(-3)) if (hit(g, r, -.05)) { D.at = g; D.strip(0, 'grime', r.x0, g.z0, r.x0 + .55, g.z1, 'z', false, WHITE1, .3 + th.wg * .6); D.strip(0, 'grime', r.x1 - .55, g.z0, r.x1, g.z1, 'z', true, WHITE1, .3 + th.wg * .6); } };
  if (!q) { G.y = p.y; floor(p); }
  else {
    G.y = q.lo; floor({ ...p, z0: q.at1 }); G.y = q.hi; floor({ ...p, z1: q.at0 }); flank(c, { ...p, z1: q.at0 }); G.y = q.lo; c.regs.push(rect(p.x0, p.x1, q.at0, q.at1, { y: 0, Y: q.lo, stairs: true }));
    // the walking height is a straight slope; every tread lies in its middle
    const n = Math.round((q.hi - q.lo) / .165), rise = (q.hi - q.lo) / n, deep = (q.at1 - q.at0) / n, col = mul(c.kerb, .98), st = a === SLAB ? SLAB : c.th.layers.includes(FLAG) ? FLAG : SLAB; { const u = rise * .5 + .05; O.quad([p.x0, q.hi - q.lo - u, q.at0], [p.x0, -u, q.at1], [p.x1, -u, q.at1], [p.x1, q.hi - q.lo - u, q.at0], BLACK); } O.quad([p.x1, -.03, q.at1], [p.x1, -.03, q.at0], [p.x1, q.hi - q.lo, q.at0], [p.x1, -.03, q.at1], [.03, .028, .026]);
    for (let k = 0; k <= n; k++) { const top = k === n, y = top ? q.hi - q.lo : (k + .5) * rise, z1 = q.at1 - k * deep, z0 = top ? z1 - .34 : z1 - deep - .02, y0 = k ? y - (top ? .5 : 1) * rise - .03 : -.02;
      if (!top) S.floor(p.x0, z0, p.x1, z1 - .1, { y: y - .003, a: st, ta: mul(c.walk, .98), b: DIRT, tb: c.mud, sx: .35, sz: .3, ox: p.x0 + k * 3.7, oz: z0 + k, s: 1.3, f: (x, z, v) => { const e = Math.min(x - p.x0, p.x1 - x), w = z - z0; v.grime = up(w, .22) * .4 + up(e, .5) * .4; v.mix = up(e, .4) * .5 * th.pm; v.pol = up(Math.abs(x - mx), 1.2) * .9; v.k = 1 + nf(x, z, 50) * .1; v.wet = Math.max(0, nf(x + sd, z, 40) - .2) * .7; } });
      stones(c, p.x0, z1 - (top ? .34 : .16), p.x1, z1, y0, y + (top ? .004 : 0), 1.5, col, rng, { bevel: .035, jit: .003, gap: .008 });
      // risers face away from the moon: lifted by hand, so that a flight does not read as black bars
      if (k) for (let s = p.x0 + .16; s < p.x1 - .17;) { const e = Math.min(p.x1 - .16, s + rng.range(.9, 1.6)), t = mul(col, rng.range(1.15, 1.4)); O.quad([s + .01, y - .05, z1 + .004], [s + .01, y0, z1 + .004], [e - .01, y0, z1 + .004], [e - .01, y - .05, z1 + .004], t); s = e; }
      if (!top) { D.at = { x0: p.x0, x1: p.x1, z0, z1, y: y - .002 }; D.strip(0, 'grime', p.x0, z0, p.x1, z0 + .3, 'x', false, WHITE1, .35, 2); for (const s of [0, 1]) if (th.moss && rng.chance(.3)) D.put(2, 'moss' + rng.int(0, 1), s ? p.x1 - .18 : p.x0 + .18, z0 + .2, rng.range(0, 6), .3, .22, WHITE1, .9); } }
    for (const x of [p.x0, p.x1 - .16]) for (let k = 0; k < n; k++) { const z1 = q.at1 - k * deep, y = (k + .5) * rise; O.dressed(x, y - .1, z1 - deep + .01, x + .16, y + .075, z1 - .01, mul(c.kerb, rng.range(.7, .9)), .025); }
  }
  if (th.moss) for (let i = 0, n = rng.int(1, 3) + (c.def.wet > .5 ? 1 : 0); i < n; i++) { const x = rng.chance(.7) ? p.x0 + .2 : p.x1 - .2, z = rng.range(p.z0 + .5, p.z1 - .5); if (!on(c, x, z) || c.D.at.pit) continue; G.y = D.at.Y; D.put(0, 'moss' + rng.int(0, 1), x, z, rng.range(0, 6), rng.range(.3, .6), rng.range(.3, .5), WHITE1, .85); }
}
function pocket(c, p, rng) {
  if (p.y > c.bands[0].y && !p.south) flank(c, p);
  const { D, th, name } = c, sd = rng.range(0, 60), depot = p.kind === 'depot', a = depot ? BRICK : th.nook, wall = p.south ? p.z0 : p.z1, back = z => Math.abs(z - wall); needLayers([a]);
  const ta = a === BRICK ? mul(c.brick, 1.1) : a === SLAB || a === FLAG || a === PALE ? mul(c.walk, .94) : a === IRON ? mul(CAST, 2.1) : c.road;
  // a depot may overlap a passage: the passage's floor wins
  for (const q of carveAll([p], c.passages.filter(q => hit(p, q, -.05)))) lay(c, q, { a, ta, b: DIRT, tb: mul(c.soil, 1.05), sx: .5, ox: p.x0, oz: p.z0, s: a === BRICK ? .85 : 1, f: (x, z, v) => { const e = Math.min(x - p.x0, p.x1 - x, back(z)), n = nf(x + sd, z, 40); v.mix = clamp((depot ? .3 : .5) * clamp(1.2 - e / .8, 0, 1) + (n - .15) * .5, 0, 1); v.grime = up(e, .9) * .4 + Math.max(0, n) * .2; v.wet = depot ? 0 : Math.max(0, n - .3) * .4; } });
  D.at = c.regs.at(-1); if (depot) { for (let i = 0; i < 5; i++) { const s = rng.range(.4, 1.1); D.put(0, 'stain' + rng.int(0, 1), rng.range(p.x0, p.x1), rng.range(p.z0, p.z1), rng.range(0, 6), s, s, WHITE1, .8); } for (let i = 0; i < 24; i++) { const x = p.x0 + rng.next() ** 2 * 3, z = back(p.z0) < .1 ? p.z0 + rng.next() * 2 : p.z1 - rng.next() * 2; c.O.chunk(x, .012, z, rng.range(.02, .05), rng, COAL); } return; }
  for (let i = 0; i < 6 * (.3 + th.moss); i++) { const s = rng.int(0, 2), x = s === 0 ? p.x0 + .3 : s === 1 ? p.x1 - .3 : rng.range(p.x0, p.x1), z = s === 2 ? wall + (p.south ? .3 : -.3) : rng.range(p.z0, p.z1); D.put(2, (rng.chance(.6) ? 'tuft' : 'moss') + rng.int(0, 1), x, z, rng.range(0, 6), .36, .36, WHITE1, .9); if (rng.chance(.5)) c.O.sprig(x, 0, z, .16, .13, [.085, .1, .045], rng, 6); }
}
/** outer sides of a floor that stands higher than its surroundings */
function flank(c, p, y1 = 0, y0 = -1.4) { const k = [.03, .028, .026], { O } = c; O.quad([p.x1, y1 - .01, p.z1], [p.x1, y0, p.z1], [p.x1, y0, p.z0], [p.x1, y1 - .01, p.z0], k); O.quad([p.x0, y1 - .01, p.z1], [p.x0, y0, p.z1], [p.x1, y0, p.z1], [p.x1, y1 - .01, p.z1], k); }
/** the lamplighter's workshop behind the last band: old floor boards, soot by the stove, oil by the bench */
function workshop(c, r, rng) {
  needLayers([PLANK]); const { D } = c, wood = mix3(c.wood, [.17, .115, .07], .5), sd = rng.range(0, 40);
  lay(c, r, { a: PLANK, ta: wood, b: DIRT, tb: c.mud, swap: true, sx: .8, f: (x, z, v) => { const e = rim(r, x, z), n = nf(x + sd, z, 40); v.grime = up(e, .8) * .5 + Math.max(0, n) * .25; v.pol = up(Math.hypot(x - (r.x0 + r.x1) / 2, z - (r.z0 + r.z1) / 2) - 1, 2.2) * .7; v.wet = -1; v.k = 1 + n * .1; } });
  D.at = c.regs.at(-1); for (let i = 0; i < 4; i++) D.put(0, 'stain' + rng.int(0, 1), rng.range(r.x0, r.x1), rng.range(r.z0, r.z1), rng.range(0, 6), .7, .6, WHITE1, .7); for (const p of c.props) if (p.kind === 'stove' && within(r, p.x, p.z)) { const q = { x0: p.bb.x0 - .5, x1: p.bb.x1 + .5, z0: p.bb.z0 - .4, z1: p.bb.z1 + .6 }; const k = rect(Math.max(r.x0, q.x0), Math.min(r.x1, q.x1), Math.max(r.z0, q.z0), Math.min(r.z1, q.z1)); D.rect(1, k.x0, k.z0, k.x1, k.z1, mul(CAST, 1.5), 1, 0, .5); D.put(4, 'soft', p.x, p.z + .5, 0, 1.2, .9, BLACK, .5); }
}

// ---------------------------------------------------------------- water: canals, pond, sea; the railway trench
function pit(c, r, rng) {
  const { O, S, D, th, name } = c;
  if (r.rail) { G.y = r.y; const dy = -r.y; c.regs.unshift({ ...r, y: 0, Y: r.y, pit: true }); S.floor(r.x0, r.z0, r.x1, r.z1, { y: -.13, a: BALLAST, ta: [.125, .118, .112], b: DIRT, tb: [.05, .047, .046], sx: 1.2, sz: .38, f: (x, z, v) => { const e = Math.min(z - r.z0, r.z1 - z), n = nf(x, z, 30); v.grime = up(e, .7) * .7; v.mix = clamp(up(e, .6) * .6 + n * .5 + bell(z - (r.z0 + r.z1) / 2, .4) * .4, 0, .9); v.wet = Math.max(0, n) * .3; } }); stoneFace(c, r.x0, r.z0, r.x1, r.z0, dy - .03, -.14, 4, .8, mul(c.brick, .95), rng, .15); return; }
  const h = -r.y + (r.pond ? 0 : c.passages.find(p => p.id === r.passage)?.y || 0), y0 = r.pond ? c.bands[r.band].y : c.passages.find(p => p.id === r.passage)?.y || 0; G.y = y0; const wy = r.y - y0, bed = wy - (r.pond ? .08 : .3); c.regs.unshift({ ...r, y: wy, Y: y0, pit: true }); const col = mul(c.kerb, .82);
  stoneFace(c, r.x0, r.z0, r.x1, r.z0, -.02, bed, 3, 1.05, col, rng, .8); stoneFace(c, r.x0, r.z0, r.x0, r.z1, -.02, bed, 3, 1.05, col, rng, .8);
  if (!r.pond && name === 'docks') for (let x = r.x0 + .4; x < r.x1; x += 1.3) O.dressed(x, bed, r.z0, x + .2, -.02, r.z0 + .12, mul(TIMBER, rng.range(.8, 1.2)), .02);
  // culvert the water comes from
  { const z = (r.z0 + r.z1) / 2, w = 1.25, k = 10, A = []; for (let i = 0; i <= k; i++) { const a = Math.PI * i / k; A.push([z + Math.cos(a) * w, wy + .02 + Math.sin(a) * Math.min(.62, -wy - .2)]); } for (let i = 0; i < k; i++) { O.quad([r.x0 + .045, bed, A[i][0]], [r.x0 + .045, bed, A[i + 1][0]], [r.x0 + .045, A[i + 1][1], A[i + 1][0]], [r.x0 + .045, A[i][1], A[i][0]], [.003, .004, .005]); } }
  // coping, flush, so that decks can lie on it
  for (const s of [0, 1]) { const z = s ? r.z1 : r.z0 - .42; stones(c, r.x0, z, r.x1, z + .42, -.3, .008, 2.4, c.kerb, rng, { bevel: .05, jit: .001, gap: .008 }); }
  if (r.pond) { S.floor(r.x0, r.z0, r.x1, r.z1, { y: bed, a: DIRT, ta: [.085, .078, .062], b: COBBLE, tb: [.10, .10, .092], sx: .8, f: (x, z, v) => { const n = nf(x, z, 34), e = Math.min(z - r.z0, r.z1 - z); v.mix = clamp(.35 + n * .7 - up(e, .6) * .4, 0, 1); v.wet = .4 + n * .5; v.grime = up(e, .7) * .4; } }); D.at = { ...r, y: bed }; for (let i = 0; i < 40; i++) { const x = rng.range(r.x0, r.x1), z = rng.range(r.z0, r.z1), k = rng.next(); if (k < .3) D.put(2, 'crack' + rng.int(0, 2), x, z, rng.range(0, 6), 1, 1, WHITE1, .55); else if (k < .6) D.put(4, 'leaves', x, z, rng.range(0, 6), .8, .8, [.6, .6, .6], .8); else D.put(0, 'moss' + rng.int(0, 1), x, z, rng.range(0, 6), .8, .6, [.8, .9, .8], .8); } }
  water(c, r.pond ? c.PW : c.W, [r], wy, () => true, r.pond ? [.012, .022, .024] : [.011, .017, .020], .7);
}
/** water surface over a set of rectangles; foam where it laps against an edge */
function water(c, B, rects, y, on, col, w = 1.1, solid = NONE) {
  const { edges } = union(rects), g = [0, w * .5, w * 1.1], uq = (i, m) => { const v = [], lo = Math.min(...rects.map(r => i ? r.z0 : r.x0)), hi = Math.max(...rects.map(r => i ? r.z1 : r.x1)); for (const e of edges) for (const p of [e[i], e[i + 2]]) for (const d of g) v.push(p - d, p + d); for (const s of solid) for (const p of i ? [s.z0, s.z1] : [s.x0, s.x1]) for (const d of g) v.push(p - d, p + d); return v.filter(q => q >= lo && q <= hi).sort((a, b) => a - b).filter((q, k, a) => !k || q - a[k - 1] > .02 || q === hi); }, X = uq(0), Z = uq(1), id = new Map();
  const v = (i, j) => { const k = j * X.length + i; if (id.has(k)) return id.get(k); const x = X[i], z = Z[j]; let f = 0; for (const e of edges) if (on(e)) f = Math.max(f, up(segDist(x, z, e[0], e[1], e[2], e[3]), w)); for (const s of solid) f = Math.max(f, up(Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)), w)); B.pos(x, y, z, 0, 1, 0); B.color.push(...col); B.aF.push(f); id.set(k, B.n - 1); return B.n - 1; };
  for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < X.length - 1; i++) { const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2; if (!rects.some(r => within(r, x, z))) continue; const a = v(i, j), b = v(i, j + 1), d = v(i + 1, j + 1), e = v(i + 1, j); B.tri(a, b, d); B.tri(a, d, e); }
}
/** the sea round the piers: water lots, quay walls, timber fronts with piles, mooring posts, drift */
function harbour(c) {
  const { O, W, rng } = c, wood = c.wood, X1 = c.W0 + OUT, lots = c.lots.filter(l => l.kind === 'water' || l.kind === 'ship'), ship = lots.find(l => l.kind === 'ship'), R = lots.map(l => rect(l.x0 < -FAR + .1 ? -OUT : l.x0, l.x1 > c.W0 + FAR - .1 ? X1 : l.x1, l.z0, l.z1)); R.push(rect(-OUT, X1, 9.9, 50), rect(c.W0 + FAR - .1, X1, 0, 10));
  const inside = e => Math.max(Math.abs(e[0]), Math.abs(e[2]) - c.W0) < OUT - 1 || e[4] === 0, { edges } = union(R), hull = ship && rect(ship.x0 + .6, ship.x1 - .2, ship.z0 + .8, ship.z1 - .8), real = e => e[1] < 49 && (e[4] ? e[0] > -OUT + 1 && e[0] < X1 - 1 : true);
  water(c, W, R, SEA, e => inside(e) && real(e), [.011, .018, .024], 1.1, hull ? [hull] : NONE);
  const pile = (x, z, top) => { const t = mul(wood, rng.range(.5, .8)); O.cyl(x, SEA - .1, z, .19, top - SEA + .1, t, 9, .175, 1.5); O.cyl(x, SEA - .1, z, .2, .32, [.03, .042, .028], 9, .195, .5); }, piers = c.bands.filter(b => b.kind === 'pier');
  const cluster = (x, z) => { for (const [i, j, k] of [[0, 0, .75], [.36, .06, .6], [.14, .36, .5]]) pile(x + i, z + j, k + rng.range(-.1, .1)); O.cyl(x + .17, .12, z + .14, .42, .12, [.05, .042, .034], 10, .42); };
  for (const e of edges) { if (!real(e)) continue; let [x0, z0, x1, z1, nx, nz] = e; const X = !nx, a = X ? x0 : z0, b = X ? x1 : z1, cuts = [a, b]; for (const p of piers) for (const q of X ? [p.x0, p.x1] : [p.z0, p.z1]) if (q > a && q < b) cuts.push(q); cuts.sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) { const s = cuts[i], t = cuts[i + 1], m = (s + t) / 2, px = X ? m : x0 + nx * .2, pz = X ? z0 + nz * .2 : m, P = piers.find(p => within(p, px, pz)); if (t - s < .05) continue; const seen = nx < 0 || nz < 0, face = (y0) => X ? O.quad([s, 0, z0 + .02], [s, y0, z0 + .02], [t, y0, z0 + .02], [t, 0, z0 + .02], [.006, .007, .008]) : O.quad([x0 + .02, 0, t], [x0 + .02, y0, t], [x0 + .02, y0, s], [x0 + .02, 0, s], [.006, .007, .008]);
      // the outer side of a pier: a heavy beam on piles; its land side lies at the edge, the beam hangs over the water
      if (P) { if (seen) face(-1.2); for (let u = s; u < t - .05;) { let w = u + rng.range(3, 5); if (t - w < 1.4) w = t; const k = mul(wood, rng.range(.85, 1.12)), h = .16 + rng.range(-.012, .012), o0 = X ? (nz < 0 ? z0 : z0 - .32) : (nx < 0 ? x0 : x0 - .32); if (X) { O.dressed(u + .015, -.02, o0, w - .015, h, o0 + .32, k, .045); if (seen) O.dressed(u, -.4, o0 - .02, w, -.03, o0 + .24, mul(k, .62), .02); } else { O.dressed(o0, -.02, u + .015, o0 + .32, h, w - .015, k, .045); if (seen) O.dressed(o0 - .02, -.4, u, o0 + .24, -.03, w, mul(k, .62), .02); } for (const v of [u + .24, w - .24]) O.cyl(X ? v : o0 + .16, h - .004, X ? o0 + .16 : v, .055, .022, mul(CAST, 1.6), 6); u = w; }
        for (let u = s + .5; u < t; u += rng.range(1.9, 2.6)) { const o = seen ? .24 : -.2; if (seen) pile(X ? u : x0 + o, X ? z0 + o : u, -.05); if (rng.chance(.3)) pile(X ? u + .1 : x0 + (nx < 0 ? .52 : -.52), X ? z0 + (nz < 0 ? .52 : -.52) : u, rng.range(.3, .5)); }
        for (let u = s + rng.range(2, 4); u < t - 1; u += rng.range(5, 8)) { const x = X ? u : x0 + (nx < 0 ? .16 : -.16), z = X ? z0 + (nz < 0 ? .16 : -.16) : u, q = [], w = rng.range(-1.4, 1.4); if (!c.free(rect(x - .3, x + .3, z - .3, z + .3), .2)) continue; O.cyl(x, .14, z, .16, .05, mul(CAST, 1.3), 9); O.cyl(x, .18, z, .105, .24, mul(CAST, 1.7), 9); O.cyl(x, .4, z, .17, .09, mul(CAST, 2.3), 9, .13); for (let i = 0; i <= 8; i++) { const v = i / 8, d = .14 + v * 2.3; q.push([X ? x + w * v : x - nx * d, lerp(.28, SEA, v) - Math.sin(v * Math.PI) * .2, X ? z - nz * d : z + w * v]); } O.tube(q, .042, [.16, .135, .095]); }
      } else { const ya = -.03; if (seen) { if (X) stoneFace(c, s, z0, t, z0, ya, SEA - .1, 3, 1.4, mul(c.kerb, .75), rng, .9); else stoneFace(c, x0, s, x0, t, ya, SEA - .1, 3, 1.4, mul(c.kerb, .75), rng, .9); } if (X) stones(c, s, nz < 0 ? z0 - .1 : z0 - .4, t, nz < 0 ? z0 + .4 : z0 + .1, -.12, .05, 1.8, c.kerb, rng, { bevel: .045 }); else stones(c, nx < 0 ? x0 - .1 : x0 - .4, s, nx < 0 ? x0 + .4 : x0 + .1, t, -.12, .05, 1.8, c.kerb, rng, { bevel: .045 }); }
    } }
  const clear = (x, z, m) => R.some(r => within(r, x, z, -m)) && !(ship && within(ship, x, z, m)) && !lots.some(l => l.berth && within(l, x, z, m)), b0 = c.bands[0];
  for (let i = 0; i < 26; i++) { const x = rng.range(-14, c.W0 + 14), z = rng.chance(.7) ? rng.range(1.4, 9) : rng.range(c.bands[2].z0, 0); if (clear(x, z, .9)) cluster(x, z); }
  for (let i = 0; i < 110; i++) { const x = rng.range(-16, c.W0 + 14), z = rng.chance(.72) ? rng.range(.7, 10) : rng.range(c.bands[2].z0, b0.z1), q = rng.next(), yaw = rng.range(.1, TAU); if (!clear(x, z, .5)) continue; if (q < .5) for (let j = rng.int(1, 3); j--;) O.box(x + rng.range(-.4, .4), SEA + .012, z + rng.range(-.4, .4), rng.range(.5, 1.6), .06, .15, mul(wood, rng.range(.6, 1.1)), { yaw: yaw + rng.range(-.4, .4), roll: rng.range(-.04, .04) }); else if (q < .82) for (let j = 0; j < 7; j++) O.box(x + rng.range(-.6, .6), SEA + .008, z + rng.range(-.5, .5), rng.range(.08, .2), .03, rng.range(.06, .14), j & 1 ? [.15, .12, .06] : [.05, .06, .035], { yaw: yaw + j }); else if (q < .92) O.box(x, SEA + .02, z, .6, .36, .6, mul(wood, 1.1), { yaw, roll: .3, pitch: .2 }); else O.cyl(x, SEA - .05, z, .24, .3, [.16, .06, .04], 10, .16); }
}
/** rails with sleepers (canonical along x); G.y = the height wheels run on. flush: let into the ground of the yard, with timbers where one walks across */
function track(c, t, rng) {
  const { O, D, S } = c, g = GAUGE / 2, z = t.z, x0 = t.x0, x1 = t.x1;
  if (t.flush) { for (let x = x0 + .3; x < x1; x += .78) { D.at = null; D.rect(1, x - .17, z - g - .52, x + .17, z + g + .52, [.035, .031, .027], .85, .3); D.rect(1, x - .13, z - g - .48, x + .13, z + g + .48, mul(TIMBER, rng.range(.75, 1.2)), .95, .27); for (const s of [-g, g]) D.rect(2, x - .07, z + s - .13, x + .07, z + s + .13, [.05, .045, .042], 1); } for (const s of [-g, g]) D.rect(1, x0, z + s - .16, x1, z + s + .16, BLACK, .45);
    const spans = []; for (const m of c.bands[t.band].mouths.filter(m => !m[3]).sort((m, n) => m[0] - n[0])) { const l = spans.at(-1); if (l && m[0] - 1.75 < l[1] + .2) l[1] = m[0] + 1.75; else spans.push([m[0] - 1.75, m[0] + 1.75]); }
    for (const [xa, xb] of spans) { const x = (xa + xb) / 2, w = (xb - xa) / 2, col = mul(c.wood, .95); S.floor(x - w, z - g + .1, x + w, z + g - .1, { y: .013, a: PLANK, ta: col, b: DIRT, tb: c.mud, swap: true, sx: 1.2, oz: z - g + .1, ox: x * 3, f: (px, pz, v) => { v.grime = .1 + Math.max(0, nf(px, pz, 40)) * .3; v.pol = .5; } }); for (const s of [-1, 1]) { const a = z + s * (g + .42) - .32; S.floor(x - w, a, x + w, a + .64, { y: .013, a: PLANK, ta: mul(col, .92), b: DIRT, tb: c.mud, swap: true, sx: 1.2, sz: .64, oz: a - 8 + .06, ox: x * 5 + s }); } for (const e of [-w - .04, w]) O.span(x + e, -.02, z - g + .1, x + e + .04, .02, z + g - .1, mul(TIMBER, .6)); } }
  else for (let x = x0 + .3; x < x1; x += .78) O.dressed(x - .15, -.16, z - g - .5, x + .15, -.085 + rng.range(-.008, .008), z + g + .5, mul(TIMBER, rng.range(.75, 1.2)), .02);
  const y0 = t.flush ? -.02 : -.1; for (const s of [-g, g]) { if (!t.flush) O.span(x0, y0, z + s - .11, x1, -.045, z + s + .11, [.07, .05, .042]); O.span(x0, y0, z + s - .055, x1, .028, z + s + .055, [.085, .062, .052]); G.rough = .34; O.quad([x0, .031, z + s - .042], [x0, .031, z + s + .042], [x1, .031, z + s + .042], [x1, .031, z + s - .042], STEEL, 1); G.rough = .86; }
}

// ---------------------------------------------------------------- the bands of the city
function pier(c, b) {
  const { S, O, D, br } = c, wood = c.wood, W = ways(b), run = clamp(W.list.find(m => !m.pocket)?.x ?? (b.x0 + b.x1) / 2, b.x0 + 2.2, b.x1 - 2.2), rw = 1.5, sd = br.range(0, 40);
  // deck: planks across, a runway of heavier planks laid lengthwise between iron straps
  const f = (x, z, v) => { const e = Math.min(x - b.x0, b.z1 - z), n = nf(x + sd, z, 30), n2 = nf(x, z + sd, 64); v.k = 1 + n * .14 + n2 * .1; v.grime = up(z - b.z0, 1.2) * .4 + Math.max(0, n) * .3; v.wet = up(e, 1.6) * .35 + Math.max(0, n2 - .12) * .85; v.pol = bell(x - run, 2) * .5; v.mix = Math.max(0, n2 - .5) * .5 + up(z - b.z0, .4) * .3; };
  for (const [x0, x1] of [[b.x0, run - rw], [run + rw, b.x1]]) S.floor(x0, b.z0, x1, b.z1, { a: PLANK, ta: wood, b: DIRT, tb: mul(c.mud, .7), sx: 1, ox: b.x0, oz: sd, f }); c.regs.push(rect(b.x0, b.x1, b.z0, b.z1, { y: 0, Y: 0 }));
  S.floor(run - rw, b.z0, run + rw, b.z1, { a: PLANK, ta: mul(wood, .84), b: DIRT, tb: mul(c.mud, .7), swap: true, sx: .5, sz: 1, oz: br.range(0, 9), ox: 3.1, f: (x, z, v) => { f(x, z, v); const g = bell(Math.abs(x - run) - .8, .24); v.pol = .8; v.k *= 1 + g * .18; v.grime *= .8; } });
  D.at = c.regs.at(-1); for (const x of [run - rw, run + rw]) { D.rect(1, x - .11, b.z0, x + .11, b.z1, BLACK, .55, 0); D.rect(1, x - .065, b.z0, x + .065, b.z1, [.10, .085, .075], 1, 0, .5); for (let z = b.z0 + .3; z < b.z1; z += .8) D.rect(2, x - .032, z - .032, x + .032, z + .032, [.02, .018, .016], 1); }
  // iron-strapped joints of the frames below and mended patches
  for (let z = b.z0 + 2.5; z < b.z1 - 1; z += 3.2) for (const [x0, x1] of [[b.x0, run - rw - .12], [run + rw + .12, b.x1]]) for (let x = x0 + .26; x < x1; x += .5) D.rect(2, x - .035, z - .035, x + .035, z + .035, [.022, .02, .018], .9);
  const done = []; for (let i = 0; i < 9; i++) { const w = .5 * br.int(2, 5), h = br.range(1, 2.6), x = b.x0 + .5 * br.int(1, Math.floor((b.x1 - b.x0) / .5) - 6), z = br.range(b.z0 + .8, b.z1 - 3), q = rect(x, x + w, z, z + h); if (hit(q, rect(run - rw, run + rw, z, z + h), .1) || done.some(o => hit(q, o, .1))) continue; done.push(q); S.floor(x, z, x + w, z + h, { y: .004, a: PLANK, ta: mul(wood, br.range(.7, 1.4)), ox: x, oz: br.range(0, 9), sx: 3 }); D.rect(1, x, z - .025, x + w, z + .025, BLACK, .8); D.rect(1, x, z + h - .025, x + w, z + h + .025, BLACK, .8); }
  stains(c, b, 12, .6, 1.8, .75);
}
function yard(c, b) {
  const { S, D, O, br, name } = c, W = ways(b, b.z0 + (b.z1 - b.z0) * br.range(.42, .58)), sd = br.range(0, 80), docks = name === 'docks', cinder = [.150, .146, .146];
  lay(c, b, { a: docks ? COBBLE : SETT, ta: mul(c.road, docks ? 1 : .95), b: DIRT, tb: docks ? mul(c.mud, .95) : cinder, sx: .6, f: (x, z, v) => { const t = trail(W, x, z), e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 62), way = clamp(2.1 - t, 0, 1), g = bell(t - .8, .26);
    v.mix = docks ? clamp(.06 + n * .7 + up(e, .8) * .4 + g * .25 - way * .1, 0, .92) : clamp(.95 - way * .95 + n * .55 + g * .15, 0, 1); v.pol = way * .45; v.grime = up(e, 1) * .4 + Math.max(0, n2) * .3 + g * .1; v.wet = Math.max(0, n2 - .12) * .9 + g * .3 * c.def.wet; v.nx = n * .05; v.nz = n2 * .06; v.k = 1 + n2 * .12; } });
  stains(c, b, 11, .7, 2.1, .8); tufts(c, b, docks ? 16 : 8);
  for (const m of W.list) if (!m.pocket) for (const s of [-.8, .8]) { D.at = c.regs.at(-1); D.strip(0, 'rut', m.x + s - .34, Math.min(m.z, W.zc), m.x + s + .34, Math.max(m.z, W.zc), 'z', false, WHITE1, .8, 6); }
  // rails let into the stones: the travelling crane of the docks, the tubs of the foundry
  const g = docks ? 1.3 : .55, z = clamp(W.zc + br.pick([-1, 1]) * br.range(3, 4), b.z0 + g + 1.2, b.z1 - g - 1.2); D.at = c.regs.at(-1);
  if (docks) for (const s of [-g, g]) { S.floor(b.x0, z + s - .42, b.x1, z + s + .42, { y: .004, a: SLAB, ta: mul(c.walk, .85), b: DIRT, tb: c.mud, s: 1.9, sx: 1.2, sz: .84, oz: z + s - .42, ox: s, f: (x, q, v) => { v.grime = .15 + Math.max(0, nf(x, q, 40)) * .4; v.mix = Math.max(0, nf(x + 9, q, 30)) * .5; } }); }
  else for (let x = b.x0 + .3; x < b.x1; x += .74) { D.rect(1, x - .16, z - .92, x + .16, z + .92, [.035, .031, .027], .9, .32); D.rect(1, x - .12, z - .88, x + .12, z + .88, mul(TIMBER, br.range(.7, 1.25)), .95, .3); }
  for (const s of [-g, g]) { D.rect(1, b.x0, z + s - .15, b.x1, z + s + .15, BLACK, .5); O.span(b.x0, -.02, z + s - .045, b.x1, .024, z + s + .045, [.08, .06, .05]); G.rough = .36; O.quad([b.x0, .027, z + s - .034], [b.x0, .027, z + s + .034], [b.x1, .027, z + s + .034], [b.x1, .027, z + s - .034], mul(STEEL, .8)); G.rough = .86; }
  if (!docks) coalDust(c, b, W, 120);
}
/** drifts of coal dust and small coal away from the ways */
function coalDust(c, b, W, n) { const { D, O, br } = c; for (let i = 0; i < 16; i++) { const x = br.range(b.x0, b.x1), z = br.chance(.6) ? br.pick([b.z0 + .5, b.z1 - .5]) : br.range(b.z0, b.z1), s = br.range(.8, 2); if (trail(W, x, z) > 1 && on(c, x, z)) D.put(0, 'soft', x, z, 0, s, s * .7, COAL, .7, .42); } for (let i = 0; i < n; i++) { const x = br.range(b.x0 + .1, b.x1 - .1), z = br.range(b.z0 + .1, b.z1 - .1); if (trail(W, x, z) > 1.3) O.chunk(x, .008, z, br.range(.025, .065), br, br.chance(.2) ? [.15, .08, .05] : COAL); } }
/** floor of the great engine hall yard: riveted iron plates, a tub track, a casting bed of black sand */
function works(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), iron = mix3(mul(CAST, 2.6), lin(c.def.metal, 1.35), .5);
  lay(c, b, { a: IRON, ta: iron, b: DIRT, tb: [.062, .060, .060], sx: .7, f: (x, z, v) => { const t = trail(W, x, z), e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), way = clamp(2.2 - t, 0, 1); v.mix = clamp(up(e, 1.1) * .55 + n * .55 - .08 - way * .3, 0, .95); v.pol = way * .9; v.grime = up(e, 1.2) * .4 + Math.max(0, n2) * .35 * (1 - way); v.wet = Math.max(0, n2 - .3) * .6; v.k = 1 + n2 * .1 + way * .12; } });
  const beds = []; for (let i = 0; i < 60 && beds.length < 2; i++) { const w = 4.6, h = 2.9, x = br.range(b.x0 + .8, b.x1 - w - .8), z = br.range(b.z0 + 1, b.z1 - h - 1), q = rect(x, x + w, z, z + h); if (!c.free(q, .25) || beds.some(o => hit(o, q, 1)) || trail(W, x + w / 2, z + h / 2) < 3.4) continue; beds.push(q); S.floor(q.x0, q.z0, q.x1, q.z1, { y: .005, a: DIRT, ta: [.078, .07, .064], sx: .6, f: (px, pz, v) => { v.grime = up(rim(q, px, pz), .3) * .5; v.nx = nf(px, pz, 80) * .2; } }); edging(c, grow(q, .1), .12, .022, mul(CAST, 2), br, 1.1); const zm = z + h / 2, bar = (x0, z0, x1, z1) => { D.rect(1, x0 - .03, z0 - .03, x1 + .03, z1 + .03, [.16, .14, .125], .5, .3); D.rect(1, x0, z0, x1, z1, [.016, .014, .013], .92); }; D.at = null; bar(x + .3, zm - .09, x + w - .3, zm + .09); for (let u = x + .6; u < x + w - .5; u += .42) for (const s of [-1, 1]) bar(u, s < 0 ? zm - 1.15 : zm + .16, u + .2, s < 0 ? zm - .16 : zm + 1.15); }
  // grilles over the pipe ducts beside the ways
  const gz = clamp(W.zc + 2.4, b.z0 + 1, b.z1 - 1); D.at = c.regs.at(-1); for (let x = b.x0 + .7; x < b.x1 - .6; x += 1.24) if (!beds.some(q => within(q, x, gz, .8))) D.put(3, 'grate', x, gz, 0, .62, .34, [.8, .8, .82], 1, 0, .45);
  stains(c, b, 14, .6, 1.8, .85); coalDust(c, b, W, 110);
}
/** inner courtyard of the old town: rounded cobbles, a frame of flags along the houses, a drain in the middle */
function court(c, b) {
  const { S, D, br } = c, W = ways(b), sd = br.range(0, 80), dx = clamp((b.x0 + b.x1) / 2 + br.range(-3, 3), b.x0 + 3, b.x1 - 3), dz = W.zc + br.range(-1.5, 1.5);
  lay(c, b, { a: COBBLE, ta: mul(c.road, 1.02), b: DIRT, tb: mul(c.soil, 1.3), sx: .6, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 24), n2 = nf(x, z + sd, 60), t = trail(W, x, z), r = Math.hypot(x - dx, z - dz); v.mix = clamp(n * .7 - .05 + up(e - 1.5, .6) * .25, 0, .85); v.grime = Math.max(0, n) * .25 + up(r, 2) * .4; v.wet = Math.max(0, n2 - .1) * .8 + up(r, 2.4) * .6; v.pol = clamp(1.6 - t, 0, 1) * .6; v.nx = n2 * .08 - (x - dx) * up(r, 3) * .06; v.nz = n * .08 - (z - dz) * up(r, 3) * .06; v.k = 1 + n2 * .14 + clamp(1.4 - t, 0, 1) * .1; } });
  frame(c, b, 1.5, sd); D.at = c.regs.at(-1); D.put(3, 'drain', dx, dz, 0, .44, .44, WHITE1, 1, 0, .5); stains(c, b, 8, .6, 1.7); tufts(c, b, 22);
}
/** flagstones along the walls of a band */
function frame(c, b, w, sd, a = FLAG, k = .95) { const { S } = c, dirt = clamp(.25 + c.th.mud * 1.6, 0, 1); for (const [x0, z0, x1, z1] of [[b.x0, b.z0, b.x1, b.z0 + w], [b.x0, b.z1 - w, b.x1, b.z1], [b.x0, b.z0 + w, b.x0 + w, b.z1 - w], [b.x1 - w, b.z0 + w, b.x1, b.z1 - w]]) S.floor(x0, z0, x1, z1, { y: .005, a, ta: mul(c.walk, k), b: DIRT, tb: mul(c.soil, 1.2), sx: 1, sz: .5, ox: sd, oz: sd, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 30); v.mix = clamp((up(w - e, .22) * .62 + Math.max(0, n - .1) * .5) * dirt, 0, .9); v.grime = up(e, .8) * .45 + Math.max(0, n) * .25; v.pol = .4; v.wet = Math.max(0, -n - .2) * .7; v.k = 1 + n * .1; } }); }
/** crooked lane: cobbles falling to a stone channel, with a worn track of flags */
function lane(c, b) {
  const { S, D, br } = c, W = ways(b), sd = br.range(0, 80), zg = clamp(W.zc + br.pick([-1, 1]) * br.range(1.8, 2.6), b.z0 + 2, b.z1 - 2), wob = x => zg + Math.sin(x * .28 + sd) * .5;
  lay(c, b, { a: COBBLE, ta: mul(c.road, .96), b: DIRT, tb: c.mud, sx: .6, sz: .45, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 24), n2 = nf(x, z + sd, 60), t = trail(W, x, z), g = z - wob(x), q = bell(g, .5); v.mix = clamp(n * .7 + up(e, .7) * .3 - .04, 0, .85); v.grime = up(e, 1) * .35 + Math.max(0, n) * .25 + q * .2; v.wet = q * .9 + Math.max(0, n2 - .1) * .7; v.nz = -clamp(g, -1, 1) * .16 * up(Math.abs(g), 2.4); v.nx = n2 * .06; v.pol = clamp(1.6 - t, 0, 1) * .6; v.k = 1 + n2 * .13; } });
  for (let x = b.x0; x < b.x1 - .1; x += 1.1) { const e = Math.min(b.x1, x + 1.1), z = wob(x + .5); S.floor(x + .02, z - .34, e - .02, z + .34, { y: .005, a: SLAB, ta: mul(c.walk, br.range(.72, .9)), b: DIRT, tb: c.mud, s: .9, sx: 1.2, sz: .17, ox: x * 2.3, oz: x, f: (px, pz, v) => { const d = (pz - z) / .34; v.nz = -d * .5 * (1 - Math.abs(d) * .3); v.wet = up(Math.abs(d), .8); v.grime = Math.abs(d) * .3; } }); }
  const p = pathCells(b, W, .72); for (const q of p.cells) S.floor(q.x0, q.z0, q.x1, q.z1, { y: .007, a: FLAG, ta: mul(c.walk, .98), b: COBBLE, tb: mul(c.road, .96), sx: .36, ox: sd, oz: sd, f: (x, z, v) => { const t = trail(W, x, z), n = nf(x + sd, z, 50); v.mix = clamp((t > .5 ? .42 : 0) + n * .5, 0, 1); v.pol = up(t, .7) * .6; v.grime = Math.max(0, n) * .2; } });
  stains(c, b, 9, .6, 1.7); tufts(c, b, 18);
}
/** the square below the clock: great hollowed flags in a net of cobbled bands, a stone rosette in the middle */
function square(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), cx = (b.x0 + b.x1) / 2, cz = W.zc, nx = Math.max(3, Math.round((b.x1 - b.x0) / 5.4)), st = (b.x1 - b.x0) / nx, nz = Math.max(2, Math.round((b.z1 - b.z0) / 5.4)), sz = (b.z1 - b.z0) / nz, w = .36;
  lay(c, b, { a: FLAG, ta: c.walk, b: DIRT, tb: mul(c.soil, 1.25), sx: .7, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 24), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.mix = clamp(Math.max(0, n - .12) * .6 + up(e, .7) * .25, 0, .8); v.grime = up(e, 1) * .4 + Math.max(0, n) * .25; v.wet = Math.max(0, n2 - .1) * .85; v.pol = clamp(1.8 - t, 0, 1) * .7; v.nx = n2 * .08; v.nz = n * .08; v.k = 1 + n2 * .13 + clamp(1.4 - t, 0, 1) * .08; } });
  const band = (x0, z0, x1, z1) => S.floor(x0, z0, x1, z1, { y: .005, a: COBBLE, ta: mul(c.road, .98), b: DIRT, tb: c.mud, sx: .8, ox: sd, oz: sd, f: (x, z, v) => { const n = nf(x + sd, z, 40); v.mix = clamp(.05 + n * .6, 0, .7); v.grime = .08 + Math.max(0, n) * .2; v.wet = Math.max(0, -n) * .5; } });
  for (let i = 1; i < nx; i++) band(b.x0 + i * st - w, b.z0, b.x0 + i * st + w, b.z1); for (let j = 1; j < nz; j++) for (let i = 0; i < nx; i++) band(b.x0 + i * st + (i ? w : 0), b.z0 + j * sz - w, b.x0 + (i + 1) * st - (i < nx - 1 ? w : 0), b.z0 + j * sz + w);
  const X = cx, Z = cz; annulus(c, X, Z, 2.55, 2.95, 26, .010, () => mul(c.kerb, br.range(.6, .8))); annulus(c, X, Z, 1.3, 2.5, 18, .010, i => mul(c.kerb, (i & 1 ? .82 : 1.0) * br.range(.92, 1.05))); annulus(c, X, Z, .62, 1.26, 9, .010, () => mul(c.kerb, br.range(.62, .75))); annulus(c, X, Z, 0, .58, 6, .010, () => mul(c.kerb, br.range(.95, 1.05)));
  O.quad([X - 2.1, .0075, Z - 2.1], [X - 2.1, .0075, Z + 2.1], [X + 2.1, .0075, Z + 2.1], [X + 2.1, .0075, Z - 2.1], [.035, .033, .03]); stains(c, b, 9, .7, 1.8); tufts(c, b, 16);
}
/** covered arcade: patterned tiles framed by dark slabs, a paler carpet down the middle, ventilation grilles */
function arcade(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), stone = mix3(c.walk, [.215, .185, .15], .35), m = .5, wx = Math.floor((b.x1 - b.x0 - 2.6)) / 1, wz = Math.floor(b.z1 - b.z0 - 2.6), x0 = (b.x0 + b.x1 - wx) / 2, z0 = (b.z0 + b.z1 - wz) / 2, x1 = x0 + wx, z1 = z0 + wz, f = (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.grime = up(e, 1.2) * .4 + Math.max(0, n) * .25; v.mix = Math.max(0, n - .4) * .5; v.wet = Math.max(0, n2 - .25) * .5; v.pol = clamp(1.8 - t, 0, 1) * .8; v.k = 1 + n2 * .09 + clamp(1.5 - t, 0, 1) * .06; };
  for (const q of [[b.x0, b.z0, b.x1, z0], [b.x0, z1, b.x1, b.z1], [b.x0, z0, x0, z1], [x1, z0, b.x1, z1]]) S.floor(q[0], q[1], q[2], q[3], { a: SLAB, ta: mul(c.kerb, .72), b: DIRT, tb: c.mud, s: 1.2, sx: 1, sz: .6, ox: b.x0, oz: b.z0, f }); S.floor(x0, z0, x1, z1, { a: TILES, ta: stone, b: DIRT, tb: c.mud, sx: .7, ox: x0, oz: z0, f }); c.regs.push(rect(b.x0, b.x1, b.z0, b.z1, { y: 0, Y: G.y }));
  const line = (a, p, e, q, col) => S.floor(a, p, e, q, { y: .005, a: SLAB, ta: col, b: DIRT, tb: c.mud, s: 1.5, swap: q - p > e - a, sx: 1, ox: a, oz: p, f }), L = mul(c.kerb, 1.02), D0 = mul(c.kerb, .5), w = .22; for (const [o, col] of [[-w, L], [m + .3, D0]]) { line(x0 + o, z0 + o, x1 - o, z0 + o + w, col); line(x0 + o, z1 - o - w, x1 - o, z1 - o, col); line(x0 + o, z0 + o + w, x0 + o + w, z1 - o - w, col); line(x1 - o - w, z0 + o + w, x1 - o, z1 - o - w, col); }
  // the carpet: a run of large two-coloured lozenges between light lines
  const zc = z0 + Math.round(wz / 2), h = 1.12, xa = x0 + 2, xb = x1 - 2, n = Math.round((xb - xa) / 2.6), s = (xb - xa) / n; S.floor(xa, zc - h, xb, zc + h, { y: .006, a: SLAB, ta: mul(c.kerb, .62), b: DIRT, tb: c.mud, s: 1, sx: 1, f }); for (const z of [zc - h, zc + h - .14]) stones(c, xa, z, xb, z + .14, 0, .011, 1.3, L, br, { bevel: .01, jit: 0 });
  for (let i = 0; i < n; i++) { const x = xa + (i + .5) * s, t = i & 1 ? mix3(L, [.24, .15, .10], .5) : L, d = (r, col, y) => { const P = [[x - s * .5 * r, y, zc], [x, y, zc + (h - .2) * r], [x + s * .5 * r, y, zc], [x, y, zc - (h - .2) * r]]; O.quad(P[0], P[1], P[2], P[3], col, br.range(.92, 1.05)); }; d(.94, mul(t, .92), .0095); d(.56, mul(c.kerb, .55), .0125); d(.30, mul(t, 1.05), .0155); }
  D.at = c.regs.at(-1); for (const z of [z0 + 2, z1 - 2]) for (let x = x0 + 3; x < x1 - 2; x += 5.2) D.put(3, 'grate', x, z, 0, .7, .32, WHITE1, 1, 0, .45); stains(c, b, 7, .5, 1.4, .55); D.strip(0, 'grime', b.x0, b.z0, b.x1, b.z0 + .7, 'x', false, WHITE1, .5, 6);
}
function market(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), n = Math.max(2, Math.round((b.x1 - b.x0) / 7)), st = (b.x1 - b.x0) / n, zm = (b.z0 + b.z1) / 2;
  lay(c, b, { a: FAN, ta: mul(c.road, .98), b: DIRT, tb: mul(c.mud, 1.1), sx: .7, f: (x, z, v) => { const e = rim(b, x, z), n1 = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60); v.mix = clamp(n1 * .55 - .04 + up(e, .6) * .3, 0, .8); v.grime = up(e, 1) * .35 + Math.max(0, n1) * .3; v.wet = Math.max(0, n2 - .05) * .95; v.pol = clamp(2 - trail(W, x, z), 0, 1) * .6; v.k = 1 + n2 * .13; v.nx = n2 * .05; } });
  // pale granite bands mark out the stands
  const bw = .8, band = (x0, z0, x1, z1, sw) => S.floor(x0, z0, x1, z1, { y: .005, a: SLAB, ta: mul(c.kerb, .9), b: DIRT, tb: c.mud, s: 2, swap: sw, sx: .8, ox: x0, oz: z0, f: (x, z, v) => { const q = nf(x + sd, z, 40); v.mix = Math.max(0, q) * .4; v.grime = .08 + Math.max(0, q) * .3; v.pol = .3; } });
  for (let i = 1; i < n; i++) band(b.x0 + i * st - bw / 2, b.z0, b.x0 + i * st + bw / 2, b.z1, true); for (let i = 0; i < n; i++) band(b.x0 + i * st + (i ? bw / 2 : 0), zm - bw / 2, b.x0 + (i + 1) * st - (i < n - 1 ? bw / 2 : 0), zm + bw / 2, false);
  stains(c, b, 9); for (const p of c.props) if (/stall|barrow|pushcart/.test(p.kind) && within(b, p.x, p.z)) { D.at = c.regs.at(-1); for (let i = 0; i < 5; i++) { const k = br.pick(['straw0', 'straw1', 'scrap']), q = k === 'scrap'; D.put(4, k, p.x + br.range(-2.2, 2.2), p.z + br.range(-2, 2), br.range(0, 6), q ? .18 : .7, q ? .15 : .6, q ? [.5, .46, .38] : WHITE1, q ? .95 : .6); } for (let i = 0; i < 10; i++) { const x = p.x + br.range(-2.2, 2.2), z = p.z + br.range(-2, 2); if (within(b, x, z, -.1) && !within(p.bb, x, z, -.05)) O.chunk(x, .012, z, br.range(.035, .07), br, br.pick([[.10, .17, .06], [.13, .2, .08], [.3, .11, .05], [.27, .2, .09]])); } }
  D.at = c.regs.at(-1); for (const x of [b.x0 + st * .5, b.x1 - st * .5]) D.put(3, 'grate', x, zm, 0, .56, .29, WHITE1, 1, 0, .5);
}

// ---------------------------------------------------------------- the royal gardens
const LAWNC = [.092, .122, .062];
/** planted bed with edging stones, foliage decals and a few upright leaves; low where one walks */
function flowerbed(c, r, b, dens = 1, col = null, cuts = NONE) {
  const { S, D, O, br } = c, q = rect(Math.max(b.x0, r.x0), Math.min(b.x1, r.x1), Math.max(b.z0, r.z0), Math.min(b.z1, r.z1)); if (q.x1 - q.x0 < .4 || q.z1 - q.z0 < .4) return; for (const w of carveAll([q], cuts)) S.floor(w.x0, w.z0, w.x1, w.z1, { y: .006, a: DIRT, ta: mul(c.soil, .95), sx: .7, f: (x, z, v) => { v.wet = .15; v.nx = nf(x, z, 90) * .2; } }); edging(c, q, .13, .05, col || mul(c.kerb, .85), br, .45, cuts);
  const free = (x, z) => !inAny(cuts, x, z); D.at = { ...q, y: 0 }; const area = (q.x1 - q.x0) * (q.z1 - q.z0); for (let i = 0, n = area * 2.4 * dens; i < n; i++) { const k = br.range(.28, .5), x = br.range(q.x0 + .15, q.x1 - .15), z = br.range(q.z0 + .15, q.z1 - .15); if (free(x, z)) D.put(2, 'plant' + br.int(0, 3), x, z, br.range(0, 6), k, k, WHITE1, 1); } for (let i = 0, n = area * 1.7 * dens; i < n; i++) { const x = br.range(q.x0 + .2, q.x1 - .2), z = br.range(q.z0 + .2, q.z1 - .2); if (free(x, z)) O.sprig(x, 0, z, .2, .16, br.pick([[.07, .105, .045], [.09, .12, .05], [.06, .085, .05]]), br, 6); }
}
/** ground that belongs to the furniture of a garden: paved rings, soil under hedges and trees; the most important first */
const FURN = { fountain: 1.5, statue: .8, pavilion: .6, bench: .35, urn: .35, tree: .75, hedge: .38, planter: .3 }, FURNS = Object.keys(FURN);
function garden(c, b) {
  const { S, D, O, br } = c, pool = c.pits.find(p => p.pond && hit(p, b)), zc = pool ? 0 : (b.z0 + b.z1) / 2 + br.range(-.8, .8), W = ways(b, zc), sd = br.range(0, 80), hw = 1.15, noise = (x, z, v) => { const n = nf(x + sd, z, 28), n2 = nf(x, z + sd, 66); v.mix = clamp((n - .3) * .9, 0, .8); v.k = 1 + n2 * .24; v.nx = n2 * .12; v.nz = n * .1; v.grime = Math.max(0, -n) * .2; };
  lay(c, b, { a: LAWN, ta: LAWNC, b: DIRT, tb: c.soil, sx: .9, f: noise }, { lawn: true });
  const R = []; let lo = b.x0 + 2.4, hi = b.x1 - 2.4;
  for (const m of W.list) { const s = m.pocket ? m.w / 2 : Math.max(hw, m.w / 2), z = m.pocket ? (m.side ? b.z1 - 1 : b.z0 + 1) : pool ? (m.side ? pool.z1 : pool.z0) : zc; R.push(rect(Math.max(b.x0, m.x - s), Math.min(b.x1, m.x + s), Math.min(m.z, z), Math.max(m.z, z))); if (!m.pocket) { lo = Math.min(lo, m.x - hw); hi = Math.max(hi, m.x + hw); } }
  if (pool) { R.push(rect(b.x0, b.x1, pool.z0 - 2.1, pool.z0), rect(b.x0, b.x1, pool.z1, pool.z1 + 2.1)); } else R.push(rect(lo, hi, zc - hw, zc + hw));
  for (const s of [0, 1]) R.push(rect(b.x0, b.x1, s ? b.z1 - 1.6 : b.z0, s ? b.z1 : b.z0 + 1.6));
  const F = c.props.filter(p => FURN[p.kind] && within(b, p.x, p.z)).sort((p, q) => FURNS.indexOf(p.kind) - FURNS.indexOf(q.kind)).map(p => { const r = grow(p.bb, FURN[p.kind]); return { p, kind: p.kind, x0: Math.max(b.x0, r.x0), x1: Math.min(b.x1, r.x1), z0: Math.max(b.z0, r.z0), z1: Math.min(b.z1, r.z1) }; });
  const foun = F.find(f => f.kind === 'fountain'); if (foun) { const q = grow(foun, 1.5); R.push(rect(Math.max(b.x0, q.x0), Math.min(b.x1, q.x1), Math.max(b.z0, q.z0), Math.min(b.z1, q.z1))); }
  const U1 = union(R), inner = U1.edges.filter(e => rim(b, (e[0] + e[2]) / 2, (e[1] + e[3]) / 2) > .05 && !(pool && within(pool, (e[0] + e[2]) / 2, (e[1] + e[3]) / 2, .05))), cl = (x, z) => { let d = 9; for (const e of inner) d = Math.min(d, segDist(x, z, e[0], e[1], e[2], e[3])); return d; };
  for (const q of U1.cells) for (const w of carveAll([q], pool ? [pool] : NONE)) S.floor(w.x0, w.z0, w.x1, w.z1, { y: .005, a: GRAVEL, ta: [.235, .220, .195], b: DIRT, tb: mul(c.soil, 1.3), sx: .55, f: (x, z, v) => { const e = cl(x, z), n = nf(x + sd, z, 40); v.grime = up(e, .45) * .3 + Math.max(0, n) * .2; v.mix = clamp(Math.max(0, n - .2) * .6 + up(e, .3) * .3, 0, .7); v.pol = clamp(e / .8, 0, 1) * .5; v.wet = Math.max(0, -n - .3) * .6; v.k = 1 + bell(e - .85, .35) * .08; } });
  const brick = mul(c.brick, 1.1); for (const [x0, z0, x1, z1, , nz] of inner) for (let s = 0, L = Math.hypot(x1 - x0, z1 - z0), t = .36; s < L - .05; s += t) { const e = Math.min(L, s + t), k = mul(brick, br.range(.8, 1.15)), m = s + t / 2; if (inAny(F, nz ? x0 + m : x0, nz ? z0 : z0 + m)) continue; if (nz) O.dressed(x0 + s + .01, -.01, z0 - (nz > 0 ? 0 : .15), x0 + e - .01, .036 + br.range(0, .012), z0 + (nz > 0 ? .15 : 0), k, .016); else O.dressed(x0 - .075, -.01, z0 + s + .01, x0 + .075, .036 + br.range(0, .012), z0 + e - .01, k, .016); }
  // long beds against the outer sides of the lawns
  const cuts = R.map(r => grow(r, .55)).concat(F.map(q => grow(q, .2)), c.props.filter(p => within(b, p.x, p.z)).map(p => grow(p.bb, .4)), pool ? [grow(pool, 2.4)] : NONE); for (const [z0, z1] of [[b.z0 + 2.2, b.z0 + 3.5], [b.z1 - 3.5, b.z1 - 2.2]]) for (const r of carveAll([rect(b.x0 + .5, b.x1 - .5, z0, z1)], cuts)) if (r.x1 - r.x0 > 1.6 && r.z1 - r.z0 > .7) flowerbed(c, r, b, 1.1);
  F.forEach((w, i) => { const cut = F.slice(0, i).filter(q => hit(q, w)).concat(pool ? [pool] : NONE), p = w.p, hard = w.kind === 'fountain' || w.kind === 'statue' || w.kind === 'pavilion'; if (w.kind === 'hedge' || w.kind === 'tree') flowerbed(c, w, b, .8, null, cut);
    else { const m = FURN[w.kind], a = hard ? SLAB : FLAG; for (const q of carveAll([rect(w.x0, w.x1, w.z0, w.z1)], cut)) S.floor(q.x0, q.z0, q.x1, q.z1, { y: .007, a, ta: mul(hard ? c.kerb : c.walk, .95), b: DIRT, tb: c.mud, s: hard ? 1.4 : 1, sx: .7, ox: w.x0, oz: w.z0, f: (x, z, v) => { const e = rim(w, x, z); v.wet = w.kind === 'fountain' ? clamp(e / m, 0, 1) * .6 : 0; v.grime = .06 + clamp(e / m, 0, 1) * .15; v.mix = hard ? .04 : .16; } }); if (hard) edging(c, w, .16, .03, c.kerb, br, .8, cut); }
    if (w.kind === 'tree') for (let k = 0; k < 24; k++) { const a = br.range(0, TAU), d = br.range(.7, 3.4), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; if (on(c, x, z)) D.put(4, 'leaf', x, z, br.range(0, 6), .12, .12, br.pick([[.5, .3, .13], [.42, .2, .1], [.46, .4, .16]])); } });
  for (let i = 0; i < 30; i++) { const x = br.range(b.x0, b.x1), z = br.range(b.z0, b.z1); if (on(c, x, z) && !inAny(U1.cells, x, z)) D.put(2, 'tuft' + br.int(0, 1), x, z, br.range(0, 6), .32, .32, [.7, .9, .6], .5); }
}

// ---------------------------------------------------------------- the grand railway
function railyard(c, b) {
  const { S, D, O, br } = c, q = wide(c, b), sd = br.range(0, 80), Z = c.tracks.filter(t => t.flush).map(t => t.z), W = ways(b);
  lay(c, q, { a: BALLAST, ta: [.138, .131, .125], b: DIRT, tb: [.095, .088, .082], sx: 1.3, sz: .45, f: (x, z, v) => { let d = 9; for (const t of Z) d = Math.min(d, Math.abs(z - t)); const n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), e = Math.min(z - b.z0, b.z1 - z), w = clamp(2.2 - trail(W, x, z), 0, 1); v.mix = clamp((d - GAUGE * .5 - .45) * 1.6 + n * .5 + w * .6, 0, 1); v.grime = bell(d, .5) * .4 + Math.max(0, n) * .25 + up(e, .8) * .25; v.wet = Math.max(0, n2 - .15) * .7; v.k = 1 + n2 * .12 + w * .12; v.nz = d > 1.5 ? 0 : (d - .7) * .06; } });
  for (const s of [0, 1]) { const z = s ? b.z1 - 1.5 : b.z0; S.floor(q.x0, z, q.x1, z + 1.5, { y: .005, a: SETT, ta: mul(c.road, .95), b: DIRT, tb: [.095, .088, .082], sx: 1.4, sz: .38, ox: sd, oz: z, f: (x, zz, v) => { const e = s ? zz - z : z + 1.5 - zz, n = nf(x + sd, zz, 36); v.mix = clamp(up(e, .5) * .7 + n * .5, 0, 1); v.grime = up(1.5 - e, .8) * .4 + Math.max(0, n) * .2; } }); }
  stains(c, b, 14, .6, 1.8, .8); for (const z of Z) { D.at = c.regs.at(-1); for (let i = 0; i < 8; i++) D.put(0, 'soft', br.range(q.x0, q.x1), z, 0, br.range(1, 2.6), .4, [.012, .011, .011], .6, .35); }
  for (let i = 0; i < 130; i++) { const x = br.range(b.x0, b.x1), z = br.range(b.z0 + .2, b.z1 - .2); O.chunk(x, .008, z, br.range(.03, .07), br, br.chance(.4) ? COAL : [.13, .125, .12]); } tufts(c, b, 12);
}
/** the terminal: broad warm slabs, a tiled band along the platform, white edge stones over the trench */
function station(c, b) {
  const { S, D, O, br } = c, q = wide(c, b), r = c.pits.find(p => p.rail && hit(p, b)), W = ways(b, (b.z0 + r.z0) / 2), sd = br.range(0, 80), ta = mix3(c.walk, [.225, .195, .16], .35);
  const f = (x, z, v) => { const e = Math.min(z - b.z0, b.z1 - z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.grime = up(e, 1.2) * .35 + Math.max(0, n) * .22; v.mix = Math.max(0, n - .4) * .4; v.wet = Math.max(0, n2 - .25) * .5; v.pol = clamp(2.2 - t, 0, 1) * .8; v.k = 1 + n2 * .09 + clamp(1.6 - t, 0, 1) * .06; };
  lay(c, q, { a: SLAB, ta, b: DIRT, tb: c.mud, s: 1.12, sx: 1.2, sz: .6, f });
  const strip = (z0, z1, a, t, s, y = .005) => S.floor(q.x0, z0, q.x1, z1, { y, a, ta: t, b: DIRT, tb: c.mud, s, sx: 1.6, sz: .8, ox: sd | 0, oz: z0, f });
  for (const s of [0, 1]) { const e = s ? r.z1 : r.z0, d = s ? 1 : -1, z = (u, w) => [Math.min(e + d * u, e + d * w), Math.max(e + d * u, e + d * w)], [a0, a1] = z(.42, .62), [t0, t1] = z(.62, 1.62), [l0, l1] = z(1.62, 1.8); strip(a0, a1, SLAB, mul(c.kerb, .45), 2); if (t1 < b.z1 - .3) { strip(t0, t1, TILES, ta, 1); strip(l0, l1, SLAB, mul(c.kerb, .45), 2); } stones(c, q.x0, s ? e : e - .42, q.x1, s ? e + .42 : e, -.2, .010, 2.4, mul(mix3(c.kerb, [.42, .41, .38], .55), 1), br, { bevel: .035, jit: .002 }); }
  // a tiled carpet across the concourse and cast covers
  const zc = W.zc, h = 1.5; if (zc - h > b.z0 + 1) { strip(zc - h, zc + h, TILES, mul(ta, 1.04), 1); for (const z of [zc - h - .22, zc + h]) strip(z, z + .22, SLAB, mul(c.kerb, .5), 2); }
  D.at = c.regs.find(g => within(g, (b.x0 + b.x1) / 2, zc)); for (let x = q.x0 + 4; x < q.x1; x += 9.5) D.put(3, 'grate', x, b.z0 + 1.2, 0, .8, .34, WHITE1, 1, 0, .45); stains(c, b, 9, .5, 1.4, .55);
}

// ---------------------------------------------------------------- the observatory
function terrace(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), first = !c.bands.indexOf(b), w = 1.5, m = 1.6, ex = (b.x1 - b.x0) % m / 2, f = (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.grime = up(e, 1) * .3 + Math.max(0, n) * .22; v.mix = clamp(Math.max(0, n - .22) * .7 + up(e, .5) * .2, 0, .7); v.wet = Math.max(0, n2 - .2) * .6; v.pol = clamp(2 - t, 0, 1) * .7; v.k = 1 + n2 * .10 + clamp(1.5 - t, 0, 1) * .05; };
  lay(c, b, { a: first ? FLAG : PALE, ta: mul(c.walk, .98), b: DIRT, tb: mul(c.soil, 1.2), sx: .8, ox: first ? b.x0 : b.x0 + ex, f }); frame(c, b, w, sd, SLAB, .8);
  // grass panels between the ways, edged with stone
  const cuts = pathCells(b, W, 2.2).cells.concat(c.props.filter(p => within(b, p.x, p.z) && p.h > .05).map(p => grow(p.bb, .55)), (b.mouths || []).filter(q => q[3]).map(q => rect(q[0] - q[1] / 2 - .5, q[0] + q[1] / 2 + .5, q[2] ? b.z1 - 4.5 : b.z0, q[2] ? b.z1 : b.z0 + 4.5))), P = carveAll([rect(b.x0 + 2.4, b.x1 - 2.4, b.z0 + 2.4, b.z1 - 2.4)], cuts).filter(r => r.x1 - r.x0 > 2.2 && r.z1 - r.z0 > 1.5).sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0)).slice(0, first ? 6 : 4);
  for (const r of P) { S.floor(r.x0, r.z0, r.x1, r.z1, { y: .006, a: first ? LAWN : GRAVEL, ta: first ? mul(LAWNC, .95) : mul(c.walk, .85), b: DIRT, tb: c.soil, sx: .8, f: (x, z, v) => { const n = nf(x + sd, z, 30); v.mix = clamp((n - .25) * .8, 0, .7); v.k = 1 + n * .15; v.grime = up(rim(r, x, z), .3) * .3; } }); edging(c, r, .18, .03, c.kerb, br, 1); }
  stains(c, b, 6, .5, 1.3, .5); tufts(c, b, 14, ['moss0', 'moss1', 'tuft0']);
}
/** the summit: precise pale flags, and round the apparatus a compass of dark stone and brass */
function summit(c, b) {
  const { S, D, O, br } = c, W = ways(b), sd = br.range(0, 80), p = c.props.find(q => q.kind === 'apparatus') || { x: (b.x0 + b.x1) / 2, z: W.zc }, cx = p.x, cz = p.z, q = b;
  lay(c, q, { a: PALE, ta: mul(c.walk, 1.06), b: DIRT, tb: c.mud, sx: .8, ox: cx, oz: cz, f: (x, z, v) => { const e = rim(b, x, z), n = nf(x + sd, z, 26), n2 = nf(x, z + sd, 60), t = trail(W, x, z); v.grime = up(e, 1) * .3 + Math.max(0, n) * .2; v.mix = clamp(Math.max(0, n - .35) * .5, 0, .5); v.wet = Math.max(0, n2 - .22) * .6; v.pol = clamp(2 - t, 0, 1) * .6; v.k = 1 + n2 * .09; } }); frame(c, b, 1, sd, SLAB, .72);
  const pale = mul(c.kerb, 1.12), dark = mul(mix3(c.kerb, [.075, .095, .14], .72), .9), lim = grow(b, -1.05), ring = (r0, r1, n, y, f, g) => annulus(c, cx, cz, r0, r1, n, y, f, g, lim), brass = (r, w = .07) => { G.rough = .33; ring(r, r + w, 96, .0135, () => BRASS, 0); G.rough = .86; };
  ring(2.2, 6.9, 48, .0065, () => [.05, .05, .055], 0); ring(6.2, 6.86, 48, .010, i => mul(dark, br.range(.9, 1.1))); ring(4.35, 6.1, 32, .010, () => mul(pale, br.range(.93, 1.05))); ring(2.24, 4.28, 24, .010, () => mul(dark, br.range(.9, 1.1))); brass(6.12); brass(6.88); brass(4.28);
  const spike = (a, r, w, y, A, B) => { const P = (u, d) => [cx + Math.cos(u) * d, y, cz + Math.sin(u) * d], t = P(a, r), o = [cx, y, cz]; if (!within(lim, t[0], t[2])) return; for (const [s, col] of [[-1, A], [1, B]]) { const e = P(a + s * w, r * .34); s < 0 ? O.quad(o, t, e, o, col) : O.quad(o, e, t, o, col); } };
  for (let i = 0; i < 16; i++) if (i & 1) spike(i * TAU / 16, 5.2, .20, .0125, mul(pale, .8), mul(dark, 1.3)); for (let i = 0; i < 8; i++) if (i & 1) spike(i * TAU / 8, 5.9, .3, .0145, mul(pale, .95), mul(dark, 1.15)); for (let i = 0; i < 4; i++) spike(i * TAU / 4, 6.7, .4, .0165, mul(pale, 1.12), dark);
  G.rough = .33; for (let i = 0; i < 32; i++) { const a = i * TAU / 32, r0 = i % 2 ? 6.4 : 6.25, C = Math.cos(a), s = Math.sin(a), w = .03, v = [[r0, -w], [r0, w], [6.86, w], [6.86, -w]].map(([r, t]) => [cx + C * r - s * t, .0135, cz + s * r + C * t]); if (v.every(k => within(lim, k[0], k[2]))) O.quad(v[0], v[1], v[2], v[3], BRASS); } G.rough = .86;
  stains(c, b, 5, .5, 1.2, .4); tufts(c, b, 8, ['moss0', 'moss1']);
}

// ---------------------------------------------------------------- traces of use, decor
function puddle(c, x, z, s, rot, sx, seed, kind, r) { const C = Math.cos(rot), n = Math.sin(rot), w = s * 1.32 * sx, d = s * 1.32 / sx; let q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, j]) => [x + i * w * C + j * d * n, z - i * w * n + j * d * C, i * 1.32, j * 1.32]); q = clipRect(q, r); if (q.length < 3) return; for (const v of q) { c.Q.pos(v[0], (r.y || 0) + .0155, v[1], 0, 1, 0); c.Q.aP.push(v[2], v[3], seed, kind); } c.Q.fan(q.length); }
/** contact shadows and spills around the clutter */
function dressing(c) {
  const { D, O, rng } = c; for (const p of c.props) { const r = c.region(p.x, p.z), q = p.bb; if (!r || r.pit || r.stairs || p.h < .05 || p.y > r.Y + .4) continue; D.at = r; G.y = r.Y; const hw = (q.x1 - q.x0) / 2, hd = (q.z1 - q.z0) / 2, y = r.y || 0, scatter = (n, m, f) => { for (let i = 0; i < n; i++) { const x = p.x + rng.range(-1, 1) * (hw + m), z = p.z + rng.range(-1, 1) * (hd + m); if (within(r, x, z, -.08) && !within(q, x, z, .02)) f(x, z); } };
    if (p.kind === 'coal') { D.put(0, 'soft', p.x, p.z, 0, hw + 1.1, hd + 1.1, [.012, .012, .013], .85); scatter(30, .8, (x, z) => O.chunk(x, y + .01, z, rng.range(.03, .08), rng, COAL)); }
    else if (p.kind === 'fire' || p.kind === 'boiler' || p.kind === 'ashcan') { D.put(0, 'soft', p.x, p.z, 0, hw + .8, hd + .8, [.015, .013, .012], .7); scatter(12, .5, (x, z) => O.chunk(x, y + .008, z, .035, rng, rng.chance(.5) ? COAL : [.09, .085, .08])); }
    else if (/pump|well|oildrum|engine|machine|dynamo|barrel|winch/.test(p.kind)) D.put(0, 'stain' + rng.int(0, 1), p.x + .2, p.z + .2, rng.range(0, 6), Math.min(3, hw + .6), Math.min(3, hd + .6), WHITE1, .85);
    if (q.x1 - q.x0 < 6 && q.z1 - q.z0 < 6 && p.kind !== 'gate' && p.kind !== 'rail') D.put(0, 'soft', p.x + .08, p.z + .08, 0, hw + .32, hd + .32, [.01, .01, .011], .5); }
}
const LEAF = [[.5, .3, .13], [.42, .2, .1], [.46, .4, .16]], PAPER = [.70, .66, .58];
function decor(c) {
  const { D, rng: R0, def } = c, TK = Math.SQRT1_2 / Math.tan(40 * Math.PI / 180), taken = [];
  const dry = [c.room, ...c.pockets.filter(p => p.kind === 'depot')].filter(Boolean), wet = (x, z, s, rot, sx, seed) => { const r = c.region(x, z); if (!r || r.pit || r.stairs || inAny(dry, x, z)) return; if (r.lawn) s *= .7; if (r.x1 - r.x0 < 4) s = Math.min(s, 1); if (taken.some(t => Math.hypot(t[0] - x, t[1] - z) < (t[2] + s) * .8)) return; if (!c.free(rect(x - .3, x + .3, z - .3, z + .3), 0)) return; taken.push([x, z, s]); G.y = r.Y; puddle(c, x, z, s, rot, sx, seed, c.name === 'foundry' && seed > 6.5 ? 1 : 0, r.road || r.walk ? { ...r, z0: r.z0 + .02, z1: r.z1 - .02 } : r); };
  // rain gathers where the light of a lamp is mirrored toward the camera
  for (const l of c.lamps) { const g = c.region(l.x, l.z); if (!g || l.y - g.Y > 6 || !R0.chance(.25 + def.wet * .6)) continue; const k = (l.y - g.Y) * TK, x = l.x + k + R0.range(-.5, .5), z = l.z + k + R0.range(-.5, .5); wet(x, z, R0.range(1.1, 1.9), -Math.PI / 4 + R0.range(-.5, .5), R0.range(1, 1.4), R0.next() * 9); }
  for (const d of c.decor) {
    if (d.wall) continue; const { x, z, rot = 0, s = 1 } = d, r = c.region(x, z), rng = new RNG(d.seed || 1); if (!r || r.pit || r.stairs) continue; D.at = r; G.y = r.Y; const at = q => [x + rng.range(-q, q) * s, z + rng.range(-q, q) * s];
    switch (d.kind) {
      case 'puddle': wet(x, z, s * 1.15, rot, rng.range(.8, 1.3), rng.next() * 9); break;
      case 'crack': if (!r.lawn) D.put(2, 'crack' + rng.int(0, 2), x, z, rot, s * 1.1, s * 1.1, WHITE1, .8); break;
      case 'stain': D.put(0, 'stain' + rng.int(0, 1), x, z, rot, s * 1.2, s * 1.2, WHITE1, .85); break;
      case 'litter': { const [a, b] = at(.5); D.put(4, 'news' + rng.int(0, 1), x, z, rot, .42, .33, mul(PAPER, rng.range(.6, .9)), 1, 0, .95); if (rng.chance(.6)) D.put(4, 'news' + rng.int(0, 1), a, b, rng.range(0, 6), .34, .26, mul(PAPER, rng.range(.45, .75)), 1, 0, .95); for (let i = 0; i < 4; i++) { const [u, v] = at(.9); D.put(4, 'scrap', u, v, rng.range(0, 6), rng.range(.09, .18), rng.range(.08, .16), mul(PAPER, rng.range(.4, .8)), .95); } break; }
      case 'straw': for (let i = 0; i < 3; i++) { const [u, v] = at(.5); D.put(4, 'straw' + rng.int(0, 1), u, v, rng.range(0, 6), s * .8, s * .75, WHITE1, .8); } break;
      case 'grate': if (r.lawn || r.road) break; { const v = rng.chance(.5); D.put(3, v ? 'grate' : 'drain', x, z, 0, v ? .72 : .46, v ? .36 : .46, WHITE1, 1, 0, .5); } break;
      case 'leaves': D.put(4, 'leaves', x, z, rot, s, s, [.85, .85, .85], .95); for (let i = 0; i < 9; i++) { const [u, v] = at(1.4); D.put(4, 'leaf', u, v, rng.range(0, 6), .12, .12, rng.pick(LEAF)); } break;
      case 'moss': for (let i = 0; i < 2; i++) { const [u, v] = at(.5); D.put(2, 'moss' + rng.int(0, 1), u, v, rng.range(0, 6), s * .7, s * .6, WHITE1, .9); } break;
    }
  }
  D.at = null;
}
