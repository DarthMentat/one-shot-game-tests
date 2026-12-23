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
const SUBS = ['winch', 'boiler', 'engine', 'clockwork', 'switchboard', 'dynamo', 'pump', 'signal', 'lever', 'heliostat', 'telescope', 'orrery', 'apparatus'], FIN = ['docks', 'foundry', 'oldtown', 'market', 'gardens', 'railway', 'observatory'];
const EVENTS = [
  E('newRun'), E('level', { district: 1 }), E('street', { band: 0 }), E('advance', { next: 1 }), E('dawn'), E('sunrise'), E('won'), E('lost'), E('lanternOut'),
  ...['cobble', 'wood', 'stone', 'metal', 'gravel'].flatMap(s => [E('step', { surf: s, run: false }, 'walk ' + s), E('step', { surf: s, run: true }, 'run ' + s)]), E('dodge'), E('raise'), E('startle'), ...kinds('hurt', ['watcher', 'steam', 'hammer', 'fall', 'skitter', 'vehicle'], 'kind', { amount: 12 }),
  ...kinds('workStart', ['light', 'kneel', 'refill', 'open', 'spanner', 'rest', 'lever'], 'act'), ...kinds('work', ['light', 'kneel', 'valve', 'lever', 'spanner', 'open', 'refill', 'help', 'rest', 'bench'], 'act', { n: 2 }),
  E('supply', { brass: 4, can: 1 }), ...kinds('pickup', ['can', 'part']), E('refill'), E('rested'), E('upgrade', { kind: 'boots', level: 1 }), ...kinds('helped', ['fishwife', 'worker'], 'role'),
  ...kinds('ignite', ['oil', 'gas', 'industrial', 'garden', 'arc', 'fire', 'beacon', 'clock'], 'kind', { id: 0 }), ...kinds('machine', ['pipe', 'valve'], 'kind', { net: 'gas', sub: 'pipebreak' }), E('machine', { kind: 'pipe', net: 'water', sub: 'pipebreak' }, 'pipe water'), ...SUBS.map(s => E('machine', { kind: s === 'boiler' ? 'boiler' : 'machine', sub: s }, s)), E('running', { sub: 'winch' }),
  E('swivel'), E('bridge'), E('bridgeDown'), E('gate', { exit: false }), E('gate', { exit: true }, 'exit'), E('window', { kind: 'glow' }), E('door'), E('creak'), E('plank'), E('steam'), E('steamWarn'), E('slam'),
  ...kinds('finale', FIN), ...[1, 2, 3].map(n => E('finaleStep', { kind: 'market', n }, n)), E('finaleDone', { kind: 'docks' }),
  ...kinds('emerge', ['worker', 'nurse'], 'role'), ...kinds('greet', ['nurse', 'docker'], 'role'), ...kinds('labour', ['talk', 'point', 'smoke', 'roll', 'lift', 'drop', 'pack'], 'act'), E('thud'), E('meow'), E('flutter'), E('whoa'), ...kinds('rustle', ['papers', 'can', 'leaves', 'bottle', 'apple']),
  E('whisper'), E('warn'), E('lunge'), E('recoil'), E('skitter', { n: 4 }), E('rush'), E('scatter'), E('withdraw', { kind: 'watcher' }), E('hollowGo', { r: 3 }), E('hollowBack'), E('groan'),
];
const QUIET = new Set(['newRun', 'work/light', 'workStart/lever', 'dawn', 'sunrise', 'won']); // music, nearly nothing, or measured elsewhere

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
function sampleStats(b) {
  const x = b.getChannelData(0), sr = b.sampleRate; let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v)); let a = 0, z = x.length - 1; while (Math.abs(x[a]) < pk * .03) a++; while (Math.abs(x[z]) < pk * .03) z--; let nan = 0; for (const v of x) if (!Number.isFinite(v)) nan++;
  const N = 2048, C = []; for (let s = a; s < z; s += Math.max(N / 2, (z - a) / 8)) { const p = spectrum(x, Math.floor(s), N); let e = 1e-12, c = 0; for (let i = 1; i < p.length; i++) { e += p[i]; c += p[i] * i * sr / N; } C.push([c / e, e]); } const E = C.reduce((s, c) => s + c[1], 0); let t20 = z, acc = 0, tot = 0; for (let i = a; i <= z; i++) tot += x[i] ** 2; for (let i = a; i <= z; i++) { acc += x[i] ** 2; if (acc > tot * .95) { t20 = i; break; } }
  return { nan, sr, peak: pk, dur: (z - a) / sr, body: (t20 - a) / sr, centroid: C.reduce((s, c) => s + c[0] * c[1], 0) / E, track: C.filter(c => c[1] > E * .004).map(c => Math.round(c[0])) };
}

