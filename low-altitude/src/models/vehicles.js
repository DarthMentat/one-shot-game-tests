// Ground forces of the hostile faction: one industry, one kit of parts. The helpers at the top (track units, chassis, axles, rings, lamps, hoops) are shared with turrets.js.
const PI = Math.PI, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

// ------------------------------------------------------------------ shared construction kit
/** outline of a w x d plate for prism(): a slab whose upper rim is chamfered (20 triangles instead of the 44 of a box bevelled all round) */
export const rc = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
/** closed faceted ring around +y: outer radius below / above, inner radius above / below. from, to: segments (for a ring with an entrance) */
export function annulus(k, R0, R1, r1, r0, y0, y1, { n = 12, from = 0, to = n, at = [0, 0, 0], m, top, inner, phase = PI / n } = {}) {
  return k.at(at, () => {
    const P = (i, r, y) => { const a = phase + i / n * PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, o = { m: m || k.mat }, t = { m: top || o.m }, q = { m: inner || o.m };
    for (let i = from; i < to; i++) {
      const j = i + 1; k.face([P(i, R0, y0), P(j, R0, y0), P(j, R1, y1), P(i, R1, y1)], o); k.face([P(i, R1, y1), P(j, R1, y1), P(j, r1, y1), P(i, r1, y1)], t);
      k.face([P(j, r0, y0), P(i, r0, y0), P(i, r1, y1), P(j, r1, y1)], q); k.face([P(i, r0, y0), P(j, r0, y0), P(j, R0, y0), P(i, R0, y0)], o);
    }
    if (to - from < n) { k.face([P(from, r0, y0), P(from, R0, y0), P(from, R1, y1), P(from, r1, y1)], o); k.face([P(to, R0, y0), P(to, r0, y0), P(to, r1, y1), P(to, R1, y1)], o); }
  });
}
/** long thin member from a to b, cut into short lengths so that the crumple tessellation of large models leaves it alone; the ends stay open (they sit inside other parts) */
export function strut(k, a, b, w, { m, h = w, L = .84, caps = false } = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d), n = Math.ceil(len / L), x = w / 2, y = h / 2, c = [[-x, -y], [-x, y], [x, y], [x, -y]]; if (m) k.m(m);
  k.at(a, [-Math.asin(d[1] / len), Math.atan2(d[0], d[2]), 0], q => { for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const [p, u] = [c[j], c[(j + 1) % 4]], z0 = len * i / n, z1 = len * (i + 1) / n; q.face([[...p, z0], [...p, z1], [...u, z1], [...u, z0]]); } if (caps) { q.face(c.map(p => [...p, len]).reverse()); q.face(c.map(p => [...p, 0])); } });
}
/** open lattice of struts: four chords, one diagonal per panel and side, rungs between the panels */
export function lattice(k, a, y1, w, w2, n, t, m) {
  const c = (i, j) => { const s = (w + (w2 - w) * j / n) / 2; return [a[0] + (i === 1 || i === 2 ? s : -s), a[1] + (y1 - a[1]) * j / n, a[2] + (i > 1 ? s : -s)]; };
  for (let i = 0; i < 4; i++) { const l = (i + 1) % 4; strut(k, c(i, 0), c(i, n), t, { m }); for (let j = 0; j < n; j++) { strut(k, j & 1 ? c(l, j) : c(i, j), j & 1 ? c(i, j + 1) : c(l, j + 1), t * .7); if (j) strut(k, c(i, j), c(l, j), t * .7); } }
}
/** one track unit, side outline extruded across: x = middle, w = width, from z0 to z1, h high. Left side. Cleats on the visible slopes at both ends, n road wheels outside */
export function trackUnit(k, { x, w, z0, z1, h, n = 5, cleat = .11, hub = 'foe2', wheelR = h * .3, slopes = true }) {
  const r = h * .5, A = [z1 - r * .95, 0], B = [z1, h * .6], C = [z1 - r * .5, h], D = [z0 + r * .95, 0], E = [z0, h * .6], F = [z0 + r * .5, h];
  k.m('tread').prism([D, A, B, C, F, E], x - w / 2, x + w / 2, { axis: 'x', bevel: Math.min(.05, h * .1) });
  if (slopes) for (const [p, q, s] of [[A, B, 1], [D, E, -1]]) { const dz = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dz, dy), m = Math.max(1, Math.round(L / cleat)); for (let i = 0; i < m; i++) { const u = (i + .5) / m; k.m('darksteel').box(w * .92, cleat * .42, cleat * .42, { at: [x, p[1] + dy * u, p[0] + dz * u], rot: [Math.atan2(dy, dz * s) * -s, 0, 0] }); } }
  for (let i = 0; i < n; i++) { const z = z0 + r * .95 + (z1 - z0 - r * 1.9) * (n > 1 ? i / (n - 1) : .5); k.m('gun').cyl(wheelR, wheelR * .72, .06, { axis: 'x', n: hub === 'foe2' ? 8 : 10, at: [x + w / 2 + .01, wheelR + h * .06, z], cap: 'foe2' }); if (hub !== 'foe2') k.m(hub).cyl(wheelR * .36, wheelR * .26, .05, { axis: 'x', n: 5, at: [x + w / 2 + .05, wheelR + h * .06, z] }); }
}
/** armoured lamp; the glass looks along +z */
export function headlight(k, x, y, z, s = 1, m = 'lampWarm') { k.m('foeDark').prism(rc(.15 * s, .12 * s), -(.11 * s) / 2, (.11 * s) / 2, { at: [x, y, z], bevel: .02 * s }); k.m(m).box(.105 * s, .07 * s, .03 * s, { at: [x, y, z + .062 * s] }); }
/** wheels on one axle = one part that rolls with e.dist */
function axle(k, name, z, r, w, x, breakAt = 0) {
  k.part(name, { pivot: [0, r, z], breakAt }); k.m('foeDark').box(x * 2, .06, .06, { at: [0, r, z] });
  k.mirror(q => { q.m('rubber').cyl(r, r, w, { axis: 'x', n: 12, at: [x, r, z] }); q.m('foe2').cyl(r * .62, r * .5, .05, { axis: 'x', n: 8, at: [x + w / 2, r, z] }); q.m('steel').box(.05, r * 1.05, .05, { at: [x + w / 2 + .012, r, z] }).box(.05, .05, r * 1.05, { at: [x + w / 2 + .012, r, z] }); });
}
/** red identification band: a hoop that stands .015 proud of a tapered box w (below) / wt (above) wide, y0 .. y1, length d */
export function hoop(k, w, wt, y0, y1, z, d = .1, m = 'foeMark', t = .016) { k.m(m).prism([[-w / 2 - t, y0], [w / 2 + t, y0], [wt / 2 + t, y1 + t], [-wt / 2 - t, y1 + t]], z - d / 2, z + d / 2, { axis: 'z' }); }
/** dark louvres on a deck: n slats across, in a frame */
export function louvres(k, x, y, z, w, d, n = 4, { frame = 'foe2', slat = 'foe2', pit = 'gun' } = {}) { k.m(frame).prism(rc(w + .08, d + .08), -.025, .025, { at: [x, y, z], bevel: .015 }); k.m(pit).box(w, .03, d, { at: [x, y + .02, z] }); for (let i = 0; i < n; i++) k.m(slat).box(w, .05, d / n * .42, { at: [x, y + .035, z - d / 2 + (i + .5) * d / n], rot: [.5, 0, 0] }); }
/** hatch with a rim and a hinge */
export function hatch(k, x, y, z, r, m = 'foe2') { k.m('foeDark').cyl(r * 1.22, r * 1.16, .05, { at: [x, y, z], n: 8 }); k.m(m).cyl(r, r * .82, .07, { at: [x, y + .025, z], n: 8 }); k.m('foeDark').box(r * .9, .06, r * .35, { at: [x, y + .035, z - r * .95] }); }
/** open turret well in the deck: it is what is left when the turret has been blown off */
export function well(k, x, y, z, r, h = .05) { annulus(k, r, r * .95, r * .76, r * .76, y - .02, y + h, { n: 14, at: [x, 0, z], m: 'darksteel' }); k.m('gun').cyl(r * .8, r * .8, .03, { at: [x, y + .008, z], n: 14 }).cyl(r * .42, r * .42, h, { at: [x, y + h * .5, z], n: 8, cap: 'foeDark' }).box(r * 1.5, h * .8, r * .13, { at: [x, y + h * .4, z], rot: [0, .5, 0] }).box(r * .13, h * .8, r * 1.5, { at: [x, y + h * .4, z], rot: [0, .5, 0] }); }
/** pose of a normal gun: yaw, elevation, recoil along the barrel; a wreck lets it hang */
export function aimGun(e, P, T = 'turret', B = 'barrel', rec = .12, droop = .2) {
  const w = e.wreck || 0, a = e.aim || 0, p = (e.aimP || 0) * (1 - w) - droop * w, r = (e.recoil || 0) * rec; if (P[T]) P[T].ry = a; if (P[B]) { P[B].rx = -p; P[B].y = -r * Math.sin(p); P[B].z = -r * Math.cos(p); }
}
const running = (e, t) => (e.run ?? t + (e.seed || 0) * 9) * (e.wreck ? 0 : 1);

