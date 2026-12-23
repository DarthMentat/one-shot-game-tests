// The cats. One pose (about 45 springs) is steered by the simulation's state; paws are planted in the world and reached by IK; every bone's world matrix is written directly.
import { THREE, CAM_V, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';
import { PEL, LU1, THO, CHE, NK1, NK2, HEAD, JAW, EARL, LEG, TAIL, NT, NB, R, REST, COATS, catMesh } from './cat_model.js';
const { sin, cos, abs, max, min, hypot, sqrt, exp, PI, atan2 } = Math, V3 = THREE.Vector3, vec = () => new V3(), frac = x => x - Math.floor(x), bell = (a, b, x) => x <= a || x >= b ? 0 : sin((x - a) / (b - a) * PI);

// ---- pose channels ---------------------------------------------------------------------------------------------------
// H* pelvis, C* chest (offset x, height, z, pitch up, yaw, roll), AR arch, NP neck elevation, D* head pitch yaw roll, LK how much it looks at things, JW jaw, LD lids open, PU pupil, EF ears flat, EB ears turned back, EO ears spread
// tail: TB base elevation, TC/TD curl per bone first/second half, TW base yaw, TK yaw per bone, TA wag amplitude, TT tip twitch, TP puffed; PF fur up, SL shoulder blades up, KO knees out, FB/HB lean of the fore/hind paw shaft, RP root pitch, RR root roll, HC how far the head stays level when the body pitches, BK pushed back by an obstacle
const NAMES = 'HX HY HZ HP HW HR CX CY CZ CP CW CR AR NP DP DW DR LK JW LD PU EF EB EO TB TC TD TW TK TA TT TP PF SL KO FB HB RP RR HC BK'.split(' '), I = {}; NAMES.forEach((n, i) => I[n] = i); const NP_ = NAMES.length;
const BASE = { HY: .515, HZ: -.30, CY: .515, CZ: .14, NP: .84, LK: 1, LD: 1, PU: .24, TB: -.42, TC: -.07, TD: .16, TA: .05, KO: .3 };
const HOME = [[.062, 0, .205], [.062, 0, .205], [.068, 0, -.300], [.068, 0, -.300]]; // left side x, height, z
const L_HUM = R.F[1].distanceTo(R.F[2]), L_RAD = R.F[2].distanceTo(R.F[3]), L_MCP = R.F[3].distanceTo(R.F[4]), L_FEM = R.H[0].distanceTo(R.H[1]), L_TIB = R.H[1].distanceTo(R.H[2]), L_MTT = R.H[2].distanceTo(R.H[3]), SCAP = vec().subVectors(R.F[1], R.F[0]), BALL = R.F[4].y;
const sub = (a, b) => vec().subVectors(a, b), O_L1 = sub(R.l1, R.pel), O_N1 = sub(R.n1, R.che), O_HIP = sub(R.H[0], R.pel), O_SC = sub(R.F[0], R.che), O_TAIL = sub(R.tail, R.pel), O_NOSE = sub(R.nose, R.head), O_JAW = sub(R.jaw, R.head), O_CHIN = sub(R.chin, R.jaw), O_EAR = sub(R.ear, R.head), L_N1 = R.n1.distanceTo(R.n2) * .86, L_N2 = R.n2.distanceTo(R.head) * .82, TOE = .050;
const EAR = [0, 1].map(s => { const [a, b, w] = REST[EARL + s], d = sub(b, a), l = d.length(); d.divideScalar(l); return { d, l, f: vec().crossVectors(d, w).normalize() }; }); for (const e of EAR) if (e.f.z < 0) e.f.negate();

/** gaits: phase of touch-down of FL FR HL HR, part of the cycle on the ground */
const GAIT = { walk: [[.22, .72, 0, .5], .62], trot: [[.5, 0, .02, .52], .42], run: [[.50, .41, 0, .09], .205] };

// ---- small maths on scratch vectors ----------------------------------------------------------------------------------
const _x = vec(), _y = vec(), _z = vec(), _a = vec(), _b = vec(), _c = vec(), _d = vec(), _e = vec(), _t = vec(), _w = vec(), _k = vec(), _n = vec(), _f = vec();
/** axes (side, up, front) turned by yaw, nose-up pitch, roll */
function frame(w, p, r, S, U, F) { const sw = sin(w), cw = cos(w), sp = sin(p), cp = cos(p), a = cos(r), b = sin(r), sx = cw, sz = -sw, ux = -sw * sp, uy = cp, uz = -cw * sp; F.set(sw * cp, sp, cw * cp); S.set(sx * a + ux * b, uy * b, sz * a + uz * b); U.set(ux * a - sx * b, uy * a, uz * a - sz * b); }
const off = (o, P, S, U, F, x, y, z) => o.set(P.x + S.x * x + U.x * y + F.x * z, P.y + S.y * x + U.y * y + F.y * z, P.z + S.z * x + U.z * y + F.z * z);
const rnd = n => frac(sin(n * 127.1 + 311.7) * 43758.5453), wob = (t, s) => (sin(t * .73 + s) + sin(t * 1.31 + s * 2.3) + sin(t * .41 + s * 4.1)) / 3;
const _m = new THREE.Matrix4();
/** matrix of a bone running from A to B in the axes O,S,U,F */
function bone(M, A, B, side, l0, wx, wy, O, S, U, F, sc) {
  _z.subVectors(B, A); const l = _z.length() || 1e-5; _z.divideScalar(l); _x.copy(side).addScaledVector(_z, -side.dot(_z)); if (_x.lengthSq() < 1e-8) _x.set(_z.y, -_z.x, 0); _x.normalize(); _y.crossVectors(_z, _x); const e = M.elements, k = l / l0 * sc; wx *= sc; wy *= sc;
  e[0] = (S.x * _x.x + U.x * _x.y + F.x * _x.z) * wx; e[1] = (S.y * _x.x + U.y * _x.y + F.y * _x.z) * wx; e[2] = (S.z * _x.x + U.z * _x.y + F.z * _x.z) * wx; e[3] = 0;
  e[4] = (S.x * _y.x + U.x * _y.y + F.x * _y.z) * wy; e[5] = (S.y * _y.x + U.y * _y.y + F.y * _y.z) * wy; e[6] = (S.z * _y.x + U.z * _y.y + F.z * _y.z) * wy; e[7] = 0;
  e[8] = (S.x * _z.x + U.x * _z.y + F.x * _z.z) * k; e[9] = (S.y * _z.x + U.y * _z.y + F.y * _z.z) * k; e[10] = (S.z * _z.x + U.z * _z.y + F.z * _z.z) * k; e[11] = 0;
  e[12] = O.x + (S.x * A.x + U.x * A.y + F.x * A.z) * sc; e[13] = O.y + (S.y * A.x + U.y * A.y + F.y * A.z) * sc; e[14] = O.z + (S.z * A.x + U.z * A.y + F.z * A.z) * sc; e[15] = 1;
}
const LEN = REST.map(b => b[0].distanceTo(b[1])), INV = REST.map(([A, B, W], i) => { const m = new THREE.Matrix4(); bone(m, A, B, W, LEN[i], 1, 1, vec(), vec().set(1, 0, 0), vec().set(0, 1, 0), vec().set(0, 0, 1), 1); return m.invert(); });
/** two-bone chain from A to T: middle joint into M. Returns the stretch (1 = none) */
function ik(A, T, l1, l2, pole, M) {
  _d.subVectors(T, A); let d = _d.length() || 1e-5, k = 1; _d.divideScalar(d); const L = (l1 + l2) * .998; if (d > L) { k = d / L; l1 *= k; l2 *= k; } const lo = abs(l1 - l2) + .012; if (d < lo) d = lo;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = sqrt(max(0, l1 * l1 - a * a)); _e.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_e.lengthSq() < 1e-8) _e.set(0, 1, 0); _e.normalize(); M.copy(A).addScaledVector(_d, a).addScaledVector(_e, h); return k;
}

