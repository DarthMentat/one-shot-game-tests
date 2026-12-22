// 100% synthesized game audio (plain Web Audio, no assets, no three.js).
// Nothing is created before enable(); every one-shot is a "voice" whose nodes are stopped + disconnected by sweep().
import { RNG, TAU, clamp } from './data.js';

const VOICE_CAP = 32, OUT_CEIL = .9;
const num = (v, d = 0) => Number.isFinite(v) ? v : d;

// type: [min interval s, priority, gain, reverb send, audible-anywhere floor]
const CFG = {
  __proto__: null,
  step: [.09, 0, 1.25, .1, 0], swing: [.07, 3, 1, .1, 0], hit: [.035, 4, 1, .14, 0], blocked: [.06, 4, 1, .3, 0],
  playerHit: [.12, 5, 1, .1, .6], dodge: [.12, 3, 1, .08, 0], flareSwing: [.15, 3, 1, .14, 0], kill: [.045, 4, 1, .2, 0],
  split: [.08, 3, 1, .2, 0], squeal: [.14, 1, .72, .3, 0], enemySwing: [.09, 2, 1, .12, 0], hop: [.1, 0, 1, .12, 0],
  land: [.08, 1, 1, .16, 0], slam: [.12, 6, 1, .34, .4], chargeHit: [.15, 6, 1, .34, .4], acidLand: [.09, 2, 1, .14, 0],
  shoot: [.07, 2, 1, .14, 0], credit: [.045, 2, 1, .1, .5], med: [.1, 3, .75, .12, .5], inject: [.2, 4, 1, .08, .6],
  locker: [.1, 3, 1, .24, .2], keySpawn: [.2, 4, .75, .4, .4], key: [.2, 5, .85, .3, .7], doorOpen: [.15, 4, 1, .32, .15],
  doorClose: [.15, 4, 1, .34, .15], unlock: [.4, 5, 1, .32, .5], buy: [.12, 4, 1, .16, .6], stationOn: [.3, 4, 1, .2, .3],
  plateWarn: [.1, 2, 1, .1, 0], plateOn: [.1, 2, 1, .14, 0], sawHit: [.1, 4, 1, .16, 0], zap: [.1, 4, 1, .14, .2],
  ascend: [1, 7, 1, .5, 1], levelStart: [.5, 7, 1, .5, 1], death: [1, 7, 1, .35, 1], escape: [1, 7, 1, .25, 1], bossDie: [.5, 7, 1, .4, .6],
};

// drone: root Hz, lowpass Hz, gain | vent: centre Hz, gain | spots: [name, min s, max s]
const THEMES = {
  vault: { root: 36.7, second: 1.059, lp: 300, drone: .1, vent: [250, .05], wet: .95, spots: [['thump', 5, 13], ['groan', 12, 28], ['clank', 14, 34], ['drip', 9, 24]] },
  flooded: { root: 41.2, second: 1.498, lp: 300, drone: .062, vent: [340, .03], wet: 1.05, spots: [['drip', .5, 2.6], ['drip', 1.4, 5], ['groan', 18, 40], ['thump', 12, 28], ['slosh', 5, 12]] },
  genetics: { root: 46.2, second: 1.335, lp: 320, drone: .045, vent: [560, .045], wet: .7, spots: [['flick', 2.5, 8], ['clank', 18, 40], ['thump', 14, 30], ['drip', 14, 34]] },
  reactor: { root: 38.9, second: 1.498, lp: 340, drone: .065, vent: [270, .045], wet: .8, spots: [['clank', 5, 13], ['thump', 4, 9], ['steam', 7, 18], ['groan', 20, 45]] },
  admin: { root: 55, second: 1.498, lp: 320, drone: .032, vent: [460, .026], wet: .55, spots: [['clank', 22, 50], ['thump', 18, 40], ['flick', 12, 30]] },
  outside: { root: 73.4, second: 1.498, lp: 200, drone: 0, vent: [0, 0], wet: .3, spots: [] },
};

