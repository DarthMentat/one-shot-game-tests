// Models of gear.js, built with gear_kit.js: lamp fixtures (drawn at their place in the city), risers, and the small parts that live in one batch (ITEMS, around their own origin).
import { RNG, TAU, LAMPS } from './shared.js';
import { C, mix, mul, st, push, pop, at, em, scl, edge, box, lathe, cyl, tube, hose, beam, disc, vtx, quad } from './gear_kit.js';

const PI = Math.PI, H = PI / 2, Q = PI / 4, cos = Math.cos, sin = Math.sin;
export let P = null;
export const setPalette = def => {
  const metal = C(def.metal), wood = C(def.wood), stone = C(def.stone), t = (hex, k = .3) => mix(C(hex), metal, k), w = (hex, k = .45) => mix(C(hex), wood, k), fine = ['gardens', 'market', 'observatory', 'railway'].includes(def.theme);
  P = {
    def, theme: def.theme, fine, iron: t(0x50605f), ironD: t(0x353f41), ironL: t(0x87938f), black: C(0x26292b), tin: t(0x868e8d, .15), brass: C(0xa08252), gilt: C(0xad9058), steel: C(0x8d9496), enamel: C(0x3f5450), white: C(0xc6c4b8), porcelain: C(0xb9bab4),
    wood: w(0x7d6750), woodD: w(0x4f3f31), woodL: w(0x9a8665), rope: C(0x94825f), canvas: C(0x948b78), stone, stoneL: mix(stone, C(0xaaa597), .4), stoneD: mul(stone, .55), dark: C(0x1b1d1f), ash: C(0x55524e), coal: C(0x1f1e1f), copper: C(0x99684a), red: C(0x7e4036),
  };
  P.post = { docks: P.iron, foundry: P.iron, oldtown: mix(P.iron, C(0x46504c), .4), market: mix(P.iron, C(0x35564b), .45), gardens: mix(P.iron, C(0x35594a), .5), railway: mix(P.iron, C(0x33504a), .4), observatory: mix(P.iron, C(0x3a4c60), .45) }[def.theme];
  return P;
};
/** glass under a lamp colour */
const glass = hex => mul(mix(C(hex), [1, .86, .66], .2), 1.15);
const hot = fn => { const h = st.head; st.head = 1; fn(); st.head = h; };
const ball = (r, x, y, z, col, seg = 7, o) => lathe([[0, -r], [r * .7, -r * .7], [r, 0], [r * .7, r * .7], [0, r]], seg, x, y, z, col, o);
const F = { flat: 1 };

