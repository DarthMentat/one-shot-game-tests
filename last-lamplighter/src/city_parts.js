// Facade and roof parts for city.js. Everything writes into the current mesher pair (m solid, g glowing) in the current local frame:
// u to the right along the facade, y up from the street, z out of the wall.
import { RNG, TAU, clamp, lerp } from './shared.js'; import { B, DOORS, GOODS, ICONS, SG, lin } from './city_kit.js';
export let m, g, R, D; export const setup = (a, b, r, d) => { m = a ?? m; g = b ?? g; R = r ?? R; D = d ?? D; };
export const ST = 3.3, WHITE = [1, 1, 1], FIRE = 1;
export const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], vary = (c, a = .08) => { const k = R.range(1 - a, 1 + a); return [c[0] * k * R.range(.98, 1.02), c[1] * k, c[2] * k * R.range(.98, 1.02)]; };
// ---------------------------------------------------------------- light in the windows
/** candle, oil, gas: multiplies the painted room */
const WARM = [[1, .82, .58], [1, .74, .45], [1, .87, .68], [1, .68, .4], [1, .79, .53], [1, .84, .6]];
let BD = 0, SM = null; export const setBand = b => { BD = b; }; /** list that collects chimneys for the smoke */ export const smoke = a => { SM = a; };
export const puff = (kind, x, y, z, k = 1) => SM?.push({ x, y: y + m.oy, z, kind, band: BD, k });
/** Prepares the glow mesher for one pane that wakes with its street (o.thr: at that life, else its own moment; o.k brightness; who: 1 | 2 people may pass, see Mesher.life). False: nobody lives here. */
export function wake(o = {}, who = 0) {
  const q = R.next(), s = R.range(0, 100), t = R.int(0, WARM.length - 1), k = R.range(.55, 1.05), w = R.chance(.2); if (o.lit === false || o.thr == null && q > .95) return false;
  g.as(m); g.L = o.L || 0; g.life(BD, o.thr ?? (q < .012 ? -1 : .04 + .84 * q), s, w ? who : 0); g.T(o.tint || WARM[t], k * (o.k || 1)); return true;
}
/** both pictures of one pane: f(mesher, lit) */
export const pane = (f, o, who) => { m.T(WHITE); f(m, false); if (wake(o, who)) f(g, true); };
/** pictures behind the panes: mostly curtains and lamplight, now and then a plant, a table lamp or somebody standing there */
export const room = () => R.chance(.07) ? R.pick([1, 9, 6]) : R.chance(.16) ? R.pick([2, 3, 10, 11]) : R.pick([0, 4, 5, 7, 8, 0, 4, 8]), parlour = () => R.chance(.08) ? 1 : R.pick([0, 2, 3, 4, 5, 6, 7, 5]), hall = () => R.chance(.08) ? 5 : R.chance(.24) ? R.pick([4, 6]) : 7;
export const shadeY = y => .66 + .34 * Math.min(1, y / 2.4);

