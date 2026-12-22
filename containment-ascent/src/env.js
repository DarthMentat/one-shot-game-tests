// Architectural shell: floors, walls, slab skirts, stairs, doors, decor, hazards.
// One merged lit mesh per room group (trim-sheet textured), one floor, one decal, one puddle and one unlit mesh.
import { THREE, patchMaterial, uniforms, RNG, TAU, clamp, lerp, smooth } from './shared.js';

const TW = 1024, PXM = 100, SHEET = TW / PXM; // every texture is 1024 px = 10.24 m
const T = .4; // wall thickness

// ---------------------------------------------------------------- noise
let NZ = null;
function initNoise() {
  if (NZ) return; const f = new Float32Array(TW * TW), rng = new RNG(77);
  for (const [P, amp] of [[4, 1], [8, .8], [16, .6], [32, .42], [64, .26], [128, .14]]) {
    const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = (rng.next() - .5) * 2 * amp;
    const x0 = new Uint16Array(TW), x1 = new Uint16Array(TW), xf = new Float32Array(TW);
    for (let x = 0; x < TW; x++) { const q = x * P / TW, i = q | 0, t = q - i; x0[x] = i; x1[x] = (i + 1) % P; xf[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < TW; y++) {
      const a = x0[y] * P, b = x1[y] * P, t = xf[y], o = y * TW;
      for (let x = 0; x < TW; x++) { const i = x0[x], j = x1[x], u = xf[x], p = g[a + i] + (g[a + j] - g[a + i]) * u, q = g[b + i] + (g[b + j] - g[b + i]) * u; f[o + x] += p + (q - p) * t; }
    }
  }
  NZ = new Uint8Array(TW * TW); for (let i = 0; i < f.length; i++) NZ[i] = clamp(128 + f[i] * 92, 0, 255);
}
const nz = (x, y, s = 1) => NZ[((y * s & 1023) << 10) | (x * s & 1023)] / 255;

// ---------------------------------------------------------------- 2D painting (albedo + [height, roughness, metal])
const rgb = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const css = (c, a = 1) => `rgba(${clamp(c[0], 0, 255) | 0},${clamp(c[1], 0, 255) | 0},${clamp(c[2], 0, 255) | 0},${a})`;
const RUST = [104, 62, 38], BLACK = [12, 13, 15];

function mkCtx(w = TW, h = TW) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); }

class Paint {
  constructor(wrapY) { this.a = mkCtx(); this.h = mkCtx(); this.wrapY = wrapY; }
  each(x0, y0, x1, y1, fn) {
    const xs = [0], ys = [0]; if (x0 < 0) xs.push(TW); if (x1 > TW) xs.push(-TW); if (this.wrapY) { if (y0 < 0) ys.push(TW); if (y1 > TW) ys.push(-TW); }
    if (xs.length + ys.length === 2) { fn(); return; }
    for (const ox of xs) for (const oy of ys) { this.a.save(); this.h.save(); this.a.translate(ox, oy); this.h.translate(ox, oy); fn(); this.a.restore(); this.h.restore(); }
  }
  clip(x, y, w, h, fn) { for (const c of [this.a, this.h]) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); } fn(); this.a.restore(); this.h.restore(); }
  rect(x, y, w, h, col, H, al = 1, hal = al) { this.each(x, y, x + w, y + h, () => { if (col) { this.a.fillStyle = css(col, al); this.a.fillRect(x, y, w, h); } if (H) { this.h.fillStyle = css(H, hal); this.h.fillRect(x, y, w, h); } }); }
  /** plate with a lit top-left edge and dark lower-right edge */
  plate(x, y, w, h, col, H, e = 3) { this.rect(x, y, w, h, mul(col, 1.18), H); this.rect(x + e, y + e, w - e, h - e, mul(col, .78), H); this.rect(x + e, y + e, w - 2 * e, h - 2 * e, col, H); }
  dot(x, y, r, col, H, al = 1) { this.each(x - r, y - r, x + r, y + r, () => { if (col) { this.a.fillStyle = css(col, al); this.a.beginPath(); this.a.arc(x, y, r, 0, TAU); this.a.fill(); } if (H) { this.h.fillStyle = css(H, al); this.h.beginPath(); this.h.arc(x, y, r, 0, TAU); this.h.fill(); } }); }
  bolt(x, y, r, col, h = 205) { this.dot(x + r * .4, y + r * .5, r * 1.25, mul(col, .5), null, .8); this.dot(x, y, r, mul(col, 1.22), [h, 150, 90]); }
  line(pts, w, col, H, al = 1) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    this.each(x0 - w, y0 - w, x1 + w, y1 + w, () => { for (const [c, s] of [[this.a, col], [this.h, H]]) { if (!s) continue; c.strokeStyle = css(s, al); c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); } });
  }
  crack(rng, x, y, len, w, dir = rng.range(0, TAU)) {
    const pts = [[x, y]]; let a = dir; const n = Math.max(3, len / 16 | 0);
    for (let i = 0; i < n; i++) { a += rng.range(-.7, .7); x += Math.cos(a) * 16; y += Math.sin(a) * 16; pts.push([x, y]); if (w > 2.4 && rng.chance(.16)) this.crack(rng, x, y, len * .4, w * .6, a + rng.pick([-1, 1]) * rng.range(.6, 1.2)); }
    this.line(pts.map(p => [p[0] + 1.6, p[1] + 1.6]), w * .8, [190, 190, 185], null, .16); this.line(pts, w, BLACK, [50, 230, 0], .85);
  }
  soft(rng, x, y, r, col, al, H = null) { // irregular soft blotch
    for (let i = 0; i < 5; i++) { const px = x + rng.range(-.5, .5) * r, py = y + rng.range(-.5, .5) * r, q = r * rng.range(.35, .8);
      this.each(px - q, py - q, px + q, py + q, () => { for (const [c, s] of [[this.a, col], [this.h, H]]) { if (!s) continue; const g = c.createRadialGradient(px, py, 0, px, py, q); g.addColorStop(0, css(s, al)); g.addColorStop(.6, css(s, al * .7)); g.addColorStop(1, css(s, 0)); c.fillStyle = g; c.fillRect(px - q, py - q, q * 2, q * 2); } }); }
  }
  scratches(rng, n, col, len = 90) { for (let i = 0; i < n; i++) { const x = rng.range(0, TW), y = rng.range(0, TW), a = rng.range(0, TAU), l = rng.range(.3, 1) * len, b = rng.range(-.5, .5); this.line([[x, y], [x + Math.cos(a) * l * .5, y + Math.sin(a) * l * .5], [x + Math.cos(a + b) * l, y + Math.sin(a + b) * l]], rng.range(1.5, 3), col, null, rng.range(.12, .32)); } }
  /** worn painted band: solid paint with chips knocked out in `under` */
  band(rng, x, y, w, h, col, under, al = .75) {
    this.rect(x, y, w, h, col, null, al); const n = w * h / 260;
    for (let i = 0; i < n; i++) { const px = x + rng.next() * w, py = y + rng.next() * h; if (nz(px, py, 2) < .47) continue; const cw = rng.range(4, 16), ch = rng.range(3, 9); this.rect(Math.max(x, px - cw / 2), Math.max(y, py - ch / 2), Math.min(cw, x + w - px + cw / 2), Math.min(ch, y + h - py + ch / 2), under, null, .8); }
  }
}

/** Turns painted canvases into { map, normalMap, ormMap }: normals from height, cavity dirt, edge wear, rust, macro tone. */
function compose(p, o) {
  const W = TW, M = W - 1, A = p.a.getImageData(0, 0, W, W).data, Hs = p.h.getImageData(0, 0, W, W).data;
  const hh = new Int16Array(W * W); for (let i = 0, j = 0; i < hh.length; i++, j += 4) hh[i] = Hs[j];
  const C = new Uint8Array(W * W * 4), N = new Uint8Array(W * W * 4), R = new Uint8Array(W * W * 4);
  const { nrm = .018, bump = .1, tone = .3, tone2 = .16, cav = 1.5, wear = 1.1, rust = 0, rustThr = .56, grime = [30, 30, 28], grimeK = .35, rustC = RUST } = o;
  for (let y = 0; y < W; y++) {
    const yo = y * W, yu = ((y - 1) & M) * W, yd = ((y + 1) & M) * W, y5 = ((y - 5) & M) * W, y6 = ((y + 5) & M) * W, n2o = ((y * 4 + 371) & M) << 10, n2p = ((y * 4 + 375) & M) << 10, n3o = ((y + 517) & M) << 10;
    for (let x = 0; x < W; x++) {
      const i = yo + x, j = i << 2, h0 = hh[i], xl = (x - 1) & M, xr = (x + 1) & M, x4 = (x * 4 + 113) & M;
      const n1 = NZ[i], n2 = NZ[n2o + x4], n3 = NZ[n3o + ((x + 291) & M)];
      const nx = -(hh[yo + xr] - hh[yo + xl] + (NZ[n2o + ((x4 + 4) & M)] - n2) * bump) * nrm, ny = -(hh[yd + x] - hh[yu + x] + (NZ[n2p + x4] - n2) * bump) * nrm;
      const q = 127 / Math.sqrt(nx * nx + ny * ny + 1); N[j] = 128 + nx * q; N[j + 1] = 128 + ny * q; N[j + 2] = 128 + q; N[j + 3] = 255;
      const cv = (h0 * 4 - hh[yo + ((x + 5) & M)] - hh[yo + ((x - 5) & M)] - hh[y6 + x] - hh[y5 + x]) / 1020;
      let k = 1 + (n1 - 128) / 128 * tone + (n2 - 128) / 128 * tone2; k *= cv > 0 ? 1 + cv * wear : Math.max(.25, 1 + cv * cav);
      let r = A[j] * k, g = A[j + 1] * k, b = A[j + 2] * k, ro = Hs[j + 1] + (n2 - 128) * .28, me = Hs[j + 2];
      let gr = (n3 / 255 - .5 - cv * .9) * 3.2; if (gr > 0) { if (gr > 1) gr = 1; gr *= grimeK; r += (grime[0] - r) * gr; g += (grime[1] - g) * gr; b += (grime[2] - b) * gr; ro += (225 - ro) * gr; }
      if (rust > 0 && me > 8) { let s = ((n1 * .55 + n2 * .45) / 255 - rustThr - cv * .5) * 7; if (s > 0) { if (s > 1) s = 1; s *= rust; const v = .65 + n2 / 255 * .75; r += (rustC[0] * v - r) * s; g += (rustC[1] * v - g) * s; b += (rustC[2] * v - b) * s; ro += (232 - ro) * s; me *= 1 - s; } }
      C[j] = r > 255 ? 255 : r; C[j + 1] = g > 255 ? 255 : g; C[j + 2] = b > 255 ? 255 : b; C[j + 3] = 255;
      R[j] = 255; R[j + 1] = ro > 255 ? 255 : ro < 12 ? 12 : ro; R[j + 2] = me; R[j + 3] = 255;
    }
  }
  return { map: mkTex(C, true), normalMap: mkTex(N, false), ormMap: mkTex(R, false) };
}
function mkTex(data, srgb, w = TW, h = TW) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- floor textures per theme
const FLOORS = {
  vault(p, D, rng) {
    const { con, met, acc } = D; p.rect(0, 0, TW, TW, mul(met, .3), [40, 220, 20]);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * 256, y = j * 256;
      if (rng.chance(.58)) { // riveted steel
        const sp = rng.pick([[1, 1], [2, 1], [1, 2], [2, 2]]), w = 256 / sp[0], h = 256 / sp[1];
        for (let a = 0; a < sp[0]; a++) for (let b = 0; b < sp[1]; b++) {
          const c = mul(mix(met, con, rng.range(0, .3)), rng.range(.8, 1.22)), px = x + a * w + 3, py = y + b * h + 3, pw = w - 6, ph = h - 6;
          p.plate(px, py, pw, ph, c, [rng.range(128, 146), rng.range(125, 165), 85], 4);
          const nx = Math.round(pw / 42), ny = Math.round(ph / 42); for (let q = 0; q <= nx; q++) { const bx = px + 15 + (pw - 30) * q / nx; p.bolt(bx, py + 15, 5, c); p.bolt(bx, py + ph - 15, 5, c); } for (let q = 1; q < ny; q++) { const by = py + 15 + (ph - 30) * q / ny; p.bolt(px + 15, by, 5, c); p.bolt(px + pw - 15, by, 5, c); }
          if (rng.chance(.35)) for (let q = 0; q < 5; q++) p.rect(px + pw * .22, py + ph * (.26 + q * .11), pw * .56, 7, mul(c, 1.12), [176, 140, 90], .85, 1);
        }
      } else { // stained slab
        const c = mul(con, rng.range(.92, 1.2)); p.plate(x + 4, y + 4, 248, 248, c, [122, 225, 0], 4);
        if (rng.chance(.6)) p.rect(x + 126, y + 6, 4, 244, mul(c, .55), [80, 230, 0]); if (rng.chance(.5)) p.rect(x + 6, y + 126, 244, 4, mul(c, .55), [80, 230, 0]);
        for (let q = 0; q < 3; q++) p.crack(rng, x + rng.range(30, 226), y + rng.range(30, 226), rng.range(60, 150), 3);
        if (rng.chance(.5)) { p.dot(x + 64, y + 64, 20, mul(c, .5), [70, 200, 30]); p.dot(x + 64, y + 64, 13, mul(met, 1.2), [150, 150, 90]); p.dot(x + 64, y + 64, 6, BLACK, [60, 200, 30]); }
      }
    }
    p.band(rng, 0, 268, TW, 20, acc, mul(met, .9)); p.band(rng, 0, 296, TW, 7, acc, mul(met, .9)); p.band(rng, 780, 0, 14, TW, acc, mul(met, .9), .6);
    return { rust: .75, rustThr: .57, tone: .3 };
  },
  flooded(p, D, rng, v) {
    const { con, met, acc } = D; const mortar = mul(con, .62); p.rect(0, 0, TW, TW, mortar, [70, 215, 0]);
    const s = 32, tile = mix(con, v ? [150, 156, 140] : [130, 152, 150], .42);
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      const x = i * s, y = j * s, m = nz(x + 16, y + 16, 1); if (m > .67 || (m > .6 && rng.chance(.5))) continue;
      const bd = (i % 16 === 0 || j % 16 === 0), wet = nz(x + 400, y + 100, 1); let c = mul(bd ? mix(tile, acc, .3) : tile, rng.range(.84, 1.12) * (bd ? .72 : 1)); if (rng.chance(.05)) c = mul(c, .7); if (wet > .56) c = mul(c, .74);
      const h = rng.range(124, 138); p.rect(x + 2, y + 2, s - 3, s - 3, c, [h, wet > .56 ? 70 : rng.range(115, 180), 0]); p.rect(x + 2, y + 2, s - 3, 2, mul(c, 1.2), null);
      if (rng.chance(.07)) { const a = rng.range(6, 26); p.line([[x + a, y + 3], [x + 30 - a * .5, y + 29]], 2.5, mortar, [80, 200, 0]); } if (rng.chance(.05)) { p.a.fillStyle = css(mortar); p.h.fillStyle = css([74, 220, 0]); for (const c2 of [p.a, p.h]) { c2.beginPath(); c2.moveTo(x + 1, y + 1); c2.lineTo(x + rng.range(12, 26), y + 1); c2.lineTo(x + 1, y + rng.range(12, 26)); c2.fill(); } }
    }
    for (const [x, y] of [[288, 224], [800, 672]]) { p.rect(x - 6, y - 6, 76, 76, mul(met, .5), [84, 150, 60]); p.plate(x, y, 64, 64, mul(met, 1.05), [130, 140, 90], 4); for (let q = 0; q < 5; q++) p.rect(x + 9, y + 9 + q * 10, 46, 5, BLACK, [20, 200, 0]); p.soft(rng, x + 32, y + 32, 90, [22, 30, 27], .34, [128, 90, 0]); }
    p.rect(0, 480, TW, 34, mul(met, .45), [78, 150, 60]); for (let q = 0; q < 64; q++) p.rect(q * 16 + 2, 485, 9, 24, mul(met, rng.range(.95, 1.2)), [128, 140, 90]);
    for (let q = 0; q < 7; q++) p.soft(rng, rng.range(0, TW), rng.range(0, TW), rng.range(60, 130), v ? [44, 52, 30] : [30, 46, 40], .42); for (let q = 0; q < 7; q++) p.crack(rng, rng.range(0, TW), rng.range(0, TW), rng.range(120, 300), 3.6);
    return { rust: .6, tone: .24, tone2: .1, grime: [24, 34, 28], grimeK: .5 };
  },
  genetics(p, D, rng, v) {
    const { con, met, acc } = D; const base = mix(con, [150, 152, 150], .3); p.rect(0, 0, TW, TW, mul(con, .4), [60, 220, 0]);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = i * 128, y = j * 128, alt = v ? (i + j) % 2 : ((i >> 1) + (j >> 1)) % 2, gone = nz(x + 64, y + 200, 1) > .7;
      if (gone) { const c = mul(con, .62); p.rect(x, y, 128, 128, c, [92, 235, 0]); for (let q = 0; q < 7; q++) p.soft(rng, x + rng.range(20, 108), y + rng.range(20, 108), rng.range(12, 30), mul(c, rng.pick([.68, .8, 1.2])), .5, [84, 235, 0]); if (rng.chance(.5)) p.crack(rng, x + 64, y + 64, 90, 2.6); continue; }
      const c = mul(base, (alt ? .8 : 1) * rng.range(.93, 1.07)); p.plate(x + 1.5, y + 1.5, 125, 125, c, [128, rng.range(105, 150), 0], 2.5);
      if (rng.chance(.12)) p.crack(rng, x + rng.range(20, 100), y + rng.range(20, 100), 70, 2.6);
    }
    p.band(rng, 0, 392, TW, 18, acc, base, .8); p.band(rng, 0, 418, TW, 6, acc, base, .8); p.band(rng, 646, 0, 18, TW, acc, base, .8);
    for (const [x, y] of [[192, 640], [832, 128]]) { p.plate(x + 4, y + 4, 120, 120, mul(met, .9), [138, 130, 90], 4); for (let q = 0; q < 8; q++) p.rect(x + 16, y + 17 + q * 12, 96, 6, BLACK, [30, 200, 0]); }
    for (let q = 0; q < 16; q++) { const x = rng.range(0, TW), y = rng.range(0, TW), r = rng.range(30, 80), a = rng.range(0, TAU), pts = []; for (let i = 0; i < 6; i++) pts.push([x + Math.cos(a + i * .22) * r, y + Math.sin(a + i * .22) * r]); p.line(pts, rng.range(3, 7), [34, 34, 36], [128, 190, 0], .3); }
    for (let q = 0; q < 8; q++) p.soft(rng, rng.range(0, TW), rng.range(0, TW), rng.range(50, 120), q % 3 ? [48, 45, 42] : [66, 40, 44], .4, [128, 200, 0]);
    return { tone: .2, tone2: .1, rust: .4, grime: [44, 42, 40], grimeK: .5 };
  },
  reactor(p, D, rng, v) {
    const { con, met, acc } = D; p.rect(0, 0, TW, TW, mul(met, .22), [30, 220, 20]);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
      const x = i * 256 + (j & 1) * 128, y = j * 128, k = rng.next();
      if (k < .24) { // open grating over darkness
        p.rect(x + 3, y + 3, 250, 122, mul(met, .16), [20, 220, 0]); for (let q = 0; q < 17; q++) p.rect(x + 6 + q * 15, y + 4, 6, 120, mul(met, .95), [126, 160, 90]); for (let q = 0; q < 3; q++) p.rect(x + 4, y + 30 + q * 31, 248, 5, mul(met, 1.05), [138, 160, 90]); p.rect(x + 3, y + 3, 250, 7, mul(met, 1.15), [140, 150, 90]); p.rect(x + 3, y + 118, 250, 7, mul(met, .85), [140, 150, 90]);
      } else if (k < .36) { const c = mul(con, rng.range(.85, 1.05)); p.plate(x + 3, y + 3, 250, 122, c, [118, 230, 0], 3); p.crack(rng, x + 40, y + 60, 160, 3); }
      else { const c = mul(met, rng.range(.76, 1.14)); p.plate(x + 3, y + 3, 250, 122, c, [128, rng.range(120, 160), 95], 3);
        const d = 22; for (let b = 0; b < 5; b++) for (let a = 0; a < 11; a++) { const px = x + 18 + a * d, py = y + 19 + b * d, s = (a + b) & 1 ? 6 : -6; p.line([[px - 6, py - s], [px + 6, py + s]], 5, mul(c, 1.24), [178, 125, 95], .85); }
        for (const [a, b] of [[12, 12], [244, 12], [12, 116], [244, 116]]) p.bolt(x + a, y + b, 5, c); }
    }
    for (const y of [256, 768]) { p.band(rng, 0, y - 12, TW, 24, v ? mul(acc, .95) : acc, mul(met, .7), .75); for (let q = 0; q < 32; q++) { const x = q * 32; for (let s = 0; s < 6; s++) p.rect(x + s * 3, y - 12 + s * 4, 14, 4, BLACK, null, .72); } }
    for (let q = 0; q < 9; q++) p.soft(rng, rng.range(0, TW), rng.range(0, TW), rng.range(50, 130), [16, 14, 12], .62, [128, 60, 60]);
    return { rust: .8, rustThr: .58, rustC: [78, 56, 42], tone: .34, grime: [36, 28, 20], grimeK: .45 };
  },
  admin(p, D, rng, v) {
    const { con, met, acc } = D; p.rect(0, 0, TW, TW, mul(con, .42), [70, 225, 0]);
    if (!v) { // scuffed linoleum + terrazzo strips
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 128, y = j * 128, dk = (i + j) & 1, c = mul(dk ? mix(con, [70, 78, 90], .5) : mix(con, [150, 146, 134], .35), rng.range(.92, 1.08));
        if (nz(x + 50, y + 90, 1) > .7) { p.rect(x, y, 128, 128, mul(con, .55), [88, 235, 0]); for (let q = 0; q < 6; q++) p.soft(rng, x + rng.range(20, 108), y + rng.range(20, 108), rng.range(12, 30), mul(con, rng.pick([.4, .48, .68])), .5); continue; }
        p.plate(x + 1, y + 1, 126, 126, c, [128, rng.range(110, 150), 0], 2); for (let q = 0; q < 26; q++) p.rect(x + rng.range(3, 118), y + rng.range(3, 118), rng.range(3, 7), rng.range(3, 6), mul(c, rng.pick([.76, 1.16, 1.2])), null, .6); }
      p.band(rng, 0, 500, TW, 24, acc, con, .75); p.rect(0, 495, TW, 4, [120, 108, 80], [140, 120, 90]); p.rect(0, 525, TW, 4, [120, 108, 80], [140, 120, 90]);
    } else { // quarter-turned carpet tiles + stone border
      const A = mix(acc, [84, 80, 78], .66), B = mix(con, [70, 74, 82], .62);
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const x = i * 64, y = j * 64, t = (i + j) & 1, bd = j % 8 === 0;
        if (nz(x + 20, y + 300, 1) > .69) { p.rect(x, y, 64, 64, mul(con, .62), [96, 235, 0]); continue; }
        const c = mul(bd ? A : B, rng.range(.86, 1.14) * (t ? 1.1 : .92)); p.rect(x + 1, y + 1, 62, 62, c, [128, 238, 0]); for (let q = 0; q < 5; q++) t ? p.rect(x + 5 + q * 12, y + 2, 5, 60, mul(c, .9), [120, 240, 0]) : p.rect(x + 2, y + 5 + q * 12, 60, 5, mul(c, .9), [120, 240, 0]); if (rng.chance(.06)) p.rect(x + 38, y + 40, 24, 22, mul(c, 1.3), [160, 230, 0]); }
      p.rect(704, 0, 128, TW, mul(con, .5), [100, 210, 0]); for (let j = 0; j < 8; j++) { const c = mul(mix(con, [150, 144, 130], .3), rng.range(.92, 1.08)); p.plate(706, j * 128 + 1, 124, 126, c, [130, 125, 0], 3); for (let q = 0; q < 22; q++) p.rect(rng.range(708, 822), j * 128 + rng.range(4, 118), rng.range(3, 8), rng.range(3, 6), mul(c, rng.pick([.72, 1.18])), null, .6); }
    }
    for (let q = 0; q < 9; q++) p.soft(rng, rng.range(0, TW), rng.range(0, TW), rng.range(50, 120), [46, 42, 36], .4); for (let q = 0; q < 5; q++) p.crack(rng, rng.range(0, TW), rng.range(0, TW), rng.range(90, 220), 3);
    return { tone: .22, tone2: .1, rust: .3, grime: [50, 46, 38], grimeK: .45 };
  },
};

