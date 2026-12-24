// The two airborne bosses: the assault gunship (battlefield 3) and the airborne fortress (battlefield 7).
// Comp names follow the catalogue: there "L" is the NEGATIVE x side (turretL x = -3.1). k.mirror builds +x first, so +x gets the comp suffix R.
const TAU = Math.PI * 2, lerp = (a, b, u) => a + (b - a) * u, sat = v => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------- construction helpers (all closed solids)
/** solid of revolution, possibly with an angle-dependent profile: prof(a) -> [[radius, y] ...] counter-clockwise in the (r, y) plane */
function sweep(k, angles, prof, o = {}) {
  const [cx, cy, cz] = o.at || [0, 0, 0], R = angles.map(a => prof(a).map(([r, y]) => [cx + Math.sin(a) * r, cy + y, cz + Math.cos(a) * r])), n = R.length, m = R[0].length;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const A = R[i], B = R[(i + 1) % n], l = (j + 1) % m; k.face([A[j], B[j], B[l], A[l]], o.mats && o.mats[j] ? { m: o.mats[j] } : o); }
}
const circle = (n, ph = 0) => [...Array(n).keys()].map(i => ph + i / n * TAU);
/** ring with chamfered top edges */
const ring = (k, x, z, r0, r1, y0, y1, o = {}) => { const b = o.b ?? .06; sweep(k, circle(o.n || 20), () => [[r0, y0], [r1, y0], [r1, y1 - b], [r1 - b, y1], [r0, y1]], { ...o, at: [x, 0, z] }); };
/** plain flat ring (glow under a rotor) */
const disc = (k, x, z, r0, r1, y0, y1, n) => sweep(k, circle(n), () => [[r0, y0], [r1, y0], [r1, y1], [r0, y1]], { at: [x, 0, z] });
/** slab with outline poly [[x, z] ...] (convex or star-shaped around the hole) and a round hole; bevelled outer rim. lip [width, height]: raised dark collar round the hole */
function holed(k, poly, x, z, r, y0, y1, o = {}) {
  const b = o.b ?? .08, P = poly.map(p => [p[0] - x, p[1] - z]), ray = a => { const s = Math.sin(a), c = Math.cos(a); let best = 1e9; P.forEach((p, i) => { const q = P[(i + 1) % P.length], ex = q[0] - p[0], ez = q[1] - p[1], d = s * ez - c * ex; if (Math.abs(d) < 1e-9) return; const t = (p[0] * ez - p[1] * ex) / d, u = (p[0] * c - p[1] * s) / d; if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t); }); return best; };
  const cor = P.map(p => (Math.atan2(p[0], p[1]) + TAU) % TAU), n = o.n || 20, A = [...circle(n).filter(a => cor.every(c => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) > .07)), ...cor].sort((p, q) => p - q);
  sweep(k, A, a => { const R = ray(a); const L = o.lip; return L ? [[r, y0], [R, y0], [R, y1 - b], [Math.max(R - b, r + L[0] + .02), y1], [r + L[0], y1], [r, y1 + L[1]]] : [[r, y0], [R, y0], [R, y1 - b], [R - b, y1], [r, y1]]; }, { ...o, mats: o.lip ? [, , , , 'foeDark', 'foeDark'] : null, at: [x, 0, z] });
}
/** armoured slab chamfered on both rims. bt, bb = chamfer above and below */
function slab(k, pts, y0, y1, bt, bb, o = {}) { const ym = o.ym ?? lerp(y0, y1, .5); k.prism(pts, ym - .01, y1, { ...o, bevel: bt }); k.at([0, 0, 0], [0, 0, Math.PI], () => k.prism(pts.map(p => [-p[0], p[1]]), -ym - .01, -y0, { ...o, m: o.under || o.m, bevel: bb })); }
/** cross-section of a loft (list of k.sec results) at any z */
function secAt(S, z) { let i = 0; while (i < S.length - 2 && S[i + 1][0][2] < z) i++; const a = S[i], b = S[i + 1], u = (z - a[0][2]) / (b[0][2] - a[0][2]); return a.map((p, j) => [lerp(p[0], b[j][0], u), lerp(p[1], b[j][1], u), z]); }
/** armour plate that follows the skin of a loft between z0 and z1, from outline position t0 to t1 (0 = lower side edge, 1 = upper side edge, 2 / 3 = edges of the top, 4, 5 the other side), between the offsets d0 and d1 above the skin */
function clad(k, S, z0, z1, t0, t1, d0, d1, o = {}) {
  const g = o.gap ?? .04, b = o.b ?? Math.min(.07, d1 - d0), T = [t0]; for (let i = Math.floor(t0) + 1; i < t1; i++) T.push(i); T.push(t1);
  const Z = [z0 + g, ...S.map(s => s[0][2]).filter(z => z > z0 + g + b + .05 && z < z1 - g - b - .05), z1 - g];
  const line = (z, d, inset) => { const s = secAt(S, z); return T.map((t, n) => {
    const at = u => { const i = Math.min(Math.floor(u), 7), f = u - i, p = s[i % 8], q = s[(i + 1) % 8]; return [lerp(p[0], q[0], f), lerp(p[1], q[1], f)]; }, nor = i => { const p = s[i % 8], q = s[(i + 1) % 8], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, (q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    const p = at(t); if (n === 0 || n === T.length - 1) { const i = n ? Math.ceil(t) - 1 : Math.floor(t), v = nor(i), e = (n ? -1 : 1) * (g + inset); return [p[0] + v[0] * d + v[2] * e, p[1] + v[1] * d + v[3] * e, z]; }
    const v = nor(t - 1), w = nor(t), c = Math.max(.5, 1 + v[0] * w[0] + v[1] * w[1]); return [p[0] + (v[0] + w[0]) * d / c, p[1] + (v[1] + w[1]) * d / c, z]; }); };
  const I = Z.map(z => line(z, d0, 0)), O = Z.map((z, i) => line(z + (i === 0 ? b : i === Z.length - 1 ? -b : 0), d1, b)), f = q => k.face(q, o), n = T.length - 1, e = Z.length - 1;
  for (let j = 0; j < e; j++) { for (let i = 0; i < n; i++) { f([O[j][i], O[j][i + 1], O[j + 1][i + 1], O[j + 1][i]]); f([I[j][i + 1], I[j][i], I[j + 1][i], I[j + 1][i + 1]]); } f([I[j][0], O[j][0], O[j + 1][0], I[j + 1][0]]); f([O[j][n], I[j][n], I[j + 1][n], O[j + 1][n]]); }
  for (let i = 0; i < n; i++) { f([I[0][i], I[0][i + 1], O[0][i + 1], O[0][i]]); f([I[e][i + 1], I[e][i], O[e][i], O[e][i + 1]]); }
}
/** row of louvres along z */
const louvres = (k, x, y, z, w, d, n, o = {}) => { for (let i = 0; i < n; i++) k.box(w, o.h || .1, d / n * .55, { at: [x, y, z + (i - (n - 1) / 2) * d / n], rot: [o.tilt ?? .5, 0, 0], ...(o.m ? { m: o.m } : {}) }); };
/** lift rotor: hub, blades, tip band. Part of its own, spins about y */
function rotor(k, x, y, z, r, n, o = {}) {
  k.m('darksteel').cyl(r * .24, r * .16, .2, { at: [x, y + .04, z], n: 10 }).m('foeMark').cyl(r * .1, r * .07, .07, { at: [x, y + .17, z], n: 8 }).m(o.m || 'foe');
  for (let i = 0; i < n; i++) k.at([x, y, z], [0, i / n * TAU, 0], () => k.box(r * (o.chord || .3), .045, r * .76, { at: [0, 0, r * .57], rot: [0, 0, .5], top: [.8, 1] }));
}
/** painted or glazed panel w x d lying on a surface: a closed flat pyramid whose tip is buried (6 triangles). Use inside k.at; h = thickness, the visible face points to +y */
const paint = (w, d, h = .03) => k => { const x = w / 2, z = d / 2, y = h / 2, c = [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]; k.face(c); c.forEach((p, i) => k.face([c[(i + 1) % 4], p, [0, y - .1, 0]])); };
/** row of n windows on a wall; at = centre of the row on the wall, face = '+z', '-z', '+x', '-x' */
function panes(k, at, face, n, pitch, w, h, o = {}) { const R = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 }[face]; k.m(o.m || 'window').at(at, [0, R, 0], () => { for (let i = 0; i < n; i++) k.at([(i - (n - 1) / 2) * pitch, 0, 0], [Math.PI / 2, 0, 0], paint(w, h, .06)); }); }
/** row of n windows let into the skin of a loft from z on; t0, t1 = outline positions as in clad, d = offset from the skin */
function ports(k, S, z, n, pitch, w, t0, t1, d) {
  for (let i = 0; i < n; i++) { const q = (zz, t) => { const s = secAt(S, zz), a = Math.floor(t0), p = s[a % 8], b = s[(a + 1) % 8], l = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1; return [lerp(p[0], b[0], t - a) + (b[1] - p[1]) / l * d, lerp(p[1], b[1], t - a) - (b[0] - p[0]) / l * d, zz, (b[1] - p[1]) / l, -(b[0] - p[0]) / l]; }, z0 = z + i * pitch, z1 = z0 + w, c = [q(z0, t0), q(z0, t1), q(z1, t1), q(z1, t0)], m = q((z0 + z1) / 2, (t0 + t1) / 2); k.face(c.map(p => p.slice(0, 3))); c.forEach((p, j) => k.face([c[(j + 1) % 4].slice(0, 3), p.slice(0, 3), [m[0] - m[3] * .12, m[1] - m[4] * .12, m[2]]])); }
}
/** state of a comp: the simulation's, or that of the whole machine in the viewer */
const comp = (e, n) => (e.comps && e.comps[n]) || { aim: e.aim, aimP: e.aimP, charge: e.charge, recoil: e.recoil, dead: false };
/** turret + barrel pose; a destroyed one is sunk, tilted, its guns hang */
function poseGun(P, e, n, barrel, s = 1) { const c = comp(e, n), T = P[n], B = P[barrel]; T.ry = c.aim || 0; if (c.dead) { T.rz = .13 * s; T.rx = .07; T.y = -.09; B.rx = .3; B.rz = .16 * s; B.z = -.12; } else { B.rx = -(c.aimP || 0); B.z = -.22 * (c.recoil || 0); } }

// ================================================================ battlefield 3: heavy assault gunship, 13 x 14
function assault(k) {
  // ---- fuselage: a long armoured wedge, dark frame clad with plates
  const S = [[-6.2, 1.6, .95, .34], [-4.7, 2.7, 1.75, .18], [-2.8, 3.5, 2.4, .02], [1.2, 3.5, 2.4, -.06], [3.4, 3.1, 1.95, -.2], [5.3, 2.5, 1.3, -.4], [6.75, 1.35, .5, -.66]].map(([z, w, h, y]) => k.sec(z, w, h, { y, top: .66, c: [w * .1, h * .16] }));
  k.m('foeDark').loft(S);
  k.mirror(q => {
    for (const [a, b, t0, t1, m] of [[5.35, 6.7, .1, 1.95, 'foe'], [3.75, 5.3, .1, 1, 'foe'], [1.3, 3.7, .1, 1.95, 'foe'], [-6.1, -4.75, .15, 1.95, 'foe2'], [-4.7, -2.9, .1, 1, 'foe']]) clad(q, S, a, b, t0, t1, -.02, .1, { m });
    q.m('foeMark'); clad(q, S, -4.05, -3.65, .1, 1, .09, .125);
  });
  clad(k, S, -.35, 2.95, 1.05, 3.95, -.02, .06, { m: 'foe2' });
  // nose: sensor chin, gun ports
  k.m('foeDark').box(.7, .3, .5, { at: [0, -.72, 6.75], bevel: .06 }).m('foeEye').box(.42, .09, .05, { at: [0, -.68, 7.01] });
  k.mirror(q => { q.m('gun').cyl(.09, .075, 1.2, { axis: 'z', at: [1.12, -.62, 6.3], n: 6 }).m('darksteel').cyl(.12, .12, .26, { axis: 'z', at: [1.12, -.62, 6.8], n: 6 }).m('foe').box(.52, .46, 1.5, { at: [1.12, -.6, 5.2], bevel: .1, top: [.8, .9] }).m('foeMark').box(.4, .04, .14, { at: [1.12, -.36, 5.55] }); });
  // cockpit block
  const Y = [[3.0, 1.9, .5, .85], [3.75, 1.8, .84, .84], [4.35, 1.5, .66, .66], [5.2, 1.05, .16, .24]].map(([z, w, h, y]) => k.sec(z, w, h, { y, top: .7, c: [.12, .12] }));
  k.m('foe2').loft(Y);
  clad(k, Y, 3.05, 3.8, 1, 4, -.02, .08, { m: 'foe' }); clad(k, Y, 3.84, 4.36, 2, 3, -.01, .03, { m: 'sign' }); clad(k, Y, 4.4, 5.1, 2, 3, -.01, .04, { m: 'foeGlass' }); k.m('foe2').box(.09, .07, 1.4, { at: [0, 1.0, 4.45], rot: [.5, 0, 0] });
  k.mirror(q => { clad(q, Y, 3.84, 4.36, .3, .95, -.01, .03, { m: 'sign' }); clad(q, Y, 4.4, 4.95, .2, 1.9, -.01, .04, { m: 'foeGlass' }); });
  // dorsal intake hump with radiator
  k.m('foe2').box(1.25, .5, 2.5, { at: [0, 1.25, 1.55], bevel: .12, top: [.8, .86] }).m('foeDark').box(.7, .06, 1.5, { at: [0, 1.51, 1.45] });
  louvres(k, 0, 1.55, 1.45, .66, 1.5, 7, { m: 'heat' }); 
  k.m('foeMark').box(1.06, .06, .16, { at: [0, 1.49, .55] });
  // machinery under the removable plates (dark, seen once they are gone)
  k.mirror(q => {
    for (const [t, d, m, r] of [[1.5, .05, 'heat', .07], [.86, .05, 'copper', .055], [.68, .05, 'darksteel', .07]]) { const p = z => { const s = secAt(S, z), i = Math.floor(t), f = t - i; return [lerp(s[i][0], s[i + 1][0], f) + d, lerp(s[i][1], s[i + 1][1], f) + d, z]; }; q.m(m).tube([p(-2.7), p(1.1)], r, { n: 5 }); }
    for (const z of [-2.2, -1.2, -.2, .7]) q.m('gun').box(.3, .12, .3, { at: [1.13, .9, z], rot: [0, 0, -.8] });
    q.at([.42, .98, -3.65], [-.2, 0, 0], () => { q.m('heat').cyl(.19, .19, 1.6, { axis: 'z', n: 8 }).m('darksteel').cyl(.24, .24, .2, { axis: 'z', at: [0, 0, .45], n: 8 }).cyl(.24, .24, .2, { axis: 'z', at: [0, 0, -.35], n: 8 }).m('copper').box(.1, .1, 1.5, { at: [.4, -.02, 0] }); });
  });
  k.m('copper').box(1.3, .1, .14, { at: [0, .95, -4.45] }).m('darksteel').box(.9, .1, .3, { at: [0, .03, 5.95], rot: [.42, 0, 0] });
  // barbette of the dorsal turret
  k.m('foe2').cyl(1.02, .94, .3, { at: [0, 1.22, -1.4], n: 16, flat: true }).m('foeDark').cyl(.82, .82, .14, { at: [0, 1.36, -1.4], n: 14 });
  // ---- wings with the turret wells, stub wing roots, tail booms
  k.mirror((q, side) => {
    slab(q, [[1.0, .5], [2.2, .5], [2.2, -.42], [4.2, -.42], [4.2, -3], [2.9, -3.45], [1.0, -3.75]], -.34, .42, .12, .16, { m: 'foe2' });
    q.m('foe'); holed(q, [[2.05, -.5], [4.15, -.5], [4.15, 1.45], [3.75, 1.75], [2.5, 1.75], [2.05, 1.2]], 3.1, .6, .7, -.2, .5, { n: 12, b: .1 });
    ring(q, 3.1, .6, .68, .84, .44, .6, { m: 'foeDark', n: 16, b: .04 });
    // wing skin plates
    q.m('foe').prism([[1.5, -.62], [2.72, -.62], [2.72, -1.6], [1.5, -1.6]], .38, .5, { bevel: .05 }).prism([[2.82, -.62], [3.88, -.62], [3.88, -2.95], [2.82, -3.22]], .38, .5, { bevel: .05 }).m('green').prism([[1.5, -1.7], [2.72, -1.7], [2.72, -3.3], [1.5, -3.52]], .38, .47, { bevel: .05 });
    q.m('foeMark').box(.94, .05, .34, { at: [3.35, .5, -1.25] }).box(.94, .05, .12, { at: [3.35, .5, -1.6] });
    q.m('foeDark').box(.7, .05, .8, { at: [2.1, .48, -2.4] }); louvres(q, 2.1, .52, -2.4, .62, .8, 4, { m: 'darksteel' });
    // fuel line and actuator along the wing root
    q.m('copper').tube([[1.42, .56, -3.1], [1.42, .56, -.5], [1.7, .56, .1]], .06, { n: 5 });
    // boom
    const B = [[-7, .3, .3, .3], [-6.6, .42, .5, .28], [-4.4, .56, .62, .16], [-2.6, .8, .7, .08]].map(([z, w, h, y]) => q.sec(z, w, h, { x: 2.35, y, c: .1, top: .7 }));
    q.m('foe2').loft(B); clad(q, B, -4.6, -3.3, 1, 4, -.02, .06, { m: 'foe' }); q.m('foeMark'); clad(q, B, -5.05, -4.65, .2, 4.8, -.01, .05);
    // tail plane between the booms
    q.wing([[.4, -5.3, -6.45, .2, .36], [2.4, -5.5, -6.6, .16, .3]], { m: 'foe', edge: 'foe2' });
    q.m('foeDark').box(1.1, .05, .1, { at: [1.45, .45, -6.2] });
    // main thrusters
    ring2(q, .42, .32, -6.35, .36, .22); q.m('foeGlow').cyl(.24, .24, .06, { axis: 'z', at: [.42, .32, -6.3], n: 10 }).mount(side === 'L' ? 'ex1' : 'ex2', [.42, .32, -6.6], [0, 0, -1]);
    q.m(side === 'L' ? 'navL' : 'navR').box(.12, .1, .2, { at: [2.35, .38, -7] });
  });
  k.mount('smoke3', [.3, 1.2, -3.8], [0, 1, 0]).mount('smoke4', [-.4, .6, 4.6], [0, 1, 0]);
  // ---- nacelles: comps engineL / engineR, tandem lift rotors in armoured wells
  k.mirror((q, side) => {
    const s = side === 'L' ? 'R' : 'L', C = 5.2;
    q.part('engine' + s, { pivot: [C, .1, -2.4] });
    slab(q, [[3.95, 1.1], [4.5, 2.5], [5.85, 2.5], [6.42, 1.5], [6.42, -3.4], [5.95, -4.1], [4.45, -4.1], [3.95, -3.4]], -.85, 0, .05, .3, { m: 'foe2', ym: -.3 });
    q.m('foeDark').cyl(1.15, 1.15, .1, { at: [C, -.02, -2.4], n: 12 }).cyl(.88, .88, .1, { at: [C, -.02, .5], n: 10 });
    q.m('foe'); holed(q, [[3.93, -.9], [6.5, -.9], [6.5, -3.4], [6.0, -4.15], [4.4, -4.15], [3.93, -3.4]], C, -2.4, 1.12, -.06, .72, { n: 16, b: .1, lip: [.12, .13] });
    q.m('foe'); holed(q, [[3.93, 1.1], [4.45, 2.6], [5.9, 2.6], [6.5, 1.5], [6.5, -.8], [3.93, -.8]], C, .5, .86, -.06, .66, { n: 14, b: .12, lip: [.12, .11] });
    // guard spider over the rotors
    for (const [z, r, y, n] of [[-2.4, 1.16, .78, 1], [.5, .9, .7, 1]]) for (let i = 0; i < n; i++) q.m('foe2').box(.16, .1, r * 2, { at: [C, y, z], rot: [0, Math.PI / 2, 0] });
    q.m('foe2').cyl(.2, .14, .14, { at: [C, .84, -2.4], n: 8 }).cyl(.16, .1, .12, { at: [C, .75, .5], n: 8 });
    // nose wedge with intake
    const N = [[2.3, 1.62, .92, .16], [2.95, 1.3, .7, .08], [3.55, .86, .34, -.06]].map(([z, w, h, y]) => q.sec(z, w, h, { x: C - .02, y, c: .12, top: .8 })); q.m('foeDark').loft(N);
    clad(q, N, 2.6, 3.5, 1, 4, -.02, .07, { m: 'foe' }); clad(q, N, 2.6, 3.2, 0, 1, -.02, .06, { m: 'foe2' }); q.m('foeMark'); clad(q, N, 3.0, 3.22, 1.1, 3.9, .06, .1); q.m('heat').box(.6, .14, .06, { at: [C - .02, -.07, 3.56] });
    // deck hatches and hazard ticks
    q.m('foe2').box(.62, .05, .4, { at: [5.62, .68, 1.75] }).box(.5, .05, .34, { at: [4.55, .74, -3.72], rot: [0, .5, 0] }).box(.5, .05, .34, { at: [5.86, .74, -3.72], rot: [0, -.5, 0] }).m('hazard'); for (const g of [.8, 2.35, 3.93, 5.5]) q.box(.22, .03, .1, { at: [C + Math.sin(g) * 1.3, .73, -2.4 + Math.cos(g) * 1.3], rot: [0, g, 0] });
    q.m('foeMark').box(.05, .5, .55, { at: [6.52, .3, -.3] });
    q.m('foeDark').box(.05, .3, 1.3, { at: [6.51, .28, -2.2] }); for (let i = 0; i < 4; i++) q.m('darksteel').box(.08, .3, .1, { at: [6.52, .28, -2.65 + i * .3] });
    // thrust nozzle
    q.m('darksteel').box(1.1, .56, .5, { at: [C, .12, -4.3], bevel: .08, top: [.9, 1] }).m(side === 'L' ? 'navL' : 'navR').box(.1, .12, .26, { at: [6.54, .3, 1.05] });
    q.mount(side === 'L' ? 'ex3' : 'ex4', [C, .1, -4.7], [0, 0, -1]).mount(side === 'L' ? 'smoke1' : 'smoke2', [C, .8, -2.4], [0, 1, 0]).mount(side === 'L' ? 'navL' : 'navR', [6.6, .3, 1.05], [1, 0, 0]);
    q.part('glow' + s, { parent: 'engine' + s, pivot: [C, .1, -2.4] }).m('foeGlow'); q.cyl(.95, .95, .06, { at: [C, .06, -2.4], n: 12 }).cyl(.7, .7, .06, { at: [C, .06, .5], n: 12 }); q.box(.84, .3, .06, { at: [C, .12, -4.55] });
    q.part('fan' + s, { parent: 'engine' + s, pivot: [C, .42, -2.4] }); rotor(q, C, .42, -2.4, 1.1, 7);
    q.part('fan2' + s, { parent: 'engine' + s, pivot: [C, .38, .5] }); rotor(q, C, .38, .5, .85, 6);
  });
  // ---- under-wing turrets: a drum through the wing well, gun body hanging below
  k.mirror((q, side) => {
    const s = side === 'L' ? 'R' : 'L';
    q.part('turret' + s, { pivot: [3.1, -.75, .6] }).m('foe2').cyl(.62, .62, .9, { at: [3.1, .05, .6], n: 14 }).m('foe').cyl(.56, .4, .2, { at: [3.1, .58, .6], n: 8, flat: true }).m('foeMark').box(.18, .06, .5, { at: [3.1, .69, .5] }).m('foeGlass').box(.36, .12, .1, { at: [3.1, .56, 1.05] });
    q.m('foe').prism([[2.62, 1.5], [3.58, 1.5], [3.95, .9], [3.85, -.1], [2.35, -.1], [2.25, .9]], -1.25, -.4, { bevel: .1 });
    q.part('barrel' + s, { parent: 'turret' + s, pivot: [3.1, -.75, 1.1] }).m('foeDark').box(.95, .42, .7, { at: [3.1, -.75, 1.6], bevel: .1 });
    for (const x of [-.24, .24]) q.m('gun').cyl(.1, .085, 1.5, { axis: 'z', at: [3.1 + x, -.75, 2.5], n: 8 }).m('darksteel').cyl(.13, .13, .32, { axis: 'z', at: [3.1 + x, -.75, 3.15], n: 8 });
    q.mount(`turret${s}_m`, [2.86, -.75, 3.35]).mount(`turret${s}_m2`, [3.34, -.75, 3.35]);
  });
  // ---- dorsal turret
  k.part('turretT', { pivot: [0, 1.4, -1.4] }).m('foe').prism([[-.42, -.35], [.42, -.35], [.78, -.95], [.72, -2.05], [.4, -2.35], [-.4, -2.35], [-.72, -2.05], [-.78, -.95]], 1.4, 1.98, { bevel: .14 });
  k.m('foe2').prism([[-.3, -1.3], [.3, -1.3], [.42, -2.1], [-.42, -2.1]], 1.95, 2.1, { bevel: .05 }).m('foeMark').box(.13, .05, .6, { at: [.55, 1.99, -1.5] }).box(.13, .05, .6, { at: [-.55, 1.99, -1.5] }).m('foeGlass').box(.3, .1, .1, { at: [0, 2.06, -1.3] });
  k.m('foeDark').box(.9, .3, .3, { at: [0, 1.68, -2.45], bevel: .06 });
  k.part('barrelT', { parent: 'turretT', pivot: [0, 1.68, -.8] }).m('foeDark').box(.8, .4, .6, { at: [0, 1.68, -.4], bevel: .1 });
  for (const x of [-.22, .22]) k.m('gun').cyl(.1, .085, 1.7, { axis: 'z', at: [x, 1.68, .6], n: 8 }).m('darksteel').cyl(.13, .13, .36, { axis: 'z', at: [x, 1.68, 1.35], n: 8 });
  k.mount('turretT_m', [-.22, 1.68, 1.58]).mount('turretT_m2', [.22, 1.68, 1.58]);
  // ---- missile racks on the shoulders
  k.mirror((q, side) => {
    const s = side === 'L' ? 'R' : 'L', X = 1.9;
    q.part('rack' + s, { pivot: [X, .2, 2.4] }).m('foe2').box(1.1, .5, 2.4, { at: [X, -.02, 2.4], bevel: .1 }).m('foeDark').box(.86, .06, 2.1, { at: [X, .25, 2.4] });
    q.m('foe').box(.12, .5, 2.4, { at: [X + .49, .38, 2.4] }).box(.12, .5, 2.4, { at: [X - .49, .38, 2.4] }).box(.9, .5, .12, { at: [X, .38, 1.26] }).box(.9, .5, .16, { at: [X, .38, 3.52] });
    q.m('foe').box(1.1, .72, .5, { at: [X, .18, 3.8], top: [.8, .3], shift: [-.04, -.14] });
    for (const z of [1.75, 2.4, 3.05]) for (const x of [-.21, .21]) q.at([X + x, .34, z], [.85, 0, 0], () => q.m('darksteel').cyl(.17, .17, .5, { n: 6 }).m('foeMark').cyl(.12, .0, .24, { at: [0, .34, 0], n: 6 }));
    q.m('foe2').box(.06, .34, .16, { at: [X + .56, .36, 1.75] }).box(.06, .34, .16, { at: [X + .56, .36, 3.0] }).m('foeDark').box(.62, .16, .06, { at: [X - .02, .14, 4.0], rot: [-.5, 0, 0] });
    q.mount(`rack${s}_m`, [X, .7, 2.6], [0, .72, .7]);
    q.part('door' + s, { parent: 'rack' + s, pivot: [X + .55, .66, 2.4] }).m('foe').prism([[X - .55, 1.2], [X + .55, 1.2], [X + .55, 3.6], [X - .55, 3.6]], .64, .78, { bevel: .06 }).m('foeMark').box(.9, .04, .2, { at: [X, .79, 3.2] }).m('foe2').box(.5, .06, 1.2, { at: [X, .79, 2.2] });
  });
  // ---- plates that tear off
  k.part('plateN', { pivot: [0, .1, 5.9], breakAt: .25 }); clad(k, S, 5.2, 6.72, 1.98, 3.02, .1, .2, { m: 'foe2' }); k.m('foeMark'); clad(k, S, 5.75, 6.0, 2, 3, .19, .225);
  k.mirror((q, side) => { const s = side === 'L' ? 'R' : 'L'; q.part('plate' + s, { pivot: [1.2, .8, -.8], breakAt: s === 'L' ? .4 : .6 }); clad(q, S, -2.8, -.75, .55, 1.95, .12, .24, { m: 'foe' }); clad(q, S, -.75, 1.25, .55, 1.95, .12, .24, { m: 'green' }); });
  k.part('plateB', { pivot: [0, 1, -3.8], breakAt: .5 }); clad(k, S, -4.65, -2.6, 1.05, 3.95, .2, .32, { m: 'foe' }); k.at([0, 1.49, -3.62], [-.2, 0, 0], () => { k.m('foe2').box(.5, .16, 1.7, { bevel: .06, top: [.7, .9] }).m('foeMark').box(1.5, .05, .16, { at: [0, .0, .62] }).box(1.5, .05, .07, { at: [0, .0, .42] }).m('foeDark'); for (const x of [-.55, .55]) { k.box(.4, .06, .7, { at: [x, -.01, -.3] }); louvres(k, x, .04, -.3, .34, .7, 4, { m: 'darksteel', h: .07 }); } });
  k.mirror((q, side) => { const s = side === 'L' ? 'R' : 'L'; q.part('fin' + s, { pivot: [2.35, .4, -6], breakAt: s === 'L' ? .7 : .55 }); q.at([2.35, .4, 0], [0, 0, -.32], () => { q.m('foe').wing([[-.05, -4.0, -6.7, .26], [.5, -4.9, -6.9, .22], [1.5, -5.75, -7.0, .12]], { up: true, edge: 'foe2' }).m('foeMark').wing([[.86, -5.3, -6.8, .23], [1.12, -5.5, -6.85, .2]], { up: true }); }); });
  // ---- searchlight under the chin
  k.part('light', { pivot: [0, -.95, 5.7] }).m('foeDark').box(.5, .2, .3, { at: [0, -.92, 5.7] }).cyl(.2, .26, .4, { axis: 'z', at: [0, -1.1, 5.9], n: 10, rot: [.6, 0, 0] }).m('lampCold').cyl(.2, .2, .05, { axis: 'z', at: [0, -1.22, 6.09], n: 10, rot: [.6, 0, 0] }).mount('beam', [0, -1.26, 6.14], [0, -.56, .83]);
  return { anim(e, P, t) {
    const T = e.run ?? t; poseGun(P, e, 'turretL', 'barrelL', 1); poseGun(P, e, 'turretR', 'barrelR', -1); poseGun(P, e, 'turretT', 'barrelT', 1);
    for (const [s, d] of [['L', -1], ['R', 1]]) {
      const E = comp(e, 'engine' + s), r = comp(e, 'rack' + s), N = P['engine' + s]; if (E.dead) { P['glow' + s].hide = true; N.rz = -.17 * d; N.rx = -.1; N.y = -.22; P['fan' + s].rx = .12; P['fan' + s].rz = .1; P['fan' + s].y = -.08; P['fan2' + s].hide = true; } else { P['fan' + s].ry = T * 11 * d; P['fan2' + s].ry = -T * 14 * d; }
      const D = P['door' + s]; if (r.dead) { D.rz = -2.9 * d; D.rx = .4; D.y = -.2; P['rack' + s].rz = -.09 * d; P['rack' + s].y = -.08; } else D.rz = -1.95 * d * sat((e.comps ? r.charge || 0 : Math.max(e.open || 0, e.charge || 0)) * 2.5);
    }
    P.light.ry = Math.sin(t * .6) * .5;
  } };
}
/** round nozzle along z (centre x, y, z, outer radius r, inner radius ri) */
function ring2(k, x, y, z, r, ri) { k.at([x, y, z], [Math.PI / 2, 0, 0], () => { k.m('darksteel'); sweep(k, circle(10), () => [[ri, -.22], [r * .86, -.22], [r, .2], [ri, .2]]); }); }

// ================================================================ battlefield 7: airborne fortress, 27 x 25
/** tapered block between two convex outlines [[x, z] ...] with the same number of points (clockwise or not) */
function frustum(k, lo, hi, y0, y1, o = {}) {
  let s = 0; lo.forEach((p, i) => { const q = lo[(i + 1) % lo.length]; s += p[0] * q[1] - q[0] * p[1]; }); if (s > 0) { lo = [...lo].reverse(); hi = [...hi].reverse(); } const n = lo.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.face([[lo[i][0], y0, lo[i][1]], [lo[j][0], y0, lo[j][1]], [hi[j][0], y1, hi[j][1]], [hi[i][0], y1, hi[i][1]]], o); }
  k.face(hi.map(p => [p[0], y1, p[1]]), o); k.face(lo.map(p => [p[0], y0, p[1]]).reverse(), o);
}
/** railing: posts and one hand rail */
function rail(k, a, b, n, h = .2) { k.bar([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], .05); for (let i = 0; i <= n; i++) { const u = i / n; k.cyl(.035, .035, h, { at: [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + h / 2, lerp(a[2], b[2], u)], n: 3 }); } }
/** heavy twin turret: x, z of the axis, yb = deck it stands on; the armour is about .95 high */
function heavyTurret(k, name, x, yb, z) {
  const g = p => p.map(([a, b]) => [x + a, z + b]), y = yb + .62;
  k.part(name, { pivot: [x, yb + .1, z] }).m('foeDark').cyl(.92, .92, .22, { at: [x, yb + .16, z], n: 12 });
  k.m('foe').prism(g([[-.5, 1.05], [.5, 1.05], [1.08, .3], [1.02, -.75], [.62, -1.15], [-.62, -1.15], [-1.02, -.75], [-1.08, .3]]), yb + .22, yb + 1.02, { bevel: .2 });
  k.m('foe2').prism(g([[-.42, .1], [.42, .1], [.55, -.8], [-.55, -.8]]), yb + 1, yb + 1.16, { bevel: .06 }).m('foeMark').at([x + .68, yb + 1.03, z - .2], paint(.18, 1.1, .05)).at([x - .68, yb + 1.03, z - .2], paint(.18, 1.1, .05)).m('foeGlass').box(.4, .1, .08, { at: [x, yb + 1.1, z + .12] });
  k.m('foe2').box(.26, .3, .5, { at: [x + 1.1, yb + .62, z - .15] }).box(.26, .3, .5, { at: [x - 1.1, yb + .62, z - .15] }).m('foeDark').box(1.0, .4, .3, { at: [x, yb + .58, z - 1.2] }).m('stripe').at([x + .2, yb + 1.18, z - .62], paint(.24, .06, .04));
  k.part(name + '_b', { parent: name, pivot: [x, y, z + .7] }).m('foeDark').box(1.02, .5, .6, { at: [x, y, z + .98], bevel: .12 });
  for (const d of [-.28, .28]) k.m('gun').cyl(.14, .1, 1.7, { axis: 'z', at: [x + d, y, z + 2.0], n: 6 }).m('darksteel').cyl(.17, .17, .5, { axis: 'z', at: [x + d, y, z + 1.5], n: 6 }).cyl(.15, .15, .3, { axis: 'z', at: [x + d, y, z + 2.75], n: 6 });
  k.mount(name + '_m', [x - .28, y, z + 2.95]).mount(name + '_m2', [x + .28, y, z + 2.95]);
}

