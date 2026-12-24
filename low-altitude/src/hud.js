// Pixel HUD overlay. Every widget is a tiny canvas (1 canvas px = 1 font px) shown at an integer number of device pixels, drawn again only when its content changes.
// What sticks to things in the world (brackets, arrows, small bars) shares one canvas of the same pixel size, drawn from baked sprites every frame.
import { TAU, HALF, LEVELS, SHIP, WEAPONS, UPGRADES } from './data.js';
import { CATALOG } from './catalog.js';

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

// wide stencil capitals for titles
const DISPLAY_SRC = [`
ABCDEFG
..#####.. ###.####. ..####### ###.####. ###.##### ###.##### ..#######
.#######. ###.##### .######## ###.##### ###.##### ###.##### .########
###...### ###...### ####..... ###..#### ###...... ###...... ####.....
###...### ###...### ###...... ###...### ###...... ###...... ###......
###...### ###.####. ###...... ###...### ###.####. ###.####. ###......
###.##### ###.####. ###...... ###...### ###.####. ###.####. ###..####
###.##### ###...### ###...... ###...### ###...... ###...... ###..####
###...### ###...### ###...... ###...### ###...... ###...... ###...###
###...### ###...### ####..... ###..#### ###...... ###...... ####..###
###...### ###.##### .######## ###.##### ###.##### ###...... .########
###...### ###.####. ..####### ###.####. ###.##### ###...... ..#######`, `
HIJKLMN
###...### ### ......### ###...### ###...... ###.....### ###...###
###...### ### ......### ###..#### ###...... ####...#### ####..###
###...### ### ......### ###.####. ###...... #####.##### #####.###
###...### ### ......### ###.###.. ###...... ########### #########
###.##### ### ......### ###.##... ###...... ###.###.### #########
###.##### ### ......### ###.##... ###...... ###..#..### ###.#####
###...### ### ......### ###.###.. ###...... ###.....### ###..####
###...### ### ......### ###.####. ###...... ###.....### ###...###
###...### ### ###..#### ###..#### ###...... ###.....### ###...###
###...### ### .#######. ###...### ###.##### ###.....### ###...###
###...### ### ..#####.. ###...### ###.##### ###.....### ###...###`, `
OPQRSTU
.###.###. ###.####. .###.###. ###.####. ..####### ######### ###...###
####.#### ###.##### ####.#### ###.##### .######## ######### ###...###
###...### ###...### ###...### ###...### ###...... ...###... ###...###
###...### ###...### ###...### ###...### ###...... ...###... ###...###
###...### ###.##### ###...### ###.##### ########. ...###... ###...###
###...### ###.####. ###...### ###.####. .######## ...###... ###...###
###...### ###...... ###...### ###.###.. ......### ...###... ###...###
###...### ###...... ###.#.### ###.####. ......### ...###... ###...###
###...### ###...... ###.##### ###..#### ......### ...###... ###...###
####.#### ###...... ####.###. ###...### ########. ...###... ####.####
.###.###. ###...... .###.#### ###...### #######.. ...###... .###.###.`, `
VWXYZ':-
###...### ###.....### ###...### ###...### ######### ### ... ......
###...### ###.....### ###...### ###...### ######### ### ... ......
###...### ###.....### .###.###. ###...### .....#### .## ### ......
###...### ###.....### .#######. .###.###. ....####. ##. ### ......
###...### ###..#..### ..#####.. .#######. ...####.. ... ### ######
###...### ###.###.### ..#####.. ..#####.. ..####... ... ... ######
.###.###. ########### ..#####.. ...###... .####.... ... ... ......
.###.###. ########### .#######. ...###... ####..... ... ### ......
..#####.. #####.##### .###.###. ...###... ###...... ... ### ......
..#####.. ####...#### ###...### ...###... ######### ... ### ......
...###... ###.....### ###...### ...###... ######### ... ... ......`];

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
export const BOLD = parseFont(BOLD_SRC, 9, 2, 3), SMALL = parseFont(SMALL_SRC, 7, 1, 3), DISPLAY = parseFont(DISPLAY_SRC, 11, 2, 5);
export function measure(f, s) {
  let w = 0;
  for (const c of s) w += (c === ' ' ? f.space : (f.g.get(c) || f.g.get('?') || { w: f.space }).w) + f.gap;
  return Math.max(0, w - f.gap);
}

// ---------------------------------------------------------------- palette (0xRRGGBB -> little-endian RGBA)
export const C = (h, a = 255) => ((a << 24) | ((h & 255) << 16) | (h & 0xff00) | (h >>> 16)) >>> 0;
export const mix = (a, b, t) => { let r = 0; for (let s = 0; s < 24; s += 8) r |= Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t) << s; return r; };
const OUT = C(0x07090c, 235), SHADOW = C(0x07090c, 110);
const two = (a, b) => [C(a), C(b)];
export const WHITE = two(0xe9e6dc, 0xc4c2ba), BONE = two(0xb9bab6, 0x9a9c9b), AMBER = two(0xf6b258, 0xd98636), COLD = two(0xa9c6de, 0x82a3bf), DIM = two(0x7d858c, 0x666e76), HOT = two(0xfff4d8, 0xfbdca0), RED = two(0xf0694a, 0xc8442e), GOOD = two(0xa8d6b8, 0x7fb394);
const NIGHT = two(0x14181d, 0x14181d);

const ICON_COL = { o: C(0xe9e6dc), a: C(0xf6b258), A: C(0xb4662a), r: C(0xe0553a), R: C(0x8a2c1e), b: C(0xa9c6de), B: C(0x5a7a94), k: C(0x12161a), w: C(0xb0b3b2), W: C(0x7b8187), d: C(0x3c444c) };
const icon = s => s.trim().split('\n').map(l => l.trim());
const ICONS = {
  missile: icon(`
    ..o..
    .ooo.
    .oow.
    .rrr.
    .oow.
    .oow.
    .oow.
    wowWw
    w.a.w`),
  bomb: icon(`
    ..o..
    .oow.
    oobww
    obbBw
    obbBw
    oobww
    .oow.
    .WWW.
    W.W.W`),
  decoy: icon(`
    .....
    ..a..
    a.a.a
    .aoa.
    aoooa
    .aoa.
    a.a.a
    ..a..
    .....`),
  gear: icon(`
    ...bbb...
    .b.bbb.b.
    .bbbbbbb.
    bbb...bbb
    bbb...bbb
    bbb...bbb
    .bbbbbbb.
    .b.bbb.b.
    ...bbb...`),
  speaker: icon(`
    ....b....
    ...bb..b.
    .bbbb.b.b
    bbbbb.b.b
    bbbbb.b.b
    bbbbb.b.b
    .bbbb.b.b
    ...bb..b.
    ....b....`),
  mute: icon(`
    ....b....
    ...bb....
    .bbbb....
    bbbbb.r.r
    bbbbb..r.
    bbbbb.r.r
    .bbbb....
    ...bb....
    ....b....`),
  credit: icon(`
    ..aaa..
    .aAAAa.
    aA.a.Aa
    aA.a.Aa
    aA.a.Aa
    .aAAAa.
    ..aaa..`),
  kill: icon(`
    r..r..r
    .r.r.r.
    ..rrr..
    rrrorrr
    ..rrr..
    .r.r.r.
    r..r..r`),
  check: icon(`
    ......b
    .....bb
    b...bb.
    bb.bb..
    .bbb...
    ..b....`),
};
// one shape per objective: the same in the list and on the map. full, then hollow (done)
const SHAPES = [
  ['#####/#####/#####/#####/#####', '#####/#...#/#...#/#...#/#####'], ['..#../.###./#####/.###./..#..', '..#../.#.#./#...#/.#.#./..#..'], ['..#../..#../.###./.###./#####', '..#../..#../.#.#./.#.#./#####'],
  ['.###./#####/#####/#####/.###.', '.###./#...#/#...#/#...#/.###.'], ['.###./.###./#####/#####/.###.', '.###./.#.#./#...#/#...#/.###.'], ['#####/#####/.###./.###./..#..', '#####/#...#/.#.#./.#.#./..#..'],
].map(s => s.map(l => l.split('/')));
const EXIT = '..#../.#.#./#...#/..#../.#.#./#...#'.split('/');

// ---------------------------------------------------------------- pixel surface
export class Pix {
  constructor(parent, tag = 'canvas') {
    this.el = document.createElement(tag);
    this.canvas = tag === 'canvas' ? this.el : this.el.appendChild(document.createElement('canvas'));
    this.canvas.style.cssText = 'display:block;margin:0;padding:0;border:0;max-width:none;max-height:none;image-rendering:crisp-edges;image-rendering:pixelated;';
    this.el.style.cssText += ';position:absolute;left:0;top:0;pointer-events:none;';
    this.ctx = this.canvas.getContext('2d');
    this.w = this.h = this.x = this.y = 0; this.vis = true; this.op = -1; this.sh = 0; this.box = '';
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
  icon(rows, x, y, tint = 0) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = ICON_COL[rows[j][i]]; if (c) this.px(x + i, y + j, tint || c); } }
  shape(rows, x, y, c, ring = 0) {
    if (ring) for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) if (rows[j][i] === '#') this.rect(x + i - 1, y + j - 1, 3, 3, ring);
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) if (rows[j][i] === '#') this.px(x + i, y + j, c);
  }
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
  shift(y, dpr) { y = Math.round(y); if (y !== this.sh) { this.sh = y; this.el.style.transform = y ? `translateY(${y / dpr}px)` : 'none'; } }
}

const ease = x => 1 - (1 - x) ** 3;
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const fmtTime = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
const fmtNum = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+$)/g, ',');

/** machined steel plate with two cut corners: result cards and the pause menu */
export function panel(p, w, h) {
  p.size(w, h); const CUT = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x + y, b = (w - 1 - x) + (h - 1 - y), cut = Math.min(a, b) - CUT; if (cut < 0) continue;
    const e = Math.min(x, y, w - 1 - x, h - 1 - y, cut); let c;
    if (e === 0) c = C(0x07090c, 240); else if (e === 1) c = C(y < h / 2 ? 0x66727e : 0x434c56); else if (e === 2) c = C(0x07090c, 245); else c = C(mix(0x171c22, 0x0e1216, y / h) + (y % 3 === 0 ? 0x020202 : 0), 240);
    p.px(x, y, c);
  }
  const A = C(0xf6b258); p.rect(w - 15, 1, 14, 1, A); p.rect(w - 2, 1, 1, 10, A); p.rect(1, h - 2, 14, 1, A); p.rect(1, h - 11, 1, 10, A);
}
/** light version for the play screen: translucent, one fine line, bright corners */
function frame(p, w, h, line = 0x77838f) {
  const CUT = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cut = Math.min(x + y, (w - 1 - x) + (h - 1 - y)) - CUT; if (cut < 0) continue;
    const e = Math.min(x, y, w - 1 - x, h - 1 - y, cut), corner = Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) < 11;
    p.px(x, y, e === 0 ? C(line, corner ? 225 : 90) : C(y % 2 ? 0x0c1014 : 0x10151a, 172));
  }
}
const rule = (p, x, y, w, a = 90) => p.rect(x, y, w, 1, C(0x77838f, a));

