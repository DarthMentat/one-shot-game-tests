// Browser side of the audio test (bundled + driven by t_audio_run.mjs): renders createAudio() through OfflineAudioContexts.
import { createAudio } from '../src/audio.js';
import { LEVELS, RNG, CURIOS } from '../src/data.js';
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
  E('level', { district: 0 }), E('advance', { next: 1 }), E('lost'), E('home'), ...kinds('discover', ['curio', 'route', 'courtyard', 'friend']), E('ability', { kind: 'leap', level: 1 }), E('exitFound', { kind: 'gap' }), E('exitOpen', { kind: 'gate' }), E('crossed'), E('escape'),
  ...kinds('scare', ['dog', 'crash', 'vehicle', 'rival', 'bump'], 'kind', { amount: 1.2 }), ...kinds('jump', ['up', 'down', 'hop'], 'kind', { surf: 'cobble' }), E('climb', { kind: 'climb' }), E('scratch'), ...['cobble', 'wood', 'soft'].map(s => E('land', { surf: s, drop: 1, hard: false }, s)), E('land', { surf: 'cobble', drop: 3.2, hard: true }, 'hard'), E('dash'), E('slip'), E('splash'), E('bump'),
  ...kinds('hiss', ['cat', 'rival'], 'who'), ...kinds('act', ['stretch', 'watch', 'cower', 'look', 'sit', 'groom'], 'act'), ...kinds('treat', ['fish', 'milk', 'bowl'], 'kind', { value: 2 }), ...kinds('sniff', CURIOS), E('purr'), E('sleep'), E('eat'), E('meow'), E('homeDoor'),
  E('driver'), E('drayGo'), E('whoa', { x2: 1 }), E('whistle', { hold: true }), ...kinds('greet', ['nurse', 'butcher'], 'role'), E('bowl'), ...kinds('work', ['lift', 'drop', 'roll', 'lamp', 'pack'], 'act'), E('lampLit'), E('thud'), E('gateOpen'),
  ...kinds('bark', ['alert', 'chase', 'run', 'baffled']), E('bark', { kind: 'alert', watchdog: 1 }, 'watchdog'), E('yelp'), E('caught'), E('swipe'), E('rivalYields'), E('squeak'), E('flutter'), ...kinds('creak', ['topple', 'bale', 'pot']), ...kinds('crash', ['crate', 'bale', 'pot']), ...kinds('rustle', ['papers', 'can', 'leaves', 'bottle', 'basket', 'apple', 'cabbage', 'ball']),
];
const QUIET = new Set(['purr', 'act/groom', 'act/look', 'act/cower', 'act/watch']); // state driven or left to chance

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

