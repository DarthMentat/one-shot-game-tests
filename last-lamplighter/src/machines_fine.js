// The fine machines: signal, harbour light, tower clock, telescope, orrery, heliostat and the great apparatus at the summit. Same rules as machines_works.js.
import { THREE, clamp, lerp, smooth, damp, angDiff, TAU } from './shared.js';
import { box, cyl, lathe, tube, beam, prism, dec, ring, plate, wheel, studs, dial, needle, flange, push, pop, at, scl, surf, SURF, mul, mix, edge } from './machines_kit.js';

const { GLOW, FIRE, WOOD, STONE, MIRROR } = SURF, PI = Math.PI;
const wood = fn => surf(WOOD, fn, 0), glow = fn => surf(GLOW, fn, 0), clean = fn => surf(0, fn, 0), stone = fn => surf(STONE, fn, 0), mirror = fn => surf(MIRROR, fn, 0);
const gaugeA = v => (.72 - 1.44 * v) * PI;

const signal = {
  big: true,
  make(k) {
    const c = k.c, Y = 5.15, LA = -.18, LB = LA - .9, glass = (name, col) => k.add(name, () => glow(() => plate(.105, .03, 12, .36, 0, 0, col))); k.body(() => {
      stone(() => box(.74, .2, .74, 0, 0, 0, c.stone)); box(.46, .24, .46, 0, .18, 0, c.iron, { tx: .7, tz: .7 }); wood(() => box(.24, 5.5, .24, 0, .3, 0, mul(c.cream, .82), { tx: .74, tz: .74 })); box(.25, 1.15, .25, 0, .4, 0, c.dark);
      lathe([[.16, 0], [.2, .05], [.12, .1], [.07, .16], [.11, .26], [.07, .36], [.025, .4], [.02, .58], [0, .6]], 10, 0, 5.78, 0, c.iron); // finial
      for (const x of [-.13, .13]) beam([x, .3, -.32], [x * .9, 4.7, -.26], .04, .05, c.iron, { c: 0 }); for (let i = 0; i < 14; i++) box(.26, .035, .04, 0, .5 + i * .3, -.31 + i * .004, c.steel, { c: 0 }); // ladder
      box(.5, .06, .4, 0, 4.42, -.22, c.iron); box(.3, .3, .1, 0, Y - .15, .12, c.iron); plate(.1, .14, 10, 0, Y, .17, c.steel); box(.3, .06, .34, .34, Y - .38, .02, c.iron); // lamp bracket
      box(.22, .3, .2, .34, Y - .32, -.0, c.dark); lathe([[.11, 0], [.05, .1], [.05, .14], [0, .16]], 8, .34, Y - .02, 0, c.dark); box(.2, .2, .14, 0, .82, .16, c.iron); plate(.07, .12, 8, 0, .92, .24, c.steel);
      box(.3, .22, .06, 0, 1.4, .15, c.cream, { c: 0 }); box(.14, .1, .06, 0, 1.46, .165, c.black, { c: 0 });
    }, { rust: .35 });
    const arm = k.add('arm', () => clean(() => { // arm to the left of the post, spectacle to the right
      box(1.42, .3, .05, -.83, -.15, 0, c.red, { c: 0 }); box(.17, .3, .06, -1.22, -.15, .002, c.cream, { c: 0 }); box(1.42, .035, .07, -.83, .13, 0, c.iron, { c: 0 }); box(1.42, .035, .07, -.83, -.165, 0, c.iron, { c: 0 }); plate(.13, .1, 12, 0, 0, 0, c.iron); box(.3, .1, .06, .1, -.05, 0, c.iron);
      for (const a of [LA, LB]) ring(.1, .155, .06, 12, Math.cos(a) * .36, Math.sin(a) * .36, 0, c.iron);
    }), { rust: .1 });
    const red = glass('red', [1, .13, .05]), green = glass('green', [.16, .8, .42]), weight = k.add('weight', () => { box(.72, .06, .05, .12, -.03, 0, c.steel); box(.18, .24, .14, .4, -.12, 0, c.iron); plate(.08, .1, 8, 0, 0, 0, c.steel); }), rod = k.add('rod', () => clean(() => box(.04, 1, .04, 0, 0, 0, c.steel, { c: 0 }))); let a = k.t?.done || (!k.t && k.level.bands[k.p.band]?.life > .5) ? 1 : 0, v = 0;
    return s => {
      const want = s.run > 0 ? 1 : s.busy ? .1 * smooth(.4, .9, s.work) : 0; if (s.dt) { const n = Math.min(4, Math.ceil(s.dt / .012)), h = s.dt / n; for (let i = 0; i < n; i++) { v += ((want - a) * 55 - v * 5.5) * h; a += v * h; if (a > 1.02 && v > 0) v *= -.35; } } else a = want;
      const g = a * .9; k.place(arm, 0, Y, .28, 0, 0, g + s.jig * .012); k.place(red, 0, Y, .28, 0, 0, g + LA); k.place(green, 0, Y, .28, 0, 0, g + LB); const fl = .85 + .06 * Math.sin(s.t * 11); k.glow(red, fl * (1 - smooth(.15, .5, a))); k.glow(green, fl * smooth(.6, .95, a)); k.place(weight, 0, .92, .33, 0, 0, .3 - a * .5 + s.jig * .03);
      const x0 = -.13 * Math.cos(.3 - a * .5), y0 = .92 - .13 * Math.sin(.3 - a * .5), x1 = -.14 * Math.cos(g), y1 = Y - .14 * Math.sin(g); k.place(rod, x0, y0, .33, 0, 0, -Math.atan2(x1 - x0, y1 - y0), null, 1, Math.hypot(x1 - x0, y1 - y0), 1);
    };
  },
};