// ---------------------------------------------------------------- words
const BOSS = { assault: 'ASSAULT GUNSHIP', fortress: 'COMMAND FORTRESS', landship: 'MOBILE COMMAND LANDSHIP', flagship: 'NAVAL COMMAND VESSEL', riverine: 'RIVERINE WARSHIP', carrier: 'STRIKE CARRIER' };
const EFFECT = { power: ['POWER GRID OFFLINE', 'DEFENCES UNPOWERED'], field: ['DEFENSIVE FIELD OFFLINE', 'FIELD OFFLINE'], radar: ['ENEMY RADAR BLIND', 'REINFORCEMENTS DELAYED'], command: ['ENEMY COMMAND SILENCED', 'ENEMY COORDINATION LOST'], launch: ['LAUNCHES HALTED', 'LAUNCHES HALTED'] };
const MISSION = {
  port: 'BLIND THE HARBOUR AND SINK ITS COMMAND VESSEL', desert: 'BREAK THE CONVOYS AND CUT THE POWER', snow: 'DROP THE DEFENCE FIELD, HUNT THE GUNSHIP', flood: 'SEIZE THE WATERWAYS, SINK THE WARSHIP', city: 'SILENCE THE COMMAND DISTRICT', sea: 'SCATTER THE FLEET AND KILL THE CARRIER', terminus: 'DESTROY THE COMMAND FORTRESS AND ESCAPE',
};
const TITLE_T = 3, NAME_T = 2.3, MSG_T = 2.5, LEGEND_T = 10;
const catOf = e => e.cat || CATALOG[e.kind] || NOCAT, NOCAT = { w: 2, h: 2, d: 2, hp: 0 };
const isAir = e => e.airborne === undefined ? !!catOf(e).air : e.airborne;

