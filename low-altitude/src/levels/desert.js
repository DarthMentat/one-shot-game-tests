// 2. THE IRON BADLANDS: late afternoon in a sandstone desert. A branching canyon with a road on its floor splits the map; north of it an open pit mine, a refinery with its power station and a solar field, south of it a fortified vehicle depot, the open plain of the landship and an old airstrip.
import { SURF, lerp, smooth } from './build.js';
import { CATALOG } from '../catalog.js';
import { MODELS } from '../models/index.js';

// ---------------------------------------------------------------- kinds only this battlefield has: a solar tracker, the elevated pipeline (trestle piece, variant 1 = end that bends into the ground; long span) and the bucket wheel excavator of the mine
const own = (kind, w, h, d, o, build) => { CATALOG[kind] = { w, h, d, hp: 0, wreckH: .3, lamps: [], kind, group: 'IND', ...o }; MODELS[kind] = build; };
own('solar', 4.8, 2.3, 2.4, { hp: 7, score: 15, wreckH: .25, hulls: [[0, 1.3, 0, 2.3, .8, .9]] }, k => {
  const T = 'darksteel'; for (const x of [-1.5, 1.5]) k.box(.6, .16, .6, { m: 'concrete', at: [x, .08, 0] }).cyl(.11, .09, 1.2, { m: T, at: [x, .7, 0], n: 8 }).bar([x, .3, 0], [x, 1.25, -.55], .08, { m: T }); k.box(.4, .6, .3, { m: 'plaster', at: [2.0, .3, -.6] });
  k.cyl(.1, .1, 4.5, { m: 'steel', at: [0, 1.28, 0], axis: 'x', n: 8 }); k.part('panel', { pivot: [0, 1.3, 0], breakAt: .5 });
  k.at([0, 1.42, 0], [.56, 0, 0], () => { k.box(4.7, .09, 2.5, { m: 'darksteel' }); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) k.box(1.1, .05, 1.16, { m: 'blue', at: [(i - 1.5) * 1.16, .06, (j - .5) * 1.22] }).box(.05, .03, 1.16, { m: 'steel', at: [(i - 1.5) * 1.16, .09, (j - .5) * 1.22] }); for (const x of [-1.5, 0, 1.5]) k.box(.09, .12, 2.3, { m: T, at: [x, -.1, 0] }); });
});
const lines = (k, v) => { if (v) { for (const [x, r, m, z] of [[-.46, .36, 'plaster', -2.4], [.4, .3, 'rust', -1.7]]) { k.tube([[x, 4.4, 4], [x, 4.4, z + .7], [x, 4.2, z + .2], [x, 3.7, z], [x, .2, z]], r, { m, n: 10 }); for (const y of [.5, 2.2, 3.5]) k.cyl(r + .08, r + .08, .16, { m: 'darksteel', at: [x, y, z], n: 10 }); } k.box(2.6, .4, 2.6, { m: 'concrete2', at: [0, .16, -2.1] }).box(.5, .9, .6, { m: 'ochre', at: [1, .7, -2.6], bevel: .05 }); return; } for (const [x, y, r, m] of [[-.46, 4.42, .36, 'plaster'], [.4, 4.38, .3, 'rust'], [.02, 4.92, .13, 'copper']]) { k.cyl(r, r, 7.98, { m, at: [x, y, 0], axis: 'z', n: 10 }); for (const z of [-3.92, -1.3, 1.3, 3.92]) k.cyl(r + .07, r + .07, .14, { m: 'darksteel', at: [x, y, z], axis: 'z', n: 10 }); } k.box(.3, .3, .5, { m: 'red', at: [.4, 4.75, 2.1], bevel: .05 }); };
own('pipeline', 2.2, 5.1, 8, { hp: 48, score: 20, link: 8, volatile: 1.5, wreckH: .3, hulls: [[0, 4.45, 0, .95, .5, 4], [0, 1.9, 0, .7, 1.9, .3]] }, (k, v) => {
  const T = 'darksteel'; for (const s of [-1, 1]) k.box(.6, .3, .7, { m: 'concrete2', at: [s * .95, .1, 0] }).bar([s * .95, .1, 0], [s * .6, 4, 0], .2, { m: T }).bar([-s * .85, 1, 0], [s * .7, 2.7, 0], .1, { m: T }); for (const y of [1.1, 2.7]) k.box(1.8, .12, .12, { m: T, at: [0, y, 0] }); for (const z of [-2.6, 0, 2.6]) if (!v || z >= 0) k.box(2, .16, .22, { m: T, at: [0, 3.96, z] }); for (const s of [-1, 1]) k.box(.14, .2, v ? 5 : 7.9, { m: 'steel', at: [s * .86, 3.92, v ? 1.45 : 0] }).bar([s * .6, 2.8, 0], [s * .8, 3.85, 2.4], .1, { m: T }).bar([s * .6, 2.8, 0], [s * .8, 3.85, -2.4], .1, { m: T }); lines(k, v);
});
own('pipespan', 2.2, 5.6, 8, { hp: 48, score: 20, link: 8, volatile: 1.5, wreckH: .3, hulls: [[0, 4.5, 0, 1.05, .7, 4]] }, k => {
  const T = 'rust'; for (const s of [-1, 1]) { for (const y of [3.82, 5.4]) k.box(.16, .16, 7.98, { m: T, at: [s, y, 0] }); for (let i = 0; i < 4; i++) k.bar([s, i & 1 ? 5.4 : 3.82, i * 2 - 4], [s, i & 1 ? 3.82 : 5.4, i * 2 - 2], .11, { m: T }).box(.12, 1.6, .12, { m: T, at: [s, 4.6, i * 2 - 3.94] }); } for (let i = 0; i < 4; i++) k.box(2, .12, .14, { m: T, at: [0, 5.4, i * 2 - 3] }).box(2, .14, .2, { m: T, at: [0, 3.88, i * 2 - 3] }); lines(k);
});
own('excavator', 5, 7.4, 15, { machine: 1, hulls: [[0, 1.6, -2, 2.1, 1.6, 2.6], [0, 5, -2.4, 1.2, 2, 1.6], [0, 4.4, 3.4, .5, .5, 3.2]], lamps: [[1.3, 4, .8, 'flood'], [0, 7.2, -2.4, 'red'], [-1.2, 3.4, -5.4, 'work']] }, k => {
  const M = 'ochre', T = 'darksteel'; for (const s of [-1, 1]) { k.prism([[-4.6, .35], [-4.1, 0], [.1, 0], [.6, .35], [.6, .8], [.1, 1.15], [-4.1, 1.15], [-4.6, .8]], s * 1.8 - .5, s * 1.8 + .5, { axis: 'x', m: 'tread' }); k.box(.3, .5, 3.6, { m: T, at: [s * 1.2, .7, -2] }); } for (const s of [-1, 1]) { k.box(1.2, .12, 4.4, { m: M, at: [s * 1.8, 1.24, -2] }); for (let i = 0; i < 4; i++) k.cyl(.3, .3, .1, { m: 'steel', at: [s * 2.32, .55, -3.7 + i * 1.15], axis: 'x', n: 10 }); } k.box(3, .5, 3.4, { m: M, at: [0, 1.2, -2], bevel: .08 }).cyl(1.5, 1.4, .5, { m: 'steel', at: [0, 1.65, -2], n: 16 });
  k.part('top', { pivot: [0, 1.9, -2] }); k.box(2.8, .35, 5, { m: M, at: [0, 2.1, -2.2], bevel: .05 }).box(2.4, 1.6, 2.6, { m: 'rust', at: [0, 3.05, -3], bevel: .08 }).box(2.6, .12, 2.8, { m: 'roof', at: [0, 3.9, -3] }).box(1, 1.1, 1.1, { m: M, at: [1.2, 3, -.3], bevel: .06 }).box(.9, .5, .08, { m: 'window', at: [1.2, 3.2, .28] }).box(.08, .5, .8, { m: 'window', at: [1.72, 3.2, -.3] }); for (const z of [-3.7, -2.9]) k.box(.05, .5, .5, { m: 'window', at: [1.23, 3.2, z] }).box(.05, .5, .5, { m: 'window', at: [-1.23, 3.2, z] });
  for (const s of [-1, 1]) k.bar([s * .9, 3.8, -1.6], [s * .25, 7, -2.4], .2, { m: M }).bar([s * .9, 3.8, -4], [s * .25, 7, -2.4], .2, { m: M }).bar([s * .25, 7, -2.4], [s * .45, 4.4, 5.6], .07, { m: 'steel' }).bar([s * .25, 7, -2.4], [s * .6, 3.6, -6.6], .07, { m: 'steel' }); k.cyl(.3, .3, .8, { m: 'steel', at: [0, 7, -2.4], axis: 'x', n: 10 });
  k.truss([0, 3.3, -.6], [0, 4.2, 5.4], .9, { m: M, t: .11, step: 1.1 }).box(.5, .08, 6, { m: 'rubber', at: [0, 3.9, 2.5], rot: [-.15, 0, 0] }); k.truss([0, 3.4, -4.2], [0, 3.6, -7.2], .9, { m: M, t: .1, step: 1 }); k.box(1.8, 1.2, 1.2, { m: 'concrete2', at: [0, 3.3, -6.8], bevel: .08 }).box(1.9, .2, 1.3, { m: 'foeMark', at: [0, 3.8, -6.8] });
  k.part('wheel', { parent: 'top', pivot: [0, 4.1, 6] }); k.cyl(1.5, 1.5, .5, { m: 'steel', at: [0, 4.1, 6], axis: 'x', n: 16 }).cyl(.5, .5, .9, { m: T, at: [0, 4.1, 6], axis: 'x', n: 10 }).cyl(1.1, 1.1, .6, { m: 'rust', at: [0, 4.1, 6], axis: 'x', n: 16 }); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; k.box(.8, .5, .42, { m: i & 1 ? M : T, at: [0, 4.1 + Math.cos(a) * 1.65, 6 + Math.sin(a) * 1.65], rot: [a, 0, 0], top: [1, .5] }); }
  return { anim(e, P) { const t = e.run || 0; P.wheel.rx = t * .9; P.top.ry = Math.sin(t * .12) * .5; } };
});