const beacon = {
  big: true,
  make(k) {
    const c = k.c, wall = mix(c.cream, c.stone, .35), band = mix(mix(c.red, c.stone, .3), c.dark, .2), Y = 7.1; k.body(() => {
      stone(() => { box(2.38, .3, 2.38, 0, 0, 0, c.stone, { c: .06 }); lathe([[1.14, 0], [1.1, .34], [1.02, .4]], 8, 0, .28, 0, mul(c.stone, .9), { flat: 1, ph: 0 }); });
      stone(() => lathe([[.98, .6], [.9, 1.75], [.9, 1.75], [.82, 2.9, band], [.82, 2.9], [.745, 4.05], [.745, 4.05], [.67, 5.2, band], [.67, 5.2], [.64, 5.62]], 8, 0, 0, 0, wall, { flat: 1, ph: 0 }));
      for (const y of [1.75, 2.9, 4.05, 5.2]) { const r = lerp(.985, .64, (y - .6) / 5.02); lathe([[r, -.05], [r + .045, -.03], [r + .045, .03], [r, .05]], 8, 0, y, 0, c.iron, { flat: 1, ph: 0 }); }
      // door, windows (one facet looks at +z, one at +x)
      at(0, 0, .885, 0, -.07, 0, () => { box(.62, 1.34, .16, 0, .42, .0, c.dark); wood(() => box(.46, 1.14, .1, 0, .42, .06, c.green)); box(.05, .1, .06, .15, .96, .12, c.brass, { c: 0 }); }); for (const [y, r] of [[2.3, .845], [3.48, .775], [4.6, .7]]) for (const f of [0, 1]) at(0, y, 0, f * PI / 2, -.07, 0, () => { box(.3, .46, .1, 0, -.2, r * .925 + .02 - .0, mul(c.stone, .9)); dec(.18, .3, 0, .03, r * .925 + .075, '+z', [.01, .013, .018]); });
      // gallery
      lathe([[.64, -.42], [.72, -.3], [1.12, -.08], [1.32, -.06], [1.32, .04], [.6, .05]], 16, 0, 5.98, 0, c.iron); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU; beam([Math.sin(a) * .66, 5.42, Math.cos(a) * .66], [Math.sin(a) * 1.22, 5.92, Math.cos(a) * 1.22], .06, .08, c.main, { c: 0 }); }
      for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * TAU; box(.035, .6, .035, Math.sin(a) * 1.27, 6.02, Math.cos(a) * 1.27, c.main, { c: 0 }); } for (const y of [6.32, 6.62]) lathe([[1.25, 0], [1.29, 0], [1.29, .035], [1.25, .035], [1.25, 0]], 24, 0, y, 0, c.main);
      lathe([[.8, 0], [.8, .36], [.84, .38], [.84, .45], [.7, .46]], 12, 0, 6.02, 0, c.main, { ph: 0 }); lathe([[.7, 0], [.86, 0], [.86, .08], [.7, .08]], 12, 0, 7.74, 0, c.main, { ph: 0 }); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; box(.045, 1.3, .045, Math.cos(a) * .78, 6.46, Math.sin(a) * .78, c.main, { r: [0, -a, 0], c: 0 }); } lathe([[.76, 0], [.8, 0], [.8, .04], [.76, .04]], 12, 0, 7.1, 0, c.main, { ph: 0 });
      lathe([[.92, 0], [.94, .04], [.66, .24], [.3, .42], [.12, .5], [.12, .58], [.19, .64], [.19, .7], [.1, .78], [0, .8]], 12, 0, 7.8, 0, mix(c.copper, c.green, .55)); box(.03, .3, .03, 0, 8.55, 0, c.iron, { c: 0 }); lathe([[.17, 0], [.17, .28]], 10, 0, 6.4, 0, c.brass);
    }, { rust: .35 });
    const lens = k.add('lens', () => { // three bull's eyes in rings of glass
      const gc = [1, .74, .4]; for (let i = 0; i < 3; i++) at(0, 0, 0, i / 3 * TAU, 0, 0, () => { glow(() => { plate(.17, .08, 12, 0, 0, .42, [1.25, 1, .62]); for (const [r, d] of [[.24, .4], [.33, .36], [.42, .3]]) lathe([[r - .035, 0], [r, .03], [r + .035, 0]], 14, 0, 0, d, gc, { ax: 'z' }); }); lathe([[.45, 0], [.49, 0], [.49, .06], [.45, .06], [.45, 0]], 14, 0, 0, .26, c.brass, { ax: 'z', ro: .45 }); });
      lathe([[.5, -.03], [.52, 0], [.5, .03], [.3, .03]], 14, 0, -.52, 0, c.brass); lathe([[.3, -.02], [.46, -.02], [.42, .05], [.1, .12], [0, .12]], 14, 0, .5, 0, c.brass); glow(() => lathe([[0, -.2], [.1, -.14], [.12, 0], [.08, .16], [0, .2]], 9, 0, 0, 0, [1.5, 1.1, .6]));
    }, { rust: .02 }), L = k.t?.lamp || k.level.lamps?.find(l => l.id === k.t?.id) || k.t; let yaw = k.p.id % 6;
    return s => { const on = k.t ? Math.max(0, L?.level ?? s.run) : s.v; yaw += s.dt * (.25 * smooth(0, .3, on) + .8 * smooth(.4, 1, on)); k.place(lens, 0, Y, 0, yaw); k.glow(lens, .02 + 1.35 * Math.min(1.1, on)); };
  },
};

