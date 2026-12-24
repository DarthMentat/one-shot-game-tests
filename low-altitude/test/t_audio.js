// Browser side of the audio test (bundled and driven by t_audio_run.mjs): renders createAudio() through OfflineAudioContexts with a small fake simulation.
import { Sim } from '../src/sim.js'; import { Pilot } from '../src/pilot.js';
import { createAudio } from '../src/audio.js';
import { LEVELS, RNG, clamp } from '../src/data.js';
import { CATALOG as CAT } from '../src/catalog.js';
import { analyse, lufs, draw } from './t_audio_dsp.js';
const SR = 48000;

// independent bookkeeping: every node with an outgoing connection, and every real AudioContext ever constructed
const linked = new Set(), con = AudioNode.prototype.connect, dis = AudioNode.prototype.disconnect; let ctxCount = 0;
AudioNode.prototype.connect = function (...a) { linked.add(this); return con.apply(this, a); };
AudioNode.prototype.disconnect = function (...a) { linked.delete(this); return dis.apply(this, a); };
const AC = window.AudioContext; window.AudioContext = class extends AC { constructor(o) { super(o); ctxCount++; } };

let ids = 1;
const unit = (kind, x, y, z, o = {}) => ({ id: ids++, kind, cat: CAT[kind] || {}, x, y, z, vx: 0, vy: 0, vz: 0, speed: 0, hp: 10, maxHp: 10, damage: 0, wreck: 0, heat: 0, power: 1, seed: .4, alive: true, aim: 0, airborne: !!CAT[kind]?.air, falling: false, comps: {}, ...o });
const ship = (o = {}) => ({ id: 0, x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 9, speed: 9, engine: .8, hp: 100, maxHp: 100, shield: 50, maxShield: 50, alt: 4, gunHeat: 0, overheat: false, boosting: false, evadeT: 0, lock: null, up: {}, alive: true, ...o });
const fake = (idx = 0, o = {}) => ({ t: 0, mode: 'player', phase: 'play', index: idx, L: { index: idx, def: LEVELS[idx] }, ship: ship(), units: [], structs: [], missiles: [], beams: [], fields: [], bombs: [], shots: [], boss: null, events: [], ...o });
const bare = (o = {}) => fake(0, { L: null, index: -1, ...o }); // no battlefield: no ambience, no score

const E = (type, o = {}, tag = '') => ({ name: type + (tag && '-' + tag), ev: { type, x: 3, y: 4, z: -3, ...o } });
const kinds = (type, list, key = 'kind', o = {}) => list.map(k => E(type, { [key]: k, ...o }, k));
const EVENTS = [
  E('shot', { who: 'player', kind: 'cannon' }, 'cannon'), ...kinds('shot', ['gun', 'shell', 'flak', 'heavy', 'bolt'], 'kind', { who: 'foe' }),
  ...kinds('hit', ['metal', 'concrete', 'ground', 'water', 'rock', 'snow', 'shield', 'field'], 'mat', { who: 'player', kind: 'cannon' }), E('hit', { mat: 'ground', kind: 'shell' }, 'shell'),
  E('launch', { who: 'player', m: { kind: 'player' } }, 'player'), ...['sam', 'swarm', 'torpedo'].map(k => E('launch', { who: 'foe', m: { kind: k } }, k)), E('drop'), E('flare'),
  ...[0, 1, 2, 3].map(b => E('explosion', { r: 1 + b * 2, kind: 'structure', big: b }, 'size' + b)), ...kinds('explosion', ['missile', 'bomb', 'air', 'vehicle', 'fuel', 'ship', 'flak', 'boss'], 'kind', { r: 2.2 }),
  E('explosion', { x: 24, z: -24, r: 3, big: 2, kind: 'structure' }, 'far'), E('explosion', { x: 45, z: 45, r: 5, big: 3, kind: 'structure' }, 'horizon'),
  E('die', { e: unit('interceptor', 3, 5, 0) }, 'air'), E('die', { e: unit('tank', 3, 0, 0) }, 'tank'), E('die', { e: unit('escort', 3, 0, 0) }, 'ship'),
  E('crash', { e: unit('interceptor', 3, 0, 0) }), E('crash', { e: unit('bomber', 3, 0, 0), water: true }, 'water'), E('structDown', { s: unit('factory', 3, 0, 0) }, 'factory'), E('structDown', { s: unit('streetlamp', 3, 0, 0) }, 'lamp'),
  E('compDown', { e: unit('escort', 3, 0, 0), name: 'gunF' }), E('partOff', { e: unit('heavy', 3, 5, 0), name: 'wing' }), E('splash', { r: .5 }, 'small'), E('splash', { r: 3 }, 'big'), E('charge', { e: unit('laser', 3, 0, 0) }),
  E('lock'), E('lockLost'), E('warn', { m: null }), E('hurt', { amount: 8 }), E('hurt', { amount: 8, shield: true }, 'shield'), E('shieldDown'), E('scrape'), E('evade'), E('overheat'), E('dry', { what: 'missiles' }),
  E('boost', { on: true }, 'on'), E('boost', { on: false }, 'off'), ...kinds('pickup', ['repair', 'missiles', 'credits', 'module']), E('resupply'), E('upgrade', { id: 'hull', level: 1 }), E('objective'), E('progress'),
  ...kinds('effect', ['power', 'field', 'radar', 'command', 'launch']), E('effect', { kind: 'power', on: true }, 'power-on'), E('effect', { kind: 'field', on: true }, 'field-on'),
  E('allDone'), E('bossIn'), E('bossPhase', { n: 2 }), E('bossDown'), E('reinforce', { n: 3 }), E('extractOpen'), E('extracted'), E('levelStart', { index: 0 }), E('dead'), E('victory'), E('newRun'), E('takeover'), E('handback'),
  ...kinds('ui', ['move', 'ok', 'back']),
];

