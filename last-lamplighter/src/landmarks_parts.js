// Building parts for landmarks.js: blocks of a lot, roofs, windows, doors, chimneys, yards. All in N space (see landmarks_kit.js).
import { STOREY, clamp, lerp } from './shared.js'; import { T, WIN, SRC, SIGNS, col, mixc } from './landmarks_kit.js';

/** everything a lot needs while it is being drawn */
export function context(m, g, N, lot, D, rng, em) {
  const y = lot.y || 0, cap = lot.cap || N.capFor(lot), v = rng.range(.86, 1.14), tone = (hex, k = 1) => col(hex, +(k * v).toFixed(3)); m.cap = cap; m.low = y; m.safe = 99; for (let i = 0; i <= 12; i++) m.safe = Math.min(m.safe, cap(lerp(lot.x0, lot.x1, i / 12), lot.z0), cap(lot.x0, lerp(lot.z0, lot.z1, i / 12))); m.safe = Math.max(1, m.safe - .3);
  const K = { m, g, N, lot, D, rng, em, y, cap, tone, band: SRC.BAND + lot.band, white: tone(0xa39b8a), iron: col(D.metal, .55), dark: col(0x0c0e12), glow: [], doors: [] };
  K.wake = () => rng.chance(.74) ? rng.range(.1, .93) : 2; K.free = (x, z) => cap(x, z); // height limit over the floor of the lot
  for (const d of N.doors) if (d.lot === lot.id) K.doors.push(d);
  for (const l of N.lamps) if ((l.kind === 'glow' || l.kind === 'window') && l.wall) { const x = l.x - l.wall[0], z = l.z - l.wall[1]; if (l.wall[1] ? Math.abs(z - lot.z1) < .35 && x > lot.x0 && x < lot.x1 : Math.abs(x - lot.x1) < .35 && z > lot.z0 && z < lot.z1) K.glow.push({ side: l.wall[1] ? 'z' : 'x', u: l.wall[1] ? l.x : -l.z, wake: l.wake ?? .5 }); }
  K.lotH = (x, z) => { if (x < lot.x0 || x > lot.x1 || z < lot.z0 || z > lot.z1) return Math.max(0, N.over(x, z, lot) - y); const i = clamp((x - lot.x0) / (lot.x1 - lot.x0) * lot.nx | 0, 0, lot.nx - 1), j = clamp((z - lot.z0) / (lot.z1 - lot.z0) * lot.nz | 0, 0, lot.nz - 1); return lot.hs[i + j * lot.nx] * STOREY; };
  return K;
}

/** the lot as rectangles of equal storeys */
/** height limit for a roof over r whose ridge runs along x (X) or z: the lowest value on the whole ridge, the limit may start in the middle of a house */
export const ridgeCap = (K, r, X) => { let q = 99; for (let i = 0; i <= 8; i++) q = Math.min(q, X ? K.cap(lerp(r.x0 + .01, r.x1 - .01, i / 8), (r.z0 + r.z1) / 2) : K.cap((r.x0 + r.x1) / 2, lerp(r.z0 + .01, r.z1 - .01, i / 8))); return q; };
export function blocks(l) {
  const { nx, nz, hs } = l, done = new Uint8Array(nx * nz), out = [], X = i => lerp(l.x0, l.x1, i / nx), Z = j => lerp(l.z0, l.z1, j / nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (done[i + j * nx]) continue; const h = hs[i + j * nx]; let a = i + 1, b = j + 1; while (a < nx && !done[a + j * nx] && hs[a + j * nx] === h) a++; grow: while (b < nz) { for (let q = i; q < a; q++) if (done[q + b * nx] || hs[q + b * nx] !== h) break grow; b++; } for (let q = j; q < b; q++) for (let p = i; p < a; p++) done[p + q * nx] = 1; out.push({ x0: X(i), x1: X(a), z0: Z(j), z1: Z(b), hs: h, h: h * STOREY }); }
  return out;
}

