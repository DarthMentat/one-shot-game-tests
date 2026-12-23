// Bridges of gear.js. Every deck has a frame of its own: origin in the middle of its hinge end at the height of the walk, +z along the way over the water. Fixed parts go into the static mesh, moving ones into the batch.
import { RNG, TAU, clamp, smooth } from './shared.js';
import { mix, mul, st, push, pop, at, box, lathe, cyl, tube, hose, beam } from './gear_kit.js';
import { P } from './gear_models.js';

const PI = Math.PI, H = PI / 2, UP = 1.32, LINKS = 19;
export const frame = (d, axis) => { const N = axis !== 'W', w = N ? d.x1 - d.x0 : d.z1 - d.z0, l = N ? d.z1 - d.z0 : d.x1 - d.x0, cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, S = d.hinge !== 'N', ry = N ? (S ? PI : 0) : S ? -H : H; return { w, l, cx, cz, x: cx - Math.sin(ry) * l / 2, z: cz - Math.cos(ry) * l / 2, y: d.y - .02, ry, long: l }; };
/** kind of bridge: draw (lifts at the hinge), swing (turns on a pier), planks, crossing */
export const type = d => d.crossing ? 'crossing' : d.unstable ? 'planks' : d.passage != null || !d.needs?.length ? 'draw' : 'swing';

const planks = (w, l, z0, col, rg, o = {}) => { const n = Math.round(l / (o.b || .27)), d = l / n; for (let i = 0; i < n; i++) box(w + rg.range(-.03, .03), o.h || .07, d - .022, rg.range(-.012, .012), -(o.h || .07) + .02 + rg.range(-.006, .006), z0 + (i + .5) * d, mul(col, rg.range(.8, 1.14)), { c: .012 }); };
/** moving parts of the decks: built for one size, key 'leaf:w:l' */
export const PARTS = {
  leaf(w, l) { // lifting deck, hinge at the origin
    const rg = new RNG(41), I = P.iron, L = P.ironL; st.rust = .35; planks(w - .16, l - .06, .03, P.wood, rg); for (const s of [-1, 1]) { box(.13, .24, l, s * (w / 2 - .065), -.17, l / 2, I, { c: .02 }); box(.17, .05, l, s * (w / 2 - .065), .07, l / 2, L, { c: .012 }); for (let i = 0; i < 6; i++) cyl(.032, .03, .025, 6, s * (w / 2 - .065), .12, (i + .5) * l / 6, L); }
    for (const z of [.12, l * .36, l * .68, l - .1]) box(w - .1, .13, .13, 0, -.19, z, P.woodD, { c: 0 }); for (const z of [.14, l - .14]) box(w - .28, .022, .15, 0, .018, z, L, { c: 0 }); for (const s of [-1, 1]) { tube([[s * (w / 2 - .2), 0, 0], [s * (w / 2 + .02), 0, 0]], .08, 8, L); beam([s * (w / 2 - .02), -.1, l * .76], [s * (w / 2 + .05), .16, l * .76], .07, .09, L, { c: 0 }); } // hinge pins, chain eyes
  },
  weight() { const I = P.iron; st.rust = .5; box(.24, .52, .2, 0, 0, 0, I, { c: .035 }); box(.27, .07, .23, 0, .1, 0, P.ironL, { c: .012 }); box(.27, .07, .23, 0, .35, 0, P.ironL, { c: .012 }); lathe([[.035, .52], [.05, .56], [.03, .64]], 6, 0, 0, 0, P.ironL); },
  sheave() { const I = P.ironD, L = P.ironL; lathe([[0, -.05], [.17, -.05], [.17, -.025, L], [.13, -.012], [.13, .012], [.17, .025], [.17, .05, L], [0, .05]], 12, 0, 0, 0, I, { ax: 'x' }); for (let i = 0; i < 4; i++) { const a = i * H; box(.115, .035, .05, 0, Math.sin(a) * .09 - .017, Math.cos(a) * .09, L, { c: 0 }); } },
  swing(w, l) { // garden bridge on a pier: cast-iron rails with scrolls. Origin in the middle of the deck
    const rg = new RNG(43), I = P.post, L = mix(I, P.ironL, .7), G = P.gilt; st.rust = .15; planks(w - .2, l - .04, -l / 2 + .02, P.woodL, rg, { b: .24 }); for (const s of [-1, 1]) {
      const x = s * (w / 2 - .06); box(.12, .16, l, x, -.13, 0, I, { c: .02 }); for (let i = 0; i < 8; i++) { const z0 = -l / 2 + i * l / 8, z1 = z0 + l / 8, f = z => -.12 - .3 * (1 - Math.min(1, Math.abs(z) / (l / 2)) ** 1.6) * 1.1 - .02; beam([x, f(z0), z0], [x, f(z1), z1], .07, .07, L, { c: 0 }); beam([x, f(z1), z1], [x, -.12, z1], .035, .035, I, { c: 0 }); } // arched girder below
      const N = 6, top = .98; for (let i = 0; i <= N; i++) { const z = -l / 2 + .08 + i * (l - .16) / N, e = i === 0 || i === N; box(e ? .11 : .055, e ? 1.08 : top - .02, e ? .11 : .055, x, .02, z, I, { c: 0 }); if (e) lathe([[0, 0], [.08, .02], [.085, .08, G], [.05, .13], [0, .17]], 7, x, 1.1, z, I); }
      box(.09, .055, l - .16, x, top - .02, 0, L, { c: .015 }); box(.05, .04, l - .16, x, .2, 0, I, { c: 0 }); for (let i = 0; i < N; i++) { const z = -l / 2 + .08 + (i + .5) * (l - .16) / N, r = .2; tube(Array.from({ length: 11 }, (_, k) => [x, .59 + Math.cos(k / 10 * TAU) * r, z + Math.sin(k / 10 * TAU) * r]), .024, 4, i & 1 ? I : L); lathe([[0, -.03], [.05, 0, G], [0, .03]], 6, x, .59, z, G, { ax: 'x' }); for (const q of [-1, 1]) { tube([[x, .8, z], [x, .97, z + q * .17]], .02, 4, I); tube([[x, .38, z], [x, .22, z + q * .17]], .02, 4, I); } }
    } lathe([[.5, -.32], [.62, -.32], [.62, -.2, L], [0, -.2]], 14, 0, 0, 0, I);
  },
  board0(w) { board(w, 1); }, board1(w) { board(w, 2); }, board2(w) { board(w, 3); },
};
const board = (w, v) => { const rg = new RNG(v * 71), c = [P.wood, P.woodL, mix(P.wood, P.woodD, .5)][v - 1]; st.rust = 0; box(w + rg.range(-.05, .1), .075, .285, rg.range(-.03, .03), -.055, 0, mul(c, 1.05), { c: .016, tx: 1, tz: .97 }); for (const s of [-1, 1]) for (const z of [-.07, .07]) box(.035, .012, .035, s * (w / 2 - .14), .018, z, P.ironD, { c: 0 }); if (v === 3) box(.05, .02, .22, w * .18, .017, .01, mul(c, .5), { c: 0 }); };