const clockwork = {
  make(k) {
    const c = k.c, G1 = [-.86, 1.36, .62], G2 = [.04, 1.72], ES = [.66, 2.12], b = c.brass; k.body(() => {
      wood(() => { box(3, .12, 1.6, 0, 0, 0, c.wood, { c: .02 }); }); for (const x of [-1.3, 1.3]) { box(.16, .3, 1.36, x, .12, 0, c.main); }
      for (const z of [-.42, .3]) { for (const x of [-1.3, 1.3]) { box(.14, 2.2, .12, x, .4, z, c.main); lathe([[.1, 0], [.12, .05], [.05, .1], [.09, .2], [0, .28]], 9, x, 2.68, z, b, { ro: .5 }); } box(2.76, .14, .12, 0, .5, z, c.main); box(2.76, .12, .12, 0, 2.58, z, c.main); for (const [x, y] of [[G1[0], G1[1]], G2, ES]) box(.08, z > 0 ? y - .5 : 2.1, .08, x, .56, z, mul(c.main, .85)); for (const [x, y] of [[G1[0], G1[1]], G2, ES]) plate(.1, .2, 9, x, y, z, b); }
      for (const x of [-1.3, 1.3]) box(.12, .12, .72, x, 2.5, -.06, c.main); box(.34, .16, .5, .66, 2.66, .36, c.iron); box(.08, .22, .1, .66, 2.56, .58, c.steel); // pendulum cock
      tube([[-.86, 1.36, -.42], [-.86, 1.36, -.6]], .06, 7, c.steel); box(.1, .5, .1, 1.05, .56, .3, c.main); dial(.3, -.86, 2.28, .42, b); box(.46, .22, .03, -.86, .5 + .05, .375, c.cream, { c: 0 });
    }, { rust: .12 });
    const g1 = k.add('g1', () => { wheel(.6, mix(b, c.dark, .5), { w: .1, rim: .08, n: 5, sw: .07, hub: .1, teeth: 36, th: .06, mark: c.steel, hubCol: c.iron, seg: 30 }); clean(() => { lathe([[.05, -.46], [.05, .4]], 8, 0, 0, 0, c.steel, { ax: 'z' }); }); lathe([[.12, -.34], [.3, -.34], [.3, -.3], [.24, -.3], [.24, -.06], [.12, -.06]], 14, 0, 0, 0, mul(c.wood, .9), { ax: 'z' }); for (let i = 0; i < 4; i++) lathe([[.24, 0], [.262, .028], [.24, .056]], 14, 0, 0, -.29 + i * .056, mul(c.cream, .6), { ax: 'z' }); }, { rust: .02 });
    const g2 = k.add('g2', () => { at(0, 0, .0, 0, 0, 0, () => wheel(.28, c.steel, { w: .13, rim: .08, n: 3, sw: .08, hub: .08, teeth: 16, th: .06, seg: 16 })); at(0, 0, .16, 0, 0, 0, () => wheel(.5, b, { w: .07, rim: .065, n: 4, sw: .055, hub: .09, teeth: 40, th: .05, mark: c.steel, seg: 26 })); clean(() => lathe([[.04, -.46], [.04, .36]], 7, 0, 0, 0, c.steel, { ax: 'z' })); }, { rust: .02 });
    const esc = k.add('esc', () => { at(0, 0, .16, 0, 0, 0, () => wheel(.15, c.steel, { w: .1, rim: .05, n: 3, sw: .05, hub: .05, teeth: 10, th: .045, seg: 12 })); at(0, 0, .3 - .02, 0, 0, 0, () => { wheel(.27, c.steel, { w: .05, rim: .045, n: 4, sw: .04, hub: .06, mark: c.steel, seg: 20 }); for (let i = 0; i < 20; i++) { push(0, 0, 0, 0, 0, i / 20 * TAU); box(.035, .11, .045, 0, .25, 0, edge(c.steel), { r: [0, 0, .5], c: 0 }); pop(); } }); clean(() => lathe([[.035, -.46], [.035, .4]], 7, 0, 0, 0, c.steel, { ax: 'z' })); }, { rust: .02 });
    const anchor = k.add('anchor', () => clean(() => { box(.09, .2, .05, 0, -.18, .28, c.steel); for (const q of [-1, 1]) { beam([0, -.12, .28], [q * .24, -.24, .28], .05, .07, c.steel, { c: 0 }); box(.05, .12, .05, q * .25, -.32, .28, c.steel, { c: 0 }); } })), pend = k.add('pend', () => clean(() => { wood(() => box(.07, 1.86, .04, 0, -1.88, .0, mul(c.wood, 1.2), { c: 0 })); lathe([[0, -.07], [.2, -.05], [.26, 0], [.2, .05], [0, .07]], 18, 0, -1.86, 0, b, { ax: 'z', ro: .42 }); box(.05, .22, .05, 0, -2.22, 0, c.steel, { c: 0 }); }));
    const fan = k.add('fan', () => clean(() => { for (const q of [-1, 1]) box(.3, .2, .02, q * .22, -.1, 0, c.main, { r: [.5, 0, 0], c: 0 }); plate(.05, .1, 7, 0, 0, 0, b); })), hand = k.add('hand', () => clean(() => { box(.05, .27, .025, 0, -.04, .05, [.03, .03, .035], { tx: .3, c: 0 }); })), weight = k.add('wt', () => { lathe([[0, 0], [.15, 0], [.17, .03], [.17, .34], [.15, .38], [.03, .42], [.03, 1], [0, 1]], 12, 0, 0, 0, c.iron); }); let step = 0;
    return s => {
      const w = 3.3, ph = s.ph * w, sw = Math.sin(ph) * .13 * smooth(0, .5, s.v) + s.jig * .05; step = (Math.floor(ph / PI) + smooth(.1, .42, (ph / PI) % 1)) * TAU / 40; // half a tooth each swing
      const e = step * 4.4, r2 = -e * .15 / .5 * 1, r1 = -r2 * .28 / .6; k.place(esc, ES[0], ES[1], 0, 0, 0, e); k.place(g2, G2[0], G2[1], 0, 0, 0, r2 + .04); k.place(g1, G1[0], G1[1], 0, 0, 0, r1); k.place(anchor, ES[0], 2.6, 0, 0, 0, -sw * 1.4); k.place(pend, .66, 2.62, .56, 0, 0, sw);
      k.place(fan, 1.05, 1.2, .34 + .1, 0, 0, s.ph * 7); k.place(hand, -.86, 2.28, .42, 0, 0, r2 * .5 - 1); k.place(weight, -.4, .62 + .06 * Math.sin(r1 * .5), -.32); k.glow(k.parts[0], .5 * s.v);
    };
  },
};

