// Pipes, line shafts and cables of gear.js: from the points of level.pipes to tidy runs along the axes (no two on top of each other, dipping through carriageways), then their pieces.
// They lie in shallow channels on the ground (top at most .17 above it) because the man walks across them.
import { RNG, TAU, lerp } from './shared.js';
import { C, mix, mul, st, push, pop, at, edge, box, lathe, cyl, tube, hose, disc } from './gear_kit.js';
import { P } from './gear_models.js';

const PI = Math.PI, H = PI / 2, NET = { gas: 0, steam: 1, water: 2, shaft: 3, wire: 4 }, RAD = { gas: .068, steam: .082, water: .085, shaft: .055, wire: .03 }, UP = { gas: .082, steam: .09, water: .092, shaft: .115, wire: .07 };
export const NETS = Object.keys(NET), RISER = 3.2;

/** runs of all pipes: [{p, ch, net, y, up, len, s0, legs:[{x,z,dx,dz,len,s,y,road}], corners, from, to, riser}] */
export function layout(L, max) {
  const laid = [], out = [], props = L.props, bad = (x, z) => L.hAt ? (L.hAt(x, z) < -50 ? 1 : 0) : 0, risers = (L.decor || []).filter(d => d.kind === 'riser');
  const cost = q => { let n = 0; for (let i = 0; i < q.length - 1; i++) { const a = q[i], b = q[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(l / .35); for (let j = 0; j <= k; j++) n += bad(lerp(a[0], b[0], j / k), lerp(a[1], b[1], j / k)) * l / k; } return n; };
  for (const p of L.pipes) {
    if (out.length >= max - 1) break; const net = NET[p.net] != null ? p.net : 'gas', A = [p.pts[0][0], p.pts[0][2]], Z = [p.pts.at(-1)[0], p.pts.at(-1)[2]], base = p.pts[0][1] - .06; let q = p.pts.map(v => [v[0], v[2]]);
    if (q.length === 2) { const dx = Math.abs(A[0] - Z[0]), dz = Math.abs(A[1] - Z[1]); if (Math.min(dx, dz) > .02) q = dx > dz ? [A, [lerp(A[0], Z[0], .5), A[1]], [lerp(A[0], Z[0], .5), Z[1]], Z] : [A, [A[0], lerp(A[1], Z[1], .5)], [Z[0], lerp(A[1], Z[1], .5)], Z]; }
    else if (q.length === 3) { const o = [A, [A[0] + Z[0] - q[1][0], A[1] + Z[1] - q[1][1]], Z]; if (cost(q) > cost(o) + .4) q = o; }
    // no two on top of each other: another net runs beside
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[i], b = q[i + 1], X = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? 0 : 1, c = a[1 - X], lo = Math.min(a[X], b[X]), hi = Math.max(a[X], b[X]); if (hi - lo < .8) continue;
      const clash = d => { let n = 0; for (const s of laid) if (s.X === X && s.net !== net && Math.abs(s.c - c - d) < .32) n += Math.max(0, Math.min(hi, s.hi) - Math.max(lo, s.lo) - .3); return n; }; if (clash(0) < .25) continue;
      let best = 0, bc = clash(0) + .1; for (const d of [.36, -.36, .7, -.7]) { const u = a.slice(), v = b.slice(); u[1 - X] += d; v[1 - X] += d; const k = clash(d) + cost([u, v]) * 2 + Math.abs(d) * .2; if (k < bc) { bc = k; best = d; } } if (!best) continue;
      const u = a.slice(), v = b.slice(); u[1 - X] += best; v[1 - X] += best; const ins = i === 0, app = i === q.length - 2; if (ins) q.splice(0, 0, A.slice()); const k = i + (ins ? 1 : 0); q[k] = u; if (app) q.splice(k + 1, 0, v); else q[k + 1] = v; if (ins) i++;
    }
    const run = { p, ch: out.length + 1, net, y: base, up: UP[net], r: RAD[net], legs: [], corners: [], len: 0, riser: null, supply: !p.needs.length }; let s = 0;
    for (const r of risers) if (!r.used && Math.hypot(r.x + r.nx * .2 - A[0], r.z + r.nz * .2 - A[1]) < .35) { r.used = 0; run.riser = r; s = RISER; }
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[i], b = q[i + 1], len = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (len < .02) continue; const X = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? 0 : 1, sg = Math.sign(b[X] - a[X]), c = a[1 - X]; let parts = [[0, len]]; // what is not laid yet
      for (const o of laid) if (o.X === X && o.net === net && Math.abs(o.c - c) < .16) { const e = (o.lo - a[X]) * sg, f = (o.hi - a[X]) * sg, l = Math.min(e, f), h = Math.max(e, f), n = []; for (const [u, v] of parts) { if (h <= u || l >= v) { n.push([u, v]); continue; } if (l - u > .12) n.push([u, l]); if (v - h > .12) n.push([h, v]); } parts = n; }
      for (const [u, v] of parts) { // split where a carriageway begins or ends
        const cut = [u, v]; for (const f of L.floors) if (f.kind === 'road' || f.kind === 'pit') { const lo = X ? f.z0 : f.x0, hi = X ? f.z1 : f.x1, cl = X ? f.x0 : f.z0, ch = X ? f.x1 : f.z1; if (c < cl || c > ch) continue; for (const e of [lo, hi]) { const t = (e - a[X]) * sg; if (t > u + .05 && t < v - .05) cut.push(t); } } cut.sort((m, n) => m - n);
        for (let k = 0; k < cut.length - 1; k++) { const t0 = cut[k], t1 = cut[k + 1], m = a[X] + sg * (t0 + t1) / 2, px = X ? c : m, pz = X ? m : c, road = L.floors.some(f => f.kind === 'road' && px > f.x0 && px < f.x1 && pz > f.z0 && pz < f.z1); run.legs.push({ x: X ? c : a[0] + sg * t0, z: X ? a[1] + sg * t0 : c, dx: X ? 0 : sg, dz: X ? sg : 0, len: t1 - t0, s: s + t0, y: road ? base - .12 : base, road }); }
      }
      laid.push({ X, c, lo: Math.min(a[X], b[X]), hi: Math.max(a[X], b[X]), net }); s += len; if (i < q.length - 2) run.corners.push({ x: b[0], z: b[1], s, new: parts.length > 0 });
    }
    run.len = s; run.A = A; run.Z = Z; out.push(run);
  }
  for (const r of out) if (r.supply) r.next = out.filter(o => o !== r && !o.supply && Math.hypot(o.A[0] - r.Z[0], o.A[1] - r.Z[1]) < .4).map(o => o.p);
  for (const r of out) for (const l of r.legs) l.out = [0, l.len].map(t => props.some(p => p.bb && l.x + l.dx * t > p.bb.x0 - .05 && l.x + l.dx * t < p.bb.x1 + .05 && l.z + l.dz * t > p.bb.z0 - .05 && l.z + l.dz * t < p.bb.z1 + .05)); // ends hidden in a prop
  return out;
}
const COL = net => net === 'gas' ? mix(P.iron, C(0x7a5a45), .3) : net === 'steam' ? mix(P.white, P.stone, .45) : net === 'water' ? mix(P.iron, C(0x4c6a72), .4) : P.steel;

