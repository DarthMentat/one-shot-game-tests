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

export const STOREY = 1; // world units per building storey: the city is a miniature, 1 unit is about 3.6 real metres
export const SLOPE = Math.tan(40 * Math.PI / 180); // a wall of height h hides h / SLOPE of ground behind it

// The six districts. concrete/brick/metal/asphalt/paving = base albedos; accent = faded paint; lamp = warm light; cold = cold accent light;
// amb = [skyHex, groundHex, intensity] cold ambient; moon = moonlight intensity; damage 0..1; wet 0..1 (puddles);
// lots = what fills the space between streets; storeys = [min,max] where nothing behind limits the height.
export const LEVELS = [
  { name: 'INDUSTRIAL DOCKS', theme: 'docks', concrete: 0x68707a, brick: 0x6b5348, metal: 0x566470, asphalt: 0x3e434a, paving: 0x666b70, accent: 0xa8552a, accent2: 0x3f6474, lamp: 0xff9a42, cold: 0x7fb4e8, amb: [0x7a94bb, 0x232730, .78], moon: .62, damage: .55, wet: .8, storeys: [2, 4], lots: { warehouse: 4, stack: 4 } },
  { name: 'INDUSTRIAL DISTRICT', theme: 'industrial', concrete: 0x6a6964, brick: 0x744f3e, metal: 0x66594c, asphalt: 0x3c3d3f, paving: 0x625f5a, accent: 0xb07c22, accent2: 0x7a3a24, lamp: 0xff8c38, cold: 0x76c0c8, amb: [0x7a8daa, 0x28241f, .74], moon: .52, damage: .65, wet: .5, storeys: [2, 5], lots: { factory: 5, tanks: 2, warehouse: 2 } },
  { name: 'RESIDENTIAL DISTRICT', theme: 'residential', concrete: 0x77736c, brick: 0x7a5546, metal: 0x5e6468, asphalt: 0x3b3e43, paving: 0x6b6862, accent: 0x5f7458, accent2: 0x84523a, lamp: 0xffa552, cold: 0x9cbcf0, amb: [0x748cb4, 0x23242b, .7], moon: .5, damage: .7, wet: .55, storeys: [3, 6], lots: { apartment: 1 } },
  { name: 'COMMERCIAL DISTRICT', theme: 'commercial', concrete: 0x727880, brick: 0x6a5a56, metal: 0x5c6872, asphalt: 0x393d44, paving: 0x70737a, accent: 0x9a3e36, accent2: 0x2f7280, lamp: 0xffa04c, cold: 0x6cc8e6, amb: [0x6b84b2, 0x1f222b, .68], moon: .46, damage: .75, wet: .65, storeys: [3, 7], lots: { shop: 4, office: 3 } },
  { name: 'CENTRAL BUSINESS DISTRICT', theme: 'cbd', concrete: 0x646c78, brick: 0x5c5a60, metal: 0x4e5b6a, asphalt: 0x343941, paving: 0x646a74, accent: 0x9c6a2c, accent2: 0x4a5c86, lamp: 0xff9440, cold: 0x6aa0ff, amb: [0x6580b4, 0x1b1f29, .66], moon: .44, damage: .85, wet: .6, storeys: [5, 10], lots: { tower: 4, office: 2 } },
  { name: 'EVACUATION DISTRICT', theme: 'military', concrete: 0x5c6468, brick: 0x55524c, metal: 0x4c564e, asphalt: 0x32363b, paving: 0x595e61, accent: 0x8a7a3a, accent2: 0x7a2c22, lamp: 0xff8436, cold: 0x88b0e8, amb: [0x5f7caf, 0x191d26, .64], moon: .42, damage: .8, wet: .4, storeys: [2, 4], lots: { bunker: 4, hangar: 2 } },
];

