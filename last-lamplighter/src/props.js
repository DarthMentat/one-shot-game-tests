// Clutter, barriers and depot fittings of a district. Models: props_goods.js (trade, vehicles, machines), props_town.js (street, garden, graves, monuments), props_depot.js (useful places, gates), props_yard.js (harbour, luggage, railway, kiosk), props_stone.js (graves, planters, columns, globes, fountain), built with props_kit.js and props_bits.js.
// This file: the material, the template cache, the assembly into a few big meshes, the parts that move (gate leaves, lids, globes) and the life of a district, which lives in one uniform array:
//   uCh[0] = 1, uCh[1..3] = life of the three bands (0 dead .. 1 restored), uCh[4..] = brightness of stoves, opening of gates. Every vertex knows its band, where it is while the band is dead, and when it changes.
import { THREE, RNG, clamp, smooth, patchMaterial, uniforms } from './shared.js';
import { STR, SLOTS, record } from './props_kit.js';
import { D } from './props_goods.js'; import { T } from './props_town.js'; import { N, PARTS as P1, FLUE } from './props_depot.js'; import { Y, YPARTS } from './props_yard.js'; import { Q, QPARTS } from './props_stone.js'; import { createWater } from './props_water.js';
const MODEL = { ...D, ...T, ...N, ...Y, ...Q }, PARTS = { ...P1, ...YPARTS, ...QPARTS }, KINDS = Object.keys(MODEL);
/** kinds drawn here */
export const PROP_KINDS = KINDS;
const TALL = new Set(['tree', 'pillar', 'column', 'pavilion', 'boxcar', 'gate', 'fountain', 'statue', 'shelter', 'kiosk', 'carriage', 'well']), SIZED = new Set(['gate', 'rail']), SPIN = new Set(['barrel', 'rope', 'ashcan', 'tree']);
const THEMED = new Set(['baskets', 'handcart', 'wagon', 'pushcart', 'tree', 'stall', 'luggage', 'planter', 'kiosk', 'pillar', 'column', 'pavilion', 'crate', 'crates', 'barrel', 'sacks', 'workbench', 'supply', 'rubble', 'bench', 'statue']), TWIN = new Set(['crate', 'barrel', 'sacks', 'tree', 'ashcan', 'supply', 'handcart', 'hedge', 'bench', 'planter', 'crates']);

// ------------------------------------------------------------------ paint: worn, muted colours for slots 1 and 2, pulled towards the accents of the district
const GN = 0x3f5a4a, OX = 0x74392e, NV = 0x3a4c5a, OC = 0x8c7040, CR = 0x9a8f78, BN = 0x5a4232, GY = 0x5c6264, TL = 0x426468;
const PAINT = {
  _: [[GN, OX, NV, OC, TL], [CR, OC, OX, GN]], carriage: [[0x2c3a34, 0x4a2622, 0x27323c], [0x8a7040, OX]], stall: [[GN, OX, NV, TL], [CR, 0xa09478]], pushcart: [[GN, OX, NV, OC], [OX, CR, OC]], wagon: [[GN, OX, NV, OC], [OX, OC, BN]], handcart: [[GN, OX, TL], [OC, OX]], newsstand: [[GN, OX, NV], [CR, OC]], machine: [[GN, 0x4a5a5c, OX], [OX, OC]],
  kiosk: [[GN, OX, NV, TL], [CR, OC]], bench: [[GN, OX, BN], [CR]], boxcar: [[0x6b3a2c, GY, GN], [CR]], supply: [[GN, OX, NV], [OC]], oildrum: [[0x8a6428], [CR]], workbench: [[GN, NV, OX], [OC]], gate: [[GN, 0x2f4238, NV], [OC]], buffer: [[OX], [CR]], trolley: [[GN, OX, NV], [OC]], shelter: [[GN, TL, OX], [CR]], globe: [[0x35586a], [0x86764a]], stove: [[0x3a3c3e, 0x33443e], [OC]], planter: [[GN, TL, BN], [CR]], bookpile: [[OX, NV, GN], [OC, BN]],
};

