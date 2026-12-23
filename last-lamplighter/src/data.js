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

export const STOREY = 3.3; // world units per building storey (a person is 2.7 tall)
export const SLOPE = Math.tan(40 * Math.PI / 180); // a wall of height h hides h / SLOPE of ground behind it
export const MAN = { r: .38, h: 2.7, walk: 2.9, run: 5.6, dodge: 8.5, reach: 1.5 };
export const SAFE = .24; // illumination at which residents dare to walk and the creatures keep away

// The seven districts, harbour to observatory. brick/brick2/stone/wood/metal/ground/paving/trim/accent = base albedos; lamp = warm light; cold = cold accent;
// amb = [skyHex, groundHex, intensity]; moon = moonlight; wet, wear 0..1; storeys = [min,max] where nothing behind limits the height. bands = strips of city crossed one after another, start to finish.
export const LEVELS = [
  { name: 'BLACKWATER DOCKS', theme: 'docks', brick: 0x64463c, brick2: 0x55463f, stone: 0x676b6e, wood: 0x6a5744, metal: 0x4a555c, ground: 0x565b60, paving: 0x66655f, trim: 0x766f60, accent: 0x6e382c, accent2: 0x32505a, lamp: 0xffae5e, cold: 0x7fb0e0, amb: [0x6f8bb8, 0x22252e, .7], moon: .55, wet: .9, wear: .9, storeys: [2, 4], bands: ['pier', 'yard', 'pier'], lots: { warehouse: 4, shop: 1 } },
  { name: 'THE FOUNDRY', theme: 'foundry', brick: 0x6c4034, brick2: 0x583d35, stone: 0x625f5a, wood: 0x604d3c, metal: 0x524c46, ground: 0x505155, paving: 0x5d5a55, trim: 0x68604f, accent: 0x80521f, accent2: 0x3c4a47, lamp: 0xffa353, cold: 0x7cb4c8, amb: [0x6e84ac, 0x282421, .66], moon: .44, wet: .55, wear: .95, storeys: [3, 5], bands: ['yard', 'street', 'works'], lots: { factory: 3, warehouse: 1 } },
  { name: 'THE OLD TOWN', theme: 'oldtown', brick: 0x6b5a4b, brick2: 0x5c5148, stone: 0x74706a, wood: 0x4d3c2e, metal: 0x3d4347, ground: 0x55565a, paving: 0x686660, trim: 0x8a8172, accent: 0x5a3a36, accent2: 0x3e4c44, lamp: 0xffb166, cold: 0x9ab8ec, amb: [0x6880ae, 0x21222b, .64], moon: .48, wet: .6, wear: .85, storeys: [2, 4], bands: ['court', 'lane', 'square'], lots: { medieval: 5, chapel: 1 } },
  { name: 'THE MARKET QUARTER', theme: 'market', brick: 0x74503f, brick2: 0x6e6054, stone: 0x77736a, wood: 0x664c36, metal: 0x3f4c49, ground: 0x545559, paving: 0x6b6862, trim: 0x8c7f68, accent: 0x74382f, accent2: 0x33564c, lamp: 0xffb870, cold: 0x86b2dc, amb: [0x6a82b0, 0x232329, .66], moon: .42, wet: .6, wear: .55, storeys: [3, 4], bands: ['street', 'arcade', 'market'], lots: { shop: 1 } },
  { name: 'THE ROYAL GARDENS', theme: 'gardens', brick: 0x6a5548, brick2: 0x655a4e, stone: 0x86827a, wood: 0x55483a, metal: 0x34403c, ground: 0x4c5146, paving: 0x78746a, trim: 0x948c7c, accent: 0x3c5648, accent2: 0x4c5a48, lamp: 0xffb76c, cold: 0xa0bcf0, amb: [0x6882b4, 0x1f252a, .68], moon: .6, wet: .5, wear: .5, storeys: [2, 3], bands: ['garden', 'pond', 'garden'], lots: { glasshouse: 2, townhouse: 2 } },
  { name: 'THE GRAND RAILWAY', theme: 'railway', brick: 0x70463a, brick2: 0x66544a, stone: 0x807868, wood: 0x5a4636, metal: 0x3a4348, ground: 0x4e4d4e, paving: 0x726d65, trim: 0x928772, accent: 0x5c2e2c, accent2: 0x2f4a40, lamp: 0xffb468, cold: 0x8cb4e4, amb: [0x677fae, 0x22232a, .64], moon: .46, wet: .4, wear: .5, storeys: [3, 5], bands: ['street', 'railyard', 'station'], lots: { station: 3, warehouse: 1 } },
  { name: 'THE OBSERVATORY', theme: 'observatory', brick: 0x6e625a, brick2: 0x77706a, stone: 0x8c8c8e, wood: 0x4c3e34, metal: 0x4a4c50, ground: 0x5c6068, paving: 0x7c7e82, trim: 0xa09a8c, accent: 0x2e4256, accent2: 0x8a6a36, lamp: 0xffb970, cold: 0x7ca8ff, amb: [0x6680b2, 0x1e222c, .6], moon: .42, wet: .3, wear: .3, storeys: [2, 4], bands: ['terrace', 'terrace', 'summit'], lots: { civic: 1 } },
];

