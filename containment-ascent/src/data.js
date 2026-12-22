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

// theme: vault | flooded | genetics | reactor | admin. Levels 0..9, facility labels B10 (deepest) .. B1.
// concrete/metal = base wall+floor albedo; accent = faded paint colour; lamp = warm light colour; cold = cold accent light colour;
// amb = [skyHex, groundHex, intensity] cold ambient; contam (biological growth) 0..1; damage 0..1; nature = signs of the outside 0..1
export const LEVELS = [
  { label: 'B10', name: 'CONTAINMENT VAULTS', theme: 'vault', concrete: 0x5a626b, metal: 0x4b5560, accent: 0x8a5a2a, lamp: 0xff9a42, cold: 0x4f9dff, amb: [0x6d86ad, 0x20242e, .62], contam: .9, damage: .8, nature: 0, growth: 0x5e2f3a, fluid: 0x7a1f2a },
  { label: 'B9', name: 'DEEP VAULTS', theme: 'vault', concrete: 0x555c66, metal: 0x46525e, accent: 0x8c3a28, lamp: 0xff8a36, cold: 0x5f8dff, amb: [0x6a80a8, 0x1f222c, .62], contam: 1, damage: .9, nature: 0, growth: 0x6a2c3c, fluid: 0x7a1f2a },
  { label: 'B8', name: 'FLOODED SPECIMEN WARD', theme: 'flooded', concrete: 0x4f625f, metal: 0x466060, accent: 0x9a7a2c, lamp: 0xffa24a, cold: 0x46d0d8, amb: [0x6a95a0, 0x1b272a, .64], contam: .8, damage: .75, nature: 0, growth: 0x3f5a3a, fluid: 0x3f6a34 },
  { label: 'B7', name: 'SPECIMEN CHAMBERS', theme: 'flooded', concrete: 0x54655f, metal: 0x4a605a, accent: 0x7f8a34, lamp: 0xffad55, cold: 0x4fe0b8, amb: [0x6d98a0, 0x1c2826, .66], contam: .7, damage: .65, nature: .05, growth: 0x4a6238, fluid: 0x4a7a34 },
  { label: 'B6', name: 'GENETIC ENGINEERING', theme: 'genetics', concrete: 0x757c82, metal: 0x68727c, accent: 0x2f6a78, lamp: 0xffb060, cold: 0x7fc4ff, amb: [0x8093b5, 0x23262e, .68], contam: .6, damage: .6, nature: .05, growth: 0x6e3a5a, fluid: 0x7a2a4a },
  { label: 'B5', name: 'SEQUENCING LABS', theme: 'genetics', concrete: 0x7d8184, metal: 0x6d757c, accent: 0x7a4a7a, lamp: 0xffb468, cold: 0x9fb8ff, amb: [0x8696b8, 0x25272e, .7], contam: .5, damage: .5, nature: .1, growth: 0x70405e, fluid: 0x7a2a4a },
  { label: 'B4', name: 'BIO-REACTOR DECK', theme: 'reactor', concrete: 0x5e5850, metal: 0x6a5a4a, accent: 0xb08020, lamp: 0xff9c4c, cold: 0x6fe08a, amb: [0x7787a0, 0x2a2420, .85], contam: .45, damage: .7, nature: .1, growth: 0x5a5a28, fluid: 0x6a6a20 },
  { label: 'B3', name: 'MAINTENANCE DECKS', theme: 'reactor', concrete: 0x625e58, metal: 0x705f4c, accent: 0xa8481e, lamp: 0xffa455, cold: 0x7fd4c0, amb: [0x7c8ca6, 0x2b2622, .85], contam: .35, damage: .6, nature: .25, growth: 0x565c2c, fluid: 0x6a6a20 },
  { label: 'B2', name: 'SECURITY LEVEL', theme: 'admin', concrete: 0x7c7b76, metal: 0x6a6c6e, accent: 0x2f4f7a, lamp: 0xffb870, cold: 0xa8c8ff, amb: [0x93a4c0, 0x2c2b2c, .74], contam: .25, damage: .5, nature: .5, growth: 0x4a5c34, fluid: 0x7a2a2a },
  { label: 'B1', name: 'ADMINISTRATION', theme: 'admin', concrete: 0x8a867c, metal: 0x74726c, accent: 0x7a3a2a, lamp: 0xffc078, cold: 0xc8dcff, amb: [0xa6b6cc, 0x353230, .84], contam: .15, damage: .4, nature: 1, growth: 0x4c6a34, fluid: 0x7a2a2a },
];

// Prop catalogue. w = size along local x, d = along local z, h = height. shape: 'box' | 'circle'. wall: placed with its BACK (-z local) against a wall. Local +z is the FRONT.
export const PROPS = {
  crate: { w: 1.0, d: 1.0, h: .9, shape: 'box' },
  crateStack: { w: 1.5, d: 1.4, h: 1.75, shape: 'box' },
  drum: { w: .72, d: .72, h: .98, shape: 'circle' },
  drums: { w: 1.4, d: 1.4, h: 1.0, shape: 'circle' },
  column: { w: .9, d: .9, h: 3.2, shape: 'box' },
  cell: { w: 3.0, d: 2.4, h: 2.7, shape: 'box', wall: true },      // containment cell with heavy bars; variant 0 = torn open, 1 = intact with blue glow inside
  tank: { w: 1.5, d: 1.5, h: 2.5, shape: 'circle' },               // specimen chamber; variant 0 = broken glass, 1 = intact & glowing
  console: { w: 1.9, d: .8, h: 1.35, shape: 'box', wall: true },   // flickering monitors
  bench: { w: 2.4, d: .95, h: 1.0, shape: 'box' },                 // lab bench with glassware / microscope / sequencer
  machine: { w: 2.2, d: 1.5, h: 1.9, shape: 'box', wall: true },   // damaged machinery; variant 1 = burning
  generator: { w: 2.0, d: 1.2, h: 1.4, shape: 'box' },
  vat: { w: 2.4, d: 2.4, h: 2.5, shape: 'circle' },                // bio-reactor vat
  desk: { w: 1.7, d: .85, h: .8, shape: 'box' },
  barrier: { w: 2.0, d: .5, h: 1.0, shape: 'box' },
  cabinet: { w: 1.2, d: .55, h: 1.7, shape: 'box', wall: true },
  planter: { w: 1.6, d: .7, h: .6, shape: 'box' },                 // dead / overgrown office planter
  sofa: { w: 1.9, d: .85, h: .75, shape: 'box' },
  worklight: { w: .6, d: .6, h: 1.8, shape: 'circle' },            // tripod work light (lamp fixture)
  firedrum: { w: .74, d: .74, h: 1.0, shape: 'circle' },           // burning drum (lamp fixture)
  locker: { w: 1.1, d: .65, h: 1.9, shape: 'box', wall: true },    // INTERACTIVE supply locker: sim entity .open 0..1
  station: { w: 1.7, d: .8, h: 2.1, shape: 'box', wall: true },    // INTERACTIVE equipment + medical station: .active 0..1
};
