// The player's combat mech: one skinned mesh with rigid bones whose WORLD matrices are solved every frame (planted feet, IK legs, sliding pistons).
import { THREE, GeoBuilder, patchMaterial, addOutline, clamp, lerp, damp, smooth, angDiff, TAU } from './shared.js';

const { sin, cos, abs, max, min, hypot, floor, PI } = Math, V3 = THREE.Vector3, M4 = THREE.Matrix4;
const seq = n => Array.from({ length: n }, (_, i) => i);
const frac = x => x - floor(x), hash = n => frac(sin(n * 127.1 + 311.7) * 43758.5453);
/** keyframes [p0,v0, p1,v1, ...] with smoothstep easing between keys */
function kf(p, a) { if (p <= a[0]) return a[1]; for (let i = 2; i < a.length; i += 2) if (p < a[i]) { const u = (p - a[i - 2]) / (a[i] - a[i - 2]); return a[i - 1] + (a[i + 1] - a[i - 1]) * u * u * (3 - 2 * u); } return a[a.length - 1]; }
/** servo motion: holds a random value, then moves to the next one quickly */
const servo = (t, period, seed) => { const k = floor(t / period), u = smooth(0, .22, t / period - k); return lerp(hash(k - 1 + seed), hash(k + seed), u) * 2 - 1; };

// ------------------------------------------------------------ bones, glow channels, palette
const [PEL, TOR, GUN, BAR, UAR, FAR, BLD, THL, SHL, FTL, TOL, THR, SHR, FTR, TOE_R, PAL, PAR, ANT, FLP, WA, WB, PN1, PN2, SKT, FLM, PIS] = seq(26), NP = 7, NB = PIS + NP * 2;
const [gCANOPY, gLAMP, gEDGE, gTHR, gHEAT, gSTAT, gWELD, gVENT] = seq(8);
const SAND = 0xb9ad93, SAND2 = 0x9a907b, PALE = 0xcfc7b4, RED = 0x9c4a33, GUNM = 0x3d434b, STEEL = 0x676f79, DARK = 0x1c1f24, ROD = 0xa4abb2, HAZ = 0xb88c2a, BLADE = 0x7f868e;
const WARM = [3, 2.15, 1.15], AMBER = [1.7, .33, .02], HOT = [2.3, .40, .03], FIRE = [2.6, .95, .22];

// ------------------------------------------------------------ dimensions (body space: feet on y = 0, front +z, left +x)
const HIP_Y = .76, HIP_X = .205, TOR_Y = .84, L1 = .40, L2 = .46, ANK = .13, BALL = .13, HEEL = .12, STANCE = .255, STEP = .95, CYC = STEP * 2, DUTY = .52;
const SH = new V3(-.41, 1.17 - TOR_Y, 0), U1 = .27, U2 = .31, GUN_AT = new V3(.455, .95 - TOR_Y, 0), GUN_H = .95;

// ------------------------------------------------------------ geometry
const _a = new V3(), _b = new V3(), _n = new V3(), _c = new V3(), _up = new V3(0, 1, 0);
/** convex solid from polygon faces: flat normals, outward winding, and per vertex the distance to every edge of its face (worn edges in the shader) */
function solid(faces) {
  const P = [], N = [], E = [], C = new V3(); let k = 0; for (const f of faces) for (const v of f) { C.add(v); k++; } C.multiplyScalar(1 / k);
  for (let f of faces) {
    const m = _c.set(0, 0, 0); for (const v of f) m.addScaledVector(v, 1 / f.length);
    _n.crossVectors(_a.subVectors(f[1], f[0]), _b.subVectors(f[2], f[0])); if (_n.lengthSq() < 1e-12) continue; _n.normalize(); if (_n.dot(_a.subVectors(m, C)) < 0) { f = f.slice().reverse(); _n.negate(); }
    const nx = _n.x, ny = _n.y, nz = _n.z, dist = (v, i) => { const p = f[i], q = f[(i + 1) % f.length]; _b.subVectors(q, p).normalize(); _a.subVectors(v, p); return _a.cross(_b).length(); };
    const put = (v, e) => { P.push(v.x, v.y, v.z); N.push(nx, ny, nz); E.push(...e); };
    if (f.length <= 4) for (let i = 1; i < f.length - 1; i++) for (const v of [f[0], f[i], f[i + 1]]) put(v, seq(4).map(j => j < f.length ? dist(v, j) : 9));
    else { const o = m.clone(); for (let i = 0; i < f.length; i++) { const d = dist(o, i); put(o, [d, 9, 9, 9]); put(f[i], [0, 9, 9, 9]); put(f[(i + 1) % f.length], [0, 9, 9, 9]); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('ed', new THREE.Float32BufferAttribute(E, 4)); return g;
}
class MechBuilder extends GeoBuilder {
  constructor() { super(1); this.B = []; this.G = []; this.E = []; this.on(0); }
  /** following parts belong to `bone`, whose origin sits at (x,y,z) of the coordinates used for them */
  on(bone, x = 0, y = 0, z = 0) { this.bone = bone; this.o = [x, y, z]; return this; }
  add(geo, o = {}) {
    const n0 = this.P.length / 3, p = o.pos || [0, 0, 0], g = geo.index ? geo.toNonIndexed() : geo, ed = g.attributes.ed, G = o.glow;
    super.add(g, { ...o, color: G ? 0x080808 : o.color, pos: [p[0] - this.o[0], p[1] - this.o[1], p[2] - this.o[2]] });
    for (let i = n0; i < this.P.length / 3; i++) {
      this.B.push(this.bone); G ? this.G.push(G[0], G[1], G[2], o.ch) : this.G.push(0, 0, 0, 0); const j = i - n0; ed ? this.E.push(ed.getX(j), ed.getY(j), ed.getZ(j), ed.getW(j)) : this.E.push(9, 9, 9, 9);
      const ny = this.N[i * 3 + 1], k = (ny > .6 ? 1.12 : ny < -.35 ? .55 : .94) * (o.k || 1); for (let c = 0; c < 3; c++) this.C[i * 3 + c] *= k;
    }
    return this;
  }
  /** block centred at (x,y,z). tw,td = size factors of the top, fw,fh = of the front (+z) end, sx,sz = shift of the top, ch = chamfer of the four vertical-ish long edges */
  hx(x, y, z, w, h, d, color, o = {}) {
    const { tw = 1, td = 1, fw = 1, fh = 1, sx = 0, sz = 0, c = 0 } = o, q = (X, Y, Z) => new V3(X * w / 2 * (Y > 0 ? tw : 1) * (Z > 0 ? fw : 1) + (Y > 0 ? sx : 0), Y * h / 2 * (Z > 0 ? fh : 1), Z * d / 2 * (Y > 0 ? td : 1) + (Y > 0 ? sz : 0));
    let F; if (!c) { const v = [q(-1, -1, -1), q(1, -1, -1), q(1, -1, 1), q(-1, -1, 1), q(-1, 1, -1), q(1, 1, -1), q(1, 1, 1), q(-1, 1, 1)]; F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]].map(f => f.map(i => v[i])); }
    else {
      const a = 1 - 2 * c / w, b = 1 - 2 * c / d, u = 1 - 2 * c / h, r = [[-a, -1], [a, -1], [1, -b], [1, b], [a, 1], [-a, 1], [-1, b], [-1, -b]], lo = r.map(([X, Z]) => q(X, -1, Z)), hi = r.map(([X, Z]) => { const v = q(X, 1, Z); v.y *= u; return v; }), tp = r.map(([X, Z]) => { const v = q(X * a, 1, Z * b); return v; });
      F = [lo, tp]; for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; F.push([lo[i], lo[j], hi[j], hi[i]], [hi[i], hi[j], tp[j], tp[i]]); }
    }
    return this.add(solid(F), { ...o, color, pos: [x, y, z] });
  }
  /** hull from a convex side profile [z, y, half width]; each side bulges by `ex` with a chamfer ring of factor `k` */
  hull(pr, ex, k, color, o = {}) {
    const n = pr.length; let cz = 0, cy = 0; for (const p of pr) { cz += p[0] / n; cy += p[1] / n; } const F = [];
    for (let i = 0; i < n; i++) {
      const a = pr[i], b = pr[(i + 1) % n], v = (p, s) => new V3(s * p[2], p[1], p[0]), w = (p, s) => new V3(s * (p[2] + ex), lerp(cy, p[1], k), lerp(cz, p[0], k)); F.push([v(a, -1), v(b, -1), v(b, 1), v(a, 1)]);
      for (const s of [-1, 1]) F.push([v(a, s), v(b, s), w(b, s), w(a, s)]);
    }
    for (const s of [-1, 1]) F.push(pr.map(p => new V3(s * (p[2] + ex), lerp(cy, p[1], k), lerp(cz, p[0], k)))); return this.add(solid(F), { ...o, color });
  }
  /** plate from a convex outline [[z,y],...] in the plane x = const, thickness t, bevelled outline factor k */
  slab(x, pts, t, color, o = {}) { const k = o.bev ?? .86; return this.hull(pts.map(p => [p[0], p[1], t * .28]), t * .22, k, color, { ...o, pos: [x, 0, 0] }); }
  tube(a, b, r0, r1, color, o = {}) { _a.set(...a); _b.set(...b); const l = _a.distanceTo(_b), g = new THREE.CylinderGeometry(r1, r0, l, o.seg || 10, 1, !!o.open), d = _n.subVectors(_b, _a).normalize(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d)); return this.add(g, { ...o, color, pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] }); }
  /** row of n blocks alternating hazard yellow and black between two points */
  hazard(a, b, w, h, n, o = {}) { for (let i = 0; i < n; i++) { const u = (i + .5) / n, L = hypot(b[0] - a[0], b[2] - a[2]) / n, along = abs(b[0] - a[0]) > abs(b[2] - a[2]); this.hx(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u), along ? L : w, h, along ? w : L, i & 1 ? DARK : HAZ, o); } return this; }
  build() {
    const g = super.build(), n = this.B.length, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = this.B[i]; sw[i * 4] = 255; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.G, 4)); g.setAttribute('aEd', new THREE.Float32BufferAttribute(this.E, 4)); g.deleteAttribute('uv'); return g;
  }
}