// ---------------------------------------------------------------- trim sheet (tiles in u; horizontal bands in v; metres)
const B = { P: { y: 0, h: 1.8 }, C: { y: 1.8, h: 1.1 }, K: { y: 2.9, h: 1.7 }, M: { y: 4.6, h: .9 }, R: { y: 5.5, h: .6 }, T: { y: 6.1, h: .4 }, Z: { y: 6.5, h: .3 }, G: { y: 6.8, h: .5 }, O: { y: 7.3, h: .8 }, W: { y: 8.1, h: .5 }, N: { y: 8.6, h: .8 }, D: { y: 9.4, h: .84 } };
const CELL = 170; // panel cell width in px, 6 cells

const PANELS = {
  vault(p, D, rng, x, i) {
    const c = mul(D.met, rng.range(.9, 1.15)); p.rect(x, 0, CELL, 180, mul(c, .4), [70, 200, 60]);
    const split = i % 3 === 0 ? [[3, 3, 164, 84], [3, 91, 164, 86]] : i % 3 === 1 ? [[3, 3, 164, 174]] : [[3, 3, 80, 174], [87, 3, 80, 174]];
    for (const [a, b, w, h] of split) { const k = mul(c, rng.range(.88, 1.14)); p.plate(x + a, b, w, h, k, [135, rng.range(130, 170), 90], 4); const nx = Math.round(w / 32), ny = Math.round(h / 32); for (let q = 0; q <= nx; q++) for (const yy of [b + 11, b + h - 11]) p.bolt(x + a + 11 + (w - 22) * q / nx, yy, 4.5, k); for (let q = 1; q < ny; q++) for (const xx of [a + 11, a + w - 11]) p.bolt(x + xx, b + 11 + (h - 22) * q / ny, 4.5, k); }
    if (i === 1) { p.rect(x + 40, 40, 90, 60, mul(c, .8), [116, 160, 90]); p.rect(x + 40, 40, 90, 4, mul(c, .5), null); }
  },
  flooded(p, D, rng, x, i) {
    const c = mix(D.con, [120, 134, 124], .3); p.rect(x, 0, CELL, 180, mul(c, rng.range(.94, 1.06)), [128, 190, 0]); p.rect(x, 0, 4, 180, mul(c, .5), [84, 200, 0]);
    p.rect(x, 86, CELL, 4, mul(c, .6), [90, 200, 0]); for (let q = 0; q < 2; q++) p.dot(x + 45 + q * 80, 44, 6, mul(c, .45), [70, 200, 0]);
    if (i % 2) { const w = rng.range(50, 110), a = x + rng.range(8, 50); p.rect(a, 100, w, rng.range(30, 60), mul(D.con, .62), [96, 235, 0]); p.rect(a + 14, 92, w * .6, 40, mul(D.con, .58), [94, 235, 0]); } // spalled plaster
    p.crack(rng, x + 60, 30, 130, 3);
  },
  genetics(p, D, rng, x, i) {
    const c = mul(mix(D.met, [160, 164, 166], .32), rng.range(.94, 1.06)); p.rect(x, 0, CELL, 180, mul(c, .4), [80, 190, 20]); p.plate(x + 2, 2, 166, 176, c, [130, 140, 30], 4);
    if (i % 3 !== 1) { p.rect(x + 18, 18, 134, 68, mul(c, .62), [104, 140, 30]); p.plate(x + 22, 22, 126, 60, mul(c, .93), [122, 130, 30], 3); } else for (let q = 0; q < 6; q++) p.rect(x + 30, 24 + q * 10, 110, 5, mul(c, .45), [90, 160, 30]);
    p.rect(x + 2, 104, 166, 4, mul(c, .55), [92, 160, 30]); for (const a of [12, 158]) for (const b of [12, 168]) p.bolt(x + a, b, 4, c);
  },
  reactor(p, D, rng, x, i) {
    const c = mul(D.met, rng.range(.86, 1.12));
    if (i % 3 === 2) { p.rect(x, 0, CELL, 180, mul(c, .4), [70, 200, 40]); p.plate(x + 3, 3, 164, 174, c, [134, 160, 90], 4); for (let q = 0; q < 6; q++) for (const b of [13, 167]) p.bolt(x + 15 + q * 28, b, 5, c); p.line([[x + 10, 20], [x + 160, 160]], 12, mul(c, 1.1), [168, 160, 90]); p.line([[x + 160, 20], [x + 10, 160]], 12, mul(c, 1.05), [168, 160, 90]); return; }
    p.rect(x, 0, CELL, 180, c, [128, 160, 90]); for (let q = 0; q < 10; q++) { const a = x + q * 17; p.rect(a, 0, 5, 180, mul(c, .52), [92, 170, 90]); p.rect(a + 5, 0, 3, 180, mul(c, .82), [122, 170, 90]); p.rect(a + 11, 0, 4, 180, mul(c, 1.24), [164, 150, 90]); }
    p.rect(x, 84, CELL, 7, mul(c, .55), [96, 180, 90]); for (let q = 0; q < 5; q++) p.bolt(x + 17 + q * 34, 98, 4, c);
  },
  admin(p, D, rng, x, i, v) {
    const c = v ? mix(D.con, [120, 104, 84], .3) : mix(D.con, [104, 112, 122], .4); p.rect(x, 0, CELL, 180, mul(c, rng.range(.96, 1.04)), [128, 205, 0]);
    if (i % 3 === 1) { const a = x + 24, w = 116; p.rect(a, 34, w, 100, mul(D.con, .5), [96, 235, 0]); for (let r = 0; r < 7; r++) for (let q = -1; q < 4; q++) { const bx = Math.max(a + 2, a + q * 32 + (r & 1) * 16), bw = Math.min(29, a + w - bx - 2); if (bw > 5 && rng.chance(.93)) p.rect(bx, 36 + r * 14, bw, 11, mul(mix([112, 70, 54], D.con, .35), rng.range(.72, 1.08)), [118, 235, 0]); } for (let q = 0; q < 12; q++) p.dot(rng.pick([a, a + w]) + rng.range(-7, 7), rng.range(34, 134), rng.range(7, 15), c, [132, 205, 0]); }
    else { p.rect(x + 14, 16, 142, 96, mul(c, .68), [108, 200, 0]); p.rect(x + 18, 20, 134, 88, mul(c, .97), [126, 200, 0]); }
    p.rect(x, 0, 3, 180, mul(c, .6), [96, 200, 0]);
  },
};
const LOWER = {
  conc(p, D, rng) { const c = mul(D.con, 1.02); for (let i = 0; i < 8; i++) { const x = i * 128, k = mul(c, rng.range(.88, 1.1)); p.plate(x + 2, 181, 125, 108, k, [128, 222, 0], 3); for (const [a, b] of [[24, 26], [104, 26], [24, 84], [104, 84]]) p.dot(x + a, 180 + b, 5, mul(k, .5), [80, 230, 0]); if (i % 2) p.crack(rng, x + 60, 200, 100, 3.4); if (rng.chance(.4)) { p.rect(x + 34, 232, 50, 36, mul(k, .55), [84, 235, 0]); for (let q = 0; q < 3; q++) p.rect(x + 34, 238 + q * 11, 50, 4, mul(RUST, .95), [110, 230, 60]); for (let q = 0; q < 7; q++) p.dot(x + 34 + rng.range(-3, 53), rng.pick([232, 268]) + rng.range(-4, 4), rng.range(5, 10), k, [126, 225, 0]); } } },
  tile(p, D, rng) { const m = mul(D.con, .5), c = mix(D.con, [150, 158, 152], .4); p.rect(0, 180, TW, 110, m, [84, 225, 0]); for (let j = 0; j < 5; j++) for (let i = 0; i < 32; i++) { if (nz(i * 32, 180 + j * 22, 2) > .68) continue; const k = mul(j === 0 ? mix(c, D.acc, .55) : c, rng.range(.82, 1.1)); p.plate(i * 32 + 1.5, 181 + j * 22, 30, 20, k, [rng.range(124, 138), rng.range(80, 140), 0], 2); } },
  board(p, D, rng) { const c = mix(D.con, [92, 70, 50], .62); p.rect(0, 180, TW, 110, mul(c, .42), [84, 200, 0]); for (let i = 0; i < 8; i++) { const x = i * 128, k = mul(c, rng.range(.84, 1.06)); p.plate(x + 2, 182, 124, 106, k, [130, 170, 0], 3); p.rect(x + 14, 196, 100, 76, mul(k, .6), [106, 170, 0]); p.rect(x + 18, 200, 92, 68, mul(k, .94), [122, 165, 0]); for (let q = 0; q < 5; q++) p.rect(x + 20, 204 + q * 13 + rng.range(-3, 3), 88, 3, mul(k, .8), null, .5); } },
};
function paintTrim(D, theme, rng, v) {
  const p = new Paint(false), { con, met, acc } = D; p.rect(0, 0, TW, TW, con, [128, 210, 0]);
  // wall panels
  p.clip(0, 0, TW, 180, () => {
    for (let i = 0; i < 6; i++) PANELS[theme](p, D, rng, i * CELL, i, v); const under = theme === 'admin' || theme === 'flooded' ? mul(con, .95) : met;
    p.band(rng, 0, 134, TW, 20, acc, under, .8); p.band(rng, 0, 158, TW, 6, acc, under, .7);
    for (let i = 0; i < 26; i++) { const x = rng.range(0, TW), w = rng.range(5, 16), h = rng.range(50, 150), g = p.a.createLinearGradient(0, 0, 0, h), c = theme === 'flooded' ? [28, 38, 30] : theme === 'admin' ? [58, 48, 36] : mul(RUST, .78); g.addColorStop(0, css(c, .55)); g.addColorStop(1, css(c, 0)); p.each(x, 0, x + w, h, () => { p.a.fillStyle = g; p.a.fillRect(x, 0, w, h); }); }
  });
  p.clip(0, 180, TW, 110, () => { LOWER[theme === 'admin' ? 'board' : theme === 'flooded' || (theme === 'genetics' && v) ? 'tile' : 'conc'](p, D, rng); const g = p.a.createLinearGradient(0, 180, 0, 290); g.addColorStop(.35, css([20, 20, 18], 0)); g.addColorStop(1, css(theme === 'flooded' ? [20, 30, 22] : [22, 20, 18], .6)); p.a.fillStyle = g; p.a.fillRect(0, 180, TW, 110); });
  // slab section: slab, rebar, broken fill, dark strata
  p.clip(0, 290, TW, 170, () => {
    const c = mul(con, 1.15); p.rect(0, 290, TW, 170, mul(c, .55), [96, 235, 0]); p.rect(0, 290, TW, 46, c, [138, 225, 0]);
    for (let i = 0; i < 90; i++) p.dot(rng.range(0, TW), rng.range(296, 332), rng.range(3, 7), mul(c, rng.pick([.7, .8, 1.2])), [rng.range(110, 160), 225, 0], .8); for (let i = 0; i < 32; i++) { p.dot(i * 32 + 12, 322, 5, mul(RUST, 1.25), [180, 220, 60]); p.dot(i * 32 + 12, 322, 2, mul(RUST, .5), null); }
    for (let l = 0; l < 3; l++) { const y = 340 + l * 36, k = [.66, .5, .58][l]; const pts = []; for (let q = 0; q <= 32; q++) pts.push([q * 32, y + (nz((q % 32) * 32, 90 + l * 200, 1) - .5) * 26]); p.line(pts, 5, mul(c, k * .55), [70, 235, 0]); for (let i = 0; i < 46; i++) { const r = rng.range(4, 13), x = rng.range(0, TW), yy = y + rng.range(8, 32); p.dot(x + 2, yy + 3, r, mul(c, .26), null, .8); p.dot(x, yy, r, mul(mix(c, [96, 84, 70], .4), k * rng.range(.8, 1.3)), [rng.range(120, 180), 230, 0]); } }
  });
  // generic steel
  const steel = (y, h, base, n) => p.clip(0, y, TW, h, () => { p.rect(0, y, TW, h, base, [128, 150, 90]); for (let i = 0; i < n; i++) { const x = rng.range(0, TW), w = rng.range(20, 160), yy = rng.range(y, y + h); p.rect(x, yy, w, rng.range(2, 5), mul(base, rng.pick([.7, .8, 1.2, 1.3])), null, .5); } });
  steel(460, 90, mul(met, 1.12), 90); steel(550, 60, mix(mul(met, .8), RUST, .75), 60);
  // cut wall top: pale worn concrete skins, dark steel core
  p.clip(0, 610, TW, 40, () => { const c = mix(con, [178, 178, 170], .42); p.rect(0, 610, TW, 40, c, [138, 215, 0]); p.rect(0, 624, TW, 12, mul(con, .55), [96, 225, 0]); p.rect(0, 611, TW, 3, mul(c, 1.2), null); p.rect(0, 646, TW, 3, mul(c, 1.2), null); for (let i = 0; i < 110; i++) p.rect(rng.range(0, TW), rng.pick([rng.range(610, 622), rng.range(638, 648)]), rng.range(6, 26), rng.range(3, 7), mul(c, rng.pick([.62, .72, 1.15])), [112, 230, 0], .8); for (let i = 0; i < 26; i++) p.dot(i * 39.4 + 10, 630, 4.5, mul(RUST, 1.4), [170, 220, 60]); });
  p.clip(0, 650, TW, 30, () => { const y0 = mix(acc, [168, 128, 44], .72); p.rect(0, 650, TW, 30, mul(y0, .92), [130, 180, 30]); for (let i = -1; i < 33; i++) for (const c of [p.a]) { c.fillStyle = css([26, 26, 28]); c.beginPath(); c.moveTo(i * 32, 680); c.lineTo(i * 32 + 16, 680); c.lineTo(i * 32 + 46, 650); c.lineTo(i * 32 + 30, 650); c.fill(); } for (let i = 0; i < 130; i++) p.rect(rng.range(0, TW), rng.range(650, 680), rng.range(4, 20), rng.range(2, 6), mul(met, rng.range(.7, 1.2)), [118, 200, 60], .85); });
  // stair tread
  p.clip(0, 680, TW, 50, () => { if (theme === 'vault' || theme === 'reactor') { const c = mul(met, 1.2); p.rect(0, 680, TW, 50, mul(met, .3), [40, 210, 20]); for (let i = 0; i < 64; i++) p.rect(i * 16, 680, 7, 50, mul(c, rng.range(.9, 1.1)), [130, 160, 90]); for (let i = 0; i < 4; i++) p.rect(0, 683 + i * 14, TW, 4, mul(c, 1.05), [140, 160, 90]); } else { const c = mix(con, [140, 140, 134], .25); p.rect(0, 680, TW, 50, c, [128, 215, 0]); for (let i = 0; i < 60; i++) p.rect(rng.range(0, TW), rng.range(680, 728), rng.range(10, 50), rng.range(3, 8), mul(c, rng.pick([.75, .85, 1.12])), null, .5); for (let i = 0; i < 8; i++) p.crack(rng, i * 128 + 20, 700, 60, 2.6); } });
  // organic: veined, lumpy, wet
  p.clip(0, 730, TW, 80, () => { p.rect(0, 730, TW, 80, [186, 180, 178], [110, 96, 0]); for (let i = 0; i < 120; i++) { const r = rng.range(5, 13), x = rng.range(0, TW), y = rng.range(730, 810); p.dot(x, y, r, [150, 140, 140], [100, 100, 0], .6); p.dot(x - 1, y - 1, r * .6, [222, 214, 208], [176, 70, 0], .7); } for (let i = 0; i < 40; i++) { const x = rng.range(0, TW), y = rng.range(735, 805); p.line([[x, y], [x + 24, y + rng.range(-9, 9)], [x + 52, y + rng.range(-12, 12)], [x + 84, y + rng.range(-9, 9)]], rng.range(3, 6), [104, 84, 90], [170, 70, 0], .7); } });
  p.clip(0, 810, TW, 50, () => { p.rect(0, 810, TW, 50, [232, 232, 232], [128, 190, 0]); for (let i = 0; i < 90; i++) p.rect(rng.range(0, TW), rng.range(810, 858), rng.range(8, 50), rng.range(3, 8), [190, 190, 190], null, .4); });
  p.clip(0, 860, TW, 80, () => { const c = mul(con, 1.05); p.rect(0, 860, TW, 80, c, [128, 225, 0]); for (let i = 0; i < 150; i++) p.dot(rng.range(0, TW), rng.range(860, 940), rng.range(3, 9), mul(c, rng.pick([.72, .84, 1.12, 1.2])), [rng.range(108, 148), 225, 0], .6); for (let i = 0; i < 7; i++) p.crack(rng, rng.range(0, TW), 900, 90, 2.6); });
  // painted door plate
  p.clip(0, 940, TW, 84, () => { const c = mix(mul(met, 1.1), acc, .3); p.rect(0, 940, TW, 84, c, [128, 145, 70]); for (let i = 0; i < 150; i++) { const x = rng.range(0, TW), y = rng.range(940, 1020); if (nz(x, y, 2) < .5) continue; p.rect(x, y, rng.range(5, 24), rng.range(3, 9), mix(met, RUST, rng.next() * .7), [118, 200, 70], .8); } });
  return compose(p, { rustC: theme === 'reactor' ? [86, 58, 40] : RUST, rust: theme === 'reactor' ? .85 : theme === 'genetics' || theme === 'admin' ? .5 : .75, rustThr: theme === 'reactor' ? .55 : .57, tone: .24, tone2: .12, nrm: .018, grime: theme === 'flooded' ? [26, 36, 28] : [32, 30, 27], grimeK: .38 });
}

