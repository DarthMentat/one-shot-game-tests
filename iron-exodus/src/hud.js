// Pixel HUD overlay. Every widget is a tiny canvas (1 canvas px = 1 font px) shown at an integer number of device pixels.
// Pixels are composed in a Uint32 buffer, outlined, and uploaded only when the content changes.

// ---------------------------------------------------------------- fonts
const BOLD_SRC = [`
ABCDEFGH
.#####. ######. .#####. #####.. ###### ###### .#####. ##...##
####### ####### ####### ######. ###### ###### ####### ##...##
##...## ##...## ##...## ##..### ##.... ##.... ##...## ##...##
##...## ##...## ##..... ##...## ##.... ##.... ##..... ##...##
####### ######. ##..... ##...## #####. #####. ##.#### #######
##...## ##...## ##..... ##...## ##.... ##.... ##...## ##...##
##...## ##...## ##...## ##..### ##.... ##.... ##...## ##...##
##...## ####### ####### ######. ###### ##.... ####### ##...##
##...## ######. .#####. #####.. ###### ##.... .#####. ##...##`, `
IJKLMNOP
## ....## ##...## ##.... ##....## ##...## .#####. ######.
## ....## ##..### ##.... ###..### ###..## ####### #######
## ....## ##.###. ##.... ######## ####.## ##...## ##...##
## ....## #####.. ##.... ######## ####### ##...## ##...##
## ....## ####... ##.... ##.##.## ##.#### ##...## #######
## ....## #####.. ##.... ##....## ##..### ##...## ######.
## ##..## ##.###. ##.... ##....## ##...## ##...## ##.....
## ###### ##..### ###### ##....## ##...## ####### ##.....
## .####. ##...## ###### ##....## ##...## .#####. ##.....`, `
QRSTUVWXYZ
.#####. ######. .#####. ###### ##...## ##...## ##....## ##...## ##..## #######
####### ####### ####### ###### ##...## ##...## ##....## ##...## ##..## #######
##...## ##...## ##...## ..##.. ##...## ##...## ##....## ###.### ##..## ....###
##...## ##...## ###.... ..##.. ##...## ##...## ##....## .#####. ###### ...###.
##...## ######. .#####. ..##.. ##...## ##...## ##.##.## ..###.. .####. ..###..
##...## #####.. ....### ..##.. ##...## ###.### ######## .#####. ..##.. .###...
##.#### ##.###. ##...## ..##.. ##...## .#####. ######## ###.### ..##.. ###....
######. ##..### ####### ..##.. ####### ..###.. ###..### ##...## ..##.. #######
.###.## ##...## .#####. ..##.. .#####. ...#... ##....## ##...## ..##.. #######`, `
0123456789
.####. ..##.. .####. .####. ...### ###### .####. ###### .####. .####.
###### .###.. ###### ###### ..#### ###### ###### ###### ###### ######
##..## ####.. ##..## ##..## .##.## ##.... ##..## ....## ##..## ##..##
##..## ..##.. ....## ....## ##..## #####. ##.... ...##. ##..## ##..##
##..## ..##.. ...### ..###. ##..## ###### #####. ...##. .####. ######
##..## ..##.. ..###. ....## ###### ....## ###### ..##.. ##..## .#####
##..## ..##.. .###.. ##..## ###### ##..## ##..## ..##.. ##..## ....##
###### ###### ###### ###### ....## ###### ###### ..##.. ###### ######
.####. ###### ###### .####. ....## .####. .####. ..##.. .####. .####.`, `
.,:-+/%!?'()·×
.. .. .. .... ...... ....## ##...## ## .####. ## .## ##. .. .....
.. .. .. .... ...... ....## ##..### ## ###### ## ### ### .. .....
.. .. ## .... ..##.. ...##. ...###. ## ##..## .# ##. .## .. .....
.. .. ## .... ..##.. ...##. ..###.. ## ....## .. ##. .## .. #...#
.. .. .. #### ###### ..##.. .###... ## ...##. .. ##. .## ## ##.##
.. .. .. #### ###### ..##.. ###.... ## ..##.. .. ##. .## ## .###.
.. .. ## .... ..##.. .##... ##...## .. ...... .. ##. .## .. ##.##
## ## ## .... ..##.. .##... #...### ## ..##.. .. ### ### .. #...#
## .# .. .... ...... ##.... ....### ## ..##.. .. .## ##. .. .....`];

const SMALL_SRC = [`
ABCDEFGHIJKLM
.###. ####. .###. ####. ##### ##### .###. #...# ### ...## #...# #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. ....# #..#. #.... ##.##
#...# #...# #.... #...# #.... #.... #.... #...# .#. ....# #.#.. #.... #.#.#
##### ####. #.... #...# ####. ####. #.### ##### .#. ....# ##... #.... #.#.#
#...# #...# #.... #...# #.... #.... #...# #...# .#. ....# #.#.. #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. #...# #..#. #.... #...#
#...# ####. .###. ####. ##### #.... .###. #...# ### .###. #...# ##### #...#`, `
NOPQRSTUVWXYZ
#...# .###. ####. .###. ####. .#### ##### #...# #...# #...# #...# #...# #####
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# #...# #...# ....#
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# .#.#. .#.#. ...#.
#.#.# #...# ####. #...# ####. .###. ..#.. #...# #...# #.#.# ..#.. ..#.. ..#..
#..## #...# #.... #.#.# #.#.. ....# ..#.. #...# .#.#. #.#.# .#.#. ..#.. .#...
#..## #...# #.... #..#. #..#. ....# ..#.. #...# .#.#. ##.## #...# ..#.. #....
#...# .###. #.... .##.# #...# ####. ..#.. .###. ..#.. #...# #...# ..#.. #####`, `
0123456789.,:-+/%!?'()·×
.###. ..#.. .###. .###. ...#. ##### .###. ##### .###. .###. . .. . ... ..... ....# ##..# # .###. # .# #. . .....
#...# .##.. #...# #...# ..##. #.... #.... ....# #...# #...# . .. . ... ..#.. ....# ##..# # #...# # #. .# . .....
#..## ..#.. ....# ....# .#.#. ####. #.... ...#. #...# #...# . .. # ... ..#.. ...#. ...#. # ....# . #. .# . #...#
#.#.# ..#.. ...#. ..##. #..#. ....# ####. ...#. .###. .#### . .. . ### ##### ..#.. ..#.. # ...#. . #. .# # .#.#.
##..# ..#.. ..#.. ....# ##### ....# #...# ..#.. #...# ....# . .. # ... ..#.. .#... .#... # ..#.. . #. .# . ..#..
#...# ..#.. .#... #...# ...#. #...# #...# ..#.. #...# ....# . .# . ... ..#.. #.... #..## . ..... . #. .# . .#.#.
.###. .###. ##### .###. ...#. .###. .###. ..#.. .###. .###. # #. . ... ..... #.... #..## # ..#.. . .# #. . #...#`];