export function createHud({ onSoundClick, onMenuClick, keys } = {}) {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:10;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;contain:strict;';
  document.body.appendChild(root);
  const world = document.createElement('canvas'), wx = world.getContext('2d'); world.style.cssText = 'position:absolute;left:0;top:0;display:block;max-width:none;max-height:none;margin:0;image-rendering:crisp-edges;image-rendering:pixelated;pointer-events:none;'; root.appendChild(world);
  const coarse = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches && !matchMedia('(any-hover:hover)').matches);

  let W = 0, H = 0, dpr = 1, S = 2, OW = 640, OH = 360, M = 8, narrow = false, time = 0, last = null; // OW, OH = screen in font pixels
  const statW = new Pix(root), weapW = new Pix(root), objW = new Pix(root), mapW = new Pix(root), scoreW = new Pix(root), bossW = new Pix(root), msgW = new Pix(root), titleW = new Pix(root), hintW = new Pix(root), legW = new Pix(root), cardW = new Pix(root), sndW = new Pix(root, 'div'), menuW = new Pix(root, 'div');
  const PANELS = [statW, weapW, objW, mapW, scoreW, bossW], SOLID = [...PANELS, legW];
  /** what a widget shows, as numbers: it is drawn again only when one of them changes */
  const watch = n => { const k = new Int32Array(n).fill(-99999); return { dirty: true, set(i, v) { v |= 0; if (k[i] !== v) { k[i] = v; this.dirty = true; } }, take() { const d = this.dirty; this.dirty = false; return d; } }; };
  const blink = hz => Math.floor(time * hz * 2) & 1;

  // ------------------------------------------------------------ lower left: hull, shield, boost, cannon heat
  const stat = watch(16), G = [{ v: -1, ghost: 0, hold: 0, flash: 0 }, { v: -1, ghost: 0, hold: 0, flash: 0 }];
  const BAR = { x: 42, w: 60 }, LOWH = 50, HULL = [0xf0ece0, 0xcfcabc, 0x9a968c], SHLD = [0xb8dcf6, 0x78aed6, 0x4a7ea6], WARM = [0xffc878, 0xf0a044, 0xb46c28], BAD = [0xff8a66, 0xe0553a, 0x9a3020];
  function gauge(i, v, max, dt) {
    const g = G[i]; if (g.v < 0) g.ghost = v; else if (v < g.v - .5) { g.hold = .5; g.flash = .22; }
    g.v = v; if (g.flash > 0) g.flash -= dt; if (g.hold > 0) g.hold -= dt; else if (g.ghost > v) g.ghost = Math.max(v, g.ghost - dt * max * .5); if (g.ghost < v) g.ghost = v;
    stat.set(i * 5, Math.ceil(v / max * BAR.w - 1e-6)); stat.set(i * 5 + 1, Math.ceil(g.ghost / max * BAR.w - 1e-6)); stat.set(i * 5 + 2, g.flash > 0 ? 1 : 0); stat.set(i * 5 + 3, Math.round(max / 10)); stat.set(i * 5 + 4, Math.ceil(v));
  }
  function updStat(dt, s) {
    gauge(0, Math.max(0, s.hp), s.maxHp || 100, dt); gauge(1, Math.max(0, s.shield || 0), s.maxShield || 50, dt);
    stat.set(10, Math.round(clamp01(s.boost) * BAR.w)); stat.set(11, Math.round(clamp01(s.gunHeat) * BAR.w)); stat.set(12, s.overheat ? 1 + blink(4) : 0); stat.set(13, s.hp / (s.maxHp || 100) < .3 ? 1 + blink(2) : 0); stat.set(14, s.boosting ? 1 : 0);
    if (stat.take()) drawStat(s);
  }
  function drawStat(s) {
    const p = statW, w = BAR.x + BAR.w + (narrow ? 6 : 25), low = s.hp / (s.maxHp || 100) < .3, lit = low && blink(2); p.size(w, LOWH); frame(p, w, LOWH, low ? 0xe0553a : undefined);
    for (let i = 0; i < 2; i++) {
      const y = 5 + i * 11, g = G[i], max = i ? s.maxShield || 50 : s.maxHp || 100, n = Math.max(1, Math.round(max / (max > 120 || narrow ? 20 : 10))), v = Math.ceil(g.v / max * BAR.w - 1e-6), gh = Math.ceil(g.ghost / max * BAR.w - 1e-6), hurt = !i && low, ramp = hurt ? BAD : i ? SHLD : HULL, off = i && g.v <= 0;
      p.text(SMALL, i ? 'SHIELD' : 'HULL', 6, y, hurt || off ? (lit || off ? RED : BONE) : i ? COLD : WHITE);
      for (let a = 0; a < BAR.w; a++) { const seg = Math.floor((a + 1) * n / BAR.w) !== Math.floor(a * n / BAR.w) && a < BAR.w - 1; for (let b = 0; b < 7; b++) { let c = 0x252c33; if (a < v) c = g.flash > 0 ? 0xffffff : ramp[b < 1 ? 0 : b < 5 ? 1 : 2]; else if (a < gh) c = i ? 0x4d6f8a : 0xb84a34; if (seg) c = 0x0b0e12; p.px(BAR.x + a, y + b, C(c)); } }
      if (!narrow) { const t = String(Math.ceil(g.v)); p.text(SMALL, t, w - 5 - measure(SMALL, t), y, hurt || off ? RED : i ? COLD : WHITE); }
    }
    rule(p, 6, 27, w - 12, 60); const thin = (y, v, ramp) => { p.rect(BAR.x, y, BAR.w, 3, C(0x252c33)); for (let b = 0; b < 3; b++) p.rect(BAR.x, y + b, v, 1, C(ramp[b])); };
    const bv = Math.round(clamp01(s.boost) * BAR.w), hv = Math.round(clamp01(s.gunHeat) * BAR.w), hot = s.gunHeat > .72;
    p.text(SMALL, 'BOOST', 6, 30, s.boosting ? WHITE : s.boost < .15 ? DIM : BONE); thin(32, bv, s.boosting ? [0xffffff, 0xd2ecff, 0x9cc8e8] : [0xa8c4d6, 0x7f9eb4, 0x587488]);
    if (s.overheat) p.text(SMALL, narrow ? 'OVERHEAT' : 'OVERHEATED', BAR.x, 39, blink(4) ? HOT : RED); else thin(41, hv, hot ? BAD : WARM);
    p.text(SMALL, 'HEAT', 6, 39, s.overheat ? RED : hot ? AMBER : BONE); p.flush(); layout(p);
  }

  // ------------------------------------------------------------ lower right: missiles, strike charges, decoys
  const weap = watch(16), dry = [0, 0, 0], ACT = ['missile', 'bomb', 'flare'], ammo = [0, 0, 0], most = [0, 0, 0], part = [0, 0, 0], caps = ['', '', ''];
  function updWeap(dt, s, mode) {
    ammo[0] = s.missiles || 0; ammo[1] = s.bombs || 0; ammo[2] = s.flares || 0; most[0] = s.maxMissiles || WEAPONS.missile.max; most[1] = s.maxBombs || WEAPONS.bomb.max; most[2] = s.maxFlares || WEAPONS.flare.max + (s.up && s.up.flare || 0);
    part[0] = s.missileR || 0; part[1] = s.bombR || 0; part[2] = s.flareR || 0;
    for (let i = 0; i < 3; i++) {
      const f = ammo[i] - Math.floor(ammo[i]); if (f > 0) { part[i] = f; ammo[i] = Math.floor(ammo[i]); }
      if (dry[i] > 0) dry[i] -= dt; weap.set(i * 4, ammo[i]); weap.set(i * 4 + 1, most[i]); weap.set(i * 4 + 2, ammo[i] < most[i] ? Math.floor(clamp01(part[i]) * 9) : 0); weap.set(i * 4 + 3, dry[i] > 0 ? 1 + blink(5) : 0);
      const c = mode === 'player' && keys ? keys.get(ACT[i], 0) || keys.get(ACT[i], 1) || '' : ''; if (c !== caps[i]) { caps[i] = c; weap.dirty = true; }
    }
    if (weap.take()) drawWeap();
  }
  function drawWeap() {
    const n = Math.max(8, ...most), room = narrow ? 48 : 72, step = Math.max(4, Math.min(6, Math.floor(room / n))), shown = Math.floor(room / step), iw = Math.min(n, shown) * step, names = caps.map(c => { const t = c && keys ? keys.name(c) : ''; return t.length <= 2 ? t : ''; }), kw = names.some(Boolean) ? Math.max(...names.map(t => measure(SMALL, t))) + 7 : 0;
    const w = 6 + kw + 13 + 5 + iw + 5, p = weapW; p.size(w, LOWH); frame(p, w, LOWH);
    for (let i = 0; i < 3; i++) {
      const y = 6 + i * 14, ic = ICONS[['missile', 'bomb', 'decoy'][i]], x0 = w - 5 - iw, warn = dry[i] > 0 && blink(5), t = String(ammo[i]);
      if (names[i]) { p.rect(6, y, kw - 3, 9, C(0x2a323a)); p.rect(6, y + 8, kw - 3, 1, C(0x55616c)); p.text(SMALL, names[i], 6 + Math.round((kw - 3 - measure(SMALL, names[i])) / 2), y + 1, COLD); }
      p.text(BOLD, t, 6 + kw + 13 - measure(BOLD, t), y, ammo[i] ? WHITE : warn ? HOT : RED);
      for (let j = 0; j < Math.min(most[i], shown); j++) { const x = x0 + j * step; if (j < ammo[i]) p.icon(ic, x, y); else { const f = j === ammo[i] ? Math.floor(clamp01(part[i]) * 9) : 0; p.icon(ic, x, y, C(0x363f48)); if (f) p.icon(ic.map((r, k) => k >= 9 - f ? r : ''), x, y, C(0xa8763c)); } }
    }
    p.flush(); layout(p);
  }

  // ------------------------------------------------------------ upper left: battlefield and objectives
  const obj = watch(48); let focusI = -1, focusE = null, nextE = null, scanT = 0;
  const T = { e: null, part: false, x: 0, y: 0, z: 0, alive: false, hp: 0, max: 0 };
  /** a target is a structure, a unit, or { of: unit, comp } = one part of a unit. fills T (y = top) */
  function read(t) {
    const of = t.of || (t.proxy ? t.e : null), e = T.e = of || t, c = catOf(e), cp = of && c.comps && c.comps[t.comp], q = of && e.comps && e.comps[t.comp]; T.part = !!of;
    if (cp && q) { place(e, cp.p); T.x = spot.x; T.y = spot.y + cp.r; T.z = spot.z; T.alive = !!e.alive && !q.dead; T.hp = q.hp; T.max = q.max; } else { T.x = e.x; T.y = topOf(e, c); T.z = e.z; T.alive = !!e.alive; T.hp = e.hp; T.max = e.maxHp || 0; } return T;
  }
  /** waits for other objectives */
  function locked(o, os) { if (o.done) return false; if (o.locked !== undefined) return !!o.locked; const a = o.after; if (a) for (let i = 0; i < os.length; i++) if (!os[i].done && (a === os[i].id || Array.isArray(a) && a.includes(os[i].id))) return true; return false; }
  /** nearest living target of an objective */
  function nearest(o, s) { let b = null, bd = 1e9; for (const t of o.targets || []) if (read(t).alive) { const d = (T.x - s.x) ** 2 + (T.z - s.z) ** 2; if (d < bd) { bd = d; b = t; } } near.d = Math.sqrt(bd); return b; }
  const near = { d: 0 };
  function scan(sim) {
    let b = -1, bd = 1e9, be = null, c = null, cd = 1e9; const os = sim.objectives || [];
    for (let i = 0; i < os.length; i++) { const o = os[i]; if (o.done || locked(o, os)) continue; const e = nearest(o, sim.ship); if (!e) continue; const d = near.d * (i === focusI ? .75 : 1) + (o.optional ? 60 : 0); if (d < bd) { c = be; cd = bd; bd = d; b = i; be = e; } else if (d < cd) { cd = d; c = e; } }
    focusI = b; focusE = be; nextE = c;
  }
  const leaving = sim => sim.phase === 'extract' || sim.phase === 'exit';
  function updObj(dt, sim) {
    if ((scanT -= dt) <= 0) { scanT = .25; scan(sim); }
    const os = sim.objectives || []; obj.set(0, sim.index); obj.set(1, os.length); obj.set(2, focusI); obj.set(3, leaving(sim) ? 1 + blink(1) : 0);
    for (let i = 0; i < os.length && i < 14; i++) { obj.set(4 + i * 3, os[i].n || 0); obj.set(5 + i * 3, os[i].done ? 1 : locked(os[i], os) ? 2 : 0); obj.set(6 + i * 3, os[i].total || 0); }
    if (obj.take()) drawObj(sim);
  }
  /** abbreviated short names give way to the full one: fit() shortens it when there is no room */
  const titled = def => (/\.$/.test(def.short || '') ? def.name : def.short || def.name) || '';
  /** narrow lists: the telling word of a name instead of a cut one */
  const brief = (t, w) => { if (measure(SMALL, t) <= w) return t; const q = t.split(' '); while (q.length > 1) { if (/^(ARRAYS?|STATIONS?|SITES?|PLANTS?|UNITS?|LINES?|POSTS?)$/.test(q[q.length - 1])) q.pop(); else q.shift(); if (measure(SMALL, q.join(' ')) <= w) return q.join(' '); } return fit(SMALL, q[0], w); };
  const fit = (f, t, w) => { if (measure(f, t) <= w) return t; while (t && measure(f, t + '.') > w) t = t.slice(0, -1); return t.trimEnd() + '.'; };
  function drawObj(sim) {
    const def = sim.L && sim.L.def || LEVELS[sim.index] || {}, os = sim.objectives || [], out = leaving(sim), no = String((sim.index | 0) + 1), name = titled(def), maxW = narrow ? OW - 2 * M - mapN - 3 : 158, F = narrow || measure(BOLD, name) > 124 ? SMALL : BOLD;
    const cnt = o => !o.done && o.total > 1 ? `${o.n || 0}/${o.total}` : '', want = Math.max(27 + measure(F, name), ...os.map(o => 21 + measure(SMALL, o.short || o.label || '') + (cnt(o) ? 6 + measure(SMALL, cnt(o)) : 0)), out ? 116 : 0), w = narrow ? maxW : Math.min(maxW, Math.max(122, want)), h = 21 + os.length * 11 + (out ? 11 : 0) + 2, p = objW;
    p.size(w, h); frame(p, w, h); p.rect(5, 4, measure(BOLD, no) + 6, 11, C(0xf0a44a)); p.text(BOLD, no, 8, 5, NIGHT); p.text(F, fit(F, name, w - 27), 22, 5 + (9 - F.h >> 1), WHITE); rule(p, 5, 17, w - 10);
    let y = 21; const strip = c => { p.rect(2, y - 2, w - 4, 11, C(c, 210)); };
    os.forEach((o, i) => {
      const t = cnt(o), cw = t ? measure(SMALL, t) + 6 : 0, on = i === focusI && !out, shut = locked(o, os), col = o.done || shut ? DIM : on ? AMBER : o.optional ? COLD : BONE; if (on) { strip(0x3a2c1a); p.rect(2, y - 2, 1, 11, C(0xf6b258)); }
      if (o.done) p.icon(ICONS.check, 6, y); else p.shape(SHAPES[i % 6][shut ? 1 : 0], 7, y + 1, col[0]); p.text(SMALL, brief(o.short || o.label || '', w - 21 - cw), 16, y, col); if (t) p.text(SMALL, t, w - 5 - cw + 6, y, on ? HOT : col); y += 11;
    });
    if (out) { strip(0x1c3040); p.rect(2, y - 2, 1, 11, C(0xa9c6de)); p.shape(EXIT, 7, y, C(0xcfe6f8)); p.text(SMALL, 'REACH EXTRACTION', 16, y, blink(1) ? COLD : WHITE); }
    p.flush(); layout(p);
  }

  // ------------------------------------------------------------ upper right: tactical map (turned like the camera: right = +x-z, down = +x+z), score
  let mapN = 104, mk = .2, base = null, mapT = 0, mapL = null, pads = []; const heads = [];
  const toMap = (x, z, o) => { o.x = Math.round(mapN / 2 + (x - z) * mk - .5); o.y = Math.round(mapN / 2 + (x + z) * mk - .5); return o; }, mp = { x: 0, y: 0 };
  const inMap = (x, y, e = 0) => { const h = mapN / 2 - .5, a = Math.abs(x - h), b = Math.abs(y - h); return a <= h - e && b <= h - e && a + b <= h * 1.42 - e * 1.4; };
  const GROUND = [0x4b4743, 0x55493c, 0x6d5b44, 0x8c98a6, 0x424a3c, 0x5b5f63, 0x3a3e44, 0x4e565f, 0x4b4744, 0x2c3a40];
  function buildMap(L) {
    const n = mapN, p = mapW; base = new Uint32Array(n * n); p.size(n, n); mk = (n / 2 - 3) / (HALF * 2); const E = HALF + 30, N = E * 2 + 1, hAt = (x, z) => L.hgt[Math.max(0, Math.min(N - 1, Math.round(z) + E)) * N + Math.max(0, Math.min(N - 1, Math.round(x) + E))], wy = L.waterY == null ? -99 : L.waterY;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!inMap(i, j)) continue; if (!inMap(i, j, 1)) { p.px(i, j, C(0x77838f, 150)); continue; }
      const u = (i + .5 - n / 2) / mk, v = (j + .5 - n / 2) / mk, cx = (u + v) / 2, cz = (v - u) / 2; let r = 0, g = 0, b = 0;
      for (let q = 0; q < 4; q++) {
        const x = cx + (q & 1 ? 1.1 : -1.1), z = cz + (q & 2 ? 1.1 : -1.1), h = L.hgt ? hAt(x, z) : 0, wet = h < wy; let c;
        if (wet) c = mix(0x24404e, 0x12232e, clamp01((wy - h) / 2.2)); else { const sl = L.hgt ? (hAt(x + 2, z) - hAt(x - 2, z)) * .16 : 0; c = L.surf ? GROUND[L.surf[(Math.max(-E, Math.min(E, Math.round(z))) + E) * N + Math.max(-E, Math.min(E, Math.round(x))) + E]] || GROUND[0] : GROUND[0]; c = mix(c, sl + h * .018 > 0 ? 0xb8b4a8 : 0x0a0c0f, Math.min(.62, Math.abs(sl + h * .018))); }
        r += c >> 16 & 255; g += c >> 8 & 255; b += c & 255;
      }
      const f = Math.abs(cx) > HALF || Math.abs(cz) > HALF ? .1 : .2; p.px(i, j, C(Math.round(r * f) << 16 | Math.round(g * f) << 8 | Math.round(b * f), 235));
    }
    const line = (a, b, c, wd, dash) => { toMap(a[0], a[1], mp); const x0 = mp.x, y0 = mp.y; toMap(b[0], b[1], mp); const m = Math.max(1, Math.abs(mp.x - x0), Math.abs(mp.y - y0)); for (let i = 0; i <= m; i++) { if (dash && i & 1) continue; const x = Math.round(x0 + (mp.x - x0) * i / m), y = Math.round(y0 + (mp.y - y0) * i / m); for (let k = 0; k < wd; k++) if (inMap(x + k, y, 1)) p.px(x + k, y, c); } };
    for (const s of L.structs || []) { const c = catOf(s); if (c.rock || c.flat || c.friendly || Math.max(c.w, c.d) < 5) continue; toMap(s.x, s.z, mp); const q = Math.max(1, Math.round(Math.max(c.w, c.d) * mk * .8)); for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) if (inMap(mp.x + i, mp.y + j, 1)) p.px(mp.x + i, mp.y + j, C(0x767c82)); }
    for (const r of L.roads || []) for (let i = 1; i < r.pts.length; i++) line(r.pts[i - 1], r.pts[i], C(r.kind === 'runway' ? 0xb4b2aa : r.kind === 'dirt' ? 0x7c6c56 : r.kind === 'rail' ? 0x8a8a88 : 0x8c8b86), r.kind === 'runway' ? 2 : 1, r.kind === 'rail');
    const q = HALF; for (const [a, b] of [[[-q, -q], [q, -q]], [[q, -q], [q, q]], [[q, q], [-q, q]], [[-q, q], [-q, -q]]]) line(a, b, C(0xa9c6de, 110), 1, true);
    base.set(p.d); pads = (L.structs || []).filter(s => s.kind === 'resupply');
    if (!heads.length) for (let a = 0; a < 16; a++) { const t = a / 16 * TAU, c = Math.cos(t), s = Math.sin(t), rows = []; for (let y = -4; y <= 4; y++) { let r = ''; for (let x = -4; x <= 4; x++) { const u = x * c + y * s, v = Math.abs(y * c - x * s); r += u < 4.3 && u > -3.2 && v < (4.6 - u) * .42 && !(u < -1.2 && v < .8) ? '#' : '.'; } rows.push(r); } heads.push(rows); }
  }
  function updMap(dt, sim) {
    if (sim.L && (sim.L !== mapL || !base || base.length !== mapN * mapN)) { mapL = sim.L; buildMap(sim.L); layout(mapW); mapT = 0; }
    if (!base || (mapT -= dt) > 0) return; mapT = 1 / 12; const p = mapW, s = sim.ship; p.d.set(base);
    for (const e of pads) { toMap(e.x, e.z, mp); p.rect(mp.x - 2, mp.y - 1, 5, 3, OUT); p.rect(mp.x - 1, mp.y - 2, 3, 5, OUT); p.rect(mp.x - 1, mp.y, 3, 1, C(0xa8d6b8)); p.rect(mp.x, mp.y - 1, 1, 3, C(0xa8d6b8)); }
    const RA = C(0xff6a4a), RG = C(0xc8432e); for (let pass = 0; pass < 2; pass++) for (const e of sim.units) {
      const c = catOf(e); if (!e.alive || c.friendly || e.friendly || e === heavy || (isAir(e) ? 1 : 0) !== pass) continue; toMap(e.x, e.z, mp); const x = mp.x, y = mp.y; if (!inMap(x, y, 2)) continue;
      if (pass) { p.rect(x - 1, y - 1, 3, 3, OUT); p.px(x, y - 2, OUT); p.px(x, y + 2, OUT); p.px(x - 2, y, OUT); p.px(x + 2, y, OUT); p.rect(x - 1, y, 3, 1, RA); p.rect(x, y - 1, 1, 3, RA); } else if (c.speed || c.boss) p.rect(x, y, 2, 2, RG); else p.px(x, y, RG);
    }
    const os = sim.objectives || [], out = leaving(sim);
    for (let i = 0; i < os.length; i++) { const o = os[i], on = i === focusI && !out; if (locked(o, os)) continue; for (const t of o.targets || []) { read(t); if (T.e === heavy && !T.part && T.alive) continue; toMap(T.x, T.z, mp); if (!inMap(mp.x, mp.y, 2)) continue; if (T.alive) p.shape(SHAPES[i % 6][0], mp.x - 2, mp.y - 2, on ? (blink(1.2) ? C(0xfff0c8) : C(0xffbe62)) : C(0xe09a48), OUT); else p.shape(SHAPES[i % 6][1], mp.x - 2, mp.y - 2, C(0x8f9aa4)); } }
    if (heavy) { toMap(heavy.x, heavy.z, mp); if (inMap(mp.x, mp.y, 2)) { p.rect(mp.x - 3, mp.y - 3, 7, 7, OUT); p.shape(SHAPES[1][0], mp.x - 2, mp.y - 2, RA); p.shape(SHAPES[1][1], mp.x - 2, mp.y - 2, blink(1.5) ? C(0xffd0b0) : RA); } }
    const ex = exitOf(sim); if (ex) { toMap(ex.x, ex.z, mp); const x = Math.max(6, Math.min(mapN - 7, mp.x)), y = Math.max(6, Math.min(mapN - 7, mp.y)), r = 3 + (Math.floor(time * 4) % 3), c = C(0xcfe6f8); p.shape(SHAPES[3][0], x - 2, y - 2, c, OUT); for (const [a, b] of RING) { p.px(x + a * r, y + b * r, c); p.px(x + a * r + b, y + b * r + a, c); p.px(x + a * r - b, y + b * r - a, c); } }
    toMap(s.x, s.z, mp); const px = mp.x, py = mp.y;
    if (vf.w) { const x = Math.round(px + vf.x), y = Math.round(py + vf.y), a = Math.round(vf.w), b = Math.round(vf.h), c = C(0xe9e6dc, 200); for (const i of ENDS) for (const j of ENDS) { const X = x + i * a, Y = y + j * b; for (let k = 0; k < 3; k++) { if (inMap(X - i * k, Y, 1)) p.px(X - i * k, Y, c); if (inMap(X, Y - j * k, 1)) p.px(X, Y - j * k, c); } } }
    if (s.alive !== false) { const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), a = Math.atan2(fx + fz, fx - fz); p.shape(heads[Math.round(a / TAU * 16) & 15], px - 4, py - 4, C(0xffffff), OUT); }
    p.flush();
  }
  const RING = [[1, 0], [-1, 0], [0, 1], [0, -1]], ENDS = [-1, 1], vf = { x: 0, y: 0, w: 0, h: 0 };
  const exitAt = { x: 0, y: 0, z: 0 };
  /** the tanker and the ship move: the simulation knows the point to fly to */
  const exitOf = sim => !leaving(sim) ? null : sim.exitPoint && sim.extraction ? sim.exitPoint(exitAt) : sim.extraction || sim.L && sim.L.extraction || null;

  const score = watch(4); let bump = 0, creditsWas = -1;
  const kills = sim => { const s = sim.stats || {}; return s.kills !== undefined ? s.kills : (s.air || 0) + (s.ground || 0) + (s.naval || 0); };
  function updScore(dt, sim) {
    const c = Math.round(sim.credits || 0); if (creditsWas >= 0 && c > creditsWas) bump = .4; creditsWas = c; if (bump > 0) bump -= dt;
    score.set(0, Math.round(sim.score || 0)); score.set(1, c); score.set(2, kills(sim)); score.set(3, bump > 0 ? 1 : 0); if (!score.take()) return;
    const p = scoreW, w = mapN, sc = fmtNum(sim.score), F = measure(BOLD, sc) > w - 44 ? SMALL : BOLD, cr = fmtNum(c), k = String(kills(sim)); p.size(w, 29); frame(p, w, 29);
    p.text(SMALL, 'SCORE', 6, 5, DIM); p.text(F, sc, w - 5 - measure(F, sc), 4 + (9 - F.h >> 1), WHITE); p.icon(ICONS.credit, 6, 17); p.text(SMALL, cr, 16, 17, bump > 0 ? HOT : AMBER); const kx = w - 5 - measure(SMALL, k); p.text(SMALL, k, kx, 17, BONE); p.icon(ICONS.kill, kx - 10, 17); p.flush(); layout(p);
  }

  // ------------------------------------------------------------ top centre: boss
  const boss = watch(40), bossG = { e: null, n: 1, ghost: 1, names: [], hold: 0, was: 1, flash: 0 };
  /** the machine shown in the bar: the announced boss, or a boss class unit of the battlefield once the fighter is near it */
  let heavy = null, heavyT = 0;
  function findHeavy(dt, sim) {
    if (heavy && !(heavy.alive && sim.units && sim.units.includes(heavy))) heavy = null; if (sim.boss && sim.boss.alive) { heavy = sim.boss; return; }
    if ((heavyT -= dt) > 0) return; heavyT = .25; const s = sim.ship, was = heavy; heavy = null; let bd = 1e9; if (!s) return;
    for (const u of sim.units || []) if (u.alive && catOf(u).boss && !u.friendly) { const d = Math.hypot(u.x - s.x, u.z - s.z); if (d < (u === was ? 52 : 40) && d < bd) { bd = d; heavy = u; } }
  }
  function updBoss(dt, sim) {
    const e = card.on ? null : heavy; if (!e || title.t >= 0) { bossW.show(false); if (!e) bossG.e = null; return; }
    if (e !== bossG.e) { bossG.e = e; bossG.n = 1; bossG.ghost = bossG.was = clamp01(e.hp / e.maxHp); bossG.names = Object.keys(e.comps || {}); boss.dirty = true; }
    const k = clamp01(e.hp / e.maxHp), bw = bossBar(); if (k < bossG.was - .001) { bossG.hold = .4; bossG.flash = .09; } bossG.was = k; if (bossG.flash > 0) bossG.flash -= dt; if (bossG.hold > 0) bossG.hold -= dt; else if (bossG.ghost > k) bossG.ghost = Math.max(k, bossG.ghost - dt * .25); if (bossG.ghost < k) bossG.ghost = k;
    boss.set(0, Math.ceil(k * bw)); boss.set(1, Math.ceil(bossG.ghost * bw)); boss.set(2, e.phase || bossG.n); boss.set(3, bw); boss.set(4, bossG.flash > 0 ? 1 : 0); boss.set(5, e.invuln || e.shielded || e.guarded ? 1 : 0);
    for (let i = 0; i < bossG.names.length && i < 30; i++) { const c = e.comps[bossG.names[i]]; boss.set(6 + i, c.dead ? -1 : Math.ceil(clamp01(c.hp / c.max) * 20)); }
    bossW.show(true); if (boss.take()) drawBoss(e, k, bw);
  }
  const bossBar = () => narrow ? OW - 2 * M - 12 : Math.max(120, Math.min(210, OW - 2 * (Math.max(objW.w, mapN) + M + 8) - 12));
  function drawBoss(e, k, bw) {
    const p = bossW, w = bw + 12, n = bossG.names.length, ph = Math.max(1, e.phase || bossG.n), phs = Math.max(ph, e.phases || 3), h = n ? 27 : 21; p.size(w, h); frame(p, w, h, 0xc8523a);
    p.text(SMALL, fit(SMALL, e.name || catOf(e).name || BOSS[e.kind] || 'HEAVY UNIT', bw - phs * 7 - 4), 6, 4, WHITE); for (let i = 0; i < phs; i++) { const x = w - 6 - (phs - i) * 7 + 2; p.rect(x, 5, 5, 5, C(i < ph - 1 ? 0x3a434c : 0xe0553a)); if (i === ph - 1) p.rect(x + 1, 6, 3, 3, C(0xffd9a0)); }
    const a = Math.ceil(k * bw), g = Math.ceil(bossG.ghost * bw), R = e.invuln || e.shielded ? SHLD : BAD; for (let x = 0; x < bw; x++) for (let y = 0; y < 5; y++) p.px(6 + x, 13 + y, C(x < a ? (bossG.flash > 0 ? 0xffe8d0 : R[y < 1 ? 0 : y < 4 ? 1 : 2]) : x < g ? 0xf0c890 : 0x252c33));
    for (let i = 1; i < phs; i++) p.rect(6 + Math.round(bw * i / phs), 13, 1, 5, C(0x0b0e12));
    for (let i = 0; i < n; i++) { const c = e.comps[bossG.names[i]], x = 6 + Math.round(i * (bw + 2) / n), x1 = 6 + Math.round((i + 1) * (bw + 2) / n) - 2; p.rect(x, 20, x1 - x, 3, C(c.dead ? 0x1a2026 : 0x4a3226)); if (c.dead) p.rect(x, 21, x1 - x, 1, C(0x3e4750)); else p.rect(x, 20, Math.max(1, Math.round((x1 - x) * clamp01(c.hp / c.max))), 3, C(c.hp < c.max * .5 ? 0xe0683a : 0xd09a58)); }
    p.flush(); layout(p);
  }

  // ------------------------------------------------------------ message line: one at a time. rank 0 = only when nothing else is there, 2 = at once
  const msg = { t: 0, on: false, rank: 0, q: [], last: '', lastT: -9, fx: '', fxT: -9 };
  function say(text, col = WHITE, rank = 1, tail = '') {
    const id = text + tail; if (id === msg.last && time - msg.lastT < 4) return;
    if (msg.on && rank < 2) { if (rank && msg.q.length < 2) msg.q.push([text, col, rank, tail]); return; } if (msg.on && msg.rank > 1 && msg.t < .9) { msg.q.unshift([text, col, rank, tail]); msg.q.length = Math.min(2, msg.q.length); return; }
    msg.on = true; msg.t = 0; msg.rank = rank; msg.last = id; msg.lastT = time;
    const max = OW - 2 * M - (narrow ? 40 : 2 * (sndW.w + menuW.w) + 24), one = text + (tail ? ': ' + tail : ''), F = measure(BOLD, one) <= Math.min(max, 330) ? BOLD : SMALL, split = tail && measure(F, one) > max, lines = split ? [[text, col], [tail, AMBER]] : [[text + (tail ? ':' : ''), col, tail]];
    const w = Math.max(...lines.map(l => measure(F, l[0]) + (l[2] ? measure(F, l[2]) + F.space + 2 * F.gap : 0))) + 40, h = lines.length * (F.h + 3) + 5, p = msgW; p.size(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = clamp01(Math.min(x, w - 1 - x) / 26), edge = y === 0 || y === h - 1; p.px(x, y, edge ? C(col === RED ? 0xe0553a : 0x8fa3b4, Math.round(150 * f)) : C(0x0c1014, Math.round(178 * f))); }
    lines.forEach((l, i) => { const lw = measure(F, l[0]) + (l[2] ? measure(F, l[2]) + F.space + 2 * F.gap : 0), y = 4 + i * (F.h + 3); let x = (w - lw) >> 1; x = p.text(F, l[0], x, y, l[1]); if (l[2]) p.text(F, l[2], x + F.space + 2 * F.gap, y, AMBER); });
    p.flush(); layout(p);
  }
  function updMsg(dt) {
    if (!msg.on) return; if (title.t >= 0 || card.on) { msgW.show(false); return; }
    msg.t += dt; const end = msg.q.length ? 1.5 : MSG_T; if (msg.t >= end) { msg.on = false; msgW.show(false); if (msg.q.length) say(...msg.q.shift()); return; }
    msgW.show(true); msgW.opacity(Math.min(clamp01(msg.t / .1), clamp01((end - msg.t) / .25))); msgW.shift((1 - ease(clamp01(msg.t / .18))) * 4 * S, dpr);
  }
  const clearMsg = () => { msg.on = false; msg.q.length = 0; msg.last = ''; msgW.show(false); };

  // ------------------------------------------------------------ game title (once), then the battlefield title
  const title = { t: -1, dur: TITLE_T, game: false, seen: false, sim: null };
  function wrap(f, s, w) { const out = []; let l = ''; for (const q of s.split(' ')) { const t = l ? l + ' ' + q : q; if (l && measure(f, t) > w) { out.push(l); l = q; } else l = t; } out.push(l); return out; }
  function drawTitle() {
    const p = titleW, max = narrow ? OW - 2 * M - 4 : Math.max(180, OW - 2 * M - objW.w - mapN - 14), def = title.sim && title.sim.L && title.sim.L.def || {}, big = wrap(DISPLAY, title.game ? 'LOW ALTITUDE' : def.name || '', Math.min(max, 330)), top = title.game ? '' : `BATTLEFIELD ${(title.sim.index | 0) + 1}`, low = wrap(SMALL, title.game ? 'STRIKE FORCE' : def.mission || MISSION[def.theme] || '', max), sp = title.game ? 5 : 0;
    const wide = s => measure(SMALL, s) + sp * (s.length - 1), w = Math.min(max + 4, Math.max(...big.map(l => measure(DISPLAY, l)), ...low.map(wide), measure(SMALL, top) + 60) + 8), h = (top ? 13 : 2) + big.length * 15 + 7 + low.length * 10 + 4; p.size(w, h); let y = 2;
    const mid = (f, s, y, c, sp = 0) => { let x = (w - measure(f, s) - sp * (s.length - 1)) >> 1; for (const q of s) x = p.text(f, q, x, y, c) + f.gap + sp; };
    if (top) { mid(SMALL, top, y, AMBER); const tw = measure(SMALL, top) / 2 + 7; for (const s of ENDS) for (let i = 0; i < 20; i++) p.px(Math.round(w / 2 + s * (tw + i)), y + 3, C(0xd98636)); y += 12; }
    for (const l of big) { mid(DISPLAY, l, y, two(0xf2efe6, 0xb9bfc4)); y += 15; } const hw = Math.min(w / 2 - 6, 90); for (let i = -hw; i <= hw; i++) if (Math.abs(i) > 4) p.px(Math.round(w / 2 + i), y + 1, C(0x8fa3b4)); p.rect((w >> 1) - 1, y, 3, 3, C(0xf6b258)); y += 7;
    for (const l of low) { mid(SMALL, l, y, title.game ? AMBER : COLD, sp); y += 10; } p.outline(); p.flush(); layout(p);
  }
  function startTitle(sim) { title.sim = sim; title.game = !title.seen; title.seen = true; title.t = 0; title.dur = title.game ? NAME_T : TITLE_T; drawTitle(); }
  function updTitle(dt) {
    if (title.t < 0) return; title.t += dt; if (title.t >= title.dur) { if (title.game) { title.game = false; title.t = 0; title.dur = TITLE_T; drawTitle(); } else { title.t = -1; titleW.show(false); return; } }
    titleW.show(true); titleW.opacity(Math.min(clamp01(title.t / .35), clamp01((title.dur - title.t) / .45)));
  }

  // ------------------------------------------------------------ takeover hint, control legend
  const leg = { t: 0 };
  function drawHint() { const t = coarse ? 'TAP TO FLY' : 'ANY KEY TO FLY'; hintW.size(measure(SMALL, t) + 4, 11); hintW.text(SMALL, t, 2, 1, WHITE); hintW.outline(); hintW.flush(); layout(hintW); }
  function keyText(...ids) {
    const c = ids.map(i => keys.get(i, 0) || keys.get(i, 1)).filter(Boolean), t = c.map(k => keys.name(k)); if (!c.length) return '-'; if (c.length === 4 && c.every(k => /^Arrow/.test(k))) return 'ARROWS'; return t.join(t.every(s => s.length === 1) && ids.length > 2 ? '' : '/');
  }
  function drawLegend() {
    const it = [[keyText('up', 'left', 'down', 'right'), 'FLY'], [keyText('climb', 'descend'), 'UP/DOWN'], [keyText('boost'), 'BOOST'], [keyText('fire'), 'CANNONS'], [keyText('missile'), 'MISSILE'], [keyText('bomb'), 'STRIKE POD'], [keyText('evade'), 'EVADE'], [keyText('flare'), 'DECOYS'], [keyText('brake'), 'BRAKE']];
    const cols = narrow ? 2 : 3, rows = Math.ceil(it.length / cols), kw = [], lw = []; for (let c = 0; c < cols; c++) { const m = it.filter((_, i) => i % cols === c); kw[c] = Math.max(...m.map(i => measure(SMALL, i[0]))) + 6; lw[c] = Math.max(...m.map(i => measure(SMALL, i[1]))); }
    const gap = 8, w = 12 + kw.reduce((a, b) => a + b) + lw.reduce((a, b) => a + b) + cols * 3 + (cols - 1) * gap, h = rows * 12 + 8, p = legW; p.size(w, h); frame(p, w, h);
    it.forEach(([k, l], i) => { const c = i % cols, y = 5 + (i / cols | 0) * 12; let x = 6; for (let j = 0; j < c; j++) x += kw[j] + lw[j] + 3 + gap; p.rect(x, y, kw[c], 10, C(0x2a323a)); p.rect(x, y + 9, kw[c], 1, C(0x5a6671)); p.text(SMALL, k, x + Math.round((kw[c] - measure(SMALL, k)) / 2), y + 1, AMBER); p.text(SMALL, l, x + kw[c] + 3, y + 1, BONE); }); p.flush(); layout(p);
  }
  function updHints(dt, sim) {
    const demo = sim.mode !== 'player' && !card.on; if (demo) leg.t = 0; hintW.show(demo); if (demo) hintW.opacity(.62 + .3 * Math.sin(time * 2.6));
    if (leg.t > 0) leg.t -= dt; const on = leg.t > 0 && !card.on; if (on !== legW.vis) { legW.show(on); layout(msgW); } if (on) legW.opacity(Math.min(1, leg.t / .6));
  }

  // ------------------------------------------------------------ in the world: brackets, arrows, small bars, altitude. drawn in font pixels, straight from baked sprites
  const HEX = { red: '#e8593c', amber: '#f6b258', hot: '#fff0cc', cold: '#a9c6de', dark: 'rgba(7,9,12,.85)', bone: '#d6d4cb', grey: '#7d8a96' }, CELL = 17, DIRS = 32, ROWS = { amber: 0, cold: 1, red: 2, dim: 3 };
  const bakeW = document.createElement('div'), arrows = new Pix(bakeW), glyphs = new Pix(bakeW), gx = new Int16Array(128), gw = new Uint8Array(128);
  arrows.size(CELL * DIRS, CELL * 4); [0xf6b258, 0xb8dcf6, 0xf0603e, 0xb08850].forEach((col, r) => { for (let a = 0; a < DIRS; a++) { const t = a / DIRS * TAU, c = Math.cos(t), s = Math.sin(t), z = r > 1 ? .8 : 1; for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) { const u = (x * c + y * s) / z, v = Math.abs(y * c - x * s) / z; if (u < 6.6 && u > -4.6 && v < (6.8 - u) * .5 && v > (-1.6 - u) * 1.1) arrows.px(a * CELL + 8 + x, r * CELL + 8 + y, C(v < 1.2 ? mix(col, 0xffffff, .25) : col)); } } }); arrows.outline(); arrows.flush();
  { const cs = [...SMALL.g.keys()].filter(c => c.charCodeAt(0) < 128), cols = [AMBER, COLD, RED, BONE, HOT]; let x = 0; for (const c of cs) { const w = SMALL.g.get(c).w; gx[c.charCodeAt(0)] = x; gw[c.charCodeAt(0)] = w; x += w + 3; } glyphs.size(x, 10 * cols.length); cols.forEach((col, r) => cs.forEach(c => glyphs.text(SMALL, c, gx[c.charCodeAt(0)] + 1, r * 10 + 1, col))); glyphs.outline(); glyphs.flush(); }
  const glyph = (code, x, y, row) => { wx.drawImage(glyphs.canvas, gx[code], row * 10, gw[code] + 2, 9, x - 1, y - 1, gw[code] + 2, 9); return x + gw[code] + 1; };
  function word(s, cx, y, row) { let w = 0; for (let i = 0; i < s.length; i++) w += s.charCodeAt(i) === 32 ? 4 : gw[s.charCodeAt(i)] + 1; let x = Math.round(cx - w / 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 32) x += 4; else x = glyph(c, x, y, row); } }
  function metres(n, cx, y, row, centre = true) { n = Math.max(0, Math.round(n)); let d = 1; while (n >= 10 ** d) d++; let x = Math.round(centre ? cx - (d * 6 + 6) / 2 : cx); for (let i = d - 1; i >= 0; i--) x = glyph(48 + Math.floor(n / 10 ** i) % 10, x, y, row); glyph(77, x + 1, y, row); }
  const box = (x, y, w, h, c) => { wx.fillStyle = c; wx.fillRect(x, y, w, h); };
  function corners(x, y, a, b, l, c) { x = Math.round(x); y = Math.round(y); a = Math.round(a); b = Math.round(b); for (let k = 0; k < 2; k++) for (let i = -1; i < 2; i += 2) for (let j = -1; j < 2; j += 2) { const X = x + i * a, Y = y + j * b; if (k) { box(i > 0 ? X - l + 1 : X, Y, l, 1, c); box(X, j > 0 ? Y - l + 1 : Y, 1, l, c); } else { box((i > 0 ? X - l + 1 : X) - 1, Y - 1, l + 2, 3, HEX.dark); box(X - 1, (j > 0 ? Y - l + 1 : Y) - 1, 3, l + 2, HEX.dark); } } }
  function bar(x, y, w, k, c) { x = Math.round(x - w / 2); y = Math.round(y); box(x - 1, y - 1, w + 2, 4, HEX.dark); box(x, y, Math.max(1, Math.round(w * clamp01(k))), 2, c); }
  const caret = (x, y, c) => { x = Math.round(x); y = Math.round(y); box(x - 4, y - 1, 9, 3, HEX.dark); box(x - 2, y + 1, 5, 3, HEX.dark); box(x - 3, y, 7, 1, c); box(x - 2, y + 1, 5, 1, c); box(x - 1, y + 2, 3, 1, c); };
  const q0 = { x: 0, y: 0 }, qx = { x: 0, y: 0 }, qy = { x: 0, y: 0 }, qz = { x: 0, y: 0 }, A = { ox: 0, oy: 0, xx: 0, xy: 0, yx: 0, yy: 0, zx: 0, zy: 0, u: 16 };
  const sx = (x, y, z) => A.ox + x * A.xx + y * A.yx + z * A.zx, sy = (x, y, z) => A.oy + x * A.xy + y * A.yy + z * A.zy;
  /** the camera is orthographic: four projections per frame give the whole mapping */
  function camera(R) { const f = dpr / S, k = f / 10; R.project(0, 0, 0, q0); R.project(10, 0, 0, qx); R.project(0, 10, 0, qy); R.project(0, 0, 10, qz); A.ox = q0.x * f; A.oy = q0.y * f; A.xx = (qx.x - q0.x) * k; A.xy = (qx.y - q0.y) * k; A.yx = (qy.x - q0.x) * k; A.yy = (qy.y - q0.y) * k; A.zx = (qz.x - q0.x) * k; A.zy = (qz.y - q0.y) * k; A.u = (A.xx - A.zx) * Math.SQRT1_2; }
  const covered = (x, y) => { for (let i = 0; i < SOLID.length; i++) { const p = SOLID[i]; if (p.vis && x > p.x / S - 11 && x < p.x / S + p.w + 11 && y > p.y / S - 11 && y < p.y / S + p.h + 11) return true; } return false; };
  /** the row of the speaker and the gear, right above the weapons */
  const buttons = (x, y) => y > OH - M - LOWH - 24 && x > sndW.x / S - 6;
  const visible = (x, y, m = 4) => x > m && y > m && x < OW - m && y < OH - m && !covered(x, y);
  function pointer(x, y, row, dist, alpha = 1) {
    const cx = OW / 2, cy = OH / 2, dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; let t = Math.min((cx - 11) / Math.abs(dx || 1e-6), (cy - 11) / Math.abs(dy || 1e-6)); for (let i = 0; i < 40 && (covered(cx + dx * t, cy + dy * t) || buttons(cx + dx * t, cy + dy * t)); i++) t *= .97;
    const X = Math.round(cx + dx * t), Y = Math.round(cy + dy * t), a = Math.round(Math.atan2(dy, dx) / TAU * DIRS) & DIRS - 1; wx.globalAlpha = alpha; wx.drawImage(arrows.canvas, a * CELL, row * CELL, CELL, CELL, X - 8, Y - 8, CELL, CELL);
    if (dist >= 0) metres(Math.round(dist / 2) * 10, X - dx / l * 19, Math.round(Y - dy / l * 13) - 3, row); wx.globalAlpha = 1;
  }
  const spot = { x: 0, y: 0, z: 0, r: 1, e: null };
  /** target = entity, or { e, comp } for a part of one */
  function locate(t) { if (!t) return null; const e = t.e || t, c = catOf(e), n = t.e && (t.comp || t.name), cp = n && c.comps && c.comps[n]; spot.e = e; if (cp) { place(e, cp.p); spot.r = cp.r; } else { spot.x = e.x; spot.z = e.z; spot.y = e.y + (c.air ? 0 : c.h * .45); spot.r = Math.max(c.w, c.d, c.h) * .5; } return spot; }
  function place(e, p) { const s = Math.sin(e.yaw || 0), k = Math.cos(e.yaw || 0); spot.x = e.x + p[0] * k + p[2] * s; spot.y = e.y + p[1]; spot.z = e.z - p[0] * s + p[2] * k; }
  const far = (e, s) => Math.hypot(e.x - s.x, e.z - s.z), topOf = (e, c) => e.y + (c.air ? c.h * .5 : c.h) + .5;
  let blank = true;
  function updWorld(sim, R) {
    if (!blank) wx.clearRect(0, 0, OW + 1, OH + 1); blank = true; const s = sim.ship; if (!s || !R || card.on || sim.phase === 'dead' || sim.phase === 'victory') return; blank = false;
    camera(R); const X = sx(s.x, s.y, s.z), Y = sy(s.x, s.y, s.z), out = leaving(sim);
    { const g = s.groundY || 0, rx = (A.xx - A.zx) || 1, ry = (A.xy + A.zy) || 1; vf.w = OW / rx * mk; vf.h = OH / ry * mk; vf.x = (OW / 2 - sx(s.x, g, s.z)) / rx * 2 * mk; vf.y = (OH / 2 - sy(s.x, g, s.z)) / ry * 2 * mk; }
    // hurt elites, aircraft outside the picture
    let a1 = null, d1 = 48, a2 = null, d2 = 48; for (const e of sim.units) {
      const c = catOf(e); if (!e.alive || c.friendly || e.friendly || e === heavy) continue; const px = sx(e.x, e.y, e.z), py = sy(e.x, e.y, e.z), inside = px > 0 && py > 0 && px < OW && py < OH;
      if (inside) { if (e.maxHp >= 34 && e.hp < e.maxHp) bar(px, sy(e.x, topOf(e, c), e.z) - 3, e.maxHp > 120 ? 30 : 20, e.hp / e.maxHp, HEX.red); }
      else if (isAir(e) && !e.falling && e.kind !== 'drone') { const d = far(e, s); if (d < d1) { a2 = a1; d2 = d1; a1 = e; d1 = d; } else if (d < d2) { a2 = e; d2 = d; } }
    }
    if (a1) pointer(sx(a1.x, a1.y, a1.z), sy(a1.x, a1.y, a1.z), ROWS.red, -1, .9); if (a2) pointer(sx(a2.x, a2.y, a2.z), sy(a2.x, a2.y, a2.z), ROWS.red, -1, .6);
    const B = heavy; if (B) {
      const px = sx(B.x, B.y, B.z), py = sy(B.x, B.y, B.z), c = catOf(B); if (px < -20 || py < -20 || px > OW + 20 || py > OH + 20) pointer(px, py, ROWS.red, far(B, s));
      else if (c.comps) for (let i = 0; i < bossG.names.length; i++) { const n = bossG.names[i], q = B.comps[n], cp = c.comps[n]; if (!cp || q.dead || q.hp >= q.max) continue; place(B, cp.p); const x = sx(spot.x, spot.y + cp.r, spot.z), y = sy(spot.x, spot.y + cp.r, spot.z) - 3; if (visible(x, y)) bar(x, y, 14, q.hp / q.max, HEX.amber); }
    }
    // objectives
    const os = sim.objectives || []; if (!out) {
      const f = os[focusI]; for (let i = 0; i < os.length; i++) for (const t of os[i].targets || []) { read(t); if (!T.alive || T.e === B || locked(os[i], os)) continue; const px = sx(T.x, T.y, T.z), py = sy(T.x, T.y, T.z) - 4; if (px < 0 || py < -10 || px > OW || py > OH) continue; if (T.max && T.hp < T.max && (T.part || !(T.max >= 34 && sim.units.includes(t)))) bar(px, py + 1, T.part ? 14 : 24, T.hp / T.max, HEX.amber); if (os[i] === f) caret(px, py - 5, HEX.amber); }
      if (focusE && read(focusE).alive && T.e !== B) aim(s, ROWS.amber, true); if (nextE && read(nextE).alive && T.e !== B) aim(s, ROWS.dim, false);
    }
    const ex = exitOf(sim); if (ex) { const y = ex.y || 0, px = sx(ex.x, y, ex.z), py = sy(ex.x, y, ex.z); if (visible(px, py, 10)) { corners(px, py, 16 + blink(1), 11 + blink(1), 5, HEX.cold); } else pointer(px, py, ROWS.cold, far(ex, s)); }
    // targets
    const lk = s.lock && s.lock.e ? s.lock : null, le = lk && lk.e.alive !== false ? lk : null; let t = s.target && (s.target.e || s.target).alive !== false ? s.target : null; if (t && le && (t.e || t) === le.e && le.k > .15) t = null;
    if (t) { locate(t); const h = Math.max(6, Math.min(26, spot.r * A.u * .8)); corners(sx(spot.x, spot.y, spot.z), sy(spot.x, spot.y, spot.z), h, h * .8, 3, HEX.red); }
    if (le) { locate(le); const k = clamp01(le.k), h = Math.max(8, Math.min(30, spot.r * A.u * .9)) + (1 - k) * (1 - k) * 26, px = sx(spot.x, spot.y, spot.z), py = sy(spot.x, spot.y, spot.z), full = k >= 1; corners(px, py, h, h * .85, full ? 6 : 4, full ? HEX.amber : HEX.cold); if (full) word('LOCK', px, Math.round(py + h * .85) + 4, blink(4) && s.lock.k < 1.01 ? 4 : 0); }
    // incoming missiles
    let n = 0, dm = 1e9; for (const m of sim.missiles || []) { if (m.dead || m.who === 'player' || m.kind === 'player' || (m.target !== undefined && m.target !== s && m.target !== null)) continue; const d = Math.hypot(m.x - s.x, m.y - s.y, m.z - s.z); if (d > 40 || n > 3) continue; n++; dm = Math.min(dm, d); const dx = sx(m.x, m.y, m.z) - X, dy = sy(m.x, m.y, m.z) - Y, l = Math.hypot(dx, dy) || 1, r = 30 + Math.min(5, d * .2); if (l > r + 6) wx.drawImage(arrows.canvas, (Math.round(Math.atan2(dy, dx) / TAU * DIRS) & DIRS - 1) * CELL, ROWS.red * CELL, CELL, CELL, Math.round(X + dx / l * r) - 8, Math.round(Y + dy / l * r) - 8, CELL, CELL); }
    if (n && blink(dm < 12 ? 6 : 3)) word('MISSILE', X, Math.round(Y) + 34, 2);
    // altitude: thin scale beside the fighter
    if (s.alive !== false && sim.phase !== 'intro') { const hgt = 34, x = Math.round(X + 47), y0 = Math.round(Y + hgt / 2), alt = s.alt !== undefined ? s.alt : s.y, k = clamp01(alt / SHIP.ceil), y = y0 - Math.round(k * hgt), low = alt < 1.25; wx.globalAlpha = .5; box(x - 1, y0 - hgt - 1, 3, hgt + 3, HEX.dark); box(x, y0 - hgt, 1, hgt + 1, HEX.bone); for (let i = 0; i <= 4; i++) box(x + 1, y0 - Math.round(hgt * i / 4), i % 4 ? 2 : 4, 1, HEX.bone); wx.globalAlpha = .9; box(x - 5, y - 2, 6, 5, HEX.dark); const c = low ? HEX.amber : HEX.cold; box(x - 4, y - 1, 2, 3, c); box(x - 2, y, 2, 1, c); wx.globalAlpha = .75; if (!narrow) metres(alt * 5, x + 7, y - 3, low ? 0 : 3, false); wx.globalAlpha = 1; }
  }
  function aim(s, row, dist) { const px = sx(T.x, T.y - 1, T.z), py = sy(T.x, T.y - 1, T.z); if (!visible(px, py, 2)) pointer(px, py, row, dist ? far(T, s) : -1, dist ? 1 : .8); }

  // ------------------------------------------------------------ result cards
  const card = { on: false, k: 0, t: 0, dur: 15, bar: -1, sec: -1, bx: 0, by: 0, bw: 0, kind: '', data: null };
  const pick = (d, ...ks) => { for (const k of ks) if (d[k] !== undefined && d[k] !== null) return d[k]; return 0; };
  function facts(kind, d) {
    const st = last && last.stats || {}, u = d.upgrades || last && last.ship && last.ship.up || {}, i = d.index !== undefined ? d.index : last ? last.index : 0, def = LEVELS[Math.max(0, Math.min(6, i | 0))]; d = { ...st, ...d };
    return { no: (i | 0) + 1, name: typeof d.level === 'string' ? d.level : titled(def), time: pick(d, 'time', 't') || last && last.t || 0, cleared: d.cleared !== undefined ? d.cleared : kind === 'victory' ? 7 : i | 0, objectives: pick(d, 'objectives'), air: pick(d, 'air'), ground: pick(d, 'ground') + pick(d, 'naval'), structs: pick(d, 'structs', 'structures'), score: pick(d, 'score') || last && last.score || 0, credits: pick(d, 'salvage', 'credits') || last && last.credits || 0, up: u, best: (d.best || []).slice(0, 3) };
  }
  function drawCard() {
    const win = card.kind === 'victory', f = card.data, p = cardW, two2 = win && !narrow, w = narrow ? OW - 2 * M : win ? 322 : 236, colW = two2 ? 146 : w - 20, head = win ? 'CAMPAIGN COMPLETE' : 'AIRCRAFT LOST', hl = wrap(DISPLAY, head, w - 24);
    const rows = [[win ? 'BATTLEFIELDS CLEARED' : 'BATTLEFIELD REACHED', win ? `${f.cleared}/7` : `${f.no}/7`], ['OBJECTIVES DESTROYED', fmtNum(f.objectives)], ['AIRCRAFT SHOT DOWN', fmtNum(f.air)], ['GROUND UNITS', fmtNum(f.ground)], ['STRUCTURES', fmtNum(f.structs)]]; if (win) rows.push(['SALVAGE RECOVERED', fmtNum(f.credits)]);
    const ups = Object.entries(UPGRADES), upH = narrow ? 5 * 10 + 13 : 9 * 9 + 12, y0 = 11 + hl.length * 14 + 14, statH = rows.length * (win ? 14 : 13), bodyH = !win ? statH : two2 ? Math.max(statH, upH) : statH + upH + 4, bestH = win && f.best.length ? f.best.length * 11 + 7 : 0, h = y0 + 5 + bodyH + bestH + 24 + 22; panel(p, w, h);
    hl.forEach((l, i) => { p.text(DISPLAY, l, 11, 10 + i * 14, win ? two(0xffe2ac, 0xf0a44a) : two(0xf4efe6, 0xe0684a)); }); let y = 11 + hl.length * 14; p.text(SMALL, win ? `TERMINUS HAS FALLEN · ${fmtTime(f.time)}` : `${f.name} · ${fmtTime(f.time)}`, 11, y, COLD); y = y0; rule(p, 10, y - 3, w - 20, 150); y += 4;
    const line = (l, v, x, y, cw, F = BOLD) => { const vx = x + cw - measure(F, v), lx = p.text(SMALL, l, x, y + 1, BONE); for (let a = lx + 5 - (lx + 5) % 3; a < vx - 3; a += 3) p.px(a, y + 7, C(0x434c56)); p.text(F, v, vx, y + (F === SMALL ? 1 : 0), WHITE); };
    rows.forEach(([l, v], i) => line(l, v, 11, y + i * (win ? 14 : 13), colW - 2));
    if (win) { const ux = two2 ? 172 : 11, uy = two2 ? y : y + statH + 2, uw = two2 ? w - ux - 11 : colW - 2; if (two2) p.rect(162, y, 1, bodyH - 3, C(0x434c56)); p.text(SMALL, 'UPGRADES', ux, uy + 1, DIM); ups.forEach(([id, u], i) => { const cols = narrow ? 2 : 1, cw = narrow ? (uw - 8) / 2 : uw, x = Math.round(ux + (i % cols) * (cw + 8)), yy = uy + 12 + Math.floor(i / cols) * (narrow ? 10 : 9), n = f.up[id] | 0, px = Math.round(x + cw - u.max * 5 + 1); p.text(SMALL, narrow ? SHORT[id] : u.name, x, yy, n ? BONE : DIM); for (let k = 0; k < u.max; k++) p.rect(px + k * 5, yy + 1, 4, 5, C(k < n ? 0xf0a44a : 0x2c343c)); }); }
    y += bodyH; if (bestH) { rule(p, 10, y, w - 20, 90); f.best.forEach((b, i) => { const [l, v] = Array.isArray(b) ? b : typeof b === 'string' ? [b, ''] : [b.label, b.value]; p.text(SMALL, fit(SMALL, String(l).toUpperCase(), w - 30 - measure(SMALL, String(v))), 11, y + 5 + i * 11, COLD); p.text(SMALL, String(v).toUpperCase(), w - 11 - measure(SMALL, String(v)), y + 5 + i * 11, AMBER); }); y += bestH; }
    p.rect(3, y + 1, w - 6, 18, C(0x232a31)); p.text(SMALL, 'SCORE', 11, y + 7, BONE); const sc = fmtNum(f.score); p.text(BOLD, sc, w - 11 - measure(BOLD, sc), y + 6, AMBER); y += 24;
    const n = Math.max(0, Math.ceil(card.dur - card.t)); p.text(SMALL, `NEW CAMPAIGN IN ${n}`, 11, y, WHITE); const k = coarse ? 'TAP: START NOW' : 'ANY KEY: NOW'; p.text(SMALL, k, w - 11 - measure(SMALL, k), y, DIM); card.bx = 11; card.bw = w - 22; card.by = y + 11; card.bar = -1; card.sec = n; layout(p);
  }
  const SHORT = { hull: 'HULL', shield: 'SHIELD', cannon: 'CANNONS', missile: 'MISSILES', bomb: 'STRIKE', engine: 'ENGINE', turn: 'THRUST', boost: 'BOOST', flare: 'DECOYS' };
  function updCard(dt) {
    if (!card.on && card.k <= 0) return; card.k = clamp01(card.k + (card.on ? dt / .3 : -dt / .2)); if (card.on) card.t += dt; if (card.k <= 0) { cardW.show(false); return; }
    if (card.on && Math.max(0, Math.ceil(card.dur - card.t)) !== card.sec) drawCard();
    const n = Math.round(card.bw * clamp01(1 - card.t / card.dur)); if (n !== card.bar) { const all = card.bar < 0; card.bar = n; cardW.rect(card.bx, card.by, card.bw, 2, C(0x2c343c)); cardW.rect(card.bx, card.by, n, 2, C(0xf0a44a)); if (all) cardW.flush(); else cardW.flush(card.bx, card.by, card.bw, 2); }
    cardW.show(true); cardW.opacity(card.k); cardW.shift((1 - ease(card.k)) * 8 * S, dpr);
  }

  // ------------------------------------------------------------ sound, menu
  const snd = { on: false, ever: false, hover: false, t: 0 };
  function drawSnd() {
    const hint = !snd.on && !snd.ever && !card.on, ic = snd.on ? ICONS.speaker : ICONS.mute, txt = coarse ? 'TAP FOR SOUND' : 'CLICK FOR SOUND', tw = hint ? measure(SMALL, txt) + 5 : 0;
    sndW.size(tw + 11, 12); if (hint) sndW.text(SMALL, txt, 1, 2, BONE); sndW.icon(ic, tw + 1, 1); sndW.outline(); sndW.flush(); sndW.el.setAttribute('aria-label', snd.on ? 'Mute sound' : 'Enable sound'); layout(sndW);
  }
  function updSnd(dt) { snd.t += dt; sndW.opacity(snd.hover ? 1 : snd.ever ? .5 + .5 * clamp01(1.6 - snd.t) : .85); }
  const stop = e => e.stopPropagation(), EATEN = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'dblclick', 'contextmenu'];
  for (const { el } of [sndW, menuW]) { el.setAttribute('role', 'button'); el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer'; el.style.touchAction = 'manipulation'; for (const n of EATEN) el.addEventListener(n, stop, { passive: true }); }
  menuW.size(11, 12); menuW.icon(ICONS.gear, 1, 1); menuW.outline(); menuW.flush(); menuW.opacity(.6); menuW.show(true); menuW.el.setAttribute('aria-label', 'Pause menu'); menuW.el.title = 'Menu and controls (Esc)';
  menuW.el.addEventListener('click', e => { e.stopPropagation(); if (onMenuClick) onMenuClick(); }); menuW.el.addEventListener('pointerenter', () => menuW.opacity(1)); menuW.el.addEventListener('pointerleave', () => menuW.opacity(.6));
  sndW.el.addEventListener('click', e => { e.stopPropagation(); if (onSoundClick) onSoundClick(); });
  sndW.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') snd.hover = true; }); sndW.el.addEventListener('pointerleave', () => { snd.hover = false; });

  // ------------------------------------------------------------ layout (device pixels)
  function layout(p) {
    if (!p.w) return; const w = p.w * S, h = p.h * S, m = M * S, mid = Math.round((W - w) / 2), low = H - m - LOWH * S; // low = top of the bottom panels
    const beside = p.w <= OW - 2 * (Math.max(statW.w, weapW.w, 90) + M + 5); // fits between them
    if (p === statW) p.place(m, H - m - h, S, dpr); else if (p === weapW) p.place(W - m - w, H - m - h, S, dpr); else if (p === objW) p.place(m, m, S, dpr);
    else if (p === mapW) p.place(W - m - w, m, S, dpr); else if (p === scoreW) p.place(W - m - w, m + (mapN + 2) * S, S, dpr);
    else if (p === bossW) p.place(mid, narrow ? m + (mapN + 34) * S : m, S, dpr);
    else if (p === hintW) p.place(mid, beside ? H - m - h : low - h - 20 * S, S, dpr);
    else if (p === legW) { const a = (M + statW.w + 4) * S, b = W - (M + weapW.w + 4) * S - w, gap = !narrow && a <= b; p.place(gap ? Math.max(a, Math.min(b, mid)) : mid, gap ? H - m - h : low - h - 20 * S, S, dpr); layout(msgW); }
    else if (p === msgW) p.place(mid, Math.round(Math.min(H * .8 - h / 2, (legW.vis && legW.w ? legW.y : hintW.w ? hintW.y : low) - h - 4 * S)), S, dpr);
    else if (p === titleW) p.place(narrow ? mid : Math.max((M + objW.w + 4) * S, Math.min(mid, W - (M + mapN + 4) * S - w)), Math.round(narrow ? m + (mapN + 33) * S : Math.max(m, H * .19 - h / 2)), S, dpr);
    else if (p === cardW) p.place(mid, Math.round(Math.max(m, Math.min(H - m - h, H * .5 - h / 2))), S, dpr);
    else { const pad = 8, x = p === menuW ? W - m - w : W - m - (menuW.w + 6) * S - w; p.el.style.padding = pad + 'px'; p.place(Math.round(x - pad * dpr + S), Math.round(low - h - 3 * S - pad * dpr), S, dpr); }
  }
  function resize() {
    const cw = window.innerWidth || 1, ch = window.innerHeight || 1, r = window.devicePixelRatio || 1, nw = Math.round(cw * r), nh = Math.round(ch * r); if (nw === W && nh === H && r === dpr) return;
    W = nw; H = nh; dpr = r; S = Math.max(1, Math.min(Math.round(Math.max(1.5, ch / 360) * r), Math.floor(cw / 187 * r), Math.floor(ch / 215 * r))); OW = Math.ceil(W / S); OH = Math.ceil(H / S); narrow = OW < 330; M = narrow ? 4 : 7; BAR.w = narrow ? 49 : 60; mapN = narrow ? 80 : OH < 300 ? 88 : 104;
    world.width = OW; world.height = OH; world.style.width = OW * S / dpr + 'px'; world.style.height = OH * S / dpr + 'px'; blank = true;
    stat.dirty = weap.dirty = obj.dirty = score.dirty = boss.dirty = true; mapT = 0; if (title.t >= 0) drawTitle(); if (card.on) drawCard(); if (legW.vis) drawLegend(); clearMsg();
    for (const p of [statW, weapW, objW, mapW, scoreW, bossW, titleW, hintW, legW, cardW, menuW, sndW]) layout(p);
    if (last) api.update(0, last, null); // also while the game stands still
  }
  let shown = null; resize(); layout(menuW); drawSnd(); drawHint(); sndW.show(true); updSnd(0); window.addEventListener('resize', resize);

  const PICK = { repair: ['HULL REPAIRED', 1], missiles: ['MISSILES REPLENISHED', 1], module: ['UPGRADE MODULE RECOVERED', 1], credits: ['SALVAGE RECOVERED', 0] }, DRY = { missile: 0, missiles: 0, bomb: 1, bombs: 1, flare: 2, flares: 2 };
  const api = {
    update(dt, sim, R) {
      dt = Math.min(.1, Math.max(0, dt || 0)); time += dt; if (!sim) return; last = sim; const s = sim.ship, on = !!s && !card.on && sim.phase !== 'victory';
      let fresh = false; if (s && sim.L && sim.L !== shown && !card.on) { shown = sim.L; focusI = -1; scanT = 0; obj.dirty = true; fresh = true; }
      for (let i = 0; i < 5; i++) PANELS[i].show(on);
      if (on) { updMap(dt, sim); updStat(dt, s); updWeap(dt, s, sim.mode); updObj(dt, sim); updScore(dt, sim); }
      if (fresh) startTitle(sim); updTitle(dt); findHeavy(dt, sim); updBoss(dt, sim); updMsg(dt); updHints(dt, sim); updCard(dt); updSnd(dt); updWorld(sim, R);
    },
    onEvent(ev, sim) {
      if (!ev) return; switch (ev.type) {
        case 'objective': { const o = ev.o || {}, l = Array.isArray(o.effect) ? o.effect : [o.effect && o.effect.kind || o.effect], k = l.find(q => EFFECT[q]), fx = EFFECT[k]; msg.fx = l; msg.fxT = time; obj.dirty = true; scanT = 0; say(`${o.short || o.label || 'OBJECTIVE'} ${/^(DESTROY|DISABLE|SINK|DEFEAT)/.test(o.short || o.label || '') ? 'DONE' : 'DOWN'}`, WHITE, 2, fx ? fx[1] : ''); break; }
        case 'effect': if (EFFECT[ev.kind] && !(msg.fx.includes(ev.kind) && time - msg.fxT < 3)) say(EFFECT[ev.kind][0], AMBER, 1); break;
        case 'upgrade': { const u = UPGRADES[ev.id]; if (u) say(`${u.name}${ev.level > 1 ? ' MK ' + ev.level : ''} INSTALLED`, AMBER, 1); break; }
        case 'pickup': if (PICK[ev.kind]) say(PICK[ev.kind][0], GOOD, PICK[ev.kind][1]); break;
        case 'resupply': say('RESUPPLIED', GOOD, 1); break;
        case 'shieldDown': say('SHIELD DOWN', RED, 1); break;
        case 'dry': if (DRY[ev.what] !== undefined) dry[DRY[ev.what]] = 1; break;
        case 'reinforce': say('AIRBORNE THREAT DETECTED', RED, 1); break;
        case 'bossIn': say('HEAVY CONTACT', RED, 2, ev.e ? ev.e.name || BOSS[ev.e.kind] || '' : ''); break;
        case 'bossPhase': bossG.n = ev.n || bossG.n; boss.dirty = true; say('ARMOUR BREACHED', AMBER, 1); break;
        case 'bossDown': say(`${ev.e && (ev.e.name || BOSS[ev.e.kind]) || 'HEAVY UNIT'} DESTROYED`, WHITE, 2); break;
        case 'extractOpen': obj.dirty = true; say('EXTRACTION AVAILABLE', COLD, 1); break;
        case 'extracted': say('BATTLEFIELD CLEARED', WHITE, 2); break;
        case 'takeover': if (keys && ev.by !== 'touch' && ev.by !== 'pad') { drawLegend(); leg.t = LEGEND_T; } else say('YOU HAVE CONTROL', WHITE, 1); break;
        case 'handback': say('AUTOPILOT ENGAGED', COLD, 1); break;
        case 'levelStart': case 'dead': case 'victory': clearMsg(); break;
        case 'newRun': clearMsg(); api.hideCard(); creditsWas = -1; G[0].v = G[1].v = -1; break;
      }
    },
    showCard(kind, data, seconds) { clearMsg(); title.t = -1; titleW.show(false); card.on = true; card.k = 0; card.t = 0; card.dur = Math.max(.1, seconds || 15); card.kind = kind; card.data = facts(kind, data || {}); drawCard(); drawSnd(); },
    hideCard() { if (card.on) { card.on = false; drawSnd(); } },
    setSound(on) { on = !!on; if (on === snd.on && (on || !snd.ever)) return; snd.on = on; if (on) snd.ever = true; snd.t = 0; drawSnd(); },
    resize,
    dispose() { window.removeEventListener('resize', resize); root.remove(); },
  };
  return api;
}