// ---------------------------------------------------------------- roofs
/** pitched roof. along 'x' | 'z' = direction of the ridge. o: { roof, layer, wall, wallLayer, over, hip, pitch }. Returns the height of the ridge */
export function gable(K, r, E, along, o = {}) {
  const { m } = K, ov = o.over ?? .2, X = along === 'x', half = (X ? r.z1 - r.z0 : r.x1 - r.x0) / 2, mid = X ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, lim = ridgeCap(K, r, X), rise = Math.min(half * (o.pitch ?? .95), lim - (E - K.y) - .06), c = o.roof || K.tone(0x4a4f57), L = o.layer ?? T.SLATE, t = .09;
  if (rise < .5) return flat(K, r, E, o); const s = rise / half, y0 = E - s * ov, R = E + rise, hp = o.hip ? Math.min(half * .9, (X ? r.x1 - r.x0 : r.z1 - r.z0) * .45) : 0, P = X ? (a, y, b) => [a, y, b] : (a, y, b) => [b, y, a], a0 = (X ? r.x0 : r.z0) - ov * (o.hip ? 1 : .5), a1 = (X ? r.x1 : r.z1) + ov * (o.hip ? 1 : .5), b0 = mid - half - ov, b1 = mid + half + ov, q = (...p) => { X ? m.quad(...p, c, L) : m.quad(p[1], p[0], p[3], p[2], c, L); };
  q(P(a0, y0, b1), P(a1, y0, b1), P(a1 - hp, R, mid), P(a0 + hp, R, mid)); q(P(a1, y0, b0), P(a0, y0, b0), P(a0 + hp, R, mid), P(a1 - hp, R, mid));
  const edge = mixc(c, K.dark, .45); { const f = X ? m.face('z', b1) : m.face('x', b1), u0 = X ? a0 : -a1, u1 = X ? a1 : -a0; f.rect(u0, y0 - t, u1, y0, .001, edge); m.rod(f.P(u0, y0 - .06, .05), f.P(u1, y0 - .06, .05), .1, K.iron); }
  if (o.hip) { q(P(a1, y0, b1), P(a1, y0, b0), P(a1 - hp, R, mid), P(a1 - hp, R, mid)); q(P(a0, y0, b0), P(a0, y0, b1), P(a0 + hp, R, mid), P(a0 + hp, R, mid)); for (const b of [b0, b1]) m.rod(P(a1, y0 + .03, b), P(a1 - hp, R + .03, mid), .12, edge); }
  else { const e = X ? r.x1 : r.z1, w = o.wall || K.tone(K.D.brick), W = o.wallLayer ?? T.BRICK, f = X ? m.face('x', e) : m.face('z', e), u = X ? -mid : mid; m.quad(f.P(u - half, E - .02), f.P(u + half, E - .02), f.P(u, R - .02), f.P(u, R - .02), w, W); // gable end + barge boards or coping
    const cc = o.coping ? o.coping : mixc(c, K.dark, .3), cw = o.coping ? .2 : .13, d = ov * .5 + (o.coping ? .04 : .02); for (const sg of [-1, 1]) { const p = [[u + sg * (half + ov), y0], [u, R]], up = o.coping ? .096 : 0, pts = (sg > 0 ? p : [p[1], p[0]]).map(q => [q[0], q[1] + up]), off = cw + up * .8; f.band(pts, off, 0, d, cc, o.coping ? T.PLAIN : T.PLANK); if (o.coping) { const A = f.P(p[0][0], p[0][1] + .1, d), B = f.P(p[1][0], p[1][1] + .1, d), C = f.P(p[1][0], p[1][1] + .1, d - .34), D = f.P(p[0][0], p[0][1] + .1, d - .34); sg > 0 ? m.quad(A, D, C, B, cc) : m.quad(D, A, B, C, cc); } }
    const back = X ? m.face('x', r.x0) : m.face('z', r.z0); m.all = true; m.quad(back.P(u + half, E), back.P(u - half, E), back.P(u, R - .02), back.P(u, R - .02), w, W); m.all = false; }
  m.rod(P(a0 + hp, R + .02, mid), P(a1 - hp, R + .02, mid), .16, o.ridge || edge); return R;
}
/** flat roof behind a parapet */
export function flat(K, r, E, o = {}) {
  const { m } = K, room = K.cap(r.x0, r.z0) - (E - K.y), h = clamp(room - .04, 0, o.parapet ?? .5), top = E + h, c = o.wall || K.tone(K.D.brick), W = o.wallLayer ?? T.BRICK, cp = o.coping || K.tone(K.D.trim), t = .24;
  m.quad([r.x0, E - .05, r.z1], [r.x1, E - .05, r.z1], [r.x1, E - .05, r.z0], [r.x0, E - .05, r.z0], K.tone(0x4b4e52), T.LEAD); if (h < .12) { m.box(r.x0 - .06, E - .22, r.z1 - .1, r.x1 + .06, E - .02, r.z1 + .08, cp); m.box(r.x1 - .1, E - .22, r.z0, r.x1 + .08, E - .02, r.z1 + .08, cp); return E; }
  const a = m.all; m.all = false; for (const [x0, z0, x1, z1] of [[r.x0, r.z0, r.x1, r.z0 + t], [r.x0, r.z0, r.x0 + t, r.z1], [r.x0, r.z1 - t, r.x1, r.z1], [r.x1 - t, r.z0, r.x1, r.z1]]) { m.box(x0, E - .06, z0, x1, top - .1, z1, c, W); m.box(x0 - .05, top - .12, z0 - .05, x1 + .05, top, z1 + .05, cp); } m.all = a; return top;
}
/** one slope, low at the back (-z or -x) */
export function lean(K, r, y0, y1, dir, c, L = T.SLATE, wall = null, W = T.BRICK) {
  const { m } = K, o = .12; if (dir === 'z') { m.quad([r.x0 - o, y1, r.z1 + o], [r.x1 + o, y1, r.z1 + o], [r.x1 + o, y0, r.z0], [r.x0 - o, y0, r.z0], c, L); if (wall) m.quad([r.x1, y0, r.z1], [r.x1, y0, r.z0], [r.x1, y0, r.z0], [r.x1, y1, r.z1], wall, W); m.box(r.x0 - o, y1 - .12, r.z1 + o - .04, r.x1 + o, y1 + .02, r.z1 + o, mixc(c, K.dark, .4)); }
  else { m.quad([r.x1 + o, y1, r.z1 + o], [r.x1 + o, y1, r.z0], [r.x0, y0, r.z0], [r.x0, y0, r.z1 + o], c, L); if (wall) m.quad([r.x0, y0, r.z1], [r.x1, y0, r.z1], [r.x1, y1, r.z1], [r.x0, y0, r.z1], wall, W); m.box(r.x1 + o - .04, y1 - .12, r.z0, r.x1 + o, y1 + .02, r.z1 + o, mixc(c, K.dark, .4)); }
}
/** lean-to falling away from a wall: high at -z / -x side, low in front */
export function apron(K, x0, z0, x1, z1, yHigh, yLow, dir, c, L) { const { m } = K; if (dir === 'z') m.quad([x0, yLow, z1], [x1, yLow, z1], [x1, yHigh, z0], [x0, yHigh, z0], c, L); else m.quad([x1, yLow, z1], [x1, yLow, z0], [x0, yHigh, z0], [x0, yHigh, z1], c, L); }

