// Every static prop and barrier of a level. Models: props_goods.js, props_town.js (built with props_kit.js). This file: the material, the template cache and the assembly into a few big meshes.
// Not here (gear.js): lamppost, gate, curio, bed, dray, treats, loose things, ropes and loads of the cranes, and the top crate of `crates` with p.unstable, which gear.js draws in every phase.
import { THREE, RNG, clamp, patchMaterial, uniforms } from './shared.js';
import { STR, SLOTS, record } from './props_kit.js';
import { D, jib } from './props_goods.js'; import { T } from './props_town.js';
const MODEL = { ...D, ...T }, KINDS = Object.keys(MODEL), HP = Math.PI / 2;
/** kinds drawn here */
export const PROP_KINDS = KINDS;
const TALL = new Set(['fence', 'wall', 'tree', 'pole', 'elpillar', 'cargo', 'crane', 'shed', 'privy']), SIZED = new Set(['fence', 'wall', 'railing', 'plank', 'ledge', 'cargo']), THEMED = new Set(['baskets', 'handcart', 'wagon', 'pushcart', 'stoop', 'tree']), SPIN = new Set(['barrel', 'rope', 'ashcan', 'washtub', 'brazier', 'tree']), TWIN = new Set(['crate', 'barrel', 'sacks', 'tree', 'baskets', 'ashcan', 'machine']);

// ------------------------------------------------------------------ paint: worn, muted colours for slots 1 and 2, pulled towards the accents of the district
const GN = 0x3f5a4a, OX = 0x74392e, NV = 0x3a4c5a, OC = 0x8c7040, CR = 0x9a8f78, BN = 0x5a4232, GY = 0x5c6264, TL = 0x426468;
const PAINT = {
  _: [[GN, OX, NV, OC, TL], [CR, OC, OX, GN]], carriage: [[0x2c3a34, 0x4a2622, 0x27323c], [0x8a7040, OX]], stall: [[GN, OX, NV, TL], [CR, 0xa09478]], pushcart: [[GN, OX, NV, OC], [OX, CR, OC]], wagon: [[GN, OX, NV, OC], [OX, OC, BN]], handcart: [[GN, OX, TL], [OC, OX]], newsstand: [[GN, OX, NV], [CR, OC]], machine: [[GN, 0x4a5a5c, OX], [OX, OC]],
  shed: [[GY, GN, BN, OX], [GN, OX, NV, BN]], privy: [[GY, GN, CR], [GN, OX, BN]], doghouse: [[OX, GN, NV], [OC, CR]], fence: [[GN, GY, BN, OX], [CR]], bench: [[GN, OX, BN], [CR]], hydrant: [[OX, GN, 0x3c4448], [CR]], pram: [[0x2c3a44, OX, 0x30443a], [0x4a3a44, GN]], hatch: [[GN, OX, NV, GY], [CR]],
};

