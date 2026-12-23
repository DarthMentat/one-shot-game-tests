// The working machines: pipes and valves, levers, winch, boiler, the great engine, dynamo, pump, switchboard, steam hammer, crane, steam grates.
// make(k) builds the parts of one machine (k = Kit of machines.js) and returns its update(s): s.run 0..1 started, s.v eased speed 0..1, s.ph integral of v (seconds of full speed),
// s.work 0..1 progress of the man working on it, s.jig -1..1 his jerks, s.life life of the band. Local +z is the front, the camera stands at (+x, +y, +z).
import { THREE, clamp, lerp, smooth, damp, TAU } from './shared.js';
import { box, cyl, lathe, tube, beam, prism, dec, disc, ring, plate, wheel, studs, rivets, dial, needle, belt, beltPath, flange, push, pop, at, scl, surf, SURF, mul, mix, edge, poly } from './machines_kit.js';

const { GLOW, FIRE, WOOD, STONE, BRICK } = SURF, PI = Math.PI;
const wood = fn => surf(WOOD, fn, 0), glow = fn => surf(GLOW, fn, 0), clean = fn => surf(0, fn, 0);
/** needle angle of a gauge: v 0..1 */
const gaugeA = v => (.72 - 1.44 * v) * PI;
const quiver = (t, a = 1) => (Math.sin(t * 13.1) + Math.sin(t * 7.7 + 1)) * .5 * a;

const pipebreak = {
  make(k) {
    const c = k.c, net = k.t?.net, col = net === 'water' ? mix(c.iron, c.green, .5) : net === 'steam' ? mix(c.iron, c.cream, .35) : c.iron, y = .3, r = .15;
    k.body(() => {
      for (const x of [-.68, .68]) { box(.2, .1, .46, x, 0, 0, c.dark); box(.12, .12, .3, x, .08, 0, c.iron); lathe([[r + .02, -.05], [r + .05, -.05], [r + .05, .05], [r + .02, .05]], 12, x, y, 0, c.steel, { ax: 'x' }); }
      lathe([[0, 0], [r, 0], [r, .62], [r * .7, .62], [r * .7, .55], [0, .55]], 12, -.85, y, 0, col, { ax: 'x' }); flange(.245, -.26, y, 0, 'x', mix(c.iron, c.second, .35), .09); flange(.225, -.85, y, 0, 'x', c.dark, .08);
      disc(.62, .1, 0, .02, '+y', [.03, .034, .038], {}, 11); // what ran out
    }, { rust: .7 });
    const pipe = k.add('pipe', () => { lathe([[0, 0], [r * .7, 0], [r * .7, -.05], [r, -.05], [r, .74], [0, .74]], 12, .14, 0, 0, col, { ax: 'x' }); flange(.245, .1, 0, 0, 'x', mix(c.iron, c.second, .35), .09); flange(.225, .8, 0, 0, 'x', c.dark, .07); }, { rust: .7 });
    const gap = k.add('gap', () => { lathe([[.1, -.2], [.12, -.2], [.12, .13], [.1, .13]], 8, 0, 0, 0, c.black, { ax: 'x' }); });
    const nut = i => k.add('nut', () => clean(() => { lathe([[0, -.19], [.03, -.19], [.03, .1], [0, .1]], 6, 0, 0, 0, c.steel, { ax: 'x' }); for (const x of [-.17, .07]) lathe([[0, 0], [.058, 0], [.058, .07], [0, .07]], 6, x, 0, 0, c.steel, { ax: 'x', flat: 1 }); })), nuts = [0, 1, 2, 3, 4].map(nut);
    const clamp1 = k.add('clamp', () => clean(() => { ring(.15, .21, .2, 14, 0, 0, 0, mix(c.steel, c.brass, .4), { ax: 'x' }); box(.14, .16, .12, 0, .17, 0, c.steel); }));
    return s => {
      const w = s.run > 0 ? 1 : 0, e = Math.max(w, smooth(.25, .75, s.work)), q = 1 - e, j = s.jig * .012;
      k.place(pipe, .0 + q * .1, y - q * .055 + j, q * .09, q * -.16, 0, q * -.05); k.place(gap, -.06, y - q * .03, 0, 0, 0, 0, null, e > .97 ? .01 : 1);
      nuts.forEach((n, i) => { const a = (i + .5) / 5 * TAU + .3, out = clamp(q * 1.6 - i * .15, 0, 1), lost = i > 2 && q > .5; if (lost) k.place(n, [0, 0, 0, .22, -.12][i], .06, [0, 0, 0, .23, .21][i], i * 1.3, 0, 0); else k.place(n, .1 - .02 + out * .06, y + Math.sin(a) * .195 - q * .03, Math.cos(a) * .195, q * -.08, s.busy ? s.work * 14 + i : i); });
      const cl = Math.max(w, smooth(.72, .92, s.work)); k.place(clamp1, -.42, y, 0, 0, 0, 0, null, .01 + .99 * cl);
    };
  },
};

const valve = {
  make(k) {
    const c = k.c; k.body(() => {
      box(.8, .09, .64, 0, 0, 0, c.dark); studs(4, .36, .07, 0, .1, 0, c.steel); // foot
      for (const x of [-.36, .36]) { cyl(.115, .115, .5, 10, x, .04, -.06, c.main); flange(.17, x, .1, -.06, 'y', c.dark); lathe([[.115, 0], [.125, .1], [.1, .19], [0, .23]], 10, x, .52, -.06, c.main); }
      lathe([[.12, -.4], [.12, -.3], [.12, .3], [.12, .4]], 10, 0, .62, -.06, c.main, { ax: 'x' }); for (const x of [-.27, .2]) flange(.185, x, .62, -.06, 'x', c.iron, .08);
      lathe([[.1, -.24], [.2, -.2], [.25, -.06], [.25, .06], [.2, .2], [.16, .26]], 12, 0, .62, -.06, c.main); flange(.21, 0, .84, -.06, 'y', c.iron, .08);
      box(.2, .2, .2, 0, .34, -.06, c.main); box(.34, .3, .34, 0, .06, -.06, c.iron, { tx: .6, tz: .6 });
      at(0, .9, -.06, 0, -.62, 0, () => { lathe([[.13, 0], [.11, .12], [.07, .16], [.07, .24]], 10, 0, 0, -.02, c.main, { ax: 'z' }); });
      tube([[-.3, .72, -.14], [-.34, 1.15, -.2], [-.32, 1.28, -.2]], .035, 6, c.brass); dial(.17, -.32, 1.36, -.17, c.brass);
    }, { rust: .4 }), body = k.parts[0];
    const wh = k.add('wheel', () => { lathe([[.05, -.3], [.05, .04], [0, .06]], 8, 0, 0, 0, c.steel, { ax: 'z' }); wheel(.42, c.red, { w: .09, rim: .085, n: 5, sw: .085, hub: .1, hw: .13, hubCol: c.iron, mark: c.cream }); lathe([[0, 0], [.05, 0], [.06, .12], [0, .14]], 7, .37, .06, .03, c.wood, { ax: 'z' }); }, { rust: .12 }), nd = k.add('needle', () => needle(.17));
    return s => {
      const e = s.busy ? smooth(.1, .95, s.work) : 0, turn = s.run > 0 ? 1 : e, out = turn * .07; // the spindle rises as it opens
      const sn = Math.sin(.62), cs = Math.cos(.62); k.place(wh, 0, .9 + sn * (.24 + out), -.06 + cs * (.24 + out), 0, -.62, .35 - turn * 4.6 * PI - s.jig * .05);
      k.glow(body, .5 * smooth(0, 1, s.run)); k.place(nd, -.32, 1.36, -.15, 0, 0, gaugeA(.04 + .68 * smooth(0, 1, s.run) + quiver(s.t, .025) * s.run));
    };
  },
};

const lever = {
  make(k) {
    const c = k.c, xs = [-.23, .02, .27]; k.body(() => {
      wood(() => { for (const z of [-.27, .27]) box(.8, .1, .16, 0, 0, z, c.wood); }); box(.72, .1, .62, 0, .08, 0, c.iron);
      for (const x of [-.36, -.105, .145, .385]) { prism([[-.33, .16], [.33, .16], [.33, .27], [.2, .43], [0, .5], [-.2, .43], [-.33, .27]], .045, x, 0, 0, c.main); }
      lathe([[.055, -.42], [.055, .42]], 8, 0, .22, 0, c.steel, { ax: 'x' }); box(.8, .05, .05, 0, .46, .13, c.steel, { c: 0 }); rivets([-.3, .17, .33], [.34, .17, .33], .16, .06, c.steel);
      box(.62, .16, .025, .02, .2, .335, c.cream, { c: 0 }); for (const [i, x] of xs.entries()) box(.1, .1, .02, x, .23, .345, [c.second, c.red, c.black][i], { c: 0 });
    });
    const rod = (name, col) => k.add(name, () => { box(.075, .36, .1, 0, -.06, 0, c.steel); box(.08, .82, .1, 0, .24, 0, col, { tz: .8 }); clean(() => { box(.05, .1, .06, 0, 1.03, 0, c.steel); lathe([[0, 0], [.05, 0], [.06, .2], [.045, .25], [0, .27]], 8, 0, 1.1, 0, mix(c.steel, c.cream, .3)); beam([0, .4, .07], [0, 1.04, .085], .025, .025, c.steel, { c: 0 }); box(.03, .2, .03, 0, 1.04, .1, c.steel, { c: 0, r: [.16, 0, 0] }); }); }, { rust: .15 });
    const L = [rod('blue', c.second), rod('red', c.red), rod('black', c.dark)]; const st0 = { a: k.t?.done ? 1 : 0 };
    return s => {
      const e = s.run > 0 ? 1 : s.busy ? smooth(.3, .85, s.work) : 0; st0.a = s.dt ? damp(st0.a, e, 16, s.dt) : e; L.forEach((p, i) => k.place(p, xs[i], .22, 0, 0, (i === 1 ? lerp(-.3, .31, st0.a) + s.jig * .025 : i ? -.3 : k.p.variant === 1 ? .3 : -.29)));
    };
  },
};