// ------------------------------------------------------------------ templates: cached per kind, variant, wares and small seed variations
const TPL = new Map();
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = h * 31 + s.charCodeAt(i) | 0; return h >>> 0; };
const vary = p => (p.variant | 0) % 3;
const template = (p, th) => {
  const key = [p.kind, vary(p), THEMED.has(p.kind) ? th : '', TWIN.has(p.kind) ? p.seed & 1 : ''].join(); let t = TPL.get(key); if (!t) { t = record(() => MODEL[p.kind](new RNG(hash(key)), vary(p), p, th)); TPL.set(key, t); } return t;
};
const sized = (p, th) => { const key = [p.kind, vary(p), th, p.w, p.h, !!p.exit].join(); let t = TPL.get(key); if (!t) { t = record(() => MODEL[p.kind](new RNG(hash(key)), vary(p), p, th)); TPL.set(key, t); if (TPL.size > 700) TPL.clear(); } return t; };
/** the moving pieces of a prop: [{ t: template, x, y, z: pivot, move }] */
const pieces = (p, th) => { const f = PARTS[p.kind]; if (!f) return []; const key = ['+', p.kind, vary(p), th, p.w, p.h, !!p.exit].join(); let r = TPL.get(key); if (!r) { r = f(new RNG(hash(key)), vary(p), p, th).map(q => ({ ...q, t: record(q.make) })); TPL.set(key, r); } return r; };