// ------------------------------------------------------------------ templates: cached per kind, variant, wares and small seed variations
const TPL = new Map();
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = h * 31 + s.charCodeAt(i) | 0; return h >>> 0; };
const template = (p, th) => {
  const v = (p.variant | 0) % (p.kind === 'stall' ? 4 : 3), key = [p.kind, v, THEMED.has(p.kind) ? th : '', TWIN.has(p.kind) ? p.seed & 1 : '', p.unstable ? 'u' : ''].join(); let t = TPL.get(key); if (!t) { t = record(() => MODEL[p.kind](new RNG(hash(key)), v, p, th)); t.key = key; TPL.set(key, t); } return t;
};
const sized = (p, th) => { const t = record(() => MODEL[p.kind](new RNG(p.seed || 1), (p.variant | 0) % 3, p, th)); t.key = p.kind; return t; };
/** where the head of a derrick's jib is: gear.js hangs the rope there. Over the hazard it serves, else swung to the clear side */
export const craneTip = (p, level) => {
  const h = level.hazards.find(h => h.kind === 'drop' && h.prop === p.id); if (h) return { x: h.x, y: 6.5, z: h.z, load: true }; if (p.aim != null) return { x: p.x + Math.sin(p.aim) * 3.4, y: 6.3, z: p.z + Math.cos(p.aim) * 3.4, load: false };
  let best = -1, r = null; for (let i = 0; i < 8; i++) { const a = p.rot + i * Math.PI / 4 + .3, x = p.x + Math.sin(a) * 3.2, z = p.z + Math.cos(a) * 3.2; let d = 9; for (const l of level.lots) if (!l.low) d = Math.min(d, Math.hypot(Math.max(l.x0 - x, 0, x - l.x1), Math.max(l.z0 - z, 0, z - l.z1))); if (d > best + .3) { best = d; r = { x, y: 6.3, z, load: false }; } } return r;
};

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
const N_CH = 24, HDR = 2.6; // brightness channels; colour range of the packed attribute (stored as sqrt(c / HDR))
/** aC = colour + roughness, aS = [rust | glow seed, glow kind, brightness channel, surface type], aUV = surface coordinates * 512, u along the grain */
const makeMats = () => {
  const uCh = { value: new Float32Array(N_CH).fill(1) }, make = cutaway => {
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 }), { cutaway }), base = mat.onBeforeCompile; mat.customProgramCacheKey = () => 'props' + cutaway; mat.onBeforeCompile = (sh, r) => {
      base(sh, r); sh.uniforms.uCh = uCh; sh.uniforms.uGrime = { value: grimeTexture() }; sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC, aS; attribute vec2 aUV; uniform float uCh[${N_CH}]; varying vec4 vP; varying vec4 vS; varying vec3 vG;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vP = vec4(aC.rgb*aC.rgb*${HDR.toFixed(1)}, aC.a); vS = vec4(aS.x/255., aS.y, uCh[int(aS.z+.5)], aS.w); vG = vec3(aUV*${(1 / 512).toFixed(8)}, position.y);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uGrime; uniform float uTime; varying vec4 vP; varying vec4 vS; varying vec3 vG; vec3 pGlow;').replace('#include <color_fragment>', `
        vec4 gr = texture2D(uGrime, vG.xy*.42); float rm = 0., dr = 0.; pGlow = vec3(0.);
        if (vS.y < .5) {
          vec3 c = vP.rgb*mix(.74,1.16,gr.r); float T = vS.w;
          if (T < .5) c = mix(c, c*1.45+.02, gr.g*.4);
          else if (T < 1.5) { float g = texture2D(uGrime, vec2(vG.x*.3, vG.y*.95)).a; c *= mix(.66,1.22,g)*(1.-.5*smoothstep(.13,.02,g)); c = mix(c, vec3(dot(c,vec3(.36)))*vec3(1.02,1.,.95), .22*gr.b); dr = .08; }
          else if (T < 2.5) { rm = smoothstep(-.02,.12,vS.x-gr.b); c = mix(c, c*1.6+.03, gr.g*.7*(1.-rm)); c = mix(c, mix(vec3(.05,.024,.014),vec3(.17,.075,.035),gr.r)*(.6+3.6*dot(c,vec3(.33))), rm*.8); dr = -.12+rm*.3; }
          else if (T < 3.5) { vec4 g2 = texture2D(uGrime, vG.xy*1.7+.31); c *= mix(.8,1.16,g2.r); c = mix(c, c*vec3(.72,.82,.6), smoothstep(.55,.95,gr.b)*smoothstep(1.1,.0,vG.z)*.8); dr = .1; }
          else if (T < 4.5) { vec2 q = fract(vG.xy*14.); c *= .93+.12*step(.5,q.x)*step(.5,q.y)+.06*gr.r; dr = .15; }
          diffuseColor.rgb = c;
        } else {
          vec3 c = vP.rgb; diffuseColor.rgb = vec3(.01);
          if (vS.y > 1.5) { float n = texture2D(uGrime, vG.xy*1.1+vec2(uTime*.021,-uTime*.034)).r*.6+texture2D(uGrime, vG.yx*1.9+vec2(-uTime*.03,.3)).b*.4, w = .82+.18*sin(uTime*(1.3+vS.x*2.)+vS.x*40.); c *= (.22+1.35*smoothstep(.25,.85,n))*w; c.g *= .7+.65*n; diffuseColor.rgb = vec3(.02); }
          else c *= .86+.2*gr.r;
          pGlow = c*vS.z;
        }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vP.a+(gr.r-.5)*.2+dr,.08,1.);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pGlow;');
    }; return mat;
  }; return { small: make(1.1), tall: make(true), uCh: uCh.value };
};