// ---- one cat ---------------------------------------------------------------------------------------------------------
function makeCat(scene, coat, build) {
  const G = catMesh(scene, COATS[coat], INV, build.hairs), M = G.M, U = G.U, sc = build.size, X = new Float64Array(NP_), V = new Float64Array(NP_), T = new Float64Array(NP_), home = HOME.map(h => ({ x: h[0], y: h[1], z: h[2] }));
  const O = vec(), rS = vec(), rU = vec(), rF = vec(), out = { chest: vec(), head: vec(), paws: [vec(), vec(), vec(), vec()], step: [] };
  const feet = [0, 1, 2, 3].map(l => ({ l, s: l & 1 ? -1 : 1, fore: l < 2, mode: 0, q: vec(), p: vec(), n: vec().set(0, 1, 0), h: vec().set(0, 0, 1), lp: vec(), a: vec(), b: vec(), u: 0, T: .1, tr: 0, lift: .05, t: 0, ph: 0, be: .3, to: 0, free: 0, scl: 0, sca: 0, dn: 0, w: vec(), J: vec(), strk: 0 }));
  const tail = Array.from({ length: NT }, () => vec().set(0, 0, -1)), tp = vec(), ts = vec(), tl = vec();
  const J = { pel: vec(), l1: vec(), l2: vec(), th: vec(), che: vec(), n1: vec(), n2: vec(), head: vec() }, pS = vec(), pU = vec(), pF = vec(), cS = vec(), cU = vec(), cF = vec(), hS = vec(), hU = vec(), hF = vec();
  let fresh = true, px = 0, py = 0, pz = 0, pf = 0, yaw = 0, yawV = 0, vx = 0, vy = 0, vz = 0, sp = 0, acc = 0, ph = 0, duty = .62, freq = 1.6, gw = 0, gR = 0, gT = 0, gW = 0, offs = [.22, .72, 0, .5], lastState = '', lastAct = '', nAct = 0, om = 10, seed = build.seed || 1, wag = 0, cw = 0, blink = 2, lid = 0, ly = 0, lp = 0, lyV = 0, lpV = 0, hy = 0, hp = 0, sacT = 0, idleY = 0, idleP = 0, wetP = 0, shake = 0, gF = 0, gH = 0, broad = 0, climbD = 0, stand = 0, flick = [0, 0], flT = 1, t0 = 0, run = 0;
  let nav = null, C = null, refY = 0, wallX = 0, wallZ = 1; const gq = { x: 0, y: 0, z: 0 };

  const add = (k, v) => { T[I[k]] += v; }, mixT = (k, v, w) => { T[I[k]] += (v - T[I[k]]) * w; };
  const hm = (l, x, y, z) => { home[l].x = x; home[l].y = y; home[l].z = z; }, hm2 = (l, x, y, z) => { hm(l, x, y, z); hm(l + 1, x, y, z); };
  const toW = (o, x, y, z) => o.set(O.x + (rS.x * x + rU.x * y + rF.x * z) * sc, O.y + (rS.y * x + rU.y * y + rF.y * z) * sc, O.z + (rS.z * x + rU.z * y + rF.z * z) * sc);
  const toL = (o, p) => { const x = (p.x - O.x) / sc, y = (p.y - O.y) / sc, z = (p.z - O.z) / sc; return o.set(x * rS.x + y * rS.y + z * rS.z, x * rU.x + y * rU.y + z * rU.z, x * rF.x + y * rF.y + z * rF.z); };
  const dirL = (o, p) => { const { x, y, z } = p; return o.set(x * rS.x + y * rS.y + z * rS.z, x * rU.x + y * rU.y + z * rU.z, x * rF.x + y * rF.y + z * rF.z); };

  /** where a paw meant for x,z really finds ground: over an edge it is drawn back toward the body */
  function ground(o, x, z) {
    o.x = x; o.z = z; o.y = refY; if (!nav) return o;
    for (let i = 0; i < 5; i++) { const k = i * .22, X = lerp(x, C.x, k), Z = lerp(z, C.z, k), g = nav.ground(X, Z, refY + .02); if (g > refY - .24) { o.x = X; o.z = Z; o.y = g; return o; } } return o;
  }
  const lift = (f, T_, h) => { f.mode = 1; f.a.copy(f.p); f.u = 0; f.T = f.tr = T_; f.lift = h; };
  const plant = f => { f.mode = 0; f.t = 0; f.p.copy(f.b); f.dn = 1; out.step.push(f.l); };

  // ---- what the body wants to do -------------------------------------------------------------------------------------
  const sit = () => { T[I.HY] = .172, T[I.HZ] = -.190, T[I.HP] = .80, T[I.CY] = .502, T[I.CZ] = .038, T[I.CP] = .74, T[I.NP] = 1.16, T[I.KO] = .75, T[I.HB] = 1, T[I.FB] = -.06, T[I.TB] = -.62, T[I.TC] = .06, T[I.TD] = .06, T[I.TW] = .55, T[I.TK] = .30, T[I.TA] = .02, T[I.AR] = -.004; hm2(0, .045, 0, .150); hm2(2, .108, 0, -.030); };
  const arch = k => { mixT('HY', .60, k); mixT('CY', .54, k); mixT('HZ', -.215, k); mixT('CZ', .075, k); mixT('HP', .42, k); mixT('CP', -.38, k); mixT('AR', .085, k); mixT('PF', 1, k); mixT('TP', 1, k); mixT('EF', 1, k); mixT('TB', 1.25, k); mixT('TC', .05, k); mixT('TD', -.12, k); mixT('NP', .30, k); mixT('DP', .0, k); mixT('PU', .62, k); hm2(0, .055, 0, .15); hm2(2, .06, 0, -.21); };
  function pose(c, dt, t) {
    T.fill(0); for (const k in BASE) T[I[k]] = BASE[k]; for (let l = 0; l < 4; l++) hm(l, HOME[l][0], 0, HOME[l][2]); for (const f of feet) f.free = 0; om = 11; let urg = 0; // urg: how hurried paws find their places
    const cf = c.conf, st = c.st, s = c.state, mv = smooth(.2, .9, sp), mood = c.mood; stand = 0;
    // mood and gait set the carriage
    (T[I.NP] = .84 + .16 * cf, T[I.TB] = lerp(-.42, .15, cf), T[I.TD] = .16 + .06 * cf); add('CY', .008 * cf);
    if (sp > .25) { const tr = smooth(2.3, 3.2, sp), rn = smooth(4, 5.2, sp); mixT('NP', .62 + .14 * cf, mv); mixT('NP', .60 + .14 * cf, tr); mixT('TB', .05 + .55 * cf, tr); mixT('TD', .10, tr); mixT('NP', .42, rn); mixT('TB', .12, rn); mixT('TC', .02, rn); mixT('TD', .05, rn); mixT('HY', .465, rn); mixT('CY', .455, rn); mixT('EB', .55, rn); mixT('HY', .495, tr * (1 - rn)); mixT('CY', .50, tr * (1 - rn)); add('CY', -.014 * mv); add('HY', -.008 * mv); const nx = lerp(.046, .040, rn); hm2(0, nx, 0, .20); hm2(2, nx + .008, 0, lerp(-.30, -.335, rn)); }
    if (mood === 'proud' || mood === 'content') { T[I.TB] = 1.22, T[I.TC] = .02, T[I.TD] = .27, T[I.TA] = .08; add('NP', .1); } else if (mood === 'alert') { T[I.TB] = .75, T[I.TC] = .06, T[I.TD] = .10, T[I.TT] = .5; add('NP', .12); } else if (mood === 'nervous') { T[I.TB] = -.85, T[I.TC] = .06, T[I.TD] = .12, T[I.EB] = .35; add('HY', -.03); add('CY', -.03); add('NP', -.2); add('PU', .15); } else if (mood === 'scared') { T[I.TB] = -.6, T[I.TC] = .10, T[I.TD] = .06, T[I.TP] = .45, T[I.EF] = .55, T[I.PU] = .6; add('HY', -.03); add('CY', -.025); add('NP', -.22); }
    // crouching and stalking
    const q = c.crouch; if (q > .01) { mixT('HY', .315, q); mixT('CY', .275, q); mixT('HZ', -.27, q); mixT('NP', .10, q); mixT('SL', 1, q); mixT('TB', -.42, q); mixT('TC', .11, q); mixT('TD', .02, q); mixT('TA', .03, q); mixT('KO', .8, q); mixT('AR', .02, q); mixT('TP', 0, q); if (c.stalk) { T[I.TT] = 1, T[I.PU] = .5; mixT('EO', -.2, 1); } if (c.low || q > .7) mixT('EF', .9, smooth(.5, 1, q)); hm(0, home[0].x + .012, 0, home[0].z + .02 * q); hm(1, home[1].x + .012, 0, home[1].z + .02 * q); }
    if (c.balance) { T[I.TA] = .55, T[I.TB] = .15 + .3 * cf, T[I.TC] = .03, T[I.TD] = .06, T[I.LK] = .35; add('HY', -.035); add('CY', -.04); add('NP', -.22); add('DP', -.22); hm2(0, .018, 0, .2); hm2(2, .02, 0, -.29); }
    if (c.nibble > 0) { mixT('NP', -.35, .9); mixT('DP', -.75, .9); mixT('CY', .42, .7); T[I.LK] = 0, T[I.JW] = .25 + .25 * sin(t * 26); om = 16; }
    if (c.slip > 0) { const k = smooth(0, .4, c.slip); add('HY', -.09 * k); add('CY', -.05 * k); T[I.TA] = .5, T[I.TB] = .5, T[I.EB] = .8, T[I.PU] = .6; hm2(0, .13, 0, .27); hm2(2, .15, 0, -.24); om = 18; urg = .6; add('HR', .16 * k * sin(t * 17)); add('CR', -.12 * k * sin(t * 15 + 1)); }
    if (sp < .25 && s === 'move') { stand = 1; const w = wob(t * .8, seed); add('HX', .012 * w); add('CX', -.010 * wob(t * .7, seed + 5)); add('HR', .05 * w); hm(0, .062, 0, .22); hm(1, .062, 0, .185); hm(2, .068, 0, -.315); hm(3, .068, 0, -.275); }
    switch (s) {
      case 'crouch': { const j = c.jump, up = j ? clamp((yOf(j) - j.y0) * .6, -.5, 1) : 0; T[I.HY] = .285, T[I.HZ] = -.235, T[I.HP] = .10 + .2 * max(0, up), T[I.CY] = .40 + .05 * up, T[I.CP] = .22 * up, T[I.NP] = .85 + .3 * up, T[I.SL] = .4, T[I.TB] = -.25, T[I.TD] = .02, T[I.AR] = .02, T[I.EB] = .25, T[I.LK] = 0, T[I.DP] = .5 * up, T[I.KO] = .6; if (up < -.1) (T[I.CY] = .33, T[I.CZ] = .19, T[I.CP] = -.35, T[I.NP] = .25, T[I.HY] = .42); hm(2, .068, 0, -.22); hm(3, .068, 0, -.22); om = 42; urg = 1; break; }
      case 'air': { const j = c.jump, u = c.jt; om = 24; for (const f of feet) f.free = 1; const ext = 1 - smooth(.10, .42, u), rch = smooth(.40, .82, u); T[I.LK] = 0, T[I.HC] = .8, T[I.TB] = .35 + .25 * sin(u * PI) - .5 * X[I.RP], T[I.TC] = -.03, T[I.TD] = .06, T[I.EB] = .5, T[I.PU] = .45, T[I.HY] = .485, T[I.CY] = .50, T[I.NP] = .62, T[I.SL] = 0, T[I.KO] = .35, T[I.TA] = .04;
        mixT('HZ', -.355, ext); mixT('CZ', .19, ext); mixT('HP', .14, ext); mixT('NP', .8, ext); const mid = bell(.2, .85, u); add('AR', .045 * mid); add('HZ', .055 * mid); add('HP', .28 * mid); add('CP', -.10 * mid);
        const d0 = j && j.kind === 'hop' ? .6 : 1; hm2(0, .055, lerp(lerp(.16, .19, 1 - ext), .10, rch), lerp(lerp(.30, .27, 1 - ext), .43, rch)); hm2(2, .062, lerp(lerp(.03, .17, smooth(.12, .5, u)), .10, smooth(.7, 1, u)), lerp(lerp(-.60 * d0 - .1 * (1 - d0), -.20, smooth(.10, .5, u)), -.10, smooth(.6, 1, u))); T[I.RP] = clamp(pitchOf(c), -1.0, 1.0) * (j && j.kind === 'hop' ? .6 : 1); break; }
      case 'climb': { om = 30; const p = c.part, u = c.pu; T[I.LK] = 0, T[I.TB] = -.15, T[I.TC] = -.05, T[I.TD] = .14, T[I.TA] = .16, T[I.EB] = .4, T[I.PU] = .5, T[I.NP] = .16, T[I.DP] = -.12, T[I.SL] = .5, T[I.HC] = 0; for (const f of feet) f.free = p === 0 ? 1 : 0;
        if (p === 0) { T[I.RP] = lerp(.5, PI / 2, smooth(.05, .8, u)), T[I.CZ] = .2, T[I.HZ] = -.34; hm2(0, .075, .02, .46); hm2(2, .07, .02, lerp(-.62, -.34, u)); mixT('HY', .30, u); mixT('CY', .26, u); }
        else if (p === 1) { T[I.RP] = PI / 2, T[I.HY] = .27, T[I.CY] = .225, T[I.HZ] = -.285, T[I.CZ] = .155, T[I.HP] = -.05, T[I.CP] = .1, T[I.KO] = 1.1; hm2(0, .085, 0, .28); hm2(2, .095, 0, -.27); }
        else { const e = smooth(.12, .92, u); T[I.RP] = PI / 2 * (1 - e), T[I.HY] = lerp(.27, .47, e), T[I.CY] = lerp(.24, .40, e), T[I.HP] = -.35 * bell(0, 1, u), T[I.CP] = .25 * bell(0, 1, u), T[I.AR] = .07 * bell(.1, .95, u), T[I.DP] = lerp(-.3, 0, e), T[I.NP] = lerp(-.25, .62, e); hm2(0, .07, 0, .20); hm2(2, .08, lerp(.02, .1, e), -.20); } break; }
      case 'land': { const k = c.hard ? 1 - smooth(.35, 1, st / max(.05, c.dur)) : 1; om = c.hard ? 34 : 30; urg = 1; T[I.CY] = lerp(.47, .25, c.hard ? k : .45), T[I.HY] = lerp(.50, .30, c.hard ? k : .3), T[I.CP] = -.12 * k, T[I.HP] = .15 * k, T[I.NP] = lerp(.8, .30, k), T[I.DP] = -.1 * k, T[I.SL] = .8, T[I.EB] = .5, T[I.TB] = .55, T[I.TD] = .02, T[I.KO] = .7, T[I.LK] = .3; if (c.hard) (T[I.LD] = .35, T[I.EF] = .6); break; }
      case 'dash': (T[I.HY] = .37, T[I.CY] = .335, T[I.HZ] = -.36, T[I.CZ] = .20, T[I.NP] = .18, T[I.EB] = 1, T[I.EF] = .5, T[I.TB] = .02, T[I.TC] = .02, T[I.TD] = .02, T[I.LK] = 0, T[I.SL] = .6, T[I.PU] = .6); om = 34; break;
      case 'startle': arch(1); T[I.JW] = .35, T[I.LK] = .4, T[I.TB] = 1.3; om = 30; urg = 1; if (c.hop > .03) { for (const f of feet) f.free = 1; hm2(0, .075, .03, .20); hm2(2, .08, .03, -.24); } break;
      case 'hiss': { arch(.8); const k = bell(.1, .62, st); T[I.JW] = .95, T[I.NP] = .34, T[I.LK] = .5, T[I.LD] = .75, T[I.DP] = .06; om = 26; urg = .7; add('CX', .03); if (st > .14 && st < .58) { feet[1].free = 1; const a = smooth(.14, .27, st), b = smooth(.29, .38, st); hm(1, lerp(.05, -.04, b), lerp(.40, .10, b) * a, lerp(.30, .46, a * (1 - b * .2))); add('CP', .2 * k); add('CY', .03 * k); } break; }
      case 'warn': { arch(1); const p = .5 + .5 * sin(t * 2.1 + seed), hs = smooth(.5, .1, c.st); T[I.JW] = .35 + .6 * hs + .1 * p, T[I.LK] = 1, T[I.NP] = .42, T[I.TB] = 1.18, T[I.LD] = .8, T[I.TT] = .6; om = 13; add('HY', .015 * sin(t * 3)); if (c.st > .25 && c.st < .6 && c.near < 1.7) { feet[1].free = 1; const b = smooth(.36, .46, c.st); hm(1, .06, lerp(.4, .12, b), .42); } break; }
      case 'sniff': { const b = sin(t * 21) * .5 + .5, g = c.look ? clamp((c.look.y - c.y) / .75, 0, 1.1) : .15; T[I.CY] = lerp(.385, .52, g), T[I.CZ] = .175, T[I.CP] = lerp(-.22, .05, g), T[I.NP] = lerp(-.30, .75, g), T[I.DP] = lerp(-.62, .05, g), T[I.LK] = .12, T[I.EB] = -.3, T[I.TB] = -.05, T[I.TD] = .16, T[I.TT] = .3, T[I.HY] = .50, T[I.PU] = .4, T[I.SL] = .5; add('DP', .05 * b * smooth(.2, .4, st)); add('NP', .035 * b); om = 9; break; }
      case 'eat': { const b = sin(t * 15); T[I.HY] = .40, T[I.HZ] = -.26, T[I.CY] = .30, T[I.CZ] = .15, T[I.NP] = -.18, T[I.DP] = -.75, T[I.LK] = 0, T[I.SL] = .9, T[I.JW] = .22 + .22 * b, T[I.LD] = .55, T[I.TB] = -.65, T[I.TC] = .12, T[I.TD] = .02, T[I.TW] = .25, T[I.TK] = .16, T[I.KO] = .6, T[I.EB] = .25; add('DP', .05 * sin(t * 7.5)); om = 8; hm(0, .07, 0, .17); hm(1, .07, 0, .15); break; }
      case 'sleep': { const k = smooth(.0, 1.2, st), br = sin(t * 1.5); T[I.HX] = .085, T[I.HY] = .125, T[I.HZ] = -.185, T[I.HW] = 1.05, T[I.HR] = .25, T[I.HP] = .04, T[I.CX] = .155, T[I.CY] = .118 + .004 * br, T[I.CZ] = .115, T[I.CW] = -.72, T[I.CR] = .22, T[I.CP] = -.03, T[I.AR] = .012 + .006 * br, T[I.NP] = -.18, T[I.DP] = -.32, T[I.DW] = -2.35, T[I.DR] = .35, T[I.LK] = 0, T[I.LD] = 1 - smooth(.3, .9, k), T[I.EB] = .4, T[I.EF] = .25, T[I.TB] = -.30, T[I.TC] = .07, T[I.TD] = .0, T[I.TW] = .75, T[I.TK] = .33, T[I.TA] = 0, T[I.KO] = .2, T[I.SL] = .3, T[I.HB] = .9, T[I.FB] = .9; om = lerp(5, 3.4, k); hm(0, -.02, 0, .16); hm(1, .03, 0, .10); hm(2, .02, 0, -.10); hm(3, .06, 0, -.05); urg = .3; break; }
      case 'rest': { const br = sin(t * 1.7); T[I.HY] = .165, T[I.HZ] = -.25, T[I.CY] = .195 + .004 * br, T[I.CZ] = .13, T[I.CP] = .12, T[I.NP] = .95, T[I.DP] = -.12, T[I.LK] = .3, T[I.LD] = .42 + .25 * smooth(-.2, .6, wob(t * .5, seed)), T[I.TB] = -.72, T[I.TC] = .13, T[I.TD] = .02, T[I.TW] = .5, T[I.TK] = .36, T[I.TA] = .02, T[I.TT] = .12, T[I.KO] = 1, T[I.HB] = 1.0, T[I.FB] = .5, T[I.SL] = .35, T[I.EB] = .1; hm(0, .055, 0, .235); hm(1, .045, 0, .225); hm2(2, .115, 0, -.13); om = 5.5; break; }
      case 'act': actPose(c, t); break;
    }
    // wet fur is shaken out, head first
    if (shake > 0) { const u = 1 - shake / .75, e = bell(0, 1, u), w = t * 46; T[I.LK] = 0, T[I.LD] = .15, T[I.EO] = .5, T[I.TA] = .1; add('DR', .75 * e * sin(w)); add('CR', .30 * e * sin(w - 1.1)); add('HR', .26 * e * sin(w - 2.2)); add('NP', -.25 * e); om = 60; }
    return urg;
  }
  const yOf = j => j.y ?? j.y1, xOf = j => j.x ?? j.x1, zOf = j => j.z ?? j.z1;
  const pitchOf = c => { const h = hypot(vx, vz), u = c.jt, a = atan2(vy, max(1.2, h)) * .8, k = c.jump && yOf(c.jump) < c.jump.y0 - .3 ? 1 : 1 - .5 * smooth(.7, 1, u); return a * k; };
  function actPose(c, t) {
    const st = c.st, a = c.act, D = c.actT || 2; om = 8;
    if (a === 'sit' || (a === 'watch' && nAct % 3 !== 1)) { sit(); if (a === 'watch') (T[I.TT] = .8, T[I.EO] = -.25, T[I.PU] = .4); }
    else if (a === 'watch') (T[I.TB] = .25, T[I.TD] = .14, T[I.TT] = 1, T[I.NP] = 1.05, T[I.EO] = -.25, T[I.PU] = .42);
    else if (a === 'look') { T[I.NP] = 1.0 + .12 * c.conf, T[I.TT] = .3; add('TB', .15); }
    else if (a === 'groom') {
      sit(); const v = nAct % 3; T[I.LK] = 0, T[I.LD] = .3, T[I.TT] = .15, T[I.EO] = .15;
      if (v === 2 && st > .3) { // hind paw scratching behind the ear, in bouts
        const b = sin(t * 46) * smooth(-.5, -.1, sin(t * 2.6)); T[I.HP] = .95, T[I.HR] = -.28, T[I.CP] = .30, T[I.CY] = .385, T[I.CZ] = .04, T[I.CW] = .34, T[I.NP] = .34, T[I.DW] = .62, T[I.DP] = -.30, T[I.DR] = .38 + .05 * b, T[I.LD] = .16, T[I.JW] = .06, T[I.HY] = .165, T[I.EF] = .35; feet[2].free = 1; hm(2, .165, .47 + .07 * b, .13 + .05 * b); hm(0, .085, 0, .17); hm(1, .07, 0, .15); hm(3, .10, 0, -.02);
      } else if (st > .25) { // lick the raised paw, wipe it over ear and face
        const u = frac((st - .25) / 2.1), lick = u < .52, b = sin(t * 12.5), w = (u - .52) / .48, over = lick ? 0 : bell(0, 1, w); feet[1].free = 2; T[I.CX] = .022, T[I.CR] = .05, T[I.CP] = .52, T[I.NP] = .92, T[I.DP] = -.42;
        if (lick) { T[I.JW] = .22 + .14 * b, T[I.DR] = .06; add('DP', .09 * b); feet[1].J.set(-.012, -.055 + .012 * b, .222); } else { const s = w * 2 % 1; T[I.DR] = -.42 * over, T[I.DP] = -.30 - .35 * s * over, T[I.JW] = 0; feet[1].J.set(lerp(-.012, -.10, over), lerp(-.05, .11, over * (1 - s * .5)), lerp(.22, .06 + .12 * s, over)); }
      }
    } else if (a === 'stretch') {
      const u = clamp(st / D, 0, 1), A = smooth(0, .22, u) * (1 - smooth(.46, .60, u)), B = smooth(.52, .70, u) * (1 - smooth(.86, 1, u)); om = 12; T[I.LK] = 0;
      mixT('CY', .185, A); mixT('CZ', .17, A); mixT('CP', -.30, A); mixT('HY', .565, A); mixT('HP', -.22, A); mixT('HZ', -.25, A); mixT('NP', .55, A); mixT('DP', .25, A); mixT('TB', 1.05, A); mixT('TD', .12, A); mixT('SL', .5, A); mixT('AR', -.05, A); mixT('EB', .7, A); mixT('LD', .12, A); mixT('JW', .8 * bell(.2, .5, u), A); mixT('FB', .9, A);
      mixT('CY', .50, B); mixT('CZ', .24, B); mixT('HZ', -.22, B); mixT('HY', .47, B); mixT('AR', -.035, B); mixT('NP', 1.15, B); mixT('CP', .16, B); mixT('TB', .3, B); mixT('LD', .5, B); if (A > .02) { hm2(0, .075, 0, .205 + .27 * A); hm2(2, .075, 0, -.29); } if (B > .1) { hm2(0, .062, 0, .27); hm(2, .068, 0, -.26); feet[3].free = 1; hm(3, .066, .045 * B, lerp(-.30, -.70, B)); }
    } else if (a === 'cower') { const tr = sin(t * 47) * .004; T[I.HY] = .185, T[I.HZ] = -.24, T[I.CY] = .195, T[I.CZ] = .12, T[I.NP] = .22, T[I.DP] = .08, T[I.EF] = 1, T[I.EB] = .5, T[I.PU] = .72, T[I.TB] = -.80, T[I.TC] = .16, T[I.TD] = .02, T[I.TW] = .6, T[I.TK] = .36, T[I.SL] = .7, T[I.KO] = 1, T[I.HB] = 1, T[I.HX] = tr, T[I.CX] = -tr, T[I.LK] = .8; hm2(0, .06, 0, .23); hm2(2, .11, 0, -.12); om = 14; }
  }

  // ---- frame ---------------------------------------------------------------------------------------------------------
  function update(dt, t, c, nv) {
    C = c; nav = nv; dt = min(dt, .05); out.step.length = 0; let dx = c.x - px, dy = c.y - py, dz = c.z - pz; const jumped = fresh || hypot(dx, dz) > .9 || abs(dy) > 1.5; refY = c.gy ?? c.y; if (dt <= 0 && !jumped) return;
    if (jumped) { px = c.x; py = c.y; pz = c.z; pf = yaw = c.face; dx = dy = dz = vx = vy = vz = sp = acc = yawV = 0; gF = gH = 0; cw = 0; }
    const air = c.state === 'air' || c.state === 'climb'; if (air) refY = c.state === 'air' && c.jt < .5 ? c.jump.y0 : c.jump ? yOf(c.jump) : c.y;
    if (dt > 0 && !jumped) { const k = 1 - exp(-28 * dt), o = sp; vx += (dx / dt - vx) * k; vz += (dz / dt - vz) * k; vy += (dy / dt - vy) * (1 - exp(-45 * dt)); sp = hypot(vx, vz); acc = damp(acc, clamp((sp - o) / dt, -30, 30), 9, dt); yawV = damp(yawV, clamp(angDiff(pf, c.face) / dt, -9, 9), 11, dt); px = c.x; py = c.y; pz = c.z; pf = c.face; }
    if (c.state !== lastState || c.act !== lastAct) { if (c.state === 'act') nAct++; lastState = c.state; lastAct = c.act; }
    if (c.wet < .55 && wetP >= .55 && c.state === 'move') shake = .75; wetP = c.wet || 0; if (shake > 0) shake = sp > 3.6 || air ? 0 : max(0, shake - dt);
    const urg = pose(c, dt, t);
    // obstacles in front of the face push the whole body back a little
    if (nav && nav.resolve && !air && c.hero) { const fx = sin(c.face), fz = cos(c.face), z = .47; gq.x = c.x + fx * z; gq.y = refY; gq.z = c.z + fz * z; nav.resolve(gq, .11, c.crouch > .5 ? .48 : .8); T[I.BK] = clamp((c.x + fx * z - gq.x) * fx + (c.z + fz * z - gq.z) * fz, 0, .26); }
    if (jumped) { X.set(T); V.fill(0); } else { const e = exp(-om * dt); for (let i = 0; i < NP_; i++) { let w = om, k = e; if (i === I.RP && c.state === 'climb' && c.part === 2) { X[i] = T[i]; V[i] = 0; continue; } if (i >= I.TB && i <= I.TT) { w = min(om, om > 25 ? 13 : 9); k = exp(-w * dt); } const d = X[i] - T[i], j = V[i] + w * d; X[i] = T[i] + (d + j * dt) * k; V[i] = (V[i] - j * w * dt) * k; } }

    // ---- gait clock
    const climbing = c.state === 'climb' && c.part === 1, crawl = c.crouch > .5 || c.balance, moving = climbing || (sp > .25 && !air && c.state !== 'act' && c.state !== 'rest' && c.state !== 'sleep' && c.state !== 'eat'), gait = c.state === 'dash' ? GAIT.run : climbing ? GAIT.trot : crawl ? GAIT.walk : sp > (run === 2 ? 3.9 : 4.35) ? GAIT.run : sp > (run === 1 ? 2.1 : 2.4) ? GAIT.trot : GAIT.walk; run = gait === GAIT.run ? 2 : gait === GAIT.trot ? 1 : 0;
    const stride = climbing ? .62 : gait === GAIT.run ? 1.0 + .21 * sp : gait === GAIT.trot ? .52 + .165 * sp : crawl ? .36 + .15 * sp : .40 + .17 * sp, vv = climbing ? abs(vy) : sp;
    const g8 = 1 - exp(-9 * dt); for (let l = 0; l < 4; l++) offs[l] = frac(offs[l] + angDiff(offs[l] * TAU, gait[0][l] * TAU) / TAU * (jumped ? 1 : g8) + 1); duty += ((climbing ? .58 : gait[1]) - duty) * (jumped ? 1 : g8); freq += (vv / stride - freq) * (jumped ? 1 : 1 - exp(-18 * dt)); if (moving) ph = frac(ph + freq * dt);
    gw = damp(gw, moving && !climbing ? smooth(.2, .8, sp) : 0, 14, dt); gR = damp(gR, gait === GAIT.run ? 1 : 0, 12, dt); gT = damp(gT, gait === GAIT.trot && !climbing ? 1 : 0, 12, dt); gW = max(0, 1 - gR - gT);

    // ---- root
    const wantB = c.broad || 0; broad = damp(broad, wantB, 7, dt); { const w = c.state === 'climb' && c.jump && (c.jump.nx || c.jump.nz) ? atan2(c.jump.nx, c.jump.nz) : c.face; if (jumped) yaw = w; else yaw += clamp(angDiff(yaw, w) * (1 - exp(-30 * dt)), -17 * dt, 17 * dt); } wallX = sin(yaw); wallZ = cos(yaw);
    cw = damp(cw, c.state === 'climb' ? 1 : 0, c.state === 'climb' ? 22 : 9, dt); const lean = clamp(-yawV * sp * .012, -.28, .28) * gw, th = X[I.RP]; frame(yaw + broad, th, X[I.RR] + lean, rS, rU, rF); { const s = sin(th), h = (.45 - .21 * cw * s * s) * sc; O.set(c.x - rU.x * h, c.y + (c.hop || 0) + .45 * sc - rU.y * h, c.z - rU.z * h); }

    // ---- paws
    let busy = 0; for (const f of feet) if (f.mode === 1) busy++; let worst = null, we = 0; const vT = duty / max(.4, freq);
    for (const f of feet) {
      const l = f.l, h = home[l], hx = f.s * h.x, bk = X[I.BK]; f.dn = 0; f.t += dt; if (c.state === 'land' && f.mode === 0 && c.y - f.p.y < .09) f.p.y = max(f.p.y, c.y);
      if (jumped) { toW(f.b, hx, 0, h.z); ground(gq, f.b.x, f.b.z); f.p.set(gq.x, gq.y, gq.z); f.mode = 0; f.h.copy(rF); f.n.set(0, 1, 0); f.t = 1; f.be = .4; continue; }
      if (f.free) {
        if (f.mode !== 2) { f.mode = 2; toL(f.lp, f.p); f.t = 0; } const k = 1 - exp(-(c.state === 'air' || c.state === 'climb' ? 20 : c.state === 'hiss' || c.state === 'warn' ? 26 : 13) * dt); if (f.free === 2) { off(_t, J.head, hS, hU, hF, f.J.x, f.J.y, f.J.z); } else _t.set(hx * (l === 1 && h.x < 0 ? 1 : 1), h.y, h.z);
        f.lp.lerp(_t, k); toW(f.p, f.lp.x, f.lp.y, f.lp.z); f.n.lerp(rU, k).normalize(); f.h.lerp(rF, k).normalize();
        if (c.state === 'air' && c.jump) { // reach for the landing place: forepaws first
          const j = c.jump, a = f.fore ? smooth(.62, .93, c.jt) : smooth(.86, 1.02, c.jt); if (a > 0) { const lz = (f.fore ? .235 : -.20) + (f.s > 0 ? .02 : -.02), sy = sin(c.face), cy = cos(c.face); ground(gq, xOf(j) + sy * lz + cy * f.s * .055, zOf(j) + cy * lz - sy * f.s * .055); f.b.set(gq.x, gq.y, gq.z); f.p.lerp(f.b, a); f.n.lerp(_t.set(0, 1, 0), a); if (f.fore && c.jt > .93) { f.mode = 3; f.p.copy(f.b); f.dn = 1; f.t = 0; out.step.push(l); } } f.p.y = max(f.p.y, 0 + (c.jt > .5 ? min(c.y, f.p.y) : f.p.y));
        }
        if (f.mode !== 3) continue; f.mode = 0; f.held = c.jump; continue;
      }
      if (f.mode === 2) { lift(f, c.state === 'land' ? .055 : urg > .5 ? .08 : .15, .02); }
      if (moving) {
        const p = frac(ph - offs[l] + 1), rem = (1 - p) / max(.3, freq), lh = climbing ? .07 : (gR * .115 + gT * .075 + gW * (crawl ? .045 : .055)) * (1 + .25 * c.conf);
        if (f.mode === 0) { toL(_t, f.p); const far = hypot(_t.z - (f.fore ? .20 : -.30), (_t.x - hx) * 1.3), out_ = far > (climbing ? .5 : .37); if ((p >= duty && p < .93 && f.t > .05) || out_ || (f.ov > .97 && f.t > .04 && _t.z < h.z)) lift(f, p >= duty ? max(.05, rem) : .11, lh); else if (climbing && abs(_t.y) > .12) lift(f, .06, .03); }
        if (f.mode === 1) { f.tr = p >= duty && p < .985 ? rem : min(f.tr, .05); }
      } else if (f.mode === 0) {
        if (c.slip > 0) { f.p.x += vx * dt * .8; f.p.z += vz * dt * .8; }
        toW(_t, hx, 0, h.z - bk * .8); ground(gq, _t.x, _t.z); const e = hypot(gq.x - f.p.x, gq.z - f.p.z) + abs(gq.y - f.p.y) * 2 + max(0, 1 - f.h.dot(rF)) * .3; if (e > (stand ? .085 : .045) && e > we && f.t > .06) { we = e; worst = f; } if (urg > .5 && e > .05 && f.t > .05) { lift(f, .075, .03); }
      }
      if (f.mode === 1) {
        f.tr -= dt; const left = max(f.tr, 0), k = left <= 0 ? 1 : min(1, dt / (left + dt)); f.u += (1 - f.u) * k; if (left <= 0) f.u = 1;
        if (climbing) { const reach = vv * vT * .5 / sc; toW(f.b, hx, 0, h.z + reach); f.b.y += vy * left; const top = yOf(c.jump); if (f.b.y > top - .03) { f.b.y = top; f.b.x += wallX * .13; f.b.z += wallZ * .13; } }
        else if (c.state === 'climb') { const j = c.jump, top = yOf(j); if (f.fore) f.b.set(j.wx + wallX * .36 + rS.x * hx, top, j.wz + wallZ * .36 + rS.z * hx); else toW(f.b, hx, 0, h.z); }
        else { const a = yaw + broad + clamp(yawV * left, -.7, .7), s = sin(a), q = cos(a), r = moving ? vT * .5 : 0, z = h.z - bk * .8; const X_ = c.x + vx * (left + r) + (q * hx + s * z) * sc, Z_ = c.z + vz * (left + r) + (-s * hx + q * z) * sc; ground(gq, X_, Z_); f.b.set(gq.x, gq.y, gq.z); if (left < dt) { toL(_t, f.b); const ox = _t.x - hx, oz = _t.z - h.z, q = hypot(ox, oz) / (f.fore ? .235 : .31); if (q > 1) { toW(_w, hx + ox / q, _t.y, h.z + oz / q); ground(gq, _w.x, _w.z); f.b.set(gq.x, gq.y, gq.z); } } }
        const u = f.u, e = u * u * (3 - 2 * u); f.p.lerpVectors(f.a, f.b, e); const hh = f.lift * pow4(u) + max(0, (f.b.y - f.a.y)) * sin(PI * u) * .35; if (climbing || c.state === 'climb') f.p.addScaledVector(rU, hh); else f.p.y += hh; _n.set(0, 1, 0); if (climbing) _n.copy(rU); else if (c.state === 'climb') _n.copy(f.fore ? _n : rU); const kk = 1 - exp(-22 * dt); f.n.lerp(_n, kk).normalize(); _f.copy(rF).addScaledVector(f.n, -rF.dot(f.n)); if (_f.lengthSq() > .02) f.h.lerp(_f.normalize(), kk).normalize();
        if (u >= 1) plant(f);
      }
    }
    if (c.state === 'climb' && c.part === 2) for (const f of feet) if (f.mode === 0) { const top = yOf(c.jump); if (f.p.y < top - .02 && f.t > .05) { if (f.fore) lift(f, .08, .06); else if (c.pu > .3) f.free = 1; } }
    if (!moving && worst && busy < (urg > .3 || !stand ? 2 : 1)) lift(worst, clamp(.10 + we * .3, .11, .2) * (urg > .3 ? .6 : 1), .035 + we * .06);

    body(dt, t, c, moving);
  }
  const pow4 = u => { const a = sin(PI * min(1, u ** .85)); return a; };

  // ---- skeleton ------------------------------------------------------------------------------------------------------
  function body(dt, t, c, moving) {
    const x = X, a1 = ph * TAU, wide = build.wide * (1 + .10 * x[I.PF]), grounded = c.state !== 'air' && c.state !== 'climb'; void moving;
    // the trunk follows the ground under fore and hind paws
    { let f0 = 0, h0 = 0; if (grounded && !(c.hop > 0)) { f0 = ((feet[0].mode === 1 ? feet[0].b.y : feet[0].p.y) + (feet[1].mode === 1 ? feet[1].b.y : feet[1].mode === 2 ? feet[0].p.y : feet[1].p.y)) / 2 - c.y; h0 = ((feet[2].mode === 2 ? feet[3].p.y : feet[2].mode === 1 ? feet[2].b.y : feet[2].p.y) + (feet[3].mode === 2 ? feet[2].p.y : feet[3].mode === 1 ? feet[3].b.y : feet[3].p.y)) / 2 - c.y; } gF = damp(gF, clamp(f0 / sc, -.2, .32), 14, dt); gH = damp(gH, clamp(h0 / sc, -.2, .32), 14, dt); }
    let HY = x[I.HY] + gH, HZ = x[I.HZ] - x[I.BK], HX = x[I.HX], HP = x[I.HP] + (gF - gH) * .7, HW = x[I.HW] - yawV * .045 * gw, HR = x[I.HR], CY = x[I.CY] + gF, CZ = x[I.CZ] - x[I.BK], CX = x[I.CX], CP = x[I.CP] + (gF - gH) * .7, CW = x[I.CW] + yawV * .055 * gw, CR = x[I.CR], AR = x[I.AR], NP = x[I.NP], dpA = 0;
    HY += clamp(-acc, -8, 12) * .0035 * gw * (acc > 0 ? 1 : .6); CY += clamp(acc, -14, 10) * .0032 * gw; const bn = 1 + .35 * c.conf;
    { const w = gw * gW, s2 = cos(2 * (a1 - TAU * .30)); HY += .006 * w * s2; CY += .006 * w * cos(2 * (a1 - TAU * .52)); HW += .075 * w * cos(a1); HR += .055 * w * sin(a1 + .4); CW -= .05 * w * cos(a1 - 1.3); CR += .045 * w * sin(a1 - 1.0); HX += .010 * w * sin(a1 + .6); CX += .010 * w * sin(a1 - .9); NP -= .03 * w * cos(2 * (a1 - TAU * .5)); }
    { const w = gw * gT * bn, b = cos(2 * (a1 - TAU * .48)); HY += .017 * w * b; CY += .016 * w * b; HR += .035 * w * sin(a1); CR -= .035 * w * sin(a1); HW += .05 * w * cos(a1); CW -= .04 * w * cos(a1); NP -= .03 * w * b; }
    { const w = gw * gR, F = cos(a1 - TAU * .90), d = c.state === 'dash' ? .8 : 1; HZ += .080 * F * w * d; CZ -= .050 * F * w * d; AR += (.022 + .034 * F) * w * d; HP += (.08 + .34 * F) * w * d; CP -= (.05 + .22 * F) * w * d; CY += (.032 * sin(a1 - TAU * .16) + .008) * w * d; HY += .034 * sin(a1 - TAU * .60) * w * d; NP += .16 * F * w; dpA = -.03 * F * w; }
    { const b = sin(t * (2.1 + .5 * sp)) * .003 * (1 - gw); CY += b; } const breathe = 1 + (.018 + .012 * smooth(3, 6, sp)) * sin(t * (2.1 + 6 * smooth(2, 6, sp))) + (c.state === 'sleep' ? .02 * sin(t * 1.5) : 0);
    frame(HW, HP, HR, pS, pU, pF); frame(CW, CP, CR, cS, cU, cF); J.pel.set(HX, HY, HZ); J.che.set(CX, CY, CZ); off(J.l1, J.pel, pS, pU, pF, 0, O_L1.y, O_L1.z);
    { const A = J.l1, B = J.che, d = A.distanceTo(B); for (let i = 1; i < 3; i++) { const u = i / 3, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 1 - h0, h3 = u3 - u2, o = i === 1 ? J.l2 : J.th; o.set(0, 0, 0).addScaledVector(A, h0).addScaledVector(pF, h1 * d).addScaledVector(B, h2).addScaledVector(cF, h3 * d); o.y += AR * (i === 1 ? .95 : .88); } }
    off(J.n1, J.che, cS, cU, cF, 0, O_N1.y, O_N1.z);

    // ---- head: looks with quick saccades, stays level while the body works
    look(dt, t, c); const lk = clamp(x[I.LK], 0, 1), DW = x[I.DW] + lk * hy + yawV * .085 * gw * (1 - lk * .4), DP = clamp(x[I.DP] - .09 + lk * hp - x[I.HC] * x[I.RP] + dpA, -1.7, 1.5), dw = DW - CW * 1; NP += lk * hp * .25 - .5 * x[I.HC] * clamp(x[I.RP], -1, 1);
    const n1w = CW + clamp(dw, -2.4, 2.4) * .36, n2w = CW + clamp(dw, -2.4, 2.4) * .68, e1 = NP - .02, e2 = NP + .12; J.n2.set(J.n1.x + sin(n1w) * cos(e1) * L_N1, J.n1.y + sin(e1) * L_N1, J.n1.z + cos(n1w) * cos(e1) * L_N1); J.head.set(J.n2.x + sin(n2w) * cos(e2) * L_N2, J.n2.y + sin(e2) * L_N2, J.n2.z + cos(n2w) * cos(e2) * L_N2);
    frame(DW, DP, x[I.DR] + hy * lk * .08, hS, hU, hF);
    const B = (i, a, b, s, wx = 1, wy = wx) => bone(M[i], a, b, s, LEN[i], wx, wy, O, rS, rU, rF, sc);
    B(PEL, J.pel, J.l1, pS, wide); _a.copy(pS).lerp(cS, .33); B(LU1, J.l1, J.l2, _a, wide); _a.copy(pS).lerp(cS, .66); B(LU1 + 1, J.l2, J.th, _a, wide * (.5 + .5 * breathe)); B(THO, J.th, J.che, cS, wide * breathe); B(CHE, J.che, J.n1, cS, wide * (.5 + .5 * breathe));
    _a.copy(cS).lerp(hS, .35); const nw = build.neck * (1 + .12 * x[I.PF]); B(NK1, J.n1, J.n2, _a, nw); _a.copy(cS).lerp(hS, .7); B(NK2, J.n2, J.head, _a, nw); const hk = build.head; off(_b, J.head, hS, hU, hF, O_NOSE.x, O_NOSE.y * hk, O_NOSE.z * hk); B(HEAD, J.head, _b, hS, hk);
    off(_a, J.head, hS, hU, hF, O_JAW.x, O_JAW.y * hk, O_JAW.z * hk); { const j = clamp(x[I.JW], 0, 1) * .72, y = O_CHIN.y * cos(j) - O_CHIN.z * sin(j), z = O_CHIN.y * sin(j) + O_CHIN.z * cos(j); off(_b, _a, hS, hU, hF, 0, y * hk, z * hk); B(JAW, _a, _b, hS, hk); }
    ears(dt, t, c, B);

    // ---- legs
    for (const f of feet) {
      const o = LEG[f.l], s = f.s; toL(_t, f.p); dirL(_n, f.n); dirL(_f, f.h); _f.addScaledVector(_n, -_f.dot(_n)).normalize(); const swing = f.mode === 1, free = f.mode === 2, u = swing ? f.u : 0;
      f.q.set(0, 0, 0); if (!free) { // out of reach: shoulder blade / hip gives a little, then the paw follows
        const _t0x = _t.x, _t0y = _t.y, _t0z = _t.z, top = f.fore ? off(_a, J.che, cS, cU, cF, s * (O_SC.x + SCAP.x), O_SC.y + SCAP.y * cos(f.sca) + SCAP.z * sin(f.sca), O_SC.z + SCAP.z * cos(f.sca) - SCAP.y * sin(f.sca)) : off(_a, J.pel, pS, pU, pF, s * O_HIP.x, O_HIP.y, O_HIP.z), m = (f.fore ? L_HUM + L_RAD + L_MCP : L_FEM + L_TIB + L_MTT * .9) * 1.10, d = _t.distanceTo(top); g_ = min(max(0, d - m), .065), far = d > m + .05 && !swing; f.ov = d / m; f.q.copy(_t).sub(top).multiplyScalar(g_ / d); if (d > m + g_) _t.sub(top).multiplyScalar((m + g_) / d).add(top); if (far && f.t <= 0) { const h = top.y - _t0y, r = sqrt(max(0, (m + .045) ** 2 - h * h)), e = hypot(_t0x - top.x, _t0z - top.z), k = e > r ? r / e : 1; toW(_w, top.x + (_t0x - top.x) * k, _t0y, top.z + (_t0z - top.z) * k); if (ground(gq, _w.x, _w.z), 1) f.p.set(gq.x, gq.y, gq.z); toL(_t, f.p); f.q.copy(_t).sub(top); const n = f.q.length(); f.q.multiplyScalar(max(0, min(.065, n - m)) / n); }
      }
      _w.copy(_t).addScaledVector(_n, BALL); // ball of the paw
      if (f.fore) {
        const rz = _t.z - CZ - .065, ang = clamp(rz * .95, -.55, .75), load = swing || free ? -.35 : 1; f.scl = damp(f.scl, load * (.55 + .45 * cos(clamp(rz * 5, -1.5, 1.5))), 16, dt); f.sca = damp(f.sca, ang, 26, dt);
        const li = (.012 + .034 * x[I.SL] + .020 * gw * gW) * f.scl + .012 * x[I.SL], z0 = O_SC.z - .02 * f.sca; off(_a, J.che, cS, cU, cF, s * O_SC.x, O_SC.y + li, z0).add(f.q); const ca = cos(f.sca), sa = sin(f.sca); off(_b, _a, cS, cU, cF, s * SCAP.x, SCAP.y * ca + SCAP.z * sa * 1, SCAP.z * ca - SCAP.y * sa);
        let be = clamp(.33 + 1.15 * rz + x[I.FB] * 1.25, -.55, 1.5); if (swing) be = lerp(be, -1.05, sin(PI * min(1, u ** .8)) * (gR * .3 + .7)); else if (free) be = f.free === 2 ? -.75 : c.state === 'air' ? lerp(-.9, .1, smooth(.4, .8, c.jt)) : c.state === 'hiss' || c.state === 'warn' ? .5 : .2; f.be = damp(f.be, be, 32, dt); f.to = damp(f.to, swing ? .75 * sin(PI * u) : free ? .45 : 0, 26, dt);
        shaft(f, _b, L_MCP, L_HUM + L_RAD); _k.set(s * (.22 + .35 * x[I.SL]), .15 * x[I.SL], -1); ik(_b, _c, L_HUM, L_RAD, _k, _elb);
        B(o, _a, _b, cS); B(o + 1, _b, _elb, cS); B(o + 2, _elb, _c, cS); _a.crossVectors(_n, _f); B(o + 3, _c, _w, _a); _b.copy(_w).addScaledVector(_f, TOE * cos(f.to)).addScaledVector(_n, -.004 - TOE * sin(f.to)); B(o + 4, _w, _b, _a);
      } else {
        off(_a, J.pel, pS, pU, pF, s * O_HIP.x, O_HIP.y, O_HIP.z).add(f.q); const rz = _t.z - _a.z + .015;
        let be = lerp(clamp(.55 + 1.25 * rz, -.5, 1.2), 1.40, x[I.HB]); if (swing) be += (.45 + .15 * gR) * bell(.3, 1, u) - (.25 + .75 * gR) * bell(-.25, .5, u); else if (free) be = c.state === 'air' ? lerp(-.55, .9, smooth(.1, .5, c.jt)) : f.lp.z < -.5 ? -.9 : .6; f.be = damp(f.be, be, 30, dt); f.to = damp(f.to, swing ? .6 * sin(PI * u) : free ? (f.lp.z < -.5 ? 1.1 : .5) : 0, 26, dt);
        shaft(f, _a, L_MTT, L_FEM + L_TIB); _k.set(s * x[I.KO], .15 * x[I.KO], 1); ik(_a, _c, L_FEM, L_TIB, _k, _elb);
        B(o, _a, _elb, pS, 1 + .06 * (wide - 1)); B(o + 1, _elb, _c, pS); _a.crossVectors(_n, _f); B(o + 2, _c, _w, _a); _b.copy(_w).addScaledVector(_f, TOE * cos(f.to)).addScaledVector(_n, -.004 - TOE * sin(f.to)); B(o + 3, _w, _b, _a);
      }
      toW(out.paws[f.l], _w.x, _w.y, _w.z); f.w.copy(out.paws[f.l]);
    }
    tails(dt, t, c, B, grounded);
    toW(out.chest, J.che.x, J.che.y, J.che.z); off(_a, J.head, hS, hU, hF, 0, .03, .06); toW(out.head, _a.x, _a.y, _a.z); G.mesh.boundingSphere.center.set(c.x, c.y + .4, c.z);
    // eyes
    blink -= dt; if (blink < 0) { blink = 1.6 + 4 * rnd(t * 7.3 + seed); lid = 1; } lid = max(0, lid - dt * 6.5); const E = U.uEye.value; E.x = clamp(x[I.LD], 0, 1.15) * (1 - sin(PI * min(1, lid)) * .97); E.y = clamp(x[I.PU] * (1 + .1 * wob(t, seed)), .1, .85); E.z = clamp((ly - hy) * .3, -.2, .2); E.w = clamp((lp - hp) * .3, -.15, .15);
    dirW(_a, hF); const fc = _a.dot(CAM_V); U.uShine.value.set(.16 + .4 * smooth(.2, .8, fc), smooth(.62, .95, fc) * .5);
  }
  const _elb = vec(), dirW = (o, p) => o.set(rS.x * p.x + rU.x * p.y + rF.x * p.z, rS.y * p.x + rU.y * p.y + rF.y * p.z, rS.z * p.x + rU.z * p.y + rF.z * p.z);
  /** wrist or hock (_c) above the ball of the paw (_w): leans by f.be, and rises toward the leg when that would not reach */
  function shaft(f, top, len, reach) { const cb = cos(f.be), sb = sin(f.be); _d.set(_n.x * cb - _f.x * sb, _n.y * cb - _f.y * sb, _n.z * cb - _f.z * sb); _c.copy(_w).addScaledVector(_d, len); if (_c.distanceTo(top) > reach * .985) { _e.subVectors(top, _w).normalize(); for (let k = .2; k <= 1.001; k += .2) { _c.copy(_w).addScaledVector(_x.copy(_d).lerp(_e, k).normalize(), len); if (_c.distanceTo(top) <= reach * .985) break; } } }

  function look(dt, t, c) {
    sacT -= dt; let ty = 0, tp_ = 0, on = false; const L = c.look, q = sp < .3 && (c.state === 'move' || c.state === 'act' || c.state === 'rest');
    if (L) { const dx = L.x - out.head.x, dy = L.y - out.head.y, dz = L.z - out.head.z; _a.set(dx, dy, dz); dirL(_b, _a); const y = atan2(_b.x, _b.z), d = hypot(_b.x, _b.z); if (abs(y) < 2.1 && d > .25) { ty = clamp(y, -1.25, 1.25); tp_ = clamp(atan2(_b.y, d), -.75, .7); on = true; if (sp > 1.2) { ty *= .55; tp_ *= .5; } if (q && sin(t * .9 + seed) + sin(t * .37) > 1.1) on = false; } }
    if (!on) { if (sacT < 0) { const s = floor(t * 3) + seed, big = c.act === 'look' ? 1.15 : q ? .75 : .16; idleY = (rnd(s) * 2 - 1) * big; idleP = (rnd(s + 9) - .55) * .45 * (q ? 1 : .3); sacT = q ? .5 + 1.3 * rnd(s + 4) : .6 + rnd(s); ly = idleY; lp = idleP; } } else if (hypot(ty - ly, tp_ - lp) > .14 || sacT < 0) { ly = ty; lp = tp_; sacT = .35; }
    const w = 19, e = exp(-w * dt); let d = hy - ly, j = lyV + w * d; hy = ly + (d + j * dt) * e; lyV = (lyV - j * w * dt) * e; d = hp - lp; j = lpV + w * d; hp = lp + (d + j * dt) * e; lpV = (lpV - j * w * dt) * e;
  }
  const { floor } = Math, es = [{ y: 0, f: 0, r: 0 }, { y: 0, f: 0, r: 0 }], _ed = vec(), _ef = vec(), _es = vec();
  function ears(dt, t, c, B) {
    flT -= dt; if (flT < 0) { flT = .7 + 3 * rnd(t * 3.1 + seed); flick[rnd(t + seed) > .5 ? 1 : 0] = 1; } let side = 0; if (c.look) { _a.set(c.look.x - out.head.x, 0, c.look.z - out.head.z); dirL(_b, _a); side = angDiff(X[I.DW] + hy, atan2(_b.x, _b.z)); }
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, e = es[i], R0 = EAR[i], own = side * s > 0 ? clamp(abs(side), 0, 1.6) : 0; flick[i] = max(0, flick[i] - dt * 5); const tw = sin(PI * flick[i]) * .5, back = clamp(X[I.EB] + own * .55 + .12 * wob(t * 1.4, i * 3 + seed) + tw, -.4, 1.4), flat = clamp(X[I.EF], 0, 1); e.y = damp(e.y, back, 18, dt); e.f = damp(e.f, flat, 22, dt);
      // ear direction: upright -> spread and laid back; the opening turns outward and back
      const f = e.f, b = e.y; _ed.set(lerp(R0.d.x, s * .86, f), lerp(R0.d.y, .22, f), lerp(R0.d.z, -.52, f)); _ed.x += s * (.10 * b + .25 * X[I.EO]); _ed.z -= .30 * b * (1 - f); _ed.normalize(); const a = s * (.9 * b * (1 - .4 * f)); _ef.set(R0.f.x * cos(a) + R0.f.z * sin(a), lerp(R0.f.y, -.35, f), R0.f.z * cos(a) - R0.f.x * sin(a)); _es.crossVectors(_ef, _ed).negate().normalize(); const le = R0.l * build.ear[i] * build.head;
      off(_a, J.head, hS, hU, hF, s * O_EAR.x * build.head, (O_EAR.y - .012 * f) * build.head, O_EAR.z * build.head); _b.copy(_a).addScaledVector(hS, _ed.x * le).addScaledVector(hU, _ed.y * le).addScaledVector(hF, _ed.z * le); _c.set(0, 0, 0).addScaledVector(hS, _es.x).addScaledVector(hU, _es.y).addScaledVector(hF, _es.z); B(EARL + i, _a, _b, _c, build.head);
    }
  }
  function tails(dt, t, c, B, grounded) {
    const x = X, am = x[I.TA], tw = x[I.TT], f = lerp(1.6, 4.4, smooth(.2, .6, am)) + (gw > .5 ? 1.5 : 0); wag += f * dt; let el = x[I.TB] + clamp(x[I.HP], -.5, .5) * .3, yw = x[I.TW] + x[I.HW] * .9 + PI, side; const gs = gw * (gW * .10 + gT * .07) * sin(ph * TAU - .6), gu = gw * gR * .28 * sin(ph * TAU - 2.2), puff = 1 + x[I.TP] * 1.05, flr = grounded ? c.y + (c.hop || 0) : -99;
    off(tp, J.pel, pS, pU, pF, 0, O_TAIL.y, O_TAIL.z); ts.copy(pS); toW(_w, tp.x, tp.y, tp.z);
    for (let i = 0; i < NT; i++) {
      const k = i / (NT - 1); if (i) { el += (i < 5 ? x[I.TC] : x[I.TD]) + gu * (.25 - .35 * k) * .5; yw += x[I.TK] + am * .55 * cos(wag - i * .55) * (.4 + .6 * k); if (i > 5) { yw += tw * .30 * sin(t * 7.3 + sin(t * 2.1) * 2) * smooth(-.3, .4, sin(t * 1.3 + seed)); el += tw * .10 * sin(t * 5.1); } } else { el += gu * .5; yw += am * .8 * sin(wag) + gs * 2 - yawV * .05; } if (i && i < 4) yw += gs;
      _a.set(sin(yw) * cos(el), sin(el), cos(yw) * cos(el)); dirW(_b, _a); const d = tail[i]; if (fresh) d.copy(_b); else { const r = c.state === 'sleep' ? 6 : lerp(24, 9.5, k); d.lerp(_b, 1 - exp(-r * dt)); if (d.lengthSq() < 1e-4) d.copy(_b); d.normalize(); }
      // lies on the ground instead of sinking in
      const L = R.TS * sc, y = _w.y + d.y * L, lo = flr + .034 * sc * (1 + .4 * x[I.TP]); if (y < lo) { d.y = clamp((lo - _w.y) / L, -1, 1); const h = hypot(d.x, d.z) || 1e-4, n = sqrt(max(.02, 1 - d.y * d.y)); d.x *= n / h; d.z *= n / h; }
      _w.addScaledVector(d, L); dirL(_a, d); tl.copy(tp).addScaledVector(_a, R.TS); ts.addScaledVector(_a, -ts.dot(_a)); if (ts.lengthSq() < .01) ts.set(1, 0, 0); ts.normalize(); const pw = puff * (1 - .25 * x[I.TP] * (k > .8 ? 1 : 0)); B(TAIL + i, tp, tl, ts, pw); tp.copy(tl);
    }
  }
  return { G, out, feet, X, T, I, get phase() { return ph; }, get speed() { return sp; }, J, clear() { fresh = true; G.mesh.visible = false; out.step.length = 0; shake = 0; wetP = 0; }, update(dt, t, c, nv) { G.mesh.visible = true; update(dt, t, c, nv); fresh = false; }, hide() { G.mesh.visible = false; out.step.length = 0; fresh = true; }, dispose() { G.dispose(); } };
}

