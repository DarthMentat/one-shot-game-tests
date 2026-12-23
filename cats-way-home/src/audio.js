// 100% synthesized game audio (plain Web Audio: no assets, no network, no three.js).
// Nothing exists before enable(). One-shots and loops are pre-rendered into small sample sets (a few ms per timer slice);
// each playing sound is a "voice" whose nodes are stopped and disconnected by sweepVoices(); continuous sounds are gated loops.
import { RNG, TAU, clamp, LEVELS } from './data.js';

const VOICE_CAP = 36, OUT_CEIL = .89;
const num = (v, d = 0) => Number.isFinite(v) ? v : d;
const pow = Math.pow, exp = Math.exp, hyp = Math.hypot;

// type: [min interval s, priority, gain, reverb send, audible-anywhere floor]
const CFG = {
  __proto__: null,
  level: [1, 6, 1, .5, 1], advance: [1, 7, 1, .5, 1], lost: [2, 8, 0.8, .55, 1], home: [2, 8, 1, .45, 1], discover: [.8, 6, 1, .5, .9], ability: [.6, 7, 1, .5, 1], exitFound: [1, 6, 1, .5, 1], exitOpen: [1, 6, 1, .5, 1], crossed: [2, 5, 1, .5, 1], escape: [2, 5, 1, .45, 1],
  scare: [.5, 5, 1, .1, 1], jump: [.12, 4, 1.7, .05, 1], climb: [.2, 4, 1, .1, 1], scratch: [.09, 3, 1.4, .1, 1], land: [.1, 4, 1.5, .1, 1], dash: [.2, 4, 1.2, .08, 1], slip: [.3, 4, 1, .12, 1], splash: [.2, 4, 1, .14, 1], bump: [.3, 3, 2, .1, .5],
  hiss: [.5, 5, 1, .12, .1], act: [.5, 3, 1, .1, 1], treat: [.15, 6, 1, .2, 1], sniff: [.5, 4, 1, .05, 1], purr: [2, 3, 1, 0, 1], sleep: [2, 3, 3.5, .1, 1], eat: [1, 3, 1.4, .05, 1], meow: [1, 7, 0.66, .25, 1], homeDoor: [1, 7, 1, .25, .6],
  driver: [1, 5, 1, .3, .3], drayGo: [1, 5, 1, .2, .3], lampLit: [.5, 3, 2.2, .2, .05], thud: [.2, 3, 1.2, .14, .05], work: [.25, 2, 1.5, .16, 0], greet: [1, 5, 1, .15, .2], bowl: [1, 5, 1.6, .12, .2], gateOpen: [1, 6, 1, .3, .4],
  bark: [.16, 5, 1, .22, .06], yelp: [.3, 5, 1, .2, .06], caught: [.5, 6, 1, .1, 1], swipe: [.3, 5, 1, .1, .1], rivalYields: [1, 4, 1, .12, 0], squeak: [.35, 2, 1.4, .12, 0], flutter: [.09, 2, 1, .1, 0],
  whistle: [.8, 4, 1, .4, .06], whoa: [.8, 5, 0.8, .25, .1], creak: [.3, 5, 1, .16, .15], crash: [.1, 6, 1.45, .24, .15], rustle: [.12, 3, 1.6, .06, 0],
};
// throttled separately for each kind
const PER_KIND = { __proto__: null, hiss: 1, bark: 1, work: 1, creak: 1, crash: 1, rustle: 1, discover: 1 };

// wet = extra space of the district; spots: [name, min s, max s]
const THEMES = {
  __proto__: null,
  docks: { wet: 1, spots: [['lap', 1.4, 3.6], ['lap', 2.2, 5.5], ['rigging', 6, 16], ['gull', 9, 26], ['shipBell', 26, 60], ['horn', 30, 70], ['farDog', 40, 90]] },
  industrial: { wet: 1.1, spots: [['steam', 6, 17], ['farHammer', 7, 18], ['clank', 9, 24], ['farWhistle', 40, 90], ['farDog', 40, 90]] },
  tenement: { wet: 1, spots: [['kids', 8, 24], ['laundry', 4, 11], ['farDog', 18, 44], ['baby', 30, 75], ['train', 34, 80], ['windowTalk', 10, 26], ['streetMusic', 55, 130]] },
  market: { wet: .9, spots: [['vendor', 4, 12], ['vendor', 9, 24], ['shopBell', 12, 34], ['kids', 22, 60], ['farDog', 40, 90], ['streetMusic', 50, 120]] },
  townhouse: { wet: .9, spots: [['gust', 6, 16], ['carriage', 20, 50], ['clock', 60, 140], ['farDog', 45, 110], ['parlour', 60, 140]] },
  mansion: { wet: .8, spots: [['owl', 16, 42], ['gust', 9, 24], ['clock', 70, 160], ['carriage', 50, 120], ['waltz', 45, 110]] },
};
const VEH = { __proto__: null, hansom: .6, brougham: .55, cart: .9, wagon: 1.05, dray: 1.2, horsecar: .8 };
// vowels: first three formants
const VOW = { __proto__: null, a: [760, 1250, 2600], A: [620, 1080, 2450], e: [500, 1800, 2550], i: [320, 2250, 2950], o: [470, 860, 2400], u: [330, 800, 2300], r: [460, 1250, 1700] };
/** equally spaced points -> smooth curve (Catmull-Rom) */
function track(p, u) { if (typeof p === 'number') return p; const n = p.length - 1, x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, a = p[i ? i - 1 : 0], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }

