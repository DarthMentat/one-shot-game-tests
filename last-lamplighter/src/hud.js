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

const DISPLAY_SRC = [`
GI
..####.## #####
.######## #####
####..### .###.
###...### .###.
###....## .###.
###...... .###.
###.##### .###.
###.##### .###.
###...### .###.
###...### .###.
####..### .###.
.######## #####
..####.## #####`, `
ACDEHJ
...###... ..####.## ########.. ######### #####.##### ..######
...###... .######## #########. ######### #####.##### ..######
..#####.. ####..### .###..#### .###...## .###...###. ....###.
..##.##.. ###...### .###...### .###....# .###...###. ....###.
..##.##.. ###....## .###...### .###..#.. .###...###. ....###.
.###.###. ###...... .###...### .######.. .#########. ....###.
.##...##. ###...... .###...### .######.. .#########. ....###.
.##...##. ###...... .###...### .###..#.. .###...###. ....###.
.#######. ###....## .###...### .###..... .###...###. ##..###.
.#######. ###...### .###...### .###....# .###...###. ##..###.
.##...##. ####..### .###..#### .###...## .###...###. ###.###.
####.#### .#######. #########. ######### #####.##### .######.
####.#### ..#####.. ########.. ######### #####.##### ..####..`, `
LMNOPR
#####.... ####.....#### ####...##### ...#####... ########.. ########...
#####.... #####...##### #####..##### ..#######.. #########. #########..
.###..... .####...####. .####...###. .####.####. .###..#### .###..####.
.###..... .#####.#####. .#####..###. .###...###. .###...### .###...###.
.###..... .#####.#####. .#####..###. ####...#### .###...### .###...###.
.###..... .###.###.###. .######.###. ####...#### .###..#### .###..####.
.###..... .###.###.###. .###.##.###. ####...#### .########. .########..
.###..... .###..#..###. .###.######. ####...#### .#######.. .#######...
.###..... .###..#..###. .###..#####. ####...#### .###...... .###.###...
.###....# .###.....###. .###..#####. .###...###. .###...... .###..###..
.###...## .###.....###. .###...####. .####.####. .###...... .###..####.
######### #####...##### #####..####. ..#######.. #####..... #####..####
######### #####...##### #####...###. ...#####... #####..... #####...###`, `
STUWY'
..####.## ########### #####.##### #####.###.##### #####.##### ###
.######## ########### #####.##### #####.###.##### #####.##### ###
###...### ##..###..## .###...###. .###..###..###. .###...###. .##
###....## #...###...# .###...###. .###..###..###. .####.####. .##
####....# ....###.... .###...###. .###.#####.###. ..###.###.. ##.
.######.. ....###.... .###...###. ..##.##.##.##.. ..#######.. ...
..######. ....###.... .###...###. ..#####.#####.. ...#####... ...
....##### ....###.... .###...###. ..#####.#####.. ....###.... ...
#....#### ....###.... .###...###. ..####...####.. ....###.... ...
##....### ....###.... .###...###. ...###...###... ....###.... ...
###...### ....###.... .####.####. ...###...###... ....###.... ...
########. ..#######.. ..#######.. ...##.....##... ..#######.. ...
##.####.. ..#######.. ...#####... ...##.....##... ..#######.. ...`];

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
export const BOLD = parseFont(BOLD_SRC, 9, 2, 3), SMALL = parseFont(SMALL_SRC, 7, 1, 3), DISPLAY = parseFont(DISPLAY_SRC, 13, 1, 6);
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
  flame: icon(`
    .....a.....
    ....aa.....
    ....aaa....
    ...aaaa.a..
    ..aaoaaaa..
    ..aaooaaa..
    .aaoooooaa.
    .aaooooaaa.
    ..aaoooaa..
    ...AAAAA...`),
  boot: icon(`
    ..wwww.....
    ..wwww.....
    ..wwww.....
    ..wwww.....
    ..wwwwww...
    ..wwwwwwww.
    ..wwwwwwwww
    ..ddddddddd
    ..dd...dddd`),
  heart: icon(`
    ..rr...rr..
    .rrrr.rrrr.
    rrorrrrrrrr
    rorrrrrrrrr
    rrrrrrrrrrr
    .rrrrrrrrr.
    ..rrrrrrr..
    ...rrrrr...
    ....RRR....
    .....R.....`),
  gear: icon(`
    ....aa....
    .aa.aa.aa.
    .aaaaaaaa.
    ..aa..aa..
    aaa....aaa
    aaa....aaa
    ..aa..aa..
    .aaaaaaaa.
    .AA.AA.AA.
    ....AA....`),
  can: icon(`
    ......bb..
    .bb..bb...
    .bb.bb....
    bbbbbb....
    bbbbbbbb..
    baaabb.b..
    baaabb.b..
    bbbbbbbb..
    BBBBBB....`),
  part: icon(`
    ..www.....
    .ww.ww....
    .w...w....
    .ww.ww....
    ..wwww....
    .....ww...
    ......ww..
    .......ww.
    ........ww`),
  lamp: icon(`
    ....w....
    ..wwwww..
    .waaaaaw.
    .waaoaaw.
    ..waoaw..
    ..waaaw..
    ...www...
    ....w....
    ....w....
    ....w....`),
  folk: icon(`
    ...www...
    ..wwwww..
    ...ooo...
    ...ooo...
    ..bbbbb..
    .bbbbbbb.
    .bbbbbbb.
    .b.bbb.b.
    ...b.b...
    ...B.B...`),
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
const MSG_T = 2.6, TITLE_T = 2.4;
const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };

/** dark varnished board in a worn brass frame: result cards and the pause menu */
export function panel(p, w, h) {
  p.size(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y), e = Math.min(ex, ey), cut = ex + ey;
    if (cut < 4) continue;
    let c, a = 255;
    if (e === 0 || cut === 4) c = 0x08080b;
    else if (e <= 2 || cut <= 6) { // brass, tarnished in patches
      const n = hash((x + y) >> 3, (x - y) >> 4, 5) * .8 + hash(x >> 1, y >> 1, 6) * .2, light = y <= 2 || (e === 1 && y < h - 3);
      c = light ? 0xb8924e : 0x74562c; if (n > .68) c = light ? 0x7c6a44 : 0x4a3d28;
    } else if (e === 3 || cut === 7) c = 0x08080b;
    else { const n = hash(x, y, 8); c = mix(0x14151b, 0x20202a, y / h * .5 + (n > .8 ? .3 : 0)); a = 238; if (hash(x >> 4, y, 12) > .9 && n > .25) c = 0x23222a; }
    p.px(x, y, C(c, a));
  }
  for (const x of [7, w - 9]) for (const y of [7, h - 9]) { p.rect(x, y, 2, 2, C(0x8a7044)); p.px(x + 1, y + 1, C(0x30281c)); p.px(x, y, C(0xd8bc80)); }
}

