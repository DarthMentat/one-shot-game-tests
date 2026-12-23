// Tools for landmarks.js: one texture array (materials as height -> normal + roughness, windows as pictures), the material that wakes the windows in the shader, a glass material, and a mesher.
// Everything is drawn in "N space" (street facades look at +z, the open side is -x). Mirrored districts put the whole group under a matrix that swaps x and z.
import { THREE, patchMaterial, RNG, TAU, CAM_V, SLOPE, clamp, lerp, smooth } from './shared.js';

// ================================================================ textures
/** layers of the array. SC = world units that one tile covers */
export const T = { PLAIN: 0, BRICK: 1, ASHLAR: 2, RUBBLE: 3, SLATE: 4, LEAD: 5, PLANK: 6, STUCCO: 7, PLATE: 8, LEAF: 9, WIN: 10, SIGN: 11, CLOCK: 12, CREST: 13 }; const SC = [4, 4, 4, 4, 4, 4, 4, 4, 4, 2, 1, 1, 1, 1], N = 256;
/** window pictures in T.WIN: column, row (each cell 1 x 2) */
export const WIN = { SASH: 0, BLIND: 1, LANCET: 2, GRID: 3, SHOP: 4, FAN: 5, PORT: 6, ROSE: 7 };
export const SIGNS = ['BOOKING HALL', 'WAITING ROOM', 'PARCELS OFFICE', 'LEFT LUGGAGE', 'REFRESHMENTS', 'GRAND CENTRAL', 'PALM HOUSE', 'STATION MASTER'];