/** loudest 400 ms (LUFS): what decides whether a short sound sticks out */
function moment(buf, from = 0) { let best = -99; const n = buf.length, w = SR * .4; if (n <= w) return lufs(buf); for (let i = Math.floor(from * SR); i + w <= n; i += SR * .1) { let e = 0; for (let c = 0; c < 2; c++) { const x = buf.getChannelData(c); for (let k = i; k < i + w; k += 7) e += x[k] * x[k]; } if (e > best) best = e, moment.at = i; } const o = new OfflineAudioContext(2, w, SR).createBuffer(2, w, SR); for (let c = 0; c < 2; c++) o.copyToChannel(buf.getChannelData(c).subarray(moment.at, moment.at + w), c); return lufs(o); }
/** fundamental by normalized autocorrelation, one value every 20 ms (0 = unvoiced) */
function pitch(x, sr, lo, hi) { const w = Math.floor(sr * .024), out = []; for (let s = 0; s + w * 2 < x.length; s += Math.floor(sr * .02)) { let e0 = 0; for (let i = 0; i < w; i++) e0 += x[s + i] ** 2; const r = []; let m = 0; for (let l = Math.floor(sr / hi); l <= Math.min(w, sr / lo); l++) { let c = 0, e = 0; for (let i = 0; i < w; i++) { c += x[s + i] * x[s + i + l]; e += x[s + i + l] ** 2; } r.push([l, c / Math.sqrt(e0 * e + 1e-9)]); m = Math.max(m, r.at(-1)[1]); } let f = 0; if (e0 / w > 1e-4 && m > .6) for (let i = 1; i < r.length - 1; i++) if (r[i][1] > m * .93 && r[i][1] >= r[i - 1][1] && r[i][1] >= r[i + 1][1]) { f = sr / r[i][0]; break; } out.push(Math.round(f)); } return out; }
/** strongest amplitude modulation between lo and hi Hz and its depth */
function modulation(x, sr, lo = 6, hi = 60) { const step = Math.floor(sr / 400), n = Math.floor(x.length / step), e = []; let y = 0; const a = 1 - Math.exp(-2 * Math.PI * 70 / sr); for (let i = 0; i < n * step; i++) { y += (Math.abs(x[i]) - y) * a; if (i % step === 0) e.push(y); } const m = e.reduce((s, v) => s + v, 0) / e.length; let best = [0, 0]; for (let f = lo; f <= hi; f += .25) { let c = 0, s = 0; e.forEach((v, i) => { const w = .5 - .5 * Math.cos(2 * Math.PI * i / e.length), q = 2 * Math.PI * f * i / 400; c += (v - m) * w * Math.cos(q); s += (v - m) * w * Math.sin(q); }); const g = 4 * Math.hypot(c, s) / e.length / m; if (g > best[1]) best = [f, g]; } return best; }
function sampleStats(b) {
  const x = b.getChannelData(0), sr = b.sampleRate; let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); let a = 0, z = x.length - 1; while (Math.abs(x[a]) < pk * .03) a++; while (Math.abs(x[z]) < pk * .03) z--; let nan = 0; for (const v of x) if (!Number.isFinite(v)) nan++;
  const N = 2048, C = []; for (let s = a; s < z; s += Math.max(N / 2, (z - a) / 8)) { const p = spectrum(x, Math.floor(s), N); let e = 1e-12, c = 0; for (let i = 1; i < p.length; i++) { e += p[i]; c += p[i] * i * sr / N; } C.push([c / e, e]); } const E = C.reduce((s, c) => s + c[1], 0); let t20 = z, acc = 0, tot = 0; for (let i = a; i <= z; i++) tot += x[i] ** 2; for (let i = a; i <= z; i++) { acc += x[i] ** 2; if (acc > tot * .95) { t20 = i; break; } }
  return { nan, sr, peak: pk, dur: (z - a) / sr, body: (t20 - a) / sr, centroid: C.reduce((s, c) => s + c[0] * c[1], 0) / E, track: C.filter(c => c[1] > E * .004).map(c => Math.round(c[0])) };
}

