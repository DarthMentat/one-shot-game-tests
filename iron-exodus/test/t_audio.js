// Browser side of the audio test (bundled + driven by t_audio_run.mjs): renders createAudio() through OfflineAudioContexts.
import { createAudio } from '../src/audio.js';
import { LEVELS, RNG } from '../src/data.js';
import { Sim } from '../src/sim.js';
const SR = 48000;

// independent bookkeeping: every node with an outgoing connection, and every real AudioContext ever constructed
const linked = new Set(), con = AudioNode.prototype.connect, dis = AudioNode.prototype.disconnect; let ctxCount = 0;
AudioNode.prototype.connect = function (...a) { linked.add(this); return con.apply(this, a); };
AudioNode.prototype.disconnect = function (...a) { linked.delete(this); return dis.apply(this, a); };
const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(o) { super(o); ctxCount++; } };

const E = (type, o = {}, tag = '') => ({ name: type + (tag && '/' + tag), ev: { type, x: 0, y: 0, z: 0, ...o } });
const kinds = (type, list, key = 'kind', o = {}) => list.map(k => E(type, { [key]: k, ...o }, k));
const EVENTS = [
  ...kinds('step', ['asphalt', 'concrete', 'metal', 'water'], 'surface', { left: true }), ...kinds('estep', ['walker', 'boss']), E('dash'), ...[1, 2, 3].map(c => E('swing', { combo: c }, c)), E('pulse', { r: 4 }), E('disrupted', { kind: 'drone' }), E('repair'), E('repair', { station: true }, 'station'),
  E('shot', { owner: 'player', kind: 'round' }, 'round'), E('shot', { owner: 'player', kind: 'round', last: true }, 'round+last'), ...kinds('shot', ['shell', 'bolt', 'mortar', 'rocket'], 'kind', { owner: 'enemy' }),
  E('hit', { kind: 'walker' }, 'round'), E('hit', { kind: 'drone' }, 'round-drone'), E('hit', { kind: 'walker', blade: true }, 'blade'), E('hit', { kind: 'walker', blade: true, heavy: true }, 'blade-heavy'), E('hit', { kind: 'boss', blade: true, killed: true }, 'boss-dying'),
  E('blocked', { blade: true }, 'blade'), E('blocked', { blade: false }, 'round'), E('blocked', { blade: true, broken: true }, 'broken'), E('ricochet', { mat: 'metal', kind: 'round' }, 'metal'), E('ricochet', { mat: 'stone', kind: 'round' }, 'stone'), E('ricochet', { mat: 'stone', kind: 'shell' }, 'shell'), E('ricochet', { mat: 'metal', kind: 'bolt' }, 'bolt'),
  E('explode', { r: 1.2, kind: 'mortar' }, 'mortar'), E('explode', { r: 1.2, kind: 'turret' }, 'turret'), E('explode', { r: 2.3, kind: 'drums' }, 'drums'), E('playerHit', { dmg: 1 }), E('playerHit', { dmg: 3, low: true }, 'low-hp'), E('death'), ...kinds('kill', ['walker', 'drone', 'support', 'bit', 'boss']), ...kinds('release', ['bit', 'drone']),
  E('key'), E('keySpawn'), E('supply'), E('stationOn'), ...kinds('buy', ['armor', 'weapon', 'light'], 'what'), E('unlock'), E('doorOpen'), E('barricadeHit', { blade: true }), E('barricadeHit', { blade: false }, 'round'), E('barricadeBreak'), E('salvage', { kind: 'salvage' }), E('salvage', { kind: 'cell' }, 'cell'), E('kit'),
  E('plateWarn'), E('plateOn'), E('zap'), E('jetWarn'), E('jetOn'), E('burn'), E('turretWarn'), E('turretDie'), ...kinds('alert', ['walker', 'drone', 'support', 'bit', 'boss']), E('drone', { dart: true }, 'dart'), E('drone', { dart: false }, 'shoot'), E('ram'), E('enemySwing', { kind: 'walker', wind: true }, 'wind'), E('enemySwing', { kind: 'walker' }), ...kinds('lock', ['walker', 'support']),
  ...kinds('bossTell', ['slam', 'charge', 'rocket', 'burst', 'beam', 'deploy'], 'what'), E('slam', { r: 2.5 }), E('charge'), E('chargeHit'), E('beam'), E('bossDie', { variant: 0 }), ...kinds('reinforce', ['drone', 'walker']), E('advance'), E('levelStart', { index: 0 }), E('shipInbound'), E('shipLand'), E('shipBoard'), E('shipLift'), E('escape'),
];