let texture = null;
function makeTexture() {
  if (texture) return texture; const data = new Uint8Array(N * N * 4 * 14), rng = new RNG(4711), M = N - 1, noise = (f, seed) => { const g = new Float32Array(f * f), r = new RNG(seed), o = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r.next(); for (let y = 0; y < N; y++) { const v = y * f / N, j = v | 0, b = v - j, fy = b * b * (3 - 2 * b), j0 = j * f, j1 = (j + 1) % f * f; for (let x = 0; x < N; x++) { const u = x * f / N, i = u | 0, a = u - i, fx = a * a * (3 - 2 * a), i1 = (i + 1) % f, p = g[i + j0] + (g[i1 + j0] - g[i + j0]) * fx, q = g[i + j1] + (g[i1 + j1] - g[i + j1]) * fx; o[x + y * N] = p + (q - p) * fy; } } return o; };
  const n4 = noise(5, 1), n16 = noise(17, 2), n64 = noise(64, 3), n128 = noise(128, 4), fb = i => n4[i] * .4 + n16[i] * .3 + n64[i] * .2 + n128[i] * .1, hs = (a, b, c = 0) => { let h = Math.imul(a + 71, 374761393) ^ Math.imul(b + 13, 668265263) ^ Math.imul(c + 5, 2147483647); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const L = new Float32Array(N * N), R = new Float32Array(N * N), Hh = new Float32Array(N * N); let l = 0, r = 0, h = 0;
  /** fn(x, y (down), i) sets l luminance (1 = as tinted), r roughness, h height */
  const surf = (layer, k, fn) => { for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { fn(x, y, i); L[i] = l; R[i] = r; Hh[i] = h; } let o = layer * N * N * 4; for (let y = 0, i = 0; y < N; y++) { const a = ((y - 1) & M) * N, b = ((y + 1) & M) * N; for (let x = 0; x < N; x++, i++) { data[o++] = clamp(L[i] * 127, 0, 255); data[o++] = clamp(R[i] * 255, 0, 255); data[o++] = clamp(128 - (Hh[y * N + (x + 1 & M)] - Hh[y * N + (x - 1 & M)]) * k, 0, 255); data[o++] = clamp(128 + (Hh[b + x] - Hh[a + x]) * k, 0, 255); } } };
  const edge = (x, y, w, hh) => Math.min(x, w - 1 - x, y, hh - 1 - y);
  surf(T.PLAIN, 60, (x, y, i) => { l = .9 + fb(i) * .2; r = .8; h = n64[i] * .3; });
  surf(T.BRICK, 150, (x, y, i) => { const j = y >> 4, head = j & 1, w = head ? 16 : 32, u = x + (head ? 8 : 0) & M, b = u / w | 0, e = edge(u % w, y & 15, w, 16), q = hs(b, j), m = e < 1; l = m ? .74 : .82 + q * .34 + (fb(i) - .5) * .5; r = m ? .95 : .82; h = m ? 0 : .7 + q * .15 + n128[i] * .15; });
  surf(T.ASHLAR, 170, (x, y, i) => { const j = y >> 5, u = x + (j & 1 ? 32 : 0) + (j % 3) * 9 & M, b = u >> 6, e = edge(u & 63, y & 31, 64, 32), q = hs(b, j, 7), m = e < 1; l = m ? .68 : .88 + q * .18 + (fb(i) - .5) * .42; r = m ? .95 : .78; h = m ? 0 : Math.min(1, .5 + e * .25) + n64[i] * .12; });
  { const P = []; for (let j = 0; j < 12; j++) for (let i = 0; i < 9; i++) P.push([(i + .5 * (j & 1) + .5 + (hs(i, j, 1) - .5) * .5) * N / 9, (j + .5 + (hs(i, j, 2) - .5) * .4) * N / 12, hs(i, j, 3)]); surf(T.RUBBLE, 170, (x, y, i) => { let a = 1e9, b = 1e9, q = 0; const cj = y * 12 / N | 0; for (let dj = -1; dj <= 1; dj++) { const j = (cj + dj + 12) % 12, ci = Math.floor(x * 9 / N - .5 * (j & 1)); for (let di = -1; di <= 1; di++) { const p = P[(ci + di + 9) % 9 + j * 9]; let dx = Math.abs(x - p[0]), dy = Math.abs(y - p[1]); if (dx > 128) dx = N - dx; if (dy > 128) dy = N - dy; const d = Math.hypot(dx, dy * 1.45); if (d < a) { b = a; a = d; q = p[2]; } else if (d < b) b = d; } } const e = b - a, m = e < 2.4; l = m ? .66 : .82 + q * .34 + (fb(i) - .5) * .5; r = .9; h = m ? 0 : Math.min(1, .35 + e * .07) + n64[i] * .15; }); }
  surf(T.SLATE, 130, (x, y, i) => { const j = y >> 4, u = x + (j & 1 ? 8 : 0) & M, b = u >> 4, q = hs(b, j, 9), a = u & 15, v = y & 15, m = a < 1; l = (m ? .72 : .82 + q * .36) * (v > 13 ? .72 : 1) + (fb(i) - .5) * .4; r = .62 + q * .2; h = v / 16 * .8 - (m ? .5 : 0) + q * .2; });
  surf(T.LEAD, 150, (x, y, i) => { const a = x & 31, s = a < 3, j = y + (x >> 5) * 37 & 127; l = (s ? 1.18 : .92) * (j < 1 ? .8 : 1) + (fb(i) - .5) * .5; r = .55 + n16[i] * .2; h = s ? 1 : n16[i] * .3; });
  surf(T.PLANK, 150, (x, y, i) => { const a = x & 15, b = x >> 4, m = a < 1, q = hs(b, 0, 4); l = m ? .55 : .84 + q * .28 + (n128[(y >> 3 & M) * N + x] - .5) * .22 + (fb(i) - .5) * .3; r = .84; h = m ? 0 : .8; });
  surf(T.STUCCO, 90, (x, y, i) => { l = .86 + fb(i) * .3 - (n4[i] > .7 ? (n4[i] - .7) * .7 : 0); r = .92; h = n128[i] * .3 + n64[i] * .3; });
  surf(T.PLATE, 120, (x, y, i) => { const j = y >> 5, u = x + (j & 1 ? 32 : 0) & M, a = u & 63, v = y & 31, m = a < 1 || v < 1, rv = (v === 4 || v === 28) && (a & 3) === 2 || (a === 4 || a === 60) && (v & 3) === 2; l = (m ? .7 : rv ? 1.2 : .94) + (fb(i) - .5) * .55; r = .6 + n16[i] * .3; h = m ? .2 : rv ? 1 : .6; });
  surf(T.LEAF, 200, (x, y, i) => { let best = 0, q = 0; for (let k = 0; k < 2; k++) { const s = k ? 21.33 : 32, u = (x + k * 11) / s, v = (y + k * 7) / s, a = Math.floor(u), b = Math.floor(v), t = hs(a % (k ? 12 : 8), b % (k ? 12 : 8), k) * 6.28, dx = u - a - .5, dy = v - b - .5, c = dx * Math.cos(t) + dy * Math.sin(t), e = dy * Math.cos(t) - dx * Math.sin(t), f = 1 - Math.hypot(c * 1.7, e * 3.6); if (f > best) { best = f; q = hs(a, b, 3 + k); } } l = best > 0 ? .8 + q * .55 + best * .2 : .42; r = .7; h = best; });
  // windows: r = frame / dark glass, g = roughness, b = how much light comes through, a = how white it is
  { const o0 = T.WIN * N * N * 4; for (let c = 0; c < 8; c++) { const X = (c & 3) * 64, Y = (c >> 2) * 128, lx = [.5, .32, .5, .55, .6, .5, .45, .5][c], ly = [.42, .5, .6, .5, .4, .8, .5, .5][c]; for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const u = (x + .5) / 64, v = (y + .5) / 128, i = X + x + (Y + y) * N, eu = Math.min(u, 1 - u), ev = Math.min(v, 1 - v); let f = 0, e = 1, w = .5; const bar = (t, n, k) => Math.abs((t * n + .5) % 1 - .5) < k * n;
    if (c === 0 || c === 1) { f = eu < .07 || ev < .035 || Math.abs(v - .5) < .022 || bar(u, 2, .02) || bar(v, 4, .011) ? 1 : 0; e = .72 + .38 * Math.exp(-((u - lx) ** 2 * 5 + (v - ly) ** 2 * 9)); if (c === 0) { const k = .26 - .13 * smooth(.1, .8, v); if (eu < k) { e *= .5 + .22 * Math.abs(Math.sin(u * 60)); w = .3; } } else if (v < .42) { e *= .62; w = .62; } if (v > .82) e *= .72; }
    else if (c === 2) { const q = Math.abs((u * 4 + v * 7) % 1 - .5) > .43 || Math.abs((u * 4 - v * 7 + 8) % 1 - .5) > .43; f = eu < .075 || v > .97 ? 1 : q ? .32 : 0; e = (q ? .45 : .72 + hs(Math.floor(u * 4 + v * 7), Math.floor(u * 4 - v * 7 + 8)) * .3) * lerp(.72, 1.1, v); w = .42; }
    else if (c === 3) { f = eu < .055 || ev < .025 || bar(u, 4, .013) || bar(v, 7, .0065) || Math.abs(u - .5) < .025 ? 1 : 0; e = .78 + .16 * hs(Math.floor(u * 4), Math.floor(v * 7), 5) + .12 * v; w = .55; }
    else if (c === 4) { f = eu < .06 || v < .03 || Math.abs(u - .5) < .02 || Math.abs(v - .26) < .012 ? 1 : v > .8 ? .8 : 0; e = .9 + .15 * Math.exp(-((u - .6) ** 2 * 6 + (v - .4) ** 2 * 9)); w = .6; if (v > .56 && v < .8) { const s = Math.floor(u * 9); if (v > .6 + hs(s, 1) * .12) e *= .42; } }
    else if (c === 5) { const a = Math.atan2(1 - v, u * 2 - 1), q = Math.hypot(1 - v, u * 2 - 1); f = q > .93 || v > .975 || Math.abs(q - .42) < .03 || q > .42 && Math.abs((a / Math.PI * 6 + .5) % 1 - .5) < .055 / q ? 1 : 0; e = .98 - .2 * q; }
    else { const q = Math.hypot(u * 2 - 1, v * 2 - 1), a = Math.atan2(v * 2 - 1, u * 2 - 1); if (c === 6) { f = q > .8 ? 1 : 0; e = 1.05 - .3 * q; w = .5; } else { const s = Math.abs(((a / TAU + 1) * 8) % 1 - .5); f = q > .93 || Math.abs(q - .34) < .035 || q > .34 && s > .5 - .06 / q || q > .82 && s < .06 ? 1 : 0; e = 1 - .25 * q; w = .4; } }
    const g = (1 - f), o = o0 + i * 4; data[o] = clamp((f * .5 + g * (.05 + .05 * (1 - v) + (c < 2 && e < .6 ? .06 : 0))) * 255, 0, 255); data[o + 1] = (f > .5 ? .7 : .16) * 255; data[o + 2] = clamp(g * e * 215, 0, 255); data[o + 3] = w * 255; } } }
  const paint = (layer, fn) => { const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, N, N); fn(g); const d = g.getImageData(0, 0, N, N).data; let o = layer * N * N * 4; for (let i = 0; i < N * N * 4; i += 4) { data[o++] = d[i]; data[o++] = 150; data[o++] = d[i + 2]; data[o++] = 140; } };
  paint(T.SIGN, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 22px Georgia, "Times New Roman", serif'; SIGNS.forEach((s, i) => { g.fillStyle = 'rgb(34,0,20)'; g.fillRect(0, i * 32, N, 32); g.strokeStyle = 'rgb(120,0,50)'; g.lineWidth = 1.5; g.strokeRect(3, i * 32 + 3, N - 6, 26); g.fillStyle = 'rgb(235,0,190)'; g.fillText(s, N / 2, i * 32 + 17, N - 24); }); });
  // dial: ivory glass, black numerals. blue = light through it
  paint(T.CLOCK, g => { const c = N / 2; g.fillStyle = 'rgb(60,0,0)'; g.fillRect(0, 0, N, N); g.fillStyle = 'rgb(118,0,220)'; g.beginPath(); g.arc(c, c, 124, 0, TAU); g.fill(); g.strokeStyle = 'rgb(16,0,8)'; for (const [q, w] of [[122, 5], [96, 2], [58, 2]]) { g.lineWidth = w; g.beginPath(); g.arc(c, c, q, 0, TAU); g.stroke(); } g.fillStyle = 'rgb(14,0,6)'; for (let i = 0; i < 60; i++) { g.save(); g.translate(c, c); g.rotate(i * TAU / 60); g.fillRect(-1, -119, i % 5 ? 2 : 5, i % 5 ? 7 : 12); g.restore(); } g.font = '700 31px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; 'XII I II III IV V VI VII VIII IX X XI'.split(' ').forEach((s, i) => { g.save(); g.translate(c, c); g.rotate(i * TAU / 12); g.fillText(s, 0, -78, 44); g.restore(); }); });
  paint(T.CREST, g => { g.strokeStyle = 'rgb(128,0,0)'; g.fillStyle = 'rgb(128,0,0)'; g.lineWidth = 7; for (let i = 0; i < 4; i++) { const x = i * 64 + 32; g.beginPath(); g.arc(x, 208, 26, Math.PI, TAU); g.stroke(); g.beginPath(); g.arc(x - 13, 150, 13, 0, TAU); g.stroke(); g.beginPath(); g.arc(x + 13, 150, 13, 0, TAU); g.stroke(); g.fillRect(x - 3, 40, 6, 170); g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 13, 52); g.lineTo(x, 84); g.lineTo(x - 13, 52); g.fill(); g.fillRect(x - 35, 90, 6, 120); g.beginPath(); g.arc(x - 32, 86, 8, 0, TAU); g.fill(); } g.fillRect(0, 206, N, 14); g.fillRect(0, 236, N, 20); });
  void rng; void r; texture = new THREE.DataArrayTexture(data, N, N, 14); texture.format = THREE.RGBAFormat; texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true; return texture;
}

// ================================================================ materials
/** who lights a window: SRC.BAND + band id (life 0..1), SRC.CLOCK (the clock lamp), SRC.ON (always), SRC.FIN (finale.k), SRC.OWN (per mesh use) */
export const SRC = { BAND: 0, CLOCK: 4, ON: 5, FIN: 6, NEVER: 7 };
export function materials() {
  const uLv = { value: [0, 0, 0, 0, 0, 1, 0, 0] }, tex = { value: makeTexture() }, uWarm = { value: new THREE.Color(1.5, .8, .32) }, uPale = { value: new THREE.Color(1.45, 1.04, .62) };
  const patch = (mat, key, glass) => {
    patchMaterial(mat, { cutaway: true }); const base = mat.onBeforeCompile; mat.onBeforeCompile = sh => {
      base(sh); Object.assign(sh.uniforms, { uLv, uTexA: tex, uWarm, uPale });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; varying vec4 vFx; varying vec2 vTU; varying float vOn; uniform float uLv[8];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFx = aFx; vTU = uv; vOn = smoothstep(aFx.z, aFx.z+.06, uLv[int(aFx.y+.5)]);');
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uTexA; uniform vec3 uWarm, uPale; varying vec4 vFx; varying vec2 vTU; varying float vOn; vec4 lmT;');
      f = f.replace('#include <color_fragment>', `#include <color_fragment>
        float lay = floor(vFx.x+.5); lmT = texture(uTexA, vec3(vTU, lay));
        if (lay > 12.5 && lmT.r < .22) discard;
        bool pic = lay > 9.5 && lay < 12.5; diffuseColor.rgb *= pic ? lmT.r*2. : lay > 12.5 ? 1. : lmT.r*2.;`);
      f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lay > 12.5 ? .6 : lay > 11.5 ? 1. : lmT.g;').replace('#include <normal_fragment_maps>', `
        if (lay < 9.5) { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vTU), s1 = dFdy(vTU); vec3 a1 = cross(q1,normal), a0 = cross(normal,q0), tt = a1*s0.x+a0*s1.x, bb = a1*s0.y+a0*s1.y; float dt = max(dot(tt,tt),dot(bb,bb)); vec2 nn = (lmT.ba-.502)*2.; if (dt > 0.) normal = normalize(normal + (tt*nn.x+bb*nn.y)*inversesqrt(dt)*faceDirection); }`);
      f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vFx.w > 0.) totalEmissiveRadiance += ${glass ? 'uWarm*vFx.w*vOn' : 'mix(uWarm,uPale,lmT.a)*(lmT.b*lmT.b*1.2)*vFx.w*vOn'}; else totalEmissiveRadiance -= diffuseColor.rgb*uPale*vFx.w*vOn;`);
      sh.fragmentShader = f;
    }; mat.customProgramCacheKey = () => key; return mat;
  };
  const solid = patch(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0 }), 'lm_solid', false), glass = patch(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .2 }), 'lm_glass', true);
  return { solid, glass, levels: uLv.value, dispose() { solid.dispose(); glass.dispose(); } };
}

