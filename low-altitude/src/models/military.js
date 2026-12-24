// Military installations: objectives and the bases around them (searchlight and launchsite live elsewhere).
// Construction vocabulary first (walls, roofs, doors, pipes ...), then one builder per kind.
const PI = Math.PI, TAU = PI * 2, F = 0, L = PI / 2, B = PI, R = -PI / 2; // the four walls: front +z, left +x, back, right -x
const run = (e, t) => e.run ?? t * (e.power ?? 1), pw = e => e.power ?? 1, ease = x => x * x * (3 - 2 * x);

/** local system of a wall: x along the wall, y up, z = outward, origin on the wall at ground level */
const side = (k, yaw, dist, fn, x = 0, y = 0) => k.at([Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist], [0, yaw, 0], () => (x || y ? k.at([x, y, 0], fn) : fn(k)));
/** box standing on y */
const bx = (k, m, x, y, z, w, h, d, o) => k.box(w, h, d, { m, at: [x, y, z], base: true, ...o });
const cy = (k, m, x, y, z, r0, r1, h, o) => k.cyl(r0, r1, h, { m, at: [x, y, z], base: true, n: 10, ...o });
const oct = (k, m, x, y, z, r0, r1, h, o) => cy(k, m, x, y, z, r0 / .924, r1 / .924, h, { n: 8, flat: true, ...o });

// ---------------------------------------------------------------- parts of walls (inside side())
function door(k, x, y, o = {}) {
  const w = o.w || .3, h = o.h || .46;
  bx(k, 'concreteDark', x, y - .12, .16, w + .3, .1, .34); bx(k, 'darksteel', x, y, .02, w + .14, h + .08, .1); bx(k, o.m || 'foeMark', x, y, .06, w, h, .07);
  bx(k, 'steel', x + w * .3, y + h * .45, .1, .05, .06, .04);
  if (!o.dark) { bx(k, 'gun', x, y + h + .13, .06, .24, .1, .14); bx(k, 'lampWarm', x, y + h + .1, .09, .18, .07, .12); }
}
/** strip of n window panes in one steel frame with a concrete hood */
function win(k, x, y, n, pitch = .3, w = .2, h = .2, o = {}) {
  bx(k, o.frame || 'gun', x, y - .05, 0, n * pitch + .04, h + .1, .06); k.windows([x, y + h / 2, .02], '+z', n, pitch, w, h, o); bx(k, o.hood || 'concrete2', x, y + h + .05, .05, n * pitch + .14, .06, .16);
}
function louvre(k, x, y, w, h, o = {}) {
  bx(k, 'gun', x, y, 0, w, h, .08); if (o.glow) bx(k, o.glow, x, y + .04, .03, w - .1, h - .08, .05);
  const n = Math.max(2, Math.round(h / .2)); for (let i = 0; i < n; i++) k.box(w - .04, .09, .06, { m: o.m || 'darksteel', at: [x, y + (i + .4) * h / n, .075] });
}
function ladder(k, x, y0, y1, z = .1) { for (const s of [-1, 1]) k.box(.045, y1 - y0, .045, { m: 'steel', at: [x + s * .12, (y0 + y1) / 2, z] }); for (let y = y0 + .12; y < y1; y += .27) k.box(.24, .045, .045, { m: 'steel', at: [x, y, z] }); }
/** diagonal warning stripes in the x-y plane, facing +z */
function hazard(k, x, y, z, w, h, o = {}) {
  k.at([x, y, z], o.rot || [0, 0, 0], () => { k.box(w, h, .03, { m: 'gun', at: [0, 0, 0] }); const p = o.pitch || Math.max(.2, h * 1.3), a = p * .5, s = h * .7, n = Math.floor((w + .001 - s - a) / p) + 1, x0 = -((n - 1) * p + a + s) / 2;
    for (let i = 0; i < n; i++) { const u = x0 + i * p; k.prism([[u, -h / 2 + .01], [u + a, -h / 2 + .01], [u + a + s, h / 2 - .01], [u + s, h / 2 - .01]], .005, .035, { m: o.m || 'hazard', axis: 'z' }); } });
}
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', A: 'abcefg', H: 'bcefg', C: 'adef', E: 'adefg', F: 'aefg', P: 'abefg', '-': 'g' };
/** stencil characters, height h, in the x-y plane facing +z, centred */
function num(k, str, x, y, z, h, o = {}) {
  str = String(str); const w = h * .56, t = h * .17, p = w + h * .2, q = h / 2 - t / 2, v = h / 2 - .02, d = .04;
  k.at([x, y, z], o.rot || [0, 0, 0], () => { [...str].forEach((ch, i) => { const u = (i - (str.length - 1) / 2) * p, S = SEG[ch] || ''; for (const s of S) { if (s === 'a' || s === 'g' || s === 'd') k.box(w - t * 2 - .02, t, d, { m: o.m || 'stripe', at: [u, s === 'a' ? q : s === 'd' ? -q : 0, 0] }); else k.box(t, v, d, { m: o.m || 'stripe', at: [u + (s === 'b' || s === 'c' ? 1 : -1) * (w - t) / 2, (s === 'a' || s === 'b' || s === 'f' ? 1 : -1) * (v / 2 + .02), 0] }); } }); });
}
const FLOOR = [-PI / 2, 0, 0]; // lays hazard() and num() on a floor or roof (reads from +z)
/** wall lamp on a short arm: the glowing face looks out and down. In side() coordinates or model space with yaw */
function flood(k, x, y, z, o = {}) {
  const s = o.s || 1; k.at([x, y, z], [.1, o.yaw || 0, 0], () => { k.box(.34 * s, .26 * s, .15 * s, { m: 'gun' }); k.box(.28 * s, .2 * s, .05, { m: o.m || 'lampWarm', at: [0, 0, .08 * s] }); k.box(.12 * s, .1, .12, { m: 'darksteel', at: [0, -.04, -.1 * s] }); });
}
// ---------------------------------------------------------------- parts of roofs
/** roof surface with parapet and expansion joints. y = level of the roof surface */
function roof(k, x, y, z, w, d, o = {}) {
  const t = o.t || .12, h = o.h || .16, m = o.m || 'concrete2'; bx(k, o.roof || 'roof', x, y - .08, z, w - .02, .08, d - .02);
  for (const s of [-1, 1]) { bx(k, m, x, y - .1, z + s * (d - t) / 2, w + .06, h + .1, t); bx(k, m, x + s * (w - t) / 2, y - .1, z, t, h + .1, d - t * 2 + .02); }
  const nx = o.nx ?? Math.round(w / 1.3), nz = o.nz ?? Math.round(d / 1.3); for (let i = 1; i < nx; i++) bx(k, 'concreteDark', x - w / 2 + w * i / nx, y - .01, z, .05, .03, d - t * 2); for (let i = 1; i < nz; i++) bx(k, 'concreteDark', x, y - .012, z - d / 2 + d * i / nz, w - t * 2, .03, .05);
}
function aircon(k, x, y, z, s = 1, yaw = 0) {
  k.at([x, y, z], [0, yaw, 0], () => { bx(k, 'darksteel', 0, 0, 0, .6, .06, .4); bx(k, 'steel', 0, .05, 0, .66, .3, .46, { bevel: .04 }); cy(k, 'gun', 0, .33, 0, .18, .18, .05, { n: 10 }); cy(k, 'steel', 0, .36, 0, .06, .06, .05, { n: 6 }); for (let i = 0; i < 3; i++) bx(k, 'gun', 0, .11 + i * .075, .22, .5, .035, .04); }, s);
}
function hatch(k, x, y, z, s = .5, m = 'foe2') { bx(k, 'darksteel', x, y, z, s, .1, s, { bevel: .03 }); bx(k, m, x, y + .07, z, s * .8, .08, s * .8, { bevel: .04 }); bx(k, 'steel', x, y + .14, z, s * .4, .04, .06); }
function mushroom(k, x, y, z, r = .14, h = .3) { cy(k, 'darksteel', x, y, z, r * .7, r * .7, h, { n: 8 }); cy(k, 'steel', x, y + h, z, r * 1.25, r * .5, .12, { n: 8 }); }
function whip(k, x, y, z, h, lean = 0, m = 'gun') { bx(k, 'darksteel', x, y, z, .12, .14, .12); k.bar([x, y + .1, z], [x + lean, y + h, z], .045, { m }); }
function pipe(k, pts, r, m = 'steel', o = {}) { k.m(m).tube(pts, r, { n: o.n || (r > .1 ? 8 : 5) }); if (o.collars !== false) for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], q = o.c || 'darksteel', l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; if (l < r * 5) continue; const ax = Math.abs(b[1] - a[1]) > .9 * l ? 'y' : Math.abs(b[2] - a[2]) > .9 * l ? 'z' : Math.abs(b[0] - a[0]) > .9 * l ? 'x' : null; if (ax) k.cyl(r * 1.35, r * 1.35, Math.max(.06, r * .5), { m: q, at: c, axis: ax, n: 8 }); } }
function rail(k, pts, h = .34, m = 'steel') {
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / .8)), up = (p, d) => [p[0], p[1] + d, p[2]]; k.bar(up(a, h), up(b, h), .05, { m }); k.bar(up(a, h * .5), up(b, h * .5), .035, { m });
    for (let j = i ? 1 : 0; j <= n; j++) k.box(.045, h, .045, { m, at: [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n + h / 2, a[2] + (b[2] - a[2]) * j / n] }); }
}
/** flight of steps climbing along +x from x0 */
function stairs(k, x0, y0, z, w, n, rise = .13, going = .17, m = 'concrete2') { for (let i = 0; i < n; i++) bx(k, m, x0 + (i + .5) * going, y0, z, going + .01, (i + 1) * rise, w); }
function insul(k, x, y, z, h, r = .09, m = 'tile') { const n = Math.max(2, Math.round(h / .17)); bx(k, 'stripe', x, y, z, r * .8, h + .05, r * .8); for (let i = 0; i < n; i++) cy(k, m, x, y + .02 + i * h / n, z, r, r * .7, h / n * .6, { n: 6 }); cy(k, 'steel', x, y + h, z, r * .55, r * .55, .08, { n: 6 }); }
/** ring made of n straight segments; mat(i) */
function ring(k, rad, n, radial, h, mat, y = 0) { const len = 2 * rad * Math.tan(PI / n) + .015; for (let i = 0; i < n; i++) k.at([Math.sin(i / n * TAU) * rad, y, Math.cos(i / n * TAU) * rad], [0, i / n * TAU, 0], () => k.box(len, h, radial, { m: mat(i) })); }
const loop = (k, rad, r, m, y = 0, n = 20, c = [0, 0]) => k.m(m).tube([...Array(n + 1).keys()].map(i => [c[0] + Math.sin(i / n * TAU) * rad, y, c[1] + Math.cos(i / n * TAU) * rad]), r, { n: 6 });
function fanWell(k, x, y, z, r, h = .2) { cy(k, 'foe2', x, y, z, r + .12, r + .1, h, { n: 10 }); cy(k, 'gun', x, y + h - .03, z, r + .02, r + .02, .05, { n: 10 }); k.at([x, y + h + .05, z], () => ring(k, r + .06, 10, .09, .14, () => 'steel')); }
function fanBlades(k, x, y, z, r, n = 5, m = 'steel') { cy(k, 'foeMark', x, y - .04, z, r * .26, r * .2, .12, { n: 8 }); for (let i = 0; i < n; i++) k.at([x, y, z], [0, i / n * TAU, 0], () => k.box(r * .34, .035, r * .78, { m, at: [0, 0, r * .55], rot: [0, 0, .4] })); }
/** dish antenna looking along +z, centre of the bowl at the origin; closed bowl with thickness */
function bowl(k, r, dep, o = {}) {
  const n = o.n || 12, g = (z, q) => k.ring(z, q, { n, phase: PI / n }); k.loft([g(-.06, r * .3), g(dep * .3, r * .68), g(dep, r), g(dep, r * .93), g(dep * .3 + .05, r * .62), g(.05, r * .2)], { m: o.m || 'stripe', mats: null });
  k.cyl(.035, .025, dep * 1.5, { m: 'gun', axis: 'z', n: 6, at: [0, 0, dep * .75] }); k.cyl(.07, .05, .1, { m: o.tip || 'foeMark', axis: 'z', n: 6, at: [0, 0, dep * 1.5] });
}
function drumDish(k, r, len = .2, m = 'stripe') { k.cyl(r * .7, r, len * .5, { m: 'foe2', axis: 'z', n: 12, at: [0, 0, -len * .4] }); k.cyl(r, r, len, { m, axis: 'z', n: 12, at: [0, 0, len * .3] }); k.cyl(r * .86, r * .5, .06, { m: 'foe', axis: 'z', n: 12, at: [0, 0, len * .84] }); }
/** pallet with a load under a tarpaulin, lashed down */
function tarp(k, x, z, w, h, d, yaw = 0, m = 'canvas', y = 0) {
  k.at([x, y, z], [0, yaw, 0], () => { bx(k, 'wood', 0, 0, 0, w + .06, .1, d + .06); bx(k, m, 0, .09, 0, w, h, d, { bevel: .09, top: [.92, .9] }); bx(k, m, 0, .09, 0, w + .05, .16, d + .05, { top: [.95, .95] }); for (const s of [-.27, .27]) { bx(k, 'gun', s * w, .1, 0, .045, h + .015, d * .98, { top: [1, .93] }); } });
}
function crate(k, x, y, z, w, h, d, m = 'green', yaw = 0) { k.at([x, y, z], [0, yaw, 0], () => { bx(k, m, 0, 0, 0, w, h, d); for (const s of [-1, 1]) { bx(k, 'darksteel', s * w * .33, -.005, 0, .06, h + .025, d + .04); } bx(k, 'stripe', 0, h * .4, d / 2, w * .24, h * .3, .03); }); }
function drum(k, x, y, z, m = 'foeMark', o = {}) { k.at([x, y, z], o.rot || [0, 0, 0], () => { cy(k, m, 0, 0, 0, .15, .15, .5, { n: 10 }); for (const h of [.14, .32]) cy(k, m, 0, h, 0, .165, .165, .04, { n: 10 }); cy(k, 'darksteel', 0, .49, 0, .13, .13, .03, { n: 10 }); cy(k, 'steel', .06, .51, 0, .03, .03, .03, { n: 6 }); }); }
/** oil-cooled transformer with radiator plates, conservator and three bushings; about 1.2 x 1.5 x .9 */
function transformer(k, x, y, z, yaw = 0, s = 1) {
  k.at([x, y, z], [0, yaw, 0], () => { bx(k, 'concreteDark', 0, 0, 0, 1.3, .12, .95); bx(k, 'foe', 0, .12, 0, .85, .72, .5, { bevel: .05 }); for (const f of [-1, 1]) for (let i = 0; i < 4; i++) bx(k, 'foe2', -.33 + i * .22, .2, f * .34, .1, .56, .2); bx(k, 'darksteel', 0, .82, 0, .95, .06, .6);
    k.cyl(.12, .12, .66, { m: 'foe', axis: 'x', n: 8, at: [-.06, 1.12, -.2] }); for (const u of [-.25, .15]) bx(k, 'darksteel', u, .86, -.2, .06, .2, .1); for (let i = 0; i < 3; i++) insul(k, -.28 + i * .28, .87, .12, .34, .09); bx(k, 'hazard', .44, .4, 0, .04, .2, .2); }, s);
}
/** parked dart fighter, 1.7 x .75 x 2.15, standing on its wheels */
function jet(k, o = {}) {
  const a = o.a || 'foe', b = o.b || 'foe2', y = .34, s = (z, w, h, q) => k.sec(z, w, h, { c: [w * .3, h * .34], top: .8, y: y + (q || 0) });
  k.m(a).loft([s(-.95, .3, .2), s(-.6, .42, .27, .01), s(-.05, .42, .28, .02), s(.4, .27, .23, .01), s(.82, .13, .12, -.02), s(1.07, .03, .03, -.04)]);
  k.mirror(q => {
    q.m(b).wing([[.1, .42, -.8, .1, .33], [.5, -.2, -.84, .07, .32], [.84, -.66, -.9, .035, .3]], { edge: a }); q.m(a).box(.13, .17, .6, { at: [.25, .33, .02], bevel: .03, top: [.8, .95] }); q.box(.1, .12, .04, { m: 'red', at: [.25, .33, .33] });
    q.m(b).wing([[.4, -.42, -.9, .05, .15], [.75, -.8, -1.02, .025, .3]], { up: true, edge: 'foeMark' }); q.box(.05, .2, .05, { m: 'steel', at: [.32, .17, -.3] }); q.cyl(.09, .09, .07, { m: 'rubber', axis: 'x', n: 8, at: [.34, .09, -.3] }); q.box(.13, .03, .44, { m: 'foeMark', at: [.58, .37, -.62] });
  });
  k.box(.17, .12, .42, { m: 'foeGlass', at: [0, .49, .2], bevel: .05, top: [.6, .7] }); k.box(.3, .05, .5, { m: b, at: [0, .485, -.32], bevel: .02 }); k.box(.3, .03, .12, { m: 'foeMark', at: [0, .52, -.5] });
  k.cyl(.12, .1, .14, { m: 'gun', axis: 'z', n: 8, at: [0, .34, -.99] }); k.box(.045, .22, .045, { m: 'steel', at: [0, .17, .58] }); k.cyl(.07, .07, .06, { m: 'rubber', axis: 'x', n: 8, at: [0, .07, .58] });
}

