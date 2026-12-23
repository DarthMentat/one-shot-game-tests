// Everything that can be heard: single sounds, paw steps, continuous sounds as loops, the ambience of the districts with its occasional sounds, the tunes, and the samples all of it is made of.
import { createAudio } from '@game/audio'; import { LEVELS, CURIOS } from '@game/data'; import { loopOf } from '../../core/sound.js';
const SR = 48000, SURF = ['cobble', 'stone', 'wood', 'dirt', 'soft', 'water'], E = (name, o = {}) => [name, { type: name, ...o }], kinds = (type, list, key = 'kind', o = {}) => list.map(k => [`${type}_${k}`, { type, [key]: k, ...o }]);
const EVENTS = [
  E('level', { district: 0 }), E('advance', { next: 1 }), ...['lost', 'home', 'crossed', 'escape', 'scratch', 'dash', 'slip', 'splash', 'bump', 'sleep', 'eat', 'meow', 'homeDoor', 'driver', 'drayGo', 'bowl', 'lampLit', 'thud', 'gateOpen', 'yelp', 'caught', 'swipe', 'rivalYields', 'squeak', 'flutter'].map(n => E(n)), E('ability', { kind: 'leap', level: 1 }), E('exitFound', { kind: 'gap' }), E('exitOpen', { kind: 'gate' }), E('climb', { kind: 'climb' }), E('whoa', { x2: 1 }), E('whistle', { hold: true }),
  ...kinds('discover', ['curio', 'route', 'courtyard', 'friend']), ...kinds('scare', ['dog', 'crash', 'vehicle', 'rival', 'bump'], 'kind', { amount: 1.2 }), ...kinds('jump', ['up', 'down', 'hop'], 'kind', { surf: 'cobble' }), ...kinds('land', SURF, 'surf', { drop: 1, hard: false }), ['land_hard', { type: 'land', surf: 'cobble', drop: 3.2, hard: true }],
  ...kinds('hiss', ['cat', 'rival'], 'who'), ...kinds('act', ['stretch', 'watch', 'cower', 'look', 'sit'], 'act'), ...kinds('treat', ['fish', 'milk', 'bowl'], 'kind', { value: 2 }), ...kinds('sniff', CURIOS), ...kinds('greet', ['nurse', 'butcher'], 'role'), ...kinds('work', ['lift', 'drop', 'roll', 'lamp', 'pack'], 'act'),
  ...kinds('bark', ['alert', 'chase', 'run', 'baffled']), ['bark_watchdog', { type: 'bark', kind: 'alert', watchdog: 1 }], ...kinds('creak', ['topple', 'bale', 'pot']), ...kinds('crash', ['crate', 'bale', 'pot']), ...kinds('rustle', ['papers', 'can', 'leaves', 'bottle', 'basket', 'apple', 'cabbage', 'ball']),
];
const cat = () => ({ x: 0, y: 0, z: 0, gy: 0, vx: 0, vz: 0, speed: 0, state: 'move', st: 0, act: null, crouch: 0, low: false, stalk: false, wet: 0, surf: 'cobble', jump: null });
const world = (i, o) => ({ level: { def: LEVELS[i], lamps: [], bands: [{ kind: 'street', x0: -50, x1: 50, z0: -50, z1: 50 }], passages: [], pockets: [], hazards: [], props: [] }, district: i, phase: 'play', homeState: 'closed', people: [], dogs: [], cats: [], rats: [], pigeons: [], vehicles: [], loose: [], dray: null, cat: cat(), ...o });
/** a world without the ambience of a district */
const hush = () => { const s = world(1); s.level.def = {}; s.district = 99; return s; };
async function run(sec, seed, step, hz = 20) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * SR), SR), a = createAudio({ context: ctx, seed, debug: true }); await a.enable(); for (let i = 1; i < sec * hz - 1; i++) ctx.suspend(i / hz).then(() => { try { step(a, ctx.currentTime, 1 / hz, i); } finally { ctx.resume(); } }); return { ctx, buf: await ctx.startRendering() };
}
const loud = b => { for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) if (Math.abs(v) > .002) return true; return false; };
/** some sounds are left to chance in the game: the first seed that lets it be heard */
async function heard(sec, seed, step, hz) { let b; for (let k = 0; k < 16; k++) { b = (await run(sec, seed + k, step, hz)).buf; if (loud(b)) break; } return b; }
// (the cat does not ask twice in a short time, not even at the start)
const once = ev => heard(12, 7, (a, t, dt, n) => { if (n !== (ev.act === 'look' ? 80 : 1)) return; const s = world(0); if (/^(bark|yelp|caught)$/.test(ev.type)) s.dogs = [{ x: 0, z: 0, kind: ev.watchdog ? 'watchdog' : 'stray', seed: 3 }]; a.onEvent({ x: 0, y: 0, z: 0, ...ev }, s); });
const paw = (surf, speed, n) => { const s = hush(); s.cat.surf = surf; s.cat.speed = speed; return heard(1.5, 20 + n, (a, t, dt, i) => a.update(dt, t, s, { cat: { step: i === 12 ? [n & 1] : [] } }), 60); };
/** the steps of a gait: a walk in four beats, faster gaits in diagonal pairs */
const walk = (surf, speed) => { let k0 = -1; return (s, t) => { s.cat.surf = surf; s.cat.speed = speed; const k = Math.floor(t * speed / (speed < 2.4 ? .24 : speed < 4.6 ? .36 : .5)); s.view = { cat: { step: k !== k0 ? speed > 2.4 ? [k & 1, 3 - (k & 1)] : [k & 3] : [] } }; k0 = k; }; };
const veh = (kind, v) => (s, t) => { const q = s.vehicles[0] ||= { kind, x: 3, z: 0, rot: 0, dist: 0, v, len: 6, horse: 2.5, brake: 0 }; q.dist = v * t; }, person = (role, act, o = {}) => s => { s.people[0] ||= { role, act, state: 'act', x: 2, z: 1, v: 0, gait: 0, ...o }; }, lamp = (kind, x) => s => { s.level.lamps = [{ kind, x, z: 0, on: 1 }]; };
const LOOPS = { // name: [what drives it, seconds]
  ...Object.fromEntries(SURF.flatMap(q => [['walk', 1.7], ['trot', 3.3], ['run', 5.7]].map(([g, v]) => [`steps_${g}_${q}`, [() => walk(q, v), 8]]))),
  purr: [() => s => { s.cat.state = 'rest'; }, 10.48], eat: [() => s => { s.cat.state = 'eat'; }, 8], groom: [() => s => { s.cat.state = 'act'; s.cat.act = 'groom'; }, 10],
  ...Object.fromEntries([['hansom', 4.4], ['brougham', 4.4], ['wagon', 3.6], ['dray', 1.6], ['horsecar', 3.8]].map(([k, v]) => ['vehicle_' + k, [() => veh(k, v), 12]])),
  gaslamp: [() => lamp('gas', .8), 10], brazier: [() => lamp('fire', 1.5), 12], gutter: [() => s => { s.level.hazards = [{ kind: 'gutter', x0: 1, x1: 2, z0: -5, z1: 5 }]; }, 10], fountain: [() => s => { s.level.props = [{ kind: 'fountain', x: 3, z: 0 }]; }, 10],
  rolling_barrel: [() => person('docker', 'roll', { load: 'barrel', v: 1 }), 10], shovelling: [() => person('worker', 'shovel'), 12], sweeping: [() => person('sweeper', 'sweep'), 12], packing: [() => person('grocer', 'pack'), 16], newsboy: [() => person('newsboy', 'call'), 30], vendor: [() => person('vendor', 'sell'), 40], child_playing: [() => person('child', 'play'), 30],
  boots: [() => (s, t) => { const p = s.people[0] ||= { role: 'docker', state: 'walk', x: 1.5, z: 1, v: 1.3, gait: 0 }; p.gait = t * 1.3; }, 10], dog_chase: [() => (s, t) => { const d = s.dogs[0] ||= { kind: 'stray', state: 'chase', x: 2, z: 0, v: 5, gait: 0 }; d.gait = t * 5; }, 10], dog_sniff: [() => s => { s.dogs[0] ||= { kind: 'stray', state: 'sniff', x: 2, z: 0, v: 0, gait: 0 }; }, 20],
  rival_growl: [() => s => { s.cats[0] ||= { state: 'warn', x: 2, z: 0 }; }, 16], rat_running: [() => s => { s.rats[0] ||= { state: 'run', x: 2, z: 0 }; }, 8], pigeons: [() => s => { s.pigeons[0] ||= { state: 'peck', x: 2, z: 0 }; }, 30],
};
const loops = async (f, s, sec, seed, fade, hz) => { const { ctx, buf } = await run(sec + fade + 3, seed, (a, t, dt) => { f?.(s, t); a.update(dt, t, s, s.view); }, hz), n = 3 * SR, L = buf.length - n, o = ctx.createBuffer(2, L, SR); for (let c = 0; c < 2; c++) o.copyToChannel(buf.getChannelData(c).subarray(n), c); return loopOf(ctx, o, fade); };
// the samples: rendered once per page, always the same
let bank = null; const samples = () => bank ||= (async () => { const a = createAudio({ context: new OfflineAudioContext(2, 128, SR), seed: 5, debug: true }); await a.enable(); return a.bank; })();
const RENAME = { pCobble: 'paw_cobble', pStone: 'paw_stone', pWood: 'paw_wood', pSoft: 'paw_soft', pDirt: 'paw_dirt', pWater: 'paw_water', land: 'cat_land', ask: 'cat_ask', plead: 'cat_plead', happy: 'cat_happy', trill: 'cat_trill', mrp: 'cat_mrp', sad: 'cat_sad', yelpC: 'cat_yelp', hiss: 'cat_hiss', growlC: 'cat_growl', yowl: 'cat_yowl', purr: 'cat_purr', lick: 'cat_lick', lap: 'cat_lap', chew: 'cat_chew', bark: 'dog_bark', barkDeep: 'dog_bark_deep', whine: 'dog_whine', yelpD: 'dog_yelp', growlD: 'dog_growl', pant: 'dog_pant', whistleP: 'police_whistle', creakW: 'creak_wood', creakI: 'creak_iron' };
const TUNES = { mOrgan: 'barrel_organ', mStreet: 'street_band', mFiddle: 'fiddle', mParlour: 'parlour_piano', mWaltz: 'waltz' }, ENDLESS = new Set(['white', 'pink', 'brown', 'purr', 'stones', 'roll', 'crackle', 'bubbles', 'crickets']);
const nameOf = (k, i, n) => k in TUNES ? 'music/' + TUNES[k] : 'samples/' + (RENAME[k] || k.replace(/[A-Z]/g, c => '_' + c.toLowerCase())) + (n > 1 ? '_' + (i + 1) : '');
export const sounds = async () => { const B = await samples(), tunes = new Set(['streetMusic', 'parlour', 'waltz']); return [
  ...EVENTS.map(([name, ev]) => ({ name: 'events/' + name, render: () => once(ev) })),
  ...SURF.flatMap(q => [['walk', 1.7], ['run', 5.7]].flatMap(([g, v]) => [1, 2, 3].map(n => ({ name: `steps/${g}_${q}_${n}`, render: () => paw(q, v, n) })))),
  ...Object.entries(LOOPS).map(([name, [f, sec]]) => ({ name: 'loops/' + name, loop: true, render: () => loops(f(), hush(), sec, 3, 1.2, 60) })),
  ...LEVELS.map((l, i) => ({ name: `ambience/${i + 1}_${l.theme}`, loop: true, render: () => loops(null, world(i), 45, 5 + i, 5) })),
  { name: 'ambience/7_kitchen', loop: true, render: () => { const s = hush(); s.homeState = 'open'; s.level.home = { rect: { x0: -3, x1: 3, z0: -3, z1: 3 }, door: { x: 0, z: 3, w: 1, open: 1 } }; return loops(null, s, 30, 5, 4); } },
  ...createAudio().stats().spots.filter(n => !tunes.has(n)).map(n => ({ name: 'ambience/spots/' + n, render: () => heard(24, 3, (a, t, dt, i) => { if (i === 1) a.spot(n); }) })),
  ...Object.entries(B).flatMap(([k, list]) => list.map((b, i) => ({ name: nameOf(k, i, list.length), loop: ENDLESS.has(k), render: () => b }))),
]; };
