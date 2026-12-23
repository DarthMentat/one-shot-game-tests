// Pure data + math helpers (no three.js) so the simulation can run in node.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export class RNG {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); } // inclusive
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}

export const STOREY = 3.3; // world units per building storey (a person is 2.7 tall, the cat about 1)
export const SLOPE = Math.tan(40 * Math.PI / 180); // a wall of height h hides h / SLOPE of ground behind it
export const CAT = { r: .28, stand: .92, low: .5, step: .32, walk: 1.7, trot: 3.3, run: 5.7 };
/** what the cat can do with its climbing ability at level n */
export const agility = n => ({ up: 2 + n * .12, climb: 2.65 + n * .2, range: 3 + n * .22 });

// The six districts, waterfront to mansion. brick/brick2/stone/wood/metal/ground/paving/trim = base albedos; accent = faded paint; lamp = warm light;
// cold = cold accent light; amb = [skyHex, groundHex, intensity]; moon = moonlight; wet 0..1; wear 0..1; storeys = [min,max] where nothing behind limits the height.
// bands = the strips of city crossed one after another; lots = what stands between them; exits = ways on to the next district.
export const LEVELS = [
  { name: 'WATERFRONT DOCKS', theme: 'docks', brick: 0x6e4a3c, brick2: 0x5c4a42, stone: 0x6d7072, wood: 0x6e5a45, metal: 0x4c565c, ground: 0x5a5e62, paving: 0x6c6a64, trim: 0x7d7768, accent: 0x7c3b2c, accent2: 0x34535c, lamp: 0xffb063, cold: 0x7fb0e0, amb: [0x7690bc, 0x26282e, .8], moon: .62, wet: .9, wear: .85, storeys: [2, 4], bands: ['pier', 'street', 'yard'], lots: { warehouse: 4, shop: 1 }, exits: ['wall', 'gap'] },
  { name: 'WAREHOUSE DISTRICT', theme: 'industrial', brick: 0x744636, brick2: 0x5e4238, stone: 0x68665f, wood: 0x66523f, metal: 0x54504a, ground: 0x55565a, paving: 0x625f59, trim: 0x6e6656, accent: 0x8a5a24, accent2: 0x3f4f4c, lamp: 0xffa75a, cold: 0x7cb4c8, amb: [0x758ab0, 0x2a2622, .76], moon: .5, wet: .6, wear: .9, storeys: [3, 5], bands: ['yard', 'street', 'yard', 'street'], lots: { factory: 3, warehouse: 3 }, exits: ['cart', 'wall', 'gate'] },
  { name: 'TENEMENT DISTRICT', theme: 'tenement', brick: 0x80493a, brick2: 0x6c5040, stone: 0x746c62, wood: 0x70583f, metal: 0x3f454a, ground: 0x565559, paving: 0x6a665f, trim: 0x857a68, accent: 0x4c6650, accent2: 0x7a4436, lamp: 0xffb369, cold: 0x9ab8ec, amb: [0x6f88b4, 0x25242b, .74], moon: .52, wet: .6, wear: .8, storeys: [4, 6], bands: ['court', 'street', 'court', 'crossing'], lots: { tenement: 1 }, exits: ['gap', 'gate', 'wall'] },
  { name: 'MARKET DISTRICT', theme: 'market', brick: 0x7c5040, brick2: 0x75665a, stone: 0x7a766c, wood: 0x6b4f38, metal: 0x46504e, ground: 0x59585a, paving: 0x706c66, trim: 0x94866c, accent: 0x7e3a30, accent2: 0x34594e, lamp: 0xffbb73, cold: 0x86b2dc, amb: [0x6c84b2, 0x24242a, .74], moon: .46, wet: .65, wear: .5, storeys: [3, 5], bands: ['market', 'street', 'market', 'street'], lots: { shop: 1 }, exits: ['cart', 'gate', 'gap'] },
  { name: 'TOWNHOUSE DISTRICT', theme: 'townhouse', brick: 0x6e4637, brick2: 0x6b4c3e, stone: 0x807464, wood: 0x5a4434, metal: 0x2f3539, ground: 0x565a5e, paving: 0x77736c, trim: 0x8e7e68, accent: 0x3c5648, accent2: 0x5c3438, lamp: 0xffba71, cold: 0xa0bcf0, amb: [0x6a84b8, 0x20232a, .74], moon: .56, wet: .45, wear: .25, storeys: [3, 4], bands: ['street', 'garden', 'street', 'court'], lots: { brownstone: 1 }, exits: ['gate', 'wall', 'gap'] },
  { name: 'MANSION DISTRICT', theme: 'mansion', brick: 0x7a5a4a, brick2: 0x86725e, stone: 0x9a9486, wood: 0x554231, metal: 0x2b3134, ground: 0x5c5f62, paving: 0x84807a, trim: 0xa89e8a, accent: 0x32493e, accent2: 0x5c3236, lamp: 0xffbe78, cold: 0xa8c4f4, amb: [0x6882ba, 0x1f232b, .76], moon: .62, wet: .35, wear: .1, storeys: [3, 4], bands: ['street', 'estate', 'stable'], lots: { mansion: 1 }, exits: ['home'] },
];