// ---------------------------------------------------------------- walls with openings
let HO = []; // openings of the current run: [u0, u1, y0, y1, rise]
export const hole = (u0, u1, y0, y1, rise = 0) => { HO.push([u0, u1, y0, y1, rise]); };
const ARC = 8;
const arcY = (w, rise, t) => { const r = (w * w / 4 + rise * rise) / (2 * rise), x = (t - .5) * w; return Math.sqrt(Math.max(0, r * r - x * x)) - (r - rise); };
/** tessellates the wall 0..W, y0..y1 around the holes, storey by storey */
export function walls(W, y0, y1, b, col, o = {}) {
  const us = o.us || 0, kt = o.kt ?? .9; HO.sort((p, q) => p[0] - q[0]); let a = y0; const z = o.z || 0;
  while (a < y1 - .01) {
    let c = Math.min(y1, (Math.floor((a + 1e-3) / ST) + 1) * ST); if (y1 - c < .5) c = y1; // the parapet joins the last storey
    const k = y => shadeY(y) * (y > y1 - .8 ? lerp(1, kt, (y - y1 + .8) / .8) : 1), Q = (u0, u1, p, q) => { if (q - p > .004 && u1 - u0 > .004) { m.T(col); m.wall(u0, u1, p, q, z, b, k(p), k(q), us); } }; let u = 0;
    for (const h of HO) { const p = Math.max(a, h[2]), q = Math.min(c, h[3]); if (q <= p + .01) continue; if (h[0] < u - .001) { u = Math.max(u, h[1]); continue; } Q(u, h[0], a, c); Q(h[0], h[1], a, p); Q(h[0], h[1], q, c); u = h[1]; }
    Q(u, W, a, c); a = c;
  }
  for (const [u0, u1, , h1, rise] of HO) if (rise && h1 > y0 && h1 <= y1 + .01) { const w = u1 - u0, s = h1 - rise, k = shadeY(h1); m.T(col); for (let i = 0; i < ARC; i++) { const t0 = i / ARC, t1 = (i + 1) / ARC, v0 = B.BRK === b || b.per > 2 ? .4 : .2; m.quad(u0 + w * t0, s + arcY(w, rise, t0), z, u0 + w * t1, s + arcY(w, rise, t1), z, u0 + w * t1, h1, z, u0 + w * t0, h1, z, m.uo + u0 + w * t0, b.y + v0 + rise, m.uo + u0 + w * t1, b.y + v0, k); } }
  if (!o.hold) HO = [];
}
/** voussoirs around an arched opening */
export function archRing(u0, u1, y1, rise, col, t = .2, z = .035, key = true, b = B.STN) {
  const w = u1 - u0, s = y1 - rise, n = ARC; m.T(col); const P = q => { const x = (q - .5) * w, y = arcY(w, rise, q), r = (w * w / 4 + rise * rise) / (2 * rise), cy = rise - r, l = Math.hypot(x, y - cy), f = (l + t) / l; return [u0 + w / 2 + x, s + y, u0 + w / 2 + x * f, s + cy + (y - cy) * f]; };
  let p = P(0); for (let i = 0; i < n; i++) { const q = P((i + 1) / n), k = i % 2 ? .92 : 1.06; m.quad(p[0], p[1], z, q[0], q[1], z, q[2], q[3], z, p[2], p[3], z, i * .5 + .1, b.y + .36, i * .5 + .4, b.y + .1, k); m.quad(p[2], p[3], z, q[2], q[3], z, q[2], q[3], 0, p[2], p[3], 0, i * .5, b.y + .2, i * .5 + .3, b.y + .1, 1.15); p = q; }
  if (key) { m.T(col, 1.08); m.box(u0 + w / 2 - .09, y1 - .05, 0, u0 + w / 2 + .09, y1 + t + .07, z + .05, B.PNT); }
}
export function reveal(u0, u1, y0, y1, dep, col, sill = true) { const v = B.PNT.y; m.T(col); if (m.s > 0) m.quad(u0, y0, 0, u0, y0, -dep, u0, y1, -dep, u0, y1, 0, 0, v + .5, .2, v + .1, .72, .56); else m.quad(u1, y0, -dep, u1, y0, 0, u1, y1, 0, u1, y1, -dep, 0, v + .5, .2, v + .1, .72, .56); if (sill) m.quad(u0, y0, 0, u1, y0, 0, u1, y0, -dep, u0, y0, -dep, 0, v + .3, u1 - u0, v + .1, 1.05); }
export const lintel = (kind, u0, u1, y1, col, b = B.PNT) => {
  const c = (u0 + u1) / 2; m.T(col); if (kind === 'none') return;
  if (kind === 'splay') { const z = .03; m.quad(u0 - .02, y1, z, u1 + .02, y1, z, u1 + .14, y1 + .26, z, u0 - .14, y1 + .26, z, u0, b.y + .4, u1, b.y + .1, 1); m.quad(u0 - .14, y1 + .26, z, u1 + .14, y1 + .26, z, u1 + .14, y1 + .26, 0, u0 - .14, y1 + .26, 0, u0, b.y + .3, u1, b.y + .1, 1.2); m.box(c - .08, y1 - .02, 0, c + .08, y1 + .31, .07, b, 1.05); return; }
  m.box(u0 - .13, y1, 0, u1 + .13, y1 + .22, .05, b); if (kind === 'key') m.box(c - .09, y1 - .03, 0, c + .09, y1 + .29, .095, b, 1.06);
  if (kind === 'hood' || kind === 'ped') { for (const s of [-1, 1]) m.box(c + s * ((u1 - u0) / 2 + .09) - .055, y1 - .16, 0, c + s * ((u1 - u0) / 2 + .09) + .055, y1 + .22, .13, b, 1, 1.2, .7); m.box(u0 - .22, y1 + .22, 0, u1 + .22, y1 + .31, .2, b, 1.06); }
  if (kind === 'ped') pediment(u0 - .22, u1 + .22, y1 + .31, .34, .17, col, b);
};
export function pediment(u0, u1, y, h, z, col, b = B.PNT) { const c = (u0 + u1) / 2; m.T(col, .86); m.tri(u0, y, z - .05, u1, y, z - .05, c, y + h, z - .05, b, .8, 1); m.T(col, 1.05); for (const [a, e, ya, ye] of [[u0, c, y, y + h], [c, u1, y + h, y]]) { m.quad(a, ya, z, e, ye, z, e, ye + .07, z, a, ya + .07, z, a, b.y + .2, e, b.y + .1, 1); m.quad(a, ya + .07, z, e, ye + .07, z, e, ye + .07, 0, a, ya + .07, 0, a, b.y + .3, e, b.y + .1, 1.15); } }
export const archi = (u0, u1, y0, y1, col, w = .1, z = .045) => { m.T(col); m.box(u0 - w, y0, 0, u0, y1, z, B.PNT); m.box(u1, y0, 0, u1 + w, y1, z, B.PNT); };
export const sill = (u0, u1, y, col, d = .1, br = false) => { m.T(col); m.box(u0 - .1, y - .1, 0, u1 + .1, y, d, B.PNT, 1, 1.25, .75); if (br) for (const u of [u0, u1 - .1]) m.box(u, y - .24, 0, u + .1, y - .1, d * .7, B.PNT, .9); };
/**
 * Window: opening + frame + glass. o: st 'dark' | 'lit', fr frame group 0-3, big (128 px picture), arch rise, lintel, sill, dep, trim, ring, shut (shutter tint), box (flower box)
 */