function fortress(k) {
  const DY = 1.15; // main deck
  // ---- hull: a warship's hull, wide at the deck, narrow at the keel
  const S = [[-12.3, 5.0, 2.0, .15], [-10.6, 6.2, 2.9, -.3], [-7.5, 7.2, 3.6, -.65], [6.8, 7.2, 3.6, -.65], [8.8, 5.9, 3.3, -.5], [10.9, 3.5, 2.5, -.1]].map(([z, w, h, y]) => k.sec(z, w, h, { y, bot: .56, c: [.22, .22] }));
  k.m('foeDark').loft(S); k.m('foeDark').box(.7, .5, 15, { at: [0, -2.5, -.5], bevel: .12, top: [1, 1.1] });
  k.mirror(q => {
    // flank armour: two strakes, ribs, window rows, red band
    for (const [a, b, m] of [[8.85, 10.85, 'foe'], [6.85, 8.8, 'foe'], [4.2, 6.8, 'foe2'], [-9.2, -7.5, 'foe'], [-10.9, -9.25, 'foe2'], [-12.25, -10.95, 'foe']]) clad(q, S, a, b, .52, .98, -.02, .1, { m });
    for (const [a, b, m] of [[6.85, 10.85, 'foe2'], [-.9, 6.8, 'foe'], [-12.25, -7.45, 'foe2']]) clad(q, S, a, b, .04, .47, -.02, .07, { m });
    for (const z of [5.2, 7.9, 9.6, -8.6, -10.2]) clad(q, S, z, z + .26, .02, .99, .05, .17, { m: 'foeDark', b: .05 });
    q.m('foeMark'); clad(q, S, 8.95, 9.35, .5, .99, .09, .13); clad(q, S, -11.7, -11.4, .5, .99, .09, .13);
    for (const [z, n] of [[7.0, 4], [8.95 + .5, 6], [-10.0, 6], [-12, 3]]) ports(q.m('window'), S, z, n, .2, .13, .73, .79, .125);
    for (const [z, n] of [[8.25, 6], [-9.95, 6], [5.6, 5]]) ports(q.m('windowCold'), S, z, n, .19, .11, .3, .36, .1);
  });
  // foredeck plating
  for (const [a, b, t0, t1, m] of [[9.45, 10.85, 2.06, 2.5, 'foe'], [9.45, 10.85, 2.5, 2.94, 'foe'], [4.5, 9.4, 2.02, 2.2, 'foe2'], [4.5, 9.4, 2.8, 2.98, 'foe2']]) clad(k, S, a, b, t0, t1, -.02, .06, { m });
  // gun sponsons that carry turrets A and B
  k.mirror(q => {
    const P = [[2.7, 4.0], [4.5, 4.0], [5.05, 4.9], [5.05, 6.9], [4.4, 7.9], [2.9, 8.2]]; slab(q, P, -.1, DY + .06, .12, .5, { m: 'foe', under: 'foe2', ym: .5 });
    q.m('foeMark').box(.05, .3, .9, { at: [5.06, .82, 5.9] }).m('foe2').cyl(1.3, 1.16, .2, { at: [3.6, DY + .12, 6], n: 16, flat: true });
    panes(q, [5.06, .3, 5.9], '+x', 5, .3, .14, .1);
    q.m('steel'); rail(q, [5.0, DY + .06, 4.95], [5.0, DY + .06, 6.85], 4); rail(q, [4.98, DY + .06, 6.95], [4.42, DY + .06, 7.82], 2);
  });
  // ---- level 2: long superstructure; level 3: bridge foot
  const L2 = [[-1.9, 4.5], [1.9, 4.5], [2.75, 3.5], [2.75, -7.5], [2.0, -8.5], [-2.0, -8.5], [-2.75, -7.5], [-2.75, 3.5]];
  k.m('foe').prism(L2, DY - .1, 2.05, { bevel: .16, side: 'foe2' });
  k.m('foeDark').prism([[-1.7, 3.6], [1.7, 3.6], [2.1, 3.1], [2.1, -.9], [-2.1, -.9], [-2.1, 3.1]], 2, 2.2); k.m('foe').prism([[-1.55, 3.5], [1.55, 3.5], [2.0, 3.0], [2.0, -.95], [-2.0, -.95], [-2.0, 3.0]], 2.15, 2.85, { bevel: .14 });
  panes(k, [0, 1.62, 4.51], '+z', 9, .33, .16, .11); panes(k, [0, 2.42, 3.52], '+z', 7, .33, .16, .11); panes(k, [0, 1.6, -8.51], '-z', 7, .33, .16, .12);
  k.mirror(q => {
    panes(q, [2.76, 1.72, 1.4], '+x', 9, .33, .16, .11); panes(q, [2.76, 1.42, -1.7], '+x', 5, .33, .16, .11, { m: 'windowCold' }); panes(q, [2.76, 1.72, -5.4], '+x', 7, .33, .16, .11); panes(q, [2.01, 2.5, 1.2], '+x', 7, .33, .16, .11);
    for (const z of [3.1, -.4, -3.4, -7.2]) q.m('foeDark').box(.24, .86, .3, { at: [2.8, 1.55, z], top: [.4, 1] });
    q.m('foeMark').prism([[2.2, 2.7], [2.66, 2.7], [2.66, -.6], [2.2, -.6]], 2, 2.09); q.m('foeDark').box(.4, .1, 1.9, { at: [2.36, 2.08, -7], rot: [0, -.0, 0] });
    q.m('foe2').box(.7, .12, 1.0, { at: [1.35, 2.9, -.35], top: [.8, .8] }).box(.36, .22, .5, { at: [1.72, 2.94, 2.6], top: [.7, .7] }).m('foeDark').box(.5, .16, .4, { at: [2.25, 2.1, -1.3] }).cyl(.16, .16, .24, { at: [2.4, 2.14, -5.75], n: 6 }).cyl(.16, .16, .24, { at: [2.4, 2.14, -5.35], n: 6 }).box(.6, .1, .34, { at: [1.1, 2.08, 4.0] }).m('stripe').at([2.0, 2.06, -8 + 2.2], paint(.05, 2.6, .03));
    louvres(q, 1.35, 2.98, -.35, .5, .8, 3, { m: 'darksteel', h: .08 });
    // trench between superstructure and wing: pipes, walkway lights
    q.m('copper').tube([[3.05, DY + .12, 3.4], [3.05, DY + .12, -8.2]], .09, { n: 5 }).m('darksteel').tube([[3.3, DY + .1, 3.8], [3.3, DY + .1, -8.4]], .07, { n: 5 }).m('lampWarm'); for (const z of [2.2, -2, -5, -8]) q.box(.1, .1, .1, { at: [3.46, DY + .14, z] });
  });
  // ---- command tower
  k.m('foe2').box(2.7, 1.0, 2.2, { at: [0, 3.25, 1.5], bevel: .14, top: [.86, .84] }); panes(k, [0, 3.2, 2.56], '+z', 7, .27, .13, .11); k.mirror(q => { panes(q, [1.3, 3.2, 1.5], '+x', 5, .27, .13, .11); });
  const B = [[.7, 3.0, .56, 3.98], [1.7, 4.3, .72, 3.98], [2.55, 3.5, .5, 3.92], [2.95, 2.4, .26, 3.84]].map(([z, w, h, y]) => k.sec(z, w, h, { y, top: .84, c: [.16, .12] })); k.m('foe').loft(B);
  clad(k, B, 2.56, 2.93, 2.02, 2.98, -.01, .04, { m: 'foeGlass' }); k.m('window'); for (let i = 0; i < 7; i++) ports(k, B, 2.6, 1, 1, .26, 2.06 + i * .128, 2.06 + i * .128 + .1, .06);
  k.mirror(q => { ports(q.m('window'), B, 1.76, 4, .2, .14, .3, .85, .03); q.m('foeDark').box(.5, .14, .5, { at: [1.5, 4.36, 1.6] }).m('foeEye').box(.12, .1, .12, { at: [1.5, 4.46, 1.6] }); q.m('foeDark').cyl(.045, .03, 1.1, { at: [1.3, 4.8, .9], n: 5 }).cyl(.035, .025, .8, { at: [.95, 4.65, .8], n: 5 }); });
  k.m('foeMark'); clad(k, B, 1.1, 1.4, 1.05, 3.95, -.01, .05); k.m('foe2').box(1.1, .3, .9, { at: [0, 4.4, 1.55], bevel: .08 });
  k.m('foeDark').box(.4, .3, .3, { at: [0, 2.95, 3.3], bevel: .05 }).m('lampCold').box(.28, .18, .05, { at: [0, 2.95, 3.47] }).mount('beam', [0, 2.95, 3.55], [0, -.45, .9]);
  // ---- wings: under-slab, armoured cells, lift wells
  k.mirror((q, side) => {
    const W = [[3.2, 4.3], [3.7, 4.3], [7.45, 3.05], [11.3, 1.95], [11.5, 1.2], [11.5, -7.0], [8.0, -7.9], [6.9, -8.6], [3.2, -8.6]];
    slab(q, W, -.85, .42, .02, .5, { m: 'foe2', ym: -.1, under: 'foeDark' });
    const cell = (poly, x, z, r, top, m) => { q.m(m); holed(q, poly, x, z, r, .38, top, { n: 12, b: .1, lip: [.17, .16] }); q.m('foeDark').cyl(r + .05, r + .05, .1, { at: [x, .42, z], n: 10 }); };
    cell([[3.55, -.95], [7.4, -.95], [7.4, 3.0], [3.55, 4.25]], 5.55, .95, 1.5, 1.12, 'foe');
    cell([[7.48, -1.02], [11.4, -1.02], [11.4, 1.86], [7.48, 2.98]], 9.4, .5, 1.36, 1.0, 'foe');
    cell([[3.55, -4.65], [7.4, -4.65], [7.4, -1.03], [3.55, -1.03]], 5.5, -2.85, 1.5, 1.12, 'foe');
    cell([[7.95, -4.17], [11.4, -4.17], [11.4, -7.0], [7.95, -7.86]], 9.6, -5.7, 1.36, 1.0, 'foe');
    q.m('foe2').prism([[7.48, -4.09], [11.4, -4.09], [11.4, -1.1], [7.48, -1.1]], .38, 1.0, { bevel: .1 }).m('foe').prism([[3.55, -4.73], [7.4, -4.73], [7.87, -4.95], [7.87, -7.88], [6.9, -8.55], [3.55, -8.55]], .38, .98, { bevel: .1, m: 'green' });
    q.m('foe2').cyl(1.3, 1.16, .16, { at: [6.4, 1.03, -6], n: 16, flat: true });
    // structural ribs over the joints
    for (const [x, a, b, y] of [[7.44, 3.0, -4.6, 1.12], [3.72, 4.0, -8.3, 1.16]]) q.m('foe2').box(.22, .16, a - b, { at: [x, y, (a + b) / 2], bevel: .05 });
    q.m('foe2').box(3.7, .14, .2, { at: [5.5, 1.16, -.99], top: [1, .6] }).box(3.4, .14, .2, { at: [9.6, 1.03, -1.06], top: [1, .6] }).box(3.4, .14, .2, { at: [9.6, 1.03, -4.13], top: [1, .6] });
    // red identification bands and stencils on the free corners
    q.m('foeMark').prism([[10.86, 1.72], [11.28, 1.6], [11.28, -.9], [10.86, -.9]], .98, 1.025).prism([[10.86, -4.3], [11.28, -4.3], [11.28, -6.95], [10.86, -7.05]], .98, 1.025).prism([[10.86, -1.2], [11.28, -1.2], [11.28, -3.98], [10.86, -3.98]], .98, 1.03);
    q.m('stripe').at([4.4, 1.13, 3.55], paint(.5, .09, .03)).at([4.4, 1.13, 3.38], paint(.5, .09, .03)).at([7.72, 1.01, -5.2], paint(.1, .7, .03)).m('hazard'); for (const [x, z, r, y] of [[5.55, .95, 1.78, 1.12], [5.5, -2.85, 1.78, 1.12]]) for (const g of [.8, 2.35, 3.93, 5.5]) q.at([x + Math.sin(g) * r, y, z + Math.cos(g) * r], [0, g, 0], paint(.34, .11, .03));
    q.m('foeDark').box(.8, .06, .5, { at: [4.3, 1.0, -7.9] }).box(.5, .06, .5, { at: [8.3, 1.02, -3.6] }).box(.5, .06, .5, { at: [8.3, 1.02, -1.6] }).m('steel'); rail(q, [7.6, 1.0, 2.86], [11.2, 1.0, 1.84], 6); rail(q, [3.9, 1.12, 4.1], [7.3, 1.12, 3.0], 6);
    // leading edge: intake slots, lights
    q.at([5.55, .3, 3.72], [0, .32, 0], () => { q.m('foeDark').box(2.6, .3, .2).m('heat'); for (let i = 0; i < 5; i++) q.box(.08, .32, .24, { at: [-1.0 + i * .5, 0, .02] }); }); q.at([9.45, .2, 2.5], [0, .28, 0], () => { q.m('foeDark').box(3, .22, .16); panes(q, [0, 0, .06], '+z', 7, .38, .16, .1); });
    // glowing jets: two of the four lift units per wing are fixed jet clusters, the other two carry rotors
    q.m('foeGlow'); for (const [x, z, r] of [[5.55, .95, 1.5], [9.4, .5, 1.36], [5.5, -2.85, 1.5], [9.6, -5.7, 1.36]]) q.cyl(r * .84, r * .84, .07, { at: [x, .5, z], n: 12 });
    for (const [x, z, r] of [[5.5, -2.85, 1.5], [9.6, -5.7, 1.36]]) { q.m('darksteel').cyl(r * .4, r * .2, .5, { at: [x, .7, z], n: 8, flat: true }).m('foeMark').cyl(r * .13, r * .1, .08, { at: [x, .98, z], n: 8 }); sweep(q.m('heat'), circle(10), () => [[r * .65, .55], [r * .72, .82], [r * .6, .82]], { at: [x, 0, z] }); for (let i = 0; i < 6; i++) q.at([x, .76, z], [0, i / 6 * TAU, 0], () => q.m('foe2').box(.1, .24, r * .78, { at: [0, 0, r * .6] })); }
    for (const [x, z, r] of [[5.55, .95, 1.56], [9.4, .5, 1.42]]) q.m('foe2').box(r * 2, .12, .2, { at: [x, 1.14, z] }).cyl(.26, .18, .16, { at: [x, 1.2, z], n: 8 });
    // trailing-edge main engines
    const X = 5.4, E = [[-10.7, 1.7, 1.1, .2], [-9.6, 2.2, 1.45, .2], [-7.8, 2.3, 1.3, .2]].map(([z, w, h, y]) => q.sec(z, w, h, { x: X, y, c: .22, top: .84 })); q.m('foe2').loft(E); clad(q, E, -9.55, -8.65, 1, 4, -.02, .08, { m: 'foe' }); clad(q, E, -9.55, -8.65, .1, 1, -.02, .08, { m: 'foe' }); q.m('foeMark'); clad(q, E, -10.1, -9.8, 1, 4, -.01, .05);
    ring2(q, X, .2, -10.75, .56, .38); q.m('foeGlow').cyl(.4, .4, .06, { axis: 'z', at: [X, .2, -10.72], n: 12 }).mount(side === 'L' ? 'ex3' : 'ex4', [X, .2, -11.1], [0, 0, -1]);
    ring2(q, 1.2, .0, -12.35, .95, .64); q.m('foeGlow').cyl(.68, .68, .06, { axis: 'z', at: [1.2, 0, -12.3], n: 14 }).mount(side === 'L' ? 'ex1' : 'ex2', [1.2, 0, -12.8], [0, 0, -1]).mount(side === 'L' ? 'smoke1' : 'smoke2', [side === 'L' ? 9.5 : 5.5, 1.2, side === 'L' ? .5 : -2.8], [0, 1, 0]);
  });
  k.mount('smoke3', [1.6, 2.3, -6.6], [0, 1, 0]).mount('smoke4', [-1.4, 1.4, 9.8], [0, 1, 0]);
  // hull number 07 on both wings, read from astern
  for (const x of [4.5, -4.5]) for (const [a, b, w, d, g] of [[.36, 0, .26, .13, 0], [.36, .9, .26, .13, 0], [.55, .45, .13, 1.03, 0], [.17, .45, .13, 1.03, 0], [-.36, .9, .5, .13, 0], [-.4, .4, .13, .9, -.28]]) k.m('stripe').at([x + a, .985, -6.35 + b], [0, g, 0], paint(w, d));
  // ---- landing deck on the stern
  k.m('foe2').prism([[-2.8, -8.75], [2.8, -8.75], [3.15, -9.6], [3.0, -11.6], [2.3, -12.45], [-2.3, -12.45], [-3.0, -11.6], [-3.15, -9.6]], DY - .05, 1.4, { bevel: .06, m: 'concreteDark', side: 'foe' });
  sweep(k, circle(16), () => [[1.26, 1.3], [1.33, 1.43], [1.18, 1.43]], { m: 'stripe', at: [0, 0, -10.5] }); k.m('stripe').at([-.36, 1.415, -10.5], paint(.14, 1.1, .03)).at([.36, 1.415, -10.5], paint(.14, 1.1, .03)).at([0, 1.415, -10.5], paint(.6, .14, .03));
  k.m('hazard').at([0, 1.415, -12.2], paint(4.2, .12, .03)).at([0, 1.415, -8.95], paint(4.8, .12, .03)); k.mirror((q, side) => { q.m('lampGreen'); for (const z of [-9.3, -10.4, -11.5]) q.box(.1, .07, .1, { at: [2.85, 1.43, z] }); q.m('steel'); rail(q, [2.3, 1.4, -12.38], [2.95, 1.4, -11.62], 3); });
  k.at([2.0, 1.62, -9.75], [0, 2.7, 0], () => k.m('foeDark').loft([[-.7, .3, .16], [0, .36, .3], [.8, .08, .08]].map(([z, w, h]) => k.sec(z, w, h, { top: .6 }))).wing([[.1, .3, -.5, .08], [.65, -.3, -.6, .05]]).wing([[-.65, -.3, -.6, .05], [-.1, .3, -.5, .08]]).m('foeMark').at([0, .13, -.3], paint(.3, .1, .03)));
  // ---- aft machinery deck on level 2 (under plateB)
  k.m('foeDark').box(3.4, .12, 1.7, { at: [0, 2.06, -7.1] }).m('heat').cyl(.24, .24, 2.8, { axis: 'x', at: [0, 2.2, -6.75], n: 8 }).cyl(.18, .18, 2.8, { axis: 'x', at: [0, 2.18, -7.45], n: 8 }).m('copper').box(.18, .3, 1.5, { at: [-.9, 2.22, -7.1] }).box(.18, .3, 1.5, { at: [.9, 2.22, -7.1] });
  // small deck gear forward of the bay
  k.mirror(q => { q.m('foeDark').cyl(.2, .16, .2, { at: [.9, DY + .14, 9.95], n: 8 }).box(.3, .16, .4, { at: [2.0, DY + .12, 9.0] }).m('foeMark'); clad(q, S, 10.45, 10.7, 2.1, 2.46, .05, .085); q.m('steel'); rail(q, [2.72, DY, 8.95], [1.72, DY, 10.8], 5); });

  // ================ moving and breakable parts
  // prow: split ram with the heavy beam emitter in its throat
  k.part('prow', { pivot: [0, .1, 10.8] }); k.mirror(q => {
    const J = [[9.7, 1.3, 2.15, 1.3, 0], [11.1, 1.12, 1.75, 1.08, .12], [12.6, .3, .42, .56, .42]].map(([z, w, h, x, y]) => q.sec(z, w, h, { x, y, c: [.14, .16], bot: .7 })); q.m('foe2').loft(J); clad(q, J, 9.9, 11.15, 1, 4, -.02, .09, { m: 'foe' }); clad(q, J, 11.2, 12.5, 1, 4, -.02, .06, { m: 'foe' }); clad(q, J, 9.9, 12.4, .1, 1, -.02, .07, { m: 'foe' }); q.m('foeMark'); clad(q, J, 11.8, 12.05, 1.1, 3.9, .06, .1); q.m('charge').box(.06, .3, 1.0, { at: [.47, .3, 11.5], rot: [0, -.2, 0] });
  }); k.m('foe').loft([[10.2, 1.5, .9, -.9], [12.45, .16, .5, -.42]].map(([z, w, h, y]) => k.sec(z, w, h, { y, bot: .4, c: [.05, .1] }))).m('foeDark').box(1.0, 1.3, .9, { at: [0, .1, 10.75] }).m('darksteel').cyl(.36, .3, .8, { axis: 'z', at: [0, .25, 11.4], n: 10 }).cyl(.4, .4, .16, { axis: 'z', at: [0, .25, 11.55], n: 10 }).m('charge').cyl(.22, .22, .06, { axis: 'z', at: [0, .25, 11.81], n: 10 }).mount('core_m', [0, .25, 12.3]);
  // lift rotors
  k.mirror((q, side) => { const s = side === 'L' ? 'R' : 'L'; q.part('fan1' + s, { pivot: [5.55, .84, .95] }); rotor(q, 5.55, .84, .95, 1.42, 8); q.part('fan2' + s, { pivot: [9.4, .8, .5] }); rotor(q, 9.4, .8, .5, 1.28, 7); });
  heavyTurret(k, 'turretA', -3.6, 1.32, 6); heavyTurret(k, 'turretB', 3.6, 1.32, 6); heavyTurret(k, 'turretC', -6.4, 1.08, -6); heavyTurret(k, 'turretD', 6.4, 1.08, -6);
  // shield emitters: four claws around an energy core with a spinning, tilted ring
  k.mirror((q, side) => {
    const s = side === 'L' ? 'R' : 'L', X = 9.6, Z = -2.5; q.part('emitter' + s, { pivot: [X, 1.0, Z] }).m('foe').cyl(1.32, 1.06, .5, { at: [X, 1.2, Z], n: 8, flat: true }).m('foeDark').cyl(.8, .7, .3, { at: [X, 1.55, Z], n: 8, flat: true }).m('copper').cyl(.34, .34, .5, { at: [X, 1.85, Z], n: 10 }).m('foeDark').cyl(.42, .42, .1, { at: [X, 1.8, Z], n: 10 }).cyl(.42, .42, .1, { at: [X, 2.0, Z], n: 10 });
    for (let i = 0; i < 4; i++) q.at([X, 0, Z], [0, (i + .5) / 4 * TAU, 0], () => { q.m('foe').box(.5, .9, .36, { at: [0, 1.8, .96], top: [.84, .8] }).box(.4, 1.5, .28, { at: [0, 2.92, .8], rot: [-.2, 0, 0], top: [.6, .5] }).m('foeMark').box(.38, .42, .3, { at: [0, 3.42, .7], rot: [-.2, 0, 0], top: [.7, .7] }).m('foeDark').box(.2, .4, .06, { at: [0, 1.85, 1.15] }); });
    q.mount(`emitter${s}_m`, [X, 2.9, Z], [0, 1, 0]);
    q.part('ring' + s, { parent: 'emitter' + s, pivot: [X, 2.75, Z] }).m('energy').cyl(.15, .15, .9, { at: [X, 2.62, Z], n: 6 }); sweep(q, circle(18), () => [[1.24, -.05], [1.34, -.05], [1.34, .05], [1.24, .05]], { m: 'energy', at: [X, 2.75, Z] }); for (let i = 0; i < 3; i++) q.at([X, 2.75, Z], [0, i / 3 * TAU, 0], () => q.m('steel').box(.5, .24, .26, { at: [0, 0, 1.3], top: [.8, .8] }).m('foeDark').box(.24, .1, .34, { at: [0, .04, 1.3] }));
  });
  // drone bay: open-topped hangar, two leaves, floodlit inside
  k.part('bay', { pivot: [0, 1.9, 7.6] }).m('foeDark').box(3.1, .14, 3.4, { at: [0, 1.26, 7.6] }).m('foe'); k.mirror(q => { q.box(.22, .9, 3.7, { at: [1.66, 1.6, 7.6], top: [.7, 1] }); q.m('foeDark').box(.1, .5, .3, { at: [1.8, 1.45, 6.6] }).box(.1, .5, .3, { at: [1.8, 1.45, 8.6] }); }); k.m('foe').box(3.2, .9, .24, { at: [0, 1.6, 5.85] }).box(3.2, .9, .24, { at: [0, 1.6, 9.35], top: [1, .5] }).m('foe2').box(2.6, .5, .5, { at: [0, 1.38, 9.6], top: [.9, .2], shift: [0, -.14] });
  for (const [x, z] of [[-.75, 6.8], [.75, 6.8], [-.75, 8.4], [.75, 8.4]]) k.m('foe').box(.85, .14, .5, { at: [x, 1.55, z], top: [.6, .6] }).m('foe2').box(.24, .2, .9, { at: [x, 1.56, z], top: [.6, .8] }).m('foeMark').at([x, 1.64, z - .1], paint(.5, .1, .03)); k.m('hazard').at([0, 1.345, 7.6], paint(.1, 3, .03)).mount('bay_m', [0, 2.3, 7.8], [0, .8, .6]);
  k.part('bayGlow', { parent: 'bay', pivot: [0, 1.6, 7.6] }).m('lampWarm'); k.mirror(q => q.box(.05, .1, 3, { at: [1.52, 1.78, 7.6] })); k.box(2.6, .1, .05, { at: [0, 1.78, 5.99] });
  k.mirror((q, side) => { const s = side === 'L' ? 'R' : 'L'; q.part('bayDoor' + s, { parent: 'bay', pivot: [1.7, 2.05, 7.6] }).m('foe').prism([[.03, 5.75], [1.74, 5.75], [1.74, 9.45], [.03, 9.45]], 2.03, 2.17, { bevel: .06 }).m('foe2').box(1.1, .07, .9, { at: [.88, 2.18, 6.6] }).box(1.1, .07, .9, { at: [.88, 2.18, 7.7] }).m('foeMark').at([.88, 2.175, 8.9], paint(1.4, .22, .04)).m('hazard').at([.12, 2.17, 7.6], paint(.09, 3.3, .03)); });
  // energy core: citadel ring, reactor, two armoured half domes
  k.part('core', { pivot: [0, 3.4, -3.5] }); const Z = -3.5, oct = (r, n = 8, ph = 0) => [...Array(n).keys()].map(i => { const a = (i + ph) / n * TAU; return [Math.sin(a) * r, Z + Math.cos(a) * r]; });
  k.m('foe2'); sweep(k, circle(16, TAU / 32), () => [[1.3, 1.95], [2.35, 1.95], [2.3, 2.6], [1.95, 3.1], [1.55, 3.1], [1.3, 2.8]], { at: [0, 0, Z], mats: ['foe2', 'foe2', 'foe', 'foe', 'foeDark', 'foeDark'] }); k.m('foeDark').cyl(1.35, 1.35, .2, { at: [0, 2.1, Z], n: 12 });
  for (let i = 0; i < 8; i++) k.at([0, 0, Z], [0, (i + .5) / 8 * TAU, 0], () => { k.m(i % 2 ? 'foe2' : 'foeMark').box(.4, .9, .5, { at: [0, 2.6, 2.12], top: [.8, .4], shift: [0, -.2] }); });
  k.part('reactor', { parent: 'core', pivot: [0, 2.7, Z] }).m('fire').ball(.74, { at: [0, 2.85, Z], n: 8 }); disc(k.m('foeEye'), 0, Z, .95, 1.22, 2.2, 2.3, 14); for (let i = 0; i < 6; i++) k.at([0, 2.8, Z], [0, i / 6 * TAU, 0], () => k.m('darksteel').box(.14, 1.1, .16, { at: [0, 0, .92], rot: [-.25, 0, 0] })); ring(k, 0, Z, .74, .94, 2.8, 2.92, { m: 'steel', n: 14, b: .03 });
  k.mirror((q, side) => { const s = side === 'L' ? 'R' : 'L', half = r => [0, 1, 2, 3, 4].map(i => { const a = i / 8 * TAU; return [Math.max(.04, Math.sin(a) * r), Z + Math.cos(a) * r]; }); q.part('shutter' + s, { parent: 'core', pivot: [1.75, 3.08, Z] }).m('foe'); frustum(q, half(1.8), half(1.5), 3.06, 3.5); q.m('foe2'); frustum(q, half(1.5), half(.8), 3.48, 3.95); for (const a of [1, 2, 3]) q.at([0, 0, Z], [0, a / 8 * TAU, 0], () => q.m('foeDark').box(.2, .14, 1.0, { at: [0, 3.76, 1.12], rot: [.6, 0, 0] })); q.m('foeMark').at([.32, 3.96, Z], paint(.3, .9, .05)); });
  // radar on the tower
  k.part('radar', { pivot: [0, 4.6, 1.55], breakAt: .5 }).m('darksteel').cyl(.12, .1, .5, { at: [0, 4.75, 1.55], n: 8 }).m('foe').box(1.9, .5, .12, { at: [0, 5.15, 1.62], bevel: .04, rot: [-.2, 0, 0] }).m('foeDark').box(1.7, .3, .06, { at: [0, 5.15, 1.7], rot: [-.2, 0, 0] }).box(.3, .2, .5, { at: [0, 5.0, 1.35] });
  // antenna masts behind the core
  k.part('mast', { pivot: [-1.9, 2.05, -7.9], breakAt: .35 }).m('darksteel').truss([-1.9, 2.0, -7.9], [-1.9, 4.4, -7.9], .34, { w2: .12, step: 1.2, t: .07 }).box(.9, .06, .06, { at: [-1.9, 3.6, -7.9] }).box(.6, .06, .06, { at: [-1.9, 4.0, -7.9] }).cyl(.035, .02, .9, { at: [-1.9, 4.8, -7.9], n: 5 }).m('lampRed').box(.1, .1, .1, { at: [-1.9, 4.42, -7.9] });
  // wing-tip outriggers
  k.mirror((q, side) => {
    const s = side === 'L' ? 'R' : 'L', X = 12.45, T = [[-8.6, 1.1, 1.0, .3], [-6.9, 1.9, 1.75, .2], [1.2, 1.95, 1.75, .2], [3.0, 1.4, 1.2, .1], [4.2, .5, .4, -.05]].map(([z, w, h, y]) => q.sec(z, w, h, { x: X, y, c: [.24, .26], top: .8 }));
    q.part('tip' + s, { pivot: [11.4, .3, -2.5], breakAt: s === 'L' ? .75 : .6 }).m('foe2').loft(T); q.m('foeDark').box(.4, .8, 6.4, { at: [11.5, .25, -2.8] });
    for (const [a, b, m] of [[1.25, 3.0, 'foe'], [-1.5, 1.2, 'foe'], [-4.2, -1.55, 'green'], [-6.85, -4.25, 'foe']]) { clad(q, T, a, b, 1, 4, -.02, .09, { m }); clad(q, T, a, b, .08, 1, -.02, .07, { m: 'foe' }); }
    q.m('foeMark'); clad(q, T, .2, .75, .1, 3.95, .07, .115); clad(q, T, -.2, 0, .1, 3.95, .07, .115);
    ports(q.m('window'), T, -6.1, 8, .26, .15, .5, .6, .1);
    q.m('foe').wing([[.95, -4.9, -8.3, .3, X], [1.7, -6.6, -8.6, .22, X + .12], [2.7, -7.7, -8.9, .12, X + .26]], { up: true, edge: 'foe2' }).m('foeMark').wing([[1.9, -6.75, -8.55, .27, X + .15], [2.2, -7.05, -8.65, .24, X + .19]], { up: true });
    q.m('foeDark').box(.7, .08, 1.2, { at: [X, 1.18, -3] }); louvres(q, X, 1.25, -3, .56, 1.1, 3, { m: 'darksteel', h: .12 });
    ring2(q, X, .3, -8.7, .42, .28); q.m('foeGlow').cyl(.3, .3, .06, { axis: 'z', at: [X, .3, -8.65], n: 10 }).m(side === 'L' ? 'navL' : 'navR').box(.14, .16, .3, { at: [13.45, .2, .6] }).mount(side === 'L' ? 'navL' : 'navR', [13.55, .2, .6], [1, 0, 0]);
  });
  // plates that tear off
  k.part('plateB', { pivot: [0, 2.3, -7.1], breakAt: .45 }).m('foe').prism([[-1.75, -6.25], [1.75, -6.25], [1.75, -7.95], [-1.75, -7.95]], 2.44, 2.6, { bevel: .08 }).box(3.3, .4, .12, { at: [0, 2.28, -7.88] }).m('foeMark').at([0, 2.61, -6.6], paint(3.2, .2, .04)).m('foe2').box(1.2, .07, .7, { at: [-.7, 2.62, -7.3] }).box(1.2, .07, .7, { at: [.8, 2.62, -7.3] });
  k.part('plateL', { pivot: [-9.6, .5, 2.3], breakAt: .3 }).at([-9.45, .62, 2.62], [0, -.28, 0], () => k.m('foe').box(3.6, .95, .3, { bevel: .1, top: [1, .5], shift: [0, -.08] }).m('foeMark').box(.5, .5, .06, { at: [-1.2, -.05, .15] }));
  return { anim(e, P, t) {
    const T = e.run ?? t; for (const [i, n] of ['turretA', 'turretB', 'turretC', 'turretD'].entries()) poseGun(P, e, n, n + '_b', i & 1 ? -1 : 1);
    for (const [s, d] of [['L', -1], ['R', 1]]) {
      P['fan1' + s].ry = T * 8 * d; P['fan2' + s].ry = -T * 9.5 * d;
      const E = comp(e, 'emitter' + s); if (E.dead) { P['ring' + s].hide = true; P['emitter' + s].rz = -.2 * d; P['emitter' + s].rx = .1; P['emitter' + s].y = -.3; } else { P['ring' + s].ry = T * 2.6 * d; P['ring' + s].rx = .16 * Math.sin(T * 1.3); P['ring' + s].rz = .16 * Math.cos(T * 1.3); P['ring' + s].y = .06 * Math.sin(T * 2); }
    }
    const b = comp(e, 'bay'), bo = b.dead ? 0 : sat(Math.max((b.charge || 0) * (e.comps ? 2 : 0), e.open || 0)); P.bayGlow.hide = b.dead || bo < .02;
    if (b.dead) { P.bayDoorL.hide = true; P.bayDoorR.rz = .5; P.bayDoorR.rx = .16; P.bayDoorR.y = -.3; P.bay.y = -.05; } else { P.bayDoorL.rz = 1.95 * bo; P.bayDoorR.rz = -1.95 * bo; }
    const c = comp(e, 'core'), co = sat(e.open || 0); if (c.dead) { P.reactor.hide = true; P.shutterL.hide = true; P.shutterR.rz = -1.1; P.shutterR.rx = .3; P.shutterR.y = -.15; } else { P.shutterL.rz = 1.85 * co; P.shutterR.rz = -1.85 * co; P.reactor.ry = T * 1.5; P.reactor.y = .05 * Math.sin(T * 5) * co; }
    P.radar.ry = T * .9;
  } };
}

export default { assault, fortress };