// ---------------------------------------------------------------- material cache (last two level palettes)
/** patchMaterial cutaway + attribute aK (1 = wall facing +x, 2 = wall facing +z, 0 = free-standing ; plane offset): a tall wall opens only while the player is behind its plane; offset -1e6 = never. */
function cutMaterial(mat, o) {
  patchMaterial(mat, o); const base = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, rn) => {
    base(sh, rn); sh.fragmentShader = sh.fragmentShader.replace('if (al>.45 &&', 'if (vK>.5 && al>.45 && dot(d.xz,uCutV.xz)>.12 &&').replace('#include <common>', '#include <common>\nvarying float vK;');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK; uniform vec3 uPlayer; varying float vK;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec3 kn=abs(mat3(modelMatrix)*(aK.x>1.5?vec3(0.,0.,1.):vec3(1.,0.,0.))); vK = aK.x<.5 || dot(kn,uPlayer-modelMatrix[3].xyz)<aK.y ? 1. : 0.; }');
  };
  mat.customProgramCacheKey = () => key + 'env'; return mat;
}
const matCache = new Map();
function levelMats(level) {
  const key = level.index; let m = matCache.get(key); if (m) { matCache.delete(key); matCache.set(key, m); m.users++; return m; }
  const def = level.def, v = key & 1, rng = new RNG(900 + key * 31), D = { con: rgb(def.concrete), met: rgb(def.metal), acc: rgb(def.accent) };
  const p = new Paint(true), o = FLOORS[def.theme](p, D, rng, v); p.scratches(rng, 34, [186, 186, 180], 90); p.scratches(rng, 24, [20, 20, 22], 110);
  const ft = compose(p, o), wt = paintTrim(D, def.theme, rng, v);
  const mk = t => new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.ormMap, metalnessMap: t.ormMap, roughness: 1, metalness: 1, vertexColors: true });
  m = { floor: patchMaterial(mk(ft)), solid: cutMaterial(mk(wt), { cutaway: true }), tex: [...Object.values(ft), ...Object.values(wt)], users: 1 }; matCache.set(key, m);
  for (const [k, q] of matCache) { if (matCache.size <= 2) break; if (q.users <= 0) { q.floor.dispose(); q.solid.dispose(); q.tex.forEach(t => t.dispose()); matCache.delete(k); } }
  return m;
}

// ---------------------------------------------------------------- decal / sign / picture atlas (shared by all levels)
const AW = 2048, AH = 1024, CELLS = { crack0: 0, crack1: 1, crack2: 2, hole: 3, stain0: 4, stain1: 5, scorch: 6, grime: 7, slime: 8, moss: 9, litter: 10, trefoil: 11, arrow: 12, drip: 13, labA: 14, labB: 15, sign0: 16, sign1: 17, sign2: 18, corp: 19, stair: 20, win0: 21, win1: 22, portal: 23, day: 24, white: 25, vent: 26, stripe: 27 };
const LABELS = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', '07', '12', 'A4', 'C3', 'EXIT', 'LAB'];
const cellUV = (n, i = 3) => { const c = CELLS[n], x = (c & 7) * 256, y = (c >> 3) * 256; return [(x + i) / AW, (y + i) / AH, (x + 256 - i) / AW, (y + 256 - i) / AH]; };
const labelUV = l => { const k = LABELS.indexOf(l), c = CELLS[k < 8 ? 'labA' : 'labB'], q = k & 7, x = (c & 7) * 256 + (q & 1) * 128, y = (c >> 3) * 256 + (q >> 1) * 64; return [(x + 2) / AW, (y + 2) / AH, (x + 126) / AW, (y + 62) / AH]; };
let atlas = null;
function initAtlas() {
  if (atlas) return atlas; const g = mkCtx(AW, AH), rng = new RNG(4242);
  const cell = (n, fn) => { const c = CELLS[n]; g.save(); g.translate((c & 7) * 256, (c >> 3) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); fn(g); g.restore(); };
  const pixels = (n, fn, over = false) => { const c = CELLS[n], X = (c & 7) * 256, Y = (c >> 3) * 256, im = over ? g.getImageData(X, Y, 256, 256) : g.createImageData(256, 256), d = im.data, o = [0, 0, 0, 0]; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4, dx = (x - 128) / 128, dy = (y - 128) / 128; if (over) { o[0] = d[i]; o[1] = d[i + 1]; o[2] = d[i + 2]; o[3] = d[i + 3]; } fn(o, x, y, Math.hypot(dx, dy), dx, dy); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = clamp(o[3], 0, 255); } g.putImageData(im, X, Y); };
  const erode = (n, th = .42, w = .14) => { const c = CELLS[n]; pixels(n, (o, x, y) => { o[3] *= smooth(th - w, th + w, nz(x + c * 91, y + c * 57, 3) * .6 + nz(x + c * 33, y, 1) * .4); }, true); };
  const path = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); };
  const branch = (x, y, a, len, w, depth) => { const pts = [[x, y]]; const n = Math.max(2, len / 13 | 0); for (let i = 0; i < n; i++) { a += rng.range(-.65, .65); x += Math.cos(a) * 13; y += Math.sin(a) * 13; if (Math.hypot(x - 128, y - 128) > 118) break; pts.push([x, y]); if (depth && rng.chance(.22)) branch(x, y, a + rng.pick([-1, 1]) * rng.range(.5, 1.3), len * .55, w * .62, depth - 1); } if (pts.length < 2) return; path(pts.map(p => [p[0] + w * .5, p[1] + w * .6]), w * .8, 'rgba(150,152,150,.28)'); for (let i = 1; i < pts.length; i++) path([pts[i - 1], pts[i]], Math.max(1.6, w * (1 - i / pts.length * .75)), 'rgba(9,10,12,.92)'); };
  for (let k = 0; k < 3; k++) cell('crack' + k, () => { const n = [3, 4, 5][k], a0 = rng.range(0, TAU); for (let i = 0; i < n; i++) branch(128 + rng.range(-8, 8), 128 + rng.range(-8, 8), a0 + i / n * TAU + rng.range(-.4, .4), rng.range(100, 170), [7, 6, 8][k], 2); if (k === 2) { g.fillStyle = 'rgba(9,10,12,.9)'; g.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = rng.range(12, 26); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill(); } });
  const edge = (r, x, y, s, amp) => 1 - r + (nz(x + s, y + s * 3, 2) - .5) * amp + (nz(x + s * 7, y, 5) - .5) * amp * .35;
  pixels('hole', (o, x, y, r) => { // broken slab: pale chipped rim, dark pit, rebar grid
    const e = edge(r, x, y, 311, .7) - .28, e2 = edge(r, x - 7, y - 9, 311, .7) - .28; o[3] = smooth(0, .03, e) * 255; let k = 118 * (.8 + nz(x, y, 6) * .5); if (e > .09) { const deep = smooth(.09, .16, e2); k = lerp(64, 13, deep); const bar = (q) => { const m = (q + 14) % 46; return m < 9 ? 1 - Math.abs(m - 4.5) / 4.5 : 0; }; const b = Math.max(bar(x), bar(y + 9)); if (b > .1) { o[0] = 40 + 86 * b; o[1] = 26 + 48 * b; o[2] = 18 + 27 * b; return; } } o[0] = k; o[1] = k; o[2] = k * .97; });
  pixels('stain0', (o, x, y, r) => { const e = edge(r, x, y, 77, 1.1) - .32; const a = smooth(0, .07, e), rim = 1 - smooth(.02, .16, e); o[0] = o[1] = o[2] = 170 - rim * 80; o[3] = a * (150 + rim * 90) * (.7 + nz(x, y, 4) * .5); });
  pixels('stain1', (o, x, y, r, dx, dy) => { const a = Math.atan2(dy, dx), sp = nz(a * 80 + 512, 40, 4), e = .52 + (sp - .5) * 1.5 * r + (nz(x, y, 6) - .5) * .5 - r; o[0] = o[1] = o[2] = 150; o[3] = smooth(0, .06, e) * 225 * (.7 + nz(x, y, 3) * .5); });
  cell('stain1', () => { for (let i = 0; i < 26; i++) { const a = rng.range(0, TAU), r = rng.range(50, 112), q = rng.range(2, 7); g.fillStyle = 'rgba(150,150,150,.85)'; g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, q * 1.7, q, a, 0, TAU); g.fill(); } });
  pixels('scorch', (o, x, y, r) => { const e = edge(r, x, y, 205, .8) - .1; o[0] = 14; o[1] = 12; o[2] = 11; o[3] = smooth(0, .75, e) * 245; });
  pixels('grime', (o, x, y, r) => { const e = edge(r, x, y, 401, 1.1) - .15; o[0] = 26; o[1] = 25; o[2] = 23; o[3] = smooth(0, .6, e) * 175; });
  pixels('slime', (o, x, y, r, dx, dy) => { const w = Math.abs(nz(x + 90, y + 40, 2) - .5) * 2, w2 = Math.abs(nz(x + 300, y + 200, 3) - .5) * 2, vein = Math.max(1 - w * 9, (1 - w2 * 8) * .7), e = edge(r, x, y, 129, .95) - .16; const body = smooth(.05, .3, e), k = 92 + nz(x, y, 6) * 50 + Math.max(0, vein) * 110; o[0] = k; o[1] = k * .94; o[2] = k * .94; o[3] = Math.max(body * 225, smooth(0, .5, vein) * smooth(-.12, .1, e) * 240); });
  pixels('moss', (o, x, y, r) => { const e = edge(r, x, y, 611, 1.4) - .3, n = nz(x, y, 6), k = 120 + n * 120; o[0] = k; o[1] = k; o[2] = k * .9; o[3] = smooth(0, .12, e + (n - .5) * .5) * 235; });
  cell('litter', () => { for (let i = 0; i < 46; i++) { const a = rng.range(0, TAU), r = Math.sqrt(rng.next()) * 112, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, q = rng.range(5, 11), t = rng.range(0, TAU), k = rng.range(.6, 1.1); g.fillStyle = 'rgba(8,8,6,.45)'; g.beginPath(); g.ellipse(x + 2, y + 3, q, q * .5, t, 0, TAU); g.fill(); g.fillStyle = css(mul(rng.pick([[126, 92, 48], [104, 78, 44], [92, 98, 50], [140, 108, 60]]), k)); g.beginPath(); g.ellipse(x, y, q, q * .48, t, 0, TAU); g.fill(); } });
  const biohaz = (x, y, R, col) => { g.save(); g.translate(x, y); const c = mkCtx(256, 256); c.translate(128, 128); c.strokeStyle = c.fillStyle = col; const q = 118; for (let i = 0; i < 3; i++) { c.save(); c.rotate(i * TAU / 3); c.lineWidth = q * .19; c.beginPath(); c.arc(0, -q * .43, q * .39, -TAU / 4 + .5, -TAU / 4 - .5 + TAU); c.stroke(); c.restore(); } c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(0, 0, q * .13, 0, TAU); c.fill(); for (let i = 0; i < 3; i++) { c.save(); c.rotate(i * TAU / 3 + TAU / 6); c.fillRect(-q * .035, -q * .5, q * .07, q * .42); c.restore(); } c.globalCompositeOperation = 'source-over'; c.lineWidth = q * .1; c.beginPath(); c.arc(0, 0, q * .5, 0, TAU); c.globalAlpha = .95; c.stroke(); g.drawImage(c.canvas, -R * 1.08, -R * 1.08, R * 2.16, R * 2.16); g.restore(); };
  const font = (s, w = 900) => `${w} ${s}px "Arial Narrow",Impact,Arial,sans-serif`; const text = (t, x, y, s, col, mw) => { g.font = font(s); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, mw); };
  cell('trefoil', () => { biohaz(128, 134, 112, '#fff'); }); erode('trefoil', .46);
  cell('arrow', () => { g.fillStyle = '#fff'; g.beginPath(); [[128, 14], [214, 112], [164, 112], [164, 176], [92, 176], [92, 112], [42, 112]].forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.fill(); g.fillRect(92, 192, 72, 22); g.fillRect(92, 226, 72, 14); }); erode('arrow', .46);
  pixels('drip', (o, x, y) => { const c = nz(x, 30, 4) * .6 + nz(x, 200, 9) * .5, len = smooth(.45, .85, c), f = 1 - y / 256 / Math.max(.05, len); o[0] = 70; o[1] = 42; o[2] = 27; o[3] = smooth(0, .5, f) * smooth(.42, .6, c) * 215 * smooth(0, .1, x / 256) * smooth(1, .9, x / 256); });
  LABELS.forEach((l, k) => cell(k < 8 ? 'labA' : 'labB', () => { const q = k & 7; text(l, (q & 1) * 128 + 64, (q >> 1) * 64 + 35, 64, '#fff', 118); })); erode('labA', .42); erode('labB', .42);
  const plateSign = (n, bg, fg, sym, l1, l2) => { cell(n, () => { g.fillStyle = '#1b1d1f'; g.fillRect(0, 0, 256, 256); g.fillStyle = bg; g.fillRect(8, 12, 240, 232); sym(); g.fillStyle = fg; g.fillRect(118, 32, 120, 92); text(l1, 178, 80, 74, bg, 110); text(l2, 178, 180, 66, fg, 116); }); pixels(n, (o, x, y) => { const w = nz(x + 40, y + 70, 3), e = Math.min(x, y, 255 - x, 255 - y) / 40; const r = smooth(.6, .68, w + (1 - Math.min(1, e)) * .16); const k = .78 + nz(x, y, 6) * .3; o[0] = lerp(o[0] * k, 74, r); o[1] = lerp(o[1] * k, 48, r); o[2] = lerp(o[2] * k, 34, r); o[3] = 255; }, true); };
  plateSign('sign0', '#b08a34', '#1d1c1a', () => biohaz(64, 134, 50, '#1d1c1a'), 'BIO', 'LEVEL 4');
  plateSign('sign1', '#8e3528', '#d8d2c4', () => { g.fillStyle = '#d8d2c4'; g.beginPath(); g.moveTo(62, 60); g.lineTo(108, 196); g.lineTo(16, 196); g.fill(); g.fillStyle = '#8e3528'; g.fillRect(54, 104, 16, 48); g.fillRect(54, 162, 16, 16); }, 'STOP', 'NO ENTRY');
  plateSign('sign2', '#9a968a', '#22456a', () => { g.fillStyle = '#22456a'; g.beginPath(); g.arc(62, 90, 20, 0, TAU); g.fill(); g.fillRect(40, 116, 44, 70); g.fillRect(26, 120, 72, 16); }, 'SUIT', 'REQUIRED');
  cell('corp', () => { g.fillStyle = '#8f9490'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#23566a'; g.lineWidth = 15; for (const s of [1, -1]) { g.beginPath(); for (let i = 0; i <= 20; i++) { const y = 28 + i * 10, x = 52 + s * Math.sin(i / 20 * TAU) * 30; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } g.fillStyle = '#23566a'; for (const y of [54, 78, 178, 202]) g.fillRect(26, y - 4, 52, 8); text('HELIX', 172, 84, 84, '#1d2a30', 150); text('MERIDIAN', 172, 172, 62, '#23566a', 150); }); pixels('corp', (o, x, y) => { const w = nz(x + 440, y + 270, 3), r = smooth(.6, .7, w), k = .74 + nz(x, y, 5) * .34; o[0] = lerp(o[0] * k, 70, r); o[1] = lerp(o[1] * k, 50, r); o[2] = lerp(o[2] * k, 38, r); o[3] = 255; }, true);
  cell('stair', () => { g.fillStyle = '#1f5a40'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#cfe0cc'; g.lineWidth = 8; g.strokeRect(10, 10, 236, 236); g.fillStyle = '#cfe0cc'; g.beginPath(); g.moveTo(30, 220); for (let i = 0; i < 5; i++) { g.lineTo(30 + i * 34, 220 - i * 30 - 24); g.lineTo(64 + i * 34, 220 - i * 30 - 24); } g.lineTo(200, 220); g.fill(); g.beginPath(); g.arc(94, 44, 16, 0, TAU); g.fill(); path([[92, 66], [84, 104]], 20, '#cfe0cc'); path([[86, 104], [108, 122]], 13, '#cfe0cc'); path([[82, 106], [68, 138]], 13, '#cfe0cc'); path([[94, 72], [120, 90]], 10, '#cfe0cc'); g.beginPath(); g.moveTo(232, 24); g.lineTo(232, 84); g.lineTo(176, 24); g.fill(); }); pixels('stair', (o, x, y) => { const r = smooth(.58, .7, nz(x + 700, y + 70, 3)), k = .7 + nz(x, y, 5) * .4; o[0] = lerp(o[0] * k, 52, r); o[1] = lerp(o[1] * k, 50, r); o[2] = lerp(o[2] * k, 44, r); o[3] = 255; }, true);
  const sky = (n, stops, trees) => cell(n, () => { const q = g.createLinearGradient(0, 0, 0, 256); stops.forEach((s, i) => q.addColorStop(i / (stops.length - 1), s)); g.fillStyle = q; g.fillRect(0, 0, 256, 256); if (!trees) return; g.fillStyle = 'rgba(92,96,112,.75)'; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 256; x += 8) g.lineTo(x, 164 + (nz(x, trees * 60, 2) - .5) * 60); g.lineTo(256, 256); g.fill(); for (let i = 0; i < 9; i++) { const x = rng.range(-6, 262), h = rng.range(90, 185), c = 'rgb(30,34,38)'; path([[x, 256], [x + rng.range(-5, 5), 256 - h]], rng.range(5, 9), c); g.fillStyle = c; for (let j = 0; j < 16; j++) { const f = rng.next(), y = 256 - h * (1.04 - f * .7), w = 6 + f * 26; g.beginPath(); g.ellipse(x + rng.range(-w, w) * .7, y, rng.range(7, 15), rng.range(5, 9), rng.range(-.5, .5), 0, TAU); g.fill(); } } g.fillStyle = 'rgb(24,28,30)'; for (let x = 0; x < 256; x += 5) { g.beginPath(); g.moveTo(x, 256); g.lineTo(x + rng.range(-6, 6), 256 - rng.range(14, 44)); g.lineTo(x + 7, 256); g.fill(); } });
  sky('win0', ['#5d7088', '#8593a0', '#c4a98e', '#e0b386', '#d79a6a'], 1); sky('win1', ['#4d6078', '#7c8c9e', '#b0a498', '#cfae8e', '#b88a68'], 2);
  sky('portal', ['#8a5a30', '#d08c4c', '#e8ab68', '#9a6434', '#3a2618']); sky('day', ['#9fb4c8', '#c6cfd2', '#f0dcb8', '#f6d49c', '#d8a868'], 3);
  cell('white', () => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256); });
  cell('vent', () => { const q = g.createRadialGradient(128, 110, 10, 128, 120, 170); q.addColorStop(0, '#fff'); q.addColorStop(.5, '#a8a8a8'); q.addColorStop(1, '#383838'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); });
  cell('stripe', () => { g.fillStyle = '#fff'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(i * 64, 256); g.lineTo(i * 64 + 34, 256); g.lineTo(i * 64 + 162, 0); g.lineTo(i * 64 + 128, 0); g.fill(); } }); erode('stripe', .46);
  atlas = mkTex(new Uint8Array(g.getImageData(0, 0, AW, AH).data.buffer), true, AW, AH); return atlas;
}