export function chimney(K, x, z, y, h, pots = 3, o = {}) {
  const { m } = K, room = K.cap(x - .5, z - .3) + K.y - .1, top = Math.min(y + h, room); if (top - y < .5) return false; const w = .28 + pots * .17, c = o.color || K.tone(K.D.brick2, .95), L = o.layer ?? T.BRICK; const th = m.thin; m.thin = true;
  m.box(x - w, y - 2.5, z - .3, x + w, top - .2, z + .3, c, L); m.box(x - w - .07, top - .34, z - .37, x + w + .07, top - .18, z + .37, c, L); m.box(x - w - .03, top - .18, z - .33, x + w + .03, top, z + .33, mixc(c, K.dark, .25), T.PLAIN); for (let i = 0; i < pots; i++) { const px = x + (i - (pots - 1) / 2) * .36; m.lathe(px, z, [[.12, top], [.1, top + .3], [.13, top + .36], [.11, top + .42]], 7, col(0x7a4a36, .9 + .2 * (i % 2)), T.PLAIN); m.disc(px, top + .4, z, .09, 6, K.dark); }
  m.thin = th; K.em.push({ x, y: top + .5, z, kind: 'chimney', band: K.lot.band, k: .5 }); return true;
}

// ---------------------------------------------------------------- windows and doors
/** a window with its frame. o: { pic, arch: 0 none | 1 round | 1.35 pointed, trim, frame, sill, hood, wake, gain, w, h, deep } ; y = sill */
export function win(K, f, u, y, w, h, o = {}) {
  const { m } = K, t = o.trim || K.tone(K.D.trim), d = o.deep ?? .07, fr = o.frame || K.white, tw = o.tw ?? .13; let wake = o.wake ?? K.wake(); for (const g of K.glow) if (g.side === f.side && Math.abs(g.u - u) < .9 && y < K.y + 3.4) wake = g.wake; m.lit(o.src ?? K.band, wake, o.gain ?? 1);
  let pts = null; f.cell(u - w / 2, y, u + w / 2, y + h, .012, o.pic ?? WIN.SASH, fr); if (o.arch) pts = f.fan(u, y + h, w / 2, .012, fr, o.arch, o.fan ?? (o.arch > 1 ? WIN.LANCET : WIN.FAN), o.seg ?? 8); m.dark();
  if (o.arch) { f.band([[u - w / 2, y], [u - w / 2, y + h]], tw, 0, d, t, o.tl ?? 0); f.band(pts, tw, 0, d, t, o.tl ?? 0); f.band([[u + w / 2, y + h], [u + w / 2, y]], tw, 0, d, t, o.tl ?? 0); if (o.key) f.slab(u - .12, y + h + w / 2 * o.arch - .04, u + .12, y + h + w / 2 * o.arch + .34, 0, d + .06, t); }
  else if (o.trim !== null) { f.slab(u - w / 2 - tw, y, u - w / 2, y + h, 0, d, t); f.slab(u + w / 2, y, u + w / 2 + tw, y + h, 0, d, t); f.slab(u - w / 2 - tw, y + h, u + w / 2 + tw, y + h + tw * 1.3, 0, d + .02, t); if (o.hood) f.slab(u - w / 2 - .22, y + h + tw * 1.3, u + w / 2 + .22, y + h + tw * 1.3 + .1, 0, d + .14, t); }
  if (o.sill !== false) f.slab(u - w / 2 - .2, y - .13, u + w / 2 + .2, y, 0, d + .1, t);
}
/** the doors of this lot that lie in a face (levelgen decides where they are) */
export const doorsOn = (K, f) => K.doors.filter(d => (f.side === 'z' ? d.nz > .5 && Math.abs(d.z - f.c) < .2 : d.nx > .5 && Math.abs(d.x - f.c) < .2)).map(d => ({ d, u: f.side === 'z' ? d.x : -d.z }));
/** a door in a wall that has to stay low (the street behind must be seen) gets a small gabled porch to stand in */
function porch(K, f, u, c) {
  const { m, y } = K, th = m.thin, P = (a, h, d) => f.P(a, y + h, d), roof = K.slate || K.tone(0x4a5056), e = -.95; m.thin = true; m.dark(); f.slab(u - .94, y - .3, u + .94, y + 3.12, e, 0, c, T.PLANK); m.tri(P(u - .94, 3.12, .01), P(u + .94, 3.12, .01), P(u, 3.62, .01), c);
  m.quad(P(u + 1.1, 3.06, .16), P(u + 1.1, 3.06, e), P(u, 3.68, e), P(u, 3.68, .16), roof, T.LEAD); m.quad(P(u - 1.1, 3.06, e), P(u - 1.1, 3.06, .16), P(u, 3.68, .16), P(u, 3.68, e), roof, T.LEAD); m.rod(P(u - 1.1, 3.04, .16), P(u, 3.67, .16), .08, c); m.rod(P(u + 1.1, 3.04, .16), P(u, 3.67, .16), .08, c); m.thin = th;
}
/** opening with light behind; the leaf itself is a moving part made in landmarks.js */
export function doorway(K, f, u, o = {}) {
  const id = f.side + u.toFixed(2) + f.c.toFixed(1); K.done ||= new Set(); if (K.done.has(id)) return; K.done.add(id); if (!K.lot.front && Math.min(...[-.8, .8].map(v => { const q = f.P(u + v, 0, -.9); return K.cap(q[0], q[2]); })) < 3.3) porch(K, f, u, o.trim || K.tone(K.D.trim)); const { m } = K, w = 1.3, h = 2.35, t = o.trim || K.tone(K.D.trim), y = K.y; m.lit(SRC.ON, 0, .5); f.rect(u - w / 2 + .05, y, u + w / 2 - .05, y + h, .014, K.dark, T.WIN, [.59, .7, .66, .8]); m.dark(); const lay = o.tl ?? 0; f.slab(u - w / 2 - .22, y, u - w / 2, y + h, 0, .1, t, lay); f.slab(u + w / 2, y, u + w / 2 + .22, y + h, 0, .1, t, lay);
  if (o.arch) { if (o.arch > 1) m.dark(); else m.lit(K.band, .3, .9); const p = f.fan(u, y + h + .1, w / 2, .02, o.arch > 1 ? K.tone(0x4a3524) : K.white, o.arch, WIN.FAN); m.dark(); f.slab(u - w / 2 - .22, y + h, u + w / 2 + .22, y + h + .1, 0, .1, t, lay); f.band(p, .22, 0, .1, t, lay); } else { m.lit(K.band, .3, .9); f.cell(u - w / 2, y + h + .08, u + w / 2, y + h + .55, .02, WIN.GRID, K.white); m.dark(); f.slab(u - w / 2 - .22, y + h, u + w / 2 + .22, y + h + .09, 0, .1, t); f.slab(u - w / 2 - .3, y + h + .55, u + w / 2 + .3, y + h + .73, 0, .24, t); }
  f.slab(u - w / 2 - .2, y - .02, u + w / 2 + .2, y + .06, 0, .1, K.tone(K.D.stone), 0);
}
export const sign = (K, f, u, y, w, i, src = null) => { const { m } = K, h = w / 8; f.slab(u - w / 2 - .05, y - h / 2 - .05, u + w / 2 + .05, y + h / 2 + .05, 0, .06, K.iron); m.lit(src ?? K.band, .2, .22); f.rect(u - w / 2, y - h / 2, u + w / 2, y + h / 2, .066, col(0xa8976c), T.SIGN, [.004, i / 8 + .004, .996, (i + 1) / 8 - .004]); m.dark(); }; export { SIGNS };