const winch = {
  make(k) {
    const c = k.c, DY = .86, PY = 1.47, PZ = .4; k.body(() => {
      wood(() => { for (const z of [-.5, .5]) box(1.88, .13, .22, 0, 0, z, c.wood); });
      for (const x of [-.6, .6]) {
        box(.16, .12, 1.24, x, .12, 0, c.main); beam([x, .2, -.52], [x, 1.02, -.12], .12, .14, c.main); beam([x, .2, .54], [x, 1.02, .2], .12, .14, c.main); beam([x, .92, .1], [x, 1.58, PZ + .02], .12, .16, c.main); beam([x, .55, -.36], [x, .55, .4], .1, .1, c.main);
        at(x, DY, 0, PI / 2, 0, 0, () => plate(.17, .2, 12, 0, 0, 0, c.iron)); at(x, PY, PZ, PI / 2, 0, 0, () => plate(.12, .2, 10, 0, 0, 0, c.iron));
      }
      lathe([[.045, -.5], [.045, .5]], 8, 0, .24, -.42, c.steel, { ax: 'x' }); lathe([[.045, -.6], [.045, .6]], 8, 0, 1.12, -.12, c.steel, { ax: 'x' });
      box(.3, .2, .3, .05, .1, -.48, c.iron); at(.05, .22, -.44, PI / 2, 0, 0, () => ring(.05, .16, .12, 12, 0, 0, 0, c.steel)); // floor sheave
    });
    const drum = k.add('drum', () => {
      lathe([[.05, -.68], [.05, .86]], 8, 0, 0, 0, c.steel, { ax: 'x' }); lathe([[.2, -.48], [.2, .48]], 14, 0, 0, 0, mul(c.iron, .8), { ax: 'x' }); for (const x of [-.49, .49]) at(x, 0, 0, PI / 2, 0, 0, () => { ring(.12, .38, .06, 18, 0, 0, 0, c.second); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; plate(.05, .09, 6, Math.cos(a) * .28, Math.sin(a) * .28, 0, c.cream); } });
      wood(() => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; box(.9, .07, .155, 0, Math.cos(a) * .225 - .035, Math.sin(a) * .225, i % 3 ? c.wood : mul(c.wood, 1.35), { r: [a, 0, 0], c: .015 }); } });
      for (let i = 0; i < 5; i++) at(-.4 + i * .098, 0, 0, PI / 2, 0, 0, () => ring(.2, .3, .066, 14, 0, 0, 0, c.dark)); // turns of chain
      at(.76, 0, 0, PI / 2, 0, 0, () => wheel(.55, c.main, { w: .11, rim: .1, n: 5, sw: .1, hub: .13, teeth: 26, th: .07, mark: c.cream, hubCol: c.iron, seg: 24 })); // spur wheel on the visible side
    });
    const crank = k.add('crank', () => {
      lathe([[.045, -.86], [.045, .86]], 8, 0, 0, 0, c.steel, { ax: 'x' }); at(.76, 0, 0, PI / 2, 0, 0, () => wheel(.17, c.iron, { w: .15, rim: .09, n: 3, sw: .09, hub: .08, teeth: 8, th: .07, seg: 12 }));
      for (const s of [-1, 1]) { const a = s > 0 ? 0 : PI; push(s * .875, 0, 0, 0, a, 0); box(.055, .43, .09, 0, -.06, 0, c.iron); wood(() => lathe([[0, 0], [.045, 0], [.06, .07], [.045, .16], [0, .17]], 8, s > 0 ? -.02 : -.12, .33, 0, c.wood, { ax: 'x' })); pop(); }
    }, { rust: .1 });
    const pawl = k.add('pawl', () => { box(.07, .3, .06, 0, -.03, 0, c.steel); }), chain = k.add('chain', () => clean(() => { for (let i = 0; i < 9; i++) box(i % 2 ? .05 : .11, .115, i % 2 ? .11 : .05, 0, i * .085 - .06, 0, i % 2 ? mul(c.steel, .7) : c.steel, { c: 0 }); })); let a = 0;
    return s => {
      const w = s.busy ? s.work * s.work * 2.2 : 0; a = s.ph * 1.25 + w * .45 + s.jig * .02; k.place(drum, 0, DY, 0, 0, a); k.place(crank, 0, PY, PZ, 0, -a * (.55 / .17) * .62 - .4);
      k.place(pawl, -.5, 1.12, -.12, 0, -2.45 + .12 * Math.abs(Math.sin(a * 13)) * (s.v > .05 || s.busy ? 1 : 0)); const f = ((a * .245) % .17 + .17) % .17; k.place(chain, .05, .26 + f * .9, -.33, 0, .16, 0);
    };
  },
};

