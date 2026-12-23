// The night express of the Grand Railway: a green 4-4-0 with outside cylinders, tender and two lit carriages. Origin = front of the engine at the height of the rails, front +z, so everything lies at z < 0.
// createTrain(scene) -> { emitters, enter(level), hide(), update(dt, t, sim, lamps), place(o, lamps) }
import { THREE, clamp, damp, lerp, smooth, TAU } from './shared.js';
import { Build, V3, PI, sin, cos, abs, min, max, sqrt, noise, fract, piv, makeSkinned, vehicleMat, hexk, _v, BLACK, IRON, STEEL, BRASS, FLAME, WOOD2 } from './traffic_kit.js';
import { wheel, person, lantern, VB } from './traffic_carts.js';

const GREEN = 0x2f5c44, GREEND = 0x1d3a2c, LINE = 0xb59a5a, RED = 0x8a2c22, COPPER = 0xb0683c, DARK = 0x25272a, BRIGHT = 0xa4a6a6, PLUM = 0x5c2028, CREAM = 0xb3a27e, LEAD = 0x55595c, COAL = 0x17181b;
const P = { m: 'paint' }, W = { m: 'wood' }, SIL = 0x0b090a, GLASS = [1.5, .84, .33], GLASS2 = [.82, .44, .17], FIRE = [3.2, 1.15, .25], TAIL = [2.6, .22, .1];
const R1 = .47, R2 = 1.0, ZA = -3.75, ZB = -5.95, CR = .33, LR = 1.62, XR = 1.18; // bogie and driving wheels, crank radius, length of the connecting rod
const B = { FRAME: 0, W1: 2, W2: 3, DA: 9, DB: 10, CL: 11, CR: 12, KL: 13, KR: 14, XL: 15, XR: 16, N: 17 };
const TEND = 7.75, CAR = 7.7, GAP = .42, CAR0 = TEND + 3.75 + GAP, LEN = CAR0 + CAR * 2 + GAP;