/** storeys and bays of one side of a block. fn(u, y, w, s, bay) draws one window field; ground(u, w) a street level field (return false = use fn). Fields behind other buildings are left out */
export function bays(K, f, r, E, o, fn) {
  const { y } = K, z = f.side === 'z', u0 = z ? r.x0 : -r.z1, u1 = z ? r.x1 : -r.z0, L = u1 - u0, n = Math.max(1, Math.round((L - .3) / (o.w || 2.5))), w = L / n, SH = o.sh || STOREY, S = Math.max(1, Math.round((E - y) / SH)), D = doorsOn(K, f), seen = (u, d = .4) => z ? K.lotH(u, r.z1 + d) : K.lotH(r.x1 + d, -u);
  for (const q of D) doorway(K, f, q.u, o.door || {});
  for (let i = 0; i < n; i++) { let u = u0 + (i + .5) * w; const hid = Math.max(seen(u), seen(u, 1.6) - 1); for (const g of K.glow) if (g.side === f.side && Math.abs(g.u - u) < w / 2) u = clamp(g.u, u0 + w * .42, u1 - w * .42); for (let s = 0; s < S; s++) { if (hid > s * SH + 1.1) continue; if (s === 0 && D.some(q => Math.abs(q.u - u) < w * .3 + .95)) continue; fn(u, y + s * SH, w, s, i, n, S, hid); } }
  return { u0, u1, n, w, S, seen, D };
}
/** cornice or string course round the two visible sides */
export const course = (K, r, y, h, d, c, L = 0) => { const { m } = K; m.box(r.x0, y, r.z1, r.x1 + d, y + h, r.z1 + d, c, L); m.box(r.x1, y, r.z0, r.x1 + d, y + h, r.z1, c, L); };
export const quoins = (K, x, z, y0, y1, c, d = .05, s = .34) => { const { m } = K; let k = 0; for (let y = y0; y < y1 - .2; y += .42, k++) { const a = k & 1 ? s : s * .6, b = k & 1 ? s * .6 : s; m.box(x - a, y, z, x + d, y + .4, z + d, c); m.box(x, y, z - b, x + d, y + .4, z, c); } };