/** world direction (azimuth measured so that x = sin, z = cos) of a machine that must not be mirrored */
const localAz = (k, a) => a - (k.p.rot || 0);

const telescope = {
  big: true, fixed: true,
  make(k) {
    const c = k.c, PY = 2.72; k.body(() => {
      stone(() => { box(1.9, .18, 1.9, 0, 0, 0, c.stone, { c: .05 }); box(1.3, .2, 1.3, 0, .17, 0, mul(c.stone, .95), { c: .04 }); }); lathe([[.52, 0], [.5, .1], [.36, .24], [.3, .5], [.27, 1.3], [.34, 1.42], [.34, 1.54], [.2, 1.56]], 12, 0, .36, 0, c.main, { flat: 1 }); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU; box(.09, .07, .09, Math.cos(a) * .47, .36, Math.sin(a) * .47, c.steel, { c: 0 }); }
      ring(.3, .46, .07, 28, 0, 0, 0, c.brass, { ax: 'y', rx: 0 }); box(.3, .26, .1, 0, 1.0, .34, c.iron, { c: .02 }); dial(.13, 0, 1.13, .4, c.brass);
    }, { rust: .12 });
    const yoke = k.add('yoke', () => { lathe([[.32, 0], [.32, .09], [.2, .14], [.16, .3]], 16, 0, 1.92, 0, c.iron); at(0, 1.97, 0, 0, PI / 2, 0, () => wheel(.45, c.brass, { w: .06, rim: .06, n: 5, sw: .06, hub: .2, teeth: 36, th: .035, seg: 28 })); for (const x of [-.31, .31]) { box(.11, .84, .28, x, 2.06, 0, c.main, { tz: .62 }); plate(.0, 0, 3, 0, 0, 0, c.iron); at(x * 1.12, PY, 0, PI / 2, 0, 0, () => plate(.15, .1, 12, 0, 0, 0, c.brass)); } box(.74, .16, .3, 0, 2.02, 0, c.main); at(.44, PY - .55, 0, PI / 2, 0, 0, () => wheel(.17, c.brass, { w: .04, rim: .035, n: 4, sw: .03, hub: .04, seg: 14 })); }, { rust: .1 });
    const tubeP = k.add('tube', () => clean(() => { // along +z
      const b = c.brass, T = mix(c.main, c.cream, .32); lathe([[.17, -1.12], [.18, -1.08], [.21, .3], [.225, 1.2], [.225, 1.22]], 18, 0, 0, 0, T, { ax: 'z', ro: .6 }); for (const [z, r] of [[-1.1, .2], [-.28, .22], [.28, .235], [1.16, .255]]) lathe([[r - .04, -.05], [r, -.05], [r, .05], [r - .04, .05]], 18, 0, 0, z, b, { ax: 'z', ro: .42 }); lathe([[.225, 1.2], [.265, 1.24], [.265, 1.66], [.24, 1.68], [.24, 1.3]], 18, 0, 0, 0, b, { ax: 'z', ro: .45 }); mirror(() => plate(.23, .02, 16, 0, 0, 1.4, [.5, .7, .9]));
      lathe([[.17, -1.12], [.1, -1.18], [.1, -1.42], [.075, -1.44], [.075, -1.62], [.1, -1.66], [.1, -1.7], [0, -1.7]], 12, 0, 0, 0, b, { ax: 'z', ro: .42 }); lathe([[.05, -.9], [.055, -.2], [.07, -.1], [.07, .0], [0, 0]], 9, 0, .31, 0, b, { ax: 'z' }); for (const z of [-.75, -.15]) box(.05, .13, .05, 0, .19, z, c.iron, { c: 0 });
      lathe([[0, -.7], [.15, -.68], [.15, -.46], [0, -.44]], 12, 0, -.3, 0, c.iron, { ax: 'z' }); box(.06, .14, .1, 0, -.3, -.57, c.iron, { c: 0 }); at(0, 0, 0, PI / 2, 0, 0, () => plate(.12, .7, 10, 0, 0, 0, c.steel)); at(.16, .0, -.05, PI / 2, 0, 0, () => ring(.18, .3, .05, 22, 0, 0, 0, b, { ro: .45 })); at(.15, -.08, -1.2, PI / 2, 0, 0, () => wheel(.09, b, { w: .04, rim: .03, n: 3, sw: .03, hub: .03, seg: 10 }));
    })); const seed = k.p.id % 5, park = { a: localAz(k, .55 + .3 * (seed - 2)), e: -.14 }; let az = park.a, el = park.e, first = true;
    return s => { // parked with its nose down; when it lives it swings slowly to the sky on the left and follows a star
      const live = smooth(.05, .5, s.run), ta = localAz(k, -1.15 + .22 * Math.sin(s.t * .07 + seed)), te = .72 + .1 * Math.sin(s.t * .05 + seed); if (first) { first = false; if (s.run > .9) { az = ta; el = te; } }
      const vm = .55 * live * s.dt; az += clamp(angDiff(az, ta) * 1.2, -1, 1) * vm; el += clamp((te - el) * 1.5, -.7, .7) * vm; k.place(yoke, 0, 0, 0, az + s.jig * .01); k.place(tubeP, Math.sin(az) * 0, PY, 0, az + s.jig * .01, -el - s.jig * .012); k.glow(tubeP, .5 * live); k.glow(k.parts[0], live * .7);
    };
  },
};

