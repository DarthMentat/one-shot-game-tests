// Browser side of the audio test (bundled + driven by t_audio_run.mjs): renders createAudio() through OfflineAudioContexts.
import { createAudio } from '../src/audio.js';
import { LEVELS, RNG } from '../src/data.js';
const SR = 48000;

// independent bookkeeping of the live graph: every node with an outgoing connection
const linked = new Set(), con = AudioNode.prototype.connect, dis = AudioNode.prototype.disconnect; let ctxCount = 0;
AudioNode.prototype.connect = function (...a) { linked.add(this); return con.apply(this, a); };
AudioNode.prototype.disconnect = function (...a) { linked.delete(this); return dis.apply(this, a); };
const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(o) { super(o); ctxCount++; } };

const base = { x: 0, y: 0, z: 0 };
const E = (type, o = {}, name = type) => ({ name, ev: { type, ...base, ...o } });
const EVENTS = [
  E('step', { surface: 'concrete' }, 'step/concrete'), E('step', { surface: 'metal', run: true }, 'step/metal'), E('step', { surface: 'water' }, 'step/water'),
  E('swing', { combo: 1 }, 'swing/1'), E('swing', { combo: 2 }, 'swing/2'), E('swing', { combo: 3 }, 'swing/3'), E('hit', { kind: 'subject' }, 'hit/light'), E('hit', { kind: 'subject', heavy: true }, 'hit/heavy'), E('hit', { kind: 'subject', heavy: true, killed: true }, 'hit/killed'),
  E('blocked'), E('playerHit', { dmg: 10 }), E('dodge'), E('flareSwing', { r: 2 }), E('kill', { kind: 'subject', r: .42 }, 'kill/subject'), E('kill', { kind: 'vermin', r: .3 }, 'kill/vermin'), E('kill', { kind: 'amorph', r: .62 }, 'kill/amorph'),
  E('split', { r: .6 }), ...['vermin', 'subject', 'amorph', 'boss'].map(k => E('squeal', { kind: k }, 'squeal/' + k)), ...['vermin', 'subject', 'amorph', 'boss'].map(k => E('enemySwing', { kind: k }, 'enemySwing/' + k)),
  E('hop'), E('land', { r: .62 }), E('slam', { r: 3 }), E('chargeHit'), E('acidLand', { r: .6 }), E('shoot'), E('credit', { amount: 5 }), E('med'), E('inject'), E('locker'), E('keySpawn'), E('key'),
  E('doorOpen', { kind: 'room' }, 'doorOpen/room'), E('doorOpen', { kind: 'stair' }, 'doorOpen/stair'), E('doorClose'), E('unlock'), ...['health', 'blade', 'flare'].map(w => E('buy', { what: w }, 'buy/' + w)), E('stationOn'),
  E('plateWarn'), E('plateOn'), E('sawHit'), E('zap'), E('ascend'), E('levelStart', { index: 0 }), E('death'), E('escape'), E('bossDie'),
];

function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let i = 0; i < n; i += l) for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), q = i + k + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[i + k] - x; im[q] = im[i + k] - y; re[i + k] += x; im[i + k] += y; } } }
function analyse(buf, from = 0) {
  const a = buf.getChannelData(0), b = buf.getChannelData(1), sr = buf.sampleRate, s0 = Math.floor(from * sr); let peak = 0, nan = 0, clip = 0, end = s0, sum = 0;
  for (let i = s0; i < a.length; i++) { const m = Math.max(Math.abs(a[i]), Math.abs(b[i])); if (!(m < 1e9)) { nan++; continue; } if (m > peak) peak = m; if (m > .8) clip++; }
  for (let i = s0; i < a.length; i++) if (Math.max(Math.abs(a[i]), Math.abs(b[i])) > peak * .02) end = i;
  for (let i = s0; i <= end; i++) sum += (a[i] * a[i] + b[i] * b[i]) / 2;
  let st = 0, loud = 0; const w = Math.floor(.05 * sr); for (let i = s0; i < a.length; i++) { st += a[i] * a[i] + b[i] * b[i]; if (i >= s0 + w) st -= a[i - w] * a[i - w] + b[i - w] * b[i - w]; if (st > loud) loud = st; }
  const N = 4096, pw = new Float64Array(N / 2); for (let p = s0; p + N <= Math.max(end, s0 + N) && p + N <= a.length; p += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (a[p + i] + b[p + i]) * .5 * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let i = 1; i < N / 2; i++) pw[i] += re[i] * re[i] + im[i] * im[i]; }
  let e = 0, c = 0, hi = 0, lo = 0; for (let i = 1; i < N / 2; i++) { const f = i * sr / N; e += pw[i]; c += pw[i] * f; if (f > 5000) hi += pw[i]; if (f < 150) lo += pw[i]; }
  return { peak, rms: Math.sqrt(sum / Math.max(1, end - s0)), loud: Math.sqrt(loud / 2 / w), nan, hot: clip / sr, dur: (end - s0) / sr, centroid: c / (e || 1), hi: hi / (e || 1), lo: lo / (e || 1) };
}
function pack(buf) { const a = buf.getChannelData(0), b = buf.getChannelData(1), o = new Int16Array(a.length * 2); for (let i = 0; i < a.length; i++) { o[2 * i] = a[i] * 32767; o[2 * i + 1] = b[i] * 32767; } const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }
const mkSim = (idx, o = {}) => ({ level: { def: LEVELS[idx] }, t: 0, phase: 'play', enemies: [], player: { x: 0, y: 0, z: 0, hp: 80, maxHp: 100, state: 'move', flareBoost: 0 }, ...o });

