// The small ones: pigeons and the loose things of the street. Each is ONE instanced mesh, deformed in the vertex shader (shadows too). Used by animals.js.
import { THREE, patchMaterial, clamp, lerp, smooth, TAU } from './shared.js';
const PI = Math.PI, { sin, cos, abs, max, min, sqrt, hypot, floor, sign } = Math;
const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion;
const h3 = (x, y, z) => { const n = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - floor(n); };
function n3(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  return lerp(lerp(lerp(h3(i, j, k), h3(i + 1, j, k), u), lerp(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v), lerp(lerp(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), lerp(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}

// ---- implicit bodies
const _c = new THREE.Color(), _v = new V3(), _w = new V3(), _nm = new THREE.Matrix3();
/** lump: a tapered capsule a -> c (radii ra, rb), stretched per axis by f. bs = bones along its length, k = softness of the union, tag = for painting */
const lump = (bs, a, c, ra, rb, o = {}) => { const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = o.f || [1, 1, 1]; return { bs, a, d, dd: d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9, ra, rb, f, mf: min(f[0], f[1], f[2], 1), k: o.k ?? .06, tag: o.tag || 'body', _d: 0, _t: 0 }; };
function dist(q, x, y, z) {
  const a = q.a, d = q.d, f = q.f; x -= a[0]; y -= a[1]; z -= a[2]; const t = clamp((x * d[0] + y * d[1] + z * d[2]) / q.dd, 0, 1); q._t = t;
  return q._d = (hypot((x - d[0] * t) / f[0], (y - d[1] * t) / f[1], (z - d[2] * t) / f[2]) - q.ra - (q.rb - q.ra) * t) * q.mf;
}
function field(L, x, y, z) { let r = 9; for (let i = 0; i < L.length; i++) { const q = L[i], d = dist(q, x, y, z), k = q.k, h = max(k - abs(r - d), 0) / k; r = min(r, d) - h * h * k * .25; } return r; }

/** collects vertices: position, normal, colour, glow, up to 4 bone weights */
class Mesher {
  constructor() { this.P = []; this.N = []; this.C = []; this.G = []; this.SI = []; this.SW = []; this.I = []; this.T = []; }
  get n() { return this.P.length / 3; }
  vert(x, y, z, nx, ny, nz, r, g, b, si, sw, gl = 0, tag = '') { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.C.push(r, g, b); this.G.push(gl); this.SI.push(si[0], si[1], si[2], si[3]); this.SW.push(sw[0], sw[1], sw[2], sw[3]); this.T.push(tag); }
  /** polygonise lumps with surface nets on a grid of h. paint(c, x,y,z, nx,ny,nz, tag, t) sets the colour */
  flesh(L, h, paint) {
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const q of L) for (let a = 0; a < 3; a++) { lo[a] = min(lo[a], q.a[a] - q.ra * q.f[a], q.a[a] + q.d[a] - q.rb * q.f[a]); hi[a] = max(hi[a], q.a[a] + q.ra * q.f[a], q.a[a] + q.d[a] + q.rb * q.f[a]); }
    const n = [0, 1, 2].map(a => { lo[a] -= h * 2.3; return Math.ceil((hi[a] - lo[a]) / h) + 3; }), sx = 1, sy = n[0], sz = n[0] * n[1], V = new Float32Array(sz * n[2]), S = 4, skip = h * 2.7 + .03;
    for (let K = 0; K < n[2]; K += S) for (let J = 0; J < n[1]; J += S) for (let I = 0; I < n[0]; I += S) {
      const d = field(L, lo[0] + (I + 1.5) * h, lo[1] + (J + 1.5) * h, lo[2] + (K + 1.5) * h), far = abs(d) > skip;
      for (let k = K; k < min(K + S, n[2]); k++) for (let j = J; j < min(J + S, n[1]); j++) for (let i = I; i < min(I + S, n[0]); i++) V[i + j * sy + k * sz] = far ? d : field(L, lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    }
    const id = new Int32Array(V.length).fill(-1), st = [sx, sy, sz], near = [], si = [0, 0, 0, 0], sw = [0, 0, 0, 0], W = new Map(), c = new THREE.Color();
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      const o = i + j * sy + k * sz; let m = 0; for (let q = 0; q < 8; q++) if (V[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz] < 0) m |= 1 << q; if (!m || m === 255) continue;
      let x = 0, y = 0, z = 0, e = 0; for (let a = 0; a < 3; a++) for (let q = 0; q < 8; q++) { if (q >> a & 1) continue; const r = q | 1 << a; if ((m >> q & 1) === (m >> r & 1)) continue; const A = V[o + (q & 1) + (q >> 1 & 1) * sy + (q >> 2) * sz], B = V[o + (r & 1) + (r >> 1 & 1) * sy + (r >> 2) * sz], t = A / (A - B); x += (q & 1) + (a === 0 ? t : 0); y += (q >> 1 & 1) + (a === 1 ? t : 0); z += (q >> 2) + (a === 2 ? t : 0); e++; }
      x = lo[0] + (i + x / e) * h; y = lo[1] + (j + y / e) * h; z = lo[2] + (k + z / e) * h;
      field(L, x, y, z); near.length = 0; for (const q of L) if (q._d < .16) near.push(q); let nx = 0, ny = 1, nz = 0; const E = .005;
      for (let r = 0; r < 3; r++) { const d = field(near, x, y, z); nx = (field(near, x + E, y, z) - field(near, x - E, y, z)) / (2 * E); ny = (field(near, x, y + E, z) - field(near, x, y - E, z)) / (2 * E); nz = (field(near, x, y, z + E) - field(near, x, y, z - E)) / (2 * E); const l = hypot(nx, ny, nz) || 1; if (r < 2) { const s = clamp(d / l, -h * .5, h * .5) / l; x -= nx * s; y -= ny * s; z -= nz * s; } else { nx /= l; ny /= l; nz /= l; } }
      field(near, x, y, z); let best = near[0], dm = 9; for (const q of near) if (q._d < dm) { dm = q._d; best = q; } W.clear();
      for (const q of near) { const w = max(0, 1 - (q._d - dm) / .085) ** 2; if (!w) continue; const u = q._t * (q.bs.length - 1), a = min(floor(u), q.bs.length - 1), f = u - a, b = min(a + 1, q.bs.length - 1); W.set(q.bs[a], (W.get(q.bs[a]) || 0) + w * (1 - f)); W.set(q.bs[b], (W.get(q.bs[b]) || 0) + w * f); }
      const top = [...W].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, a) => s + a[1], 0); for (let q = 0; q < 4; q++) { si[q] = top[q] ? top[q][0] : 0; sw[q] = top[q] ? top[q][1] / sum : 0; }
      const ao = clamp(.35 + field(L, x + nx * .06, y + ny * .06, z + nz * .06) / .06 * .4 + field(L, x + nx * .16, y + ny * .16, z + nz * .16) / .16 * .27, .3, 1); paint(c, x, y, z, nx, ny, nz, best.tag, best._t); const s = ao * (.86 + .14 * ny);
      id[o] = this.n; this.vert(x, y, z, nx, ny, nz, c.r * s, c.g * s, c.b * s, si, sw, 0, best.tag);
    }
    for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const o = i + j * sy + k * sz, s = V[o] < 0; for (let a = 0; a < 3; a++) { if (s === V[o + st[a]] < 0) continue; const u = st[(a + 1) % 3], v = st[(a + 2) % 3], A = id[o - u - v], B = id[o - v], C = id[o], D = id[o - u]; if (s) this.I.push(A, B, C, A, C, D); else this.I.push(A, C, B, A, D, C); } }
    return this;
  }
  /** rigid part on one bone */
  part(geo, bone, m, col, gl = 0) {
    _nm.getNormalMatrix(m); _c.set(col); const P = geo.attributes.position, N = geo.attributes.normal, o = this.n, si = [bone, 0, 0, 0], sw = [1, 0, 0, 0];
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(m); _w.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); this.vert(_v.x, _v.y, _v.z, _w.x, _w.y, _w.z, _c.r, _c.g, _c.b, si, sw, gl); }
    if (geo.index) for (const i of geo.index.array) this.I.push(o + i); else for (let i = 0; i < P.count; i++) this.I.push(o + i); return this;
  }
  build(skin = true) {
    const g = new THREE.BufferGeometry(), F = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); F('position', this.P, 3); F('normal', this.N, 3); F('color', this.C, 3); F('aGlow', this.G, 1);
    if (skin) { g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.SI, 4)); F('skinWeight', this.SW, 4); } g.setIndex(this.I); return g;
  }
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new M4().compose(new V3(x, y, z), new Q4().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(sx, sy, sz));
const H = h => new THREE.Color(h), mixc = (c, d, k) => c.lerp(d, clamp(k, 0, 1));

