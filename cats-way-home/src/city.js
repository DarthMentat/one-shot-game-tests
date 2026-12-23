// The architecture: createCity().build(level) -> { group, update(dt, t, sim), dispose() }. Kit and texture atlas in city_kit.js, parts in city_parts.js, buildings in city_build.js, set pieces in city_scenes.js.
import { THREE, RNG, TAU, STOREY, clamp } from './shared.js'; import { Mesher, materials, quadIndex, lampU } from './city_kit.js'; import { setup, line } from './city_parts.js';
import { survey, blocks, palette, look, buildBlock, marks, OPEN, ALLEY, KITCHEN, WATER, LOT } from './city_build.js'; import { ship, railway, mouth, kitchen, leaf } from './city_scenes.js';
const CH = 15; let M = null, G = null;

/** makes lots for the ground that the generator leaves empty, so that the city goes on in the dark */
function backdrop(level, S) {
  const { b, nx, nz } = S, W = level.axis === 'W', out = [], q = 2, cx = nx / q | 0, cz = nz / q | 0, used = new Uint8Array(cx * cz), wet = level.def.theme === 'docks' ? (W ? level.bands[0].x0 : level.bands[0].z0) : 1e9, kinds = Object.keys(level.def.lots), rng = new RNG(level.seed * 31 + 5);
  const empty = (i, j) => { if (used[j * cx + i]) return false; const x = b.x0 + i, z = b.z0 + j; if ((W ? x : z) > wet - 1) return false; for (let c = 0; c < q; c++) for (let a = 0; a < q; a++) if (S.code[(j * q + c) * nx + i * q + a]) return false; return true; };
  for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) { if (!empty(i, j)) continue; const mx = rng.int(6, 9), mz = rng.int(6, 9); let i1 = i + 1, j1 = j + 1; while (i1 < cx && i1 - i < mx && empty(i1, j)) i1++; o: for (; j1 < cz && j1 - j < mz; j1++) for (let a = i; a < i1; a++) if (!empty(a, j1)) break o; for (let c = j; c < j1; c++) for (let a = i; a < i1; a++) used[c * cx + a] = 1;
    let x0 = b.x0 + i, x1 = b.x0 + i1, z0 = b.z0 + j, z1 = b.z0 + j1; const grow = (x, z) => { const n = S.at(x, z); return n >= 0 && S.code[n] > 0; }; void grow; if (x1 - x0 < 1 || z1 - z0 < 1) continue; const l = { id: 'b' + out.length, kind: rng.pick(kinds), x0, x1, z0, z1, seed: rng.int(1, 1e9), dim: .6, nx: Math.max(1, Math.round((x1 - x0) / 2.6)), nz: Math.max(1, Math.round((z1 - z0) / 2.6)), hs: [], hm: [] }, top = rng.int(level.def.storeys[0] + 1, level.def.storeys[1] + 1); for (let c = 0; c < l.nz; c++) for (let a = 0; a < l.nx; a++) { const h = S.cap(x0 + a * (x1 - x0) / l.nx + .02, z0 + c * (z1 - z0) / l.nz + .02); l.hm.push(h); l.hs.push(Math.min(top, Math.floor(h / STOREY))); } out.push(l); }
  return out;
}

