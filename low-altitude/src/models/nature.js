// The natural landmarks: layered sandstone, fractured boulders, ice, trees. Everything is deterministic (k.rng) and flat shaded.
const TAU = Math.PI * 2;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const lerp = (a, b, t) => a + (b - a) * t;
/** piecewise linear profile: [[y, value] ...] */
const prof = (P, y) => { if (y <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (y <= P[i][0]) return lerp(P[i - 1][1], P[i][1], (y - P[i - 1][0]) / (P[i][0] - P[i - 1][0])); return P[P.length - 1][1]; };

/** cuts a convex solid (list of polygons) with the plane n.p = d and closes the cut: how stone really breaks */
function clip(faces, n, d) {
  const out = [], rim = [];
  for (const f of faces) { const g = []; for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length], a = dot(n, p) - d, b = dot(n, q) - d; if (a <= 0) g.push(p); if (a * b < 0) { const t = a / (a - b), r = [0, 1, 2].map(c => lerp(p[c], q[c], t)); g.push(r); rim.push(r); } }
    const h = g.filter((p, i) => { const q = g[(i + 1) % g.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > .012; }); if (h.length > 2) out.push(h); }
  if (rim.length < 3) return out; const u = unit(cross(Math.abs(n[1]) > .8 ? [1, 0, 0] : [0, 1, 0], n)), v = cross(n, u), c = [0, 1, 2].map(i => rim.reduce((s, p) => s + p[i], 0) / rim.length);
  const R = rim.map(p => { const e = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return [Math.atan2(dot(e, v), dot(e, u)), p]; }).sort((a, b) => a[0] - b[0]).map(q => q[1]).filter((p, i, A) => { const q = A[(i + 1) % A.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > .012; }); if (R.length > 2) out.push(R); return out;
}
/** an angular broken stone that fills w x h x d; `at` is its centre. cuts = number of fracture planes, bite 0..1 = how deep they go. dirs: extra planes [[n, d] ...] in the unit cube */
export function chunk(k, w, h, d, { at = [0, 0, 0], rot = [0, 0, 0], cuts = 9, bite = .5, dirs = [], m, top } = {}) {
  let F = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]].map(q => q.map(i => [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]][i])); const r = k.rng;
  for (const [n, e] of dirs) F = clip(F, unit(n), e);
  for (let i = 0; i < cuts; i++) { const a = (i + r.next() * .8) / cuts * TAU * 2.618, y = r.range(-.35, .95), c = Math.sqrt(1 - y * y), n = [Math.sin(a) * c, y, Math.cos(a) * c], s = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]); F = clip(F, n, lerp(s, .8, bite) * r.range(.82, 1)); }
  const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const f of F) for (const p of f) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
  const S = [w, h, d]; return k.at(at, rot, () => { for (const f of F) { const q = f.map(p => p.map((v, i) => ((v - lo[i]) / (hi[i] - lo[i]) - .5) * S[i])); const n = unit(cross([q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]])); k.face(q, { m: top && n[1] > .6 ? top : m || k.mat }); } });
}
/** closed faceted skin through horizontal rings (bottom to top); every ring: n points [x, y, z], star-shaped round its middle */
function skin(k, R, m, mTop) {
  const n = R[0].length, mid = r => [0, 1, 2].map(i => r.reduce((s, p) => s + p[i], 0) / n);
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n, a = R[j][i], b = R[j][l], c = R[j + 1][l], d = R[j + 1][i]; if ((i + j) & 1) { k.face([a, b, c], { m }); k.face([a, c, d], { m }); } else { k.face([a, b, d], { m }); k.face([b, c, d], { m }); } }
  const T = R[R.length - 1], t = mid(T), B = R[0], b = mid(B); for (let i = 0; i < n; i++) { const l = (i + 1) % n; k.face([T[i], T[l], t], { m: mTop || m }); k.face([B[l], B[i], b], { m }); }
}
/** the beds of a cliff from y0 to y1: thick hard beds that stand out, thin soft ones that have weathered back. Shared by all columns of one landmark, so that the strata run through */
function beds(r, y0, y1, thick = [.4, 1.7], soft = [.13, .3]) {
  const L = []; let y = y0, hard = true; while (y < y1 - .05) { let h = hard ? lerp(...thick, Math.pow(r.next(), 1.6)) : r.range(...soft); if (y1 - y - h < .35) h = y1 - y; L.push({ y0: y, y1: y + h, hard, k: hard ? r.range(.9, 1.13) : r.range(.8, .9) }); y += h; hard = hard ? r.chance(.35) : true; } L[L.length - 1].hard = true; return L;
}
/** one column of layered rock standing in the beds L. R = radius profile over y, top = its height, sx / sz = proportions, sq = how square the joints make it */
function column(k, L, { x = 0, z = 0, R, top, n = 12, sx = 1, sz = 1, sq = .55, turn = 0, lean = [0, 0], crown = 3 }) {
  const r = k.rng, A = [...Array(n).keys()].map(i => (i + r.range(-.3, .3)) / n * TAU), J = A.map((a, i) => (i % 3 === 1 ? r.range(.74, .87) : r.range(.93, 1.14)) / Math.pow(Math.max(Math.abs(Math.sin(a + turn)), Math.abs(Math.cos(a + turn))), sq)); // J: vertical joints and buttresses
  for (const b of L) {
    if (b.y0 >= top - .1) break; const last = b.y1 >= top - .25, y1 = last ? top : b.y1, h = y1 - b.y0; for (let i = 0; i < n; i++) J[i] = Math.min(1.35, Math.max(.62, J[i] * r.range(.96, 1.04) * (r.chance(.12) ? .84 : 1)));
    const slip = [r.range(-.05, .05), r.range(-.05, .05)], ring = (y, f, jy = 0, j = .02) => A.map((a, i) => { const q = prof(R, y) * b.k * J[i] * f * r.range(1 - j, 1 + j); return [x + lean[0] * y + slip[0] + Math.sin(a) * q * sx, y + (jy ? r.range(-jy, jy) : 0), z + lean[1] * y + slip[1] + Math.cos(a) * q * sz]; });
    if (!b.hard) { skin(k, [ring(b.y0 - .02, 1), ring(y1 + .02, .97)], 'rock2'); continue; }
    const c = Math.min(.12, h * .25), body = ring(y1 - c, 1, h * .05), lid = body.map((p, i) => { const e = r.chance(.3) ? r.range(.7, .86) : r.range(.92, .98), cx = x + lean[0] * y1 + slip[0], cz = z + lean[1] * y1 + slip[1]; return [cx + (p[0] - cx) * e, y1 + (last ? r.range(-.16, .1) : 0), cz + (p[2] - cz) * e]; });
    skin(k, h > .75 ? [ring(b.y0, .98), ring(b.y0 + h * r.range(.35, .55), 1.02, h * .1, .06), body, lid] : [ring(b.y0, .98), body, lid], 'rock');
  }
  // what is left of the next bed: a few joint blocks standing on the top
  const q = prof(R, top) * .9; for (let i = 0; i < crown; i++) { const a = turn + i * 2.3, e = i ? q * .5 : q * .12, w = q * (i ? r.range(.6, .95) : 1.25), h = i ? r.range(.22, .4) : r.range(.42, .6); chunk(k, w * sx, h + .2, w * r.range(.7, 1) * sz, { at: [x + lean[0] * top + Math.sin(a) * e * sx, top + h / 2 - .14, z + lean[1] * top + Math.cos(a) * e * sz], rot: [r.range(-.06, .06), turn + r.range(-.3, .3), r.range(-.06, .06)], cuts: 7, bite: .3, m: 'rock' }); }
}
/** fallen blocks round the foot of a cliff */
function talus(k, list, m = ['rock', 'rock', 'rock2']) { for (const [x, z, s, f = .7] of list) chunk(k, s * k.rng.range(.9, 1.3), s * f, s * k.rng.range(.8, 1.1), { at: [x, s * f * .32, z], rot: [k.rng.range(-.3, .3), k.rng.range(0, 6), k.rng.range(-.3, .3)], cuts: 7, m: k.rng.pick(m) }); }
/** the scree cone at the foot */
function scree(k, rx, rz, h, x = 0, z = 0, n = 13) { const r = k.rng, A = [...Array(n).keys()].map(i => (i + r.range(-.3, .3)) / n * TAU), ring = (f, y, j) => A.map(a => { const q = f * r.range(1 - j, 1 + j); return [x + Math.sin(a) * rx * q, y * r.range(.8, 1.2), z + Math.cos(a) * rz * q]; }); skin(k, [ring(.98, -.4, .03), ring(1, -.02, .06), ring(.8, h * .5, .08), ring(.58, h, .06)], 'rock2'); }

