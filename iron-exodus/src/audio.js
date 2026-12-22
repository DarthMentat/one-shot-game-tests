// 100% synthesized game audio (plain Web Audio, no assets, no three.js).
// Nothing exists before enable(). Heavy one-shots are pre-rendered into small sample sets (a few ms per timer slice);
// each playing sound is a "voice" whose nodes are stopped and disconnected by sweep(); continuous sounds are gated loops.
import { RNG, TAU, clamp, angDiff } from './data.js';

const VOICE_CAP = 40, OUT_CEIL = .89;
const num = (v, d = 0) => Number.isFinite(v) ? v : d;
const pow = Math.pow, exp = Math.exp, hyp = Math.hypot;

// type: [min interval s, priority, gain, reverb send, street echo send, audible-anywhere floor]
const CFG = {
  __proto__: null,
  step: [.1, 1, 1, .05, 0, 0], estep: [.07, 1, 1, .12, 0, 0], dash: [.12, 4, 1, .12, .1, 0], swing: [.07, 4, 1.3, .08, 0, 0], pulse: [.15, 5, 1, .28, .22, 0], disrupted: [.03, 3, 1, .12, 0, 0],
  repair: [.2, 4, 1, .08, 0, .6], shot: [.05, 4, 1, .1, .13, 0], hit: [.03, 3, 1, .1, 0, 0], blocked: [.05, 4, 1, .22, .06, 0], ricochet: [.04, 1, 1.7, .2, .08, 0], explode: [.05, 5, 1, .26, .36, .1],
  playerHit: [.1, 6, 1, .08, 0, .8], death: [1, 8, 1, .25, .1, 1], kill: [.04, 4, 1, .2, .16, 0], release: [.1, 3, 1, .16, 0, 0], key: [.2, 6, .6, .1, 0, .8], keySpawn: [.2, 4, .7, .2, 0, .4],
  supply: [.1, 4, 1, .14, 0, .2], stationOn: [.3, 4, 1, .14, 0, .3], buy: [.12, 5, 1, .1, 0, .7], unlock: [.4, 6, 1, .24, .12, .5], doorOpen: [.2, 5, 1, .22, .08, .4], barricadeHit: [.05, 2, 1, .12, 0, 0], barricadeBreak: [.15, 5, 1, .24, .2, .2],
  salvage: [.03, 2, 1.5, .05, 0, .6], kit: [.1, 4, 1, .08, 0, .6], plateWarn: [.1, 2, 1, .1, 0, 0], plateOn: [.1, 2, 1, .14, 0, 0], jetWarn: [.1, 2, 1, .1, 0, 0], jetOn: [.1, 2, 1, .14, 0, 0],
  turretWarn: [.12, 3, 1, .14, 0, 0], turretDie: [.1, 4, 1, .2, 0, .1], zap: [.1, 4, 1, .12, 0, .1], burn: [.12, 4, 1, .1, 0, .1], alert: [.18, 3, .85, .3, .14, 0], drone: [.07, 2, 1, .12, 0, 0], ram: [.1, 4, 1, .12, 0, 0],
  enemySwing: [.07, 3, 1, .1, 0, 0], lock: [.12, 3, 1, .1, 0, 0], bossTell: [.2, 6, 1.2, .26, .14, .35], slam: [.12, 7, 1, .3, .34, .4], charge: [.2, 6, 1, .2, .08, .35], chargeHit: [.15, 7, 1, .3, .3, .4], beam: [.2, 6, 1, .24, .1, .4],
  bossDie: [.5, 8, 1, .36, .5, .7], reinforce: [.3, 4, .7, .5, .3, .3], advance: [1, 7, 1, .3, 0, 1], levelStart: [.5, 7, 1, .4, .12, 1], shipInbound: [.5, 6, 1, .5, .2, .8], shipLand: [.5, 7, 1, .24, .16, .7], shipBoard: [.3, 6, 1, .16, 0, .8], shipLift: [.5, 7, .8, .24, .1, 1], escape: [1, 8, 1, .3, 0, 1],
};
// throttled separately for each kind / owner
const PER_KIND = { shot: 1, hit: 1, ricochet: 1, explode: 1, kill: 1, alert: 1, estep: 1, enemySwing: 1, drone: 1, disrupted: 1, release: 1, salvage: 1, lock: 1 };

// root = drone Hz, lp = drone lowpass, drone = its level, wet = reverb; spots: [name, min s, max s]
const THEMES = {
  __proto__: null,
  docks: { root: 36.7, second: 1.498, lp: 230, drone: .05, wet: .75, spots: [['lap', 1.2, 3.4], ['lap', 2, 5], ['groan', 11, 26], ['foghorn', 24, 48], ['clank', 14, 34]] },
  industrial: { root: 34.6, second: 1.335, lp: 270, drone: .055, wet: .95, spots: [['steam', 6, 16], ['clank', 6, 16], ['groan', 20, 44]] },
  residential: { root: 38.9, second: 1.189, lp: 210, drone: .04, wet: .7, spots: [['siren', 22, 50], ['sheet', 5, 14], ['groan', 26, 60], ['artillery', 30, 70]] },
  commercial: { root: 41.2, second: 1.059, lp: 250, drone: .042, wet: .85, spots: [['flick', 2, 7], ['glass', 5, 15], ['sheet', 16, 40], ['siren', 45, 90]] },
  cbd: { root: 32.7, second: 1.498, lp: 220, drone: .055, wet: 1.15, spots: [['artillery', 9, 22], ['groan', 16, 38], ['glass', 20, 45]] },
  military: { root: 30.9, second: 1.059, lp: 280, drone: .06, wet: .8, spots: [['radio', 5, 14], ['artillery', 7, 17], ['clank', 18, 40]] },
};