const barrel = (G, z0, z1, r, y, col, o = {}) => G.tube([0, y, z0], [0, y, z1], o.r0 ?? r, r, col, { seg: 18, ...P, ...o });
const box = (G, x0, x1, y0, y1, z0, z1, col, o = {}) => G.bx(abs(x1 - x0), y1 - y0, abs(z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, col, { ...P, ...o });
/** lined panel on a side wall: a frame of thin gold bars */
function lined(G, s, x, y0, y1, z0, z1, col = LINE, w = .035) { const X = s * x, zc = (z0 + z1) / 2, yc = (y0 + y1) / 2; for (const y of [y0, y1]) G.bx(.02, w, abs(z1 - z0) + w, X, y, zc, col, { b: 0 }); for (const z of [z0, z1]) G.bx(.02, y1 - y0, w, X, yc, z, col, { b: 0 }); }

function engine() {
  const G = new Build(), M = { w: [] }; G.on(0);
  // frames, footplate, buffer beam
  box(G, -.62, .62, .62, 1.2, -.5, -7.2, 0x201d1c); box(G, -1.3, 1.3, 1.3, 1.42, -.42, -7.45, DARK, { b: .03, e: 1.8 }); box(G, -1.32, 1.32, .95, 1.4, -.3, -.46, RED, { b: .03 }); for (const s of [1, -1]) { box(G, s * 1.285, s * 1.325, 1.22, 1.32, -.46, -7.4, RED, { b: 0 }); lined(G, s, 1.33, 1.24, 1.4, -.5, -7.42, LINE, .025); }
  for (const s of [1, -1]) { G.cy('z', .09, .3, s * .88, 1.16, -.18, IRON, { seg: 8 }); G.cy('z', .2, .06, s * .88, 1.16, -.03, STEEL, { seg: 12 }); } G.loft([[0, 1.1, -.3], [0, .98, -.16], [0, .8, -.14], [0, .72, -.24]], .045, IRON);
  // smokebox, boiler with brass bands, firebox
  const Y = 2.36; barrel(G, -.78, -2.02, .84, Y, 0x222427, { seg: 20 }); barrel(G, -.68, -.79, .82, Y, 0x2c2e31, { r0: .55 }); barrel(G, -.62, -.7, .54, Y, 0x303336, { r0: .4 }); G.bx(.9, .06, .05, 0, Y, -.6, STEEL); G.cy('z', .07, .16, 0, Y, -.56, BRIGHT); G.bx(.05, .42, .04, 0, Y, -.52, BRIGHT);
  box(G, -.7, .7, 1.4, 1.95, -.95, -1.95, 0x222427, { tx: .95 }); barrel(G, -2.02, -5.0, .78, Y, GREEN); for (const z of [-2.06, -2.95, -3.85, -4.75]) barrel(G, z, z - .075, .8, Y, BRASS, { m: '' });
  barrel(G, -4.95, -6.35, .88, Y + .03, GREEN); box(G, -.86, .86, 1.4, Y + .05, -4.98, -6.35, GREEN); for (const z of [-4.98, -6.26]) barrel(G, z, z - .08, .9, Y + .03, BRASS, { m: '' }); for (const s of [1, -1]) { G.tube([s * .9, 2.72, -1.0], [s * .9, 2.72, -6.3], .032, .032, BRIGHT, { seg: 5 }); for (const z of [-1.4, -2.6, -3.8, -5]) G.ball(.05, s * .88, 2.72, z, BRASS, { ws: 5, hs: 4 }); }
  // chimney with a copper cap, dome, safety valves, whistle
  G.loft([[0, 3.08, -1.42], [0, 3.22, -1.42], [0, 3.4, -1.42], [0, 4.2, -1.42]], [.5, .33, .29, .33], 0x202225, { seg: 14, ...P }); G.loft([[0, 4.16, -1.42], [0, 4.24, -1.42], [0, 4.36, -1.42], [0, 4.46, -1.42]], [.34, .44, .42, .34], COPPER, { seg: 14 }); G.cy('y', .28, .02, 0, 4.47, -1.42, 0x050505, { seg: 12 });
  G.loft([[0, 3.04, -3.35], [0, 3.16, -3.35], [0, 3.3, -3.35], [0, 3.58, -3.35], [0, 3.76, -3.35], [0, 3.84, -3.35]], [.56, .42, .37, .37, .27, .1], hexk(BRASS, 1.1), { seg: 14 });
  G.loft([[0, 3.18, -5.5], [0, 3.34, -5.5], [0, 3.62, -5.5], [0, 3.7, -5.5]], [.36, .24, .19, .23], BRASS, { seg: 12 }); for (const s of [1, -1]) G.cy('y', .05, .3, s * .1, 3.78, -5.5, BRIGHT); G.cy('y', .045, .34, .42, 3.36, -6.2, BRASS);
  // splashers over the driving wheels, sandboxes
  for (const s of [1, -1]) for (const [z, n] of [[ZA, 0], [ZB, 1]]) { const pts = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI; pts.push([z + cos(a) * 1.02, max(1.42, R2 + sin(a) * 1.13)]); } G.ext('x', pts, .5, s * .98, 0, 0, GREEN, P); for (let i = 0; i < 8; i++) { const p = pts[i], q = pts[i + 1]; G.tube([s * 1.235, p[1], p[0]], [s * 1.235, q[1], q[0]], .035, .035, BRASS, { seg: 4 }); } if (!n) G.bx(.02, .13, .8, s * 1.24, 1.68, z, BRASS, { b: 0 }); }
  G.text('ARIEL', '+x', 1.26, 1.68, ZA, .017, 0x201a10); G.text('ARIEL', '-x', -1.26, 1.68, ZA, .017, 0x201a10);
  // cylinders and slide bars
  for (const s of [1, -1]) { G.cy('z', .31, 1.05, s * XR, .84, -1.8, GREEN, { seg: 12, ...P }); for (const z of [-1.3, -2.3]) G.cy('z', .335, .07, s * XR, .84, z, hexk(BRIGHT, .8), { seg: 12 }); box(G, s * .75, s * XR, .9, 1.35, -1.35, -2.25, DARK); for (const y of [.7, 1.12]) G.bx(.1, .05, 1.15, s * XR, y + .04, -2.88, BRIGHT, { b: .01 }); G.bx(.12, .6, .08, s * XR, 1.05, -3.42, IRON); G.loft([[s * 1.08, 1.42, -2.4], [s * 1.08, .4, -3.0]], .025, IRON); }
  // cab: side sheets with an opening, roof, spectacles, fire
  for (const s of [1, -1]) { const X = s * 1.24; box(G, X - .05, X + .05, 1.42, 2.5, -6.32, -7.5, GREEN); box(G, X - .05, X + .05, 2.45, 3.55, -6.32, -6.62, GREEN); box(G, X - .04, X + .04, 3.35, 3.6, -6.4, -7.5, GREEN); G.tube([X, 2.45, -7.46], [X, 3.5, -7.46], .035, .035, BRASS); G.tube([X * 1.02, 2.52, -6.6], [X * 1.02, 2.52, -7.5], .045, .045, BRASS); lined(G, s, 1.3, 1.58, 2.34, -6.45, -7.38); G.text('27', s > 0 ? '+x' : '-x', s * 1.3, 1.97, -6.92, .06, LINE); box(G, X - .12, X + .05, .55, .62, -7.0, -7.45, IRON); box(G, X - .12, X + .05, .95, 1.02, -7.0, -7.45, IRON); }
  box(G, -1.2, 1.2, 1.42, 3.6, -6.3, -6.4, GREEND); for (const s of [1, -1]) { G.cy('z', .25, .03, s * .72, 3.22, -6.28, BRASS, { seg: 12 }); G.cy('z', .19, .04, s * .72, 3.22, -6.27, 0xffffff, { seg: 12, g: [.9, .4, .12], ch: 2 }); }
  { const n = 8, f = u => [lerp(-1.4, 1.4, u), 3.56 + .36 * sin(u * PI)]; for (let i = 0; i < n; i++) { const [x0, y0] = f(i / n), [x1, y1] = f((i + 1) / n); G.ext('z', [[x0, y0], [x1, y1], [x1, y1 + .07], [x0, y0 + .07]], 1.55, 0, 0, -6.98, 0x33373a, { ...P }); } for (const z of [-6.2, -7.76]) G.loft([0, .25, .5, .75, 1].map(u => { const [x, y] = f(u); return [x, y + .05, z]; }), .04, BRASS, { seg: 4 }); }
  G.bx(.62, .46, .06, 0, 2.0, -6.43, 0xffffff, { g: FIRE, ch: 2, b: .05 }); G.bx(1.6, .06, .05, 0, 2.75, -6.44, BRASS); for (const x of [-.5, 0, .5]) G.cy('z', .11, .05, x, 2.95, -6.44, BRASS, { seg: 8 });
  // headlamp on the buffer beam's middle iron, two small ones
  G.bx(.4, .46, .34, 0, 1.68, -.55, 0x2a2c2e, { b: .04 }); G.cy('z', .19, .06, 0, 1.68, -.36, 0xffffff, { g: [3.4, 2.7, 1.6], seg: 12 }); G.cy('z', .23, .05, 0, 1.68, -.38, BRASS, { seg: 12 }); G.cy('y', .1, .14, 0, 1.97, -.56, 0x2a2c2e); for (const s of [1, -1]) lantern(G, s * .98, 1.58, -.55, .8, 0x2a2c2e);
  // wheels: four-wheeled bogie, coupled drivers with crank pins and balance weights
  for (const [b, z] of [[B.W1, -1.05], [B.W2, -2.55]]) for (const s of [1, -1]) wheel(G, M, b, s * .84, z, R1, { col: hexk(RED, .8), n: 10, w: .16, sp: .034, hub: .12, th: .09 }); G.on(0); box(G, -.66, .66, .4, .62, -.9, -2.7, 0x201d1c);
  for (const [b, z] of [[B.DA, ZA], [B.DB, ZB]]) for (const s of [1, -1]) { wheel(G, M, b, s * .9, z, R2, { col: GREEN, n: 18, w: .17, sp: .042, hub: .19, th: .12 }); const p = s > 0 ? [0, 1] : [1, 0], x = s * 1.0; G.bx(.07, .2, .2, s * .99, R2 + p[0] * CR * .5, z + p[1] * CR * .5, hexk(GREEN, .8), { b: .03 }); G.tube([s * .95, R2 + p[0] * CR, z + p[1] * CR], [s * (XR + .1), R2 + p[0] * CR, z + p[1] * CR], .075, .075, BRIGHT, { seg: 8 }); const w = []; for (let i = 0; i <= 6; i++) { const a = Math.atan2(-p[0], -p[1]) + (i / 6 - .5) * 1.7; w.push([z + cos(a) * .86, R2 + sin(a) * .86]); } G.ext('x', w, .09, s * .95, 0, 0, hexk(GREEN, .75)); void x; }
  // rods in rest position: crank at 0 degrees left, 90 right
  for (const s of [1, -1]) { const p = s > 0 ? [0, 1] : [1, 0], y = R2 + p[0] * CR, z = p[1] * CR; G.on(s > 0 ? B.CL : B.CR).bx(.055, .13, ZA - ZB, s * (XR - .1), y, (ZA + ZB) / 2 + z, BRIGHT, { b: .02 }); for (const q of [ZA, ZB]) G.cy('x', .13, .075, s * (XR - .1), y, q + z, BRIGHT, { seg: 10 });
    G.on(s > 0 ? B.KL : B.KR).bx(.055, .12, LR, s * (XR + .02), R2, ZA + LR / 2, 0xb4b6b6, { b: .02 }); G.cy('x', .14, .08, s * (XR + .02), R2, ZA, BRIGHT, { seg: 10 }); G.cy('x', .1, .1, s * (XR + .02), R2, ZA + LR, BRIGHT, { seg: 10 });
    G.on(s > 0 ? B.XL : B.XR).bx(.15, .36, .3, s * XR, .96, ZA + LR, 0xa88a50, { b: .03 }); G.cy('z', .05, .95, s * XR, .9, ZA + LR + .55, 0xbcbebe, { seg: 6 }); }
  // the crew
  person(G, M, { x: .42, y: 2.55, z: -7.1, s: 1.12, stand: 1.05, coat: 0x34404c, legs: 0x2a2c30, hat: 'cap', hatc: 0x1d1e22, scarf: 0x7a2f2a, beard: 1, hy: .3 }); G.on(0);
  return G.build();
}

