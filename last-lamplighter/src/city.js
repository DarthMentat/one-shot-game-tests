// The architecture: createCity().build(level) -> { group, update(dt, t, sim), dispose(), emitters }. Kit and texture atlas in city_kit.js, parts in city_parts.js, buildings in city_build.js, builders special to this town in city_town.js.
import { THREE, RNG, TAU, STOREY, clamp } from './shared.js'; import { Mesher, materials, quadIndex, lampU, setLife, DOORS } from './city_kit.js'; import { setup, setBand, smoke } from './city_parts.js';
import { survey, blocks, palette, look, prepare, buildBlock, OPEN, ALLEY, WATER, LOT, trades } from './city_build.js'; import { portal, leaf } from './city_town.js';
const CH = 22, FOREIGN = new Set(['ship', 'tower', 'dome', 'glasshouse', 'station', 'chapel', 'void', 'water']); let M = null, G = null; // FOREIGN: lots that landmarks.js draws

/** makes lots for the ground that the generator leaves empty, so that the city goes on in the dark */
function backdrop(level, S) {
  const { b, nx, nz } = S, W = level.axis === 'W', out = [], q = 2, cx = nx / q | 0, cz = nz / q | 0, used = new Uint8Array(cx * cz), docks = level.def.theme === 'docks', rng = new RNG(level.seed * 31 + 5); let kinds = Object.keys(level.def.lots).filter(k => !FOREIGN.has(k)); if (!kinds.length) kinds = ['warehouse'];
  const B0 = level.bands[0], wetZ = (W ? B0.x0 : B0.z0) - 1, wetX = Math.min(...level.lots.filter(l => l.kind === 'water').map(l => W ? l.z1 : l.x1), 1e9), empty = (i, j) => { if (used[j * cx + i]) return false; const x = b.x0 + i, z = b.z0 + j; if (docks && ((W ? x : z) > wetZ || (W ? z : x) < wetX)) return false; for (let c = 0; c < q; c++) for (let a = 0; a < q; a++) if (S.code[(j * q + c) * nx + i * q + a]) return false; return true; };
  const near = (x, z) => { let d = 1e9, r = level.bands[0]; for (const a of level.bands) { const e = Math.hypot(Math.max(a.x0 - x, 0, x - a.x1), Math.max(a.z0 - z, 0, z - a.z1)); if (e < d) { d = e; r = a; } } return r; };
  for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) { if (!empty(i, j)) continue; const mx = rng.int(6, 9), mz = rng.int(6, 9); let i1 = i + 1, j1 = j + 1; while (i1 < cx && i1 - i < mx && empty(i1, j)) i1++; o: for (; j1 < cz && j1 - j < mz; j1++) for (let a = i; a < i1; a++) if (!empty(a, j1)) break o; for (let c = j; c < j1; c++) for (let a = i; a < i1; a++) used[c * cx + a] = 1;
    const x0 = b.x0 + i, x1 = b.x0 + i1, z0 = b.z0 + j, z1 = b.z0 + j1, a = near((x0 + x1) / 2, (z0 + z1) / 2), l = { id: 'b' + out.length, kind: rng.pick(kinds), x0, x1, z0, z1, seed: rng.int(1, 1e9), dim: .75, y: a.y || 0, band: a.id, nx: Math.max(1, Math.round((x1 - x0) / 2.6)), nz: Math.max(1, Math.round((z1 - z0) / 2.6)), hs: [], hm: [] }, top = rng.int(level.def.storeys[0], level.def.storeys[1] + 1); for (let c = 0; c < l.nz; c++) for (let e = 0; e < l.nx; e++) { const h = S.cap(x0 + e * (x1 - x0) / l.nx + .02, z0 + c * (z1 - z0) / l.nz + .02); l.hm.push(h); l.hs.push(Math.min(top, Math.floor(h / STOREY))); } out.push(l); }
  return out;
}