/** the common tracked chassis: wedge bow, two track units, fenders, engine deck with louvres, exhausts, headlights, skirts (parts skirtL / skirtR). deck = height of the hull roof */
function chassis(k, { w = 1, l = 1.6, deck = .44, th = .38, tw = .21, n = 5, s = 1, brk = [.4, .55], engine = true } = {}) {
  const a = w / 2, b = l / 2, xi = a - tw - .035 * s, g = Math.atan2(deck - .3 * s, .36 * s), zg = b - .22 * s;
  k.m('foe2').prism([[-b + .1 * s, .13 * s], [b - .2 * s, .13 * s], [b - .04 * s, .3 * s], [b - .4 * s, deck], [-b + .08 * s, deck], [-b + .02 * s, deck - .12 * s]], -xi, xi, { axis: 'x' });
  k.m('foe').prism(rc(xi * 2 - .06 * s, .32 * s), -(.05 * s) / 2, (.05 * s) / 2, { at: [0, (deck + .3 * s) / 2 + .015 * s, zg], rot: [g, 0, 0], bevel: .015 * s }); // bolted glacis plate
  k.m('foeMark').box(xi * .5, .05 * s, .325 * s, { at: [xi * .42, (deck + .3 * s) / 2 + .026 * s, zg], rot: [g, 0, 0] });
  k.m('foeDark').box(xi * 1.7, .09 * s, .07 * s, { at: [0, .2 * s, b - .11 * s] }); // tow beam
  if (engine) { louvres(k, 0, deck, -b + .27 * s, xi * 1.5, .3 * s, 4); }
  k.mirror((q, S) => {
    trackUnit(q, { x: a - tw / 2 - .035 * s, w: tw, z0: -b + .01, z1: b - .01, h: th, n, cleat: .1 * s });
    q.m('foe').prism([[-b, th], [b - .2 * s, th], [b - .02 * s, th - .13 * s], [b + .01 * s, th - .1 * s], [b - .17 * s, th + .055 * s], [-b, th + .055 * s]], xi - .01, a - .015 * s, { axis: 'x' });
    q.m('foe2').prism(rc(tw * .8, .3 * s), -(.08 * s) / 2, (.08 * s) / 2, { at: [a - tw * .55, th + .08 * s, -b + .52 * s], bevel: .02 * s }).prism(rc(tw * .8, .2 * s), -(.06 * s) / 2, (.06 * s) / 2, { at: [a - tw * .55, th + .07 * s, b - .52 * s], bevel: .02 * s });
    q.m('heat').cyl(.06 * s, .06 * s, .26 * s, { axis: 'z', n: 8, at: [a - tw * .55, th + .1 * s, -b + .17 * s], cap: 'gun', capStart: 'gun' });
    headlight(q, a - tw * .6, th + .07 * s, b - .23 * s, s); q.mount('head' + S, [a - tw * .6, th + .07 * s, b - .13 * s]);
    if (brk) { q.part('skirt' + S, { pivot: [a - .03 * s, th, 0], breakAt: S === 'L' ? brk[0] : brk[1] }); for (let i = 0; i < 3; i++) { const L = (l - .3 * s) / 3, z = -b + .16 * s + L * (i + .5); q.m(i === 1 ? 'foe2' : 'foe').prism(rc(.055 * s, L - .035 * s), -(th * .56) / 2, (th * .56) / 2, { at: [a - .02 * s, th * .74, z], bevel: .018 * s }); } q.m('foeMark').box(.05 * s, th * .4, .12 * s, { at: [a - .012 * s, th * .74, -b + .3 * s] }); q.part('body'); }
  });
  k.mount('smoke', [0, deck + .06 * s, -b + .3 * s], [0, 1, 0]); k.mount('ex', [a - tw * .55, th + .1 * s, -b], [0, .2, -1]);
}

// ------------------------------------------------------------------ truck loads
function canvasLoad(k) {
  const arch = (g, z0, z1, m) => k.m(m).prism([[-.33 - g, .36], [.33 + g, .36], [.33 + g, .58], [.21 + g * .6, .73 + g], [-.21 - g * .6, .73 + g], [-.33 - g, .58]], z0, z1, { axis: 'z' });
  arch(0, -.88, .28, 'canvas'); arch(.016, -.88, -.83, 'green'); arch(.016, -.5, -.44, 'green'); arch(.016, .2, .26, 'green'); arch(.018, -.16, -.02, 'foeMark'); k.m('foeDark').box(.44, .26, .03, { at: [0, .52, -.885] });
}
function crateLoad(k) {
  const B = (x, y, z, w, h, d, m, r = 0) => { k.m(m).box(w, h, d, { at: [x, y + h / 2, z], rot: [0, r, 0], bevel: .015 }); k.m('foeDark').box(w + .02, .035, .05, { at: [x, y + h, z + d * .28], rot: [0, r, 0] }).box(w + .02, .035, .05, { at: [x, y + h, z - d * .28], rot: [0, r, 0] }); };
  B(-.16, .36, .06, .3, .26, .36, 'wood'); B(.17, .36, .06, .27, .2, .38, 'green', .06); B(0, .36, -.36, .58, .3, .34, 'green'); B(-.15, .36, -.7, .29, .2, .28, 'ochre', -.1); B(.17, .36, -.7, .26, .3, .26, 'wood'); k.m('foeMark').box(.18, .02, .16, { at: [-.1, .67, -.36] });
}
function fuelLoad(k) {
  k.m('foeDark').box(.36, .1, 1.04, { at: [0, .4, -.3] }); k.m('steel').loft([k.ring(-.88, .17, { y: .55, n: 12 }), k.ring(-.82, .245, { y: .55, n: 12, sx: 1.25, sy: .8 }), k.ring(.22, .245, { y: .55, n: 12, sx: 1.25, sy: .8 }), k.ring(.28, .17, { y: .55, n: 12 })], { smooth: true });
  for (const [z, m, d] of [[-.62, 'foeMark', .14], [.02, 'foeMark', .14], [-.3, 'foeDark', .05]]) k.m(m).loft([k.ring(z - d / 2, .262, { y: .55, n: 12, sx: 1.25, sy: .8 }), k.ring(z + d / 2, .262, { y: .55, n: 12, sx: 1.25, sy: .8 })], { smooth: true });
  k.m('foe2').box(.16, .03, .96, { at: [0, .76, -.3] }); hatch(k, 0, .77, -.45, .07); hatch(k, 0, .77, -.14, .07);
}

// ------------------------------------------------------------------ rolling stock
function railFrame(k) {
  k.m('foeDark').box(.62, .16, 5.0, { at: [0, .34, 0] }); k.m('foe2').prism(rc(1.04, 5.06), -.045, .045, { at: [0, .43, 0], bevel: .02 });
  for (const s of [1, -1]) {
    k.m('gun').box(.16, .12, .2, { at: [0, .34, s * 2.55] }); k.mirror(q => q.m('darksteel').cyl(.07, .07, .1, { axis: 'z', n: 8, at: [.32, .38, s * 2.56] }));
    k.mirror(q => { q.m('foe2').prism([[s * 1.75 - .62, .22], [s * 1.75 - .5, .36], [s * 1.75 + .5, .36], [s * 1.75 + .62, .22], [s * 1.75 + .3, .13], [s * 1.75 - .3, .13]], .43, .5, { axis: 'x' }); for (const u of [-.34, .34]) { q.m('darksteel').cyl(.19, .19, .1, { axis: 'x', n: 10, at: [.37, .19, s * 1.75 + u] }); q.m('foeMark').cyl(.07, .06, .06, { axis: 'x', n: 6, at: [.52, .22, s * 1.75 + u] }); } });
  }
  k.m('foeDark').prism(rc(.8, 1.3), -.08, .08, { at: [0, .24, 0], bevel: .03 });
}
function container(k, z, L, m, y = .48) {
  k.m(m).box(.94, .62, L, { at: [0, y + .31, z], bevel: .025 }); const n = Math.round(L / .22); for (let i = 0; i < n; i++) { const q = z - L / 2 + (i + .5) * L / n; k.m(m).box(.99, .5, L / n * .45, { at: [0, y + .31, q] }).box(.82, .66, L / n * .45, { at: [0, y + .31, q] }); }
  for (const s of [1, -1]) k.m('foeDark').box(1.0, .67, .07, { at: [0, y + .325, z + s * (L / 2 - .02)] }).m(m).box(.4, .52, .04, { at: [.225, y + .32, z + s * (L / 2 + .02)] }).box(.4, .52, .04, { at: [-.225, y + .32, z + s * (L / 2 + .02)] });
}