// ------------------------------------------------------------------ material
/** tileable 256px mask: R grime (multiplier), G scratches + chips, B rust coverage threshold (equalised), A wood grain running along u */
let _grime = null;
const grimeTexture = () => {
  if (_grime) return _grime; const S = 256, rg = new RNG(91), n = S * S, lat = Array.from({ length: 4 }, () => Float32Array.from({ length: 8192 }, () => rg.next()));
  const vn = (l, x, y, f, h = f) => { const px = x * f, py = y * h, ix = Math.floor(px), iy = Math.floor(py); let u = px - ix, v = py - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const L = lat[l], g = (i, j) => L[((i % f + f) % f) + ((j % h + h) % h) * 64 & 8191]; return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v; };
  const A = new Float32Array(n), R = new Float32Array(n), Q = new Float32Array(n), G = new Float32Array(n); for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) { const x = i / S, y = j / S, w = y + .02 * vn(0, x, y, 5); A[k] = .5 * vn(1, x, w, 4, 40) + .32 * vn(2, x, w, 7, 90) + .18 * vn(3, x, y, 3, 14); R[k] = .45 * vn(1, x, y, 6) + .3 * vn(2, x, y, 15) + .25 * vn(3, x, y, 40); Q[k] = .5 * vn(2, x, y, 7) + .5 * vn(0, x, y, 22); }
  const eq = a => { const id = Uint32Array.from({ length: n }, (_, i) => i).sort((p, q) => a[p] - a[q]), o = new Uint8Array(n); for (let i = 0; i < n; i++) o[id[i]] = i * 255 / n; return o; }, e = [eq(R), eq(Q), eq(A)];
  for (let s = 0; s < 60; s++) { let x = rg.next() * S, y = rg.next() * S; const a = rg.range(-.5, .5) + (rg.chance(.3) ? 1.5 : 0), l = rg.range(12, 60), b = rg.range(.35, 1); for (let q = 0; q < l; q++) { x += Math.cos(a); y += Math.sin(a); const k = ((Math.floor(x) % S) + S) % S + (((Math.floor(y) % S) + S) % S) * S; G[k] = Math.max(G[k], b * Math.sin(Math.PI * q / l)); } }
  const d = new Uint8Array(n * 4); for (let k = 0; k < n; k++) { d[k * 4] = e[0][k]; d[k * 4 + 1] = Math.max(G[k], e[1][k] > 246 ? .75 : 0) * 255; d[k * 4 + 2] = e[1][k]; d[k * 4 + 3] = e[2][k]; } _grime = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); _grime.wrapS = _grime.wrapT = THREE.RepeatWrapping; _grime.magFilter = THREE.LinearFilter; _grime.minFilter = THREE.LinearMipmapLinearFilter; _grime.generateMipmaps = true; _grime.anisotropy = 4; _grime.needsUpdate = true; return _grime;
};
const N_CH = 24, HDR = 2.6, MORPH = 512; // brightness channels; colour range of the packed attribute (stored as sqrt(c / HDR)); steps per unit of the life offsets
const LIFE_V = `attribute vec4 aD; attribute vec2 aL; uniform float uCh[${N_CH}];`, LIFE_M = `if (aD.w > 0.) { float lf = uCh[int(aL.x+.5)], a = aD.w/255.*.62; lf = smoothstep(a, a+.38, lf); transformed += aD.xyz*${(1 / MORPH).toFixed(8)}*(1.-lf); }`;
/** aC = colour + roughness, aS = [rust | glow seed, glow kind, brightness channel, surface type], aUV = surface coordinates * 512, u along the grain, aD = offset to the lifeless position + phase, aL = band channel */
const makeMats = () => {
  const uCh = { value: new Float32Array(N_CH).fill(1) }, make = cutaway => {
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 }), { cutaway }), base = mat.onBeforeCompile; mat.customProgramCacheKey = () => 'props' + cutaway; mat.onBeforeCompile = (sh, r) => {
      base(sh, r); sh.uniforms.uCh = uCh; sh.uniforms.uGrime = { value: grimeTexture() }; sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC, aS; attribute vec2 aUV; ${LIFE_V} varying vec4 vP; varying vec4 vS; varying vec4 vG;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = vec4(aC.rgb*aC.rgb*${HDR.toFixed(1)}, aC.a); vS = vec4(aS.x/255., aS.y, uCh[int((aS.y > 2.5 ? aL.x : aS.z)+.5)], aS.w); vG = vec4(aUV*${(1 / 512).toFixed(8)}, position.y, uCh[int(aL.x+.5)]); ${LIFE_M}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uGrime; uniform float uTime; varying vec4 vP; varying vec4 vS; varying vec4 vG; vec3 pGlow;').replace('#include <color_fragment>', `
        vec4 gr = texture2D(uGrime, vG.xy*.42); float rm = 0., dr = 0.; pGlow = vec3(0.);
        if (vS.y < .5) {
          vec3 c = vP.rgb*mix(.74,1.16,gr.r); float T = vS.w;
          if (T < .5) c = mix(c, c*1.45+.02, gr.g*.4);
          else if (T < 1.5) { float g = texture2D(uGrime, vec2(vG.x*.3, vG.y*.95)).a; c *= mix(.66,1.22,g)*(1.-.5*smoothstep(.13,.02,g)); c = mix(c, vec3(dot(c,vec3(.36)))*vec3(1.02,1.,.95), .22*gr.b); dr = .08; }
          else if (T < 2.5) { rm = smoothstep(-.02,.12,vS.x-gr.b); c = mix(c, c*1.6+.03, gr.g*.7*(1.-rm)); c = mix(c, mix(vec3(.05,.024,.014),vec3(.17,.075,.035),gr.r)*(.6+3.6*dot(c,vec3(.33))), rm*.8); dr = -.12+rm*.3; }
          else if (T < 3.5) { vec4 g2 = texture2D(uGrime, vG.xy*1.7+.31); c *= mix(.8,1.16,g2.r); c = mix(c, c*vec3(.72,.82,.6), smoothstep(.55,.95,gr.b)*smoothstep(1.1,.0,vG.z)*.8); dr = .1; }
          else if (T < 4.5) { vec2 q = fract(vG.xy*14.); c *= .93+.12*step(.5,q.x)*step(.5,q.y)+.06*gr.r; dr = .15; }
          else if (T > 5.5) { float w = smoothstep(.12,.8,vG.w+(gr.b-.5)*.4); c = mix(vec3(dot(c,vec3(.3,.45,.25)))*vec3(.96,.88,.76)*.8, c, w); dr = .15; }
          diffuseColor.rgb = c;
        } else {
          vec3 c = vP.rgb; diffuseColor.rgb = vec3(.03);
          if (vS.y > 1.5 && vS.y < 2.5) { float n = texture2D(uGrime, vG.xy*1.1+vec2(uTime*.021,-uTime*.034)).r*.6+texture2D(uGrime, vG.yx*1.9+vec2(-uTime*.03,.3)).b*.4, w = .82+.18*sin(uTime*(1.3+vS.x*2.)+vS.x*40.); c *= (.22+1.35*smoothstep(.25,.85,n))*w; c.g *= .7+.65*n; }
          else c *= .42+.95*gr.r;
          pGlow = c*vS.z;
        }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vP.a+(gr.r-.5)*.2+dr,.08,1.);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pGlow;');
    }; return mat;
  }, shade = m => { m.customProgramCacheKey = () => 'props-' + m.type; m.onBeforeCompile = sh => { sh.uniforms.uCh = uCh; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + LIFE_V).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + LIFE_M); }; return m; };
  return { small: make(1.8), tall: make(true), depth: shade(new THREE.MeshDepthMaterial()), dist: shade(new THREE.MeshDistanceMaterial()), uCh: uCh.value };
};