// ---------------------------------------------------------------- fast indexed mesh builder
const _c = new THREE.Color(), _m4 = new THREE.Matrix4(), _e = new THREE.Euler();
const lin = (h, k = 1) => { _c.set(h); return [_c.r * k, _c.g * k, _c.b * k]; };
const V = (x, y, z) => [x, y, z];
class Mesher {
  constructor({ alpha = false, glow = false, raw = false } = {}) { this.nc = alpha ? 4 : 3; this.cap = 4096; this.P = new Float32Array(this.cap * 3); this.N = new Float32Array(this.cap * 3); this.C = new Float32Array(this.cap * this.nc); this.U = new Float32Array(this.cap * 2); this.Gc = glow ? new Float32Array(this.cap) : null; this.I = []; this.n = 0; this.us = raw ? 1 : 1 / SHEET; this.id(); this.c = [1, 1, 1]; this.al = 1; this.g = 0; this.y0 = 0; this.ys = 0; this.fix = null; this.K = [0, 0]; this.Kc = new Float32Array(this.cap * 2); }
  id() { this.e = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; this.y0 = this.ys = 0; return this; }
  at(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { _e.set(rx, ry, rz, 'YXZ'); _m4.makeRotationFromEuler(_e); const e = Array.from(_m4.elements); if (s !== 1) for (let i = 0; i < 11; i++) e[i] *= s; e[12] = x; e[13] = y; e[14] = z; this.e = e; this.y0 = this.ys = 0; return this; }
  push(x, y, z, ry = 0, rx = 0, rz = 0) { const o = { e: this.e, y0: this.y0, ys: this.ys }; const yy = y + this.y0 + this.ys * x; _e.set(rx, ry, rz, 'YXZ'); const m = new THREE.Matrix4().makeRotationFromEuler(_e); m.setPosition(x, yy, z); m.premultiply(_m4.fromArray(this.e)); this.e = Array.from(m.elements); this.y0 = this.ys = 0; return o; }
  pop(o) { this.e = o.e; this.y0 = o.y0; this.ys = o.ys; }
  col(c, k = 1) { if (typeof c === 'number') { this.c = lin(c, k); } else this.c = [c[0] * k, c[1] * k, c[2] * k]; return this; }
  grow() { const c = this.cap *= 2, g = (a, s) => { const b = new Float32Array(c * s); b.set(a); return b; }; this.P = g(this.P, 3); this.N = g(this.N, 3); this.C = g(this.C, this.nc); this.U = g(this.U, 2); if (this.Gc) this.Gc = g(this.Gc, 1); this.Kc = g(this.Kc, 2); }
  v(x, y, z, nx, ny, nz_, u, v, k = 1, a = this.al) {
    if (this.n >= this.cap) this.grow(); const i = this.n++, j = i * 3, e = this.e; y += this.y0 + this.ys * x;
    this.P[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; this.P[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; this.P[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    this.N[j] = e[0] * nx + e[4] * ny + e[8] * nz_; this.N[j + 1] = e[1] * nx + e[5] * ny + e[9] * nz_; this.N[j + 2] = e[2] * nx + e[6] * ny + e[10] * nz_;
    const q = i * this.nc; this.C[q] = this.c[0] * k; this.C[q + 1] = this.c[1] * k; this.C[q + 2] = this.c[2] * k; if (this.nc === 4) this.C[q + 3] = a;
    if (this.fix) { u = this.fix[0]; v = this.fix[1]; } this.U[i * 2] = u * this.us; this.U[i * 2 + 1] = v * this.us; if (this.Gc) this.Gc[i] = this.g; this.Kc[i * 2] = this.K[0]; this.Kc[i * 2 + 1] = this.K[1]; return i;
  }
  /** a,b,c,d counter-clockwise seen from the front; uv rect (u0,v0)=a .. (u1,v1)=c; v grows downward in the sheet */
  quad(a, b, c, d, u0, v0, u1, v1, ka = 1, kb = ka, kc = ka, kd = ka) {
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - a[0], by = d[1] - a[1], bz = d[2] - a[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, n_ = ax * by - ay * bx; const l = 1 / (Math.hypot(nx, ny, n_) || 1); nx *= l; ny *= l; n_ *= l;
    const i = this.v(a[0], a[1], a[2], nx, ny, n_, u0, v0, ka); this.v(b[0], b[1], b[2], nx, ny, n_, u1, v0, kb); this.v(c[0], c[1], c[2], nx, ny, n_, u1, v1, kc); this.v(d[0], d[1], d[2], nx, ny, n_, u0, v1, kd); this.I.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  tri(a, b, c, k = 1, uv = [B.W.y + .1, B.W.y + .3], two = false) {
    for (let s = 0; s < (two ? 2 : 1); s++) { const q = s ? [a, c, b] : [a, b, c], [p, r, t] = q; const ax = r[0] - p[0], ay = r[1] - p[1], az = r[2] - p[2], bx = t[0] - p[0], by = t[1] - p[1], bz = t[2] - p[2]; const nx = ay * bz - az * by, ny = az * bx - ax * bz, n_ = ax * by - ay * bx, l = 1 / (Math.hypot(nx, ny, n_) || 1); const i = this.v(p[0], p[1], p[2], nx * l, ny * l, n_ * l, p[0], uv[0], k); this.v(r[0], r[1], r[2], nx * l, ny * l, n_ * l, r[0], uv[0], k); this.v(t[0], t[1], t[2], nx * l, ny * l, n_ * l, t[0], uv[1], k); this.I.push(i, i + 1, i + 2); }
  }
  /** textured face: the longer side runs along the band */
  face(a, b, c, d, band, uo, k0, k1) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), pad = .04, bh = band.h - pad * 2;
    if (w >= h) this.quad(a, b, c, d, uo, band.y + pad + Math.min(h, bh), uo + w, band.y + pad, k0, k0, k1, k1); else this.quad(b, c, d, a, uo, band.y + pad + Math.min(w, bh), uo + h, band.y + pad, k0, k1, k1, k0);
  }
  /** box by extents. o: {b:band, k, top, bot (shade at the lower edge), f: faces 'xXyYzZ' (upper = +)} */
  box(x0, y0, z0, x1, y1, z1, { b = B.M, k = 1, top = 1.25, bot = .8, f = 'xXYzZ', side = 1 } = {}) {
    const u = (this.e[12] + x0) * 1.37 + (this.e[14] + z0) * .73 + y0, s = k * side, l = s * bot;
    if (f.includes('Z')) this.face(V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), b, u, l, s); if (f.includes('z')) this.face(V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), b, u, l, s);
    if (f.includes('X')) this.face(V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), b, u + .4, l, s); if (f.includes('x')) this.face(V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), b, u + .4, l, s);
    if (f.includes('Y')) this.face(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), b, u + .9, k * top, k * top); if (f.includes('y')) this.face(V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1), b, u + .9, l * .6, l * .6);
  }
  /** tube along points (parallel-transport frame), radii per point */
  tube(pts, rad, sides = 6, { b = B.M, k = 1, k2 = k, cap = false, squash = 1 } = {}) {
    const n = pts.length; if (n < 2) return; const R = i => typeof rad === 'number' ? rad : rad[i]; let sx = 0, sy = 0, sz = 0, first = this.n, len = 0; const vh = b.h - .08;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)]; let tx = q[0] - o[0], ty = q[1] - o[1], tz = q[2] - o[2]; const tl = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= tl; ty *= tl; tz *= tl;
      if (i === 0) { if (Math.abs(ty) < .85) { sx = tz; sy = 0; sz = -tx; } else { sx = 1; sy = 0; sz = 0; } } const d = sx * tx + sy * ty + sz * tz; sx -= d * tx; sy -= d * ty; sz -= d * tz; const sl = 1 / (Math.hypot(sx, sy, sz) || 1); sx *= sl; sy *= sl; sz *= sl;
      const bx = ty * sz - tz * sy, by = tz * sx - tx * sz, bz = tx * sy - ty * sx, r = R(i), kk = lerp(k, k2, i / (n - 1)); if (i) len += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      for (let j = 0; j <= sides; j++) { const a = j / sides * TAU, c = Math.cos(a), s = Math.sin(a), nx = sx * c + bx * s, ny = sy * c + by * s, n_ = sz * c + bz * s; this.v(p[0] + nx * r, p[1] + ny * r * squash, p[2] + n_ * r, nx, ny, n_, len + first * .013, b.y + .04 + vh * (.5 - .5 * Math.cos(a * .5)), kk * (.82 + .3 * Math.max(-.6, ny))); }
    }
    const w = sides + 1; for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const a = first + i * w + j; this.I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    if (cap) for (const [i, s] of [[0, -1], [n - 1, 1]]) { const p = pts[i], q = pts[i === 0 ? 1 : n - 2], dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], l = 1 / (Math.hypot(dx, dy, dz) || 1), c = this.v(p[0], p[1], p[2], dx * l, dy * l, dz * l, 0, b.y + b.h * .5, k * .5), st = this.n; for (let j = 0; j < sides; j++) { const f = (first + i * w + j) * 3; const e = this.e; this.v(0, 0, 0, dx * l, dy * l, dz * l, .1, b.y + b.h * .4, k * 1.1); const t = (this.n - 1) * 3; this.P[t] = this.P[f]; this.P[t + 1] = this.P[f + 1]; this.P[t + 2] = this.P[f + 2]; } for (let j = 0; j < sides; j++) { const a = st + j, d2 = st + (j + 1) % sides; s > 0 ? this.I.push(c, a, d2) : this.I.push(c, d2, a); } }
  }
  /** lumpy ellipsoid / mound */
  blob(x, y, z, rx, ry, rz, seg = 8, rings = 6, { b = B.O, k = 1, lump = 0, seed = 0, hemi = false } = {}) {
    const first = this.n, top = hemi ? .5 : 1;
    for (let i = 0; i <= rings; i++) { const ph = i / rings * Math.PI * top, sp = Math.sin(ph), cp = Math.cos(ph); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, ca = Math.cos(a), sa = Math.sin(a), w = 1 + lump * (Math.sin(a * 2 + seed) * Math.sin(ph * 3 + seed * 2) + .6 * Math.sin(a * 3 + seed * 3 + ph * 2)); let nx = sp * ca / rx, ny = cp / ry, n_ = sp * sa / rz; const l = 1 / Math.hypot(nx, ny, n_); this.v(x + sp * ca * rx * w, y + cp * ry * w, z + sp * sa * rz * w, nx * l, ny * l, n_ * l, seed + a * Math.max(rx, rz), b.y + .05 + (b.h - .1) * i / rings, k * (.62 + .5 * Math.max(0, cp)) * (1 + (w - 1) * 1.4)); } }
    const w = seg + 1; for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = first + i * w + j; this.I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  }
  /** irregular chunk: box with jittered corners */
  chunk(rng, w, h, d, { b = B.N, k = 1, j = .28 } = {}) {
    const q = []; for (const sy of [0, 1]) for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { const t = sy ? .82 : 1; q.push([sx * w * .5 * t * rng.range(1 - j, 1 + j), sy ? h * rng.range(1 - j, 1 + j) : 0, sz * d * .5 * t * rng.range(1 - j, 1 + j)]); } const u = rng.range(0, 9);
    for (const [a, c, e, f] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) this.face(q[a], q[c], q[e], q[f], b, u, k * .65, k); this.face(q[4], q[5], q[6], q[7], b, u, k * 1.3, k * 1.2);
  }
  get empty() { return this.n === 0; }
  build() {
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, n * this.nc), this.nc)); g.setAttribute('uv', new THREE.BufferAttribute(this.U.slice(0, n * 2), 2)); if (this.Gc) g.setAttribute('aG', new THREE.BufferAttribute(this.Gc.slice(0, n), 1));
    g.setAttribute('aK', new THREE.BufferAttribute(this.Kc.slice(0, n * 2), 2));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// ---------------------------------------------------------------- walls
const STYLE = { // wall relief per theme (metres)
  vault: { bay: 1.55, kerb: .3, low: 1.18, ledge: .12, rec: .06, rib: .34, ribD: .17, pipes: [[2.62, .075], [2.42, .045]], lowB: 'N' },
  flooded: { bay: 1.75, kerb: .22, low: 1.2, ledge: .07, rec: .03, rib: .3, ribD: .1, pipes: [[2.6, .1], [2.36, .05], [2.2, .05]], lowB: 'N' },
  genetics: { bay: 1.8, kerb: .18, low: 1.02, ledge: .09, rec: .05, rib: .2, ribD: .1, pipes: [[2.66, .06]], lowB: 'M' },
  reactor: { bay: 1.45, kerb: .26, low: .95, ledge: .13, rec: .08, rib: .26, ribD: .18, pipes: [[2.5, .15], [2.2, .06]], lowB: 'M' },
  admin: { bay: 1.9, kerb: .16, low: 1.0, ledge: .06, rec: .02, rib: .24, ribD: .08, pipes: [[2.72, .05]], lowB: 'N' },
};
const PIPEC = { vault: [0x7a6a5a, 0x5f6a72], flooded: [0x5f7068, 0x7a6446, 0x6a7a78], genetics: [0x8a9096], reactor: [0x8a7252, 0x7a4e30], admin: [0x86827a] };