const PLANETS = [[.62, .085, 0xa59a86, 0], [.86, .115, 0xc0a070, .1], [1.1, .12, 0x6f8fa0, -.04, 'moon'], [1.34, .1, 0x94685a, .14], [1.6, .17, 0xb89a6c, .02, 'ring']];
const orrery = {
  make(k) {
    const c = k.c, b = c.brass; k.body(() => {
      stone(() => { lathe([[1.5, 0], [1.5, .14], [1.44, .18], [0, .18]], 24, 0, 0, 0, c.stone); lathe([[1.1, .18], [1.1, .3], [1.05, .34], [0, .34]], 24, 0, 0, 0, mul(c.stone, .93)); });
      lathe([[.5, .32], [.42, .42], [.22, .6], [.2, 1.0], [.32, 1.2], [.46, 1.28], [.46, 1.4], [.2, 1.42]], 16, 0, 0, 0, c.main); for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * TAU; at(0, 0, 0, a, 0, 0, () => { tube([[.3, .5, 0], [.66, .5, 0], [.84, .8, 0], [.88, 1.12, 0]], .055, 7, c.main); }); }
      lathe([[.82, 0], [1.02, 0], [1.02, .08], [.82, .08], [.82, 0]], 32, 0, 1.12, 0, b, { ro: .5 }); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; box(i % 6 ? .06 : .12, .015, .025, Math.cos(a) * .92, 1.2, Math.sin(a) * .92, c.black, { r: [0, -a, 0], c: 0 }); } lathe([[.05, 1.4], [.05, 2.7]], 9, 0, 0, 0, c.steel); at(.5, .72, .62, PI * .22, 0, 0, () => { box(.26, .24, .2, 0, 0, 0, c.iron); });
    }, { rust: .06 });
    const sun = k.add('sun', () => { glow(() => lathe([[0, -.27], [.16, -.22], [.25, -.1], [.27, 0], [.25, .1], [.16, .22], [0, .27]], 16, 0, 0, 0, [1, .66, .28])); for (const r of [0, PI / 2]) at(0, 0, 0, r, 0, 0, () => lathe([[.28, -.018], [.305, -.018], [.305, .018], [.28, .018], [.28, -.018]], 20, 0, 0, 0, b, { ax: 'z' })); }, { rust: 0 });
    const hub = k.add('hub', () => { at(0, 0, 0, 0, PI / 2, 0, () => { wheel(.4, b, { w: .06, rim: .05, n: 5, sw: .05, hub: .1, teeth: 30, th: .04, mark: c.steel, seg: 24 }); }); }, { rust: 0 }), pin = k.add('pinion', () => { at(0, 0, 0, 0, PI / 2, 0, () => wheel(.16, c.steel, { w: .1, rim: .06, n: 3, sw: .05, hub: .05, teeth: 12, th: .04, seg: 12 })); lathe([[.03, -.5], [.03, .1]], 7, 0, 0, 0, c.steel); }, { rust: 0 });
    const arms = PLANETS.map(([r, s, col, dy, ex], i) => k.add('p' + i, () => clean(() => { lathe([[.05, -.03], [.085, -.03], [.085, .03], [.05, .03]], 9, 0, 0, 0, b); box(r, .035, .05, r / 2, -.018, 0, b, { c: 0 }); box(.2, .05, .07, -.16, -.025, 0, b, { c: 0 }); const h = .3 + dy; cyl(.02, .02, h, 6, r, 0, 0, c.steel); const K = [((col >> 16) / 255) ** 2.2, ((col >> 8 & 255) / 255) ** 2.2, ((col & 255) / 255) ** 2.2]; lathe(Array.from({ length: 9 }, (_, q) => [Math.sin(q / 8 * PI) * s, -Math.cos(q / 8 * PI) * s]), 12, r, h + s * .8, 0, K, { ro: .5 }); if (ex === 'ring') at(r, h + s * .8, 0, 0, .35, .15, () => lathe([[s * 1.35, -.012], [s * 2, -.012], [s * 2, .012], [s * 1.35, .012], [s * 1.35, -.012]], 20, 0, 0, 0, mix(b, c.cream, .4))); }), { rust: 0 }));
    const moon = k.add('moon', () => clean(() => { box(.24, .02, .03, .12, 0, 0, b, { c: 0 }); lathe([[0, -.045], [.04, -.02], [.04, .02], [0, .045]], 8, .24, .04, 0, c.cream); })), F = new THREE.Matrix4();
    return s => { const t = s.ph + s.work * .3; k.place(sun, 0, 2.78, 0, t * .2); k.glow(sun, .04 + 1.1 * smooth(0, .8, s.run)); k.place(hub, 0, 1.5, 0, t * .55); k.place(pin, .56, 1.5, 0, -t * .55 * .4 / .16); PLANETS.forEach(([r, , , dy], i) => { const a = i * 2.1 + .6 + t * .75 * Math.pow(.62 / r, 1.2), y = 1.66 + (4 - i) * .13; k.place(arms[i], 0, y, 0, a); if (i === 2) { k.frame(F, 0, y, 0, a); k.place(moon, r, .3 + dy + .12, 0, t * 2.6, 0, 0, F); } }); };
  },
};