export function win(u0, u1, y0, y1, o) {
  const rise = o.arch || 0, dep = o.dep || .15, tr = o.trim, c = (u0 + u1) / 2, z = -dep, tall = o.fac && y1 - y0 > 2.9; hole(u0, u1, y0, y1, rise); reveal(u0, u1, y0, y1 - rise * .6, dep, o.rev || tr);
  const shut = !o.fac && R.chance(o.close ?? .3), n = tall ? Math.round((y1 - y0) / 2) : 1; m.T(WHITE);
  if (shut) { const t = o.shutT ?? DOORS.panel; m.T(o.shutC || D.shut); m.cell(u0, c, y0, y1, z, B.DOR, t, 1, .75, .95); m.cell(c, u1, y0, y1, z, B.DOR, t, 1, .7, .9); }
  else if (o.fac) for (let i = 0; i < n; i++) m.cell(u0, u1, y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n, z, B.FAC, R.int(0, 3), 2, .8, 1);
  else if (o.big) { const f = (o.fr || 0) * 4, q = R.int(0, 1); m.cell(u0, c, y0, y1, z, B.WIN, f + q, 1, .8, 1); m.cell(c, u1, y0, y1, z, B.WIN, f + q, 1, .8, 1); } else m.cell(u0, u1, y0, y1, z, B.WIN, (o.fr || 0) * 4 + R.int(0, 3), 1, .8, 1);
  if (wake(o, o.fac ? 0 : o.big ? 2 : 1)) { if (o.fac) for (let i = 0; i < n; i++) g.cell(u0, u1, y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n, z + .02, B.FAC, hall(), 2, 1.1 - .25 * i, .9 - .25 * i); else if (o.big) g.cell(u0, u1, y0, y1, z + .02, B.LI2, parlour(), 2); else g.cell(u0, u1, y0, y1, z + .02, B.LIT, o.lead ? R.pick([12, 12, 13, 15]) : room(), 1); }
  if (rise) { if (o.ring !== 0) archRing(u0, u1, y1, rise, o.ringC || tr, o.ring || .2, .045, o.key ?? true, o.ringB); } else if (o.lintel) lintel(o.lintel, u0, u1, y1, tr);
  if (o.sill !== false) sill(u0, u1, y0, tr, o.sd || .1, o.br); if (o.arc) archi(u0, u1, y0, y1 - rise, tr);
  if (o.shut) { const w = Math.min(.5, (u1 - u0) * .5); for (const s of [0, 1]) { if (R.chance(.1)) continue; const a = s ? u1 + .02 : u0 - w - .02, t = R.chance(.12) ? R.range(.1, .22) * (s ? 1 : -1) : 0, y = y1 - rise, d = t ? .1 : 0; m.T(o.shutC || D.shut); m.quad(a + t, y0 - d, .045, a + w + t, y0 - d * .4, .045, a + w, y - d * .3, .045, a, y - d, .045, o.shut + .012, B.DOR.y + 1.988, o.shut + .988, B.DOR.y + .012, .85, 1.05); if ((m.s > 0) === !!s && !t) m.box(a, y0, 0, a + w, y, .04, B.PNT, .5); } }
  if (o.box) flowers(u0, u1, y0);
}
export function flowers(u0, u1, y, z = y < 2.4 ? 0 : .02) { const d = y < 2.4 ? .1 : .2; m.T(lin(0x5a4636)); m.box(u0 + .02, y - .02, z, u1 - .02, y + .13, z + d, B.PLK); m.T(lin(0x5d7a4c), 1); for (let u = u0 + .05; u < u1 - .16; u += .17) { const h = R.range(.12, .26); m.box(u, y + .1, z + .01, u + .16, y + .1 + h, z + d - .015, B.TAR, R.range(.55, 1)); if (R.chance(.6)) { m.T(R.pick([lin(0xa0524a), lin(0xb89a5c), lin(0xa8a0a8)])); m.box(u + .04, y + .1 + h, z + d * .4, u + .1, y + .14 + h, z + d * .8, B.PNT); m.T(lin(0x5d7a4c)); } } }
/** panel facing the camera in the plane u = const, from z0 out to z1 */
export const side = (u, z0, z1, y0, y1, b, k = 1, r) => { const h = b.h, q = r || h / (y1 - y0), w = (z1 - z0) * q; if (m.s > 0) m.quad(u, y0, z1, u, y0, z0, u, y1, z0, u, y1, z1, 0, b.y + h - .012, w, b.y + .012, k); else m.quad(u, y0, z0, u, y0, z1, u, y1, z1, u, y1, z0, 0, b.y + h - .012, w, b.y + .012, k); };

