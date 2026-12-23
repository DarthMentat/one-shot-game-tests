// The last lamplighter: posture, movement, clothes in the wind, the swinging lantern. Everything is solved every frame in his own space:
// feet stay planted in the world until they step, hands reach for what they hold, coat, scarf, satchel and lantern are small physical bodies.
import { THREE, patchMaterial, addOutline, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';
import { NB, PEL, CHE, HED, UAL, HAL, UAR, THL, SHL, FTL, THR, SK, NSK, BAG, TA1, TA2, POL, HTB, SPA, CAN, WFL, COG, HPX, GRIP, HIPY, ANK, L1, L2, ARM, FORE, HEMY, SKR, panelA, BAGP, TAILP, TAILL, REST, FLAME_Y, poleLen, lanternScale, manModel, lanternModel } from './man_body.js';

const { sin, cos, abs, max, min, hypot, sqrt, floor, exp, PI, atan2 } = Math, V3 = THREE.Vector3, M4 = THREE.Matrix4;
const frac = x => x - floor(x), hash = n => frac(sin(n * 127.1 + 311.7) * 43758.5453), ease = u => u * u * (3 - 2 * u), bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
/** holds a value for a while, then turns to the next one: glances, shifts of weight */
const glance = (t, per, s, q = .16) => { const k = floor(t / per), u = smooth(0, q, t / per - k); return lerp(hash(k - 1 + s), hash(k + s), u) * 2 - 1; };
const wave = (t, s) => sin(t * 1.3 + s) * .5 + sin(t * 2.17 + s * 2.3) * .3 + sin(t * 3.71 + s * 4.1) * .2;
/** keyframes kf(t, t0, v0, t1, v1, ...) without allocation */
function kf(t, t0, v0) { const n = arguments.length; if (t <= t0) return v0; for (let i = 3; i < n; i += 2) if (t < arguments[i]) return lerp(arguments[i - 1], arguments[i + 1], ease((t - arguments[i - 2]) / (arguments[i] - arguments[i - 2]))); return arguments[n - 1]; }

// ------------------------------------------------------------ material
function manMaterial(glow, soft) {
  const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }), { rim: { color: 0x9db8ec, strength: .55, power: 2.3 } }), base = m.onBeforeCompile;
  m.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uGlow = glow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMt; varying vec4 vBp;').replace('#include <color_vertex>', '#include <color_vertex>\nvBp = vec4(position, aMt);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vBp; uniform float uGlow;
      float ph3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float pn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(ph3(i),ph3(i+vec3(1,0,0)),f.x),mix(ph3(i+vec3(0,1,0)),ph3(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph3(i+vec3(0,0,1)),ph3(i+vec3(1,0,1)),f.x),mix(ph3(i+vec3(0,1,1)),ph3(i+vec3(1,1,1)),f.x),f.y),f.z); }
      #define IS(n) (1.-step(.5,abs(vBp.w-n)))`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mGlow = IS(1.), mMetal = IS(2.), mLea = IS(3.), mCloth = IS(0.);
        diffuseColor.rgb *= mix(1., .82+.22*pn3(vBp.xyz*5.)+.2*pn3(vBp.xyz*vec3(24.,17.,24.)), mCloth) * mix(1., .8+.4*pn3(vBp.xyz*9.), max(mLea, mMetal*.7)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.05,.02), mGlow);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor,.62,mLea),.36,mMetal);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = .3*mMetal;')
      .replace('#include <opaque_fragment>', `{ float nz = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*vec3(.10,.115,.14)*(.35+.65*nz);
        float l = dot(outgoingLight, vec3(.3,.55,.15)); outgoingLight *= 1./(1.+${soft.toFixed(2)}*max(0.,l-.32)); // held close to a lamp cloth must not burn out
        outgoingLight += mGlow*uGlow*mix(vec3(1.7,.62,.12), vec3(3.4,2.3,1.05), pow(nz,2.2)); }\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'lamplighter' + soft; return m;
}

// ------------------------------------------------------------ pose = named numbers in his own space (feet y 0, front +z, left +x)
// p* pelvis offset + rotation, c* chest, h* head (relative to the heading), l*/r* hands: grip position, f = fingers (added to the direction of the forearm), t = thumb, p = elbow, sp = 1: moves with the chest
// a*/b* left/right foot home (x, z, yaw, p heel up, y lift), t* axis of the pole in the hand, tsp = turns with the chest, pg = distance butt -> hand, pb pole slung on the back, pl pole leaning on the shoulder (ex, ez its foot) or, at a shelter, on the edge of its roof
// aim = pole tip on the target; lg lantern on the ground, lb on the belt, gr = left hand holds on to the lantern; sn spanner (u* its axis), cn oil can, (v* its axis, o* its spout); ht hat in the hand; yw turn, fw way forward from where the sim has him; air = both feet carried along
const D = { px: 0, py: 0, pz: 0, prx: 0, pry: 0, prz: 0, crx: 0, cry: 0, crz: 0, hrx: 0, hry: 0, hrz: 0, lx: .5, ly: 1.5, lz: .4, lfx: 0, lfy: -.5, lfz: .8, ltx: 0, lty: .1, ltz: 1, lpx: .8, lpy: -.3, lpz: -.6, lsp: 0, rx: -.5, ry: 1.6, rz: .2, rfx: 0, rfy: -.4, rfz: .9, rtx: 0, rty: 1, rtz: 0, rpx: -.8, rpy: -.3, rpz: -.6, rsp: 0,
  ax: .13, az: .05, aw: .22, ap: 0, ay: 0, bx: -.13, bz: -.03, bw: -.26, bp: 0, by: 0, tx: 0, ty: 1, tz: 0, tsp: 0, pg: 1.6, pb: 0, pl: 0, ex: -.5, ez: .16, aim: 0, lg: 0, lb: 0, gr: 0, sn: 0, ux: 0, uy: 1, uz: 0, cn: 0, vx: 0, vy: 1, vz: 0, ox: 0, oy: 0, oz: 1, ht: 0, yw: 0, fw: 0, air: 0, sh: 0 };
const KEYS = Object.keys(D), NK = KEYS.length, mk = () => ({ ...D });
const L = (T, x, y, z, sp = 0) => { T.lx = x; T.ly = y; T.lz = z; T.lsp = sp; }, R = (T, x, y, z, sp = 0) => { T.rx = x; T.ry = y; T.rz = z; T.rsp = sp; };
const Lf = (T, x, y, z, a, b, c) => { T.lfx = x; T.lfy = y; T.lfz = z; T.ltx = a; T.lty = b; T.ltz = c; }, Rf = (T, x, y, z, a, b, c) => { T.rfx = x; T.rfy = y; T.rfz = z; T.rtx = a; T.rty = b; T.rtz = c; };
const Lp = (T, x, y, z) => { T.lpx = x; T.lpy = y; T.lpz = z; }, Rp = (T, x, y, z) => { T.rpx = x; T.rpy = y; T.rpz = z; };
const axis = (T, x, y, z, pg) => { const l = hypot(x, y, z) || 1; T.tx = x / l; T.ty = y / l; T.tz = z / l; if (pg != null) T.pg = pg; };
const feet = (T, ax, az, bx, bz, aw = .2, bw = -.2) => { T.ax = ax; T.az = az; T.aw = aw; T.bx = bx; T.bz = bz; T.bw = bw; };
const mixP = (O, A, B, k) => { if (k <= 0) { if (O !== A) for (let i = 0; i < NK; i++) O[KEYS[i]] = A[KEYS[i]]; } else for (let i = 0; i < NK; i++) { const n = KEYS[i]; O[n] = A[n] + (B[n] - A[n]) * k; } };
/** pole as a staff: butt on the ground at x, z */
const staff = (T, x, z) => axis(T, T.rx - x, T.ry, T.rz - z, hypot(T.rx - x, T.ry, T.rz - z));
/** the lantern arm: c.az = direction round the body (from the front toward the left), chosen so that the camera sees the light */
function lampArm(T, c, y, r, sp = 0) { const a = c.az; L(T, .1 + r * sin(a), y, .02 + r * cos(a), sp); Lf(T, .1 * sin(a), -.35, .7, .2, .1, 1); Lp(T, .28, -1, -.45); }

const S_ = mk(), W_ = mk(), Q_ = mk();
/** what the right arm does with the pole: over the shoulder, a staff, trailed at a run, held out against something */
const ONSHOULDER = (T, c) => { R(T, -.35, 1.66, .4, 1); axis(T, .06, .66, -.72, .92); T.tsp = 1; Rf(T, .15, .3, .5, 0, 1, 0); Rp(T, -.3, -.95, .0); };
const TRAIL = (T, c) => { R(T, -.47, 1.3 + .05 * c.C2, .08 - .1 * c.C, .4); axis(T, -.1, .3 + .05 * c.C2, -.92, 1.42); T.tsp = .3; Rf(T, 0, -.5, .3, 0, 0, 1); Rp(T, -.6, .1, -1); };
const GUARD = (T, c) => { R(T, -.34, 1.44, .44, .3); axis(T, .1, .86, .46, 1.02); T.tsp = 0; Rf(T, .2, 0, .8, 0, 1, 0); Rp(T, -.8, -.4, -.5); };

function stand(T, c) {
  const { t, s, wary: w, calm: k } = c, g = glance(t, 5.6, s, .2), br = sin(t * 1.55 + s), gz = .6 * glance(t, 3.1, s + 7, .13);
  T.px = .055 * g; T.prz = .04 * g; T.crz = -.055 * g; T.pry = .06 * g - .05; T.cry = .1 * gz; T.crx = .09 + .012 * br - .06 * k + .16 * w; T.prx = .03 * w; T.py = -.016 - .006 * br - .06 * w; T.sh = .012 * br + .035 * w; T.hry = gz; T.hrx = -.02 + .05 * glance(t, 3.7, s + 3) - .05 * k + .04 * w; T.hrz = .05 * glance(t, 4.3, s + 11);
  feet(T, .14 + .02 * w, .07 + .1 * w, -.14 - .02 * w, -.04 - .1 * w, .24, -.34);
  lampArm(T, c, 1.5 + .012 * br - .1 * k + .22 * w, .62 - .08 * k + .04 * w); R(T, -.52, 1.63 - .1 * k, .2); staff(T, -.6, .3); Rf(T, 0, -.1, 1, 0, 1, 0); Rp(T, -.3, -1, -.45);
  // now and then he looks after the flame
  const q = (t + s * 3) % 12.5, l = bump(6, 6.8, 8.9, 9.7, q) * c.still * (1 - w); if (l > 0) { L(T, lerp(T.lx, .2, l), lerp(T.ly, 1.98, l), lerp(T.lz, .52, l)); T.hry = lerp(T.hry, .34, l); T.hrx = lerp(T.hrx, .2, l); T.crx += .05 * l; T.hrz = lerp(T.hrz, .1, l); }
  if (w > .01) { Object.assign(Q_, T); GUARD(Q_, c); mixP(T, T, Q_, w); }
}
function walk(T, c) {
  const { ph, spd: v, wary: w, calm: cm, run: r, s, t } = c, a = TAU * ph, C = cos(a), S = sin(a), k = clamp(v / 2.9, .25, 1.15), b2 = cos(2 * a - r * 2.1); c.C = C; c.C2 = b2;
  T.pry = -.13 * C * k * (1 + .3 * r); T.cry = .15 * C * k * (1 + .5 * r); T.prz = .05 * S * k; T.crz = -.055 * S * k; T.px = .03 * S * (1 - .5 * r); T.py = -.045 - .028 * b2 * k - r * (.03 + .065 * b2) - .05 * w; T.crx = .085 * k + .02 * b2 * k + .24 * r + .15 * w - .05 * cm; T.prx = .03 * k + .15 * r + .03 * w; T.sh = .035 * w + .02 * r;
  T.hrx = -.06 - .12 * r - .04 * cm; T.hry = .34 * glance(t, 2.9, s + 5) * (1 - .7 * r); T.hrz = .02 * S;
  lampArm(T, c, 1.52 - .1 * cm + .2 * w + .08 * r + .018 * b2 * k, .63 + .06 * r); const sw = -.09 * C * k; T.lz += sw; T.ly += abs(sw) * .15; T.lsp = .25;
  ONSHOULDER(T, c); T.ry += .012 * b2; if (r > .01) { Object.assign(Q_, T); TRAIL(Q_, c); mixP(T, T, Q_, r); } if (w > .01) { Object.assign(Q_, T); GUARD(Q_, c); Q_.rz -= .05 * C; mixP(T, T, Q_, w * (1 - r)); }
}
/** narrow planks: arms out, the pole across, small careful steps */
function balance(T, c) {
  const { t, ph, spd } = c, w = wave(t * 1.5, 2), u = wave(t * 1.9, 9), a = TAU * ph, m = min(1, spd);
  T.py = -.1 - .02 * cos(2 * a) * m; T.px = .02 * w; T.prz = .05 * w + .03 * sin(a) * m; T.crz = -.12 * w - .02 * sin(a) * m; T.crx = .12 + .03 * u; T.pry = T.cry = 0; T.hrx = .26; T.hry = .06 * u; T.hrz = .1 * w; T.sh = .03;
  L(T, .93, 1.76 + .16 * w, .16 + .05 * u); Lf(T, .4, -.2, .4, 0, .2, 1); Lp(T, 0, -.9, -.6); R(T, -.66, 1.66 - .16 * w, .36); axis(T, -.98, .1 - .2 * w, .06, 1.35); Rf(T, 0, -.3, .7, -1, 0, 0); Rp(T, -.2, -.9, -.6); T.tsp = 0; feet(T, .05, .17, -.05, -.15, .12, -.2);
}
/** creeping: knees bent, back low, the light tucked in, his eyes stay up */
function crouch(T, k) { if (k < .004) return; T.py -= .36 * k; T.pz -= .07 * k; T.prx += .16 * k; T.crx += .3 * k; T.hrx -= .3 * k; T.sh += .05 * k; T.ly -= .4 * k; T.lz += .1 * k; T.ry -= .36 * k; T.rz += .08 * k; }
/** lantern high over his head; he leans after the light */
function raised(T, c, r) {
  if (r < .004) return; const b = 1 + .3 * sin(min(1, r) * PI) * 0; L(T, lerp(T.lx, .4, r), lerp(T.ly, 2.84, r) * b, lerp(T.lz, .42, r), lerp(T.lsp, 0, r)); T.lfx = lerp(T.lfx, 0, r); T.lfy = lerp(T.lfy, .5, r); T.lfz = lerp(T.lfz, .3, r); T.lpx = lerp(T.lpx, .9, r); T.lpy = lerp(T.lpy, -.2, r); T.lpz = lerp(T.lpz, .35, r);
  T.crx += .1 * r; T.pz += .05 * r; T.crz -= .1 * r; T.cry -= .16 * r; T.prz += .03 * r; T.py += .02 * r; T.hrx -= .1 * r; T.az += .06 * r; T.bz -= .06 * r;
}

// ---- works. c.p = progress 0..1, c.st = seconds, c.te = seconds left, c.X/Y/Z = the lamp in his space, c.G = where the lantern stands
/** both hands needed: pole away (slung or leaning), the lantern set down (or hung on the belt) at the start and taken up again at the end */
function busy(T, c, where, pole = 'pb') {
  const { st, te } = c, on = smooth(.0, .26, st) * smooth(0, .24, te); T[pole] = on; if (where === 'hand') return on;
  const down = smooth(.05, .27, st) * smooth(.02, .22, te), free = smooth(.24, .4, st) * smooth(.2, .36, te); if (where === 'belt') T.lb = down; else T.lg = down; T.gr = 1 - free; const dip = where === 'ground' ? (1 - free) * down : 0; c.dip = dip; return on;
}
const stoop = (T, c, k = 1) => { const d = c.dip * k; if (d <= 0) return; T.py = lerp(T.py, -.4, d); T.crx = lerp(T.crx, .62, d); T.prx = lerp(T.prx, .3, d); T.crz = lerp(T.crz, -.3, d); T.cry = lerp(T.cry, .25, d); T.hry = lerp(T.hry, .7, d); T.hrx = lerp(T.hrx, .4, d); T.pz -= .1 * d; };
const ACTS = {
  light(T, c) {
    stand(T, c); const { p, X, Y, Z } = c, k = smooth(.02, .4, p) * (1 - smooth(.76, 1, p)), low = smooth(2.2, 1.4, Y), hi = smooth(3.2, 4.4, Y), touch = bump(.44, .61, .68, .84, p), dip = bump(.02, .2, .22, .44, p) * (1 - low);
    const hy = lerp(clamp(1.92 + (Y - 3) * .3, 1.7, 2.5), 1.5, low), hx = lerp(-.24, -.36, low), hz = lerp(.34, .3, low); R(T, lerp(T.rx, hx, k), lerp(T.ry, hy + .1 * touch * (1 - low) - .12 * dip, k), lerp(T.rz, hz + .06 * touch, k)); T.aim = smooth(.14, .46, p) * (1 - smooth(.72, .94, p)); c.short = 1 - smooth(.42, .605, p) + smooth(.69, .84, p); c.low = low;
    Rf(T, .1, lerp(-.1, .7, k * (1 - low)), .6, 0, 1, 0); Rp(T, lerp(-.75, -1, k), lerp(-.8, -.35, k), lerp(-.4, .15, k)); T.pg = lerp(T.pg, 1.05, k);
    feet(T, .19, .2, -.17, -.17, .16, -.42); T.py = -.03 - .09 * dip + .015 * touch * hi; T.pz = -.05 * dip + .05 * touch; T.ap = .02; T.bp = .34 * touch * hi; T.prx = .02; T.crx = lerp(.09, -.13, k * (1 - low)) + .1 * dip + .1 * low * k; T.cry = .2 * k; T.pry = .08 * k; T.crz = .09 * k * (1 - low); T.prz = -.03 * k; T.px = -.03 * k;
    const sat = bump(.66, .74, .9, 1, p); T.hry = lerp(T.hry, clamp(atan2(X, Z), -1, 1) * .8, max(k, sat)); T.hrx = lerp(T.hrx, lerp(-.62 - .08 * hi, .1, low), max(k, sat * .8)); T.hrz = .1 * sat; T.sh = .02 + .02 * touch - .03 * sat; T.crx -= .05 * sat;
    lampArm(T, c, lerp(1.5, 1.36, k), .66);
  },
  kneel(T, c) {
    stand(T, c); const on = busy(T, c, 'ground'), { st, te } = c, k = smooth(.02, .42, st) * smooth(0, .34, te), n = frac(max(0, st - .42) * 2.4), stroke = n < .6 ? ease(n / .6) : 1 - ease((n - .6) / .4);
    T.py = lerp(T.py, -.62, k); T.pz = lerp(T.pz, -.1, k); T.prx = .16 * k; T.pry = lerp(T.pry, .12, k); T.prz = T.crz = 0; T.crx = lerp(T.crx, .5 + .05 * stroke, k); T.cry = lerp(0, -.1 + .1 * stroke, k); T.hrx = lerp(T.hrx, .3, k); T.hry = lerp(T.hry, -.05, k); T.hrz = .1 * k * sin(st * 1.7); T.px = 0; feet(T, lerp(.14, .22, k), lerp(.07, .3, k), -.14, lerp(-.04, -.52, k), .18, -.1); T.bp = 1.2 * smooth(.15, .5, k);
    T.sn = on; const f = lerp(1.35, .12, stroke) * k + .5 * (1 - k); T.ux = -.06; T.uy = -sin(f); T.uz = cos(f); R(T, -.07, .52 + .37 * sin(f), .86 - .37 * cos(f)); Rf(T, .2, 0, .8, -1, .3, 0); Rp(T, -1, .1, -.4); L(T, .3, .6, .82); Lf(T, -.3, -.2, 1, 0, 1, 0); Lp(T, 1, -.1, -.4); stoop(T, c, 1 - k * .6);
  },
  valve(T, c) {
    stand(T, c); busy(T, c, 'ground'); const { p, st, te } = c, k = smooth(.08, .36, st) * smooth(0, .28, te), sw = c.sub === 'swivel', e = smooth(.1, .95, p), u = e * (sw ? 1 : 2.5) + .1; T.prz = T.crz = 0; T.pry = 0;
    if (sw) for (let i = 0; i < 2; i++) { const th = (i ? -.95 : .95) + lerp(.35, -.5, e), x = .37 * sin(th), z = 1.27 - .37 * cos(th); if (i) { R(T, x, 1.24, z); Rf(T, 0, .2, .9, 1, 0, .2); Rp(T, -1, -.3, -.3); } else { L(T, x, 1.24, z); Lf(T, 0, .2, .9, -1, 0, .2); Lp(T, 1, -.3, -.3); } }
    else for (let i = 0; i < 2; i++) { // hand over hand round the slanting wheel
      const q = frac(u + i * .5), g = q < .62, v = g ? q / .62 : 1 - ease((q - .62) / .38), th = (i ? -1.3 : 1.3) + lerp(.95, -.95, v), off = .03 + (g ? 0 : .13 * sin((q - .62) / .38 * PI)), x = .4 * sin(th), w = .4 * cos(th), y = 1.06 + .81 * w + .58 * off, z = .91 + .58 * w - .81 * off;
      if (i) { R(T, x, y, z); Rf(T, .1, 0, .9, cos(th), -sin(th), 0); Rp(T, -1, -.1, -.3); } else { L(T, x, y, z); Lf(T, -.1, 0, .9, -cos(th), sin(th), 0); Lp(T, 1, -.1, -.3); }
    }
    const a = u * TAU, h = sin(a * 2) * (sw ? 0 : 1); T.py = lerp(T.py, -.15 - .025 * h, k); T.pz = lerp(0, -.02 + .03 * h, k); T.prx = .2 * k; T.crx = lerp(T.crx, .36 + .05 * h, k); T.cry = (sw ? lerp(.22, -.3, e) : .16 * sin(a)) * k; T.crz = (sw ? lerp(-.12, .12, e) : -.11 * sin(a + .6)) * k; T.px = .045 * sin(a) * k; T.hrx = lerp(T.hrx, .2, k); T.hry = lerp(T.hry, .05, k); feet(T, .21, .26, -.2, -.3, .2, -.45); T.bp = .2 * k; stoop(T, c);
  },
  lever(T, c) {
    stand(T, c); busy(T, c, 'belt'); const { p, st, te } = c, k = smooth(.03, .26, st) * smooth(0, .22, te), h = smooth(.3, .85, p), f = bump(.26, .42, .62, .84, p); T.crz = T.prz = 0;
    if (c.sub === 'switchboard') { const a = lerp(1, .12, smooth(.4, .85, p)), y = 1.02 + .54 * cos(a), z = .93 - .54 * sin(a); R(T, -.8, y, z); Rf(T, -.1, .2, .9, .6, .6, 0); Rp(T, -.6, -.9, -.2); L(T, .34, 1.3, .78); Lf(T, 0, .8, .7, -1, .2, 0); T.py = lerp(T.py, -.2 + .15 * h, k); T.crx = lerp(T.crx, .22 - .1 * h, k); T.crz = (.16 - .05 * h) * k; T.cry = -.18 * k; T.px = -.14 * k; T.prz = .05 * k; T.hry = -.4 * k; T.hrx = (.1 - .2 * h) * k; feet(T, .16, .1, -.3, .04, .2, -.4); return; }
    const a = lerp(-.3, .31, h), y = .22 + 1.27 * cos(a), z = 1.05 - 1.27 * sin(a); L(T, .03, y - .02, z); R(T, -.06, y - .13, z + .03); Lf(T, -.4, .1, .9, 0, .4, 1); Rf(T, .4, .1, .9, 0, .4, 1); Lp(T, 1, -.4, -.3); Rp(T, -1, -.4, -.3); // reaches far out, then throws his weight back
    T.pz = lerp(0, lerp(.3, -.36, h), k); T.py = lerp(T.py, -.12 - .12 * f - .06 * h, k); T.prx = lerp(.3, -.1, h) * k; T.crx = lerp(T.crx, lerp(.44, -.02, h) - .12 * f, k); T.cry = -.1 * h * k; T.hrx = lerp(T.hrx, lerp(-.2, .14, h), k); T.hry = 0; T.hrz = .1 * f; T.sh = .05 * f; feet(T, .19, .42, -.19, -.36, .2, -.5); T.bp = .5 * (1 - h) * k; T.ap = -.12 * h * k;
  },
  spanner(T, c) {
    stand(T, c); const on = busy(T, c, 'ground'), { st, te } = c, k = smooth(.1, .42, st) * smooth(0, .32, te), n = frac(max(0, st - .42) * 2.1), s = n < .55 ? ease(n / .55) : 1 - ease((n - .55) / .45), a = lerp(.95, -.5, s); T.sn = on; T.prz = T.crz = 0;
    const y = 1.32, z = .92; T.ux = -.86 * cos(a) * -1; T.uy = -sin(a); T.uz = .35; R(T, -.06 - .32 * cos(a), y + .34 * sin(a), z - .16); Rf(T, .3, 0, .9, -.4, .5, 0); Rp(T, -1, -.3, -.3); L(T, .3, 1.5, .86); Lf(T, -.2, .3, 1, -.5, 1, 0); Lp(T, 1, -.4, -.3);
    T.py = lerp(T.py, -.12 - .05 * s, k); T.pz = -.06 * k; T.prx = .12 * k; T.crx = lerp(T.crx, .24 + .09 * s, k); T.cry = lerp(-.05, .12, s) * k; T.crz = .07 * s * k; T.hrx = lerp(T.hrx, .24, k); T.hry = lerp(T.hry, -.08, k); T.hrz = .08 * k * sin(st * 2.1); feet(T, .2, .25, -.19, -.24, .2, -.42); stoop(T, c);
  },
  pick(T, c) {
    stand(T, c); const b = sin(PI * clamp(c.p, 0, 1)) ** .8; T.pl = smooth(0, .1, c.st) * smooth(0, .12, c.te); T.ez = .2; T.ex = -.6; T.py = lerp(T.py, -.62, b); T.pz = -.16 * b; T.prx = .4 * b; T.crx = lerp(T.crx, .72, b); T.hrx = lerp(T.hrx, .4, b); T.hry = lerp(T.hry, 0, b); feet(T, .2, .24, -.17, -.2, .2, -.3); T.bp = .7 * b; R(T, lerp(-.3, -.05, b), lerp(1.4, .3, b), lerp(.4, .56, b)); Rf(T, .1, -.6, .3, 1, 0, .2); Rp(T, -1, .1, -.3); L(T, .62, lerp(1.5, 1.12, b), .42); T.crz = T.prz = 0;
  },
  open(T, c) {
    stand(T, c); const { p, st, te } = c, k = smooth(0, .22, st) * smooth(0, .2, te), o = smooth(.25, .6, p); T.pl = smooth(0, .16, st) * smooth(0, .16, te); R(T, lerp(-.3, -.12, k), lerp(1.3, lerp(.92, 1.42, o), k), lerp(.4, lerp(.76, .96, o), k)); Rf(T, .1, lerp(-.2, .5, o), .9, 1, 0, 0); Rp(T, -1, -.1, -.3);
    T.py = lerp(T.py, lerp(-.3, -.16, o), k); T.pz = -.14 * k; T.prx = .3 * k; T.crx = lerp(T.crx, lerp(.5, .42, o), k); T.hrx = lerp(T.hrx, .4, k); T.hry = 0; T.cry = .14 * k; feet(T, .19, .2, -.18, -.22, .2, -.35); L(T, lerp(T.lx, .42, k), lerp(T.ly, 1.9, k), lerp(T.lz, .66, k)); T.crz = T.prz = 0;
  },
  refill(T, c) {
    stand(T, c); const { p, st, te } = c, k = smooth(.02, .3, st) * smooth(0, .26, te), pour = bump(.26, .42, .76, .9, p); T.pl = smooth(0, .18, st) * smooth(0, .16, te); T.cn = smooth(.08, .2, st) * smooth(.04, .16, te);
    L(T, lerp(T.lx, .2, k), lerp(T.ly, 1.66, k), lerp(T.lz, .56, k)); Lf(T, -.6, 0, .7, .3, .2, 1); Lp(T, 1, -.5, -.3); R(T, lerp(-.42, -.22, k), lerp(1.3, 1.62 + .1 * pour, k), lerp(.3, .52, k)); Rf(T, .5, -.1, .7, 0, 1, 0); Rp(T, -1, -.2 + .5 * pour, -.2);
    T.vx = .9 * pour; T.vy = 1 - .6 * pour; T.vz = 0; T.ox = 1; T.oy = -.6 * pour; T.oz = .15; T.crx = lerp(T.crx, .2, k); T.hrx = lerp(T.hrx, .42, k); T.hry = lerp(T.hry, .12, k); T.hrz = -.12 * pour; T.cry = .06 * k; T.crz = T.prz = 0; feet(T, .17, .09, -.16, -.08, .25, -.35);
  },
  help(T, c) {
    stand(T, c); const { p, st, te } = c, k = smooth(.02, .42, st) * smooth(0, .34, te), u = smooth(.5, .82, p); T.pl = smooth(0, .22, st) * smooth(0, .18, te); R(T, lerp(-.35, -.1, k), lerp(1.4, lerp(1.0, 1.42, u), k), lerp(.4, lerp(.94, .72, u), k)); Rf(T, .1, .1, 1, .3, 1, 0); Rp(T, -.8, -.7, -.2);
    T.py = lerp(T.py, lerp(-.3, -.08, u), k); T.pz = lerp(0, lerp(-.12, -.1, u), k); T.prx = lerp(.26, .08, u) * k; T.crx = lerp(T.crx, lerp(.52, .22, u), k); T.hrx = lerp(T.hrx, lerp(.06, .16, u), k); T.hry = lerp(T.hry, 0, k); T.hrz = .14 * k * (1 - u) + .05 * sin(st * 5) * u * k; T.cry = .1 * k; T.crz = T.prz = 0; feet(T, .19, .24, -.18, -.26, .2, -.38); lampArm(T, c, lerp(1.5, 1.42, k), .7);
  },
  bench(T, c) {
    stand(T, c); busy(T, c, 'top'); const { st, te } = c, k = smooth(.05, .35, st) * smooth(0, .3, te), n = frac(max(0, st - .35) * 2.6), h = n < .35 ? 1 - ease(n / .35) : ease((n - .35) / .65); T.sn = k; R(T, -.12 - .05 * h, 1.45 + .2 * h, .74 - .06 * h); T.ux = .25; T.uy = .5 * h - .1; T.uz = .9; Rf(T, .2, -.1, 1, 0, 1, 0); Rp(T, -1, -.2, -.3); L(T, .16, 1.43, .78); Lf(T, -.7, -.2, .8, 0, .4, 1); Lp(T, 1, -.2, -.3);
    T.crx = lerp(T.crx, .34, k); T.prx = .08 * k; T.pz = -.04 * k; T.py = lerp(T.py, -.05, k); T.hrx = lerp(T.hrx, .4, k); T.hry = lerp(T.hry, 0, k); T.hrz = .1 * k * sin(st * 1.9); T.crz = T.prz = 0; T.cry = -.06 * h * k; feet(T, .17, .12, -.17, -.12, .2, -.3);
  },
  rest(T, c) {
    stand(T, c); const { st, te } = c; busy(T, c, 'ground', c.stove ? 'pb' : 'pl'); if (c.sub === 'shelter') T.pl = smooth(.06, .42, st) * smooth(.03, .38, te); T.prz = T.crz = 0; T.ex = -.62; T.ez = -.05;
    if (c.stove) { const k = smooth(.12, .7, st) * smooth(0, .42, te), r = sin(st * 6) * bump(1, 1.3, 2.1, 2.4, st); T.py = lerp(T.py, -.66, k); T.pz = -.2 * k; T.prx = .22 * k; T.crx = lerp(T.crx, .42, k); feet(T, lerp(.14, .2, k), .16, -.15, lerp(-.04, -.32, k), .25, -.25); T.bp = 1.05 * smooth(.2, .7, k); L(T, .15 - .06 * abs(r), .98 + .03 * r, .84); R(T, -.15 + .06 * abs(r), .98 - .03 * r, .84); Lf(T, 0, .7, .9, -1, .2, 0); Rf(T, 0, .7, .9, 1, .2, 0); T.hrx = lerp(T.hrx, .16, k); T.hry = lerp(T.hry, .05, k); stoop(T, c, 1 - k); }
    else { const k = smooth(.42, .85, st) * smooth(.12, .55, te), sg = bump(1.0, 1.5, 1.7, 2.3, st), tn = smooth(.05, .5, st) * smooth(.02, .5, te); T.yw = PI * tn; T.fw = c.seat * tn; T.py = lerp(T.py, -.56, k); T.pz = -.36 * k; T.prx = -.06 * k; T.crx = lerp(T.crx, .26 - .14 * sg, k) + .4 * bump(.35, .6, .65, .95, st) + .3 * bump(.1, .35, .4, .6, te); feet(T, .17, .16, -.17, .12, .2, -.2); L(T, .2, 1.02, .22); R(T, -.2, 1.02, .22); Lf(T, 0, -.2, 1, -1, 0, 0); Rf(T, 0, -.2, 1, 1, 0, 0); T.hrx = lerp(T.hrx, .22 - .4 * sg, k); T.hry = lerp(T.hry, .12, k); T.sh = .05 * sg * k; stoop(T, c, (1 - k) * .7); }
  },
  push(T, c) { stand(T, c); busy(T, c, 'belt'); const k = smooth(.05, .3, c.st) * smooth(0, .25, c.te); L(T, .26, 1.6, .8); R(T, -.26, 1.6, .8); Lf(T, 0, .8, .8, -1, .2, 0); Rf(T, 0, .8, .8, 1, .2, 0); T.crx = .36 * k; T.prx = .16 * k; T.py = -.14 * k; feet(T, .16, .1, -.16, -.45); T.bp = .5 * k; },
  raise(T, c) { stand(T, c); },
};
/** a quick hop to the side: a push, coat flying, feet landing wide */
function dodge(T, c) {
  const u = clamp(c.st / c.dur, 0, 1), { dx, dz } = c, a = bump(0, .22, .6, 1.02, u), g = smooth(.55, 1, u); stand(T, c); T.air = 1; T.py = -.16 + .3 * a - .12 * g; T.px = -dx * .06 * a + dx * .05 * g; T.pz = -dz * .06 * a; T.prz = -dx * .22 * a + dx * .1 * g; T.crz = dx * .34 * a - dx * .24 * g; T.prx = dz * .16 * a + .1; T.crx = .2 - dz * .2 * a + .16 * g; T.pry = dx * .1; T.cry = dx * .25 * a; T.hrx = 0; T.hry = dx * .5; T.hrz = -dx * .1; T.sh = .05;
  const lead = .34, trail = -.38; feet(T, .16 + (dx > 0 ? lead : trail * .5) * dx * a, .05 + dz * (.34 * a), -.16 + (dx < 0 ? -lead : -trail * .5) * -dx * -1 * a, -.05 + dz * (-.3 * a), .3, -.3); if (dx < 0) T.bx = -.16 + lead * dx * a; else T.bx = -.16 + trail * .4 * dx * a; T.ay = .16 * a + (dx > 0 ? .12 : -.02) * a; T.by = .16 * a + (dx < 0 ? .12 : -.02) * a; T.ap = .5 * a; T.bp = .5 * a;
  L(T, .78, 1.72 + .2 * a, .3); Lf(T, .3, -.1, .4, 0, .2, 1); Lp(T, .3, -.8, -.5); R(T, -.72, 1.56 + .16 * a, .22); axis(T, -.35, .8, -.45, 1.35); Rf(T, 0, -.1, .6, 0, 1, 0); Rp(T, -.5, -.8, -.5);
}
/** struck: thrown back, arms out, one foot catches him */
function stagger(T, c) {
  const u = clamp(c.st / c.dur, 0, 1), a = bump(0, .16, .4, 1, u), q = c.hs; stand(T, c); T.crx = -.34 * a + .3 * smooth(.5, 1, u); T.prx = -.12 * a; T.pz = -.16 * a; T.py = -.07 - .16 * smooth(.2, .7, u); T.crz = q * .3 * a; T.prz = q * .12 * a; T.cry = -q * .45 * a; T.pry = -q * .2 * a; T.hrx = .3 * a; T.hry = q * .6 * a; T.hrz = q * .25 * a; T.sh = .08 * a; feet(T, .22, -.02 - .18 * a, -.24, -.18 - .34 * a, .4, -.5);
  L(T, .84, 1.6 + .5 * a, .12 + .3 * u); Lf(T, .4, .2, .3, 0, .4, 1); Lp(T, .2, -1, -.3); R(T, -.78, 1.5 + .36 * a, .1); axis(T, -.5, .8, .3, 1.3); Rp(T, -.3, -.9, -.4);
}
/** out of light: he sinks to his knees, sets the lantern down, sits back and bows his head */
function collapse(T, c) {
  const { kt: q, t } = c, b = smooth(0, .5, q), k = smooth(.12, .74, q), s = smooth(1.2, 2.3, q), d = smooth(.7, 1.15, q), f = smooth(1.12, 1.5, q), h = smooth(1.9, 3.4, q), br = sin(t * 1.25); stand(T, c); T.prz = .03 * k; T.crz = lerp(0, .05, k) - .22 * bump(.6, 1, 1.15, 1.6, q); T.px = 0; T.pry = 0; T.cry = .16 * bump(.6, 1, 1.15, 1.6, q);
  T.py = lerp(-.08 * b, -.55, k) - .3 * s - .06 * bump(.6, .74, .78, .98, q); T.pz = lerp(0, -.06, k) - .24 * s; T.prx = .1 * k - .06 * s; T.crx = .12 + .3 * bump(.2, .74, .9, 1.7, q) + .26 * h + .014 * br + .1 * d * (1 - f); T.hrx = .1 + .12 * k + .34 * h; T.hry = lerp(.25 * d * (1 - f), .1, h); T.hrz = .12 * h; T.sh = -.02 * h + .014 * br;
  feet(T, .16, lerp(.05, -.5, k), -.16, lerp(-.03, -.56, k), .08, -.12); T.ap = T.bp = 1.35 * smooth(.2, .8, k); T.lg = d; T.gr = 1 - f; L(T, lerp(.6, .22, f), lerp(1.2, .74 + .02 * br, f), lerp(.4, .3, f)); Lf(T, 0, -.3, 1, -1, 0, 0); Lp(T, 1, -.1, -.5);
  R(T, -.34, lerp(1.6, lerp(1.35, 1.12, s), k), lerp(.2, .3, k)); staff(T, -.44, .42); Rf(T, .1, .2, 1, 0, 1, 0); Rp(T, -1, -.5, -.3);
}
/** the morning: c.dn = 0..1 of the sunrise. He looks up, turns to the light, shades his eyes, takes off his hat, puts the lantern out */
function dawn(T, c) {
  const { dn, t, s } = c, br = sin(t * 1.3 + s), up = bump(.0, .04, .1, .17, dn), tn = smooth(.13, .24, dn), sd = bump(.27, .33, .44, .5, dn), hat = smooth(.51, .56, dn), off = smooth(.56, .66, dn), out = bump(.79, .82, .86, .9, dn), g = glance(t, 6.5, s, .25); c.wary = 0; c.calm = 1; stand(T, c); T.yw = c.sun * tn; T.pb = smooth(.17, .25, dn);
  T.px = .035 * g; T.prz = .03 * g; T.crz = -.035 * g; T.pry = 0; T.cry = 0; T.crx = lerp(.06, -.045, tn) + .015 * br; T.prx = 0; T.py = -.012 - .005 * br; T.sh = .016 * br - .012 * tn; T.hry = lerp(T.hry * .4, .05 * g, tn); T.hrx = -.42 * up - .12 * tn - .04 * sd + .02 * br * tn; T.hrz = .03 * g; feet(T, .14, .06, -.14, -.03, .24, -.3);
  L(T, lerp(T.lx, .52, tn), lerp(T.ly, 1.17, tn), lerp(T.lz, .12, tn)); Lf(T, 0, -.7, .3, 0, 0, 1); Lp(T, .6, -.2, -1); if (out > 0) { L(T, lerp(T.lx, .16, out), lerp(T.ly, 1.7, out), lerp(T.lz, .5, out)); T.hrx = lerp(T.hrx, .3, out); T.hry = lerp(T.hry, .22, out); }
  if (tn > 0) { const m = smooth(.24, .27, dn); R(T, lerp(T.rx, -.42, m), lerp(T.ry, 1.17, m), lerp(T.rz, .1, m)); T.rfy = lerp(T.rfy, -.8, m); T.rfz = lerp(T.rfz, .3, m); T.rpz = -1; T.rpy = -.2; const o = max(sd, bump(.5, .555, .565, .66, dn)); if (o > 0) { const hh = smooth(.47, .53, dn), x = lerp(-.1, -.27, hh), y = lerp(2.5, 2.56, hh), z = lerp(.31, .12, hh); R(T, lerp(T.rx, x, o), lerp(T.ry, y, o), lerp(T.rz, z, o)); Rf(T, lerp(0, 1.1, o), lerp(-.8, .5, o), lerp(.3, .1, o), 0, lerp(1, -.2, o), lerp(0, 1, o)); Rp(T, -1, -.5, .3); } if (off > 0) { R(T, lerp(T.rx, -.14, off), lerp(T.ry, 1.5, off), lerp(T.rz, .4, off)); Rf(T, .9, -.1, .5, 0, 1, .3); Rp(T, -1, -.5, -.2); } }
  T.ht = hat;
}
const ACT_KEY = {}; for (const k in ACTS) ACT_KEY[k] = 'w' + k;
const FAST = { dodge: 34, stagger: 30, collapse: 11, dawn: 5, loco: 11 };

// ------------------------------------------------------------ the rig
const _x = new V3(), _y = new V3(), _z = new V3(), _d = new V3(), _p = new V3(), _q = new V3(), _w = new V3(), _g = new V3(), _h = new V3(), _v = new V3(), _pole = new V3(), _e = new THREE.Euler(), _m = new M4(), _m2 = new M4(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new V3(1, 1, 1), ELB = new V3(), WRI = new V3(), HIP = new V3(), UP = new V3(0, 1, 0);
const euler = (m, x, y, z, px, py, pz) => { m.makeRotationFromEuler(_e.set(x, y, z, 'YXZ')); m.elements[12] = px; m.elements[13] = py; m.elements[14] = pz; return m; };
/** basis from an up axis and a front hint */
function frameAt(m, pos, up, hint, s = 1) { _y.copy(up).normalize(); _z.copy(hint).addScaledVector(_y, -hint.dot(_y)); if (_z.lengthSq() < 1e-5) _z.set(_y.y, _y.z, _y.x).addScaledVector(_y, -(_y.y * _y.x + _y.z * _y.y + _y.x * _y.z)); _z.normalize(); _x.crossVectors(_y, _z); const e = m.elements; e[0] = _x.x * s; e[1] = _x.y * s; e[2] = _x.z * s; e[3] = 0; e[4] = _y.x * s; e[5] = _y.y * s; e[6] = _y.z * s; e[7] = 0; e[8] = _z.x * s; e[9] = _z.y * s; e[10] = _z.z * s; e[11] = 0; e[12] = pos.x; e[13] = pos.y; e[14] = pos.z; e[15] = 1; return m; }
const ax1 = new V3(), up1 = new V3(), fr1 = new V3();
/** two-bone limb from a to b (b is pulled in when out of reach) bending toward pole; sg = 1 knee, -1 elbow */
function limb(A, B, a, b, l1, l2, pole, sg) {
  _d.subVectors(b, a); let d = _d.length() || 1e-4; const mx = (l1 + l2) * .998, mn = abs(l1 - l2) + .05; _d.multiplyScalar(1 / d); if (d > mx || d < mn) { d = clamp(d, mn, mx); b.copy(a).addScaledVector(_d, d); }
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_p.lengthSq() < 1e-4) _p.set(0, 0, sg).addScaledVector(_d, -_d.z * sg); _p.normalize(); const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = sqrt(1 - c * c); _q.copy(a).addScaledVector(_d, c * l1).addScaledVector(_p, s * l1);
  ax1.crossVectors(_p, _d).multiplyScalar(sg); up1.subVectors(a, _q); fr1.crossVectors(ax1, up1); ELB.copy(_q); frameAt(A, a, up1, fr1); up1.subVectors(ELB, b); fr1.crossVectors(ax1, up1); frameAt(B, ELB, up1, fr1);
}
// rest frames: most bones stand upright in the mannequin; the coat panels follow the slope of the cloth
const PANEL = Array.from({ length: NSK }, (_, i) => { const a = panelA(i), r = REST[SK + i * 2], m = REST[SK + i * 2 + 1], q = SKR(HEMY, a), h = [q[0], HEMY, q[1]], v = p => new V3(p[0], p[1], p[2]), n = new V3(sin(a), 0, cos(a)); return { a: v(r), m: v(m), h: v(h), n, l1: v(r).distanceTo(v(m)), l2: v(m).distanceTo(v(h)) }; });
const INV = REST.map(r => new M4().makeTranslation(-r[0], -r[1], -r[2])); PANEL.forEach((p, i) => { frameAt(_m, p.a, _g.subVectors(p.a, p.m), p.n); INV[SK + i * 2] = _m.clone().invert(); frameAt(_m, p.m, _g.subVectors(p.m, p.h), p.n); INV[SK + i * 2 + 1] = _m.clone().invert(); });
const FEETK = [['ax', 'az', 'aw', 'ap', 'ay'], ['bx', 'bz', 'bw', 'bp', 'by']], armKeys = q => Object.fromEntries(['fx', 'fy', 'fz', 'px', 'py', 'pz', 'tx', 'ty', 'tz'].map(k => [k, q + k])), LK = armKeys('l'), RK = armKeys('r');
/** a point of cloth or a hanging weight (Verlet) */
const bob = () => ({ p: new V3(), o: new V3() });

class Man {
  constructor(scene) {
    this.scene = scene; this.glow = { value: 1 }; this.lglow = { value: 1 }; this.bones = Array.from({ length: NB }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }); this.M = this.bones.map(() => new M4()); this.skel = new THREE.Skeleton(this.bones, INV); this.sphere = new THREE.Sphere(new V3(), 4);
    this.root = new M4(); this.inv = new M4(); this.C = mk(); this.T = mk(); this.O = new Float64Array(NK); this.V = new Float64Array(NK); this.P = new Float64Array(NK); this.om = 12; this.c = { t: 0, s: 3.7, G: new V3() };
    this.feet = [0, 1].map(() => ({ x: 0, y: 0, z: 0, w: 0, sw: 0, u: 0, d: .24, ox: 0, oz: 0, ow: 0, ol: 0, op: 0, pitch: 0, lift: 0, yaw: 0 })); this.fp = [new V3(), new V3()]; this.grip = [new V3(), new V3()]; this.sho = [new V3(), new V3()];
    this.panels = PANEL.map(() => [bob(), bob()]); this.tail = [bob(), bob()]; this.bag = bob(); this.lan = bob(); this.lp = new V3(); this.spot = new V3(); this.butt = new V3(); this.tip = new V3(); this.aimP = new V3(); this.leg = [0, 1].map(() => [new V3(), new V3(), new V3()]);
    this.out = { chest: new V3(), head: new V3(), lantern: new V3(), pole: new V3(), feet: [new V3(), new V3()], hands: [new V3(), new V3()] };
    this.lamp = { main: true, id: undefined, kind: 'lantern', x: 0, y: 0, z: 0, color: 0xffb45e, intensity: 20, range: 12, flicker: .3, seed: 5, shadow: true, on: 1, level: 1 }; this.wick = { id: undefined, kind: 'flame', x: 0, y: 0, z: 0, color: 0xff9a3c, intensity: 5, range: 4.5, flicker: .5, seed: 11, shadow: false, on: 0, level: 0 }; this.lamps = [this.lamp];
    this.clear();
  }
  clear() { this.fresh = true; this.key = ''; this.kt = 0; this.ph = .1; this.mv = false; this.wm = 0; this.run = 0; this.nar = 0; this.wary = 0; this.calm = 0; this.lw = 0; this.ly = 0; this.lpi = 0; this.still = 0; this.bobY = this.bobV = 0; this.ax = this.az = this.lvx = this.lvz = 0; this.wk = 0; this.az_ = .9; this.rate = 0; this.hs = 1; this.lamps.length = 1; }
  model(up) {
    const key = [up.tank, up.pole, up.tools, up.coat, up.boots].join(); if (key !== this.mkey) {
      const old = this.mesh?.geometry, g = manModel(up); this.mkey = key; this.len = poleLen(up.pole); if (!this.mesh) { const q = this.mesh = new THREE.SkinnedMesh(g, manMaterial(this.glow, 1.5)); q.bindMode = 'detached'; q.boundingSphere = this.sphere; q.bind(this.skel, new M4()); q.castShadow = q.receiveShadow = true; q.matrixAutoUpdate = false; this.hull = addOutline(q, .022); this.hull.matrixAutoUpdate = false; this.scene.add(q); }
      this.mesh.geometry = g; this.hull.geometry = g.userData.hull; if (old && old !== g) { old.userData.hull.dispose(); old.dispose(); }
    }
    if (up.lantern !== this.lkey) { this.lkey = up.lantern; const g = lanternModel(up.lantern); this.ls = lanternScale(up.lantern); if (!this.lm) { this.lm = new THREE.Mesh(g, manMaterial(this.lglow, 2.4)); this.lm.matrixAutoUpdate = this.lm.matrixWorldAutoUpdate = false; this.lm.receiveShadow = false; this.scene.add(this.lm); } this.lm.geometry = g; }
  }
  floor(x, z, y) { const f = this.lev.hAt; if (!f) return y; const h = this.lev.hAt(x, z); return abs(h - y) > .55 ? y : h; }
  /** a free place for the lantern beside him, at the start of a work */
  place(m, act) {
    const sn = sin(m.face), cs = cos(m.face), nav = this.lev.nav, o = this.spot, h = .66 * this.ls; if (act === 'bench') { o.set(.5, 1.32 + h, .92); this.spotW = false; return; }
    const seat = act === 'rest' && !this.c.stove, C = seat ? [[-.72, .75], [.72, .75], [-.7, .2]] : act === 'collapse' ? [[.74, .3], [.34, .9], [.7, -.3], [-.2, .95]].sort((a, b) => b[0] * (cs - sn) + b[1] * (sn + cs) - a[0] * (cs - sn) - a[1] * (sn + cs)) : [[.74, .16], [.72, -.26], [.5, -.62], [-.8, -.1]]; let b = C[0]; for (const q of C) { const x = m.x + q[0] * cs + q[1] * sn, z = m.z - q[0] * sn + q[1] * cs; if (!nav?.open || nav.open(x, z)) { b = q; break; } }
    const x = m.x + b[0] * cs + b[1] * sn, z = m.z - b[0] * sn + b[1] * cs; o.set(x, this.floor(x, z, m.y || 0) + h, z); this.spotW = true;
  }
  pt(o, x, y, z, sp) { o.set(x, y, z); if (sp > 0) { _q.set(x, y - REST[CHE][1], z).applyMatrix4(this.M[CHE]); o.lerp(_q, sp); } return o; }
  local(o, x, y, z) { return o.set(x, y, z).applyMatrix4(this.inv); }
  reach(i, G, thumb) { // G = wanted grip; solves wrist, forearm and hand
    const { M, C } = this, l = i === 0, u = l ? UAL : UAR, S = this.sho[i], n = l ? LK : RK; S.set(REST[u][0], REST[u][1] - REST[CHE][1], 0); const up = smooth(1.95, 2.7, G.y - C.py) * .1 + C.sh; S.y += up; S.x -= (l ? 1 : -1) * max(0, up) * .35; S.z += smooth(.5, .95, G.z) * .05; S.applyMatrix4(M[CHE]); const fx = C[n.fx], fy = C[n.fy], fz = C[n.fz]; _pole.set(C[n.px], C[n.py], C[n.pz]);
    _g.subVectors(G, S).normalize(); for (let k = 0; k < 2; k++) { _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); WRI.copy(G).addScaledVector(_h, -GRIP); limb(M[u], M[u + 1], S, WRI, ARM, FORE, _pole, -1); _g.subVectors(WRI, ELB).normalize(); }
    _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); G.copy(WRI).addScaledVector(_h, GRIP); up1.copy(_h).multiplyScalar(-1); if (thumb) fr1.copy(thumb); else fr1.set(C[n.tx], C[n.ty], C[n.tz]); frameAt(M[u + 2], WRI, up1, fr1);
  }

  update(dt, t, sim) {
    const m = sim.man, { M, C, T, c } = this, lev = this.lev = sim.level; if (!m) return; dt = min(dt, .05); this.model(m.up); const my = m.y || 0; if (this.fresh || abs(m.x - this.px) + abs(m.z - this.pz) > 2.5) { this.fresh = true; this.g0 = m.gait; this.f0 = this.fa = m.face; } this.fa += clamp(angDiff(this.fa, m.face), -15 * dt, 15 * dt); const face = this.fa; const dg = clamp(m.gait - this.g0, 0, .6); this.g0 = m.gait; this.px = m.x; this.pz = m.z;
    // ---- what is going on
    const lost = sim.phase === 'lost' || m.state === 'collapse', morn = sim.phase === 'dawn' || sim.phase === 'won', work = !lost && !morn && m.state === 'work', key = lost ? 'collapse' : morn ? 'dawn' : m.state === 'dodge' || m.state === 'stagger' ? m.state : work && ACTS[m.act] ? ACT_KEY[m.act] : 'loco';
    const isNew = key !== this.key || (work && m.st < this.st0 - .05); this.st0 = m.st; if (isNew) this.kt = 0; else this.kt += dt;
    const spd = dt > 1e-5 ? hypot(m.vx || 0, m.vz || 0) : this.spd || 0; this.spd = min(spd, 7); const v = min(m.speed ?? spd, 7); this.mv = key === 'loco' && v > (this.mv ? .12 : .3); const k8 = r => 1 - exp(-r * dt);
    this.wm += ((this.mv ? smooth(.1, 1.3, v) : 0) - this.wm) * k8(this.mv ? 12 : 9); this.run += ((this.mv ? smooth(3.7, 4.9, v) : 0) - this.run) * k8(8); this.nar += ((m.narrow && key === 'loco' ? 1 : 0) - this.nar) * k8(8); const wy = m.mood === 'wary' ? 1 : m.mood === 'scared' ? .85 : 0; this.wary += (wy - this.wary) * k8(wy > this.wary ? 6 : 1.6); this.calm += ((m.mood === 'calm' ? 1 : 0) - this.calm) * k8(1.4); this.still = this.wm < .05 && key === 'loco' ? min(1, this.still + dt * .5) : 0;
    c.t = t; c.spd = v; c.run = this.run; c.wary = this.wary; c.calm = this.calm; c.still = this.still; c.st = m.st || 0; c.dur = max(.05, m.dur || 1); c.p = clamp(c.st / c.dur, 0, 1); c.te = max(0, c.dur - c.st); c.kt = this.kt; c.dip = 0; c.hs = this.hs; c.C = c.C2 = 0; c.short = 1; c.low = 0;
    if (dg > 0 && this.mv) this.ph += dg / (2 * this.step(v)); c.ph = this.ph;
    // the lantern goes where the camera can see it: never right behind him
    { const back = angDiff(0, PI / 4 - face + PI), a0 = .86; let a = a0; const d = angDiff(back, a0); if (abs(d) < .95) a = back + (d >= 0 ? .95 : -.95); a = a > 1.72 || a < .2 ? (abs(angDiff(back, 1.72)) > abs(angDiff(back, .2)) ? 1.72 : .2) : a; this.az_ += (a - this.az_) * k8(this.fresh ? 1e4 : 3); c.az = lerp(this.az_, min(this.az_, 1.1), this.wary * .5); }
    const thing = work && m.work != null ? lev.byId?.get(m.work) : null; if (isNew) { c.stove = thing ? thing.sub === 'stove' : m.sub === 'stove'; c.seat = .78; c.sub = thing?.sub; this.lamp_ = thing?.lamp != null ? lev.byId.get(thing.lamp) : null;  if (key === 'stagger') this.hs = hash(floor(t * 60)) > .5 ? 1 : -1; if (key === 'dawn') this.pd = sim.dawn || 0; }
    if (isNew && key === 'wrest' && c.sub === 'shelter' && thing.use) { const u = thing.use, a = sin(u.face), b = cos(u.face), sd = b < a ? 1 : -1, at = (o, x, y, z) => o.set(u.x + x * b + z * a, my + y, u.z - x * a + z * b); at(this.eaveB ||= new V3(), sd * .98, .03, -.72); at(this.eaveT ||= new V3(), sd * .9, 2.76, .02); this.eave = true; } else if (this.eave && key !== 'wrest' && C.pl < .001) this.eave = false;
    if ((isNew || this.fresh) && (work || key === 'collapse')) this.place(m, key === 'collapse' ? key : m.act);
    const vy0 = face + C.yw; // last frame's own turn
    this.root.makeRotationY(vy0); this.root.elements[12] = m.x + sin(face) * C.fw; this.root.elements[13] = my; this.root.elements[14] = m.z + cos(face) * C.fw; this.inv.copy(this.root).invert();
    if (key === 'wlight') { const l = this.lamp_; if (l) this.local(this.aimP, l.x, l.y, l.z); else this.aimP.set(0, 3.95, 1.13); c.X = this.aimP.x; c.Y = this.aimP.y; c.Z = this.aimP.z; } if (key === 'dodge') { const sn = sin(face), cs = cos(face); c.dx = m.dodgeX * cs - m.dodgeZ * sn; c.dz = m.dodgeX * sn + m.dodgeZ * cs; }
    this.up_ = damp(this.up_ || 0, m.raise || 0, 13, dt);
    // ---- the pose
    for (let i = 0; i < NK; i++) T[KEYS[i]] = D[KEYS[i]];
    if (key === 'loco' || key === 'wraise') { stand(T, c); if (this.wm > .002) { Object.assign(W_, D); walk(W_, c); mixP(T, T, W_, this.wm); } if (this.nar > .002) { Object.assign(W_, D); balance(W_, c); mixP(T, T, W_, this.nar); } crouch(T, clamp(m.crouch || 0, 0, 1)); raised(T, c, this.up_); }
    else if (key === 'dodge') dodge(T, c); else if (key === 'stagger') stagger(T, c); else if (key === 'collapse') collapse(T, c); else if (key === 'dawn') { c.dn = sim.phase === 'won' ? 1 : max(this.pd, sim.dawn || 0); this.pd = c.dn; const w = lev.axis === 'W'; c.sun = angDiff(face, w ? atan2(.5, -.84) : atan2(-.84, .5)); dawn(T, c); } else ACTS[m.act](T, c);
    // his body answers to speeding up, braking and turning
    if (dt > 1e-5) { const sn = sin(face), cs = cos(face), ax = clamp(((m.vx || 0) - this.lvx) / dt, -40, 40), az = clamp(((m.vz || 0) - this.lvz) / dt, -40, 40), r = clamp(angDiff(this.f0, face) / dt, -9, 9); this.f0 = face; this.lvx = m.vx || 0; this.lvz = m.vz || 0; const q = k8(9); this.ax += (ax * cs - az * sn - this.ax) * q; this.az += (ax * sn + az * cs - this.az) * q; this.rate += (r - this.rate) * q; } if (key === 'loco') { T.prx += clamp(this.az * .012, -.2, .18); T.crx += clamp(this.az * .006, -.14, .1); T.prz -= clamp(this.ax * .008, -.12, .12); T.crz -= clamp(this.rate * v * .006, -.16, .16); T.cry += clamp(this.rate * .035, -.25, .25); T.hry += clamp(this.rate * .07, -.5, .5); }
    // startled: up and back, the light goes between him and the thing
    const sc = m.scareT, fl = sc < .8 && !lost && !morn && key !== 'dodge' ? smooth(0, .13, sc) * (1 - smooth(.28, .8, sc)) : 0; if (fl > 0) { const q = work ? .45 : 1, f = fl * q; T.crx -= .3 * f; T.prx -= .06 * f; T.pz -= .1 * f; T.py -= .1 * f; T.sh += .1 * f; T.hrx += .14 * f; if (!work) { L(T, lerp(T.lx, .3, f), lerp(T.ly, 2.12, f), lerp(T.lz, .68, f), 0); R(T, lerp(T.rx, -.42, f), lerp(T.ry, 1.74, f), lerp(T.rz, .3, f)); T.tx = lerp(T.tx, .28, f); T.tz = lerp(T.tz, .2, f); T.ty = lerp(T.ty, .93, f); } }
    // sore for a moment after a blow
    if (m.hurtT < 1.6 && key === 'loco') { const h = 1 - smooth(.5, 1.6, m.hurtT); T.crx += .16 * h; T.crz += .1 * h * this.hs; T.sh += .03 * h; }
    // his eyes
    { const l = m.look && !morn && !lost ? m.look : null, wk = work ? (key === 'wlight' ? 0 : .25) : 1; this.lw += ((l ? wk : 0) - this.lw) * k8(5); if (l) { this.local(_g, l.x, l.y, l.z); const a = clamp(atan2(_g.x, _g.z), -1.3, 1.3), e = clamp(-atan2(_g.y - 2.35, max(.8, hypot(_g.x, _g.z))), -.6, .4); this.ly += (a - this.ly) * k8(8); this.lpi += (e - this.lpi) * k8(8); } if (this.lw > .01) { T.hry = lerp(T.hry, this.ly, this.lw); T.hrx = lerp(T.hrx, this.lpi, this.lw * .8); T.cry += .3 * this.ly * this.lw; } }
    // ---- soft change of activity: the difference to the new pose dies away, the new pose itself keeps its exact timing
    const O = this.O, V = this.V; if (isNew) { if (this.fresh) { O.fill(0); V.fill(0); } else { this.om = FAST[key] || 15; if (key === 'loco' && (this.key === 'dodge' || this.key === 'stagger')) this.om = 16; for (let i = 0; i < NK; i++) { const n = KEYS[i]; O[i] = C[n] - T[n]; V[i] = 0; } if (key !== 'dawn') { const i = KEYS.indexOf('yw'); O[i] = angDiff(0, O[i]); } } if (this.key === 'dodge') this.bobV -= 1.5; if (key === 'stagger') this.bobV -= 1; this.key = key; }
    { const w = this.om, e = exp(-w * dt); for (let i = 0; i < NK; i++) { const n = KEYS[i]; if (O[i] || V[i]) { const j = V[i] + w * O[i]; O[i] = (O[i] + j * dt) * e; V[i] = (V[i] - w * j * dt) * e; if (abs(O[i]) < 1e-5 && abs(V[i]) < 1e-4) O[i] = V[i] = 0; } C[n] = T[n] + O[i]; } }
    { const h = dt / 2; for (let i = 0; i < 2; i++) { this.bobV += (-190 * this.bobY - 17 * this.bobV) * h; this.bobY += this.bobV * h; } C.py += clamp(this.bobY, -.2, .1); }
    // ---- into the world
    const vy = this.vy = face + C.yw, sn = sin(vy), cs = cos(vy), root = this.root, re = root.elements, rx = this.rx = m.x + sin(face) * C.fw, rz = this.rz = m.z + cos(face) * C.fw; root.makeRotationY(vy); re[12] = rx; re[13] = my; re[14] = rz; this.inv.copy(root).invert();
    this.steps(dt, m, my, v, sn, cs);
    this.body(my); this.hands(m, c, dt); this.cloth(dt, t, m, my); this.lantern(dt, t, m, sim, c); this.skel.bones === this.bones; this.fresh = false;
  }
  step(v) { return this.nar > .5 ? .58 : lerp(.52 + .22 * v, .6 + .225 * v, this.run); } // length of one step
  /** feet: planted in the world until it is their turn */
  steps(dt, m, my, v, sn, cs) {
    const C = this.C, F = this.feet, mv = this.mv, st = this.step(v), cyc = 2 * st, r = this.run, duty = lerp(.6, .37, r), half = duty * cyc / 2, wd = lerp(lerp(.115, .07, r), .035, this.nar), sp = hypot(m.vx || 0, m.vz || 0), dx = sp > .1 ? m.vx / sp : sn, dz = sp > .1 ? m.vz / sp : cs, air = C.air > .5, a = min(1, v / 1.6);
    for (let i = 0; i < 2; i++) {
      const f = F[i], K = FEETK[i], sd = i ? -1 : 1, hx = C[K[0]], hz = C[K[1]], X = this.rx + hx * cs + hz * sn, Z = this.rz - hx * sn + hz * cs, hw = this.vy + C[K[2]]; if (this.fresh) { f.sw = 0; f.x = X; f.z = Z; f.w = hw; f.lift = 0; f.pitch = C[K[3]]; }
      if (air) { const e = 1 - exp(-26 * dt); f.x += (X - f.x) * e + (m.vx || 0) * dt * (1 - e); f.z += (Z - f.z) * e + (m.vz || 0) * dt * (1 - e); f.w += angDiff(f.w, hw) * e; f.lift += (C[K[4]] - f.lift) * e; f.pitch += (C[K[3]] - f.pitch) * e; f.sw = 0; }
      else if (mv) {
        const q = frac(this.ph + i * .5); if (q < duty) { // on the ground
          if (f.sw !== 3) f.sw = 0; const s = q / duty; f.lift = damp(f.lift, 0, 40, dt); f.pitch = s < .16 ? lerp(-.34, 0, s / .16) * a * (1 - .7 * r) : (.8 + .2 * r) * ease(clamp((s - .52) / .48, 0, 1)) * a; const ox = f.x - m.x, oz = f.z - m.z, z = ox * dx + oz * dz, x = ox * dz - oz * dx; if (f.sw !== 3 && (abs(z) > half + .3 || abs(x) > .42)) { f.sw = 3; f.u = 0; f.ox = f.x; f.oz = f.z; f.ow = f.w; }
          if (f.sw === 3) { f.u = min(1, f.u + dt / .13); const e = ease(f.u), wz = clamp(z, -half * .5, half), wx = wd * sd; f.x = lerp(f.ox, m.x + wx * dz + wz * dx, e); f.z = lerp(f.oz, m.z - wx * dx + wz * dz, e); f.w = f.ow + angDiff(f.ow, hw) * e; f.lift = .12 * sin(PI * f.u); if (f.u >= 1) f.sw = 0; } // caught on the wrong foot: a quick extra step
        } else {
          if (f.sw !== 1) { f.sw = 1; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.op = f.pitch; f.u0 = q; } const u = clamp((q - max(duty, f.u0)) / (1 - max(duty, f.u0)), 0, 1), e = ease(u), wz = half + (1 - q) * cyc - .02, wx = wd * sd, LX = m.x + wx * dz + wz * dx, LZ = m.z - wx * dx + wz * dz; f.x = lerp(f.ox, LX, e); f.z = lerp(f.oz, LZ, e); f.w = f.ow + angDiff(f.ow, this.vy + .13 * sd) * e; f.lift = lerp(.1, .3, r) * sin(PI * min(1, u ** (1 - .25 * r) * 1.03)) * min(1, .35 + v * .4); f.pitch = lerp(lerp(f.op, .95 * r, r * smooth(0, .4, u)), -.34 * a * (1 - .7 * r), smooth(lerp(.1, .45, r), .9, u));
        }
      } else {
        const o = F[1 - i]; if (f.sw & 1) { f.sw = 2; f.u = 0; f.d = .2; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = f.lift; f.op = f.pitch; } const far = hypot(f.x - X, f.z - Z), tw = abs(angDiff(f.w, hw)), big = far > .32 || tw > .9; if (!f.sw && (o.sw !== 2 || o.u > .7 && big) && (far > .06 || tw > .35)) { f.sw = 2; f.u = 0; f.d = far > .6 ? .16 : big ? .22 : .26; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = f.lift; f.op = f.pitch; }
        if (f.sw === 2) { f.u += dt / f.d; const u = min(1, f.u), e = ease(u); f.x = lerp(f.ox, X, e); f.z = lerp(f.oz, Z, e); f.w = f.ow + angDiff(f.ow, hw) * e; f.lift = lerp(f.ol, 0, e) + (.05 + .1 * min(1, far * 2)) * sin(PI * u); f.pitch = lerp(f.op, C[K[3]], e); if (u >= 1) f.sw = 0; } else { f.pitch = damp(f.pitch, C[K[3]], 18, dt); f.lift = damp(f.lift, C[K[4]], 18, dt); }
      }
      f.y = this.fresh ? this.floor(f.x, f.z, my) : damp(f.y, this.floor(f.x, f.z, my), 22, dt);
    }
  }
  body(my) {
    const { C, M, feet: F, fp: FP } = this, LM = (L1 + L2) * .997; let py = HIPY + .02 + C.py;
    for (let i = 0; i < 2; i++) { // ankle in his space, the foot rolling over ball or heel
      const f = F[i]; this.local(_g, f.x, f.y, f.z); const yaw = f.yaw = f.w - this.vy, a = f.pitch, ball = a > 0 ? .15 : -.1, ca = cos(a), sa = sin(a), z = ball - ball * ca + ANK * sa, y = ANK * ca + ball * sa; FP[i].set(_g.x + sin(yaw) * z, _g.y + y + f.lift, _g.z + cos(yaw) * z);
      const dx = FP[i].x - (C.px + (i ? -HPX : HPX)), dz = FP[i].z - C.pz; if (!(f.sw & 1 && f.lift > .02) && C.air < .5) py = min(py, FP[i].y + sqrt(max(.02, LM * LM - dx * dx - dz * dz)) + .02);
    }
    euler(M[PEL], C.prx, C.pry, C.prz, C.px, py, C.pz); euler(_m, C.crx, C.cry, C.crz, 0, REST[CHE][1] - REST[PEL][1], 0); M[CHE].multiplyMatrices(M[PEL], _m); _h.set(0, REST[HED][1] - REST[CHE][1], .0).applyMatrix4(M[CHE]); euler(M[HED], C.hrx + (C.crx + C.prx) * .35, C.hry, C.hrz + (C.crz + C.prz) * .4, _h.x, _h.y - max(0, C.sh) * .3, _h.z);
    for (let i = 0; i < 2; i++) { const o = i * 3, a = i ? THR : THL, l = this.leg[i]; HIP.set(REST[a][0], REST[a][1] - REST[PEL][1], 0).applyMatrix4(M[PEL]); _pole.set(sin(F[i].yaw) * .8 + (i ? -.05 : .05), C.py < -.45 ? -.55 * smooth(-.45, -.7, C.py) * smooth(.8, 1.2, F[i].pitch) : 0, cos(F[i].yaw)); _w.copy(FP[i]); l[0].copy(HIP); limb(M[THL + o], M[SHL + o], HIP, _w, L1, L2, _pole, 1); l[1].copy(ELB); l[2].copy(_w); euler(M[FTL + o], F[i].pitch, F[i].yaw, 0, _w.x, _w.y, _w.z); }
  }
  hands(m, c, dt) {
    const { C, M, len: Ln, butt, tip } = this, RG = this.grip[1], LG = this.grip[0];
    // the place the lantern stands or hangs, in his space
    const S = this.gs ||= new V3(); if (this.spotW) this.local(S, this.spot.x, this.spot.y, this.spot.z); else S.copy(this.spot); const B = this.belt ||= new V3(); B.set(.43, 1.3 - REST[PEL][1], .13).applyMatrix4(M[PEL]); const lg = clamp(C.lg, 0, 1), lb = clamp(C.lb, 0, 1), gr = clamp(C.gr, 0, 1);
    this.pt(LG, C.lx, C.ly, C.lz, C.lsp); if (gr > .001) { const wk = T_carry(c, this, _v); _w.copy(wk).lerp(S, lg).lerp(B, lb); LG.lerp(_w, gr); } this.reach(0, LG, null); this.lp.copy(LG).lerp(S, lg).lerp(B, lb);
    // pole
    const back = clamp(C.pb, 0, 1), lean = clamp(C.pl, 0, 1), hold = 1 - max(back, lean); this.pt(RG, C.rx, C.ry, C.rz, C.rsp); const A = this.axis_ ||= new V3(); A.set(C.tx, C.ty, C.tz).normalize(); if (C.tsp > .01) { _w.copy(A).transformDirection(M[CHE]); A.lerp(_w, clamp(C.tsp, 0, 1)).normalize(); } let pg = C.pg;
    if (this.key === 'wlight') { const am = clamp(C.aim, 0, 1), sh = c.short; this.reach(1, RG, A); _w.copy(this.aimP); _w.y -= (.42 + .1 * sh) * sh * (1 - c.low) - .25 * c.low * sh; _w.z -= .22 * sh; _w.sub(RG); const l = _w.length(), g = clamp(Ln - l, .22, 2.4); _w.multiplyScalar(1 / l); A.lerp(_w, am).normalize(); pg = lerp(pg, g, am); }
    if (hold > .5) this.reach(1, RG, A); else this.reach(1, RG, null); butt.copy(RG).addScaledVector(A, -pg); tip.copy(RG).addScaledVector(A, Ln - pg);
    if (hold > .5 && this.key !== 'wlight' || hold < 1) { const d = .03 - butt.y; if (d > 0 && back < .5) butt.y += d; } // never through the ground
    if (lean > .001) { _w.set(C.ex, .03, C.ez); _p.set(-.44, 2.0 - REST[CHE][1], .1).applyMatrix4(M[CHE]); if (this.eave) { this.local(_w, this.eaveB.x, this.eaveB.y, this.eaveB.z); this.local(_p, this.eaveT.x, this.eaveT.y, this.eaveT.z); } _p.sub(_w).normalize(); butt.lerp(_w, lean); tip.lerp(_v.copy(_w).addScaledVector(_p, Ln), lean); } if (back > .001) { _p.set(.05, 1.98 - REST[CHE][1], -.29).applyMatrix4(M[CHE]); _w.set(-.27, 1.2 - REST[PEL][1], -.34).applyMatrix4(M[PEL]); _v.subVectors(_p, _w).normalize(); _w.addScaledVector(_v, -.22); butt.lerp(_w, back); tip.lerp(_p.copy(_w).addScaledVector(_v, Ln), back); }
    up1.subVectors(tip, butt).normalize(); fr1.set(0, .02, 1); if (this.key === 'wlight') fr1.set(0, 1, .4); frameAt(M[POL], butt, up1, fr1); tip.copy(butt).addScaledVector(up1, Ln); _w.copy(up1);
    const w = this.key === 'wlight' ? smooth(.06, .2, c.p) * (1 - smooth(.86, 1, c.p)) : 0; this.wk += (w - this.wk) * (1 - exp(-14 * dt)); const fk = this.wk < .02 ? 0 : this.wk * (.9 + .16 * sin(c.t * 23) + .1 * sin(c.t * 37)); frameAt(M[WFL], _p.copy(tip).addScaledVector(_w, .015), UP, _z.set(0, 0, 1), max(1e-4, fk * 1.25));
    // things in the right hand
    const g = M[HAL + 3].elements; if (C.sn > .02) { up1.set(C.ux, C.uy, C.uz); fr1.set(g[0], g[1], g[2]); frameAt(M[SPA], RG, up1, fr1, min(1, C.sn)); } else M[SPA].makeScale(0, 0, 0); if (C.cn > .02) { up1.set(C.vx, C.vy, C.vz); fr1.set(C.ox, C.oy, C.oz); _w.copy(RG); frameAt(M[CAN], _w, up1, fr1, min(1, C.cn)); M[CAN].multiply(_m.makeTranslation(0, .05, .17)); } else M[CAN].makeScale(0, 0, 0);
    if (m.carry) { euler(_m, .1, .5, 0, .24, 1.5 - REST[CHE][1], -.33); M[COG].multiplyMatrices(M[CHE], _m); } else M[COG].makeScale(0, 0, 0);
    // hat: on the head, or by its brim in his hand
    _h.set(0, REST[HTB][1] - REST[HED][1], 0).applyMatrix4(M[HED]); const ht = clamp(C.ht, 0, 1); if (ht < .001) { M[HTB].copy(M[HED]); M[HTB].elements[12] = _h.x; M[HTB].elements[13] = _h.y; M[HTB].elements[14] = _h.z; } else { const k = this.key === 'dawn' ? smooth(.57, .68, c.dn) : 0; _q1.setFromRotationMatrix(M[HED]); _e.set(-1.15, -.2, .15, 'YXZ'); _q2.setFromEuler(_e); _q1.slerp(_q2, k); _w.set(lerp(.27, .2, k), lerp(-.07, .06, k), lerp(-.12, .16, k)).add(RG); _h.lerp(_w, ht); M[HTB].compose(_h, _q1, _s.set(1, 1, 1)); }
  }
  /** coat, scarf and satchel: weights on strings that know about legs and ground */
  cloth(dt, t, m, my) {
    const { M, bones: Bn, root, C } = this; for (let i = 0; i < SK; i++) Bn[i].matrixWorld.multiplyMatrices(root, M[i]); for (const i of [POL, HTB, SPA, CAN, WFL, COG]) Bn[i].matrixWorld.multiplyMatrices(root, M[i]);
    const PW = Bn[PEL].matrixWorld, CW = Bn[CHE].matrixWorld, sn = sin(this.vy), cs = cos(this.vy), n = this.fresh ? 40 : max(1, Math.round(dt * 120)), h = this.fresh ? 1 / 120 : dt / n, py = REST[PEL][1], cy = REST[CHE][1], legs = this.leg, W = this.lw_ ||= [0, 1].map(() => [new V3(), new V3(), new V3()]); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) W[i][j].copy(legs[i][j]).applyMatrix4(root);
    const A = this.pa ||= PANEL.map(() => [new V3(), new V3(), new V3(), new V3()]), cx = this.cc ||= new V3(); cx.set(0, 0, 0).applyMatrix4(PW); const gust = .5 + .5 * wave(t * .7, 4), low = .055 * smooth(-.12, -.5, C.py);
    PANEL.forEach((q, i) => { const a = A[i]; a[0].copy(q.a); a[0].y -= py; a[0].applyMatrix4(PW); for (let j = 1; j < 3; j++) { const r = j === 1 ? q.m : q.h; _w.copy(r); _w.y -= py; _w.applyMatrix4(PW); _v.set(r.x * cs + r.z * sn - q.a.x * cs - q.a.z * sn, r.y - q.a.y, -r.x * sn + r.z * cs + q.a.x * sn - q.a.z * cs).add(a[0]); a[j].copy(_w).lerp(_v, .6); } a[3].set(q.n.x * cs + q.n.z * sn, 0, -q.n.x * sn + q.n.z * cs); const b = this.panels[i]; if (this.fresh) for (let j = 0; j < 2; j++) { b[j].p.copy(a[j + 1]); b[j].o.copy(b[j].p); } });
    const TA = this.ta ||= new V3(), BA = this.ba ||= new V3(); TA.set(TAILP[0], TAILP[1] - cy, TAILP[2]).applyMatrix4(CW); BA.set(BAGP[0], BAGP[1] - py, BAGP[2]).applyMatrix4(PW); if (this.fresh) { this.tail.forEach((b, j) => { b.p.copy(TA); b.p.y -= TAILL[0] + j * TAILL[1]; b.o.copy(b.p); }); this.bag.p.copy(BA); this.bag.p.y -= .3; this.bag.o.copy(this.bag.p); }
    const vex = (b, g, drag, tx, k) => { const e = exp(-drag * h); _v.subVectors(b.p, b.o).multiplyScalar(e); if (_v.lengthSq() > .04) _v.setLength(.2); b.o.copy(b.p); b.p.add(_v); b.p.y -= g * h * h; if (tx) { _w.subVectors(tx, b.p); b.p.addScaledVector(_w, min(.5, k * h * h)); } }, tie = (p, a, l) => { _w.subVectors(p, a); const d = _w.length() || 1e-5; p.addScaledVector(_w, l / d - 1); };
    // heavy cloth and a full satchel never fly up level: mn = how much of the length must still hang down
    const hang = (b, a, l, mn) => { _w.subVectors(b.p, a); if (_w.y <= -mn * l) return; const k = l * sqrt(1 - mn * mn) / max(1e-5, hypot(_w.x, _w.z)); _v.copy(b.p); b.p.set(a.x + _w.x * k, a.y - mn * l, a.z + _w.z * k); b.o.add(b.p).sub(_v); }, stf = 1 - smooth(-.12, -.4, C.py);
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < NSK; i++) {
        const b = this.panels[i], a = A[i], q = PANEL[i], o = a[3]; vex(b[0], 15, 5, a[1], 260); vex(b[1], 15, 4.2, a[2], 75); tie(b[0].p, a[0], q.l1); if (stf > 0) hang(b[0], a[0], q.l1, .8 * stf); tie(b[1].p, b[0].p, q.l2); if (stf > 0) hang(b[1], b[0].p, q.l2, .66 * stf);
        for (let j = 0; j < 2; j++) { const p = b[j].p, r = (j ? .19 : .185) + low; for (let g = 0; g < 2; g++) for (let f = 0; f < 2; f++) { const u = W[g][f], v = W[g][f + 1]; _w.subVectors(v, u); const k = clamp(_v.subVectors(p, u).dot(_w) / _w.lengthSq(), 0, 1); _w.multiplyScalar(k).add(u); _v.subVectors(p, _w); const d = _v.length(); if (d < r) { _v.addScaledVector(o, .09).normalize(); p.lerp(_w.addScaledVector(_v, r), .7); } } const y = this.floorY + .05; if (p.y < y) p.y = y; } if (low > 0) { const y = b[0].p.y - q.l2 * low * 9; if (b[1].p.y > y) { b[1].p.y = max(y, this.floorY + .05); b[1].o.y = b[1].p.y; } }
      }
      for (let i = 0; i < NSK - 1; i++) { const a = this.panels[i][1].p, b = this.panels[i + 1][1].p, l = PANEL[i].h.distanceTo(PANEL[i + 1].h) * 1.22; _w.subVectors(b, a); const d = _w.length(); if (d > l) { _w.multiplyScalar((d - l) / d * .4); a.add(_w); b.sub(_w); } }
      for (let j = 0; j < 2; j++) { const b = this.tail[j], w = wave(t * 5 + j, 1) * (1.5 + min(6, this.spd || 0) * 2.2); vex(b, 12, 4.5, null, 0); b.p.x += cs * w * h * h; b.p.z -= sn * w * h * h; b.p.x += .9 * gust * h * h; tie(b.p, j ? this.tail[0].p : TA, TAILL[j]); _q.copy(b.p).applyMatrix4(_m.copy(CW).invert()); const z = -.27 - (this.mkey[0] > 2 ? .03 : 0); if (_q.z > z && _q.y < .7) { _q.z += clamp(z - _q.z, -.03, .03); _q.applyMatrix4(CW); b.o.add(_q).sub(b.p); b.p.copy(_q); } }
      vex(this.bag, 22, 5, null, 0); tie(this.bag.p, BA, .3); hang(this.bag, BA, .3, .78); _q.copy(this.bag.p).applyMatrix4(_m.copy(PW).invert()); if (_q.x > -.33) { _q.x = -.33; _q.applyMatrix4(PW); this.bag.o.add(_q).sub(this.bag.p); this.bag.p.copy(_q); }
    }
    PANEL.forEach((q, i) => { const b = this.panels[i], a = A[i]; up1.subVectors(a[0], b[0].p); frameAt(Bn[SK + i * 2].matrixWorld, a[0], up1, a[3]); up1.subVectors(b[0].p, b[1].p); frameAt(Bn[SK + i * 2 + 1].matrixWorld, b[0].p, up1, a[3]); });
    fr1.set(sn, 1, cs); const f0 = _h.copy(fr1), tb = this.tail; up1.subVectors(TA, tb[0].p); frameAt(Bn[TA1].matrixWorld, TA, up1, fr1); fr1.copy(f0); up1.subVectors(tb[0].p, tb[1].p); frameAt(Bn[TA2].matrixWorld, tb[0].p, up1, fr1); up1.subVectors(BA, this.bag.p); fr1.set(sn, 0, cs); frameAt(Bn[BAG].matrixWorld, BA, up1, fr1);
  }
  lantern(dt, t, m, sim, c) {
    const { C, root, lm, lamp, lan, out, bones: Bn } = this, P = this.pw ||= new V3(), ln = .4 * this.ls; P.copy(this.lp).applyMatrix4(root); const stand = clamp(C.lg, 0, 1), off = clamp(C.lg + C.lb, 0, 1); this.hush = damp(this.hush || 0, off > .02 ? 1 : 0, off > .02 ? 12 : 2.2, dt); if (this.fresh) { lan.p.copy(P); lan.p.y -= ln; lan.o.copy(lan.p); }
    if (dt > 1e-5) { const n = max(1, Math.round(dt * 240)), h = dt / n; this.po ||= P.clone(); if (this.fresh) this.po.copy(P); for (let i = 1; i <= n; i++) { const e = exp(-(1.5 + 30 * stand + 9 * this.hush) * h); _w.copy(this.po).lerp(P, i / n); _v.subVectors(lan.p, lan.o).multiplyScalar(e); lan.o.copy(lan.p); lan.p.add(_v); lan.p.y -= 14.5 * h * h; _g.subVectors(lan.p, _w); _g.y = min(_g.y, -.5 * _g.length()); const lim = lerp(.95, .4, this.hush) * -_g.y, hz = hypot(_g.x, _g.z); if (hz > lim) { _g.x *= lim / hz; _g.z *= lim / hz; } if (stand > 0) { _g.x *= 1 - .2 * stand; _g.z *= 1 - .2 * stand; } _g.setLength(ln); lan.p.copy(_w).add(_g); } this.po.copy(P); }
    up1.subVectors(P, lan.p).normalize(); _y.set(0, 0, 0); const a = this.vy + .5 + .1 * wave(t * .8, 3); fr1.set(sin(a), 0, cos(a)); frameAt(lm.matrix, P, up1, fr1, this.ls); lm.matrixWorld.copy(lm.matrix); const F = _w.set(0, FLAME_Y, 0).applyMatrix4(lm.matrix); out.lantern.copy(F); this.lglow.value = .02 + 1.0 * lamp.level * (m.flame > .02 ? 1 : 0);
    // the light itself sits a little outside the lantern, away from his body, so he never blacks out half of the street
    const r = this.up_, bx = this.rx, bz = this.rz; let dx = F.x - bx, dz = F.z - bz, d = hypot(dx, dz) || 1e-3; if (d < .1) { dx = sin(this.vy + .9); dz = cos(this.vy + .9); d = 1; } const D2 = max(d, .98); lamp.x = bx + dx / d * D2; lamp.z = bz + dz / d * D2; lamp.y = F.y + .1 + .42 * r + .42 * stand; lamp.on = m.flame; lamp.intensity = 20 * (1 + .6 * r); lamp.range = (sim.lampRange || 9) * 1.35;
    // the wick
    const w = this.wk, k = this.wick; out.pole.copy(this.tip).applyMatrix4(root); if (w > .03) { k.x = out.pole.x; k.y = out.pole.y + .06; k.z = out.pole.z; k.on = w; if (this.lamps.length < 2) this.lamps.push(k); } else if (this.lamps.length > 1) { this.lamps.length = 1; k.level = 0; }
    out.chest.set(0, .2, .05).applyMatrix4(Bn[CHE].matrixWorld); out.head.set(0, .24, .02).applyMatrix4(Bn[HED].matrixWorld); for (let i = 0; i < 2; i++) { const f = this.feet[i]; out.feet[i].set(f.x, f.y + f.lift, f.z); out.hands[i].copy(this.grip[i]).applyMatrix4(root); } this.sphere.center.set(m.x, (m.y || 0) + 1.8, m.z);
  }
  get floorY() { return min(this.feet[0].y, this.feet[1].y); }
}
/** where the lantern hand would be if it were not busy */
function T_carry(c, man, o) { const a = c.az; return o.set(.1 + .62 * sin(a), 1.42 + man.C.py * .7, .02 + .62 * cos(a)); }

export function createMan(scene) { const man = new Man(scene); return { update(dt, t, sim) { man.update(dt, t, sim); }, clear() { man.clear(); }, lamps: man.lamps, out: man.out, man }; }