/** no comparable edge nearby: the edges of a saw wave come back every period */
function lone(d, i) { for (let k = Math.max(0, i - 3200), e = Math.min(d.length, i + 3200); k < e; k++) if (Math.abs(k - i) > 6 && d[k] > d[i] * .35) return false; return true; }
/** isolated jumps in a signal that is smooth before and after them (loop seams, cut-off sounds) */
function clicks(buf, from = 0) {
  let n = 0; const W = 240;
  for (let c = 0; c < 2; c++) {
    const x = buf.getChannelData(c), sum = new Float64Array(x.length + 1), d = new Float32Array(x.length);
    for (let i = 2; i < x.length; i++) d[i] = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
    for (let i = 0; i < x.length; i++) sum[i + 1] = sum[i] + d[i];
    for (let i = Math.floor(from * SR) + W + 4; i < x.length - W - 5; i++) if (d[i] > .003 && d[i] > 14 * (sum[i - 3] - sum[i - 3 - W]) / W && d[i] > 14 * (sum[i + 4 + W] - sum[i + 4]) / W && lone(d, i)) { n++; i += W; }
  }
  return n;
}
function wav(buf) {
  const n = buf.length, d = new Int16Array(n * 2), a = buf.getChannelData(0), b = buf.getChannelData(1); for (let i = 0; i < n; i++) { d[i * 2] = clamp(a[i], -1, 1) * 32767; d[i * 2 + 1] = clamp(b[i], -1, 1) * 32767; }
  const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s);
}

/** renders `sec` seconds; frame(audio, sim, t, dt, i) runs about 60 times per second before update() */
async function run(sec, sim, frame, o = {}) {
  const n = Math.ceil(sec * SR / 128) * 128, c = new OfflineAudioContext(2, n, SR), base = linked.size, a = createAudio({ context: c, seed: o.seed ?? 5, debug: true }), step = 768 / SR; a.toggle();
  const st = { maxVoices: 0, sumV: 0, maxNodes: 0, js: 0, worst: 0, frames: 0 }; let i = 0;
  const go = () => {
    const t = i * step, b = performance.now(); if (!sim.step) sim.t = t; frame?.(a, sim, t, step, i); a.update(step, t, sim); const d = performance.now() - b, s = a.stats(); st.js += d; if (i) st.worst = Math.max(st.worst, d); st.frames++;
    st.maxVoices = Math.max(st.maxVoices, s.voices); st.sumV += s.voices; st.maxNodes = Math.max(st.maxNodes, s.nodes); o.each?.(s, t); i++;
  };
  go(); for (let k = 1; k * 768 < n; k++) c.suspend(k * 768 / SR).then(() => { go(); c.resume(); });
  const w = performance.now(), buf = await c.startRendering(); st.wall = (performance.now() - w) / 1000 / sec; st.end = a.stats(); st.linked = linked.size - base; a.dispose(); return { buf, st };
}
const at3 = fn => (a, s, t, dt, k) => { if (k === 3) fn(a, s); };
async function event(i, seed) {
  const q = EVENTS[i], sec = /bossDown|victory|dead|allDone|extracted/.test(q.name) ? 14 : 8, { buf, st } = await run(sec, bare({ ship: null }), at3((a, s) => { if (q.name === 'lockLost') a.onEvent({ type: 'lock' }, s); a.onEvent(q.ev, s); }), { seed }); return { buf, name: q.name, faults: st.end.faults };
}