/** the fixed parts */
export function fixed(d, f, bottom) {
  const k = type(d), { w, l } = f, rg = new RNG(d.id * 31 + 7), I = P.iron, L = P.ironL; st.ground = f.y + bottom; st.rust = .4; push(f.x, f.y, f.z, f.ry);
  if (k === 'draw') { // timber gallows on the hinge side, landing sill on the other
    const X = w / 2 + .17, Z = .3, T = P.wood, D = P.woodD; for (const s of [-1, 1]) { box(.24, 3.12 - bottom, .26, s * X, bottom, Z, T, { c: .035 }); box(.29, .09, .31, s * X, .9, Z, I, { c: 0 }); box(.29, .09, .31, s * X, 2.7, Z, I, { c: 0 }); beam([s * X, 2.35, Z - .02], [s * (X - .52), 3.12, Z - .02], .11, .11, D, { c: 0 }); box(.2, .1, .3, s * X, 3.12, Z, D, { c: .02 }); for (const q of [-1, 1]) box(.035, .32, .26, s * X + q * .085, 3.2, Z, I, { c: 0 }); tube([[s * X - .13, 3.42, Z], [s * X + .13, 3.42, Z]], .035, 6, L); }
    box(X * 2 + .1, .2, .2, 0, 2.98, Z, T, { c: .03 }); box(w + .1, .1, .16, 0, -.1, .02, D, { c: .02 }); box(w + .14, .3, .2, 0, -.42, l - .24, P.stoneD, { c: .03 }); for (const s of [-1, 1]) { box(.2, .42 + .02, .2, s * (w / 2 + .16), -.42, l - .24, P.stone, { c: .03 }); }
  } else if (k === 'swing') { // round pier in the middle of the pond, stone sills at the banks
    push(0, 0, l / 2); lathe([[.82, bottom], [.74, -.42], [.8, -.4], [.8, -.32, P.stoneL], [0, -.32]], 16, 0, 0, 0, P.stone); pop(); for (const z of [.02, l - .02]) { box(w + .5, .1, .3, 0, -.095, z, P.stone, { c: .03 }); }
    for (const z of [-.1, l + .1]) for (const s of [-1, 1]) { box(.22, .5, .22, s * (w / 2 + .16), 0, z, P.stone, { c: .03 }); lathe([[0, 0], [.13, 0], [.13, .04, P.stoneL], [0, .13]], 4, s * (w / 2 + .16), .5, z, P.stone, { ph: 0, ry: PI / 4 }); }
  } else if (k === 'planks') { // two sagging stringers on a trestle, a rope on one side
    const W = P.woodD; for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const g = z => -.2 - .1 * Math.sin(z / l * PI); beam([s * w * .34, g(i * l / 4), i * l / 4 + .02], [s * w * .34, g((i + 1) * l / 4), (i + 1) * l / 4], .11, .13, W, { c: 0 }); }
    for (const s of [-1, 1]) beam([s * w * .55, bottom, l * .5 + s * .1], [s * w * .3, -.24, l * .5], .12, .12, W, { c: 0 }); box(w * .9, .11, .12, 0, -.44, l * .5, W, { c: 0, r: [0, 0, .05] }); beam([-w * .45, bottom + .1, l * .5 + .06], [w * .4, -.3, l * .5 + .08], .05, .09, P.wood, { c: 0 });
    for (const z of [.02, l - .02]) box(w + .24, .09, .24, 0, -.1, z, W, { c: .02 }); const s = -1, X = s * (w / 2 + .12), q = [.12, l * .5, l - .12]; q.forEach((z, i) => beam([X, i === 1 ? bottom : -.1, z], [X + s * (i === 1 ? .1 : .03), 1.02 - (i === 1 ? .12 : 0), z + rg.range(-.06, .06)], .1, .1, P.wood, { c: 0 }));
    hose([[X - .03, .93, q[0]], [X - .06, .7, l * .26], [X - .1, .84, q[1]], [X - .08, .62, l * .75], [X - .03, .93, q[2]], [X + .03, .6, q[2] + .08], [X + .06, .42, q[2] + .05]], .03, P.rope, 5, 4); for (const i of [0, 1, 2]) box(.15, .09, .15, X + s * (i === 1 ? .09 : .03), (i === 1 ? .78 : .87), q[i], P.rope, { c: .02 });
  } else { // level crossing: heavy timbers between iron edges, white posts at the corners
    const T = mix(P.wood, P.woodD, .35), n = 7, bw = w / n; for (let i = 0; i < n; i++) { const m = rg.range(.3, .7) * l; for (const [a, b] of [[0, m], [m, l]]) box(bw - .025, .16, b - a - .025, -w / 2 + (i + .5) * bw, -.14 + rg.range(-.006, .006), (a + b) / 2, mul(T, rg.range(.8, 1.15)), { c: .018 }); } st.rust = .5;
    for (const z of [.08, l * .5, l - .08]) box(w + .04, .03, .13, 0, .012, z, L, { c: 0 }); for (const s of [-1, 1]) box(.1, .24, l, s * (w / 2 + .03), -.21, l / 2, I, { c: .02 }); for (const z of [.5, l - .5]) box(w, .2, .24, 0, -.36, z, P.woodD, { c: 0 }); for (const s of [-1, 1]) for (const z of [l * .3, l * .7]) box(.2, -.3 - bottom, .2, s * (w / 2 - .3), bottom, z, P.woodD, { c: 0 });
    for (const s of [-1, 1]) for (const z of [-.02, l + .02]) { box(.17, 1.08, .17, s * (w / 2 + .14), 0, z, P.white, { c: .03 }); box(.18, .2, .18, s * (w / 2 + .14), .62, z, P.black, { c: .03 }); lathe([[0, 0], [.13, 0], [.13, .05, P.white], [0, .16]], 4, s * (w / 2 + .14), 1.08, z, P.white, { ph: 0, ry: PI / 4 }); }
  } pop(); st.ground = 0;
}