// ---- hero and rivals -------------------------------------------------------------------------------------------------
const entity = o => ({ hero: false, x: 0, y: 0, z: 0, gy: 0, face: 0, state: 'move', st: 0, dur: .1, act: null, actT: 2, jump: null, jt: 0, part: 0, pu: 0, crouch: 0, low: false, stalk: false, balance: false, slip: 0, wet: 0, mood: 'calm', look: null, hop: 0, nibble: 0, hard: false, conf: 0, broad: 0, near: 9, ...o });
const KEYS = ['x', 'y', 'z', 'gy', 'face', 'state', 'st', 'dur', 'act', 'actT', 'jump', 'jt', 'part', 'pu', 'crouch', 'low', 'stalk', 'balance', 'slip', 'wet', 'mood', 'look', 'hop', 'nibble', 'hard'];
export function createCats(scene) {
  const hero = makeCat(scene, 'hero', { size: 1, wide: 1, neck: 1.06, head: 1.09, ear: [1, 1], seed: 1, hairs: true }), he = entity({ hero: true }), pool = [], used = new Map();
  const get = q => { const co = (q.coat ?? 0) % 5; let r = pool.find(p => !p.q && p.coat === co); if (!r) { r = { coat: co, q: null, e: entity({ conf: .5 }), look: { x: 0, y: .6, z: 0 }, cat: makeCat(scene, co, { size: [1.05, 1.1, 1.07, 1.03, 1.0][co], wide: [1.16, 1.24, 1.12, 1.08, 1.04][co], neck: [1.18, 1.3, 1.1, 1.08, 1][co], head: [1.16, 1.22, 1.12, 1.12, 1.08][co], ear: [[1, .72], [.82, .82], [.95, 1], [.9, .9], [1.05, .8]][co], seed: 3 + co * 1.7, hairs: false }) }; pool.push(r); } r.q = q; r.cat.clear(); used.set(q, r); return r; };
  return {
    out: hero.out, hero, pool,
    update(dt, t, sim) {
      const c = sim.cat, nav = sim.level && sim.level.nav && sim.level.nav.ground ? sim.level.nav : null; if (!c) { hero.hide(); return; }
      if (c.hidden) hero.hide(); else { for (const k of KEYS) if (c[k] !== undefined) he[k] = c[k]; const a = c.abil; he.conf = clamp(a ? (a.stamina + a.leap + a.nerve + a.scent) / 9 : .2, 0, 1); hero.update(dt, t, he, nav); }
      const list = sim.cats || []; for (const r of pool) if (r.q && !list.includes(r.q)) { used.delete(r.q); r.cat.hide(); r.q = null; }
      for (const q of list) {
        const d = hypot(q.x - c.x, q.z - c.z); let r = used.get(q); if (d > 20 || q.state === 'gone') { if (r) { r.cat.hide(); r.q = null; used.delete(q); } continue; } if (!r) r = get(q); const e = r.e; e.x = q.x; e.y = e.gy = q.y || 0; e.z = q.z; e.face = q.face; e.near = d; e.st = q.t; r.look.x = c.x; r.look.y = c.y + .6; r.look.z = c.z; e.look = d < 7 ? r.look : null; e.act = null; e.broad = 0; e.mood = 'calm'; e.st = q.t; e.actT = 6;
        if (q.state === 'warn') { e.state = 'warn'; e.broad = 1.05; e.mood = 'scared'; } else if (q.state === 'leave') { e.state = 'move'; e.mood = 'proud'; } else if (q.act === 'loaf') e.state = 'rest'; else { e.state = 'act'; e.act = q.act === 'groom' && d < 4.5 ? 'sit' : q.act || 'sit'; }
        r.cat.update(dt, t, e, nav);
      }
    },
    clear() { hero.clear(); for (const r of pool) { r.cat.hide(); r.q = null; } used.clear(); },
    dispose() { hero.dispose(); for (const r of pool) r.cat.dispose(); },
  };
}
