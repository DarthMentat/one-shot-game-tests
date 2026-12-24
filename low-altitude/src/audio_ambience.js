// The sound of each battlefield: a bed of slowly moving noise and tones, machinery that runs on mains power, and single sounds in the distance.
import { TAU, clamp } from './data.js';

// wet = reverb; spots: [name, min s, max s, needs power]
const THEMES = {
  __proto__: null,
  port: { wet: .8, spots: [['lap', 1.4, 4], ['lap', 2, 6], ['clank', 6, 18, 1], ['foghorn', 28, 60], ['groan', 14, 34], ['steam', 9, 24, 1], ['crane', 12, 30, 1]] },
  desert: { wet: .6, spots: [['gust', 6, 16], ['clank', 16, 40, 1], ['steam', 14, 34, 1], ['groan', 30, 70]] },
  snow: { wet: .75, spots: [['gust', 5, 13], ['cable', 9, 24], ['crane', 20, 44, 1], ['ice', 16, 40]] },
  flood: { wet: .8, spots: [['drip', .8, 3], ['lap', 1.5, 4], ['groan', 12, 30], ['steam', 12, 30, 1], ['thunder', 24, 60], ['clank', 14, 36, 1]] },
  city: { wet: 1.1, spots: [['artillery', 5, 15], ['artillery', 9, 26], ['siren', 26, 60], ['groan', 20, 48], ['drip', 2, 6], ['distantGun', 6, 18]] },
  sea: { wet: .7, spots: [['wave', 3, 7], ['wave', 4, 9], ['thunder', 12, 34], ['gust', 5, 13], ['groan', 12, 30], ['foghorn', 50, 110]] },
  terminus: { wet: 1, spots: [['relay', 4, 13, 1], ['surge', 8, 20, 1], ['arc', 7, 20, 1], ['crane', 10, 26, 1], ['artillery', 20, 50], ['steam', 12, 30, 1]] },
};