export function createAudio(opts = {}) {
  const rng = new RNG(opts.seed ?? (Date.now() & 0x7fffffff)), injected = !!opts.context;
  const R = (a, b) => rng.range(a, b), chance = p => rng.next() < p;
  let ctx = null, sr = 48000, B = null, M = null, ready = false, readyP = null, muted = false, held = false, L = null, suspendTimer = 0, faults = 0;
  let voices = [], dying = [], amb = null, levelRef = null, nextCtl = 0, ctlN = 0, tension = 0, acc = 0;
  let gunHeat = 0, gunT = 0, walkHeat = 0, walkT = 0, salN = 0, salT = -9, rocketN = 0, rocketT = -9, lastAim = null, turnRate = 0, fireG = 0, fireP = 0, evAtt = 1;
  const fault = e => { faults++; if (opts.debug) console.error(e.stack || e); };
  const last = new Map(), lastPick = new Map();

  // ---------------------------------------------------------------- sample rendering (all times in seconds)
  const blank = sec => new Float32Array(Math.floor(sec * sr));
  function toBuffer(d) { const b = ctx.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); return b; }
  function finish(d, peak = .95, drive = 0) {
    let m = 1e-9, dc = 0, y = 0; const a = 1 - TAU * 14 / sr, n = d.length, f = Math.min(n >> 2, Math.floor(.03 * sr));
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); if (drive) { const k = drive / m; m = 1e-9; for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * k); }
    for (let i = 0; i < n; i++) { const x = d[i]; y = a * (y + x - dc); dc = x; d[i] = y; m = Math.max(m, Math.abs(y)); }
    const k = peak / m; for (let i = 0; i < n; i++) d[i] *= k; for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; return toBuffer(d);
  }
  /** looped coloured noise; the tail is crossfaded into the head */
  function noise(sec, color) {
    const n = Math.floor(sec * sr), x = Math.floor(.1 * sr), d = new Float32Array(n + x), o = new Float32Array(n); let a = 0, b = 0, c = 0, m = 1e-9;
    for (let i = 0; i < n + x; i++) { const w = rng.next() * 2 - 1; if (color === 'pink') { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; d[i] = a + b + c + w * .1848; } else if (color === 'brown') d[i] = a = a * .997 + w * .06; else d[i] = w; }
    for (let i = 0; i < n; i++) { const k = i / x; o[i] = i < x ? d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k) : d[i]; m = Math.max(m, Math.abs(o[i])); } for (let i = 0; i < n; i++) o[i] *= .95 / m; return toBuffer(o);
  }
  /** sine with a fast falling pitch and an exponential decay to -54 dB */
  function sweep(d, at, dur, f0, f1, amp, pk = .16, a = .0008) { const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0), N = dur * sr, A = a * sr; let ph = 0; for (let i = 0; i < n; i++) { ph += TAU * (f1 + (f0 - f1) * exp(-i / (N * pk))) / sr; d[i0 + i] += Math.sin(ph) * amp * exp(-6.2 * i / N) * Math.min(1, i / A); } }
  /** noise burst through a sweeping two-pole lowpass and a one-pole highpass */
  function burst(d, at, dur, amp, lp0, lp1 = lp0, hp = 30, k = 6, a = .0003) {
    const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0), N = dur * sr, A = Math.max(1, a * sr), h = 1 - exp(-TAU * hp / sr); let c = 0, y1 = 0, y2 = 0, l = 0;
    for (let i = 0; i < n; i++) { if (!(i & 15)) c = 1 - exp(-TAU * Math.min(lp0 * pow(lp1 / lp0, i / N), sr * .45) / sr); y1 += ((rng.next() * 2 - 1) - y1) * c; y2 += (y1 - y2) * c; l += (y2 - l) * h; d[i0 + i] += (y2 - l) * amp * exp(-k * i / N) * Math.min(1, i / A); }
  }
  /** inharmonic mode set of a struck metal object: [Hz, amplitude, t60] */
  const PLATE = [1, 1.51, 2.16, 2.83, 3.42, 4.37, 5.61, 6.9, 8.7, 11.2];
  const plate = (f, t60, n = 8, tilt = .3) => PLATE.slice(0, n).map((k, i) => [f * k * R(.95, 1.05), R(.55, 1) / (1 + i * tilt), t60 / (1 + i * .42) * R(.8, 1.15)]);
  function ring(d, at, modes, amp, p = 1) { const i0 = Math.floor(at * sr); for (const [f0, g, t60] of modes) { const f = f0 * p; if (f > sr * .42) continue; const w = TAU * f / sr, r = pow(10, -3 / (t60 * sr)), c = 2 * r * Math.cos(w), r2 = r * r, n = Math.min(Math.floor(t60 * sr), d.length - i0); let y1 = 0, y2 = -amp * g * Math.sin(w) / r; for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; d[i0 + i] += y; y2 = y1; y1 = y; } } }
  function grain(d, at, dur, amp, lp) { const i0 = Math.floor(at * sr), N = dur * sr, n = Math.min(Math.floor(N), d.length - i0); let y = 0; for (let i = 0; i < n; i++) { const k = 1 - i / N; y += ((rng.next() * 2 - 1) - y) * lp; d[i0 + i] += y * amp * k * k; } }

  const RENDER = {
    __proto__: null,
    white: [1, () => noise(2.3, 'white')], pink: [1, () => noise(5.1, 'pink')], brown: [1, () => noise(6.3, 'brown')],
    /** heavy mech foot: sub drop, structure clank, small settle of the toe plates */
    foot: [5, () => { const d = blank(.34), p = R(.94, 1.06); sweep(d, 0, .22, 108 * p, 56 * p, .85, .14, .0015); sweep(d, 0, .08, 210 * p, 88, .4); burst(d, 0, .1, 2, 1500, 300, 60); burst(d, 0, .014, 1.2, 6500, 3200, 500); ring(d, .003, plate(262 * p, .17, 8, .16), .5); ring(d, R(.05, .068), plate(410 * p, .09, 7, .16), .26); burst(d, .052, .035, .7, 3400, 1400, 300); return finish(d, .95, 1.5); }],
    asphalt: [4, () => { const d = blank(.2); for (let i = 0; i < 38; i++) { const k = pow(rng.next(), 1.7); grain(d, k * .14, R(.0015, .009), (1 - k * .85) * R(.3, 1), R(.18, .7)); } burst(d, 0, .07, .7, 2600, 900, 250); return finish(d); }],
    concrete: [4, () => { const d = blank(.17), p = R(.9, 1.1); sweep(d, 0, .05, 520 * p, 330 * p, .8, .3); sweep(d, .002, .025, 1150 * p, 860 * p, .4, .3); burst(d, 0, .022, 1.3, 5200, 2600, 600); for (let i = 0; i < 9; i++) grain(d, .02 + rng.next() * .1, R(.001, .004), R(.1, .35), .5); return finish(d); }],
    metal: [4, () => { const d = blank(.75), p = R(.93, 1.07); ring(d, 0, plate(168 * p, .62, 9, .16), .5); ring(d, .012, plate(255 * p, .4, 8, .2), .25); burst(d, 0, .015, .8, 7000, 3000, 700); ring(d, .07, plate(610 * p, .1, 6), .1); return finish(d); }],
    water: [3, () => { const d = blank(.34); burst(d, 0, .2, 1.4, 1600, 3000, 300, 5, .012); burst(d, .05, .2, .5, 6500, 4200, 1600, 5, .02); for (let i = 0; i < 9; i++) { const f = R(380, 1100); sweep(d, R(.03, .24), .04, f, f * 1.7, R(.05, .16), .5, .006); } return finish(d); }],
    /** 30 mm autocannon: supersonic crack, chest thump, bolt carrier, ragged gas tail */
    gun: [6, () => { const d = blank(.5), p = R(.93, 1.07); burst(d, 0, .016, 3.8, 17000, 9500, 1100, 5, .0001); burst(d, .0004, .09, 2.7, 10000, 1800, 300); sweep(d, 0, .17, 230 * p, 58 * p, 1.35, .1); sweep(d, 0, .06, 460 * p, 130, .6, .2); burst(d, .004, .46, .75, 2600, 380, 80, 5.2); ring(d, R(.034, .04), plate(560 * p, .06, 7, .12), .2); ring(d, R(.058, .066), plate(840 * p, .05, 7, .12), .13); burst(d, .036, .01, .35, 8000, 5000, 1500); return finish(d, .95, 2.4); }],
    /** hostile 90 mm cannon: lower, longer, hollow barrel ring */
    cannon: [3, () => { const d = blank(.85), p = R(.92, 1.08); burst(d, 0, .016, 2.2, 11000, 6000, 700, 5, .0001); burst(d, 0, .15, 1.9, 5200, 700, 120); sweep(d, 0, .34, 165 * p, 41 * p, 1.7, .12); burst(d, .006, .8, .9, 1700, 210, 45, 5); ring(d, .003, plate(178 * p, .32, 6), .22); ring(d, .09, plate(330 * p, .1, 7, .15), .16); return finish(d, .95, 2.2); }],
    /** electric bolt thrower */
    bolt: [4, () => { const d = blank(.24), p = R(.88, 1.12); let ph = 0; for (let i = 0, n = d.length; i < n; i++) { const t = i / sr; ph += (135 + 1250 * exp(-t * 42)) * p / sr; d[i] = ((ph % 1) * 2 - 1) * exp(-t * 26) * .8 * Math.min(1, t * 2500) * (.6 + .4 * Math.sign(Math.sin(t * TAU * 210))); } burst(d, 0, .01, 1.7, 12000, 7000, 1500, 5, .0001); burst(d, .001, .16, 1, 5200, 900, 350); sweep(d, 0, .09, 240, 80, .8); return finish(d, .95, 1.6); }],
    boom: [4, i => { const d = blank(2.6), p = R(.92, 1.08); burst(d, 0, .03, 2.1, 12000, 4000, 400, 5, .0002); burst(d, .001, .4, 1.9, 5200, 420, 60, 6); sweep(d, 0, 1.25, 128 * p, 27, 1.9, .13, .002); sweep(d, .01, .3, 240 * p, 60, .7, .12); burst(d, .008, 2.5, 1.5, 1500, 85, 22, 5.6, .006); for (let k = 0; k < 13; k++) { const at = pow(rng.next(), 1.5) * .7 + .04; burst(d, at, R(.05, .16), .75 * (1 - at), R(1800, 5500), 500, 120); } if (i & 1) burst(d, R(.09, .13), .3, .9, 3200, 300, 60); return finish(d, .95, 2.6); }],
    debris: [3, () => { const d = blank(1.7); for (let i = 0; i < 46; i++) { const k = pow(rng.next(), 1.25), at = .03 + k * 1.4, g = (1 - k * .82) * R(.15, 1); grain(d, at, R(.004, .024), g, R(.12, .6)); if (chance(.4)) { const f = R(240, 900); sweep(d, at, R(.02, .05), f, f * .7, g * .45, .4); } } return finish(d); }],
    scrap: [3, () => { const d = blank(1.5); for (let i = 0; i < 15; i++) { const k = i ? pow(rng.next(), 1.15) : 0, at = k * 1.2, g = (1 - k * .8) * R(.25, .9), m = plate(R(260, 1700), R(.08, .3), 6, .2); ring(d, at, m, g * .4); burst(d, at, .008, g * .7, 6500, 4000, 900); if (chance(.45)) ring(d, at + R(.05, .1), m, g * .16, 1.02); } return finish(d); }],
    clang: [4, () => { const d = blank(1.3), p = R(.9, 1.1); ring(d, 0, plate(342 * p, 1.05, 10, .14), .5); ring(d, .0015, plate(505 * p, .7, 8, .16), .25); burst(d, 0, .01, 1.5, 11000, 6000, 1200, 5, .0001); return finish(d); }],
    clank: [5, () => { const d = blank(.36), p = R(.88, 1.12); ring(d, 0, plate(262 * p, .2, 9, .15), .5); burst(d, 0, .012, 1.4, 8000, 4500, 700, 5, .0002); ring(d, R(.018, .03), plate(480 * p, .1, 7, .15), .22); return finish(d); }],
    /** small latch / relay / bolt */
    latch: [4, () => { const d = blank(.14), p = R(.88, 1.12); ring(d, 0, plate(930 * p, .06, 7, .12), .4); burst(d, 0, .007, 1.5, 9500, 6000, 1400, 5, .0001); const at = R(.022, .04); ring(d, at, plate(640 * p, .07, 7, .12), .35); burst(d, at, .009, 1.1, 6500, 4000, 900); return finish(d); }],
    /** massive hollow body: hull, gate leaf, boss foot */
    hull: [3, () => { const d = blank(.95), p = R(.92, 1.08); sweep(d, 0, .5, 96 * p, 40 * p, 1.2, .12, .0015); ring(d, 0, plate(71 * p, .5, 9, .22), .5); burst(d, 0, .12, 1.3, 1500, 250, 40); burst(d, 0, .012, .7, 5000, 2500, 400); return finish(d, .95, 1.6); }],
    casing: [4, () => { const d = blank(.75), f = R(1750, 2500), m = plate(f, .11, 6, .1); let at = 0, gap = R(.13, .17), g = 1; for (let i = 0; i < 6; i++) { ring(d, at, m, g * .4, R(.97, 1.04)); burst(d, at, .004, g * .5, 11000, 9000, 2500, 5, .0001); at += gap; gap *= .66; g *= .62; } return finish(d); }],
    glass: [3, () => { const d = blank(1.1); for (let i = 0; i < 14; i++) { const k = pow(rng.next(), 1.4); ring(d, k * .8, plate(R(1900, 4300), R(.06, .22), 4, .3), (1 - k * .8) * R(.1, .5)); grain(d, k * .8, .003, .3 * (1 - k), .9); } return finish(d); }],
    /** stick-slip tearing of plate */
    tear: [3, () => { const d = blank(.42), m = plate(R(330, 420), .035, 7, .1); let at = 0; while (at < .33) { const g = pow(1 - at / .36, .8) * R(.5, 1); ring(d, at, m, g * .4, 1 + at * R(.4, 1)); grain(d, at, R(.003, .008), g * .9, .7); at += R(.0045, .012) * (1 + at * 3); } return finish(d, .95, 1.8); }],
    arc: [4, () => { const d = blank(.6); let at = 0; while (at < .52) { const g = R(.25, 1) * (1 - at * 1.2); grain(d, at, R(.0008, .005), g, R(.45, .95)); if (chance(.3)) for (let k = 0; k < 5; k++) grain(d, at + k * R(.0015, .003), .0012, g * R(.4, .9), .9); at += chance(.12) ? R(.03, .07) : R(.002, .0095); } burst(d, 0, .02, .8, 9000, 3000, 800); return finish(d, .95, 1.4); }],
    fizz: [1, () => { const d = blank(3.7); for (let i = 0; i < 900; i++) grain(d, rng.next() * 3.65, R(.0006, .003), .05 + .95 * pow(rng.next(), 4), R(.4, .95)); return finish(d); }],
    crackle: [1, () => { const d = blank(9.1); for (let i = 0; i < 150; i++) { const at = rng.next() * 9, g = .06 + .94 * pow(rng.next(), 4); grain(d, at, R(.001, .007), g, R(.15, .7)); if (chance(.2)) for (let k = 0, q = at; k < 6; k++) { q += R(.004, .02); if (q < 9) grain(d, q, .002, g * R(.2, .6), .6); } } return finish(d); }],
  };
  /** open city street: dry start, facade slaps, dark diffuse tail */
  function impulse(sec) {
    const n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = new Float32Array(n), pre = Math.floor(.016 * sr); let y = 0; for (let i = pre; i < n; i++) { const s = (i - pre) / sr; y += ((rng.next() * 2 - 1) - y) * (.07 + .45 * exp(-s * 4)); d[i] = y * exp(-s * 3) * Math.min(1, .15 + s * 9); } for (let i = 0; i < 14; i++) { const s = .02 + .4 * pow(i / 14, 1.4) * R(.8, 1.2); grain(d, s, R(.0008, .004), R(.7, 1.5) * exp(-s * 5) * (chance(.5) ? 1 : -1), .35); } b.copyToChannel(d, c); }
    return b;
  }

  // ---------------------------------------------------------------- mixer graph
  const mk = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  const bq = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const shelf = (type, f, db, to) => { const n = bq(type, f, 0, to); n.gain.value = db; return n; };
  const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  const bed = (name, to, rate = 1) => { const s = ctx.createBufferSource(), b = B[name][0]; s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, rng.next() * b.duration); return s; };
  function buildMixer() {
    M = { conv: ctx.createConvolver() }; M.master = mk(muted ? 0 : 1, ctx.destination);
    // final safety: linear up to .62, then bends smoothly towards OUT_CEIL (input domain +-2)
    const curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = .62; curve[i] = Math.sign(x) * (a < k ? a : k + (OUT_CEIL - k) * Math.tanh((a - k) / (OUT_CEIL - k))); }
    const clip = ctx.createWaveShaper(); clip.curve = curve; clip.connect(M.master); const pre = mk(.43, clip); // the curve spans +-2, so .5 would be unity
    const dyn = (th, knee, ratio, at, re, to) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = at; c.release.value = re; c.connect(to); return c; };
    // DynamicsCompressor adds automatic make-up gain; the gain after each one undoes it so quiet signals pass at unity
    const lim = dyn(-4, 3, 20, .001, .09, mk(.816, pre)), comp = dyn(-12, 10, 2.5, .01, .18, mk(.746, lim));
    M.mix = bq('highpass', 27, .6, shelf('lowshelf', 105, -3.5, shelf('highshelf', 1900, 4, comp))); // rumble filter and tone: less mud, more bite
     M.sfx = mk(.85, M.mix); M.loops = mk(1, M.mix); M.duck = mk(1, M.mix); M.amb = mk(1, M.duck);
    M.rev = mk(.8, M.mix); M.conv.connect(M.rev); M.send = bq('highpass', 120, .5, M.conv); // street echo: two crossed taps, darker on each pass
    const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(), dl = ctx.createDelay(1), dr = ctx.createDelay(1); pl.pan.value = -.7; pr.pan.value = .7; pl.connect(M.mix); pr.connect(M.mix); dl.delayTime.value = .187; dr.delayTime.value = .271;
    const dark = bq('lowpass', 1900, .5, dl); dark.connect(dr); M.echo = bq('highpass', 150, .5, dark); dl.connect(pl); dr.connect(pr); dl.connect(bq('lowpass', 1000, .5, mk(.3, dr))); dr.connect(bq('lowpass', 1000, .5, mk(.3, dl)));
    M.sat = new Float32Array(1025); for (let i = 0; i < 1025; i++) M.sat[i] = Math.tanh((i / 512 - 1) * 3);
  }
  /** continuous source behind a gain; it is unplugged from the mix while silent, so it costs nothing */
  function mkLoop(panned) { const g = ctx.createGain(); g.gain.value = 0; const p = panned ? ctx.createStereoPanner() : null; if (p) g.connect(p); return { g, p, tail: p || g, on: false, off: 0 }; }
  function setLoop(l, v, tc = .12, pan = 0) {
    if (v < .0006) { if (!l.on) return; glide(l.g.gain, 0, tc); if (!l.off) l.off = ctx.currentTime + tc * 8; else if (ctx.currentTime > l.off) { l.tail.disconnect(); l.on = false; } return; }
    l.off = 0; if (!l.on) { l.tail.connect(M.loops); l.on = true; } glide(l.g.gain, v, tc); if (l.p) glide(l.p.pan, pan, .1);
  }
  /** smooth parameter change; skips redundant automation so idle frames cost nothing */
  function glide(p, v, tc) { if (!Number.isFinite(v) || (p._v !== undefined && Math.abs(p._v - v) <= Math.abs(v) * .02 + 1e-5)) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); }
  function shaper(to) { const w = ctx.createWaveShaper(); w.curve = M.sat; w.connect(to); return w; }

  function buildLoops() {
    let l = M.hum = mkLoop(); { const f = bq('lowpass', 900, .6, l.g); l.o = [osc('sawtooth', 100, mk(.5, f)), osc('sine', 200.4, mk(.4, f)), osc('sawtooth', 300.9, mk(.18, f))]; bed('fizz', bq('bandpass', 3200, .8, mk(.5, l.g))); }
    l = M.legs = mkLoop(); { l.f = bq('bandpass', 700, 1.3, l.g); l.o = [osc('sawtooth', 78, mk(.6, l.f)), osc('square', 117.6, mk(.25, l.f))]; l.h = mk(.3, l.g); bed('pink', bq('bandpass', 2700, .7, l.h)); }
    l = M.torso = mkLoop(); { l.f = bq('bandpass', 1050, 1.6, l.g); l.o = [osc('sawtooth', 190, mk(.5, l.f)), osc('triangle', 571, mk(.6, l.f))]; bed('pink', bq('bandpass', 1900, .9, mk(.3, l.g))); }
    M.rotor = [0, 1].map(() => { const r = mkLoop(true), f = bq('bandpass', 620, .7, r.g), am = mk(.55, f); r.o = [osc('sawtooth', 92, mk(.6, am)), osc('sawtooth', 187, mk(.35, am)), osc('triangle', 830, mk(.12, am))]; r.lfo = osc('sine', 23, mk(.38, am.gain)); bed('pink', bq('bandpass', 1500, .8, mk(.35, am))); r.id = 0; return r; });
    l = M.fire = mkLoop(true); { bed('crackle', bq('lowpass', 5600, .5, mk(.9, l.g))); bed('brown', bq('bandpass', 210, .5, mk(.8, l.g)), 1.3); }
    l = M.beam = mkLoop(true); { const f = bq('bandpass', 900, .5, l.g), w = shaper(f), am = mk(.75, w); osc('sawtooth', 55, mk(.4, am)); osc('sawtooth', 83.1, mk(.35, am)); osc('square', 221, mk(.12, am)); osc('sawtooth', 37, mk(.25, am.gain)); bed('pink', mk(.8, am)); osc('sine', 55, mk(.6, l.g)); bed('fizz', bq('bandpass', 3600, .6, mk(1.1, l.g)), 1.2); osc('sine', .9, mk(260, f.frequency)); }
    l = M.ship = mkLoop(true); { l.lp = bq('lowpass', 320, .6, mk(1.5, l.g)); bed('brown', l.lp, 1.2); l.jet = mk(.5, l.g); l.jf = bq('bandpass', 760, .6, l.jet); bed('pink', l.jf, .9); const f = bq('lowpass', 300, .8, mk(.35, l.g)); l.o = [osc('sawtooth', 47, f), osc('sawtooth', 47.8, f)]; l.w = mk(.03, l.g); l.t = [osc('sawtooth', 940, bq('bandpass', 1100, 2, l.w)), osc('triangle', 1413, l.w)]; }
    l = M.boss = mkLoop(true); { const f = bq('lowpass', 210, 1.2, l.g), am = mk(.65, f); l.o = [osc('sawtooth', 33, mk(.6, am)), osc('sawtooth', 49.7, mk(.4, am))]; l.lfo = osc('sawtooth', 8.2, mk(.35, am.gain)); }
  }

  // ---------------------------------------------------------------- voices
  function dropNodes(v) { for (const n of v.nodes) n.disconnect(); v.nodes.length = v.src.length = 0; }
  function prune(list, now) { let j = 0; for (let i = 0; i < list.length; i++) { const v = list[i]; if (now > v.end + .03) dropNodes(v); else list[j++] = v; } list.length = j; }
  function sweepVoices(now) { prune(voices, now); prune(dying, now); }
  function steal(v, now, fade) { const g = v.out.gain; g.cancelScheduledValues(now); g.setTargetAtTime(0, now, fade / 5); v.end = now + fade; for (const s of v.src) s.stop(v.end); dying.push(v); }
  function voice(bus, prio, gain, pan, wet, echo = 0, lp = 0) {
    const now = ctx.currentTime;
    if (voices.length >= VOICE_CAP) { sweepVoices(now); if (voices.length >= VOICE_CAP) { let w = 0; for (let i = 1; i < voices.length; i++) if (voices[i].prio < voices[w].prio) w = i; if (voices[w].prio > prio) return null; steal(voices.splice(w, 1)[0], now, .04); } }
    const v = { nodes: [], src: [], end: now, prio, out: null, pan: null }; v.out = add(v, ctx.createGain()); v.out.gain.value = gain; let tail = v.out; const link = n => { tail.connect(n); tail = n; };
    if (lp) { const f = add(v, ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .4; link(f); } if (pan !== null) { v.pan = add(v, ctx.createStereoPanner()); v.pan.pan.value = pan; link(v.pan); }
    if (bus) tail.connect(bus); if (wet > 0) { const s = gainN(v, wet, M.send); tail.connect(s); } if (echo > 0) { const s = gainN(v, echo, M.echo); tail.connect(s); } voices.push(v); return v;
  }
  function add(v, n) { v.nodes.push(n); return n; }
  function gainN(v, g, to) { const n = add(v, ctx.createGain()); n.gain.value = g; n.connect(to); return n; }
  function filt(v, type, f, q, to) { const n = add(v, ctx.createBiquadFilter()); n.type = type; if (typeof f === 'number') n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  function start(v, s, t, dur, off) { add(v, s); v.src.push(s); if (off === undefined) s.start(t); else s.start(t, off); s.stop(t + dur); v.end = Math.max(v.end, t + dur); return s; }
  /** number = constant, array = equally spaced exponential segments */
  function ramp(p, t, dur, f) { if (typeof f === 'number') { p.setValueAtTime(f, t); return; } p.setValueAtTime(f[0], t); for (let i = 1; i < f.length; i++) p.exponentialRampToValueAtTime(f[i], t + dur * i / (f.length - 1)); }
  /** linear attack, optional hold, exponential decay reaching -60 dB at t + dur */
  function env(p, t, dur, g, a = .003, hold = 0) { const e = t + Math.max(dur, a + hold + .01); p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); if (hold > 0) p.setValueAtTime(g, t + a + hold); p.exponentialRampToValueAtTime(Math.max(g * .001, 1e-6), e); p.linearRampToValueAtTime(0, e + .008); }
  function tone(v, type, t, dur, f, g, a, o = {}) { const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const s = ctx.createOscillator(); s.type = type; ramp(s.frequency, t, dur, f); if (o.det) s.detune.value = o.det; s.connect(e); start(v, s, t, dur + .02); return s; }
  function nz(v, name, t, dur, type, f, q, g, a, o = {}) { const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const fl = filt(v, type, null, q, e); ramp(fl.frequency, t, dur, f); const s = ctx.createBufferSource(), b = B[name][0]; s.buffer = b; s.loop = true; if (o.rate) s.playbackRate.value = o.rate; s.connect(fl); start(v, s, t, dur + .02, rng.next() * b.duration); return e; }
  /** one sample of a set, never the same one twice in a row */
  function smp(v, name, t, g, rate = 1, lp = 0, to = v.out) { const set = B[name]; let i = set.length > 1 ? rng.int(0, set.length - 1) : 0; if (set.length > 1 && lastPick.get(name) === i) i = (i + 1) % set.length; lastPick.set(name, i); let n = gainN(v, g, to); if (lp) n = filt(v, 'lowpass', lp, .5, n); const s = ctx.createBufferSource(); s.buffer = set[i]; s.playbackRate.value = rate; s.connect(n); start(v, s, t, set[i].duration / rate + .01); }
  function lfo(v, type, f, depth, param, t, dur) { const g = gainN(v, depth, param), o = ctx.createOscillator(); o.type = type; ramp(o.frequency, t, dur, f); o.connect(g); start(v, o, t, dur); }
  const thump = (v, t, f0, f1, dur, g) => { tone(v, 'sine', t, dur, [f0, f1, f1 * .9], g, .002); tone(v, 'triangle', t, dur * .5, [f0 * 2.1, f1 * 2], g * .28, .002); };
  // building blocks of machinery
  const hiss = (v, t, d, g, f = [3400, 2100]) => { nz(v, 'pink', t, d, 'bandpass', f, .6, g, .012, { hold: d * .35 }); };
  const servo = (v, t, d, f, g, bp = 850) => { const b = filt(v, 'bandpass', bp, 1.3, v.out), m = Array.isArray(f) ? f : [f, f]; tone(v, 'sawtooth', t, d, m, g, .03, { to: b, hold: d * .7 }); tone(v, 'square', t, d, m.map(x => x * 1.503), g * .4, .03, { to: b, hold: d * .7 }); nz(v, 'pink', t, d, 'bandpass', bp * 2.1, .8, g * .35, .04, { hold: d * .6 }); };
  const grind = (v, t, d, g, f = 260) => { const am = gainN(v, .65, v.out); lfo(v, 'triangle', R(9, 14), .3, am.gain, t, d + .02); for (const k of [1, 2.37, 4.1]) nz(v, 'pink', t, d, 'bandpass', [f * k, f * k * R(1.05, 1.25), f * k * R(.85, .98)], 7, g * 2.2 / k ** .4, .06, { to: am, hold: d * .7 }); nz(v, 'brown', t, d, 'lowpass', 190, .7, g * .9, .06, { to: am, hold: d * .7 }); };
  const arcs = (v, t, d, g, rate = 1) => { for (let at = 0; at < d - .05; at += R(.3, .5)) smp(v, 'arc', t + at, g * R(.7, 1), rate * R(.85, 1.2), 7000); };
  const weld = (v, t, d, g) => { const bp = filt(v, 'bandpass', 1900, .6, v.out), am = gainN(v, .5, bp); lfo(v, 'square', R(48, 58), .45, am.gain, t, d + .02); tone(v, 'sawtooth', t, d, [100, 100], g * .7, .01, { to: am, hold: d * .75 }); nz(v, 'fizz', t, d, 'bandpass', 3000, .5, g * 1.6, .01, { hold: d * .75 }); arcs(v, t, d * .8, g * .5, 1.1); };
  /** machine voice: saws -> saturation -> tremolo -> formants */
  function growl(v, t, dur, o) {
    const e = gainN(v, 0, v.out); env(e.gain, t, dur, o.g, o.a ?? .03, o.hold ?? dur * .45); const mix = add(v, ctx.createGain());
    for (const [f, q, g] of o.form) { const b = filt(v, 'bandpass', null, q, gainN(v, g, e)); ramp(b.frequency, t, dur, f); mix.connect(b); } if (o.am) lfo(v, o.amT || 'square', o.amHz, o.am, mix.gain, t, dur + .02);
    const ws = add(v, ctx.createWaveShaper()); ws.curve = M.sat; ws.connect(mix); const pre = gainN(v, o.drive ?? .6, ws);
    for (const k of o.parts || [1, 1.012]) { const s = ctx.createOscillator(); s.type = o.type || 'sawtooth'; ramp(s.frequency, t, dur, Array.isArray(o.f) ? o.f.map(x => x * k) : o.f * k); s.connect(gainN(v, .5, pre)); start(v, s, t, dur + .02); } if (o.breath) nz(v, 'pink', t, dur, 'bandpass', 900, .5, o.breath, .03, { to: pre, hold: dur * .6 });
  }
  function blast(v, t, r, g = 1) { const p = clamp(1.24 - r * .17, .72, 1.3); smp(v, 'boom', t, .95 * g, p * R(.94, 1.06)); smp(v, 'debris', t + .1, .3 * g, R(.8, 1.05), 4200); smp(v, 'debris', t + R(.32, .45), .17 * g, R(.95, 1.25), 3200); tone(v, 'sine', t, .55 + r * .28, [92 * p, 34 * p, 24], .5 * g, .003); }

  // ---------------------------------------------------------------- event sounds: (voice, start time, event, sim)
  const ALERT = {
    __proto__: null,
    walker(v, t, g) { const p = R(.9, 1.12); growl(v, t, .62, { f: [66 * p, 92 * p, 84 * p, 61 * p], parts: [1, 1.5, 2.02], am: .42, amHz: 29 * p, form: [[[300, 520, 340], 1.8, 1], [[980, 1300, 900], 3, .6], [2300, 4, .18]], g: .6 * g, breath: .3 }); servo(v, t + .05, .4, [120, 260, 210], .07 * g); },
    drone(v, t, g) { const f = R(300, 390); for (let i = 0; i < 3; i++) growl(v, t + i * .085, .07 + i * .02, { f: [f * (1 + i * .16), f * (1.3 + i * .1)], parts: [1, 1.41], am: .5, amHz: 74, form: [[[900, 1500], 2, 1], [2900, 4, .22]], g: .34 * g, a: .004 }); },
    bit(v, t, g) { const f = R(410, 520); for (let i = 0; i < 2; i++) growl(v, t + i * .07, .055, { f: [f, f * .7], parts: [1, 1.33], am: .5, amHz: 90, form: [[1500, 2, 1], [3300, 4, .2]], g: .26 * g, a: .003 }); },
    support(v, t, g) { for (let i = 0; i < 2; i++) growl(v, t + i * .27, .24 + i * .16, { f: [139 - i * 20, 134 - i * 26], parts: [1, 1.189, 2.01], am: .2, amHz: 47, form: [[640, 2, 1], [[1700, 1350], 3, .6]], g: .55 * g, a: .015 }); hiss(v, t + .62, .3, .1 * g); },
    boss(v, t, g, vr = 0) { const p = vr ? .84 : 1; growl(v, t, 1.7, { f: [39 * p, 55 * p, 52 * p, 36 * p], parts: vr ? [1, 1.059, 2.12, 3.01] : [1, 1.5, 2.01, 3.02], am: .3, amHz: vr ? 17 : 24, form: [[[210, 420, 230], 1.4, 1], [[700, 1150, 620], 2.4, .75], [[1900, 2400, 1700], 3, .2]], g: .85 * g, a: .07, breath: .5, drive: .8 }); tone(v, 'sine', t, 1.6, [58 * p, 46 * p, 31], .4 * g, .1, { hold: .6 }); },
  };
  const TELL = {
    __proto__: null,
    slam(v, t) { servo(v, t, .75, [58, 84, 176], .3, 520); hiss(v, t + .1, .55, .2, [900, 2600]); smp(v, 'latch', t + .72, .3, .6); },
    charge(v, t) { growl(v, t, .95, { f: [34, 52, 118], parts: [1, 1.5, 2.02], am: .45, amHz: [11, 38], amT: 'sawtooth', form: [[[190, 620], 1.4, 1], [[800, 1700], 2.5, .4]], g: .7, a: .1, hold: .7, breath: .6 }); hiss(v, t + .1, .8, .12); },
    rocket(v, t) { for (let i = 0; i < 4; i++) smp(v, 'latch', t + i * .095 + R(0, .01), .42, .62 + i * .05); hiss(v, t + .08, .42, .22); servo(v, t, .3, [130, 220], .14); },
    burst(v, t) { servo(v, t, .85, [48, 170, 330], .3, 900); for (let i = 0; i < 7; i++) smp(v, 'latch', t + .1 + .62 * pow(i / 7, .62), .12 + i * .02, .9 + i * .05); },
    beam(v, t) { const lp = filt(v, 'lowpass', null, 1.4, v.out); ramp(lp.frequency, t, 1, [260, 700, 3000]); const am = gainN(v, .7, lp); lfo(v, 'sawtooth', [13, 58], .3, am.gain, t, 1.04); for (const [k, g] of [[1, .28], [1.503, .16], [3.02, .07]]) tone(v, 'sawtooth', t, 1, [62 * k, 96 * k, 214 * k], g, .5, { to: am, hold: .44 }); nz(v, 'fizz', t + .15, .85, 'bandpass', [1600, 3800], .6, .6, .6); },
    deploy(v, t) { for (let i = 0; i < 2; i++) growl(v, t + i * .36, .27, { f: [148, 144], parts: [1, 1.414], am: .2, amHz: 60, form: [[560, 1.8, 1], [1400, 3, .35]], g: .42, a: .008 }); grind(v, t + .1, .65, .12, 300); smp(v, 'hull', t + .72, .5, 1.1); },
  };
  const SHOT = {
    __proto__: null,
    round(v, t, ev) {
      gunHeat = Math.min(1, gunHeat * exp(-(t - gunT) / 2.6) + .09); gunT = t; const k = (1 - gunHeat * .3) * R(.88, 1.06), p = R(.95, 1.05); smp(v, 'gun', t, 1.25 * k, p); nz(v, 'pink', t + .05, .5, 'bandpass', [900, 260], .7, .12 * k, .03);
      if (ev.last) { smp(v, 'clank', t + .06, .2 * k, .72 * p, 2600); hiss(v, t + .1, .2, .07 * k); smp(v, 'casing', t + R(.2, .26), .1 * k, R(.85, 1.12), 6000); if (chance(.6)) smp(v, 'casing', t + R(.31, .4), .065 * k, R(.9, 1.2), 5000); }
    },
    shell(v, t) { const p = R(.92, 1.07); smp(v, 'cannon', t, .8, p); smp(v, 'clank', t + .11, .14, .8 * p, 2400); },
    bolt(v, t) { smp(v, 'bolt', t, .5, R(.88, 1.12)); },
    mortar(v, t) { const p = R(.92, 1.08); tone(v, 'sine', t, .3, [190 * p, 66 * p, 50], .85, .002); nz(v, 'pink', t, .3, 'bandpass', [620 * p, 190 * p], 2.4, 1.7, .002); nz(v, 'white', t, .02, 'bandpass', 1800, .7, .3, .001); smp(v, 'clank', t + .012, .26, .6 * p, 2200); nz(v, 'pink', t + .05, .75, 'bandpass', [700, 1500, 900], 1.2, .1, .3); },
    rocket(v, t) { rocketN = t - rocketT < .3 ? rocketN + 1 : 0; rocketT = t; t += rocketN * .055; const p = R(.88, 1.12); smp(v, 'latch', t, .2, .6); nz(v, 'white', t, .05, 'bandpass', 1500, .6, .4, .001); nz(v, 'pink', t, .95, 'bandpass', [420 * p, 2300 * p, 700], .7, .85, .07, { hold: .1 }); nz(v, 'brown', t, .8, 'lowpass', [700, 200], .6, .8, .02); nz(v, 'fizz', t, .7, 'bandpass', 2200, .5, .6, .05); },
  };
  const SURFACE = { __proto__: null, asphalt: .3, concrete: .34, metal: .55, water: .3 };
  const S = {
    __proto__: null,
    step(v, t, ev, sim) {
      walkHeat = Math.min(1, walkHeat * exp(-(t - walkT) / 6) + .05); walkT = t; const l = ev.left, s = SURFACE[ev.surface] ? ev.surface : 'asphalt', k = .85 * (1 - walkHeat * .22) * R(.82, 1.08) * (l ? 1 : .88), p = (l ? 1.03 : .96) * R(.95, 1.05); if (v.pan) v.pan.pan.value = l ? -.1 : .1;
      smp(v, 'foot', t, .5 * k, p, 4200); smp(v, s, t + .003, SURFACE[s] * k * R(.8, 1.2), p * R(.93, 1.08), s === 'metal' ? 4800 : 5500); if (chance(.35)) smp(v, 'latch', t + R(.08, .13), .035 * k, R(.6, .8), 2600); if (num(sim?.player?.spd) > 1) hiss(v, t + .07, .1, .035 * k, [2600, 1700]);
    },
    estep(v, t, ev) { const b = ev.kind === 'boss', p = R(.9, 1.1); if (b) { smp(v, 'hull', t, 1, .72 * p, 1500); smp(v, 'foot', t, .7, .6 * p, 1300); smp(v, 'debris', t + .03, .14, .8, 1700); servo(v, t + .16, .24, [70, 120], .08, 500); } else { smp(v, 'foot', t, .5, .74 * p, 1500); smp(v, 'clank', t + .012, .15, .62 * p, 1500); } },
    dash(v, t) { const p = R(.94, 1.06); nz(v, 'white', t, .03, 'bandpass', 1700, .6, .5, .001); thump(v, t, 120, 44, .3, .55); nz(v, 'pink', t, .5, 'lowpass', [900 * p, 3600 * p, 420], .7, .95, .035, { hold: .1 }); nz(v, 'brown', t, .5, 'lowpass', [420, 700, 160], .7, 1, .02, { hold: .14 }); nz(v, 'fizz', t, .36, 'bandpass', 1900, .5, .55, .02, { hold: .1 }); servo(v, t, .3, [150, 330, 190], .08); grind(v, t + .34, .2, .1, 420); smp(v, 'foot', t + .37, .42, .9 * p, 3000); },
    swing(v, t, ev) {
      const c = clamp(num(ev.combo, 1) | 0, 1, 3), i = c - 1, d = [.27, .29, .5][i], p = R(.95, 1.06), side = [-1, 1, 0][i], lp = filt(v, 'lowpass', [1500, 1800, 1500][i], 1.3, v.out); // 1 = right to left, 2 = back
      if (v.pan && side) { v.pan.pan.setValueAtTime(-side * .4, t); v.pan.pan.linearRampToValueAtTime(side * .4, t + d * .6); }
      nz(v, 'pink', t, d, 'bandpass', [[520, 2100, 520], [680, 2700, 700], [300, 1900, 240]][i].map(x => x * p), 1, [.75, .85, 1.25][i], d * .2); const f = [[118, 240, 150], [140, 300, 176], [84, 226, 168, 74]][i].map(x => x * p), g = [.14, .16, .24][i];
      tone(v, 'sawtooth', t, d * 1.1, f, g, d * .16, { to: lp }); tone(v, 'sawtooth', t, d * 1.1, f.map(x => x * 2.013), g * .5, d * .16, { to: lp }); servo(v, t, d * .7, [170 * p, 90 * p], .05 + i * .02); if (c === 3) { thump(v, t + .02, 105, 38, .36, .4); hiss(v, t + .2, .3, .12); }
    },
    hit(v, t, ev) {
      const k = ev.killed ? 1.15 : 1, p = R(.9, 1.12), big = ev.kind === 'boss' || ev.kind === 'support', q = big ? .78 : ev.kind === 'walker' ? .92 : 1.15;
      if (ev.killed && ev.kind === 'boss') { bossFall(v, t); return; }
      if (!ev.blade) { smp(v, 'clank', t, .42 * k, 1.3 * p * q, 6500); nz(v, 'white', t, .016, 'bandpass', 3200 * q, .8, .34, .0008); thump(v, t, 210 * q, 90, .07, .32 * k); if (chance(.3)) smp(v, 'latch', t + .03, .08, p * 1.3, 5000); return; }
      const h = ev.heavy ? 1 : 0; smp(v, 'clang', t, .4 + h * .14, p * q * (1 - h * .16), 5200); smp(v, 'clank', t, .5, .8 * p * q); thump(v, t, 175 * q, 46, .17 + h * .14, .62 + h * .25); smp(v, 'tear', t + .012, .42 + h * .16, p * (1 - h * .15), 4800); nz(v, 'fizz', t + .02, .32 + h * .2, 'highpass', 1900, .5, .4, .004); if (h) { smp(v, 'tear', t + .1, .3, .75 * p, 3600); smp(v, 'hull', t, .5, 1.1 * p); } if (ev.killed) smp(v, 'scrap', t + .08, .16, p, 5000);
    },
    blocked(v, t, ev) { const p = R(.88, 1.12), b = ev.blade ? 1 : .62; smp(v, 'clang', t, .55 * b, p, 5200); if (ev.blade) { smp(v, 'clang', t + .008, .26, p * .66, 3600); thump(v, t, 170, 62, .14, .5); nz(v, 'fizz', t + .01, .3, 'highpass', 2200, .5, .35, .004); } else thump(v, t, 240, 110, .06, .22); smp(v, 'clank', t, .3 * b, .9 * p); if (ev.broken) { smp(v, 'hull', t, .6, 1); smp(v, 'scrap', t + .05, .25); servo(v, t + .1, .3, [230, 90], .12); } },
    ricochet(v, t, ev) {
      const m = ev.mat !== 'stone', p = R(.85, 1.2);
      if (ev.kind === 'bolt') { smp(v, 'arc', t, .22, R(1.3, 1.7), 5000); smp(v, m ? 'latch' : 'concrete', t, .14, p); return; }
      const h = ev.kind === 'shell' ? 1 : 0; if (h) { thump(v, t, 130, 52, .16, .42); nz(v, 'pink', t, .16, 'bandpass', [1500, 500], .7, .5, .002); }
      if (m) { smp(v, 'clank', t, .24 + h * .16, p * (h ? .75 : 1.5), 6000); smp(v, 'latch', t, .1, 1.3 * p); } else { smp(v, 'concrete', t, .26, p * (h ? .7 : 1.1)); smp(v, 'debris', t + .015, .16 + h * .16, R(1.1, 1.5), 4500); nz(v, 'pink', t, .12, 'bandpass', [2300, 900], .7, .22, .002); }
      if (chance(m ? .5 : .28)) { const f = R(1500, 2700), up = chance(.3), d = R(.22, .42), e = [f, f * (up ? 1.25 : .7), f * (up ? .95 : .42)], bp = filt(v, 'bandpass', f, 1.5, v.out), am = gainN(v, .7, bp); lfo(v, 'triangle', R(38, 70), .3, am.gain, t, d + .04); tone(v, 'triangle', t + .012, d, e, .1, .012, { to: am }); nz(v, 'pink', t + .012, d, 'bandpass', e, 14, .7, .012, { to: am }); if (v.pan) { const x = v.pan.pan.value; v.pan.pan.setValueAtTime(x, t); v.pan.pan.linearRampToValueAtTime(clamp(x + R(-.8, .8), -1, 1), t + d); } }
    },
    explode(v, t, ev) { const r = clamp(num(ev.r, 1.2), .6, 3.2), g = clamp(.62 + r * .16, .7, 1.05); blast(v, t, r, g); if (ev.kind === 'drums') { nz(v, 'pink', t + .05, 1.3, 'lowpass', [500, 1700, 180], .6, .6, .16); smp(v, 'boom', t + .13, .5, 1.25); smp(v, 'scrap', t + .3, .3, .8, 4200); smp(v, 'hull', t + .5, .25, 1.3, 2500); } else if (ev.kind === 'turret') smp(v, 'scrap', t + .12, .35, .9, 5000); else if (chance(.5)) smp(v, 'scrap', t + .2, .1, 1.1, 3500); duck(r > 1.8 ? .3 : .5, .25 + r * .12); },
    playerHit(v, t, ev, sim) {
      const p = R(.92, 1.08), h = clamp(num(ev.dmg, 1), 1, 4), pl = sim?.player, low = pl ? num(pl.hp, 9) / Math.max(1, num(pl.maxHp, 10)) < .36 : false; smp(v, 'hull', t, .55 + h * .1, 1.15 * p); smp(v, 'clank', t, .4, .62 * p, 3000); smp(v, 'clang', t, .16 + h * .03, .6 * p, 2400); thump(v, t, 135, 42, .22 + h * .04, .5 + h * .08); nz(v, 'white', t, .02, 'bandpass', 1900, .7, .35, .001); smp(v, 'scrap', t + .05, .12, 1.2 * p, 3800); smp(v, 'arc', t + .06, .14, .9, 4000);
      if (low) { const bp = filt(v, 'bandpass', 1150, 1.3, v.out); for (let i = 0; i < 4; i++) { const f = i % 2 ? 610 : 815; tone(v, 'square', t + .2 + i * .1, .085, f, .13, .004, { hold: .055, to: bp }); tone(v, 'sawtooth', t + .2 + i * .1, .085, f * 1.012, .09, .004, { hold: .055, to: bp }); } }
    },
    pulse(v, t, ev, sim) { const u = clamp(num(sim?.player?.upg?.light), 0, 4), k = 1 + u * .06; arcs(v, t, .35, .5); smp(v, 'arc', t, .45, .6); nz(v, 'white', t, .025, 'bandpass', 2600, .6, .5, .0008); tone(v, 'sine', t, .75 * k, [165, 44, 33], .95, .003); nz(v, 'pink', t, .7 * k, 'lowpass', [4200, 900, 130], .8, 1, .008); const bp = filt(v, 'bandpass', 900, .7, v.out), am = gainN(v, .6, bp); lfo(v, 'square', [70, 22], .38, am.gain, t, .8 * k); tone(v, 'sawtooth', t, .75 * k, [620, 170, 62], .4, .004, { to: am }); tone(v, 'sawtooth', t, .7 * k, [933, 251, 93], .2, .004, { to: am }); nz(v, 'fizz', t + .1, .9 * k, 'bandpass', [3600, 1800], .5, .55, .03); duck(.55, .2); },
    disrupted(v, t) { t += R(0, .07); const bp = filt(v, 'bandpass', 1100, .7, v.out); let at = 0; for (let i = 0; i < 8; i++) { const d = R(.018, .055); if (chance(.8)) tone(v, chance(.5) ? 'square' : 'sawtooth', t + at, d, chance(.5) ? R(110, 700) : [R(300, 900), R(90, 240)], .24 * (1 - i * .08), .001, { hold: d * .8, to: bp }); at += d + R(.004, .04); } smp(v, 'arc', t, .3, R(.9, 1.3)); smp(v, 'arc', t + .3, .16, R(1.1, 1.5)); tone(v, 'sawtooth', t + .1, .4, [210, 60], .16, .03, { to: bp }); },
    repair(v, t, ev) { const s = ev.station; weld(v, t, s ? .85 : .6, .2); servo(v, t, .3, [130, 240], .09); if (s) weld(v, t + .95, .3, .14); const e = s ? 1.3 : .62; smp(v, 'latch', t + e, .3, .7); smp(v, 'clank', t + e + .06, .32, .7, 3200); hiss(v, t + e + .08, .32, .16); },
    shot(v, t, ev) { (SHOT[ev.kind] || SHOT.bolt)(v, t, ev); },
    kill(v, t, ev) {
      const p = R(.92, 1.1), bf = filt(v, 'lowpass', 1300, 1, v.out), down = (f0, f1, d, g, at = .05) => { const am = gainN(v, .7, bf); lfo(v, 'square', [34, 7], .3, am.gain, t + at, d + .03); tone(v, 'sawtooth', t + at, d, [f0, f0 * .7, f1], g, .02, { to: am, hold: d * .2 }); tone(v, 'sawtooth', t + at, d, [f0 * 1.51, f0 * 1.05, f1 * 1.5], g * .5, .02, { to: am, hold: d * .2 }); };
      if (ev.kind === 'boss') { smp(v, 'scrap', t + .1, .5, .6); smp(v, 'scrap', t + .7, .35, .75, 4000); smp(v, 'hull', t + .5, .6, .7); return; }
      if (ev.kind === 'drone' || ev.kind === 'bit') { const q = ev.kind === 'bit' ? 1.22 : 1; smp(v, 'boom', t, .5, 1.7 * p * q); smp(v, 'clank', t, .4, 1.15 * p * q); smp(v, 'arc', t + .02, .28, 1.1 * p); down(230 * q * p, 42, .42, .2); smp(v, 'scrap', t + R(.1, .16), .24, 1.25 * q * p, 6000); return; }
      const s = ev.kind === 'support', q = s ? .84 : 1; smp(v, 'boom', t, .72, 1.2 * p * q); smp(v, 'clang', t, .26, .7 * p * q, 3600); smp(v, 'tear', t + .03, .34, .7 * p); smp(v, 'hull', t + .02, .5, p * q); down(s ? 118 : 172, 24, s ? 1.15 : .85, .24, .08); smp(v, 'scrap', t + .14, .4, .85 * p * q, 5000); smp(v, 'hull', t + (s ? .62 : .5), .42, .95 * q, 2200); smp(v, 'scrap', t + .55, .2, 1.05 * p, 3600); if (s) hiss(v, t + .2, .9, .22); duck(.7, .1);
    },
    release(v, t, ev) { smp(v, 'latch', t, .4, .75); smp(v, 'clank', t + .05, .34, .95); hiss(v, t + .04, .3, .3); servo(v, t + .06, .3, [150, 420], .12, 1200); if (ev.kind === 'drone') { smp(v, 'hull', t, .5, 1.05); for (let i = 1; i < 3; i++) smp(v, 'clank', t + .05 + i * .11, .28, 1 + i * .06); } },
    alert(v, t, ev, sim) { (ALERT[ev.kind] || ALERT.walker)(v, t, ev.kind === 'boss' ? .7 : 1, ev.kind === 'boss' ? bossVariant(sim) : 0); },
    drone(v, t, ev) { const q = ev.kind === 'bit' ? 1.3 : 1, bp = filt(v, 'bandpass', null, 1.1, v.out); if (ev.dart) { ramp(bp.frequency, t, .72, [700 * q, 2400 * q, 1300]); const am = gainN(v, .7, bp); lfo(v, 'sawtooth', [24, 72], .3, am.gain, t, .74); tone(v, 'sawtooth', t, .7, [130 * q, 330 * q, 590 * q, 380 * q], .3, .2, { to: am, hold: .3 }); tone(v, 'sawtooth', t, .7, [197 * q, 499 * q, 880 * q, 570 * q], .15, .2, { to: am, hold: .3 }); nz(v, 'pink', t + .28, .42, 'bandpass', [700, 2300, 900], .9, .5, .1); } else { ramp(bp.frequency, t, .4, [900, 2100]); tone(v, 'sawtooth', t, .38, [170 * q, 270 * q, 440 * q], .2, .2, { to: bp, hold: .15 }); smp(v, 'latch', t, .14, 1.2); nz(v, 'fizz', t, .4, 'bandpass', [2000, 3600], .7, .3, .25); } },
    ram(v, t) { const p = R(.9, 1.1); smp(v, 'clank', t, .55, .9 * p); smp(v, 'hull', t, .5, 1.3 * p); smp(v, 'arc', t, .22, 1.2); smp(v, 'tear', t + .02, .2, 1.2 * p); },
    enemySwing(v, t, ev) { const p = R(.93, 1.08); if (ev.wind) { servo(v, t, .62, [74 * p, 108 * p, 190 * p], .24, 620); hiss(v, t + .08, .5, .15, [1100, 3000]); smp(v, 'latch', t + .56, .22, .65); smp(v, 'clank', t, .14, .8, 2000); } else { nz(v, 'pink', t, .34, 'bandpass', [280 * p, 1300 * p, 300 * p], .9, 1, .06); servo(v, t, .2, [230 * p, 90 * p], .12, 560); smp(v, 'clank', t + .17, .22, .62 * p, 2000); hiss(v, t + .16, .25, .16); thump(v, t + .02, 95, 48, .22, .28); } },
    lock(v, t, ev) {
      if (ev.kind === 'support') { servo(v, t, .5, [86, 150, 128], .2, 600); smp(v, 'latch', t + .44, .3, .55); smp(v, 'clank', t + .5, .24, .6, 2000); return; }
      const bp = filt(v, 'bandpass', 980, 1.6, v.out), p = R(.95, 1.05); servo(v, t, .28, [120, 210], .08); let at = .04; // ticks accelerate until the aim freezes at .7 s
      for (let i = 0; i < 6; i++) { const f = (430 + i * 26) * p, d = i === 5 ? .16 : .034; tone(v, 'square', t + at, d + .02, f, .15, .002, { hold: d, to: bp }); tone(v, 'sawtooth', t + at, d + .02, f * 1.49, .1, .002, { hold: d, to: bp }); if (i < 5) smp(v, 'latch', t + at, .05, 1.1, 3500); at += .19 - i * .024; }
    },
    bossTell(v, t, ev, sim) { ALERT.boss(v, t, .13, bossVariant(sim)); (TELL[ev.what] || TELL.slam)(v, t); },
    slam(v, t, ev) { const k = clamp(num(ev.r, 2.5) / 2.5, .7, 1.2); smp(v, 'hull', t, 1 * k, .62); smp(v, 'boom', t, .75 * k, .82); tone(v, 'sine', t, 1.15, [88, 31, 24], .95 * k, .003); smp(v, 'clang', t, .22, .46, 1900); smp(v, 'debris', t + .03, .55, .7, 4200); smp(v, 'debris', t + .26, .32, .9, 3400); smp(v, 'concrete', t, .5, .5); hiss(v, t + .35, .6, .16); duck(.35, .4); },
    charge(v, t) { const am = gainN(v, .65, v.out); lfo(v, 'sawtooth', [13, 21], .35, am.gain, t, 1.2); nz(v, 'brown', t, 1.15, 'lowpass', [260, 520, 300], .8, 1.5, .05, { hold: .7, to: am }); growl(v, t, 1.1, { f: [72, 112, 96], parts: [1, 1.5, 2.01], am: .4, amHz: 33, form: [[[420, 760], 1.4, 1], [1700, 3, .3]], g: .55, a: .04, hold: .75 }); for (let i = 0; i < 6; i++) { smp(v, 'foot', t + .05 + i * .17, .6, .7, 1500); smp(v, 'hull', t + .05 + i * .17, .3, 1.05, 1300); } nz(v, 'pink', t, 1, 'bandpass', [500, 1500], .7, .4, .3); },
    chargeHit(v, t) { smp(v, 'hull', t, 1, .74); smp(v, 'boom', t, .6, 1); smp(v, 'clang', t, .3, .52, 2600); smp(v, 'tear', t + .01, .5, .6); tone(v, 'sine', t, .8, [110, 36, 28], .85, .002); smp(v, 'debris', t + .04, .6, .8, 4500); smp(v, 'debris', t + .3, .35, .95, 3600); smp(v, 'scrap', t + .12, .3, .75, 4000); duck(.4, .35); },
    beam(v, t) { nz(v, 'white', t, .04, 'bandpass', 2200, .6, .6, .001); tone(v, 'sine', t, .6, [210, 58, 45], .8, .002); smp(v, 'arc', t, .5, .55); arcs(v, t + .2, 1.4, .24, .8); nz(v, 'pink', t, .35, 'bandpass', [3200, 700], .7, .8, .002); servo(v, t + 1.72, .5, [190, 60], .16, 700); hiss(v, t + 1.74, .7, .22); duck(.5, 1.5); },
    bossDie(v, t) { blast(v, t, 3, 1.05); smp(v, 'boom', t + .16, .75, .66); smp(v, 'boom', t + .55, .4, .95, 3000); smp(v, 'tear', t + .05, .5, .5); smp(v, 'scrap', t + .25, .5, .7); smp(v, 'scrap', t + .9, .32, .85, 4000); smp(v, 'hull', t + .85, .8, .62); smp(v, 'debris', t + 1.1, .3, .7, 3000); tone(v, 'sine', t, 2, [84, 28, 22], .9, .004); nz(v, 'brown', t + .1, 3.2, 'lowpass', [500, 110], .6, .9, .2); duck(.15, 1.6); },
    death(v, t) {
      smp(v, 'boom', t, .7, .95); smp(v, 'clang', t, .24, .5, 2200); smp(v, 'tear', t + .06, .4, .6); const lp = filt(v, 'lowpass', null, 1.1, v.out); ramp(lp.frequency, t, 3.2, [1900, 700, 150]); const am = gainN(v, .75, lp); lfo(v, 'triangle', [30, 5], .25, am.gain, t, 3.3); for (const [k, g] of [[1, .26], [1.503, .13], [2.99, .07]]) tone(v, 'sawtooth', t + .1, 3, [205 * k, 142 * k, 60 * k, 21 * k], g, .1, { to: am, hold: 1.1 });
      servo(v, t + .35, .5, [260, 80], .14); smp(v, 'hull', t + .72, .75, .85); smp(v, 'foot', t + .72, .6, .7); smp(v, 'hull', t + 1.32, .95, .66); smp(v, 'scrap', t + 1.36, .4, .75, 4200); smp(v, 'debris', t + 1.4, .3, .8, 3400); smp(v, 'scrap', t + 2.1, .14, .95, 2600); hiss(v, t + 1.5, 1.8, .22, [2600, 900]); arcs(v, t + .5, 1, .22, .8); smp(v, 'arc', t + 2.7, .15, .7); tone(v, 'sine', t + .1, 3.2, [72, 50, 27], .34, .2, { hold: 1 }); duck(.35, 2.5);
    },
    key(v, t) { smp(v, 'latch', t, .26, 1.05); const lp = filt(v, 'lowpass', 1700, .8, v.out); [392, 523, 392, 698, 587].forEach((f, i) => { const at = t + .06 + i * .062, d = i === 4 ? .13 : .045; tone(v, 'square', at, d + .02, f, .11, .002, { hold: d * .7, to: lp }); tone(v, 'triangle', at, d + .02, f * 2.01, .1, .002, { hold: d * .7, to: lp }); }); nz(v, 'fizz', t + .05, .4, 'bandpass', 2400, .8, .22, .02, { hold: .2 }); smp(v, 'clank', t + .46, .16, 1, 2600); thump(v, t + .46, 110, 66, .1, .2); },
    keySpawn(v, t) { t += .9; const lp = filt(v, 'lowpass', 1300, .8, v.out); for (let i = 0; i < 2; i++) { tone(v, 'triangle', t + i * .24, .2, 523, .16, .004, { hold: .08, to: lp }); tone(v, 'square', t + i * .24, .2, 261.6, .06, .004, { hold: .08, to: lp }); } smp(v, 'latch', t, .16, .8); },
    supply(v, t) { smp(v, 'latch', t, .45, .8); smp(v, 'latch', t + .085, .4, .72); smp(v, 'clank', t + .09, .3, .85); hiss(v, t + .11, .6, .36, [4200, 1500]); grind(v, t + .13, .24, .07, 480); servo(v, t + .11, .26, [110, 200], .1); smp(v, 'hull', t + .37, .36, 1.35, 2600); smp(v, 'clank', t + .37, .2, .7, 2600); },
    stationOn(v, t) { smp(v, 'latch', t, .34, .65); smp(v, 'clank', t + .05, .26, .8, 3000); const lp = filt(v, 'lowpass', null, 1.6, v.out); ramp(lp.frequency, t, 1, [150, 760]); for (const [k, g] of [[1, .22], [2.006, .12]]) tone(v, 'sawtooth', t + .06, 1.7, [32 * k, 50 * k, 50 * k, 50 * k], g, .4, { to: lp, hold: .5 }); servo(v, t + .2, .42, [100, 210, 180], .13); smp(v, 'latch', t + .64, .24, .75); weld(v, t + .72, .32, .14); weld(v, t + 1.14, .2, .11); hiss(v, t + 1.3, .3, .1); },
    buy(v, t, ev) {
      const w = ev.what, p = { armor: .8, weapon: 1, light: 1.2 }[w] || 1; for (let i = 0; i < 6; i++) smp(v, 'latch', t + i * .048, .2 + i * .015, p * (1.05 + i * .035)); servo(v, t, .34, [130 * p, 230 * p], .12); weld(v, t + .3, .24, .13); smp(v, 'clank', t + .58, .5, .78 * p); smp(v, 'hull', t + .58, .4, 1.4 * p, 2600);
      if (w === 'armor') { smp(v, 'hull', t + .6, .5, .95); hiss(v, t + .66, .35, .16); } else if (w === 'weapon') { smp(v, 'clank', t + .74, .4, 1.05); smp(v, 'latch', t + .84, .36, .8); } else if (w === 'light') { nz(v, 'fizz', t + .62, .6, 'bandpass', [1500, 3600], .7, .5, .1); tone(v, 'sawtooth', t + .62, .7, [100, 200, 200], .16, .2, { to: filt(v, 'lowpass', 800, .8, v.out), hold: .2 }); }
    },
    unlock(v, t) { smp(v, 'latch', t, .4, .6); [.05, .19, .33].forEach((o, i) => { smp(v, 'hull', t + o, .62 + i * .1, 1.2 - i * .12, 3200); smp(v, 'clank', t + o, .42, .72 - i * .06); }); servo(v, t + .1, .5, [60, 118, 96], .22, 520); hiss(v, t + .4, .6, .26, [2800, 1100]); },
    doorOpen(v, t) { grind(v, t + .3, .95, .2, 210); servo(v, t + .22, 1.05, [52, 92, 88, 70], .28, 460); nz(v, 'brown', t + .25, 1.05, 'lowpass', 220, .8, .8, .1, { hold: .6 }); for (let i = 0; i < 7; i++) smp(v, 'clank', t + .3 + i * .125, .1, .6 + (i % 2) * .05, 1800); smp(v, 'hull', t + 1.24, .85, .8, 2600); smp(v, 'clank', t + 1.25, .26, .6, 2200); },
    barricadeHit(v, t, ev) { const p = R(.85, 1.15), k = ev.blade ? 1 : .5; smp(v, 'clank', t, .42 * k, .8 * p, 4000); smp(v, 'debris', t, .4 * k, 1.1 * p, 4200); thump(v, t, 150 * p, 60, .12, .4 * k); if (ev.blade) { smp(v, 'tear', t + .01, .36, .85 * p); smp(v, 'hull', t, .35, 1.25 * p); } },
    barricadeBreak(v, t) { smp(v, 'hull', t, .8, .85); smp(v, 'tear', t, .55, .62); smp(v, 'tear', t + .16, .35, .8); smp(v, 'boom', t, .4, 1.3); smp(v, 'scrap', t + .08, .6, .72); smp(v, 'debris', t + .05, .65, .75); smp(v, 'scrap', t + .5, .3, .9, 4500); smp(v, 'hull', t + .55, .35, 1.1, 2200); duck(.6, .3); },
    salvage(v, t, ev) { salN = t - salT < .6 ? Math.min(salN + 1, 9) : 0; salT = t; const p = .86 * pow(2, salN / 14) * R(.98, 1.02); smp(v, 'latch', t, .2, p * 1.15, 6500); smp(v, 'casing', t + .012, .085, p * .9, 5200); if (ev.kind === 'cell') { const bp = filt(v, 'bandpass', 700, .9, v.out); tone(v, 'sawtooth', t + .01, .26, [92 * p, 190 * p, 236 * p], .2, .05, { to: bp, hold: .06 }); smp(v, 'arc', t, .1, 1.5, 6000); } },
    kit(v, t) { smp(v, 'latch', t, .34, .8); hiss(v, t + .04, .26, .2); smp(v, 'clank', t + .15, .28, .9, 3400); thump(v, t + .15, 125, 70, .12, .3); },
    plateWarn(v, t) { const bp = filt(v, 'bandpass', 760, .6, v.out), am = gainN(v, .5, bp); lfo(v, 'square', [9, 24], .45, am.gain, t, 1); smp(v, 'latch', t, .24, .65); tone(v, 'sawtooth', t, .96, [100, 108], .36, .06, { to: am, hold: .8 }); tone(v, 'sawtooth', t, .96, [201, 219], .2, .06, { to: am, hold: .8 }); nz(v, 'fizz', t, .96, 'bandpass', [1700, 3300], .7, .4, .6, { hold: .2 }); },
    plateOn(v, t) { thump(v, t, 160, 56, .2, .45); arcs(v, t, 1.3, .42, .95); const bp = filt(v, 'bandpass', 1100, .5, v.out), am = gainN(v, .6, bp); lfo(v, 'sawtooth', 33, .36, am.gain, t, 1.42); tone(v, 'sawtooth', t, 1.38, 100, .36, .003, { to: am, hold: 1 }); tone(v, 'square', t, 1.38, 200.6, .12, .003, { to: am, hold: 1 }); },
    zap(v, t) { thump(v, t, 200, 52, .18, .5); smp(v, 'arc', t, .65, .8, 5200); smp(v, 'arc', t + .09, .4, 1.1, 5200); const bp = filt(v, 'bandpass', 1300, .5, v.out); tone(v, 'sawtooth', t, .34, [260, 95], .45, .002, { to: bp, hold: .1 }); tone(v, 'square', t, .3, [389, 141], .16, .002, { to: bp, hold: .1 }); },
    jetWarn(v, t) { nz(v, 'pink', t, .9, 'bandpass', [2600, 4000], .8, .4, .3, { hold: .5 }); grind(v, t, .5, .035, 520); for (let i = 0; i < 6; i++) smp(v, 'latch', t + .16 + i * .115, .13, 1.35 + R(-.05, .05)); },
    jetOn(v, t) { nz(v, 'white', t, .03, 'bandpass', 1100, .6, .4, .001); thump(v, t, 115, 40, .4, .5); const am = gainN(v, .75, v.out); lfo(v, 'triangle', R(15, 21), .22, am.gain, t, 1.75); nz(v, 'pink', t, 1.72, 'bandpass', [420, 900, 760, 600], .5, 1.1, .05, { hold: 1.25, to: am }); nz(v, 'brown', t, 1.72, 'lowpass', 360, .7, .9, .05, { hold: 1.2, to: am }); nz(v, 'fizz', t, 1.6, 'bandpass', 1700, .5, .5, .05, { hold: 1 }); },
    burn(v, t) { thump(v, t, 120, 50, .18, .4); nz(v, 'pink', t, .55, 'bandpass', [1300, 500], .6, .85, .01); nz(v, 'fizz', t, .7, 'bandpass', 2600, .5, .9, .02, { hold: .2 }); smp(v, 'clank', t + .02, .16, .8, 2400); },
    turretWarn(v, t) { servo(v, t, .42, [96, 310, 210], .22, 1000); smp(v, 'latch', t + .4, .3, .7); const bp = filt(v, 'bandpass', 860, 1.6, v.out); for (let i = 0; i < 3; i++) { tone(v, 'square', t + .46 + i * .12, .06, 355, .17, .002, { hold: .04, to: bp }); tone(v, 'sawtooth', t + .46 + i * .12, .06, 533, .1, .002, { hold: .04, to: bp }); } },
    turretDie(v, t) { servo(v, t + .1, 1, [260, 130, 34], .22, 700); smp(v, 'tear', t + .05, .4, .75); smp(v, 'scrap', t + .3, .4, .85, 4500); arcs(v, t + .2, .9, .3); smp(v, 'hull', t + .85, .5, 1.1, 2200); },
    reinforce(v, t, ev) { const w = ev.kind === 'walker', lp = filt(v, 'lowpass', 1000, .6, v.out), keep = v.out; v.out = lp; for (let i = 0; i < 2; i++) growl(v, t + i * .55, i ? .8 : .42, { f: w ? [58, 72, 68] : [128, 150, 144], parts: [1, 1.189, 2.01], am: .25, amHz: w ? 23 : 41, form: [[w ? 360 : 620, 1.6, 1], [1200, 3, .4]], g: .62, a: .05 }); v.out = keep; if (w) for (let i = 0; i < 3; i++) smp(v, 'hull', t + .3 + i * .4, .24, .8, 700); },
    advance(v, t) { const lp = filt(v, 'lowpass', null, .8, v.out); ramp(lp.frequency, t, 2.2, [130, 700]); for (const [f, g] of [[36.7, .22], [55, .17], [73.6, .11], [110.4, .06]]) tone(v, 'sawtooth', t, 3, [f, f * 1.003], g, 1.7, { to: lp, hold: .2, det: R(-6, 6) }); nz(v, 'pink', t, 2.8, 'bandpass', [180, 760], .7, .4, 1.7, { hold: .2 }); smp(v, 'hull', t, .32, .7, 900); },
    levelStart(v, t, ev) { const u = pow(2, clamp(num(ev.index), 0, 5) / 24); smp(v, 'hull', t, .8, .62, 1500); smp(v, 'boom', t, .26, .62, 500); tone(v, 'sine', t, 1.7, [74, 34, 29], .55, .004); const lp = filt(v, 'lowpass', null, .8, v.out); ramp(lp.frequency, t, 3.6, [620, 420, 130]); for (const [f, g] of [[36.7, .24], [55, .17], [77.8, .1], [110.3, .06]]) tone(v, 'sawtooth', t + .02, 3.8, [f * u, f * u * .994], g, .5, { to: lp, hold: .9, det: R(-6, 6) }); nz(v, 'pink', t, 3.2, 'bandpass', [620, 190], .7, .34, .35); },
    shipInbound(v, t) { nz(v, 'brown', t, 4.6, 'lowpass', [90, 210, 330], .7, 1, 2.4, { hold: .4 }); tone(v, 'sawtooth', t, 4.4, [44, 52], .13, 2.4, { to: filt(v, 'lowpass', 240, .8, v.out), hold: .5 }); radio(v, t + .5, 1, .16); radio(v, t + 1.75, .7, .13); },
    shipLand(v, t) { smp(v, 'hull', t, 1, .58); smp(v, 'hull', t + .11, .6, .75); thump(v, t, 82, 33, .6, .7); smp(v, 'clank', t + .02, .4, .5, 2400); hiss(v, t + .1, 1.3, .5, [2600, 800]); smp(v, 'debris', t, .3, .8, 2500); smp(v, 'latch', t + .3, .4, .6); servo(v, t + .4, .85, [64, 104, 92], .24, 540); smp(v, 'hull', t + 1.2, .6, 1.05, 2600); duck(.5, .5); },
    shipBoard(v, t) { smp(v, 'metal', t, .3, .8); smp(v, 'latch', t + .2, .34, .7); servo(v, t + .22, .6, [90, 150], .14); radio(v, t + .3, .6, .13); },
    shipLift(v, t) { nz(v, 'pink', t, 3.6, 'lowpass', [380, 2600, 1500, 320], .7, .75, .9, { hold: .7 }); nz(v, 'brown', t, 4.2, 'lowpass', [160, 520, 200], .7, 1.4, .7, { hold: 1 }); smp(v, 'hull', t + .1, .5, .8); smp(v, 'clank', t + .55, .3, .6, 2400); tone(v, 'sine', t, 2.8, [36, 52, 40], .5, .8, { hold: .6 }); servo(v, t, .6, [110, 70], .16); duck(.45, 2); },
    escape(v, t) { const lp = filt(v, 'lowpass', null, .6, v.out); ramp(lp.frequency, t, 6.4, [160, 1050, 700, 140]); [[36.7, .2], [55, .17], [73.4, .15], [110, .1], [164.8, .06], [220.4, .035]].forEach(([f, g], i) => { tone(v, 'sawtooth', t + i * .12, 6.2, [f, f * 1.002], g, 2, { to: lp, hold: 1, det: R(-7, 7) }); }); nz(v, 'pink', t, 6, 'bandpass', [240, 700, 260], .6, .42, 2, { hold: .5 }); tone(v, 'sine', t, 5.5, [30, 41, 36.7], .34, 1.6, { hold: 1 }); smp(v, 'hull', t, .4, .6, 800); },
  };
  /** the two seconds of 'dying': chain of internal detonations under a failing reactor */
  function bossFall(v, t) { smp(v, 'tear', t, .6, .55); smp(v, 'clang', t, .3, .5, 3000); growl(v, t, 2, { f: [92, 74, 46, 24], parts: [1, 1.5, 2.02], am: .45, amHz: [31, 9], form: [[[620, 420, 180], 1.4, 1], [[1500, 700], 2.5, .4]], g: .6, a: .03, hold: 1.1, breath: .5 }); [0, .34, .62, .98, 1.22, 1.5, 1.7].forEach((o, i) => { smp(v, 'boom', t + o + R(0, .05), .34 + i * .05, 1.6 - i * .09); if (i % 2) smp(v, 'scrap', t + o + .08, .22, 1); }); arcs(v, t + .1, 1.8, .3, .8); duck(.5, 1.8); }
  /** speech rhythm without words: band-limited static with moving formants */
  function radio(v, t, d, g, to = v.out) { const hp = filt(v, 'highpass', 420, .7, to), lp = filt(v, 'lowpass', 2100, .9, hp); nz(v, 'white', t, d + .16, 'bandpass', 1500, .5, g * .5, .004, { hold: d, to: lp }); const f0 = R(92, 128); for (let at = .06; at < d - .05;) { const s = R(.06, .17), a = R(350, 760), b = R(1000, 1900), bp = filt(v, 'bandpass', a, 4, lp), bq2 = filt(v, 'bandpass', b, 5, lp), o = { hold: s * .5, to: bp }; tone(v, 'sawtooth', t + at, s, [f0 * R(.9, 1.2), f0 * R(.8, 1.1)], g * 1.7, .015, o); tone(v, 'sawtooth', t + at, s, f0 * 1.5, g * 1.1, .015, { hold: s * .5, to: bq2 }); at += s + (chance(.25) ? R(.08, .2) : R(.01, .05)); } nz(v, 'white', t + d + .1, .05, 'bandpass', 1300, .7, g * 1.2, .001, { to: lp }); }
  const bossVariant = sim => { for (const e of sim?.enemies || []) if (e && e.kind === 'boss') return e.variant | 0; return num(sim?.district) >= 5 ? 1 : 0; };
  /** big events push the ambience down for a moment */
  function duck(to, hold) { to = 1 - (1 - to) * evAtt; const g = M.duck.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(to, now, .02); g.setTargetAtTime(1, now + .06 + hold, .5); }

  /** [pan, attenuation, distance] relative to the player; screen right is (+x, -z) */
  function place(x, z, sim, floor, near = 2, roll = 6.5) { const p = sim?.player; if (!p || !Number.isFinite(x + z + p.x + p.z)) return [0, 1, 0]; const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), k = Math.max(0, d - near) / roll; return [clamp((dx - dz) * Math.SQRT1_2 / 9, -1, 1) * .78, Math.max(floor, 1 / (1 + k * k)), d]; }

  // ---------------------------------------------------------------- ambience: one bed per district, crossfaded
  function makeAmbient(theme) {
    const T = THEMES[theme], now = ctx.currentTime, v = { nodes: [], src: [], end: Infinity, out: null, key: theme, T, spots: [], drone: null }; v.out = add(v, ctx.createGain()); v.out.gain.setValueAtTime(0, now); v.out.gain.linearRampToValueAtTime(1, now + 3); v.out.connect(M.amb);
    const O = (type, f, g, to) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.type = type; o.frequency.value = f; o.detune.value = R(-4, 4); o.connect(gainN(v, g, to)); o.start(); };
    const N = (name, type, f, q, g, rate = 1) => { const s = add(v, ctx.createBufferSource()), b = B[name][0]; v.src.push(s); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const e = gainN(v, g, v.out), fl = filt(v, type, f, q, e); s.connect(fl); s.start(now, rng.next() * b.duration); return { e: e.gain, f: fl.frequency }; };
    const LFO = (f, depth, param, type = 'sine') => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.type = type; o.frequency.value = f * R(.9, 1.1); o.connect(gainN(v, depth, param)); o.start(); };
    // the ominous drone: beating low saws under a slowly breathing filter
    v.drone = gainN(v, 1, v.out); const g = gainN(v, T.drone, v.drone), lp = filt(v, 'lowpass', T.lp, 1, g); LFO(.041, T.lp * .4, lp.frequency); LFO(.067, T.drone * .3, g.gain); O('sawtooth', T.root, .34, lp); O('sawtooth', T.root * 1.009, .3, lp); O('sawtooth', T.root * 2 * T.second, .16, lp); O('sine', T.root * 1.5, .5, lp); O('triangle', T.root * 4.03, .14, lp);
    if (theme === 'docks') { const a = N('pink', 'bandpass', 520, .9, .06); LFO(.21, .035, a.e); LFO(.13, 200, a.f); const b = N('brown', 'bandpass', 190, 1.2, .1); LFO(.29, .07, b.e); const w = N('pink', 'bandpass', 900, .5, .016); LFO(.06, .009, w.e); }
    if (theme === 'industrial') { const a = N('brown', 'bandpass', 170, .8, .12); LFO(.82, .07, a.e); const b = N('pink', 'bandpass', 1500, .8, .018); LFO(.41, .013, b.e); const e = gainN(v, .02, v.out), l = filt(v, 'lowpass', 340, .8, e); O('sawtooth', 49.6, .6, l); O('square', 99, .2, l); v.pump = now + 1; }
    if (theme === 'residential') { const a = N('pink', 'bandpass', 430, 2, .1); LFO(.083, 190, a.f); LFO(.061, .055, a.e); const b = N('pink', 'bandpass', 980, 6, .05); LFO(.11, 320, b.f); LFO(.073, .04, b.e); }
    if (theme === 'commercial') { const e = gainN(v, .02, v.out), bp = filt(v, 'bandpass', 1500, .8, e); O('sawtooth', 120, .7, bp); O('sawtooth', 100.4, .3, bp); LFO(.31, .009, e.gain); LFO(6.7, .006, e.gain, 'square'); N('fizz', 'bandpass', 2600, .6, .02); const a = N('pink', 'bandpass', 380, 1.4, .06); LFO(.07, 150, a.f); LFO(.05, .03, a.e); }
    if (theme === 'cbd') { const a = N('brown', 'bandpass', 150, 1, .2); LFO(.057, 60, a.f); LFO(.071, .09, a.e); const b = N('pink', 'bandpass', 310, 3.5, .1); LFO(.047, 120, b.f); LFO(.083, .055, b.e); }
    if (theme === 'military') { const e = gainN(v, .05, v.out), l = filt(v, 'lowpass', 190, 1, e); O('sawtooth', 38, .6, l); O('sawtooth', 43.4, .5, l); LFO(6.3, .014, e.gain); LFO(.09, .02, e.gain); const a = N('brown', 'bandpass', 110, .8, .14); LFO(.12, .06, a.e); const s = N('white', 'bandpass', 1500, .7, .006); LFO(.17, .004, s.e); }
    for (const [name, a, b] of T.spots) v.spots.push({ name, a, b, next: now + R(a * .4, b * .8) }); return v;
  }
  function fadeAmbient(sec) { if (!amb) return; const now = ctx.currentTime, g = amb.out.gain, x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); g.linearRampToValueAtTime(0, now + sec); amb.end = now + sec + .05; for (const s of amb.src) s.stop(amb.end); dying.push(amb); amb = null; }
  const spot = (g, pan, wet, dry = true) => voice(dry ? M.amb : null, 0, g, R(-pan, pan), wet);
  const SPOT = {
    __proto__: null,
    lap(t) { const v = spot(R(.35, 1), .8, .2); if (!v) return; const d = R(.7, 1.5); nz(v, 'pink', t, d, 'bandpass', [300, R(650, 1000), 340], 1.1, .16, d * .35); for (let i = 0; i < 4; i++) { const f = R(170, 420); tone(v, 'sine', t + d * R(.3, .8), R(.06, .13), [f, f * R(1.4, 2)], R(.015, .045), .03); } },
    clank(t) { const v = spot(R(.4, 1), .8, .8, false); if (!v) return; const p = R(.45, .8); smp(v, 'clank', t, .3, p, 1500); if (chance(.5)) smp(v, 'clank', t + R(.2, .6), .12, p * 1.05, 1200); if (chance(.4)) smp(v, 'hull', t, .16, .7, 500); },
    groan(t) { const v = spot(R(.5, 1), .7, .8, false); if (!v) return; const d = R(2, 3.8), f = R(74, 130), b = R(.8, 1.3), e = gainN(v, 0, v.out); env(e.gain, t, d, .5, d * .3, d * .25); for (const [k, g] of [[1, 1], [2.31, .6], [3.87, .3]]) { const bp = filt(v, 'bandpass', null, 20, gainN(v, g, e)); ramp(bp.frequency, t, d, [f * k, f * k * b, f * k * .92]); nz(v, 'brown', t, d, 'lowpass', 1500, .5, 1, d * .2, { to: bp, hold: d * .3 }); tone(v, 'sawtooth', t, d, [f * .5, f * .5 * b, f * .46], .14, d * .3, { to: bp, hold: d * .2 }); } },
    foghorn(t) { const v = spot(R(.6, 1), .6, .7); if (!v) return; const lp = filt(v, 'lowpass', 330, .9, v.out); for (let i = 0; i < 2; i++) for (const [k, g] of [[1, .09], [1.005, .07], [1.5, .03]]) tone(v, 'sawtooth', t + i * 3.1, 2.3, [73 * k, 71.5 * k, 69 * k], g, .35, { to: lp, hold: 1.2 }); },
    steam(t) { const v = spot(R(.4, 1), .8, .4); if (!v) return; const d = R(.7, 2.2); nz(v, 'pink', t, d, 'bandpass', [2700, 1700], .6, .13, .05, { hold: d * .5 }); smp(v, 'latch', t, .06, .6, 1500); },
    siren(t) { const v = spot(R(.5, 1), .7, .7); if (!v) return; const lp = filt(v, 'lowpass', 720, .6, v.out), e = gainN(v, 0, lp); env(e.gain, t, 9, 1, 2, 4); tone(v, 'sawtooth', t, 9, [210, 395, 405, 240, 390, 400, 190], .035, 1, { to: e, hold: 7 }); tone(v, 'triangle', t, 9, [211, 397, 406, 241, 391, 402, 191], .05, 1, { to: e, hold: 7 }); },
    sheet(t) { const v = spot(R(.35, 1), .85, .4); if (!v) return; const n = rng.int(2, 6), p = R(.6, .9); let at = t; for (let i = 0; i < n; i++) { smp(v, 'clank', at, R(.04, .12), p * R(.95, 1.05), 1500); nz(v, 'pink', at, .12, 'bandpass', 300 * p, 3, .12, .01); at += R(.09, .34); } },
    flick(t) { const v = spot(R(.4, 1), .8, .25); if (!v) return; const bp = filt(v, 'bandpass', 1700, .9, v.out); let at = t; for (let i = rng.int(2, 6); i > 0; i--) { const d = R(.03, .13); tone(v, 'sawtooth', at, d, 120, .13, .002, { to: bp, hold: d * .6 }); at += d + R(.02, .14); } smp(v, 'arc', t, .09, R(1, 1.5), 4500); },
    glass(t) { const v = spot(R(.3, 1), .85, .5); if (v) smp(v, 'glass', t, .07, R(.75, 1.15), 5200); },
    artillery(t) { const v = spot(R(.5, 1), .8, .35); if (!v) return; let at = t; for (let i = rng.int(1, 4); i > 0; i--) { smp(v, 'boom', at, .34, R(.5, .7), R(170, 300)); tone(v, 'sine', at, 1, [58, 32], .13, .02); at += R(.35, 1.3); } },
    radio(t) { const v = spot(R(.4, 1), .7, .3); if (v) radio(v, t, R(.7, 2), .06); },
  };

  // ---------------------------------------------------------------- continuous control (20 Hz)
  function control(now, dt, sim) {
    const p = sim?.player || null, lvl = sim?.level || null, phase = sim?.phase, alive = !!p && p.state !== 'dead' && phase !== 'dead', aboard = !!p?.hidden, up = alive && !aboard; ctlN++;
    if (lvl !== levelRef) { levelRef = lvl; lastAim = null; const th = lvl?.def?.theme; if (th && THEMES[th]) { if (amb?.key !== th) { fadeAmbient(3); amb = makeAmbient(th); glide(M.rev.gain, amb.T.wet * .8, 1.2); } } else fadeAmbient(1.5); }
    if (amb) { for (const s of amb.spots) if (now >= s.next) { s.next = now + R(s.a, s.b); SPOT[s.name](now + .01); } if (amb.pump && now >= amb.pump - .1) { const v = voice(M.amb, 0, .9, -.3, .3), t = Math.max(now, amb.pump); if (v) { thump(v, t, 66, 36, .32, .14); smp(v, 'hull', t, .09, .7, 600); smp(v, 'clank', t + .6, .03, .7, 900); } amb.pump = t + 1 / .82; } }

    // nearest rotors, boss, awareness
    const es = sim?.enemies; let a = null, b = null, da = 1e9, db = 1e9, boss = null, aware = 0;
    if (p && es) for (let i = 0; i < es.length; i++) { const e = es[i]; if (!e || e.dead) continue; const d = hyp(e.x - p.x, e.z - p.z); if (e.kind === 'boss') boss = e; if (e.aware && d < 14) aware++; if (e.kind !== 'drone' && e.kind !== 'bit') continue; if (d < da) { b = a; db = da; a = e; da = d; } else if (d < db) { b = e; db = d; } }
    const [r0, r1] = M.rotor; if ((a && a.id === r1.id) || (b && b.id === r0.id)) { const x = a; a = b; b = x; } rotor(r0, a, sim, now); rotor(r1, b, sim, now);
    const want = !up ? 0 : boss?.aware ? 1 : Math.min(.7, aware * .18); tension += (want - tension) * (want > tension ? .04 : .012); if (amb) glide(amb.drone.gain, .85 + tension * .9, .5);

    // the pilot's mech
    if (up) { if (lastAim !== null && dt > .001) turnRate += (Math.abs(angDiff(lastAim, num(p.aim))) / dt - turnRate) * .55; lastAim = num(p.aim); } else turnRate = 0;
    const spd = up ? clamp(num(p.spd) / 3.65, 0, 1.3) : 0, walk = p?.state === 'dash' ? .25 : spd, gait = Math.sin(num(p?.gait) / .95 * TAU), pulse = p ? clamp(num(p.pulse), 0, 1) : 0, light = p ? clamp(num(p.upg?.light), 0, 4) : 0, charging = p?.state === 'pulse' && num(p.p) < .32 ? 1 : 0;
    setLoop(M.legs, walk > .12 ? .012 + walk * .03 : 0, .07); const lf = (74 + walk * 62) * (1 + gait * .16); glide(M.legs.o[0].frequency, lf, .05); glide(M.legs.o[1].frequency, lf * 1.507, .05); glide(M.legs.f.frequency, 560 + walk * 420 + gait * 130, .05); glide(M.legs.h.gain, .16 + Math.max(0, -gait) * .3, .04);
    const w = clamp((turnRate - .35) / 4, 0, 1.4); setLoop(M.torso, up && w > 0 ? .012 + w * .042 : 0, .05); const tf = 150 + w * 130; glide(M.torso.o[0].frequency, tf, .06); glide(M.torso.o[1].frequency, tf * 2.98, .06); glide(M.torso.f.frequency, 800 + w * 620, .06);
    setLoop(M.hum, up ? .008 * (1 + light * .3) * (1 + pulse * 3 + charging * 4) : 0, charging || pulse > .1 ? .04 : .25); const hf = 1 + charging * .5 + pulse * .12; glide(M.hum.o[0].frequency, 100 * hf, .07); glide(M.hum.o[1].frequency, 200.4 * hf, .07); glide(M.hum.o[2].frequency, 300.9 * hf, .07);

    if (ctlN % 5 === 1) { let g = 0, x = 0; const ls = p && lvl?.lamps; if (ls) for (let i = 0; i < ls.length; i++) { const q = ls[i]; if (q.kind !== 'fire') continue; const [pan, , d] = place(q.x, q.z, sim, 0); if (d > 11) continue; const k = 1 / (1 + (d / 2.6) ** 2); g += k; x += k * pan; } fireG = Math.min(1, g); fireP = g ? x / g : 0; } setLoop(M.fire, aboard ? 0 : fireG * .2, .25, fireP);

    if (boss) { const [pan, att] = place(boss.x, boss.z, sim, 0), st = boss.state, dying = st === 'dying' ? 1 : 0, run = clamp(num(boss.spd) / 6, 0, 1); setLoop(M.boss, boss.aware ? att * (.16 + run * .12) : att * .05, .2, pan); const bf = (boss.variant ? 27 : 33) * (1 + run * .7 - dying * .5 * num(boss.p)); glide(M.boss.o[0].frequency, bf, .12); glide(M.boss.o[1].frequency, bf * 1.507, .12); glide(M.boss.lfo.frequency, 7 + run * 9, .12); setLoop(M.beam, st === 'beam' ? .3 * Math.max(.45, att) : 0, .03, pan * .6); } else { setLoop(M.boss, 0, .25); setLoop(M.beam, 0, .05); }

    const s = sim?.ship || null; if (s && p) {
      const y = Math.max(0, num(s.y)), [pan] = place(s.x, s.z, sim, 0), d = aboard ? y * .75 : hyp(num(s.x) - p.x, num(s.z) - p.z, y * 1.3), c = 1 / (1 + (Math.max(0, d - 2) / 7) ** 2), idle = s.phase === 'landed' ? Math.min(1, num(s.t) / 1.6) : 0, lift = s.phase === 'liftoff' ? Math.min(1, num(s.t) / 1.2) : 0, th = s.phase === 'inbound' ? .75 : s.phase === 'landed' ? .75 - idle * .5 : .25 + lift * .75;
      setLoop(M.ship, phase === 'escaped' ? .035 : th * c * .5, .2, aboard ? 0 : pan * .7); glide(M.ship.lp.frequency, 130 + th * 330, .15); glide(M.ship.jf.frequency, 420 + th * 760, .15); glide(M.ship.jet.gain, .1 + th * .7, .15); glide(M.ship.o[0].frequency, 34 + th * 22, .2); glide(M.ship.o[1].frequency, 34.7 + th * 22.5, .2); glide(M.ship.t[0].frequency, 420 + th * 640, .3); glide(M.ship.t[1].frequency, 633 + th * 962, .3);
    } else setLoop(M.ship, 0, .4);
  }
  function rotor(r, e, sim, now) {
    if (!e) { setLoop(r, 0, .08); r.id = 0; return; } const [pan, att, d] = place(e.x, e.z, sim, 0, 1.2, 3.6), k = e.kind === 'bit' ? 1.42 : 1, s = clamp(num(e.spd) / 5, 0, 1.8), bad = e.state === 'recoil' || e.state === 'stagger'; const f = (84 + (num(e.seed) % 17)) * k * (1 + s * .3 + (e.state === 'dart' ? .3 : 0)) * (bad ? R(.55, 1.25) : 1), tc = bad ? .015 : .07;
    setLoop(r, d > 13 ? 0 : att * .095 * (bad && chance(.35) ? .25 : 1), r.id === e.id ? .07 : .12, pan); r.id = e.id; glide(r.o[0].frequency, f, tc); glide(r.o[1].frequency, f * 2.03, tc); glide(r.o[2].frequency, f * 9.1, tc); glide(r.lfo.frequency, 19 + s * 14 + Math.sin(now * 3 + num(e.id)) * 2, .1);
  }

  // ---------------------------------------------------------------- lifecycle
  const live = () => ready && !muted && (injected || ctx.state === 'running');
  const wake = () => { if (!injected && ctx && !muted && !held && !document.hidden) return ctx.resume().catch(() => {}); };
  const sleep = () => { if (ctx && !injected) ctx.suspend().catch(() => {}); };
  /** renders the sample sets in short timer slices (all at once for an offline context), then switches the engine on */
  function prepare() {
    B = Object.create(null); const jobs = []; for (const name in RENDER) { B[name] = []; for (let i = 0; i < RENDER[name][0]; i++) jobs.push(() => B[name].push(RENDER[name][1](i))); } jobs.push(() => { M.conv.buffer = impulse(2.5); }, buildLoops);
    return new Promise(done => { let i = 0; const slice = () => { if (!ctx) return done(); const t = performance.now(); try { do jobs[i++](); while (i < jobs.length && (injected || performance.now() - t < 5)); } catch (e) { fault(e); return done(); } if (i < jobs.length) setTimeout(slice, 0); else { ready = true; done(); } }; if (injected) slice(); else setTimeout(slice, 0); });
  }
  async function enable() {
    try {
      if (muted) setMuted(false);
      if (!ctx) { if (injected) ctx = opts.context; else { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return false; ctx = new C({ latencyHint: 'interactive' }); document.addEventListener('visibilitychange', L = () => { if (document.hidden) sleep(); else wake(); }); } sr = ctx.sampleRate; buildMixer(); if (held) sleep(); readyP = prepare(); }
      const r = wake(); await readyP; if (r) await Promise.race([r, new Promise(f => setTimeout(f, 800))]); // resume() stays pending without a user gesture
      return live();
    } catch { faults++; return false; }
  }
  function setMuted(m) { if (m === muted) return; muted = m; if (!ctx) return; const now = ctx.currentTime, g = M.master.gain; g.cancelScheduledValues(now); g.setTargetAtTime(m ? 0 : 1, now, .03); clearTimeout(suspendTimer); if (m) suspendTimer = setTimeout(() => { if (muted) sleep(); }, 300); else wake(); }

  return {
    get enabled() { return !!ctx && !muted; },
    get context() { return ctx; },
    enable,
    toggle() { if (ctx && !muted) setMuted(true); else enable(); return !!ctx && !muted; },
    /** freeze every sound while the game is paused */
    setPaused(v) { held = !!v; if (held) sleep(); else wake(); },
    onEvent(ev, sim) {
      if (!ev || !live()) return; const c = CFG[ev.type]; if (!c) return;
      try {
        const now = ctx.currentTime, key = PER_KIND[ev.type] ? ev.type + ev.kind + ev.owner : ev.type; if (now - (last.get(key) ?? -9) < c[0] && !(ev.kind === 'rocket' && ev.type === 'shot')) return;
        const [pan, att, d] = place(ev.x, ev.z, sim, c[5]); if (att < .05) return; last.set(key, now); evAtt = att;
        const v = voice(M.sfx, c[1], c[2] * att, pan, c[3] * (1 + Math.min(1.5, d * .1)), c[4], d > 4.5 ? Math.max(900, 15000 * exp(-(d - 4.5) / 5)) : 0); if (v) S[ev.type](v, now + .003, ev, sim);
      } catch (e) { fault(e); }
    },
    update(dt, t, sim) { if (!live()) return; try { acc += clamp(num(dt), 0, .25); const now = ctx.currentTime; if (now < nextCtl) return; nextCtl = now + .048; sweepVoices(now); control(now, acc, sim); acc = 0; } catch (e) { fault(e); } },
    /** debug/test: size of the live graph */
    stats() { let nodes = amb ? amb.nodes.length : 0; for (const v of voices) nodes += v.nodes.length; for (const v of dying) nodes += v.nodes.length; return { ready, voices: voices.length, dying: dying.length, nodes, tension, ambient: amb?.key || null, faults, loops: M && ready ? [M.hum, M.legs, M.torso, M.fire, M.beam, M.ship, M.boss, ...M.rotor].filter(l => l.on).length : 0, types: Object.keys(CFG) }; },
    dispose() { clearTimeout(suspendTimer); if (L) document.removeEventListener('visibilitychange', L); if (ctx) { for (const v of [...voices, ...dying, ...(amb ? [amb] : [])]) { for (const s of v.src) s.stop(); dropNodes(v); } M.master.disconnect(); if (!injected) ctx.close().catch(() => {}); } ctx = amb = L = null; ready = false; voices = []; dying = []; },
  };
}
