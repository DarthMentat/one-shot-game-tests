// Battlefield builder. Level files work in DESIGN space (x,z in -110..110); the builder turns and mirrors every design into one of 8 orientations, so the same district is never flown the same way twice.
import { RNG, makeNoise, SURF, LEVELS, HALF, TAU, clamp, lerp, smooth } from '../data.js';
import { CATALOG } from '../catalog.js';
import { World, G, HG } from '../world.js';
import { Nav } from '../nav.js';

const FACE = new Set(['MIL', 'IND', 'CITY', 'TERM']);
let ID = 1; export const newId = () => ID++;
export function makeStruct(kind, x, y, z, yaw, o = {}) { const cat = CATALOG[kind]; if (!cat) throw new Error('unknown kind ' + kind); return { id: ID++, kind, variant: o.variant || 0, cat, x, y, z, yaw, pitch: 0, roll: 0, hp: cat.hp, maxHp: cat.hp, damage: 0, flash: 0, power: 1, wreck: 0, heat: 0, seed: o.seed ?? .5, alive: true, off: {}, comps: null, group: o.group || null, run: (o.seed ?? .5) * 40, open: 0, aim: 0, aimP: 0, recoil: 0, engine: 0, charge: 0, speed: 0, dist: 0, bank: 0, vy: 0, tag: o.tag || null, static: true, fields: null }; }

