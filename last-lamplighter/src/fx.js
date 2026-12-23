// Sparks, embers, steam, smoke, dust, shreds of darkness, splashes, leaves and debris: four instanced draw calls, no lights of its own (rig.flash only). Shaders and batches: fx_gpu.js.
// createFx(scene, rig) -> { onEvent(ev, sim), update(dt, t, sim, ctx), setLevel(level), clear(), emitters, moving, group, stats() }
//   fx.emitters = [{ x, y, z, kind, band, k, vx, vz }]: fixed mouths of smoke and steam. kind: chimney stack funnel vent loco steam (cock or whistle, by its height ly) horse; k = strength 0..1; with a band they work while level.bands[band].life > .3
//   fx.moving = optional second list, read again every frame (for a module whose list changes). traffic.emitters is a fixed list, so it may simply be part of fx.emitters
import { THREE, TAU, clamp, smooth } from './shared.js'; import { N_L, makeBatch, quadGeo, makeMaterials, makeMotes, debrisMesh } from './fx_gpu.js';

const MAX_P = 1500, MAX_SPR = 1800, MAX_MARK = 200, MAX_DEB = 90, PER_LAMP = 44, N_ASH = 130;
const { sin, cos, hypot, min, max, floor, abs, PI, round, sqrt } = Math;
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd(), pick = a => a[(rnd() * a.length) | 0], chance = p => rnd() < p;

// ---- palettes: albedo (linear) for lit particles, HDR for glowing ones ----
const DUST = lin(0xa89c8a), DIRT = lin(0x7d6248), COALDUST = lin(0x3a3733), WATER = [.62, .82, .95], STEAM = lin(0xd6dadc), SMOKE = lin(0x5a5652), GAS = lin(0x9fb0a0), RUST = lin(0x8f6f50), WOODDUST = lin(0xb08c62), FEATHER = lin(0xc9ccd6), PAPER = lin(0xe0d8c4), MOTH = lin(0xd8c8a4), DAMP = [.010, .012, .015], COLD = [.13, .24, .46];
const LEAVES = [0xa87c48, 0xb89a58, 0x966446, 0xa28a5a, 0x86784e].map(lin), WOOD = [0x9a7548, 0x86633c, 0xb08c5c].map(lin);
const EMB = [2.6, .85, .13], WARM = [1.5, .74, .2], GOLD = [2.3, 1.4, .5], WHITE = [3.4, 2.7, 1.7], PALEHOT = [2.4, 1.5, .62], BLUE = [1.5, 2.3, 4.2], PALE = [1.1, 1.15, 1.2];

// ---- records ----
// particle: 0-2 pos, 3-5 vel, 6 life (> life0 = not started yet), 7 life0, 8 size, 9-11 rgb, 12 alpha, 13 kind, 14 seed, 15 gravity, 16 drag, 17 bounce, 18 stretch, 19 growth/s, 20 lit, 21 floor, 22 angle, 23 spin
const PS = 24, PIX = 0, SPARK = 1, PUFF = 2, GLINT = 3, EMBER = 4, LEAF = 5, FEATH = 6, WAVE = 7, STROKE = 8, SHRED = 9, DROP = 10, STALK = 11, FLARE = 12, MOTE = 13, WAVEM = 14, JETS = 15;
// mark: 0-2 pos, 3 angle, 4-5 half size, 6 growth (final size / size), 7 type, 8 age (< 0 = not started yet), 9 life, 10-12 rgb, 13 alpha, 14 seed, 15 lit
const MS = 16, RING = 0, SPLAT = 4, DOTS = 5, STRIP = 6, CRACK = 7;
// debris: 0-2 pos, 3-5 vel, 6-8 euler, 9-11 spin, 12-14 scale, 15 variant, 16 life, 17-19 rgb, 20 floor
const DS = 21;
/** mouths of smoke and steam: puffs per second, size, climb, life, growth/s, alpha */
const MOUTH = { chimney: [3.4, .36, 1.05, 2.8, .42, .5], stack: [5, .2, .8, 1.7, .26, .42], funnel: [9, .85, 2, 2.6, .8, .62], vent: [9, .2, 1, 1.1, .4, .42], loco: [17, .72, 3.6, 1.5, 1.05, .62], horse: [14, .1, -.05, .75, .28, .4], cock: [34, .17, .1, .6, .7, .5], whistle: [34, .15, 5, .5, .6, .6] };