// ---------------------------------------------------------------- analysis
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const a = -2 * Math.PI / l; for (let k = 0; k < l / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = 0; i < n; i += l) { const q = i + k + l / 2, x = re[q] * c - im[q] * s, y = re[q] * s + im[q] * c; re[q] = re[i + k] - x; im[q] = im[i + k] - y; re[i + k] += x; im[i + k] += y; } } } }
function spectrum(m, at, N) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (m[at + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); const p = new Float64Array(N / 2); for (let i = 1; i < N / 2; i++) p[i] = re[i] ** 2 + im[i] ** 2; return p; }
const band = (p, a, b) => { const df = SR / 2 / p.length; let s = 0; for (let i = 1; i < p.length; i++) if (i * df >= a && i * df < b) s += p[i]; return s; };
/** integrated loudness, ITU-R BS.1770 (48 kHz) */
function lufs(buf) {
  const bl = SR * .4, hop = SR * .1, n = buf.length, pw = new Float64Array(Math.max(1, Math.floor((n - bl) / hop) + 1));
  for (let c = 0; c < 2; c++) { const x = buf.getChannelData(c), o = new Float64Array(n + 1); let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0; for (let i = 0; i < n; i++) { const v = x[i], y = 1.53512485958697 * v - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - .73248077421585 * b2; a2 = a1; a1 = v; b2 = b1; b1 = y; const z = y - 2 * c1 + c2 + 1.99004745483398 * d1 - .99007225036621 * d2; c2 = c1; c1 = y; d2 = d1; d1 = z; o[i + 1] = o[i] + z * z; } for (let k = 0; k < pw.length; k++) pw[k] += (o[Math.min(n, k * hop + bl)] - o[k * hop]) / bl; }
  const L = v => -.691 + 10 * Math.log10(v + 1e-12), mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length), g = [...pw].filter(v => L(v) > -70), th = L(mean(g)) - 10; return L(mean(g.filter(v => L(v) > th)));
}
function analyse(buf, from = 0) {
  const a = buf.getChannelData(0), b = buf.getChannelData(1), n = a.length, s0 = Math.floor(from * SR), m = new Float32Array(n); let peak = 0, nan = 0, dc = 0, sum = 0, end = s0, at = -1;
  for (let i = s0; i < n; i++) { const v = Math.max(Math.abs(a[i]), Math.abs(b[i])); if (!(v < 1e9)) { nan++; continue; } if (v > peak) peak = v; m[i] = (a[i] + b[i]) / 2; } for (let i = s0; i < n; i++) if (Math.max(Math.abs(a[i]), Math.abs(b[i])) > peak * .01) { end = i; if (at < 0) at = i; }
  for (let i = s0; i <= end; i++) { sum += (a[i] ** 2 + b[i] ** 2) / 2; dc += m[i]; } const len = Math.max(1, end - at);
  let t70 = at; while (t70 < end && Math.abs(m[t70]) < peak * .6) t70++; // attack: first audible sample to 60 % of the peak
  const N = 4096, P = new Float64Array(N / 2); for (let p = Math.max(0, at - N / 4); p < end; p += N / 2) { const q = spectrum(m, p, N); for (let i = 0; i < P.length; i++) P[i] += q[i]; } let e = 0, c = 0; for (let i = 1; i < P.length; i++) { e += P[i]; c += P[i] * i * SR / N; } e ||= 1;
  const sub = (t, n) => { const q = spectrum(m, at + Math.floor(t * SR), n), df = SR / n; let s = 0, w = 0; for (let i = Math.ceil(20 / df); i * df < 150; i++) { s += q[i]; w += q[i] * i * df; } return w / (s || 1); }; // centre of the low band at a moment
  return { peak, rms: Math.sqrt(sum / Math.max(1, end - s0)), dc: Math.abs(dc / len), nan, dur: len / SR, attack: (t70 - at) / SR * 1000, centroid: c / e, b45: band(P, 40, 95) / e, lo: band(P, 20, 150) / e, mid: band(P, 250, 2500) / e, hi: band(P, 5000, 24000) / e, sub0: sub(0, 4096), sub1: sub(.3, 8192), lufs: lufs(buf) };
}
/** waveform envelope + log-frequency spectrogram */
function draw(g, x0, y0, w, h, name, buf, sec) {
  const a = buf.getChannelData(0), b = buf.getChannelData(1), n = Math.floor(sec * SR), m = new Float32Array(n), N = 2048, top = 26, eh = 44, img = g.createImageData(w, h - top - eh); for (let i = 0; i < n; i++) m[i] = (a[i] + b[i]) / 2;
  g.fillStyle = '#ddd'; g.fillText(`${name}  ${sec.toFixed(2)}s`, x0 + 4, y0 + 15); g.fillStyle = '#7bd'; for (let x = 0; x < w; x++) { let p = 0; for (let i = Math.floor(x / w * n); i < (x + 1) / w * n; i++) p = Math.max(p, Math.abs(m[i])); g.fillRect(x0 + x, y0 + top + eh / 2 - p * eh / 2, 1, Math.max(1, p * eh)); }
  const H = img.height; for (let x = 0; x < w; x++) { const p = spectrum(m, Math.floor(x / w * n) - N / 4, N); for (let y = 0; y < H; y++) { const f = 30 * Math.pow(16000 / 30, 1 - y / H), k = f / SR * N, i = Math.floor(k), v = p[i] * (1 - k + i) + (p[i + 1] || 0) * (k - i), d = Math.max(0, Math.min(1, (10 * Math.log10(v + 1e-9) + 32) / 75)), o = (y * w + x) * 4; img.data[o] = 255 * Math.min(1, d * 1.8); img.data[o + 1] = 255 * Math.max(0, d * 1.7 - .6); img.data[o + 2] = 255 * Math.max(d < .5 ? d : 1 - d, d * 3 - 2); img.data[o + 3] = 255; } } g.putImageData(img, x0, y0 + top + eh);
  g.fillStyle = '#5a5'; for (const f of [60, 250, 1000, 4000]) { const y = y0 + top + eh + H * (1 - Math.log(f / 30) / Math.log(16000 / 30)); g.fillRect(x0, y, 5, 1); g.fillText(f, x0 + 7, y + 4); }
}