/** circle around 16 footprints from index i, so that far ones are skipped together; road = only road pieces */
const around = (F, i) => { const P = F.slice(i, i + 16), x = P.reduce((s, f) => s + f.x, 0) / 16, z = P.reduce((s, f) => s + f.z, 0) / 16; return { x, z, road: P.every(f => f.road), r: Math.max(...P.map(f => Math.hypot(f.x - x, f.z - z) + (f.road ? f.r : Math.hypot(f.w, f.d) / 2))) + 1e-6 }; };
export class Builder {
  constructor(index, seed) {
    this.index = index; this.def = LEVELS[index]; this.seed = seed; this.rng = new RNG(seed * 7919 + index * 104729 + 13); this.noise = makeNoise(seed * 31 + index); this.warn = [];
    this.turn = this.rng.int(0, 3); this.mir = this.rng.chance(.5) ? -1 : 1; this.hgt = new Float32Array(G * G); this.surf = new Uint8Array(G * G);
    this.roads = []; this.routes = []; this.pads = []; this.structs = []; this.units = []; this.objectives = []; this.launch = []; this.supply = []; this.lampsX = []; this.wire = []; this.fields = []; this.foot = []; this.blocks = []; this.spawnP = null; this.exit = null; this.waterY = null; this.air = { cap: 5, every: 13, mix: [['interceptor', 2], ['drone', 4], ['interceptor', 3]], first: 4 };
    const g = this; this.hAt = (x, z) => { x = clamp(x + HG, 0, G - 1.001); z = clamp(z + HG, 0, G - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, o = j * G + i, a = g.hgt[o], d = g.hgt[o + G + 1]; return u > v ? a + (g.hgt[o + 1] - a) * u + (d - g.hgt[o + 1]) * v : a + (g.hgt[o + G] - a) * v + (d - g.hgt[o + G]) * u; };
  }
  // ---- design <-> world
  T(x, z) { x *= this.mir; for (let i = 0; i < this.turn; i++) [x, z] = [z, -x]; return [x, z]; }
  inv(x, z) { for (let i = 0; i < this.turn; i++) [x, z] = [-z, x]; return [x * this.mir, z]; }
  yaw(a) { return (a * this.mir + this.turn * Math.PI / 2) % TAU; }
  /** terrain height at a design position */
  h(x, z) { return this.hAt(...this.T(x, z)); }
  // ---- terrain
  /** f(x, z, old, n) -> height, design coordinates, called for every grid point (-140..140). n = this.noise */
  height(f) { for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const [x, z] = this.inv(i - HG, j - HG), o = j * G + i; this.hgt[o] = f(x, z, this.hgt[o], this.noise); } }
  /** f(x, z, h, slope, old) -> SURF type (or undefined = leave) */
  paint(f) { for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const [x, z] = this.inv(i - HG, j - HG), o = j * G + i, a = this.hgt[o], sl = Math.max(Math.abs((this.hgt[Math.min(G * G - 1, o + 1)] ?? a) - a), Math.abs((this.hgt[Math.min(G * G - 1, o + G)] ?? a) - a)), t = f(x, z, a, sl, this.surf[o]); if (t !== undefined) this.surf[o] = t; } }
  water(y) { this.waterY = y; }
  /** level a turned rectangle. o: yaw, h (default: mean), soft (blend width), surf (SURF type painted inside), only 'up'|'down' */
  flat(x, z, w, d, o = {}) { const [X, Z] = this.T(x, z); return this._flat(X, Z, w, d, this.yaw(o.yaw || 0), o); }
  _flat(X, Z, w, d, yaw, o) {
    const c = Math.cos(yaw), s = Math.sin(yaw), soft = o.soft ?? 4, R = Math.hypot(w, d) / 2 + soft + 1; let h = o.h;
    const each = f => { for (let j = Math.max(0, Math.floor(Z - R + HG)); j <= Math.min(G - 1, Math.ceil(Z + R + HG)); j++) for (let i = Math.max(0, Math.floor(X - R + HG)); i <= Math.min(G - 1, Math.ceil(X + R + HG)); i++) { const px = i - HG - X, pz = j - HG - Z, dx = Math.abs(px * c - pz * s) - w / 2, dz = Math.abs(px * s + pz * c) - d / 2; f(j * G + i, Math.hypot(Math.max(0, dx), Math.max(0, dz)), Math.max(dx, dz)); } };
    if (h === undefined) { let n = 0; h = 0; each((q, r) => { if (r <= 0) { h += this.hgt[q]; n++; } }); h = n ? h / n : this.hAt(X, Z); }
    each((q, r) => { if (r > soft) return; const k = r <= .75 ? 1 : 1 - smooth(.75, soft, r), v = lerp(this.hgt[q], h, k); if (o.only === 'up' && v < this.hgt[q] || o.only === 'down' && v > this.hgt[q]) return; this.hgt[q] = v; }); if (o.surf !== undefined) each((q, r) => { if (r <= .5) this.surf[q] = o.surf; }); return h;
  }
  /** pts: [[x,z]..] design space. o: w, kind (asphalt dirt rail runway taxi concrete), curve (true = smooth curve), loop, level (fixed height), drape (false = do not flatten), y (deck height above the ground, for traffic on elevated links: nothing is drawn), lamps (spacing of street lamps). Returns a route for convoy()/train() */
  road(pts, o = {}) {
    const w = o.w ?? 2.6, kind = o.kind ?? 'asphalt', P = pts.map(p => this.T(p[0], p[1])), line = []; const n = P.length, seg = o.loop ? n : n - 1;
    for (let i = 0; i < seg; i++) { const a = P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n], A = !o.loop && i === 0 ? b : a, D = !o.loop && i === n - 2 ? c : d, len = Math.hypot(c[0] - b[0], c[1] - b[1]), m = Math.max(1, Math.round(len / 2)); for (let k = 0; k < m; k++) { const t = k / m; if (o.curve === false) line.push([lerp(b[0], c[0], t), lerp(b[1], c[1], t)]); else { const t2 = t * t, t3 = t2 * t, f = q => .5 * (2 * b[q] + (c[q] - A[q]) * t + (2 * A[q] - 5 * b[q] + 4 * c[q] - D[q]) * t2 + (3 * b[q] - A[q] - 3 * c[q] + D[q]) * t3); line.push([f(0), f(1)]); } } } line.push(o.loop ? line[0].slice() : P[n - 1].slice());
    let H = line.map(p => o.level ?? Math.max(this.hAt(p[0], p[1]), this.waterY !== null ? this.waterY + .5 : -99)); if (o.level === undefined) for (let k = 0; k < 6; k++) H = H.map((h, i) => (h * 2 + (H[i - 1] ?? h) + (H[i + 1] ?? h)) / 4);
    if (o.drape !== false && o.y === undefined) { const done = new Map(), R = w / 2 + 4.5; line.forEach((p, k) => { for (let j = Math.max(0, Math.floor(p[1] - R + HG)); j <= Math.min(G - 1, Math.ceil(p[1] + R + HG)); j++) for (let i = Math.max(0, Math.floor(p[0] - R + HG)); i <= Math.min(G - 1, Math.ceil(p[0] + R + HG)); i++) { const d = Math.hypot(i - HG - p[0], j - HG - p[1]), q = j * G + i, e = done.get(q); if (d < R && (!e || d < e[0])) done.set(q, [d, H[k]]); } }); for (const [q, [d, h]] of done) { this.hgt[q] = lerp(this.hgt[q], h, 1 - smooth(w / 2 + .8, R, d)); if (d < w / 2 + .3 && o.surf !== undefined) this.surf[q] = o.surf; } }
    const route = { pts: line.map((p, i) => ({ x: p[0], z: p[1], y: o.y === undefined ? null : (o.level ?? H[i]) + o.y })), loop: !!o.loop, w }; if (o.y === undefined && !o.hidden) { this.roads.push({ pts: line, w, kind, loop: !!o.loop }); for (let i = 0; i < line.length; i += 1) this.foot.push({ x: line[i][0], z: line[i][1], r: w / 2 + .2, road: 1 }); } this.routes.push(route);
    if (o.lamps) { let acc = o.lamps / 2; for (let i = 1; i < line.length; i++) { acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (acc < o.lamps) continue; acc = 0; const dx = line[i][0] - line[i - 1][0], dz = line[i][1] - line[i - 1][1], l = Math.hypot(dx, dz) || 1, side = (i & 1) * 2 - 1; this._put('streetlamp', line[i][0] + dz / l * (w / 2 + .75) * side, line[i][1] - dx / l * (w / 2 + .75) * side, Math.atan2(-dz * side, dx * side) + Math.PI / 2 + Math.PI, { soft: true, gap: .1, group: o.group }); } }
    return route;
  }
  /** concrete or metal slab with markings: also levels the ground. mark: none H lines hazard cross grid */
  pad(x, z, w, d, o = {}) { const h = this.flat(x, z, w + 1, d + 1, { yaw: o.yaw, h: o.h, soft: o.soft ?? 3.5, surf: o.surf ?? SURF.concrete }), [X, Z] = this.T(x, z); this.pads.push({ x: X, z: Z, yaw: this.yaw(o.yaw || 0), w, d, kind: o.kind || 'concrete', mark: o.mark || 'none' }); return h; }
  // ---- things
  /** place a structure (or an emplacement: flak, laser, sam, bastion). o: yaw, variant, group (power group), y (absolute), dy, soft (true = quietly skip when the place is taken), face (false = keep the yaw as given; otherwise buildings turn their front to the camera), flat (false = no levelling), tag */
  put(kind, x, z, o = {}) { const [X, Z] = this.T(x, z); return this._put(kind, X, Z, this.yaw(o.yaw || 0), o); }
  _put(kind, X, Z, yaw, o = {}) {
    const cat = CATALOG[kind]; if (!cat) throw new Error('unknown kind ' + kind); if (FACE.has(cat.group) && !cat.link && o.face !== false && kind !== 'wall' && kind !== 'barricade' && kind !== 'blastwall' && kind !== 'streetlamp') { if (Math.sin(yaw) + Math.cos(yaw) < -.01) yaw += Math.PI; }
    const nx = cat.hulls.length, r = Math.min(cat.w, cat.d) / 2; if (o.soft || o.check) { const rr = o.gap ?? .4, bad = this.taken(X, Z, cat, yaw, rr); if (bad) { if (o.soft) return null; } }
    if (this.taken(X, Z, cat, yaw, -.35, true) && !o.soft && !cat.link && !o.over) this.warn.push(`${kind} overlaps at ${X.toFixed(1)},${Z.toFixed(1)}`);
    let y = o.y; if (y === undefined) { if (cat.rock || !nx || cat.w * cat.d < 7 || o.flat === false) { const c = Math.cos(yaw), s = Math.sin(yaw), a = cat.w * .36, b = cat.d * .36; y = 99; for (const [p, q] of [[0, 0], [a, b], [-a, b], [a, -b], [-a, -b]]) y = Math.min(y, this.hAt(X + p * c + q * s, Z - p * s + q * c)); if (cat.rock) y -= .15; } else y = this._flat(X, Z, cat.w + .6, cat.d + .6, yaw, { soft: 2.5, h: o.h }); } y += o.dy || 0;
    this.foot.push({ x: X, z: Z, r, w: cat.w, d: cat.d, c: Math.cos(yaw), s: Math.sin(yaw), y0: y, over: o.over }); const seed = this.rng.next();
    if (cat.group === 'TURRETS' || kind === 'searchlight') { const u = { kind, x: X, y, z: Z, yaw, group: o.group || null, seed, tag: o.tag, static: true }; this.units.push(u); return u; }
    const s = makeStruct(kind, X, y, Z, yaw, { ...o, seed }); this.structs.push(s); if (kind === 'resupply') this.supply.push(s); return s;
  }
  taken(X, Z, cat, yaw, gap = .4, hard = false) { const c = Math.cos(yaw), s = Math.sin(yaw), hw = cat.w / 2, hd = cat.d / 2, own = Math.sqrt(hw * hw + hd * hd) + gap; const F = this.foot; for (let i = 0; i < F.length; i++) { if (i % 16 === 0 && i + 16 <= F.length) { const k = this.blocks[i >> 4] || (this.blocks[i >> 4] = around(F, i)), m = own + k.r, p = k.x - X, q = k.z - Z; if (k.road && hard || p * p + q * q > m * m) { i += 15; continue; } } const f = F[i]; if (hard && f.road) continue; const dx = f.x - X, dz = f.z - Z, R = own + (f.road ? f.r : f.R ?? (f.R = Math.sqrt(f.w * f.w + f.d * f.d) / 2)); if (dx * dx + dz * dz > R * R) continue; if (f.road) { const a = Math.max(0, Math.abs(dx * c - dz * s) - hw), b = Math.max(0, Math.abs(dx * s + dz * c) - hd); if (Math.hypot(a, b) < f.r + gap) return f; continue; } if (f.over) continue;
      let sep = false; for (const [ax, az] of [[c, -s], [s, c], [f.c, -f.s], [f.s, f.c]]) { const d = Math.abs(dx * ax + dz * az), ra = hw * Math.abs(c * ax - s * az) + hd * Math.abs(s * ax + c * az), rb = f.w / 2 * Math.abs(f.c * ax - f.s * az) + f.d / 2 * Math.abs(f.s * ax + f.c * az); if (d > ra + rb + gap) { sep = true; break; } } if (!sep) return f; } return null; }
  /** row of links (bridge, bridgespan, elrail, viaduct, conduit) between two points. o: y = height of the ground level of the links (default: terrain), kinds = pattern e.g. ['bridge','bridgespan'] ; returns the structs */
  link(kind, ax, az, bx, bz, o = {}) { const L = CATALOG[kind].link || 8, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / L)), yaw = Math.atan2(bx - ax, bz - az), out = []; for (let i = 0; i < n; i++) { const t = (i + .5) * L / len, k = o.kinds ? o.kinds[i % o.kinds.length] : kind, x = ax + (bx - ax) * t, z = az + (bz - az) * t; out.push(this.put(k, x, z, { yaw, y: o.y, flat: false, group: o.group, over: true, variant: o.variant })); } return out; }
  /** try n times to drop small things. kinds: list; o.where(x,z,h,slope) -> bool, o.gap, o.group, o.variants (number), o.area [x0,z0,x1,z1], o.inside (false = the playable square only) */
  scatter(kinds, n, o = {}) { let c = 0; const A = o.area || [-136, -136, 136, 136]; for (let i = 0; i < n * 6 && c < n; i++) { const x = this.rng.range(A[0], A[2]), z = this.rng.range(A[1], A[3]), h = this.h(x, z), sl = Math.max(Math.abs(this.h(x + 1, z) - h), Math.abs(this.h(x, z + 1) - h)); if (this.waterY !== null && h < this.waterY + .1 && !o.wet) continue; if (o.where && !o.where(x, z, h, sl)) continue; if (this.put(this.rng.pick(kinds), x, z, { yaw: this.rng.range(0, TAU), soft: true, face: false, gap: o.gap ?? .5, group: o.group, variant: o.variants ? this.rng.int(0, o.variants - 1) : 0, flat: false, y: o.y })) c++; } return c; }
  /** a vehicle, ship or aircraft. o: yaw, route (from road()/lane()), at (0..1 position on the route), speed (factor), role ('patrol','guard','park','transport'), variant, group, y, radius (patrol circle), tag */
  unit(kind, x, z, o = {}) { if (!CATALOG[kind]) throw new Error('unknown kind ' + kind); const [X, Z] = this.T(x, z), u = { kind, x: X, y: o.y, z: Z, yaw: this.yaw(o.yaw || 0), route: o.route, at: o.at, speed: o.speed, role: o.role || 'guard', variant: o.variant || 0, group: o.group || null, radius: o.radius, tag: o.tag, seed: this.rng.next(), ping: o.ping }; this.units.push(u); return u; }
  /** several vehicles nose to tail on a route: kinds list, o.at (start 0..1), o.gap (units), o.speed, o.ping (turn round at the end instead of leaving), o.tag. Returns the units */
  convoy(kinds, route, o = {}) { let len = 0; for (let i = 1; i < route.pts.length; i++) len += Math.hypot(route.pts[i].x - route.pts[i - 1].x, route.pts[i].z - route.pts[i - 1].z); const list = []; let at = (o.at ?? .5) * len; for (const k of kinds) { const [kind, variant] = Array.isArray(k) ? k : [k, 0]; const u = { kind, x: 0, z: 0, y: undefined, yaw: 0, route, at: clamp(at / len, 0, 1), speed: o.speed, role: 'convoy', variant, group: null, tag: o.tag, seed: this.rng.next(), ping: o.ping ?? !route.loop, lead: list.length ? list[0] : null }; this.units.push(u); list.push(u); at -= (o.gap ?? 1.2) + CATALOG[kind].d; } return list; }
  /** a train: cars = variants (0 locomotive, 1 cargo, 2 tank car, 3 gun car), leaves the map and comes back. o.y = rail height above the route */
  train(route, cars = [0, 1, 2, 1, 3], o = {}) { return this.convoy(cars.map(v => ['train', v]), route, { gap: .25, at: o.at ?? .4, speed: o.speed, ping: false, ...o }); }
  /** water lane for ships: like road() but nothing is built */
  lane(pts, o = {}) { return this.road(pts, { ...o, hidden: true, drape: false }); }
  /** shield dome over everything within r of a point; alive as long as one of gens (structs) works */
  field(x, z, r, gens, o = {}) { const [X, Z] = this.T(x, z), f = { id: newId(), x: X, y: o.y ?? this.hAt(X, Z), z: Z, r, gens, k: 1, hitT: 9, hx: 0, hy: 0, hz: 0 }; this.fields.push(f); return f; }
  /** o: id, label ('DESTROY THE RADAR ARRAYS'), short ('RADAR ARRAYS'), targets (structs / units returned by put, unit, convoy; or { of: unit, comp: 'radar' }), after ([ids] locked until those are done), effect: 'radar' | 'power' | 'field' | 'command' | 'launch' (list allowed), groups (power groups that go dark), boss: { kind, x, z } spawned when unlocked, optional */
  objective(o) { if (o.boss) { const [x, z] = this.T(o.boss.x, o.boss.z), f = o.boss.from && this.T(...o.boss.from); o.boss = { ...o.boss, x, z, yaw: this.yaw(o.boss.yaw || 0), from: f && { x: f[0], z: f[1] } }; } this.objectives.push(o); return o; }
  /** where new aircraft may start: o.y height, o.door (struct that opens). far: outside the map */
  gate(x, z, yaw = 0, o = {}) { const [X, Z] = this.T(x, z); this.launch.push({ x: X, z: Z, y: o.y ?? this.hAt(X, Z) + .8, yaw: this.yaw(yaw), door: o.door || null, kind: o.kind || 'air', route: o.route || null, unit: o.unit || null }); }
  spawn(x, z, yaw = 0) { const [X, Z] = this.T(x, z); this.spawnP = { x: X, z: Z, yaw: this.yaw(yaw) }; }
  /** kind: 'ship' (friendly transport sails in and is landed on), 'pad' (friendly airstrip / pad), 'tanker' (friendly giant aircraft), 'pass' (fly through and away), 'dawn' (final escape). o.from [x,z] where the ship / tanker comes from */
  extract(kind, x, z, yaw = 0, o = {}) { const [X, Z] = this.T(x, z), f = o.from && this.T(...o.from); this.exit = { kind, x: X, z: Z, yaw: this.yaw(yaw), y: o.y ?? 3, from: f && { x: f[0], z: f[1] }, struct: o.struct || null, r: o.r ?? 5 }; }
  lamp(x, y, z, kind, group = null) { const [X, Z] = this.T(x, z); this.lampsX.push({ x: X, y: this.hAt(X, Z) + y, z: Z, kind, group }); }
  /** wires sagging from pylon to pylon (put('pylon') structs) */
  wires(list) { this.wire.push(list.filter(Boolean)); }

  finish(check = true) {
    const L = { index: this.index, def: this.def, seed: this.seed, noise: this.noise, hgt: this.hgt, surf: this.surf, waterY: this.waterY, h: this.hAt, roads: this.roads, routes: this.routes, pads: this.pads, marks: [], structs: this.structs, units: this.units, objectives: this.objectives, spawn: this.spawnP, extraction: this.exit, launch: this.launch, supply: this.supply, fields: this.fields, wires: this.wire, air: this.air, turn: this.turn, mir: this.mir, warn: this.warn, lamps: [], problems: [] };
    for (const s of this.structs) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); for (const l of s.cat.lamps) L.lamps.push({ x: s.x + l[0] * c + l[2] * n, y: s.y + l[1], z: s.z - l[0] * n + l[2] * c, kind: l[3], on: 1, seed: s.seed * 100, h: s.y + l[1] - this.hAt(s.x, s.z), e: s }); }
    for (const l of this.lampsX) L.lamps.push({ ...l, on: 1, seed: l.x * 3.1, h: 3 });
    const w = L.world = new World(L); for (const s of this.structs) if (s.cat.hulls.length) w.put(s); for (const u of this.units) if (u.static) w.put({ ...u, cat: CATALOG[u.kind], ghost: true }); const nav = L.nav = new Nav(w); for (const e of [...w.boxes.keys()]) if (e.ghost) w.take(e);
    if (!L.spawn || !L.extraction) L.problems.push('spawn/extraction missing');
    if (check && L.spawn) { const s = L.spawn, y = w.ground(s.x, s.z) + 4; const test = (x, z, what) => { const p = nav.path(s.x, y, s.z, x, w.ground(x, z) + 4, z, .3); if (!p) { L.problems.push('no way to ' + what); return; } const e = p[p.length - 1]; if (Math.hypot(e.x - x, e.z - z) > 9) L.problems.push(what + ' only reachable to ' + Math.hypot(e.x - x, e.z - z).toFixed(1)); if (Math.max(Math.abs(x), Math.abs(z)) > 104) L.problems.push(what + ' too close to the border'); };
      for (const o of L.objectives) for (const t of o.targets || []) { const e = t.of || t; if (e.route) { const q = e.route.pts[Math.floor(e.route.pts.length * (e.at ?? .5))] || e.route.pts[0]; test(q.x, q.z, o.id); } else test(e.x, e.z, o.id); } if (L.extraction) test(L.extraction.x, L.extraction.z, 'extraction'); for (const s of L.supply) test(s.x, s.z, 'resupply'); }
    return L;
  }
}
/** builds a valid battlefield: tries other seeds when a layout has a problem */
export function buildLevel(index, seed, designs, strict = false) { let L; for (let k = 0; k < 6; k++) { const B = new Builder(index, seed + k * 1009); designs[index](B); L = B.finish(); if (!L.problems.length || strict) return L; } return L; }
export { SURF, HALF, TAU, clamp, lerp, smooth };