// ------------------------------------------------------------------ plants
/** one whorl of conifer branches: a star with drooping tips; the snow lies on it as a second, smaller star */
function whorl(k, x, y, z, r0, h, n, snow, m, turn) {
  const r = k.rng, P = []; for (let i = 0; i < n * 2; i++) { const a = turn + i / (n * 2) * TAU + r.range(-.07, .07), tip = !(i & 1), q = r0 * (tip ? r.range(.88, 1.08) : r.range(.52, .62)); P.push([Math.sin(a) * q, tip ? -h * .32 * r.range(.8, 1.3) : -h * .06, Math.cos(a) * q, tip]); }
  k.at([x, y, z], () => { const N = P.length, top = [0, h, 0], low = [0, -h * .02, 0]; for (let i = 0; i < N; i++) { const a = P[i].slice(0, 3), b = P[(i + 1) % N].slice(0, 3); k.face([a, b, top], { m }); k.face([b, a, low], { m: 'leafDark' }); }
    if (snow) { const Q = P.map(p => { const e = p[3] ? r.range(.7, .92) : r.range(.7, .85); return [p[0] * e, p[1] * e + h * (1 - e) + .035, p[2] * e]; }), t = [0, h + .05, 0]; for (let i = 0; i < N; i++) if (r.chance(.93)) k.face([Q[i], Q[(i + 1) % N], t], { m: 'snowtop' }); } });
}
function conifer(k, x, z, h, R, tiers, n, snow) {
  const r = k.rng; k.m('bark').cyl(.055 * h / 3 + .02, .03, h * .5, { base: true, at: [x, -.1, z], n: 5, flat: true }); const lx = r.range(-.04, .04), lz = r.range(-.04, .04);
  for (let i = 0; i < tiers; i++) { const t = i / (tiers - 1), y = lerp(h * .17, h * .8, Math.pow(t, .92)), q = R * Math.pow(1 - t * .8, .85) * r.range(.93, 1.05), hh = lerp(h * .27, h * .2, t); whorl(k, x + lx * i, y, z + lz * i, q, hh, Math.max(5, n - (t > .6 ? 2 : 0)), snow, i & 1 ? 'leafDark' : 'leaf', i * 1.1 + r.next()); }
}
/** bare branches: every branch forks, bends and gets thinner */
function branch(k, p, d, len, r, depth, m, spread = .75) {
  const g = k.rng, a = [p[0] + d[0] * len * .5 + g.range(-.04, .04), p[1] + d[1] * len * .5, p[2] + d[2] * len * .5 + g.range(-.04, .04)], q = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
  const seg = (s, e, r0, r1) => { const v = [e[0] - s[0], e[1] - s[1], e[2] - s[2]], L = Math.hypot(...v); k.cyl(r0, r1, L, { m, n: depth > 1 ? 5 : 3, flat: true, open: depth < 2, at: [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2, (s[2] + e[2]) / 2], rot: [Math.acos(Math.max(-1, Math.min(1, v[1] / L))), Math.atan2(v[0], v[2]), 0] }); };
  seg(p, a, r, r * .82); seg(a, q, r * .82, depth ? r * .62 : .012); if (!depth) return; const n = depth > 1 ? 3 : 2, t0 = g.next() * TAU;
  for (let i = 0; i < n; i++) { const t = t0 + i / n * TAU + g.range(-.4, .4), e = unit([d[0] + Math.sin(t) * spread, d[1] * .8 + .18, d[2] + Math.cos(t) * spread]); branch(k, q, e, len * g.range(.58, .78), r * .6, depth - 1, m, spread); }
}