export default {
  // ================================================================ battle tank: low wedge, arrowhead turret, long gun
  tank(k) {
    chassis(k); well(k, 0, .44, -.06, .29);
    k.m('foe').prism(rc(.46, .2), -.015, .015, { at: [0, .45, .3], bevel: .01 }); hatch(k, -.13, .465, .31, .06);
    k.part('turret', { pivot: [0, .47, -.06], breakAt: .92 });
    k.m('foeDark').cyl(.27, .27, .06, { at: [0, .49, -.06], n: 12 });
    k.m('foe').loft([k.sec(-.52, .4, .12, { y: .6, c: .03, top: .85 }), k.sec(-.44, .58, .2, { y: .6, c: [.08, .05], top: .8 }), k.sec(-.02, .7, .22, { y: .6, c: [.1, .06], top: .78 }), k.sec(.22, .5, .17, { y: .58, c: [.09, .05], top: .8 }), k.sec(.36, .26, .1, { y: .57, c: .02, top: .9 })]);
    k.mirror(q => { q.m('foe2').prism(rc(.13, .36), -.05, .05, { at: [.305, .59, .06], rot: [0, -.42, 0], bevel: .03 }); q.m('gun').box(.06, .06, .14, { at: [.3, .69, -.14], rot: [-.3, .5, 0] }); }); // cheek armour, smoke dischargers
    k.m('foeMark').loft([k.sec(-.4, .625, .235, { y: .6, c: [.085, .055], top: .8 }), k.sec(-.29, .655, .245, { y: .6, c: [.09, .055], top: .8 })]); k.m('foe2').prism(rc(.42, .1), -.06, .06, { at: [0, .6, -.55], bevel: .02 }); // red band, bustle rack
    hatch(k, .13, .715, -.15, .085); k.m('foeDark').prism(rc(.15, .16), -.05, .05, { at: [-.15, .74, -.02], bevel: .025 }); k.m('foeEye').box(.1, .05, .02, { at: [-.15, .75, .065] });
    k.m('gun').box(.035, .3, .035, { at: [-.24, .82, -.42], rot: [-.25, 0, 0] });
    k.part('barrel', { parent: 'turret', pivot: [0, .59, .24], breakAt: .75 });
    k.m('foe2').prism(rc(.24, .2), -.075, .075, { at: [0, .59, .32], bevel: .035 }); k.m('gun').cyl(.058, .05, .68, { axis: 'z', at: [0, .59, .7], n: 8 }).cyl(.075, .075, .17, { axis: 'z', at: [0, .59, .66], n: 8 }); k.m('foeDark').prism(rc(.15, .15), -.05, .05, { at: [0, .59, 1.03], bevel: .025 }); k.mount('muzzle', [0, .59, 1.12]);
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .14, .16); } };
  },

  // ================================================================ eight-wheeled carrier: boat hull, big wheels outside, small turret
  apc(k) {
    k.m('foeDark').prism(rc(.5, 1.36), -.1, .1, { at: [0, .22, -.02], bevel: .04 });
    k.m('foe').loft([k.sec(-.8, .5, .22, { y: .42, c: .04, top: .8 }), k.sec(-.72, .64, .32, { y: .41, c: [.07, .06], top: .74, bot: .86 }), k.sec(.34, .64, .32, { y: .41, c: [.07, .06], top: .74, bot: .86 }), k.sec(.66, .56, .2, { y: .35, c: [.06, .05], top: .8, bot: .86 }), k.sec(.81, .4, .08, { y: .31, c: .02 })]);
    k.m('foe2').prism(rc(.36, .34), -.0175, .0175, { at: [0, .49, .52], rot: [.36, 0, 0], bevel: .01 }); // trim board on the glacis
    k.mirror((q, S) => {
      q.m('foe2').box(.13, .035, .2, { at: [.375, .385, .74], rot: [.5, 0, 0] }).box(.13, .035, .16, { at: [.375, .385, -.75], rot: [-.5, 0, 0] }).prism(rc(.14, .22), -.0175, .0175, { at: [.37, .4, .02], bevel: .01 });
      q.m('foeGlass').box(.03, .05, .13, { at: [.27, .52, .26], rot: [0, 0, .45] }); headlight(q, .23, .42, .68, .85); q.mount('head' + S, [.23, .42, .76]);
      q.m('foe2').prism(rc(.2, .38), -.02, .02, { at: [.115, .575, -.46], bevel: .012 }); q.m('foeDark').box(.03, .05, .1, { at: [.21, .585, -.46] });
      q.m('heat').cyl(.045, .045, .34, { axis: 'z', n: 8, at: [.345, .47, -.5], cap: 'gun', capStart: 'gun' });
    });
    hoop(k, .54, .46, .43, .57, -.19, .1); hatch(k, -.12, .575, .33, .065); k.m('foeGlass').box(.12, .05, .05, { at: [.1, .58, .38] }); well(k, 0, .57, .08, .17, .03);
    k.mount('smoke', [0, .58, -.5], [0, 1, 0]).mount('ex', [.34, .47, -.68], [0, .3, -1]);
    k.part('ramp', { pivot: [0, .3, -.8], breakAt: .5 }).m('foe2').prism(rc(.36, .05), -.1, .1, { at: [0, .42, -.82], bevel: .015 }); k.m('foeMark').box(.12, .08, .03, { at: [.08, .43, -.845] });
    k.part('turret', { pivot: [0, .59, .08], breakAt: .85 }).m('foe').loft([k.sec(-.17, .24, .1, { y: .65, c: .03, top: .85 }), k.sec(-.06, .33, .14, { y: .66, c: .04, top: .8 }), k.sec(.12, .27, .13, { y: .655, c: .04, top: .8 }), k.sec(.2, .16, .08, { y: .64, c: .02 })], { at: [0, 0, .08] });
    k.m('foeDark').cyl(.15, .15, .04, { at: [0, .6, .08], n: 10 }).prism(rc(.1, .1), -.04, .04, { at: [-.07, .75, .08], bevel: .02 }); k.m('foeEye').box(.065, .04, .02, { at: [-.07, .755, .137] }); k.m('foeMark').box(.18, .03, .06, { at: [0, .73, -.03] });
    k.part('barrel', { parent: 'turret', pivot: [.04, .66, .2], breakAt: .7 }).m('foe2').prism(rc(.11, .12), -.05, .05, { at: [.04, .66, .27], bevel: .02 }); k.m('gun').cyl(.036, .032, .42, { axis: 'z', at: [.04, .66, .51], n: 8 }).cyl(.05, .05, .09, { axis: 'z', at: [.04, .66, .72], n: 8 }); k.mount('muzzle', [.04, .66, .78]);
    [.56, .2, -.2, -.56].forEach((z, i) => axle(k, 'axle' + (i + 1), z, .165, .15, .375, i === 3 ? .8 : 0));
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .06, .14); for (let i = 1; i < 5; i++) P['axle' + i].rx = (e.dist || 0) / .165; } };
  },

  // ================================================================ anti-aircraft vehicle: quad guns high on both sides, turning radar
  aa(k) {
    chassis(k, { brk: [.45, .6] }); well(k, 0, .44, -.08, .28); k.m('foe').prism(rc(.44, .2), -.03, .03, { at: [0, .46, .32], bevel: .02 }); k.m('foeGlass').box(.3, .035, .03, { at: [0, .475, .42] });
    k.part('turret', { pivot: [0, .47, -.08], breakAt: .9 }); k.m('foeDark').cyl(.27, .27, .06, { at: [0, .49, -.08], n: 12 });
    k.m('foe').loft([k.sec(-.52, .34, .2, { y: .62, c: .04, top: .85 }), k.sec(-.42, .4, .28, { y: .64, c: .05, top: .82 }), k.sec(.08, .4, .28, { y: .64, c: .05, top: .82 }), k.sec(.26, .28, .14, { y: .58, c: .03, top: .85 })]);
    k.m('foeMark').box(.3, .03, .1, { at: [0, .785, -.06] }); hatch(k, 0, .785, .06, .07); k.m('foeEye').box(.13, .05, .03, { at: [0, .68, .19], rot: [-.9, 0, 0] }); k.m('foe2').prism(rc(.24, .1), -.05, .05, { at: [0, .6, -.55], bevel: .02 });
    k.part('barrel', { parent: 'turret', pivot: [0, .68, -.08], breakAt: .7 }); k.m('foeDark').cyl(.06, .06, .72, { axis: 'x', n: 8, at: [0, .68, -.08] });
    k.mirror((q, S) => { q.m('foe2').box(.24, .24, .46, { at: [.355, .68, -.12], bevel: .04 }); q.m('foe').prism(rc(.16, .3), -.03, .03, { at: [.355, .81, -.16], bevel: .02 }); q.m('foeMark').box(.25, .06, .06, { at: [.355, .7, .05] }); for (const x of [.29, .42]) { q.m('gun').cyl(.04, .032, .78, { axis: 'z', at: [x, .69, .46], n: 8 }).cyl(.05, .05, .24, { axis: 'z', at: [x, .69, .24], n: 8 }); q.m('foeDark').cyl(.035, .058, .1, { axis: 'z', at: [x, .69, .87], n: 8 }); } q.mount('muzzle' + S, [.355, .69, .94]); });
    k.part('dish', { parent: 'turret', pivot: [0, .8, -.36], breakAt: .3 }); k.m('foeDark').cyl(.05, .04, .1, { at: [0, .82, -.36], n: 8 }).box(.05, .05, .2, { at: [0, .87, -.26] }).box(.07, .07, .06, { at: [0, .93, -.15] });
    k.m('foe').box(.2, .2, .04, { at: [0, .95, -.4], rot: [-.15, 0, 0] }); k.mirror(q => q.m('foe').box(.19, .18, .04, { at: [.175, .945, -.36], rot: [-.12, -.45, 0] })); k.m('foeMark').box(.5, .04, .03, { at: [0, .855, -.385] });
    return { anim(e, P, t) { aimGun(e, P, 'turret', 'barrel', .09, .12); P.dish.ry = running(e, t) * 2.6 - (e.aim || 0); if (e.wreck) P.dish.rz = .5; } };
  },

  // ================================================================ supply truck. variant 0 canvas, 1 crates, 2 fuel
  truck(k, variant = 0) {
    k.m('foeDark').box(.3, .12, 1.66, { at: [0, .25, -.04] });
    k.m('foe').prism([[.34, .24], [.86, .24], [.9, .3], [.88, .42], [.76, .48], [.65, .7], [.36, .72], [.34, .68]], -.31, .31, { axis: 'x' }); // cab
    k.m('foeGlass').box(.52, .2, .03, { at: [0, .585, .717], rot: [-.46, 0, 0] }); k.m('foe2').box(.04, .21, .035, { at: [0, .59, .722], rot: [-.46, 0, 0] }).prism(rc(.5, .22), -.02, .02, { at: [0, .725, .5], bevel: .012 }); hatch(k, .1, .735, .5, .07);
    k.m('gun').box(.44, .1, .03, { at: [0, .35, .895] }); k.m('foe2').prism(rc(.68, .1), -.04, .04, { at: [0, .24, .87], bevel: .02 }); k.m('foeMark').box(.1, .025, .24, { at: [-.2, .745, .49] });
    k.mirror((q, S) => {
      q.m('foeGlass').box(.03, .13, .16, { at: [.31, .59, .5] }); q.m('foe2').prism(rc(.1, .4), -.025, .025, { at: [.315, .33, .6], bevel: .015 }).prism(rc(.08, .72), -.025, .025, { at: [.315, .325, -.48], bevel: .015 });
      headlight(q, .23, .44, .88, .8); q.mount('head' + S, [.23, .44, .96]); q.m('foe2').box(.05, .09, .05, { at: [.345, .55, .7] });
      q.m('foe').box(.035, .1, 1.18, { at: [.342, .4, -.3] }); for (const z of [-.86, -.5, -.1, .26]) q.m('foe2').box(.05, .13, .05, { at: [.345, .4, z] });
    });
    k.m('steel').cyl(.035, .035, .5, { at: [-.33, .6, .31], n: 6 }); k.m('foe2').prism(rc(.68, 1.2), -.03, .03, { at: [0, .33, -.3], bevel: .01 }); k.m('foe').box(.66, .1, .04, { at: [0, .4, -.89] });
    k.mount('smoke', [0, .6, .5], [0, 1, 0]).mount('ex', [-.33, .86, .31], [0, 1, 0]);
    k.part('cargo', { pivot: [0, .36, -.3], breakAt: .5 }); [canvasLoad, crateLoad, fuelLoad][variant | 0](k);
    [.58, -.3, -.64].forEach((z, i) => axle(k, 'axle' + (i + 1), z, .15, .13, .295, i === 0 ? .8 : 0));
    return { anim(e, P) { for (let i = 1; i < 4; i++) P['axle' + i].rx = (e.dist || 0) / .15; if (e.wreck) P.body.rx = .05; } };
  },

  // ================================================================ hover tank: arrowhead on an air cushion, two big lift fans behind
  hover(k) {
    const plan = (g, y0, y1, m, b) => k.m(m).prism([[.13, .8], [.3, .7], [.5, .24], [.575, -.12], [.575, -.62], [.44, -.8]].map(p => [p[0] - g, p[1] - Math.sign(p[1]) * g]).flatMap((p, i, L) => i === L.length - 1 ? [p, ...[...L].reverse().map(q => [-q[0], q[1]])] : [p]), y0, y1, { bevel: b });
    plan(.03, .04, .2, 'rubber', .05); plan(.09, .18, .24, 'foeDark'); plan(.05, .23, .37, 'foe', .1);
    k.m('foe2').prism(rc(.36, .34), -.03, .03, { at: [0, .375, .42], rot: [.12, 0, 0], bevel: .02 }); k.m('foeMark').box(.1, .065, .345, { at: [.1, .38, .42], rot: [.12, 0, 0] }); k.m('foeEye').box(.16, .04, .04, { at: [0, .31, .735] }); well(k, 0, .37, .06, .2, .03);
    k.m('foe2').prism(rc(.2, .5), -.07, .07, { at: [0, .42, -.5], bevel: .03 }); louvres(k, 0, .49, -.52, .1, .36, 5);
    k.mirror((q, S) => {
      annulus(q, .255, .245, .2, .19, .3, .47, { n: 14, at: [.31, 0, -.44], m: 'foe2', top: 'foe', inner: 'gun' }); q.m('gun').cyl(.2, .2, .03, { at: [.31, .375, -.44], n: 14 });
      headlight(q, .26, .37, .56, .75); q.mount('head' + S, [.26, .37, .64]); q.m('heat').cyl(.06, .075, .12, { axis: 'z', n: 8, at: [.1, .34, -.8] }); q.m('foeGlow').cyl(.05, .05, .02, { axis: 'z', n: 8, at: [.1, .34, -.865] }); q.mount('ex' + S, [.1, .34, -.88], [0, 0, -1]);
      q.part('skirt' + S, { pivot: [.54, .3, 0], breakAt: S === 'L' ? .4 : .6 }); q.m('foe').prism(rc(.05, .5), -.085, .085, { at: [.555, .25, -.38], rot: [0, 0, .18], bevel: .018 }); q.m('foe2').prism(rc(.05, .4), -.085, .085, { at: [.51, .25, .1], rot: [0, -.2, .18], bevel: .018 }); q.m('foeMark').box(.05, .172, .08, { at: [.559, .25, -.52], rot: [0, 0, .18] });
      q.part('fan' + S, { pivot: [.31, .43, -.44] }); q.m('steel').cyl(.055, .045, .07, { at: [.31, .43, -.44], n: 8 }); for (let i = 0; i < 4; i++) q.at([.31, .425, -.44], [0, i * PI / 2, 0], r => r.m('darksteel').box(.07, .02, .15, { at: [0, 0, .115], rot: [0, 0, .5] })); q.part('body');
    });
    k.mount('smoke', [0, .5, -.5], [0, 1, 0]);
    k.part('turret', { pivot: [0, .4, .06], breakAt: .85 }); k.m('foe').loft([k.sec(-.24, .22, .1, { y: .48, c: .03 }), k.sec(-.1, .38, .16, { y: .48, c: [.07, .05], top: .8 }), k.sec(.12, .3, .14, { y: .475, c: [.06, .04], top: .8 }), k.sec(.24, .16, .08, { y: .46, c: .02 })], { at: [0, 0, .06] });
    k.m('foeDark').prism(rc(.12, .12), -.035, .035, { at: [0, .57, .02], bevel: .02 }); k.m('foeEye').box(.08, .035, .02, { at: [0, .575, .087] }); k.m('foeMark').box(.24, .03, .06, { at: [0, .558, -.1] });
    k.part('barrel', { parent: 'turret', pivot: [0, .47, .2], breakAt: .65 }); k.mirror((q, S) => { q.m('foe2').prism(rc(.1, .26), -.05, .05, { at: [.1, .47, .24], bevel: .02 }); q.m('gun').cyl(.034, .03, .4, { axis: 'z', n: 8, at: [.1, .47, .54] }).cyl(.045, .045, .08, { axis: 'z', n: 8, at: [.1, .47, .74] }); q.mount('muzzle' + S, [.1, .47, .8]); });
    return { anim(e, P, t) { const w = e.wreck || 0, a = 1 - w; aimGun(e, P, 'turret', 'barrel', .06, .1); P.body.rx = clamp((e.speed || 0) * .028, -.1, .12) * a + .04 * w; P.body.rz = -(e.bank || 0) * .16 * a + .07 * w; P.body.y = -.04 * w; const r = running(e, t) * 17; P.fanL.ry = r; P.fanR.ry = -r; } };
  },

  // ================================================================ autonomous walker: four armoured legs, laser head
  crawler(k) {
    k.m('foe2').cyl(.26, .36, .1, { at: [0, .32, 0], n: 8, flat: true }); k.m('foe').cyl(.37, .25, .15, { at: [0, .44, 0], n: 8, flat: true }); k.m('foeDark').cyl(.24, .22, .1, { at: [0, .24, 0], n: 8, flat: true }).cyl(.22, .2, .05, { at: [0, .53, 0], n: 12 });
    k.m('foe2').box(.3, .2, .24, { at: [0, .43, -.34], bevel: .05 }); k.m('foeMark').box(.31, .1, .08, { at: [0, .49, -.34] }); k.m('foeEye').box(.2, .05, .03, { at: [0, .37, .35] }); for (const x of [.1, -.1]) headlight(k, x, .45, .33, .75); k.mount('headL', [.1, .45, .4]).mount('headR', [-.1, .45, .4]).mount('smoke', [0, .55, -.34], [0, 1, 0]);
    k.mirror((q, S) => { for (const f of [1, -1]) {
      const n = (f > 0 ? 'legF' : 'legB') + S; q.part(n, { pivot: [.2, .41, .2 * f], breakAt: n === 'legFR' ? .55 : n === 'legBL' ? .75 : 0 });
      q.at([.2, .41, .2 * f], [0, f > 0 ? PI / 4 : PI * .75, 0], r => { // local +z points outward
        r.m('foeDark').cyl(.11, .11, .24, { axis: 'x', n: 8, at: [0, 0, .04] }); r.m('foe').prism([[-.02, -.05], [.02, .1], [.2, .21], [.38, .17], [.4, .05], [.22, 0]], -.1, .1, { axis: 'x' }); r.m('foeMark').box(.21, .03, .1, { at: [0, .155, .115], rot: [-.55, 0, 0] });
        r.m('darksteel').cyl(.075, .075, .25, { axis: 'x', n: 8, at: [0, .08, .33] }); r.m('foe2').prism([[.25, .08], [.4, .1], [.45, -.08], [.43, -.33], [.35, -.33]], -.065, .065, { axis: 'x' }); r.m('foe').box(.17, .24, .05, { at: [0, -.05, .45], rot: [-.12, 0, 0], bevel: .02 }); r.m('foeDark').cyl(.14, .09, .1, { at: [0, -.36, .385], n: 8, flat: true });
      });
    } });
    k.part('turret', { pivot: [0, .57, 0], breakAt: .9 }); k.m('foeDark').cyl(.17, .15, .05, { at: [0, .595, 0], n: 12 }); k.mirror(q => q.m('foe').box(.09, .22, .3, { at: [.17, .7, -.02], top: [.8, .7], bevel: .025 })); k.m('foe2').prism(rc(.28, .16), -.05, .05, { at: [0, .64, -.12], bevel: .02 });
    k.part('barrel', { parent: 'turret', pivot: [0, .71, 0], breakAt: .7 }); k.m('foe2').cyl(.11, .115, .3, { axis: 'z', n: 10, at: [0, .71, -.02] }); for (let i = 0; i < 3; i++) k.m('gun').cyl(.135, .135, .035, { axis: 'z', n: 10, at: [0, .71, -.13 + i * .075] }); k.m('gun').cyl(.08, .07, .3, { axis: 'z', n: 10, at: [0, .71, .26] }); k.m('foe').cyl(.105, .105, .08, { axis: 'z', n: 10, at: [0, .71, .4] }); k.m('charge').cyl(.07, .05, .03, { axis: 'z', n: 10, at: [0, .71, .455] }); k.m('foeMark').box(.06, .03, .16, { at: [0, .825, -.05] }); k.mount('muzzle', [0, .71, .5]);
    return { anim(e, P) {
      const w = e.wreck || 0, a = 1 - w, d = (e.dist || 0) * 9; aimGun(e, P, 'turret', 'barrel', .03, .35); P.body.y = -.13 * w + Math.abs(Math.sin(d)) * .015 * a; P.body.rz = .12 * w;
      for (const [n, ph, s] of [['legFL', 0, 1], ['legBR', 0, -1], ['legFR', PI, -1], ['legBL', PI, 1]]) { const m = (e.speed || 0) > .03 ? 1 : 0; P[n].ry = Math.sin(d + ph) * .32 * s * a * m; P[n].y = Math.max(0, -Math.cos(d + ph)) * .09 * a * m + .1 * w; P[n].rz = s * .16 * w; }
    } };
  },

  // ================================================================ command and radar vehicle: long casemate, folding mast, missile box
  command(k) {
    chassis(k, { w: 1.6, l: 2.7, deck: .6, th: .52, tw: .34, n: 6, s: 1.5, brk: [.4, .6], engine: false });
    k.m('foe').loft([k.sec(-1.3, .9, .3, { y: .74, c: .06, top: .85 }), k.sec(-1.18, 1.12, .44, { y: .8, c: [.09, .08], top: .84 }), k.sec(.42, 1.12, .44, { y: .8, c: [.09, .08], top: .84 }), k.sec(.86, .98, .2, { y: .68, c: [.06, .05], top: .88 })]);
    k.m('foe2').prism(rc(.8, .3), -.025, .025, { at: [0, .93, .6], rot: [.52, 0, 0], bevel: .015 }); for (const x of [-.26, 0, .26]) { k.m('foeGlass').box(.2, .05, .13, { at: [x, .95, .6], rot: [.52, 0, 0] }); } // slanted windscreen
    hoop(k, 1.08, .94, .72, 1.02, .2, .13); hatch(k, -.28, 1.03, .02, .1); k.m('foe2').prism(rc(.6, .5), -.03, .03, { at: [0, 1.03, -.82], bevel: .02 }); well(k, 0, 1.06, -.8, .24, .03);
    k.mirror((q, S) => {
      q.m('foe2').prism(rc(.1, .62), -.12, .12, { at: [.57, .76, -.38], rot: [0, 0, .16], bevel: .025 }); q.m('foeDark').box(.04, .16, .22, { at: [.59, .78, -.95], rot: [0, 0, .2] }); for (const z of [-.2, -.42]) q.m('window').box(.035, .06, .12, { at: [.6, .83, z], rot: [0, 0, .16] });
      q.m('foe').prism(rc(.26, .42), -.07, .07, { at: [.6, .64, .5], bevel: .03 }); louvres(q, .6, .71, .5, .16, .28, 3); q.m('gun').box(.05, .72, .05, { at: [.44, 1.3, -1.12], rot: [-.12, 0, 0] }); q.m('foeDark').prism(rc(.12, .12), -.05, .05, { at: [.44, .98, -1.12], bevel: .02 });
      q.m('foe').prism(rc(.2, .5), -.03, .03, { at: [.3, 1.03, .28 - .55], bevel: .02 });
    });
    k.m('lampRed').box(.06, .06, .06, { at: [.44, 1.67, -1.16] }); k.mount('smoke', [0, 1.05, -1.15], [0, 1, 0]);
    k.part('turret', { pivot: [0, 1.09, -.8], breakAt: .75 }); k.m('foeDark').cyl(.23, .21, .06, { at: [0, 1.11, -.8], n: 12 }); k.mirror(q => q.m('foe2').box(.07, .2, .26, { at: [.29, 1.2, -.84], top: [1, .6], bevel: .02 }));
    k.part('barrel', { parent: 'turret', pivot: [0, 1.22, -.9], breakAt: .55 }); k.m('foe').box(.5, .24, .66, { at: [0, 1.23, -.78], bevel: .03 }); k.m('foeMark').box(.51, .25, .09, { at: [0, 1.23, -.92] }); k.m('foe2').box(.53, .05, .08, { at: [0, 1.35, -.56] }).box(.4, .03, .3, { at: [0, 1.355, -.75] });
    for (const x of [-.125, .125]) for (const y of [-.055, .055]) { k.m('gun').box(.2, .09, .03, { at: [x, 1.23 + y, -.445] }); k.m('foeMark').cyl(.035, .012, .06, { axis: 'z', n: 6, at: [x, 1.23 + y, -.41] }); } k.mount('msl', [0, 1.23, -.38]);
    k.part('mast', { pivot: [0, 1.08, -.26], breakAt: .3 }); k.m('foeDark').cyl(.09, .09, .3, { axis: 'x', n: 8, at: [0, 1.08, -.26] }); k.mirror(q => q.m('foe2').bar([.09, 1.1, -.26], [.05, 1.1, .46], .06)); for (const z of [-.02, .2]) k.m('steel').box(.16, .04, .05, { at: [0, 1.1, z] });
    k.part('radar', { parent: 'mast', pivot: [0, 1.1, .5] }); k.m('foeDark').cyl(.07, .07, .12, { axis: 'z', n: 8, at: [0, 1.1, .5] }); // built lying down: its axis is +z here and becomes vertical when the mast stands up
    k.m('foe').prism(rc(.84, .34), -.035, .035, { at: [0, 1.17, .68], bevel: .02 }); k.m('foeDark').box(.76, .03, .26, { at: [0, 1.21, .68] }); for (let i = -2; i < 3; i++) k.m('foe2').box(.03, .05, .28, { at: [i * .15, 1.215, .68] }); k.m('foeMark').box(.86, .08, .05, { at: [0, 1.17, .85] });
    return { anim(e, P, t) { const w = e.wreck || 0, u = clamp(1 - (e.speed || 0) / .7) * (1 - w) + .12 * w; aimGun(e, P, 'turret', 'barrel', .08, .05); if (!w) P.barrel.rx -= .12; P.mast.rx = -PI / 2 * u * .96; P.radar.rz = u > .98 && !w ? running(e, t) * 1.3 % (PI * 2) : .3 * w; } };
  },

  // ================================================================ LANDSHIP
  landship,

  // ================================================================ armoured train, one car. variant 0 locomotive, 1 containers, 2 tank car, 3 gun car
  train(k, variant = 0) {
    railFrame(k); return [locomotive, cargoCar, tankCar, gunCar][variant | 0](k);
  },
};