// ---------------------------------------------------------------- rendering
const man0 = () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, face: 0, state: 'move', st: 0, act: null, surf: 'cobble', health: 100, flame: 1, raise: 0, fuel: 60, mood: 'calm' });
const mkSim = (idx, o = {}) => ({ level: { def: LEVELS[idx], byId: new Map(), lamps: [], things: [], bands: [{ kind: 'street', x0: -50, x1: 50, z0: -50, z1: 50, life: 0, lamps: [] }], passages: [], pockets: [], hollows: [], props: [], finale: { kind: LEVELS[idx]?.theme, k: 0, state: 'idle' } }, district: idx, phase: 'play', progress: 0, threat: 0, dawn: 0, people: [], watchers: [], skitters: [], cats: [], pigeons: [], vehicles: [], loose: [], man: man0(), ...o });
/** renders `sec` seconds, calling step(audio, now, dt, frame) hz times per second */
async function run(sec, hz, seed, step, bare = false) {
  linked.clear(); // the nodes of the last run would keep its samples alive
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * SR), SR), a = createAudio({ context: ctx, seed, bare, debug: true }); await a.enable();
  for (let i = 1; i < sec * hz - 1; i++) ctx.suspend(i / hz).then(() => { try { step(a, ctx.currentTime, 1 / hz, i); } catch (e) { console.error(e.stack); } ctx.resume(); });
  const buf = await ctx.startRendering(); if (a.stats().faults) console.error('audio faults: ' + a.stats().faults); return { buf, a };
}
const FINALE_AT = { docks: { ship: { x0: -9.5, x1: .3, z0: -14, z1: 0, from: 35 } }, railway: { train: { z: -5, y: -.75, stop: 2, from: 72, len: 24 } }, gardens: { x: 3, z: 0 } };
const one = (i, seed, sec = 11) => run(sec, 20, seed, (a, t, dt, n) => { const e = EVENTS[i].ev, s = mkSim(Math.max(0, FIN.indexOf(e.kind))); Object.assign(s.level.finale, FINALE_AT[e.kind]); if (n === 1) a.onEvent(e, s); });
const veh = (kind, v, x = 3, z = 0) => (s, t) => { const q = s.vehicles[0] ||= { kind, x, z: z - v * 2.5, rot: 0, dist: 0, v, len: 6, horse: 2.5, brake: 0 }; q.dist = v * t; q.z = z - v * 2.5 + v * t; };
const person = (role, act, o = {}) => s => { s.people[0] ||= { role, act, state: 'act', x: 2, z: 1, v: 0, gait: 0, show: 1, ...o }; };
const lamp = (kind, x) => s => { s.level.lamps = [{ kind, x, z: 0, on: 1 }]; }, mach = (sub, x = 2) => s => { if (!s.level.things.length) s.level.things = [{ sub, x, z: 0, run: 1, done: true }]; };
const CASES = { // states that drive the continuous sounds
  lantern: () => {}, 'lantern raised': s => { s.man.raise = 1; },
  hansom: veh('hansom', 4.4), brougham: veh('brougham', 4.4), wagon: veh('wagon', 3.6), 'cart walking': veh('cart', 1.6), 'hansom far': veh('hansom', 4.4, 15),
  gaslamp: lamp('gas', .8), brazier: lamp('fire', 1.5), arclamp: lamp('arc', 1.5), beacon: lamp('beacon', 3), fountain: s => { s.level.finale = { kind: 'gardens', k: 1, state: 'done', x: 3, z: 0 }; }, pond: s => { s.level.bands[0].kind = 'pond'; },
  ...Object.fromEntries(['engine', 'boiler', 'pump', 'clockwork', 'dynamo', 'switchboard', 'orrery', 'telescope', 'heliostat', 'apparatus'].map(m => ['run ' + m, mach(m)])), 'run engine far': mach('engine', 14),
  hollow: s => { s.level.hollows = [{ x: 3, z: 0, r: 2, k: 1 }]; }, watcher: s => { s.watchers = [{ x: 2, z: 0, alpha: 1, bold: 1, state: 'stalk' }]; }, threat: s => { s.threat = 1; }, 'low health': s => { s.man.health = 12; }, pack: s => { s.skitters = [{ state: 'rush', list: [{ x: 3, z: 0, alpha: 1 }] }]; },
  barrel: person('docker', 'roll', { load: 'barrel', v: 1 }), shovel: person('worker', 'shovel'), sweeper: person('sweeper', 'sweep'), vendor: person('vendor', 'sell'), packing: person('grocer', 'pack'), child: person('child', 'play'), stranded: person('docker', 'huddle', { state: 'stranded' }), boots: (s, t) => { const p = s.people[0] ||= { role: 'docker', state: 'walk', x: 1.5, z: 1, v: 1.3, gait: 0, show: 1 }; p.gait = t * 1.3; },
  pigeon: s => { s.pigeons[0] ||= { state: 'peck', x: 2, z: 0 }; },
};
const RARE = new Set(['vendor', 'child', 'pigeon', 'stranded']);
/** lights and repairs everything in the first bands, through the simulation itself */
const restore = (sim, bands = 9) => { const L = sim.level; for (const t of L.things) if (t.band < bands && !t.key && !t.done) { if (t.kind === 'lamp') sim.spark(t); else if (['valve', 'pipe', 'boiler', 'machine', 'lever'].includes(t.kind) && !t.swivel) sim.finish(t); } for (const b of L.bands) if (b.id < bands) b.life = 1; };