export function createAudio(opts = {}) {
  const rng = new RNG(opts.seed ?? (Date.now() & 0x7fffffff)), injected = !!opts.context;
  const R = (a, b) => rng.range(a, b), chance = p => rng.next() < p, mul = (a, k) => a.map(x => x * k);
  let ctx = null, sr = 48000, B = null, M = null, ready = false, readyP = null, muted = false, held = false, L = null, suspendTimer = 0, faults = 0;
  let voices = [], dying = [], amb = null, room = null, levelRef = null, nextCtl = 0, ctlN = 0, acc = 0, evAtt = 1;
  const fault = e => { faults++; if (opts.debug) console.error(e.stack || e); };
  const last = new Map(), lastPick = new Map();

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
  const hz = m => 440 * pow(2, (m - 69) / 12);
  function piano(d, at, m, len, g, det = .0012) { const f = hz(m), T = 2.4 * Math.sqrt(220 / f), ms = []; for (let k = 1; k < 8; k++) for (const s of det ? [-1, 1] : [0]) ms.push([f * k * Math.sqrt(1 + .0005 * k * k) * (1 + s * det), .5 / pow(k, 1.25), Math.min(T / (1 + .3 * k), len * 1.8 + .25)]); ring(d, at, ms, g); grain(d, at, .012, g * .25, .2); }
  function organ(d, at, m, len, g) { const f = hz(m), i0 = Math.floor(at * sr), n = Math.min(Math.floor(len * .94 * sr), d.length - i0), w = TAU * f / sr, t = TAU * 5.6 / sr; for (let i = 0; i < n; i++) { const e = Math.min(1, i / (.025 * sr), (n - i) / (.05 * sr)), p = w * i + .06 * Math.sin(t * i); d[i0 + i] += g * e * (Math.sin(p) + .45 * Math.sin(2 * p) + .28 * Math.sin(3.003 * p) + .12 * Math.sin(4 * p)) * (.92 + .08 * Math.sin(t * i)); } burst(d, at, .04, g * .5, 2600, 1800, 500); }
  function fiddle(d, at, m, len, g) { const f = hz(m); vox(d, at, len * 1.06, { f0: [f * .985, f, f, f, f, f], F: [[310, 150], [620, 200], [1250, 420], [2700, 500]], amp: [0, .7, 1, .9, .95, .8, .5, 0], breath: .05, vib: [5.3, .007], jit: .003, g, tilt: 4200 }); }
  /** melody = [midi, beats, ...] (0 = rest); chords = one [bass, a, b, c] per bar; style: 3 = waltz, 4 = stride, 0 = broken chords */
  function song(bpm, mel, chords, beats, inst, back, style, g = .5) {
    let len = 0; for (let i = 1; i < mel.length; i += 2) len += mel[i]; const q = 60 / bpm, d = blank(len * q + 1.8); let t = 0;
    for (let i = 0; i < mel.length; i += 2) { if (mel[i]) inst(d, t * q + R(0, .012), mel[i], mel[i + 1] * q, R(.8, 1)); t += mel[i + 1]; }
    chords.forEach((c, b) => { const at = b * beats; for (let i = 0; i < beats; i += style ? 1 : .5) { const s = (at + i) * q + R(0, .014); if (at + i >= len) break; if (!style) back(d, s, c[[0, 1, 2, 3, 2, 1][Math.round(i * 2) % 6]], q, g * R(.6, .85)); else if (!i || (style === 4 && i === 2)) back(d, s, c[0] - (i ? 5 : 0), q, g); else for (const m of c.slice(1)) back(d, s, m, q * .5, g * .45); } });
    return finish(d);
  }

  const DOG = [[[640, 930, 800, 660, 560], 170], [[1250, 1520, 1350, 1150, 1000], 220], [[2500, 2700, 2300], 320], [4100, 600]], scaleF = (F, k) => F.map(([f, b]) => [Array.isArray(f) ? mul(f, k) : f * k, b * k]);
  const CAT = (a, b, c) => [[a, 170], [b, 240], [c || [3500, 3900, 3800, 3500], 420], [5600, 900]];
  const meow = (len, f0, F, o = {}) => { const p = R(.94, 1.07), d = blank(len * 1.1 + .06), l = len * R(.92, 1.08); vox(d, .01, l, { f0: mul(f0, p), F: scaleF(F, R(.96, 1.05)), amp: o.amp || [0, .35, .8, 1, .95, .75, .4, .12, 0], breath: o.breath ?? [.05, .03, .03, .05, .09], vib: o.vib || [R(5, 7), .008], jit: .012, rough: o.rough || 0, am: o.am, amd: o.amd, tilt: 4300 }); return finish(d); };
  const bark = (len, f0, k, r) => { const p = R(.93, 1.08), d = blank(len + .1); vox(d, .004, len * R(.92, 1.08), { f0: mul(f0, p), F: scaleF(DOG, k * R(.95, 1.06)), amp: [0, 1, 1, .9, .7, .52, .36, .22, .1, 0], breath: [.3, .12, .1, .2], jit: .03, rough: r, tilt: 3800 }); burst(d, 0, .035, .3, 2600 * k, 1000 * k, 160); return finish(d, .95, 1.1); };
  const paw = (len, f) => { const d = blank(len), p = R(.88, 1.12); f(d, p); return finish(d); };
  const blow = (len, F, amp, hp, o = {}) => { const d = blank(len + .04); vox(d, .004, len, { voice: 0, breath: 1, F, amp, hp, ...o }); return finish(d); };

  // name: [variants, render(i), sample rate]
  const RENDER = {
    __proto__: null,
    white: [1, () => noise(2.3, 'white')], pink: [1, () => noise(5.1, 'pink')], brown: [1, () => noise(6.3, 'brown')],
    // --- paws: a soft pad first, the ground answers, now and then a claw tip
    pCobble: [6, i => paw(.12, (d, p) => { sweep(d, 0, .05, 210 * p, 120 * p, .7, .3, .002); burst(d, 0, .045, 2.2, 1500 * p, 480, 90, 6, .0012); for (let k = 0; k < 4; k++) grain(d, .004 + rng.next() * .05, R(.001, .004), R(.1, .35), .35); if (i % 3 === 0) ring(d, .006, modes(2500 * p, BAR, .012), .1); })],
    pStone: [5, i => paw(.1, (d, p) => { sweep(d, 0, .04, 260 * p, 160 * p, .6, .3, .0015); burst(d, 0, .035, 2.4, 2300 * p, 800, 140, 6, .0008); if (i % 2) ring(d, .005, modes(3000 * p, BAR, .01), .12); })],
    pWood: [6, i => paw(.18, (d, p) => { burst(d, 0, .04, 1.4, 1100 * p, 420, 70, 6, .0012); ring(d, .001, modes(168 * p, BOX, .085, .5), .75); if (i % 3 === 0) ring(d, .007, modes(1500 * p, BAR, .014), .1); })],
    pSoft: [4, () => paw(.16, (d, p) => { sweep(d, 0, .07, 150 * p, 85 * p, .6, .3, .005); burst(d, 0, .08, 2.6, 620 * p, 260, 50, 5, .006); puff(d, .01, .1, .5, 2600, 900); })],
    pDirt: [5, () => paw(.15, (d, p) => { sweep(d, 0, .05, 170 * p, 95 * p, .6, .3, .002); burst(d, 0, .05, 2.2, 900 * p, 380, 80, 6, .002); for (let k = 0; k < 14; k++) grain(d, pow(rng.next(), 1.5) * .11, R(.001, .005), R(.08, .4), R(.15, .4)); })],
    pWater: [5, () => paw(.26, (d, p) => { burst(d, 0, .12, 1.3, 1500 * p, 2600, 300, 6, .006); for (let k = 0; k < 6; k++) { const f = R(420, 1200); sweep(d, R(.01, .16), R(.03, .05), f, f * 1.7, R(.08, .3), .5, .005); } })],
    land: [4, () => paw(.3, (d, p) => { sweep(d, 0, .14, 150 * p, 66 * p, 1, .2, .002); burst(d, 0, .09, 2.4, 850 * p, 260, 45, 6, .002); burst(d, R(.03, .045), .06, 1.1, 1100, 400, 90, 6, .002); })],
    clawWood: [5, () => paw(.26, (d, p) => { const n = 26; for (let k = 0; k < n; k++) { const u = k / n, t = .01 + .17 * pow(u, .85); grain(d, t + R(0, .003), R(.002, .006), (1 - u * .7) * R(.35, 1), R(.2, .45)); if (k % 3 === 0) ring(d, t, modes(340 * p * (1 + u * .3), BOX, .02), .22 * (1 - u * .6)); } sweep(d, 0, .05, 190, 120, .5, .3, .002); })],
    clawStone: [5, () => paw(.22, (d, p) => { for (let k = 0; k < 34; k++) { const u = k / 34, t = .006 + .15 * u; grain(d, t + R(0, .003), R(.0015, .004), (1 - u * .75) * R(.25, .9), R(.3, .6)); if (k % 5 === 0) ring(d, t, modes(1700 * p, BAR, .012), .1 * (1 - u)); } burst(d, 0, .03, 1, 1400, 600, 100); })],
    slip: [2, () => paw(.5, (d, p) => { puff(d, 0, .34, 1.5, 2600 * p, 500, .25); for (let k = 0; k < 30; k++) grain(d, rng.next() * .32, R(.001, .004), R(.1, .5), .4); sweep(d, .3, .12, 140, 70, .7, .3, .003); })],
    splash: [3, () => paw(.95, (d, p) => { burst(d, 0, .3, 1.7, 1300 * p, 3000, 200, 5, .012); burst(d, .05, .5, .8, 3600, 2200, 700, 5, .03); sweep(d, 0, .16, 180, 80, .8, .3, .004); for (let k = 0; k < 20; k++) { const f = R(330, 1500); sweep(d, .06 + pow(rng.next(), 1.4) * .75, R(.03, .06), f, f * R(1.4, 1.9), R(.05, .24), .5, .006); } })],
    // --- the cat's voice: m-i-a-o-u
    ask: [4, () => meow(.52, [455, 540, 610, 690, 730, 715], CAT([420, 700, 1050, 1150, 900], [1900, 2350, 2150, 1950, 1900]))],
    plead: [4, () => meow(.82, [470, 610, 700, 690, 610, 520, 450], CAT([420, 620, 1150, 1300, 1050, 720, 520], [1900, 2450, 2200, 1850, 1600, 1300, 1150]))],
    happy: [4, () => meow(.44, [540, 660, 740, 690, 600], CAT([450, 800, 1200, 1000, 700], [2100, 2400, 2100, 1900, 1700]))],
    trill: [4, () => meow(.36, [330, 390, 470, 570, 660], CAT([400, 480, 620, 760], [1700, 1900, 2100, 2200]), { am: [23, 27, 30], amd: .82, amp: [0, .7, .9, 1, .9, 0], breath: .06 })],
    mrp: [3, () => meow(.17, [360, 460, 520], CAT([420, 560, 600], [1700, 1900, 1900]), { am: 27, amd: .5, amp: [0, .9, 1, .5, 0], breath: .1 })],
    sad: [3, () => meow(.78, [590, 640, 610, 540, 470, 430], CAT([430, 620, 850, 760, 560, 450], [1900, 2200, 1900, 1500, 1200, 1050]), { amp: [0, .5, .95, 1, .8, .5, .22, 0], breath: [.05, .05, .08, .14] })],
    yelpC: [3, () => meow(.24, [640, 980, 900, 700], CAT([600, 1250, 1300, 900], [2100, 2300, 2100, 1900]), { amp: [0, 1, 1, .7, .3, 0], rough: .25, breath: .12 })],
    hiss: [4, () => blow(R(.55, .75), [[1500, 900], [2900, 700], [4700, 1100]], [0, .9, 1, .85, .7, .45, .2, 0], 900, { tilt: 9000 })],
    growlC: [3, () => meow(R(1.1, 1.4), [190, 215, 240, 225, 205, 185], CAT([520, 700, 820, 700, 560], [1300, 1500, 1600, 1400, 1250]), { rough: .55, am: 31, amd: .45, breath: .16 })],
    yowl: [3, () => meow(1.0, [280, 360, 440, 430, 380, 300], CAT([500, 900, 1250, 1150, 750], [1300, 1700, 1900, 1600, 1200]), { rough: .35, am: 19, amd: .3, breath: .08 })],
    /** two breaths: 25.5 Hz twitches on the way out, a little faster and softer on the way in */
    purr: [1, () => { const d = blank(5.24); for (let c = 0; c < 2; c++) for (const [at, len, rate, g] of [[0, 1.46, 25.5, 1], [1.54, 1.0, 27.4, .62]]) { let t = 0; while (t < len) { const u = t / len, e = Math.sin(Math.PI * pow(u, .8)) ** .7 * g * R(.85, 1.1), s = c * 2.62 + at + t; ring(d, s, [[92, .55, .05], [185, 1, .034], [335, .8, .026], [640, .45, .018], [1150, .18, .012]], e, R(.97, 1.03)); grain(d, s, .012, e * .5, .12); t += R(.97, 1.03) / (rate * (1 + .05 * Math.sin(Math.PI * u))); } puff(d, c * 2.62 + at, len, .05 * g, 1500, 300, .45); } return finish(d); }, 16000],
    lick: [4, () => paw(.2, (d, p) => { puff(d, 0, .15, .8, 3000 * p, 700, .55); for (let k = 0; k < 16; k++) grain(d, .02 + k * .0065 + R(0, .003), .003, R(.1, .4), .35); sweep(d, .13, .03, 500 * p, 950 * p, .1, .4, .004); })],
    lap: [4, () => paw(.17, (d, p) => { const f = R(420, 640); sweep(d, .01, .05, f, f * 1.8, .8, .5, .004); burst(d, 0, .05, .7, 1700 * p, 900, 250, 6, .004); sweep(d, .07, .04, f * 1.3, f * 2.1, .35, .5, .004); })],
    chew: [4, () => paw(.22, (d, p) => { for (let k = 0; k < 12; k++) grain(d, .01 + rng.next() * .12, R(.003, .009), R(.2, .8), R(.08, .25)); burst(d, 0, .07, 1.6, 700 * p, 350, 80, 5, .008); const f = R(300, 500); sweep(d, R(.1, .14), .04, f, f * 1.5, .25, .5, .006); })],
    sniff: [4, () => blow(R(.09, .13), [[1300, 700], [2600, 900]], [0, .7, 1, .8, 0], 500)],
    // --- dogs and small things
    bark: [6, () => bark(R(.16, .21), [350, 510, 460, 400, 330, 280, 230], 1, .3)], barkDeep: [4, () => bark(.27, [180, 268, 244, 212, 180, 150, 122], .74, .38)],
    whine: [3, i => { const d = blank(.75), p = R(.9, 1.1); vox(d, .01, R(.5, .68), { f0: mul(i & 1 ? [620, 760, 900, 820, 640] : [840, 960, 880, 720, 600], p), F: [[1000, 260], [2100, 420], [3400, 700]], amp: [0, .5, .9, 1, .8, .4, 0], breath: .05, vib: [7, .018], tilt: 2600 }); return finish(d); }],
    yelpD: [2, () => { const d = blank(.42), p = R(.94, 1.06); vox(d, .004, .17, { f0: mul([620, 980, 860, 560], p), F: scaleF(DOG, 1.1), amp: [0, 1, .9, .5, 0], breath: .1, rough: .2 }); vox(d, .2, .16, { f0: mul([700, 820, 620], p), F: scaleF(DOG, 1.05), amp: [0, .9, .7, 0], breath: .1, g: .5 }); return finish(d); }],
    growlD: [2, () => meow(1.0, [82, 95, 102, 92, 80], scaleF(DOG, .8), { rough: .6, am: 23, amd: .4, breath: .15 })],
    pant: [2, () => { const d = blank(.42); puff(d, 0, .15, 1, 2600, 500, .4); puff(d, .2, .16, .65, 1900, 400, .5); return finish(d); }],
    squeak: [4, () => { const d = blank(.16), p = R(.9, 1.1); vox(d, .003, R(.05, .08), { f0: mul([1900, 2450, 2100], p), F: [[2600, 700], [4600, 900]], amp: [0, 1, .8, 0], breath: .06 }); if (chance(.6)) vox(d, .09, .045, { f0: mul([2100, 2300, 1900], p), F: [[2600, 700]], amp: [0, 1, 0], g: .5 }); return finish(d); }],
    scurry: [3, () => { const d = blank(.42); let t = 0; while (t < .36) { const g = R(.3, 1) * Math.sin(Math.PI * (t + .03) / .42); ring(d, t, modes(R(1100, 1900), BAR, .012), g * .3); grain(d, t, .004, g * .6, .4); t += R(.016, .032); } return finish(d); }],
    coo: [3, () => { const d = blank(1.5), p = R(.92, 1.08); let t = .01; for (const [l, f0, g] of [[.22, [300, 330, 310], .5], [.52, [320, 400, 420, 370], 1], [.38, [350, 330, 290], .7]]) { vox(d, t, l, { f0: mul(f0, p), F: [[430, 110], [900, 260]], amp: [0, .8, 1, .9, .5, 0], am: 18, amd: .5, breath: .05, tilt: 1200, g }); t += l + .05; } return finish(d); }, 16000],
    flap: [4, () => { const d = blank(.75); let t = 0; for (let k = 0; k < 6; k++) { const g = pow(.8, k); puff(d, t, .075, 1.1 * g, 1900, 180, .3); burst(d, t + .012, .018, .5 * g, 2600, 1200, 300); t += R(.088, .11); } return finish(d); }],
    gull: [3, i => { const d = blank(1.7), p = R(.9, 1.08); let t = .01; for (let k = 0; k < 2 + i; k++) { const l = k ? .26 : .5; vox(d, t, l, { f0: mul(k ? [900, 1200, 1050, 800] : [780, 1120, 1240, 1150, 860], p), F: [[1400, 300], [2500, 400], [3900, 700]], amp: [0, .7, 1, .9, .5, 0], rough: .25, jit: .02, breath: .06, g: k ? .75 : 1 }); t += l + .06; } return finish(d); }, 24000],
    owl: [2, () => { const d = blank(2.6), p = R(.94, 1.06); for (const [t, l, g] of [[.01, .3, .7], [.55, .16, .5], [.78, .16, .55], [1.15, .75, 1]]) vox(d, t, l, { f0: mul([335, 352, 350, 330], p), F: [[420, 120], [800, 300]], amp: [0, .8, 1, 1, .7, 0], breath: .06, tilt: 700, vib: [6, .01], g }); return finish(d); }, 16000],
    // --- people
    whoa: [2, () => { const d = blank(.85); call(d, .01, [[.62, [150, 176, 158, 122, 104], 'u', 'o']], R(.92, 1.1), { cons: 0 }); return finish(d); }, 24000],
    giddap: [3, () => { const d = blank(.7), p = R(.92, 1.12); call(d, .01, [[.09, [150, 160], 'i', 'i', .7], [.2, [185, 205, 170], 'A', 'a']], p); if (chance(.6)) { burst(d, .5, .02, 1.4, 3200, 1800, 900); burst(d, .6, .02, 1.2, 3200, 1800, 900); } return finish(d); }, 24000],
    hup: [3, () => { const d = blank(.32); call(d, .01, [[.17, [135, 172, 128], 'r', 'A']], R(.88, 1.15), { breath: .16, cons: 0 }); return finish(d); }, 24000],
    grunt: [3, () => { const d = blank(.4); call(d, .01, [[.24, [118, 112, 92], 'r', 'r']], R(.9, 1.15), { breath: .22, cons: 0 }); return finish(d); }, 24000],
    aww: [3, () => { const d = blank(.85); call(d, .01, [[.6, [236, 268, 246, 196], 'a', 'o']], R(.94, 1.1), { k: 1.13, breath: .12, cons: 0 }); return finish(d); }, 24000],
    psps: [2, () => { const d = blank(.75); for (let k = 0; k < 3; k++) { burst(d, .01 + k * .2, .012, .8, 1200, 700, 90); puff(d, .02 + k * .2, .13, .45, 7500, 3600, .25); } return finish(d); }],
    hello: [3, () => { const d = blank(1.1); call(d, .01, [[.13, [128, 134], 'e', 'e', .7], [.22, [150, 142, 124], 'o', 'u'], [.12, [118, 122], 'i', 'i', .6], [.26, [140, 128, 104], 'A', 'r', .8]], R(.92, 1.12), { breath: .1 }); return finish(d); }, 24000],
    vendor: [6, i => { const d = blank(1.9), w = i % 2, k = w ? 1.13 : 1, p = (w ? 1.75 : 1) * R(.92, 1.1), S = [[[.16, [170, 176], 'e', 'e', .8], [.5, [215, 222, 214, 172], 'i', 'i']], [[.2, [165, 170], 'a'], [.2, [190, 188], 'o', 'e', .9], [.55, [212, 218, 205, 160], 'a', 'o']], [[.42, [205, 214, 200], 'o', 'i'], [.12, [170, 165], 'e', 'e', .7], [.42, [190, 182, 150], 'e', 'r']]][(i >> 1) % 3]; call(d, .01, S, p, { k, breath: .07, rough: w ? 0 : .12 }); return finish(d); }, 16000],
    newsboy: [3, i => { const d = blank(1.5); call(d, .01, [[.26, [330, 345, 320], 'e', 'i'], [.14, [300, 290], 'A', 'r', .8], ...(i ? [[.3, [350, 368, 340], 'i', 'i'], [.24, [310, 290, 250], 'A', 'i', .8]] : [[.44, [352, 372, 356, 270], 'e', 'r']])], R(.94, 1.06), { k: 1.2, rough: .1 }); return finish(d); }, 16000],
    kids: [5, i => { const d = blank(1.6); let t = .01; if (i < 2) for (let k = 0; k < 6; k++) { call(d, t, [[.09, [R(480, 560), R(520, 620), R(430, 480)], 'a', 'e', 1 - k * .12]], 1, { k: 1.28, breath: .16, cons: 0 }); t += R(.13, .17); } else for (let k = rng.int(2, 4); k > 0; k--) { call(d, t, [[R(.16, .36), [R(380, 460), R(480, 590), R(400, 470)], 'iea'[k % 3], 'oai'[k % 3], R(.6, 1)]], 1, { k: 1.26 }); t += R(.28, .42); } return finish(d); }, 16000],
    baby: [2, () => { const d = blank(3); let t = .01; for (let k = 0; k < 3; k++) { const l = R(.6, .85); vox(d, t, l, { f0: mul([410, 480, 500, 470, 390], R(.95, 1.05)), F: scaleF([[[700, 1050, 950, 700], 130], [1700, 200], [3300, 350]], 1.05), amp: [0, .7, 1, .9, .8, .4, 0], rough: .15, breath: .06, vib: [6.5, .012], g: R(.7, 1) }); t += l + R(.18, .3); } return finish(d); }, 16000],
    mumble: [4, i => { const d = blank(2.4); talk(d, .01, R(1.2, 2.2), i & 1 ? 205 : 112, i & 1 ? 1.13 : 1, .8); return finish(d); }, 16000],
    babble: [2, i => { const d = blank(10.5); for (const [f, k, g] of i ? [[210, 1.14, .7], [118, 1, .9]] : [[104, .97, 1], [190, 1.12, .8]]) talk(d, rng.next() * .5, 8.6, f, k, g); return wrap(d, 9 + i * .7); }, 11025],
    // --- horses and wheels
    hoof: [6, () => paw(.13, (d, p) => { ring(d, 0, modes(700 * p, [1, 1.62, 2.42, 3.7], .085, .55), .95); sweep(d, 0, .035, 260 * p, 150 * p, .35, .3, .0006); burst(d, 0, .012, 1.3, 4200, 2200, 500); ring(d, R(.003, .007), modes(2300 * p, BAR, .016), .1); })],
    stones: [1, () => { const d = blank(3.4); for (let k = 0; k < 150; k++) { const t = rng.next() * 3.1, g = .12 + .88 * pow(rng.next(), 2.6); ring(d, t, modes(R(120, 270), BOX, .04), g * .5); grain(d, t, R(.004, .014), g * .7, R(.1, .35)); } return wrap(d, 3.1); }, 24000],
    jingle: [4, () => { const d = blank(.5); for (let k = 0; k < 6; k++) { const t = pow(rng.next(), 1.2) * .24; ring(d, t, modes(R(2100, 3300), [1, 1.43, 2.1], .13), R(.12, .5)); grain(d, t, .002, .12, .6); } return finish(d); }],
    snort: [3, () => { const d = blank(.85); vox(d, .005, .62, { voice: 0, breath: 1, F: [[620, 300], [1500, 500], [2800, 900]], amp: [0, 1, .9, .7, .5, .25, 0], hp: 150, am: [24, 21, 15], amd: .8 }); return finish(d); }],
    whistleP: [2, () => { const d = blank(1), n = d.length, l = R(.5, .7); let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const t = i / sr; if (t > l) break; const w = .5 + .5 * Math.sin(c), e = Math.min(1, t / .025, (l - t) / .05); c += TAU * 31 / sr; a += TAU * (1980 + 70 * w) / sr; b += TAU * (2110 + 60 * w) / sr; d[i] = (Math.sin(a) + .6 * Math.sin(b)) * e * (.45 + .55 * w) + (rng.next() - .5) * .05 * e; } return finish(d); }],
    // --- things
    creakW: [4, () => { const d = blank(1.05), p = R(.85, 1.15), m = [[310 * p, 1, .03], [525 * p, .7, .024], [880 * p, .45, .018], [1450 * p, .2, .012]]; creak(d, .01, R(.55, .85), mul([24, 34, 52, 40, 27], R(.85, 1.2)), m, .5); return finish(d); }],
    creakI: [3, () => { const d = blank(1.9), p = R(.9, 1.1), m = [[610 * p, .8, .07], [1120 * p, .8, .05], [1730 * p, .45, .04], [2580 * p, .2, .03]]; creak(d, .01, 1.45, [58, 78, 105, 92, 120, 84, 60], m, .4, .05, [.15, .6, 1, .7, 1, .6, .1]); return finish(d); }],
    crate: [3, () => { const d = blank(1.15); sweep(d, 0, .2, 150, 62, 1.2, .2, .001); burst(d, 0, .14, 2.2, 3200, 420, 60); for (let k = 0; k < 15; k++) { const t = k ? pow(rng.next(), 1.6) * .75 : 0, g = (1 - t) * R(.3, 1); ring(d, t, modes(R(190, 620), BOX, R(.05, .12)), g * .6); burst(d, t, .02, g * .8, 4200, 1600, 250); } return finish(d, .95, 1.3); }],
    bale: [3, () => { const d = blank(.6), p = R(.92, 1.08); sweep(d, 0, .28, 118 * p, 46 * p, 1.4, .2, .002); burst(d, 0, .14, 2.4, 700, 180, 30, 6, .002); puff(d, .02, .34, .5, 3000, 700, .2); return finish(d); }],
    pot: [3, () => { const d = blank(1); burst(d, 0, .05, 2, 4800, 1500, 200); sweep(d, 0, .07, 240, 110, .8); for (let k = 0; k < 18; k++) { const t = k ? pow(rng.next(), 1.5) * .6 : 0, g = (1 - t * 1.4) * R(.2, 1); ring(d, t, modes(R(700, 1700), BAR, R(.02, .06)), g * .5); grain(d, t, R(.002, .006), g * .5, .45); } for (let k = 0; k < 26; k++) grain(d, .05 + rng.next() * .5, R(.003, .01), R(.05, .22), .2); return finish(d, .95, 1.2); }],
    clunk: [4, () => { const d = blank(.3), p = R(.85, 1.15); ring(d, 0, modes(185 * p, BOX, .13), .9); burst(d, 0, .03, 1.2, 1700, 600, 70); sweep(d, 0, .08, 140 * p, 80, .7, .3, .001); return finish(d); }],
    can: [3, () => { const d = blank(.75), m = modes(R(780, 1050), TIN, .07); let t = 0, g = 1; for (let k = 0; k < 6; k++) { ring(d, t, m, g * .5, R(.97, 1.04)); grain(d, t, .003, g * .4, .5); t += R(.06, .15); g *= .68; } return finish(d); }],
    bottle: [3, () => { const d = blank(.85), m = modes(R(1450, 1900), [1, 2.32, 4.25], .13); let t = 0, g = 1; for (let k = 0; k < 5; k++) { ring(d, t, m, g * .5, R(.985, 1.015)); ring(d, t, [[R(280, 330), .25, .05]], g); t += R(.08, .19); g *= .6; } return finish(d); }],
    paper: [4, () => { const d = blank(.5); for (let k = 0; k < 60; k++) grain(d, pow(rng.next(), 1.3) * .42, R(.001, .008), .08 + .9 * pow(rng.next(), 3), R(.3, .75)); puff(d, 0, .34, .3, 4500, 1200, .3); return finish(d); }],
    leaves: [3, () => { const d = blank(.55); for (let k = 0; k < 90; k++) grain(d, rng.next() * .45, R(.001, .004), .05 + .5 * pow(rng.next(), 2), R(.4, .8)); puff(d, 0, .4, .25, 5200, 1800, .3); return finish(d); }],
    cloth: [4, () => { const d = blank(.42); puff(d, 0, .22, 1.2, 1300, 160, .22); burst(d, .02, .03, .9, 2300, 900, 200, 6, .003); puff(d, .16, .18, .4, 1800, 300, .3); return finish(d); }],
    basket: [2, () => { const d = blank(.45); creak(d, .005, .22, [60, 90, 50], [[540, .7, .02], [930, .6, .015], [1700, .3, .01]], .5, .35); ring(d, .02, modes(210, BOX, .06), .5); return finish(d); }],
    roll: [1, () => { const d = blank(3.4); for (let k = 0; k < 170; k++) { const t = rng.next() * 3.1, g = R(.3, 1) * (.55 + .45 * Math.sin(TAU * t / .62)); ring(d, t, modes(R(92, 108), BOX, .09), g * .4); grain(d, t, .008, g * .35, .15); } return wrap(d, 3.1); }, 24000],
    hammer: [3, () => { const d = blank(.55), p = R(.95, 1.05); ring(d, 0, modes(980 * p, BAR, .3), .5); ring(d, .001, modes(610 * p, TIN, .12), .4); burst(d, 0, .02, 1, 3800, 1500, 200); return finish(d); }],
    knock: [3, () => { const d = blank(.22), p = R(.92, 1.08); ring(d, 0, modes(430 * p, BOX, .07), .8); burst(d, 0, .015, 1.2, 3000, 1200, 200); return finish(d); }],
    broom: [4, () => { const d = blank(.62); puff(d, 0, R(.38, .5), 1, 3600, 900, .45); for (let k = 0; k < 40; k++) { const u = rng.next(); grain(d, .04 + u * .38, R(.001, .003), .3 * Math.sin(Math.PI * u), .5); } return finish(d); }],
    shovel: [3, () => { const d = blank(1.35); for (let k = 0; k < 70; k++) { const u = rng.next(); grain(d, u * .34, R(.002, .008), R(.1, .5) * Math.sin(Math.PI * u), R(.2, .5)); } ring(d, .02, modes(1250, TIN, .12), .16); for (let k = 0; k < 55; k++) { const u = pow(rng.next(), 1.5); grain(d, .78 + u * .4, R(.004, .014), (1 - u) * R(.2, .9), R(.08, .3)); } sweep(d, .78, .1, 150, 80, .6, .3, .003); return finish(d); }],
    pop: [2, () => { const d = blank(.5); burst(d, 0, .06, 1.6, 1400, 380, 60, 5, .001); sweep(d, 0, .07, 210, 95, .9, .3, .001); puff(d, .03, .4, .22, 5000, 1500, .1); return finish(d); }],
    latch: [4, () => { const d = blank(.16), p = R(.88, 1.12); ring(d, 0, modes(820 * p, TIN, .05), .4); burst(d, 0, .007, 1.2, 5500, 3000, 700); const t = R(.03, .05); ring(d, t, modes(560 * p, TIN, .06), .35); burst(d, t, .009, 1, 4000, 2000, 400); return finish(d); }],
    clink: [3, () => { const d = blank(.35), p = R(.94, 1.06); ring(d, 0, modes(1180 * p, [1, 2.2, 3.9], .16), .5); burst(d, 0, .006, .5, 5000, 3000, 600); ring(d, .055, modes(1180 * p, [1, 2.2, 3.9], .1), .16); return finish(d); }],
    // --- places
    crackle: [1, () => { const d = blank(9.4); for (let i = 0; i < 160; i++) { const at = rng.next() * 9, g = .05 + .95 * pow(rng.next(), 4.5); grain(d, at, R(.001, .007), g, R(.12, .55)); if (chance(.2)) for (let k = 0, q = at; k < 6; k++) { q += R(.004, .02); grain(d, q, .002, g * R(.2, .6), .5); } } return wrap(d, 9); }, 24000],
    bubbles: [1, () => { const d = blank(5.5); for (let i = 0; i < 95; i++) { const f = R(320, 1300), g = .1 + .9 * pow(rng.next(), 2); sweep(d, rng.next() * 5.2, R(.03, .09), f, f * R(1.2, 1.8), g, .5, .008); } return wrap(d, 5.2); }, 16000],
    crickets: [1, () => { const d = blank(8); for (const [f, per, off, g] of [[3350, .93, 0, 1], [3620, 1.24, .4, .6], [3120, 1.55, .9, .45]]) for (let t = off; t < 7.4; t += per) for (let k = 0; k < 4; k++) { const i0 = Math.floor((t + k * .034) * sr), n = Math.floor(.022 * sr); for (let i = 0; i < n && i0 + i < d.length; i++) d[i0 + i] += Math.sin(TAU * f * i / sr) * Math.sin(Math.PI * i / n) ** 2 * g * (.6 + k * .13); } return wrap(d, 7.44); }, 16000],
    shipBell: [1, () => { const d = blank(2.6); ring(d, 0, modes(760, BELL, 2.2, .35), .5); burst(d, 0, .008, .4, 4000, 2000, 500); return finish(d); }, 24000],
    clockBell: [1, () => { const d = blank(4.2); ring(d, 0, modes(294, BELL, 4, .3), .5); burst(d, 0, .02, .4, 1500, 700, 100); return finish(d); }, 16000],
    shopBell: [2, () => { const d = blank(1); const m = modes(1750, BELL.slice(1), .6, .5); let t = 0; for (const g of [1, .6, .75, .4, .25]) { ring(d, t, m, g * .4, R(.995, 1.005)); t += R(.08, .13); } return finish(d); }, 24000],
    tick: [2, i => { const d = blank(.09); ring(d, 0, modes(i ? 900 : 1080, [1, 2.1, 3.2], .02), .7); burst(d, 0, .005, .6, 4000, 2500, 500); ring(d, 0, [[210, .5, .05]], .7); return finish(d); }],
    /** the elevated railway some streets away: swelling rumble, wheel pairs over rail joints, muffled chuffing */
    train: [1, () => { const d = blank(9), n = d.length; let y = 0, z = 0; const e = t => Math.sin(Math.PI * clamp(t / 9, 0, 1)) ** 2; for (let i = 0; i < n; i++) { y += ((rng.next() * 2 - 1) - y) * .03; z += (y - z) * .06; d[i] = z * 9 * e(i / sr); } for (let t = .5; t < 8.4; t += .56) for (const o of [0, .11]) { ring(d, t + o, modes(R(150, 175), BOX, .09), .4 * e(t)); burst(d, t + o, .04, .8 * e(t), 900, 400, 80); } for (let t = .3; t < 8.6; t += .28) puff(d, t, .2, .35 * e(t), 700, 150, .2); return finish(d); }, 12000],
    /** soft plucked note for the motifs (felt on strings), D4 and D5 */
    note: [2, i => { const d = blank(2.4), f = hz(i ? 74 : 62), ms = []; for (let k = 1; k < 7; k++) for (const s of [-1, 1]) ms.push([f * k * (1 + s * .0006) * Math.sqrt(1 + .0003 * k * k), .5 / pow(k, 1.7), 2.1 / (1 + .5 * k) * (i ? .8 : 1)]); ring(d, 0, ms, .8); burst(d, 0, .02, .2, 1100, 500, 80); return finish(d); }, 24000],
    mOrgan: [1, () => song(132, [74, 1, 71, 1, 67, 1, 69, 1, 72, 1, 76, 1, 74, 2, 71, 1, 67, 3, 72, 1, 71, 1, 69, 1, 71, 1, 74, 1, 79, 1, 78, 1, 76, 1, 69, 1, 74, 3, 74, 1, 71, 1, 67, 1, 69, 1, 72, 1, 76, 1, 74, 1, 72, 1, 66, 1, 67, 3], [[43, 59, 62], [45, 60, 64], [43, 59, 62], [43, 59, 62], [48, 60, 64], [43, 59, 62], [45, 61, 64], [50, 60, 66], [43, 59, 62], [45, 60, 64], [50, 60, 66], [43, 59, 62]], 3, organ, organ, 3, .42), 12000],
    mStreet: [1, () => song(144, [69, .5, 72, 1, 69, .5, 74, 1, 72, 1, 69, .5, 67, .5, 65, 1, 67, 1, 69, 1, 70, .5, 74, 1, 70, .5, 76, 1, 74, 1, 72, 3, 0, 1, 77, .5, 76, .5, 74, 1, 72, .5, 69, 1.5, 70, .5, 69, .5, 67, 1, 64, 1, 67, 1, 65, 1, 69, .5, 72, .5, 65, 2], [[53, 60, 65], [50, 57, 65], [58, 62, 65], [48, 58, 64], [53, 60, 65], [48, 58, 64], [53, 57, 60]], 4, piano, piano, 4, .5), 12000],
    mFiddle: [1, () => song(84, [62, 1.5, 66, .5, 69, 2, 71, 1, 69, 1, 66, 2, 67, 1, 71, 1, 74, 1.5, 73, .5, 71, 1, 69, 3, 66, 1.5, 67, .5, 69, 1, 66, 1, 64, 1, 62, 1, 64, 2, 62, 4], [], 4, fiddle, fiddle, 3), 12000],
    mParlour: [1, () => song(88, [70, 1.5, 72, .5, 75, 1, 74, 2, 70, 1, 68, 1.5, 70, .5, 72, 1, 70, 3, 75, 1.5, 74, .5, 72, 1, 67, 2, 70, 1, 68, 1, 67, 1, 65, 1, 63, 3], [[51, 58, 63, 67], [46, 53, 62, 65], [44, 51, 60, 63], [51, 58, 63, 67], [48, 55, 60, 63], [51, 58, 63, 67], [46, 53, 56, 62], [51, 58, 63, 67]], 3, (d, t, m, l, g) => piano(d, t, m, l, g, .0004), (d, t, m, l, g) => piano(d, t, m, l, g, 0), 0, .42), 12000],
    mWaltz: [1, () => song(150, [76, 2, 73, 1, 74, 1, 73, 1, 71, 1, 73, 2, 69, 1, 64, 3, 78, 2, 76, 1, 74, 1, 71, 1, 68, 1, 69, 1, 73, 1, 76, 1, 81, 3, 78, 2, 74, 1, 73, 2, 69, 1, 71, 1, 73, 1, 71, 1, 69, 3], [[45, 61, 64], [40, 62, 68], [45, 61, 64], [45, 61, 64], [50, 62, 66], [40, 62, 68], [45, 61, 64], [45, 61, 64], [50, 62, 66], [45, 61, 64], [40, 62, 68], [45, 61, 64]], 3, fiddle, piano, 3, .7), 12000],
  };
  /** alley = close hard walls: dense early slaps, short tail; open = a few late reflections, darker */
  function impulse(sec, alley) {
    const n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr), pre = Math.floor((alley ? .005 : .03) * sr), k = 6.9 / sec;
    for (let c = 0; c < 2; c++) { const d = new Float32Array(n); let y = 0; for (let i = pre; i < n; i++) { const s = (i - pre) / sr; y += ((rng.next() * 2 - 1) - y) * ((alley ? .1 : .06) + .35 * exp(-s * (alley ? 7 : 5))); d[i] = y * exp(-s * k) * Math.min(1, (alley ? .4 : .12) + s * (alley ? 12 : 5)); } const m = alley ? 16 : 7; for (let i = 0; i < m; i++) { const s = alley ? .006 + .036 * i / m * R(.8, 1.2) : .045 + .19 * pow(i / m, 1.2) * R(.85, 1.15); grain(d, s, R(.0008, .003), R(.5, 1.1) * exp(-s * 5) * (chance(.5) ? 1 : -1), .35); } b.copyToChannel(d, c); }
    return b;
  }

  // ---------------------------------------------------------------- mixer graph
  const mk = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  const bq = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const shelf = (type, f, db, to) => { const n = bq(type, f, 0, to); n.gain.value = db; return n; };
  const bed = (name, to, rate = 1) => { const s = ctx.createBufferSource(), b = B[name][0]; s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, rng.next() * b.duration); return s; };
  function buildMixer() {
    M = {}; M.master = mk(open() ? 1 : 0, ctx.destination);
    // final safety: linear up to .62, then bends smoothly towards OUT_CEIL (input domain +-2)
    const curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = .62; curve[i] = Math.sign(x) * (a < k ? a : k + (OUT_CEIL - k) * Math.tanh((a - k) / (OUT_CEIL - k))); }
    const clip = ctx.createWaveShaper(); clip.curve = curve; clip.connect(M.master); const pre = mk(.43, clip); // the curve spans +-2, so .5 would be unity
    const dyn = (th, knee, ratio, at, re, to) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = at; c.release.value = re; c.connect(to); return c; };
    // DynamicsCompressor adds automatic make-up gain; the gain after each one undoes it so quiet signals pass at unity
    const lim = dyn(-4, 3, 20, .001, .09, mk(.816, pre)), comp = dyn(-12, 10, 2.5, .004, .2, mk(.746, lim));
    M.mix = bq('highpass', 32, .6, shelf('highshelf', 5200, -2, comp));
    M.sfx = mk(1, M.mix); M.loops = mk(1, M.mix); M.duck = mk(1, M.mix); M.amb = bq('lowpass', 19000, .3, M.muf = mk(1, M.duck)); M.room = mk(1, M.mix);
    // two spaces, crossfaded by where the cat is: a tight alley and an open street
    M.rev = mk(.8, M.mix); M.alley = ctx.createConvolver(); M.open = ctx.createConvolver(); M.alley.connect(M.rev); M.open.connect(M.rev); M.send = bq('highpass', 140, .5, M.inA = mk(.2, M.alley)); M.send.connect(M.inO = mk(.8, M.open));
  }
  /** continuous source behind a gain; it is unplugged from the mix while silent, so it costs nothing */
  function mkLoop(panned) { const g = ctx.createGain(); g.gain.value = 0; const p = panned ? ctx.createStereoPanner() : null; if (p) g.connect(p); return { g, p, tail: p || g, on: false, off: 0 }; }
  function setLoop(l, v, tc = .12, pan = 0) {
    if (!(v >= .0006)) { if (!l.on) return; glide(l.g.gain, 0, tc); if (!l.off) l.off = ctx.currentTime + tc * 8; else if (ctx.currentTime > l.off) { l.tail.disconnect(); l.on = false; } return; }
    l.off = 0; if (!l.on) { l.tail.connect(M.loops); if (l.send) l.tail.connect(l.send); l.on = true; } glide(l.g.gain, v, tc); if (l.p) glide(l.p.pan, pan, .1);
  }
  /** smooth parameter change; skips redundant automation so idle frames cost nothing */
  function glide(p, v, tc) { if (!Number.isFinite(v) || (p._v !== undefined && Math.abs(p._v - v) <= Math.abs(v) * .02 + 1e-5)) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); }
  const loops = () => [M.purr, M.gas, M.fire, M.water, M.roll, ...M.veh];
  function buildLoops() {
    let l = M.purr = mkLoop(); bed('purr', l.g);
    l = M.gas = mkLoop(true); bed('pink', bq('bandpass', 4300, .9, l.g), .9);
    l = M.fire = mkLoop(true); bed('crackle', bq('lowpass', 4800, .5, mk(1, l.g))); bed('brown', bq('bandpass', 190, .5, mk(.45, l.g)), 1.3);
    l = M.water = mkLoop(true); bed('bubbles', mk(.55, l.g)); bed('pink', bq('bandpass', 780, .6, mk(.8, l.g)), 1.1);
    l = M.roll = mkLoop(true); l.s = bed('roll', bq('lowpass', 1500, .5, l.g));
    // a vehicle: wheels in here, hooves and harness are voices routed through the same channel
    M.veh = [0, 1, 2].map(() => { const c = mkLoop(true); c.g.disconnect(); c.lp = bq('lowpass', 6000, .4, c.p); c.g.connect(c.lp); c.send = mk(.22, M.send); c.w = mk(0, c.g); c.s = bed('stones', bq('lowpass', 2600, .5, c.w)); c.r = mk(0, c.g); bed('brown', bq('bandpass', 82, .7, c.r), 1.2); c.v = null; return c; });
  }

  // ---------------------------------------------------------------- voices
  function dropNodes(v) { for (const n of v.nodes) n.disconnect(); v.nodes.length = v.src.length = 0; }
  function prune(list, now) { let j = 0; for (let i = 0; i < list.length; i++) { const v = list[i]; if (now > v.end + .03) dropNodes(v); else list[j++] = v; } list.length = j; }
  function sweepVoices(now) { prune(voices, now); prune(dying, now); }
  function steal(v, now, fade) { const g = v.out.gain; g.cancelScheduledValues(now); g.setTargetAtTime(0, now, fade / 5); v.end = now + fade; for (const s of v.src) s.stop(v.end); dying.push(v); }
  /** null when the voice cap is reached and nothing less important is playing */
  function voice(bus, prio, gain, pan, wet, lp = 0) {
    const now = ctx.currentTime;
    if (voices.length >= VOICE_CAP) { sweepVoices(now); if (voices.length >= VOICE_CAP) { let w = 0; for (let i = 1; i < voices.length; i++) if (voices[i].prio < voices[w].prio) w = i; if (voices[w].prio > prio) return null; steal(voices.splice(w, 1)[0], now, .05); } }
    const v = { nodes: [], src: [], end: now, prio, out: null }; v.out = add(v, ctx.createGain()); v.out.gain.value = gain; let tail = v.out; const link = n => { tail.connect(n); tail = n; };
    if (lp) { const f = add(v, ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .4; link(f); } if (pan !== null) { const p = add(v, ctx.createStereoPanner()); p.pan.value = pan; link(p); }
    if (bus) tail.connect(bus); if (wet > 0) tail.connect(gainN(v, wet, M.send)); voices.push(v); return v;
  }
  function add(v, n) { v.nodes.push(n); return n; }
  function gainN(v, g, to) { const n = add(v, ctx.createGain()); n.gain.value = g; n.connect(to); return n; }
  function filt(v, type, f, q, to) { const n = add(v, ctx.createBiquadFilter()); n.type = type; if (typeof f === 'number') n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  function start(v, s, t, dur, off) { add(v, s); v.src.push(s); if (off === undefined) s.start(t); else s.start(t, off); s.stop(t + dur); v.end = Math.max(v.end, t + dur); return s; }
  /** number = constant, array = equally spaced exponential segments */
  function ramp(p, t, dur, f) { if (typeof f === 'number') { p.setValueAtTime(f, t); return; } p.setValueAtTime(f[0], t); for (let i = 1; i < f.length; i++) p.exponentialRampToValueAtTime(f[i], t + dur * i / (f.length - 1)); }
  /** linear attack, optional hold, exponential decay reaching -60 dB at t + dur */
  function env(p, t, dur, g, a = .003, hold = 0) { const e = t + Math.max(dur, a + hold + .01); p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); if (hold > 0) p.setValueAtTime(g, t + a + hold); p.exponentialRampToValueAtTime(Math.max(g * .001, 1e-6), e); p.linearRampToValueAtTime(0, e + .008); }
  function tone(v, type, t, dur, f, g, a, o = {}) { const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const s = ctx.createOscillator(); s.type = type; ramp(s.frequency, t, dur, f); s.connect(e); start(v, s, t, dur + .02); return s; }
  function nz(v, name, t, dur, type, f, q, g, a, o = {}) { const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const fl = filt(v, type, null, q, e); ramp(fl.frequency, t, dur, f); const s = ctx.createBufferSource(), b = B[name][0]; s.buffer = b; s.loop = true; if (o.rate) s.playbackRate.value = o.rate; s.connect(fl); start(v, s, t, dur + .02, rng.next() * b.duration); return e; }
  /** one sample of a set, never the same one twice in a row */
  function smp(v, name, t, g, rate = 1, lp = 0, to = v.out) { const set = B[name]; let i = set.length > 1 ? rng.int(0, set.length - 1) : 0; if (set.length > 1 && lastPick.get(name) === i) i = (i + 1) % set.length; lastPick.set(name, i); let n = gainN(v, g, to); if (lp) n = filt(v, 'lowpass', lp, .5, n); const s = ctx.createBufferSource(); s.buffer = set[i]; s.playbackRate.value = rate; s.connect(n); start(v, s, t, set[i].duration / rate + .01); return set[i].duration / rate; }
  /** soft plucked note (midi) */
  function pluck(v, t, m, g) { const i = m > 67 ? 1 : 0, s = ctx.createBufferSource(); s.buffer = B.note[i]; const r = pow(2, (m - (i ? 74 : 62)) / 12); s.playbackRate.value = r; s.connect(gainN(v, g, v.out)); start(v, s, t, s.buffer.duration / r + .01); }
  const pad = (v, t, m, dur, g) => { const lp = filt(v, 'lowpass', 900, .5, v.out), f = hz(m); tone(v, 'triangle', t, dur, f, g, dur * .3, { to: lp, hold: dur * .15 }); tone(v, 'sine', t, dur, f * 1.003, g * .8, dur * .3, { to: lp, hold: dur * .15 }); };
  const arp = (v, t, gap, notes, g) => notes.forEach((m, i) => pluck(v, t + i * gap + R(0, .012), m, g * R(.85, 1)));

  /** big events push the ambience down for a moment */
  function duck(to, hold) { to = 1 - (1 - to) * evAtt; const g = M.duck.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(to, now, .04); g.setTargetAtTime(1, now + .08 + hold, .6); }

  // where the cat is
  let space = .2, inside = false, dry = 1, lastSay = -9, purrTill = 0;
  const within = (r, x, z, m = 0) => !!r && x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
  const homeRect = sim => sim?.level?.home?.rect;
  /** [pan, attenuation, distance, lowpass] relative to the cat; screen right is (+x, -z); while the cat is in the kitchen the outside is behind walls */
  function place(x, z, sim, floor = 0, near = 2.5, roll = 6) {
    const c = sim?.cat; if (!c || !Number.isFinite(x + z + c.x + c.z)) return [0, 1, 0, 0]; const dx = x - c.x, dz = z - c.z, d = hyp(dx, dz), k = Math.max(0, d - near) / roll, wall = inside && !within(homeRect(sim), x, z, .6);
    const lp = d > 6 ? Math.max(900, 14000 * exp(-(d - 6) / 7)) : 0; return [clamp((dx - dz) * Math.SQRT1_2 / 11, -1, 1) * .75, Math.max(floor, 1 / (1 + k * k)) * (wall ? .4 : 1), d, wall ? 650 : lp];
  }
  /** a sound at a world position that is not an event */
  function at3(x, z, sim, prio, g, wet, near, roll) { const [pan, att, d, lp] = place(x, z, sim, 0, near, roll); return att < .05 ? null : voice(M.sfx, prio, g * att, pan, wet * (1 + Math.min(1.5, d * .1)), lp); }
  /** optional comments of the cat: one shared cooldown, so it never babbles */
  function say(name, delay, g, p = 1, wait = 6) { const now = ctx.currentTime; if (now - lastSay < wait || !chance(p)) return; lastSay = now + delay; const v = voice(M.sfx, 6, g, 0, .12); if (v) smp(v, name, now + delay, 1, R(.96, 1.05)); }

  // ---------------------------------------------------------------- event sounds: (voice, start time, event, sim)
  const PAW = { __proto__: null, cobble: 'pCobble', wood: 'pWood', stone: 'pStone', soft: 'pSoft', dirt: 'pDirt', water: 'pWater' };
  const LEVEL = { __proto__: null, pCobble: .2, pWood: .19, pStone: .18, pSoft: .13, pDirt: .18, pWater: .13 };
  const pawName = s => PAW[s] || 'pCobble';
  /** one paw; g = 1 at a full run */
  function foot(v, t, surf, g, rate = 1) { const n = pawName(surf); smp(v, n, t, LEVEL[n] * g * R(.72, 1.12), rate * R(.92, 1.09)); }
  const brick = sim => { try { const c = sim.cat, J = c.jump; for (const b of sim.nav.near(c.x + J.dx * .5, c.z + J.dz * .5)) if (b.prop && hyp(clamp(c.x, b.x0, b.x1) - c.x, clamp(c.z, b.z0, b.z1) - c.z) < .5) return b.prop.kind === 'wall' || b.prop.kind === 'statue' || b.prop.kind === 'fountain'; } catch { /* no navigation data */ } return false; };
  const female = r => r === 'woman' || r === 'fishwife' || r === 'lady' || r === 'nurse' || r === 'maid' || r === 'cook';
  const deep = (ev, sim) => { let b = null, m = 2.5; for (const d of sim?.dogs || []) if (d) { const q = hyp(d.x - ev.x, d.z - ev.z); if (q < m) { m = q; b = d; } } return { deep: b?.kind === 'watchdog', k: 1 + ((num(b?.seed) * 7.3) % 1 - .5) * .16 }; };
  function woof(v, t, w, n, gap, g) { for (let i = 0; i < n; i++) { smp(v, w.deep ? 'barkDeep' : 'bark', t, g * R(.8, 1), w.k * R(.96, 1.04)); t += gap * R(.85, 1.25); } }
  /** what a curio answers when a nose touches it */
  const CURIO = {
    __proto__: null, trunk: (v, t) => smp(v, 'creakW', t, .07, 1.2), birdcage: (v, t) => smp(v, 'jingle', t, .07, .8), yarn: (v, t) => smp(v, 'pSoft', t, .12), hatbox: (v, t) => smp(v, 'paper', t, .07), musicbox: (v, t) => [86, 90, 93, 91].forEach((m, i) => pluck(v, t + i * .19, m, .04)),
    toyboat: (v, t) => smp(v, 'knock', t, .07, 1.3), lobsterpot: (v, t) => smp(v, 'basket', t, .09), mirror: (v, t) => smp(v, 'clink', t, .05, 1.3), gramophone: (v, t) => nz(v, 'pink', t, .8, 'bandpass', 1900, .8, .05, .1, { hold: .4 }), mousehole: (v, t) => smp(v, 'squeak', t, .035), teapot: (v, t) => smp(v, 'clink', t, .08, .8), violin: (v, t) => [55, 62].forEach((m, i) => pluck(v, t + i * .13, m, .05)),
  };
  let treatKind = '';
  const S = {
    __proto__: null,
    // --- motifs (all in D): warm felt notes, never loud
    level(v, t) { arp(v, t + .1, .24, [62, 69, 74], .1); pad(v, t, 50, 2.4, .02); },
    advance(v, t) { arp(v, t, .17, [62, 66, 69, 74, 78], .13); pad(v, t, 50, 2.6, .03); pad(v, t + .5, 57, 2, .02); smp(v, 'cloth', t, .06); say('trill', .5, .2); },
    discover(v, t, ev) { const m = { __proto__: null, curio: [74, 78], route: [69, 74, 76], courtyard: [66, 69, 74, 73], friend: [69, 71, 74, 78] }[ev.kind] || [74, 78]; arp(v, t, ev.kind === 'curio' ? .13 : .19, m, .11); if (ev.kind === 'courtyard') pad(v, t, 54, 2.2, .02); if (ev.kind === 'friend') { pad(v, t, 50, 2.4, .022); say('happy', .7, .2, .9); } else say('trill', .35, .17, ev.kind === 'curio' ? .5 : .3); },
    ability(v, t) { arp(v, t, .11, [57, 62, 66, 69, 74], .12); pluck(v, t + .72, 78, .09); pad(v, t, 50, 2.8, .035); pad(v, t + .2, 57, 2.4, .02); },
    exitFound(v, t) { arp(v, t, .2, [69, 74, 73, 76], .11); pad(v, t, 57, 2.2, .022); say('ask', .7, .2, .6); },
    exitOpen(v, t) { arp(v, t, .18, [62, 69, 74, 78, 81], .11); pad(v, t, 50, 2.6, .028); say('happy', .9, .2, .6); },
    crossed(v, t) { arp(v, t, .14, [69, 74], .07); say('trill', .3, .16, .3); },
    escape(v, t) { arp(v, t + .1, .22, [66, 62], .06); smp(v, 'sniff', t, .06, .7); say('trill', .7, .16, .3); },
    /** soft and sad at first, then the same notes find their way up again */
    lost(v, t) { duck(.4, 5); arp(v, t + .3, .52, [69, 65, 62], .13); pad(v, t + .2, 50, 3.2, .035); pad(v, t + .5, 53, 2.8, .022); arp(v, t + 3.7, .46, [57, 62, 64, 69], .11); pluck(v, t + 5.9, 74, .1); pad(v, t + 3.8, 50, 3.4, .03); pad(v, t + 4.4, 54, 2.8, .022); lastSay = -9; say('sad', 1.5, .24); },
    /** tender resolution: IV - V - I with the discover motif on top */
    home(v, t) { duck(.5, 5); [[0, [55, 62, 67, 71]], [1.2, [57, 64, 69, 73]], [2.4, [50, 57, 66, 69]]].forEach(([d, c]) => { arp(v, t + d, .13, c, .12); pad(v, t + d, c[0], d ? 2.6 : 1.7, .035); }); arp(v, t + 3.3, .3, [74, 76, 78, 74], .1); pluck(v, t + 4.8, 81, .07); pluck(v, t + 4.8, 62, .1); pad(v, t + 3, 54, 3.4, .02); },
    // --- the cat
    scare(v, t, ev) {
      const a = num(ev.amount), k = ev.kind; if (k === 'bark' || k === 'slip' || k === 'landing') return; for (let i = 0; i < 2; i++) tone(v, 'sine', t + .12 + i * .17, .14, [74, 52], (i ? .1 : .14) * Math.min(1, .3 + a), .012);
      if (a > .5) { const now = ctx.currentTime; if (now - (last.get('yelpC') ?? -9) > 1.2) { last.set('yelpC', now); lastSay = now; smp(v, k === 'dog' || a > 1 ? 'yelpC' : 'mrp', t + .02, k === 'dog' || a > 1 ? .3 : .26, R(.95, 1.06)); } if (k === 'vehicle') smp(v, 'snort', t + .15, .12, R(.9, 1.05)); }
    },
    jump(v, t, ev, sim) { foot(v, t, ev.surf ?? sim?.cat?.surf, .9, .92); if (ev.kind === 'up' || ev.kind === 'across') { if (chance(.3)) smp(v, 'mrp', t, .085, R(.95, 1.08)); nz(v, 'pink', t, .16, 'bandpass', [520, 1100], .9, .03, .05); } else nz(v, 'pink', t, .12, 'bandpass', [500, 800], .9, .018, .04); },
    climb(v, t, ev, sim) { foot(v, t, sim?.cat?.surf, 1, .9); if (chance(.5)) smp(v, 'mrp', t + .02, .08, R(.9, 1.02)); nz(v, 'pink', t, .18, 'bandpass', [480, 1000], .9, .03, .06); smp(v, brick(sim) ? 'clawStone' : 'clawWood', t + .12, .13, R(.94, 1.06)); },
    scratch(v, t, ev, sim) { smp(v, brick(sim) ? 'clawStone' : 'clawWood', t, R(.085, .13), R(.92, 1.12)); },
    land(v, t, ev) { const s = ev.surf, soft = s === 'soft' ? .7 : 1; if (ev.hard) { smp(v, 'land', t, .36 * soft, R(.92, 1.02)); foot(v, t + .02, s, 1.6, .85); foot(v, t + .06, s, 1.2, .9); smp(v, 'grunt', t + .02, .03, 1.9); } else { const g = clamp(.55 + num(ev.drop) * .16, .5, .95); smp(v, 'land', t, .085 * g * soft, R(1.05, 1.2), 1400); foot(v, t, s, g, .95); foot(v, t + R(.03, .05), s, g * .8); } },
    dash(v, t, ev, sim) { nz(v, 'pink', t, .24, 'bandpass', [420, 1500, 600], .8, .075, .07); const s = sim?.cat?.surf; foot(v, t, s, 1.1); foot(v, t + .05, s, .9); smp(v, 'clawStone', t, .03, 1.2); },
    slip(v, t) { smp(v, 'slip', t, .13, R(.95, 1.08)); if (chance(.6)) smp(v, 'mrp', t + .1, .12, 1.12); },
    splash(v, t) { smp(v, 'splash', t, .17, R(.92, 1.08)); smp(v, 'mrp', t + .15, .1, 1.1); },
    bump(v, t) { smp(v, 'clunk', t, .13, R(.85, 1.1)); },
    hiss(v, t, ev) { if (ev.who === 'rival') { smp(v, 'growlC', t, .13, R(.85, .98)); smp(v, 'hiss', t + R(.15, .4), .08, R(.88, .98)); } else smp(v, 'hiss', t, .14, R(1, 1.08)); },
    act(v, t, ev) { const a = ev.act; if (a === 'stretch') { smp(v, 'trill', t + .5, .1, .82); smp(v, 'pSoft', t + .1, .06); } else if (a === 'cower') say('sad', .3, .13, .6, 9); else if (a === 'watch') { if (chance(.6)) for (let i = 0; i < 5; i++) smp(v, 'mrp', t + .3 + i * .095, .05, 1.5 + R(-.05, .05)); } else if (a === 'look') say('ask', .4, .17, .25, 12); else if (a === 'sit') smp(v, 'pSoft', t + .2, .05, .8); },
    treat(v, t, ev) { treatKind = ev.kind; const wet = ev.kind === 'milk' || ev.kind === 'bowl'; if (wet) for (let i = 0; i < 4; i++) smp(v, 'lap', t + i * .2, .13, R(.95, 1.1)); else { smp(v, 'chew', t, .18, 1.1); smp(v, 'chew', t + .24, .11); } pluck(v, t + .03, 74, .09); pluck(v, t + .11, 78, .075); if (num(ev.value) > 1) pluck(v, t + .19, 81, .06); say('trill', .55, .15, .3); },
    sniff(v, t, ev) { for (let i = 0; i < 4; i++) smp(v, 'sniff', t + i * .19 + R(0, .04), .09 * R(.6, 1), R(1.05, 1.3)); CURIO[ev.kind]?.(v, t + .62); },
    purr() { purrTill = Math.max(purrTill, ctx.currentTime + 4); },
    sleep(v, t) { nz(v, 'pink', t + .3, .9, 'bandpass', [700, 420], .8, .03, .25); },
    eat(v, t) { smp(v, treatKind === 'milk' ? 'lap' : 'chew', t, .1); },
    meow(v, t) { lastSay = ctx.currentTime; const l = smp(v, 'plead', t, .3, R(.98, 1.04)); smp(v, 'plead', t + l + .35, .24, R(.93, .99)); },
    homeDoor(v, t) { smp(v, 'latch', t, .13, .8); smp(v, 'creakW', t + .15, .12, .8); arp(v, t + .5, .2, [62, 66, 69], .09); lastSay = -9; say('happy', 1.3, .22); },
    // --- people
    driver(v, t) { smp(v, 'hello', t, .14, .92); smp(v, 'jingle', t + .8, .06); },
    drayGo(v, t) { smp(v, 'giddap', t, .17, .95); smp(v, 'jingle', t + .35, .09, .9); smp(v, 'creakW', t + .5, .1, .7); smp(v, 'snort', t + .9, .07); },
    whoa(v, t) { smp(v, 'whoa', t, .24, R(.95, 1.05)); smp(v, 'jingle', t + .12, .09); smp(v, 'snort', t + .55, .1, R(.9, 1.05)); for (let i = 0; i < 3; i++) smp(v, 'hoof', t + .1 + i * R(.11, .16), .1, R(.85, 1)); },
    whistle(v, t, ev) { smp(v, 'whistleP', t, .06, R(.98, 1.02), 5000); if (ev.hold) smp(v, 'whistleP', t + .75, .05, 1, 5000); },
    greet(v, t, ev) { const f = female(ev.role); smp(v, f ? 'aww' : 'hello', t, .14, R(.97, 1.03)); smp(v, 'psps', t + (f ? .95 : 1.15), .06); },
    bowl(v, t) { smp(v, 'clink', t, .12, .62); nz(v, 'pink', t + .15, .5, 'bandpass', [600, 1100], 1.4, .03, .06, { hold: .2 }); },
    work(v, t, ev) { const a = ev.act; if (a === 'lift') { smp(v, chance(.5) ? 'hup' : 'grunt', t + .5, .1, R(.92, 1.06)); smp(v, 'creakW', t + .65, .04, 1.1); } else if (a === 'drop') smp(v, 'grunt', t + .6, .08, R(.9, 1.05)); else if (a === 'roll') { smp(v, 'clunk', t, .1, .8); } else if (a === 'lamp') { smp(v, 'latch', t + .5, .12, 1.1); } else if (a === 'pack') smp(v, 'clunk', t + .3, .1); },
    lampLit(v, t) { smp(v, 'pop', t, .1, R(.95, 1.05)); nz(v, 'pink', t + .05, 1.1, 'bandpass', 3400, .8, .014, .1, { hold: .5 }); },
    thud(v, t) { smp(v, 'bale', t, .17, R(1.05, 1.25)); smp(v, 'clunk', t + .01, .07, .8); },
    gateOpen(v, t) { smp(v, 'latch', t, .14, .6); smp(v, 'creakI', t + .16, .1, R(.88, .96), 4200); smp(v, 'clunk', t + 1.45, .1, .6); },
    // --- animals
    bark(v, t, ev, sim) { const w = deep(ev, sim), k = ev.kind; if (k === 'baffled') { smp(v, 'whine', t, .1, w.deep ? .8 : 1); smp(v, 'sniff', t + .8, .09, .75); return; } if (k === 'chase') { smp(v, 'growlD', t, .13, w.deep ? .82 : 1.05); woof(v, t + .12, w, 3, .24, .36); duck(.7, .6); } else if (k === 'run') woof(v, t, w, chance(.4) ? 2 : 1, .26, .27); else { smp(v, 'growlD', t, .09, w.deep ? .85 : 1.1); woof(v, t + .3, w, 2, .34, .33); } },
    yelp(v, t, ev, sim) { smp(v, 'yelpD', t, .2, deep(ev, sim).deep ? .85 : 1.05); },
    caught(v, t, ev, sim) { duck(.6, .6); const w = deep(ev, sim); smp(v, 'growlD', t, .18, 1.1); smp(v, w.deep ? 'barkDeep' : 'bark', t + .05, .34, w.k); smp(v, 'cloth', t, .2, .9); smp(v, 'slip', t + .05, .1); },
    swipe(v, t) { nz(v, 'pink', t, .12, 'bandpass', [900, 2400, 900], 1, .11, .03); smp(v, 'yowl', t + .02, .2, R(1.05, 1.18)); smp(v, 'pSoft', t + .08, .15); },
    rivalYields(v, t) { smp(v, 'growlC', t, .08, .82, 1500); },
    squeak(v, t) { smp(v, 'squeak', t, .035, R(.9, 1.08), 5200); if (chance(.4)) smp(v, 'squeak', t + R(.12, .25), .022, R(.95, 1.1), 5200); },
    flutter(v, t) { smp(v, 'flap', t, .11, R(.9, 1.15)); },
    // --- things
    creak(v, t, ev) { const k = ev.kind; if (k === 'pot') { smp(v, 'pot', t, .055, 1.3, 1800); smp(v, 'clunk', t + .1, .08, 1.7); smp(v, 'latch', t + .5, .08, .7); } else { smp(v, 'creakW', t, .17, k === 'bale' ? .78 : .95); smp(v, 'creakW', t + .55, .13, k === 'bale' ? .85 : 1.08); } },
    crash(v, t, ev) { duck(.75, .3); if (ev.kind === 'pot') smp(v, 'pot', t, .3, R(.92, 1.08)); else if (ev.kind === 'bale') { smp(v, 'bale', t, .45, R(.88, 1)); smp(v, 'creakW', t + .15, .07, .7); } else { smp(v, 'crate', t, .4, R(.92, 1.06)); smp(v, 'bale', t, .15, 1.1); smp(v, 'clunk', t + R(.5, .7), .08); } },
    rustle(v, t, ev, sim) { const k = ev.kind, g = clamp(.6 + num(sim?.cat?.speed, 3) * .1, .6, 1.15); if (k === 'can') smp(v, 'can', t, .14 * g, R(.92, 1.1), 5200); else if (k === 'bottle') smp(v, 'bottle', t, .1 * g, R(.94, 1.08), 5200); else if (k === 'leaves') smp(v, 'leaves', t, .1 * g, R(.9, 1.1), 7000); else if (k === 'basket') smp(v, 'basket', t, .13 * g); else if (k === 'apple' || k === 'cabbage' || k === 'ball') { smp(v, 'pSoft', t, .16 * g, 1.25); smp(v, 'knock', t, .035 * g, .7); smp(v, 'pSoft', t + .18, .07 * g, 1.3); } else smp(v, 'paper', t, .1 * g, R(.9, 1.1), 6500); },
  };

  // ---------------------------------------------------------------- ambience: one bed per district, crossfaded; all of it passes M.amb (muffled in the kitchen)
  function makeAmbient(theme, bus, sec = 3) {
    const T = THEMES[theme], now = ctx.currentTime, v = { nodes: [], src: [], end: Infinity, out: null, key: theme, T, spots: [], pump: 0 }; v.out = add(v, ctx.createGain()); v.out.gain.setValueAtTime(0, now); v.out.gain.linearRampToValueAtTime(1, now + sec); v.out.connect(bus);
    const N = (name, type, f, q, g, rate = 1, i = 0) => { const s = add(v, ctx.createBufferSource()), b = B[name][i]; v.src.push(s); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const e = gainN(v, g, v.out), fl = filt(v, type, f, q, e); s.connect(fl); s.start(now, rng.next() * b.duration); return { e: e.gain, f: fl.frequency }; };
    const O = (type, f, g, to = v.out) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.type = type; o.frequency.value = f; o.connect(gainN(v, g, to)); o.start(); };
    const LFO = (f, depth, param) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.frequency.value = f * R(.9, 1.1); o.connect(gainN(v, depth, param)); o.start(); };
    if (theme === 'kitchen') { N('crackle', 'lowpass', 4200, .5, .24); N('brown', 'bandpass', 170, .6, .06); const k = N('pink', 'bandpass', 2500, 1.6, .012); LFO(.23, .006, k.e); LFO(7.5, .003, k.e); N('bubbles', 'lowpass', 1500, .5, .02, .8); v.tick = now + .4; return v; }
    // the city: a low, far, slowly breathing bed
    { const a = N('brown', 'bandpass', 120, .5, .075); LFO(.043, .022, a.e); const b = N('pink', 'lowpass', 420, .4, .012); LFO(.061, .004, b.e); }
    if (theme === 'docks') { const a = N('pink', 'bandpass', 460, .8, .045); LFO(.21, .028, a.e); LFO(.13, 150, a.f); const b = N('brown', 'bandpass', 210, 1, .06); LFO(.29, .04, b.e); N('bubbles', 'lowpass', 1100, .5, .022, .75); const w = N('pink', 'bandpass', 1100, .5, .01); LFO(.06, .006, w.e); }
    if (theme === 'industrial') { const a = N('brown', 'bandpass', 160, .8, .06); LFO(.82, .035, a.e); const b = N('pink', 'bandpass', 1100, .9, .017); LFO(1.64, .011, b.e); const c = N('pink', 'bandpass', 2300, .7, .006); LFO(.11, .004, c.e); const l = filt(v, 'lowpass', 220, .6, v.out); O('triangle', 49.5, .012, l); O('sawtooth', 99.3, .004, l); v.pump = now + 1; }
    if (theme === 'tenement') { const a = N('babble', 'lowpass', 780, .5, .062, .97); LFO(.05, .025, a.e); const b = N('babble', 'bandpass', 950, .7, .042, 1.03, 1); LFO(.037, .024, b.e); const w = N('pink', 'bandpass', 520, .8, .012); LFO(.08, .007, w.e); }
    if (theme === 'market') { const a = N('babble', 'lowpass', 1500, .5, .066, 1); LFO(.07, .02, a.e); N('babble', 'lowpass', 1300, .5, .062, 1.06, 1); N('babble', 'bandpass', 1000, .6, .043, .88, 1); const c = N('pink', 'bandpass', 700, .6, .012); LFO(.09, .004, c.e); }
    if (theme === 'townhouse') { const a = N('pink', 'bandpass', 820, .6, .024); LFO(.083, .014, a.e); LFO(.057, 260, a.f); const b = N('pink', 'bandpass', 2900, .7, .009); LFO(.083, .006, b.e); LFO(.31, .003, b.e); }
    if (theme === 'mansion') { N('crickets', 'bandpass', 3300, .7, .013); const a = N('pink', 'bandpass', 1500, .5, .01); LFO(.13, .003, a.e); N('bubbles', 'lowpass', 1900, .5, .02, 1.1); const b = N('pink', 'bandpass', 640, .7, .012); LFO(.07, .008, b.e); }
    for (const [name, a, b] of T.spots) v.spots.push({ name, a, b, next: now + (name === 'streetMusic' || name === 'parlour' || name === 'waltz' ? R(18, 45) : R(a * .4, b * .8)) }); return v;
  }
  /** fades a bed out and hands it to the sweeper */
  function retire(v, sec) { if (!v) return; const now = ctx.currentTime, g = v.out.gain, x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); g.linearRampToValueAtTime(0, now + sec); v.end = now + sec + .05; for (const s of v.src) s.stop(v.end); dying.push(v); }
  const lfo = (v, type, f, depth, param, t, dur) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(gainN(v, depth, param)); start(v, o, t, dur); };
  let music = null;
  const spot = (g, pan, wet, lp = 0) => voice(M.amb, 0, g, R(-pan, pan), wet * dry, lp);
  /** a tune on the wind: fades in, its level and brightness wander */
  function tune(name, t, g, lpf, rate = 1, wet = .5) {
    if (music && voices.includes(music)) return; const v = music = voice(M.amb, 1, g, R(.35, .7) * (chance(.5) ? 1 : -1), wet * dry); if (!v) return; const w = gainN(v, 0, v.out), f = filt(v, 'lowpass', lpf, .4, w), d = B[name][0].duration / rate, a = w.gain; a.setValueAtTime(0, t); a.linearRampToValueAtTime(.8, t + 2.5); a.setValueAtTime(.8, t + d - 3); a.linearRampToValueAtTime(.5, t + d);
    lfo(v, 'sine', .17, .17, a, t, d); lfo(v, 'sine', .11, lpf * .3, f.frequency, t, d); smp(v, name, t, 1, rate, 0, f);
  }
  const SPOT = {
    __proto__: null,
    lap(t) { const v = spot(R(.4, 1), .8, .15); if (!v) return; const d = R(.7, 1.5); nz(v, 'pink', t, d, 'bandpass', [300, R(600, 900), 340], 1, .1, d * .35); for (let i = 0; i < 4; i++) { const f = R(190, 480); tone(v, 'sine', t + d * R(.3, .8), R(.06, .13), [f, f * R(1.4, 2)], R(.008, .022), .03); } },
    rigging(t) { const v = spot(R(.4, 1), .8, .4, 2200); if (v) { smp(v, 'creakW', t, .085, R(.55, .75)); if (chance(.6)) smp(v, 'creakW', t + R(.9, 1.6), .045, R(.6, .8)); if (chance(.35)) smp(v, 'knock', t + R(.5, 1.5), .03, .6); } },
    gull(t) { const v = spot(R(.4, 1), .8, .8, 2600); if (v) { smp(v, 'gull', t, .032, R(.85, 1.05)); if (chance(.4)) smp(v, 'gull', t + R(1.8, 3), .02, R(.8, 1)); } },
    shipBell(t) { const v = spot(R(.5, 1), .7, .9, 2200); if (!v) return; const n = rng.int(1, 3); for (let i = 0; i < n; i++) { smp(v, 'shipBell', t + i * 1.35, .05); smp(v, 'shipBell', t + i * 1.35 + .38, .042); } },
    horn(t) { const v = spot(R(.6, 1), .6, .8); if (!v) return; const lp = filt(v, 'lowpass', 300, .8, v.out), f = R(74, 98), n = rng.int(1, 2); for (let i = 0; i < n; i++) for (const [k, g] of [[1, .05], [1.006, .04], [1.5, .018], [2.01, .012]]) tone(v, 'sawtooth', t + i * 3.4, 2.6, [f * k * .97, f * k, f * k, f * k * .93], g, .5, { to: lp, hold: 1.2 }); },
    farDog(t) { const v = spot(R(.4, 1), .8, .9, 1300); if (!v) return; const n = rng.int(2, 5), p = R(.8, 1.1); for (let i = 0, at = t; i < n; i++) { smp(v, 'bark', at, .06 * R(.7, 1), p); at += chance(.25) ? R(.9, 1.6) : R(.3, .5); } },
    steam(t) { const v = spot(R(.4, 1), .8, .4); if (!v) return; const d = R(.8, 2.4); nz(v, 'pink', t, d, 'bandpass', [2300, 1500], .6, .065, .12, { hold: d * .5 }); smp(v, 'latch', t, .03, .6, 1500); },
    farHammer(t) { const v = spot(R(.4, 1), .8, .9, 1900); if (!v) return; const n = rng.int(3, 8), g = R(.45, .62), p = R(.75, 1); for (let i = 0; i < n; i++) smp(v, 'hammer', t + i * g + R(0, .03), .075 * R(.7, 1), p); },
    clank(t) { const v = spot(R(.4, 1), .8, .8, 1500); if (v) { smp(v, 'clunk', t, .1, R(.6, .8)); smp(v, 'hammer', t + R(.02, .3), .03, R(.45, .6)); } },
    farWhistle(t) { const v = spot(R(.5, 1), .7, .9, 1700); if (!v) return; const n = rng.int(1, 2); for (let i = 0; i < n; i++) for (const k of [1, 1.26, 1.5]) tone(v, 'triangle', t + i * 1.3, .9 + i * .5, [520 * k, 562 * k, 560 * k, 530 * k], .013, .09, { hold: .5 }); nz(v, 'pink', t, 1, 'bandpass', 1500, .8, .015, .08, { hold: .5 }); },
    kids(t) { const v = spot(R(.4, 1), .8, .9, 1700); if (v) { smp(v, 'kids', t, .042, R(.92, 1.05)); if (chance(.6)) smp(v, 'kids', t + R(1, 2.2), .032, R(.92, 1.08)); } },
    baby(t) { const v = spot(R(.4, .9), .7, .7, 1100); if (v) smp(v, 'baby', t, .035, R(.95, 1.05)); },
    laundry(t) { const v = spot(R(.35, 1), .8, .25, 2400); if (!v) return; let at = t; for (let i = rng.int(1, 3); i > 0; i--) { smp(v, 'cloth', at, R(.02, .05), R(.75, 1)); at += R(.2, .7); } },
    train(t) { const v = voice(M.amb, 1, R(.7, 1), chance(.5) ? .5 : -.5, .25 * dry, 900); if (v) smp(v, 'train', t, .15, R(.95, 1.05)); },
    windowTalk(t) { const v = spot(R(.5, 1), .7, .5, 1000); if (v) smp(v, 'mumble', t, .05, R(.94, 1.06)); },
    vendor(t) { const v = spot(R(.45, 1), .8, .7, 2000); if (v) { smp(v, chance(.2) ? 'newsboy' : 'vendor', t, .055, R(.95, 1.05)); if (chance(.35)) smp(v, 'mumble', t + R(1.6, 2.6), .035); } },
    shopBell(t) { const v = spot(R(.4, 1), .8, .5, 4200); if (v) { smp(v, 'shopBell', t, .042, R(.95, 1.06)); smp(v, 'clunk', t + .7, .025, .9); } },
    gust(t) { const v = spot(R(.4, 1), .6, .1); if (!v) return; const d = R(2.5, 5); nz(v, 'pink', t, d, 'bandpass', [500, R(900, 1300), 560], .8, .075, d * .4); nz(v, 'pink', t + .2, d, 'bandpass', [2300, 3300, 2500], .8, .014, d * .42); if (chance(.4)) smp(v, 'leaves', t + d * .35, .02, .8); },
    carriage(t) { const v = voice(M.amb, 1, R(.5, 1), R(-.6, .6), .6 * dry, 1500); if (!v) return; const d = 7, gap = R(.34, .4); for (let s = 0; s < d; s += gap) { const e = Math.sin(Math.PI * (s + .1) / (d + .3)); smp(v, 'hoof', t + s, .09 * e * R(.8, 1), R(.86, .92)); smp(v, 'hoof', t + s + .022, .06 * e, 1); } nz(v, 'pink', t, d, 'bandpass', 420, .7, .035, d * .4, { hold: d * .2 }); },
    clock(t) { const v = spot(.9, .5, .8, 1600); if (!v) return; const n = rng.int(2, 5); for (let i = 0; i < n; i++) smp(v, 'clockBell', t + i * 1.9, .045); },
    owl(t) { const v = spot(R(.4, 1), .8, .8, 1500); if (v) smp(v, 'owl', t, .045, R(.94, 1.05)); },
    streetMusic(t) { const n = rng.pick(['mOrgan', 'mStreet', 'mFiddle']); tune(n, t, n === 'mFiddle' ? .055 : n === 'mOrgan' ? .055 : .08, 1500); },
    parlour(t) { tune('mParlour', t, .095, 1300, 1, .3); },
    waltz(t) { tune('mWaltz', t, .06, 720, 1, .4); },
  };

  // ---------------------------------------------------------------- the living street (state driven, 20 Hz)
  const seen = new WeakMap(), mind = o => { let m = seen.get(o); if (!m) seen.set(o, m = { next: ctx.currentTime + R(.1, 1.2), n: null }); return m; };
  /** true when something walked past the next multiple of `len` */
  const tread = (o, len) => { const m = mind(o), n = Math.floor(num(o.gait) / len); const r = m.n !== null && n !== m.n; m.n = n; return r; };
  const WORK = { // [min, max interval, reach, sound]
    __proto__: null,
    shovel: [1.5, 2.1, 10, (v, t) => smp(v, 'shovel', t, .11, R(.92, 1.08))], sweep: [.75, 1, 9, (v, t) => smp(v, 'broom', t, .07, R(.92, 1.1), 5500)], rake: [.8, 1.2, 9, (v, t) => { smp(v, 'broom', t, .05, .8, 4500); smp(v, 'leaves', t + .05, .05); }],
    call: [5, 10, 13, (v, t) => smp(v, 'newsboy', t, .09, R(.96, 1.05))], sell: [7, 15, 11, (v, t) => smp(v, chance(.5) ? 'vendor' : 'mumble', t, .1, R(.95, 1.05))], pack: [1, 2.6, 8, (v, t) => smp(v, chance(.6) ? 'clunk' : 'knock', t, .06, R(.9, 1.3))],
    hang: [2, 4, 8, (v, t) => smp(v, 'cloth', t, .06, R(.85, 1.05))], cook: [1.6, 4, 8, (v, t) => smp(v, 'clink', t, .04, R(.6, .9), 3500)], play: [5, 11, 11, (v, t) => smp(v, 'kids', t, .09, R(.95, 1.05))], point: [5, 10, 10, (v, t) => smp(v, 'mumble', t, .1, .95)], roll: [.6, .9, 8, (v, t) => smp(v, 'grunt', t, .03, R(.9, 1.1))],
  };
  let near3 = [], cooNext = 0, roller = null, rollerT = 0, ambG = 1;
  function street(now, sim) {
    const c = sim.cat, t = now + .01; if (ctlN % 4 === 0) { near3 = []; roller = null; for (const p of sim.people || []) { if (!p) continue; const d = hyp(p.x - c.x, p.z - c.z); if (!(d < 14)) continue; if (p.load === 'barrel' && (p.act === 'roll' || p.v > .3)) if (!roller || d < rollerT) { roller = p; rollerT = d; } const w = p.state === 'act' || p.state === 'cook' ? WORK[p.act] : null; if (w && d < w[2]) { const m = mind(p); if (now > m.next) { m.next = now + R(w[0], w[1]); const v = at3(p.x, p.z, sim, 1, 1, .14); if (v) w[3](v, t); } } if (d < 7.5 && p.v > .3) near3.push([d, p]); } near3.sort((a, b) => a[0] - b[0]); near3.length = Math.min(3, near3.length); }
    for (const [, p] of near3) if (tread(p, .78)) { const v = at3(p.x, p.z, sim, 0, 1, .1, 1.5, 4.5); if (v) smp(v, p.role === 'child' || female(p.role) ? 'pStone' : 'pCobble', t, .065 * R(.7, 1), p.role === 'child' ? .9 : .62, 1700); }
    if (roller) { const [pan, att] = place(roller.x, roller.z, sim, 0, 2, 5); setLoop(M.roll, .12 * att * clamp(num(roller.v) + .35, 0, 1), .15, pan); } else setLoop(M.roll, 0, .15);
    for (const d of sim.dogs || []) { if (!d) continue; const q = hyp(d.x - c.x, d.z - c.z); if (!(q < 11)) continue; const m = mind(d), s = d.state; if (d.v > .4 && tread(d, d.v > 3 ? .5 : .36)) { const v = at3(d.x, d.z, sim, 0, 1, .06, 1.5, 4.5); if (v) smp(v, 'pStone', t, .06 * R(.6, 1), d.kind === 'watchdog' ? .7 : .8, 3500); } if (now > m.next) { const f = s === 'sniff' ? [.35, 1.1, 'sniff', .075, .72] : s === 'chase' ? [.42, .5, 'pant', .07, 1.1] : s === 'sated' ? [.5, .62, 'pant', .035, .9] : s === 'baffled' ? [1.2, 2.6, 'sniff', .08, .75] : null; if (f) { m.next = now + R(f[0], f[1]); const v = at3(d.x, d.z, sim, 1, 1, .06); if (v) smp(v, f[2], t, f[3], f[4] * R(.93, 1.07)); } } }
    for (const q of sim.cats || []) if (q && q.state === 'warn') { const m = mind(q); if (now > m.next && hyp(q.x - c.x, q.z - c.z) < 7) { m.next = now + R(1.7, 3); const v = at3(q.x, q.z, sim, 2, 1, .12); if (v) smp(v, 'growlC', t, .1, R(.82, .98)); } }
    for (const q of sim.rats || []) if (q && (q.state === 'run' || q.state === 'flee')) { const m = mind(q); if (now > m.next && hyp(q.x - c.x, q.z - c.z) < 6.5) { m.next = now + .38; const v = at3(q.x, q.z, sim, 0, 1, .08, 1.5, 4); if (v) smp(v, 'scurry', t, .07, R(.95, 1.15), 5000); } }
    if (now > cooNext) { cooNext = now + R(.6, 1); for (const q of sim.pigeons || []) if (q && q.state === 'peck' && hyp(q.x - c.x, q.z - c.z) < 8 && chance(.4)) { cooNext = now + R(4, 10); const v = at3(q.x, q.z, sim, 1, 1, .12); if (v) smp(v, 'coo', t, .055, R(.93, 1.07)); break; } }
  }

  /** the nearest three vehicles own a channel each: wheels, hooves in step with the distance rolled, harness */
  function traffic(now, sim) {
    const c = sim.cat, list = []; for (const q of sim.vehicles || []) if (q) list.push(q); const D = sim.dray; if (D && D.p && D.state === 'go') { const m = mind(D), h = m.h ||= { kind: 'dray', len: 7.4, horse: 2.6 }, r = num(D.p.rot), off = num(D.off); h.x = D.p.x + Math.sin(r) * off; h.z = D.p.z + Math.cos(r) * off; h.rot = r; h.v = num(D.v); h.dist = off; h.brake = 0; list.push(h); }
    const best = []; for (const q of list) { const d = hyp(q.x - c.x, q.z - c.z); if (d < 24) best.push([d, q]); } best.sort((a, b) => a[0] - b[0]); best.length = Math.min(3, best.length);
    for (const ch of M.veh) if (ch.v && !best.some(b => b[1] === ch.v)) { ch.v = null; setLoop(ch, 0, .3); } for (const [, q] of best) if (!M.veh.some(ch => ch.v === q)) { const ch = M.veh.find(ch => !ch.v && !ch.on) || M.veh.find(ch => !ch.v); if (ch) { ch.v = q; ch.n = null; ch.snort = now + R(3, 14); } }
    for (const ch of M.veh) {
      const q = ch.v; if (!q) { setLoop(ch, 0, .3); continue; } const f = num(q.len, 6) / 2 - num(q.horse, 2.5) / 2, hx = q.x + Math.sin(num(q.rot)) * f, hz = q.z + Math.cos(num(q.rot)) * f, [pan, a1, , l1] = place(q.x, q.z, sim, 0, 3.5, 6), [p2, a2] = place(hx, hz, sim, 0, 3.5, 6), att = Math.max(a1, a2), v = Math.max(0, num(q.v)), k = VEH[q.kind] || .8, car = q.kind === 'horsecar', sp = clamp(v / 4, 0, 1.3);
      setLoop(ch, att, .1, (pan + p2) / 2); glide(ch.lp.frequency, l1 || 7000, .15); glide(ch.w.gain, v < .1 ? 0 : (car ? .035 : .1) * k * sp, .12); glide(ch.r.gain, v < .1 ? 0 : (car ? .3 : .13) * k * sp, .12); glide(ch.s.playbackRate, .62 + sp * .4, .2);
      if (att < .06) continue; const trot = v > 2.3, len = trot ? 1.55 : .5, x = num(q.dist) / len, n = Math.ceil(x), wait = v > .15 ? (n - x) * len / v : 9; if (ch.n === null) ch.n = n - 1;
      if (wait < .056 && n !== ch.n) { ch.n = n; const t = now + .004 + wait, o = voice(ch.g, 2, 1, null, 0); if (o) { const alt = n & 1, g = (trot ? .22 : .16) * (q.kind === 'dray' || q.kind === 'wagon' ? 1.1 : .95), p = (q.kind === 'dray' ? .8 : .92) * (alt ? 1 : 1.09); smp(o, 'hoof', t, g * R(.8, 1), p * R(.98, 1.03)); if (trot) smp(o, 'hoof', t + R(.014, .026), g * R(.5, .75), p * 1.12); if (chance(trot ? .3 : .14)) smp(o, 'jingle', t + .03, .035, R(.9, 1.1), 5500); } }
      if (now > ch.snort) { ch.snort = now + R(9, 24); if (att > .3) { const o = voice(ch.g, 2, 1, null, 0); if (o) { smp(o, 'snort', now + .01, .11, R(.88, 1.05)); smp(o, 'jingle', now + .2, .04); } } }
    }
  }

  /** gas lamps, fires and running water: one loop each at the weighted centre of what is near */
  const near = { gas: [0, 0], fire: [0, 0], water: [0, 0] };
  function sources(sim) {
    const L = sim.level, acc = (o, x, z, reach, r) => { const [pan, att, d] = place(x, z, sim, 0, .5, r); if (d > reach) return; o[0] += att; o[1] += att * pan; }; for (const k in near) near[k][0] = near[k][1] = 0;
    for (const l of L?.lamps || []) { if (!l || !(num(l.on, 1) > .4)) continue; if (l.kind === 'gas' || l.kind === 'wall' || l.kind === 'gate') acc(near.gas, l.x, l.z, 4.5, 1.6); else if (l.kind === 'fire' || (l.kind === 'stove' && !room)) acc(near.fire, l.x, l.z, 9, 2.4); }
    for (const h of L?.hazards || []) if (h && h.kind === 'gutter') acc(near.water, clamp(sim.cat.x, h.x0, h.x1), clamp(sim.cat.z, h.z0, h.z1), 8, 2); for (const p of L?.props || []) if (p && p.kind === 'fountain') acc(near.water, p.x, p.z, 11, 3);
    for (const k in near) { const o = near[k]; o[1] = o[0] ? o[1] / o[0] : 0; o[0] = Math.min(1.2, o[0]); }
  }

  // ---------------------------------------------------------------- the cat, every frame
  const GO = { __proto__: null, move: 1, dash: 1, land: 1, startle: 1 }; let trip = 0, stepT = -9, lickT = 0;
  function paws(now, dt, sim, view) {
    const c = sim.cat, s = view?.cat?.step, sp = num(c.speed); let hits = null; if (Array.isArray(s)) hits = s; else if (GO[c.state] && sp > .3) { trip += sp * dt; const len = sp < 2.4 ? .24 : sp < 4.6 ? .36 : .5; if (trip > len) { trip %= len; hits = [ctlN & 3]; } }
    if (!hits || !hits.length || !(sp > .12) || now - stepT < .028) return; stepT = now; const run = clamp((sp - 1) / 4.7, 0, 1), sneak = c.stalk || c.crouch > .4 ? .6 : 1, v = voice(M.sfx, 1, 1, R(-.07, .07), .07 + space * .12); if (!v) return;
    for (let i = 0; i < Math.min(2, hits.length); i++) { const hind = hits[i] > 1; foot(v, now + .003 + i * R(.006, .018), c.wet > .5 && c.surf !== 'water' && chance(.35) ? 'water' : c.surf, (.42 + run * .58) * sneak * (hind ? .74 : 1), (hind ? .93 : 1) * (1.04 - run * .08)); }
  }

  // ---------------------------------------------------------------- continuous control (20 Hz)
  function control(now, dt, sim) {
    const c = sim?.cat && Number.isFinite(sim.cat.x + sim.cat.z) ? sim.cat : null, lvl = sim?.level || null, phase = sim?.phase; ctlN++;
    const th = LEVELS[num(sim?.district, -1)]?.theme, key = lvl ? (THEMES[lvl.def?.theme] ? lvl.def.theme : th) : null;
    if (lvl !== levelRef) { levelRef = lvl; retire(room, 1.2); room = null; purrTill = 0; for (const ch of M.veh) ch.v = null; if (music && voices.includes(music)) { voices.splice(voices.indexOf(music), 1); steal(music, now, 2.5); } music = null; if ((amb?.key || null) !== (key || null)) { retire(amb, 3); amb = key ? makeAmbient(key, M.amb) : null; } }

    // where are we: kitchen, alley, passage, open street
    if (ctlN % 5 === 1) { const h = lvl?.home, x = c?.x, z = c?.z; inside = !!c && !!h && within(h.rect, x, z) && (num(h.door?.open) > .05 || sim.homeState !== 'closed'); let s = .3; if (c && lvl) { s = .15; for (const b of lvl.bands || []) if (b && within(b, x, z)) s = b.kind === 'court' || b.kind === 'yard' || b.kind === 'stable' ? .45 : b.kind === 'pier' || b.kind === 'garden' || b.kind === 'estate' ? .02 : .15; for (const p of lvl.pockets || []) if (p && within(p.rect, x, z)) s = .7; for (const p of lvl.passages || []) if (p && within(p.rect, x, z)) s = .82; if (c.low) s = .9; } space = s; if (c) sources(sim); }
    dry = inside ? .2 : 1; glide(M.inA.gain, space, .3); glide(M.inO.gain, (1 - space) * .8, .3); glide(M.rev.gain, (amb?.T.wet || .8) * (inside ? .35 : .8), .4); glide(M.amb.frequency, inside ? 430 : 19000, inside ? .25 : .35); ambG = (inside ? .5 : 1) * (phase === 'lost' ? .6 : phase === 'home' ? .5 : 1); glide(M.muf.gain, ambG, .5);
    { const h = lvl?.home; let g = 0; if (inside) g = 1; else if (c && h?.door && num(h.door.open) > .05) { const [, att] = place(h.door.x, h.door.z, sim, 0, .5, 2.2); g = att * .5 * num(h.door.open); } if (g > .02 && !room) room = makeAmbient('kitchen', M.room, .4); glide(M.room.gain, g, .4); if (room && g > .3 && now >= room.tick - .08) { const t = Math.max(now, room.tick), v = voice(M.room, 0, 1, -.35, 0); if (v) smp(v, 'tick', t, .05, room.beat ? 1 : .92); room.beat = !room.beat; room.tick = t + .5; } }
    if (amb && phase !== 'home') { for (const s of amb.spots) if (now >= s.next) { s.next = now + R(s.a, s.b); if (!inside) SPOT[s.name](now + .01); } if (amb.pump && now >= amb.pump - .08) { const t = Math.max(now, amb.pump), v = voice(M.amb, 0, R(.85, 1), -.3, .3, 700); if (v) { smp(v, 'bale', t, .11, .62); smp(v, 'clunk', t + .52, .045, .6); } amb.pump = t + 1 / .82; } }
    if (!c || !sim) { for (const l of loops()) setLoop(l, 0, .2); for (const ch of M.veh) ch.v = null; return; }

    // purring: lying down, being petted, home
    const s = c.state, home = sim.homeState, rest = s === 'rest' || s === 'sleep' || home === 'asleep'; setLoop(M.purr, rest ? .15 : now < purrTill || home === 'eating' ? .11 : 0, rest ? .7 : .4);
    if (s === 'act' && c.act === 'groom' && now > lickT) { lickT = now + R(.3, .42); const v = voice(M.sfx, 1, 1, 0, .04); if (v) smp(v, 'lick', now + .005, .07 * R(.7, 1), R(.92, 1.08)); }
    if (s === 'eat' && now > lickT) { const wet = treatKind === 'milk' || (treatKind === 'bowl' && home !== 'eating'); lickT = now + (wet ? R(.2, .26) : R(.3, .42)); const v = voice(M.sfx, 1, 1, 0, .04); if (v) smp(v, wet ? 'lap' : 'chew', now + .005, .1 * R(.7, 1), R(.92, 1.08)); }

    const tc = .25; setLoop(M.gas, near.gas[0] * .045, tc, near.gas[1]); setLoop(M.fire, near.fire[0] * (inside ? .05 : .2), tc, near.fire[1]); setLoop(M.water, near.water[0] * .1 * (inside ? .3 : 1), tc, near.water[1]);
    street(now, sim); traffic(now, sim);
  }

  // ---------------------------------------------------------------- lifecycle
  const open = () => !muted && !held && (injected || !document.hidden), live = () => ready && open() && (injected || ctx.state === 'running');
  const wake = () => { if (!injected && ctx && open()) return ctx.resume().catch(() => {}); };
  /** the one place that opens and closes the tap: closing fades out first, then suspends the context */
  function gate() {
    if (!ctx) return; const now = ctx.currentTime, g = M.master.gain, on = open(); clearTimeout(suspendTimer); g.cancelScheduledValues(now); g.setTargetAtTime(on ? 1 : 0, now, on ? .06 : .04);
    if (on) wake(); else if (!injected) suspendTimer = setTimeout(() => { if (ctx && !open()) ctx.suspend().catch(() => {}); }, 260);
  }
  /** renders the sample sets in short timer slices (all at once for an offline context), then switches the engine on */
  function prepare() {
    B = Object.create(null); const jobs = [], SR = sr; for (const name in RENDER) { const [n, f, rate] = RENDER[name]; B[name] = []; for (let i = 0; i < n; i++) jobs.push(() => { sr = rate ? Math.min(rate, SR) : SR; try { B[name].push(f(i)); } finally { sr = SR; } }); }
    jobs.push(() => { M.alley.buffer = impulse(1, true); }, () => { M.open.buffer = impulse(1.7, false); }, buildLoops);
    return new Promise(done => { let i = 0; const slice = () => { if (!ctx) return done(); const t = performance.now(); try { do jobs[i++](); while (i < jobs.length && (injected || performance.now() - t < 5)); } catch (e) { fault(e); return done(); } if (i < jobs.length) setTimeout(slice, 0); else { ready = true; done(); } }; if (injected) slice(); else setTimeout(slice, 0); });
  }
  async function enable() {
    try {
      muted = false; if (!ctx) {
        if (injected) ctx = opts.context; else { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return false; ctx = new C({ latencyHint: 'interactive' }); document.addEventListener('visibilitychange', L = gate); }
        sr = ctx.sampleRate; buildMixer(); readyP = prepare();
      }
      gate(); const r = wake(); await readyP; if (r) await Promise.race([r, new Promise(f => setTimeout(f, 800))]); // resume() stays pending without a user gesture
      return live();
    } catch (e) { fault(e); return false; }
  }

  return {
    get enabled() { return !!ctx && !muted; },
    get context() { return ctx; },
    /** test access to the rendered samples */
    get bank() { return B; },
    enable,
    /** sound on / off; the first "on" creates the AudioContext, so call it from a user gesture */
    toggle() { if (ctx && !muted) { muted = true; gate(); } else enable(); return !!ctx && !muted; },
    /** fades out and freezes every sound while the game is paused */
    setPaused(v) { v = !!v; if (v === held) return; held = v; gate(); },
    onEvent(ev, sim) {
      if (!ev || !live()) return; const c = CFG[ev.type]; if (!c) return;
      try {
        const now = ctx.currentTime, key = PER_KIND[ev.type] ? ev.type + (ev.kind || ev.who || ev.act || '') : ev.type; if (now - (last.get(key) ?? -9) < c[0]) return;
        const [pan, att, d, lp] = place(ev.x, ev.z, sim, c[4]); if (att < .05) return; last.set(key, now); evAtt = att;
        const v = voice(M.sfx, c[1], c[2] * att, pan, c[3] * (1 + Math.min(1.2, d * .08)), lp); if (v) S[ev.type](v, now + .003, ev, sim);
      } catch (e) { fault(e); }
    },
    update(dt, t, sim, view) {
      if (!live()) return; try { dt = clamp(num(dt), 0, .25); acc += dt; const now = ctx.currentTime; if (sim?.cat) paws(now, dt, sim, view); if (now < nextCtl) return; nextCtl = now + .048; sweepVoices(now); control(now, acc, sim); acc = 0; } catch (e) { fault(e); }
    },
    /** debug/test: size of the live graph */
    stats() { let nodes = 0; for (const l of [voices, dying, amb ? [amb] : [], room ? [room] : []]) for (const v of l) nodes += v.nodes.length; return { ready, voices: voices.length, dying: dying.length, nodes, ambient: amb?.key || null, kitchen: !!room, inside, space, faults, loops: M && ready ? loops().filter(l => l.on).length : 0, types: Object.keys(CFG), spots: Object.keys(SPOT) }; },
    /** test: play one of the occasional ambience sounds now */
    spot(name) { if (live() && SPOT[name]) SPOT[name](ctx.currentTime + .01); },
    dispose() { clearTimeout(suspendTimer); if (L) document.removeEventListener('visibilitychange', L); if (ctx) { for (const v of [...voices, ...dying, amb, room]) if (v) { for (const s of v.src) s.stop(); dropNodes(v); } M.master.disconnect(); if (!injected) ctx.close().catch(() => {}); } ctx = amb = room = L = music = null; ready = false; voices = []; dying = []; },
  };
}