export function createHud({ onSoundClick, onMenuClick } = {}) {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:10;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;contain:strict;';
  document.body.appendChild(root);

  let W = 0, H = 0, dpr = 1, S = 2, M = 16, narrow = false, time = 0;
  const hpW = new Pix(root), infoW = new Pix(root), msgW = new Pix(root), titleW = new Pix(root), cardW = new Pix(root), sndW = new Pix(root, 'div'), menuW = new Pix(root, 'div');

  // ------------------------------------------------------------ resilience, fuel, stamina, supplies
  const COLS = [[0xf0b09a, 0xd8684a, 0xb04632, 0x7a2e22], [0xf6d08a, 0xeca848, 0xc87c30, 0x8e5222], [0xdbe6ee, 0xa9bfd0, 0x7590a6, 0x4c6478]], BARS = [['RESILIENCE', 'heart', 'health', 'maxHealth'], ['FUEL', 'flame', 'fuel', 'maxFuel'], ['STAMINA', 'boot', 'stamina', 'maxStamina']];
  const hp = { g: BARS.map(() => ({ v: -1, ghost: 0, hold: 0, flash: 0, px: 0, gx: 0, w: 0, low: 0 })), n: [-1, -1, -1], t: [0, 0, 0], key: '', dirty: true };
  function updHp(dt, m) {
    let key = '';
    hp.g.forEach((g, i) => {
      const v = Math.max(0, m[BARS[i][2]]), max = m[BARS[i][3]], k = max / 100; if (g.v < 0) g.ghost = v; else if (v > g.v + 3) g.flash = .4; else if (v < g.v - 3) g.hold = .45;
      g.v = v; if (g.flash > 0) g.flash -= dt; if (g.hold > 0) g.hold -= dt; else if (g.ghost > v) g.ghost = Math.max(v, g.ghost - dt * 40); if (g.ghost < v) g.ghost = v;
      g.w = Math.round((narrow ? 40 : 52) * k); g.px = Math.ceil(v / max * g.w - 1e-6); g.gx = Math.ceil(g.ghost / max * g.w - 1e-6); g.low = v / max < (i === 1 ? .2 : .26) && i < 2 ? 1 + (Math.floor(time * 4) & 1) : 0; key += `${g.px},${g.gx},${g.w},${g.flash > 0 ? 1 + Math.floor(g.flash * 20) : 0},${g.low};`;
    });
    [m.brass, m.cans, m.parts].forEach((v, i) => { if (v !== hp.n[i]) { if (hp.n[i] >= 0 && v > hp.n[i]) hp.t[i] = .5; hp.n[i] = v; } if (hp.t[i] > 0) hp.t[i] -= dt; key += `${v}${hp.t[i] > 0 ? '!' : ''};`; });
    if (key !== hp.key || hp.dirty) { hp.key = key; hp.dirty = false; drawHp(); }
  }
  function drawHp() {
    const X = 16, L = narrow ? 0 : measure(SMALL, 'RESILIENCE') + 6, rowH = 14; hpW.size(X + L + Math.max(...hp.g.map(g => g.w), 74) + 4, 1 + rowH * 3 + 14);
    hp.g.forEach((g, k) => {
      const y0 = 1 + k * rowH, y = y0 + 1, x0 = X + L, col = COLS[k], blink = g.low === 2, ic = ICONS[BARS[k][1]]; hpW.icon(ic, 1 + Math.floor((11 - ic[0].length) / 2), y0, blink ? C(0xf0785a) : 0); if (L) hpW.text(SMALL, BARS[k][0], X, y0 + 2, g.low ? (blink ? [C(0xf0785a), C(0xc84a34)] : BONE) : BONE);
      for (let b = 0; b < 9; b++) for (let a = 0; a < g.w + 2; a++) {
        const ex = a === 0 || a === g.w + 1, ey = b === 0 || b === 8; if (ex && ey) continue; const p = a - 1, fr = 0x5c5548; let c;
        if (ex || ey) c = b === 0 ? mix(fr, 0xc8bca0, .3) : b === 8 ? mix(fr, 0, .35) : fr; else { c = b === 1 ? 0x0c0c10 : 0x17181d; if (p < g.px) { c = col[b < 2 ? 0 : b < 4 ? 1 : b < 6 ? 2 : 3]; if (blink) c = mix(c, 0xe0482c, .55); if (g.flash > 0) c = mix(c, 0xfff3d6, clamp01(g.flash * 2.2) * .7); } else if (p < g.gx) c = b < 3 ? 0xf0d8b0 : 0xb87848; }
        hpW.px(x0 + a, y + b, C(c));
      }
    });
    let x = 1; const y = 1 + rowH * 3 + 2; [['gear', 0], ['can', 1], ['part', 2]].forEach(([ic, i]) => { if (i === 2 && !hp.n[2]) return; hpW.icon(ICONS[ic], x, y); x = hpW.text(BOLD, String(hp.n[i]), x + 14, y, hp.t[i] > 0 ? HOT : WHITE) + 9; });
    hpW.outline(); hpW.flush(); layout(hpW);
  }

  // ------------------------------------------------------------ district, lamps, residents, restoration
  const info = { def: null, n: [-1, -1, -1], t: [0, 0, 0], dirty: true };
  function updInfo(dt, sim) {
    const def = sim.level && sim.level.def || null; let dirty = info.dirty; if (def !== info.def) { info.def = def; info.no = (sim.district | 0) + 1 + '/7'; dirty = true; }
    [sim.lampsLit | 0, sim.residents | 0, Math.round(sim.progress * 100)].forEach((v, i) => { if (v !== info.n[i]) { if (info.n[i] >= 0 && v > info.n[i]) info.t[i] = .5; info.n[i] = v; dirty = true; } if (info.t[i] > 0 && (info.t[i] -= dt) <= 0) dirty = true; });
    if (dirty) { info.dirty = false; drawInfo(); }
  }
  function nameLines(s) {
    if (!narrow || measure(SMALL, s) <= 72) return [s];
    const w = s.split(' '); if (w.length < 2) return [s];
    let best = null, bw = 1e9; // most even two-line split
    for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(measure(SMALL, a), measure(SMALL, b)); if (m < bw) { bw = m; best = [a, b]; } }
    return best;
  }
  function drawInfo() {
    const label = info.def ? info.no : '', names = info.def ? nameLines(info.def.name || '') : [], lw = measure(BOLD, 'DISTRICT') + 5 + measure(BOLD, label), w = Math.max(lw, 88, ...names.map(n => measure(SMALL, n))) + 2, R = w - 1;
    let y = 1; infoW.size(w, 1 + 14 + names.length * 10 + 3 + 14 + 13 + 13);
    if (label) { const x = infoW.text(BOLD, 'DISTRICT', R - lw, y, WHITE); infoW.text(BOLD, label, x + 5, y, AMBER); }
    y += 14; for (const n of names) { infoW.text(SMALL, n, R - measure(SMALL, n), y, BONE); y += 10; } y += 3;
    { const t = info.n[2] + '%', bw = 48, tw = measure(BOLD, '100%'), hot = info.t[2] > 0; infoW.text(BOLD, t, R - measure(BOLD, t), y, hot ? HOT : AMBER); const bx = R - tw - 6 - bw, k = Math.round((bw - 2) * info.n[2] / 100); infoW.rect(bx, y + 1, bw, 7, C(0x6a5a40)); infoW.rect(bx + 1, y + 2, bw - 2, 5, C(0x15161b)); for (let j = 0; j < 5; j++) infoW.rect(bx + 1, y + 2 + j, k, 1, C(j < 1 ? 0xf6d08a : j < 3 ? 0xeca848 : 0xb87030)); y += 14; }
    ['lamp', 'folk'].forEach((ic, i) => { const t = String(Math.max(0, info.n[i])); infoW.icon(ICONS[ic], R - 10, y); infoW.text(BOLD, t, R - 10 - 6 - measure(BOLD, t), y, info.t[i] > 0 ? HOT : WHITE); y += 13; });
    infoW.outline(); infoW.flush(); layout(infoW);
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
    if (!msg.on) return; if (title.t >= 0) { msgW.show(false); return; } // the title has the stage first
    msg.t += dt;
    if (msg.q.length && msg.t > .9) { const n = msg.q.shift(); say(...n); }
    if (msg.t >= MSG_T) { msg.on = false; msgW.show(false); return; }
    msgW.show(true); msgW.opacity(Math.min(clamp01(msg.t / .12), clamp01((MSG_T - msg.t) / .3))); msgW.shift((1 - ease(clamp01(msg.t / .18))) * 5 * S, dpr);
  }
  const clearMsg = () => { msg.on = false; msg.q.length = 0; msgW.show(false); };

  // ------------------------------------------------------------ title
  const title = { t: -1 };
  function drawTitle() {
    const lines = titleTwoLines() ? ['THE LAST', 'LAMPLIGHTER'] : ['THE LAST LAMPLIGHTER'], F = DISPLAY, ws = lines.map(l => measure(F, l)), w = Math.max(...ws) + 4, lh = 18; titleW.size(w, lines.length * lh + 12);
    lines.forEach((l, i) => titleW.text(F, l, Math.floor((w - ws[i]) / 2), 2 + i * lh, AMBER, 13));
    const { d } = titleW, RAMP = [0xf4e6c4, 0xeed8a8, 0xe6c07c, 0xd8a050, 0xbc7c36]; // gilt letters, lit from above, a little worn
    for (let k = 0; k < d.length; k++) if (d[k]) { const x = k % w, y = (k / w | 0) - 2, r = y % lh, n = hash(x, y), n2 = hash(x >> 2, y >> 1, 3); let c = RAMP[r < 2 ? 0 : r < 5 ? 1 : r < 8 ? 2 : r < 11 ? 3 : 4]; if (n2 > .93 && n > .4) c = mix(c, 0x4a3a28, .3); d[k] = C(c); }
    const y = lines.length * lh + 4, m = w >> 1; for (let i = 6; i < w - 6; i++) if (Math.abs(i - m) > 10) { const e = Math.min(i - 6, w - 7 - i) < 3; titleW.px(i, y + 1, C(0xc89048)); if (!e) titleW.px(i, y + 2, C(0x7c5428)); }
    ['..#..', '.##..', '.###.', '..#..'].forEach((l, j) => { for (let i = 0; i < 5; i++) if (l[i] === '#') titleW.px(m - 2 + i, y + j, C(0xe8c890)); });
    titleW.outline(); titleW.flush(); layout(titleW);
  }
  const titleTwoLines = () => W < 200 * (S + 1) && H > W;
  function updTitle(dt) {
    if (title.t < 0) return;
    title.t += dt; const t = title.t;
    if (t >= TITLE_T) { title.t = -1; titleW.show(false); return; }
    let o = t < .35 ? clamp01(t / .35) : 1;
    o *= clamp01((TITLE_T - t) / .5); titleW.show(true); titleW.opacity(o);
  }

  // ------------------------------------------------------------ morning / journey-ended card
  const card = { on: false, k: 0, t: 0, dur: 5, bar: -1, bx: 0, by: 0, bw: 0 };
  function drawCard(kind, s) {
    const win = kind === 'won', head = win ? 'MORNING HAS COME' : 'THE LIGHT IS OUT', n = v => String(v | 0);
    const rows = win ? [['DISTRICTS RESTORED', n(s.revived)], ['LAMPS LIT', n(s.lamps)], ['MACHINES REPAIRED', n(s.machines)], ['RESIDENTS HELPED', n(s.residents)]] : [['DISTRICT REACHED', String(s.level || '-')], ['LAMPS LIT', n(s.lamps)], ['MACHINES REPAIRED', n(s.machines)], ['RESIDENTS HELPED', n(s.residents)]];
    const w = 208, h = 44 + rows.length * 13 + 9; panel(cardW, w, h);
    const hw = measure(DISPLAY, head), hx = Math.round((w - hw) / 2), hc = win ? [0xf4e0b0, 0xe0a452] : [0xb8c8d6, 0x8098ae];
    cardW.text(DISPLAY, head, hx + 1, 12, [C(0x08080b), C(0x08080b)]); cardW.text(DISPLAY, head, hx, 11, [C(hc[0]), C(hc[1])], 7);
    for (let x = 9; x < w - 9; x++) { cardW.px(x, 29, C(0x6a563a)); cardW.px(x, 30, C(0x0b0b0e)); }
    rows.forEach(([l, v], i) => { const y = 36 + i * 13, vx = w - 10 - measure(BOLD, v), lx = cardW.text(SMALL, l, 10, y + 1, BONE); cardW.text(BOLD, v, vx, y, i ? WHITE : AMBER); for (let x = lx + 7 - (lx + 7) % 4; x < vx - 4; x += 4) cardW.px(x, y + 7, C(0x655a4a)); });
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
    else if (p === infoW) { p.place(W - M - w + S, M - S, S, dpr); if (narrow) layout(cardW); }
    else if (p === msgW) p.place(Math.round((W - w) / 2), Math.round(H * .885 - h / 2), S, dpr);
    else if (p === titleW) { const s = Math.max(1, Math.min(S + Math.max(1, Math.round(dpr)), Math.floor(W * .94 / p.w))); p.place(Math.round((W - p.w * s) / 2), Math.round(H * .855 - p.h * s / 2), s, dpr); }
    else if (p === cardW) { const top = narrow ? M + (infoW.h + 6) * S : M; p.place(Math.round((W - w) / 2), Math.round(card.low ? Math.max(top, H * .79 - h / 2) : Math.max(top, H * .24 - h / 2)), S, dpr); }
    else if (p === menuW) { const s = Math.min(S, Math.max(Math.round(1.5 * dpr), S - Math.round(dpr))), pad = 8; p.el.style.padding = pad + 'px'; p.place(Math.round(M - pad * dpr - s), Math.round(H - M - p.h * s - pad * dpr + 2 * s), s, dpr); }
    else if (p === sndW) {
      const s = Math.min(S, Math.max(Math.round((snd.ever ? 1.5 : 2) * dpr), S - Math.round(dpr))), pad = 8; p.el.style.padding = pad + 'px';
      p.place(Math.round(W - M - p.w * s - pad * dpr + s), Math.round(H - M - p.h * s - pad * dpr + 2 * s), s, dpr);
    }
  }
  function resize() {
    const cw = window.innerWidth || 1, ch = window.innerHeight || 1, r = window.devicePixelRatio || 1;
    const nw = Math.round(cw * r), nh = Math.round(ch * r); if (nw === W && nh === H && r === dpr) return;
    W = nw; H = nh; dpr = r;
    S = Math.max(1, Math.min(Math.round(Math.max(1.5, ch / 360) * r), Math.floor(cw / 187 * r)));
    const wasNarrow = narrow; narrow = W < 330 * S; M = S * (narrow ? 5 : 8);
    if (wasNarrow !== narrow) { info.dirty = hp.dirty = true; }
    if (title.t >= 0) drawTitle();
    for (const p of [infoW, hpW, msgW, titleW, cardW, sndW, menuW]) layout(p);
  }

  resize(); layout(menuW); drawSnd(); sndW.show(true); updSnd(0);
  window.addEventListener('resize', resize);

  return {
    update(dt, sim) {
      dt = Math.min(.1, Math.max(0, dt || 0)); time += dt;
      const p = sim && sim.man;
      if (p) { updInfo(dt, sim); updHp(dt, p); }
      hpW.show(!!p); infoW.show(!!p);
      updMsg(dt); updTitle(dt); updCard(dt); updSnd(dt);
    },
    onEvent(ev) {
      if (!ev) return;
      if (ev.type === 'line') { const g = msg.gold; msg.gold = false; say(ev.text, g ? AMBER : WHITE, g ? ICONS.gear : null); } else if (ev.type === 'upgrade') msg.gold = true; // its line follows
       else if (ev.type === 'lost' || ev.type === 'newRun') clearMsg();
    },
    showTitle() { drawTitle(); title.t = 0; updTitle(0); },
    showCard(kind, stats = {}, duration) {
      stats = stats || {}; clearMsg(); title.t = -1; titleW.show(false);
      card.on = true; card.low = kind === 'won'; /* leaves the sunrise in view */ card.t = 0; card.dur = Math.max(.1, duration || stats.duration || 5); drawCard(kind, stats);
    },
    hideCard() { card.on = false; },
    setSound(on) { on = !!on; if (on === snd.on && (on || !snd.ever)) return; snd.on = on; if (on) snd.ever = true; snd.t = 0; drawSnd(); },
    resize,
    dispose() { window.removeEventListener('resize', resize); root.remove(); },
  };
}