// ------------------------------------------------------------------ lanterns. The origin is always the flame
/** glazed lantern with n sides: half width b at the foot (y0), t at the shoulder (y1), roof, iron chimney */
const lantern = (ch, lc, n, b, t, y0, y1, o = {}) => hot(() => {
  const k = 1 / cos(PI / n), ir = o.iron || P.post, hi = o.hi || mix(ir, P.ironL, .7), rb = o.rib || .052, rh = o.roof ?? .2, y2 = y1 + rh, c = t * .44, cr = t / .3;
  lathe([[0, y0 - .1], [b * k * .75, y0 - .1], [b * k * 1.22, y0 - .04], [b * k * 1.22, y0 + .015, hi], [0, y0 + .015]], n, 0, 0, 0, ir, F);
  em(ch, () => lathe([[b * k, y0], [t * k, y1]], n, 0, 0, 0, lc, F), o.kind || 0);
  if (o.opal) em(ch, () => lathe([[t * k * .99, y1 + .02], [c * k, y2]], n, 0, 0, 0, mul(lc, .3), F), 2); else lathe([[t * k * .99, y1 + .02], [c * k, y2]], n, 0, 0, 0, mul(ir, .9), F);
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU, ca = cos(a) * k, sa = sin(a) * k; beam([ca * b, y0, sa * b], [ca * t, y1, sa * t], rb, rb, ir, { c: 0 }); beam([ca * t, y1 + .02, sa * t], [ca * c, y2, sa * c], rb * .9, rb * .9, hi, { c: 0 }); }
  lathe([[t * k * .9, y1 - .025], [t * k * 1.12, y1 - .02], [t * k * 1.14, y1 + .04, hi], [t * k * .9, y1 + .048]], n, 0, 0, 0, ir, F);
  lathe([[c * k, y2 - .015], [c * k * 1.15, y2 + .01], [c * .8, y2 + .04], [c * .75, y2 + .11 * cr], [c * 1.2, y2 + .125 * cr], [c * 1.16, y2 + .165 * cr, hi], [c * .6, y2 + .22 * cr], [0, y2 + .25 * cr]], n > 4 ? n : 8, 0, 0, 0, ir);
  ball(.055 * Math.max(.75, cr), 0, y2 + .29 * cr, 0, o.gild || hi, 6); if (o.gild) for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU, r = t * k * 1.06; lathe([[.04, 0], [.03, .04], [0, .13]], 4, cos(a) * r, y1 + .04, sin(a) * r, o.gild); }
});
/** oil lantern hanging from its hook: tank, glass chimney in a wire guard, tin hood; hook at .42 * s */
const stormLantern = (ch, lc, s = 1, tin = P.tin) => hot(() => {
  const e = edge(tin); push(0, 0, 0, 0, 0, 0, s); lathe([[0, -.26], [.14, -.26], [.16, -.23], [.16, -.155, e], [.1, -.12], [.07, -.1], [0, -.1]], 10, 0, 0, 0, tin);
  em(ch, () => lathe([[.085, -.12], [.15, -.03], [.15, .07], [.1, .19]], 10, 0, 0, 0, lc), 1);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU, x = cos(a), z = sin(a); tube([[x * .14, -.17, z * .14], [x * .19, -.03, z * .19], [x * .19, .08, z * .19], [x * .12, .2, z * .12]], .018, 4, P.ironD); }
  lathe([[0, .19], [.155, .18], [.165, .205, e], [.1, .245], [.075, .26], [.075, .3], [.1, .305], [.095, .325, e], [0, .35]], 10, 0, 0, 0, tin); tube([[-.1, .26, 0], [-.08, .38, 0], [0, .43, 0], [.08, .38, 0], [.1, .26, 0]], .018, 4, P.ironD); pop();
});
/** scroll in the x-y plane */
const spiral = (x, y, r, a0, turns, dir, n = 11, end = .3) => { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + dir * t * turns * TAU, q = r * (1 - t * (1 - end)); o.push([x + cos(a) * q, y + sin(a) * q, 0]); } return o; };
const fluted = (r0, r1, y0, y1, n, col, hi) => { lathe([[r0, y0], [r1, y1]], n, 0, 0, 0, mul(col, .62), F); for (let i = 0; i < n; i++) { const a = i / n * TAU, c = cos(a), s = sin(a); beam([c * r0, y0, s * r0], [c * r1, y1, s * r1], .045, .034, i & 1 ? col : hi, { c: 0 }); } };