// ---------------------------------------------------------------- trims
export const course = (u0, u1, y, col, h = .12, z = .05, b = B.PNT) => { m.T(col); m.box(u0, y, 0, u1, y + h, z, b, 1, 1.25, .8); };
/** cornice whose top edge is y; ext lengthens the ends around an exposed corner */
export function cornice(u0, u1, y, o) {
  const { col, h = .75, d = .42, kind = 'br', el = 0, er = 0 } = o, a = u0 - el * d, b = u1 + er * d, H = h; m.T(col);
  if (kind === 'brick') { const c = o.brick; m.T(c, .95); const n = Math.round((u1 - u0) / .36); for (let i = 0; i < n; i++) { const u = u0 + (i + .15) * (u1 - u0) / n; m.box(u, y - .5, 0, u + .2, y - .2, .1, B.BRK, .92); } m.T(c, 1.05); m.box(a, y - .2, 0, b, y - .06, .14, B.BRK); m.T(col); m.box(a, y - .07, 0, b, y, .18, B.STN, 1, 1.2); return; }
  m.strip(u0, u1, y - H, y - .24, .05, kind === 'egg' ? B.TR2 : B.TR3, .72, .9); m.box(u0, y - H - .07, 0, u1, y - H, .09, B.PNT, 1, 1.2); m.strip(u0, u1, y - .27, y - .13, d * .5, B.TRM, .8, .95);
  m.box(a, y - .13, 0, b, y - .05, d * .88, B.PNT, .96, 1.1, .8); m.box(a - .03 * el, y - .05, 0, b + .03 * er, y, d, B.PNT, 1.04, 1.16);
  if (kind === 'br') { const n = Math.max(1, Math.round((u1 - u0) / (o.gap || .72))); for (let i = 0; i <= n; i++) { const u = clamp(u0 + (u1 - u0) * i / n, u0 + .07, u1 - .07), w = i % n ? .055 : .08; m.box(u - w, y - H * .62, 0, u + w, y - .13, d * .74, B.PNT, 1, 1, .85); m.box(u - w, y - H - .02, 0, u + w, y - H * .62, d * .36, B.PNT, .95, 1.1, .75); } }
}
export const quoins = (u, w, y0, y1, col, z = .035, b = B.STN) => { m.T(col); const s = w > 0 ? 1 : -1; let i = 0; for (let y = y0; y < y1 - .2; y += .33) { const q = Math.abs(w) * (i++ % 2 ? .66 : 1); m.box(s > 0 ? u : u - q, y + .015, 0, s > 0 ? u + q : u, Math.min(y1, y + .315), z, b, R.range(.94, 1.06)); } };
export function pilaster(u, w, y0, y1, col, z = .08, b = B.STN, cap = true) { m.T(col); m.box(u - w / 2, y0, 0, u + w / 2, y1, z, b); if (cap) { m.box(u - w / 2 - .05, y0, 0, u + w / 2 + .05, y0 + .24, y0 < 2.4 ? Math.max(z, .1) + .002 : z + .05, B.PNT); m.box(u - w / 2 - .05, y1 - .26, 0, u + w / 2 + .05, y1 - .18, z + .04, B.PNT); m.box(u - w / 2 - .09, y1 - .1, 0, u + w / 2 + .09, y1, z + .09, B.PNT, 1.05); for (const s of [-1, 1]) m.box(u + s * w * .36 - .05, y1 - .19, 0, u + s * w * .36 + .05, y1 - .1, z + .1, B.PNT, .95); } }
export const downpipe = (u, y0, y1) => { m.T(D.iron, 1.1); m.tube(u, y0 + .12, .055, u, y1 - .2, .055, .045, .045, 6, B.PNT); for (let y = y0 + .9; y < y1 - .4; y += 1.65) m.box(u - .08, y, 0, u + .08, y + .06, .1, B.PNT, .9); m.box(u - .1, y1 - .34, 0, u + .1, y1 - .12, .18, B.PNT); if (y0 < .1) m.bar(u, .14, .055, u, .05, .1, .045, B.PNT); };
/** sign board from the painted set; w decides the width, centred on u */
export function board(u, y, w, id, z = .06, h = w * 48 / 256, frame = true) { if (frame) { m.T(D.iron, .9); m.box(u - w / 2 - .035, y - .035, 0, u + w / 2 + .035, y + h + .035, z - .012, B.PNT); } m.T(WHITE); m.cell(u - w / 2, u + w / 2, y, y + h, z, B.SGN, id & 3, 4, 1, 1, id >> 2, .75); }
/** iron bracket with a hanging picture sign, at right angles to the wall */
export function hangSign(u, y, icon, len = .95) { const i = ICONS.indexOf(icon); m.T(D.iron, 1.2); m.bar(u, y, 0, u, y, len, .025, B.PNT); m.bar(u, y - .42, 0, u, y - .02, len * .7, .016, B.PNT); m.box(u - .06, y - .5, 0, u + .06, y + .08, .03, B.PNT); for (const z of [len * .38, len * .84]) m.bar(u, y - .16, z, u, y, z, .009, B.PNT); const k = i + .012, z0 = len * .61 - .45, z1 = z0 + .9, v = B.ICO.y; m.T(WHITE); if (m.s > 0) m.quad(u + .02, y - 1.02, z1, u + .02, y - 1.02, z0, u + .02, y - .12, z0, u + .02, y - .12, z1, k, v + .988, k + .976, v + .012, 1); else m.quad(u - .02, y - 1.02, z0, u - .02, y - 1.02, z1, u - .02, y - .12, z1, u - .02, y - .12, z0, k, v + .988, k + .976, v + .012, 1); }
export function awning(u0, u1, y, drop, out, kind) { const w = u1 - u0, c = kind * 4 + .2, val = .2, b = B.AWN, s = b.y + .72; m.T(WHITE); m.quad(u0, y - drop, out, u1, y - drop, out, u1, y, .03, u0, y, .03, c, s, c + Math.min(3.6, w), b.y + .02, 1, .86); m.quad(u0, y - drop - val, out, u1, y - drop - val, out, u1, y - drop, out, u0, y - drop, out, c, b.y + .985, c + Math.min(3.6, w), s, .8, .95); const e = m.s > 0 ? u1 : u0; m.quad(...(m.s > 0 ? [e, y - drop, out, e, y - drop, .03, e, y, .03, e, y, .03] : [e, y - drop, .03, e, y - drop, out, e, y, .03, e, y, .03]), c, s, c + .7, b.y + .1, .7); m.T(D.iron); for (const u of [u0 + .04, u1 - .04]) m.bar(u, y - drop - .02, out - .02, u, y - drop - .3, .02, .014, B.PNT); }
export const tie = (u, y) => { m.T(D.iron, 1.15); m.box(u - .17, y - .03, 0, u + .17, y + .03, .04, B.PNT); m.box(u - .03, y - .17, 0, u + .03, y + .17, .042, B.PNT); };
export const ivy = (u0, u1, y0, y1, z = .07) => { m.T(lin(0x4c6048), R.range(.8, 1.1)); const o = R.int(0, 9) + .3; m.quad(u0, y0, z, u1, y0, z, u1, y1, z, u0, y1, z, o, B.IVY.y + 1.98, o + (u1 - u0) * .8, B.IVY.y + .03, .8, 1.15); };