// ---------------------------------------------------------------- helpers
/** smooth curve through points of any dimension, about `step` apart */
const curve = (P, step = 3) => { const out = []; for (let i = 0; i + 1 < P.length; i++) { const b = P[i], c = P[i + 1], a = P[i - 1] || b, d = P[i + 2] || c, m = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let k = 0; k < m; k++) { const t = k / m; out.push(b.map((v, j) => .5 * (2 * v + (c[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * t * t + (3 * v - a[j] - 3 * c[j] + d[j]) * t * t * t))); } } out.push(P[P.length - 1]); return out; };
const near = { d: 0, w: 0, y: 0 };
/** circles around every 8 segments (half width included), so that far stretches are skipped */
const blocks = C => { const out = []; for (let i = 1; i < C.length; i += 8) { const P = C.slice(i - 1, i + 8), x = P.reduce((s, p) => s + p[0], 0) / P.length, z = P.reduce((s, p) => s + p[1], 0) / P.length; out.push({ x, z, r: Math.max(...P.map(p => Math.hypot(p[0] - x, p[1] - z))) + Math.max(...P.map(p => p[2] || 0)) + 1e-6 }); } return out; };
/** distance to a curve (minus its half width [2]), at most lim; near.y = its height [3] there */
const dist = (C, x, z, lim = 1e9) => { near.d = lim; const bl = C.blocks || (C.blocks = blocks(C)); for (let i = 1; i < C.length; i++) { if (i % 8 === 1) { const k = bl[i >> 3], m = near.d + k.r, p = x - k.x, q = z - k.z; if (m <= 0 || p * p + q * q > m * m) { i += 7; continue; } } const a = C[i - 1], b = C[i], u = b[0] - a[0], v = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * u + (z - a[1]) * v) / (u * u + v * v))), ex = x - a[0] - u * t, ez = z - a[1] - v * t, wd = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t, m = near.d + wd, q = ex * ex + ez * ez; if (m <= 0 || q >= m * m) continue; const d = Math.sqrt(q) - wd; if (d < near.d) { near.d = d; near.y = lerp(a[3] || 0, b[3] || 0, t); } } return near.d; };
/** point and normal of a curve where it passes nearest to x, z */
const cross = (C, x, z) => { let k = 1, m = 1e9; for (let i = 1; i < C.length - 1; i++) { const d = Math.hypot(C[i][0] - x, C[i][1] - z); if (d < m) { m = d; k = i; } } const a = C[k - 1], b = C[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x: C[k][0], z: C[k][1], nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }; };

