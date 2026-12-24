// Everything that is made of noise, metal or many partials is rendered once into small buffers (pure JS, a few ms each).
// One-shots come in sets of variations; loops are exactly periodic (tones with whole cycles, noise filtered as a ring), so they have no seam.
import { TAU, clamp } from './data.js';

const { pow, exp, sin, cos, tan, abs, min, max, floor, round, tanh, sqrt, PI } = Math;
export const hz = m => 440 * pow(2, (m - 69) / 12);
/** track through equally spaced points: exponential for pitches, linear for levels */
const exT = p => typeof p === 'number' ? () => p : u => { const n = p.length - 1, x = clamp(u, 0, 1) * n, i = min(n - 1, floor(x)); return p[i] * pow(p[i + 1] / p[i], x - i); };
const liT = p => typeof p === 'number' ? () => p : u => { const n = p.length - 1, x = clamp(u, 0, 1) * n, i = min(n - 1, floor(x)); return p[i] + (p[i + 1] - p[i]) * (x - i); };

export function createSamples(rng, ctx) {
  const sr = ctx.sampleRate, R = (a, b) => rng.range(a, b), chance = p => rng.next() < p, wh = () => rng.next() * 2 - 1, P = (a = .94, b = 1.06) => R(a, b);
  const blank = sec => new Float32Array(floor(sec * sr));
  const toBuffer = (...ch) => { const b = ctx.createBuffer(ch.length, ch[0].length, sr); ch.forEach((d, i) => b.copyToChannel(d, i)); return b; };

  // ---------------------------------------------------------------- one-shot building blocks (times in seconds)
  /** saturate, remove DC, normalise to `peak`, fade the end; several channels keep their balance */
  function finish(chs, peak = .95, drive = 0) {
    if (!Array.isArray(chs)) chs = [chs]; let m = 1e-9; for (const d of chs) for (let i = 0; i < d.length; i++) m = max(m, abs(d[i]));
    const k0 = drive / m, a = 1 - TAU * 14 / sr; m = 1e-9;
    for (const d of chs) { let x1 = 0, y = 0; for (let i = 0; i < d.length; i++) { const x = drive ? tanh(d[i] * k0) : d[i]; y = a * (y + x - x1); x1 = x; d[i] = y; m = max(m, abs(y)); } }
    for (const d of chs) { const n = d.length, f = min(n >> 2, floor(.04 * sr)), h = min(24, n); for (let i = 0; i < n; i++) d[i] *= peak / m; for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; for (let i = 0; i < h; i++) d[i] *= i / h; }
    return toBuffer(...chs);
  }
  /** sine whose pitch falls fast, decaying to -54 dB */
  function sweep(d, at, dur, f0, f1, amp, pk = .16, a = .0008) { const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0), A = a * sr; let ph = 0; for (let i = 0; i < n; i++) { ph += TAU * (f1 + (f0 - f1) * exp(-i / (N * pk))) / sr; d[i0 + i] += sin(ph) * amp * exp(-6.2 * i / N) * min(1, i / A); } }
  /** noise through a sweeping two-pole lowpass and a one-pole highpass; roll = slow random swelling (rolling thunder) in Hz */
  function burst(d, at, dur, amp, lp0, lp1 = lp0, hp = 30, k = 6, a = .0004, roll = 0) {
    const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0), A = max(1, a * sr), h = 1 - exp(-TAU * hp / sr), rn = roll ? floor(sr / roll) : 0; let c = 0, y1 = 0, y2 = 0, l = 0, r0 = 1, r1 = R(.3, 1), g = 1;
    for (let i = 0; i < n; i++) { if (!(i & 15)) { c = 1 - exp(-TAU * min(lp0 * pow(lp1 / lp0, i / N), sr * .45) / sr); if (rn) { const u = (i % rn) / rn; g = r0 + (r1 - r0) * u * u * (3 - 2 * u); } } if (rn && i % rn === rn - 1) { r0 = r1; r1 = pow(rng.next(), 1.4) * 1.1 + .12; } y1 += (wh() - y1) * c; y2 += (y1 - y2) * c; l += (y2 - l) * h; d[i0 + i] += (y2 - l) * amp * g * exp(-k * i / N) * min(1, i / A); }
  }
  /** resonant noise band: f and level are tracks */
  function band(d, at, dur, amp, f, q, env = [0, 1, 0]) {
    const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0), F = exT(f), E = liT(env), k = 1 / q; let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0, e = E(0), de = 0;
    for (let i = 0; i < n; i++) { if (!(i & 15)) { const g = tan(PI * min(F(i / N), sr * .45) / sr); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; de = (E((i + 16) / N) - e) / 16; } const v3 = wh() - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; e += de; d[i0 + i] += v1 * k * amp * e; }
  }
  const blep = (p, w) => p < w ? (p /= w, p + p - p * p - 1) : p > 1 - w ? (p = (p - 1) / w, p * p + p + p + 1) : 0;
  const WAVE = { sine: p => sin(p * TAU), saw: (p, w) => 2 * p - 1 - blep(p, w), square: (p, w) => (p < .5 ? 1 : -1) + blep(p, w) - blep((p + .5) % 1, w), tri: p => 1 - 4 * abs(p - .5) };
  function osc(d, at, dur, type, f, amp, env = [0, 1, .5, .2, 0], am = 0, amHz = 20) { const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0), F = exT(f), E = liT(env), W = WAVE[type]; let p = rng.next(), w = 0, e = E(0), de = 0; for (let i = 0; i < n; i++) { if (!(i & 15)) { w = F(i / N) / sr; de = (E((i + 16) / N) - e) / 16; } p += w; e += de; if (p >= 1) p -= 1; d[i0 + i] += W(p, w) * amp * e * (am ? 1 - am * (.5 + .5 * sin(TAU * amHz * i / sr)) : 1); } }
  /** one period with the harmonics from a to b, level(h) */
  const table = (a, b, level) => { const t = new Float32Array(2049); for (let h = a; h <= b; h++) { const g = level(h), w = TAU * h / 2048, ph = rng.next() * TAU; for (let i = 0; i <= 2048; i++) t[i] += sin(w * i + ph) * g; } return t; };
  const look = (t, p) => { const x = p * 2048, i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };
  function wave(d, at, dur, t, f, amp, env) { const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0), E = liT(env), w = f / sr; let p = rng.next(), e = E(0), de = 0; for (let i = 0; i < n; i++) { if (!(i & 15)) de = (E((i + 16) / N) - e) / 16; e += de; p += w; if (p >= 1) p -= 1; d[i0 + i] += look(t, p) * amp * e; } }
  const PLATE = [1, 1.51, 2.16, 2.83, 3.42, 4.37, 5.61, 6.9, 8.7, 11.2];
  /** inharmonic mode set of a struck metal object: [Hz, amplitude, t60] */
  const plate = (f, t60, n = 8, tilt = .3) => PLATE.slice(0, n).map((k, i) => [f * k * R(.95, 1.05), R(.55, 1) / (1 + i * tilt), t60 / (1 + i * .42) * R(.8, 1.15)]);
  function ring(d, at, modes, amp, p = 1) { const i0 = floor(at * sr); for (const [f0, g, t60] of modes) { const f = f0 * p; if (f > sr * .42) continue; const w = TAU * f / sr, r = pow(10, -3 / (t60 * sr)), c = 2 * r * cos(w), r2 = r * r, n = min(floor(t60 * sr), d.length - i0); let y1 = 0, y2 = -amp * g * sin(w) / r; for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; d[i0 + i] += y; y2 = y1; y1 = y; } } }
  function grain(d, at, dur, amp, lp) { const i0 = floor(at * sr), N = dur * sr, n = min(floor(N), d.length - i0); let y = 0; for (let i = 0; i < n; i++) { const k = 1 - i / N; y += (wh() - y) * lp; d[i0 + i] += y * amp * k * k * min(1, i / 6); } }
  /** stones, plates and splinters coming down: n pieces between t0 and t1, thinning out */
  function rubble(d, t0, t1, n, amp, lo = 200, hi = 900, metal = 0) { for (let i = 0; i < n; i++) { const k = pow(rng.next(), 1.35), at = t0 + k * (t1 - t0), g = (1 - k * .8) * R(.15, 1) * amp; if (at > d.length / sr - .05) continue; if (chance(metal)) ring(d, at, plate(R(lo, hi) * 1.6, R(.05, .2), 5, .25), g * .32); else { grain(d, at, R(.004, .022), g, R(.1, .5)); if (chance(.45)) { const f = R(lo, hi); sweep(d, at, R(.02, .06), f, f * .65, g * .5, .4); } } } }

  // ---------------------------------------------------------------- loops
  /** o = periodic building blocks for a ring of `sec` seconds; the result is levelled to an RMS of .2 */
  function loop(sec, fn, drive = 0) {
    const n = floor(sec * sr), d = new Float32Array(n), qf = f => max(1, round(f * sec)) / sec;
    const slow = (rate, depth) => { const m = max(3, round(rate * sec)), v = Array.from({ length: m }, () => rng.next()); return i => { const x = i / n * m, j = floor(x) % m, u = x - floor(x), a = v[j], b = v[(j + 1) % m]; return 1 - depth + depth * (a + (b - a) * u * u * (3 - 2 * u)); }; };
    const sq = (f, depth) => { const w = TAU * qf(f) / sr; return i => 1 - depth * (.5 + .5 * sin(w * i)); };
    const o = {
      d, n, slow, sq,
      tone(type, f, amp, am, fm) { const W = WAVE[type], w0 = qf(f) / sr, a = fm ? fm[1] : 0, fw = fm ? TAU * qf(fm[0]) / sr : 0, p0 = rng.next(); for (let i = 0; i < n; i++) { let p = p0 + w0 * i + (a ? a * sin(fw * i) : 0); p -= floor(p); d[i] += W(p, w0) * amp * (am ? am(i) : 1); } },
      wave(t, f, amp, am) { const w = qf(f) / sr; let p = rng.next(); for (let i = 0; i < n; i++) { p += w; if (p >= 1) p -= 1; d[i] += look(t, p) * amp * (am ? am(i) : 1); } },
      noise(f, q, amp, am, low) { const x = new Float32Array(n), k = 1 / q, g = tan(PI * min(f, sr * .45) / sr), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2; for (let i = 0; i < n; i++) x[i] = wh(); let s1 = 0, s2 = 0; for (let r = 0; r < 2; r++) for (let i = r ? 0 : max(0, n - 12000); i < n; i++) { const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; if (r) d[i] += (low ? v2 : v1 * k) * amp * (am ? am(i) : 1); } },
      /** adds a one-shot at `at` seconds, wrapping round the end */
      put(at, len, draw) { const s = blank(len); draw(s); const i0 = floor(at * sr); for (let i = 0; i < s.length; i++) d[(i0 + i) % n] += s[i]; },
    };
    fn(o); let mean = 0, m = 1e-9; for (let i = 0; i < n; i++) { mean += d[i] / n; m = max(m, abs(d[i])); } let e = 0, m2 = 0; for (let i = 0; i < n; i++) { d[i] = drive ? tanh((d[i] - mean) / m * drive) : d[i] - mean; e += d[i]; } e /= n; let q = 0; for (let i = 0; i < n; i++) { d[i] -= e; q += d[i] * d[i]; } const k = .2 / sqrt(q / n + 1e-12); for (let i = 0; i < n; i++) m2 = max(m2, abs(d[i] *= k)); if (m2 > .98) for (let i = 0; i < n; i++) d[i] *= .98 / m2;
    return toBuffer(d);
  }
  const coloured = (sec, brown) => loop(sec, ({ d, n }) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = wh(); let a = 0, b = 0, c = 0; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const w = x[i]; if (brown) { a = a * .997 + w * .06; d[i] = a; } else { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; d[i] = a + b + c + w * .1848; } } });

  // ---------------------------------------------------------------- explosions: crack, body, falling sub, rolling tail, debris
  const BOOM = [
    { len: 1.1, crack: 2.3, cl: 11000, body: 2.9, bl: [5400, 560], bd: .28, sub: [180, 52], sd: .36, sg: 1, tail: .7, tl: [1500, 160], n: 14, pops: 3, dr: 2.2 },
    { len: 2, crack: 2.5, cl: 11000, body: 3.1, bl: [4900, 420], bd: .44, sub: [142, 39], sd: .72, sg: 1.25, tail: 1.1, tl: [1400, 110], n: 30, pops: 7, dr: 2.5 },
    { len: 3.4, crack: 2.5, cl: 9500, body: 3.3, bl: [4300, 320], bd: .66, sub: [115, 31], sd: 1.25, sg: 1.5, tail: 1.5, tl: [1250, 80], n: 54, pops: 12, dr: 2.8 },
    { len: 5.6, crack: 2.4, cl: 8500, body: 3.5, bl: [3800, 240], bd: 1.05, sub: [94, 26], sd: 2.1, sg: 1.75, tail: 2.2, tl: [1100, 62], n: 90, pops: 20, dr: 3.1 },
  ];
  function boom(c) {
    const o = BOOM[c], core = blank(o.len), p = P(.92, 1.08); burst(core, 0, .024 + c * .006, o.crack, o.cl, o.cl * .4, 420, 5, .0002); burst(core, .001, o.bd, o.body, o.bl[0] * p, o.bl[1], 130, 6); if (c) burst(core, .03 + c * .022, o.bd * .8, o.body * .6, o.bl[0] * .6, o.bl[1] * .8, 50, 6, .004);
    sweep(core, 0, o.sd, o.sub[0] * p, o.sub[1] * p, o.sg, .13, .0022); sweep(core, .004, o.sd * .3, o.sub[0] * 2.1 * p, o.sub[1] * 2, o.sg * .4, .14);
    if (c > 1) { sweep(core, .1 + c * .03, o.sd * .7, o.sub[0] * .75 * p, o.sub[1] * p, o.sg * .55, .2, .006); band(core, .02, o.len * .5, .5, [260, 620, 150], 1.1, [0, 1, .45, .15, 0]); }
    const side = () => { const d = core.slice(); burst(d, .006, o.len * .98, o.tail, o.tl[0], o.tl[1], 24, 5.2, .012, 7 + 3 * (3 - c)); for (let i = 0; i < o.pops; i++) { const u = pow(rng.next(), 1.5), at = .05 + u * o.len * .34; burst(d, at, R(.05, .15), .8 * (1 - u), R(1600, 5000), 450, 120, 6, .0008); } rubble(d, .16 + c * .08, o.len * .86, o.n, .34 - c * .03, 160, 720, .16); return d; };
    return c > 1 ? finish([side(), side()], .95, o.dr) : finish(side(), .95, o.dr);
  }

  const RENDER = {
    __proto__: null,
    // first group: enough to fly and fight; the engine is switched on as soon as these exist
    white: [1, () => loop(2.3, ({ d, n }) => { for (let i = 0; i < n; i++) d[i] = wh(); })], pink: [1, () => coloured(5.1)], brown: [1, () => coloured(6.3, 1)],
    jetRumble: [1, () => loop(4, l => { l.noise(95, .8, 3, l.slow(6, .5), 1); l.tone('saw', 41, .1, l.slow(2, .4)); l.tone('saw', 61.7, .06); l.noise(52, 1.6, 2.4, l.slow(4, .5)); }, 1.5)],
    jetRoar: [1, () => loop(4, l => { l.noise(430, .6, 1, l.slow(17, .45)); l.noise(980, .8, .4, l.slow(31, .5)); l.noise(2300, .7, .12); }, .9)],
    jetTurbine: [1, () => loop(4, l => { const f = l.slow(9, .25); l.tone('tri', 612, .5, f, [3.2, .03]); l.tone('sine', 773.5, .26, l.slow(5, .5)); l.tone('sine', 1231, .2, f, [4.1, .05]); l.tone('sine', 1840, .08, l.slow(12, .6)); l.noise(1230, 9, .9); l.noise(2450, 7, .35); })],
    jetBurn: [1, () => loop(4, l => { l.noise(210, .7, 1.4, l.slow(27, .65)); l.noise(620, .7, .8, l.slow(43, .75)); l.noise(75, 1, 2, l.slow(9, .4)); for (let i = 0; i < 70; i++) l.put(rng.next() * 4, .02, s => burst(s, 0, .018, R(.3, 1), 5200, 900, 200)); }, 1.8)],
    /** the player's autocannon: dry crack, compact chest thump, bolt; everything heavy is over before the next round */
    cannon: [8, () => { const d = blank(.3), p = P(.95, 1.05); burst(d, 0, .011, 1.9, 9000, 4200, 700, 5, .0002); burst(d, .0004, .07, 3.4, 5400 * p, 1000, 230, 6); band(d, 0, .075, 1.5, [1250 * p, 620 * p], 1.6, [1, .5, .15, 0]); sweep(d, 0, .1, 250 * p, 82 * p, 1.3, .13, .001); sweep(d, 0, .04, 520 * p, 170, .55, .22); burst(d, .004, .28, .38, 1700, 300, 110, 6); ring(d, R(.03, .036), plate(470 * p, .045, 6, .16), .13); burst(d, .034, .008, .22, 5200, 3000, 900); return finish(d, .95, 2.1); }],
    guntail: [3, () => { const d = blank(1.3); burst(d, 0, 1.25, 1, 1500, 170, 90, 5.4, .02, 13); for (let i = 0; i < 5; i++) burst(d, .05 + i * R(.07, .1), .1, .5 * pow(.7, i), 2100, 500, 160, 6, .004); return finish(d); }],
    boom0: [4, () => boom(0)], boom1: [4, () => boom(1)], boom2: [3, () => boom(2)],
    hitMetal: [6, () => { const d = blank(.34), p = P(.86, 1.16); ring(d, 0, plate(430 * p, .2, 8, .2), .5); burst(d, 0, .009, 1.5, 9000, 4200, 900, 5, .0002); burst(d, 0, .04, 1.1, 3000, 900, 200); sweep(d, 0, .07, 260 * p, 105, .9); return finish(d, .95, 1.3); }],
    hitConcrete: [5, () => { const d = blank(.4), p = P(.88, 1.12); burst(d, 0, .02, 1.7, 5600, 2400, 500); burst(d, 0, .11, 1.1, 2600 * p, 500, 120); sweep(d, 0, .06, 330 * p, 130, .9, .25); rubble(d, .03, .34, 12, .38, 350, 1100); return finish(d, .95, 1.3); }],
    hitGround: [5, () => { const d = blank(.42), p = P(.88, 1.12); burst(d, 0, .16, 1.9, 1500 * p, 260, 60, 6, .001); sweep(d, 0, .11, 170 * p, 58, 1.1, .2); burst(d, .02, .36, .5, 3600, 1300, 700, 5, .02); rubble(d, .06, .36, 9, .16, 200, 500); return finish(d, .95, 1.2); }],
    hitWater: [4, () => { const d = blank(.55), p = P(.86, 1.14); burst(d, 0, .3, 1.5, 1700 * p, 3300, 320, 5.5, .008); burst(d, .05, .45, .5, 6200, 3600, 1600, 5, .03); sweep(d, 0, .08, 210 * p, 95, .7, .3); for (let i = 0; i < 9; i++) { const f = R(330, 900); sweep(d, R(.06, .4), .05, f, f * 1.7, R(.05, .15), .5, .006); } return finish(d); }],
    clank: [5, () => { const d = blank(.42), p = P(.88, 1.12); ring(d, 0, plate(240 * p, .22, 9, .16), .5); burst(d, 0, .012, 1.3, 7000, 3600, 600, 5, .0003); ring(d, R(.02, .032), plate(440 * p, .11, 7, .16), .2); return finish(d); }],
    latch: [4, () => { const d = blank(.15), p = P(.88, 1.12); ring(d, 0, plate(820 * p, .06, 7, .16), .4); burst(d, 0, .007, 1.3, 7500, 4500, 1100, 5, .0002); const at = R(.024, .042); ring(d, at, plate(590 * p, .07, 7, .16), .34); burst(d, at, .009, 1, 5600, 3400, 800); return finish(d); }],
    hull: [3, () => { const d = blank(1.05), p = P(.92, 1.08); sweep(d, 0, .55, 92 * p, 39 * p, 1.2, .12, .0018); ring(d, 0, plate(71 * p, .55, 9, .24), .5); burst(d, 0, .13, 1.3, 1500, 240, 40); burst(d, 0, .012, .6, 4600, 2300, 400); return finish(d, .95, 1.6); }],
    // second group
    /** light automatic weapon of the enemy: drier, higher, thinner than ours */
    gun: [6, () => { const d = blank(.24), p = P(.92, 1.08); burst(d, 0, .009, 2, 10000, 5200, 1100, 5, .0002); burst(d, .0004, .05, 2, 6200 * p, 1500, 420, 6); sweep(d, 0, .055, 390 * p, 150 * p, .9, .2); burst(d, .004, .22, .3, 2300, 600, 260, 6); return finish(d, .95, 1.6); }],
    /** anti-aircraft gun: hollow, pumping */
    flak: [5, () => { const d = blank(.5), p = P(.93, 1.07); burst(d, 0, .014, 1.5, 7500, 3500, 600, 5, .0002); sweep(d, 0, .15, 215 * p, 74 * p, 1.35, .16, .0015); burst(d, 0, .07, 1.8, 5200, 1100, 300); band(d, .001, .17, 3.4, [560 * p, 300 * p], 2.4, [1, .5, .18, 0]); burst(d, .004, .46, .6, 1500, 230, 70, 5.4); ring(d, .04, plate(310 * p, .1, 6), .14); return finish(d, .95, 1.8); }],
    /** tank gun */
    shell: [4, () => { const d = blank(1), p = P(.93, 1.07); burst(d, 0, .016, 2.1, 9500, 5000, 600, 5, .0002); burst(d, 0, .17, 3.2, 4800, 700, 170); band(d, 0, .2, 1.8, [950 * p, 420 * p], 1.3, [1, .45, .15, 0]); sweep(d, 0, .34, 165 * p, 46 * p, 1.2, .12, .0015); burst(d, .006, .95, .9, 1500, 180, 45, 5, .003, 15); ring(d, .003, plate(170 * p, .3, 6), .16); ring(d, .13, plate(300 * p, .12, 7, .18), .1); return finish(d, .95, 2.2); }],
    /** naval and fortress guns */
    heavy: [3, () => { const d = blank(2.4), p = P(.93, 1.07); burst(d, 0, .03, 1.7, 7000, 3000, 350, 5, .0003); burst(d, 0, .36, 3.6, 3700, 420, 130); band(d, 0, .4, 1.6, [620 * p, 260 * p], 1.1, [1, .5, .2, 0]); sweep(d, 0, .8, 126 * p, 31 * p, 1.6, .12, .002); burst(d, .008, 2.3, 1.5, 1100, 80, 28, 5, .006, 9); ring(d, .004, plate(96 * p, .7, 6, .2), .2); ring(d, .2, plate(150 * p, .22, 7, .2), .12); return finish(d, .95, 2.6); }],
    /** energy bolt */
    bolt: [5, () => { const d = blank(.36), p = P(.9, 1.1); osc(d, 0, .22, 'saw', [1150 * p, 380 * p, 170 * p, 120 * p], .8, [1, .6, .25, .08, 0], .4, 170); osc(d, 0, .26, 'sine', [330 * p, 96 * p, 70], .9, [1, .5, .15, 0]); burst(d, 0, .012, 1.3, 9000, 5000, 1200, 5, .0002); burst(d, .001, .3, .8, 3800, 700, 260); return finish(d, .95, 1.5); }],
    /** flak shell bursting in the air */
    airburst: [5, () => { const d = blank(1), p = P(.9, 1.1); burst(d, 0, .016, 2, 9500, 4200, 600, 5, .0002); burst(d, .001, .2, 2, 3600 * p, 420, 110); sweep(d, 0, .24, 190 * p, 62 * p, 1.2, .15); burst(d, .01, .9, .8, 1300, 190, 70, 5, .01, 14); rubble(d, .04, .5, 12, .12, 900, 2200, .5); return finish(d, .95, 2); }],
    boom3: [2, () => boom(3)],
    debris: [3, () => { const d = blank(2.4); rubble(d, .02, 2.2, 70, 1, 180, 800, .1); return finish(d); }],
    scrap: [4, () => { const d = blank(1.7); for (let i = 0; i < 15; i++) { const k = i ? pow(rng.next(), 1.15) : 0, at = k * 1.35, g = (1 - k * .8) * R(.25, .9), m = plate(R(210, 1250), R(.08, .3), 6, .24); ring(d, at, m, g * .4); burst(d, at, .008, g * .6, 5600, 3200, 800); if (chance(.45)) ring(d, at + R(.05, .1), m, g * .16, 1.02); } return finish(d); }],
    hitSnow: [4, () => { const d = blank(.4), p = P(.88, 1.12); burst(d, 0, .14, 2, 900 * p, 240, 60, 6, .002); burst(d, .005, .34, .7, 2600, 900, 420, 5, .015); for (let i = 0; i < 12; i++) grain(d, R(.02, .22), R(.004, .012), R(.06, .2), .25); return finish(d); }],
    hitShield: [5, () => { const d = blank(.6), p = P(.92, 1.1); osc(d, 0, .5, 'sine', [980 * p, 640 * p, 520 * p, 490 * p], .5, [1, .4, .15, .05, 0], .5, 47); osc(d, 0, .42, 'tri', [1510 * p, 990 * p, 830 * p], .25, [1, .35, .1, 0], .4, 61); burst(d, 0, .014, 1, 7000, 3600, 900, 5, .0003); band(d, 0, .4, 1.1, [2700 * p, 1100 * p], 3, [1, .35, .1, 0]); sweep(d, 0, .12, 190 * p, 80, .7, .2); return finish(d, .95, 1.2); }],
    splash: [3, () => { const d = blank(2.3), e = blank(2.3), p = P(.9, 1.1); for (const x of [d, e]) { burst(x, 0, .8, 2, 1100 * p, 2400, 90, 5, .03); burst(x, .12, 1.7, .9, 3400, 1500, 500, 4.4, .16, 9); burst(x, .7, 1.4, .5, 5200, 2600, 1300, 4.5, .3, 12); for (let i = 0; i < 22; i++) { const f = R(220, 700); sweep(x, R(.3, 1.9), R(.04, .09), f, f * 1.6, R(.03, .12), .5, .006); } } for (const x of [d, e]) sweep(x, 0, .4, 105 * p, 40, 1, .2, .004); return finish([d, e], .95, 1.4); }],
    /** missile motor: kick, tearing ignition, receding hiss */
    launch: [4, () => { const d = blank(1.5), p = P(.93, 1.08); burst(d, 0, .02, 1.1, 7000, 3500, 500); sweep(d, 0, .2, 150 * p, 52, 1.2, .18, .002); band(d, .01, 1.45, 3, [300 * p, 1250 * p, 900 * p, 560 * p], .8, [.2, 1, .5, .26, .1, 0]); burst(d, .02, 1.3, 1.1, 6500, 1100, 900, 4.6, .03, 40); burst(d, .02, 1, .9, 520, 150, 40, 5, .02, 20); return finish(d, .95, 1.7); }],
    thruster: [4, () => { const d = blank(.75), p = P(.93, 1.08); burst(d, 0, .012, .8, 5500, 3000, 500); sweep(d, 0, .22, 125 * p, 46, 1.2, .2, .002); band(d, 0, .6, 2.6, [520 * p, 1700 * p, 620 * p], .8, [0, 1, .8, .25, .06, 0]); burst(d, .004, .7, 1, 900, 200, 50, 5, .015); return finish(d, .95, 1.5); }],
    flare: [3, () => { const d = blank(1.7), p = P(.92, 1.1); sweep(d, 0, .09, 330 * p, 110, 1.1, .2); burst(d, 0, .03, 1.3, 6000, 1800, 300); burst(d, .02, 1.6, .8, 5600, 2100, 1100, 4.4, .05, 45); for (let i = 0; i < 60; i++) grain(d, .04 + pow(rng.next(), 1.3) * 1.5, R(.001, .005), R(.08, .4), .6); return finish(d); }],
    /** a small structure or prop breaking */
    crunch: [4, () => { const d = blank(1.1), p = P(.88, 1.12); burst(d, 0, .16, 1.8, 2600 * p, 360, 80); for (let i = 0; i < 9; i++) burst(d, R(0, .22), R(.015, .06), R(.3, 1), R(1500, 4200), 700, 200); ring(d, .01, plate(260 * p, .2, 8, .22), .25); sweep(d, 0, .15, 150 * p, 56, .9); rubble(d, .08, .95, 26, .4, 250, 900, .25); return finish(d, .95, 1.4); }],
    /** a big one: the frame gives way, floors come down, dust settles */
    collapse: [3, () => { const mk = () => { const d = blank(5); for (let i = 0; i < 9; i++) { const at = .1 + pow(i / 9, .9) * 2.1 + R(0, .12); burst(d, at, R(.3, .6), R(.7, 1.3), R(1000, 1900), 170, 38, 5, .008); sweep(d, at, R(.25, .45), R(85, 120), R(34, 42), R(.5, 1), .2, .004); } burst(d, .2, 4.7, 1.3, 900, 150, 34, 3.4, .5, 8); burst(d, .5, 4.3, .45, 3300, 1100, 600, 3.6, .7, 11); rubble(d, .1, 4.5, 120, .5, 150, 650, .12); return d; }; return finish([mk(), mk()], .95, 1.9); }],
    /** overloaded steel: stick-slip groan */
    groan: [3, () => { const d = blank(2.6), f = R(88, 118), bend = R(.7, 1.25), m = [1, 2.31, 3.87, 5.6]; let at = 0, k = 0; const res = m.map((q, i) => plate(f * q, .16 / (1 + i * .3), 1)[0]); while (at < 2.35) { const u = at / 2.35, g = pow(sin(PI * min(1, u * .96 + .04)), .7) * R(.5, 1); ring(d, at, res, g * .4, 1 + (bend - 1) * u + .04 * sin(k++ * .13)); if (chance(.3)) grain(d, at, .004, g * .25, .3); at += R(.011, .017) * (1.25 - .4 * sin(u * 5)); } return finish(d, .95, 1.5); }],
    /** plate torn off */
    shear: [4, () => { const d = blank(.8), m = plate(R(270, 360), .04, 7, .16); let at = 0; while (at < .4) { const g = pow(1 - at / .44, .8) * R(.5, 1); ring(d, at, m, g * .4, 1 + at * R(.3, .9)); grain(d, at, R(.003, .009), g * .8, .45); at += R(.005, .013) * (1 + at * 3); } ring(d, .06, plate(190, .4, 8, .22), .22); burst(d, 0, .05, 1, 3500, 900, 200); return finish(d, .95, 1.6); }],
    arc: [5, () => { const d = blank(.65); let at = 0; while (at < .55) { const g = R(.25, 1) * (1 - at * 1.2); grain(d, at, R(.0008, .005), g, R(.35, .8)); if (chance(.3)) for (let k = 0; k < 5; k++) grain(d, at + k * R(.0015, .003), .0014, g * R(.4, .9), .7); at += chance(.12) ? R(.03, .07) : R(.002, .0095); } burst(d, 0, .02, .8, 7000, 2500, 700); return finish(d, .95, 1.4); }],
    /** beam weapon opening up */
    zap: [3, () => { const d = blank(.9), p = P(.94, 1.07); burst(d, 0, .02, 1.4, 8000, 3500, 700, 5, .0002); sweep(d, 0, .4, 230 * p, 48 * p, 1.6, .16, .001); osc(d, 0, .7, 'saw', [780 * p, 240 * p, 120 * p, 110 * p], .7, [1, .7, .3, .12, 0], .5, 83); band(d, 0, .8, 1.6, [3200, 900], .8, [1, .4, .2, .06, 0]); return finish(d, .95, 1.9); }],
    /** something fast passing close by */
    flyby: [3, () => { const d = blank(1.3), p = P(.92, 1.08); band(d, 0, 1.25, 2.6, [1500 * p, 1700 * p, 760 * p, 420 * p, 300 * p], .9, [0, .3, 1, .45, .14, 0]); burst(d, .18, 1, 1.3, 700, 140, 40, 4.5, .18); osc(d, 0, 1.2, 'saw', [410 * p, 405 * p, 262 * p, 236 * p, 230 * p], .14, [0, .3, 1, .4, .1, 0]); return finish(d, .95, 1.2); }],
    scrape: [3, () => { const d = blank(.42), m = plate(R(300, 420), .03, 8, .12); for (let at = 0; at < .36;) { const g = R(.4, 1) * min(1, at * 30 + .3) * (1 - at / .42); ring(d, at, m, g * .4, R(.9, 1.15)); at += R(.003, .009); } band(d, 0, .4, 1.6, [1300, 900], 1, [.3, 1, .8, 0]); burst(d, 0, .4, .9, 600, 200, 60, 3, .01, 30); return finish(d, .95, 1.6); }],
    crackle: [1, () => loop(7.1, l => { l.noise(190, .6, .4, l.slow(5, .6)); for (let i = 0; i < 150; i++) { const g = .06 + .94 * pow(rng.next(), 4), dur = R(.001, .007), lp = R(.12, .5); l.put(rng.next() * 7, .01, s => grain(s, 0, dur, g * 2.2, lp)); } })],
    fizz: [1, () => loop(3.7, l => { for (let i = 0; i < 1000; i++) { const g = .05 + .95 * pow(rng.next(), 4), dur = R(.0006, .003), lp = R(.35, .8); l.put(rng.next() * 3.7, .004, s => grain(s, 0, dur, g, lp)); } })],
    patter: [1, () => loop(5.3, l => { l.noise(3100, .5, .13, l.slow(3, .3)); for (let i = 0; i < 900; i++) { const g = .04 + .96 * pow(rng.next(), 5), f = R(700, 3200); l.put(rng.next() * 5.3, .016, s => { grain(s, 0, .003, g, .5); if (chance(.4)) sweep(s, 0, .014, f, f * .8, g * .4, .4); }); } })],
    // engines of the others. The pitch follows the playback rate
    eInterceptor: [1, () => loop(2, l => { const a = l.slow(14, .3); l.tone('saw', 318, .22, a, [6, .05]); l.tone('saw', 477.5, .13, a, [6, .05]); l.tone('tri', 954, .22, l.slow(8, .4), [6, .1]); l.noise(960, 4, 1.4, a); l.noise(1900, 1.2, .42); l.noise(260, .8, .8, l.slow(18, .5)); }, 1)],
    eHeavy: [1, () => loop(2, l => { const a = l.sq(31, .5); l.tone('saw', 62, .4, a); l.tone('saw', 93.5, .26, a); l.tone('saw', 124.5, .14); l.noise(190, .8, 1, l.slow(21, .5)); l.noise(560, 1.2, .4, a); l.tone('tri', 410, .05); }, 2.2)],
    eDrone: [1, () => loop(2, l => { for (const f of [137, 142.5, 149, 153.5]) l.tone('saw', f, .2, l.slow(6, .3), [4, .06]); l.tone('square', 291, .07); l.noise(900, 1.4, .5, l.sq(36, .7)); l.noise(1800, 2, .2); }, 1.2)],
    eGunship: [1, () => loop(2, l => { for (let i = 0; i < 22; i++) { const g = i & 1 ? .82 : 1; l.put(i / 11, .11, s => { sweep(s, 0, .1, 118, 52, 1.3 * g, .3, .006); band(s, 0, .1, 1.5 * g, [900, 380], 1, [0, 1, .4, 0]); }); } l.noise(140, .8, .5, l.slow(5, .4)); l.tone('tri', 348, .06); l.tone('tri', 522, .04); l.noise(1100, 2, .16); }, 1.5)],
    eBomber: [1, () => loop(4, l => { for (const f of [47.25, 48, 48.75, 49.75]) { l.tone('saw', f, .24); l.tone('tri', f * 2.01, .15); } l.tone('saw', 145, .05, l.slow(3, .5)); l.noise(150, .8, .8, l.slow(8, .4)); l.noise(480, 1, .3, l.sq(48, .5)); }, 1.5)],
    eBoss: [1, () => loop(4, l => { const a = l.sq(7.25, .35); for (const f of [31, 31.75, 46.75, 62.25]) l.tone('saw', f, .3, a); l.tone('saw', 93.25, .12); l.tone('tri', 187.5, .1, l.slow(3, .6)); l.tone('tri', 281, .05, l.slow(2, .7)); l.noise(110, .8, 1.2, l.slow(6, .5)); l.noise(420, 1, .4, a); }, 1.8)],
    eTank: [1, () => loop(2, l => { for (let i = 0; i < 48; i++) { const g = R(.6, 1); l.put(i / 24, .06, s => { sweep(s, 0, .05, 105, 58, g, .3, .003); burst(s, 0, .04, g * .8, 900, 300, 80); }); } for (let i = 0; i < 26; i++) l.put(i / 13 + R(0, .012), .06, s => { ring(s, 0, plate(520, .04, 5, .2), .12 * R(.4, 1)); grain(s, 0, .012, .4, .3); }); l.noise(300, 1, .4); }, 1.3)],
    eShip: [1, () => loop(4, l => { for (let i = 0; i < 34; i++) l.put(i / 8.5, .14, s => { sweep(s, 0, .13, 74, 42, i % 4 ? .8 : 1.1, .3, .006); burst(s, 0, .06, .5, 420, 140, 40); }); l.tone('saw', 58.25, .1); l.tone('tri', 116.75, .08); l.noise(120, .8, .8, l.slow(3, .4)); l.noise(700, .8, .14, l.slow(1.5, .7)); }, 1.2)],
    eHover: [1, () => loop(2, l => { l.noise(330, .8, 1, l.slow(20, .4)); l.noise(1000, .8, .5); l.tone('saw', 96.5, .12); l.tone('saw', 193.5, .1); l.tone('tri', 540, .07); }, 1.1)],
    eTrain: [1, () => loop(2, l => { l.noise(95, .8, 1.6, l.slow(7, .5), 1); l.noise(480, 1, .4, l.slow(12, .5)); for (const at of [0, .17, 1, 1.17]) l.put(at, .3, s => { sweep(s, 0, .16, 130, 60, 1.2, .2, .002); ring(s, 0, plate(330, .12, 7, .2), .24); burst(s, 0, .03, 1, 2600, 900, 200); }); l.tone('saw', 71, .1); }, 1.3)],
    rocket: [1, () => loop(2, l => { l.noise(520, .7, 1, l.slow(36, .6)); l.noise(1500, .7, .55, l.slow(48, .6)); l.noise(130, .8, 1, l.slow(18, .5)); l.noise(3400, .8, .1); }, 1.3)],
    /** capacitor bank filling: played from half to double speed */
    charge: [1, () => loop(2, l => { l.tone('saw', 220, .14, l.sq(18, .4)); l.tone('tri', 331, .26, l.sq(18, .5)); l.tone('sine', 660.5, .2, l.sq(9, .5)); l.tone('sine', 883, .07); l.noise(1320, 5, .5, l.sq(18, .7)); l.tone('sine', 110, .3); })],
    laser: [1, () => loop(2, l => { const a = l.slow(38, .45); l.tone('saw', 73.5, .4, a); l.tone('saw', 110.5, .3, a); l.tone('square', 221.5, .1, l.sq(47, .6)); l.noise(700, .7, .7, a); l.noise(2600, .8, .3, l.slow(60, .7)); l.tone('sine', 55, .4); }, 2)],
    /** burning aircraft going down */
    howl: [1, () => loop(3, l => { const v = [5.3, .22], a = l.slow(8, .35); l.tone('tri', 392, .4, a, v); l.tone('saw', 589, .09, a, v); l.tone('sine', 786, .16, l.slow(5, .5), v); l.noise(590, 6, 1.7, a); l.noise(300, .8, 1, l.slow(24, .6)); l.noise(1500, 1, .25, l.slow(30, .6)); }, 1.2)],
    field: [1, () => loop(4, l => { l.tone('sine', 110, .4); l.tone('sine', 110.5, .3); l.tone('tri', 165.25, .2, l.slow(1, .6)); l.tone('sine', 331, .09, l.slow(1.5, .8)); l.tone('sine', 991, .03, l.sq(3, .8)); l.noise(660, 8, .4, l.slow(2, .7)); })],
    mains: [1, () => loop(2, l => { l.tone('saw', 100, .2); l.tone('sine', 50, .3); l.tone('sine', 200, .2); l.tone('sine', 300, .1); l.noise(800, 2, .1, l.sq(100, .8)); })],
    machine: [1, () => loop(4, l => { for (let i = 0; i < 5; i++) { l.put(i * .8, .5, s => { sweep(s, 0, .22, 88, 44, 1, .3, .01); burst(s, .01, .2, .5, 700, 200, 60); ring(s, .3, plate(300, .1, 6, .25), .12); }); l.put(i * .8 + .38, .4, s => band(s, 0, .36, .5, [1400, 1900, 900], .8, [0, 1, .5, 0])); } l.tone('saw', 49.5, .12); l.tone('tri', 148.5, .1); l.noise(260, .9, .5); }, 1.1)],
    servo: [1, () => loop(2, l => { const a = l.slow(9, .2); l.tone('saw', 118, .16, a); l.tone('square', 177.5, .07, a); l.tone('tri', 708, .1, l.slow(16, .4)); l.noise(900, 1.6, .5, a); l.noise(210, 1, .5); }, 1)],
    // the score's instruments; [midi of the recording] in audio_music.js
    pad: [2, i => loop(4, l => { const f = hz([45, 57][i]); const g = h => pow(h, -1.35), lo = table(1, 2, g), hi = table(3, 9, g); for (const k of [-.0062, -.0023, .0014, .0068]) { l.wave(lo, f * (1 + k), .3); l.wave(hi, f * (1 + k), .3, l.slow(1.5, .5)); } l.noise(f * 4, 3, .1, l.slow(1, .6)); })],
    glass: [2, i => loop(4, l => { const f = hz([57, 69][i]); for (const [k, g] of [[1, .5], [1.002, .3], [2, .24], [2.997, .13], [4.01, .06], [5.02, .04]]) l.tone('sine', f * k, g, l.slow(1.2, .55)); l.noise(f * 2, 24, .5, l.slow(1.5, .7)); })],
    brass: [1, () => { const d = blank(3.6), f = hz(38); const g = h => pow(h, -.75); for (const [a, b] of [[1, 3], [4, 8], [9, 14]]) { const t = table(a, b, g), w = b / 15; for (const k of [.9965, 1, 1.0042]) wave(d, 0, 3.5, t, f * k, .3, [0, .5 * (1 - w * .8), 1 - w * .35, .8 * (1 - w * .5), .45 * (1 - w * .8), .15 * (1 - w), 0]); } burst(d, 0, 3, .16, 600, 200, 80, 3, .3); return finish(d, .95, 1.3); }],
    bass: [2, () => { const d = blank(.62), f = hz(33); for (let h = 1; h < 13; h++) osc(d, 0, .6, 'sine', f * h, .7 / h, h < 3 ? [.9, 1, .6, .34, .16, .05, 0] : [1, .5 / (1 + h * .16), .2 / h, .04 / h, 0]); burst(d, 0, .014, .16, 1600, 700, 100); return finish(d, .95, 1.2); }],
    tom: [3, () => { const d = blank(1.3), p = P(.98, 1.02); sweep(d, 0, 1.1, 92 * p, 47 * p, 1.4, .06, .003); sweep(d, 0, .4, 170 * p, 98 * p, .4, .1, .002); burst(d, 0, .09, .8, 900, 220, 50); burst(d, .004, .8, .2, 420, 120, 40, 5, .01); return finish(d, .95, 1.2); }],
    tick: [3, () => { const d = blank(.12), p = P(.94, 1.06); band(d, 0, .05, 1.6, 2300 * p, 2.5, [1, .3, .08, 0]); ring(d, 0, plate(760 * p, .06, 5, .2), .16); return finish(d); }],
    ting: [2, i => { const d = blank(3.4), f = hz([62, 74][i]); ring(d, 0, [[f, 1, 3.2], [f * 1.0016, .6, 3.4], [f * 2.003, .3, 1.8], [f * 3.98, .1, .7], [f * 5.43, .05, .35]], .5); return finish(d); }],
  };
  /** open ground with a few hard surfaces: early slaps, dark diffuse tail */
  function impulse(sec) {
    const n = floor(sec * sr), b = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = new Float32Array(n), pre = floor(.022 * sr); let y = 0; for (let i = pre; i < n; i++) { const s = (i - pre) / sr; y += (wh() - y) * (.05 + .36 * exp(-s * 3.6)); d[i] = y * exp(-s * 3.1) * min(1, .1 + s * 7); } for (let i = 0; i < 12; i++) { const s = .03 + .5 * pow(i / 12, 1.3) * R(.8, 1.2); grain(d, s, R(.001, .005), R(.6, 1.3) * exp(-s * 5) * (chance(.5) ? 1 : -1), .3); } b.copyToChannel(d, c); }
    return b;
  }
  return { RENDER, impulse, first: 'hull' };
}