function wallFrame(w) { return w.side === 'N' || w.side === 'S' ? { x: w.x0, y: w.y, z: w.z1, ry: 0, L: w.x1 - w.x0, s: p => p.x - w.x0 } : { x: w.x1, y: w.y, z: w.z1, ry: Math.PI / 2, L: w.z1 - w.z0, s: p => w.z1 - p.z }; }
function sweep(m, prof, sl, uo) { // prof: [d, y, k, band, v] ; band/v describe the strip from this point to the next
  for (let j = 0; j < prof.length - 1; j++) { const [d0, y0, k0, b, v = 0] = prof[j], [d1, y1, k1] = prof[j + 1], len = Math.hypot(d1 - d0, y1 - y0), va = b.y + .03 + Math.min(b.h - .06, v + len), vb = b.y + .03 + Math.min(b.h - .06, v); const kk = prof[j][5] ?? 1, ka = k0 * kk, kb = (prof[j][6] ?? k1) * kk;
    for (let i = 0; i < sl.length - 1; i++) m.quad(V(sl[i], y0, d0), V(sl[i + 1], y0, d0), V(sl[i + 1], y1, d1), V(sl[i], y1, d1), uo + sl[i], va, uo + sl[i + 1], vb, ka, ka, kb, kb); }
}
/** tall back wall seen from the front. ext = extents along s occupied by wall decor (no ribs there) */
function backWall(m, w, S, theme, def, rng, occ, slope) {
  const f = wallFrame(w), L = f.L, H = slope ? slope.h : w.h; m.at(f.x, f.y, f.z, f.ry); if (slope) { m.y0 = slope.y0; m.ys = slope.ys; }
  const n = Math.max(1, Math.round(L / S.bay)), bw = L / n, sl = []; for (let i = 0; i <= n; i++) sl.push(i * bw); const uo = rng.range(0, 9), top = H - .27, cd = .07;
  m.col(0xffffff);
  sweep(m, [[.09, 0, .5, B.N], [.09, S.kerb - .05, 1.05, B.N, 0, 1, 1.3], [.04, S.kerb, 1.3, B.N, 0, 1, .55], [0, S.kerb, .62, B.C, B.C.h - .06 - (S.low - S.kerb), 1, 1], [0, S.low, .5, B.M, 0, 1, .7], [S.ledge, S.low, .95, B.M, 0, 1, 1.1], [S.ledge, S.low + .09, 1.45, B.M, .2, 1, .9], [-S.rec, S.low + .11, .6, B.M]], sl, uo);
  sweep(m, [[-S.rec, top, .4, B.M, .1, 1, .6], [cd, top, .9, B.M, .3, 1, 1.15], [cd, H - .04, 1.5, B.T, .02, 1, 1.6], [cd - .04, H, 1.55, B.T, .03, 1, 1.45], [-T, H, 1, B.N]], sl, uo); // cap
  m.quad(V(0, top, -T), V(0, 0, -T), V(L, 0, -T), V(L, top, -T), 0, B.K.y + 1, .1, B.K.y + 1.4, .1); // plain back
  // cut ends
  for (const [x, a, b, u] of [[L, 0, -T, 1], [0, -T, 0, 0]]) { m.quad(V(x, 0, a), V(x, 0, b), V(x, H, b), V(x, H, a), 3, B.N.y + .75, 3.4, B.N.y + .05, .6, .6, 1.15, 1.15); const e = u ? .004 : -.004, p = u ? [-.14, -.27] : [-.27, -.14]; m.quad(V(x + e, .02, p[0]), V(x + e, .02, p[1]), V(x + e, H, p[1]), V(x + e, H, p[0]), 0, B.R.y + .4, .13, B.R.y + .1, .25, .25, .5, .5); }
  // bays
  const y0 = S.low + .11, y1 = top; let k = rng.int(0, 5); const missing = [];
  for (let i = 0; i < n; i++) {
    const a = sl[i], b = sl[i + 1], blocked = occ.some(o => a < o[1] && b > o[0]); k = (k + rng.int(1, 5)) % 6; const u0 = k * CELL / PXM + .02, u1 = u0 + CELL / PXM - .04, t = rng.range(.88, 1.1);
    if (!blocked && bw > 1 && rng.chance(def.damage * .24)) { missing.push(i); const d = -.16; // torn-off panel: studs, rebar, cable guts
      m.quad(V(a, y0, d), V(b, y0, d), V(b, y1, d), V(a, y1, d), uo, B.K.y + 1.6, uo + bw, B.K.y + .5, .3, .3, .5, .5); m.box(a + .13, y0, d, a + .2, y1, -.02, { b: B.R, k: .9 }); m.box(b - .2, y0, d, b - .13, y1, -.02, { b: B.R, k: .9 }); m.box((a + b) / 2 - .04, y0, d, (a + b) / 2 + .04, y1, -.06, { b: B.R, k: .75 });
      for (let q = 0; q < 3; q++) m.tube([V(a + .1, y0 + .28 + q * .42, d + .07), V((a + b) / 2, y0 + .28 + q * .42 + rng.range(-.05, .05), d + .08), V(b - .1, y0 + .28 + q * .42, d + .07)], .024, 5, { b: B.R, k: 1.5 });
      m.col([.05, .05, .055]); for (let q = 0; q < 3; q++) { const cx = rng.range(a + .3, b - .3), l = rng.range(.4, 1); m.tube([V(cx, y1, d + .1), V(cx + .06, y1 - l * .5, d + .2), V(cx + rng.range(-.2, .2), y1 - l, d + .15 + rng.range(0, .14))], .028, 5, { b: B.W }); } m.col(0xffffff);
      if (rng.chance(.7)) { const o = m.push(a + bw * .5, S.low - .02, .16, 0, -.2, rng.range(-.16, .16)); m.box(-bw * .36, 0, 0, bw * .36, 1.05, .03, { b: B.M, k: 1.05 }); m.box(-bw * .3, .12, .03, bw * .3, .2, .06, { b: B.M, k: .9 }); m.pop(o); } continue; }
    m.quad(V(a, y0, -S.rec), V(b, y0, -S.rec), V(b, y1, -S.rec), V(a, y1, -S.rec), u0, B.P.y + 1.77, u1, B.P.y + .02, .82 * t, .82 * t, 1.04 * t, 1.04 * t);
    if (blocked || bw < 1) continue; const q = rng.next();
    if (theme === 'vault' && q < .35) { for (const yy of [y0 + .3, y0 + .8]) m.box(a + .26, yy, -S.rec, b - .26, yy + .16, .05, { k: 1.05 }); } // stiffeners
    else if (theme === 'reactor' && q < .3) { const o = m.push((a + b) / 2, (y0 + y1) / 2 - .1, .02, 0, 0, .72); m.box(-1.0, -.05, -.06, 1.0, .05, .04, { b: B.R, k: 1.15 }); m.pop(o); }
    else if (theme === 'genetics' && q < .4) { m.box(a + .22, y0 + .62, -S.rec, b - .22, y0 + 1.15, .035, { k: 1.2 }); m.col([.05, .065, .075]); m.quad(V(a + .29, y0 + .69, .04), V(b - .29, y0 + .69, .04), V(b - .29, y0 + 1.08, .04), V(a + .29, y0 + 1.08, .04), 0, B.O.y + .3, 1, B.O.y + .1, 1, 1, 2, 2); m.col(0xffffff); }
    else if (q > .72) { const x = a + bw * rng.range(.36, .6), hh = rng.range(.42, .6); m.box(x - .2, y0 + .12, -S.rec, x + .2, y0 + .12 + hh, .11, { b: B.D, k: 1.05, top: 1.5 }); m.box(x - .14, y0 + .2, .11, x + .14, y0 + .05 + hh, .13, { b: B.D, k: .8 }); m.tube([V(x + .08, y0 + .12 + hh, .04), V(x + .08, y1, .04)], .03, 6, { k: 1.1 }); m.tube([V(x - .1, y0 + .12, .05), V(x - .1, S.low + .1, .06)], .025, 6, { k: .9 }); } // junction box
    else if (q > .6 && theme !== 'admin') { m.box(a + .3, y0 + .75, -S.rec, b - .3, y0 + 1.3, .06, { k: .9, top: 1.5 }); for (let j = 0; j < 4; j++) m.box(a + .36, y0 + .82 + j * .11, .06, b - .36, y0 + .87 + j * .11, .09, { k: 1.15, f: 'YZ', bot: .6 }); } // louvre
  }
  // ribs
  const ribs = []; for (let i = 1; i < n; i++) if (!occ.some(o => sl[i] > o[0] - .16 && sl[i] < o[1] + .16)) ribs.push(sl[i]);
  for (const x of ribs) {
    const r = S.rib / 2, D = S.ribD;
    if (theme === 'vault' || theme === 'reactor') { const b = theme === 'reactor' ? B.R : B.M, kk = theme === 'reactor' ? 1.15 : 1; m.box(x - r, .02, D - .05, x + r, top + .02, D, { b, k: kk, bot: .7 }); m.box(x - .05, .02, -S.rec, x + .05, top, D - .05, { b, k: .62 * kk }); m.box(x - r - .05, 0, 0, x + r + .05, .2, D + .06, { k: .95, top: 1.5 }); m.box(x - r - .03, S.low - .06, 0, x + r + .03, S.low + .16, D + .035, { k: 1, top: 1.4 }); }
    else { const b = theme === 'genetics' ? B.M : B.N; m.box(x - r, .02, -S.rec, x + r, top + .02, D, { b, k: 1.08, bot: .62 }); m.box(x - r - .04, 0, 0, x + r + .04, S.kerb + .06, D + .05, { b, k: .95, top: 1.45 }); if (theme === 'genetics') m.box(x - .03, .3, D, x + .03, top, D + .025, { k: .55 }); }
    m.box(x - r - .05, H - .32, 0, x + r + .05, H + .05, D + .06, { b: B.M, k: 1.1, top: 1.6 }); // cap block
  }
  // service pipes / tray between openings
  if (L > 1.6) { const cs = PIPEC[theme], e = .12; S.pipes.forEach(([y, r], i) => { m.col(cs[i % cs.length], 1.9); const d = S.ribD + r + .035, brk = def.damage > .5 && L > 5 && rng.chance(.3) ? rng.range(.3, .7) * L : 0, run = (a, b, open) => { if (b - a > .4) m.tube([V(a, y, d), V((a + b) / 2, y - .015, d), V(b, y - (open ? .05 : 0), d)], r, r > .07 ? 9 : 7, { b: r > .1 ? B.R : B.M, cap: true }); }; if (brk) { run(e, brk - .25, true); run(brk + .3, L - e, true); } else run(e, L - e); if (r > .07) for (let x = 1.2; x < L - .5; x += 2.3) m.tube([V(x - .035, y, d), V(x + .035, y, d)], r * 1.35, 9, { k: .8, cap: true }); m.col(0xffffff); }); const yl = S.pipes[S.pipes.length - 1], yh = S.pipes[0]; for (const x of ribs) m.box(x - .045, yl[0] - yl[1] - .05, S.ribD, x + .045, yh[0] + yh[1] + .05, S.ribD + .05, { k: .7 }); }
  m.y0 = m.ys = 0;
  return { f, L, missing, sl, y0, y1 };
}
const depthFade = y => 4.5 * Math.pow(clamp(1 + (y + .1) / 1.35, 0, 1), 1.5);
/** low front stub + the cut slab face beneath it */
function frontWall(m, w, def, rng, slope, wide = true) {
  const f = wallFrame(w), L = f.L, H = slope ? slope.h : w.h; m.at(f.x, f.y, f.z, f.ry); if (slope) { m.y0 = slope.y0; m.ys = slope.ys; } m.col(0xffffff);
  const n = Math.max(1, Math.round(L / 1.4)), sl = []; for (let i = 0; i <= n; i++) sl.push(L * i / n); const uo = rng.range(0, 9);
  sweep(m, [[0, 0, .95, B.N, .2], [0, H - .07, 1.2, B.T, 0, 1, 1.6], [-.06, H, 1.4, B.T, .03, 1, 1.4], [-T + .05, H, 1.5, B.T, .33, 1, 1.2], [-T, H - .05, .8, B.N, .1, 1, 1.5], [-T, 0, 1.2, B.N]], sl, uo);
  m.quad(V(L, 0, 0), V(L, 0, -T), V(L, H, -T), V(L, H, 0), 1, B.N.y + .6, 1.4, B.N.y + .1, .8, .8, 1.1, 1.1); m.quad(V(0, 0, -T), V(0, 0, 0), V(0, H, 0), V(0, H, -T), 1, B.N.y + .6, 1.4, B.N.y + .1, .8, .8, 1.1, 1.1);
  if (def.damage > .3) for (let i = 0; i < L * def.damage * .7; i++) { const x = rng.range(.2, L - .2); if (rng.chance(.55)) { const o = m.push(x, H - .03, -rng.range(.1, .3), rng.range(0, 6)); m.chunk(rng, rng.range(.12, .3), rng.range(.06, .14), rng.range(.12, .24), { k: 1.15 }); m.pop(o); } else m.tube([V(x, H - .05, -.2), V(x + rng.range(-.03, .03), H + .1, -.2), V(x + rng.range(-.1, .1), H + rng.range(.16, .3), -.2 + rng.range(-.08, .08))], .018, 5, { b: B.R, k: 1.6 }); }
  skirt(m, L, sl, rng, uo, wide);
}
function skirt(m, L, sl, rng, uo, wide) {
  sweep(m, [[-.02, -1.8, 0, B.K, .55], [-.02, -1.15, 3.6, B.K, .12, 1, 6.5], [-.02, -.46, 1.5, B.N, 0, 1, 1.5], [.06, -.46, 1.7, B.K, 0, 1, 2.1], [.06, -.04, 2, B.T, .02, 1, 1.9], [0, 0, 1, B.N]], sl, uo);
  for (const [x, a, b] of [[L, .06, -T], [0, -T, .06]]) { m.quad(V(x, -.46, a), V(x, -.46, b), V(x, -.02, b), V(x, -.02, a), 2, B.K.y + .44, 2.46, B.K.y + .03, 2); m.quad(V(x, -1.6, a - (a > 0 ? .2 : 0)), V(x, -1.6, b - (b > 0 ? .2 : 0)), V(x, -.46, b - (b > 0 ? .16 : 0)), V(x, -.46, a - (a > 0 ? .16 : 0)), 2, B.K.y + 1.6, 2.4, B.K.y + .5, 0, 0, 2, 2); }
  if (!wide) return; const step = 1.9; // beams, cut pipes, rebar
  for (let x = rng.range(.4, 1); x < L - .3; x += step * rng.range(.75, 1.2)) {
    const q = rng.next();
    if (q < .45) { const k = depthFade(-.6); m.box(x - .16, -.52, -.1, x + .16, -.46, .16, { k: k * 1.1 }); m.box(x - .035, -.86, -.1, x + .035, -.52, .1, { k: k * .7, bot: .7 }); m.box(x - .16, -.92, -.1, x + .16, -.86, .16, { k: k * .85, top: .6 }); } // I-beam end
    else if (q < .85) { const r = rng.range(.07, .15), y = -rng.range(.62, .82), k = depthFade(y); m.col(rng.pick([0x9a8a70, 0x7d8a90, 0x9a6040]), 2 * k); m.tube([V(x, y, -.12), V(x, y, .14)], r, 10); m.tube([V(x, y, .14), V(x, y, .145)], r * 1.02, 10, { cap: true, k: .5 }); m.col([.012, .013, .016]); m.blob(x, y, .142, r * .72, r * .72, .012, 10, 4, { b: B.W }); m.col(0xffffff); if (rng.chance(.5)) { m.col(0x7d8a90, 1.5 * k); m.tube([V(x + r + .1, y + .05, -.12), V(x + r + .1, y + .05, .1)], .045, 7, { cap: true }); m.col(0xffffff); } }
    else for (let i = 0; i < 4; i++) m.tube([V(x + i * .11, -.3, .05), V(x + i * .11 + rng.range(-.02, .02), -.31, .16), V(x + i * .11 + rng.range(-.05, .05), -.36 - rng.next() * .1, .22)], .016, 4, { b: B.R, k: 1.5 });
  }
}

// ---------------------------------------------------------------- stairs
function stepsOf(c, stair) { // world description of the step tops along the passage axis
  const a = c.axis === 'z' ? c.z0 : c.x0, b = c.axis === 'z' ? c.z1 : c.x1, v0 = a + (stair ? 0 : T), v1 = b - T, n = Math.ceil(Math.abs(c.ya - c.yb) / .155), run = (v1 - v0) / n, st = [];
  if (!stair) st.push([a, v0, c.ya]); for (let i = 0; i < n; i++) st.push([v0 + i * run, v0 + (i + 1) * run, c.ya + (c.yb - c.ya) * (i + .5) / n]); st.push([v1, b, c.yb]); return st;
}
function buildSteps(m, c, stair, theme, rng) {
  const st = stepsOf(c, stair), w = c.axis === 'z' ? c.x1 - c.x0 : c.z1 - c.z0; c.axis === 'z' ? m.at(c.x0, 0, 0) : m.at(0, 0, c.z1, Math.PI / 2); m.col(0xffffff); const metal = theme === 'vault' || theme === 'reactor', N = 4, uo = rng.range(0, 9);
  for (let i = 0; i < st.length; i++) {
    const [v0, v1, y] = st[i], nx = st[i + 1], flat = v1 - v0 < T + .01 && (i === 0 && !stair || i === st.length - 1), kt = rng.range(.9, 1.1), nose = !flat && nx ? .085 : 0, hzd = !stair || i < 1 || i > st.length - 4;
    for (let j = 0; j < N; j++) { const x0 = w * j / N, x1 = w * (j + 1) / N, e = q => (q === 0 || q === N ? .5 : q === N / 2 ? 1.12 : 1) * kt; const b = flat ? B.M : B.G, d = v1 - nose - v0; for (let z = v0, q = 0; q < Math.ceil(d / (b.h - .06)); q++) { const zz = Math.min(v1 - nose, z + b.h - .06); m.quad(V(x0, y, zz), V(x1, y, zz), V(x1, y, z), V(x0, y, z), uo + x0 + i * .37, b.y + .03 + zz - z, uo + x1 + i * .37, b.y + .03, e(j), e(j + 1), e(j + 1) * .82, e(j) * .82); z = zz; }
      if (nose) { m.quad(V(x0, y + .012, v1 + .015), V(x1, y + .012, v1 + .015), V(x1, y + .012, v1 - nose), V(x0, y + .012, v1 - nose), uo + x0, hzd ? B.Z.y + .2 : B.M.y + .2, uo + x1, hzd ? B.Z.y + .1 : B.M.y + .1, (hzd ? 1.35 : 1.75) * e(j), (hzd ? 1.35 : 1.75) * e(j + 1)); m.quad(V(x0, y - .05, v1 + .015), V(x1, y - .05, v1 + .015), V(x1, y + .012, v1 + .015), V(x0, y + .012, v1 + .015), uo + x0, B.M.y + .2, uo + x1, B.M.y + .14, .9 * e(j), .9 * e(j + 1)); }
      if (nx) m.quad(V(x0, nx[2] - .01, v1), V(x1, nx[2] - .01, v1), V(x1, y - (nose ? .05 : 0), v1), V(x0, y - (nose ? .05 : 0), v1), uo + x0, B.N.y + .5, uo + x1, B.N.y + .5 - (y - nx[2]), (metal ? .3 : .55) * e(j), (metal ? .3 : .55) * e(j + 1), .42 * e(j + 1), .42 * e(j)); }
  }
}

// ---------------------------------------------------------------- flat decals (clipped to floor pieces, so they follow steps)
function clipPoly(P, axis, lim, sign) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], da = (a[axis] - lim) * sign, db = (b[axis] - lim) * sign; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push(a.map((q, k) => q + (b[k] - q) * t)); } } return o; }
function floorDecal(D, zone, x, z, rot, hw, hd, uv, dy = .008) {
  const c = Math.cos(rot), s = Math.sin(rot), P = [[-hw, hd, uv[0], uv[3]], [hw, hd, uv[2], uv[3]], [hw, -hd, uv[2], uv[1]], [-hw, -hd, uv[0], uv[1]]].map(([a, b, u, v]) => [x + a * c + b * s, z - a * s + b * c, u, v]);
  D.id(); for (const f of zone.pieces) { let Q = clipPoly(P, 0, f[0], 1); if (Q.length > 2) Q = clipPoly(Q, 0, f[2], -1); if (Q.length > 2) Q = clipPoly(Q, 1, f[1], 1); if (Q.length > 2) Q = clipPoly(Q, 1, f[3], -1); if (Q.length < 3) continue; const i = D.n; for (const q of Q) D.v(q[0], f[4] + dy, q[1], 0, 1, 0, q[2], q[3]); for (let k = 1; k < Q.length - 1; k++) D.I.push(i, i + k, i + k + 1); }
}
const wallDecal = (D, x0, y0, x1, y1, d, uv, k = 1) => D.quad(V(x0, y0, d), V(x1, y0, d), V(x1, y1, d), V(x0, y1, d), uv[0], uv[3], uv[2], uv[1], k);