const boiler = {
  big: true,
  make(k) {
    const c = k.c, Y = 1.86, R = 1.1, F = 1.02; k.fires = [new THREE.Vector4(0, 0, 0, 0)]; const v3 = k.at(.05, .9, 1.42); k.fires[0].set(v3.x, v3.y, v3.z, 0);
    k.body(() => {
      surf(STONE, () => box(3, .14, 2.4, 0, 0, 0, c.stone), 0);
      surf(BRICK, () => { box(2.86, 1.42, 1.96, 0, .12, -.14, c.brick, { c: .04 }); }, 0); surf(STONE, () => { for (const x of [-1.15, 1.15]) box(.64, .13, 2.06, x, 1.52, -.12, c.stone); }, 0);
      for (const x of [-.98, .98]) box(.13, 1.72, .08, x, .12, .87, c.iron); box(2.9, .12, .06, 0, 1.18, .87, c.iron); // buckstays
      lathe([[0, -1.14], [R - .12, -1.14], [R, -1.02], [R, .84]], 28, 0, Y, 0, c.main, { ax: 'z' }); for (const z of [-.72, -.1, .52]) { lathe([[R, -.07], [R + .035, -.07], [R + .035, .07], [R, .07]], 28, 0, Y, z, mul(c.main, .82), { ax: 'z' }); for (let i = 0; i < 17; i++) { const a = (.02 + .96 * i / 16) * PI; box(.075, .075, .075, Math.cos(a) * (R + .035), Y + Math.sin(a) * (R + .035) - .037, z, edge(c.main), { r: [0, 0, a], c: 0 }); } }
      plate(R + .1, .14, 32, 0, Y, F - .1, c.iron); plate(R - .06, .06, 32, 0, Y, F - .02, mul(c.iron, .86)); studs(30, R + .02, .085, 0, Y, F - .04, edge(c.iron)); // front plate
      box(1.5, .92, .12, 0, .5, F - .03, c.iron); studs(4, .7, .07, 0, .96, F + .03, c.steel, .35, 2.8); // fire hole casting
      box(1.24, .06, .28, 0, .42, F + .02, c.steel); box(1.2, .26, .1, 0, .16, F, c.dark); // sill, ash door frame
      for (const x of [-.44, -.15, .15, .44]) box(.07, .2, .03, x, .19, F + .06, c.iron, { c: 0 });
      at(0, 2.98, -.12, 0, 0, 0, () => { lathe([[.46, -.12], [.4, 0], [.36, .06], [.36, .3], [.28, .4], [0, .44]], 16, 0, 0, 0, c.brass, { ro: .5 }); }); // steam dome
      lathe([[.13, 0], [.13, .16], [.17, .18], [.17, .26], [.1, .28]], 10, .0, 2.98, .55, c.iron); box(.12, .34, .12, -.42, 2.86, .55, c.iron); // safety valve seat and pivot
      tube([[0, 3.2, -.12], [.0, 3.2, -.6], [.0, 3.2, -1.18]], .1, 9, c.cream); flange(.17, 0, 3.2, -.62, 'z', c.iron); flange(.17, 0, 3.2, -1.14, 'z', c.iron);
      lathe([[.21, 0], [.21, .9]], 12, -.72, 2.55, -.92, c.dark); flange(.27, -.72, 2.72, -.92, 'y', c.iron); lathe([[.27, 0], [.27, .1], [.2, .1]], 12, -.72, 3.42, -.92, c.iron);
      dial(.27, .42, 2.32, F + .04, c.brass); dial(.19, -.5, 2.42, F + .04, c.brass); tube([[.42, 2.6, F + .02], [.42, 2.78, F - .02], [.2, 2.86, F - .06]], .035, 6, c.copper); tube([[-.5, 2.6, F + .02], [-.42, 2.76, F]], .03, 6, c.copper);
      clean(() => { for (const y of [1.6, 2.1]) { box(.12, .09, .16, -.02, y, F + .07, c.brass); } }); // water gauge fittings
      at(-.62, 1.86, F + .02, 0, 0, 0, () => { lathe([[.06, 0], [.06, .12]], 8, 0, 0, 0, c.brass, { ax: 'z' }); ring(.09, .13, .05, 12, 0, 0, .13, c.red); box(.22, .035, .04, 0, -.017, .13, c.red, { c: 0 }); });
      for (const x of [.76, -.86]) { tube([[x, .25, F + .03], [x, 1.52, F + .03], [x * .92, 1.7, F]], .045, 7, c.copper); }
    }, { rust: .4 });
    const inside = k.add('inside', () => { surf(FIRE, () => dec(.9, .56, 0, .84, F + .025, '+z', c.fire, { l: 1 }), 0); surf(FIRE, () => dec(1.1, .15, 0, .27, F + .045, '+z', mix(c.fire, c.red, .4), {}), 0); clean(() => { for (let i = 0; i < 5; i++) box(.05, .1, .04, -.32 + i * .16, .57, F + .05, c.black, { c: 0 }); }); }, { move: false });
    const door = k.add('door', () => { box(.98, .64, .07, .47, -.32, 0, c.dark, { c: .02 }); box(.7, .4, .06, .47, -.2, .05, c.iron); for (const y of [-.24, .2]) { box(.86, .07, .05, .4, y, .06, c.steel, { c: 0 }); } plate(.12, .06, 10, .5, 0, .1, c.dark); clean(() => { box(.06, .22, .09, .88, -.11, .07, c.steel); }); }, { rust: .5 });
    const tubeW = k.add('water', () => { glow(() => box(.075, .4, .05, 0, 0, 0, [.35, .55, .5], { c: 0 })); clean(() => box(.1, .05, .07, 0, .0, .015, c.red, { c: 0 })); }), nd = k.add('needle', () => needle(.27)), n2 = k.add('needle2', () => needle(.19));
    const sv = k.add('safety', () => { box(.98, .06, .08, .47, -.03, 0, c.steel); at(.88, 0, 0, 0, 0, 0, () => lathe([[0, -.13], [.12, -.13], [.13, .09], [.05, .12], [0, .12]], 10, 0, 0, 0, c.iron)); box(.07, .12, .07, .42, -.12, 0, c.brass); });
    const vent = { ...v3xyz(k.at(0, 3.3, .55)), kind: 'vent', band: k.p.band, k: 0 }; k.emitters.push(vent); const lamp = { ...v3xyz(k.at(.1, .95, 1.75)), color: 0xff7a30, intensity: 9, range: 6, flicker: .7, seed: k.p.id % 50, shadow: false, kind: 'fire', on: 0, level: 0 }; k.lamps.push(lamp); let dr = k.t?.done ? .62 : 0;
    return s => {
      const heat = smooth(.05, .7, s.run), want = s.busy ? 1.5 * smooth(.05, .25, s.work) : s.run > 0 ? .62 : 0; dr = s.dt ? damp(dr, want, 5, s.dt) : want; k.place(door, -.47, .84, F + .1, -dr - Math.abs(s.jig) * .03);
      const fl = .82 + .12 * Math.sin(s.t * 9.1 + k.p.id) + .1 * Math.sin(s.t * 5.3) + .06 * Math.sin(s.t * 21), g = Math.max(heat, s.busy ? .3 * smooth(.35, .9, s.work) : 0) * fl; k.glow(inside, g * 1.7); k.fires[0].w = g * (.35 + .65 * Math.min(1, dr * 1.4)) * 1.1; lamp.on = g * .9; vent.k = smooth(.6, 1, s.run) * .5;
      k.place(nd, .42, 2.32, F + .07, 0, 0, gaugeA(.02 + .7 * s.run * s.run + quiver(s.t, .02) * s.v)); k.place(n2, -.5, 2.42, F + .07, 0, 0, gaugeA(.05 + .55 * smooth(.2, 1, s.run) + quiver(s.t + 4, .02) * s.v)); k.glow(k.parts[0], .5 * s.run);
      k.place(tubeW, -.02, 1.69, F + .12, 0, 0, 0, null, 1, .3 + .62 * smooth(0, .8, s.run) + .03 * quiver(s.t * .4, s.v)); k.glow(tubeW, .1 + .5 * s.run); const blow = smooth(.92, 1, s.run) * Math.max(0, Math.sin(s.t * .9 + k.p.id)) ** 6; k.place(sv, -.42, 3.23, .55, 0, 0, .045 * blow + .015 * blow * Math.sin(s.t * 40));
    };
  },
};
const v3xyz = v => ({ x: v.x, y: v.y, z: v.z });