function tender() {
  const G = new Build(), M = { w: [] }, z0 = -TEND, z1 = -TEND - 3.6; G.on(0); box(G, -.7, .7, .62, 1.2, z0, z1, 0x201d1c); box(G, -1.3, 1.3, 1.24, 1.4, z0 + .2, z1, DARK, { b: .03, e: 1.8 });
  box(G, -1.22, 1.22, 1.4, 2.72, z0 - .05, z1 + .06, GREEN, { b: .06 }); for (const s of [1, -1]) { G.ext('z', [[s * 1.18, 2.7], [s * 1.26, 2.7], [s * 1.38, 2.98], [s * 1.3, 2.98]], 3.45, 0, 0, (z0 + z1) / 2, GREEN, P); G.tube([s * 1.35, 2.99, z0 - .05], [s * 1.35, 2.99, z1 + .06], .04, .04, BRASS, { seg: 5 }); lined(G, s, 1.23, 1.56, 2.58, z0 - .25, z1 + .28); G.text('GRAND', s > 0 ? '+x' : '-x', s * 1.23, 2.07, (z0 + z1) / 2, .07, LINE); }
  { let q = 7; const r = () => (q = q * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 95; i++) { const u = r() * 2 - 1, v = r(), h = (1 - u * u * .75) * (1 - abs(v - .45) * .9), s = .13 + r() * .17; G.geo(new THREE.IcosahedronGeometry(s, 0), u * 1.02, 2.74 + h * .5, z0 - .35 - v * 2.6, r() < .3 ? 0x26282d : COAL, { r: [r() * 3, r() * 3, 0] }); } }
  G.cy('y', .3, .12, 0, 2.8, z1 + .45, DARK, { seg: 12 }); box(G, -1.3, 1.3, .95, 1.35, z1, z1 - .1, RED, { b: .03 }); for (const s of [1, -1]) { G.cy('z', .19, .06, s * .88, 1.16, z1 - .3, STEEL, { seg: 12 }); G.cy('z', .08, .25, s * .88, 1.16, z1 - .2, IRON); for (let i = 0; i < 4; i++) G.bx(.05, .05, .3, s * 1.1, 1.5 + i * .33, z1, IRON); }
  [-8.45, -9.6, -10.75].forEach((z, i) => { for (const s of [1, -1]) { wheel(G, M, i + 1, s * .86, z, .56, { col: hexk(GREEN, .9), n: 10, w: .16, sp: .036, hub: .14, th: .09 }); G.on(0).bx(.09, .42, .3, s * 1.12, .72, z, DARK, { b: .03, e: 1.7 }); G.loft([[s * 1.12, .98, z - .5], [s * 1.12, 1.12, z], [s * 1.12, .98, z + .5]], .045, IRON, { seg: 4 }); } }); return { geo: G.build(), M };
}