/** the moving parts. B = { add(key) -> o, put(o, x, y, z, ry, rx, rz, s), show(o, on) } */
export function mover(d, f, B, bottom) {
  const k = type(d), { w, l } = f, key = s => s + ':' + w.toFixed(2) + ':' + l.toFixed(2), sy = Math.sin(f.ry), cy = Math.cos(f.ry), wx = (x, z) => f.x + cy * x + sy * z, wz = (x, z) => f.z - sy * x + cy * z, rg = new RNG(d.id * 17 + 3);
  if (k === 'draw') {
    const leaf = B.add(key('leaf')), X = w / 2 + .17, Z = .3, ws = [-1, 1].map(() => B.add('weight')), sh = [-1, 1].map(() => B.add('sheave')), links = [-1, 1].map(() => Array.from({ length: LINKS }, () => B.add('link'))); let last = -1;
    return (dt, t) => { const v = d.down; if (v === last) return; last = v; // it lands with a small bounce
      const u = clamp(v / .93, 0, 1), g = u * u * (2.2 - 1.2 * u), a = UP * (1 - g) + (v > .93 && v < 1 ? Math.sin((v - .93) / .07 * PI) * .035 : 0), ez = l * .76, py = Math.sin(a) * ez + Math.cos(a) * .15, pz = Math.cos(a) * ez - Math.sin(a) * .15; B.put(leaf, wx(0, 0), f.y, wz(0, 0), f.ry, -a, 0);
      [-1, 1].forEach((s, i) => { const x0 = s * X, y0 = 3.42, z0 = Z + .15, x1 = s * (w / 2 + .05), dx = x1 - x0, dy = py - y0, dz = pz - z0, D = Math.hypot(dx, dy, dz), n = Math.min(LINKS, Math.max(1, Math.round(D / .215))), sag = .05 * D * g, hd = Math.atan2(dz, -dy); for (let j = 0; j < LINKS; j++) { const o = links[i][j], on = j < n; B.show(o, on); if (on) { const q = j / n, r = (j + 1) / n, y = c => y0 + dy * c - sag * Math.sin(c * PI), za = z0 + dz * q, zb = z0 + dz * r, xa = x0 + dx * q; B.put(o, wx(xa, zb), f.y + y(r), wz(xa, zb), f.ry + (j & 1 ? 0 : 0), -Math.atan2(zb - za, y(q) - y(r)), 0, 1, j & 1); } }
        B.put(ws[i], wx(s * X, Z - .28), f.y + .06 + 2.15 * g, wz(s * X, Z - .28), f.ry, 0, 0); B.put(sh[i], wx(s * X, Z), f.y + 3.42, wz(s * X, Z), f.ry, g * 9, 0); }); };
  }
  if (k === 'swing') { const o = B.add(key('swing')); let last = -1; return (dt, t) => { const v = d.down; if (v === last) return; last = v; const g = smooth(.08, .94, v), up = .07 * smooth(0, .1, v) * (1 - smooth(.93, 1, v)); B.put(o, f.cx, f.y + (v < 1 ? .02 : 0) + up, f.cz, f.ry + (1 - g) * H, 0, 0); }; }
  if (k === 'planks') {
    const n = Math.round(l / .315), dz = l / n, bs = []; for (let i = 0; i < n; i++) { const e = i < 2 || i > n - 3; bs.push({ o: B.add('board' + rg.int(0, 2) + ':' + w.toFixed(2) + ':0'), z: (i + .5) * dz, x: rg.range(-.05, .05), ry: rg.range(-.045, .045) * (e ? .4 : 1), rz: rg.range(-.025, .025), y: rg.range(-.012, .01) - .015, s: rg.range(0, 6), fall: 0, gone: e ? 9 : 0, a: 0, dx: rg.range(-.5, .5), rf: rg.range(-1, 1) }); }
    const free = bs.filter(b => !b.gone); rg.shuffle ? rg.shuffle(free) : free.sort(() => 0); const lose = []; for (const b of free) if (lose.length < 3 && !lose.some(q => Math.abs(q.z - b.z) < dz * 1.8)) { b.gone = lose.length + 1; lose.push(b); } let calm = false, start = true;
    return (dt, t, sim) => { const W = d.wob || 0, cr = d.crack || 0, m = sim?.man, on = m && m.deck === d; if (W < .002 && calm && !lose.some(b => cr >= b.gone)) return; calm = W < .002; const mz = m ? (m.x - f.x) * sy + (m.z - f.z) * cy : 0, mx = m ? (m.x - f.x) * cy - (m.z - f.z) * sy : 0;
      for (const b of bs) { let y = f.y + b.y, x = b.x, z = b.z, rz = b.rz, rx = 0, ry = b.ry; if (b.gone < 9 && cr >= b.gone) b.fall = start ? 9 : b.fall + dt; const near = on ? Math.exp(-((b.z - mz) ** 2) * 2.2) : 0;
        y += W * (Math.sin(t * 9.3 + b.z * 2.1) * .014 - near * .045); rz += W * (Math.sin(t * 7.7 + b.s) * .022 - near * clamp(mx, -.6, .6) * .09); rx = W * Math.sin(t * 8.4 + b.s * 2) * .03;
        if (b.fall > 0) { const u = b.fall, wy = f.y + bottom + .3, T = Math.sqrt(Math.max(.01, (y - wy) / 5)), k = Math.min(1, u / T), s = Math.min(1, Math.max(0, u - T) / 1.4), bob = Math.sin(t * 1.3 + b.s) * .012; y = y + (wy - y) * k * k + (k >= 1 ? bob - .14 * Math.exp(-(u - T) * 4) * Math.cos((u - T) * 9) : 0); rz += b.rf * .9 * k * (1 - s); rx += .6 * k * (1 - s) * b.rf; x += b.dx * k + b.dx * s * .5; ry += (b.rf * .5) * k + b.rf * s * .6; }
        B.put(b.o, wx(x, z), y, wz(x, z), f.ry + ry, rx, rz); } start = false; };
  }
  return null;
}