const engine = {
  big: true,
  make(k) {
    const c = k.c, X = -1.62, Y = 1.5, Z = .62, r = .55, L = 2, R = 1.93, top = .74; k.body(() => {
      surf(STONE, () => { box(7.2, .13, 3.56, 0, 0, 0, mul(c.stone, .8)); }, 0); clean(() => { box(3.3, .02, .62, X + .02, .125, -.78, [.006, .007, .008], { c: 0 }); }); for (const z of [-1.13, -.43]) box(3.5, .09, .1, X + .02, .12, z, c.iron); box(.1, .09, .8, X + 1.78, .12, -.78, c.iron);
      box(6.1, .62, 1.05, .42, .12, Z, c.main, { c: .04 }); box(6.3, .12, 1.18, .42, .12, Z, mul(c.main, .8)); box(6.2, .09, 1.14, .42, top - .05, Z, mul(c.main, 1.12)); for (let i = 0; i < 6; i++) dec(.74, .3, -1.98 + i * .97, .42, Z + .525, '+z', mul(c.main, .55)); dec(.7, .3, 3.47, .42, Z, '+x', mul(c.main, .55));
      // main bearings
      for (const [z, y0, w] of [[.12, top, .3], [-1.42, .12, .34]]) { box(.86, Y - y0 - .12, w, X, y0, z, c.main, { tx: .62 }); box(.5, .34, w + .04, X, Y - .15, z, c.iron); box(.6, .07, w + .06, X, Y - .03, z, c.steel); for (const q of [-.2, .2]) lathe([[.045, 0], [.045, .1], [0, .11]], 6, X + q, Y + .18, z, c.steel); lathe([[.06, 0], [.075, .08], [.05, .16], [0, .17]], 8, X, Y + .19, z, c.brass, { ro: .45 }); }
      // guides of the crosshead
      for (const x of [-.52, 1.2]) for (const z of [Z - .27, Z + .27]) box(.13, Y + .38 - top, .11, x, top, z, c.iron); for (const z of [Z - .27, Z + .27]) { box(1.86, .1, .12, .34, Y - .3, z, c.steel); box(1.86, .1, .12, .34, Y + .28, z, c.steel); }
      // cylinder with wood lagging and brass bands
      surf(WOOD, () => { const n = 18; for (let i = 0; i < n; i++) { const a = i / n * TAU; box(1.52, .2, .1, 2.24, Y + Math.sin(a) * .59 - .1, Z + Math.cos(a) * .59, mul(c.wood, .85 + .3 * ((i * 7) % 5) / 5), { r: [-a, 0, 0], c: .015 }); } }, 0); lathe([[.55, -.78], [.55, .78]], 18, 2.24, Y, Z, c.black, { ax: 'x' });
      for (const x of [1.62, 2.24, 2.86]) lathe([[.6, -.045], [.665, -.045], [.665, .045], [.6, .045]], 22, x, Y, Z, c.brass, { ax: 'x', ro: .5 });
      for (const [x, s] of [[1.44, 1], [3.04, -1]]) { lathe([[0, -.09], [.68, -.09], [.71, -.05], [.71, .05], [.68, .09], [0, .09]], 24, x, Y, Z, c.iron, { ax: 'x' }); for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU; box(.08, .085, .085, x - s * .1, Y + Math.sin(a) * .58 - .04, Z + Math.cos(a) * .58, c.steel, { r: [-a, 0, 0], c: 0 }); } } lathe([[.36, 0], [.36, .06], [.2, .11], [0, .11]], 16, 3.12, Y, Z, c.iron, { ax: 'x' }); lathe([[.18, 0], [.18, .16], [.09, .2]], 12, 1.35, Y, Z, c.brass, { ax: 'x', ry: PI });
      for (const x of [1.7, 2.8]) box(.36, .36, .8, x, top, Z, c.main, { tx: .8 });
      box(1.14, .36, .5, 2.24, Y + .6, Z, c.iron, { c: .04 }); box(1.24, .08, .58, 2.24, Y + .94, Z, c.steel); rivets([1.7, Y + 1.04, Z + .24], [2.78, Y + 1.04, Z + .24], .27, .08, c.dark); lathe([[.09, 0], [.07, .22]], 8, 1.67, Y + .77, Z, c.brass, { ax: 'x', ry: PI });
      // steam pipe with its stop valve
      tube([[2.24, Y + 1, Z], [2.24, 3.2, Z], [2.24, 3.42, Z - .1], [2.24, 3.52, Z - .34], [2.24, 3.52, -1.76]], .135, 10, c.cream); flange(.23, 2.24, Y + 1.02, Z, 'y', c.iron); flange(.22, 2.24, 3.52, -.5, 'z', c.iron); flange(.22, 2.24, 3.52, -1.72, 'z', c.iron); at(2.24, 2.92, Z, 0, 0, 0, () => { lathe([[.13, -.2], [.22, -.1], [.22, .1], [.13, .2]], 12, 0, 0, 0, c.main); });
      // governor stand
      box(.42, .1, .42, .72, .12, -.42, c.iron); lathe([[.19, 0], [.14, .12], [.09, .3], [.09, 1.9], [.14, 1.96], [.14, 2.06], [.06, 2.1]], 10, .72, .22, -.42, c.main); tube([[.72, 1.96, -.42], [1.3, 1.98, -.3], [1.9, 2.3, .2], [2.0, 2.45, .5]], .035, 6, c.steel);
      // rail around the crank, instruments, starting lever stand
      for (const x of [-3.45, -2.42, -1.4, -.5, .82, 1.75, 2.62, 3.45]) { cyl(.05, .04, .96, 7, x, .12, 1.62, c.iron); lathe([[0, 0], [.065, .06], [0, .13]], 7, x, 1.06, 1.62, c.brass); } for (const y of [.62, 1.03]) for (const [a, b] of [[-3.45, -.5], [.82, 3.45]]) lathe([[.032, 0], [.032, b - a]], 6, a, y, 1.62, c.steel, { ax: 'x' });
      cyl(.16, .1, .82, 9, .1, .12, 1.45, c.main); box(.34, .14, .3, .1, .9, 1.45, c.iron); cyl(.05, .05, 1.42, 7, .5, .12, 1.5, c.iron); box(.72, .1, .08, .5, 1.42, 1.5, c.iron); dial(.21, .32, 1.72, 1.52, c.brass); dial(.21, .78, 1.72, 1.52, c.brass);
    });
    const fly = k.add('fly', () => {
      at(0, 0, -.78, 0, 0, 0, () => { wheel(R, c.main, { w: .4, rim: .24, n: 6, sw: .2, hub: .34, hw: .56, hubCol: c.iron, mark: mix(c.main, c.cream, .7), seg: 48 }); ring(R - .3, R - .23, .3, 40, 0, 0, 0, mul(c.main, .8)); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; push(0, 0, 0, 0, 0, a); box(.1, .05, .3, 0, R - .02, 0, i % 4 ? c.iron : c.cream, { c: 0 }); pop(); } });
      lathe([[0, -1.66], [.13, -1.66], [.13, .44], [0, .44]], 12, 0, 0, 0, c.steel, { ax: 'z', ro: .45 }); // shaft
      at(0, 0, .4, 0, 0, 0, () => { plate(.73, .13, 28, 0, 0, 0, c.iron); box(.92, .3, .16, 0, -.68, .02, c.red, { tx: 1.25 }); plate(.2, .22, 12, 0, 0, 0, c.steel); }); at(r, 0, 0, 0, 0, 0, () => lathe([[.1, .42], [.1, .82], [0, .82]], 10, 0, 0, 0, c.steel, { ax: 'z' }));
    }, { rust: .18 });
    const rod = k.add('rod', () => clean(() => { box(L - .34, .15, .11, L / 2, -.075, 0, c.steel, { c: .03 }); for (const [x, s] of [[0, .4], [L, .32]]) { box(s, s, .2, x, -s / 2, 0, mix(c.steel, c.brass, .5)); box(.08, s + .06, .22, x + (x ? -.14 : .16), -s / 2 - .03, 0, c.steel); plate(.1, .26, 10, x, 0, 0, c.steel); } }));
    const cross = k.add('cross', () => clean(() => { box(.42, .5, .3, 0, -.25, 0, mix(c.iron, c.steel, .4)); for (const y of [-.31, .2]) box(.62, .1, .56, 0, y, 0, c.brass, { ro: .5 }); lathe([[0, .15], [.085, .15], [.085, 1.62], [0, 1.62]], 10, 0, 0, 0, mul(c.steel, 1.25), { ax: 'x', ro: .35 }); }));
    const ecc = k.add('ecc', () => clean(() => { box(1, .085, .06, .5, -.042, 0, c.steel, { c: 0 }); })), valveRod = k.add('vrod', () => clean(() => { lathe([[0, -.6], [.045, -.6], [.045, .7], [0, .7]], 7, 0, 0, 0, c.steel, { ax: 'x' }); box(.16, .18, .16, -.6, -.09, 0, c.brass); }));
    const spin = k.add('spindle', () => clean(() => { lathe([[.04, 0], [.04, 1.4], [.09, 1.42], [.09, 1.5], [0, 1.58]], 8, 0, 0, 0, c.steel); box(.42, .08, .1, 0, 1.38, 0, c.brass); })), sleeve = k.add('sleeve', () => clean(() => { lathe([[.05, -.06], [.12, -.06], [.12, .06], [.05, .06]], 10, 0, 0, 0, c.brass); box(.34, .05, .07, 0, -.02, 0, c.steel, { c: 0 }); }));
    const arm = () => k.add('arm', () => clean(() => { box(.055, .78, .055, 0, -.74, 0, c.steel, { c: 0 }); lathe([[0, -.19], [.12, -.15], [.18, -.05], [.18, .05], [.12, .15], [0, .19]], 12, 0, -.8, 0, mix(c.iron, c.red, .5)); })), link = () => k.add('link', () => clean(() => box(.04, 1, .04, 0, 0, 0, c.steel, { c: 0 }))), arms = [arm(), arm()], links = [link(), link()];
    const lev = k.add('lever', () => { box(.07, .74, .07, 0, -.05, 0, c.steel); lathe([[0, 0], [.055, 0], [.065, .15], [0, .2]], 8, 0, .66, 0, c.red); }), n1 = k.add('needle', () => needle(.21)), n2 = k.add('needle', () => needle(.21)), gl = k.add('glow', () => glow(() => { lathe([[.05, 0], [.1, .05], [.1, .16], [.05, .21], [0, .22]], 8, 0, 0, 0, c.warm); })), F = new THREE.Matrix4(), G = new THREE.Matrix4(); let lv = k.t?.done ? 1 : 0;
    const th0 = (k.p.seed || 1) % 7;
    return s => {
      const th = -(s.ph * 3.1 + th0) - s.jig * .035 - smooth(.35, 1, s.work) * (s.busy ? .3 : 0), co = Math.cos(th), si = Math.sin(th), px = X + r * co, py = Y + r * si, cx = X + r * co + Math.sqrt(L * L - r * r * si * si);
      k.place(fly, X, Y, 0, 0, 0, th); k.place(rod, px, py, Z + .02, 0, 0, Math.atan2(Y - py, cx - px)); k.place(cross, cx, Y, Z);
      const e = .17, a2 = th + 1.75, ex = X + e * Math.cos(a2), ey = Y + e * Math.sin(a2), vy = Y + .77, el = 2.06, vx = ex + Math.sqrt(el * el - (vy - ey) ** 2); k.place(ecc, ex, ey, .3, 0, 0, Math.atan2(vy - ey, vx - ex), null, el, 1, 1); k.place(valveRod, vx + .6, vy, Z - .1);
      const phi = .3 + .72 * s.v + .03 * Math.sin(s.t * 1.3) * s.v, w = s.ph * 6.4; k.place(spin, .72, 2.3, -.42, w); k.frame(F, .72, 3.68, -.42, w); arms.forEach((a, i) => { k.frame(G, 0, 0, 0, i * PI, 0, 0, F); k.place(a, .1, .06, 0, 0, 0, phi, G); });
      const sy = 3.0 + .42 * (Math.cos(.3) - Math.cos(phi)) * 1.4; k.place(sleeve, .72, sy, -.42, w); links.forEach((q, i) => { k.frame(G, 0, 0, 0, i * PI, 0, 0, F); const ax = .1 + Math.sin(phi) * .42, ay = .06 - Math.cos(phi) * .42, by = sy - 3.68; k.place(q, .12, by, 0, 0, 0, -Math.atan2(ax - .12, ay - by), G, 1, Math.hypot(ax - .12, ay - by), 1); });
      lv = s.dt ? damp(lv, s.run > 0 ? 1 : s.busy ? smooth(.35, .85, s.work) : 0, 12, s.dt) : (s.run > 0 ? 1 : 0); k.place(lev, .1, 1, 1.45, 0, 0, .5 - lv + s.jig * .03); k.place(n1, .32, 1.72, 1.55, 0, 0, gaugeA(.03 + .66 * s.v + quiver(s.t, .02) * s.v)); k.place(n2, .78, 1.72, 1.55, 0, 0, gaugeA(.03 + .52 * smooth(0, .5, s.run) + .03 * co * s.v)); k.glow(k.parts[0], .6 * s.run); k.place(gl, .5, 1.96, 1.5, 0, 0, 0, null, .85); k.glow(gl, .8 * smooth(.2, .7, s.run));
    };
  },
};