/** one InstancedMesh; `glsl` defines void deform(inout vec3 p, inout vec3 n) using the instanced vec4 iA, iB; shadows deform too */
export function swarm(geo, cap, glsl, attrs, rim) {
  const pre = `#include <common>\nattribute vec4 iA, iB; ${attrs}\n${glsl}`, a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iA', a); geo.setAttribute('iB', b);
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), { rim, cutaway: 1.6 }), base = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = sh => {
    base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', pre + '\nattribute float aGlow; varying float vGl;').replace('#include <beginnormal_vertex>', 'vec3 dP = position, objectNormal = normal; deform(dP, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = dP; vGl = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGl;').replace('#include <opaque_fragment>', '{ float gn = clamp(normalize(vNormal).z,0.,1.); outgoingLight += diffuseColor.rgb*.07*(.3+.7*gn) + diffuseColor.rgb*vGl*1.6; }\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key() + attrs; const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false;
  const sm = M => { M.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', pre).replace('#include <begin_vertex>', 'vec3 transformed = position, dN = normal; deform(transformed, dN);'); }; M.customProgramCacheKey = () => 'sh' + attrs; return M; };
  m.customDepthMaterial = sm(new THREE.MeshDepthMaterial()); m.customDistanceMaterial = sm(new THREE.MeshDistanceMaterial()); return { m, a, b };
}
const ROT = 'void rx(inout vec3 p, inout vec3 n, float a, float y, float z){ float c=cos(a), s=sin(a); p.y-=y; p.z-=z; p.yz=vec2(p.y*c-p.z*s, p.y*s+p.z*c); p.y+=y; p.z+=z; n.yz=vec2(n.y*c-n.z*s, n.y*s+n.z*c); }\n';
const WS = .046, WY = .155, W1 = .15; // wing: shoulder x and y, length of the arm
export function pigeonGeo() {
  const L = [lump([0], [0, .135, .035], [0, .118, -.075], .074, .046, { k: .03 }), lump([0], [0, .15, .055], [0, .222, .088], .05, .031, { k: .035, tag: 'neck' }), lump([0], [0, .23, .092], [0, .229, .104], .034, .029, { k: .02, tag: 'head' }), lump([0], [0, .115, -.08], [0, .098, -.18], .034, .044, { f: [1, .3, 1], k: .03, tag: 'tail' })];
  const m = new Mesher().flesh(L, .0145, (c, x, y, z, nx, ny, nz, t) => { c.set(0x76828f); if (ny < 0) mixc(c, H(0x8d97a0), .4); if (t === 'neck' || y > .17) { c.set(0x47556a); const g = n3(x * 40, y * 40, z * 40); mixc(c, g > .5 ? H(0x3f7263) : H(0x71507a), smooth(.155, .175, y) * smooth(.215, .195, y) * .85); } if (t === 'head') c.set(0x55647a); if (t === 'body' && z < -.05 && ny > .2) c.set(0xb3b8bb); if (t === 'tail') c.set(z < -.175 ? 0x2c3238 : 0x75808b); });
  const ball = new THREE.SphereGeometry(1, 6, 5), cone = new THREE.ConeGeometry(1, 1, 5), O = [], A = []; m.part(cone, 0, at(0, .222, .149, PI / 2 + .25, 0, 0, .012, .045, .011), 0x3a3634); m.part(ball, 0, at(0, .231, .133, 0, 0, 0, .012, .009, .012), 0xb9b4aa); for (const s of [1, -1]) { m.part(ball, 0, at(s * .028, .238, .112, 0, 0, 0, .0095), 0xd2703a, .5); }
  const nb = m.n; for (let i = 0; i < nb; i++) { O.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); A.push(0, 0); }
  const leg = new THREE.CylinderGeometry(1, 1, 1, 5), n1 = m.n; for (const s of [1, -1]) { m.part(leg, 0, at(s * .03, .038, -.005, 0, 0, 0, .0095, .076, .0095), 0x9c5348); m.part(leg, 0, at(s * .031, .008, .012, PI / 2, 0, 0, .017, .05, .008), 0x9c5348); } for (let i = n1; i < m.n; i++) { O.push(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]); A.push(0, m.P[i * 3] > 0 ? 1 : 2); }
  // wings: position = folded along the flank, aO = spread flat, two layers that meet at the rim
  const NS = 9, NCH = 4, spread = (s, c) => { const lead = .062 + .035 * sin(min(s * 1.5, 1) * PI * .5) - .10 * s * s * s, ch = lerp(.135, .125, s) * sqrt(max(0, 1 - s ** 5)) + .008; return [WS + .34 * s, lead - ch * c]; }, fold = (s, c) => { const z = .068 - .245 * s, k = lerp(1, .5, s * s), a = lerp(1.75 - .55 * s, .36, c) * (1 + .1 * sin(s * PI)); return [sin(a) * .083 * k + .004, .127 - .012 * s + cos(a) * .086 * k, z - .02 * c]; };
  for (const sd of [1, -1]) for (const up of [1, -1]) {
    const o = m.n; for (let i = 0; i <= NS; i++) for (let j = 0; j <= NCH; j++) {
      const s = i / NS, c = j / NCH, e = (i === 0 || i === NS || j === 0 || j === NCH) ? 0 : 1, q = fold(s, c), r = spread(s, c), a = lerp(1.6, .4, c), nx = sin(a) * sd, ny = cos(a), th = up * e * .007;
      _c.set(up > 0 ? 0x8f9aa5 : 0xb4babd); if (up > 0) { if (s > .62 || s > .5 && c > .8) _c.set(0x4a525c); if (c > .38 && c < .62 && s < .72 && s > .12) _c.set(0x353b44); if (c > .62 && c < .9 && s < .62) _c.set(0xc3c8ca); } const sh = .92 + .16 * h3(i, j, sd); m.vert(q[0] * sd + nx * th, q[1] + ny * th, q[2], nx * up, ny * up, 0, _c.r * sh, _c.g * sh, _c.b * sh, [0, 0, 0, 0], [1, 0, 0, 0]); O.push(r[0] * sd, WY + th, r[1]); A.push(sd * (up > 0 ? 1 : 2), 0);
      if (i < NS && j < NCH) { const p = o + i * (NCH + 1) + j, Q = p + NCH + 1; if (sd * up > 0) m.I.push(p, Q, p + 1, Q, Q + 1, p + 1); else m.I.push(p, p + 1, Q, Q, p + 1, Q + 1); }
    }
  }
  const g = m.build(false); g.setAttribute('aO', new THREE.Float32BufferAttribute(O, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 2)); return g;
}
// iA: arm angle, hand angle, spread 0..1, tuck legs 0..1; iB: bow (peck), head bob, leg phase, leg swing
export const PIGEON_GLSL = ROT + `void deform(inout vec3 p, inout vec3 n){
  if (aW.x != 0.) { float sd=sign(aW.x); vec3 q=aO; q.x*=sd; float x=q.x-${WS}, y=q.y-${WY}, h=max(0.,x-${W1}), a=iA.x, b=iA.x+iA.y; x=min(x,${W1}); q.x=${WS}+cos(a)*x+cos(b)*h-sin(a)*y; q.y=${WY}+sin(a)*x+sin(b)*h+cos(a)*y; float k=h>0.?b:a; vec3 m=vec3(-sin(k)*sd,cos(k),0.)*(abs(aW.x)>1.5?-1.:1.); q.x*=sd; p=mix(p,q,iA.z); n=normalize(mix(n,m,iA.z)); }
  if (aW.y > .5) { float k=clamp((.075-p.y)/.07,0.,1.), a=iB.z+(aW.y>1.5?3.1416:0.); p.z+=iB.w*k*.04*cos(a); p.y+=iB.w*k*.025*max(0.,sin(a)); p.y=mix(p.y,.09+(p.y-.09)*.25,iA.w); p.z-=iA.w*.05; }
  else { float h=smoothstep(.15,.205,p.y)*step(0.,p.z)*(aW.x==0.?1.:0.); p.z+=h*iB.y; rx(p,n,h*iB.x*.35,.17,.06); rx(p,n,iB.x,.10,0.); }
}`;