function locomotive(k) {
  k.m('foe').loft([k.sec(-2.52, .8, .4, { y: .68, c: .06, top: .85 }), k.sec(-2.4, 1.0, .54, { y: .72, c: [.12, .09], top: .84 }), k.sec(1.1, 1.0, .54, { y: .72, c: [.12, .09], top: .84 }), k.sec(1.95, .94, .44, { y: .68, c: [.1, .08], top: .84 }), k.sec(2.5, .7, .16, { y: .56, c: .04, top: .9 })]);
  k.m('foe2').loft([k.sec(.5, .78, .22, { y: 1.02, c: .05, top: .85 }), k.sec(.62, .86, .28, { y: 1.02, c: .07, top: .82 }), k.sec(1.2, .86, .28, { y: 1.02, c: .07, top: .82 }), k.sec(1.42, .76, .12, { y: .96, c: .03, top: .86 })]); // cab
  for (const x of [-.24, 0, .24]) k.m('window').box(.19, .04, .13, { at: [x, 1.085, 1.33], rot: [.7, 0, 0] }); k.mirror(q => q.m('window').box(.04, .09, .36, { at: [.4, 1.04, .9], rot: [0, 0, .35] })); hoop(k, 1.02, .85, .5, .99, .28, .16); hoop(k, 1.02, .85, .5, .99, -2.2, .14);
  k.m('darksteel').prism([[-.5, 2.36], [0, 2.66], [.5, 2.36], [.5, 2.2], [-.5, 2.2]], .06, .36, {}); // plough
  k.m('foeDark').cyl(.17, .19, .16, { axis: 'z', n: 12, at: [0, .86, 2.02], rot: [0, 0, 0] }); k.m('lampWarm').cyl(.15, .13, .05, { axis: 'z', n: 12, at: [0, .86, 2.12] }); k.mirror((q, S) => { headlight(q, .3, .68, 2.36, 1); q.mount('head' + S, [S === 'L' ? .1 : .1, .84, 2.2]); });
  for (const z of [-1.9, -.3]) louvres(k, 0, .995, z, .5, .46, 4); k.m('foe2').prism(rc(.5, .5), -.05, .05, { at: [0, 1.02, -.86], bevel: .03 }); annulus(k, .3, .29, .24, .24, .98, 1.08, { n: 14, at: [0, 0, -1.36], m: 'foe2' }); k.m('gun').cyl(.25, .25, .03, { at: [0, 1.0, -1.36], n: 14 });
  k.mirror(q => { q.m('heat').cyl(.07, .06, .2, { at: [.13, 1.12, -.86], n: 8, cap: 'gun' }); for (let i = 0; i < 6; i++) q.m('foe2').box(.05, .3, .1, { at: [.49, .7, -2.0 + i * .34], rot: [0, 0, .12] }); q.m('foe2').box(.07, .06, 2.1, { at: [.5, .53, -1.1] }); });
  k.mount('smoke', [0, 1.25, -.86], [0, 1, 0]).mount('ex', [.13, 1.24, -.86], [0, 1, 0]);
  k.part('fan', { pivot: [0, 1.04, -1.36] }); k.m('steel').cyl(.05, .05, .05, { at: [0, 1.04, -1.36], n: 8 }); for (let i = 0; i < 5; i++) k.at([0, 1.035, -1.36], [0, i * PI * .4, 0], r => r.m('darksteel').box(.09, .02, .19, { at: [0, 0, .13], rot: [0, 0, .5] }));
  k.part('rods', { pivot: [0, .2, 0] }); k.mirror(q => { for (const s of [1, -1]) q.m('steel').box(.05, .06, .8, { at: [.535, .2, s * 1.75] }).cyl(.055, .055, .07, { axis: 'x', n: 8, at: [.54, .2, s * 1.75 + .34] }).cyl(.055, .055, .07, { axis: 'x', n: 8, at: [.54, .2, s * 1.75 - .34] }); });
  k.part('plateL', { pivot: [.5, .9, 1.2], breakAt: .4 }).m('foe').prism(rc(.06, .8), -.17, .17, { at: [.515, .72, 1.35], rot: [0, .06, .1], bevel: .02 }); k.part('plateR', { pivot: [-.5, .9, 1.2], breakAt: .6 }).m('foe').prism(rc(.06, .8), -.17, .17, { at: [-.515, .72, 1.35], rot: [0, -.06, -.1], bevel: .02 });
  return { anim(e, P, t) { const a = (e.dist || 0) / .19; P.rods.y = Math.sin(-a) * .06; P.rods.z = Math.cos(a) * .06; P.fan.ry = running(e, t) * 9; } };
}
function cargoCar(k) {
  k.m('wood').box(.9, .03, 4.9, { at: [0, .475, 0] }); k.mirror(q => { for (let i = 0; i < 7; i++) q.m('foe').box(.06, .14, .08, { at: [.51, .47, -2.25 + i * .75] }); });
  k.part('cargoA', { pivot: [0, .5, 1.25], breakAt: .4 }); container(k, 1.25, 2.3, 'red'); k.m('stripe').box(.4, .02, .3, { at: [0, 1.13, 1.7] });
  k.part('cargoB', { pivot: [0, .5, -.7], breakAt: .6 }); container(k, -.62, 1.2, 'foe2'); k.part('cargoC', { pivot: [0, .5, -1.9], breakAt: .75 }); container(k, -1.86, 1.1, 'green'); k.m('stripe').box(.3, .02, .3, { at: [0, 1.13, -1.86] }); k.part('body'); k.mount('smoke', [0, 1, 0], [0, 1, 0]);
  return {};
}
function tankCar(k) {
  const R = (z, r) => k.ring(z, r, { y: .79, n: 12, phase: PI / 12 }); k.m('foeDark').box(.5, .12, 4.3, { at: [0, .5, 0] }); for (const z of [-1.7, -.6, .6, 1.7]) k.m('foe2').box(.86, .26, .14, { at: [0, .56, z] });
  k.m('steel').loft([R(-2.3, .16), R(-2.2, .3), R(-1.98, .39), R(1.98, .39), R(2.2, .3), R(2.3, .16)], { smooth: true }); for (const [z, m, d] of [[-1.15, 'foeMark', .3], [1.15, 'foeMark', .3], [-1.98, 'foe2', .08], [0, 'foe2', .08], [1.98, 'foe2', .08]]) k.m(m).loft([R(z - d / 2, .405), R(z + d / 2, .405)], { smooth: true });
  k.m('foeDark').cyl(.17, .15, .1, { at: [0, 1.2, 0], n: 12 }); hatch(k, 0, 1.24, 0, .11); k.m('foe2').box(.3, .03, 1.5, { at: [0, 1.19, .98] }).box(.3, .03, 1.5, { at: [0, 1.19, -.98] }); k.m('hazard').box(.2, .02, .24, { at: [0, 1.215, 1.4] });
  k.mirror(q => { q.m('steel').bar([.46, .5, .3], [.2, 1.2, .3], .045).bar([.46, .5, -.3], [.2, 1.2, -.3], .045); for (const y of [.65, .85, 1.03]) q.m('steel').box(.04, .04, .58, { at: [.46 - (y - .5) * .37, y, 0] }); q.m('foe').box(.05, .05, 4.8, { at: [.5, .52, 0] }); for (const z of [-2.35, 2.35]) q.m('foe').box(.05, .3, .05, { at: [.46, .62, z] }); });
  k.mount('smoke', [0, 1.3, 0], [0, 1, 0]); return {};
}
function gunCar(k) {
  for (const s of [1, -1]) { k.at([0, 0, 0], [0, s > 0 ? 0 : PI, 0], q => { q.m('foe').loft([q.sec(.86, .92, .36, { y: .64, c: .05, top: .84 }), q.sec(1.02, 1.0, .46, { y: .69, c: [.1, .08], top: .84 }), q.sec(2.1, 1.0, .46, { y: .69, c: [.1, .08], top: .84 }), q.sec(2.5, .8, .22, { y: .58, c: .05, top: .86 })]); hatch(q, .16, .925, 1.75, .11); q.m('foe2').prism(rc(.36, .4), -.025, .025, { at: [-.16, .925, 1.6], bevel: .015 }); hoop(q, 1.0, .85, .5, .92, 1.28, .14); q.mirror(r => { r.m('foeGlass').box(.03, .06, .24, { at: [.48, .76, 1.7], rot: [0, 0, .2] }); r.m('foe2').box(.05, .24, .3, { at: [.505, .64, 1.24], rot: [0, 0, .12] }); }); }); }
  k.mirror((q, S) => { q.part('wall' + S, { pivot: [.5, .5, 0], breakAt: S === 'L' ? .45 : .6 }); q.m('foe').prism(rc(.07, 1.66), -.12, .12, { at: [.5, .58, 0], bevel: .02 }); q.m('foeMark').box(.075, .1, .3, { at: [.502, .6, 0] }); q.part('body'); });
  k.m('foeDark').cyl(.46, .46, .06, { at: [0, .49, 0], n: 14 }); for (const z of [.66, -.66]) k.m('green').prism(rc(.3, .2), -.07, .07, { at: [.2, .55, z], bevel: .02 }); headlight(k, 0, .72, 2.4, 1); k.mount('headL', [0, .72, 2.5]).mount('smoke', [0, .8, 0], [0, 1, 0]);
  k.part('turret', { pivot: [0, .52, 0], breakAt: .85 }); flakTurret(k, .52, 1);
  return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .12, .12); } };
}
/** twin flak gun with a splinter shield: parts turret (current) and barrel, mounts muzzleL / muzzleR. y = height of the ring. Used by the gun car and the flak emplacement */
export function flakTurret(k, y, s = 1) {
  k.at([0, y, 0], [0, 0, 0], () => {
    k.m('foeDark').cyl(.36, .34, .07, { at: [0, .035, 0], n: 14 }); k.m('foe2').cyl(.26, .2, .2, { at: [0, .15, -.02], n: 8, flat: true }); k.mirror(q => { q.m('foe').box(.09, .34, .34, { at: [.3, .3, -.04], top: [.85, .6], bevel: .025 }); q.m('foeDark').cyl(.09, .09, .06, { axis: 'x', n: 10, at: [.35, .4, -.04] }); });
    k.m('foe2').prism(rc(.5, .24), -.04, .04, { at: [0, .1, -.34], bevel: .02 }); k.m('foeMark').prism(rc(.3, .1), -.05, .05, { at: [0, .2, -.37], bevel: .02 }); // gunner's platform, counterweight
    k.part('barrel', { parent: 'turret', pivot: [0, .4, -.04], breakAt: .7 }); k.m('foe2').prism(rc(.44, .42), -.1, .1, { at: [0, .4, -.1], bevel: .035 }); k.m('foe').prism(rc(.2, .34), -.03, .03, { at: [0, .52, -.12], bevel: .02 }); k.m('foeEye').box(.1, .04, .02, { at: [0, .53, .056] });
    k.mirror((q, S) => { q.m('foe').prism([[-.13, -.2], [.13, -.12], [.13, .14], [.04, .2], [-.13, .2]], -.025, .025, { axis: 'z', at: [.22, .45, .2], rot: [-.3, .3, 0] }); q.m('foeMark').box(.25, .07, .06, { at: [.22, .5, .185], rot: [-.3, .3, 0] }); q.m('gun').cyl(.056, .046, .92, { axis: 'z', n: 8, at: [.15, .4, .54] }).cyl(.074, .066, .32, { axis: 'z', n: 8, at: [.15, .4, .34] }); q.m('foeDark').cyl(.05, .085, .13, { axis: 'z', n: 8, at: [.15, .4, 1.02] }); q.m('foe2').cyl(.11, .11, .13, { axis: 'x', n: 10, at: [.21, .54, -.16] }); q.mount('muzzle' + S, [.15, .4, 1.1]); });
  }, s);
}

