// Everything that can be heard: single sounds, engines, beams and machines as loops, short scenes, and per battlefield the ambience and the score. In the game the
// score follows the danger; here it comes in four steps with the same tempo, key and chords, so a player can fade from one to the other.
import { createAudio } from '@game/audio'; import { LEVELS, clamp } from '@game/data'; import { CATALOG } from '@game/catalog'; import { loopOf } from '../../core/sound.js';
const SR = 48000, STEP = 768 / SR; let ids = 1;
const unit = (kind, x = 0, y = 3, z = 0, o = {}) => ({ id: ids++, kind, cat: CATALOG[kind] || {}, x, y, z, vx: 0, vy: 0, vz: 0, speed: 0, hp: 10, maxHp: 10, damage: 0, wreck: 0, heat: 0, power: 1, seed: .4, alive: true, airborne: !!CATALOG[kind]?.air, falling: false, comps: {}, ...o });
const jet = o => ({ id: 0, x: 0, y: 5, z: 0, vx: 0, vy: 0, vz: 9, speed: 9, engine: .8, hp: 100, maxHp: 100, shield: 50, maxShield: 50, alt: 4, gunHeat: 0, evadeT: 0, lock: null, up: {}, alive: true, ...o });
const sim = (i, o) => ({ t: 0, mode: 'attract', phase: 'play', index: i ?? -1, L: i == null ? null : { index: i, def: LEVELS[i] }, ship: null, units: [], structs: [], missiles: [], beams: [], fields: [], bombs: [], shots: [], boss: null, events: [], ...o });

/** frame(audio, sim, t, n) runs 62.5 times per second. bare: leave the ambience out. Its bed has a bus of its own; its single sounds also go straight into the reverb, but they are the only ones that come from a random side */
async function run(sec, seed, s, frame, bare) {
  const n = Math.ceil(sec * SR / 128) * 128, ctx = new OfflineAudioContext(2, n, SR), gains = [], mk = ctx.createGain; if (bare) ctx.createGain = () => { const g = mk.call(ctx); gains.push(g); return g; };
  const a = createAudio({ context: ctx, seed, debug: true }); a.toggle(); if (!a.stats().done) throw new Error('the samples of the game are not ready');
  if (bare) { const near = (g, v) => g && Math.abs(g.gain.value - v) < 1e-4, i = gains.findIndex((g, i) => near(g, .8) && near(gains[i + 1], .66)); if (i < 0) throw new Error('the mixer of the game changed'); gains[i].disconnect(); delete ctx.createGain;
    ctx.createStereoPanner = () => { const p = new StereoPannerNode(ctx); p.connect = n => p.pan.value ? n : AudioNode.prototype.connect.call(p, n); return p; }; }
  const go = i => { const t = i * STEP; s.t = t; frame?.(a, s, t, i); a.update(STEP, t, s); }; go(0); for (let k = 1; k * 768 < n; k++) ctx.suspend(k * 768 / SR).then(() => { go(k); ctx.resume(); });
  const buf = await ctx.startRendering(), f = a.stats().faults; a.dispose(); if (f) throw new Error(`${f} errors inside the game's audio`); return { ctx, buf };
}
const cut = (ctx, buf, from, to = buf.duration) => { const a = Math.round(from * SR), L = Math.min(buf.length, Math.round(to * SR)) - a, o = ctx.createBuffer(2, L, SR); for (let c = 0; c < 2; c++) o.copyToChannel(buf.getChannelData(c).subarray(a, a + L), c); return o; };
const looped = (make, f, sec, fade, seed, { lead = 3, bare } = {}) => async () => { const { ctx, buf } = await run(lead + sec + fade, seed, make(), f, bare); return loopOf(ctx, cut(ctx, buf, lead, lead + sec + fade), fade); };

