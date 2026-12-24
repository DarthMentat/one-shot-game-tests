// ModelKit: builds machines, buildings and rocks from closed primitives, in pure JS (no three.js: the simulation uses the same parts, pivots and mounts in node).
// All coordinates are MODEL space: y up, nose / front = +z, LEFT = +x, origin on the ground (aircraft: centre of gravity), 1 unit = 5 m. 1 screen pixel is about .04 units, so nothing smaller than .05 can be seen.
import { RNG, clamp } from './data.js';

// name: [sRGB colour, roughness, metalness, emission strength, channel]
// channels: 0 always on, 1 mains power, 2 engine throttle, 3 weapon charge, 4 blinking nav light, 5 window (each pane is lit or dark by chance), 6 rock (multiplied by the ground colour of the battlefield)
export const MATS = {
  // the player's side: pale ceramic grey, slate blue, orange markings, blue-white engines
  hero: [0xa9b2b8, .52, .3], hero2: [0x4f6070, .5, .4], heroDark: [0x272d34, .6, .45], heroMark: [0xd9762c, .6, .1], heroGlow: [0x9fd8ff, .4, 0, 3.4, 2], canopy: [0x2c5260, .16, .5],
  // the hostile faction: warm gunmetal and olive drab, oxide-red markings, amber / red sensors, orange engines
  foe: [0x6a675c, .58, .35], foe2: [0x474a47, .6, .42], foeDark: [0x25272a, .62, .5], foeMark: [0x9c3b26, .66, .1], foeGlow: [0xffa04a, .4, 0, 3, 2], foeEye: [0xff5a34, .4, 0, 2.6, 0], foeGlass: [0x3a2c20, .18, .5], charge: [0xff6a3a, .4, 0, 5, 3], chargeCold: [0x7cc6ff, .4, 0, 5, 3],
  // materials
  steel: [0x7d848a, .42, .85], darksteel: [0x3c4248, .5, .75], gun: [0x2b2e32, .42, .8], heat: [0x6b5546, .4, .85], copper: [0x86583a, .5, .7], verdigris: [0x54786c, .75, .3], rust: [0x7c4a2e, .85, .25], rubber: [0x1c1d1f, .92, 0], tread: [0x2a2a2a, .85, .3], canvas: [0x6e6a54, .95, 0], brass: [0x9a7c42, .4, .8],
  concrete: [0x85868a, .93, 0], concrete2: [0x65686e, .94, 0], concreteDark: [0x44474c, .95, 0], plaster: [0x9a958c, .92, 0], brick: [0x74483a, .93, 0], asphalt: [0x35373b, .95, 0], roof: [0x4a4e55, .9, .05], tile: [0x5e4238, .9, 0], glass: [0x26343f, .14, .6], wood: [0x6b5138, .9, 0], hazard: [0xc9952e, .7, .1], stripe: [0xb9b6aa, .75, 0], white: [0xb8bcbe, .7, .05], blue: [0x3d5c78, .65, .2], teal: [0x3b6a66, .65, .2], red: [0x8c3a2c, .7, .15], green: [0x4c5e42, .75, .1], ochre: [0xa57c40, .75, .1], purple: [0x54506c, .7, .15],
  leaf: [0x3c5038, .96, 0], leafDark: [0x28392c, .96, 0], snowtop: [0xd6dfea, .9, 0], ice: [0x8fb4c8, .3, .1], bark: [0x4b3c30, .96, 0], cactus: [0x5a6e44, .9, 0], scrub: [0x7a704a, .96, 0], rock: [0x9a9a9a, .95, 0, 0, 6], rock2: [0x727272, .96, 0, 0, 6],
  // lights
  lampWarm: [0xffb463, .5, 0, 3.6, 1], lampCold: [0xa4d2ff, .5, 0, 3.4, 1], lampRed: [0xff4630, .5, 0, 3.4, 4], lampGreen: [0x74f0b4, .5, 0, 3, 1], energy: [0x74c0ff, .5, 0, 3.6, 1], window: [0xffbe72, .3, 0, 1.7, 5], windowCold: [0xa8ccf0, .3, 0, 1.4, 5], fire: [0xff7a28, .9, 0, 3, 0], navL: [0xff4630, .5, 0, 3, 4], navR: [0x5cf0a0, .5, 0, 3, 4], sign: [0xff9a58, .5, 0, 1.6, 1], signCold: [0x68b4e4, .5, 0, 1.6, 1],
};
export const MAT_ID = Object.fromEntries(Object.keys(MATS).map((k, i) => [k, i]));