// ------------------------------------------------------------------ level assembly
const _q = new THREE.Color(), _u = new THREE.Color(), MAIN = new Array(SLOTS).fill(null), ENC = Uint8Array.from({ length: 4096 }, (_, i) => Math.round(Math.sqrt((i + .5) / 4096) * 255)), enc = v => v <= 0 ? 0 : v >= HDR ? 255 : ENC[v * 4095 / HDR | 0];
/** copy template t into the buffers B from vertex i on; paints = MAIN[1..8] */
const stamp = (B, i, t, x, y0, z, yaw, ch, rust) => {
  const { pos, nrm, col, sur, uvs, bb } = B, a = t.a, c = Math.cos(yaw), s = Math.sin(yaw), n = t.n * STR;
  for (let o = 0; o < n; o += STR, i++) {
    const p = i * 3, q = i * 4, px = a[o], pz = a[o + 2], nx = a[o + 3], nz = a[o + 5], sl = a[o + 14], X = x + px * c + pz * s, Y = y0 + a[o + 1], Z = z - px * s + pz * c; pos[p] = X; pos[p + 1] = Y; pos[p + 2] = Z; if (X < bb[0]) bb[0] = X; if (X > bb[3]) bb[3] = X; if (Y < bb[1]) bb[1] = Y; if (Y > bb[4]) bb[4] = Y; if (Z < bb[2]) bb[2] = Z; if (Z > bb[5]) bb[5] = Z;
    nrm[q] = (nx * c + nz * s) * 127; nrm[q + 1] = a[o + 4] * 127; nrm[q + 2] = (nz * c - nx * s) * 127; let R = a[o + 6], G = a[o + 7], L = a[o + 8]; if (sl) { const m = MAIN[sl | 0], w = (sl - (sl | 0)) / .9, v = 1 - w; R *= v + w * m[0]; G *= v + w * m[1]; L *= v + w * m[2]; } col[q] = enc(R); col[q + 1] = enc(G); col[q + 2] = enc(L); col[q + 3] = a[o + 11] * 255;
    const g = a[o + 13]; sur[q] = clamp(g ? a[o + 12] : a[o + 12] + rust, 0, 1) * 255; sur[q + 1] = g; sur[q + 2] = ch; sur[q + 3] = a[o + 15]; uvs[i * 2] = a[o + 9] * 512; uvs[i * 2 + 1] = a[o + 10] * 512;
  }
};
/** paints of one instance: slots 1, 2 from the palette, 3..8 from the district with a little variation */
const paint = (p, def, rg) => {
  const [a, b] = PAINT[p.kind] || PAINT._, i = rg.int(0, a.length - 1); let j = rg.int(0, b.length - 1); if (b[j] === a[i]) j = (j + 1) % b.length; const L = 1.32; for (const [k, h, w, ac] of [[1, a[i], .3, def.accent], [2, b[j], .2, def.accent2]]) MAIN[k] = _q.set(h).lerp(_u.set(ac), w).multiplyScalar(rg.range(.9, 1.15) * L).toArray();
  const wd = rg.range(-1, 1); MAIN[3] = _q.set(def.wood).lerp(_u.set(wd > 0 ? 0x857c6e : 0x7a5836), Math.abs(wd) * .4).multiplyScalar(rg.range(.92, 1.25) * L).toArray(); [def.metal, def.stone, def.brick, def.brick2, def.trim].forEach((h, k) => { MAIN[4 + k] = _q.set(h).multiplyScalar(rg.range(.94, 1.12) * L).toArray(); });
};
export function createProps() {
  const free = [];
  return {
    build(level) {
      const mt = free.pop() || makeMats(), def = level.def, th = def.theme, group = new THREE.Group(), geos = [], recs = [], chans = [], cells = new Map(); group.name = 'props'; mt.uCh.fill(1);
      const chan = p => { let l = p.lamp != null ? level.lamps.find(l => l.id === p.lamp) : null; if (!l) { let bd = 9; for (const q of level.lamps) if (q.prop === p.id || q.kind === p.kind || (p.kind === 'machine' && q.kind === 'fire')) { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; l = q; } } } if (!l || chans.length > N_CH - 2) return 0; chans.push(l); return chans.length; };
      const put = (p, t, yaw, ch, sd) => { const big = TALL.has(p.kind), S = big ? 17 : 15, key = (big ? 'T' : 's') + Math.floor(p.x / S) + ',' + Math.floor(p.z / S); let c = cells.get(key); if (!c) cells.set(key, c = { big, n: 0, items: [] }); c.items.push({ p, t, yaw, ch, sd, at: c.n }); c.n += t.n; };
      for (const p of level.props) {
        if (!MODEL[p.kind]) continue; const rg = new RNG((p.seed || 1) ^ 0x5bd1), t = SIZED.has(p.kind) ? sized(p, th) : template(p, th), glows = p.kind === 'brazier' || p.kind === 'stove' || p.kind === 'machine'; put(p, t, (p.rot || 0) + (SPIN.has(p.kind) ? rg.range(0, 6.28) : 0), glows ? chan(p) : 0, p.seed || 1);
        if (p.kind === 'crane') { const e = craneTip(p, level), dx = e.x - p.x, dz = e.z - p.z; put(p, record(() => jib(Math.hypot(dx, dz), e.y, rg, !e.load)), Math.atan2(dx, dz), 0, p.seed || 1); }
      }
      for (const [key, c] of cells) {
        const n = c.n, B = { pos: new Float32Array(n * 3), nrm: new Int8Array(n * 4), col: new Uint8Array(n * 4), sur: new Uint8Array(n * 4), uvs: new Int16Array(n * 2), bb: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }, draw = e => { paint(e.p, def, new RNG(e.sd)); stamp(B, e.at, e.t, e.p.x, e.p.y || 0, e.p.z, e.yaw, e.ch, new RNG(e.sd + 5).range(-.12, .12) + (def.wear - .5) * .22); }; for (const e of c.items) draw(e);
        const g = new THREE.BufferGeometry(), b = B.bb; g.setAttribute('position', new THREE.BufferAttribute(B.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(B.nrm, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(B.col, 4, true)); g.setAttribute('aS', new THREE.BufferAttribute(B.sur, 4)); g.setAttribute('aUV', new THREE.BufferAttribute(B.uvs, 2)); g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); geos.push(g);
        const m = new THREE.Mesh(g, c.big ? mt.tall : mt.small); m.name = 'props-' + key; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); for (const e of c.items) recs.push({ p: e.p, e, B, g, draw, gone: false });
      }
      const flip = r => { r.gone = !!r.p.gone; const a = r.e.at, n = r.e.t.n; if (r.gone) r.B.pos.fill(0, a * 3, (a + n) * 3); else r.draw(r.e); const q = r.g.attributes.position; q.addUpdateRange(a * 3, n * 3); q.needsUpdate = true; }; for (const r of recs) if (r.p.gone) flip(r); let dead = false;
      return {
        group,
        update() { if (dead) return; for (let i = 0; i < chans.length; i++) mt.uCh[i + 1] = chans[i].level ?? 1; for (let i = 0; i < recs.length; i++) if (!!recs[i].p.gone !== recs[i].gone) flip(recs[i]); },
        dispose() { if (dead) return; dead = true; for (const g of geos) g.dispose(); group.removeFromParent(); group.clear(); free.push(mt); },
      };
    },
  };
}
/** for the test: the packed model of a prop */
export const _model = (p, th) => SIZED.has(p.kind) ? sized(p, th) : template(p, th);