function landship(k) {
  const POD = [[.95, 4.05], [-4.05, -.95]], H = 1.3, PX = 1.63, PW = .8;
  // hull: long wedge with a raised keel, and the deck
  k.m('foe').loft([k.sec(-4.1, 2.0, 1.0, { y: 1.5, c: .15, top: .9 }), k.sec(-3.8, 2.7, 1.62, { y: 1.5, c: [.25, .2], top: .88, bot: .8 }), k.sec(3.0, 2.7, 1.62, { y: 1.5, c: [.25, .2], top: .88, bot: .8 }), k.sec(3.62, 2.2, 1.15, { y: 1.35, c: [.2, .16], top: .88, bot: .8 }), k.sec(4.2, 1.3, .36, { y: 1.1, c: .08 })]);
  strut(k, [0, .55, -3.4], [0, .55, 3.4], 1.7, { m: 'foeDark', h: .5, L: 1, caps: true });
  k.m('foe2').prism(rc(2.1, 1.5), -.03, .03, { at: [0, 2.32, 2.3], bevel: .02 }); for (const x of [-.55, .55]) k.m('foe').prism(rc(.7, .44), -.035, .035, { at: [x, 2.0, 3.42], rot: [.62, 0, 0], bevel: .02 }); k.m('foe2').prism(rc(1.1, .56), -.03, .03, { at: [0, 1.64, 3.93], rot: [.84, 0, 0], bevel: .02 }); for (const x of [-.36, .36]) k.m('foeMark').box(.2, .075, .57, { at: [x, 1.64, 3.93], rot: [.84, 0, 0] });
  k.m('darksteel').prism([[-1.05, 3.92], [0, 4.36], [1.05, 3.92], [1.05, 3.7], [-1.05, 3.7]], .28, .86, { bevel: .05 }); k.m('hazard').box(.5, .1, .06, { at: [.52, .7, 4.17], rot: [0, .4, 0] }).box(.5, .1, .06, { at: [-.52, .7, 4.17], rot: [0, -.4, 0] }); // ram
  // four track units
  k.mirror((q, S) => {
    for (const [i, [z0, z1]] of POD.entries()) {
      trackUnit(q, { x: PX, w: PW, z0, z1, h: H, n: 4, wheelR: .33, slopes: false }); q.m('foeDark').box(.5, .5, 1.3, { at: [1.15, .85, (z0 + z1) / 2], bevel: .08 });
      const n = 'pod' + (i ? 'B' : 'F') + S; q.part(n, { pivot: [2.0, 1.4, (z0 + z1) / 2], breakAt: { podFL: .35, podFR: .55, podBL: .7, podBR: .8 }[n] }); // armoured hood over the unit
      const a = i ? .12 : .62, b = i ? .62 : .12; q.m('foe').prism([[z0 - .06, 1.0], [z0 + a * .4, 1.36], [z1 - b * .4, 1.36], [z1 + .06, .92], [z1 + .14, 1.0], [z1 - b * .55, 1.56], [z0 + a * .55, 1.56], [z0 - .14, 1.08]], 1.18, 2.08, { axis: 'x' });
      for (let j = 0; j < 3; j++) { const z = z0 + .58 + j * .98; q.m(j === 1 ? 'foe2' : 'foe').prism(rc(.09, .9), -.28, .28, { at: [2.07, 1.12, z], rot: [0, 0, .06], bevel: .03 }); if (j !== 1) q.m('foe2').prism(rc(.7, .7), -.035, .035, { at: [1.62, 1.57, z], bevel: .02 }); } q.m('foeMark').box(.92, .1, .16, { at: [1.63, 1.55, z0 + 1.08] }); if (!i) q.m('foe2').box(.5, .06, .5, { at: [1.63, 1.27, z1 - .09], rot: [1.0, 0, 0] }); louvres(q, 1.62, 1.58, z0 + 1.56, .5, .5, 3); q.part('body');
    }
    // midships: casemate between the units, door, windows, ladder
    q.m('foe2').box(.62, 1.0, 1.7, { at: [1.5, 1.42, 0], top: [.8, .96], bevel: .08 }); q.m('foeDark').box(.05, .5, .3, { at: [1.79, 1.22, .42], rot: [0, 0, .12] }); q.m('window').box(.05, .12, .22, { at: [1.77, 1.62, .02], rot: [0, 0, .12] }).box(.05, .12, .22, { at: [1.77, 1.62, -.34], rot: [0, 0, .12] }); for (let j = 0; j < 4; j++) q.m('steel').box(.05, .04, .26, { at: [1.86, .72 + j * .18, .42] });
    q.m('foeDark').box(.7, .24, .7, { at: [1.55, 1.72, -1], bevel: .06 }); q.m('foe2').cyl(.62, .56, .3, { at: [1.78, 1.96, -1], n: 8, flat: true }); annulus(q, .5, .48, .4, .4, 2.08, 2.17, { n: 14, at: [1.78, 0, -1], m: 'darksteel' }); q.m('gun').cyl(.42, .42, .03, { at: [1.78, 2.12, -1], n: 14 }); // sponson
    headlight(q, .78, 1.68, 3.78, 2.2); q.mount('head' + S, [.78, 1.68, 3.95]); q.m('foe2').box(.3, .3, .34, { at: [.86, 1.5, 3.6], bevel: .05 });
    for (const z of [1.5, 2.1, 2.7, 3.2]) q.m('steel').box(.045, .22, .045, { at: [1.12, 2.42, z] }); q.m('steel').box(.045, .045, 1.74, { at: [1.12, 2.53, 2.35] }); // railing
    q.m('foe2').box(.36, .3, .7, { at: [.98, 2.4, -3.3], bevel: .05 }); q.m('green').prism(rc(.3, .4), -.1, .1, { at: [1.02, 2.4, -2.5], bevel: .03 });
  });
  // superstructure, red bands
  k.m('foe').loft([k.sec(-2.95, 1.5, .8, { y: 2.7, c: .12, top: .86 }), k.sec(-2.6, 2.1, 1.16, { y: 2.85, c: [.2, .16], top: .84 }), k.sec(.7, 2.1, 1.16, { y: 2.85, c: [.2, .16], top: .84 }), k.sec(1.45, 1.7, .66, { y: 2.58, c: [.14, .12], top: .86 })]);
  hoop(k, 2.12, 1.76, 2.3, 3.36, -2.2, .24, 'foeMark', .03); hoop(k, 2.4, 2.24, 2.2, 2.31, 1.72, .2, 'foeMark', .03);
  k.mirror(q => { for (let i = 0; i < 4; i++) q.m('foe2').prism(rc(.09, .5), -.28, .28, { at: [1.01, 2.8, -1.72 + i * .62], rot: [0, 0, .16], bevel: .03 }); for (let i = 0; i < 3; i++) q.m('window').box(.05, .1, .2, { at: [.985, 3.17, -1.42 + i * .62], rot: [0, 0, .16] }); q.m('foe2').prism(rc(.5, .5), -.03, .03, { at: [.52, 3.44, -2.2 + .75], bevel: .02 }); });
  k.m('foe2').prism(rc(1.24, .66), -.045, .045, { at: [0, 3.19, 1.09], rot: [.62, 0, 0], bevel: .02 }); k.at([0, 3.19, 1.09], [.62, 0, 0], q => { for (let a = 0; a < 8; a++) { const x = (a % 4 - 1.5) * .29, z = a < 4 ? -.15 : .15; q.m('gun').box(.25, .05, .25, { at: [x, .04, z] }); q.m('foe').box(.19, .05, .2, { at: [x, .062, z] }); } q.m('foeMark').box(1.26, .05, .05, { at: [0, .045, 0] }); }); // missile cells
  k.m('foeEye').box(.5, .1, .06, { at: [0, 2.72, 1.44] });
  // bridge with a visor roof and wings
  k.m('foe2').box(1.5, .5, 1.1, { at: [0, 3.6, -.1], top: [.92, .9], bevel: .06 }); k.m('foe').loft([k.sec(-.82, 1.4, .1, { y: 3.92, c: .03 }), k.sec(-.6, 1.72, .16, { y: 3.92, c: .05, top: .9 }), k.sec(.42, 1.72, .16, { y: 3.92, c: .05, top: .9 }), k.sec(.66, 1.4, .08, { y: 3.88, c: .03 })]);
  k.windows([0, 3.68, .46], '+z', 5, .27, .2, .16).windows([.735, 3.68, -.1], '+x', 3, .3, .22, .16).windows([-.735, 3.68, -.1], '-x', 3, .3, .22, .16); k.mirror(q => { q.m('foe').prism(rc(.5, .46), -.1, .1, { at: [.95, 3.5, .12], bevel: .05 }); q.m('foeDark').cyl(.1, .1, .16, { at: [1.02, 3.66, .12], n: 8 }); q.m('lampWarm').box(.12, .1, .03, { at: [1.02, 3.67, .22] }); q.m('gun').box(.06, 1.0, .06, { at: [.62, 4.4, -.56], rot: [-.1, 0, .08] }); });
  k.m('foeMark').box(.3, .04, 1.0, { at: [.42, 4.005, -.08] }); hatch(k, -.36, 4.0, -.1, .16); k.m('foe2').cyl(.46, .36, .26, { at: [0, 3.52, -1.8], n: 8, flat: true }); // seat of the mast
  k.m('foe2').cyl(.92, .84, .22, { at: [0, 2.38, 2.6], n: 12, flat: true }); annulus(k, .78, .76, .64, .64, 2.47, 2.56, { n: 16, at: [0, 0, 2.6], m: 'darksteel' }); k.m('gun').cyl(.66, .66, .03, { at: [0, 2.51, 2.6], n: 16 });
  louvres(k, 0, 2.32, -3.42, 1.1, .7, 6); k.m('foeDark').prism(rc(1.3, .1), -.25, .25, { at: [0, 1.5, -4.12], bevel: .03 }); k.mirror(q => { q.m('lampRed').box(.14, .1, .04, { at: [.8, 1.5, -4.14] }); });
  k.part('stacks', { pivot: [0, 2.35, -3.0], breakAt: .5 }); k.mirror((q, S) => { q.at([.62, 2.3, -3.2], [-.35, 0, -.12], r => { r.m('heat').cyl(.2, .17, 1.05, { at: [0, .5, 0], n: 10, cap: 'gun' }); r.m('foe2').cyl(.25, .24, .5, { at: [0, .3, 0], n: 8, flat: true }); r.m('foeMark').cyl(.2, .2, .09, { at: [0, .82, 0], n: 10 }); }); q.mount(S === 'L' ? 'smoke1' : 'smoke2', [.74, 3.32, -3.55], [0, 1, -.3]); }); k.mount('smoke', [.74, 3.32, -3.55], [0, 1, -.3]);
  // main turret: two heavy guns
  const tur = (n, eye, x, y, z, S, br, build) => { k.part(n, { pivot: [x, y, z] }); build.t(); k.part(n + '_g', { parent: n, pivot: [x, y + build.py, z + build.pz] }); build.g(); k.part(eye, { parent: n, pivot: [x, y, z] }); build.e(); };
  tur('turretF', 'eyeF', 0, 2.54, 2.6, 1, 0, { py: .42, pz: .4,
    t() { k.m('foeDark').cyl(.7, .7, .1, { at: [0, 2.58, 2.6], n: 14 }); k.m('foe').loft([k.sec(-1.02, .9, .4, { y: .42, c: .08, top: .85 }), k.sec(-.8, 1.3, .6, { y: .42, c: [.2, .15], top: .82 }), k.sec(.05, 1.5, .64, { y: .44, c: [.22, .15], top: .8 }), k.sec(.55, 1.16, .5, { y: .4, c: [.18, .12], top: .82 }), k.sec(.8, .7, .26, { y: .36, c: .05, top: .9 })], { at: [0, 2.54, 2.6] }); k.mirror(q => { q.m('foe2').box(.24, .3, .74, { at: [.66, 2.94, 2.8], rot: [0, -.42, 0], bevel: .06 }); q.m('foeMark').box(.3, .05, .3, { at: [.36, 3.31, 2.1] }); }); hatch(k, .3, 3.31, 2.52, .15); k.m('foe2').prism(rc(.36, .4), -.08, .08, { at: [-.3, 3.36, 2.5], bevel: .04 }).prism(rc(1.0, .2), -.16, .16, { at: [0, 2.96, 1.5], bevel: .05 }); },
    g() { k.mirror((q, S) => { q.m('foe2').box(.34, .34, .44, { at: [.27, 2.96, 3.24], bevel: .07 }); q.m('gun').cyl(.12, .095, 1.5, { axis: 'z', n: 10, at: [.27, 2.96, 4.1] }).cyl(.15, .15, .5, { axis: 'z', n: 10, at: [.27, 2.96, 3.68] }); q.m('foeMark').cyl(.115, .115, .1, { axis: 'z', n: 10, at: [.27, 2.96, 4.4] }); q.m('foeDark').prism(rc(.28, .28), -.1, .1, { at: [.27, 2.96, 4.88], bevel: .05 }); q.mount(S === 'L' ? 'turretF_m' : 'turretF_m2', [.27, 2.96, 5.05]); }); },
    e() { k.m('foeEye').box(.24, .08, .04, { at: [-.3, 3.38, 2.71] }); } });
  for (const [n, eye, x] of [['turretL', 'eyeL', -1.78], ['turretR', 'eyeR', 1.78]]) tur(n, eye, x, 2.16, -1, 1, 0, { py: .36, pz: .1,
    t() { k.m('foeDark').cyl(.45, .45, .08, { at: [x, 2.19, -1], n: 12 }); k.m('foe').loft([k.sec(-.52, .5, .34, { y: .34, c: .06, top: .85 }), k.sec(-.36, .74, .46, { y: .34, c: .12, top: .82 }), k.sec(.16, .78, .46, { y: .34, c: .12, top: .82 }), k.sec(.44, .5, .24, { y: .3, c: .05, top: .88 })], { at: [x, 2.16, -1] }); k.m('foeMark').box(.52, .05, .14, { at: [x, 2.735, -1.24] }); hatch(k, x + .1, 2.735, -1.02, .1); k.m('foe2').prism(rc(.4, .14), -.12, .12, { at: [x, 2.5, -1.56], bevel: .03 }); },
    g() { for (const s of [1, -1]) { const u = x + s * .14; k.m('foe2').prism(rc(.17, .3), -.1, .1, { at: [u, 2.52, -.62], bevel: .04 }); k.m('gun').cyl(.066, .055, .8, { axis: 'z', n: 8, at: [u, 2.52, -.12] }).cyl(.085, .085, .24, { axis: 'z', n: 8, at: [u, 2.52, -.34] }); k.m('foeDark').cyl(.06, .095, .14, { axis: 'z', n: 8, at: [u, 2.52, .32] }); k.mount(n + (s > 0 ? '_m' : '_m2'), [u, 2.52, .42]); } },
    e() { k.m('foeDark').prism(rc(.18, .18), -.06, .06, { at: [x - .16, 2.76, -.88], bevel: .03 }); k.m('foeEye').box(.13, .06, .03, { at: [x - .16, 2.77, -.78] }); } });
  // radar mast: a long array and a dish back to back
  k.part('mast', { pivot: [0, 3.6, -1.8] }); k.m('foeDark').cyl(.2, .14, .36, { at: [0, 3.76, -1.8], n: 10 }); k.m('foe').prism(rc(1.62, .12), -.28, .28, { at: [0, 4.12, -1.62], rot: [-.22, 0, 0], bevel: .04 }); k.m('foeDark').box(1.48, .42, .04, { at: [0, 4.14, -1.55], rot: [-.22, 0, 0] }); for (let i = -3; i < 4; i++) k.m('foe2').box(.05, .44, .06, { at: [i * .21, 4.14, -1.545], rot: [-.22, 0, 0] });
  k.m('foeMark').box(1.66, .09, .14, { at: [0, 4.41, -1.69], rot: [-.22, 0, 0] }); k.m('foe2').box(.3, .3, .3, { at: [0, 4.05, -1.86], bevel: .05 }); k.at([0, 4.1, -2.12], [-PI / 2 + .3, 0, 0], q => { q.m('foe').cyl(.12, .36, .16, { n: 12, at: [0, .06, 0], cap: 'foeDark' }); q.m('steel').cyl(.03, .03, .26, { n: 6, at: [0, .24, 0] }); });
  k.part('eyeM', { parent: 'mast', pivot: [0, 4.4, -1.8] }).m('lampRed').box(.1, .12, .1, { at: [0, 4.36, -1.84] });
  // moving cleats: front slopes run down, rear slopes run up
  const hh = H * .5, slope = (n, f) => { k.part(n); for (const [z0, z1] of POD) { const A = f > 0 ? [z1 - hh * .95, 0] : [z0 + hh * .95, 0], B = f > 0 ? [z1, H * .6] : [z0, H * .6], dz = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dz, dy), a = -Math.atan2(dy, dz * f) * f; k.mirror(q => { for (let i = 0; i < 4; i++) { const u = (.05 + i * CL) / L; q.m('darksteel').box(PW * .94, .1, .075, { at: [PX, A[1] + dy * u, A[0] + dz * u], rot: [a, 0, 0] }); } }); } };
  const CL = .21; slope('treadF', 1); slope('treadB', -1); const sl = Math.hypot(hh * .95, H * .6), uz = hh * .95 / sl, uy = H * .6 / sl;
  return { anim(e, P, t) {
    const w = e.wreck || 0; for (const n of ['turretF', 'turretL', 'turretR']) {
      const c = (e.comps && e.comps[n]) || {}, dead = c.dead || w > .3, T = P[n], G = P[n + '_g'], big = n === 'turretF' ? 1 : .6; T.ry = c.aim ?? e.aim ?? 0;
      if (dead) { G.rx = .2; T.rz = n === 'turretL' ? .16 : -.13; T.rx = .07; T.y = -.05 * big; P['eye' + n[6]].hide = true; } else { const p = c.aimP ?? e.aimP ?? 0, r = (c.recoil ?? e.recoil ?? 0) * .26 * big; G.rx = -p; G.y = -r * Math.sin(p); G.z = -r * Math.cos(p); }
    }
    const m = e.comps && e.comps.mast; if ((m && m.dead) || w > .3) { P.mast.ry = .7 + (e.seed || 0) * 3; P.mast.rx = .34; P.mast.rz = .5; P.mast.y = -.12; P.eyeM.hide = true; } else P.mast.ry = running(e, t) * .9;
    const d = (((e.dist || 0) % CL) + CL) % CL; P.treadF.z = -uz * d + uz * CL * .5; P.treadF.y = -uy * d + uy * CL * .5; P.treadB.z = -uz * (d - CL * .5); P.treadB.y = uy * (d - CL * .5);
  } };
}
