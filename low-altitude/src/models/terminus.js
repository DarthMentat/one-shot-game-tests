// The Terminus Complex: dark steel, raw concrete and exposed machinery; cold blue energy against amber work light; oxide-red bands. 1 unit = 5 m, a person is .36 tall.
// Machines follow e.run (seconds under power), so they freeze when the mains fail. Doors, swing arms: e.open.
const PI = Math.PI, TAU = PI * 2, YAW = { '+z': 0, '+x': PI / 2, '-z': PI, '-x': -PI / 2 }, SIDES = Object.keys(YAW);
const runOf = (e, t) => e.run ?? t * (e.power ?? 1), openOf = (e, d) => e.open ?? d;
const ease = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }, wave = x => .5 - .5 * Math.cos(x * TAU);
/** turns the local frame so that local +z looks out of the given side of the building */
const on = (k, side, fn) => k.at([0, 0, 0], [0, YAW[side], 0], fn);
/** closed convex profile [[r, y] ...] (counter-clockwise, r to the right) swept round the y axis from angle a0 to a1; mats: material per profile edge */
function sweep(k, prof, n, { a0 = 0, a1 = TAU, m, mats } = {}) {
  const P = (i, p) => { const a = a0 + (a1 - a0) * i / n; return [Math.sin(a) * p[0], p[1], Math.cos(a) * p[0]]; }, L = prof.length;
  for (let j = 0; j < L; j++) { const p = prof[j], q = prof[(j + 1) % L], o = { m: (mats && mats[j]) || m || k.mat }; if (p[0] < 1e-4 && q[0] < 1e-4) continue; for (let i = 0; i < n; i++) k.face(q[0] < 1e-4 ? [P(i, p), P(i + 1, p), P(i, q)] : p[0] < 1e-4 ? [P(i, p), P(i + 1, q), P(i, q)] : [P(i, p), P(i + 1, p), P(i + 1, q), P(i, q)], o); }
  if (a1 - a0 < TAU - .001) { k.face(prof.map(p => P(0, p)), m ? { m } : undefined); k.face(prof.map(p => P(n, p)).reverse(), m ? { m } : undefined); }
  return k;
}
const hoop = (k, r0, r1, y0, y1, n, o) => sweep(k, [[r0, y0], [r1, y0], [r1, y1], [r0, y1]], n, o);
/** quad facing local +z, for relief that is only ever seen from the front */
const pane = (k, x, y, z, w, h, o) => k.face([[x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z]], o);
/** row of window panes, just proud of a wall */
const win = (k, at, side, n, pitch, w, h, o = {}) => k.at(at, [0, YAW[side], 0], k => { for (let i = 0; i < n; i++) pane(k, (i - (n - 1) / 2) * pitch, 0, .035, w, h, { m: o.m || 'window' }); });
/** rib on a wall: front and two flanks only */
const rib = (k, x, y, z, w, h, d) => { const a = x - w / 2, b = x + w / 2, u = y - h / 2, v = y + h / 2; pane(k, x, y, z + d, w, h); k.face([[b, u, z + d], [b, u, z], [b, v, z], [b, v, z + d]]); k.face([[a, u, z], [a, u, z + d], [a, v, z + d], [a, v, z]]); };
/** bank of tilted slats in a frame, lying in the local x-z plane, facing +y */
function louvre(k, w, d, n, { h = .22, m = 'foe', frame = 'steel' } = {}) {
  k.m('rubber').box(w - .06, h * .4, d - .06, { at: [0, h * .2, 0] }); k.m(frame); for (const s of [1, -1]) { k.box(.1, h, d, { at: [s * (w / 2 - .05), h / 2, 0] }); k.box(w - .2, h, .1, { at: [0, h / 2, s * (d / 2 - .05)] }); }
  k.m(m); const x = w / 2 - .1, q = (d - .2) / n; for (let i = 0; i < n; i++) { const z = -d / 2 + .1 + q * i; k.face([[-x, h * .86, z + q * .25], [-x, h * .72, z + q * .72], [x, h * .72, z + q * .72], [x, h * .86, z + q * .25]]); }
}
/** ventilator: housing, throat, cross. Facing +y */
function fan(k, r, h = .3, m = 'foe') { k.m(m).cyl(r * 1.12, r, h, { n: 8, at: [0, h / 2, 0], cap: 'gun' }); k.m('steel'); for (let i = 0; i < 3; i++) k.at([0, h + .05 + i * .006, 0], [0, i * PI / 3, 0], k => k.face([[-r * .95, 0, .07], [r * .95, 0, .07], [r * .95, 0, -.07], [-r * .95, 0, -.07]])); k.m('foeMark').cyl(r * .24, r * .2, .12, { n: 6, at: [0, h + .07, 0] }); }
/** personnel door with its lamp in a wall that faces local +z */
function door(k, x, y, z, m = 'lampWarm') { k.m('foe').box(.44, .58, .1, { at: [x, y + .29, z] }); k.m('gun').box(.3, .46, .1, { at: [x, y + .24, z + .02] }); k.m('darksteel').box(.5, .06, .3, { at: [x, y + .64, z + .12] }); k.m(m).box(.26, .06, .12, { at: [x, y + .585, z + .16] }); }
/** railing along points */
function rail(k, pts, h = .22, step = .8) { k.m('steel'); for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], up = p => [p[0], p[1] + h, p[2]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step)); k.bar(up(a), up(b), .05); for (let j = 0; j <= n; j++) { const u = j / n, p = a.map((v, c) => v + (b[c] - v) * u); k.box(.05, h, .05, { at: [p[0], p[1] + h / 2, p[2]] }); } } }
/** lamp housing on a wall that faces local +z; the light sits just outside */
function flood(k, x, y, z, m = 'lampWarm', w = .8) { k.m('foeDark').box(w, .2, .34, { at: [x, y + .06, z - .08] }); k.m(m).box(w - .14, .14, .08, { at: [x, y + .03, z + .1] }); k.m('steel'); for (const s of [1, -1]) k.bar([x + s * w * .4, y + .1, z - .2], [x + s * w * .4, y + .1, z - .6], .1); }
/** seven-segment number painted on a wall (facing local +z) */
function digit(k, n, x, y, z, h, m = 'stripe') { const w = h * .5, t = h * .15, S = { a: [0, h / 2, w, t], d: [0, -h / 2, w, t], g: [0, 0, w, t], b: [w / 2, h / 4, t, h / 2], c: [w / 2, -h / 4, t, h / 2], f: [-w / 2, h / 4, t, h / 2], e: [-w / 2, -h / 4, t, h / 2] }, D = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abfgcd']; k.m(m); [...D[n]].forEach((s, i) => { const q = S[s]; pane(k, x + q[0], y + q[1], z + .02 + i * .002, q[2] + (q[2] > t ? t : 0), q[3]); }); }
/** diagonal warning stripes: a dark plate with ochre blocks, facing local +z */
function warn(k, x, y, z, w, h, n) { k.m('gun').box(w, h, .06, { at: [x, y, z] }); k.m('hazard'); for (let i = 0; i < n; i++) pane(k, x - w / 2 + w * (i + .5) / n, y, z + .05, w / n * .5, h * .98); }
/** great door leaf, facing local +z, from y = 0 to h */
function leaf(k, w, h, n) { k.m('foe2').box(w, h, .14, { at: [0, h / 2, 0] }); k.m('foe'); for (let i = 0; i <= n; i++) rib(k, -w / 2 + .12 + (w - .24) * i / n, h / 2, .06, .16, h - .12, .1); k.m('steel').box(w, .14, .2, { at: [0, h - .08, .09] }).box(w, .1, .2, { at: [0, h * .5, .09] }); }
/** a thick pipe with collars at its ends and corners */
function pipe(k, pts, r, m = 'steel', n = 8, collar = 'darksteel') { k.m(m).tube(pts, r, { n }); k.m(collar); pts.forEach((p, i) => { if (i && i < pts.length - 1) k.ball(r * 1.22, { n: 6, at: p }); }); }
/** arc of points between two points, bulging by v */
const arc = (a, b, v, n) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n, s = Math.sin(u * PI); return a.map((q, c) => q + (b[c] - q) * u + v[c] * s); });