// ------------------------------------------------------------------ fixtures: ground at y 0, flame at (0, f, 0), local x = across the screen
const FIX = {
  gas(ch, lc, f, rg) { // fluted cast iron post, ladder bar, square lantern with a mantle
    const I = P.post, L = mix(I, P.ironL, .75), y1 = f - .62, fine = P.fine;
    lathe([[0, 0], [.27, 0], [.27, .14, L], [.22, .2], [.21, .56], [.24, .6], [.24, .67, L], [.16, .74], [.14, .9], [.18, .93], [.18, 1, L], [.12, 1.06]], 8, 0, 0, 0, I, F); for (let i = 0; i < 4; i++) at(sin(i * H + Q) * .2, .24, cos(i * H + Q) * .2, i * H + Q, 0, 0, () => box(.11, .28, .03, 0, 0, 0, L, { c: 0 }));
    fluted(.1, .072, 1.04, y1, 8, I, mix(I, L, .55)); lathe([[.1, 1.86], [.15, 1.9], [.15, 1.97, L], [.1, 2.02]], 8, 0, 0, 0, I);
    lathe([[.07, y1 - .12], [.13, y1 - .08], [.13, y1 - .03, L], [.075, y1], [.09, y1 + .08], [.17, y1 + .16], [.16, y1 + .2, L], [.05, y1 + .23]], 8, 0, 0, 0, I);
    const yl = y1 - .26; tube([[-.52, yl, 0], [.52, yl, 0]], .034, 5, I); for (const s of [-1, 1]) ball(.065, s * .53, yl, 0, L, 6);
    for (let i = 0; i < 4; i++) { const a = i * H + Q, c = cos(a), s = sin(a); tube([[c * .06, y1 + .14, s * .06], [c * .19, y1 + .17, s * .19], [c * .23, f - .3, s * .23]], .03, 4, I); }
    push(0, f, 0); if (fine) at(0, 0, 0, PI / 12, 0, 0, () => lantern(ch, lc, 6, .22, .34, -.27, .33, { roof: .2, gild: P.gilt })); else lantern(ch, lc, 4, .2, .31, -.27, .33, { roof: .27 }); pop();
  },
  oil(ch, lc, f, rg) { // leaning dock timber with an arm; the lantern hangs over the middle of the post's foot
    const s = rg.chance(.5) ? 1 : -1, W = P.wood, T = f + .78, X = y => -s * (.06 + .36 * Math.min(1, y / T) ** 1.15); st.rust = 0; scl(1, 1, 1, () => {
      const top = X(T) - s * .02; beam([X(0), 0, 0], [top, T + .1, 0], .23, .23, W, { c: .04 }); at(top, T + .1, 0, 0, 0, 0, () => box(.3, .07, .3, 0, 0, 0, P.woodD));
      for (const [a, b] of [[-1, 0], [1, 0], [0, 1]]) beam([X(.5) + a * .07, .62, b * .07], [X(0) * .6 + a * .2, .02, b * .2], .1, .1, P.woodD, { c: 0 });
      st.rust = .5; for (const y of [.8, 2.25]) at(X(y), y, 0, 0, 0, s * .1, () => box(.27, .09, .27, 0, 0, 0, P.ironD, { c: 0 })); st.rust = 0;
      const ya = f + .56; beam([X(ya) - s * .2, ya, 0], [s * .27, ya + .05, 0], .13, .15, W, { c: .025 }); beam([X(f - .1), f - .16, 0], [-s * .06, ya, 0], .085, .085, P.woodD, { c: 0 });
      for (let i = 0; i < 3; i++) { const y = 1.2 + i * .075, r = .165; tube(Array.from({ length: 9 }, (_, k) => [X(y) + cos(k / 8 * TAU) * r, y + .03 * (k / 8), sin(k / 8 * TAU) * r]), .036, 5, P.rope); } hose([[X(1.2) + .1, 1.2, .14], [X(1.1) + .15, .98, .19], [X(1) + .08, .82, .18]], .032, P.rope, 4, 3);
      st.rust = .3; tube([[0, ya + .02, 0], [0, f + .56, 0]], .03, 4, P.ironD); push(0, f, 0); stormLantern(ch, lc, 1.36); pop();
    });
  },
  industrial(ch, lc, f) { // riveted steel column, gussets, foot pegs, wide enamel reflector over a glass bowl
    const I = P.iron, L = P.ironL, y1 = f - .5, w = y => .36 - .15 * y / y1; box(.56, .1, .56, 0, 0, 0, P.stoneD, { c: .03 }); box(.5, .06, .5, 0, .1, 0, I, { c: 0 });
    box(w(0), y1 - .1, w(0), 0, .12, 0, mul(I, .8), { tx: w(y1) / w(0), tz: w(y1) / w(0), c: 0 }); for (const a of [-1, 1]) for (const b of [-1, 1]) beam([a * w(0) / 2, .14, b * w(0) / 2], [a * w(y1) / 2, y1, b * w(y1) / 2], .07, .07, L, { c: 0 });
    for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) at(x * .16, .14, z * .16, Math.atan2(x, z), 0, 0, () => { box(.045, .42, .13, -.1, 0, .02, L, { tz: .1, sz: -.06, c: 0 }); box(.045, .42, .13, .1, 0, .02, L, { tz: .1, sz: -.06, c: 0 }); });
    for (const [x, z, a] of [[0, 1, 0], [1, 0, H]]) for (let i = 0; i < 9; i++) { const q = (y1 - .4) / 9, y = .3 + i * q, o = w(y) / 2 - .012, u = w(y + q) / 2 - .012, d = (i & 1 ? 1 : -1) * .72; push(0, 0, 0, a); beam([-d * o, y, o], [d * u, y + q, u], .055, .02, mix(I, L, .5), { c: 0 }); pop(); } // lacing bars
    for (const y of [.95, 1.9, 2.85]) { box(w(y) + .07, .13, w(y) + .07, 0, y, 0, I, { c: .015 }); for (const [x, z] of [[0, 1], [1, 0]]) for (const k of [-1, 1]) { const q = w(y) / 2 + .04; box(.05, .05, .05, x * q + z * k * .08, y + .04, z * q + x * k * .08, L, { c: 0 }); } } // rivets
    for (let i = 0; i < 4; i++) { const y = 1.45 + i * .46, s = i & 1 ? 1 : -1; tube([[s * w(y) / 2, y, 0], [s * (w(y) / 2 + .17), y + .02, 0]], .026, 4, L); }
    tube([[-.42, y1 - .16, 0], [.42, y1 - .16, 0]], .034, 5, I); box(.3, .1, .3, 0, y1 - .02, 0, L, { c: .02 }); cyl(.1, .13, .16, 8, 0, y1 + .06, 0, I);
    push(0, f, 0); hot(() => {
      lathe([[0, -.3], [.13, -.3], [.19, -.26], [.19, -.2, L], [0, -.2]], 10, 0, 0, 0, I); em(ch, () => lathe([[.15, -.2], [.185, -.1], [.185, .16], [.14, .3]], 10, 0, 0, 0, lc), 0);
      for (let i = 0; i < 4; i++) { const a = i * H, c = cos(a), s = sin(a); tube([[c * .18, -.25, s * .18], [c * .24, -.05, s * .24], [c * .24, .3, s * .24], [c * .3, .46, s * .3]], .022, 4, P.ironD); }
      lathe([[.52, .4], [.3, .52], [.1, .58]], 16, 0, 0, 0, P.white, { inside: 1 }); em(ch, () => lathe([[.505, .392], [.545, .395], [.545, .44], [.52, .455]], 16, 0, 0, 0, mul(lc, .3)), 2);
    }); const E = P.enamel, e = edge(E); lathe([[.52, .45], [.3, .58], [.16, .67], [.14, .73, e], [.14, .84], [.17, .86], [.15, .9, e], [0, .93]], 16, 0, 0, 0, E, { ro: .55 }); ball(.06, 0, .96, 0, L, 6); pop();
  },
  garden(ch, lc, f) { // lyre: two big scrolls carry a six-sided lantern
    const I = P.post, L = mix(I, P.ironL, .7), G = P.gilt, y1 = f - 1.02; box(.52, .12, .52, 0, 0, 0, P.stone, { c: .03 }); lathe([[0, .12], [.24, .12], [.24, .2, L], [.17, .3], [.21, .5], [.2, .62], [.12, .72], [.12, .8], [.16, .83], [.15, .9, G], [.09, .96]], 8, 0, 0, 0, I);
    for (let i = 0; i < 4; i++) at(0, 0, 0, i * H + Q, 0, 0, () => hose([[.17, .7, 0], [.27, .62, 0], [.25, .42, 0], [.3, .24, 0], [.27, .15, 0]], .036, L, 4, 3));
    fluted(.085, .06, .94, y1 - .06, 7, I, mix(I, L, .5)); lathe([[.07, 1.72], [.12, 1.77], [.12, 1.84, G], [.07, 1.9]], 8, 0, 0, 0, I); lathe([[.06, y1 - .14], [.13, y1 - .06], [.14, y1 + .02, G], [.07, y1 + .08], [.08, y1 + .26], [.14, y1 + .32], [.05, y1 + .4]], 8, 0, 0, 0, I);
    for (const s of [-1, 1]) scl(s, 1, 1, () => { // main scroll, inner curl, leaf
      hose([[.05, y1 - .02, 0], [.3, y1 + .06, 0], [.5, y1 + .36, 0], [.52, y1 + .72, 0], [.43, f + .02, 0], [.4, f + .22, 0], [.5, f + .4, 0], [.63, f + .37, 0], [.64, f + .24, 0], [.56, f + .22, 0]], t => .05 - .016 * t, I, 6, 3);
      hose([...spiral(.3, y1 + .3, .15, PI * 1.55, 1.15, -1)], .03, L, 5, 2); ball(.05, .3, y1 + .3, 0, G, 6); ball(.055, .58, f + .28, 0, G, 6); lathe([[.02, 0], [.05, .06], [0, .2]], 5, .515, y1 + .66, 0, L);
    });
    beam([-.44, f - .32, 0], [.44, f - .32, 0], .05, .045, I, { c: 0 }); push(0, f, 0, PI / 12); lantern(ch, lc, 6, .17, .285, -.24, .28, { roof: .16, gild: G, rib: .046, opal: 1 }); pop();
  },
  arc(ch, lc, f, rg) { // tall mast with a crook, regulator drum and opal globe
    const I = P.post, L = mix(I, P.ironL, .7), G = P.fine ? P.gilt : L, s = rg.chance(.5) ? 1 : -1; lathe([[0, 0], [.27, 0], [.27, .16, L], [.21, .22], [.19, .8], [.23, .84], [.23, .92, L], [.13, 1.02], [.12, 1.3], [.16, 1.34], [.15, 1.42, G], [.09, 1.48]], 10, 0, 0, 0, I); at(0, 0, 0, Q, 0, 0, () => box(.17, .38, .05, 0, .32, .18, L, { c: .01 }));
    const T = f + 1.02; hose([[0, 1.4, 0], [0, 2.5, 0], [-s * .06, 3.2, 0], [-s * .34, 4.1, 0], [-s * .6, f - .1, 0], [-s * .62, f + .52, 0], [-s * .4, f + .95, 0], [-s * .08, T, 0], [s * .16, f + .88, 0], [s * .16, f + .74, 0], [s * .06, f + .72, 0]], t => .088 - .04 * t, I, 7, 4);
    for (const [y, x] of [[2.3, 0], [3.3, -s * .085], [4.35, -s * .43]]) lathe([[.08, -.05], [.12, -.03], [.12, .04, G], [.08, .06]], 8, x, y, 0, I); hose(spiral(-s * .33, f + .42, .24, s > 0 ? PI : 0, 1.2, -s), .026, L, 5, 2); tube([[-s * .47, 4.3, 0], [-s * .1, 4.36, 0]], .024, 4, I); // brace
    hose([[-s * .5, f - .3, .08], [-s * .36, f - .02, .14], [-s * .3, f + .5, .1], [0, f + .72, .04]], .018, P.dark, 4, 3);
    tube([[0, f + .82, 0], [0, f + .7, 0]], .024, 4, P.ironD); lathe([[.05, .7], [.13, .68], [.15, .64, G], [.15, .4], [.2, .36], [.23, .3, L], [.2, .24], [0, .22]], 10, 0, f, 0, I); push(0, f, 0); hot(() => {
      em(ch, () => lathe([[0, -.27], [.12, -.245], [.22, -.17], [.27, -.05], [.265, .07], [.21, .18], [.14, .24]], 12, 0, 0, 0, lc), 3); lathe([[0, -.34], [.05, -.31], [.07, -.27], [.03, -.25]], 7, 0, 0, 0, G); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .9, c = cos(a), z = sin(a); tube([[c * .2, .25, z * .2], [c * .29, .06, z * .29], [c * .28, -.08, z * .28], [c * .16, -.25, z * .16], [0, -.3, 0]], .014, 4, P.ironD); }
    }); pop();
  },
  fire(ch, lc, f, rg) { // iron basket on legs, coals; the tongues of the flame are sprites
    const I = P.iron, L = P.ironL, n = 10, r0 = .27, r1 = .44; st.rust = .7;
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .5, c = cos(a), s = sin(a); beam([c * .4, 0, s * .4], [c * .24, .5, s * .24], .085, .085, I, { c: 0 }); box(.16, .05, .16, c * .4, 0, s * .4, L, { c: 0 }); } lathe([[.29, .22], [.33, .22], [.33, .27, L], [.29, .27]], 10, 0, 0, 0, I); lathe([[0, .4], [.3, .42], [.34, .47, L], [.3, .5], [0, .5]], 10, 0, 0, 0, I); disc(.4, 0, 0, 0, '+y', P.ash, { rg }, 11);
    hot(() => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU, c = cos(a), s = sin(a); hose([[c * r0, .46, s * r0], [c * (r0 + .1), .7, s * (r0 + .1)], [c * r1, .98, s * r1], [c * (r1 + .04), 1.08, s * (r1 + .04)]], .03, i & 1 ? I : L, 4, 2); } for (const [y, r] of [[.72, .385], [1, .455]]) lathe([[r - .02, y - .035], [r + .025, y - .03], [r + .025, y + .03, L], [r - .02, y + .035]], n * 2, 0, 0, 0, I); });
    em(ch, () => { lathe([[.27, .5], [.34, .72], [.36, .8], [.2, .9], [0, .94]], 10, 0, 0, 0, P.coal, F); for (let i = 0; i < 15; i++) { const a = i * 2.4, r = .06 + .3 * Math.sqrt(i / 15), s = rg.range(.13, .19); at(cos(a) * r, .97 - r * .42 + rg.range(-.03, .04), sin(a) * r, a, rg.range(-.6, .6), rg.range(-.6, .6), () => box(s, s * .8, s, 0, -s * .4, 0, i % 4 ? P.coal : P.ash, { c: .03 })); } }, 4); st.rust = .3;
  },
};
/** a street lamp at its place */
export const fixture = (l, ch) => { const K = LAMPS[l.kind], rg = new RNG(((l.seed || 1) * 977 | 0) + 5); st.rust = .08 + .3 * P.def.wear; st.ground = l.y - K.y; push(l.x, l.y - K.y, l.z, Q); FIX[l.kind](ch, glass(l.color), K.y, rg); pop(); st.ground = 0; };