// ------------------------------------------------------------------ level assembly
const _q = new THREE.Color(), _u = new THREE.Color(), MAIN = new Array(SLOTS).fill(null), ENC = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(Math.sqrt((i + .5) / 4096) * 255)), enc = v => v <= 0 ? 0 : v >= HDR ? 255 : ENC[v * 4095 / HDR | 0];
const buffers = n => ({ pos: new Float32Array(n * 3), nrm: new Int8Array(n * 4), col: new Uint8Array(n * 4), sur: new Uint8Array(n * 4), uvs: new Int16Array(n * 2), off: new Int16Array(n * 4), lif: new Uint8Array(n * 4), bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] });
/** copy template t into the buffers B from vertex i on; paints = MAIN[1..8] */
const stamp = (B, i, t, x, y0, z, yaw, ch, rust, bc) => {
  const { pos, nrm, col, sur, uvs, off, lif, bb } = B, a = t.a, c = Math.cos(yaw), s = Math.sin(yaw), n = t.n * STR; let x0 = bb[0], y1 = bb[1], z0 = bb[2], X1 = bb[3], Y1 = bb[4], Z1 = bb[5];
  for (let o = 0; o < n; o += STR, i++) {
    const p = i * 3, q = i * 4, px = a[o], pz = a[o + 2], nx = a[o + 3], nz = a[o + 5], sl = a[o + 14], X = x + px * c + pz * s, Y = y0 + a[o + 1], Z = z - px * s + pz * c; pos[p] = X; pos[p + 1] = Y; pos[p + 2] = Z; if (X < x0) x0 = X; if (X > X1) X1 = X; if (Y < y1) y1 = Y; if (Y > Y1) Y1 = Y; if (Z < z0) z0 = Z; if (Z > Z1) Z1 = Z;
    nrm[q] = (nx * c + nz * s) * 127; nrm[q + 1] = a[o + 4] * 127; nrm[q + 2] = (nz * c - nx * s) * 127; let R = a[o + 6], G = a[o + 7], L = a[o + 8]; if (sl) { const m = MAIN[sl | 0], w = (sl - (sl | 0)) / .9, v = 1 - w; R *= v + w * m[0]; G *= v + w * m[1]; L *= v + w * m[2]; } col[q] = enc(R); col[q + 1] = enc(G); col[q + 2] = enc(L); col[q + 3] = a[o + 11] * 255;
    const g = a[o + 13]; sur[q] = clamp(g ? a[o + 12] : a[o + 12] + rust, 0, 1) * 255; sur[q + 1] = g; sur[q + 2] = ch; sur[q + 3] = a[o + 15]; uvs[i * 2] = a[o + 9] * 512; uvs[i * 2 + 1] = a[o + 10] * 512; lif[q] = bc;
    if (a[o + 19]) { const dx = a[o + 16], dz = a[o + 18]; off[q] = (dx * c + dz * s) * MORPH; off[q + 1] = a[o + 17] * MORPH; off[q + 2] = (dz * c - dx * s) * MORPH; off[q + 3] = 1 + (a[o + 19] - 1) * 254; }
  }
  bb[0] = x0; bb[1] = y1; bb[2] = z0; bb[3] = X1; bb[4] = Y1; bb[5] = Z1;
};
const geometry = B => {
  const g = new THREE.BufferGeometry(), b = B.bb; g.setAttribute('position', new THREE.BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(B.nrm, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(B.col, 4, true)); g.setAttribute('aS', new THREE.BufferAttribute(B.sur, 4)); g.setAttribute('aUV', new THREE.BufferAttribute(B.uvs, 2)); g.setAttribute('aD', new THREE.BufferAttribute(B.off, 4)); g.setAttribute('aL', new THREE.BufferAttribute(B.lif, 4));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0] - .3, b[1], b[2] - .3), new THREE.Vector3(b[3] + .3, b[4] + .3, b[5] + .3)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); return g;
};
/** paints of one instance: slots 1, 2 from the palette, 3..8 from the district with a little variation */
const paint = (p, def, rg) => {
  const [a, b] = PAINT[p.kind] || PAINT._, i = rg.int(0, a.length - 1); let j = rg.int(0, b.length - 1); if (b[j] === a[i]) j = (j + 1) % b.length; const L = 1.25; for (const [k, h, w, ac] of [[1, a[i], .3, def.accent], [2, b[j], .2, def.accent2]]) MAIN[k] = _q.set(h).lerp(_u.set(ac), w).multiplyScalar(rg.range(.9, 1.15) * L).toArray();
  const wd = rg.range(-1, 1); MAIN[3] = _q.set(def.wood).lerp(_u.set(wd > 0 ? 0x857c6e : 0x7a5836), Math.abs(wd) * .4).multiplyScalar(rg.range(.92, 1.25) * L).toArray(); [def.metal, def.stone, def.brick, def.brick2, def.trim].forEach((h, k) => { MAIN[4 + k] = _q.set(h).multiplyScalar(rg.range(.94, 1.12) * L).toArray(); });
};
const ease = k => k * k * (3 - 2 * k);
export function createProps() {
  const free = [];
  return {
    build(level) {
      const mt = free.pop() || makeMats(), def = level.def, th = def.theme, group = new THREE.Group(), geos = [], cells = new Map(), chans = [], movers = [], emitters = [], waters = []; group.name = 'props'; mt.uCh.fill(1);
      const chan = f => { if (chans.length >= N_CH - 4) return 0; chans.push(f); return chans.length + 3; };
      const bandOf = p => { if (p.band != null && level.bands[p.band]) return p.band; let b = 0, d = 1e9; level.bands.forEach((q, i) => { const e = Math.max(q.x0 - p.x, 0, p.x - q.x1) + Math.max(q.z0 - p.z, 0, p.z - q.z1); if (e < d) { d = e; b = i; } }); return level.bands.length ? b : -1; };
      const put = (p, t, yaw, ch, sd, bc) => { const big = TALL.has(p.kind), S = big ? 21 : 18, key = (big ? 'T' : 's') + Math.floor(p.x / S) + ',' + Math.floor(p.z / S); let c = cells.get(key); if (!c) cells.set(key, c = { big, n: 0, items: [] }); c.items.push({ p, t, yaw, ch, sd, bc, at: c.n }); c.n += t.n; };
      const wear = sd => new RNG(sd + 5).range(-.12, .12) + (def.wear - .5) * .22;
      const mesh = (g, big) => { const m = new THREE.Mesh(g, big ? mt.tall : mt.small); m.customDepthMaterial = mt.depth; m.customDistanceMaterial = mt.dist; m.castShadow = m.receiveShadow = true; geos.push(g); group.add(m); return m; };
      for (const p of level.props) {
        if (!MODEL[p.kind]) continue; const rg = new RNG((p.seed || 1) ^ 0x5bd1), t = SIZED.has(p.kind) ? sized(p, th) : template(p, th), sd = p.seed || 1, bc = bandOf(p) + 1, yaw = (p.rot || 0) + (SPIN.has(p.kind) ? rg.range(0, 6.28) : 0);
        let ch = 0; if (p.kind === 'stove') { const l = level.lamps.find(l => l.prop === p.id); if (l) ch = chan(() => l.level ?? 1); const f = FLUE[vary(p)], c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); emitters.push({ x: p.x + c * f[0] + s * f[2], y: (p.y || 0) + f[1], z: p.z - s * f[0] + c * f[2], kind: 'stack', band: p.band, k: .35 }); } else if (p.kind === 'gate') ch = chan(() => smooth(.15, 1, p.open || 0));
        put(p, t, yaw, ch, sd, bc);
        for (const q of pieces(p, th)) {
          const B = buffers(q.t.n); paint(p, def, new RNG(sd)); stamp(B, 0, q.t, 0, 0, 0, 0, ch, wear(sd), bc); const m = mesh(geometry(B), TALL.has(p.kind)), c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); m.name = 'part-' + p.kind; m.rotation.order = 'YXZ'; const e = { p, m, move: q.move, yaw: p.rot || 0, x: p.x + q.x * c + q.z * s, y: (p.y || 0) + q.y, z: p.z - q.x * s + q.z * c, k: -1, v: 0, th: p.thing != null ? level.byId?.get(p.thing) : null, sg: 1, seed: sd }; m.position.set(e.x, e.y, e.z); m.rotation.y = e.yaw;
          if (p.kind === 'gate') { const w = level.passages?.find(w => w.id === p.passage); e.sg = w && w.ramp ? -1 : 1; } movers.push(e);
        }
        if (p.kind === 'fountain') { const w = createWater(p, def, vary(p)); group.add(w.mesh); waters.push({ p, w, band: bandOf(p) }); }
      }
      for (const [key, c] of cells) { const B = buffers(c.n); for (const e of c.items) { paint(e.p, def, new RNG(e.sd)); stamp(B, e.at, e.t, e.p.x, e.p.y || 0, e.p.z, e.yaw, e.ch, wear(e.sd), e.bc); } const m = mesh(geometry(B), c.big); m.name = 'props-' + key; m.matrixAutoUpdate = false; }
      let dead = false, first = true;
      const update = (dt, t) => {
        if (dead) return; const u = mt.uCh, F = level.finale || {}; for (let i = 0; i < 3; i++) u[i + 1] = level.bands[i]?.life ?? 1; for (let i = 0; i < chans.length; i++) u[i + 4] = chans[i]();
        for (const e of movers) {
          const m = e.m;
          if (e.move === 'spin') { m.rotation.y = e.yaw + e.seed % 7 + t * .25 * u[(e.p.band ?? 0) + 1]; continue; }
          const want = e.move === 'lid' ? (e.th?.done ? 1 : 0) : e.p.open || 0; if (e.move === 'lid' && !first) { if (e.v === want) { if (e.k === want) continue; } e.v += clamp(want - e.v, -dt * 2.2, dt * 2.2); } else e.v = want; if (e.k === e.v) continue; e.k = e.v; const k = ease(e.v);
          if (e.move === 'lid') m.rotation.x = -k * 1.85 - Math.sin(k * Math.PI) * .12; else if (e.move === 'left') m.rotation.y = e.yaw + e.sg * k * 1.62; else if (e.move === 'right') m.rotation.y = e.yaw - e.sg * k * 1.62; else if (e.move === 'lift') m.position.y = e.y + k * (e.p.h - .22); else if (e.move === 'roll') m.scale.y = 1 - k * .93; else if (e.move[0] === 'f') m.scale.x = 1 - k * .86;
        }
        for (const q of waters) q.w.update(t, F.kind === 'gardens' && F.prop === q.p.id ? F.k || 0 : level.bands[q.band]?.life ?? 1); first = false;
      };
      update(0, 0, null);
      return { group, emitters, update, dispose() { if (dead) return; dead = true; for (const g of geos) g.dispose(); for (const q of waters) q.w.dispose(); group.removeFromParent(); group.clear(); free.push(mt); } };
    },
  };
}
/** for the test: the packed model of a prop and its moving pieces */
export const _model = (p, th) => SIZED.has(p.kind) ? sized(p, th) : template(p, th);
export const _pieces = pieces;
