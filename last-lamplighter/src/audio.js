// 100% synthesized game audio (plain Web Audio: no assets, no network, no three.js).
// Nothing exists before enable(). One-shots and loops are pre-rendered into small sample sets (audio_samples.js) in timer slices;
// each playing sound is a "voice" whose nodes are stopped and disconnected by sweepVoices(). Continuous sounds are made when needed and
// thrown away when silent. Every world sound is placed relative to the man. The music lives in audio_music.js.
import { RNG, clamp, LEVELS } from './data.js';
import { createSamples, hz } from './audio_samples.js';
import { createMusic, KEY } from './audio_music.js';

const VOICE_CAP = 36, OUT_CEIL = .89, REACH = 34;
const num = (v, d = 0) => Number.isFinite(v) ? v : d, hyp = Math.hypot, pow = Math.pow, exp = Math.exp;

// type: [min interval s, priority, gain, reverb send, audible-anywhere floor]
const CFG = {
  __proto__: null,
  newRun: [1, 6, 1, .5, 1], level: [1, 6, 1, .5, 1], advance: [1, 7, 1, .5, 1], street: [.5, 7, 1, .5, 1], dawn: [2, 8, 1, .4, 1], sunrise: [2, 8, 1, .5, 1], won: [2, 7, 1, .5, 1], lost: [2, 8, 1, .5, 1], lanternOut: [1, 7, 1, .3, 1],
  step: [.1, 2, 1, .08, 1], dodge: [.2, 4, 1, .08, 1], raise: [.35, 5, 1, .1, 1], startle: [1, 5, 1, .12, 1], hurt: [.3, 7, 1, .15, 1],
  workStart: [.2, 4, 1, .1, 1], work: [.1, 4, 1, .12, .8], supply: [.3, 5, 1, .12, 1], pickup: [.3, 5, 1, .12, 1], refill: [.4, 5, 1, .1, 1], rested: [1, 5, 1, .2, 1], upgrade: [.5, 6, 1, .3, 1], helped: [.5, 6, 1, .3, 1],
  ignite: [.04, 7, 1, .32, .4], machine: [.2, 7, 1, .25, .7], running: [.3, 5, 1, .3, .35], swivel: [.4, 5, 1, .2, .6],
  bridge: [.4, 5, 1, .25, .4], bridgeDown: [.4, 6, 1, .3, .4], gate: [.4, 5, 1, .3, .4], window: [.25, 1, 1, .25, 0], door: [.2, 2, 1, .2, 0], creak: [.4, 5, 1, .15, .5], plank: [.4, 6, 1, .2, .8],
  steam: [.1, 3, 1, .18, 0], steamWarn: [.1, 4, 1, .12, 0], slam: [.2, 4, 1, .25, 0],
  finale: [2, 8, 1, .3, 1], finaleStep: [.5, 7, 1, .4, 1], finaleDone: [1, 8, 1, .45, 1],
  emerge: [1.6, 2, 1, .2, 0], greet: [1.2, 3, 1, .2, 0], labour: [.3, 1, 1, .15, 0], thud: [.2, 2, 1, .15, 0], meow: [2, 2, 1, .2, 0], flutter: [.2, 2, 1, .12, 0], rustle: [.12, 3, 1, .08, .2], whoa: [.8, 4, 1, .25, 0],
  whisper: [1.5, 3, 1, .5, 0], warn: [.3, 6, 1, .35, .6], lunge: [.3, 6, 1, .3, .6], recoil: [.35, 4, 1, .35, .15], skitter: [.4, 5, 1, .3, .4], rush: [.4, 6, 1, .25, .5], scatter: [.3, 4, 1, .3, .2], withdraw: [.5, 3, 1, .6, .15], hollowGo: [.5, 6, 1, .5, .5], hollowBack: [.5, 5, 1, .5, .4], groan: [2, 5, 1, .5, .6],
};
// throttled separately for each kind
const PER_KIND = { __proto__: null, machine: 1, work: 1, labour: 1, rustle: 1, hurt: 1, recoil: 1, withdraw: 1, warn: 1 };

/** two worlds for every district: [name, min s, max s] of the occasional sounds in the dark and in the light; wet = space, crowd = how many people one hears */
const THEMES = {
  __proto__: null,
  docks: { wet: 1, crowd: .55, cold: [['lap', 1.6, 4.5], ['drip', 3, 9], ['rigging', 7, 18], ['farMetal', 14, 34], ['gust', 9, 22]], warm: [['lap', 2, 6], ['gull', 7, 20], ['shipBell', 16, 40], ['horn', 45, 95], ['farHammer', 14, 34], ['windowTalk', 9, 22], ['rigging', 12, 30]] },
  foundry: { wet: 1.15, crowd: .45, cold: [['drip', 2, 6], ['farMetal', 8, 22], ['gust', 10, 26], ['sigh', 16, 40]], warm: [['steamFar', 6, 17], ['farHammer', 5, 14], ['clank', 8, 20], ['farWhistle', 35, 80], ['carriage', 18, 45], ['windowTalk', 12, 28]] },
  oldtown: { wet: 1.05, crowd: .7, cold: [['gust', 6, 16], ['drip', 4, 12], ['owl', 22, 55], ['farCreak', 10, 26], ['sigh', 18, 44]], warm: [['kids', 8, 22], ['windowTalk', 6, 16], ['shopBell', 14, 36], ['pigeon', 8, 22], ['fiddle', 50, 110], ['clock', 60, 130], ['carriage', 22, 55]] },
  market: { wet: .95, crowd: 1.15, cold: [['canvas', 4, 11], ['drip', 5, 14], ['gust', 8, 20], ['farMetal', 16, 40]], warm: [['vendor', 3, 9], ['vendor', 7, 18], ['shopBell', 10, 28], ['kids', 12, 30], ['carriage', 14, 34], ['pigeon', 12, 30], ['barrel', 45, 100]] },
  gardens: { wet: .75, crowd: .4, cold: [['gust', 5, 13], ['leaves', 4, 12], ['owl', 18, 44], ['farCreak', 14, 34]], warm: [['bird', 2, 6], ['bird', 4, 12], ['leaves', 9, 22], ['kids', 16, 40], ['carriage', 26, 60], ['windowTalk', 14, 34], ['clock', 70, 150]] },
  railway: { wet: 1.2, crowd: .8, cold: [['gust', 6, 15], ['drip', 4, 11], ['farMetal', 9, 24], ['wires', 12, 28]], warm: [['stationBell', 16, 38], ['farWhistle', 22, 50], ['train', 24, 55], ['newsboy', 9, 22], ['steamFar', 9, 22], ['windowTalk', 7, 18], ['pigeon', 12, 30], ['carriage', 26, 60]] },
  observatory: { wet: .95, crowd: .25, cold: [['gust', 4, 10], ['wires', 9, 22], ['owl', 26, 60], ['farCreak', 12, 30], ['sigh', 20, 48]], warm: [['bird', 4, 12], ['clock', 40, 90], ['windowTalk', 14, 34], ['chimes', 12, 30], ['leaves', 12, 28]] },
};
/** how near the walls are in a band: 0 = under the open sky */
const WALLS = { __proto__: null, court: .45, arcade: .55, yard: .35, works: .3, railyard: .1, pier: .02, garden: .02, pond: .02, terrace: .04, summit: .02 };
const VEH = { __proto__: null, hansom: .6, brougham: .55, cart: .9, wagon: 1.05 };