/** foot of the lamp with a lens (ground at y 0). The head turns: swivelHead */
export const swivelFoot = l => {
  const y = LAMPS.swivel.y, I = P.post, L = P.ironL; st.rust = .08 + .25 * P.def.wear; st.ground = l.y - y; push(l.x, l.y - y, l.z);
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Q, c = cos(a), s = sin(a); hose([[c * .13, 1.1, s * .13], [c * .3, .8, s * .3], [c * .36, .35, s * .36], [c * .52, .06, s * .52]], .06, I, 6, 3); box(.2, .07, .2, c * .5, 0, s * .5, L, { c: .015 }); } lathe([[.3, .36], [.36, .36], [.36, .42, L], [.3, .42]], 12, 0, 0, 0, I);
  lathe([[.1, .3], [.14, .34], [.12, 1.05], [.2, 1.12], [.3, 1.18], [.3, 1.26, L], [.2, 1.3], [.12, 1.34], [.12, 1.44]], 10, 0, 0, 0, I); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; at(cos(a) * .32, 1.17, sin(a) * .32, -a, 0, 0, () => box(.07, .1, .06, 0, 0, 0, P.brass, { c: 0 })); } pop();
};
/** fork that carries the drum; turns with it but does not tilt */
export const swivelYoke = l => {
  const I = P.post, L = P.ironL, G = P.brass; st.rust = .1; st.ground = -9;
  lathe([[.12, -.78], [.18, -.74], [.18, -.66, L], [.1, -.62]], 10, 0, 0, 0, I); beam([-.42, -.62, 0], [.42, -.62, 0], .13, .1, I); for (const s of [-1, 1]) { beam([s * .42, -.62, 0], [s * .42, .04, 0], .07, .14, I); cyl(.09, .09, .1, 8, s * .42 - (s > 0 ? .02 : .08), 0, 0, G, { ax: 'x' }); }
};
/** drum with a lens; the origin is the flame, the beam goes along +z */
export const swivelHead = (l, ch) => {
  const I = P.post, L = P.ironL, G = P.brass, e = edge(G), lc = glass(l.color); st.rust = .1; st.ground = -9;
  hot(() => {
    lathe([[0, -.38], [.2, -.37], [.31, -.27], [.33, -.2, L], [.33, .16], [.39, .18], [.39, .25, e], [.4, .3], [.36, .32, e], [.3, .32]], 16, 0, 0, 0, I, { ax: 'z' }); em(ch, () => lathe([[.31, .3], [.24, .36], [.12, .4], [0, .41]], 16, 0, 0, 0, lc, { ax: 'z' }), 5);
    for (const z of [-.12, .06]) lathe([[.33, z], [.355, z], [.355, z + .05, e], [.33, z + .05]], 16, 0, 0, 0, G, { ax: 'z' });
    lathe([[.14, .28], [.14, .42], [.2, .44], [.2, .5, L], [.12, .56], [0, .58]], 8, 0, 0, -.05, I); for (const s of [-1, 1]) tube([[s * .16, .06, -.33], [s * .2, .05, -.56], [s * .2, -.12, -.6]], .032, 5, P.woodL); // handles
    at(.34, .06, -.02, H, 0, 0, () => em(ch, () => disc(.08, 0, 0, 0, '+z', mul(lc, .5), {}, 8), 2)); at(-.34, .06, -.02, -H, 0, 0, () => em(ch, () => disc(.08, 0, 0, 0, '+z', mul(lc, .5), {}, 8), 2));
  });
};
/** lamps that are not street fixtures: on a wall (l.wall), or hanging from an iron rod between the walls of the room r */
export const roomLantern = (l, ch, r, tall = () => true) => {
  const lc = glass(l.color), I = P.iron; st.rust = .2; st.ground = -9; push(l.x, l.y, l.z);
  if (l.wall) { const a = Math.atan2(l.wall[0], l.wall[1]); push(0, 0, 0, a); const W = -(l.off ?? .32); box(.16, .46, .05, 0, .14, W + .02, P.ironD, { c: 0 }); beam([0, .6, W], [0, .6, .07], .06, .06, I, { c: 0 }); beam([0, .24, W + .02], [0, .57, W * .25], .045, .045, I, { c: 0 }); tube([[0, .58, 0], [0, .5, 0]], .025, 4, I); pop(); stormLantern(ch, lc, 1.22); }
  else {
    const h = 1.05, top = l.y + h + .55, held = r ? [[tall(r.x0 - .3, l.z, top), tall(r.x1 + .3, l.z, top)], [tall(l.x, r.z0 - .3, top), tall(l.x, r.z1 + .3, top)]] : [[1, 1], [1, 1]], n = held.map(q => +q[0] + +q[1]), alongX = !r || (n[0] !== n[1] ? n[0] > n[1] : r.x1 - r.x0 > r.z1 - r.z0), a = r ? (alongX ? r.x0 - l.x : r.z0 - l.z) : -1.2, b = r ? (alongX ? r.x1 - l.x : r.z1 - l.z) : 1.2, p = (t, y) => alongX ? [t, y, 0] : [0, y, t]; // a taut wire rope from wall to wall; where no wall is high enough an iron pole holds it
    [a, b].forEach((t, i) => { if (held[alongX ? 0 : 1][i]) return; const e = t + (i ? .12 : -.12), g = (r?.y || 0) - l.y, [x, , z] = p(e, 0); cyl(.065, .05, h + .7 - g, 8, x, g, z, P.iron); lathe([[.12, 0], [.12, .1], [.07, .2]], 8, x, g, z, P.ironD); lathe([[.09, 0], [.09, .04], [0, .12]], 8, x, h + .68, z, P.brass); beam(p(e, h + .55), p(t, h + .55), .03, .03, P.ironL, { c: 0 }); });
    hose([p(a, h + .55), p(a * .5, h + .2), p(0, h), p(b * .5, h + .2), p(b, h + .55)], .028, P.ironD, 4, 3); lathe([[.07, -.03], [.03, 0], [.07, .03]], 8, 0, h - .06, 0, P.ironL, alongX ? { ax: 'z' } : { ax: 'x' }); for (let i = 0; i < 4; i++) at(0, .52 + i * .115, 0, i * H, 0, 0, () => box(.055, .13, .025, 0, 0, 0, P.ironL, { c: 0 })); stormLantern(ch, lc, 1.25);
  } pop();
};

