// All effects: particles, projectiles, explosions, fires, flying wreckage, traces on the ground, shields, beams, searchlights, weather.
// Events start things (onEvent), the state of the simulation is read every frame (update). Everything lives in fixed typed-array pools and is written into a handful of instanced batches (fx_gpu.js).
import { THREE, CAM_V, TAU, LEVELS, SURF, clamp, lerp, smooth } from './shared.js';
import { CATALOG } from './catalog.js';
import { model, solve, mountIn, toWorld } from './rig.js';
import * as G from './fx_gpu.js';

const { sin, cos, floor, hypot, abs, max, min, exp, sqrt, PI } = Math, S2 = Math.SQRT1_2, lin = G.lin;
// ---------- particle fields
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, AGE = 6, LIFE = 7, S0 = 8, S1 = 9, CR = 10, CG = 11, CB = 12, DEN = 13, KIND = 14, SEED = 15, GRAV = 16, DRAG = 17, TEMP = 18, COOL = 19, ROT = 20, SPIN = 21, BNC = 22, AX = 23, AY = 24, AZ = 25, WIND = 26, SWIRL = 27, ER0 = 28, PS = 30, PCAP = 6000;
const PUFF = 0, SPARK = 1, SPECK = 2, RIB = 3, MUZ = 4, STAR = 5, LICK = 6, AIRRING = 7, GLINT = 8;
const DUSTY = new Set([SURF.dirt, SURF.sand, SURF.snow, SURF.grass, SURF.rubble, SURF.rock]);
const ELECTRIC = new Set(['power', 'generator', 'substation', 'shieldgen', 'fieldpylon', 'reactor', 'comms', 'radar', 'spire', 'laser']);
const C = { own: new THREE.Color(.55, .78, 1), foe: new THREE.Color(1, .42, .14), fire: new THREE.Color(1, .46, .15), boom: new THREE.Color(1, .62, .3), arc: new THREE.Color(.55, .75, 1), flare: new THREE.Color(1, .82, .55), beam: new THREE.Color(1, .3, .1), pad: new THREE.Color(.5, 1, .75), search: new THREE.Color(.87, .92, 1) };
const PICK = { repair: [new THREE.Color(.3, 1, .55), 6], missiles: [new THREE.Color(1, .55, .2), 7], credits: [new THREE.Color(1, .75, .3), 8], module: [new THREE.Color(.4, .72, 1), 9] };