/** a lit window with people in it. who: 0 nobody, 1 lady with a hat, 2 top hat, 3 bare head, 4 child, 5 reading */
export function glass(G, s, x, y, z, w, h, who, dim) {
  const X = s * x, q = (d, a, b, c, e, col, o) => G.bx(.012, e - c, b - a, X + s * d, y + (c + e) / 2, z + (a + b) / 2, col, { b: 0, ...o }); q(0, -w / 2, w / 2, -h / 2, h / 2, 0xffffff, { g: dim ? GLASS2 : GLASS, ch: 1 }); if (dim) return; q(.004, -w / 2, w / 2, h * .32, h / 2, 0xffffff, { g: GLASS2, ch: 1 });
  if (!who) return; const f = (pts, cx, cy, d = .012) => G.ext('x', pts.map(p => [p[0] + cx, p[1] + cy]), .012, X + s * d, y - h / 2, z, SIL), dz = who % 2 ? -.05 : .06, k = who === 4 ? .7 : 1; f([[-.26 * k, 0], [.26 * k, 0], [.22 * k, .24 * k], [.07, .33 * k], [-.07, .33 * k], [-.22 * k, .24 * k]], dz, 0); f([0, 1, 2, 3, 4, 5, 6, 7].map(i => [cos(i * PI / 4) * .105, sin(i * PI / 4) * .13]), dz, .43 * k);
  if (who === 1) { f([[-.23, 0], [.22, -.03], [.16, .1], [-.1, .16]], dz, .52, .014); } if (who === 2) { f([[-.18, 0], [.18, 0], [.18, .04], [-.18, .04]], dz, .52, .014); f([[-.11, 0], [.11, 0], [.12, .2], [-.12, .2]], dz, .55, .014); } if (who === 5) f([[.1, 0], [.34, .06], [.34, .26], [.1, .2]], dz, .1, .014);
}
function carriage() {
  const G = new Build(), M = { w: [] }, L = CAR, X = 1.3, y0 = 1.12, yw = 2.26, y1 = 3.42; G.on(0); box(G, -1.0, 1.0, .82, 1.1, -.1, -L + .1, 0x1e1c1c); box(G, -X + .02, X - .02, y0, y1, 0, -L, PLUM, { b: .05 });
  for (const s of [1, -1]) {
    box(G, s * X, s * (X + .012), yw, y1 - .1, -.06, -L + .06, CREAM, { b: 0 }); for (const y of [y0 + .05, yw, y1 - .1]) box(G, s * X, s * (X + .045), y, y + .05, -.03, -L + .03, LINE, { b: 0 }); box(G, s * (X - .2), s * (X + .22), .84, .92, -.3, -L + .3, 0x4a3a2c, { ...W, b: .01 });
    const n = 4, c = (L - .3) / n, who = s > 0 ? [2, 1, 0, 5, 3, 1, 4, 0, 1, 2, 0, 3] : [1, 0, 3, 2, 1, 0, 5, 4, 0, 3, 1, 2]; for (let i = 0; i < n; i++) { const zc = -.15 - (i + .5) * c;
      for (let j = -1; j <= 1; j++) { const z = zc + j * .59, w = j ? .44 : .46, h = .74; glass(G, s, X + .016, yw + .5, z, w, h, who[i * 3 + j + 1]); for (const e of [-1, 1]) { G.bx(.04, h + .1, .05, s * (X + .03), yw + .5, z + e * (w / 2 + .02), j ? 0x6b4a2e : 0x7a5836, { b: 0 }); } for (const e of [-1, 1]) G.bx(.04, .05, w + .06, s * (X + .03), yw + .5 + e * h / 2, z, 0x6b4a2e, { b: 0 }); }
      for (const e of [-1, 1]) G.bx(.03, y1 - y0 - .15, .035, s * (X + .01), (y0 + y1) / 2, zc + e * .31, hexk(PLUM, .4), { b: 0 }); G.bx(.07, .05, .16, s * (X + .05), yw - .16, zc + .2, BRASS, { b: .01 }); lined(G, s, X + .01, y0 + .2, yw - .3, zc - .24, zc + .24, 0x9a7c44, .025); for (const e of [-1, 1]) lined(G, s, X + .01, y0 + .2, yw - .12, zc + e * .4, zc + e * .8, 0x9a7c44, .025); }
  }
  // arched roof with a clerestory, lamp pots, ends
  const f = u => { const a = (1 - u) * PI; return [cos(a) * 1.42, y1 - .02 + sin(a) ** .8 * .42]; }, n = 10; for (let i = 0; i < n; i++) { const a = f(i / n), b = f((i + 1) / n); G.ext('z', [a, b, [b[0] * .96, b[1] - .1], [a[0] * .96, a[1] - .1]], L + .14, 0, 0, -L / 2, LEAD, P); } box(G, -.58, .58, 3.7, 4.12, -.35, -L + .35, PLUM, { b: .02 }); box(G, -.7, .7, 4.1, 4.18, -.25, -L + .25, hexk(LEAD, 1.12), { b: .03 });
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) glass(G, s, .585, 3.98, -.75 - i * (L - 1.5) / 8, .5, .16, 0, 1); for (const i of [.2, .5, .8]) { G.cy('y', .12, .14, 0, 4.24, -L * i, IRON, { seg: 8 }); G.cy('y', .16, .04, 0, 4.32, -L * i, IRON, { seg: 8, r1: .06 }); }
  for (const [z, d] of [[0, 1], [-L, -1]]) { for (const s of [1, -1]) { G.cy('z', .17, .05, s * .88, 1.02, z + d * .2, STEEL, { seg: 10 }); G.cy('z', .07, .2, s * .88, 1.02, z + d * .1, IRON); } for (const x of [-1.05, 1.05]) G.bx(.05, 2.2, .04, x, 2.25, z + d * .02, hexk(PLUM, .5), { b: 0 }); G.loft([[0, 1.0, z], [0, .85, z + d * .15], [0, .95, z + d * .25]], .05, IRON); }
  [-.95, -1.95, -L + 1.95, -L + .95].forEach((z, i) => { for (const s of [1, -1]) wheel(G, M, i + 1, s * .84, z, .43, { col: 0x5a4632, n: 8, w: .15, sp: .04, hub: .13, th: .09 }); }); G.on(0); for (const z of [-1.45, -L + 1.45]) for (const s of [1, -1]) box(G, s * 1.0, s * 1.08, .34, .66, z - .85, z + .85, DARK, { b: .03, e: 1.7 });
  for (const s of [1, -1]) G.loft([[s * .6, .8, -2.6], [s * .6, .42, -3.2], [s * .6, .42, -L + 3.2], [s * .6, .8, -L + 2.6]], .035, IRON, { seg: 4 }); return { geo: G.build(), M };
}
/** the last coach carries a red tail lamp */
function tail() { const G = new Build(), z = -CAR - .12; G.on(0); G.bx(.26, .32, .2, .72, 2.6, z, 0x2a2224, { b: .03 }); G.cy('z', .12, .04, .72, 2.6, z - .12, 0xffffff, { g: TAIL, seg: 10 }); for (const s of [1, -1]) { G.bx(.18, .24, .18, s * 1.34, 3.2, z + .3, 0x2a2224, { b: .03 }); G.cy('z', .09, .03, s * 1.34, 3.2, z + .2, 0xffffff, { g: TAIL, seg: 8 }); } return G.build(); }

