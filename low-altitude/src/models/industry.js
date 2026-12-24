// The industrial world: cranes, halls, refineries, waterworks. Weathered and practical: concrete plinths, riveted steel, faded paint.
// Wall helpers work in a wall frame (see `on`): local x along the wall, y up, z out of the wall, so that every facade can be designed the same way.
const PI = Math.PI, HALF = PI / 2, YAW = { '+z': 0, '+x': HALF, '-z': PI, '-x': -HALF };
const on = (k, face, at, fn) => k.at(at, [0, YAW[face], 0], fn);
const pick = (v, list) => list[v % list.length];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0 -> 1 -> 0 with a rest at both ends */
const shuttle = u => { u -= Math.floor(u); return smooth(.12, .46, u) - smooth(.62, .96, u); };

// ------------------------------------------------------------------ building kit
/** body of revolution. prof: [[r, y] ...], the outside lies to the right when walking along it (up the outer wall, inwards over the rim, down the inner wall). mats: material per segment */
function lathe(k, prof, n, o = {}) {
  const seg = prof.slice(1).map((p, i) => { const q = prof[i], l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [(p[1] - q[1]) / l, -(p[0] - q[0]) / l]; });
  const nrm = (i, e) => { const a = seg[i], b = seg[e ? i + 1 : i - 1]; return b && a[0] * b[0] + a[1] * b[1] > .82 ? [a[0] + b[0], a[1] + b[1]] : a; };
  seg.forEach((_, i) => {
    const m = k._mat(o.mats && o.mats[i] ? { m: o.mats[i] } : o), rows = [0, 1].map(e => { const [r, y] = prof[i + e], [nr, ny] = nrm(i, e); return [...Array(n).keys()].map(j => { const a = j / n * PI * 2; return k._v([Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a) * nr, ny, Math.cos(a) * nr], m); }); });
    for (let j = 0; j < n; j++) { const l = (j + 1) % n; if (prof[i][0] > 1e-4) k._t(rows[0][j], rows[0][l], rows[1][l]); if (prof[i + 1][0] > 1e-4) k._t(rows[0][j], rows[1][l], rows[1][j]); }
  });
}
/** band around a round body: closed ring, r = outer radius */
const hoop = (k, r, h, at, n, m = 'darksteel', d = .1) => k.at(at, () => lathe(k, [[r, -h / 2], [r, h / 2], [r - d, h / 2], [r - d, -h / 2], [r, -h / 2]], n, { m }));
/** handrail along points [x, z] (or [x, y, z]) */
function rail(k, pts, y = 0, o = {}) {
  const h = o.h || .24, m = o.m || 'stripe', p3 = pts.map(p => p.length > 2 ? p : [p[0], y, p[1]]), up = (p, d) => [p[0], p[1] + d, p[2]];
  for (let i = 0; i + 1 < p3.length; i++) {
    const a = p3[i], b = p3[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / (o.step || .7)));
    k.bar(up(a, h), up(b, h), .045, { m }); for (let j = i ? 1 : 0; j <= n; j++) { const t = j / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; k.box(.045, h, .045, { m, at: up(q, h / 2) }); }
  }
}
const ringPts = (r, n, a0 = 0, a1 = PI * 2) => [...Array(n + 1).keys()].map(i => { const a = a0 + (a1 - a0) * i / n; return [Math.sin(a) * r, Math.cos(a) * r]; });
/** flight of stairs that climbs toward +z from the local origin */
function stair(k, rise, run, w, o = {}) {
  const n = o.n || Math.max(3, Math.round(rise / .13)), P = [[0, 0]]; for (let i = 0; i < n; i++) P.push([run * i / n, rise * (i + 1) / n], [run * (i + 1) / n, rise * (i + 1) / n]); if (!o.solid) P.push([run, rise - .14], [.16, 0]); else P.push([run, 0]);
  k.prism(P, -w / 2, w / 2, { axis: 'x', m: o.m || 'steel' }); if (o.rail !== 0) for (const s of [-1, 1]) if (!o.side || o.side === s) rail(k, [[s * w / 2, rise / n, 0], [s * w / 2, rise, run]], 0, { step: .5 });
}
/** vertical ladder in a wall frame */
const ladder = (k, x, y0, y1, z = .1, m = 'stripe') => { for (const s of [-.09, .09]) k.box(.045, y1 - y0, .05, { m, at: [x + s, (y0 + y1) / 2, z] }); for (let y = y0 + .15; y < y1; y += .34) k.box(.16, .045, .04, { m, at: [x, y, z] }); };
/** seven-segment style painted number in a wall frame, centred */
const SEG = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, A: 119, C: 57, E: 121, F: 113, H: 118, P: 115 };
function digits(k, str, x, y, h, m = 'stripe', z = .02) {
  const w = h * .52, t = h * .19, p = w + t * .9; [...String(str)].forEach((c, i) => { const cx = x + (i - (str.length - 1) / 2) * p, b = SEG[c] || 0, H = (yy, on) => on && k.box(w, t, .03, { m, at: [cx, y + yy, z] }), V = (xx, yy, on) => on && k.box(t, h / 2 - t * .5, .03, { m, at: [cx + xx, y + yy, z] }); H(h / 2 - t / 2, b & 1); H(0, b & 64); H(-h / 2 + t / 2, b & 8); const a = w / 2 - t / 2, q = h / 4 - t * .12; V(a, q, b & 2); V(a, -q, b & 4); V(-a, -q, b & 16); V(-a, q, b & 32); });
}
/** diagonal warning stripes on a dark plate, wall frame, centre x, y */
function hazard(k, x, y, w, h, z = 0) { k.box(w, h, .05, { m: 'gun', at: [x, y, z + .01] }); const n = Math.max(2, Math.round(w / (h * 1.5))), p = w / n; for (let i = 0; i < n; i++) { const a = x - w / 2 + p * i; k.prism([[a, y - h / 2], [a + p * .5, y - h / 2], [a + p, y + h / 2], [a + p * .5, y + h / 2]], z + .02, z + .055, { axis: 'z', m: 'hazard' }); } }
/** person-sized door with frame, canopy and lamp, wall frame; y = threshold */
function door(k, x, y, o = {}) { const w = o.w || .27, h = o.h || .47; k.box(w + .14, h + .08, .08, { m: 'concreteDark', at: [x, y + h / 2 + .04, .02] }).box(w, h, .05, { m: o.m || 'red', at: [x, y + h / 2, .055] }).box(w + .26, .05, .24, { m: 'darksteel', at: [x, y + h + .14, .12] }); if (o.lamp !== 0) k.box(.13, .07, .06, { m: 'lampWarm', at: [x, y + h + .22, .05] }); }
/** roller shutter gate, wall frame */
function shutter(k, x, y, w, h, o = {}) {
  k.box(w + .22, h + .1, .06, { m: 'concreteDark', at: [x, y + h / 2 + .05, .01] }).box(w, h, .05, { m: o.m || 'steel', at: [x, y + h / 2, .035] }); const n = Math.max(3, Math.round(h / .34)); for (let i = 1; i < n; i++) k.box(w - .02, .05, .03, { m: o.m2 || 'darksteel', at: [x, y + h * i / n, .065] });
  k.box(w + .3, .2, .2, { m: 'darksteel', at: [x, y + h + .13, .09], bevel: .04 }); for (const s of [-1, 1]) k.box(.09, .5, .12, { m: 'hazard', at: [x + s * (w / 2 + .1), y + .25, .06] });
}
/** band of windows with frame and sill, wall frame, centre x, y */
function wins(k, x, y, n, pitch, w, h, o = {}) { const W = (n - 1) * pitch + w; k.box(W + .12, h + .12, .05, { m: o.frame || 'darksteel', at: [x, y, .005] }).windows([x, y, .02], '+z', n, pitch, w, h, { m: o.m || 'window' }); k.box(W + .2, .06, .13, { m: o.sill || 'concrete', at: [x, y - h / 2 - .08, .04] }); if (o.bar) k.box(W, .04, .04, { m: 'darksteel', at: [x, y, .045] }); }
/** louvred opening, wall frame */
function louvre(k, x, y, w, h, m = 'steel') { k.box(w, h, .06, { m: 'gun', at: [x, y, .01] }); const n = Math.max(2, Math.round(h / .2)); for (let i = 0; i < n; i++) k.box(w - .08, .05, .1, { m, at: [x, y - h / 2 + h * (i + .5) / n, .05], rot: [.5, 0, 0] }); }
/** lamp housing on a bracket; the light point of the catalogue lies just in front of it. Wall frame */
function lamp(k, x, y, z = .2, m = 'lampWarm', w = .34) { k.box(.07, .07, z + .06, { m: 'darksteel', at: [x, y + .16, z / 2 - .05] }).box(w, .15, .16, { m: 'darksteel', at: [x, y + .11, z], bevel: .03 }).box(w - .07, .1, .08, { m, at: [x, y + .035, z + .055], rot: [.5, 0, 0] }); }
/** box on a roof with grille and curb */
function hvac(k, x, y, z, w, d, h, m = 'steel') { k.box(w + .14, .1, d + .14, { m: 'concreteDark', at: [x, y + .04, z] }).box(w, h, d, { m, at: [x, y + h / 2 + .06, z], bevel: .05 }); k.box(w * .62, .04, d * .62, { m: 'gun', at: [x, y + h + .07, z] }); for (let i = -1; i < 2; i++) k.box(w * .62, .04, .05, { m, at: [x, y + h + .1, z + i * d * .2] }); on(k, '+z', [x, y + h * .5 + .05, z + d / 2], q => louvre(q, 0, 0, w * .7, h * .5, m)); }
/** mushroom ventilator */
const cowl = (k, x, y, z, r = .16, h = .3, m = 'steel') => k.cyl(r, r, h, { m, at: [x, y + h / 2, z], n: 8 }).cyl(r * 1.7, r * .8, r * .9, { m: 'darksteel', at: [x, y + h + r * .3, z], n: 8 });
/** roof fan: housing in the current part, blades as their own part */
function roofFan(k, name, x, y, z, r, m = 'steel') {
  k.box(r * 2.3, .22, r * 2.3, { m: 'concreteDark', at: [x, y + .1, z] }); k.at([x, y + .2, z], () => { lathe(k, [[r * 1.14, 0], [r * 1.14, .3], [r, .3], [r, .02], [0, .02]], 16, { m, mats: [null, 'stripe', 'gun', 'gun'] }); });
  k.part(name, { pivot: [x, y + .38, z] }); k.at([x, y + .38, z], () => { k.cyl(r * .22, r * .18, .14, { m: 'hazard', n: 8 }); for (let i = 0; i < 5; i++) k.at([0, 0, 0], [0, i / 5 * PI * 2, 0], () => k.box(r * .34, .04, r * .74, { m: 'stripe', at: [0, 0, r * .55], rot: [0, 0, .42] })); }); k.part('body');
}
/** steel portal of two posts and a beam, across z */
const bent = (k, x, y0, y1, hz, t = .12, m = 'darksteel') => { for (const s of [-1, 1]) k.box(t, y1 - y0, t, { m, at: [x, (y0 + y1) / 2, s * hz] }).box(t * 2.2, .12, t * 2.2, { m: 'concrete', at: [x, y0 + .05, s * hz] }); k.box(t * 1.15, t * 1.2, hz * 2 + t * 2, { m, at: [x, y1, 0] }); };
/** flange around a pipe */
const flange = (k, at, r, axis = 'x', m = 'darksteel') => k.cyl(r, r, .08, { m, at, axis, n: 8 });
const wheel = (k, at, r, w, axis = 'x', m = 'gun') => k.cyl(r, r, w, { m, at, axis, n: 10 }).cyl(r * .45, r * .45, w + .05, { m: 'steel', at, axis, n: 6 });

// ------------------------------------------------------------------ containers
const PAINT = ['rust', 'blue', 'ochre', 'teal', 'green', 'steel', 'red', 'verdigris', 'plaster', 'purple'];
/** shipping container along local x, base centre at the origin. ex: exposed faces 't', 'f' (+z), 'b' (-z), 'l' (+x, the doors), 'r' (-x) */
function box20(k, m, ex = 'tfblr', o = {}) {
  const L = 2.08, H = .74, D = .8, has = c => ex.includes(c), dark = m === 'steel' || m === 'plaster' ? 'darksteel' : 'foe2';
  k.box(L - .06, H - .05, D - .07, { m, at: [0, H / 2 + .01, 0] });
  for (const [c, s] of [['f', 1], ['b', -1]]) if (has(c)) { for (const e of [-1, 1]) k.box(.09, H, .07, { m, at: [e * (L / 2 - .045), H / 2, s * (D / 2 - .035)] }); if (has('t')) k.box(L - .18, .07, .06, { m, at: [0, H - .035, s * (D / 2 - .03)] }); const n = o.ribs || 6; for (let i = 0; i < n; i++) k.box(.13, H - .15, .05, { m, at: [(i - (n - 1) / 2) * (L - .24) / n, H / 2, s * (D / 2 - .035)] }); if (o.logo) k.box(.62, .2, .03, { m: o.logo, at: [-.42 * s, H * .6, s * (D / 2 + .002)] }); }
  if (has('t')) { const n = o.ribs ? 4 : 5; for (let i = 0; i < n; i++) k.box(.2, .035, D - .14, { m, at: [(i - (n - 1) / 2) * 1.95 / n, H - .01, 0] }); }
  if (has('l')) { k.box(.04, H - .04, .05, { m: dark, at: [L / 2 - .02, H / 2, 0] }); for (const z of o.ribs ? [-.18, .18] : [-.26, -.12, .12, .26]) k.box(.05, H - .12, .045, { m: 'steel', at: [L / 2 - .015, H / 2, z] }); for (const z of [-1, 1]) k.box(.06, H, .07, { m, at: [L / 2 - .03, H / 2, z * (D / 2 - .035)] }); }
  if (has('r')) for (const z of [-.2, .2]) k.box(.05, H - .12, .2, { m, at: [-L / 2 + .025, H / 2, z] });
}
/** occ: rows (z) of columns (x) of heights */
function stack(k, occ, colours, o = {}) {
  const at = (z, x) => (occ[z] && occ[z][x]) || 0, nz = occ.length, nx = occ[0].length; let i = o.start || 0;
  occ.forEach((r, z) => r.forEach((h, x) => { for (let y = 0; y < h; y++) { const m = colours[i++ % colours.length]; let ex = ''; if (y === h - 1) ex += 't'; if (at(z + 1, x) <= y) ex += 'f'; if (at(z - 1, x) <= y) ex += 'b'; if (at(z, x + 1) <= y) ex += 'l'; if (at(z, x - 1) <= y) ex += 'r'; if (!ex) continue; const j = ((i * 7) % 5 - 2) * .02; k.at([(x - (nx - 1) / 2) * 2.17 + j, y * .745, (z - (nz - 1) / 2) * .9 - j], () => box20(k, m, ex, { ribs: 4, logo: i % 3 === 0 && ex.includes('f') ? 'stripe' : 0 })); } }));
}
const SETS = [['rust', 'blue', 'plaster', 'teal', 'rust', 'ochre', 'steel'], ['blue', 'green', 'rust', 'blue', 'steel', 'red', 'plaster'], ['ochre', 'verdigris', 'rust', 'steel', 'purple', 'ochre', 'teal'], ['red', 'steel', 'teal', 'plaster', 'green', 'rust', 'blue']];