export function createAudio(opts = {}) {
  const rng = new RNG(opts.seed ?? (Date.now() & 0x7fffffff)), injected = !!opts.context;
  const R = (a, b) => rng.range(a, b), chance = p => rng.next() < p;
  let ctx = null, B = null, M = null, X = null, ready = false, readyP = null, muted = false, held = false, L = null, suspendTimer = 0, faults = 0;
  let voices = [], dying = [], beds = { cold: null, warm: null }, levelRef = null, themeRef = '', nextCtl = 0, ctlN = 0, evAtt = 1;
  const fault = e => { faults++; if (opts.debug) console.error(e.stack || e); }, last = new Map(), lastPick = new Map();

  // ---------------------------------------------------------------- mixer graph
  const bq = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const shelf = (type, f, db, to) => { const n = bq(type, f, 0, to); n.gain.value = db; return n; };
  const mk = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  function buildMixer() {
    M = {}; M.master = mk(open() ? 1 : 0, ctx.destination);
    // final safety: linear up to .62, then bends smoothly towards OUT_CEIL (input domain +-2)
    const curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x), k = .62; curve[i] = Math.sign(x) * (a < k ? a : k + (OUT_CEIL - k) * Math.tanh((a - k) / (OUT_CEIL - k))); }
    const clip = ctx.createWaveShaper(); clip.curve = curve; clip.connect(M.master); const pre = mk(.43, clip); // the curve spans +-2, so .5 would be unity
    const dyn = (th, knee, ratio, at, re, to) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = at; c.release.value = re; c.connect(to); return c; };
    // DynamicsCompressor adds automatic make-up gain; the gain after each one undoes it so quiet signals pass at unity
    const lim = dyn(-4, 3, 20, .001, .09, mk(.816, pre)), comp = dyn(-12, 10, 2.5, .004, .2, mk(.746, lim));
    M.mix = bq('highpass', 32, .6, shelf('highshelf', 5200, -2, comp)); M.sfx = mk(1, M.mix); M.loops = mk(1, M.mix); M.duck = mk(1, M.mix); M.music = mk(1, M.duck);
    // ambience: what the dark sounds like and what the living city sounds like; the gains follow the life around the man
    M.amb = bq('lowpass', 19000, .3, M.muf = mk(1, M.duck)); M.cold = mk(1, M.amb); M.warm = mk(0, M.amb);
    // two spaces, crossfaded by where the man is: a tight passage and an open street
    M.rev = mk(.8, M.mix); M.alley = ctx.createConvolver(); M.open = ctx.createConvolver(); M.alley.connect(M.rev); M.open.connect(M.rev); M.send = bq('highpass', 140, .5, M.inA = mk(.2, M.alley)); M.send.connect(M.inO = mk(.8, M.open));
  }
  /** smooth parameter change; skips redundant automation so idle frames cost nothing */
  function glide(p, v, tc) { if (!Number.isFinite(v) || (p._v !== undefined && Math.abs(p._v - v) <= Math.abs(v) * .02 + 1e-5)) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); }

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
    if (lp) { const f = add(v, ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .4; link(f); } if (pan !== null) { const p = add(v, ctx.createStereoPanner()); p.pan.value = pan; v.pan = p.pan; link(p); }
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

  /** big events push the ambience down for a moment */
  function duck(to, hold) { to = 1 - (1 - to) * evAtt; const g = M.duck.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(to, now, .04); g.setTargetAtTime(1, now + .08 + hold, .6); }
  const lfo = (v, type, f, depth, param, t, dur) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(gainN(v, depth, param)); start(v, o, t, dur); };
  /** looped noise or oscillator inside something continuous (a bed or a loop) */
  const N = (v, name, type, f, q, g, rate = 1, i = 0) => { const s = add(v, ctx.createBufferSource()), b = B[name][i]; v.src.push(s); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const e = gainN(v, g, v.out), fl = filt(v, type, f, q, e); s.connect(fl); s.start(ctx.currentTime, rng.next() * b.duration); return { e: e.gain, f: fl.frequency, r: s.playbackRate }; };
  const O = (v, type, f, g, to = v.out) => { const o = add(v, ctx.createOscillator()), e = gainN(v, g, to); v.src.push(o); o.type = type; o.frequency.value = f; o.connect(e); o.start(); return e.gain; };
  const LFO = (v, f, depth, param) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.frequency.value = f * R(.9, 1.1); o.connect(gainN(v, depth, param)); o.start(); };


  // ---------------------------------------------------------------- continuous sounds: made on first use, asked for on every tick, dropped when nobody asks
  const pool = new Map();
  function loop(key, v, tc, pan, build) {
    let l = pool.get(key); if (!l) { if (!(v >= .0006)) return null; l = { nodes: [], src: [], out: null, off: 0, used: 0 }; l.out = add(l, ctx.createGain()); l.out.gain.value = 0; l.p = add(l, ctx.createStereoPanner()); l.p.pan.value = pan; l.out.connect(l.p); l.p.connect(M.loops); l.p.connect(gainN(l, .12, M.send)); build(l); pool.set(key, l); }
    l.used = ctlN; if (v >= .0006) { l.off = 0; glide(l.out.gain, v, tc); glide(l.p.pan, pan, .1); } else fadeLoop(l, tc); return l;
  }
  function fadeLoop(l, tc) { glide(l.out.gain, 0, tc); if (!l.off) l.off = ctx.currentTime + tc * 8; }
  function sweepLoops(now) { for (const [k, l] of pool) { if (l.used !== ctlN) fadeLoop(l, .25); if (l.off && now > l.off) { for (const s of l.src) s.stop(); dropNodes(l); pool.delete(k); } } }

  // where the man is
  let space = .2, lifeNow = 0, threat = 0, keyNow = 0;
  const within = (r, x, z, m = 0) => !!r && x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
  /** [pan, attenuation, distance, lowpass] relative to the man; screen right is (+x, -z); nothing is heard from beyond REACH */
  function place(x, z, sim, floor = 0, near = 3.5, roll = 6.5) {
    const c = sim?.man; if (!c || !Number.isFinite(x + z + c.x + c.z)) return [0, 1, 0, 0]; const dx = x - c.x, dz = z - c.z, d = hyp(dx, dz), k = Math.max(0, d - near) / roll;
    return [clamp((dx - dz) * Math.SQRT1_2 / 12, -1, 1) * .75, Math.max(floor, clamp((REACH - d) / 9, 0, 1) / (1 + k * k)), d, d > 7 ? Math.max(900, 14000 * exp(-(d - 7) / 8)) : 0];
  }
  /** a sound at a world position that is not an event */
  function at3(x, z, sim, prio, g, wet, near, roll) { const [pan, att, d, lp] = place(x, z, sim, 0, near, roll); return att < .05 ? null : voice(M.sfx, prio, g * att, pan, wet * (1 + Math.min(1.5, d * .1)), lp); }

  // ---------------------------------------------------------------- event sounds: (voice, start time, event, sim)
  const SURF = { __proto__: null, cobble: ['sCobble', .2], wood: ['sWood', .2], stone: ['sStone', .27], metal: ['sMetal', .19], gravel: ['sGravel', .19] };
  function foot(v, t, surf, g, rate = 1) { const [n, a] = SURF[surf] || SURF.cobble; smp(v, n, t, a * g * R(.78, 1.12), rate * R(.93, 1.07)); }
  const cloth = (v, t, g, rate = .85) => smp(v, 'cloth', t, g, rate * R(.9, 1.1), 2600), bail = (v, t, g) => smp(v, 'bail', t, g, R(.92, 1.08));
  const female = r => r === 'woman' || r === 'fishwife' || r === 'lady' || r === 'nurse' || r === 'maid' || r === 'cook' || r === 'girl' || r === 'seller';
  const ting = (v, t, i, g) => X.note(v, 'ting', t, X.tone(i, keyNow), g), steam = (v, t, d, g, f = 1, to) => { nz(v, 'pink', t, d, 'bandpass', [2100 * f, 2700 * f, 1500 * f], .55, g, .05, { hold: d * .45, to }); nz(v, 'brown', t, d, 'bandpass', 300 * f, .6, g * .8, .04, { hold: d * .4, to }); };
  const grave = (v, t, m, dur, g) => { const lp = filt(v, 'lowpass', 420, .4, v.out), f = hz(m); tone(v, 'triangle', t, dur, f, g, .03, { to: lp }); tone(v, 'sine', t, dur, f / 2, g * .8, .04, { to: lp }); };
  /** a brass horn far down in its throat; the voices of a steam whistle */
  const horn = (v, t, f, d, g, cut = 420) => { const lp = filt(v, 'lowpass', cut, .7, v.out); for (const [k, a] of [[1, 1], [1.006, .8], [1.498, .5], [2.01, .3]]) tone(v, 'sawtooth', t, d + .7, [f * k * .97, f * k, f * k, f * k, f * k * .95], g * a, .22, { to: lp, hold: d * .75 }); };
  const whistle = (v, t, d, g, p = 1) => { const lp = filt(v, 'lowpass', 2300, .4, v.out); for (const k of [1, 1.189, 1.498, 1.782]) tone(v, 'triangle', t, d + .35, [440 * k * p, 466 * k * p, 466 * k * p, 463 * k * p, 430 * k * p], g, .07, { hold: d * .8, to: lp }); nz(v, 'pink', t, d + .25, 'bandpass', 1500, .7, g * 1.6, .05, { hold: d * .8 }); };
  /** a string of blows whose rhythm changes from one interval to another */
  const beats = (t, end, a, b, f) => { let i = 0; const t0 = t; while (t < end) { const u = (t - t0) / (end - t0); f(t, u, i++); t += a + (b - a) * u; } };
  const slide = (v, t, d, from, to) => { if (!v.pan) return; v.pan.setValueAtTime(from, t); v.pan.linearRampToValueAtTime(to, t + d); };
  const panOf = (sim, x, z) => place(x, z, sim, 1)[0], swap = (sim, x, z) => sim?.level?.axis === 'W' ? [z, x] : [x, z];
  const glugs = (v, t, n, g) => { for (let i = 0; i < n; i++) smp(v, 'glug', t + i * .34, g * R(.75, 1), R(.85, 1.12)); };

  /** what a thing says when it comes back to life */
  const START = {
    __proto__: null,
    winch(v, t) { beats(t, t + 1.55, .13, .085, (s, u, i) => smp(v, 'ratchet', s, .13 * R(.7, 1), i & 1 ? .96 : 1.03)); smp(v, 'chain', t + .05, .1, .85, 3800); smp(v, 'chain', t + .8, .1, .8, 3800); smp(v, 'creakW', t + .2, .1, .7); smp(v, 'clunk', t + 1.6, .24, .7); },
    lever(v, t) { smp(v, 'lever', t, .34, .95); smp(v, 'chain', t + .3, .05, 1.1, 2800); },
    signal(v, t) { smp(v, 'lever', t, .3, 1.05); smp(v, 'chain', t + .15, .07, 1.2, 3200); smp(v, 'creakI', t + .35, .07, 1.1, 3200); smp(v, 'clunk', t + 1.3, .22, .8); },
    boiler(v, t) { smp(v, 'whoomp', t, .42, .62); nz(v, 'brown', t + .1, 3.4, 'bandpass', [90, 160, 210], .6, .3, 1.2, { hold: 1 }); nz(v, 'pink', t + .6, 2.8, 'bandpass', [500, 1500, 2100], .7, .045, 1.4, { hold: .4 }); for (let i = 0; i < 4; i++) smp(v, 'clunk', t + .7 + i * R(.38, .55), .09, R(.7, 1)); },
    engine(v, t) { smp(v, 'lever', t, .36, .8); steam(v, t + .25, 1, .07); beats(t + .7, t + 5.4, 1.05, .6, (s, u, i) => { smp(v, 'chuff', s, .2 + .1 * u, .85 + .15 * u); smp(v, 'clunk', s + .3, .1, i & 1 ? .6 : .7); }); },
    dynamo(v, t) { smp(v, 'lever', t, .24, 1.1); const lp = filt(v, 'lowpass', 700, .6, v.out); for (const [k, g] of [[1, .07], [2, .05], [3, .018]]) tone(v, 'triangle', t + .1, 3.4, [24 * k, 62 * k, 92 * k, 100 * k, 100 * k], g, .7, { to: lp, hold: 1.4 }); nz(v, 'pink', t + .1, 2.6, 'bandpass', [300, 900, 1300], 1.2, .02, .8, { hold: .6 }); },
    pump(v, t) { smp(v, 'lever', t, .3, .85); beats(t + .5, t + 5, 1.2, .9, (s, u) => { smp(v, 'chuff', s, .15, .7); smp(v, 'clunk', s + .42, .14, .65); smp(v, 'glug', s + .5, .11, .6); }); nz(v, 'pink', t + 1, 4.5, 'bandpass', [260, 520, 760], .7, .05, 2, { hold: 1 }); },
    clockwork(v, t) { smp(v, 'lever', t, .3, .9); smp(v, 'chain', t + .3, .09, .7, 3000); beats(t + .5, t + 3.6, .3, .5, (s, u, i) => { smp(v, 'tick', s, .2, i & 1 ? .6 : .52); smp(v, 'clunk', s, .06, .6); }); smp(v, 'creakI', t + .4, .07, .6, 2400); },
    orrery(v, t) { beats(t, t + 2.6, .22, .12, (s, u, i) => smp(v, 'ratchet', s, .05, 1.35 + (i % 3) * .08)); for (let i = 0; i < 4; i++) ting(v, t + .4 + i * .42, i * 2 % 5 + 1, .04); },
    telescope(v, t) { smp(v, 'clunk', t, .2, .7); smp(v, 'creakI', t + .1, .07, .75, 2600); tone(v, 'triangle', t + .1, 2.8, [48, 74, 82, 80, 60], .1, .5, { hold: 1.3 }); beats(t + .2, t + 2, .16, .16, s => smp(v, 'ratchet', s, .045, .8)); smp(v, 'clunk', t + 2.2, .22, .6); },
    heliostat(v, t) { START.telescope(v, t); ting(v, t + 2.2, 5, .07); },
    switchboard(v, t) { smp(v, 'lever', t, .38); smp(v, 'snap', t + .14, .2, .8); START.dynamo(v, t + .1); },
    apparatus(v, t) { smp(v, 'lever', t, .36, .8); START.orrery(v, t + .4); },
  };

  // the big moments (the machine that sets one off has already spoken as `machine`): everything is placed by where the ship, the train or the machine really is
  const FINALE = {
    __proto__: null,
    docks(v, t, ev, sim) { const f = sim?.level?.finale?.ship; if (f) { const [x, z] = swap(sim, (f.x0 + f.x1) / 2, num(f.from)), [x1, z1] = swap(sim, (f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2); slide(v, t, 6.5, panOf(sim, x, z), panOf(sim, x1, z1)); } horn(v, t + .9, 78, 1.7, .1, 330); horn(v, t + 4.3, 78, 2.3, .15, 430); beats(t + 1.5, t + 7.6, .62, .95, (s, u) => smp(v, 'chuff', s, .05 + .07 * u, .55, 700)); nz(v, 'pink', t + 1.5, 7, 'bandpass', [330, 560, 420], .7, .1, 3.6, { hold: 1.5 }); for (let i = 0; i < 3; i++) for (const d of [0, .36]) X.note(v, 'chime', t + 2.9 + i * 1.5 + d, 81 + keyNow, .045); smp(v, 'chain', t + 6.6, .1, .7, 3000); },
    foundry(v, t) { beats(t + 5.4, t + 9, .6, .6, (s, u, i) => { smp(v, 'chuff', s, .26 * (1 - u * .6)); smp(v, 'clunk', s + .3, .09, i & 1 ? .6 : .7); }); whistle(v, t + 3.7, .8, .05, .9); whistle(v, t + 5, 1.7, .06, .9); for (let i = 0; i < 6; i++) smp(v, 'hammer', t + 4 + i * .6, .06, i & 1 ? .8 : .7, 2600); },
    /** eight notes that fall and climb back to where they began, then the hour */
    oldtown(v, t) { const o = keyNow > 2 ? keyNow - 5 : keyNow; [69, 66, 71, 67, 64, 69, 73, 74].forEach((m, i) => { const s = t + 1.9 + i * .52 + (i > 3 ? .34 : 0); X.note(v, 'chime', s, m + o, .22 * (i === 7 ? 1.15 : 1)); X.note(v, 'chime', s, m + o - 12, .06); }); X.note(v, 'hourBell', t + 6.9, 45 + (o > 0 ? o - 5 : o + 5 > 4 ? o : o + 5), .32); },
    /** the current climbs, the arcs catch one after another, and the crowd sees it */
    market(v, t) { const lp = filt(v, 'lowpass', 850, .6, v.out); for (const [f, g] of [[100, .045], [200.4, .03], [300.9, .012]]) tone(v, 'sawtooth', t + .6, 5, [f * .5, f * .8, f, f, f], g, 1.6, { to: lp, hold: 1.4 }); for (let i = 0; i < 5; i++) { smp(v, 'snap', t + 1.2 + i * .5, .17, R(.8, 1.1), 4500); X.note(v, 'ting', t + 1.25 + i * .5, X.tone(i, keyNow), .08); } for (const [n, s, r] of [['aww', 2.5, .95], ['hello', 2.9, 1], ['aww', 3.2, 1.08], ['happy', 3.7, .8]]) smp(v, n, t + s, .075, r * R(.97, 1.03), 2600); },
    gardens(v, t, ev, sim) { const f = sim?.level?.finale, w = voice(M.sfx, 7, 1.7, panOf(sim, num(f?.x, ev.x), num(f?.z, ev.z)), .3); if (!w) return; nz(w, 'pink', t + 2, 6.5, 'bandpass', [420, 900, 1500, 1200], .5, .15, 3.4, { hold: 1 }); nz(w, 'white', t + 2.6, 6, 'bandpass', [2200, 3300, 2900], .5, .02, 3.2, { hold: 1 }); for (let i = 0; i < 14; i++) smp(w, 'glug', t + 1.8 + i * R(.3, .36), .05, R(.9, 1.6)); for (let i = 0; i < 7; i++) smp(w, 'bird', t + 4 + i * R(.45, .8), .04, R(.8, 1), 5000); },
    railway(v, t, ev, sim) {
      const f = sim?.level?.finale?.train; if (f) { const [x, z] = swap(sim, num(f.stop), num(f.z)), [x0, z0] = swap(sim, num(f.stop) + 30, num(f.z)); slide(v, t, 6.4, panOf(sim, x0, z0), panOf(sim, x, z)); }
      whistle(v, t + .5, 1.2, .03); const e = gainN(v, 0, v.out), lp = filt(v, 'lowpass', 700, .4, e); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 5); e.gain.setValueAtTime(1, t + 6.6); e.gain.linearRampToValueAtTime(0, t + 7.4); nz(v, 'brown', t, 7.5, 'bandpass', [70, 95, 80], .6, .6, .4, { hold: 6.4, to: lp }); lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(5000, t + 5);
      beats(t + .4, t + 6.7, .24, 1.05, (s, u) => smp(v, 'chuff', s, .26, 1.05 - .2 * u, 0, lp)); beats(t + .7, t + 6.3, .3, 1.2, s => { smp(v, 'clunk', s, .1, .7, 0, lp); smp(v, 'clunk', s + .09, .09, .75, 0, lp); }); smp(v, 'brake', t + 4.4, .07, .95, 3200); steam(v, t + 6.9, 2.1, .13); smp(v, 'clunk', t + 6.8, .2, .55); for (let i = 0; i < 6; i++) X.note(v, 'chime', t + 2.6 + i * .42, 83, .025); whistle(v, t + 9.3, .35, .05); whistle(v, t + 9.9, .9, .05);
    },
    observatory(v, t) { const lp = filt(v, 'lowpass', 300, .8, v.out); lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(1900, t + 4.6); lp.frequency.setTargetAtTime(300, t + 5, 1.2); for (const [a, b, g] of [[55, 110, .08], [55.4, 110.4, .06], [82.4, 165, .05], [110, 220, .035], [138.6, 277.2, .025], [220, 440, .015]]) tone(v, g > .04 ? 'triangle' : 'sawtooth', t + .3, 8, [a, a * 1.08, a * 1.4, b, b, b], g, 3.8, { to: lp, hold: .8 }); beats(t + .4, t + 6, .34, .1, (s, u, i) => smp(v, 'ratchet', s, .04, 1 + u * .5)); },
  };
  const LOUD = { __proto__: null, foundry: 1.25, oldtown: 1.5, market: 1.6, railway: 1.2, observatory: 1.3 };
  let lampN = 0;
  const S = {
    __proto__: null,
    // --- the frame of the story
    newRun() { X.reset(); },
    level(v, t) { X.note(v, 'box', t + .2, 62 + 12 + keyNow, .06); X.note(v, 'box', t + .62, 69 + keyNow, .05); grave(v, t, 50 + keyNow, 2.6, .04); smp(v, 'latch', t, .07, .7); smp(v, 'creakW', t + .1, .05, .8); },
    advance(v, t) { [0, 1, 2, 3, 5].forEach((n, i) => X.note(v, i & 1 ? 'box' : 'ting', t + i * .2, X.tone(n, keyNow), .085)); X.note(v, 'reed', t, 62 + keyNow, .04, { dur: 1.4, a: .3, rel: 1.2, lp: 1600 }); X.note(v, 'reed', t, 57 + keyNow, .04, { dur: 1.4, a: .3, rel: 1.2, lp: 1600 }); foot(v, t + .35, 'stone', .6); foot(v, t + .85, 'stone', .45); },
    /** all lamps of a street burn: its chord, complete */
    street(v, t) { X.home(); t += .5; for (let i = 0; i < 6; i++) { ting(v, t + i * .13, i, .085); if (i > 2) X.note(v, 'box', t + .8 + (i - 3) * .13, X.tone(i, keyNow), .05); } [0, 1, 2].forEach(i => X.note(v, 'reed', t + i * .1, X.tone(i, keyNow) - 12, .045, { dur: 2.2, a: .5, rel: 2, lp: 1500 })); X.note(v, 'strings', t, 50 + keyNow, .1, { dur: 2, a: .6, rel: 2.2, lp: 900 }); X.note(v, 'chime', t + .05, 62 + keyNow, .05); },
    dawn() { X.dawn(); }, sunrise(v, t) { X.sunrise(); for (let i = 0; i < 9; i++) smp(v, 'bird', t + 1 + i * R(1.2, 2), .035, R(.8, 1), 5000); }, won(v, t) { X.note(v, 'chime', t + .2, 74, .035); },
    lost(v, t) { X.lost(); smp(v, 'whoomp', t, .2, .6, 500); nz(v, 'pink', t + .05, 1.6, 'bandpass', [1500, 500, 260], .7, .08, .05); cloth(v, t + .5, .12, .7); smp(v, 'sCobble', t + .75, .1, .7, 900); bail(v, t + .85, .09); smp(v, 'clink', t + .9, .06, .7); smp(v, 'breath', t + 1.6, .07, .8); },
    lanternOut(v, t, ev, sim) { smp(v, 'latch', t, .12, .9); nz(v, 'pink', t + .05, .7, 'bandpass', [1300, 380], .8, .1, .02); if (sim?.phase !== 'dawn' && sim?.phase !== 'won') { X.note(v, 'ting', t + .2, 65 + keyNow, .07); X.note(v, 'ting', t + .65, 62 + keyNow, .06); smp(v, 'breath', t + .5, .09, .95); } },
    // --- the lamplighter
    step(v, t, ev) { const r = !!ev.run; foot(v, t, ev.surf, r ? 1.05 : .68, r ? .97 : 1); if (chance(r ? .55 : .22)) cloth(v, t + R(.02, .1), r ? .04 : .022); if (chance(r ? .3 : .2)) bail(v, t + R(.05, .2), r ? .03 : .02); },
    dodge(v, t, ev, sim) { smp(v, 'scuff', t, .24, R(.95, 1.08)); cloth(v, t, .16); nz(v, 'pink', t, .22, 'bandpass', [420, 1200, 500], .8, .06, .06); foot(v, t + .26, sim?.man?.surf, .9, .9); bail(v, t + .2, .06); smp(v, 'clink', t + .22, .03, .9); },
    startle(v, t) { smp(v, 'breath', t, .2, 1.05); bail(v, t + .1, .07); for (const d of [.25, .45, 1.05, 1.24]) tone(v, 'sine', t + d, .14, [66, 46], .12, .012); },
    raise(v, t) { cloth(v, t, .07); bail(v, t + .05, .06); nz(v, 'pink', t, .42, 'bandpass', [480, 1150, 800], .8, .1, .12); nz(v, 'pink', t + .12, 1.1, 'bandpass', [2600, 3600, 3000], .9, .028, .16, { hold: .25 }); X.note(v, 'ting', t + .1, 62 + keyNow, .035); },
    hurt(v, t, ev) {
      const k = ev.kind; duck(.6, .6); smp(v, 'ouch', t + .04, .28, R(.94, 1.05)); cloth(v, t, .16); bail(v, t + .1, .07);
      if (k === 'steam') steam(v, t, .5, .13); else if (k === 'skitter') { smp(v, 'dryClick', t, .22, 1); smp(v, 'dryClick', t + .1, .16, 1.15); smp(v, 'scuff', t, .1, 1.2); } else if (k === 'watcher') { nz(v, 'pink', t, .9, 'bandpass', [1500, 420, 240], .9, .16, .02); smp(v, 'groan', t, .16, 1.7, 1200); } else { smp(v, 'bale', t, .34, .95); if (k === 'fall') smp(v, 'crack', t, .22, .9); if (k === 'vehicle') { smp(v, 'snort', t + .15, .12); smp(v, 'jingle', t, .1); } }
      for (const d of [.3, .5]) tone(v, 'sine', t + d, .14, [68, 48], .15, .012);
    },
    workStart(v, t, ev) { const a = ev.act; cloth(v, t, .06); if (a === 'light') { bail(v, t + .05, .05); smp(v, 'latch', t + .16, .09, 1.05); smp(v, chance(.7) ? 'match' : 'flint', t + .42, .2, R(.94, 1.06), 6500); } else if (a === 'kneel') { smp(v, 'scuff', t + .1, .08, .85); smp(v, 'clink', t + .25, .06, .7); } else if (a === 'refill') { smp(v, 'can', t + .1, .08, .8, 3000); smp(v, 'latch', t + .2, .09, .9); } else if (a === 'open') smp(v, 'latch', t + .1, .12, .8); else if (a === 'spanner') smp(v, 'clink', t + .1, .08, .6); else if (a === 'rest') smp(v, 'breath', t + .5, .08, .8); },
    work(v, t, ev) {
      const a = ev.act; if (a === 'kneel' || a === 'spanner') { smp(v, 'spanner', t, .19, R(.94, 1.08)); if (chance(.4)) smp(v, 'spanner', t + .2, .12, R(1, 1.12)); } else if (a === 'valve') { smp(v, 'squeal', t, .1, R(.92, 1.06), 3000); smp(v, 'ratchet', t + .12, .07, .8); } else if (a === 'lever') smp(v, 'creakI', t, .06, R(.95, 1.15), 2800); else if (a === 'open') { smp(v, 'creakW', t, .1, 1.2); smp(v, 'knock', t + .1, .09, .9); }
      else if (a === 'refill') glugs(v, t, 1, .22); else if (a === 'bench') { smp(v, chance(.5) ? 'hammer' : 'spanner', t, .1, R(.95, 1.15)); smp(v, 'hammer', t + .22, .07, 1.1); } else if (a === 'help' || a === 'rest') cloth(v, t, .06); else if (a === 'light') { bail(v, t, .025); }
    },
    supply(v, t, ev) { smp(v, 'clunk', t, .16, .9); for (let i = 0; i < clamp(num(ev.brass, 2), 1, 5); i++) smp(v, 'clink', t + .12 + i * .07, .07, 1.5 + i * .08); if (ev.can) smp(v, 'can', t + .45, .08, .8, 3500); X.note(v, 'box', t + .2, X.tone(3, keyNow), .06); X.note(v, 'box', t + .34, X.tone(4, keyNow), .05); },
    pickup(v, t, ev) { cloth(v, t, .06); if (ev.kind === 'part') { smp(v, 'spanner', t, .14, 1.1); [2, 3, 5].forEach((n, i) => X.note(v, 'box', t + .15 + i * .13, X.tone(n, keyNow), .07)); } else { smp(v, 'can', t, .11, .82, 3500); X.note(v, 'box', t + .15, X.tone(3, keyNow), .055); } },
    refill(v, t) { glugs(v, t, 2, .17); smp(v, 'latch', t + .75, .11, .9); smp(v, 'whoomp', t + .85, .1, 1.5, 1600); X.note(v, 'ting', t + .95, X.tone(2, keyNow), .06); },
    rested(v, t) { smp(v, 'breath', t, .11, .78); [57, 62, 66].forEach((m, i) => X.note(v, 'reed', t + .2 + i * .25, m + keyNow, .035, { dur: 1.2, a: .4, rel: 1.3, lp: 1400 })); },
    upgrade(v, t) { smp(v, 'hammer', t, .1, 1.2); [0, 2, 3, 4, 5].forEach((n, i) => X.note(v, 'box', t + .12 + i * .12, X.tone(n, keyNow), .09)); X.note(v, 'reed', t + .2, 62 + keyNow, .04, { dur: 1, a: .3, rel: 1.2, lp: 1500 }); },
    helped(v, t, ev) { smp(v, female(ev.role) ? 'aww' : 'hello', t, .17, R(.96, 1.04)); [1, 3, 4].forEach((n, i) => X.note(v, 'box', t + .5 + i * .16, X.tone(n, keyNow), .07)); X.note(v, 'reed', t + .4, 62 + keyNow, .035, { dur: 1.2, a: .4, rel: 1.4, lp: 1400 }); },
    // --- light
    ignite(v, t, ev, sim) {
      const k = ev.kind, by = sim?.level?.byId, lamp = by?.get?.(ev.id), b = sim?.level?.bands?.[lamp?.band]?.lamps; let n = 0; if (b && b.includes(lamp.thing)) { for (const i of b) if (by.get(i)?.done) n++; n = Math.max(0, n - 1); } else n = lampN++ % 5; let at = t + .17;
      if (k === 'arc') { smp(v, 'snap', t, .26, R(.92, 1.08), 6000); smp(v, 'snap', t + R(.12, .2), .16, R(.8, .95), 5000); const lp = filt(v, 'lowpass', 900, .6, v.out); tone(v, 'sawtooth', t + .05, 1.5, 100, .05, .05, { to: lp, hold: .5 }); tone(v, 'sawtooth', t + .05, 1.5, 200.6, .03, .05, { to: lp, hold: .5 }); }
      else if (k === 'beacon') { duck(.6, 1.6); smp(v, 'whoomp', t, .48, .55); smp(v, 'whoomp', t + .12, .26, .8); nz(v, 'brown', t, 2.6, 'bandpass', [110, 220, 150], .6, .3, .3, { hold: .6 }); X.note(v, 'hourBell', t + .2, 38 + keyNow, .3); grave(v, t + .1, 38 + keyNow, 4, .1); at = t + .5; n = Math.max(n, 3); }
      else if (k === 'oil') { smp(v, 'match', t, .12, 1.1, 5000); smp(v, 'whoomp', t + .1, .17, R(1.35, 1.5), 1800); smp(v, 'clink', t + .3, .035, 1.2); }
      else { const big = k === 'fire' || k === 'clock' || k === 'industrial'; if (k !== 'clock') smp(v, 'flint', t, .05, 1, 5000); smp(v, 'whoomp', t + .02, big ? .42 : .34, big ? R(.72, .82) : k === 'garden' ? R(1.12, 1.22) : R(.95, 1.07)); nz(v, 'pink', t + .15, 1.5, 'bandpass', 3000, .8, .016, .2, { hold: .5 }); if (k === 'fire') for (let i = 0; i < 6; i++) smp(v, 'tick', t + .2 + i * R(.06, .16), .03, R(1.5, 2.2)); }
      for (let i = 0; i < n; i++) { ting(v, at, i, .05); at += .085; } ting(v, at, n, .17); ting(v, at + .02, n + 3, .035); X.note(v, 'reed', at, X.tone(n, keyNow) - 12, .035, { dur: 1.3, a: .25, rel: 1.6, lp: 1300 });
    },
    // --- work
    machine(v, t, ev) { const f = START[ev.sub]; if (f) f(v, t); else if (ev.kind === 'pipe') { smp(v, 'spanner', t, .2, .85); smp(v, 'clunk', t + .08, .22, .85); nz(v, 'pink', t + .2, 1.3, 'bandpass', ev.net === 'water' ? [260, 620, 480] : [700, 1500, 1100], .8, .07, .3, { hold: .3 }); if (ev.net === 'water') glugs(v, t + .3, 2, .12); } else if (ev.kind === 'valve') { smp(v, 'squeal', t, .09, .85, 2600); smp(v, 'clunk', t + .1, .16, .9); nz(v, ev.net === 'water' ? 'brown' : 'pink', t + .15, 1.8, 'bandpass', ev.net === 'gas' ? [900, 2100, 1600] : [240, 600, 420], .8, ev.net === 'water' ? .25 : .06, .5, { hold: .4 }); } else START.lever(v, t); if (!FINAL.has(ev.sub)) { ting(v, t + .5, 1, .055); ting(v, t + .66, 2, .055); } },
    running(v, t) { ting(v, t, 2, .045); ting(v, t + .16, 4, .045); X.note(v, 'reed', t, 62 + keyNow, .025, { dur: .8, a: .3, rel: 1.1, lp: 1300 }); },
    swivel(v, t) { smp(v, 'creakI', t, .08, 1.1, 3000); smp(v, 'ratchet', t + .1, .08, .9); smp(v, 'ratchet', t + .4, .08, .95); nz(v, 'pink', t, .8, 'bandpass', [400, 1100, 600], .8, .05, .3); smp(v, 'clunk', t + .75, .14, 1.1); },
    bridge(v, t) { smp(v, 'chain', t, .15, .72, 3200); smp(v, 'chain', t + .75, .14, .7, 3200); smp(v, 'creakW', t + .1, .16, .55); smp(v, 'creakW', t + .8, .14, .6); beats(t, t + 1.6, .13, .13, s => smp(v, 'ratchet', s, .06, .7)); },
    bridgeDown(v, t) { duck(.8, .3); smp(v, 'bale', t, .42, .8); smp(v, 'sWood', t, .4, .6); smp(v, 'clunk', t + .05, .22, .55); smp(v, 'chain', t + .05, .05, .9, 2600); },
    gate(v, t, ev) { const g = ev.exit ? 1.25 : 1; smp(v, 'latch', t, .16 * g, .6); smp(v, 'creakI', t + .1, .13 * g, ev.exit ? .74 : .88, 3600); smp(v, 'chain', t + .15, .06 * g, .7, 2600); smp(v, 'clunk', t + 1.45, .24 * g, .5); if (ev.exit) [0, 2, 4].forEach((n, i) => ting(v, t + .6 + i * .2, n, .06)); },
    window(v, t) { smp(v, 'latch', t, .045, 1.1, 2500); X.note(v, 'box', t + .05, X.tone(3 + rng.int(0, 2), keyNow), .02); },
    door(v, t) { smp(v, 'latch', t, .09, .85); smp(v, 'creakW', t + .1, .06, R(.9, 1.15)); },
    creak(v, t) { smp(v, 'creakW', t, .17, .85); smp(v, 'creakW', t + .5, .11, .95); }, plank(v, t) { smp(v, 'crack', t, .32, R(.92, 1.06)); smp(v, 'creakW', t + .1, .14, .8); smp(v, 'sWood', t + .35, .06, .7, 900); },
    steam(v, t) { steam(v, t, R(1.3, 1.6), R(.1, .135), R(.9, 1.1)); smp(v, 'clunk', t, .09, 1.1); }, steamWarn(v, t) { nz(v, 'pink', t, .95, 'bandpass', [1300, 2300], 1.6, .035, .7); for (let i = 0; i < 6; i++) smp(v, 'tick', t + .1 + i * .13, .05 + i * .008, 1.15); },
    slam(v, t) { smp(v, 'bale', t, .26, .72); smp(v, 'hammer', t, .05, .5, 1800); smp(v, 'clunk', t + .02, .16, .55); },
    // --- the big moments
    finale(v, t, ev, sim) { duck(.5, 6); X.home(); v.out.gain.value *= LOUD[ev.kind] ?? 1; FINALE[ev.kind]?.(v, t, ev, sim); },
    finaleStep(v, t, ev) { if (ev.kind === 'observatory') return; const n = clamp(num(ev.n, 1), 1, 3); for (let i = 0; i <= n; i++) ting(v, t + i * .12, i + n - 1, .05 + .012 * n); X.note(v, 'strings', t, [50, 57, 62][n - 1] + keyNow - (n > 1 ? 12 : 0), .07, { dur: 1.6, a: .5, rel: 1.6, lp: 900 }); X.note(v, 'reed', t, [62, 66, 69][n - 1] + keyNow, .035, { dur: 1.6, a: .5, rel: 1.5, lp: 1500 }); if (n === 2 && ev.kind === 'market') tune('barrel', t + .4, .13, 2600, pow(2, (keyNow - 5) / 12), .35, .3); },
    /** a full, quiet cadence, and people who come out to look */
    finaleDone(v, t, ev, sim) { if (ev.kind === 'observatory' || sim?.phase === 'won') return; X.home(); const k = keyNow; [[0, 43, [62, 67, 71]], [1.3, 45, [61, 64, 69]], [2.6, 38, [62, 66, 69]]].forEach(([d, b, c], i) => { X.note(v, 'strings', t + d, b + k, .11, { dur: i === 2 ? 2.6 : 1.2, a: .35, rel: i === 2 ? 2.6 : .7, lp: 1000 }); c.forEach((m, j) => { X.note(v, 'reed', t + d, m + k, .032, { dur: i === 2 ? 2.4 : 1.2, a: .25, rel: i === 2 ? 2.4 : .6, lp: 1700 }); X.note(v, 'box', t + d + j * .14, m + 12 + k, .04); }); }); X.note(v, 'chime', t + 2.6, 62 + k, .07); X.note(v, 'ting', t + 3.1, 78 + k, .06); X.note(v, 'ting', t + 3.35, 81 + k, .05); for (let i = 0; i < 3; i++) smp(v, chance(.5) ? 'aww' : 'hello', t + .3 + i * R(.3, .6), .035, R(.92, 1.08), 1600); },
    // --- life
    emerge(v, t, ev) { smp(v, chance(.5) ? 'mumble' : female(ev.role) ? 'aww' : 'hello', t + .4, .05, R(.95, 1.06), 2400); }, greet(v, t, ev) { smp(v, female(ev.role) ? 'aww' : 'hello', t, .13, R(.95, 1.05)); },
    labour(v, t, ev) { const a = ev.act; if (a === 'lift') { smp(v, chance(.5) ? 'hup' : 'grunt', t + .5, .09, R(.92, 1.06)); smp(v, 'creakW', t + .65, .035, 1.1); } else if (a === 'drop') smp(v, 'grunt', t + .5, .07, R(.9, 1.05)); else if (a === 'roll') smp(v, 'clunk', t, .1, .8); else if (a === 'pack') smp(v, 'clunk', t + .3, .09); else if (a === 'smoke') smp(v, 'match', t + .4, .035, 1.1, 4000); else if (a === 'talk' || a === 'point') smp(v, 'mumble', t, .08, R(.94, 1.06), 3000); },
    thud(v, t) { smp(v, 'bale', t, .15, R(1.05, 1.25)); smp(v, 'clunk', t + .01, .06, .8); }, meow(v, t) { smp(v, chance(.5) ? 'ask' : chance(.5) ? 'happy' : 'plead', t, .13, R(.95, 1.05), 5000); }, flutter(v, t) { smp(v, 'flap', t, .11, R(.9, 1.15)); if (chance(.5)) smp(v, 'flap', t + .1, .07, R(.9, 1.15)); },
    rustle(v, t, ev, sim) { const k = ev.kind, g = clamp(.6 + num(sim?.man?.speed, 3) * .1, .6, 1.15); if (k === 'can') smp(v, 'can', t, .14 * g, R(.92, 1.1), 5200); else if (k === 'bottle') smp(v, 'bottle', t, .1 * g, R(.94, 1.08), 5200); else if (k === 'leaves') smp(v, 'leaves', t, .1 * g, R(.9, 1.1), 7000); else if (k === 'apple') { smp(v, 'knock', t, .15 * g, .7, 1800); smp(v, 'sCobble', t + .16, .1 * g, 1.5, 1700); } else smp(v, 'paper', t, .1 * g, R(.9, 1.1), 6500); },
    whoa(v, t) { smp(v, 'whoa', t, .2, R(.95, 1.05)); smp(v, 'jingle', t + .12, .09); smp(v, 'snort', t + .55, .1, R(.9, 1.05)); for (let i = 0; i < 3; i++) smp(v, 'hoof', t + .1 + i * R(.11, .16), .1, R(.85, 1)); },
    // --- the hollow dark: near, dry and quiet
    whisper(v, t) { smp(v, 'whisper', t, .1, R(.78, .92), 3600); smp(v, 'whisper', t + R(.2, .5), .06, R(.66, .78), 2600); },
    warn(v, t) { duck(.7, .7); for (const [f, g] of [[104, .09], [110.6, .08], [156, .045], [208, .025]]) tone(v, f > 150 ? 'sine' : 'triangle', t, 1.05, [f, f * 1.12, f * 1.5, f * 2.1], g, .75); nz(v, 'pink', t, 1, 'bandpass', [320, 700, 1700], 1.1, .11, .85); smp(v, 'whisper', t, .1, 1.1, 3500); },
    lunge(v, t) { nz(v, 'pink', t, .6, 'bandpass', [1500, 620, 260], .8, .24, .05); smp(v, 'groan', t, .2, 2, 1500); cloth(v, t + .05, .14, .7); tone(v, 'sine', t, .5, [120, 48], .16, .02); },
    recoil(v, t) { nz(v, 'pink', t, .75, 'bandpass', [2700, 1500, 700], .8, .075, .04); smp(v, 'whisper', t, .08, 1.25, 3800); },
    skitter(v, t, ev) { for (let i = 0; i < clamp(num(ev.n, 3), 2, 5); i++) smp(v, 'dryClick', t + i * R(.16, .3), .16 * R(.6, 1), R(.8, 1.12), 4200); },
    rush(v, t) { for (let i = 0; i < 4; i++) smp(v, 'scuttle', t + i * .24, .13 + i * .02, R(.88, 1.1), 4200); nz(v, 'pink', t, 1, 'bandpass', [500, 1200], .9, .05, .7); },
    scatter(v, t) { for (let i = 0; i < 4; i++) smp(v, 'scuttle', t + i * .16, .12 * (1 - i * .22), R(1, 1.25), 3800 - i * 600); nz(v, 'pink', t, .5, 'bandpass', [2100, 800], .9, .045, .03); },
    withdraw(v, t) { nz(v, 'pink', t, 1.7, 'bandpass', [1100, 700, 300], .9, .07, .3); smp(v, 'whisper', t, .05, .7, 1500); X.note(v, 'ting', t + .7, 74 + keyNow, .03); },
    hollowGo(v, t) { duck(.7, 1.6); smp(v, 'groan', t, .26, .85); nz(v, 'pink', t + .1, 2.7, 'bandpass', [170, 420, 1500], .8, .13, 2); nz(v, 'brown', t, 2.6, 'lowpass', [90, 160, 60], .6, .3, .5, { hold: .8 }); [0, 1, 2, 3].forEach((n, i) => ting(v, t + 1.7 + i * .24, n, .055)); X.note(v, 'reed', t + 1.8, 50 + keyNow, .05, { dur: 1.2, a: .8, rel: 1.6, lp: 1000 }); },
    hollowBack(v, t) { smp(v, 'groan', t, .24, .75); nz(v, 'pink', t, 2, 'bandpass', [1100, 380, 160], .8, .11, .4); }, groan(v, t) { smp(v, 'groan', t, .3, R(.85, 1)); smp(v, 'groan', t + .5, .13, .6); },
  };
  const FINAL = new Set(['engine', 'clockwork', 'switchboard', 'pump', 'apparatus']); // they set off a finale in the same instant: no notes of their own

  // ---------------------------------------------------------------- ambience: every district has a cold bed and a warm bed; the life near the man fades between them
  function makeBed(kind, theme, sec) {
    const T = THEMES[theme], now = ctx.currentTime, v = { nodes: [], src: [], end: Infinity, out: null, spots: [], kind }; v.out = add(v, ctx.createGain()); v.out.gain.setValueAtTime(0, now); v.out.gain.linearRampToValueAtTime(1, now + sec); v.out.connect(M[kind]);
    if (kind === 'cold') {
      // a low, empty chord of the ground itself, and wind that finds every gap
      const k = pow(2, KEY[theme] / 12), lp = filt(v, 'lowpass', 260, .7, v.out); LFO(v, .037, 90, lp.frequency); for (const [f, g] of [[36.7, .009], [55.1, .01], [73.7, .012], [110.3, .009], [174.8, .005]]) O(v, 'triangle', f * k * R(.997, 1.003), g, lp);
      const a = N(v, 'brown', 'bandpass', 170, .6, .04); LFO(v, .047, .018, a.e); const b = N(v, 'pink', 'bandpass', 480, 1.1, .03, .9); LFO(v, .071, .018, b.e); LFO(v, .053, 170, b.f); const c = N(v, 'pink', 'bandpass', 1250, 2.6, .007, .8); LFO(v, .061, .005, c.e); LFO(v, .043, 380, c.f);
      if (theme === 'docks') { const w = N(v, 'pink', 'bandpass', 420, .8, .04); LFO(v, .17, .026, w.e); LFO(v, .11, 130, w.f); N(v, 'bubbles', 'lowpass', 950, .5, .022, .7); }
      if (theme === 'foundry') { const w = N(v, 'brown', 'bandpass', 78, 1.2, .045); LFO(v, .09, .022, w.e); const m = N(v, 'pink', 'bandpass', 300, 9, .03); LFO(v, .031, .024, m.e); LFO(v, .023, 40, m.f); }
      if (theme === 'railway') { const w = filt(v, 'bandpass', 590, 6, v.out), e = O(v, 'sawtooth', 98, .012, w); LFO(v, .067, .009, e); const x = O(v, 'sawtooth', 147.4, .008, w); LFO(v, .049, .007, x); }
      if (theme === 'gardens') { const w = N(v, 'pink', 'bandpass', 2300, .7, .009); LFO(v, .083, .006, w.e); LFO(v, .29, .003, w.e); }
      if (theme === 'observatory') { const w = N(v, 'pink', 'bandpass', 720, 4, .035, .9); LFO(v, .057, .028, w.e); LFO(v, .041, 210, w.f); }
      if (theme === 'market') { const w = N(v, 'pink', 'bandpass', 340, 3, .03); LFO(v, .069, .022, w.e); LFO(v, .037, 80, w.f); }
    } else {
      // people: the same murmur in several layers, more of it where more of them live
      const n = T.crowd, a = N(v, 'babble', 'lowpass', theme === 'market' ? 1350 : 820, .5, .075 * n, .97); LFO(v, .05, .024 * n, a.e); const b = N(v, 'babble', 'bandpass', 900, .7, .06 * n, 1.04, 1); LFO(v, .037, .028 * n, b.e); if (n > .7) N(v, 'babble', 'bandpass', 1000, .6, .045 * n, .87, 1);
      if (n > .7) { const s = N(v, 'babble', 'bandpass', 700, .5, 0); s.e.value = 0; const w = gainN(v, .035, M.send), q = B.babble[0], o = add(v, ctx.createBufferSource()); v.src.push(o); o.buffer = q; o.loop = true; o.playbackRate.value = .93; o.connect(w); o.start(now, rng.next() * q.duration); }
      const c = N(v, 'brown', 'bandpass', 180, .5, .025); LFO(v, .043, .008, c.e);
      if (theme === 'docks') { const w = N(v, 'pink', 'bandpass', 520, .7, .032); LFO(v, .19, .018, w.e); N(v, 'bubbles', 'lowpass', 1300, .5, .02, .85); }
      if (theme === 'foundry') { const w = N(v, 'brown', 'bandpass', 110, .8, .07); LFO(v, .82, .04, w.e); const x = N(v, 'pink', 'bandpass', 1000, .8, .014); LFO(v, 1.64, .009, x.e); }
      if (theme === 'gardens') { const w = N(v, 'pink', 'bandpass', 2500, .7, .008); LFO(v, .083, .005, w.e); N(v, 'bubbles', 'lowpass', 1700, .5, .018, 1.05); }
      if (theme === 'railway') { const w = N(v, 'pink', 'bandpass', 1500, .6, .01); LFO(v, .13, .007, w.e); }
      if (theme === 'observatory') { const w = N(v, 'pink', 'bandpass', 760, .6, .022); LFO(v, .06, .01, w.e); const l = filt(v, 'lowpass', 260, .5, v.out); O(v, 'triangle', 73.4, .02, l); O(v, 'triangle', 110.1, .014, l); }
    }
    for (const [name, a, b] of T[kind]) v.spots.push({ name, a, b, next: now + (TUNES.has(name) || name === 'clock' ? R(20, 50) : R(a * .4, b * .8)) }); return v;
  }
  const TUNES = new Set(['fiddle', 'barrel']);
  /** fades a bed out and hands it to the sweeper */
  function retire(v, sec) { if (!v) return; const now = ctx.currentTime, g = v.out.gain, x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); g.linearRampToValueAtTime(0, now + sec); v.end = now + sec + .05; for (const s of v.src) s.stop(v.end); dying.push(v); }
  /** steals a voice that may still be on the list */
  function cut(v, now, sec) { const i = voices.indexOf(v); if (i < 0) return; voices.splice(i, 1); steal(v, now, sec); }
  let tuneV = null, bus = null;
  const spot = (g, pan, wet, lp = 0) => voice(bus, 0, g, R(-pan, pan), wet, lp);
  /** a tune on the wind: fades in, its level and brightness wander */
  function tune(name, t, g, lpf, rate = 1, wet = .5, a0 = 2.5) {
    if (tuneV && voices.includes(tuneV)) return; const v = tuneV = voice(M.warm, 1, g, R(.3, .6) * (chance(.5) ? 1 : -1), wet); if (!v) return; const w = gainN(v, 0, v.out), f = filt(v, 'lowpass', lpf, .4, w), d = B[name][0].duration / rate, a = w.gain; a.setValueAtTime(0, t); a.linearRampToValueAtTime(.8, t + a0); a.setValueAtTime(.8, t + d - 3); a.linearRampToValueAtTime(.5, t + d);
    lfo(v, 'sine', .17, .15, a, t, d); lfo(v, 'sine', .11, lpf * .3, f.frequency, t, d); smp(v, name, t, 1, rate, 0, f);
  }
  const SPOT = {
    __proto__: null,
    // the dark
    lap(t) { const v = spot(R(.4, 1), .8, .15); if (!v) return; const d = R(.7, 1.5); nz(v, 'pink', t, d, 'bandpass', [300, R(600, 900), 340], 1, .1, d * .35); for (let i = 0; i < 4; i++) { const f = R(190, 480); tone(v, 'sine', t + d * R(.3, .8), R(.06, .13), [f, f * R(1.4, 2)], R(.008, .022), .03); } },
    drip(t) { const v = spot(R(.4, 1), .8, 1); if (!v) return; const n = rng.int(1, 3); for (let i = 0; i < n; i++) smp(v, 'drip', t + i * R(.5, 1.1), .05 * R(.5, 1), R(.8, 1.1), 3200); },
    gust(t) { const v = spot(R(.45, 1), .6, .15); if (!v) return; const d = R(3, 5.5), f = R(.85, 1.15); nz(v, 'pink', t, d, 'bandpass', [380 * f, 820 * f, 430 * f], 1.4, .1, d * .42); nz(v, 'pink', t + .2, d, 'bandpass', [1100 * f, 1900 * f, 1200 * f], 3, .02, d * .45); if (chance(.35)) smp(v, 'paper', t + d * .4, .018, .7, 1500); },
    farMetal(t) { const v = spot(R(.4, 1), .8, 1.3, 1100); if (!v) return; if (chance(.5)) { smp(v, 'clunk', t, .12, R(.42, .6)); if (chance(.5)) smp(v, 'hammer', t + R(.3, 1.2), .03, R(.35, .5)); } else { smp(v, 'creakI', t, .05, R(.4, .55)); smp(v, 'creakI', t + 1.1, .03, R(.42, .52)); } },
    rigging(t) { const v = spot(R(.4, 1), .8, .4, 2200); if (v) { smp(v, 'creakW', t, .08, R(.55, .75)); if (chance(.6)) smp(v, 'creakW', t + R(.9, 1.6), .04, R(.6, .8)); if (chance(.35)) smp(v, 'knock', t + R(.5, 1.5), .03, .6); } },
    farCreak(t) { const v = spot(R(.4, 1), .8, .9, 1500); if (v) { smp(v, 'creakW', t, .06, R(.5, .7)); if (chance(.4)) smp(v, 'latch', t + R(.8, 1.6), .03, .6); } },
    canvas(t) { const v = spot(R(.4, 1), .8, .35, 1900); if (!v) return; let at = t; for (let i = rng.int(1, 3); i > 0; i--) { smp(v, 'cloth', at, R(.03, .07), R(.55, .8)); at += R(.25, .8); } },
    leaves(t) { const v = spot(R(.4, 1), .8, .2, 4000); if (!v) return; const d = R(1.4, 2.6); nz(v, 'pink', t, d, 'bandpass', [1700, 2700, 1900], .8, .022, d * .4); smp(v, 'leaves', t + d * .3, .028, R(.6, .8)); },
    owl(t) { const v = spot(R(.4, 1), .8, 1, 1500); if (v) smp(v, 'owl', t, .045, R(.9, 1.02)); },
    wires(t) { const v = spot(R(.4, 1), .7, .6); if (!v) return; const d = R(3, 5), f = R(270, 340); for (const [k, g] of [[1, .012], [1.505, .008], [2.02, .004]]) tone(v, 'triangle', t, d, [f * k, f * k * 1.03, f * k * .985], g, d * .4); },
    sigh(t) { const v = spot(R(.5, 1), .8, 1.2, 900); if (v) smp(v, 'whisper', t, .045, R(.45, .58)); },
    // the living city
    gull(t) { const v = spot(R(.4, 1), .8, .8, 2600); if (v) { smp(v, 'gull', t, .032, R(.85, 1.05)); if (chance(.4)) smp(v, 'gull', t + R(1.8, 3), .02, R(.8, 1)); } },
    shipBell(t) { const v = spot(R(.5, 1), .7, .9, 2200); if (!v) return; const n = rng.int(1, 3); for (let i = 0; i < n; i++) { smp(v, 'shipBell', t + i * 1.35, .05); smp(v, 'shipBell', t + i * 1.35 + .38, .042); } },
    horn(t) { const v = spot(R(.6, 1), .6, .8); if (v) horn(v, t, R(70, 84), 1.7, .045, 300); },
    steamFar(t) { const v = spot(R(.4, 1), .8, .4); if (!v) return; const d = R(.8, 2.2); nz(v, 'pink', t, d, 'bandpass', [2100, 1400], .6, .055, .12, { hold: d * .5 }); smp(v, 'latch', t, .03, .6, 1500); },
    farHammer(t) { const v = spot(R(.4, 1), .8, .9, 1900); if (!v) return; const n = rng.int(3, 8), g = R(.45, .62), p = R(.75, 1); for (let i = 0; i < n; i++) smp(v, 'hammer', t + i * g + R(0, .03), .075 * R(.7, 1), p); },
    clank(t) { const v = spot(R(.4, 1), .8, .8, 1500); if (v) { smp(v, 'clunk', t, .1, R(.6, .8)); smp(v, 'hammer', t + R(.02, .3), .03, R(.45, .6)); } },
    farWhistle(t) { const v = spot(R(.5, 1), .7, 1, 1700); if (!v) return; whistle(v, t, .7, .012, 1.1); if (chance(.5)) whistle(v, t + 1.25, 1.1, .012, 1.1); },
    stationBell(t) { const v = spot(R(.4, 1), .7, .9, 2600); if (v) for (let i = 0; i < 7; i++) X.note(v, 'chime', t + i * .3, 83, .016); },
    train(t) { const v = voice(bus, 1, R(.7, 1), chance(.5) ? .5 : -.5, .3, 900); if (v) smp(v, 'train', t, .15, R(.95, 1.05)); },
    kids(t) { const v = spot(R(.4, 1), .8, .9, 1700); if (v) { smp(v, 'kids', t, .042, R(.92, 1.05)); if (chance(.6)) smp(v, 'kids', t + R(1, 2.2), .032, R(.92, 1.08)); } },
    windowTalk(t) { const v = spot(R(.5, 1), .7, .5, 1100); if (v) smp(v, chance(.85) ? 'mumble' : 'aww', t, .05, R(.94, 1.06)); },
    vendor(t) { const v = spot(R(.45, 1), .8, .7, 2000); if (v) { smp(v, 'vendor', t, .055, R(.95, 1.05)); if (chance(.35)) smp(v, 'mumble', t + R(1.6, 2.6), .035); } },
    newsboy(t) { const v = spot(R(.45, 1), .8, 1.1, 1900); if (v) smp(v, 'newsboy', t, .05, R(.95, 1.05)); },
    shopBell(t) { const v = spot(R(.4, 1), .8, .5, 4200); if (v) { smp(v, 'shopBell', t, .042, R(.95, 1.06)); smp(v, 'clunk', t + .7, .025, .9); } },
    pigeon(t) { const v = spot(R(.4, 1), .7, .5, 1800); if (v) { smp(v, 'coo', t, .045, R(.93, 1.07)); if (chance(.3)) for (let i = 0; i < 4; i++) smp(v, 'flap', t + 1 + i * .11, .025, R(.9, 1.1)); } },
    bird(t) { const v = spot(R(.4, 1), .8, .5, 4500); if (!v) return; const p = R(.8, 1), n = rng.int(1, 3); for (let i = 0; i < n; i++) smp(v, 'bird', t + i * R(.9, 1.6), .026 * R(.6, 1), p * R(.97, 1.03)); },
    chimes(t) { const v = spot(R(.4, 1), .7, .7); if (v) for (let i = rng.int(2, 4); i > 0; i--) X.note(v, 'ting', t + R(0, 1.4), X.tone(rng.int(2, 5), keyNow), .02); },
    carriage(t) { const v = voice(bus, 1, R(.5, 1), R(-.6, .6), .6, 1500); if (!v) return; const d = 7, gap = R(.34, .4); for (let s = 0; s < d; s += gap) { const e = Math.sin(Math.PI * (s + .1) / (d + .3)); smp(v, 'hoof', t + s, .09 * e * R(.8, 1), R(.86, .92)); smp(v, 'hoof', t + s + .022, .06 * e, 1); } nz(v, 'pink', t, d, 'bandpass', 420, .7, .035, d * .4, { hold: d * .2 }); },
    clock(t) { const v = spot(.9, .5, .9, 1500); if (!v) return; const n = rng.int(2, 4); for (let i = 0; i < n; i++) X.note(v, 'hourBell', t + i * 2, 57, .05); },
    fiddle(t) { tune('fiddle', t, .06, 1500, pow(2, .25)); }, barrel(t) { tune('barrel', t, .055, 1500); },
  };

  // ---------------------------------------------------------------- the living street (state driven, 20 Hz)
  const seen = new WeakMap(), mind = o => { let m = seen.get(o); if (!m) seen.set(o, m = { next: ctx.currentTime + R(.1, 1.2), n: null }); return m; };
  /** true when something walked past the next multiple of `len` */
  const tread = (o, len) => { const m = mind(o), n = Math.floor(num(o.gait) / len), r = m.n !== null && n !== m.n; m.n = n; return r; };
  const WORK = { // [min, max interval, reach, sound]
    __proto__: null,
    shovel: [1.5, 2.1, 12, (v, t) => smp(v, 'shovel', t, .11, R(.92, 1.08))], sweep: [.75, 1, 10, (v, t) => smp(v, 'broom', t, .07, R(.92, 1.1), 5500)], rake: [.8, 1.2, 10, (v, t) => { smp(v, 'broom', t, .05, .8, 4500); smp(v, 'leaves', t + .05, .05); }],
    sell: [5, 11, 14, (v, t) => smp(v, chance(.6) ? 'vendor' : 'mumble', t, .1, R(.95, 1.05))], talk: [3, 7, 11, (v, t) => smp(v, 'mumble', t, .085, R(.92, 1.08), 3200)], pack: [1, 2.6, 9, (v, t) => smp(v, chance(.6) ? 'clunk' : 'knock', t, .06, R(.9, 1.3))],
    play: [5, 11, 13, (v, t) => smp(v, 'kids', t, .09, R(.95, 1.05))], point: [5, 10, 11, (v, t) => smp(v, 'mumble', t, .09, .95)], roll: [.6, .9, 9, (v, t) => smp(v, 'grunt', t, .03, R(.9, 1.1))],
    huddle: [7, 15, 15, (v, t) => { smp(v, chance(.6) ? 'mumble' : 'aww', t, .06, R(.95, 1.08), 1500); if (chance(.3)) smp(v, 'breath', t + .9, .05); }], wave: [2.5, 5, 7, (v, t) => smp(v, chance(.6) ? 'hello' : 'aww', t, .1, R(.96, 1.06))],
  };
  let walkers = [], barrel = null, cooNext = 0, scutNext = 0;
  function street(now, sim) {
    const c = sim.man, t = now + .01, dist = q => hyp(q.x - c.x, q.z - c.z);
    if (ctlN % 4 === 0) {
      walkers = []; barrel = null; let bd = 10; for (const p of sim.people || []) {
        if (!p || !(p.show > .5)) continue; const d = dist(p); if (!(d < 16)) continue; if (p.load === 'barrel' && (p.act === 'roll' || p.v > .3) && d < bd) { barrel = p; bd = d; }
        const w = p.state === 'act' || p.state === 'stranded' ? WORK[p.act] : null; if (w && d < w[2]) { const m = mind(p); if (now > m.next) { m.next = now + R(w[0], w[1]); const v = at3(p.x, p.z, sim, 1, 1, .16); if (v) w[3](v, t); } } if (d < 8 && p.v > .3) walkers.push([d, p]);
      }
      walkers.sort((a, b) => a[0] - b[0]); walkers.length = Math.min(3, walkers.length);
    }
    for (const [, p] of walkers) if (tread(p, .78)) { const v = at3(p.x, p.z, sim, 0, 1, .1, 1.5, 4.5); if (v) smp(v, 'sStone', t, .06 * R(.7, 1), p.role === 'child' ? 1.25 : female(p.role) ? 1.1 : .92, 2000); }
    if (barrel) { const [pan, att] = place(barrel.x, barrel.z, sim, 0, 2, 5); loop('barrel', .12 * att * clamp(num(barrel.v) + .35, 0, 1), .15, pan, l => N(l, 'roll', 'lowpass', 1500, .5, 1)); }
    if (now > cooNext) { cooNext = now + R(.6, 1); for (const q of sim.pigeons || []) if (q && q.state === 'peck' && dist(q) < 10 && chance(.4)) { cooNext = now + R(4, 10); const v = at3(q.x, q.z, sim, 1, 1, .15); if (v) smp(v, 'coo', t, .055, R(.93, 1.07)); break; } }
    // the dark moves
    if (now > scutNext) { scutNext = now + .46; let b = null, rush = false, bd = 15; for (const p of sim.skitters || []) if (p && (p.state === 'rush' || p.state === 'gather')) for (const q of p.list || []) if (q && q.alpha > .2) { const d = dist(q); if (d < bd) { bd = d; b = q; rush = p.state === 'rush'; } } if (b) { const v = at3(b.x, b.z, sim, 2, 1, .25); if (v) { if (rush) smp(v, 'scuttle', t, .13, R(.9, 1.12), 4000); else if (chance(.5)) smp(v, 'dryClick', t, .08, R(.8, 1.05), 3200); } } }
  }

  /** the nearest three vehicles: wheels in a loop, hooves in step with the distance rolled, harness */
  function traffic(now, sim) {
    const c = sim.man, best = []; for (const q of sim.vehicles || []) if (q) { const d = hyp(q.x - c.x, q.z - c.z); if (d < 26) best.push([d, q]); } best.sort((a, b) => a[0] - b[0]); best.length = Math.min(3, best.length);
    for (const [, q] of best) {
      const f = num(q.len, 5) / 2 - num(q.horse, 2.5) / 2, hx = q.x + Math.sin(num(q.rot)) * f, hz = q.z + Math.cos(num(q.rot)) * f, [pan, a1, , l1] = place(q.x, q.z, sim, 0, 3.5, 6), [p2, a2] = place(hx, hz, sim, 0, 3.5, 6), att = Math.max(a1, a2), v = Math.max(0, num(q.v)), k = VEH[q.kind] || .8, sp = clamp(v / 4, 0, 1.3);
      const l = loop(q, att, .1, (pan + p2) / 2, l => { l.lp = filt(l, 'lowpass', 6000, .4, l.out); l.w = gainN(l, 0, l.lp); const s = add(l, ctx.createBufferSource()); l.src.push(s); s.buffer = B.stones[0]; s.loop = true; s.connect(filt(l, 'lowpass', 2600, .5, l.w)); s.start(now, R(0, 3)); l.rate = s.playbackRate; const r = N(l, 'brown', 'bandpass', 82, .7, 0, 1.2); l.rumble = r.e; l.n = null; l.snort = now + R(3, 14); }); if (!l) continue;
      glide(l.lp.frequency, l1 || 7000, .15); glide(l.w.gain, v < .1 ? 0 : .1 * k * sp, .12); glide(l.rumble, v < .1 ? 0 : .13 * k * sp, .12); glide(l.rate, .62 + sp * .4, .2); if (att < .06) continue;
      const trot = v > 2.3, len = trot ? 1.55 : .5, x = num(q.dist) / len, n = Math.ceil(x), wait = v > .15 ? (n - x) * len / v : 9; if (l.n === null) l.n = n - 1;
      if (wait < .056 && n !== l.n) { l.n = n; const t = now + .004 + wait, o = voice(M.sfx, 2, att, p2, .2, l1 || 0); if (o) { const alt = n & 1, g = (trot ? .22 : .16) * (k > .8 ? 1.1 : .95), p = (k > .8 ? .82 : .92) * (alt ? 1 : 1.09); smp(o, 'hoof', t, g * R(.8, 1), p * R(.98, 1.03)); if (trot) smp(o, 'hoof', t + R(.014, .026), g * R(.5, .75), p * 1.12); if (chance(trot ? .3 : .14)) smp(o, 'jingle', t + .03, .035, R(.9, 1.1), 5500); } }
      if (now > l.snort) { l.snort = now + R(9, 24); if (att > .3) { const o = voice(M.sfx, 2, att, p2, .2); if (o) { smp(o, 'snort', now + .01, .11, R(.88, 1.05)); smp(o, 'jingle', now + .2, .04); } } }
    }
  }

  /** what a machine sounds like while it runs: [level, build] */
  const src = (l, name, rate, lp, g = 1) => { const n = N(l, name, 'lowpass', lp, .4, g, rate); (l.rates ||= []).push([n.r, rate]); };
  const MACH = {
    __proto__: null,
    engine: [.2, l => src(l, 'lEngine', 1, 2600)], boiler: [.15, l => { src(l, 'lBoiler', 1, 1500); N(l, 'pink', 'bandpass', 2300, .8, .05); }], pump: [.17, l => src(l, 'lPump', 1, 2200)], clockwork: [.16, l => src(l, 'lClock', 1, 3200)], dynamo: [.07, l => src(l, 'lDynamo', 1, 900)],
    switchboard: [.05, l => src(l, 'lBuzz', 1, 1100)], orrery: [.12, l => src(l, 'lOrrery', 1, 3000)], telescope: [.06, l => src(l, 'lDynamo', .7, 420)], heliostat: [.05, l => { src(l, 'lDynamo', .84, 520); src(l, 'lClock', 1.4, 2600, .4); }], apparatus: [.1, l => { src(l, 'lOrrery', .8, 2600); src(l, 'lDynamo', .75, 700, .6); }],
  };
  let mach = [];
  /** lamps, fires, water: one loop each at the weighted centre of what is near */
  const near = { gas: [0, 0], fire: [0, 0], arc: [0, 0], water: [0, 0] };
  function sources(sim) {
    const L = sim.level, c = sim.man, acc = (o, x, z, reach, r) => { const [pan, att, d] = place(x, z, sim, 0, .5, r); if (d > reach) return; o[0] += att; o[1] += att * pan; }; for (const k in near) near[k][0] = near[k][1] = 0;
    for (const l of L?.lamps || []) { if (!l || !(l.on > .4)) continue; const k = l.kind; if (k === 'gas' || k === 'garden' || k === 'industrial' || k === 'swivel') acc(near.gas, l.x, l.z, 6, 1.8); else if (k === 'fire' || k === 'stove') acc(near.fire, l.x, l.z, 11, 2.6); else if (k === 'beacon') acc(near.fire, l.x, l.z, 16, 4); else if (k === 'oil') acc(near.fire, l.x, l.z, 3, .8); else if (k === 'arc') acc(near.arc, l.x, l.z, 10, 2.4); }
    const b = L?.bands?.find(b => b?.kind === 'pond'); if (b) acc(near.water, clamp(c.x, b.x0, b.x1), clamp(c.z, b.z0, b.z1), 9, 2.5);
    for (const k in near) { const o = near[k]; o[1] = o[0] ? o[1] / o[0] : 0; o[0] = Math.min(1.2, o[0]); }
    mach = []; for (const t of L?.things || []) if (t && MACH[t.sub] && t.run > .02) { const d = hyp(t.x - c.x, t.z - c.z); if (d < 22) mach.push([d, t]); } mach.sort((a, b) => a[0] - b[0]); mach.length = Math.min(3, mach.length);
  }

  /** the lantern, the lamps, the machines, the things that breathe in the dark */
  let heart = 0;
  function loops(now, sim) {
    const m = sim.man, L = sim.level, fl = clamp(num(m.flame), 0, 1), up = clamp(num(m.raise), 0, 1);
    loop('lantern', fl * (.5 + .6 * up), .15, .05, l => { N(l, 'crackle', 'lowpass', 3600, .5, .075, 1.2); N(l, 'brown', 'bandpass', 230, .5, .04, 1.4); l.h = N(l, 'pink', 'bandpass', 3000, .9, .004).e; }); const lt = pool.get('lantern'); if (lt) glide(lt.h, .003 + .022 * up, .12);
    loop('gas', near.gas[0], .25, near.gas[1], l => N(l, 'pink', 'bandpass', 3300, .9, .026)); loop('fire', near.fire[0], .25, near.fire[1], l => { N(l, 'crackle', 'lowpass', 4300, .5, .15); N(l, 'brown', 'bandpass', 190, .5, .1, 1.3); });
    loop('arc', near.arc[0], .25, near.arc[1], l => N(l, 'lBuzz', 'lowpass', 1400, .5, .05)); loop('pond', near.water[0], .3, near.water[1], l => { N(l, 'bubbles', 'lowpass', 1500, .5, .045, .85); N(l, 'pink', 'bandpass', 560, .7, .03); });
    for (const [, t] of mach) { const [g, build] = MACH[t.sub], [pan, att] = place(t.x, t.z, sim, 0, 2.5, 4.5), run = clamp(num(t.run), 0, 1), l = loop(t, g * att * run, .2, pan, build); if (l) for (const [p, r] of l.rates) glide(p, r * (.45 + .55 * run), .2); }
    const F = L.finale; if (F?.kind === 'gardens' && F.k > .3 && Number.isFinite(F.x)) { const [pan, att] = place(F.x, F.z, sim, 0, 3, 5); loop('fountain', att * clamp((F.k - .3) * 2, 0, 1), .4, pan, l => { N(l, 'bubbles', 'lowpass', 2600, .5, .1, 1.15); N(l, 'pink', 'bandpass', 1150, .5, .085); N(l, 'white', 'bandpass', 3000, .6, .008); }); }
    // the hollows hum, watchers breathe
    let h = 0, hp = 0; for (const q of L.hollows || []) if (q && q.k > .1) { const [pan, att] = place(q.x, q.z, sim, 0, 1.5, 4), g = att * q.k; if (g > h) { h = g; hp = pan; } }
    loop('hollow', h, .4, hp, l => { const e = gainN(l, .5, l.out); LFO(l, .19, .22, e.gain); for (const [f, g] of [[51.9, .05], [54.6, .04], [77.8, .04], [109.6, .035], [164.9, .014]]) O(l, 'triangle', f, g, filt(l, 'lowpass', 300, .6, e)); N(l, 'pink', 'bandpass', 260, 2.2, .09, .7); });
    let w = 0, wp = 0; for (const q of sim.watchers || []) if (q && q.alpha > .2 && q.state !== 'gone') { const [pan, att] = place(q.x, q.z, sim, 0, 1, 3), g = att * q.alpha * (.5 + .5 * clamp(num(q.bold), 0, 1)); if (g > w) { w = g; wp = pan; } }
    loop('dread', w, .35, wp, l => { const n = N(l, 'pink', 'bandpass', 520, 3.5, .07, .8); LFO(l, .37, .04, n.e); LFO(l, .37, 150, n.f); N(l, 'pink', 'bandpass', 1500, 4, .016, .7); });
    loop('tension', sim.phase === 'play' ? clamp((threat - .3) * 1.4, 0, 1) : 0, .6, 0, l => { const lp = filt(l, 'lowpass', 340, .6, l.out), k = pow(2, keyNow / 12); for (const [f, g] of [[73.4, .035], [77.9, .028], [110.4, .016]]) O(l, 'sawtooth', f * k, g, lp); LFO(l, .8, 90, lp.frequency); });
    const low = m.health < 30 && sim.phase === 'play'; if ((low || threat > .75) && now > heart) { const v = voice(M.sfx, 3, 1, 0, 0); heart = now + (low ? .95 : .8); if (v) { const g = low ? .11 : .07; tone(v, 'sine', now + .01, .15, [64, 44], g, .012); tone(v, 'sine', now + .2, .15, [58, 40], g * .75, .012); } }
  }

  // ---------------------------------------------------------------- continuous control (20 Hz)
  /** 0 = nobody has lived here for years, 1 = home */
  function lifeAt(sim, c) { if (sim.dawn > 0 && sim.phase !== 'play') { const l = clamp(sim.dawn * 1.6, 0, 1); if (l >= 1) return 1; } let s = 0, w = 0; for (const b of sim.level?.bands || []) { if (!b || !Number.isFinite(b.x0 + b.x1 + b.z0 + b.z1)) continue; const dx = Math.max(b.x0 - c.x, 0, c.x - b.x1), dz = Math.max(b.z0 - c.z, 0, c.z - b.z1), k = pow(1 + (dx * dx + dz * dz) / 25, -2); s += k * num(b.life); w += k; } return Math.max(w ? clamp(s / w, 0, 1) : 0, sim.phase === 'dawn' || sim.phase === 'won' ? clamp(num(sim.dawn) * 1.6, 0, 1) : 0); }
  function control(now, dt, sim) {
    const m = sim?.man && Number.isFinite(sim.man.x + sim.man.z) ? sim.man : null, lvl = sim?.level || null, phase = sim?.phase, th = lvl ? (THEMES[lvl.def?.theme] ? lvl.def.theme : LEVELS[num(sim?.district, -1)]?.theme) : null; ctlN++;
    if (lvl !== levelRef) { levelRef = lvl; lifeNow = m && lvl ? lifeAt(sim, m) : 0; if (tuneV) cut(tuneV, now, 2.5); tuneV = null; mach = []; for (const k in near) near[k][0] = 0; if (th !== themeRef) { themeRef = th; retire(beds.cold, 3); retire(beds.warm, 3); beds.cold = beds.warm = null; if (th) X.district(th); } }
    keyNow = X.key; if (!m || !lvl || !th) { retire(beds.cold, 1); retire(beds.warm, 1); beds.cold = beds.warm = null; themeRef = ''; levelRef = null; sweepLoops(now); return; }

    // space: how close the walls are; life: which of the two worlds is heard
    if (ctlN % 5 === 1) { let s = .15; for (const b of lvl.bands || []) if (within(b, m.x, m.z)) s = WALLS[b.kind] ?? .15; for (const p of lvl.pockets || []) if (within(p?.rect || p, m.x, m.z)) s = Math.max(s, .6); for (const p of lvl.passages || []) if (within(p?.rect || p, m.x, m.z)) s = .8; space = s; sources(sim); }
    lifeNow += (lifeAt(sim, m) - lifeNow) * Math.min(1, dt * 1.6); threat += (clamp(num(sim.threat), 0, 1) - threat) * Math.min(1, dt * 3);
    const cold = Math.sqrt(1 - lifeNow), warm = Math.sqrt(lifeNow), lost = phase === 'lost', done = phase === 'won' ? .55 : phase === 'dawn' ? .7 : 1;
    glide(M.cold.gain, cold, .25); glide(M.warm.gain, warm, .25); glide(M.inA.gain, space, .3); glide(M.inO.gain, (1 - space) * .8, .3); glide(M.rev.gain, THEMES[th].wet * .8, .4); glide(M.amb.frequency, lost ? 650 : 19000, lost ? .5 : .3); glide(M.muf.gain, (lost ? .5 : done) * (1 - .3 * threat), .5);
    for (const k of ['cold', 'warm']) { const g = k === 'cold' ? cold : warm; let b = beds[k]; if (!b && g > .05 && !opts.bare) { b = beds[k] = makeBed(k, th, 2.5); b.idle = 0; } if (!b) continue; if (g < .02) { if ((b.idle += dt) > 4) { retire(b, 1); beds[k] = null; } continue; } b.idle = 0; bus = M[k]; for (const s of b.spots) if (now >= s.next) { s.next = now + R(s.a, s.b); if (g > .3 && !lost && (phase === 'play' || k === 'warm') && !(TUNES.has(s.name) && lvl.finale?.state === 'run')) SPOT[s.name](now + .01); } }
    street(now, sim); traffic(now, sim); loops(now, sim); sweepLoops(now); if (!opts.bare) X.tick(now, sim, threat);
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
    B = Object.create(null); const K = createSamples(rng, ctx), jobs = []; for (const name in K.RENDER) { B[name] = []; for (let i = 0; i < K.RENDER[name][0]; i++) jobs.push(() => B[name].push(K.render(name, i))); }
    jobs.push(() => { M.alley.buffer = K.impulse(1, true); }, () => { M.open.buffer = K.impulse(1.7, false); }, () => { X = createMusic({ ctx, bank: B, voice, gainN, filt, start, tone, steal: cut, R, chance, glide, bus: M.music }); });
    return new Promise(done => { let i = 0; const slice = () => { if (!ctx) return done(); const t = performance.now(); try { do jobs[i++](); while (i < jobs.length && (injected || performance.now() - t < 5)); } catch (e) { fault(e); return done(); } if (i < jobs.length) setTimeout(slice, 0); else { ready = true; done(); } }; if (injected) slice(); else setTimeout(slice, 0); });
  }
  async function enable() {
    try {
      muted = false; if (!ctx) {
        if (injected) ctx = opts.context; else { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return false; ctx = new C({ latencyHint: 'interactive' }); document.addEventListener('visibilitychange', L = gate); }
        buildMixer(); readyP = prepare();
      }
      gate(); const r = wake(); await readyP; if (r) await Promise.race([r, new Promise(f => setTimeout(f, 800))]); // resume() stays pending without a user gesture
      return live();
    } catch (e) { fault(e); return false; }
  }

  let acc = 0;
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
        const now = ctx.currentTime, key = PER_KIND[ev.type] ? ev.type + (ev.sub || ev.kind || ev.act || '') : ev.type; if (now - (last.get(key) ?? -9) < c[0]) return;
        const [pan, att, d, lp] = place(ev.x, ev.z, sim, c[4]); if (att < .05) return; last.set(key, now); evAtt = att; keyNow = X.key;
        const v = voice(M.sfx, c[1], c[2] * att, pan, c[3] * (1 + Math.min(1.2, d * .08)), lp); if (v) S[ev.type](v, now + .003, ev, sim);
      } catch (e) { fault(e); }
    },
    update(dt, t, sim) {
      if (!live()) return; try { acc += clamp(num(dt), 0, .25); const now = ctx.currentTime; if (now < nextCtl) return; nextCtl = now + .048; sweepVoices(now); control(now, acc, sim); acc = 0; } catch (e) { fault(e); }
    },
    /** debug/test: size of the live graph */
    stats() { let nodes = 0; for (const l of [voices, dying, [beds.cold, beds.warm].filter(Boolean), [...pool.values()]]) for (const v of l) nodes += v.nodes.length; return { ready, voices: voices.length, dying: dying.length, nodes, ambient: beds.cold || beds.warm ? themeRef : null, cold: !!beds.cold, warm: !!beds.warm, life: lifeNow, space, faults, loops: pool.size, music: X?.mode, types: Object.keys(CFG), spots: Object.keys(SPOT) }; },
    /** test: play one of the occasional ambience sounds now */
    spot(name) { if (live() && SPOT[name]) { bus = M.amb; SPOT[name](ctx.currentTime + .01); } },
    dispose() { clearTimeout(suspendTimer); if (L) document.removeEventListener('visibilitychange', L); if (ctx) { for (const v of [...voices, ...dying, beds.cold, beds.warm, ...pool.values()]) if (v) { for (const s of v.src) s.stop(); dropNodes(v); } M.master.disconnect(); if (!injected) ctx.close().catch(() => {}); } ctx = L = tuneV = X = null; beds = { cold: null, warm: null }; pool.clear(); ready = false; voices = []; dying = []; },
  };
}