// ---------------------------------------------------------------- low ground: cells of 0 storeys
/** walls round a low yard where somebody could walk in, with coping; returns the height */
export function yardWall(K, r, h, c, L, cope) {
  const { m, lot, N } = K, t = .3, y = K.y, run = (x0, z0, x1, z1) => { let lim = h; for (let i = 0; i <= 4; i++) lim = Math.min(lim, K.cap(lerp(x0, x1, i / 4), z0) + .02, K.cap(x0, lerp(z0, z1, i / 4)) + .02); lim = Math.max(lim, .66); const top = y + lim; m.all = true; m.box(x0, y - .3, z0, x1, top - .1, z1, c, L); m.all = false; m.box(x0 - .05, top - .12, z0 - .05, x1 + .05, top, z1 + .05, cope); const len = Math.max(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.6)); for (let i = 0; i <= n; i++) { const a = i / n, px = x1 - x0 > z1 - z0 ? lerp(x0 + .2, x1 - .2, a) : (x0 + x1) / 2, pz = x1 - x0 > z1 - z0 ? (z0 + z1) / 2 : lerp(z0 + .2, z1 - .2, a), H = Math.min(top + .16, y + K.cap(px - .25, pz - .25)); if (H > top - .05) { m.box(px - .2, y - .2, pz - .2, px + .2, H - .08, pz + .2, c, L); m.box(px - .25, H - .1, pz - .25, px + .25, H, pz + .25, cope); } } }, same = (x, z) => x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1; void N;
  if (!same((r.x0 + r.x1) / 2, r.z1 + .3)) run(r.x0, r.z1 - t, r.x1, r.z1); if (!same(r.x1 + .3, (r.z0 + r.z1) / 2)) run(r.x1 - t, r.z0, r.x1, r.z1 - t); if (!same((r.x0 + r.x1) / 2, r.z0 - .3)) run(r.x0, r.z0, r.x1 - t, r.z0 + t); if (!same(r.x0 - .3, (r.z0 + r.z1) / 2)) run(r.x0, r.z0 + t, r.x0 + t, r.z1 - t); return h;
}
export const ground = (K, r, h, c, L) => K.m.quad([r.x0, K.y + h, r.z1], [r.x1, K.y + h, r.z1], [r.x1, K.y + h, r.z0], [r.x0, K.y + h, r.z0], c, L);
export function shrub(K, x, y, z, r, c, o = {}) { const { m, rng } = K, n = o.n ?? 2; for (let i = 0; i < n; i++) { const a = rng.range(0, 6.3), q = i ? r * .45 : 0, s = i ? r * rng.range(.55, .75) : r, cx = x + Math.cos(a) * q, cz = z + Math.sin(a) * q, k = rng.range(.85, 1.15), cc = [c[0] * k, c[1] * k, c[2] * k]; m.lathe(cx, cz, [[s * .7, y], [s, y + s * .55], [s * .78, y + s * 1.15], [s * .3, y + s * 1.5], [0, y + s * 1.55]], 7, cc, T.LEAF, { sm: true, turn: a }); } }