const heliostat = {
  fixed: true,
  make(k) {
    const c = k.c, b = c.brass, PY = 1.98, R = .82; k.body(() => {
      stone(() => box(1.7, .16, 1.7, 0, 0, 0, c.stone, { c: .05 })); lathe([[.5, 0], [.48, .1], [.26, .24], [.2, .4], [.18, .62], [.28, .7], [.28, .78], [.1, .8]], 12, 0, .15, 0, c.main); for (let i = 0; i < 3; i++) at(0, 0, 0, i / 3 * TAU + .5, 0, 0, () => { beam([.16, .62, 0], [.7, .2, 0], .08, .1, c.main); box(.2, .07, .2, .7, .15, 0, c.iron); }); box(.36, .34, .3, .0, .42, .34, mul(c.main, .9), { c: .02 }); dial(.12, 0, .6, .49, b);
    }, { rust: .12 });
    const yoke = k.add('yoke', () => { lathe([[.26, 0], [.26, .07], [.12, .12]], 14, 0, .94, 0, c.iron); at(0, .98, 0, 0, PI / 2, 0, () => wheel(.38, b, { w: .06, rim: .05, n: 5, sw: .05, hub: .15, teeth: 30, th: .035, seg: 24 })); tube([[0, 1.04, 0], [.5, 1.1, 0], [.88, 1.4, 0], [.93, PY, 0]], .06, 7, c.main); tube([[0, 1.04, 0], [-.5, 1.1, 0], [-.88, 1.4, 0], [-.93, PY, 0]], .06, 7, c.main); for (const x of [-.93, .93]) at(x, PY, 0, PI / 2, 0, 0, () => plate(.11, .1, 10, 0, 0, 0, b)); at(1.03, PY, 0, PI / 2, 0, 0, () => wheel(.2, b, { w: .04, rim: .035, n: 4, sw: .035, hub: .05, mark: c.steel, seg: 14 })); }, { rust: .1 });
    const mir = k.add('mirror', () => { plate(R + .03, .07, 32, 0, 0, -.05, c.dark); lathe([[R - .02, -.05], [R + .06, -.05], [R + .06, .05], [R - .02, .05], [R - .02, 0]], 32, 0, 0, 0, b, { ax: 'z', ro: .45 }); mirror(() => plate(R - .01, .02, 30, 0, 0, .02, [.75, .9, 1])); clean(() => { box(1.7, .09, .07, 0, -.045, -.12, c.iron); box(.09, 1.4, .07, 0, -.7, -.12, c.iron); }); }, { rust: 0 }), T = Math.asin(.75), A = Math.atan2(.35, .55), seed = k.p.id % 5; let az = localAz(k, A - .75), el = -.32, first = true;
    return s => { const live = smooth(.05, .5, s.run), ta = localAz(k, A + .1 * Math.sin(s.t * .11 + seed)), te = T - .12 + .08 * Math.sin(s.t * .09 + seed); if (first) { first = false; if (s.run > .9) { az = ta; el = te; } } const vm = .7 * live * s.dt; az += clamp(angDiff(az, ta) * 1.3, -1, 1) * vm; el += clamp((te - el) * 1.5, -.8, .8) * vm; k.place(yoke, 0, 0, 0, az + s.jig * .02); k.place(mir, 0, PY, 0, az + s.jig * .02, -el - s.jig * .02); k.glow(mir, live); k.glow(k.parts[0], live * .7); };
  },
};