const orbit = (e, t, r, w) => { e.x = Math.cos(t * w) * r; e.z = Math.sin(t * w) * r; e.speed = r * w; };
const off = s => { s.ship.alive = false; }; // the player's own engine is silent
const beam = (kind, x) => s => { off(s); s.beams.push(s._l = { id: 5, kind, x0: x, y0: 1, z0: 0, x1: -10, y1: 6, z1: 3, charge: 0, on: false, w: .1 }); };
const fire = (warm, end) => (s, t) => { s._l.charge = clamp((t - .3) / warm, 0, 1); s._l.on = t > .35 + warm && t < end; if (t > end) s.beams.length = 0; };
/** continuous sounds: name -> [seconds, set-up(sim), frame(sim, t, audio)] */
const CASES = {
  'jet-cruise': [5], 'jet-low': [5, s => { s.ship.alt = .9; }], 'jet-high': [5, s => { s.ship.alt = 12; }],
  'jet-boost': [6, null, (s, t) => { const b = t > 1.5 && t < 4; s.ship.boosting = b; s.ship.speed = b ? 17 : 9; s.ship.engine = b ? 1.4 : .8; }],
  'jet-dive': [5, null, (s, t) => { s.ship.vy = t > 1 && t < 3.4 ? -5.4 : 0; s.ship.speed = 13; s.ship.alt = Math.max(1, 12 - Math.max(0, t - 1) * 4.6); }],
  'jet-brake': [4, null, (s, t) => { s.ship.speed = t < 1.4 ? 17 : Math.max(3, 17 - (t - 1.4) * 13); s.ship.engine = t < 1.4 ? 1.2 : .3; }], 'jet-damaged': [5, s => { s.ship.hp = 12; }],
  ...Object.fromEntries(['interceptor', 'heavy', 'drone', 'gunship', 'bomber', 'tank', 'hover', 'crawler', 'train', 'patrol', 'escort'].map(k => ['engine-' + k, [5, s => { off(s); s.units.push(s._e = unit(k, 6, 5, 0)); }, (s, t) => orbit(s._e, t, 7, CAT[k]?.air ? 1 : .3)]])),
  'boss-fortress': [6, s => { off(s); s.units.push(unit('fortress', 9, 7, -4, { speed: 2 })); }],
  'flyby': [4, s => { off(s); s.units.push(s._e = unit('interceptor', -40, 6, 2, { speed: 20 })); }, (s, t) => { s._e.x = -40 + t * 21; }],
  'missile-incoming': [5, s => { s.missiles.push(s._m = { id: 900, who: 'foe', kind: 'sam', x: 60, y: 5, z: 0, vx: -14, vy: 0, vz: 0, target: s.ship }); }, (s, t) => { s._m.x = 60 - t * 14; if (s._m.x < .5) s._m.dead = true; }],
  'locking': [3, null, (s, t) => { s.ship.lock = { e: s, k: Math.min(1, t / 1.6) }; }],
  'laser': [5, beam('laser', 8), fire(1.6, 3.6)], 'laser-heavy': [6, beam('heavy', 12), fire(2.4, 4.6)],
  'falling': [5, s => { off(s); s.units.push(s._e = unit('interceptor', 6, 12, 0, { falling: true, alive: false })); }, (s, t) => { s._e.y = 12 - t * 4; if (s._e.y < 0) s.units.length = 0; }],
  'field': [4, s => { off(s); s.fields.push({ id: 7, x: 6, y: 0, z: 0, r: 6, k: 1 }); }], 'fire': [5, s => { off(s); s.structs.push(unit('factory', 4, 0, 2, { alive: false, wreck: 1, heat: 1 })); }],
  'turret': [4, s => { off(s); s.units.push(s._e = unit('flak', 5, 0, 0)); }, (s, t) => { s._e.aim = Math.sin(t * 1.6) * 1.4; }],
  'machines': [5, s => { off(s); s.structs.push(unit('factory', 5, 0, 0), unit('reactor', -5, 0, 2)); }],
  'cannon-burst': [6, null, (s, t, a) => { const n = Math.floor(t * 11); if (t > .3 && t < 4.2 && n !== s._n) { s._n = n; a.onEvent({ type: 'shot', who: 'player', kind: 'cannon', x: 0, y: 5, z: 0 }, s); if (n % 2) a.onEvent({ type: 'hit', who: 'player', mat: 'metal', x: 5, y: 1, z: 5 }, s); } }],
};
async function loop(name) { const [sec, init, f] = CASES[name], s = bare(); init?.(s); let top = 0; const r = await run(sec, s, (a, q, t) => f?.(q, t, a), { each: x => { top = Math.max(top, x.chains); } }); return { ...r, top, name }; }
async function calm(i) { return { ...(await run(26, fake(i))), name: 'calm-' + LEVELS[i].theme }; }