// ================================================================ colour
const memo = new Map(), _c = new THREE.Color();
/** linear rgb of a hex colour, times k */
export const col = (hex, k = 1) => { const key = hex + ':' + k; let c = memo.get(key); if (!c) { _c.set(hex); memo.set(key, c = [_c.r * k, _c.g * k, _c.b * k]); } return c; };
export const mixc = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ================================================================ mesher
const VX = CAM_V.x, VY = CAM_V.y, VZ = CAM_V.z;
export class Mesher {
  constructor(flip = false) { this.room = 256; this.P = new Float32Array(768); this.N = new Float32Array(768); this.C = new Float32Array(1024); this.U = new Float32Array(512); this.F = new Float32Array(1024); this.I = []; this.safe = 0; this.n = 0; this.flip = flip; this.all = false; this.cap = null; this.low = 0; this.fx = [0, 7, 0, 0]; this.clamped = 0; this.thin = false; this.alpha = null; }
  get empty() { return !this.I.length; }
  v(x, y, z, nx, ny, nz, c, u, w, l) {
    if (this.cap && !this.thin && y > this.low + this.safe) { const m = Math.max(1, this.cap(x, z)) + this.low; if (y > m) { if (y > m + .03) this.clamped++; y = m; } } const n = this.n++; if (n === this.room) this.grow(); let o = n * 3; const f = this.fx; this.P[o] = x; this.P[o + 1] = y; this.P[o + 2] = z; this.N[o] = nx; this.N[o + 1] = ny; this.N[o + 2] = nz; o = n * 4; this.C[o] = c[0]; this.C[o + 1] = c[1]; this.C[o + 2] = c[2]; this.C[o + 3] = this.alpha ?? 1; this.F[o] = l; this.F[o + 1] = f[1]; this.F[o + 2] = f[2]; this.F[o + 3] = f[3]; this.U[n * 2] = u; this.U[n * 2 + 1] = w; return n;
  }
  grow() { this.room *= 2; for (const k of ['P', 'N', 'C', 'U', 'F']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; } }
  /** window or glowing thing: until light() everything drawn belongs to it */
  lit(src, wake, gain) { this.fx = [0, src, wake, gain]; return this; }
  dark() { this.fx = [0, 7, 0, 0]; return this; }
  /** quad a b c d counter-clockwise from outside. uv: [u0,v0,u1,v1] (v down) for pictures, null = tiling in world units */
  quad(a, b, c, d, color, layer = 0, uv = null, ns = null) {
    let ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2]; if (Math.abs(ex) + Math.abs(ey) + Math.abs(ez) < 1e-5) { ex = c[0] - d[0]; ey = c[1] - d[1]; ez = c[2] - d[2]; } if (Math.abs(fx) + Math.abs(fy) + Math.abs(fz) < 1e-5) { fx = c[0] - b[0]; fy = c[1] - b[1]; fz = c[2] - b[2]; }
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l; if (!this.all && nx * VX + ny * VY + nz * VZ < .012) return;
    const p = [a, b, c, d], id = []; let tx = 1, tz = 0, bx = 0, by = 0, bz = -1; const s = 1 / SC[layer]; if (!uv) { const h = Math.hypot(nx, nz); if (h > .05) { tx = nz / h; tz = -nx / h; bx = -ny * nx / h; by = h; bz = -ny * nz / h; } }
    let q = uv; if (uv && this.flip && (layer === T.SIGN || layer === T.CLOCK)) q = [uv[2], uv[1], uv[0], uv[3]];
    for (let i = 0; i < 4; i++) { const v = p[i], n = ns ? ns[i] : null; const uu = q ? (i === 0 || i === 3 ? q[0] : q[2]) : (v[0] * tx + v[2] * tz) * s, vv = q ? (i < 2 ? q[3] : q[1]) : -(v[0] * bx + v[1] * by + v[2] * bz) * s; id.push(this.v(v[0], v[1], v[2], n ? n[0] : nx, n ? n[1] : ny, n ? n[2] : nz, color, uu, vv, layer)); }
    this.I.push(id[0], id[1], id[2], id[0], id[2], id[3]);
  }
  tri(a, b, c, color, layer = 0) { this.quad(a, b, c, c, color, layer); }
  /** convex polygon, counter-clockwise */
  poly(pts, color, layer = 0) { for (let i = 1; i < pts.length - 1; i += 2) this.quad(pts[0], pts[i], pts[i + 1], pts[Math.min(i + 2, pts.length - 1)], color, layer); }
  box(x0, y0, z0, x1, y1, z1, color, layer = 0, top = null, topLayer = null) {
    const q = [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]; this.quad(q[0], q[1], q[5], q[4], color, layer); this.quad(q[1], q[2], q[6], q[5], color, layer); this.quad(q[4], q[5], q[6], q[7], top || color, topLayer ?? layer); if (this.all) { this.quad(q[2], q[3], q[7], q[6], color, layer); this.quad(q[3], q[0], q[4], q[7], color, layer); }
  }
  /** upright turned body: prof = [[r, y], ...] from the bottom up; smooth round the axis, hard between the rings unless sm */
  lathe(x, z, prof, seg, color, layer = 0, o = {}) {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, S = []; for (let i = 0; i <= seg; i++) { const a = a0 + (a1 - a0) * i / seg + (o.turn || 0); S.push([Math.cos(a), Math.sin(a)]); }
    for (let k = 0; k < prof.length - 1; k++) { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], norm = j => { const A = prof[Math.max(0, j - 1)], B = prof[Math.min(prof.length - 1, j + 1)], dr = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; }, l = Math.hypot(r1 - r0, y1 - y0) || 1, f0 = o.sm ? norm(k) : [(y1 - y0) / l, (r0 - r1) / l], f1 = o.sm ? norm(k + 1) : f0; const c = Array.isArray(color[0]) ? color[k] : color;
      for (let i = 0; i < seg; i++) { const A = S[i], B = S[i + 1], n = (q, f) => [q[0] * f[0], f[1], q[1] * f[0]]; if (o.skip && o.skip(i, k)) continue; const ns = o.flat ? null : [n(B, f0), n(A, f0), n(A, f1), n(B, f1)]; if (o.uv) this.quad([x + B[0] * r0, y0, z + B[1] * r0], [x + A[0] * r0, y0, z + A[1] * r0], [x + A[0] * r1, y1, z + A[1] * r1], [x + B[0] * r1, y1, z + B[1] * r1], c, layer, o.uv(i, k), ns); else this.quad([x + B[0] * r0, y0, z + B[1] * r0], [x + A[0] * r0, y0, z + A[1] * r0], [x + A[0] * r1, y1, z + A[1] * r1], [x + B[0] * r1, y1, z + B[1] * r1], c, layer, null, ns); } }
  }
  cyl(x, z, y0, y1, r0, r1, seg, color, layer = 0, cap = null) { this.lathe(x, z, [[r0, y0], [r1, y1]], seg, color, layer); if (r1 > .01) this.disc(x, y1, z, r1, seg, cap || color, layer); }
  disc(x, y, z, r, seg, color, layer = 0) { const p = []; for (let i = 0; i < seg; i++) { const a = -TAU * i / seg; p.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]); } this.poly(p, color, layer); }
  /** rod between two points, two faces towards the camera */
  rod(a, b, w, color, layer = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; let sx = dy * VZ - dz * VY, sy = dz * VX - dx * VZ, sz = dx * VY - dy * VX; const l = Math.hypot(sx, sy, sz); if (l < 1e-6) return; const k = w / 2 / l; sx *= k; sy *= k; sz *= k; const h = w * .5, m = p => [p[0] + VX * h, p[1] + VY * h, p[2] + VZ * h], P = p => [p[0] + sx, p[1] + sy, p[2] + sz], Q = p => [p[0] - sx, p[1] - sy, p[2] - sz], c = this.all; this.all = true; this.quad(P(a), P(b), m(b), m(a), color, layer); this.quad(m(a), m(b), Q(b), Q(a), color, layer); this.all = c;
  }
  /** round bar or tube between two points in any direction */
  tube(a, b, r0, r1, seg, color, layer = 0, cap = false) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(v => v / l), h = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]; const q = Math.hypot(...u); u = u.map(v => v / q); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]], S = []; for (let i = 0; i <= seg; i++) { const t = TAU * i / seg, c = Math.cos(t), s = Math.sin(t); S.push([u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]); } const at = (p, n, r) => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
    for (let i = 0; i < seg; i++) this.quad(at(a, S[i], r0), at(a, S[i + 1], r0), at(b, S[i + 1], r1), at(b, S[i], r1), color, layer, null, [S[i], S[i + 1], S[i + 1], S[i]]); if (cap) this.poly(S.slice(0, seg).map(n => at(b, n, r1)), color, layer);
  }
  /** closed box solid with a black floor: walls on all four sides, no top */
  walls(x0, y0, z0, x1, y1, z1, color, layer) { const a = this.all; this.all = true; const q = [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], u = q.map(p => [p[0], y1, p[2]]); for (let i = 0; i < 4; i++) this.quad(q[i], q[(i + 1) % 4], u[(i + 1) % 4], u[i], color, layer); this.all = a; }
  /** face frame: u to the right, y up, d outward. side 'z': the plane z = c, 'x': the plane x = c (then u = -z) */
  face(side, c) { const M = this, P = side === 'z' ? (u, y, d = 0) => [u, y, c + d] : (u, y, d = 0) => [c + d, y, -u]; return {
    side, c, P, rect: (u0, y0, u1, y1, d, color, layer = 0, uv = null) => M.quad(P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d), color, layer, uv),
    slab: (u0, y0, u1, y1, d0, d1, color, layer = 0, top = null) => { M.quad(P(u0, y0, d1), P(u1, y0, d1), P(u1, y1, d1), P(u0, y1, d1), color, layer); M.quad(P(u0, y1, d1), P(u1, y1, d1), P(u1, y1, d0), P(u0, y1, d0), top || color, layer); M.quad(P(u1, y0, d1), P(u1, y0, d0), P(u1, y1, d0), P(u1, y1, d1), color, layer); M.quad(P(u0, y0, d0), P(u0, y0, d1), P(u0, y1, d1), P(u0, y1, d0), color, layer); },
    /** window picture */ cell: (u0, y0, u1, y1, d, k, color) => { const e = .006, a = (k & 3) / 4 + e, b = (k >> 2) / 2 + e; M.quad(P(u0, y0, d), P(u1, y0, d), P(u1, y1, d), P(u0, y1, d), color, T.WIN, [a, b, a + .25 - 2 * e, b + .5 - 2 * e]); },
    /** half round light over a window: r radius, k = rise factor (1 = round, more = pointed) */
    fan: (u, y, r, d, color, k = 1, cellK = WIN.FAN, seg = 8) => { const X = (cellK & 3) / 4, Y = (cellK >> 2) / 2, q = t => { const a = Math.PI * t, c = -Math.cos(a), s = Math.sin(a); return k > 1 ? [c, Math.sqrt(Math.max(0, 1 - ((Math.abs(c) + (k - 1) * 1.2) / (1 + (k - 1) * 1.2)) ** 2)) / Math.sqrt(1 - ((k - 1) * 1.2 / (1 + (k - 1) * 1.2)) ** 2) * k] : k < 1 ? [t * 2 - 1, k * (1 - (t * 2 - 1) ** 2)] : [c, s]; }, uvOf = k < 1 ? p => [(cellK === WIN.FAN ? .75 : X) + .006 + (p[0] * .5 + .5) * .238, .3 - p[1] * .2] : p => [X + .006 + (p[0] * .5 + .5) * .238, Y + .494 - p[1] / Math.max(1, k) * .488], f = M.fx, col_ = color; void f; const pts = []; for (let i = 0; i <= seg; i++) pts.push(q(i / seg)); const o = [0, 0], id = p => { const w = uvOf(p), v = P(u + p[0] * r, y + p[1] * r, d), n = P(0, 0, 1), z = P(0, 0, 0); return M.v(v[0], v[1], v[2], n[0] - z[0], n[1] - z[1], n[2] - z[2], col_, w[0], w[1], T.WIN); }, c0 = id(o), ids = pts.map(id); for (let i = 0; i < seg; i++) M.I.push(c0, ids[i + 1], ids[i]); return pts.map(p => [u + p[0] * r, y + p[1] * r]); },
    /** raised band along a polyline of [u, y] (arch mouldings): w wide outward */
    band: (pts, w, d0, d1, color, layer = 0) => { const n = pts.length, off = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [p[0] - y / l * w, p[1] + x / l * w]; }); for (let i = 0; i < n - 1; i++) { const a = pts[i], b = pts[i + 1], c = off[i + 1], e = off[i]; M.quad(P(a[0], a[1], d1), P(b[0], b[1], d1), P(c[0], c[1], d1), P(e[0], e[1], d1), color, layer); M.quad(P(e[0], e[1], d1), P(c[0], c[1], d1), P(c[0], c[1], d0), P(e[0], e[1], d0), color, layer); M.quad(P(b[0], b[1], d1), P(a[0], a[1], d1), P(a[0], a[1], d0), P(b[0], b[1], d0), color, layer); } },
  }; }
  build() { const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a.slice(0, this.n * k), k)); f('position', this.P, 3); f('normal', this.N, 3); f('color', this.C, 4); f('uv', this.U, 2); f('aFx', this.F, 4); g.setIndex(this.I); g.computeBoundingSphere(); return g; }
}