const I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; // 3x3 row-major rotation/scale, then translation
const mul = (a, b) => [a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8], a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8], a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  a[0] * b[9] + a[1] * b[10] + a[2] * b[11] + a[9], a[3] * b[9] + a[4] * b[10] + a[5] * b[11] + a[10], a[6] * b[9] + a[7] * b[10] + a[8] * b[11] + a[11]];
const app = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[9], m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + m[10], m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + m[11]];
/** rotation order Y * X * Z, like the aircraft themselves */
function xform(at = [0, 0, 0], rot = [0, 0, 0], s = 1) {
  const [x, y, z] = rot, a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z), S = Array.isArray(s) ? s : [s, s, s];
  return [(c * e + d * b * f) * S[0], (d * b * e - c * f) * S[1], d * a * S[2], a * f * S[0], a * e * S[1], -b * S[2], (c * b * f - d * e) * S[0], (d * f + c * b * e) * S[1], c * a * S[2], at[0], at[1], at[2]];
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class ModelKit {
  /** tess = longest edge allowed in the mesh (big buildings need vertices to crumple); 0 = leave as modelled */
  constructor(seed = 1, tess = 0) { this.rng = new RNG(seed); this.tess = tess; this.parts = []; this.mounts = {}; this.M = I; this.stack = []; this.flip = false; this.mat = 'steel'; this.part('body'); }

  // ---------------------------------------------------------------- structure
  /** starts (or returns to) a named part; everything built afterwards belongs to it. pivot in model space. parent defaults to 'body'.
   *  breakAt: 0..1 damage at which the part tears off and flies away (it is also thrown off when the thing is destroyed) */
  part(name, { parent = name === 'body' ? null : 'body', pivot = [0, 0, 0], breakAt = 0 } = {}) {
    let p = this.parts.find(q => q.name === name); if (!p) { p = { name, parent, pivot: app(this.M, pivot), breakAt, P: [], N: [], T: [], F: [] }; this.parts.push(p); } this.cur = p; return this;
  }
  /** a named point with a direction, e.g. a muzzle or an exhaust nozzle; belongs to the current part */
  mount(name, pos, dir = [0, 0, 1]) { const o = app(this.M, [0, 0, 0]); this.mounts[name] = { part: this.cur.name, p: app(this.M, pos), d: norm(sub(app(this.M, dir), o)) }; return this; }
  m(name) { if (!(name in MATS)) throw new Error('unknown material ' + name); this.mat = name; return this; }
  /** local coordinate system for everything inside fn. rot in radians [x,y,z] */
  at(pos, rot, fn, scale = 1) { if (typeof rot === 'function') { fn = rot; rot = [0, 0, 0]; } this.stack.push([this.M, this.flip]); this.M = mul(this.M, xform(pos, rot, scale)); fn(this); [this.M, this.flip] = this.stack.pop(); return this; }
  /** builds fn twice, once mirrored in x: fn(k, 'L') then fn(k, 'R'). Build the LEFT side (+x) */
  mirror(fn) { fn(this, 'L'); this.stack.push([this.M, this.flip]); this.M = mul(this.M, [-1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); this.flip = !this.flip; fn(this, 'R'); [this.M, this.flip] = this.stack.pop(); return this; }

  // ---------------------------------------------------------------- faces
  _v(p, n, m) { const c = this.cur, w = app(this.M, p), o = [this.M[0] * n[0] + this.M[1] * n[1] + this.M[2] * n[2], this.M[3] * n[0] + this.M[4] * n[1] + this.M[5] * n[2], this.M[6] * n[0] + this.M[7] * n[1] + this.M[8] * n[2]], q = norm(o); c.P.push(w[0], w[1], w[2]); c.N.push(q[0], q[1], q[2]); c.T.push(m); return c.P.length / 3 - 1; }
  _t(a, b, c) { if (this.flip) this.cur.F.push(a, c, b); else this.cur.F.push(a, b, c); }
  _mat(o) { const n = (o && o.m) || this.mat; if (!(n in MATS)) throw new Error('unknown material ' + n); return MAT_ID[n] + (MATS[n][4] === 5 ? this.rng.next() * .98 : 0); }
  /** flat convex polygon, counter-clockwise seen from outside */
  face(pts, o) { const n = norm(pts.length > 3 ? cross(sub(pts[2], pts[0]), sub(pts[3], pts[1])) : cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))), m = this._mat(o), v = pts.map(p => this._v(p, n, m)); for (let i = 2; i < v.length; i++) this._t(v[0], v[i - 1], v[i]); return this; }

  // ---------------------------------------------------------------- solids. Options everywhere: m (material), at [x,y,z] = centre, rot [x,y,z]
  _in(o, fn) { if (o && (o.at || o.rot)) this.at(o.at || [0, 0, 0], o.rot || [0, 0, 0], fn); else fn(); return this; }
  /** box w (x), h (y), d (z). bevel = chamfer width on all edges; top [sx, sz] scales the upper face (tapered armour), shift [x, z] moves it. base: true = `at` is the middle of the underside instead of the centre */
  box(w, h, d, o = {}) {
    return this._in(o, () => {
      const x = w / 2, y = h / 2, z = d / 2, b = Math.min(o.bevel || 0, x * .9, y * .9, z * .9), T = o.top || [1, 1], H = o.shift || [0, 0], up = o.base ? y : 0;
      const f = (px, py, pz) => { const u = py / h + .5; return [px * (1 + (T[0] - 1) * u) + H[0] * u, py + up, pz * (1 + (T[1] - 1) * u) + H[1] * u]; };
      if (!b) { const c = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map(q => f(q[0] * x, q[1] * y, q[2] * z)); for (const q of [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]]) if (!(o.open && q[0] === 0 && q[1] === 1)) this.face(q.map(i => c[i]), o); return; }
      const V = (sx, sy, sz, ax) => f(sx * (ax === 0 ? x : x - b), sy * (ax === 1 ? y : y - b), sz * (ax === 2 ? z : z - b));
      for (const s of [1, -1]) { const g = (a, l) => s > 0 ? l : l.reverse(); this.face(g(0, [V(s, -1, 1, 0), V(s, -1, -1, 0), V(s, 1, -1, 0), V(s, 1, 1, 0)]), o); this.face(g(1, [V(-1, s, 1, 1), V(1, s, 1, 1), V(1, s, -1, 1), V(-1, s, -1, 1)]), o); this.face(g(2, [V(-1, -1, s, 2), V(1, -1, s, 2), V(1, 1, s, 2), V(-1, 1, s, 2)]), o); }
      const q = (a, b, c, d, ref) => { const n = cross(sub(b, a), sub(c, a)); this.face(n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] > 0 ? [a, b, c, d] : [a, d, c, b], o); }, t = (a, b, c, ref) => { const n = cross(sub(b, a), sub(c, a)); this.face(n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] > 0 ? [a, b, c] : [a, c, b], o); };
      for (const s of [1, -1]) for (const r of [1, -1]) { q(V(s, r, 1, 0), V(s, r, -1, 0), V(s, r, -1, 1), V(s, r, 1, 1), [s, r, 0]); q(V(s, 1, r, 0), V(s, -1, r, 0), V(s, -1, r, 2), V(s, 1, r, 2), [s, 0, r]); q(V(1, s, r, 1), V(-1, s, r, 1), V(-1, s, r, 2), V(1, s, r, 2), [0, s, r]); for (const u of [1, -1]) t(V(s, r, u, 0), V(s, r, u, 1), V(s, r, u, 2), [s, r, u]); }
    });
  }
  /** cylinder / cone / hexagonal post: r0 radius at the start, r1 at the end, length h along axis ('y' up, 'z' forward, 'x' left). n sides (default 12); flat: faceted; open: no caps */
  cyl(r0, r1, h, o = {}) {
    const n = o.n || 12, ax = o.axis || 'y', rot = ax === 'z' ? [Math.PI / 2, 0, 0] : ax === 'x' ? [0, 0, -Math.PI / 2] : null, off = o.base ? h / 2 : 0;
    return this._in(o, () => { const go = () => {
      const a0 = o.phase ?? (o.flat ? Math.PI / n : 0), P = (i, r, y) => { const a = a0 + i / n * Math.PI * 2; return [Math.sin(a) * r, y + off, Math.cos(a) * r]; }, k = (r0 - r1) / h, m = this._mat(o);
      if (o.flat) for (let i = 0; i < n; i++) { if (r1 < 1e-4) this.face([P(i, r0, -h / 2), P(i + 1, r0, -h / 2), [0, h / 2 + off, 0]], o); else if (r0 < 1e-4) this.face([[0, off - h / 2, 0], P(i + 1, r1, h / 2), P(i, r1, h / 2)], o); else this.face([P(i, r0, -h / 2), P(i + 1, r0, -h / 2), P(i + 1, r1, h / 2), P(i, r1, h / 2)], o); }
      else { const lo = [], hi = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2, nn = [Math.sin(a), k, Math.cos(a)]; lo.push(this._v(P(i, r0, -h / 2), nn, m)); hi.push(this._v(P(i, r1, h / 2), nn, m)); } for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (r0 > 1e-4) this._t(lo[i], lo[j], hi[r1 > 1e-4 ? j : i]); if (r1 > 1e-4) this._t(lo[i], hi[j], hi[i]); } }
      const oc = o.cap ? { m: o.cap } : o; if (!o.open) { if (r1 > 1e-4) this.face([...Array(n).keys()].map(i => P(i, r1, h / 2)), oc); if (r0 > 1e-4) this.face([...Array(n).keys()].map(i => P(n - i, r0, -h / 2)), o.capStart ? { m: o.capStart } : o); } };
      if (rot) this.at([0, 0, 0], rot, go); else go(); });
  }
  /** smooth or faceted ball; h: 0..1 keeps only the upper part (dome) */
  ball(r, o = {}) {
    const n = o.n || 12, k = Math.max(2, Math.round((o.half ? .25 : .5) * n)), s = o.scale || [1, 1, 1];
    return this._in(o, () => { const top = Math.PI / 2, bot = o.half ? 0 : -Math.PI / 2, m = this._mat(o), R = []; for (let j = 0; j <= k; j++) { const e = bot + (top - bot) * j / k, row = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; row.push([[q[0] * r * s[0], q[1] * r * s[1], q[2] * r * s[2]], [q[0] / s[0], q[1] / s[1], q[2] / s[2]]]); } R.push(row); }
      if (o.flat) { for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n, a = R[j][i][0], b = R[j][l][0], c = R[j + 1][l][0], d = R[j + 1][i][0]; if (j === k - 1) this.face([a, b, c], o); else if (j === 0 && !o.half) this.face([a, c, d], o); else this.face([a, b, c, d], o); } }
      else { const V = R.map(q => q.map(([p, nn]) => this._v(p, nn, m))); for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n; if (j > 0 || o.half) this._t(V[j][i], V[j][l], V[j + 1][l]); if (j < k - 1) this._t(V[j][i], V[j + 1][l], V[j + 1][i]); } }
      if (o.half) this.face(R[0].map(q => q[0]).reverse(), o); });
  }
  /** cross-section for loft(): chamfered rectangle in the x-y plane at z. w, h full size; c = chamfer (absolute) or [x, y]; y, x = centre. top = width factor of the upper edge, bot = of the lower edge. Always 8 points */
  sec(z, w, h, { x = 0, y = 0, c = .25 * Math.min(w, h), top = 1, bot = 1 } = {}) { const a = w / 2, b = h / 2, cx = Math.min(Array.isArray(c) ? c[0] : c, a), cy = Math.min(Array.isArray(c) ? c[1] : c, b), T = a * top, B = a * bot; return [[x + B, y - b + cy, z], [x + T, y + b - cy, z], [x + T - cx * top, y + b, z], [x - T + cx * top, y + b, z], [x - T, y + b - cy, z], [x - B, y - b + cy, z], [x - B + cx * bot, y - b, z], [x + B - cx * bot, y - b, z]]; }
  /** round cross-section with n points */
  ring(z, r, { x = 0, y = 0, n = 10, sx = 1, sy = 1, phase = 0 } = {}) { return [...Array(n).keys()].map(i => { const a = phase + i / n * Math.PI * 2; return [x + Math.cos(a) * r * sx, y + Math.sin(a) * r * sy, z]; }); }
  /** skin through cross-sections (all with the same number of points, ordered counter-clockwise seen from the end = from larger z). smooth: rounded shading ACROSS the sections. mats: material per face strip [name or null ...] */
  loft(secs, o = {}) {
    return this._in(o, () => { const n = secs[0].length, S = secs[0][0][2] <= secs[secs.length - 1][0][2] ? secs : [...secs].reverse(); // along +z
      if (o.smooth) { const m = this._mat(o), V = S.map((r, j) => r.map((p, i) => { const a = r[(i + 1) % n], b = r[(i + n - 1) % n], u = S[Math.min(S.length - 1, j + 1)][i], d = S[Math.max(0, j - 1)][i]; return this._v(p, norm(cross(sub(a, b), sub(u, d))), m); })); for (let j = 0; j + 1 < S.length; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n; this._t(V[j][i], V[j][l], V[j + 1][l]); this._t(V[j][i], V[j + 1][l], V[j + 1][i]); } }
      else for (let j = 0; j + 1 < S.length; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n, q = [S[j][i], S[j][l], S[j + 1][l], S[j + 1][i]], mm = o.mats && o.mats[i] ? { m: o.mats[i] } : o; if (len(sub(q[0], q[1])) < 1e-5) this.face([q[0], q[2], q[3]], mm); else if (len(sub(q[2], q[3])) < 1e-5) this.face([q[0], q[1], q[2]], mm); else { const flat = Math.abs(cross(sub(q[2], q[0]), sub(q[3], q[1])).reduce((s, c, a) => s + c * (q[1][a] - q[0][a]), 0)); if (flat < 1e-6) this.face(q, mm); else { this.face([q[0], q[1], q[2]], mm); this.face([q[0], q[2], q[3]], mm); } } }
      if (!o.open) { this.face([...S[0]].reverse(), o.capStart ? { m: o.capStart } : o); this.face(S[S.length - 1], o.capEnd ? { m: o.capEnd } : o); } });
  }
  /** extruded outline. pts: [[x, z] ...] (any winding, may be concave), from y0 to y1. bevel: chamfer of the upper rim. axis 'x': the outline is [z, y] and is extruded along x; axis 'z': [x, y] along z */
  prism(pts, y0, y1, o = {}) {
    let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const ax = o.axis || 'y', L = (area > 0) === (ax === 'y') ? [...pts].reverse() : pts, at = ax === 'y' ? (p, h) => [p[0], h, p[1]] : ax === 'x' ? (p, h) => [h, p[1], p[0]] : (p, h) => [p[0], p[1], h], b = o.bevel || 0, n = L.length, inw = b ? inset(L, b) : L; const rev = ax === 'x';
    return this._in(o, () => { const F = (q, oo) => this.face(rev ? [...q].reverse() : q, oo), tri = earcut(L), y2 = y1 - b;
      for (let i = 0; i < n; i++) { const p = L[i], q = L[(i + 1) % n]; F([at(p, y0), at(q, y0), at(q, y2), at(p, y2)], o.side ? { m: o.side } : o); if (b) F([at(p, y2), at(q, y2), at(inw[(i + 1) % n], y1), at(inw[i], y1)], o); }
      for (const [a, c, d] of tri) { F([at(inw[a], y1), at(inw[c], y1), at(inw[d], y1)], o); F([at(L[d], y0), at(L[c], y0), at(L[a], y0)], o.under ? { m: o.under } : o); } });
  }
  /** wing, fin or blade: root and tip profile given as [xOrY, zLead, zTrail, thickness, height]; spans along x (left wing). A diamond-section slab with sharp leading and trailing edges. up: true = a vertical fin that spans along y (then height = x offset) */
  wing(st, o = {}) {
    return this._in(o, () => { const P = (s, u, v) => { const z = s[1] + (s[2] - s[1]) * u, y = (s[4] || 0) + v * s[3] / 2; return o.up ? [y, s[0], z] : [s[0], y, z]; }, R = st.map(s => [P(s, 0, .12), P(s, .28, 1), P(s, .72, .9), P(s, 1, .1), P(s, 1, -.1), P(s, .72, -.9), P(s, .28, -1), P(s, 0, -.12)]), n = 8;
      const F = q => { const m = o.edge && (q.e === 0 || q.e === 7 || q.e === 6) ? { m: o.edge } : o; const p = o.up ? [...q].reverse() : q; this.face([p[0], p[1], p[2]], m); this.face([p[0], p[2], p[3]], m); };
      for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n, q = [R[j][l], R[j][i], R[j + 1][i], R[j + 1][l]]; q.e = i; F(q); }
      const cap = (r, f) => this.face((f !== !!o.up) ? r : [...r].reverse(), o); cap(R[0], true); cap(R[R.length - 1], false); });
  }
  /** round pipe or cable through points */
  tube(pts, r, o = {}) {
    const n = o.n || 6, m = this._mat(o), V = []; let up = [0, 1, 0]; pts.forEach((p, i) => { const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])); if (Math.abs(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) > .9) up = Math.abs(d[1]) > .7 ? [1, 0, 0] : [0, 1, 0]; const a = norm(cross(up, d)), b = cross(d, a); up = b; V.push([...Array(n).keys()].map(k => { const t = k / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nn = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]; return [[p[0] + nn[0] * r, p[1] + nn[1] * r, p[2] + nn[2] * r], nn]; })); });
    const W = V.map(q => q.map(([p, nn]) => this._v(p, nn, m))); for (let j = 0; j + 1 < W.length; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n; this._t(W[j][i], W[j][l], W[j + 1][l]); this._t(W[j][i], W[j + 1][l], W[j + 1][i]); }
    this.face(V[0].map(q => q[0]).reverse(), o); this.face(V[V.length - 1].map(q => q[0]), o); return this;
  }
  /** square bar from a to b (girders, struts, railings) */
  bar(a, b, w, o = {}) { const d = sub(b, a), L = len(d), y = Math.atan2(d[0], d[2]), p = -Math.asin(clamp(d[1] / L, -1, 1)); return this.box(w, o.h || w, L, { ...o, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [p, y, 0] }); }
  /** open lattice mast or girder between two points: 4 chords + diagonals. w = width at a, w2 at b, step = panel length, t = bar thickness */
  truss(a, b, w, o = {}) {
    const d = sub(b, a), L = len(d), w2 = o.w2 ?? w, t = o.t || .08, y = Math.atan2(d[0], d[2]), p = -Math.asin(clamp(d[1] / L, -1, 1)), n = Math.max(1, Math.round(L / (o.step || Math.max(w, .8))));
    return this.at(a, [p, y, 0], () => { const c = (i, k) => { const s = (w + (w2 - w) * k / n) / 2; return [i & 1 ? s : -s, i & 2 ? s : -s, L * k / n]; }; for (const i of [0, 1, 3, 2]) this.bar(c(i, 0), c(i, n), t, o); const E = [[0, 1], [1, 3], [3, 2], [2, 0]]; for (let k = 0; k < n; k++) for (const [i, j] of E) { this.bar(k & 1 ? c(j, k) : c(i, k), k & 1 ? c(i, k + 1) : c(j, k + 1), t * .75, o); if (k) this.bar(c(i, k), c(j, k), t * .75, o); } });
  }
  /** row of window panes on a wall: centre of the row, direction the wall faces ('+z','-z','+x','-x'), number, pitch, pane size */
  windows(at, face, n, pitch, w, h, o = {}) { const v = { '+z': [0, 1], '-z': [0, -1], '+x': [1, 0], '-x': [-1, 0] }[face], m = o.m || 'window'; for (let i = 0; i < n; i++) { const s = (i - (n - 1) / 2) * pitch; this.box(v[0] ? .06 : w, h, v[0] ? w : .06, { m, at: [at[0] + (v[1] ? s : 0), at[1], at[2] + (v[0] ? s : 0)] }); } return this; }

  // ---------------------------------------------------------------- finish
  /** -> { parts: [{name, parent (index), pivot, breakAt, pos, nor, col, mat, idx, tris}], index: name -> i, mounts } */
  build() {
    const index = {}; this.parts.forEach((p, i) => { index[p.name] = i; });
    const parts = this.parts.map((p, i) => { if (p.parent != null && !(p.parent in index)) throw new Error(`part ${p.name}: unknown parent ${p.parent}`); if (p.parent != null && index[p.parent] >= i) throw new Error(`part ${p.name}: its parent ${p.parent} must be created first`); if (this.tess) tessellate(p, this.tess);
      const n = p.P.length / 3, pos = new Float32Array(p.P.length), nor = new Float32Array(p.N), col = new Uint8Array(n * 4), mat = new Uint8Array(n * 4); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let v = 0; v < n; v++) { for (let a = 0; a < 3; a++) { const w = p.P[v * 3 + a]; pos[v * 3 + a] = w - p.pivot[a]; lo[a] = Math.min(lo[a], w); hi[a] = Math.max(hi[a], w); } writeMat(p.T[v], col, mat, v * 4); }
      return { name: p.name, parent: p.parent == null ? -1 : index[p.parent], pivot: p.pivot, breakAt: p.breakAt, pos, nor, col, mat, idx: n > 65535 ? new Uint32Array(p.F) : new Uint16Array(p.F), tris: p.F.length / 3, lo, hi }; });
    for (const [k, m] of Object.entries(this.mounts)) m.i = index[m.part]; return { parts, index, mounts: this.mounts };
  }
}
/** vertex attributes of a material: colour (sRGB) + ambient occlusion, and roughness, metalness, emission / 8, channel * 32 + chance */
export function writeMat(t, col, mat, o, ao = 255) { const id = Math.floor(t), M = MATS_LIST[id]; col[o] = M[0] >> 16; col[o + 1] = M[0] >> 8 & 255; col[o + 2] = M[0] & 255; col[o + 3] = ao; mat[o] = M[1] * 255; mat[o + 1] = M[2] * 255; mat[o + 2] = Math.min(255, (M[3] || 0) * 32); mat[o + 3] = (M[4] || 0) * 32 + Math.floor((t - id) * 31); }
const MATS_LIST = Object.values(MATS);