const STENCIL_SRC = [`
ACDEFHIL
...###... .###.###. ###.####. ###.#### ###.#### ###...### ### ###.....
..##.##.. ####.#### ###.##### ###.#### ###.#### ###...### ### ###.....
.###.###. ####.#### ###.##### ###.#### ###.#### ###...### ### ###.....
.###.###. ###...### ###...### ###..... ###..... ###...### ### ###.....
####.#### ###...... ###...### ###..... ###..... ###...### ### ###.....
###...### ###...... ###...### ###.###. ###.###. ###.##### ### ###.....
###.##### ###...... ###...### ###.###. ###.###. ###.##### ### ###.....
###.##### ###...... ###...### ###.###. ###.###. ###.##### ### ###.....
###.##### ###...... ###...### ###..... ###..... ###...### ### ###.....
###...### ###...### ###...### ###..... ###..... ###...### ### ###.....
###...### ####.#### ###.##### ###.#### ###..... ###...### ### ###.####
###...### ####.#### ###.##### ###.#### ###..... ###...### ### ###.####
###...### .###.###. ###.####. ###.#### ###..... ###...### ### ###.####`, `
MNORSTUV
###.....### ###....### .###.###. ###.####. .###.###. ##.###.## ###...### ###...###
####...#### ####...### ####.#### ###.##### ####.#### ##.###.## ###...### ###...###
#####.##### #####..### ####.#### ###.##### ####.#### ##.###.## ###...### ###...###
#####.##### ######.### ###...### ###...### ###...... ...###... ###...### ###...###
#####.##### ######.### ###...### ###...### ###...... ...###... ###...### ###...###
###.#.#.### ###.##.### ###...### ###.##### ########. ...###... ###...### ###...###
###.....### ###.##.### ###...### ###.##### ######### ...###... ###...### ####.####
###.....### ###.##.### ###...### ###.####. .######## ...###... ###...### .###.###.
###.....### ###.###### ###...### ###.###.. ......### ...###... ###...### .###.###.
###.....### ###.###### ###...### ###.####. ......### ...###... ###...### .###.###.
###.....### ###..##### ####.#### ###..#### ####.#### ...###... ####.#### ..##.##..
###.....### ###...#### ####.#### ###...### ####.#### ...###... ####.#### ..##.##..
###.....### ###....### .###.###. ###...### .###.###. ...###... .###.###. ...#.#...`];

function parseFont(src, h, gap, space) {
  const g = new Map();
  for (const block of src) {
    const lines = block.trim().split('\n'), chars = [...lines[0]], rows = lines.slice(1).map(l => l.trim().split(/\s+/));
    chars.forEach((c, i) => {
      const w = rows[0][i].length, bits = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rows[y][i][x] === '#') bits[y * w + x] = 1;
      g.set(c, { w, bits });
    });
  }
  return { h, gap, space, g };
}
export const BOLD = parseFont(BOLD_SRC, 9, 2, 3), SMALL = parseFont(SMALL_SRC, 7, 1, 3), STENCIL = parseFont(STENCIL_SRC, 13, 2, 5), STENCIL_WIDE = { ...STENCIL, gap: 3 };
STENCIL.g.set('X', { w: 9, bits: Uint8Array.from('###...### ###...### ###...### .###.###. .###.###. ..##.##.. ......... ..##.##.. .###.###. .###.###. ###...### ###...### ###...###'.replace(/ /g, ''), c => c === '#' ? 1 : 0) });
{ const r = STENCIL.g.get('R'), bits = r.bits.slice(); for (let y = 8; y < STENCIL.h; y++) for (let x = 3; x < r.w; x++) bits[y * r.w + x] = 0; STENCIL.g.set('P', { w: r.w, bits }); }
export function measure(f, s) {
  let w = 0;
  for (const c of s) w += (c === ' ' ? f.space : (f.g.get(c) || f.g.get('?') || { w: f.space }).w) + f.gap;
  return Math.max(0, w - f.gap);
}