// ---------------------------------------------------------------- doors
/** o: type (DOORS), leaves, transom height (0 none), lit transom, sur: none | flat | hood | ped | arch, dep */
export function door(u, w, y0, y1, o = {}) {
  const u0 = u - w / 2, u1 = u + w / 2, dep = o.dep || .2, th = o.transom || 0, yt = y1 - th, n = o.leaves || (w > 1.25 ? 2 : 1), rise = o.arch || 0, tr = o.trim; hole(u0, u1, y0, y1, rise); reveal(u0, u1, y0, y1 - rise * .5, dep, tr, true); m.T(o.tint || WHITE); if (o.vest) o.vest(u0, u1, y0, yt); else for (let i = 0; i < n; i++) { const a = u0 + w * i / n, b = u0 + w * (i + 1) / n; i % 2 ? m.quad(a, y0, -dep, b, y0, -dep, b, yt, -dep, a, yt, -dep, o.type + .988, B.DOR.y + 1.988, o.type + .012, B.DOR.y + .012, .9, 1) : m.cell(a, b, y0, yt, -dep, B.DOR, o.type, 1, .9, 1); }
  if (th) { m.T(WHITE); m.cell(u0, u1, yt, y1, -dep, B.WIN, 1, 1, 1, 1, 0, B.WIN.h, .05, .45); if (wake(o)) g.cell(u0, u1, yt, y1, -dep + .02, B.LIT, 7, 1, 1, 1, 0, B.LIT.h, .52, .95); m.T(tr); m.box(u0, yt - .04, -dep, u1, yt + .04, -dep + .06, B.PNT, .8); }
  m.T(tr); m.box(u0 - .04, y0 - .06, -.02, u1 + .04, y0, .07, B.STN, 1.05); if (rise) archRing(u0, u1, y1, rise, tr); const s = o.sur || 'none'; if (s === 'none' || rise) return;
  if (s === 'flat') { archi(u0, u1, y0, y1, tr, .12); lintel('key', u0, u1, y1, tr); return; } pilaster(u0 - .15, .22, y0, y1 + .1, tr, .09); pilaster(u1 + .15, .22, y0, y1 + .1, tr, .09); m.T(tr); m.box(u0 - .32, y1 + .1, 0, u1 + .32, y1 + .34, .12, B.PNT); m.strip(u0 - .3, u1 + .3, y1 + .12, y1 + .32, .125, B.TR2, .9); m.box(u0 - .4, y1 + .34, 0, u1 + .4, y1 + .43, .28, B.PNT, 1.05); for (const e of [u0 - .15, u1 + .15]) m.box(e - .07, y1 - .12, 0, e + .07, y1 + .34, .23, B.PNT, .98); if (s === 'ped') pediment(u0 - .4, u1 + .4, y1 + .43, .42, .24, tr);
}
/** big warehouse doors on an iron track */
export function slideDoor(u, w, h, open, tint = WHITE) {
  const u0 = u - w / 2, u1 = u + w / 2; hole(u0, u1, 0, h); reveal(u0, u1, 0, h, .22, D.wood, false); m.T(D.dark, .5); m.quad(u0, .02, -.2, u1, .02, -.2, u1, h, -.2, u0, h, -.2, 0, B.PNT.y + .6, w, B.PNT.y + .1, 1, .4);
  const q = w / 2, sh = open ? -q * .72 : 0; m.T(tint); m.cell(u0 + sh, u0 + q + sh, .03, h + .1, .055, B.DOR, DOORS.slide, 1, .8, 1); m.box(u0 + sh, .03, 0, u0 + q + sh, h + .1, .05, B.PLK, .8); m.cell(u0 + q - sh * 0, u1, .03, h + .1, .055, B.DOR, DOORS.slide, 1, .8, 1); m.box(u0 + q, .03, 0, u1, h + .1, .05, B.PLK, .8);
  m.T(D.iron, 1.2); m.box(u0 - q * .7, h + .14, 0, u1 + .15, h + .22, .1, B.PNT); for (const a of [u0 + sh + .18, u0 + q + sh - .18, u0 + q + .18, u1 - .18]) { m.box(a - .035, h - .12, .05, a + .035, h + .2, .085, B.PNT); m.tube(a, h + .18, .06, a, h + .18, .12, .07, .07, 8, B.PNT, 1.1, true); }
  if (open && wake({ L: FIRE, k: .25, tint: [1, .7, .42] })) { g.cell(u0 + q * .3, u0 + q, .05, h * .7, -.19, B.LI2, 3, 2, 1, .2); }
}
/** a piece of laundry hanging from y, swaying at its lower edge */
export function cloth(u0, u1, y, z, c, h = u1 - u0, col = WHITE, k = 1) { m.T(col, k * R.range(.8, 1)); m.w0 = 205; m.keep = true; m.quad(u0, y - h, z, u1, y - h, z, u1, y, z, u0, y, z, c + .012, B.LAU.y + .988, c + .988, B.LAU.y + .012, .85, 1); m.keep = false; m.w0 = 255; }