// ------------------------------------------------------------------------------------------------------------------
// Prop catalogue. w = size along local x, d = along local z, h = overall height. Local +z is the FRONT (the lamplighter stands there). Everything is solid exactly where its boxes are.
// boxes: [x, z, w, d, y0, y1] in local space. Boxes that start above 2.4 can be walked under. opaque: blocks light.
const B = (w, d, h, o = {}) => ({ w, d, h, boxes: [[0, 0, w, d, 0, h]], ...o }), WHEELS = (w, l, r) => [[-w, l, .22, r, 0, r], [w, l, .22, r, 0, r], [-w, -l, .22, r, 0, r], [w, -l, .22, r, 0, r]];
export const PROPS = {
  // lamp fixtures (extinguished until lit)
  gaspost: B(.36, .36, 4.5), oilpost: B(.4, .4, 3.7), industrial: B(.5, .5, 5), gardenlamp: B(.5, .5, 4.4), arclamp: B(.4, .4, 5.6), fire: B(.9, .9, 1.1), swivel: B(1.1, 1.1, 2.6),
  // working things
  pipebreak: B(1.7, .5, .55), valve: B(.9, .7, 1.5), lever: B(.8, .7, 1.6), winch: B(1.9, 1.3, 1.9), boiler: B(3, 2.4, 3.6, { opaque: 1 }), engine: B(7.2, 3.6, 4.4), dynamo: B(2.9, 1.9, 2.2), pump: B(3.4, 2.2, 3.2), switchboard: B(2.2, .7, 2.7), signal: B(.7, .7, 6),
  beacon: B(2.8, 2.8, 8.5, { opaque: 1 }), clockwork: B(3.2, 1.6, 2.6), telescope: B(3.2, 3.2, 4.6), orrery: B(3.6, 3.6, 3.4), heliostat: B(2.2, 2.2, 3.6), apparatus: B(4.6, 4.6, 5.5),
  supply: B(1.3, 1, .95), oildrum: B(1.3, 1, 1.7), shelter: { w: 2.8, d: 1.6, h: 2.9, boxes: [[0, -.35, 2.6, .7, 0, .62], [0, -.72, 2.8, .16, 0, 2.7], [-1.32, 0, .14, 1.6, 0, 2.7], [1.32, 0, .14, 1.6, 0, 2.7], [0, 0, 2.8, 1.6, 2.6, 2.9]] },
  workbench: B(2.8, 1, 1.3), stove: B(1.3, 1.1, 1.7), toolrack: B(2.2, .6, 2.6),
  // clutter
  crate: B(1.2, 1.2, .95), crates: { w: 2.4, d: 1.3, h: 1.9, boxes: [[0, 0, 2.4, 1.3, 0, .95], [-.6, 0, 1.2, 1.2, .95, 1.9]] }, barrel: B(.84, .84, 1.1), barrels: { w: 1.8, d: 1.7, h: 1.1, boxes: [[-.46, -.42, .84, .84, 0, 1.1], [.46, -.42, .84, .84, 0, 1.1], [0, .42, .84, .84, 0, 1.1]] },
  sacks: B(1.6, 1.1, .7), baskets: B(1.3, .9, .5), rope: B(1.1, 1.1, .42), bollard: B(.5, .5, .8), anchor: B(1.7, .7, 1.2), nets: B(1.8, 1.2, .8),
  handcart: { w: 1.3, d: 2.5, h: 1.25, boxes: [[0, 0, 1.3, 1.9, 0, 1.12]] }, wagon: { w: 2.4, d: 4.8, h: 2.1, boxes: [[0, 0, 2.1, 4.8, 0, 1.95]] }, carriage: { w: 2.2, d: 3.6, h: 3, boxes: [[0, 0, 1.9, 3.6, 0, 2.9]] },
  stall: { w: 3.2, d: 1.8, h: 3, boxes: [[0, .1, 3, 1.1, 0, 1.15], [0, .1, 3.2, 1.8, 2.72, 2.92], [-1.5, -.7, .14, .14, 0, 2.72], [1.5, -.7, .14, .14, 0, 2.72]] }, pushcart: { w: 1.4, d: 2.2, h: 1.4, boxes: [[0, 0, 1.4, 2, 0, 1.15]] },
  coal: B(2.4, 2.1, 1.1), crane: { w: 1.8, d: 1.8, h: 6, boxes: [[0, 0, 1.6, 1.6, 0, 1], [0, 0, .5, .5, 1, 6]] }, hammer: { w: 2.4, d: 2, h: 3.6, boxes: [[0, -.5, 2.2, .9, 0, 3.6], [0, .35, 1.3, .9, 0, .9]] }, ingots: B(1.6, 1, .8), machine: B(2.6, 1.8, 2.3),
  bench: B(2, .8, 1.1), well: B(1.9, 1.9, 2.8), tomb: B(1.1, 1.9, 1.1), headstones: B(1.8, .6, 1.2), rubble: B(1.9, 1.5, .8), hedge: B(2.8, .9, 1.35), urn: B(.8, .8, 1.25), planter: B(1.7, .9, .9), tree: B(.55, .55, 6), statue: B(1.4, 1.4, 3.4), fountain: B(5, 5, 3.4), pavilion: { w: 4, d: 4, h: 4.2, boxes: [[-1.8, -1.8, .3, .3, 0, 3], [1.8, -1.8, .3, .3, 0, 3], [-1.8, 1.8, .3, .3, 0, 3], [1.8, 1.8, .3, .3, 0, 3]] },
  luggage: B(1.5, .9, 1), trolley: B(1.3, 2.3, 1), mailbags: B(1.4, 1, .7), kiosk: B(2.2, 1.8, 2.9), boxcar: B(2.6, 7, 3.4, { opaque: 1 }), buffer: B(2.4, .9, 1.3), pillar: B(.6, .6, 6.5), column: B(1, 1, 6), globe: B(1.3, 1.3, 1.9), bookpile: B(1, .8, .7), ashcan: B(.7, .7, .95), newsstand: B(1.9, 1.3, 2.3),
  // barriers: sized by the generator (p.w, p.d, p.h)
  gate: { w: 3, d: .3, h: 3, sized: true }, rail: { w: 3, d: .14, h: 1.1, sized: true },
};
/** What the lamplighter does at each kind of thing: act = animation, dur = seconds, name = for the goal and the message line */
export const WORK = {
  lamp: { act: 'light', dur: 1.7 }, pipe: { act: 'kneel', dur: 1.9 }, valve: { act: 'valve', dur: 1.5 }, lever: { act: 'lever', dur: 1.1 }, machine: { act: 'spanner', dur: 2 }, boiler: { act: 'spanner', dur: 2 }, part: { act: 'pick', dur: .5 },
  supply: { act: 'open', dur: .8 }, can: { act: 'pick', dur: .45 }, oil: { act: 'refill', dur: 1.5 }, resident: { act: 'help', dur: 1.5 }, rest: { act: 'rest', dur: 2.6 }, bench: { act: 'bench', dur: 1.7 }, gate: { act: 'push', dur: 1.1 },
};
export const UPGRADES = { lantern: 'BRIGHTER LANTERN', tank: 'LARGER RESERVOIR', pole: 'BETTER LIGHTING POLE', tools: 'FINER TOOLS', coat: 'REINFORCED COAT', boots: 'STURDY BOOTS' };
export const upCost = lvl => 3 + lvl * 2;
export const LAMPS = { gas: { power: 1, range: 13, y: 3.95, I: 30 }, oil: { power: .92, range: 12, y: 3.05, I: 26 }, industrial: { power: 1, range: 13.5, y: 4.3, I: 32 }, garden: { power: .95, range: 12.5, y: 3.8, I: 28 }, arc: { power: 1.05, range: 14, y: 5.1, I: 34 }, fire: { power: .85, range: 11, y: 1.35, I: 25 }, swivel: { power: .8, range: 9, y: 2.2, I: 16 }, beacon: { power: 1.3, range: 17, y: 7.2, I: 60 }, clock: { power: 1.1, range: 15, y: 7.5, I: 46 } };
// moving vehicles. len = nose of the horse to tail board, horse = length of the horse part in front, w = overall width
export const VEHICLES = { hansom: { len: 5.5, horse: 2.5, w: 1.9, h: 3.2 }, brougham: { len: 6, horse: 2.5, w: 2, h: 3 }, cart: { len: 5, horse: 2.4, w: 1.9, h: 2.2 }, wagon: { len: 7, horse: 2.5, w: 2.2, h: 2.6 } };
