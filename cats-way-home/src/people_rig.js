// People, part 2: posture and movement. One skeleton per visible person whose bones are solved every frame in the person's own space:
// feet stay planted in the world until they step, hands reach for what they hold, everything else hangs on the spine.
import { THREE, patchMaterial, addOutline, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';
import { NB, PEL, CHE, HED, UAL, FAL, HAL, UAR, FAR, HAR, THL, SHL, FTL, THR, SHR, FTR, SKL, SKR, TR, TL, TX, FRAMES, roleModel, palette, loadModel, lanternModel } from './people_body.js';

const { sin, cos, abs, max, min, hypot, sqrt, floor, PI, atan2 } = Math, V3 = THREE.Vector3, M4 = THREE.Matrix4;
const frac = x => x - floor(x), hash = n => frac(sin(n * 127.1 + 311.7) * 43758.5453);
const ease = u => u * u * (3 - 2 * u), bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
/** holds a value for a while, then turns quickly to the next one: glances, shifts of weight */
const glance = (t, per, s, q = .16) => { const k = floor(t / per), u = smooth(0, q, t / per - k); return lerp(hash(k - 1 + s), hash(k + s), u) * 2 - 1; };
/** keyframes [t0,v0, t1,v1, ...] */
/** keyframes: kf(t, t0, v0, t1, v1, ...). `arguments` instead of a rest array: nothing is allocated */
function kf(t, t0, v0) { const n = arguments.length; if (t <= t0) return v0; for (let i = 3; i < n; i += 2) if (t < arguments[i]) return lerp(arguments[i - 1], arguments[i + 1], ease((t - arguments[i - 2]) / (arguments[i] - arguments[i - 2]))); return arguments[n - 1]; }

// ------------------------------------------------------------ material: vertex brightness x the person's colours, cloth grain, glowing parts
function personMaterial(U, wheels = false) {
  const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { rim: { color: 0x9ab4e8, strength: .42, power: 2.4 }, cutaway: .95 }), base = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uTint = U.tint; sh.uniforms.uGlow = U.glow; if (wheels) sh.uniforms.uRoll = U.roll;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aCh; uniform vec3 uTint[8]; varying vec4 vBp;${wheels ? 'attribute vec3 aWh; uniform float uRoll;' : ''}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n{ int ch = int(aCh+.5); vBp = vec4(position, ch==8 ? 1. : 0.); if (ch<8) vColor.rgb *= uTint[ch]; }');
    if (wheels) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aWh.z>.5) { float a = uRoll/aWh.x, c = cos(a), s = sin(a); vec2 q = transformed.yz-aWh.xy; transformed.yz = aWh.xy+vec2(c*q.x-s*q.y, s*q.x+c*q.y); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vBp; uniform float uGlow;
      float ph3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float pn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(ph3(i),ph3(i+vec3(1,0,0)),f.x),mix(ph3(i+vec3(0,1,0)),ph3(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph3(i+vec3(0,0,1)),ph3(i+vec3(1,0,1)),f.x),mix(ph3(i+vec3(0,1,1)),ph3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 emit = diffuseColor.rgb*vBp.w; diffuseColor.rgb *= (1.-vBp.w)*(.84+.2*pn3(vBp.xyz*6.)+.14*pn3(vBp.xyz*vec3(26.,19.,26.)));')
      .replace('#include <opaque_fragment>', '{ float nz = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*vec3(.10,.11,.13)*(.35+.65*nz) + emit*vec3(2.6,1.55,.62)*uGlow; }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => key() + 'ppl' + (wheels ? 'w' : ''); return m;
}

// ------------------------------------------------------------ pose = named numbers in the adult mannequin's units
// p* pelvis offset + rotation, c* chest, h* head (h: relative to the person's heading), l*/r* hands: grip position, f = fingers (added to the forearm's direction), t = thumb, p = elbow, sp = 1: moves with the chest
// a*/b* left/right foot home (x, z, w yaw, p heel up, y lift), t* axis of the right hand's tool (up the shaft), q* its front, rD = hand's distance along it, lOn/lD left hand on the tool, tb = tool in the belt
// u* axis of the left tool, w* load, x* third tool, v? = visible, gg = lantern / basket put on the ground, j = jump
const D = { px: 0, py: 0, pz: 0, prx: 0, pry: 0, prz: 0, crx: 0, cry: 0, crz: 0, hrx: 0, hry: 0, hrz: 0, lx: .4, ly: 1.1, lz: .05, lfx: 0, lfy: 0, lfz: 0, ltx: 0, lty: 0, ltz: 1, lpx: .3, lpy: 0, lpz: -1, lsp: 1, rx: -.4, ry: 1.1, rz: .05, rfx: 0, rfy: 0, rfz: 0, rtx: 0, rty: 0, rtz: 1, rpx: -.3, rpy: 0, rpz: -1, rsp: 1, rk: 0,
  ax: .11, az: 0, aw: .16, ap: 0, ay: 0, bx: -.11, bz: 0, bw: -.16, bp: 0, by: 0, tx: 0, ty: 1, tz: 0, qx: 0, qy: 0, qz: 1, rD: 0, lOn: 0, lD: .6, tb: 0, ux: 0, uy: 1, uz: 0, wx: 0, wy: 0, wz: .6, wrx: 0, wry: 0, wrz: 0, wsp: 0, xx: 0, xy: 1.4, xz: .4, xrx: 0, xrz: 0, xsp: 1, xh: 0, vr: 0, vl: 0, vx: 0, vw: 0, gg: 0, j: 0, em: .4 };
const KEYS = Object.keys(D);
/** hanging or bent arm. fw = swing forward, bend = elbow, out = away from the body */
function arm(T, left, fw, out = .12, bend = .22) { const s = left ? 1 : -1, y = 2.02 - .42 * cos(fw) - .52 * cos(fw + bend), z = .42 * sin(fw) + .52 * sin(fw + bend), x = s * (.325 + out * .9); if (left) { T.lx = x; T.ly = y; T.lz = z; T.lsp = 1; } else { T.rx = x; T.ry = y; T.rz = z; T.rsp = 1; } }
const SET0 = new Set(['docker', 'worker', 'sweeper']), SET1 = new Set(['sailor', 'gardener', 'teamster']), SET2 = new Set(['sweeper', 'gardener']), SET3 = new Set(['fore', 'hip', 'hand']);
const L = (T, x, y, z, sp = 1) => { T.lx = x; T.ly = y; T.lz = z; T.lsp = sp; }, R = (T, x, y, z, sp = 1) => { T.rx = x; T.ry = y; T.rz = z; T.rsp = sp; };
const Lf = (T, x, y, z, a, b, c) => { T.lfx = x; T.lfy = y; T.lfz = z; T.ltx = a; T.lty = b; T.ltz = c; }, Rf = (T, x, y, z, a, b, c) => { T.rfx = x; T.rfy = y; T.rfz = z; T.rtx = a; T.rty = b; T.rtz = c; T.rk = 1; };
const Lp = (T, x, y, z) => { T.lpx = x; T.lpy = y; T.lpz = z; }, Rp = (T, x, y, z) => { T.rpx = x; T.rpy = y; T.rpz = z; };
const axis = (T, x, y, z, rD = 0) => { const l = hypot(x, y, z) || 1; T.tx = x / l; T.ty = y / l; T.tz = z / l; T.rD = rD; };
const feet = (T, ax, az, bx, bz, aw = .2, bw = -.2) => { T.ax = ax; T.az = az; T.aw = aw; T.bx = bx; T.bz = bz; T.bw = bw; };
/** tool whose far end (len below its origin) touches the point x,y,z while the right hand is at its place */
const reachTo = (T, x, y, z, len) => { const a = T.rx - x, b = T.ry - y, c = T.rz - z, l = hypot(a, b, c); axis(T, a, b, c, l - len); };
/** walking stick set down every `every` strides; hand at hx, hz */
function stick(T, c, hx, hz, every, len, fwd = .3) {
  let tz = hz + .06, ty = 0; if (c.walk) { const q = frac(c.ph / every), D2 = c.cyc * every / c.fs, st = .5; if (q < st) tz = hz + fwd - q * D2; else { const u = (q - st) / (1 - st); tz = lerp(hz + fwd - st * D2, hz + fwd, ease(u)); ty = .3 * sin(u * PI) * min(1, every); } tz = clamp(tz, hz - .75, hz + .75); }
  const l = len / c.fs, dz = tz - hz, h = sqrt(max(.1, l * l - dz * dz)); R(T, hx, ty + h, hz, 0); axis(T, 0, h, -dz); T.vr = 1; Rf(T, 0, -1.6, .6, 0, .2, 1); Rp(T, -.5, 0, -1);
}

const HIPS = T => { L(T, .36, 1.5, .04); Lf(T, -1.4, -.4, .7, 0, .6, -1); Lp(T, 1, 0, -.6); R(T, -.36, 1.5, .04); Rf(T, 1.4, -.4, .7, 0, .6, -1); Rp(T, -1, 0, -.6); };
const CLASP = (T, y = 1.36, z = .33) => { L(T, .055, y, z); Lf(T, -1.6, -.3, .1, -.2, .8, .6); Lp(T, 1, -.1, -.4); R(T, -.05, y - .03, z + .02); Rf(T, 1.6, -.3, .1, .2, .8, .6); Rp(T, -1, -.1, -.4); };
const BEHIND = T => { L(T, .07, 1.3, -.27); Lf(T, -1.4, -.5, 0, 0, .6, 1); Lp(T, 1, 0, -.5); R(T, -.07, 1.33, -.3); Rf(T, 1.4, -.5, 0, 0, .6, 1); Rp(T, -1, 0, -.5); };
/** what the arms do with the role's belongings, standing or walking. k = arm swing -1..1 (right arm forward) */
function belongings(T, c) {
  const { role, st, T: t, s } = c, w = c.walk; T.vl = st.tl ? 1 : 0;
  switch (role) {
    case 'sailor': L(T, .24, 1.93, .2); Lf(T, -.4, .6, -.4, -1, .3, 0); Lp(T, .5, -.4, .4); T.crz = -.05; break;
    case 'foreman': if (w || c.act === 'point') { L(T, .4, 1.38, .3); T.ux = -.1; T.uy = 1; T.uz = -.55; } else { L(T, .2, 1.58, .42); T.ux = -.15; T.uy = 1; T.uz = -.75; } Lf(T, -.6, .3, .8, 0, 1, -.2); Lp(T, .8, -.3, -.5); break;
    case 'teamster': case 'coachman': R(T, -.42, 1.36 + .03 * c.k, .3); axis(T, -.12, 1, -.38); T.vr = 1; Rp(T, -.7, 0, -.7); break;
    case 'fishwife': L(T, .6, 1.5, .34); Lf(T, .2, -.2, 1, -.4, .3, .2); Lp(T, 1, 0, -.4); if (!w) { R(T, -.35, 1.46, .1); Rf(T, 1.4, -.4, .7, 0, .6, -1); Rp(T, -.6, -.5, -.8); } T.prz = .05; T.crz = -.07; break;
    case 'woman': L(T, .14, 1.5, .4); Lf(T, -1, .1, .3, 0, 1, 0); Lp(T, 1, -.2, -.5); if (!w || s % 2 > 1) { R(T, -.02, 1.78, .3); Rf(T, 1.2, .4, .1, 0, .6, 1); Rp(T, -.8, -.5, .1); } break;
    case 'maid': L(T, .14, 1.46, .38); Lf(T, -1, .1, .3, 0, 1, 0); Lp(T, 1, -.2, -.5); if (!w) { R(T, .0, 1.36, .38); Rf(T, 1.4, 0, .3, 0, .8, .4); Rp(T, -1, -.2, -.4); } break;
    case 'oldman': stick(T, c, -.33, w ? .42 : .4, 1, 1.02, .22); if (!w) { L(T, -.24, T.ry + .05, .42, 0); Lf(T, -.6, -.8, .8, -.3, .3, .6); Lp(T, .8, -.2, -.3); } break;
    case 'gent': stick(T, c, -.42, w ? .2 : .16, 2, 1.02, .3); if (!w) { L(T, .16, 1.62, .27); Lf(T, -1.4, 0, .2, 0, 1, .2); Lp(T, 1, -.4, -.3); } break;
    case 'lady': if (c.v & 1) { T.vx = 1; L(T, .13, 1.5, .37); Lf(T, -2, 0, 0, 0, 1, .2); Lp(T, 1, -.2, -.3); R(T, -.13, 1.5, .37); Rf(T, 2, 0, 0, 0, 1, .2); Rp(T, -1, -.2, -.3); T.xx = 0; T.xy = 1.5; T.xz = .37; } else { stick(T, c, -.4, w ? .2 : .2, 2, .98, .26); L(T, .37, 1.3, .16); Lf(T, 0, -.5, .5, 0, .2, 1); Lp(T, 1, 0, -.6); } break;
    case 'police': T.vr = 1; if (w && s % 2 < 1.2) { R(T, -.46, 1.3 + .04 * c.k, .26); axis(T, .1, .75, .75 + .3 * c.k); } else { T.tb = 1; BEHIND(T); } break;
    case 'nurse': if (!w) CLASP(T, 1.42, .36); break;
    case 'footman': if (c.v & 1) { L(T, .25, 1.4, .43); Lf(T, -.3, 0, 1, 0, 1, 0); Lp(T, .8, -.2, -.6); R(T, -.25, 1.4, .43); Rf(T, .3, 0, 1, 0, 1, 0); Rp(T, -.8, -.2, -.6); } else { L(T, .5, 1.72, .36); Lf(T, .2, .3, 1.4, 1, .1, 0); Lp(T, .7, -1, -.2); R(T, -.1, 1.35, -.26); Rf(T, 1.6, 0, 0, 0, .8, .4); Rp(T, -1, 0, -.4); } break;
    case 'sweeper': case 'gardener': case 'groom': case 'worker': if (c.tool) { R(T, -.33, 1.7, .4); axis(T, -.06, -.73, .68, -.1); T.vr = 1; T.qx = 0; T.qy = 1; T.qz = .3; Rp(T, -.9, -.6, 0); } break;
    case 'lamplighter': R(T, -.34, 1.66, .4); axis(T, .02, .8, -.62, .1); T.vr = 1; Rp(T, -.9, -.6, 0); if (c.v !== 1) { L(T, .37, 2.0, .42); Lf(T, 0, 1, .3, -1, 0, 0); Lp(T, .8, -.7, 0); } break;
    case 'vendor': T.vx = 1; L(T, .4, 1.36, .5); Lf(T, 0, 0, 1, 0, 1, 0); Lp(T, 1, -.2, -.5); R(T, -.4, 1.36, .5); Rf(T, 0, 0, 1, 0, 1, 0); Rp(T, -1, -.2, -.5); T.xx = 0; T.xy = 1.36; T.xz = .5; break;
    case 'newsboy': L(T, .3, 1.42, .3); Lf(T, -.6, -.4, .8, 0, 1, 0); Lp(T, 1, 0, -.7); T.vr = 1; axis(T, 0, .4, 1); break;
    case 'cook': if (!w) CLASP(T, 1.56, .5); break;
    default: if (!w && st.idle === 'counter') HIPS(T);
  }
}
/** standing about: breathing, the weight on one leg, a wandering eye */
function stand(T, c) {
  const { T: t, s, st } = c, g = glance(t, 5.3 + s % 2, s, .2), long = st.skirt === 2; T.px = .05 * g; T.prz = .035 * g; T.crz = -.05 * g; T.pry = .05 * g; T.crx = st.lean * .5 + .01 * sin(t * 1.7 + s); T.py = -.012 - .006 * sin(t * 1.7 + s); T.hry = .5 * glance(t, 2.7 + s % 1.3, s + 7, .14); T.hrx = st.head * .6 - .14 + .05 * glance(t, 3.1, s + 3);
  arm(T, true, .02 + .02 * sin(t * 1.3 + s), .1, .24); arm(T, false, .03 - .02 * sin(t * 1.3 + s), .1, .24); const w = st.width + .02; feet(T, w, long ? .03 : .06, -w, -.02, st.out + .08, -st.out - .05);
  if (st.stoop) { T.crx = .42; T.prx = .1; T.hrx = .12; T.py = -.07; }
  belongings(T, c);
}
function walk(T, c) {
  const { st, spd: v, ph } = c, a = TAU * ph, k = clamp(v / 1.3, .3, 1.35), C = cos(a), S = sin(a), y = st.sway; c.k = C * k; T.pry = -.1 * C * k; T.cry = .13 * C * k * st.swing; T.prz = (.03 + .02 * y) * S * k; T.crz = -(.035 + .03 * y) * S * k; T.px = .025 * y * S; T.py = -.035 - .022 * st.bob * cos(2 * a) * k; T.crx = st.lean + .03 * k; T.prx = st.lean * .25; T.hrx = st.head - .12; T.hry = .22 * glance(c.T, 3.4, c.s + 5); T.hrz = .02 * y * S;
  const A = .5 * k * st.swing; arm(T, false, A * C - .04, .1 + .02 * y, .2 + .25 * max(0, C) * k); arm(T, true, -A * C - .04, .1 + .02 * y, .2 + .25 * max(0, -C) * k);
  if (st.stoop) { T.crx = .46; T.prx = .12; T.hrx = .1; T.py -= .05; } if (st.skip && v > 1.9) { T.py += .06 * abs(sin(a)); T.crx += .05; }
  belongings(T, c);
}
const CRATE = (T, y = 1.6, z = .5, sp = 1, x = 0) => { T.vw = 1; T.wx = x; T.wy = y; T.wz = z; T.wsp = sp; L(T, x + .4, y - .12, z, sp); Lf(T, 0, .1, 1.5, 0, 1, 0); Lp(T, .8, -.3, -.6); R(T, x - .4, y - .12, z, sp); Rf(T, 0, .1, 1.5, 0, 1, 0); Rp(T, -.8, -.3, -.6); };
const CARRY = {
  crate(T) { CRATE(T); T.crx = -.08; T.prx = -.04; T.hrx = .05; T.py -= .03; }, hay(T) { CRATE(T, 1.62, .55); T.crx = -.1; T.prx = -.04; T.py -= .03; },
  sack(T, c) { T.vw = 1; T.wx = -.24; T.wy = 2.3; T.wz = -.06; T.wrx = -.1; T.wry = -.12; T.wsp = 1; T.crx = .2; T.crz = .07; T.hrz = .16; T.hrx = .12; T.hry = .12; R(T, -.3, 2.12, .4); Rf(T, .2, 1, -.3, 1, 0, .2); Rp(T, -.8, -.7, .2); if (!c.walk) { L(T, .37, 1.5, .05); Lf(T, -1.4, -.4, .7, 0, .6, -1); Lp(T, 1, 0, -.6); } T.py -= .04; },
  barrel(T, c) { CARRY.sack(T, c); T.wy = 2.42; T.wrx = 0; T.wry = PI / 2; T.wz = .02; },
};
/** hands on a load standing on the ground at gx, gz (person space) */
const grab = (T, c, kind) => { const y = kind === 'crate' || kind === 'hay' ? .27 : .22; T.vw = 1; T.wx = c.gx; T.wy = y; T.wz = c.gz; T.wsp = 0; T.wry = kind === 'barrel' ? PI / 2 : kind === 'sack' ? PI / 2 : 0; const w = kind === 'crate' ? .4 : kind === 'hay' ? .5 : .42; L(T, c.gx + w, y + .02, c.gz, 0); Lf(T, 0, -.6, 1, 0, .5, 1); Lp(T, .9, .1, -.5); R(T, c.gx - w, y + .02, c.gz, 0); Rf(T, 0, -.6, 1, 0, .5, 1); Rp(T, -.9, .1, -.5); };
const squat = (T, k) => { T.py = -.46 * k; T.pz = -.2 * k; T.prx = .5 * k; T.crx = .5 * k; T.hrx = .45 * k; T.pry = T.prz = T.crz = 0; T.px = 0; feet(T, .24, .1, -.24, -.02, .35, -.35); };
const A_ = {}, B_ = {};
const blend = (T, a, b, k) => { for (const n of KEYS) T[n] = lerp(a[n], b[n], k); };
function liftDrop(T, c, up) {
  const kind = c.load || 'crate', t = c.t, k = up ? smooth(.72, 1.4, t) : 1 - smooth(0, .74, t), r = up ? 1 : 1 - smooth(.8, 1.35, t); if (!up && t > .8) { stand(T, c); T.vw = 0; const b = A_; Object.assign(b, T); squat(b, 1); grab(b, c, kind); L(b, b.lx + .1, .5, c.gz - .1, 0); R(b, b.rx - .1, .5, c.gz - .1, 0); b.vw = 0; Object.assign(B_, T); blend(T, B_, b, r); T.vw = 0; return; }
  stand(T, c); T.vl = 0; Object.assign(A_, T); squat(A_, up ? smooth(-.2, .4, t) : 1); grab(A_, c, kind); if (up && t < .3) A_.lx += .15 * (1 - t / .3), A_.rx -= .15 * (1 - t / .3); Object.assign(B_, T); CARRY[kind](B_, c); feet(B_, .22, .1, -.22, -.02, .3, -.3); blend(T, A_, B_, k); if (k > .02 && k < .98) T.wz += .12 * sin(k * PI); T.vw = 1;
}
/** both arms on a rolling barrel */
function barrel(T, c) {
  const a = TAU * c.ph, z = 1.0 / c.sc, r = .42 / c.sc, k = min(1, c.spd); T.vw = 1; T.wx = 0; T.wy = r; T.wz = z; T.wsp = 0; const ql = .82 + .42 * sin(a) * k, qr = .82 - .42 * sin(a) * k, o = r + .035; L(T, .27, r + o * cos(ql), z - o * sin(ql), 0); Lf(T, 0, -.3, 2, -1, .3, .2); Lp(T, 1, .2, -.4); R(T, -.27, r + o * cos(qr), z - o * sin(qr), 0); Rf(T, 0, -.3, 2, 1, .3, .2); Rp(T, -1, .2, -.4);
  T.py = -.2 + .015 * cos(2 * a); T.pz = -.16; T.prx = .5; T.crx = .52; T.hrx = .12; T.crz *= .4; T.vr = 0; if (!c.walk) feet(T, .16, .2, -.16, -.34, .1, -.25);
}

const ACTS = {
  lift: (T, c) => liftDrop(T, c, true), drop: (T, c) => liftDrop(T, c, false), roll(T, c) { stand(T, c); T.hry *= .5; barrel(T, c); },
  look(T, c) { stand(T, c); T.hry = .85 * glance(c.T, 2.1, c.s + 2, .2); T.cry = T.hry * .25; const q = c.t % 9, k = floor(c.s * 10) % 3; if (SET0.has(c.role) && !c.tool || c.role === 'groom' && !c.tool) { if (k) HIPS(T); } else if (SET1.has(c.role) && c.role !== 'gardener' && q > 1 && q < 4.5) { T.vr = 0; R(T, -.12, 2.44, .3); Rf(T, 1.4, .2, .3, .3, -.2, 1); Rp(T, -1, -.3, .2); T.hrx = -.05; } if (c.role === 'gent' && q > 2 && q < 5) { L(T, .12, 1.72, .36); T.hrx = .4; T.hry = .1; } if (c.role === 'foreman' && q < 5) { T.hrx = .42; T.hry = .25; R(T, .02, 1.56 + .02 * sin(c.T * 9), .48); Rf(T, .8, -.3, .4, 0, 1, .3); Rp(T, -1, -.3, -.2); } },
  smoke(T, c) { stand(T, c); const q = c.t % 6.5, u = bump(1.2, 1.9, 3.6, 4.4, q); T.em = .45 + 1.3 * bump(2, 2.4, 3, 3.6, q); T.vx = c.role === 'gent' ? 1 : T.vx; T.hrx -= .12 * bump(3.7, 4.3, 5.4, 6.2, q); if (c.role === 'oldman' || c.lantern) return; const x = T.lx, y = T.ly, z = T.lz; if (c.role !== 'gent' && c.role !== 'sailor') { L(T, .1, 1.62, .3); Lf(T, -1.4, 0, .3, 0, 1, .2); } else L(T, x, y, z); T.lx = lerp(T.lx, c.role === 'gent' ? .05 : .11, u); T.ly = lerp(T.ly, 2.2, u); T.lz = lerp(T.lz, .33, u); Lp(T, 1, -.8, 0); if (u > .5) Lf(T, -.4, 1, .1, -.6, .2, -.4); T.hry *= 1 - u; },
  point(T, c) { stand(T, c); const q = c.t % 4, a = -.25 + .7 * smooth(1.6, 2.4, q), y = 1.96 + .04 * sin(c.t * 7) * bump(.5, .8, 1.4, 1.7, q); R(T, -.32 - .82 * sin(.45 - a), y, .1 + .86 * cos(.45 - a)); Rf(T, 0, .1, 0, .2, 1, 0); Rp(T, -.6, -1, 0); T.hry = a - .35; T.cry = -.18 + a * .3; T.crx = .06; feet(T, .14, .16, -.14, -.1); },
  shovel(T, c) {
    stand(T, c); const q = c.t % 2.3, tipx = kf(q, 0, -.05, .5, -.05, 1.0, .1, 1.45, .95, 1.7, .95, 2.3, -.05), tipy = kf(q, 0, .3, .5, .06, .7, .12, 1.05, .75, 1.45, 1.05, 1.7, .85, 2.3, .3), tipz = kf(q, 0, .85, .5, 1.3, .7, 1.15, 1.05, .95, 1.45, .75, 1.7, .7, 2.3, .85), hx = kf(q, 0, -.3, .5, -.22, 1.05, -.34, 1.45, -.2, 2.3, -.3), hy = kf(q, 0, 1.15, .5, .86, .75, .8, 1.05, 1.12, 1.45, 1.22, 2.3, 1.15), hz = kf(q, 0, .1, .5, .42, 1.05, .12, 2.3, .1), a = hx - tipx, b = hy - tipy, d = hz - tipz, l = hypot(a, b, d), len = 1.26;
    axis(T, a, b, d); R(T, tipx + a / l * len, tipy + b / l * len, tipz + d / l * len, 0); T.vr = 1; T.lOn = 1; T.lD = .74; T.qx = kf(q, 1.1, 0, 1.5, .9, 2.2, 0); T.qy = 1; T.qz = .5; T.rk = 0; Rp(T, -.8, .4, -.8); Lp(T, .9, .1, -.4); feet(T, .2, .3, -.2, -.26, .15, -.5); const k = kf(q, 0, .4, .5, 1, .8, .9, 1.2, .3, 2.3, .4); T.py = -.1 - .16 * k; T.prx = .2 + .2 * k; T.crx = .22 + .25 * k; T.cry = kf(q, 0, .1, .6, 0, 1.45, .75, 1.8, .7, 2.3, .1); T.pry = T.cry * .35; T.hrx = .4; T.hry = T.cry; T.px = 0; T.prz = T.crz = 0; T.pz = kf(q, 0, -.1, .5, .06, 1.1, -.08, 2.3, -.1); },
  sweep(T, c) {
    stand(T, c); const q = frac(c.t / 1.55), out = q < .55, u = out ? ease(q / .55) : 1 - ease((q - .55) / .45), x = lerp(-.55, .5, u), y = out ? .0 : .1 * sin((q - .55) / .45 * PI), z = .86 + .12 * sin(u * PI); R(T, -.14 - .1 * u, 1.68, .3 - .04 * u, 0); reachTo(T, x, y, z, 1.97); T.vr = 1; T.lOn = 1; T.lD = .66; T.qx = 1; T.qy = 0; T.qz = .1; T.rk = 0; Rp(T, -1, .3, -.4); Lp(T, 1, -.2, -.2); T.crx = .3; T.prx = .12; T.py = -.06; T.cry = lerp(-.22, .28, u); T.pry = T.cry * .4; T.px = lerp(-.05, .05, u); T.hrx = .34; T.hry = lerp(-.2, .3, u); T.prz = T.crz = 0; feet(T, .17, .14, -.17, -.1, .25, -.3); },
  rake(T, c) {
    stand(T, c); const q = frac(c.t / 2.1), pull = q < .55, u = pull ? 1 - ease(q / .55) : ease((q - .55) / .45), z = lerp(.72, 1.55, u), y = pull ? .0 : .2 * sin((q - .55) / .45 * PI); R(T, -.16, lerp(1.56, 1.42, u), lerp(.2, .5, u), 0); reachTo(T, .02, y, z, 1.96); T.vr = 1; T.lOn = 1; T.lD = .64; T.qx = 0; T.qy = .4; T.qz = 1; T.rk = 0; Rp(T, -1, .2, -.4); Lp(T, 1, -.2, -.2); T.crx = lerp(.14, .42, u); T.prx = lerp(.04, .22, u); T.py = -.08; T.pz = lerp(-.1, .06, u); T.hrx = .32; T.hry = .05; T.cry = -.12; T.px = T.prz = T.crz = 0; feet(T, .15, .32, -.16, -.22, .1, -.4); },
  hang(T, c) {
    stand(T, c); const q = c.t % 3.2, d = 1 - smooth(.55, 1.15, q) + smooth(2.85, 3.2, q), y = lerp(2.5 + .03 * sin(c.t * 9) * bump(1.4, 1.6, 2.4, 2.6, q), .62, d), z = lerp(.44, .42, d), w = lerp(.4, .2, d), x = .3 * d; L(T, w + x, y, z, 0); R(T, -w + x, y, z, 0); Lf(T, 0, 1 - 2 * d, .3, -1, 0, 0); Rf(T, 0, 1 - 2 * d, .3, 1, 0, 0); Lp(T, 1, -.4, 0); Rp(T, -1, -.4, 0); T.vr = bump(.35, .55, 2.55, 2.7, q); T.gg = 1; T.py = -.34 * d; T.pz = -.14 * d; T.prx = .5 * d; T.crx = .62 * d - .1 * (1 - d); T.hrx = lerp(-.45, .4, d); T.hry = .2 * d; T.cry = .2 * d; T.prz = T.crz = 0; feet(T, .14, .08, -.13, -.04); if (d < .1) { T.ap = T.bp = .28 * bump(1.2, 1.5, 2.4, 2.7, q); } },
  play(T, c) { stand(T, c); const q = c.t % .75 / .75, j = max(0, sin(q * PI * 1.25)), cr = q > .8 ? sin((q - .8) / .2 * PI) : 0; T.j = .42 * j; T.py = -.1 * cr - .02; T.vr = 1; R(T, -.52, 2.35 + .2 * j, .15, 0); axis(T, -.3, 1, .2); L(T, .52, 2.25 + .2 * j, .1, 0); T.crx = -.05 + .2 * cr; T.hrx = -.12; T.ap = T.bp = .5 * j; hoopAt(T, c, true); },
  sell(T, c) {
    stand(T, c); const q = (c.t + c.s) % 9; T.hry = .5 * glance(c.T, 2.3, c.s, .2); if (c.role === 'vendor' || c.role === 'footman') { const g = bump(1, 1.6, 4, 4.7, q); if (c.role === 'vendor') { T.rx = lerp(T.rx, -.42, g); T.ry = lerp(T.ry, 1.95 + .1 * sin(c.T * 5), g); T.rz = lerp(T.rz, .55, g); if (g > .5) Rf(T, 0, .5, .8, -1, .2, 0); } else T.crx = .12 * g; T.crx += .05 * g; return; }
    const lean = bump(4.6, 5.3, 8.1, 8.9, q), g = bump(.3, .9, 3.6, 4.4, q); L(T, .42, 1.26, .8, 0); Lf(T, 0, -.4, 1, -1, 0, .3); Lp(T, 1, .1, -.6); T.crx = .24; T.prx = .12; T.pz = .02; T.vr = g; T.hrx = .02; R(T, lerp(-.42, -.2, g), lerp(1.26, 1.78 + .06 * sin(c.T * 4.2), g), lerp(.8, .74, g), 0); Rf(T, 0, -.2, 1, 1, .4, .2); T.rk = 1; Rp(T, -1, -.3, -.4); axis(T, .15, .95, -.25); if (c.role === 'fishmonger') axis(T, .2, 1, .1); T.crx += .08 * lean; if (lean > .3 && c.s % 2 > 1) { R(T, -.62, 1.7 + .08 * sin(c.T * 3), .5, 0); Rf(T, -.2, .3, .6, -1, .3, 0); } },
  pack(T, c) { stand(T, c); const q = c.t % 5, k = kf(q, 0, 0, 1.1, 1, 2.0, 1, 3.4, 0, 5, 0), y = lerp(.5, 1.42, k), z = lerp(.5, .7, k), x = lerp(.32, 0, k); CRATE(T, y, z, 0, x); const d = 1 - k; T.py = -.34 * d; T.pz = -.16 * d; T.prx = .42 * d + .05; T.crx = .5 * d + .1; T.hrx = .3; T.hry = lerp(.4, .1, k); T.cry = .25 * d; T.vr = 0; T.prz = T.crz = 0; feet(T, .22, .08, -.2, -.04); },
  lamp(T, c) { stand(T, c); const q = c.t, k = smooth(.2, 1.3, q) * (1 - smooth(3, 3.5, q)), X = c.lx, Y = c.ly, Z = c.lz; const hx = -.2, hy = 2.12, hz = .36, a = X - hx, b = Y - hy, d = Z - hz, l = hypot(a, b, d), x0 = T.tx, y0 = T.ty, z0 = T.tz; R(T, lerp(T.rx, hx, k), lerp(T.ry, hy, k), lerp(T.rz, hz, k), 0); axis(T, lerp(x0, a / l, k), lerp(y0, b / l, k), lerp(z0, d / l, k), lerp(.1, 1.76 - l, k)); T.rk = 0; T.lOn = k; T.lD = .56; T.hrx = -.55 * k; T.hry = atan2(X, Z) * .7 * k; T.crx = -.12 * k; feet(T, .15, .14, -.14, -.08); T.em = 1; },
  signal(T, c) { stand(T, c); T.vr = 1; T.tb = 1; T.py = 0; T.crx = -.05; const h = c.hold; if (h) { R(T, -.42, 2.78, .3); Rf(T, 0, 4, 0, 1, 0, 0); Rp(T, -1, -.2, .1); L(T, 1.12, 2.0, .14); Lf(T, 0, 1.6, .2, 0, .2, -1); Lp(T, .2, -1, 0); T.hry = .2 * glance(c.T, 1.6, c.s); T.hrx = -.04; } else { const w = .5 + .5 * sin(c.T * 4.4); L(T, lerp(.92, .5, w), lerp(1.86, 2.18, w), lerp(.5, .24, w)); Lf(T, 0, .4, 0, 0, 1, -.4); Lp(T, .6, -1, -.2); R(T, -1.02, 1.92, .22); Rf(T, 0, 0, .2, 0, 1, 0); Rp(T, -.2, -1, 0); T.hry = .55 * glance(c.T, 1.9, c.s, .2); T.cry = .1 * w; } feet(T, .17, .03, -.17, 0, .3, -.3); },
  call(T, c) { stand(T, c); const w = sin(c.T * 7), g = bump(.4, .8, 3.4, 3.9, (c.t + c.s) % 5.5); R(T, lerp(-.45, -.36 + .13 * w, g), lerp(1.5, 2.72, g), lerp(.5, .18, g)); axis(T, .3 * w * g, 1, .2); T.vr = 1; T.qx = 0; T.qy = 0; T.qz = 1; T.rk = 0; Rp(T, -1, -.3, 0); T.hrx = -.16 * g; T.crx = -.06; T.py += .03 * abs(w) * g - .02; T.cry = -.15 * g; T.hry = .5 * glance(c.T, 1.7, c.s, .2); T.ap = T.bp = .1 * abs(w) * g; },
  wait(T, c) { stand(T, c); if (c.role === 'foreman') { T.hrx = .25; } },
  kneel(T, c) {
    stand(T, c); const long = c.st.skirt === 2, t = c.t, w = sin(c.T * 3); T.vl = 0; T.vr = 0; T.lOn = 0; T.tb = c.role === 'police' ? 1 : 0; T.pry = T.prz = T.crz = T.px = 0; if (long) { T.py = -.64; T.pz = -.14; feet(T, .13, -.46, -.13, -.42, .05, -.05); T.ap = T.bp = 1.15; } else { T.py = -.6; T.pz = -.1; feet(T, .19, .3, -.13, -.5, .1, -.1); T.bp = 1.15; } T.prx = .16; T.gg = 1;
    if (c.bowl) { const k = smooth(.3, .78, t), u = smooth(.8, .95, t); T.crx = .3 + .34 * k; const y = lerp(1.0, .2, k), z = lerp(.52, .9, k); T.vx = 1 - u; T.xh = 1; L(T, .17, y, z, 0); Lf(T, -.4, -.3, 1, .4, .8, 0); R(T, -.17, y, z, 0); Rf(T, .4, -.3, 1, -.4, .8, 0); T.xx = 0; T.xy = y + .02; T.xz = z; T.xsp = 0; }
    else { T.crx = .4 + .03 * w; R(T, -.16 + .02 * w, .52 + .03 * w, .82, 0); Rf(T, .1, -.1, 1, -1, .25, 0); L(T, .22, long ? .74 : .82, .42, 0); Lf(T, 0, -.5, 1, -1, .1, .2); if (c.role === 'cook') { L(T, .34, .6 + .03 * w, .72, 0); Lf(T, -.1, -.1, 1, 1, .25, 0); } }
    Lp(T, 1, .1, -.5); Rp(T, -1, .1, -.5); T.hrx = .34; T.hry = 0; T.hrz = .12 * sin(c.T * .9 + c.s); },
  open(T, c) { stand(T, c); const k = smooth(.45, 1.5, c.t), r = smooth(0, .35, c.t); T.vl = T.gg = 0; if (c.st.tl) T.gg = 1, T.vl = 1; T.vr = 0; L(T, .16, 1.44, lerp(.5, lerp(.86, .5, k), r), 0); Lf(T, -.3, .2, 1, 0, 1, 0); Lp(T, 1, -.4, -.3); R(T, -.1, 1.6, lerp(.5, lerp(.86, .5, k), r), 0); Rf(T, .3, .2, 1, 0, 1, 0); Rp(T, -1, -.4, -.3); T.crx = lerp(.25, -.16, k); T.prx = lerp(.08, -.1, k); T.pz = lerp(.08, -.12, k); T.py = -.06; T.hry = 0; feet(T, .14, lerp(.28, .1, k), -.14, lerp(-.16, -.34, k)); },
  cook(T, c) { stand(T, c); const a = c.T * 5.2; T.vx = T.vr = 1; T.xx = .08; T.xy = 1.5; T.xz = .46; T.xrz = .12; T.xrx = .1; L(T, .3, 1.42, .5); Lf(T, -.8, -.1, .7, .6, .8, 0); Lp(T, 1, -.2, -.5); const x = .06 + .07 * cos(a), z = .45 + .06 * sin(a); R(T, x - .1, 1.86, z + .02); axis(T, -.16 + .1 * cos(a), 1, .06 + .1 * sin(a), 0); Rp(T, -1, .1, -.2); T.crx = .06; T.crz += .015 * sin(a); T.cry = .03 * cos(a); T.hrx = .36; T.hry = .1 + .2 * glance(c.T, 4, c.s); T.pry += .02 * sin(a); },
  todoor(T, c) { stand(T, c); const k = smooth(0, .5, c.t); L(T, .12, lerp(1.5, 1.86, k), .32); R(T, -.1, lerp(1.5, 1.84, k), .34); Lf(T, -.8, 1.4, 0, 0, .3, -1); Rf(T, .8, 1.4, 0, 0, .3, -1); T.crx = -.02; T.hrx = .08; },
  welcome(T, c) { stand(T, c); const w = sin(c.T * 2.6); L(T, .52, 1.42 + .03 * w, .5); Lf(T, 0, 0, .8, 1, .3, 0); R(T, -.52, 1.42 - .03 * w, .5); Rf(T, 0, 0, .8, -1, .3, 0); Lp(T, 1, -.3, -.5); Rp(T, -1, -.3, -.5); T.crx = .2; T.prx = .08; T.hrx = .22; T.hrz = .09 * w; T.py = -.05; },
};
function hoopAt(T, c, held) { const f = c.fs; T.vw = 1; T.wsp = 0; if (held) { T.wx = -.62 / f; T.wy = .47 / f; T.wz = .12 / f; T.wrz = -.14; } else { T.wx = -.4 / f; T.wy = .465 / f; T.wz = .62 / f; T.wrz = .03 * sin(c.ph * TAU); } }
const PUSH = {
  hoop(T, c) { hoopAt(T, c, false); const y = 1.5 + .12 * sin(c.ph * TAU * 2), x = -.42, z = .42; R(T, x, y, z, 0); T.vr = 1; axis(T, 0, .22, 1); Rp(T, -.7, -.2, -.7); },
  pram(T, c) { const z = 1.2; T.vw = 1; T.wx = 0; T.wy = 0; T.wz = z / c.sc; T.wsp = 0; const y = 1.1 / c.sc, q = (z - .83) / c.sc; L(T, .2, y, q, 0); Lf(T, 0, -.4, 2, -1, .1, .2); Lp(T, 1, -.1, -.6); R(T, -.2, y, q, 0); Rf(T, 0, -.4, 2, 1, .1, .2); Rp(T, -1, -.1, -.6); T.crx = .1; if (!c.walk) T.hrx = .22; },
  barrel,
};

// ------------------------------------------------------------ the rig
const INV = {}; for (const k in FRAMES) INV[k] = FRAMES[k].R.map(r => new M4().makeTranslation(-r[0], -r[1], -r[2]));
const _x = new V3(), _y = new V3(), _z = new V3(), _d = new V3(), _p = new V3(), _q = new V3(), _w = new V3(), _g = new V3(), _h = new V3(), _s = new V3(), _pole = new V3(), _e = new THREE.Euler(), _m = new M4(), _m2 = new M4(), SHOULDER = [new V3(), new V3()], GRIPS = [new V3(), new V3()], ELB = new V3(), WRI = new V3(), HIP = new V3(), CTX = {}, POSE = {};
const euler = (m, x, y, z, px, py, pz) => { m.makeRotationFromEuler(_e.set(x, y, z, 'YXZ')); m.elements[12] = px; m.elements[13] = py; m.elements[14] = pz; return m; };
/** basis from an up axis and a front hint */
function frameAt(m, pos, up, hint, sx = 1, sy = sx, sz = sx) { _y.copy(up).normalize(); _z.copy(hint).addScaledVector(_y, -hint.dot(_y)); if (_z.lengthSq() < 1e-5) _z.set(_y.y, _y.z, _y.x).addScaledVector(_y, -(_y.y * _y.x + _y.z * _y.y + _y.x * _y.z)); _z.normalize(); _x.crossVectors(_y, _z); const e = m.elements; e[0] = _x.x * sx; e[1] = _x.y * sx; e[2] = _x.z * sx; e[3] = 0; e[4] = _y.x * sy; e[5] = _y.y * sy; e[6] = _y.z * sy; e[7] = 0; e[8] = _z.x * sz; e[9] = _z.y * sz; e[10] = _z.z * sz; e[11] = 0; e[12] = pos.x; e[13] = pos.y; e[14] = pos.z; e[15] = 1; return m; }
const ax1 = new V3(), up1 = new V3(), fr1 = new V3();
/** two-bone limb from a to b (b is pulled in when out of reach) bending toward pole; sg = 1 knee, -1 elbow */
function limb(A, B, a, b, l1, l2, pole, sg) {
  _d.subVectors(b, a); let d = _d.length() || 1e-4; const mx = (l1 + l2) * .998, mn = abs(l1 - l2) + .05; _d.multiplyScalar(1 / d); if (d > mx || d < mn) { d = clamp(d, mn, mx); b.copy(a).addScaledVector(_d, d); }
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_p.lengthSq() < 1e-4) _p.set(0, 0, sg).addScaledVector(_d, -_d.z * sg); _p.normalize(); const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), s = sqrt(1 - c * c); _q.copy(a).addScaledVector(_d, c * l1).addScaledVector(_p, s * l1);
  ax1.crossVectors(_p, _d).multiplyScalar(sg); up1.subVectors(a, _q); fr1.crossVectors(ax1, up1); frameAt(A, a, up1, fr1); up1.subVectors(_q, b); fr1.crossVectors(ax1, up1); ELB.copy(_q); frameAt(B, _q, up1, fr1);
}
const armKeys = q => Object.fromEntries(['fx', 'fy', 'fz', 'px', 'py', 'pz', 'tx', 'ty', 'tz'].map(k => [k, q + k])), LK = armKeys('l'), RK = armKeys('r');
const FEETK = [['ax', 'az', 'aw', 'ap', 'ay'], ['bx', 'bz', 'bw', 'bp', 'by']];

export class Rig {
  constructor(scene) {
    this.scene = scene; this.U = { tint: { value: Array.from({ length: 8 }, () => new THREE.Color(1, 1, 1)) }, glow: { value: 1 }, roll: { value: 0 } }; this.LU = { tint: this.U.tint, glow: { value: 1 } };
    this.bones = []; for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; this.bones.push(b); } this.M = this.bones.map(() => new M4()); this.skel = new THREE.Skeleton(this.bones, INV.man);
    this.sphere = new THREE.Sphere(new V3(), 2.1); this.cur = { ...D }; this.from = { ...D }; this.root = new M4(); this.feet = [0, 1].map(() => ({ x: 0, z: 0, w: 0, sw: 0, u: 0, ox: 0, oz: 0, ow: 0, pitch: 0, lift: 0, d: .3 })); this.loadM = new M4(); this.hand = new V3();
    this.lamp = { x: 0, y: 0, z: 0, color: 0xffa050, intensity: 10, range: 7, flicker: .2, seed: 1, shadow: false, kind: 'lantern', on: 1, level: 1 }; this.lit = false;
  }
  assign(p) {
    const seed = p.seed ?? Math.abs(p.id || 0) * 131 + 7; // the cook at home has none
    const m = this.model = roleModel(p.role, floor(hash(seed % 9973) * 64)), h = hash(seed % 7919 + 3), pal = palette(p.role, seed); this.p = p; this.st = m.st; this.fr = m.fr; this.fs = m.fr.shY / 2.02; this.sc = lerp(m.st.size[0], m.st.size[1], h); this.s = (seed % 1000) / 1000 * 40; for (let i = 0; i < 7; i++) this.U.tint.value[i + 1].set(pal[i]); this.U.tint.value[0].set(0xffffff);
    if (!this.mesh) { const q = this.mesh = new THREE.SkinnedMesh(m.geo, personMaterial(this.U)); q.bindMode = 'detached'; q.boundingSphere = this.sphere; q.bind(this.skel, new M4()); q.castShadow = q.receiveShadow = true; q.matrixAutoUpdate = false; this.hull = addOutline(q, .024, undefined, .95); this.hull.matrixAutoUpdate = false; this.scene.add(q); }
    this.mesh.geometry = m.geo; this.hull.geometry = m.geo.userData.hull; this.skel.boneInverses = INV[m.st.fr]; this.key = null; this.bl = 1; this.ph = hash(seed % 1013); this.g0 = p.gait || 0; this.fresh = true; this.moving = false; this.nw = 0; this.look = 0; this.pit = 0; this.linger = 0; this.lx = p.x; this.lz = p.z; this.lface = p.face; this.grown = 0; this.roll = 0; this.acc = 0;
    this.tool = !!(m.st.tr && (SET2.has(p.role) || p.act === 'sweep' || p.act === 'shovel' || p.act === 'rake' || p.route?.some(r => r.act === 'sweep' || r.act === 'shovel' || r.act === 'rake')) || m.role === 'police'); this.lamseed = seed % 97; this.lamp.level = 1; return this;
  }
  show(v) { if (this.mesh) this.mesh.visible = v; if (!v) { if (this.load) this.load.visible = false; if (this.lan) this.lan.visible = false; this.lit = false; this.fresh = true; } }
  release() { this.show(false); this.p = null; }
  setLoad(kind) { const g = loadModel(kind); if (!this.load) { this.load = new THREE.Mesh(g, personMaterial(this.U, true)); this.load.castShadow = this.load.receiveShadow = true; this.load.matrixAutoUpdate = false; this.load.matrixWorldAutoUpdate = false; this.scene.add(this.load); } this.load.geometry = g; this.load.visible = true; }

  /** world spot -> person space */
  local(x, z, o) { const X = (x - this.p.x) / this.sc, Z = (z - this.p.z) / this.sc; o.x = X * this.cs - Z * this.sn; o.z = X * this.sn + Z * this.cs; return o; }
  /** pose units -> person space; sp = 1: moves with the chest */
  pt(o, x, y, z, sp) { const { fs, fr, M } = this; o.set(x, y, z).multiplyScalar(fs); if (sp > 0) { _q.set(o.x, o.y - fr.R[CHE][1], o.z).applyMatrix4(M[CHE]); o.lerp(_q, sp); } return o; }
  reach(i, G) { const { fs, fr, M, cur: C } = this; // G = wanted grip; solved wrist, forearm, hand
    const l = i === 0, u = l ? UAL : UAR, S = SHOULDER[i], n = l ? LK : RK, gr = fr.grip; S.set(fr.R[u][0], fr.R[u][1] - fr.R[CHE][1], 0); const up = smooth(1.9, 2.5, (l ? C.ly : C.ry)) * .07 * fs; S.y += up; S.x -= sign0(S.x) * up * .4; S.applyMatrix4(M[CHE]); const fx = C[n.fx], fy = C[n.fy], fz = C[n.fz]; _pole.set(C[n.px], C[n.py], C[n.pz]);
    _g.subVectors(G, S).normalize(); for (let k = 0; k < 2; k++) { _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); WRI.copy(G).addScaledVector(_h, -gr); limb(M[u], M[u + 1], S, WRI, fr.U, fr.F, _pole, -1); _g.subVectors(WRI, ELB).normalize(); }
    _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); G.copy(WRI).addScaledVector(_h, gr); up1.copy(_h).multiplyScalar(-1); if (l ? C.lOn > .5 : (C.vr > .5 && C.rk < .5 && C.tb < .5)) fr1.set(C.tx, C.ty, C.tz); else fr1.set(C[n.tx], C[n.ty], C[n.tz]); frameAt(M[u + 2], WRI, up1, fr1); if (l) { this.elb ||= new V3(); this.elb.copy(ELB); this.wri ||= new V3(); this.wri.copy(WRI); }
  }
  update(dt, t, sim) {
    const { p, st, fr, fs, sc, M, feet: F } = this, C = this.cur, cat = sim.cat, T = POSE, c = CTX; if (abs(p.x - this.lx) + abs(p.z - this.lz) > 2.5) { this.fresh = true; this.g0 = p.gait; }
    const dg = clamp((p.gait || 0) - this.g0, 0, .5); this.g0 = p.gait || 0; const v = p.v || 0; this.moving = p.state !== 'act' && v > (this.moving ? .1 : .22); if (this.moving && p.act && p.act !== 'walk' && ACTS[p.act] && p.act !== 'look') this.moving = false; const mv = this.moving; this.lx = p.x; this.lz = p.z;
    // --- what is going on
    const child = st.fr === 'child', load = p.load, carry = p.carry && CARRY[p.carry] ? p.carry : null, rolls = load === 'barrel' && !carry && (p.act === 'roll' || mv && p.route?.[p.i]?.act !== 'lift' || p.act === 'walk' && p.route?.[p.i]?.act === 'roll'), push = rolls ? 'barrel' : load === 'pram' || load === 'hoop' ? load : null;
    c.role = p.role; c.v = this.model.v; c.st = st; c.T = t; c.t = p.t; c.s = this.s; c.walk = mv; c.k = 0; c.fs = fs; c.sc = sc; c.load = load === 'pram' || load === 'hoop' ? null : load; c.tool = this.tool; c.lantern = p.lantern; c.ph = this.ph; c.nw = this.nw; c.hold = !!sim.signal?.hold; c.bowl = p.bowl !== undefined && !p.bowl; c.act = p.act;
    const vv = v / sc; c.spd = vv; const spd = min(vv, 3), run = child && spd > 1.9, step = (.44 + .28 * spd) * st.step * (child ? .74 : 1), cyc = 2 * step * sc, duty = run ? .44 : .62; c.cyc = 2 * step; if (mv) this.ph += dg / cyc; c.ph = this.ph;
    const act = mv ? 'walk' : p.act === 'walk' || p.act === 'pass' || p.act === 'hold' || p.act === 'watch' || !ACTS[p.act] ? 'idle' : p.act, sn = sin(p.face), cs = cos(p.face);
    this.sn = sn; this.cs = cs;
    // ground spot of what is lifted or put down
    if ((act === 'lift' || act === 'drop') && (this.key !== act || !this.spot)) { const f = p.route?.[p.i]?.face ?? p.face; this.spot = { x: p.x + sin(f) * .66 * sc, z: p.z + cos(f) * .66 * sc, f }; } if (this.spot) { this.local(this.spot.x, this.spot.z, _g); c.gx = _g.x; c.gz = _g.z; }
    if (act === 'lamp') { const id = p.route?.[p.i]?.lampId, l = this.key === 'lamp' && this.lampRef?.id === id ? this.lampRef : this.lampRef = id != null && sim.level.lamps.find(q => q.id === id); if (l) { this.local(l.x, l.z, _g); c.lx = _g.x / fs; c.ly = (l.y - .1 - p.y) / sc / fs; c.lz = _g.z / fs; } else { c.lx = .3; c.ly = 3.6; c.lz = .8; } }
    for (const k of KEYS) T[k] = D[k]; if (mv) walk(T, c); else if (act === 'idle') stand(T, c); else ACTS[act](T, c);
    if (carry && act !== 'lift' && act !== 'drop') { T.vr = 0; T.vl = 0; CARRY[carry](T, c); } if (push && (act === 'walk' || act === 'idle' || act === 'look' || act === 'roll')) PUSH[push](T, c);
    // the cat: heads turn, children point and wave
    let want = 0; const dc = hypot(cat.x - p.x, cat.z - p.z), bow = act === 'kneel' || p.state === 'greet' || p.role === 'cook' && p.home && p.state !== 'cook'; if (p.notice > 2.6 || bow || p.state === 'watch' || p.state === 'hold') want = dc < 7 ? 1 : 0; this.nw = damp(this.nw, want, 6, dt); this.local(cat.x, cat.z, _g); if (want || this.nw > .05) { const a = clamp(atan2(_g.x, _g.z), -1.25, 1.25), hy = 2.3 * fs, el = clamp(atan2(hy + C.py * fs - (cat.y + .5 - p.y) / sc, max(.5, hypot(_g.x, _g.z))), -.4, .75) * .8; this.look = damp(this.look, a, 9, dt); this.pit = damp(this.pit, el, 9, dt); }
    if (this.nw > .01) { T.hry = lerp(T.hry, this.look, this.nw); T.hrx = lerp(T.hrx, this.pit, this.nw); if (abs(this.look) > .5) T.cry += .3 * this.look * this.nw; if (child && !mv && act !== 'play' && act !== 'call' && this.nw > .1) { const k = this.nw, w = sin(t * 9), pt = floor(this.s) % 2; const x = pt ? -.3 + .85 * sin(this.look) : -.66 + .16 * w, y = pt ? 1.72 : 2.72, z = pt ? .85 * cos(this.look) : .16; T.rx = lerp(T.rx, x, k); T.ry = lerp(T.ry, y, k); T.rz = lerp(T.rz, z, k); T.rsp = 1; if (!pt) Rf(T, .3 * w, 1, 0, 1, 0, 0); else Rf(T, 0, 0, 0, 0, 1, 0); T.vr = 0; Rp(T, -1, -.6, 0); } }
    // the lantern takes the left hand
    if (p.lantern) { if (SET3.has(st.tl)) T.vl = 0; const two = T.lOn > .5 || act === 'kneel' || act === 'open' || act === 'pack' || carry; if (two) T.gg = 1; else { T.gg = 0; L(T, .5 + .02 * sin(t * 1.1 + this.s), 1.42 + .02 * c.k, .4); Lf(T, 0, -.5, 1, 0, .1, 1); Lp(T, .8, -.3, -.5); } }
    // --- soft change between activities
    if (act !== this.key || carry !== this.kc) { if (this.key != null && !this.fresh) { Object.assign(this.from, C); this.bl = 0; } this.key = act; this.kc = carry; } if (this.fresh) this.bl = 1; this.bl = min(1, this.bl + dt / (act === 'lift' || act === 'drop' ? .2 : .32)); const b = ease(this.bl); if (b >= 1) for (const k of KEYS) C[k] = T[k]; else { for (const k of KEYS) C[k] = lerp(this.from[k], T[k], b); C.vr = b > .5 ? T.vr : this.from.vr; C.tb = T.tb; C.wsp = T.wsp === this.from.wsp ? T.wsp : C.wsp; }

    // --- feet: planted in the world
    for (let i = 0; i < 2; i++) {
      const f = F[i], K = FEETK[i], sd = i ? -1 : 1, hx = C[K[0]] * (child ? .74 : 1) * sc, hz = C[K[1]] * fs * sc, hw = p.face + C[K[2]];
      if (this.fresh) { f.sw = 0; f.x = p.x + hx * cs + hz * sn; f.z = p.z - hx * sn + hz * cs; f.w = hw; f.lift = 0; f.pitch = 0; }
      if (mv) {
        const q = frac(this.ph + i * .5), half = duty * cyc / 2; if (q < duty) { if (f.sw === 1 || f.sw === 2 && q > .2) f.sw = 0; const s = q / duty; f.lift = 0; f.pitch = f.sw ? f.pitch : s < .16 ? -.3 * (1 - s / .16) * min(1, vv) : .85 * ease(clamp((s - .55) / .45, 0, 1)) * min(1, vv); if (f.sw === 2) f.sw = 0; const lx = f.x - p.x, lz = f.z - p.z, z = lx * sn + lz * cs, x = lx * cs - lz * sn; if (abs(z) > half + .3 || abs(x) > .5) { const wx = st.width * sd * sc, wz = clamp(z, -half, half); const e = 1 - Math.exp(-16 * dt); f.x = lerp(f.x, p.x + wx * cs + wz * sn, e); f.z = lerp(f.z, p.z - wx * sn + wz * cs, e); f.w += angDiff(f.w, p.face) * e; f.lift = .05 * sc; } }
        else { if (f.sw !== 1) { f.sw = 1; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.op = f.pitch; } const u = (q - duty) / (1 - duty), e = ease(u), wx = st.width * sd * sc, wz = half + (1 - u) * (1 - duty) * cyc - .03, X = p.x + wx * cs + wz * sn, Z = p.z - wx * sn + wz * cs; f.x = lerp(f.ox, X, e); f.z = lerp(f.oz, Z, e); f.w = f.ow + angDiff(f.ow, p.face + st.out * .8 * sd) * e; f.lift = (run ? .2 : .085) * sin(PI * min(1, u * 1.08)) * sc * min(1.2, .4 + vv * .5); f.pitch = lerp(f.op, -.3 * min(1, vv), smooth(.1, .85, u)); }
      } else {
        const X = p.x + hx * cs + hz * sn, Z = p.z - hx * sn + hz * cs, o = F[1 - i]; if (f.sw === 1) { f.sw = 2; f.u = 0; f.d = .22; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = f.lift; f.op = f.pitch; }
        const far = hypot(f.x - X, f.z - Z), tw = abs(angDiff(f.w, hw)); if (!f.sw && o.sw !== 2 && (far > .07 || tw > .4) ) { f.sw = 2; f.u = 0; f.d = far > .5 ? .3 : .24; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = 0; f.op = f.pitch; }
        if (f.sw === 2) { f.u += dt / f.d; const u = min(1, f.u), e = ease(u); f.x = lerp(f.ox, X, e); f.z = lerp(f.oz, Z, e); f.w = f.ow + angDiff(f.ow, hw) * e; f.lift = lerp(f.ol, 0, e) + .07 * sin(PI * u) * sc; f.pitch = lerp(f.op, C[K[3]], e); if (u >= 1) f.sw = 0; } else { f.pitch = damp(f.pitch, C[K[3]], 14, dt); f.lift = C[K[4]] * sc; }
      }
    }

    // --- spine
    const hipY = fr.hip + .02, j = C.j * fs; let py = hipY + C.py * fs; const Lm = (fr.L1 + fr.L2) * .996, FP = this.fp ||= [new V3(), new V3()];
    for (let i = 0; i < 2; i++) { // ankle in person space, with the foot rolling over ball or heel
      const f = F[i]; this.local(f.x, f.z, _g); const yaw = f.w - p.face, a = f.pitch, k = fr.leg, ball = a > 0 ? .13 * k : -.09 * k, h = fr.ank, ca = cos(a), sa = sin(a), z = ball + (-ball) * ca + h * sa, y = h * ca + ball * sa; FP[i].set(_g.x + sin(yaw) * z, y + f.lift / sc + j, _g.z + cos(yaw) * z); f.yaw = yaw;
      const dx = FP[i].x - (C.px * fs + (i ? -1 : 1) * fr.R[THL][0]), dz = FP[i].z - C.pz * fs; if (!(mv && f.sw === 1 && f.pitch > .3)) py = min(py + j, FP[i].y + sqrt(max(.02, Lm * Lm - dx * dx - dz * dz)) + .02) - j;
    }
    py += j; euler(M[PEL], C.prx, C.pry, C.prz, C.px * fs, py, C.pz * fs); euler(_m, C.crx, C.cry, C.crz, 0, fr.R[CHE][1] - fr.R[PEL][1], 0); M[CHE].multiplyMatrices(M[PEL], _m);
    _h.set(0, fr.R[HED][1] - fr.R[CHE][1], 0).applyMatrix4(M[CHE]); euler(M[HED], C.hrx + (C.crx + C.prx) * .35, C.hry, C.hrz + (C.crz + C.prz) * .4, _h.x, _h.y, _h.z);
    // --- legs, skirts
    for (let i = 0; i < 2; i++) { const o = i * 3, a = i ? THR : THL; HIP.set(fr.R[a][0], fr.R[a][1] - fr.R[PEL][1], 0).applyMatrix4(M[PEL]); _pole.set(sin(F[i].yaw) * .8 + (i ? -.06 : .06), 0, cos(F[i].yaw)); if (C.py < -.3) _pole.y = -.15; _w.copy(FP[i]); limb(M[THL + o], M[SHL + o], HIP, _w, fr.L1, fr.L2, _pole, 1); euler(M[FTL + o], F[i].pitch, F[i].yaw, 0, _w.x, _w.y, _w.z);
      const S = M[i ? SKR : SKL], e = M[PEL].elements, long = st.skirt === 2, k = long ? .5 : .62; _d.subVectors(_w, HIP).normalize(); if (C.py < -.25) _d.lerp(_y.set(0, -1, 0), long ? 1 : smooth(-.25, -.5, C.py)); up1.set(e[4], e[5], e[6]).multiplyScalar(-1).lerp(_y.set(0, -1, 0), long ? .7 : .3).lerp(_d, k).multiplyScalar(-1); up1.x += long ? .03 * sin(this.ph * TAU) * min(1, vv) : 0; fr1.set(e[8], e[9], e[10]); const hem = long ? .03 : 0, sy = long ? clamp((HIP.y - hem - j) / (fr.hip - hem), .25, 1.04) : 1, sw = 1 + max(0, 1 - sy) * .42; _s.set(HIP.x, HIP.y, HIP.z); frameAt(S, _s, up1, fr1, sw, sy, sw); }
    // --- arms
    const RG = this.pt(GRIPS[1], C.rx, C.ry, C.rz, C.rsp); this.reach(1, RG); const LG = this.pt(GRIPS[0], C.lx, C.ly, C.lz, C.lsp); if (C.lOn > .001) { _w.set(C.tx, C.ty, C.tz).normalize().multiplyScalar(-C.lD * fs).add(RG); LG.lerp(_w, C.lOn); } this.reach(0, LG);
    // --- tools: right hand
    if (st.tr) { const k = C.vr > .02 && (st.tr !== 'shovel' && st.tr !== 'broom' || this.tool) ? min(1, C.vr) : 0; if (st.tr === 'cloth') { _w.addVectors(RG, LG).multiplyScalar(.5); _w.y += .03; fr1.subVectors(LG, RG); up1.set(0, 1, 0); fr1.set(-fr1.z, 0, fr1.x); fr1.set(fr1.x, 0, fr1.z); frameAt(M[TR], _w, up1, fr1.lengthSq() < 1e-4 ? _z.set(0, 0, 1) : fr1, k * clamp(hypot(LG.x - RG.x, LG.z - RG.z) / .8, .35, 1), k, k); } else if (C.tb > .5) { _w.set(-.36 * fs, 1.36 - fr.R[PEL][1], .06).applyMatrix4(M[PEL]); up1.set(.05, -1, .22); fr1.set(1, 0, 0); frameAt(M[TR], _w, up1, fr1, k); } else { up1.set(C.tx, C.ty, C.tz).normalize(); _w.copy(RG).addScaledVector(up1, -C.rD * fs); fr1.set(C.qx, C.qy, C.qz); frameAt(M[TR], _w, up1, fr1, k); } } else M[TR].makeScale(0, 0, 0);
    // left side
    if (st.tl && C.vl > .02) {
      const k = min(1, C.vl), Q = M[TL]; switch (st.tl) {
        case 'fore': _w.copy(this.elb).lerp(this.wri, .78); _w.y -= .05; if (C.gg > 0) _w.lerp(_p.set(.62, .45, .3), C.gg); up1.set(0, 1, 0); fr1.set(-.35, 0, 1); frameAt(Q, _w, up1, fr1, k); break;
        case 'hip': _w.set(.5, 1.74 - fr.R[PEL][1], .1).applyMatrix4(M[PEL]); if (C.gg > 0) _w.lerp(_p.set(.7, .42, .2), C.gg); up1.set(.12, 1, 0).lerp(_p.set(0, 1, 0), C.gg); fr1.set(1, 0, .25); frameAt(Q, _w, up1, fr1, k); break;
        case 'back': euler(_m, .5, 0, -.42, .16, 1.84 - fr.R[CHE][1], -.36); Q.multiplyMatrices(M[CHE], _m); break;
        case 'arm': euler(_m, .12, 0, -.05, .36 * fs, 1.62 * fs - fr.R[CHE][1], .06); Q.multiplyMatrices(M[CHE], _m); Q.scale(_s.setScalar(k * .82)); break;
        case 'ladder': euler(_m, 1.32, 0, 0, .33, 2.2 - fr.R[CHE][1], .1); Q.multiplyMatrices(M[CHE], _m); break;
        case 'tray': if (this.model.v & 1) { _w.addVectors(LG, RG).multiplyScalar(.5); _w.y += .06; } else { _w.copy(LG); _w.y += .06; } up1.set(0, 1, 0); fr1.set(0, 0, 1); frameAt(Q, _w, up1, fr1, k); break;
        default: _w.copy(LG); up1.set(C.ux, C.uy, C.uz); fr1.set(0, .5, -1); frameAt(Q, _w, up1, fr1.set(0, 1, .4), k);
      }
      if (st.tl === 'back' && C.vl < 1) Q.scale(_s.setScalar(max(.001, C.vl)));
    } else M[TL].makeScale(0, 0, 0);
    if (st.tx && C.vx > .02) { const k = min(1, C.vx); if (st.tx === 'cigar') { euler(_m, .2, .3, 0, .035, 2.268 - 2.13, .165); M[TX].multiplyMatrices(M[HED], _m); } else { this.pt(_w, C.xx, C.xy, C.xz, C.xsp); if (C.xh > 0) { _p.addVectors(LG, RG).multiplyScalar(.5); _p.y += .02; _w.lerp(_p, C.xh); } euler(M[TX], C.xrx, 0, C.xrz, _w.x, _w.y, _w.z); M[TX].scale(_s.setScalar(k)); } } else M[TX].makeScale(0, 0, 0);

    // --- into the world
    const root = this.root, re = root.elements; root.makeRotationY(p.face); for (let i = 0; i < 11; i++) re[i] *= sc; re[12] = p.x; re[13] = p.y || 0; re[14] = p.z; for (let i = 0; i < NB; i++) this.bones[i].matrixWorld.multiplyMatrices(root, M[i]); this.sphere.center.set(p.x, (p.y || 0) + 1.5 * sc, p.z); this.sphere.radius = 2.3; this.mesh.visible = true;
    // --- the load
    let kind = null; if (C.vw > .5) kind = push || (act === 'pack' ? 'crate' : carry || load) || 'crate'; this.roll += dg;
    if (kind) {
      this.linger = 0; const small = kind === 'barrel' && !rolls ? 'keg' : kind; this.grown = act === 'lift' && p.t < .5 && this.pre !== kind ? min(1, this.grown + dt * 6) : 1; this.pre = kind; this.setLoad(small); const g = this.grown, X = this.load.matrix; this.pt(_w, C.wx, C.wy, C.wz, C.wsp); if (rolls) _w.y = .42 / sc; euler(X, C.wrx, C.wry, C.wrz, 0, 0, 0); if (C.wsp > .01) { _m2.extractRotation(M[CHE]); _m.identity(); if (C.wsp > .5) X.premultiply(_m2); } if (rolls || kind === 'hoop') { this.spin = (this.spin || 0) + dg / (rolls ? .42 : .48); X.multiply(_m.makeRotationX(this.spin % TAU)); } X.elements[12] = _w.x; X.elements[13] = _w.y; X.elements[14] = _w.z; X.premultiply(root); const q = (rolls || kind === 'pram' ? 1 / sc : 1) * g; X.scale(_s.setScalar(q)); this.load.matrixWorld.copy(X); this.U.roll.value = this.roll; if (act === 'lift' || act === 'drop') this.linger = 1;
    } else if (this.load?.visible) { // put down: stays where it is until the carrier has gone
      if (act === 'drop' || this.linger > 0 && hypot(this.load.matrix.elements[12] - p.x, this.load.matrix.elements[14] - p.z) < 2.4 && load) this.linger = 1; else { this.linger -= dt * 4; if (this.linger <= 0) this.load.visible = false; else { this.load.matrix.scale(_s.setScalar(max(.6, 1 - dt * 6))); this.load.matrixWorld.copy(this.load.matrix); } }
    }
    // --- light in the hand
    this.lit = false; const lamp = this.lamp, def = sim.level.def; let gl = C.em; if (p.role === 'lamplighter') { this.lit = true; _w.set(0, 1.78, 0).applyMatrix4(this.bones[TR].matrixWorld); lamp.x = _w.x; lamp.y = _w.y + .05; lamp.z = _w.z; lamp.intensity = 6; lamp.range = 5.5; gl = .3 + lamp.level * .9; }
    if (p.lantern) {
      this.lit = true; if (!this.lan) { this.lan = new THREE.Mesh(lanternModel(), personMaterial(this.LU)); this.lan.matrixAutoUpdate = this.lan.matrixWorldAutoUpdate = false; this.lan.receiveShadow = true; this.scene.add(this.lan); } this.lan.visible = true; _w.copy(LG); if (C.gg > 0) _w.lerp(_p.set(.62, .56, .22), C.gg); const k = (1 - C.gg) * min(1, vv), a = TAU * this.ph; euler(this.lan.matrix, .13 * cos(a + .8) * k + .035 * sin(t * 1.9 + this.s) * (1 - C.gg), .4, .06 * sin(a) * k + .03 * sin(t * 1.4 + this.s) * (1 - C.gg), _w.x, _w.y, _w.z); this.lan.matrix.premultiply(root); this.lan.matrixWorld.copy(this.lan.matrix); _w.set(0, -.36, 0).applyMatrix4(this.lan.matrix); this.LU.glow.value = .15 + lamp.level * 1.05;
      const ox = .75 * cs + .55 * sn, oz = -.75 * sn + .55 * cs; lamp.x = _w.x + ox * .34; lamp.y = _w.y + .06; lamp.z = _w.z + oz * .34; lamp.intensity = 10; lamp.range = 7;
    } else if (this.lan) this.lan.visible = false;
    lamp.color = def.lamp; this.U.glow.value = gl; this.fresh = false;
  }
}
const sign0 = x => x < 0 ? -1 : 1;
export const ACT_NAMES = Object.keys(ACTS);