// render `sec` seconds calling step(audio, now, dt) every 1/hz s
async function run(sec, hz, seed, step) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * SR), SR), a = createAudio({ context: ctx, seed }); await a.enable();
  for (let i = 1; i < sec * hz - 1; i++) ctx.suspend(i / hz).then(() => { try { step(a, ctx.currentTime, 1 / hz, i); } catch (e) { console.error(e.stack); } ctx.resume(); });
  const buf = await ctx.startRendering(); return { buf, a };
}

window.T = {
  names: EVENTS.map(e => e.name),
  covered() { const a = createAudio(), t = a.stats().types; return t.filter(x => !EVENTS.some(e => e.ev.type === x)); },
  async event(i, seed = 7, raw = false) { const { buf } = await run(9, 30, seed, (a, t, dt, n) => { if (n === 1) a.onEvent(EVENTS[i].ev, null); if (n > 1) a.update(dt, t, null); }); return { name: EVENTS[i].name, ...analyse(buf), raw: raw ? pack(buf) : null }; },
  async pan() { // screen right = +x-z
    const o = []; for (const [x, z] of [[4, -4], [-4, 4], [5, 5], [30, -30]]) { const { buf } = await run(1, 30, 3, (a, t, dt, n) => { if (n === 1) a.onEvent({ type: 'blocked', x, y: 0, z }, { player: { x: 0, z: 0 }, enemies: [] }); }); const r = c => Math.sqrt(buf.getChannelData(c).reduce((s, v) => s + v * v, 0) / buf.length); o.push([r(0), r(1)]); } return o;
  },
  async ambient(idx, sec = 24, o = {}, raw = false) { const sim = mkSim(idx, o); const { buf, a } = await run(sec, 30, 5 + idx, (a, t, dt) => a.update(dt, t, sim)); return { name: LEVELS[idx].label + ' ' + LEVELS[idx].theme + (o.phase ? '/' + o.phase : '') + (o.tag || ''), ...analyse(buf, 5), ambient: a.stats().ambient, combat: a.stats().combat, raw: raw ? pack(buf) : null }; },
  // plausible fight, for mix balance
  async fight(idx, raw = false) {
    const sim = mkSim(idx), r = new RNG(4); sim.enemies = [0, 1, 2].map(i => ({ kind: ['subject', 'vermin', 'amorph'][i], x: 2 + i, z: 1 - i, hp: 5, aware: true, state: 'chase' })); let ns = 0, nw = 1, c = 0;
    const { buf } = await run(20, 30, 9, (a, t, dt) => { if (t > 8) { sim.enemies.length = 0; } if (t < 8 && t > ns) { a.onEvent({ type: 'step', surface: 'metal', run: true, x: 0, z: 0 }, sim); ns = t + .3; } if (t < 8 && t > nw) { c = c % 3 + 1; const ev = (type, o) => a.onEvent({ type, x: r.range(-2, 2), z: r.range(-2, 2), ...o }, sim); ev('swing', { combo: c }); ev('hit', { kind: 'subject', heavy: c === 3 }); if (c === 3) { ev('kill', { kind: 'subject', r: .42 }); ev('credit', {}); } if (r.chance(.4)) ev('squeal', { kind: r.pick(['subject', 'vermin', 'amorph']) }); nw = t + .5; } sim.player.flareBoost = t > 6 && t < 6.8 ? 1 : 0; a.update(dt, t, sim); });
    return { name: 'fight ' + LEVELS[idx].label, ...analyse(buf), raw: raw ? pack(buf) : null };
  },
  async soak(sec = 300) {
    const start = linked.size, sim = mkSim(0), r = new RNG(99), types = EVENTS.map(e => e.ev), log = []; let nl = 25, maxV = 0, maxN = 0, base = 0; const surv = [];
    const t0 = performance.now(), { buf, a } = await run(sec, 20, 21, (a, t, dt, n) => {
      const quiet = t > sec - 14; // last seconds: silence => graph must return to its idle size
      if (n === 1) { a.update(dt, t, null); base = linked.size - start; }
      if (t > nl && !quiet) { nl += 25; sim.level = { def: LEVELS[r.int(0, 9)] }; sim.phase = r.chance(.15) ? 'escaped' : 'play'; }
      if (!quiet) { const k = r.int(0, 4); for (let i = 0; i < k; i++) a.onEvent({ ...r.pick(types), x: r.range(-12, 12), z: r.range(-12, 12) }, sim); sim.enemies = r.chance(.5) ? [{ kind: r.pick(['boss', 'vermin']), x: 3, z: 1, hp: 4, aware: true, state: 'chase' }] : []; sim.player.flareBoost = r.next(); }
      if (quiet && t > sec - 13.5) { a.update(dt, t, null); } else a.update(dt, t, sim);
      const s = a.stats(); maxV = Math.max(maxV, s.voices); maxN = Math.max(maxN, linked.size - start); surv.push(linked.size - start); if (n % (20 * 30) === 0) log.push([Math.round(t), s.voices, s.dying, linked.size - start]);
    });
    const mean = (x, y) => { const s = surv.slice(Math.floor(surv.length * x), Math.floor(surv.length * y)); return s.reduce((p, c) => p + c, 0) / s.length; };
    return { ...analyse(buf), base, final: linked.size - start, maxVoices: maxV, maxNodes: maxN, meanEarly: mean(.1, .35), meanLate: mean(.68, .93), log, renderS: (performance.now() - t0) / 1000 };
  },
  fuzz() { // malformed input must neither throw nor create a context
    const bad = [null, undefined, {}, { type: 'nope' }, { type: 'toString' }, { type: '__proto__' }], a = createAudio(), sims = [null, undefined, {}, { player: null, enemies: null, level: null }, { player: {}, enemies: [null, {}], level: {} }, { player: { x: NaN }, level: { def: { theme: 'zzz' } } }]; let n = 0;
    const feed = au => { for (const s of sims) { for (const b of bad) au.onEvent(b, s); for (const e of EVENTS) { au.onEvent({ type: e.ev.type }, s); au.onEvent({ type: e.ev.type, x: NaN, z: Infinity, r: 'x', combo: 99, kind: 7 }, s); n += 2; } au.update(.016, 1, s); au.update(undefined, undefined, s); } };
    feed(a); return { n, ctxCount, enabled: a.enabled, feed: async () => { const b = createAudio({ context: new OfflineAudioContext(2, SR, SR), seed: 1 }); await b.enable(); feed(b); } };
  },
  async fuzzLive() { const o = { b: null }; const ctx = new OfflineAudioContext(2, SR * 2, SR), f = this.fuzz(); await f.feed(); return f.n; },
  live: null,
  startLive() { this.live = createAudio(); return ctxCount; },
  async enableLive() { const t = performance.now(), p = this.live.enable(), sync = performance.now() - t, en = this.live.enabled; const ok = await p; return { ok, sync, en, state: this.live.context.state, ctxCount }; },
  unity() { // small-signal gain of the master chain, relative to a bare gain
    return (async () => { const out = []; for (const [th, k, ra, at, re] of [[-18, 14, 3.5, .006, .2], [-4, 3, 20, .001, .09]]) { const c = new OfflineAudioContext(1, SR, SR), o = c.createOscillator(), g = c.createGain(), d = c.createDynamicsCompressor(); g.gain.value = .02; d.threshold.value = th; d.knee.value = k; d.ratio.value = ra; d.attack.value = at; d.release.value = re; o.connect(g); g.connect(d); d.connect(c.destination); o.start(); const x = (await c.startRendering()).getChannelData(0); let m = 0; for (let i = SR / 2; i < SR; i++) m = Math.max(m, Math.abs(x[i])); out.push(m / .02); } return out; })();
  },
};
document.addEventListener('click', () => { window.liveResult = window.T.enableLive(); });