// ---------------------------------------------------------------- rendering
const mkSim = (idx, o = {}) => ({ level: { def: LEVELS[idx], lamps: [] }, district: idx, t: 0, phase: 'play', enemies: [], ship: null, player: { x: 0, z: 0, hp: 8, maxHp: 10, state: 'move', p: 0, spd: 0, gait: 0, aim: 0, pulse: 0, upg: { light: 0 } }, ...o });
/** renders `sec` seconds, calling step(audio, now, dt, frame) hz times per second */
async function run(sec, hz, seed, step) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * SR), SR), a = createAudio({ context: ctx, seed, debug: true }); await a.enable();
  for (let i = 1; i < sec * hz - 1; i++) ctx.suspend(i / hz).then(() => { try { step(a, ctx.currentTime, 1 / hz, i); } catch (e) { console.error(e.stack); } ctx.resume(); });
  const buf = await ctx.startRendering(); if (a.stats().faults) console.error('audio faults: ' + a.stats().faults); return { buf, a };
}
const one = (i, seed, sec = 8) => run(sec, 30, seed, (a, t, dt, n) => { const e = EVENTS[i].ev; if (n === 1) a.onEvent(e, e.low ? { player: { x: 0, z: 0, hp: 2, maxHp: 10 } } : null); });
const CASES = { // states that drive the continuous sounds
  walk: s => { s.player.spd = 3.65; s.player.gait += 3.65 / 30; }, torso: (s, t) => { s.player.aim = Math.sin(t * 2) * 1.4; }, hum: s => { s.player.upg.light = 4; }, fire: s => { s.level.lamps = [{ kind: 'fire', x: 1.5, z: 0 }]; },
  drone: (s, t) => { s.enemies = [{ id: 1, seed: 5, kind: 'drone', x: 2 + Math.sin(t), z: 1, spd: 3 + 2 * Math.sin(t), aware: true, state: 'prowl' }]; }, 'drone-disrupted': s => { s.enemies = [{ id: 1, seed: 5, kind: 'drone', x: 2, z: 1, spd: 3, aware: true, state: 'recoil' }]; },
  boss: s => { s.enemies = [{ id: 2, kind: 'boss', variant: 0, x: 4, z: 0, spd: 1.5, aware: true, state: 'chase' }]; }, beam: s => { s.enemies = [{ id: 2, kind: 'boss', variant: 1, x: 4, z: 0, spd: 0, aware: true, state: 'beam' }]; },
  'ship-inbound': (s, t) => { s.ship = { x: 3, z: 0, y: Math.max(0, 16 - t * 3), phase: 'inbound', t }; }, 'ship-landed': (s, t) => { s.ship = { x: 3, z: 0, y: 0, phase: 'landed', t }; }, 'ship-liftoff': (s, t) => { s.ship = { x: 0, z: 0, y: t * 2.5, phase: 'liftoff', t }; s.player.hidden = true; },
};

