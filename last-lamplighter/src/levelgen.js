// Seeded city generator (pure). A district is a stack of strips ("bands") running along x and crossed from south (+z) to north (-z); rows of buildings lie between them, pierced by
// passages. Every district follows a script of connected restoration work with random details, and is only accepted after solve() has played it through. Half the seeds are mirrored (x <-> z).
import { RNG, LEVELS, PROPS, SLOPE, STOREY, WORK, LAMPS, MAN, clamp } from './data.js';
import { Nav } from './nav.js'; import { LightField } from './light.js';

const over = (a, b, g = 0) => a.x0 < b.x1 + g && a.x1 > b.x0 - g && a.z0 < b.z1 + g && a.z1 > b.z0 - g;
const H = Math.PI / 2, FAR = 24, mid = (a, b) => (a + b) / 2, R = (x0, x1, z0, z1, o) => ({ x0, x1, z0, z1, ...o });
const DEPTH = { pier: 15.5, yard: 16, street: 16.4, works: 18, court: 15, lane: 13.5, square: 17.5, arcade: 14.5, market: 17, garden: 17.5, pond: 18.5, railyard: 18, station: 18.5, terrace: 15.5, summit: 19 }, SW = 4.1;
const GROUND = { pier: 'planks', yard: 'cobble', street: 'paving', works: 'iron', court: 'cobble', lane: 'cobble', square: 'flags', arcade: 'tiles', market: 'cobble', garden: 'garden', pond: 'garden', railyard: 'gravel', station: 'flags', terrace: 'flags', summit: 'flags' };
export const HOLLOW_T = .32; // light in which a Hollow cannot stay
// clutter along the walls (BACK) and in the open (OPEN)
const BACK = { docks: ['crates', 'barrels', 'sacks', 'rope', 'nets', 'crate', 'barrel', 'baskets'], foundry: ['ingots', 'barrels', 'coal', 'crate', 'sacks', 'machine', 'ashcan'], oldtown: ['barrel', 'crate', 'headstones', 'ashcan', 'bench', 'rubble', 'barrels'], market: ['crates', 'baskets', 'sacks', 'barrels', 'newsstand', 'planter', 'crate'], gardens: ['urn', 'bench', 'planter', 'urn', 'hedge'], railway: ['luggage', 'mailbags', 'bench', 'crates', 'luggage', 'ashcan', 'kiosk'], observatory: ['urn', 'bookpile', 'crate', 'globe', 'bench', 'urn'] };
const OPEN = { pier: ['crates', 'barrels', 'crane', 'handcart', 'anchor', 'rope', 'nets', 'sacks'], yard_docks: ['wagon', 'crates', 'handcart', 'barrels', 'coal', 'crane', 'crates'], yard_foundry: ['coal', 'ingots', 'wagon', 'machine', 'handcart', 'coal', 'barrels'], works: ['ingots', 'machine', 'barrels', 'handcart', 'coal'], court: ['well', 'handcart', 'tree', 'barrels', 'rubble', 'tomb'], lane: ['handcart', 'barrels', 'rubble', 'crate'], square: ['well', 'statue', 'handcart', 'bench', 'tree', 'rubble', 'tomb'], arcade: ['stall', 'planter', 'stall', 'baskets', 'stall', 'kiosk'], market: ['stall', 'stall', 'pushcart', 'stall', 'baskets', 'handcart', 'crates'], garden: ['hedge', 'hedge', 'tree', 'statue', 'hedge', 'urn', 'tree', 'bench', 'hedge'], pond: ['hedge', 'tree', 'bench', 'urn', 'hedge', 'tree'], railyard: ['boxcar', 'coal', 'trolley', 'crates', 'barrels'], station: ['trolley', 'luggage', 'bench', 'column', 'luggage', 'mailbags', 'column', 'kiosk'], terrace: ['globe', 'urn', 'bench', 'statue', 'hedge', 'column', 'crates', 'column'], summit: ['globe', 'column', 'urn', 'column', 'bookpile', 'column'] };
const FOLK = { docks: ['docker', 'sailor', 'fishwife', 'docker', 'worker'], foundry: ['worker', 'foreman', 'worker', 'teamster', 'woman'], oldtown: ['oldman', 'woman', 'child', 'worker', 'lady'], market: ['grocer', 'baker', 'lady', 'butcher', 'woman', 'gent'], gardens: ['gardener', 'nurse', 'lady', 'gent', 'child'], railway: ['police', 'lady', 'gent', 'worker', 'newsboy', 'woman'], observatory: ['gent', 'footman', 'gent', 'maid', 'oldman'] };
const LAMP = { docks: ['oil', 'gas', 'oil'], foundry: ['industrial', 'gas', 'industrial'], oldtown: ['fire', 'gas', 'gas'], market: ['gas', 'gas', 'gas'], gardens: ['garden', 'garden', 'garden'], railway: ['gas', 'industrial', 'gas'], observatory: ['garden', 'gas', 'gas'] };
const POST = { oil: 'oilpost', gas: 'gaspost', industrial: 'industrial', garden: 'gardenlamp', arc: 'arclamp', fire: 'fire', swivel: 'swivel' };

export const rejects = {};
const why = r => { rejects[r] = (rejects[r] || 0) + 1; return null; };
export function generateLevel(index, seed) { for (let t = 0; t < 400; t++) { const L = build(index, (seed + t * 7919) >>> 0); if (L) { L.tries = t + 1; return L; } } throw new Error('district generation failed ' + index + '/' + seed); }

/** world-space boxes of a prop */
export function propBoxes(p) { const P = PROPS[p.kind], b = P.sized ? [[0, 0, p.w, p.d, 0, p.h]] : P.boxes, s = Math.round(Math.sin(p.rot)), c = Math.round(Math.cos(p.rot)), q = s !== 0; return b.map(([x, z, w, d, y0, y1]) => { const X = p.x + x * c + z * s, Z = p.z - x * s + z * c, hw = (q ? d : w) / 2, hd = (q ? w : d) / 2; return { x0: X - hw, x1: X + hw, z0: Z - hd, z1: Z + hd, y0: y0 + p.y, y1: y1 + p.y, prop: p, opaque: !!P.opaque, on: true, dyn: p.kind === 'gate' }; }); }
const bboxOf = (P, x, z, rot) => { const q = Math.round(rot / H) & 1, w = q ? P.d : P.w, d = q ? P.w : P.d; return R(x - w / 2, x + w / 2, z - d / 2, z + d / 2); };