// ---------------------------------------------------------------- palette (0xRRGGBB -> little-endian RGBA)
export const C = (h, a = 255) => ((a << 24) | ((h & 255) << 16) | (h & 0xff00) | (h >>> 16)) >>> 0;
export const mix = (a, b, t) => { let r = 0; for (let s = 0; s < 24; s += 8) r |= Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t) << s; return r; };
const hash = (x, y, s = 0) => { let h = Math.imul(x + 101, 374761393) + Math.imul(y + 57, 668265263) + Math.imul(s + 7, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const OUT = C(0x08080b, 238), SHADOW = C(0x08080b, 120);
export const WHITE = [C(0xe6dcc4), C(0xb9ad93)], BONE = [C(0xc2b9a3), C(0x9a917d)], AMBER = [C(0xf2ac54), C(0xcb7830)], COLD = [C(0xa3b6c6), C(0x8498aa)], DIM = [C(0x77777a), C(0x5d5e63)], HOT = [C(0xfff3d6), C(0xf6d9a0)];

const ICON_COL = { o: C(0xe6dcc4), a: C(0xf2ac54), A: C(0xb4662a), r: C(0xcf4a32), R: C(0x84291d), b: C(0x9db1c2), B: C(0x5d7080), k: C(0x17171c), w: C(0xb9ad93), d: C(0x4a4b52) };
const icon = s => s.trim().split('\n').map(l => l.trim());
const ICONS = {
  kit: icon(`
    ...bbbbb...
    ...b...b...
    ooooooooooo
    ooooookoooo
    aaaaakkaaaa
    aaakkkkkkaa
    aaaakkaaaaa
    aaaakaaaaaa
    AAAAAAAAAAA
    .AAAAAAAAA.`),
  salvage: icon(`
    ....aaa....
    .aa.aaa.aa.
    .aaaaaaaaa.
    ..aaakaaa..
    aaaakkkaaaa
    aaakkkkkaaA
    AAAAkkkAAAA
    ..AAAkAAA..
    .AAAAAAAAA.
    .AA.AAA.AA.
    ....AAA....`),
  wreck: icon(`
    ..ooooooo..
    .ooooooooo.
    oookkkkkooo
    ookrrkrrkoo
    ookkkkkkkoo
    wwwwwwwwwww
    .wwwwwwwww.
    ..ww...ww..
    ..ww...ww..
    .www...www.`),
  card: icon(`
    ..bbbbbbbbbbbbbb..
    .bbbbbbbbbbbbbbbb.
    bbkkkkkkkkkkkbbbbb
    bbkaakaakaakkboobb
    bbkaakaakaakkboobb
    bbkkkkkkkkkkkbbbbb
    BBBBBBBBBBBBBBBBBB
    .BBBBBBBBBBBBBBBB.
    ..aa.aa.aa.aa.aa..
    ..AA.AA.AA.AA.AA..`),
  speaker: icon(`
    ...b.....
    ..bb...b.
    bbbb.b..b
    bbbb..b.b
    bbbb..b.b
    bbbb.b..b
    ..bb...b.
    ...b.....`),
  pause: icon(`
    bbb..bbb
    bbb..bbb
    bbb..bbb
    bbb..bbb
    bbb..bbb
    bbb..bbb
    bbb..bbb
    bbb..bbb`),
  mute: icon(`
    ...b.....
    ..bb.....
    bbbb.r.r.
    bbbb..r..
    bbbb..r..
    bbbb.r.r.
    ..bb.....
    ...b.....`),
};

// ---------------------------------------------------------------- pixel surface
export class Pix {
  constructor(parent, tag = 'canvas') {
    this.el = document.createElement(tag);
    this.canvas = tag === 'canvas' ? this.el : this.el.appendChild(document.createElement('canvas'));
    this.canvas.style.cssText = 'display:block;margin:0;padding:0;border:0;max-width:none;max-height:none;image-rendering:crisp-edges;image-rendering:pixelated;';
    this.el.style.cssText += ';position:absolute;left:0;top:0;pointer-events:none;';
    this.ctx = this.canvas.getContext('2d');
    this.w = this.h = 0; this.vis = true; this.op = -1; this.tr = null; this.box = '';
    this.show(false); parent.appendChild(this.el);
  }
  size(w, h) {
    if (w !== this.w || h !== this.h) { this.w = this.canvas.width = w; this.h = this.canvas.height = h; this.img = this.ctx.createImageData(w, h); this.d = new Uint32Array(this.img.data.buffer); } else this.d.fill(0);
    return this;
  }
  px(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  rect(x, y, w, h, c) { for (let j = Math.max(0, y); j < Math.min(this.h, y + h); j++) for (let i = Math.max(0, x); i < Math.min(this.w, x + w); i++) this.d[j * this.w + i] = c; }
  text(f, s, x, y, col, split = Math.ceil(f.h * .55)) {
    for (const c of s) {
      if (c === ' ') { x += f.space + f.gap; continue; }
      const g = f.g.get(c) || f.g.get('?'); if (!g) { x += f.space + f.gap; continue; }
      for (let j = 0, k = 0; j < f.h; j++) for (let i = 0; i < g.w; i++, k++) if (g.bits[k]) this.px(x + i, y + j, col[j < split ? 0 : 1]);
      x += g.w + f.gap;
    }
    return x - f.gap;
  }
  icon(rows, x, y, tint = 0) { rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = ICON_COL[r[i]]; if (c) this.px(x + i, y + j, tint && r[i] !== 'k' ? tint : c); } }); }
  outline() { // dark 1 px ring around everything drawn so far + a soft pixel below
    const { w, h, d } = this, solid = c => c !== 0 && c !== OUT && c !== SHADOW;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x; if (d[k]) continue;
      let n = false;
      for (let j = -1; j <= 1 && !n; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < w && Y < h && solid(d[Y * w + X])) { n = true; break; } }
      if (n) d[k] = OUT;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (!d[k] && d[k - 1] && (d[k + 1] || d[k + 2]) && d[k - w] && (d[k + w] || d[k + 2 * w] || d[k + 3 * w])) d[k] = OUT; } // small closed counters: no scene bleeding through
    for (let y = h - 1; y > 0; y--) for (let x = 0; x < w; x++) if (!d[y * w + x] && d[(y - 1) * w + x] === OUT) d[y * w + x] = SHADOW;
  }
  flush(x = 0, y = 0, w = this.w, h = this.h) { this.ctx.putImageData(this.img, 0, 0, x, y, w, h); }
  place(x, y, S, dpr) { // device pixels
    const box = `${x},${y},${this.w},${this.h},${S},${dpr}`; if (box === this.box) return; this.box = box; this.x = x; this.y = y;
    this.el.style.left = x / dpr + 'px'; this.el.style.top = y / dpr + 'px';
    this.canvas.style.width = this.w * S / dpr + 'px'; this.canvas.style.height = this.h * S / dpr + 'px';
  }
  show(v) { if (v !== this.vis) { this.vis = v; this.el.style.display = v ? 'block' : 'none'; } }
  opacity(v) { v = Math.round(v * 24) / 24; if (v !== this.op) { this.op = v; this.el.style.opacity = v; } }
  shift(y, dpr) { y = Math.round(y); const t = y ? `translateY(${y / dpr}px)` : 'none'; if (t !== this.tr) { this.tr = t; this.el.style.transform = t; } }
}