/** the fixed parts of one leg. add(key, x, y, z, ...) puts a turning part into the batch */
export function leg(r, l, add) {
  const { net, ch, up: h } = r, rg = new RNG((l.x * 91 + l.z * 57 + r.p.id * 13) | 0), rad = r.r, col = COL(net), hi = mix(col, P.ironL, .5), n = l.len, wood = P.theme === 'docks' || P.theme === 'railway' && rg.chance(.5), rail = wood ? P.woodD : P.stoneD, w = net === 'wire' ? .3 : rad * 2 + .17;
  push(l.x, l.y, l.z, Math.atan2(l.dx, l.dz)); st.ground = l.y - .5; st.rust = .3; const pipe = s => { st.pipe = [ch, l.x, l.z, l.dx, l.dz, l.s]; st.joint = s || 0; }, off = () => { st.pipe = null; st.joint = 0; };
  const joints = []; for (let k = 1, m = Math.max(1, Math.round(n / (net === 'shaft' ? 2.2 : 1.9))); k < m || k === 1 && n > .9; k++) joints.push(n * k / m > n - .2 ? n * .55 : n * k / m);
  // channel: dark bed between low rails
  st.rust = 0; if (net !== 'wire') { box(w, .024, n, 0, .002, n / 2, P.dark, { c: 0 }); if (!l.road) for (let z = 0; z < n - .02;) { const d = Math.min(n - z, rg.range(1.1, 1.9)); for (const s of [-1, 1]) box(.065, .07 + rg.range(-.008, .008), d - .025, s * (w / 2 + .02), 0, z + d / 2, mul(rail, rg.range(.85, 1.2)), { c: .012 }); z += d; } }
  if (net !== 'wire') st.rust = .3;
  if (net === 'wire') { // two cables on a board with porcelain cleats
    box(w, .034, n, 0, .002, n / 2, P.woodD, { c: 0 }); for (const s of [-1, 1]) { pipe(); const q = []; for (let k = 0, m = Math.max(2, Math.ceil(n / .55)); k <= m; k++) q.push([s * .07 + (k && k < m ? rg.range(-.012, .012) : 0), h + (k & 1 ? -.012 : .006), n * k / m]); tube(q, rad, 5, s < 0 ? P.copper : mul(P.ironD, .8)); }
    off(); st.rust = 0; for (let z = Math.min(.5, n / 2); z < n; z += 1.05) { pipe(1); box(.27, .075, .1, 0, .036, z, P.porcelain, { c: .02 }); for (const s of [-1, 1]) cyl(.034, .03, .05, 6, s * .07, .1, z, P.white); off(); }
  } else if (net === 'shaft') { // plummer blocks; the shaft itself turns in the batch
    const m = Math.max(1, Math.round(n / 1.15)), d = n / m; for (let k = 0; k < m; k++) add('shaft', l.x + l.dx * (k + .5) * d, l.y + h, l.z + l.dz * (k + .5) * d, l, d, l.s + (k + .5) * d); for (const z of joints) { box(.3, .06, .2, 0, .02, z, P.ironD, { c: .012 }); box(.17, .13, .13, 0, .06, z, P.iron, { c: .03 }); cyl(.028, .022, .05, 6, 0, .185, z, P.brass); for (const s of [-1, 1]) cyl(.028, .028, .035, 6, s * .115, .08, z, P.ironL); if (z + .42 < n) add('coupling', l.x + l.dx * (z + .3), l.y + h, l.z + l.dz * (z + .3), l, 1, l.s + z); }
  } else {
    pipe(); tube([[0, h, 0], [0, h, n]], rad, 8, col, net === 'steam' ? .95 : .7); off();
    if (net === 'steam') { for (let z = .28; z < n - .1; z += .56) lathe([[rad, -.03], [rad + .016, -.03], [rad + .016, .03], [rad, .03]], 8, 0, h, z, mix(P.iron, P.brass, .4), { ax: 'z' }); } // straps round the lagging
    for (const z of joints) { pipe(1); if (net === 'gas') for (const s of [-1, 1]) lathe([[rad, -.02], [rad + .05, -.02], [rad + .05, .02, hi], [rad, .02]], 8, 0, h, z + s * .024, col, { ax: 'z', flat: 1 }); else if (net === 'steam') { lathe([[rad, -.07], [rad + .045, -.07], [rad + .045, .07, hi], [rad, .07]], 8, 0, h, z, P.iron, { ax: 'z', flat: 1 }); } else lathe([[rad, -.09], [rad + .035, -.07], [rad + .05, .06, hi], [rad + .02, .1], [rad, .1]], 9, 0, h, z, col, { ax: 'z' }); off();
      if (z + .85 < n) box(w + .06, .035, .1, 0, h + rad - .012, z + .7, P.ironD, { c: 0 }); }
  }
  if (l.road) { // iron covers level with the carriageway; what runs below shows between the bars
    for (const s of [-1, 1]) box(.07, .1, n, s * (w / 2 + .01), .0, n / 2, P.ironD, { c: .012 }); const m = Math.max(2, Math.round(n / .26)); for (let k = 0; k < m; k++) box(w, .035, .12, 0, .135, (k + .5) * n / m, k % 5 ? P.iron : P.ironL, { c: 0 }); box(w + .14, .15, .1, 0, 0, .05, P.iron, { c: .02 }); box(w + .14, .15, .1, 0, 0, n - .05, P.iron, { c: .02 });
  }
  pop(); st.ground = 0;
}
/** elbow, gearbox or junction box where a run turns */
export function corner(r, c) {
  const { net, ch, up: h } = r, rad = r.r, col = COL(net); push(c.x, r.y, c.z); st.ground = r.y - .5; st.rust = .3;
  if (net === 'shaft') { box(.44, .05, .44, 0, 0, 0, P.ironD, { c: .012 }); box(.36, .22, .36, 0, .04, 0, P.iron, { c: .05 }); lathe([[0, .25], [.11, .25], [.1, .29, P.ironL], [0, .31]], 8, 0, 0, 0, P.iron); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) cyl(.03, .03, .03, 6, x * .16, .05, z * .16, P.ironL); }
  else if (net === 'wire') { box(.32, .1, .32, 0, .002, 0, P.wood, { c: .02 }); st.pipe = [ch, c.x, c.z, 0, 0, c.s]; st.joint = 1; box(.17, .05, .17, 0, .1, 0, P.porcelain, { c: .02 }); st.pipe = null; st.joint = 0; }
  else { box(rad * 2 + .24, .06, rad * 2 + .24, 0, 0, 0, P.stoneD, { c: .015 }); st.pipe = [ch, c.x, c.z, 0, 0, c.s]; st.joint = 1; lathe([[0, -rad * 1.35], [rad * 1.1, -rad * .9], [rad * 1.5, 0, mix(col, P.ironL, .4)], [rad * 1.1, rad * .9], [0, rad * 1.35]], 8, 0, h, 0, col); st.pipe = null; st.joint = 0; }
  pop(); st.ground = 0;
}
/** pressure gauge on a short stem, its dial turned to the eye. The needle is in the batch at gaugeAt() */
export const GAUGE = { ry: PI / 4, rx: -.45, r: .15 };
export const gauge = (x, y, z, r, stem = .3) => {
  st.rust = .1; push(x, y, z); if (stem) { tube([[0, 0, 0], [0, stem - .1, 0]], .026, 5, P.ironL); cyl(.05, .045, .05, 6, 0, stem * .35, 0, P.brass); } push(0, stem, 0, GAUGE.ry, GAUGE.rx); lathe([[0, -.05], [.15, -.05], [.17, -.02], [.17, .03, edge(P.brass)], [.14, .035]], 14, 0, 0, 0, P.brass, { ax: 'z' }); disc(.143, 0, 0, .012, '+z', P.white, {}, 14);
  for (let i = 0; i < 6; i++) { const a = -2.2 + i * .88; push(Math.sin(a) * .115, Math.cos(a) * .115, .03, 0, 0, -a); box(.018, .036, .006, 0, -.018, 0, i > 3 ? P.red : P.dark, { c: 0 }); pop(); } pop(); pop();
};
/** pipe that comes up along a wall: clamps, stop wheel, gauge. Its own length is the first part of the run */
export function riser(d, r) {
  const T = d.top, net = r?.net || 'gas', col = COL(net), rad = net === 'steam' ? .11 : .085, X = .2, y0 = r?.y ?? 0, e = [d.nx, d.nz], hi = mix(col, P.ironL, .5); push(d.x, y0, d.z, Math.atan2(e[0], e[1])); st.ground = y0; st.rust = .4;
  const P0 = r ? [r.ch, 0, 0, 0, 0, RISER * T / 3.2, -1, y0] : null, on = j => { st.pipe = P0 && [r.ch, 0, 0, 0, 0, RISER, -RISER / T, y0]; st.joint = j || 0; }, off = () => { st.pipe = null; st.joint = 0; };
  on(); const n = 7; for (let i = 0; i < n; i++) tube([[0, .1 + (T - .1) * i / n, X], [0, .1 + (T - .1) * (i + 1) / n, X]], rad, 8, col); if (d.free) lathe([[rad, -.04], [rad + .05, -.03], [rad + .05, .05, hi], [rad * .8, .12], [.03, .15], [.03, .2, hi], [0, .21]], 8, 0, T, X, col); else hose([[0, T - .02, X], [0, T + .13, X * .85], [0, T + .17, .05], [0, T + .17, -.05]], rad, col, 8, 3); for (const y of [.5, T * .5 + .2, T - .25]) { on(1); for (const s of [-1, 1]) lathe([[rad, -.02], [rad + .05, -.02], [rad + .05, .02, hi], [rad, .02]], 8, 0, y + s * .024, X, col, { flat: 1 }); } off();
  for (const y of d.free ? [.75] : [.85, T * .5 - .15, T - .6]) { box(rad * 2 + .22, .09, .05, 0, y, .025, P.ironD, { c: 0 }); box(rad * 2 + .07, .07, .08, 0, y + .01, X + rad - .03, P.ironD, { c: 0 }); for (const s of [-1, 1]) box(.035, .06, X + .03, s * (rad + .02), y + .015, X / 2, P.ironD, { c: 0 }); }
  box(.3, .12, .34, 0, 0, X, P.stoneD, { c: .03 }); lathe([[rad, -.12], [.15, -.07], [.15, .07, hi], [rad, .12]], 8, 0, 1.12, X, P.iron); tube([[0, 1.12, X + .1], [0, 1.12, X + .27]], .03, 5, P.ironL); // stop cock and its wheel
  const W = X + .27; tube(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * TAU) * .17, 1.12 + Math.sin(i / 12 * TAU) * .17, W]), .026, 5, P.red); for (let i = 0; i < 3; i++) { const a = i / 3 * PI; tube([[Math.cos(a) * .16, 1.12 + Math.sin(a) * .16, W], [-Math.cos(a) * .16, 1.12 - Math.sin(a) * .16, W]], .018, 4, P.red); }
  tube([[0, 1.68, X], [0, 1.68, X + .16]], .028, 5, P.ironL); pop(); st.ground = 0; const g = [d.x + e[0] * (X + .2), y0 + 1.7, d.z + e[1] * (X + .2)]; gauge(g[0], g[1], g[2], 0, 0); return g;
}