// ---------------------------------------------------------------- decor
const vary = (c, rng, a = .2) => { const k = rng.range(1 - a, 1 + a); return [c[0] * k * rng.range(.94, 1.06), c[1] * k, c[2] * k * rng.range(.94, 1.06)]; };
/** organic tendril creeping over the floor and up the back walls */
function creep(X, x, z, a, len, r0, rng, k = 1, wallH = 2) {
  const r = X.room, pts = [], rad = [], st = .13; let y = X.top(x, z), climb = 0, nx = 0, nz_ = 0, n = Math.max(4, len / st | 0), turn = 0, side = 0, k0 = .55;
  for (let i = 0; i <= n; i++) {
    const t = i / n, rr = Math.max(.013, r0 * Math.pow(1 - t, .8) * (1 + .35 * Math.sin(i * 1.7 + r0 * 90)));
    if (climb) { pts.push(V(x + nx * rr * .6, y, z + nz_ * rr * .6)); y += st * rng.range(.7, 1); side += rng.range(-.5, .5); side *= .8; x += nz_ * side * st; z += nx * side * st; if (y > climb) break; }
    else {
      pts.push(V(x, X.top(x, z) + rr * k0, z)); turn += rng.range(-.5, .5); turn *= .72; a += turn; const px = x, pz = z; x += Math.cos(a) * st; z += Math.sin(a) * st; if (X.hit(x, z)) break;
      if (r) { const hw = r.holes.N.some(([p, q]) => x > p - .3 && x < q + .3), hz = r.holes.W.some(([p, q]) => z > p - .3 && z < q + .3); if (z < r.z0 + .08) { if (hw) break; climb = r.y + wallH * rng.range(.6, 1.1); z = r.z0 + .1; nz_ = 1; nx = 0; y = r.y + rr; } else if (x < r.x0 + .08) { if (hz) break; climb = r.y + wallH * rng.range(.6, 1.1); x = r.x0 + .1; nx = 1; nz_ = 0; y = r.y + rr; } else if (x > r.x1 - .06 || z > r.z1 - .06) break; }
      else if (Math.abs(X.top(x, z) - X.top(px, pz)) > 1 || !X.inside(x, z)) break;
    }
    rad.push(rr);
  }
  if (rad.length < pts.length) pts.length = rad.length; if (pts.length > 2) X.m.tube(pts, rad, 5, { b: X.wood ? B.N : B.O, k, k2: k * .75 }); return pts;
}
const DECOR = {
  growth(X, d) {
    const { m, D, G, rng, def } = X, s = d.s, c = lin(def.growth, 1.15); D.col(def.growth, .85); D.al = .95; floorDecal(D, X, d.x, d.z, d.rot, s * 1.35, s * 1.35, cellUV('slime')); D.al = 1; m.id();
    const near = X.room ? Math.min(d.x - X.room.x0, d.z - X.room.z0) : 9, n = 5 + (s * 4 | 0);
    for (let i = 0; i < n; i++) { m.col(vary(c, rng, .25), rng.range(.8, 1.5)); creep(X, d.x, d.z, i / n * TAU + rng.range(-.4, .4), s * rng.range(.8, 1.6), .035 + s * rng.range(.025, .055), rng, 1); }
    if (near < s * 1.3) { const N = d.z - X.room.z0 < d.x - X.room.x0; for (let i = 0; i < 6; i++) { m.col(vary(c, rng, .25), rng.range(.9, 1.5)); creep(X, d.x + rng.range(-.3, .3), d.z + rng.range(-.3, .3), (N ? -Math.PI / 2 : Math.PI) + rng.range(-.6, .6), near + rng.range(1.4, 3), .06 + s * .04, rng, 1, 2.6); } }
    const nb = 5 + (s * 5 | 0); for (let i = 0; i < nb; i++) { const a = rng.range(0, TAU), q = Math.pow(rng.next(), .8) * s * .78, x = d.x + Math.cos(a) * q, z = d.z + Math.sin(a) * q, r = s * (.09 + .2 * rng.next() * (1 - q / s * .6)) + .03; if (!X.inside(x, z, r * .6) || X.hit(x, z)) continue; const y = X.top(x, z); m.col(vary(c, rng, .2), rng.range(1, 1.7)); m.blob(x, y - .01, z, r * rng.range(.9, 1.25), r * rng.range(.62, 1), r * rng.range(.9, 1.25), 9, 5, { hemi: true, lump: .13, seed: rng.range(0, 9) });
      if (r > .15 && rng.chance(.6)) { const t = r * .55; m.col(vary(c, rng, .2), 2.1); m.blob(x + r * rng.range(-.4, .4), y + r * .5, z + r * rng.range(-.4, .4), t * .6, t * .6, t * .6, 7, 4, { lump: .08, seed: i }); }
      if (rng.chance(.22)) { const pale = X.def.theme === 'flooded' ? 0x9fc26a : X.def.theme === 'reactor' ? 0xc2b04c : 0xd08a5a; G.col(pale, rng.range(.5, .9)); G.g = 1; G.blob(x + r * .4, y + r * .62, z + r * .4, .035, .035, .035, 6, 4); } }
  },
  puddle(X, d) {
    const { W, rng, room } = X, n = 44, s = d.s, p1 = rng.range(0, 9), p2 = rng.range(0, 9), p3 = rng.range(0, 9), el = rng.range(.65, 1), ca = Math.cos(d.rot), sa = Math.sin(d.rot), y = d.y + .014; W.id(); W.col(X.def.theme === 'flooded' ? [.006, .012, .011] : [.007, .008, .01]);
    const R = a => s * (.72 + .17 * Math.sin(a * 2 + p1) + .13 * Math.sin(a * 3 + p2) + .07 * Math.sin(a * 5 + p3) + .035 * Math.sin(a * 9 + p1)); const i0 = W.n; W.v(d.x, y, d.z, 0, 1, 0, d.x, d.z, 1, .84);
    for (const [q, al] of [[.6, .8], [.93, .7], [1, .5], [1.03, 0]]) for (let j = 0; j < n; j++) { const a = j / n * TAU, r = R(a) * q, u = Math.cos(a) * r, v = Math.sin(a) * r * el; const x = clamp(d.x + u * ca + v * sa, room ? room.x0 + .02 : -1e9, room ? room.x1 - .02 : 1e9), z = clamp(d.z - u * sa + v * ca, room ? room.z0 + .02 : -1e9, room ? room.z1 - .02 : 1e9); W.v(x, y, z, 0, 1, 0, x, z, 1, al); }
    for (let j = 0; j < n; j++) { const b = (j + 1) % n; W.I.push(i0, i0 + 1 + b, i0 + 1 + j); for (let k = 0; k < 3; k++) { const p = i0 + 1 + k * n, q = p + n; W.I.push(p + j, p + b, q + j, p + b, q + b, q + j); } }
    X.D.col(0xffffff, .7); X.D.al = .8; floorDecal(X.D, X, d.x, d.z, d.rot, s * 1.35, s * 1.35 * el, cellUV('grime'), .005); X.D.al = 1;
  },
  crack(X, d) { X.D.col(0xffffff); const big = d.s > 1.15 && X.rng.chance(.5 * X.def.damage + .1); floorDecal(X.D, X, d.x, d.z, d.rot, d.s * 1.1, d.s * 1.1, cellUV('crack' + X.rng.int(0, 2))); if (big && !X.hit(d.x, d.z)) { floorDecal(X.D, X, d.x, d.z, d.rot + 1, d.s * .62, d.s * .62, cellUV('hole'), .011); for (let i = 0; i < 6; i++) { const a = X.rng.range(0, TAU), r = d.s * X.rng.range(.4, .7), x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r; if (!X.inside(x, z, .1)) continue; X.m.at(x, X.top(x, z), z, X.rng.range(0, 6)); X.m.col(0xffffff); X.m.chunk(X.rng, X.rng.range(.1, .26), X.rng.range(.05, .12), X.rng.range(.1, .22), { k: 1.1 }); } } },
  cables(X, d) { const { m, rng } = X; m.id(); const cs = [0x1c1e21, 0x23262a, 0x4a2a22, 0x2a3138, 0x55492c]; const run = rng.chance(.6); for (let i = 0; i < 6; i++) { m.col(rng.pick(cs), 1.2); const pts = [], a0 = rng.range(0, TAU), R = d.s * rng.range(.3, .62), ex = rng.range(.6, 1.6), lo = run && i > 1, loops = lo ? rng.range(.25, .55) : rng.range(.8, 1.4), n = 26, r = rng.range(.026, .042), ox = rng.range(-.3, .3) * d.s, oz = rng.range(-.3, .3) * d.s; for (let j = 0; j <= n; j++) { const t = j / n, a = a0 + t * TAU * loops, q = R * (.5 + (lo ? 1.9 : .6) * t + .25 * Math.sin(t * 9 + i)); const x = d.x + ox + Math.cos(a + d.rot) * q * ex * .8, z = d.z + oz + Math.sin(a + d.rot) * q; if (X.hit(x, z)) continue; pts.push(V(clamp(x, X.bx0 + .06, X.bx1 - .06), X.top(clamp(x, X.bx0 + .06, X.bx1 - .06), clamp(z, X.bz0 + .06, X.bz1 - .06)) + r + .035 * i * (.5 + .5 * Math.sin(t * 14 + i * 2)), clamp(z, X.bz0 + .06, X.bz1 - .06))); } if (pts.length > 3) m.tube(pts, r, 5, { b: B.W, cap: true }); } m.col(0x8a7a5a, 1.2); m.at(d.x, d.y, d.z, d.rot); m.box(-.16, 0, -.11, .16, .13, .11, { b: B.D, k: 1.3, top: 1.6 }); },
  suit(X, d) {
    const { m, D, rng } = X; D.col(X.def.fluid, .5); D.al = .9; floorDecal(D, X, d.x, d.z, d.rot, 1, .8, cellUV('stain0')); D.al = 1; const o = { b: B.O }, y = X.top(d.x, d.z), su = [.33, .245, .09], dk = [.035, .038, .043]; const a = (px, pz, r = 0) => { const c = Math.cos(d.rot), s = Math.sin(d.rot); m.at(d.x + px * c + pz * s, y, d.z - px * s + pz * c, d.rot + r); }; a(0, 0);
    m.col(su, 1.1); m.blob(0, .1, -.12, .27, .17, .4, 10, 6, { ...o, lump: .09, seed: 2 }); m.blob(.03, .12, .24, .24, .13, .22, 9, 5, { ...o, lump: .1, seed: 5 });
    m.tube([V(-.1, .1, .3), V(-.2, .11, .55), V(-.16, .09, .78), V(-.27, .07, 1.02)], [.13, .12, .095, .085], 7, o); m.tube([V(.12, .1, .3), V(.3, .15, .5), V(.42, .1, .72), V(.32, .07, .92)], [.13, .12, .095, .08], 7, o); m.tube([V(-.22, .12, -.32), V(-.46, .09, -.2), V(-.6, .07, .04), V(-.5, .06, .24)], [.1, .09, .075, .06], 7, o); m.tube([V(.22, .12, -.34), V(.44, .09, -.44), V(.66, .07, -.38), V(.82, .06, -.52)], [.1, .09, .075, .06], 7, o);
    m.col(dk, 1.6); m.blob(-.3, .07, 1.12, .08, .07, .15, 7, 5, { b: B.W }); m.blob(.27, .07, 1.0, .08, .07, .14, 7, 5, { b: B.W }); m.blob(-.45, .05, .31, .07, .045, .09, 7, 4, { b: B.W }); m.blob(.89, .05, -.57, .08, .045, .07, 7, 4, { b: B.W }); m.box(-.24, .2, -.2, .2, .27, .0, { b: B.W, k: 1.4, top: 1.6 }); // tank harness
    a(-.12, -.72, .5); m.col(su, 1.35); m.blob(0, .19, 0, .22, .21, .22, 11, 7, o); m.col(dk, 1); m.blob(.02, .19, .1, .175, .135, .155, 11, 6, { b: B.O, k: 1.5 }); m.col([.16, .22, .25]); m.quad(V(-.09, .2, .235), V(-.02, .2, .25), V(.02, .28, .22), V(-.07, .28, .21), 0, B.W.y + .3, .1, B.W.y + .1, 1.6); m.col(dk, 2); m.tube([V(.12, .1, .18), V(.26, .05, .24), V(.38, .04, .1), V(.4, .04, -.12), V(.3, .05, -.3)], .035, 6, { b: B.W }); m.col([.2, .21, .2]); m.tube([V(.12, .09, .16), V(.15, .08, .23)], .06, 8, { b: B.M, cap: true });
  },
  debris(X, d) {
    const { m, D, rng } = X; D.col(0xffffff, 1); D.al = .8; floorDecal(D, X, d.x, d.z, d.rot, d.s * 1.1, d.s * 1.1, cellUV('grime')); D.al = 1; const n = 10 + (d.s * 10 | 0);
    for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), r = Math.pow(rng.next(), .7) * d.s * .95, x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r, q = lerp(.34, .09, r / d.s) * rng.range(.6, 1.2); if (!X.inside(x, z, .14) || X.hit(x, z)) continue; m.at(x, X.top(x, z), z, rng.range(0, 6), rng.range(-.2, .2), rng.range(-.2, .2)); m.col(0xffffff); m.chunk(rng, q, q * rng.range(.4, .8), q * rng.range(.6, 1.1), { k: rng.range(.95, 1.25), b: i % 5 === 4 ? B.R : B.N }); }
    m.at(d.x, X.top(d.x, d.z), d.z, d.rot); m.col(0xffffff); for (let i = 0; i < 3; i++) { const a = rng.range(0, TAU), l = d.s * rng.range(.4, .8), h = rng.range(.1, .35), x = rng.range(-.2, .2), z = rng.range(-.2, .2); m.tube([V(x, .06, z), V(x + Math.cos(a) * l * .5, .06 + h * .5, z + Math.sin(a) * l * .5), V(x + Math.cos(a) * l * .8, .06 + h, z + Math.sin(a) * l * .8)], .022, 5, { b: B.R, k: 1.5 }); }
    { const o = m.push(rng.range(-.2, .2), .05, rng.range(-.2, .2), rng.range(0, 6), .1, .14); const w = d.s * .42; m.quad(V(-w, 0, .24), V(0, .12, .24), V(0, .12, -.24), V(-w, 0, -.24), 0, B.D.y + .6, w, B.D.y + .1, 1.4); m.quad(V(0, .12, .24), V(w * .8, .02, .3), V(w * .8, .02, -.2), V(0, .12, -.24), 0, B.D.y + .6, w, B.D.y + .1, .9); m.quad(V(-w, -.03, .24), V(0, .09, .24), V(0, .12, .24), V(-w, 0, .24), 0, B.M.y + .2, w, B.M.y + .17, 1.6); m.pop(o); } // bent sheet
    if (X.def.theme !== 'vault') { m.col([.32, .4, .42]); for (let i = 0; i < 12; i++) { const a = rng.range(0, TAU), r = d.s * rng.range(.3, 1.1), x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r; if (!X.inside(x, z, .1)) continue; m.at(x, X.top(x, z) + .015, z, rng.range(0, 6), rng.range(-.15, .15), rng.range(-.15, .15)); const q = rng.range(.05, .12); m.tri(V(-q, 0, q), V(q, .01, q * .4), V(0, .01, -q), rng.range(.7, 1.7)); } } // broken glass
  },
  stain(X, d) { X.D.col(X.def.fluid, .5); X.D.al = .92; floorDecal(X.D, X, d.x, d.z, d.rot, d.s * 1.15, d.s * 1.15, cellUV(X.rng.chance(.5) ? 'stain0' : 'stain1')); X.D.al = 1; },
  marking(X, d) {
    const { D, rng, def } = X, k = rng.int(0, 3), r = Math.round(d.rot / (Math.PI / 2)) * Math.PI / 2 + Math.PI * 0, pale = k === 0 ? [.36, .27, .09] : k === 1 ? [.33, .33, .3] : lin(def.accent, 1.5); D.al = .85; D.col(pale); const s = d.s * .8, q = (r % TAU) > 3 ? Math.PI / 2 : 0;
    if (k === 0) { floorDecal(D, X, d.x, d.z, q, s, s, cellUV('trefoil')); } else if (k === 1) { floorDecal(D, X, d.x, d.z, r, s * .8, s * .8, cellUV('arrow')); } else { floorDecal(D, X, d.x, d.z, q, s * 1.35, s * .68, labelUV(def.label)); D.al = .7; floorDecal(D, X, d.x + (q ? s * .9 : 0), d.z + (q ? 0 : s * .9), q, s * 1.35, .09, cellUV('stripe')); } D.al = 1;
  },
  leaves(X, d) {
    const { m, D, rng } = X; const g = lin(0x4c6a34), dry = lin(0x7a6436); D.col([.062, .085, .036], 1.1); D.al = .93; floorDecal(D, X, d.x, d.z, d.rot, d.s, d.s, cellUV('moss')); D.col(0xffffff); floorDecal(D, X, d.x, d.z, d.rot, d.s * .8, d.s * .8, cellUV('crack' + rng.int(0, 2)), .01); if (rng.chance(.6)) floorDecal(D, X, d.x + rng.range(-.4, .4), d.z + rng.range(-.4, .4), rng.range(0, 6), d.s * 1.1, d.s * 1.1, cellUV('litter'), .013); D.al = 1;
    const n = 5 + d.s * 7 | 0; for (let i = 0; i < n; i++) { const a = rng.range(0, TAU), r = rng.next() * d.s * .75, x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r; if (!X.inside(x, z, .1) || X.hit(x, z)) continue; m.at(x, X.top(x, z), z); const bl = rng.int(5, 8), hh = rng.range(.14, .4) * (1 - r / d.s * .4), broad = rng.chance(.4); for (let j = 0; j < bl; j++) { m.col(vary(rng.chance(.18) ? dry : g, rng, .3), 1.25); const b = j / bl * TAU + rng.range(-.3, .3), c = Math.cos(b), s = Math.sin(b), h = hh * rng.range(.7, 1.1), l = h * rng.range(.35, .8), w = broad ? .06 : .028; const p = V(c * l * .5, h * .72, s * l * .5), q = V(c * l, h * (broad ? .7 : .95), s * l); m.tri(V(-s * w * .5, 0, c * w * .5), V(s * w * .5, 0, -c * w * .5), p, .6, undefined, true); m.tri(V(p[0] - s * w, p[1] - .02, p[2] + c * w), V(p[0] + s * w, p[1] - .02, p[2] - c * w), q, 1.25, undefined, true); } }
    m.id(); X.wood = true; m.col([.09, .065, .035]); for (let i = 0; i < 3; i++) { const pts = creep(X, d.x, d.z, rng.range(0, TAU), d.s * rng.range(.9, 1.8), .026, rng, 1); m.id(); for (let j = 2; j < pts.length; j += 2) { m.col(vary(g, rng, .3), 1.2); leaf(m, pts[j][0] + rng.range(-.06, .06), pts[j][1] + .04, pts[j][2] + rng.range(-.06, .06), rng, .075, .2); } m.col([.09, .065, .035]); } X.wood = false;
  },
};
/** small tilted diamond leaf facing mostly up (tilt small) */
function leaf(m, x, y, z, rng, s, tilt) { const a = rng.range(0, TAU), c = Math.cos(a) * s, d = Math.sin(a) * s, t = () => rng.range(-tilt, tilt) * s; const p = V(x + c * 1.3, y + t(), z + d * 1.3), q = V(x + d * .75, y + t() + .01, z - c * .75), r = V(x - c, y + t(), z - d), o = V(x - d * .75, y + t() + .01, z + c * .75); m.quad(p, q, r, o, 0, B.W.y + .3, .1, B.W.y + .15, 1.15, .95, .75, .95); }

// ---------------------------------------------------------------- wall decor (local frame: x along the wall, +z out of it)
const WALLDECOR = {
  sign(X, d) { const { m, D, rng } = X, tl = rng.range(-.05, .05), n = rng.pick(['sign0', 'sign1', 'sign2', 'corp', 'corp']), w = d.w * .5, h = .36; m.at(d.x, d.y - .02, d.z, d.rot, 0, tl); m.col(0xffffff); m.box(-w - .03, -h - .03, .02, w + .03, h + .03, .075, { k: .9, top: 1.7 }); for (const x of [-w + .06, w - .06]) m.box(x - .03, -h - .12, -.04, x + .03, h + .12, .05, { k: .6 }); D.at(d.x, d.y - .02, d.z, d.rot, 0, tl); D.col(0xffffff, .95); wallDecal(D, -w, -h, w, h, .082, cellUV(n)); D.at(d.x, d.y, d.z, d.rot); D.al = .7; wallDecal(D, -w, -h - .75, w, -h - .06, .02, cellUV('drip')); D.al = 1; },
  pipes(X, d) {
    const { m, rng, D } = X, cs = PIPEC[X.def.theme]; m.at(d.x, d.y, d.z, d.rot); const P = [[-.26, .1], [.02, .065], [.26, .085]]; P.forEach(([x, r], i) => { const z = .24; m.col(cs[i % cs.length], 2); m.tube([V(x, 0, z), V(x, 1.4, z), V(x, 2.86, z)], r, 9, { b: i === 1 ? B.R : B.M }); m.tube([V(x, 2.86, z), V(x, 2.95, z - .04), V(x, 2.98, z - .26)], r, 9, { b: B.M }); for (const y of [.1, 1.05, 2.1]) m.tube([V(x, y - .04, z), V(x, y + .04, z)], r * 1.5, 9, { k: .85, cap: true }); });
    m.col(0xffffff); for (const y of [.55, 1.75]) m.box(-.42, y, 0, .42, y + .08, .15, { k: .75, top: 1.4 }); m.col(rng.pick([0x9a3a24, 0xa07a2c]), 1.5); const wh = (x, y, r) => { const pts = []; for (let i = 0; i <= 12; i++) pts.push(V(x + Math.cos(i / 12 * TAU) * r, y + Math.sin(i / 12 * TAU) * r, .47)); m.tube(pts, .026, 5, { b: B.W }); m.box(x - r, y - .02, .45, x + r, y + .02, .485, { b: B.W }); m.box(x - .02, y - r, .45, x + .02, y + r, .485, { b: B.W }); m.tube([V(x, y, .3), V(x, y, .5)], .035, 6, { b: B.M, cap: true }); }; wh(-.26, 1.25, .17); wh(.26, .82, .13); D.at(d.x, d.y, d.z, d.rot); D.col(0xffffff); D.al = .8; wallDecal(D, -.7, 0, .7, 1.3, .015, cellUV('drip')); D.al = 1;
  },
  vent(X, d) {
    const { m, G } = X, w = d.w * .5, h = .42; m.at(d.x, d.y, d.z, d.rot); G.at(d.x, d.y, d.z, d.rot); m.col(0xffffff); const y0 = -h, y1 = h; m.box(-w - .1, y0 - .1, 0, -w, y1 + .1, .17, { k: 1, top: 1.6 }); m.box(w, y0 - .1, 0, w + .1, y1 + .1, .17, { k: 1, top: 1.6 }); m.box(-w, y1, 0, w, y1 + .1, .17, { k: 1.05, top: 1.7 }); m.box(-w, y0 - .1, 0, w, y0, .17, { k: 1, top: 1.7 });
    const l = X.lamp(d, 'vent'); G.fix = null; G.g = X.chan(l); G.col(l ? l.color : X.def.cold, l ? .62 : .12); const uv = cellUV('vent'); G.quad(V(-w, y0, .03), V(w, y0, .03), V(w, y1, .03), V(-w, y1, .03), uv[0], uv[3], uv[2], uv[1]); G.fix = X.white;
    m.col([.16, .17, .18]); for (let i = 0; i < 6; i++) { const y = y0 + .07 + i * (y1 - y0) / 6, o = m.push(0, y, .1, 0, .6); m.box(-w, -.028, -.045, w, .012, .05, { b: B.M, k: 3, top: 3.4 }); m.pop(o); } m.box(-.03, y0, .1, .03, y1, .155, { b: B.M, k: 3 }); m.col(0xffffff); for (const x of [-w - .05, w + .05]) for (const yy of [y0 - .05, y1 + .05]) m.blob(x, yy, .17, .028, .028, .02, 6, 3, { b: B.M, k: 1.5 });
  },
  window(X, d) {
    const { m, G, D } = X, w = d.w * .5, h = .68, uv = cellUV(X.rng.chance(.5) ? 'win0' : 'win1'); m.at(d.x, d.y + .02, d.z, d.rot); G.at(d.x, d.y + .02, d.z, d.rot); const l = X.lamp(d, 'daylight'); G.fix = null; G.g = X.chan(l); G.col(0xffffff, .62 + X.def.nature * .4); G.quad(V(-w, -h, .09), V(w, -h, .09), V(w, h, .09), V(-w, h, .09), uv[0], uv[3], uv[2], uv[1]); G.fix = X.white;
    m.col(0xffffff); const q = { b: B.M, k: 1.1, top: 1.9 }; m.box(-w - .15, -h - .14, 0, -w, h + .14, .2, q); m.box(w, -h - .14, 0, w + .15, h + .14, .2, q); m.box(-w, h, 0, w, h + .14, .2, q); m.box(-w - .22, -h - .2, 0, w + .22, -h, .28, { b: B.N, k: 1.1, top: 1.7 }); m.col([.16, .165, .17]); for (const x of [-w / 3, w / 3]) m.box(x - .035, -h, .08, x + .035, h, .16, { b: B.M, k: 3.4 }); m.box(-w, .1, .08, w, .17, .15, { b: B.M, k: 3.2, top: 5 }); for (let i = 0; i < 9; i++) { const x = -w + (i + .5) * w * 2 / 9; m.box(x - .012, -h, .11, x + .012, h, .13, { b: B.M, k: 2.4, f: 'ZX' }); }
    D.at(d.x, d.y, d.z, d.rot); D.col(0xffffff); D.al = .7; wallDecal(D, -w, -h - .95, w, -h - .2, .02, cellUV('drip')); D.al = 1;
  },
  hazardstripe(X, d) { const { m } = X, w = d.w * .5; m.at(d.x, d.y, d.z, d.rot); m.col(0xffffff); m.quad(V(-w, .55, .012), V(w, .55, .012), V(w, .86, .012), V(-w, .86, .012), d.x, B.Z.y + .28, d.x + d.w, B.Z.y + .02, 1.15); m.box(-w, .3, 0, w, .4, .1, { b: B.R, k: 1.2, top: 1.7 }); },
  vines(X, d) {
    const { m, rng } = X, w = d.w * .5; m.at(d.x, d.y, d.z, d.rot); const g = lin(X.def.growth, 1.1), dry = lin(0x75602f); for (let i = 0; i < 9; i++) { let x = rng.range(-w, w), y = 3.27; const len = rng.range(1, 3.1), pts = [V(x, y, -.2), V(x, y + .03, .06)], n = len / .16 | 0; for (let j = 0; j < n; j++) { x += rng.range(-.07, .07); y -= .16; pts.push(V(x, Math.max(.03, y), .13 + .07 * Math.sin(j * .9 + i) + (y < 1.2 ? .02 : 0))); } m.col([.075, .055, .032]); m.tube(pts, .02, 4, { b: B.N, k: 1.3, k2: .8 });
      for (let j = 0; j < pts.length; j++) for (let q = 0; q < 3; q++) { const p = pts[j]; m.col(vary(rng.chance(.13) ? dry : g, rng, .35), 1.15); const s = rng.range(.07, .12), o = m.push(p[0] + rng.range(-.15, .15), p[1] + rng.range(-.08, .08), p[2] + rng.range(.02, .1), 0, rng.range(.5, 1.2)); leaf(m, 0, 0, 0, rng, s, .5); m.pop(o); } } m.col(0xffffff);
  },
};