window.T = {
  /** what may be heard from anywhere: the man himself, the light, the story, the great dangers */
  everywhere: 'newRun level street advance dawn sunrise won lost lanternOut step dodge raise startle hurt workStart work supply pickup refill rested upgrade helped ignite machine running swivel bridge bridgeDown gate creak plank finale finaleStep finaleDone rustle warn lunge recoil skitter rush scatter withdraw hollowGo hollowBack groan'.split(' '),
  names: EVENTS.map(e => e.name), quiet: [...QUIET], cases: Object.keys(CASES), themes: LEVELS.map(l => l.theme),
  covered() { return createAudio().stats().types.filter(x => !EVENTS.some(e => e.ev.type === x)); },
  async event(i, seed = 7) { const { buf } = await one(i, seed); return { name: EVENTS[i].name, ...analyse(buf), mom: moment(buf) }; },
  async sheet(filter, seed = 7, cols = 5, sec = 40) { // PNG of every matching event / case / district / sample / spot
    const f = filter.split(','), ok = n => f.some(q => n.includes(q)), list = []; for (let i = 0; i < EVENTS.length; i++) if (ok('event:' + EVENTS[i].name)) { const { buf } = await one(i, seed); list.push([EVENTS[i].name, buf, Math.min(7, Math.max(.35, analyse(buf).dur * 1.05 + .034))]); }
    const B = await this.bank(); for (const n in B) B[n].forEach((b, i) => { if (ok('bank:' + n) && i < 3) { const o = new OfflineAudioContext(2, Math.ceil(b.duration * SR), SR), up = o.createBuffer(2, o.length, SR), x = b.getChannelData(0), k = b.sampleRate / SR; for (let c = 0; c < 2; c++) { const y = up.getChannelData(c); for (let j = 0; j < y.length; j++) { const p = j * k, q = Math.floor(p); y[j] = (x[q] || 0) * (1 - p + q) + (x[q + 1] || 0) * (p - q); } } list.push([n + i, up, b.duration]); } });
    for (const c of this.cases) if (ok('case:' + c)) list.push([c, (await this.loop(c, true)), 6]); for (let i = 0; i < 7; i++) for (const l of [0, 1]) if (ok(`bed:${LEVELS[i].theme}/${l}`)) list.push([`${LEVELS[i].theme} ${l ? 'restored' : 'dark'}`, (await this.bed(i, l, sec, true)), sec]); for (let i = 0; i < 7; i++) if (ok('ending:' + i)) { const b = await this.ending(i, true); list.push(['ending ' + LEVELS[i].theme, b, b.duration]); } for (const k of ['walk', 'dawn', 'lost', 'music']) if (ok('scene:' + k)) { const b = (await this[k](true)); list.push([k, b, b.duration]); }
    const w = 380, h = 300, cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * Math.ceil(list.length / cols); const g = cv.getContext('2d'); g.font = '13px sans-serif'; g.fillRect(0, 0, cv.width, cv.height); list.forEach(([n, b, s], i) => draw(g, i % cols * w, Math.floor(i / cols) * h, w - 8, h - 6, n, b, s)); return cv.toDataURL('image/png');
  },
  async bank(seed = 5) { const a = createAudio({ context: new OfflineAudioContext(2, 128, SR), seed, debug: true }), t = performance.now(); await a.enable(); this.renderMs = performance.now() - t; return a.bank; },
  /** the rendered samples themselves: length, spectrum over time, fundamental, modulation */
  async voices(seed = 5) {
    const B = await this.bank(seed), o = {}; let bytes = 0; for (const n in B) o[n] = B[n].map(b => { bytes += b.length * 4; return sampleStats(b); });
    return { o, ms: this.renderMs, mb: bytes / 1048576 };
  },
  /** ambience of a district: life 0 = abandoned, 1 = restored */
  async bed(i, life, sec = 30, raw = false) { const sim = mkSim(i); sim.level.bands[0].life = life; sim.progress = life; sim.man.flame = 0; const { buf, a } = await run(sec, 20, 5 + i, (a, t, dt) => a.update(dt, t, sim)); return raw ? buf : { name: `bed ${LEVELS[i].theme} ${life ? 'restored' : 'dark'}`, ...analyse(buf, 4), mom: moment(buf, 4), ambient: a.stats().ambient, cold: a.stats().cold, warm: a.stats().warm }; },
  /** from a restored street into the dark: the voices of people before and after */
  async walk(raw = false) {
    const sim = mkSim(3), life = []; sim.level.bands = [{ kind: 'street', x0: -50, x1: 50, z0: -16, z1: 0, life: 1, lamps: [] }, { kind: 'market', x0: -50, x1: 50, z0: -70, z1: -24, life: 0, lamps: [] }]; sim.man.flame = 0;
    const { buf } = await run(36, 20, 4, (a, t, dt) => { sim.man.z = -4 - Math.max(0, Math.min(1, (t - 10) / 14)) * 44; a.update(dt, t, sim); life.push(a.stats().life); }); if (raw) return buf;
    const at = s => { let e = 0; for (let k = 0; k < 80; k++) e += band(spectrum(buf.getChannelData(0), Math.floor((s + k * .1) * SR), 4096), 300, 1500); return 10 * Math.log10(e + 1e-9); }; return { voicesLit: at(2), voicesDark: at(27), life: [life[100], life[340], life.at(-1)] };
  },
  async dawn(raw = false) {
    const sim = mkSim(6), L = [], E = (a, type, o = {}) => a.onEvent({ type, x: 0, y: 0, z: 0, ...o }, sim); Object.assign(sim.level.finale, { x: 3, z: 0, state: 'run', dur: 15 }); sim.progress = .95;
    const { buf, a } = await run(48, 20, 6, (a, t, dt) => { if (t > 4) { const k = Math.min(1, (t - 4) / 15), was = sim.dawn; if (!was) { sim.phase = 'dawn'; E(a, 'machine', { kind: 'lever', sub: 'apparatus', x: 3 }); E(a, 'finale', { kind: 'observatory', x: 3 }); E(a, 'dawn', { x: 3 }); } sim.dawn = Math.max(1e-6, k); if (was < .3 && k >= .3) E(a, 'sunrise'); if (t > 20.5 && sim.phase === 'dawn') { sim.phase = 'won'; E(a, 'won'); } } a.update(dt, t, sim); L.push(a.stats().voices); });
    return raw ? buf : { name: 'dawn', ...analyse(buf), mom: moment(buf), maxV: Math.max(...L), theme: this.level(buf, 12, 32), card: this.level(buf, 38, 47), mode: a.stats().music };
  },
  async lost(raw = false) { const sim = mkSim(2); const { buf } = await run(20, 20, 6, (a, t, dt, n) => { if (n === 120) { sim.phase = 'lost'; sim.man.flame = 0; for (const type of ['lost', 'lanternOut']) a.onEvent({ type, x: 0, y: 0, z: 0 }, sim); } a.update(dt, t, sim); }); return raw ? buf : { name: 'lost', ...analyse(buf), mom: moment(buf, 5.5), end: this.level(buf, 17, 20) }; },
  /** a silent man in a district that slowly comes back to life */
  async music(raw = false) { const sim = mkSim(0); sim.man.flame = 0; const { buf } = await run(90, 20, 8, (a, t, dt) => { sim.progress = sim.level.bands[0].life = Math.min(1, t / 70); a.update(dt, t, sim); }); return raw ? buf : { name: 'music', ...analyse(buf), mom: moment(buf) }; },
  level(buf, a, b) { const n = Math.floor((b - a) * SR), o = new OfflineAudioContext(2, n, SR).createBuffer(2, n, SR); for (let c = 0; c < 2; c++) o.copyToChannel(buf.getChannelData(c).subarray(Math.floor(a * SR), Math.floor(b * SR)), c); return lufs(o); },
  /** events that are heard from beyond the reach; nothing at all may sound before enable() */
  async silence() {
    const far = []; for (const e of EVENTS) { const { buf } = await run(1.2, 20, 3, (a, t, dt, n) => { if (n === 1) a.onEvent({ ...e.ev, x: 26, z: -26 }, mkSim(0)); }); if (analyse(buf).peak > 1e-5) far.push(e.name); }
    const c = new OfflineAudioContext(2, SR, SR), a = createAudio({ context: c, debug: true }); for (const e of EVENTS) a.onEvent(e.ev, mkSim(0)); a.update(.1, 0, mkSim(0)); a.setPaused(true); a.setPaused(false); const enabled = a.enabled; return { far, before: analyse(await c.startRendering()).peak, enabled };
  },
  /** the lamps of a street: the pitch of every new note */
  async chord() {
    const sim = mkSim(0), by = sim.level.byId, ids = [1, 2, 3, 4]; sim.level.bands[0].lamps = [...ids]; for (const i of ids) by.set(i, { id: i, thing: i, band: 0, done: false });
    const { buf } = await run(16.5, 20, 3, (a, t, dt, n) => { if (n % 80 === 2 && ids.length) { const id = ids.shift(); by.get(id).done = true; a.onEvent({ type: 'ignite', kind: 'gas', id, x: 0, y: 2, z: 0 }, sim); } });
    return [0, 1, 2, 3].map(k => { const N = 32768, p = spectrum(buf.getChannelData(0), Math.floor((k * 4 + .1 + .17 + k * .085 + .1) * SR), N), df = SR / N; let m = 0, f = 0; for (let i = Math.floor(280 / df); i < 1400 / df; i++) if (p[i] > m) { m = p[i]; f = i * df; } return Math.round(f); });
  },
  async spot(name, seed = 3) { const { buf } = await run(24, 10, seed, (a, t, dt, n) => { if (n === 1) a.spot(name); }); return { name: 'spot ' + name, ...analyse(buf), mom: moment(buf) }; },
  spots() { return createAudio().stats().spots; },
  async loop(c, raw = false) { const sec = RARE.has(c) ? 16 : 6, sim = mkSim(1); const { buf, a } = await run(sec, 60, 3, (a, t, dt) => { if (!c.startsWith('lantern')) sim.man.flame = 0; CASES[c](sim, t); a.update(dt, t, sim); }, true); return raw ? buf : { name: 'state ' + c, ...analyse(buf, .5), mom: moment(buf, .5), loops: a.stats().loops }; },
  async pan() { const o = []; for (const [x, z] of [[4, -4], [-4, 4], [5, 5], [13, -13]]) { const { buf } = await run(1, 20, 3, (a, t, dt, n) => { if (n === 1) a.onEvent({ type: 'slam', x, y: 0, z }, mkSim(0)); }), r = c => Math.sqrt(buf.getChannelData(c).reduce((s, v) => s + v * v, 0) / buf.length); o.push([r(0), r(1)]); } return o; },
  /** repeated identical events must not produce identical audio */
  async variety(i) { const c = []; let k = 0; const { buf } = await run(12 * 1 + 1, 20, 11, (a, t, dt, n) => { if (n % 20 === 1 && k++ < 12) a.onEvent(EVENTS[i].ev, mkSim(0)); }), x = buf.getChannelData(0); for (let j = 0; j < 12; j++) { const s = Math.floor((j + .05) * SR), p = spectrum(x, s, 16384), e = band(p, 20, 20000); let q = 0; for (let y = 1; y < p.length; y++) q += p[y] * y * SR / 16384; c.push([q / e, Math.sqrt(e)]); } const sd = j => { const v = c.map(q => q[j]), m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; }; return [sd(0), sd(1)]; },
  /** the real simulation; `hop` seconds: jump to a random district (also in the middle of anything) */
  async simRun(sec, seed = 5, lv = 0, hop = 0, bands = 0) {
    const sim = new Sim(seed); sim.startLevel = lv; sim.newRun(); if (bands) { restore(sim, bands); sim.events.length = 0; } const start = 0, r = new RNG(77), surv = [], amb = new Set(); let maxV = 0, sumV = 0, maxN = 0, n = 0, jsMs = 0, worst = 0, nh = hop, base = 0, fin = 0, life = 0; const hz = hop ? 30 : 60, ev = {}, t0 = performance.now();
    const { buf, a } = await run(sec, hz, 21, (a, t, dt, i) => {
      if (i === 1) { a.update(dt, t, null); base = linked.size - start; } if (hop && t > sec - 12) { a.update(dt, t, null); if (i === Math.floor(sec * hz) - 3) fin = linked.size - start; return; } if (hop && t > nh) { nh += hop * r.range(.5, 1.5); sim.loadLevel(r.int(0, 6)); }
      sim.step(dt); const q = performance.now(); for (const e of sim.events) { ev[e.type] = (ev[e.type] || 0) + 1; a.onEvent(e, sim); } sim.events.length = 0; a.update(dt, sim.t, sim); const d = performance.now() - q; jsMs += d; worst = Math.max(worst, d); const s = a.stats(); amb.add(s.ambient); life += s.life; maxV = Math.max(maxV, s.voices); sumV += s.voices; n++; surv.push(linked.size - start); maxN = Math.max(maxN, surv.at(-1));
    }), wall = performance.now() - t0, mean = (x, y) => { const s = surv.slice(Math.floor(surv.length * x), Math.floor(surv.length * y)); return s.reduce((p, c) => p + c, 0) / s.length; };
    return { name: `sim L${lv}${hop ? ' hopping' : bands ? ' restored' : ''}`, ...analyse(buf), mom: moment(buf), life: life / n, maxVoices: maxV, meanVoices: sumV / n, maxNodes: maxN, base, final: fin, early: mean(.05, .45), late: mean(.55, .95), wall: wall / 1000 / sec, jsPerFrame: jsMs / n, jsWorst: worst, themes: [...amb], events: ev };
  },
  /** the whole ending of a district in the real simulation: the key machine is finished at 14 s, or earlier by the man, who stands beside it */
  async ending(lv, raw = false) {
    const sim = new Sim(5); sim.startLevel = lv; sim.newRun(); restore(sim); sim.events.length = 0; const key = sim.level.things.find(t => t.key), m = sim.man; m.x = key.x + 1; m.z = key.z + 1; m.y = key.y; let at = 0, maxV = 0; const ev = {};
    const { buf, a } = await run(lv === 6 ? 60 : 34, 60, 4, (a, t, dt) => { if (t > 14 && !at && m.work !== key.id) sim.finish(key); sim.step(dt); for (const e of sim.events) { if (e.type === 'finale') at = t; ev[e.type] = (ev[e.type] || 0) + 1; a.onEvent(e, sim); } sim.events.length = 0; a.update(dt, sim.t, sim); maxV = Math.max(maxV, a.stats().voices); });
    return raw ? buf : { name: 'ending ' + LEVELS[lv].theme, ...analyse(buf), mom: moment(buf), at, before: this.level(buf, Math.max(0, at - 6), at - .1), during: this.level(buf, at, at + 7), after: this.level(buf, at + 12, at + 19), maxV, ev };
  },
  async fuzz() { // malformed input: silent no-op before enable(), never a throw, and no internal fault after it
    const bad = [null, undefined, {}, { type: 'nope' }, { type: 'toString' }, { type: '__proto__' }, { type: 'constructor' }], junk = [null, {}, { x: NaN, state: 'toString', act: 'toString' }], sims = [null, undefined, {}, { man: null, level: null, people: null }, { man: {}, level: {}, people: junk, watchers: junk, skitters: junk, pigeons: junk, vehicles: junk }, { man: { x: NaN }, level: { def: { theme: 'toString' }, lamps: junk } }, { man: { x: 0, z: 0, speed: 3, state: 'move', surf: 'toString' }, district: 2, phase: 'play', threat: NaN, dawn: 'q', progress: 'q', level: { def: { theme: 'toString' }, byId: new Map([[7, null]]), lamps: junk, things: [...junk, { sub: 'toString', run: 1 }, { sub: 'engine', run: 1, x: 1, z: 1 }], hollows: junk, bands: [...junk, { kind: 'toString', x0: -9, x1: 9, z0: -9, z1: 9 }], pockets: junk, passages: junk, finale: { kind: 'gardens', k: 1 } }, people: [...junk, { act: 'shovel', state: 'act', show: 1, x: 0, z: 0 }], watchers: [...junk, { x: 1, z: 1, alpha: 1 }], skitters: [...junk, { state: 'rush', list: junk }], pigeons: junk, vehicles: [...junk, { x: 1, z: 1 }] }]; let n = 0;
    const feed = au => { for (const s of sims) { for (const b of bad) au.onEvent(b, s); for (const e of EVENTS) { au.onEvent({ type: e.ev.type }, s); au.onEvent({ type: e.ev.type, x: NaN, z: Infinity, kind: 7, act: {}, role: 5, value: 'q', drop: 'q', amount: {} }, s); n += 2; } au.update(.016, 1, s); au.update(undefined, undefined, s); } };
    const a = createAudio(); feed(a); a.setPaused(true); a.setPaused(false); const pre = { ctxCount, enabled: a.enabled }; const { a: b } = await run(24, 10, 1, (au, t, dt, i) => { const s = sims[i % sims.length]; for (let k = 0; k < 6; k++) { const e = EVENTS[(i * 6 + k) % EVENTS.length].ev; au.onEvent({ type: e.type, x: NaN, kind: k & 1 ? 7 : e.kind, act: k & 1 ? 'toString' : e.act, role: 5, value: 'q', drop: 'q', amount: k & 1 ? {} : 2 }, s); } au.onEvent(bad[i % bad.length], s); au.update(i & 1 ? .2 : undefined, undefined, s); }); return { n, ...pre, faults: b.stats().faults };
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
