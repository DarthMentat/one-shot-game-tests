// People, part 2: posture and movement. One skeleton per visible person whose bones are solved every frame in the person's own space:
// feet stay planted in the world until they step, hands reach for what they hold, everything else hangs on the spine.
import { THREE, patchMaterial, addOutline, CAM_V, CUT_Y, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';
import { NB, PEL, CHE, HED, UAL, FAL, HAL, UAR, FAR, HAR, THL, SHL, FTL, THR, SHR, FTR, SKL, SKR, TR, TL, TX, HTB, SHW, FRAMES, LOOKS, roleModel, palette, loadModel, lanternModel } from './people_body.js';

const { sin, cos, abs, max, min, hypot, sqrt, floor, PI, atan2 } = Math, V3 = THREE.Vector3, M4 = THREE.Matrix4;
const frac = x => x - floor(x), hash = n => frac(sin(n * 127.1 + 311.7) * 43758.5453);
const ease = u => u * u * (3 - 2 * u), bump = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
/** holds a value for a while, then turns quickly to the next one: glances, shifts of weight */
const glance = (t, per, s, q = .16) => { const k = floor(t / per), u = smooth(0, q, t / per - k); return lerp(hash(k - 1 + s), hash(k + s), u) * 2 - 1; };
/** keyframes: kf(t, t0, v0, t1, v1, ...). `arguments` instead of a rest array: nothing is allocated */
function kf(t, t0, v0) { const n = arguments.length; if (t <= t0) return v0; for (let i = 3; i < n; i += 2) if (t < arguments[i]) return lerp(arguments[i - 1], arguments[i + 1], ease((t - arguments[i - 2]) / (arguments[i] - arguments[i - 2]))); return arguments[n - 1]; }

// ------------------------------------------------------------ material: vertex brightness x the person's colours, cloth grain, glowing parts
const DITHER = '{ float dn = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy)+vec2(17.,5.),vec2(.06711056,.00583715)))); if (dn > uShow) discard; }';
/** the outline has to dissolve together with its owner */
function dissolve(m, u, tag) { const base = m.onBeforeCompile, key = m.customProgramCacheKey; m.onBeforeCompile = sh => { base(sh); sh.uniforms.uShow = u; sh.fragmentShader = 'uniform float uShow;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + DITHER); }; m.customProgramCacheKey = () => key() + tag; return m; }
function personMaterial(U, wheels = false) {
  const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { rim: { color: 0x9ab4e8, strength: .5, power: 2.3 } }), base = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.side = THREE.DoubleSide; m.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uTint = U.tint; sh.uniforms.uGlow = U.glow; sh.uniforms.uShow = U.show; if (wheels) sh.uniforms.uRoll = U.roll;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aCh; uniform vec3 uTint[8]; varying vec4 vBp;${wheels ? 'attribute vec3 aWh; uniform float uRoll;' : ''}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n{ int ch = int(aCh+.5); vBp = vec4(position, ch==8 ? 1. : 0.); if (ch<8) vColor.rgb *= uTint[ch]; }');
    if (wheels) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aWh.z>.5) { float a = uRoll/aWh.x, c = cos(a), s = sin(a); vec2 q = transformed.yz-aWh.xy; transformed.yz = aWh.xy+vec2(c*q.x-s*q.y, s*q.x+c*q.y); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vBp; uniform float uGlow; uniform float uShow;
      float ph3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float pn3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(ph3(i),ph3(i+vec3(1,0,0)),f.x),mix(ph3(i+vec3(0,1,0)),ph3(i+vec3(1,1,0)),f.x),f.y),mix(mix(ph3(i+vec3(0,0,1)),ph3(i+vec3(1,0,1)),f.x),mix(ph3(i+vec3(0,1,1)),ph3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + DITHER)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 emit = diffuseColor.rgb*vBp.w; diffuseColor.rgb *= (1.-vBp.w)*(.84+.2*pn3(vBp.xyz*6.)+.14*pn3(vBp.xyz*vec3(26.,19.,26.)));')
      .replace('#include <opaque_fragment>', '{ float nz = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*vec3(.10,.11,.13)*(.35+.65*nz) + emit*vec3(2.6,1.55,.62)*uGlow; if (!gl_FrontFacing) outgoingLight *= .22; }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => key() + 'ppl' + (wheels ? 'w' : ''); return m;
}

// ------------------------------------------------------------ pose = named numbers in the adult mannequin's units
// p* pelvis offset + rotation, c* chest, h* head (h: relative to the person's heading), l*/r* hands: grip position, f = fingers (added to the forearm's direction), t = thumb, p = elbow, sp = 1: moves with the chest
// a*/b* left/right foot home (x, z, w yaw, p heel up, y lift), t* axis of the right hand's tool (up the shaft), q* its front, rD = hand's distance along it, lOn/lD left hand on the tool, tb = tool in the belt
// ho = hat in the right hand (hg* its turn there), rh = right hand at the brim of the hat (rb 1: at the brow; ru* = lifted off it), lh = left hand at the brow, ku = knees up, sit = skirts follow the shins, bk = blanket on the shoulders
// u* axis of the left tool, w* load, x* third tool, v? = visible, gg = lantern / basket put on the ground, j = jump
const D = { px: 0, py: 0, pz: 0, prx: 0, pry: 0, prz: 0, crx: 0, cry: 0, crz: 0, hrx: 0, hry: 0, hrz: 0, lx: .4, ly: 1.1, lz: .05, lfx: 0, lfy: 0, lfz: 0, ltx: 0, lty: 0, ltz: 1, lpx: .3, lpy: 0, lpz: -1, lsp: 1, rx: -.4, ry: 1.1, rz: .05, rfx: 0, rfy: 0, rfz: 0, rtx: 0, rty: 0, rtz: 1, rpx: -.3, rpy: 0, rpz: -1, rsp: 1, rk: 0,
  ax: .11, az: 0, aw: .16, ap: 0, ay: 0, bx: -.11, bz: 0, bw: -.16, bp: 0, by: 0, tx: 0, ty: 1, tz: 0, qx: 0, qy: 0, qz: 1, rD: 0, lOn: 0, lD: .6, tb: 0, ux: 0, uy: 1, uz: 0, wx: 0, wy: 0, wz: .6, wrx: 0, wry: 0, wrz: 0, wsp: 0, xx: 0, xy: 1.4, xz: .4, xrx: 0, xrz: 0, xsp: 1, xh: 0, vr: 0, vl: 0, vx: 0, vw: 0, gg: 0, j: 0, em: .4, ho: 0, hgx: 0, hgy: 0, hgz: 0, rh: 0, rb: 0, rux: 0, ruy: 0, ruz: 0, lh: 0, ku: 0, sit: 0, bk: 1 };
const KEYS = Object.keys(D);
/** hanging or bent arm. fw = swing forward, bend = elbow, out = away from the body */
function arm(T, left, fw, out = .12, bend = .22) { const s = left ? 1 : -1, y = 2.02 - .42 * cos(fw) - .52 * cos(fw + bend), z = .42 * sin(fw) + .52 * sin(fw + bend), x = s * (.325 + out * .9); if (left) { T.lx = x; T.ly = y; T.lz = z; T.lsp = 1; } else { T.rx = x; T.ry = y; T.rz = z; T.rsp = 1; } }
const SET0 = new Set(['docker', 'worker', 'sweeper', 'porter', 'founder']), SET1 = new Set(['sailor', 'gardener', 'teamster']), SET2 = new Set(['sweeper', 'gardener']), SET3 = new Set(['fore', 'hip', 'hand', 'bag', 'book']);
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
  if (c.tool && c.act !== 'point' && role !== 'police') { T.vl = 0; R(T, -.33, 1.7, .4); axis(T, -.06, -.73, .68, -.1); T.vr = 1; T.qx = 0; T.qy = 1; T.qz = .3; Rp(T, -.9, -.6, 0); return; }
  switch (role) {
    case 'captain': case 'astronomer': T.vr = 1; R(T, -.37, 1.36 + .03 * c.k, .24 + .05 * c.k); axis(T, .22, .62, .72, .02); Rp(T, -.8, 0, -.7); if (!w && role === 'astronomer') { L(T, .05, 2.06, .33); Lf(T, -.8, .6, -.2, 0, .4, -1); Lp(T, .9, -.6, 0); } else if (!w) { L(T, .1, 1.32, -.27); Lf(T, -1.4, -.5, 0, 0, .6, 1); Lp(T, 1, 0, -.5); } break;
    case 'scholar': L(T, .13, 1.6, .42); Lf(T, -.9, .1, .5, 0, 1, 0); Lp(T, 1, -.4, -.3); T.ux = 0; T.uy = .85; T.uz = -.55; if (!w) { R(T, -.14, 1.66, .4); Rf(T, 1, 0, .4, 0, 1, .2); Rp(T, -1, -.3, -.2); } break;
    case 'passenger': case 'traveller': L(T, .43, 1.1, .03 - .1 * c.k); Lf(T, 0, -.6, 0, 0, 0, 1); Lp(T, .5, 0, -1); T.crz -= .04; if (!w && role === 'traveller') { R(T, -.03, 1.62, .33); Rf(T, 1.4, .3, .1, 0, .7, .7); Rp(T, -1, -.3, 0); } break;
    case 'stationmaster': T.vr = 1; if (w && s % 2 < 1) { R(T, -.44, 1.3 + .04 * c.k, .22); axis(T, .1, .95, .3 + .2 * c.k); } else { T.tb = 1; BEHIND(T); } break;
    case 'sailor': L(T, .24, 1.93, .2); Lf(T, -.4, .6, -.4, -1, .3, 0); Lp(T, .5, -.4, .4); T.crz = -.05; break;
    case 'foreman': if (w || c.act === 'point') { L(T, .4, 1.38, .3); T.ux = -.1; T.uy = 1; T.uz = -.55; } else { L(T, .2, 1.58, .42); T.ux = -.15; T.uy = 1; T.uz = -.75; } Lf(T, -.6, .3, .8, 0, 1, -.2); Lp(T, .8, -.3, -.5); break;
    case 'teamster': R(T, -.42, 1.36 + .03 * c.k, .3); axis(T, -.12, 1, -.38); T.vr = 1; Rp(T, -.7, 0, -.7); break;
    case 'fishwife': L(T, .6, 1.5, .34); Lf(T, .2, -.2, 1, -.4, .3, .2); Lp(T, 1, 0, -.4); if (!w) { R(T, -.35, 1.46, .1); Rf(T, 1.4, -.4, .7, 0, .6, -1); Rp(T, -.6, -.5, -.8); } T.prz = .05; T.crz = -.07; break;
    case 'woman': L(T, .14, 1.5, .4); Lf(T, -1, .1, .3, 0, 1, 0); Lp(T, 1, -.2, -.5); if (!w || s % 2 > 1) { R(T, -.02, 1.78, .3); Rf(T, 1.2, .4, .1, 0, .6, 1); Rp(T, -.8, -.5, .1); } break;
    case 'maid': L(T, .14, 1.46, .38); Lf(T, -1, .1, .3, 0, 1, 0); Lp(T, 1, -.2, -.5); if (!w) { R(T, .0, 1.36, .38); Rf(T, 1.4, 0, .3, 0, .8, .4); Rp(T, -1, -.2, -.4); } break;
    case 'oldman': stick(T, c, -.33, w ? .42 : .4, 1, 1.02, .22); if (!w) { L(T, -.24, T.ry + .05, .42, 0); Lf(T, -.6, -.8, .8, -.3, .3, .6); Lp(T, .8, -.2, -.3); } break;
    case 'gent': stick(T, c, -.42, w ? .2 : .16, 2, 1.02, .3); if (!w) { L(T, .16, 1.62, .27); Lf(T, -1.4, 0, .2, 0, 1, .2); Lp(T, 1, -.4, -.3); } break;
    case 'lady': if (c.v & 1) { T.vx = 1; L(T, .13, 1.5, .37); Lf(T, -2, 0, 0, 0, 1, .2); Lp(T, 1, -.2, -.3); R(T, -.13, 1.5, .37); Rf(T, 2, 0, 0, 0, 1, .2); Rp(T, -1, -.2, -.3); T.xx = 0; T.xy = 1.5; T.xz = .37; } else { stick(T, c, -.4, w ? .2 : .2, 2, .98, .26); L(T, .37, 1.3, .16); Lf(T, 0, -.5, .5, 0, .2, 1); Lp(T, 1, 0, -.6); } break;
    case 'police': T.vr = 1; if (w && s % 2 < 1.2) { R(T, -.46, 1.3 + .04 * c.k, .26); axis(T, .1, .75, .75 + .3 * c.k); } else { T.tb = 1; BEHIND(T); } break;
    case 'nurse': if (!w) CLASP(T, 1.42, .36); break;
    case 'footman': if (c.v & 1) { L(T, .25, 1.4, .43); Lf(T, -.3, 0, 1, 0, 1, 0); Lp(T, .8, -.2, -.6); R(T, -.25, 1.4, .43); Rf(T, .3, 0, 1, 0, 1, 0); Rp(T, -.8, -.2, -.6); } else { L(T, .5, 1.72, .36); Lf(T, .2, .3, 1.4, 1, .1, 0); Lp(T, .7, -1, -.2); R(T, -.1, 1.35, -.26); Rf(T, 1.6, 0, 0, 0, .8, .4); Rp(T, -1, 0, -.4); } break;
    case 'newsboy': L(T, .3, 1.42, .3); Lf(T, -.6, -.4, .8, 0, 1, 0); Lp(T, 1, 0, -.7); T.vr = 1; axis(T, 0, .4, 1); break;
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
  trunk(T, c) { CARRY.sack(T, c); T.wx = -.27; T.wy = 2.36; T.wz = 0; T.wrx = 0; T.wry = PI / 2; T.crx = .1; R(T, -.3, 2.2, .37); Rf(T, 0, .6, .2, 1, 0, .2); },
  crate(T) { CRATE(T); T.crx = -.08; T.prx = -.04; T.hrx = .05; T.py -= .03; },
  sack(T, c) { T.vw = 1; T.wx = -.24; T.wy = 2.3; T.wz = -.06; T.wrx = -.1; T.wry = -.12; T.wsp = 1; T.crx = .2; T.crz = .07; T.hrz = .16; T.hrx = .12; T.hry = .12; R(T, -.3, 2.12, .4); Rf(T, .2, 1, -.3, 1, 0, .2); Rp(T, -.8, -.7, .2); if (!c.walk) { L(T, .37, 1.5, .05); Lf(T, -1.4, -.4, .7, 0, .6, -1); Lp(T, 1, 0, -.6); } T.py -= .04; },
  barrel(T, c) { CARRY.sack(T, c); T.wy = 2.42; T.wrx = 0; T.wry = PI / 2; T.wz = .02; },
};
/** hands on a load standing on the ground at gx, gz (person space) */
const grab = (T, c, kind) => { const y = kind === 'crate' ? .27 : .22; T.vw = 1; T.wx = c.gx; T.wy = y; T.wz = c.gz; T.wsp = 0; T.wry = kind === 'barrel' ? PI / 2 : kind === 'sack' ? PI / 2 : 0; const w = kind === 'sack' ? .42 : .4; L(T, c.gx + w, y + .02, c.gz, 0); Lf(T, 0, -.6, 1, 0, .5, 1); Lp(T, .9, .1, -.5); R(T, c.gx - w, y + .02, c.gz, 0); Rf(T, 0, -.6, 1, 0, .5, 1); Rp(T, -.9, .1, -.5); };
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
  look(T, c) {
    stand(T, c); T.hry = .85 * glance(c.T, 2.1, c.s + 2, .2); T.cry = T.hry * .25; const q = (c.t + c.s) % 9, k = floor(c.s * 10) % 3, r = c.role;
    if (r === 'captain' || r === 'astronomer') { const u = c.lantern && r !== 'astronomer' ? bump(.3, .9, 7, 7.6, q) : bump(.3, .9, 6, 6.8, q), a = .5 * glance(c.T, 3, c.s, .3), e = r === 'astronomer' ? .75 : .06; R(T, lerp(T.rx, -.06 + .3 * sin(a), u), lerp(T.ry, 2.34 + .2 * e, u), lerp(T.rz, .4, u)); axis(T, lerp(T.tx, sin(a), u), lerp(T.ty, e, u), lerp(T.tz, cos(a), u), .06); Rp(T, -.9, -.6 * u, -.7 * (1 - u)); T.hry = lerp(T.hry, a, u); T.hrx = lerp(T.hrx, -.05 - .45 * e, u); T.crx -= .1 * u * e; T.cry = lerp(T.cry, a * .4, u); return; }
    if (r === 'scholar') { const u = bump(4.8, 5.4, 7.6, 8.4, q); T.hrx = lerp(.42, -.4, u); T.hry *= .3 + .7 * u; if (u > .01) { T.rx = lerp(T.rx, -.12, u); T.ry = lerp(T.ry, 2.12, u); T.rz = lerp(T.rz, .3, u); if (u > .5) Rf(T, .9, .5, -.2, .3, -.2, 1); } return; }
    if (r === 'passenger' || r === 'stationmaster') { const u = bump(1, 1.6, 4, 4.7, q); if (u > .01) { T.vr = 0; T.tb = 0; R(T, lerp(-.4, -.03, u), lerp(1.2, 1.72, u), lerp(.1, .42, u)); Rf(T, .8, .3, .3, 0, 1, -.4); Rp(T, -1, -.3, -.2); T.hrx = lerp(T.hrx, .45, u); T.hry = lerp(T.hry, 0, u); } return; }
    if (SET0.has(r) && !c.tool) { if (k) HIPS(T); } else if (SET1.has(r) && r !== 'gardener' && q > 1 && q < 4.5) { T.vr = 0; T.rh = T.rb = 1; T.hrx = -.05; } if (r === 'gent' && q > 2 && q < 5) { L(T, .12, 1.72, .36); T.hrx = .4; T.hry = .1; } if (r === 'foreman' && q < 5) { T.hrx = .42; T.hry = .25; R(T, .02, 1.56 + .02 * sin(c.T * 9), .48); Rf(T, .8, -.3, .4, 0, 1, .3); Rp(T, -1, -.3, -.2); }
  },
  smoke(T, c) { stand(T, c); const q = c.t % 6.5, u = bump(1.2, 1.9, 3.6, 4.4, q); T.em = .45 + 1.3 * bump(2, 2.4, 3, 3.6, q); T.vx = c.role === 'gent' ? 1 : T.vx; T.hrx -= .12 * bump(3.7, 4.3, 5.4, 6.2, q); if (c.role === 'oldman' || c.role === 'astronomer' || c.role === 'scholar' || c.lantern) return; const x = T.lx, y = T.ly, z = T.lz; if (c.role !== 'gent' && c.role !== 'sailor') { L(T, .1, 1.62, .3); Lf(T, -1.4, 0, .3, 0, 1, .2); } else L(T, x, y, z); T.lx = lerp(T.lx, c.role === 'gent' ? .05 : .11, u); T.ly = lerp(T.ly, 2.2, u); T.lz = lerp(T.lz, .33, u); Lp(T, 1, -.8, 0); if (u > .5) Lf(T, -.4, 1, .1, -.6, .2, -.4); T.hry *= 1 - u; },
  point(T, c) { stand(T, c); if (c.role === 'scholar' || c.role === 'gent') T.vx = 0; const q = c.t % 4, a = -.25 + .7 * smooth(1.6, 2.4, q), y = 2.42 + .04 * sin(c.t * 7) * bump(.5, .8, 1.4, 1.7, q); R(T, -.32 - .82 * sin(.45 - a), y, .1 + .86 * cos(.45 - a)); Rf(T, 0, .1, 0, .2, 1, 0); Rp(T, -.6, -1, 0); T.hry = a - .35; T.cry = -.18 + a * .3; T.crx = .06; feet(T, .14, .16, -.14, -.1); T.vr = T.tb = 0; if (c.sky) { T.ry += .62; T.rz -= .14; T.hrx = -.5; T.crx = -.08; } if (c.role === 'stationmaster' || c.role === 'captain') { T.vr = 1; axis(T, T.rx + .32, .12, T.rz, 0); } },
  shovel(T, c) {
    stand(T, c); const q = c.t % 2.3, tipx = kf(q, 0, -.05, .5, -.05, 1.0, .1, 1.45, .95, 1.7, .95, 2.3, -.05), tipy = kf(q, 0, .3, .5, .06, .7, .12, 1.05, .75, 1.45, 1.05, 1.7, .85, 2.3, .3), tipz = kf(q, 0, .85, .5, 1.3, .7, 1.15, 1.05, .95, 1.45, .75, 1.7, .7, 2.3, .85), hx = kf(q, 0, -.3, .5, -.22, 1.05, -.34, 1.45, -.2, 2.3, -.3), hy = kf(q, 0, 1.15, .5, .86, .75, .8, 1.05, 1.12, 1.45, 1.22, 2.3, 1.15), hz = kf(q, 0, .1, .5, .42, 1.05, .12, 2.3, .1), a = hx - tipx, b = hy - tipy, d = hz - tipz, l = hypot(a, b, d), len = 1.26;
    axis(T, a, b, d); R(T, tipx + a / l * len, tipy + b / l * len, tipz + d / l * len, 0); T.vr = 1; T.lOn = 1; T.lD = .74; T.qx = kf(q, 1.1, 0, 1.5, .9, 2.2, 0); T.qy = 1; T.qz = .5; T.rk = 0; Rp(T, -.8, .4, -.8); Lp(T, .9, .1, -.4); feet(T, .2, .3, -.2, -.26, .15, -.5); const k = kf(q, 0, .4, .5, 1, .8, .9, 1.2, .3, 2.3, .4); T.py = -.1 - .16 * k; T.prx = .2 + .2 * k; T.crx = .22 + .25 * k; T.cry = kf(q, 0, .1, .6, 0, 1.45, .75, 1.8, .7, 2.3, .1); T.pry = T.cry * .35; T.hrx = .4; T.hry = T.cry; T.px = 0; T.prz = T.crz = 0; T.pz = kf(q, 0, -.1, .5, .06, 1.1, -.08, 2.3, -.1); },
  sweep(T, c) {
    stand(T, c); const q = frac(c.t / 1.55), out = q < .55, u = out ? ease(q / .55) : 1 - ease((q - .55) / .45), x = lerp(-.55, .5, u), y = out ? .0 : .1 * sin((q - .55) / .45 * PI), z = .86 + .12 * sin(u * PI); R(T, -.14 - .1 * u, 1.68, .3 - .04 * u, 0); reachTo(T, x, y, z, 1.97); T.vr = 1; T.lOn = 1; T.lD = .66; T.qx = 1; T.qy = 0; T.qz = .1; T.rk = 0; Rp(T, -1, .3, -.4); Lp(T, 1, -.2, -.2); T.crx = .3; T.prx = .12; T.py = -.06; T.cry = lerp(-.22, .28, u); T.pry = T.cry * .4; T.px = lerp(-.05, .05, u); T.hrx = .34; T.hry = lerp(-.2, .3, u); T.prz = T.crz = 0; feet(T, .17, .14, -.17, -.1, .25, -.3); },
  rake(T, c) {
    stand(T, c); const q = frac(c.t / 2.1), pull = q < .55, u = pull ? 1 - ease(q / .55) : ease((q - .55) / .45), z = lerp(.72, 1.55, u), y = pull ? .0 : .2 * sin((q - .55) / .45 * PI); R(T, -.16, lerp(1.56, 1.42, u), lerp(.2, .5, u), 0); reachTo(T, .02, y, z, 1.96); T.vr = 1; T.lOn = 1; T.lD = .64; T.qx = 0; T.qy = .4; T.qz = 1; T.rk = 0; Rp(T, -1, .2, -.4); Lp(T, 1, -.2, -.2); T.crx = lerp(.14, .42, u); T.prx = lerp(.04, .22, u); T.py = -.08; T.pz = lerp(-.1, .06, u); T.hrx = .32; T.hry = .05; T.cry = -.12; T.px = T.prz = T.crz = 0; feet(T, .15, .32, -.16, -.22, .1, -.4); },
  play(T, c) { stand(T, c); const q = c.t % .75 / .75, j = max(0, sin(q * PI * 1.25)), cr = q > .8 ? sin((q - .8) / .2 * PI) : 0; T.j = .42 * j; T.py = -.1 * cr - .02; T.vr = 1; R(T, -.52, 2.35 + .2 * j, .15, 0); axis(T, -.3, 1, .2); L(T, .52, 2.25 + .2 * j, .1, 0); T.crx = -.05 + .2 * cr; T.hrx = -.12; T.ap = T.bp = .5 * j; hoopAt(T, c, true); },
  /** crying their wares in the open street */
  sell(T, c) {
    if (c.role === 'newsboy') return ACTS.call(T, c); stand(T, c); const q = (c.t + c.s) % 7, g = bump(.3, .8, 3, 3.6, q), h = bump(3.7, 4.2, 6.2, 6.8, q), w = sin(c.T * 4.4); T.hry = .6 * glance(c.T, 2.1, c.s, .2);
    if (c.role === 'fishwife') { R(T, lerp(-.35, -.13, g), lerp(1.46, 2.27, g), lerp(.1, .34, g)); if (g > .5) { Rf(T, .5, .8, .2, 0, .2, -1); Rp(T, -1, -.5, .2); T.hrx = -.18; } else if (h > .02) { T.rx = lerp(-.35, -.62, h); T.ry = lerp(1.46, 1.95 + .13 * w, h); T.rz = lerp(.1, .52, h); if (h > .5) Rf(T, 0, .9, .2, 0, .2, -1); } T.crx = -.05; T.py += .012 * w * g; return; }
    T.vr = 1; R(T, lerp(-.36, -.46, g), lerp(1.5, 2.42 + .05 * w, g), lerp(.42, .3, g)); Rp(T, -1, -.3, -.3); axis(T, 0, 1, 0); if (g > .5) Rf(T, 0, .8, .3, 1, 0, .2); T.hrx = -.14 * g; L(T, lerp(.3, .62, max(g, h)), 1.5 + .08 * w * h, .46); Lf(T, 0, .1, .8, 1, .3, 0); Lp(T, 1, -.2, -.5); T.crx = .1 * h - .05 * g; T.hrx += .12 * h * (.5 + .5 * w);
  },
  pack(T, c) { stand(T, c); const q = c.t % 5, k = kf(q, 0, 0, 1.1, 1, 2.0, 1, 3.4, 0, 5, 0), y = lerp(.5, 1.42, k), z = lerp(.5, .7, k), x = lerp(.32, 0, k); CRATE(T, y, z, 0, x); const d = 1 - k; T.py = -.34 * d; T.pz = -.16 * d; T.prx = .42 * d + .05; T.crx = .5 * d + .1; T.hrx = .3; T.hry = lerp(.4, .1, k); T.cry = .25 * d; T.vr = 0; T.prz = T.crz = 0; feet(T, .22, .08, -.2, -.04); },
  call(T, c) { stand(T, c); const w = sin(c.T * 7), g = bump(.4, .8, 3.4, 3.9, (c.t + c.s) % 5.5); R(T, lerp(-.45, -.36 + .13 * w, g), lerp(1.5, 2.72, g), lerp(.5, .18, g)); axis(T, .3 * w * g, 1, .2); T.vr = 1; T.qx = 0; T.qy = 0; T.qz = 1; T.rk = 0; Rp(T, -1, -.3, 0); T.hrx = -.16 * g; T.crx = -.06; T.py += .03 * abs(w) * g - .02; T.cry = -.15 * g; T.hry = .5 * glance(c.T, 1.7, c.s, .2); T.ap = T.bp = .1 * abs(w) * g; },
  /** two neighbours in conversation: open hands, nods */
  talk(T, c) { stand(T, c); const q = (c.t + c.s) % 5, g = bump(.2, .7, 2.6, 3.2, q), w = sin(c.T * 4.1); T.hrx += .09 * sin(c.T * 3.1) * (1 - g); T.vr *= g > .5 ? 0 : 1; T.rx = lerp(T.rx, -.42 - .1 * w, g); T.ry = lerp(T.ry, 1.62 + .09 * w, g); T.rz = lerp(T.rz, .5, g); if (g > .5) { Rf(T, -.2, .3, .7, -1, .4, 0); Rp(T, -1, -.2, -.5); T.tb = 0; } T.crx += .05 * g; },
  // ---------------- people whom the night has caught (c.seat = on the trunk, c.long = skirts)
  huddle(T, c) {
    const t = c.T, s = c.s, sh = .009 * sin(t * 31 + s) * smooth(-.2, .5, sin(t * 1.3 + s)), up = bump(.0, .35, 3.6, 4.3, (t + s) % 6.2), g = glance(t, 1.3, s, .22) * up; T.px = sh; T.prz = sh; T.bk = 1; T.py = 0;
    if (c.seat) { T.sit = 1; T.py = -.7; T.pz = -.26; T.prx = .06; T.crx = .5 - .14 * up + sh; feet(T, .1, .26, -.1, .2, .1, -.12); T.ku = .4; L(T, -.2, 1.58, .3); Lf(T, -1.4, .3, .2, 0, .5, 1); Lp(T, .3, -1, .5); R(T, .2, 1.52, .36); Rf(T, 1.4, .3, .2, 0, .5, 1); Rp(T, -.3, -1, .5); }
    else if (c.long) { T.py = -.83; T.pz = -.2; T.prx = .08; feet(T, .14, -.44, -.12, -.36, .05, -.05); T.ap = T.bp = 1.2; T.crx = .56 - .16 * up + sh; L(T, -.18, 1.6, .3); Lf(T, -1.4, .3, .2, 0, .5, 1); Lp(T, .3, -1, .5); R(T, .18, 1.54, .36); Rf(T, 1.4, .3, .2, 0, .5, 1); Rp(T, -.3, -1, .5); }
    else { T.py = -1.06; T.pz = -.26; T.prx = -.12; T.ku = 1; feet(T, .12, .42, -.12, .38, .12, -.12); T.crx = .72 - .16 * up + sh; L(T, .0, .52, .56, 0); Lf(T, -1.6, -.1, .4, 0, .7, .7); Lp(T, 1, -.1, .1); R(T, -.02, .6, .6, 0); Rf(T, 1.6, -.1, .4, 0, .7, .7); Rp(T, -1, -.1, .1); }
    T.hrx = lerp(.42, -.42, up) + sh * 2; T.hry = .8 * g; T.cry = .12 * g; T.crz = .03 * sin(t * .7 + s);
  },
  /** help is near: rises to a knee (or stays on the trunk) and waves for all he is worth */
  wave(T, c) {
    stand(T, c); const q = sin(c.T * 8.2), b = bump(0, .4, 2.6, 3, (c.t + c.s) % 3.8); T.vl = T.vr = T.vx = 0; T.bk = 1; T.pry = T.px = 0; T.prz = 0;
    if (c.seat) { T.sit = 1; T.py = -.7; T.pz = -.26; feet(T, .14, .28, -.16, .12, .15, -.25); T.ku = .4; T.cry = clamp(c.turn || 0, -.7, .7); T.pry = T.cry * .3; T.crx = .1; } else if (c.long) { T.py = -.62; T.pz = -.1; feet(T, .13, -.46, -.13, -.42, .05, -.05); T.ap = T.bp = 1.15; T.crx = .12; } else { T.py = -.58; T.pz = -.08; feet(T, .2, .34, -.13, -.5, .1, -.1); T.bp = 1.15; T.crx = .1; }
    T.crz = .06 + .05 * q * b; R(T, lerp(-.5, -.42 + .26 * q, b), lerp(2.2, 2.84, b), lerp(.5, .24, b)); Rf(T, .35 * q * b, 1, .1, 1, 0, 0); Rp(T, -1, -.3, .1); L(T, .3, 1.55, .62); Lf(T, -.2, .3, .9, 1, .4, 0); Lp(T, 1, -.3, -.4); T.hrx = -.12; T.hry = c.turn && c.seat ? clamp(c.turn, -1.2, 1.2) : .1 * q;
  },
  /** stands up, hat off (or hands to the heart), a deep bow */
  thank(T, c) {
    const t = c.t, d = 1 - smooth(.0, .42, t), bow = bump(.78, 1.05, 1.3, 1.62, t); stand(T, c); T.vl = T.vr = T.vx = 0; T.bk = 1 - smooth(.1, .4, t); T.pry = T.prz = T.crz = T.px = 0; T.py = -.5 * d - .05 * bow; T.crx = .3 * d + .5 * bow; T.prx = .1 * d + .22 * bow; T.pz = -.1 * bow; T.hrx = .1 + .3 * bow; T.hry = 0; feet(T, .13, .06, -.13, -.06);
    if (c.off) { const a = smooth(.3, .52, t), b = smooth(.6, .85, t); T.rh = a * (1 - b); T.ho = smooth(.54, .62, t); R(T, lerp(-.4, -.2, b), lerp(1.3, 1.56, b), lerp(.2, .42, b)); Rf(T, 1, .5, .3, 0, .6, .7); Rp(T, -.55, -1, -.2); T.hgx = 1.25; T.hgy = .2; }
    else { const w = bump(1.2, 1.35, 9, 10, t); R(T, lerp(-.06, -.5 + .14 * sin(c.T * 11), w), lerp(1.8, 2.5, w), lerp(.33, .3, w)); if (w < .5) Rf(T, 1.4, .4, .1, 0, .6, .7); else Rf(T, 0, 1, 0, 1, 0, 0); Rp(T, -1, -.3, 0); }
    if (!c.lantern) { L(T, .34, 1.3, .18); }
  },
  /** the sun comes up */
  dawn(T, c) {
    stand(T, c); const k = floor(c.s * 7) % 3, t = k === 2 && c.off ? c.t - 2.4 : c.t, w = sin(c.T * 6.4 + c.s), u = smooth(.5, 1.3, c.t); T.hry *= .25; T.hrx = lerp(T.hrx, -.3, u); T.crx = lerp(T.crx, -.07, u); if (c.child) { const j = max(0, sin(c.T * 7 + c.s)) * bump(1, 1.4, 9, 10, (t + c.s) % 11); T.j = .3 * j; T.py = -.06; T.vr = T.vl = 0; R(T, -.46 + .12 * w, 2.75, .3); Rf(T, 0, 1, 0, 1, 0, 0); Rp(T, -1, -.3, 0); if (!c.lantern) { L(T, .3 + .1 * w, 2.8, .42); Lf(T, 0, 1, 0, -1, 0, 0); Lp(T, 1, -.3, 0); } T.ap = T.bp = .5 * j; return; }
    if (c.both) return; T.vr = 0; T.tb = 0; T.vx = 0;
    if (c.off && k === 2 && t < .4) { T.rh = smooth(.4, 1, c.t); T.rb = t < .1 ? 1 : 0; Rp(T, -1, .1, 0); }
    else if (c.off) { const a = smooth(.4, .8, t), b = smooth(1.0, 1.5, t), v = k === 1 ? 1 : 0; T.rh = (k === 2 ? 1 : a) * (1 - b); T.ho = smooth(.86, .96, t); const far = v ? bump(1.4, 2, 5.5, 6.3, (t + c.s * .2) % 9) : 0; R(T, lerp(-.4, lerp(-.2, -.7 + .16 * w, far), b), lerp(1.4, lerp(1.56, 2.6, far), b), lerp(.2, lerp(.36, .2, far), b)); if (far > .5) Rf(T, 0, 1, 0, 0, .3, 1); else Rf(T, 1, .5, .3, 0, .6, .7); Rp(T, -.55 - .45 * far, -1 + .7 * far, -.2); T.hgx = lerp(1.35, -.35, far); T.hgy = .2; T.hgz = .5 * far; }
    else if (k === 1) { const g = bump(.7, 1.2, 4.5, 5.2, t % 8); R(T, lerp(-.38, -.76 + .16 * w, g), lerp(1.3, 2.5, g), lerp(.2, .16, g)); Rf(T, 0, 1 * g, .2, 1, 0, 0); Rp(T, -1, -.3, 0); }
    else if (k === 2) { T.rh = smooth(.4, 1, t); T.rb = 1; Rp(T, -1, .1, 0); }
    else { if (c.lantern) { R(T, -.02, 1.82, .3); Rf(T, 1.4, .4, .1, 0, .6, .7); Rp(T, -1, -.3, 0); } else CLASP(T, 1.84, .3); T.vl = 0; }
  },
};
function hoopAt(T, c, held) { const f = c.fs; T.vw = 1; T.wsp = 0; if (held) { T.wx = -.62 / f; T.wy = .47 / f; T.wz = .12 / f; T.wrz = -.14; } else { T.wx = -.4 / f; T.wy = .465 / f; T.wz = .62 / f; T.wrz = .03 * sin(c.ph * TAU); } }
const PUSH = {
  hoop(T, c) { hoopAt(T, c, false); const y = 1.5 + .12 * sin(c.ph * TAU * 2), x = -.42, z = .42; R(T, x, y, z, 0); T.vr = 1; axis(T, 0, .22, 1); Rp(T, -.7, -.2, -.7); },
  pram(T, c) { const z = 1.2; T.vw = 1; T.wx = 0; T.wy = 0; T.wz = z / c.sc; T.wsp = 0; const y = 1.1 / c.sc, q = (z - .83) / c.sc; L(T, .2, y, q, 0); Lf(T, 0, -.4, 2, -1, .1, .2); Lp(T, 1, -.1, -.6); R(T, -.2, y, q, 0); Rf(T, 0, -.4, 2, 1, .1, .2); Rp(T, -1, -.1, -.6); T.crx = .1; if (!c.walk) T.hrx = .22; },
  barrel,
};

// ------------------------------------------------------------ the rig
const INV = {}; for (const k in FRAMES) INV[k] = FRAMES[k].R.map(r => new M4().makeTranslation(-r[0], -r[1], -r[2]));
const _x = new V3(), _y = new V3(), _z = new V3(), _d = new V3(), _p = new V3(), _q = new V3(), _w = new V3(), _g = new V3(), _h = new V3(), _s = new V3(), _pole = new V3(), _e = new THREE.Euler(), _m = new M4(), _m2 = new M4(), SHOULDER = [new V3(), new V3()], GRIPS = [new V3(), new V3()], ELB = new V3(), WRI = new V3(), HIP = new V3(), CTX = {}, POSE = {}, _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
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
    this.scene = scene; this.U = { tint: { value: Array.from({ length: 8 }, () => new THREE.Color(1, 1, 1)) }, glow: { value: 1 }, roll: { value: 0 }, show: { value: 1 } }; this.LU = { tint: this.U.tint, glow: { value: 1 }, show: { value: 1 } }; this.BU = { tint: this.U.tint, glow: this.U.glow, roll: this.U.roll, show: { value: 1 } };
    this.bones = []; for (let i = 0; i < NB; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; this.bones.push(b); } this.M = this.bones.map(() => new M4()); this.skel = new THREE.Skeleton(this.bones, INV.man);
    this.sphere = new THREE.Sphere(new V3(), 2.1); this.cur = { ...D }; this.from = { ...D }; this.root = new M4(); this.feet = [0, 1].map(() => ({ x: 0, z: 0, w: 0, sw: 0, u: 0, ox: 0, oz: 0, ow: 0, pitch: 0, lift: 0, d: .3 })); this.elb = new V3(); this.wri = new V3(); this.fp = [new V3(), new V3()]; this.spot = { x: 0, z: 0, f: 0 }; this.lug = null; this.lugAt = { x: 0, z: 0, f: 0, y: 0 };
    this.lamp = { x: 0, y: 0, z: 0, color: 0xffb866, intensity: 9, range: 6.5, flicker: .2, seed: 1, shadow: false, kind: 'lantern', on: 1, level: 1 }; this.lit = false;
  }
  assign(p, theme) {
    const seed = p.seed ?? Math.abs(p.id || 0) * 131 + 7, set = LOOKS[theme]?.[p.role], role = this.role = set ? set[floor(hash(seed % 6131 + 11) * set.length) % set.length] : p.role, lost = p.state === 'stranded';
    const m = this.model = roleModel(role, floor(hash(seed % 9973) * 64), lost), h = hash(seed % 7919 + 3), pal = palette(role, seed); this.p = p; this.st = m.st; this.fr = m.fr; this.fs = m.fr.shY / 2.02; this.sc = lerp(m.st.size[0], m.st.size[1], h); this.s = (seed % 1000) / 1000 * 40; for (let i = 0; i < 7; i++) this.U.tint.value[i + 1].set(pal[i]); this.U.tint.value[0].set(0xffffff);
    if (!this.mesh) { const q = this.mesh = new THREE.SkinnedMesh(m.geo, personMaterial(this.U)); q.bindMode = 'detached'; q.boundingSphere = this.sphere; q.bind(this.skel, new M4()); q.castShadow = q.receiveShadow = true; q.matrixAutoUpdate = false; this.hull = addOutline(q, .03); dissolve(this.hull.material, this.U.show, 'ppl'); this.hull.matrixAutoUpdate = false; this.scene.add(q); }
    this.mesh.geometry = m.geo; this.hull.geometry = m.geo.userData.hull; this.skel.boneInverses = INV[m.st.fr]; this.key = null; this.bl = 1; this.ph = hash(seed % 1013); this.fresh = true; this.moving = false; this.nw = 0; this.look = 0; this.pit = 0; this.linger = 0; this.grown = 0; this.roll = 0; this.acc = 0; this.pre = null; this.lamK = p.lantern ? 1 : 0;
    this.sx = this.sz = this.tx = this.tz = 0; this.X = p.x; this.Y = p.y || 0; this.Z = p.z; this.F = p.face; this.G = this.g0 = p.gait || 0; this.V = 0; this.vis = p.state === 'emerge' && p.t < .3 ? 0 : 1; this.cov = 0; this.see = this.vis; this.hold = 0; this.wonder = p.state === 'emerge' ? 0 : 9; this.hatBack = 9; this.lost = lost; this.seat = false; this.lug = null;
    if (p.thing != null && !(p.route && p.route.length)) { // caught by the night with their belongings
      const fine = m.st.fr !== 'child' && (role === 'lady' || role === 'gent' || role === 'traveller' || role === 'passenger' || role === 'scholar' || hash(seed % 4001) < .35); this.seat = lost && fine; this.lug = fine ? 'trunk' : 'bundle'; const a = fine ? 0 : hash(seed % 877) < .5 ? .66 : -.66, b = fine ? -.3 : .06, q = this.lugAt; q.f = p.face + (fine ? 0 : .5); q.x = p.x + (a * cos(p.face) + b * sin(p.face)) * this.sc; q.z = p.z + (-a * sin(p.face) + b * cos(p.face)) * this.sc; q.y = fine ? .21 : 0;
    }
    this.box = role === 'porter' ? 'trunk' : theme === 'oldtown' || (theme === 'market' || theme === 'docks') && hash(seed % 3001) < .5 ? 'sack' : 'crate';
    this.tool = !!(m.st.tr && (SET2.has(p.role) || p.act === 'sweep' || p.act === 'shovel' || p.act === 'rake' || p.route?.some(r => r.act === 'sweep' || r.act === 'shovel' || r.act === 'rake')) || role === 'police' || role === 'stationmaster'); this.sky = theme === 'observatory'; this.lamp.seed = seed % 97; this.lamp.level = 1; return this;
  }
  /** where the person is drawn: the simulation's place, except on the doorstep and once the sun rises */
  drive(dt, sim) {
    const p = this.p, d = p.d, x0 = this.X, z0 = this.Z; let v = p.v || 0, up = 1;
    if (this.hold || (sim.phase === 'dawn' || sim.phase === 'won') && (sim.dawn ?? 1) > .06 && p.state !== 'home' && p.state !== 'emerge') {
      if (!this.hold) this.hold = 1e-4; this.hold += dt; const w = 1.2 * hash(this.s + 5), a = (sim.level.axis === 'W' ? atan2(.5, -.84) : atan2(-.84, .5)) + .5 * (hash(this.s) - .5); if (this.hold > w) this.F += angDiff(this.F, a) * (1 - Math.exp(-4 * dt)); v = 0;
    } else if (p.state === 'home') {
      up = 0; if (d) { const a = d.x - x0, b = d.z - z0, l = hypot(a, b), q = min(l, 1.5 * dt); if (l > .05 && l < 3) { this.X += a / l * q; this.Z += b / l * q; this.G += q; v = 1.5; this.F += angDiff(this.F, atan2(a, b)) * min(1, dt * 9); } else v = 0; } else v = 0;
    } else if (p.state === 'emerge' && d && p.t < .7) {
      const e = 1 - p.t / .7, q = e * e * .9; this.X = p.x + (d.x - p.x) * q; this.Z = p.z + (d.z - p.z) * q; this.Y = p.y || 0; this.F = p.face; const l = this.fresh ? 0 : hypot(this.X - x0, this.Z - z0); this.G += min(l, .2); v = dt > 0 ? min(1.6, l / dt) : 0; if (this.fresh) v = 1;
    } else { const g = p.gait || 0; if (abs(p.x - x0) + abs(p.z - z0) > 2.5) this.fresh = true; if (this.fresh) this.g0 = g; this.G += clamp(g - this.g0, 0, .5); this.sx = damp(this.sx, this.tx, 3, dt); this.sz = damp(this.sz, this.tz, 3, dt); this.X = p.x + this.sx; this.Z = p.z + this.sz; this.Y = p.y || 0; if (this.lost && this.seat && p.state === 'stranded') this.F = this.lugAt.f; else this.F = this.lost && p.state === 'thank' ? this.F + angDiff(this.F, p.face) * (1 - Math.exp(-9 * dt)) : p.face; }
    this.g0 = p.gait || 0; this.V = v; this.vis = clamp(this.vis + (up ? dt : -dt) / .4, 0, 1); this.gone = !up && this.vis <= 0;
    // whoever stands between the camera and the lamplighter turns to gauze as a whole (the cutaway of the buildings would leave a pair of legs)
    const m = sim.man, a = this.X - m.x, b = this.Y + 1.3 - m.y - CUT_Y, e = this.Z - m.z, al = a * CAM_V.x + b * CAM_V.y + e * CAM_V.z, u = (a - e) * Math.SQRT1_2, w = sqrt(max(0, a * a + b * b + e * e - al * al - u * u));
    this.cov = damp(this.cov, al > .4 ? (1 - smooth(.6, 1.05, abs(u))) * (1 - smooth(1.5, 2.3, w)) : 0, 7, dt); this.see = this.vis * (1 - .62 * this.cov);
  }
  show(v) { if (this.mesh) this.mesh.visible = v; if (!v) { if (this.load) this.load.visible = false; if (this.lan) this.lan.visible = false; this.lit = false; this.fresh = true; } }
  release() { this.show(false); this.p = null; }
  setLoad(kind) { const g = loadModel(kind); if (!this.load) { this.load = new THREE.Mesh(g, personMaterial(this.BU, true)); this.load.castShadow = this.load.receiveShadow = true; this.load.matrixAutoUpdate = false; this.load.matrixWorldAutoUpdate = false; this.scene.add(this.load); } this.load.geometry = g; this.load.visible = true; }

  /** world spot -> person space */
  local(x, z, o) { const X = (x - this.X) / this.sc, Z = (z - this.Z) / this.sc; o.x = X * this.cs - Z * this.sn; o.z = X * this.sn + Z * this.cs; return o; }
  /** pose units -> person space; sp = 1: moves with the chest */
  pt(o, x, y, z, sp) { const { fs, fr, M } = this; o.set(x, y, z).multiplyScalar(fs); if (sp > 0) { _q.set(o.x, o.y - fr.R[CHE][1], o.z).applyMatrix4(M[CHE]); o.lerp(_q, sp); } return o; }
  reach(i, G) { const { fs, fr, M, cur: C } = this; // G = wanted grip; solved wrist, forearm, hand
    const l = i === 0, u = l ? UAL : UAR, S = SHOULDER[i], n = l ? LK : RK, gr = fr.grip; S.set(fr.R[u][0], fr.R[u][1] - fr.R[CHE][1], 0); const up = smooth(1.9, 2.5, (l ? C.ly : C.ry)) * .07 * fs; S.y += up; S.x -= sign0(S.x) * up * .4; S.applyMatrix4(M[CHE]); const fx = C[n.fx], fy = C[n.fy], fz = C[n.fz]; _pole.set(C[n.px], C[n.py], C[n.pz]);
    _g.subVectors(G, S).normalize(); for (let k = 0; k < 2; k++) { _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); WRI.copy(G).addScaledVector(_h, -gr); limb(M[u], M[u + 1], S, WRI, fr.U, fr.F, _pole, -1); _g.subVectors(WRI, ELB).normalize(); }
    _h.set(_g.x + fx, _g.y + fy, _g.z + fz).normalize(); G.copy(WRI).addScaledVector(_h, gr); up1.copy(_h).multiplyScalar(-1); if (l ? C.lOn > .5 : (C.vr > .5 && C.rk < .5 && C.tb < .5)) fr1.set(C.tx, C.ty, C.tz); else fr1.set(C[n.tx], C[n.ty], C[n.tz]); frameAt(M[u + 2], WRI, up1, fr1); if (l) { this.elb.copy(ELB); this.wri.copy(WRI); }
  }
  update(dt, t, sim) {
    const G0 = this.G; this.drive(dt, sim); const { p, st, fr, fs, sc, M, feet: F, X: px, Y: py0, Z: pz, F: face } = this, C = this.cur, man = sim.man, T = POSE, c = CTX, dg = clamp(this.G - G0, 0, .5), v = this.V, home = p.state === 'home', held = this.hold > 0; this.moving = !held && p.state !== 'act' && v > (this.moving ? .1 : .22); if (this.moving && !home && p.state !== 'emerge' && p.act && p.act !== 'walk' && ACTS[p.act] && p.act !== 'look') this.moving = false; const mv = this.moving;
    // --- what is going on
    const child = st.fr === 'child', load = p.load, carry = p.carry ? (p.carry === 'crate' || p.carry === 'sack' || !CARRY[p.carry] ? this.box : p.carry) : null, rolls = load === 'barrel' && !carry && (held ? this.was : p.act === 'roll' || mv && p.route?.[p.i]?.act !== 'lift' || p.act === 'walk' && p.route?.[p.i]?.act === 'roll'), push = rolls ? 'barrel' : load === 'pram' || load === 'hoop' ? load : null; this.was = rolls; const stuck = p.state === 'stranded' && !held;
    c.role = this.role; c.v = this.model.v; c.off = this.model.off; c.st = st; c.T = t; c.t = p.t; c.s = this.s; c.walk = mv; c.k = 0; c.fs = fs; c.sc = sc; c.load = load === 'barrel' || load === 'keg' ? load : this.box; c.tool = this.tool && !this.lug; c.lantern = p.lantern; c.ph = this.ph; c.nw = this.nw; c.act = p.act; c.child = child; c.long = st.skirt === 2; c.seat = this.seat; c.both = carry || push; c.sky = this.sky;
    const vv = v / sc; c.spd = vv; const spd = min(vv, 3), run = child && spd > 1.9, step = (.44 + .28 * spd) * st.step * (child ? .74 : 1), cyc = 2 * step * sc, duty = run ? .44 : .62; c.cyc = 2 * step; if (mv) this.ph += dg / cyc; c.ph = this.ph;
    let act = mv ? 'walk' : home || p.state === 'emerge' || !ACTS[p.act] || p.act === 'dawn' ? 'idle' : p.act; const sn = sin(face), cs = cos(face); if (held) { c.t = this.hold - 1.2 * hash(this.s + 5); act = c.t > 0 ? 'dawn' : 'idle'; }
    if (act === 'lift' && !(load && load !== 'barrel') && p.role !== 'docker' && p.role !== 'worker') act = 'look'; if (act === 'drop' && !carry && this.key !== 'drop') act = 'look';
    this.sn = sn; this.cs = cs;
    // ground spot of what is lifted or put down
    if ((act === 'lift' || act === 'drop') && (this.key !== act || this.fresh)) { const f = p.route?.[p.i]?.face ?? face, q = this.spot; q.x = px + sin(f) * .66 * sc; q.z = pz + cos(f) * .66 * sc; q.f = f; } this.local(this.spot.x, this.spot.z, _g); c.gx = _g.x; c.gz = _g.z; if (stuck) { const a = atan2(man.x - px, man.z - pz); c.turn = angDiff(face, a); }
    for (const k of KEYS) T[k] = D[k]; if (mv) walk(T, c); else if (act === 'idle') stand(T, c); else ACTS[act](T, c);
    if (carry && act !== 'lift' && act !== 'drop') { T.vr = 0; T.vl = 0; CARRY[carry](T, c); } if (push && (act === 'walk' || act === 'idle' || act === 'look' || act === 'roll' || act === 'dawn')) { PUSH[push](T, c); if (held) T.hrx = -.25; } if (held && carry) T.hrx = -.25;
    // belongings: beside them on the ground until help has come, then in the hand
    if (this.lug) { const q = this.lugAt; T.vw = 1; if (stuck || p.state === 'thank') { this.local(q.x, q.z, _g); T.wx = _g.x / fs; T.wy = q.y / fs / sc; T.wz = _g.z / fs; T.wsp = 0; T.wry = angDiff(face, q.f); } else if (act !== 'dawn') { const a = .1 * c.k; R(T, -.46, 1.1, .02 + a, 0); Rf(T, 0, -.6, 0, 0, 0, 1); Rp(T, -.5, 0, -1); T.wx = -.47; T.wy = 1.1 - (this.lug === 'trunk' ? .27 : .43) / fs; T.wz = .02 + a; T.wsp = 0; T.wry = PI / 2; T.crz += .05; T.vr = 0; } else T.vw = 0; }
    if (this.lost && !stuck) T.bk = 0; // fear and blanket are shed together
    // the lamplighter: heads turn, hats are lifted, children wave
    let want = 0; const dc = hypot(man.x - px, man.z - pz), nt = p.notice || 0, hail = nt > 5 && !stuck && !held && p.state !== 'thank' ? 7 - nt : -1; if (!held && !home && (nt > 2.6 && dc < 6 || p.state === 'thank')) want = 1; this.nw = damp(this.nw, want, 6, dt); this.local(man.x, man.z, _g); if (want || this.nw > .05) { const a = clamp(atan2(_g.x, _g.z), -1.25, 1.25), hy = 2.3 * fs, el = clamp(atan2(hy + C.py * fs - (man.y + 2.3 - py0) / sc, max(.5, hypot(_g.x, _g.z))), -.4, .75) * .8; this.look = damp(this.look, a, 9, dt); this.pit = damp(this.pit, el, 9, dt); }
    const cane = (st.tr === 'cane' || st.tr === 'stick') && !p.lantern && !this.lug; let free = !carry && !push && !this.lug && T.lOn < .5 && !(st.tr && T.vr > .5 && T.tb < .5 && (st.tr !== 'shovel' && st.tr !== 'broom' || c.tool));
    if (this.nw > .01 && act !== 'thank') { T.hry = lerp(T.hry, this.look, this.nw); T.hrx = lerp(T.hrx, this.pit, this.nw); if (abs(this.look) > .5) T.cry += .3 * this.look * this.nw; }
    if (cane && (hail > .02 && hail < 1.95 || act === 'dawn' && !child) && !T.lOn && !carry) { T.vr = 1; T.tb = 1; const w = T.rx > -.2 ? .4 : 0; L(T, w || -T.rx, act === 'dawn' ? 1.12 : T.ry, act === 'dawn' ? .2 : T.rz); Lf(T, 0, -.8, .6, 0, 0, 1); Lp(T, .8, 0, -.7); free = true; }
    if (hail >= 0) { const nod = bump(.3, .6, .85, 1.2, hail); T.hrx += .3 * nod; T.crx += .1 * nod; if (free && !child && c.off) { const k = bump(0, .3, 1.5, 1.9, hail), r = bump(.32, .55, 1.15, 1.45, hail); T.rh = k; T.rb = 0; T.ho = hail > .25 && hail < 1.5 ? 1 : 0; T.rux = -.12 * r; T.ruy = .17 * r; T.ruz = .12 * r; T.hgx = .3 * r; T.hgz = .25 * r; Rp(T, -1, -.2, 0); } else if (free) { const k = bump(0, .3, 1.4, 1.9, hail), w = sin(t * 11); T.rx = lerp(T.rx, -.5 + (child ? .16 : .08) * w, k); T.ry = lerp(T.ry, child ? 2.7 : 2.12, k); T.rz = lerp(T.rz, child ? .16 : .36, k); if (k > .5) { Rf(T, .3 * w, 1, 0, 1, 0, 0); Rp(T, -1, -.6, 0); } } }
    // out of the door: the street is light again
    this.wonder += dt; if (this.wonder < 3 && !held) { const w = bump(.05, .5, 2, 2.9, this.wonder), l = !free && !p.lantern && !st.tl && !carry && !push; T.hrx = lerp(T.hrx, -.46, w); T.hry = lerp(T.hry, .35 * sin(this.wonder * 2.2), w); T.crx = lerp(T.crx, -.09, w); if (free) { T.rh = w; T.rb = 1; Rp(T, -1, .1, 0); } else if (l) { T.lh = w; Lp(T, 1, .1, 0); } }
    if (act === 'thank') this.hatBack = 0; else this.hatBack += dt; if (this.hatBack < 1 && c.off && !this.lug) { const h = this.hatBack; T.rh = smooth(.0, .3, h) * (1 - smooth(.55, .9, h)); T.rb = 0; T.ho = h < .5 ? 1 : 0; } if (T.rb > .5 && T.rh > .5) { Rf(T, 1.5, .5, .1, 0, .3, 1); }
    if (this.lug && this.hatBack < 1.2 && act !== 'thank') { T.ho = 0; }
    // the lantern takes the left hand
    if (p.lantern) { if (SET3.has(st.tl)) T.vl = 0; const two = T.lOn > .5 || act === 'pack' || act === 'lift' || act === 'drop' || carry || push; if (two) T.gg = 1; else { T.gg = 0; L(T, .52 + .02 * sin(t * 1.1 + this.s), 1.5 + .02 * c.k, .4); Lf(T, 0, -.5, 1, 0, .1, 1); Lp(T, .8, -.3, -.5); } }
    // --- soft change between activities
    if (act !== this.key || carry !== this.kc) { if (this.key != null && !this.fresh) { Object.assign(this.from, C); this.bl = 0; } this.key = act; this.kc = carry; } if (this.fresh) this.bl = 1; this.bl = min(1, this.bl + dt / (act === 'lift' || act === 'drop' ? .2 : act === 'wave' || act === 'huddle' ? .5 : act === 'thank' ? .24 : .32)); const b = ease(this.bl); if (b >= 1) for (const k of KEYS) C[k] = T[k]; else { for (const k of KEYS) C[k] = lerp(this.from[k], T[k], b); C.vr = b > .5 ? T.vr : this.from.vr; C.tb = T.tb; C.ho = T.ho; C.rb = T.rb; C.wsp = T.wsp === this.from.wsp ? T.wsp : C.wsp; }

    // --- feet: planted in the world
    for (let i = 0; i < 2; i++) {
      const f = F[i], K = FEETK[i], sd = i ? -1 : 1, hx = C[K[0]] * (child ? .74 : 1) * sc, hz = C[K[1]] * fs * sc, hw = face + C[K[2]];
      if (this.fresh) { f.sw = 0; f.x = px + hx * cs + hz * sn; f.z = pz - hx * sn + hz * cs; f.w = hw; f.lift = 0; f.pitch = 0; }
      if (mv) {
        const q = frac(this.ph + i * .5), half = duty * cyc / 2; if (q < duty) { if (f.sw === 1 || f.sw === 2 && q > .2) f.sw = 0; const s = q / duty; f.lift = 0; f.pitch = f.sw ? f.pitch : s < .16 ? -.3 * (1 - s / .16) * min(1, vv) : .85 * ease(clamp((s - .55) / .45, 0, 1)) * min(1, vv); if (f.sw === 2) f.sw = 0; const lx = f.x - px, lz = f.z - pz, z = lx * sn + lz * cs, x = lx * cs - lz * sn; if (abs(z) > half + .3 || abs(x) > .5) { const wx = st.width * sd * sc, wz = clamp(z, -half, half); const e = 1 - Math.exp(-16 * dt); f.x = lerp(f.x, px + wx * cs + wz * sn, e); f.z = lerp(f.z, pz - wx * sn + wz * cs, e); f.w += angDiff(f.w, face) * e; f.lift = .05 * sc; } }
        else { if (f.sw !== 1) { f.sw = 1; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.op = f.pitch; } const u = (q - duty) / (1 - duty), e = ease(u), wx = st.width * sd * sc, wz = half + (1 - u) * (1 - duty) * cyc - .03, X = px + wx * cs + wz * sn, Z = pz - wx * sn + wz * cs; f.x = lerp(f.ox, X, e); f.z = lerp(f.oz, Z, e); f.w = f.ow + angDiff(f.ow, face + st.out * .8 * sd) * e; f.lift = (run ? .2 : .085) * sin(PI * min(1, u * 1.08)) * sc * min(1.2, .4 + vv * .5); f.pitch = lerp(f.op, -.3 * min(1, vv), smooth(.1, .85, u)); }
      } else {
        const X = px + hx * cs + hz * sn, Z = pz - hx * sn + hz * cs, o = F[1 - i]; if (f.sw === 1) { f.sw = 2; f.u = 0; f.d = .22; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = f.lift; f.op = f.pitch; }
        const far = hypot(f.x - X, f.z - Z), tw = abs(angDiff(f.w, hw)); if (!f.sw && o.sw !== 2 && (far > .07 || tw > .4) ) { f.sw = 2; f.u = 0; f.d = far > .5 ? .3 : .24; f.ox = f.x; f.oz = f.z; f.ow = f.w; f.ol = 0; f.op = f.pitch; }
        if (f.sw === 2) { f.u += dt / f.d; const u = min(1, f.u), e = ease(u); f.x = lerp(f.ox, X, e); f.z = lerp(f.oz, Z, e); f.w = f.ow + angDiff(f.ow, hw) * e; f.lift = lerp(f.ol, 0, e) + .07 * sin(PI * u) * sc; f.pitch = lerp(f.op, C[K[3]], e); if (u >= 1) f.sw = 0; } else { f.pitch = damp(f.pitch, C[K[3]], 14, dt); f.lift = C[K[4]] * sc; }
      }
    }

    // --- spine
    const hipY = fr.hip + .02, j = C.j * fs; let py = hipY + C.py * fs; const Lm = (fr.L1 + fr.L2) * .996, FP = this.fp;
    for (let i = 0; i < 2; i++) { // ankle in person space, with the foot rolling over ball or heel
      const f = F[i]; this.local(f.x, f.z, _g); const yaw = f.w - face, a = f.pitch, k = fr.leg, ball = a > 0 ? .13 * k : -.09 * k, h = fr.ank, ca = cos(a), sa = sin(a), z = ball + (-ball) * ca + h * sa, y = h * ca + ball * sa; FP[i].set(_g.x + sin(yaw) * z, y + f.lift / sc + j, _g.z + cos(yaw) * z); f.yaw = yaw;
      const dx = FP[i].x - (C.px * fs + (i ? -1 : 1) * fr.R[THL][0]), dz = FP[i].z - C.pz * fs; if (!(mv && f.sw === 1 && f.pitch > .3)) py = min(py + j, FP[i].y + sqrt(max(.02, Lm * Lm - dx * dx - dz * dz)) + .02) - j;
    }
    py += j; euler(M[PEL], C.prx, C.pry, C.prz, C.px * fs, py, C.pz * fs); euler(_m, C.crx, C.cry, C.crz, 0, fr.R[CHE][1] - fr.R[PEL][1], 0); M[CHE].multiplyMatrices(M[PEL], _m);
    _h.set(0, fr.R[HED][1] - fr.R[CHE][1], 0).applyMatrix4(M[CHE]); euler(M[HED], C.hrx + (C.crx + C.prx) * .35, C.hry, C.hrz + (C.crz + C.prz) * .4, _h.x, _h.y, _h.z);
    { const S = M[SHW], k = C.bk; if (!this.lost || k < .03) S.makeScale(0, 0, 0); else { S.copy(M[CHE]); if (k < 1) { S.scale(_s.set(1 + .3 * (1 - k), k, 1 + .3 * (1 - k))); S.elements[13] = lerp(.04, S.elements[13], k); } } }
    // --- legs, skirts
    for (let i = 0; i < 2; i++) { const o = i * 3, a = i ? THR : THL; HIP.set(fr.R[a][0], fr.R[a][1] - fr.R[PEL][1], 0).applyMatrix4(M[PEL]); _pole.set(sin(F[i].yaw) * .8 + (i ? -.06 : .06), 0, cos(F[i].yaw)); if (C.py < -.3) _pole.y = -.15; if (C.ku > 0) _pole.y = 1.6 * C.ku; _w.copy(FP[i]); limb(M[THL + o], M[SHL + o], HIP, _w, fr.L1, fr.L2, _pole, 1); euler(M[FTL + o], F[i].pitch, F[i].yaw, 0, _w.x, _w.y, _w.z);
      const S = M[i ? SKR : SKL], e = M[PEL].elements, long = st.skirt === 2, k = lerp(long ? .5 : .62, 1, C.sit); _d.subVectors(_w, HIP).normalize(); if (C.py < -.25) _d.lerp(_y.set(0, -1, 0), (long ? 1 : smooth(-.25, -.5, C.py)) * (1 - C.sit)); up1.set(e[4], e[5], e[6]).multiplyScalar(-1).lerp(_y.set(0, -1, 0), (long ? .7 : .3) * (1 - C.sit)).lerp(_d, k).multiplyScalar(-1); up1.x += long ? .03 * sin(this.ph * TAU) * min(1, vv) : 0; fr1.set(e[8], e[9], e[10]); const hem = long ? .03 : 0, sy = long ? lerp(clamp((HIP.y - hem - j) / (fr.hip - hem), .16, 1.04), .62, C.sit) : C.py < -.55 && C.sit < .5 ? clamp((HIP.y - .05) / (.7 * fr.leg), .12, 1) : 1, sw = 1 + max(0, 1 - sy) * .42; _s.set(HIP.x, HIP.y, HIP.z); frameAt(S, _s, up1, fr1, sw, sy, sw); }
    // --- arms
    const RG = this.pt(GRIPS[1], C.rx, C.ry, C.rz, C.rsp); if (C.rh > .001) { const h = fr.hs, b = C.rb; _w.set(lerp(-.225, -.07, b) * h, lerp(.385, .315, b) * h, lerp(.1, .275, b) * h).applyMatrix4(M[HED]); _w.x += C.rux; _w.y += C.ruy; _w.z += C.ruz; RG.lerp(_w, min(1, C.rh)); } this.reach(1, RG); const LG = this.pt(GRIPS[0], C.lx, C.ly, C.lz, C.lsp); if (C.lOn > .001) { _w.set(C.tx, C.ty, C.tz).normalize().multiplyScalar(-C.lD * fs).add(RG); LG.lerp(_w, C.lOn); } if (C.lh > .001) { const h = fr.hs; _w.set(.07 * h, .315 * h, .275 * h).applyMatrix4(M[HED]); LG.lerp(_w, C.lh); } this.reach(0, LG);
    if (this.lost && C.bk > .3) { _s.set(.76, 1, .76); M[UAL].scale(_s); M[UAR].scale(_s); }
    // --- the hat: on the head, or by its brim in the right hand
    M[HTB].copy(M[HED]); if (C.ho > .01) { const h = fr.hs, k = min(1, C.ho); _q1.setFromRotationMatrix(M[HED]); _q2.setFromEuler(_e.set(C.hgx, C.hgy, C.hgz, 'YXZ')); _q2.premultiply(_q1).slerp(_q1, 1 - max(k, 0) * (1 - clamp(C.rh, 0, 1) * (abs(C.ruy) > .001 ? 0 : 1))); _w.set(-.225 * h, .385 * h, .1 * h).applyQuaternion(_q2); _p.copy(RG).sub(_w); M[HTB].compose(_p, _q2, _s.set(1, 1, 1)); }
    // --- tools: right hand
    if (st.tr) { const k = C.vr > .02 && (st.tr !== 'shovel' && st.tr !== 'broom' || c.tool) ? min(1, C.vr) : 0; if (C.tb > .5 && (st.tr === 'cane' || st.tr === 'stick')) { up1.set(.05, 1, .06); fr1.set(1, 0, .2); _w.copy(LG); frameAt(M[TR], _w, up1, fr1, k); } else if (C.tb > .5) { _w.set(-.36 * fs, 1.36 - fr.R[PEL][1], .06).applyMatrix4(M[PEL]); up1.set(.05, -1, .22); fr1.set(1, 0, 0); frameAt(M[TR], _w, up1, fr1, k); } else { up1.set(C.tx, C.ty, C.tz).normalize(); _w.copy(RG).addScaledVector(up1, -C.rD * fs); fr1.set(C.qx, C.qy, C.qz); frameAt(M[TR], _w, up1, fr1, k); } } else M[TR].makeScale(0, 0, 0);
    // left side
    if (st.tl && C.vl > .02) {
      const k = min(1, C.vl), Q = M[TL]; switch (st.tl) {
        case 'fore': _w.copy(this.elb).lerp(this.wri, .78); _w.y -= .05; if (C.gg > 0) _w.lerp(_p.set(.62, .45, .3), C.gg); up1.set(0, 1, 0); fr1.set(-.35, 0, 1); frameAt(Q, _w, up1, fr1, k); break;
        case 'hip': _w.set(.5, 1.74 - fr.R[PEL][1], .1).applyMatrix4(M[PEL]); if (C.gg > 0) _w.lerp(_p.set(.7, .42, .2), C.gg); up1.set(.12, 1, 0).lerp(_p.set(0, 1, 0), C.gg); fr1.set(1, 0, .25); frameAt(Q, _w, up1, fr1, k); break;
        case 'back': euler(_m, .5, 0, -.42, .16, 1.84 - fr.R[CHE][1], -.36); Q.multiplyMatrices(M[CHE], _m); break;
        case 'arm': euler(_m, .12, 0, -.05, .36 * fs, 1.62 * fs - fr.R[CHE][1], .06); Q.multiplyMatrices(M[CHE], _m); Q.scale(_s.setScalar(k * .82)); break;
        case 'bag': _w.copy(LG); up1.set(0, 1, 0); fr1.set(1, 0, .12 * sin(this.ph * TAU)); frameAt(Q, _w, up1, fr1, k); break;
        case 'tray': if (this.model.v & 1) { _w.addVectors(LG, RG).multiplyScalar(.5); _w.y += .06; } else { _w.copy(LG); _w.y += .06; } up1.set(0, 1, 0); fr1.set(0, 0, 1); frameAt(Q, _w, up1, fr1, k); break;
        default: _w.copy(LG); up1.set(C.ux, C.uy, C.uz); fr1.set(0, .5, -1); frameAt(Q, _w, up1, fr1.set(0, 1, .4), k);
      }
      if (st.tl === 'back' && C.vl < 1) Q.scale(_s.setScalar(max(.001, C.vl)));
    } else M[TL].makeScale(0, 0, 0);
    if (st.tx && C.vx > .02) { const k = min(1, C.vx); if (st.tx === 'cigar') { euler(_m, .2, .3, 0, .035, 2.268 - 2.13, .165); M[TX].multiplyMatrices(M[HED], _m); } else { this.pt(_w, C.xx, C.xy, C.xz, C.xsp); if (C.xh > 0) { _p.addVectors(LG, RG).multiplyScalar(.5); _p.y += .02; _w.lerp(_p, C.xh); } euler(M[TX], C.xrx, 0, C.xrz, _w.x, _w.y, _w.z); M[TX].scale(_s.setScalar(k)); } } else M[TX].makeScale(0, 0, 0);

    // --- into the world
    const root = this.root, re = root.elements; root.makeRotationY(face); for (let i = 0; i < 11; i++) re[i] *= sc; re[12] = px; re[13] = py0; re[14] = pz; for (let i = 0; i < NB; i++) this.bones[i].matrixWorld.multiplyMatrices(root, M[i]); this.sphere.center.set(px, py0 + 1.5 * sc, pz); this.sphere.radius = 2.3; this.mesh.visible = true;
    // --- the load
    let kind = null; if (C.vw > .5) kind = push || (act === 'pack' ? 'crate' : this.lug || carry || c.load); this.roll += dg; const bs = this.BU.show;
    if (kind) {
      this.linger = 0; if (kind !== this.pre || act === 'lift' && this.lk !== 'lift') this.grown = this.fresh || act !== 'lift' && act !== 'pack' ? 1 : 0; this.lk = act; this.pre = kind; this.grown = min(1, this.grown + dt * 3.5); this.setLoad(kind); const X = this.load.matrix; this.pt(_w, C.wx, C.wy, C.wz, C.wsp); if (rolls) _w.y = .42 / sc; euler(X, C.wrx, C.wry, C.wrz, 0, 0, 0); if (C.wsp > .5) { _m2.extractRotation(M[CHE]); X.premultiply(_m2); } if (rolls || kind === 'hoop') { this.spin = (this.spin || 0) + dg / (rolls ? .42 : .48); X.multiply(_m.makeRotationX(this.spin % TAU)); } X.elements[12] = _w.x; X.elements[13] = _w.y; X.elements[14] = _w.z; X.premultiply(root); if (rolls || kind === 'pram' || this.lug) X.scale(_s.setScalar(1 / sc)); this.load.matrixWorld.copy(X); this.U.roll.value = this.roll; if (act === 'drop' || act === 'pack' || this.lug) this.linger = 1; bs.value = this.grown * this.see; this.load.castShadow = bs.value > .5;
    } else if (this.load?.visible) { // put down: stays where it is until the carrier has gone
      this.lk = act; const far = hypot(this.load.matrix.elements[12] - px, this.load.matrix.elements[14] - pz) > 3.2; if (this.linger <= 0 || far || home) this.grown -= dt * 1.6; bs.value = max(0, this.grown) * (home ? this.vis : 1); this.load.castShadow = bs.value > .5; if (this.grown <= 0) { this.load.visible = false; this.pre = null; }
    }
    // --- light in the hand
    this.lit = false; const lamp = this.lamp; this.lamK = damp(this.lamK, p.lantern ? 1 : 0, 9, dt);
    if (p.lantern) {
      this.lit = true; if (!this.lan) { this.lan = new THREE.Mesh(lanternModel(), personMaterial(this.LU)); this.lan.matrixAutoUpdate = this.lan.matrixWorldAutoUpdate = false; this.lan.receiveShadow = true; this.scene.add(this.lan); } this.lan.visible = true; _w.copy(LG); if (C.gg > 0) _w.lerp(_p.set(.62, .74, .22), C.gg); const k = (1 - C.gg) * min(1, vv), a = TAU * this.ph; euler(this.lan.matrix, .13 * cos(a + .8) * k + .035 * sin(t * 1.9 + this.s) * (1 - C.gg), .4, .06 * sin(a) * k + .03 * sin(t * 1.4 + this.s) * (1 - C.gg), _w.x, _w.y, _w.z); this.lan.matrix.premultiply(root); this.lan.matrix.scale(_s.setScalar(1.35 * max(.05, this.lamK))); this.lan.matrixWorld.copy(this.lan.matrix); _w.set(0, -.36, 0).applyMatrix4(this.lan.matrix); this.LU.glow.value = .15 + (lamp.level ?? 1) * 1.05;
      const ox = .75 * cs + .55 * sn, oz = -.75 * sn + .55 * cs; lamp.x = _w.x + ox * .34; lamp.y = _w.y + .06; lamp.z = _w.z + oz * .34; lamp.on = this.vis * this.lamK; this.LU.show.value = this.see;
    } else if (this.lan) this.lan.visible = false;
    this.U.glow.value = C.em; this.U.show.value = this.see; this.mesh.castShadow = this.vis > .55; this.fresh = false;
  }
}
const sign0 = x => x < 0 ? -1 : 1;
export const ACT_NAMES = Object.keys(ACTS);