function build(index, seed) {
  const rng = new RNG(seed), def = LEVELS[index], th = def.theme, W = rng.range(29, 33), n = def.bands.length;
  const L = { index, seed, def, W, bands: [], rows: [], passages: [], pockets: [], outer: [], floors: [], decks: [], walk: [], lots: [], props: [], decor: [], lamps: [], things: [], pipes: [], hazards: [], hollows: [], watchers: [], packs: [], people: [], doors: [], cats: [], pigeons: [], traffic: [], tracks: [], solids: [], items: [], start: null, back: null, exit: null, room: null, finale: null };
  let nid = 1; const id = () => nid++;

  // ---- strips and rows --------------------------------------------------------------------------------------------
  const climbs = { oldtown: [rng.int(0, 1)], observatory: [0, 1], gardens: rng.chance(.5) ? [rng.int(0, 1)] : [] }[th] || []; let z = 0, y = 0;
  def.bands.forEach((kind, k) => {
    const d = DEPTH[kind] * rng.range(.97, 1.04), st = kind === 'street', wide = st || ['railyard', 'station', 'summit', 'pond'].includes(kind), a0 = wide ? 0 : rng.range(0, 2.5), a1 = wide ? W : W - rng.range(0, 2.5);
    const b = R(a0, a1, z - d, z, { id: k, kind, street: st, y, seed: rng.int(1, 1e9), ground: GROUND[kind], roads: [], mouths: [], lamps: [], life: 0, lit: 0 }); L.bands.push(b); L.walk.push(b); z -= d;
    if (st) { const r = R(-FAR, W + FAR, b.z0 + SW, b.z1 - SW, { y: y - .12, kind: 'road', band: k }); b.roads.push(r); L.floors.push(r); }
    if (kind === 'railyard') for (const f of [.27, .52, .77]) L.tracks.push({ x0: -FAR, x1: W + FAR, z: b.z0 + d * f, y, band: k, flush: true });
    if (wide && kind !== 'pond' && kind !== 'summit') for (const [o0, o1] of [[-FAR, 0], [W, W + FAR]]) L.outer.push(R(o0, o1, b.z0, b.z1, { y, band: k }));
    if (k < n - 1) { const g = rng.range(7.6, 8.4), y1 = y + (climbs.includes(k) ? 1.32 : 0); L.rows.push({ id: k, x0: -FAR, x1: W + FAR, z0: z - g, z1: z, y0: y, y1 }); z -= g; y = y1; }
  });
  const last = L.bands[n - 1], first = L.bands[0], end = index === 6, FD = end ? 9 : 10.4, north = { id: n - 1, x0: -FAR, x1: W + FAR, z0: last.z0 - FD, z1: last.z0, y0: y, y1: y, final: true }; L.rows.push(north);

  // ---- placing things ---------------------------------------------------------------------------------------------
  const keep = [], pitsOf = b => L.floors.filter(f => f.kind === 'pit' && over(f, b));
  const hBase = (x, z) => { for (const w of L.walk) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) return w.ramp ? w.y : w.y; return 0; };
  const add = (kind, x, z, rot = 0, o = {}) => { const P = PROPS[kind], p = { id: id(), kind, x, z, y: hBase(x, z), rot, w: P.w, d: P.d, h: P.h, variant: rng.int(0, 2), seed: rng.int(1, 1e9), band: null, ...o }; p.bb = bboxOf(p, x, z, rot); L.props.push(p); return p; };
  const fits = (r, bb, g, wall) => {
    if (bb.x0 < r.x0 - .01 || bb.x1 > r.x1 + .01 || bb.z0 < r.z0 - .01 || bb.z1 > r.z1 + .01) return false; if (keep.some(k => over(bb, k)) || L.props.some(p => over(bb, p.bb, g))) return false; for (const f of L.floors) if (over(bb, f, f.kind === 'pit' ? 1.15 : .15)) return false;
    if (!wall) for (const e of [bb.x0 - r.x0, r.x1 - bb.x1, bb.z0 - r.z0, r.z1 - bb.z1]) if (e > .1 && e < 1.15) return false; return true;
  };
  /** finds room for a prop in band b. zone: N, W (back against that wall) | mid | kerb. want(x,z) -> score, smaller is better */
  const find = (b, kind, zone = 'mid', o = {}) => {
    const P = PROPS[kind]; let best = null; for (let t = 0; t < (o.tries || 90); t++) {
      const zn = Array.isArray(zone) ? rng.pick(zone) : zone, rot = zn === 'W' ? H : zn === 'mid' && o.turn !== false && rng.chance(.4) ? H : 0, q = rot ? [P.d, P.w] : [P.w, P.d]; let x = rng.range(b.x0 + q[0] / 2 + .02, b.x1 - q[0] / 2 - .02), z = rng.range(b.z0 + q[1] / 2 + 1.2, b.z1 - q[1] / 2 - 1.2);
      if (zn === 'N') z = b.z0 + q[1] / 2 + .03; else if (zn === 'W') x = b.x0 + q[0] / 2 + .03; else if (zn === 'kerb') z = rng.chance(o.north ?? .6) ? b.z0 + SW - .75 : b.z1 - SW + .75; else if (b.street) continue;
      const bb = bboxOf(P, x, z, rot); if (!fits(b, bb, o.gap ?? 1.15, zn !== 'mid')) continue; let front = null; if (o.front) { const c = Math.cos(rot), s = Math.sin(rot), f = (P.d / 2 + .75); front = R(x + s * f - .85, x + s * f + .85, z + c * f - .85, z + c * f + .85); if (front.x1 > b.x1 || front.z1 > b.z1 - .3 || L.props.some(p => over(front, p.bb)) || L.floors.some(f => over(front, f) && f.kind === 'pit')) continue; }
      const s = o.want ? o.want(x, z) : 0; if (!best || s < best.s) best = { x, z, rot, s, front }; if (!o.want) break;
    } return best;
  };
  const put = (b, kind, zone, o = {}) => { const s = find(b, kind, zone, o); if (!s) return null; if (s.front) keep.push(s.front); return add(kind, s.x, s.z, s.rot, { band: b.id, ...(o.p || {}) }); };
  /** something to be done at a prop */
  const thing = (kind, p, o = {}) => { const s = Math.sin(p.rot), c = Math.cos(p.rot), f = p.d / 2 + (o.stand ?? .72), t = { id: id(), kind, sub: p.kind, prop: p.id, x: p.x, z: p.z, y: p.y, use: { x: p.x + s * f, z: p.z + c * f, face: p.rot + Math.PI }, needs: [], done: false, run: 0, band: p.band, text: '', ...WORK[kind], ...o }; p.thing = t.id; L.things.push(t); return t; };
  const item = (kind, x, z, b, o = {}) => { const t = { id: id(), kind, sub: kind, prop: null, x, z, y: b.y, use: { x, z, face: null }, needs: [], done: false, run: 0, band: b.id, text: '', ...WORK[kind], ...o }; L.things.push(t); return t; };
  let failed = null; const must = (v, r) => { if (!v) failed ||= r; return v; };
  const light = o => { const l = { id: id(), flicker: .12, seed: rng.range(0, 99), shadow: false, on: 0, level: 0, color: def.lamp, band: null, power: .5, range: 7, intensity: 12, ...o }; L.lamps.push(l); return l; };
  const lampAt = (b, kind, p, o = {}) => { const K = LAMPS[kind], t = thing('lamp', p, { stand: .95, lampKind: kind, ...o }), l = light({ kind, x: p.x, z: p.z, y: p.y + K.y, power: K.power, range: K.range, intensity: K.I, shadow: true, thing: t.id, band: b.id, flicker: kind === 'fire' ? .8 : .12, prop: p.id, ...(kind === 'arc' ? { color: 0xffe2b8 } : {}) }); t.lamp = l.id; if (!o.auto) b.lamps.push(t.id); return t; };
  /** n lamps spread over a band; returns their things from west to east */
  const lamps = (b, n, kind = LAMP[th][b.id]) => { const out = [], off = rng.chance(.5) ? 1 : 0; for (let i = 0; i < n; i++) { const wx = b.x0 + (b.x1 - b.x0) * ((i + .5) / n) + rng.range(-1.6, 1.6), d = b.z1 - b.z0, wz = b.z0 + d * ((i + off) % 2 ? rng.range(.24, .36) : rng.range(.62, .76)); const p = put(b, POST[kind], b.street ? 'kerb' : 'mid', { turn: false, front: true, gap: 1.2, north: (i + off) % 2 ? 1 : 0, want: (x, z) => Math.hypot(x - wx, (z - wz) * (b.street ? .2 : 1)) }); if (must(p, 'lamp')) out.push(lampAt(b, kind, p)); } return out; };
  const pts = (...a) => a, port = t => [t.x, t.y + .06, t.z];
  /** a visible line from a to b: along x, then along z (or the other way round) */
  const line = (net, a, b, needs, bend = rng.chance(.5)) => { const A = Array.isArray(a) ? a : port(a), Z = Array.isArray(b) ? b : port(b), m = bend ? [Z[0], A[1], A[2]] : [A[0], A[1], Z[2]], q = Math.abs(A[0] - Z[0]) < .3 || Math.abs(A[2] - Z[2]) < .3 ? pts(A, Z) : pts(A, m, Z); L.pipes.push({ id: id(), net, pts: q, needs: needs.map(t => t.id), live: 0 }); };
  const riser = (b, near) => { const x = clamp(near.x + rng.range(-3, 3), b.x0 + .6, b.x1 - .6), d = { kind: 'riser', wall: true, x, z: b.z0, nx: 0, nz: 1, y: 1, w: .6, seed: rng.int(1, 1e9), band: b.id }; L.decor.push(d); return [x, b.y + .06, b.z0 + .2]; };
  /** the supply of a group of lamps or machines: riser -> valve and/or broken pipe -> consumers */
  const net = (b, users, { valve = true, pipe = true, kind = 'gas', vtext, ptext } = {}) => {
    const cx = users.reduce((s, u) => s + u.x, 0) / users.length, cz = users.reduce((s, u) => s + u.z, 0) / users.length, got = []; let V = null, P = null; if (valve) { const p = put(b, 'valve', ['N', 'W'], { front: true, want: x => Math.abs(x - cx) + rng.range(0, 9) }); if (must(p, 'valve')) { V = thing('valve', p, { net: kind, text: vtext || (kind === 'gas' ? 'GAS FLOWS AGAIN' : kind === 'steam' ? 'STEAM FLOWS AGAIN' : 'WATER FLOWS AGAIN') }); got.push(V); } }
    if (pipe) { const p = put(b, 'pipebreak', b.street ? 'N' : 'mid', { front: true, want: (x, z) => Math.abs(x - cx) + Math.abs(z - cz) * .5 + rng.range(0, 6) }); if (must(p, 'pipe')) { P = thing('pipe', p, { net: kind, text: ptext || (kind === 'gas' ? 'GAS PIPE MENDED' : kind === 'steam' ? 'STEAM PIPE MENDED' : 'WATER PIPE MENDED') }); got.push(P); } }
    if (!got.length) return got; let prev = riser(b, got[0]), need = []; for (const g of got) { line(kind, prev, g, need); prev = g; need = [...need, g]; } for (const u of [...users].sort((a, c) => Math.abs(a.x - prev.x) - Math.abs(c.x - prev.x))) { line(kind, prev, u, need); u.needs.push(...got.map(g => g.id)); } return got;
  };
  const machine = (b, kind, zone, o = {}) => { const p = put(b, kind, zone, { front: true, want: o.want, gap: o.gap, tries: 200 }); return must(p, kind) && thing(o.kind || (kind === 'boiler' ? 'boiler' : kind === 'lever' ? 'lever' : 'machine'), p, { text: o.text || '', needs: (o.needs || []).map(t => t.id), ...(o.t || {}) }); };
  /** the missing component of a machine lies somewhere in band b */
  const part = (b, m, zone) => { const s = zone || find(b, 'crate', b.street ? 'N' : 'mid', { want: (x, z) => -Math.hypot(x - m.x, z - m.z) + rng.range(0, 10) }); if (!must(s, 'part')) return; const t = item('part', s.x, s.z, b, { for: m.id, variant: rng.int(0, 2) }); keep.push(R(s.x - 1, s.x + 1, s.z - 1, s.z + 1)); m.needs.push(t.id); m.part = t.id; return t; };

  // ---- passages through the rows ----------------------------------------------------------------------------------
  let side = rng.chance(.5) ? 1 : 0; const PW = 3.5;
  L.start = { x: side ? 4 : W - 4, z: first.z1 - rng.range(2.6, 3.4) };
  const passage = (k, kind, o = {}) => { // the main way lies far from where we came in, o.near = a second one half-way
    const row = L.rows[k], A = L.bands[k], C = L.bands[k + 1], lo = Math.max(A.x0, C.x0) + 2.8, hi = Math.min(A.x1, C.x1) - 2.8, f = o.near ? rng.range(.3, .53) : rng.range(.83, .98), x = side ? lo + (hi - lo) * f : hi - (hi - lo) * f;
    const p = R(x - PW / 2, x + PW / 2, row.z0, row.z1, { id: L.passages.length, kind, row: k, x, z: mid(row.z0, row.z1), w: PW, y: row.y0, seed: rng.int(1, 1e9), alt: !!o.near }); if (L.passages.some(q => q.row === k && over(p, q, 2.2))) { failed ||= 'passages'; return p; }
    if (row.y1 !== row.y0) p.ramp = { a: 'z', hi: row.y1, lo: row.y0, at0: row.z0 + 1.6, at1: row.z1 - 1.6 }; L.passages.push(p); L.walk.push(p); keep.push(R(p.x0 - .3, p.x1 + .3, A.z0, A.z0 + 2.2), R(p.x0 - .3, p.x1 + .3, C.z1 - 2.2, C.z1)); A.mouths.push([x, PW, 0]); C.mouths.push([x, PW, 1]); return p;
  };
  const gateAt = (p, needs, text) => { const g = add('gate', p.x, p.ramp ? p.z1 - .7 : p.z, 0, { w: p.w, y: p.y, open: 0, needs: needs.map(t => t.id), passage: p.id, text: text || 'THE GATE IS OPEN' }); p.gate = g.id; return g; };
  const canal = (p, needs, o = {}) => { const h = 3.5, c = p.z, f = R(p.x0, p.x1, c - h / 2, c + h / 2, { y: p.y - .9, kind: 'pit', passage: p.id }); L.floors.push(f); const w = o.unstable ? 1.45 : 2.1, d = R(p.x - w / 2, p.x + w / 2, f.z0 - .15, f.z1 + .15, { id: id(), y: p.y + .02, needs: needs.map(t => t.id), down: needs.length ? 0 : 1, unstable: !!o.unstable, hinge: o.hinge || 'S', passage: p.id, text: 'THE BRIDGE IS DOWN' }); L.decks.push(d); p.deck = d.id; return d; };
  const jets = p => { for (const [t, s] of [[.32, 1], [.68, -1]]) L.hazards.push({ id: id(), kind: 'steam', x: s > 0 ? p.x0 : p.x1, z: p.z0 + (p.z1 - p.z0) * t, y: p.y + .9, dx: s, dz: 0, len: PW - .3, period: rng.range(3.8, 4.6), on: 1.3, t0: t * 3, phase: 'idle', passage: p.id }); };
  const nearP = (p, s = 1) => (x, z) => Math.abs(x - p.x - 3) + Math.abs(z - (s ? p.z1 : p.z0)) * .4 + rng.range(0, 3);
  /** one of the ways to block a passage; everything needed lies in band k */
  const barrier = (k, how) => {
    const b = L.bands[k], ramp = L.rows[k].y1 !== L.rows[k].y0; if (ramp && how === 'bridge') how = 'winch'; const p = passage(k, how === 'bridge' ? 'bridge' : how === 'hollow' ? 'dark' : 'gate');
    if (how === 'bridge') { const v = machine(b, 'lever', b.street ? 'N' : ['N', 'W'], { want: nearP(p), text: 'THE BRIDGE COMES DOWN' }); if (v) { const d = canal(p, [v]); line('shaft', v, [p.x + 1.3, p.y + .06, d.z1 + .3], [v]); v.drives = 'deck'; } return v; }
    if (how === 'winch') { const m = machine(b, 'winch', b.street ? 'N' : ['N', 'W'], { want: nearP(p), text: 'THE GATE WINCH TURNS' }); if (m) { const g = gateAt(p, [m]); line('shaft', m, [p.x + 1.4, p.y + .06, g.z + .3], [m]); } return m; }
    if (how === 'boiler') { const m = machine(b, 'boiler', ['N', 'W'], { want: nearP(p), text: 'THE BOILER HAS STEAM' }); if (m) { const g = gateAt(p, [m], 'STEAM LIFTS THE GATE'); line('steam', m, [p.x + 1.4, p.y + .06, g.z + .3], [m]); } return m; }
    if (how === 'hollow') { L.hollows.push({ id: id(), x: p.x, z: b.z0 + 1.2, r: 1.9, band: k, passage: p.id }); return null; }
  };
  const free = (k, how) => { const p = passage(k, how, { near: 1 }); if (failed) return p; if (how === 'steam') jets(p); if (how === 'planks') canal(p, [], { unstable: true }); return p; };
  const turn = () => { side = 1 - side; };

  // ---- the way out: gate, workshop, back door ----------------------------------------------------------------------
  const exitX = side ^ (n & 1) ? 0 : 1; let ex = exitX ? last.x1 - rng.range(5, 7) : last.x0 + rng.range(5.4, 7); const tall = { oldtown: 5.6, observatory: 15 }[th];
  if (tall && !end) ex = last.x1 - rng.range(5, 6.5); // a tower must not hide the workshop
  if (!end) {
    const p = R(ex - 1.6, ex + 1.6, north.z1 - 2.4, north.z1, { id: L.passages.length, kind: 'exit', row: n - 1, x: ex, z: north.z1 - 1.2, w: 3.2, y, seed: rng.int(1, 1e9), exit: true }); L.passages.push(p); L.walk.push(p); last.mouths.push([ex, 3.2, 0]); keep.push(R(ex - 2, ex + 2, last.z0, last.z0 + 2.2));
    const r = L.room = R(ex - 4.6, ex + 4.6, north.z1 - 9, north.z1 - 2.4, { y, workshop: true, seed: rng.int(1, 1e9) }); L.walk.push(r); L.exit = { x: ex + 2.75, z: r.z0 + .8, y, open: false, gate: null, room: r }; const g = add('gate', ex, north.z1 - 1.2, 0, { w: 3.2, y, open: 0, needs: [], passage: p.id, text: 'THE WAY ON IS OPEN', exit: true }); L.exit.gate = g.id;
    const wb = add('workbench', r.x0 + 1.9, r.z0 + .6, 0, { y, band: n - 1 }), so = add('stove', r.x0 + .65, r.z0 + 3.4, H, { y, band: n - 1 }), od = add('oildrum', r.x1 - 1, r.z0 + 2.9, 0, { y, band: n - 1 }); add('toolrack', r.x0 + 4.7, r.z0 + .35, 0, { y }); thing('bench', wb); thing('rest', so, { stand: .9 }); thing('oil', od);
    light({ kind: 'stove', x: so.x + .8, z: so.z, y: y + 1.2, intensity: 16, range: 8, power: .7, on: 1, flicker: .7, color: 0xff8a3a, shop: true, prop: so.id }); light({ kind: 'lantern', x: ex, z: r.z0 + 3, y: y + 3, intensity: 18, range: 10, power: .8, on: 1, shadow: true, shop: true });
  }
  L.back = null; if (index > 0) { const s = R(L.start.x - 1.5, L.start.x + 1.5, 0, 2.4, { id: L.passages.length, kind: 'back', row: -1, x: L.start.x, z: 1.2, w: 3, y: 0, seed: 5 }); L.passages.push(s); L.walk.push(s); L.back = { x: s.x, z: 1.9 }; }
  keep.push(R(L.start.x - 1.7, L.start.x + 1.7, L.start.z - 1.4, first.z1));

  // ---- the script of the district ----------------------------------------------------------------------------------
  const [b0, b1, b2] = L.bands, F = L.finale = { kind: th, stages: [], key: null, auto: [], state: 'idle', t: 0, k: 0, dur: 7 };
  const toward = (x, z = null) => (px, pz) => Math.abs(px - x) + (z == null ? 0 : Math.abs(pz - z)) + rng.range(0, 2), farX = s => s ? last.x1 - 6 : last.x0 + 6;
  const key = (t, stages, text) => { if (!t) return; F.x ??= t.x; F.z ??= t.z; F.key = t.id; F.stages = stages.filter(Boolean).map(s => s.id); F.text = text; t.key = true; t.needs.push(...F.stages.filter(i => i !== t.id && !t.needs.includes(i))); };
  const auto = (b, kind, m, spots) => { for (const [x, z] of spots) { const p = put(b, POST[kind], 'mid', { turn: false, gap: 1, want: (a, c) => Math.hypot(a - x, c - z), tries: 160 }); if (!p) continue; const t = lampAt(b, kind, p, { auto: true, needs: [m.id] }); F.auto.push(t.id); line('wire', m, t, [m], rng.chance(.5)); } };
  const depot = (k, toS = true) => { const row = L.rows[k], b = L.bands[k], w = 7, d = 3.7; for (let t = 0; t < 60; t++) { const x = rng.range(b.x0 + w / 2 + .4, b.x1 - w / 2 - .4), r = R(x - w / 2, x + w / 2, row.z1 - d, row.z1, { id: L.pockets.length, kind: 'depot', row: k, band: b.id, south: toS, x, z: row.z1 - d / 2, y: b.y, seed: rng.int(1, 1e9) }); if ([...L.passages, ...L.pockets].some(p => over(r, p, 1.2)) || L.props.some(p => over(r, p.bb, 1.3))) continue; L.pockets.push(r); L.walk.push(r); keep.push(R(r.x0 + .4, r.x1 - .4, b.z0, b.z0 + 1.8)); b.mouths.push([x, w, 0, true]); const wb = add('workbench', r.x0 + 1.7, r.z0 + .55, 0, { band: b.id }), so = add('stove', r.x1 - .8, r.z0 + .6, 0, { band: b.id }), od = add('oildrum', r.x1 - 2.8, r.z0 + .55, 0, { band: b.id }); thing('bench', wb); thing('rest', so, { stand: .9 }); thing('oil', od); light({ kind: 'stove', x: so.x, z: so.z + .8, y: b.y + 1.2, intensity: 14, range: 7.5, power: .62, on: 1, flicker: .7, color: 0xff8a3a, band: b.id, prop: so.id }); return r; } failed ||= 'depot'; };
  const shelter = b => { const p = put(b, 'shelter', ['N', 'W'], { front: true }); if (p) thing('rest', p, { stand: .1 }); return p; };
  const pick = (...a) => rng.pick(a), rampHow = k => L.rows[k].y1 !== L.rows[k].y0;

  const script = {
    docks() {
      const a = lamps(b0, 3); barrier(0, 'winch'); free(0, 'planks'); turn();
      const g = lamps(b1, 3); net(b1, g, { valve: true, pipe: true, vtext: 'GAS FLOWS TO THE YARD' }); barrier(1, pick('bridge', 'bridge', 'boiler')); if (rng.chance(.6)) free(1, pick('steam', 'planks')); depot(1); // after the passages: it has to fit between them
      const b = lamps(b2, 2), m = machine(b2, 'beacon', 'W', { kind: 'lamp', want: (x, z) => Math.abs(z - b2.z0 - 5), text: 'THE HARBOUR BEACON BURNS', t: { lampKind: 'beacon', act: 'light', dur: 2.2 } }); if (!m) return; const K = LAMPS.beacon, l = light({ kind: 'beacon', x: m.x, z: m.z, y: m.y + K.y, power: K.power, range: K.range, intensity: K.I, thing: m.id, band: b2.id, flicker: .05, prop: m.prop, shadow: true }); m.lamp = l.id;
      const c = machine(b2, 'winch', ['N', 'W'], { want: toward(m.x + 5, m.z), text: 'THE BEACON LENS TURNS' }), q = net(b2, [m], { valve: rng.chance(.4), pipe: true, vtext: 'OIL FLOWS TO THE BEACON', ptext: 'THE BEACON FEED IS MENDED' }); if (c) line('shaft', c, m, [c]); key(m, [c, ...q], 'A STEAMSHIP ANSWERS THE BEACON'); void a; void b;
      F.ship = { x0: -9.5, x1: b2.x0 - 1.3, z0: b2.z0 + .8, z1: b2.z1 - 1, from: b2.z1 + 34 };
    },
    foundry() {
      const a = lamps(b0, 3); net(b0, a, { valve: rng.chance(.5), pipe: true }); L.things.find(t => t.id === b0.lamps[0]).needs = []; const pipe0 = L.pipes; void pipe0; barrier(0, 'boiler'); if (rng.chance(.5)) free(0, 'steam'); turn();
      const g = lamps(b1, 3); net(b1, g, { valve: true, pipe: rng.chance(.6) }); barrier(1, pick('winch', 'bridge')); if (rng.chance(.6)) free(1, pick('planks', 'steam'));
      const m = machine(b2, 'engine', 'N', { want: toward(farX(!exitX)), text: 'THE GREAT ENGINE TURNS', kind: 'lever', t: { act: 'lever', dur: 1.6 } }); if (!m) return; const bo = machine(b2, 'boiler', ['W', 'N'], { want: toward(m.x, m.z), text: 'THE BOILER HAS STEAM' }); lamps(b2, 2, 'gas'); const q = net(b2, [m], { kind: 'steam', valve: true, pipe: true, vtext: 'STEAM REACHES THE ENGINE' }); if (bo) line('steam', bo, q[0] || m, [bo]);
      key(m, [bo, ...q], 'THE FOUNDRY IS ALIVE'); const zz = b2.z0 + (b2.z1 - b2.z0) * .62; auto(b2, 'industrial', m, [.14, .38, .62, .86].map(f => [b2.x0 + (b2.x1 - b2.x0) * f, zz]));
    },
    oldtown() {
      const a = lamps(b0, 3, rng.chance(.5) ? 'gas' : 'fire'); if (a[0]?.lampKind === 'gas') net(b0, a.slice(1), { valve: rng.chance(.5), pipe: true }); barrier(0, rampHow(0) ? 'winch' : pick('hollow', 'winch')); if (rng.chance(.5)) free(0, 'arch'); turn();
      const g = lamps(b1, 3); net(b1, g.slice(0, 2), { valve: true, pipe: true, ptext: 'THE OLD GAS PIPE IS MENDED' }); barrier(1, 'hollow'); if (rng.chance(.3)) free(1, 'arch');
      const T = L.tower; const m = machine(b2, 'clockwork', 'N', { want: toward(T.x), text: 'THE CLOCK STRIKES', kind: 'lever', t: { act: 'lever', dur: 1.6 } }); if (!m) return; const q = lamps(b2, 3); const nq = net(b2, q, { valve: true, pipe: true, vtext: 'GAS REACHES THE SQUARE' }), w = machine(b2, 'winch', ['W', 'N'], { want: toward(m.x - 5), text: 'THE CLOCK WEIGHTS ARE RAISED' }), h = { id: id(), x: m.use.x, z: m.use.z + .7, r: 2.6, band: 2, big: true }; L.hollows.push(h); part(b1, m); if (w) line('shaft', w, m, [w]); key(m, [w, ...nq], 'THE CLOCK TOWER CHIMES AGAIN'); m.lampAuto = true; F.dur = 8;
      const K = LAMPS.clock, l = light({ kind: 'clock', x: T.x, z: T.z1 + 1.2, y: b2.y + K.y, power: K.power, range: K.range, intensity: K.I, band: b2.id, flicker: 0, wall: [0, 1] }); F.clock = l.id;
    },
    market() {
      const a = lamps(b0, 3); net(b0, a.slice(1), { valve: true, pipe: rng.chance(.4) }); barrier(0, pick('winch', 'hollow')); if (rng.chance(.4)) free(0, 'arch'); turn();
      const g = lamps(b1, 3); net(b1, g, { valve: rng.chance(.5), pipe: true }); barrier(1, pick('winch', 'bridge')); if (rng.chance(.6)) free(1, pick('steam', 'planks'));
      const q = lamps(b2, 2); const m = machine(b2, 'switchboard', ['N'], { want: toward(farX(!exitX)), text: 'THE MARKET LIGHTS UP', kind: 'lever', t: { act: 'lever', dur: 1.4 } }); if (!m) return; const d = machine(b2, 'dynamo', ['N', 'W'], { want: toward(m.x, m.z), text: 'THE DYNAMO HUMS' }); if (d) { part(rng.pick([b1, b2]), d); line('wire', d, m, [d]); } key(m, [d], 'THE MARKET OPENS AGAIN'); void q; auto(b2, 'arc', m, [[b2.x0 + 5, b2.z1 - 4.5], [mid(b2.x0, b2.x1), mid(b2.z0, b2.z1)], [b2.x1 - 5, b2.z1 - 4.5], [mid(b2.x0, b2.x1) + 7, b2.z0 + 5]]);
    },
    gardens() {
      const a = lamps(b0, 3); net(b0, a.slice(1), { valve: rng.chance(.5), pipe: true }); barrier(0, rampHow(0) ? 'winch' : pick('winch', 'bridge')); if (rng.chance(.5)) free(0, 'arch'); turn();
      // the pond lies across the middle garden: a broken bridge to mend, or the long way round over rotten planks
      const c = mid(b1.z0, b1.z1) + rng.range(-.5, .8), f = R(b1.x0, b1.x1, c - 2.1, c + 2.1, { y: b1.y - .7, kind: 'pit', pond: true, band: 1 }); L.floors.push(f); const bx = b1.x0 + (b1.x1 - b1.x0) * rng.range(.4, .6), px = side ? b1.x0 + 3 : b1.x1 - 3; keep.push(R(bx - 1.6, bx + 1.6, f.z0 - 1.6, f.z1 + 1.6), R(px - 1.3, px + 1.3, f.z0 - 1.5, f.z1 + 1.5));
      const S = { ...b1, z0: f.z1 + .9 }, N = { ...b1, z1: f.z0 - .9 }, bm = put(S, 'winch', 'mid', { front: true, turn: false, want: (x, z) => Math.abs(x - bx - 3) + Math.abs(z - S.z0) * .5 }); if (!must(bm, 'bridge')) return; const br = thing('machine', bm, { text: 'THE GARDEN BRIDGE IS MENDED' }); L.decks.push(R(bx - 1.15, bx + 1.15, f.z0 - .2, f.z1 + .2, { id: id(), y: b1.y + .02, needs: [br.id], down: 0, hinge: 'S', text: 'THE BRIDGE IS SAFE TO CROSS' })); line('shaft', br, [bx + 1.3, b1.y + .06, f.z1 + .4], [br]);
      if (rng.chance(.55)) L.decks.push(R(px - .75, px + .75, f.z0 - .2, f.z1 + .2, { id: id(), y: b1.y + .02, needs: [], down: 1, unstable: true, hinge: 'S' }));
      const g = [S, N, N].map((r, i) => { const wx = b1.x0 + (b1.x1 - b1.x0) * [.2, .3, .75][i]; const p = put({ ...r, id: 1 }, 'gardenlamp', 'mid', { turn: false, front: true, want: x => Math.abs(x - wx) + rng.range(0, 3) }); return must(p, 'lamp') && lampAt(b1, 'garden', p); }); if (failed) return; const sv = machine({ ...N, id: 1 }, 'valve', ['N'], { kind: 'valve', want: toward(mid(g[1].x, g[2].x)), text: 'GAS FLOWS TO THE POND', t: { net: 'gas' } }); if (!sv) return; line('gas', riser(b1, sv), sv, []); for (const u of [g[1], g[2]]) { u.needs.push(sv.id); line('gas', sv, u, [sv]); } barrier(1, pick('hollow', 'winch'));
      const fo = add('fountain', mid(b2.x0, b2.x1) + rng.range(-2, 2), mid(b2.z0, b2.z1) + .6, 0, { band: 2 }); F.x = fo.x; F.z = fo.z; F.prop = fo.id; lamps(b2, 3); const m = machine(b2, 'pump', ['N', 'W'], { want: toward(farX(!exitX)), text: 'THE GREAT PUMP RUNS', kind: 'lever', t: { act: 'lever', dur: 1.6 } }); if (!m) return; const q = net(b2, [m], { kind: 'water', valve: true, pipe: true, vtext: 'THE SLUICE IS OPEN', ptext: 'THE IRRIGATION PIPE IS MENDED' }); line('water', m, [fo.x, b2.y + .06, fo.z + 2.6], [m]); key(m, [...q], 'THE FOUNTAIN RISES AGAIN');
    },
    railway() {
      const a = lamps(b0, 3); net(b0, a, { valve: true, pipe: rng.chance(.5) }); barrier(0, pick('winch', 'winch', 'hollow')); if (rng.chance(.4)) free(0, 'arch'); turn();
      const g = lamps(b1, 3); void g; const sg = machine(b1, 'signal', 'mid', { want: toward(b1.x0 + W * .3), text: 'THE SIGNAL WORKS' }), s1 = machine(b1, 'lever', 'mid', { want: toward(b1.x0 + W * .55), text: 'THE POINTS ARE SET', needs: [sg].filter(Boolean) }); if (sg && s1) { line('shaft', s1, sg, [sg]); L.points = [s1.id]; } barrier(1, pick('winch', 'hollow')); if (rng.chance(.35)) free(1, 'arch');
      const cz = b2.z1 - 5.6, ch = R(-FAR, W + FAR, cz - 1.9, cz + 1.9, { y: b2.y - .75, kind: 'pit', rail: true, band: 2 }); L.floors.push(ch); L.tracks.push({ x0: -FAR, x1: W + FAR, z: cz, y: b2.y - .75, band: 2 }); const cx = b2.x0 + rng.range(4.5, 7.5); L.decks.push(R(cx - 1.7, cx + 1.7, ch.z0 - .2, ch.z1 + .2, { id: id(), y: b2.y + .02, needs: [], down: 1, crossing: true, hinge: 'S' })); keep.push(R(cx - 2, cx + 2, ch.z0 - 2, ch.z1 + 2));
      const P = { ...b2, z1: ch.z0 - .6, id: 2 }, d = machine(P, 'dynamo', ['N', 'W'], { want: toward(farX(!exitX)), text: 'POWER FOR THE TERMINAL' }), m = machine(P, 'lever', 'mid', { want: toward(mid(b2.x0, b2.x1)), text: 'THE LINE IS CLEAR', t: { dur: 1.6 } }); if (!d || !m) return; const l2 = [.3, .8].map(f => { const p = put(P, 'gaspost', 'mid', { turn: false, front: true, want: toward(b2.x0 + (b2.x1 - b2.x0) * f) }); return must(p, 'lamp') && lampAt(b2, 'gas', p); }); if (failed) return; L.hollows.push({ id: id(), x: d.use.x, z: d.use.z + .9, r: 2.5, band: 2, big: true, region: P }); void l2; line('wire', d, m, [d]); part(b1, d); key(m, [d, sg, s1], 'THE NIGHT TRAIN COMES IN');
      auto(P, 'arc', d, [.18, .42, .62, .88].map(f => [b2.x0 + (b2.x1 - b2.x0) * f, P.z0 + 6.4])); F.auto2 = d.id; F.train = { z: cz, y: b2.y - .75, stop: cx + 2.4, from: W + FAR + 26, len: 24 }; F.dur = 9;
    },
    observatory() {
      const a = lamps(b0, 3); net(b0, a.slice(1), { valve: true, pipe: rng.chance(.5) }); barrier(0, 'winch'); turn();
      const g = lamps(b1, 3); net(b1, g, { valve: rng.chance(.5), pipe: true }); const he = machine(b1, 'heliostat', 'mid', { want: toward(mid(b1.x0, b1.x1)), text: 'THE MIRROR CATCHES THE STARS' }); barrier(1, pick('hollow', 'boiler'));
      const cx = mid(b2.x0, b2.x1), cz = mid(b2.z0, b2.z1) + .6, ap = add('apparatus', cx, cz, 0, { band: 2 }), m = thing('lever', ap, { text: 'THE HEAVENS TURN', dur: 2.2 }); keep.push(R(cx - 3.4, cx + 3.4, cz - 3.4, cz + 4)); F.x = cx; F.z = cz; lamps(b2, 4); const te = machine(b2, 'telescope', 'mid', { want: toward(b2.x0 + 5, b2.z0 + 5), text: 'THE GREAT TELESCOPE ALIGNS' }), o = machine(b2, 'orrery', 'mid', { want: toward(b2.x1 - 5, b2.z0 + 5), text: 'THE PLANETS MOVE' }), d = machine(b2, 'dynamo', 'N', { want: toward(farX(1)), text: 'POWER FOR THE OBSERVATORY' }); if (!te || !o || !d || !he) return;
      part(b1, o); for (const q of [te, o]) { q.needs.push(d.id); line('wire', d, q, [d]); line('shaft', q, m, [q]); } line('wire', d, m, [d]); L.hollows.push({ id: id(), x: cx, z: cz + 4, r: 2.8, band: 2, big: true }); key(m, [d, te, o, he], 'THE SUN IS RISING'); F.dur = 15;
    },
  };
  if (tall) { const x = end ? mid(last.x0, last.x1) : last.x0 + rng.range(3.4, Math.max(4, L.room.x0 - last.x0 - 5)); L.tower = R(x - tall / 2, x + tall / 2, north.z1 - (end ? 8.4 : 5.6), north.z1, { x, y, kind: end ? 'dome' : 'tower' }); }
  script[th](); if (failed) return why(failed);
  // every Hollow stands where lamps can reach it: add one when the ones already there are too far away
  for (const h of L.hollows) { const b = h.region || L.bands[h.band], v = L.things.filter(t => t.kind === 'lamp' && !t.auto && t.band === h.band && t.lampKind !== 'beacon' && Math.hypot(t.use.x - h.x, t.use.z - h.z) > h.r + 1).map(t => { const K = LAMPS[t.lampKind], d = Math.hypot(t.x - h.x, t.z - h.z) / K.range; return d < 1 ? (1 - d * d) ** 2 * K.power : 0; }).sort((a, c) => c - a); if (v[0] + (h.big ? v[1] || 0 : 0) > HOLLOW_T + .1) continue;
    const kind = LAMP[th][h.band] === 'fire' ? 'gas' : LAMP[th][h.band], p = put(b, POST[kind], b.street ? 'kerb' : 'mid', { turn: false, front: true, tries: 200, want: (x, z) => { const d = Math.hypot(x - h.x, z + 1 - h.z); return d < h.r + 1.7 ? 50 : Math.abs(d - h.r - 3); } }); if (p) lampAt(b, kind, p); }
  if (!L.pockets.some(p => p.kind === 'depot') && rng.chance(.3)) depot(0); if (failed) return why(failed);

  // ---- pockets: small dead-end yards with something in them --------------------------------------------------------
  for (const row of L.rows) for (let t = 0, got = 0; t < 16 && got < (row.final ? 1 : 2); t++) {
    const w = rng.range(4.4, 5.6), d = rng.range(3.4, 3.9), toS = row.final || rng.chance(.5), b = toS ? L.bands[row.id] : L.bands[row.id + 1], x = rng.range(b.x0 + w / 2 + .6, b.x1 - w / 2 - .6), r = R(x - w / 2, x + w / 2, toS ? row.z1 - d : row.z0, toS ? row.z1 : row.z0 + d); if ([...L.passages, ...L.pockets, L.room, L.tower].some(p => p && over(r, p, 1.6)) || L.props.some(p => over(r, p.bb, 1.2))) continue;
    Object.assign(r, { id: L.pockets.length, kind: 'nook', row: row.id, band: b.id, south: toS, x, z: mid(r.z0, r.z1), y: b.y, seed: rng.int(1, 1e9) }); L.pockets.push(r); L.walk.push(r); keep.push(R(r.x0 + .3, r.x1 - .3, toS ? b.z0 : b.z1 - 1.7, toS ? b.z0 + 1.7 : b.z1)); b.mouths.push([x, w, toS ? 0 : 1, true]); got++;
  }
  // residents who could not get home, supplies, oil
  const nooks = rng.shuffle(L.pockets.filter(p => p.kind === 'nook')), nR = { market: 3 }[th] || (index === 0 ? 2 : rng.int(1, 2)), folk = rng.shuffle([...FOLK[th]]); let nres = 0;
  const resident = (x, z, b, face) => { const t = item('resident', x, z, b, { role: folk[nres++ % folk.length], face, text: '' }); t.use = { x: x + Math.sin(face) * 1.15, z: z + Math.cos(face) * 1.15, face: face + Math.PI }; keep.push(R(x - 1.2, x + 1.2, z - 1.2, z + 2.2)); return t; };
  for (const p of nooks) { const b = L.bands[p.band], back = p.south ? p.z0 + .8 : p.z1 - .8; if (nres < nR && rng.chance(.75)) resident(p.x - .6, back, b, p.south ? 0 : Math.PI); else { const s = add('supply', p.x - .95, p.south ? p.z0 + .55 : p.z1 - .55, p.south ? 0 : Math.PI, { band: b.id }); thing('supply', s); } if (rng.chance(.6)) item('can', p.x + 1.1, back, b); }
  for (let i = 0; nres < nR && i < 8; i++) { const b = L.bands[index === 0 && nres === 0 ? 1 : rng.int(0, n - 1)], s = find(b, 'crate', b.street ? 'N' : 'mid'); if (s) resident(s.x, s.z, b, 0); }
  for (const b of L.bands) { const c = b.id === 0 && index === 0 ? 2 : rng.int(1, 2); for (let i = 0; i < c; i++) { const p = put(b, 'supply', ['N', 'W', 'mid'], { front: true, want: b.id === 0 && i === 0 ? toward(L.start.x, L.start.z - 5) : null }); if (p) thing('supply', p); } const q = put(b, 'oildrum', ['N', 'W'], { front: true }); if (q) thing('oil', q); if (rng.chance(.7)) { const s = find(b, 'crate', b.street ? 'N' : 'mid'); if (s) { item('can', s.x, s.z, b); keep.push(R(s.x - .7, s.x + .7, s.z - .7, s.z + .7)); } } if (rng.chance(.5)) shelter(b); }
  // a lamp that can be turned to push a creature out of the way
  if ((th === 'oldtown' || th === 'railway' || th === 'observatory' || rng.chance(.25)) && L.hollows.some(h => !h.big)) { const h = L.hollows.find(h => !h.big), b = L.bands[h.band], p = put(b, 'swivel', 'mid', { turn: false, front: true, want: (x, z) => { const d = Math.hypot(x - h.x, z - h.z); return Math.abs(d - 6) * 2 + Math.abs(z - h.z) * .3; } }); if (p && !b.street) { const d1 = Math.atan2(h.x - p.x, h.z - p.z), t = thing('lever', p, { act: 'valve', dur: 1.1, swivel: true, text: 'THE LIGHT IS TURNED', optional: true }), K = LAMPS.swivel, l = light({ kind: 'swivel', x: p.x, z: p.z, y: p.y + K.y, power: 1, range: 10.5, intensity: 30, band: b.id, prop: p.id, on: 1, flicker: .1, beam: { side: 0, dirs: [d1 + rng.pick([-1, 1]) * rng.range(1.7, 2.6), d1] }, shadow: true }); t.lamp = l.id; h.swivel = t.id; } }

  // ---- machinery that is dangerous, clutter -------------------------------------------------------------------------
  if (th === 'foundry' || th === 'docks' && rng.chance(.5)) for (const b of L.bands) if (!b.street && rng.chance(.7)) { const p = put(b, 'hammer', 'mid', { turn: false }); if (p) L.hazards.push({ id: id(), kind: 'hammer', prop: p.id, x: p.x, z: p.z + 1.45, r: .95, y: p.y, period: 2.6, t0: rng.range(0, 3), phase: 'idle' }); }
  for (const b of L.bands) if (['yard', 'works', 'garden', 'square', 'station', 'terrace', 'market'].includes(b.kind)) for (let i = 0; i < 1; i++) { const s = find(b, 'crate', 'mid'); if (s && index !== 4) { L.hazards.push({ id: id(), kind: 'steam', up: true, x: s.x, z: s.z, y: b.y, r: 1, period: rng.range(4, 5.5), on: 1.2, t0: rng.range(0, 4), phase: 'idle' }); L.decor.push({ kind: 'grate', x: s.x, z: s.z, rot: 0, s: .8, seed: 3, band: b.id }); keep.push(R(s.x - 1, s.x + 1, s.z - 1, s.z + 1)); } }
  for (const b of L.bands) {
    const bag = rng.shuffle([...BACK[th], ...BACK[th]]), wide = b.x1 - b.x0; for (let i = 0; i < 9; i++) put(b, bag[i % bag.length], rng.chance(.75) ? 'N' : 'W', { gap: rng.chance(.5) ? .06 : 1.2, tries: 12 });
    const open = rng.shuffle([...(OPEN[b.kind + '_' + th] || OPEN[b.kind] || [])]); if (!b.street) for (let i = 0; i < Math.min(open.length, Math.round(wide / 4)); i++) put(b, open[i], 'mid', { tries: 25 }); else for (let i = 0; i < 4; i++) put(b, rng.pick(['bench', 'ashcan', 'crate', 'newsstand', 'planter', 'handcart']), 'kerb', { tries: 14 });
    if (b.street) { const r = b.roads[0], lz = mid(r.z0, r.z1); L.traffic.push({ band: b.id, z: r.z0 + (r.z1 - r.z0) * .28, dir: 1, y: b.y - .12 }, { band: b.id, z: r.z0 + (r.z1 - r.z0) * .72, dir: -1, y: b.y - .12 }); void lz; }
    for (let i = 0; i < 9; i++) L.decor.push({ kind: rng.pick(['puddle', 'puddle', 'crack', 'litter', 'stain', 'moss', 'leaves']), x: rng.range(b.x0 + 1, b.x1 - 1), z: rng.range(b.z0 + 1, b.z1 - 1), rot: rng.range(0, 6.3), s: rng.range(.7, 1.7), seed: rng.int(1, 1e9), band: b.id });
  }

  // ---- building lots ------------------------------------------------------------------------------------------------
  const zones = [...L.walk, ...L.outer, ...L.floors.filter(f => f.kind === 'pit')], zone = (x, z) => { for (const r of zones) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true; return false; };
  /** tallest thing that may stand at x,z without hiding ground behind it */
  L.maxH = (x, z) => { for (let s = 0; s < 22; s += .4) if (zone(x - s * Math.SQRT1_2, z - s * Math.SQRT1_2)) return s * SLOPE + .7; return 99; };
  const raw = [], lotR = (x0, z0, x1, z1, o = {}) => { if (x1 - x0 > .05 && z1 - z0 > .05) raw.push({ x0, z0, x1, z1, ...o }); }, X0 = -FAR, X1 = W + FAR;
  for (const row of L.rows) {
    const cuts = [...L.passages.filter(p => p.row === row.id), ...L.pockets.filter(p => p.row === row.id)]; if (row.final && L.tower) cuts.push({ ...L.tower, solid: true }); if (row.final && L.room) { const i = cuts.findIndex(p => p.exit); cuts.splice(i, 1); cuts.push({ ...L.room, z1: row.z1, exitCut: true }); } cuts.sort((a, b) => a.x0 - b.x0); let x = X0;
    for (const c of cuts) { lotR(x, row.z0, c.x0, row.z1, { row: row.id }); if (c.solid) lotR(c.x0, c.z0, c.x1, c.z1, { row: row.id, kind: L.tower.kind }); if (c.z0 > row.z0 + .1) lotR(c.x0, row.z0, c.x1, c.z0, { row: row.id, behind: true }); if (c.exitCut) { lotR(c.x0, row.z1 - 2.4, ex - 1.6, row.z1, { row: row.id, front: true }); lotR(ex + 1.6, row.z1 - 2.4, c.x1, row.z1, { row: row.id, front: true }); } else if (c.z1 < row.z1 - .1) lotR(c.x0, c.z1, c.x1, row.z1, { row: row.id }); x = c.x1; } lotR(x, row.z0, X1, row.z1, { row: row.id });
  }
  if (!end) lotR(X0, north.z0 - 5, X1, north.z0);
  const wet = th === 'docks'; for (const b of L.bands) { if (b.street || b.kind === 'railyard' || b.kind === 'station') continue; if (b.kind === 'pier') { const moor = b.id === 0; if (moor) lotR(-9.5, b.z0 + .8, b.x0 - 1.3, b.z1 + 5, { kind: 'ship' }); else lotR(-9.5, b.z0 + .8, b.x0 - 1.3, b.z1, { kind: 'water', berth: true }); lotR(X0, b.z0, -9.5, b.z1, { kind: 'water' }); lotR(-9.5, b.z0, b.x0, b.z0 + .8, { kind: 'water' }); lotR(b.x0 - 1.3, b.z0 + .8, b.x0, b.z1, { kind: 'water' }); lotR(b.x1, b.z0, X1, b.z1); } else if (b.kind === 'summit') { lotR(X0, b.z0, b.x0, b.z1, { kind: 'void' }); lotR(b.x1, b.z0, X1, b.z1); } else { lotR(X0, b.z0, b.x0, b.z1); lotR(b.x1, b.z0, X1, b.z1); } }
  const bk = L.passages.find(p => p.kind === 'back'); if (wet) { lotR(-9.5, 5, X1, 10, { kind: 'water' }); lotR(X0, 0, -9.5, 10, { kind: 'water' }); lotR(first.x0 - 1.3, 0, X1, 5, { kind: 'water' }); } else if (bk) { lotR(X0, 0, bk.x0, 8.4); lotR(bk.x1, 0, X1, 8.4); lotR(bk.x0, bk.z1, bk.x1, 8.4); } else lotR(X0, 0, X1, 8.4);
  const split = r => { if (r.kind) return [r]; const w = r.x1 - r.x0, d = r.z1 - r.z0; if (w > 9.5) { const m = r.x0 + w * rng.range(.38, .62); return [...split({ ...r, x1: m }), ...split({ ...r, x0: m })]; } if (d > 11) { const m = mid(r.z0, r.z1); return [...split({ ...r, z1: m }), ...split({ ...r, z0: m })]; } return [r]; };
  const bagL = Object.entries(def.lots).flatMap(([k, m]) => Array(m).fill(k)), near = r => { let b = 1e9; for (const a of L.walk) b = Math.min(b, Math.hypot(Math.max(a.x0 - r.x1, r.x0 - a.x1, 0), Math.max(a.z0 - r.z1, r.z0 - a.z1, 0))); return b; };
  const bandOf = z => { for (const b of L.bands) if (z > b.z0 - 4.2) return b.id; return n - 1; };
  for (const r of raw.flatMap(split)) {
    if (near(r) > 18) continue; const w = r.x1 - r.x0, d = r.z1 - r.z0, lot = { id: id(), kind: r.kind || rng.pick(bagL), row: r.row ?? null, behind: !!r.behind, front: !!r.front, berth: !!r.berth, x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, seed: rng.int(1, 1e9), y: 0, band: 0 }; // band: whose lamps wake its windows (the street its south or east side faces)
    lot.band = r.row != null ? r.row : bandOf(mid(r.z0, r.z1)); lot.y = L.bands[lot.band].y; lot.low = ['water', 'void'].includes(lot.kind); const nx = lot.nx = Math.max(1, Math.round(w / 2.8)), nz = lot.nz = Math.max(1, Math.round(d / 2.8)), top = rng.int(def.storeys[0], def.storeys[1]); lot.hs = []; lot.hm = []; const fixed = lot.kind === 'tower' || lot.kind === 'dome';
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const m = lot.low ? 0 : fixed ? 99 : r.front ? 1 : Math.max(0, L.maxH(r.x0 + i * w / nx, r.z0 + j * d / nz) + (r.row != null && L.rows[r.row].y1 > L.rows[r.row].y0 ? 0 : 0)); lot.hm.push(m); lot.hs.push(lot.low ? 0 : fixed ? 4 : Math.min(top, Math.floor(m / STOREY))); } L.lots.push(lot);
  }

  // ---- facades: doors, shop windows, wall lamps (these wake up with their street) ------------------------------------
  for (const lot of L.lots) {
    if (lot.low || ['ship', 'tower', 'dome'].includes(lot.kind) || lot.front) continue; for (const b of L.bands) {
      const S = Math.abs(lot.z1 - b.z0) < .1 && lot.x1 > b.x0 - 9 && lot.x0 < b.x1 + 9, E = !b.street && Math.abs(lot.x1 - b.x0) < .1 && lot.z1 > b.z0 + 1 && lot.z0 < b.z1 - 1; if (!S && !E) continue; const w = S ? lot.x1 - lot.x0 : lot.z1 - lot.z0, at = t => S ? { x: lot.x0 + w * t, z: lot.z1, nx: 0, nz: 1 } : { x: lot.x1, z: lot.z0 + w * t, nx: 1, nz: 0 }; if (w < 2.4 || lot.hs.every(h => !h)) continue; const inside = S ? lot.x1 > b.x0 + 1 && lot.x0 < b.x1 - 1 : true, shop = lot.kind === 'shop' && b.kind !== 'pier';
      const clearAt = (p, r = .7) => !L.props.some(q => over(R(p.x - r + p.nx * .5, p.x + r + p.nx * .5, p.z - r + p.nz * .5, p.z + r + p.nz * .5), q.bb)); let dt = null; for (const t of rng.shuffle([.2, .35, .5, .65, .8])) { const p = at(t); if (inside && clearAt(p) && p.x > b.x0 + .5 && p.x < b.x1 - .5) { dt = t; L.doors.push({ ...p, y: b.y, w: 1.3, band: b.id, lot: lot.id, open: 0 }); break; } }
      if (shop && w > 4) { const t = dt == null || dt > .5 ? .3 : .7, p = at(t); L.decor.push({ kind: 'shopwindow', wall: true, ...p, y: b.y + 1.5, w: Math.min(2.8, w * .42), seed: rng.int(1, 1e9), lot: lot.id, band: b.id }); if (inside) light({ kind: 'window', x: p.x + p.nx * .9, z: p.z + p.nz * .9, y: b.y + 1.7, intensity: 12, range: 7.5, power: .5, flicker: .04, wall: [p.nx, p.nz], band: b.id, wake: rng.range(.3, .8) }); }
      else if (inside && rng.chance(.55)) { const p = at(dt == null || dt > .5 ? .25 : .75); light({ kind: 'glow', x: p.x + p.nx * .8, z: p.z + p.nz * .8, y: b.y + 2.3, intensity: 8, range: 6.5, power: .4, flicker: .05, wall: [p.nx, p.nz], band: b.id, wake: rng.range(.3, .9) }); }
    }
  }

  // ---- mirror half the seeds, then turn everything into boxes ----------------------------------------------------------
  L.axis = rng.chance(.5) ? 'N' : 'W'; if (L.axis === 'W') mirror(L); // maxH looks at the same rectangles, so it turns with them
  for (const p of L.props) { p.bb = bboxOf(p, p.x, p.z, p.rot); p.boxes = propBoxes(p); L.solids.push(...p.boxes); } for (const l of L.lots) if (!l.low) L.solids.push({ x0: l.x0, x1: l.x1, z0: l.z0, z1: l.z1, y0: -5, y1: 60, lot: l, on: true, opaque: l.hs.some(h => h) || l.front });
  return finish(L);
}