const ease = x => 1 - (1 - x) ** 3;
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const BOSS_NAMES = ['BASTION ASSAULT MECH', 'LEVIATHAN WAR ENGINE'];
const CELL_W = 9, CELL_H = 13, CELL_STEP = 10;
const SEGS = 20, SEG_W = 7, BAR_W = SEGS * (SEG_W + 1) - 1;
const MSG_T = 2.4, TITLE_T = 2.2;
const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };

/** riveted steel plate used by the result cards and the pause menu */
export function panel(p, w, h) {
  p.size(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y), e = Math.min(ex, ey), cut = ex + ey;
    if (cut < 4) continue;
    let c, a = 255;
    if (e === 0 || cut === 4) c = 0x08080b;
    else if (e <= 2 || cut <= 6) { // painted steel frame, amber paint worn off in patches
      const n = hash((x + y) >> 3, (x - y) >> 4, 5) * .8 + hash(x >> 1, y >> 1, 6) * .2, light = y <= 2 || (e === 1 && y < h - 3);
      c = light ? 0xc4863e : 0x87552a; if (n > .7) c = light ? 0x6e5f4e : 0x453c34;
    } else if (e === 3 || cut === 7) c = 0x08080b;
    else { const n = hash(x, y, 8); c = mix(0x15171c, 0x1f2229, y / h * .4 + (n > .8 ? .5 : 0)); a = 236; if (hash(x >> 3, y, 12) > .93 && n > .3) c = 0x262a31; }
    p.px(x, y, C(c, a));
  }
  for (const x of [7, w - 9]) for (const y of [7, h - 9]) { p.rect(x, y, 2, 2, C(0x6d747d)); p.px(x + 1, y + 1, C(0x2c3036)); p.px(x, y, C(0xa5abb0)); }
}

