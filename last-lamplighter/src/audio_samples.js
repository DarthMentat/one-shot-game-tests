// The instruments of the game: everything heard is rendered here once into small mono sample sets (no assets, no network).
// createSamples(rng, ctx) -> { RENDER: { name: [variants, render(i), sample rate] }, render(name, i), impulse(sec, alley) }
import { TAU, clamp } from './data.js';
const pow = Math.pow, exp = Math.exp;
export const hz = m => 440 * pow(2, (m - 69) / 12);
// vowels: first three formants
const VOW = { __proto__: null, a: [760, 1250, 2600], A: [620, 1080, 2450], e: [500, 1800, 2550], i: [320, 2250, 2950], o: [470, 860, 2400], u: [330, 800, 2300], r: [460, 1250, 1700] };
/** equally spaced points -> smooth curve (Catmull-Rom) */
function track(p, u) { if (typeof p === 'number') return p; const n = p.length - 1, x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, a = p[i ? i - 1 : 0], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }

export function createSamples(rng, ctx) {
  let sr = ctx.sampleRate; const R = (a, b) => rng.range(a, b), chance = p => rng.next() < p, mul = (a, k) => a.map(x => x * k);
  // ---------------------------------------------------------------- sample tools (all times in seconds)
  const blank = sec => new Float32Array(Math.floor(sec * sr));
  function toBuffer(d) { const b = ctx.createBuffer(1, d.length, sr); b.copyToChannel(d, 0); return b; }
  /** DC block, normalize, short fade at the end */
  function finish(d, peak = .95, drive = 0) {
    let m = 1e-9, dc = 0, y = 0; const a = 1 - TAU * 14 / sr, n = d.length, f = Math.min(n >> 2, Math.floor(.03 * sr));
    if (drive) { for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); const k = drive / m; m = 1e-9; for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * k); }
    for (let i = 0; i < n; i++) { const x = d[i]; y = a * (y + x - dc); dc = x; d[i] = y; m = Math.max(m, Math.abs(y)); }
    const k = peak / m; for (let i = 0; i < n; i++) d[i] *= k; for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; return toBuffer(d);
  }
  /** seamless loop out of scattered events: whatever rings past `sec` is added to the beginning */
  function wrap(d, sec) { const n = Math.floor(sec * sr), o = d.slice(0, n); let m = 1e-9; for (let i = n; i < d.length; i++) o[i - n] += d[i]; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(o[i])); for (let i = 0; i < n; i++) o[i] *= .95 / m; return toBuffer(o); }
  /** looped coloured noise; the tail is crossfaded into the head */
  function noise(sec, color) {
    const n = Math.floor(sec * sr), x = Math.floor(.1 * sr), d = new Float32Array(n + x), o = new Float32Array(n); let a = 0, b = 0, c = 0, m = 1e-9;
    for (let i = 0; i < n + x; i++) { const w = rng.next() * 2 - 1; if (color === 'pink') { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; d[i] = a + b + c + w * .1848; } else if (color === 'brown') d[i] = a = a * .997 + w * .06; else d[i] = w; }
    for (let i = 0; i < n; i++) { const k = i / x; o[i] = i < x ? d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k) : d[i]; m = Math.max(m, Math.abs(o[i])); } for (let i = 0; i < n; i++) o[i] *= .95 / m; return toBuffer(o);
  }
  /** sine with a fast moving pitch and an exponential decay to -54 dB */
  function sweep(d, at, dur, f0, f1, amp, pk = .16, a = .0008) { const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0), N = dur * sr, A = a * sr; let ph = 0; for (let i = 0; i < n; i++) { ph += TAU * (f1 + (f0 - f1) * exp(-i / (N * pk))) / sr; d[i0 + i] += Math.sin(ph) * amp * exp(-6.2 * i / N) * Math.min(1, i / A); } }
  /** noise burst through a sweeping two-pole lowpass and a one-pole highpass */
  function burst(d, at, dur, amp, lp0, lp1 = lp0, hp = 30, k = 6, a = .0003) {
    const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0), N = dur * sr, A = Math.max(1, a * sr), h = 1 - exp(-TAU * hp / sr); let c = 0, y1 = 0, y2 = 0, l = 0;
    for (let i = 0; i < n; i++) { if (!(i & 15)) c = 1 - exp(-TAU * Math.min(lp0 * pow(lp1 / lp0, i / N), sr * .45) / sr); y1 += ((rng.next() * 2 - 1) - y1) * c; y2 += (y1 - y2) * c; l += (y2 - l) * h; d[i0 + i] += (y2 - l) * amp * exp(-k * i / N) * Math.min(1, i / A); }
  }
  /** swelling noise (breath, cloth, wing, wave): bandpass-like, sine-shaped envelope */
  function puff(d, at, dur, amp, lp, hp, skew = .4) { const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0), N = dur * sr, c = 1 - exp(-TAU * Math.min(lp, sr * .45) / sr), h = 1 - exp(-TAU * hp / sr); let y1 = 0, y2 = 0, l = 0, l2 = 0; for (let i = 0; i < n; i++) { const u = i / N, e = u < skew ? Math.sin(u / skew * Math.PI / 2) : Math.cos((u - skew) / (1 - skew) * Math.PI / 2); y1 += ((rng.next() * 2 - 1) - y1) * c; y2 += (y1 - y2) * c; l += (y2 - l) * h; const q = y2 - l; l2 += (q - l2) * h; d[i0 + i] += (q - l2) * amp * e * e; } }
  /** damped sine modes of a struck object: [Hz, amplitude, t60] */
  function ring(d, at, modes, amp, p = 1) { const i0 = Math.floor(at * sr); for (const [f0, g, t60] of modes) { const f = f0 * p; if (f > sr * .42 || i0 < 0) continue; const w = TAU * f / sr, r = pow(10, -3 / (t60 * sr)), c = 2 * r * Math.cos(w), r2 = r * r, n = Math.min(Math.floor(t60 * sr), d.length - i0); let y1 = 0, y2 = -amp * g * Math.sin(w) / r; for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; d[i0 + i] += y; y2 = y1; y1 = y; } } }
  const modes = (f, ks, t60, tilt = .4) => ks.map((k, i) => [f * k * R(.97, 1.03), R(.6, 1) / (1 + i * tilt), t60 / (1 + i * .4) * R(.8, 1.15)]);
  const BAR = [1, 2.76, 5.4, 8.93], BOX = [1, 1.62, 2.31, 3.4, 4.7], BELL = [.5, 1, 1.19, 1.5, 2, 2.67, 3.01, 4.17], TIN = [1, 1.47, 2.09, 2.71, 3.3, 4.2];
  function grain(d, at, dur, amp, lp) { const i0 = Math.floor(at * sr), N = dur * sr, n = Math.min(Math.floor(N), d.length - i0); let y = 0; for (let i = 0; i < n; i++) { const k = 1 - i / N; y += ((rng.next() * 2 - 1) - y) * lp; d[i0 + i] += y * amp * k * k; } }
  /** stick-slip friction: a train of tiny releases that excites the body of the object */
  function creak(d, at, dur, rate, m, amp, wob = .12, amps = [.2, 1, .8, 1, .3]) { let t = 0; while (t < dur) { const u = t / dur, g = track(amps, u) * R(.55, 1); ring(d, at + t, m, g * amp, 1 + track([-.02, .02, .01, .03], u)); grain(d, at + t, R(.001, .003), g * amp * .25, .4); t += R(1 - wob, 1 + wob) / track(rate, u); } }

  /**
   * the voice of everything alive: glottal pulses + breath through a cascade of moving resonances (formants).
   * f0, amp, breath, am and every formant are numbers or equally spaced points; `g` = resulting peak.
   */
  function vox(d, at, dur, o) {
    const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0); if (n < 8) return; const F = o.F, K = F.length, out = new Float32Array(n), A = new Float64Array(K), C1 = new Float64Array(K), C2 = new Float64Array(K), y1 = new Float64Array(K), y2 = new Float64Array(K);
    const voice = o.voice ?? 1, rough = o.rough ?? 0, jit = o.jit ?? .006, hp = o.hp ? 1 - exp(-TAU * o.hp / sr) : 0, depth = o.amd ?? 0, tilt = 1 - exp(-TAU * (o.tilt ?? 5200) / sr); let ph = 0, amph = 0, j = 1, pk = 1, flip = 0, f = 0, a = 0, br = 0, af = 0, hl = 0, s = 0, m = 1e-9; const vp = rng.next() * TAU;
    for (let i = 0; i < n; i++) {
      if (!(i & 31)) { const u = i / n; f = track(o.f0 ?? 200, u); if (o.vib) f *= 1 + o.vib[1] * Math.sin(vp + TAU * o.vib[0] * i / sr) * Math.min(1, u * 3); a = Math.max(0, track(o.amp || AMP, u)); br = Math.max(0, track(o.breath ?? .03, u)); if (depth) af = track(o.am, u); for (let k = 0; k < K; k++) { const c = -exp(-TAU * F[k][1] / sr), b = 2 * exp(-Math.PI * F[k][1] / sr) * Math.cos(TAU * Math.min(track(F[k][0], u), sr * .46) / sr); C2[k] = c; C1[k] = b; A[k] = 1 - b - c; } }
      ph += f * j / sr; if (ph >= 1) { ph -= 1; j = 1 + R(-jit, jit); flip ^= 1; pk = 1 - rough * (flip ? .55 : 0) - rough * .35 * rng.next(); }
      const gl = ph < .42 ? Math.sin(Math.PI * ph / .42) * .43 : ph < .6 ? -Math.sin(Math.PI * (ph - .42) / .36) : 0; s += (gl * pk * voice - s) * tilt; let x = s + br * (rng.next() * 2 - 1) * (ph < .6 ? 1 : .4);
      if (depth) { amph += af / sr; x *= 1 - depth * (.5 - .5 * Math.cos(TAU * amph)); } if (hp) { hl += (x - hl) * hp; x -= hl; }
      for (let k = 0; k < K; k++) { const y = A[k] * x + C1[k] * y1[k] + C2[k] * y2[k]; y2[k] = y1[k]; y1[k] = y; x = y; }
      x *= a * Math.min(1, i / (sr * .004), (n - i) / (sr * .006)); out[i] = x; m = Math.max(m, Math.abs(x));
    }
    const k = (o.g ?? 1) / m; for (let i = 0; i < n; i++) d[i0 + i] += out[i] * k;
  }
  const AMP = [0, .8, 1, 1, .9, .7, .4, 0];
  /** a human voice singing / calling syllables: [length, f0 points, from vowel, to vowel, level, gap] */
  function call(d, at, syl, p = 1, o = {}) { const k = o.k ?? 1; for (const [len, f0, a, b, g = 1, gap = .02] of syl) { const x = VOW[a], y = VOW[b || a]; if (o.cons !== 0) burst(d, at, .03, .05 * g, 3800, 2500, 900); vox(d, at + .008, len, { f0: mul(f0, p), F: [[[x[0] * k, y[0] * k], 90], [[x[1] * k, y[1] * k], 120], [[x[2] * k, y[2] * k], 190], [3500 * k, 300]], amp: o.amp || [0, .9, 1, .95, .8, .5, 0], breath: o.breath ?? .05, vib: o.vib || [5.4, .012], jit: .01, g: .6 * g, rough: o.rough, tilt: 3600 }); at += len + gap; } return at; }
  /** indistinct talk: random syllables on a falling melody */
  function talk(d, at, dur, f0, k, g) { const e = at + dur; while (at < e - .1) { const n = rng.int(3, 8); let p = R(1.05, 1.3); for (let i = 0; i < n && at < e - .1; i++) { const l = R(.09, .22), v = 'aAeiour'; at = call(d, at, [[l, [f0 * p, f0 * p * R(.96, 1.08), f0 * p * .94], v[rng.int(0, 6)], v[rng.int(0, 6)], g * R(.5, 1), R(.005, .05)]], 1, { k, vib: [5, 0] }); p *= R(.93, 1.0); } at += R(.15, .6); } }

  // ---------------------------------------------------------------- music: short original phrases, rendered at 12 kHz because they are only ever heard from far away
  function organ(d, at, m, len, g) { const f = hz(m), i0 = Math.floor(at * sr), n = Math.min(Math.floor(len * .94 * sr), d.length - i0), w = TAU * f / sr, t = TAU * 5.6 / sr; for (let i = 0; i < n; i++) { const e = Math.min(1, i / (.025 * sr), (n - i) / (.05 * sr)), p = w * i + .06 * Math.sin(t * i); d[i0 + i] += g * e * (Math.sin(p) + .45 * Math.sin(2 * p) + .28 * Math.sin(3.003 * p) + .12 * Math.sin(4 * p)) * (.92 + .08 * Math.sin(t * i)); } burst(d, at, .04, g * .5, 2600, 1800, 500); }
  function fiddle(d, at, m, len, g) { const f = hz(m); vox(d, at, len * 1.06, { f0: [f * .985, f, f, f, f, f], F: [[310, 150], [620, 200], [1250, 420], [2700, 500]], amp: [0, .7, 1, .9, .95, .8, .5, 0], breath: .05, vib: [5.3, .007], jit: .003, g, tilt: 4200 }); }
  /** melody = [midi, beats, ...] (0 = rest); chords = one [bass, a, b, c] per bar; style: 3 = waltz, 4 = stride, 0 = broken chords */
  function song(bpm, mel, chords, beats, inst, back, style, g = .5) {
    let len = 0; for (let i = 1; i < mel.length; i += 2) len += mel[i]; const q = 60 / bpm, d = blank(len * q + 1.8); let t = 0;
    for (let i = 0; i < mel.length; i += 2) { if (mel[i]) inst(d, t * q + R(0, .012), mel[i], mel[i + 1] * q, R(.8, 1)); t += mel[i + 1]; }
    chords.forEach((c, b) => { const at = b * beats; for (let i = 0; i < beats; i += style ? 1 : .5) { const s = (at + i) * q + R(0, .014); if (at + i >= len) break; if (!style) back(d, s, c[[0, 1, 2, 3, 2, 1][Math.round(i * 2) % 6]], q, g * R(.6, .85)); else if (!i || (style === 4 && i === 2)) back(d, s, c[0] - (i ? 5 : 0), q, g); else for (const m of c.slice(1)) back(d, s, m, q * .5, g * .45); } });
    return finish(d);
  }
  const CAT = (a, b, c) => [[a, 170], [b, 240], [c || [3500, 3900, 3800, 3500], 420], [5600, 900]];
  const scaleF = (F, k) => F.map(([f, b]) => [Array.isArray(f) ? mul(f, k) : f * k, b * k]);
  const blow = (len, F, amp, hp, o = {}) => { const d = blank(len + .04); vox(d, .004, len, { voice: 0, breath: 1, F, amp, hp, ...o }); return finish(d); };
  const meow = (len, f0, F, o = {}) => { const p = R(.94, 1.07), d = blank(len * 1.1 + .06), l = len * R(.92, 1.08); vox(d, .01, l, { f0: mul(f0, p), F: scaleF(F, R(.96, 1.05)), amp: o.amp || [0, .35, .8, 1, .95, .75, .4, .12, 0], breath: o.breath ?? [.05, .03, .03, .05, .09], vib: o.vib || [R(5, 7), .008], jit: .012, rough: o.rough || 0, am: o.am, amd: o.amd, tilt: 4300 }); return finish(d); };
  const paw = (len, f) => { const d = blank(len), p = R(.88, 1.12); f(d, p); return finish(d); };
  const BONE = [1, 1.73, 2.9, 4.4];
  /** a whistled line: a sine that follows the points */
  function pipe(d, at, dur, pts, g, breath = 0) { const i0 = Math.floor(at * sr), n = Math.min(Math.floor(dur * sr), d.length - i0); let ph = 0, y = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * track(pts, u) / sr; if (breath) y += ((rng.next() * 2 - 1) - y) * .3; d[i0 + i] += (Math.sin(ph) + .12 * Math.sin(2 * ph) + y * breath) * g * Math.sin(Math.PI * pow(u, .8)) ** 1.4; } }
  /** a boot: the heel, then the ball of the foot; `k` = the ground answering */
  const boot = (len, f) => paw(len, (d, p) => { f(d, 0, p, 1); f(d, R(.06, .085), p * 1.12, .5); });
  /** a sustained tone that repeats without a seam: every partial is a whole number of cycles; `spread` = width of the ensemble in Hz */
  function choir(sec, m, partials, spread, n) { const N = Math.floor(sec * sr), o = new Float32Array(N), f = hz(m); let pk = 1e-9; partials.forEach((g, h) => { for (let k = 0; k < n; k++) { const c = Math.round((f * (h + 1) + (n > 1 ? (k / (n - 1) - .5) * spread * (1 + h * .35) : 0)) * sec), w = TAU * c / N, ph = rng.next() * TAU, a = g / n * (n === 2 && k ? .4 : R(.8, 1)); if (c / sec > sr * .45) continue; const c2 = 2 * Math.cos(w); let y1 = Math.sin(ph - w) * a, y2 = Math.sin(ph - 2 * w) * a; for (let i = 0; i < N; i++) { const y = c2 * y1 - y2; o[i] += y; y2 = y1; y1 = y; } } }); for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(o[i])); for (let i = 0; i < N; i++) o[i] *= .9 / pk; return toBuffer(o); }
  /** a tuned bell: exact partials, so that tunes stay in tune */
  const bell = (len, m, t60, bright) => { const d = blank(len), f = hz(m); ring(d, 0, [[.5, .5, 1], [1, 1, .8], [1.2, .5, .6], [1.5, .3, .42], [2, .75, .5], [2.51, .2, .25], [3, .28 * bright, .2], [4.1, .2 * bright, .12], [5.4, .1 * bright, .07]].flatMap(([k, g, t]) => [[f * k * .9995, g * .74, t60 * t], [f * k * 1.0011, g * .26, t60 * t]]), .5); burst(d, 0, .03, .25 * bright, 2600, 900, 300); return finish(d); };
  const clicks = (len, n, f0, f1, t60, shape) => { const d = blank(len + .05); for (let k = 0; k < n; k++) { const u = shape(k / n), g = R(.35, 1); ring(d, u * len, modes(R(f0, f1), BONE, t60), .5 * g); grain(d, u * len, .0025, .5 * g, .35); } return finish(d); };

  // name: [variants, render(i), sample rate]
  const RENDER = {
    __proto__: null,
    white: [1, () => noise(2.3, 'white')], pink: [1, () => noise(5.1, 'pink')], brown: [1, () => noise(6.3, 'brown')],
    // --- creatures of the city
    ask: [4, () => meow(.52, [455, 540, 610, 690, 730, 715], CAT([420, 700, 1050, 1150, 900], [1900, 2350, 2150, 1950, 1900]))],
    plead: [4, () => meow(.82, [470, 610, 700, 690, 610, 520, 450], CAT([420, 620, 1150, 1300, 1050, 720, 520], [1900, 2450, 2200, 1850, 1600, 1300, 1150]))],
    happy: [4, () => meow(.44, [540, 660, 740, 690, 600], CAT([450, 800, 1200, 1000, 700], [2100, 2400, 2100, 1900, 1700]))],
    coo: [3, () => { const d = blank(1.5), p = R(.92, 1.08); let t = .01; for (const [l, f0, g] of [[.22, [300, 330, 310], .5], [.52, [320, 400, 420, 370], 1], [.38, [350, 330, 290], .7]]) { vox(d, t, l, { f0: mul(f0, p), F: [[430, 110], [900, 260]], amp: [0, .8, 1, .9, .5, 0], am: 18, amd: .5, breath: .05, tilt: 1200, g }); t += l + .05; } return finish(d); }, 16000],
    flap: [4, () => { const d = blank(.75); let t = 0; for (let k = 0; k < 6; k++) { const g = pow(.8, k); puff(d, t, .075, 1.1 * g, 1900, 180, .3); burst(d, t + .012, .018, .5 * g, 2600, 1200, 300); t += R(.088, .11); } return finish(d); }],
    gull: [3, i => { const d = blank(1.7), p = R(.9, 1.08); let t = .01; for (let k = 0; k < 2 + i; k++) { const l = k ? .26 : .5; vox(d, t, l, { f0: mul(k ? [900, 1200, 1050, 800] : [780, 1120, 1240, 1150, 860], p), F: [[1400, 300], [2500, 400], [3900, 700]], amp: [0, .7, 1, .9, .5, 0], rough: .25, jit: .02, breath: .06, g: k ? .75 : 1 }); t += l + .06; } return finish(d); }, 24000],
    owl: [2, () => { const d = blank(2.6), p = R(.94, 1.06); for (const [t, l, g] of [[.01, .3, .7], [.55, .16, .5], [.78, .16, .55], [1.15, .75, 1]]) vox(d, t, l, { f0: mul([335, 352, 350, 330], p), F: [[420, 120], [800, 300]], amp: [0, .8, 1, 1, .7, 0], breath: .06, tilt: 700, vib: [6, .01], g }); return finish(d); }, 16000],
    // --- people and horses
    whoa: [2, () => { const d = blank(.85); call(d, .01, [[.62, [150, 176, 158, 122, 104], 'u', 'o']], R(.92, 1.1), { cons: 0 }); return finish(d); }, 24000],
    hup: [3, () => { const d = blank(.32); call(d, .01, [[.17, [135, 172, 128], 'r', 'A']], R(.88, 1.15), { breath: .16, cons: 0 }); return finish(d); }, 24000],
    grunt: [3, () => { const d = blank(.4); call(d, .01, [[.24, [118, 112, 92], 'r', 'r']], R(.9, 1.15), { breath: .22, cons: 0 }); return finish(d); }, 24000],
    aww: [3, () => { const d = blank(.85); call(d, .01, [[.6, [236, 268, 246, 196], 'a', 'o']], R(.94, 1.1), { k: 1.13, breath: .12, cons: 0 }); return finish(d); }, 24000],
    hello: [3, () => { const d = blank(1.1); call(d, .01, [[.13, [128, 134], 'e', 'e', .7], [.22, [150, 142, 124], 'o', 'u'], [.12, [118, 122], 'i', 'i', .6], [.26, [140, 128, 104], 'A', 'r', .8]], R(.92, 1.12), { breath: .1 }); return finish(d); }, 24000],
    vendor: [6, i => { const d = blank(1.9), w = i % 2, k = w ? 1.13 : 1, p = (w ? 1.75 : 1) * R(.92, 1.1), S = [[[.16, [170, 176], 'e', 'e', .8], [.5, [215, 222, 214, 172], 'i', 'i']], [[.2, [165, 170], 'a'], [.2, [190, 188], 'o', 'e', .9], [.55, [212, 218, 205, 160], 'a', 'o']], [[.42, [205, 214, 200], 'o', 'i'], [.12, [170, 165], 'e', 'e', .7], [.42, [190, 182, 150], 'e', 'r']]][(i >> 1) % 3]; call(d, .01, S, p, { k, breath: .07, rough: w ? 0 : .12 }); return finish(d); }, 16000],
    newsboy: [3, i => { const d = blank(1.5); call(d, .01, [[.26, [330, 345, 320], 'e', 'i'], [.14, [300, 290], 'A', 'r', .8], ...(i ? [[.3, [350, 368, 340], 'i', 'i'], [.24, [310, 290, 250], 'A', 'i', .8]] : [[.44, [352, 372, 356, 270], 'e', 'r']])], R(.94, 1.06), { k: 1.2, rough: .1 }); return finish(d); }, 16000],
    kids: [5, i => { const d = blank(1.6); let t = .01; if (i < 2) for (let k = 0; k < 6; k++) { call(d, t, [[.09, [R(480, 560), R(520, 620), R(430, 480)], 'a', 'e', 1 - k * .12]], 1, { k: 1.28, breath: .16, cons: 0 }); t += R(.13, .17); } else for (let k = rng.int(2, 4); k > 0; k--) { call(d, t, [[R(.16, .36), [R(380, 460), R(480, 590), R(400, 470)], 'iea'[k % 3], 'oai'[k % 3], R(.6, 1)]], 1, { k: 1.26 }); t += R(.28, .42); } return finish(d); }, 16000],
    mumble: [4, i => { const d = blank(2.4); talk(d, .01, R(1.2, 2.2), i & 1 ? 205 : 112, i & 1 ? 1.13 : 1, .8); return finish(d); }, 16000],
    babble: [2, i => { const d = blank(10.5); for (const [f, k, g] of i ? [[210, 1.14, .7], [118, 1, .9]] : [[104, .97, 1], [190, 1.12, .8]]) talk(d, rng.next() * .5, 8.6, f, k, g); return wrap(d, 9 + i * .7); }, 11025],
    hoof: [6, () => paw(.13, (d, p) => { ring(d, 0, modes(700 * p, [1, 1.62, 2.42, 3.7], .085, .55), .95); sweep(d, 0, .035, 260 * p, 150 * p, .35, .3, .0006); burst(d, 0, .012, 1.3, 4200, 2200, 500); ring(d, R(.003, .007), modes(2300 * p, BAR, .016), .1); })],
    stones: [1, () => { const d = blank(3.4); for (let k = 0; k < 150; k++) { const t = rng.next() * 3.1, g = .12 + .88 * pow(rng.next(), 2.6); ring(d, t, modes(R(120, 270), BOX, .04), g * .5); grain(d, t, R(.004, .014), g * .7, R(.1, .35)); } return wrap(d, 3.1); }, 24000],
    jingle: [4, () => { const d = blank(.5); for (let k = 0; k < 6; k++) { const t = pow(rng.next(), 1.2) * .24; ring(d, t, modes(R(2100, 3300), [1, 1.43, 2.1], .13), R(.12, .5)); grain(d, t, .002, .12, .6); } return finish(d); }],
    snort: [3, () => { const d = blank(.85); vox(d, .005, .62, { voice: 0, breath: 1, F: [[620, 300], [1500, 500], [2800, 900]], amp: [0, 1, .9, .7, .5, .25, 0], hp: 150, am: [24, 21, 15], amd: .8 }); return finish(d); }],
    // --- things
    creakW: [4, () => { const d = blank(1.05), p = R(.85, 1.15), m = [[310 * p, 1, .03], [525 * p, .7, .024], [880 * p, .45, .018], [1450 * p, .2, .012]]; creak(d, .01, R(.55, .85), mul([24, 34, 52, 40, 27], R(.85, 1.2)), m, .5); return finish(d); }],
    creakI: [3, () => { const d = blank(1.9), p = R(.9, 1.1), m = [[610 * p, .8, .07], [1120 * p, .8, .05], [1730 * p, .45, .04], [2580 * p, .2, .03]]; creak(d, .01, 1.45, [58, 78, 105, 92, 120, 84, 60], m, .4, .05, [.15, .6, 1, .7, 1, .6, .1]); return finish(d); }],
    bale: [3, () => { const d = blank(.6), p = R(.92, 1.08); sweep(d, 0, .28, 118 * p, 46 * p, 1.4, .2, .002); burst(d, 0, .14, 2.4, 700, 180, 30, 6, .002); puff(d, .02, .34, .5, 3000, 700, .2); return finish(d); }],
    clunk: [4, () => { const d = blank(.3), p = R(.85, 1.15); ring(d, 0, modes(185 * p, BOX, .13), .9); burst(d, 0, .03, 1.2, 1700, 600, 70); sweep(d, 0, .08, 140 * p, 80, .7, .3, .001); return finish(d); }],
    can: [3, () => { const d = blank(.75), m = modes(R(780, 1050), TIN, .07); let t = 0, g = 1; for (let k = 0; k < 6; k++) { ring(d, t, m, g * .5, R(.97, 1.04)); grain(d, t, .003, g * .4, .5); t += R(.06, .15); g *= .68; } return finish(d); }],
    bottle: [3, () => { const d = blank(.85), m = modes(R(1450, 1900), [1, 2.32, 4.25], .13); let t = 0, g = 1; for (let k = 0; k < 5; k++) { ring(d, t, m, g * .5, R(.985, 1.015)); ring(d, t, [[R(280, 330), .25, .05]], g); t += R(.08, .19); g *= .6; } return finish(d); }],
    paper: [4, () => { const d = blank(.5); for (let k = 0; k < 60; k++) grain(d, pow(rng.next(), 1.3) * .42, R(.001, .008), .08 + .9 * pow(rng.next(), 3), R(.3, .75)); puff(d, 0, .34, .3, 4500, 1200, .3); return finish(d); }],
    leaves: [3, () => { const d = blank(.55); for (let k = 0; k < 90; k++) grain(d, rng.next() * .45, R(.001, .004), .05 + .5 * pow(rng.next(), 2), R(.4, .8)); puff(d, 0, .4, .25, 5200, 1800, .3); return finish(d); }],
    cloth: [4, () => { const d = blank(.42); puff(d, 0, .22, 1.2, 1300, 160, .22); burst(d, .02, .03, .9, 2300, 900, 200, 6, .003); puff(d, .16, .18, .4, 1800, 300, .3); return finish(d); }],
    roll: [1, () => { const d = blank(3.4); for (let k = 0; k < 170; k++) { const t = rng.next() * 3.1, g = R(.3, 1) * (.55 + .45 * Math.sin(TAU * t / .62)); ring(d, t, modes(R(92, 108), BOX, .09), g * .4); grain(d, t, .008, g * .35, .15); } return wrap(d, 3.1); }, 24000],
    hammer: [3, () => { const d = blank(.55), p = R(.95, 1.05); ring(d, 0, modes(980 * p, BAR, .3), .5); ring(d, .001, modes(610 * p, TIN, .12), .4); burst(d, 0, .02, 1, 3800, 1500, 200); return finish(d); }],
    knock: [3, () => { const d = blank(.22), p = R(.92, 1.08); ring(d, 0, modes(430 * p, BOX, .07), .8); burst(d, 0, .015, 1.2, 3000, 1200, 200); return finish(d); }],
    broom: [4, () => { const d = blank(.62); puff(d, 0, R(.38, .5), 1, 3600, 900, .45); for (let k = 0; k < 40; k++) { const u = rng.next(); grain(d, .04 + u * .38, R(.001, .003), .3 * Math.sin(Math.PI * u), .5); } return finish(d); }],
    shovel: [3, () => { const d = blank(1.35); for (let k = 0; k < 70; k++) { const u = rng.next(); grain(d, u * .34, R(.002, .008), R(.1, .5) * Math.sin(Math.PI * u), R(.2, .5)); } ring(d, .02, modes(1250, TIN, .12), .16); for (let k = 0; k < 55; k++) { const u = pow(rng.next(), 1.5); grain(d, .78 + u * .4, R(.004, .014), (1 - u) * R(.2, .9), R(.08, .3)); } sweep(d, .78, .1, 150, 80, .6, .3, .003); return finish(d); }],
    latch: [4, () => { const d = blank(.16), p = R(.88, 1.12); ring(d, 0, modes(820 * p, TIN, .05), .4); burst(d, 0, .007, 1.2, 5500, 3000, 700); const t = R(.03, .05); ring(d, t, modes(560 * p, TIN, .06), .35); burst(d, t, .009, 1, 4000, 2000, 400); return finish(d); }],
    clink: [3, () => { const d = blank(.35), p = R(.94, 1.06); ring(d, 0, modes(1180 * p, [1, 2.2, 3.9], .16), .5); burst(d, 0, .006, .5, 5000, 3000, 600); ring(d, .055, modes(1180 * p, [1, 2.2, 3.9], .1), .16); return finish(d); }],
    crackle: [1, () => { const d = blank(9.4); for (let i = 0; i < 160; i++) { const at = rng.next() * 9, g = .05 + .95 * pow(rng.next(), 4.5); grain(d, at, R(.001, .007), g, R(.12, .55)); if (chance(.2)) for (let k = 0, q = at; k < 6; k++) { q += R(.004, .02); grain(d, q, .002, g * R(.2, .6), .5); } } return wrap(d, 9); }, 24000],
    bubbles: [1, () => { const d = blank(5.5); for (let i = 0; i < 95; i++) { const f = R(320, 1300), g = .1 + .9 * pow(rng.next(), 2); sweep(d, rng.next() * 5.2, R(.03, .09), f, f * R(1.2, 1.8), g, .5, .008); } return wrap(d, 5.2); }, 16000],
    shipBell: [1, () => { const d = blank(2.6); ring(d, 0, modes(760, BELL, 2.2, .35), .5); burst(d, 0, .008, .4, 4000, 2000, 500); return finish(d); }, 24000],
    shopBell: [2, () => { const d = blank(1); const m = modes(1750, BELL.slice(1), .6, .5); let t = 0; for (const g of [1, .6, .75, .4, .25]) { ring(d, t, m, g * .4, R(.995, 1.005)); t += R(.08, .13); } return finish(d); }, 24000],
    train: [1, () => { const d = blank(9), n = d.length; let y = 0, z = 0; const e = t => Math.sin(Math.PI * clamp(t / 9, 0, 1)) ** 2; for (let i = 0; i < n; i++) { y += ((rng.next() * 2 - 1) - y) * .03; z += (y - z) * .06; d[i] = z * 9 * e(i / sr); } for (let t = .5; t < 8.4; t += .56) for (const o of [0, .11]) { ring(d, t + o, modes(R(150, 175), BOX, .09), .4 * e(t)); burst(d, t + o, .04, .8 * e(t), 900, 400, 80); } for (let t = .3; t < 8.6; t += .28) puff(d, t, .2, .35 * e(t), 700, 150, .2); return finish(d); }, 12000],
    note: [2, i => { const d = blank(2.4), f = hz(i ? 74 : 62), ms = []; for (let k = 1; k < 7; k++) for (const s of [-1, 1]) ms.push([f * k * (1 + s * .0006) * Math.sqrt(1 + .0003 * k * k), .5 / pow(k, 1.7), 2.1 / (1 + .5 * k) * (i ? .8 : 1)]); ring(d, 0, ms, .8); burst(d, 0, .02, .2, 1100, 500, 80); return finish(d); }, 24000],
    // --- boots
    sCobble: [6, () => boot(.24, (d, t, p, g) => { ring(d, t, modes(310 * p, BOX, .045), .5 * g); burst(d, t, .06, 1.5 * g, 2300 * p, 600, 90, 6, .0008); sweep(d, t, .06, 150 * p, 85, .5 * g, .3, .001); grain(d, t + .015, .03, .22 * g, .3); })],
    sStone: [6, () => boot(.24, (d, t, p, g) => { ring(d, t, modes(520 * p, BOX, .032), .5 * g); burst(d, t, .045, 1.1 * g, 3000 * p, 900, 160, 6, .0006); sweep(d, t, .05, 170 * p, 95, .35 * g, .3, .001); })],
    sWood: [6, () => boot(.34, (d, t, p, g) => { ring(d, t, modes(148 * p, BOX, .13), .7 * g); sweep(d, t, .12, 135 * p, 78, .7 * g, .25, .001); burst(d, t, .05, .9 * g, 1500, 420, 80, 6, .001); if (chance(.2)) ring(d, t + .02, modes(420 * p, BAR, .05), .12 * g); })],
    sMetal: [6, () => boot(.5, (d, t, p, g) => { ring(d, t, modes(395 * p, TIN, .3), .24 * g); ring(d, t, modes(1240 * p, BAR, .12), .07 * g); burst(d, t, .05, 1.1 * g, 2100, 600, 110, 6, .0008); sweep(d, t, .09, 140 * p, 82, .5 * g, .3, .001); })],
    sGravel: [6, () => boot(.32, (d, t, p, g) => { sweep(d, t, .06, 120 * p, 75, .35 * g, .3, .002); burst(d, t, .12, .8 * g, 2400, 1300, 350, 4, .006); for (let k = 0; k < 26; k++) grain(d, t + pow(rng.next(), 1.4) * .15, R(.002, .008), R(.15, .6) * g, R(.18, .5)); })],
    scuff: [3, () => paw(.42, (d, p) => { puff(d, 0, .26, 1.3, 2300 * p, 420, .22); for (let k = 0; k < 22; k++) grain(d, rng.next() * .24, R(.002, .009), R(.1, .35), .3); burst(d, .24, .06, 1, 1200, 400, 80); sweep(d, .24, .09, 130, 72, .7, .3, .002); })],
    // --- the lamplighter
    breath: [4, i => blow(i & 1 ? .34 : .28, [[780, 380], [1500, 460], [2700, 700]], [0, .55, 1, .75, .2, 0], 380, { f0: 118, voice: i & 1 ? .05 : 0 })],
    ouch: [3, () => { const d = blank(.45), p = R(.93, 1.07); call(d, .01, [[.27, [132 * p, 148 * p, 126 * p, 98 * p], 'A', 'r']], 1, { breath: .16, cons: 0, vib: [5, 0] }); return finish(d); }, 24000],
    bail: [5, () => { const d = blank(.3), p = R(.9, 1.12); creak(d, .005, R(.12, .2), [170, 235, 190], [[1020 * p, .8, .03], [1640 * p, .4, .025], [2350 * p, .12, .02]], .5, .05, [.1, .8, 1, .5, .1]); return finish(d); }, 24000],
    glug: [4, () => { const d = blank(.42); let t = 0; for (let k = 0; k < 3; k++) { const f = R(230, 330); sweep(d, t, .13, f, f * R(1.5, 1.8), R(.6, 1), .5, .008); burst(d, t, .06, .3, 1200, 600, 200, 5, .004); t += R(.09, .13); } return finish(d); }, 24000],
    match: [3, () => { const d = blank(.85), n = 90; for (let k = 0; k < n; k++) grain(d, .2 * pow(k / n, .85) + R(0, .003), R(.002, .006), R(.2, .7) * (.4 + k / n), .5); puff(d, 0, .22, .8, 5200, 1500, .7); burst(d, .19, .5, 1.7, 3600, 1300, 350, 5, .02); for (let k = 0; k < 12; k++) grain(d, .25 + rng.next() * .4, .002, R(.1, .3), .6); return finish(d); }, 32000],
    flint: [3, () => { const d = blank(.3); for (const [t, g] of [[0, .6], [.12, 1]]) { ring(d, t, modes(R(1900, 2300), [1, 1.6, 2.3], .025), .35 * g); for (let k = 0; k < 16; k++) grain(d, t + rng.next() * .05, R(.001, .003), R(.2, .7) * g, .5); } return finish(d); }, 32000],
    // --- light
    /** gas catching fire: a soft push of air, then the flame finds its note */
    whoomp: [4, () => { const d = blank(1.05), p = R(.92, 1.08); sweep(d, .012, .42, 128 * p, 47, 1.2, .22, .014); burst(d, 0, .5, 1.9, 780 * p, 170, 60, 4.5, .03); puff(d, .03, .55, .6, 1700, 420, .2); for (let k = 0; k < 6; k++) burst(d, .22 + k * .07 + R(0, .02), .06, .2, 700, 300, 90); return finish(d, .95, 1.1); }, 32000],
    /** the glass of the lamp answers: warm, with a slow beat */
    ting: [3, i => { const m = [62, 74, 86][i], d = blank([4, 3.2, 2.2][i]), f = hz(m), T = [3.6, 2.8, 1.9][i]; ring(d, 0, [[f * .9995, .78, T], [f * 1.0009, .3, T * .9], [f * 2.0, .26, T * .6], [f * 2.76, .1, T * .3], [f * 3.01, .08, T * .28], [f * 5.4, .035, T * .1]], .6); sweep(d, 0, .05, f * .5, f * .5, .12, .3, .004); const a = Math.floor(.005 * sr); for (let k = 0; k < a; k++) d[k] *= .5 - .5 * Math.cos(Math.PI * k / a); return finish(d); }, 24000],
    snap: [4, () => { const d = blank(.34); for (let k = 0; k < 9; k++) { const t = k ? pow(rng.next(), 1.7) * .2 : 0, g = k ? R(.2, .6) : 1; burst(d, t, R(.008, .03), 2.4 * g, 5200, 1500, 250, 5); } sweep(d, 0, .05, 420, 120, .5, .2); ring(d, 0, modes(760, TIN, .05), .15); return finish(d, .95, 1.3); }, 32000],
    lBuzz: [1, () => { const d = blank(2.1); for (let k = 0; k < 200; k++) { const g = (k & 1 ? .6 : 1) * R(.75, 1); ring(d, k / 100, [[320, .8, .012], [780, .5, .008], [1700, .25, .005]], g * .5); grain(d, k / 100, .003, .25 * g, .4); } return wrap(d, 2); }, 22050],
    // --- work
    tick: [4, i => { const d = blank(.1); ring(d, 0, modes(i & 1 ? 860 : 1060, [1, 2.1, 3.2], .02), .6); ring(d, 0, modes(260, BOX, .035), .45); return finish(d); }, 24000],
    ratchet: [4, () => { const d = blank(.14), p = R(.93, 1.08); ring(d, 0, modes(1180 * p, TIN, .045), .4); ring(d, 0, modes(290 * p, BOX, .05), .6); burst(d, 0, .02, .8, 3000, 1200, 300); return finish(d); }, 24000],
    spanner: [4, () => { const d = blank(.5), p = R(.92, 1.1); ring(d, 0, modes(880 * p, BAR, .22), .35); ring(d, .002, modes(300 * p, BOX, .06), .5); let t = .1; for (let k = 0; k < 4; k++) { ring(d, t, modes(1420 * p, TIN, .03), .18 * R(.6, 1)); t += R(.045, .06); } return finish(d); }, 24000],
    chain: [3, () => { const d = blank(1.3); for (let k = 0; k < 34; k++) { const t = k * .034 + R(0, .02); ring(d, t, modes(R(1050, 2100), TIN, .05), R(.1, .35)); if (k % 4 === 0) ring(d, t, modes(R(260, 330), BOX, .05), .4); } return finish(d); }, 24000],
    /** a stiff valve: stick-slip fast enough to sing */
    squeal: [3, i => { const d = blank(.8), p = R(.9, 1.1), a = [[330, 420, 380], [290, 350, 440], [400, 360, 300]][i]; creak(d, .01, R(.5, .65), mul(a, p), [[820 * p, .8, .02], [1330 * p, .5, .016], [2100 * p, .15, .01]], .35, .025, [.1, .7, 1, .8, .2]); return finish(d); }, 24000],
    lever: [3, () => { const d = blank(.75), p = R(.94, 1.06); creak(d, 0, .12, 70, [[360 * p, .8, .04], [700 * p, .4, .03]], .2); sweep(d, .13, .2, 120, 52, 1.1, .2, .001); ring(d, .13, modes(205 * p, BOX, .16), .7); ring(d, .13, modes(640 * p, TIN, .3), .25); burst(d, .13, .05, 1.4, 2200, 600, 80); return finish(d); }, 32000],
    crack: [3, () => { const d = blank(.6); for (let k = 0; k < 9; k++) { const t = k ? pow(rng.next(), 1.5) * .28 : 0, g = k ? R(.2, .6) : 1; ring(d, t, modes(R(260, 420), BOX, .05), .5 * g); burst(d, t, .03, 1.6 * g, 3200, 900, 150); } return finish(d); }, 24000],
    // --- machines that run (loops)
    /** two double strokes of a steam engine: valve gear, exhaust, the crosshead knocking */
    lEngine: [1, () => { const d = blank(3); for (let k = 0; k < 4; k++) { const t = k * .6 + .05, g = k & 1 ? .8 : 1; burst(d, t, .42, 1.5 * g, 950, 260, 60, 5, .03); sweep(d, t + .02, .24, 88, 46, 1 * g, .3, .01); ring(d, t + .3, modes(k & 1 ? 330 : 290, BOX, .07), .3); ring(d, t + .31, modes(880, TIN, .06), .07); ring(d, t + .46, modes(520, BAR, .06), .09); } return wrap(d, 2.4); }, 16000],
    lBoiler: [1, () => { const d = blank(5.6); for (let k = 0; k < 120; k++) burst(d, rng.next() * 5, R(.05, .3), R(.1, .5), R(160, 420), 120, 40, 4, .02); for (let k = 0; k < 50; k++) { const f = R(110, 260); sweep(d, rng.next() * 5, R(.05, .12), f, f * 1.5, R(.05, .2), .5, .01); } return wrap(d, 5); }, 11025],
    lPump: [1, () => { const d = blank(3.4); puff(d, .05, 1.0, 1, 900, 200, .6); ring(d, 1.05, modes(240, BOX, .12), .5); sweep(d, 1.05, .22, 105, 55, .9, .3, .003); puff(d, 1.35, .9, .7, 600, 150, .3); ring(d, 2.3, modes(310, BOX, .08), .3); for (let k = 0; k < 22; k++) { const f = R(210, 520); sweep(d, 1.1 + rng.next() * 1.1, R(.05, .1), f, f * 1.6, R(.08, .25), .5, .01); } return wrap(d, 2.7); }, 16000],
    /** the great clock: two heavy beats and the small wheels between them */
    lClock: [1, () => { const d = blank(2.4); for (const [t, f] of [[.02, 520], [1.02, 445]]) { ring(d, t, modes(f, [1, 2.1, 3.2], .05), .7); ring(d, t, modes(130, BOX, .12), .8); } for (let k = 0; k < 16; k++) ring(d, k * .125 + .06, modes(R(1250, 1500), TIN, .018), R(.04, .09)); return wrap(d, 2); }, 16000],
    lDynamo: [1, () => { const n = Math.floor(2 * sr), d = new Float32Array(Math.floor(2.05 * sr)); for (let i = 0; i < n; i++) { const t = i / sr; let y = 0; for (const [f, g] of [[50, .5], [100, 1], [150, .35], [200, .5], [300, .22], [400, .12], [600, .05]]) y += g * Math.sin(TAU * f * t + f); d[i] = y * (.85 + .15 * Math.sin(TAU * 6 * t)); } return wrap(d, 2); }, 11025],
    lOrrery: [1, () => { const d = blank(5.4); for (let k = 0; k < 32; k++) ring(d, k * .15 + .01, modes(R(1000, 1200), [1, 2.1], .016), R(.1, .2)); [74, 81, 78, 86].forEach((m, k) => { const f = hz(m); ring(d, k * 1.2 + .3, [[f, .5, 1.1], [f * 2.01, .12, .5]], .22); }); return wrap(d, 4.8); }, 16000],
    // --- what lives in the dark
    /** words that are almost there */
    whisper: [5, () => { const d = blank(2), v = 'aeiouA'; let t = .02; for (let k = 0, n = rng.int(4, 7); k < n && t < 1.6; k++) { const a = VOW[v[rng.int(0, 5)]], b = VOW[v[rng.int(0, 5)]], l = R(.12, .3); vox(d, t, l, { voice: 0, breath: 1, F: [[[a[0], b[0]], 160], [[a[1], b[1]], 210], [[a[2], b[2]], 320]], amp: [0, .7, 1, .6, .15], hp: 420, tilt: 4000, g: R(.45, 1) }); if (chance(.5)) puff(d, t - .02, .09, .12, 4200, 1800, .6); t += l * R(.8, 1.15) + (chance(.25) ? .16 : 0); } return finish(d); }, 24000],
    dryClick: [5, () => clicks(R(.35, .6), rng.int(6, 12), 900, 1500, .014, u => pow(u, R(.7, 1.6))), 24000], scuttle: [4, () => clicks(.55, 26, 750, 1450, .011, u => u + R(0, .02)), 24000],
    /** something very large turns over in its sleep */
    groan: [3, i => { const d = blank(3.3); vox(d, .01, R(2.5, 3.1), { f0: mul([47, 54, 58, 53, 44, 38], [1, 1.12, .92][i]), rough: .5, jit: .02, breath: .12, F: [[[240, 330, 380, 300, 220], 90], [[520, 640, 700, 600, 480], 150], [1150, 400]], amp: [0, .5, .9, 1, .7, .35, 0], tilt: 1500 }); return finish(d); }, 16000],
    drip: [5, () => { const d = blank(.3), f = R(620, 1150); sweep(d, 0, .07, f * .7, f * 1.35, 1, .5, .003); sweep(d, .045, .05, f * 1.5, f * 1.9, .35, .5, .003); burst(d, 0, .02, .3, 3000, 1500, 600); return finish(d); }, 24000],
    // --- morning
    bird: [8, i => { const d = blank(1.5), b = [2100, 2500, 2900, 1900, 3200, 2300, 2700, 2000][i]; let t = .01; if (i % 4 === 3) { for (let k = 0; k < 4; k++) { const f = b * [1, 1.19, .89, 1.12][k], l = R(.14, .24); pipe(d, t, l, [f * .97, f, f * 1.03, f * .98], R(.7, 1)); t += l + .03; } } else if (i % 4 === 2) for (let k = 0; k < 9; k++) { pipe(d, t, .055, [b * 1.1, b * .9], .5 + k * .05); t += .085; } else for (let k = 0, n = rng.int(3, 6); k < n; k++) { const f = b * R(.85, 1.2), l = R(.06, .15); pipe(d, t, l, chance(.5) ? [f, f * 1.3, f * 1.1] : [f * 1.25, f * .95, f], R(.5, 1)); t += l + R(.02, .1); } return finish(d); }, 16000],
    // --- bells and big things
    chime: [1, () => bell(5, 62, 4.8, 1), 24000], hourBell: [1, () => bell(7, 45, 7.5, .8), 16000],
    chuff: [4, () => { const d = blank(.55), p = R(.93, 1.07); burst(d, 0, .45, 1.9, 1300 * p, 340, 70, 5, .018); sweep(d, 0, .22, 92, 52, .8, .3, .01); return finish(d); }, 16000],
    brake: [1, () => { const d = blank(2.7); creak(d, .02, 2.4, [520, 500, 470, 400, 260], [[1040, .7, .02], [1560, .4, .016], [560, .3, .02]], .2, .02, [.1, .7, 1, .8, .5, .1]); puff(d, 0, 2.5, .35, 1700, 500, .5); return finish(d); }, 24000],
    // --- music
    /** harmonium: two reeds of each note, a little apart */
    reed: [2, i => choir(4, i ? 62 : 50, [1, .55, .62, .3, .34, .16, .14, .08, .06, .03], .75, 2), 16000],
    /** a few low strings */
    strings: [2, i => choir(6, i ? 50 : 38, [1, .8, .55, .42, .3, .2, .14, .1, .07, .05, .03], 1.6, 5), 11025],
    /** a comb of steel: the music box */
    box: [2, i => { const d = blank(1.9), f = hz(i ? 86 : 74); ring(d, 0, [[f, 1, 1.7], [f * 2.003, .1, .7], [f * 3.02, .12, .4], [f * 6.27, .06, .12]], .6); ring(d, 0, modes(1900, BAR, .02), .05); return finish(d); }, 24000],
    barrel: [1, () => song(152, [67, 1, 71, 1, 74, 1, 76, 1.5, 74, .5, 71, 1, 72, 1, 69, 1, 66, 1, 67, 2, 62, 1, 64, 1, 67, 1, 72, 1, 71, 1.5, 69, .5, 67, 1, 69, 1, 73, 1, 76, 1, 74, 3, 79, 1, 78, 1, 76, 1, 74, 1.5, 76, .5, 71, 1, 72, 1, 76, 1, 69, 1, 71, 2, 67, 1, 64, 1, 69, 1, 72, 1, 71, 1, 67, 1, 62, 1, 66, 1, 69, 1, 72, 1, 67, 3], [[43, 59, 62], [48, 60, 64], [50, 60, 66], [43, 59, 62], [48, 60, 64], [43, 59, 62], [45, 61, 64], [50, 60, 66], [43, 59, 62], [43, 59, 62], [45, 60, 64], [43, 59, 62], [48, 60, 64], [43, 59, 62], [50, 60, 66], [43, 59, 62]], 3, organ, organ, 3, .42), 12000],
    fiddle: [1, () => song(76, [69, 1, 71, .5, 74, 1.5, 71, 1, 69, 1.5, 66, .5, 64, 2, 66, 1, 69, .5, 71, .5, 69, 1, 64, 1, 66, 1.5, 64, .5, 62, 2, 74, 1.5, 76, .5, 78, 1, 74, 1, 71, 1.5, 74, .5, 69, 2, 66, 1, 67, .5, 69, .5, 64, 1, 61, 1, 62, 4], [], 4, fiddle, fiddle, 3), 12000],
  };
  /** alley = close hard walls: dense early slaps, short tail; open = a few late reflections, darker */
  function impulse(sec, alley) {
    const n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr), pre = Math.floor((alley ? .005 : .03) * sr), k = 6.9 / sec;
    for (let c = 0; c < 2; c++) { const d = new Float32Array(n); let y = 0; for (let i = pre; i < n; i++) { const s = (i - pre) / sr; y += ((rng.next() * 2 - 1) - y) * ((alley ? .1 : .06) + .35 * exp(-s * (alley ? 7 : 5))); d[i] = y * exp(-s * k) * Math.min(1, (alley ? .4 : .12) + s * (alley ? 12 : 5)); } const m = alley ? 16 : 7; for (let i = 0; i < m; i++) { const s = alley ? .006 + .036 * i / m * R(.8, 1.2) : .045 + .19 * pow(i / m, 1.2) * R(.85, 1.15); grain(d, s, R(.0008, .003), R(.5, 1.1) * exp(-s * 5) * (chance(.5) ? 1 : -1), .35); } b.copyToChannel(d, c); }
    return b;
  }

  return { RENDER, impulse, render(name, i) { const SR = sr, [, f, rate] = RENDER[name]; sr = rate ? Math.min(rate, SR) : SR; try { return f(i); } finally { sr = SR; } } };
}
