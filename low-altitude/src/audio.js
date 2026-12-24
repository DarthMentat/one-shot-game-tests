// All sound, synthesized (plain Web Audio, no files). Nothing exists before the first toggle().
// Samples are rendered in short timer slices; a playing sound is a "voice" whose nodes are dropped by sweepVoices(); engines, missiles, beams and
// machinery are looped samples in small pools for the loudest sources. Events are collected and played once per frame, loudest and most important first.
import { RNG, TAU, LEVELS, clamp } from './data.js';
import { createSamples } from './audio_samples.js';
import { createAmbience } from './audio_ambience.js';
import { createMusic } from './audio_music.js';

const VOICE_CAP = 40, OUT_CEIL = .89, FRAME_VOICES = 9, SQ = Math.SQRT1_2;
const num = (v, d = 0) => Number.isFinite(v) ? v : d, { pow, exp, abs, min, max } = Math, hyp = Math.hypot;

// continuous sound of each kind: [sample, level, pitch]
const ENGINE = {
  __proto__: null,
  interceptor: ['eInterceptor', .3, 1], heavy: ['eHeavy', .42, 1], drone: ['eDrone', .24, 1], gunship: ['eGunship', .46, 1], bomber: ['eBomber', .5, 1], tanker: ['eBomber', .34, 1.12], assault: ['eBoss', .5, 1.12], fortress: ['eBoss', .6, .8],
  tank: ['eTank', .24, 1], apc: ['eTank', .2, 1.22], aa: ['eTank', .2, 1.12], truck: ['eTank', .13, 1.5], hover: ['eHover', .22, 1.1], crawler: ['eTank', .3, .68], landship: ['eBoss', .45, 1.25], train: ['eTrain', .4, 1],
  patrol: ['eShip', .24, 1.5], hovercraft: ['eHover', .28, .8], escort: ['eShip', .3, 1.05], cargo: ['eShip', .26, .85], flagship: ['eShip', .34, .7], riverine: ['eShip', .34, .78], carrier: ['eShip', .4, .6], platform: ['machine', .24, .8], friendship: ['eShip', .26, .85],
};
const MAINS = /reactor|transf|substat|power|radar|command|generat|energy|relay|fusion|capac/, CRANES = /gantry|crane|hangar|launch|sluice|elevator/;
const POOL = { air: 4, ground: 2, boss: 1, rocket: 3, beam: 2, howl: 2, fire: 1, field: 1, servo: 1, mach: 2 };