// ---------------------------------------------------------------------------------------------------------------- the great apparatus
const apparatus = {
  big: true,
  make(k) {
    const c = k.c, b = c.brass, CY = 3.18; k.fires = [new THREE.Vector4(0, 0, 0, 0)]; const v = k.at(0, CY, 0); k.fires[0].set(v.x, v.y, v.z, 0);
    k.body(() => {
      stone(() => { lathe([[2.28, 0], [2.28, .16], [2.22, .2], [1.98, .2], [1.98, .36], [1.92, .4], [0, .4]], 32, 0, 0, 0, c.stone); }); lathe([[1.5, 0], [1.9, 0], [1.9, .025], [1.5, .025]], 40, 0, .4, 0, mix(b, c.dark, .45)); for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; box(i % 3 ? .08 : .2, .02, .03, Math.cos(a) * 1.68, .42, Math.sin(a) * 1.68, c.black, { r: [0, -a, 0], c: 0 }); }
      lathe([[.62, .4], [.6, .5], [.4, .66], [.34, 1.0], [.42, 1.12], [.5, 1.2], [.5, 1.3], [.2, 1.36]], 20, 0, 0, 0, c.main); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU; box(.1, .08, .1, Math.cos(a) * .55, .47, Math.sin(a) * .55, c.steel, { c: 0 }); }
      for (const s of [-1, 1]) { box(.5, .3, .8, s * 2.02, .18, 0, c.iron); prism([[-.36, .46], [.36, .46], [.13, 1.5], [.11, 2.85], [.2, 3.05], [.2, 3.32], [-.2, 3.32], [-.2, 3.05], [-.11, 2.85], [-.13, 1.5]], .2, s * 2.08, 0, 0, c.main); at(s * 2.06, CY, 0, PI / 2, 0, 0, () => plate(.19, .34, 16, 0, 0, 0, b, { ro: .45 })); dec(.1, 1.2, s * 2.08, 1.4 + .8, .115, '+z', mul(c.main, .6)); lathe([[.12, 0], [.14, .05], [.05, .1], [.1, .2], [0, .3]], 10, s * 2.08, 3.32, 0, b, { ro: .5 }); }
      // meridian arch, fixed: from standard to standard over the top
      for (let i = 0; i < 26; i++) { const a = PI * i / 26 + .06, a1 = PI * (i + 1) / 26 + .06; if (a > PI - .1) break; beam([Math.cos(a) * 2.06, CY + .1 + Math.sin(a) * 2.02, 0], [Math.cos(a1) * 2.06, CY + .1 + Math.sin(a1) * 2.02, 0], .16, .1, i % 2 ? b : mix(b, c.dark, .35), { c: 0, ro: .45 }); } lathe([[.1, 0], [.14, .05], [.06, .12], [0, .3]], 10, 0, 5.18, 0, b, { ro: .45 });
      // console in front
      box(.92, .5, .34, 0, .38, 1.96, c.iron); wood(() => box(.98, .1, .5, 0, .86, 1.96, c.wood, { r: [.35, 0, 0] })); at(0, .98, 2.0, 0, -.95, 0, () => { dial(.14, -.27, .02, 0, b); dial(.14, .27, .02, 0, b); }); beam([-1.55, .4, 1.35], [-1.55, 1.3, 1.35], .1, .1, c.main); beam([-1.55, .4, -1.35], [-1.55, 1.3, -1.35], .1, .1, c.main); beam([1.55, .4, -1.35], [1.55, 1.3, -1.35], .1, .1, c.main);
    }, { rust: .04 });
    const gear = k.add('gear', () => { at(0, 0, 0, 0, PI / 2, 0, () => wheel(1.36, mix(b, c.dark, .15), { w: .1, rim: .15, n: 8, sw: .09, hub: .42, teeth: 60, th: .07, mark: c.steel, seg: 48 })); }, { rust: 0 }), pin = k.add('pin', () => { at(0, 0, 0, 0, PI / 2, 0, () => wheel(.24, c.steel, { w: .18, rim: .08, n: 4, sw: .07, hub: .07, teeth: 12, th: .07, seg: 14 })); cyl(.05, .05, .5, 8, 0, -.36, 0, c.steel); }, { rust: 0 });
    const hoop = (name, R, w, h, col, extra) => k.add(name, () => clean(() => { lathe([[R - h, -w], [R, -w], [R, w], [R - h, w], [R - h, -w]], 56, 0, 0, 0, col, { ax: 'z', ro: .42 }); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; at(Math.cos(a) * (R - h / 2), Math.sin(a) * (R - h / 2), 0, 0, 0, a, () => box(.05, i % 3 ? .02 : .035, w * 2 + .02, 0, -.01, 0, c.black, { c: 0 })); } extra?.(); }), { rust: 0 });
    const R1 = hoop('r1', 1.84, .075, .1, b, () => { for (const s of [-1, 1]) at(0, s * 1.76, 0, PI / 2, 0, 0, () => 0); }), R2 = hoop('r2', 1.58, .065, .09, mix(b, c.steel, .55), () => { for (const s of [-1, 1]) lathe([[0, 0], [.07, .0], [.07, .16], [0, .16]], 8, 0, s * 1.65 - .08, 0, b); }), R3 = hoop('r3', 1.34, .06, .085, mix(b, c.copper, .6), () => { for (const s of [-1, 1]) lathe([[0, 0], [.06, .0], [.06, .16], [0, .16]], 8, s > 0 ? 1.3 : -1.46, 0, 0, b, { ax: 'x' }); for (const s of [-1, 1]) beam([0, s * 1.27, 0], [0, s * .62, 0], .07, .06, b, { c: 0 }); });
    const core = k.add('core', () => { clean(() => { for (const r of [0, PI / 2]) at(0, 0, 0, r, 0, 0, () => ring(.55, .63, .08, 32, 0, 0, 0, b, { ro: .4 })); at(0, 0, 0, 0, PI / 2, 0, () => ring(.55, .63, .08, 32, 0, 0, 0, b, { ro: .4 })); }); glow(() => { lathe(Array.from({ length: 11 }, (_, q) => [Math.sin(q / 10 * PI) * .5, -Math.cos(q / 10 * PI) * .5]), 22, 0, 0, 0, [1, .6, .24]); }); }, { rust: 0 });
    const mirs = [[-1.55, 1.35], [-1.55, -1.35], [1.55, -1.35]].map(p => [k.add('mir', () => { plate(.36, .05, 22, 0, 0, -.03, c.dark); lathe([[.32, -.04], [.38, -.04], [.38, .04], [.32, .04], [.32, 0]], 22, 0, 0, 0, b, { ax: 'z', ro: .4 }); mirror(() => plate(.325, .015, 20, 0, 0, .015, [.95, .9, .8])); }, { rust: 0 }), p]);
    const lights = Array.from({ length: 12 }, () => k.add('light', () => { lathe([[.09, 0], [.1, .03], [.07, .05]], 9, 0, 0, 0, b); glow(() => lathe([[.07, .03], [.05, .075], [0, .09]], 9, 0, 0, 0, [1, .62, .26])); }, { rust: 0 }));
    const lev = k.add('lev', () => clean(() => { box(.06, .5, .06, 0, 0, 0, c.steel, { c: 0 }); lathe([[0, 0], [.06, .03], [.07, .1], [0, .17]], 9, 0, .46, 0, c.red); })), nd = [0, 1].map(() => k.add('needle', () => needle(.14)));
    const lamp = { x: v.x, y: v.y, z: v.z, color: 0xffb060, intensity: 34, range: 15, flicker: .05, seed: 3, shadow: false, kind: 'apparatus', on: 0, level: 0 }; k.lamps.push(lamp); let g = 0, th = 0, kk = 0; const A = new THREE.Matrix4(), B2 = new THREE.Matrix4(); let lv = k.t?.done ? 1 : 0;
    return s => {
      kk = s.dt ? damp(kk, s.fin, 4, s.dt) : s.fin; const awake = Math.max(s.v * .35, kk), W = s.v * .4 + 2.3 * kk * kk; th += s.dt * W; g += s.dt * (s.v * .25 + .8 * kk); const breath = .92 + .08 * Math.sin(s.t * 2.1);
      k.place(gear, 0, .92 - .0, 0, g * .55); k.place(pin, 1.36 + .24 - .02, .92, 0, -g * .55 * 1.36 / .24);
      k.place(R1, 0, CY, 0, 0, .42 + th * .62 + s.jig * .01); k.frame(A, 0, CY, 0, 0, .42 + th * .62, 0); k.place(R2, 0, 0, 0, .75 + th * .85, 0, 0, A); k.frame(B2, 0, 0, 0, .75 + th * .85, 0, 0, A); k.place(R3, 0, 0, 0, 0, .9 + th * 1.15, 0, B2); k.place(core, 0, CY, 0, th * .5); k.glow(core, .03 + (.2 * s.v + .7 * kk + 1.5 * kk ** 3) * breath);
      mirs.forEach(([m, [x, z]], i) => { const a = Math.atan2(-x, -z), up = lerp(-.25, .72, smooth(.05 + i * .06, .35 + i * .06, Math.max(kk, s.v * .4))); k.place(m, x, 1.55, z, a, -up); k.glow(m, Math.max(kk * 1.2, .15 * s.v)); }); lights.forEach((l, i) => { const a = (i + .5) / 12 * TAU; k.place(l, Math.sin(a) * 2.12, .19, Math.cos(a) * 2.12); k.glow(l, 1.3 * Math.max(.0, smooth(i / 14, i / 14 + .12, kk))); });
      lv = s.dt ? damp(lv, s.run > 0 ? 1 : s.busy ? smooth(.3, .8, s.work) : 0, 10, s.dt) : (s.run > 0 ? 1 : 0); k.place(lev, .0, .9, 1.92, 0, -.5 + lv * 1.0 + s.jig * .03); nd.forEach((n, i) => { const x = i ? .27 : -.27; k.place(n, x, .98 + .02 * Math.cos(.95) + .03 * Math.sin(.95), 2.0 - .02 * Math.sin(.95) + .03 * Math.cos(.95), 0, -.95, gaugeA(.04 + (i ? .85 * kk : .5 * s.v + .3 * kk) + .015 * Math.sin(s.t * 9 + i) * awake)); });
      k.fires[0].w = (.12 * s.v + 2.2 * kk) * breath; lamp.on = clamp(.05 * s.v + kk, 0, 1); k.glow(k.parts[0], Math.max(s.v * .4, kk));
    };
  },
};

export const FINE = { signal, beacon, clockwork, telescope, orrery, heliostat, apparatus };