/** one minute: calm flight, contact, gun fight, ground attack, damage, power failure, boss, its end, calm */
function battle(idx) {
  const r = new RNG(9 + idx), s = fake(idx), g = {}, wet = LEVELS[idx].theme === 'snow' ? 'snow' : 'water'; let n = -1;
  const every = (k, dt, t) => { if (t < (g[k] ?? 0)) return false; g[k] = t + dt * r.range(.7, 1.3); return true; }, once = k => !g[k] && (g[k] = 1);
  for (let i = 0; i < 12; i++) s.structs.push(unit(['factory', 'gantry', 'reactor', 'warehouse'][i % 4], r.range(-20, 20), 0, 20 + i * 14));
  const frame = (a, q, t, dt) => {
    const p = s.ship, fight = t > 10 && t < 55, ev = (type, o = {}) => a.onEvent({ type, x: p.x + r.range(-9, 9), y: 1, z: p.z + r.range(-9, 9), ...o }, s), y = 5.5 + 3.4 * Math.sin(t * .5);
    p.boosting = (t > 12 && t < 14) || (t > 30 && t < 32); p.speed += ((p.boosting ? 17 : fight ? 8 + 4 * Math.sin(t) : 9) - p.speed) * dt * 1.5; p.engine = p.boosting ? 1.4 : .7 + .2 * Math.sin(t * .7); p.z += p.speed * dt; p.vz = p.speed; p.vy = (y - p.y) / dt; p.y = p.alt = y; p.hp = t > 40 && t < 50 ? 24 : 80;
    if (once('start')) ev('levelStart', { index: idx });
    if (t > 9 && once('wave')) { ev('reinforce', { n: 3 }); for (const k of ['interceptor', 'interceptor', 'drone', 'gunship']) s.units.push(unit(k, p.x + r.range(-30, 30), 6, p.z + 30, { ph: r.range(0, 6) })); }
    for (const e of s.units) {
      if (e.alive && e.ph !== undefined) { const R = 7 + 5 * Math.sin(t * .4 + e.ph), x = p.x + Math.cos(t * .8 + e.ph) * R, z = p.z + Math.sin(t * .8 + e.ph) * R; e.speed = Math.hypot(x - e.x, z - e.z) / dt; e.x = x; e.z = z; e.aim = Math.sin(t + e.ph); }
      else if (e.falling) { e.y -= dt * 4; if (e.y < 0) { e.falling = false; ev('crash', { e, x: e.x, z: e.z }); ev('explosion', { x: e.x, z: e.z, r: 2, big: 1, kind: 'air' }); } }
    }
    if (fight) {
      if (Math.sin(t * 1.3) > -.2 && Math.floor(t * 11) !== n) { n = Math.floor(t * 11); ev('shot', { who: 'player', kind: 'cannon', x: p.x, y: p.y, z: p.z }); if (n % 3) ev('hit', { who: 'player', mat: r.pick(['metal', 'concrete', 'ground', wet]) }); }
      if (every('gun', .13, t)) ev('shot', { who: 'foe', kind: r.pick(['gun', 'gun', 'gun', 'bolt']) });
      if (every('flak', .5, t)) { ev('shot', { who: 'foe', kind: 'flak' }); ev('explosion', { y: p.y, r: .8, kind: 'flak', big: 0 }); }
      if (every('shell', 1.7, t)) { ev('shot', { who: 'foe', kind: 'shell' }); ev('hit', { mat: 'ground', kind: 'shell' }); }
      if (every('msl', 2.6, t)) { const m = { id: ids++, who: 'player', kind: 'player', x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 20, t }; s.missiles.push(m); ev('launch', { who: 'player', m, x: p.x, z: p.z }); }
      if (every('sam', 5, t)) { const m = { id: ids++, who: 'foe', kind: 'sam', x: p.x + 24, y: 1, z: p.z + 12, vx: -11, vy: 1, vz: 4, t, target: p }; s.missiles.push(m); ev('launch', { who: 'foe', m, x: m.x, z: m.z }); ev('warn', { m }); }
      if (every('bomb', 6, t)) { ev('drop'); g.b = t + .9; } if (every('ev', 7, t)) ev('evade');
    }
    for (const m of s.missiles) {
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; if (t - m.t < (m.who === 'foe' ? 2.1 : 1)) continue; m.dead = true; ev('explosion', { x: m.x, z: m.z, r: 1.4, kind: 'missile', big: 1 });
      if (m.who === 'foe') { if (r.next() < .5) ev('hurt', { amount: 9, shield: t < 30 }); continue; }
      const e = every('kill', 3, t) && s.units.find(e => e.alive && e.ph !== undefined);
      if (e) { e.alive = false; e.falling = true; ev('die', { e, x: e.x, z: e.z }); s.units.push(unit(r.pick(['interceptor', 'heavy', 'drone']), p.x + 30, 6, p.z, { ph: r.range(0, 6) })); }
      else { ev('explosion', { x: m.x, z: m.z, r: 3, big: 2, kind: r.pick(['structure', 'fuel']) }); ev('structDown', { s: s.structs[0], x: m.x, z: m.z }); }
    }
    s.missiles = s.missiles.filter(m => !m.dead); if (g.b && t > g.b) { g.b = 0; ev('explosion', { r: 2.6, big: 2, kind: 'bomb' }); if (t > 20 && once('obj')) ev('objective'); }
    if (t > 26 && once('power')) { ev('effect', { kind: 'power', on: false }); for (const e of s.structs) e.power = 0; }
    if (t > 33 && once('boss')) { s.boss = unit('fortress', p.x + 8, 7, p.z + 12, { speed: 2 }); s.units.push(s.boss); ev('bossIn', { e: s.boss }); }
    if (s.boss) { s.boss.x = p.x + 9; s.boss.z = p.z + 10 * Math.sin(t * .3); if (every('hv', 3.2, t)) ev('shot', { who: 'foe', kind: 'heavy' }); if (t > 43 && once('phase')) ev('bossPhase', { e: s.boss, n: 2 }); }
    if (t > 52 && once('end')) { ev('bossDown', { e: s.boss }); s.boss = null; s.units.length = 0; for (let i = 0; i < 6; i++) ev('explosion', { r: 6, big: 3, kind: 'boss' }); }
  };
  return [s, frame];
}
const cut = (buf, a, len) => { const c = new AudioBuffer({ length: SR * len, numberOfChannels: 2, sampleRate: SR }); for (let k = 0; k < 2; k++) c.copyToChannel(buf.getChannelData(k).subarray(a * SR, (a + len) * SR), k); return c; };