/** lookups, solver, everything that depends on real routes and real light. Also used by the simulation for nothing else: levels leave here complete */
function finish(L) {
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (const r of L.walk) { bx0 = Math.min(bx0, r.x0); bx1 = Math.max(bx1, r.x1); bz0 = Math.min(bz0, r.z0); bz1 = Math.max(bz1, r.z1); } L.bounds = { x0: bx0 - .6, x1: bx1 + .6, z0: bz0 - .6, z1: bz1 + .6 };
  const S = 4, gx = Math.floor(L.bounds.x0 / S) - 1, gz = Math.floor(L.bounds.z0 / S) - 1, gw = Math.ceil(L.bounds.x1 / S) + 2 - gx, gh = Math.ceil(L.bounds.z1 / S) + 2 - gz, bins = Array.from({ length: gw * gh }, () => []), NONE = []; for (const s of L.solids) for (let j = Math.floor((s.z0 - .7) / S); j <= Math.floor((s.z1 + .7) / S); j++) for (let i = Math.floor((s.x0 - .7) / S); i <= Math.floor((s.x1 + .7) / S); i++) if (i >= gx && j >= gz && i < gx + gw && j < gz + gh) bins[i - gx + (j - gz) * gw].push(s);
  L.near = (x, z) => bins[Math.floor(x / S) - gx + (Math.floor(z / S) - gz) * gw] || NONE;
  const inR = (r, x, z, e = 0) => x >= r.x0 - e && x <= r.x1 + e && z >= r.z0 - e && z <= r.z1 + e, pits = L.floors.filter(f => f.kind === 'pit'), roads = L.floors.filter(f => f.kind === 'road');
  /** height of the ground a person can stand on, -99 where there is none */
  L.hAt = (x, z) => { for (const d of L.decks) if (d.down >= 1 && inR(d, x, z)) return d.y; for (const p of pits) if (inR(p, x, z)) return -99; for (const w of L.walk) if (inR(w, x, z, .001)) { if (w.ramp) { const r = w.ramp, v = r.a === 'z' ? z : x; return r.lo + (r.hi - r.lo) * clamp((r.at1 - v) / (r.at1 - r.at0), 0, 1); } for (const r of roads) if (inR(r, x, z)) return r.y; return w.y; } return -99; };
  L.bandAt = (x, z) => { const p = L.axis === 'W' ? x : z; for (const b of L.bands) { const e0 = L.axis === 'W' ? b.x0 : b.z0; if (p > e0 - 4.2) return b.id; } return L.bands.length - 1; };
  L.byId = new Map(); for (const t of L.things) L.byId.set(t.id, t); for (const p of L.props) L.byId.set(p.id, p); for (const l of L.lamps) L.byId.set(l.id, l);
  const nav = L.nav = new Nav(L), F = L.field = new LightField(L); L.hollows = L.hollows.filter(h => nav.near(h.x, h.z, 4) >= 0);
  // a Hollow gives way to the lamps that really reach it
  for (const h of L.hollows) { const c = L.things.filter(t => t.kind === 'lamp' && t.lamp && !t.auto && t.lampKind !== 'beacon' && Math.abs(t.band - h.band) < 1).map(t => [F.share(L.byId.get(t.lamp), h.x, h.z), t]).filter(a => a[0] > .05 && Math.hypot(a[1].use.x - h.x, a[1].use.z - h.z) > h.r + .8).sort((a, b) => b[0] - a[0]); let s = 0; h.need = []; for (const [v, t] of c) { if (s >= HOLLOW_T + .03 && h.need.length >= (h.big ? 2 : 1)) break; s += v; h.need.push(t.id); } if (s < HOLLOW_T + .03) return why('hollow light'); }
  if (nav.near(L.start.x, L.start.z) < 0) return why('start'); const s = solve(L); if (s) return why(s);
  // people: routines on ground that can be reached and that the finished street lights
  const rng = new RNG(L.seed ^ 0x5bd1e995), th = L.def.theme; F.S.fill(0); for (const l of L.lamps) { const on = l.on; if (l.kind !== 'swivel') { l.on = 1; F.sync([l]); } else F.sync([l]); l.on = on; } L.full = F.S.slice(); F.S.fill(0); for (const l of L.lamps) l._h = 0;
  const lit = (x, z, m = .2) => L.full[F.idx(x, z)] > m, spot = (b, o = {}) => { for (let t = 0; t < 60; t++) { const x = rng.range(b.x0 + .8, b.x1 - .8), z = rng.range(b.z0 + .8, b.z1 - .8), k = nav.cell(x, z); if (!nav.free(k) || !L.ok[k] || !lit(x, z)) continue; if (b.street && !o.road && L.hAt(x, z) < b.y - .05) continue; if (L.hazards.some(h => Math.hypot(h.x - x, h.z - z) < 2) || L.things.some(t => Math.hypot(t.use.x - x, t.use.z - z) < 1.3)) continue; let ok = true; for (const [a, c] of [[.5, 0], [-.5, 0], [0, .5], [0, -.5]]) if (!nav.open(x + a, z + c)) ok = false; if (ok && (!o.far || Math.hypot(x - o.far.x, z - o.far.z) > 5)) return { x, z }; } return null; };
  const ACT = { docks: [['docker', 'lift', 'drop', 'crate'], ['sailor', 'smoke', 'look'], ['docker', 'roll', 'roll', null, 'barrel'], ['fishwife', 'sell', 'look'], ['foreman', 'point', 'look', null, null, 1]], foundry: [['worker', 'shovel', 'lift'], ['worker', 'lift', 'drop', 'crate'], ['foreman', 'point', 'look', null, null, 1], ['worker', 'roll', 'roll', null, 'barrel'], ['woman', 'look', 'look']], oldtown: [['oldman', 'smoke', 'look', null, null, 1], ['woman', 'sweep', 'look'], ['child', 'play', 'play', null, 'hoop'], ['lady', 'look', 'look'], ['worker', 'lift', 'drop', 'sack']], market: [['grocer', 'sell', 'pack'], ['lady', 'look', 'look'], ['sweeper', 'sweep', 'sweep'], ['worker', 'lift', 'drop', 'crate'], ['gent', 'look', 'smoke', null, null, 1]], gardens: [['gardener', 'rake', 'rake'], ['nurse', 'look', 'look', null, 'pram'], ['gent', 'smoke', 'look', null, null, 1], ['lady', 'look', 'look'], ['child', 'play', 'play', null, 'hoop']], railway: [['police', 'look', 'point', null, null, 1], ['gent', 'look', 'look'], ['lady', 'look', 'look'], ['newsboy', 'sell', 'sell'], ['worker', 'lift', 'drop', 'crate']], observatory: [['gent', 'look', 'point'], ['footman', 'look', 'lift', null, null, 1], ['oldman', 'look', 'smoke'], ['maid', 'sweep', 'look'], ['gent', 'look', 'look']] }[th];
  for (const b of L.bands) {
    const ds = L.doors.filter(d => d.band === b.id && nav.near(d.x + d.nx * .8, d.z + d.nz * .8, 2) >= 0 && L.ok[nav.near(d.x + d.nx * .8, d.z + d.nz * .8, 2)]); if (!ds.length) { const q = L.doors.filter(d => Math.abs(d.band - b.id) < 2 && nav.near(d.x + d.nx * .8, d.z + d.nz * .8, 2) >= 0); ds.push(...q.slice(0, 1)); } if (!ds.length) continue; const m = Math.min(5, ACT.length); rng.shuffle(ACT);
    for (let i = 0; i < m; i++) { const [role, a1, a2, carry, load, lan] = ACT[i], A = spot(b), C = A && spot(b, { far: A }), D = rng.chance(.5) && spot(b); if (!A || !C) continue; const rt = (p, act) => ({ x: p.x, z: p.z, act, dur: { roll: .5, play: 1.2, lift: 1.5, drop: 1.5 }[act] || rng.range(3, 7), face: rng.range(0, 6.28) }), route = [rt(A, a1), rt(C, a2)]; if (D) route.push(rt(D, 'look')); L.people.push({ id: 1e6 + L.people.length, role, band: b.id, door: L.doors.indexOf(rng.pick(ds)), route, carry: carry || null, load: load || null, lantern: !!lan || rng.chance(.15), speed: { child: 2.5, oldman: 1.1 }[role] || rng.range(1.35, 1.8), wake: .25 + .6 * i / m + rng.range(0, .1), seed: rng.int(1, 1e9) }); }
    for (let i = 0; i < 2; i++) { const s = spot(b); if (s && (i === 0 || rng.chance(.4))) L.cats.push({ x: s.x, z: s.z, band: b.id, seed: rng.int(1, 1e9), coat: rng.int(0, 4), wake: rng.range(.4, .9) }); } if (rng.chance(.8)) { const s = spot(b, { road: true }); if (s) for (let i = 0; i < rng.int(3, 6); i++) { const x = s.x + rng.range(-1.6, 1.6), z = s.z + rng.range(-1.6, 1.6); if (nav.open(x, z)) L.pigeons.push({ x, z, band: b.id, seed: rng.int(1, 1e9), wake: rng.range(.5, .95) }); } }
    // creatures of the unlit street
    const dark = (mind) => { for (let t = 0; t < 80; t++) { const x = rng.range(b.x0 + 1, b.x1 - 1), z = rng.range(b.z0 + 1, b.z1 - 1), k = nav.cell(x, z); if (nav.free(k) && L.ok[k] && Math.hypot(x - L.start.x, z - L.start.z) > mind && L.lamps.every(l => !l.on || F.share(l, x, z) < .05)) return { x, z }; } return null; };
    const nw = L.index === 0 ? [1, 1, 1][b.id] : rng.int(1, 2); for (let i = 0; i < nw; i++) { const p = dark(10); if (p) L.watchers.push({ ...p, band: b.id, seed: rng.int(1, 1e9) }); } if (L.index === 0 ? true : rng.chance(.8)) { const p = dark(L.index === 0 && b.id === 0 ? 9 : 11); if (p) L.packs.push({ ...p, band: b.id, n: rng.int(2, L.index > 2 ? 4 : 3), seed: rng.int(1, 1e9) }); }
  }
  if (L.people.length < 6) return why('people'); if (!L.packs.length) return why('packs'); return L;
}