export default {
  // ================================================================ cranes
  gantry(k, v) {
    const M = pick(v, ['ochre', 'blue', 'verdigris', 'rust']), M2 = pick(v, ['darksteel', 'darksteel', 'concrete2', 'darksteel']), T = 'darksteel';
    k.mirror(q => { // one leg frame
      q.box(.56, .36, 3.1, { m: M, at: [3.6, .62, 0], bevel: .06 }); on(q, '+x', [3.88, .62, 0], w => { hazard(w, -1.2, 0, .6, .26); hazard(w, 1.2, 0, .6, .26); });
      for (const z of [-1.2, 1.2]) { q.box(.3, .26, .9, { m: T, at: [3.6, .36, z], top: [1, .6] }); for (const d of [-.26, .26]) wheel(q, [3.6, .19, z + d], .19, .4); }
      for (const s of [-1, 1]) { q.bar([3.6, .7, s * 1.3], [3.6, 8.15, s * .72], .34, { m: M, h: .4 }); q.box(.44, .12, .5, { m: T, at: [3.6, 3.5, s * 1.085] }).box(.44, .12, .5, { m: T, at: [3.6, 6.2, s * .87] }); q.bar([3.6, 3.6, s * 1.0], [3.6, 6.1, -s * .75], .13, { m: M2 }); }
      q.box(.3, .32, 2.1, { m: M, at: [3.6, 3.5, 0] }).box(.28, .26, 1.7, { m: M, at: [3.6, 6.2, 0] }).box(.5, .3, 1.7, { m: M, at: [3.6, 8.0, 0] });
    });
    // stairs up the +x leg, machine houses on the legs
    const X = 3.98; for (let i = 0; i < 4; i++) { const y = .8 + i * 1.75, s = i & 1 ? -1 : 1; k.at([X, y, -s * .52], [0, s > 0 ? 0 : PI, 0], () => stair(k, 1.7, 1.04, .26, { m: 'steel', n: 9, side: s })); k.box(.34, .06, .4, { m: 'steel', at: [X, y + 1.7, s * .7] }); }
    k.box(.62, .92, 1.1, { m: M2, at: [-3.6, 4.16, 0], bevel: .05 }).box(.72, .07, 1.24, { m: 'roof', at: [-3.6, 4.65, 0] }).box(.9, .08, 1.7, { m: 'steel', at: [-3.6, 3.68, 0] }); on(k, '+x', [-3.29, 4.1, 0], w => { louvre(w, -.25, 0, .4, .5); w.box(.24, .46, .05, { m: 'red', at: [.28, -.14, .02] }); });
    k.cyl(.5, .5, .1, { m: 'red', at: [3.98, 1.7, 1.0], axis: 'x', n: 14 }).cyl(.36, .36, .3, { m: 'rubber', at: [3.86, 1.7, 1.0], axis: 'x', n: 12 });
    // main girders with walkway, stops and power line
    for (const s of [-1, 1]) { k.box(8.9, .62, .3, { m: M, at: [0, 8.42, s * .62] }).box(8.9, .07, .4, { m: T, at: [0, 8.12, s * .62] }).box(8.9, .08, .1, { m: 'steel', at: [0, 8.76, s * .56] }); for (let i = -4; i <= 4; i++) k.box(.09, .52, .36, { m: M, at: [i * 1.02, 8.44, s * .62] }); k.box(8.6, .5, .05, { m: T, at: [0, 8.44, s * .46] }); }
    for (const x of [-4.3, 4.3]) k.box(.3, .5, 1.2, { m: M, at: [x, 8.42, 0] }).box(.12, .2, .9, { m: 'hazard', at: [x, 8.78, 0] });
    k.box(8.9, .05, .34, { m: 'steel', at: [0, 8.5, .95] }); rail(k, [[-4.42, 1.1], [4.42, 1.1]], 8.52, { step: .9 }); for (let i = -3; i <= 3; i += 2) k.box(.08, .2, .3, { m: T, at: [i, 8.38, .92] });
    on(k, '+z', [0, 8.42, .8], w => digits(w, pick(v, ['07', '12', '04', '09']), 2.0, 0, .4)); on(k, '-z', [0, 8.42, -.8], w => digits(w, pick(v, ['07', '12', '04', '09']), 1.2, 0, .4));
    for (const x of [-2, 2.6]) for (const s of [-1, 1]) k.box(.5, .2, .26, { m: T, at: [x, 7.98, s * .62] }).box(.4, .07, .2, { m: 'lampWarm', at: [x, 7.87, s * .62] });
    // trolley with winch house and driver's cab
    k.part('trolley', { pivot: [0, 8.8, 0] }); k.box(1.7, .14, 1.5, { m: T, at: [0, 8.88, 0] }); for (const x of [-.6, .6]) for (const s of [-1, 1]) k.box(.3, .12, .12, { m: 'gun', at: [x, 8.82, s * .56] });
    k.box(1.0, .4, .96, { m: pick(v, ['plaster', 'stripe', 'plaster', 'steel']), at: [-.1, 9.12, 0], bevel: .06 }).box(.5, .04, .5, { m: 'gun', at: [-.1, 9.33, 0] }).cyl(.17, .17, .5, { m: 'steel', at: [.62, 9.08, 0], axis: 'z' });
    k.box(.14, .8, .14, { m: T, at: [1.0, 8.5, 0] }).box(.62, .5, .6, { m: 'stripe', at: [1.05, 7.86, 0], bevel: .06 }).box(.66, .24, .5, { m: 'glass', at: [1.07, 7.86, 0] }).box(.46, .24, .64, { m: 'glass', at: [1.05, 7.86, 0] });
    for (const x of [-.24, .24]) for (const z of [-.3, .3]) k.box(.05, 2.9, .05, { m: 'gun', at: [x, 7.3, z] });
    k.part('hook', { parent: 'trolley', pivot: [0, 6.6, 0] }); for (const x of [-.24, .24]) for (const z of [-.3, .3]) k.box(.05, 2.3, .05, { m: 'gun', at: [x, 7.8, z] });
    k.box(.7, .16, .8, { m: 'hazard', at: [0, 6.74, 0], bevel: .04 }).box(.2, .12, 1.98, { m: 'hazard', at: [0, 6.62, 0] }); for (const z of [-.98, .98]) k.box(.82, .14, .14, { m: T, at: [0, 6.6, z] });
    k.at([0, 5.8, 0], [0, HALF, 0], () => box20(k, pick(v, ['blue', 'rust', 'ochre', 'teal']), 'tfblr', { logo: 'stripe' })); k.mount('tip', [0, 5.75, 0], [0, -1, 0]);
    return { anim(e, P) { const u = (e.run || 0) / 46 + (e.seed || 0) * 3, s = shuttle(u), w = shuttle(u * 2 + .54); P.trolley.x = -2.3 + 4.6 * s; P.hook.y = -3 * w; P.hook.rx = Math.sin((e.run || 0) * 1.1) * .012; } };
  },
  towercrane(k, v) {
    const M = pick(v, ['ochre', 'red', 'blue', 'stripe']), T = 'darksteel';
    k.box(1.96, .34, 1.96, { m: 'concrete', at: [0, .15, 0], bevel: .06 }).box(1.3, .3, 1.3, { m: 'concrete2', at: [0, .45, 0] }); for (const s of [-1, 1]) for (const r of [-1, 1]) k.box(.42, .4, .42, { m: 'concreteDark', at: [s * .72, .5, r * .72] }).bar([s * .7, .6, r * .7], [s * .36, 1.6, r * .36], .09, { m: M });
    k.truss([0, .5, 0], [0, 10.5, 0], .74, { m: M, t: .11, step: .84 }); for (const y of [3.9, 7.4]) k.box(.94, .08, .94, { m: T, at: [0, y, 0] }); k.box(1.0, .9, 1.0, { m: T, at: [0, 9.5, 0], bevel: .05 }).box(1.12, .08, 1.12, { m: 'steel', at: [0, 9.1, 0] }); rail(k, [[-.55, -.55], [-.55, .55], [.55, .55], [.55, -.55], [-.55, -.55]], 9.14, { step: .55 });
    on(k, '+z', [0, 9.62, .5], w => digits(w, pick(v, ['3', '5', '8', '1']), 0, .02, .44)); on(k, '+x', [.5, 9.62, 0], w => digits(w, pick(v, ['3', '5', '8', '1']), 0, .02, .44)); k.cyl(.46, .46, .26, { m: 'steel', at: [0, 10.5, 0], n: 14 });
    k.part('jib', { pivot: [0, 10.62, 0] }); k.cyl(.52, .48, .16, { m: T, at: [0, 10.7, 0], n: 14 }).box(.8, .4, .76, { m: M, at: [0, 10.95, 0], bevel: .05 });
    k.truss([.35, 11.05, 0], [6.1, 11.05, 0], .56, { w2: .34, m: M, t: .09, step: .62 }); k.box(.12, .42, .42, { m: T, at: [6.12, 11.05, 0] }).box(.06, .16, .16, { m: 'lampRed', at: [6.2, 11.14, 0] });
    for (const s of [-1, 1]) k.box(2.7, .14, .1, { m: M, at: [-1.6, 10.92, s * .3] }); k.box(2.6, .05, .62, { m: 'steel', at: [-1.6, 10.99, 0] }); rail(k, [[-.5, .32], [-2.0, .32]], 11.02, { step: .5 }); rail(k, [[-.5, -.32], [-2.0, -.32]], 11.02, { step: .5 });
    for (let i = 0; i < 3; i++) k.box(.26, .84, .62, { m: i & 1 ? 'concrete2' : 'concrete', at: [-2.84 + i * .29, 10.72, 0], bevel: .03 }); k.box(.6, .34, .5, { m: 'green', at: [-1.5, 11.2, 0], bevel: .05 }).cyl(.17, .17, .44, { m: 'steel', at: [-1.02, 11.18, 0], axis: 'z' });
    for (const s of [-1, 1]) k.bar([-.2, 11.1, s * .24], [0, 12.0, 0], .09, { m: M }).bar([.3, 11.1, s * .24], [0, 12.0, 0], .09, { m: M }); k.bar([0, 11.98, 0], [3.9, 11.28, 0], .055, { m: 'gun' }).bar([0, 11.98, 0], [-2.5, 11.1, 0], .055, { m: 'gun' }).box(.16, .12, .16, { m: 'lampRed', at: [0, 12.02, 0] });
    k.box(.56, .6, .44, { m: 'stripe', at: [.42, 10.62, .56], bevel: .06 }).box(.6, .26, .34, { m: 'glass', at: [.45, 10.66, .56] }).box(.4, .26, .48, { m: 'glass', at: [.44, 10.66, .57] });
    k.box(.3, .14, .3, { m: T, at: [4, 10.74, 0] }).box(.22, .06, .22, { m: 'lampWarm', at: [4, 10.65, 0] });
    k.part('hook', { parent: 'jib', pivot: [2.9, 10.8, 0] }); k.box(.5, .1, .5, { m: 'gun', at: [2.9, 10.76, 0] }); for (const s of [-.12, .12]) k.box(.045, 4.4, .045, { m: 'gun', at: [2.9 + s, 8.6, 0] }); k.box(.34, .34, .16, { m: 'hazard', at: [2.9, 6.36, 0], bevel: .04 }).box(.1, .24, .08, { m: T, at: [2.9, 6.1, 0] });
    for (const s of [-1, 1]) k.bar([2.9, 6.05, 0], [2.9 + s * .7, 5.48, 0], .045, { m: 'gun' }); for (let i = 0; i < 3; i++) k.box(2.0, .1, .13, { m: 'rust', at: [2.9, 5.42, (i - 1) * .16] }); k.box(.12, .15, .5, { m: T, at: [2.2, 5.42, 0] }).box(.12, .15, .5, { m: T, at: [3.6, 5.42, 0] }).mount('tip', [2.9, 5.3, 0], [0, -1, 0]);
    return { anim(e, P) { const r = e.run || 0, s = (e.seed || 0) * 6.28; P.jib.ry = Math.sin(r * .045 + s) * 1.5 + Math.sin(r * .021 + s * 2) * .8; P.hook.x = 1.5 * Math.sin(r * .06 + s * 3); P.hook.ry = .3 * Math.sin(r * .11 + s); P.hook.rx = .012 * Math.sin(r * 1.3); } };
  },

  // ================================================================ containers
  containers(k, v) {
    stack(k, pick(v, [[[2, 1], [2, 2]], [[1, 2], [1, 1]], [[2, 2], [1, 2]], [[1, 1], [2, 1]]]), pick(v, SETS)); if (v % 4 !== 2) { k.part('top', { breakAt: .5 }); k.at(pick(v, [[1.02, .745, -.42], [-1.05, .745, .4], [0, 0, 0], [1.1, .745, -.42]]), [0, pick(v, [.06, -.1, 0, .16]), 0], () => box20(k, pick(v, ['ochre', 'verdigris', 'red', 'rust']), 'tfblr', { ribs: 5 })); }
  },
  containers2(k, v) {
    stack(k, pick(v, [[[4, 3], [3, 4], [3, 2], [2, 1]], [[3, 4], [2, 3], [3, 3], [1, 2]], [[4, 4], [4, 2], [2, 2], [2, 3]], [[2, 4], [3, 3], [4, 2], [3, 1]]]), pick(v, SETS), { start: v });
    k.part('top', { breakAt: .45 }); k.at(pick(v, [[1.08, .745, 1.34], [-1.1, .745, 1.34], [1.08, 1.49, .43], [1.08, .745, 1.34]]), [0, pick(v, [.09, -.12, .05, -.07]), 0], () => box20(k, pick(v, ['ochre', 'red', 'blue', 'ochre']), 'tfblr', { ribs: 5, logo: 'stripe' }));
  },
  container(k, v) { box20(k, pick(v, ['rust', 'blue', 'ochre', 'teal']), 'tfblr', { logo: pick(v, ['stripe', 0, 'plaster', 'stripe']) }); },

  // ================================================================ halls
  warehouse(k, v) {
    const W = pick(v, ['brick', 'teal', 'plaster', 'rust']), R = pick(v, ['roof', 'rust', 'verdigris', 'roof']), C = 'concrete', F = 3.34, saw = v % 2 === 0;
    k.box(10, .3, 7, { m: 'concrete2', at: [0, .12, 0], bevel: .05 }).box(9.6, 2.3, 6.6, { m: W, at: [0, 1.35, 0] }).box(9.72, .5, 6.72, { m: 'concreteDark', at: [0, .5, 0] });
    for (const [f, n, half, d] of [['+z', 6, 4.72, F], ['-z', 6, 4.72, F], ['+x', 4, 3.22, 4.84], ['-x', 4, 3.22, 4.84]]) on(k, f, [Math.sin(YAW[f]) * d, 0, Math.cos(YAW[f]) * d], w => { for (let i = 0; i <= n; i++) w.box(.22, 2.36, .16, { m: C, at: [-half + 2 * half * i / n, 1.36, -.02] }); w.box(half * 2 + .2, .16, .2, { m: C, at: [0, 2.52, 0] }); });
    if (saw) { // sawtooth roof: glazing toward +z
      for (let i = 0; i < 4; i++) { const z1 = 3.3 - i * 1.65, z0 = z1 - 1.65; k.prism([[z0, 2.5], [z1, 2.5], [z1, 3.22], [z1 - .14, 3.32], [z0, 2.66]], -4.82, 4.82, { axis: 'x', m: C, side: R }); on(k, '+z', [0, 2.94, z1 + .01], w => { w.box(9.3, .5, .05, { m: 'darksteel', at: [0, 0, 0] }); for (let j = 0; j < 5; j++) w.windows([(j - 2) * 1.84, 0, .03], '+z', 3, .54, .46, .34, { m: 'window' }); }); for (let j = -2; j <= 2; j++) k.bar([j * 1.84 + .92, 2.72, z0 + .12], [j * 1.84 + .92, 3.35, z1 - .2], .07, { m: C }); }
      hvac(k, -3.4, 2.92, -.75, .8, .7, .42); cowl(k, 1.2, 3.05, 1.0, .14, .22); cowl(k, 2.6, 3.05, -2.3, .14, .22);
    } else { // shallow gable with ridge light
      k.prism([[-3.42, 2.56], [3.42, 2.56], [3.42, 2.66], [0, 3.2], [-3.42, 2.66]], -4.95, 4.95, { axis: 'x', m: C, side: R }); const a = Math.atan2(.54, 3.42);
      for (const s of [-1, 1]) { for (let i = -4; i <= 4; i++) k.bar([i * 1.18, 3.2, s * .3], [i * 1.18, 2.7, s * 3.36], .06, { m: R }); for (const x of [-3, 0, 3]) k.at([x, 2.96, s * 1.75], [s * a, 0, 0], () => { k.box(1.0, .1, 1.7, { m: 'darksteel' }); for (let j = 0; j < 3; j++) k.box(.86, .05, .46, { m: 'window', at: [0, .05, (j - 1) * .54] }); }); }
      k.box(8.6, .26, .5, { m: 'darksteel', at: [0, 3.22, 0] }).box(8.8, .07, .74, { m: C, at: [0, 3.38, 0] }); for (const x of [-4.0, -1.5, 1.5, 4.0]) cowl(k, x, 2.85, x > 0 ? 1.7 : -1.7, .17, .3); 
    }
    on(k, '+z', [0, .27, F - .02], w => { // loading docks
      for (const x of [-3.12, 0, 3.12]) { shutter(w, x, .06, 1.3, 1.32, { m: pick(v, ['steel', 'ochre', 'blue', 'steel']) }); w.box(1.7, .08, .36, { m: 'darksteel', at: [x, 1.84, .16], rot: [.16, 0, 0] }); w.box(1.36, .1, .3, { m: 'steel', at: [x, .04, .16] }); }
      digits(w, '1', -3.92, 1.5, .4); digits(w, '2', -.8, 1.5, .4); digits(w, '3', 2.32, 1.5, .4); for (const x of [-3, 3]) lamp(w, x, 2.33, .3);
      wins(w, -1.56, 1.35, 2, .34, .26, .34); wins(w, 1.56, 1.35, 2, .34, .26, .34);
    });
    on(k, '-z', [0, .27, -F + .02], w => { shutter(w, 1.57, .02, 1.3, 1.3, { m: 'steel' }); shutter(w, -3.14, .02, 1.3, 1.3, { m: 'steel' }); door(w, 3.15, 0); door(w, -.6, 0); for (const x of [-1.57, 0.1, 3.14]) wins(w, x, 1.62, 3, .34, .26, .3); for (const x of [-4.4, 4.4]) w.box(.09, 2.2, .1, { m: 'steel', at: [x, 1.12, .1] }); });
    on(k, '+x', [4.8, .27, 0], w => { door(w, 2.4, .3, { m: 'blue' }); w.box(.8, .3, .4, { m: 'concrete', at: [2.4, .13, .2] }); w.at([1.6, 0, .2], [0, HALF, 0], () => stair(w, .28, .42, .36, { solid: 1, rail: 0, m: 'concrete' })); rail(w, [[2.02, .36], [2.78, .36], [2.78, .06]], .28); shutter(w, 0, .02, 1.3, 1.5, { m: pick(v, ['green', 'steel', 'rust', 'ochre']) }); wins(w, -2.15, 1.5, 4, .34, .26, .34); wins(w, 2.0, 1.72, 2, .34, .26, .3); w.box(.12, 2.3, .12, { m: 'steel', at: [-1.2, 1.1, .1] }); digits(w, pick(v, ['14', '27', '31', '08']), -2.15, .78, .42); });
    on(k, '-x', [4.8 * -1, .27, 0], w => { hvac(w, -1.8, -.05, .0, 1.2, .5, .8, 'steel'); wins(w, 0, 1.6, 6, .34, .26, .34); w.tube([[-1.8, .7, .05], [-1.8, 1.9, .1], [-1.8, 2.1, -.1]], .11, { m: 'steel' }); door(w, 1.6, 0); w.box(.09, 2.2, .1, { m: 'steel', at: [2.9, 1.12, .1] }); });
    if (saw) on(k, '+x', [4.83, 0, 0], w => { for (let i = 0; i < 4; i++) louvre(w, -3.3 + i * 1.65 + .42, 2.78, .5, .3); });
  },
  factory(k, v) {
    const W = pick(v, ['brick', 'plaster', 'rust', 'concrete']), W2 = pick(v, ['verdigris', 'blue', 'ochre', 'teal']), C = 'concrete';
    k.box(12, .2, 8, { m: 'concreteDark', at: [0, .08, 0], bevel: .04 });
    // main hall
    k.box(7.5, 3.0, 7.5, { m: W, at: [-2.1, 1.65, .0] }).box(7.62, .5, 7.62, { m: 'concreteDark', at: [-2.1, .42, 0] }).box(7.7, .26, 7.7, { m: C, at: [-2.1, 3.16, 0] }).box(7.36, .1, 7.36, { m: 'roof', at: [-2.1, 3.27, 0] });
    for (const s of [-1, 1]) k.box(7.8, .22, .16, { m: C, at: [-2.1, 3.36, s * 3.8] }).box(.16, .22, 7.76, { m: C, at: [-2.1 + s * 3.82, 3.36, 0] });
    const face = (f, n, half, fn) => { const x = f === '+x' ? 1.65 : f === '-x' ? -5.85 : -2.1, z = f === '+z' ? 3.75 : f === '-z' ? -3.75 : 0; on(k, f, [x, 0, z], w => { for (let i = 0; i <= n; i++) w.box(.26, 3.0, .2, { m: C, at: [-half + 2 * half * i / n, 1.65, 0] }); fn(w); }); };
    face('+z', 4, 3.7, w => { for (const x of [-2.78, -.93, .93]) wins(w, x, 1.98, 4, .33, .26, .9, { bar: 1 }); shutter(w, 2.78, .18, 1.2, 1.7, { m: 'steel' }); door(w, -2.78, .18); w.box(1.0, .5, .3, { m: 'steel', at: [.93, .72, .12], bevel: .04 }); lamp(w, -1.9, 3.0, .28); lamp(w, 3.1, 3.0, .28); digits(w, pick(v, ['04', '11', '23', '16']), -.93, .82, .46); w.tube([[1.85, .2, .22], [1.85, 2.8, .22], [1.4, 2.95, .22], [-3.4, 2.95, .22]], .07, { m: 'copper' }); });
    face('-z', 4, 3.7, w => { for (const x of [-2.78, .93, 2.78]) wins(w, x, 1.98, 4, .33, .26, .9, { bar: 1 }); shutter(w, -.93, .18, 1.2, 1.7, { m: 'steel' }); door(w, 1.4, .18); louvre(w, 2.78, .85, .9, .5); });
    face('-x', 4, 3.7, w => { for (const x of [-2.78, -.93, 2.78]) wins(w, x, 1.98, 4, .33, .26, .9, { bar: 1 }); shutter(w, .93, .18, 1.2, 1.9, { m: 'ochre' }); door(w, -2.78, .18); w.tube([[1.85, .2, .2], [1.85, 3.3, .2], [1.85, 3.6, -.1], [1.85, 3.6, -.8]], .15, { m: 'steel', n: 8 }); });
    // monitor roof with glowing clerestory
    k.box(6.5, .76, 1.7, { m: C, at: [-2.1, 3.66, 1.75] }).prism([[.7, 4.0], [2.8, 4.0], [2.8, 4.1], [1.75, 4.42], [.7, 4.1]], -5.5, 1.3, { axis: 'x', m: 'roof' }); for (const f of ['+z', '-z']) on(k, f, [-2.1, 3.72, f === '+z' ? 2.61 : .89], w => { for (let i = 0; i < 4; i++) wins(w, (i - 1.5) * 1.6, 0, 4, .35, .28, .36, { sill: 'darksteel' }); });
    for (let i = 0; i < 6; i++) k.box(.07, .06, 1.0, { m: C, at: [-4.8 + i * 1.08, 4.3, 2.26], rot: [.3, 0, 0] });
    // chimneys with flues
    for (const [i, x] of [[1, -4], [2, -1.6]]) { k.box(1.44, .7, 1.44, { m: C, at: [x, 3.6, -2], bevel: .08 }).cyl(.56, .56, .3, { m: 'concrete2', at: [x, 4.05, -2], n: 14 }); k.at([x, 4.1, -2], () => lathe(k, [[.5, 0], [.47, 1.0], [.44, 1.9], [.42, 2.35], [.4, 2.95], [.47, 3.0], [.47, 3.3], [.41, 3.38], [.29, 3.38], [.27, 2.6], [0, 2.6]], 14, { m: 'brick', mats: ['brick', 'brick', 'stripe', 'red', 'concrete', 'concrete', 'concrete', 'concreteDark', 'gun', 'gun'] }));
      for (const y of [4.9, 5.8]) hoop(k, .52, .08, [x, y, -2], 14); on(k, '+x', [x + .42, 0, -2], w => ladder(w, 0, 4.1, 7.2, .1)); k.tube([[x, 3.9, -1.4], [x, 3.9, -.7], [x, 3.62, -.2], [x, 3.62, .9]], .26, { m: 'rust', n: 8 }); flange(k, [x, 3.9, -1.0], .33, 'z'); flange(k, [x, 3.62, .3], .33, 'z'); k.mount('smoke' + i, [x, 7.5, -2], [0, 1, 0]); }
    hvac(k, -2.8, 3.3, -3.0, .7, .6, .44); cowl(k, -5.3, 3.3, -.4); cowl(k, -5.3, 3.3, -3.2); hvac(k, .75, 3.3, -3.1, .9, .7, .4, W2);
    roofFan(k, 'fan1', .55, 3.3, -1.6, .52, W2);
    // furnace house
    const mx = 3.75, hw = 1.06; k.box(4.3, 4.1, 4.6, { m: W2, at: [mx, 2.2, -1.5] }); k.box(4.4, .6, 4.7, { m: 'concreteDark', at: [mx, .42, -1.5] }).box(4.5, .2, 4.8, { m: C, at: [mx, 4.24, -1.5] }).box(4.2, .1, 4.5, { m: 'roof', at: [mx, 4.32, -1.5] }); for (const s of [-1, 1]) k.box(4.56, .2, .14, { m: C, at: [mx, 4.42, -1.5 + s * 2.36] }).box(.14, .2, 4.84, { m: C, at: [mx + s * 2.22, 4.42, -1.5] });
    roofFan(k, 'fan2', 2.75, 4.36, -2.6, .62, 'steel'); roofFan(k, 'fan3', 4.65, 4.36, -2.6, .62, 'steel'); k.cyl(.42, .42, .8, { m: 'rust', at: [2.5, 4.75, -.2], n: 12 }).cyl(.42, .16, .3, { m: 'rust', at: [2.5, 5.3, -.2], n: 12 }).tube([[2.5, 5.35, -.2], [2.5, 5.7, -.2], [2.9, 5.85, -.2], [3.7, 5.7, -.2], [3.9, 5.2, -.2], [3.9, 4.3, -.2]], .15, { m: 'steel', n: 8 }); 
    // furnace mouth: portal in front of the hall, glowing inside
    for (const s of [-1, 1]) k.box(.62, 2.3, 1.1, { m: 'brick', at: [mx - .35 + s * (hw + .3), 1.3, 1.2] }); k.box(3.4, .8, 1.1, { m: 'brick', at: [mx - .35, 2.1, 1.2] }).box(3.5, .16, 1.24, { m: 'darksteel', at: [mx - .35, 2.52, 1.2] }).box(2.2, .16, .16, { m: 'darksteel', at: [mx - .35, 1.7, 1.78] }); for (const x of [-1.6, -.55, .55, 1.6]) k.box(.12, x * x > 1 ? 2.4 : .8, .12, { m: 'darksteel', at: [mx - .35 + x, x * x > 1 ? 1.3 : 2.1, 1.78] });
    k.box(2.12, 1.5, .1, { m: 'fire', at: [mx - .35, .95, .88] }).box(2.12, .06, .8, { m: 'gun', at: [mx - .35, .24, 1.3] }).box(.5, .05, .8, { m: 'fire', at: [mx - 1.1, .26, 1.3] }).box(.5, .05, .8, { m: 'fire', at: [mx + .4, .26, 1.3] }).box(2.1, .5, .06, { m: 'rust', at: [mx - .35, 1.5, 1.7] }); for (const x of [-.6, 0, .6]) k.box(.09, .5, .1, { m: 'darksteel', at: [mx - .35 + x, 1.5, 1.72] });
    // roller table into the cooling hood
    for (const s of [-1, 1]) k.box(.14, .34, 2.0, { m: 'darksteel', at: [mx - .35 + s * .72, .32, 2.6] }); for (let i = 0; i < 6; i++) k.cyl(.08, .08, 1.36, { m: 'steel', at: [mx - .35, .4, 1.86 + i * .27], axis: 'x', n: 6 }); k.box(1.9, .84, .7, { m: 'steel', at: [mx - .35, .58, 3.55], bevel: .08 }).box(1.4, .34, .06, { m: 'gun', at: [mx - .35, .52, 3.2] }); k.box(.5, .3, .4, { m: 'darksteel', at: [mx - .35, 1.1, 3.55] });
    k.box(.4, .5, .5, { m: 'green', at: [2.15, .42, 2.7], bevel: .05 }); k.box(.62, .4, .5, { m: 'rust', at: [2.2, .36, 3.4] });
    k.part('billets'); for (let i = 0; i < 4; i++) k.box(1.1, .12, .24, { m: 'rust', at: [mx - .35, .54, 1.3 + i * .55] }).box(.94, .04, .12, { m: 'fire', at: [mx - .35, .595, 1.3 + i * .55] }); k.part('body');
    // conveyor gallery up the outer wall
    const a = [5.5, .72, 3.5], b = [5.5, 3.9, -.6]; k.bar(a, b, .74, { m: W2 === 'ochre' ? 'steel' : 'ochre', h: .62 }).bar([5.5, 1.1, 3.55], [5.5, 4.28, -.55], .84, { m: 'roof', h: .08 }); for (let i = 0; i < 6; i++) { const t = (i + .6) / 6.4; k.at([5.5, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], [Math.atan2(3.18, 4.1), 0, 0], () => { k.box(.8, .24, .34, { m: 'window', at: [0, .04, 0] }); k.box(.82, .68, .07, { m: 'darksteel', at: [0, 0, .34] }); }); }
    for (const [y, z] of [[1.7, 1.9], [2.7, .7]]) for (const x of [5.2, 5.8]) k.box(.12, y, .12, { m: 'darksteel', at: [x, y / 2 + .1, z] }); k.box(.96, 1.05, .8, { m: 'concrete2', at: [5.45, .66, 3.5], bevel: .06 }).box(1.02, .1, .86, { m: 'roof', at: [5.45, 1.42, 3.5] }); on(k, '+z', [5.3, .16, 3.9], w => { door(w, .12, 0, { lamp: 0, m: 'blue' }); }); k.box(.1, 1.1, .1, { m: 'darksteel', at: [5, 1.9, 3.86] }); on(k, '+z', [5, 2.36, 3.84], w => lamp(w, 0, 0, .24)); k.box(.8, .7, .7, { m: 'steel', at: [5.5, 4.5, -.75], bevel: .06 });
    on(k, '+x', [5.9, 0, -1.5], w => { for (const x of [.2, 1.75]) w.box(.2, 3.9, .14, { m: C, at: [x, 2.2, 0] }); w.box(.2, 3.9, .14, { m: C, at: [-2.2, 2.2, 0] }); wins(w, .98, 2.9, 3, .36, .28, .8, { bar: 1 }); shutter(w, 1.0, .18, 1.0, 1.4, { m: 'steel' }); louvre(w, -.55, 1.2, .8, .9); });
    on(k, '-z', [mx, 0, -3.8], w => { for (const x of [-2.05, 0, 2.05]) w.box(.22, 3.9, .16, { m: C, at: [x, 2.2, 0] }); for (const x of [-1.02, 1.02]) wins(w, x, 3.1, 4, .36, .28, .8, { bar: 1 }); louvre(w, 1.02, 1.3, 1.2, 1.1); door(w, -1.02, .18); w.tube([[0.35, .2, .2], [.35, 3.6, .2], [.1, 3.9, .2], [-1.8, 3.9, .2]], .1, { m: 'copper' }); });
    on(k, '+z', [mx, 0, .82], w => { wins(w, -.4, 3.3, 6, .38, .3, .7, { bar: 1 }); });
    k.mount('smoke3', [2.5, 5.6, -.2], [0, 1, 0]);
    return { anim(e, P) { const r = e.run || 0; P.fan1.ry = r * 2.6; P.fan2.ry = r * 2.1; P.fan3.ry = -r * 1.8; P.billets.z = (r * .22) % .55; } };
  },

  // ================================================================ process plant
  refinery(k, v) {
    const S = pick(v, ['steel', 'plaster', 'steel', 'verdigris']), A = pick(v, ['verdigris', 'rust', 'ochre', 'blue']), T = 'darksteel', C = 'concrete';
    k.box(8, .2, 7, { m: 'concreteDark', at: [0, .08, 0], bevel: .04 }).box(3.0, .16, 2.6, { m: C, at: [-2, .24, -1.2] }).box(2.6, .16, 2.4, { m: C, at: [1.2, .24, -1.2] });
    const deck = (x, y, z, r, a0 = 0, a1 = PI * 2) => { k.cyl(r, r, .08, { m: T, at: [x, y, z], n: 14 }); k.at([x, 0, z], () => rail(k, ringPts(r - .03, 9, a0, a1), y + .03, { step: 1 })); };
    // atmospheric column with the flare riser
    k.cyl(.92, .8, .5, { m: C, at: [-2, .5, -1], n: 16 }); k.at([-2, .7, -1], () => lathe(k, [[.72, 0], [.72, 2.0], [.72, 2.1], [.72, 3.4], [.56, 3.75], [.56, 5.4], [.4, 5.72], [0, 5.85]], 16, { m: S, mats: [S, A, S, S, S, S, S] })); for (const [y, r] of [[2.1, .98], [3.9, .98], [5.5, .82]]) deck(-2, y, -1, r);
    for (const y of [1.3, 3.1, 4.95]) k.cyl(y > 4 ? .6 : .76, y > 4 ? .6 : .76, .07, { m: T, at: [-2, y, -1], n: 16 }); on(k, '+z', [-2, 0, -.2], w => { ladder(w, -.35, .4, 3.9, .02); ladder(w, .3, 3.9, 5.6, -.14); }); k.cyl(.12, .1, 1.7, { m: 'rust', at: [-2, 7.1, -1], n: 8 }).cyl(.13, .2, .26, { m: 'gun', at: [-2, 7.86, -1], n: 8 }); for (let i = 0; i < 3; i++) { const q = i / 3 * PI * 2 + .5; k.bar([-2 + Math.sin(q) * .5, 6.2, -1 + Math.cos(q) * .5], [-2, 7.4, -1], .05, { m: T }); }
    k.mount('flame', [-2, 8, -1], [0, 1, 0]).mount('smoke1', [-2, 8.3, -1], [0, 1, 0]); on(k, '+z', [-2, 5, -.44], w => lamp(w, 0, .3, .5));
    // vacuum column
    k.cyl(.8, .7, .4, { m: C, at: [1, .45, -1], n: 14 }); k.at([1, .6, -1], () => lathe(k, [[.44, 0], [.44, .9], [.64, 1.25], [.64, 3.3], [.42, 3.7], [.42, 4.5], [.28, 4.8], [0, 4.9]], 14, { m: A, mats: [A, S, A, A, S, S, S] })); deck(1, 1.75, -1, .9); deck(1, 4.35, -1, .72); for (const y of [2.6, 3.4]) k.cyl(.68, .68, .07, { m: T, at: [1, y, -1], n: 14 }); on(k, '+z', [1.2, 0, -.34], w => ladder(w, 0, .4, 4.3, .06));
    // slim strippers on a common frame
    for (const [x, h, m] of [[2.62, 3.9, S], [3.4, 3.2, 'rust']]) { k.cyl(.27, .27, h, { m, at: [x, h / 2 + .2, -1.7], n: 10 }).ball(.27, { m, at: [x, h + .2, -1.7], n: 10, half: 1 }); flange(k, [x, h * .62, -1.7], .33, 'y'); } k.box(1.7, .08, .9, { m: T, at: [3.0, 2.5, -1.7] }); rail(k, [[2.18, -1.28], [3.82, -1.28], [3.82, -2.12]], 2.54); for (const x of [2.25, 3.75]) k.box(.1, 2.4, .1, { m: T, at: [x, 1.3, -1.3] });
    // overhead lines
    k.tube([[-2, 6.5, -1.0], [-1.55, 6.62, -1.0], [-1.0, 6.4, -1.0], [-.92, 5.6, -1.0], [-.92, 2.6, -1.0], [-.92, 2.0, -.6], [-.92, 2.0, .7]], .13, { m: S, n: 8 }); k.tube([[1, 5.4, -1], [1, 5.62, -1], [1.5, 5.7, -1.2], [2.05, 5.4, -1.5], [2.1, 4.3, -1.7], [2.62, 4.2, -1.7]], .1, { m: 'rust', n: 8 }); k.tube([[-2.6, 3.0, -1.3], [-3.3, 3.0, -1.6], [-3.45, 2.6, -1.6], [-3.45, .4, -1.6]], .11, { m: 'copper' });
    // fired heater at the back left
    k.box(1.0, 1.5, 1.5, { m: 'brick', at: [-3.3, .95, -2.5], bevel: .05 }).box(1.04, .1, 1.54, { m: T, at: [-3.3, 1.3, -2.5] }).box(.7, .5, 1.0, { m: S, at: [-3.3, 1.9, -2.5], top: [.5, .4] }).cyl(.2, .16, 2.4, { m: 'rust', at: [-3.3, 3.2, -2.5], n: 10 }).cyl(.21, .21, .12, { m: 'gun', at: [-3.3, 4.36, -2.5], n: 10 }); on(k, '+x', [-2.8, .6, -2.5], w => w.box(.5, .24, .05, { m: 'fire', at: [0, 0, 0] })); on(k, '-z', [-3.3, .6, -3.25], w => w.box(.5, .24, .05, { m: 'fire', at: [0, 0, 0] })); k.mount('smoke2', [-3.3, 4.5, -2.5], [0, 1, 0]);
    // pipe bridge
    for (const x of [-3.6, -1.2, 1.2, 3.6]) k.at([0, 0, .75], () => { bent(k, x, .16, 1.72, .5, .13, T); k.box(.12, .1, 1.1, { m: T, at: [x, 1.32, 0] }); }); [['copper', .09], [S, .14], [A, .11], ['rust', .08]].forEach(([m, r], i) => k.cyl(r, r, 7.9, { m, at: [0, 1.8 + r, .36 + i * .26], axis: 'x', n: 8 })); for (const x of [-2.4, .2, 2.5]) flange(k, [x, 1.94, .62], .2); k.cyl(.1, .1, 7.6, { m: 'green', at: [0, 1.46, .6], axis: 'x', n: 8 }).cyl(.1, .1, 7.6, { m: S, at: [0, 1.46, .95], axis: 'x', n: 8 });
    // drums, exchangers, pumps, control room
    for (const [x, z, r, L, m] of [[-2.7, 2.35, .5, 2.0, S], [-.1, 2.35, .36, 1.9, 'rust']]) { k.at([x, r + .52, z], () => { k.cyl(r, r, L, { m, axis: 'x', n: 14 }); for (const s of [-1, 1]) k.ball(r, { m, at: [s * L / 2, 0, 0], n: 12, scale: [.5, 1, 1] }).box(.2, r + .4, r * 1.5, { m: C, at: [s * L * .3, -r * .5 - .15, 0] }).cyl(r + .03, r + .03, .08, { m: T, at: [s * L * .3, 0, 0], axis: 'x', n: 14 }); k.box(L * .8, .05, .3, { m: T, at: [0, r + .03, 0] }); }); k.tube([[x + .3, r * 2 + .5, z], [x + .3, 2.05, z], [x + .3, 2.05, 1.2]], .08, { m: 'copper' }); }
    rail(k, [[-3.5, 2.48], [-1.9, 2.48]], 1.56); for (const x of [-1.4, -.75, -.1, .55]) k.box(.4, .14, .5, { m: C, at: [x, .24, 3.12] }).cyl(.13, .13, .34, { m: 'green', at: [x, .42, 3.05], axis: 'z', n: 8 }).cyl(.15, .15, .1, { m: T, at: [x, .42, 3.26], axis: 'z', n: 8 });
    k.box(1.9, 1.3, 1.5, { m: pick(v, ['plaster', 'concrete', 'brick', 'plaster']), at: [2.65, .8, 2.45] }).box(2.04, .12, 1.64, { m: C, at: [2.65, 1.48, 2.45] }).box(1.8, .06, 1.4, { m: 'roof', at: [2.65, 1.54, 2.45] }); hvac(k, 3.0, 1.54, 2.3, .6, .5, .3); on(k, '+z', [2.65, 0, 3.2], w => { door(w, -.6, .18, { m: 'blue' }); wins(w, .3, .95, 3, .34, .28, .3); w.box(.1, .7, .1, { m: T, at: [-.05, 1.85, -.05] }); lamp(w, -.05, 2.1, .12); }); on(k, '+x', [3.6, 0, 2.45], w => wins(w, 0, .95, 3, .36, .28, .3)); on(k, '-x', [1.7, 0, 2.45], w => wins(w, 0, .95, 2, .36, .28, .3));
    // storage bullets at the back
    k.cyl(.55, .55, 1.3, { m: S, at: [-.45, .85, -2.75], n: 14 }).cyl(.55, .1, .22, { m: S, at: [-.45, 1.6, -2.75], n: 14 }).cyl(.45, .45, 1.6, { m: 'rust', at: [.8, 1.0, -2.8], n: 12 }).cyl(.45, .08, .2, { m: 'rust', at: [.8, 1.9, -2.8], n: 12 }); flange(k, [-.45, 1.15, -2.75], .58, 'y'); k.tube([[-.45, 1.65, -2.75], [-.45, 1.95, -2.75], [.2, 2.1, -2.75], [.8, 2.05, -2.8]], .06, { m: 'copper' }); for (const x of [2.0, 3.0]) k.box(.7, .5, .7, { m: 'green', at: [x, .5, -2.9], bevel: .05 });
    // stairs to the pipe bridge
    k.at([3.8, .18, .2], [0, PI, 0], () => stair(k, 1.5, 1.2, .3, { side: -1 }));
    k.part('valve', { pivot: [3.05, 1.98, .88] }); k.cyl(.2, .2, .05, { m: 'red', at: [3.05, 2.2, .88], n: 10 }); k.part('body'); k.cyl(.04, .04, .3, { m: 'steel', at: [3.05, 2.08, .88], n: 6 });
    return { anim(e, P) { P.valve.ry = Math.sin((e.run || 0) * .3) * 1.2; } };
  },
  silo(k, v) {
    const M = pick(v, ['plaster', 'steel', 'verdigris', 'concrete']), A = pick(v, ['rust', 'blue', 'ochre', 'red']), T = 'darksteel';
    k.box(2.6, .22, 2.6, { m: 'concrete2', at: [0, .09, 0], bevel: .05 }).cyl(1.2, 1.2, .5, { m: 'concreteDark', at: [0, .4, 0], n: 18 }); k.at([0, .6, 0], () => lathe(k, [[1.1, 0], [1.1, 1.2], [1.1, 1.75], [1.1, 3.4]], 18, { m: M, mats: [M, A, M] })); for (const y of [1.15, 1.8, 2.35, 2.9, 3.45]) hoop(k, 1.14, .07, [0, y, 0], 18, y > 1.5 && y < 2 ? T : 'steel'); for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2 + .2; k.at([Math.sin(a) * 1.11, 2.3, Math.cos(a) * 1.11], [0, a, 0], () => k.box(.1, 3.4, .08, { m: 'steel' })); }
    on(k, '+z', [0, 0, 1.12], w => { door(w, .1, .2, { m: 'blue', lamp: 0 }); digits(w, pick(v, ['2', '5', '7', '1']), 0, 3.0, .62, M === 'plaster' ? 'foe2' : 'stripe', .05); lamp(w, 0, 4.3 - .16, .22); }); on(k, '-z', [0, 0, -1.12], w => shutter(w, 0, .2, .7, .9)); on(k, '-x', [-1.14, 0, 0], w => { w.box(.5, .7, .4, { m: 'steel', at: [0, .6, .1] }); });
    k.box(.8, .5, .6, { m: 'ochre', at: [1.0, .5, .75], bevel: .05 });
    k.part('cap', { pivot: [0, 4, 0], breakAt: .62 }); k.cyl(1.2, 1.2, .1, { m: T, at: [0, 4.02, 0], n: 18 }).cyl(1.14, .3, .56, { m: A, at: [0, 4.33, 0], n: 18, flat: true }).box(.56, .5, .56, { m: 'steel', at: [0, 4.75, 0], bevel: .05 }).box(.66, .08, .66, { m: 'roof', at: [0, 5.04, 0] }); cowl(k, .62, 4.3, -.3, .09, .2); k.at([0, 0, 0], () => rail(k, ringPts(1.17, 12, -2.6, 2.6), 4.05, { step: 1 }));
    k.part('leg', { pivot: [1.2, 2, 0], breakAt: .4 }); k.box(.3, 4.7, .34, { m: T, at: [1.12, 2.45, -.1] }).box(.5, .5, .5, { m: A, at: [1.05, 4.86, -.1], bevel: .06 }).bar([1.0, 4.95, -.1], [.1, 4.75, 0], .22, { m: A }).box(.44, .5, .5, { m: 'steel', at: [1.08, .45, -.1] }); on(k, '+x', [1.26, 0, -.1], w => ladder(w, 0, .3, 4.6, .06));
  },
  coolingtower(k, v) {
    const r = y => 1.86 * Math.sqrt(1 + ((y - 5.6) / 3.75) ** 2), ys = [.95, 1.7, 2.6, 3.6, 4.6, 5.6, 6.3, 6.9, 7.42], M = pick(v, ['concrete', 'plaster', 'concrete2', 'concrete']);
    k.cyl(3.15, 3.05, .34, { m: 'concrete2', at: [0, .15, 0], n: 28 }).cyl(2.6, 2.4, .9, { m: 'gun', at: [0, .7, 0], n: 20 });
    const out = ys.map(y => [r(y), y]), inn = [...ys].reverse().map(y => [r(y) - .16, y]); lathe(k, [...out, [r(7.42) + .08, 7.44], [r(7.42) + .08, 7.56], [r(7.42) - .16, 7.56], ...inn.slice(0, 4), [0, 4.55]], 32, { m: M, mats: [M, M, M, M, M, pick(v, ['stripe', 'red', 'stripe', 'ochre']), pick(v, ['red', 'stripe', 'rust', 'stripe']), M, 'concreteDark', 'concrete', 'concrete', 'concreteDark', 'concreteDark', 'gun', 'gun', 'gun'] }); lathe(k, [[r(.95) - .3, 1.0], [r(.95) - .3, .82], [r(.95) + .07, .82], [r(.95) + .07, 1.04], [r(.95) - .05, 1.1]], 32, { m: 'concrete2' });
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, b = (i + 1) / 16 * PI * 2, q = r(.6); for (const [c, d] of [[a, (a + b) / 2], [b, (a + b) / 2]]) k.bar([Math.sin(c) * (q + .1), .26, Math.cos(c) * (q + .1)], [Math.sin(d) * (q - .1), .92, Math.cos(d) * (q - .1)], .13, { m: 'concrete' }); }
    for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * PI * 2; for (const [j, l] of [[0, 2], [2, 4], [4, 5], [5, 7]]) { const [p, q] = [j, l].map(e => [Math.sin(a) * (r(ys[e]) + .03), ys[e], Math.cos(a) * (r(ys[e]) + .03)]); k.bar(p, q, .11, { m: j > 4 ? 'concrete2' : M }); } }
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.box(.16, .12, .16, { m: 'darksteel', at: [Math.sin(a) * 2.05, 7.6, Math.cos(a) * 2.05] }).box(.12, .1, .12, { m: 'lampRed', at: [Math.sin(a) * 2.05, 7.7, Math.cos(a) * 2.05] }); }
    k.at([0, 0, 0], [0, .62, 0], () => { for (let j = 0; j < 8; j++) { const y0 = ys[j], y1 = ys[j + 1]; for (const s of [-.11, .11]) k.bar([s, y0, r(y0) + .13], [s, y1, r(y1) + .13], .05, { m: 'darksteel' }); for (let y = y0; y < y1; y += .36) k.box(.2, .05, .16, { m: 'steel', at: [0, y, r(y) + .1] }); } k.box(.6, .07, .4, { m: 'steel', at: [0, 4.6, r(4.6) + .2] }).at([0, 0, 0], () => rail(k, [[-.3, r(4.6) + .38], [.3, r(4.6) + .38]], 4.62)); });
    for (const [a, m] of [[1.15, 'rust'], [-.35, 'verdigris'], [2.7, 'rust']]) k.at([0, 0, 0], [0, a, 0], () => { k.tube([[0, .5, 2.4], [0, .5, 3.0], [0, .5, 3.18]], .26, { m, n: 10 }); flange(k, [0, .5, 3.0], .34, 'z'); k.box(.7, .4, .3, { m: 'concrete2', at: [0, .2, 3.0] }); }); k.at([0, 0, 0], [0, .15, 0], () => k.box(.9, .74, .6, { m: 'plaster', at: [0, .5, 2.86] }).box(1.0, .08, .7, { m: 'roof', at: [0, .9, 2.86] }).at([0, .14, 3.16], () => door(k, 0, 0, { lamp: 0 })));
    k.mount('smoke1', [0, 7.4, 0], [0, 1, 0]).mount('smoke2', [.7, 7.3, -.6], [0, 1, 0]);
  },
  pipes(k, v) {
    const P = pick(v, [['steel', 'rust', 'verdigris', 'copper'], ['rust', 'steel', 'ochre', 'steel'], ['verdigris', 'plaster', 'rust', 'steel'], ['blue', 'steel', 'copper', 'rust']]), T = 'darksteel';
    for (const x of [-1.5, 1.5]) { bent(k, x, 0, .82, .38, .11, T); for (const s of [-1, 1]) k.box(.1, .62, .1, { m: T, at: [x, 1.1, s * .38] }); k.box(.11, .11, .9, { m: T, at: [x, 1.36, 0] }).bar([x, .12, -.36], [x, .78, .36], .06, { m: T }); }
    const lines = [[.98, -.2, .16, 0], [.96, .19, .13, 1], [1.52, .22, .12, 2]]; k.part('line', { pivot: [0, 1.5, -.15], breakAt: .5 }); if (v % 2) k.tube([[-2.99, 1.54, -.16], [-.7, 1.54, -.16], [-.55, 1.6, -.16], [-.5, 1.75, -.16], [-.5, 2.1, -.16], [-.35, 2.24, -.16], [.35, 2.24, -.16], [.5, 2.1, -.16], [.5, 1.75, -.16], [.55, 1.6, -.16], [.7, 1.54, -.16], [2.99, 1.54, -.16]], .11, { m: P[3], n: 8 }); else k.cyl(.12, .12, 5.98, { m: P[3], at: [0, 1.54, -.16], axis: 'x', n: 8 }); for (const x of [-2.2, 2.2]) flange(k, [x, 1.54, -.16], .18);
    k.part('body'); for (const [y, z, r, i] of lines) { k.cyl(r, r, 6, { m: P[i], at: [0, y, z], axis: 'x', n: 8 }); for (const x of [-2.6 + i * .5, .3 + i * .35]) flange(k, [x, y, z], r + .06); k.cyl(r + .015, r + .015, .5, { m: P[(i + 1) % 3], at: [1.9 - i * 1.4, y, z], axis: 'x', n: 8 }); }
    k.box(.24, .26, .26, { m: 'ochre', at: [-.55, 1.0, .2], bevel: .04 }).cyl(.035, .035, .34, { m: 'steel', at: [-.55, .98, .4], axis: 'z', n: 6 }).cyl(.17, .17, .05, { m: 'red', at: [-.55, .98, .54], axis: 'z', n: 10 }); if (!(v % 2)) k.box(1.3, .05, .34, { m: 'steel', at: [.4, 1.2, .62 - .3] }); k.tube([[.9, 1.0, .19], [.9, .55, .3], [.9, 0, .3]], .08, { m: P[1] });
  },
  conveyor(k, v) {
    const M = pick(v, ['ochre', 'blue', 'verdigris', 'rust']), T = 'darksteel', a = [0, .72, 3.5], b = [0, 2.92, -3.3], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dy, dz), at = t => [0, a[1] + dy * t, a[2] + dz * t], tilt = Math.atan2(dy, -dz);
    // the frame runs along the slope (local -z = up)
    k.at(at(.5), [tilt, 0, 0], () => { k.box(.74, .06, L, { m: 'rubber', at: [0, .1, 0] }); for (const s of [-1, 1]) { k.box(.08, .1, L, { m: M, at: [s * .43, .06, 0] }).box(.08, .1, L, { m: M, at: [s * .43, -.3, 0] }).box(.06, .16, L, { m: M, at: [s * .4, .2, 0], rot: [0, 0, -s * .35] }); for (let i = 0; i < 10; i++) k.bar([s * .43, i & 1 ? .04 : -.28, (i - 5) * L / 10], [s * .43, i & 1 ? -.28 : .04, (i - 4) * L / 10], .055, { m: M }); } for (let i = 0; i < 7; i++) k.box(.8, .06, .08, { m: T, at: [0, -.3, (i - 3) * L / 7.2] }); k.box(.28, .05, L * .93, { m: 'steel', at: [-.6, .0, 0] }); rail(k, [[-.72, -L * .46], [-.72, L * .46]], .02, { step: 1.1 }); });
    for (const t of [.36, .72]) { const p = at(t), h = p[1] - .3; for (const s of [-1, 1]) k.bar([s * .62, 0, p[2]], [s * .4, h, p[2]], .12, { m: T }).box(.3, .14, .4, { m: 'concrete', at: [s * .62, .06, p[2]] }); k.box(1.1, .09, .09, { m: T, at: [0, h * .45, p[2]] }); k.bar([-.6, .1, p[2]], [.48, h * .45, p[2]], .07, { m: T }); if (t > .5) k.bar([.52, h * .45, p[2]], [-.44, h * .92, p[2]], .07, { m: T }); }
    k.box(1.3, .2, 1.1, { m: 'concrete2', at: [0, .08, 3.42] }).box(.9, .5, .8, { m: T, at: [0, .42, 3.4], bevel: .05 }); k.box(.62, .36, .5, { m: 'gun', at: [0, 1.22, 3.42] }); 
    k.part('hopper', { pivot: [0, 1.2, 3.4], breakAt: .45 }); k.at([0, 1.0, 3.4], () => { for (const s of [-1, 1]) k.box(1.1, .62, .08, { m: M, at: [0, .3, s * .38], rot: [s * .38, 0, 0] }).box(.08, .62, .9, { m: M, at: [s * .46, .3, 0], rot: [0, 0, -s * .3] }); k.box(.8, .1, .66, { m: 'bark', at: [0, .4, 0], rot: [.05, .3, 0] }); for (const s of [-1, 1]) for (const r of [-1, 1]) k.box(.08, 1.0, .08, { m: T, at: [s * .5, -.42, r * .38] }); });
    k.part('body'); k.box(1.2, .2, 1.2, { m: 'concrete2', at: [0, .08, -3.38] }); for (const s of [-1, 1]) for (const z of [-3.85, -2.95]) k.box(.12, 2.6, .12, { m: T, at: [s * .5, 1.4, z] }); for (const s of [-1, 1]) k.bar([s * .5, .2, -3.85], [s * .5, 1.5, -2.95], .07, { m: T }).bar([s * .5, 1.5, -3.85], [s * .5, 2.6, -2.95], .07, { m: T }); k.box(.7, 1.7, .5, { m: 'rust', at: [0, 1.2, -3.55], top: [1.1, 1.2] });
    k.part('head', { pivot: [0, 2.6, -3.4], breakAt: .6 }); k.box(1.24, .92, 1.16, { m: M, at: [0, 2.86, -3.38], bevel: .05 }).prism([[-4.0, 3.3], [-2.74, 3.3], [-2.74, 3.36], [-3.38, 3.52], [-4.0, 3.36]], -.68, .68, { axis: 'x', m: 'roof' }); for (const f of ['+x', '-x']) on(k, f, [f === '+x' ? .62 : -.62, 2.92, -3.38], w => wins(w, 0, 0, 2, .34, .26, .26)); k.box(.7, .4, .1, { m: 'gun', at: [0, 2.92, -2.79] }); k.box(.44, .36, .5, { m: 'green', at: [.5, 2.62, -2.6], bevel: .04 });
    k.part('load', { pivot: at(.5) }); k.at(at(.5), [tilt, 0, 0], () => { for (let i = 0; i < 8; i++) { const z = (i - 3.4) * .8; k.box(.44, .22, .46, { m: 'rust', at: [.04, .21, z], rot: [0, .5, 0], top: [.45, .5] }).box(.3, .16, .3, { m: 'bark', at: [-.12, .19, z + .38], rot: [0, .9, 0], top: [.5, .5] }); } });
    return { anim(e, P) { const s = (e.run || 0) * .5 % .8; P.load.y = Math.sin(tilt) * s; P.load.z = -Math.cos(tilt) * s; } };
  },
  chimney(k, v) {
    const M = pick(v, ['concrete', 'brick', 'plaster', 'concrete2']), a = pick(v, ['red', 'stripe', 'rust', 'red']), b = pick(v, ['stripe', 'concreteDark', 'stripe', 'stripe']), r = y => .72 - (y - .6) * .026;
    k.box(1.6, .3, 1.6, { m: 'concrete2', at: [0, .12, 0], bevel: .05 }).box(1.4, .5, 1.4, { m: 'concreteDark', at: [0, .5, 0], top: [.96, .96] }); const ys = [.7, 2.4, 4.4, 6.4, 7.5, 8.6, 9.7, 10.6]; lathe(k, [...ys.map(y => [r(y), y]), [r(10.6) + .07, 10.64], [r(10.6) + .07, 10.95], [r(10.6) - .12, 11], [r(10.6) - .12, 9.8], [0, 9.8]], 16, { m: M, mats: [M, M, M, a, b, a, M, M, 'concrete2', 'concreteDark', 'gun', 'gun'] });
    for (const y of [2.4, 4.4]) k.cyl(r(y) + .03, r(y) + .03, .1, { m: 'darksteel', at: [0, y, 0], n: 16 }); for (const y of [6.4, 9.75]) { k.cyl(r(y) + .3, r(y) + .3, .08, { m: 'steel', at: [0, y, 0], n: 16 }); rail(k, ringPts(r(y) + .27, 10), y + .03, { step: 1 }); for (let i = 0; i < 5; i++) { const q = i / 5 * PI * 2; k.bar([Math.sin(q) * r(y), y - .3, Math.cos(q) * r(y)], [Math.sin(q) * (r(y) + .26), y - .03, Math.cos(q) * (r(y) + .26)], .06, { m: 'darksteel' }); } }
    k.at([0, 0, 0], [0, HALF * .5, 0], () => { for (const s of [-.1, .1]) k.bar([s, .7, r(.7) + .1], [s, 10.7, r(10.7) + .1], .05, { m: 'darksteel' }); for (let y = .9; y < 10.6; y += .4) k.box(.18, .05, .12, { m: 'steel', at: [0, y, r(y) + .07] }); }); on(k, '+z', [0, 0, .7], w => door(w, 0, .28, { m: 'rust', lamp: 0 })); k.tube([[-.5, 1.6, 0], [-.85, 1.6, 0], [-.85, .1, 0]], .22, { m: 'rust', n: 8 });
    for (const q of [0, HALF, PI, -HALF]) k.box(.14, .14, .14, { m: 'lampRed', at: [Math.sin(q) * .62, 10.8, Math.cos(q) * .62] }); k.mount('smoke1', [0, 11, 0], [0, 1, 0]);
  },
  pump(k, v) {
    const M = pick(v, ['green', 'blue', 'ochre', 'verdigris']), T = 'darksteel';
    if (v & 1) { // water pumping station: motor, volute, risers
      k.box(2.4, .24, 3.2, { m: 'concrete2', at: [0, .1, 0], bevel: .05 }).box(2.1, 1.4, 1.5, { m: 'brick', at: [0, .9, -.75] }).box(2.26, .14, 1.66, { m: 'concrete', at: [0, 1.66, -.75] }).box(1.96, .06, 1.36, { m: 'roof', at: [0, 1.73, -.75] }); on(k, '+z', [0, 0, 0], w => { door(w, .66, .2, { m: 'blue' }); wins(w, -.4, 1.1, 3, .34, .26, .34); }); on(k, '+x', [1.05, 0, -.75], w => { wins(w, .1, 1.1, 3, .34, .26, .34); }); on(k, '-z', [0, 0, -1.5], w => louvre(w, 0, .95, 1.2, .8)); on(k, '-x', [-1.05, 0, -.75], w => wins(w, 0, 1.1, 3, .34, .26, .34)); cowl(k, -.6, 1.74, -1.0, .15, .3);
      for (const x of [-.6, .5]) { k.box(.7, .2, .8, { m: 'concrete', at: [x, .3, .72] }).cyl(.36, .36, .34, { m: M, at: [x, .74, .62], axis: 'x', n: 14 }).cyl(.2, .2, .56, { m: 'steel', at: [x, .74, .62], axis: 'x', n: 10 }).tube([[x, .74, .9], [x, .74, 1.2], [x, .6, 1.4], [x, .1, 1.45]], .17, { m: 'rust', n: 8 }).tube([[x, 1.0, .56], [x, 1.7, .5], [x, 2.05, .3], [x, 2.2, -.1], [x, 2.05, -.4], [x, 1.7, -.5]], .15, { m: M, n: 8 }); flange(k, [x, 1.3, .53], .22, 'y'); }
      k.box(.1, 2.0, .1, { m: T, at: [0, 1.1, 1.4] }); on(k, '+z', [0, 2, 1.36], w => lamp(w, 0, 0, .18)); hvac(k, .4, 1.74, -1.05, .7, .5, .3);
      k.part('rotor', { pivot: [1.0, .74, .62] }); k.at([1.0, .74, .62], () => { k.cyl(.26, .26, .1, { m: 'gun', axis: 'x', n: 12 }); for (let i = 0; i < 3; i++) k.box(.14, .48, .09, { m: 'hazard', rot: [i / 3 * PI, 0, 0] }); }); k.part('pipe', { pivot: [-.05, .42, 1.15], breakAt: .5 }); k.cyl(.1, .1, 1.4, { m: 'copper', at: [-.05, .42, 1.15], axis: 'x', n: 8 }); return { anim(e, P) { P.rotor.rx = (e.run || 0) * 5; } };
    }
    // walking-beam oil pump
    k.box(1.5, .22, 3.2, { m: 'concrete2', at: [0, .1, 0], bevel: .05 }); for (const s of [-1, 1]) k.box(.14, .16, 2.9, { m: T, at: [s * .4, .28, -.05] });
    for (const s of [-1, 1]) k.bar([s * .5, .3, .5], [s * .13, 2.05, .1], .12, { m: M }).bar([s * .5, .3, -.35], [s * .13, 2.05, .0], .12, { m: M }).bar([s * .42, .75, .4], [s * .42, .75, -.24], .08, { m: M }); k.bar([-.36, 1.05, .33], [.36, 1.05, .33], .08, { m: M }).box(.5, .16, .34, { m: T, at: [0, 2.06, .05] });
    k.box(.5, .5, .6, { m: M, at: [0, .62, -.78], bevel: .06 }).cyl(.15, .15, 1.0, { m: 'steel', at: [0, .74, -.72], axis: 'x', n: 10 }).box(.5, .44, .5, { m: 'steel', at: [0, .56, -1.35], bevel: .05 }).box(.1, .3, .6, { m: 'red', at: [.36, .62, -1.08], bevel: .03 }); k.box(.4, .7, .3, { m: 'stripe', at: [-1.0, .45, -1.1], bevel: .03 }).box(.7, .1, .6, { m: 'concrete', at: [-1.0, .06, -1.1] });
    k.cyl(.16, .16, .5, { m: 'rust', at: [0, .4, 1.28], n: 10 }).cyl(.22, .22, .1, { m: T, at: [0, .5, 1.28], n: 10 }).cyl(.09, .09, .5, { m: 'steel', at: [0, .8, 1.28], n: 8 }).tube([[0, .62, 1.28], [.5, .62, 1.28], [.7, .5, 1.28], [.75, .1, 1.28]], .08, { m: 'rust' }).box(.3, .12, .12, { m: 'red', at: [.36, .62, 1.28] }); k.cyl(.35, .35, .8, { m: 'rust', at: [.85, .4, -.9], n: 12 }).cyl(.35, .1, .12, { m: 'rust', at: [.85, .86, -.9], n: 12 });
    k.box(.09, 2.0, .09, { m: T, at: [-.55, 1.1, 1.42] }).box(.6, .07, .07, { m: T, at: [-.27, 2.08, 1.42] }); on(k, '+z', [0, 2, 1.4], w => lamp(w, 0, -.04, .16, 'lampWarm', .3));
    k.part('beam', { pivot: [0, 2.2, .05], breakAt: .5 }); k.box(.22, .24, 2.3, { m: M, at: [0, 2.24, .0], bevel: .03 }).box(.3, .16, .3, { m: T, at: [0, 2.16, .05] }).box(.62, .12, .16, { m: T, at: [0, 2.2, -1.0] }); k.prism([[1.02, 2.62], [1.2, 2.58], [1.3, 2.34], [1.32, 2.06], [1.24, 1.8], [1.08, 1.84], [.98, 2.1]], -.13, .13, { axis: 'x', m: 'hazard' });
    k.part('rod', { parent: 'beam', pivot: [0, 1.95, 1.28] }); k.box(.05, 1.3, .05, { m: 'gun', at: [0, 1.5, 1.28] }).box(.26, .08, .1, { m: T, at: [0, 1.2, 1.28] });
    k.part('crank', { pivot: [0, .74, -.72] }); for (const s of [-1, 1]) k.prism([[-.86, .6], [-.58, .6], [-.5, 1.1], [-.52, 1.3], [-.72, 1.38], [-.92, 1.3], [-.94, 1.1]], s * .5 - .07, s * .5 + .07, { axis: 'x', m: 'red' }).cyl(.07, .07, .24, { m: 'steel', at: [s * .38, .95, -.72], axis: 'x', n: 6 }).box(.1, .3, .16, { m: 'darksteel', at: [s * .5, .84, -.72] });
    k.part('link', { parent: 'beam', pivot: [0, 2.2, -1.0] }); for (const s of [-1, 1]) k.box(.07, 1.52, .07, { m: 'steel', at: [s * .32, 1.46, -1.0] });
    return { anim(e, P) { const a = (e.run || 0) * 1.5 + (e.seed || 0) * 6, q = .2 * Math.cos(a); P.crank.rx = a; P.beam.rx = q; P.rod.rx = -q; P.link.rx = -q - Math.asin((.28 + .21 * Math.sin(a)) / 1.5); } };
  },
  tankfarm(k, v) {
    const M = pick(v, ['plaster', 'verdigris', 'steel', 'rust']), R = pick(v, ['rust', 'plaster', 'verdigris', 'steel']), T = 'darksteel', r = 2.06, H = 1.66;
    hoop(k, 2.3, .2, [0, .08, 0], 24, 'concrete2', .5); lathe(k, [[r, .1], [r, .62], [r, 1.12], [r, H], [r + .09, H], [r + .09, H + .08], [r - .1, H + .08], [r - .1, 1.3], [0, 1.3]], 24, { m: M, mats: [pick(v, ['rust', 'rust', 'rust', 'copper']), M, M, T, T, T, 'rust', T] }); for (const y of [.62, 1.12]) hoop(k, r + .025, .05, [0, y, 0], 24, M); for (let i = 0; i < 14; i++) { const a = (i + .5) / 14 * PI * 2; k.at([0, 0, 0], [0, a, 0], () => k.box(.07, 1.5, .05, { m: M, at: [0, .86, r + .01] })); }
    // spiral stair along the shell
    const N = 12; for (let i = 0; i < N; i++) { const a = .25 + i / N * 1.15; k.at([0, 0, 0], [0, a, 0], () => { k.box(.24, .05, .26, { m: 'steel', at: [0, .2 + i * 1.5 / N, r + .14] }); if (!(i % 3)) k.box(.05, .3, .05, { m: 'stripe', at: [0, .35 + i * 1.5 / N, r + .25] }); }); } k.tube([...Array(7).keys()].map(i => { const a = .25 + i / 6 * 1.1; return [Math.sin(a) * (r + .25), .5 + i * 1.44 / 6, Math.cos(a) * (r + .25)]; }), .028, { m: 'stripe', n: 4 }); k.at([0, 0, 0], [0, 1.46, 0], () => k.box(.5, .06, .44, { m: 'steel', at: [0, H + .06, r + .1] })); rail(k, ringPts(r + .06, 10, 1.7, 1.7 + 4.7), H + .06, { step: 1.4, h: .2 });
    for (const a of [-.12, 3.0]) k.at([0, 0, 0], [0, a, 0], () => digits(k, pick(v, ['12', '07', '33', '21']), -.2, 1.05, .6, M === 'plaster' ? 'foe2' : 'stripe', r + .03)); for (const [a, m] of [[-.75, 'rust'], [2.2, 'rust']]) k.at([0, 0, 0], [0, a, 0], () => { k.cyl(.13, .13, .4, { m, at: [0, .34, r + .06], axis: 'z', n: 8 }).cyl(.2, .2, .07, { m: T, at: [0, .34, r + .2], axis: 'z', n: 8 }); });
    k.part('roof', { pivot: [0, 1.36, 0], breakAt: .5 }); lathe(k, [[1.9, 1.24], [1.9, 1.44], [1.86, 1.5], [1.5, 1.5], [1.46, 1.42], [0, 1.46]], 24, { m: R, mats: [T, T, R, R, R] }); for (let i = 0; i < 12; i++) k.at([0, 0, 0], [0, i / 12 * PI * 2, 0], () => { k.box(.05, .05, 1.2, { m: R, at: [0, 1.445, .84] }); k.box(.07, .04, .34, { m: T, at: [0, 1.5, 1.68] }); }); k.cyl(.26, .26, .12, { m: T, at: [0, 1.48, 0], n: 12 }).cyl(.12, .12, .14, { m: 'red', at: [0, 1.56, 0], n: 8 }).box(.24, .12, .24, { m: 'steel', at: [.9, 1.5, .3] }).box(.24, .12, .24, { m: 'steel', at: [-.5, 1.5, -.8] }); k.at([0, 0, 0], [0, 1.46, 0], () => { k.bar([-.12, 1.66, 1.92], [-.12, 1.5, .3], .06, { m: 'stripe' }).bar([.12, 1.66, 1.92], [.12, 1.5, .3], .06, { m: 'stripe' }); for (let i = 0; i < 6; i++) k.box(.24, .04, .07, { m: 'steel', at: [0, 1.52 + i * .024, .5 + i * .26] }); });
  },

  // ================================================================ waterworks
  dam(k, v) {
    const C = 'concrete', D = 'concrete2', X = 'concreteDark', B = -1.6; // built down below the waterline
    k.prism([[-1.9, B], [-1.9, 6.2], [-1.5, 6.7], [1.0, 6.7], [1.3, 6.3], [1.35, 5.4], [2.3, B]], -7, 7, { axis: 'x', m: D });
    // roadway, kerbs, parapets, lane marks
    k.box(14, .22, 2.9, { m: C, at: [0, 6.76, -.25] }).box(14, .06, 2.0, { m: 'asphalt', at: [0, 6.88, -.25] }); for (let i = 0; i < 7; i++) k.box(.7, .03, .07, { m: 'stripe', at: [-6 + i * 2, 6.905, -.25] }); for (const s of [-1, 1]) { k.box(14, .3, .16, { m: C, at: [0, 7.0, -.25 + s * 1.38] }); for (let i = 0; i < 8; i++) k.box(.24, .42, .24, { m: C, at: [-6.125 + i * 1.75, 7.02, -.25 + s * 1.38] }); }
    // spillway bays between piers
    for (let i = 0; i < 4; i++) { const x = -5.25 + i * 3.5; k.prism([[1.0, B], [1.0, 6.5], [1.62, 6.5], [1.9, 5.6], [2.5, 2.2], [2.72, B]], x - .34, x + .34, { axis: 'x', m: C }); k.box(.9, .16, .9, { m: C, at: [x, 6.58, 1.25] }); }
    for (let i = 0; i < 5; i++) { const x = -7 + i * 3.5, half = i === 0 || i === 4, w = half ? 1.41 : 2.82, cx = i === 0 ? x + .705 : i === 4 ? x - .705 : x; if (i === 1 || i === 3) { // gated bay: radial gate and wet chute
        k.box(w, 1.5, .16, { m: 'rust', at: [cx, 5.2, 1.5], rot: [-.1, 0, 0] }); for (const y of [4.75, 5.3, 5.8]) k.box(w - .1, .11, .16, { m: 'copper', at: [cx, y, 1.62], rot: [-.1, 0, 0] }); for (const s of [-.9, 0, .9]) k.box(.1, 1.4, .1, { m: 'copper', at: [cx + s, 5.2, 1.6], rot: [-.1, 0, 0] });
        k.prism([[1.2, B], [1.2, 4.4], [1.56, 4.35], [1.72, 3.6], [2.28, .4], [2.5, B]], cx - w / 2 + .01, cx + w / 2 - .01, { axis: 'x', m: X }); for (const s of [-1.05, -.4, .3, .95]) k.bar([cx + s, 4.1, 1.66], [cx + s * 1.02, .1, 2.37], s > 0 ? .22 : .14, { m: s === .3 ? 'verdigris' : 'gun', h: .05 }); k.box(1.4, .5, .7, { m: 'plaster', at: [cx, 7.02, 1.55], bevel: .03 }).box(1.52, .08, .82, { m: 'roof', at: [cx, 7.31, 1.55] }).box(1.8, .2, .9, { m: C, at: [cx, 6.68, 1.5] }); on(k, '+z', [cx, 7.02, 1.9], q => wins(q, 0, .02, 3, .36, .26, .2)); on(k, '+x', [cx + .7, 6.78, 1.55], q => q.box(.24, .42, .05, { m: 'red', at: [0, .22, .02] }));
      } else { const slope = (y0, y1, d, m) => { const z = y => 1.35 + (5.4 - y) / 7 * .95; k.prism([[z(y0) - .2, y0], [z(y0) + d, y0], [z(y1) + d, y1], [z(y1) - .2, y1]], cx - w / 2 + .01, cx + w / 2 - .01, { axis: 'x', m }); }; slope(5.3, 3.5, .1, C); slope(3.42, 1.7, .1, C); slope(1.62, -.1, .1, D); slope(-.18, B, .12, X); // lift joints of the concrete
        if (!half) { on(k, '+z', [cx, 0, 1.52], q => { q.box(1.5, .5, .06, { m: 'concreteDark', at: [0, 4.5, .08] }); q.windows([0, 4.5, .12], '+z', 3, .46, .34, .28, { m: 'window' }); }); on(k, '+z', [cx, 0, 1.94], q => { digits(q, pick(v, ['A2', 'C4', 'A6', 'C8']), 0, 2.1, .7, 'stripe', .08); }); k.cyl(.36, .36, .7, { m: 'steel', at: [cx - .6, .75, 2.2], axis: 'z', n: 12 }).cyl(.36, .36, .7, { m: 'steel', at: [cx + .6, .75, 2.2], axis: 'z', n: 12 }).cyl(.27, .27, .74, { m: 'gun', at: [cx - .6, .75, 2.2], axis: 'z', n: 12 }).cyl(.27, .27, .74, { m: 'gun', at: [cx + .6, .75, 2.2], axis: 'z', n: 12 }); }
        else on(k, '+z', [cx, 0, 1.7], q => { q.box(.12, 5.4, .1, { m: 'verdigris', at: [i ? .3 : -.3, 2.6, .24], rot: [-.135, 0, 0] }); }); } }
    // catwalk halfway, upstream face with intakes
    k.box(14, .1, .4, { m: 'steel', at: [0, 3.46, 2.42] }); rail(k, [[-6.98, 2.58], [6.98, 2.58]], 3.5, { step: 1.75 });
    for (const x of [-3.5, 3.5]) { k.box(1.8, 5.6, .5, { m: C, at: [x, 3.2, -2.05] }).box(1.3, 3.6, .1, { m: 'gun', at: [x, 3.2, -2.3] }); for (let i = 0; i < 5; i++) k.box(.07, 3.6, .1, { m: 'rust', at: [x - .5 + i * .25, 3.2, -2.34] }); k.box(1.9, .7, .7, { m: 'ochre', at: [x, 6.4, -2.1], bevel: .05 }); } for (const x of [-7, -3.5, 0, 3.5, 7]) if (Math.abs(x) !== 3.5) k.box(Math.abs(x) === 7 ? .3 : .6, 7.6, .3, { m: C, at: [x - Math.sign(x) * .15, 2.5, -1.95] }); k.box(14, .5, .1, { m: X, at: [0, 5.0, -1.92] });
    // lamp posts
    for (const x of [-4, 4]) { k.box(.09, .86, .09, { m: 'darksteel', at: [x, 7.4, -1.5] }).box(.08, .07, 1.5, { m: 'darksteel', at: [x, 7.82, -.8] }).box(.2, .1, .44, { m: 'darksteel', at: [x, 7.78, -.08] }).box(.15, .06, .36, { m: 'lampWarm', at: [x, 7.71, -.06] }); }
  },
  sluice(k, v) {
    const M = pick(v, ['rust', 'verdigris', 'ochre', 'blue']), C = 'concrete', T = 'darksteel', B = -1.6;
    k.mirror(q => { q.box(1.64, 9.0, 3.2, { m: C, at: [4.18, 2.9, 0] }).box(1.8, 1.8, 3.6, { m: 'concrete2', at: [4.1, B + 1.1, 0], bevel: .1 }).box(1.76, .2, 3.3, { m: 'concrete2', at: [4.12, 4.3, 0] }).box(1.76, .2, 3.3, { m: 'concrete2', at: [4.12, 7.3, 0] });
      for (const z of [-.42, .52]) q.box(.3, 9.0, .3, { m: 'concrete2', at: [3.32, 2.9, z] }); q.box(.12, 8.6, .5, { m: 'gun', at: [3.36, 2.9, .05] });
      for (const s of [-1, 1]) q.box(.34, 6.6, .16, { m: 'concrete2', at: [4.75, 3.6, s * 1.62] }).box(.34, 6.6, .16, { m: 'concrete2', at: [3.6, 3.6, s * 1.62] });
      q.box(1.9, .16, 3.5, { m: C, at: [4.1, 7.42, 0] }); });
    on(k, '+z', [0, 0, 1.6], w => { for (const x of [-4.18, 4.18]) { door(w, x, .5, { m: 'blue' }); w.box(.8, .1, .3, { m: 'steel', at: [x, .44, .1] }); wins(w, x, 2.7, 1, .4, .3, .5); wins(w, x, 5.6, 2, .34, .26, .5); louvre(w, x, 3.75, .6, .4); hazard(w, x, -.05, 1.5, .26, .16); } digits(w, '1', -4.18, 6.7, .6); digits(w, '2', 4.18, 6.7, .6); }); on(k, '-z', [0, 0, -1.6], w => { for (const x of [-4.18, 4.18]) { wins(w, x, 2.7, 1, .4, .3, .5); wins(w, x, 5.6, 2, .34, .26, .5); hazard(w, x, -.05, 1.5, .26, .16); w.box(.14, 7.5, .14, { m: 'rust', at: [x + .5, 3.2, .06] }); } });
    for (const f of ['+x', '-x']) on(k, f, [f === '+x' ? 5 : -5, 0, 0], w => { for (const z of [-1.5, 1.5]) w.box(.3, 6.8, .12, { m: 'concrete2', at: [z, 3.6, 0] }); wins(w, 0, 5.6, 4, .36, .26, .5); wins(w, .7, 2.6, 2, .36, .26, .5); door(w, -.6, .5); w.box(1.0, .1, .2, { m: 'steel', at: [-.6, .44, .04] }); ladder(w, -1.1, .4, 7.3, .08); });
    // hoist bridge: two box girders, machine house, sheaves
    for (const s of [-1, 1]) { k.box(6.9, 1.0, .3, { m: M === 'rust' ? 'verdigris' : 'rust', at: [0, 7.75, s * .95] }); for (let i = 0; i < 7; i++) k.box(.1, .9, .42, { m: T, at: [-3 + i, 7.76, s * .95] }); } k.box(6.8, .1, 2.3, { m: T, at: [0, 8.3, 0] }); rail(k, [[-3.3, 1.1], [3.3, 1.1]], 8.34, { step: .8 }); rail(k, [[-3.3, -1.1], [3.3, -1.1]], 8.34, { step: .8 });
    for (const s of [-1, 1]) { k.box(1.6, 1.0, 2.6, { m: pick(v, ['plaster', 'brick', 'plaster', 'concrete2']), at: [s * 4.15, 7.98, 0], bevel: .04 }).box(1.76, .12, 2.8, { m: 'roof', at: [s * 4.15, 8.5, 0] }); hvac(k, s * 4.2, 8.52, -.5, .6, .6, .26); on(k, '+z', [s * 4.15, 7.98, 1.3], w => wins(w, 0, .08, 3, .38, .28, .36)); on(k, s > 0 ? '+x' : '-x', [s * 4.96, 7.98, 0], w => wins(w, 0, .08, 5, .38, .28, .36)); }
    k.box(1.3, .5, 1.1, { m: 'green', at: [0, 8.56, 0], bevel: .06 }).cyl(.12, .12, 5.0, { m: 'steel', at: [0, 8.58, 0], axis: 'x', n: 8 }); on(k, '+z', [0, 7.75, 1.1], w => { hazard(w, 0, -.02, 2.0, .34, .02); lamp(w, 0, -.72, .42, 'lampWarm', .5); w.box(.1, .4, .1, { m: T, at: [0, -.45, .1] }); });
    for (const s of [-1, 1]) k.box(.07, 5.0, .07, { m: 'gun', at: [s * 2.2, 6.0, .0] }).box(.07, 5.0, .07, { m: 'gun', at: [s * 1.9, 6.0, .0] });
    k.part('sheaves', { pivot: [0, 8.58, 0] }); for (const x of [-2.05, 2.05]) k.cyl(.36, .36, .34, { m: M, at: [x, 8.58, 0], axis: 'x', n: 12 }).box(.38, .6, .1, { m: T, at: [x, 8.58, 0] }).box(.38, .1, .6, { m: T, at: [x, 8.58, 0] });
    // the lifting gate
    k.part('gate', { pivot: [0, 0, .05] }); const G0 = -1.3, G1 = 4.9; k.box(6.62, G1 - G0, .2, { m: M, at: [0, (G0 + G1) / 2, -.02] }); for (let i = 0; i < 6; i++) k.box(6.5, .16, .34, { m: M, at: [0, .1 + i * .92, .12] }); for (let i = 0; i < 9; i++) k.box(.12, G1 - G0 - .1, .26, { m: i % 4 ? M : T, at: [-3.1 + i * .775, (G0 + G1) / 2, .09] }); k.box(6.6, .2, .44, { m: T, at: [0, G1, 0] }); on(k, '+z', [0, 0, .24], w => { hazard(w, 0, 4.3, 6.3, .34, .02); hazard(w, 0, G0 + .3, 6.3, .34, .02); digits(w, pick(v, ['01', '02', '03', '04']), 0, 3.3, .7, 'stripe', .06); }); k.box(6.4, .7, .08, { m: 'verdigris', at: [0, -.35, .12] }); on(k, '-z', [0, 0, -.12], w => { for (let i = 0; i < 4; i++) w.box(6.5, .1, .1, { m: M, at: [0, .4 + i * 1.3, 0] }); for (const x of [-2.4, -.8, .8, 2.4]) w.box(.1, 6.0, .1, { m: M, at: [x, 1.8, .01] }); w.box(6.56, .5, .06, { m: 'verdigris', at: [0, -.4, 0] }).box(.3, 4.6, .06, { m: 'stripe', at: [1.6, 2.4, .03] }); for (let i = 0; i < 8; i++) w.box(i & 1 ? .16 : .3, .12, .08, { m: 'gun', at: [i & 1 ? 1.53 : 1.6, .4 + i * .56, .04] }); hazard(w, 0, 4.4, 6.3, .3, .02); }); for (const s of [-1, 1]) k.box(.5, .3, .3, { m: T, at: [s * 2.05, G1 + .16, 0] });
    return { anim(e, P) { const o = smooth(0, 1, e.open || 0); P.gate.y = 3.05 * o; P.sheaves.rx = o * 8.5; } };
  },
  treatment(k, v) {
    const M = pick(v, ['concrete', 'concrete2', 'plaster', 'concrete']), T = 'darksteel', A = pick(v, ['blue', 'verdigris', 'ochre', 'rust']), WATER = pick(v, ['teal', 'green', 'teal', 'glass']);
    k.cyl(3.0, 2.96, .2, { m: 'concreteDark', at: [0, .08, 0], n: 32 }); lathe(k, [[2.84, .1], [2.84, 1.02], [2.94, 1.02], [2.94, 1.24], [2.64, 1.24], [2.64, .86], [2.36, .86], [2.36, 1.08], [2.26, 1.08], [2.26, .9], [0, .9]], 32, { m: M, mats: [M, M, M, 'concrete', 'concreteDark', 'glass', 'concreteDark', 'concrete', 'concreteDark', WATER] }); for (let i = 0; i < 16; i++) k.at([0, 0, 0], [0, (i + .5) / 16 * PI * 2, 0], () => { k.box(.2, 1.0, .12, { m: 'concrete2', at: [0, .58, 2.86] }); });
    rail(k, ringPts(2.88, 22, .5, .5 + 5.9), 1.24, { step: 1.2 }); k.at([0, 0, 0], [0, .22, 0], () => { k.box(.7, .1, .5, { m: 'steel', at: [0, 1.22, 2.9] }); });
    lathe(k, [[.72, .7], [.72, 1.12], [.62, 1.12], [.62, .95], [0, .95]], 16, { m: A, mats: [A, 'steel', 'gun', 'gun'] }); k.cyl(.3, .26, 1.1, { m: 'concrete', at: [0, .9, 0], n: 12 }).cyl(.4, .4, .16, { m: T, at: [0, 1.44, 0], n: 14 });
    for (const [a, m] of [[2.2, 'rust'], [-1.9, 'verdigris']]) k.at([0, 0, 0], [0, a, 0], () => { k.tube([[0, .8, 2.7], [0, .55, 2.98], [0, .1, 3.0]], .16, { m, n: 8 }); }); k.at([0, 0, 0], [0, .785, 0], () => { k.box(.9, .8, .46, { m: 'plaster', at: [0, .5, 3.0] }).box(1.0, .08, .56, { m: 'roof', at: [0, .94, 3.0] }); k.at([0, .1, 3.22], () => door(k, .2, 0, { lamp: 0, m: 'blue', h: .5 })); });
    k.part('arm', { pivot: [0, 1.5, 0] }); k.box(.46, .1, 3.5, { m: 'steel', at: [0, 1.54, 1.2] }); for (const s of [-1, 1]) { k.box(.07, .26, 3.5, { m: A, at: [s * .25, 1.46, 1.2] }); rail(k, [[s * .25, -.5], [s * .25, 2.9]], 1.58, { step: .7 }); } k.box(.76, .22, .34, { m: T, at: [0, 1.4, 2.78] }); for (const s of [-1, 1]) wheel(k, [s * .3, 1.36, 2.8], .12, .12); k.box(.4, .3, .34, { m: 'ochre', at: [0, 1.74, 2.6], bevel: .04 }); k.cyl(.34, .34, .3, { m: A, at: [0, 1.66, 0], n: 12 });
    for (let i = 0; i < 4; i++) k.bar([0, 1.4, .9 + i * .42], [.24, .93, .84 + i * .42], .05, { m: 'gun' }); k.box(.06, .16, 1.7, { m: 'rust', at: [.25, .96, 1.4], rot: [0, .1, 0] }); k.box(.08, .5, .08, { m: T, at: [0, 2.0, 0] }).box(.3, .1, .3, { m: T, at: [0, 2.24, 0] }).box(.24, .07, .24, { m: 'lampWarm', at: [0, 2.16, 0] }); k.bar([0, 1.5, -.3], [0, 1.5, -2.2], .1, { m: T }).box(.06, .4, 1.4, { m: 'rust', at: [0, 1.15, -1.5] }).box(.1, .5, .1, { m: T, at: [0, 1.25, -.9] });
    return { anim(e, P) { P.arm.ry = (e.run || 0) * .09 + (e.seed || 0) * 6.28; } };
  },
  pylon(k, v) {
    const M = pick(v, ['steel', 'verdigris', 'rust', 'steel']), ins = (x, y) => { k.box(.045, .16, .045, { m: 'gun', at: [x, y - .06, 0] }); for (let i = 0; i < 3; i++) k.cyl(.085, .06, .07, { m: 'tile', at: [x, y - .17 - i * .1, 0], n: 7 }); };
    for (const s of [-1, 1]) for (const r of [-1, 1]) k.box(.34, .3, .34, { m: 'concrete', at: [s * .86, .1, r * .86], top: [.7, .7] }); k.truss([0, .12, 0], [0, 3.0, 0], 1.72, { w2: .84, m: M, t: .1, step: .96 }); k.truss([0, 3.0, 0], [0, 4.8, 0], .84, { w2: .5, m: M, t: .09, step: .6 }); on(k, '+z', [0, 1.3, .74], w => w.box(.4, .28, .05, { m: 'hazard' })); on(k, '+x', [.74, 1.3, 0], w => w.box(.4, .28, .05, { m: 'hazard' })); k.box(1.5, .07, 1.5, { m: M, at: [0, 1.05, 0], top: [1, 1] });
    k.part('top', { pivot: [0, 4.8, 0], breakAt: .55 }); k.truss([0, 4.8, 0], [0, 7.0, 0], .5, { w2: .24, m: M, t: .085, step: .55 }); k.bar([0, 6.9, 0], [0, 7.45, 0], .1, { m: M });
    const arm = (y, L, h) => { for (const s of [-1, 1]) { for (const z of [-1, 1]) k.bar([s * .14, y, z * .2], [s * L, y, 0], .075, { m: M }).bar([s * .14, y + h, z * .16], [s * L, y + .03, 0], .065, { m: M }); k.bar([s * L * .55, y, 0], [s * L * .55, y + h * .52, 0], .055, { m: M }).bar([s * L * .55, y, 0], [s * .16, y + h, 0], .055, { m: M }); ins(s * (L - .04), y); } };
    arm(5.25, 1.1, .5); arm(6.3, .8, .42); k.cyl(.07, .05, .2, { m: 'tile', at: [0, 7.45, 0], n: 7 }); k.mount('wire1', [1.06, 4.82, 0], [0, 0, 1]).mount('wire2', [-1.06, 4.82, 0], [0, 0, 1]).mount('wire3', [.76, 5.87, 0], [0, 0, 1]).mount('wire4', [-.76, 5.87, 0], [0, 0, 1]);
  },

  // ================================================================ sea
  rig(k, v) {
    const M = pick(v, ['ochre', 'red', 'blue', 'verdigris']), T = 'darksteel', Y = 3.08;
    for (const s of [-1, 1]) for (const r of [-1, 1]) { const x = s * 3.6, z = r * 3.6; k.cyl(.46, .46, 4.6, { m: M, at: [x, .4, z], n: 12 }).cyl(.62, .62, .5, { m: 'concrete2', at: [x, .0, z], n: 12 }).cyl(.49, .49, 1.3, { m: 'rust', at: [x, -1.0, z], n: 12 }).cyl(.56, .5, .3, { m: T, at: [x, 2.0, z], n: 12 }).cyl(.49, .49, .2, { m: 'stripe', at: [x, 1.2, z], n: 12 }); }
    for (const s of [-1, 1]) { for (const [a, b] of [[[-3.6, s * 3.6], [3.6, s * 3.6]], [[s * 3.6, -3.6], [s * 3.6, 3.6]]]) { k.bar([a[0], .5, a[1]], [b[0], .5, b[1]], .2, { m: M }); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; k.bar([a[0], .55, a[1]], [m[0], 2.0, m[1]], .16, { m: M }).bar([b[0], .55, b[1]], [m[0], 2.0, m[1]], .16, { m: M }); } }
    // two decks
    k.box(8.6, .3, 8.6, { m: T, at: [0, 2.2, 0] }).box(8.3, .5, 8.3, { m: 'foe2', at: [0, 2.6, 0] }).box(9, .24, 9, { m: 'steel', at: [0, 2.96, 0], bevel: .05 }); for (const f of ['+z', '+x', '-z', '-x']) on(k, f, [Math.sin(YAW[f]) * 4.15, 2.58, Math.cos(YAW[f]) * 4.15], w => { for (let i = 0; i < 9; i++) w.box(.12, .5, .2, { m: M, at: [-4 + i, 0, .05] }); w.cyl(.09, .09, 8, { m: 'rust', at: [0, .08, .06], axis: 'x', n: 6 }); for (const x of [-1.5, 2.5]) w.windows([x, 0, .03], '+z', 2, .4, .28, .2); }); for (const f of ['+z', '+x', '-z', '-x']) on(k, f, [Math.sin(YAW[f]) * 4.5, 2.96, Math.cos(YAW[f]) * 4.5], w => { hazard(w, 0, 0, 2.4, .2, -.01); });
    rail(k, [[4.4, -4.4], [-4.4, -4.4], [-4.4, 4.4], [1.2, 4.4]], Y, { step: 1.1 }); rail(k, [[2.0, 4.4], [4.4, 4.4], [4.4, -4.4]], Y, { step: 1.1 });
    k.box(3.9, .1, 3.9, { m: 'rust', at: [-2.1, Y + .02, -2.1] }).box(3.0, .05, 1.5, { m: T, at: [-2.1, Y + .02, 1.6] });
    // derrick with drill floor
    k.box(2.6, .8, 2.6, { m: 'foe2', at: [-2, Y + .4, -2] }).box(2.8, .12, 2.8, { m: 'steel', at: [-2, Y + .84, -2] }); rail(k, [[-.64, -.64], [-3.36, -.64], [-3.36, -3.36], [-.64, -3.36], [-.64, -.64]], Y + .9, { step: .9 }); for (const f of ['+z', '+x']) on(k, f, [f === '+x' ? -.7 : -2, Y + .4, f === '+x' ? -2 : -.7], w => { louvre(w, -.6, .0, .8, .4); w.box(.26, .46, .05, { m: 'red', at: [.6, -.14, .02] }); });
    k.truss([-2, Y + .9, -2], [-2, 8.2, -2], 1.74, { w2: .56, m: M, t: .11, step: .86 }); k.box(.8, .12, .8, { m: T, at: [-2, 8.2, -2] }); rail(k, [[-1.62, -1.62], [-2.38, -1.62], [-2.38, -2.38], [-1.62, -2.38], [-1.62, -1.62]], 8.24, { step: .8, h: .18 }); k.box(1.24, .08, 1.24, { m: T, at: [-2, 6.2, -2] }).box(.62, .5, .3, { m: 'steel', at: [-1.7, 6.45, -1.36] }); k.cyl(.12, .1, .5, { m: 'rust', at: [-2, 8.5, -2], n: 8 }).cyl(.11, .17, .16, { m: 'gun', at: [-2, 8.74, -2], n: 8 }).mount('flame', [-2, 8.85, -2], [0, 1, 0]).mount('smoke1', [-2, 9.1, -2], [0, 1, 0]);
    // living quarters and helideck
    k.box(3.1, 1.76, 3.0, { m: pick(v, ['plaster', 'stripe', 'plaster', 'plaster']), at: [2.4, Y + .88, 1.6] }).box(3.2, .1, 3.1, { m: T, at: [2.4, Y + .92, 1.6] }).box(3.2, .1, 3.1, { m: T, at: [2.4, Y + 1.72, 1.6] }); const HX = 2.4, HZ = 1.6, oct = r => [...Array(8).keys()].map(i => { const a = (i + .5) / 8 * PI * 2; return [HX + Math.sin(a) * r, HZ + Math.cos(a) * r]; });
    on(k, '+z', [HX, Y, 3.1], w => { wins(w, .3, 1.3, 5, .4, .28, .26); wins(w, .5, .52, 4, .4, .28, .26); door(w, -1.1, .04, { m: 'red' }); }); on(k, '+x', [3.95, Y, HZ], w => { wins(w, 0, 1.3, 6, .4, .28, .26); wins(w, -.4, .52, 4, .4, .28, .26); door(w, 1.1, .04, { m: 'red' }); }); on(k, '-z', [HX, Y, .1], w => { wins(w, 0, 1.3, 5, .4, .28, .26); louvre(w, .6, .5, .9, .5); }); on(k, '-x', [.85, Y, HZ], w => { wins(w, 0, 1.3, 5, .4, .28, .26); door(w, .9, .04); });
    k.prism(oct(1.98), Y + 1.96, Y + 2.12, { m: 'foe2', bevel: .04 }); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; k.bar([HX + Math.sin(a) * 1.35, Y + 1.5, HZ + Math.cos(a) * 1.35], [HX + Math.sin(a) * 1.78, Y + 1.98, HZ + Math.cos(a) * 1.78], .09, { m: M }); } k.at([HX, Y + 2.12, HZ], () => { lathe(k, [[1.36, -.02], [1.36, .025], [1.22, .025], [1.22, -.02]], 24, { m: 'hazard' }); for (const s of [-1, 1]) k.box(.17, .05, 1.1, { m: 'stripe', at: [s * .34, .005, 0] }); k.box(.6, .05, .17, { m: 'stripe', at: [0, .005, 0] }); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * PI * 2; k.box(.12, .09, .12, { m: 'lampGreen', at: [Math.sin(a) * 1.82, .04, Math.cos(a) * 1.82] }); } });
    // process gear: tanks, pipe rack, exhausts, containers
    for (const [x, z, h] of [[1.2, -3.4, 1.3], [2.2, -3.4, 1.3], [3.3, -3.3, .9]]) k.cyl(.42, .42, h, { m: x > 3 ? 'rust' : 'steel', at: [x, Y + h / 2, z], n: 12 }).cyl(.42, .1, .16, { m: x > 3 ? 'rust' : 'steel', at: [x, Y + h + .08, z], n: 12 }).cyl(.45, .45, .07, { m: T, at: [x, Y + h * .6, z], n: 12 }); k.tube([[1.2, Y + 1.4, -3.4], [1.2, Y + 1.62, -3.4], [2.2, Y + 1.62, -3.4], [3.3, Y + 1.5, -3.3], [3.3, Y + .95, -3.3]], .07, { m: 'copper' });
    k.box(1.3, .8, 1.1, { m: 'green', at: [3.3, Y + .4, -1.5], bevel: .05 }).box(1.4, .08, 1.2, { m: 'roof', at: [3.3, Y + .84, -1.5] }); for (const z of [-1.8, -1.3]) k.cyl(.11, .11, .9, { m: 'rust', at: [3.6, Y + 1.3, z], n: 8 }).cyl(.14, .14, .1, { m: 'gun', at: [3.6, Y + 1.76, z], n: 8 }); on(k, '+x', [3.95, Y + .4, -1.5], w => louvre(w, 0, 0, .8, .44)); k.mount('smoke2', [3.6, Y + 1.85, -1.5], [0, 1, 0]);
    for (let i = 0; i < 6; i++) k.cyl(.075, .075, 2.7, { m: i & 1 ? 'rust' : 'steel', at: [-2.1, Y + .14 + (i > 3 ? .13 : 0), 1.2 + (i % 4) * .2 + (i > 3 ? .1 : 0)], axis: 'x', n: 6 }); for (const x of [-3.2, -1.0]) k.box(.1, .4, .9, { m: T, at: [x, Y + .16, 1.5] }); k.at([-1.4, Y, 3.6], () => box20(k, 'blue', 'tfblr', { ribs: 5 })); k.at([.9, Y, -1.0], [0, HALF, 0], () => box20(k, 'rust', 'tfblr', { ribs: 5 })); k.tube([[-.6, Y + .35, -1.6], [.2, Y + .35, -1.6], [.3, Y + .35, -2.8], [1.2, Y + .35, -3.0]], .1, { m: 'copper' });
    k.box(.1, 1.0, .1, { m: T, at: [4.2, Y + .5, 4.2] }).box(.3, .16, .3, { m: T, at: [4.1, Y + 1.04, 4.1] }).box(.24, .08, .24, { m: 'lampWarm', at: [4.05, Y + .94, 4.05] }).box(.1, .8, .1, { m: T, at: [-4.15, Y + .4, 3.3] }).box(.24, .14, .3, { m: T, at: [-3.95, Y + .84, 3.4] }).box(.2, .07, .24, { m: 'lampWarm', at: [-3.9, Y + .76, 3.45] });
    // boat landing stairs
    k.at([-1.5, .4, 4.72], [0, HALF, 0], () => stair(k, 2.6, 2.7, .4, { n: 13 })); k.box(1.1, .1, .7, { m: 'steel', at: [-1.95, .38, 4.6] }).box(.84, .1, .5, { m: 'steel', at: [1.6, 3.0, 4.68] }); rail(k, [[-2.46, 4.9], [-1.5, 4.9]], .43, { step: .5 }); rail(k, [[1.2, 4.9], [2.0, 4.9], [2.0, 4.4]], 3.05, { step: .5 });
    k.cyl(.34, .3, 1.1, { m: M, at: [-3.5, Y + .5, 3.2 - .9 + .3], n: 10 });
    k.part('crane', { pivot: [-3.5, Y + 1.1, 2.6] }); k.at([-3.5, Y + 1.1, 2.6], () => { k.cyl(.36, .36, .12, { m: T, at: [0, .04, 0], n: 12 }).box(.62, .5, .8, { m: M, at: [0, .34, -.12], bevel: .06 }).box(.34, .4, .4, { m: 'glass', at: [.32, .36, .22] }).box(.6, .36, .3, { m: 'concreteDark', at: [0, .3, -.6] }); k.truss([0, .4, .2], [0, 1.7, 3.4], .32, { w2: .18, m: M, t: .065, step: .5 }); k.bar([0, .6, -.2], [0, 1.3, -.3], .1, { m: T }).bar([0, 1.3, -.3], [0, 1.74, 3.3], .045, { m: 'gun' }).box(.045, 1.5, .045, { m: 'gun', at: [0, .95, 3.42] }).box(.2, .24, .14, { m: 'hazard', at: [0, .14, 3.42] }).mount('tip', [0, 0, 3.42], [0, -1, 0]); });
    k.part('drill', { pivot: [-2, 6, -2] }); k.box(.36, .5, .3, { m: 'hazard', at: [-2, 6.4, -2], bevel: .05 }).cyl(.07, .07, 2.6, { m: 'steel', at: [-2, 5.0, -2], n: 6 });
    return { anim(e, P) { const r = e.run || 0, s = (e.seed || 0) * 6.28; P.crane.ry = 1.35 + 1.2 * Math.sin(r * .09 + s); P.drill.y = .55 * Math.sin(r * .5 + s); P.drill.ry = r * 3; } };
  },
  quay(k, v) {
    const C = 'concrete', T = 'darksteel', H = .4;
    k.box(8, 1.9, 2.86, { m: 'concrete2', at: [0, -.6, -.07] }).box(8, .22, 2.98, { m: C, at: [0, H - .11, -.01] }).box(8, .5, .1, { m: 'concreteDark', at: [0, -1.2, 1.4] }).box(8, .06, .1, { m: 'verdigris', at: [0, -.72, 1.38] });
    for (const x of [-2, 0, 2]) k.box(.04, .02, 2.9, { m: 'concreteDark', at: [x, H, -.03] }); k.box(8, .05, .16, { m: 'steel', at: [0, H + .0, 1.4] }); for (let i = 0; i < 10; i++) k.box(.4, .02, .16, { m: i & 1 ? 'hazard' : 'foe2', at: [-3.6 + i * .8, H + .012, 1.16] });
    for (const z of [-.55, .35]) k.box(8, .03, .16, { m: 'concreteDark', at: [0, H + .0, z] }).box(8, .05, .055, { m: 'steel', at: [0, H + .01, z] }); k.box(8, .02, .34, { m: T, at: [0, H + .004, -1.2] }); for (let i = 0; i < 8; i++) k.box(.05, .03, .34, { m: 'steel', at: [-3.5 + i, H + .008, -1.2] });
    for (const x of [-3, 1]) k.box(.5, .08, .5, { m: 'concrete2', at: [x, H + .03, .8] }).cyl(.14, .11, .26, { m: 'gun', at: [x, H + .18, .8], n: 10 }).cyl(.16, .21, .12, { m: 'ochre', at: [x, H + .34, .8], n: 10 }); for (const x of [-1, 3]) k.box(.6, .1, .26, { m: 'gun', at: [x, H + .05, .82] }).box(.12, .16, .2, { m: 'gun', at: [x - .18, H + .16, .82] }).box(.12, .16, .2, { m: 'gun', at: [x + .18, H + .16, .82] });
    for (const x of [-3, -1, 1, 3]) { k.box(.56, 1.0, .1, { m: 'concrete', at: [x, -.36, 1.4] }).cyl(.2, .2, .8, { m: 'rubber', at: [x, -.32, 1.58], n: 10 }).cyl(.09, .09, .84, { m: 'gun', at: [x, -.32, 1.58], n: 6 }); k.bar([x - .2, .3, 1.45], [x - .14, .0, 1.6], .05, { m: 'rust' }).bar([x + .2, .3, 1.45], [x + .14, .0, 1.6], .05, { m: 'rust' }); } on(k, '+z', [2, 0, 1.38], w => ladder(w, 0, -1.3, .4, .06, 'ochre'));
    if (v & 1) { k.box(.5, .6, .36, { m: 'steel', at: [-2, H + .3, -.98], bevel: .04 }).box(.54, .06, .4, { m: 'red', at: [-2, H + .62, -.98] }); for (let i = 0; i < 3; i++) k.cyl(.3 - i * .03, .3 - i * .03, .09, { m: 'bark', at: [2.2, H + .05 + i * .09, -.1], n: 10 }); }
  },
};
