// The music: one original theme in a slow three. In the dark only a drone and single notes; every lamp and machine lets more of the
// theme through, and at dawn it is played once in full. createMusic(kit) is driven by audio.js.
import { hz } from './audio_samples.js';
import { clamp } from './data.js';

/** semitones of each district against D */
export const KEY = { __proto__: null, docks: 0, foundry: -2, oldtown: 3, market: 5, gardens: -5, railway: 2, observatory: 0 };
/** [bass, chord, melody as midi, beats, ...] */
const THEME = [
  [38, [62, 66, 69], [66, 1, 69, 1, 74, 1]], [37, [61, 64, 69], [73, 1.5, 71, .5, 69, 1]], [35, [62, 66, 71], [71, 1, 74, 1, 78, 1]], [43, [62, 67, 71], [76, 1.5, 74, .5, 71, 1]],
  [42, [62, 66, 69], [69, 1, 74, 1, 78, 1]], [40, [64, 67, 71], [79, 1.5, 78, .5, 76, 1]], [33, [61, 67, 69], [74, 1, 76, 1, 73, 1]], [38, [62, 66, 69], [74, 3]],
];
const DARK = [62, 65, 69, 72, 74, 77], BEAT = 1.5, REF = { __proto__: null, box: [74, 86], ting: [62, 74, 86], note: [62, 74], chime: [62], hourBell: [45], reed: [50, 62], strings: [38, 50] };