// ---------------------------------------------------------------- roof furniture (world frame)
const bx = (x, y, z, w, h, d, b, k, t) => { m.id(x, y, z); m.box(-w / 2, 0, -d / 2, w / 2, h, d / 2, b, k, t); };
export function chimney(x, y, z, w, d, h, col, pots = true) { m.T(col); bx(x, y - .1, z, w, h - .06, d, B.BRK, .92); m.T(col, 1.1); bx(x, y + h - .3, z, w + .09, .1, d + .09, B.BRK); m.T(D.stone, .9); bx(x, y + h - .16, z, w + .12, .1, d + .12, B.PNT, 1, 1); m.T(D.dark, .7); bx(x, y + h - .06, z, w * .7, .012, d * .7, B.PNT); if (!pots) return; const n = Math.max(1, Math.round(Math.max(w, d) / .36)); if (R.chance(.6)) puff('chimney', x, y + h + .4, z, R.range(.5, 1)); m.thin(true); for (let i = 0; i < n; i++) { const o = (i + .5) / n - .5, px = w > d ? o * w * .9 : 0, pz = w > d ? 0 : o * d * .9; m.id(x, y, z); m.T(R.pick([lin(0x9a5c40), lin(0x8a6a50), lin(0x6e5a4c)])); m.tube(px, h - .07, pz, px, h + .4, pz, .125, .095, 7, B.PNT); m.tube(px, h + .37, pz, px, h + .45, pz, .12, .12, 7, B.PNT, 1.1); m.T(D.dark, .3); m.tube(px, h + .445, pz, px, h + .455, pz, .09, .09, 7, B.PNT, 1, true); } m.thin(false); }
/** ridge skylight, faintly lit from below */
export function skylight(x, y, z, w, d, lit) { m.id(x, y, z); m.T(D.iron, 1.2); m.box(-w / 2, 0, -d / 2, w / 2, .16, d / 2, B.PNT); const h = .16 + Math.min(w, d) * .3, n = Math.max(1, Math.round((w > d ? w : d) / .55)); pane((M, on) => { const c = on ? 7 : 1, b = on ? B.LIT : B.WIN; if (on) g.mv(0, .02, 0); for (let i = 0; i < n; i++) { const a = -.5 + i / n, e = -.5 + (i + 1) / n; if (w > d) M.quad(a * w, .16, d / 2, e * w, .16, d / 2, e * w, h, 0, a * w, h, 0, c + .08, b.y + 1.86, c + .92, b.y + 1.1, 1); else M.quad(w / 2, .16, -a * d, w / 2, .16, -e * d, 0, h, -e * d, 0, h, -a * d, c + .08, b.y + 1.86, c + .92, b.y + 1.1, 1); } }, { lit, k: .5 }); m.T(D.iron, 1.3); if (w > d) { m.bar(-w / 2, h, 0, w / 2, h, 0, .03, B.PNT); for (let i = 0; i <= n; i++) m.bar(-w / 2 + w * i / n, .17, d / 2, -w / 2 + w * i / n, h, 0, .014, B.PNT); m.tri(w / 2, .16, d / 2, w / 2, .16, -d / 2, w / 2, h, 0, B.PNT); } else { m.bar(0, h, -d / 2, 0, h, d / 2, .03, B.PNT); for (let i = 0; i <= n; i++) m.bar(w / 2, .17, -d / 2 + d * i / n, 0, h, -d / 2 + d * i / n, .014, B.PNT); m.tri(-w / 2, .16, d / 2, w / 2, .16, d / 2, 0, h, d / 2, B.PNT); } }
export const cowl = (x, y, z, h = .6) => { m.id(x, y, z); m.T(D.tin, .95); m.tube(0, 0, 0, 0, h, 0, .1, .1, 8, B.MET); m.tube(0, h - .03, 0, 0, h + .14, 0, .19, .05, 8, B.MET, 1.1); m.tube(0, h - .1, 0, 0, h - .06, 0, .14, .14, 8, B.MET); };
/** washing line on two poles across a roof */
export function roofWash(x0, z0, x1, z1, y, h) { const n = Math.hypot(x1 - x0, z1 - z0); m.id(0, 0, 0); m.thin(true); m.T(D.wood, .9); for (const [x, z] of [[x0, z0], [x1, z1]]) { m.tube(x, y, z, x, y + h, z, .04, .03, 5, B.PLK); m.bar(x - .2, y + h - .08, z, x + .2, y + h - .08, z, .02, B.PLK); } line(x0, y + h - .06, z0, x1, y + h - .06, z1, n * .05); m.thin(false); }
/** rope with washing between two world points */
export function line(x0, y0, z0, x1, y1, z1, sag = .25, dens = 1) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), N = 8, at = t => [x0 + dx * t, lerp(y0, y1, t) - sag * 4 * t * (1 - t), z0 + dz * t]; m.id(0, 0, 0); m.T(D.rope); m.w0 = m.w1 = 255; let p = at(0); for (let i = 1; i <= N; i++) { const q = at(i / N); m.bar(p[0], p[1], p[2], q[0], q[1], q[2], .012, B.PNT); p = q; }
  let d = .25; const ry = Math.atan2(-dz, dx), f = Math.cos(ry) * .54 - Math.sin(ry) * -.54; while (d < L - .5) { const c = R.pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 2, 4, 10, 0]), w = c % 8 < 2 ? R.range(.8, 1.05) : c % 8 === 7 ? .55 : .66, h = c % 8 === 4 || c % 8 === 5 ? .95 : c % 8 < 2 ? R.range(.65, .9) : .66; if (d + w > L - .2) break; if (R.chance(dens)) { const a = at(d / L), b = at((d + w) / L), k = R.range(.72, .95); m.T(WHITE, k); m.keep = true; m.w0 = 196; const v = B.LAU.y, back = Math.sin(ry + Math.PI / 4) < -.02 || (Math.sin(ry) * .54 + Math.cos(ry) * .54) < 0, [p0, p1] = back ? [b, a] : [a, b]; m.quad(p0[0], p0[1] - h, p0[2], p1[0], p1[1] - h, p1[2], p1[0], p1[1] + .01, p1[2], p0[0], p0[1] + .01, p0[2], c + .012, v + .988, c + .988, v + .012, .85, 1); m.keep = false; m.w0 = 255; } d += w + R.range(.05, .3); }
}
/** square of roof rails, hatch, puddle and other small matters */
export function roofBits(x, y, z) { const q = R.next(); m.id(x, y, z); if (q < .3) { m.T(D.wood, .7); m.box(-.4, 0, -.35, .4, .14, .35, B.PLK); m.T(D.tin, .8); m.box(-.44, .14, -.39, .44, .2, .39, B.TIN, .9); } else if (q < .55) { m.T(D.dark, 1.4); m.top(-.7, .7, -.5, .5, .012, B.TAR, .7); m.T(D.wood, .7); m.box(-.5, .012, -.05, .6, .07, .09, B.PLK); } else if (q < .8) { m.T(D.tin, 1); m.tube(-.7, .1, 0, .7, .1, 0, .06, .06, 6, B.MET); m.box(-.74, 0, -.09, -.64, .18, .09, B.PNT); m.tube(.7, .1, 0, .7, .4, 0, .06, .06, 6, B.MET); } else { m.T(D.wood, .75); for (let i = 0; i < 4; i++) m.box(-.6, i * .07, -.2 + i * .02, .6, i * .07 + .06, .15 + i * .02, B.PLK, R.range(.8, 1.1)); } }
export { DOORS, SG, bx };