// ---------------------------------------------------------------- rendering
const cat0 = () => ({ x: 0, y: 0, z: 0, gy: 0, vx: 0, vz: 0, speed: 0, state: 'move', st: 0, act: null, crouch: 0, low: false, stalk: false, wet: 0, surf: 'cobble', jump: null });
const mkSim = (idx, o = {}) => ({ level: { def: LEVELS[idx], lamps: [], bands: [{ kind: 'street', x0: -50, x1: 50, z0: -50, z1: 50 }], passages: [], pockets: [], hazards: [], props: [] }, district: idx, phase: 'play', homeState: 'closed', people: [], dogs: [], cats: [], rats: [], pigeons: [], vehicles: [], loose: [], dray: null, cat: cat0(), ...o });
/** renders `sec` seconds, calling step(audio, now, dt, frame) hz times per second */
async function run(sec, hz, seed, step) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * SR), SR), a = createAudio({ context: ctx, seed, debug: true }); await a.enable();
  for (let i = 1; i < sec * hz - 1; i++) ctx.suspend(i / hz).then(() => { try { step(a, ctx.currentTime, 1 / hz, i); } catch (e) { console.error(e.stack); } ctx.resume(); });
  const buf = await ctx.startRendering(); if (a.stats().faults) console.error('audio faults: ' + a.stats().faults); return { buf, a };
}
const one = (i, seed, sec = 9) => run(sec, 20, seed, (a, t, dt, n) => { const e = EVENTS[i].ev, s = mkSim(0); s.dogs = e.type === 'bark' ? [{ x: 0, z: 0, kind: e.watchdog ? 'watchdog' : 'stray', seed: 3 }] : []; if (n === 1) a.onEvent(e, s); });
const walk = (surf, speed, step) => (s, t, n) => { s.cat.surf = surf; s.cat.speed = speed; const k = Math.floor(t * speed / (speed < 2.4 ? .24 : speed < 4.6 ? .36 : .5)); if (step) s.view = { cat: { step: k !== s.k ? (speed > 2.4 ? [k & 1, 3 - (k & 1)] : [k & 3]) : [] } }; s.k = k; };
const veh = (kind, v, x = 3, z = 0) => (s, t) => { const q = s.vehicles[0] ||= { kind, x, z: z - v * 2.5, rot: 0, dist: 0, v, len: 6, horse: 2.5, brake: 0 }; q.dist = v * t; q.z = z - v * 2.5 + v * t; };
const person = (role, act, o = {}) => s => { s.people[0] ||= { role, act, state: 'act', x: 2, z: 1, v: 0, gait: 0, ...o }; };
const CASES = { // states that drive the continuous sounds
  'step cobble': walk('cobble', 3.3, 1), 'step wood': walk('wood', 3.3, 1), 'step stone': walk('stone', 3.3, 1), 'step soft': walk('soft', 3.3, 1), 'step dirt': walk('dirt', 3.3, 1), 'step water': walk('water', 3.3, 1), 'walk cobble': walk('cobble', 1.7, 1), 'run cobble': walk('cobble', 5.7, 1), 'step fallback': walk('cobble', 3.3, 0),
  purr: s => { s.cat.state = 'rest'; }, eat: s => { s.cat.state = 'eat'; }, groom: s => { s.cat.state = 'act'; s.cat.act = 'groom'; },
  hansom: veh('hansom', 4.4), brougham: veh('brougham', 4.4), wagon: veh('wagon', 3.6), 'dray walking': veh('dray', 1.6), horsecar: veh('horsecar', 3.8), 'hansom far': veh('hansom', 4.4, 15),
  gaslamp: s => { s.level.lamps = [{ kind: 'gas', x: .8, z: 0, on: 1 }]; }, brazier: s => { s.level.lamps = [{ kind: 'fire', x: 1.5, z: 0, on: 1 }]; }, gutter: s => { s.level.hazards = [{ kind: 'gutter', x0: 1, x1: 2, z0: -5, z1: 5 }]; }, fountain: s => { s.level.props = [{ kind: 'fountain', x: 3, z: 0 }]; },
  barrel: person('docker', 'roll', { load: 'barrel', v: 1 }), shovel: person('worker', 'shovel'), sweeper: person('sweeper', 'sweep'), newsboy: person('newsboy', 'call'), vendor: person('vendor', 'sell'), packing: person('grocer', 'pack'), child: person('child', 'play'), boots: (s, t) => { const p = s.people[0] ||= { role: 'docker', state: 'walk', x: 1.5, z: 1, v: 1.3, gait: 0 }; p.gait = t * 1.3; },
  'dog chase': (s, t) => { const d = s.dogs[0] ||= { kind: 'stray', state: 'chase', x: 2, z: 0, v: 5, gait: 0 }; d.gait = t * 5; }, 'dog sniff': s => { s.dogs[0] ||= { kind: 'stray', state: 'sniff', x: 2, z: 0, v: 0, gait: 0 }; }, rival: s => { s.cats[0] ||= { state: 'warn', x: 2, z: 0 }; }, rat: s => { s.rats[0] ||= { state: 'run', x: 2, z: 0 }; }, pigeon: s => { s.pigeons[0] ||= { state: 'peck', x: 2, z: 0 }; },
  kitchen: s => { s.homeState = 'open'; s.level.home = { rect: { x0: -3, x1: 3, z0: -3, z1: 3 }, door: { x: 0, z: 3, w: 1, open: 1 } }; },
};
const RARE = new Set(['newsboy', 'vendor', 'child', 'pigeon', 'dog sniff', 'rival']);