const dynamo = {
  make(k) {
    const c = k.c, X = .55, Y = .78, SX = -.8, SY = .8, ZP = .78, path = beltPath(X, Y, .2, SX, SY, .6), Q = .24; k.body(() => {
      wood(() => { for (const z of [-.66, .66]) box(2.86, .14, .3, 0, 0, z, c.wood); }); box(1.5, .12, 1.3, X, .13, -.12, c.iron);
      // field magnet: pole shoes below, two tall coils, yoke
      for (const s of [-1, 1]) { box(.46, .74, .86, X + s * .47, .25, -.16, c.main, { c: .04 }); scl(1, 1, 1, () => { push(X + s * .4, 1.0, -.16, 0, 0, 0); for (const z of [-.24, .24]) { lathe([[.1, 0], [.29, 0], [.29, .05], [.2, .05]], 14, 0, 0, z, c.black); surf(WOOD, () => { const pr = []; for (let i = 0; i <= 7; i++) { pr.push([.25, .05 + i * .086]); if (i < 7) pr.push([.275, .05 + i * .086 + .043]); } lathe(pr, 14, 0, 0, z, mix(c.red, c.wood, .3)); }, 0); lathe([[.2, .65], [.29, .65], [.29, .7], [.1, .7]], 14, 0, 0, z, c.black); } pop(); }); }
      box(1.42, .3, .92, X, 1.7, -.16, c.main, { c: .05 }); box(.5, .05, .04, X, 1.8, .31, c.brass, { c: 0 }); ring(.06, .12, .05, 10, X, 2.08, -.16, c.steel); box(.2, .14, .16, X, .25, -.16, c.iron);
      box(.3, .4, .13, X, .25, .62, c.iron, { tx: .8 }); plate(.15, .15, 12, X, Y, .62, c.iron); box(.34, .46, .13, X, .25, -.72, c.iron); // bearings
      for (const s of [-1, 1]) { box(.09, .1, .4, X + s * .33, 1.0, .42, c.black); box(.05, .24, .1, X + s * .27, .87, .42, c.copper, { r: [0, 0, s * .7], c: 0 }); tube([[X + s * .36, 1.06, .5], [X + s * .5, 1.3, .52], [X + s * .52, 1.62, .4]], .035, 6, c.copper); } // brush gear
      // the little vertical engine that drives it
      box(.8, .1, 1.3, SX, .13, .08, c.iron); for (const s of [-1, 1]) { beam([SX + s * .34, .2, .2], [SX + s * .2, 1.42, .2], .1, .16, c.main); } box(.56, .1, .5, SX, 1.36, .2, c.iron); lathe([[.27, 0], [.29, .04], [.25, .08], [.25, .5], [.29, .54], [.29, .6], [.12, .66], [0, .66]], 14, SX, 1.46, .2, c.main); for (const y of [1.62, 1.84]) lathe([[.25, 0], [.27, 0], [.27, .06], [.25, .06]], 14, SX, y, .2, c.brass);
      for (const z of [-.12, .5]) box(.3, .56, .13, SX, .2, z, c.iron, { tx: .7 }); tube([[SX, 1.9, .0], [SX, 1.9, -.4], [SX, 1.8, -.6], [SX, .1, -.62]], .08, 8, c.cream); flange(.14, SX, 1.0, -.62, 'y', c.iron); dial(.15, SX + .0, 1.72, .46, c.brass);
      belt(path, .17, ZP, mul(c.wood, .62));
    });
    const drive = k.add('drive', () => { at(0, 0, ZP, 0, 0, 0, () => wheel(.59, c.second, { w: .2, rim: .1, n: 5, sw: .11, hub: .13, hubCol: c.iron, mark: c.cream, seg: 24 })); lathe([[.055, -.25], [.055, .92]], 8, 0, 0, 0, c.steel, { ax: 'z' }); at(0, 0, .3, 0, 0, 0, () => { box(.12, .32, .08, 0, -.05, .08, c.iron); box(.12, .32, .08, 0, -.05, -.18, c.iron); }); lathe([[.05, .1], [.05, .4]], 6, 0, Q, 0, c.steel, { ax: 'z' }); }, { rust: .15 });
    const rot = k.add('rotor', () => { lathe([[.055, -.85], [.055, .94], [0, .94]], 8, 0, 0, 0, c.steel, { ax: 'z' }); lathe([[.12, -.62], [.22, -.6], [.22, .28], [.12, .3]], 14, 0, 0, 0, c.copper, { ax: 'z' }); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; push(0, 0, .43, 0, 0, a); box(.062, .045, .2, 0, .155, 0, i % 2 ? c.black : mul(c.copper, 1.5), { c: 0 }); pop(); } plate(.165, .2, 14, 0, 0, .43, c.copper); at(0, 0, ZP, 0, 0, 0, () => { wheel(.19, c.iron, { w: .22, rim: .05, n: 3, sw: .09, hub: .08, seg: 14 }); }); });
    const con = k.add('con', () => clean(() => { box(.075, .62, .08, 0, 0, 0, c.steel); plate(.09, .13, 8, 0, 0, 0, c.brass); plate(.08, .13, 8, 0, .62, 0, c.brass); })), pist = k.add('piston', () => clean(() => { box(.2, .16, .16, 0, -.08, 0, c.steel); lathe([[.045, 0], [.045, .5]], 7, 0, 0, 0, c.steel); }));
    const lace = [0, 1, 2, 3].map(() => k.add('lace', () => clean(() => box(.09, .03, .18, 0, .012, 0, c.cream, { c: 0 })))), sp = [-1, 1].map(() => k.add('spark', () => glow(() => { box(.13, .05, .1, 0, -.025, 0, [.55, .75, 1], { c: 0 }); box(.05, .14, .06, 0, -.07, 0, [.7, .85, 1], { c: 0 }); }))), pilot = k.add('pilot', () => { lathe([[.09, 0], [.09, .06], [.05, .08]], 9, 0, 0, 0, c.brass); glow(() => lathe([[.05, .06], [.105, .12], [.105, .2], [.05, .27], [0, .28]], 9, 0, 0, 0, c.warm)); }), nd = k.add('needle', () => needle(.15));
    const n = 40; return s => {
      const a = -(s.ph * 4.2 + 1) - s.jig * .06, b = a * .6 / .2 * .55, qx = SX - Math.sin(a) * Q, qy = SY + Math.cos(a) * Q, l = .62, hy = qy + Math.sqrt(l * l - (qx - SX) ** 2); k.place(drive, SX, SY, 0, 0, 0, a); k.place(rot, X, Y, 0, 0, 0, b); k.place(con, qx, qy, .25, 0, 0, Math.atan2(qx - SX, hy - qy)); k.place(pist, SX, hy, .25);
      const u = ((-a * .6 / path.len) % 1 + 1) % 1; lace.forEach((q, i) => { const w = (1 - u + i / 4) % 1 * n, j = Math.floor(w) % n, f = w - Math.floor(w), p = path[j], o = path[(j + 1) % n]; k.place(q, lerp(p[0], o[0], f), lerp(p[1], o[1], f), ZP, 0, 0, Math.atan2(o[1] - p[1], o[0] - p[0])); });
      sp.forEach((q, i) => { const h = Math.sin(s.t * 57 + i * 2.1) * Math.sin(s.t * 31.7 + i) + .25 * Math.sin(s.t * 91), on = s.v > .15 && h > .3 ? (h - .3) * 3.6 * s.v : 0; k.place(q, X + (i ? 1 : -1) * .19, .955 + .03 * Math.sin(s.t * 77 + i), .44, 0, 0, s.t * 23 % 6, null, on ? .55 + h * .7 : .01); k.glow(q, on); });
      k.place(pilot, X + .42, 2.0 - .02, -.16, 0, 0, 0, null, .9); k.glow(pilot, 1.5 * smooth(.25, .9, s.v) * (1 - .06 * Math.sin(s.t * 19))); k.place(nd, SX, 1.72, .49, 0, 0, gaugeA(.03 + .7 * s.v + quiver(s.t, .025) * s.v)); k.glow(k.parts[0], .5 * s.v);
    };
  },
};