export function createFx(scene, R, models) {
  // ---------------------------------------------------------------- GPU side
  const tN = G.noiseTile(), U = G.fxUniforms(tN), sm = (vs, fs, opts = {}) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: fs, ...G.PREMULT, ...opts });
  const matS = sm(G.SPRITE_VS, G.SPRITE_FS), ABC = ['a', 'b', 'c'], ABCD = ['a', 'b', 'c', 'd'];
  const smoke = G.makeBatch(G.quadGeo(), 5600, ABC, matS, 8), hot = G.makeBatch(G.quadGeo(), 3600, ABC, matS, 12);
  const decal = G.makeBatch(G.gridGeo(8), 240, ABCD, sm(G.DECAL_VS, G.DECAL_FS), 2), marks = G.makeBatch(G.gridGeo(10), 420, ABCD, sm(G.MARK_VS, G.MARK_FS), 3);
  const hexB = G.makeBatch(G.hexSphere(8), 10, ABCD, sm(G.HEX_VS, G.HEX_FS, { side: THREE.DoubleSide }), 7), hexS = G.makeBatch(G.hexSphere(4), 2, ABCD, hexB.mesh.material, 7), shaft = G.makeBatch(G.shaftGeo(), 24, ABCD, sm(G.SHAFT_VS, G.SHAFT_FS), 6);
  const sky = new THREE.Mesh(G.skyGeo(620, 310), sm(G.SKY_VS, G.SKY_FS)); sky.frustumCulled = false; sky.renderOrder = 10; sky.visible = false; sky.matrixAutoUpdate = false;
  const debM = G.debrisMesh(320), items = G.itemMesh(96);
  const vp = new THREE.Vector4(), sync = (renderer, s, cam) => { renderer.getCurrentViewport(vp); U.uRes.value.set(vp.z, vp.w); const tx = (cam.top - cam.bottom) / vp.w, p = cam.position; U.uGrid.value.set(((Math.round(p.dot(R.right) / tx) % 4) + 4) % 4, ((Math.round(p.dot(R.up) / tx) % 4) + 4) % 4); };
  for (const m of [smoke.mesh, hot.mesh, decal.mesh, marks.mesh, hexB.mesh, hexS.mesh, shaft.mesh, sky]) { m.onBeforeRender = sync; scene.add(m); } scene.add(debM.mesh, items.mesh);
  R.hideInRefl.push(decal.mesh, marks.mesh, hexB.mesh, hexS.mesh, shaft.mesh, sky);

  // ---------------------------------------------------------------- state
  let L = null, terrain = null, T = 0, DT = .016, SIM = null, fx = 0, fy = 0, fz = 0, HW = 24, HH = 13, windX = .6, windZ = -.35, waterY = -999, def = LEVELS[0], seed = 88172645, shieldT = 9, shieldBr = 0, shX = 0, shY = 0, shZ = 1, evT = 0, evS = 1, lastHitT = -9;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }, rr = (a, b) => a + (b - a) * rnd(), rs = a => (rnd() * 2 - 1) * a, chance = p => rnd() < p;
  const O = {}, O2 = {}, DUST = [], hh = (a, b) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5453; return s - floor(s); };
  const ground = (x, z) => { const h = L ? L.h(x, z) : 0; return h < waterY ? waterY : h; }, isWater = (x, z) => waterY > -900 && L.h(x, z) < waterY;
  const surfAt = (x, z) => { const i = clamp(Math.round(x) + 140, 0, 280), j = clamp(Math.round(z) + 140, 0, 280); return L.surf ? L.surf[j * 281 + i] : 1; }, dustAt = (x, z) => DUST[surfAt(x, z)] || DUST[1];
  const CS = CAM_V.y, CC = hypot(CAM_V.x, CAM_V.z);
  /** is a sphere on screen? (r extra) */
  const sees = (x, y, z, r) => { const dx = x - fx, dz = z - fz; return abs((dx - dz) * S2) < HW + r && abs((y - fy) * CC - (dx + dz) * S2 * CS) < HH + r; };

  // ---------------------------------------------------------------- particles
  const P = new Float32Array((PCAP + 1) * PS); let pn = 0;
  function add(kind, x, y, z, vx, vy, vz, life, size) {
    const o = (pn < PCAP ? pn++ : PCAP) * PS; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = vx; P[o + 4] = vy; P[o + 5] = vz; P[o + AGE] = 0; P[o + LIFE] = life; P[o + S0] = P[o + S1] = size; P[o + CR] = P[o + CG] = P[o + CB] = 1; P[o + DEN] = 1; P[o + KIND] = kind; P[o + SEED] = rnd() * .98;
    P[o + GRAV] = 0; P[o + DRAG] = 0; P[o + TEMP] = -9; P[o + COOL] = 0; P[o + ROT] = rnd() * TAU; P[o + SPIN] = 0; P[o + BNC] = 0; P[o + AX] = P[o + AY] = P[o + AZ] = 0; P[o + WIND] = 0; P[o + SWIRL] = 0; P[o + ER0] = .4; return o;
  }
  const col = (o, r, g, b) => { P[o + CR] = r; P[o + CG] = g; P[o + CB] = b; return o; };
  /** a lump of smoke. alb = grey value, den = opacity; temp > 0: glows and cools down at `cool` per second */
  function puff(x, y, z, vx, vy, vz, life, s0, s1, alb, den, temp = -9, cool = 0) { const o = add(PUFF, x, y, z, vx, vy, vz, life, s0); P[o + S1] = s1; P[o + CR] = alb; P[o + CG] = alb * .97; P[o + CB] = alb * .94; P[o + DEN] = den; P[o + TEMP] = temp; P[o + COOL] = cool; P[o + DRAG] = 1.4; P[o + WIND] = 1; P[o + GRAV] = -.35; P[o + SPIN] = rs(.7); P[o + SWIRL] = .25; if (life > 2) P[o + ER0] = .45; return o; }
  function dust(x, y, z, vx, vy, vz, life, s0, s1, c, den) { const o = puff(x, y, z, vx, vy, vz, life, s0, s1, 0, den); col(o, c[0], c[1], c[2]); P[o + GRAV] = -.06; P[o + DRAG] = 2.6; return o; }
  function spark(x, y, z, vx, vy, vz, life, w, hotc = 1) { const o = add(SPARK, x, y, z, vx, vy, vz, life, w); P[o + GRAV] = 9; P[o + DRAG] = .5; P[o + BNC] = .4; if (hotc) col(o, 3.2, 1.5, .4); return o; }
  function speck(x, y, z, vx, vy, vz, life, s, c, k = 1) { const o = add(SPECK, x, y, z, vx, vy, vz, life, s); col(o, c[0] * k, c[1] * k, c[2] * k); P[o + GRAV] = 9; P[o + DRAG] = .4; P[o + BNC] = .25; return o; }
  function rib(x0, y0, z0, x1, y1, z1, life, w0, w1, c, a) { const o = add(RIB, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, life, w0); P[o + S1] = w1; col(o, c[0], c[1], c[2]); P[o + DEN] = a; P[o + AX] = (x1 - x0) * 1.12; P[o + AY] = (y1 - y0) * 1.12; P[o + AZ] = (z1 - z0) * 1.12; return o; }
  function muzzle(x, y, z, dx, dy, dz, len, w, c, e, life = .07) { const o = add(MUZ, x, y, z, e ? e.vx || 0 : 0, e ? e.vy || 0 : 0, e ? e.vz || 0 : 0, life, w); P[o + AX] = dx * len; P[o + AY] = dy * len; P[o + AZ] = dz * len; col(o, c.r, c.g, c.b); return o; }
  function star(x, y, z, size, life, c = C.boom, k = 2.4) { const o = add(STAR, x, y, z, 0, 0, 0, life, size); col(o, c.r * k, c.g * k, c.b * k); return o; }

  // ---------------------------------------------------------------- light: short flashes and everything that burns
  const FL = Array.from({ length: 28 }, () => ({ x: 0, y: 0, z: 0, color: null, i: 0, range: 1, t: 9, life: .1 })); let fln = 0;
  const flash = (x, y, z, color, i, range, life) => { let q = FL[fln++ % 28]; if (q.t < q.life && q.i > i * 2) q = FL[fln++ % 28]; q.x = x; q.y = y; q.z = z; q.color = color; q.i = i; q.range = range; q.t = 0; q.life = life; };
  const LP = Array.from({ length: 96 }, () => ({ x: 0, y: 0, z: 0, color: null, i: 0, range: 1, _q: 0 })), LS = []; let ln = 0;
  function light(x, y, z, color, i, range) { if (ln >= 96 || i < .2) return; const q = LP[ln++]; q.x = x; q.y = y; q.z = z; q.color = color; q.i = i; q.range = range; q._q = i / (6 + hypot(x - fx, z - fz)); R.rig.dyn.push(q); LS.push(q); }

  // ---------------------------------------------------------------- traces
  const DS = 16, DCAP = 236, D = new Float32Array(DCAP * DS), DT0 = new Float32Array(DCAP).fill(-1e6), DL = new Float32Array(DCAP); let dn = 0;
  /** type 0 scorch 1 crater 2 furrow 3 pock mark */
  function scar(type, x, z, hx, hz, turn, heat, op = 1, life = 150) { if (!L || isWater(x, z)) return; const i = dn++ % DCAP, o = i * DS, c = dustAt(x, z); D[o] = x; D[o + 1] = 0; D[o + 2] = z; D[o + 3] = turn; D[o + 4] = hx; D[o + 5] = hz; D[o + 6] = type; D[o + 8] = c[0] * .75; D[o + 9] = c[1] * .75; D[o + 10] = c[2] * .75; D[o + 11] = heat; D[o + 12] = op; D[o + 13] = rnd() * 9; DT0[i] = T; DL[i] = life; }
  const MS = 20, MCAP = 380, M = new Float32Array(MCAP * MS); let mn = 0; // x y z turn | r0 r1 type age | life rgb | a extra seed conform | vx vz aspect ease
  function mark(type, x, z, r0, r1, life, r, g, b, a, extra = .2, turn = 0) { const o = (mn++ % MCAP) * MS, w = isWater(x, z); M[o] = x; M[o + 1] = w ? waterY + .03 : .02; M[o + 2] = z; M[o + 3] = turn; M[o + 4] = r0; M[o + 5] = r1; M[o + 6] = type; M[o + 7] = 0; M[o + 8] = life; M[o + 9] = r; M[o + 10] = g; M[o + 11] = b; M[o + 12] = a; M[o + 13] = extra; M[o + 14] = rnd() * 7; M[o + 15] = w ? 0 : 1; M[o + 16] = M[o + 17] = 0; M[o + 18] = 1; M[o + 19] = 2; return o; }
  const putMark = (type, x, y, z, turn, hx, hz, p, r, g, b, a, extra, sd, conf) => { if (marks.n >= marks.cap) return; const d = marks.data, o = marks.n++ * 16; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = turn; d[o + 4] = hx; d[o + 5] = hz; d[o + 6] = type; d[o + 7] = p; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = extra; d[o + 13] = sd; d[o + 14] = conf; d[o + 15] = 0; };

  // ---------------------------------------------------------------- debris
  const DEB = Array.from({ length: 318 }, () => ({ on: false, v: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), ax: 0, ay: 1, az: 0, w: 0, s: 1, r: 1, g: 1, b: 1, heat: 0, t: 0, life: 20, rest: 0, smoke: 0 })); let debn = 0; const qa = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3();
  function debris(v, x, y, z, vx, vy, vz, s, c, heat = 0, smk = 0) { const d = DEB[debn++ % DEB.length]; d.on = true; d.v = v; d.x = x; d.y = y; d.z = z; d.vx = vx; d.vy = vy; d.vz = vz; d.q.set(rs(1), rs(1), rs(1), rs(1)).normalize(); const a = rs(1), b = rs(1), e = rs(1), l = hypot(a, b, e) || 1; d.ax = a / l; d.ay = b / l; d.az = e / l; d.w = rr(4, 14); d.s = s; const k = rr(.7, 1.2); d.r = c[0] * k; d.g = c[1] * k; d.b = c[2] * k; d.heat = heat; d.t = 0; d.life = rr(24, 50); d.rest = 0; d.smoke = smk; }
  const METAL = [lin(0x6a665c), lin(0x4a4c4a), lin(0x7a4632), lin(0x5c5f58)], CONC = [lin(0x8f8a80), lin(0x77736b), lin(0xa09a8c)];

  // ---------------------------------------------------------------- jobs: things that go on for a while
  const JOBS = Array.from({ length: 40 }, () => ({ k: '', t: 0, dur: 0, next: 0, x: 0, y: 0, z: 0, r: 1, h: 1, n: 0, e: null }));
  function job(k, x, y, z, r, h, dur, e = null, delay = 0) { let q = JOBS[0]; for (const j of JOBS) { if (!j.k) { q = j; break; } if (j.dur - j.t < q.dur - q.t) q = j; } q.k = k; q.t = -delay; q.dur = dur; q.next = 0; q.x = x; q.y = y; q.z = z; q.r = r; q.h = h; q.n = 0; q.e = e; }

  // ---------------------------------------------------------------- explosions
  const SIZE = [.62, 1.12, 1.95, 3.3], RREF = [1.1, 1.8, 3.2, 6];
  function fireball(x, y, z, s, n, burn, alb, den, life, up, flat) {
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, u = flat ? rnd() * .95 : rs(1), h = sqrt(max(0, 1 - u * u)), core = i < n * .35, k = s * 7 * (core ? rr(.12, .5) : rr(.5, 1.05)), o = puff(x, y, z, cos(a) * h * k, u * k * .85 + up * .6, sin(a) * h * k, life * rr(.55, 1.15), s * rr(.5, .72), s * rr(.95, 1.4), alb * rr(.75, 1.35), den, core ? rr(.95, 1.2) : rr(.6, 1), 0);
      P[o + DRAG] = 6.2; P[o + COOL] = 1.5 / (burn * (core ? rr(.95, 1.35) : rr(.6, 1.05))); P[o + GRAV] = -up * rr(.6, 1.3); P[o + ER0] = .3; P[o + SPIN] = rs(1.1); }
  }
  function splash(x, z, s) {
    const y = waterY, w = [.8, .88, .95], n = 9 + s * 13 | 0; if (y < -900) return;
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, q = rnd(), k = s * (.12 + q * q * 1.1), o = puff(x + cos(a) * s * .15, y + .05, z + sin(a) * s * .15, cos(a) * k, sqrt(s) * rr(3, 9.5) * (1.1 - q * .75), sin(a) * k, rr(.55, 1) * (.7 + .3 * s), s * rr(.16, .28), s * rr(.34, .66), .8, .85); col(o, w[0], w[1], w[2]); P[o + GRAV] = 8.5; P[o + DRAG] = .5; P[o + WIND] = 0; P[o + ER0] = .25; }
    for (let i = 0, m = 5 + s * 7 | 0; i < m; i++) { const q = i / m, o = puff(x + rs(s * .12), y + .05, z + rs(s * .12), rs(s * .22), sqrt(s) * (3.5 + 8.5 * q), rs(s * .22), rr(.8, 1.1) * (.7 + .3 * s), s * (.24 - .1 * q), s * rr(.3, .42), .85, .95); col(o, w[0], w[1], w[2]); P[o + GRAV] = 10; P[o + DRAG] = .35; P[o + WIND] = 0; P[o + ER0] = .15; }
    for (let i = 0; i < n * 2.4; i++) { const a = rnd() * TAU, k = s * rr(.6, 2.6); speck(x, y + .1, z, cos(a) * k, sqrt(s) * rr(2.5, 7), sin(a) * k, rr(.5, 1.1), chance(.3) ? .09 : .05, w, .8); }
    mark(2, x, z, s * .3, s * 2.5, .8 + s * .25, .8, .88, .92, .85, s * .3); mark(5, x, z, s * .7, s * 1.5, 2.2 + s * .8, .8, .88, .92, .9); terrain?.disturb?.(x, z, min(2.4, .8 + s * .7), s * 1.1);
  }
  function boom(x, y, z, r, kind, big, main = true) {
    if (!sees(x, y, z, 9)) { if (big > 0 && L && y - ground(x, z) < SIZE[big]) scar(big > 1 ? 1 : 0, x, z, SIZE[big] * 1.2, SIZE[big] * 1.2, rnd() * TAU, .6); return; }
    const s = SIZE[big] * (.65 + .35 * clamp((r || RREF[big]) / RREF[big], .55, 1.7)), g = ground(x, z), wet = isWater(x, z), low = y - g < s * .95, c = dustAt(x, z), fuel = kind === 'fuel', air = kind === 'air' || (kind === 'missile' && !low), stone = kind === 'structure';
    if (kind === 'flak') { star(x, y, z, 1.5, .07); fireball(x, y, z, .36, 7, .2, .035, .72, 1.5, .1, false); for (let i = 0; i < 6; i++) { const a = rnd() * TAU, u = rs(1), k = rr(4, 8); spark(x, y, z, cos(a) * k, u * k, sin(a) * k, rr(.15, .3), .06); } flash(x, y, z, C.boom, 14, 6, .12); return; }
    const ld = main ? (pn > PCAP * .8 ? .6 : 1) : clamp(1.25 - pn / PCAP * 1.5, .25, .8), cy = max(y, g + s * .3), burn = (fuel ? 1.05 : .74) * sqrt(s) * (air ? .9 : 1.1), alb = stone ? .13 : fuel ? .035 : .055;
    star(x, cy, z, s * 3.5, .06 + .02 * big); { const o = add(AIRRING, x, cy, z, 0, 0, 0, .2 + .06 * big, s * .8); P[o + S1] = s * (big > 1 ? 5 : 4.2); col(o, 1.7, 1.1, .6); if (low) P[o + S1] *= .8; }
    flash(x, cy + s * .4, z, C.boom, [34, 62, 110, 190][big], [7, 10, 15, 22][big], .22 + .14 * big); light(x, cy, z, C.boom, 60 * s, 9 + 4 * s);
    fireball(x, cy, z, s, max(5, [9, 15, 22, 30][big] * ld | 0), burn, alb, .8, (air ? 1.3 : 1.9) + big * .45, fuel ? 2.6 : low ? 1.1 : .45, low);
    if (fuel) { for (let i = 0; i < 8 + big * 7; i++) { const q = i / (8 + big * 7), o = puff(x + rs(s * .3), g + s * .3, z + rs(s * .3), rs(s * .5), s * (1.6 + 4.6 * q), rs(s * .5), 2 + rnd() * 1.6, s * rr(.4, .6), s * rr(.8, 1.2), .035, .85, rr(.7, 1), 1.2 / (burn * rr(.8, 1.5))); P[o + AGE] = -q * .22; P[o + DRAG] = 1.6; P[o + GRAV] = -1.2; } job('fuelfire', x, g, z, s, 1, 5 + big * 2); }
    for (let i = 0, n = [9, 16, 26, 42][big] * ld; i < n; i++) { const a = rnd() * TAU, u = low ? rnd() : rs(1), h = sqrt(1 - u * u), k = rr(5, 13) * (.75 + s * .22); spark(x, cy, z, cos(a) * h * k, u * k * .9 + (low ? 2 : 0), sin(a) * h * k, rr(.3, .9) * (.8 + big * .15), chance(.35) ? .09 : .055); }
    for (let i = 0, n = [3, 6, 10, 18][big] * ld; i < n; i++) { const a = rnd() * TAU, k = rr(.6, 2.4) * s, o = add(SPECK, x + rs(s * .4), cy + rnd() * s * .5, z + rs(s * .4), cos(a) * k, rr(1, 4), sin(a) * k, rr(1, 2.4), chance(.4) ? .08 : .045); col(o, 2.8, .95, .16); P[o + GRAV] = .5; P[o + DRAG] = 1.2; P[o + WIND] = 1; P[o + SWIRL] = 1.6; P[o + COOL] = 1; }
    if (low) {
      if (wet) splash(x, z, s * (kind === 'ship' ? 1 : .85)); else {
        scar(kind === 'bomb' || (big > 1 && !stone) ? 1 : 0, x, z, s * 1.25, s * 1.25, rnd() * TAU, 1); mark(0, x, z, s * .5, s * 3, .24 + .07 * big, 2.2, 1.35, .7, .8, .1 + s * .15);
        mark(1, x, z, s * .7, s * 2.7, .9 + big * .3, c[0], c[1], c[2], .5, s * .8);
        const n = [7, 13, 22, 34][big] * ld | 0; for (let i = 0; i < n; i++) { const a = i / n * TAU + rs(.3), k = s * rr(2.4, 6.4); dust(x + cos(a) * s * .5, g + .2, z + sin(a) * s * .5, cos(a) * k, rr(.1, .7), sin(a) * k, rr(.8, 1.7) + big * .35, s * rr(.12, .26), s * rr(.28, .62), c, .5); }
        if (kind === 'bomb' || kind === 'missile') for (let i = 0; i < 5 + big * 5; i++) { const a = rnd() * TAU, k = rr(.3, 1.6) * s; const o = dust(x, g + .1, z, cos(a) * k, rr(3.5, 7.5) * sqrt(s), sin(a) * k, rr(.7, 1.2), s * .16, s * rr(.3, .45), c, .85); P[o + GRAV] = 9; P[o + DRAG] = .6; P[o + ER0] = .2; }
        for (let i = 0; i < 8 + big * 8; i++) { const a = rnd() * TAU, k = rr(1, 4.5) * sqrt(s); speck(x, g + .15, z, cos(a) * k, rr(2.5, 7.5) * sqrt(s), sin(a) * k, rr(.6, 1.5), chance(.3) ? .12 : .065, c, .55); }
      }
      if (big > 0 && !wet) job('column', x, g + s * .2, z, s, stone ? .13 : .06, 3 + big * 2.6);
    }
    if (kind !== 'missile' || big > 0) { const n = (stone ? [4, 8, 16, 24] : [3, 6, 10, 18])[big] * ld; for (let i = 0; i < n; i++) { const a = rnd() * TAU, k = rr(1.5, 5.5) * (.8 + s * .2), rock = stone && chance(.62), dirt = kind === 'bomb'; debris(rock ? (chance(.55) ? 7 : 6) : dirt ? 6 : [0, 1, 2, 3, 4, 8, 0, 1][rnd() * 8 | 0], x + rs(s * .3), cy + rnd() * s * .3, z + rs(s * .3), cos(a) * k, rr(2.5, 8) * (.8 + s * .13), sin(a) * k, rr(.16, .34) * (.8 + s * .28) * (dirt ? .7 : 1), rock ? CONC[rnd() * 3 | 0] : dirt ? c : METAL[rnd() * 4 | 0], rock || dirt ? 0 : rr(.4, 1), !rock && !dirt && i < 2 + big * 2 ? 1 : 0); } }
    if (main && big >= 2 && kind !== 'bomb') { job('chain', x, max(g, y - s * .3), z, s * (kind === 'boss' ? 1.5 : 1), s * .9, kind === 'boss' ? 3.4 : 1.1 + big * .35, null, .16); if (low && !wet) job('skirt', x, g, z, s * 1.1, 1, .5, null, .12); }
    R.shake([.05, .11, .22, .4][big] * clamp(1.25 - hypot(x - fx, z - fz) / 24, 0, 1));
  }
  function runJobs(dt) {
    for (const j of JOBS) {
      if (!j.k) continue; j.t += dt; if (j.t < 0) continue; if (j.t > j.dur) { j.k = ''; j.e = null; continue; } const k = j.t / j.dur; if (!sees(j.x, j.y, j.z, j.r + 8)) continue;
      if (j.k === 'chain') { if (j.t >= j.next) { j.next = j.t + rr(.1, .3) * (1 + k); boom(j.x + rs(j.r), j.y + rnd() * j.h, j.z + rs(j.r), 1, 'air', chance(.35) ? 1 : 0, false); } }
      else if (j.k === 'column') { if (chance(dt * (13 - 7 * k))) { const o = puff(j.x + rs(j.r * .3), j.y, j.z + rs(j.r * .3), rs(.3), rr(2.2, 3.6) * (1 - k * .4), rs(.3), rr(2.6, 4.2), j.r * .34, j.r * rr(.65, 1.1), j.h * rr(.8, 1.4), .8 * (1 - k * .5), .6 - k * 1.3, .9); P[o + GRAV] = -1.9; P[o + ER0] = .5; } }
      else if (j.k === 'fuelfire') { const s = j.r * (1 - k * .65); flames(j.x, j.y, j.z, s * 1.15, 1 - k * .5, j.x, 7); if (chance(dt * 9)) puff(j.x + rs(s * .4), j.y + s, j.z + rs(s * .4), rs(.3), rr(2, 3.2), rs(.3), rr(2, 3.2), s * .4, s * rr(.8, 1.2), .03, .8, .55 - k * .4, .9); light(j.x, j.y + s * .8, j.z, C.fire, 34 * s * (1 - k) * (.85 + .15 * sin(T * 23 + j.x)), 8 + 3 * s); }
      else if (j.k === 'skirt') { for (let i = 0, n = (dt * 80 + rnd()) | 0; i < n; i++) { const a = rnd() * TAU, q = j.r * rr(3, 6), c = dustAt(j.x, j.z); dust(j.x + cos(a) * j.r * .7, j.y + .25, j.z + sin(a) * j.r * .7, cos(a) * q, rr(.1, .9), sin(a) * q, rr(1.4, 2.6), j.r * .18, j.r * rr(.32, .72), c, .55 * (1 - k * .5)); } }
      else if (j.k === 'arcs') { const n = 1 + (1 - k) * 2 | 0; for (let i = 0; i < n; i++) { const q = floor(T * 14) + i * 7.7 + j.x, a = hh(q, 1) * TAU, b = hh(q, 2) * TAU; if (hh(q, 3) > .75 - k * .4) continue; arc(j.x + cos(a) * j.r * .5, j.y + hh(q, 4) * j.h, j.z + sin(a) * j.r * .5, j.x + cos(b) * j.r, j.y + hh(q, 5) * j.h * .7, j.z + sin(b) * j.r, q, .045); } if (chance(dt * 9 * (1 - k))) { zap(j.x + rs(j.r * .5), j.y + rnd() * j.h, j.z + rs(j.r * .5), 5); } }
      else if (j.k === 'boss') { const e = j.e; if (j.t >= j.next && e) { j.next = j.t + rr(.16, .36); toWorld(e, rs(j.r), rs(j.h * .5) + (e.cat.air ? 0 : j.h * .5), rs(e.cat.d * .42), O); boom(O.x, O.y, O.z, 2, 'air', chance(.25) ? 2 : 1, false); } }
    }
  }
  const zap = (x, y, z, n = 4) => { for (let i = 0; i < n; i++) { const o = spark(x, y, z, rs(4), rr(.5, 4.5), rs(4), rr(.15, .45), .05, 0); col(o, 1.4, 2.2, 3.4); } flash(x, y, z, C.arc, 12, 5, .1); };

  // ---------------------------------------------------------------- writing sprites
  const QN = 5600, Q = new Float32Array(QN * 12), QL = new Int32Array(QN), BK = new Int32Array(1024); let qn = 0;
  function S(x, y, z, size, bx, by, bz, type, r, g, b, a) { if (qn >= QN) return; const o = qn * 12, k = clamp(floor(((x - fx) * CAM_V.x + (y - fy) * CAM_V.y + (z - fz) * CAM_V.z + 30) * 17), 0, 1023); QL[qn] = BK[k]; BK[k] = qn++; Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = size; Q[o + 4] = bx; Q[o + 5] = by; Q[o + 6] = bz; Q[o + 7] = type; Q[o + 8] = r; Q[o + 9] = g; Q[o + 10] = b; Q[o + 11] = a; }
  function H(x, y, z, size, bx, by, bz, type, r, g, b, a) { if (hot.n >= hot.cap) return; const d = hot.data, o = hot.n++ * 12; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = size; d[o + 4] = bx; d[o + 5] = by; d[o + 6] = bz; d[o + 7] = type; d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; }
  function flushSmoke() { const d = smoke.data; let n = 0; for (let k = 0; k < 1024; k++) for (let i = BK[k]; i >= 0; i = QL[i]) { const o = i * 12, p = n++ * 12; for (let j = 0; j < 12; j++) d[p + j] = Q[o + j]; } smoke.n = n; smoke.commit(); }
  /** tongues of flame standing at a place; k = strength 0..1 */
  function flames(x, y, z, s, k, sd, n) { for (let i = 0; i < n; i++) { const a = hh(sd, i) * TAU, q = sqrt(hh(sd, i + 9)) * s * .5, f = .78 + .3 * sin(T * (7 + 5 * hh(sd, i + 3)) + i * 2.1 + sd), hgt = s * (.9 + .9 * hh(sd, i + 5)) * f * (.45 + .55 * k) * (1.25 - q / s), w = s * (.42 + .3 * hh(sd, i + 7)); S(x + cos(a) * q + .06 * s * sin(T * 5 + i), y + hgt * .42, z + sin(a) * q, w, windX * hgt * .18 + .1 * hgt * sin(T * 4.3 + i * 1.7), hgt, windZ * hgt * .18, 6 + hh(sd, i + 11) * .98, 1, 1, 1, .4 + .6 * k); } }
  /** fire + smoke + light. heat 1 .. 0 */
  function fire(x, y, z, s, heat, sd, lit = 1, black = .05) {
    if (heat > .05) { flames(x, y, z, s, heat, sd, s > .9 ? 5 : s > .45 ? 4 : 3); if (lit) light(x, y + s * .9, z, C.fire, lit * 12 * s * heat * (.8 + .2 * sin(T * 19 + sd * 9) * sin(T * 7.3 + sd * 5)), 4 + 4 * s); }
    const rate = heat > .05 ? 5 + 2.5 * heat : 1.6; if (chance(DT * rate)) P[puff(x + rs(s * .3), y + s * (heat > .05 ? .7 : .1), z + rs(s * .3), rs(.2), rr(1.4, 2.2), rs(.2), rr(2.3, 3.8), s * .4, s * rr(.95, 1.7), heat > .05 ? black * rr(.8, 1.6) : .12, heat > .05 ? .7 : .4, heat > .3 ? .42 : -.5, 1.3) + GRAV] = heat > .05 ? -1.5 : -.8; 
    if (heat > .2 && chance(DT * 3 * s)) { const o = add(SPECK, x + rs(s * .3), y + s * .5, z + rs(s * .3), rs(.4), rr(1.2, 2.6), rs(.4), rr(.7, 1.7), .05); col(o, 2.8, .95, .16); P[o + GRAV] = -.3; P[o + DRAG] = .8; P[o + WIND] = 1; P[o + SWIRL] = 1.8; P[o + COOL] = 1; }
  }
  /** jagged electric discharge */
  function arc(x0, y0, z0, x1, y1, z1, sd, w = .06, k = 1) { const n = 5, l = hypot(x1 - x0, y1 - y0, z1 - z0) * .2; let px = x0, py = y0, pz = z0; for (let i = 1; i <= n; i++) { const f = i / n, q = i < n ? l : 0, nx = lerp(x0, x1, f) + (hh(sd, i) - .5) * q * 2, ny = lerp(y0, y1, f) + (hh(sd, i + 20) - .5) * q * 2, nz = lerp(z0, z1, f) + (hh(sd, i + 40) - .5) * q * 2; H((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2, w * 2.2, (nx - px) * 1.06, (ny - py) * 1.06, (nz - pz) * 1.06, 10.5, .7 * k, 1.25 * k, 2.6 * k, .95); px = nx; py = ny; pz = nz; } light((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, C.arc, 7 * k, 5); }
  const jet = (x, y, z, dx, dy, dz, len, w, c, k) => { S(x + dx * len * .5, y + dy * len * .5, z + dz * len * .5, w, dx * len, dy * len, dz * len, 8 + ((x * 3.1 + z) % 1 + 1) % 1 * .9, c.r, c.g, c.b, k); };

  function stepParticles(dt) {
    for (let i = 0; i < pn; i++) {
      let o = i * PS; const age = P[o + AGE] += dt, life = P[o + LIFE];
      if (age >= life) { pn--; if (i < pn) { P.copyWithin(o, pn * PS, pn * PS + PS); i--; } continue; } if (age < 0) continue;
      const kind = P[o + KIND], k = age / life; let vx = P[o + VX], vy = P[o + VY], vz = P[o + VZ]; const dr = P[o + DRAG], q = dr ? exp(-dr * dt) : 1, wk = P[o + WIND];
      vy -= P[o + GRAV] * dt; if (wk) { const wx = windX * wk, wz = windZ * wk, sw = P[o + SWIRL], sd = P[o + SEED] * 60; vx = wx + (vx - wx) * q; vz = wz + (vz - wz) * q; vy *= q; if (sw) { const f = sw * dt * 3; vx += sin(age * 3.1 + sd) * f; vz += cos(age * 2.6 + sd * 1.7) * f; vy += sin(age * 2.3 + sd * 2.3) * f * .5; } } else if (dr) { vx *= q; vy *= q; vz *= q; }
      P[o + VX] = vx; P[o + VY] = vy; P[o + VZ] = vz; const x = P[o] += vx * dt, z = P[o + Z] += vz * dt; let y = P[o + Y] += vy * dt; const bn = P[o + BNC];
      if (bn && vy < 0) { const g = L ? L.h(x, z) : 0; if (g < waterY ? y < waterY : y < g + .03) { if (g < waterY) { P[o + AGE] = life; continue; } y = P[o + Y] = g + .03; P[o + VY] = -vy * bn; P[o + VX] *= .55; P[o + VZ] *= .55; if (vy > -1) { P[o + VY] = 0; P[o + GRAV] = 0; P[o + DRAG] = 9; P[o + BNC] = 0; } } }
      if (!sees(x, y, z, 1.6)) continue; const size = P[o + S0], r = P[o + CR], g = P[o + CG], b = P[o + CB], sd = P[o + SEED];
      if (kind === PUFF) { const gr = 1 - (1 - k) * (1 - k), T1 = P[o + TEMP] - P[o + COOL] * age, e0 = P[o + ER0], er = k > e0 ? (k - e0) / (1 - e0) : 0; S(x, y, z, lerp(size, P[o + S1], gr), T1, er * er * .4 + er * .6, P[o + ROT] + P[o + SPIN] * age, 2 + sd, r, g, b, P[o + DEN] * (1 - er * .35)); }
      else if (kind === SPARK) { const v = hypot(vx, vy, vz), l = clamp(v * .045, .1, .75) / max(v, .01), f = 1 - k * k; H(x - vx * l * .5, y - vy * l * .5, z - vz * l * .5, size, vx * l, vy * l, vz * l, 1, r * f, g * f * (1 - k * .5), b * f * (1 - k * .7), .8 * f); }
      else if (kind === SPECK) { if (P[o + COOL] > 0) { const f = (1 - k) * (.7 + .3 * sin(age * 17 + sd * 40)); H(x, y, z, size, 0, 0, 0, 0, r * f, g * f * (1 - k * .5), b * f, .9); } else { const f = k > .7 ? (1 - k) / .3 : 1, li = SPL; H(x, y, z, size * (f > .5 ? 1 : .6), 0, 0, 0, 0, r * li[0], g * li[1], b * li[2], 1); } }
      else if (kind === RIB) { const f = (1 - k), li = SPL; S(x, y, z, lerp(size, P[o + S1], k), P[o + AX], P[o + AY], P[o + AZ], 5 + sd, r * li[0], g * li[1], b * li[2], P[o + DEN] * f); }
      else if (kind === MUZ) { const ax = P[o + AX], ay = P[o + AY], az = P[o + AZ]; H(x + ax * .5, y + ay * .5, z + az * .5, size, ax, ay, az, 11 + sd, r * 2.4, g * 2.4, b * 2.4, k); H(x, y, z, size * 1.5 * (1 - k * .5), 0, 0, 0, 14 + sd, r * 2.2, g * 2.2, b * 2.2, k); }
      else if (kind === STAR) H(x, y, z, size, 0, 0, 0, 14 + sd, r, g, b, k);
      else if (kind === AIRRING) S(x, y, z, lerp(size, P[o + S1], 1 - (1 - k) * (1 - k)), 0, 0, 0, 16 + sd, r, g, b, k);
      else if (kind === GLINT) H(x, y, z, size * (1 - k), 0, 0, 0, 3, r, g, b, .4);
    }
  }
  const SPL = [1, 1, 1]; // daylight on specks and vapour

  // ---------------------------------------------------------------- flying parts
  const PMAX = 60, KID = 12, PART = Array.from({ length: PMAX }, () => ({ on: false, kind: '', variant: 0, n: 0, names: new Array(KID).fill(''), W0: new Float32Array(KID * 12), c: new THREE.Vector3(), v: new THREE.Vector3(), w: new THREE.Vector3(), q: new THREE.Quaternion(), hx: 1, hy: 1, hz: 1, A: new Float32Array(9), r: 1, t: 0, rest: 0, sink: false, wet: false, burn: 0, ord: 0, e: { x: 0, y: 0, z: 0, yaw: 0, damage: .8, wreck: 0, heat: 1, seed: 0, fade: 1, power: 0, engine: 0, flash: 0, charge: 0 } })), PW = new Float32Array(12), RM = new Float32Array(9); let ord = 0;
  function throwPart(e, name) {
    const m = solve(model(e.kind, e.variant || 0), e, T), root = m.index[name]; if (root == null ) return; let q = PART[0]; for (const p of PART) { if (!p.on) { q = p; break; } if (p.ord < q.ord) q = p; }
    const p = m.parts[root], o = root * 12, W = m.W, v = p.pivot, lx = (p.lo[0] + p.hi[0]) / 2 - v[0], ly = (p.lo[1] + p.hi[1]) / 2 - v[1], lz = (p.lo[2] + p.hi[2]) / 2 - v[2]; if (!isFinite(lx)) return;
    q.on = true; q.kind = e.kind; q.variant = e.variant || 0; q.ord = ++ord; q.c.set(W[o] * lx + W[o + 1] * ly + W[o + 2] * lz + W[o + 3], W[o + 4] * lx + W[o + 5] * ly + W[o + 6] * lz + W[o + 7], W[o + 8] * lx + W[o + 9] * ly + W[o + 10] * lz + W[o + 11]); q.hx = (p.hi[0] - p.lo[0]) / 2; q.hy = (p.hi[1] - p.lo[1]) / 2; q.hz = (p.hi[2] - p.lo[2]) / 2; q.r = hypot(q.hx, q.hy, q.hz); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) q.A[i * 3 + j] = W[o + i * 4 + j];
    q.n = 0; for (let i = root; i < m.parts.length && q.n < KID; i++) { let a = i; while (a > root) a = m.parts[a].parent; if (a !== root || m.pose[i].hide || !m.parts[i].tris) continue; let gone = false; for (let b = i; b > root; b = m.parts[b].parent) if (e.off && e.off[m.parts[b].name]) gone = true; if (gone) continue; const k = q.n++ * 12; q.names[q.n - 1] = m.parts[i].name; for (let j = 0; j < 12; j++) q.W0[k + j] = W[i * 12 + j]; q.W0[k + 3] -= q.c.x; q.W0[k + 7] -= q.c.y; q.W0[k + 11] -= q.c.z; }
    const ox = q.c.x - e.x, oy = q.c.y - e.y, oz = q.c.z - e.z, l = hypot(ox, oz) || 1, heavy = clamp(q.r / 2.5, 0, 1), k = lerp(2.6, 1, heavy); q.v.set((e.vx || 0) * .75 + ox / l * rr(.6, 1.6) * k, (e.vy || 0) * .5 + rr(2.4, 5) * lerp(1, .5, heavy), (e.vz || 0) * .75 + oz / l * rr(.6, 1.6) * k); if (!e.cat?.air && !(e.cat || CATALOG[e.kind]).speed) { const C_ = CATALOG[e.kind], far = max(0, hypot(C_.w, C_.d) * .5 + q.r * .6 - (l > .05 ? l : 0)), a = l > .4 ? Math.atan2(oz, ox) : rnd() * TAU, v = min(7, far * .95); q.v.x = cos(a) * v; q.v.z = sin(a) * v; } q.w.set(rs(5), rs(3), rs(5)).multiplyScalar(lerp(1, .3, heavy)); q.q.identity(); q.t = 0; q.rest = 0; q.sink = false; q.wet = false; q.burn = rr(1.5, 4); q.e.seed = e.seed || 0; q.e.damage = max(.55, e.damage || 0) * .9; q.e.heat = 1; q.e.fade = 1; q.e.baseY = undefined;
    for (let i = 0; i < 9; i++) spark(q.c.x, q.c.y, q.c.z, q.v.x + rs(4), rr(1, 6), q.v.z + rs(4), rr(.25, .7), .06); star(q.c.x, q.c.y, q.c.z, .9 + q.r * .5, .07); for (let i = 0; i < 4; i++) puff(q.c.x, q.c.y, q.c.z, rs(1.5), rr(.2, 1.5), rs(1.5), rr(.6, 1.2), .2, .5 + q.r * .25, .07, .7, .8, 2.6);
  }
  function stepParts(dt) {
    for (const p of PART) {
      if (!p.on) continue; p.t += dt; const age = ord - p.ord; if (p.t > 140 || age > PMAX - 7) { p.e.fade -= dt * .6; if (p.e.fade <= 0) { p.on = false; continue; } } if (p.rest === 2) { if (p.burn > 0 && sees(p.c.x, p.c.y, p.c.z, 2)) { p.burn -= dt * .45; if (chance(dt * 2)) puff(p.c.x, p.c.y + .2, p.c.z, 0, rr(.6, 1.1), 0, rr(1, 1.8), .15, .3 + p.r * .3, .09, .5, .1, 1); } continue; }
      if (p.sink) { p.c.y -= dt * (.25 + p.t * .02); p.e.fade -= dt * .35; if (p.e.fade <= 0) p.on = false; continue; }
      p.v.y -= 9.5 * dt; p.v.multiplyScalar(exp(-.12 * dt)); p.c.addScaledVector(p.v, dt); const wl = p.w.length(); if (wl > 1e-3) { qa.setFromAxisAngle(va.copy(p.w).divideScalar(wl), wl * dt); p.q.premultiply(qa).normalize(); }
      mat3(p.q); const A = p.A, yx = RM[3] * A[0] + RM[4] * A[3] + RM[5] * A[6], yy = RM[3] * A[1] + RM[4] * A[4] + RM[5] * A[7], yz = RM[3] * A[2] + RM[4] * A[5] + RM[5] * A[8], sup = (abs(yx) * p.hx + abs(yy) * p.hy + abs(yz) * p.hz) * .9, h = L ? L.h(p.c.x, p.c.z) : 0;
      if (h < waterY && p.c.y < waterY + sup * .3) { splash(p.c.x, p.c.z, clamp(p.r * .8, .35, 1.6)); p.sink = true; continue; }
      if (p.c.y < h + sup) {
        const vy = p.v.y; p.c.y = h + sup; if (vy < -1.6) { const n = clamp(p.r * 4, 2, 9) | 0, c = dustAt(p.c.x, p.c.z); for (let i = 0; i < n; i++) dust(p.c.x + rs(p.hx), h + .1, p.c.z + rs(p.hz), rs(2.2), rr(.2, 1), rs(2.2), rr(.7, 1.4), .16 + p.r * .1, .35 + p.r * .25, c, .6); for (let i = 0; i < 5; i++) spark(p.c.x, h + .1, p.c.z, p.v.x * .5 + rs(3), rr(1, 4), p.v.z * .5 + rs(3), rr(.2, .5), .055); if (p.r > 1.6) R.shake(.05); }
        p.v.y = vy < -1.2 ? -vy * .3 : 0; p.v.x *= .62; p.v.z *= .62; p.w.multiplyScalar(.6);
        // the thinnest side turns down
        const t = p.hy <= p.hx && p.hy <= p.hz ? 1 : p.hx <= p.hz ? 0 : 2; va.set(RM[0] * A[t] + RM[1] * A[3 + t] + RM[2] * A[6 + t], RM[3] * A[t] + RM[4] * A[3 + t] + RM[5] * A[6 + t], RM[6] * A[t] + RM[7] * A[3 + t] + RM[8] * A[6 + t]); va.normalize(); const g = .7; vb.set(L.h(p.c.x - g, p.c.z) - L.h(p.c.x + g, p.c.z), 2 * g, L.h(p.c.x, p.c.z - g) - L.h(p.c.x, p.c.z + g)).normalize(); if (va.dot(vb) < 0) va.negate(); const al = va.dot(vb); va.cross(vb); p.w.addScaledVector(va, (3 + 8 * (1 - al)) * .5);
        if (al > .985 && p.v.lengthSq() < .5) { p.rest++; if (p.rest > 1) { p.rest = 2; p.w.set(0, 0, 0); p.v.set(0, 0, 0); if (p.r > .8) scar(0, p.c.x, p.c.z, p.r * .9, p.r * .9, rnd() * TAU, .2, .6); } } else if (p.t > 9) p.rest = 2;
      }
      if (p.v.lengthSq() > 3 && sees(p.c.x, p.c.y, p.c.z, 2) && chance(dt * 26)) puff(p.c.x, p.c.y, p.c.z, p.v.x * .15, p.v.y * .15, p.v.z * .15, rr(.7, 1.3), .18 + p.r * .08, .35 + p.r * .3, .07, .62, p.t < .8 ? .9 - p.t : -.3, 1.8);
    }
  }
  const mat3 = q => { const { x, y, z, w } = q; RM[0] = 1 - 2 * (y * y + z * z); RM[1] = 2 * (x * y - z * w); RM[2] = 2 * (x * z + y * w); RM[3] = 2 * (x * y + z * w); RM[4] = 1 - 2 * (x * x + z * z); RM[5] = 2 * (y * z - x * w); RM[6] = 2 * (x * z - y * w); RM[7] = 2 * (y * z + x * w); RM[8] = 1 - 2 * (x * x + y * y); };
  function drawParts() {
    for (const p of PART) { if (!p.on || !models.sees(p.c.x, p.c.y, p.c.z, p.r + .5, 3)) continue; mat3(p.q); const W = p.W0; p.e.x = p.c.x; p.e.y = p.c.y; p.e.z = p.c.z; p.e.heat = max(0, 1 - p.t / 6);
      for (let i = 0; i < p.n; i++) { const k = i * 12; for (let r = 0; r < 3; r++) { const a = RM[r * 3], b = RM[r * 3 + 1], c = RM[r * 3 + 2]; for (let j = 0; j < 4; j++) PW[r * 4 + j] = a * W[k + j] + b * W[k + 4 + j] + c * W[k + 8 + j]; } PW[3] += p.c.x; PW[7] += p.c.y; PW[11] += p.c.z; models.drawPart(p.kind, p.variant, p.names[i], PW, p.e); } }
  }
  function stepDebris(dt) {
    let n = 0; const Mx = debM.M, Cx = debM.C, V = debM.V;
    for (const d of DEB) {
      if (!d.on) continue; d.t += dt; if (d.t > d.life) { d.on = false; continue; }
      if (!d.rest) {
        d.vy -= 9.5 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; qa.setFromAxisAngle(va.set(d.ax, d.ay, d.az), d.w * dt); d.q.premultiply(qa).normalize(); const h = L ? L.h(d.x, d.z) : 0, lo = G.DEB_HALF[d.v] * d.s + .02;
        if (d.smoke && d.t < 1.6 && chance(dt * 34) && sees(d.x, d.y, d.z, 1)) puff(d.x, d.y, d.z, d.vx * .1, d.vy * .1, d.vz * .1, rr(.5, 1), .16, .42, .06, .7, .75 - d.t * .7, 2.4);
        if (h < waterY && d.y < waterY) { d.on = false; if (sees(d.x, d.y, d.z, 1)) { for (let i = 0; i < 4; i++) speck(d.x, waterY + .05, d.z, rs(1), rr(1.5, 3.4), rs(1), .5, .055, DUST[SURF.snow], .8); mark(2, d.x, d.z, .08, .7, .8, .8, .88, .92, .8, .16); } continue; }
        if (d.y < h + lo) { d.y = h + lo; if (d.vy < -1.4) { d.vy *= -.36; d.vx *= .6; d.vz *= .6; d.w *= .7; } else { d.rest = 1; d.w = 0; va.set(0, 1, 0).applyQuaternion(d.q); vb.set(0, va.y < 0 ? -1 : 1, 0); qa.setFromUnitVectors(va, vb); d.q.premultiply(qa); } }
      }
      const sink = d.t > d.life - 1.5 ? (d.t - d.life + 1.5) * .3 * d.s : 0; if (!sees(d.x, d.y, d.z, 1.5) || n >= debM.cap) continue; mat3(d.q); const o = n * 16, s = d.s; Mx[o] = RM[0] * s; Mx[o + 1] = RM[3] * s; Mx[o + 2] = RM[6] * s; Mx[o + 3] = 0; Mx[o + 4] = RM[1] * s; Mx[o + 5] = RM[4] * s; Mx[o + 6] = RM[7] * s; Mx[o + 7] = 0; Mx[o + 8] = RM[2] * s; Mx[o + 9] = RM[5] * s; Mx[o + 10] = RM[8] * s; Mx[o + 11] = 0; Mx[o + 12] = d.x; Mx[o + 13] = d.y - sink; Mx[o + 14] = d.z; Mx[o + 15] = 1; Cx[n * 3] = d.r; Cx[n * 3 + 1] = d.g; Cx[n * 3 + 2] = d.b; V[n * 2] = d.v; V[n * 2 + 1] = d.heat * max(0, 1 - d.t / 3.5); n++;
    } debM.n = n; debM.commit();
  }
  /** solid little model (missile, bomb, pickup): nose along d, rolled */
  function item(v, x, y, z, dx, dy, dz, roll, s, glow) { if (items.n >= items.cap) return; const n = items.n++, o = n * 16, A = items.M, l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; let ax = dz, az = -dx; const h = hypot(ax, az); if (h < 1e-3) { ax = 1; az = 0; } else { ax /= h; az /= h; } const ux = dy * az, uy = dz * ax - dx * az, uz = -dy * ax, c = cos(roll) * s, q = sin(roll) * s; A[o] = ax * c + ux * q; A[o + 1] = uy * q; A[o + 2] = az * c + uz * q; A[o + 3] = 0; A[o + 4] = ux * c - ax * q; A[o + 5] = uy * c; A[o + 6] = uz * c - az * q; A[o + 7] = 0; A[o + 8] = dx * s; A[o + 9] = dy * s; A[o + 10] = dz * s; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y; A[o + 14] = z; A[o + 15] = 1; items.C[n * 3] = items.C[n * 3 + 1] = items.C[n * 3 + 2] = 1; items.V[n * 2] = v; items.V[n * 2 + 1] = glow; }

  // ---------------------------------------------------------------- memory of moving things: last place of a trail (one small record per object, dropped when it is gone)
  const TR = new Map(); let sweep = 0;
  function trail(id, slot, x, y, z) { let q = TR.get(id); if (!q) { q = { t: T, p: new Float32Array(12), s: 0 }; TR.set(id, q); } if (T - q.t > .25) q.s = 0; q.t = T; const b = 1 << slot, o = slot * 3; if (!(q.s & b)) { q.s |= b; q.p[o] = x; q.p[o + 1] = y; q.p[o + 2] = z; } return q.p; }
  /** smoke along the way of a missile; keeps the same spacing at every speed */
  function smokeTrail(id, x, y, z, gap, fn) { const p = trail(id, 0, x, y, z); let dx = x - p[0], dy = y - p[1], dz = z - p[2], l = hypot(dx, dy, dz); if (l > 8) { p[0] = x; p[1] = y; p[2] = z; return; } while (l > gap) { const f = gap / l; p[0] += dx * f; p[1] += dy * f; p[2] += dz * f; dx = x - p[0]; dy = y - p[1]; dz = z - p[2]; l -= gap; fn(p[0], p[1], p[2]); } }
  function ribbon(id, slot, x, y, z, step, life, w0, w1, c, a) { const p = trail(id, slot, x, y, z), o = slot * 3, l = hypot(x - p[o], y - p[o + 1], z - p[o + 2]); if (l < step) return; if (l < 5 && a > 0) rib(p[o], p[o + 1], p[o + 2], x, y, z, life, w0, w1, c, a); p[o] = x; p[o + 1] = y; p[o + 2] = z; }
  const WHITE = [.62, .68, .74], SOOT = [.1, .095, .09], BLUE = [.32, .5, .75];

  // what a kind of model offers
  const INFO = new Map();
  function info(kind, variant = 0) { let a = INFO.get(kind); if (!a) { a = []; INFO.set(kind, a); } let i = a[variant]; if (i) return i; const m = model(kind, variant), c = CATALOG[kind], N = Object.keys(m.mounts), pick = re => N.filter(n => re.test(n)); i = a[variant] = { m, c, smoke: pick(/^smoke\d*$/), fire: pick(/^(fire|flame)\d*$/), tip: pick(/^tip\d*$/), arc: pick(/^arc\d*$/), beam: pick(/^beam\d*$/), ex: pick(/^ex([LRB]|\d+)?$/), wakeB: m.mounts.wakeB ? 'wakeB' : null, wakeS: m.mounts.wakeS ? 'wakeS' : m.mounts.wake ? 'wake' : null, r: hypot(c.w, c.h, c.d) / 2, comps: Object.keys(c.comps || {}), electric: ELECTRIC.has(kind) }; i.any = i.smoke.length + i.fire.length + i.tip.length + i.arc.length + i.beam.length > 0; return i; }

  // ---------------------------------------------------------------- the player's fighter
  function drawShip(s, sim, dt) {
    if (!s || !s.alive) return; const m = solve(model('fighter', 0), s, T), M_ = m.mounts, en = clamp(s.engine ?? 1, 0, 1.6), bo = s.boosting ? 1 : 0, fl = .9 + .1 * sin(T * 47), sp = hypot(s.vx || 0, s.vz || 0), id = s.id ?? 'ship';
    for (const n of ['exL', 'exR']) { if (M_[n]) mountIn(m, n, s, O); else toWorld(s, n === 'exL' ? .25 : -.25, 0, -1.22, O); const len = (.42 + en * .62 + bo * 1.15) * fl; if (!M_[n]) { O.dx = -sin(s.yaw); O.dy = 0; O.dz = -cos(s.yaw); } jet(O.x, O.y, O.z, O.dx, O.dy, O.dz, len, .2 + bo * .07, C.own, .5 + en * .3 + bo * .25); if (bo || en > 1.05) ribbon(id, n === 'exL' ? 0 : 1, O.x, O.y, O.z, .5, .38 + bo * .25, .1, .03, BLUE, .5); if (bo && chance(dt * 16)) { const o = add(SPARK, O.x, O.y, O.z, O.dx * 6 + (s.vx || 0) * .4 + rs(1), rs(1), O.dz * 6 + (s.vz || 0) * .4 + rs(1), rr(.12, .3), .05); col(o, 1.4, 2.2, 3.4); } }
    light(O.x, O.y, O.z, C.own, 5 + 5 * en + 9 * bo, 6);
    if (bo && M_.exB && s.up && s.up.boost !== 0) { mountIn(m, 'exB', s, O); jet(O.x, O.y, O.z, O.dx, O.dy, O.dz, 1.5 * fl, .26, C.own, 1.1); }
    // wing tips in hard turns
    const g = smooth(.45, .9, abs(s.bank || 0)) * smooth(4, 9, sp); for (let i = 0; i < 2; i++) { const n = i ? 'navR' : 'navL'; if (M_[n]) mountIn(m, n, s, O); else toWorld(s, i ? -1.03 : 1.03, .03, .1, O); ribbon(id, 2 + i, O.x, O.y, O.z, .4, .55, .07, .17, WHITE, max(g * .85, bo * .35)); }
    // side thrusters
    evT -= dt; if (evT > 0 || (s.evadeT || 0) > 0) { const n = evS > 0 ? 'thrL' : 'thrR'; if (M_[n]) mountIn(m, n, s, O); else { toWorld(s, evS * .46, 0, -.5, O); O.dx = cos(s.yaw) * evS; O.dy = 0; O.dz = -sin(s.yaw) * evS; } jet(O.x, O.y, O.z, O.dx, O.dy, O.dz, 1.5 * fl, .36, C.own, 1.1); H(O.x, O.y, O.z, .8, 0, 0, 0, 14.3, 1.2, 2, 3, .2); if (chance(dt * 60)) { const o = puff(O.x, O.y, O.z, O.dx * 5 + (s.vx || 0) * .5, O.dy * 5, O.dz * 5 + (s.vz || 0) * .5, rr(.25, .5), .16, .5, .55, .5); P[o + DRAG] = 5; } light(O.x, O.y, O.z, C.own, 10, 5); }
    // air blown at the ground
    const gy = ground(s.x, s.z), alt = s.y - gy, lowk = 1 - smooth(1, 3.6, alt), back = .9, bx = s.x - sin(s.yaw) * back, bz = s.z - cos(s.yaw) * back;
    if (lowk > .02) {
      if (isWater(bx, bz)) { const p = trail(id + 1e6, 0, bx, 0, bz), l = hypot(bx - p[0], bz - p[2]); terrain?.disturb?.(bx, bz, lowk * .6, 1);
        if (l > .42 || chance(dt * 5)) { p[0] = bx; p[2] = bz; for (const q of [-1, 1]) { const lx = cos(s.yaw) * q, lz = -sin(s.yaw) * q, o = mark(5, bx + lx * .4, bz + lz * .4, .14, .55, .95, .72, .82, .88, .62 * lowk, .2, s.yaw); M[o + 16] = lx * 1.5; M[o + 17] = lz * 1.5; M[o + 18] = 1.7; if (chance(lowk * .8)) { const w = dust(bx + lx * .45, waterY + .08, bz + lz * .45, lx * 2.2 + (s.vx || 0) * .25, rr(.7, 1.5), lz * 2.2 + (s.vz || 0) * .25, rr(.35, .65), .12, .42, DUST[SURF.snow], .5 * lowk); P[w + GRAV] = 3; } if (chance(lowk)) speck(bx + lx * .4, waterY + .1, bz + lz * .4, lx * rr(1, 3) + (s.vx || 0) * .3, rr(1.2, 3), lz * rr(1, 3) + (s.vz || 0) * .3, rr(.3, .6), .055, DUST[SURF.snow], .8); } } }
      else { const sf = surfAt(bx, bz), k = sf === SURF.snow || sf === SURF.sand ? 1 : DUSTY.has(sf) ? .8 : def.wet > .5 ? .15 : .35; if (chance(dt * 58 * lowk * k)) { const a = rnd() * TAU, v = rr(1.6, 3.4) * (1 + sp * .05), c = dustAt(bx, bz); dust(bx + cos(a) * .55, gy + .12, bz + sin(a) * .55, cos(a) * v + (s.vx || 0) * .1, rr(.15, .7), sin(a) * v + (s.vz || 0) * .1, rr(.6, 1.2), .14, rr(.35, .75), c, .6 * lowk + .15); if (chance(.7)) speck(bx + cos(a) * .4, gy + .1, bz + sin(a) * .4, cos(a) * v * 1.4, rr(.8, 2.4), sin(a) * v * 1.4, rr(.3, .7), .05, c, .7); } }
    }
    // damage
    const d = s.damage ?? (s.maxHp ? 1 - s.hp / s.maxHp : 0); if (d > .4) { if (M_.smoke) mountIn(m, 'smoke', s, O); else toWorld(s, .2, .14, -.6, O); const k = (d - .4) / .6; smokeTrail(id + 2e6, O.x, O.y, O.z, lerp(.34, .2, k), (x, y, z) => { puff(x, y, z, rs(.2), .3, rs(.2), rr(.5, 1.2), .16, .34 + .4 * k * rnd(), d > .7 ? .05 : .16, .45 + .25 * k, d > .75 ? .75 : -1, 3); }); if (d > .75) { flames(O.x, O.y, O.z, .3, .8, 3.3, 2); if (chance(dt * 7)) spark(O.x, O.y, O.z, (s.vx || 0) * .4 + rs(2), rr(0, 2), (s.vz || 0) * .4 + rs(2), rr(.2, .5), .05); } if (d > .72 && hh(floor(T * 11), 3) > .72) { const q = floor(T * 22); toWorld(s, hh(q, 1) * 1.6 - .8, .12, hh(q, 2) * 1.6 - .8, O); toWorld(s, hh(q, 3) * 1.6 - .8, .15, hh(q, 4) * 1.6 - .8, O2); arc(O.x, O.y, O.z, O2.x, O2.y, O2.z, q, .045, .8); } }
    if (s.overheat && chance(dt * 14)) { const n = chance(.5) ? 'gunL_m' : 'gunR_m'; if (M_[n]) { mountIn(m, n, s, O); puff(O.x, O.y, O.z, (s.vx || 0) * .3, .8, (s.vz || 0) * .3, .5, .06, .26, .6, .5); } }
    // shield
    shieldT += dt; if (shieldBr > 0) shieldBr += dt * 1.6; if (shieldBr > 1) shieldBr = 0; if ((shieldT < 1.1 || shieldBr > 0) && hexS.n < hexS.cap) putHex(hexS, s.x, s.y + .05, s.z, 1.5, 1, shieldBr, shieldT, 1, s.x + shX, s.y + shY, s.z + shZ, .35, .85, 1.7);
    // where a bomb would land
    const q = s.reticle; if (q && q.ok && (sim.phase === 'play' || !sim.phase)) { const w = isWater(q.x, q.z); putMark(3, q.x, w ? waterY + .04 : .03, q.z, 0, 1.55, 1.55, T * .5, 1.9, 1.35, .7, .95, .72, 1, w ? 0 : 1); }
  }
  const putHex = (B, x, y, z, r, k, br, hitT, kind, hx, hy, hz, cr, cg, cb) => { const d = B.data, o = B.n++ * 16; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = r; d[o + 4] = k; d[o + 5] = br; d[o + 6] = hitT; d[o + 7] = kind; d[o + 8] = hx; d[o + 9] = hy; d[o + 10] = hz; d[o + 11] = 0; d[o + 12] = cr; d[o + 13] = cg; d[o + 14] = cb; d[o + 15] = 0; };

  // ---------------------------------------------------------------- enemies and buildings
  /** searchlight: soft cone, light on the ground */
  function searchBeam(x, y, z, dx, dy, dz, k) {
    let l = 1.5; for (; l < 27; l += 1.1) { const px = x + dx * l, pz = z + dz * l; if (y + dy * l < ground(px, pz)) break; } const n = def.night; if (n < .1) k *= .25; if (shaft.n < shaft.cap) { const d = shaft.data, o = shaft.n++ * 16; d[o] = x + dx * .25; d[o + 1] = y + dy * .25; d[o + 2] = z + dz * .25; d[o + 3] = l + .4; d[o + 4] = dx; d[o + 5] = dy; d[o + 6] = dz; d[o + 7] = 0; d[o + 8] = .62; d[o + 9] = .7; d[o + 10] = .82; d[o + 11] = k * (.08 + .12 * n); d[o + 12] = .26; d[o + 13] = .26 + l * .13; d[o + 14] = 0; d[o + 15] = 0; }
    if (l < 26.9) { const gx = x + dx * l, gz = z + dz * l, w = isWater(gx, gz), h = hypot(dx, dz) || .01, r = .26 + l * .13; putMark(6, gx, w ? waterY + .02 : .02, gz, Math.atan2(dx, dz), r * 1.15, r * 1.15 / max(.3, abs(dy)), 0, .7, .78, .9, k * (.12 + .2 * n), 0, 0, w ? 0 : 1); }
    H(x + dx * .2, y + dy * .2, z + dz * .2, .55, 0, 0, 0, 3, 2.6, 2.8, 3, .5); const q = BP[bpn++ % BP.length]; q.x = x; q.y = y; q.z = z; q.dx = dx; q.dy = dy; q.dz = dz; q.color = C.search; q.i = 60 * k; q.angle = .15; R.rig.beams.push(q);
  }
  const BP = Array.from({ length: 24 }, () => ({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, color: null, i: 60, angle: .15, _p: 0 })); let bpn = 0;
  function wreckFire(e, I) {
    const c = I.c, heat = e.heat ?? 0, unit = c.group === 'GROUND' || c.air, big = c.w * c.d, sd = (e.seed || 0) * 13 + e.id * .77; if (e.gone || c.flat && !unit) return; if (c.hp && c.hp < 4 && !c.volatile || c.group === 'NATURE') { if (heat > .5 && chance(DT * 2)) puff(e.x, e.y + .2, e.z, 0, .8, 0, 1.4, .15, .5, .1, .5); return; }
    const n = unit ? 1 : big > 60 ? 4 : big > 22 ? 3 : big > 9 ? 2 : 1, hgt = c.air ? .1 : unit ? c.h * .5 : c.group === 'NAVAL' ? c.h * .22 : c.h * c.wreckH * .5, s0 = clamp(.5 + sqrt(big) * .2, .6, 2);
    if (heat <= .05 && sd % 1 > .7) return; for (let i = 0; i < n; i++) { const a = n > 1 ? hh(sd, i) - .5 : 0, b = n > 1 ? hh(sd, i + 5) - .5 : 0; toWorld(e, a * c.w * .7, hgt, b * c.d * .75, O); const k = clamp(heat * 1.5 - i * .22, 0, 1); if (k <= 0 && i) continue; if (O.y < waterY - .1) { if (chance(DT * 2)) puff(O.x, waterY + .1, O.z, 0, .8, 0, 1.5, .2, .6, .5, .4); continue; } fire(O.x, O.y, O.z, s0 * (1 - i * .15) * (.55 + .45 * k), k, sd + i, i < 2 ? 1 : 0, c.volatile ? .03 : .05); }
  }
  function damageFx(e, I, m) {
    const d = e.damage || 0; if (d < .45) return; const c = I.c, r = clamp(I.r * .22, .22, .8), flying = c.air && hypot(e.vx || 0, e.vz || 0) > 1, n = min(2, max(1, I.smoke.length)), k = (d - .45) / .55; m = m || solve(I.m, e, T);
    for (let i = 0; i < n; i++) { if (I.smoke.length) mountIn(m, I.smoke[i], e, O); else { O.x = e.x; O.y = e.y + (c.air ? .2 : c.h * .8); O.z = e.z; } const hotp = d > .75; if (flying) smokeTrail(e.id * 4 + i + .25, O.x, O.y, O.z, lerp(.9, .42, k), (x, y, z) => puff(x, y, z, 0, .3, 0, rr(.7, 1.3), r * .6, r * rr(1.5, 2.2), .06, .5 + .2 * k, hotp ? .7 : -1, 2.6)); else if (chance(DT * (2 + 3 * k))) puff(O.x + rs(r * .3), O.y, O.z + rs(r * .3), 0, rr(.8, 1.5), 0, rr(1.2, 2.2), r * .5, r * rr(1.4, 2.3), .07, .5 + .15 * k, hotp ? .5 : -1, 1.8); if (hotp) { flames(O.x, O.y, O.z, r * .95, k, e.id + i, 3); if (!i) light(O.x, O.y + .3, O.z, C.fire, 8 * r + 2, 5); } }
    if (chance(DT * 1.6 * k)) { toWorld(e, rs(c.w * .4), c.air ? .15 : c.h * .7, rs(c.d * .4), O); for (let i = 0; i < 6; i++) spark(O.x, O.y, O.z, rs(2.5), rr(1, 4), rs(2.5), rr(.2, .5), .055); }
    if (I.electric && chance(DT * 2 * k)) { toWorld(e, rs(c.w * .4), c.h * rr(.5, .9), rs(c.d * .4), O); zap(O.x, O.y, O.z, 5); }
  }
  function compFx(e, I) { for (const n of I.comps) { const q = e.comps && e.comps[n]; if (!q || !(q.dead || q.hp <= 0)) continue; const p = I.c.comps[n].p, r = I.c.comps[n].r; toWorld(e, p[0], p[1], p[2], O); if (!sees(O.x, O.y, O.z, 3)) continue; fire(O.x, O.y - r * .15, O.z, clamp(r * .5, .35, .9), .75, e.id + p[0] + p[2], .7); } }
  function drawUnit(e, dt) {
    const I = info(e.kind, e.variant || 0), c = I.c; if (!sees(e.x, e.y + (c.air ? 0 : c.h / 2), e.z, I.r + 2.5)) return; const sp = hypot(e.vx || 0, e.vz || 0) || abs(e.speed || 0);
    if (e.wreck > 0 && !e.falling) { if (c.boss && c.air && !e.alive && e.y - ground(e.x, e.z) > c.h) fallTrail(e, I); else wreckFire(e, I); return; } if (e.falling) { fallTrail(e, I); return; }
    const need = I.ex.length || I.beam.length || I.smoke.length && c.group === 'NAVAL' || (e.damage || 0) > .45; const m = need ? solve(I.m, e, T) : null;
    if (I.ex.length && (c.air || c.hover || e.kind === 'hovercraft')) { const en = clamp(e.engine ?? 1, 0, 1.5), cl = c.friendly ? C.own : C.foe, big = clamp(c.w * .055 + .09, .13, .75); if (en > .05) for (let i = 0; i < I.ex.length; i++) { mountIn(m, I.ex[i], e, O); const len = big * (2.1 + 2.6 * en) * (.9 + .1 * sin(T * 41 + i + e.id)); jet(O.x, O.y, O.z, O.dx, O.dy, O.dz, len, big, cl, .3 + .45 * en); if (i < 4 && sp > 3) ribbon(e.id + .5, i, O.x + O.dx * len * .4, O.y, O.z + O.dz * len * .4, .45, .42, big * .5, big * .28, SOOT, .4); if (i < 2 && (i === 0 || c.boss)) light(O.x, O.y, O.z, cl, (3 + 22 * big) * en, 3.5 + 6 * big); } }
    if (I.beam.length && (e.power ?? 1) > .05) for (const n of I.beam) { mountIn(m, n, e, O); searchBeam(O.x, O.y, O.z, O.dx, O.dy, O.dz, e.power ?? 1); }
    if (c.group === 'NAVAL') { if (sp > .15) wake(e, I, m || solve(I.m, e, T), sp); if (I.smoke.length && (e.damage || 0) <= .45 && chance(dt * 2.4)) { mountIn(m, I.smoke[rnd() * I.smoke.length | 0], e, O); puff(O.x, O.y, O.z, O.dx * .4, rr(.6, 1.1), O.dz * .4, rr(1, 1.9), .12 + I.r * .02, .3 + I.r * .06, .16, .4); } }
    else if (!c.air && sp > .3 && DUSTY.has(surfAt(e.x, e.z)) && !isWater(e.x, e.z) && def.wet < .7 && chance(dt * (2.5 + sp * 3))) { toWorld(e, rs(c.w * .45), .1, -c.d * .45, O); dust(O.x, O.y, O.z, rs(.5), rr(.2, .7), rs(.5), rr(.8, 1.5), .14, .3 + c.w * .28, dustAt(e.x, e.z), .5); }
    if (e.damage > .45) damageFx(e, I, m); if (I.comps.length) compFx(e, I);
  }
  function fallTrail(e, I) { const r = clamp(I.r * .3, .3, 1.5); smokeTrail(e.id * 4 + .75, e.x, e.y, e.z, r * .55, (x, y, z) => { puff(x + rs(r * .25), y, z + rs(r * .25), rs(.4), .5, rs(.4), rr(1.1, 2.2), r * .45, r * rr(1.1, 1.9), .045, .8, rr(.45, .95), 1.9); if (chance(.3)) spark(x, y, z, rs(3), rs(2), rs(3), rr(.3, .6), .06); }); flames(e.x, e.y, e.z, r * 1.1, 1, e.id, 4); light(e.x, e.y, e.z, C.fire, 14 * r + 6, 6 + 3 * r); if (I.c.boss && chance(DT * 3.5)) { toWorld(e, rs(I.c.w * .4), rs(.5), rs(I.c.d * .4), O); boom(O.x, O.y, O.z, 1, 'air', chance(.4) ? 1 : 0, false); } }
  function wake(e, I, m, sp) {
    const w = I.c.w, k = clamp(sp / 3, .25, 1); if (I.wakeS) mountIn(m, I.wakeS, e, O); else toWorld(e, 0, 0, -I.c.d * .48, O); const p = trail(e.id + .125, 0, O.x, 0, O.z), l = hypot(O.x - p[0], O.z - p[2]); if (l < .4 + w * .06) return; p[0] = O.x; p[2] = O.z; const lx = cos(e.yaw), lz = -sin(e.yaw); let o = mark(5, O.x, O.z, w * .3, w * .62, 1.6 + w * .5, .72, .82, .88, .55 + .35 * k, .2, e.yaw); M[o + 18] = 1.4; terrain?.wake?.(O.x, O.z, sin(e.yaw), cos(e.yaw), k * clamp(.5 + w * .3, .5, 2));
    if (I.wakeB) mountIn(m, I.wakeB, e, O); else toWorld(e, 0, 0, I.c.d * .47, O); for (const q of [-1, 1]) { o = mark(5, O.x + lx * q * w * .2, O.z + lz * q * w * .2, .16 + w * .04, .4 + w * .12, 1.1 + w * .35, .78, .87, .92, .5 + .45 * k, .2, e.yaw + q * .35); M[o + 16] = lx * q * (.5 + sp * .3); M[o + 17] = lz * q * (.5 + sp * .3); M[o + 18] = 2.3; if (chance(k * .6)) { const d = dust(O.x + lx * q * w * .18, waterY + .1, O.z + lz * q * w * .18, lx * q * (.8 + sp * .3) + (e.vx || 0) * .4, rr(.6, 1.2) * (.7 + k), lz * q * (.8 + sp * .3) + (e.vz || 0) * .4, rr(.35, .6), .1, .28 + w * .05, DUST[SURF.snow], .6); P[d + GRAV] = 3; } }
  }
  function drawStruct(e, dt) {
    const I = info(e.kind, e.variant || 0), c = I.c; if (!sees(e.x, e.y + c.h / 2, e.z, I.r + 2)) return; if (e.wreck > 0) { wreckFire(e, I); return; } const pw = e.power ?? 1, search = e.kind === 'searchlight' && !I.beam.length, dmg = (e.damage || 0) > .45 && c.hp > 0; if (!I.any && !dmg && !search) return; const m = solve(I.m, e, T);
    if (pw > .1) {
      for (let i = 0; i < I.smoke.length; i++) if (!dmg && chance(dt * 2.6 * pw)) { mountIn(m, I.smoke[i], e, O); const s = clamp(c.w * .045, .16, .5), big = e.kind === 'coolingtower' ? 2.6 : 1, o = puff(O.x, O.y, O.z, O.dx * .6, rr(.9, 1.5) + O.dy * .3, O.dz * .6, rr(1.8, 3), s * big, s * rr(2.2, 3.4) * big, big > 1 || c.group !== 'IND' ? .5 : .24, .36); P[o + SWIRL] = .4; }
      for (const n of I.fire) { mountIn(m, n, e, O); fire(O.x, O.y, O.z, .65, .8 * pw, e.id + O.x, 1.2, .08); }
      if (I.tip.length && c.machine) for (const n of I.tip) { const q = floor(T * .7 + e.id * .37), on = hh(q, e.id) > .45; if (!on) continue; mountIn(m, n, e, O); const f = hh(floor(T * 24), e.id); H(O.x, O.y, O.z, .3 + .5 * f, 0, 0, 0, 14 + f * .9, 1.6, 2.2, 3.2, .2); light(O.x, O.y, O.z, C.arc, 5 + 9 * f, 5); if (chance(dt * 34)) spark(O.x, O.y, O.z, rs(1.6), rr(-.5, 1.6), rs(1.6), rr(.25, .6), .05); }
      for (let i = 0; i < I.arc.length; i++) { const q = floor(T * 16) + i * 31 + e.id; if (hh(floor(T * 2.3) + i, e.id) < .5) continue; mountIn(m, I.arc[i], e, O); if (I.arc.length > 1 && i === 0) { mountIn(m, I.arc[1], e, O2); if (hypot(O.x - O2.x, O.y - O2.y, O.z - O2.z) < 4) { arc(O.x, O.y, O.z, O2.x, O2.y, O2.z, q, .06); continue; } } arc(O.x, O.y, O.z, O.x + O.dx * .8 + (hh(q, 6) - .5) * 1.2, O.y + O.dy * .8 + (hh(q, 7) - .6), O.z + O.dz * .8 + (hh(q, 8) - .5) * 1.2, q, .055); }
      for (const n of I.beam) { mountIn(m, n, e, O); searchBeam(O.x, O.y, O.z, O.dx, O.dy, O.dz, pw); }
      if (search) { const a = (e.yaw || 0) + (e.aim ?? sin(T * .4 + e.id) * 1.2), p = -.32; toWorld(e, 0, 3.2, 0, O); searchBeam(O.x, O.y, O.z, sin(a) * cos(p), sin(p), cos(a) * cos(p), pw); }
    }
    if (dmg) damageFx(e, I, m);
  }

  // ---------------------------------------------------------------- weapons in flight
  const SHOT = { gun: [12, .95, .3, 2.6, .5, .1], shell: [12, 1.05, .44, 2.7, .6, .12], heavy: [12, 1.6, .56, 2.8, .52, .1], bolt: [12, 1.5, .34, 2.8, .3, .16], flak: [9, 0, .42, 2.5, .62, .14], cannon: [12, .95, .3, 2.6, .5, .1] };
  function drawShots(sim) {
    let near = 0; for (const s of sim.shots || []) {
      if (!sees(s.x, s.y, s.z, 1.5)) continue; const v = hypot(s.vx, s.vy, s.vz) || 1, dx = s.vx / v, dy = s.vy / v, dz = s.vz / v;
      if (s.who === 'player') { const l = 1.2; H(s.x - dx * l * .5, s.y - dy * l * .5, s.z - dz * l * .5, s.kind === 'heavy' ? .22 : .17, dx * l, dy * l, dz * l, 15, 1, 1, 1, 1); if (near++ % 5 === 0) light(s.x, s.y, s.z, C.own, 4, 4); }
      else { const q = SHOT[s.kind] || SHOT.gun, l = q[1]; if (q[0] === 9) H(s.x, s.y, s.z, q[2] * (.95 + .1 * sin(T * 30 + s.x)), 0, 0, 0, 9, q[3], q[4], q[5], 1); else H(s.x - dx * (l * .5 - q[2] * .5), s.y - dy * (l * .5 - q[2] * .5), s.z - dz * (l * .5 - q[2] * .5), q[2], dx * l, dy * l, dz * l, q[0], q[3], q[4], q[5], 1); if (near++ % 3 === 0 || s.kind === 'heavy') light(s.x, s.y, s.z, C.foe, s.kind === 'heavy' ? 11 : 5, 4.5); if (s.kind === 'heavy' && chance(DT * 22)) spark(s.x, s.y, s.z, rs(1), rs(1), rs(1), .3, .05); }
    }
    for (const m of sim.missiles || []) {
      if (m.dead) continue; if (!sees(m.x, m.y, m.z, 4)) continue; const v = hypot(m.vx, m.vy, m.vz) || 1, dx = m.vx / v, dy = m.vy / v, dz = m.vz / v, own = m.who === 'player', sw = m.kind === 'swarm', tor = m.kind === 'torpedo', len = own ? .82 : tor ? 1.35 : sw ? .52 : 1, c = own ? C.own : C.foe, wetT = tor && isWater(m.x, m.z) && m.y < waterY + .4;
      item(G.ITEM[own ? 'player' : m.kind] ?? 1, m.x, m.y, m.z, dx, dy, dz, (m.age || 0) * (own ? 5 : 2.5), 1.2, .35); const bx = m.x - dx * len * .5, by = m.y - dy * len * .5, bz = m.z - dz * len * .5;
      if (wetT) { smokeTrail(1e7 + m.id, bx, waterY, bz, .4, (x, y, z) => { const o = mark(5, x, z, .2, .5, 1.6, .75, .85, .9, .9, .2, Math.atan2(dx, dz)); M[o + 18] = 1.3; }); light(m.x, m.y + .3, m.z, c, 5, 4); H(m.x, waterY + .15, m.z, .34, 0, 0, 0, 9, 2.6, .5, .12, 1); continue; }
      const fl = .8 + .35 * hh(floor(T * 50), m.id); jet(bx, by, bz, -dx, -dy, -dz, (sw ? .55 : .95) * fl, sw ? .15 : .22, c, .95); H(bx - dx * .1, by - dy * .1, bz - dz * .1, sw ? .28 : .42, 0, 0, 0, 3, c.r * 2.6 + .6, c.g * 2.6 + .6, c.b * 2.6 + .5, .4); if (!own) H(m.x + dx * len * .3, m.y + dy * len * .3, m.z + dz * len * .3, sw ? .2 : .26, 0, 0, 0, 9, 2.7, .42, .1, 1); light(bx, by, bz, c, sw ? 7 : 14, 6);
      const g = own ? .5 : .34; smokeTrail(1e7 + m.id, bx - dx * .3, by - dy * .3, bz - dz * .3, sw ? .17 : .16, (x, y, z) => { const o = puff(x, y, z, rs(.22), rs(.2), rs(.22), rr(.8, 1.6) * (sw ? .7 : 1), sw ? .17 : .22, sw ? .34 : rr(.4, .66), g, .58, .7, 9); if (!own) col(o, .3, .27, .245); P[o + SWIRL] = .7; P[o + GRAV] = -.08; P[o + ER0] = .1; });
    }
    for (const b of sim.bombs || []) { if (!sees(b.x, b.y, b.z, 1)) continue; item(G.ITEM.bomb, b.x, b.y, b.z, b.vx, b.vy, b.vz, T * 2, 1.25, .5 + .5 * step(sin(T * 24))); H(b.x, b.y + .12, b.z, .2, 0, 0, 0, 3, 3, 1.4, .4, .3); }
    for (const d of sim.decoys || []) { if (!sees(d.x, d.y, d.z, 3)) continue; const f = .8 + .35 * hh(floor(T * 40), d.id), k = clamp((d.t ?? 1) * 1.6 + .25, .3, 1); H(d.x, d.y, d.z, 1.5 * f * k, 0, 0, 0, 14 + hh(floor(T * 26), d.id) * .98, 3, 2.1, 1.1, .1); H(d.x, d.y, d.z, .22, 0, 0, 0, 0, 3.6, 3.5, 3.1, 1); light(d.x, d.y, d.z, C.flare, 26 * f * k, 9); smokeTrail(2e7 + d.id, d.x, d.y, d.z, .16, (x, y, z) => { const o = puff(x, y, z, rs(.3), .2, rs(.3), rr(.8, 1.5), .13, rr(.32, .55), .62, .55, .8, 7); P[o + ER0] = .2; }); if (chance(DT * 26)) { const o = spark(d.x, d.y, d.z, rs(2.4), rs(2.4), rs(2.4), rr(.15, .4), .05); col(o, 3.3, 2.5, 1.3); } }
    for (const b of sim.beams || []) {
      const dx = b.x1 - b.x0, dy = b.y1 - b.y0, dz = b.z1 - b.z0, l = hypot(dx, dy, dz) || 1, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, mz = (b.z0 + b.z1) / 2, heavy = b.kind === 'heavy', ch = b.charge ?? 1; if (!sees(mx, my, mz, l * .5)) continue;
      if (!b.on) { const blink = ch > .75 ? .6 + .4 * step(sin(T * 44)) : 1; H(mx, my, mz, heavy ? .09 : .06, dx, dy, dz, 13, 2.6, .42, .12, (.3 + .7 * ch) * blink); H(b.x0, b.y0, b.z0, (heavy ? 1.1 : .6) * (.25 + .75 * ch), 0, 0, 0, 14 + hh(floor(T * 22), b.id) * .98, 2.8, .7, .2, .35 - .3 * ch); light(b.x0, b.y0, b.z0, C.beam, (heavy ? 18 : 8) * ch, 5); if (chance(DT * 24 * ch)) { const a = rnd() * TAU, u = rs(1), r = heavy ? 1.1 : .6, o = add(GLINT, b.x0 + cos(a) * r, b.y0 + u * r, b.z0 + sin(a) * r, -cos(a) * r * 3.6, -u * r * 3.6, -sin(a) * r * 3.6, .26, .16); col(o, 3, .9, .25); } }
      else { const w = (b.w ? clamp(b.w * 2, .22, 1.2) : heavy ? .62 : .3) * (.92 + .12 * sin(T * 61)); H(mx, my, mz, w, dx, dy, dz, 10 + hh(b.id, 1) * .9, 2.9, .5, .12, 1); H(b.x0, b.y0, b.z0, w * 3.4, 0, 0, 0, 14 + hh(floor(T * 30), 1) * .98, 2.8, .7, .2, .05); H(b.x1, b.y1, b.z1, w * 4.6 * (.85 + .3 * hh(floor(T * 30), 5)), 0, 0, 0, 14 + hh(floor(T * 30), 2) * .98, 3, 1, .3, .05); light(b.x1 - dx / l * .4, b.y1 - dy / l * .4 + .2, b.z1 - dz / l * .4, C.beam, heavy ? 60 : 26, heavy ? 12 : 8); light(b.x0, b.y0, b.z0, C.beam, heavy ? 34 : 14, 7); for (let f = .25; f < .9; f += .25) light(b.x0 + dx * f, b.y0 + dy * f, b.z0 + dz * f, C.beam, heavy ? 22 : 8, 6); if (chance(DT * 60)) spark(b.x1, b.y1, b.z1, -dx / l * 3 + rs(4), rr(1, 6), -dz / l * 3 + rs(4), rr(.2, .5), .065); if (chance(DT * 22)) puff(b.x1, b.y1 + .1, b.z1, rs(.6), rr(.8, 1.7), rs(.6), rr(.7, 1.3), .2, w * 1.7, .1, .6, .6, 2.4); if (chance(DT * 9) && b.y1 - ground(b.x1, b.z1) < .5) scar(3, b.x1, b.z1, w * 1.1, w * 1.1, rnd() * 6, 1, .9, 40); }
    }
  }
  const step = v => v > 0 ? 1 : 0;

  // ---------------------------------------------------------------- places: shields, pickups, landing zone
  const FS = new Map();
  function drawFields(sim, dt) {
    for (const f of sim.fields || []) { let q = FS.get(f.id); if (!q) { q = { k: f.k, br: 0 }; FS.set(f.id, q); } if (q.k > .02 && f.k <= .02) { q.br = .001; for (let i = 0; i < 22; i++) { const a = rnd() * TAU, u = rnd(), h = sqrt(1 - u * u); if (sees(f.x + cos(a) * h * f.r, f.y + u * f.r, f.z + sin(a) * h * f.r, 1)) zap(f.x + cos(a) * h * f.r, f.y + u * f.r, f.z + sin(a) * h * f.r, 4); } } if (f.k > .02) q.br = 0; q.k = f.k; if (q.br > 0) { q.br += dt * .62; if (q.br > 1) q.br = 0; else if (hexB.n < hexB.cap && sees(f.x, f.y, f.z, f.r + 1)) putHex(hexB, f.x, f.y, f.z, f.r, 1, q.br, 9, 0, f.x, f.y + 1, f.z, .3, .75, 1.6); continue; }
      if (f.k <= .02 || hexB.n >= hexB.cap || !sees(f.x, f.y, f.z, f.r)) continue; putHex(hexB, f.x, f.y, f.z, f.r, .35 + .65 * f.k, 0, f.hitT ?? 9, 0, f.hx ?? f.x, f.hy ?? f.y + 1, f.hz ?? f.z, .3, .75, 1.6); if ((f.hitT ?? 9) < .3) light(f.hx, f.hy, f.hz, C.arc, 16 * (1 - f.hitT / .3), 6); }
  }
  function drawPlaces(sim) {
    for (const p of sim.pickups || []) { if (!sees(p.x, p.y, p.z, 3)) continue; const [c, v] = PICK[p.kind] || PICK.credits, a = T * 1.3 + p.id, g = ground(p.x, p.z), y = p.y + .1 * sin(T * 2.4 + p.id), w = isWater(p.x, p.z), my = w ? waterY + .03 : .03; item(v, p.x, y, p.z, sin(a), 0, cos(a), 0, 1.15, .75 + .25 * sin(T * 5)); light(p.x, y + .5, p.z, c, 4.5, 3.6); const ph = (T * .75 + p.id * .31) % 1; putMark(8, p.x, my, p.z, 0, 1.15, 1.15, ph, c.r * 2, c.g * 2, c.b * 2, .9, 0, 0, w ? 0 : 1); putMark(8, p.x, my, p.z, 0, .62, .62, .95, c.r * 1.8, c.g * 1.8, c.b * 1.8, 9, 0, 0, w ? 0 : 1); if (shaft.n < shaft.cap) { const d = shaft.data, o = shaft.n++ * 16; d[o] = p.x; d[o + 1] = g; d[o + 2] = p.z; d[o + 3] = 3.4; d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = 0; d[o + 8] = c.r; d[o + 9] = c.g; d[o + 10] = c.b; d[o + 11] = .42; d[o + 12] = .5; d[o + 13] = .42; d[o + 14] = 1; } if (sin(T * 6 + p.id) > .55) H(p.x, y + .52, p.z, .42, 0, 0, 0, 3, c.r * 3, c.g * 3, c.b * 3, .3); }
    const X_ = sim.extraction || L && L.extraction; if (X_ && (sim.phase === 'extract' || sim.phase === 'exit') && sees(X_.x, X_.y ?? ground(X_.x, X_.z), X_.z, 9)) {
      const c = C.pad, g = X_.y ?? ground(X_.x, X_.z), w = isWater(X_.x, X_.z) || X_.y != null, r = X_.r ? clamp(X_.r, 2.5, 5) : 3.4; putMark(4, X_.x, w ? g + .06 : .04, X_.z, PI / 4, r, r, T * .5, .75, 1.7, 1.2, .95, 0, 0, w ? 0 : 1); for (let i = 0; i < 2; i++) putMark(8, X_.x, w ? g + .05 : .04, X_.z, 0, r * 1.5, r * 1.5, (T * .35 + i * .5) % 1, .7, 1.7, 1.15, .7, 0, 0, w ? 0 : 1);
      if (shaft.n < shaft.cap) { const d = shaft.data, o = shaft.n++ * 16; d[o] = X_.x; d[o + 1] = g; d[o + 2] = X_.z; d[o + 3] = 13; d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = 0; d[o + 8] = .45; d[o + 9] = 1; d[o + 10] = .7; d[o + 11] = .3; d[o + 12] = r * .92; d[o + 13] = r * .86; d[o + 14] = 1; }
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, on = (floor(T * 6) % 8) === i || (floor(T * 6) + 4) % 8 === i, x = X_.x + cos(a) * r, z = X_.z + sin(a) * r, y = (w ? g : ground(x, z)) + .15; H(x, y, z, on ? .8 : .24, 0, 0, 0, 3, 1.4, 3.2, 2.2, .4); if (on) light(x, y + .4, z, c, 11, 5); } light(X_.x, g + 2, X_.z, c, 14, 8);
    }
  }

  // ---------------------------------------------------------------- events
  function hit(ev) {
    const { x, y, z } = ev, nx = ev.nx || 0, ny = ev.ny ?? 1, nz = ev.nz || 0, m = ev.mat, big = ev.kind === 'heavy' || ev.kind === 'shell' ? 1.7 : 1; if (!sees(x, y, z, 1)) return;
    if (m === 'shield') { lastHitT = T; const s = SIM && SIM.ship; if (s) { shX = x - s.x; shY = y - s.y; shZ = z - s.z; shieldT = 0; } zap(x, y, z, 4); return; }
    if (m === 'field') { for (let i = 0; i < 4; i++) { const o = spark(x, y, z, nx * 3 + rs(3), ny * 3 + rs(3), nz * 3 + rs(3), rr(.12, .3), .05, 0); col(o, 1, 2.1, 3.3); } star(x, y, z, .8, .06, C.arc, 2.6); return; }
    if (m === 'water') { for (let i = 0; i < 5; i++) speck(x, waterY + .05, z, rs(.8), rr(1.6, 3.8) * big, rs(.8), .5, .06, DUST[SURF.snow], .85); const o = dust(x, waterY + .05, z, 0, 2.4 * big, 0, .4, .1, .3 * big, DUST[SURF.snow], .8); P[o + GRAV] = 7; mark(2, x, z, .06, .55 * big, .6, .8, .88, .92, .9, .16); terrain?.disturb?.(x, z, .5, .35); return; }
    if (m === 'metal' || m === 'concrete' || !m) { const n = m === 'concrete' ? 3 : 6; for (let i = 0; i < n * big; i++) spark(x, y, z, nx * 3.5 + rs(3.2), ny * 3.5 + rr(-1, 3), nz * 3.5 + rs(3.2), rr(.14, .4), .055); star(x, y, z, .62 * big, .055, ev.who === 'player' ? C.flare : C.boom); if (m === 'concrete') { for (let i = 0; i < 2; i++) dust(x, y, z, nx * 1.6 + rs(.6), ny + rr(0, .7), nz * 1.6 + rs(.6), rr(.4, .8), .1, .34 * big, DUST[SURF.concrete], .6); for (let i = 0; i < 3; i++) speck(x, y, z, nx * 2.4 + rs(1.5), rr(1, 3), nz * 2.4 + rs(1.5), .6, .06, DUST[SURF.concrete], .6); } else if (chance(.5)) puff(x, y, z, nx + rs(.3), .6, nz + rs(.3), .45, .08, .28, .12, .5); flash(x + nx * .2, y + ny * .2, z + nz * .2, C.boom, 5, 3.5, .06); return; }
    const c = m === 'snow' ? DUST[SURF.snow] : dustAt(x, z), g = y; for (let i = 0; i < 3 * big; i++) { const o = dust(x + rs(.08), g + .05, z + rs(.08), nx * 1.2 + rs(.7), rr(1.2, 2.8) * big, nz * 1.2 + rs(.7), rr(.4, .8), .1, rr(.26, .42) * big, c, .75); P[o + GRAV] = 3.5; } for (let i = 0; i < 4; i++) speck(x, g + .05, z, rs(1.6), rr(1.4, 3.6), rs(1.6), .6, chance(.4) ? .085 : .05, c, .55); if (m === 'rock') for (let i = 0; i < 3; i++) spark(x, y, z, nx * 2 + rs(3), rr(1, 3), nz * 2 + rs(3), .25, .05); if (big > 1 || chance(.4)) scar(3, x, z, .2 * big, .2 * big, rnd() * 6, .3, .7, 40); if (big > 1) { star(x, y + .1, z, 1.1, .06); fireball(x, y + .1, z, .26, 4, .22, .08, .6, .9, .6, true); flash(x, y + .4, z, C.boom, 14, 6, .12); }
  }
  function collapse(e) { // a building comes down
    const c = CATALOG[e.kind], big = c.w * c.d, r = sqrt(big) * .5; if (!sees(e.x, e.y, e.z, r + 6)) return; const cl = [.3, .28, .25], n = clamp(big * .8, 6, 40) | 0, g = ground(e.x, e.z), wet = isWater(e.x, e.z);
    for (let i = 0; i < n; i++) { toWorld(e, rs(c.w * .5), c.h * rnd() * .8, rs(c.d * .5), O); const a = Math.atan2(O.z - e.z, O.x - e.x), k = rr(.8, 2.6); const o = dust(O.x, O.y, O.z, cos(a) * k, rs(.6), sin(a) * k, rr(1.8, 3.4), r * .2 + .15, r * rr(.3, .62) + .3, cl, .6); P[o + AGE] = -rnd() * .5; }
    for (let i = 0; i < min(26, n * .6); i++) { toWorld(e, rs(c.w * .5), c.h * rr(.3, .9), rs(c.d * .5), O); debris(chance(.6) ? (chance(.5) ? 7 : 6) : [0, 2, 4, 3][rnd() * 4 | 0], O.x, O.y, O.z, rs(2.6), rr(0, 4), rs(2.6), rr(.22, .5) * clamp(.7 + r * .14, .7, 1.4), chance(.6) ? CONC[rnd() * 3 | 0] : METAL[rnd() * 4 | 0], chance(.3) ? .8 : 0); }
    if (big > 5 && !wet) { scar(0, e.x, e.z, c.w * .72, c.d * .72, e.yaw || 0, .7, .9); job('skirt', e.x, g, e.z, clamp(r * .8, .8, 3.2), 1, .7, null, .3); } if (big > 14) job('chain', e.x, e.y, e.z, r, c.h * .5, 1.7, null, .25); if (ELECTRIC.has(e.kind)) job('arcs', e.x, e.y + .2, e.z, r + .5, c.h * .6, 4);
  }
  function onEvent(ev, sim) {
    if (sim) SIM = sim; const { type, x, y, z } = ev;
    switch (type) {
      case 'shot': { if (!sees(x, y, z, 2)) return; const own = ev.who === 'player', big = ev.kind === 'heavy' ? 2 : ev.kind === 'shell' ? 1.7 : ev.kind === 'flak' ? 1.35 : 1, c = own ? C.own : C.foe; muzzle(x, y, z, ev.dx || 0, ev.dy || 0, ev.dz || 0, (own ? .55 : .9) * big, (own ? .26 : .42) * big, c, ev.e, own ? .045 : .07); flash(x + (ev.dx || 0) * .3, y + .1, z + (ev.dz || 0) * .3, c, own ? 7 : 9 * big, own ? 5 : 4 + 2 * big, .06); if (big > 1.5) for (let i = 0; i < 5; i++) puff(x, y, z, (ev.dx || 0) * rr(.6, 3.4) + rs(.6), (ev.dy || 0) * 2 + .4, (ev.dz || 0) * rr(.6, 3.4) + rs(.6), rr(.5, 1), .15, .5 * big * .6, .28, .5, .3, 5); return; }
      case 'hit': return hit(ev);
      case 'launch': { const m = ev.m || ev, v = hypot(m.vx || 0, m.vy || 0, m.vz || 0) || 1; if (!sees(m.x, m.y, m.z, 2)) return; for (let i = 0; i < 7; i++) puff(m.x, m.y, m.z, -(m.vx || 0) / v * rr(1, 4) + rs(.7), -(m.vy || 0) / v * rr(1, 3) + rs(.5), -(m.vz || 0) / v * rr(1, 4) + rs(.7), rr(.6, 1.2), .16, rr(.4, .7), .45, .55, i < 3 ? .9 : -1, 5); star(m.x, m.y, m.z, 1.1, .07, ev.who === 'player' ? C.own : C.foe); flash(m.x, m.y, m.z, ev.who === 'player' ? C.own : C.foe, 16, 6, .16); return; }
      case 'explosion': return boom(x, y, z, ev.r, ev.kind, clamp(ev.big | 0, 0, 3));
      case 'splash': return void (sees(x, y, z, 2) && splash(x, z, clamp(ev.r || .6, .25, 4)));
      case 'partOff': return throwPart(ev.e, ev.name);
      case 'die': { const e = ev.e; if (e && ELECTRIC.has(e.kind)) job('arcs', e.x, e.y + .2, e.z, 1.2, 1.4, 2.6); return; }
      case 'structDown': return collapse(ev.s || ev.e);
      case 'compDown': { const e = ev.e, c = CATALOG[e.kind], q = c.comps && c.comps[ev.name]; if (!q) return; toWorld(e, q.p[0], q.p[1], q.p[2], O); const { x: a, y: b, z: d } = O; for (let i = 0; i < 14; i++) spark(a, b, d, rs(6), rr(1, 8), rs(6), rr(.3, .9), .07); for (let i = 0; i < 6; i++) debris([0, 1, 2, 3, 4, 8][i], a, b, d, rs(4) + (e.vx || 0) * .5, rr(3, 7), rs(4) + (e.vz || 0) * .5, rr(.2, .42), METAL[i % 4], 1, i < 3 ? 1 : 0); job('arcs', a, b - .3, d, q.r, q.r, 2.2); return; }
      case 'crash': { const e = ev.e, c = e ? CATALOG[e.kind] : null, r = c ? clamp(hypot(c.w, c.d) * .3, .5, 3) : .8, px = ev.x ?? e.x, pz = ev.z ?? e.z; if (!sees(px, y ?? e.y, pz, r + 2)) return; if (ev.water || isWater(px, pz)) return splash(px, pz, r * 1.3); const v = e ? hypot(e.vx || 0, e.vz || 0) : 0, a = e && v > .5 ? Math.atan2(e.vx, e.vz) : rnd() * 6, cl = dustAt(px, pz), g = ground(px, pz); scar(2, px + sin(a) * r * 1.2, pz + cos(a) * r * 1.2, r * .6, r * 2.2, a, 1); for (let i = 0; i < 12 + r * 5; i++) dust(px + rs(r * .5), g + .15, pz + rs(r * .5), sin(a) * rr(0, 5) + rs(2.5), rr(.8, 4.5), cos(a) * rr(0, 5) + rs(2.5), rr(1, 2.2), .25 * r + .1, rr(.6, 1) * r, cl, .7); for (let i = 0; i < 16; i++) speck(px, g + .1, pz, sin(a) * rr(0, 5) + rs(3), rr(2, 7), cos(a) * rr(0, 5) + rs(3), rr(.6, 1.3), chance(.4) ? .11 : .06, cl, .55); mark(1, px, pz, r * .6, r * 2.8, 1.2, cl[0], cl[1], cl[2], .8, r * .8); R.shake(min(.3, .06 + r * .07)); return; }
      case 'bossDown': { const e = ev.e; if (e) { e.cat = e.cat || CATALOG[e.kind]; job('boss', e.x, e.y, e.z, e.cat.w * .35, e.cat.h, 3.6, e); } return; }
      case 'hurt': { const s = sim && sim.ship; if (!s) return; if (ev.shield) { if (T - lastHitT > .05) { const a = rnd() * TAU; shX = x != null && x !== s.x ? x - s.x : cos(a); shY = y != null && y !== s.y ? y - s.y : .5; shZ = z != null && z !== s.z ? z - s.z : sin(a); shieldT = 0; } } else { for (let i = 0; i < 8; i++) spark(s.x + rs(.4), s.y, s.z + rs(.4), (s.vx || 0) * .5 + rs(4), rr(-1, 4), (s.vz || 0) * .5 + rs(4), rr(.2, .5), .06); puff(s.x + rs(.4), s.y + .1, s.z + rs(.4), (s.vx || 0) * .4, .5, (s.vz || 0) * .4, .8, .15, .6, .07, .65, .7, 3); flash(s.x, s.y + .4, s.z, C.boom, 14, 6, .1); } return; }
      case 'shieldDown': { const s = sim && sim.ship; shieldBr = .001; if (s) zap(s.x, s.y + .3, s.z, 14); return; }
      case 'scrape': { const s = sim && sim.ship, px = x ?? s.x, py = y ?? s.y, pz = z ?? s.z; for (let i = 0; i < 9; i++) spark(px + rs(.2), py, pz + rs(.2), (s ? s.vx || 0 : 0) * .5 + rs(3), rr(.5, 4), (s ? s.vz || 0 : 0) * .5 + rs(3), rr(.2, .6), .06); flash(px, py + .2, pz, C.boom, 9, 4, .08); return; }
      case 'evade': { evT = .2; const s = sim && sim.ship; evS = ev.side ? -Math.sign(ev.side) : s && s.vx != null ? (s.vx * cos(s.yaw) - s.vz * sin(s.yaw) > 0 ? -1 : 1) : 1; return; }
      case 'boost': { const s = sim && sim.ship; if (s && ev.on !== false && ev.on !== 0) { const dx = -sin(s.yaw), dz = -cos(s.yaw), o = add(AIRRING, s.x + dx * 1.4, s.y, s.z + dz * 1.4, 0, 0, 0, .28, .3); P[o + S1] = 2.3; col(o, .7, 1.3, 2.4); flash(s.x + dx * 1.5, s.y, s.z + dz * 1.5, C.own, 24, 8, .2); } return; }
      case 'pickup': { const c = (PICK[ev.kind] || PICK.credits)[0]; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, o = add(GLINT, x, y, z, cos(a) * 3, rr(.5, 3), sin(a) * 3, rr(.4, .8), .22); col(o, c.r * 3, c.g * 3, c.b * 3); P[o + DRAG] = 3; } const o = add(AIRRING, x, y, z, 0, 0, 0, .35, .4); P[o + S1] = 2.6; col(o, c.r * 2, c.g * 2, c.b * 2); flash(x, y, z, c, 16, 7, .25); return; }
      case 'resupply': { const s = sim && sim.ship; if (s) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, o = add(GLINT, s.x + cos(a) * 1.3, s.y - .8, s.z + sin(a) * 1.3, 0, rr(1, 2.6), 0, rr(.5, .9), .2); col(o, 1, 3, 1.8); } return; }
      case 'upgrade': { const o = add(AIRRING, x, y, z, 0, 0, 0, .6, .5); P[o + S1] = 4.2; col(o, 2.4, 1.7, .7); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, q = add(GLINT, x + cos(a), y, z + sin(a), cos(a) * 2, rr(1, 4), sin(a) * 2, rr(.6, 1.1), .26); col(q, 3, 2.1, .8); P[q + DRAG] = 2; } flash(x, y + .5, z, C.boom, 22, 9, .4); return; }
      case 'extractOpen': { for (let k = 0; k < 3; k++) { const o = add(AIRRING, x, y + .4 + k * .7, z, 0, 0, 0, .7 + k * .2, .6); P[o + S1] = 7 + k * 1.5; col(o, .6, 2, 1.5); } flash(x, y + 2, z, C.own, 30, 14, .7); return; }
      case 'extracted': { const s = sim && sim.ship; if (s) { const o = add(AIRRING, s.x, s.y, s.z, 0, 0, 0, .7, .6); P[o + S1] = 6; col(o, .7, 1.9, 2.2); flash(s.x, s.y + 1, s.z, C.own, 26, 12, .5); } return; }
      case 'bossPhase': { const e = ev.e, r = e && CATALOG[e.kind] ? CATALOG[e.kind].w * .5 : 3; for (let k = 0; k < 2; k++) { const o = add(AIRRING, x, y + .6, z, 0, 0, 0, .55 + k * .25, r); P[o + S1] = r * 2.4 + k * 3; col(o, 2.6, .8, .3); } zap(x, y + 1, z, 22); flash(x, y + 2, z, C.boom, 40, 16, .45); return; }
      case 'effect': { if (ev.kind !== 'field' || ev.on || x == null) return; for (let k = 0; k < 3; k++) { const o = add(AIRRING, x, y + k * 1.2, z, 0, 0, 0, .5 + k * .15, 2); P[o + S1] = 9; col(o, .7, 1.5, 2.6); } zap(x, y + 1.5, z, 26); flash(x, y + 2, z, C.own, 40, 16, .5); return; }
      case 'drop': { for (let i = 0; i < 4; i++) puff(x + rs(.15), y, z + rs(.15), 0, -.8, 0, .5, .08, .35, .5, .52, .56, .35, 1); return; }
      case 'flare': return void flash(x, y, z, C.flare, 24, 9, .2);
      case 'dead': { const s = sim && sim.ship; if (s) for (let i = 0; i < 10; i++) debris([8, 0, 1, 2, 8, 4][i % 6], s.x, s.y, s.z, (s.vx || 0) * .5 + rs(4), rr(2, 7), (s.vz || 0) * .5 + rs(4), rr(.25, .5), [.5, .53, .56], .8, i < 5 ? 1 : 0); return; }
      case 'levelStart': case 'newRun': return clear();
    }
  }

  // ---------------------------------------------------------------- frame
  const KINDS = { desert: 1, snow: 2, flood: 3, city: 4, sea: 5, port: 6, terminus: 7 }, WINDS = { desert: [1.5, -.5], snow: [1.2, -.35], flood: [.5, .15], city: [.45, -.3], sea: [1.5, .3], port: [.6, -.35], terminus: [.35, -.25] };
  function setLevel(l) {
    clear(); L = l; def = l.def || LEVELS[l.index || 0]; waterY = l.waterY ?? -999; const th = def.theme; U.uH.value.image.data.set(l.hgt); U.uH.value.needsUpdate = true; U.uWaterY.value = l.waterY ?? -99; U.uKind.value = KINDS[th] || 0; const w = WINDS[th] || WINDS.port, k = hypot(...w); windX = w[0]; windZ = w[1]; U.uWind.value.set(w[0] / k, w[1] / k); sky.visible = !!KINDS[th]; sky.geometry.instanceCount = th === 'port' || th === 'terminus' ? 360 : th === 'city' ? 640 : 930;
    const du = lin(def.dust[0]), mix = (h, q) => { const c = lin(h); return [lerp(c[0], du[0], q), lerp(c[1], du[1], q), lerp(c[2], du[2], q)]; }; const wetK = def.wet > .5 ? .7 : 1;
    DUST[SURF.rock] = mix(0x8a7a6a, .55); DUST[SURF.dirt] = mix(0x7a634c, .45); DUST[SURF.sand] = mix(0xc09a6a, .2); DUST[SURF.snow] = lin(0xe8f0fa); DUST[SURF.grass] = mix(0x6a6048, .3); DUST[SURF.concrete] = mix(0x9a958c, .15); DUST[SURF.asphalt] = mix(0x6a6864, .2); DUST[SURF.metal] = mix(0x66686a, .15); DUST[SURF.rubble] = mix(0x8d857a, .2); DUST[SURF.seabed] = mix(0x5a5648, .2); for (const c of DUST) if (c && c !== DUST[SURF.snow]) for (let i = 0; i < 3; i++) c[i] *= wetK;
  }
  function clear() { pn = 0; for (const d of DEB) d.on = false; for (const p of PART) p.on = false; for (const j of JOBS) { j.k = ''; j.e = null; } for (const f of FL) f.t = 9; DT0.fill(-1e6); DL.fill(1); D.fill(0); M.fill(0); TR.clear(); FS.clear(); shieldT = 9; shieldBr = 0; evT = 0; }
  function writeMarks(dt) {
    let n = 0; const d = decal.data; for (let i = 0; i < DCAP; i++) { const o = i * DS, age = T - DT0[i]; if (D[o + 4] <= 0 || age > DL[i] || !sees(D[o], ground(D[o], D[o + 2]), D[o + 2], max(D[o + 4], D[o + 5]) * 1.4)) continue; const p = n++ * 16; for (let j = 0; j < 14; j++) d[p + j] = D[o + j]; d[p + 7] = smooth(DL[i] * .7, DL[i], age); d[p + 11] = D[o + 11] * max(0, 1 - age / 7); d[p + 14] = min(1, .55 + age * 6); d[p + 15] = 0; } decal.n = n; decal.commit();
    for (let i = 0; i < MCAP; i++) { const o = i * MS, life = M[o + 8]; if (life <= 0) continue; const age = M[o + 7] += dt; if (age > life) { M[o + 8] = 0; continue; } const k = age / life; M[o] += M[o + 16] * dt; M[o + 2] += M[o + 17] * dt; const q = exp(-1.3 * dt); M[o + 16] *= q; M[o + 17] *= q; const r = lerp(M[o + 4], M[o + 5], 1 - (1 - k) ** M[o + 19]); if (!sees(M[o], waterY > -900 && !M[o + 15] ? waterY : ground(M[o], M[o + 2]), M[o + 2], r)) continue; putMark(M[o + 6], M[o], M[o + 1], M[o + 2], M[o + 3], r, r * M[o + 18], k, M[o + 9], M[o + 10], M[o + 11], M[o + 12], min(M[o + 13], r * .95), M[o + 14], M[o + 15]); }
  }
  function update(dt, t, sim, ctx) {
    T = t; DT = dt = min(dt, .1); SIM = sim; if (!L) { if (sim && sim.L) setLevel(sim.L); else return; } const f = ctx && ctx.focus || R.focus, h = R.half(); fx = f.x; fy = f.y; fz = f.z; HW = h.w; HH = h.h; U.uF.value.set(fx, fy, fz); U.uBox.value.set(HW * 2 + 6, 13, (HH * 2 + 8) / CS);
    ln = 0; LS.length = 0; qn = 0; BK.fill(-1); hot.n = marks.n = hexB.n = hexS.n = shaft.n = items.n = 0; { const a = U.uSky.value, b = U.uGround.value, s = U.uSunC.value; SPL[0] = (a.r * .75 + b.r * .25) + s.r * .75; SPL[1] = (a.g * .75 + b.g * .25) + s.g * .75; SPL[2] = (a.b * .75 + b.b * .25) + s.b * .75; }
    for (const q of FL) { if (q.t >= q.life) continue; const k = 1 - q.t / q.life; light(q.x, q.y, q.z, q.color, q.i * k * k, q.range); q.t += dt; }
    if (sim) { for (const e of sim.structs || []) drawStruct(e, dt); for (const e of sim.units || []) drawUnit(e, dt); drawShip(sim.ship, sim, dt); drawShots(sim); drawFields(sim, dt); drawPlaces(sim); }
    runJobs(dt); stepParts(dt); stepDebris(dt); stepParticles(dt); writeMarks(dt);
    if ((sweep += dt) > 3) { sweep = 0; for (const [k, v] of TR) if (T - v.t > 2) TR.delete(k); }
    LS.sort((a, b) => b._q - a._q); const lp = U.uLp.value, lc = U.uLc.value; for (let i = 0; i < G.N_LU; i++) { const q = LS[i]; if (!q) { lp[i].set(0, -999, 0, 1); lc[i].set(0, 0, 0); continue; } lp[i].set(q.x, q.y, q.z, 1 / (q.range * q.range)); const k = q.i * .24; lc[i].set(q.color.r * k, q.color.g * k, q.color.b * k); }
    flushSmoke(); hot.commit(); marks.commit(); hexB.commit(); hexS.commit(); shaft.commit(); items.commit();
  }
  return { setLevel, onEvent, update, drawParts, clear, get terrain() { return terrain; }, set terrain(v) { terrain = v; }, get stats() { return { particles: pn, smoke: smoke.n, hot: hot.n, marks: marks.n, decals: decal.n, debris: debM.n, items: items.n, parts: PART.reduce((n, p) => n + p.on, 0), lights: LS.length }; } };
}