function tessellate(p, L) { // splits the longest edge until every triangle fits; vertices are not shared, so there are never cracks that show (neighbours split at the same middle)
  const st = []; for (let i = 0; i < p.F.length; i += 3) st.push([p.F[i], p.F[i + 1], p.F[i + 2]]); const out = [], D = (a, b) => Math.hypot(p.P[a * 3] - p.P[b * 3], p.P[a * 3 + 1] - p.P[b * 3 + 1], p.P[a * 3 + 2] - p.P[b * 3 + 2]);
  while (st.length) { const [a, b, c] = st.pop(), x = D(a, b), y = D(b, c), z = D(c, a), m = Math.max(x, y, z); if (m <= L || p.P.length > 180000) { out.push(a, b, c); continue; } const s = m === x ? [a, b, c] : m === y ? [b, c, a] : [c, a, b], n = p.P.length / 3; for (let k = 0; k < 3; k++) { p.P.push((p.P[s[0] * 3 + k] + p.P[s[1] * 3 + k]) / 2); p.N.push((p.N[s[0] * 3 + k] + p.N[s[1] * 3 + k]) / 2); } p.T.push(p.T[s[0]]); st.push([s[0], n, s[2]], [n, s[1], s[2]]); }
  p.F = out;
}
function inset(L, b) { const n = L.length; return L.map((p, i) => { const a = L[(i + n - 1) % n], c = L[(i + 1) % n], e = [p[0] - a[0], p[1] - a[1]], f = [c[0] - p[0], c[1] - p[1]], le = Math.hypot(...e), lf = Math.hypot(...f), sg = Math.sign(areaOf(L)), n1 = [-e[1] / le * sg, e[0] / le * sg], n2 = [-f[1] / lf * sg, f[0] / lf * sg], k = b / Math.max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k]; }); }
const areaOf = L => { let s = 0; L.forEach((p, i) => { const q = L[(i + 1) % L.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s; };
/** ear clipping; returns index triples in the winding of the outline */
function earcut(L) {
  const s = Math.sign(areaOf(L)), id = L.map((_, i) => i), out = [], X = (a, b, c) => ((L[b][0] - L[a][0]) * (L[c][1] - L[a][1]) - (L[b][1] - L[a][1]) * (L[c][0] - L[a][0])) * s; let guard = 999;
  while (id.length > 3 && guard--) { let done = false; for (let i = 0; i < id.length; i++) { const a = id[(i + id.length - 1) % id.length], b = id[i], c = id[(i + 1) % id.length]; if (X(a, b, c) <= 1e-9 || id.some(q => q !== a && q !== b && q !== c && X(a, b, q) >= 0 && X(b, c, q) >= 0 && X(c, a, q) >= 0)) continue; out.push([a, b, c]); id.splice(i, 1); done = true; break; } if (!done) { id.splice(0, 1); } } if (id.length === 3) out.push(id); return out;
}