/** plays the district through: what can be reached is done, what is done opens the next thing. Returns the reason why it cannot be finished, or null */
export function solve(L) {
  const { nav } = L, done = new Set(), start = nav.near(L.start.x, L.start.z), gone = new Set(), F = L.finale, saved = L.decks.map(d => d.down), opened = []; let left = null, first = true; L.stages = [];
  const blocked = k => { for (const h of L.hollows) if (!gone.has(h.id) && Math.hypot(nav.X(k) - h.x, nav.Z(k) - h.z) < h.r + .5) return true; return false; }, cost = k => blocked(k) ? Infinity : 1, restore = r => { L.decks.forEach((d, i) => { d.down = saved[i]; }); for (const s of opened) s.on = true; nav.rebuild(); return r; };
  for (let round = 0; round < 24; round++) {
    nav.search(start, -1, cost); const R = t => nav.reached(nav.near(t.use.x, t.use.z, 1)); if (first) { first = false; if (!L.things.some(t => (t.kind === 'oil' || t.kind === 'can') && R(t))) return restore('no fuel'); }
    const now = L.things.filter(t => !done.has(t.id) && !t.auto && t.needs.every(q => done.has(q)) && R(t)); if (!now.length) { left = L.things.filter(t => !done.has(t.id) && !t.auto && !t.optional); break; }
    now.forEach(t => done.add(t.id)); L.stages.push(now.map(t => t.id)); let re = false; for (const d of L.decks) if (d.down < 1 && d.needs.every(q => done.has(q))) { d.down = 1; re = true; } for (const h of L.hollows) if (h.need.every(q => done.has(q))) gone.add(h.id);
    for (const s of L.solids) if (s.dyn && s.on && (s.prop.exit ? done.has(F.key) : s.prop.needs.every(q => done.has(q)))) { s.on = false; opened.push(s); re = true; } if (re) nav.rebuild();
  }
  if (left && left.length) return restore('stuck ' + left.map(t => t.kind + (t.key ? '!' : '')).slice(0, 3).join()); if (L.exit && !nav.reached(nav.near(L.exit.x, L.exit.z, 1))) return restore('exit'); L.ok = new Uint8Array(nav.n); for (let k = 0; k < nav.n; k++) if (nav.reached(k)) L.ok[k] = 1; return restore(null);
}