export function createAudio(opts = {}) {
  const rng = new RNG(opts.seed ?? (Date.now() & 0x7fffffff)), injected = !!opts.context, R = (a, b) => rng.range(a, b), chance = p => rng.next() < p;
  let ctx = null, B = null, M = null, amb = null, score = null, jet = null, ready = false, done = false, muted = false, held = false, onHide = null, sleepT = 0, faults = 0, dropped = 0;
  let voices = [], dying = [], pending = [], acc = 0, nextCtl = 0, ctlN = 0;
  const last = new Map(), tired = new Map(), lastPick = new Map(), aims = new Map(), warned = new Set(), pools = Object.create(null), here = { x: 0, y: 3, z: 0 };
  let locked = false, theme = '', power = 1, machines = [], fires = null, threat = 0, heat = 0, nextWarn = 0, nextLock = 0, nextLow = 0, warnN = 0, burst = 0, lastShot = -9, side = 1, spd0 = 0, slow = 0, brake = 0, brakeT = -9, flyT = -9, duckT = 0, deadT = 0;
  const fault = e => { faults++; if (opts.debug) console.error(e.stack || e); };

  // ---------------------------------------------------------------- mixer
  const mk = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  const bq = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const shelf = (type, f, db, to) => { const n = bq(type, f, 0, to); n.gain.value = db; return n; };
  const bed = (name, to, rate = 1) => { const s = ctx.createBufferSource(), b = B[name][0]; s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, rng.next() * b.duration); return s.playbackRate; };
  function buildMixer() {
    M = { conv: ctx.createConvolver() }; M.master = mk(muted ? 0 : 1, ctx.destination);
    // final safety: linear up to .62, then bends smoothly towards OUT_CEIL (input domain +-2)
    const curve = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = abs(x), k = .62; curve[i] = Math.sign(x) * (a < k ? a : k + (OUT_CEIL - k) * Math.tanh((a - k) / (OUT_CEIL - k))); }
    const clip = ctx.createWaveShaper(); clip.curve = curve; clip.connect(M.master); const pre = mk(.43, clip);
    const dyn = (th, knee, ratio, at, re, to) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = at; c.release.value = re; c.connect(to); return c; };
    // DynamicsCompressor adds automatic make-up gain; the gain after each one undoes it so quiet signals pass at unity
    const lim = dyn(-4, 3, 20, .001, .09, mk(.816, pre)), comp = dyn(-12, 10, 2.5, .008, .2, mk(.746, lim)); M.world = mk(held ? 0 : 1, comp); M.ui = mk(.8, lim);
    M.mix = bq('highpass', 27, .6, shelf('lowshelf', 105, -2, shelf('highshelf', 2400, 2.5, M.world)));
    M.sfx = mk(.8, M.mix); M.loops = mk(.85, M.mix); M.duck = mk(1, M.mix); M.amb = mk(.8, M.duck); M.music = mk(.66, M.duck);
    M.rev = mk(.7, M.mix); M.conv.connect(M.rev); M.send = bq('highpass', 120, .5, M.conv);
    // slap from distant hard surfaces: two crossed taps, darker on each pass
    const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(), dl = ctx.createDelay(1), dr = ctx.createDelay(1); pl.pan.value = -.7; pr.pan.value = .7; pl.connect(M.mix); pr.connect(M.mix); dl.delayTime.value = .213; dr.delayTime.value = .327;
    const dark = bq('lowpass', 1500, .5, dl); dark.connect(dr); M.echo = bq('highpass', 140, .5, dark); dl.connect(pl); dr.connect(pr); dl.connect(bq('lowpass', 800, .5, mk(.3, dr))); dr.connect(bq('lowpass', 800, .5, mk(.3, dl)));
    M.sat = new Float32Array(1025); for (let i = 0; i < 1025; i++) M.sat[i] = Math.tanh((i / 512 - 1) * 3);
  }
  /** smooth parameter change; skips redundant automation so idle frames cost nothing */
  function glide(p, v, tc) { if (!Number.isFinite(v) || (p._v !== undefined && abs(p._v - v) <= abs(v) * .015 + 1e-5)) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, tc); }
  /** ambience and score (and a little the engines) step back behind something big */
  function duck(to, hold) { const now = ctx.currentTime; if (now < duckT && to > duck.to) return; duck.to = to; duckT = now + hold; for (const [g, k] of [[M.duck.gain, to], [M.loops.gain, .45 + to * .55]]) { g.cancelScheduledValues(now); g.setTargetAtTime(k, now, .025); g.setTargetAtTime(1, now + hold, .4); } }

  // ---------------------------------------------------------------- voices
  function drop(v) { for (const n of v.nodes) n.disconnect(); v.nodes.length = v.src.length = 0; }
  function prune(list, now) { let j = 0; for (let i = 0; i < list.length; i++) { const v = list[i]; if (now > v.end + .03) drop(v); else list[j++] = v; } list.length = j; }
  function sweepVoices(now) { prune(voices, now); prune(dying, now); }
  function steal(v, now, fade) { const i = voices.indexOf(v), g = v.out.gain; if (i < 0) return; voices.splice(i, 1); g.cancelScheduledValues(now); g.setTargetAtTime(0, now, fade / 5); v.end = min(v.end, now + fade); for (const s of v.src) s.stop(v.end); dying.push(v); }
  function voice(bus, prio, gain, pan, wet = 0, echo = 0, lp = 0) {
    const now = ctx.currentTime;
    if (voices.length >= VOICE_CAP) { sweepVoices(now); if (voices.length >= VOICE_CAP) { let w = 0; for (let i = 1; i < voices.length; i++) if (voices[i].prio < voices[w].prio) w = i; if (voices[w].prio > prio) { dropped++; return null; } steal(voices[w], now, .04); } }
    const v = { nodes: [], src: [], end: now, prio, out: null }; v.out = add(v, ctx.createGain()); v.out.gain.value = gain; let tail = v.out; const link = n => { tail.connect(n); tail = n; };
    if (lp) { const f = add(v, ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = .4; link(f); } if (pan !== null) { const p = add(v, ctx.createStereoPanner()); p.pan.value = pan; link(p); }
    if (bus) tail.connect(bus); if (wet > 0) tail.connect(gainN(v, wet, M.send)); if (echo > 0) tail.connect(gainN(v, echo, M.echo)); voices.push(v); return v;
  }
  function add(v, n) { v.nodes.push(n); return n; }
  function gainN(v, g, to) { const n = add(v, ctx.createGain()); n.gain.value = g; n.connect(to); return n; }
  function filt(v, type, f, q, to) { const n = add(v, ctx.createBiquadFilter()); n.type = type; if (typeof f === 'number') n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  function start(v, s, t, dur, off) { add(v, s); v.src.push(s); if (off === undefined) s.start(t); else s.start(t, off); s.stop(t + dur); v.end = max(v.end, t + dur); return s; }
  /** number = constant, array = equally spaced exponential segments */
  function ramp(p, t, dur, f) { if (typeof f === 'number') { p.setValueAtTime(f, t); return; } p.setValueAtTime(f[0], t); for (let i = 1; i < f.length; i++) p.exponentialRampToValueAtTime(f[i], t + dur * i / (f.length - 1)); }
  /** linear attack, optional hold, exponential decay reaching -60 dB at t + dur */
  function env(p, t, dur, g, a = .003, hold = 0) { const e = t + max(dur, a + hold + .01); p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); if (hold > 0) p.setValueAtTime(g, t + a + hold); p.exponentialRampToValueAtTime(max(g * .001, 1e-6), e); p.linearRampToValueAtTime(0, e + .008); }
  function tone(v, type, t, dur, f, g, a, o = {}) { const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const s = ctx.createOscillator(); s.type = type; ramp(s.frequency, t, dur, f); s.connect(e); start(v, s, t, dur + .02); }
  function nz(v, name, t, dur, type, f, q, g, a, o = {}) { const b = B[name]?.[0]; if (!b) return; const e = gainN(v, 0, o.to || v.out); env(e.gain, t, dur, g, a, o.hold); const fl = filt(v, type, null, q, e); ramp(fl.frequency, t, dur, f); const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(fl); start(v, s, t, dur + .02, rng.next() * b.duration); }
  /** one sample of a set, never the same one twice in a row */
  function smp(v, name, t, g, rate = 1, lp = 0, to = v.out) { const set = B[name], n = set?.length; if (!n) return; let i = n > 1 ? rng.int(0, n - 1) : 0; if (n > 1 && lastPick.get(name) === i) i = (i + 1) % n; lastPick.set(name, i); let d = gainN(v, g, to); if (lp) d = filt(v, 'lowpass', lp, .5, d); const s = ctx.createBufferSource(); s.buffer = set[i]; s.playbackRate.value = rate; s.connect(d); start(v, s, t, set[i].duration / rate + .01); }
  /** a looped sample with moving pitch as a one-shot */
  function run(v, name, t, dur, g, rate, a, hold, lp = 0) { const b = B[name]?.[0]; if (!b) return; let e = gainN(v, 0, v.out); env(e.gain, t, dur, g, a, hold); if (lp) e = filt(v, 'lowpass', lp, .5, e); const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; ramp(s.playbackRate, t, dur, rate); s.connect(e); start(v, s, t, dur + .02, rng.next() * b.duration); }
  const hiss = (v, t, d, g, f = [3400, 2100]) => nz(v, 'pink', t, d, 'bandpass', f, .6, g, .012, { hold: d * .35 });
  const servo = (v, t, d, f, g, bp = 850) => { const b = filt(v, 'bandpass', bp, 1.3, v.out); tone(v, 'sawtooth', t, d, f, g, .03, { to: b, hold: d * .7 }); tone(v, 'square', t, d, f.map(x => x * 1.503), g * .4, .03, { to: b, hold: d * .7 }); nz(v, 'pink', t, d, 'bandpass', bp * 2.1, .8, g * .35, .04, { hold: d * .6 }); };
  const sub = (v, t, f0, f1, dur, g) => tone(v, 'sine', t, dur, [f0, f1, f1 * .8], g, .003);
  /** cockpit tone: soft edges, slightly nasal */
  const blip = (v, t, d, f, g, lp = 2600) => { const l = filt(v, 'lowpass', lp, .6, v.out); tone(v, 'triangle', t, d, f, g, .004, { to: l, hold: d * .55 }); tone(v, 'square', t, d, typeof f === 'number' ? f * 1.002 : f, g * .16, .004, { to: l, hold: d * .55 }); };
  /** clipped radio traffic without words: squelch, a few modulated syllables, squelch */
  function radio(v, t, n, g, f = 1) { const bp = filt(v, 'bandpass', 1500, 1.1, v.out), ws = add(v, ctx.createWaveShaper()); ws.curve = M.sat; ws.connect(bp); nz(v, 'white', t, .05, 'bandpass', 2300, .8, .35 * g, .002, { to: bp }); let at = t + .07; for (let i = 0; i < n; i++) { const d = R(.05, .12), p = R(135, 210) * f; tone(v, 'sawtooth', at, d, [p, p * R(.85, 1.2)], .22 * g, .008, { to: ws, hold: d * .6 }); nz(v, 'pink', at, d, 'bandpass', R(700, 1900), 3, .5 * g, .008, { to: bp, hold: d * .5 }); at += d + R(.015, .05); } nz(v, 'white', at, .09, 'bandpass', 2100, .7, .3 * g, .002, { to: bp }); return at + .1; }

  // ---------------------------------------------------------------- space
  const spot = { pan: 0, att: 1, d: 0, lp: 0, late: 0 };
  /** position relative to the aircraft -> spot; screen right is (+x, -z) */
  function place(x, y, z, roll = 1, floor = 0) {
    const dx = num(x, here.x) - here.x, dy = num(y, here.y) - here.y, dz = num(z, here.z) - here.z, d = hyp(dx, dy * .8, dz), k = max(0, d - 5) / (11 * roll);
    spot.pan = clamp((dx - dz) * SQ / 17, -1, 1) * .8; spot.att = max(floor, 1 / (1 + k * k)); spot.d = d; spot.lp = d > 7 ? max(480, 16000 * exp(-(d - 6) / (13 * roll))) : 0; spot.late = min(.35, max(0, d - 9) * .007); return spot;
  }
  const mass = e => clamp(num(e?.cat?.mass, 1), 0, 3) | 0, air = e => !!(e && (e.airborne || e.cat?.air));
  const sizeOf = ev => { const r = num(ev.r, 1.4); return clamp(Math.round(num(ev.big, r < 1.2 ? 0 : r < 2.6 ? 1 : r < 5 ? 2 : 3)), 0, 3); };

  // ---------------------------------------------------------------- events: [min interval, max per frame, priority, gain, reverb, echo, range, centred?, play(v, t, ev, sim, d)]
  const HIT = {
    __proto__: null, metal: ['hitMetal', .4, .88, 1.14], concrete: ['hitConcrete', .42, .88, 1.12], rock: ['hitConcrete', .4, .75, .95], ground: ['hitGround', .4, .85, 1.15], snow: ['hitSnow', .42, .88, 1.12], water: ['hitWater', .36, .9, 1.2], shield: ['hitShield', .4, .92, 1.08], field: ['hitShield', .5, .62, .74],
  };
  const E = {
    __proto__: null,
    shot: [.04, 2, 3, 1, .1, .12, 1, 0, (v, t, ev) => {
      const k = ev.kind;
      if (k === 'shell') { smp(v, 'shell', t, .7, R(.94, 1.06)); sub(v, t, 120, 44, .3, .18); } else if (k === 'flak') smp(v, 'flak', t, .6, R(.94, 1.06));
      else if (k === 'heavy') { smp(v, 'heavy', t, .95, R(.95, 1.05)); sub(v, t, 84, 30, .8, .3); duck(.7, .3); } else if (k === 'bolt') smp(v, 'bolt', t, .42, R(.93, 1.08)); else smp(v, 'gun', t, .5, R(.92, 1.08));
    }],
    hit: [.035, 2, 2, 1, .1, .03, .8, 0, (v, t, ev) => { const h = HIT[ev.mat] || HIT.ground, big = ev.kind === 'shell' || ev.kind === 'heavy' ? 1.6 : 1; smp(v, h[0], t, h[1] * big * R(.8, 1), R(h[2], h[3]) / (big > 1 ? 1.25 : 1)); if (big > 1) smp(v, 'boom0', t, .35, R(.9, 1.1)); }],
    launch: [.05, 2, 4, 1, .16, .14, 1.1, 0, (v, t, ev) => { const foe = ev.who !== 'player', k = ev.m?.kind; smp(v, 'launch', t, foe ? .3 : .36, (k === 'swarm' ? 1.25 : k === 'torpedo' ? .72 : foe ? .88 : 1) * R(.96, 1.04)); if (!foe) smp(v, 'latch', t, .16, .8); if (k === 'torpedo') smp(v, 'hitWater', t + .25, .4, .6); }],
    drop: [.08, 1, 5, 1, .06, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .5, .7); smp(v, 'clank', t + .035, .26, .8); servo(v, t + .06, .22, [150, 210], .05, 700); tone(v, 'sine', t + .12, .75, [1250, 620], .028, .15); }],
    flare: [.09, 2, 4, 1, .12, .06, 1, 1, (v, t) => { for (let i = 0; i < 3; i++) smp(v, 'flare', t + i * .075, .34 * (1 - i * .15), R(.93, 1.1)); }],
    explosion: [.03, 3, 6, 1, .3, .34, 1.5, 0, (v, t, ev, sim, d) => {
      const b = sizeOf(ev), k = ev.kind; if (k === 'flak') { smp(v, 'airburst', t, .5, R(.88, 1.12)); return; }
      const p = R(.94, 1.06); smp(v, 'boom' + b, t, [.62, .84, 1.05, 1.2][b], p * (k === 'bomb' ? .92 : 1)); if (!B['boom' + b]?.length) smp(v, 'boom2', t, 1, .7);
      if (k === 'bomb') { sub(v, t, 78, 30, .7, .55); smp(v, 'hitGround', t + .02, .3, .6); } if (b > 1) { sub(v, t, 62, 25, .8 + b * .3, .28); duck(b > 2 ? .35 : .55, b > 2 ? 1.1 : .45); }
      if (b > 0 && d < 22) { if (k === 'air' || k === 'vehicle' || k === 'ship') smp(v, 'scrap', t + R(.12, .25), .15 + b * .05, R(.75, 1.05), 5200); else if (k === 'structure' || k === 'bomb') smp(v, 'debris', t + .14, .22 + b * .05, R(.8, 1.05), 4600); }
      if (k === 'fuel') { nz(v, 'pink', t + .05, 1.5 + b * .4, 'lowpass', [320, 1300, 260], .7, .5, .22, { hold: .25 }); run(v, 'crackle', t + .3, 2, .22, 1, .2, .6); }
    }],
    die: [.04, 3, 5, 1, .2, .1, 1.2, 0, (v, t, ev) => { const m = mass(ev.e), p = [1.35, 1.1, .88, .66][m]; smp(v, 'crunch', t, .3 + m * .08, p * R(.94, 1.06)); smp(v, 'shear', t + .06, .16 + m * .04, p * R(.9, 1.1), 5200); if (air(ev.e)) run(v, 'eInterceptor', t, .9 + m * .3, .16, [1.1 * p, .3 * p], .01, .1, 2600); else if (m > 1) smp(v, 'groan', t + .25, .3, .9); }],
    crash: [.05, 2, 6, 1, .26, .22, 1.4, 0, (v, t, ev) => { const m = mass(ev.e), p = [1.25, 1, .82, .62][m]; if (ev.water) { smp(v, 'splash', t, .55 + m * .1, p); smp(v, 'hull', t, .4, p); return; } smp(v, 'hull', t, .5 + m * .1, p); smp(v, 'crunch', t + .01, .5, p); smp(v, 'scrap', t + .09, .28, p, 5200); if (m) smp(v, 'debris', t + .1, .22, p, 4200); if (m > 1) duck(.6, .5); }],
    structDown: [.05, 2, 5, 1, .28, .14, 1.4, 0, (v, t, ev) => { const s = ev.s || ev.e, h = num(s?.cat?.h, 3), b = clamp(h / 7, 0, 1); if (h < 1.6 && mass(s) < 2) { smp(v, 'crunch', t, .28, R(1.1, 1.4)); return; } smp(v, 'groan', t, .13 + b * .12, 1.15 - b * .45, 1800); smp(v, 'collapse', t + .1, .3 + b * .26, 1.25 - b * .4); if (b > .5) { sub(v, t + .5, 58, 27, 1.4, .36); smp(v, 'shear', t + .2, .16, .6, 3000); } }],
    compDown: [.05, 2, 5, 1, .2, .1, 1.2, 0, (v, t) => { smp(v, 'crunch', t, .42, R(.85, 1.05)); smp(v, 'zap', t + .05, .24, R(.8, 1)); smp(v, 'scrap', t + .12, .24, .85, 5000); }],
    partOff: [.06, 2, 2, 1, .14, .05, 1, 0, (v, t, ev) => { const p = [1.3, 1.1, .85, .65][mass(ev.e)]; smp(v, 'shear', t, .26, p * R(.9, 1.1)); smp(v, 'clank', t + .03, .2, p * R(.8, 1)); }],
    splash: [.05, 2, 3, 1, .16, .06, 1.1, 0, (v, t, ev) => { const r = num(ev.r, 1); smp(v, r < .7 ? 'hitWater' : 'splash', t, clamp(.24 + r * .12, .2, .7), clamp(1.35 - r * .16, .65, 1.3) * R(.94, 1.06)); }],
    charge: [.12, 2, 4, 1, .12, .04, 1.3, 0, (v, t, ev) => { run(v, 'charge', t, 1, .1, [.5, 1.25], .5, .3, 3400); smp(v, 'latch', t, .16, .6); }],
    lock: [.2, 1, 7, 1, .02, 0, 1, 1, (v, t) => { blip(v, t, .06, 1175, .085); blip(v, t + .085, .15, 1568, .085); }],
    lockLost: [.3, 1, 5, 1, .02, 0, 1, 1, (v, t) => blip(v, t, .13, [880, 620], .055, 1800)],
    hurt: [.07, 1, 7, 1, .06, 0, 1, 1, (v, t, ev) => { const g = clamp(.5 + num(ev.amount, 8) / 40, .5, 1.1); if (ev.shield) { smp(v, 'hitShield', t, .5 * g, R(.72, .82)); sub(v, t, 150, 70, .16, .26 * g); } else { smp(v, 'hull', t, .5 * g, R(1.1, 1.25)); smp(v, 'hitMetal', t, .42 * g, R(.6, .72)); smp(v, 'arc', t + .05, .12 * g, .9, 5000); } }],
    shieldDown: [.4, 1, 8, 1, .16, .06, 1, 1, (v, t) => { smp(v, 'zap', t, .42, .8); tone(v, 'sawtooth', t, .55, [620, 210, 64], .12, .004, { to: filt(v, 'lowpass', 1500, 1, v.out) }); for (let i = 0; i < 2; i++) blip(v, t + .5 + i * .2, .11, 740, .06, 1900); }],
    scrape: [.17, 1, 5, 1, .08, 0, 1, 1, (v, t) => smp(v, 'scrape', t, .28, R(.85, 1.1))],
    evade: [.12, 1, 6, 1, .08, 0, 1, 1, (v, t) => { smp(v, 'thruster', t, .34, R(.95, 1.05)); smp(v, 'flyby', t + .02, .12, 1.3, 4200); }],
    overheat: [.5, 1, 7, 1, .06, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .4, .6); hiss(v, t + .02, 1.5, .26, [4600, 1700]); run(v, 'jetTurbine', t, .6, .14, [.9, .35], .01, .05, 1800); blip(v, t + .06, .12, 520, .05, 1500); blip(v, t + .22, .16, 440, .05, 1500); }],
    dry: [.22, 1, 5, 1, 0, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .34, .85); blip(v, t + .03, .07, 330, .045, 1200); }],
    boost: [.12, 1, 6, 1, .08, 0, 1, 1, (v, t, ev) => { if (ev.on === false) { smp(v, 'thruster', t, .16, .6, 900); hiss(v, t, .35, .06, [1500, 600]); return; } smp(v, 'thruster', t, .36, .72); sub(v, t, 96, 42, .45, .34); nz(v, 'pink', t, .7, 'bandpass', [420, 1500, 900], .7, .22, .12); }],
    pickup: [.08, 1, 6, 1, .1, 0, 1, 1, (v, t, ev) => { smp(v, 'latch', t, .3, 1); smp(v, 'clank', t + .04, .14, 1.4, 3500); const [a, b] = ev.kind === 'repair' ? [392, 587] : ev.kind === 'missiles' ? [330, 494] : ev.kind === 'module' ? [440, 740] : [523, 784]; blip(v, t + .05, .09, a, .055, 2000); blip(v, t + .14, .2, b, .055, 2000); }],
    resupply: [1.1, 1, 6, 1, .12, .03, 1, 1, (v, t) => { smp(v, 'clank', t, .32, .7); servo(v, t + .1, .55, [92, 150, 128], .12, 620); smp(v, 'latch', t + .66, .34, .8); smp(v, 'latch', t + .8, .28, .95); hiss(v, t + .74, .4, .12); smp(v, 'hull', t + .68, .14, 1.4, 900); }],
    upgrade: [.3, 1, 8, 1, .16, 0, 1, 1, (v, t) => { smp(v, 'clank', t, .34, .85); servo(v, t + .06, .5, [110, 170, 260], .1, 800); smp(v, 'latch', t + .56, .4, .9); smp(v, 'zap', t + .58, .13, 1.2, 4000); [294, 440, 660].forEach((f, i) => blip(v, t + .62 + i * .09, .1 + i * .1, f, .05, 2000)); }],
    progress: [.25, 1, 6, 1, .1, 0, 1, 1, (v, t) => { blip(v, t + .3, .08, 587, .045, 1900); blip(v, t + .41, .16, 784, .045, 1900); }],
    objective: [.5, 1, 8, 1, .16, 0, 1, 1, (v, t) => { sub(v, t, 74, 37, .9, .3); radio(v, t + 1.3, 4, .16); score.motif('objective', t + .1, 3); }],
    allDone: [1, 1, 8, 1, .16, 0, 1, 1, (v, t) => { sub(v, t, 66, 33, 1.3, .34); score.motif('allDone', t + .25, 6); }],
    effect: [.4, 2, 8, 1, .3, .2, 2.4, 0, (v, t, ev) => {
      const k = ev.kind, on = ev.on === true;
      if (k === 'power') { if (on) { for (let i = 0; i < 3; i++) smp(v, 'latch', t + i * .22, .4, .6); run(v, 'mains', t + .2, 2, .3, [.4, 1], .6, .6); return; } smp(v, 'zap', t, .5, .7); run(v, 'mains', t, 2.6, .5, [1, .72, .24], .02, .5, 1500); run(v, 'machine', t, 2.4, .3, [.9, .25], .05, .4, 1100); for (let i = 0; i < 5; i++) smp(v, 'clank', t + .25 + i * .24 + R(0, .08), .3 - i * .04, .6 + i * .03, 1700); sub(v, t + .1, 70, 26, 1.6, .4); }
      else if (k === 'field') { if (on) { run(v, 'field', t, 2, .4, [.5, 1], .8, .7); return; } smp(v, 'zap', t, .6, .55); smp(v, 'zap', t + .13, .4, .75); run(v, 'field', t, 2.4, .7, [1.6, .9, .22], .01, .2); tone(v, 'sawtooth', t, 1.8, [880, 210, 40], .16, .005, { to: filt(v, 'lowpass', 1400, 2, v.out) }); smp(v, 'boom2', t + .3, .55, .62, 700); sub(v, t + .3, 58, 24, 1.7, .55); duck(.4, 1); }
      else if (k === 'radar') { run(v, 'servo', t, 1.9, .3, [.9, .2], .03, .5, 1500); smp(v, 'groan', t + .4, .3, .85); for (let i = 0; i < 3; i++) tone(v, 'sine', t + i * .16, .12, 1320 - i * 300, .04, .004); }
      else if (k === 'command') { smp(v, 'zap', t, .36, .7); radio(v, t + .2, 5, .5, .8); nz(v, 'white', t + .95, .5, 'bandpass', [2600, 900], .7, .14, .01); }
      else { smp(v, 'hull', t, .5, .7); hiss(v, t + .15, 1.6, .24, [2600, 900]); run(v, 'machine', t, 2, .3, [.9, .25], .04, .3, 1200); }
    }],
    warn: [.3, 1, 7, 1, .02, 0, 1, 1, (v, t) => { blip(v, t, .07, 988, .09); blip(v, t + .09, .1, 1319, .09); }],
    bossIn: [1, 1, 9, 1, .3, .1, 1, 1, (v, t) => { sub(v, t, 52, 27, 2.8, .6); smp(v, 'hull', t, .5, .5); smp(v, 'groan', t + .3, .4, .5); run(v, 'eBoss', t, 4, .4, [.45, .9, .8], 1.6, 1); radio(v, t + 1.8, 5, .2, .9); score.motif('boss', t + .15, 5); duck(.75, 1); }],
    bossPhase: [.6, 1, 8, 1, .3, .2, 2, 0, (v, t) => { smp(v, 'shear', t, .4, .55); smp(v, 'groan', t + .05, .6, .62); smp(v, 'boom1', t, .5, .75); run(v, 'charge', t + .2, 1.8, .13, [.35, .8, .7], .7, .4, 2400); run(v, 'eBoss', t + .1, 2.4, .5, [.6, 1.25, 1], .5, .7); sub(v, t, 64, 28, 1.6, .45); duck(.55, .8); }],
    bossDown: [1, 1, 9, 1, .4, .3, 3, 0, (v, t) => { const at = [0, .55, 1, 1.7, 2.15, 3.1]; at.forEach((a, i) => smp(v, i === 5 ? 'boom3' : i & 1 ? 'boom2' : 'boom1', t + a, [.6, .5, .5, .62, .5, 1.05][i], R(.72, .95))); smp(v, 'groan', t + .4, .5, .48); smp(v, 'groan', t + 1.9, .5, .4); smp(v, 'collapse', t + 3.2, .7, .68); run(v, 'eBoss', t, 4, .5, [1.1, .7, .2], .05, 1.2); sub(v, t + 3.1, 60, 23, 3, .7); smp(v, 'scrap', t + 3.9, .3, .6, 3000); duck(.3, 3.8); }],
    reinforce: [1, 1, 7, 1, .06, 0, 1, 1, (v, t) => { blip(v, t, .09, 660, .055, 1900); blip(v, t + .12, .09, 660, .055, 1900); blip(v, t + .24, .16, 495, .055, 1900); radio(v, t + .5, 6, .2); }],
    extractOpen: [1, 1, 8, 1, .1, 0, 1, 1, (v, t) => { radio(v, t, 4, .2, 1.1); score.motif('open', t + .7, 3); }],
    extracted: [1, 1, 8, 1, .2, .1, 1, 1, (v, t) => { smp(v, 'flyby', t, .4, .7); nz(v, 'pink', t, 3, 'bandpass', [300, 1100, 500], .6, .3, .7, { hold: .5 }); score.motif('allDone', t + .4, 6); }],
    levelStart: [1, 1, 8, 1, .16, 0, 1, 1, (v, t) => { run(v, 'jetTurbine', t, 2.6, .12, [.35, 1], 1.2, .4, 3000); nz(v, 'pink', t, 2.2, 'bandpass', [220, 900, 500], .7, .2, .8); radio(v, t + 1.6, 5, .18); score.motif('start', t + .3, 3); }],
    dead: [1, 1, 9, 1, .4, .2, 1, 1, (v, t) => { smp(v, 'groan', t + .1, .4, .7); run(v, 'jetTurbine', t, 2.6, .24, [1, .2], .01, .3, 2200); sub(v, t, 70, 26, 1.8, .5); score.motif('dead', t + 1, 7); duck(.4, 1); }],
    victory: [1, 1, 9, 1, .2, 0, 1, 1, (v, t) => { sub(v, t, 66, 33, 1.6, .3); score.motif('victory', t + .4, 12); }],
    takeover: [.5, 1, 7, 1, .06, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .36, .8); blip(v, t + .05, .08, 440, .05, 1900); blip(v, t + .15, .16, 660, .05, 1900); run(v, 'jetTurbine', t, 1.2, .1, [.5, 1.1], .3, .2, 3000); }],
    handback: [.5, 1, 7, 1, .06, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .3, .7); blip(v, t + .05, .08, 660, .045, 1700); blip(v, t + .15, .18, 440, .045, 1700); }],
    newRun: [.5, 1, 7, 1, .06, 0, 1, 1, (v, t) => { smp(v, 'latch', t, .3, .9); smp(v, 'clank', t + .06, .2, .9); }],
  };
  const PER = { __proto__: null, shot: ev => (ev.who === 'player' ? 'p' : 'f') + ev.kind, hit: ev => ev.mat, launch: ev => ev.who, explosion: ev => (ev.kind === 'flak' ? 'f' : '') + sizeOf(ev), effect: ev => ev.kind };

  /** the fighter's own gun: one full shot per round, backing off a little while it keeps firing */
  function cannon(now) {
    if (now - lastShot < .045) return; burst = now - lastShot < .2 ? burst + 1 : 1; lastShot = now; side = -side; const v = voice(M.sfx, 4, burst < 3 ? .62 : .62 - min(.12, burst * .01), side * .08, .07, burst & 3 ? .03 : .1); if (!v) return;
    smp(v, 'cannon', now + .002, R(.88, 1), R(.965, 1.035)); }
  function gunTail(now) { if (burst && now - lastShot > .13) { if (burst > 2) { const v = voice(M.sfx, 3, .32, 0, .3, .16); if (v) { smp(v, 'guntail', now, clamp(burst / 8, .4, 1), R(.94, 1.06)); smp(v, 'latch', now + .02, .22, .75); } } burst = 0; } }

  function ui(kind) {
    const v = voice(M.ui, 9, 1, null, 0), t = ctx.currentTime + .006; if (!v) return;
    if (kind === 'ok') { smp(v, 'latch', t, .3, .95); blip(v, t + .01, .06, 523, .06, 2000); blip(v, t + .075, .13, 784, .06, 2000); } else if (kind === 'back') { smp(v, 'latch', t, .24, .72); blip(v, t + .01, .1, [523, 392], .06, 1700); } else { smp(v, 'latch', t, .16, 1.3, 5000); blip(v, t, .035, 660, .035, 2000); }
  }

  /** how often this sound was heard lately (0 = not at all): sustained fire steps back instead of covering everything else */
  const wear = (key, now) => { let q = tired.get(key); if (!q) tired.set(key, q = { n: 0, t: now }); const n = q.n * exp((q.t - now) / 1.6); q.n = n + 1; q.t = now; return n; };

  function flush(sim, now) {
    gunTail(now); if (!pending.length) return; const list = []; let own = false;
    for (const ev of pending) {
      if (ev.type === 'shot') { if (ev.who === 'player') { own = true; continue; } heat = min(1, heat + .04); }
      if (ev.type === 'lock') locked = true; else if (ev.type === 'lockLost') { if (!locked) continue; locked = false; } // half-finished locks break all the time: not worth a tone
      const c = E[ev.type], src = num(ev.x, NaN) === ev.x ? ev : ev.e || ev.s || ev.m || ev.o; if (ev.type === 'warn' && ev.m) warned.add(ev.m);
      const p = c[7] || !src ? place(here.x, here.y, here.z) : place(src.x, src.y, src.z, c[6] * (ev.type === 'explosion' ? .7 + sizeOf(ev) * .3 : 1), c[2] > 7 ? .35 : 0); if (p.att < .03) continue;
      list.push({ ev, c, pan: p.pan, att: p.att, d: p.d, lp: p.lp, late: p.late, rank: c[2] + p.att * 2 + (ev.type === 'explosion' ? sizeOf(ev) : 0) });
    }
    pending.length = 0; if (own) cannon(now); list.sort((a, b) => b.rank - a.rank); const seen = new Map(); let n = 0, load = 0;
    for (const { ev, c, pan, att, d, lp, late } of list) {
      if (n >= FRAME_VOICES) { dropped++; continue; } const key = ev.type + (PER[ev.type]?.(ev) ?? ''), q = seen.get(key) || 0; if (q >= c[1] || (!q && now - (last.get(key) ?? -9) < c[0])) continue; seen.set(key, q + 1); last.set(key, now);
      const g = c[3] * att * pow(.72, q) / (1 + load * .3) / (1 + min(8, wear(key, now)) * (c[2] < 7 ? .16 : 0)), v = voice(M.sfx, c[2], g, pan, c[4] * (1 + min(1.6, d * .06)), c[5], lp); if (!v) continue; n++; load += att * (c[2] > 4 ? 1 : .4);
      try { c[8](v, now + .003 + late + q * R(.018, .045), ev, sim, d); } catch (e) { fault(e); }
    }
  }

  // ---------------------------------------------------------------- pools of continuous sounds
  const want = Object.create(null); for (const k in POOL) { pools[k] = new Map(); want[k] = []; }
  const ask = (pool, id, name, x, y, z, g, rate, roll = 1, doppler = true, lp = 0) => { const p = place(x, y, z, roll), a = g * p.att; if (a > .004) want[pool].push({ id, name, g: a * (pools[pool].has(id) ? 1.25 : 1), a, rate, pan: p.pan, d: p.d, lp: min(lp || 16000, p.lp || 16000), doppler }); };
  function closeChain(c, now, fade = .14) { c.g.gain.cancelScheduledValues(now); c.g.gain.setTargetAtTime(0, now, fade / 4); c.end = now + fade; c.src[0].stop(c.end + .01); dying.push(c); }
  function hold(kind, dt, now) {
    const pool = pools[kind], w = want[kind]; if (w.length > 1) w.sort((a, b) => b.g - a.g); if (w.length > POOL[kind]) w.length = POOL[kind];
    for (const [id, c] of pool) if (!w.some(q => q.id === id && q.name === c.name)) { closeChain(c, now); pool.delete(id); }
    for (const q of w) {
      let c = pool.get(q.id); const b = B[q.name]?.[0]; if (!b) continue;
      if (!c) {
        c = { nodes: [], src: [], end: Infinity, name: q.name, d: q.d, vr: 0, g: null }; const p = add(c, ctx.createStereoPanner()), l = add(c, ctx.createBiquadFilter()), g = add(c, ctx.createGain()), s = add(c, ctx.createBufferSource()); s.buffer = b; s.loop = true; g.gain.value = 0; l.type = 'lowpass'; l.Q.value = .4; l.frequency.value = q.lp; p.pan.value = q.pan; s.playbackRate.value = q.rate;
        s.connect(g); g.connect(l); l.connect(p); p.connect(M.loops); s.start(now, rng.next() * b.duration); c.src.push(s); c.g = g; c.l = l.frequency; c.p = p.pan; c.r = s.playbackRate; pool.set(q.id, c);
      }
      const vr = clamp((q.d - c.d) / max(dt, .01), -45, 45), was = c.vr; c.d = q.d; c.vr += (vr - c.vr) * .4;
      if (q.doppler && was < -8 && c.vr > was && vr > -3 && q.d < 7 && now - flyT > .3 && (kind === 'air' || kind === 'rocket')) { flyT = now; const v = voice(M.sfx, 3, kind === 'air' ? .42 : .26, q.pan, .14, .06); if (v) smp(v, 'flyby', now, 1 - q.d / 10, (kind === 'air' ? .95 : 1.5) * R(.92, 1.08)); c.vr = 0; }
      glide(c.g.gain, q.a, .07); glide(c.p, q.pan, .06); glide(c.l, q.lp, .1); glide(c.r, q.rate * (q.doppler ? clamp(1 - c.vr / 48, .74, 1.36) : 1), .07);
    }
    w.length = 0;
  }

  // ---------------------------------------------------------------- the player's aircraft
  function buildJet() {
    const out = mk(0, M.loops), dl = ctx.createDelay(.05), back = mk(0, out), bus = mk(1, out); bus.connect(dl); dl.connect(back); const J = jet = { out: out.gain, delay: dl.delayTime, back: back.gain };
    const deep = mk(0, bus), lp = bq('lowpass', 200, .7, deep); J.rumble = deep.gain; J.lp = lp.frequency; J.rumbleR = bed('jetRumble', lp); const roar = mk(0, bus), burn = mk(0, bus), whine = mk(0, out); J.roar = roar.gain; J.burn = burn.gain; J.whine = whine.gain; J.roarR = bed('jetRoar', roar); J.burnR = bed('jetBurn', burn); J.whineR = bed('jetTurbine', bq('lowpass', 4200, .5, whine));
    const wind = mk(0, out), wf = bq('bandpass', 700, .8, wind); J.wind = wind.gain; J.windF = wf.frequency; bed('pink', wf); const buf = mk(0, out), bf = bq('bandpass', 240, .9, buf), am = mk(.6, bf), o = ctx.createOscillator(); o.frequency.value = 19; o.connect(mk(.4, am.gain)); o.start(); J.buffet = buf.gain; bed('pink', am, .8);
  }
  function flyJet(s, sim, dt, now) {
    const J = jet, up = s && s.alive !== false && sim.phase !== 'dead' && sim.phase !== 'victory'; glide(J.out, up ? 1 : 0, up ? .25 : .12); if (!up) return;
    const v = num(s.speed, hyp(num(s.vx), num(s.vz))), sp = clamp(v / 17, 0, 1.25), th = clamp(num(s.engine, .35 + sp * .7), 0, 1.5), alt = clamp(num(s.alt, num(s.y, 4)), 0, 14), low = exp(-alt / 2.6), dive = clamp(-num(s.vy) / 5.4, 0, 1.3), boost = s.boosting ? 1 : 0;
    const a = (v - spd0) / max(dt, .02); spd0 = v; slow += (a - slow) * .3; const br = clamp((-slow - 4.5) / 6, 0, 1); brake += (br - brake) * .4;
    if (brake > .3 && now - brakeT > .9) { const q = voice(M.sfx, 3, 1, 0, .05); if (q) { servo(q, now, .24, [190, 120], .06, 760); smp(q, 'latch', now + .2, .16, .7); } brakeT = now; } if (brake > .3) brakeT = max(brakeT, now - .5);
    const hp = num(s.hp, 1) / max(1, num(s.maxHp, 1)), sick = clamp((.42 - hp) / .42, 0, 1), miss = sick && chance(sick * .22) ? R(.35, .8) : 1, wob = sick ? 1 + R(-.05, .03) * sick : 1;
    glide(J.rumble, (.15 + .15 * th) * (.62 + .85 * low) * miss, .08); glide(J.lp, 120 + 130 * th + 60 * low, .12); glide(J.rumbleR, (.72 + .34 * th) * wob, .12); glide(J.roar, (.03 + .075 * sp + .03 * th) * (.8 + .4 * low) * miss, .1); glide(J.roarR, (.75 + .4 * sp) * wob, .12);
    glide(J.whine, .018 + .022 * th + .01 * sick, .1); glide(J.whineR, (.6 + .34 * th + .16 * sp) * wob, .16); glide(J.burn, boost ? .2 : 0, boost ? .05 : .16); glide(J.burnR, .9 + .2 * sp, .15);
    glide(J.wind, .05 * sp * sp + .17 * dive * (.35 + sp) + .02 * clamp(alt / 12, 0, 1), .12); glide(J.windF, 380 + 900 * sp * sp + 700 * dive, .15); glide(J.back, .55 * low, .15); glide(J.delay, .0018 + .0012 * alt, .1); glide(J.buffet, .2 * brake * (.4 + sp) + (s.evadeT > 0 ? .08 : 0), .06);
  }

  // ---------------------------------------------------------------- 20 times per second
  function control(now, dt, sim) {
    ctlN++; const s = sim?.ship; if (s) { here.x = num(s.x, here.x); here.y = num(s.y, here.y); here.z = num(s.z, here.z); }
    const th = sim?.L?.def?.theme || LEVELS[sim?.L?.index ?? sim?.index]?.theme || ''; if (th !== theme) { theme = th; aims.clear(); warned.clear(); machines = []; power = 1; }
    const alt = clamp(num(s?.alt, 4), 0, 14), playing = sim?.phase !== 'dead' && sim?.phase !== 'victory'; let foes = 0;

    if (sim?.units) for (const e of sim.units) {
      if (!e || !Number.isFinite(e.x)) continue; const dx = e.x - here.x, dz = e.z - here.z, d = hyp(dx, dz); if (d > 48 && e !== sim.boss) continue; const c = e.cat || {}, sp = num(e.speed), k = ENGINE[e.kind];
      if (e.falling) { ask('howl', e.id, 'howl', e.x, e.y, e.z, .34, clamp(.62 + num(e.y, 4) * .055, .5, 1.35) * [1.3, 1.1, .85, .6][mass(e)], 1.3); continue; }
      if (e.alive === false || e.wreck > .5) continue; const boss = e === sim.boss || (c.boss && e.kind === 'fortress');
      if (!c.friendly && d < 27) foes += boss ? .5 : (air(e) ? .13 : .06) * (d < 16 ? 1.3 : .8);
      if (k) { const top = num(c.speed, 6) || 1, u = clamp(sp / top, 0, 1.4), fly = air(e); if (boss) ask('boss', e.id, k[0], e.x, e.y, e.z, k[1] * 1.15, k[2] * (.9 + .15 * u) * (1 - .12 * num(e.damage)), 2.2, false); else ask(fly ? 'air' : 'ground', e.id, k[0], e.x, e.y, e.z, k[1] * (fly ? .8 + .3 * u : .4 + .6 * u), k[2] * (fly ? .86 + .18 * u : .75 + .3 * u) * (.97 + .06 * num(e.seed, .5)), k[1] > .4 ? 1.25 : 1); }
      if (d < 15 && e.aim !== undefined) { const p = aims.get(e.id), a = num(e.aim); aims.set(e.id, a); if (p !== undefined && dt > .01) { let q = abs(a - p) % TAU; if (q > Math.PI) q = TAU - q; const w = q / dt; if (w > .3) ask('servo', e.id, 'servo', e.x, e.y, e.z, .1 * clamp(w / 1.5, .3, 1), (.75 + .4 * clamp(w / 3, 0, 1)) * [1.2, 1, .8, .65][mass(e)], .7, false); } }
    }
    if (aims.size > 400) aims.clear();

    let tti = 9, hot = 0;
    if (sim?.missiles) for (const m of sim.missiles) {
      if (!m || m.dead) { if (m) warned.delete(m); continue; } const foe = m.who !== 'player', v = hyp(num(m.vx), num(m.vy), num(m.vz)) || 14; ask('rocket', m.id, 'rocket', m.x, m.y, m.z, (m.kind === 'torpedo' ? .12 : m.kind === 'swarm' ? .2 : .28) * (foe ? 1 : .8), m.kind === 'torpedo' ? .5 : (m.kind === 'swarm' ? 1.3 : foe ? .92 : 1.1), 1);
      if (foe && s && m.kind !== 'torpedo' && (m.target === s || m.target === 'ship' || warned.has(m))) { hot++; tti = min(tti, hyp(m.x - here.x, num(m.y, here.y) - here.y, m.z - here.z) / v); }
    } if (!hot && warned.size) warned.clear();

    if (sim?.beams) for (const b of sim.beams) {
      if (!b) continue; const x = num(b.x0), z = num(b.z0), ex = num(b.x1, x) - x, ez = num(b.z1, z) - z, u = clamp(((here.x - x) * ex + (here.z - z) * ez) / (ex * ex + ez * ez || 1), 0, 1), big = b.kind === 'heavy' ? 1 : 0, id = b.id ?? x + z, was = pools.beam.get(id)?.name === 'laser';
      if (b.on) { const px = x + ex * u, pz = z + ez * u, py = num(b.y0) + (num(b.y1) - num(b.y0)) * u; ask('beam', id, 'laser', px, py, pz, big ? .5 : .32, big ? .66 : 1, 1.2, false); if (!was && now - (last.get('beam' + id) ?? -9) > .3) { last.set('beam' + id, now); const p = place(px, py, pz, 1.2), v = voice(M.sfx, 5, p.att, p.pan, .2, .12, p.lp); if (v) { smp(v, 'zap', now, big ? .7 : .48, big ? .62 : 1); if (big) { sub(v, now, 72, 30, .8, .5); duck(.6, .4); } } } }
      else { const c = clamp(num(b.charge), 0, 1); if (c > .02) ask('beam', id, 'charge', x, b.y0, z, (.05 + .15 * c * c) * (big ? 1.5 : 1), (.5 + 1.2 * c * c) * (big ? .6 : 1), 1.3, false, 1400 + 4000 * c); }
    }
    if (sim?.fields) for (const f of sim.fields) if (f && f.k > .02) { const dx = here.x - f.x, dy = here.y - num(f.y), dz = here.z - f.z, d = hyp(dx, dy, dz) || 1, r = min(1, num(f.r, 4) / d); ask('field', f.id, 'field', f.x + dx * r, num(f.y) + dy * r, f.z + dz * r, .24 * f.k, .7 + .3 * f.k, .7, false); }

    // machinery, fires, mains power: twice per second
    if (ctlN % 10 === 1) { machines.length = 0; fires = null; let n = 0, sum = 0, fd = 20; if (sim?.structs) for (const e of sim.structs) { if (!e) continue; const c = e.cat || {}, d = hyp(e.x - here.x, e.z - here.z); if (d < 70 && (c.machine || c.lamps?.length) && e.power !== undefined) { n++; sum += e.alive === false ? 0 : clamp(num(e.power, 1), 0, 1); } if (d > 24) continue; if (c.machine && e.alive !== false) machines.push(e); else if ((e.heat > .25 && e.wreck > .5) && d < fd) { fires = e; fd = d; } } power += ((n > 3 ? sum / n : 1) - power) * .6; if (sim?.units) for (const e of sim.units) if (e && e.alive === false && !e.falling && e.heat > .25) { const d = hyp(e.x - here.x, e.z - here.z); if (d < fd) { fires = e; fd = d; } } }
    for (const e of machines) { const p = clamp(num(e.power, 1), 0, 1); if (p < .05 || e.alive === false) continue; const k = String(e.kind), m = MAINS.test(k) ? 'mains' : CRANES.test(k) ? 'servo' : 'machine'; ask('mach', e.id, m, e.x, e.y, e.z, (m === 'servo' ? .06 : .13) * p, (.4 + .6 * p) * (m === 'servo' ? .6 : .9 + .2 * num(e.seed, .5)), .62, false); }
    if (fires) ask('fire', fires.id, 'crackle', fires.x, fires.y, fires.z, .22 * clamp(num(fires.heat), 0, 1), 1, .7, false);
    for (const k in POOL) hold(k, dt, now); flyJet(s, sim || {}, dt, now);

    // cockpit warnings
    if (hot && playing) { if (nextWarn < now) nextWarn = now + .01; while (nextWarn < now + .06) { const v = voice(M.sfx, 7, 1, null, .02), u = clamp(tti / 2.6, 0, 1), d = .035 + .05 * u; if (v) blip(v, nextWarn, d, ++warnN & 1 ? 1245 : 1047, .075 + .025 * (1 - u), 2300); nextWarn += .085 + .4 * u; } } else nextWarn = 0;
    const lk = s?.lock; if (lk && lk.e && lk.k > 0 && lk.k < 1 && playing) { if (now >= nextLock) { const v = voice(M.sfx, 4, 1, null, 0); if (v) blip(v, now, .028, 880 + 260 * lk.k, .045, 2200); nextLock = now + .24 - .16 * lk.k; } } else nextLock = 0;
    const hp = s ? num(s.hp, 1) / max(1, num(s.maxHp, 1)) : 1; if (hp < .3 && hp > 0 && playing && sim?.mode !== 'attract') { if (now > nextLow) { nextLow = now + 4 + hp * 8; const v = voice(M.sfx, 5, 1, null, .04); if (v) for (let i = 0; i < 2; i++) blip(v, now + i * .22, .15, [466, 415], .055, 1300); } }

    heat *= exp(-dt / 2.5); let w = min(.72, foes) + min(.3, hot * .16) + heat * .2 + (hp < .35 ? .12 : 0); const boss = !!(sim?.boss && sim.boss.alive !== false); if (boss) w = max(w, .85); if (sim?.phase === 'extract') w = max(w, .35); if (sim?.phase === 'intro') w = min(w, .2); if (!playing) w = 0; threat = clamp(w, 0, 1);
    if (playing) deadT = now; score.setTheme(theme); score.tick(now, threat, boss, playing || now - deadT > 14); amb.tick(now, theme, power, alt);
  }

  // ---------------------------------------------------------------- lifecycle
  const running = () => ready && !muted && !held && (injected || ctx.state === 'running');
  const wake = () => { if (!injected && ctx && !muted && !document.hidden) ctx.resume().catch(() => {}); };
  const sleep = () => { if (ctx && !injected) ctx.suspend().catch(() => {}); };
  const sleepIn = ms => { clearTimeout(sleepT); sleepT = setTimeout(() => { if (muted || held) sleep(); }, ms); };
  const world = (v, tc) => { if (!M) return; const g = M.world.gain, now = ctx.currentTime; g.cancelScheduledValues(now); g.setTargetAtTime(v, now, tc); };
  /** renders the samples in short timer slices (all at once for an offline context); playing begins after the essential ones */
  function prepare() {
    B = Object.create(null); const S = createSamples(rng, ctx), jobs = [];
    for (const name in S.RENDER) { B[name] = []; for (let i = 0; i < S.RENDER[name][0]; i++) jobs.push(() => B[name].push(S.RENDER[name][1](i))); if (name === S.first) jobs.push(() => { M.conv.buffer = S.impulse(1.9); }, () => { buildJet(); const kit = { ctx, bank: B, M, voice, add, gainN, filt, start, tone, nz, smp, env, ramp, steal, R, chance, rng, glide, drop, bus: M.music }; amb = createAmbience(kit); score = createMusic(kit); ready = true; }); }
    let i = 0; const slice = () => { if (!ctx) return; const t = performance.now(); try { do jobs[i++](); while (i < jobs.length && (injected || performance.now() - t < 6)); } catch (e) { fault(e); } if (i < jobs.length) setTimeout(slice, 0); else done = true; }; if (injected) slice(); else setTimeout(slice, 0);
  }
  function enable() {
    try {
      if (!ctx) { if (injected) ctx = opts.context; else { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return false; ctx = new C({ latencyHint: 'interactive' }); document.addEventListener('visibilitychange', onHide = () => { if (document.hidden) sleep(); else if (!held) wake(); }); } buildMixer(); prepare(); }
      setMuted(false); return true;
    } catch (e) { fault(e); return false; }
  }
  function setMuted(m) { muted = m; pending.length = 0; const now = ctx.currentTime, g = M.master.gain; g.cancelScheduledValues(now); g.setTargetAtTime(m ? 0 : 1, now, .03); if (m) sleepIn(300); else { clearTimeout(sleepT); wake(); if (held) sleepIn(120); } }

  return {
    get enabled() { return !!ctx && !muted; },
    get context() { return ctx; },
    /** sound on / off; call it from a click or key press. Returns the new state */
    toggle() { if (ctx && !muted) { setMuted(true); return false; } return enable(); },
    /** freeze every sound while the game is paused; `ui` events are still heard */
    setPaused(v) { v = !!v; if (v === held) return; held = v; pending.length = 0; if (!ctx || muted) return; world(v ? 0 : 1, v ? .012 : .03); if (v) sleepIn(110); else { clearTimeout(sleepT); wake(); } },
    onEvent(ev, sim) {
      if (!ev || !ready || muted) return;
      try { if (ev.type === 'ui') { if (held) { wake(); sleepIn(900); } ui(ev.kind); sweepVoices(ctx.currentTime); } else if (E[ev.type] && !held && pending.length < 300) pending.push(ev); } catch (e) { fault(e); }
    },
    update(dt, t, sim) {
      if (!running()) { pending.length = 0; return; }
      try { const now = ctx.currentTime, s = sim?.ship; if (s) { here.x = num(s.x, here.x); here.y = num(s.y, here.y); here.z = num(s.z, here.z); } acc += clamp(num(dt), 0, .25); flush(sim, now); if (now < nextCtl) return; nextCtl = now + .047; sweepVoices(now); const d = acc; acc = 0; control(now, d, sim); } catch (e) { pending.length = 0; fault(e); }
    },
    /** for tests: size of the live graph */
    stats() { let nodes = amb ? amb.nodes : 0, chains = 0; for (const v of voices) nodes += v.nodes.length; for (const v of dying) nodes += v.nodes.length; for (const k in pools) for (const c of pools[k].values()) { chains++; nodes += c.nodes.length; } return { ready, done, voices: voices.length, dying: dying.length, chains, nodes, threat, level: score?.level ?? 0, theme: amb?.theme || '', power, faults, dropped, types: Object.keys(E) }; },
    dispose() { clearTimeout(sleepT); if (onHide) document.removeEventListener('visibilitychange', onHide); if (ctx) { for (const v of [...voices, ...dying]) drop(v); for (const k in pools) { for (const c of pools[k].values()) drop(c); pools[k].clear(); } amb?.dispose(); M.master.disconnect(); if (!injected) ctx.close().catch(() => {}); } ctx = amb = score = jet = onHide = null; ready = false; voices = []; dying = []; },
  };
}