// ---------------------------------------------------------------- doors
function doorFrame(X, d) {
  const { m, G, D, rng } = X, stair = d.kind === 'stair', w = d.w / 2, h = d.h, ry = d.axis === 'x' ? 0 : Math.PI / 2, jw = stair ? .46 : .32, dp = stair ? .42 : .32, top = stair ? 3.62 : 3.24; m.at(d.x, d.y, d.z, ry); m.col(0xffffff); const b = stair ? B.D : B.M;
  for (const s of [-1, 1]) { const x0 = s < 0 ? -w - jw : w, x1 = x0 + jw, xi = s < 0 ? -w : w - .07; m.box(x0, 0, -.24, x1, h + .02, dp, { b, k: 1.12, bot: .6, top: 1.6 }); m.box(xi, 0, -.22, xi + .07, h, .24, { k: .8 }); m.box(x0 - .06, 0, .1, x1 + (s < 0 ? 0 : .06), .34, dp + .07, { b: B.N, k: 1, top: 1.6 });
    if (stair) { m.quad(V(x0 + .06, .4, dp + .012), V(x1 - .06, .4, dp + .012), V(x1 - .06, h - .1, dp + .012), V(x0 + .06, h - .1, dp + .012), 0, 0, 0, 0); const n = m.n - 4; for (const [k, u, v] of [[0, 0, .27], [1, 0, .03], [2, 2.1, .03], [3, 2.1, .27]]) { m.U[(n + k) * 2] = u / SHEET; m.U[(n + k) * 2 + 1] = (B.Z.y + v) / SHEET; } for (let k = 0; k < 4; k++) { const q = (n + k) * 3; m.C[q] = m.C[q + 1] = m.C[q + 2] = 1.35; } }
    else { m.box(x0 + .09, .5, dp, x1 - .09, h - .25, dp + .035, { k: .7 }); for (const y of [.62, 1.5, 2.2]) m.box(x0 + .03, y, dp, x1 - .03, y + .1, dp + .05, { k: 1.15, top: 1.6 }); } }
  m.box(-w - jw - .04, h - .02, -.24, w + jw + .04, top - .16, dp, { b, k: 1.1, f: 'xXYzZy', bot: .7, top: 1.5 }); m.box(-w - jw - .1, top - .16, -.27, w + jw + .1, top, dp + .07, { b: B.M, k: 1.1, top: 1.65 }); m.box(-w - jw - .02, h - .06, .1, w + jw + .02, h + .07, dp + .08, { b: B.M, k: .95, f: 'xXYZy', top: 1.6 });
  m.quad(V(-w, .012, .34), V(w, .012, .34), V(w, .012, .12), V(-w, .012, .12), 0, B.Z.y + .26, w * 2, B.Z.y + .04, 1.1); m.box(-w, -.02, -.2, w, .016, .12, { b: B.M, k: .8, f: 'YZ', top: 1.15 });
  // status light strip in a hooded housing
  const sy = h + .16, sw = stair ? .75 : .55; m.box(-sw - .07, sy - .07, dp, sw + .07, sy + .11, dp + .09, { k: .55, top: 2.2 }); G.at(d.x, d.y, d.z, ry); const ch = X.newChan(); G.g = ch; G.col(0xffffff); G.box(-sw, sy - .025, dp + .06, sw, sy + .06, dp + .1, { k: 1, side: 1, bot: 1, top: 1, f: 'ZYX' });
  for (const s of [-1, 1]) { m.box(s * (w + jw / 2) - .07, h - .12, dp, s * (w + jw / 2) + .07, h + .1, dp + .12, { k: .5, top: 2 }); G.box(s * (w + jw / 2) - .045, h - .08, dp + .09, s * (w + jw / 2) + .045, h + .02, dp + .135, { side: 1.1, bot: 1, f: 'ZX' }); }
  D.at(d.x, d.y, d.z, ry); D.col(0xffffff, .95);
  if (stair) { const s = .38, y = h + .56; m.col(0xffffff); m.box(-s - .05, y - s - .05, dp, s + .05, y + s + .05, dp + .1, { k: .8, top: 1.9 }); D.col(0xffffff, 1.5); wallDecal(D, -s, y - s, s, y + s, dp + .107, cellUV('stair')); for (const q of [-1, 1]) { D.col([.5, .42, .2]); wallDecal(D, q * 1.05 - .42, y - .3, q * 1.05 + .42, y + .16, dp + .012, labelUV('EXIT')); } }
  else { D.col([.5, .48, .42]); wallDecal(D, w - .72, h + .2, w - .02, h + .54, dp + .012, labelUV(rng.pick(['07', '12', 'A4', 'C3', 'LAB']))); }
  D.al = .75; D.col(0xffffff, .9); wallDecal(D, -w, h + .02, w * .4, top - .2, dp + .008, cellUV('drip')); D.al = 1;
  let rd = -1; if (stair) { const x = w + .2, y = 1.32; m.col(0xffffff); m.box(x - .17, y - .25, dp, x + .17, y + .27, dp + .13, { b: B.M, k: .75, top: 2 }); m.col([.03, .035, .04]); m.box(x - .12, y - .2, dp + .13, x + .12, y - .02, dp + .16, { b: B.W, top: 3 }); m.col(0xffffff); rd = X.newChan(); G.g = rd; G.box(x - .12, y + .05, dp + .12, x + .12, y + .2, dp + .15, { side: 1.3, bot: 1, f: 'ZXY' }); }
  G.g = 0; return { ch, rd };
}
function doorLeafGeo(d) { // left leaf, local origin = door centre; mirrored by rotation about y for the right one
  const m = new Mesher(); m.K = [2, .5]; const w = d.w / 2, h = d.h - .02, z = .07, stair = d.kind === 'stair'; m.col(0xffffff);
  for (const s of [1, -1]) { m.at(s > 0 ? -w / 2 : -w / 2, 0, 0, s > 0 ? 0 : Math.PI); const a = w / 2; m.box(-a, 0, 0, a, h, z * .62, { b: B.D, k: 1.1, bot: .7, f: s > 0 ? 'xXYZ' : 'xXYZ', top: 1.6 });
    m.box(-a, 0, z * .5, -a + .13, h, z, { k: 1.15, bot: .7 }); m.box(a - .13, 0, z * .5, a, h, z, { k: 1.15, bot: .7 }); for (const [y, q] of [[0, .3], [1.0, .16], [1.75, .14], [h - .2, .2]]) m.box(-a + .13, y, z * .5, a - .13, y + q, z, { k: 1.05, top: 1.8 });
    m.quad(V(-a + .13, .3, z + .004), V(a - .13, .3, z + .004), V(a - .13, .58, z + .004), V(-a + .13, .58, z + .004), 0, B.Z.y + .27, w - .26, B.Z.y + .03, 1.2); m.box(-.2, 1.26, z * .5, .2, 1.68, z + .01, { b: B.R, k: 1, top: 1.9 }); m.col([.03, .04, .05]); m.box(-.14, 1.32, z, .14, 1.62, z + .014, { b: B.O, k: 1.4 }); m.col(0xffffff); if (stair) m.box(-a + .2, .66, z * .5, a - .2, .94, z + .02, { b: B.R, k: 1.2, top: 2 }); else { const o = m.push(0, 2.0, z * .8, 0, 0, .0); m.box(-a + .2, -.02, 0, a - .2, .12, .02, { b: B.D, k: 1.5 }); m.pop(o); } }
  return m.build();
}

// ---------------------------------------------------------------- hazards
function plateStatic(X, h) {
  const { m, D } = X, w = h.x1 - h.x0, d = h.z1 - h.z0, f = .17; m.at(h.x0, h.y, h.z0); m.col([.085, .085, .09]); m.box(0, 0, 0, w, .07, f, { b: B.W, top: 1.5 }); m.box(0, 0, d - f, w, .07, d, { b: B.W, top: 1.5 }); m.box(0, 0, f, f, .07, d - f, { b: B.W, top: 1.5 }); m.box(w - f, 0, f, w, .07, d - f, { b: B.W, top: 1.5 }); m.col(0xffffff);
  const e = f * .5 + .035, c = f * .5 - .035; for (const [x0, z0, x1, z1] of [[c, c, w - c, e], [c, d - e, w - c, d - c]]) m.quad(V(x0, .074, z1), V(x1, .074, z1), V(x1, .074, z0), V(x0, .074, z0), 0, B.Z.y + .24, w, B.Z.y + .06, 1.5); for (const x of [c, w - e]) m.quad(V(x, .074, d - c), V(x + .07, .074, d - c), V(x + .07, .074, c), V(x, .074, c), 0, B.Z.y + .24, .3, B.Z.y + .06, 1.3);
  m.quad(V(f, .03, d - f), V(w - f, .03, d - f), V(w - f, .03, f), V(f, .03, f), 0, B.M.y + .86, w, B.M.y + .04, .5); const iw = w - f * 2, id = d - f * 2, nx = Math.max(3, Math.round(iw / .4)), nd = Math.max(3, Math.round(id / .4)); m.col([1, .82, .62]); for (let i = 0; i < nx; i++) { const x = f + iw * (i + .5) / nx; m.box(x - .12, .02, f + .05, x + .12, .05, d - f - .05, { b: B.M, k: 1.1, top: 1.35, bot: .5 }); } m.col([.25, .24, .23]); for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) m.blob(f + iw * (i + .5) / nx, .05, f + id * (j + .5) / nd, .06, .035, .06, 7, 3, { b: B.M, k: 2.2, hemi: true });
  m.col(0xffffff); for (const [x, z] of [[f / 2, f / 2], [w - f / 2, f / 2], [f / 2, d - f / 2], [w - f / 2, d - f / 2]]) m.box(x - .12, 0, z - .12, x + .12, .13, z + .12, { b: B.M, k: .9, top: 1.5 }); m.col([.05, .05, .055]); m.tube([V(w * .3, .04, 0), V(w * .3 - .1, .04, -.3), V(w * .3 - .5, .04, -.42), V(w * .3 - .9, .03, -.36)], .04, 6, { b: B.W, cap: true, k: 1.3 });
  D.col(0xffffff); D.al = .75; floorDecal(D, X, h.x0 + w / 2, h.z0 + d / 2, 0, w * .85, d * .85, cellUV('scorch'), .005); D.al = 1;
}
const arcPool = [], ARC_V = `varying vec2 vP; attribute vec2 uv2; void main(){ vP=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`.replace('attribute vec2 uv2; ', '');
const ARC_F = `varying vec2 vP; uniform vec2 uS; uniform float uT,uOn,uWarn,uIdle; 
  float h1(float n){ return fract(sin(n*127.1)*43758.5453); } float ns(float x,float s){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i+s*17.),h1(i+1.+s*17.),f)-.5; }
  void main(){ vec2 p=vP*uS; float e=min(min(p.x,uS.x-p.x),min(p.y,uS.y-p.y)); float rim=smoothstep(.17,.03,e)*step(0.,e); vec3 c=vec3(0.);
    c += vec3(.16,.30,.42)*uIdle*smoothstep(.10,.0,abs(e-.19))*.55;
    float pu=.5+.5*sin(uT*17.); c += vec3(.95,.27,.02)*uWarn*(.35+.65*pu)*(smoothstep(.075,.03,abs(e-.09))+.16*smoothstep(.7,.0,e));
    if(uOn>.01){ float k=floor(uT*22.); float a=0.;
      for(int i=0;i<4;i++){ float s=k+float(i)*13.7, y=(h1(s)*.8+.1)*uS.y; y+= (ns(p.x*2.3,s)*.55+ns(p.x*7.,s+3.)*.24+ns(p.x*17.,s+5.)*.10); float d=abs(p.y-y); a+=(.015/(d+.012))*smoothstep(.42,.0,d); }
      for(int i=0;i<3;i++){ float s=k+float(i)*7.3+91., x=(h1(s)*.8+.1)*uS.x; x+= (ns(p.y*2.3,s)*.55+ns(p.y*7.,s+3.)*.24+ns(p.y*17.,s+5.)*.10); float d=abs(p.x-x); a+=(.015/(d+.012))*smoothstep(.42,.0,d); }
      float ins=smoothstep(.02,.14,e); vec3 b=mix(vec3(.22,.5,1.),vec3(.95,1.05,1.2),smoothstep(.55,1.5,a)); c+=b*min(max(a-.12,0.)*1.25,2.4)*ins*uOn; c+=vec3(.015,.06,.16)*uOn*(.7+.3*h1(k))*ins; c+=vec3(.12,.34,.8)*rim*uOn*.6*(.6+.4*h1(k+4.)); }
    gl_FragColor=vec4(c,1.); }`;
function arcMat() { return arcPool.pop() || new THREE.ShaderMaterial({ vertexShader: ARC_V, fragmentShader: ARC_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uS: { value: new THREE.Vector2(1, 1) }, uT: uniforms.uTime, uOn: { value: 0 }, uWarn: { value: 0 }, uIdle: { value: 1 } } }); }
function sawStatic(X, h) {
  const { m, D } = X, ax = Math.abs(h.bx - h.ax) > Math.abs(h.bz - h.az), L = ax ? h.bx - h.ax : h.bz - h.az; m.at(h.ax, h.y, ax ? h.az : h.az, ax ? 0 : -Math.PI / 2); m.col(0xffffff); const e = .62; // local +x along the rail
  m.box(-e, 0, -.26, L + e, .035, .26, { b: B.M, k: .8, top: 1 }); m.col([.02, .02, .022]); m.quad(V(-e + .1, .037, .055), V(L + e - .1, .037, .055), V(L + e - .1, .037, -.055), V(-e + .1, .037, -.055), 0, B.W.y + .3, 1, B.W.y + .1, 1); m.col(0xffffff); for (const z of [-.12, .12]) m.box(-e + .05, .03, z - .035, L + e - .05, .085, z + .035, { b: B.R, k: 1.4, top: 2 }); for (const x of [-e - .06, L + e - .12]) m.box(x, 0, -.3, x + .18, .2, .3, { b: B.M, k: .9, top: 1.5 });
  for (const s of [-1, 1]) m.quad(V(-e, .04, s > 0 ? .255 : -.18), V(L + e, .04, s > 0 ? .255 : -.18), V(L + e, .04, s > 0 ? .18 : -.255), V(-e, .04, s > 0 ? .18 : -.255), 0, B.Z.y + .27, L + 2 * e, B.Z.y + .03, 1.25);
  D.col(X.def.fluid, .45); D.al = .9; for (let i = 0; i < 3; i++) { const t = X.rng.range(0, 1); floorDecal(D, X, lerp(h.ax, h.bx, t), lerp(h.az, h.bz, t), X.rng.range(0, 6), .8, .6, cellUV('stain' + (i & 1)), .006); } D.al = 1; return ax;
}
function sawGeos() {
  const b = new Mesher(), n = 18, r1 = .55, r0 = .435, t = .028; b.col(0xffffff); const P = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, c = TAU / n; P.push([Math.cos(a) * r0, Math.sin(a) * r0]); P.push([Math.cos(a + c * .72) * r1, Math.sin(a + c * .72) * r1]); }
  for (const s of [1, -1]) { b.col([.42, .44, .47]); const c = b.v(0, 0, s * t, 0, 0, s, .5, B.W.y + .25, .55), i0 = b.n; P.forEach(([x, y], i) => b.v(x, y, s * t * .5, x * .5, y * .5, s, .5 + x * .3, B.W.y + .25 + y * .3, i & 1 ? 1.9 : .95)); for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; s > 0 ? b.I.push(c, i0 + i, i0 + j) : b.I.push(c, i0 + j, i0 + i); } b.col([.12, .022, .018]); for (let i = 0; i < 5; i++) { const a = i * 1.9 + s, q = .28 + .1 * (i % 3); b.blob(Math.cos(a) * q, Math.sin(a) * q, s * t * .9, .11, .05, .008, 7, 3, { b: B.O }); } b.col(0xffffff); }
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; b.quad(V(p[0], p[1], t * .5), V(p[0], p[1], -t * .5), V(q[0], q[1], -t * .5), V(q[0], q[1], t * .5), 0, B.W.y + .2, .1, B.W.y + .15, 2.2); }
  b.tube([V(0, 0, -.09), V(0, 0, .09)], .1, 9, { b: B.R, k: 1.4, cap: true }); for (let i = 0; i < 4; i++) { const a = i * TAU / 4; b.col([.03, .03, .034]); b.blob(Math.cos(a) * .22, Math.sin(a) * .22, .03, .045, .045, .01, 7, 3, { b: B.W }); b.blob(Math.cos(a) * .22, Math.sin(a) * .22, -.03, .045, .045, .01, 7, 3, { b: B.W }); }
  const k = new Mesher(); k.col(0xffffff); for (const s of [-1, 1]) { k.box(-.32, .05, s * .15 - .06, .32, .2, s * .15 + .06, { b: B.D, k: 1.3, top: 1.8 }); k.box(-.11, .2, s * .13 - .035, .11, .3, s * .13 + .035, { b: B.M, k: 1.2, top: 1.7 }); } return [b.build(), k.build()];
}

// ---------------------------------------------------------------- shared special materials
const MAXG = 48; let decalMat = null, puddleMat = null; const glowPool = [];
function initMats() {
  if (decalMat) return; const tex = initAtlas();
  decalMat = cutMaterial(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, roughness: .82, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), { cutaway: true }); decalMat.forceSinglePass = true;
  // Puddles: dark smooth water. Every point light in the scene (lamps + flare, already flickering) is mirrored as a stretched wavering streak toward the camera.
  puddleMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .09, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  puddleMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uniforms.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPd;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPd=position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vPd; uniform float uTime;
      vec2 rip(vec2 p){ float t=uTime; return vec2(sin(p.x*4.1+p.y*1.3+t*1.1+sin(p.y*3.1)) *.8+.5*sin(p.x*-7.7+p.y*5.9+t*1.7), sin(p.y*4.7-p.x*1.9-t*.9+sin(p.x*2.7))*.8+.5*sin(p.y*7.3+p.x*3.3-t*1.5)); }`)
      .replace('#include <normal_fragment_maps>', `vec2 rp=rip(vPd); vec3 pN0=normal; normal=normalize(normal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz*.0035);`)
      .replace('#include <opaque_fragment>', `
      #if NUM_POINT_LIGHTS > 0
      { vec3 P=-vViewPosition, R=reflect(vec3(0.,0.,-1.),normal), ac=vec3(1.,0.,0.), al=normalize(cross(R,ac)); vec3 add=vec3(0.);
        for(int i=0;i<NUM_POINT_LIGHTS;i++){ vec3 lc=pointLights[i].color; float li=max(lc.r,max(lc.g,lc.b)); if(li<.01) continue; vec3 L=pointLights[i].position-P; float s=dot(L,R); if(s<=0.) continue; vec3 d=L-R*s; float a=dot(d,ac)+rp.x*.035, b=dot(d,al); float w=.13+.03*rp.y; 
          float k=exp(-a*a/(w*w))*exp(-b*b/3.) + .11*exp(-a*a/.8)*exp(-b*b/6.); k*=smoothstep(9.,3.,s)*(.86+.14*rp.y); add+=lc/li*min(li,16.)*k; }
        outgoingLight += add*.062; outgoingLight += vec3(.0050,.0075,.0100)*(1.+.3*rp.x); }
      #endif
      #include <opaque_fragment>`);
  }; puddleMat.customProgramCacheKey = () => 'env-puddle';
}
function glowMat() {
  if (glowPool.length) return glowPool.pop(); const u = { value: Array.from({ length: MAXG }, () => new THREE.Vector3(1, 1, 1)) }, m = cutMaterial(new THREE.MeshBasicMaterial({ map: initAtlas(), vertexColors: true }), { cutaway: true }), base = m.onBeforeCompile;
  m.onBeforeCompile = sh => { base(sh); sh.uniforms.uG = u; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float aG; uniform vec3 uG[${MAXG}]; varying vec3 vG;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=uG[int(aG+.5)];'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vG;'); };
  m.customProgramCacheKey = () => 'env-glow'; m.userData.g = u.value; return m;
}

