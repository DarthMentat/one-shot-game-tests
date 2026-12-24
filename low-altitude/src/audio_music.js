// The score: slow pads and single notes while nothing happens; a muted pulse, drums and low brass come in one after another as the
// threat rises, and leave again. Every battlefield has its own key, chords, tempo and rhythm. Driven 20 times per second by audio.js.
import { clamp } from './data.js';

/** recorded pitches of the instruments (midi) */
const REF = { __proto__: null, pad: [45, 57], glass: [57, 69], brass: [38], bass: [33], ting: [62, 74] };
// key = root (midi); chords: [bass, [pad tones]] in semitones above the root; pulse and drum: threat from which a step sounds (0 = never), low = notes of the pulse on accents
const SCORE = {
  __proto__: null,
  port: { key: 38, bpm: 84, lead: 'pad', lp: 640, chords: [[0, [12, 19, 27]], [-4, [15, 20, 24]], [-7, [12, 17, 20]], [-5, [14, 17, 24]]], pulse: [.2, 0, 0, .55, 0, 0, .3, 0, .2, 0, 0, .55, 0, .75, .4, 0], drum: [.5, 0, 0, 0, 0, 0, .7, 0, 0, 0, .55, 0, 0, 0, 0, .85], tones: [24, 26, 27, 31, 34] },
  desert: { key: 40, bpm: 92, lead: 'pad', lp: 720, chords: [[0, [12, 19, 24]], [1, [12, 17, 20]], [0, [10, 14, 19]], [-2, [10, 14, 17]]], pulse: [.2, 0, .6, .35, 0, .7, .3, 0, .2, 0, .6, .35, 0, .5, 0, .75], drum: [.5, 0, 0, .65, 0, 0, .55, 0, 0, 0, .75, 0, .6, 0, 0, .8], tones: [24, 25, 29, 31, 34] },
  snow: { key: 35, bpm: 76, lead: 'glass', lp: 900, chords: [[0, [19, 24, 26]], [-4, [15, 19, 27]], [3, [15, 22, 26]], [-5, [14, 19, 24]]], pulse: [.2, 0, 0, 0, .4, 0, 0, .7, .3, 0, 0, 0, .4, 0, .6, 0], drum: [.5, 0, 0, 0, 0, 0, 0, 0, .7, 0, 0, .8, 0, 0, 0, 0], tones: [26, 31, 34, 36, 38] },
  flood: { key: 36, bpm: 80, lead: 'pad', lp: 560, chords: [[0, [12, 19, 27]], [-7, [12, 17, 21]], [0, [12, 18, 27]], [-2, [10, 17, 22]]], pulse: [.2, 0, 0, .4, 0, .6, 0, 0, .3, 0, 0, .4, 0, 0, .7, 0], drum: [.5, 0, 0, 0, 0, .75, 0, 0, .6, 0, 0, 0, 0, 0, .8, 0], tones: [24, 26, 27, 30, 33] },
  city: { key: 41, bpm: 88, lead: 'pad', lp: 600, chords: [[0, [12, 15, 19]], [1, [8, 13, 17]], [-4, [12, 15, 20]], [-5, [7, 12, 14]]], pulse: [.2, 0, .45, 0, .3, 0, .6, .7, .2, 0, .45, 0, .3, .75, .6, 0], drum: [.5, 0, 0, 0, .8, 0, .6, 0, .55, 0, 0, 0, .8, 0, 0, .7], tones: [19, 20, 24, 25, 27] },
  sea: { key: 43, bpm: 96, lead: 'pad', lp: 560, bar: 12, chords: [[0, [7, 12, 15]], [-4, [8, 12, 15]], [-7, [5, 12, 20]], [-5, [7, 10, 14]]], pulse: [.2, 0, .6, .4, 0, .7, .25, 0, .6, .4, .75, 0], drum: [.5, 0, 0, 0, .75, 0, .55, 0, 0, .65, 0, .8], tones: [19, 22, 24, 26, 27] },
  terminus: { key: 37, bpm: 100, lead: 'glass', lp: 820, chords: [[0, [12, 19, 23]], [1, [13, 17, 20]], [-4, [15, 20, 26]], [0, [12, 18, 22]]], pulse: [.18, .6, 0, .35, 0, .5, .3, 0, .18, .6, 0, .35, .7, 0, .3, .8], drum: [.5, 0, 0, 0, 0, 0, .6, .8, 0, 0, .55, 0, 0, .75, 0, 0], tones: [23, 24, 30, 31, 35] },
};