/** clipped greenery filling a rectangle: a bumpy skin with a coat of leaves */
export function hedge(x0, x1, z0, z1, h, col = lin(0x46583f)) {
  const nx = Math.max(1, Math.round((x1 - x0) / .36)), nz = Math.max(1, Math.round((z1 - z0) / .36)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz, Y = [], O = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const e = i === 0 || j === 0 || i === nx || j === nz; Y.push(h - (e ? R.range(.07, .15) : R.range(0, .12))); O.push(e ? 0 : R.range(-.1, .1), e ? 0 : R.range(-.1, .1)); }
  const n = (i, j) => j * (nx + 1) + i, X = (i, j) => x0 + i * sx + O[n(i, j) * 2], Z = (i, j) => z0 + j * sz + O[n(i, j) * 2 + 1], v = B.TAR.y + .3; m.id(0, 0, 0); m.T(col);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const u = R.range(0, 9); m.quad(X(i, j + 1), Y[n(i, j + 1)], Z(i, j + 1), X(i + 1, j + 1), Y[n(i + 1, j + 1)], Z(i + 1, j + 1), X(i + 1, j), Y[n(i + 1, j)], Z(i + 1, j), X(i, j), Y[n(i, j)], Z(i, j), u, v + .36, u + .36, v, R.range(.8, 1.2)); }
  for (let i = 0; i < nx; i++) m.quad(X(i, nz), 0, z1, X(i + 1, nz), 0, z1, X(i + 1, nz), Y[n(i + 1, nz)], z1, X(i, nz), Y[n(i, nz)], z1, i * .36, v + h, i * .36 + .36, v, .5, R.range(.85, 1.1)); for (let j = 0; j < nz; j++) m.quad(x1, 0, Z(nx, j + 1), x1, 0, Z(nx, j), x1, Y[n(nx, j)], Z(nx, j), x1, Y[n(nx, j + 1)], Z(nx, j + 1), j * .36, v + h, j * .36 + .36, v, .45, R.range(.75, 1));
  m.T(col, 1.7); const L = B.IVY.y; for (let a = z0; a < z1 - .1; a += .9) { const b = Math.min(z1, a + .9), u = R.int(0, 9); m.quad(x0, h - .01, b, x1, h - .01, b, x1, h - .01, a, x0, h - .01, a, u, L + 1.06 + (b - a), u + x1 - x0, L + 1.06, 1); } m.quad(x0, .02, z1 + .03, x1, .02, z1 + .03, x1, h, z1 + .03, x0, h, z1 + .03, 3, L + 1.97, 3 + x1 - x0, L + 1.97 - h, .7, 1.1); m.quad(x1 + .03, .02, z1, x1 + .03, .02, z0, x1 + .03, h, z0, x1 + .03, h, z1, 6, L + 1.97, 6 + z1 - z0, L + 1.97 - h, .6, 1);
}