export default function desert(B) {
  const R = B.rng, n = B.noise, j = a => R.range(-a, a), PL = 3.4, FL = -3.2, PI = Math.PI;
  // canyon: [x, z, half width of the floor, floor height]
  const main = curve([[-142, 30, 7, FL], [-108, 32, 7, FL], [-88, 28, 8, FL], [-64, 18 + j(1.5), 6.4, FL], [-42, 24 + j(1.5), 6, FL], [-20, 13, 8.5, FL], [4, 15 + j(1), 8, FL], [26, 3 + j(1.5), 6.4, FL], [50, 10 + j(1.5), 6, FL], [76, 4, 6.5, FL], [104, 12, 7, FL], [142, 8, 7, FL]]);
  const mx = -58 + R.range(0, 2), mz = -54 + j(1.5), RM = 29, BW = 5, DROP = 2.8, PIT = -6.2; // open pit: centre, radius, bench width and height
  const north = curve([[-20, 13, 7, FL], [-25, -5, 6, FL], [-38, -22, 6, FL], [-46, -35, 6, FL]]), south = curve([[4, 15, 7, FL], [-3, 36, 6, FL], [-12, 56, 6, FL + 1], [-9, 72, 6.5, 0], [-6, 90, 9, PL]]), all = [main, north, south];
  const oil = curve([[37, -53], [30, -44], [22, -26], [17, -6], [15, 14], [18, 34], [20, 60], [19, 84], [24, 110], [30, 142]], 2);
  const mesas = [[-66, -8, 11, 10, 8], [4, -9, 11, 8.5, 8.4], [8, -77, 13.5, 11, 7.6], [-26 + j(1), 46, 8, 11, 8.2], [4, 57, 7, 8, 7.4]];
  const entry = Math.atan2(north.at(-1)[1] - mz, north.at(-1)[0] - mx), down = (PL - FL) / DROP; // the spiral bench passes the canyon mouth at the height of its floor
  const coil = (x, z) => { let a = (Math.atan2(z - mz, x - mx) - entry) / (2 * PI) + down; return a - Math.floor(a); };
  B.height((x, z) => {
    let h = PL + (n.fbm(x * .035, z * .035, 2) - .5) * 1.5 * smooth(3, 9, dist(oil, x, z, 9));
    const wob = (n.fbm(x * .11, z * .11, 3) - .5) * 5; for (const [a, b, rx, rz, top] of mesas) { const d = (Math.hypot((x - a) / rx, (z - b) / rz) - 1) * Math.min(rx, rz) + wob * .8 + (n.n(x * .05 + 3, z * .05) - .5) * 5; if (d < 5) h = Math.max(h, lerp(PL, top, .5 * smooth(3.4, 2, d) + .5 * smooth(.9, -.6, d))); }
    const edge = Math.max(smooth(97, 122, Math.abs(x) + wob), smooth(99, 122, Math.abs(z) + wob)); if (edge > 0) { let e = edge * (7 + 17 * n.ridge(x * .028 + 7, z * .028)), q = (e + (n.n(x * .06, z * .06) - .5) * 3) / 5, f = q - Math.floor(q); h += (Math.floor(q) + smooth(.3, .72, f)) * 5; } // stepped sandstone ridges round the map
    const r = Math.hypot(x - mx, z - mz); if (r < RM + 1) { const a = coil(x, z), u = (RM - r + wob * .12) / BW + a, i = Math.floor(u), f = u - i, lvl = q => PL - Math.max(0, q - a) * DROP; h = Math.min(h, Math.max(PIT, lerp(lvl(i - 1), lvl(i), smooth(0, .24, f)))); }
    for (const C of all) { const d = dist(C, x, z, 4.7 - wob * .35) + wob * .35, y = near.y; if (d < 4.6) { const k = .5 * smooth(0, 1.5, d) + .5 * smooth(2.4, 3.9, d), f = y + (n.n(x * .3, z * .3) - .5) * .4; h = Math.min(h, lerp(f, Math.max(f, h), k)); } }
    return h; });
  B.paint((x, z, h, s) => { const v = n.fbm(x * .06, z * .06, 3); return s > .72 ? SURF.rock : Math.hypot(x - mx, z - mz) < RM ? (v > .56 ? SURF.rubble : SURF.dirt) : h < PL - 1.6 ? (v > .5 ? SURF.sand : SURF.dirt) : h > PL + 2.4 ? (v > .56 ? SURF.rock : SURF.sand) : v > .57 ? SURF.dirt : v < .37 ? SURF.grass : SURF.sand; });

  // ---------------------------------------------------------------- roads, bridges, railway
  const c1 = cross(main, -53, 21), c2 = cross(main, 63, 7), c3 = cross(north, -31, -14), end = (c, s, l = 12) => [c.x + c.nx * s * l, c.z + c.nz * s * l], deck = c => B.road([end(c, 1), end(c, -1)], { y: 0, level: PL + .05, curve: false }).pts;
  const span = (c, s) => { const a = end(c, 1), b = end(c, -1); B.link('bridge', ...a, ...b, { y: PL - 4.7, kinds: ['bridge', 'bridgespan', 'bridge'], group: s }); return deck(c); };
  const A = { w: 2.8, kind: 'asphalt', surf: SURF.dirt };
  const sA = B.road([end(c1, 1), [-50, 41], [-38, 47 + j(1)], [-36.5, 62], [-30, 80], [-8, 85], [20, 77], [58, 75], [90, 72], [96, 50], [86, 28], end(c2, 1)], { ...A, lamps: 19, group: 'depot' }), sB = B.road([end(c2, -1), [57, -16], [52, -33], [32, -35], [8, -30], [-10, -27], end(c3, -1)], { ...A, lamps: 17, group: 'ref' }), sC = B.road([end(c3, 1), [-46, 1], end(c1, -1)], A);
  const loop = { pts: [...sA.pts, ...span(c2, 'ref'), ...sB.pts, ...span(c3, 'mine').reverse(), ...sC.pts, ...span(c1, 'depot').reverse()], loop: true, w: 2.8 }; loop.pts.push(loop.pts[0]); B.routes.push(loop);
  const floor = C => C.map(p => [p[0], p[1]]), wadi = B.road(floor(main).filter((p, i) => !(i % 5) || i === main.length - 1), { w: 2.4, kind: 'dirt', drape: false });
  // haul road: up the spiral bench out of the pit, through the northern canyon
  const spiral = []; for (let q = 0; q <= 22; q++) { const t = down + 1.05 * (1 - q / 22), a = entry + (t - down) * 2 * PI, r = RM - (t + .62) * BW; spiral.push([mx + Math.cos(a) * r, mz + Math.sin(a) * r]); }
  const haul = B.road([...spiral.slice(0, -1), ...floor(north).reverse().filter((p, i) => i % 3 === 1)], { w: 2.4, kind: 'dirt', drape: false }), wash = B.road([...floor(south).filter((p, i) => i % 4 === 3), [-8, 83]], { w: 2.4, kind: 'dirt', drape: false });
  const v = cross(main, -88, 28), rN = B.road([[-99, -142], [-97, -90], [-95, -50], [-94, -12], end(v, -1, 16)], { w: 2, kind: 'rail' }), rS = B.road([end(v, 1, 16), [-88, 62], [-91, 100], [-95, 142]], { w: 2, kind: 'rail' });
  B.link('viaduct', ...end(v, -1, 16), ...end(v, 1, 16), { y: PL - 7.9 }); const rail = { pts: [...rN.pts, ...B.road([end(v, -1, 16), end(v, 1, 16)], { y: 0, level: PL, curve: false }).pts, ...rS.pts], loop: false, w: 2 }; B.routes.push(rail);

  // ---------------------------------------------------------------- the elevated pipeline: from the southern border over the plain and the canyon to the refinery
  { let p = oil[0], i = 1; while (i < oil.length) { while (i < oil.length && Math.hypot(oil[i][0] - p[0], oil[i][1] - p[1]) < 8) i++; if (i >= oil.length) break; const l = Math.hypot(oil[i][0] - p[0], oil[i][1] - p[1]), q = [p[0] + (oil[i][0] - p[0]) * 8 / l, p[1] + (oil[i][1] - p[1]) * 8 / l], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, [X, Z] = B.T(x, z), h = B.h(x, z), over = h < PL - .5 || B.roads.some(r => r.pts.some(t => Math.hypot(t[0] - X, t[1] - Z) < r.w / 2 + 1.1));
    B.put(over ? 'pipespan' : 'pipeline', x, z, { variant: p === oil[0] ? 1 : 0, yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), y: over ? PL : Math.max(h, PL), over: true }); p = q; } }

  // ---------------------------------------------------------------- the canyon: arches, spires, a gate in the rock, a checkpoint
  const wall = (C, x, z, s, off) => { const c = cross(C, x, z), i = Math.min(...C.map((p, k) => Math.hypot(p[0] - c.x, p[1] - c.z) < .01 ? k : 1e3)), w = C[i][2] + off; return [c.x + c.nx * s * w, c.z + c.nz * s * w, c.yaw, Math.atan2(-c.nx * s, -c.nz * s)]; };
  for (const [C, x, z] of [[main, -69, 20], [main, 39, 6], [main, 91, 8], [south, -9, 47]]) { const c = cross(C, x, z); B.put('arch', c.x, c.z, { yaw: c.yaw, flat: false }); }
  for (const [k, C, x, z, s, o] of [['spire1', main, -34, 21, 1, -1.6], ['spire2', main, -43, 24, -1, -1], ['spire1', main, -11, 13, 1, -2.6], ['spire2', main, 27, 3, 1, -.8], ['spire1', main, 78, 4, -1, -.6], ['spire2', north, -27, -8, -1, -.6], ['spire2', main, -96, 31, 1, -.6], ['spire2', south, -11, 66, 1, 0]]) { const w = wall(C, x, z, s, o); B.put(k, w[0], w[1], { yaw: R.range(0, 6), soft: true, gap: -.3 }); }
  { const g = wall(main, 50, 10, -1, 1.2); B.put('bunkerdoor', g[0], g[1], { yaw: g[3], face: false, flat: false, y: FL - .1, group: 'ref' }); const e = wall(main, 50, 10, -1, -2.4); B.put('floodmast', e[0] + 4.5, e[1], { group: 'ref', soft: true }); B.put('crates', e[0] - 4.4, e[1], { soft: true }); }
  for (const [x, o] of [[-40, -1.6], [-24, -2], [8, -2]]) { const w = wall(main, x, 18, x < -30 ? 1 : -1, o); B.put('floodmast', w[0], w[1], { yaw: w[3], soft: true, group: 'mine' }); }
  { const w = wall(main, 2, 15, -1, -3.2); B.put('flak', w[0], w[1], { soft: true }); } B.put('flak', -38, 38, { soft: true });

  // ---------------------------------------------------------------- open pit mine
  const pit = (q, off = 0) => { const t = q, a = entry + (t - down) * 2 * PI, r = RM - (t + .62) * BW + off; return [mx + Math.cos(a) * r, mz + Math.sin(a) * r, -a]; }; // a point on the spiral bench, q = benches below the rim
  B.put('excavator', mx - .5, mz, { group: 'mine', yaw: R.range(-2.4, -.4), face: false, flat: false });
  for (const q of [.45, .75, 1.2, 1.6, 2.0]) { const [x, z, yw] = pit(q, .3); B.put(q === .75 || q === 1.6 ? 'conveyor' : q === 1.2 ? 'pump' : 'crates', x, z, { yaw: yw, soft: true, gap: 0, group: 'mine', flat: false }); }
  for (const q of [.3, .95, 1.4, 1.85, 2.9]) { const [x, z, yw] = pit(q, 1.2); B.put('floodmast', x, z, { yaw: yw - PI / 2, soft: true, group: 'mine', gap: 0 }); }
  B.road([[-10, -28], [-11, -40], [-12, -56], [-13, -72]], { w: 2.4, kind: 'dirt' });
  const pw1 = B.put('power', -19, -39 + j(.6), { group: 'mine' }); B.put('factory', -20, -50, { group: 'mine' }); for (let i = 0; i < 3; i++) B.put('silo', -24.6 + i * 3, -59.5, { group: 'mine', variant: i }); B.put('conveyor', -24, -67.5, { group: 'mine', yaw: PI / 2 + PI, face: false }); B.put('generator', -17, -65, { group: 'mine' }); B.put('containers', -19, -72, { variant: 1 }); B.put('floodmast', -14.4, -44, { group: 'mine' }); B.put('floodmast', -15.5, -57, { group: 'mine' });
  B.put('flak', -26, -32); B.put('laser', -21, -78); B.put('watchtower', -8, -47);

  // ---------------------------------------------------------------- refinery and power station
  B.flat(60, -66, 62, 44, { h: PL, soft: 6 });
  B.road([[52, -33], [54, -46], [54, -66], [54, -90]], { w: 2.6, kind: 'concrete', lamps: 14, group: 'ref' }); B.road([[54, -66], [72, -66], [94, -66]], { w: 2.6, kind: 'concrete', lamps: 14, group: 'ref' });
  B.put('refinery', 44.5, -56, { group: 'ref' }); B.put('refinery', 45, -73, { group: 'ref', variant: 1 }); B.put('pump', 37.6, -55, { group: 'ref' }); B.put('pipes', 44, -63.6, { group: 'ref' }); B.put('pipes', 44, -65.4, { group: 'ref', variant: 1 }); B.put('chimney', 49.6, -64.5, { group: 'ref' }); B.put('chimney', 49.6, -80, { group: 'ref' });
  for (const [x, z] of [[33.5, -64], [33.5, -70], [33.5, -76], [39, -82], [33.5, -82]]) B.put('tankfarm', x, z, { group: 'ref' }); B.put('floodmast', 37.6, -67, { group: 'ref' }); B.put('floodmast', 46, -83, { group: 'ref' });
  const pw2 = B.put('power', 78, -56, { group: 'ref' }); B.put('coolingtower', 76, -75, { group: 'ref' }); B.put('coolingtower', 85, -75.5, { group: 'ref' }); B.put('substation', 86.5, -56, { group: 'ref' }); B.put('factory', 64, -77, { group: 'ref', variant: 1 }); B.put('warehouse', 64, -87, { group: 'ref' }); B.put('generator', 78, -84, { group: 'ref' });
  for (const [x, z] of [[60, -57], [64, -57], [60, -52], [64, -52], [68.5, -54.5]]) B.put('fueltank', x, z, { group: 'ref' }); B.put('pipes', 63, -60.6, { variant: 2 }); B.put('floodmast', 71.6, -51, { group: 'ref' }); B.put('floodmast', 70, -70, { group: 'ref' }); B.put('silo', 92, -59, { group: 'ref' });
  B.put('flak', 70, -46.5); B.put('sam', 90, -50); B.put('flak', 58.4, -71); B.put('laser', 91, -84); B.put('watchtower', 36, -48);

  // ---------------------------------------------------------------- solar field: rows of trackers across the direction of the sun
  const sx = 81 + j(1), sz = -23, sun = (Math.atan2(B.def.sun.dir[0], B.def.sun.dir[2]) - B.turn * PI / 2) * B.mir, sc = Math.cos(sun), ss = Math.sin(sun);
  B.road([[56, -20], [66, -20], [70, -27]], { w: 2.2, kind: 'dirt' }); const sub = B.put('substation', 63.6, -25.6, { group: 'solar' }); B.put('barracks', 63.5, -14.6, { group: 'solar' }); B.put('floodmast', 67.4, -30, { group: 'solar' }); B.put('generator', 63, -31, { group: 'solar' });
  B.put('laser', 94, -41); B.put('flak', 72, -8.5);
  for (let a = -5; a <= 5; a++) for (let b = -6; b <= 6; b++) { const u = a * 5.5 + (b & 1) * .0, w = b * 4.3, x = sx + u * sc + w * ss, z = sz - u * ss + w * sc; if (Math.abs(x - sx) < 13 && z > -38 && z < -9 && !(Math.abs(a) === 0 && b === 0)) B.put('solar', x, z, { yaw: sun, face: false, soft: true, gap: .1, group: 'solar', flat: false }); }
  B.put('floodmast', sx, sz, { group: 'solar' });

  // ---------------------------------------------------------------- fortified vehicle depot
  const dx = -62, dz = 66; B.flat(dx, dz, 39, 37, { h: PL, soft: 4, surf: SURF.concrete });
  const ring = B.road([[-75, 56], [-73, 54], [-51, 54], [-49, 56], [-49, 76], [-51, 78], [-73, 78], [-75, 76]], { w: 2.6, kind: 'asphalt', loop: true, curve: false }); B.road([[-37.5, 63], [-49, 63]], { w: 2.6, kind: 'asphalt', curve: false });
  for (let x = -79; x <= -45; x += 6.05) { if (Math.abs(x + 61) > 2) B.put('wall', x, 47.6); B.put('wall', x, 84.4); } for (let z = 50.8; z <= 82; z += 6.05) { B.put('wall', -82.2, z, { yaw: PI / 2 }); if (Math.abs(z - 63) > 3) B.put('wall', -41.8, z, { yaw: PI / 2 }); }
  B.put('hangar', -67.4, 61.6, { group: 'depot' }); B.put('hangar', -56.8, 61.6, { group: 'depot' }); B.put('depot', -69, 72.6, { group: 'depot' }); B.put('depot', -62.6, 72.6, { group: 'depot' }); B.put('barracks', -55.6, 73, { group: 'depot' });
  for (const [x, z] of [[-79.6, 81.8], [-44.4, 81.8], [-79.6, 50.2]]) B.put('watchtower', x, z, { group: 'depot' }); B.put('bastion', -44.8, 51, { group: 'depot' }); B.put('searchlight', -44.4, 68, { group: 'depot' }); B.put('searchlight', -79.8, 66, { group: 'depot' }); B.put('floodmast', -62, 67.6, { group: 'depot' }); B.put('floodmast', -46.6, 58.8, { group: 'depot' }); B.put('floodmast', -73, 67.6, { group: 'depot' });
  B.put('fueltank', -79.6, 73.4, {}); B.put('fueltank', -79.6, 58, {}); B.put('containers', -56, 81.6, { variant: 2, yaw: 0 }); B.put('containers', -70, 81.6, { variant: 3, yaw: 0 }); B.put('flak', -62.6, 81.6); B.put('flak', -68, 50.6);
  for (let i = 0; i < 4; i++) B.unit(R.pick(['tank', 'apc', 'aa', 'truck']), -45, 71.6 + i * 2.2, { yaw: -PI / 2, role: 'park' });

  // ---------------------------------------------------------------- dispersed landing platforms on the mesas, a forward base in the loop of the landship
  const plat = (x, z, mark, yaw = 0) => { const h = B.pad(x, z, 8, 8, { mark, soft: 2.5 }); for (const [a, b] of [[-4.4, -4.4], [4.4, 4.4], [-4.4, 4.4], [4.4, -4.4]]) B.put('beacon', x + a, z + b, { soft: true, group: 'plat' }); B.gate(x, z, yaw, { y: h + 1.2 }); return h; };
  plat(-68, -9, 'H', PI / 2); B.put('jetparked', -69, -9.6, { yaw: .6, over: true }); B.put('flak', -60.4, -6); B.put('floodmast', -61.2, -11, { group: 'mine' });
  plat(2, -10, 'cross'); B.put('laser', 9.4, -8); B.put('antenna', 8.6, -11.6); B.put('drums', 8.4, -5.4, { soft: true });
  plat(5, -78, 'H'); B.put('jetparked', 4, -79, { yaw: .4, over: true }); B.put('jetparked', 6.6, -77, { yaw: .4, over: true }); B.put('comms', 14.6, -74, { group: 'ref' }); B.put('sam', 14.4, -80); B.put('radar', 12, -84.4 + 15.4, { soft: true, group: 'ref' });
  B.put('sam', 4, 56); B.put('antenna', 4, 60.4); B.put('watchtower', -26, 47); B.put('crates', -24, 44, { soft: true });
  plat(60, 50, 'cross'); B.put('barracks', 68.6, 48, { group: 'plat' }); B.put('generator', 53, 46.6, { group: 'plat' }); B.put('floodmast', 66, 53, { group: 'plat' }); B.put('crates', 53, 52, { soft: true }); B.put('drums', 55, 54.6, { soft: true }); B.put('comms', 70, 54, { group: 'plat' });
  B.put('bunker', 66, 41, { group: 'plat' }); B.put('boulder', 48.6, 45); B.put('spire1', 50.6, 59.6); B.put('boulder', 73, 58); for (const x of [57, 60.4, 63.8]) B.put('barricade', x, 58.6, { soft: true }); B.unit('truck', 72, 44, { role: 'park', yaw: 1 }); B.unit('truck', 53.6, 49.4, { role: 'park', yaw: .3 });
  for (const [x, z] of [[26, 29], [26.6, 38], [27, 47], [12.6, 33], [13.6, 42.6]]) B.put('pump', x + j(.4), z, { yaw: j(.4) }); B.put('floodmast', 24, 42.6, {}); B.put('tankfarm', 14, 71 - 2, {});
  B.put('resupply', 36, 60); B.put('resupply', 13, -49);

  // ---------------------------------------------------------------- old airstrip: the way home
  B.road([[27, 91], [95, 91]], { w: 8, kind: 'runway', curve: false }); B.road([[30, 76], [31, 86]], { w: 3, kind: 'taxi' }); B.put('hangar', 42, 81.4, { group: 'strip' }); B.put('hangar', 53, 81.4, { group: 'strip', variant: 1 }); B.put('barracks', 63, 81.6, { group: 'strip' }); B.put('watchtower', 69, 82, { group: 'strip' }); B.put('containers', 76, 81.6, { variant: 1 }); B.put('floodmast', 36, 83.6, { group: 'strip' }); B.put('floodmast', 72.4, 84, { group: 'strip' }); B.put('floodmast', 88, 83.6, { group: 'strip' }); B.pad(83, 82, 7, 6, { mark: 'lines' });
  for (let x = 29; x <= 93; x += 8) { B.put('beacon', x, 86.4, { group: 'strip', soft: true }); B.put('beacon', x, 95.6, { group: 'strip', soft: true }); }

  // ---------------------------------------------------------------- traffic and objectives
  const [t1, a1] = B.convoy(['tank', 'apc', 'truck'], wadi, { at: .34 }), [t2] = B.convoy(['tank', 'apc'], ring, { at: .1 }), [a2] = B.convoy(['aa', ['truck', 1], 'truck'], loop, { at: .78 });
  B.convoy([['truck', 2], ['truck', 1]], haul, { at: .3, gap: 5 }); B.convoy([['truck', 2]], haul, { at: .75 }); B.convoy(['apc', 'truck', ['truck', 1]], loop, { at: .3 }); B.convoy(['tank', 'truck'], wadi, { at: .85 }); B.convoy(['apc'], wash, { at: .4 }); B.train(rail, [0, 2, 2, 1, 1, 3], { at: .3 });
  const lead = R.range(0, 1), track = B.road([[46, 35.6], [62, 32], [80, 38], [87, 52], [77, 64], [56, 65], [43.4, 52]], { w: 5, kind: 'dirt', loop: true }), ship = B.unit('landship', 62, 32, { route: track, at: lead, role: 'convoy', tag: 'landship' }); B.convoy([['truck', 2], ['truck', 1]], track, { at: (lead + .88) % 1, speed: 1.05, gap: 5 }); B.convoy([['truck', 1], 'truck'], track, { at: (lead + .5) % 1, speed: 1.05, gap: 5 });
  B.objective({ id: 'armour', label: 'DESTROY THE MOBILE ARMOUR', short: 'MOBILE ARMOUR', targets: [t1, a1, t2, a2] });
  B.objective({ id: 'power', label: 'DISABLE THE POWER FACILITIES', short: 'POWER SUPPLY', targets: [pw1, pw2, sub], effect: 'power', groups: ['mine', 'ref', 'solar', 'plat'] });
  B.objective({ id: 'landship', label: 'DESTROY THE LANDSHIP', short: 'LANDSHIP', targets: [ship], effect: 'command' });
  B.unit('gunship', 40, -20, { y: 8, role: 'patrol', radius: 26 }); B.unit('interceptor', 0, 30, { y: 7, role: 'patrol', radius: 26 }); for (let i = 0; i < 3; i++) B.unit('drone', -30 + i * 2, -46 + i, { y: 6, role: 'patrol', radius: 18 }); B.unit('hover', 8, 16, { role: 'guard' }); B.unit('crawler', mx + 7, mz + 5, { role: 'guard' });

  // ---------------------------------------------------------------- wires, stones, plants
  B.wires([[82, -49], [66, -40.5], [44, -40], [22, -40], [0, -36], [-15, -32.6]].map(([x, z]) => B.put('pylon', x, z, { yaw: PI / 2, soft: true, face: false, group: 'ref' })));
  const open = (x, z, h, s) => s < .5 && h > PL - .8 && Math.hypot(x - mx, z - mz) > RM + 1 && !(x > 28 && z < -42 && z > -92 && x < 96) && !(x < -40 && x > -84 && z > 46 && z < 86), inC = (x, z, h, s) => h < -1.2 && s < .7 && Math.hypot(x - mx, z - mz) > RM;
  B.scatter(['boulder', 'rocks', 'rocks'], 46, { where: (x, z, h, s) => inC(x, z, h, s), gap: .2, variants: 2 }); B.scatter(['rocks', 'boulder'], 26, { area: [mx - RM, mz - RM, mx + RM, mz + RM], where: (x, z, h) => h < PL - 1, variants: 2, gap: .3 });
  B.scatter(['spire2', 'spire1', 'boulder'], 26, { where: (x, z, h, s) => open(x, z, h, s) && (Math.abs(x) > 98 || Math.abs(z) > 99), gap: 1, variants: 2 }); B.scatter(['cactus', 'scrub', 'scrub', 'rocks', 'boulder', 'cactus', 'deadtree'], 230, { where: open, variants: 3 });
  B.air = { cap: 4, every: 24, mix: [['interceptor', 2], ['heavy', 1], ['drone', 3], ['interceptor', 2]], first: 24 };
  const s0 = cross(main, -102, 32); B.spawn(s0.x, s0.z, s0.yaw); B.extract('pad', 60, 91, PI / 2, {});
}