// Prop catalogue. w = size along local x, d = along local z, h = height; shape 'box' | 'circle'. Local +z is the FRONT. wall: placed with its BACK against a building.
// Everything here is solid for walking AND for weapon fire (all are at least .7 tall), so all of it works as cover.
export const PROPS = {
  container: { w: 3.0, d: 1.2, h: 1.25, shape: 'box' },        // freight container; variant 0 closed, 1 torn open
  containers: { w: 3.0, d: 1.3, h: 2.5, shape: 'box' },        // two stacked, the upper one shifted
  crates: { w: 1.3, d: 1.2, h: 1.0, shape: 'box' },
  drums: { w: 1.1, d: 1.1, h: .75, shape: 'circle' },          // EXPLOSIVE fuel drums: disappear when they blow up (p.gone)
  car: { w: 1.0, d: 2.0, h: .75, shape: 'box' },               // civilian car; variant 1 = burning (carries a fire lamp)
  van: { w: 1.1, d: 2.3, h: 1.05, shape: 'box' },              // variant 1 = burning
  truck: { w: 1.25, d: 3.5, h: 1.3, shape: 'box' },            // variant 1 = burning
  bus: { w: 1.25, d: 4.0, h: 1.3, shape: 'box' },              // variant 1 = burning
  forklift: { w: .9, d: 1.5, h: 1.15, shape: 'box' },
  apc: { w: 1.45, d: 2.6, h: 1.05, shape: 'box' },             // wrecked military vehicle; variant 1 = burning
  mechwreck: { w: 1.9, d: 1.7, h: .95, shape: 'box' },         // collapsed war machine
  machine: { w: 2.2, d: 1.5, h: 1.6, shape: 'box' },           // industrial machinery; variant 1 = burning
  generator: { w: 1.9, d: 1.1, h: 1.1, shape: 'box' },
  transformer: { w: 1.5, d: 1.1, h: 1.5, shape: 'box' },       // damaged power infrastructure: blue glow (carries a cold lamp)
  pipes: { w: 2.6, d: 1.0, h: .85, shape: 'box' },             // stacked pipes
  reel: { w: 1.1, d: 1.1, h: 1.1, shape: 'circle' },           // cable reel
  barrier: { w: 2.2, d: .6, h: .8, shape: 'box' },             // concrete road barriers
  sandbags: { w: 2.2, d: .7, h: .75, shape: 'box' },
  hedgehog: { w: 1.0, d: 1.0, h: .85, shape: 'circle' },       // anti-tank obstacle
  rubble: { w: 2.0, d: 1.7, h: .85, shape: 'box' },            // concrete slabs and rebar
  pillar: { w: .95, d: .95, h: 3.4, shape: 'box' },            // highway / overpass support column with broken deck stub
  busstop: { w: 2.3, d: .9, h: 1.35, shape: 'box' },
  kiosk: { w: 1.4, d: 1.3, h: 1.45, shape: 'box' },
  planter: { w: 1.8, d: .8, h: .7, shape: 'box' },             // concrete planter with a dead tree
  fountain: { w: 2.6, d: 2.6, h: .8, shape: 'circle' },
  statue: { w: 1.5, d: 1.5, h: 2.3, shape: 'circle' },
  tram: { w: 1.35, d: 4.2, h: 1.4, shape: 'box' },             // derailed tram / metro car
  sign: { w: 1.5, d: .6, h: 2.2, shape: 'box' },               // damaged street signage / display totem (may carry a cold lamp)
  checkpoint: { w: 1.6, d: 1.4, h: 1.6, shape: 'box' },        // military guard booth
  radar: { w: 1.7, d: 1.7, h: 2.3, shape: 'circle' },
  missiles: { w: 1.5, d: 1.5, h: 1.5, shape: 'box' },          // abandoned missile battery
  turret: { w: 1.0, d: 1.0, h: 1.5, shape: 'circle' },         // malfunctioning automated defence turret (see hazards)
  streetlight: { w: .5, d: .5, h: 3.0, shape: 'circle' },      // lamp fixture
  floodlight: { w: .8, d: .8, h: 2.2, shape: 'circle' },       // lamp fixture: emergency floodlight on a tripod, p.aim = yaw
  firebarrel: { w: .7, d: .7, h: .8, shape: 'circle' },        // lamp fixture
  supply: { w: 1.6, d: 1.0, h: .9, shape: 'box' },             // INTERACTIVE military supply container: open 0..1
  station: { w: 2.2, d: 1.1, h: 2.1, shape: 'box', wall: true }, // INTERACTIVE automated field maintenance station: active 0..1
};