/** the front half of a room behind an opening, seen when the door stands open: slot of lampU = how far it is open */
export function vestibule(u0, u1, y0, y1, slot, dep = 1.35) {
  const v = B.PNT.y, a = m.s > 0 ? u0 : u1; for (const M of [m, g]) { const on = M === g; if (on) { g.as(m); g.life(); g.L = slot; g.T([1, .62, .3], .8); } else m.T(D.dark, .25); const e = on ? .02 : 0, q = a + (m.s > 0 ? e : -e);
    m.s > 0 ? M.quad(q, y0, 0, q, y0, -dep, q, y1, -dep, q, y1, 0, 0, v + .9, 1.4, v + .1, .4, .7) : M.quad(q, y0, -dep, q, y0, 0, q, y1, 0, q, y1, -dep, 0, v + .9, 1.4, v + .1, .4, .7);
    M.quad(u0, y0 + e, 0, u1, y0 + e, 0, u1, y0 + e, -dep, u0, y0 + e, -dep, 0, B.PLK.y + .9, 1.3, B.PLK.y + .1, .55, .8); if (on) { g.T([1, .74, .42], 1.25); g.cell(u0, u1, y0, y1, -dep + e, B.LI2, 5, 2, 1, 1, 0, B.LI2.h, .1, 1); } else m.front(u0, u1, y0, y1, -dep, B.PNT); }
}