// ---- loose things: all kinds in one geometry, iA.x picks the kind. Origin = the axis they roll about, long side along x
export const LOOSE = { papers: 0, can: 1, leaves: 2, bottle: 3, apple: 4 }, RADIUS = [0, .15, 0, .12, .13];
export function looseGeo() {
  const m = new Mesher(), K = [], end = k => { while (K.length < m.n) K.push(k); }, lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 10), X = (g, col, x = 0, y = 0, z = 0) => m.part(g, 0, at(x, y, z, 0, 0, -PI / 2), col), box = (w, h, d) => new THREE.BoxGeometry(w, h, d, 4, 1, 1);
  // a folded newspaper and the page that slipped out of it
  for (let i = 0; i < 2; i++) { const M = i ? at(.13, .045, .1, 0, .75, 0) : at(-.06, .02, -.04, 0, -.15, 0), put = (g, x, y, z, c) => m.part(g, 0, M.clone().multiply(at(x, y, z)), c); put(box(.56, .02, .42), 0, 0, 0, i ? 0x88826f : 0x756f60); put(box(.44, .004, .05), 0, .012, -.145, 0x2e2b28); for (let r = 0; r < 4; r++) for (const s of [-1, 1]) if (i || s < 0 || r > 1) put(box(.19, .004, .022), s * .125, .012, -.075 + r * .062, 0x5c574d); if (!i) put(box(.18, .004, .1), .125, .013, -.045, 0x4a463f); } end(0);
  X(lathe([[0, -.2], [.135, -.2], [.15, -.185], [.15, -.165], [.135, -.15], [.135, .15], [.15, .165], [.15, .19], [.12, .19], [.11, -.12], [0, -.12]]), 0x747a7c); X(lathe([[.14, -.11], [.141, -.1], [.141, .1], [.14, .11]]), 0x5f3c34); X(lathe([[.143, -.03], [.143, .03]]), 0x857a62); m.part(new THREE.CylinderGeometry(.135, .135, .018, 10), 0, at(.24, .06, 0, 0, 0, -1.05), 0x83898b); end(1);
  const leaf = new THREE.OctahedronGeometry(1, 0), C = [0x6f5234, 0x5f3e2e, 0x75633c, 0x4f4333, 0x664a30]; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .1 * sqrt(i) * 1.05; m.part(leaf, 0, at(cos(a) * r, .03 + h3(i, 1, 2) * .05, sin(a) * r, (h3(i, 3, 1) - .5) * .7, i * 1.9, (h3(i, 7, 5) - .5) * .7, .125, .012, .07), C[i % 5]); } end(2);
  X(lathe([[0, -.3], [.105, -.3], [.12, -.27], [.12, .06], [.1, .11], [.048, .17], [.044, .28], [.056, .29], [.056, .325], [0, .325]]), 0x35513f); X(lathe([[.123, -.19], [.124, -.18], [.124, -.01], [.123, 0]]), 0x8a8270); X(new THREE.CylinderGeometry(.036, .036, .06, 7), 0x86683f, .35); end(3);
  m.part(lathe([[0, -.1], [.06, -.12], [.12, -.05], [.13, .03], [.095, .1], [.045, .115], [0, .085]]), 0, at(0, 0, 0), 0x6e342b); m.part(new THREE.SphereGeometry(.09, 7, 5), 0, at(.055, .035, .03), 0x87703f); m.part(new THREE.CylinderGeometry(.012, .016, .09, 5), 0, at(.01, .135, 0, 0, 0, -.3), 0x33271b); m.part(leaf, 0, at(.07, .15, 0, 0, 0, .3, .07, .01, .035), 0x4c6136); end(4);
  const g = m.build(false); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); return g;
}
// iA: kind, size, flutter 0..1, time
export const LOOSE_GLSL = `void deform(inout vec3 p, inout vec3 n){ if (abs(aK-iA.x) > .5) { p = vec3(0.); return; } p *= iA.y; if (aK < .5 || abs(aK-2.) < .5) { p.y += iA.z*.12*sin(iA.w*9.+p.x*7.) + (aK<.5 ? .05*p.x*p.x*6. : 0.)*(.5+iA.z); p.xz *= 1.+iA.z*.12; } }`;