const pump = {
  make(k) {
    const c = k.c, PY = 2.55, A = 1.25, QX = .86, QY = .98, r = .33, L = 1.61, Z = .02, WZ = -.62; k.body(() => {
      surf(STONE, () => box(3.4, .16, 2.16, 0, 0, 0, mul(c.stone, .85)), 0); box(3.1, .12, .9, 0, .15, -.05, c.iron);
      for (const z of [-.3, .34]) { beam([-.52, .22, z], [-.1, PY - .06, z], .14, .15, c.main); beam([.44, .22, z], [.1, PY - .06, z], .14, .15, c.main); box(.7, .11, .1, 0, 1.18, z, c.main); box(.42, .3, .16, 0, PY - .17, z, c.iron); box(.3, .1, .2, 0, PY + .12, z, c.brass, { ro: .5 }); } box(.16, .12, .7, -.31, 1.18, .02, c.main); box(.16, .12, .7, .31, 1.18, .02, c.main);
      surf(WOOD, () => { for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; box(.17, .92, .07, -1.24 + Math.sin(a) * .31, .36, Z + Math.cos(a) * .31, mul(c.wood, .85 + .3 * ((i * 5) % 4) / 4), { r: [0, a, 0], c: 0 }); } }, 0); lathe([[.4, 0], [.42, .04], [.42, .12], [.3, .13]], 16, -1.24, .24, Z, c.iron); lathe([[.3, 0], [.41, 0], [.41, .09], [.12, .12], [.1, .22], [.05, .22]], 16, -1.24, 1.27, Z, c.iron); for (const y of [.5, 1.0]) lathe([[.33, 0], [.37, 0], [.37, .07], [.33, .07]], 16, -1.24, y, Z, c.brass, { ro: .5 });
      box(.26, .72, .24, -1.24, .42, .42, c.iron); tube([[-1.24, .8, .52], [-1.24, .8, .74], [-1.24, .6, .84], [-1.24, .1, .84]], .075, 8, c.cream);
      // pump barrel, valve chest and outlet
      lathe([[.3, 0], [.3, .07], [.21, .1], [.21, .84], [.29, .87], [.29, .95], [.08, .98]], 14, -.6, .2, Z, c.green); tube([[-.6, .55, .12], [-.6, .55, .6], [-.5, .5, .78], [.1, .44, .8], [1.5, .44, .8]], .14, 10, c.green); flange(.22, .3, .44, .8, 'x', c.iron, .09); flange(.22, 1.42, .44, .8, 'x', c.iron, .09); lathe([[.12, 0], [.22, .06], [.22, .3], [.15, .42], [0, .47]], 12, .85, .5, .8, c.green); box(.2, .3, .24, .85, .1, .8, c.iron); dial(.18, .85, 1.18, .82, c.brass); cyl(.035, .035, .2, 6, .85, .9, .8, c.brass);
      for (const z of [-.86, -.36]) box(.36, QY - .28, .13, QX, .2, z, c.main, { tx: .6 }); box(.24, .15, .2, QX, QY - .08, -.36, c.iron);
    });
    const bm = k.add('beam', () => { prism([[-A - .1, -.09], [-.35, -.19], [.35, -.19], [A + .1, -.09], [A + .1, .09], [.35, .19], [-.35, .19], [-A - .1, .09]], .17, 0, 0, 0, c.main, { ry: PI / 2 }); prism([[-A + .12, -.03], [-.3, -.09], [.3, -.09], [A - .12, -.03], [A - .12, .03], [.3, .09], [-.3, .09], [-A + .12, .03]], .2, 0, 0, 0, mul(c.main, .62), { ry: PI / 2 }); plate(.2, .34, 14, 0, 0, 0, c.iron); lathe([[.07, -.42], [.07, .46], [0, .46]], 8, 0, 0, 0, c.steel, { ax: 'z' }); for (const x of [-A, -.6, A]) plate(.1, .3, 9, x, 0, 0, c.steel); }, { rust: .2 });
    const fly = k.add('fly', () => { at(0, 0, WZ, 0, 0, 0, () => wheel(.79, c.second, { w: .2, rim: .13, n: 6, sw: .1, hub: .15, hubCol: c.iron, mark: c.cream, seg: 28 })); lathe([[.07, -.95], [.07, .02]], 8, 0, 0, 0, c.steel, { ax: 'z' }); box(.17, .52, .1, 0, -.12, -.1, c.iron); lathe([[.055, -.1], [.055, .14], [0, .14]], 8, 0, r, 0, c.steel, { ax: 'z' }); }, { rust: .15 });
    const con = k.add('con', () => clean(() => { box(.1, L, .08, 0, 0, 0, c.steel, { c: .02 }); plate(.12, .16, 10, 0, 0, 0, c.brass); plate(.11, .16, 10, 0, L, 0, c.brass); })), prod = k.add('prod', () => clean(() => { lathe([[.05, -1.28], [.05, 0]], 8, 0, 0, 0, mul(c.steel, 1.2), { ro: .4 }); box(.14, .16, .3, 0, -.08, 0, c.steel); })), wrod = k.add('wrod', () => clean(() => { lathe([[.05, -1.3], [.05, 0]], 8, 0, 0, 0, c.steel); box(.12, .14, .3, 0, -.07, 0, c.steel); box(.2, .1, .2, 0, -1.02, 0, c.brass); })), nd = k.add('needle', () => needle(.18));
    return s => {
      const th = s.ph * 2.5 + 2 + s.jig * .06, cx = QX - Math.sin(th) * r, cy = QY + Math.cos(th) * r, D = Math.hypot(cx, cy - PY), g = Math.atan2(cy - PY, cx) + Math.acos(clamp((A * A + D * D - L * L) / (2 * A * D), -1, 1)), ex = Math.cos(g) * A, ey = PY + Math.sin(g) * A;
      k.place(fly, QX, QY, 0, 0, 0, th); k.place(bm, 0, PY, Z, 0, 0, g); k.place(con, cx, cy, Z + .02, 0, 0, Math.atan2(cx - ex, ey - cy)); k.place(prod, -1.24, PY - Math.sin(g) * A, Z); k.place(wrod, -.6, PY - Math.sin(g) * .6, Z); k.place(nd, .85, 1.18, .85, 0, 0, gaugeA(.03 + (.55 + .08 * Math.sin(th)) * s.v)); k.glow(k.parts[0], .5 * s.v);
    };
  },
};

const switchboard = {
  make(k) {
    const c = { ...k.c, copper: mul(k.c.copper, 1.5) }, xs = [-.72, -.27, .18, .63], F = .09; k.body(() => {
      wood(() => { box(2.16, .1, .68, 0, 0, 0, c.wood); box(2.06, .56, .56, 0, .08, -.03, mul(c.wood, .92), { c: .03 }); for (const x of [-.52, .52]) { dec(.88, .4, x, .36, .25, '+z', mul(c.wood, .55)); dec(.76, .28, x, .36, .25, '+z', mul(c.wood, .8), { l: 1 }); } box(2.16, .07, .64, 0, .64, -.02, mul(c.wood, 1.12)); for (const x of [-1, 1]) box(.14, 1.9, .2, x, .7, -.04, c.wood); box(2.2, .13, .3, 0, 2.48, -.04, mul(c.wood, 1.05)); });
      surf(STONE, () => { box(1.88, 1.78, .1, 0, .7, .02, mul(c.slate, 1.5), { c: .02 }); }, 0); box(1.9, 1.76, .1, 0, .7, -.12, c.dark); // back
      for (const [x, y] of [[-.86, .8], [.86, .8], [-.86, 2.38], [.86, 2.38]]) box(.09, .09, .05, x, y, F, c.brass, { c: 0 });
      clean(() => { box(1.66, .07, .04, -.04, 1.64, F, c.copper, { c: 0 }); box(1.66, .07, .04, -.04, .98, F, c.copper, { c: 0 }); for (const x of xs) { box(.05, .24, .03, x, 1.42, F, c.copper, { c: 0 }); box(.05, .24, .03, x, 1.0, F, c.copper, { c: 0 }); box(.18, .13, .12, x, 1.38, F, c.copper, { c: 0 }); box(.18, .13, .12, x, 1.12, F, c.copper, { c: 0 }); } });
      dial(.27, -.58, 2.05, F, c.brass); dial(.27, .1, 2.05, F, c.brass); dial(.18, .68, 2.05, F, c.brass); for (const [x, w] of [[-.58, .3], [.1, .3], [.68, .2]]) box(.03, .1, .03, x, 1.67, F, c.copper, { c: 0 });
      for (let i = 0; i < 5; i++) { const x = -.84 + i * .42; lathe([[.09, 0], [.09, .03], [.045, .05], [.045, .09], [0, .09]], 9, x, 2.6, -.02, c.brass); }
    });
    const blades = xs.map(() => k.add('blade', () => clean(() => { for (const x of [-.05, .05]) box(.035, .32, .05, x, 0, 0, mul(c.copper, 1.35), { c: 0 }); box(.17, .06, .06, 0, .27, 0, c.black, { c: 0 }); lathe([[0, 0], [.045, 0], [.055, .13], [0, .16]], 7, 0, .3, .03, c.black, { ax: 'z' }); })));
    const main = k.add('main', () => { box(.09, .52, .07, 0, -.04, 0, c.steel); lathe([[0, 0], [.06, 0], [.07, .16], [0, .2]], 8, 0, .44, 0, c.red); }), lamps = [0, 1, 2, 3, 4].map(() => k.add('lamp', () => glow(() => lathe([[.045, 0], [.085, .07], [.08, .13], [.04, .18], [0, .19]], 9, 0, 0, 0, c.warm)))), nd = [k.add('n1', () => needle(.27)), k.add('n1', () => needle(.27)), k.add('n2', () => needle(.18))];
    return s => {
      const q = i => Math.max(smooth(i * .13, i * .13 + .3, s.run), 0), wk = s.busy ? smooth(.4, .85, s.work) : 0; blades.forEach((b, i) => k.place(b, xs[i], 1.18, F + .08, 0, 1.15 * (1 - Math.max(q(i), i === 0 ? wk : 0))));
      k.place(main, .82, 1.02, F + .05, 0, lerp(1, .12, Math.max(smooth(0, .15, s.run), wk)) + s.jig * .04); lamps.forEach((l, i) => { k.place(l, -.84 + i * .42, 2.68, -.02); k.glow(l, 1.4 * smooth(.25 + i * .12, .34 + i * .12, s.run) * (1 - .05 * Math.sin(s.t * 17 + i))); });
      k.place(nd[0], -.58, 2.05, F + .03, 0, 0, gaugeA(.02 + .66 * smooth(.1, .9, s.run) * s.v + quiver(s.t, .025) * s.v)); k.place(nd[1], .1, 2.05, F + .03, 0, 0, gaugeA(.02 + .55 * smooth(.3, 1, s.run) * s.v + quiver(s.t * .6 + 3, .05) * s.v)); k.place(nd[2], .68, 2.05, F + .03, 0, 0, gaugeA(.02 + .5 * s.v + quiver(s.t + 7, .03) * s.v)); k.glow(k.parts[0], .8 * s.v);
    };
  },
};

