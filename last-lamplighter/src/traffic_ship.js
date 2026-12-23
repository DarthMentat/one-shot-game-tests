// The paddle steamer AURORA, which answers the beacon at the end of the docks. Origin = amidships on the water line, bow +z, left +x; the hull is the same on both sides, so either side can lie against the quay.
// createShip(scene) -> { emitters, enter(level), hide(), update(dt, t, sim, lamps), place(o, lamps) }
import { THREE, clamp, damp, lerp, smooth, patchMaterial, TAU } from './shared.js';
import { Build, V3, PI, sin, cos, abs, min, max, sqrt, noise, piv, makeSkinned, vehicleMat, hexk, BLACK, IRON, STEEL, BRASS, ROPE, CANVAS, SKIN, HOOF } from './traffic_kit.js';
import { VB, person } from './traffic_carts.js';
import { glass } from './traffic_train.js';

const P = { m: 'paint' }, W = { m: 'wood' }, C = { m: 'cloth' }, HULL = 0x232a33, BOOT = 0x6e2c22, CREAM = 0x9c9079, WHITE = 0xaaa390, TEAK = 0x7a5a3a, DECK = 0x837055, BUFF = 0xa8743a, GOLD = 0xa8823e, BULB = [2.6, 1.6, .7], PORT = [2.1, 1.15, .42], RED = [2.2, .18, .1], GREEN = [.2, 1.6, .5], WHT = [2.6, 2.1, 1.4];
const B = { WL: 1, WR: 2, F1: 3, DT: VB.DT, DH: VB.DH, AL: VB.AL, AR: VB.AR, F2: 8, N: 9 }, LB = { FIX: 0, ROPE: 1, GANG: 2, N: 3 };
const LEN = 14.6, BEAM = 2.1, QUAY = 3.95, WY = 1.16, WR = 1.62, HOUSE = 1.38, Y1 = 1.5, Y2 = 3.95; // QUAY: from the middle of the ship to the edge of the quay

