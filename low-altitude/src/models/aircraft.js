// Aircraft: the player's strike fighter, the hostile air force and the friendly carrier transport. Origin = centre of gravity, nose = +z, LEFT = +x.
// The hero is the only machine with FORWARD-swept wings; everything hostile is swept back, wedge-nosed, banded in oxide red.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, { sin, cos, PI } = Math;

// ------------------------------------------------------------------ helpers
/** faceted fuselage section, 10 points: chine edge (w, y) of half thickness e, shoulder s, top t, belly b (each [half width, height]) */
const hull = (z, w, y, s, t, b, e = .014) => [[w, y - e, z], [w, y + e, z], [s[0], s[1], z], [t[0], t[1], z], [-t[0], t[1], z], [-s[0], s[1], z], [-w, y + e, z], [-w, y - e, z], [-b[0], b[1], z], [b[0], b[1], z]];
/** moves the points of a section along z by height: raked intakes and nozzles. a = shift of the lowest, b = of the highest point */
const rake = (sec, a, b) => { let lo = 1e9, hi = -1e9; for (const p of sec) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } return sec.map(p => [p[0], p[1], p[2] + a + (b - a) * (p[1] - lo) / (hi - lo)]); };
/** closed plate: a convex top outline (any winding) in space and its thickness downward */
function slab(k, pts, d, o = {}) {
  let ny = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; ny += p[2] * q[0] - p[0] * q[2]; }); const T = ny < 0 ? [...pts].reverse() : pts, B = T.map(p => [p[0], p[1] - d, p[2]]), n = T.length;
  k.face(T, o); k.face([...B].reverse(), o.under ? { m: o.under } : o); for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.face([B[i], B[j], T[j], T[i]], o.side ? { m: o.side } : o); } return k;
}
/** flat rectangular plate lying on height y (its top): x0..x1, z0..z1 */
const plate = (k, x0, x1, z0, z1, y, d, m, o = {}) => slab(k, [[x0, y, z0], [x1, y, z0], [x1, o.y1 ?? y, z1], [x0, o.y1 ?? y, z1]], d, { m, ...o });
/** a point on the upper skin of a kit.wing(): x = station, u = 0 leading .. 1 trailing edge */
function on(st, x, u, lift = 0) {
  let i = 0; while (i < st.length - 2 && x > st[i + 1][0]) i++; const a = st[i], b = st[i + 1], f = (x - a[0]) / (b[0] - a[0]), g = j => (a[j] || 0) + ((b[j] || 0) - (a[j] || 0)) * f, v = u < .28 ? .12 + .88 * u / .28 : u < .72 ? 1 - .1 * (u - .28) / .44 : .9 - .8 * (u - .72) / .28;
  return [x, g(4) + v * g(3) / 2 + lift, g(1) + (g(2) - g(1)) * u];
}
/** panel, band or hinge line that follows the upper skin of a wing between two stations and two chord fractions */
function skin(k, st, x0, x1, u0, u1, m, lift = .014) {
  const X = [x0, ...st.map(s => s[0]).filter(x => x > x0 + .01 && x < x1 - .01), x1], U = [u0, ...[.28, .72].filter(u => u > u0 + .01 && u < u1 - .01), u1];
  for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < U.length; j++) slab(k, [on(st, X[i], U[j], lift), on(st, X[i + 1], U[j], lift), on(st, X[i + 1], U[j + 1], lift), on(st, X[i], U[j + 1], lift)], .03, { m });
  return k;
}
/** armour plate that follows the side of a hull() loft between z0 and z1. i = 1: chine to shoulder, 2: shoulder to top; v0..v1 = part of that strip */
function clad(k, secs, i, v0, v1, z0, z1, m, lift = .03) {
  const S = [...secs].sort((a, b) => a[0][2] - b[0][2]), at = (z, v) => { let j = 0; while (j < S.length - 2 && z > S[j + 1][0][2]) j++; const A = S[j], B = S[j + 1], f = (z - A[0][2]) / (B[0][2] - A[0][2]), q = n => [A[n][0] + (B[n][0] - A[n][0]) * f, A[n][1] + (B[n][1] - A[n][1]) * f], a = q(i), b = q(i + 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [a[0] + dx * v + dy / l * lift, a[1] + dy * v - dx / l * lift, z]; };
  const Z = [z0, ...S.map(q => q[0][2]).filter(z => z > z0 + .02 && z < z1 - .02), z1]; for (let j = 0; j + 1 < Z.length; j++) slab(k, [at(Z[j], v0), at(Z[j], v1), at(Z[j + 1], v1), at(Z[j + 1], v0)], lift + .05, { m }); return k;
}
/** ring-shaped duct around the y axis */
function duct(k, R, r, y0, y1, o = {}) { // seg(i) -> material of segment i or null
  const n = o.n || 16, b = o.bevel ?? .05, P = (i, q, y) => { const a = (i + .5) / n * PI * 2; return [sin(a) * q, y, cos(a) * q]; }, prof = [[R - b, y0], [R, y0 + b], [R, y1 - b], [R - b, y1], [r + b * .6, y1], [r, y1 - b], [r, y0]], sg = o.seg || (() => null);
  return k._in(o, () => { for (let i = 0; i < n; i++) for (let j = 0; j < prof.length; j++) { const p = prof[j], q = prof[(j + 1) % prof.length]; k.face([P(i, p[0], p[1]), P(i + 1, p[0], p[1]), P(i + 1, q[0], q[1]), P(i, q[0], q[1])], sg(i) ? { m: sg(i) } : j > 3 ? { m: o.inner || o.m || k.mat } : o); } });
}
/** missile lying along z: tip at z + l / 2 */
function missile(k, x, y, z, l, r, body, tip) { k.m(body).cyl(r, r, l * .74, { axis: 'z', at: [x, y, z - l * .13], n: 6 }).m(tip).cyl(r, r * .2, l * .26, { axis: 'z', at: [x, y, z + l * .37], n: 6 }).m(body).box(r * 4.6, r * .5, l * .16, { at: [x, y, z - l * .4] }); return k; }
const show = (P, on, ...n) => { for (const q of n) P[q].hide = !on; };

// ------------------------------------------------------------------ the player's fighter
function fighter(k) {
  // fuselage: needle nose, chines that widen into the intakes, spine that ends in a sting between the nozzles
  k.m('hero').loft([
    hull(-1.12, .05, .03, [.04, .055], [.02, .07], [.03, -.01]), hull(-.9, .11, .02, [.09, .08], [.045, .115], [.07, -.08]), hull(-.35, .3, -.01, [.14, .13], [.06, .19], [.2, -.15]), hull(.12, .3, -.02, [.15, .12], [.065, .2], [.18, -.15]),
    hull(.44, .235, -.02, [.14, .095], [.07, .15], [.11, -.12]), hull(.8, .15, -.02, [.1, .065], [.045, .095], [.075, -.095]), hull(1.06, .085, -.02, [.055, .03], [.025, .05], [.045, -.065]), hull(1.25, .022, -.025, [.016, -.005], [.008, 0], [.012, -.045])]);
  // slate-blue nose cap, anti-glare strip and spine
  k.m('hero2').loft([hull(1.04, .1, -.02, [.066, .038], [.031, .061], [.053, -.072], .02), hull(1.262, .026, -.025, [.02, 0], [.012, .006], [.015, -.048])]);
  k.loft([k.sec(-.98, .07, .07, { y: .1, c: .02 }), k.sec(-.5, .13, .1, { y: .165, c: .035 }), k.sec(.1, .15, .1, { y: .19, c: .04 }), k.sec(.3, .16, .1, { y: .175, c: .04 })]);
  k.m('heroDark'); for (const z of [-.02, -.14, -.26]) k.box(.1, .02, .05, { at: [0, .24 + (z + .02) * .06, z] }); // cooling grille on the spine
  plate(k, -.03, .03, -.62, -.42, .222, .03, 'heroMark', { y1: .232 });
  // canopy with frame
  const C = [[.27, .1, .2, .05], [.4, .115, .245, .05], [.58, .11, .235, .045], [.86, .05, .11, .02]].map(([z, w, y, t]) => [[w, .08, z], [w * .92, y - .055, z], [t, y, z], [-t, y, z], [-w * .92, y - .055, z], [-w, .08, z]]);
  k.m('canopy').loft(C); k.m('hero2'); for (const [i, f] of [[1, 0], [2, .15]]) { const a = C[i], b = C[Math.min(3, i + 1)], q = a.map((p, j) => p.map((v, c) => v + (b[j][c] - v) * f)), g = z => q.map(p => [p[0] * 1.09, p[1] + .014, z]); k.loft([g(q[0][2] - .02), g(q[0][2] + .02)]); }
  k.mirror((q, s) => {
    q.part('body'); // (the second pass would otherwise continue in the last part of the first)
    // chine panel beside the canopy
    slab(q, [[.12, .118, .3], [.2, .055, .3], [.165, .042, .62], [.115, .085, .62]], .04, { m: 'hero2' });
    // nacelle: raked intake, faceted trunk
    const N = [[-.94, .2, .2, .25, 0], [-.7, .25, .24, .25, 0], [-.05, .26, .25, .25, -.005], [.24, .24, .24, .265, -.02]].map(([z, w, h, x, y]) => q.sec(z, w, h, { x, y, c: [.065, .06] })); N[3] = rake(N[3], .16, -.06);
    q.m('hero').loft(N); const lip = rake(q.sec(.235, .27, .27, { x: .27, y: -.02, c: [.08, .07] }), .165, -.065); q.m('hero2').loft([lip.map(p => [p[0], p[1], p[2] - .08]), lip], { capEnd: 'heroDark' });
    // under the doors and armour of the nacelle top: launch bay, machinery bay, brake well
    plate(q, .175, .325, -.13, .115, .13, .03, 'heroDark'); q.m('heroMark').cyl(.03, .008, .09, { axis: 'z', at: [.25, .128, .06], n: 6 }); q.m('stripe').cyl(.03, .03, .13, { axis: 'z', at: [.25, .128, -.05], n: 6 });
    plate(q, .17, .33, -.5, -.18, .13, .03, 'heroDark'); q.m('copper').cyl(.02, .02, .26, { axis: 'z', at: [.21, .132, -.34], n: 6 }); q.m('steel').box(.06, .03, .09, { at: [.28, .132, -.27] }).box(.06, .03, .08, { at: [.28, .132, -.41] });
    plate(q, .18, .32, -.82, -.56, .124, .03, 'heroDark');
    // wing root glove, tail boom that carries the fin
    q.m('hero').prism([[.32, .16], [.4, .05], [.44, -.1], [.45, -.88], [.4, -1.04], [.32, -.98]], -.05, .05, { bevel: .03 });
    q.m('hero2').box(.09, .06, .36, { at: [.405, .06, -.82], bevel: .025 });
    q.mount('msl' + s, [.25, .2, .1], [0, .12, 1]).mount('thr' + s, [.46, 0, -.5], [1, 0, 0]);
    q.part('nozzle' + s, { pivot: [.25, 0, -.92] }).m('heroDark'); // raked two-dimensional nozzle: the short upper lip shows the glow from above
    const Z = (z, w, h, a = 0, b = 0) => rake(q.sec(z, w, h, { x: .25, c: [.05, .05] }), a, b);
    q.loft([Z(-1.2, .19, .17, -.05, .11), Z(-1.03, .22, .21), Z(-.9, .18, .18)]); q.m('heroGlow').loft([Z(-1.21, .135, .115, -.045, .1), Z(-1.18, .135, .115, -.045, .1)]); q.m('steel').box(.235, .22, .05, { at: [.25, 0, -1.0], bevel: .05 }); q.mount('ex' + s, [.25, 0, -1.22], [0, 0, -1]);
    q.part('brake' + s, { pivot: [.25, .13, -.56] }); plate(q, .17, .33, -.83, -.555, .148, .025, 'hero', { under: 'heroMark' }); plate(q, .2, .3, -.64, -.61, .158, .02, 'hero2');
    q.part('hatch' + s, { pivot: [.33, .13, 0] }); plate(q, .165, .335, -.145, .125, .154, .025, 'hero2', { under: 'heroMark' });
    q.part('panel' + (s === 'L' ? 1 : 2), { pivot: [.25, .14, -.34], breakAt: s === 'L' ? .3 : .45 }).m('hero').box(.19, .045, .375, { at: [.25, .14, -.35], bevel: .015 });
    // forward-swept wing
    const W = [[.38, .14, -.78, .085, 0], [.54, .03, -.64, .075, 0], [.98, .44, .05, .045, .01]], F = [[.565, -.6, -.745, .032, 0], [.935, -.01, -.115, .022, .008]];
    q.part('wing' + s, { pivot: [.4, 0, -.3], breakAt: .75 }).m('hero').wing(W);
    skin(q, W, .82, .9, .02, .97, 'heroMark'); skin(q, W, .56, .7, .42, .6, 'steel'); q.m('heroDark').bar([.565, .008, -.6], [.93, .016, -.015], .03);
    q.box(.06, .06, .34, { at: [.72, -.05, .04], bevel: .015 });
    q.m('hero2').loft([q.sec(-.12, .04, .04, { x: .995, y: .01 }), q.sec(-.04, .06, .07, { x: .995, y: .01 }), q.sec(.4, .06, .07, { x: .995, y: .01 }), q.sec(.56, .02, .02, { x: .995, y: .01 })]); q.m('nav' + s).box(.05, .03, .08, { at: [1.0, .045, .36] }); q.mount('nav' + s, [1.03, .03, .36], [1, 0, 0]);
    q.part('aileron' + s, { parent: 'wing' + s, pivot: [.75, 0, -.3] }).m('hero2').wing(F);
    q.part('fin' + s, { pivot: [.41, .06, -.8], breakAt: s === 'L' ? .55 : 0 }).m('hero').wing([[.05, -.54, -1.04, .06, .41], [.3, -.86, -1.14, .035, .57]], { up: true, edge: 'hero2' }).wing([[.26, -.8, -1.16, .05, .545], [.34, -.92, -1.18, .035, .597]], { up: true, m: 'heroMark' });
    q.part('canard' + s, { pivot: [.18, 0, .56] }).m('hero').wing([[.15, .74, .42, .045, 0], [.5, .47, .36, .025, .02]], { edge: 'hero2' });
    q.part('gun' + s, { pivot: [.43, -.03, .1] }).m('heroDark').box(.09, .1, .34, { at: [.43, -.03, .1], bevel: .03 }).m('gun').cyl(.028, .026, .26, { axis: 'z', at: [.43, -.03, .38], n: 8 }).cyl(.04, .04, .06, { axis: 'z', at: [.43, -.03, .49], n: 8 }).mount('gun' + s + '_m', [.43, -.03, .54]);
    // upgrades
    q.part('gun2' + s, { parent: 'wing' + s, pivot: [.72, -.08, .1] }).m('hero2').loft([q.sec(-.3, .06, .06, { x: .72, y: -.08 }), q.sec(-.12, .13, .13, { x: .72, y: -.08 }), q.sec(.3, .13, .13, { x: .72, y: -.08 }), q.sec(.42, .09, .09, { x: .72, y: -.08 })]); for (const x of [.695, .745]) q.m('gun').cyl(.02, .02, .22, { axis: 'z', at: [x, -.08, .5], n: 6 }); q.m('heroMark').box(.135, .135, .04, { at: [.72, -.08, .27], bevel: .03 }); q.mount('gun2' + s + '_m', [.72, -.08, .63]);
    q.part('rack' + s, { parent: 'wing' + s, pivot: [.88, -.06, .2] }).m('heroDark').box(.13, .04, .3, { at: [.88, -.05, .22] }); for (const x of [.845, .925]) missile(q, x, -.075, .3, .62, .03, 'white', 'heroMark');
  });
  // gun camera and landing gear
  k.part('body').m('heroDark').box(.09, .05, .12, { at: [0, -.12, .66], bevel: .02 }).mount('bomb', [0, -.24, -.2], [0, -1, 0]).mount('smoke', [.2, .14, -.6], [0, .4, -1]);
  k.part('pod', { pivot: [0, -.16, -.4] }).m('heroDark').loft([k.sec(-.8, .2, .06, { y: -.18 }), k.sec(-.6, .34, .14, { y: -.19 }), k.sec(-.1, .34, .14, { y: -.19 }), k.sec(.12, .2, .06, { y: -.17 })]);
  k.mirror(q => { q.m('hero2').loft([q.sec(-1.06, .07, .06, { x: .54, y: -.09 }), q.sec(-.92, .15, .14, { x: .54, y: -.09 }), q.sec(-.3, .15, .14, { x: .54, y: -.09 }), q.sec(.02, .05, .05, { x: .54, y: -.09 })]); q.m('heroMark').box(.156, .146, .05, { at: [.54, -.09, -.86], bevel: .04 }); });
  k.part('armor', { pivot: [0, .2, -.2] }).m('white').box(.2, .05, .3, { at: [0, .235, -.17], bevel: .02, top: [.8, .9] }).box(.17, .05, .22, { at: [0, .215, -.46], bevel: .02, top: [.8, .9] }); k.mirror(q => q.prism([[.4, .1], [.5, -.06], [.53, -.44], [.4, -.46]], .04, .09, { bevel: .02 }));
  k.part('boosters', { pivot: [0, .12, -.9] }).m('hero2').loft([k.sec(-1.12, .15, .13, { y: .15, c: .04 }), k.sec(-.8, .16, .14, { y: .17, c: .04 }), k.sec(-.62, .08, .06, { y: .2, c: .02 })]); k.m('heroDark').loft([rake(k.sec(-1.24, .13, .11, { y: .15, c: .03 }), -.03, .05), k.sec(-1.08, .15, .13, { y: .15, c: .04 })]); k.m('heroGlow').loft([rake(k.sec(-1.25, .09, .07, { y: .15, c: .02 }), -.026, .046), rake(k.sec(-1.22, .09, .07, { y: .15, c: .02 }), -.026, .046)]); k.mount('exB', [0, .15, -1.26], [0, 0, -1]);
  k.part('gear', { pivot: [0, -.1, 0] }).m('steel').box(.04, .28, .04, { at: [0, -.22, .62] }).m('rubber').cyl(.06, .06, .05, { axis: 'x', at: [0, -.36, .62], n: 10 }); k.mirror(q => q.m('steel').box(.05, .26, .05, { at: [.3, -.21, -.34] }).m('rubber').cyl(.075, .075, .07, { axis: 'x', at: [.33, -.345, -.34], n: 10 }));
  return { anim(e, P) {
    const u = e.up || {}, b = clamp(e.bank || 0, -1, 1), v = clamp((e.vy || 0) / 5, -1, 1), s = clamp((e.speed || 0) / 16, 0, 1), o = e.open || 0, br = e.brake || 0, g = e.gear || 0, rc = (e.recoil || 0) * .09;
    P.wingL.ry = -.05 * s; P.wingR.ry = .05 * s; P.wingL.rz = .03 - .07 * s; P.wingR.rz = -.03 + .07 * s;
    const al = -b * .42 + v * .2, ar = b * .42 + v * .2; P.aileronL.rx = al * .53; P.aileronL.rz = al * .85; P.aileronR.rx = ar * .53; P.aileronR.rz = -ar * .85; // turned about the swept hinge line
    P.finL.ry = P.finR.ry = -b * .16; P.canardL.rx = -v * .3 - b * .14 - br * .5; P.canardR.rx = -v * .3 + b * .14 - br * .5;
    P.nozzleL.rx = clamp(v * .3 - b * .16, -.4, .4); P.nozzleR.rx = clamp(v * .3 + b * .16, -.4, .4); P.brakeL.rx = P.brakeR.rx = br * 1.05; P.hatchL.rz = -o * 1.9; P.hatchR.rz = o * 1.9;
    P.gunL.z = P.gunR.z = -rc; P.gun2L.z = P.gun2R.z = -rc * .8; P.gear.hide = !(g > 0); P.gear.y = (1 - g) * .22;
    const two = n => (u[n] || 0) >= 2; show(P, two('cannon'), 'gun2L', 'gun2R'); show(P, two('missile'), 'rackL', 'rackR'); show(P, two('bomb'), 'pod'); show(P, two('hull'), 'armor'); show(P, two('engine'), 'boosters');
  } };
}
// ------------------------------------------------------------------ the hostile air force: wedges, chamfers, oxide-red wing bands, amber sensor strips, dark bays, orange engines
/** raked slab engine: short upper lip so that the fire is seen from above. z = end of the nozzle */
function foeJet(k, x, y, z, w, h, l = .3) {
  const Z = (zz, a, b, u = 0, v = 0) => rake(k.sec(zz, a, b, { x, y, c: Math.min(w, h) * .22 }), u, v), r = h * .7; k.m('foeDark').loft([Z(z + r * .3, w * .86, h * .84, -r * .3, r * .7), Z(z + l * .6, w, h), Z(z + l, w * .84, h * .84)]);
  k.m('foeGlow').loft([Z(z + r * .3 - .012, w * .6, h * .56, -r * .24, r * .56), Z(z + r * .3 + .03, w * .6, h * .56, -r * .24, r * .56)]);
}
/** raked intake box: dark mouth looking up and forward */
function foeIntake(k, x, y, z0, z1, w, h, m = 'foe', w0 = w * .9) {
  const c = Math.min(w, h) * .26, F = (zz, a, b) => rake(k.sec(zz, a, b, { x, y, c }), h * .45, -h * .35); k.m(m).loft([k.sec(z0, w0, h * .84, { x, y, c }), k.sec(z0 + (z1 - z0) * .3, w, h, { x, y, c }), F(z1, w, h)]);
  k.m('foeDark').loft([F(z1 - .02, w * .72, h * .68), F(z1 + .014, w * .72, h * .68)]);
}
/** amber sensor strip in a dark housing */
const visor = (k, y, z, w, tilt = -.6, h = .05) => k.m('foeDark').box(w + .06, h + .04, .06, { at: [0, y, z], rot: [tilt, 0, 0] }).m('foeEye').box(w, h, .06, { at: [0, y + .012, z + .014], rot: [tilt, 0, 0] });

function interceptor(k) { // a barbed arrowhead: wing tips are the rearmost points
  k.m('foe').loft([hull(-.74, .12, 0, [.1, .08], [.05, .11], [.08, -.09]), hull(-.1, .17, -.01, [.12, .1], [.06, .15], [.12, -.12]), hull(.35, .15, -.01, [.11, .08], [.055, .13], [.1, -.1]), hull(.8, .1, -.02, [.07, .03], [.035, .06], [.06, -.08]), hull(1.075, .04, -.03, [.028, -.01], [.016, .002], [.022, -.055])]);
  k.m('foeMark').loft([hull(.86, .1, -.022, [.068, .028], [.034, .056], [.056, -.078], .02), hull(.94, .084, -.025, [.057, .016], [.028, .04], [.047, -.07], .02)]); visor(k, .072, .76, .09, -.35, .04);
  k.m('foeGlass').loft([k.sec(.26, .13, .08, { y: .13, c: .03 }), k.sec(.42, .14, .09, { y: .13, c: .04, top: .6 }), k.sec(.66, .06, .04, { y: .085, c: .015 })]); k.m('foe2').loft([k.sec(-.3, .07, .05, { y: .15, c: .02 }), k.sec(.1, .13, .1, { y: .15, c: .035 }), k.sec(.27, .14, .1, { y: .145, c: .035 })]); k.m('foeDark').box(.15, .03, .03, { at: [0, .172, .43] });
  plate(k, -.05, .05, -.68, -.36, .15, .04, 'foeDark'); for (const z of [-.42, -.52, -.62]) k.m('foe2').box(.11, .02, .035, { at: [0, .153, z] });
  k.mount('smoke', [0, .12, -.6], [0, .5, -1]);
  k.mirror((q, s) => {
    q.part('body'); foeIntake(q, .175, 0, -.42, .24, .14, .17, 'foe2'); q.m('gun').cyl(.022, .022, .36, { axis: 'z', at: [.27, -.04, .3], n: 6 }).cyl(.034, .034, .06, { axis: 'z', at: [.27, -.04, .45], n: 6 }); q.m('foeDark').box(.08, .08, .3, { at: [.27, -.035, .02], bevel: .02 }); q.mount('gun' + s + '_m', [.27, -.04, .5]);
    const W = [[.12, .36, -.64, .075, 0], [.46, -.18, -.7, .055, 0], [.85, -.74, -1.07, .03, .01]];
    q.part('wing' + s, { pivot: [.2, 0, -.3], breakAt: s === 'L' ? .5 : .75 }).m('foe').wing(W); skin(q, W, .56, .7, .02, .97, 'foeMark'); skin(q, W, .27, .45, .4, .66, 'foe2'); skin(q, W, .3, .54, .8, .95, 'foeDark'); q.m('foeDark').loft([q.sec(-1.07, .03, .04, { x: .835, y: .01 }), q.sec(-.72, .04, .05, { x: .835, y: .01 }), q.sec(-.5, .015, .015, { x: .835, y: .01 })]);
  });
  k.part('fin', { pivot: [0, .12, -.6], breakAt: .6 }).m('foe').wing([[.1, -.34, -.82, .055, 0], [.3, -.72, -.94, .03, 0]], { up: true }).wing([[.24, -.6, -.95, .045, 0], [.305, -.72, -.96, .036, 0]], { up: true, m: 'foeMark' });
  k.part('nozzle', { pivot: [0, 0, -.7] }); foeJet(k, 0, 0, -.96, .22, .19, .3); k.mount('ex', [0, 0, -.98], [0, 0, -1]);
  return { anim(e, P) { const b = clamp(e.bank || 0, -1, 1), s = clamp((e.speed || 0) / 10, 0, 1); P.wingL.ry = .08 * s; P.wingR.ry = -.08 * s; P.nozzle.rx = clamp((e.vy || 0) * .08, -.3, .3); P.nozzle.ry = b * .3; P.fin.ry = -b * .12; } };
}

function heavy(k) { // twin booms, box wing, four guns, missile boxes on the wing
  k.m('foe').loft([hull(-1.16, .06, .04, [.05, .07], [.03, .09], [.04, -.02], .02), hull(-.88, .2, .02, [.16, .15], [.09, .2], [.14, -.14], .03), hull(-.5, .32, 0, [.25, .2], [.14, .28], [.22, -.24], .04), hull(.3, .36, -.03, [.27, .16], [.15, .25], [.25, -.26], .04), hull(.9, .29, -.05, [.2, .07], [.11, .14], [.18, -.23], .035), hull(1.42, .17, -.09, [.11, -.02], [.06, .015], [.1, -.18], .03), hull(1.55, .11, -.1, [.07, -.06], [.04, -.045], [.07, -.15], .02)]);
  k.m('foeGlass').loft([k.sec(.42, .22, .12, { y: .24, c: .05 }), k.sec(.6, .23, .14, { y: .235, c: [.07, .06], top: .8 }), k.sec(1.0, .1, .05, { y: .125, c: .02 })]); k.m('foeDark').box(.25, .04, .04, { at: [0, .295, .6] }).box(.04, .03, .4, { at: [0, .245, .78], rot: [.42, 0, 0] });
  visor(k, .045, 1.24, .15, -.25, .05);
  k.m('foe2').loft([k.sec(-1.0, .07, .06, { y: .13, c: .02 }), k.sec(-.85, .13, .08, { y: .19, c: .03 }), k.sec(-.3, .25, .14, { y: .27, c: .05 }), k.sec(.42, .25, .14, { y: .26, c: .05 })]); k.m('foeDark'); for (const z of [-.1, -.22, -.34]) k.box(.17, .03, .06, { at: [0, .342, z] }); plate(k, -.2, .2, .1, .2, .345, .05, 'foeMark'); k.mount('smoke', [.3, .2, -.7], [0, .6, -1]);
  // tailplane between the booms
  k.part('tail', { pivot: [0, .1, -1.35], breakAt: .55 }).m('foe').box(1.5, .06, .3, { at: [0, .12, -1.36], bevel: .025 }); plate(k, -.6, .6, -1.5, -1.42, .165, .03, 'foeDark'); plate(k, -.16, .16, -1.4, -1.25, .165, .03, 'foeMark');
  k.mirror((q, s) => {
    q.part('body'); q.m('foeDark').box(.12, .16, .5, { at: [.33, -.06, .72], bevel: .04 }); for (const y of [-.01, -.11]) q.m('gun').cyl(.028, .026, .44, { axis: 'z', at: [.34, y, 1.14], n: 6 }).cyl(.042, .042, .08, { axis: 'z', at: [.34, y, 1.32], n: 6 }); q.mount('gun' + s + '_m', [.34, -.06, 1.4]);
    slab(q, [[.16, .27, -.4], [.3, .13, -.4], [.32, .1, .25], [.18, .235, .25]], .06, { m: 'foe2' });
    // boom
    foeIntake(q, .8, 0, -1.2, .8, .34, .34, 'foe', .24); plate(q, .7, .9, .0, .4, .188, .05, 'foe2'); plate(q, .74, .86, -.5, -.2, .182, .05, 'foeDark'); for (const z of [-.28, -.42]) q.m('foe').box(.14, .03, .07, { at: [.8, .182, z] }); foeJet(q, .8, 0, -1.5, .29, .27, .36); q.mount('ex' + s, [.8, 0, -1.53], [0, 0, -1]);
    const V = [[.2, .28, -.66, .15, 0], [.8, .1, -.78, .13, 0]]; q.m('foe').wing(V); skin(q, V, .4, .6, .3, .62, 'foe2');
    q.part('fin' + s, { pivot: [.82, .12, -1.1], breakAt: s === 'R' ? .4 : 0 }).m('foe').wing([[.1, -.72, -1.42, .07, .82], [.42, -1.12, -1.53, .04, .92]], { up: true }).wing([[.32, -.97, -1.54, .06, .888], [.43, -1.12, -1.55, .046, .924]], { up: true, m: 'foeMark' });
    const W = [[.86, .22, -.74, .14, 0], [1.36, -.16, -.92, .09, .02], [1.5, -.36, -.98, .06, .02]];
    q.part('wing' + s, { pivot: [.95, 0, -.3], breakAt: .75 }).m('foe').wing(W); skin(q, W, 1.27, 1.41, .02, .97, 'foeMark'); skin(q, W, 1.0, 1.24, .84, .95, 'foeDark');
    q.part('rack' + s, { pivot: [1.12, .1, -.2], breakAt: s === 'L' ? .3 : 0 }).m('foe2').box(.2, .15, .56, { at: [1.11, .12, -.12], bevel: .035 }).m('foeDark').box(.17, .11, .04, { at: [1.11, .12, .165] }); for (const x of [1.068, 1.152]) q.m('stripe').cyl(.038, .038, .12, { axis: 'z', at: [x, .12, .2], n: 6 }).m('foeMark').cyl(.038, .008, .12, { axis: 'z', at: [x, .12, .32], n: 6 }); q.mount('msl' + s, [1.11, .14, .4], [0, .1, 1]);
  });
  return { anim(e, P) { const b = clamp(e.bank || 0, -1, 1), v = clamp((e.vy || 0) / 4, -1, 1); P.tail.rx = v * .25; P.finL.ry = P.finR.ry = -b * .15; P.rackL.rx = P.rackR.rx = -.16 * (e.charge || 0); } };
}

function drone(k) { // three rotor lobes round a red eye: no nose, no cockpit
  k.m('foe').prism([[-.13, .3], [.13, .3], [.22, .1], [.16, -.16], [-.16, -.16], [-.22, .1]], -.1, .11, { bevel: .05 }); k.m('foeDark').cyl(.145, .12, .05, { at: [0, .115, .1], n: 8 }).box(.2, .09, .05, { at: [0, 0, .29] }); k.m('foeEye').ball(.1, { at: [0, .125, .1], n: 8, half: true, scale: [1, .7, 1] }).box(.15, .05, .05, { at: [0, 0, .3] });
  const rotor = (q, x, z) => { duct(q, .15, .11, -.045, .085, { at: [x, 0, z], n: 10, bevel: .025, m: 'foe2', inner: 'foeDark' }); q.m('foeDark').cyl(.115, .115, .03, { at: [x, -.01, z], n: 10 }); q.m('steel').box(.2, .02, .04, { at: [x, .035, z], rot: [.25, .7, 0] }).box(.2, .02, .04, { at: [x, .036, z], rot: [.25, .7 + PI / 2, 0] }); };
  k.m('foe').prism([[-.15, -.06], [.15, -.06], [.17, -.34], [.09, -.5], [-.09, -.5], [-.17, -.34]], -.06, .06, { bevel: .03 }); rotor(k, 0, -.28); k.m('foeMark').wing([[.03, -.36, -.52, .035, 0], [.18, -.45, -.525, .025, 0]], { up: true }); k.m('foeGlow').box(.1, .05, .03, { at: [0, 0, -.51] }); k.mount('ex', [0, 0, -.53], [0, 0, -1]).mount('smoke', [0, .1, -.1], [0, 1, 0]).mount('muzzle', [0, -.05, .34]);
  k.m('gun').cyl(.022, .022, .2, { axis: 'z', at: [0, -.07, .26], n: 6 });
  k.mirror((q, s) => { q.part('lobe' + s, { pivot: [.15, 0, .08], breakAt: s === 'L' ? .5 : .8 }).m('foe').prism([[.12, .16], [.3, .44], [.42, .52], [.525, .3], [.5, .08], [.3, -.08], [.14, -.1]], -.05, .06, { bevel: .03 }); rotor(q, .36, .2); slab(q, [[.32, .072, .4], [.42, .072, .47], [.485, .072, .335], [.41, .072, .33]], .03, { m: 'foeMark' }); });
  return { anim(e, P) { const b = clamp(e.bank || 0, -1, 1), h = sin((e.dist || 0) * 1.3 + (e.seed || 0) * 6) * .06; P.lobeL.rz = .1 + h - b * .15; P.lobeR.rz = -.1 - h - b * .15; } };
}

function gunship(k) { // fat armoured hull between two big ducted rotors
  const H = [hull(-2.3, .15, .12, [.12, .22], [.07, .27], [.1, 0], .03), hull(-1.42, .3, .04, [.25, .26], [.15, .34], [.2, -.24], .05), hull(-1.0, .7, -.08, [.5, .3], [.3, .44], [.44, -.52], .09), hull(.5, .73, -.1, [.54, .3], [.34, .46], [.5, -.62], .1), hull(1.25, .62, -.14, [.45, .2], [.28, .36], [.42, -.6], .08), hull(1.9, .42, -.2, [.29, .0], [.18, .09], [.3, -.5], .06), hull(2.3, .24, -.27, [.17, -.15], [.1, -.11], [.16, -.4], .04)]; k.m('foe').loft(H);
  // stepped cockpit, sensor strip, brow armour
  k.m('foeGlass').loft([k.sec(1.0, .5, .2, { y: .33, c: .07 }), k.sec(1.22, .5, .22, { y: .32, c: [.12, .08], top: .85 }), k.sec(1.62, .34, .08, { y: .19, c: .03 })]).loft([k.sec(1.5, .36, .14, { y: .16, c: .05 }), k.sec(1.62, .36, .14, { y: .15, c: [.09, .05], top: .85 }), k.sec(1.92, .22, .06, { y: .05, c: .02 })]);
  k.m('foeDark').box(.54, .05, .05, { at: [0, .435, 1.2] }).box(.05, .04, .44, { at: [0, .345, 1.43], rot: [.42, 0, 0] }).box(.4, .05, .05, { at: [0, .225, 1.6] }); visor(k, -.02, 2.06, .24, -.5, .07);
  // engine hump with two raked intakes, exhausts at the back
  k.m('foe2').loft([k.sec(-1.45, .3, .16, { y: .34, c: .05 }), k.sec(-.9, .56, .22, { y: .48, c: .08 }), k.sec(.45, .62, .22, { y: .48, c: .08 }), k.sec(.98, .5, .1, { y: .4, c: .04 })]); k.m('foeDark'); for (const z of [-.02, -.16, -.3]) k.box(.3, .04, .07, { at: [0, .595, z] }); plate(k, -.22, .22, .3, .44, .612, .06, 'foeMark'); plate(k, -.16, .16, .1, .22, .608, .05, 'foe');
  k.mount('smoke', [.3, .5, -1], [0, .7, -1]);
  k.mirror((q, s) => {
    q.part('body'); foeIntake(q, .4, .47, -.85, .3, .3, .32, 'foe'); foeJet(q, .4, .42, -1.32, .34, .34, .5); q.mount('ex' + s, [.4, .42, -1.38], [0, .1, -1]);
    // shoulder armour, stub wing, side gun, rocket box
    clad(q, H, 1, .06, .94, .12, .62, 'foe2'); clad(q, H, 1, .06, .94, .68, 1.24, 'foe'); clad(q, H, 1, .1, .9, 1.32, 1.84, 'foe2'); clad(q, H, 1, .1, .9, -.94, -.56, 'foe2'); clad(q, H, 2, .1, .7, 1.3, 1.86, 'foe'); clad(q, H, 1, .2, .8, -2.1, -1.5, 'foe2', .025);
    q.m('foe').box(.5, .2, .62, { at: [.92, .08, -.2], bevel: .06 }); plate(q, .8, .92, -.48, .08, .2, .05, 'foeMark');
    q.m('foeDark').box(.24, .24, .5, { at: [.72, -.2, .72], bevel: .07 }); q.m('foeMark').box(.25, .2, .06, { at: [.72, -.2, .58], bevel: .06 }); for (const x of [.68, .77]) q.m('gun').cyl(.03, .028, .5, { axis: 'z', at: [x, -.2, 1.16], n: 6 }); q.m('gun').box(.17, .08, .08, { at: [.725, -.2, 1.34], bevel: .02 }); q.mount('gun' + s + '_m', [.725, -.2, 1.44]);
    q.part('rack' + s, { pivot: [.9, -.14, .2], breakAt: s === 'R' ? .35 : 0 }).m('foe2').box(.24, .22, .72, { at: [.9, -.14, .16], bevel: .04 }).m('foeDark').box(.2, .18, .04, { at: [.9, -.14, .52] }); for (const [x, y] of [[.85, -.09], [.95, -.09], [.85, -.19], [.95, -.19]]) q.m('foeMark').cyl(.034, .01, .1, { axis: 'z', at: [x, y, .575], n: 6 }); q.mount('msl' + s, [.9, -.14, .66], [0, .05, 1]);
    // ducted rotor pod
    q.part('pod' + s, { pivot: [1.42, .06, -.2], breakAt: s === 'L' ? .75 : .9 }); duct(q, .69, .54, -.16, .2, { at: [1.42, .02, -.2], n: 16, bevel: .07, m: 'foe', inner: 'foeDark', seg: i => i === 2 || i === 5 ? 'foeMark' : i % 4 === 0 ? 'foe2' : null });
    q.m('foeDark').box(1.12, .06, .09, { at: [1.42, -.08, -.2] }).box(.09, .06, 1.12, { at: [1.42, -.081, -.2] }); q.m('foe2').box(.24, .3, .56, { at: [2.0, .05, -.2], bevel: .07 }).box(.4, .26, .2, { at: [1.42, .02, .5], bevel: .07 }); q.m('foeEye').box(.2, .05, .04, { at: [1.42, .06, .605] }); q.m('foeDark').box(.03, .16, .36, { at: [2.11, .05, -.2] });
    q.part('fan' + s, { parent: 'pod' + s, pivot: [1.42, .06, -.2] }).m('gun').cyl(.13, .09, .14, { at: [1.42, .07, -.2], n: 8 }); for (let i = 0; i < 5; i++) q.at([1.42, .06, -.2], [0, i / 5 * PI * 2, 0], z => z.m('steel').box(.13, .025, .44, { at: [0, 0, .3], rot: [0, 0, .32] }).m('foeMark').box(.135, .03, .07, { at: [0, 0, .47], rot: [0, 0, .32] }));
    q.part('fin' + s, { pivot: [.5, .12, -1.9], breakAt: s === 'L' ? .45 : 0 }).m('foe').wing([[.08, -1.72, -2.24, .08, .14], [.78, -1.9, -2.28, .06, .16]]).wing([[.0, -1.78, -2.28, .08, .74], [.55, -2.08, -2.3, .05, .86]], { up: true }).wing([[.4, -1.98, -2.31, .07, .822], [.56, -2.08, -2.32, .055, .862]], { up: true, m: 'foeMark' }).m('foeDark').box(.5, .03, .08, { at: [.46, .19, -2.17] });
  });
  k.part('turret', { pivot: [0, -.42, 1.72] }).m('foeDark').cyl(.2, .24, .14, { at: [0, -.46, 1.72], n: 10 }).m('foe2').ball(.21, { at: [0, -.54, 1.72], n: 10, flat: true, scale: [1, .75, 1] }).m('gun').box(.2, .12, .3, { at: [0, -.52, 1.95], bevel: .03 }); for (const x of [-.06, .06]) k.m('gun').cyl(.034, .032, .4, { axis: 'z', at: [x, -.52, 2.22], n: 6 }); k.mount('turret_m', [0, -.52, 2.44]);
  k.part('turretB', { pivot: [0, .4, -1.62], breakAt: .6 }).m('foeDark').cyl(.2, .19, .12, { at: [0, .38, -1.62], n: 10 }).m('foe2').box(.32, .17, .36, { at: [0, .5, -1.62], bevel: .05, top: [.75, .8] }).m('foeEye').box(.1, .04, .03, { at: [0, .52, -1.44] }); for (const x of [-.09, .09]) k.m('gun').cyl(.026, .024, .44, { axis: 'z', at: [x, .48, -1.24], n: 6 }); k.mount('turretB_m', [0, .48, -1]);
  return { anim(e, P, t) {
    const v = clamp((e.speed || 0) / 5, -1, 1), b = clamp(e.bank || 0, -1, 1), spin = e.wreck || e.engine === 0 ? 0 : t * 23 + (e.seed || 0) * 9, c = e.comps || {}, A = c.turret || e, B = c.turretB || e; P.podL.rx = v * .3 - b * .14; P.podR.rx = v * .3 + b * .14; P.fanL.ry = spin; P.fanR.ry = -spin;
    P.turret.ry = A.aim || 0; P.turret.rx = clamp(-(A.aimP || 0), -.15, .9); P.turretB.ry = B.aim || 0; P.turretB.rx = clamp(-(B.aimP || 0), -.9, .1); P.finL.rx = P.finR.rx = 0; P.rackL.rx = P.rackR.rx = -.12 * (e.charge || 0);
  } };
}

function bomber(k) { // broad flying wing with a saw-tooth trailing edge
  const H = [hull(-2.3, .2, .02, [.16, .08], [.1, .12], [.14, -.06], .03), hull(-1.5, .56, .02, [.42, .22], [.26, .32], [.36, -.28], .06), hull(-.6, .8, -.02, [.58, .28], [.34, .42], [.56, -.46], .1), hull(.85, .76, -.04, [.54, .26], [.3, .39], [.52, -.46], .1), hull(1.7, .44, -.09, [.3, .1], [.19, .2], [.32, -.36], .07), hull(2.18, .24, -.14, [.17, -.03], [.11, .02], [.18, -.28], .05), hull(2.3, .15, -.16, [.1, -.08], [.06, -.06], [.1, -.24], .03)]; k.m('foe').loft(H);
  k.m('foeMark').loft([hull(1.9, .36, -.108, [.255, .056], [.163, .136], [.275, -.335], .07), hull(2.0, .318, -.118, [.228, .03], [.146, .1], [.246, -.32], .067)]);
  k.m('foeGlass').loft([k.sec(1.02, .52, .14, { y: .33, c: .05 }), k.sec(1.18, .5, .15, { y: .32, c: [.1, .06], top: .9 }), k.sec(1.55, .3, .06, { y: .2, c: .025 })]); k.m('foeDark'); for (const x of [-.12, .12]) k.box(.04, .03, .4, { at: [x, .315, 1.37], rot: [.38, 0, 0] }); k.box(.56, .04, .05, { at: [0, .4, 1.13] }); visor(k, .06, 2.1, .2, -.45, .06);
  k.m('foe2').loft([k.sec(-1.9, .2, .08, { y: .2, c: .03 }), k.sec(-1.1, .46, .14, { y: .37, c: .05 }), k.sec(1.0, .5, .14, { y: .37, c: .05 })]); plate(k, -.17, .17, .5, .86, .455, .04, 'foe'); plate(k, -.23, .23, .3, .4, .458, .05, 'foeMark'); k.m('foeDark'); for (const z of [-.86, -1.0, -1.14]) k.box(.26, .04, .07, { at: [0, .425 + (z + .86) * .07, z] });
  k.m('foeDark').box(.7, .06, 1.7, { at: [0, -.45, -.1] }); k.mount('smoke', [1.2, .3, -.9], [0, .6, -1]).mount('bay_m', [0, -.62, -.1], [0, -1, 0]);
  k.part('bay', { pivot: [0, -.4, -.1] }); for (const x of [-.16, .16]) for (const z of [-.5, .1]) missile(k, x, -.36, z, .55, .08, 'foe2', 'foeMark'); k.m('steel').box(.08, .1, 1.4, { at: [0, -.34, -.15] });
  const I = [[.5, 1.32, -1.62, .42, 0], [1.9, .22, -1.08, .24, .02]], O = [[1.86, .25, -1.09, .235, .02], [2.7, -.42, -1.32, .14, .04], [3.1, -.78, -1.44, .07, .05]];
  k.mirror((q, s) => {
    q.part('body').m('foe').wing(I);  skin(q, I, .84, 1.8, .9, .965, 'foeDark', .02); skin(q, I, .7, .74, .12, .6, 'foeDark');
    clad(q, H, 1, .1, .92, -.55, .1, 'foe2'); clad(q, H, 1, .1, .92, .16, .82, 'foe'); clad(q, H, 1, .1, .9, .9, 1.55, 'foe2'); clad(q, H, 1, .12, .88, -1.42, -.66, 'foe'); clad(q, H, 1, .2, .8, -2.1, -1.55, 'foe2', .025);
    foeIntake(q, 1.0, .2, -1.0, .52, .4, .3, 'foe2'); foeIntake(q, 1.46, .18, -1.0, .2, .4, .28, 'foe2'); plate(q, .88, 1.12, -.5, -.05, .372, .05, 'foe'); plate(q, 1.34, 1.58, -.6, -.2, .34, .05, 'foe'); for (const x of [1.0, 1.46]) { foeJet(q, x, .19, -1.4, .34, .25, .46); q.m('foeDark').box(.2, .03, .07, { at: [x, x < 1.2 ? .352 : .325, -.68] }).box(.2, .03, .07, { at: [x, x < 1.2 ? .35 : .322, -.8] }); } q.mount('ex' + s, [1.23, .19, -1.44], [0, 0, -1]);
    q.part('wing' + s, { pivot: [1.9, .02, -.4], breakAt: s === 'R' ? .6 : .8 }).m('foe').wing(O); skin(q, O, 2.32, 2.56, .02, .97, 'foeMark'); skin(q, O, 1.95, 2.26, .84, .955, 'foeDark'); skin(q, O, 2.62, 2.9, .84, .955, 'foeDark'); skin(q, O, 2.0, 2.22, .34, .62, 'foe2'); q.m('foeDark').box(.05, .06, .8, { at: [3.08, .05, -1.08], bevel: .02 });
    q.part('fin' + s, { pivot: [.42, .15, -1.7], breakAt: s === 'L' ? .4 : 0 }).m('foe').wing([[.12, -1.3, -2.02, .09, .4], [.52, -1.8, -2.2, .05, .66]], { up: true }).wing([[.4, -1.65, -2.21, .075, .582], [.54, -1.8, -2.23, .055, .673]], { up: true, m: 'foeMark' });
    q.part('door' + s, { pivot: [.36, -.47, -.1] }).m('foe2').box(.35, .04, 1.66, { at: [.18, -.5, -.1] });
  });
  k.part('turret', { pivot: [0, .46, -.32] }).m('foeDark').cyl(.24, .22, .1, { at: [0, .45, -.32], n: 12 }).m('foe').box(.36, .15, .4, { at: [0, .53, -.34], bevel: .05, top: [.75, .8] }).m('foeEye').box(.12, .04, .03, { at: [0, .55, -.135] }); for (const x of [-.1, .1]) k.m('gun').cyl(.03, .026, .54, { axis: 'z', at: [x, .52, .1], n: 6 }); k.mount('turret_m', [0, .52, .4]);
  return { anim(e, P) { const o = e.open || 0, b = clamp(e.bank || 0, -1, 1), c = e.comps && e.comps.turret || e; P.doorL.rz = -o * 1.7; P.doorR.rz = o * 1.7; P.bay.y = -o * .2; P.turret.ry = c.aim || 0; P.turret.rx = clamp(-(c.aimP || 0), -.8, .08); P.turret.z = 0; P.finL.ry = P.finR.ry = -b * .14; P.wingL.rz = .02 - b * .01; P.wingR.rz = -.02 - b * .01; } };
}

// ------------------------------------------------------------------ friendly transport: the fighter lands in the open trough on its back
function tanker(k) {
  const D = .86; // deck level
  k.m('hero').loft([hull(-5.7, .8, .5, [.8, .68], [.7, .76], [.5, .3], .08), hull(-4.2, 1.36, .3, [1.36, .6], [1.3, .76], [.9, -.5], .15), hull(-2.2, 1.5, .1, [1.46, .62], [1.4, .78], [1.1, -1.25], .3), hull(-.3, 1.5, 0, [1.46, .62], [1.4, .78], [1.12, -1.4], .35)]);
  const H = [hull(-.4, 1.5, 0, [1.32, .95], [.85, 1.38], [1.12, -1.4], .35), hull(4.0, 1.5, 0, [1.3, .92], [.82, 1.36], [1.12, -1.4], .35), hull(5.4, 1.1, -.12, [.92, .5], [.56, .86], [.8, -1.2], .3), hull(6.2, .64, -.28, [.5, .08], [.31, .26], [.45, -.9], .2), hull(6.5, .4, -.36, [.31, -.1], [.19, .01], [.28, -.74], .12)]; k.loft(H);
  k.m('hero2').loft([hull(5.98, .79, -.238, [.633, .22], [.4, .445], [.565, -1.0], .23), hull(6.52, .41, -.365, [.32, -.09], [.2, .02], [.29, -.75], .13)]);
  // flight deck glazing, slate roof band, spine with antennas
  k.m('hero2').loft([k.sec(4.1, 1.7, .3, { y: 1.24, c: .1 }), k.sec(4.75, 1.5, .34, { y: 1.1, c: .1 }), k.sec(5.5, .9, .16, { y: .78, c: .06 })]); k.m('canopy').loft([k.sec(4.78, 1.36, .3, { y: 1.14, c: .09 }), k.sec(5.0, 1.3, .3, { y: 1.07, c: [.25, .1] }), k.sec(5.62, .72, .12, { y: .74, c: .04 })]); k.m('hero2'); for (const x of [-.44, -.15, .15, .44]) k.box(.05, .05, .74, { at: [x * .9, 1.035, 5.27], rot: [.56, 0, 0] });
  k.m('hero2').loft([k.sec(.1, .7, .2, { y: 1.42, c: .08 }), k.sec(3.2, .7, .2, { y: 1.4, c: .08 }), k.sec(4.2, .5, .1, { y: 1.36, c: .04 })]); k.m('heroDark'); for (const z of [.5, .75, 1.0, 1.25]) k.box(.44, .04, .12, { at: [0, 1.525, z] }); k.m('white').cyl(.3, .24, .14, { at: [0, 1.54, 2.2], n: 12 }); k.m('heroDark').bar([0, 1.45, 3.0], [0, 1.8, 2.85], .05); plate(k, -.34, .34, 2.72, 2.84, 1.522, .04, 'heroMark'); k.m('lampRed').box(.1, .07, .1, { at: [0, 1.545, 1.6] });
  plate(k, -.8, .8, 3.34, 3.5, 1.4, .1, 'heroMark');
  // deck: dark grip surface, guide lines, walls, hangar mouth
  plate(k, -1.2, 1.2, -5.62, -.42, D, .16, 'heroDark'); plate(k, -.05, .05, -5.5, -3.9, D + .02, .04, 'heroMark'); for (const x of [-.95, .95]) plate(k, x - .04, x + .04, -5.5, -.7, D + .02, .04, 'stripe'); for (const z of [-4.4, -4.8, -5.2]) k.mirror(q => slab(q, [[.12, D + .021, z], [.62, D + .021, z - .22], [.62, D + .021, z - .34], [.12, D + .021, z - .12]], .04, { m: 'stripe' }));
  plate(k, -.6, .6, -1.75, -1.65, D + .021, .04, 'stripe'); k.m('hero2').box(2.7, .7, .3, { at: [0, 1.06, -.42], bevel: .08 }); k.m('heroDark').box(1.7, .4, .06, { at: [0, 1.06, -.58] }); k.m('lampWarm').box(1.3, .07, .05, { at: [0, 1.31, -.585] });
  k.mirror((q, s) => {
    q.part('body'); q.m('hero').prism([[1.2, -.4], [1.52, -.4], [1.52, -4.3], [1.42, -5.5], [1.2, -5.62]], .5, 1.2, { bevel: .09 }); for (const z of [-1.1, -2.1, -3.1, -4.1]) q.m('hero2').box(.2, .06, .5, { at: [1.36, 1.2, z], bevel: .02 }); // trough walls
    for (let i = 0; i < 7; i++) q.m(i % 2 ? 'lampWarm' : 'lampCold').box(.08, .07, .14, { at: [1.17, D + .05, -.95 - i * .72] });
    for (const [z0, z1, m] of [[-.15, 1.0, 'white'], [1.08, 2.4, 'hero2'], [2.48, 3.9, 'white'], [4.1, 4.9, 'hero']]) clad(q, H, 2, .08, .92, z0, z1, m, .035); clad(q, H, 1, .1, .5, .1, 1.7, 'steel', .025); clad(q, H, 1, .56, .92, 2.5, 3.9, 'steel', .025); clad(q, H, 1, .1, .9, 4.3, 5.2, 'white', .03); plate(q, .44, .8, .3, 1.9, 1.4, .06, 'steel'); q.m('heroDark').box(.06, .3, 1.5, { at: [1.5, .02, 2.6] }); q.m('hero2').box(.42, .7, 3.6, { at: [1.5, -.75, -1.0], bevel: .16 }); for (let i = 0; i < 4; i++) q.m('window').box(.05, .12, .16, { at: [1.42, .55, 1.2 + i * .5] });
    // wing: slate leading edge, orange tip band, flaps lowered, spoiler panels
    const W = [[1.1, 1.35, -2.45, .62, .42], [4.4, .55, -2.0, .42, .5], [7.4, -.45, -1.7, .2, .58]]; q.m('hero').wing(W, { edge: 'hero2' }); skin(q, W, 6.3, 6.75, .3, .97, 'heroMark', .02); skin(q, W, 1.8, 2.7, .42, .62, 'white', .03); skin(q, W, 4.2, 4.9, .4, .6, 'hero2', .025); skin(q, W, 1.7, 4.1, .76, .79, 'heroDark', .02); skin(q, W, 4.5, 6.1, .76, .79, 'heroDark', .02); for (const x of [2.95, 4.05, 5.1, 6.1]) skin(q, W, x, x + .05, .3, .74, 'steel', .018);
    q.m('hero2').wing([[1.75, -2.25, -2.85, .1, .3], [4.1, -1.98, -2.5, .08, .38]]); q.m('hero2').wing([[4.5, -1.88, -2.3, .07, .42], [6.1, -1.75, -2.1, .05, .5]]); q.m('hero2').loft([q.sec(-1.95, .1, .1, { x: 7.42, y: .6, c: .03 }), q.sec(-.4, .16, .2, { x: 7.42, y: .6, c: .05 }), q.sec(.1, .05, .05, { x: 7.42, y: .6, c: .01 })]); q.m('nav' + s).box(.12, .08, .16, { at: [7.42, .71, -.6] }); q.mount('nav' + s, [7.5, .7, -.6], [1, 0, 0]);
    // four engines
    [[3.45, 1.75, -.9], [5.45, 1.3, -1.2]].forEach(([x, z1, z0], i) => { const y = .22; q.m('hero').cyl(.36, .56, z1 - z0 - .7, { axis: 'z', at: [x, y, (z1 + z0 - .7) / 2 + .35], n: 10, flat: true }); q.m('hero2').cyl(.57, .5, .5, { axis: 'z', at: [x, y, z1 - .12], n: 10, flat: true }); q.m('heroDark').cyl(.42, .42, .04, { axis: 'z', at: [x, y, z1 + .13], n: 10 }); q.m('steel').cyl(.15, .03, .2, { axis: 'z', at: [x, y, z1 + .22], n: 8 }); plate(q, x - .2, x + .2, z1 - .95, z1 - .45, y + .52, .1, 'white');
      q.m('hero').box(.24, .3, 1.5, { at: [x, .6, z1 - 1.35], bevel: .08 }); q.m('heroDark').cyl(.3, .4, .5, { axis: 'z', at: [x, y, z0 - .3], n: 10, flat: true }); q.m('heroGlow').cyl(.1, .24, .22, { axis: 'z', at: [x, y, z0 - .62], n: 10 }); q.mount('ex' + (s === 'L' ? i + 1 : i + 3), [x, y, z0 - .75], [0, 0, -1]); if (!i) q.mount('ex' + s, [x, y, z0 - .75], [0, 0, -1]); });
    // tail boom and fin: the approach path stays free
    q.m('hero').loft([q.sec(-6.4, .22, .26, { x: 2.35, y: .55, c: .06 }), q.sec(-4.6, .44, .5, { x: 2.3, y: .5, c: .12 }), q.sec(-1.4, .5, .56, { x: 2.3, y: .5, c: .14 }), q.sec(-.2, .3, .3, { x: 2.3, y: .6, c: .08 })]); q.m('hero2').box(.32, .06, 1.3, { at: [2.3, .77, -3.2], bevel: .02 }); q.m('hero').box(1.0, .16, .9, { at: [1.75, .45, -4.3], bevel: .05 });
    q.part('fin' + s, { pivot: [2.35, .7, -5.3] }).m('hero').wing([[.6, -4.4, -6.1, .2, 2.34], [1.78, -5.45, -6.4, .1, 2.72]], { up: true, edge: 'hero2' }).wing([[1.38, -5.08, -6.42, .16, 2.59], [1.82, -5.46, -6.45, .12, 2.733]], { up: true, m: 'heroMark' }).m('hero').wing([[2.4, -5.0, -6.0, .14, .6], [4.1, -5.6, -6.25, .07, .66]], { edge: 'hero2' }).m('hero2').wing([[2.6, -6.0, -6.3, .06, .58], [3.95, -6.24, -6.45, .04, .64]]);
    q.part('clamp' + s, { pivot: [.95, D, -2.9] }).m('steel').box(.1, .1, .9, { at: [.95, D + .06, -2.9], bevel: .02 }).box(.42, .07, .1, { at: [.76, D + .11, -2.65] }).box(.42, .07, .1, { at: [.76, D + .11, -3.15] }).m('heroMark').box(.12, .1, .7, { at: [.55, D + .13, -2.9], bevel: .03 });
  });
  k.part('body').mount('dock', [0, D + .42, -2.9], [0, 0, 1]).mount('smoke', [3.45, .6, -.9], [0, .5, -1]);
  k.part('ramp', { pivot: [0, D - .04, -5.6] }).m('hero2').box(2.3, .12, .96, { at: [0, D - .08, -6.08], bevel: .03 }); plate(k, -1.0, 1.0, -6.44, -5.72, D + .01, .06, 'heroDark'); for (const x of [-.8, -.4, 0, .4, .8]) plate(k, x - .09, x + .09, -6.44, -6.28, D + .03, .05, 'hazard'); k.m('lampCold').box(.1, .08, .1, { at: [1.06, D + .02, -6.3] }).box(.1, .08, .1, { at: [-1.06, D + .02, -6.3] });
  return { anim(e, P) { const o = e.open == null ? 1 : e.open, b = clamp(e.bank || 0, -1, 1); P.ramp.rx = .6 - .95 * o; P.clampL.rz = -.75 * o; P.clampR.rz = .75 * o; P.finL.ry = P.finR.ry = -b * .06; } };
}
export default { fighter, interceptor, heavy, drone, gunship, bomber, tanker };
