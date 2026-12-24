// Fixed defences of the hostile faction: gun, laser and missile emplacements, the heavy bastion, searchlight tower and launch complex. Everything sits in a concrete or sandbag ring so that it looks dug in.
import { annulus, headlight, louvres, hatch, aimGun, flakTurret, rc, strut, lattice } from './vehicles.js';
const PI = Math.PI, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

/** closed or open ring of sandbags; skip = indices left out (entrance) */
function bags(k, r, y, n, skip = [], s = 1) { for (let i = 0; i < n; i++) { if (skip.includes(i)) continue; const a = (i + .5) / n * PI * 2, j = k.rng.next(); k.m(i % 3 === 1 ? 'scrub' : 'canvas').prism(rc(2 * PI * r / n * .97, .2 * s), 0, .13 * s, { at: [Math.sin(a) * r, y + j * .015, Math.cos(a) * r], rot: [0, a + (j - .5) * .12, 0], bevel: .04 * s }); } }
/** steel ammunition box with a lid and a red stripe */
function ammo(k, x, y, z, r = 0) { k.at([x, y, z], [0, r, 0], q => { q.m('green').prism(rc(.26, .16), 0, .14, { bevel: .02 }); q.m('foeMark').box(.05, .145, .165, { at: [.05, .073, 0] }); }); }