// ------------------------------------------------------------------------------------------------------------------
// Prop catalogue. w = size along local x, d = along local z, h = overall height. Local +z is the FRONT. Everything is solid exactly where its boxes are.
// boxes: [x, z, w, d, y0, y1, flags] in local space (x,z = box centre). flags: c = the cat can climb its side, n = nobody can stand on it. Default: the top can be stood on.
const B = (w, d, h, f = '') => ({ w, d, h, boxes: [[0, 0, w, d, 0, h, f]] });
const WHEELS = (w, l, r) => [[-w, l, .22, r, 0, r, 'n'], [w, l, .22, r, 0, r, 'n'], [-w, -l, .22, r, 0, r, 'n'], [w, -l, .22, r, 0, r, 'n']];
export const PROPS = {
  crate: B(1.2, 1.2, .95),
  crates: { w: 2.4, d: 1.3, h: 1.9, boxes: [[0, 0, 2.4, 1.3, 0, .95], [-.6, 0, 1.2, 1.2, .95, 1.9, 'c']] },   // two below, one on top at local -x
  barrel: B(.84, .84, 1.1),
  barrels: { w: 1.8, d: 1.7, h: 1.1, boxes: [[-.46, -.42, .84, .84, 0, 1.1], [.46, -.42, .84, .84, 0, 1.1], [0, .42, .84, .84, 0, 1.1]] },
  sacks: B(1.6, 1.1, .7),
  baskets: B(1.3, .9, .5),                                   // fish / vegetable baskets
  rope: B(1.1, 1.1, .42),                                    // big coil
  bollard: B(.5, .5, .8),
  anchor: B(1.7, .7, 1.2, 'n'),
  brazier: B(.8, .8, 1, 'n'),                                // open coal fire in an iron basket
  handcart: { w: 1.3, d: 2.5, h: 1.25, boxes: [[0, 0, 1.3, 1.9, .72, 1.12], [-.55, .1, .18, 1, 0, .72, 'n'], [.55, .1, .18, 1, 0, .72, 'n']] },
  wagon: { w: 2.4, d: 4.8, h: 2.1, boxes: [[0, 0, 2.1, 4.8, .7, 1.2], [0, -.9, 1.9, 2.4, 1.2, 1.95, 'c'], ...WHEELS(1.08, 1.6, 1.15)] }, // parked freight wagon, no horses; low passage beneath
  carriage: { w: 2.2, d: 3.6, h: 3, boxes: [[0, -.2, 1.7, 2.6, .72, 2.9, 'n'], [0, 1.4, 1.5, .8, .72, 1.8, 'n'], ...WHEELS(.98, 1.25, 1.1)] }, // parked closed carriage
  stall: { w: 3.2, d: 1.8, h: 3, boxes: [[0, .1, 3, 1.1, 0, 1.15], [0, .1, 3.2, 1.8, 2.72, 2.92, 'n'], [-1.5, -.7, .14, .14, 0, 2.72, 'n'], [1.5, -.7, .14, .14, 0, 2.72, 'n']] }, // counter + awning; the seller stands behind it (-z)
  pushcart: { w: 1.4, d: 2.2, h: 1.4, boxes: [[0, 0, 1.4, 2, .7, 1.15], ...WHEELS(.62, .65, .6)] },
  coal: B(2.4, 2.1, 1.1),
  machine: B(2.6, 1.8, 2.3, 'n'),                            // iron: flywheel, press, winch or boiler by variant
  crane: { w: 1.8, d: 1.8, h: 6, boxes: [[0, 0, 1.6, 1.6, 0, 1, ''], [0, 0, .5, .5, 1, 6, 'n']] },   // wooden derrick
  trough: B(2.3, .9, .8, 'n'),
  hay: B(1.8, 1.2, .95),
  bench: { w: 2, d: .8, h: 1.1, boxes: [[0, .05, 2, .7, .5, .62], [0, -.34, 2, .1, .62, 1.1, 'n']] },
  stoop: { w: 2.4, d: 2.4, h: 1.3, boxes: [[0, -.75, 2.4, .9, 0, 1.25], [0, 0, 2, .6, 0, .94], [0, .45, 2, .4, 0, .64], [0, .85, 2, .4, 0, .32]] }, // brownstone steps, landing at the back (door behind it)
  hatch: B(1.6, 1.3, .3),                                    // cellar doors
  hedge: B(2.6, .9, 1.15),
  urn: B(.8, .8, 1.25, 'n'),
  tree: B(.5, .5, 6, 'n'),
  fountain: { w: 3, d: 3, h: 2.4, boxes: [[0, 0, 3, 3, 0, .62], [0, 0, .9, .9, .62, 2.4, 'n']] },
  statue: { w: 1.4, d: 1.4, h: 3.4, boxes: [[0, 0, 1.4, 1.4, 0, 1.15, ''], [0, 0, .7, .7, 1.15, 3.4, 'n']] },
  shed: B(3, 2.3, 2.3, 'c'),
  privy: B(1.4, 1.4, 2.5, 'c'),
  doghouse: B(1.4, 1.6, 1.3),
  washtub: B(1, 1, .6),
  ashcan: B(.7, .7, .95),
  lamppost: B(.34, .34, 4.2, 'n'),                           // gas street lamp
  pole: B(.3, .3, 6, 'n'),                                   // telegraph pole
  post: B(.24, .24, 2.6, 'n'),                               // laundry post
  hydrant: B(.4, .4, .85, 'n'),
  elpillar: B(.7, .7, 6.5, 'n'),                             // riveted iron column of the elevated railway
  beamrun: { w: 7.6, d: 1.3, h: 1.9, boxes: [[-3.2, 0, 1.2, 1.2, 0, .95], [-1.95, 0, 1.25, 1.25, 0, 1.9, 'c'], [.65, 0, 3.95, .4, 1.7, 1.9], [3.2, 0, 1.2, 1.25, 0, 1.9, 'c']] }, // step crate, stack, narrow beam, stack
  newsstand: B(1.9, 1.3, 2.3, 'c'),
  pram: B(.7, 1.2, 1, 'n'),
  curio: B(.6, .6, .5, 'n'),                                 // something to investigate (variant = index in CURIOS)
  bed: B(1, 1, .16),                                         // sheltered resting place: basket, blanket box, straw
  dray: B(2.5, 5, 2.4, 'n'),                                 // heavily loaded low wagon blocking the way out until its driver leaves
  stove: B(1.7, 1.1, 1.5, 'n'), dresser: B(2.2, .8, 2.6, 'n'), table: { w: 2.4, d: 1.4, h: 1.25, boxes: [[0, 0, 2.4, 1.4, 1.1, 1.25], [-1.05, -.55, .14, .14, 0, 1.1, 'n'], [1.05, -.55, .14, .14, 0, 1.1, 'n'], [-1.05, .55, .14, .14, 0, 1.1, 'n'], [1.05, .55, .14, .14, 0, 1.1, 'n']] },
  // barriers: sized by the generator (p.w, p.d, p.h, p.hole)
  fence: { w: 3, d: .34, h: 2.2, sized: true }, wall: { w: 3, d: .5, h: 1.9, sized: true }, railing: { w: 3, d: .16, h: 1.35, sized: true }, plank: { w: .46, d: 4, h: .06, sized: true }, ledge: { w: .5, d: 5, h: 1.5, sized: true }, cargo: { w: 3, d: 4, h: 3, sized: true }, gate: { w: 3, d: .24, h: 2.7, sized: true },
};