// ================================================================ the level in N space
const OWN = new Set(['glasshouse', 'station', 'chapel']);
/** a view of the level data with x and z swapped back in mirrored districts, plus the exact height limit */
export function nspace(level) {
  const W = level.axis === 'W', r = o => W ? { ...o, x0: o.z0, x1: o.z1, z0: o.x0, z1: o.x1 } : o, p = o => W ? { ...o, x: o.z, z: o.x, nx: o.nz, nz: o.nx } : o;
  const lots = level.lots.map(l => { if (!W) return l; const q = { ...r(l), nx: l.nz, nz: l.nx, hs: [], hm: [] }; for (let j = 0; j < l.nx; j++) for (let i = 0; i < l.nz; i++) { q.hs.push(l.hs[j + i * l.nx]); q.hm.push(l.hm[j + i * l.nx]); } return q; });
  const zones = [...level.walk, ...level.outer, ...level.floors.filter(f => f.kind === 'pit')].map(r), walk = [...level.walk, ...level.outer].map(r), D = Math.SQRT2;
  /** exact form of level.maxH for the rectangle of a lot */
  const capFor = l => { const zs = zones.filter(a => a.x0 < l.x1 && a.z0 < l.z1 && Math.max(l.x0 - a.x1, l.z0 - a.z1, 0) < 22 * .7072), X1 = l.x1 - .002, Z1 = l.z1 - .002; return (x, z) => { let m = 99; x = clamp(x, l.x0, X1); z = clamp(z, l.z0, Z1); for (const a of zs) { const t = Math.max(0, x - a.x1, z - a.z1), e = Math.min(x - a.x0, z - a.z0); if (t < e) { const s = t * D; if (s < 21.6 && s * SLOPE + .7 < m) m = s * SLOPE + .7; } } return m; }; };
  for (const l of lots) if (OWN.has(l.kind) && !l.front) { const c = l.cap = capFor(l), w = (l.x1 - l.x0) / l.nx, d = (l.z1 - l.z0) / l.nz; const dr = level.doors.filter(q => q.lot === l.id).map(p); l.hs = l.hs.map((h, n) => { const x = l.x0 + n % l.nx * w, z = l.z0 + (n / l.nx | 0) * d; let m = 99; const low = dr.some(q => q.x > x - .9 && q.x < x + w + .9 && q.z > z - .9 && q.z < z + d + .9) ? 1 : 0; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) m = Math.min(m, c(x + .01 + (w - .02) * i / 4, z + .01 + (d - .02) * j / 4)); return Math.max(low, Math.min(h, Math.floor((m + .25) / 3.3))); }); }
  const open = (x, z) => { for (const a of walk) if (x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1) return true; return false; };
  /** height over the ground of whatever stands at x,z in another lot (0 = open or low) */
  const over = (x, z, not) => { for (const l of lots) if (l !== not && x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1) { if (l.low) return 0; const i = clamp((x - l.x0) / (l.x1 - l.x0) * l.nx | 0, 0, l.nx - 1), j = clamp((z - l.z0) / (l.z1 - l.z0) * l.nz | 0, 0, l.nz - 1), h = l.hs[i + j * l.nx]; return h ? h * 3.3 + (l.y || 0) : 0; } return 0; };
  return { W, lots, capFor, open, over, bands: level.bands.map(r), doors: level.doors.map(p), decor: level.decor.map(p), lamps: level.lamps.map(l => W ? { ...l, x: l.z, z: l.x, wall: l.wall && [l.wall[1], l.wall[0]] } : l), tower: level.tower && p(r(level.tower)), rect: r };
}