// ------------------------------------------------------------------ small parts in one batch: item(key, seed) builds around its own origin
const gearWheel = (r, n, w, col, hi) => { // axis z
  lathe([[r * .72, -w / 2], [r * .9, -w / 2, col], [r * .9, w / 2, col], [r * .72, w / 2, hi], [r * .7, -w / 2]], n * 2, 0, 0, 0, col, { ax: 'z' }); for (let i = 0; i < n; i++) { const a = i / n * TAU; at(cos(a) * r * .97, sin(a) * r * .97, 0, 0, 0, a, () => box(r * .24, r * 2.7 / n, w, 0, -r * 1.35 / n, 0, hi, { c: 0 })); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; beam([cos(a) * r * .15, sin(a) * r * .15, 0], [cos(a) * r * .75, sin(a) * r * .75, 0], r * .17, w * .6, i ? col : hi, { c: 0 }); } lathe([[0, -w * .8], [r * .24, -w * .8], [r * .24, w * .75, hi], [0, w * .8]], 10, 0, 0, 0, col, { ax: 'z' });
};
export const ITEMS = {
  can() { // oil can: conical body, long spout, brass cap and handle, on a square of oilcloth
    st.rust = 0; at(0, 0, 0, .3, 0, 0, () => box(.78, .02, .66, 0, .004, 0, P.canvas, { c: 0 })); const T = mix(P.tin, P.copper, .18), B = P.brass, e = edge(B); lathe([[0, .02], [.24, .02], [.25, .06, edge(T)], [.235, .1], [.2, .3], [.1, .42], [.07, .45]], 12, 0, 0, 0, T, { ro: .5 }); lathe([[.255, .06], [.265, .09, e], [.25, .12]], 12, 0, 0, 0, B); lathe([[.09, .42], [.1, .46, e], [.1, .52], [.05, .55, e], [0, .56]], 9, 0, 0, 0, B, { ro: .45 });
    tube([[.16, .24, 0], [.3, .4, 0], [.42, .6, 0], [.52, .66, 0]], t => .045 - .022 * t, 6, B, .45); hose([[-.2, .16, 0], [-.36, .24, 0], [-.35, .42, 0], [-.18, .48, 0], [-.07, .45, 0]], .028, B, 5, 3);
  },
  part0() { gearPart(() => gearWheel(.36, 12, .13, P.steel, mix(P.steel, [.8, .8, .78], .4))); },
  part1() { gearPart(() => { const S = P.steel, h = edge(S); lathe([[.27, -.07], [.38, -.08], [.39, -.06, h], [.39, .06], [.37, .08, h], [.27, .07], [.26, -.07]], 20, 0, 0, 0, S, { ax: 'z', ro: .5 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3; beam([0, 0, 0], [cos(a) * .3, sin(a) * .3, 0], .065, .07, P.brass, { c: 0 }); } lathe([[0, -.12], [.1, -.12], [.1, .12, h], [0, .13]], 10, 0, 0, 0, P.brass, { ax: 'z' }); }); },
  part2() { gearPart(() => { gearWheel(.31, 10, .14, P.brass, mix(P.brass, [.8, .7, .5], .35)); lathe([[0, -.2], [.06, -.2], [.06, .3, edge(P.steel)], [0, .32]], 8, 0, 0, 0, P.steel, { ax: 'z', ro: .5 }); }); },
  // machinery of the pipes
  shaft() { const S = P.steel, c = [mix(S, [.8, .8, .8], .3), mul(S, .7), mul(S, .95)], r = .06, v = (i, a, z, m) => vtx(i, Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(m), Math.sin(m), 0); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, b = a + TAU / 6, m = a + TAU / 12; v(0, a, -.5, m); v(1, b, -.5, m); v(2, b, .5, m); v(3, a, .5, m); quad(c[i % 3], .5); } }, // faces of different brightness: turning is visible
  coupling() { const I = P.iron, L = P.ironL; for (const s of [-1, 1]) { lathe([[0, s < 0 ? -.09 : .01], [.105, s < 0 ? -.09 : .01], [.105, s < 0 ? -.01 : .09, L], [0, s < 0 ? -.01 : .09]], 8, 0, 0, 0, I, { ax: 'z', flat: 1 }); } for (let i = 0; i < 4; i++) { const a = i * H; box(.05, .05, .24, cos(a) * .075, sin(a) * .075 - .025, 0, i ? L : P.brass, { c: 0 }); } },
  needle() { box(.03, .13, .012, 0, -.02, 0, P.red, { c: 0 }); },
  link() { tube([[-.045, .02, 0], [-.045, .2, 0], [0, .235, 0], [.045, .2, 0], [.045, .02, 0], [0, -.015, 0], [-.045, .02, 0]], .022, 4, P.ironL); },
};
const gearPart = fn => { // leans on a block, on a square of canvas
  st.rust = 0; at(0, 0, 0, .25, 0, 0, () => { box(.98, .02, .8, 0, .004, 0, P.canvas, { c: 0 }); }); box(.5, .15, .17, 0, .02, -.2, P.wood, { c: .02 }); at(0, .4, .02, 0, -.42, 0, fn);
};
export const item = (key, a) => { st.em = 0; st.pipe = null; st.head = 0; st.rust = .12; st.ground = -9; ITEMS[key](a); st.ground = 0; };