window.T = {
  names: EVENTS.map(e => e.name), quiet: [...QUIET], cases: Object.keys(CASES), themes: LEVELS.map(l => l.theme),
  covered() { return createAudio().stats().types.filter(x => !EVENTS.some(e => e.ev.type === x)); },
  async event(i, seed = 7) { const { buf } = await one(i, seed); return { name: EVENTS[i].name, ...analyse(buf), mom: moment(buf) }; },
  async sheet(filter, seed = 7, cols = 5, sec = 40) { // PNG of every matching event / case / district / sample / spot
    const f = filter.split(','), ok = n => f.some(q => n.includes(q)), list = []; for (let i = 0; i < EVENTS.length; i++) if (ok('event:' + EVENTS[i].name)) { const { buf } = await one(i, seed); list.push([EVENTS[i].name, buf, Math.min(7, Math.max(.35, analyse(buf).dur * 1.05 + .034))]); }
    const B = await this.bank(); for (const n in B) B[n].forEach((b, i) => { if (ok('bank:' + n) && i < 3) { const o = new OfflineAudioContext(2, Math.ceil(b.duration * SR), SR), up = o.createBuffer(2, o.length, SR), x = b.getChannelData(0), k = b.sampleRate / SR; for (let c = 0; c < 2; c++) { const y = up.getChannelData(c); for (let j = 0; j < y.length; j++) { const p = j * k, q = Math.floor(p); y[j] = (x[q] || 0) * (1 - p + q) + (x[q + 1] || 0) * (p - q); } } list.push([n + i, up, b.duration]); } });
    for (const c of this.cases) if (ok('case:' + c)) list.push([c, (await this.loop(c, true)), 6]); for (let i = 0; i < 6; i++) if (ok('bed:' + LEVELS[i].theme)) list.push([LEVELS[i].theme, (await this.bed(i, sec, true)), sec]);
    const w = 380, h = 300, cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * Math.ceil(list.length / cols); const g = cv.getContext('2d'); g.font = '13px sans-serif'; g.fillRect(0, 0, cv.width, cv.height); list.forEach(([n, b, s], i) => draw(g, i % cols * w, Math.floor(i / cols) * h, w - 8, h - 6, n, b, s)); return cv.toDataURL('image/png');
  },
  async bank(seed = 5) { const a = createAudio({ context: new OfflineAudioContext(2, 128, SR), seed, debug: true }), t = performance.now(); await a.enable(); this.renderMs = performance.now() - t; return a.bank; },
  /** the rendered samples themselves: length, spectrum over time, fundamental, modulation */
  async voices(seed = 5) {
    const B = await this.bank(seed), o = {}; let bytes = 0; for (const n in B) o[n] = B[n].map(b => { bytes += b.length * 4; return sampleStats(b); });
    for (const n of ['ask', 'plead', 'happy', 'sad', 'trill', 'yelpC', 'growlC', 'yowl']) B[n].forEach((b, i) => { o[n][i].f0 = pitch(b.getChannelData(0), b.sampleRate, n === 'growlC' ? 140 : 240, 1150); }); for (const n of ['bark', 'barkDeep']) B[n].forEach((b, i) => { o[n][i].f0 = pitch(b.getChannelData(0), b.sampleRate, 95, 650); }); B.whine.forEach((b, i) => { o.whine[i].f0 = pitch(b.getChannelData(0), b.sampleRate, 400, 1300); });
    const p = B.purr[0], x = p.getChannelData(0), s = p.sampleRate; o.purr[0].out = modulation(x.subarray(0, Math.floor(1.46 * s)), s, 12); o.purr[0].in = modulation(x.subarray(Math.floor(1.54 * s), Math.floor(2.54 * s)), s, 12); o.trill[0].am = modulation(B.trill[0].getChannelData(0), SR, 12, 45); return { o, ms: this.renderMs, mb: bytes / 1048576 };
  },
  /** ambience of a district without its occasional sounds, or with them */
  async bed(i, sec = 30, raw = false) { const sim = mkSim(i); const { buf, a } = await run(sec, 20, 5 + i, (a, t, dt) => a.update(dt, t, sim)); return raw ? buf : { name: 'bed ' + LEVELS[i].theme, ...analyse(buf, 4), mom: moment(buf, 4), ambient: a.stats().ambient }; },
  async spot(name, seed = 3) { const { buf } = await run(24, 10, seed, (a, t, dt, n) => { if (n === 1) a.spot(name); }); return { name: 'spot ' + name, ...analyse(buf), mom: moment(buf) }; },
  spots() { return createAudio().stats().spots; },
  async loop(c, raw = false) { const sec = RARE.has(c) ? 16 : 6, sim = mkSim(1); sim.level.def = {}; sim.district = 99; const { buf, a } = await run(sec, 60, 3, (a, t, dt) => { CASES[c](sim, t); a.update(dt, t, sim, sim.view); }); return raw ? buf : { name: 'state ' + c, ...analyse(buf, .5), mom: moment(buf, .5), loops: a.stats().loops }; },
  async pan() { const o = []; for (const [x, z] of [[4, -4], [-4, 4], [5, 5], [20, -20]]) { const { buf } = await run(1, 20, 3, (a, t, dt, n) => { if (n === 1) a.onEvent({ type: 'crash', kind: 'crate', x, y: 0, z }, mkSim(0)); }), r = c => Math.sqrt(buf.getChannelData(c).reduce((s, v) => s + v * v, 0) / buf.length); o.push([r(0), r(1)]); } return o; },
  /** repeated identical events must not produce identical audio */
  async variety(i) { const c = []; let k = 0; const { buf } = await run(12 * 1 + 1, 20, 11, (a, t, dt, n) => { if (n % 20 === 1 && k++ < 12) a.onEvent(EVENTS[i].ev, mkSim(0)); }), x = buf.getChannelData(0); for (let j = 0; j < 12; j++) { const s = Math.floor((j + .05) * SR), p = spectrum(x, s, 16384), e = band(p, 20, 20000); let q = 0; for (let y = 1; y < p.length; y++) q += p[y] * y * SR / 16384; c.push([q / e, Math.sqrt(e)]); } const sd = j => { const v = c.map(q => q[j]), m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; }; return [sd(0), sd(1)]; },
  /** the real simulation; `hop` seconds: jump to a random district (also in the middle of anything) */
  async simRun(sec, seed = 5, lv = 0, hop = 0) {
    const sim = new Sim(seed); sim.startLevel = lv; sim.newRun(); const start = linked.size, r = new RNG(77), surv = [], amb = new Set(); let maxV = 0, sumV = 0, maxN = 0, n = 0, jsMs = 0, worst = 0, nh = hop, base = 0, fin = 0, kitchen = 0, home = 0; const hz = hop ? 30 : 60, ev = {}, t0 = performance.now();
    const { buf, a } = await run(sec, hz, 21, (a, t, dt, i) => {
      if (i === 1) { a.update(dt, t, null); base = linked.size - start; } if (hop && t > sec - 12) { a.update(dt, t, null); if (i === Math.floor(sec * hz) - 3) fin = linked.size - start; return; } if (hop && t > nh) { nh += hop * r.range(.5, 1.5); sim.loadLevel(r.int(0, 5)); }
      sim.step(dt); const q = performance.now(); for (const e of sim.events) { ev[e.type] = (ev[e.type] || 0) + 1; a.onEvent(e, sim); } sim.events.length = 0; a.update(dt, sim.t, sim); const d = performance.now() - q; jsMs += d; worst = Math.max(worst, d); const s = a.stats(); amb.add(s.ambient); if (s.kitchen && s.inside) kitchen += dt; if (sim.phase === 'home') home += dt; maxV = Math.max(maxV, s.voices); sumV += s.voices; n++; surv.push(linked.size - start); maxN = Math.max(maxN, surv.at(-1));
    }), wall = performance.now() - t0, mean = (x, y) => { const s = surv.slice(Math.floor(surv.length * x), Math.floor(surv.length * y)); return s.reduce((p, c) => p + c, 0) / s.length; };
    return { name: `sim L${lv}${hop ? ' hopping' : ''}`, ...analyse(buf), mom: moment(buf), kitchen, home, maxVoices: maxV, meanVoices: sumV / n, maxNodes: maxN, base, final: fin, early: mean(.05, .45), late: mean(.55, .95), wall: wall / 1000 / sec, jsPerFrame: jsMs / n, jsWorst: worst, themes: [...amb], events: ev };
  },
  async fuzz() { // malformed input: silent no-op before enable(), never a throw, and no internal fault after it
    const bad = [null, undefined, {}, { type: 'nope' }, { type: 'toString' }, { type: '__proto__' }, { type: 'constructor' }], junk = [null, {}, { x: NaN, state: 'toString', act: 'toString' }], sims = [null, undefined, {}, { cat: null, level: null, people: null }, { cat: {}, level: {}, people: junk, dogs: junk, cats: junk, rats: junk, pigeons: junk, vehicles: junk, dray: {} }, { cat: { x: NaN }, level: { def: { theme: 'toString' }, lamps: junk } }, { cat: { x: 0, z: 0, speed: 3, state: 'move', surf: 'toString' }, district: 2, phase: 'play', homeState: 'open', level: { def: { theme: 'toString' }, lamps: junk, hazards: junk, props: junk, bands: junk, pockets: junk, passages: junk, home: {} }, people: [...junk, { act: 'shovel', state: 'act', x: 0, z: 0 }], dogs: [...junk, { x: 0, z: 0, state: 'chase', v: 3 }], cats: [{ x: 0, z: 0, state: 'warn' }], rats: junk, pigeons: junk, vehicles: [...junk, { x: 1, z: 1 }], dray: { p: {}, state: 'go' } }]; let n = 0;
    const feed = au => { for (const s of sims) { for (const b of bad) au.onEvent(b, s); for (const e of EVENTS) { au.onEvent({ type: e.ev.type }, s); au.onEvent({ type: e.ev.type, x: NaN, z: Infinity, kind: 7, act: {}, role: 5, value: 'q', drop: 'q', amount: {} }, s); n += 2; } au.update(.016, 1, s, { cat: { step: 'x' } }); au.update(undefined, undefined, s); } };
    const a = createAudio(); feed(a); a.setPaused(true); a.setPaused(false); const pre = { ctxCount, enabled: a.enabled }; const { a: b } = await run(24, 10, 1, (au, t, dt, i) => { const s = sims[i % sims.length]; for (let k = 0; k < 6; k++) { const e = EVENTS[(i * 6 + k) % EVENTS.length].ev; au.onEvent({ type: e.type, x: NaN, kind: k & 1 ? 7 : e.kind, act: k & 1 ? 'toString' : e.act, role: 5, value: 'q', drop: 'q', amount: k & 1 ? {} : 2 }, s); } au.onEvent(bad[i % bad.length], s); au.update(i & 1 ? .2 : undefined, undefined, s, { cat: { step: [undefined, 9, 'x'] } }); }); return { n, ...pre, faults: b.stats().faults };
  },
  live: null,
  async enableLive() { // main-thread stalls are measured with a timer chain while the sample sets render
    this.live = createAudio({ debug: true }); let worst = 0, stop = false, l = performance.now(); const tick = () => { const n = performance.now(); worst = Math.max(worst, n - l); l = n; if (!stop) setTimeout(tick, 0); }; setTimeout(tick, 0); const t = performance.now(), en0 = this.live.toggle(), p = this.live.enable(), sync = performance.now() - t, en = this.live.enabled && en0, ok = await p, total = performance.now() - t; stop = true; return { ok, sync, total, worst, en, state: this.live.context.state, ctxCount };
  },
  async livePlay(sec, seed = 5, lv = 2) { // real time, real device clock
    const a = this.live, sim = new Sim(seed); sim.startLevel = lv; sim.newRun(); let js = 0, n = 0, worst = 0, maxV = 0; const t0 = performance.now(), c0 = a.context.currentTime;
    let prev = t0;
    while (performance.now() - t0 < sec * 1000) { await new Promise(requestAnimationFrame); const now = performance.now(), dt = Math.min(.05, (now - prev) / 1000); prev = now; sim.step(dt); const q = performance.now(); for (const e of sim.events) a.onEvent(e, sim); sim.events.length = 0; a.update(dt, sim.t, sim); const d = performance.now() - q; js += d; worst = Math.max(worst, d); n++; maxV = Math.max(maxV, a.stats().voices); }
    return { frames: n, msPerFrame: js / n, worst, maxV, clock: (a.context.currentTime - c0) / ((performance.now() - t0) / 1000), faults: a.stats().faults };
  },
};
document.addEventListener('click', () => { window.liveResult = window.T.enableLive(); });