export function createCity() {
  return { build(level) {
    const mat = materials(); M ??= new Mesher(false); G ??= new Mesher(true); const def = level.def, th = def.theme, W = level.axis === 'W', S = survey(level); S.stacks = S.cut = 0; S.slots = new Map(); const slots = [];
    const slot = l => { if (!l) return 0; let i = slots.indexOf(l); if (i < 0) { if (slots.length > 90) return 0; i = slots.push(l) - 1; } return i + 3; };
    for (const d of level.decor) if (d.kind === 'shopwindow') S.slots.set(d, slot(level.lamps.find(l => l.kind === 'window' && Math.hypot(l.x - d.x - d.nx * .9, l.z - d.z - d.nz * .9) < .35)));
    S.stoops = level.props.filter(p => p.kind === 'stoop').map(p => { const fx = Math.sin(p.rot), fz = Math.cos(p.rot); return { fx, fz, bx: p.x - fx * p.d / 2, bz: p.z - fz * p.d / 2 }; });
    for (const r of level.outer) S.fill(r, OPEN); for (const r of level.bands) S.fill(r, OPEN); for (const r of [...level.passages, ...level.pockets]) S.fill(r, ALLEY); if (level.exitRoad) S.fill(level.exitRoad, ALLEY);
    const stable = level.bands.find(b => b.kind === 'stable'), touch = (l, b) => b && l.x0 < b.x1 + .3 && l.x1 > b.x0 - .3 && l.z0 < b.z1 + .3 && l.z1 > b.z0 - .3, list = []; for (const l of level.lots) { if (l.kind === 'water' || l.kind === 'ship') { S.fill(l, WATER); continue; } l.stable = touch(l, stable); S.fill(l, LOT, 1); list.push(l); } if (level.home) S.fill(level.home.rect, KITCHEN);
    list.push(...backdrop(level, S)); const all = []; for (const l of list) for (const b of blocks(l, S)) { all.push(b); S.fill(b, LOT, b.T); }
    const bins = new Map(), put = (x, z, fn, seed = 1) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); let a = bins.get(k); if (!a) bins.set(k, a = []); a.push([fn, seed]); }, looks = new Map(); setup(M, G, null, palette(def)); const smoke = []; marks(smoke);
    for (const b of all) put((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, () => { let L = looks.get(b.lot); if (!L) { setup(null, null, new RNG(b.lot.seed)); looks.set(b.lot, L = look(b.lot, level)); setup(null, null, new RNG(b.lot.seed + b.i0 * 13 + b.j0 * 131)); } buildBlock(b, S, L, level); }, b.lot.seed + b.i0 * 13 + b.j0 * 131);
    for (const l of level.lots) if (l.kind === 'ship') put((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, () => ship(l, level.axis), l.seed);
    for (const b of level.bands) if (b.kind === 'crossing') railway(level, b, put); for (const p of level.passages) put(p.x1, p.z1, () => mouth(p, level, th, S), p.seed);
    for (const d of level.decor) if (d.kind === 'laundry') put((d.x + d.x2) / 2, (d.z + d.z2) / 2, () => line(d.x, d.y, d.z, d.x2, d.y, d.z2, .22), d.seed);
    let door = null; const group = new THREE.Group(), geos = [], mesh = (geo, ma, shadow) => { const o = new THREE.Mesh(geo, ma); o.castShadow = shadow; o.receiveShadow = shadow; o.matrixAutoUpdate = false; group.add(o); geos.push(geo); return o; };
    if (level.home) { const h = level.home, r = h.rect; S.homeSlot = slot(level.lamps.find(l => l.kind === 'window' && Math.hypot(l.x - h.door.x, l.z - h.door.z) < 1.4)); put((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, () => kitchen(level, S), level.seed + 9); }
    for (const [k, fns] of bins) { M.reset(); G.reset(); for (const [fn, seed] of fns) { setup(null, null, new RNG(seed)); M.thin(false); M.keep = false; M.w0 = M.w1 = 255; fn(); } if (M.n) mesh(M.finish(quadIndex), mat.solid, true).name = 'city ' + k; if (G.n) { const o = mesh(G.finish(quadIndex), mat.glow, false); o.geometry.userData.glow = true; o.name = 'glow ' + k; } }
    if (level.home) { const h = level.home, w = h.door.w; M.reset(); setup(null, null, new RNG(3)); leaf(w); door = mesh(M.finish(quadIndex), mat.solid, true); door.matrixAutoUpdate = true; W ? door.position.set(h.rect.x1 - .16, 0, h.door.z + w / 2) : door.position.set(h.door.x - w / 2, 0, h.rect.z1 - .16); door.userData.base = W ? Math.PI / 2 : 0; door.name = 'kitchen door'; }
    // big shared index: all geometries must use the final one
    for (const g of geos) g.setIndex(quadIndex(g.attributes.position.count)); marks(null); group.userData = { smoke, survey: S };
    const U = lampU.value;
    return { group, update(dt, t) {
      U[0] = 1; U[1] = .88 + .1 * Math.sin(t * 7.1) * Math.sin(t * 3.3 + 1) + .08 * Math.sin(t * 13.7 + Math.sin(t * 2.1) * 2); U[2] = .9 + .1 * Math.sin(t * TAU / 9); for (let i = 0; i < slots.length; i++) U[i + 3] = clamp(slots[i].level ?? 1, 0, 1.3);
      if (door) door.rotation.y = door.userData.base + (level.home.door.open || 0) * 1.75;
    }, dispose() { for (const g of geos) { g.setIndex(null); g.dispose(); } geos.length = 0; group.removeFromParent(); group.clear(); } };
  } };
}