export const ROUTE_TEXT = { gap: 'A GAP IN THE FENCE', wall: 'A WAY OVER THE WALL', gate: 'THE GATE IS OPEN', cart: 'THE CART HAS MOVED', wagon: 'A WAY UNDER THE WAGON', fence: 'A WAY OVER THE FENCE', plank: 'A PLANK ACROSS THE WATER', ledge: 'A NARROW LEDGE', open: 'A NEW ALLEY', cat: 'A NEW ALLEY', home: 'HOME' };
export const ABILITIES = { stamina: 'MORE STAMINA', leap: 'HIGHER JUMPS', nerve: 'STEADIER NERVES', scent: 'KEENER NOSE' };
export const CURIOS = ['trunk', 'birdcage', 'yarn', 'hatbox', 'musicbox', 'toyboat', 'lobsterpot', 'mirror', 'gramophone', 'mousehole', 'teapot', 'violin'];
// moving horse-drawn vehicles. len = nose of the horse to tail board, horse = length of the horse part in front, w = overall width
export const VEHICLES = { hansom: { len: 5.5, horse: 2.5, w: 1.9, h: 3.2 }, brougham: { len: 6, horse: 2.5, w: 2, h: 3 }, cart: { len: 5, horse: 2.4, w: 1.9, h: 2.2 }, wagon: { len: 7, horse: 2.5, w: 2.2, h: 2.6 }, dray: { len: 7.4, horse: 2.6, w: 2.3, h: 2.6 }, horsecar: { len: 8.4, horse: 2.6, w: 2.2, h: 3.5 } };