window.T = {
  names: EVENTS.map(e => e.name), cases: Object.keys(CASES), themes: LEVELS.map(l => l.theme),
  missing() { const have = new Set(EVENTS.map(e => e.ev.type)); return createAudio().stats().types.filter(t => !have.has(t)); },
  async event(i, seed, keep) { const { buf, name, faults } = await event(i, seed); return { ...analyse(buf), name, faults, wav: keep ? wav(buf) : 0 }; },
  async loop(n, keep) { const { buf, st, top } = await loop(n); return { ...analyse(buf, .5), name: n, clicks: clicks(buf, .5), top, faults: st.end.faults, wav: keep ? wav(buf) : 0 }; },
  async calm(i, keep) { const { buf, st, name } = await calm(i); return { ...analyse(buf, 6), name, clicks: clicks(buf, 1), faults: st.end.faults, wav: keep ? wav(buf) : 0 }; },
  /** ambience and score without the aircraft, with a threat of 0 or 1 */
  async part(i, hot, keep) { const s = fake(i, { ship: hot ? ship({ alive: false }) : null }); if (hot) s.boss = { alive: true }; const { buf, st } = await run(34, s); return { ...analyse(buf, 10), name: (hot ? 'score-' : 'bed-') + LEVELS[i].theme, clicks: clicks(buf, 1), faults: st.end.faults, wav: keep ? wav(buf) : 0 }; },
  async battle(i, keep, sec = 60) {
    const [s, f] = battle(i), lv = [], { buf, st } = await run(sec, s, f, { each: (x, t) => { if (Math.floor(t / 5) >= lv.length) lv.push(+x.level.toFixed(2)); } }), seg = []; for (let a = 0; a + 5 <= sec; a += 5) seg.push(+lufs(cut(buf, a, 5)).toFixed(1));
    return { ...analyse(buf), name: 'battle-' + LEVELS[i].theme, ...st, faults: st.end.faults, seg, lv, wav: keep ? wav(buf) : 0 };
  },
  /** the real game played by its pilot, from `skip` seconds after the start of a battlefield */
  async real(i, keep, skip = 40, sec = 60) {
    const s = new Sim({ seed: 5 + i, start: i }), pilot = new Pilot(s), count = {}, odd = new Set(), known = new Set(createAudio().stats().types), lv = []; s.auto = false; for (let t = 0; t < skip; t += 1 / 60) { s.step(1 / 60, pilot.input(1 / 60)); s.events.length = 0; }
    const { buf, st } = await run(sec, s, (a, q, t, dt) => { s.step(dt, pilot.input(dt)); for (const e of s.events) { const k = e.type + (e.kind && /shot|expl/.test(e.type) ? '.' + e.kind : ''); count[k] = (count[k] || 0) + 1; if (!known.has(e.type)) odd.add(e.type); a.onEvent(e, s); } s.events.length = 0; }, { each: (x, t) => { if (Math.floor(t / 5) >= lv.length) lv.push(+x.level.toFixed(2)); } });
    const seg = []; for (let a = 0; a + 5 <= sec; a += 5) seg.push(+lufs(cut(buf, a, 5)).toFixed(1)); return { ...analyse(buf), name: 'real-' + LEVELS[i].theme, ...st, faults: st.end.faults, dropped: st.end.dropped, seg, lv, count, odd: [...odd], phase: s.phase, wav: keep ? wav(buf) : 0 };
  },
  /** many equal events in one frame */
  async pile(type, n) { const { buf, st } = await run(4, bare({ ship: null }), at3((a, s) => { for (let i = 0; i < n; i++) a.onEvent({ type, x: i % 5 - 2, y: 3, z: i % 3 - 1, r: 6, big: 3, kind: 'boss', mat: 'metal' }, s); })); return { ...analyse(buf), name: `${type} x${n}`, maxVoices: st.maxVoices }; },
  async pan() { const o = []; for (const [x, z] of [[7, -7], [-7, 7], [4, 4], [30, -30]]) { const s = bare(); off(s); const { buf } = await run(2, s, at3(a => a.onEvent({ type: 'shot', who: 'foe', kind: 'shell', x, y: 5, z }, s))); o.push([0, 1].map(c => Math.sqrt(buf.getChannelData(c).reduce((q, v) => q + v * v, 0) / buf.length))); } return o; },
  async variety(i) { const c = [], l = []; for (let s = 1; s < 9; s++) { const m = analyse((await event(i, s * 101)).buf); c.push(m.centroid); l.push(m.rms); } const v = a => { const m = a.reduce((x, y) => x + y) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) / m; }; return [v(c), v(l)]; },
  async fuzz() {
    const n = ctxCount, z = createAudio(); z.onEvent({ type: 'shot' }); z.update(.016, 0, null); z.setPaused(true); z.setPaused(false); const before = { ctx: ctxCount - n, enabled: z.enabled }, r = new RNG(3); let threw = 0;
    const odd = [undefined, null, NaN, Infinity, -1, 0, 1e9, 'x', {}, [], true], types = [...z.stats().types, 'ui', 'constructor', '__proto__', 'toString', 'nope'], bad = [null, {}, { x: NaN }, { x: 0, z: 0 }], sims = [null, undefined, {}, fake(3), { ship: {} }, { ship: { x: NaN, lock: {} }, units: bad, missiles: bad, beams: bad, fields: bad, structs: bad }];
    const { buf, st } = await run(6, fake(0), a => { for (let k = 0; k < 3; k++) { const e = { type: r.pick(types) }; for (const f of ['x', 'y', 'z', 'r', 'big', 'kind', 'mat', 'who', 'e', 's', 'm', 'o', 'amount', 'on', 'water', 'n']) if (r.next() < .5) e[f] = r.pick(odd); try { a.onEvent(e, r.pick(sims)); a.onEvent(null); a.onEvent({}); if (r.next() < .2) a.update(r.pick(odd), r.pick(odd), r.pick(sims)); } catch (x) { threw++; console.log(x.stack); } } });
    const m = analyse(buf); return { ...before, threw, faults: st.end.faults, nan: m.nan, peak: m.peak, maxVoices: st.maxVoices };
  },
  async soak(sec) { const nodes = [], [s, f] = battle(1), { buf, st } = await run(sec, s, (a, q, t, dt, i) => { if (t < sec - 25) f(a, q, 10 + t % 40, dt, i); else { s.units.length = s.missiles.length = s.structs.length = 0; s.boss = null; s.ship.boosting = false; } }, { each: (x, t) => { if (Math.floor(t / 5) >= nodes.length) nodes.push(x.nodes); } }); return { ...analyse(buf), name: 'soak', nodes, maxVoices: st.maxVoices, linked: st.linked, faults: st.end.faults }; },
  async sheet(list, cols) {
    const w = 380, h = 260, names = list.split(','), cv = document.createElement('canvas'); cv.width = w * Math.min(cols, names.length); cv.height = h * Math.ceil(names.length / cols); const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.font = '13px sans-serif';
    for (let i = 0; i < names.length; i++) { const n = names[i], k = EVENTS.findIndex(e => e.name === n), { buf } = k >= 0 ? await event(k, 7) : CASES[n] ? await loop(n) : n.startsWith('calm-') ? await calm(LEVELS.findIndex(l => l.theme === n.slice(5))) : await run(60, ...battle(+n.slice(6) || 0)); draw(g, i % cols * w, Math.floor(i / cols) * h, w - 6, h - 8, n, buf, k >= 0 ? Math.min(buf.duration, Math.max(.3, analyse(buf).dur * 1.15)) : buf.duration); }
    return cv.toDataURL('image/png');
  },
  /** real AudioContext, started by the click of the test */
  async live() {
    const a = window.audio, w = ms => new Promise(f => setTimeout(f, ms)), o = [], st = () => o.push(a.context.state), s = fake(0), t0 = performance.now(); let stall = 0, p = t0, on = true, readyAt = 0, doneAt = 0;
    const tick = () => { const n = performance.now(); stall = Math.max(stall, n - p); p = n; a.update(.016, n / 1000, s); const x = a.stats(); if (x.ready && !readyAt) readyAt = n - t0; if (x.done && !doneAt) doneAt = n - t0; if (on) setTimeout(tick, 0); };
    tick(); while (!doneAt && p - t0 < 20000) await w(50); const worst = stall; await w(400);
    a.setPaused(true); await w(300); st(); a.onEvent({ type: 'ui', kind: 'ok' }); await w(150); st(); await w(1200); st(); o.push(a.toggle(), a.toggle()); await w(400); st(); a.setPaused(false); await w(200); st(); o.push(a.toggle()); await w(500); st(); o.push(a.enabled, a.toggle()); await w(200); st();
    const x = a.stats(); on = false; await w(30); a.dispose(); o.push(a.enabled); return { sync: window.syncMs, first: window.firstOn, contexts: ctxCount, readyAt, doneAt, stall: worst, faults: x.faults, nodes: x.nodes, o };
  },
};
document.addEventListener('click', () => { const a = window.audio = createAudio({ debug: true }), t = performance.now(); window.firstOn = a.toggle(); window.syncMs = performance.now() - t; });
