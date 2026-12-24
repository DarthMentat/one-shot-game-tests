// Pure data + maths (no three.js, no DOM) so the simulation also runs in node. 1 unit = about 5 real metres.
export const TAU = Math.PI * 2, HALF = 110; // the playable square is -HALF..HALF; terrain and scenery continue to HALF + 30
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const approach = (a, b, d) => a < b ? Math.min(b, a + d) : Math.max(b, a - d);
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export class RNG {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); } // inclusive
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}
/** seeded value noise, 0..1, smooth; fbm adds octaves */
export function makeNoise(seed) {
  const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed | 0, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); };
  return { n: n2, fbm(x, y, o = 4) { let s = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { s += a * n2(x, y); t += a; a *= .5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return s / t; }, ridge(x, y, o = 4) { let s = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { s += a * (1 - Math.abs(n2(x, y) * 2 - 1)); t += a; a *= .5; x = x * 2.03 + 5.3; y = y * 2.03 + 11.9; } return s / t; } };
}

/** surface types painted on the ground grid (level.surf) */
export const SURF = { rock: 0, dirt: 1, sand: 2, snow: 3, grass: 4, concrete: 5, asphalt: 6, metal: 7, rubble: 8, seabed: 9 };

// The seven battlefields. sun.dir points TOWARD the sun (or moon); night 0..1 = how much the lamps, windows and headlights matter; water = colour of the water, where there is any.
// ground = base albedo per surface type that differs from the default; dust = tint that settles on machines and buildings (rgb + amount)
export const LEVELS = [
  { name: 'BLACKWATER NAVAL YARDS', short: 'NAVAL YARDS', theme: 'port', sun: { dir: [-.55, .62, .5], color: 0xffb688, i: 4.4 }, sky: 0x7490c0, bounce: 0x3a3436, hemi: .95, night: .75, exposure: 1.02, water: 0x16262f, wet: .7, dust: [0x5a4a3e, .12], extract: 'offshore' },
  { name: 'THE IRON BADLANDS', short: 'BADLANDS', theme: 'desert', sun: { dir: [-.66, .52, .44], color: 0xffcfa6, i: 5.6 }, sky: 0x8fa6d0, bounce: 0x6a4a34, hemi: 1.0, night: .15, exposure: .92, water: 0x2b3a34, wet: 0, dust: [0xa8794e, .2], extract: 'airstrip' },
  { name: 'THE FROSTLINE DEFENCE GRID', short: 'FROSTLINE', theme: 'snow', sun: { dir: [-.7, .52, .38], color: 0xffdcb4, i: 4.6 }, sky: 0x86a6dc, bounce: 0x56647c, hemi: 1.05, night: .4, exposure: .84, water: 0x22323e, wet: .2, dust: [0xd4dfec, .4], extract: 'pass' },
  { name: 'DROWNED INDUSTRIES', short: 'DROWNED IND.', theme: 'flood', sun: { dir: [-.45, .74, .5], color: 0xc4d0de, i: 4.8 }, sky: 0x74909e, bounce: 0x2c3430, hemi: 1.0, night: .6, exposure: 1.14, water: 0x17302f, wet: 1, dust: [0x4c5a4a, .2], extract: 'river' },
  { name: 'THE SIEGE OF NEW AVALON', short: 'NEW AVALON', theme: 'city', sun: { dir: [-.5, .8, .33], color: 0xb2c0da, i: 4.0 }, sky: 0x66799c, bounce: 0x262a34, hemi: .82, night: .95, exposure: 1.12, water: 0x141d28, wet: .85, dust: [0x50545c, .16], extract: 'corridor' },
  { name: 'CARRIER STORM', short: 'CARRIER STORM', theme: 'sea', sun: { dir: [-.6, .55, .58], color: 0xd8a890, i: 4.6 }, sky: 0x5a72a4, bounce: 0x22262e, hemi: .95, night: .9, exposure: 1.3, water: 0x0f1f2c, wet: .8, dust: [0x48525c, .1], extract: 'tanker' },
  { name: 'THE TERMINUS COMPLEX', short: 'TERMINUS', theme: 'terminus', sun: { dir: [-.42, .78, .46], color: 0xaab8d6, i: 4.1 }, sky: 0x566a92, bounce: 0x20242e, hemi: .8, night: 1, exposure: 1.16, water: 0x101a26, wet: .4, dust: [0x3c4350, .12], extract: 'dawn' },
];

/** the player's fighter. Speeds in units/s, angles in radians */
export const SHIP = { r: .72, idle: 2.6, cruise: 9, boost: 17, brake: 3, accel: 9, turn: 2.7, climb: 5.4, ceil: 12.5, minClear: .95, hull: 100, shield: 50 };
export const WEAPONS = {
  cannon: { rate: 11, speed: 38, range: 23, dmg: 1.7, heat: .021, cool: .34, arc: .3 },
  missile: { max: 8, speed: 21, turn: 3.6, dmg: 26, splash: 1.7, range: 26, cone: .95, lock: .5, cd: .55 },
  bomb: { max: 4, dmg: 70, splash: 3.4, cd: .7, recharge: 10 },
  flare: { max: 4, recharge: 13, cd: 1.2, dur: 1.5, r: 9 },
};
/** nine upgrades with levels; look = what changes on the model */
export const UPGRADES = {
  hull: { name: 'REINFORCED HULL', max: 4, cost: 260 }, shield: { name: 'SHIELD CORE', max: 4, cost: 240 }, cannon: { name: 'AUTOCANNONS', max: 4, cost: 300 }, missile: { name: 'MISSILE RACKS', max: 3, cost: 260 }, bomb: { name: 'STRIKE PODS', max: 3, cost: 260 },
  engine: { name: 'PROPULSION', max: 3, cost: 280 }, turn: { name: 'VECTORED THRUST', max: 3, cost: 220 }, boost: { name: 'BOOST CELLS', max: 3, cost: 200 }, flare: { name: 'DECOY POD', max: 2, cost: 180 },
};
/** lamp kinds a structure or vehicle may carry: colour, intensity, range (world units), how it behaves */
export const LAMPS = {
  flood: { color: 0xffb468, i: 26, range: 11 }, sodium: { color: 0xff9a45, i: 17, range: 8 }, work: { color: 0xffc27a, i: 12, range: 6 }, window: { color: 0xffb060, i: 7, range: 5 }, cold: { color: 0x8fc4ff, i: 14, range: 8 }, energy: { color: 0x6fb8ff, i: 20, range: 9, pulse: 1 },
  red: { color: 0xff4a32, i: 7, range: 5, blink: 1 }, alarm: { color: 0xff3a22, i: 14, range: 8, blink: 2 }, fire: { color: 0xff7a2a, i: 24, range: 10, flicker: 1 }, pad: { color: 0x9fe0c0, i: 9, range: 6 }, runway: { color: 0xffd9a0, i: 6, range: 4 },
};