export default {
  // ================================================================ objectives
  radar(k, v) {
    k.tess *= 2.2;
    bx(k, 'concreteDark', 0, 0, 0, 3.96, .14, 3.96, { bevel: .04 }); bx(k, 'concrete', 0, .1, 0, 3.6, 1.42, 3.5, { top: [.97, .97] });
    for (const x of [-1.72, 1.72]) for (const z of [-1.66, 1.66]) bx(k, 'concrete2', x, .1, z, .34, 1.5, .34, { bevel: .04 }); // corner piers
    roof(k, 0, 1.56, 0, 3.6, 3.5, { nx: 3, nz: 3 });
    side(k, F, 1.74, () => { door(k, -1.05, .16); win(k, .55, .82, 4, .34, .24, .22); bx(k, 'foeMark', .2, .28, .0, 2.0, .2, .05); louvre(k, 1.15, .5, .5, .24); num(k, '0' + (7 + v), -.42, .92, .04, .42); });
    side(k, L, 1.79, () => { win(k, .7, .82, 3, .34, .24, .22); bx(k, 'foeMark', 0, .28, 0, 2.7, .2, .05); louvre(k, -.75, .55, .8, .6); bx(k, 'foe2', 0, .2, .1, .4, .8, .24, { bevel: .03 }); bx(k, 'lampRed', .08, .82, .2, .08, .08, .06); pipe(k, [[0, .95, .12], [0, 1.7, .12]], .05, 'darksteel', { collars: false }); });
    side(k, B, 1.74, () => { door(k, .9, .16, { m: 'foe2' }); louvre(k, -.6, .4, 1.1, .6); win(k, .1, .9, 1); });
    side(k, R, 1.79, () => { stairs(k, -1.2, .1, .14, .3, 10, .135, .2); win(k, -.8, .95, 2); });
    // roof plant round the pedestal
    aircon(k, 1.2, 1.56, -1.15, 1); aircon(k, .5, 1.56, -1.25, .8); mushroom(k, -1.35, 1.56, 1.3); mushroom(k, -1.0, 1.56, 1.35, .12, .2); hatch(k, 1.25, 1.56, 1.15, .5); bx(k, 'foe', -1.3, 1.56, -1.05, .5, .5, .9, { bevel: .05 }); bx(k, 'foe2', -1.3, 1.62, -.58, .36, .36, .05);
    pipe(k, [[-1.1, 1.68, -.7], [-.8, 1.68, -.4], [-.5, 1.7, -.3]], .06, 'gun', { collars: false }); pipe(k, [[1.15, 1.66, .9], [1.0, 1.64, .55], [.6, 1.7, .4]], .05, 'gun', { collars: false });
    oct(k, 'foe', 0, 1.56, 0, 1.02, .8, .5); oct(k, 'foeDark', 0, 2.04, 0, .84, .84, .08); side(k, PI / 4, .9, () => bx(k, 'lampWarm', 0, 1.78, -.02, .3, .07, .05)); side(k, -PI / 4, .9, () => bx(k, 'lampWarm', 0, 1.78, -.02, .3, .07, .05));
    k.bar([1.7, 1.5, 1.6], [1.7, 1.78, 1.78], .06, { m: 'steel' }); flood(k, 1.7, 1.74, 1.82, { s: .8, yaw: .3 });
    // the antenna
    k.part('dish', { pivot: [0, 2.1, 0], breakAt: .62 }); cy(k, 'steel', 0, 2.1, 0, .72, .72, .1, { n: 16 }); cy(k, 'foe2', 0, 2.18, 0, .58, .46, .24, { n: 12 });
    bx(k, 'foe', 0, 2.38, -.28, .8, .5, .62, { bevel: .07 }); bx(k, 'foeMark', 0, 2.52, -.6, .6, .16, .05); bx(k, 'gun', 0, 2.86, -.34, .5, .08, .36); bx(k, 'foe2', 0, 2.4, -.86, .56, .34, .42, { bevel: .05 }); // transmitter cabin and counterweight
    k.mirror(q => { q.m('foe').prism([[-.42, 2.36], [.3, 2.36], [.2, 3.86], [-.08, 3.86]], .52, .64, { axis: 'x' }); q.cyl(.13, .13, .22, { m: 'steel', axis: 'x', n: 8, at: [.6, 3.7, .06] }); q.bar([.5, 2.5, -.7], [.5, 3.6, 0], .07, { m: 'darksteel' }); });
    k.bar([0, 2.9, -.22], [0, 5.42, -.05], .1, { m: 'foe2' }); bx(k, 'gun', 0, 5.38, -.05, .16, .08, .16); bx(k, 'lampRed', 0, 5.44, -.05, .13, .14, .13, { bevel: .03 });
    k.at([0, 3.72, .16], [-.1, 0, 0], () => {
      const hw = y => 1.86 * Math.min(1, 1 - (Math.max(0, Math.abs(y) - .45)) * .52), Z = (x, y) => .62 * (x / 1.86) ** 2 + .26 * (y / 1.4) ** 2, P = (x, y, d = 0) => [x, y, Z(x, y) + d];
      for (let j = -4; j <= 4; j++) { const y = j * .33, w = hw(y); for (let i = 0; i < 6; i++) k.bar(P(-w + w * i / 3, y), P(-w + w * (i + 1) / 3, y), .05, { h: .2, m: Math.abs(j) === 4 ? 'foeMark' : 'steel' }); }
      for (const u of [-1.35, -.7, 0, .7, 1.35]) { const h = u === 0 ? 1.42 : Math.abs(u) > 1 ? .98 : 1.36; for (let i = 0; i < 4; i++) k.bar(P(u, -h + h * i / 2, -.09), P(u, -h + h * (i + 1) / 2, -.09), .08, { m: 'foe2' }); }
      const E = []; for (const [x, y] of [[1.88, -.45], [1.88, .45], [.96, 1.42], [-.96, 1.42], [-1.88, .45], [-1.88, -.45], [-.96, -1.42], [.96, -1.42]]) E.push(P(x, y, .01)); E.forEach((p, i) => { if (i % 2 === 0 || 1) k.bar(p, E[(i + 1) % 8], .1, { m: 'foe' }); });
      for (const s of [-1, 1]) { k.bar([s * .12, 0, -.22], P(s * 1.35, .5, -.12), .06, { m: 'foe2' }); k.bar([s * .12, 0, -.22], P(s * 1.35, -.5, -.12), .06, { m: 'foe2' }); }
      k.bar([0, -1.3, .22], [0, -.12, 1.3], .08, { m: 'foe' }); k.bar([0, 1.3, .22], [0, .1, 1.3], .05, { m: 'foe2' }); k.box(.5, .26, .24, { m: 'foe', at: [0, 0, 1.32], bevel: .05 }); k.box(.4, .16, .08, { m: 'foeMark', at: [0, 0, 1.19] });
    });
    return { anim(e, P, t) { P.dish.ry = run(e, t) * .75 + (e.seed || 0) * TAU; P.dish.rx = pw(e) < .5 ? (.5 - pw(e)) * .16 : 0; } };
  },

  comms(k, v) {
    k.tess *= 2.4;
    bx(k, 'concreteDark', 0, 0, 0, 2.96, .14, 2.96, { bevel: .04 }); // equipment huts wrap round the foot of the mast
    bx(k, 'concrete', 0, .1, -.98, 2.7, 1.36, .84, { top: [.98, .98] }); roof(k, 0, 1.5, -.98, 2.7, .84, { nx: 3, nz: 1, h: .12 });
    bx(k, 'foe', -1.0, .1, .42, .72, 1.04, 1.9, { bevel: .06 }); bx(k, 'foe2', -1.0, 1.13, .42, .56, .08, 1.7); for (let i = 0; i < 4; i++) bx(k, 'foe2', -1.0, .16, -.3 + i * .48, .78, .86, .07);
    aircon(k, .75, 1.5, -.98, .85); aircon(k, 0, 1.5, -.98, .85); hatch(k, -.85, 1.5, -.98, .42); aircon(k, -1, 1.2, .1, .7, L); mushroom(k, -1, 1.2, 1.05, .12, .14);
    side(k, F, -.56, () => { door(k, .98, .16); win(k, .22, .95, 2, .3); louvre(k, -.3, .4, .4, .4); }); side(k, L, 1.35, () => { win(k, .98, .9, 2); bx(k, 'foeMark', .98, .3, 0, .7, .2, .05); }); side(k, B, 1.4, () => { win(k, .6, .9, 3); door(k, -.8, .16, { m: 'foe2' }); bx(k, 'foeMark', .5, .3, 0, 1.4, .2, .05); }); side(k, R, 1.36, () => { louvre(k, .42, .4, 1.0, .5); num(k, 4 + v, -.95, .8, .02, .5); });
    side(k, F, 1.37, () => { bx(k, 'foeMark', -1, .5, .0, .5, .3, .05); bx(k, 'lampWarm', -1, .92, 0, .2, .08, .06); });
    for (const x of [-.52, .52]) for (const z of [-.42, .62]) bx(k, 'concrete2', x, .1, z, .34, .28, .34, { bevel: .05 });
    bx(k, 'foe2', .3, .12, 1.2, .5, .62, .34, { bevel: .04 }); bx(k, 'lampGreen', .38, .52, 1.38, .1, .08, .04); bx(k, 'foe2', 1.18, .12, .3, .36, .5, .8, { bevel: .04 }); hazard(k, .9, .14, 1.42, 1.0, .12, { rot: FLOOR });
    pipe(k, [[.3, .7, 1.1], [.3, .86, .7], [.1, 1.2, .5], [.1, 1.8, .3]], .05, 'gun', { collars: false }); pipe(k, [[0, 1.6, -.7], [0, 1.9, -.4], [0, 2.4, -.24]], .06, 'gun', { collars: false });
    k.box(.07, 1.3, .07, { m: 'steel', at: [1.3, .75, 1.3] }); flood(k, 1.3, 1.42, 1.36, { s: .8, m: 'lampCold', yaw: .4 });
    // the mast is one toppling part, its dishes a second one that breaks off earlier
    k.part('mast', { pivot: [0, .4, .1] }); const W = y => 1.04 - (y - .36) * .072, S = [[.36, 2.5, 'foe'], [2.5, 4.3, 'foeMark'], [4.3, 6.1, 'stripe'], [6.1, 7.7, 'foeMark'], [7.7, 9.1, 'stripe']];
    for (const [a, b, m] of S) k.truss([0, a, .1], [0, b, .1], W(a), { w2: W(b), step: (b - a) / 2, t: a < 3 ? .11 : .095, m });
    for (const y of [2.5, 4.3]) bx(k, 'darksteel', 0, y - .04, .1, W(y) + .14, .08, W(y) + .14); k.box(.18, 8.4, .1, { m: 'gun', at: [0, 4.7, .1] }); side(k, F, .52, () => ladder(k, -.18, .5, 6, -.1));
    bx(k, 'foe2', 0, 6.06, .1, 1.24, .08, 1.24); k.at([0, 6.14, .1], () => rail(k, [[-.6, 0, -.6], [.6, 0, -.6], [.6, 0, .6], [-.6, 0, .6], [-.6, 0, -.6]], .3)); bx(k, 'foe', -.3, 6.14, -.2, .36, .42, .36, { bevel: .04 }); bx(k, 'lampRed', .57, 6.5, .67, .11, .11, .11);
    k.at([.44, 5.0, .4], [0, .9, 0], () => drumDish(k, .36)); k.at([-.4, 3.7, .5], [0, -.5, 0], () => drumDish(k, .32)); k.at([.1, 5.4, -.42], [0, PI, 0], () => drumDish(k, .3));
    k.part('top', { parent: 'mast', pivot: [0, 7.7, .1], breakAt: .55 }); bx(k, 'foe2', 0, 9.04, .1, .8, .1, .8); bx(k, 'foe', 0, 9.1, .1, .3, .5, .3, { bevel: .04 }); cy(k, 'foe2', 0, 9.5, .1, .08, .05, 1.3, { n: 6 });
    k.at([.36, 7.9, .5], [-.12, .75, 0], () => bowl(k, .62, .26)); k.at([-.42, 7.2, .5], [-.05, -.55, 0], () => bowl(k, .5, .2)); k.at([.1, 7.5, -.4], [0, PI + .3, 0], () => bowl(k, .46, .2)); k.bar([0, 7.9, .1], [.36, 7.9, .46], .14, { m: 'darksteel' }); k.bar([0, 7.2, .1], [-.42, 7.2, .46], .14, { m: 'darksteel' });
    for (let i = 0; i < 4; i++) side(k, PI / 4 + i * L, .5, () => { bx(k, 'stripe', 0, 9.16, .02, .18, .86, .1, { bevel: .03 }); bx(k, 'darksteel', 0, 9.4, -.14, .06, .3, .3); });
    for (const [y, w] of [[10.0, .7], [10.3, .5]]) { k.box(w, .045, .045, { m: 'steel', at: [0, y, .1] }); k.box(.045, .045, w, { m: 'steel', at: [0, y + .05, .1] }); } bx(k, 'gun', 0, 10.76, .1, .16, .06, .16); bx(k, 'lampRed', 0, 10.82, .1, .15, .18, .15, { bevel: .03 });
    return { anim(e, P) { const w = e.wreck || 0, d = Math.max(0, (e.damage || 0) - .55); P.mast.rz = -d * .09 - w * w * 1.42; P.mast.rx = d * .05 + w * w * .22; } };
  },

  bunker(k, v) {
    k.tess *= 2.4;
    bx(k, 'concreteDark', 0, 0, 0, 6, .16, 5, { bevel: .05 }); bx(k, 'concrete', 0, .1, 0, 5.8, 1.4, 4.7, { top: [.84, .76], bevel: .08 }); // lower tier: thick battered walls
    bx(k, 'concrete2', 0, 1.42, 0, 4.7, .12, 3.4, { bevel: .03 }); bx(k, 'concrete', -.2, 1.5, -.2, 3.7, .66, 2.4, { top: [.88, .82], bevel: .07 }); bx(k, 'concrete2', -.2, 2.1, -.2, 3.34, .1, 2.06, { bevel: .03 });
    const slit = (x, y, z, w, yaw, tilt) => k.at([x, y, z], [-tilt, yaw, 0], () => { k.box(w + .24, .4, .2, { m: 'foe2' }); k.box(w, .15, .08, { m: 'gun', at: [0, -.03, .09] }); k.box(w - .08, .08, .06, { m: 'lampWarm', at: [0, -.03, .115] }); k.box(w + .34, .08, .34, { m: 'foe', at: [0, .2, .1], rot: [.3, 0, 0] }); });
    for (const x of [-1.9, -.63, .63, 1.9]) slit(x * .98, .98, 2.02, .82, 0, .37); for (const z of [-1.3]) slit(2.62, .98, z, .8, L, .32); for (const z of [-1.2, 0, 1.2]) slit(-2.62, .98, z, .72, R, .32); for (const x of [-1.6, 1.6]) slit(x, .98, -2.02, .8, B, .37);
    slit(-.9, 1.84, .94, .9, 0, .3); slit(.5, 1.84, .94, .9, 0, .3); slit(1.52, 1.84, -.2, 1.0, L, .3); slit(-1.92, 1.84, -.2, 1.0, R, .3);
    for (const s of [1, -1]) for (const x of [-2.52, -1.27, 0, 1.27, 2.52]) k.prism([[s * 2.46, .1], [s * 2.46, .4], [s * 1.86, 1.44], [s * 1.5, 1.44], [s * 1.5, .1]], x - .13, x + .13, { m: 'concrete2', axis: 'x' }); // buttresses
    // armoured entrance on the left flank
    k.at([2.5, .1, .75], [0, L, 0], () => { bx(k, 'concrete2', 0, 0, -.1, 1.7, 1.3, .9, { bevel: .06 }); bx(k, 'gun', 0, 0, .3, 1.16, .96, .14); bx(k, 'foe', 0, .02, .34, 1.02, .88, .14, { bevel: .04 }); bx(k, 'foe2', 0, .02, .42, .05, .88, .05); for (const y of [.2, .62]) bx(k, 'foe2', 0, y, .42, .9, .09, .06); hazard(k, 0, 1.08, .37, 1.4, .17); bx(k, 'concreteDark', 0, 0, .44, 1.5, .07, .26); });
    side(k, B, 2.42, () => { bx(k, 'concrete2', 0, .1, -.3, 1.1, .92, .7, { bevel: .05 }); door(k, 0, .2, { m: 'foe2', w: .36 }); k.at([0, 0, .05], () => door(k, 0, .2)); });
    // roof: observation cupola, periscopes, hatches, vents, armour plates
    oct(k, 'foe', -1.0, 2.18, -.35, .62, .44, .32); k.at([-1.0, 2.34, -.35], () => { for (let i = 0; i < 8; i++) side(k, i * PI / 4, .5, () => k.box(.26, .07, .06, { m: i % 2 ? 'gun' : 'lampWarm', at: [0, 0, .02] })); }); oct(k, 'foe2', -1.0, 2.48, -.35, .5, .36, .1);
    whip(k, -1.55, 2.18, -.95, .72, -.1); whip(k, -.4, 2.18, -1.02, .7, .06); whip(k, .9, 2.18, -.95, .68, .1); hatch(k, 1.95, 1.54, .9, .56); hatch(k, -2.0, 1.54, .95, .5); aircon(k, 2.02, 1.54, -.9, .9, L); mushroom(k, -2.12, 1.54, -.4, .16, .24); mushroom(k, -2.12, 1.54, -.95, .16, .24); bx(k, 'foeMark', .05, 1.53, 1.32, 1.1, .04, .68); num(k, '3' + (v || 6), .05, 1.58, 1.32, .54, { rot: FLOOR });
    k.at([.05, 2.2, .3], () => { bx(k, 'foe2', -.35, 0, 0, .16, .28, .16); bx(k, 'foeEye', -.35, .17, .08, .1, .06, .04); });
    pipe(k, [[-2.6, .3, -1.9], [-2.35, 1.3, -1.6], [-1.9, 1.6, -1.35], [-1.0, 1.62, -1.35]], .07, 'gun', { collars: false });
    for (const [x, w] of [[-2, 0], [2.2, 0]]) { k.bar([x, 1.5, 1.7], [x, 1.86, 2.02], .09, { m: 'steel' }); flood(k, x, 1.88, 2.1, { s: .95 }); }
    k.part('plateA', { pivot: [.75, 2.2, -.25], breakAt: .45 }); bx(k, 'foe', .75, 2.18, -.3, 1.2, .12, 1.5, { bevel: .05 }); bx(k, 'foeMark', .75, 2.28, .22, 1.0, .04, .22); for (const x of [.32, 1.18]) for (const z of [-.86, -.06]) bx(k, 'darksteel', x, 2.28, z, .1, .05, .1); hatch(k, .75, 2.29, -.45, .5);
    k.part('radome', { pivot: [-.1, 2.2, -.3], breakAt: .7 }); cy(k, 'foe2', -.12, 2.18, -.3, .16, .12, .2, { n: 8 }); k.at([-.12, 2.52, -.3], () => { k.box(.62, .22, .1, { m: 'steel', bevel: .03 }); k.box(.5, .1, .06, { m: 'foeMark', at: [0, 0, .05] }); });
    return { anim(e, P, t) { P.radome.ry = run(e, t) * 1.6; } };
  },

  shieldgen(k) {
    k.tess *= 1.8;
    oct(k, 'concreteDark', 0, 0, 0, 2.18, 2.12, .22); oct(k, 'concrete', 0, .2, 0, 2.0, 1.86, .3); oct(k, 'concrete2', 0, .48, 0, 1.4, 1.2, .72); oct(k, 'foe', 0, 1.18, 0, 1.14, .9, .4); oct(k, 'foeDark', 0, 1.56, 0, .94, .94, .1); oct(k, 'foe2', 0, 1.64, 0, .7, .5, .2);
    for (let i = 0; i < 4; i++) { const a = i * L;
      side(k, a + PI / 4, 1.5, () => { bx(k, 'foe2', 0, .46, -.1, .98, .9, .5, { bevel: .05 }); for (let j = 0; j < 6; j++) bx(k, 'steel', -.44 + j * .176, .46, .02, .07, 1.4, .86, { top: [1, .62], shift: [0, -.14] }); bx(k, 'foe', 0, 1.2, -.12, 1.0, .12, .3); bx(k, 'energy', 0, .5, .02, 1.02, .07, .6); }); // cooling fins
      side(k, a, 0, () => { k.prism([[.7, 1.1], [1.34, 1.1], [1.5, 1.7], [1.46, 2.9], [1.16, 4.1], [.72, 4.78], [.6, 4.64], [.92, 3.9], [1.14, 2.8], [1.1, 1.8]], -.15, .15, { m: 'foe', axis: 'x' }); // claw
        k.prism([[1.4, 1.75], [1.56, 1.75], [1.53, 2.9], [1.38, 3.4], [1.28, 3.36], [1.4, 2.8]], -.21, .21, { m: 'foe2', axis: 'x' }); k.box(.34, .3, .24, { m: 'foeMark', at: [0, 3.86, 1.15], rot: [-.3, 0, 0] }); k.box(.14, .5, .08, { m: 'energy', at: [0, 2.3, 1.1], rot: [.02, 0, 0] }); k.box(.22, .22, .22, { m: 'chargeCold', at: [0, 4.6, .62], rot: [.5, 0, 0], bevel: .05 }); k.box(.12, .26, .06, { m: 'energy', at: [0, 4.3, .74], rot: [-.55, 0, 0] });
        bx(k, 'concrete', 0, .4, 1.55, .6, .3, .5, { bevel: .05 }); });
      side(k, a, 2.0, () => (i % 2 ? louvre(k, 0, .24, .8, .22) : hazard(k, 0, .36, .02, 1.3, .15))); }
    side(k, F, 1.92, () => { bx(k, 'foe2', -.5, .48, -.12, .4, .6, .3, { bevel: .04 }); bx(k, 'lampGreen', -.5, .86, .04, .2, .1, .05); stairs(k, .22, .0, .1, .3, 4, .12, .14); });
    side(k, L, 1.8, () => { bx(k, 'foe', -.1, .48, -.08, .6, .5, .36, { bevel: .04 }); bx(k, 'lampWarm', -.1, .8, .1, .36, .07, .05); }); for (const [a, b] of [[.35, .75], [-1.2, -.8], [PI - .3, PI + .2]]) { const p = (r, y, q) => [Math.sin(q) * r, y, Math.cos(q) * r]; pipe(k, [p(1.95, .3, a), p(1.75, .62, a * .7 + b * .3), p(1.3, .9, b), p(1.0, 1.5, b)], .075, 'gun', { collars: false }); }
    k.bar([1.75, .4, 1.75], [1.95, 1.4, 2.0], .06, { m: 'steel' }); flood(k, 1.97, 1.48, 2.03, { s: .8, yaw: .6 });
    cy(k, 'energy', 0, 1.8, 0, .15, .15, 2.7, { n: 8 }); cy(k, 'foe2', 0, 1.8, 0, .3, .22, .3, { n: 8 }); cy(k, 'foe', 0, 4.4, 0, .2, .34, .2, { n: 8 }); cy(k, 'foe2', 0, 4.6, 0, .34, .1, .3, { n: 8 }); for (let i = 0; i < 4; i++) side(k, i * L, 0, () => k.bar([0, 4.6, .3], [0, 4.62, .72], .09, { m: 'darksteel' }));
    k.part('ringA', { pivot: [0, 3.2, 0], breakAt: .7 }); k.at([0, 3.2, 0], () => { ring(k, .86, 12, .2, .3, i => i % 3 ? 'copper' : 'foe2'); loop(k, .72, .05, 'energy', 0, 16); });
    k.part('ringB', { pivot: [0, 3.2, 0], breakAt: .5 }); k.at([0, 3.2, 0], () => { ring(k, .5, 10, .13, .18, i => i % 5 ? 'foe2' : 'foeMark'); loop(k, .4, .045, 'energy', 0, 14); });
    return { anim(e, P, t) { const r = run(e, t), p = ease(pw(e)); P.ringA.ry = r * 1.3; P.ringA.rx = .3 * p + .06; P.ringA.y = -.95 * (1 - p) + Math.sin(r * 1.7) * .07 * p; P.ringB.ry = -r * 2.1; P.ringB.rx = 1.05 * p; P.ringB.y = -.95 * (1 - p) + Math.sin(r * 1.7 + 1) * .09 * p; } };
  },

  power(k, v) {
    k.tess *= 2.8;
    bx(k, 'concreteDark', -1, 0, 0, 6, .14, 6, { bevel: .04 }); bx(k, 'concreteDark', 3, 0, 0, 1.98, .14, 5.9);
    // turbine hall: x -3.9 .. 1.9, z -2.9 .. 2.6
    bx(k, 'concrete2', -1, .1, -.15, 5.8, .7, 5.5); bx(k, 'concrete', -1, .78, -.15, 5.66, 1.72, 5.36); for (let i = 0; i < 6; i++) bx(k, 'concrete2', -3.82 + i * 1.128, .1, -.15, .24, 2.42, 5.62); for (const z of [-2.8, -1, .7, 2.5]) bx(k, 'concrete2', -1, .1, z, 5.92, 2.42, .24);
    k.prism([[-3, 2.46], [-3, 2.62], [-.95, 3.12], [.65, 3.12], [2.7, 2.62], [2.7, 2.46]], -4.0, 2.0, { m: 'roof', axis: 'x' }); bx(k, 'concrete2', -1, 2.44, 2.68, 6.06, .2, .1); bx(k, 'concrete2', -1, 2.44, -2.98, 6.06, .2, .1);
    for (let i = 0; i < 7; i++) { const x = -3.7 + i * .9; k.bar([x, 2.66, 2.62], [x, 3.13, .68], .07, { m: 'concreteDark' }); k.bar([x, 2.66, -2.92], [x, 3.13, -.98], .07, { m: 'concreteDark' }); }
    bx(k, 'foe2', -1, 3.06, -.15, 5.0, .34, 1.36, { bevel: .05 }); for (let i = 0; i < 5; i++) side(k, F, .53, () => { bx(k, 'lampWarm', -2.98 + i * .99, 3.14, 0, .7, .15, .05); bx(k, 'gun', -2.98 + i * .99, 3.2, .02, .74, .04, .06); });
    for (const x of [-2.75, -1, .75]) fanWell(k, x, 3.38, -.15, .44, .16);
    side(k, F, 2.62, () => { for (let i = 0; i < 5; i++) win(k, -3.26 + i * 1.128, 1.72, 2, .36, .28, .34); door(k, -3.25, .14, { w: .36 }); for (const i of [2, 3]) louvre(k, -3.26 + i * 1.128, .28, .78, .62, { glow: 'lampWarm' }); louvre(k, 1.25, .28, .7, .62, { glow: 'lampWarm' }); bx(k, 'foeMark', -1, 1.36, .02, 5.6, .16, .05); });
    side(k, B, 2.92, () => { for (let i = 0; i < 5; i++) if (i % 2) louvre(k, -1.26 + i * 1.128, .9, .8, .8); else win(k, -1.26 + i * 1.128, 1.72, 2, .36, .28, .34); bx(k, 'foe', 1, .14, .02, 1.1, 1.1, .08); hazard(k, 1, 1.3, .04, 1.1, .14); door(k, 3.2, .14, { m: 'foe2' }); });
    side(k, R, 3.96, () => { for (const x of [-1.95, -.15, 1.6]) win(k, x, 1.72, 3, .36, .28, .34); bx(k, 'foe', -.15, .14, .0, 1.3, 1.24, .1); for (let i = 0; i < 4; i++) bx(k, 'foe2', -.15, .3 + i * .28, .06, 1.2, .06, .06); hazard(k, -.15, 1.48, .06, 1.3, .16); num(k, '0' + (2 + v), 1.6, 1.0, .02, .6); });
    side(k, L, 1.9, () => { win(k, -1.75, 1.72, 3, .36, .28, .34); door(k, -1.2, .14); });
    // steam mains along the front wall
    pipe(k, [[-3.7, .62, 2.86], [-.9, .62, 2.86], [-.9, 1.06, 2.86], [1.7, 1.06, 2.86], [2.3, 1.06, 2.5], [2.3, 1.06, 1.9]], .13, 'steel'); pipe(k, [[-3.7, .3, 2.84], [1.9, .3, 2.84]], .08, 'copper'); for (const x of [-3.0, -1.6, .2, 1.4]) bx(k, 'darksteel', x, .1, 2.84, .1, x < -.9 ? .5 : .9, .12); cy(k, 'foeMark', -2.3, .74, 2.86, .13, .13, .05); cy(k, 'steel', -2.3, .7, 2.86, .03, .03, .1, { n: 6 });
    // heat recovery boiler under the stacks
    bx(k, 'foe', 3, .1, -1, 1.9, 1.7, 2.0, { bevel: .1 }); bx(k, 'foe2', 3, 1.76, -1, 1.7, .3, 1.5, { top: [.94, .7] }); for (const z of [-1.7, -1.0, -.3]) bx(k, 'foe2', 3, .14, z, 1.98, 1.6, .12); side(k, L, 3.95, () => { bx(k, 'foeMark', 1, 1.36, .0, 1.8, .14, .05); louvre(k, 1.36, .4, .5, .5, { glow: 'sign' }); louvre(k, .66, .4, .5, .5, { glow: 'sign' }); }); side(k, B, 2.0, () => ladder(k, -2.4, .1, 1.9, .06));
    pipe(k, [[1.4, 2.9, -1.9], [2.2, 2.7, -1.75], [2.6, 2.2, -1.5]], .2, 'steel', { collars: false }); pipe(k, [[1.6, 2.9, -.2], [2.3, 2.6, -.4], [2.7, 2.0, -.6]], .16, 'steel', { collars: false }); k.at([3, 2.04, -1], () => rail(k, [[.9, -.2, .92], [-.9, -.2, .92]], .28)); rail(k, [[3.92, 1.8, .0], [3.92, 1.8, -1.98]], .28);
    // switchyard
    transformer(k, 2.72, .12, 1.9, 0, .82); transformer(k, 3.42, .12, .72, PI / 2, .7); bx(k, 'foe2', 3.6, .12, 1.95, .5, .9, .7, { bevel: .04 }); bx(k, 'energy', 3.6, .7, 2.31, .3, .12, .05); bx(k, 'energy', 3.86, .5, 1.95, .05, .1, .4); k.bar([2.1, 1.98, 1.98], [3.3, 1.98, 1.98], .05, { m: 'copper' }); for (const u of [-.23, 0, .23]) k.bar([2.72 + u, 1.2, 2.0], [2.72 + u, 1.98, 1.98], .045, { m: 'copper' });
    rail(k, [[2.1, .14, 2.86], [3.9, .14, 2.86], [3.9, .14, .3]], .42, 'darksteel'); hazard(k, 3, .15, 2.64, 1.7, .14, { rot: FLOOR });
    flood(k, -3, 2.82, 2.92, { yaw: 0 }); flood(k, 1, 2.3, 2.9, { s: .85 }); aircon(k, -3.2, 2.72, 1.55, .7); mushroom(k, .9, 2.74, 1.7, .14, .26); mushroom(k, 1.4, 2.74, 1.7, .14, .26); mushroom(k, .9, 2.74, -2.1, .14, .26);
    k.part('roofP', { pivot: [-1.5, 2.8, 1.75], breakAt: .4 }); k.at([-1.45, 2.93, 1.7], [.24, 0, 0], () => { k.box(1.6, .09, 1.5, { m: 'foe', bevel: .03 }); for (const x of [-.55, 0, .55]) k.box(.07, .06, 1.4, { m: 'foe2', at: [x, .06, 0] }); num(k, 'P' + (2 + v), 0, .1, .0, .62, { rot: FLOOR }); });
    [[2.56, 'stack1', .55, 6], [3.44, 'stack2', .8, 5.7]].forEach(([x, name, br, top], i) => {
      k.part(name, { pivot: [x, 2, -1], breakAt: br }); cy(k, 'foe2', x, 2.0, -1, .42, .36, .3, { n: 12 }); const h = (top - .3 - 2.3) / 5; for (let j = 0; j < 5; j++) cy(k, ['concrete', 'concrete', 'foeMark', 'stripe', 'foeMark'][j], x, 2.28 + j * h, -1, .33 - j * .012, .33 - (j + 1) * .012, h + .01, { n: 12 }); cy(k, 'darksteel', x, 2.3 + 2 * h - .04, -1, .37, .37, .08, { n: 12 }); cy(k, 'darksteel', x, top - .34, -1, .33, .33, .3, { n: 12, cap: 'gun' }); cy(k, 'sign', x, top - .06, -1, .2, .2, .03, { n: 12 }); k.at([x, 0, -1], () => side(k, i ? L : B, .3, () => ladder(k, 0, 2.3, top - .3, .06))); if (!i) k.box(.1, .1, .1, { m: 'lampRed', at: [x - .3, top - .4, -.76] }); k.mount('smoke' + (i + 1), [x, top, -1], [0, 1, 0]);
    });
    [-2.75, -1, .75].forEach((x, i) => { k.part('fan' + (i + 1), { pivot: [x, 3.6, -.15] }); fanBlades(k, x, 3.6, -.15, .44); });
    return { anim(e, P, t) { const r = run(e, t); P.fan1.ry = r * 7; P.fan2.ry = r * 7.9 + 1; P.fan3.ry = r * 6.3 + 2; } };
  },

  generator(k, v) {
    k.tess *= 1.6;
    bx(k, 'concreteDark', 0, 0, 0, 3.4, .14, 2.6, { bevel: .04 }); for (const z of [-.86, .86]) bx(k, 'darksteel', 0, .12, z, 3.1, .16, .2); for (const s of [F, B]) side(k, s, 1.26, () => hazard(k, 0, .15, .1 - .08, 3.1, .13));
    // engine housing with a cooling fan on top
    k.loft([k.sec(-1.5, 1.7, 1.5, { y: 1.0, c: .2 }), k.sec(.35, 1.7, 1.5, { y: 1.0, c: .2 })], { m: 'foe', rot: [0, L, 0] }); for (const x of [-1.3, -.9, -.12, .28]) bx(k, 'foe2', x, .24, 0, .1, 1.55, 1.78, { bevel: .08 }); fanWell(k, -.5, 1.74, 0, .5, .16);
    for (const s of [F, B]) side(k, s, .86, () => { const d = s === F ? 1 : -1; louvre(k, -.5 * d, .5, .6, .72, { glow: 'sign' }); bx(k, 'foeMark', -.5 * d, 1.32, 0, .66, .14, .05); bx(k, 'foe2', -1.12 * d, .5, .0, .3, .7, .07); }); side(k, R, 1.5, () => { louvre(k, 0, .46, 1.2, .96); });
    // alternator: big ribbed drum
    k.cyl(.62, .62, 1.0, { m: 'foe2', axis: 'x', n: 14, at: [.84, .98, 0] }); for (const x of [.5, .72, .94, 1.16]) k.cyl(.69, .69, .09, { m: 'copper', axis: 'x', n: 14, at: [x, .98, 0] }); k.cyl(.5, .4, .16, { m: 'foe', axis: 'x', n: 12, at: [1.42, .98, 0] }); bx(k, 'foeDark', .84, .2, 0, .9, .3, .9); k.cyl(.44, .44, .05, { m: 'energy', axis: 'x', n: 14, at: [.36, .98, 0] });
    bx(k, 'foe', .92, 1.5, 0, .56, .3, .5, { bevel: .05 }); for (const z of [-.14, .14]) insul(k, .92, 1.78, z, .34, .09); hazard(k, .92, 1.66, .26, .5, .14);
    bx(k, 'foe', 1.2, .12, 1.0, .62, 1.05, .34, { bevel: .04 }); bx(k, 'gun', 1.2, .72, 1.18, .46, .28, .04); bx(k, 'lampGreen', 1.08, .82, 1.2, .1, .08, .04); bx(k, 'lampWarm', 1.26, .82, 1.2, .16, .08, .04); k.box(.07, .6, .07, { m: 'steel', at: [1.2, 1.4, .98] }); flood(k, 1.2, 1.76, 1.08, { s: .85 });
    pipe(k, [[.95, 2.1, -.14], [1.3, 1.9, -.6], [1.45, 1.0, -.95], [1.45, .3, -1.0]], .05, 'gun', { collars: false }); pipe(k, [[.92, 2.1, .14], [1.3, 1.7, .6], [1.25, 1.1, .9]], .05, 'gun', { collars: false }); k.cyl(.3, .3, .34, { m: 'wood', axis: 'x', n: 12, at: [-1.2, .44, 1.05] }); for (const s of [-1, 1]) k.cyl(.36, .36, .05, { m: 'rust', axis: 'x', n: 12, at: [-1.2 + s * .19, .48, 1.05] });
    k.cyl(.26, .26, 1.0, { m: 'rust', axis: 'x', n: 12, at: [-.5, .5, -1.02] }); pipe(k, [[-.1, .7, -1.02], [.1, .9, -.9], [.1, 1.1, -.8]], .06, 'copper', { collars: false });
    k.part('stack', { pivot: [-1.2, 1.7, -.5], breakAt: .5 }); cy(k, 'foe2', -1.2, 1.7, -.5, .24, .2, .2); cy(k, 'heat', -1.2, 1.88, -.5, .15, .15, .74); cy(k, 'gun', -1.2, 2.1, -.5, .2, .2, .3); cy(k, 'foeMark', -1.2, 2.56, -.5, .18, .2, .16, { cap: 'gun' }); k.mount('smoke', [-1.2, 2.76, -.5], [0, 1, 0]);
    k.part('fan', { pivot: [-.5, 1.96, 0] }); fanBlades(k, -.5, 1.96, 0, .5, 6);
    return { anim(e, P, t) { const r = run(e, t); P.fan.ry = r * 9; P.stack.x = pw(e) > .3 ? Math.sin(r * 60) * .006 : 0; } };
  },

  substation(k, v) {
    k.tess *= 3;
    bx(k, 'concreteDark', 0, 0, 0, 4, .12, 3.4, { bevel: .04 }); bx(k, 'concrete2', 0, .1, .1, 3.5, .05, 2.8);
    transformer(k, -1.05, .14, .72, 0, 1); transformer(k, .55, .14, .72, 0, 1); bx(k, 'foe', 1.62, .12, .8, .5, 1.1, .9, { bevel: .05 }); bx(k, 'foe2', 1.62, 1.2, .8, .58, .08, 1.0); side(k, L, 1.87, () => { door(k, -.8, .14, { w: .26, h: .5, dark: 1 }); }); bx(k, 'lampWarm', 1.62, .9, 1.27, .26, .1, .05); bx(k, 'foeMark', 1.62, .4, 1.26, .4, .2, .04);
    // busbar portals behind the transformers
    for (const x of [-1.8, 0, 1.8]) { k.truss([x, .1, -.95], [x, 2.4, -.95], .26, { t: .065, step: 1.15, m: 'steel' }); bx(k, 'concrete', x, .1, -.95, .46, .16, .46, { bevel: .03 }); } k.truss([-1.9, 2.38, -.95], [1.9, 2.38, -.95], .24, { t: .065, step: .8, m: 'steel' });
    for (let i = 0; i < 3; i++) { const z = -1.4 + i * .42; k.bar([-1.85, 1.62 + (i === 1 ? .1 : 0), z], [1.85, 1.62 + (i === 1 ? .1 : 0), z], .05, { m: 'copper' }); for (const x of [-.9, .9]) { insul(k, x - .28 + i * .28, i === 1 ? 1.74 : 1.66, i === 1 ? -.95 : z, .5, .1, i === 1 ? 'tile' : 'tile'); } }
    for (const x of [-1.05, .55]) for (let i = 0; i < 3; i++) pipe(k, [[x - .28 + i * .28, 1.4, .84], [x - .28 + i * .28, 1.62, .3], [x - .28 + i * .28, 1.66, -1.4 + i * .42]], .03, 'gun', { collars: false, n: 5 });
    for (let i = 0; i < 3; i++) { bx(k, 'steel', -.7 + i * .7, .12, -1.2, .12, .7, .12); insul(k, -.7 + i * .7, .8, -1.2, .4, .1); bx(k, 'foe2', -.7 + i * .7, .4, -1.05, .26, .3, .16); }
    for (const s of [[[-1.94, 1.62], [-.5, 1.62]], [[.5, 1.62], [1.94, 1.62]], [[-1.94, -1.62], [1.94, -1.62]], [[-1.94, -1.62], [-1.94, 1.62]], [[1.94, -1.62], [1.94, .2]]]) { const [a, b] = s; rail(k, [[a[0], .1, a[1]], [b[0], .1, b[1]]], .52, 'darksteel'); } hazard(k, 0, .4, 1.62, .8, .16); hazard(k, -1.2, .4, 1.66, .4, .24);
    k.box(.07, 1.8, .07, { m: 'steel', at: [0, 1.0, 1.5] }); flood(k, 0, 1.96, 1.58, { s: .85 });
  },

  fueltank(k, v) {
    k.tess *= 1.6;
    oct(k, 'concreteDark', 0, 0, 0, 1.5, 1.48, .14); oct(k, 'concrete2', 0, .12, 0, 1.38, 1.36, .12); const S = 'plaster', D = 'plaster';
    cy(k, S, 0, .2, 0, 1.24, 1.24, 1.86, { n: 20 }); for (const y of [.24, .82, 1.4, 1.98]) cy(k, 'foe2', 0, y, 0, 1.28, 1.28, .07, { n: 20 }); cy(k, 'foeMark', 0, 1.52, 0, 1.262, 1.262, .3, { n: 20 });
    k.at([0, 2.05, 0], () => k.ball(1.24, { m: D, n: 20, half: true, scale: [1, .46, 1] })); for (let i = 0; i < 8; i++) side(k, i * PI / 4 + .2, 0, () => { for (const [a, b] of [[[2.1, 1.22], [2.4, .98]], [[2.4, .98], [2.6, .5]]]) k.bar([0, a[0], a[1]], [0, b[0], b[1]], .06, { m: 'foe2' }); }); cy(k, 'foe2', 0, 2.58, 0, .3, .26, .1, { n: 10 }); cy(k, 'foeMark', 0, 2.66, 0, .13, .1, .12, { n: 8 }); bx(k, 'steel', .5, 2.48, .3, .22, .16, .22);
    for (let i = 0; i < 16; i++) if (i % 8 !== 1) side(k, i / 16 * TAU, 1.25, () => hazard(k, 0, 1.12, .03, .5, .2, { pitch: .25 })); // warning band
    for (const a of [F, L, B, R]) side(k, a + .1, 1.27, () => { k.box(.44, .44, .04, { m: 'hazard', at: [.0, .6, .03], rot: [0, 0, PI / 4] }); k.box(.3, .3, .04, { m: 'foeMark', at: [0, .6, .05], rot: [0, 0, PI / 4] }); });
    side(k, .39, 1.27, () => { ladder(k, 0, .15, 2.2, .12); k.box(.5, .05, .34, { m: 'steel', at: [0, 2.12, .1] }); }); const RR = 1.2; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + .1, b = (i + 1) / 12 * TAU + .1, p = (q, y) => [Math.sin(q) * RR, y, Math.cos(q) * RR]; k.bar(p(a, 2.38), p(b, 2.38), .045, { m: 'steel' }); k.bar(p(a, 2.1), p(a, 2.38), .045, { m: 'steel' }); }
    pipe(k, [[.2, 2.68, .0], [.9, 2.72, -.5], [1.12, 2.3, -.72], [1.2, .3, -.8]], .07, 'steel', { collars: false }); pipe(k, [[1.1, .42, .1], [1.42, .42, .1], [1.42, .42, .8], [1.2, .3, 1.2]], .09, 'steel', { collars: false }); bx(k, 'foe2', 1.2, .12, 1.1, .4, .42, .4, { bevel: .04 }); k.cyl(.13, .13, .05, { m: 'foeMark', axis: 'x', n: 8, at: [1.46, .56, .42] }); cy(k, 'gun', 1.42, .36, .42, .06, .06, .2, { n: 6 });
  },

  hangar(k, v) {
    k.tess *= 2.4;
    const O = [[-3.95, .05], [-3.95, 1.75], [-3.1, 3.05], [-1.45, 3.7], [1.45, 3.7], [3.1, 3.05], [3.95, 1.75], [3.95, .05]], q = (m, d) => O.map(([x, y]) => [x * m, y > 1 ? y - d : y]), I0 = q(.95, .16), P0 = q(1.012, -.05);
    bx(k, 'concreteDark', 0, 0, 0, 9, .1, 7.9, { bevel: .03 }); bx(k, 'concrete2', 0, .08, .2, 7.4, .05, 7.0); // slab and floor
    k.prism([...O, ...[...I0].reverse()], -3.6, 3.3, { m: 'foe', axis: 'z' }); k.prism(P0, -3.86, -3.58, { m: 'concrete', axis: 'z' }); // vault, open inside; back wall
    k.prism([[-3.95, .05], [-3.99, 1.8], [-3.14, 3.12], [-1.47, 3.78], [1.47, 3.78], [3.14, 3.12], [3.99, 1.8], [3.95, .05], [2.3, .05], [2.3, 2.42], [-2.3, 2.42], [-2.3, .05]], 3.28, 3.66, { m: 'concrete', axis: 'z' }); // front wall with the gate
    for (let j = 0; j < 7; j++) { const z = -3.1 + j * 1.0; for (let i = 0; i < 7; i++) k.bar([P0[i][0] * 1.004, P0[i][1] + (i > 0 ? .02 : 0), z], [P0[i + 1][0] * 1.004, P0[i + 1][1] + (i < 6 ? .02 : 0), z], .14, { m: 'foe' }); } // ribs
    bx(k, 'foe2', 0, 3.7, -.2, .9, .2, 5.6, { bevel: .05 }); for (let i = 0; i < 5; i++) { bx(k, 'gun', 0, 3.88, -2.4 + i * 1.1, .6, .06, .7); bx(k, 'steel', 0, 3.92, -2.4 + i * 1.1, .7, .05, .14); } // ridge vent
    // cladding: number, red band, skylights
    const slope = (z, fn, s = 1) => k.at([s * 2.33, 3.46, z], [0, 0, -s * .376], fn); slope(1.4, () => { k.box(1.35, .05, .86, { m: 'foeMark', at: [0, .01, 0] }); num(k, (2 + v) + '1', 0, .05, 0, .7, { rot: FLOOR }); }); for (const z of [-1.6, -.6]) for (const s of [1, -1]) slope(z, () => { k.box(1.0, .06, .5, { m: 'foe', at: [0, .02, 0] }); k.box(.8, .05, .3, { m: 'windowCold', at: [0, .05, 0] }); }, s); slope(1.4, () => k.box(1.35, .05, .86, { m: 'foeMark', at: [0, .01, 0] }), -1);
    // gate surround
    bx(k, 'concrete2', 0, 2.5, 3.72, 5.4, .3, .24, { bevel: .04 }); bx(k, 'darksteel', 0, 2.46, 3.86, 8.7, .1, .2); hazard(k, 0, 2.65, 3.86, 5.2, .2); bx(k, 'foeDark', 0, 2.86, 3.655, 1.2, .72, .05); num(k, (2 + v) + '1', 0, 3.22, 3.715, .56); for (const s of [-1, 1]) { bx(k, 'foeMark', s * 1.3, 3.02, 3.66, .9, .34, .05); bx(k, 'concrete2', s * 2.46, .05, 3.62, .22, 2.4, .1); k.bar([s * 3, 3.0, 3.6], [s * 3, 3.16, 3.94], .07, { m: 'steel' }); flood(k, s * 3, 3.14, 3.98, { s: 1.05 }); bx(k, 'lampRed', s * 2.0, 2.84, 3.8, .12, .12, .1); }
    // offices and plant along the flanks
    for (const s of [1, -1]) { k.at([0, 0, 0], [0, s > 0 ? 0 : PI, 0], () => { bx(k, 'concrete', 4.16, .08, -.5, .62, 1.16, 4.6); k.prism([[3.85, 1.2], [3.85, 1.52], [4.5, 1.3], [4.5, 1.2]], -2.86, 1.86, { m: 'roof', axis: 'z' }); }); }
    side(k, L, 4.47, () => { door(k, -.9, .12); win(k, .4, .7, 4, .34, .24, .22); win(k, 1.95, .7, 2, .34, .24, .22); bx(k, 'foeMark', .7, .3, 0, 2.6, .16, .05); }); side(k, R, 4.47, () => { win(k, -1.6, .7, 3, .34, .24, .22); louvre(k, .2, .3, .8, .7); door(k, 1.3, .12, { m: 'foe2' }); }); bx(k, 'foe', 4.12, .1, -3.3, .6, .8, .7, { bevel: .05 }); pipe(k, [[4.2, .9, -3.3], [4.2, 1.5, -3.3], [3.7, 2.2, -3.3]], .09, 'steel', { collars: false }); aircon(k, 4.14, .08, 2.6, 1, L);
    side(k, B, 3.86, () => { door(k, -2.6, .1); win(k, 0, 2.5, 6, .5, .36, .3); louvre(k, 1.4, .3, 1.3, .9); louvre(k, 2.9, .3, .9, .7); bx(k, 'foeMark', 0, 1.6, 0, 7.4, .2, .05); ladder(k, -3.4, .1, 2.6); });
    // lit interior
    for (const s of [-1, 1]) { bx(k, 'lampWarm', s * 2.55, .12, .9, .07, .05, 4.6); bx(k, 'foe2', s * 3.2, .1, 1.6, .5, .7, 1.4); bx(k, 'lampWarm', s * 2.96, .6, 1.6, .05, .1, 1.1); for (const z of [2.6, .9]) bx(k, 'lampWarm', s * 1.5, 3.3, z, .9, .06, .14); } bx(k, 'hazard', -.8, .115, 1.4, .08, .03, 4.0); drum(k, 1.9, .12, 2.5); drum(k, 1.95, .12, 2.15, 'ochre'); crate(k, -2.1, .12, .5, .5, .34, .7);
    k.at([-.8, .13, 2.5], () => jet(k)); k.mount('bay', [0, .6, 3], [0, 0, 1]);
    const leaf = s => { bx(k, 'foe', s * 1.155, .06, 3.8, 2.27, 2.38, .12, { bevel: .03 }); for (let i = 0; i < 4; i++) bx(k, 'foe2', s * (.3 + i * .57), .1, 3.88, .1, 2.3, .07); for (const y of [.5, 1.72]) bx(k, 'foe2', s * 1.155, y, 3.88, 2.2, .12, .06); hazard(k, s * 1.155, .24, 3.89, 2.1, .2); bx(k, 'foeMark', s * 1.155, 1.0, 3.875, 2.2, .3, .05); k.windows([s * 1.155, 1.98, 3.87], '+z', 3, .57, .3, .16); };
    k.part('door', { pivot: [1.15, .06, 3.8] }); leaf(1); k.part('doorR', { pivot: [-1.15, .06, 3.8] }); leaf(-1);
    k.part('roofP', { pivot: [-.7, 3.75, 2.2], breakAt: .45 }); bx(k, 'foe', -.95, 3.7, .6, .9, .12, 1.9, { bevel: .03 }); bx(k, 'foe', .95, 3.7, .6, .9, .12, 1.9, { bevel: .03 });
    return { anim(e, P) { const o = ease(Math.min(1, e.open || 0)); P.door.x = o * 2.08; P.doorR.x = -o * 2.08; } };
  },

  watchtower(k, v) {
    k.tess *= 1.6;
    for (const x of [-.52, .52]) for (const z of [-.52, .52]) bx(k, 'concrete', x, 0, z, .34, .16, .34, { bevel: .03 }); k.truss([0, .1, 0], [0, 3.42, 0], 1.08, { w2: .84, step: 1.1, t: .1, m: 'foe2' }); side(k, L, .5, () => ladder(k, .1, .1, 3.5, .1)); bx(k, 'foe2', -.1, .1, -.1, .5, .6, .5, { bevel: .04 }); pipe(k, [[-.1, .6, -.1], [-.1, 3.4, -.1]], .05, 'gun', { collars: false });
    bx(k, 'darksteel', 0, 3.4, 0, 1.6, .1, 1.6); k.at([0, 3.5, 0], () => rail(k, [[-.76, 0, .76], [.76, 0, .76], [.76, 0, -.76], [-.76, 0, -.76], [-.76, 0, .76]], .32));
    k.part('cabin', { pivot: [0, 3.5, 0], breakAt: .6 }); bx(k, 'foe', 0, 3.48, 0, 1.06, .5, 1.06, { bevel: .04 }); bx(k, 'foeMark', 0, 3.6, 0, 1.1, .14, 1.1); bx(k, 'gun', 0, 3.96, 0, .98, .4, .98); for (const s of ['+z', '-z', '+x', '-x']) { const a = { '+z': F, '-z': B, '+x': L, '-x': R }[s]; side(k, a, .5, () => k.windows([0, 4.17, 0], '+z', 2, .46, .4, .28)); } for (const x of [-.5, .5]) for (const z of [-.5, .5]) bx(k, 'foe', x, 3.9, z, .12, .5, .12);
    bx(k, 'foe2', 0, 4.4, 0, 1.26, .08, 1.26); bx(k, 'foe', 0, 4.47, 0, 1.2, .24, 1.2, { top: [.4, .4] }); bx(k, 'gun', 0, 4.7, 0, .4, .1, .4); whip(k, -.3, 4.56, -.3, .44); bx(k, 'lampRed', .1, 4.8, .1, .1, .1, .1); k.bar([.62, 3.8, .62], [.66, 3.98, .7], .08, { m: 'steel' }); flood(k, .66, 4.0, .72, { s: .8, yaw: .4 });
  },

  depot(k, v) {
    k.tess *= 2;
    bx(k, 'concreteDark', 0, 0, 0, 5, .12, 3.6, { bevel: .04 }); // magazine: earth-backed concrete box with three armoured doors, loading yard in front with bays between blast walls
    bx(k, 'concrete', 0, .1, -1.05, 4.8, 1.6, 1.4, { top: [.98, .94] }); roof(k, 0, 1.76, -1.05, 4.8, 1.36, { nx: 4, nz: 1, h: .14 });
    side(k, F, -.33, () => { for (const x of [-1.6, 0, 1.6]) { bx(k, 'concrete2', x, .1, 0, 1.16, 1.24, .12); bx(k, 'gun', x, .12, .05, .92, 1.0, .06); bx(k, x ? 'foe' : 'foeMark', x, .14, .08, .84, .94, .07); for (const y of [.36, .78]) bx(k, 'foe2', x, y, .13, .8, .08, .05); hazard(k, x, 1.24, .08, 1.0, .14); bx(k, 'lampWarm', x, 1.42, .06, .3, .07, .12); } });
    for (const x of [-2.4, -.8, .8, 2.4]) { k.prism([[-.42, .1], [1.62, .1], [1.62, .72], [1.3, .95], [-.42, 1.1]], x - .1, x + .1, { m: 'concrete2', axis: 'x' }); bx(k, 'hazard', x, .3, 1.62, .22, .34, .04); }
    side(k, R, 2.38, () => { louvre(k, -1.05, .7, .7, .4); num(k, '5' + v, -1.05, 1.36, .03, .34); }); side(k, L, 2.38, () => { door(k, 1.05, .12); k.box(.42, .42, .04, { m: 'hazard', at: [1.05, 1.24, .03], rot: [0, 0, PI / 4] }); k.box(.28, .28, .04, { m: 'foeMark', at: [1.05, 1.24, .05], rot: [0, 0, PI / 4] }); }); side(k, B, 1.74, () => { for (const x of [-1.6, 0, 1.6]) louvre(k, x, .6, .8, .4); bx(k, 'foeMark', 0, 1.2, -.02, 4.6, .18, .05); });
    tarp(k, -1.6, .55, 1.0, .62, .8, .05, 'canvas', .12); crate(k, -1.8, .12, 1.38, .5, .3, .36, 'green'); crate(k, -1.25, .12, 1.36, .42, .24, .36, 'green', .1); tarp(k, 1.6, .5, .95, .8, .7, -.04, 'green', .12);
    k.at([1.55, .12, 1.3], () => { bx(k, 'wood', 0, 0, 0, 1.2, .08, .5); for (let i = 0; i < 3; i++) { k.cyl(.08, .08, .86, { m: 'stripe', axis: 'x', n: 8, at: [.04, .17, -.16 + i * .16] }); k.cyl(.08, .01, .2, { m: 'foeMark', axis: 'x', n: 8, at: [.56, .17, -.16 + i * .16] }); } k.cyl(.08, .08, .86, { m: 'stripe', axis: 'x', n: 8, at: [.04, .31, 0] }); k.cyl(.08, .01, .2, { m: 'foeMark', axis: 'x', n: 8, at: [.56, .31, 0] }); });
    crate(k, -.25, .12, .4, .7, .36, .5, 'green'); crate(k, -.25, .48, .4, .6, .3, .44, 'green', .15); crate(k, .42, .12, .3, .4, .4, .4, 'foe2'); drum(k, .5, .12, 1.0); drum(k, .5, .12, 1.36); hazard(k, -.1, .13, 1.5, 1.1, .16, { rot: FLOOR });
    aircon(k, 1.9, 1.76, -1.05, .9); mushroom(k, -2, 1.76, -1.2, .15, .28); mushroom(k, -1.6, 1.76, -1.2, .15, .28); hatch(k, 1.1, 1.76, -1.05, .5); whip(k, 2.1, 1.76, -1.5, .62); num(k, 'A' + (5 + v), -.1, 1.785, -1.05, .7, { rot: FLOOR });
    k.bar([0, 1.75, -.5], [0, 2.02, -.2], .09, { m: 'steel' }); flood(k, 0, 2.05, -.12, { s: .95 });
    k.part('roofP', { pivot: [-1.0, 1.8, -1.0], breakAt: .5 }); bx(k, 'foe', -1.2, 1.76, -1.05, .9, .12, 1.0, { bevel: .03 }); hatch(k, -1.2, 1.86, -1.05, .5);
  },

  barracks(k, v) {
    k.tess *= 2;
    bx(k, 'concreteDark', 0, 0, 0, 6, .12, 2.8, { bevel: .04 }); bx(k, 'concrete2', 0, .1, 0, 5.7, .24, 2.2); bx(k, 'plaster', 0, .32, 0, 5.6, .86, 2.1); for (let i = 0; i < 6; i++) bx(k, 'concrete2', -2.76 + i * 1.104, .1, 0, .14, 1.08, 2.24);
    k.prism([[-1.32, 1.1], [-1.32, 1.2], [-.12, 1.76], [.12, 1.76], [1.32, 1.2], [1.32, 1.1]], -2.95, 2.95, { m: 'green', axis: 'x' }); k.prism([[-1.06, 1.12], [0, 1.68], [1.06, 1.12]], -2.86, 2.86, { m: 'plaster', axis: 'x' }); for (let i = 0; i < 13; i++) { const x = -2.85 + i * .475; for (const s of [-1, 1]) k.bar([x, 1.21, s * 1.33], [x, 1.77, s * .12], .06, { m: 'leafDark' }); } bx(k, 'leafDark', 0, 1.72, 0, 5.9, .08, .3);
    for (const s of [F, B]) side(k, s, 1.05, () => { for (const x of [-2.21, -1.1, 1.1, 2.21]) win(k, x, .62, 2, .34, .26, .26, { hood: 'foe2' }); door(k, 0, .22, { w: .34 }); bx(k, 'concrete2', 0, .0, .24, .8, .14, .3); }); for (const s of [L, R]) side(k, s, 2.8, () => { door(k, .3, .22, { m: 'foe2' }); win(k, -.45, .62, 2, .34, .24, .24); num(k, s === L ? '1' + (2 + v) : '1' + (2 + v), -.05, 1.32, .02, .28); stairs(k, .3 - .2, 0, .12, .3, 2, .1, .16); });
    k.at([-1.75, 1.5, .62], [.436, 0, 0], () => { k.box(.7, .06, .5, { m: 'gun' }); k.box(.56, .05, .36, { m: 'window', at: [0, .02, 0] }); }); k.at([1.75, 1.5, .62], [.436, 0, 0], () => { k.box(.9, .05, .8, { m: 'foeMark' }); num(k, 'H' + (1 + v), 0, .05, 0, .5, { rot: FLOOR }); });
    for (const x of [-.75, 2.3]) { bx(k, 'brick', x, 1.4, -.5, .26, .56, .26); bx(k, 'concreteDark', x, 1.94, -.5, .32, .06, .32); } k.mount('smoke', [-.75, 2.02, -.5], [0, 1, 0]); mushroom(k, .6, 1.44, .55, .12, .3); aircon(k, 1.66, .12, 1.22, .6); pipe(k, [[-2.8, 1.0, 1.12], [-2.8, .15, 1.12]], .04, 'gun', { collars: false }); cy(k, 'foe2', -.8, .1, 1.2, .14, .14, .36, { n: 8 }); crate(k, .75, .12, 1.22, .4, .26, .26, 'green');
  },

  // ================================================================ ground works and defences
  pad(k, v) {
    const c = (r, q) => [[-r, -q], [-q, -r], [q, -r], [r, -q], [r, q], [q, r], [-q, r], [-r, q]]; k.prism(c(3, 2.74), 0, .16, { m: 'concrete2', bevel: .05 }); k.prism(c(2.72, 2.3), .1, .2, { m: 'asphalt' });
    for (const [x, z, w, d] of [[-.72, 0, .34, 2], [.72, 0, .34, 2], [0, 0, 1.12, .34]]) bx(k, 'stripe', x, .19, z, w, .03, d); k.at([0, .205, 0], () => ring(k, 1.95, 24, .16, .03, i => i % 6 === 0 ? 'foeMark' : 'stripe'));
    for (const a of [F, L, B, R]) side(k, a, 0, () => { hazard(k, 0, .2, 2.5, 2.6, .2, { rot: FLOOR }); bx(k, 'concreteDark', -1.3, .155, 2.86, .06, .03, .26); bx(k, 'concreteDark', 1.3, .155, 2.86, .06, .03, .26); }); for (let i = 0; i < 4; i++) side(k, PI / 4 + i * L, 3.3, () => { bx(k, 'gun', 0, .14, 0, .22, .1, .22); bx(k, 'lampGreen', 0, .22, 0, .14, .08, .14); });
    bx(k, 'gun', -2.86, .0, 2.8, .2, .3, .2); bx(k, 'lampGreen', -2.86, .28, 2.8, .13, .1, .13); bx(k, 'gun', 2.8, .0, -2.86, .2, .3, .2); bx(k, 'lampGreen', 2.8, .28, -2.86, .13, .1, .13); num(k, '0' + (1 + v), 0, .205, 1.55, .42, { rot: FLOOR });
  },

  resupply(k, v) {
    const c = (r, q) => [[-r, -q], [-q, -r], [q, -r], [r, -q], [r, q], [q, r], [-q, r], [-r, q]]; k.prism(c(3.5, 2.7), 0, .16, { m: 'hero2', bevel: .05 }); k.prism(c(3.22, 2.5), .1, .21, { m: 'hero' }); k.prism(c(2.0, 1.2), .15, .25, { m: 'hero2' }); k.prism(c(1.82, 1.08), .2, .27, { m: 'heroDark' });
    for (const a of [F, L, B, R]) side(k, a, 0, () => { for (let i = 0; i < 2; i++) { const z = 2.9 - i * .38; k.prism([[-.62, z], [0, z - .42], [.62, z], [.62, z - .2], [0, z - .62], [-.62, z - .2]], .2, .235, { m: 'heroMark' }); } bx(k, 'heroDark', -1.4, .195, 2.6, .06, .03, 1.1); bx(k, 'heroDark', 1.4, .195, 2.6, .06, .03, 1.1); bx(k, 'lampGreen', 0, .25, 1.6, 1.0, .045, .09); });
    for (const [x, z] of [[-.3, 0], [.3, 0]]) bx(k, 'white', x, .26, z, .16, .03, 1.0); bx(k, 'white', 0, .262, 0, .46, .03, .16); // H
    for (const [x, z] of [[-3, 3], [3, 3], [3, -3]]) { k.at([x * .93, 0, z * .93], [0, Math.atan2(x, z), 0], () => { bx(k, 'hero2', 0, .1, 0, .5, .34, .34, { top: [.8, .7] }); bx(k, 'lampGreen', 0, .42, 0, .3, .1, .16); }); }
    for (const [x, z] of [[1.15, -1.15], [-1.15, 1.15], [1.15, 1.15], [-1.15, -1.15]]) bx(k, 'lampGreen', x * 1.24, .22, z * 1.24, .15, .05, .15);
    // supply canisters in racks along the two rear edges
    const can = (x, y, z, m = 'hero') => { k.cyl(.15, .15, .62, { m, axis: 'z', n: 8, at: [x, y, z] }); k.cyl(.165, .165, .09, { m: 'heroMark', axis: 'z', n: 8, at: [x, y, z + .12] }); k.cyl(.12, .12, .72, { m: 'heroDark', axis: 'z', n: 8, at: [x, y, z] }); }; k.at([-.55, 0, -3.05], () => { bx(k, 'hero2', 0, .18, 0, 1.9, .12, .66); for (const x of [-.92, 0, .92]) bx(k, 'heroDark', x, .2, 0, .07, .66, .6); for (let i = 0; i < 5; i++) can(-.72 + i * .36, .46, 0, i === 2 ? 'hero2' : 'hero'); for (let i = 0; i < 4; i++) can(-.54 + i * .36, .74, 0); });
    k.at([-3.05, 0, -.4], () => { bx(k, 'hero', 0, .18, 0, .62, .5, 1.7, { bevel: .05 }); bx(k, 'hero2', 0, .66, 0, .5, .12, 1.5); bx(k, 'heroMark', .3, .34, .3, .05, .2, .5); bx(k, 'lampGreen', .32, .5, -.4, .04, .09, .4); for (const z of [-.5, 0, .5]) cy(k, 'heroDark', 0, .76, z, .15, .15, .06, { n: 8 }); });
    // arm pedestal
    oct(k, 'hero2', -2.85, .16, -2.85, .58, .5, .5); oct(k, 'hero', -2.85, .64, -2.85, .42, .32, .9); oct(k, 'heroMark', -2.85, 1.0, -2.85, .4, .38, .14); oct(k, 'heroDark', -2.85, 1.5, -2.85, .38, .38, .1); k.at([-2.85, 0, -2.85], () => side(k, PI / 4, .44, () => { bx(k, 'lampGreen', 0, .74, 0, .2, .1, .06); }));
    k.part('arm', { pivot: [-2.85, 1.6, -2.85] }); k.at([-2.85, 1.6, -2.85], [0, PI / 4, 0], () => { cy(k, 'hero2', 0, 0, 0, .36, .32, .24, { n: 12 }); for (const s of [-1, 1]) k.prism([[-.26, .16], [.24, .16], [.16, .72], [-.14, .72]], s * .2 - .05, s * .2 + .05, { m: 'hero', axis: 'x' }); k.cyl(.15, .15, .54, { m: 'heroMark', axis: 'x', n: 10, at: [0, .58, 0] }); bx(k, 'heroDark', 0, .2, -.34, .4, .34, .3, { bevel: .04 }); k.bar([0, .58, 0], [0, .86, 1.5], .24, { m: 'hero', h: .26, bevel: .05 }); k.bar([0, .8, .25], [0, 1.0, 1.25], .08, { m: 'heroDark' }); k.cyl(.17, .17, .42, { m: 'hero2', axis: 'x', n: 10, at: [0, .86, 1.5] }); flood(k, 0, .92, .16, { s: .8 }); });
    k.part('arm2', { parent: 'arm', pivot: [-2.85 + 1.5 * Math.SQRT1_2, 2.46, -2.85 + 1.5 * Math.SQRT1_2] }); k.at([-2.85, 1.6, -2.85], [0, PI / 4, 0], () => { k.bar([0, .86, 1.5], [0, .34, 2.5], .17, { m: 'hero', h: .19, bevel: .04 }); k.bar([0, .74, 1.9], [0, .56, 2.25], .24, { m: 'heroMark', h: .1 }); k.cyl(.12, .12, .3, { m: 'hero2', axis: 'x', n: 8, at: [0, .34, 2.5] }); bx(k, 'heroDark', 0, .06, 2.5, .34, .2, .26, { bevel: .03 }); for (const s of [-1, 1]) k.bar([s * .16, .1, 2.5], [s * .2, -.24, 2.5], .07, { m: 'heroMark' }); k.cyl(.14, .14, .56, { m: 'hero', axis: 'z', n: 8, at: [0, -.16, 2.5] }); k.cyl(.155, .155, .1, { m: 'heroMark', axis: 'z', n: 8, at: [0, -.16, 2.5] }); k.mount('tip', [0, -.3, 2.5], [0, -1, 0]); });
    return { anim(e, P, t) { const o = ease(Math.min(1, e.open || 0)), idle = Math.sin(run(e, t) * .5) * .12; P.arm.ry = (1 - o) * .62 + idle * (1 - o); } };
  },

  bunkerdoor(k, v) {
    // rock shoulder the portal is cut into
    const r = (z, s, dy, j) => [[3.5, -.2], [3.42, 1.5], [2.85, 3.1], [1.5, 4.0], [-.4, 4.2], [-1.9, 3.85], [-3.0, 2.9], [-3.45, 1.3], [-3.5, -.2]].map(([x, y], i) => [x * s + Math.sin(i * 2.4 + j) * .14, y <= 0 ? y : Math.max(.2, y * dy + Math.cos(i * 3.1 + j * 2) * .16), z + (y <= 0 ? 0 : Math.sin(i * 1.7 + j) * .1)]);
    k.loft([r(-1.95, .74, .5, 0), r(-1.3, .92, .84, 1), r(-.55, .97, .97, 2)], { m: 'rock' }); for (const [x, y, z, w, h, d, a] of [[-3.0, 0, 1.2, 1.0, 1.7, 1.4, .3], [3.0, 0, 1.15, 1.0, 1.3, 1.5, -.4], [-2.7, 0, -1.3, 1.5, 1.6, 1.2, .6], [2.6, 0, -1.3, 1.6, 2.1, 1.2, -.5], [-3.0, 0, .1, .95, 2.9, 1.7, .12], [3.0, 0, .1, .95, 3.1, 1.7, -.1], [-1.5, 3.4, -.5, 1.8, .75, 1.1, .2], [1.1, 3.4, -.4, 2.1, .85, 1.2, -.25]]) k.at([x, y - .1, z], [0, a, 0], () => bx(k, 'rock2', 0, 0, 0, w, h, d, { bevel: .2, top: [.66, .62] }));
    // concrete portal
    for (const s of [-1, 1]) { k.prism([[-.7, 0], [2.0, 0], [2.0, .7], [1.72, 3.0], [-.7, 3.3]], s * 2.35 - .36, s * 2.35 + .36, { m: 'concrete', axis: 'x' }); hazard(k, s * 2.35, .42, 2.01, .66, .3); k.at([s * 2.35, 1.7, 1.9], [-.12, 0, 0], () => { k.box(.4, 1.1, .1, { m: 'foe2' }); k.box(.16, .8, .06, { m: 'foeMark', at: [0, 0, .05] }); }); }
    k.prism([[-.72, 2.66], [1.86, 2.66], [1.9, 2.86], [1.6, 3.62], [-.72, 3.74]], -2.75, 2.75, { m: 'concrete2', axis: 'x' }); k.at([0, 3.2, 1.78], [-.375, 0, 0], () => { hazard(k, 0, -.24, .03, 3.7, .2); num(k, '0' + (9 - v), 0, .12, .03, .4); k.box(1.2, .3, .05, { m: 'foeMark', at: [-1.35, .12, .01] }); k.box(1.2, .3, .05, { m: 'foeMark', at: [1.35, .12, .01] }); });
    bx(k, 'concreteDark', 0, 0, .65, 4.0, .1, 2.6); bx(k, 'gun', 0, 0, -.55, 4.0, 2.7, .1); for (const s of [-1, 1]) { bx(k, 'darksteel', s * 1.94, .08, .4, .12, 2.6, 1.8); for (const z of [-.2, .5]) bx(k, 'lampWarm', s * 1.86, .5, z, .05, 1.5, .1); bx(k, 'lampWarm', s * 1.5, .09, .7, .06, .04, 2.2); } for (const x of [-1.2, 0, 1.2]) bx(k, 'lampWarm', x, 1.9, -.48, .7, .1, .08); bx(k, 'foe2', 0, .1, -.5, 2.6, 1.6, .06); bx(k, 'foeMark', 0, 1.1, -.46, 2.4, .14, .05); drum(k, 1.2, .1, -.1); crate(k, -1.15, .1, -.1, .6, .4, .5);
    for (const s of [-1, 1]) { k.bar([s * 2.6, 3.3, 1.5], [s * 2.6, 3.5, 2.0], .09, { m: 'steel' }); flood(k, s * 2.6, 3.42, 2.06, { s: 1.05 }); bx(k, 'lampRed', s * 1.75, 3.66, 1.42, .14, .14, .14); } bx(k, 'foe2', -1.0, 3.7, .9, .7, .34, .5, { bevel: .05 }); mushroom(k, .3, 3.68, .8, .15, .3); mushroom(k, .75, 3.68, .8, .15, .3); whip(k, 1.4, 3.6, .7, .6); hatch(k, -1.9, 3.64, .9, .45);
    k.part('door', { pivot: [0, .06, 1.15] }); bx(k, 'foe', 0, .08, 1.12, 3.86, 1.32, .34, { bevel: .06 }); for (const x of [-1.5, -.75, 0, .75, 1.5]) bx(k, 'foe2', x, .14, 1.3, .2, 1.16, .12, { bevel: .03 }); hazard(k, 0, 1.24, 1.31, 3.7, .2); bx(k, 'foe2', 0, .5, 1.29, 3.7, .14, .12);
    k.part('door2', { pivot: [0, 1.4, 1.15] }); bx(k, 'foe', 0, 1.42, 1.12, 3.86, 1.28, .34, { bevel: .06 }); for (const x of [-1.5, -.75, .75, 1.5]) bx(k, 'foe2', x, 1.5, 1.3, .2, 1.1, .12, { bevel: .03 }); bx(k, 'foeMark', 0, 1.74, 1.29, 1.1, .7, .06); num(k, '9', 0, 2.09, 1.33, .5); hazard(k, 0, 1.54, 1.31, 3.7, .18);
    k.mount('bay', [0, .6, 1.2], [0, 0, 1]);
    return { anim(e, P) { const o = ease(Math.min(1, e.open || 0)); P.door.y = -o * 1.38; P.door2.y = o * 1.0; P.door2.z = -o * .12; } };
  },

  barricade(k, v) {
    const J = [[-.25, 0], [-.25, .12], [-.13, .3], [-.09, .66], [.09, .66], [.13, .3], [.25, .12], [.25, 0]]; for (const s of [-1, 1]) { k.prism(J, s * .6 - .58, s * .6 + .58, { m: 'concrete', axis: 'x' }); for (const q of [F, B]) side(k, q, .118, () => { k.at([s * .6, .5, 0], [-.11, 0, 0], () => hazard(k, 0, 0, 0, 1.0, .18)); }); for (const u of [-.4, .4]) bx(k, 'steel', s * .6 + u, .64, 0, .16, .06, .06); bx(k, 'concreteDark', s * .6, .02, 0, .3, .08, .54); } bx(k, 'steel', 0, .1, 0, .06, .5, .12); bx(k, 'gun', 1.1, .64, 0, .12, .06, .12);
  },

  wall(k, v) {
    for (let i = 0; i < 4; i++) { const x = -2.25 + i * 1.5; k.prism([[-.25, 0], [-.25, .14], [-.12, .3], [-.09, 1.26], [.09, 1.26], [.12, .3], [.25, .14], [.25, 0]], x - .72, x + .72, { m: i % 2 ? 'concrete2' : 'concrete', axis: 'x' }); for (const u of [-.42, .42]) bx(k, 'steel', x + u, 1.24, 0, .14, .07, .07); for (const s of [F, B]) side(k, s, .11, () => { bx(k, 'concreteDark', x, .36, .0, 1.1, .62, .03); if (i === 1) num(k, '4' + (1 + v), x, .68, .03, .36); else if (i === 3) hazard(k, x, .68, .03, .9, .24); }); bx(k, 'concrete2', x, .98, 0, 1.46, .1, .27); }
    for (const x of [-1.5, 0, 1.5]) bx(k, 'darksteel', x, .1, 0, .1, 1.08, .16); bx(k, 'foeMark', 0, 1.09, 0, 5.9, .08, .235);
  },

  fieldpylon(k) {
    oct(k, 'concreteDark', 0, 0, 0, .9, .86, .16); oct(k, 'concrete', 0, .14, 0, .76, .6, .5); oct(k, 'foe', 0, .62, 0, .5, .4, .5); oct(k, 'foeDark', 0, 1.1, 0, .44, .44, .08); for (let i = 0; i < 4; i++) { side(k, PI / 4 + i * L, .56, () => { bx(k, 'foe2', 0, .14, 0, .24, .95, .36, { top: [1, .4], shift: [0, -.12] }); }); side(k, i * L, .72, () => hazard(k, 0, .3, .0, .5, .15)); }
    for (const s of [-1, 1]) { k.prism([[-.2, 1.1], [.2, 1.1], [.17, 4.6], [.07, 6.2], [-.07, 6.2], [-.17, 4.6]], s * .27 - .085, s * .27 + .085, { m: 'foe', axis: 'x' }); k.prism([[-.24, 1.15], [.24, 1.15], [.21, 3.2], [-.21, 3.2]], s * .36 - .05, s * .36 + .05, { m: 'foe2', axis: 'x' }); for (const y of [1.9, 5.0]) k.box(.22, .24, .5 - y * .035, { m: 'foeMark', at: [s * .28, y, 0] }); k.box(.03, 1.3, .08, { m: 'energy', at: [s * .365, 4.0, 0] }); k.box(.06, .16, .06, { m: 'lampRed', at: [s * .27, 6.27, 0] }); }
    cy(k, 'energy', 0, 1.3, 0, .09, .09, 4.4, { n: 8 }); for (const y of [2.2, 3.2, 4.2, 5.2]) bx(k, 'copper', 0, y, 0, .4, .12, .28); bx(k, 'foe2', 0, 5.66, 0, .5, .16, .3, { bevel: .04 }); k.box(.2, .2, .1, { m: 'chargeCold', at: [0, 5.58, .17] }); k.box(.2, .2, .1, { m: 'chargeCold', at: [0, 5.58, -.17] });
    k.part('ring', { pivot: [0, 3.7, 0] }); k.at([0, 3.7, 0], () => { ring(k, .56, 10, .12, .14, i => i % 5 ? 'steel' : 'foeMark'); loop(k, .48, .035, 'energy', 0, 12); });
    return { anim(e, P, t) { const r = run(e, t), p = ease(pw(e)); P.ring.ry = r * 1.5; P.ring.y = p * Math.sin(r * 1.1) * 1.2 - (1 - p) * 2.2; } };
  },

  // ================================================================ props
  crates(k, v) {
    bx(k, 'wood', -.36, 0, -.1, 1.06, .08, 1.1); crate(k, -.62, .08, -.3, .5, .46, .64, 'green'); crate(k, -.1, .08, -.28, .46, .4, .6, 'foe2'); crate(k, -.42, .54, -.3, .7, .38, .5, 'green', .16); crate(k, -.4, .08, .26, .9, .26, .34, 'canvas'); k.at([.52, 0, .1], () => tarp(k, 0, 0, .62, .52, .9, .08)); crate(k, .3, 0, .56, .3, .22, .22, 'foeMark', .3);
  },
  drums(k, v) { bx(k, 'wood', -.12, 0, -.14, .9, .08, .86); [[-.38, -.4, 'foeMark'], [-.03, -.42, 'foeMark'], [-.36, -.04, 'ochre'], [0, -.06, 'foeMark'], [-.38, .3 - .06, 'foe2']].forEach(([x, z, m]) => drum(k, x, .08, z, m)); drum(k, .42, 0, .1, 'foeMark'); drum(k, .02, .17, .42, 'ochre', { rot: [0, 0, -PI / 2] }); },
  jetparked(k, v) { jet(k); k.mirror(q => { q.box(.12, .08, .1, { m: 'hazard', at: [.34, .05, -.14] }); q.box(.045, .1, .24, { m: 'red', at: [.84, .37, -.78] }); }); bx(k, 'foeMark', 0, .54, -.85, .05, .05, .2); },
  antenna(k) {
    bx(k, 'concrete', 0, 0, 0, .8, .16, .8, { bevel: .04 }); bx(k, 'foe2', .22, .14, .16, .34, .5, .3, { bevel: .04 }); bx(k, 'lampGreen', .22, .46, .32, .1, .06, .04); k.truss([0, .14, 0], [0, 2.3, 0], .34, { w2: .18, step: .5, t: .055, m: 'foe2' }); for (const y of [1.0, 1.8]) bx(k, 'foeMark', 0, y, 0, .32 - y * .05, .12, .32 - y * .05); cy(k, 'gun', 0, 2.2, 0, .045, .035, 1.1, { n: 6 });
    k.bar([-.56, 2.5, 0], [.56, 2.5, 0], .05, { m: 'steel' }); for (const [x, h] of [[-.5, .6], [-.25, .46], [.25, .46], [.5, .6]]) k.box(.045, h, .045, { m: 'steel', at: [x, 2.5, 0] }); k.bar([0, 2.86, -.34], [0, 2.86, .34], .045, { m: 'steel' }); k.at([.1, 1.9, .16], [-.1, .7, 0], () => bowl(k, .28, .12, { n: 10 })); bx(k, 'lampRed', 0, 3.28, 0, .11, .13, .11); for (const a of [.8, 2.9, 5]) k.bar([0, 2.1, 0], [Math.sin(a) * .56, .02, Math.cos(a) * .56], .03, { m: 'gun' });
  },
  floodmast(k) {
    bx(k, 'concrete', 0, 0, 0, .6, .22, .6, { bevel: .05 }); bx(k, 'hazard', 0, .2, 0, .24, .3, .24); cy(k, 'foe2', 0, .2, 0, .09, .055, 3.9, { n: 8 }); bx(k, 'foe', 0, .7, .1, .16, .34, .12); bx(k, 'foe2', 0, 4.02, 0, .7, .09, .12); bx(k, 'foe2', 0, 3.78, .02, .5, .06, .1); for (const x of [-.18, .18]) { flood(k, x, 4.18, .14, { s: 1 }); flood(k, x, 3.84, .14, { s: 1 }); } bx(k, 'foeMark', 0, 3.3, 0, .16, .3, .16);
  },
  beacon(k) { bx(k, 'concrete', 0, 0, 0, .46, .12, .46, { bevel: .03 }); bx(k, 'foe2', 0, .1, 0, .2, .3, .2); cy(k, 'hazard', 0, .36, 0, .09, .07, .26, { n: 8 }); cy(k, 'gun', 0, .6, 0, .15, .15, .06, { n: 8 }); cy(k, 'lampWarm', 0, .65, 0, .12, .09, .16, { n: 8 }); cy(k, 'gun', 0, .8, 0, .13, .06, .07, { n: 8 }); },
};