export function createFx(scene, rig) {
  const group = new THREE.Group(); group.name = 'fx'; scene.add(group); const uRes = { value: new THREE.Vector2(960, 540) }, uAsh = { value: 0 }, uGold = { value: 0 }, uF = { value: new THREE.Vector3() }, vp = new THREE.Vector4();
  const uLp = { value: Array.from({ length: N_L }, () => new THREE.Vector4()) }, uLc = { value: Array.from({ length: N_L }, () => new THREE.Vector3()) }, uAmb = { value: new THREE.Vector3() }, mats = makeMaterials({ uRes, uAsh, uGold, uF, uLp, uLc, uAmb });
  const SP = makeBatch(quadGeo(), MAX_SPR, mats.sprite, 12), MK = makeBatch(quadGeo(), MAX_MARK, mats.mark, 3), DB = debrisMesh(MAX_DEB), MO = makeMotes(mats.mote, PER_LAMP, N_ASH); let halfH = 9.25, halfW = 17;
  MK.mesh.onBeforeRender = (r, _s, cam) => { r.getCurrentViewport(vp); uRes.value.set(vp.z, vp.w); halfH = 1 / cam.projectionMatrix.elements[5]; halfW = 1 / cam.projectionMatrix.elements[0]; }; group.add(MK.mesh, DB.mesh, MO, SP.mesh);

  const F = new Float32Array(MAX_P * PS), M = new Float32Array(MAX_MARK * MS), D = new Float32Array(MAX_DEB * DS); let np = 0, nk = 0, nd = 0, kn = 0, FY = 0, T = 0, L = null, sim = null, man = null, frame = 0; const wind = [.2, -.1];

  // ---- spawning; every spawner returns the offset of its record, so callers can change single fields ----
  function part(kind, x, y, z, vx, vy, vz, life, size, c, al = 1) {
    const i = (np < MAX_P ? np++ : (rnd() * MAX_P) | 0) * PS; F[i] = x; F[i + 1] = y; F[i + 2] = z; F[i + 3] = vx; F[i + 4] = vy; F[i + 5] = vz; F[i + 6] = F[i + 7] = life; F[i + 8] = size; F[i + 9] = c[0]; F[i + 10] = c[1]; F[i + 11] = c[2]; F[i + 12] = al; F[i + 13] = kind; F[i + 14] = rnd() * .98;
    F[i + 15] = 0; F[i + 16] = 0; F[i + 17] = .3; F[i + 18] = 0; F[i + 19] = 0; F[i + 20] = 1; F[i + 21] = FY; F[i + 22] = rnd() * TAU; F[i + 23] = 0; return i;
  }
  const late = (i, s) => { F[i + 6] += s; return i; };
  function mark(type, x, y, z, angle, hx, hz, life, c, al, grow = 1, lit = 1) {
    const i = (nk < MAX_MARK - 24 ? nk++ : kn++ % (MAX_MARK - 24)) * MS; M[i] = x; M[i + 1] = y; M[i + 2] = z; M[i + 3] = angle; M[i + 4] = hx; M[i + 5] = hz; M[i + 6] = grow; M[i + 7] = type; M[i + 8] = 0; M[i + 9] = life; M[i + 10] = c[0]; M[i + 11] = c[1]; M[i + 12] = c[2]; M[i + 13] = al; M[i + 14] = rnd() * 40; M[i + 15] = lit; return i;
  }
  function chunk(v, x, y, z, vx, vy, vz, sx, sy, sz, c, life = 6) {
    const i = (nd < MAX_DEB ? nd++ : (rnd() * MAX_DEB) | 0) * DS; D[i] = x; D[i + 1] = y; D[i + 2] = z; D[i + 3] = vx; D[i + 4] = vy; D[i + 5] = vz; for (let k = 6; k < 9; k++) { D[i + k] = rnd() * TAU; D[i + k + 3] = rr(-9, 9); } D[i + 12] = sx; D[i + 13] = sy; D[i + 14] = sz; D[i + 15] = v; D[i + 16] = life * rr(.8, 1.2); D[i + 17] = c[0]; D[i + 18] = c[1]; D[i + 19] = c[2]; D[i + 20] = FY; return i;
  }
  const own = [0, 1].map(() => ({ x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, t: 0, d: 1, i: 0 })), _c = new THREE.Color();
  function flash(x, y, z, hex, i, d) { rig.flash?.(x, y, z, hex, i, d); const s = own[0].t < own[1].t ? own[0] : own[1]; _c.set(hex); s.x = x; s.y = y; s.z = z; s.r = _c.r; s.g = _c.g; s.b = _c.b; s.i = i; s.t = s.d = d; }
  /** things that happen a little later, and things that go on for a while (rate per second; fn gets 0..1) */
  let timers = [], streams = []; const later = (s, fn) => timers.push({ s, fn, L }), stream = (dur, rate, fn) => streams.push({ t: 0, dur, rate, acc: 0, fn, L });

  // ---- where things are ----
  const hAt = (x, z) => L?.hAt ? L.hAt(x, z) : 0;
  /** the floor, or the level of the street beside it where a wall or a machine stands */
  const ground = (x, z) => { const h = hAt(x, z); if (h > -50) return h; const b = L.bands?.[L.bandAt?.(x, z) ?? -1]; return b?.y || 0; };
  const byId = id => id == null ? null : L?.byId?.get(id), propOf = t => t && t.prop != null ? (L.byId?.get(t.prop)?.boxes ? L.byId.get(t.prop) : L.props.find(p => p.id === t.prop)) : null;
  const near = (list, x, z, r = 1.5) => { let b = null, bd = r; if (list) for (const e of list) { const d = hypot(e.x - x, e.z - z); if (d < bd) { bd = d; b = e; } } return b; };
  /** inside the picture (plus a margin)? */
  const vis = (x, y, z, m = 2) => { const f = uF.value, dx = x - f.x, dz = z - f.z; return abs((dx - dz) * .7071) < halfW + m && abs(-(dx + dz) * .4545 + (y - f.y) * .766) < halfH + m; };
  let puddles = [], litter = [], water = [], fires = [], moths = [], leaks = [];
  const wetAt = (x, z) => { for (const p of puddles) if (abs(x - p.x) < p.s && abs(z - p.z) < p.s && hypot(x - p.x, z - p.z) < p.s * .75) return true; return false; };
  const leavesAt = (x, z) => { for (const p of litter) if (abs(x - p.x) < p.s && abs(z - p.z) < p.s) return true; return false; };

  // ---- building blocks ----
  const disc = r => r * sqrt(rnd());
  /** low puffs rolling outward on the ground */
  function dust(x, y, z, n, sp, size, c, al = .5, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.4, 1), i = part(PUFF, x + cos(a) * (.05 + sp * .14), y + rr(.04, .14), z + sin(a) * (.05 + sp * .14), cos(a) * v + dx, rr(.12, .5) * min(1.2, sp), sin(a) * v + dz, rr(.4, .85), size * rr(.65, 1.15), c, al); F[i + 16] = 3.2; F[i + 19] = size * .9; } }
  /** specks thrown up and falling back */
  function specks(x, y, z, n, sp, up, c, size = .05, life = .8, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(PIX, x, y + .05, z, cos(a) * v + dx, up * rr(.5, 1), sin(a) * v + dz, life * rr(.6, 1.2), size * (chance(.25) ? 1.7 : 1), c); F[i + 15] = 8; F[i + 16] = .8; } }
  function drops(x, y, z, n, sp, up, dx = 0, dz = 0) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(DROP, x + cos(a) * .07, y + .04, z + sin(a) * .07, cos(a) * v + dx, up * rr(.45, 1), sin(a) * v + dz, 1.6, chance(.3) ? .07 : .045, WATER, .9); F[i + 15] = 9; F[i + 18] = .035; F[i + 20] = .9; } }
  function ring(x, y, z, r, life, al = .5, delay = 0) { const i = mark(RING, x, y + .015, z, 0, r * .25, r * .25, life, WATER, al, 4); M[i + 8] = -delay; return i; }
  /** hot metal: white, then yellow, orange, red; falls, bounces, dies */
  function sparks(x, y, z, n, sp, up, { dx = 0, dy = 0, dz = 0, life = 1, size = .055, r = .06, g = 9.5, c = null } = {}) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.25, 1), i = part(SPARK, x + cos(a) * r, y + rr(-r, r), z + sin(a) * r, cos(a) * v + dx, up * rr(-.1, 1) + dy, sin(a) * v + dz, life * rr(.55, 1.15), size * (chance(.2) ? 1.5 : 1), c || WHITE); F[i + 12] = c ? .5 : 1; F[i + 15] = g; F[i + 16] = .35; F[i + 17] = rr(.3, .5); F[i + 18] = .03; F[i + 20] = 0; } }
  function motes(x, y, z, n, r, up, c, life, size = .05) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, q = disc(r), i = part(MOTE, x + cos(a) * q, y + rr(0, .4), z + sin(a) * q, cos(a) * .16, up * rr(.5, 1), sin(a) * .16, life * rr(.6, 1.1), size * (chance(.3) ? 1.6 : 1), c); F[i + 20] = 0; F[i + 16] = .5; } }
  function leaf(x, y, z, vx, vy, vz, c, life, size = .2) { const i = part(LEAF, x, y, z, vx, vy, vz, life, size * rr(.8, 1.15), c); F[i + 15] = .9; F[i + 16] = 2; F[i + 17] = 0; F[i + 18] = .6; F[i + 23] = rr(-3, 3); return i; }
  function kickLeaves(x, y, z, n, sp, up) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = leaf(x + cos(a) * .15, y + .06, z + sin(a) * .15, cos(a) * v, up * rr(.5, 1), sin(a) * v, pick(LEAVES), rr(1.4, 2.8)); F[i + 15] = 3; } }
  function glint(x, y, z, size, life, c, vy = 0) { const i = part(GLINT, x, y, z, 0, vy, 0, life, size, c); F[i + 20] = 0; return i; }
  /** short straight rays that jump out of a spark and are gone in a tenth of a second */
  function rays(x, y, z, n, size) { const o = rnd() * TAU; for (let k = 0; k < n; k++) { const a = o + (k + rr(-.2, .2)) / n * TAU, c = cos(a), q = sin(a), i = part(STROKE, x + c * .7 * size * .4, y + q * size * .4, z - c * .7 * size * .4, c * .7 * size * 4, q * size * 4, -c * .7 * size * 4, rr(.08, .14), .04, PALEHOT); F[i + 18] = size * rr(.2, .5); F[i + 20] = 0; F[i + 16] = 5; } }
  function planks(x, y, z, n, sp, up, len = .8) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.35, 1), s = len * rr(.5, 1.1), t = k % 3 === 2; chunk(t ? 1 : 0, x + cos(a) * .3, y + rr(.05, .3), z + sin(a) * .3, cos(a) * v, up * rr(.4, 1), sin(a) * v, s, t ? .7 : .8, t ? .7 : .9, pick(WOOD), 6); } }
  function splinters(x, y, z, n, sp, up, cols = WOOD) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = sp * rr(.3, 1), i = part(STALK, x, y, z, cos(a) * v, up * rr(.3, 1), sin(a) * v, rr(.6, 1.3), .045, pick(cols)); F[i + 15] = 8.5; F[i + 16] = .8; F[i + 17] = .25; F[i + 18] = rr(.1, .24); F[i + 23] = rr(-16, 16); } }
  /** a small soft clump of smoke or steam that grows and thins out */
  function puff(x, y, z, vx, vy, vz, life, size, grow, c, al, drag = .4, lit = .85) { const i = part(PUFF, x, y, z, vx, vy, vz, life * rr(.75, 1.2), size * rr(.75, 1.2), c, al); F[i + 16] = drag; F[i + 19] = grow; F[i + 20] = lit; F[i + 21] = -9; return i; }
  function smoke(x, y, z, size, c, al, up, life, grow = size) { return puff(x, y, z, wind[0] * 1.8 + rr(-.08, .08), up * rr(.8, 1.2), wind[1] * 1.8 + rr(-.08, .08), life, size, grow, c, al, .15); }
  /** a burst of steam along a direction */
  function burst(x, y, z, dx, dy, dz, n, sp, size = .2, spread = .22, life = .7) { for (let k = 0; k < n; k++) { const v = sp * rr(.35, 1); puff(x, y, z, (dx + rr(-spread, spread)) * v, (dy + rr(-spread, spread)) * v, (dz + rr(-spread, spread)) * v, life, size * .7, size * 2.6, STEAM, .55, 2.2, .8); } }
  function ember(x, y, z, r, up, life, size = .05) { const a = rnd() * TAU, i = part(EMBER, x + cos(a) * r * rnd(), y, z + sin(a) * r * rnd(), wind[0] + rr(-.2, .2), up * rr(.7, 1.3), wind[1] + rr(-.2, .2), life * rr(.6, 1.2), chance(.25) ? size * 1.6 : size, EMB); F[i + 20] = 0; F[i + 21] = -9; return i; }
  function flare(x, y, z, w, h, life, delay = 0) { const i = late(part(FLARE, x, y, z, 0, 0, 0, life, w, WHITE), delay); F[i + 18] = h; F[i + 20] = 0; return i; }
  /** torn-off darkness: climbs, lengthens and dissolves from its edges */
  function shred(x, y, z, vx, vy, vz, life, w, len, delay = 0) { const i = late(part(SHRED, x, y, z, vx, vy, vz, life * rr(.75, 1.2), w * rr(.7, 1.2), COLD), delay); F[i + 16] = 1.1; F[i + 18] = len * rr(.7, 1.2); F[i + 20] = 0; F[i + 21] = -9; return i; }
  function shreds(x, y, z, n, r, h, up, size, ox = 0, oz = 0, dur = .25) { for (let k = 0; k < n; k++) { const a = rnd() * TAU, q = disc(r); shred(x + cos(a) * q, y + rr(0, h), z + sin(a) * q, cos(a) * .7 + ox * rr(.5, 1), up * rr(.6, 1.2), sin(a) * .7 + oz * rr(.5, 1), 1, size, size * 2.4, rnd() * dur); } for (let k = 0; k < n; k++) { const a = rnd() * TAU, i = part(PIX, x + cos(a) * r, y + rr(0, h), z + sin(a) * r, cos(a) * .5 + ox * .6, up * rr(.7, 1.5), sin(a) * .5 + oz * .6, rr(.6, 1.3), .055, COLD, .8); F[i + 20] = 0; F[i + 16] = .8; F[i + 21] = -9; } }
  /** a thin front of dust and warm motes that runs outward over the ground as the pool of light grows */
  function wave(x, z, r0, R, n, y0) {
    n = n * 1.5 | 0; const s0 = rnd() * 9; for (let k = 0; k < n; k++) { const a = rnd() * TAU, d = 1.7, warm = k % 4 === 0, lag = rnd(), v = (R - r0) * d * (1.04 - .42 * lag * lag * lag + .07 * sin(a * 3 + s0) + .05 * sin(a * 7 - s0)), i = late(part(warm ? WAVEM : WAVE, x + cos(a) * r0, y0 + .05, z + sin(a) * r0, cos(a) * v, rr(.02, .16), sin(a) * v, rr(.8, 1.7), warm ? (chance(.3) ? .075 : .045) : rr(.12, .34), warm ? WARM : DUST, warm ? .9 : rr(.2, .42)), rnd() * .06); F[i + 16] = d; F[i + 19] = warm ? 0 : .16; F[i + 20] = warm ? 0 : 1; F[i + 21] = y0; }
  }
  /** electric arc: a jagged line that jumps to a new shape many times a second */
  const zaps = Array.from({ length: 8 }, () => ({ t: 0, d: 1, x: 0, y: 0, z: 0, X: 0, Y: 0, Z: 0, s: 0, w: .05 }));
  function zap(x, y, z, X, Y, Z, dur, w = .05, delay = 0) { let b = zaps[0]; for (const q of zaps) if (q.t < b.t) b = q; b.x = x; b.y = y; b.z = z; b.X = X; b.Y = Y; b.Z = Z; b.t = dur + delay; b.d = dur; b.w = w; b.s = rnd() * 99; }

  // ---- the ignition ----
  /** flash, how hard, how long | sparks, their speed, climb | height of the first flame | reach of the dust front, its grains */
  const IGN = { gas: [190, .26, 24, 1.9, 2.6, .95, 5.6, 84], beacon: [420, .42, 58, 4.2, 4.2, 2.1, 10, 150], clock: [320, .36, 44, 3, 2.6, 1.5, 8, 120], fire: [130, .3, 30, 1.7, 4, 1.9, 5, 76], arc: [260, .26, 34, 2.7, 2.2, .7, 6.4, 90], oil: [130, .24, 20, 1.6, 2.2, .85, 5, 76] };
  function ignite(ev) {
    const { x, y, z, kind } = ev, P = IGN[kind] || IGN.gas, fl = floorNear(x, z), wide = kind === 'beacon' ? 1 : kind === 'clock' ? .9 : kind === 'fire' ? .22 : .07;
    const go = () => {
      const f0 = FY; FY = fl; flash(x + .25, y + .1, z + .25, kind === 'fire' ? 0xff9040 : 0xffc890, P[0], P[1]); if (wide > .5) flash(x + 2.4, fl + 3.2, z + 2.4, 0xffc890, 150, P[1] * 1.3);
      const gl = kind === 'beacon' ? 2.4 : kind === 'clock' ? 1.8 : 1.15; glint(x, y, z, gl, .16, WHITE); rays(x, y, z, 7, gl); flare(x, y - .1, z, P[5] * .5, P[5], .34); if (wide > .2) for (let k = 0; k < 4; k++) flare(x + rr(-wide, wide), y - .15, z + rr(-wide, wide), P[5] * .4, P[5] * rr(.55, .8), rr(.3, .5), k * .05);
      sparks(x, y, z, P[2], P[3], P[4], { life: 1.55, r: wide, size: .06 }); sparks(x, y, z, P[2] >> 1, P[3] * 1.8, P[4] * .5, { life: .32, r: wide, size: .045, g: 5 });
      for (let k = 0; k < (wide > .5 ? 9 : 4); k++) puff(x + rr(-wide, wide), y + .3, z + rr(-wide, wide), rr(-.4, .4), rr(.6, 1.3), rr(-.4, .4), .85, .16 + wide * .16, .5 + wide * .3, SMOKE, .5, 1.4);
      if (kind === 'fire') { for (let k = 0; k < 34; k++) { const i = late(ember(x, y, z, .3, rr(1.6, 3.4), 1.6), rnd() * .5); F[i + 16] = .7; } for (let k = 0; k < 5; k++) late(smoke(x, y + 1, z, .26, SMOKE, .45, 1.5, 1.5), .2 + k * .09); }
      if (kind === 'clock') { stream(1.5, 22, () => { const a = rnd() * TAU, i = puff(x + cos(a) * 1.3, y + sin(a) * 1.3, z + .1, 0, -.6, 0, .9, .13, .3, DUST, .45, .2); void i; }); for (let k = 0; k < 7; k++) feather(x + rr(-1, 1), y + rr(-.5, 1.4), z + rr(0, .4), 1.4); }
      if (kind === 'beacon') { burst(x - .7, y - .8, z + .7, -.7, .15, .7, 12, 4.5, .3); burst(x + .7, y - .8, z - .7, .7, .15, -.7, 12, 4.5, .3); }
      const big = wide > .5; later(.14, () => wave(x, z, big ? 1.5 : .35, P[6], P[7], fl)); later(.5, () => motes(x, y - .5, z, big ? 26 : 9, .5 + wide, -.25, WARM, 2)); FY = f0;
    };
    if (kind !== 'arc') return go();
    // carbon arc: crackles blue-white first, then the warm light holds
    FY = fl; for (let k = 0; k < 4; k++) { const s = k * .09; later(s, () => { const a = rnd() * TAU, r = rr(.35, .8); zap(x, y + .16, z, x + cos(a) * r, y + rr(-.6, .3), z + sin(a) * r, .1, .05); zap(x, y + .2, z, x + rr(-.05, .05), y - .22, z, .09, .08); flash(x + .3, y, z + .3, 0x86aaff, rr(50, 110), .09); glint(x, y, z, .8, .08, BLUE); sparks(x, y, z, 5, 2.4, 1.5, { life: .5, c: BLUE }); }); } later(.37, go);
  }
  const floorNear = (x, z) => { let h = hAt(x, z); if (h < -50) for (const [a, b] of [[1, 1], [2, 2], [0, 2.4], [2.4, 0], [3.4, 3.4]]) if ((h = hAt(x + a, z + b)) > -50) break; return h > -50 ? h : ground(x, z); };
  const feather = (x, y, z, sp = 1) => { const i = part(FEATH, x, y, z, rr(-.8, .8) * sp, rr(.6, 1.7) * sp, rr(-.8, .8) * sp, rr(1.8, 3.2), .2, FEATHER); F[i + 15] = .9; F[i + 16] = 2.4; F[i + 17] = 0; F[i + 18] = .5; F[i + 23] = rr(-2.5, 2.5); return i; };

  // ---- machines ----
  /** the last turn of the spanner */
  function mended(ev) {
    const { x, y, z, kind, net } = ev, t = byId(ev.id), f = t?.use ? Math.atan2(t.use.x - x, t.use.z - z) : PI / 4, dx = sin(f), dz = cos(f), px = x + dx * .5, pz = z + dz * .5; FY = ground(px, pz);
    if (kind === 'pipe') { sparks(px, FY + .6, pz, 7, 1.2, 1.6, { life: .6 }); if (net === 'water') drops(x, FY + .55, z, 12, 1.4, 1.8); else burst(x, FY + .6, z, dx * .5, .8, dz * .5, 7, 2, .14); return; }
    if (kind === 'valve') { specks(px, FY + 1, pz, 8, .5, .5, RUST, .05, 1); if (net === 'water') drops(px, FY + .8, pz, 6, .7, .9); else burst(x, y + .1, z, dx, .3, dz, 8, 2.6, .13); return; }
    sparks(px, y + .1, pz, 16, 1.9, 2.2, { dx: dx * .7, dz: dz * .7, life: .9 }); specks(px, y + .3, pz, 12, .7, .7, RUST, .055, 1.1); shake(t, .7);
  }
  /** dust shaken off a machine: it runs down its sides and rolls away at the foot */
  function shake(t, k) {
    const p = propOf(t); if (!p) return; const w = (p.w || 1.6) * .5, d = (p.d || p.w || 1.6) * .5, h = min(p.h || 2, 5), n = 18 * k | 0; for (let i = 0; i < n; i++) { const s = rnd() < .5, a = rr(-1, 1), j = puff(p.x + (s ? w : a * w), (p.y || 0) + rr(.4, 1) * h, p.z + (s ? a * d : d), 0, -rr(.5, 1.6), 0, .8, .13, .3, DUST, .45, .2); late(j, rnd() * .4); }
    FY = ground(p.x + w + .3, p.z + d + .3); for (let i = 0; i < n * 1.4; i++) { const s = rnd() < .5, a = rr(-1, 1), x = p.x + (s ? w + .05 : a * w), z = p.z + (s ? a * d : d + .05), j = part(PUFF, x, FY + .08, z, s ? rr(.6, 1.8) : a * .5, .1, s ? a * .5 : rr(.6, 1.8), rr(.6, 1.1), .2, DUST, .42); F[j + 16] = 2.4; F[j + 19] = .28; late(j, .25 + rnd() * .3); }
  }
  /** it has come to life */
  function running(ev) {
    const t = byId(ev.id), p = propOf(t), { x, z, sub } = ev, by = p?.y || 0, w = (p?.w || 1.6) * .5, d = (p?.d || p?.w || 1.6) * .5, h = p?.h || 2; FY = ground(x + w + .3, z + d + .3); shake(t, 1.4);
    if (sub === 'boiler' || sub === 'engine' || sub === 'pump') { burst(x + w, by + .7, z + d * .3, 1, .12, .1, 20, 5.5, .22); burst(x - w * .3, by + .7, z + d, -.1, .12, 1, 20, 5.5, .22); stream(1.1, 26, () => puff(x + rr(-.12, .12), by + h * .95, z + rr(-.12, .12), rr(-.2, .2), 3.6, rr(-.2, .2), .9, .2, .8, STEAM, .55, 1.5, .8)); if (sub === 'engine') fan(x + w * .6, by + 1.3, z + d, 40); }
    else if (sub === 'dynamo' || sub === 'switchboard' || sub === 'signal') { stream(.7, 13, () => { const a = rr(-w, w), q = by + rr(.8, min(h, 2.6)); zap(x + a, q, z + d, x + a + rr(-.6, .6), q + rr(-.6, .5), z + d + .1, .09, .045); sparks(x + a, q, z + d, 3, 1.6, 1.4, { life: .5, c: BLUE }); if (chance(.5)) flash(x + a, q, z + d + .5, 0x86aaff, 22, .08); }); sparks(x, by + 1.4, z + d, 18, 2, 2.4, { life: 1 }); }
    else if (sub === 'beacon' || sub === 'heliostat' || sub === 'telescope' || sub === 'orrery' || sub === 'apparatus' || sub === 'clockwork') { sparks(x + w * .7, by + min(h, 3) * .7, z + d * .7, 16, 1.6, 1.8, { life: 1.1 }); later(.5, () => { for (let k = 0; k < 4; k++) late(glint(x + rr(-w, w), by + rr(.5, .95) * min(h, 4.5), z + d, .45, .4, GOLD), k * .13); }); }
    else sparks(x + w * .5, by + 1, z + d, 16, 1.8, 2, { life: .9 });
  }
  /** a broad fan of foundry sparks thrown up and toward the street */
  function fan(x, y, z, n, k = 1, dx = .7, dz = .7) { for (let i = 0; i < n; i++) { const a = rr(-1.1, 1.1), s = rr(2, 6) * k, c = cos(a), q = sin(a), j = part(SPARK, x, y, z, (dx * c - dz * q) * s * .7, rr(.35, 1.1) * s, (dz * c + dx * q) * s * .7, rr(.8, 1.9), chance(.25) ? .09 : .06, WHITE); F[j + 15] = 9; F[j + 16] = .35; F[j + 17] = .42; F[j + 18] = .034; F[j + 20] = 0; } }

  // ---- the great machine of a district ----
  const FIN = { p: null, acc: 0, a2: 0 };
  function finStep(n, done) {
    const K = L?.finale; if (!K) return; const key = byId(K.key), P = K.prop != null ? L.props.find(p => p.id === K.prop) : propOf(key), x = P?.x ?? K.x ?? 0, z = P?.z ?? K.z ?? 0, y = P?.y || 0, w = (P?.w || 2) * .5, d = (P?.d || P?.w || 2) * .5; FY = ground(x + w + .4, z + d + .4); const m = man?.chest;
    switch (K.kind) {
      case 'foundry': stream(.5 + n * .2, 90, () => fan(x + w * .5, y + 1.4, z + d, 1, 1.15)); flash(x + w, y + 1.8, z + d + .6, 0xffa050, 40, .5); burst(x + w, y + .8, z, 1, .2, .1, 16, 6, .26); burst(x, y + .8, z + d, .1, .2, 1, 16, 6, .26); break;
      case 'market': { const a = L.lamps.filter(l => l.kind === 'arc' && (l.on || 0) > .2 && vis(l.x, l.y, l.z, 3)); a.forEach((l, k) => later(k * .12, () => { for (let q = 0; q < 2; q++) { const o = rnd() * TAU; zap(l.x, l.y, l.z, l.x + cos(o) * .9, l.y + rr(-.7, .4), l.z + sin(o) * .9, .14, .05); } FY = floorNear(l.x, l.z); sparks(l.x, l.y, l.z, 16, 2.2, 1.6, { life: 1.5 }); if (k < 3) flash(l.x + .3, l.y, l.z + .3, 0xa8c0ff, 50, .12); })); break; }
      case 'gardens': FY = y; for (let k = 0; k < 70; k++) { const a = rnd() * TAU, v = rr(.6, 2.6), i = part(DROP, x, y + 1.6 + n * .4, z, cos(a) * v, rr(3, 6.4), sin(a) * v, 2, chance(.3) ? .08 : .055, WATER, .95); F[i + 15] = 9; F[i + 18] = .034; F[i + 20] = .85; } break;
      case 'docks': if (K.ship) { const W = L.axis === 'W', s = K.ship; for (let k = 0; k < 9; k++) { const a = s.x1 + rr(.2, 1.6), b = rr(s.z0, s.z1), X = W ? b : a, Z = W ? a : b, h = hAt(X, Z); ring(X, h > -50 ? h : -.88, Z, rr(.5, 1.3), rr(1, 1.8), .5, k * .1); } } break;
      case 'railway': if (n > 2) trainSteam(20); break;
      case 'oldtown': { const c = byId(K.clock); if (c) for (let k = 0; k < 12; k++) late(puff(c.x + rr(-1.5, 1.5), c.y + rr(-1.6, 1.2), c.z + .2, 0, -.7, 0, 1.1, .16, .35, DUST, .45, .2), rnd() * .5); if (c && n === 1) for (let k = 0; k < 6; k++) feather(c.x + rr(-1, 1), c.y + 1, c.z + .4, 1.6); break; }
    }
    if (m) motes(m.x, m.y - 1.2, m.z, done ? 34 : 8, done ? 4 : 2, .5, WARM, done ? 3 : 1.6);
  }
  function trainSteam(n) { const R = L.finale.train; if (!R) return; const W = L.axis === 'W', a = R.stop, b = R.z + 1.5; for (const o of [0, 5]) { const x = W ? b : a + o, z = W ? a + o : b; if (vis(x, 0, z, 6)) burst(x, R.y + .5, z, W ? 1 : 0, .15, W ? 0 : 1, n, 5, .28, .3, 1); } }

  // ---- events ----
  const foot = (x, z) => { const f = man?.feet; if (!f || hypot(f[0].x - x, f[0].z - z) > 1.6) return null; return f[0].y < f[1].y ? f[0] : f[1]; };
  /** some events come again every frame while their cause lasts (a watcher held back by the light): one burst per place and third of a second is enough */
  const SEEN = Array.from({ length: 8 }, () => ({ type: '', x: 0, z: 0, t: -9 })); let seenN = 0;
  function repeats(ev) { const t = ev.type; if (t !== 'recoil' && t !== 'withdraw' && t !== 'warn' && t !== 'rush') return false; for (const q of SEEN) if (q.type === t && T >= q.t && T - q.t < .34 && hypot(q.x - ev.x, q.z - ev.z) < 1.2) return true; const q = SEEN[seenN = (seenN + 1) % 8]; q.type = t; q.x = ev.x; q.z = ev.z; q.t = T; return false; }
  function onEvent(ev, s) {
    sim = s || sim; if (!L) return; const { x, y, z } = ev, m = sim?.man; FY = y || 0; if (ev.type !== 'finaleStep' && ev.type !== 'finaleDone' && ev.type !== 'ignite' && ev.type !== 'street' && !vis(x, y, z, 7)) return; if (repeats(ev)) return;
    switch (ev.type) {
      case 'ignite': if (vis(x, y * .5, z, 9)) ignite(ev); break;
      case 'street': street(L.bands[ev.band]); break;
      case 'machine': mended(ev); break;
      case 'running': running(ev); break;
      case 'finaleStep': finStep(ev.n, false); break;
      case 'finaleDone': finStep(4, true); break;
      case 'sunrise': stream(5, 34, () => { const f = uF.value, i = part(MOTE, f.x + rr(-15, 15), rr(.2, 5), f.z + rr(-15, 15), .5, rr(.2, .7), -.2, rr(2, 4), chance(.3) ? .09 : .055, GOLD, .9); F[i + 20] = 0; }); break;
      case 'hollowGo': { const h = near(L.hollows, x, z, 1.5) || ev, r = (ev.r || 2) * .75; shreds(x, y, z, 16, r, 2.4, 2.2, .5); stream(2.3, 24, q => { const k = 1 - q * .75, a = rnd() * TAU, g = r * k; shred(h.x + cos(a) * g, y + rr(0, 2.6) * k, h.z + sin(a) * g, cos(a) * .8, rr(1.4, 2.8), sin(a) * .8, 1.1, .46 * (.5 + .5 * k), 1.2); const i = part(PIX, h.x + cos(a) * g, y + rr(0, 2.4), h.z + sin(a) * g, cos(a), rr(1, 3), sin(a), 1.1, .06, COLD, .85); F[i + 20] = 0; F[i + 16] = .8; F[i + 21] = -9; }); FY = ground(x, z); dust(x, FY, z, 14, 2.4, .28, DUST, .35); break; }
      case 'hollowBack': case 'groan': shreds(x, ground(x, z), z, 9, 1.8, 1.6, 1, .42); break;
      case 'withdraw': ev.kind === 'skitter' ? shreds(x, .05, z, 9, .8, .5, 1.3, .26) : shreds(x, y - 1.4, z, 20, .5, 3.4, 1.7, .38); break;
      case 'recoil': { const a = m ? Math.atan2(x - m.x, z - m.z) : 0, k = ev.kind === 'skitter' ? .55 : 1; shreds(x, y - 1.5 * k, z, 14 * k + 3 | 0, .45, 2.8 * k, 1.1, .36 * k + .08, sin(a) * 3.2, cos(a) * 3.2, .08); break; }
      case 'warn': case 'lunge': shreds(x, y - 2, z, ev.type === 'lunge' ? 10 : 6, .5, 2.6, .9, .26, 0, 0, .5); break;
      case 'rush': case 'scatter': case 'skitter': shreds(x, .05, z, ev.type === 'skitter' ? 4 : 8, .9, .35, .8, .2, 0, 0, .3); break;
      case 'hurt': hurt(ev, m); break;
      case 'step': { const f = foot(x, z), a = f?.x ?? x, b = f?.z ?? z, run = ev.run, vx = m?.vx || 0, vz = m?.vz || 0; if (wetAt(a, b)) { ring(a, y, b, run ? .5 : .34, .65, .6); drops(a, y, b, run ? 9 : 4, run ? 1.4 : .7, run ? 1.9 : 1, vx * .2, vz * .2); }
        else if (leavesAt(a, b)) kickLeaves(a, y, b, run ? 3 : 1, .8, run ? 1.5 : .8); else if (run) { dust(a, y, b, ev.surf === 'gravel' ? 3 : 2, .7, .16, ev.surf === 'gravel' ? DIRT : DUST, .36, -vx * .12, -vz * .12); if (ev.surf === 'gravel') specks(a, y, b, 3, .8, 1.3, DIRT); else if ((L.def?.wet || 0) > .5 && y < .1 && chance(.6)) drops(a, y, b, 2, .8, 1); } else if (ev.surf === 'gravel') dust(a, y, b, 1, .3, .12, DIRT, .3); break; }
      case 'dodge': { const vx = m?.vx || 0, vz = m?.vz || 0, v = hypot(vx, vz) || 1, a = -vx / v, b = -vz / v; if (wetAt(x, z)) { drops(x, y, z, 18, 1.6, 2.2, a, b); ring(x, y, z, .7, .8, .6); } if (leavesAt(x, z)) kickLeaves(x, y, z, 7, 1.4, 1.8); dust(x + a * .3, y, z + b * .3, 9, 1.2, .24, DUST, .45, a * 1.4, b * 1.4); specks(x, y, z, 6, .9, 1.3, DUST, .05, .7, a * 1.5, b * 1.5); break; }
      case 'supply': case 'pickup': glint(x, y + .3, z, .5, .45, GOLD, .6); motes(x, y, z, 9, .3, 1, WARM, .9); break;
      case 'refill': glint(x, y + .1, z, .42, .4, GOLD, .4); motes(x, y - .2, z, 7, .25, .8, WARM, .8); break;
      case 'rested': motes(x, y + .3, z, 10, .5, .7, WARM, 1.4); break;
      case 'helped': glint(x, y + .5, z, .55, .6, GOLD, .5); motes(x, y - .6, z, 16, .5, .9, WARM, 1.5); break;
      case 'upgrade': glint(x, y + .2, z, .75, .7, GOLD, .5); motes(x, y - .4, z, 24, .45, 1.2, GOLD, 1.5); sparks(x, y, z, 8, 1, 1.6, { life: .8 }); break;
      case 'swivel': sparks(x, y - .4, z, 6, .8, .8, { life: .6 }); break;
      case 'lanternOut': stream(1.8, 22, q => { const l = man?.lantern; if (l) { const i = puff(l.x + rr(-.02, .02), l.y + .2, l.z + rr(-.02, .02), wind[0], .75, wind[1], 1.3, .075, .13, SMOKE, .6 * (1 - q * .6), .1, .8); F[i + 22] = 1; } }); if (man) for (let k = 0; k < 4; k++) ember(man.lantern.x, man.lantern.y, man.lantern.z, .05, .9, .7); break;
      case 'work': work(ev.act, x, y, z, m); break;
      case 'labour': { const p = near(sim?.people, x, z, .8), f = p?.face || 0; labour(ev.act, x + sin(f) * .7, z + cos(f) * .7, sin(f), cos(f)); break; }
      case 'creak': FY = -5; specks(x, y - .08, z, 10, .5, .1, WOODDUST, .05, 1.2); break;
      case 'plank': FY = y - 1.2; planks(x, y, z, 5, 1.1, 1.6, .75); splinters(x, y + .1, z, 20, 1.7, 2.8); dust(x, y, z, 7, 1, .22, WOODDUST, .5); break;
      case 'bridge': { const b = deckAt(x, z); if (b) ends(b, (a, c) => { for (let k = 0; k < 4; k++) { sparks(a, y + .5, c, 3, .8, .9, { life: .6 }); } FY = y - 1; specks(a, y + .3, c, 10, .6, .3, RUST, .05, 1); }); break; }
      case 'bridgeDown': { const b = deckAt(x, z); if (b) ends(b, (a, c, W) => { FY = ground(a, c); for (let k = -3; k < 4; k++) dust(a + (W ? 0 : k * .32), FY, c + (W ? k * .32 : 0), 4, 1.5, .28, DUST, .5); splinters(a, y + .1, c, 9, 1.6, 2.2); specks(a, y, c, 9, 1.6, 2, DIRT, .06); }); for (let k = 0; k < 3; k++) { const a = rr(b?.x0 ?? x, b?.x1 ?? x), c = rr(b?.z0 ?? z, b?.z1 ?? z); ring(a, y - .9, c, .8, 1.1, .5, k * .1); FY = y - .9; drops(a, y - .85, c, 7, .9, 1.8); } break; }
      case 'gate': { const W = L.axis === 'W', n = ev.exit ? 2 : 1; for (let k = 0; k < 4 * n; k++) { const o = (k % 2 ? 1 : -1) * rr(.7, 1.3), h = y - .8 + (k % 4 >> 1) * 1.5; FY = y - 1; const a = x + (W ? 0 : o), b = z + (W ? o : 0); specks(a, h, b, 6, .4, .4, RUST, .055, 1.2); dust(a, h, b, 2, .4, .18, RUST, .5); if (k < 2) sparks(a, y - .9, b, 7, 1, 1, { life: .7 }); } for (let k = -4; k < 5; k++) dust(x + (W ? 0 : k * .3), y - 1, z + (W ? k * .3 : 0), 2, .9, .2, DUST, .42); if (ev.exit) motes(x, y, z, 24, 1.4, .5, WARM, 2); break; }
      case 'slam': slam(x, y, z, near(L.hazards, x, z, .3)); break;
      case 'flutter': for (let k = 0; k < 4; k++) feather(x + rr(-.3, .3), y + .1, z + rr(-.3, .3)); FY = ground(x, z); dust(x, FY, z, 3, .8, .17, DUST, .34); break;
      case 'thud': FY = ground(x, z); dust(x, FY, z, 9, 1.2, .24, DUST, .46); specks(x, FY, z, 6, .9, 1.2, DUST); break;
      case 'rustle': FY = y; if (ev.kind === 'leaves') kickLeaves(x, y, z, 7, 1.1, 1.6); else if (ev.kind === 'papers') { const i = leaf(x, y + .1, z, rr(-.7, .7), rr(.9, 1.5), rr(-.7, .7), PAPER, 1.6, .24); F[i + 15] = 2.4; } else specks(x, y, z, 5, .7, .9, DUST); break;
      case 'whoa': hooves(near(sim?.vehicles, x, z, 3), x, z); break;
      case 'window': if (chance(.5)) motes(x + .2, y, z + .2, 3, .5, -.2, WARM, 1.6); break;
      case 'level': case 'newRun': timers.length = streams.length = 0; break;
    }
  }
  const deckAt = (x, z) => L.decks?.find(d => x > d.x0 - .1 && x < d.x1 + .1 && z > d.z0 - .1 && z < d.z1 + .1);
  const ends = (b, fn) => { const W = b.x1 - b.x0 > b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; fn(W ? b.x0 : x, W ? z : b.z0, W); fn(W ? b.x1 : x, W ? z : b.z1, W); };
  /** the whole street burns: warm motes sink along it for a while */
  function street(b) { if (!b) return; stream(3, 46, () => { for (let k = 0; k < 5; k++) { const x = rr(b.x0, b.x1), z = rr(b.z0, b.z1); if (!vis(x, 3, z, 1)) continue; const h = hAt(x, z); if (h < -50) return; const i = part(MOTE, x, h + rr(2, 5.4), z, rr(-.12, .12) + wind[0] * .4, -rr(.45, 1), rr(-.12, .12), rr(2.6, 4.6), chance(.25) ? .085 : .055, chance(.3) ? GOLD : WARM, .9); F[i + 20] = 0; F[i + 21] = h; return; } }); }
  function hurt(ev, m) {
    const { x, y, z, kind } = ev, g = m?.y ?? y - 1, l = man?.lantern; FY = g; if (l) sparks(l.x, l.y, l.z, 9, 1.4, 1.6, { life: .9 });
    if (kind === 'steam') burst(x, y, z, 0, .7, 0, 12, 2, .22, .8); else if (kind === 'hammer' || kind === 'fall' || kind === 'vehicle') { dust(x, g, z, 12, 1.7, .26, DUST, .5); specks(x, g, z, 8, 1.3, 1.6, DUST); } else shreds(x, g + .3, z, 9, .5, 1.6, 1.4, .24, 0, 0, .05);
    const n = 5; for (let k = 0; k < n; k++) { const a = (k / n + rnd() * .1) * TAU, i = part(STROKE, x + cos(a) * .3, y + .3, z + sin(a) * .3, cos(a) * 2.6, 1.2 * sin(a * 2), sin(a) * 2.6, .2, .055, PALE); F[i + 16] = 5; F[i + 18] = .42; F[i + 20] = 0; }
  }
  /** steam hammer: h = the spot in front of it that must not be stood on */
  function slam(x, y, z, h) { const p = h && L.props.find(q => q.id === h.prop), r = h?.r || .95, a = p ? Math.atan2(x - p.x, z - p.z) : PI / 4, ax = p ? p.x + sin(a) * .4 : x, az = p ? p.z + cos(a) * .4 : z; FY = y;
    sparks(ax, y + .92, az, 26, 3, 1.8, { dx: sin(a) * 2, dz: cos(a) * 2, life: .8, size: .06 }); sparks(ax, y + .92, az, 12, 4.5, .5, { life: .25 }); flash(ax + sin(a) * .5, y + 1.1, az + cos(a) * .5, 0xffa860, 22, .16); glint(ax, y + .95, az, .6, .12, WHITE);
    for (let k = 0; k < 34; k++) { const q = rnd() * TAU, v = r * (3.1 - 1.8 * rnd() * rnd()), i = part(PUFF, x + cos(q) * r * .45, y + .05, z + sin(q) * r * .45, cos(q) * v, rr(.05, .5), sin(q) * v, rr(.3, .85), rr(.12, .3), DUST, rr(.3, .55)); F[i + 16] = 3.6; F[i + 19] = .3; } specks(x, y, z, 12, 2.2, 2, DIRT, .06); mark(CRACK, x, y + .015, z, 0, r * .5, r * .5, .3, DUST, .5, 2); }
  function hooves(v, x, z) { let hx = x, hz = z, dx = 0, dz = 0, y = -.12; if (v && v.len != null) { const r = v.rot || 0; dx = sin(r); dz = cos(r); const q = v.len * .5 - .7; hx = v.x + dx * q; hz = v.z + dz * q; y = v.y ?? -.12; } FY = y; for (const s of [-.3, .3]) sparks(hx + dz * s, y + .06, hz - dx * s, 10, 1.2, 1.4, { dx: dx * 1.6, dz: dz * 1.6, life: .7 }); dust(hx, y, hz, 6, .9, .24, DUST, .42); }
  /** quarter by quarter while the lamplighter works on something */
  function work(act, x, y, z, m) {
    const f = m?.face || 0, a = m ? m.x + sin(f) * .75 : x, b = m ? m.z + cos(f) * .75 : z, h = act === 'kneel' ? .55 : 1.05; FY = ground(a, b); if (act === 'light' || act === 'refill') return;
    if (act === 'talk' || act === 'help' || act === 'search' || act === 'open') { dust(a, FY + .3, b, 1, .3, .13, DUST, .35); return; } sparks(a, FY + h, b, act === 'spanner' || act === 'kneel' || act === 'hammer' ? 5 : 2, 1, 1.3, { life: .6 }); specks(a, FY + h, b, 4, .4, .4, RUST, .05, .9); if (act === 'lever' || act === 'crank' || act === 'winch') dust(a, FY + .1, b, 1, .4, .15, DUST, .4);
  }
  function labour(act, x, z, fx, fz) {
    const y = FY = ground(x, z); switch (act) {
      case 'shovel': case 'coal': dust(x, y + .1, z, 3, .5, .2, COALDUST, .6); specks(x, y + .2, z, 7, .8, 1.7, COALDUST, .06); break;
      case 'sweep': case 'broom': dust(x, y, z, 2, .4, .18, DUST, .36, fx * .8, fz * .8); specks(x, y, z, 3, .3, .5, DUST, .045, .5, fx, fz); break; case 'rake': kickLeaves(x, y, z, 3, .6, .9); break;
      case 'hammer': case 'forge': case 'weld': case 'grind': case 'anvil': case 'repair': sparks(x, y + 1, z, 9, 1.5, 2, { life: .8 }); break; case 'scrub': case 'wash': case 'mop': case 'pour': case 'water': drops(x, y + .4, z, 5, .5, 1); break; case 'carry': case 'load': case 'stack': case 'pack': case 'unload': dust(x, y, z, 2, .5, .18, DUST, .34); break;
    }
  }

  // ---- the level ----
  let list = [], moving = null, driven = false, drift = 0, leafT = 0, dripT = 0, dawn = 0; const breath = new WeakMap(), acc = new WeakMap();
  function setLevel(level) {
    L = level; const D = L.def || {}, th = D.theme; puddles = L.decor.filter(d => d.kind === 'puddle').map(d => ({ x: d.x, z: d.z, s: d.s || 1 })); litter = L.decor.filter(d => d.kind === 'leaves').map(d => ({ x: d.x, z: d.z, s: d.s || 1 })); water = (L.floors || []).filter(f => (f.y || 0) < -.5);
    fires = L.lamps.filter(l => l.kind === 'fire').map(l => ({ l, x: l.x, z: l.z, y: l.y, acc: rnd(), sm: rnd() })); moths = []; L.lamps.forEach((l, i) => { if (['gas', 'oil', 'garden', 'arc', 'industrial'].includes(l.kind) && (i * 7 + 3) % 10 < 7) moths.push({ l, n: 2 + i % 3, s: i * 3.7 }); });
    leaks = L.things.filter(t => t.kind === 'pipe').map(t => ({ t, acc: rnd(), ph: rnd() * 9 })); drift = { gardens: 1, observatory: .5, oldtown: .35, market: .3 }[th] || 0; uAsh.value = th === 'foundry' ? .3 : 0; for (const h of L.hazards) h.fx = 0;
  }
  function clear() { np = nk = nd = 0; own[0].t = own[1].t = 0; timers.length = streams.length = 0; for (const b of zaps) b.t = 0; puddles = []; litter = []; water = []; fires = []; moths = []; leaks = []; L = null; sim = null; SP.n = MK.n = 0; SP.commit(); MK.commit(); DB.commit(0); for (const v of uLp.value) v.set(0, 0, 0, 0); for (const v of uLc.value) v.set(0, 0, 0); uAsh.value = uGold.value = 0; }

  // ---- things that go on by themselves ----
  /** does somebody else publish the mouths of the horses and the train? */
  const who = () => { const t = e => e.kind === 'horse' || e.kind === 'loco'; driven = list.some(t) || !!moving?.some(t); };
  /** one mouth of smoke or steam */
  function mouth(e, dt) {
    const kind = e.kind === 'steam' ? ((e.ly ?? 2) < 1.2 ? 'cock' : 'whistle') : e.kind, m = MOUTH[kind] || MOUTH.vent, x = e.x, y = e.y, z = e.z; let k = e.k ?? 1; if (k < .02 || !vis(x, y + 1, z, 3)) return; if (e.band != null) k *= smooth(.3, .6, L?.bands?.[e.band]?.life ?? 1); if (k < .02) return;
    let a = acc.get(e); if (a === undefined) a = rnd(); const gust = kind === 'vent' ? max(0, sin(T * .9 + x * 3.1) + .3) : kind === 'chimney' || kind === 'stack' ? .8 + .3 * sin(T * .7 + x) : 1; a += dt * m[0] * (.35 + .65 * k) * gust;
    while (a > 1) { a--; const vx = e.vx || 0, vz = e.vz || 0, s = m[1] * (.7 + .3 * k), r = s * .3;
      if (kind === 'horse') { const i = puff(x, y, z, vx * .8 + rr(-.1, .1), -.12, vz * .8 + rr(-.1, .1), m[3], s, m[4], STEAM, m[5] * k, 1.6, .8); void i; }
      else if (kind === 'cock' || kind === 'whistle') puff(x, y, z, vx + rr(-.4, .4), m[2] + rr(-.3, .5), vz + rr(-.4, .4), m[3], s, m[4] * 1.4, STEAM, m[5], kind === 'cock' ? 2.4 : 1.2, .8);
      else { const c = kind === 'vent' || (kind === 'loco' && chance(.55)) ? STEAM : SMOKE, i = smoke(x + rr(-r, r), y, z + rr(-r, r), s, c, m[5] * (.6 + .4 * k), m[2] * (.75 + .25 * k), m[3], m[4]); if (vx || vz) { F[i + 3] += vx * .3; F[i + 5] += vz * .3; } if (kind === 'loco' || kind === 'funnel') F[i + 16] = .8; if ((kind === 'chimney' && chance(.06)) || (kind === 'loco' && chance(.12))) ember(x, y, z, r, m[2] * 1.3, 1.6); }
    }
    acc.set(e, a);
  }
  /** steam that hurts: spitting before it comes, then a jet that fills exactly the dangerous ground */
  function steam(h, dt) {
    if (!vis(h.x, h.y, h.z, 4)) return; const on = h.phase === 'on', warn = h.phase === 'warn'; let a = h.fx || 0; FY = h.up ? h.y : h.y - .9;
    if (h.up) {
      a += dt * (on ? 150 : warn ? 16 : 1.2);
      while (a > 1) { a--; const o = rnd() * TAU, q = h.r * (chance(.4) ? rr(.8, .95) : sqrt(rnd()) * .85), x = h.x + cos(o) * q, z = h.z + sin(o) * q;
        if (on) { if (chance(.22)) jet(x, h.y + .1, z, cos(o) * .3, rr(6.5, 10), sin(o) * .3, rr(.25, .42)); else puff(x, h.y + rr(.05, .3), z, cos(o) * .35, rr(4, 7.2), sin(o) * .35, .6, .42, 1.15, STEAM, .5, 1.6, .8); }
        else if (warn) { if (chance(.4)) drops(x, h.y, z, 1, .5, 2.6); else puff(x, h.y + .05, z, 0, rr(.8, 2), 0, .5, .13, .3, STEAM, .5, 1, .8); } else puff(x, h.y + .05, z, 0, .5, 0, 1, .1, .2, STEAM, .3, .3, .8); }
    } else {
      const dx = h.dx || 0, dz = h.dz || 0, len = h.len; a += dt * (on ? 170 : warn ? 20 : 1.5);
      while (a > 1) { a--; const s = rr(-1, 1), v = len * 3.1 * rr(.82, 1.06);
        if (on) { if (chance(.36)) jet(h.x + dx * .1, h.y + rr(-.05, .05), h.z + dz * .1, dx * len * 4.2 + dz * s * .8, rr(-.5, .5), dz * len * 4.2 + dx * s * .8, rr(.16, .23)); else { const i = puff(h.x + dx * .1, h.y + rr(-.05, .05), h.z + dz * .1, dx * v + dz * s * 2.1, rr(-.9, .6), dz * v + dx * s * 2.1, .5, .15, 1.5, STEAM, .56, 2.6, .8); F[i + 7] = F[i + 6]; } }
        else if (warn) { if (chance(.45)) drops(h.x + dx * .1, h.y - .05, h.z + dz * .1, 1, .3, .8, dx * 1.6, dz * 1.6); else puff(h.x + dx * .1, h.y, h.z + dz * .1, dx * rr(1, 3), rr(-.1, .4), dz * rr(1, 3), .45, .11, .4, STEAM, .5, 2.4, .8); } else drops(h.x + dx * .1, h.y - .08, h.z + dz * .1, 1, .05, .05); }
    }
    h.fx = a;
  }
  function jet(x, y, z, vx, vy, vz, life) { const i = part(JETS, x, y, z, vx, vy, vz, life, .05, STEAM, .6); F[i + 18] = .05; F[i + 20] = .7; F[i + 21] = -9; }
  function ambient(dt) {
    for (const h of L.hazards) if (h.kind === 'steam') steam(h, dt); if (np > MAX_P * .8) return;
    for (const e of list) mouth(e, dt); if (moving) for (const e of moving) mouth(e, dt);
    for (const f of fires) { const lv = f.l.on ?? 1; if (lv < .1 || !vis(f.x, f.y, f.z)) continue; f.acc += dt * 9 * lv; while (f.acc > 1) { f.acc--; ember(f.x, f.y + rr(-.1, .5), f.z, .28, 1.3, 1.6); } f.sm += dt * 3.4 * lv; if (f.sm > 1) { f.sm = rr(0, .3); smoke(f.x + rr(-.12, .12), f.y + 1.2, f.z + rr(-.12, .12), .19, SMOKE, .4, 1.1, 1.5, .24); } }
    for (const q of leaks) { const t = q.t; if (t.done || !vis(t.x, t.y, t.z)) continue; const net = t.net, g = .5 + .5 * sin(T * 1.9 + q.ph); q.acc += dt * (net === 'steam' ? 20 * (.3 + g) : net === 'water' ? 12 : 9 * (.4 + g)); FY = t.y; while (q.acc > 1) { q.acc--; if (net === 'water') drops(t.x, t.y + .55, t.z, 1, .7, .9); else if (net === 'steam') puff(t.x, t.y + .6, t.z, rr(-.5, .5), rr(1.2, 2.4), rr(-.5, .5), .8, .11, .4, STEAM, .5, 1, .8); else puff(t.x, t.y + .6, t.z, rr(-.12, .12), rr(.5, .9), rr(-.12, .12), 1.2, .09, .2, GAS, .32, .3); } }
    if (sim?.vehicles && !driven) for (const v of sim.vehicles) { if (!vis(v.x, v.y || 0, v.z)) continue; let b = breath.get(v); if (b === undefined) b = rnd(); b += dt * (.5 + min(1, abs(v.v || 0)) * .35); if (b > 1) { b = 0; const r = v.rot || 0, q = v.len * .5 + .08, dx = sin(r), dz = cos(r); for (let k = 0; k < 5; k++) { const i = late(puff(v.x + dx * q, (v.y || 0) + 1.86, v.z + dz * q, dx * .8, -.12, dz * .8, .8, .09, .26, STEAM, .4, 1.6, .8), k * .07); void i; } } breath.set(v, b); }
    finale(dt);
    if (drift) { leafT += dt * 3 * drift; while (leafT > 1) { leafT--; const x = uF.value.x + rr(-15, 15), z = uF.value.z + rr(-15, 15), g = hAt(x, z); if (g > -50) { FY = g; const i = leaf(x - 1, rr(3.5, 6.5), z + .5, wind[0] * 2, -.4, wind[1] * 2, pick(LEAVES), rr(8, 11)); F[i + 15] = .8; F[i + 16] = 1.3; } } }
    const wet = L.def?.wet || 0; if (wet > .4 && (puddles.length || water.length)) { dripT += dt * (.8 + wet); if (dripT > .3) { dripT = rr(0, .15); let x, z, y; if (water.length && (chance(.5) || !puddles.length)) { const w = pick(water); x = clamp(uF.value.x + rr(-14, 14), w.x0, w.x1); z = clamp(uF.value.z + rr(-14, 14), w.z0, w.z1); x = clamp(x, w.x0 + .3, w.x1 - .3); z = clamp(z, w.z0 + .3, w.z1 - .3); y = w.y + .01; } else { const p = pick(puddles); x = p.x + rr(-.4, .4) * p.s; z = p.z + rr(-.4, .4) * p.s; y = ground(x, z); } if (vis(x, y, z)) { FY = y; const i = part(DROP, x, y + 3.6, z, 0, -3, 0, 1.4, .05, WATER, .9); F[i + 15] = 9; F[i + 18] = .035; F[i + 14] = .1; } } }
  }
  /** what a finale keeps doing */
  function finale(dt) {
    const K = L.finale; if (!K || !(K.k > .02) && K.state !== 'run') return; const key = byId(K.key), P = K.prop != null ? (FIN.p?.id === K.prop ? FIN.p : FIN.p = L.props.find(p => p.id === K.prop)) : null, run = K.state === 'run' ? 1 : .3;
    if (K.kind === 'gardens' && K.k > .3) { const x = P?.x ?? K.x, z = P?.z ?? K.z, y = P?.y || 0, k = smooth(.3, .75, K.k); if (!vis(x, y + 2, z, 3)) return; FY = y + .62; FIN.acc += dt * 95 * k; while (FIN.acc > 1) { FIN.acc--; const a = rnd() * TAU, v = rr(.25, 1.5), i = part(DROP, x, y + 2.6 * k + .6, z, cos(a) * v, rr(1.2, 3.4) * k, sin(a) * v, 1.8, chance(.3) ? .075 : .05, WATER, .95); F[i + 15] = 8.5; F[i + 18] = .034; F[i + 20] = .85; F[i + 14] = rnd() * .7; } }
    else if (K.kind === 'foundry' && key) { const q = propOf(key), x = q?.x ?? key.x, z = q?.z ?? key.z; if (!vis(x, 2, z, 3)) return; const w = (q?.w || 3) * .5, d = (q?.d || 3) * .5; FY = ground(x + w + .3, z + d + .3); FIN.acc += dt * 14 * run; while (FIN.acc > 1) { FIN.acc--; fan(x + w * .5, 1.4 + (q?.y || 0), z + d, 1, .8); } FIN.a2 += dt * 2.2 * run; if (FIN.a2 > 1) { FIN.a2 = 0; burst(x + w * .8, (q?.y || 0) + .7, z + d * .8, .7, .3, .7, 9, 4, .2); } }
    else if (K.kind === 'market' && K.state === 'run') { FIN.acc += dt * 3; if (FIN.acc > 1) { FIN.acc = 0; let l = null; for (let k = 0; k < 6; k++) { const q = pick(L.lamps); if (q.kind === 'arc' && q.on > .3 && vis(q.x, q.y, q.z)) l = q; } if (l) { FY = floorNear(l.x, l.z); sparks(l.x, l.y, l.z, 5, 1.6, .8, { life: 1.3 }); zap(l.x, l.y, l.z, l.x + rr(-.6, .6), l.y + rr(-.4, .4), l.z + rr(-.6, .6), .1, .045); } } }
    else if (K.kind === 'railway' && K.k > .75 && !driven && K.train) { FIN.acc += dt * 1.4 * run; if (FIN.acc > 1) { FIN.acc = 0; trainSteam(5); } }
  }

  // ---- moving the records ----
  function moveParticles(dt) {
    for (let n = np - 1; n >= 0; n--) {
      const i = n * PS; F[i + 6] -= dt; if (F[i + 6] <= 0) { np--; if (n < np) F.copyWithin(i, np * PS, np * PS + PS); continue; } if (F[i + 6] > F[i + 7]) continue; const kind = F[i + 13]; if (kind === FLARE) continue;
      const q = max(0, 1 - F[i + 16] * dt); F[i + 3] *= q; F[i + 4] = (F[i + 4] - F[i + 15] * dt) * q; F[i + 5] *= q; if (F[i + 19]) F[i + 8] += F[i + 19] * dt; F[i + 22] += F[i + 23] * dt;
      if (kind === LEAF || kind === FEATH) { if (F[i + 1] > F[i + 21] + .03) { const a = F[i + 14] * 40 + T * 2.3; F[i] += (cos(a) * .5 + wind[0]) * dt; F[i + 2] += (sin(a * .8) * .4 + wind[1]) * dt; } } else if (kind === EMBER || kind === SHRED) { F[i] += sin(T * 5 + F[i + 14] * 50) * .22 * dt; F[i + 2] += cos(T * 4.3 + F[i + 14] * 70) * .22 * dt; }
      F[i] += F[i + 3] * dt; F[i + 1] += F[i + 4] * dt; F[i + 2] += F[i + 5] * dt;
      if (kind === WAVE || kind === WAVEM) { if (((n + frame) & 3) === 0) { const h = hAt(F[i], F[i + 2]); if (h > -50) { F[i + 21] = h; if (h < F[i + 1] - .6) F[i + 6] = min(F[i + 6], .12); else F[i + 1] = max(F[i + 1], h + .05); F[i + 23] = 0; } else if (F[i + 7] - F[i + 6] > .22) F[i + 6] = min(F[i + 6], .1); } continue; }
      if (F[i + 1] < F[i + 21] + .02 && F[i + 4] < 0) {
        F[i + 1] = F[i + 21] + .02; if (kind === DROP) { if (F[i + 14] < .22) ring(F[i], F[i + 21], F[i + 2], .2, .4, .4); F[i + 6] = 0; continue; }
        if (F[i + 4] < -.6 && F[i + 17] > 0) { F[i + 4] *= -F[i + 17]; F[i + 3] *= .62; F[i + 5] *= .62; F[i + 23] *= .5; if (kind === SPARK) F[i + 6] *= .8; } else { F[i + 3] = F[i + 4] = F[i + 5] = F[i + 23] = 0; F[i + 15] = 0; }
      }
    }
  }
  function moveDebris(dt) {
    const Mx = DB.mesh.instanceMatrix.array, Cc = DB.mesh.instanceColor.array;
    for (let n = nd - 1; n >= 0; n--) {
      const i = n * DS; D[i + 16] -= dt; if (D[i + 16] <= 0) { nd--; if (n < nd) D.copyWithin(i, nd * DS, nd * DS + DS); continue; }
      D[i + 4] -= 9.5 * dt; for (let k = 0; k < 3; k++) { D[i + k] += D[i + 3 + k] * dt; D[i + 6 + k] += D[i + 9 + k] * dt; } const v = D[i + 15], rest = D[i + 20] + (v === 0 ? .04 * D[i + 13] : v === 1 ? .02 : D[i + 13] * (v === 2 ? .2 : .3));
      if (D[i + 1] < rest) { D[i + 1] = rest; if (D[i + 4] < -.9) { D[i + 4] *= -.32; D[i + 3] *= .55; D[i + 5] *= .55; for (let k = 9; k < 12; k++) D[i + k] *= .5; } else { D[i + 4] = 0; const q = max(0, 1 - 9 * dt); D[i + 3] *= q; D[i + 5] *= q; for (let k = 9; k < 12; k++) D[i + k] *= q; if (v < 2) for (let k = 6; k < 9; k += 2) { const a = round(D[i + k] / PI) * PI; D[i + k] += (a - D[i + k]) * min(1, dt * 12); } } }
    }
    for (let n = 0; n < nd; n++) {
      const i = n * DS, o = n * 16, s = min(1, D[i + 16] * 1.6), a = cos(D[i + 6]), b = sin(D[i + 6]), c = cos(D[i + 7]), d = sin(D[i + 7]), e = cos(D[i + 8]), f = sin(D[i + 8]), X = D[i + 12] * s, Y = D[i + 13] * s, Z = D[i + 14] * s;
      // yaw * pitch * roll (euler order YXZ), so that a lying plank stays flat whatever its yaw
      Mx[o] = (c * e + d * b * f) * X; Mx[o + 1] = a * f * X; Mx[o + 2] = (c * b * f - d * e) * X; Mx[o + 3] = 0; Mx[o + 4] = (d * b * e - c * f) * Y; Mx[o + 5] = a * e * Y; Mx[o + 6] = (d * f + c * b * e) * Y; Mx[o + 7] = 0; Mx[o + 8] = d * a * Z; Mx[o + 9] = -b * Z; Mx[o + 10] = c * a * Z; Mx[o + 11] = 0; Mx[o + 12] = D[i]; Mx[o + 13] = D[i + 1]; Mx[o + 14] = D[i + 2]; Mx[o + 15] = 1;
      Cc[n * 3] = D[i + 17]; Cc[n * 3 + 1] = D[i + 18]; Cc[n * 3 + 2] = D[i + 19]; DB.iv[n] = D[i + 15];
    }
    DB.commit(nd);
  }
  const B = MK.data;
  function putMark(x, y, z, a, hx, hz, ty, p, r, g, b, al, seed, lit) { if (MK.n >= MAX_MARK) return; const o = MK.n++ * 16; B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = a; B[o + 4] = hx; B[o + 5] = hz; B[o + 6] = ty; B[o + 7] = p; B[o + 8] = r; B[o + 9] = g; B[o + 10] = b; B[o + 11] = al; B[o + 12] = seed; B[o + 13] = lit; B[o + 14] = B[o + 15] = 0; }
  function moveMarks(dt) {
    MK.n = 0; for (let n = nk - 1; n >= 0; n--) { const i = n * MS; M[i + 8] += dt; if (M[i + 8] >= M[i + 9]) { nk--; if (n < nk) M.copyWithin(i, nk * MS, nk * MS + MS); } }
    // where steam comes down the stones stay wet: the dangerous ground can be read before the jet blows
    if (L) for (const h of L.hazards) if (h.kind === 'steam' && vis(h.x, h.y, h.z, 4)) { if (h.up) putMark(h.x, h.y + .02, h.z, h.id || 0, h.r * 1.12, h.r * 1.12, SPLAT, 0, DAMP[0], DAMP[1], DAMP[2], .36, h.id || 0, 0); else putMark(h.x + h.dx * h.len * .5, h.y - .88, h.z + h.dz * h.len * .5, Math.atan2(-h.dz, h.dx), h.len * .5, .62, STRIP, 0, DAMP[0], DAMP[1], DAMP[2], .42, h.id || 0, 0); }
    for (let n = 0; n < nk; n++) { const i = n * MS, t = M[i + 8] / M[i + 9]; if (t < 0) continue; const ty = M[i + 7], wavy = ty === RING || ty === DOTS || ty === CRACK, g = 1 + (M[i + 6] - 1) * (1 - (1 - t) * (1 - t)); putMark(M[i], M[i + 1], M[i + 2], M[i + 3], M[i + 4] * g, M[i + 5] * g, ty, wavy ? t : smooth(.35, 1, t), M[i + 10], M[i + 11], M[i + 12], M[i + 13] * (wavy ? 1 : 1 - smooth(.6, 1, t)), M[i + 14], M[i + 15]); }
    MK.commit();
  }

  // ---- writing the sprites ----
  const S = SP.data;
  function spr(shape, seed, x, y, z, w, ax, ay, az, r, g, b, al, lit, prm, ang, asp) { if (SP.n >= MAX_SPR) return; const o = SP.n++ * 16; S[o] = x; S[o + 1] = y; S[o + 2] = z; S[o + 3] = w; S[o + 4] = ax; S[o + 5] = ay; S[o + 6] = az; S[o + 7] = shape + seed; S[o + 8] = r; S[o + 9] = g; S[o + 10] = b; S[o + 11] = al; S[o + 12] = lit; S[o + 13] = prm; S[o + 14] = ang; S[o + 15] = asp; }
  function write(soft) {
    for (let n = 0; n < np; n++) {
      const i = n * PS, kind = F[i + 13], life = F[i + 6], l0 = F[i + 7]; if ((kind === PUFF || kind === WAVE) !== soft || life > l0) continue; const k = life / l0, x = F[i], y = F[i + 1], z = F[i + 2], w = F[i + 8], r = F[i + 9], g = F[i + 10], b = F[i + 11], lit = F[i + 20], sd = F[i + 14], al = F[i + 12];
      switch (kind) {
        case PUFF: case WAVE: spr(2, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 2.5) * min(1, (1 - k) * 14 + .25), lit, 1 - k, 0, kind === WAVE ? .5 : 1); break;
        case PIX: spr(0, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 3), lit, 0, 0, 1); break;
        case SPARK: { const q = k * k, s = F[i + 18], still = F[i + 15] === 0; if (al < .9) { const e = min(1, k * 2.4); spr(1, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r * e, g * e, b * e, 1, 0, 0, 0, 1); break; } const R = r * min(1, .22 + k * 1.3), G = g * min(1, .05 + q * 1.5), H = b * min(1, q * q * 1.4), tw = still ? .55 + .45 * sin(T * 23 + sd * 60) : 1; if (still) spr(0, sd, x, y, z, w * .9, 0, 0, 0, R * tw, G * tw, H * tw, min(1, k * 4), 0, 0, 0, 1); else spr(1, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, R, G, H, min(1, k * 4), 0, 0, 0, 1); break; }
        case DROP: case JETS: { const s = F[i + 18]; spr(1, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r, g, b, kind === JETS ? al * min(1, k * 2.5) : al, lit, 0, 0, 1); break; }
        case GLINT: { const q = 1 - k, e = q < .25 ? q * 4 : 1 - (q - .25) / .75; spr(3, sd, x, y, z, max(.12, w * e), 0, 0, 0, r, g, b, al * min(1, e * 2), 0, 0, 0, 1); break; }
        case EMBER: { const q = k * (.62 + .38 * sin(T * 17 + sd * 60)); spr(0, sd, x, y, z, w, 0, 0, 0, r * (.25 + q), g * q * (.5 + k * .8), b * q, min(1, k * 3), 0, 0, 0, 1); break; }
        case MOTE: case WAVEM: { const q = min(1, k * 2) * min(1, (1 - k) * 8) * (.65 + .35 * sin(T * 9 + sd * 60)); spr(0, sd, x, y, z, w, 0, 0, 0, r * q, g * q, b * q, al * min(1, q * 1.4), lit, 0, 0, 1); break; }
        case LEAF: case FEATH: { const down = F[i + 15] === 0, h = down ? F[i + 18] * .85 : F[i + 18] * (.35 + .65 * abs(sin(T * 3.1 + sd * 40))); spr(kind === LEAF ? 5 : 6, sd, x, y, z, w, 0, 0, 0, r, g, b, al * min(1, k * 6), lit, 0, F[i + 22], h); break; }
        case STALK: { const a = F[i + 22], s = F[i + 18], c = F[i + 15] === 0 ? 0 : sin(a * .7 + sd * 9) * .7; spr(8, sd, x, y, z, w, cos(a) * s, c * s, sin(a) * s, r, g, b, al * min(1, k * 4), lit, 0, 0, 1); break; }
        case STROKE: { const v = hypot(F[i + 3], F[i + 4], F[i + 5]) || 1, s = F[i + 18] * (k > .75 ? (1 - k) * 4 : .35 + .65 * k / .75) / v; spr(8, sd, x, y, z, w, F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r, g, b, al * min(1, k * 3), lit, 0, 0, 1); break; }
        case SHRED: { const v = hypot(F[i + 3], F[i + 4], F[i + 5]) || 1, q = 1 - k, s = F[i + 18] * (.45 + .75 * sqrt(q)) / v; spr(9, sd, x, y, z, w * (1 - q * .35), F[i + 3] * s, F[i + 4] * s, F[i + 5] * s, r, g, b, min(1, q * 8), 0, q, 0, 1); break; }
        case FLARE: { const q = 1 - k, h = F[i + 18] * (q < .3 ? .35 + q * 2.2 : 1.01 - (q - .3) * .5), v = q < .3 ? 1 : k / .7; spr(4, sd, x, y + h * .5, z, w, wind[0] * .3, h, wind[1] * .3, 1, 1, 1, .35 + .65 * v, 0, 0, 0, 1); break; }
      }
    }
  }
  const hash = n => { const s = sin(n * 127.1) * 43758.5453; return s - floor(s); };
  function bolts(dt) {
    for (const b of zaps) { if (b.t <= 0) continue; b.t -= dt; if (b.t > b.d) continue; const n = 6, s0 = b.s + floor(T * 30) * 7.7, l = hypot(b.X - b.x, b.Y - b.y, b.Z - b.z) * .16; let px = b.x, py = b.y, pz = b.z; for (let k = 1; k <= n; k++) { const u = k / n, e = k < n ? l : 0, q = s0 + k * 3.1, x = b.x + (b.X - b.x) * u + (hash(q) - .5) * 2 * e, y = b.y + (b.Y - b.y) * u + (hash(q + 1) - .5) * 2 * e, z = b.z + (b.Z - b.z) * u + (hash(q + 2) - .5) * 2 * e; spr(8, .5, (x + px) / 2, (y + py) / 2, (z + pz) / 2, b.w, (px - x) * 1.12, (py - y) * 1.12, (pz - z) * 1.12, BLUE[0], BLUE[1], BLUE[2], 1, 0, 0, 0, 1); px = x; py = y; pz = z; } }
  }
  /** moths and gnats round the burning lamps: they circle, dart off and come back */
  function flyers() { if (dawn > .6) return; for (const m of moths) { const l = m.l; if ((l.on ?? 0) < .5 || !vis(l.x, l.y, l.z, 1)) continue; for (let k = 0; k < m.n; k++) { const s = m.s + k * 2.4, a = T * (2 + k * .6) + s + sin(T * .9 + s) * 1.6, r = .5 + .22 * sin(T * 1.7 + s * 3) + .5 * max(0, sin(T * .43 + s * 1.3) - .6), q = sin(T * 31 + k * 2) > -.2; spr(0, 0, l.x + cos(a) * r, l.y - .05 + .34 * sin(T * 3.3 + s * 1.9), l.z + sin(a * 1.13) * r, k ? .065 : q ? .13 : .07, 0, 0, 0, MOTH[0], MOTH[1], MOTH[2] * .9, 1, .9, 0, 0, 1); } } }

  function lights(ctx, dt) {
    const h = rig.hemi, m = rig.moon, A = uAmb.value; A.set(.02, .024, .034); if (h) { const k = h.intensity / PI * .5; A.x += (h.color.r + h.groundColor.r) * k; A.y += (h.color.g + h.groundColor.g) * k; A.z += (h.color.b + h.groundColor.b) * k; } if (m) { const k = m.intensity / PI * .3; A.x += m.color.r * k; A.y += m.color.g * k; A.z += m.color.b * k; }
    for (let i = 0; i < 13; i++) { const s = rig.slots?.[i], P = uLp.value[i], C = uLc.value[i], l = s?.L, k = l ? l.intensity * .6 / PI : 0; if (k > .001) { P.set(l.position.x, l.position.y, l.position.z, 1 / l.distance); C.set(l.color.r * k, l.color.g * k, l.color.b * k); } else { P.w = 0; C.set(0, 0, 0); } }
    for (let i = 0; i < 2; i++) { const f = own[i], k = f.i * (f.t / f.d) ** 2 * .6 / PI; f.t = max(0, f.t - dt); uLp.value[13 + i].set(f.x, f.y, f.z, 1 / 7); uLc.value[13 + i].set(f.r * k, f.g * k, f.b * k); }
  }
  function schedule(dt) {
    for (let i = timers.length - 1; i >= 0; i--) { const q = timers[i]; if ((q.s -= dt) <= 0) { timers.splice(i, 1); if (q.L === L) q.fn(); } }
    for (let i = streams.length - 1; i >= 0; i--) { const q = streams[i]; if (q.L !== L || q.t >= q.dur) { streams.splice(i, 1); continue; } q.t += dt; q.acc += dt * q.rate; while (q.acc > 1) { q.acc--; q.fn(min(1, q.t / q.dur)); } }
  }
  function update(dt, t, s, ctx) {
    sim = s || sim; dt = clamp(dt || 0, 0, .05); T = t; frame++; mats.U.uTime.value = t; if (ctx?.focus) uF.value.copy(ctx.focus); if (ctx?.man) man = ctx.man; lights(ctx, dt);
    dawn = sim?.dawn || 0; uGold.value = smooth(.35, .8, dawn); if (uAsh.value) { let k = 0; for (const b of L?.bands || []) k = max(k, b.life || 0); uAsh.value = .3 + .7 * k; }
    if (dt > 0 && L) { schedule(dt); ambient(dt); } moveParticles(dt); moveDebris(dt); moveMarks(dt); SP.n = 0; write(true); flyers(); write(false); bolts(dt); SP.commit();
  }
  return { onEvent, update, setLevel, clear, group, get emitters() { return list; }, set emitters(v) { list = v || []; who(); }, get moving() { return moving; }, set moving(v) { moving = v || null; who(); }, stats: () => ({ particles: np, marks: nk, debris: nd, sprites: SP.n, draws: group.children.length }) };
}