export default {
  // ================================================================ twin flak in a ring of concrete and sandbags
  flak(k) {
    k.m('concreteDark').cyl(.84, .84, .05, { at: [0, .025, 0], n: 12, flat: true }); annulus(k, .87, .8, .64, .64, 0, .3, { m: 'concrete2', top: 'concrete', inner: 'concreteDark', from: 0, to: 11, phase: PI - PI * 2 / 12 * -.5 }); bags(k, .72, .29, 13, [6]);
    k.m('darksteel').cyl(.5, .48, .1, { at: [0, .08, 0], n: 14 }); for (const [x, z, r] of [[.5, -.14, 1.3], [-.5, .1, 1.7], [-.42, -.34, 2.4]]) ammo(k, x, .05, z, r);
    k.m('foeMark').box(.3, .1, .03, { at: [0, .16, .835], rot: [-.22, 0, 0] }); k.m('foe2').cyl(.3, .26, .44, { at: [0, .3, 0], n: 8, flat: true }); k.mount('smoke', [0, .7, 0], [0, 1, 0]);
    k.part('turret', { pivot: [0, .5, 0], breakAt: .85 }); flakTurret(k, .5, 1.24);
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .13, .15); } };
  },

  // ================================================================ laser: fork mount with a finned emitter
  laser(k) {
    k.m('concrete2').cyl(.96, .82, .26, { at: [0, .13, 0], n: 8, flat: true }); k.m('concrete').cyl(.8, .7, .24, { at: [0, .37, 0], n: 8, flat: true }); annulus(k, .64, .62, .5, .5, .48, .57, { n: 16, m: 'darksteel' });
    for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, PI / 4 + i * PI / 2, 0], q => { q.m('foe2').prism([[.6, .1], [.95, .1], [.95, .3], [.7, .52], [.6, .52]], -.12, .12, { axis: 'x' }); q.m('foeMark').box(.25, .06, .05, { at: [0, .22, .94] }); }); // clamps that hold the plinth
    k.m('copper').tube([[.3, .5, -.45], [.42, .46, -.72], [.4, .12, -.92]], .05); k.m('copper').tube([[-.3, .5, -.45], [-.42, .46, -.72], [-.4, .12, -.92]], .05); k.mount('smoke', [0, 1.1, 0], [0, 1, 0]);
    k.at([0, .16, 0], () => {
    k.part('turret', { pivot: [0, .42, 0], breakAt: .9 }); k.m('foeDark').cyl(.52, .46, .12, { at: [0, .47, 0], n: 14 }); k.m('foe2').cyl(.42, .34, .28, { at: [0, .65, 0], n: 8, flat: true });
    k.m('foe').box(1.02, .2, .5, { at: [0, .86, -.04], bevel: .06 }); k.mirror(q => { q.m('foe').prism([[-.32, .8], [.26, .8], [.2, 1.3], [.1, 1.76], [-.2, 1.76], [-.32, 1.3]], .37, .53, { axis: 'x', bevel: .04 }); q.m('foeMark').box(.03, .26, .24, { at: [.53, 1.1, -.04] }); q.m('foeDark').cyl(.13, .12, .08, { axis: 'x', n: 10, at: [.55, 1.56, -.03] }); });
    k.m('foe2').box(.5, .34, .3, { at: [0, .98, -.34], bevel: .05 }); louvres(k, 0, 1.15, -.34, .3, .18, 3); k.m('lampCold').box(.05, .16, .03, { at: [.16, .98, -.18] });
    k.part('barrel', { parent: 'turret', pivot: [0, 1.56, -.03], breakAt: .7 }); k.m('foe2').cyl(.24, .24, .62, { axis: 'z', n: 12, at: [0, 1.56, -.22] }); for (let i = 0; i < 5; i++) k.m(i === 4 ? 'foeMark' : 'steel').cyl(.33, .33, .05, { axis: 'z', n: 12, at: [0, 1.56, -.5 + i * .115] });
    k.m('foe').cyl(.3, .26, .3, { axis: 'z', n: 12, at: [0, 1.56, .18] }); k.m('gun').cyl(.2, .2, .2, { axis: 'z', n: 12, at: [0, 1.56, .4] }); k.m('foe').cyl(.235, .27, .16, { axis: 'z', n: 12, at: [0, 1.56, .54], cap: 'gun' }); k.m('chargeCold').cyl(.19, .12, .06, { axis: 'z', n: 12, at: [0, 1.56, .635] });
    for (let i = 0; i < 3; i++) k.at([0, 1.56, 0], [0, 0, i * PI * 2 / 3], q => q.m('foe2').box(.08, .1, .56, { at: [0, .29, .36] })); k.m('foe').box(.26, .14, .4, { at: [0, 1.88, -.16], bevel: .04 }); k.m('foeEye').box(.13, .06, .02, { at: [0, 1.9, .045] }); k.m('lampCold').box(.16, .03, .06, { at: [0, 1.965, -.2] }); k.mount('muzzle', [0, 1.56, .7]);
    });
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .06, .4); if (e.wreck) P.turret.rz = .06; } };
  },

  // ================================================================ surface-to-air missiles: four rounds on a tilting ramp behind a revetment
  sam(k) {
    k.m('concreteDark').cyl(.95, .95, .06, { at: [0, .03, 0], n: 8, flat: true }); annulus(k, 1.0, .9, .76, .74, 0, .28, { n: 8, m: 'concrete2', top: 'concrete', inner: 'concreteDark', from: 0, to: 7, phase: PI + PI / 8 }); bags(k, .82, .27, 12, [5, 6]);
    k.m('foe2').box(.3, .22, .22, { at: [.5, .16, -.46], rot: [0, .8, 0], bevel: .03 }); k.m('foeEye').box(.12, .05, .03, { at: [.58, .2, -.375], rot: [0, .8, 0] }); k.m('rubber').tube([[.42, .1, -.38], [.24, .09, -.36], [.14, .12, -.2]], .035); k.m('darksteel').cyl(.48, .4, .32, { at: [0, .21, 0], n: 14 }); k.mount('smoke', [0, .6, 0], [0, 1, 0]);
    k.at([0, .2, 0], () => {
    k.part('turret', { pivot: [0, .17, 0], breakAt: .9 }); k.m('foeDark').cyl(.36, .34, .1, { at: [0, .22, 0], n: 12 }); k.m('foe2').box(.62, .14, .66, { at: [0, .32, -.06], bevel: .04 }); k.mirror(q => { q.m('foe').prism([[-.34, .34], [.24, .34], [-.02, .74], [-.26, .74]], .3, .39, { axis: 'x', bevel: .02 }); q.m('foeMark').box(.03, .1, .2, { at: [.395, .48, -.1] }); });
    k.part('barrel', { parent: 'turret', pivot: [0, .66, -.14], breakAt: .7 }); k.m('foeDark').cyl(.07, .07, .74, { axis: 'x', n: 8, at: [0, .66, -.14] }); k.m('foe').box(1.12, .12, .92, { at: [0, .7, .02], bevel: .035 }); k.m('foe2').box(1.16, .2, .2, { at: [0, .73, -.42], bevel: .04 }); k.m('foeMark').box(1.14, .06, .1, { at: [0, .75, .4] });
    for (let i = 0; i < 4; i++) { // the rounds: pale bodies, red heads, four fins
      const x = -.42 + i * .28, y = .89; k.m('gun').box(.06, .1, .84, { at: [x, .79, .04] }); k.m('stripe').cyl(.09, .09, .84, { axis: 'z', n: 8, at: [x, y, .1] }); k.m('foeMark').cyl(.09, .012, .26, { axis: 'z', n: 8, at: [x, y, .65] }).cyl(.094, .094, .06, { axis: 'z', n: 8, at: [x, y, -.02] }); for (const a of [PI / 4, -PI / 4]) k.m('foe2').box(.25, .025, .16, { at: [x, y, -.25], rot: [0, 0, a] }); }
    k.mount('msl', [.14, .89, .82]).mount('mslL', [.42, .89, .82]).mount('mslR', [-.42, .89, .82]);
    });
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .06, -.02); } };
  },

  // ================================================================ bastion: two heavy guns in an armoured dome on a concrete fort
  bastion(k) {
    const O = (r0, r1, h, y, m, n = 8) => k.m(m).cyl(r0, r1, h, { at: [0, y, 0], n, flat: true });
    O(1.72, 1.6, .3, .15, 'concrete2'); O(1.58, 1.34, .72, .6, 'concrete'); O(1.42, 1.38, .12, 1.0, 'concrete2'); annulus(k, 1.24, 1.22, 1.02, 1.02, 1.05, 1.18, { n: 16, m: 'darksteel' }); k.m('gun').cyl(.4, .46, .1, { at: [0, 1.1, 0], n: 8 }); for (let i = 0; i < 3; i++) k.m('foeDark').box(2.0, .08, .12, { at: [0, 1.09, 0], rot: [0, .3 + i * PI / 3, 0] }); // machinery under the dome
    for (let i = 0; i < 8; i++) k.at([0, 0, 0], [0, PI / 8 + i * PI / 4, 0], q => { q.m('concrete2').prism([[1.2, .2], [1.66, .2], [1.66, .42], [1.44, 1.02], [1.2, 1.02]], -.13, .13, { axis: 'x' }); if (i % 2) q.m('foeMark').box(.27, .1, .1, { at: [0, .62, 1.56], rot: [-.35, 0, 0] }); }); // buttresses
    k.at([0, 0, 1.45], [-.3, 0, 0], q => { q.m('foe2').box(.56, .62, .1, { at: [0, .5, .06], bevel: .03 }); q.m('foeDark').box(.4, .46, .06, { at: [0, .47, .11] }); q.m('lampWarm').box(.16, .06, .05, { at: [0, .86, .1] }); }); // door
    k.at([1.42, 0, 0], [0, PI / 2, 0], q => { q.at([0, .56, .03], [PI / 2 - .3, 0, 0], r => louvres(r, 0, 0, 0, .5, .4, 4)); });
    k.m('foeDark').box(.09, 1.1, .09, { at: [1.4, .55, 1.4] }).box(.24, .06, .24, { at: [1.4, .03, 1.4] }); headlight(k, 1.4, 1.17, 1.42, 1.5); k.mount('smoke', [0, 2.5, 0], [0, 1, 0]);
    for (const [x, z, r] of [[-1.38, 1.36, .7], [-1.5, 1.05, .2]]) ammo(k, x, 0, z, r);
    k.part('turret', { pivot: [0, 1.16, 0], breakAt: .95 }); const D = (r0, r1, y0, y1, m) => k.m(m).cyl(r0, r1, y1 - y0, { at: [0, (y0 + y1) / 2, 0], n: 10, flat: true });
    k.m('foeDark').cyl(1.12, 1.12, .1, { at: [0, 1.2, 0], n: 16 }); D(1.14, 1.2, 1.22, 1.5, 'foe2'); D(1.2, 1.0, 1.5, 1.95, 'foe'); D(1.0, .62, 1.95, 2.28, 'foe'); k.m('foeDark').cyl(.64, .6, .06, { at: [0, 2.3, 0], n: 10, flat: true });
    k.m('foe').box(1.34, .66, .6, { at: [0, 1.72, .84], top: [.88, .7], shift: [0, -.12], bevel: .08 }); k.m('foeMark').box(1.36, .1, .34, { at: [0, 1.47, 1.0] }); // gun housing
    k.mirror(q => { q.m('foe2').box(.26, .4, .7, { at: [1.06, 1.76, -.2], rot: [0, 0, .34], bevel: .06 }); q.m('foeMark').box(.27, .1, .18, { at: [1.07, 1.8, -.2], rot: [0, 0, .34] }); q.m('foe2').box(.36, .1, .4, { at: [.52, 2.14, -.5], rot: [-.4, .6, -.2], bevel: .03 }); }); k.m('foe2').box(.9, .46, .3, { at: [0, 1.62, -1.12], bevel: .06 });
    k.part('sensor', { parent: 'turret', pivot: [0, 2.32, 0], breakAt: .35 }); k.m('foe2').cyl(.26, .22, .24, { at: [0, 2.44, 0], n: 8, flat: true }); k.m('foe').box(1.02, .2, .22, { at: [0, 2.66, .02], bevel: .05 }); k.mirror(q => { q.m('foeGlass').box(.2, .13, .03, { at: [.38, 2.66, .14] }); q.m('foeEye').box(.1, .06, .03, { at: [.38, 2.66, .155] }); }); k.m('gun').box(.05, .5, .05, { at: [-.3, 2.94, -.04] }); k.m('foeMark').box(.3, .04, .23, { at: [0, 2.765, .02] });
    k.part('barrel', { parent: 'turret', pivot: [0, 1.72, .6], breakAt: .7 }); k.m('foeDark').box(1.1, .36, .3, { at: [0, 1.72, 1.04], bevel: .06 });
    k.mirror((q, S) => { q.m('foe2').cyl(.23, .19, .42, { axis: 'z', n: 10, at: [.32, 1.72, 1.3] }); q.m('gun').cyl(.13, .11, 1.1, { axis: 'z', n: 10, at: [.32, 1.72, 1.8] }).cyl(.165, .165, .34, { axis: 'z', n: 10, at: [.32, 1.72, 1.66] }); q.m('foeMark').cyl(.135, .135, .09, { axis: 'z', n: 10, at: [.32, 1.72, 2.02] }); q.m('foeDark').box(.3, .22, .28, { at: [.32, 1.72, 2.36], bevel: .05 }); q.mount('muzzle' + S, [.32, 1.72, 2.52]); });
    return { anim(e, P) { aimGun(e, P, 'turret', 'barrel', .22, .16); if (e.wreck) { P.turret.rz = .07; P.turret.rx = .05; P.turret.y = -.08; } } };
  },

  // ================================================================ searchlight on a steel tower
  searchlight(k) {
    k.m('concrete2').cyl(.72, .64, .2, { at: [0, .1, 0], n: 8, flat: true }); bags(k, .6, .19, 11, [0], .9); k.m('foe2').box(.36, .3, .26, { at: [0, .35, .1], bevel: .04 }); k.m('foeMark').box(.37, .08, .1, { at: [0, .42, .1] }); k.m('foeEye').box(.08, .05, .02, { at: [.08, .4, .235] });
    lattice(k, [0, .18, -.02], 2.44, .74, .52, 3, .085, 'foe2'); for (let i = 0; i < 6; i++) k.m('steel').box(.24, .05, .04, { at: [0, .6 + i * .32, .34 - i * .015] }); // ladder
    k.m('foe').cyl(.56, .62, .1, { at: [0, 2.47, 0], n: 8, flat: true }); k.m('foeDark').cyl(.5, .5, .04, { at: [0, 2.54, 0], n: 8, flat: true }); for (let i = 0; i < 8; i++) { const a = (i + .5) * PI / 4, b = a + PI / 4, r = .57, p = [Math.sin(a) * r, 2.78, Math.cos(a) * r]; k.m('steel').box(.04, .3, .04, { at: [p[0], 2.65, p[2]] }); if (i !== 7) k.m(i % 2 ? 'steel' : 'foeMark').bar(p, [Math.sin(b) * r, 2.78, Math.cos(b) * r], .045); } k.mount('smoke', [0, 2.6, 0], [0, 1, 0]);
    k.part('turret', { pivot: [0, 2.55, 0], breakAt: .8 }); k.m('foe2').cyl(.24, .18, .14, { at: [0, 2.62, 0], n: 10 }); k.m('foe2').box(.94, .09, .2, { at: [0, 2.71, 0], bevel: .02 }); k.mirror(q => q.m('foe2').box(.07, .56, .2, { at: [.46, 2.97, 0], top: [1, .6], bevel: .015 }));
    k.part('lamp', { parent: 'turret', pivot: [0, 3.2, 0], breakAt: .45 }); k.m('foe').cyl(.2, .4, .24, { axis: 'z', n: 14, at: [0, 3.2, -.14] }).cyl(.4, .42, .26, { axis: 'z', n: 14, at: [0, 3.2, .1], cap: 'gun' }); k.m('foeMark').cyl(.425, .43, .08, { axis: 'z', n: 14, at: [0, 3.2, .1] }); k.m('foeDark').cyl(.14, .16, .12, { axis: 'z', n: 10, at: [0, 3.2, -.3] }).cyl(.07, .07, .96, { axis: 'x', n: 8, at: [0, 3.2, 0] }); k.m('lampWarm').cyl(.35, .33, .04, { axis: 'z', n: 14, at: [0, 3.2, .245] });
    for (const x of [-.17, 0, .17]) k.m('foeDark').box(.03, .68 - Math.abs(x) * .5, .03, { at: [x, 3.2, .275] }); k.m('foe2').box(.34, .06, .34, { at: [0, 3.62, .06], bevel: .02 }); k.mount('beam', [0, 3.2, .3]);
    return { anim(e, P) { const w = e.wreck || 0; P.turret.ry = e.aim || 0; P.lamp.rx = -(e.aimP || 0) * (1 - w) + .7 * w; } };
  },

  // ================================================================ launch complex: raised apron with blast trench, gantry, missile
  launchsite(k) {
    const X0 = -.35, X1 = 1.15, Z0 = -.5; // the trench runs from under the missile to the front
    k.m('concrete2'); for (const [a, b, c, d] of [[-3, X0, -3, 3], [X1, 3, -3, 3], [X0, X1, -3, Z0]]) k.box(b - a, .86, d - c, { at: [(a + b) / 2, .43, (c + d) / 2] }); // apron, three blocks around the trench
    k.m('concreteDark').box(X1 - X0, .12, 3 - Z0, { at: [(X0 + X1) / 2, .06, (3 + Z0) / 2] }); k.m('darksteel').prism([[Z0, .1], [1.5, .1], [.5, .3], [Z0, .84]], X0 + .02, X1 - .02, { axis: 'x' }); // flame deflector
    const cop = (x, z, w, d) => { const a = w > d, l = Math.max(w, d) / 2; strut(k, a ? [x - l, .94, z] : [x, .94, z - l], a ? [x + l, .94, z] : [x, .94, z + l], .28, { m: 'concrete', h: .17, caps: true }); }; cop(-2.86, 0, .28, 6); cop(2.86, 0, .28, 6); cop(0, -2.86, 5.4, .28); cop(-1.57, 2.86, 2.3, .28); cop(1.98, 2.86, 1.5, .28); // parapet
    for (const [x, z, w, d] of [[-1.75, 1.5, 1.7, 1.9], [2.05, -.5, 1.1, 1.8], [-.4, -1.95, 2.6, 1.3], [2.0, 1.75, 1.1, 1.6]]) k.m('concrete').box(w, .05, d, { at: [x, .875, z] }); for (const x of [X0 - .09, X1 + .09]) k.m('hazard').box(.12, .05, 3.0, { at: [x, .885, 1.1] }); k.m('foeMark').box(1.74, .055, .12, { at: [.4, .885, Z0 - .12] });
    // launch table over the trench
    k.m('foe2'); for (const s of [1, -1]) k.box(.2, .2, 1.7, { at: [.4 + s * .5, 1.0, .4] }); for (const s of [1, -1]) k.box(1.6, .16, .2, { at: [.4, 1.02, .4 + s * .55] }); annulus(k, .56, .54, .4, .4, 1.04, 1.18, { n: 12, at: [.4, 0, .4], m: 'darksteel' }); for (let i = 0; i < 4; i++) k.at([.4, 1.1, .4], [0, PI / 4 + i * PI / 2, 0], q => { q.m('foe').box(.16, .34, .2, { at: [0, .1, .56], bevel: .03 }); });
    // gantry
    k.m('foe2').box(1.5, .3, 1.5, { at: [-1.6, 1.0, -.6], bevel: .06 }); lattice(k, [-1.6, 1.1, -.6], 5.9, .98, .86, 5, .13, 'foe'); strut(k, [-1.6, 1.1, -.6], [-1.6, 5.8, -.6], .44, { m: 'foeDark', L: .78 }); for (const y of [2.06, 3.98]) { k.m('foe2').box(1.3, .09, 1.3, { at: [-1.6, y, -.6] }); k.m('foeMark').box(1.32, .12, .07, { at: [-1.6, y + .02, .05] }); }
    k.m('foe2').box(1.2, .34, 1.2, { at: [-1.6, 5.96, -.6], bevel: .06 }); k.m('foeMark').box(1.22, .12, 1.22, { at: [-1.6, 5.96, -.6] }); k.m('foe').bar([-1.6, 6.2, -.6], [.1, 6.2, .1], .14); k.m('gun').box(.06, .3, .06, { at: [-1.6, 6.22, -.6] }); k.m('lampRed').box(.12, .12, .12, { at: [-1.6, 6.42, -.6] }); k.m('steel').bar([.06, 6.14, .08], [.06, 5.5, .08], .05); k.m('lampWarm').box(.03, .14, .24, { at: [-1.13, 4.6, -.6] }).box(.03, .14, .24, { at: [-1.13, 2.7, -.6] });
    // control box, propellant tanks, lamp post
    k.m('foe').box(1.3, .72, 1.0, { at: [-2.05, 1.2, 1.7], bevel: .08 }); k.m('foe2').box(1.4, .1, 1.1, { at: [-2.05, 1.58, 1.7], bevel: .03 }); k.windows([-2.15, 1.32, 2.2], '+z', 3, .28, .2, .14).windows([-1.4, 1.32, 1.7], '+x', 2, .3, .2, .14); k.m('foeMark').box(.3, .04, 1.0, { at: [-1.7, 1.645, 1.7] }); louvres(k, -2.3, 1.63, 1.6, .4, .4, 3); k.m('foeDark').box(.24, .44, .06, { at: [-1.62, 1.1, 2.2] });
    for (const z of [-2.2, -1.5]) { k.m('steel').loft([k.ring(.1, .2, { y: 1.25, n: 10 }), k.ring(.22, .32, { y: 1.25, n: 10 }), k.ring(1.7, .32, { y: 1.25, n: 10 }), k.ring(1.82, .2, { y: 1.25, n: 10 })], { smooth: true, at: [.7, 0, z], rot: [0, PI / 2, 0] }); k.m('foeMark').loft([k.ring(.8, .335, { y: 1.25, n: 10 }), k.ring(1.02, .335, { y: 1.25, n: 10 })], { smooth: true, at: [.7, 0, z], rot: [0, PI / 2, 0] }); for (const x of [1.15, 2.1]) k.m('foe2').box(.14, .3, .56, { at: [x, 1.0, z] }); }
    k.m('copper').tube([[.8, 1.1, -1.5], [.1, 1.06, -1.4], [-.4, 1.06, -1.2], [-.9, 1.06, -.9]], .07); k.m('foeDark').box(.1, .7, .1, { at: [2.4, 1.2, 2.45] }); headlight(k, 2.4, 1.6, 2.46, 1.9); k.m('green').box(.7, .4, .5, { at: [2.2, 1.08, .4], bevel: .05 }); k.m('foe2').box(.5, .5, .4, { at: [2.3, 1.12, 1.2], bevel: .05 }); k.m('lampGreen').box(.2, .08, .03, { at: [2.3, 1.2, 1.41] }); k.mount('smoke', [.4, .7, 1.6], [0, .6, 1]);
    // swing arms
    k.part('arms', { pivot: [-1.6, 3.5, -.6], breakAt: .5 }); for (const [y, h] of [[2.5, .2], [4.4, .26]]) { k.m('foe').bar([-1.35, y, -.45], [-.1, y, .16], .2, { h }); k.m('foeDark').box(.2, .34, .5, { at: [-.03, y, .2], rot: [0, .45, 0] }); k.m('foeMark').bar([-.8, y + .02, -.182], [-.6, y + .02, -.085], .22, { h: h + .02 }); }
    // the missile
    k.part('rocket', { pivot: [.4, 1.2, .4], breakAt: .9 }); k.at([.4, 0, .4], [0, 0, 0], q => {
      const C = (r0, r1, a, b, m, n = 12) => q.m(m).cyl(r0, r1, b - a, { at: [0, (a + b) / 2, 0], n }); C(.24, .36, 1.12, 1.3, 'heat'); C(.42, .42, 1.3, 3.5, 'stripe'); C(.432, .432, 1.5, 1.66, 'foe2'); C(.432, .432, 2.9, 3.12, 'foeMark'); C(.42, .34, 3.5, 3.72, 'foe2'); C(.34, .34, 3.72, 4.7, 'stripe'); C(.352, .352, 4.5, 4.7, 'foeMark'); C(.34, .17, 4.7, 5.35, 'foe'); C(.17, .02, 5.35, 5.75, 'foeMark');
      for (let i = 0; i < 4; i++) q.at([0, 0, 0], [0, i * PI / 2 + PI / 4, 0], r => { r.m('foe2').prism([[.36, 1.3], [.72, 1.22], [.72, 1.6], [.4, 2.2], [.36, 2.2]], -.035, .035, { axis: 'x' }); }); q.m('foeDark').box(.1, 1.7, .08, { at: [.2, 2.5, .4], rot: [0, .5, 0] }); q.mount('ex', [0, 1.1, 0], [0, -1, 0]); });
    /** open 0..1 swings the arms away; charge lets the missile rise off the table when it is launched: e.launch = height (set by the simulation), P.rocket hidden with e.off.rocket */
    return { anim(e, P) { P.arms.ry = -1.25 * clamp(e.open || 0); P.rocket.y = e.launch || 0; } };
  },
};