export function createTrain(scene) {
  let parts = null, level = null, vis = false, last = 0, v0 = 0, acc = 0, jerk = 0, idle = 0, fire = 1; const u = { glow: { value: new V3(1, 1, 1) }, lan: { value: new THREE.Vector4(0, 0, 0, 0) }, dirt: { value: .12 } }, WP = [0, 0, 0];
  const lamp = (id, o) => ({ id: 'train_' + id, kind: 'lantern', x: 0, y: 0, z: 0, color: 0xffb060, intensity: 12, range: 8, flicker: .05, seed: id.length * 7, shadow: false, on: 1, level: 1, lx: 0, ly: 2, lz: 0, ...o });
  const head = lamp('head', { ly: 1.68, lz: -.2, color: 0xffd9a0, intensity: 16, range: 10, dir: new V3(), angle: .42, penumbra: .6, reach: 26, beamI: 260, shadow: true }), cab = lamp('cab', { ly: 2.5, lz: -7.1, color: 0xff7a30, intensity: 13, range: 7, flicker: .5 }), carL = [0, 1].map(i => lamp('car' + i, { lx: 2.6, ly: 2.5, lz: -CAR0 - i * (CAR + GAP) - CAR / 2, color: 0xffb465, intensity: 26, range: 9 })), gear = lamp('gear', { lx: 2.7, ly: 1.5, lz: -5.2, color: 0xffa050, intensity: 9, range: 6 }), all = [head, cab, ...carL, gear];
  const em = (kind, lx, ly, lz) => ({ x: 0, y: 0, z: 0, kind, k: 0, vx: 0, vz: 0, lx, ly, lz }), chim = em('loco', 0, 4.5, -1.42), valve = em('steam', 0, 3.95, -5.5), cocks = [1, -1].map(s => em('steam', s * 1.35, .6, -1.35)), ems = [chim, valve, ...cocks];
  function make() {
    const mat = vehicleMat(u, 1.9, .42), add = (geo, n, cz, r) => { const s = makeSkinned(geo, mat, n, r, 2.2, cz); s.m.rotation.order = 'YXZ'; scene.add(s.m); return s; }, T = tender(), C = carriage(), tg = tail();
    parts = { loco: add(engine(), B.N, -3.8, 5.2), tend: add(T.geo, 4, -9.5, 3.6), cars: [add(C.geo, 5, -CAR / 2, 5), add(C.geo, 5, -CAR / 2, 5)], tail: add(tg, 1, -CAR, 2), TM: T.M, CM: C.M }; parts.all = [parts.loco, parts.tend, ...parts.cars, parts.tail]; piv(parts.tail.B[0], null, WP, 0);
  }
  function hide() { vis = false; for (const q of ems) q.k = 0; if (parts) for (const p of parts.all) p.m.visible = false; }
  const roll = (S, W, d) => { for (let i = 1; i < W.length; i++) if (W[i]) { WP[1] = W[i][0]; WP[2] = W[i][1]; piv(S.B[i], S.B[0], WP, d / WP[1]); } };
  /** o: x y z of the front at rail height, rot, dist rolled, v speed, t, dt, side (1 = the left side is the one we see, -1 the right) */
  function place(o, lamps) {
    if (!parts) make(); const { x, y, z, rot, dist: d, t, dt, v = 0, side = 1 } = o, s = sin(rot), c = cos(rot), mv = clamp(v / 3, 0, 1); if (!vis) { vis = true; for (const p of parts.all) p.m.visible = true; last = v; acc = jerk = idle = 0; }
    acc = damp(acc, dt > 0 ? clamp((v - last) / dt, -3, 3) : 0, 5, dt || 0); last = v; idle = damp(idle, v < .1 ? 1 : 0, 1.2, dt || 0); const set = (p, lz) => { p.m.position.set(x + lz * s, y, z + lz * c); p.m.rotation.y = rot; }; set(parts.loco, 0); set(parts.tend, 0); parts.cars.forEach((p, i) => set(p, -CAR0 - i * (CAR + GAP))); set(parts.tail, -CAR0 - CAR - GAP);
    const L = parts.loco, th = d / R2, sh = noise(d * 1.9, 1) * .012 * mv, br = idle * .004 * sin(t * 5.2); piv(L.B[0], null, [0, 1, -4], acc * -.004, 0, sh * .8, 0, sh * .6 + br); piv(parts.tend.B[0], null, [0, 1, -9.5], acc * .003, 0, noise(d * 1.7, 4) * .01 * mv, 0, noise(d * 2.1, 5) * .01 * mv);
    for (const [b, r, w] of [[B.W1, R1, -1.05], [B.W2, R1, -2.55], [B.DA, R2, ZA], [B.DB, R2, ZB]]) { WP[1] = r; WP[2] = w; piv(L.B[b], null, WP, d / r); }
    for (let i = 0; i < 2; i++) { const a = th + (i ? -PI / 2 : 0), py = -sin(a) * CR, pz = cos(a) * CR, ry = i ? CR : 0, rz = i ? 0 : CR; L.B[i ? B.CR : B.CL].makeTranslation(0, py - ry, pz - rz); WP[1] = R2; WP[2] = ZA; const h = sqrt(LR * LR - py * py); piv(L.B[i ? B.KR : B.KL], null, WP, Math.asin(py / LR), 0, 0, 0, py, pz); L.B[i ? B.XR : B.XL].makeTranslation(0, 0, pz + h - LR); }
    piv(L.B[VB.DT], L.B[0], [.42, 2.55, -7.1], .06 + sin(t * 1.2) * .02, noise(t * .3, 2) * .5 * idle, noise(t * .8, 3) * .03 * mv); piv(L.B[VB.DH], L.B[VB.DT], [.42, 3.38, -7.08], .05, noise(t * .4, 7) * .7, 0); piv(L.B[VB.AL], L.B[VB.DT], [.7, 3.24, -7.1], -.5 + .2 * noise(t * .5, 4)); piv(L.B[VB.AR], L.B[VB.DT], [.14, 3.24, -7.1], -.8 + .15 * noise(t * .6, 9));
    roll(parts.tend, parts.TM.w, d); parts.cars.forEach((p, i) => { piv(p.B[0], null, [0, 1, -CAR / 2], 0, 0, noise(d * .9, i * 5 + 2) * .012 * mv, 0, noise(d * 2.3, i * 3) * .012 * mv); roll(p, parts.CM.w, d); });
    const put = q => { q.x = x + q.lx * side * c + q.lz * s; q.y = y + q.ly; q.z = z - q.lx * side * s + q.lz * c; }; for (const q of all) { put(q); lamps.push(q); } head.dir.set(s * .97, -.17, c * .97).normalize(); fire = damp(fire, .75 + .35 * noise(t * 5, 1) + .3 * idle * max(0, sin(t * .7)), 9, dt || 0); cab.intensity = 13 * fire; u.glow.value.set(1, 1, fire);
    for (const q of ems) { put(q); q.vx = s * v; q.vz = c * v; } const beat = max(0, sin(th * 4)); chim.k = mv * (.3 + .7 * beat * beat) * (acc < -.3 ? .75 : 1) + (1 - mv) * (.16 + .1 * sin(t * 1.3)); valve.k = idle * (.35 + .3 * smooth(-.2, .5, sin(t * .45))); for (const q of cocks) q.k = clamp(smooth(2.2, .4, v) * (1 - idle) * 1.3, 0, 1) + idle * .22 * smooth(.3, .8, sin(t * .6 + q.lx));
  }
  const pos = { x: 0, y: 0, z: 0, rot: 0, dist: 0, v: 0, t: 0, dt: 0 };
  return {
    emitters: ems, hide, place, length: LEN, enter(L) { level = L; hide(); if (!parts) { make(); hide(); } },
    update(dt, t, sim, lamps) {
      const F = level.finale, T = F.train; if (F.state === 'idle' || !T) { if (vis) hide(); return; }
      // steady braking from the dark to the platform, stopped at 93 % of the time
      const D = T.from - T.stop, e = F.state === 'done' ? 1 : min(1, F.k / .93), p = 1 - (1 - e) * (1 - e), h = T.from - D * p, N = level.axis !== 'W'; pos.v = e < 1 ? 2 * (1 - e) * D / (.93 * F.dur) : 0; pos.dist = D * p; pos.x = N ? h : T.z; pos.z = N ? T.z : h; pos.y = T.y + .1; pos.rot = N ? -PI / 2 : PI; pos.side = N ? 1 : -1; pos.t = t; pos.dt = dt;
      place(pos, lamps);
    },
  };
}