export default {
  spire1(k) {
    const L = beds(k.rng, .3, 10.5); scree(k, 2.4, 2.35, 1.1);
    column(k, L, { x: .15, R: [[0, 1.75], [3, 1.6], [5.6, 1.45], [7.6, 1.14], [8.4, 1.14], [9, 1.36], [11, 1.25]], top: 10.5, n: 12, turn: .3, lean: [.012, 0] });
    column(k, L, { x: -1.02, z: .5, R: [[0, 1.2], [5, .95], [7, .72]], top: 7.1, n: 9, turn: .9, crown: 2 });
    column(k, L, { x: 1.15, z: -.75, R: [[0, 1.15], [5, .9]], top: 4.9, n: 9, turn: .1, crown: 2 });
    column(k, L, { x: .8, z: 1.15, R: [[0, 1.05], [3.6, .8]], top: 3.2, n: 9, turn: .6, crown: 2 });
    talus(k, [[-1.6, 1.7, .75], [1.9, 1.35, .6], [-1.95, -.9, .7], [.1, 2.1, .5], [2.05, .3, .45], [.4, -1.95, .7], [-.8, 2, .34]]);
  },
  spire2(k) {
    const L = beds(k.rng, .2, 6.6, [.4, 1.5]); scree(k, 1.9, 2.1, .8);
    column(k, L, { x: .1, z: -.35, R: [[0, 1.35], [3, 1.15], [4.6, .96], [5.4, 1.2], [7, 1.12]], top: 6.6, n: 11, turn: .5, sz: 1.08 });
    column(k, L, { x: -.35, z: .95, R: [[0, 1], [4, .75]], top: 4.2, n: 9, turn: .2, crown: 2 }); column(k, L, { x: .75, z: .75, R: [[0, .9], [2.6, .65]], top: 2.4, n: 8, crown: 2 });
    talus(k, [[-1.35, 1.3, .6], [1.45, 1.2, .5], [-1.4, -.7, .5], [1.4, -.9, .6], [.3, 1.85, .4]]);
  },
  /** 13 wide; the opening is 7 wide and 6.8 high */
  arch(k) {
    const r = k.rng, L = beds(r, .2, 9, [.45, 1.3], [.13, .24]), open = [[0, 3.45], [3, 3.5], [5, 3.3], [6, 2.7], [6.6, 1.7], [6.95, 0]]; // half width of the opening over y
    for (const s of [-1, 1]) { scree(k, 1.75, 2.4, .9, s * 4.95, 0, 12); }
    const n = 13, legs = [-1, 1].map(s => { const A = [...Array(n).keys()].map(i => (i + r.range(-.25, .25)) / n * TAU); return { s, A, J: A.map((a, i) => (i % 3 ? r.range(.96, 1.1) : r.range(.82, .93)) / Math.pow(Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))), .6)) }; });
    const N = 22, U = [...Array(N).keys()].map(i => (i + r.range(-.25, .25)) / N * TAU), UJ = U.map((a, i) => i % 3 ? r.range(.96, 1.08) : r.range(.84, .94));
    for (const b of L) {
      const h = b.y1 - b.y0, m = b.hard ? 'rock' : 'rock2', full = b.y0 >= 6.4, last = b.y1 > 8.8, c = Math.min(.15, h * .3);
      const levels = b.hard ? [[b.y0, .97], [b.y1 - c, 1], [b.y1, .93]] : [[b.y0 - .02, 1], [b.y1 + .02, .98]], w = b.hard ? lerp(1, b.k, .55) : b.k * 1.06;
      if (full) { const z0 = lerp(1.95, 1.5, (b.y0 - 6.4) / 3), x0 = lerp(6.3, 5.3, Math.pow((b.y0 - 6.4) / 3, 1.5)); // the lintel
        skin(k, levels.map(([y, f], j) => U.map((a, i) => { const cx = Math.sin(a), cz = Math.cos(a), p = Math.pow(Math.max(Math.abs(cx), Math.abs(cz)), .55), q = UJ[i] * w * f * r.range(.97, 1.03) / p, sag = j === levels.length - 1 && last ? r.range(-.2, .06) - .2 * Math.max(0, cx) : 0; return [cx * q * x0 * .88, y + sag, cz * q * z0 * .9]; })), m); continue; }
      for (const g of legs) skin(k, levels.map(([y, f], j) => { const inn = prof(open, Math.min(6.9, y)), out = lerp(6.45, 6.15, y / 7), cx = (inn + out) / 2, hx = (out - inn) / 2, hz = lerp(2.05, 1.75, y / 7); return g.A.map((a, i) => { const ex = Math.sin(a), ez = Math.cos(a), q = g.J[i] * w * f * r.range(.97, 1.03) * .9; return [g.s * cx + ex * q * hx, y, ez * q * hz]; }); }), m);
    }
    for (const [x, z, w, h, d] of [[-3.7, .1, 2.1, .75, 1.9], [-1.9, -.35, 1.9, .6, 1.5], [-2.6, .8, 1.3, .4, .9], [.2, .3, 1.7, .42, 1.6], [1.7, -.5, 1.1, .3, .9], [3.6, .2, 1.5, .4, 1.4], [-.8, .75, .6, .3, .5], [4.4, -.6, .6, .3, .5]]) chunk(k, w, h + .3, d, { at: [x, 8.95 - .05 * Math.max(0, x) + h / 2 - .15, z], rot: [r.range(-.05, .05), r.range(-.25, .25), r.range(-.05, .03)], cuts: 7, bite: .28, m: 'rock' }); // joint blocks of the bed that has gone
    talus(k, [[-3.6, 1.9, .8], [3.5, 1.7, .6], [-5.6, 2.2, .6], [5.9, 2, .75], [4.6, 2.4, .5], [-3.1, 1, .5], [3.2, -1.2, .7], [-4.2, -2.1, .8], [-6.2, 1.2, .5], [6.1, -1.6, .6], [2.6, 1.6, .36]]);
  },
  boulder(k, v) {
    if (v === 1) { // slabs of bedded stone, slipped over one another
      chunk(k, 1.9, .62, 1.6, { at: [0, .2, 0], rot: [.05, .3, -.06], cuts: 8, bite: .35, m: 'rock' }); chunk(k, 1.6, .22, 1.35, { at: [.02, .55, 0], rot: [.05, .4, -.08], cuts: 6, bite: .3, m: 'rock2' });
      chunk(k, 1.6, .6, 1.35, { at: [-.1, .88, -.05], rot: [.07, .7, -.1], cuts: 8, bite: .4, m: 'rock' }); chunk(k, 1.05, .42, .95, { at: [-.2, 1.36, -.12], rot: [.1, 1.5, -.12], cuts: 8, bite: .5, m: 'rock' });
    } else if (v === 2) { // a split block standing on edge
      chunk(k, 1.15, 1.75, 1.5, { at: [-.32, .72, -.05], rot: [.06, .5, .12], cuts: 10, m: 'rock' }); chunk(k, .85, 1.15, 1.2, { at: [.55, .42, .1], rot: [-.1, .62, -.3], cuts: 9, m: 'rock' }); chunk(k, .7, .5, .6, { at: [.25, .12, .8], rot: [0, 1, .1], cuts: 7, m: 'rock2' });
    } else { chunk(k, 1.8, 1.7, 1.65, { at: [-.08, .72, -.05], rot: [.08, .4, -.08], cuts: 13, bite: .5, dirs: [[[.15, 1, .1], .8], [[.6, .5, 1], 1.15], [[-1, .25, .5], 1.1]], m: 'rock' }); chunk(k, .8, .62, .7, { at: [.75, .18, .6], rot: [.1, 1.2, .2], cuts: 8, m: 'rock' }); chunk(k, .5, .34, .46, { at: [-.75, .1, .8], rot: [.2, .2, 0], cuts: 7, m: 'rock2' }); }
  },
  rocks(k, v) {
    const S = [[[-.5, -.2, 1.05, .8], [.55, .15, .8, .65], [.1, .75, .5, .6], [-.95, .55, .42, .6], [.85, -.65, .45, .7], [.15, -.8, .5, .5], [1.05, .75, .26, .6]], [[.1, 0, 1.3, .5], [-.85, .35, .7, .5], [.95, -.2, .6, .5], [.5, .8, .45, .5], [-.4, -.75, .5, .5], [-1.05, -.4, .28, .7]], [[-.7, .3, .75, .95], [0, -.35, .85, .75], [.75, .25, .62, .9], [.25, .65, .4, .6], [-.4, .85, .3, .6], [-1, -.5, .36, .6], [1, -.5, .4, .7]]][v % 3];
    S.forEach(([x, z, s, f], i) => chunk(k, s * 1.05, s * f, s * .92, { at: [x, s * f * .33, z], rot: [k.rng.range(-.22, .22), k.rng.range(0, 6), k.rng.range(-.22, .22)], cuts: s > .6 ? 10 : 6, m: i % 4 === 3 ? 'rock2' : 'rock' }));
  },
  icespike(k) {
    const r = k.rng; chunk(k, 2.2, .7, 2.1, { at: [0, .12, 0], cuts: 12, bite: .55, m: 'snowtop' });
    const spike = (x, z, h, w, lx, lz, turn) => k.at([x, -.1, z], [lz, 0, -lx], () => k.at([0, 0, 0], [0, turn, 0], () => { const n = 6, J = [...Array(n)].map(() => r.range(.82, 1.12)), ring = (y, f, sl = 0) => J.map((j, i) => { const a = i / n * TAU; return [Math.sin(a) * w * j * f, y + sl * Math.sin(a + 1) * w, Math.cos(a) * w * j * f * .85]; }); const R = [ring(0, .85), ring(h * .3, 1), ring(h * .74, .68, .5)], tip = [w * .12, h, -w * .08]; k.m('ice');
      for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const l = (i + 1) % n; k.face([R[j][i], R[j][l], R[j + 1][l]]); k.face([R[j][i], R[j + 1][l], R[j + 1][i]]); } for (let i = 0; i < n; i++) k.face([R[2][i], R[2][(i + 1) % n], tip], { m: i % 3 === 1 ? 'snowtop' : 'ice' }); k.face([...R[0]].reverse()); }));
    spike(0, 0, 5.1, .56, .03, -.02, .3); spike(.42, .28, 3.5, .4, .2, .14, 1); spike(-.45, .2, 3.9, .42, -.16, .08, .6); spike(.2, -.5, 3, .38, .1, -.24, .2); spike(-.3, .6, 2.1, .3, -.22, .34, .9); spike(.6, -.1, 2, .3, .3, -.06, .4); spike(-.6, -.3, 1.8, .3, -.32, -.2, .1); spike(.45, .65, 1.2, .2, .3, .36, .7);
  },
  pine(k, v) { conifer(k, 0, 0, 3.15, .9, 6, 8, v !== 1); },
  pines(k, v) { for (const [x, z, h, R] of [[-.2, -.3, 3.6, .92], [1.25, -.85, 3, .8], [-1.4, -.75, 3.1, .82], [.95, .75, 2.8, .82], [-.85, 1.05, 2.6, .8], [.15, -1.5, 2.6, .66], [.25, 1.55, 1.8, .6]]) conifer(k, x, z, h, R, h > 2.5 ? 5 : 4, 6, v !== 1); },
  deadtree(k) { k.m('bark'); branch(k, [0, -.1, 0], unit([.08, 1, .05]), .78, .1, 3, 'bark', .66); for (const a of [.4, 2.5, 4.6]) k.bar([0, .12, 0], [Math.sin(a) * .26, -.05, Math.cos(a) * .26], .08); },
  cactus(k) {
    const rib = (pts, r) => { const n = 8; for (let j = 0; j + 1 < pts.length; j++) { const a = pts[j], b = pts[j + 1], v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...v); k.cyl(r, j === pts.length - 2 ? r * .82 : r, L + .04, { m: 'cactus', n, flat: true, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [Math.acos(v[1] / L), Math.atan2(v[0], v[2]), 0] }); } const e = pts[pts.length - 1]; k.ball(r * .82, { m: 'cactus', n, half: true, flat: true, at: e, scale: [1, .8, 1] }); };
    rib([[0, -.1, 0], [0, .7, 0], [.02, 1.28, 0]], .135); rib([[.06, .5, 0], [.34, .56, .03], [.36, 1.02, .03]], .085); rib([[-.06, .68, 0], [-.31, .74, -.03], [-.33, 1.12, -.03]], .08); rib([[0, .42, .05], [.03, .46, .22], [.03, .7, .24]], .065);
  },
  scrub(k) {
    const r = k.rng, tuft = (x, z, s, n) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + r.range(-.25, .25), e = r.range(.45, 1), h = s * r.range(.55, 1) * (1.25 - e * .6), q = s * e, w = s * .16, dx = Math.sin(a), dz = Math.cos(a), b = [x + dx * q * .55, h * .75, z + dz * q * .55], t = [x + dx * q, h, z + dz * q], m = r.chance(.7) ? 'scrub' : 'leaf'; for (const f of [1, -1]) { const L = [b[0] + dz * w * f, b[1], b[2] - dx * w * f], R = [b[0] - dz * w * f, b[1], b[2] + dx * w * f], o = [x, -.02, z]; k.face([o, L, R], { m }); k.face([L, t, R], { m }); } } };
    tuft(-.12, .02, .52, 18); tuft(.3, -.22, .34, 11); tuft(.22, .32, .28, 10); tuft(-.36, -.34, .22, 8);
  },
};