// ---- single sounds, heard right beside the aircraft. The last value of an entry: that many takes
const E = (name, type, o = {}, takes = 1) => [name, () => ({ type, x: 0, y: 3, z: 0, ...o }), takes], kinds = (name, type, list, o = {}, takes = 1, key = 'kind') => list.map(k => E(`${name}_${k}`, type, { [key]: k, ...o }, takes)), of = (name, type, key, kind, o) => [name, () => ({ type, [key]: unit(kind), ...o }), 1];
const EVENTS = [
  E('shot_cannon', 'shot', { who: 'player', kind: 'cannon' }, 4), ...kinds('shot_enemy', 'shot', ['gun', 'shell', 'flak', 'heavy', 'bolt'], { who: 'foe' }, 3), ...kinds('hit', 'hit', ['metal', 'concrete', 'ground', 'water', 'rock', 'snow', 'shield', 'field'], { who: 'player', kind: 'cannon' }, 3, 'mat'), E('hit_shell', 'hit', { mat: 'ground', kind: 'shell' }, 2),
  E('launch_player', 'launch', { who: 'player', m: { kind: 'player' } }, 2), ...['sam', 'swarm', 'torpedo'].map(k => E('launch_' + k, 'launch', { who: 'foe', m: { kind: k } })), E('bomb_drop', 'drop'), E('flares', 'flare'),
  ...[0, 1, 2, 3].map(b => E('explosion_size_' + b, 'explosion', { r: 1 + b * 2, kind: 'structure', big: b }, 3)), ...kinds('explosion', 'explosion', ['missile', 'bomb', 'air', 'vehicle', 'fuel', 'ship', 'flak', 'boss'], { r: 2.2 }, 2), E('explosion_far', 'explosion', { x: 24, z: -24, r: 3, big: 2, kind: 'structure' }), E('explosion_horizon', 'explosion', { x: 45, z: 45, r: 5, big: 3, kind: 'structure' }),
  of('destroyed_aircraft', 'die', 'e', 'interceptor'), of('destroyed_vehicle', 'die', 'e', 'tank'), of('destroyed_ship', 'die', 'e', 'escort'), of('crash_ground', 'crash', 'e', 'interceptor'), of('crash_ground_heavy', 'crash', 'e', 'bomber'), of('crash_water', 'crash', 'e', 'bomber', { water: true }), of('collapse_building', 'structDown', 's', 'factory'), of('collapse_small', 'structDown', 's', 'streetlamp'),
  of('component_destroyed', 'compDown', 'e', 'escort', { name: 'gunF' }), of('part_torn_off', 'partOff', 'e', 'heavy', { name: 'wing' }), E('splash_small', 'splash', { r: .5 }), E('splash_big', 'splash', { r: 3 }), of('laser_charge_start', 'charge', 'e', 'laser'),
  E('lock', 'lock'), E('lock_lost', 'lockLost'), E('missile_warning', 'warn', { m: null }), E('player_hit', 'hurt', { amount: 8 }), E('player_hit_shield', 'hurt', { amount: 8, shield: true }), E('shield_down', 'shieldDown'), E('scrape', 'scrape'), E('evade', 'evade'), E('overheat', 'overheat'), E('out_of_missiles', 'dry', { what: 'missiles' }), E('boost_on', 'boost', { on: true }), E('boost_off', 'boost', { on: false }),
  ...kinds('pickup', 'pickup', ['repair', 'missiles', 'credits', 'module']), E('resupply', 'resupply'), E('upgrade', 'upgrade', { id: 'hull', level: 1 }), E('progress', 'progress'), ...['power', 'field', 'radar', 'command', 'launch'].map(k => E(`disabled_${k}`, 'effect', { kind: k })), E('restored_power', 'effect', { kind: 'power', on: true }), E('restored_field', 'effect', { kind: 'field', on: true }),
  E('boss_phase', 'bossPhase', { n: 2 }), E('boss_destroyed', 'bossDown'), E('reinforcements', 'reinforce', { n: 3 }), E('new_run', 'newRun'), E('takeover', 'takeover'), E('handback', 'handback'), ...kinds('ui', 'ui', ['move', 'ok', 'back']),
];
/** these contain a phrase of music, in the key of the battlefield */
const STINGERS = { level_start: 'levelStart', objective: 'objective', all_objectives: 'allDone', boss_arrives: 'bossIn', extraction_open: 'extractOpen', extracted: 'extracted', player_lost: 'dead', victory: 'victory' };
const at = 1.5; // the event comes after this many seconds: a lost lock needs a lock before it
const single = (make, seed) => async () => { const ev = make(), s = sim(null); let on = false; const { ctx, buf } = await run(at + 9, seed, s, (a, s, t, n) => { if (n === 0 && ev.type === 'lockLost') a.onEvent({ type: 'lock' }, s); if (!on && t >= at) { on = true; a.onEvent(ev, s); } }); return cut(ctx, buf, at - .02); };
const stinger = (type, i, seed) => async () => (await run(13.8, seed, sim(i, { phase: 'dead' }), (a, s, t, n) => { if (n === 3) a.onEvent({ type }, s); }, true)).buf; // the score itself stays silent for 14 seconds in this phase