export function createAmbience({ ctx, bank: B, M, voice, add, gainN, filt, start, tone, nz, smp, env, ramp, R, chance, rng, glide, drop }) {
  let bed = null, power = 1; const old = [];

  function build(theme) {
    const T = THEMES[theme], now = ctx.currentTime, v = { nodes: [], src: [], end: Infinity, theme, spots: [] }; v.out = add(v, ctx.createGain()); v.out.gain.setValueAtTime(0, now); v.out.gain.linearRampToValueAtTime(1, now + 2.5); v.out.connect(M.amb);
    v.air = gainN(v, 1, v.out); v.mach = gainN(v, power, v.out); v.droop = [];
    const O = (type, f, g, to) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.type = type; o.frequency.value = f; o.connect(gainN(v, g, to)); o.start(); if (to === v.mach || to._mach) v.droop.push(o.detune); };
    const N = (name, type, f, q, g, rate = 1, to = v.air) => { const s = add(v, ctx.createBufferSource()), b = B[name][0]; v.src.push(s); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const e = gainN(v, g, to), fl = filt(v, type, f, q, e); s.connect(fl); s.start(now, rng.next() * b.duration); return { e: e.gain, f: fl.frequency }; };
    const LFO = (f, depth, param) => { const o = add(v, ctx.createOscillator()); v.src.push(o); o.frequency.value = f * R(.9, 1.1); o.connect(gainN(v, depth, param)); o.start(); };
    const mach = (type, f, q, g) => { const e = gainN(v, g, v.mach), l = filt(v, type, f, q, e); l._mach = true; return l; };
    if (theme === 'port') { const a = N('pink', 'bandpass', 480, .8, .1); LFO(.19, .06, a.e); LFO(.12, 170, a.f); const b = N('brown', 'bandpass', 170, 1, .22); LFO(.27, .13, b.e); N('pink', 'highpass', 2600, .4, .012); const l = mach('lowpass', 260, .8, .06); O('sawtooth', 49.5, .6, l); O('sawtooth', 58.7, .35, l); N('machine', 'lowpass', 900, .5, .1, .8, v.mach); }
    if (theme === 'desert') { const a = N('pink', 'bandpass', 420, 1.6, .16); LFO(.07, 170, a.f); LFO(.053, .09, a.e); const b = N('pink', 'bandpass', 980, 5, .07); LFO(.09, 330, b.f); LFO(.066, .05, b.e); const c = N('white', 'highpass', 4200, .4, .006); LFO(.08, .004, c.e); N('machine', 'lowpass', 700, .5, .07, .62, v.mach); const l = mach('lowpass', 210, .8, .04); O('sawtooth', 43.6, .6, l); }
    if (theme === 'snow') { const a = N('pink', 'bandpass', 300, 2, .2); LFO(.061, 130, a.f); LFO(.047, .11, a.e); const b = N('pink', 'bandpass', 1250, 9, .1); LFO(.083, 380, b.f); LFO(.057, .07, b.e); const c = N('pink', 'bandpass', 640, 12, .12); LFO(.05, 150, c.f); LFO(.071, .09, c.e); const l = mach('lowpass', 420, .8, .035); O('sawtooth', 50, .5, l); O('sine', 100, .6, l); O('sine', 200.3, .3, l); }
    if (theme === 'flood') { const a = N('pink', 'highpass', 1700, .4, .042); LFO(.05, .013, a.e); N('patter', 'highpass', 500, .4, .085); const w = N('pink', 'bandpass', 360, .7, .13); LFO(.15, .05, w.e); LFO(.09, 90, w.f); N('brown', 'lowpass', 160, .7, .12); N('machine', 'lowpass', 760, .5, .09, .72, v.mach); const l = mach('lowpass', 240, .8, .04); O('sawtooth', 46.2, .6, l); }
    if (theme === 'city') { const a = N('brown', 'bandpass', 120, .8, .3); LFO(.05, 45, a.f); LFO(.067, .13, a.e); N('pink', 'highpass', 1900, .4, .022); N('patter', 'highpass', 700, .4, .04, .9); const w = N('pink', 'bandpass', 330, 3, .1); LFO(.045, 120, w.f); LFO(.08, .055, w.e); N('crackle', 'lowpass', 1500, .5, .04, .8); const l = mach('lowpass', 520, .8, .03); O('sine', 100, .6, l); O('sawtooth', 50, .3, l); O('sine', 300, .1, l); }
    if (theme === 'sea') { const a = N('brown', 'bandpass', 150, .8, .4); LFO(.11, .2, a.e); LFO(.075, 50, a.f); const b = N('pink', 'bandpass', 620, .7, .14); LFO(.11, .07, b.e); LFO(.17, 180, b.f); const g = N('pink', 'bandpass', 900, 5, .09); LFO(.07, 360, g.f); LFO(.09, .06, g.e); const r = N('pink', 'highpass', 2100, .4, .034); LFO(.06, .018, r.e); const l = mach('lowpass', 180, .9, .05); O('sawtooth', 41.4, .6, l); O('sawtooth', 41.9, .5, l); }
    if (theme === 'terminus') { const l = mach('lowpass', 700, .7, .06), t = gainN(v, .7, l); t._mach = true; for (const [f, g] of [[55, .6], [55.35, .5], [110.4, .3], [164.9, .22], [277.6, .07]]) O('sine', f, g, t); LFO(.13, .25, t.gain); const s = mach('bandpass', 880, 3, .016); O('sawtooth', 110, .5, s); O('sawtooth', 110.7, .5, s); LFO(.09, 330, s.frequency); N('field', 'lowpass', 1400, .5, .05, 1, v.mach); N('machine', 'lowpass', 1100, .5, .05, 1.1, v.mach); const w = N('pink', 'bandpass', 260, 1.2, .13); LFO(.06, 90, w.f); LFO(.05, .05, w.e); N('brown', 'lowpass', 110, .7, .16); }
    for (const [name, a, b, pw] of T.spots) v.spots.push({ name, a, b, pw, next: now + R(a * .4, b * .8) }); return v;
  }
  function fade(sec) { if (!bed) return; const now = ctx.currentTime, g = bed.out.gain, x = g.value; g.cancelScheduledValues(now); g.setValueAtTime(x, now); g.linearRampToValueAtTime(0, now + sec); bed.end = now + sec + .05; for (const s of bed.src) s.stop(bed.end); old.push(bed); bed = null; }

  const spot = (g, pan, wet, dry = true) => voice(dry ? M.amb : null, 0, g, R(-pan, pan), wet);
  const SPOT = {
    __proto__: null,
    lap(t) { const v = spot(R(.4, 1), .8, .2); if (!v) return; const d = R(.7, 1.5); nz(v, 'pink', t, d, 'bandpass', [300, R(650, 1000), 340], 1.1, .22, d * .35); for (let i = 0; i < 3; i++) { const f = R(170, 420); tone(v, 'sine', t + d * R(.3, .8), R(.06, .13), [f, f * R(1.4, 2)], R(.015, .04), .03); } },
    wave(t) { const v = spot(R(.6, 1), .8, .25); if (!v) return; const d = R(2.2, 4); nz(v, 'brown', t, d, 'lowpass', [110, 420, 160], .6, .7, d * .4); nz(v, 'pink', t + d * .25, d * .8, 'bandpass', [500, 1500, 700], .6, .3, d * .22); },
    gust(t) { const v = spot(R(.5, 1), .7, .3); if (!v) return; const d = R(2.5, 5), f = R(380, 700); nz(v, 'pink', t, d, 'bandpass', [f, f * R(1.4, 1.9), f * .8], 4, .4, d * .45); nz(v, 'pink', t, d, 'bandpass', [250, 420, 220], .9, .3, d * .4); },
    cable(t) { const v = spot(R(.4, 1), .8, .6); if (!v) return; const d = R(2, 4), f = R(420, 640); for (const k of [1, 1.498, 2.01]) nz(v, 'pink', t, d, 'bandpass', [f * k, f * k * R(1.02, 1.08), f * k * .97], 45, .9 / k, d * .4); },
    ice(t) { const v = spot(R(.4, 1), .8, .9); if (!v) return; smp(v, 'groan', t, .12, R(.45, .6), 500); smp(v, 'crunch', t + R(.3, 1), .06, R(.6, .8), 900); },
    drip(t) { const v = spot(R(.3, 1), .9, .6); if (!v) return; for (let i = rng.int(1, 3); i > 0; i--) { const f = R(500, 1100), a = t + R(0, .5); tone(v, 'sine', a, .06, [f, f * 1.6], .035, .004); } },
    clank(t) { const v = spot(R(.4, 1), .8, .8, false); if (!v) return; const p = R(.45, .8); smp(v, 'clank', t, .3, p, 1400); if (chance(.5)) smp(v, 'clank', t + R(.2, .6), .12, p * 1.05, 1100); if (chance(.4)) smp(v, 'hull', t, .18, .7, 500); },
    crane(t) { const v = spot(R(.4, 1), .8, .6); if (!v) return; const d = R(1.4, 3.2), e = gainN(v, 0, filt(v, 'lowpass', 800, .5, v.out)); env(e.gain, t, d, .09, .2, d * .6); const s = ctx.createBufferSource(); s.buffer = B.servo[0]; s.loop = true; ramp(s.playbackRate, t, d, [.5, .8, .78, .5]); s.connect(e); start(v, s, t, d); smp(v, 'clank', t + d * .9, .1, .6, 1000); },
    groan(t) { const v = spot(R(.4, 1), .7, .9, false); if (v) smp(v, 'groan', t, .3, R(.5, .8), 700); },
    foghorn(t) { const v = spot(R(.6, 1), .6, .8); if (!v) return; const lp = filt(v, 'lowpass', 330, .9, v.out); for (let i = 0; i < 2; i++) for (const [k, g] of [[1, .1], [1.005, .08], [1.5, .03]]) tone(v, 'sawtooth', t + i * 3.1, 2.3, [73 * k, 71.5 * k, 69 * k], g, .35, { to: lp, hold: 1.2 }); },
    steam(t) { const v = spot(R(.4, 1), .8, .4); if (!v) return; const d = R(.7, 2.2); nz(v, 'pink', t, d, 'bandpass', [2300, 1500], .6, .12, .05, { hold: d * .5 }); },
    siren(t) { const v = spot(R(.5, 1), .7, .8); if (!v) return; const lp = filt(v, 'lowpass', 720, .6, v.out), e = gainN(v, 0, lp); env(e.gain, t, 9, 1, 2, 4); tone(v, 'sawtooth', t, 9, [210, 395, 405, 240, 390, 400, 190], .03, 1, { to: e, hold: 7 }); tone(v, 'triangle', t, 9, [211, 397, 406, 241, 391, 402, 191], .045, 1, { to: e, hold: 7 }); },
    artillery(t) { const v = spot(R(.5, 1), .8, .4); if (!v) return; let at = t; for (let i = rng.int(1, 4); i > 0; i--) { smp(v, 'boom1', at, .42, R(.5, .7), R(170, 320)); at += R(.35, 1.3); } },
    distantGun(t) { const v = spot(R(.4, 1), .85, .6); if (!v) return; const p = R(.7, .9), dt = R(.09, .14); for (let i = rng.int(3, 8); i > 0; i--) smp(v, 'flak', t + i * dt, .09 * R(.7, 1), p, 480); },
    thunder(t) { const v = spot(R(.5, 1), .7, .5); if (!v) return; smp(v, 'boom2', t, .3, .42, 420); nz(v, 'brown', t, R(3, 5), 'lowpass', [260, 120, 70], .6, .9, .15, { hold: 1 }); },
    relay(t) { const v = spot(R(.4, 1), .85, .7); if (!v) return; let at = t; for (let i = rng.int(2, 6); i > 0; i--) { smp(v, 'latch', at, .09, R(.6, .85), 2200); at += R(.05, .16); } },
    surge(t) { const v = spot(R(.5, 1), .6, .6); if (!v) return; const d = R(2.5, 4.5), lp = filt(v, 'lowpass', 900, .7, v.out), f = chance(.5) ? 82.4 : 110; for (const [k, g] of [[1, .1], [1.502, .06], [3.01, .02]]) tone(v, 'sawtooth', t, d, [f * k * .97, f * k, f * k * .985], g, d * .45, { to: lp }); },
    arc(t) { const v = spot(R(.4, 1), .85, .5); if (v) smp(v, 'arc', t, .1, R(.7, 1.1), 3200); },
  };

  return {
    get theme() { return bed?.theme || ''; }, get nodes() { let n = bed ? bed.nodes.length : 0; for (const v of old) n += v.nodes.length; return n; }, fade,
    /** pw = how much of the battlefield still has power, alt = height of the player */
    tick(now, theme, pw, alt) {
      for (let i = old.length - 1; i >= 0; i--) if (now > old[i].end + .03) { drop(old[i]); old.splice(i, 1); }
      if (theme !== (bed?.theme || '')) { fade(2.5); if (THEMES[theme] && B.patter?.length && B.machine?.length && B.field?.length && B.crackle?.length) { power = pw; bed = build(theme); glide(M.rev.gain, THEMES[theme].wet, 1.2); } } if (!bed) return;
      power = pw; const h = clamp(alt / 12, 0, 1); glide(bed.mach.gain, pw * pw * (1 - h * .45), .7); glide(bed.air.gain, .8 + h * .35, .6); for (const d of bed.droop) glide(d, (pw - 1) * 900, .9);
      for (const s of bed.spots) if (now >= s.next) { s.next = now + R(s.a, s.b); if (!s.pw || chance(pw)) SPOT[s.name](now + .01); }
    },
    dispose() { for (const v of [...old, ...(bed ? [bed] : [])]) drop(v); old.length = 0; bed = null; },
  };
}