// ---------------------------------------------------------------------------------------------------------------- dangerous or decorative
const stripes = (w, d, x, y, z, c, b) => { // the edge of the plate: slanted cream bars on black, the paint half rubbed off
  const bar = (p, x, z, col, l) => surf(0, () => poly(p.map(q => [q[0], -q[1]]), x, y - .008, z, '+y', col, { l }), .12), W = w / 2 - .02, D = d / 2 - .02;
  const side = (len, cx, cz, ax) => { const n = Math.round(len / .34), t = len / n / 4, q = b / 2; bar(ax ? [[-len / 2, -q], [len / 2, -q], [len / 2, q], [-len / 2, q]] : [[-q, -len / 2], [q, -len / 2], [q, len / 2], [-q, len / 2]], cx, cz, mul(c.black, .7), 0); for (let i = 0; i < n; i++) { const u = -len / 2 + (i + .5) * len / n, h = Math.abs(Math.sin((i + 3) * 7.13 + len + cx * 3)), s = q * .8, p = ax ? [[-t - s, -q], [t - s, -q], [t + s, q], [-t + s, q]] : [[-q, -t - s], [q, -t + s], [q, t + s], [-q, t - s]]; bar(p, ax ? cx + u : cx, ax ? cz : cz + u, mix(mul(c.cream, 1.25), c.iron, .05 + .45 * h * h), 1); } };
  side(W * 2, x, z - D + b / 2, 1); side(W * 2, x, z + D - b / 2, 1); side((D - b) * 2, x - W + b / 2, z, 0); side((D - b) * 2, x + W - b / 2, z, 0);
};

const hammer = {
  make(k) {
    const c = k.c, RX = 0, RZ = .3; k.fires = [new THREE.Vector4(0, 0, 0, 0)]; const v = k.at(0, 1.35, .62); k.fires[0].set(v.x, v.y, v.z, 0); k.body(() => {
      box(2.36, .16, 1.02, 0, 0, -.5, c.iron); // foot
      for (const s of [-1, 1]) { prism([[-.92, .14], [-.1, .14], [-.2, .9], [-.24, 1.7], [-.02, 2.5], [-.02, 2.75], [-.92, 2.75]], .34, s * .82, 0, 0, c.main); dec(.2, 1.3, s * .82, 1.15, -.17, '+z', mul(c.main, .7)); rivets([s * .82, .32, -.12], [s * .82, .32, -.12], 1, .1, c.steel); }
      dec(.34, 1.2, .99, 1.2, -.58, '+x', mul(c.main, .6)); box(2.1, .5, .9, 0, 2.42, -.46, c.main, { c: .05 }); box(1.5, .36, .74, 0, 2.46, .12, c.main, { c: .05 }); for (const x of [-.6, -.36, .36, .6]) box(.1, .1, .06, x, 2.6, .5, c.steel, { c: 0 });
      lathe([[.4, 0], [.42, .06], [.34, .1], [.34, .52], [.42, .56], [.42, .64], [.2, .72], [.14, .78], [0, .78]], 18, RX, 2.8, RZ - .16, c.iron); for (const y of [3.0, 3.18]) lathe([[.34, 0], [.365, 0], [.365, .07], [.34, .07]], 18, RX, y, RZ - .16, c.brass, { ro: .5 });
      for (const s of [-1, 1]) box(.14, 1.5, .2, s * .42, 1.02 + .16, RZ - .12, c.steel); box(1, .12, .16, 0, 1.12, -.02, c.iron); // slides
      tube([[.36, 3.1, .02], [.72, 3.1, -.1], [.82, 2.95, -.4], [.82, 2.8, -.6]], .08, 8, c.cream); tube([[-.36, 3.2, .02], [-.7, 3.2, -.2], [-.7, 3.4, -.5], [-.7, 3.58, -.6]], .08, 8, c.cream);
      wood(() => box(1.3, .2, .92, 0, 0, .35, c.wood)); box(1.24, .46, .86, 0, .18, .35, c.iron, { tx: .82, tz: .82 }); box(1.0, .24, .7, 0, .62, .35, c.dark); box(.7, .07, .6, 0, .84, .35, c.steel); // anvil
      box(.1, .8, .08, 1.02, 1.0, .02, c.steel, { r: [.3, 0, 0] });
      // the danger plate
      box(2.1, .035, 1.62, 0, 0, 1.62, mul(c.iron, .85), { c: .012 }); for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) box(.16, .015, .035, -.6 + i * .3, .033, 1.17 + j * .3, mul(c.steel, .8), { r: [0, (i + j) % 2 ? .8 : -.8, 0], c: 0 }); stripes(2.1, 1.62, 0, .035, 1.62, c, .24);
    }, { rust: .45 });
    const ram = k.add('ram', () => { box(.66, .5, .56, 0, .14, 0, c.main, { c: .04 }); box(.56, .16, .5, 0, 0, 0, c.steel); lathe([[.09, .6], [.09, 1.95]], 9, 0, 0, 0, mul(c.steel, 1.2), { ro: .4 }); for (const x of [-.2, .2]) box(.1, .1, .05, x, .34, .29, c.cream, { c: 0 }); box(.68, .08, .57, 0, .16, 0, c.cream); }, { rust: .1 });
    const hot = k.add('hot', () => surf(FIRE, () => { box(.62, .13, .24, 0, 0, 0, c.fire, { c: .02 }); }, 0)), warn = k.add('warn', () => { box(.16, .2, .16, 0, -.05, 0, c.dark); glow(() => lathe([[.075, 0], [.085, .03], [.03, .06], [0, .06]], 9, 0, .05, .08, [1, .18, .08], { ax: 'z' })); }); let hit = 0;
    return s => {
      const h = k.haz, up = h ? h.k ?? 1 : s.v ? .5 + .5 * Math.sin(s.ph * 2) : 0, f = h?.phase === 'fall', w = h?.phase === 'warn'; if (f && !k.fell) hit = 1; k.fell = f; hit = Math.max(0, hit - s.dt * 1.4);
      const shake = w ? Math.sin(s.t * 60) * .018 : 0; k.place(ram, RX + shake, 1.03 - .02 + up * .82, RZ); k.place(hot, 0, .9, RZ + .06); k.glow(hot, .75 + 1.2 * hit); k.fires[0].w = .25 + .9 * hit; k.place(warn, -.82, 2.12, -.06); k.glow(warn, w ? 1.5 + .5 * Math.sin(s.t * 24) : .05);
    };
  },
};