// ---- loops
const engine = kind => () => { const e = unit(kind, 0, 3, 0, { speed: (CATALOG[kind].speed || 6) * .8 }); return sim(null, { units: [e], boss: CATALOG[kind].boss ? e : null }); }, fly = o => () => sim(null, { ship: jet(o) }), rocket = (kind, who) => () => sim(null, { missiles: [{ id: ids++, who, kind, x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: 14 }] });
const ray = (kind, on) => () => sim(null, { beams: [{ id: 5, kind, x0: 0, y0: 3, z0: 0, x1: 1, y1: 3, z1: 0, charge: 1, on, w: .1 }] }), near = kind => () => sim(null, { structs: [unit(kind)] });
const LOOPS = {
  jet_cruise: fly(), jet_low: fly({ alt: .9 }), jet_high: fly({ alt: 12 }), jet_boost: fly({ boosting: true, speed: 17, engine: 1.4 }), jet_dive: fly({ vy: -5.4, speed: 13, alt: 5 }), jet_damaged: fly({ hp: 12 }),
  ...Object.fromEntries(['interceptor', 'heavy', 'drone', 'gunship', 'bomber', 'tanker', 'assault', 'fortress', 'tank', 'apc', 'aa', 'truck', 'hover', 'crawler', 'landship', 'train', 'patrol', 'hovercraft', 'escort', 'cargo', 'flagship', 'riverine', 'carrier', 'platform', 'friendship'].map(k => ['engine_' + k, engine(k)])),
  missile_player: rocket('player', 'player'), missile_sam: rocket('sam', 'foe'), missile_swarm: rocket('swarm', 'foe'), torpedo: rocket('torpedo', 'foe'), laser_charging: ray('laser', false), laser_beam: ray('laser', true), heavy_laser_charging: ray('heavy', false), heavy_laser_beam: ray('heavy', true),
  falling_aircraft: () => sim(null, { units: [unit('interceptor', 0, 3, 0, { falling: true, alive: false })] }), energy_field: () => sim(null, { fields: [{ id: 7, x: 0, y: 3, z: 0, r: 6, k: 1 }] }), fire: () => sim(null, { structs: [unit('factory', 0, 3, 0, { alive: false, wreck: 1, heat: 1 })] }), turret_turning: [() => sim(null, { units: [unit('flak', 0, 3, 0, { aim: 0 })] }), (a, s, t) => { s.units[0].aim = t * 1.5; }],
  machine_factory: near('factory'), machine_power: near('reactor'), machine_crane: near('gantry'),
};
// ---- short scenes in which sounds change
const beam = (kind, warm, end) => [end + 1.5, () => sim(null, { beams: [{ id: 5, kind, x0: 4, y0: 1, z0: 0, x1: -10, y1: 6, z1: 3, charge: 0, on: false, w: .1 }] }), (a, s, t) => { const b = s.beams[0]; if (b) { b.charge = clamp((t - .3) / warm, 0, 1); b.on = t > .35 + warm && t < end; } if (t > end) s.beams.length = 0; }];
const SCENES = {
  jet_boost: [6, fly(), (a, s, t) => { const b = t > 1.5 && t < 4; if (b !== !!s.ship.boosting) a.onEvent({ type: 'boost', on: b }, s); Object.assign(s.ship, { boosting: b, speed: b ? 17 : 9, engine: b ? 1.4 : .8 }); }], jet_brake: [4, fly(), (a, s, t) => { s.ship.speed = t < 1.4 ? 17 : Math.max(3, 17 - (t - 1.4) * 13); s.ship.engine = t < 1.4 ? 1.2 : .3; }],
  jet_dive: [5, fly(), (a, s, t) => { s.ship.vy = t > 1 && t < 3.4 ? -5.4 : 0; s.ship.speed = 13; s.ship.alt = Math.max(1, 12 - Math.max(0, t - 1) * 4.6); }], flyby: [4, () => sim(null, { units: [unit('interceptor', -40, 6, 2, { speed: 20 })] }), (a, s, t) => { s.units[0].x = -40 + t * 21; }],
  missile_incoming: [5, () => { const s = sim(null, { ship: jet({ engine: 0, speed: 0 }) }); s.missiles.push({ id: 900, who: 'foe', kind: 'sam', x: 60, y: 5, z: 0, vx: -14, vy: 0, vz: 0, target: s.ship }); return s; }, (a, s, t) => { const m = s.missiles[0]; m.x = 60 - t * 14; if (m.x < .5) m.dead = true; }],
  lock_on: [3, () => { const s = sim(null, { ship: jet() }); s.ship.lock = { e: s, k: 0 }; return s; }, (a, s, t) => { const l = s.ship.lock; if (l) { l.k = Math.min(1, t / 1.6); if (l.k === 1) { a.onEvent({ type: 'lock' }, s); s.ship.lock = null; } } }], laser: beam('laser', 1.6, 3.6), heavy_laser: beam('heavy', 2.4, 4.6),
  aircraft_falls: [6, () => sim(null, { units: [unit('interceptor', 6, 12, 0, { falling: true, alive: false })] }), (a, s, t) => { const e = s.units[0]; if (!e) return; e.y = 12 - t * 4; if (e.y < 0) { s.units.length = 0; a.onEvent({ type: 'crash', e, x: e.x, y: 0, z: e.z }, s); a.onEvent({ type: 'explosion', x: e.x, y: 0, z: e.z, r: 2, big: 1, kind: 'air' }, s); } }],
  cannon_burst: [6, () => sim(null, { shot: -1 }), (a, s, t) => { const n = Math.floor(t * 11); if (t > .3 && t < 4.2 && n !== s.shot) { s.shot = n; a.onEvent({ type: 'shot', who: 'player', kind: 'cannon', x: 0, y: 5, z: 0 }, s); } }],
};
// ---- the score. Danger is set by silent things standing about; 4 chords of 3 bars (calm, contact) or of 2 bars (combat, boss), looped after whole rounds
const danger = n => Array.from({ length: n }, () => ({ id: ids++, kind: '-', cat: {}, x: 20, y: 0, z: 0, alive: true })), MUSIC = { calm: [0, 3], contact: [8, 3], combat: [20, 2], boss: [0, 2, true] }, BPM = { port: 84, desert: 92, snow: 76, flood: 80, city: 88, sea: 96, terminus: 100 };
const music = (i, [n, bars, boss], seed) => { const theme = LEVELS[i].theme, bar = theme === 'sea' ? 60 / 96 / 4 * 1.3333 * 12 : 240 / BPM[theme], round = bar * bars * 4; return looped(() => sim(i, { units: danger(n), boss: boss ? { alive: true } : null }), null, round * Math.round(90 / round), bar, seed, { lead: 1.5 + round, bare: true }); };
export const sounds = () => [
  ...EVENTS.flatMap(([name, make, takes], i) => Array.from({ length: takes }, (_, k) => ({ name: `events/${name}${takes > 1 ? '_' + (k + 1) : ''}`, render: single(make, 7 + i + k * 101) }))),
  ...Object.entries(LOOPS).map(([name, f]) => ({ name: 'loops/' + name, loop: true, render: looped(...(Array.isArray(f) ? f : [f, null]), 8, 1.5, 9) })), ...Object.entries(SCENES).map(([name, [sec, make, f]]) => ({ name: 'scenes/' + name, render: async () => (await run(sec, 5, make(), f)).buf })),
  // the score is silent for the first 14 seconds after a loss: losing again every 10 seconds leaves the ambience alone
  ...LEVELS.map((l, i) => ({ name: `ambience/${i + 1}_${l.theme}`, loop: true, render: looped(() => sim(i), (a, s, t) => { s.phase = t % 10 < .1 ? 'play' : 'dead'; }, 60, 5, 5 + i) })),
  ...LEVELS.flatMap((l, i) => [...Object.entries(MUSIC).map(([n, m]) => ({ name: `music/${i + 1}_${l.theme}/${n}`, loop: true, render: music(i, m, 15 + i) })), ...Object.entries(STINGERS).map(([n, type]) => ({ name: `music/${i + 1}_${l.theme}/stinger_${n}`, render: stinger(type, i, 25 + i) }))]),
];