/** the generator sometimes lays a lot across a passage: the house steps back, the way stays free */
function clear(l, level) {
  for (const w of level.walk) { const a = Math.min(l.x1, w.x1) - Math.max(l.x0, w.x0), b = Math.min(l.z1, w.z1) - Math.max(l.z0, w.z0); if (a < .1 || b < .1) continue; l = { ...l }; const cut = [[l.x1 - w.x0, 'x1', w.x0], [w.x1 - l.x0, 'x0', w.x1], [l.z1 - w.z0, 'z1', w.z0], [w.z1 - l.z0, 'z0', w.z1]].sort((p, q) => p[0] - q[0])[0]; l[cut[1]] = cut[2]; if (l.x1 - l.x0 < .3 || l.z1 - l.z0 < .3) return null; }
  return l;
}
export function createCity() {
  return { build(level) {
    const mat = materials(); M ??= new Mesher(false); G ??= new Mesher(true); const def = level.def, th = def.theme, W = level.axis === 'W', S = survey(level); S.stacks = S.cut = 0; S.slots = new Map(); const slots = [], leaves = [], emitters = [], lotOf = new Map(level.lots.map(l => [l.id, l])), theirs = q => { const l = lotOf.get(q.lot); return !!l && FOREIGN.has(l.kind); }, setLots = [];
    const doors = level.doors.filter(q => !theirs(q)), decor = level.decor.filter(d => !((d.kind === 'shopwindow') && theirs(d))), view = { ...level, doors, decor, maxH: level.maxH }; const slot = f => slots.length > 60 ? 0 : slots.push(f) + 2;
    for (const d of decor) if (d.kind === 'shopwindow') { const l = level.lamps.find(l => l.kind === 'window' && Math.hypot(l.x - d.x - d.nx * .9, l.z - d.z - d.nz * .9) < .35); if (l) S.slots.set(d, slot(() => l.level ?? 0)); } for (const q of doors) S.slots.set(q, slot(() => .05 + (q.open || 0) * .95));
    S.leaf = (q, F, u, L) => { if (!leaves.some(e => e.q === q)) leaves.push({ q, ax: F.ax, x: F.ax === 'z' ? F.x + u - q.w / 2 : F.x - .2, z: F.ax === 'z' ? F.z - .2 : F.z - u + q.w / 2, y: (q.y || 0) + .08, h: 2.38, type: L.kind === 'medieval' ? DOORS.plank : L.kind === 'warehouse' || L.kind === 'factory' ? DOORS.works : L.kind === 'shop' ? DOORS.glass : [DOORS.green, DOORS.oak, DOORS.black][F.lot.seed % 3] }); };
    for (const r of level.outer) S.fill(r, OPEN); for (const r of level.bands) S.fill(r, OPEN); for (const r of [...level.passages, ...level.pockets, ...(level.room ? [level.room] : [])]) S.fill(r, ALLEY); for (const f of level.floors) if (f.kind === 'pit') S.fill(f, OPEN);
    const list = []; for (const l0 of level.lots) { const l = FOREIGN.has(l0.kind) ? l0 : clear(l0, level); if (!l) continue; if (l.kind === 'water' || l.kind === 'void' || l.kind === 'ship') { S.fill(l, WATER); continue; } S.fill(l, LOT, FOREIGN.has(l.kind) ? 0 : 1 + (l.y || 0)); if (!FOREIGN.has(l.kind)) list.push(l); }
    list.push(...backdrop(level, S)); setup(M, G, null, palette(def)); smoke(emitters); trades(); const all = [], looks = new Map(), seedOf = b => b.lot.seed + b.i0 * 13 + b.j0 * 131;
    for (const l of list) { setup(null, null, new RNG(l.seed)); const L = look(l, level); looks.set(l, L); for (const b of blocks(l, S)) { all.push(b); setup(null, null, new RNG(seedOf(b) + 77)); b.door = level.doors.some(q => q.x > b.x0 - .3 && q.x < b.x1 + .3 && q.z > b.z0 - .3 && q.z < b.z1 + .3); prepare(b, S, L); S.fill(b, LOT, (b.H ? b.E : b.T) + (l.y || 0)); } }
    const bins = new Map(), put = (x, z, fn, seed = 1) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); let a = bins.get(k); if (!a) bins.set(k, a = []); a.push([fn, seed]); };
    for (const b of all) put((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, () => buildBlock(b, S, looks.get(b.lot), view), seedOf(b)); for (const p of level.passages) put(p.x1, p.z1, () => { setBand(level.rows?.[p.row]?.id ?? 0); portal(p, level, S); }, p.seed);
    const group = new THREE.Group(), geos = [], mesh = (geo, ma, shadow) => { const o = new THREE.Mesh(geo, ma); o.castShadow = shadow; o.receiveShadow = shadow; o.matrixAutoUpdate = false; group.add(o); geos.push(geo); return o; }; group.name = 'city';
    for (const [k, fns] of bins) { M.reset(); G.reset(); for (const [fn, seed] of fns) { setup(null, null, new RNG(seed)); M.thin(false); M.keep = false; M.w0 = M.w1 = 255; fn(); } M.oy = G.oy = 0; if (M.n) mesh(M.finish(quadIndex), mat.solid, true).name = 'city ' + k; if (G.n) { const o = mesh(G.finish(quadIndex), mat.glow, false); o.geometry.userData.glow = true; o.name = 'glow ' + k; } }
    for (const e of leaves) { M.reset(); setup(null, null, new RNG(3)); leaf(e.q.w, e.h, e.type); const o = e.mesh = mesh(M.finish(quadIndex), mat.solid, true); o.matrixAutoUpdate = true; o.position.set(e.x, e.y, e.z); e.base = e.ax === 'x' ? Math.PI / 2 : 0; o.name = 'door leaf'; }
    for (const g of geos) g.setIndex(quadIndex(g.attributes.position.count)); smoke(null); group.userData = { survey: S }; // all geometries share one index: the final one
    const U = lampU.value, update = (dt, t) => {
      setLife(level, dt, t); U[0] = 1; U[1] = .88 + .1 * Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1) + .08 * Math.sin(t * 13.7 + Math.sin(t * 2.1) * 2); U[2] = .9 + .1 * Math.sin(t * TAU / 9); for (let i = 0; i < slots.length; i++) U[i + 3] = clamp(slots[i](), 0, 1.3);
      for (const e of leaves) e.mesh.rotation.y = e.base + (e.q.open || 0) * 1.75;
    }; void W; void th; update(0, 0);
    return { group, update, emitters, dispose() { for (const g of geos) { g.setIndex(null); g.dispose(); } geos.length = 0; group.removeFromParent(); group.clear(); } };
  } };
}