export function createAudio(opts = {}) {
  const rng = new RNG(opts.seed ?? (Date.now() & 0x7fffffff));
  const R = (a, b) => rng.range(a, b), chance = p => rng.next() < p, injected = !!opts.context;
  let ctx = null, B = null, M = null, muted = false, L = null, suspendTimer = 0;
  let voices = [], dying = [], amb = null, outside = false, levelRef = null;
  let nextCtl = 0, combat = 0, nextPulse = 0, pulseN = 0, creditN = 0, creditT = -9, swingSide = 1;
  const last = new Map();

  // ---------------------------------------------------------------- buffers
  function buffer(data) { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); return b; }
  function normalize(d, peak = .95) { let m = 1e-9; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; return d; }
  // equal-power crossfade of the tail into the head => seamless loop
  function loopable(d, n) { const x = d.length - n, o = d.slice(0, n); for (let i = 0; i < x; i++) { const k = i / x; o[i] = d[i] * Math.sqrt(k) + d[n + i] * Math.sqrt(1 - k); } return o; }
  function noise(sec, color) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), N = n + Math.floor(.1 * sr), d = new Float32Array(N);
    let a = 0, b = 0, c = 0, br = 0;
    for (let i = 0; i < N; i++) {
      const w = rng.next() * 2 - 1;
      if (color === 'pink') { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; d[i] = a + b + c + w * .1848; }
      else if (color === 'brown') { br = br * .997 + w * .06; d[i] = br; }
      else d[i] = w;
    }
    return buffer(normalize(loopable(d, n)));
  }
  // damped two-pole resonators struck by a tiny noise burst. modes: [Hz, amp, t60]
  function modal(sec, modes, click = .3) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), d = new Float32Array(n);
    for (const [f, amp, t60] of modes) {
      if (f > sr * .42) continue;
      const w = TAU * f / sr, r = Math.pow(10, -3 / (t60 * sr)), c = 2 * r * Math.cos(w), r2 = r * r; let y1 = 0, y2 = -amp * Math.sin(w) / r;
      for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; d[i] += y; y2 = y1; y1 = y; }
    }
    const m = Math.floor(.004 * sr); for (let i = 0; i < m; i++) d[i] += (rng.next() * 2 - 1) * click * (1 - i / m);
    const f = Math.floor(.02 * sr); for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f;
    return buffer(normalize(d));
  }
  function grain(d, at, len, amp, lp) { // decaying lowpassed noise grain
    let y = 0; const n = Math.min(len, d.length - at); for (let i = 0; i < n; i++) { const k = 1 - i / len; y += ((rng.next() * 2 - 1) - y) * lp; d[at + i] += y * amp * k * k; }
  }
  function bubble(d, at, len, amp, f0, f1) {
    const sr = ctx.sampleRate; let ph = 0; const n = Math.min(len, d.length - at);
    for (let i = 0; i < n; i++) { const k = i / len; ph += TAU * (f0 + (f1 - f0) * k * k) / sr; d[at + i] += Math.sin(ph) * amp * Math.sin(Math.PI * Math.sqrt(k)); }
  }
  function crackle(sec, rate) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), d = new Float32Array(n), cnt = Math.floor(sec * rate);
    for (let i = 0; i < cnt; i++) {
      const at = Math.floor(rng.next() * (n - sr * .02)), amp = .06 + .94 * Math.pow(rng.next(), 5);
      grain(d, at, Math.floor(sr * R(.0008, .006)), amp, R(.25, .8));
      if (chance(.12)) for (let k = 0, p = at; k < 5; k++) { p += Math.floor(sr * R(.004, .018)); if (p < n - sr * .01) grain(d, p, Math.floor(sr * .002), amp * R(.2, .6), .6); }
    }
    return buffer(normalize(d));
  }
  function splat(sec) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), d = new Float32Array(n);
    grain(d, 0, Math.floor(sr * .07), 1.6, .16);
    for (let i = 0; i < 16; i++) { const k = Math.pow(rng.next(), 1.7), at = Math.floor(k * n * .8); grain(d, at, Math.floor(sr * R(.012, .05)), (1 - k) * R(.3, .9), R(.08, .4)); }
    for (let i = 0; i < 13; i++) { const k = Math.pow(rng.next(), 1.3), at = Math.floor(k * n * .85), f = R(180, 620); bubble(d, at, Math.floor(sr * R(.018, .06)), (1 - k) * R(.12, .4), f, f * R(1.4, 2.8)); }
    return buffer(normalize(d));
  }
  function crunch(sec) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), d = new Float32Array(n);
    for (let i = 0; i < 46; i++) { const k = Math.pow(rng.next(), 1.8); grain(d, Math.floor(k * n * .85), Math.floor(sr * R(.002, .013)), (1 - k * .9) * R(.3, 1), R(.12, .6)); }
    return buffer(normalize(d));
  }
  function impulse(sec) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), b = ctx.createBuffer(2, n, sr), pre = Math.floor(.012 * sr);
    for (let c = 0; c < 2; c++) {
      const d = new Float32Array(n); let y = 0;
      for (let i = pre; i < n; i++) { const s = (i - pre) / sr; y += ((rng.next() * 2 - 1) - y) * (.1 + .5 * Math.exp(-s * 3.2)); d[i] = y * Math.exp(-s * 2.9) * Math.min(1, s * 60 + .25); }
      for (let i = 0; i < 9; i++) d[pre + Math.floor(R(.004, .09) * sr)] += R(-.6, .6) * (1 - i * .08);
      b.copyToChannel(d, c);
    }
    return b;
  }
  function makeBuffers() {
    const many = (n, f) => Array.from({ length: n }, f);
    return {
      white: noise(2.3, 'white'), pink: noise(5.1, 'pink'), brown: noise(6.3, 'brown'),
      crackle: crackle(9.1, 17), fizz: crackle(3.7, 260),
      splat: many(3, () => splat(.5)), crunch: many(3, () => crunch(.24)),
      clang: modal(1.5, [[318, .7, 1.1], [471, .9, .9], [677, 1, .8], [878, .55, .7], [1085, .6, .5], [1463, .5, .42], [1876, .38, .3], [2321, .3, .24], [3140, .2, .16], [4210, .12, .1]]),
      clank: modal(.7, [[142, .8, .3], [233, .9, .26], [391, 1, .3], [556, .7, .22], [823, .6, .2], [1190, .5, .16], [1711, .34, .12], [2390, .2, .08]], .5),
      grate: modal(.4, [[287, .5, .16], [431, .9, .2], [702, .8, .17], [1133, .6, .13], [1721, .4, .1], [2480, .22, .07]], .4),
      thunk: modal(.8, [[58, 1, .42], [93, .9, .34], [139, .8, .26], [207, .7, .2], [331, .45, .15], [518, .3, .11], [905, .18, .07]], .5),
    };
  }

  // ---------------------------------------------------------------- graph
  function build() {
    const mk = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
    const bq = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    B = makeBuffers();
    M = { nodes: [] };
    M.master = mk(muted ? 0 : 1, ctx.destination);
    // final safety: linear up to .6, then bends smoothly towards OUT_CEIL (input domain +-2)
    const curve = new Float32Array(4097);
    for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = .6, y = a < k ? a : k + (OUT_CEIL - k) * Math.tanh((a - k) / (OUT_CEIL - k)); curve[i] = Math.sign(x) * y; }
    const clip = ctx.createWaveShaper(); clip.curve = curve; clip.connect(M.master);
    // DynamicsCompressor adds automatic make-up gain; the gains after each one undo it so quiet signals pass at unity
    const postLim = mk(.5 * .816, clip), lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 3; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .09; lim.connect(postLim);
    const postComp = mk(.585, lim), comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.knee.value = 14; comp.ratio.value = 3.5; comp.attack.value = .006; comp.release.value = .2; comp.connect(postComp);
    M.mix = mk(1, comp);
    M.sfx = mk(1.45, M.mix); M.loops = mk(.8, M.mix); M.amb = mk(1, M.mix); M.music = mk(1, M.mix);
    M.rev = mk(.8, M.mix); const conv = ctx.createConvolver(); conv.buffer = impulse(2.4); conv.connect(M.rev); M.send = bq('highpass', 110, .5, conv);
    const sat = new Float32Array(1025); for (let i = 0; i < 1025; i++) sat[i] = Math.tanh((i / 512 - 1) * 3); M.sat = sat;

    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, rng.next() * buf.duration); return s; };
    const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    // flare: hiss + body rumble + crackles
    M.flare = mk(0, M.loops); M.hiss = mk(.05, M.flare); M.hissF = bq('bandpass', 2900, .55, M.hiss); loop(B.pink).connect(M.hissF);
    M.body = mk(.2, M.flare); loop(B.brown, 1.4).connect(bq('bandpass', 260, .6, M.body));
    M.crack = mk(.62, M.flare); M.crackS = loop(B.crackle); M.crackS.connect(bq('lowpass', 5200, .5, bq('highpass', 500, .5, M.crack)));
    // blade motor
    M.blade = mk(0, M.loops); const bf = bq('lowpass', 620, 1.4, M.blade); M.bladeO = [osc('sawtooth', 84), osc('square', 126.7)]; M.bladeO[0].connect(mk(.6, bf)); M.bladeO[1].connect(mk(.25, bf));
    // tension pad
    M.pad = mk(0, M.music); const pf = bq('lowpass', 300, .8, M.pad); M.padO = [osc('sawtooth', 73), osc('sawtooth', 77.6), osc('triangle', 146.6)]; M.padO.forEach(o => o.connect(mk(.33, pf)));
  }
  // smooth parameter change; skips redundant automation so idle frames cost nothing
  function glide(p, v, tc) { if (p._v !== undefined && Math.abs(p._v - v) <= Math.abs(v) * .015 + 1e-5) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); }

  // ---------------------------------------------------------------- voices
  function dropNodes(v) { for (const n of v.nodes) n.disconnect(); v.nodes.length = v.src.length = 0; }
  function sweep(now) {
    for (const list of [voices, dying]) { let j = 0; for (let i = 0; i < list.length; i++) { const v = list[i]; if (now > v.end + .03) dropNodes(v); else list[j++] = v; } list.length = j; }
  }
  function steal(v, now, fade) { const g = v.out.gain; g.cancelScheduledValues(now); g.setTargetAtTime(0, now, fade / 5); v.end = now + fade; for (const s of v.src) s.stop(v.end); dying.push(v); }
  function voice(bus, prio, gain, pan, wet) {
    const now = ctx.currentTime;
    if (voices.length >= VOICE_CAP) {
      sweep(now);
      if (voices.length >= VOICE_CAP) { let w = 0; for (let i = 1; i < voices.length; i++) if (voices[i].prio < voices[w].prio) w = i; if (voices[w].prio > prio) return null; steal(voices.splice(w, 1)[0], now, .04); }
    }
    const v = { nodes: [], src: [], end: now, prio, out: null, pan: null };
    v.out = add(v, ctx.createGain()); v.out.gain.value = gain; let tail = v.out;
    if (pan !== null) { v.pan = add(v, ctx.createStereoPanner()); v.pan.pan.value = pan; v.out.connect(v.pan); tail = v.pan; }
    if (bus) tail.connect(bus);
    if (wet > 0) { const s = add(v, ctx.createGain()); s.gain.value = wet; tail.connect(s); s.connect(M.send); }
    voices.push(v); return v;
  }
  function add(v, n) { v.nodes.push(n); return n; }
  function gainN(v, g, to) { const n = add(v, ctx.createGain()); n.gain.value = g; n.connect(to); return n; }
  function filt(v, type, f, q, to) { const n = add(v, ctx.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  function play(v, s, t, dur, off) { add(v, s); v.src.push(s); if (off === undefined) s.start(t); else s.start(t, off); s.stop(t + dur); v.end = Math.max(v.end, t + dur); return s; }
  // number = constant, array = equally spaced exponential segments
  function ramp(p, t, dur, f) { if (typeof f === 'number') { p.setValueAtTime(f, t); return; } p.setValueAtTime(f[0], t); for (let i = 1; i < f.length; i++) p.exponentialRampToValueAtTime(f[i], t + dur * i / (f.length - 1)); }
  // linear attack, optional hold, exponential decay reaching -60 dB at t+dur
  function env(p, t, dur, g, a = .003, hold = 0) { p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); if (hold > 0) p.setValueAtTime(g, t + a + hold); p.exponentialRampToValueAtTime(Math.max(g * .001, 1e-6), t + Math.max(dur, a + hold + .01)); p.linearRampToValueAtTime(0, t + Math.max(dur, a + hold + .01) + .008); }
  function tone(v, type, t, dur, f, g, a, o = {}) {
    const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const s = ctx.createOscillator(); s.type = type; ramp(s.frequency, t, dur, f); if (o.det) s.detune.value = o.det; s.connect(e); play(v, s, t, dur + .02); return s;
  }
  function nz(v, buf, t, dur, type, f, q, g, a, o = {}) {
    const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const fl = filt(v, type, 1000, q, e); ramp(fl.frequency, t, dur, f);
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; if (o.rate) s.playbackRate.value = o.rate; s.connect(fl); play(v, s, t, dur + .02, rng.next() * buf.duration); return e;
  }
  function smp(v, buf, t, g, rate = 1, lp = 0, to = v.out) {
    if (Array.isArray(buf)) buf = buf[rng.int(0, buf.length - 1)];
    let n = gainN(v, g, to); if (lp) n = filt(v, 'lowpass', lp, .5, n); const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(n); play(v, s, t, buf.duration / rate + .01);
  }
  function lfoTo(v, type, f, depth, param, t, dur) { const g = add(v, ctx.createGain()); g.gain.value = depth; g.connect(param); const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(g); play(v, o, t, dur); }
  const thump = (v, t, f0, f1, dur, g) => { tone(v, 'sine', t, dur, [f0, f1], g, .002); tone(v, 'triangle', t, dur * .55, [f0 * 2.1, f1 * 2], g * .3, .002); };
  // creature throat: saw pair + breath -> saturation -> tremolo -> moving formants
  function throat(v, t, dur, o) {
    const e = gainN(v, 0, v.out); env(e.gain, t, dur, o.g, o.a ?? .05, o.hold ?? dur * .35);
    const mix = add(v, ctx.createGain()); mix.gain.value = 1;
    for (const [f, q, g] of o.form) { const b = filt(v, 'bandpass', 500, q, gainN(v, g, e)); ramp(b.frequency, t, dur, f); mix.connect(b); }
    if (o.am) lfoTo(v, 'triangle', o.amHz, o.am, mix.gain, t, dur + .02);
    const ws = add(v, ctx.createWaveShaper()); ws.curve = M.sat; ws.connect(mix); const pre = gainN(v, o.drive ?? .6, ws);
    for (const k of o.parts || [1, 1.011]) { const s = ctx.createOscillator(); s.type = o.type || 'sawtooth'; ramp(s.frequency, t, dur, Array.isArray(o.f) ? o.f.map(x => x * k) : o.f * k); if (o.vib) lfoTo(v, 'sine', o.vibHz * R(.9, 1.1), o.vib * k, s.frequency, t, dur + .02); s.connect(gainN(v, .5, pre)); play(v, s, t, dur + .02); }
    if (o.breath) { const s = ctx.createBufferSource(); s.buffer = B.pink; s.loop = true; s.connect(gainN(v, o.breath, pre)); play(v, s, t, dur + .02, rng.next() * 4); }
  }
  function gurgle(v, t, dur, n, f0, f1, g) { for (let i = 0; i < n; i++) { const at = t + dur * (i + rng.next() * .8) / n, f = R(f0, f1), d = R(.05, .13); tone(v, 'sine', at, d, [f, f * R(1.5, 2.6)], g * R(.45, 1), d * .3); } }

  // ---------------------------------------------------------------- creatures
  function cry(kind, v, t, g, variant = 0, short = 1) {
    if (kind === 'vermin') {
      const n = chance(.5) ? 2 : 1, f = R(1050, 1500);
      for (let i = 0; i < n; i++) throat(v, t + i * R(.12, .17), R(.15, .26) * short, { f: [f, f * R(1.35, 1.7), f * R(.65, .85)], vib: 90, vibHz: R(28, 44), form: [[[1900, 2700], 2.2, 1], [3900, 3, .35]], g: g * .34 * (i ? .7 : 1), a: .012, drive: .5, breath: .5, parts: [1] });
    } else if (kind === 'amorph') {
      const d = R(.45, .8) * short; gurgle(v, t, d, 7, 120, 420, g * .3);
      const e = nz(v, B.brown, t, d, 'bandpass', [260, 620, 240], 2.2, g * .8, .05, { hold: d * .3 }); lfoTo(v, 'sine', R(10, 17), g * .45, e.gain, t, d); smp(v, B.splat, t + R(0, .1), g * .22, R(.6, .8), 1500);
    } else if (kind === 'boss') {
      const p = [1, 1.42, .84][variant] || 1, d = R(1.35, 1.8) * short;
      throat(v, t, d, { f: [58 * p, 96 * p, 74 * p, 42 * p], parts: [1, 1.51, 2.03], vib: 4, vibHz: 6.5, am: .5, amHz: 27 * p, form: [[[260, 480, 220], 1.6, 1], [[760, 1050, 620], 2.4, .8], [[1900, 2400, 1600], 3, .28]], g: g * .62, a: .09, breath: .9, drive: .8 });
      tone(v, 'sine', t, d, [70 * p, 52 * p, 34 * p], g * .34, .12, { hold: d * .4 });
      if (variant === 2) smp(v, B.clang, t + .02, g * .1, .5, 1800);
    } else {
      const d = R(.6, 1.15) * short, f = R(78, 118), w = R(.85, 1.15);
      throat(v, t, d, { f: [f, f * R(1.12, 1.4), f * R(.68, .85)], parts: [1, 1.018], vib: 5, vibHz: R(5, 9), am: .28, amHz: R(17, 26), form: [[[420 * w, 640 * w, 340 * w], 3, 1], [[1080 * w, 880 * w], 4.5, .7], [2350 * w, 5, .22]], g: g * .5, a: .08, breath: .5, drive: .55 });
    }
  }

  const beep = (v, t, f, d, g) => { const lp = filt(v, 'lowpass', f * 2.6, .6, v.out); tone(v, 'square', t, d, f, g, .003, { hold: d * .55, to: lp }); };
  const bell = (v, t, f, d, g) => { tone(v, 'sine', t, d, f, g, .003); tone(v, 'sine', t, d * .5, f * 2.76, g * .22, .002); tone(v, 'sine', t, d * .75, f * 2, g * .3, .003); };
  const zapNoise = (v, t, d, g) => { const n = Math.ceil(d / .035); for (let i = 0; i < n; i++) if (i === 0 || chance(.72)) nz(v, B.white, t + i * .035 + R(0, .012), R(.018, .045), 'bandpass', R(1500, 3800), .9, g * R(.45, 1) * (1 - .6 * i / n), .001); };
  const bossVariant = sim => { for (const e of sim?.enemies || []) if (e && e.kind === 'boss') return e.variant | 0; return num(sim?.level?.def?.theme === 'genetics' ? 1 : sim?.level?.def?.theme === 'admin' ? 2 : 0); };

  // ---------------------------------------------------------------- event sounds: (voice, start time, event, sim)
  const S = {
    __proto__: null,
    step(v, t, ev) {
      const k = (ev.run ? 1 : .7) * R(.75, 1.1), p = R(.86, 1.16), s = ev.surface;
      if (s === 'water') {
        nz(v, B.pink, t, .17, 'bandpass', [420 * p, 1500 * p, 700], .9, .5 * k, .02); nz(v, B.white, t + .03, .12, 'bandpass', 2600 * p, .8, .035 * k, .02);
        for (let i = 0; i < 2; i++) { const f = R(260, 520); tone(v, 'sine', t + R(.02, .1), .07, [f, f * 2.1], .06 * k, .015); } thump(v, t, 88 * p, 52, .07, .12 * k); return;
      }
      thump(v, t, 118 * p, 62, .075, .17 * k); nz(v, B.pink, t, .085, 'bandpass', [900 * p, 430 * p], .8, .95 * k, .002); nz(v, B.white, t + R(.035, .055), .075, 'bandpass', 2000 * p, .7, .1 * k, .012);
      if (s === 'metal') { smp(v, B.grate, t, .17 * k, R(.82, 1.18), 3200); if (chance(.3)) smp(v, B.grate, t + R(.05, .09), .05 * k, R(1.2, 1.5), 3000); }
    },
    swing(v, t, ev) {
      const c = clamp(num(ev.combo, 1) | 0, 1, 3), i = c - 1, d = [.3, .27, .46][i], p = R(.94, 1.07), side = c === 3 ? 0 : (swingSide = c === 1 ? 1 : -1);
      if (v.pan && side) { const b = v.pan.pan.value; v.pan.pan.setValueAtTime(clamp(b + side * .35, -1, 1), t); v.pan.pan.linearRampToValueAtTime(clamp(b - side * .35, -1, 1), t + d * .7); }
      nz(v, B.pink, t, d, 'bandpass', [[420, 1700, 620], [600, 2300, 900], [260, 1250, 330]][i].map(x => x * p), 1.1, [1, .9, 1.25][i], d * .3);
      const lp = filt(v, 'lowpass', [1300, 1600, 1100][i], 1.2, v.out), f = [[95, 265, 150], [130, 345, 190], [78, 210, 410, 120]][i].map(x => x * p);
      tone(v, 'sawtooth', t, d * 1.15, f, .15, d * .25, { to: lp }); tone(v, 'square', t, d * 1.1, f.map(x => x * 1.507), .055, d * .25, { to: lp });
      if (c === 3) thump(v, t + .06, 95, 42, .3, .28);
    },
    hit(v, t, ev) {
      const h = (ev.heavy ? 1 : 0) + (ev.killed ? .7 : 0), p = R(.9, 1.12) * (1 - h * .1), d = .15 + h * .07;
      thump(v, t, 165 * p, 48, .15 + h * .09, .55 + h * .16);
      nz(v, B.white, t, .022, 'bandpass', 2700 * p, .7, .38, .001); smp(v, B.crunch, t + .002, .62 + h * .12, R(.8, 1.05) * (1 - h * .08), 3600);
      const lp = filt(v, 'bandpass', 1150 * p, .7, v.out), am = gainN(v, .55, lp); lfoTo(v, 'square', R(38, 52), .45, am.gain, t, d + .02);
      tone(v, 'sawtooth', t + .008, d, [310 * p, 170 * p], .4 + h * .08, .006, { to: am, hold: d * .3 }); tone(v, 'sawtooth', t + .008, d, [463 * p, 262 * p], .2, .006, { to: am, hold: d * .3 });
      if (h) smp(v, B.splat, t + .03, .28 + h * .1, R(.75, .95), 2400);
    },
    blocked(v, t) {
      const p = R(.86, 1.14); smp(v, B.clang, t, .5, p, 4800); smp(v, B.clang, t + .012, .2, p * 1.34, 4200); thump(v, t, 190, 70, .1, .35);
      nz(v, B.white, t, .16, 'bandpass', [4200, 2600], .8, .1, .001); nz(v, B.fizz, t + .02, .3, 'highpass', 2200, .5, .09, .004);
    },
    playerHit(v, t, ev, sim) {
      const p = R(.9, 1.12), pl = sim?.player, low = pl ? num(pl.hp, 1) / Math.max(1, num(pl.maxHp, 1)) < .4 : false;
      thump(v, t, 130, 45, .2, .55); smp(v, B.crunch, t, .22, .7, 1500);
      const m = filt(v, 'lowpass', 1300, .7, v.out), keep = v.out; v.out = m; // helmet muffling
      throat(v, t + .025, R(.2, .29), { f: [150 * p, 172 * p, 92 * p], form: [[[620, 480], 3, 1], [[1080, 900], 4, .7]], g: .75, a: .018, breath: .45, drive: .5 }); v.out = keep;
      const f = low ? 1480 : 1180, n = low ? 3 : 2; for (let i = 0; i < n; i++) beep(v, t + .2 + i * .095, f * (i % 2 ? .84 : 1), .06, low ? .075 : .05);
    },
    dodge(v, t) {
      const p = R(.9, 1.1), e = nz(v, B.pink, t, .36, 'bandpass', [480 * p, 1700 * p, 420 * p], .8, .95, .1); lfoTo(v, 'triangle', R(19, 26), .3, e.gain, t, .3);
      nz(v, B.white, t + .02, .2, 'bandpass', [1800, 3000], .7, .035, .06); thump(v, t + .27, 92, 50, .11, .26); nz(v, B.pink, t + .26, .12, 'bandpass', 500, .7, .22, .01);
    },
    flareSwing(v, t) {
      const p = R(.9, 1.1), e = nz(v, B.pink, t, .72, 'lowpass', [320 * p, 2800 * p, 1000, 260], .8, .7, .13, { hold: .06 }); lfoTo(v, 'triangle', R(13, 19), .15, e.gain, t, .5);
      nz(v, B.brown, t, .6, 'bandpass', [120, 330, 110], .8, .7, .1); nz(v, B.fizz, t + .05, .6, 'bandpass', 2300, .5, .32, .08, { hold: .12 }); tone(v, 'sine', t, .42, [88, 46], .28, .05);
    },
    kill(v, t, ev, sim) {
      const r = clamp(num(ev.r, .42), .2, 1.4), k = clamp(.65 + r * .5, .7, 1.2), p = clamp(1.3 - r * .55, .6, 1.25);
      tone(v, 'sine', t, .13, [430 * p, 70 * p], .55 * k, .002); thump(v, t + .01, 120 * p, 40, .24, .45 * k);
      smp(v, B.splat, t, .72 * k, .85 * p + .1, 3200); smp(v, B.splat, t + R(.07, .11), .36 * k, 1.1 * p, 2600); smp(v, B.crunch, t, .3 * k, .8, 2600);
      for (let i = 0; i < 4; i++) { const f = R(420, 1100), at = t + R(.16, .5); tone(v, 'sine', at, .05, [f, f * 1.8], .07 * k * R(.4, 1), .012); }
      if (ev.kind === 'vermin') cry('vermin', v, t, .55, 0, .8); else if (ev.kind === 'subject') cry('subject', v, t + .02, .6, 0, .6);
    },
    split(v, t) {
      smp(v, B.splat, t, .55, .62, 1900); smp(v, B.splat, t + .13, .45, .85, 2200); nz(v, B.pink, t, .42, 'bandpass', [280, 1250, 380], 5, .8, .1); tone(v, 'sine', t + .1, .12, [160, 420], .3, .03); tone(v, 'sine', t + .2, .1, [210, 560], .24, .03); thump(v, t, 100, 45, .2, .3);
    },
    squeal(v, t, ev, sim) { cry(ev.kind, v, t, 1, ev.kind === 'boss' ? bossVariant(sim) : 0); },
    enemySwing(v, t, ev, sim) {
      const p = R(.9, 1.1);
      if (ev.kind === 'vermin') { nz(v, B.pink, t, .13, 'bandpass', [900, 2300, 1100], 1, .4, .035); smp(v, B.crunch, t + .06, .16, 1.6, 4200); cry('vermin', v, t, .4, 0, .6); }
      else if (ev.kind === 'boss') { nz(v, B.pink, t, .55, 'bandpass', [150, 760, 170], .9, 1, .2); tone(v, 'sine', t, .5, [62, 40], .35, .14); cry('boss', v, t, .4, bossVariant(sim), .45); }
      else if (ev.kind === 'amorph') { nz(v, B.pink, t, .3, 'bandpass', [240, 900, 300], 3, .6, .09); gurgle(v, t, .25, 4, 150, 380, .18); }
      else { nz(v, B.pink, t, .32, 'bandpass', [260 * p, 1050 * p, 360 * p], 1.1, .6, .1); cry('subject', v, t, .5, 0, .42); }
    },
    hop(v, t, ev) { const p = R(.85, 1.2) * (ev.leap ? .8 : 1); smp(v, B.splat, t, ev.leap ? .3 : .14, p, 1500); tone(v, 'sine', t, .1, [140 * p, 330 * p], .1, .03); },
    land(v, t, ev) { const r = clamp(num(ev.r, .5), .25, 1.4), p = 1.25 - r * .45; smp(v, B.splat, t, .3 + r * .22, p, 2000); thump(v, t, 118 * p, 44, .12 + r * .14, .2 + r * .34); },
    slam(v, t, ev) {
      const k = clamp(num(ev.r, 2.5) / 2.5, .7, 1.25); thump(v, t, 92, 29, .95, .85 * k); tone(v, 'triangle', t, .5, [150, 48], .3, .002); smp(v, B.thunk, t, .7, .72, 1800); nz(v, B.white, t, .05, 'bandpass', 1500, .6, .7, .001);
      nz(v, B.brown, t, 1.25, 'lowpass', [1600, 160], .6, .8 * k, .012); nz(v, B.pink, t, .75, 'bandpass', [1100, 260], .6, 1.1 * k, .006); smp(v, B.crunch, t + .02, 1, .55, 2800); smp(v, B.clank, t, .3, .5, 1800); for (let i = 0; i < 7; i++) smp(v, B.crunch, t + .15 + i * R(.07, .12), .13 * (1 - i * .11), R(.9, 1.7), 2800);
    },
    chargeHit(v, t) {
      thump(v, t, 120, 34, .65, .85); smp(v, B.thunk, t, .75, .85, 2200); smp(v, B.clank, t + .01, .6, .6, 2600); smp(v, B.clang, t + .02, .2, .48, 1800); smp(v, B.crunch, t, 1, .6, 3200); nz(v, B.pink, t, .5, 'bandpass', [1300, 320], .6, .8, .004);
      nz(v, B.brown, t, .8, 'lowpass', [1300, 200], .6, .6, .006); for (let i = 0; i < 6; i++) smp(v, B.crunch, t + .14 + i * R(.06, .11), .14 * (1 - i * .12), R(1, 1.8), 3200);
    },
    acidLand(v, t, ev) {
      smp(v, B.splat, t, .38, R(1, 1.25), 2800); thump(v, t, 130, 60, .09, .18); const d = R(.9, 1.3);
      nz(v, B.pink, t + .02, d, 'bandpass', [2600, 4200], .7, .17, .04, { hold: .1 }); nz(v, B.fizz, t + .03, d, 'bandpass', [2400, 3400], .5, .34, .05, { hold: .12 }); gurgle(v, t + .1, .6, 4, 380, 800, .05);
    },
    shoot(v, t) {
      const p = R(.9, 1.12); nz(v, B.pink, t, .2, 'bandpass', [2100 * p, 520 * p], 1.4, .7, .012); tone(v, 'sine', t, .13, [220 * p, 520 * p, 150 * p], .42, .008); smp(v, B.splat, t + .015, .26, 1.3 * p, 2600);
    },
    credit(v, t) {
      creditN = t - creditT < .85 ? Math.min(creditN + 1, 14) : 0; creditT = t;
      const st = [0, 2, 4, 7, 9][creditN % 5] + 12 * Math.floor(creditN / 5), f = 587.3 * Math.pow(2, st / 12), lp = filt(v, 'lowpass', 3800, .5, v.out), g = .17 / (1 + st * .025);
      tone(v, 'triangle', t, .075, f, g, .002, { to: lp }); tone(v, 'triangle', t + .042, .16, f * 1.4983, g, .002, { to: lp }); tone(v, 'square', t + .042, .05, f * 1.4983, g * .16, .002, { to: lp });
    },
    med(v, t) { nz(v, B.pink, t, .16, 'bandpass', [900, 1900], .8, .16, .04); bell(v, t + .03, 523.3, .35, .15); bell(v, t + .13, 784, .5, .15); },
    inject(v, t) {
      nz(v, B.white, t, .02, 'bandpass', 1900, .8, .3, .001); smp(v, B.grate, t, .14, 1.5, 3600); nz(v, B.white, t + .05, .52, 'bandpass', [4200, 2400], .6, .17, .02, { hold: .16 }); nz(v, B.pink, t + .05, .5, 'bandpass', 1400, .7, .16, .02, { hold: .14 });
      smp(v, B.grate, t + .5, .1, 1.2, 2600); thump(v, t + .58, 74, 48, .16, .3); thump(v, t + .76, 68, 45, .18, .24); tone(v, 'sine', t + .5, .9, [294, 392], .07, .3);
    },
    locker(v, t) {
      smp(v, B.grate, t, .22, 1.3, 3600); smp(v, B.clank, t + .07, .5, R(.92, 1.08), 3400); const bp = filt(v, 'bandpass', 1250, 5, v.out), f = R(330, 420);
      tone(v, 'sawtooth', t + .13, .34, [f, f * 1.45, f * 1.2], .3, .07, { to: bp }); nz(v, B.pink, t + .12, .3, 'bandpass', 800, .8, .12, .08); smp(v, B.clank, t + .43, .34, .8, 2200); smp(v, B.thunk, t + .43, .3, 1.2, 1500);
    },
    keySpawn(v, t) { bell(v, t, 659.3, .9, .11); bell(v, t + .14, 987.8, 1.2, .1); nz(v, B.pink, t, .5, 'bandpass', [1200, 2600], 1.5, .05, .2); },
    key(v, t) { smp(v, B.grate, t, .1, 1.7, 4000); [659.3, 880, 1318.5].forEach((f, i) => bell(v, t + .04 + i * .085, f, .5 + i * .3, .15 - i * .025)); },
    doorOpen(v, t, ev) {
      if (ev.kind === 'stair' && t - (last.get('unlock') ?? -9) < .3) t += .62; // same step as 'unlock': let the bolts go first
      const h = ev.kind === 'stair', d = h ? 1 : .62, p = h ? .8 : 1, lp = filt(v, 'lowpass', 420, 1, v.out); smp(v, B.thunk, t, h ? .55 : .42, 1.15 * p, 1800); smp(v, B.clank, t + .015, .16, .9 * p, 2200);
      nz(v, B.pink, t + .04, d + .12, 'bandpass', [1900 * p, 700 * p, 1100 * p], .8, .52, .05, { hold: d * .5 }); nz(v, B.brown, t + .05, d + .1, 'bandpass', [170, 260], 1, .3, .08, { hold: d * .6 });
      tone(v, 'sawtooth', t + .05, d + .1, [58 * p, 96 * p, 82 * p], .22, .08, { to: lp, hold: d * .6 }); smp(v, B.thunk, t + .05 + d, h ? .6 : .42, .95 * p, 1500); if (h) smp(v, B.clank, t + .07 + d, .22, .7, 1600);
    },
    doorClose(v, t, ev) {
      const h = ev.kind === 'stair', d = h ? .8 : .45, p = h ? .8 : 1, lp = filt(v, 'lowpass', 380, 1, v.out);
      nz(v, B.pink, t, d + .1, 'bandpass', [900 * p, 1500 * p, 600 * p], .8, .46, .05, { hold: d * .5 }); tone(v, 'sawtooth', t, d + .08, [90 * p, 62 * p], .22, .06, { to: lp, hold: d * .6 });
      smp(v, B.thunk, t + d, .72, .85 * p, 1900); smp(v, B.clank, t + d + .01, .24, .75 * p, 1900); nz(v, B.pink, t + d + .05, .3, 'bandpass', [2200, 1200], .7, .1, .01);
    },
    unlock(v, t) {
      beep(v, t, 988, .07, .085); beep(v, t + .1, 988, .07, .085); beep(v, t + .2, 1480, .14, .09);
      [.34, .48, .66].forEach((o, i) => { smp(v, B.thunk, t + o, .5 + i * .14, 1.05 - i * .13, 1900); smp(v, B.clank, t + o + .008, .2 + i * .04, .82 - i * .08, 2300); });
      const lp = filt(v, 'lowpass', 480, 1, v.out); tone(v, 'sawtooth', t + .3, .45, [66, 118, 72], .16, .08, { to: lp, hold: .25 }); nz(v, B.pink, t + .72, .6, 'bandpass', [2300, 900], .7, .22, .03, { hold: .08 });
    },
    buy(v, t, ev) {
      const o = { health: [523.3, 659.3, 1.15], blade: [440, 659.3, .9], flare: [493.9, 740, 1] }[ev.what] || [493.9, 740, 1], lp = filt(v, 'lowpass', 1100, 1.6, v.out);
      tone(v, 'triangle', t, .1, o[0] * 1.5, .14, .002); tone(v, 'triangle', t + .09, .24, o[1] * 1.5, .15, .002); const q = 170 * o[2];
      tone(v, 'sawtooth', t + .1, .42, [q, q * 2.6, q * 1.7], .12, .1, { to: lp, hold: .1 }); tone(v, 'square', t + .1, .42, [q * 1.5, q * 3.92, q * 2.55], .035, .1, { to: lp, hold: .1 }); smp(v, B.clank, t + .5, .34, 1.12 * o[2], 2800); smp(v, B.thunk, t + .5, .28, 1.3, 1500);
      if (ev.what === 'blade') smp(v, B.clang, t + .5, .09, 1.5, 3800); else if (ev.what === 'flare') nz(v, B.pink, t + .48, .4, 'bandpass', [900, 2500, 1200], .7, .2, .06); else if (ev.what === 'health') nz(v, B.white, t + .48, .3, 'bandpass', 3000, .7, .06, .02);
    },
    stationOn(v, t) {
      smp(v, B.clank, t, .3, 1.25, 2600); const lp = filt(v, 'lowpass', 200, 2, v.out), d = 1.9; ramp(lp.frequency, t, 1, [120, 820]);
      tone(v, 'sawtooth', t + .03, d, [38, 60, 60, 60], .22, .5, { to: lp, hold: .5 }); tone(v, 'sawtooth', t + .03, d, [76, 120.4, 120.4, 120.4], .12, .5, { to: lp, hold: .5 }); bell(v, t + .62, 587.3, .5, .07); bell(v, t + .76, 880, .7, .07); nz(v, B.pink, t + .1, 1.2, 'bandpass', [500, 1500], .8, .06, .5);
    },
    plateWarn(v, t) {
      const lp = filt(v, 'bandpass', 900, .5, v.out), am = gainN(v, .5, lp); lfoTo(v, 'square', 13, .42, am.gain, t, .62); tone(v, 'sawtooth', t, .58, [100, 122], .4, .03, { to: am, hold: .4 }); tone(v, 'sawtooth', t, .58, [201, 246], .24, .03, { to: am, hold: .4 }); smp(v, B.grate, t, .12, 1.6, 3000);
    },
    plateOn(v, t) {
      thump(v, t, 150, 60, .12, .3); zapNoise(v, t, .5, .32); const lp = filt(v, 'bandpass', 1300, .5, v.out), am = gainN(v, .6, lp); lfoTo(v, 'sawtooth', 31, .38, am.gain, t, 1.42); tone(v, 'sawtooth', t, 1.4, 100, .42, .004, { to: am, hold: .8 }); tone(v, 'square', t, 1.4, 200.7, .14, .004, { to: am, hold: .8 }); zapNoise(v, t + .75, .3, .14);
    },
    zap(v, t) {
      thump(v, t, 210, 55, .15, .45); zapNoise(v, t, .28, .48); const lp = filt(v, 'bandpass', 1500, .5, v.out); tone(v, 'sawtooth', t, .32, [240, 90], .55, .002, { to: lp, hold: .1 }); tone(v, 'square', t, .28, [357, 131], .2, .002, { to: lp, hold: .1 });
    },
    sawHit(v, t) {
      const p = R(.92, 1.08), bp = filt(v, 'bandpass', 1450, .7, v.out), am = gainN(v, .6, bp); lfoTo(v, 'square', 61, .35, am.gain, t, .42); thump(v, t, 150, 46, .2, .5);
      tone(v, 'sawtooth', t, .38, [410 * p, 250 * p, 330 * p], .5, .005, { to: am, hold: .14 }); tone(v, 'sawtooth', t, .36, [617 * p, 377 * p], .22, .005, { to: am, hold: .14 }); smp(v, B.crunch, t, .5, .9, 3400); smp(v, B.crunch, t + .11, .34, .8, 3000); smp(v, B.clang, t, .1, 1.3, 3600); smp(v, B.splat, t + .04, .3, .9, 2200);
    },
    ascend(v, t) {
      for (let i = 0; i < 8; i++) { const at = t + .1 + i * .43 + R(-.015, .015), g = 1 - i * .085; smp(v, B.grate, at, .16 * g, R(.8, .95) + i * .02, 2400); thump(v, at, 100, 55, .09, .2 * g); }
      const lp = filt(v, 'lowpass', 200, .8, v.out); ramp(lp.frequency, t, 3.6, [140, 1000]);
      for (const [f, g] of [[73.4, .13], [110, .1], [146.8, .08], [220.4, .045]]) tone(v, 'sawtooth', t, 4.8, [f, f * 1.004], g, 2.9, { to: lp, hold: .3, det: R(-6, 6) }); nz(v, B.pink, t, 4.6, 'bandpass', [260, 1300], .8, .16, 2.9, { hold: .2 });
    },
    levelStart(v, t, ev) {
      const up = Math.pow(2, clamp(num(ev.index), 0, 9) / 24); smp(v, B.thunk, t, .62, .62, 1300); smp(v, B.clank, t + .03, .3, .6, 1900); thump(v, t, 78, 33, .9, .5);
      const lp = filt(v, 'lowpass', 720, .8, v.out); for (const [f, g] of [[55, .15], [82.4, .1], [110.5, .06]]) tone(v, 'sawtooth', t + .1, 3.2, [f * up, f * up * .995], g, .8, { to: lp, hold: .4, det: R(-5, 5) }); nz(v, B.pink, t + .05, 2.6, 'bandpass', [900, 300], .7, .26, .5);
    },
    death(v, t) {
      thump(v, t, 100, 32, .8, .6); const lp = filt(v, 'lowpass', 700, 1.2, v.out); ramp(lp.frequency, t, 4.4, [900, 380, 110]);
      for (const [f, g] of [[110, .2], [116.5, .13], [164.8, .09], [55, .16]]) tone(v, 'sawtooth', t, 4.8, [f, f * .8, f * .36], g, .15, { to: lp, hold: 1.5 }); tone(v, 'sine', t, 4.9, [82, 60, 31], .28, .3, { hold: 1.6 });
      [.7, 1.75, 3.1].forEach((o, i) => { thump(v, t + o, 66, 42, .2, .34 - i * .08); thump(v, t + o + .19, 60, 40, .18, .22 - i * .06); }); nz(v, B.pink, t + .2, 3.4, 'bandpass', [900, 180], .8, .12, .8);
    },
    escape(v, t) {
      smp(v, B.thunk, t, .5, .75, 1600); smp(v, B.clank, t + .02, .16, .7, 2000); nz(v, B.pink, t + .05, 3.6, 'bandpass', [300, 900, 420], .6, .34, 1.1, { hold: .3 });
      const lp = filt(v, 'lowpass', 1300, .5, v.out); [146.8, 220, 293.7, 370, 440].forEach((f, i) => tone(v, 'triangle', t + .3 + i * .16, 5.5, f, .085 - i * .009, 1.5, { to: lp, hold: 1, det: R(-5, 5) }));
    },
    bossDie(v, t, ev, sim) {
      const p = [1, 1.35, .86][num(ev.variant, bossVariant(sim))] || 1; throat(v, t, 1.9, { f: [92 * p, 112 * p, 60 * p, 30 * p], parts: [1, 1.5, 2.02], vib: 6, vibHz: 7, am: .5, amHz: 23, form: [[[420, 560, 190], 1.6, 1], [[1100, 900, 480], 2.4, .8], [[2300, 1500], 3, .25]], g: .62, a: .06, breath: 1, drive: .8, hold: .8 });
      gurgle(v, t + .5, 1.1, 8, 110, 360, .2); const at = t + 1.5; thump(v, at, 88, 27, 1.2, .9); smp(v, B.thunk, at, .6, .65, 1300); smp(v, B.splat, at, .75, .55, 1900); smp(v, B.splat, at + .16, .5, .75, 2300); smp(v, B.splat, at + .4, .28, .9, 2200); nz(v, B.brown, at, 1.5, 'lowpass', [700, 130], .6, .7, .015);
    },
  };

  function place(ev, sim, floor) {
    const p = sim?.player; if (!p || !Number.isFinite(ev.x) || !Number.isFinite(ev.z) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return [0, 1, 0];
    const dx = ev.x - p.x, dz = ev.z - p.z, d = Math.hypot(dx, dz), k = Math.max(0, d - 2) / 7;
    return [clamp((dx - dz) * Math.SQRT1_2 / 9, -1, 1) * .8, Math.max(floor, 1 / (1 + k * k)), d];
  }

  // ---------------------------------------------------------------- ambience
  function makeAmbient(theme, nature, key) {
    const T = THEMES[theme] || THEMES.vault, now = ctx.currentTime, v = { nodes: [], src: [], end: Infinity, out: null, key, T, theme, nature, spots: [] }, fade = theme === 'outside' ? 6 : 3.5;
    v.out = add(v, ctx.createGain()); v.out.gain.setValueAtTime(0, now); v.out.gain.linearRampToValueAtTime(1, now + fade); v.out.connect(M.amb);
    const O = (type, f, g, to) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.type = type; o.frequency.value = f; o.detune.value = R(-4, 4); o.connect(gainN(v, g, to)); o.start(); return o; };
    const N = (buf, type, f, q, g, rate = 1) => { const s = add(v, ctx.createBufferSource()); v.src.push(s); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; const e = gainN(v, g, v.out), fl = filt(v, type, f, q, e); s.connect(fl); s.start(now, rng.next() * buf.duration); return { e, fl }; };
    const LFO = (f, depth, param) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.frequency.value = f; const g = add(v, ctx.createGain()); g.gain.value = depth; o.connect(g); g.connect(param); o.start(); };
    if (T.drone) {
      const g = gainN(v, T.drone, v.out), lp = filt(v, 'lowpass', T.lp, .9, g); LFO(.043, T.lp * .35, lp.frequency); LFO(.071, T.drone * .3, g.gain);
      O('sawtooth', T.root, .26, lp); O('sawtooth', T.root * 1.007, .24, lp); O('sawtooth', T.root * 2 * T.second, .26, lp); O('sawtooth', T.root * 2.004, .3, lp); O('sine', T.root * 3.01, .2, lp); O('triangle', T.root * 4.02, .22, lp);
      const n = N(B.pink, 'bandpass', T.vent[0], .8, T.vent[1] * 2.2); LFO(.057, T.vent[0] * .16, n.fl.frequency); LFO(.11, T.vent[1] * .5, n.e.gain);
    }
    if (theme === 'vault') { const n = N(B.brown, 'bandpass', 130, .7, .09); LFO(.031, .06, n.e.gain); const g = gainN(v, .016, v.out); LFO(.023, .014, g.gain); O('sine', 110, .6, g); O('sine', 116.8, .5, g); }
    if (theme === 'flooded') { const n = N(B.pink, 'bandpass', 680, 1.3, .055); LFO(.19, .04, n.e.gain); LFO(.13, 240, n.fl.frequency); const w = N(B.brown, 'bandpass', 230, 1.8, .08); LFO(.27, .06, w.e.gain); }
    if (theme === 'genetics') {
      const h = gainN(v, .034, v.out), hl = filt(v, 'lowpass', 420, .7, h); O('sawtooth', 60, .5, hl); O('sine', 120, .7, hl); O('triangle', 240, .22, hl);
      const b = gainN(v, .034, v.out), bp = filt(v, 'bandpass', 2300, 1.1, b); O('sawtooth', 120, .8, bp); LFO(.37, .011, b.gain); LFO(7.3, .005, b.gain);
    }
    if (theme === 'reactor') {
      const n = N(B.brown, 'bandpass', 200, .9, .09); LFO(.82, .08, n.e.gain); const s = N(B.pink, 'bandpass', 1150, 1, .04); LFO(.82, .034, s.e.gain); LFO(1.64, .012, s.e.gain); // pump stroke + valve hiss
      const g = gainN(v, .03, v.out), lp = filt(v, 'lowpass', 330, .8, g); O('sawtooth', 49, .5, lp); O('square', 98.6, .16, lp); LFO(.82, .012, g.gain); v.pump = now + 1;
    }
    if (nature > 0 && theme !== 'outside') { // the outside leaking in: wind first, then rain on the roof, then birds
      const w = N(B.pink, 'bandpass', 480, 1.8, .06 * nature); LFO(.083, 210, w.fl.frequency); LFO(.061, .03 * nature, w.e.gain);
      if (nature >= .4) { N(B.pink, 'bandpass', 2700, .5, .016 * nature); N(B.fizz, 'bandpass', 1900, .6, .022 * nature, .8); }
    }
    if (theme === 'outside') {
      const w = N(B.pink, 'bandpass', 420, .9, .085); LFO(.077, 190, w.fl.frequency); LFO(.053, .04, w.e.gain); const l = N(B.pink, 'bandpass', 2600, .6, .014); LFO(.11, .009, l.e.gain); // wind + leaves
      const lp = filt(v, 'lowpass', 950, .5, v.out); LFO(.05, 220, lp.frequency); // two warm chords breathing into each other (Dadd9 <-> Gmaj7)
      [[73.4, 146.8, 220, 329.6, 370], [98, 146.8, 246.9, 293.7, 370]].forEach((ch, i) => { const g = gainN(v, .04, lp); LFO(.045, i ? -.036 : .036, g.gain); ch.forEach((f, j) => { O('triangle', f, .4 - j * .045, g); if (j) O('triangle', f * 1.003, .2, g); }); });
    }
    for (const [name, a, b] of T.spots) v.spots.push({ name, a, b, next: now + R(a * .3, b * .8) });
    if (theme === 'outside') v.spots.push({ name: 'bird', a: 1.2, b: 4.5, next: now + 2.5 }, { name: 'bird', a: 3, b: 9, next: now + 5 }); else if (nature >= .7) v.spots.push({ name: 'bird', a: 4, b: 12, next: now + 4 });
    return v;
  }
  function fadeAmbient(sec) { if (!amb) return; const now = ctx.currentTime, g = amb.out.gain; if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else { const x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); } g.linearRampToValueAtTime(0, now + sec); amb.end = now + sec + .05; for (const s of amb.src) s.stop(amb.end); dying.push(amb); amb = null; }

  const SPOT = {
    __proto__: null,
    thump(t) { const v = voice(M.amb, 0, R(.5, 1), R(-.6, .6), .6); if (!v) return; const n = chance(.3) ? 3 : 1; for (let i = 0; i < n; i++) { smp(v, B.thunk, t + i * .55, .16, R(.6, .75), 600); thump(v, t + i * .55, 74, 38, .5, .09); } },
    clank(t) { const v = voice(null, 0, R(.3, .8), R(-.8, .8), 1); if (!v) return; const p = R(.5, .9); smp(v, B.clank, t, .2, p, 1700); if (chance(.5)) smp(v, B.clank, t + R(.15, .5), .07, p * 1.1, 1300); if (chance(.3)) smp(v, B.clang, t + .03, .035, p * .7, 1100); },
    groan(t) {
      const v = voice(null, 0, R(.5, 1), R(-.7, .7), 1); if (!v) return; const d = R(2.2, 4), f = R(88, 150), b = R(.8, 1.25), e = gainN(v, 0, v.out); env(e.gain, t, d, .5, d * .3, d * .2);
      for (const [k, g] of [[1, 1], [2.31, .6], [3.87, .3]]) { const bp = filt(v, 'bandpass', 200, 22, gainN(v, g, e)); ramp(bp.frequency, t, d, [f * k, f * k * b, f * k * .92]); nz(v, B.brown, t, d, 'lowpass', 1600, .5, 1, d * .2, { to: bp, hold: d * .3 }); tone(v, 'sawtooth', t, d, [f * .5, f * .5 * b, f * .46], .12, d * .3, { to: bp, hold: d * .2 }); }
    },
    drip(t) { const v = voice(M.amb, 0, R(.3, 1), R(-.85, .85), .8); if (!v) return; const f = R(620, 1350), n = chance(.35) ? 2 : 1; for (let i = 0; i < n; i++) { const at = t + i * R(.1, .24); tone(v, 'sine', at, .085, [f * .8, f * 1.75], .13, .006); tone(v, 'sine', at + .03, .18, [f * .5, f * .62], .06, .02); nz(v, B.white, at, .012, 'bandpass', 3000, 1, .02, .001); } },
    slosh(t) { const v = voice(M.amb, 0, R(.4, 1), R(-.7, .7), .6); if (!v) return; nz(v, B.pink, t, R(1, 1.8), 'bandpass', [260, R(600, 900), 300], 1.2, .13, .5); gurgle(v, t + .3, .7, 4, 160, 420, .035); },
    flick(t) { const v = voice(M.amb, 0, R(.4, 1), R(-.8, .8), .3); if (!v) return; const n = rng.int(2, 5), bp = filt(v, 'bandpass', 2000, 1, v.out); for (let i = 0, at = t; i < n; i++) { const d = R(.03, .12); tone(v, 'sawtooth', at, d, 120, .16, .002, { to: bp, hold: d * .6 }); nz(v, B.white, at, .01, 'bandpass', 2600, 1, .14, .001); at += d + R(.02, .14); } },
    steam(t) { const v = voice(M.amb, 0, R(.4, 1), R(-.8, .8), .5); if (!v) return; const d = R(.7, 1.9); nz(v, B.pink, t, d, 'bandpass', [2600, 1700], .7, .1, .06, { hold: d * .5 }); smp(v, B.clank, t, .03, .9, 1200); },
    bird(t) {
      const v = voice(M.amb, 0, R(.35, 1), R(-.9, .9), .22); if (!v) return; const f = R(2300, 3700), n = rng.int(2, 6), kind = rng.int(0, 2); let at = t;
      for (let i = 0; i < n; i++) { const d = kind === 1 ? .05 : R(.07, .14), a = f * R(.92, 1.08); tone(v, 'sine', at, d, kind === 0 ? [a, a * 1.25, a * .9] : kind === 1 ? [a * 1.2, a * .85] : [a * .85, a * 1.12], .034, d * .3, { hold: d * .25 }); at += d + (kind === 1 ? .035 : R(.05, .13)); }
    },
  };

  // ---------------------------------------------------------------- continuous control (20 Hz)
  function control(now, sim) {
    const p = sim?.player, phase = sim?.phase, lvl = sim?.level || null;
    if (lvl !== levelRef) { levelRef = lvl; if (phase !== 'escaped') outside = false; }
    if (phase === 'escaped') outside = true;
    const theme = outside ? 'outside' : lvl?.def?.theme && THEMES[lvl.def.theme] ? lvl.def.theme : null, key = theme && theme + '|' + (outside ? '' : lvl.def.label ?? num(lvl.def.nature));
    if (theme && amb?.key !== key) {
      fadeAmbient(outside ? 4 : 3.5); amb = makeAmbient(theme, outside ? 1 : num(lvl.def.nature), key); glide(M.rev.gain, amb.T.wet * .8, 1.2);
      const r = amb.T.root * 2; glide(M.padO[0].frequency, r, .8); glide(M.padO[1].frequency, r * 1.0595, .8); glide(M.padO[2].frequency, r * 2.003, .8);
    } else if (!theme && amb) fadeAmbient(1.5);
    if (amb) {
      for (const s of amb.spots) if (now >= s.next) { s.next = now + R(s.a, s.b); SPOT[s.name](now + .01); }
      if (amb.pump && now >= amb.pump - .1) { const v = voice(M.amb, 0, .8, -.25, .3); if (v) { const t = Math.max(now, amb.pump); thump(v, t, 70, 40, .3, .085); smp(v, B.thunk, t + .02, .05, .7, 500); smp(v, B.clank, t + .6, .022, .8, 900); } amb.pump = Math.max(now, amb.pump) + 1 / .82; }
    }

    let near = 0, aware = 0, boss = false; const es = sim?.enemies;
    if (p && es) for (let i = 0; i < es.length; i++) { const e = es[i]; if (!e || e.hp <= 0) continue; const d = Math.hypot(e.x - p.x, e.z - p.z); if (e.kind === 'boss' && e.state !== 'dying') { boss = true; near = Math.max(near, 1); } if (d < 11) near = Math.max(near, 1 - d / 11); if (e.aware && d < 14) aware++; }
    const alive = !!p && p.state !== 'dead' && phase !== 'dead', playing = alive && phase !== 'ascend' && phase !== 'escaped';
    // flare + blade
    const boost = p ? clamp(num(p.flareBoost), 0, 1) : 0, fl = !p ? 0 : !alive ? .3 : phase === 'escaped' ? .3 : 1;
    glide(M.flare.gain, fl * (.75 + boost * .8), boost > .1 ? .04 : .2); glide(M.hiss.gain, .042 + boost * .2, .05); glide(M.hissF.frequency, 2700 - boost * 900, .06); glide(M.body.gain, .12 + boost * .55, .06); glide(M.crackS.playbackRate, 1 + boost * .3, .08);
    const atk = p?.state === 'attack'; glide(M.blade.gain, playing && near > 0 ? .03 + .035 * Math.min(1, near * 1.6) + (atk ? .02 : 0) : 0, near > 0 ? .25 : .8);
    const bf = atk ? 128 : 84 + near * 5; glide(M.bladeO[0].frequency, bf, atk ? .05 : .22); glide(M.bladeO[1].frequency, bf * 1.508, atk ? .05 : .22);
    // combat layer
    const want = !playing ? 0 : boss ? 1 : aware ? Math.min(.85, .4 + aware * .12) : 0; combat += (want - combat) * (want > combat ? .035 : .014); if (combat < .004 && !want) combat = 0;
    glide(M.pad.gain, combat * .075, .3);
    if (combat > .05) {
      if (nextPulse < now) nextPulse = now + .05;
      if (nextPulse < now + .12) {
        const v = voice(M.music, 2, combat, null, .12), r = (amb?.T.root || 40) * (pulseN % 8 === 6 ? 1.0595 : pulseN % 8 === 7 ? .891 : 1), t = nextPulse, w = pulseN % 2 ? .7 : 1;
        if (v) { tone(v, 'sine', t, .5, [r * 1.9, r * 1.25], .2 * w, .006); tone(v, 'triangle', t, .34, [r * 4, r * 2.6], .07 * w, .006); nz(v, B.pink, t, .07, 'bandpass', 420, .8, .07 * w, .002); if (boss && pulseN % 2) nz(v, B.pink, t + .36, .06, 'bandpass', 1500, .9, .03, .002); }
        nextPulse += boss ? .72 : .94; pulseN++;
      }
    }
  }

  // ---------------------------------------------------------------- lifecycle
  const live = () => !!ctx && !muted && (injected || ctx.state === 'running');
  let held = false;
  const wake = () => { if (!injected && ctx && !muted && !held && !document.hidden) return ctx.resume().catch(() => {}); };
  function onVis() { if (!ctx || injected) return; if (document.hidden) ctx.suspend().catch(() => {}); else wake(); }
  async function enable() {
    if (!ctx) {
      if (injected) ctx = opts.context;
      else { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return false; try { ctx = new C({ latencyHint: 'interactive' }); } catch { return false; } document.addEventListener('visibilitychange', L = onVis); }
      build();
    }
    if (injected) return !muted;
    if (held) ctx.suspend().catch(() => {}); const r = wake(); if (r) await Promise.race([r, new Promise(f => setTimeout(f, 800))]); // resume() stays pending forever without a gesture
    return !muted && ctx?.state === 'running';
  }
  function setMuted(m) {
    m = !!m; if (m === muted) return; muted = m; if (!ctx) return;
    const now = ctx.currentTime, g = M.master.gain; g.cancelScheduledValues(now); g.setTargetAtTime(m ? 0 : 1, now, .03); clearTimeout(suspendTimer);
    if (!injected) { if (m) suspendTimer = setTimeout(() => { if (muted && ctx) ctx.suspend().catch(() => {}); }, 300); else wake(); }
  }

  return {
    get enabled() { return !!ctx && !muted; },
    get context() { return ctx; },
    enable, setMuted,
    /** freeze every sound while the game is paused */
    setPaused(v) { held = !!v; if (!ctx || injected) return; if (held) ctx.suspend().catch(() => {}); else wake(); },
    toggle() { if (ctx && !muted) setMuted(true); else { setMuted(false); if (!ctx) enable(); } return !!ctx && !muted; },
    onEvent(ev, sim) {
      if (!ev || !live()) return; const c = CFG[ev.type]; if (!c) return;
      const now = ctx.currentTime, key = ev.kind && (ev.type === 'squeal' || ev.type === 'kill' || ev.type === 'enemySwing') ? ev.type + ev.kind : ev.type; if (ev.type === 'escape') outside = true; else if (ev.type === 'levelStart') outside = false;
      if (now - (last.get(key) ?? -9) < c[0]) return;
      const [pan, att, dist] = place(ev, sim, c[4]); if (att < .035) return; last.set(key, now);
      const v = voice(M.sfx, c[1], c[2] * att, pan, c[3] * (1 + Math.min(1.5, dist * .08))); if (v) S[ev.type](v, now + .004, ev, sim);
    },
    update(dt, t, sim) { if (!live()) return; const now = ctx.currentTime; sweep(now); if (now < nextCtl) return; nextCtl = now + .048; control(now, sim); },
    /** debug/test: live graph size */
    stats() { let nodes = amb ? amb.nodes.length : 0; for (const v of voices) nodes += v.nodes.length; for (const v of dying) nodes += v.nodes.length; return { voices: voices.length, dying: dying.length, nodes, combat, ambient: amb?.key || null, types: Object.keys(CFG) }; },
    dispose() { clearTimeout(suspendTimer); if (L) document.removeEventListener('visibilitychange', L); if (ctx) { for (const v of [...voices, ...dying, ...(amb ? [amb] : [])]) { for (const s of v.src) s.stop(); dropNodes(v); } M.master.disconnect(); if (!injected) ctx.close().catch(() => {}); } ctx = amb = null; voices = []; dying = []; },
  };
}