// ============================================================ hull
const sheer = u => 2.02 + (u > 0 ? 1.05 * u ** 2.4 : .42 * u * u), tip = (s, h) => s > 0 ? 6.55 + .75 * h : 5.9 + 1.4 * h ** .7;
const half = (u, h) => { const a = abs(u); return BEAM * (u > 0 ? (1 - a ** (2 + h * .7)) * lerp(.93, 1, h) : sqrt(max(0, 1 - a ** lerp(2.6, 4.2, h))) * lerp(.95, 1, h)); };
/** point of the hull: u -1 stern .. 1 bow, y height, s side, d outward */
const skin = (u, y, s, d = 0) => { const h = clamp(y / 2, 0, 1); return [s * max(0, half(u, h) + d), y, u * tip(u, h)]; };
const uAt = (z, y) => z / tip(z, clamp(y / 2, 0, 1));
function hull(G) {
  const ease = u => sin((u * 2 - 1) * PI / 2), nu = 30; G.on(0);
  for (const s of [1, -1]) {
    const band = (lo, hi, nv, col, d = 0, inv = 0, o = P) => { const f = (a, v) => { const u = ease((s > 0) !== !!inv ? 1 - a : a), S = sheer(u); return skin(u, lerp(lo(S), hi(S), v), s, d); }; G.grid(f, nu, nv, col, o); };
    band(() => -.6, () => .24, 2, BOOT); band(() => .24, () => .31, 1, CREAM, .012); band(() => .31, S => S - .62, 4, HULL); band(S => S - .62, S => S - .54, 1, GOLD, .03, 0, {}); band(S => S - .54, S => S, 1, CREAM, .015); band(S => S - .6, S => S, 1, hexk(CREAM, .7), -.09, 1);
    const rail = []; for (let i = 0; i <= nu; i++) { const u = ease(i / nu); rail.push(skin(u, sheer(u) + .03, s, -.03)); } G.loft(rail, .085, TEAK, { seg: 6, ...W }); const rub = []; for (let i = 1; i < nu; i++) { const u = ease(i / nu); rub.push(skin(u, 1.22 + (sheer(u) - 2.02) * .6, s, .02)); } G.loft(rub, .055, hexk(HULL, 1.5), { seg: 5 });
    for (const z of [3.0, 3.95, 4.85, -3.55, -4.5, -5.4]) { const y = .84 + (z > 0 ? (z - 2) * .05 : 0), u = uAt(z, y), a = skin(u, y, s), b = skin(u + .01, y, s), n = new V3(s * (b[2] - a[2]), 0, -s * (b[0] - a[0])).normalize(), q = (d, r, l, col, o) => G.tube([a[0] + n.x * d, y, a[2] + n.z * d], [a[0] + n.x * (d + l), y, a[2] + n.z * (d + l)], r, r, col, o); q(-.05, .25, .1, BRASS, { seg: 12 }); q(.04, .185, .025, 0xffffff, { g: PORT, ch: 1, seg: 12 }); }
    // anchor in the hawse and the name of the ship at the bow
    { const y = 1.5, z = 5.5, a = skin(uAt(z, y), y, s, .08); G.loft([[a[0], y + .35, z + .1], [a[0] - s * .02, y - .3, z]], .045, IRON, { seg: 5 }); G.loft([[a[0] - s * .08, y - .1, z + .3], [a[0], y - .33, z], [a[0] + s * .06, y - .12, z - .32]], .05, IRON, { seg: 5 }); }
  }
  // decks
  for (let i = 0; i < nu; i++) { const a = ease(i / nu), b = ease((i + 1) / nu), y0 = sheer(a) - .5, y1 = sheer(b) - .5, p = skin(a, y0, 1, -.05), q = skin(b, y1, 1, -.05); G.col(i % 2 ? DECK : hexk(DECK, .92), W); if (q[2] - p[2] > .001) G.poly([new V3(-p[0], y0, p[2]), new V3(p[0], y0, p[2]), new V3(q[0], y1, q[2]), new V3(-q[0], y1, q[2])], { x: 0, y: -9, z: p[2] }); }
  G.loft([[0, -.5, 6.5], [0, .8, 6.86], [0, 2.4, 7.3], [0, 3.06, 7.42]], [.08, .08, .09, .06], hexk(CREAM, .9), { seg: 6 }); G.loft([[0, 3.0, 7.0], [0, 3.3, 7.9], [0, 3.62, 8.9]], [.12, .1, .05], TEAK, { seg: 7, ...W }); G.ball(.1, 0, 3.63, 8.92, GOLD);
  G.bx(.16, 1.2, .7, 0, .1, -5.75, BOOT, { b: .04 }); for (const z of [5.2, -5.9]) for (const s of [1, -1]) { const y = sheer(z / 7) - .5; for (const e of [-.16, .16]) G.cy('y', .08, .42, s * .75, y + .21, z + e, IRON, { seg: 7, r1: .1 }); } // rudder, bitts
  G.cy('x', .22, .9, 0, 2.5, 5.75, IRON, { seg: 10 }); for (const s of [1, -1]) { G.cy('x', .3, .08, s * .4, 2.5, 5.75, STEEL, { seg: 10 }); G.bx(.08, .55, .4, s * .52, 2.3, 5.75, 0x4a3a2c, { b: .02 }); } G.ext('y', [[-.55, -.5], [.55, -.5], [.55, .5], [-.55, .5]], .3, 0, 2.0, 4.55, TEAK, { in: .9, ...W });
}
// ============================================================ paddle boxes
function paddles(G) {
  const arc = (r, a0, a1, n, y = WY) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n) * PI; return [cos(a) * r, y + sin(a) * r]; });
  for (const s of [1, -1]) {
    G.on(0); const x0 = 1.95, x1 = 3.35, X = s * (x1 + .005), box = [...arc(1.84, .0, 1, 16), [-1.84, .74], [1.84, .74]]; G.ext('x', box, x1 - x0, s * (x0 + x1) / 2, 0, 0, WHITE, { c2: CREAM, ...P });
    const rim = (r, th, d, col, n = 16) => { for (let i = 0; i < n; i++) { const a = i / n * PI, b = (i + 1) / n * PI; G.ext('x', [[cos(a) * r, WY + sin(a) * r], [cos(b) * r, WY + sin(b) * r], [cos(b) * (r - th), WY + sin(b) * (r - th)], [cos(a) * (r - th), WY + sin(a) * (r - th)]], d, X, 0, 0, col); } }; rim(1.9, .13, .12, GOLD); rim(.62, .09, .1, GOLD, 10);
    for (let i = 0; i < 11; i++) { const a = (i + .5) / 11 * PI, w = .062; G.ext('x', [[cos(a - w * 1.35) * .72, WY + sin(a - w * 1.35) * .72], [cos(a - w) * 1.62, WY + sin(a - w) * 1.62], [cos(a + w) * 1.62, WY + sin(a + w) * 1.62], [cos(a + w * 1.35) * .72, WY + sin(a + w * 1.35) * .72]], .03, X, 0, 0, i % 2 ? 0x1a1c20 : 0x24211f); } // rays of the rising sun, open for the spray
    G.ext('x', [...arc(.52, 0, 1, 10)], .08, X, 0, 0, 0xffffff, { g: [1.5, .8, .28], ch: 1 }); G.bx(.1, .54, 3.3, X, .93, 0, HULL, { b: .03, ...P }); G.bx(.13, .05, 3.4, X, 1.21, 0, GOLD, { b: 0 }); G.bx(.13, .05, 3.4, X, .66, 0, GOLD, { b: 0 }); G.text('AURORA', s > 0 ? '+x' : '-x', X + s * .055, .94, 0, .064, 0xd0a858);
    // sponson: the deck runs out beside the wheel
    for (const e of [1, -1]) { const o = [[1.95, e * 1.8], [3.3, e * 1.8], [3.22, e * 2.5], [1.95, e * 4.0]].map(q => [s * q[0], q[1]]); G.ext('y', o, .16, 0, 1.46, 0, DECK, { c2: CREAM, ...W }); for (const [x, z] of [[2.9, 1.95], [2.4, 2.9]]) G.tube([s * x, 1.4, e * z], [s * 1.9, .55, e * z], .06, .05, IRON); const R = [[3.24, 1.86], [3.16, 2.5], [2.5, 3.22]]; if (e < 0) G.loft(R.map(q => [s * q[0], 2.3, e * q[1]]), .045, TEAK, { seg: 5 }); for (const q of e < 0 ? R : R.slice(2)) G.cy('y', .035, .8, s * q[0], 1.92, e * q[1], WHITE, { seg: 5 }); }
    G.on(s > 0 ? B.WL : B.WR); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; G.bx(1.1, .42, .06, s * 2.62, WY + cos(a) * 1.4, sin(a) * 1.4, BOOT, { r: [a], b: .01 }); G.tube([s * 3.1, WY, 0], [s * 3.1, WY + cos(a) * 1.5, sin(a) * 1.5], .05, .04, IRON, { seg: 4 }); }
  }
}
// ============================================================ houses, funnel, masts, people
const figure = (G, x, y, z, r, coat, hat, k = 1) => { // a passenger at the rail; r = turned about y
  coat = hexk(coat, 1.45); const c = cos(r), s = sin(r), q = (a, b, d) => [x + (a * c + d * s) * k, y + b * k, z + (d * c - a * s) * k]; G.loft([q(0, 0, 0), q(0, .75, 0), q(0, 1.25, 0), q(0, 1.72, 0), q(0, 1.86, 0)], (hat === 1 ? [.34, .26, .17, .21, .09] : [.2, .22, .2, .23, .1]).map(v => v * k), coat, { seg: 8, ...C }); G.ball(.145 * k, ...q(0, 2.03, .02), SKIN, { s: [.9, 1.15, 1] }); for (const e of [1, -1]) G.loft([q(e * .24, 1.68, 0), q(e * .3, 1.35, .12), q(e * .16, 1.28, .38)], [.085 * k, .08 * k, .06 * k], hexk(coat, .85), { seg: 5, ...C });
  if (hat === 1) { G.cy('y', .27 * k, .04, ...q(0, 2.13, .02), 0x5a2f38, { seg: 10 }); G.ball(.15 * k, ...q(0, 2.15, 0), 0x5a2f38, { s: [1, .7, 1] }); } else if (hat === 2) { G.cy('y', .22 * k, .03, ...q(0, 2.12, .02), 0x232226, { seg: 10 }); G.tube(q(0, 2.12, .02), q(0, 2.42, .02), .14 * k, .155 * k, 0x232226, { seg: 10 }); } else { G.ball(.155 * k, ...q(0, 2.08, -.01), 0x39322c, { s: [1, .9, 1.05] }); G.bx(.2 * k, .03, .14 * k, ...q(0, 2.1, .15), 0x232226, { b: 0 }); }
};
function upper(G) {
  G.on(0); const z0 = -4.7, z1 = 3.4; G.bx(HOUSE * 2, Y2 - Y1, z1 - z0, 0, (Y1 + Y2) / 2, (z0 + z1) / 2, WHITE, { b: .05, ...P }); // saloon
  for (const s of [1, -1]) { G.bx(.06, .7, z1 - z0 - .1, s * HOUSE, Y1 + .4, (z0 + z1) / 2, TEAK, { b: .01, ...W }); const who = s > 0 ? [2, 1, 0, 3, 5, 1, 2, 0, 1] : [1, 0, 2, 3, 1, 5, 0, 2, 1]; for (let i = 0; i < 9; i++) { const z = z0 + .5 + i * (z1 - z0 - 1) / 8; glass(G, s, HOUSE + .02, 3.02, z, .62, .98, who[i]); for (const e of [-1, 1]) { G.bx(.06, 1.1, .06, s * (HOUSE + .03), 3.02, z + e * .34, TEAK, { b: 0 }); G.bx(.06, .06, .74, s * (HOUSE + .03), 3.02 + e * .52, z, TEAK, { b: 0 }); } } }
  for (const x of [-.75, .75]) { G.bx(.66, .95, .02, x, 3.0, z1 + .02, 0xffffff, { g: [1.35, .7, .25], ch: 1, b: 0 }); for (const e of [-1, 1]) { G.bx(.06, 1.08, .05, x + e * .36, 3.0, z1 + .03, TEAK, { b: 0 }); G.bx(.78, .06, .05, x, 3.0 + e * .5, z1 + .03, TEAK, { b: 0 }); } } G.bx(.6, 1.7, .04, 0, 2.45, z1 + .02, TEAK, { b: .02, ...W });
  // promenade deck: wide between the paddle boxes, round at the ends
  const D = [[-1.2, 4.35], [-1.95, 3.7], [-2.02, 1.7], [-2.9, 1.3], [-2.9, -1.3], [-2.02, -1.7], [-1.95, -5.0], [-1.2, -5.7], [1.2, -5.7], [1.95, -5.0], [2.02, -1.7], [2.9, -1.3], [2.9, 1.3], [2.02, 1.7], [1.95, 3.7], [1.2, 4.35]], hullOf = (a, b) => D.filter(q => q[1] <= b && q[1] >= a);
  for (const [a, b] of [[1.7, 9], [-9, -1.7]]) G.ext('y', hullOf(a, b), .17, 0, Y2 + .06, 0, DECK, { c2: CREAM, ...W }); G.ext('y', [[-2.02, 1.7], [-2.9, 1.3], [-2.9, -1.3], [-2.02, -1.7], [2.02, -1.7], [2.9, -1.3], [2.9, 1.3], [2.02, 1.7]], .17, 0, Y2 + .06, 0, DECK, { c2: CREAM, ...W });
  const top = Y2 + .15; for (let i = 0; i < D.length; i++) { const a = D[i], b = D[(i + 1) % D.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = max(1, Math.round(l / .85)), k = .95; for (const [h, r, col] of [[.92, .05, TEAK], [.5, .025, WHITE]]) G.tube([a[0] * k, top + h, a[1] * .98], [b[0] * k, top + h, b[1] * .98], r, r, col, { seg: 5 }); for (let j = 0; j < n; j++) G.cy('y', .032, .92, lerp(a[0], b[0], j / n) * k, top + .46, lerp(a[1], b[1], j / n) * .98, WHITE, { seg: 4 }); }
  for (const s of [1, -1]) for (const z of [4.0, -5.3]) G.cy('y', .07, 2.4, s * 1.3, Y1 + 1.2, z, WHITE, { seg: 6 });
  // wheelhouse with a helmsman
  const wy = top, wz = 2.45; G.bx(2.0, 2.1, 1.7, 0, wy + 1.05, wz, TEAK, { b: .05, ...W }); for (const s of [1, -1]) { glass(G, s, 1.015, wy + 1.45, wz, 1.2, .82, s > 0 ? 0 : 2); G.bx(.06, .07, 1.4, s * 1.03, wy + 1.02, wz, hexk(TEAK, 1.3), { b: 0 }); G.bx(.05, .82, .06, s * 1.03, wy + 1.45, wz - .2, TEAK, { b: 0 }); } G.bx(1.7, .82, .02, 0, wy + 1.45, wz + .86, 0xffffff, { g: [1.7, .92, .34], ch: 1, b: 0 }); for (const x of [-.86, -.3, .3, .86]) G.bx(.07, .86, .05, x, wy + 1.45, wz + .87, TEAK, { b: 0 });
  { const z = wz + .88, y = wy + 1.04, D0 = 0x0c0a0b; G.ext('z', [[-.24, 0], [.24, 0], [.2, .3], [-.2, .3]], .012, 0, y, z, D0); G.ext('z', [0, 1, 2, 3, 4, 5, 6, 7].map(i => [cos(i * PI / 4) * .11, .44 + sin(i * PI / 4) * .13]), .012, 0, y, z, D0); G.bx(.3, .06, .012, 0, y + .55, z, D0, { b: 0 }); }
  G.ext('y', [[-1.2, -1.1], [1.2, -1.1], [1.2, .95], [.8, 1.2], [-.8, 1.2], [-1.2, .95]], .14, 0, wy + 2.17, wz, CREAM, { in: .95, ...P }); G.cy('y', .2, .22, 0, wy + 2.35, wz + .2, IRON, { seg: 10 }); G.cy('z', .3, .42, 0, wy + 2.62, wz + .3, BRASS, { seg: 12 }); G.cy('z', .24, .03, 0, wy + 2.62, wz + .53, 0xffffff, { g: WHT, ch: 2, seg: 12 }); // searchlight
  // funnel, raked, with guys, steam pipe and whistle
  const F = h => [0, top + h, -.55 - h * .075]; G.tube(F(0), F(.3), .86, .74, IRON, { seg: 16 }); G.tube(F(.25), F(4.1), .6, .56, BUFF, { seg: 18, ...P }); for (const h of [1.5, 2.75]) G.tube(F(h), F(h + .09), .625, .62, hexk(BUFF, .55), { seg: 18 }); G.tube(F(4.1), F(5.1), .57, .55, BLACK, { seg: 18, cap: 0x050505 }); G.tube(F(5.02), F(5.2), .62, .64, hexk(BLACK, 1.5), { seg: 18, cap: 0x050505 }); G.tube(F(3.3), F(3.72), .605, .6, BOOT, { seg: 18 });
  G.tube([0, top + .1, .3], [0, top + 4.3, .02], .08, .07, BRASS, { seg: 7 }); G.cy('y', .12, .26, 0, top + 4.4, .02, BRASS, { seg: 8 }); for (const s of [1, -1]) for (const z of [.95, -2.2]) G.tube([s * .5, top + 3.6, -.8], [s * 1.85, top + .1, z], .018, .018, STEEL, { seg: 3 });
  for (const s of [1, -1]) for (const z of [.95, -1.9]) { G.cy('y', .16, 1.0, s * 1.25, top + .5, z, CREAM, { seg: 9 }); G.loft([[s * 1.25, top + .9, z], [s * 1.25, top + 1.25, z + .02], [s * 1.25, top + 1.4, z + .22]], [.17, .24, .32], CREAM, { seg: 10 }); G.cy('z', .26, .03, s * 1.25, top + 1.43, z + .27, BOOT, { seg: 10 }); }
  // engine skylight, benches, lifeboats under canvas
  G.ext('x', [[-.8, 0], [.8, 0], [.8, .35], [-.8, .35]], 1.3, 0, top, -2.6, TEAK, W); G.ext('z', [[-.7, .35], [.7, .35], [0, .75]], 1.66, 0, top, -2.6, TEAK, W); for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const z = -3.12 + i * .52; G.ext('z', [[s * .62, .41], [s * .1, .71], [s * .1, .73], [s * .62, .43]], .4, 0, top, z, 0xffffff, { g: [1.5, .78, .26], ch: 1 }); }
  for (const s of [1, -1]) { const x = s * 1.45, z = -4.0, y = top + .75; G.loft([[x, y + .12, z - 1.3], [x, y, z - .9], [x, y - .04, z], [x, y, z + .9], [x, y + .14, z + 1.35]], [.05, .3, .38, .3, .04], CREAM, { seg: 10, ...P }); G.loft([[x, y + .24, z - 1.2], [x, y + .3, z - .6], [x, y + .33, z], [x, y + .3, z + .6], [x, y + .26, z + 1.25]], [.04, .27, .32, .27, .04], CANVAS, { seg: 8, ...C }); for (const e of [-.95, .95]) { G.loft([[s * 1.72, top, z + e], [s * 1.78, y + .7, z + e], [s * 1.6, y + 1.0, z + e], [x, y + .9, z + e]], .05, WHITE, { seg: 5 }); G.tube([x, y + .9, z + e], [x, y + .25, z + e], .02, .02, ROPE, { seg: 3 }); } }
  // masts, stays, bulbs all along them, side lights
  const FM = [0, 10.6, 4.75], AM = [0, 9.4, -5.6]; G.tube([0, 2, 4.95], FM, .14, .06, BUFF, { seg: 8, ...W }); G.tube([0, 1.8, -5.3], AM, .13, .05, BUFF, { seg: 8, ...W }); for (const q of [FM, AM]) G.ball(.1, ...q, GOLD); G.tube([-1.5, 8.7, 4.8], [1.5, 8.7, 4.8], .05, .05, BUFF, { seg: 5 }); G.tube([0, 3.4, 4.75], [0, 6.0, 2.4 + 3.9], .06, .04, BUFF, { seg: 5 });
  const str = (a, b, sag, n) => { const q = []; for (let i = 0; i <= 8; i++) { const v = i / 8; q.push([lerp(a[0], b[0], v), lerp(a[1], b[1], v) - sag * 4 * v * (1 - v), lerp(a[2], b[2], v)]); } G.loft(q, .02, 0x3a352e, { seg: 3 }); for (let i = 1; i < n; i++) { const v = i / n; G.ball(.085, lerp(a[0], b[0], v), lerp(a[1], b[1], v) - sag * 4 * v * (1 - v) - .1, lerp(a[2], b[2], v), 0xffffff, { g: BULB, ws: 6, hs: 4 }); } };
  str([0, 3.6, 8.8], FM, .35, 9); str(FM, AM, .9, 13); str(AM, [0, 2.5, -7.2], .3, 8); for (const s of [1, -1]) { for (const z of [4.1, 3.5]) G.tube([0, 9.2, 4.78], [s * 1.75, z < 4 ? top : 2.4, z], .018, .018, 0x3a352e, { seg: 3 }); G.tube([0, 8.6, -5.58], [s * 1.75, top, -4.9], .018, .018, 0x3a352e, { seg: 3 }); G.bx(.1, .4, .6, s * 1.22, wy + 1.95, wz - .5, s > 0 ? BOOT : 0x24483a, { b: .02 }); G.cy('x', .12, .06, s * 1.3, wy + 1.95, wz - .4, 0xffffff, { g: s > 0 ? RED : GREEN, seg: 8 }); }
  G.bx(.3, .36, .3, 0, 7.6, 5.05, IRON, { b: .03 }); G.cy('z', .13, .05, 0, 7.6, 5.22, 0xffffff, { g: WHT, seg: 10 }); for (const s of [1, -1]) for (const z of [3.75, -5.1]) { G.bx(.14, .2, .14, s * 1.7, 3.62, z, 0xffffff, { g: BULB, b: .02 }); G.bx(.2, .05, .2, s * 1.7, 3.75, z, BRASS, { b: .01 }); }
  // everybody at the rail
  for (const s of [1, -1]) for (const [x, y, z, r, c, h, k] of [[2.5, top, .55, 1.4, 0x4a3c50, 1, 1], [2.5, top, -.25, 1.7, 0x2b3038, 2, 1], [1.6, top, -1.0 - .9, 1.3, 0x5a4630, 3, .98], [2.45, top, -.85, 1.2, 0x6a4a3a, 1, .7], [2.75, 1.54, -2.3, 1.5, 0x3a4a44, 3, 1]]) figure(G, s * x, y, z + (s < 0 ? .35 : 0), s * r, c, h, k); figure(G, .35, top, 3.95, .1, 0x2a3346, 3, 1.03);
}
function model() {
  const G = new Build(), M = { w: [] }; hull(G); paddles(G); upper(G); person(G, M, { x: .45, y: 3.05, z: 6.35, s: .84, stand: .72, coat: 0x37475a, legs: 0x2b2a2c, hat: 'cap', hatc: 0x2a2c30, beard: 1, scarf: 0x7a3a30 }); M.geo0 = 1;
  // ensign: two pieces that flutter one after the other
  G.on(0).tube([0, 2.2, -7.05], [0, 5.4, -7.55], .055, .035, BUFF, { seg: 6 }); const flag = (b, a, c) => { G.on(b); for (let i = 0; i < 3; i++) G.bx(.03, .4, abs(c - a) + .02, 0, 4.85 - i * .4, -7.45 - (a + c) / 2 + i * .06, [BOOT, WHITE, BOOT][i], { b: 0, ...C }); }; flag(B.F1, 0, .75); flag(B.F2, .75, 1.5); M.geo = G.build(); return M;
}
/** bollards (still), hawsers (tightened) and gangway (pushed out) on the quay side; symmetrical in z */
function moor() {
  const G = new Build(), x = QUAY + .5, y = .78; for (const e of [1, -1]) { G.on(LB.FIX); G.cy('y', .3, .06, x, y + .02, e * 6.2, IRON, { seg: 10 }); G.cy('y', .17, .44, x, y + .22, e * 6.2, IRON, { seg: 10, r1: .15 }); G.ball(.23, x, y + .46, e * 6.2, hexk(IRON, 1.25), { s: [1, .55, 1] }); G.on(LB.ROPE); const a = [1.35, 1.95, e * 5.4], n = 9, q = []; for (let i = 0; i <= n; i++) { const v = i / n; q.push([lerp(a[0], x, v), lerp(a[1], y + .22, v) - .45 * 4 * v * (1 - v) * (1 - v * .3), lerp(a[2], e * 6.2, v)]); } G.loft(q, .055, ROPE, { seg: 5, ...C }); for (const h of [.12, .22]) G.cy('y', .21, .09, x, y + h, e * 6.2, ROPE, { seg: 10, ...C }); }
  G.on(LB.GANG); const g = .42, a = [2.5, 1.62], b = [QUAY + 1.15, y + .06], z = 2.35, P0 = v => [lerp(a[0], b[0], v), lerp(a[1], b[1], v)], m = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.hypot(b[0] - a[0], b[1] - a[1]); G.bx(L, .09, g * 2, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, TEAK, { r: [0, 0, m], b: .02, ...W }); for (let i = 1; i < 7; i++) { const p = P0(i / 7); G.bx(.05, .05, g * 2, p[0], p[1] + .06, z, hexk(TEAK, 1.5), { b: 0 }); } for (const e of [1, -1]) { for (const v of [.12, .5, .92]) { const p = P0(v); G.cy('y', .032, .8, p[0], p[1] + .4, z + e * g, WHITE, { seg: 5 }); } const p = P0(.08), q = P0(.95); G.tube([p[0], p[1] + .8, z + e * g], [q[0], q[1] + .8, z + e * g], .035, .035, ROPE, { seg: 5 }); }
  return G.build();
}
// ============================================================ foam
/** a flat sheet round the hull and astern; aQ = (distance from the stem, distance from the hull, side) */
function foamGeo() {
  const g = new THREE.BufferGeometry(), p = [], q = [], id = [], n = 52, m = 12; for (const s of [1, -1]) { const o = p.length / 3; for (let i = 0; i <= n; i++) { const d = (i / n) ** 1.25 * 27, z = 6.75 - d, u = clamp(z / tip(z, 0), -1, 1), h = z > 6.5 || z < -5.9 ? 0 : half(u, 0) - .06; for (let j = 0; j <= m; j++) { const w = (j / m) ** 1.3 * (1.0 + min(7, d * .62)); p.push(s * (h + w), 0, z); q.push(d, w, h); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = o + i * (m + 1) + j, b = a + m + 1; s > 0 ? id.push(a, a + 1, b, a + 1, b + 1, b) : id.push(a, b, a + 1, a + 1, b, b + 1); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(id); return g;
}
function foamMat(u) {
  const m = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x7f8c95, roughness: .9 }), {}), base = m.onBeforeCompile, k0 = m.customProgramCacheKey; m.customProgramCacheKey = () => k0() + 'foam';
  m.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uSp = u.sp; sh.uniforms.uTm = u.tm; sh.uniforms.uPad = u.pad;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aQ; varying vec3 vQ; varying vec2 vWf; uniform float uSp;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vQ = aQ; vWf = (modelMatrix*vec4(position,1.)).xz; { float c = aQ.y-(.1+.32*aQ.x); transformed.y += uSp*.55*exp(-c*c*3.)*exp(-aQ.x*.28); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vQ; varying vec2 vWf; uniform float uSp, uTm; uniform vec2 uPad;
      float hh(vec2 p){ p = fract(p*vec2(.1031,.1130)); p += dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.); }
      float nn(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float d=vQ.x, w=vQ.y, X=w+vQ.z, c=(w-(.12+.32*d))/(.34+.05*d), tx=nn(vWf*1.9+uTm*.13)*.5+nn(vWf*4.3-uTm*.21)*.32+nn(vWf*9.1)*.18;
        float bow=exp(-c*c)*exp(-d*.085)*1.5+(1.-smoothstep(.1,.8,w))*exp(-d*.25)*1.2;
        float pw=(smoothstep(5.6,7.2,d)*exp(-max(0.,d-7.)*.11)+.7*smoothstep(3.6,4.6,d)*(1.-smoothstep(5.4,6.2,d)))*exp(-pow((X-2.6)/(.75+.05*max(0.,d-7.)),2.)); float side=step(0.,X)*1.;
        float wake=smoothstep(12.2,13.6,d)*exp(-max(0.,d-13.)*.1)*exp(-pow(X/(1.3+.1*(d-12.)),2.))*.8;
        float lap=(1.-smoothstep(.0,.34,w))*(.44+.1*sin(uTm*1.3+d*1.1))*step(d,13.2);
        float D=uSp*.85*max(bow,wake)+uPad.x*pw+lap; if (tx < .80-D*.66) discard; diffuseColor.rgb*=.55+.6*smoothstep(.80-D*.66,1.0-D*.5,tx); }`);
  }; return m;
}

// ============================================================ the arrival
export function createShip(scene) {
  let parts = null, level = null, vis = false, moored = 0, wheel = [0, 0], sp = 0; const u = { glow: { value: new V3(1, 1, 1) }, lan: { value: new THREE.Vector4(0, 0, 0, 0) }, dirt: { value: .16 } }, fu = { sp: { value: 0 }, tm: { value: 0 }, pad: { value: new THREE.Vector2() } };
  const lamp = (id, o) => ({ id: 'ship_' + id, kind: 'lantern', x: 0, y: 0, z: 0, color: 0xffb060, intensity: 18, range: 10, flicker: .03, seed: id.length * 5, shadow: false, on: 1, level: 1, lx: 0, ly: 2, lz: 0, ...o });
  const beam = lamp('beam', { ly: 6.75, lz: 3.1, color: 0xffe2b0, intensity: 6, range: 7, dir: new V3(), angle: .3, penumbra: .6, reach: 30, beamI: 300 }), all = [beam, lamp('fore', { lx: 3.0, ly: 3.4, lz: 4.0, intensity: 15, range: 11 }), lamp('aft', { lx: 3.4, ly: 3.4, lz: -4.2, intensity: 15, range: 11 }), lamp('prom', { lx: .9, ly: 6.4, lz: .9, intensity: 10, range: 8 }), lamp('bow', { lx: .6, ly: 5.4, lz: 6.9, intensity: 7, range: 8 })];
  const em = (kind, lx, ly, lz) => ({ x: 0, y: 0, z: 0, kind, k: 0, vx: 0, vz: 0, lx, ly, lz }), fun = em('funnel', 0, Y2 + 5.4, -.95), whistle = em('steam', 0, Y2 + 4.7, .02), ems = [fun, whistle], FP = [0, 4.4, -7.45], FQ = [0, 4.4, -8.2], WPp = [0, WY, 0];
  function make() { const M = model(), mat = vehicleMat(u, 1.6, .4), s = makeSkinned(M.geo, mat, B.N, 11, 4.4, 0), l = makeSkinned(moor(), mat, LB.N, 8, 1, 0), f = new THREE.Mesh(foamGeo(), foamMat(fu)); s.m.rotation.order = 'YXZ'; f.receiveShadow = true; f.frustumCulled = false; scene.add(s.m, l.m, f); parts = { s, l, f, M }; piv(l.B[0], null, WPp, 0); }
  function show(v) { vis = v; if (parts) { parts.s.m.visible = v; parts.f.visible = v; if (!v) parts.l.m.visible = false; } }
  function hide() { show(false); moored = sp = 0; for (const q of ems) q.k = 0; }
  /** o: x y z amidships on the water, rot, v speed through the water, turn (yaw speed), t, dt, side (1: quay on the left), berth 0..1 made fast */
  function place(o, lamps) {
    if (!parts) make(); if (!vis) { show(true); } const { x, y, z, rot, t, dt = 0, v = 0, turn = 0, side = 1, berth = 0, search = 1 } = o, m = parts.s.m, S = parts.s, s = sin(rot), c = cos(rot); sp = dt > 0 ? damp(sp, clamp(v / 4, 0, 1), 3, dt) : clamp(v / 4, 0, 1); const calm = 1 - .5 * moored;
    m.position.set(x, y + .05 * sin(t * .9) * calm, z); m.rotation.set(.006 * sin(t * .7 + 1) - sp * .012, rot, (.014 * sin(t * .8) - turn * .05) * calm); m.updateMatrix(); parts.f.position.set(x, y + .03, z); parts.f.rotation.y = rot;
    const wl = v * .8 - turn * 5 * side, wr = v * .8 + turn * 5 * side; wheel[0] += wl / WR * dt; wheel[1] += wr / WR * dt; fu.sp.value = sp; fu.tm.value = t; fu.pad.value.x = clamp((abs(wl) + abs(wr)) / 5, 0, 1); piv(S.B[0], null, WPp, 0); piv(S.B[B.WL], null, WPp, wheel[0]); piv(S.B[B.WR], null, WPp, wheel[1]);
    const w = 1.25 + .3 * sin(t * .5); piv(S.B[B.F1], null, FP, 0, .5 * side + .35 * sin(t * 2.3), .06 * sin(t * 3.1)); piv(S.B[B.F2], S.B[B.F1], FQ, 0, .5 * sin(t * 2.3 - 1.1) * w, 0);
    // the hand on the forecastle waves his cap until the lines are fast
    const M = parts.M, q = 1 - moored * .75; piv(S.B[B.DT], null, M.seat, .04, side * .5 + .1 * sin(t * .9), .05 * sin(t * 2.6) * q); piv(S.B[B.DH], S.B[B.DT], M.neck, -.04, side * .3, 0); piv(S.B[B.AL], S.B[B.DT], M.shL, side > 0 ? -2.5 * q : -.3, 0, side > 0 ? (.35 + .35 * sin(t * 5.2)) * q : .1); piv(S.B[B.AR], S.B[B.DT], M.shR, side > 0 ? -.3 : -2.5 * q, 0, side > 0 ? -.1 : -(.35 + .35 * sin(t * 5.2)) * q);
    // moored: hawsers tighten, the gangway slides out
    moored = berth; const L = parts.l; L.m.visible = berth >= 0; L.m.position.set(o.qx ?? x, y, o.qz ?? z); L.m.rotation.y = (o.qrot ?? rot) + (side < 0 ? PI : 0); const rk = smooth(.0, .4, berth), gk = smooth(.35, 1, berth); L.B[1].makeScale(rk || 1e-4, rk || 1e-4, rk || 1e-4); L.B[2].makeTranslation(-(1 - gk) * 2.3, (1 - gk) * .25 + .03 * sin(t * .9) * gk, side < 0 ? -4.7 : 0); if (gk < .02) L.B[2].makeScale(1e-4, 1e-4, 1e-4);
    for (const q of all) { const lx = q.lx * side; q.x = x + lx * c + q.lz * s; q.y = y + q.ly; q.z = z - lx * s + q.lz * c; lamps.push(q); } const a = rot + side * (.05 + .22 * sin(t * .55)); beam.dir.set(sin(a) * .96, -.27, cos(a) * .96).normalize(); beam.on = search; u.glow.value.z = .25 + .75 * search;
    for (const q of ems) { q.x = x + q.lz * s; q.y = y + q.ly; q.z = z + q.lz * c; q.vx = s * v; q.vz = c * v; } fun.k = .3 + .7 * sp; whistle.k = o.blow || 0;
  }
  const pos = { x: 0, y: 0, z: 0, rot: 0, v: 0, turn: 0, side: 1, t: 0, dt: 0, berth: 0, search: 1, blow: 0, qx: 0, qz: 0, qrot: 0 }; let was = 0, rest = 0;
  /** where she lies along the quay: the gangway and the bollards keep clear of whatever stands there */
  function berthAt(L) {
    const T = L.finale.ship, N = L.axis !== 'W', q = T.x1 + 1.3, zc = (T.z0 + T.z1) / 2; let best = 1e9; rest = zc;
    for (let i = 0; i < 13; i++) { const d = (i & 1 ? 1 : -1) * ((i + 1) >> 1) * .3, z = zc + d; let c = abs(d) * .2; for (const p of L.props) for (const b of p.boxes || []) { const a0 = N ? b.x0 : b.z0, a1 = N ? b.x1 : b.z1, b0 = N ? b.z0 : b.x0, b1 = N ? b.z1 : b.x1; if (a0 > q + 1.5 || a1 < q) continue; const over = (m, r) => max(0, min(m + r, b1) - max(m - r, b0)); c += 8 * over(z + 2.35, .75) + 3 * over(z + 6.2, .4) + 3 * over(z - 6.2, .4); } if (c < best) { best = c; rest = z; } }
  }
  return {
    emitters: ems, hide, place, length: LEN, enter(L) { level = L; hide(); berthAt(L); if (!parts) { make(); hide(); } },
    update(dt, t, sim, lamps) {
      const F = level.finale, T = F.ship; if (F.state === 'idle' || !T) { if (vis) hide(); return; }
      // out of the dark across the open water toward the quay; the last metres she swings round on her paddles and comes alongside
      const N = level.axis !== 'W', done = F.state === 'done', e = done ? 1 : min(1, F.k / .86), D = 30, r = D * (1 - e) ** 2.1, a = 1.25 * smooth(0, 11, r), X = T.x1 + 1.3 - QUAY, Z = rest, sx = X - r, sz = Z - .9 * smooth(0, 12, r); pos.v = e < 1 ? D * 2.1 * (1 - e) ** 1.1 / (.86 * F.dur) * max(.25, sin(a)) : 0; pos.turn = dt > 0 && was ? clamp((a - was) / dt, -.6, .6) : 0; was = a || 1e-6;
      pos.x = N ? sx : sz; pos.z = N ? sz : sx; pos.qx = N ? X : Z; pos.qz = N ? Z : X; pos.y = -.75; pos.rot = N ? a : PI / 2 - a; if (!N) pos.turn *= -1; pos.side = N ? 1 : -1; pos.qrot = N ? 0 : PI / 2; pos.t = t; pos.dt = dt; pos.berth = done ? 1 : clamp((F.k - .86) / .14, 0, 1); pos.search = 1 - pos.berth; pos.blow = done ? 0 : smooth(.3, .36, F.k) * smooth(.52, .46, F.k);
      place(pos, lamps);
    },
  };
}