window.T = {
  names: EVENTS.map(e => e.name), cases: Object.keys(CASES), themes: LEVELS.map(l => l.theme),
  covered() { return createAudio().stats().types.filter(x => !EVENTS.some(e => e.ev.type === x)); },
  async event(i, seed = 7) { return { name: EVENTS[i].name, ...analyse((await one(i, seed)).buf) }; },
  async sheet(filter, seed = 7, cols = 5) { // PNG of every matching event / case / district
    const f = filter.split(','), ok = n => f.some(q => n.includes(q)), list = []; for (let i = 0; i < EVENTS.length; i++) if (ok(EVENTS[i].name)) { const { buf } = await one(i, seed); list.push([EVENTS[i].name, buf, Math.min(5, Math.max(.35, analyse(buf).dur * 1.05 + .034))]); }
    for (const c of this.cases) if (ok('case:' + c)) list.push([c, (await this.loop(c, true)), 5]); for (let i = 0; i < 6; i++) if (ok('bed:' + LEVELS[i].theme)) list.push([LEVELS[i].theme, (await this.bed(i, 40, true)), 40]);
    const w = 380, h = 300, cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * Math.ceil(list.length / cols); const g = cv.getContext('2d'); g.font = '13px sans-serif'; g.fillRect(0, 0, cv.width, cv.height); list.forEach(([n, b, s], i) => draw(g, i % cols * w, Math.floor(i / cols) * h, w - 8, h - 6, n, b, s)); return cv.toDataURL('image/png');
  },
  async bed(i, sec = 30, raw = false) { const sim = mkSim(i); sim.player.hidden = true; const { buf, a } = await run(sec, 30, 5 + i, (a, t, dt) => a.update(dt, t, sim)); return raw ? buf : { name: 'bed ' + LEVELS[i].theme, ...analyse(buf, 4), ambient: a.stats().ambient }; },
  async loop(c, raw = false) { const sim = mkSim(0, { level: { def: {}, lamps: [] } }), { buf, a } = await run(5, 30, 3, (a, t, dt) => { CASES[c](sim, t); a.update(dt, t, sim); }); return raw ? buf : { name: 'loop ' + c, ...analyse(buf, .5), loops: a.stats().loops }; },
  async pan() { const o = []; for (const [x, z] of [[4, -4], [-4, 4], [5, 5], [20, -20]]) { const { buf } = await run(1, 30, 3, (a, t, dt, n) => { if (n === 1) a.onEvent({ type: 'blocked', blade: true, x, y: 0, z }, { player: { x: 0, z: 0 }, enemies: [] }); }), r = c => Math.sqrt(buf.getChannelData(c).reduce((s, v) => s + v * v, 0) / buf.length); o.push([r(0), r(1)]); } return o; },
  /** repeated identical events must not produce identical audio */
  async variety(i) { const c = []; let k = 0; const { buf } = await run(12 * .5 + 1, 20, 11, (a, t, dt, n) => { if (n % 10 === 1 && k++ < 12) a.onEvent(EVENTS[i].ev, null); }), x = buf.getChannelData(0); for (let j = 0; j < 12; j++) { const s = Math.floor((j * .5 + .05) * SR); const p = spectrum(x, s, 8192), e = band(p, 20, 20000); let q = 0; for (let y = 1; y < p.length; y++) q += p[y] * y * SR / 8192; c.push([q / e, Math.sqrt(e)]); } const sd = j => { const v = c.map(q => q[j]), m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; }; return [sd(0), sd(1)]; },
  async simRun(sec, seed = 5, lv = 0) {
    const sim = new Sim(seed); sim.startLevel = lv; sim.newRun(); const start = linked.size; let maxV = 0, sumV = 0, maxN = 0, n = 0, jsMs = 0, worst = 0;
    const hz = 60, t0 = performance.now(), { buf, a } = await run(sec, hz, 21, (a, t, dt) => { sim.step(dt); const q = performance.now(); for (const e of sim.events) a.onEvent(e, sim); sim.events.length = 0; a.update(dt, sim.t, sim); const d = performance.now() - q; jsMs += d; worst = Math.max(worst, d); const s = a.stats(); maxV = Math.max(maxV, s.voices); sumV += s.voices; n++; maxN = Math.max(maxN, linked.size - start); }), wall = performance.now() - t0; // wall also contains the simulation and 60 context switches per second
    return { name: `sim L${lv}`, ...analyse(buf), maxVoices: maxV, meanVoices: sumV / n, maxNodes: maxN, wall: wall / 1000 / sec, jsPerFrame: jsMs / n, jsWorst: worst };
  },
  async soak(sec = 200) {
    const start = linked.size, sim = mkSim(0), r = new RNG(99); let base = 0, maxV = 0, nl = 25; const surv = [];
    const { buf } = await run(sec, 20, 21, (a, t, dt, n) => {
      const quiet = t > sec - 16; if (n === 1) { a.update(dt, t, null); base = linked.size - start; } if (t > nl && !quiet) { nl += 25; sim.level = { def: LEVELS[r.int(0, 5)], lamps: [] }; }
      if (!quiet) { for (let i = r.int(0, 5); i > 0; i--) a.onEvent({ ...r.pick(EVENTS).ev, x: r.range(-10, 10), z: r.range(-10, 10) }, sim); r.pick(Object.values(CASES))(sim, t % 5); } a.update(dt, t, quiet ? null : sim); maxV = Math.max(maxV, a.stats().voices); surv.push(linked.size - start);
      if (n === Math.floor(sec * 20) - 3) this.fin = linked.size - start;
    }), mean = (x, y) => { const s = surv.slice(Math.floor(surv.length * x), Math.floor(surv.length * y)); return s.reduce((p, c) => p + c, 0) / s.length; };
    return { name: 'soak', ...analyse(buf), base, final: this.fin, maxVoices: maxV, early: mean(.1, .4), late: mean(.6, .9) };
  },
  async fuzz() { // malformed input: silent no-op before enable(), never a throw, and no internal fault after it
    const bad = [null, undefined, {}, { type: 'nope' }, { type: 'toString' }, { type: '__proto__' }, { type: 'constructor' }], sims = [null, undefined, {}, { player: null, enemies: null, level: null }, { player: {}, enemies: [null, {}, { kind: 'boss', state: 'beam' }, { kind: 'drone' }], level: {}, ship: {} }, { player: { x: NaN, aim: 'q' }, level: { def: { theme: 'toString' }, lamps: [{ kind: 'fire' }] } }]; let n = 0;
    const feed = au => { for (const s of sims) { for (const b of bad) au.onEvent(b, s); for (const e of EVENTS) { au.onEvent({ type: e.ev.type }, s); au.onEvent({ type: e.ev.type, x: NaN, z: Infinity, r: 'x', combo: 99, kind: 7, dmg: {}, index: 'q' }, s); n += 2; } au.update(.016, 1, s); au.update(undefined, undefined, s); } };
    const a = createAudio(); feed(a); a.setPaused(true); a.setPaused(false); const pre = { ctxCount, enabled: a.enabled }; const { a: b } = await run(12, 5, 1, (au, t, dt, i) => { const s = sims[i % sims.length]; for (let k = 0; k < 6; k++) { const e = EVENTS[(i * 6 + k) % EVENTS.length].ev; au.onEvent({ type: e.type, x: NaN, r: 'x', combo: 99, kind: k & 1 ? 7 : e.kind, dmg: {}, index: 'q' }, s); } au.onEvent(bad[i % bad.length], s); au.update(i & 1 ? .2 : undefined, undefined, s); }); return { n, ...pre, faults: b.stats().faults };
  },
  live: null,
  async enableLive() { // main-thread stalls are measured with a timer chain while the sample sets render
    this.live = createAudio({ debug: true }); let worst = 0, stop = false, l = performance.now(); const tick = () => { const n = performance.now(); worst = Math.max(worst, n - l); l = n; if (!stop) setTimeout(tick, 0); }; setTimeout(tick, 0); const t = performance.now(), p = this.live.enable(), sync = performance.now() - t, en = this.live.enabled, ok = await p, total = performance.now() - t; stop = true; return { ok, sync, total, worst, en, state: this.live.context.state, ctxCount };
  },
  async livePlay(sec, seed = 5, lv = 2) { // real time, real device clock
    const a = this.live, sim = new Sim(seed); sim.startLevel = lv; sim.newRun(); let js = 0, n = 0, worst = 0, maxV = 0; const t0 = performance.now(), c0 = a.context.currentTime;
    let prev = t0;
    while (performance.now() - t0 < sec * 1000) { await new Promise(requestAnimationFrame); const now = performance.now(), dt = Math.min(.05, (now - prev) / 1000); prev = now; sim.step(dt); const q = performance.now(); for (const e of sim.events) a.onEvent(e, sim); sim.events.length = 0; a.update(dt, sim.t, sim); const d = performance.now() - q; js += d; worst = Math.max(worst, d); n++; maxV = Math.max(maxV, a.stats().voices); }
    return { frames: n, msPerFrame: js / n, worst, maxV, clock: (a.context.currentTime - c0) / ((performance.now() - t0) / 1000), faults: a.stats().faults };
  },
};
document.addEventListener('click', () => { window.liveResult = window.T.enableLive(); });