export function createMusic({ ctx, bank: B, voice, gainN, filt, start, tone, smp, steal, R, chance, bus }) {
  let S = null, theme = '', next = 0, step = 0, bars = 0, held = [], hushed = 0, level = 0, chord = 0, seen = 0;

  /** one note of an instrument; with `dur` it is held (looped) between a slow attack and release */
  function note(v, name, t, m, g, o = {}) {
    const refs = REF[name], set = B[name]; if (!set) return; let i = 0; for (let k = 1; k < refs.length; k++) if (Math.abs(refs[k] - m) < Math.abs(refs[i] - m)) i = k;
    const b = set[refs.length > 1 ? i : Math.floor(R(0, set.length - .001))], r = Math.pow(2, (m - refs[i]) / 12), s = ctx.createBufferSource(); if (!b) return; let to = o.to || v.out; if (o.lp) to = filt(v, 'lowpass', o.lp, .4, to);
    s.buffer = b; s.playbackRate.value = r; const e = gainN(v, o.dur ? 0 : g, to), p = e.gain; s.connect(e); if (!o.dur) { start(v, s, t, b.duration / r + .01); return; }
    const a = o.a ?? .5, hold = Math.max(a, o.dur), rel = o.rel ?? .8; s.loop = true; p.setValueAtTime(0, t); p.linearRampToValueAtTime(g, t + a); p.setValueAtTime(g, t + hold); p.linearRampToValueAtTime(0, t + hold + rel); start(v, s, t, hold + rel + .02, R(0, b.duration * .9));
  }
  const low = m => m < 32 ? m + 12 : m, get = (prio, wet) => voice(bus, prio, 1, null, wet), root = () => (S || SCORE.port).key;
  function hush(sec) { const now = ctx.currentTime; for (const v of held) if (v.end > now + sec) steal(v, now, sec); held.length = 0; }

  function harmony(t, len, th) {
    held = held.filter(v => v.end > t); const v = get(6, .35); if (!v) return; held.push(v); const [b, c] = S.chords[chord % S.chords.length], k = S.key, lp = S.lp * (1 + th * 1.3), g = .026 + .018 * th; v.out.gain.value = 1;
    note(v, 'pad', t, low(k + b), g * 1.25, { dur: len, a: 2.2, rel: 2.6, lp: 380 + 420 * th }); c.forEach((m, i) => note(v, S.lead, t + i * .25, k + m, g * (S.lead === 'glass' ? .62 : .8) * (1 - i * .12), { dur: len - .3, a: 2.4, rel: 2.8, lp }));
    if (th > .6) note(v, 'pad', t, k + 13, g * .7 * th, { dur: len, a: 3, rel: 1.5, lp: 900 }); // the half step above the root rubs
  }

  /** the notes of short motifs: [instrument, seconds, semitones above the root, level, held seconds] */
  const MOTIF = {
    __proto__: null,
    objective: [['bass', 0, 0, .3], ['brass', 0, 0, .11], ['ting', .02, 24, .05], ['brass', .34, 7, .11], ['ting', .36, 31, .05], ['brass', .68, 14, .12], ['ting', .7, 38, .045], ['pad', 0, 12, .05, 1.6], ['pad', .34, 19, .045, 1.5], ['pad', .68, 26, .045, 1.6]],
    allDone: [['bass', 0, 0, .34], ['brass', 0, 0, .13], ['brass', .5, 7, .12], ['brass', 1, 10, .12], ['brass', 1.5, 14, .13], ['brass', 2.2, 12, .13], ['bass', 2.2, -5, .3], ['brass', 2.2, 7, .1], ['pad', 0, 12, .055, 4], ['pad', .5, 19, .05, 3.8], ['pad', 1.5, 26, .05, 3], ['pad', 2.2, 16, .05, 2.6], ['ting', 2.2, 36, .05], ['ting', 2.6, 43, .035]],
    victory: [['bass', 0, 0, .34], ['brass', 0, 0, .13], ['brass', .7, 7, .13], ['brass', 1.4, 12, .13], ['brass', 2.1, 16, .14], ['brass', 3.2, 14, .13], ['bass', 3.2, -5, .32], ['brass', 4.3, 12, .14], ['brass', 4.3, 0, .14], ['bass', 4.3, 0, .34], ['pad', 0, 12, .06, 3], ['pad', 0, 19, .05, 7], ['pad', 2.1, 16, .055, 5], ['pad', 3.2, 23, .04, 1], ['pad', 4.3, 24, .055, 4], ['ting', 4.3, 36, .06], ['ting', 4.8, 43, .045], ['ting', 5.3, 48, .035]],
    dead: [['brass', 0, 3, .13], ['brass', .9, 2, .12], ['brass', 1.8, 0, .13], ['brass', 1.8, -5, .1], ['pad', 0, 15, .055, 1], ['pad', .9, 14, .055, 1], ['pad', 1.8, 12, .06, 3.4], ['pad', 1.8, 0, .07, 3.6], ['bass', 1.8, 0, .3]],
    boss: [['brass', 0, 0, .2], ['brass', 0, -5, .13], ['bass', 0, 0, .4], ['brass', 1.1, 1, .2], ['brass', 1.1, -4, .13], ['bass', 1.1, 1, .36], ['brass', 2.2, 0, .22], ['brass', 2.2, 6, .1], ['bass', 2.2, 0, .4], ['pad', 0, 12, .06, 4.5], ['pad', 0, 13, .05, 4.5], ['pad', 1.1, 18, .045, 3.4]],
    start: [['brass', 0, 0, .12], ['pad', 0, 12, .05, 3], ['pad', .2, 19, .045, 3], ['ting', 1.2, 24, .04], ['bass', 0, 0, .25]],
    open: [['brass', 0, 7, .09], ['brass', .4, 12, .1], ['ting', .4, 31, .045], ['ting', .8, 36, .045], ['pad', 0, 19, .045, 2]],
  };

  return {
    get theme() { return theme; }, get level() { return level; }, hush,
    setTheme(name) { if (name === theme) return; theme = SCORE[name] ? name : ''; S = SCORE[theme] || null; hush(2.5); step = bars = chord = 0; next = ctx.currentTime + 1.5; },
    /** a short phrase in the key of the battlefield; the running score steps back for `rest` seconds */
    motif(name, t, rest = 3) { const M = MOTIF[name], v = M && voice(bus, 8, 1.15, null, .4); if (!v) return; hush(.8); hushed = t + rest; const k = root(); for (const [i, at, m, g, dur] of M) note(v, i, t + at, i === 'bass' || i === 'brass' ? low(k + m) : k + m, g, dur ? { dur, a: .5, rel: 1.8, lp: 1300 } : i === 'brass' ? { lp: 1500 } : {}); },
    tick(now, threat, boss, on) {
      level += (threat - level) * (threat > level ? .035 : .006); if (!S || !B.pad || !B.ting) return; if (!on) { next = Math.max(next, now + .5); return; } if (next < now - .2) next = now + .05;
      while (next < now + .14) {
        const n = S.bar || 16, d = 60 / S.bpm / 4 * (n === 12 ? 1.3333 : 1), t = Math.max(next, now + .005), i = step % n, th = clamp(level, 0, 1), k = S.key, quiet = t < hushed;
        if (i === 0) { const every = th > .45 ? 2 : 3; if (bars - seen >= every || !held.length || seen > bars) { chord = bars ? chord + 1 : 0; seen = bars; if (!quiet) harmony(t, d * n * every, th); else held.length = 0; } bars++; }
        if (!quiet) {
          const p = S.pulse[i], b = S.chords[chord % S.chords.length][0]; if (p && th > p * .9) { const v = get(3, .06), g = clamp((th - p * .9) * 4, .2, 1) * (i % 4 ? .75 : 1); if (v) { note(v, 'bass', t, low(k + b) + (p > .6 ? 12 : 0), .17 * g * (.6 + .5 * th), { lp: 300 + 900 * th }); } }
          const q = S.drum[i]; if (q && th > q) { const v = get(3, .2); if (v) smp(v, 'tom', t, .2 * (.55 + .6 * th) * (i ? .75 : 1), R(.97, 1.03) * (i % 8 > 4 ? 1.22 : 1)); }
          if (th > .55 && i % 2 === 0 && chance(.75)) { const v = get(1, .1); if (v) smp(v, 'tick', t, .035 * th * (i % 4 ? 1 : .6), R(.95, 1.05)); }
          if (boss && i === 0 && bars % 2) { const v = get(5, .3), m = [0, 1, 0, -2][(bars >> 1) % 4]; if (v) { note(v, 'brass', t, low(k + m), .12, { lp: 900 }); note(v, 'brass', t, low(k + m) + 7 - (m === 1 ? 1 : 0), .06, { lp: 900 }); } }
          if (th < .3 && i % 4 === 2 && chance(.055)) { const v = get(2, .8), m = S.tones[Math.floor(R(0, S.tones.length - .001))]; if (v) { note(v, 'ting', t, k + m, .035 * R(.6, 1), { lp: 2400 }); if (chance(.35)) note(v, 'ting', t + d * 3, k + S.tones[0], .02, { lp: 2000 }); } }
        }
        step++; next += d;
      }
    },
  };
}