export function createHud({ onSoundClick, onMenuClick } = {}) {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:10;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;contain:strict;';
  document.body.appendChild(root);

  let W = 0, H = 0, dpr = 1, S = 2, M = 16, narrow = false, time = 0;
  const hpW = new Pix(root), infoW = new Pix(root), bossW = new Pix(root), msgW = new Pix(root), titleW = new Pix(root), cardW = new Pix(root), sndW = new Pix(root, 'div'), menuW = new Pix(root, 'div');

  // ------------------------------------------------------------ health + injectors
  const hp = { cur: -1, max: 0, meds: -1, n: 0, gain: [], lost: [], medT: 0, key: -1, perRow: 99, dirty: true };
  const unitOf = max => max > 14 ? max / 10 : 1; // tolerate a 0..100 style health pool
  function updHp(dt, p) {
    const max = Math.max(1, p.maxHp || 1), cur = Math.max(0, Math.min(max, p.hp || 0)), meds = p.kits | 0, u = unitOf(max), n = Math.ceil(max / u - 1e-6);
    if (cur !== hp.cur || max !== hp.max) {
      const a = Math.ceil(Math.max(0, hp.cur) / u - 1e-6), b = Math.ceil(cur / u - 1e-6);
      if (hp.cur >= 0) { for (let i = b; i < a; i++) { hp.lost[i] = .6; hp.gain[i] = 0; } for (let i = a; i < b; i++) { hp.gain[i] = .45 + (i - a) * .07; hp.lost[i] = 0; } }
      hp.cur = cur; hp.max = max; hp.n = n; hp.dirty = true;
    }
    if (meds !== hp.meds) { if (hp.meds >= 0) hp.medT = .35; hp.meds = meds; hp.dirty = true; }
    let anim = false;
    for (let i = 0; i < n; i++) { if (hp.gain[i] > 0) { hp.gain[i] -= dt; anim = true; } if (hp.lost[i] > 0) { hp.lost[i] -= dt; anim = true; } }
    if (hp.medT > 0) { hp.medT -= dt; anim = true; }
    const last = cur > 0 && cur <= u, key = (anim ? Math.floor(time * 24) * 2 + 1 : 0) + (last ? Math.floor(time * 9) * 1e6 + 5e5 : 0);
    if (key !== hp.key || hp.dirty) { hp.key = key; hp.dirty = false; drawHp(u, last); }
  }
  /** the first STRUCT cells are the structural frame (amber), everything above is armour plate (steel) and is shot away first */
  const STRUCT = 6, CELL = [0xf6bd6a, 0xec8440, 0xd9592f, 0xb83d25, 0x8a2a1e], PLATE = [0xdce4e8, 0xb4c2cc, 0x8fa2b0, 0x718596, 0x536676];
  function drawHp(u, last) {
    const per = Math.max(1, Math.min(hp.n, hp.perRow)), rows = Math.ceil(hp.n / per), rowH = CELL_H + 2, medY = 1 + rows * rowH + 3;
    hpW.size(Math.max(per * CELL_STEP + 2, 40), medY + 12 + 2);
    const pulse = last ? .5 + .5 * Math.sin(Math.floor(time * 9) / 9 * 7) : 0;
    for (let i = 0; i < hp.n; i++) {
      const x = 1 + (i % per) * CELL_STEP, y = 1 + Math.floor(i / per) * rowH, f = clamp01(hp.cur / u - i), g = Math.max(0, hp.gain[i] || 0), l = hp.lost[i] || 0;
      const frame = f > 0 ? 0x6b5a4c : 0x4c525a;
      for (let b = 0; b < CELL_H; b++) for (let a = 0; a < CELL_W; a++) {
        const edgeX = a === 0 || a === CELL_W - 1, edgeY = b === 0 || b === CELL_H - 1;
        if (edgeX && edgeY) continue;
        let c;
        if (edgeX || edgeY) c = b === 0 ? mix(frame, 0xb8ac98, .35) : b === CELL_H - 1 ? mix(frame, 0, .35) : frame;
        else {
          const ia = a - 1, ib = b - 1, iw = CELL_W - 2, ih = CELL_H - 2;
          c = ib === 0 ? 0x0c0c10 : 0x16171c;
          let lit = f > 0 && ia < Math.ceil(f * iw);
          if (g > 0) lit = g < .45 && ih - ib <= Math.ceil((1 - g / .45) * ih * 1.6);
          if (lit) {
            c = (i < STRUCT ? CELL : PLATE)[ib < 1 ? 0 : ib < 4 ? 1 : ib < 7 ? 2 : ib < 10 ? 3 : 4]; if (ia === iw - 1 && ib > 0) c = mix(c, i < STRUCT ? 0x4a1610 : 0x22303c, .35);
            if (g > 0) c = mix(c, 0xfff0cc, clamp01(g / .4) * .85);
            if (last && i === 0) c = mix(mix(c, 0x3a100c, .45), 0xff7a48, pulse * .7);
          }
          if (l > 0 && Math.floor(l * 12) % 2) c = l > .4 ? 0xffe9c4 : 0xd2482e;
        }
        hpW.px(x + a, y + b, C(c));
      }
    }
    const flash = hp.medT > 0;
    hpW.icon(ICONS.kit, 1, medY, hp.meds ? 0 : C(0x55585f));
    const col = flash ? HOT : hp.meds ? WHITE : DIM;
    const tx = hpW.text(BOLD, '×', 15, medY + 2, hp.meds ? COLD : DIM);
    hpW.text(BOLD, String(hp.meds), tx + 2, medY + 2, col);
    hpW.outline(); hpW.flush(); layout(hpW);
  }

  // ------------------------------------------------------------ level, credits, kills, key
  const info = { def: null, cred: -1, credShown: 0, slain: -1, slainT: 0, key: false, keyT: 0, dirty: true };
  function updInfo(dt, sim) {
    const def = sim.level && sim.level.def || null, cr = Math.max(0, Math.round(sim.salvage || 0)), sl = sim.destroyed | 0, key = !!(sim.player && sim.player.hasKey);
    let dirty = false;
    if (def !== info.def) { info.def = def; info.no = (sim.district | 0) + 1 + '/6'; dirty = true; }
    if (info.cred < 0) { info.cred = info.credShown = cr; dirty = true; }
    info.cred = cr;
    if (info.credShown !== cr) {
      const before = Math.round(info.credShown), d = cr - info.credShown, step = Math.max(28, Math.abs(d) * 7) * dt;
      info.credShown = Math.abs(d) <= step ? cr : info.credShown + Math.sign(d) * step;
      if (Math.round(info.credShown) !== before || info.credShown === cr) dirty = true;
    }
    if (sl !== info.slain) { if (info.slain >= 0 && sl > info.slain) info.slainT = .25; info.slain = sl; dirty = true; }
    if (info.slainT > 0 && (info.slainT -= dt) <= 0) dirty = true;
    if (key !== info.key) { info.key = key; info.keyT = key ? .7 : 0; dirty = true; }
    if (info.keyT > 0) { const a = Math.ceil(info.keyT * 10); info.keyT -= dt; if (Math.ceil(info.keyT * 10) !== a) dirty = true; }
    if (dirty || info.dirty) { info.dirty = false; drawInfo(); }
  }
  function nameLines(s) {
    if (!narrow || measure(SMALL, s) <= 72) return [s];
    const w = s.split(' '); if (w.length < 2) return [s];
    let best = null, bw = 1e9; // most even two-line split
    for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(measure(SMALL, a), measure(SMALL, b)); if (m < bw) { bw = m; best = [a, b]; } }
    return best;
  }
  function drawInfo() {
    const label = info.def ? info.no : '', names = info.def ? nameLines(info.def.name || '') : [], cr = String(Math.round(info.credShown)), sl = String(info.slain);
    const lw = measure(BOLD, 'DISTRICT') + 5 + measure(BOLD, label);
    const w = Math.max(lw, 60, ...names.map(n => measure(SMALL, n))) + 2, R = w - 1;
    let y = 1; const h = 1 + 9 + 5 + names.length * 10 + 4 + 13 + 12 + (info.key ? 14 : 0);
    infoW.size(w, h);
    if (label) { const x = infoW.text(BOLD, 'DISTRICT', R - lw, y, WHITE); infoW.text(BOLD, label, x + 5, y, AMBER); }
    y += 14;
    for (const n of names) { infoW.text(SMALL, n, R - measure(SMALL, n), y, COLD); y += 10; }
    y += 3;
    const row = (ic, s, col) => { infoW.icon(ic, R - 11, y); infoW.text(BOLD, s, R - 11 - 4 - measure(BOLD, s), y, col); y += 13; };
    row(ICONS.salvage, cr, info.credShown !== info.cred ? HOT : WHITE);
    row(ICONS.wreck, sl, info.slainT > 0 ? HOT : WHITE);
    if (info.key) infoW.icon(ICONS.card, R - 18, y, info.keyT > 0 && Math.ceil(info.keyT * 10) % 2 ? HOT[0] : 0);
    infoW.outline(); infoW.flush(); layout(infoW);
  }

  // ------------------------------------------------------------ boss bar
  const boss = { on: false, k: 0, hp: 0, trail: 0, hold: 0, variant: 0, linger: 0, last: -1, dead: false };
  function updBoss(dt, sim) {
    let b = null; const list = sim && sim.enemies;
    if (list) for (let i = 0; i < list.length; i++) if (list[i].kind === 'boss' && list[i].aware) { b = list[i]; break; }
    if (b) {
      const f = b.state === 'dying' ? 0 : clamp01(b.hp / (b.maxHp || 1));
      if (f > 0 && !boss.on && !card.on) { boss.on = true; boss.dead = false; if (boss.k <= 0) boss.hp = boss.trail = f; boss.variant = b.variant | 0; boss.last = -1; }
      if (boss.on) { if (boss.variant !== (b.variant | 0)) { boss.variant = b.variant | 0; boss.hp = boss.trail = f; boss.last = -1; } if (f < boss.hp) boss.hold = .4; boss.hp = f; if (f > boss.trail) boss.trail = f; if (f <= 0) boss.dead = true; }
    }
    if (boss.on && (!b || boss.dead || card.on)) { boss.linger += dt; if (boss.linger > (card.on ? 0 : boss.dead ? 1.3 : .1)) { boss.on = false; boss.linger = 0; } } else boss.linger = 0;
    if (!boss.on && boss.k <= 0) return;
    boss.k = clamp01(boss.k + (boss.on ? dt : -dt) / .4);
    if (boss.k <= 0) { bossW.show(false); boss.last = -1; return; }
    if (boss.hold > 0) boss.hold -= dt; else if (boss.trail > boss.hp) boss.trail = Math.max(boss.hp, boss.trail - dt * .45);
    const inner = SEGS * SEG_W, a = Math.ceil(boss.hp * inner - 1e-6), t = Math.ceil(boss.trail * inner - 1e-6), key = a * 1000 + t;
    if (key !== boss.last) { boss.last = key; drawBoss(a, t); }
    bossW.show(true); bossW.opacity(clamp01(boss.k * 1.6)); bossW.shift(-(1 - ease(boss.k)) * 26 * S, dpr);
  }
  function drawBoss(a, t) {
    const w = BAR_W + 12, name = BOSS_NAMES[boss.variant] || BOSS_NAMES[0], nw = measure(BOLD, name);
    bossW.size(w, 28); const X = 6, Y = 14, h = 9;
    bossW.text(BOLD, name, Math.floor((w - nw) / 2), 1, WHITE);
    bossW.rect(X - 2, Y - 1, BAR_W + 4, h + 2, C(0x111216));
    for (const [x, s] of [[X - 5, 1], [X + BAR_W + 2, 0]]) { // worn end clamps
      bossW.rect(x, Y - 2, 3, h + 4, C(0x7d6a50)); bossW.rect(x, Y - 2, 3, 1, C(0xb79c70)); bossW.rect(x, Y + h + 1, 3, 1, C(0x4f4334)); bossW.px(x + 1, Y + 2, C(0x2a231c)); bossW.px(x + 1, Y + h - 3, C(0x2a231c)); bossW.px(x + (s ? 0 : 2), Y + 4, C(0xb79c70));
    }
    for (let i = 0; i < SEGS; i++) for (let c = 0; c < SEG_W; c++) {
      const p = i * SEG_W + c, x = X + i * (SEG_W + 1) + c, lit = p < a, tr = !lit && p < t;
      for (let j = 0; j < h; j++) {
        let col = j === 0 ? 0x1c1d23 : 0x2a2c33;
        if (lit) col = j < 1 ? 0xe58a5a : j < 3 ? 0xc64c34 : j < 6 ? 0xa83628 : 0x7a251e; else if (tr) col = j < 1 ? 0xfff0cf : j < 6 ? 0xf0c885 : 0xcf9048;
        if (lit && c === SEG_W - 1 && j) col = mix(col, 0x2a0c0a, .3);
        bossW.px(x, Y + j, C(col));
      }
    }
    bossW.outline(); bossW.flush(); layout(bossW);
  }

  // ------------------------------------------------------------ message line
  const msg = { t: 0, on: false, q: [] };
  function say(text, col, ic) {
    if (msg.on && msg.t < .9) { if (msg.q.length > 2) msg.q.shift(); msg.q.push([text, col, ic]); return; }
    msg.on = true; msg.t = 0;
    const iw = ic ? ic[0].length + 6 : 0, w = measure(BOLD, text) + iw + 2;
    msgW.size(w, 14); if (ic) msgW.icon(ic, 1, 1 + Math.floor((9 - ic.length + 1) / 2)); msgW.text(BOLD, text, 1 + iw, 1, col);
    msgW.outline(); msgW.flush(); layout(msgW);
  }
  function updMsg(dt) {
    if (!msg.on) return;
    msg.t += dt;
    if (msg.q.length && msg.t > .9) { const n = msg.q.shift(); say(...n); }
    if (msg.t >= MSG_T) { msg.on = false; msgW.show(false); return; }
    msgW.show(true); msgW.opacity(Math.min(clamp01(msg.t / .12), clamp01((MSG_T - msg.t) / .3))); msgW.shift((1 - ease(clamp01(msg.t / .18))) * 5 * S, dpr);
  }
  const clearMsg = () => { msg.on = false; msg.q.length = 0; msgW.show(false); };

  // ------------------------------------------------------------ title
  const title = { t: -1 };
  function drawTitle() {
    const lines = titleTwoLines() ? ['IRON', 'EXODUS'] : ['IRON EXODUS'], F = lines[1] ? STENCIL : STENCIL_WIDE, ws = lines.map(l => measure(F, l)), w = Math.max(...ws) + 4, lh = 18;
    titleW.size(w, lines.length * lh + 9);
    lines.forEach((l, i) => titleW.text(F, l, Math.floor((w - ws[i]) / 2), 2 + i * lh, AMBER, 13));
    const { d } = titleW, top = [0xe8dcc0, 0xd9c9a6], low = [0xe0a050, 0xc07a34]; // sprayed paint: bone at the top wearing into amber
    for (let k = 0; k < d.length; k++) if (d[k]) {
      const x = k % w, y = (k / w | 0) - 2, r = y % lh, n = hash(x, y), n2 = hash(x >> 2, y >> 1, 3);
      let c = r < 5 ? top[0] : r < 7 ? top[1] : r < 10 ? low[0] : low[1];
      if (n2 > .9 && n > .3) c = mix(c, 0x3a332c, .38); else if (n > .97) c = mix(c, 0x3a332c, .25);
      d[k] = C(c);
    }
    const y = lines.length * lh + 1, hw = w - 4, x0 = (w - hw) >> 1; // hazard rule
    for (let j = 0; j < 4; j++) for (let i = 0; i < hw; i++) { const on = ((i + j) % 10) < 6; if (on) titleW.px(x0 + i, y + j, C(mix(j < 2 ? 0xc98a3c : 0x9a5f28, 0x3a332c, hash((i + j) / 10 | 0, 0, 9) * .5))); else titleW.px(x0 + i, y + j, C(0x1b1a1c)); }
    titleW.outline(); titleW.flush(); layout(titleW);
  }
  const titleTwoLines = () => W < 230 * (S + 1) && H > W;
  function updTitle(dt) {
    if (title.t < 0) return;
    title.t += dt; const t = title.t;
    if (t >= TITLE_T) { title.t = -1; titleW.show(false); return; }
    let o = t < .07 ? .55 : t < .13 ? .15 : t < .2 ? .8 : t < .25 ? .5 : 1; // lamp strike
    o *= clamp01((TITLE_T - t) / .5); titleW.show(true); titleW.opacity(o);
  }

  // ------------------------------------------------------------ death / escape card
  const card = { on: false, k: 0, t: 0, dur: 5, bar: -1, bx: 0, by: 0, bw: 0 };
  function drawCard(kind, s) {
    const win = kind === 'escape', head = win ? 'EVACUATED' : 'MISSION FAILED';
    const rows = win ? [['DISTRICTS CLEARED', String(s.cleared | 0)], ['MACHINES DESTROYED', String(s.destroyed | 0)], ['TIME', fmtTime(s.time)]] : [['DISTRICT REACHED', String(s.level || '-')], ['MACHINES DESTROYED', String(s.destroyed | 0)]];
    const w = 183, h = 46 + rows.length * 15 + 10; panel(cardW, w, h);
    const hw = measure(STENCIL, head), hx = Math.round((w - hw) / 2), hc = win ? [0xf0d6a0, 0xe09a48] : [0xd86a4a, 0xa83a2a];
    const tmp = [C(hc[0]), C(hc[1])]; cardW.text(STENCIL, head, hx + 1, 12, [C(0x08080b), C(0x08080b)]); cardW.text(STENCIL, head, hx, 11, tmp, 7);
    for (let x = 9; x < w - 9; x++) { cardW.px(x, 30, C(0x4c535c)); cardW.px(x, 31, C(0x0b0b0e)); }
    rows.forEach(([l, v], i) => {
      const y = 38 + i * 15, vx = w - 10 - measure(BOLD, v), lx = cardW.text(SMALL, l, 10, y + 1, COLD);
      cardW.text(BOLD, v, vx, y, win ? WHITE : i ? WHITE : AMBER);
      for (let x = lx + 7 - (lx + 7) % 4; x < vx - 4; x += 4) cardW.px(x, y + 7, C(0x59616b));
    });
    card.bx = 10; card.bw = w - 20; card.by = h - 13; card.bar = -1;
    cardW.rect(card.bx - 1, card.by - 1, card.bw + 2, 5, C(0x08080b));
    cardW.flush(); layout(cardW);
  }
  function updCard(dt) {
    if (!card.on && card.k <= 0) return;
    card.k = clamp01(card.k + (card.on ? dt / .3 : -dt / .22)); if (card.on) card.t += dt;
    if (card.k <= 0) { cardW.show(false); return; }
    const n = Math.round(card.bw * clamp01(1 - card.t / card.dur));
    if (n !== card.bar) {
      card.bar = n;
      for (let j = 0; j < 3; j++) for (let i = 0; i < card.bw; i++) cardW.px(card.bx + i, card.by + j, C(i < n ? (j ? 0xb9702e : 0xe9a24c) : 0x2a2d34));
      cardW.flush(card.bx, card.by, card.bw, 3);
    }
    cardW.show(true); cardW.opacity(card.k); cardW.shift((1 - ease(card.k)) * 10 * S, dpr);
  }

  // ------------------------------------------------------------ sound hint / toggle
  const snd = { on: false, ever: false, hover: false, t: 0 };
  function drawSnd() {
    const hint = !snd.on && !snd.ever, ic = snd.on ? ICONS.speaker : ICONS.mute, txt = 'CLICK FOR SOUND';
    sndW.size(hint ? 14 + measure(SMALL, txt) + 2 : 11, 11);
    sndW.icon(ic, 1, 1); if (hint) sndW.text(SMALL, txt, 14, 1, BONE);
    sndW.outline(); sndW.flush();
    sndW.el.setAttribute('aria-label', snd.on ? 'Mute sound' : 'Enable sound'); layout(sndW);
  }
  function updSnd(dt) { snd.t += dt; const rest = snd.ever ? .4 : .85; sndW.opacity(snd.hover ? 1 : snd.ever ? rest + (1 - rest) * clamp01(1.6 - snd.t) : rest); }
  const stop = e => e.stopPropagation(), EATEN = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'dblclick', 'contextmenu'];
  for (const { el } of [sndW, menuW]) { el.setAttribute('role', 'button'); el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer'; el.style.touchAction = 'manipulation'; for (const n of EATEN) el.addEventListener(n, stop, { passive: true }); }
  menuW.size(10, 11); menuW.icon(ICONS.pause, 1, 1); menuW.outline(); menuW.flush(); menuW.opacity(.5); menuW.show(true); menuW.el.setAttribute('aria-label', 'Pause menu'); menuW.el.title = 'Pause menu (Esc)';
  menuW.el.addEventListener('click', e => { e.stopPropagation(); if (onMenuClick) onMenuClick(); }); menuW.el.addEventListener('pointerenter', () => menuW.opacity(1)); menuW.el.addEventListener('pointerleave', () => menuW.opacity(.5));
  sndW.el.addEventListener('click', e => { e.stopPropagation(); if (onSoundClick) onSoundClick(); });
  sndW.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') snd.hover = true; }); sndW.el.addEventListener('pointerleave', () => { snd.hover = false; });

  // ------------------------------------------------------------ layout (device pixels)
  function layout(p) {
    if (!p.w) return;
    const w = p.w * S, h = p.h * S;
    if (p === hpW) p.place(M - S, M - S, S, dpr);
    else if (p === infoW) { p.place(W - M - w + S, M - S, S, dpr); fitHp(); layout(bossW); if (narrow) layout(cardW); }
    else if (p === bossW) { const x = Math.round((W - w) / 2), side = Math.max(infoW.w, hpW.w) * S + M + 4 * S; p.place(x, x < side ? M + Math.max(infoW.h, hpW.h) * S + 3 * S : M - S, S, dpr); }
    else if (p === msgW) p.place(Math.round((W - w) / 2), Math.round(H * .885 - h / 2), S, dpr);
    else if (p === titleW) { const s = Math.max(1, Math.min(S + Math.max(1, Math.round(dpr)), Math.floor(W * .94 / p.w))); p.place(Math.round((W - p.w * s) / 2), Math.round(H * .855 - p.h * s / 2), s, dpr); }
    else if (p === cardW) { const top = narrow ? M + (infoW.h + 6) * S : M; p.place(Math.round((W - w) / 2), Math.round(Math.max(top, H * .3 - h / 2)), S, dpr); }
    else if (p === menuW) { const s = Math.min(S, Math.max(Math.round(1.5 * dpr), S - Math.round(dpr))), pad = 8; p.el.style.padding = pad + 'px'; p.place(Math.round(M - pad * dpr - s), Math.round(H - M - p.h * s - pad * dpr + 2 * s), s, dpr); }
    else if (p === sndW) {
      const s = Math.min(S, Math.max(Math.round((snd.ever ? 1.5 : 2) * dpr), S - Math.round(dpr))), pad = 8; p.el.style.padding = pad + 'px';
      p.place(Math.round(W - M - p.w * s - pad * dpr + s), Math.round(H - M - p.h * s - pad * dpr + 2 * s), s, dpr);
    }
  }
  function fitHp() { // wrap the health row when the right-hand block needs the room (phones)
    const per = Math.max(3, Math.floor((W - 2 * M - infoW.w * S - 3 * S) / (CELL_STEP * S))); if (per !== hp.perRow) { hp.perRow = per; if (hp.n) hp.dirty = true; }
  }
  function resize() {
    const cw = window.innerWidth || 1, ch = window.innerHeight || 1, r = window.devicePixelRatio || 1;
    const nw = Math.round(cw * r), nh = Math.round(ch * r); if (nw === W && nh === H && r === dpr) return;
    W = nw; H = nh; dpr = r;
    S = Math.max(1, Math.min(Math.round(Math.max(1.5, ch / 360) * r), Math.floor(cw / 187 * r)));
    const wasNarrow = narrow; narrow = W < 330 * S; M = S * (narrow ? 5 : 8);
    if (wasNarrow !== narrow) info.dirty = true;
    if (title.t >= 0) drawTitle();
    for (const p of [infoW, hpW, bossW, msgW, titleW, cardW, sndW, menuW]) layout(p);
  }

  resize(); layout(menuW); drawSnd(); sndW.show(true); updSnd(0);
  window.addEventListener('resize', resize);

  return {
    update(dt, sim) {
      dt = Math.min(.1, Math.max(0, dt || 0)); time += dt;
      const p = sim && sim.player;
      if (p) { updInfo(dt, sim); updHp(dt, p); }
      hpW.show(!!p); infoW.show(!!p);
      updBoss(dt, sim); updMsg(dt); updTitle(dt); updCard(dt); updSnd(dt);
    },
    onEvent(ev) {
      if (!ev) return;
      switch (ev.type) {
        case 'key': say('ACCESS MODULE FOUND', AMBER, ICONS.card); break;
        case 'keySpawn': say('ACCESS MODULE DROPPED', WHITE, ICONS.card); break;
        case 'unlock': say('CHECKPOINT UNLOCKED', AMBER); break;
        case 'buy': { const s = { armor: 'ARMOUR UPGRADED', weapon: 'WEAPONS UPGRADED', light: 'SEARCHLIGHTS UPGRADED' }[ev.what]; if (s) say(s, WHITE); break; }
        case 'bossDie': if (boss.on) boss.dead = true; break;
        case 'death': clearMsg(); break;
      }
    },
    showTitle() { drawTitle(); title.t = 0; updTitle(0); },
    showCard(kind, stats = {}, duration) {
      stats = stats || {}; clearMsg(); title.t = -1; titleW.show(false);
      card.on = true; card.t = 0; card.dur = Math.max(.1, duration || stats.duration || 5); drawCard(kind, stats);
    },
    hideCard() { card.on = false; },
    setSound(on) { on = !!on; if (on === snd.on && (on || !snd.ever)) return; snd.on = on; if (on) snd.ever = true; snd.t = 0; drawSnd(); },
    resize,
    dispose() { window.removeEventListener('resize', resize); root.remove(); },
  };
}