/** vertex-coloured armour paint: worn bright edges, dirt, damage scorching, HDR glow channels */
function mechMaterial(U) {
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .74, metalness: .12 }), { rim: { color: 0xbcd0f4, strength: .8, power: 2.2 }, flash: U.flash }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = sh => {
    base(sh); sh.uniforms.uGl = U.glow; sh.uniforms.uDmg = U.dmg;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aGlow, aEd; uniform float uGl[8]; varying vec3 vGl, vBp; varying vec4 vEd;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl = aGlow.rgb*uGl[int(aGlow.a+.5)]; vEd = aEd; vBp = position + skinIndex.x*1.37;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGl, vBp; varying vec4 vEd; uniform float uDmg;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float a = n3(vBp*8.), b = n3(vBp*27.), e = min(min(vEd.x,vEd.y),min(vEd.z,vEd.w)), w = max(.02,fwidth(e)*.95);
        diffuseColor.rgb *= .86+.22*a;
        float ed = 1.-smoothstep(w*.55,w*1.15,e+(b-.5)*.012); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.5+.045, ed*(.35+.5*b));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085,.08,.075), .7*smoothstep(.79,.86,b+ed*.13)*step(.12,diffuseColor.r));
        float s = smoothstep(.0,.16, uDmg*1.15-n3(vBp*5.+4.)*.95-.05*b); diffuseColor.rgb *= mix(vec3(1.),vec3(.17,.15,.14),s); }`)
      .replace('#include <opaque_fragment>', '{ float nz = clamp(normalize(vNormal).z,0.,1.); outgoingLight += vGl*(.45+.65*nz) + diffuseColor.rgb*vec3(.20,.195,.185)*(.3+.7*nz); }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + 'mech'; return mat;
}

const muzzleZ = w => .70 + w * .015, bladeLen = w => 1.0 + w * .04;
const LENS = [[.25, 1.45, .335], [-.25, 1.45, .335]];
/** the whole machine for upgrade levels a (armour), w (weapon), l (light) */
function buildMech(a, w, l) {
  const g = new MechBuilder(), both = f => { f(1); f(-1); };
  // --- pelvis: turret ring, yoke, hip drives
  g.on(PEL, 0, HIP_Y, 0).hx(0, .755, -.01, .27, .15, .27, GUNM, { tw: .9, td: .85, c: .03 }).tube([0, .81, 0], [0, .87, 0], .19, .19, DARK, { seg: 14 }).tube([0, .815, 0], [0, .84, 0], .215, .215, STEEL, { seg: 14 });
  g.tube([-.27, HIP_Y, 0], [.27, HIP_Y, 0], .068, .068, DARK); both(s => g.tube([s * .275, HIP_Y, 0], [s * .325, HIP_Y, 0], .098, .085, SAND2, { seg: 8 }).tube([s * .32, HIP_Y, 0], [s * .34, HIP_Y, 0], .045, .04, STEEL, { seg: 8 }));
  g.hx(0, .70, -.165, .2, .15, .05, SAND2, { fw: .8 });
  g.on(SKT, 0, .80, .15).hx(0, .72, .165, .19, .19, .05, SAND, { tw: 1.25, c: .015 }).hazard([-.085, .655, .192], [.085, .655, .192], .03, .045, 5);
  if (a > 2) both(s => g.hx(s * .145, .715, .15, .1, .17, .045, SAND2, { tw: 1.1, rot: [0, s * .5, 0], c: .012 }));
  // --- torso
  g.on(TOR, 0, TOR_Y, 0).hull([[-.27, .89, .15], [.15, .872, .14], [.45, .975, .085], [.50, 1.075, .095], [.21, 1.385, .16], [-.22, 1.42, .18]], .075, .74, SAND);
  g.hx(0, .895, .02, .34, .06, .40, GUNM, { fw: .8 });
  // sloped nose: visor recess, two glowing slits, brow, glacis plate with hazard edge
  const sl = .77, on = (u, h) => [lerp(1.075, 1.385, u) + h * .683, lerp(.50, .21, u) + h * .73], rx = [-sl, 0, 0];
  { const [y, z] = on(.60, .0); g.hx(0, y, z, .37, .125, .06, DARK, { rot: rx }); }
  both(s => { const [y, z] = on(.585, .034); g.hx(s * .083, y, z, .150, .040, .02, 0, { rot: [-sl, 0, s * .10], glow: AMBER, ch: gCANOPY }); const [y2, z2] = on(.60, -.045); g.hx(s * .185, y2, z2, .02, .05, .10, 0, { rot: rx, glow: AMBER, ch: gCANOPY }); });
  { const [y, z] = on(.90, .02); g.hx(0, y, z, .36, .13, .075, PALE, { rot: rx, tw: .85, c: .014 }); } { const [y, z] = on(.20, .012); g.hx(0, y, z, .235, .17, .05, SAND2, { rot: rx, tw: 1.25, c: .012 }); const [y3, z3] = on(.20, .04); g.hx(0, y3, z3, .05, .165, .02, RED, { rot: rx }); }
  g.hx(0, .985, .485, .15, .06, .07, GUNM, { tw: .9, c: .012 });
  if (a > 2) for (let i = -1; i < 2; i++) { const [y, z] = on(.18, .055); g.hx(i * .082, y - abs(i) * .01, z, .07, .12, .05, i ? SAND2 : RED, { rot: rx, c: .012 }); }
  // cheeks, intakes, roof
  both(s => {
    g.on(s > 0 ? TOR : PN1, 0, s > 0 ? TOR_Y : 0, 0); if (s < 0) g.o = [-.24, 1.05, .22]; g.hx(s * .235, 1.065, .235, .065, .22, .34, s > 0 ? SAND2 : SAND, { fw: .7, fh: .7, tw: .8, rot: [0, -s * .22, 0], c: .014 });
    g.on(TOR, 0, TOR_Y, 0).hx(s * .20, 1.06, .2, .05, .17, .3, DARK, { fh: .7, rot: [0, -s * .22, 0] });
    g.hx(s * .275, 1.17, -.135, .11, .22, .20, GUNM, { fh: .85 }); for (let i = 0; i < 3; i++) g.hx(s * .325, 1.10 + i * .065, -.12, .04, .028, .2, STEEL, { rot: [0, 0, -s * .5] });
  });
  g.hx(0, 1.425, -.03, .25, .045, .24, PALE, { tw: .85, td: .85, c: .014 }).tube([.0, 1.44, -.03], [0, 1.468, -.03], .06, .05, STEEL, { seg: 8 }); g.hx(0, 1.41, .165, .10, .05, .07, GUNM); g.hx(0, 1.412, .204, .05, .022, .012, 0, { glow: AMBER, ch: gSTAT });
  g.tube([-.44, 1.245, -.02], [.44, 1.245, -.02], .075, .075, DARK, { seg: 8 });
  // back pack: radiator, thrusters, exhaust stacks
  g.hx(0, 1.18, -.375, .44, .40, .22, SAND2, { tw: .86, td: .8, c: .02 }).hx(0, 1.21, -.487, .26, .24, .05, DARK, { tw: .9, rot: [.08, 0, 0] }); for (let i = 0; i < 4; i++) g.hx(0, 1.12 + i * .058, -.508 + i * .006, .24, .022, .03, STEEL);
  both(s => {
    g.tube([s * .135, 1.045, -.44], [s * .145, .965, -.565], .055, .088, GUNM, { seg: 10 }).tube([s * .145, .966, -.563], [s * .147, .956, -.578], .092, .095, STEEL, { seg: 10 }); g.tube([s * .147, .955, -.580], [s * .1475, .953, -.584], .07, .07, 0, { seg: 10, glow: FIRE, ch: gTHR });
    g.tube([s * .175, 1.34, -.40], [s * .20, 1.53, -.47], .04, .042, GUNM, { seg: 8 }).tube([s * .1985, 1.515, -.465], [s * .2015, 1.545, -.475], .053, .053, STEEL, { seg: 8 }).tube([s * .2015, 1.545, -.475], [s * .202, 1.549, -.4765], .032, .032, 0, { seg: 8, glow: [1.6, .35, .08], ch: gVENT });
    g.hx(s * .235, 1.18, -.35, .05, .26, .14, GUNM, { c: .012 });
  });
  g.on(FLP, 0, 1.38, -.30).hx(0, 1.395, -.375, .22, .028, .17, PALE, { c: .01 });
  g.on(TOR, 0, TOR_Y, 0).hx(0, 1.375, -.375, .18, .02, .14, 0, { glow: [1.8, .5, .1], ch: gVENT });
  g.on(ANT, -.13, 1.40, -.29).tube([-.13, 1.39, -.29], [-.13, 1.45, -.29], .022, .018, STEEL, { seg: 6 }).tube([-.13, 1.45, -.29], [-.13, 1.88, -.29], .011, .008, STEEL, { seg: 4 }).hx(-.13, 1.89, -.29, .028, .028, .028, 0, { glow: [2.4, .3, .1], ch: gSTAT });
  // searchlights
  const lamp = (x, y, z, r, len, ch = gLAMP) => {
    g.tube([x, y, z - len], [x, y, z - .02], r * .72, r * 1.02, GUNM, { seg: 10 }).tube([x, y, z - .05], [x, y, z], r * 1.16, r * 1.2, PALE, { seg: 10 }).tube([x, y, z], [x, y, z + .006], r * 1.0, r * 1.0, 0, { seg: 12, glow: [1.5, .95, .42], ch }).tube([x, y, z + .006], [x, y, z + .012], r * .66, r * .60, 0, { seg: 10, glow: WARM, ch });
    g.hx(x, y + r * 1.12, z + .02, r * 2, .022, .11, SAND2, { fw: .85, rot: [-.12, 0, 0] });
  };
  const lr = .082 + l * .0045; both(s => { lamp(s * .25, 1.45, .32, lr, .125); g.hx(s * .25, 1.385, .20, .09, .10, .14, GUNM); g.hx(s * .25, 1.45, .185, .10, .10, .05, SAND2, { c: .014 }); });
  if (l > 1) { lamp(.0, 1.515, .215, .055, .14); g.hx(0, 1.455, .13, .05, .06, .08, GUNM); } if (l > 2) { lamp(-.115, 1.505, .195, .045, .13); lamp(.115, 1.505, .195, .045, .13); }
  if (l > 3) { g.hx(0, 1.60, .03, .52, .06, .09, GUNM, { c: .012 }); both(s => g.hx(s * .2, 1.54, .02, .03, .13, .05, STEEL)); for (let i = 0; i < 5; i++) g.hx(-.2 + i * .1, 1.60, .08, .078, .042, .014, 0, { glow: WARM, ch: gLAMP }); }
  // --- shoulders: gun side (sand, hazard edge), blade side (faded red)
  g.on(PAL, .30, 1.33, -.02).hx(.43, 1.345, -.04, .25, .11, .40, SAND, { tw: .78, td: .82, sx: -.02, c: .024 }).hx(.545, 1.25, -.04, .045, .15, .34, SAND2, { td: 1.05, sx: -.02, c: .012 }).hazard([.555, 1.315, -.2], [.555, 1.315, .12], .03, .045, 6, { rot: [0, 0, .5] });
  g.on(PAR, -.30, 1.32, -.02).hx(-.45, 1.335, -.03, .29, .15, .44, RED, { tw: .72, td: .8, sx: .03, c: .028 }).hx(-.45, 1.40, -.03, .10, .035, .30, PALE, { rot: [0, 0, .16] }).hx(-.575, 1.215, -.03, .05, .17, .36, RED, { td: 1.05, sx: .02, fh: .85, c: .012 }).hx(-.602, 1.215, -.03, .02, .05, .3, PALE);
  if (a > 0) { g.on(PAL, .30, 1.33, -.02).hx(.42, 1.425, -.05, .21, .05, .33, PALE, { tw: .8, td: .85, c: .014 }); g.on(PAR, -.30, 1.32, -.02).hx(-.47, 1.445, -.03, .21, .05, .33, SAND, { tw: .8, td: .85, rot: [0, 0, .14], c: .014 }); }
  if (a > 1) { g.on(PAR, -.30, 1.32, -.02).hx(-.55, 1.33, .185, .15, .19, .05, SAND2, { rot: [-.2, -.35, 0], c: .012 }).hx(-.55, 1.33, -.25, .15, .19, .05, SAND2, { rot: [.2, .35, 0], c: .012 }); }
  if (a > 3) { g.on(PAR, -.30, 1.32, -.02).hx(-.655, 1.25, -.03, .045, .32, .46, SAND, { td: .8, fh: .8, sx: .05, c: .014 }).hazard([-.672, 1.16, -.2], [-.672, 1.16, .14], .03, .05, 6); g.on(PAL, .30, 1.33, -.02).hx(.60, 1.32, -.06, .045, .24, .40, SAND, { td: .8, sx: -.05, c: .014 }); g.on(TOR, 0, TOR_Y, 0); both(s => { for (let i = 0; i < 2; i++) g.hx(s * .285, 1.10, .13 + i * .125, .05, .13, .105, i ? RED : PALE, { rot: [0, -s * .22, 0], c: .012 }); }); }
  // --- autocannon: receiver, armoured cover, ammunition drum, feed, mantlet; sliding barrel with muzzle brake
  const r = .055 + w * .009, mz = muzzleZ(w), dr = .125 + w * .02;
  g.on(GUN, .455, .95, 0).tube([.36, 1.03, -.02], [.46, 1.03, -.02], .08, .08, DARK).hx(.465, .955, -.07, .19, .22, .48, GUNM, { fh: .9, c: .018 }).hx(.475, 1.075, -.05, .20, .05, .36, SAND, { tw: .8, c: .012 }).hx(.572, .96, -.03, .03, .15, .34, SAND, { fh: .8, c: .01 }).hx(.590, .975, -.03, .012, .045, .28, RED);
  g.hx(.46, .95, .19, .165 + w * .006, .165 + w * .006, .11, STEEL, { fw: .82, fh: .82, c: .02 }).tube([.375, 1.0, -.33], [.575 + w * .008, 1.0, -.33], dr, dr, SAND2, { seg: 12 }).tube([.36, 1.0, -.33], [.592 + w * .008, 1.0, -.33], dr * .62, dr * .62, DARK, { seg: 10 }).tube([.455, 1.0, -.33], [.495, 1.0, -.33], dr * 1.06, dr * 1.06, GUNM, { seg: 12 });
  for (let i = 0; i < 4; i++) { const u = i / 3; g.hx(.52, lerp(1.0 + dr, 1.105, u) + .035 * sin(u * PI), lerp(-.30, -.06, u), .075, .035, .066, i & 1 ? HAZ : DARK, { rot: [lerp(-.25, .5, u), 0, 0] }); }
  g.on(BAR, .455, .95, 0).tube([.455, .95, .16], [.455, .95, mz - .08], r, r * .92, GUNM, { seg: 10 }).tube([.455, .95, .22], [.455, .95, .44 + w * .012], r * 1.5, r * 1.38, SAND, { seg: 8 }).tube([.455, .95, .44 + w * .012], [.455, .95, .46 + w * .012], r * 1.42, r * 1.42, HAZ, { seg: 8 }).tube([.455, .95, mz - .13], [.455, .95, mz], r * 1.55, r * 1.65, STEEL, { seg: 8 }).tube([.455, .95, mz - .088], [.455, .95, mz - .062], r * 1.74, r * 1.74, DARK, { seg: 8 }).tube([.455, .95, mz - .042], [.455, .95, mz - .018], r * 1.76, r * 1.76, DARK, { seg: 8 }).tube([.455, .95, mz], [.455, .95, mz + .003], r * 1.0, r * 1.0, 0, { seg: 8, glow: [2.4, .6, .12], ch: gHEAT });
  if (w > 1) g.tube([.455, 1.035, .14], [.455, 1.035, .42], .026, .026, SAND2, { seg: 6 }).hx(.455, 1.0, .41, .05, .09, .03, DARK); if (w > 3) both(s => g.tube([.455 + s * .085, .93, .16], [.455 + s * .085, .93, .5], .02, .02, ROD, { seg: 6 }));
  // --- blade arm (bones hang along -y, local +z = outer / front side)
  g.on(UAR).ico(.092, 1, { color: DARK }).hx(-.01, -.135, .01, .115, .24, .125, SAND2, { tw: 1.1, c: .016 }).tube([-.085, -U1, 0], [.085, -U1, 0], .072, .072, STEEL, { seg: 10 }).tube([-.1, -U1, 0], [.1, -U1, 0], .04, .04, DARK, { seg: 8 });
  g.on(FAR).hx(0, -.16, 0, .09, .30, .09, DARK).hx(-.01, -.17, .035, .165, .26, .13, SAND, { tw: .85, td: .85, c: .022 }).hx(-.01, -.10, .105, .10, .08, .025, RED).hx(0, -.285, 0, .13, .05, .14, GUNM, { c: .012 });
  // --- powered cleaver: +y along the blade, +z = hot edge
  const L = bladeLen(w), W = .094 + w * .015; g.on(BLD).tube([-.065, 0, 0], [.065, 0, 0], .082, .082, STEEL, { seg: 10 }).tube([-.078, 0, 0], [.078, 0, 0], .042, .042, DARK, { seg: 8 }).hx(0, .10, -.005, .10, .16, .15, GUNM, { tw: .8, c: .018 }).hx(0, .185, 0, .085, .035, .185, HAZ, { c: .008 });
  g.slab(0, [[-W * .72, .19], [W * .62, .19], [W, .30], [W, L * .86], [W * .35, L - .03], [-W * .5, L * .90], [-W * .95, L * .62], [-W * .72, .34]], .056, BLADE, { bev: .72 }).slab(0, [[-W * .98, .32], [-W * .62, .32], [-W * .62, L * .60], [-W * 1.1, L * .60]], .078, DARK, { bev: .9 });
  g.slab(0, [[W * .68, .27], [W * 1.12, .33], [W * 1.12, L * .87], [W * .78, L * .91]], .066, 0, { bev: .94, glow: HOT, ch: gEDGE }).slab(0, [[W * 1.12, L * .87], [W * .40, L + .005], [W * .12, L - .03], [W * .74, L * .85]], .066, 0, { bev: .94, glow: HOT, ch: gEDGE });
  // --- legs (thigh and shin hang along -y, +z = front)
  for (const [s, th, sh, ft, to] of [[1, THL, SHL, FTL, TOL], [-1, THR, SHR, FTR, TOE_R]]) {
    g.on(th).hx(0, -.2, 0, .10, .38, .10, DARK).hx(s * .014, -.165, .03, .195, .29, .205, SAND, { tw: .95, td: .82, c: .028 }).hx(s * .014, -.12, .134, .125, .13, .03, s > 0 ? RED : SAND2, { c: .01 }).tube([-.095, -L1, 0], [.095, -L1, 0], .078, .078, GUNM, { seg: 10 }).tube([-.112, -L1, 0], [.112, -L1, 0], .05, .05, PALE, { seg: 8 });
    g.on(sh).hx(0, -.24, 0, .085, .42, .085, DARK).hx(0, -.225, .05, .165, .33, .095, SAND, { tw: 1.2, sz: .01, c: .02 }).hx(0, -.15, -.05, .125, .17, .06, SAND2, { tw: .95, c: .014 }).tube([-.075, -L2, 0], [.075, -L2, 0], .058, .058, STEEL, { seg: 8 });
    g.on(s > 0 ? PN2 : sh); if (s < 0) g.hx(s * .085, -.2, .01, .03, .2, .13, SAND2, { c: .01 }); else g.hx(.085, 0, .01, .03, .2, .13, SAND2, { c: .01 });
    g.on(ft).hx(0, -.058, .02, .165, .11, .22, SAND, { td: .7, tw: .75, c: .02 }).hx(0, -.098, -.125, .125, .062, .14, GUNM, { td: .6, tw: .8 }).hx(0, -.105, .03, .19, .05, .22, GUNM);
    g.on(to).tube([-.115, .0, 0], [.115, .0, 0], .038, .038, STEEL, { seg: 8 }); for (const k of [-1, 1]) g.hx(k * .078, .0, .085, .118, .084, .18, SAND, { fh: .6, fw: .82, tw: .82, rot: [0, k * .30, 0], c: .014 }).hx(k * .108, -.018, .192, .078, .048, .06, GUNM, { fh: .5, rot: [0, k * .30, 0] });
    if (a > 1) { g.on(th).hx(s * .115, -.16, .03, .035, .25, .2, SAND2, { tw: .85, td: .8, c: .012 }).hx(s * .012, -.10, .155, .13, .17, .03, SAND, { c: .01 }); g.on(sh).hx(0, -.16, .105, .13, .17, .035, PALE, { tw: 1.1, c: .01 }); }
    if (a > 2) g.on(th).hx(s * .137, -.12, .03, .02, .08, .16, RED); if (a > 3) { g.on(sh).hx(0, -.075, .095, .17, .09, .06, SAND2, { c: .014 }); g.on(ft).hx(0, -.03, .085, .15, .05, .09, PALE, { rot: [.3, 0, 0], c: .01 }); }
  }
  // --- pistons (sleeve hangs from A, rod from B)
  PISTON.forEach((p, i) => { for (const x of p.dx) g.on(PIS + i * 2).tube([x, .02, 0], [x, -p.ls, 0], p.r, p.r, STEEL, { seg: 7 }).tube([x, -p.ls + .025, 0], [x, -p.ls, 0], p.r * 1.25, p.r * 1.25, DARK, { seg: 7 }).on(PIS + i * 2 + 1).tube([x, .01, 0], [x, -p.lr, 0], p.r * .56, p.r * .56, ROD, { seg: 6 }).tube([x - .02, 0, 0], [x + .02, 0, 0], p.r * 1.1, p.r * 1.1, DARK, { seg: 6 }); });
  // --- repair arm and thruster flames
  g.on(WA).hx(0, -.12, 0, .045, .26, .045, HAZ, { c: .008 }).tube([-.035, -.24, 0], [.035, -.24, 0], .03, .03, DARK, { seg: 7 }); g.on(WB).hx(0, -.10, 0, .034, .2, .034, STEEL).tube([0, -.19, 0], [0, -.255, 0], .02, .012, DARK, { seg: 6 }).ico(.022, 0, { pos: [0, -.265, 0], glow: [2.2, 2.6, 3], ch: gWELD });
  both(s => g.on(FLM).add(new THREE.ConeGeometry(.055, 1, 7, 1, true).translate(0, .5, 0).rotateX(-PI / 2), { pos: [s * .147, 0, 0], glow: [1.7, .42, .06], ch: gTHR }));
  return g.build();
}
// attachment points in bone space; ls / lr = sleeve and rod length, dx = parallel cylinders
const PISTON = [];
for (const [s, th, sh, ft] of [[1, THL, SHL, FTL], [-1, THR, SHR, FTR]]) PISTON.push(
  { A: PEL, a: [s * .20, .05, -.13], B: th, b: [s * .0, -.31, -.085], ls: .17, lr: .20, r: .027, dx: [0] },
  { A: th, a: [0, -.20, .105], B: sh, b: [0, -.20, .095], ls: .17, lr: .22, r: .025, dx: [-.045, .045] },
  { A: sh, a: [0, -.19, -.075], B: ft, b: [0, -.045, -.12], ls: .17, lr: .18, r: .024, dx: [0] });
PISTON.push({ A: UAR, a: [0, -.05, .075], B: FAR, b: [0, -.09, .07], ls: .15, lr: .16, r: .022, dx: [0] });

// ------------------------------------------------------------ pose channels
// chassis offset x,y,z (leg frame), pitch, roll | torso extra yaw, pitch, roll | gun pitch, yaw | wrist yaw, pitch, reach from the shoulder | blade yaw, pitch, edge roll, heat | foot offsets | thruster, open flaps, repair arm
const [OX, OY, OZ, PT, RL, TW, TP, TR, GP, GY, WY, WP, WR, BW, BP, BE, HE, LX, LZ, RX, RZ, TH, OP, WE] = seq(24), NC = 24;
// blade combo, keyed over p (strike .25-.5). 1: right to left, falling. 2: back, rising. 3: the turret ring spins once around with the blade thrown out
const COMBO = [null,
  [[TW, [.1, -.7, .25, -.8, .49, .6, .64, .75]], [WY, [.1, -1.2, .25, -1.35, .49, .2, .64, .35]], [WP, [.1, .4, .25, .5, .49, -.32, .64, -.4]], [WR, [.1, .46, .25, .45, .38, .575, .64, .56]], [BW, [.1, -1.5, .25, -1.65, .49, .8, .64, 1.1]], [BP, [.1, .55, .25, .7, .42, -.12, .64, -.3]], [BE, [0, .3]], [HE, [0, .6, .22, 1, .56, 1, .8, .55]],
    [OY, [.12, -.06, .25, -.03, .44, -.12, .64, -.10]], [OZ, [.12, -.10, .25, -.08, .46, .15, .64, .13]], [OX, [.12, -.05, .46, .05]], [PT, [.12, -.11, .25, -.10, .46, .19, .64, .14]], [RL, [.12, .11, .25, .12, .46, -.11, .64, -.08]], [RZ, [0, .27]], [LZ, [0, -.17]], [RX, [0, -.03]], [LX, [0, .06]], [GP, [0, -.05, .45, .12]]],
  [[TW, [.1, .65, .25, .75, .49, -.6, .66, -.8]], [WY, [.1, .3, .25, .36, .49, -.85, .66, -1.15]], [WP, [.1, -.22, .25, -.2, .49, .08, .66, .3]], [WR, [.1, .54, .25, .54, .36, .58, .66, .54]], [BW, [.1, 1.2, .25, 1.35, .49, -1.05, .66, -1.45]], [BP, [.1, -.15, .25, -.12, .40, .0, .66, .4]], [BE, [0, 2.85]], [HE, [0, .7, .22, 1, .56, 1, .8, .55]],
    [OY, [.12, -.10, .25, -.08, .44, -.07, .66, -.04]], [OZ, [.12, -.06, .25, -.05, .46, .15, .66, .11]], [OX, [.12, .05, .46, -.05]], [PT, [.12, .03, .25, .02, .46, .13, .66, .04]], [RL, [.12, -.10, .25, -.11, .46, .12, .66, .10]], [LZ, [0, .27]], [RZ, [0, -.17]], [RX, [0, -.06]], [LX, [0, .03]], [GP, [0, .1, .45, -.05]]],
  [[TW, [.12, -.85, .25, -1.0, .40, 2.3, .56, 5.0, .8, TAU]], [WY, [.12, -1.0, .25, -1.1, .40, -.9, .6, -1.1, .8, -.7]], [WP, [.12, .75, .25, .95, .38, -.08, .6, -.3]], [WR, [.12, .5, .25, .5, .36, .58, .6, .56]], [BW, [.12, -1.4, .25, -1.6, .41, -.75, .56, -1.2, .8, -1.1]], [BP, [.12, .85, .25, 1.0, .37, .0, .56, -.14]], [BE, [.12, 1.1, .25, .9, .36, .25]], [HE, [0, .8, .2, 1.35, .6, 1.35, .85, .6]],
    [OY, [.12, -.14, .25, -.05, .40, -.15, .7, -.12]], [OZ, [.12, -.10, .25, -.04, .40, .22, .55, .18, .7, .08]], [PT, [.12, -.13, .25, -.14, .40, .20, .55, .08, .7, .1]], [RL, [.12, .13, .25, .12, .40, -.13, .6, .05]], [RZ, [0, .24]], [LZ, [0, -.15]], [RX, [0, -.10]], [LX, [0, .10]], [GP, [0, .1]], [TH, [.2, 0, .28, 1, .48, .6, .62, 0]], [OP, [.2, 0, .3, .7, .7, .5, .9, 0]]]];
const BLEND = { move: .26, attack: .1, dash: .1, pulse: .12, repair: .2, use: .2, hurt: .07, dead: .16 };

// ------------------------------------------------------------ rig maths
const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), v7 = new V3(), vE = new V3(), vA = new V3(), vB = new V3(), vP = new V3(), vD = new V3();
const eu = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), qT = new THREE.Quaternion(), m0 = new M4(), one = new V3(1, 1, 1), sc = new V3();
/** bone matrix from origin, unit y axis and a hint for z */
function basis(M, o, y, zh) {
  v5.crossVectors(y, zh); if (v5.lengthSq() < 1e-9) v5.set(1, 0, 0).addScaledVector(y, -y.x); v5.normalize(); v6.crossVectors(v5, y);
  M.set(v5.x, y.x, v6.x, o.x, v5.y, y.y, v6.y, o.y, v5.z, y.z, v6.z, o.z, 0, 0, 0, 1);
}
/** two-bone IK from A to T, joint toward `pole`; local +z of both bones faces the pole (zs 1) or away from it (zs -1). End point in vE */
function ik(Mu, Ml, A, T, l1, l2, pole, zs) {
  v1.subVectors(T, A); let len = v1.length(); if (len < 1e-4) { v1.set(0, -1, 0); len = 1e-4; } v1.multiplyScalar(1 / len); len = clamp(len, abs(l1 - l2) + .03, (l1 + l2) * .997);
  v2.copy(pole).addScaledVector(v1, -pole.dot(v1)); if (v2.lengthSq() < 1e-6) v2.set(0, 0, -1).addScaledVector(v1, v1.z); v2.normalize();
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c); v3.copy(A).addScaledVector(v1, l1 * c).addScaledVector(v2, l1 * s); vE.copy(A).addScaledVector(v1, len); v7.copy(v2).multiplyScalar(zs);
  v4.subVectors(A, v3).normalize(); basis(Mu, A, v4, v7); v4.subVectors(v3, vE).normalize(); basis(Ml, v3, v4, v7);
}
/** M = parent * T(x,y,z) * R(rx,ry,rz) * scale */
function child(M, P, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { m0.compose(v5.set(x, y, z), q0.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), sc.set(sx, sy, sz)); M.multiplyMatrices(P, m0); }
const sph = (o, yaw, pitch, r = 1) => o.set(sin(yaw) * cos(pitch) * r, sin(pitch) * r, cos(yaw) * cos(pitch) * r);
class Spring { constructor(k, c) { this.k = k; this.c = c; this.x = this.v = this.t = 0; } step(h) { this.v += ((this.t - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } reset() { this.x = this.v = this.t = 0; } }

export function createMech(scene) {
  const U = { flash: { value: 0 }, dmg: { value: 0 }, glow: { value: new Float32Array(8) } }, G = U.glow.value, mat = mechMaterial(U), cache = new Map();
  const bones = seq(NB).map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), M = bones.map(b => b.matrixWorld), skel = new THREE.Skeleton(bones, bones.map(() => new M4()));
  let upg = -1; const geoFor = (a, w, l) => { const k = a * 25 + w * 5 + l; if (!cache.has(k)) { if (cache.size > 7) { const o = cache.keys().next().value; cache.get(o).dispose(); cache.delete(o); } cache.set(k, buildMech(a, w, l)); } return cache.get(k); };
  const mesh = new THREE.SkinnedMesh(geoFor(0, 0, 0), mat); mesh.bindMode = 'detached'; mesh.bind(skel, new M4()); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new V3(0, .9, 0), 2.1); mesh.visible = false; scene.add(mesh); const hull = addOutline(mesh, .034);
  const out = { lampL: new V3(), lampR: new V3(), muzzle: new V3(), bladeBase: new V3(), bladeTip: new V3(), chest: new V3(), vent: new V3(), tilt: 0, roll: 0, yaw: 0 };

  const cur = new Float32Array(NC), from = new Float32Array(NC), T = new Float32Array(NC);
  const mkFoot = s => ({ s, x: 0, z: 0, y: 0, yaw: 0, pit: 0, sw: false, gm: false, wrap: false, u: 0, phs: 0, dur: .2, rest: 0, x0: 0, z0: 0, y0: 0, w0: 0, p0: 0, tx: 0, tz: 0, lift: .1, hx: 0, hz: 0, w1: 0, air: false }), feet = [mkFoot(1), mkFoot(-1)];
  const S = { dip: new Spring(420, 23), lx: new Spring(150, 15), lz: new Spring(150, 15), ox: new Spring(170, 17), oz: new Spring(170, 17), tw: new Spring(210, 17), gy: new Spring(260, 20), gp: new Spring(240, 18), ant: new Spring(190, 5), anz: new Spring(190, 5), pl: new Spring(420, 15), pr: new Spring(420, 15), sk: new Spring(160, 9), arm: new Spring(130, 13) }, springs = Object.values(S);
  const s = { age: 0, face: 0, aimW: 0, vx: 0, vz: 0, ax: 0, az: 0, dx: 0, dz: 1, w: 0, walk: false, ready: 0, readyT: 0, st: '', lt: 0, bt: 1, bd: .1, ph: 0, spd: 0, heat: 0, rec: 0, dmg: 0, pn1: 1, pn2: 1, th: 0, dead: 0, fell: false, px: 0, pz: 0, combo: 0, sway: 0, fire: 0, yaw: 0, pit: 0, dt: 0, lr: 0, lf: 0 };
  let fresh = true, lastP = null, lastL = null, run = -1;

  function reset(p) {
    fresh = true; for (const q of springs) q.reset(); s.st = ''; s.lt = 0; s.vx = s.vz = s.ax = s.az = s.w = s.spd = s.heat = s.th = s.ready = s.readyT = 0; s.walk = false; s.fell = false; s.dead = 0; s.pn1 = s.pn2 = 1; s.face = p.face; s.dx = sin(p.face); s.dz = cos(p.face); s.px = p.x; s.pz = p.z;
    for (const f of feet) { f.sw = f.gm = false; f.u = f.y = f.pit = f.rest = 0; f.yaw = p.face; f.x = p.x + cos(p.face) * f.s * STANCE; f.z = p.z - sin(p.face) * f.s * STANCE; }
  }
  const ground = (sim, z) => sim.phase === 'evac' && sim.ship ? clamp((sim.ship.z + 2.6 - z) / 1.4, 0, 1) * .5 : 0;

  // ---------------------------------------------------------- target pose of the current state, written into T
  function pose(p, sim, dt) {
    const st = p.state, t = s.age, q = clamp(p.dur > 0 ? p.t / p.dur : p.p, 0, 1), w = s.w, r = s.ready, c1 = sin(s.ph * TAU), calm = (1 - r) * (1 - w), hurtB = p.hp / p.maxHp < .3 ? 1 : 0;
    T.fill(0);
    T[OY] = -.045 * w - .02 * r + .007 * sin(t * 1.9) * (1 - w); T[PT] = .03 * r + hurtB * .03; T[RL] = -.035 * hurtB; T[TW] = calm * .16 * servo(t, 1.9, 3) * (sim.target ? 0 : 1); T[TP] = calm * .025 * servo(t, 2.3, 8); T[GP] = .02 * servo(t, 1.7, 15) * (1 - w) + .08 * calm; T[GY] = calm * .05 * servo(t, 1.3, 21);
    T[WY] = lerp(-.28, -.5, r); T[WP] = lerp(-.80, -.55, r) + .05 * c1 * w + .012 * sin(t * 1.9 + 1); T[WR] = lerp(.42, .47, r); T[BW] = lerp(-2.6, -.62, r) + calm * .04 * servo(t, 2.1, 30); T[BP] = lerp(.12, -.16, r) + .06 * c1 * w; T[BE] = lerp(1.95, 1.15, r); T[HE] = .30 + .25 * r;
    T[TH] = .07 * w;
    switch (st) {
      case 'attack': {
        const C = COMBO[p.combo] || COMBO[1], ret = smooth(p.combo === 3 ? .78 : .72, 1.08, q); if (p.combo === 3) T[TW] = TAU;
        for (let i = 0; i < C.length; i++) { const c = C[i][0]; T[c] = lerp(kf(q, C[i][1]), T[c], c === TW && p.combo === 3 ? 0 : ret); } break;
      }
      case 'dash': {
        const vl = hypot(p.vx, p.vz) || 1, sf = sin(s.face), cf = cos(s.face), dx = (p.vx * cf - p.vz * sf) / vl, dz = (p.vx * sf + p.vz * cf) / vl, b = smooth(.58, .95, q), k = lerp(.52, -.24, b), g = smooth(0, .12, q);
        T[OY] = lerp(-.25, -.13, b); T[PT] = dz * k * g; T[RL] = -dx * k * .8 * g; T[TH] = lerp(1, .15, b); T[OP] = .8 * (1 - b); T[WY] = -.9; T[WP] = -.65; T[WR] = .44; T[BW] = -2.75; T[BP] = .22; T[BE] = 1.7; T[TP] = -.08 * (1 - b); T[GP] = .08;
        const lead = lerp(-.12, .22, b); T[LX] = .05 + dx * lead; T[RX] = -.05 + dx * lead; T[LZ] = dz * lead + .10 * (1 - b); T[RZ] = dz * lead - .12 * (1 - b); break;
      }
      case 'pulse': {
        const a = smooth(0, .26, q) * (1 - smooth(.30, .38, q)), b = smooth(.30, .36, q) * (1 - smooth(.7, 1.05, q)); T[OY] -= .09 * a + .06 * b; T[PT] += .12 * a - .13 * b; T[TP] = .06 * a - .08 * b; T[OP] = max(a, b); T[OZ] = .03 * a - .07 * b;
        T[WY] = lerp(T[WY], -1.15, max(a, b)); T[WP] = lerp(T[WP], -.35, max(a, b)); T[BW] = lerp(T[BW], -2.0, max(a, b)); T[GY] = .18 * b; T[LX] = .06; T[RX] = -.06; T[RZ] = -.08; T[LZ] = .05; break;
      }
      case 'repair': { const a = smooth(0, .2, q) * (1 - smooth(.85, 1.05, q)); T[OY] -= .06 * a; T[WE] = a; T[OP] = a; T[TP] = .05 * a; T[TR] = -.05 * a; T[TW] = .10 * a; T[GP] = .28 * a; T[GY] = .15 * a; break; }
      case 'use': {
        const a = smooth(0, .4, q) * (1 - smooth(.8, 1.05, q)); T[OY] -= .10 * a; T[OZ] = .10 * a; T[PT] += .20 * a; T[TP] = .06 * a; T[WY] = lerp(T[WY], .08, a); T[WP] = lerp(T[WP], -.38, a) + .06 * a * sin(q * 26); T[WR] = lerp(T[WR], .57, a); T[BW] = lerp(T[BW], -2.95, a); T[BP] = lerp(T[BP], .25, a); T[LZ] = .14 * a; T[RZ] = -.10 * a; T[GP] = -.12 * a; break;
      }
      case 'hurt': { const a = 1 - smooth(.35, 1.05, q); T[OY] -= .09 * a; T[WY] = lerp(T[WY], -1.2, a); T[WP] = lerp(T[WP], -.25, a); T[GP] = .22 * a; T[GY] = .2 * a; break; }
      case 'dead': {
        const d = p.t, a = smooth(.10, .5, d), b = clamp((d - .72) / .42, 0, 1) ** 2, side = 1; s.dead = b;
        T[OY] = -.17 * a - .33 * b; T[OX] = -.05 * a - .10 * b; T[OZ] = -.03 * a + .04 * b; T[PT] = -.10 * a * (1 - b) + .36 * b; T[RL] = .10 * a + .30 * b; T[TW] = .15 * a + .45 * b; T[TP] = .08 * a + .12 * b; T[TR] = .10 * b; T[GP] = .15 * a + .45 * b; T[GY] = .12 * a + .35 * b;
        T[WY] = lerp(-.5, -1.0, b); T[WP] = lerp(-.8, -.45, b); T[WR] = lerp(.45, .55, b); T[BW] = lerp(-.9, -1.35, a); T[BP] = lerp(-.25, -.6, a); T[BE] = lerp(1.4, .2, b); T[HE] = .3 * (1 - smooth(.2, 1.3, d)); T[OP] = .8 * b; T[TH] = 0; T[LX] = .08 * a; T[RX] = -.08 * a; T[LZ] = .14 * a; T[RZ] = -.10 * a;
        if (b >= 1 && !s.fell) { s.fell = true; S.dip.v -= .55; S.lx.v += .5 * sin(s.face); S.lz.v += .5 * cos(s.face); S.pl.v -= 5; S.pr.v += 5; } break;
      }
    }
    if (st !== 'dead') { s.dead = 0; s.fell = false; }
    const isNew = st !== s.st || p.t < s.lt - .02 || (st === 'attack' && p.combo !== s.combo); s.lt = p.t;
    if (fresh) { cur.set(T); from.set(T); s.bt = 1; s.st = st; s.combo = p.combo; return false; }
    if (isNew) { from.set(cur); from[TW] = angDiff(0, cur[TW]); s.bt = 0; s.bd = BLEND[st] || .2; s.st = st; s.combo = p.combo; }
    s.bt += dt; const u = clamp(s.bt / s.bd, 0, 1), k = u * u * (3 - 2 * u); for (let i = 0; i < NC; i++) cur[i] = from[i] + (T[i] - from[i]) * k; return isNew;
  }

  // ---------------------------------------------------------- footwork in world space: a planted foot never moves
  function lift(f, dur, h, gm, phs = 0) { f.sw = true; f.gm = gm; f.wrap = false; f.u = 0; f.phs = phs; f.dur = dur; f.lift = h; f.x0 = f.tx = f.x; f.z0 = f.tz = f.z; f.y0 = f.y; f.w0 = f.yaw; f.p0 = f.pit; }
  function land(f) { f.sw = false; f.y = 0; f.rest = 0; f.x = f.tx; f.z = f.tz; f.yaw = f.w1; const k = f.gm ? .75 + .28 * min(s.spd, 4) : .7; S.dip.v -= k; S.pl.v += k * 5 * (f.s > 0 ? 1.3 : .8); S.pr.v -= k * 5 * (f.s < 0 ? 1.3 : .8); S.anz.v += k * 1.6; S.ant.v -= f.s * k * 1.1; S.sk.v -= k * 2.5; S.arm.v -= k * .9; }
  function footwork(p, dt, isNew) {
    const sf = sin(s.face), cf = cos(s.face), st = p.state, air = st === 'dash', L = feet[0], R = feet[1], sp = p.spd;
    s.walk = !air && st !== 'attack' && st !== 'dead' && st !== 'hurt' && (s.walk ? sp > .7 : sp > .9); s.w = damp(s.w, s.walk ? 1 : 0, s.walk ? 13 : 8, dt); s.ph = frac(p.gait / CYC);
    if (isNew && st === 'attack') { const f = p.combo === 2 ? L : R, o = p.combo === 2 ? R : L; if (!f.sw) lift(f, .14, .085, false); else { f.gm = false; f.dur = .12; } if (o.sw) { o.gm = false; o.dur = .09; } }
    for (let i = 0; i < 2; i++) {
      const f = feet[i], o = feet[1 - i], ph = frac(s.ph + i * .5), wd = lerp(STANCE, .22, s.w) * f.s, ex = wd + cur[i ? RX : LX], ez = cur[i ? RZ : LZ]; f.hx = p.x + cf * ex + sf * ez; f.hz = p.z - sf * ex + cf * ez; f.rest += dt; f.w1 = s.face + f.s * .09;
      if (air) {
        // skating: the feet are carried along just above the ground
        const k = 1 - Math.exp(-20 * dt); f.x += p.x - s.px; f.z += p.z - s.pz; f.x += (f.hx - f.x) * k; f.z += (f.hz - f.z) * k; f.y += (.055 - f.y) * k; f.pit += ((f.s > 0 ? .12 : .3) - f.pit) * k; f.yaw += angDiff(f.yaw, f.w1) * k; f.sw = f.air = true; f.u = .5; f.gm = false; continue;
      }
      if (f.air) { f.air = false; lift(f, f.s > 0 ? .15 : .21, .03, false); f.u = .35; }
      if (s.walk) {
        if (!f.sw && ph > DUTY && (!o.sw || o.u > .93)) lift(f, .3, .115 + .02 * min(sp, 3.6), true, ph);
        if (f.sw && !f.gm && ph > DUTY && f.u < .9) { f.gm = true; f.wrap = false; f.phs = (ph - f.u) / (1 - f.u); }
      } else if (f.sw && f.gm) { f.gm = false; f.dur = .24; }
      if (!f.sw && st !== 'dead') { const d = hypot(f.x - p.x - cf * HIP_X * f.s, f.z - p.z + sf * HIP_X * f.s); if (d > .60 && !o.sw || d > .70) lift(f, .15, .09, s.walk && ph > DUTY, ph); }
      if (f.sw) {
        let k = 0;
        if (f.gm) { if (ph < DUTY) f.wrap = true; const tu = f.wrap ? 1 : (ph - f.phs) / (1 - f.phs); f.u = max(f.u, min(tu, f.u + dt / .1)); const rem = f.wrap ? 0 : (1 - ph) * CYC, a = rem + DUTY * STEP; v1.set(p.x + cf * wd + s.dx * a, 0, p.z - sf * wd + s.dz * a); k = 26; }
        else { f.u = min(1, f.u + dt / f.dur); const a = (1 - f.u) * f.dur, b = s.walk ? clamp((DUTY * .5 - ph) * CYC, -.1, .42) : 0; v1.set(f.hx + s.vx * a + s.dx * b, 0, f.hz + s.vz * a + s.dz * b); k = 30; }
        const e = f.u <= .02 ? 1 : 1 - Math.exp(-k * dt); f.tx += (v1.x - f.tx) * e; f.tz += (v1.z - f.tz) * e;
        const u = f.u, h = min(1, u * 1.06), g = h * h * (3 - 2 * h), rise = u < .42 ? sin(u / .42 * PI / 2) : 1 - ((u - .42) / .58) ** 2.3;
        f.x = lerp(f.x0, f.tx, g); f.z = lerp(f.z0, f.tz, g); f.y = f.y0 * (1 - u) * (1 - u) + f.lift * rise; f.yaw = f.w0 + angDiff(f.w0, f.w1) * smooth(.1, .9, u);
        f.pit = u < .4 ? lerp(f.p0, .52, smooth(0, .4, u)) : lerp(.52, -.10, smooth(.4, .86, u)) + .10 * smooth(.88, 1, u); if (f.u >= 1) { land(f); f.pit = 0; }
      } else {
        const al = (p.x - f.x) * sin(f.yaw) + (p.z - f.z) * cos(f.yaw), want = .62 * smooth(.20, .52, al) - .16 * smooth(.25, .55, -al); f.pit = damp(f.pit, want, 30, dt);
        if (!s.walk && !o.sw && st !== 'dead') {
          const er = hypot(f.hx - f.x, f.hz - f.z), eo = hypot(o.hx - o.x, o.hz - o.z), tw = abs(angDiff(f.yaw, f.w1)), lim = st === 'attack' ? .20 : st === 'hurt' ? .22 : .10;
          if ((er > lim && er >= eo || tw > .45) && f.rest > .05) lift(f, st === 'attack' ? .15 : er > .4 ? .19 : .25, er > .2 ? .085 : .05, false);
        }
      }
    }
  }

  // ---------------------------------------------------------- solve all bones
  const A = [new V3(), new V3()];
  function ankle(f, gy, o) { const c = cos(f.pit), n = sin(f.pit), b = f.pit > 0 ? BALL : -HEEL, az = b + ANK * n - b * c; return o.set(f.x + sin(f.yaw) * az, gy + f.y + ANK * c + b * n, f.z + cos(f.yaw) * az); }
  function solve(p, sim) {
    const sf = sin(s.face), cf = cos(s.face), c1 = sin(s.ph * TAU), c2 = cos(s.ph * TAU), w = s.w, alive = 1 - smooth(0, .5, p.state === 'dead' ? p.t : 0), gy = ground(sim, p.z);
    // chassis: leg frame offsets + weight shift onto the standing foot + springs
    const sway = .042 * c1 * w + (feet[0].sw && !s.walk ? -.03 : feet[1].sw && !s.walk ? .03 : 0) * alive, ox = cur[OX] + sway, oz = cur[OZ]; s.sway = damp(s.sway, sway, 16, s.dt); const bx = ox - sway + s.sway;
    const px = p.x + cf * bx + sf * oz + S.ox.x, pz = p.z - sf * bx + cf * oz + S.oz.x; let py = gy + HIP_Y + cur[OY] + clamp(S.dip.x, -.13, .05);
    const lp = S.lx.x * sf + S.lz.x * cf, lr = -(S.lx.x * cf - S.lz.x * sf), pit = cur[PT] + lp, rol = cur[RL] + lr + .035 * c1 * w; s.pit = pit;
    qT.setFromEuler(eu.set(0, s.face, 0)).multiply(q0.setFromEuler(eu.set(pit * .7, -.12 * c2 * w, rol + .02 * c1 * w, 'YXZ')));
    // legs may not be stretched: the chassis sinks instead
    for (let i = 0; i < 2; i++) { const f = feet[i]; ankle(f, ground(sim, f.z), A[i]); vA.set(f.s * HIP_X, 0, 0).applyQuaternion(qT); const h = hypot(px + vA.x - A[i].x, pz + vA.z - A[i].z), R = (L1 + L2) * .985, v = h < R ? Math.sqrt(R * R - h * h) : 0; if (!f.sw) py = min(py, max(A[i].y + v - vA.y, gy + .42)); }
    M[PEL].compose(v5.set(px, py, pz), qT, one);
    // torso on the turret ring: world yaw = aim, chassis tilt inherited, half of the gait roll countered
    s.fire = damp(s.fire, p.state !== 'attack' && p.state !== 'dead' && (p.burst > 0 || p.recoil > .05) ? 1 : 0, p.burst > 0 ? 60 : 8, s.dt); const yaw = p.aim + (s.fire > .01 ? angDiff(0, cur[TW]) * (1 - s.fire) : cur[TW]) + S.tw.x + .035 * c2 * w; q0.setFromEuler(eu.set(0, s.face, 0)); qT.copy(q0).multiply(q1.setFromEuler(eu.set(pit, 0, rol - .05 * c1 * w, 'YXZ'))).multiply(q0.invert()).multiply(q1.setFromEuler(eu.set(cur[TP], yaw, cur[TR], 'YXZ')));
    vA.set(0, TOR_Y - HIP_Y, 0).applyMatrix4(M[PEL]); M[TOR].compose(vA, qT, one); s.yaw = yaw;
    // cannon: hangs on its trunnion, keeps the bore level at firing height
    vA.copy(GUN_AT); vA.z -= .035 * s.rec; vA.applyMatrix4(M[TOR]); vA.y += clamp(gy + GUN_H - vA.y, -.09, .09) * .8 * alive;
    const ga = yaw + cur[GY] * (1 - s.fire) + clamp(S.gy.x, -.14, .14), gp = cur[GP] + S.gp.x + (1 - alive) * (pit + cur[TP]); sph(vD, ga, -gp); if (s.fire > .01) { vD.y = lerp(vD.y, clamp((gy + GUN_H - vA.y) / .7, -.5, .75), s.fire); vD.normalize(); } if (vA.y + vD.y * .72 < gy + .07) { vD.y = (gy + .07 - vA.y) / .72; vD.normalize(); }
    vB.set(0, 1, 0).transformDirection(M[TOR]); v1.crossVectors(vB, vD).normalize(); v2.crossVectors(vD, v1); M[GUN].makeBasis(v1, v2, vD).setPosition(vA); child(M[BAR], M[GUN], 0, 0, -.14 * s.rec);
    // blade arm
    vA.copy(SH).applyMatrix4(M[TOR]); sph(vB, cur[WY], cur[WP] + S.arm.x * .4, cur[WR]).add(SH).applyMatrix4(M[TOR]); vB.y = max(vB.y, gy + .13); vP.set(-.38, -.72, -.5).transformDirection(M[TOR]); ik(M[UAR], M[FAR], vA, vB, U1, U2, vP, -1); vB.copy(vE);
    const by = cur[BW], bp = cur[BP] + S.arm.x, L = bladeLen(p.upg.weapon), ce = cos(cur[BE]), se = sin(cur[BE]); sph(vD, by, bp).transformDirection(M[TOR]); vP.set(ce * cos(by) + se * sin(by) * sin(bp), -se * cos(bp), -ce * sin(by) + se * cos(by) * sin(bp)).transformDirection(M[TOR]);
    if (vB.y + vD.y * L < gy + .07) { vD.y = max(-.95, (gy + .07 - vB.y) / L); const h = Math.sqrt((1 - vD.y * vD.y) / max(1e-4, vD.x * vD.x + vD.z * vD.z)); vD.x *= h; vD.z *= h; } basis(M[BLD], vB, vD, vP);
    // legs
    for (let i = 0; i < 2; i++) {
      const f = feet[i], th = i ? THR : THL, ft = i ? FTR : FTL; vA.set(f.s * HIP_X, 0, 0).applyMatrix4(M[PEL]); vP.set(f.s * .16, .1, -1).transformDirection(M[PEL]); vP.x -= sin(f.yaw) * .4; vP.z -= cos(f.yaw) * .4; vP.normalize(); ik(M[th], M[th + 1], vA, A[i], L1, L2, vP, -1);
      const c = cos(f.pit), n = sin(f.pit), sy = sin(f.yaw), cy = cos(f.yaw); v4.set(sy * n, c, cy * n); v7.set(sy * c, -n, cy * c); basis(M[ft], vE, v4, v7); child(M[ft + 1], M[ft], 0, .04 - ANK, BALL, f.sw ? lerp(-f.pit, .25, .55) : -max(0, f.pit));
    }
    for (let i = 0; i < NP; i++) { const q = PISTON[i]; vA.fromArray(q.a).applyMatrix4(M[q.A]); vB.fromArray(q.b).applyMatrix4(M[q.B]); v4.subVectors(vA, vB).normalize(); v7.setFromMatrixColumn(M[q.A], 2); basis(M[PIS + i * 2], vA, v4, v7); v4.negate(); basis(M[PIS + i * 2 + 1], vB, v4, v7); }
    // plates, antenna, flap, repair arm, breakaway panels, flames
    const TM = M[TOR]; child(M[PAL], TM, .30, 1.33 - TOR_Y + S.pl.x * .012, -.02 - .02 * s.rec, 0, 0, clamp(S.pl.x * .06, -.2, .2), 1 + .045 * p.upg.armor); child(M[PAR], TM, -.30, 1.32 - TOR_Y - S.pr.x * .012, -.02, 0, 0, clamp(S.pr.x * .06, -.2, .2) - .25 * smooth(.2, .9, cur[WP]), 1 + .045 * p.upg.armor);
    child(M[ANT], TM, -.13, 1.40 - TOR_Y, -.29, clamp(S.anz.x, -.7, .7) - .10, 0, clamp(S.ant.x, -.7, .7) + .05); child(M[FLP], TM, 0, 1.38 - TOR_Y, -.30, cur[OP] * 1.15); child(M[SKT], M[PEL], 0, .80 - HIP_Y, .15, clamp(S.sk.x * .25 - pit * .6, -.5, .12)); child(M[PN1], TM, -.24, 1.05 - TOR_Y, .22, 0, 0, 0, max(.001, s.pn1)); child(M[PN2], M[SHL], 0, -.2, 0, 0, 0, 0, max(.001, s.pn2));
    const we = cur[WE], q = p.t; vA.set(.265, 1.38 - TOR_Y, -.36).applyMatrix4(TM); vB.set(lerp(.275, .27 + .05 * sin(q * 17), we), lerp(1.27, 1.45 + .02 * sin(q * 23), we) - TOR_Y, lerp(-.36, .02 + .05 * cos(q * 11), we)).applyMatrix4(TM); vP.set(.25 * we, lerp(-1, 1, we), -.4).transformDirection(TM); ik(M[WA], M[WB], vA, vB, .24, .265, vP, -1);
    child(M[FLM], TM, 0, .953 - TOR_Y, -.584, -.55, 0, 0, max(.001, min(1, s.th * 1.3)), max(.001, min(1, s.th * 1.3)), max(.001, .46 * s.th * (.85 + .15 * sin(s.age * 61))));
  }

  function outputs(p, dt) {
    const TM = M[TOR], tw = angDiff(0, cur[TW]), over = tw - clamp(tw, -.6, .6); // the lamps stay in front while the torso spins: the light rig follows the aim
    const lens = (o, l) => { o.fromArray(l); o.y -= TOR_Y; if (abs(over) > .01) o.applyAxisAngle(_up, -over); return o.applyMatrix4(TM); };
    lens(out.lampL, LENS[0]); lens(out.lampR, LENS[1]); out.muzzle.set(0, 0, muzzleZ(p.upg.weapon) - .03 * s.rec).applyMatrix4(M[GUN]); out.bladeBase.set(0, .24, .05).applyMatrix4(M[BLD]); out.bladeTip.set(0, bladeLen(p.upg.weapon), .03).applyMatrix4(M[BLD]); out.chest.set(0, 1.14 - TOR_Y, .05).applyMatrix4(TM); out.vent.set(0, 1.54 - TOR_Y, -.46).applyMatrix4(TM);
    const e = TM.elements; out.tilt = damp(out.tilt, clamp(-e[9] * .12 + S.dip.x * .25, -.03, .03), 14, dt); out.roll = damp(out.roll, clamp(-e[1] * .7, -.1, .1), 14, dt); out.yaw = s.yaw;
  }

  function step(p, sim, dt) {
    // tracking: smoothed velocity of the machine, walking direction, turning
    const idt = 1 / dt, k = 1 - Math.exp(-26 * dt), ovx = s.vx, ovz = s.vz; if (!(sim.hitstop > 0)) { s.vx += ((p.x - s.px) * idt - s.vx) * k; s.vz += ((p.z - s.pz) * idt - s.vz) * k; } s.ax = (s.vx - ovx) * idt; s.az = (s.vz - ovz) * idt; s.dt = dt; s.age += dt; s.spd = damp(s.spd, p.spd, 18, dt);
    const sp = hypot(s.vx, s.vz); if (sp > .25) { const q = fresh ? 1 : 1 - Math.exp(-16 * dt); s.dx += (s.vx / sp - s.dx) * q; s.dz += (s.vz / sp - s.dz) * q; const l = hypot(s.dx, s.dz); if (l > .1) { s.dx /= l; s.dz /= l; } }
    const df = angDiff(s.face, p.face); s.face += df * (1 - Math.exp(-(p.state === 'attack' ? 26 : 17) * dt));
    const T0 = sim.target, near = T0 && !T0.dead && hypot(T0.x - p.x, T0.z - p.z) < 3.3 + (T0.r || .5); s.readyT = near || p.state === 'attack' ? 1.3 : max(0, s.readyT - dt); s.ready = damp(s.ready, s.readyT > 0 && p.state !== 'dead' ? 1 : 0, 9, dt);
    // events: shots, hits
    if (p.recoil > s.lr + .25) { const a = p.aim, n = 1.7; S.lx.v -= sin(a) * n; S.lz.v -= cos(a) * n; S.ox.v -= sin(a) * .62; S.oz.v -= cos(a) * .62; S.tw.v -= .75; S.gp.v -= 1.5; S.gy.v -= .5; S.pl.v += 3; S.anz.v -= 1.6; s.heat = min(1.2, s.heat + .22); } s.lr = p.recoil; s.rec = p.recoil * p.recoil * (3 - 2 * p.recoil);
    if (p.flash > s.lf + .5) { const l = hypot(p.kx, p.kz) || 1, a = min(1, l / 4) * 2.6, hx = p.kx / l, hz = p.kz / l; S.lx.v += hx * a; S.lz.v += hz * a; S.ox.v += hx * a * .38; S.oz.v += hz * a * .38; S.dip.v -= .7; S.tw.v += (hx * cos(p.aim) - hz * sin(p.aim)) * 3 + .8; S.pl.v += 7; S.pr.v -= 7; S.ant.v += 4; S.sk.v += 5; } s.lf = p.flash;
    const isNew = pose(p, sim, dt); if (isNew && p.state === 'attack') { S.arm.x *= .3; S.arm.v = 0; }
    footwork(p, dt, isNew);
    // springs: the hull leans into speed, sways back when it stops
    const m = .024 * s.w + .006, h0 = dt / max(1, Math.ceil(dt * 120)), sfa = sin(p.aim), cfa = cos(p.aim), acl = clamp(s.ax * sfa + s.az * cfa, -40, 40), acs = clamp(s.ax * cfa - s.az * sfa, -40, 40), dead = p.state === 'dead' ? 0 : 1; S.lx.t = clamp(s.vx, -4, 4) * m * dead; S.lz.t = clamp(s.vz, -4, 4) * m * dead; S.gy.v -= df * 2.2 * (dt * 60); S.anz.v -= acl * dt * 1.4; S.ant.v += acs * dt * 1.4; S.sk.v += acl * dt * .8; if (p.state === 'move') S.arm.v += -acl * dt * .10; S.gy.v = clamp(S.gy.v, -3, 3);
    for (let t = h0; t <= dt + 1e-6; t += h0) for (let i = 0; i < springs.length; i++) springs[i].step(h0);
    s.th = damp(s.th, cur[TH], cur[TH] > s.th ? 40 : 11, dt); s.heat = max(0, s.heat - dt * .55);
    const hp = p.hp / p.maxHp; s.dmg = damp(s.dmg, p.state === 'dead' ? .35 + .85 * smooth(.2, 1.6, p.t) : .62 * smooth(.75, .12, hp), 6, dt); s.pn1 = damp(s.pn1, hp < .45 ? 0 : 1, 14, dt); s.pn2 = damp(s.pn2, hp < .28 ? 0 : 1, 14, dt);
    glow(p); s.px = p.x; s.pz = p.z;
  }

  function glow(p) {
    const t = s.age, d = p.state === 'dead' ? p.t : -1, hp = p.hp / p.maxHp, q = clamp(p.t / p.dur, 0, 1), pre = p.state === 'pulse' && q < .3 ? smooth(0, .3, q) : 0; let on = 1, eye = 1;
    if (d >= 0) { const f = hash(floor(d * 19)); on = d > 1.5 ? 0 : f > .35 + d * .4 ? .25 + .6 * f : .03; eye = d > 1.25 ? 0 : hash(floor(d * 13) + 7) > d * .7 ? .9 : .1; } else if (hp < .3 && hash(floor(t * 11)) > .90) eye = .35;
    G[gCANOPY] = eye * (.95 + .06 * sin(t * 2.3)); G[gLAMP] = on * (.80 + .09 * p.upg.light) * (1 - pre * .65) + p.pulse * 2.6; G[gEDGE] = cur[HE] * (.92 + .08 * sin(t * 37)) * (1 + .06 * p.upg.weapon); G[gTHR] = s.th * 1.25 + .02; G[gHEAT] = s.heat * s.heat; G[gSTAT] = d >= 0 ? 0 : frac(t * .8) < .16 ? 1.2 : .12; G[gWELD] = cur[WE] > .6 ? .3 + 1.6 * step01(hash(floor(t * 31))) : 0; G[gVENT] = d >= 0 ? .5 * (1 - smooth(.5, 4, d)) : .35 + .5 * cur[OP] + .6 * s.th + .3 * s.heat;
  }
  const step01 = x => x > .45 ? x : 0;

  return {
    out, mesh, feet, bones: M,
    update(dt, t, sim) {
      const p = sim.player; if (p.hidden) { mesh.visible = false; fresh = true; lastP = null; return; } mesh.visible = true;
      const k = p.upg.armor * 25 + p.upg.weapon * 5 + p.upg.light; if (k !== upg) { upg = k; mesh.geometry = hull.geometry = geoFor(p.upg.armor, p.upg.weapon, p.upg.light); }
      if (p !== lastP || sim.level !== lastL || sim.run !== run || hypot(p.x - s.px, p.z - s.pz) > 1.6) { lastP = p; lastL = sim.level; run = sim.run; reset(p); }
      U.flash.value = p.flash * p.flash * .42; if (dt <= 0 && !fresh) return;
      step(p, sim, clamp(dt, 1e-4, .1)); U.dmg.value = s.dmg; solve(p, sim); outputs(p, dt); fresh = false;
      mesh.boundingSphere.center.set(p.x, .9, p.z);
    },
    dispose() { scene.remove(mesh); for (const g of cache.values()) g.dispose(); mat.dispose(); skel.dispose(); },
  };
}