function mirror(L) {
  const seen = new Set(), P = [['x', 'z'], ['x0', 'z0'], ['x1', 'z1'], ['x2', 'z2'], ['dx', 'dz']], A = ['rot', 'face']; const flip = o => {
    if (!o || typeof o !== 'object' || seen.has(o) || o === L.def || ArrayBuffer.isView(o)) return; seen.add(o); if (Array.isArray(o)) { o.forEach(flip); return; } for (const [a, b] of P) if (typeof o[a] === 'number' || typeof o[b] === 'number') { const t = o[a]; o[a] = o[b]; o[b] = t; } for (const a of A) if (typeof o[a] === 'number') o[a] = H - o[a]; if (o.wall === true || o.lot !== undefined && o.open !== undefined) [o.nx, o.nz] = [o.nz, o.nx];
    if (Array.isArray(o.wall)) { o.wall.reverse(); seen.add(o.wall); } if (o.beam) { o.beam.dirs = o.beam.dirs.map(a => H - a); seen.add(o.beam); } if (o.ramp) { o.ramp.a = 'x'; seen.add(o.ramp); } if (o.pts) { o.pts = o.pts.map(p => [p[2], p[1], p[0]]); seen.add(o.pts); } if (o.mouths) seen.add(o.mouths);
    if (o.hs) { const { nx, nz, hs, hm } = o, h2 = [], m2 = []; for (let j = 0; j < nx; j++) for (let i = 0; i < nz; i++) { h2.push(hs[j + i * nx]); m2.push(hm[j + i * nx]); } o.nx = nz; o.nz = nx; o.hs = h2; o.hm = m2; seen.add(h2); seen.add(m2); } for (const k in o) flip(o[k]);
  }; for (const k of ['bands', 'rows', 'passages', 'pockets', 'outer', 'floors', 'decks', 'walk', 'lots', 'props', 'decor', 'lamps', 'things', 'pipes', 'hazards', 'hollows', 'doors', 'traffic', 'tracks', 'start', 'back', 'exit', 'room', 'tower']) flip(L[k]);
  const F = L.finale; if (F.x != null) [F.x, F.z] = [F.z, F.x]; F.axis = 'z'; // ship and train tracks keep their own local names: along/across
}