export default {
  // ------------------------------------------------------------------ 90 x 70 m assembly hangar; the unfinished warship is seen through the doors and the open roof slot
  megahangar(k) {
    const RIBS = [-6.5, -3.9, -1.3, 1.3, 3.9, 6.5], BAYS = [-5.2, -2.6, 0, 2.6, 5.2], SL = Math.atan2(2.05, 2.45), FL = Math.atan2(.25, 3.1);
    k.m('concreteDark').box(17.7, .16, 13.8, { at: [0, .08, 0] });
    for (const x of [-6, 0, 6]) { k.m('concrete2').box(4.5, .08, 13.2, { at: [x, .18, .3] }); k.m('hazard'); for (const s of [1, -1]) k.box(.12, .04, 13, { at: [x + s * 2.1, .235, .3] }); }
    k.mirror((k, s) => {
      k.m('concrete').box(.62, 1.7, 13.2, { at: [8.45, .85, 0] }); k.m('foe').box(.4, 3.4, 13.2, { at: [8.45, 3.35, 0] });
      k.m('roof').prism([[8.85, 4.9], [6.4, 6.95], [3.3, 7.2], [3.3, 6.9], [6.3, 6.6], [8.35, 4.85]], -6.6, 6.6, { axis: 'z' });
      k.m('steel').box(.3, .22, 13.3, { at: [8.8, 4.92, 0] }); // eaves gutter
      for (const z of RIBS) { // portal frames: buttress, knee, rafter
        k.m('foe').prism([[9, 0], [9, 5.1], [6.55, 7.2], [3.3, 7.5], [3.3, 7.05], [6.35, 6.75], [8.55, 4.85], [8.3, 0]], z - .2, z + .2, { axis: 'z' }); k.m('concrete').box(.9, 1.5, .8, { at: [8.6, .75, z], top: [.55, .7], shift: [-.12, 0] });
        k.m('darksteel').box(.5, .5, .56, { at: [6.45, 6.98, z], rot: [0, 0, -.4] }); k.m('foeMark').box(.08, .7, .44, { at: [8.99, 4.2, z] }); k.m('foeDark').box(.08, 1.7, .26, { at: [8.99, 2.75, z] }); k.m('signCold').box(.08, 1.5, .12, { at: [9.02, 2.75, z] });
      }
      BAYS.forEach((z, i) => {
        k.at([7.63, 5.93, z], [0, 0, -SL], k => { // steep flank: skylights and plates in turn
          if (i % 2 === 0) { k.m('steel').box(2.7, .12, 1.9, { at: [0, .05, 0] }); for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { const x = -.83 + a * .83, z = -.43 + b * .86; k.face([[x - .36, .15, z + .38], [x + .36, .15, z + .38], [x + .36, .15, z - .38], [x - .36, .15, z - .38]], { m: 'window' }); } }
          else { k.m('foe2').box(2.9, .1, 2.1, { at: [0, .04, 0] }); k.m('roof'); for (let a = 0; a < 5; a++) k.box(2.8, .1, .16, { at: [0, .12, -.8 + a * .4] }); }
        });
        k.at([5.05, 7.07, z], [0, 0, -FL], k => { // flat roof: louvre banks and fans
          if (i === 1 || i === 3) k.at([0, .02, 0], k => louvre(k, 2.5, 1.7, 6, { h: .34 }));
          else { k.m('foe2').box(2.6, .1, 1.9, { at: [0, .03, 0] }); for (const x of [-.66, .66]) k.at([x, .06, 0], k => fan(k, .54, .3)); }
        });
      });
      k.m('signCold').box(.13, .1, 9.3, { at: [3.62, 7.42, -.3] }); k.m('darksteel').box(.36, .14, 9.4, { at: [3.62, 7.31, -.3] }); // blue feeders beside the slot
    });
    // roof slot: curb, glazing arches, closed ends
    k.m('roof').box(6.7, .3, 2.1, { at: [0, 7.08, -5.6] }).box(6.7, .3, 2.3, { at: [0, 7.08, 5.5] });
    k.m('steel').box(6.8, .4, .2, { at: [0, 7.26, -4.55] }).box(6.8, .4, .2, { at: [0, 7.26, 4.35] }); k.mirror(k => k.m('steel').box(.2, .4, 8.9, { at: [3.3, 7.26, -.1] }));
    k.m('foe'); for (const z of [-2.3, 0, 2.2]) { k.bar([-3.3, 7.4, z], [0, 7.86, z], .13); k.bar([0, 7.86, z], [3.3, 7.4, z], .13); }
    k.at([0, 7.23, -5.6], k => louvre(k, 5, 1.5, 5, { h: .4 })); k.m('foe2').box(4.4, .36, 1.4, { at: [0, 7.36, 5.55], bevel: .1 }); for (const x of [-1.4, 0, 1.4]) k.at([x, 7.52, 5.55], k => fan(k, .5, .18)); k.mirror(k => k.m('lampRed').box(.14, .3, .14, { at: [2.7, 7.7, 5.9] }));
    // front: piers, fascia, lamps, doors
    k.m('foe2').prism([[8.7, 5], [8.7, 5.05], [6.4, 6.95], [3.3, 7.2], [-3.3, 7.2], [-6.4, 6.95], [-8.7, 5.05], [-8.7, 5]], 6.1, 6.62, { axis: 'z' });
    k.m('steel').box(17.46, .3, .8, { at: [0, 5.12, 6.5] }); k.m('foeMark').box(12.6, .5, .1, { at: [0, 5.75, 6.66] }); k.m('darksteel'); for (const x of [-4.6, -3.7, -2.8, -1.9, 1.9, 2.8, 3.7, 4.6]) k.box(.14, .8, .14, { at: [x, 6.4, 6.66] });
    for (const x of [-3, 3]) { k.m('concrete2').box(1.4, 5, 1, { at: [x, 2.5, 6.42] }); k.m('concrete').box(1.5, 1.5, 1.2, { at: [x, .75, 6.45], top: [.9, .85] }); k.m('foeDark').box(.5, 3.2, .1, { at: [x, 3.3, 6.93] }); k.m('signCold').box(.2, 3, .1, { at: [x, 3.3, 6.97] }); k.m('foe').box(1.5, .3, 1.1, { at: [x, 4.85, 6.45] }); }
    k.mirror(k => { k.m('concrete2').box(.6, 5, .9, { at: [8.6, 2.5, 6.4] }); });
    [-6, 0, 6].forEach((x, i) => { flood(k, x, 5.36, 7.24, i === 1 ? 'lampCold' : 'lampWarm', 1.5); k.m('gun').box(1.3, 1.15, .1, { at: [x, 6.12, 6.72] }); digit(k, i + 1, x, 6.14, 6.78, .8); });
    k.at([6, 2.6, 6.2], k => leaf(k, 4.6, 2.5, 6)); k.at([6, 0, 0], k => warn(k, 0, 2.7, 6.3, 4.5, .2, 12)); // left gate: half raised
    k.at([-6, .2, 6.2], k => { leaf(k, 4.6, 4.8, 6); warn(k, 0, .14, .2, 4.5, .2, 12); door(k, 1.15, 0, .17); }); // right gate: closed
    // interior: bright walls, glowing service pit, columns, catwalks
    k.m('gun').box(5, .1, 10.4, { at: [0, .24, -.6] }); k.m('sign'); for (let i = 0; i < 9; i++) { const z = -5.2 + i * 1.15; k.face([[-2.2, .32, z + .17], [2.2, .32, z + .17], [2.2, .32, z - .17], [-2.2, .32, z - .17]]); }
    k.mirror(k => { k.m('plaster').box(.1, 4.2, 12.4, { at: [8.2, 2.4, 0] }); k.m('lampWarm').box(.1, .16, 11.6, { at: [8.12, 4, 0] }); for (const z of [-3.9, -1.3, 1.3, 3.9]) k.m('foe').box(.34, 6.8, .34, { at: [3.6, 3.5, z] }); k.m('steel').box(.9, .1, 10.4, { at: [3.15, 5.2, -.4] }); k.m('lampWarm').box(.14, .1, 10, { at: [2.68, 5.27, -.4] }); k.m('foe').box(.12, 1.2, 10, { at: [3.6, 5.8, -.4] }); k.m('sign').box(1.3, .08, 10, { at: [5, .3, -1.4] }); });
    k.m('foe'); for (const p of [[5, .7, 3.6, 1.6, 1, 2.4], [7, .5, 1, 1.4, .7, 1.4]]) k.box(p[3], p[4], p[5], { at: [p[0], p[1], p[2]], top: [.9, .9] }); k.m('sign').box(.9, .1, 1.6, { at: [5, 1.24, 3.6] });
    // the unfinished warship, high on its cradle: plated stern, bare frames forward, work light burning inside
    const H = [[-5.4, 1.7, 1.1], [-4.4, 3, 1.7], [-.6, 3.7, 2.1], [1.2, 3.5, 2], [3.2, 2.4, 1.5], [4.9, .5, .6]], C = 4.35, hull = z => { let i = 0; while (i < H.length - 2 && z > H[i + 1][0]) i++; const a = H[i], b = H[i + 1], u = (z - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
    k.m('white').loft([-5.4, -4.4, -.6].map(z => { const [w, h] = hull(z); return k.sec(z, w, h, { y: C, c: [.5, .6], top: .8, bot: .55 }); }), { capEnd: 'sign' });
    for (let i = 0; i < 7; i++) { const z = -.1 + i * .72, [w, h] = hull(z), T = w / 2 * .8, B = w / 2 * .5, y0 = C - h / 2, y1 = C + h / 2; k.m('foe'); for (const s of [1, -1]) { k.bar([s * B, y0, z], [s * w / 2, C - .2, z], .14); k.bar([s * w / 2, C - .2, z], [s * T, y1, z], .14); } k.bar([-T, y1, z], [T, y1, z], .14); k.box(B * 2, .1, .14, { at: [0, y0, z] }); }
    k.m('steel').bar([0, C + 1.05, -.6], [0, C + .32, 4.8], .14); k.m('foe2').box(.3, .3, 5.4, { at: [0, C - .8, 2.1] }); k.m('sign').box(1.5, .2, 4, { at: [0, C - .5, 1.6] });
    k.mirror(k => { k.m('steel').bar([1.8, C - .2, -.6], [.3, C - .1, 4.8], .12); k.m('stripe').box(1, .7, 3.2, { at: [2, C - .1, -3], bevel: .2 }); k.m('foeMark').box(1.04, .1, .6, { at: [2, C + .25, -2.2] }).box(.16, .06, 2.8, { at: [.9, C + 1.04, -2.6] }); k.m('sign'); for (let i = 0; i < 4; i++) k.box(.3, .06, .3, { at: [.62, C + 1.05, -1.9 - i * .8 + (i > 1 ? -.3 : 0)] }); k.m('heat').cyl(.36, .46, .5, { axis: 'z', at: [2, C - .1, -4.8], n: 8 }); k.m('lampWarm').box(.1, .1, .1, { at: [1.3, C + 1.1, -1] }).box(.1, .1, .1, { at: [1.1, C + .95, 1.4] }); });
    k.m('stripe').box(1.3, .6, 1.8, { at: [0, C + 1.2, -3.2], bevel: .15, top: [.8, .8] }); k.m('foeGlass').box(1.1, .16, .1, { at: [0, C + 1.25, -2.4] }); k.m('ochre').box(1.5, .1, 1, { at: [0, C + 1.06, -1.4] }); k.m('gun').cyl(.4, .36, .14, { at: [0, C + 1.12, -1.4], n: 8 });
    k.m('concreteDark'); for (const z of [-4, -1.6, .8, 3]) k.box(2, 3, .4, { at: [0, 1.7, z], top: [.6, 1] });
    // flanks
    for (const s of ['+x', '-x']) on(k, s, k => {
      for (const z of BAYS) { win(k, [z, 4.15, 8.66], '+z', 4, .42, .28, .56); k.m('darksteel').box(1.9, .1, .12, { at: [z, 3.8, 8.7] }); }
      pipe(k, [[-6.2, 2.2, 8.86], [6.2, 2.2, 8.86]], .15, 'steel', 6); pipe(k, [[-6.2, 2.62, 8.82], [6.2, 2.62, 8.82]], .1, 'copper', 6);
      [-5.2, 5.2].forEach(x => { k.at([x, 1, 8.74], [PI / 2, 0, 0], k => louvre(k, 1.5, 1.1, 5, { h: .2 })); }); for (const x of [-2.6, 2.6]) { k.m('foe').box(1.6, 1.3, .34, { at: [x, .75, 8.8] }); door(k, x - .35, .1, 8.96); win(k, [x + .4, .95, 8.95], '+z', 2, .3, .2, .2); }
      warn(k, 0, 1.4, 8.8, 1.7, .2, 6); k.m('gun').box(1.6, 1.2, .1, { at: [0, .65, 8.78] }); k.m('sign').box(1.4, .5, .08, { at: [0, .32, 8.82] }); k.m('steel').box(1.6, .66, .1, { at: [0, .95, 8.84] }); k.m('foeDark').box(1.8, .12, .4, { at: [0, 1.6, 8.9] }); for (const x of [-3.9, -1.3, 1.3, 3.9]) { k.m('foeDark').box(.3, .1, .24, { at: [x, 3.3, 9] }); k.m('lampWarm').box(.22, .16, .06, { at: [x, 3.2, 9.04] }); }
    });
    // back: extract plant
    k.m('foe2').prism([[8.6, 0], [8.6, 4.95], [6.35, 6.85], [3.3, 7.15], [-3.3, 7.15], [-6.35, 6.85], [-8.6, 4.95], [-8.6, 0]], -6.62, -6.2, { axis: 'z' });
    on(k, '-z', k => {
      k.m('concrete2').box(17, 1.7, .3, { at: [0, .85, 6.62] }); k.m('foeMark').box(12.6, .4, .1, { at: [0, 5.6, 6.66] }); for (const x of [-4, 0, 4]) win(k, [x, 6.25, 6.62], '+z', 5, .5, .3, .4); k.m('steel').box(17, .22, .3, { at: [0, 4.95, 6.66] });
      for (const x of [-5.7, 5.7]) { k.at([x, 3.3, 6.6], [PI / 2, 0, 0], k => louvre(k, 3.4, 2.4, 8, { h: .3 })); k.m('foe').box(3, 1.3, .6, { at: [x, .75, 6.7] }); win(k, [x, .95, 7], '+z', 4, .5, .28, .26); k.m('foeDark').box(3.5, .2, .3, { at: [x, 4.68, 6.8] }); k.m('lampWarm').box(3.2, .12, .08, { at: [x, 4.6, 6.98] }); k.m('sign').box(3.3, .12, .08, { at: [x, 1.92, 6.72] }); k.m('steel').cyl(.32, .32, 3.8, { at: [x + 2.1, 3.3, 6.74], n: 8 }); }
      for (const x of [-1.5, 1.5]) { k.m('foe').cyl(.62, .55, 4.4, { at: [x, 2.2, 6.62], n: 10 }); k.m('darksteel').cyl(.7, .7, .24, { at: [x, 1.2, 6.62], n: 10 }).cyl(.7, .7, .24, { at: [x, 3.4, 6.62], n: 10 }); pipe(k, [[x, 4.4, 6.62], [x, 5.3, 6.62], [x * .7, 6.3, 6.5]], .4, 'steel', 8); } k.m('foeDark').box(.9, 4.6, .1, { at: [0, 2.6, 6.8] }); k.m('signCold'); for (const x of [-.22, .22]) k.box(.16, 4.2, .1, { at: [x, 2.7, 6.84] }); door(k, 3.4, .1, 6.8);
    });
    k.mount('smoke1', [-4.6, 7.7, -2.6], [0, 1, 0]).mount('smoke2', [4.6, 7.7, 2.6], [0, 1, 0]);
    k.part('door', { pivot: [0, .22, 6.36] }); k.at([0, .22, 6.36], k => { leaf(k, 4.56, 2.45, 6); warn(k, 0, .14, .18, 4.5, .2, 12); });
    k.part('door2', { pivot: [0, 2.6, 6.16] }); k.at([0, 2.6, 6.16], k => leaf(k, 4.56, 2.4, 6));
    k.part('crane', { pivot: [0, 6.1, 0] }).m('hazard').box(6.9, .26, .2, { at: [0, 6.45, -.3] }).box(6.9, .26, .2, { at: [0, 6.45, .3] }); k.m('foe').box(.7, .4, .9, { at: [-.9, 6.6, 0] }); k.m('steel').box(.08, .7, .08, { at: [-.9, 6.1, 0] }); k.m('foeDark').box(.3, .24, .3, { at: [-.9, 5.75, 0] }); k.m('lampWarm').box(.4, .08, .4, { at: [1.2, 6.3, 0] }); k.mount('tip', [-.9, 5.5, 0], [0, -1, 0]);
    return { anim(e, P, t) { const o = openOf(e, .8), r = runOf(e, t); P.door.y = 4.8 * o; P.door2.y = 2.4 * o; P.crane.z = 1.5 * Math.sin(r * .22) + 2.3; } };
  },

  // ------------------------------------------------------------------ launch complex: gantry, vehicle, flame trench
  launchtower(k) {
    const X = -2.4, R = 1.2, LV = Array.from({ length: 9 }, (_, i) => 2.8 + i * 1.6);
    // pedestal in two halves with the trench between them
    k.m('concreteDark').box(8, .16, 8, { at: [0, .08, 0] }); k.m('concrete2').prism([[-4, -3.2], [-3.2, -4], [.1, -4], [.1, 4], [-3.2, 4], [-4, 3.2]], .16, 1.2, { bevel: .12 }).prism([[2.3, -4], [3.4, -4], [4, -3.4], [4, 3.4], [3.4, 4], [2.3, 4]], .16, 1.2, { bevel: .12 });
    k.m('heat').prism([[0, 1.05], [3.9, .2], [-3.9, .2]], .12, 2.28, { axis: 'x' }); k.m('gun'); for (let i = 0; i < 4; i++) for (const s of [1, -1]) k.box(2.1, .07, .12, { at: [R, .88 - i * .19, s * (1 + i * .85)], rot: [s * .215, 0, 0] });
    for (const x of [.1, 2.3]) { k.m('hazard').box(.12, .06, 7.7, { at: [x + (x < 1 ? -.1 : .1), 1.22, 0] }); for (const s of [1, -1]) k.m('lampWarm').box(.06, .1, 1.6, { at: [x + (x < 1 ? .03 : -.03), .8, s * 2.8] }); }
    k.m('foeDark').box(2.6, .3, .5, { at: [R, 1.3, 1.05] }).box(2.6, .3, .5, { at: [R, 1.3, -1.05] }); k.m('foe'); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(.36, .9, .36, { at: [R + a * 1.02, 1.75, b * 1.02], top: [.6, .6], shift: [-a * .14, -b * .14] });
    k.m('stripe'); for (const x of [-3.75, -.35, 2.75]) k.box(.1, .05, 6, { at: [x, 1.21, 0] }); k.m('foeMark').box(1.6, .05, .5, { at: [-2.4, 1.215, 1.9] }).box(1.6, .05, .5, { at: [-2.4, 1.215, -1.9] });
    // pedestal plant
    for (const z of [-2.9, 2.9]) { k.m('white').ball(.62, { n: 10, at: [-3, 2.05, z] }); k.m('darksteel').cyl(.5, .42, .5, { n: 8, at: [-3, 1.4, z] }); hoop(k.m('foeMark'), .6, .66, 1.98, 2.1, 10, {}); }
    k.m('foe2').box(1, .8, 1.5, { at: [3.25, 1.6, -2.4], bevel: .1 }); win(k, [3.77, 1.7, -2.4], '+x', 3, .36, .22, .26); win(k, [3.25, 1.7, -1.63], '+z', 2, .36, .22, .26); k.at([3.25, 2, -2.4], k => fan(k, .32, .18)); k.m('foe').box(.7, .5, 1.1, { at: [3.3, 1.45, 1.4], bevel: .1 });
    k.m('steel').cyl(.09, .07, 1, { n: 6, at: [3, 1.7, 2.8] }); k.at([3, 2.1, 2.8], [0, PI / 4, 0], k => { k.m('foeDark').box(.6, .3, .2, { at: [0, .05, 0] }); k.m('lampWarm').box(.5, .2, .06, { at: [0, .03, .11] }); });
    pipe(k, [[-3, 1.35, 2.9], [-1.4, 1.35, 2.9], [-1.4, 1.35, .7], [-1.4, 3, .7]], .11, 'steel', 6); pipe(k, [[-3, 1.35, -2.9], [-1.4, 1.35, -2.9], [-1.4, 1.35, -.7]], .11, 'copper', 6);
    rail(k, [[-3.8, 1.2, 1.5], [-3.8, 1.2, -1.5]], .24, 1); on(k, '-x', k => { win(k, [0, .75, 4.0], '+z', 5, .5, .28, .18); door(k, 2.2, .16, 3.98); door(k, -2.2, .16, 3.98); }); on(k, '+x', k => { warn(k, 0, .8, 4, 4, .18, 12); door(k, 1.6, .16, 3.98); });
    // gantry
    for (const a of [-.8, .8]) for (const b of [-.8, .8]) k.m('foe').box(.2, 14.4, .2, { at: [X + a, 8.4, b] });
    k.m('foe2').box(.7, 14, .7, { at: [X - .25, 8.2, 0] }); LV.forEach((y, i) => {
      k.m('steel').box(1.95, .1, 1.95, { at: [X, y, 0] }); k.m('foe'); const y0 = y - 1.6; for (const s of [-.8, .8]) { const f = i & 1 ? 1 : -1; k.bar([X - .8 * f, y0, s], [X + .8 * f, y, s], .1); k.bar([X + s, y0, .8 * f], [X + s, y, -.8 * f], .1); }
      k.m(i % 3 === 1 ? 'lampCold' : 'lampWarm').box(.5, .07, .07, { at: [X + .3, y - .1, .95] }).box(.07, .07, .5, { at: [X + .95, y - .1, -.3] }); if (i % 2 === 0) rail(k, [[X + .95, y + .05, -.95], [X + .95, y + .05, .95], [X - .95, y + .05, .95]], .22, .95);
    });
    k.m('foeMark').box(1.86, .5, 1.86, { at: [X, 12, 0] }); k.m('copper').cyl(.08, .08, 13, { n: 6, at: [X + .45, 7.8, .62] }).cyl(.08, .08, 13, { n: 6, at: [X + .45, 7.8, -.62] }); k.m('energy').box(.12, 11, .12, { at: [X - .62, 8, .4] }).box(.12, 11, .12, { at: [X - .62, 8, -.4] });
    // machine house and mast on top
    k.m('foe2').box(2, .8, 2, { at: [X, 16, 0], bevel: .14 }); win(k, [X + 1, 16.05, 0], '+x', 4, .36, .2, .24); win(k, [X, 16.05, 1], '+z', 4, .36, .2, .24); k.m('steel').cyl(.07, .03, 1, { n: 5, at: [X, 16.6, -.5] }); k.m('lampRed').box(.16, .16, .16, { at: [X, 16.5, 0] });
    k.mount('smoke1', [R, 9.9, .8], [0, 0, 1]).mount('smoke2', [R, .8, 3.6], [0, .3, 1]).mount('smoke3', [-3, 2.7, 2.9], [0, 1, 0]);
    // the vehicle
    k.part('rocket', { pivot: [R, 1.5, 0] }); k.at([R, 0, 0], k => {
      const st = (r0, r1, y0, y1, m) => k.m(m).cyl(r0, r1, y1 - y0, { n: 16, at: [0, (y0 + y1) / 2, 0] });
      st(.72, .72, 1.95, 7.2, 'white'); st(.76, .76, 7.2, 7.75, 'foeDark'); st(.72, .6, 7.75, 8.1, 'foeMark'); st(.6, .6, 8.1, 9.9, 'white'); st(.6, .74, 9.9, 10.15, 'foeDark'); st(.74, .74, 10.15, 11, 'foe'); st(.74, .42, 11, 11.8, 'foe'); st(.42, .06, 11.8, 12.35, 'foeMark'); st(.75, .75, 4.4, 4.95, 'foeMark'); st(.74, .74, 2.5, 2.62, 'foeDark'); st(.62, .62, 8.9, 9.02, 'foeDark'); st(.74, .74, 6.1, 6.2, 'foeDark');
      st(.4, .56, 1.95, 1.4, 'heat');
      for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, PI / 4 + i * PI / 2, 0], k => { k.m('stripe').cyl(.32, .32, 3.9, { n: 10, at: [0, 3.95, .95] }); k.m('foeMark').cyl(.32, .05, .8, { n: 10, at: [0, 6.3, .95] }); k.m('foeDark').cyl(.34, .34, .3, { n: 10, at: [0, 2.3, .95] }).cyl(.335, .335, .14, { n: 10, at: [0, 5.2, .95] }); k.m('heat').cyl(.3, .2, .4, { n: 8, at: [0, 1.8, .95] }); k.m('foe2').box(.16, .5, .4, { at: [0, 5.5, .8] }); });
      for (const a of [0, PI / 2, PI, -PI / 2]) k.at([0, 0, 0], [0, a, 0], k => { k.m('foe2').box(.1, 5, .1, { at: [0, 4.6, .72] }); k.m('foe').prism([[.7, 1.9], [1.35, 1.7], [1.35, 2.3], [.7, 3.1]], -.05, .05, { axis: 'x' }); });
      k.mount('ex', [0, 1.3, 0], [0, -1, 0]);
    });
    // swing arms: hinge on the gantry corner, reach the vehicle
    [[3.6, .5], [6.6, -.5], [9.4, .5]].forEach(([y, z], i) => {
      k.part('arm' + (i + 1), { pivot: [X + .95, y, z] }); const L = i === 2 ? 2 : 1.86; k.m('foeDark').cyl(.15, .15, .8, { n: 8, at: [X + 1, y, z] }); k.m('ochre'); for (const [a, b] of [[.18, .16], [.18, -.16], [-.18, .16], [-.18, -.16]]) k.box(L, .08, .08, { at: [X + .95 + L / 2, y + a, z + b] }); k.m('foe'); for (let j = 0; j < 4; j++) { const x0 = X + 1 + j * L / 4; for (const b of [.16, -.16]) k.bar([x0, y + (j & 1 ? .18 : -.18), z + b], [x0 + L / 4, y + (j & 1 ? -.18 : .18), z + b], .06); }
      k.m('steel').box(L, .05, .26, { at: [X + .95 + L / 2, y - .2, z] }); k.m('foe2').box(.34, .62, .6, { at: [X + .9 + L, y, z * .8], bevel: .08 }); k.m('lampWarm').box(.36, .1, .3, { at: [X + .9 + L, y + .3, z * .8] }); k.m('rubber').tube(arc([X + 1, y - .2, z], [X + .9 + L, y - .2, z], [0, -.35, 0], 5), .06, { n: 5 });
    });
    k.part('lift', { pivot: [X + .5, 2, 0] }).m('hazard').box(.55, .7, .7, { at: [X + .5, 2, 0] }); k.m('lampWarm').box(.1, .3, .5, { at: [X + .76, 2.05, 0] });
    k.part('jib', { pivot: [X, 16.5, 0] }).m('foe').cyl(.4, .4, .3, { n: 8, at: [X, 16.5, 0] }); k.m('foe').truss([X - 1.5, 16.62, 0], [X + 3.9, 16.62, 0], .34, { t: .09, step: .7 }); k.m('foeDark').box(.8, .5, .6, { at: [X - 1.3, 16.5, 0] }); k.m('steel').box(.06, 1.5, .06, { at: [X + 3.5, 15.75, 0] }); k.m('hazard').box(.24, .26, .2, { at: [X + 3.5, 15, 0] }); k.m('foeMark').box(.8, .48, .48, { at: [X + 3.5, 16.62, 0] });
    return { anim(e, P, t) { const o = ease(openOf(e, 0)), r = runOf(e, t); P.arm1.ry = o * 1.9; P.arm2.ry = -o * 1.9; P.arm3.ry = o * 1.9; P.lift.y = 11.6 * ease(wave(r * .035) * 1.3 - .15); P.jib.ry = .5 * Math.sin(r * .11) - .2; P.rocket.y = e.lift || 0; } };
  },

  // ------------------------------------------------------------------ energy spire
  spire(k) {
    const oct = (r, c = .3) => { const q = r * (1 - c); return [[r, -q], [r, q], [q, r], [-q, r], [-r, q], [-r, -q], [-q, -r], [q, -r]]; };
    k.m('concreteDark').prism(oct(3), 0, .5, { bevel: .1 }); k.m('concrete2').prism(oct(2.7), .5, 1.5, { bevel: .2 }); k.m('foe2').prism(oct(2), 1.5, 3.2, { bevel: .3 }); k.m('foe').prism(oct(1.7, .35), 3.2, 4.4, { bevel: .4 }); k.m('energy').prism(oct(2.03, .34), 2.2, 2.34); k.m('energy').prism(oct(1.5, .35), 4.3, 4.5); k.m('foe2').prism(oct(1.46, .35), 4.45, 4.9, { bevel: .16 });
    for (const s of SIDES) on(k, s, k => {
      // buttress fin with its feeder
      k.m('concrete2').prism([[1.2, .4], [3, .4], [3, 1.5], [2.5, 3.2], [1.5, 5.2], [1.2, 5.2]], -.42, .42, { axis: 'x' }); k.m('foe').prism([[2, .4], [3.08, .4], [3.08, 1.6], [2.58, 3.3], [1.55, 5.4], [1.1, 5.4], [2.3, 3]], -.2, .2, { axis: 'x' }); k.m('energy').bar([0, 1.7, 3.05], [0, 3.2, 2.62], .14); k.bar([0, 3.35, 2.56], [0, 5.1, 1.72], .14); k.m('foeMark').box(.86, .3, .5, { at: [0, 1.35, 2.84] });
      k.m('steel').box(.24, .3, .9, { at: [0, 5.4, 1.3] });
    });
    for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, PI / 4 + i * PI / 2, 0], k => { k.m('foe').box(1.1, .9, .7, { at: [0, 1.9, 2.25], bevel: .12 }); k.at([0, 2.3, 2.25], k => fan(k, .3, .14)); k.m('steel').cyl(.13, .13, 2, { n: 6, at: [.4, 3.2, 1.9] }).cyl(.13, .13, 2, { n: 6, at: [-.4, 3.2, 1.9] }); door(k, 0, .5, 2.66, 'lampCold'); });
    // glowing core inside four armour blades; they taper and open toward the crown
    k.m('signCold').cyl(1.02, .62, 13, { n: 8, at: [0, 11, 0], flat: true }); k.m('foe2'); for (let i = 0; i < 15; i++) { const y = 5.6 + i * .8, q = 1.06 - (y - 4.5) * .03; k.cyl(q + .04, q + .04, .16, { n: 8, flat: true, open: true, at: [0, y, 0] }); }
    const B = [[4.4, 1.42, .74], [8.6, 1.24, .6], [12.6, 1.08, .48], [16.4, .94, .38], [17.8, 1.24, .3], [19.8, .74, .07]]; // y, distance of the outer face, half width
    for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, i * PI / 2, 0], k => {
      for (let j = 0; j + 1 < B.length; j++) { const [y0, d0, w0] = B[j], [y1, d1, w1] = B[j + 1], q = (y, d, w) => [[w, y, d - .42], [w, y, d - .12], [w * .5, y, d], [-w * .5, y, d], [-w, y, d - .12], [-w, y, d - .42]], a = q(y0, d0, w0), b = q(y1 - (j < 4 ? .12 : 0), d1, w1); k.m(j & 1 ? 'foe' : 'steel'); for (let n = 0; n < 6; n++) { const l = (n + 1) % 6; k.face([a[l], a[n], b[n], b[l]]); } k.face([...b].reverse()); k.face(a); }
      k.m('foeMark').box(.62, .6, .1, { at: [0, 7.3, 1.3], rot: [-.04, 0, 0] }).box(.36, .5, .1, { at: [0, 16.9, 1.06], rot: [.25, 0, 0] }); k.m('steel').box(1.1, .24, .3, { at: [0, 8.55, 1.16] }).box(.9, .24, .3, { at: [0, 12.55, 1] }).box(.7, .24, .3, { at: [0, 16.35, .86] });
    });
    for (const y of [6.4, 10.4, 14.6]) { const r = 1.42 - (y - 6.4) * .045; hoop(k.m('darksteel'), r * .5, r + .03, y - .16, y + .16, 8); for (const s of SIDES) on(k, s, k => k.m('foe2').box(.24, .24, .5, { at: [0, y, r + .13] })); }
    k.m('lampRed').box(.16, .3, .16, { at: [0, 19.45, 0] }); k.m('steel').cyl(.06, .03, 2, { n: 5, at: [0, 18.9, 0] }); k.m('energy').ball(.36, { n: 8, flat: true, at: [0, 18, 0], scale: [1, 1.5, 1] });
    k.mount('arc1', [0, 19.9, .5], [0, 1, 0]).mount('arc2', [0, 7.9, 2.6], [0, 0, 1]).mount('smoke1', [1.6, 2.6, 1.6], [0, 1, 0]).mount('smoke2', [-1.6, 2.6, -1.6], [0, 1, 0]);
    // lattice rings float round the shaft
    [[7.9, 2.85, .7, 3], [11.8, 2.35, .6, 4], [15.4, 1.85, .5, 3]].forEach(([y, r, h, n], i) => {
      k.part('ring' + (i + 1), { pivot: [0, y, 0] }); k.at([0, y, 0], k => { for (let j = 0; j < n; j++) { const a = j * TAU / n, b = a + TAU / n * .8; k.m('steel'); for (const s of [1, -1]) hoop(k, r - .3, r, s * h / 2 - .09, s * h / 2 + .09, 7, { a0: a, a1: b }); hoop(k, r - .2, r - .1, -.1, .1, 7, { a0: a, a1: b, m: 'signCold' }); for (let q = 0; q <= 7; q++) { const c = a + (b - a) * q / 7; k.m(q % 7 ? 'steel' : 'foeMark').box(q % 7 ? .1 : .34, h + (q % 7 ? 0 : .2), q % 7 ? .22 : .32, { at: [Math.sin(c) * (r - .12), 0, Math.cos(c) * (r - .12)], rot: [0, c, 0] }); } } });
    });
    return { anim(e, P, t) { const r = runOf(e, t); P.ring1.ry = r * .5; P.ring2.ry = -r * .75; P.ring3.ry = r * 1.1; P.ring1.y = .14 * Math.sin(r * .9); P.ring2.y = .14 * Math.sin(r * .9 + 1.5); P.ring3.y = .12 * Math.sin(r * .9 + 3); P.ring2.rx = .09; P.ring3.rx = -.12; } };
  },

  // ------------------------------------------------------------------ OBJECTIVE: energy-field node
  energynode(k) {
    const ngon = (r, n, p = 0) => Array.from({ length: n }, (_, i) => [Math.sin(p + i / n * TAU) * r, Math.cos(p + i / n * TAU) * r]), O = PI / 8;
    k.m('concrete2').prism(ngon(2.46, 8, O), 0, .4, { bevel: .1 }); k.m('foe').prism(ngon(2.1, 8, O), .4, 1.2, { bevel: .2 }); k.m('signCold').prism(ngon(1.9, 8, O), 1.14, 1.27); k.m('foe2').prism(ngon(1.8, 8, O), 1.24, 1.75, { bevel: .2 }); hoop(k.m('steel'), .62, 1.1, 1.7, 1.86, 12); k.m('energy').cyl(.6, .5, .3, { n: 8, flat: true, at: [0, 1.8, 0] });
    for (let i = 0; i < 4; i++) k.at([0, 0, 0], [0, PI / 4 + i * PI / 2, 0], k => { k.m('foe').box(1.2, .8, .56, { at: [0, .76, 1.95], bevel: .1 }); k.m('foeDark').box(.84, .36, .1, { at: [0, .78, 2.23] }); k.m('energy').box(.62, .12, .08, { at: [0, .8, 2.27] }); k.m('foeMark').box(1.24, .12, .4, { at: [0, 1.11, 1.98] }); k.m('steel').cyl(.12, .12, .5, { axis: 'z', n: 6, at: [.45, .34, 2.1] }).cyl(.12, .12, .5, { axis: 'z', n: 6, at: [-.45, .34, 2.1] }); });
    // four armour claws on the axes, so that the crystal is always seen between two of them; three tear off
    for (let i = 0; i < 4; i++) { const a = [PI, 0, PI / 2, -PI / 2][i]; if (i) k.part('claw' + i, { pivot: [Math.sin(a) * 1.8, 1, Math.cos(a) * 1.8], breakAt: [0, .35, .6, .8][i] }); k.at([0, 0, 0], [0, a, 0], k => {
      k.m('steel').prism([[1.5, .9], [2.2, .5], [2.28, 1.3], [2.14, 2.2], [1.5, 3], [1.7, 2.2], [1.76, 1.6]], -.3, .3, { axis: 'x' }); k.m('foe').prism([[2.1, .3], [2.32, .4], [2.42, 1.3], [2.26, 2.3], [1.86, 2.85], [2, 2.1], [2.1, 1.4]], -.48, .48, { axis: 'x' }); k.m('foeMark').box(1, .4, .1, { at: [0, 1.75, 2.36], rot: [-.17, 0, 0] });
      k.m('signCold').bar([0, 1.75, 1.72], [0, 2.5, 1.6], .2); k.m('foeDark').box(.44, .3, .4, { at: [0, 2.95, 1.5], rot: [-.6, 0, 0] }); k.m('energy').ball(.17, { n: 6, at: [0, 3.08, 1.36] });
    }); } k.part('body');
    k.mount('arc1', [0, 3.1, 1.3], [0, .4, -1]).mount('arc2', [0, 3.1, -1.3], [0, .4, 1]).mount('smoke1', [1, 1.8, 1], [0, 1, 0]);
    // crystal: facets of different brightness, a small cluster round one great shard
    k.part('core', { pivot: [0, 3.8, 0], breakAt: .95 }); const shard = (r, y0, y1, y2, y3) => { const M = ['signCold', 'energy', 'signCold', 'signCold', 'energy', 'signCold']; for (let i = 0; i < 6; i++) { const p = (j, q, y) => [Math.sin(j / 6 * TAU) * q, y, Math.cos(j / 6 * TAU) * q], n = i + 1; k.face([[0, y0, 0], p(n, r * .8, y1), p(i, r * .8, y1)], { m: M[(i + 2) % 6] }); k.face([p(i, r * .8, y1), p(n, r * .8, y1), p(n, r, y2), p(i, r, y2)], { m: M[i] }); k.face([p(i, r, y2), p(n, r, y2), [0, y3, 0]], { m: M[(i + 3) % 6] }); } };
    shard(.9, 2.1, 2.9, 4, 5.55); for (let i = 0; i < 3; i++) k.at([0, 0, 0], [0, i * TAU / 3, 0], k => k.at([0, 2.5, .42], [.42, .3, 0], k => shard(.32, -.2, .1, .9, 1.6)));
    const ring = (name, r, w, h, n, b, m) => { k.part(name, { pivot: [0, 3.8, 0], breakAt: b }); k.at([0, 3.8, 0], k => { for (let j = 0; j < n; j++) { const a = j * TAU / n, z = a + TAU / n * .78; sweep(k, [[r - w, -h * .3], [r - w * .3, -h / 2], [r, -h * .2], [r, h * .2], [r - w * .3, h / 2], [r - w, h * .3]], 5, { a0: a, a1: z, m, mats: [null, null, 'signCold', null, null, 'signCold'] }); k.m('foeMark').box(.2, h * 1.35, w * 1.1, { at: [Math.sin((a + z) / 2) * (r - w / 2), 0, Math.cos((a + z) / 2) * (r - w / 2)], rot: [0, (a + z) / 2, 0] }); } }); };
    ring('ringA', 2.2, .3, .4, 3, .5, 'steel'); ring('ringB', 1.55, .22, .26, 4, .7, 'stripe');
    return { anim(e, P, t) { const r = runOf(e, t); P.core.ry = r * .6; P.core.y = .08 * Math.sin(r * 1.7); P.ringA.ry = r * 1.1; P.ringA.rx = .2; P.ringB.ry = -r * 1.9; P.ringB.rz = .42; P.ringA.y = .1 * Math.sin(r * 1.1); } };
  },

  // ------------------------------------------------------------------ automated weapons works: the line runs in an open canyon between two machine halls
  fabhall(k) {
    const ST = [-3.9, -1.3, 1.3, 3.9], MID = [-5.2, -2.6, 0, 2.6, 5.2], Y = 2.5;
    k.m('concreteDark').box(15.9, .2, 8.9, { at: [0, .1, 0] }); k.m('concrete2').box(13.6, 1.2, 4.6, { at: [0, .8, 0] }); k.m('concrete').box(13.4, .1, 4.5, { at: [0, 1.44, 0] });
    // conveyor
    k.m('foe2').box(13.4, 1.1, 1.2, { at: [0, Y - .6, 0] }); k.m('gun').box(13.4, .08, .92, { at: [0, Y - .05, 0] }); for (const s of [1, -1]) { k.m('hazard').box(13.4, .1, .12, { at: [0, Y, s * .54] }); k.m('lampWarm').box(13, .08, .06, { at: [0, Y - .3, s * .62] }); k.m('sign').box(13, .06, .24, { at: [0, 1.5, s * 1.15] }); } k.m('steel'); for (let i = 0; i < 20; i++) k.box(.14, .04, .88, { at: [-6.5 + i * .68, Y, 0] });
    for (const x of ST) { // process portals; the work changes its shape inside them
      k.m('foe'); for (const s of [1, -1]) k.box(.94, 1.4, .34, { at: [x, Y + .4, s * .72], bevel: .06 }); k.m('steel').box(.98, .3, 1.8, { at: [x, Y + 1.12, 0], bevel: .08 }); k.m('foeMark').box(.4, .06, 1.6, { at: [x, Y + 1.27, 0] }); for (const s of [1, -1]) k.m(x < 0 ? 'sign' : 'signCold').box(.06, .12, 1, { at: [x + s * .49, Y + 1.02, 0] });
    }
    // the two machine halls
    for (const [s, f] of [['+z', 1], ['-z', -1]]) on(k, s, k => {
      k.m('concrete2').box(15, 1.3, 2, { at: [0, .8, 3.3] }); k.m('foe').box(14.8, 2.3, 1.8, { at: [0, 2.5, 3.3] }); k.m('plaster').box(13.4, 1.9, .06, { at: [0, 2.5, 2.38] }); k.m('lampWarm').box(13, .1, .06, { at: [0, 3.4, 2.34] }); k.m('roof').box(15, .16, 2.1, { at: [0, 3.7, 3.3] }); k.m('steel').box(15.1, .2, .16, { at: [0, 3.8, 4.32] }).box(13.5, .3, .16, { at: [0, 3.75, 2.24] }); k.m('foeMark').box(14.96, .26, .08, { at: [0, 3.36, 4.22] });
      for (let i = 0; i < 7; i++) { const x = -7.2 + i * 2.4; k.m('concrete').box(.5, 3.5, .5, { at: [x, 1.8, 4.2], top: [.8, .5], shift: [0, -.1] }); }
      for (let i = 0; i < 6; i++) { const x = -6 + i * 2.4; if (i === 1 || i === 4) { k.m('foeDark').box(1.7, 2, .1, { at: [x, 1.2, 4.3] }); k.m('foe'); for (let j = 0; j < 6; j++) k.box(1.5, .24, .08, { at: [x, .5 + j * .32, 4.36] }); warn(k, x, 2.28, 4.36, 1.7, .16, 7); } else { win(k, [x, 2.7, 4.22], '+z', 4, .42, .3, .5); if (i === 0 || i === 3) k.at([x, .95, 4.28], [PI / 2, 0, 0], k => louvre(k, 1.5, .9, 4, { h: .16 })); else { door(k, x - .4, .2, 4.32); k.m('foe2').box(.7, .8, .3, { at: [x + .4, .6, 4.35], bevel: .06 }); } } }
      if (f > 0) { flood(k, -5, 3.56, 4.5); flood(k, 5, 3.56, 4.5); flood(k, 0, 3.56, 4.5, 'energy'); } else { for (const x of [-5, 0, 5]) flood(k, x, 3.5, 4.5, 'lampWarm', .6); }
      for (let i = 0; i < 5; i++) { const x = -5.4 + i * 2.7; if (i % 2) k.at([x, 3.77, 3.25], k => louvre(k, 2, 1.4, 6, { h: .34 })); else { k.m('darksteel').box(2, .1, 1.5, { at: [x, 3.82, 3.25] }); for (const q of [-.5, .5]) k.at([x + q, 3.85, 3.25], k => fan(k, .42, .26)); } }
      pipe(k, [[-6.8, 3.98, 2.5], [6.8, 3.98, 2.5]], .11, f > 0 ? 'copper' : 'steel', 6);
    });
    // glazing frames over the canyon
    k.m('foe'); for (let i = 0; i < 6; i++) { const x = -6.5 + i * 2.6, p = [[-2.25, 3.9], [-1.5, 4.5], [1.5, 4.5], [2.25, 3.9]]; for (let j = 0; j < 3; j++) k.bar([x, p[j][1], p[j][0]], [x, p[j + 1][1], p[j + 1][0]], .11); } for (const s of [1, -1]) k.m('foe').box(13.4, .14, .16, { at: [0, 4.5, s * 1.5] });
    // furnace house (right end) and dispatch house (left end)
    k.m('foe').box(1.5, 4.6, 6, { at: [-7.2, 2.4, 0], bevel: .2 }); k.m('foe2').box(1.6, .3, 5, { at: [-7.2, 4.75, 0], bevel: .08 }); k.m('lampWarm').box(.08, .9, 1.1, { at: [-6.44, 2.95, 0] }); k.m('heat').box(.3, .2, 1.6, { at: [-6.4, 3.5, 0] }).box(.3, 1.2, .2, { at: [-6.4, 3, .7] }).box(.3, 1.2, .2, { at: [-6.4, 3, -.7] });
    for (const z of [-1.7, 0, 1.7]) { k.m('foe').cyl(.42, .34, .9, { n: 10, at: [-7.2, 5.05, z], cap: 'gun' }); k.m('foeMark').cyl(.4, .39, .14, { n: 10, at: [-7.2, 5.2, z] }); k.m('sign').cyl(.22, .22, .05, { n: 8, at: [-7.2, 5.5, z] }); }
    on(k, '-x', k => { k.m('heat').box(3.6, 1.5, .3, { at: [0, 1.2, 7.9], bevel: .1 }); k.m('gun').box(3.2, 1.1, .1, { at: [0, 1.15, 8.04] }); k.m('sign'); for (let i = 0; i < 6; i++) k.box(.34, .8, .08, { at: [-1.25 + i * .5, 1.1, 8.08] }); for (const x of [-2.3, 2.3]) k.m('steel').cyl(.24, .24, 4, { n: 8, at: [x, 2.2, 7.9] }); k.m('foeMark').box(4, .3, .08, { at: [0, 3.9, 7.97] }); win(k, [0, 3, 7.95], '+z', 6, .5, .3, .3); door(k, 3.4, .2, 7.42); door(k, -3.4, .2, 7.42); });
    k.m('foe').box(1.5, 3.9, 6, { at: [7.2, 2.05, 0], bevel: .2 }); k.m('steel').box(1.2, .8, 3, { at: [7.2, 4.3, 0], bevel: .15 }); k.at([7.2, 4.65, 0], k => louvre(k, .9, 2.4, 7, { h: .26 })); win(k, [7.82, 4.3, 0], '+x', 6, .42, .24, .3, { m: 'windowCold' }); win(k, [6.58, 4.3, 0], '-x', 6, .42, .24, .3, { m: 'windowCold' });
    on(k, '+x', k => { k.m('foeDark').box(3.4, 2.6, .1, { at: [0, 1.5, 7.96] }); k.at([0, 1.1, 8], k => leaf(k, 3.2, 1.7, 5)); k.m('lampWarm').box(3, .16, .06, { at: [0, .95, 8] }); warn(k, 0, 3, 8, 3.4, .22, 10); win(k, [0, 3.32, 7.95], '+z', 9, .5, .3, .22); for (const x of [-1.85, 1.85]) { k.m('foeDark').box(.3, 2.7, .14, { at: [x, 1.55, 7.98] }); k.m('sign').box(.13, 2.4, .1, { at: [x, 1.55, 8.04] }); } door(k, 2.4, .2, 7.96); k.at([-2.35, 1.1, 7.9], [PI / 2, 0, 0], k => louvre(k, .9, 1.5, 6, { h: .16 })); k.m('foeMark').box(4.6, .2, .08, { at: [0, 3.66, 7.96] }); });
    k.mount('smoke1', [-7.2, 5.6, -1.7], [0, 1, 0]).mount('smoke2', [-7.2, 5.6, 1.7], [0, 1, 0]).mount('smoke3', [-7.2, 5.6, 0], [0, 1, 0]);
    // the work: billet, glowing hull, cooling hull, hull with turret, finished tank. All move one pitch, then jump back unseen
    k.part('line', { pivot: [0, Y, 0] }); const X0 = -6.5; k.at([X0, Y, 0], k => {
      k.m('lampWarm').box(.9, .3, .5, { at: [0, .2, 0], bevel: .06 }); k.at([2.6, 0, 0], k => { k.m('sign').box(1, .34, .6, { at: [0, .22, 0], bevel: .1, top: [.8, .8] }); k.m('lampWarm').box(.5, .1, .4, { at: [0, .4, 0] }); });
      k.at([5.2, 0, 0], k => { k.m('heat').box(1, .3, .62, { at: [0, .24, 0], bevel: .1, top: [.8, .8] }); k.m('sign').box(1.02, .08, .64, { at: [0, .16, 0] }).cyl(.2, .2, .06, { n: 8, at: [0, .42, 0] }); });
      for (const [i, fin] of [[3, 0], [4, 1]]) k.at([i * 2.6, 0, 0], k => { k.m('foe').box(1.05, .24, .5, { at: [0, .26, 0], bevel: .06, top: [.85, .85] }); k.m('tread').box(1.1, .22, .16, { at: [0, .15, .3] }).box(1.1, .22, .16, { at: [0, .15, -.3] }); if (fin) { k.m('foe').box(.5, .2, .42, { at: [-.05, .48, 0], bevel: .05, top: [.8, .8] }); k.m('gun').cyl(.045, .04, .6, { axis: 'x', n: 6, at: [.45, .5, 0] }); k.m('foeMark').box(.16, .05, .44, { at: [-.3, .56, 0] }); } });
    });
    // robot arms
    MID.forEach((x, i) => { const s = i % 2 ? -1 : 1, z = s * 1.65, n = i + 1; k.m('foeDark').cyl(.34, .3, .7, { n: 8, at: [x, 1.8, z] }); k.m('hazard').cyl(.33, .33, .1, { n: 8, at: [x, 2.12, z] });
      k.part('base' + n, { pivot: [x, 2.1, z] }).m('hazard').box(.44, .5, .44, { at: [x, 2.35, z], bevel: .08 }); k.at([x, 2.5, z], [s * -.35, 0, 0], k => { k.m('hazard').box(.24, 1.1, .28, { at: [0, .5, 0], bevel: .05 }); k.m('foeDark').cyl(.2, .2, .42, { axis: 'x', n: 8, at: [0, 1, 0] }); });
      const ez = z - s * .34, ey = 3.46; k.part('fore' + n, { parent: 'base' + n, pivot: [x, ey, ez] }).m('hazard').bar([x, ey, ez + s * .2], [x, ey - .1, ez - s * .95], .19); k.m('gun').bar([x, ey - .1, ez - s * .92], [x, ey - .42, ez - s * 1.02], .12); k.m('lampCold').box(.14, .12, .14, { at: [x, ey - .44, ez - s * 1.02] }); if (n < 4) k.mount(n > 1 ? 'tip' + n : 'tip', [x, ey - .48, ez - s * 1.02], [0, -1, 0]); });
    k.part('hoist', { pivot: [0, 4.2, 0] }).m('hazard').box(.16, .2, 4.2, { at: [-.24, 4.2, 0] }).box(.16, .2, 4.2, { at: [.24, 4.2, 0] }); k.m('foe').box(.6, .3, .5, { at: [0, 4.3, -1.2] });
    return { anim(e, P, t) { const r = runOf(e, t), c = r / 6, f = c - Math.floor(c), m = f < .3 ? .5 * ease(f / .3) : f < .7 ? .5 : .5 + .5 * ease((f - .7) / .3), w = ease((f - .24) / .1) * (1 - ease((f - .66) / .1)); P.line.x = 2.6 * m; for (let i = 1; i <= 5; i++) { const s = i % 2 ? 1 : -1; P['base' + i].ry = (1 - w) * (.7 + .1 * i) * s + w * .2 * Math.sin(r * 3 + i * 2); P['base' + i].rx = 0; P['fore' + i].rx = s * (-(1 - w) * .5 + w * .06 * Math.sin(r * 5 + i)); } P.hoist.x = 4.6 * Math.sin(r * .17); } };
  },

  // ------------------------------------------------------------------ dome reactor
  reactor(k) {
    const oct = (r, c) => { const q = r - c; return [[r, -q], [r, q], [q, r], [-q, r], [-r, q], [-r, -q], [-q, -r], [q, -r]]; }, DIAG = i => [0, PI / 4 + i * PI / 2, 0];
    k.m('concreteDark').prism(oct(4.5, .9), 0, .4, { bevel: .1 }); k.m('concrete2').prism(oct(4.1, 1), .4, 2.1, { bevel: .15 }); k.m('foe').cyl(3.75, 3.5, .7, { n: 24, at: [0, 2.4, 0] }); hoop(k.m('steel'), 3.2, 3.6, 2.7, 2.92, 24);
    // glowing vessel; armour petals leave slits between them
    const D = [[3.12, 3.04], [3.14, 4.5], [2.98, 5.5], [2.42, 6.55], [1.5, 7.35], [.95, 7.55]], I = D.map(([r, y]) => [r - .26, y - .12]); sweep(k, [[0, 2.8], [2.86, 2.8], ...I, [0, 7.45]], 16, { m: 'signCold' });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const g = .055 + j * .012, up = j === 1 ? .1 : 0, p = D[j], q = D[j + 1]; sweep(k, [I[j], [p[0], p[1] + up], q, I[j + 1]], 2, { a0: i * TAU / 8 + g, a1: (i + 1) * TAU / 8 - g, m: j === 0 ? 'foe2' : (i + j) % 4 ? 'steel' : 'foe' }); }
    hoop(k.m('foe'), 2.9, 3.36, 4.4, 4.66, 24); for (let i = 0; i < 16; i++) { const a = (i + .5) * TAU / 16; k.m('darksteel').box(.22, 1.6, .26, { at: [Math.sin(a) * 3.22, 3.7, Math.cos(a) * 3.22], rot: [0, a, 0] }); k.m('foeMark').box(.3, .2, .16, { at: [Math.sin(a) * 3.36, 4.53, Math.cos(a) * 3.36], rot: [0, a, 0] }); }
    hoop(k.m('foe'), .7, 1.45, 7.35, 7.75, 16); hoop(k.m('foeMark'), 1.2, 1.5, 7.48, 7.62, 16); k.m('steel').cyl(1, .8, .7, { n: 12, at: [0, 7.95, 0], cap: 'gun' }); hoop(k.m('foe'), .62, .86, 8.24, 8.42, 12); k.m('signCold').cyl(.5, .5, .1, { n: 8, at: [0, 8.28, 0] }); k.m('steel').cyl(.05, .03, .9, { n: 5, at: [.9, 8.3, 0] }); k.m('lampRed').box(.14, .14, .14, { at: [.9, 8.8, 0] });
    // cooling towers on the four sides with the primary loops
    SIDES.forEach((s, i) => on(k, s, k => {
      k.m('concrete').cyl(1.05, .84, 2.2, { n: 12, at: [0, 1.4, 3.6] }); k.m('foe').cyl(.8, .98, 1.1, { n: 12, at: [0, 3.05, 3.6], cap: 'gun' }); k.m('foeMark').cyl(.9, .92, .16, { n: 12, at: [0, 3.1, 3.6] });
      for (const q of [1, -1]) pipe(k, [[q * 1.3, 1.6, 3.8], [q * 1.3, 3.5, 3.72], [q * 1.05, 5.2, 3], [q * .8, 5.9, 2.4]], .24, q > 0 ? 'steel' : 'copper', 6); k.m('darksteel').box(3.2, .24, .4, { at: [0, 2.5, 3.8] });
      for (const q of [1, -1]) { k.m('foe').box(1.5, .9, .7, { at: [q * 2.3, 1.1, 4], bevel: .1 }); k.at([q * 2.3, 1.55, 3.95], k => fan(k, .28, .1)); win(k, [q * 2.3, 1.2, 4.35], '+z', 3, .4, .24, .26); door(k, q * 1.3, .4, 4.1); }
      k.mount('smoke' + (i + 1), [0, 3.8, 3.6], [0, 1, 0]);
    }));
    // gate blocks across the corners, blue light in the seams
    for (let i = 0; i < 4; i++) k.at([0, 0, 0], DIAG(i), k => {
      k.m('foe').box(2.7, 1.7, 1.4, { at: [0, 1.2, 4.55], bevel: .16 }); k.m('foe2').box(2.1, .9, 1.4, { at: [0, 2.3, 4.2], bevel: .14 }); k.m('signCold').box(1.6, .16, .08, { at: [0, 2.36, 4.91] }); k.m('foeMark').box(2.72, .22, .1, { at: [0, 1.7, 5.22] }); k.m('gun').box(1.3, .96, .1, { at: [0, .9, 5.23] }); k.m('steel'); for (let j = 0; j < 4; j++) k.box(1.2, .16, .08, { at: [0, .56 + j * .24, 5.28] }); warn(k, 0, 1.46, 5.26, 1.4, .13, 6);
      if (i) k.at([0, 2.74, 4.3], k => louvre(k, 1.5, .8, 4, { h: .2 })); else { k.m('steel').box(.12, .5, .12, { at: [0, 2.6, 4.9] }); k.m('foeDark').box(1, .24, .5, { at: [0, 2.86, 5.1] }); k.m('lampWarm').box(.84, .16, .08, { at: [0, 2.84, 5.36] }); }
    });
    SIDES.forEach((s, i) => on(k, s, k => { k.part('fan' + (i + 1), { pivot: [0, 3.62, 3.6] }).m('steel'); for (let j = 0; j < 3; j++) k.box(1.4, .05, .22, { at: [0, 3.65 + j * .003, 3.6], rot: [0, j * PI / 3, 0] }); k.m('foeMark').cyl(.18, .14, .14, { n: 8, at: [0, 3.69, 3.6] }); k.part('body'); }));
    return { anim(e, P, t) { const r = runOf(e, t); for (let i = 1; i <= 4; i++) P['fan' + i].ry = r * 2.4 + i; } };
  },

  // ------------------------------------------------------------------ command citadel
  citadel(k) {
    const tier = (w, d, y0, y1, z, m, t = .92) => k.m(m).box(w, y1 - y0, d, { at: [0, (y0 + y1) / 2, z], top: [t, t], bevel: .16 });
    k.m('concreteDark').box(13.92, .4, 11.92, { at: [0, .2, 0] }); tier(13.6, 11.6, .3, 3, 0, 'concrete2', .94); k.m('roof').box(12.5, .1, 10.6, { at: [0, 3, 0] }); tier(10.4, 8.6, 3, 4.8, -.6, 'concrete2', .92); k.m('roof').box(9.4, .1, 7.7, { at: [0, 4.82, -.6] }); tier(7.4, 6.6, 4.8, 8.2, -1, 'foe', .84);
    // command deck overhangs the tower
    k.m('foeDark').box(5.6, .4, 4.9, { at: [0, 8.3, -1] }); k.m('foe').box(7, .6, 6.1, { at: [0, 8.7, -1], bevel: .16 }); k.m('foeDark').box(6.5, .5, 5.6, { at: [0, 9.2, -1] }); k.m('foe').box(7, .4, 6.1, { at: [0, 9.6, -1], bevel: .16 }); k.m('foeMark').box(7.06, .14, 6.16, { at: [0, 8.72, -1] });
    win(k, [0, 9.2, 1.82], '+z', 14, .44, .34, .3); win(k, [0, 9.2, -3.82], '-z', 14, .44, .34, .3); win(k, [3.27, 9.2, -1], '+x', 12, .44, .34, .3); win(k, [-3.27, 9.2, -1], '-x', 12, .44, .34, .3);
    k.m('foe2').box(3.2, .7, 3, { at: [0, 10.05, -1], bevel: .16, top: [.8, .8] }); k.m('foe').cyl(.9, .7, .8, { n: 8, flat: true, at: [0, 10.7, -1] }); k.m('steel').truss([-1.9, 9.8, -2.7], [-1.9, 11.7, -2.7], .36, { w2: .16, t: .07, step: .5 }); k.m('lampRed').box(.14, .14, .14, { at: [-1.9, 11.8, -2.7] }); k.m('steel').cyl(.06, .03, 1.8, { n: 5, at: [2.2, 10.7, -3] }).cyl(.06, .03, 1.4, { n: 5, at: [2.6, 10.5, -2.6] }); k.m('white').ball(.5, { n: 10, half: true, at: [2.5, 9.8, 1.2] }); k.m('foe2').box(6.2, .06, .2, { at: [0, 9.82, .55] }).box(.2, .06, 5.2, { at: [1.75, 9.83, -1] }).box(.2, .06, 5.2, { at: [-1.75, 9.83, -1] }); for (const a of [1, -1]) for (const b of [1, -1]) k.m('lampRed').box(.12, .12, .12, { at: [a * 3.3, 9.86, -1 + b * 2.85] }); k.at([2.5, 9.8, -.6], k => louvre(k, 1, 1.4, 4, { h: .24 })); k.at([-2.3, 9.78, .8], k => fan(k, .45, .2));
    for (const s of SIDES) { const h = s[1] === 'z' ? 5.8 : 6.8, w = s[1] === 'z' ? 13 : 11, c = s === '+z' ? -1 : s === '-z' ? 1 : 0, sh = s[1] === 'x' ? (s === '+x' ? 1 : -1) : 0; on(k, s, k => {
      // lower tier: buttresses, slits
      const n = s[1] === 'z' ? 7 : 6; for (let i = 0; i < n; i++) { const x = -w / 2 + .3 + (w - .6) * i / (n - 1); if (s === '+z' && Math.abs(x) < 1.5) continue; k.m('concrete').prism([[h - .5, 0], [h + .2, 0], [h + .2, .9], [h - .25, 3.15], [h - .7, 3.15]], x - .28, x + .28, { axis: 'x' }); }
      for (let i = 0; i + 1 < n; i++) { const x = -w / 2 + .3 + (w - .6) * (i + .5) / (n - 1); if (s === '+z' && Math.abs(x) < 2) continue; win(k, [x, 2.2, h - .13], '+z', 3, .4, .16, .5); if (i % 2) k.at([x, 1, h - .06], [PI / 2, 0, 0], k => louvre(k, 1.1, .8, 4, { h: .14 })); else door(k, x, .4, h - .02); }
      // second tier: ribbed wall with a blue seam
      { const g = s === '+z' ? 3.7 : s === '-z' ? 4.9 : 5.2, gw = s[1] === 'z' ? 10 : 8, gs = s === '+x' ? .6 : s === '-x' ? -.6 : 0; for (let i = 0; i < 7; i++) { const x = gs - gw / 2 + .5 + (gw - 1) * i / 6; k.m('foe').box(.3, 1.6, .3, { at: [x, 3.85, g - .16], rot: [-.2, 0, 0] }); } k.m('signCold').box(gw - .9, .1, .1, { at: [gs, 4.4, g - .24] }); k.m('foeMark').box(gw - .9, .22, .1, { at: [gs, 3.5, g - .06], rot: [-.2, 0, 0] }); }
      // tower: deep fins with blue seams, red banners
      const f = (s[1] === 'z' ? 3.3 : 3.7), tw = s[1] === 'z' ? 7 : 6.2; for (const i of [-1, 1]) for (const q of [.24, .46]) { const x = i * tw * q + sh; k.m('concrete').prism([[f - .7, 4.8], [f + .42, 4.8], [f + .36, 5.6], [f - .3, 8.2], [f - .9, 8.2]], x - .2, x + .2, { axis: 'x' }); }
      k.at([sh, 0, 0], k => { for (const i of [-1, 1]) { k.m('foeMark').bar([i * tw * .35, 5.3, f - .02 + c], [i * tw * .35, 7.9, f - .44 + c], .5, { h: .1 }); } for (let j = 0; j < 4; j++) win(k, [0, 5.5 + j * .62, f - .06 - j * .1 + c], '+z', 5, .44, .24, .3); });
    }); }
    // tier roofs: plant, barbettes, landing pad
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = a * 5.7, z = b * 4.75; k.m('concrete').cyl(.92, .8, .5, { n: 8, flat: true, at: [x, 3.25, z] }); k.m('foe').box(.9, .4, 1, { at: [x, 3.65, z], bevel: .12, top: [.8, .8] }); k.m('foeEye').box(.3, .08, .06, { at: [x, 3.68, z + b * .49] }); k.m('gun').cyl(.07, .06, .9, { axis: 'z', n: 6, at: [x + .16, 3.7, z + b * .75] }).cyl(.07, .06, .9, { axis: 'z', n: 6, at: [x - .16, 3.7, z + b * .75] }); }
    k.mirror(k => { k.at([4.25, 4.85, -2.6], k => louvre(k, 1, 2, 6, { h: .3 })); k.at([4.25, 4.85, .2], k => fan(k, .42, .26)); k.at([4.25, 4.85, 1.4], k => fan(k, .42, .26)); pipe(k, [[5.9, 3.2, -3], [5.9, 3.2, 3]], .14, 'steel', 6); k.m('signCold').box(.14, .1, 6.4, { at: [5.45, 3.1, 0] }); k.m('darksteel').box(.34, .1, 6.6, { at: [5.45, 3.06, 0] }); });
    // front gate
    k.m('foe').box(4.6, 4.4, 1.2, { at: [0, 2.2, 5.5], bevel: .16, top: [.86, .8], shift: [0, -.1] }); k.m('foeDark').box(2.3, 2.5, .2, { at: [0, 1.6, 6.02] }); k.at([0, .4, 6.06], k => leaf(k, 2, 2.2, 4)); k.m('energy').box(.12, 2.3, .1, { at: [0, 1.6, 6.24] }); k.mirror(k => { k.m('energy').box(.16, 2.8, .12, { at: [1.55, 1.9, 6.1], rot: [-.04, 0, .03] }); k.m('foeMark').box(.5, 2.4, .1, { at: [1.95, 1.8, 6.1], rot: [-.04, 0, .03] }); }); k.m('foeMark').box(2.4, .5, .1, { at: [0, 3.5, 5.94] }); k.m('stripe').box(.9, .12, .1, { at: [0, 3.5, 5.99] }).box(.12, .36, .11, { at: [0, 3.5, 5.99] });
    k.m('concrete'); for (let i = 0; i < 3; i++) k.box(3.2 + i * .5, .14, .3, { at: [0, .34 - i * .13, 6.05 + i * .1] }); k.mirror(k => flood(k, 5, 3.36, 6.2, 'lampCold', .7)); k.m('foeDark').box(1.4, .5, .5, { at: [0, 5.75, 2.55], bevel: .08 }); k.m('energy').box(1.1, .24, .1, { at: [0, 5.75, 2.82] });
    k.mount('smoke1', [4.25, 5.3, -2.6], [0, 1, 0]).mount('smoke2', [-4.25, 5.3, -2.6], [0, 1, 0]).mount('arc1', [-1.9, 11.9, -2.7], [0, 1, 0]);
    k.part('radar', { pivot: [0, 11.1, -1], breakAt: .5 }).m('foeDark').cyl(.24, .2, .4, { n: 8, at: [0, 11.2, -1] }); k.m('foe').box(2.6, .9, .16, { at: [0, 11.6, -.9], rot: [-.2, 0, 0], bevel: .06 }); k.m('steel'); for (let i = 0; i < 6; i++) k.box(.08, .8, .1, { at: [-1.1 + i * .44, 11.6, -.79], rot: [-.2, 0, 0] }); k.m('foeMark').box(2.62, .12, .2, { at: [0, 11.6, -.88], rot: [-.2, 0, 0] });
    return { anim(e, P, t) { P.radar.ry = runOf(e, t) * .8; } };
  },

  // ------------------------------------------------------------------ energy conduit, 8 long along z, joins end to end
  conduit(k) {
    k.m('concrete2').box(1.8, .16, 8, { at: [0, .08, 0] }); k.m('concrete').box(1.2, .3, 8, { at: [0, .28, 0], top: [.8, 1] }); k.m('signCold').cyl(.22, .22, 8, { axis: 'z', n: 10, at: [0, .98, 0] });
    k.mirror(k => { k.m('foe').prism([[.42, .4], [.68, .55], [.74, 1], [.6, 1.34], [.46, 1.28], [.54, 1], [.36, .6]], -4, 4, { axis: 'z' }); k.m('steel').cyl(.09, .09, 8, { axis: 'z', n: 6, at: [.76, .3, 0] }); for (const [z, l] of [[-3.7, .6], [-2, 1], [0, 1], [2, 1], [3.7, .6]]) k.m('foe2').box(.08, .36, l, { at: [.74, .9, z] }); });
    for (let i = 0; i < 4; i++) { const z = -3 + i * 2; k.m('steel').prism([[-.86, .1], [-.86, 1.15], [-.5, 1.56], [.5, 1.56], [.86, 1.15], [.86, .1]], z - .22, z + .22, { axis: 'z' }); k.m('foeMark').box(.94, .06, .22, { at: [0, 1.57, z] }); k.m('darksteel').box(1.8, .3, .6, { at: [0, .25, z] }); k.mirror(k => k.m('energy').box(.06, .3, .12, { at: [.87, .8, z] })); }
    for (let i = 0; i < 16; i++) if (i % 4 !== 1 && i % 4 !== 2) k.m('darksteel').cyl(.36, .36, .16, { axis: 'z', n: 8, at: [0, .98, -3.75 + i * .5] });
    k.part('pulse', { pivot: [0, .98, 0] }); for (let i = 0; i < 4; i++) k.m('energy').cyl(.27, .27, .5, { axis: 'z', n: 8, at: [0, .98, -3.75 + i * 2] });
    return { anim(e, P, t) { const u = runOf(e, t) * .8; P.pulse.z = 2 * (u - Math.floor(u)) - .25; } };
  },

  // ------------------------------------------------------------------ blast wall, 8 wide along x, joins side by side
  blastwall(k) {
    k.m('concreteDark').box(8, .3, 1.4, { at: [0, .15, 0] }); k.m('concrete2').prism([[-.6, .2], [-.6, .7], [-.34, 2.6], [.34, 2.6], [.6, .7], [.6, .2]], -4, 4, { axis: 'x' }); k.m('concrete').box(8, .24, .86, { at: [0, 2.7, 0] }); k.m('foe').box(8, .1, .5, { at: [0, 2.87, 0] });
    for (const s of ['+z', '-z']) on(k, s, k => {
      for (let i = 0; i < 4; i++) { const x = -3 + i * 2; k.m('concrete').prism([[.2, .2], [.72, .2], [.72, .9], [.45, 2.75], [.2, 2.75]], x - .24, x + .24, { axis: 'x' }); k.m('foeMark').box(.5, .24, .06, { at: [x, 2.3, .53], rot: [-.14, 0, 0] }); }
      for (let i = 0; i < 4; i++) { const x = -4 + i * 2; if (i) k.m('foe2').box(1.3, 1, .1, { at: [x, 1.5, .5], rot: [-.136, 0, 0] }); } k.m('foe2').box(.65, 1, .1, { at: [-3.675, 1.5, .5], rot: [-.136, 0, 0] }).box(.65, 1, .1, { at: [3.675, 1.5, .5], rot: [-.136, 0, 0] });
      k.m('steel').cyl(.07, .07, 8, { axis: 'x', n: 6, at: [0, .95, .66] }); for (let i = 0; i < 8; i++) { k.m('hazard').box(.5, .12, .06, { at: [-3.5 + i, .1, .7] }); }
      for (const x of [-2, 2]) { k.m('foeDark').box(.5, .16, .3, { at: [x, 2.78, .5] }); k.m('lampWarm').box(.4, .08, .1, { at: [x, 2.74, .63] }); }
    });
    for (const x of [-3, -1, 1, 3]) k.m('foe2').box(.36, .3, .56, { at: [x, 2.95, 0], bevel: .05 });
  },
};