const crane = {
  make(k) {
    const c = k.c, TX = 2.75, TY = 5.3; k.body(() => {
      surf(STONE, () => box(1.6, .3, 1.6, 0, 0, 0, c.stone, { c: .05 }), 0); box(1.36, .52, 1.36, 0, .28, 0, c.main, { tx: .82, tz: .82 }); for (const s of [-1, 1]) { box(.1, .5, .1, s * .5, .3, .66, c.iron, { r: [-.22, 0, 0] }); box(.1, .5, .1, .66, .3, s * .5, c.iron, { r: [0, 0, .22] }); }
      lathe([[.62, 0], [.66, .04], [.66, .12], [.5, .14]], 22, 0, .8, 0, c.iron); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; box(.09, .09, .08, Math.cos(a) * .67, .82, Math.sin(a) * .67, edge(c.iron), { r: [0, -a, 0], c: 0 }); }
    });
    const top = k.add('top', () => { // everything that slews; the jib points along +x
      lathe([[.5, 0], [.5, .1], [.2, .14]], 16, 0, .96, 0, c.iron); lathe([[.17, 0], [.13, 4.7], [.2, 4.72], [.2, 4.86], [0, 4.98]], 10, 0, 1.02, 0, c.second);
      for (const z of [-.14, .14]) beam([.28, 1.42, z], [TX, TY, z * .5], .1, .13, c.second); for (let i = 0; i < 7; i++) { const a = (i + .6) / 7.4, b = (i + 1.4) / 7.4, p = t => [lerp(.28, TX, t), lerp(1.42, TY, t)], q = i % 2 ? 1 : -1; beam([...p(a), -.13 * q * (1 - a * .5)], [...p(b), .13 * q * (1 - b * .5)], .05, .06, c.second, { c: 0 }); }
      box(.46, .24, .5, .22, 1.24, 0, c.iron); for (const z of [-.07, .07]) beam([0, 5.78, z], [TX, TY + .06, z], .045, .05, c.steel, { c: 0 }); beam([0, 5.78, 0], [-.7, 3.9, 0], .05, .05, c.steel, { c: 0 }); // tie rods
      box(.92, .12, .5, -.42, 2.62, 0, c.iron); box(.5, .62, .66, -.66, 2.7, 0, c.iron, { c: .05 }); beam([-.62, 2.72, 0], [-.1, 1.8, 0], .1, .12, c.second); beam([-.66, 3.3, 0], [-.7, 3.92, 0], .06, .06, c.steel); // ballast
      at(TX + .02, TY - .02, 0, 0, 0, 0, () => { ring(.07, .2, .1, 14, 0, 0, 0, c.iron); plate(.06, .24, 8, 0, 0, 0, c.steel); }); for (const z of [-.4, .4]) box(.42, .5, .06, -.16, 1.1, z * .85, c.second);
      beam([.1, 1.9, .02], [TX - .12, TY + .14, .02], .035, .035, c.black, { c: 0 });
    }, { rust: .4 });
    const drum = k.add('drum', () => { lathe([[.1, -.32], [.2, -.32], [.2, -.27], [.13, -.27], [.13, .27], [.2, .27], [.2, .32], [.1, .32]], 12, 0, 0, 0, c.wood, { ax: 'z' }); at(0, 0, .42, 0, 0, 0, () => wheel(.28, c.iron, { w: .06, rim: .07, n: 4, sw: .07, hub: .07, teeth: 14, th: .05, seg: 14 })); }), rope = k.add('rope', () => clean(() => box(.045, 1, .045, 0, -1, 0, c.black, { c: 0 }))), hook = k.add('hook', () => { box(.2, .26, .14, 0, -.2, 0, c.iron); tube([[0, -.2, 0], [0, -.34, 0], [.09, -.42, 0], [.06, -.52, 0], [-.06, -.52, 0]], .035, 6, c.steel); });
    const cargo = k.add('cargo', () => { const y = -1.72; wood(() => { box(.86, .72, .8, 0, y, 0, c.wood, { c: .03 }); for (const s of [-1, 1]) { box(.12, .76, .84, s * .3, y - .02, 0, mul(c.wood, 1.2)); } box(.92, .1, .86, 0, y + .3, 0, mul(c.wood, 1.2)); }); for (const [x, z] of [[-.4, -.36], [.4, -.36], [-.4, .36], [.4, .36]]) beam([0, -.5, 0], [x, y + .72, z], .035, .035, c.cream, { c: 0 }); });
    // where can the jib swing without hitting a house?
    const L = k.level, tall = []; for (const o of L.props) if (o !== k.p && Math.hypot(o.x - k.p.x, o.z - k.p.z) < 9) for (const b of o.boxes || []) if (b.y1 > 1.9) tall.push(b);
    const hits = a => { for (let r = 1; r <= TX + .8; r += .3) { const x = k.p.x + Math.cos(a) * r, z = k.p.z - Math.sin(a) * r, load = r > TX - .4, m = load ? .6 : .15, y = load ? 2.1 : 1.2 + r * 1.5; for (const b of tall) if (b.y1 > y && x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) return true; } return false; };
    const free = a => { if (hits(a)) return false; for (const r of [1.8, TX + .5]) { const x = k.p.x + Math.cos(a) * r, z = k.p.z - Math.sin(a) * r; if (L.hAt ? L.hAt(x, z) < -50 && !L.floors.some(f => x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) && !low(L, x, z) : false) return false; } return true; }, N = 32, ok = Array.from({ length: N }, (_, i) => free(i / N * TAU)); let best = [0, 0]; for (let i = 0; i < N; i++) { let n = 0; while (n < N && ok[(i + n) % N]) n++; if (n > best[1]) best = [i, n]; }
    const span = best[1] >= N ? TAU * .6 : Math.max(0, (best[1] - 2) / N * TAU), a0 = (best[0] + .5) / N * TAU + Math.max(0, best[1] >= N ? .3 : .18), seed = (k.p.seed || 3) % 17, F = new THREE.Matrix4();
    let v = smooth(.3, .7, k.level.bands[k.p.band]?.life || 0), ph = seed * 1.7;
    return s => { // one round = 20 s: swing over, lower, lift, swing back, set down
      const live = smooth(.3, .7, s.life); v = s.dt ? damp(v, live, .8, s.dt) : live; ph += s.dt * v; const T = 22, u = ph / T % 1, sw = smooth(.05, .42, u) - smooth(.55, .92, u), dip = Math.max(smooth(.42, .47, u) * (1 - smooth(.5, .56, u)), Math.max(smooth(.92, .97, u), 1 - smooth(0, .06, u))), ya = a0 + span * sw - (k.p.rot || 0);
      const carry = best[1] && (v > .02 || live > .02) ? 1 : 0, lift = lerp(1.0, .48, dip), len = carry ? .4 + (1 - lift) * 1.1 : 1.3; k.place(top, 0, 0, 0, ya); k.frame(F, 0, 0, 0, ya); const swing = .035 * Math.sin(s.t * 1.7 + seed) * v; k.place(drum, .1, 1.72, 0, 0, 0, len * 5, F); k.place(rope, TX + .2, TY - .04, 0, 0, 0, swing, F, 1, len, 1);
      const hx = TX + .2 + Math.sin(swing) * len, hy = TY - .04 - Math.cos(swing) * len; k.place(hook, hx, hy, 0, 0, 0, swing, F); k.place(cargo, hx, hy, 0, Math.sin(ph * .23) * .5, 0, swing, F, .001 + carry * Math.min(1, v * 3));
    };
  }, fixed: true,
};
const low = (L, x, z) => L.lots.some(l => { if (x < l.x0 || x > l.x1 || z < l.z0 || z > l.z1) return false; if (l.kind === 'water' || l.kind === 'void') return true; const i = Math.min(l.nx - 1, Math.floor((x - l.x0) / (l.x1 - l.x0) * l.nx)), j = Math.min(l.nz - 1, Math.floor((z - l.z0) / (l.z1 - l.z0) * l.nz)), q = i + j * l.nx; return Math.min((l.hs?.[q] ?? 3) * 3.3, l.hm?.[q] ?? 99) < 2.6; });

const grate = {
  fixed: true,
  make(k) {
    const c = k.c; k.body(() => {
      disc(.8, 0, .012, 0, '+y', [.008, .009, .011], {}, 20); push(0, .03, 0, 0, -PI / 2, 0); ring(.76, .98, .05, 28, 0, 0, 0, mul(c.iron, .9)); pop(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, h = Math.abs(Math.sin(i * 5.3)); at(0, 0, 0, a, 0, 0, () => poly([[-.12, -.07], [.06, -.07], [.12, .07 * (.6 + .4 * h)], [-.06, .07]], .87, .042, 0, '+y', mix(i % 2 ? c.cream : c.red, c.iron, .15 + .35 * h), { a: PI / 2 })); }
      for (const a of [.5, 2.6, 4.7]) box(.12, .06, .12, Math.cos(a) * .95, 0, Math.sin(a) * .95, c.steel);
    }, { rust: .6 });
    const lid = k.add('lid', () => { for (let i = -3; i <= 3; i++) { const l = Math.sqrt(.76 * .76 - (i * .2) ** 2) * 2; box(.085, .045, l, i * .2, 0, 0, c.iron, { c: 0 }); } box(1.48, .05, .09, 0, .0, 0, c.iron, { c: 0 }); for (const z of [-.42, .42]) box(1.24, .04, .06, 0, .0, z, c.iron, { c: 0 }); }, { rust: .5 });
    return s => { const h = k.haz, a = h?.phase === 'on' ? 1 : h?.phase === 'warn' ? .45 : 0; k.place(lid, 0, .018 + a * .014 * (1 + Math.sin(s.t * 47)), 0, 0, a * .012 * Math.sin(s.t * 53), a * .014 * Math.sin(s.t * 41)); };
  },
};

const jet = { // +z = where the steam goes; the wall is at z = 0
  fixed: true,
  make(k) {
    const c = k.c; k.body(() => {
      for (const y of [.12, 2.2]) box(.36, .1, .14, 0, y, .0, c.dark); cyl(.11, .11, .62, 9, 0, 0, .01, c.iron); cyl(.11, .11, 1.6, 9, 0, 1.1, .01, c.iron); for (const y of [.5, 1.2]) flange(.18, 0, y, .01, 'y', c.second, .09); tube([[0, 2.7, .01], [0, 2.82, -.05], [0, 2.86, -.3]], .11, 9, c.iron);
      lathe([[.13, -.2], [.2, -.12], [.2, .12], [.13, .2]], 12, 0, .9, .01, c.iron); lathe([[.09, 0], [.1, .16], [.12, .2], [.07, .2], [.07, .02], [0, .02]], 9, 0, .9, .06, mix(c.iron, c.red, .3), { ax: 'z' }); disc(.066, 0, .9, .09, '+z', [.004, .004, .005], {}, 8);
      for (const [x, y, r] of [[.13, 1.06, .5], [-.12, .78, -.6]]) box(.05, .16, .04, x, y, .17, c.steel, { r: [0, 0, r], c: 0 }); clean(() => disc(.3, 0, .9, -.03, '+z', [.5, .5, .48], {}, 11));
    }, { rust: .75 });
    const nut = k.add('nut', () => { box(.12, .12, .07, 0, -.06, 0, c.steel); box(.05, .2, .05, 0, -.1, .04, c.red, { c: 0 }); });
    return s => { const h = k.haz, a = h?.phase === 'on' ? 1 : h?.phase === 'warn' ? .6 : 0; k.place(nut, .15, .9 + a * .012 * Math.sin(s.t * 60), .13, 0, 0, .4 + a * .2 * Math.sin(s.t * 38)); };
  },
};

export const WORKS = { pipebreak, valve, lever, winch, boiler, engine, dynamo, pump, switchboard, hammer, crane, grate, jet };