// ---------------------------------------------------------------- room floor
function roomFloor(r, def, rng) {
  const g = .7, nx = Math.ceil((r.x1 - r.x0) / g), nd = Math.ceil((r.z1 - r.z0) / g), n = (nx + 1) * (nd + 1), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2), I = [], ou = rng.int(0, 7) * .125, ov = rng.int(0, 7) * .125, rot = rng.chance(.5), paths = [...r.holes.N.map(h => [(h[0] + h[1]) / 2, r.z0]), ...r.holes.S.map(h => [(h[0] + h[1]) / 2, r.z1]), ...r.holes.W.map(h => [r.x0, (h[0] + h[1]) / 2]), ...r.holes.E.map(h => [r.x1, (h[0] + h[1]) / 2])];
  for (let j = 0, k = 0; j <= nd; j++) for (let i = 0; i <= nx; i++, k++) {
    const x = lerp(r.x0, r.x1, i / nx), z = lerp(r.z0, r.z1, j / nd); P.set([x, r.y, z], k * 3); N[k * 3 + 1] = 1; const a = x / SHEET + ou, b = z / SHEET + ov; U[k * 2] = rot ? b : a; U[k * 2 + 1] = rot ? -a : b;
    const e = Math.min(x - r.x0, z - r.z0, (r.x1 - x) * 1.5, (r.z1 - z) * 1.5); let q = lerp(.55, 1.02, smooth(0, 1.5, e)) * (.78 + .5 * nz(x * 37 + r.seed % 997, z * 37, 1)); let w = 0; for (const [px, pz] of paths) { const dx = r.cx - px, dz = r.cz - pz, t = clamp(((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - px - dx * t, z - pz - dz * t); w = Math.max(w, Math.exp(-d * d * .7)); } q *= 1 + w * .22; const t = nz(x * 23 + 500, z * 23 + r.seed % 611, 1) - .5, gn = def.nature * Math.max(0, t) * .5; C[k * 3] = q * (1 + t * .16 - gn); C[k * 3 + 1] = q; C[k * 3 + 2] = q * (1 - t * .16 - gn);
  }
  for (let j = 0; j < nd; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; I.push(a, c, b, b, c, c + 1); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setIndex(I); G.computeBoundingSphere(); return G;
}

// ---------------------------------------------------------------- env
export function createEnv() {
  initNoise(); initMats();
  return { build(level) { return buildLevel(level); } };
}
function buildLevel(level) {
  const def = level.def, theme = def.theme, S = STYLE[theme], mats = levelMats(level), gm = glowMat(), uG = gm.userData.g, group = new THREE.Group(); group.name = 'env'; uG.forEach(v => v.set(1, 1, 1));
  const geos = [], arcs = []; let chans = 2; const lampCh = [], white = (() => { const u = cellUV('white', 60); return [u[0], u[1]]; })();
  const newChan = () => Math.min(MAXG - 1, chans++), chan = l => { if (!l) return 0; const c = newChan(); lampCh.push([l, c]); return c; };
  const lampNear = (d, kind) => level.lamps.find(l => l.kind === kind && l.room === d.room && Math.hypot(l.x - d.x, l.z - d.z) < 2);
  const hz = level.hazards.map(h => h.kind === 'plate' ? [h.x0 - .15, h.z0 - .15, h.x1 + .15, h.z1 + .15] : [Math.min(h.ax, h.bx) - .75, Math.min(h.az, h.bz) - .35, Math.max(h.ax, h.bx) + .75, Math.max(h.az, h.bz) + .35]); const hit = (x, z) => hz.some(h => x > h[0] && x < h[2] && z > h[1] && z < h[3]);
  const zone = (base, z, room) => { const c = !room, st = c && z === level.stairwell, pc = !c ? [[z.x0, z.z0, z.x1, z.z1, z.y]] : stepsOf(z, st).map(([a, b, y]) => z.axis === 'z' ? [z.x0, a, z.x1, b, y] : [a, z.z0, b, z.z1, y]), ax = z.axis === 'z' ? 1 : 0;
    return Object.assign(Object.create(base), { room, pieces: pc, bx0: z.x0, bx1: z.x1, bz0: z.z0, bz1: z.z1, hit: c ? () => false : hit, wood: false, inside: (x, y, m = 0) => x > z.x0 + m && x < z.x1 - m && y > z.z0 + m && y < z.z1 - m, top: c ? (x, y) => { const v = ax ? y : x; for (const p of pc) if (v <= p[2 + ax]) return p[4]; return pc[pc.length - 1][4]; } : () => z.y }); };
  // corridors + stairwell belong to the room whose back wall holds their door
  const owner = c => level.rooms.find(r => c.axis === 'z' ? Math.abs(r.z0 - c.z1) < .05 && c.x0 > r.x0 && c.x1 < r.x1 : Math.abs(r.x0 - c.x1) < .05 && c.z0 > r.z0 && c.z1 < r.z1) || level.rooms[0];
  const passages = [...level.corridors, level.stairwell], doorsOut = [];
  const add = (geo, mat, g, cast, order = 0) => { geos.push(geo); const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; g.add(m); return m; };
  const leafGeo = {}; for (const k of ['room', 'stair']) { const d = level.doors.find(q => q.kind === k); if (d) geos.push(leafGeo[k] = doorLeafGeo(d)); } let sawG = null;

  for (const r of level.rooms) {
    const g = new THREE.Group(); g.name = 'room' + r.id; group.add(g); const m = new Mesher(), D = new Mesher({ alpha: true, raw: true }), G = new Mesher({ glow: true, raw: true }), W = new Mesher({ alpha: true, raw: true }); G.fix = white; const K = m.K = D.K = G.K = [0, 0], setK = (a, o) => { K[0] = a; K[1] = o; };
    const base = { m, D, G, W, def, white, newChan, chan, lamp: lampNear }, X = zone(base, r, r); X.rng = new RNG(r.seed); const rng = X.rng;
    add(roomFloor(r, def, rng), mats.floor, g, false);
    const wd = level.decor.filter(d => d.wall && d.room === r.id);
    for (const w of level.walls) if (w.room === r.id) { if (w.kind === 'back') { w.side === 'N' ? setK(2, w.z1 + .2) : setK(1, w.x1 + .2); const f = wallFrame(w), occ = wd.filter(d => d.kind !== 'vines' && d.kind !== 'hazardstripe' && (w.side === 'N') === (d.nz === 1)).map(d => [f.s(d) - d.w / 2 - .1, f.s(d) + d.w / 2 + .1]); backWall(m, w, S, theme, def, rng, occ, null); setK(0, 0); } else { setK(1, -1e6); frontWall(m, w, def, rng, null); setK(0, 0); } }
    { // slab face under the tall walls' cut ends
      m.at(r.x0 - T, r.y, r.z1 + T); skirt(m, T, [0, T], rng, 3, false); m.at(r.x1 + T, r.y, r.z0, Math.PI / 2); skirt(m, T, [0, T], rng, 4, false); }
    // extra wear: corner grime, scorch marks, drains near the doors
    D.col(0xffffff); for (let i = 0; i < 3 + def.damage * 4; i++) { const sc = rng.chance(def.damage * .35); D.al = sc ? rng.range(.4, .6) : rng.range(.45, .85); const s = rng.range(.8, 1.9); floorDecal(D, X, rng.range(r.x0, r.x1), rng.range(r.z0, r.z1), rng.range(0, 6), s, s, cellUV(sc ? 'scorch' : 'grime'), .004); } D.al = 1;
    for (const [side, hs] of Object.entries(r.holes)) for (const [a, b] of hs) { D.col([.36, .27, .1]); D.al = .7; const c = (a + b) / 2, n = side === 'N' || side === 'S'; if (side === 'N' || side === 'W') floorDecal(D, X, n ? c : r.x0 + .62, n ? r.z0 + .62 : c, n ? 0 : Math.PI / 2, (b - a) / 2, .13, cellUV('stripe')); D.al = 1; }
    for (const h of level.hazards) if (h.room === r.id) {
      if (h.kind === 'plate') { plateStatic(X, h); const mt = arcMat(), w = h.x1 - h.x0, d = h.z1 - h.z0, q = new THREE.PlaneGeometry(w, d); q.rotateX(-Math.PI / 2); q.translate((h.x0 + h.x1) / 2, h.y + .1, (h.z0 + h.z1) / 2); mt.uniforms.uS.value.set(w, d); mt.uniforms.uOn.value = 0; mt.uniforms.uWarn.value = 0; const mesh = add(q, mt, g, false, 3); mesh.receiveShadow = false; arcs.push({ h, mt }); }
      else { const ax = sawStatic(X, h); sawG = sawG || sawGeos().map(q => (geos.push(q), q)); const c = new THREE.Group(); c.position.set(h.x, h.y, h.z); c.rotation.y = ax ? 0 : -Math.PI / 2; const bl = new THREE.Mesh(sawG[0], mats.solid), ca = new THREE.Mesh(sawG[1], mats.solid); bl.position.y = .13; bl.castShadow = bl.receiveShadow = ca.receiveShadow = true; c.add(bl, ca); g.add(c); arcs.push({ h, saw: c, bl }); }
    }
    const nat = def.nature > .04 ? def.nature * 3 : 0; for (let i = 0; i < nat; i++) { X.wood = true; m.id(); m.col([.11, .075, .045]); const N = rng.chance(.5); for (let q = 0, x = N ? rng.range(r.x0 + 1, r.x1 - 1) : r.x0 + rng.range(.6, 1.5), z = N ? r.z0 + rng.range(.6, 1.5) : rng.range(r.z0 + 1, r.z1 - 1); q < 3; q++) creep(X, x, z, (N ? -Math.PI / 2 : Math.PI) + rng.range(-.5, .5), rng.range(2, 4), rng.range(.035, .065), rng, 1, 3); X.wood = false; }
    for (const d of level.decor) if (d.room === r.id) { X.rng = new RNG(d.seed); D.al = 1; G.g = 0; m.id(); if (d.wall) d.nz === 1 ? setK(2, r.z0 + .2) : setK(1, r.x0 + .2); (d.wall ? WALLDECOR : DECOR)[d.kind]?.(X, d); setK(0, 0); } X.rng = rng; m.col(0xffffff);
    for (const c of passages) if (owner(c) === r) {
      const st = c === level.stairwell, id = st ? 'stairwell' : 'c' + c.id, Y = zone(base, c, null); Y.rng = new RNG((c.seed || 11) + 5); m.id(); buildSteps(m, c, st, theme, Y.rng);
      const av = c.axis === 'z' ? c.z0 : c.x0, bv = c.axis === 'z' ? c.z1 : c.x1, v0 = av + (st ? 0 : T), v1 = bv - T, ry = v => c.ya + (c.yb - c.ya) * clamp((v - v0) / (v1 - v0), 0, 1), endSide = c.axis;
      for (const w of level.walls) if (w.room === id) {
        const along = (w.side === 'W' || w.side === 'E') === (c.axis === 'z');
        if (!along) { w.side === 'N' ? setK(2, w.z1) : setK(1, w.x1); stairTop(Y, w, c, level); setK(0, 0); continue; }
        const f = wallFrame(w), s0 = w.side === 'W' || w.side === 'E' ? w.z1 : w.x0, sg = w.side === 'W' || w.side === 'E' ? -1 : 1, ya = ry(s0), yb = ry(s0 + sg * f.L), sl = { y0: ya - w.y, ys: (yb - ya) / f.L, h: w.kind === 'back' ? (st ? 2.4 : 2.7) : .42 };
        if (w.kind === 'back') w.side === 'N' ? setK(2, w.z1 + .2) : setK(1, w.x1 + .2); if (w.kind === 'back') backWall(m, w, S, theme, { ...def, damage: def.damage * .6 }, Y.rng, [], sl); else { setK(1, -1e6); frontWall(m, w, def, Y.rng, sl); rail(m, f, sl, -.2, .42, .98, S); } if (w.kind === 'back') { m.at(f.x, f.y, f.z, f.ry); rail(m, f, sl, .2, 0, .95, S); } setK(0, 0);
      }
      for (const d of level.decor) if (d.room === id) { Y.rng = new RNG(d.seed); D.al = 1; G.g = 0; m.id(); DECOR[d.kind]?.(Y, d); } m.col(0xffffff);
      const door = level.doors.find(d => d.id === c.door); if (door) { door.axis === 'x' ? setK(2, door.z + .5) : setK(1, door.x + .5); const o = doorFrame(X, door), dg = (setK(0, 0), new THREE.Group()), geo = leafGeo[door.kind === 'stair' ? 'stair' : 'room']; dg.position.set(door.x, door.y, door.z); dg.rotation.y = door.axis === 'x' ? 0 : Math.PI / 2; g.add(dg); const lv = [0, 1].map(i => { const q = new THREE.Mesh(geo, mats.solid); q.castShadow = q.receiveShadow = true; q.rotation.y = i ? Math.PI : 0; dg.add(q); return q; }); doorsOut.push({ d: door, lv, ...o, last: -1, slide: door.w / 2 - .14 }); }
    }
    add(m.build(), mats.solid, g, true); if (!D.empty) add(D.build(), decalMat, g, false, 1); if (!W.empty) add(W.build(), puddleMat, g, false, 2); if (!G.empty) { const q = add(G.build(), gm, g, false); q.receiveShadow = false; }
  }
  group.updateMatrixWorld(true);
  const env = {
    group,
    update(dt, t, sim) {
      for (const [l, c] of lampCh) { const k = l.level ?? 1; uG[c].set(k, k, k); } { const k = .75 + .35 * Math.sin(t * 1.3); uG[1].set(k, k, k); }
      for (const o of doorsOut) {
        const d = o.d; if (d.open !== o.last) { o.last = d.open; const e = smooth(0, 1, d.open) * o.slide; if (d.broken) { o.lv[0].position.set(-e + .02, .03, .02); o.lv[0].rotation.set(0, .035, .035); o.lv[1].position.set(e - .05, -.02, 0); o.lv[1].rotation.set(0, Math.PI, 0); } else { o.lv[0].position.x = -e; o.lv[1].position.x = e; } }
        const u = uG[o.ch]; if (d.broken) { const k = Math.sin(t * 31 + d.id) + Math.sin(t * 17.3 + d.id * 3) > .9 ? 1.1 : .12; u.set(1.5 * k, .55 * k, .12 * k); } else if (d.locked) { const k = .75 + .35 * Math.sin(t * 3.2); u.set(1.7 * k, .13 * k, .05 * k); } else if (d.open > .5) u.set(.16, .6, .3); else u.set(1.15, .46, .07);
        if (o.rd >= 0) { const r = uG[o.rd]; if (d.locked) { const k = t % 1.2 < .7 ? 1 : .35; r.set(1.7 * k, .12 * k, .05 * k); } else r.set(.2, 1.1, .45); }
      }
      for (const a of arcs) {
        if (a.saw) { a.saw.position.set(a.h.x, a.h.y, a.h.z); a.bl.rotation.z = -(a.h.spin ?? t * 16); }
        else { const u = a.mt.uniforms, on = a.h.phase === 'on' ? 1 : 0, wa = a.h.phase === 'warn' ? 1 : 0, k = 1 - Math.exp(-dt * 22); u.uOn.value += (on - u.uOn.value) * k; u.uWarn.value += (wa - u.uWarn.value) * k; u.uIdle.value = .55 + .25 * Math.sin(t * 2.1) + (Math.sin(t * 37) > .96 ? .8 : 0); }
      }
    },
    dispose() { if (!mats) return; group.removeFromParent(); geos.forEach(g => g.dispose()); geos.length = 0; for (const a of arcs) if (a.mt) arcPool.push(a.mt); arcs.length = 0; doorsOut.length = 0; glowPool.push(gm); mats.users--; group.clear(); env.dispose = () => {}; },
  };
  env.update(0, 0, null); return env;
}
function rail(m, f, sl, d, y0, y1, S) { // sloped handrail
  m.y0 = sl.y0; m.ys = sl.ys; m.col([.62, .46, .2]); m.tube([V(.05, y1, d), V(f.L * .5, y1, d), V(f.L - .05, y1, d)], .032, 6, { b: B.M, cap: true, k: 1.6 }); m.col(0xffffff); const n = Math.max(2, Math.round(f.L / 1.3)); for (let i = 0; i <= n; i++) { const x = .08 + (f.L - .16) * i / n; if (d < 0) m.box(x - .025, y0 - .02, d - .025, x + .025, y1, d + .025, { k: 1.1 }); else m.box(x - .02, y1 - .03, 0, x + .02, y1 + .01, d, { k: .8 }); } m.y0 = m.ys = 0;
}
/** wall at the head of the exit stair with the lit opening */
function stairTop(X, w, c, level) {
  const { m, G, D } = X, day = level.index === 9, f = wallFrame(w), H = w.h, y = c.ya - w.y, L = f.L, mid = L / 2, hw = .92, hh = 2.08; m.at(f.x, f.y, f.z, f.ry); G.at(f.x, f.y, f.z, f.ry); m.col(0xffffff);
  const y0 = y - .7; m.quad(V(0, y0, 0), V(L, y0, 0), V(L, H, 0), V(0, H, 0), 0, B.K.y + 1.6, L, B.N.y + .02, .7, .7, 1, 1); m.box(0, H - .22, -T, L, H, .07, { b: B.T, k: 1.1, top: 1.5 }); for (const x of [0, L]) { const a = x ? 0 : -T, b = x ? -T : 0; m.quad(V(x, y - .42, a), V(x, y - .42, b), V(x, H, b), V(x, H, a), 0, B.N.y + .7, .4, B.N.y + .1, .8, .8, 1.2, 1.2); m.quad(V(x, y - 1.7, a), V(x, y - 1.7, b), V(x, y - .42, b), V(x, y - .42, a), 0, B.K.y + 1.6, .4, B.K.y + .3, 0, 0, 2, 2); }
  for (const s of [-1, 1]) m.box(s < 0 ? mid - hw - .24 : mid + hw, y, 0, s < 0 ? mid - hw : mid + hw + .24, y + hh, .24, { b: B.D, k: 1.2, top: 1.8 }); m.box(mid - hw - .3, y + hh, 0, mid + hw + .3, y + hh + .22, .3, { b: B.D, k: 1.2, top: 1.9 }); m.quad(V(mid - hw - .2, y + hh + .04, .305), V(mid + hw + .2, y + hh + .04, .305), V(mid + hw + .2, y + hh + .18, .305), V(mid - hw - .2, y + hh + .18, .305), 0, B.Z.y + .24, 2.2, B.Z.y + .06, 1.4);
  const uv = cellUV(day ? 'day' : 'portal'); G.fix = null; G.g = 0; G.col(0xffffff, day ? 1.55 : .8); G.quad(V(mid - hw, y + .02, .02), V(mid + hw, y + .02, .02), V(mid + hw, y + hh, .02), V(mid - hw, y + hh, .02), uv[0], uv[3], uv[2], uv[1]); G.fix = X.white; m.box(mid - .03, y, .02, mid + .03, y + hh, .08, { k: .35 }); m.box(mid - hw, y + 1.0, .02, mid + hw, y + 1.07, .1, { k: .35, top: 1.2 });
}