export function createMusic({ ctx, bank, voice, gainN, filt, start, tone, steal, R, chance, glide, bus }) {
  const B = bank; let next = 0, n = 0, rest = 0, key = 0, theme = '', mode = 'play', playing = [], lead = 'box', chord = THEME[0], last = 0;

  /** one note of an instrument at a midi pitch; with `dur` it is held (looped) between a slow attack and release */
  function note(v, name, t, m, g, o = {}) {
    const refs = REF[name]; let i = 0; for (let k = 1; k < refs.length; k++) if (Math.abs(refs[k] - m) < Math.abs(refs[i] - m)) i = k;
    const b = B[name][i], r = Math.pow(2, (m - refs[i]) / 12), s = ctx.createBufferSource(); let to = o.to || v.out; if (o.lp) to = filt(v, 'lowpass', o.lp, .4, to); s.buffer = b; s.playbackRate.value = r; const e = gainN(v, o.dur ? 0 : g, to); s.connect(e);
    if (!o.dur) { start(v, s, t, b.duration / r + .01); return; }
    const a = o.a ?? .5, rel = o.rel ?? .8, p = e.gain; s.loop = true; p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); p.setValueAtTime(g, t + Math.max(a, o.dur)); p.linearRampToValueAtTime(0, t + Math.max(a, o.dur) + rel); start(v, s, t, Math.max(a, o.dur) + rel + .02, R(0, b.duration * .9));
  }
  const low = m => m < 33 ? m + 12 : m;
  const hold = (prio = 5, wet = .3) => { const v = voice(bus, prio, 1, null, wet); if (v) playing.push(v); return v; };
  function hush(sec) { const now = ctx.currentTime; for (const v of playing) if (v.end > now + sec) steal(v, now, sec); playing = []; }

  /** one bar of the city at night; p = how much of the district works again, c = of the city, th = threat */
  function bar(t, p, c, th) {
    const v = hold(); if (!v) return; playing = playing.filter(q => q.end > t); const dark = p < .1, len = BEAT * 3, calm = 1 - clamp(th * 1.6, 0, 1), i = n % 8, k = key; chord = dark ? THEME[0] : THEME[i];
    if (i === 0) lead = p < .35 ? 'box' : chance(.45) ? 'reed' : chance(.4) ? 'ting' : 'box';
    note(v, 'strings', t, low(chord[0] + k), .034 + .014 * p, { dur: len, a: 1.8, rel: 2.2, lp: 520 + 700 * p });
    if (dark || n % 2) note(v, 'strings', t + .2, 45 + k, .024, { dur: len, a: 2, rel: 2.4, lp: 620 });
    if (th > .35) { note(v, 'strings', t, 51 + k, .03 * th, { dur: len, a: 2, rel: 1.5, lp: 900 }); note(v, 'strings', t + .3, 50 + k, .025 * th, { dur: len, a: 2, rel: 1.5, lp: 900 }); }
    if (rest > 0) { rest--; n++; return; }
    if (dark) { if (chance(.55) && calm > .3) note(v, chance(.6) ? 'box' : 'ting', t + BEAT * R(.2, 2), DARK[Math.floor(R(0, 5.99))] + k, .045 * calm * R(.7, 1)); }
    else {
      const voices = p > .6 ? 3 : p > .3 ? 2 : 1, g = (.012 + .012 * p) * (.5 + .5 * calm); for (let j = 0; j < voices; j++) note(v, 'reed', t + j * .12, chord[1][(j + i) % 3] - 12 + k, g, { dur: len - .4, a: 1.1, rel: 1.6, lp: 900 + 900 * p });
      let at = 0; const many = clamp(.15 + p * .9 + c * .2, 0, 1) * calm; for (let j = 0; j < chord[2].length; j += 2) { const m = chord[2][j] + k, b = chord[2][j + 1]; if (chance(many)) { if (lead === 'reed') note(v, 'reed', t + at * BEAT, m, .024, { dur: b * BEAT * .9, a: .16, rel: .5, lp: 2200 }); else note(v, lead, t + at * BEAT + R(0, .03), m, (lead === 'box' ? .055 : .05) * R(.75, 1)); } at += b; }
      if (p > .75 && chance(.5)) chord[1].forEach((m, j) => note(v, 'box', t + BEAT * (1.5 + j * .5), m + 12 + k, .02));
    }
    n++; if (n % 8 === 0) rest = 2 + Math.floor(R(0, 3) * (1.4 - p));
  }

  /** the whole theme, once: ends about 25 s after t */
  function full(t) {
    const q = .8, v = hold(8, .35), w = hold(8, .5), x = hold(8, .6); if (!v || !w || !x) return; for (const y of [v, w, x]) y.out.gain.value = 1.3;
    THEME.forEach(([b, c, mel], i) => {
      const s = t + i * q * 3, l = i === 7 ? 6 : q * 3, up = i < 5 ? .75 + i * .08 : 1.1 - (i - 4) * .1; note(v, 'strings', s, low(b), .13 * up, { dur: l, a: i ? .35 : .9, rel: .9 + (i === 7 ? 4 : 0), lp: 1100 }); note(v, 'strings', s, low(b) + 12, .06 * up, { dur: l, a: .5, rel: .9 + (i === 7 ? 4 : 0), lp: 1500 });
      c.forEach((m, j) => { note(v, 'reed', s + j * .03, m - (j === 2 ? 12 : 0), .026 * up, { dur: l - .1, a: .3, rel: .5 + (i === 7 ? 4 : 0), lp: 1900 }); if (i % 2 || i > 3) note(w, 'box', s + q * (.5 + j), m + 12, .03 * up); });
      let at = 0; for (let j = 0; j < mel.length; j += 2) { const d = mel[j + 1] * q, h = s + at * q; note(w, 'reed', h, mel[j], .05 * up, { dur: d * .93 + (i === 7 ? 2 : 0), a: .07, rel: i === 7 ? 3 : .22, lp: 2600 }); if (i > 1) note(w, 'strings', h, mel[j] - 12, .04 * up, { dur: d, a: .12, rel: .4, lp: 1700 }); note(x, 'ting', h, mel[j] + (i > 3 ? 12 : 0), .06 * up); at += mel[j + 1]; }
      if (i % 2 === 0) note(x, 'chime', s, i === 2 ? 59 : i === 4 ? 66 : 62, .1 * up); if (i === 7) { note(x, 'hourBell', s, 38, .1); [62, 69, 74, 78, 86].forEach((m, j) => note(x, 'ting', s + .5 + j * .28, m, .05)); note(x, 'chime', s + 2.4, 69, .045); note(x, 'chime', s + 4.8, 74, .03); }
    });
  }

  return {
    note, hush, get mode() { return mode; }, get key() { return key; },
    /** the n-th note (from 0) of the chord of this moment, rising */
    tone(i, k = key) { const c = [...chord[1]].sort((a, b) => a - b); return c[i % 3] + 12 * Math.floor(i / 3) + k; },
    district(name) { if (name === theme) return; theme = name; key = KEY[name] ?? 0; n = 0; rest = 1; chord = THEME[0]; if (mode === 'play') { hush(3); next = ctx.currentTime + 1.2; } },
    /** back to the first bar and to the tonic: a street is lit, a finale begins */
    home() { n = 0; rest = 0; chord = THEME[0]; },
    reset() { hush(1.5); mode = 'play'; n = 0; rest = 1; next = ctx.currentTime + 1; },
    /** the drone turns into one long rising breath on the dominant */
    dawn() { hush(4); mode = 'dawn'; key = 0; const t = ctx.currentTime + .05, v = hold(8, .4); if (!v) return; note(v, 'strings', t, 33, .13, { dur: 4.4, a: 3.8, rel: 1.4, lp: 800 }); note(v, 'strings', t, 45, .09, { dur: 4.4, a: 4, rel: 1.4, lp: 1200 }); [57, 62, 64, 69].forEach((m, i) => note(v, 'reed', t + i * .8, m, .035, { dur: 4.4 - i * .8, a: 2.2, rel: 1, lp: 1700 })); [69, 74, 76, 81].forEach((m, i) => note(v, 'ting', t + 2.2 + i * .6, m, .035)); tone(v, 'sine', t, 4.6, hz(33), .05, 3.6); },
    sunrise() { if (mode !== 'dawn') hush(1); mode = 'full'; key = 0; next = ctx.currentTime + 27; n = 0; full(ctx.currentTime + .05); },
    /** the light goes out: the same notes, falling */
    lost() { hush(1.6); mode = 'lost'; const t = ctx.currentTime + .1, k = key, v = hold(8, .6); if (!v) return; const lp = filt(v, 'lowpass', 1500, .4, v.out); lp.frequency.setValueAtTime(1500, t); lp.frequency.exponentialRampToValueAtTime(260, t + 9); [74, 72, 69, 65, 64, 62].forEach((m, i) => { note(v, 'ting', t + .5 + i * .85, m + k, .07 * (1 - i * .09), { to: lp }); note(v, 'reed', t + .6 + i * .85, m - 12 + k, .035 * (1 - i * .08), { dur: .9, a: .3, rel: 1.4, to: lp }); }); note(v, 'strings', t, 38 + k, .1, { dur: 7, a: 1.2, rel: 3, to: lp }); note(v, 'strings', t + 2.5, 41 + k, .035, { dur: 4, a: 1.5, rel: 2.5, to: lp }); note(v, 'note', t + 7.4, 62 + k, .05, { to: lp }); },
    /** called 20 times per second */
    tick(now, sim, th) {
      const phase = sim?.phase, L = sim?.level; if (!L) return; if (mode === 'dawn' && phase === 'play' || mode === 'lost' && phase !== 'lost' || mode === 'full' && phase !== 'dawn' && phase !== 'won') this.reset(); last += (th - last) * .1; const f = L.finale, busy = f?.state === 'run';
      glide(bus.gain, phase === 'won' ? .7 : phase === 'advance' ? .8 : busy && mode === 'play' ? .55 : 1, 1.5); if (mode === 'dawn' || mode === 'lost' || now < next - .15) return;
      const t = Math.max(now + .02, next), p = Number.isFinite(sim.progress) ? sim.progress : 0; next = t + BEAT * 3; bar(t, mode === 'full' ? .5 : p, clamp((Number(sim.district) || 0) / 7, 0, 1), last);
    },
  };
}
